# Bound

Multi-provider LLM chain playground with local GPU support.

Chain calls across Claude, GPT-4o, Gemini, Grok, and any Ollama model running on
your own hardware — pipe the output of one model into the next, see tokens /
latency / cost per step, and reply to any step inline. One unified API,
cloud and local models side by side in the same flow.

## Why

Every provider has its own playground. Every chain tool (LangChain, Langflow,
n8n) targets production pipelines. Bound is the space in between: a transparent
sandbox where you can mix local + cloud in a single chain, see real cost per
step, and share the trace. No signup, no database, no accounts.

Good for: comparing models on the same prompt, mixing private/local steps with
public/cloud steps, demoing what a multi-model flow actually costs.

## Quick Start

1. Clone and install: `pip install -e .`
2. Copy `.env.example` to `.env` and fill in provider API keys
3. Run: `uvicorn bound.main:app --port 8080`
4. Open http://localhost:8080 → build a chain → Run

## Playground

- Each step picks a model and a prompt
- Reference the previous step's output with `{{prev}}` (auto-prepended if omitted)
- **+ Add step** to extend the chain, **✕** to remove
- **▶ Run chain** runs steps sequentially, stops on first error
- **↻ Retry** on a failed step resumes from that point forward (earlier outputs are kept)
- **Clear** wipes the trace and step outputs without touching the editor
- After a step completes, **↳ Reply** on its trace entry to send a follow-up
  (replies nest arbitrarily deep; `Ctrl+Enter` to send)
- **⧉ Copy as Markdown** in the trace header copies the whole run as a shareable Markdown doc
- Totals bar sums tokens, latency, and cost across steps + replies

## API

- `POST /v1/complete` — send a prompt to any model; returns content, tokens, latency, and `cost_usd`
- `GET /v1/models` — list available models with pricing and cloud/local tag
- `GET /v1/health` — health check

## Local Inference

Bound connects to Ollama over Tailscale for local GPU inference.
Set `OLLAMA_BASE_URL` to your Tailscale IP (e.g. `http://100.x.y.z:11434`).
Local models are priced at $0 — switch any step in a chain to local to drop
its marginal cost to zero.

## Stack

Python 3.12, FastAPI, vanilla HTML + JS playground (no build step), Ollama.
