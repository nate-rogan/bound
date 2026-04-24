from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class InferenceRequest:
    prompt: str
    system: str = ""
    max_tokens: int = 1024


@dataclass
class InferenceResponse:
    provider: str
    content: str
    input_tokens: int
    output_tokens: int
    latency_ms: int


class BaseProvider(ABC):
    @property
    @abstractmethod
    def name(self) -> str: ...

    @abstractmethod
    async def complete(self, request: InferenceRequest, api_model_str: str) -> InferenceResponse: ...
