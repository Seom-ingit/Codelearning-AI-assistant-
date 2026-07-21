#!/usr/bin/env python
"""
AI Programming Assistant - Interactive Terminal

Persistent REPL session with:
  - review <file>   Code review
  - learn <file>    Free learning mode
  - plan <file>     Plan-first learning (interactive)
  - file <path>     Load file into session
  - code            Paste/type code directly
  - mode <mode>     Switch analysis mode
  - analyze         Run analysis on session code
  - cache           Show cache status
  - clear           Clear screen
  - help            Show this help
  - exit / quit     Quit
"""

import asyncio
import pathlib
import sys
from cmd import Cmd
from typing import Optional

_project_root = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_project_root))

from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.syntax import Syntax
from rich.markdown import Markdown
from rich import box

from python.router import Router
from python.aggregator import format_result
from python.models import AnalysisMode, AnalysisRequest
from python.cache import Cache

console = Console()

BANNER = """
[bold cyan]╔══════════════════════════════════════════╗
║       AI 编程助理 - 交互终端               ║
║   输入 [green]help[/green] 查看命令, [red]exit[/red] 退出           ║
╚══════════════════════════════════════════╝[/bold cyan]
"""


def _ext_to_lang(ext: str) -> str:
    mapping = {
        "py": "python", "cpp": "cpp", "cc": "cpp", "cxx": "cpp",
        "c": "c", "h": "c", "hpp": "cpp", "hxx": "cpp",
        "js": "javascript", "ts": "typescript", "go": "go",
        "rs": "rust", "java": "java", "rb": "ruby", "swift": "swift",
        "kt": "kotlin", "cs": "csharp", "php": "php", "sh": "bash",
        "sql": "sql", "html": "html", "css": "css",
    }
    return mapping.get(ext, ext)


def _mode_label(mode: AnalysisMode) -> str:
    return {
        AnalysisMode.REVIEW: "代码审查",
        AnalysisMode.LEARN_PLAN: "思路对比学习",
        AnalysisMode.LEARN_FREE: "自由学习",
    }.get(mode, mode.value)


