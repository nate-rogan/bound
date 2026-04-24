import os
import time

import anthropic

from bound.providers.base import BaseProvider, InferenceRequest, InferenceResponse


class ClaudeProvider(BaseProvider):
    def __init__(self) -> None:
        self._client = anthropic.AsyncAnthropic(
            api_key=os.environ.get("ANTHROPIC_API_KEY", "")
        )

    @property
    def name(self) -> str:
        return "anthropic"

    async def complete(self, request: InferenceRequest, api_model_str: str) -> InferenceResponse:
        system_str = request.system or "You are a helpful assistant."
        messages = [{"role": "user", "content": request.prompt}]

        start = time.monotonic()
        message = await self._client.messages.create(
            model=api_model_str,
            max_tokens=request.max_tokens,
            system=system_str,
            messages=messages,
        )
        latency_ms = int((time.monotonic() - start) * 1000)
        return InferenceResponse(
            provider=self.name,
            content=message.content[0].text,
            input_tokens=message.usage.input_tokens,
            output_tokens=message.usage.output_tokens,
            latency_ms=latency_ms,
        )
