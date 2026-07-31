"""Multi-language AST analysis engine using Tree-sitter."""

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ASTFinding:
    severity: str
    line: Optional[int]
    message: str
    suggestion: str = ""
    category: str = "syntax"


@dataclass
class ASTResult:
    success: bool = True
    findings: list = field(default_factory=list)
    functions: int = 0
    functions_detail: list = field(default_factory=list)
    error: str = ""


LANGUAGE_MAP = {
    "python": "tree_sitter_python",
    "javascript": "tree_sitter_javascript",
    "typescript": "tree_sitter_typescript",
    "c": "tree_sitter_c",
    "cpp": "tree_sitter_cpp",
    "cc": "tree_sitter_cpp",
    "cxx": "tree_sitter_cpp",
    "h": "tree_sitter_c",
    "hpp": "tree_sitter_cpp",
    "go": "tree_sitter_go",
    "rust": "tree_sitter_rust",
    "java": "tree_sitter_java",
    "csharp": "tree_sitter_c_sharp",
    "cs": "tree_sitter_c_sharp",
    "json": "tree_sitter_json",
}

SUPPORTED_LANGS = sorted(LANGUAGE_MAP.keys())

_parsers = {}


def _get_parser(language: str):
    lang = language.lower()
    if lang in _parsers:
        return _parsers[lang]

    module_name = LANGUAGE_MAP.get(lang)
    if not module_name:
        return None

    try:
        mod = __import__(module_name, fromlist=["language"])
        from tree_sitter import Language, Parser
        # Some packages expose language_* instead of language (e.g. tree_sitter_typescript)
        lang_fn = getattr(mod, "language", None)
        if lang_fn is None:
            lang_fn = getattr(mod, "language_typescript", None) or getattr(mod, "language_tsx", None)
        if lang_fn is None:
            return None
        lang_obj = Language(lang_fn())
        parser = Parser(lang_obj)
        _parsers[lang] = parser
        return parser
    except (ImportError, AttributeError):
        return None


def analyze_code(code: str, language: str) -> ASTResult:
    parser = _get_parser(language)
    if parser is None:
        if language not in LANGUAGE_MAP:
            return ASTResult(success=False, error=f"Language '{language}' not supported")
        return ASTResult(success=False, error=f"Tree-sitter parser for '{language}' not installed")

    try:
        tree = parser.parse(code.encode("utf-8"))
    except Exception as e:
        return ASTResult(success=False, error=str(e))

    findings = []
    funcs_detail = []

    _walk_node(tree.root_node, findings)
    funcs_detail = _extract_functions(tree.root_node, code)

    # If tree-sitter produced no errors, also try libclang for C++ depth
    if language in ("cpp", "c", "cc", "cxx", "h", "hpp") and len(findings) == 0:
        try:
            from python.ast_bridge import analyze_code as clang_analyze
            clang_result = clang_analyze(code, language)
            if clang_result and clang_result.success:
                for f in clang_result.findings:
                    findings.append(ASTFinding(
                        severity=f.severity, line=f.line,
                        message=f.message, suggestion=f.suggestion,
                        category=f.category,
                    ))
                for cf in clang_result.functions:
                    funcs_detail.append({
                        "name": cf.name,
                        "return_type": cf.return_type,
                        "params": cf.params,
                        "line_start": cf.line_start,
                        "line_end": cf.line_end,
                    })
        except Exception:
            pass

    # Deduplicate findings by (line, message)
    seen = set()
    deduped = []
    for f in findings:
        key = (f.line, f.message)
        if key not in seen:
            seen.add(key)
            deduped.append(f)

    # Deduplicate functions_detail by (name, line_start) - clang results take priority
    seen_funcs = set()
    unified_funcs = []
    for f in funcs_detail:
        key = (f.get("name"), f.get("line_start"))
        if key not in seen_funcs:
            seen_funcs.add(key)
            unified_funcs.append(f)
        else:
            # Merge: clang result has return_type/params, tree-sitter has signature
            for i, existing in enumerate(unified_funcs):
                if (existing.get("name"), existing.get("line_start")) == key:
                    if f.get("return_type") and not existing.get("return_type"):
                        unified_funcs[i] = f
                    elif f.get("signature") and not existing.get("signature"):
                        existing["signature"] = f["signature"]
                    break

    return ASTResult(success=True, findings=deduped, functions=len(unified_funcs), functions_detail=unified_funcs)