class AITerminal(Cmd):
    prompt = "[bold cyan]ai>[/bold cyan] "

    def __init__(self, config_path: str = "config.toml"):
        super().__init__()
        self.use_rawinput = False
        self.config_path = config_path
        self.router = Router(config_path)

        # Session state
        self._code: Optional[str] = None
        self._language: str = "cpp"
        self._file_path: Optional[str] = None
        self._mode: AnalysisMode = AnalysisMode.REVIEW
        self._streaming: bool = True
        self._loop: Optional[asyncio.AbstractEventLoop] = None

        # History
        self._last_result: Optional[str] = None

    def _get_loop(self) -> asyncio.AbstractEventLoop:
        if self._loop is None or self._loop.is_closed():
            self._loop = asyncio.new_event_loop()
            asyncio.set_event_loop(self._loop)
        return self._loop

    def do_review(self, arg: str):
        """review <file>  -  代码审查模式"""
        self._mode = AnalysisMode.REVIEW
        self._run_analysis(arg)

    def do_learn(self, arg: str):
        """learn <file>  -  自由学习模式"""
        self._mode = AnalysisMode.LEARN_FREE
        self._run_analysis(arg)

    def do_plan(self, arg: str):
        """plan <file>  -  定思路学习模式（先描述思路，再对比代码）"""
        self._mode = AnalysisMode.LEARN_PLAN
        self._run_plan(arg)

    def do_file(self, arg: str):
        """file <path>  -  加载文件到会话（不立即分析）"""
        arg = arg.strip()
        if not arg:
            console.print("[red]请提供文件路径[/red]")
            return
        try:
            p = pathlib.Path(arg)
            self._code = p.read_text(encoding="utf-8")
            self._language = _ext_to_lang(p.suffix.lstrip("."))
            self._file_path = str(p)
            console.print(
                f"[green]已加载:[/green] {arg} "
                f"[dim](语言: {self._language}, {len(self._code.splitlines())} 行)[/dim]"
            )
            self._show_code_preview(self._code)
        except FileNotFoundError:
            console.print(f"[red]文件不存在: {arg}[/red]")
        except Exception as e:
            console.print(f"[red]读取失败: {e}[/red]")

    def do_code(self, arg: str):
        """code  -  进入多行代码输入模式（输入空行 + Enter 或 .end 结束）"""
        console.print("[bold]多行代码输入 (输入 [green].end[/green] 结束):[/bold]")
        lines = []
        line_num = 1
        while True:
            try:
                line = input(f"  {line_num:>3} │ ")
                if line.strip() == ".end":
                    break
                lines.append(line)
                line_num += 1
            except EOFError:
                break
            except KeyboardInterrupt:
                console.print("\n[yellow]已取消[/yellow]")
                return

        self._code = "\n".join(lines)
        self._file_path = None

        if self._code.strip():
            console.print(f"[green]已输入 {len(lines)} 行代码[/green]")
            self._show_code_preview(self._code)
        else:
            console.print("[yellow]未输入代码[/yellow]")

    def do_mode(self, arg: str):
        """mode <review|learn|plan>  -  切换分析模式"""
        arg = arg.strip().lower()
        mode_map = {
            "review": AnalysisMode.REVIEW,
            "learn": AnalysisMode.LEARN_FREE,
            "plan": AnalysisMode.LEARN_PLAN,
        }
        if arg in mode_map:
            self._mode = mode_map[arg]
            console.print(f"[green]模式切换为: {_mode_label(self._mode)}[/green]")
        else:
            console.print(f"[yellow]可用模式: {', '.join(mode_map.keys())}[/yellow]")

    def do_analyze(self, arg: str):
        """analyze  -  对当前会话中的代码执行分析"""
        if not self._code:
            console.print("[yellow]没有加载代码。请先用 [green]file[/green] 或 [green]code[/green] 加载[/yellow]")
            return
        console.print(f"[dim]模式: {_mode_label(self._mode)} | 语言: {self._language} | 行数: {len(self._code.splitlines())}[/dim]")
        self._do_analysis(self._code, self._language, self._file_path or "session")

    def do_cache(self, arg: str):
        """cache  -  查看缓存状态"""
        if not self.router.cache:
            console.print("[yellow]缓存未启用[/yellow]")
            return

        conn = self.router.cache.conn
        row = conn.execute("SELECT COUNT(*), SUM(LENGTH(result)) FROM cache").fetchone()
        count = row[0] or 0
        size = (row[1] or 0) / 1024

        table = Table(title="缓存状态", box=box.ROUNDED)
        table.add_column("指标", style="cyan")
        table.add_column("值", style="green")
        table.add_row("条目数", str(count))
        table.add_row("总大小", f"{size:.1f} KB")
        table.add_row("数据库路径", self.router.cache.db_path)
        console.print(table)

    def do_cache_clear(self, arg: str):
        """cache_clear  -  清空缓存"""
        if self.router.cache:
            self.router.cache.conn.execute("DELETE FROM cache")
            self.router.cache.conn.commit()
            console.print("[green]缓存已清空[/green]")

    def do_state(self, arg: str):
        """state  -  查看当前会话状态"""
        table = Table(title="会话状态", box=box.ROUNDED)
        table.add_column("属性", style="cyan")
        table.add_column("值", style="green")
        table.add_row("模式", _mode_label(self._mode))
        table.add_row("语言", self._language)
        table.add_row("文件", self._file_path or "(无)")
        table.add_row("代码行数", str(len(self._code.splitlines())) if self._code else "0")
        table.add_row("流式输出", "是" if self._streaming else "否")
        table.add_row("缓存", "已启用" if self.router.cache else "未启用")
        table.add_row("API", "已配置" if self.router.client else "[red]未配置[/red]")
        console.print(table)

    def do_stream(self, arg: str):
        """stream <on|off>  -  开关流式输出"""
        arg = arg.strip().lower()
        if arg == "off":
            self._streaming = False
            console.print("[yellow]流式输出已关闭[/yellow]")
        else:
            self._streaming = True
            console.print("[green]流式输出已开启[/green]")

    def do_clear(self, arg: str):
        """clear  -  清空终端"""
        console.clear()
        console.print(BANNER)

    def do_exit(self, arg: str):
        """exit  -  退出终端"""
        return self._do_quit()

    def do_quit(self, arg: str):
        """quit  -  退出终端"""
        return self._do_quit()

    def default(self, line: str):
        line = line.strip()
        if not line or line == "EOF":
            return
        # Try to interpret as file path for review
        p = pathlib.Path(line)
        if p.exists() and p.is_file():
            self.do_review(line)
        else:
            console.print(f"[red]未知命令: {line}[/red]")
            console.print("[dim]输入 help 查看可用命令[/dim]")

    # ── Help ──────────────────────────────────────────────

    def do_help(self, arg: str):
        """help  -  显示帮助"""
        console.print(BANNER)
        table = Table(title="命令列表", box=box.ROUNDED, show_lines=False)
        table.add_column("命令", style="cyan", no_wrap=True)
        table.add_column("说明", style="white")
        table.add_column("示例", style="dim")

        cmds = [
            ("review <file>", "代码审查", "review tests/sample.cpp"),
            ("learn <file>", "自由学习模式", "learn tests/sample.cpp"),
            ("plan <file>", "定思路学习（先想后写）", "plan tests/sample.cpp"),
            ("file <path>", "加载文件到会话", "file src/main.cpp"),
            ("code", "多行代码输入", "code → 粘贴 → .end"),
            ("analyze", "分析当前代码", "analyze"),
            ("mode <模式>", "切换模式", "mode review / learn / plan"),
            ("stream <on|off>", "开关流式输出", "stream off"),
            ("state", "查看会话状态", "state"),
            ("cache", "查看缓存状态", "cache"),
            ("cache_clear", "清空缓存", "cache_clear"),
            ("clear", "清空终端", "clear"),
            ("exit / quit", "退出", "exit"),
        ]
        for cmd, desc, eg in cmds:
            table.add_row(cmd, desc, eg)

        console.print(table)
        console.print("\n[dim]提示: 直接输入文件路径可快速进行代码审查[/dim]")

    # ── Internal ──────────────────────────────────────────

    def _show_code_preview(self, code: str, max_lines: int = 15):
        lines = code.splitlines()
        preview = "\n".join(lines[:max_lines])
        if len(lines) > max_lines:
            preview += f"\n[dim]... ({len(lines) - max_lines} more lines)[/dim]"
        console.print(Syntax(preview, self._language, theme="monokai", line_numbers=True))

    def _run_analysis(self, arg: str):
        arg = arg.strip()
        if arg:
            self.do_file(arg)
        if not self._code:
            console.print("[red]没有可分析的代码[/red]")
            return
        self._do_analysis(self._code, self._language, self._file_path or arg or "session")

    def _run_plan(self, arg: str):
        arg = arg.strip()
        if arg:
            try:
                p = pathlib.Path(arg)
                self._code = p.read_text(encoding="utf-8")
                self._language = _ext_to_lang(p.suffix.lstrip("."))
                self._file_path = str(p)
                console.print(f"[green]已加载:[/green] {arg}")
                self._show_code_preview(self._code)
            except FileNotFoundError:
                console.print(f"[red]文件不存在: {arg}[/red]")
                return

        if not self._code:
            console.print("[red]没有可分析的代码[/red]")
            return

        console.print()
        console.print("[bold cyan]请描述你的解题思路:[/bold cyan]")
        console.print("[dim](输入完成后按 Enter 两次提交)[/dim]")

        lines = []
        prev_empty = False
        while True:
            try:
                line = input("  > ")
                if line.strip() == "":
                    if prev_empty or not lines:
                        break
                    prev_empty = True
                else:
                    prev_empty = False
                lines.append(line)
            except EOFError:
                break
            except KeyboardInterrupt:
                console.print("\n[yellow]已取消[/yellow]")
                return

        intent = "\n".join(lines).strip()
        if not intent:
            console.print("[yellow]未输入思路，切换为自由学习模式[/yellow]")
            self._mode = AnalysisMode.LEARN_FREE

        self._do_analysis(self._code, self._language, self._file_path or "session", intent)

    def _do_analysis(self, code: str, language: str, file_path: str,
                     intent: Optional[str] = None):
        request = AnalysisRequest(
            code=code,
            language=language,
            mode=self._mode,
            user_intent=intent,
            file_path=file_path,
        )

        if self._streaming:
            self._run_stream_sync(request)
        else:
            self._run_sync(request)

    def _run_sync(self, request: AnalysisRequest):
        loop = self._get_loop()
        try:
            with console.status(f"[bold green]{_mode_label(self._mode)}中...[/bold green]"):
                result = loop.run_until_complete(self.router.route(request))
            formatted = format_result(result)
            console.print(Panel.fit(formatted, title=_mode_label(self._mode),
                                    border_style="cyan"))
        except Exception as e:
            console.print(f"[red]分析失败: {e}[/red]")

    def _run_stream_sync(self, request: AnalysisRequest):
        loop = self._get_loop()
        try:
            console.print(f"\n[bold]{_mode_label(self._mode)}中...[/bold]")

            accumulated = ""
            first_chunk = True

            async def collect_stream():
                nonlocal accumulated, first_chunk
                async for event in self.router.route_stream(request):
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
                            sys.stdout.write("\n")
                return accumulated

            try:
                loop.run_until_complete(collect_stream())
            except KeyboardInterrupt:
                console.print("\n[yellow]中断[/yellow]")

            if accumulated:
                sys.stdout.write("\n---\n")
                self._last_result = accumulated
            else:
                console.print("[yellow]未收到响应[/yellow]")

        except Exception as e:
            console.print(f"[red]错误: {e}[/red]")

    def _do_quit(self):
        console.print("[dim]再见![/dim]")
        if self.router:
            loop = self._get_loop()
            loop.run_until_complete(self.router.close())
            loop.close()
        return True  # Signal Cmd to exit

    def cmdloop(self, intro=None):
        console.print(BANNER)
        # Check config
        if not self.router.client:
            console.print("[yellow]⚠  API Key 未配置。请编辑 config.toml 填入 api_key[/yellow]")
        console.print()
        try:
            super().cmdloop(intro="")
        except KeyboardInterrupt:
            console.print("\n[dim]再见![/dim]")
            self._do_quit()


def main():
    terminal = AITerminal()
    try:
        terminal.cmdloop()
    finally:
        pass


if __name__ == "__main__":
    main()
