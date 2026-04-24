FROM python:3.12-slim
WORKDIR /app

# Tailscale + curl
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl ca-certificates && \
    curl -fsSL https://tailscale.com/install.sh | sh && \
    mkdir -p /var/run/tailscale /var/lib/tailscale && \
    rm -rf /var/lib/apt/lists/*

COPY pyproject.toml .
COPY src/ src/
RUN pip install --no-cache-dir .

COPY data/models.json data/models.json
COPY frontend/ frontend/

COPY start.sh .
RUN chmod +x start.sh

EXPOSE 8080
CMD ["./start.sh"]
