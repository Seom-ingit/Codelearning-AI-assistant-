#!/usr/bin/env python
"""
AI Programming Assistant - Web Server with WebSocket Streaming

Serves the visual client and handles real-time code analysis via WebSocket.
"""

import asyncio
import json
import pathlib
import sys

_project_root = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_project_root))

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from python.router import Router
from python.config import Config
from python.models import AnalysisMode, AnalysisRequest, AnalysisResult, Finding
from python.ast_engine import analyze_code as ts_analyze, get_supported_languages
from python.llm.client import _strip_fences

app = FastAPI(title="AI Programming Assistant", version="1.0")


@app.middleware("http")
async def add_no_cache_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/") or request.url.path == "/":
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response

_analysis_tasks: dict = {}

if getattr(sys, 'frozen', False):
    static_dir = pathlib.Path(sys._MEIPASS) / "static"
else:
    static_dir = pathlib.Path(__file__).resolve().parent / "static"
app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

router = Router()


@app.get("/")
async def index():
    return FileResponse(str(static_dir / "index.html"))


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "api_configured": router.client is not None,
        "ast_languages": len(get_supported_languages()),
    }


@app.post("/ast")
async def ast_check(req: dict):
    """Real-time multi-language AST analysis. 0 token cost."""
    try:
        code = req.get("code", "")
        language = req.get("language", "cpp")
        result = ts_analyze(code, language)
        if result.success:
            return {
                "ok": True,
                "findings": [
                    {"severity": f.severity, "line": f.line,
                     "message": f.message, "category": f.category}
                    for f in result.findings
                ],
                "functions": result.functions,
                "functions_detail": result.functions_detail,
            }
        return {"ok": False, "findings": [], "error": result.error}
    except Exception as e:
        return {"ok": False, "findings": [], "error": str(e)}


LEARNING_TOPICS = {
    "python": [
        {"id": "python-async", "name": "异步编程 (asyncio)", "desc": "async/await、协程、事件循环"},
        {"id": "python-decorator", "name": "装饰器与闭包", "desc": "@语法糖、函数式编程"},
        {"id": "python-generator", "name": "生成器与迭代器", "desc": "yield、迭代协议"},
        {"id": "python-class", "name": "面向对象编程", "desc": "类、继承、多态、abc"},
        {"id": "python-pandas", "name": "数据分析 (Pandas)", "desc": "DataFrame、Series、数据清洗"},
        {"id": "python-fastapi", "name": "Web框架 (FastAPI)", "desc": "路由、依赖注入、请求处理"},
        {"id": "python-type", "name": "类型注解", "desc": "typing、mypy、dataclass"},
        {"id": "python-concurrency", "name": "并发编程", "desc": "threading、multiprocessing、GIL"},
    ],
    "cpp": [
        {"id": "cpp-pointer", "name": "智能指针", "desc": "unique_ptr、shared_ptr、RAII"},
        {"id": "cpp-template", "name": "模板元编程", "desc": "template、constexpr、SFINAE"},
        {"id": "cpp-stl", "name": "STL 容器深入", "desc": "vector、map、算法复杂度"},
        {"id": "cpp-move", "name": "移动语义与右值引用", "desc": "move、forward、完美转发"},
        {"id": "cpp-thread", "name": "多线程与锁", "desc": "thread、mutex、condition_variable"},
        {"id": "cpp-lambda", "name": "Lambda 与函数对象", "desc": "闭包、capture、std::function"},
    ],
    "javascript": [
        {"id": "js-async", "name": "异步编程", "desc": "Promise、async/await、Event Loop"},
        {"id": "js-prototype", "name": "原型与继承", "desc": "prototype、class、extends"},
        {"id": "js-closure", "name": "闭包与作用域", "desc": "变量提升、this、箭头函数"},
    ],
    "go": [
        {"id": "go-goroutine", "name": "Goroutine 与 Channel", "desc": "并发模型、select、sync"},
        {"id": "go-interface", "name": "接口与类型系统", "desc": "interface{}、类型断言"},
    ],
    "rust": [
        {"id": "rust-ownership", "name": "所有权与借用", "desc": "ownership、borrowing、lifetime"},
        {"id": "rust-error", "name": "错误处理", "desc": "Result、Option、?操作符"},
    ],
}


