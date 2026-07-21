from typing import List

from python.models import AnalysisMode, AnalysisResult, Finding


SEVERITY_ICONS = {
    "error": "[red]✗[/red]",
    "warning": "[yellow]⚠[/yellow]",
    "info": "[blue]ℹ[/blue]",
    "hint": "[dim]💡[/dim]",
}

SEVERITY_SORT = {"error": 0, "warning": 1, "info": 2, "hint": 3}
CATEGORY_LABELS = {
    "syntax": "语法",
    "logic": "逻辑",
    "style": "风格",
    "security": "安全",
    "performance": "性能",
}


def format_review_result(result: AnalysisResult) -> str:
    lines = []
    if result.from_cache:
        lines.append("[dim](来自缓存)[/dim]")

    if result.summary:
        lines.append(f"\n[bold]总结:[/bold] {result.summary}")

    findings = sorted(result.findings, key=lambda f: SEVERITY_SORT.get(f.severity, 9))
    if findings:
        lines.append(f"\n[bold]发现 {len(findings)} 个问题:[/bold]")
        for f in findings:
            icon = SEVERITY_ICONS.get(f.severity, "?")
            cat = CATEGORY_LABELS.get(f.category, f.category)
            loc = f"第{f.line}行" if f.line else ""
            lines.append(f"  {icon} [{f.severity}] [{cat}] {loc}")
            lines.append(f"    {f.message}")
            if f.suggestion:
                lines.append(f"    [green]→ {f.suggestion}[/green]")
    else:
        lines.append("\n[green]未发现问题 ✓[/green]")

    if result.tokens_used:
        lines.append(f"\n[dim]tokens: {result.tokens_used} | 延迟: {result.latency_ms:.0f}ms[/dim]")

    if result.error:
        lines.append(f"\n[red]错误: {result.error}[/red]")

    return "\n".join(lines)


def format_learn_plan_result(result: AnalysisResult) -> str:
    lines = []
    if result.from_cache:
        lines.append("[dim](来自缓存)[/dim]")

    import json
    try:
        alignment = json.loads(result.plan_alignment) if result.plan_alignment else {}
    except json.JSONDecodeError:
        alignment = {}

    plan = alignment.get("plan", {})
    impl = alignment.get("implementation", {})

    # Plan assessment
    lines.append("\n[bold]思路评估:[/bold]")
    if plan.get("correct"):
        lines.append(f"  [green]✓ 思路正确[/green] (评分: {plan.get('score', '?')}/10)")
    else:
        lines.append(f"  [red]✗ 思路有问题[/red] (评分: {plan.get('score', '?')}/10)")
    for issue in plan.get("issues", []):
        lines.append(f"    [yellow]→ {issue}[/yellow]")

    # Implementation alignment
    lines.append(f"\n[bold]代码与思路一致性:[/bold]")
    if impl.get("matches_plan"):
        lines.append(f"  [green]✓ 代码忠实实现了思路[/green] (评分: {impl.get('score', '?')}/10)")
    else:
        lines.append(f"  [yellow]⚠ 实现与思路有偏差[/yellow] (评分: {impl.get('score', '?')}/10)")
    for gap in impl.get("gaps", []):
        lines.append(f"    [yellow]→ {gap}[/yellow]")

    # Findings
    findings = sorted(result.findings, key=lambda f: SEVERITY_SORT.get(f.severity, 9))
    if findings:
        lines.append(f"\n[bold]代码问题 ({len(findings)}):[/bold]")
        for f in findings[:5]:
            icon = SEVERITY_ICONS.get(f.severity, "?")
            loc = f"第{f.line}行" if f.line else ""
            lines.append(f"  {icon} {loc} {f.message}")
            if f.suggestion:
                lines.append(f"    [green]→ {f.suggestion}[/green]")

    # Hints
    if result.hints:
        lines.append(f"\n[bold]改进提示:[/bold]")
        for i, hint in enumerate(result.hints, 1):
            lines.append(f"  {i}. {hint}")

    if result.tokens_used:
        lines.append(f"\n[dim]tokens: {result.tokens_used} | 延迟: {result.latency_ms:.0f}ms[/dim]")

    return "\n".join(lines)


def format_learn_free_result(result: AnalysisResult) -> str:
    lines = []
    if result.from_cache:
        lines.append("[dim](来自缓存)[/dim]")

    if result.explanation:
        lines.append(f"\n[bold]代码意图推测:[/bold]")
        lines.append(f"  {result.explanation}")

    if result.suggestions:
        lines.append(f"\n[bold]做得好的地方:[/bold]")
        for s in result.suggestions:
            lines.append(f"  [green]✓ {s}[/green]")

    findings = sorted(result.findings, key=lambda f: SEVERITY_SORT.get(f.severity, 9))
    if findings:
        lines.append(f"\n[bold]需要改进 ({len(findings)}):[/bold]")
        for f in findings[:5]:
            icon = SEVERITY_ICONS.get(f.severity, "?")
            loc = f"第{f.line}行" if f.line else ""
            lines.append(f"  {icon} {loc} {f.message}")
            if f.suggestion:
                lines.append(f"    [green]→ {f.suggestion}[/green]")
    else:
        lines.append("\n[green]未发现明显问题 ✓[/green]")

    if result.hints:
        lines.append(f"\n[bold]学习提示:[/bold]")
        for i, hint in enumerate(result.hints, 1):
            lines.append(f"  {i}. {hint}")

    if result.tokens_used:
        lines.append(f"\n[dim]tokens: {result.tokens_used} | 延迟: {result.latency_ms:.0f}ms[/dim]")

    return "\n".join(lines)


def format_result(result: AnalysisResult) -> str:
    if not result.success:
        return f"[red]分析失败: {result.error}[/red]"

    if result.mode == AnalysisMode.REVIEW:
        return format_review_result(result)
    elif result.mode == AnalysisMode.LEARN_PLAN:
        return format_learn_plan_result(result)
    elif result.mode == AnalysisMode.LEARN_FREE:
        return format_learn_free_result(result)
    return f"Unknown mode: {result.mode}"
