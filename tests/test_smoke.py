"""Smoke tests for cache and models."""

import sys
import pathlib

_project_root = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_project_root))

from python.models import AnalysisMode, AnalysisRequest, AnalysisResult, Finding
from python.cache import Cache


def test_cache_set_get():
    c = Cache(db_path=":memory:", ttl_seconds=3600)

    result = AnalysisResult(
        success=True,
        mode=AnalysisMode.REVIEW,
        findings=[Finding("error", 5, "test message", "test fix", "syntax")],
        summary="all good",
        tokens_used=42,
        latency_ms=100.0,
    )

    code = "int main() { return 0; }"
    c.set(code, AnalysisMode.REVIEW, result)

    cached = c.get(code, AnalysisMode.REVIEW)
    assert cached is not None
    assert cached.success
    assert len(cached.findings) == 1
    assert cached.findings[0].severity == "error"
    assert cached.from_cache

    c.close()
    print("test_cache_set_get: PASSED")


def test_cache_miss():
    c = Cache(db_path=":memory:", ttl_seconds=1)
    result = c.get("nonexistent", AnalysisMode.REVIEW)
    assert result is None
    c.close()
    print("test_cache_miss: PASSED")


def test_models():
    req = AnalysisRequest(
        code="int x = 1;",
        language="cpp",
        mode=AnalysisMode.LEARN_PLAN,
        user_intent="declare and initialize a variable",
    )
    assert req.code == "int x = 1;"
    assert req.mode == AnalysisMode.LEARN_PLAN
    print("test_models: PASSED")


if __name__ == "__main__":
    test_models()
    test_cache_set_get()
    test_cache_miss()
    print("\nAll tests passed!")
