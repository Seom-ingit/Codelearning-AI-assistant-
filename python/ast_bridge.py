"""Bridge to C++ AST analysis engine with graceful fallback."""

import os
import json
import pathlib
from typing import Optional
from dataclasses import dataclass, field


_ast_module = None

try:
    if os.environ.get("AI_ASSISTANT_SKIP_AST") != "1":
        from python import _ast_bindings  # type: ignore
        _ast_module = _ast_bindings
except ImportError:
    _ast_module = None


@dataclass
class ASTFunction:
    name: str = ""
    return_type: str = ""
    params: list = field(default_factory=list)
    line_start: int = 0
    line_end: int = 0


@dataclass
class ASTVariable:
    name: str = ""
    type: str = ""
    line: int = 0
    initialized: bool = False


@dataclass
class ASTFinding:
    severity: str = "info"
    line: Optional[int] = None
    message: str = ""
    suggestion: str = ""
    category: str = ""


@dataclass
class ASTResult:
    functions: list = field(default_factory=list)
    global_vars: list = field(default_factory=list)
    findings: list = field(default_factory=list)
    success: bool = True
    error: str = ""

    def to_dict(self) -> dict:
        return {
            "functions": [
                {"name": f.name, "return_type": f.return_type,
                 "params": f.params, "line_start": f.line_start, "line_end": f.line_end}
                for f in self.functions
            ],
            "global_vars": [
                {"name": v.name, "type": v.type, "line": v.line, "initialized": v.initialized}
                for v in self.global_vars
            ],
            "findings": [
                {"severity": f.severity, "line": f.line, "message": f.message,
                 "suggestion": f.suggestion, "category": f.category}
                for f in self.findings
            ],
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False, indent=2)


def _native_to_ast_result(native) -> ASTResult:
    functions = [
        ASTFunction(
            name=f.name,
            return_type=f.return_type,
            params=list(getattr(f, "params", [])),
            line_start=f.line_start,
            line_end=f.line_end,
        )
        for f in native.functions
    ]
    global_vars = [
        ASTVariable(name=v.name, type=v.type, line=v.line, initialized=v.initialized)
        for v in native.global_vars
    ]
    findings = [
        ASTFinding(
            severity=f.severity,
            line=f.line.value if hasattr(f.line, 'value') else f.line,
            message=f.message,
            suggestion=f.suggestion,
            category=f.category,
        )
        for f in native.findings
    ]
    return ASTResult(functions=functions, global_vars=global_vars, findings=findings)


def analyze_file(file_path: str) -> Optional[ASTResult]:
    if _ast_module is None:
        return None

    try:
        native = _ast_module.analyze_file(file_path)
        if native is not None:
            return _native_to_ast_result(native)
    except Exception:
        pass

    # Fallback: read file and use analyze_code
    try:
        p = pathlib.Path(file_path)
        code = p.read_text(encoding="utf-8")
        ext = p.suffix.lstrip(".")
        lang = {"py": "python", "cpp": "cpp", "cc": "cpp", "c": "c",
                "h": "c", "hpp": "cpp", "js": "javascript"}.get(ext, ext)
        return analyze_code(code, lang)
    except Exception as e:
        return ASTResult(success=False, error=str(e))


def analyze_code(code: str, language: str = "cpp") -> Optional[ASTResult]:
    if _ast_module is None:
        return None

    if language not in ("c", "cpp", "cc", "cxx", "h", "hpp"):
        return None  # Only C/C++ supported by this engine

    try:
        native = _ast_module.analyze_code(code, language)
        return _native_to_ast_result(native)
    except Exception as e:
        return ASTResult(success=False, error=str(e))


def is_available() -> bool:
    return _ast_module is not None
