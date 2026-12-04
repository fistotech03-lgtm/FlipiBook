import os

try:
    import torch
    HAS_TORCH = True
except ImportError:
    torch = None
    HAS_TORCH = False


def _detect_device() -> str:
    forced = os.getenv("DEVICE", "").strip().lower()
    if forced in ("cuda", "mps", "cpu", "metal"):
        return forced
    if HAS_TORCH and torch.cuda.is_available():
        return "cuda"
    if HAS_TORCH and hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def _detect_dtype(device: str):
    if not HAS_TORCH:
        return "auto"
    forced = os.getenv("TORCH_DTYPE", "").strip().lower()
    if forced == "bfloat16":
        return torch.bfloat16
    if forced == "float16":
        return torch.float16
    if forced == "float32":
        return torch.float32
    if device == "cuda":
        return torch.bfloat16
    if device == "mps":
        return torch.bfloat16
    return torch.float32


class Settings:
    BASE_DIR: str = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

    # Backend mode: "diffusers" (GPU VPS), "gguf" (low-RAM / Apple Metal via sd-cli), "cloudflare" (Workers AI), or "auto"
    BACKEND_MODE: str = os.getenv("BACKEND_MODE", "auto").strip().lower()

    # Cloudflare Workers AI settings (used when BACKEND_MODE=cloudflare)
    CLOUDFLARE_ACCOUNT_ID: str = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    CLOUDFLARE_API_TOKEN: str = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    CLOUDFLARE_FLUX_MODEL: str = os.getenv("CLOUDFLARE_FLUX_MODEL", "@cf/black-forest-labs/flux-2-klein-4b").strip()
    CLOUDFLARE_TIMEOUT_SEC: float = float(os.getenv("CLOUDFLARE_TIMEOUT_SEC", "120"))

    MODEL_ID: str = os.getenv("MODEL_ID", "black-forest-labs/FLUX.2-klein-4B")
    DEFAULT_LOCAL_MODEL_DIR: str = os.path.join(BASE_DIR, "models", "FLUX.2-klein-4B")
    MODEL_PATH: str = os.getenv("MODEL_PATH", DEFAULT_LOCAL_MODEL_DIR)
    LOCAL_FILES_ONLY: bool = os.getenv("LOCAL_FILES_ONLY", "true").lower() in ("1", "true", "yes")
    HF_TOKEN: str | None = os.getenv("HF_TOKEN") or None

    # GGUF / stable-diffusion.cpp paths (used when BACKEND_MODE=gguf)
    SD_CLI_BIN: str = os.getenv("SD_CLI_BIN", os.path.join(BASE_DIR, "bin", "sd-cli"))
    GGUF_DIR: str = os.path.join(BASE_DIR, "models", "FLUX.2-klein-4B-GGUF")
    GGUF_DIFFUSION_MODEL: str = os.getenv(
        "GGUF_DIFFUSION_MODEL",
        os.path.join(GGUF_DIR, "flux-2-klein-4b-Q4_K_M.gguf"),
    )
    GGUF_LLM_MODEL: str = os.getenv(
        "GGUF_LLM_MODEL",
        os.path.join(GGUF_DIR, "Qwen3-4B-Q4_K_M.gguf"),
    )
    GGUF_VAE_MODEL: str = os.getenv(
        "GGUF_VAE_MODEL",
        os.path.join(MODEL_PATH, "vae", "diffusion_pytorch_model.safetensors"),
    )
    GGUF_OFFLOAD_CPU: bool = os.getenv("GGUF_OFFLOAD_CPU", "true").lower() in ("1", "true", "yes")
    GGUF_MMAP: bool = os.getenv("GGUF_MMAP", "true").lower() in ("1", "true", "yes")
    GGUF_DISABLE_PREFETCH: bool = os.getenv("GGUF_DISABLE_PREFETCH", "true").lower() in ("1", "true", "yes")
    GGUF_MAX_VRAM: str = os.getenv("GGUF_MAX_VRAM", "1.4")
    GGUF_FLASH_ATTN: bool = os.getenv("GGUF_FLASH_ATTN", "true").lower() in ("1", "true", "yes")
    GGUF_MAX_EDIT_SIDE: int = int(os.getenv("GGUF_MAX_EDIT_SIDE", "768"))
    GGUF_TIMEOUT_SEC: float = float(os.getenv("GGUF_TIMEOUT_SEC", "600"))

    DEVICE: str = _detect_device()
    DTYPE = _detect_dtype(DEVICE)
    DTYPE_NAME: str = str(DTYPE).replace("torch.", "")

    # Offload modules between GPU and CPU RAM to fit ~13 GB VRAM cards (RTX 3090/4070/4080)
    ENABLE_CPU_OFFLOAD: bool = os.getenv(
        "ENABLE_CPU_OFFLOAD", "true" if DEVICE == "cuda" else "false"
    ).lower() in ("1", "true", "yes")
    ENABLE_ATTENTION_SLICING: bool = os.getenv("ENABLE_ATTENTION_SLICING", "false").lower() in (
        "1",
        "true",
        "yes",
    )
    PRELOAD_MODEL: bool = os.getenv("PRELOAD_MODEL", "false").lower() in ("1", "true", "yes")

    # FLUX.2-klein-4B is step-distilled (optimal at 4 steps, guidance_scale 1.0)
    DEFAULT_STEPS: int = int(os.getenv("DEFAULT_STEPS", "4"))
    DEFAULT_GUIDANCE_SCALE: float = float(os.getenv("DEFAULT_GUIDANCE_SCALE", "1.0"))
    DEFAULT_WIDTH: int = int(os.getenv("DEFAULT_WIDTH", "1024"))
    DEFAULT_HEIGHT: int = int(os.getenv("DEFAULT_HEIGHT", "1024"))
    MAX_WIDTH: int = int(os.getenv("MAX_WIDTH", "1536"))
    MAX_HEIGHT: int = int(os.getenv("MAX_HEIGHT", "1536"))

    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", "8020"))
    MAX_CONCURRENT_INFERENCE: int = int(os.getenv("MAX_CONCURRENT_INFERENCE", "1"))
    MAX_QUEUE_WAIT_SEC: float = float(os.getenv("MAX_QUEUE_WAIT_SEC", "600"))


settings = Settings()
