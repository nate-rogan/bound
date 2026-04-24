import os
import time

from openai import AsyncOpenAI

from bound.providers.base import BaseProvider, InferenceRequest, InferenceResponse

_BASE_URL = "https://api.x.ai/v1"


class GrokProvider(BaseProvider):
    def __init__(self) -> None:
        self._client = AsyncOpenAI(
            api_key=os.environ.get("GROK_API_KEY", ""),
            base_url=_BASE_URL,
        )

    @property
    def name(self) -> str:
        return "xai"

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
