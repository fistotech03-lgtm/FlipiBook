FROM python:3.11-slim

WORKDIR /app

# System packages for git-based diffusers install and healthchecks
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    git \
    curl \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Default to lightweight CPU PyTorch wheel for local/CPU testing;
# pass --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cu124 on NVIDIA GPU servers.
ARG TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu

RUN pip install --no-cache-dir --default-timeout=1000 --retries 10 \
    --index-url ${TORCH_INDEX_URL} "torch>=2.5.0"

COPY requirements.txt .
RUN pip install --no-cache-dir --default-timeout=1000 --retries 10 \
    -r requirements.txt

COPY app/ ./app
COPY download_model.py .

ENV HOST=0.0.0.0
ENV PORT=8020
ENV MODEL_PATH=/app/models/FLUX.2-klein-4B
ENV LOCAL_FILES_ONLY=true
ENV PYTHONUNBUFFERED=1

EXPOSE 8020

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8020"]
