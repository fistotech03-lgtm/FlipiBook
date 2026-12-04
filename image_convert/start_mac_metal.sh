#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export BACKEND_MODE=gguf
export HOST=0.0.0.0
export PORT=8020
exec ./venv/bin/uvicorn app.main:app --host "$HOST" --port "$PORT"
