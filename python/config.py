import os
import pathlib
import re
import sys
from typing import Optional

try:
    import tomllib
except ImportError:
    import tomli as tomllib


def _get_default_config_path() -> pathlib.Path:
    """Get writable config.toml path, handling PyInstaller frozen mode."""
    if getattr(sys, 'frozen', False):
        # Bundled EXE: use config next to the exe (writable)
        return pathlib.Path(sys.executable).parent / "config.toml"
    return pathlib.Path(__file__).parent.parent / "config.toml"


class Config:
    def __init__(self, config_path: Optional[str] = None):
        if config_path is None:
            self.path = _get_default_config_path()
        else:
            self.path = pathlib.Path(config_path)
        self._ensure_config_exists()
        self.data = self._load()

    def _ensure_config_exists(self):
        """Auto-copy config.dist.toml to config.toml if not present."""
        if not self.path.exists():
            dist = self.path.parent / "config.dist.toml"
            if dist.exists():
                import shutil
                shutil.copy(dist, self.path)

    def _load(self) -> dict:
        if self.path.exists():
            with open(self.path, "rb") as f:
                return tomllib.load(f)
        return {}

    @property
    def api_key(self) -> str:
        return (os.environ.get("AI_ASSISTANT_API_KEY") or
                self.data.get("api", {}).get("api_key", "") or
                os.environ.get("DEEPSEEK_API_KEY", ""))

    @property
    def base_url(self) -> str:
        return (os.environ.get("AI_ASSISTANT_BASE_URL") or
                self.data.get("api", {}).get("base_url", "https://api.deepseek.com"))

    @property
    def model(self) -> str:
        return (os.environ.get("AI_ASSISTANT_MODEL") or
                self.data.get("api", {}).get("model", "deepseek-v4-flash"))

    @property
    def timeout(self) -> float:
        return float(self.data.get("api", {}).get("timeout", 30))

    @property
    def streaming(self) -> bool:
        return self.data.get("cli", {}).get("streaming", True)

    @property
    def cache_enabled(self) -> bool:
        return self.data.get("cache", {}).get("enabled", True)

    @property
    def cache_db_path(self) -> str:
        return self.data.get("cache", {}).get("db_path", "cache.db")

    @property
    def cache_ttl_hours(self) -> int:
        return self.data.get("cache", {}).get("ttl_hours", 24)

    def save_api_config(self, api_key: str, base_url: str, model: str, timeout: int = 30):
        """Write API config back to config.toml, preserving all other sections."""
        if self.path.exists():
            text = self.path.read_text(encoding="utf-8")
        else:
            text = ""

        # Build the new [api] section (escape special chars)
        safe_key = api_key.replace("\\", "\\\\").replace('"', '\\"')
        safe_url = base_url.replace("\\", "\\\\").replace('"', '\\"')
        safe_model = model.replace("\\", "\\\\").replace('"', '\\"')
        new_api = (
            f'[api]\n'
            f'base_url = "{safe_url}"\n'
            f'api_key = "{safe_key}"\n'
            f'model = "{safe_model}"\n'
            f'timeout = {timeout}\n'
        )

        # Replace existing [api] section or append
        if re.search(r'^\[api\]', text, re.MULTILINE):
            text = re.sub(
                r'^\[api\].*?(?=\n\[|\Z)',
                new_api.rstrip('\n'),
                text,
                flags=re.MULTILINE | re.DOTALL
            )
        else:
            if text and not text.endswith('\n'):
                text += '\n'
            text += '\n' + new_api

        self.path.write_text(text, encoding="utf-8")
        self.data = self._load()

    def get_api_display(self) -> dict:
        """Return API config for frontend display (key partially masked)."""
        key = self.api_key
        masked = key[:8] + '****' + key[-4:] if len(key) > 12 else ('****' if key else '')
        return {
            "api_key_masked": masked,
            "has_key": bool(key),
            "base_url": self.base_url,
            "model": self.model,
        }
