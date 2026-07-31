import os
import pathlib
import sys
from typing import Optional, Callable, Awaitable

try:
    import tomllib
except ImportError:
    import tomli as tomllib

from python.models import AnalysisMode, AnalysisRequest, AnalysisResult
from python.cache import Cache
from python.llm.client import DeepSeekClient


def _resolve_config_path(config_path: str = "config.toml") -> pathlib.Path:
    """Resolve config path, handling PyInstaller frozen mode.

    Uses project-root-relative path (same as python.config.Config),
    so Router and Config always read/write the same file regardless of CWD.
    """
    p = pathlib.Path(config_path)
    if p.is_absolute():
        return p
    # In frozen mode, prefer EXE directory over CWD
    if getattr(sys, 'frozen', False):
        exe_p = pathlib.Path(sys.executable).parent / config_path
        if exe_p.exists():
            return exe_p
    # Default: resolve relative to project root (__file__ -> python/router.py -> project root)
    return pathlib.Path(__file__).resolve().parent.parent / config_path


class Router:
    """Orchestrates analysis: check cache -> send to LLM -> aggregate results."""

    def __init__(self, config_path: str = "config.toml", use_cache: bool = True):
        self.config_path = str(_resolve_config_path(config_path))
        self.config = self._load_config(self.config_path)
        self.cache: Optional[Cache] = None
        self.client: Optional[DeepSeekClient] = None
        self._init_services(use_cache=use_cache)

    def _load_config(self, config_path: str) -> dict:
        path = pathlib.Path(config_path)
        if path.exists():
            with open(path, "rb") as f:
                return tomllib.load(f)
        return {}

    def _init_services(self, use_cache: bool = True):
        api = self.config.get("api", {})
        api_key = api.get("api_key", "") or os.environ.get("DEEPSEEK_API_KEY", "")
        if api_key and api_key != "your-deepseek-api-key-here":
            self.client = DeepSeekClient(
                api_key=api_key,
                base_url=api.get("base_url", "https://api.deepseek.com"),
                model=api.get("model", "deepseek-v4-flash"),
                timeout=api.get("timeout", 30),
            )

        cache_cfg = self.config.get("cache", {})
        if use_cache and cache_cfg.get("enabled", True):
            self.cache = Cache(
                db_path=cache_cfg.get("db_path", "cache.db"),
                ttl_seconds=cache_cfg.get("ttl_hours", 24) * 3600,
            )

    async def route(self, request: AnalysisRequest) -> AnalysisResult:
        # 1. Check cache
        if self.cache:
            cached = self.cache.get(request.code, request.mode, request.user_intent)
            if cached:
                cached.from_cache = True
                return cached

        # 2. Send to LLM
        if not self.client:
            return AnalysisResult(
                success=False,
                mode=request.mode,
                error="API key not configured. Set api_key in config.toml",
            )

        result = await self.client.analyze(request)

        # 3. Store in cache
        if self.cache and result.success:
            self.cache.set(request.code, request.mode, result, request.user_intent)

        return result

    async def route_stream(self, request: AnalysisRequest,
                           on_chunk: Callable[[str], Awaitable[None]] = None):
        """Stream results: yield text chunks as they arrive."""
        if not self.client:
            yield {"type": "error", "content": "API key not configured"}
            return

        buffer = ""
        async for event in self.client.analyze_stream(request):
            if event["type"] == "text":
                buffer += event["content"]
                if on_chunk:
                    await on_chunk(event["content"])
            elif event["type"] == "done":
                yield {"type": "result", "content": buffer}
                return
            yield event

    async def close(self):
        if self.client:
            await self.client.close()
        if self.cache:
            self.cache.close()

    def reload_client(self):
        """Hot-reload LLM client after config change (e.g. API key update)."""
        api = self.config.get("api", {})
        api_key = api.get("api_key", "") or os.environ.get("DEEPSEEK_API_KEY", "")
        if api_key and api_key != "your-deepseek-api-key-here":
            self.client = DeepSeekClient(
                api_key=api_key,
                base_url=api.get("base_url", "https://api.deepseek.com"),
                model=api.get("model", "deepseek-v4-flash"),
                timeout=api.get("timeout", 30),
            )
            return True
        else:
            self.client = None
            return False

    def reload_config(self):
        """Re-read config.toml into self.config."""
        self.config = self._load_config(self.config_path)
