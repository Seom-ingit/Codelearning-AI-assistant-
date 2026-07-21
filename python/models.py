from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional


class AnalysisMode(Enum):
    REVIEW = "review"
    LEARN_PLAN = "learn_plan"
    LEARN_FREE = "learn_free"


@dataclass
class AnalysisRequest:
    code: str
    language: str = "cpp"
    mode: AnalysisMode = AnalysisMode.REVIEW
    user_intent: Optional[str] = None
    file_path: Optional[str] = None
    line_start: Optional[int] = None
    line_end: Optional[int] = None


@dataclass
class Finding:
    severity: str
    line: Optional[int]
    message: str
    suggestion: Optional[str] = None
    category: str = ""


@dataclass
class AnalysisResult:
    success: bool
    mode: AnalysisMode
    findings: List[Finding] = field(default_factory=list)
    explanation: Optional[str] = None
    plan_alignment: Optional[str] = None
    suggestions: List[str] = field(default_factory=list)
    hints: List[str] = field(default_factory=list)
    summary: str = ""
    tokens_used: int = 0
    latency_ms: float = 0.0
    from_cache: bool = False
    error: Optional[str] = None
