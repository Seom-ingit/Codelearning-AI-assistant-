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
        lang_obj = Language(mod.language())
        parser = Parser(lang_obj)
        _parsers[lang] = parser
        return parser
    except ImportError:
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
    func_count = 0

    _walk_node(tree.root_node, findings, _get_func_counter_ref())
    func_count = _count_funcs(tree.root_node)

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
                func_count = max(func_count, len(clang_result.functions))
        except Exception:
            pass

    return ASTResult(success=True, findings=findings, functions=func_count)


def _count_funcs(node) -> int:
    count = 0
    if node.type in ("function_definition", "function_declaration",
                       "method_definition", "method_declaration",
                       "function_item", "constructor_declaration"):
        count += 1
    for child in node.children:
        count += _count_funcs(child)
    return count


def _get_func_counter_ref():
    class Ref:
        def __init__(self): self.val = 0
    return Ref()


def _walk_node(node, findings: list, counter) -> None:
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
        _walk_node(child, findings, counter)


def get_supported_languages() -> list:
    return SUPPORTED_LANGS


def get_available_languages() -> list:
    available = []
    for lang in SUPPORTED_LANGS:
        if _get_parser(lang) is not None:
            available.append(lang)
    return available
