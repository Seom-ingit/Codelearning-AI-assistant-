#!/usr/bin/env python
"""
AI Programming Assistant - Code Review & Learning Tool

Usage:
  ai-assistant review <file>          Code review mode
  ai-assistant learn <file>           Free-style learning
  ai-assistant learn --plan <file>    Plan-first learning
  ai-assistant <file>                 Shortcut for review mode

DeepSeek API + AST analysis + streaming output.
"""

import argparse
import asyncio
import pathlib
import sys
import os

_project_root = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_project_root))

from rich.console import Console
from rich.panel import Panel
from rich.markdown import Markdown
from rich.live import Live
from rich.text import Text

from python.router import Router
from python.aggregator import format_result
from python.models import AnalysisMode, AnalysisRequest

console = Console()


async def read_code(path: str) -> tuple[str, str]:
    p = pathlib.Path(path)
    if p.exists():
        code = p.read_text(encoding="utf-8")
        ext = p.suffix.lstrip(".")
        lang = _ext_to_lang(ext)
        return code, lang
    else:
        raise FileNotFoundError(f"File not found: {path}")


def _ext_to_lang(ext: str) -> str:
    mapping = {
        "py": "python", "cpp": "cpp", "cc": "cpp", "cxx": "cpp",
        "c": "c", "h": "c", "hpp": "cpp", "hxx": "cpp",
        "js": "javascript", "ts": "typescript", "go": "go",
        "rs": "rust", "java": "java", "rb": "ruby", "swift": "swift",
        "kt": "kotlin", "cs": "csharp", "php": "php", "sh": "bash",
        "sql": "sql", "html": "html", "css": "css", "json": "json",
        "yaml": "yaml", "yml": "yaml", "toml": "toml",
    }
    return mapping.get(ext, ext)


async def _show_stream(router: Router, request: AnalysisRequest):
    accumulated = ""
    spinner_frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
    spinner_idx = 0
    first_chunk = True

    console.print(f"\n[bold]{_mode_label(request.mode)}中...[/bold]\n")

    async for event in router.route_stream(request):
        if event["type"] == "text":
            if first_chunk:
                first_chunk = False
                console.print("[bold green]AI 响应:[/bold green]")
            accumulated += event["content"]
            sys.stdout.write(event["content"])
            sys.stdout.flush()
        elif event["type"] == "error":
            console.print(f"\n[red]错误: {event['content']}[/red]")
        elif event["type"] == "done":
            if accumulated:
                sys.stdout.write("\n\n")
            else:
                console.print("\n[dim]计算中...[/dim]")

    if not accumulated:
        console.print("[yellow]未收到响应[/yellow]")


async def _show_result(router: Router, request: AnalysisRequest):
    with console.status(f"[bold green]{_mode_label(request.mode)}中...[/bold green]"):
        result = await router.route(request)
    formatted = format_result(result)
    console.print(Panel.fit(formatted, title=_mode_label(request.mode)))


def _mode_label(mode: AnalysisMode) -> str:
    labels = {
        AnalysisMode.REVIEW: "代码审查",
        AnalysisMode.LEARN_PLAN: "思路对比学习",
        AnalysisMode.LEARN_FREE: "自由学习",
    }
    return labels.get(mode, mode.value)


async def _interactive_learn_plan(router: Router, code: str, language: str,
                                  file_path: str, streaming: bool):
    console.print(f"\n[bold]定思路学习模式[/bold]")
    console.print("请描述你的解题思路（完成后按 Ctrl+D 或输入空行结束）:")
    lines = []
    while True:
        try:
            line = input()
        except EOFError:
            break
        if line.strip() == "" and lines:
            break
        lines.append(line)

    intent = "\n".join(lines).strip()
    if not intent:
        console.print("[yellow]未输入思路，切换为自由学习模式[/yellow]")
        return await _run_analysis(router, code, language, file_path,
                                   AnalysisMode.LEARN_FREE, streaming)

    request = AnalysisRequest(
        code=code,
        language=language,
        mode=AnalysisMode.LEARN_PLAN,
        user_intent=intent,
        file_path=file_path,
    )
    if streaming:
        await _show_stream(router, request)
    else:
        await _show_result(router, request)


async def _run_analysis(router: Router, code: str, language: str,
                        file_path: str, mode: AnalysisMode, streaming: bool):
    request = AnalysisRequest(
        code=code,
        language=language,
        mode=mode,
        file_path=file_path,
    )
    if streaming:
        await _show_stream(router, request)
    else:
        await _show_result(router, request)


async def main():
    parser = argparse.ArgumentParser(
        prog="ai-assistant",
        description="AI 编程助理 - 代码审查与学习工具",
    )
    sub = parser.add_subparsers(dest="command", help="子命令")

    review = sub.add_parser("review", help="代码审查模式")
    review.add_argument("file", nargs="?", help="代码文件路径")

    learn = sub.add_parser("learn", help="学习模式")
    learn.add_argument("file", nargs="?", help="代码文件路径")
    learn.add_argument("--plan", action="store_true", help="定思路学习模式")

    common = parser.add_argument_group("通用选项")
    common.add_argument("--no-stream", action="store_true", help="禁用流式输出")
    common.add_argument("--no-cache", action="store_true", help="跳过缓存")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        return

    file_path = getattr(args, "file", None)
    if not file_path:
        console.print("[red]请提供文件路径[/red]")
        parser.print_help()
        return

    try:
        code, language = await read_code(file_path)
    except FileNotFoundError as e:
        console.print(f"[red]{e}[/red]")
        return
    except Exception as e:
        console.print(f"[red]读取文件失败: {e}[/red]")
        return

    streaming = not getattr(args, "no_stream", False)
    router = Router()

    mode_label = "review" if args.command == "review" else "learn"
    console.print(f"[dim]模式: {mode_label} | 语言: {language} | 行数: {len(code.splitlines())}[/dim]")

    try:
        if args.command == "review":
            await _run_analysis(router, code, language, file_path,
                                AnalysisMode.REVIEW, streaming)
        elif args.command == "learn":
            if getattr(args, "plan", False):
                await _interactive_learn_plan(router, code, language,
                                              file_path, streaming)
            else:
                await _run_analysis(router, code, language, file_path,
                                    AnalysisMode.LEARN_FREE, streaming)
    finally:
        await router.close()


def cli_entry():
    asyncio.run(main())


if __name__ == "__main__":
    asyncio.run(main())
