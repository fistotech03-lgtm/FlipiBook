# FlipiBook FLUX.2-klein-4B Image Microservice

Standalone Text-to-Image and Text-Guided Image Correction microservice powered by **`black-forest-labs/FLUX.2-klein-4B`**, designed to run completely independently from `language_convert` and the main Node.js backend.

---

## Model Analysis (`black-forest-labs/FLUX.2-klein-4B`)

- **Architecture**: `Flux2KleinPipeline` (4B `Flux2Transformer2DModel` + `Qwen3ForCausalLM` text encoder + `AutoencoderKLFlux2` VAE + `FlowMatchEulerDiscreteScheduler`)
- **Unified Capabilities**:
  - **Text-to-Image**: Generates high-resolution images from positive prose prompts.
  - **Image-to-Image / Correction with Text**: Accepts a primary input image (or multiple reference images) + natural language edit instruction.
- **Step-Distilled**: Optimized for **4 inference steps** (`num_inference_steps=4`, `guidance_scale=1.0`). Positive prompts only (no negative prompt).
- **License**: Apache 2.0 (`gated: false` — no Hugging Face token required).
- **Local Download Footprint**:
  - Diffusers pipeline files only (recommended): **~15.99 GB**
  - Full repo including duplicate `flux-2-klein-4b.safetensors`: **~23.74 GB**
- **Hardware Requirements**:
  - **GPU (Recommended)**: NVIDIA GPU with **~13 GB+ VRAM** (RTX 3090 / 4070 / 4080 / A10G / L4) using `bfloat16` + `ENABLE_CPU_OFFLOAD=true`.
  - **Mac / CPU note**: Standard `bfloat16` weights require ~16 GB memory; Docker Desktop on macOS has no MPS GPU passthrough and will OOM on an 8 GB Mac. Use a GPU server for Docker deployment.

---

## Folder Structure

```text
image_convert/
├── app/
│   ├── __init__.py
│   ├── config.py          # Device, dtype, offload & local model path settings
│   ├── engine.py          # Flux2KleinPipeline singleton (T2I & Image Correction)
│   ├── main.py            # FastAPI endpoints (/health, /generate, /edit, /jobs/*)
│   └── schemas.py         # Pydantic request/response schemas
├── models/                # Local downloaded weights (FLUX.2-klein-4B)
├── download_model.py      # Offline Hugging Face snapshot downloader
├── test_image_service.py  # Local smoke test
├── requirements.txt
├── Dockerfile
├── .dockerignore
└── README.md
```

---

## Step 1: Download Model Entirely to Local

```bash
cd image_convert
python3 -m venv venv
source venv/bin/activate
pip install huggingface_hub
python3 download_model.py
```

This downloads the Diffusers pipeline files (~15.99 GB) into `image_convert/models/FLUX.2-klein-4B`.

---

## Step 2: Run Independently in Docker

From the repository root:

```bash
# Ensure shared network exists (one-time)
docker network create dokploy-network

# Start only the image microservice (independent of language_convert on :8010)
docker compose -f docker-compose.image.yml up -d --build
```

> On an NVIDIA GPU server, uncomment the `deploy.resources.reservations.devices` block in `docker-compose.image.yml` before starting.

---

## API Endpoints (Port `8020`)

- `GET /health` — Service readiness, device, local weight status.
- `POST /generate` — Text-to-Image (returns JSON with `image_base64`).
- `POST /generate/binary` — Text-to-Image (returns raw PNG/JPEG/WEBP bytes).
- `POST /edit` — Image Correction with Text (`image_base64` or `reference_images_base64` + `prompt`).
- `POST /edit/upload` — Multipart form upload for image correction (`image` file + `prompt`).
- `POST /jobs/generate`, `POST /jobs/edit`, `GET /jobs/{job_id}` — Async job queue endpoints.
