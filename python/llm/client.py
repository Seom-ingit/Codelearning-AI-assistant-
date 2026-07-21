import json
import time
from typing import AsyncIterator, Optional

import httpx

from python.llm.prompts import (
    LEARN_FREE_SYSTEM, LEARN_FREE_USER,
    LEARN_PLAN_SYSTEM, LEARN_PLAN_USER,
    REVIEW_SYSTEM, REVIEW_USER,
    LEARN_PATH_SYSTEM, LEARN_PATH_USER,
    SIMULATE_OUTPUT_SYSTEM, SIMULATE_OUTPUT_USER,
    PRACTICE_ANSWER_SYSTEM, PRACTICE_ANSWER_USER,
    ROUTE_GEN_SYSTEM, ROUTE_GEN_USER,
    ASK_SYSTEM, ASK_USER,
)
from python.models import AnalysisMode, AnalysisRequest, AnalysisResult, Finding


class DeepSeekClient:
    def __init__(self, api_key: str, base_url: str = "https://api.deepseek.com",
                 model: str = "deepseek-v4-flash", timeout: float = 30.0):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout
        self.client = httpx.AsyncClient(timeout=httpx.Timeout(timeout))

    async def analyze(self, request: AnalysisRequest) -> AnalysisResult:
        start = time.time()
        try:
            system_prompt, user_prompt, params = self._build_request(request)
            raw = await self._call(system_prompt, user_prompt, params)
            result = self._parse_response(raw, request.mode)
            result.latency_ms = (time.time() - start) * 1000
            usage = raw.get("usage", {})
            result.tokens_used = usage.get("total_tokens", 0)
            return result
        except Exception as e:
            return AnalysisResult(
                success=False,
                mode=request.mode,
                error=str(e),
                latency_ms=(time.time() - start) * 1000,
            )

    async def analyze_stream(self, request: AnalysisRequest) -> AsyncIterator[dict]:
        system_prompt, user_prompt, params = self._build_request(request)

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": True,
            **params,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        }

        url = f"{self.base_url}/v1/chat/completions"
        buffer = ""
        async with self.client.stream("POST", url, json=payload, headers=headers) as resp:
            async for chunk in resp.aiter_bytes():
                buffer += chunk.decode("utf-8", errors="replace")
                while "\n\n" in buffer:
                    event, buffer = buffer.split("\n\n", 1)
                    for line in event.split("\n"):
                        if not line.startswith("data: "):
                            continue
                        data = line[6:]
                        if data.strip() == "[DONE]":
                            yield {"type": "done", "content": ""}
                            return
                        try:
                            parsed = json.loads(data)
                            delta = parsed.get("choices", [{}])[0].get("delta", {})
                            content = delta.get("content", "")
                            if content:
                                yield {"type": "text", "content": content}
                        except json.JSONDecodeError:
                            pass
        yield {"type": "done", "content": ""}

    def _build_request(self, request: AnalysisRequest) -> tuple[str, str, dict]:
        if request.mode in (AnalysisMode.REVIEW, AnalysisMode.LEARN_FREE):
            system = LEARN_FREE_SYSTEM
            user = LEARN_FREE_USER.format(language=request.language, code=request.code)
            params = {"temperature": 0.1, "max_tokens": 1024}
        elif request.mode == AnalysisMode.LEARN_PLAN:
            system = LEARN_PLAN_SYSTEM
            user = LEARN_PLAN_USER.format(
                language=request.language,
                intent=request.user_intent or "",
                code=request.code,
            )
            params = {"temperature": 0.1, "max_tokens": 1024}
        else:
            raise ValueError(f"Unknown mode: {request.mode}")
        return system, user, params

    async def _call(self, system_prompt: str, user_prompt: str, params: dict) -> dict:
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            **params,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        resp = await self.client.post(
            f"{self.base_url}/v1/chat/completions",
            json=payload,
            headers=headers,
        )
        resp.raise_for_status()
        return resp.json()

    def _parse_response(self, raw: dict, mode: AnalysisMode) -> AnalysisResult:
        content = raw.get("choices", [{}])[0].get("message", {}).get("content", "")
        content = _strip_fences(content)

        try:
            data = json.loads(content)
        except json.JSONDecodeError:
            return AnalysisResult(
                success=False,
                mode=mode,
                error=f"Failed to parse AI response: {content[:300]}...",
            )

        findings = [
            Finding(
                severity=f.get("severity", "info"),
                line=f.get("line"),
                message=f.get("msg") or f.get("message", ""),
                suggestion=f.get("fix") or f.get("suggestion"),
                category=f.get("cat") or f.get("category", ""),
            )
            for f in data.get("findings", [])
        ]

        result = AnalysisResult(
            success=True,
            mode=mode,
            findings=findings,
            summary=data.get("summary", ""),
        )

        if mode == AnalysisMode.LEARN_PLAN:
            plan = data.get("plan_assessment", {})
            impl = data.get("implementation_assessment", {})
            result.plan_alignment = json.dumps({"plan": plan, "implementation": impl}, ensure_ascii=False)
            result.hints = data.get("hints", [])

        elif mode == AnalysisMode.LEARN_FREE:
            result.explanation = data.get("intent") or data.get("inferred_intent", "")
            result.suggestions = data.get("good") or data.get("good_points", [])
            result.hints = data.get("hints", [])

        return result

    async def mini_hint(self, code: str, language: str) -> list[str]:
        """Ultra-light LLM call. ~30 tokens output, ~1s latency."""
        from python.llm.prompts import SHALLOW_SYSTEM, SHALLOW_USER

        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": SHALLOW_SYSTEM},
                {"role": "user", "content": SHALLOW_USER.format(
                    language=language, code=code)},
            ],
            "temperature": 0.0,
            "max_tokens": 64,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        resp = await self.client.post(
            f"{self.base_url}/v1/chat/completions",
            json=payload, headers=headers,
        )
        resp.raise_for_status()
        raw = resp.json()
        content = raw["choices"][0]["message"]["content"]
        try:
            data = json.loads(_strip_fences(content))
            return data.get("hints", [])
        except json.JSONDecodeError:
            return []

    async def simulate_output(self, code: str, language: str) -> dict:
        """Simulate code execution via LLM. Returns {stdout, stderr, exit_code}."""
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": SIMULATE_OUTPUT_SYSTEM.format(language=language)},
                {"role": "user", "content": SIMULATE_OUTPUT_USER.format(
                    language=language, code=code)},
            ],
            "temperature": 0.0,
            "max_tokens": 256,
        }
        if "deepseek" in self.model.lower():
            payload["thinking"] = {"type": "disabled"}
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        resp = await self.client.post(
            f"{self.base_url}/v1/chat/completions",
            json=payload, headers=headers,
        )
        resp.raise_for_status()
        raw = resp.json()
        choices = raw.get("choices", [])
        if not choices:
            return {"stdout": "(无输出)", "stderr": "API 返回异常: 无 choices", "exit_code": 1}
        content = choices[0].get("message", {}).get("content", "")

        if not content:
            return {"stdout": "(无输出)", "stderr": "", "exit_code": 0}

        content = _strip_fences(content)
        try:
            data = json.loads(content)
            return {
                "stdout": data.get("stdout", content),
                "stderr": data.get("stderr", ""),
                "exit_code": data.get("exit_code", 0),
            }
        except json.JSONDecodeError:
            return {"stdout": content, "stderr": "", "exit_code": 0}

    async def practice_answer(self, language: str, topic: str) -> str:
        """Generate practice exercise reference answer."""
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": PRACTICE_ANSWER_SYSTEM.format(
                    language=language, topic=topic)},
                {"role": "user", "content": PRACTICE_ANSWER_USER.format(
                    language=language, topic=topic)},
            ],
            "temperature": 0.0,
            "max_tokens": 512,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        resp = await self.client.post(
            f"{self.base_url}/v1/chat/completions",
            json=payload, headers=headers,
        )
        resp.raise_for_status()
        raw = resp.json()
        content = raw["choices"][0]["message"]["content"]
        return _strip_fences(content)

    async def generate_route(self, idea: str) -> dict:
        """Generate a learning route from a user's idea. Returns {language, topics}."""
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": ROUTE_GEN_SYSTEM},
                {"role": "user", "content": ROUTE_GEN_USER.format(idea=idea)},
            ],
            "temperature": 0.2,
            "max_tokens": 512,
        }
        if "deepseek" in self.model.lower():
            payload["thinking"] = {"type": "disabled"}
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        resp = await self.client.post(
            f"{self.base_url}/v1/chat/completions",
            json=payload, headers=headers,
        )
        resp.raise_for_status()
        raw = resp.json()
        choices = raw.get("choices", [])
        if not choices:
            return {"language": "python", "topics": []}
        content = choices[0].get("message", {}).get("content", "")
        try:
            data = json.loads(_strip_fences(content))
            return {
                "language": data.get("language", "python"),
                "topics": data.get("topics", []),
            }
        except (json.JSONDecodeError, KeyError, TypeError):
            return {"language": "python", "topics": []}

    async def ask_about_code_stream(self, selection: str, question: str, language: str) -> AsyncIterator[dict]:
        """Stream answer about selected code/text."""
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": ASK_SYSTEM},
                {"role": "user", "content": ASK_USER.format(
                    language=language, selection=selection, question=question)},
            ],
            "stream": True,
            "temperature": 0.1,
            "max_tokens": 1024,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        }
        url = f"{self.base_url}/v1/chat/completions"
        buffer = ""
        async with self.client.stream("POST", url, json=payload, headers=headers) as resp:
            async for chunk in resp.aiter_bytes():
                buffer += chunk.decode("utf-8", errors="replace")
                while "\n\n" in buffer:
                    event, buffer = buffer.split("\n\n", 1)
                    for line in event.split("\n"):
                        if not line.startswith("data: "):
                            continue
                        data = line[6:]
                        if data.strip() == "[DONE]":
                            yield {"type": "done", "content": ""}
                            return
                        try:
                            parsed = json.loads(data)
                            delta = parsed.get("choices", [{}])[0].get("delta", {})
                            content = delta.get("content", "")
                            if content:
                                yield {"type": "text", "content": content}
                        except json.JSONDecodeError:
                            pass
        yield {"type": "done", "content": ""}

    async def learn_topic_stream(self, language: str, topic: str) -> AsyncIterator[dict]:
        """Stream learning content for a topic."""
        language = language or "cpp"
        lang_short = {"python": "py", "javascript": "js", "typescript": "ts",
                      "cpp": "cpp", "c": "c", "go": "go", "rust": "rs",
                      "java": "java", "csharp": "cs"}.get(language, language)

        system = LEARN_PATH_SYSTEM.format(language=language, topic=topic, lang=lang_short)
        user = LEARN_PATH_USER.format(language=language, topic=topic)

        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "stream": True,
            "temperature": 0.3,
            "max_tokens": 2048,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        }

        url = f"{self.base_url}/v1/chat/completions"
        buffer = ""
        async with self.client.stream("POST", url, json=payload, headers=headers) as resp:
            async for chunk in resp.aiter_bytes():
                buffer += chunk.decode("utf-8", errors="replace")
                while "\n\n" in buffer:
                    event, buffer = buffer.split("\n\n", 1)
                    for line in event.split("\n"):
                        if not line.startswith("data: "):
                            continue
                        data = line[6:]
                        if data.strip() == "[DONE]":
                            yield {"type": "done", "content": ""}
                            return
                        try:
                            parsed = json.loads(data)
                            delta = parsed.get("choices", [{}])[0].get("delta", {})
                            content = delta.get("content", "")
                            if content:
                                yield {"type": "text", "content": content}
                        except json.JSONDecodeError:
                            pass
        yield {"type": "done", "content": ""}

    async def close(self):
        await self.client.aclose()


def _strip_fences(text: str) -> str:
    text = text.strip()
    for fence in ("```json", "```"):
        if text.startswith(fence):
            text = text[len(fence):]
        if text.endswith("```"):
            text = text[:-3]
    return text.strip()
