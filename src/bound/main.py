import logging
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from bound.models import (
    CompleteRequest,
    CompleteResponse,
    ModelsResponse,
    compute_cost_usd,
    load_models,
)
from bound.providers.base import BaseProvider, InferenceRequest
from bound.providers.claude import ClaudeProvider
from bound.providers.gemini import GeminiProvider
from bound.providers.grok import GrokProvider
from bound.providers.ollama import OllamaProvider
from bound.providers.openai_provider import OpenAIProvider

_logger = logging.getLogger(__name__)

app = FastAPI(
    title="Bound",
    version="0.1.0",
    description="Minimal multi-provider LLM inference demo.",
)

_MODELS = {m.id: m for m in load_models()}
_ADAPTERS: dict[str, BaseProvider] = {
    "anthropic": ClaudeProvider(),
    "openai": OpenAIProvider(),
    "google": GeminiProvider(),
    "xai": GrokProvider(),
    "ollama": OllamaProvider(),
}


@app.get("/v1/health")
async def health() -> dict:
    return {"status": "ok"}


@app.get("/v1/models", response_model=ModelsResponse)
async def list_models() -> ModelsResponse:
    return ModelsResponse(models=list(_MODELS.values()))


@app.post("/v1/complete", response_model=CompleteResponse)
async def complete(req: CompleteRequest) -> CompleteResponse:
    model = _MODELS.get(req.model)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Unknown model: {req.model}")
    adapter = _ADAPTERS.get(model.provider)
    if adapter is None:
        raise HTTPException(status_code=500, detail=f"No adapter for provider: {model.provider}")

    try:
        result = await adapter.complete(
            InferenceRequest(prompt=req.prompt, system=req.system, max_tokens=req.max_tokens),
            model.api_model,
        )
    except Exception as exc:
        _logger.exception("Inference failed")
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return CompleteResponse(
        model=req.model,
        provider=model.provider,
        content=result.content,
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
        latency_ms=result.latency_ms,
        cost_usd=compute_cost_usd(model, result.input_tokens, result.output_tokens),
    )


_frontend_candidates = [
    os.environ.get("BOUND_FRONTEND_DIR"),
    "/app/frontend",
    str(Path(__file__).resolve().parents[2] / "frontend"),
]
for _candidate in _frontend_candidates:
    if _candidate and Path(_candidate).is_dir():
        app.mount("/", StaticFiles(directory=_candidate, html=True), name="frontend")
        break
