import json
import os
from pathlib import Path

from pydantic import BaseModel


class Model(BaseModel):
    id: str
    provider: str
    name: str
    api_model: str
    location: str  # "cloud" or "local"
    cost_per_1k_input: float = 0.0
    cost_per_1k_output: float = 0.0


class CompleteRequest(BaseModel):
    prompt: str
    model: str
    system: str = ""
    max_tokens: int = 1024


class CompleteResponse(BaseModel):
    model: str
    provider: str
    content: str
    input_tokens: int
    output_tokens: int
    latency_ms: int
    cost_usd: float


class ModelsResponse(BaseModel):
    models: list[Model]


_DEFAULT_MODELS_PATH = Path(__file__).resolve().parents[2] / "data" / "models.json"
_MODELS_PATH = Path(os.environ.get("BOUND_MODELS_FILE") or _DEFAULT_MODELS_PATH)


def load_models() -> list[Model]:
    data = json.loads(_MODELS_PATH.read_text())
    return [Model(**m) for m in data["models"]]


def compute_cost_usd(model: Model, input_tokens: int, output_tokens: int) -> float:
    return round(
        (input_tokens / 1000) * model.cost_per_1k_input
        + (output_tokens / 1000) * model.cost_per_1k_output,
        6,
    )
