from fastapi.testclient import TestClient

from bound.main import app
from bound.models import Model, compute_cost_usd

client = TestClient(app)


def test_health():
    r = client.get("/v1/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_models_cloud_set_present():
    r = client.get("/v1/models")
    assert r.status_code == 200
    ids = {m["id"] for m in r.json()["models"]}
    assert {"claude-sonnet", "gpt-4o", "gemini-flash", "grok-3"}.issubset(ids)
    locations = {m["location"] for m in r.json()["models"]}
    assert "local" in locations


def test_models_include_cost_fields():
    r = client.get("/v1/models")
    for m in r.json()["models"]:
        assert "cost_per_1k_input" in m
        assert "cost_per_1k_output" in m


def test_complete_unknown_model_404():
    r = client.post("/v1/complete", json={"model": "nope", "prompt": "hi"})
    assert r.status_code == 404


def test_compute_cost_usd_basic():
    m = Model(
        id="x", provider="x", name="x", api_model="x", location="cloud",
        cost_per_1k_input=0.003, cost_per_1k_output=0.015,
    )
    # 1000 input tokens * $0.003 + 500 output * $0.015 = 0.003 + 0.0075 = 0.0105
    assert compute_cost_usd(m, 1000, 500) == 0.0105


def test_compute_cost_usd_free_local():
    m = Model(
        id="x", provider="x", name="x", api_model="x", location="local",
        cost_per_1k_input=0.0, cost_per_1k_output=0.0,
    )
    assert compute_cost_usd(m, 9999, 9999) == 0.0
