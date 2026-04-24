import os
import time

import httpx

from bound.providers.base import BaseProvider, InferenceRequest, InferenceResponse


class OllamaProvider(BaseProvider):
    def __init__(self) -> None:
        self._base_url = os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")

    @property
    def name(self) -> str:
        return "ollama"

    async def complete(self, request: InferenceRequest, api_model_str: str) -> InferenceResponse:
        start = time.monotonic()
        _timeout = httpx.Timeout(connect=5.0, read=120.0, write=30.0, pool=5.0)
        async with httpx.AsyncClient(base_url=self._base_url, timeout=_timeout) as client:
            prompt = f"{request.system}\n\n{request.prompt}" if request.system else request.prompt
            resp = await client.post(
                "/api/generate",
                json={"model": api_model_str, "prompt": prompt, "stream": False},
            )
            resp.raise_for_status()
            data = resp.json()

        latency_ms = int((time.monotonic() - start) * 1000)
        return InferenceResponse(
            provider=self.name,
            content=data["response"],
            input_tokens=data.get("prompt_eval_count", 0),
            output_tokens=data.get("eval_count", 0),
            latency_ms=latency_ms,
        )
