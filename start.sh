#!/bin/sh
# Tailscale failure must NOT kill Bound — Ollama just becomes unavailable, cloud providers still work.

echo "=== Bound startup ==="

echo "Starting tailscaled..."
tailscaled --state=/var/lib/tailscale/tailscaled.state --socket=/var/run/tailscale/tailscaled.sock &

_ts_wait=0
while [ ! -S /var/run/tailscale/tailscaled.sock ] && [ $_ts_wait -lt 10 ]; do
    sleep 1
    _ts_wait=$((_ts_wait + 1))
done

if [ -n "$TS_AUTHKEY" ]; then
    tailscale up --authkey="$TS_AUTHKEY" --hostname=bound-fly --accept-routes --reset \
        && echo "Tailscale connected: $(tailscale ip -4 2>/dev/null)" \
        || echo "WARNING: Tailscale failed — Ollama will be unavailable"
else
    echo "WARNING: TS_AUTHKEY not set — Tailscale disabled"
fi

echo "Starting Bound on :${PORT:-8080}..."
exec uvicorn bound.main:app --host 0.0.0.0 --port "${PORT:-8080}"
