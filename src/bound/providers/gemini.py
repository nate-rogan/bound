import os
import time

from google import genai
from google.genai import types

from bound.providers.base import BaseProvider, InferenceRequest, InferenceResponse


class GeminiProvider(BaseProvider):
    def __init__(self) -> None:
        self._api_key = os.environ.get("GEMINI_API_KEY", "")
        self._client: genai.Client | None = None

    @property
    def name(self) -> str:
        return "google"

    def _get_client(self) -> genai.Client:
        if self._client is None:
            self._client = genai.Client(api_key=self._api_key)
        return self._client

    async def complete(self, request: InferenceRequest, api_model_str: str) -> InferenceResponse:
        contents = f"{request.system}\n\n{request.prompt}" if request.system else request.prompt
        config = types.GenerateContentConfig(max_output_tokens=request.max_tokens)

        start = time.monotonic()
        response = await self._get_client().aio.models.generate_content(
            model=api_model_str,
            contents=contents,
            config=config,
        )
        latency_ms = int((time.monotonic() - start) * 1000)
        usage = response.usage_metadata
        output_tokens = (usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0)
        return InferenceResponse(
            provider=self.name,
            content=response.text or "",
            input_tokens=usage.prompt_token_count or 0,
            output_tokens=output_tokens,
            latency_ms=latency_ms,
        )