@app.get("/learn/topics")
async def get_topics(lang: str = ""):
    lang = lang.lower()
    if lang and lang in LEARNING_TOPICS:
        return {"ok": True, "topics": LEARNING_TOPICS[lang]}
    return {"ok": True, "topics": {}, "languages": list(LEARNING_TOPICS.keys())}


@app.post("/run")
async def run_code(req: dict):
    """Simulate code execution via LLM. All languages, no local compiler needed."""
    code = req.get("code", "")
    language = req.get("language", "cpp")
    if not code.strip():
        return {"ok": False, "error": "No code provided"}
    if not router.client:
        return {"ok": False, "error": "API key not configured"}

    try:
        result = await router.client.simulate_output(code, language)
        return {"ok": True, **result}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.get("/config/api")
async def get_api_config():
    """Return current API config (key masked) for the setup panel."""
    cfg = Config()
    return {
        "ok": True,
        "api_configured": router.client is not None,
        "config": cfg.get_api_display(),
    }


_PROVIDERS = {
    "deepseek": {"base_url": "https://api.deepseek.com", "model": "deepseek-chat"},
    "openai": {"base_url": "https://api.openai.com", "model": "gpt-4o"},
}


@app.post("/config/api")
async def save_api_config(req: dict):
    """Save API config to config.toml and hot-reload the client."""
    provider = req.get("provider", "custom")
    api_key = req.get("api_key", "").strip()
    base_url = req.get("base_url", "").strip()
    model = req.get("model", "").strip()

    # Auto-fill from provider preset if fields are empty
    preset = _PROVIDERS.get(provider, {})
    if not base_url:
        base_url = preset.get("base_url", "https://api.deepseek.com")
    if not model:
        model = preset.get("model", "deepseek-chat")

    if not api_key:
        return {"ok": False, "error": "API Key 不能为空"}

    try:
        cfg = Config()
        cfg.save_api_config(api_key=api_key, base_url=base_url, model=model)
        router.reload_config()
        ok = router.reload_client()
        return {"ok": True, "api_configured": ok}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.get("/config/providers")
async def get_providers():
    return {"ok": True, "providers": _PROVIDERS}


@app.post("/config/api/test")
async def test_api_config(req: dict):
    """Test a submitted API config (not yet saved) with a minimal call."""
    from python.llm.client import DeepSeekClient

    provider = req.get("provider", "custom")
    api_key = (req.get("api_key") or "").strip()
    base_url = (req.get("base_url") or "").strip()
    model = (req.get("model") or "").strip()

    preset = _PROVIDERS.get(provider, {})
    if not base_url:
        base_url = preset.get("base_url", "https://api.deepseek.com")
    if not model:
        model = preset.get("model", "deepseek-chat")
    if not api_key:
        return {"ok": False, "error": "API Key 不能为空"}

    test_client = None
    try:
        test_client = DeepSeekClient(api_key=api_key, base_url=base_url, model=model, timeout=10)
        await test_client.ping()
        return {"ok": True, "model": model}
    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        if test_client:
            await test_client.close()


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "source": "ws", "message": "Invalid JSON"})
                continue

            action = msg.get("action", "")
            if action == "analyze":
                await handle_analyze(websocket, msg)
            elif action == "shallow":
                await handle_shallow(websocket, msg)
            elif action == "learn_topic":
                await handle_learn_topic(websocket, msg)
            elif action == "practice_answer":
                await handle_practice_answer(websocket, msg)
            elif action == "ask_code":
                await handle_ask_code(websocket, msg)
            elif action == "generate_route":
                await handle_generate_route(websocket, msg)
            elif action == "cancel":
                task = _analysis_tasks.pop(id(websocket), None)
                if task and not task.done():
                    task.cancel()
                await websocket.send_json({"type": "cancelled"})
            elif action == "ping":
                await websocket.send_json({"type": "pong"})
            elif action == "cache_clear":
                if router.cache:
                    router.cache.conn.execute("DELETE FROM cache")
                    router.cache.conn.commit()
                await websocket.send_json({"type": "cache_cleared"})
            elif action == "config_api":
                await handle_config_api(websocket, msg)
            else:
                await websocket.send_json({"type": "error", "source": "ws", "message": f"Unknown action: {action}"})

    except WebSocketDisconnect:
        task = _analysis_tasks.pop(id(websocket), None)
        if task and not task.done():
            task.cancel()


