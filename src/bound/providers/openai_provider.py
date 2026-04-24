import os
import time

from openai import AsyncOpenAI

from bound.providers.base import BaseProvider, InferenceRequest, InferenceResponse


class OpenAIProvider(BaseProvider):
    def __init__(self) -> None:
        self._client = AsyncOpenAI(api_key=os.environ.get("OPENAI_API_KEY", ""))

    @property
    def name(self) -> str:
        return "openai"

    async def complete(self, request: InferenceRequest, api_model_str: str) -> InferenceResponse:
        messages = []
        if request.system:
            messages.append({"role": "system", "content": request.system})
        messages.append({"role": "user", "content": request.prompt})

        start = time.monotonic()
        resp = await self._client.chat.completions.create(
            model=api_model_str,
            max_tokens=request.max_tokens,
            messages=messages,
        )
        latency_ms = int((time.monotonic() - start) * 1000)
        return InferenceResponse(
            provider=self.name,
            content=resp.choices[0].message.content or "",
            input_tokens=resp.usage.prompt_tokens,
            output_tokens=resp.usage.completion_tokens,
            latency_ms=latency_ms,
        )