FUNC_NODE_TYPES = {
    "function_definition", "function_declaration",
    "method_definition", "method_declaration",
    "function_item", "constructor_declaration",
    "arrow_function", "generator_function",
}

def _extract_functions(node, source_code: str, depth: int = 0) -> list:
    result = []
    if depth > 200:
        return result
    if node.type in FUNC_NODE_TYPES:
        name = _get_func_name(node, source_code)
        sig = _get_func_signature(node, source_code)
        result.append({
            "name": name,
            "signature": sig,
            "line_start": node.start_point[0] + 1,
            "line_end": node.end_point[0] + 1,
        })
    for child in node.children:
        result.extend(_extract_functions(child, source_code, depth + 1))
    return result


def _get_func_name(node, source_code: str) -> str:
    lines = source_code.split("\n")
    line = lines[node.start_point[0]] if node.start_point[0] < len(lines) else ""
    # Try to find name from node children
    for child in node.children:
        if child.type == "name" or child.type == "identifier":
            try:
                return child.text.decode("utf-8")
            except Exception:
                pass
    if node.children:
        first = node.children[0]
        if first.type in ("type", "identifier") and first.children:
            for c in first.children:
                if c.type in ("name", "identifier"):
                    try:
                        return c.text.decode("utf-8")
                    except Exception:
                        pass
    # Fallback: parse from source line
    import re
    m = re.match(r'(?:async\s+)?(?:function\s*)?(?:def\s+)?(\w+)\s*\(', line)
    if m:
        return m.group(1)
    m = re.match(r'(?:\w+\s+)?(\w+)\s*\([^)]*\)\s*(?:const|->|\{)', line)
    if m:
        return m.group(1)
    return line.strip().split("(")[0].split()[-1] if "(" in line else "?" if line.strip() else ""


def _get_func_signature(node, source_code: str) -> str:
    lines = source_code.split("\n")
    start = node.start_point[0]
    end = node.end_point[0]
    if start >= len(lines):
        return ""
    sig_lines = []
    brace_depth = 0
    for i in range(start, min(end + 1, len(lines))):
        line = lines[i]
        sig_lines.append(line)
        brace_depth += line.count("{") - line.count("}")
        if brace_depth > 0:
            break
        if i > start and "{" in line:
            break
    return " ".join(s.strip() for s in sig_lines if s.strip())[:200]


def _walk_node(node, findings: list) -> None:
    # Detect ERROR nodes (syntax errors)
    if node.type == "ERROR":
        line = node.start_point[0] + 1
        snippet = node.text.decode("utf-8", errors="replace")[:60].replace("\n", "\\n")
        findings.append(ASTFinding(
            severity="error",
            line=line,
            message=f"语法错误: {snippet}" if snippet else "语法解析错误",
            category="syntax",
        ))

    # Detect missing node (incomplete syntax)
    if node.is_missing:
        line = node.start_point[0] + 1
        parent_type = node.parent.type if node.parent else "?"
        findings.append(ASTFinding(
            severity="error",
            line=line,
            message=f"缺少必要的语法元素 ({node.type} in {parent_type})",
            category="syntax",
        ))

    for child in node.children:
        _walk_node(child, findings)


def get_supported_languages() -> list:
    return SUPPORTED_LANGS


def get_available_languages() -> list:
    available = []
    for lang in SUPPORTED_LANGS:
        if _get_parser(lang) is not None:
            available.append(lang)
    return available