async def _run_analysis(websocket: WebSocket, msg: dict):
    """Run analysis in background task; supports cancellation."""
    req_id = msg.get("request_id", 0)
    try:
        mode_str = msg.get("mode", "review")
        mode_map = {
            "review": AnalysisMode.REVIEW,
            "learn": AnalysisMode.LEARN_FREE,
            "plan": AnalysisMode.LEARN_PLAN,
        }
        mode = mode_map.get(mode_str, AnalysisMode.REVIEW)

        request = AnalysisRequest(
            code=msg.get("code", ""),
            language=msg.get("language", "cpp"),
            mode=mode,
            user_intent=msg.get("intent"),
            file_path=msg.get("file_path"),
        )

        if not request.code.strip():
            await websocket.send_json({"type": "error", "source": "analysis", "request_id": req_id, "message": "No code provided"})
            return

        if not router.client:
            await websocket.send_json({
                "type": "error", "source": "analysis", "request_id": req_id,
                "message": "API key not configured. Edit config.toml to set api_key."
            })
            return

        # Stream raw text
        accumulated = ""
        async for event in router.route_stream(request):
            if event["type"] == "text":
                accumulated += event["content"]
                await websocket.send_json({"type": "text", "request_id": req_id, "content": event["content"]})
            elif event["type"] == "error":
                await websocket.send_json({"type": "error", "source": "analysis", "request_id": req_id, "message": event["content"]})
                return

        # Parse result and send structured data
        if accumulated:
            parsed = parse_llm_response(accumulated, mode)
            if parsed:
                await websocket.send_json({"type": "findings", "request_id": req_id, "data": parsed.get("findings", [])})

                if mode == AnalysisMode.LEARN_PLAN:
                    await websocket.send_json({
                        "type": "plan_alignment", "request_id": req_id,
                        "data": {
                            "plan": parsed.get("plan_assessment", {}),
                            "implementation": parsed.get("implementation_assessment", {}),
                        }
                    })
                    if parsed.get("hints"):
                        await websocket.send_json({"type": "hints", "request_id": req_id, "data": parsed["hints"]})
                else:
                    if parsed.get("intent") or parsed.get("inferred_intent"):
                        await websocket.send_json({
                            "type": "intent", "request_id": req_id, "data": parsed.get("intent") or parsed["inferred_intent"]
                        })
                    if parsed.get("good") or parsed.get("good_points"):
                        await websocket.send_json({
                            "type": "good_points", "request_id": req_id, "data": parsed.get("good") or parsed["good_points"]
                        })
                    if parsed.get("hints"):
                        await websocket.send_json({"type": "hints", "request_id": req_id, "data": parsed["hints"]})

                if parsed.get("summary"):
                    await websocket.send_json({"type": "summary", "request_id": req_id, "data": parsed["summary"]})

                if router.cache:
                    try:
                        cache_findings = [
                            Finding(
                                severity=f.get("severity", "info"),
                                line=f.get("line"),
                                message=f.get("message", ""),
                                suggestion=f.get("suggestion"),
                                category=f.get("category", ""),
                            )
                            for f in parsed.get("findings", [])
                        ]
                        cache_result = AnalysisResult(
                            success=True, mode=mode, findings=cache_findings,
                            summary=parsed.get("summary", ""),
                        )
                        if mode == AnalysisMode.LEARN_PLAN:
                            plan = parsed.get("plan_assessment", {})
                            impl = parsed.get("implementation_assessment", {})
                            cache_result.plan_alignment = json.dumps(
                                {"plan": plan, "implementation": impl}, ensure_ascii=False)
                            cache_result.hints = parsed.get("hints", [])
                        else:
                            cache_result.explanation = parsed.get("intent") or parsed.get("inferred_intent", "")
                            cache_result.suggestions = parsed.get("good") or parsed.get("good_points", [])
                            cache_result.hints = parsed.get("hints", [])
                        router.cache.set(request.code, request.mode, cache_result, request.user_intent)
                    except Exception:
                        pass
            else:
                await websocket.send_json({
                    "type": "error", "source": "analysis", "request_id": req_id,
                    "message": "AI 返回结果格式异常，请重试"
                })
                await websocket.send_json({"type": "findings", "request_id": req_id, "data": []})

        await websocket.send_json({"type": "done", "request_id": req_id})
    except asyncio.CancelledError:
        await websocket.send_json({"type": "cancelled", "request_id": req_id})
    except Exception as e:
        await websocket.send_json({"type": "error", "source": "analysis", "request_id": req_id, "message": str(e)})
    finally:
        _analysis_tasks.pop(id(websocket), None)


