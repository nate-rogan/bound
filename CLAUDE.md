# Bound — Claude Code context

A minimal, stateless multi-provider LLM chain playground. Intentionally scoped: cloud + local models in one API, a chain UI with per-step cost/latency, inline replies, no accounts or database. Not a production router.

## Scope (what's in, what's out)

**In:**
- Five provider adapters (Anthropic, OpenAI, Google, xAI, Ollama)
- Three endpoints: `/v1/health`, `/v1/models`, `/v1/complete` — `/v1/complete` returns per-call `cost_usd`
- Static model registry (`data/models.json`) with per-model `cost_per_1k_input` / `cost_per_1k_output`
- Single-page vanilla HTML playground:
  - Multi-step prompt chains: each step picks a model + prompt; `{{prev}}` substitutes the prior step's output (or auto-prepend)
  - Inline reply from any completed trace entry; replies nest arbitrarily
  - Retry on a failed step resumes the chain from that point forward
  - Clear button resets outputs without touching the editor
  - Copy-as-Markdown export of the full trace
  - Per-step tokens / latency / cost display; aggregate totals
  - Vertical rail UI: numbered chips, provider-colored model avatars, pulse on the in-flight step

**Out:** Auth, API keys, sessions (server-side), spend tracking, routing strategies, task types, server-side flow persistence, caching, admin pages, node management, circuit breakers, retries, database, streaming.

The server stays stateless — chain and reply state live entirely in the browser. If a request would push state onto the server (save chains, user accounts, rate limiting), push back — that's out of scope.

## Layout

- `src/bound/main.py` — FastAPI app, 3 routes, static mount
- `src/bound/models.py` — pydantic schemas, `load_models()`, `compute_cost_usd()` helper
- `src/bound/providers/*.py` — one adapter per provider, single `complete()` method
- `data/models.json` — static model registry; drives the dropdown and cost math
- `frontend/index.html` + `frontend/app.js` — the entire UI (no build step)
- `docs/` — internal planning notes (gitignored; not in the public tree)

## Conventions

- No database. Nothing to persist.
- Provider failures surface as `HTTPException(502)` — no retry, no fallback.
- Cost math is server-side. The client never knows rates; it just sums `cost_usd` from responses.
- `.env` is gitignored. Local development keys never leave the machine.
- Frontend has NO build step — plain HTML/JS served by FastAPI's `StaticFiles`.

## Deploy

- Fly.io app name: `bound`
- Tailscale installed in the Docker image so the instance can reach the on-prem Ollama node
- Stateless — no volumes

## Commands

- `PYTHONPATH=src python -m uvicorn bound.main:app --port 8080` — local dev (works from any Python env with deps installed)
- `PYTHONPATH=src pytest tests/ -v` — smoke tests
- `fly deploy` — push to Fly.io