def _spawn_task(websocket: WebSocket, coro):
    """Run a long-running stream in background so it can be cancelled."""
    prev = _analysis_tasks.pop(id(websocket), None)
    if prev and not prev.done():
        prev.cancel()
    task = asyncio.create_task(coro)
    _analysis_tasks[id(websocket)] = task
    return task


async def handle_analyze(websocket: WebSocket, msg: dict):
    _spawn_task(websocket, _run_analysis(websocket, msg))


async def handle_config_api(websocket: WebSocket, msg: dict):
    """Update API config via WebSocket."""
    provider = msg.get("provider", "custom")
    api_key = msg.get("api_key", "").strip()
    base_url = msg.get("base_url", "").strip()
    model = msg.get("model", "").strip()

    preset = _PROVIDERS.get(provider, {})
    if not base_url:
        base_url = preset.get("base_url", "https://api.deepseek.com")
    if not model:
        model = preset.get("model", "deepseek-chat")

    if not api_key:
        await websocket.send_json({"type": "config_result", "ok": False, "error": "API Key 不能为空"})
        return

    try:
        cfg = Config()
        cfg.save_api_config(api_key=api_key, base_url=base_url, model=model)
        router.reload_config()
        ok = router.reload_client()
        await websocket.send_json({"type": "config_result", "ok": True, "api_configured": ok})
    except Exception as e:
        await websocket.send_json({"type": "config_result", "ok": False, "error": str(e)})


async def handle_shallow(websocket: WebSocket, msg: dict):
    code = msg.get("code", "")
    language = msg.get("language", "cpp")
    if not code.strip():
        return
    if not router.client:
        await websocket.send_json({"type": "error", "source": "shallow", "message": "API key not configured"})
        return

    try:
        hints = await router.client.mini_hint(code, language)
        await websocket.send_json({"type": "shallow_hints", "hints": hints})
    except Exception:
        await websocket.send_json({"type": "shallow_hints", "hints": []})


async def handle_learn_topic(websocket: WebSocket, msg: dict):
    """Generate structured learning content for a topic (cancellable)."""
    _spawn_task(websocket, _run_learn_topic(websocket, msg))


async def _run_learn_topic(websocket: WebSocket, msg: dict):
    topic = msg.get("topic", "")
    language = msg.get("language", "cpp")
    custom = msg.get("custom", "")

    if not topic and not custom:
        await websocket.send_json({"type": "error", "source": "learn", "message": "No topic specified"})
        return
    if not router.client:
        await websocket.send_json({"type": "error", "source": "learn", "message": "API key not configured"})
        return

    subject = custom.strip() if custom else topic
    accumulated = ""

    try:
        async for event in router.client.learn_topic_stream(language, subject):
            if event["type"] == "text":
                accumulated += event["content"]
                await websocket.send_json({"type": "learn_content", "content": event["content"]})
            elif event["type"] == "error":
                await websocket.send_json({"type": "error", "source": "learn", "message": event["content"]})
                return
    except asyncio.CancelledError:
        raise
    except Exception as e:
        await websocket.send_json({"type": "error", "source": "learn", "message": str(e)})
        return

    await websocket.send_json({"type": "learn_done"})


async def handle_practice_answer(websocket: WebSocket, msg: dict):
    """Generate practice exercise reference answer."""
    topic = msg.get("topic", "")
    language = msg.get("language", "cpp")
    if not router.client:
        await websocket.send_json({"type": "error", "source": "learn", "message": "API key not configured"})
        return

    try:
        answer = await router.client.practice_answer(language, topic)
        await websocket.send_json({"type": "practice_answer", "code": answer})
    except Exception as e:
        await websocket.send_json({"type": "error", "source": "learn", "message": str(e)})


async def handle_generate_route(websocket: WebSocket, msg: dict):
    """Generate learning route from a user's idea. AI picks the best language."""
    idea = (msg.get("idea", "") or "").strip()
    if not idea:
        await websocket.send_json({"type": "error", "source": "plan", "message": "请描述你想实现的功能"})
        return
    if not router.client:
        await websocket.send_json({"type": "error", "source": "plan", "message": "API key not configured"})
        return

    try:
        result = await router.client.generate_route(idea)
        topics = result.get("topics", [])
        language = result.get("language", "python")
        if topics:
            await websocket.send_json({
                "type": "route_generated",
                "topics": topics,
                "language": language,
            })
        else:
            await websocket.send_json({
                "type": "route_generated",
                "topics": ["理解问题需求", "基础知识学习", "核心技术", "实践项目", "优化与调试"],
                "language": language,
            })
    except Exception as e:
        await websocket.send_json({"type": "error", "source": "plan", "message": str(e)})


async def handle_ask_code(websocket: WebSocket, msg: dict):
    """Answer a question about selected code/text (cancellable)."""
    _spawn_task(websocket, _run_ask_code(websocket, msg))


async def _run_ask_code(websocket: WebSocket, msg: dict):
    selection = msg.get("selection", "")
    question = msg.get("question", "")
    language = msg.get("language", "python")
    if not selection or not question:
        await websocket.send_json({"type": "error", "source": "ask", "message": "缺少选中内容或问题"})
        return
    if not router.client:
        await websocket.send_json({"type": "error", "source": "ask", "message": "API key not configured"})
        return

    try:
        async for event in router.client.ask_about_code_stream(selection, question, language):
            if event["type"] == "text":
                await websocket.send_json({"type": "ask_text", "content": event["content"]})
            elif event["type"] == "error":
                await websocket.send_json({"type": "error", "source": "ask", "message": event["content"]})
                return
        await websocket.send_json({"type": "ask_done"})
    except asyncio.CancelledError:
        raise
    except Exception as e:
        await websocket.send_json({"type": "error", "source": "ask", "message": str(e)})





def _normalize_findings(findings: list) -> list:
    normalized = []
    for f in findings:
        normalized.append({
            "severity": f.get("severity", "info"),
            "line": f.get("line"),
            "message": f.get("msg") if f.get("msg") else f.get("message", ""),
            "suggestion": f.get("fix") if f.get("fix") else f.get("suggestion"),
            "category": f.get("cat") if f.get("cat") else f.get("category", ""),
        })
    return normalized


def parse_llm_response(text: str, mode: AnalysisMode) -> dict | None:
    text = _strip_fences(text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        import re
        match = re.search(r'\{[\s\S]*\}', text)
        if match:
            try:
                data = json.loads(match.group())
            except json.JSONDecodeError:
                return None
        else:
            return None

    if "findings" in data and isinstance(data["findings"], list):
        data["findings"] = _normalize_findings(data["findings"])
    return data


def main():
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8787, log_level="info")


if __name__ == "__main__":
    main()
