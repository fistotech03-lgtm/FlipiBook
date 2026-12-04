import base64
import io
import logging
import os
import random
import subprocess
import tempfile
import threading
import time
from typing import List, Optional, Tuple

from PIL import Image
from app.config import settings

logger = logging.getLogger("FluxKleinEngine")
logging.basicConfig(level=logging.INFO)


def snap_dimension(value: int, maximum: int, minimum: int = 256, step: int = 16) -> int:
    """Clamp and snap pixel dimension to a multiple of 16 for FLUX.2 latent alignment."""
    clamped = max(minimum, min(int(value), maximum))
    snapped = (clamped // step) * step
    return max(minimum, snapped)


def decode_base64_image(data: str) -> Image.Image:
    """Decode raw base64 or data URI string into an RGB PIL Image."""
    if not data or not isinstance(data, str):
        raise ValueError("Empty or invalid image payload.")
    payload = data.strip()
    if payload.startswith("data:") and "," in payload:
        payload = payload.split(",", 1)[1]
    raw_bytes = base64.b64decode(payload, validate=True)
    img = Image.open(io.BytesIO(raw_bytes))
    return img.convert("RGB")


def decode_bytes_image(raw_bytes: bytes) -> Image.Image:
    """Decode raw image bytes into an RGB PIL Image."""
    img = Image.open(io.BytesIO(raw_bytes))
    return img.convert("RGB")


def encode_image(image: Image.Image, output_format: str = "png") -> Tuple[bytes, str]:
    """Encode a PIL Image into bytes and return (bytes, mime_type)."""
    fmt = output_format.lower()
    buf = io.BytesIO()
    if fmt == "jpeg":
        image.convert("RGB").save(buf, format="JPEG", quality=92, optimize=True)
        return buf.getvalue(), "image/jpeg"
    if fmt == "webp":
        image.convert("RGB").save(buf, format="WEBP", quality=92, method=4)
        return buf.getvalue(), "image/webp"
    image.save(buf, format="PNG")
    return buf.getvalue(), "image/png"


class FluxKleinEngine:
    _instance: Optional["FluxKleinEngine"] = None
    _init_lock = threading.Lock()

    def __init__(self):
        self.pipe = None
        self._load_lock = threading.Lock()
        self._infer_lock = threading.Lock()
        self._load_error: Optional[str] = None

    @classmethod
    def get_instance(cls) -> "FluxKleinEngine":
        if cls._instance is None:
            with cls._init_lock:
                if cls._instance is None:
                    cls._instance = cls()
        return cls._instance

    def gguf_ready(self) -> bool:
        return (
            os.path.isfile(settings.SD_CLI_BIN)
            and os.path.isfile(settings.GGUF_DIFFUSION_MODEL)
            and os.path.isfile(settings.GGUF_LLM_MODEL)
            and os.path.isfile(settings.GGUF_VAE_MODEL)
        )

    def diffusers_ready(self) -> bool:
        return os.path.isfile(os.path.join(settings.MODEL_PATH, "model_index.json"))

    def cloudflare_ready(self) -> bool:
        return bool(settings.CLOUDFLARE_ACCOUNT_ID and settings.CLOUDFLARE_API_TOKEN)

    def active_backend_mode(self) -> str:
        mode = settings.BACKEND_MODE
        if mode in ("gguf", "diffusers", "cloudflare"):
            return mode
        # Auto mode: prefer diffusers on CUDA; else GGUF sd-cli when local; else Cloudflare if configured
        if settings.DEVICE == "cuda":
            return "diffusers"
        if self.gguf_ready():
            return "gguf"
        if self.diffusers_ready():
            return "diffusers"
        if self.cloudflare_ready():
            return "cloudflare"
        return "diffusers"

    def local_model_ready(self) -> bool:
        mode = self.active_backend_mode()
        if mode == "gguf":
            return self.gguf_ready()
        if mode == "cloudflare":
            return self.cloudflare_ready()
        return self.diffusers_ready()

    def _resolve_model_source(self) -> str:
        if self.diffusers_ready():
            return settings.MODEL_PATH
        if settings.LOCAL_FILES_ONLY:
            raise FileNotFoundError(
                f"Local FLUX.2-klein-4B weights not found at '{settings.MODEL_PATH}'. "
                "Run 'python3 download_model.py' inside image_convert/ or mount the downloaded model directory to /app/models/FLUX.2-klein-4B."
            )
        return settings.MODEL_ID

    def load(self):
        mode = self.active_backend_mode()
        if mode == "cloudflare":
            if not self.cloudflare_ready():
                raise ValueError(
                    "Cloudflare Workers AI credentials missing. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN."
                )
            return None

        if mode == "gguf":
            if not self.gguf_ready():
                raise FileNotFoundError(
                    "GGUF weights or sd-cli binary not found. "
                    f"Expected sd-cli at '{settings.SD_CLI_BIN}', diffusion GGUF at '{settings.GGUF_DIFFUSION_MODEL}', "
                    f"LLM GGUF at '{settings.GGUF_LLM_MODEL}', and VAE at '{settings.GGUF_VAE_MODEL}'."
                )
            return None

        if self.pipe is not None:
            return self.pipe

        with self._load_lock:
            if self.pipe is not None:
                return self.pipe

            import torch
            from diffusers import Flux2KleinPipeline

            source = self._resolve_model_source()
            local_only = source == settings.MODEL_PATH or settings.LOCAL_FILES_ONLY
            logger.info(
                f"Loading FLUX.2-klein-4B from '{source}' "
                f"(device={settings.DEVICE}, dtype={settings.DTYPE_NAME}, "
                f"cpu_offload={settings.ENABLE_CPU_OFFLOAD}, local_only={local_only})..."
            )
            t0 = time.time()

            try:
                load_kwargs = {
                    "torch_dtype": settings.DTYPE,
                    "local_files_only": local_only,
                }
                if settings.HF_TOKEN and not local_only:
                    load_kwargs["token"] = settings.HF_TOKEN

                pipe = Flux2KleinPipeline.from_pretrained(source, **load_kwargs)

                if settings.ENABLE_ATTENTION_SLICING and hasattr(pipe, "enable_attention_slicing"):
                    pipe.enable_attention_slicing()

                if settings.DEVICE == "cuda" and settings.ENABLE_CPU_OFFLOAD:
                    pipe.enable_model_cpu_offload()
                else:
                    pipe = pipe.to(settings.DEVICE)

                self.pipe = pipe
                self._load_error = None
                logger.info(f"FLUX.2-klein-4B loaded in {time.time() - t0:.2f}s.")
                return self.pipe
            except Exception as exc:
                self._load_error = str(exc)
                logger.error(f"Failed to load FLUX.2-klein-4B: {exc}")
                raise

    def warmup(self):
        try:
            self.load()
        except Exception as exc:
            logger.warning(f"Background warmup skipped/failed: {exc}")

    def _build_generator(self, seed: Optional[int]):
        import torch

        resolved_seed = seed if seed is not None else random.randint(0, 2**31 - 1)
        gen_device = "cuda" if (settings.DEVICE == "cuda" and not settings.ENABLE_CPU_OFFLOAD) else "cpu"
        generator = torch.Generator(device=gen_device).manual_seed(resolved_seed)
        return resolved_seed, generator

    def _run_sd_cli(
        self,
        prompt: str,
        width: int,
        height: int,
        num_inference_steps: int,
        guidance_scale: float,
        seed: Optional[int],
        ref_images: Optional[List[Image.Image]] = None,
    ) -> Tuple[Image.Image, int, int, int]:
        self.load()
        resolved_seed = seed if seed is not None else random.randint(0, 2**31 - 1)
        w = snap_dimension(width, settings.MAX_WIDTH)
        h = snap_dimension(height, settings.MAX_HEIGHT)

        with tempfile.TemporaryDirectory(prefix="flux_klein_") as tmpdir:
            out_path = os.path.join(tmpdir, "output.png")
            cmd = [
                settings.SD_CLI_BIN,
                "--diffusion-model", settings.GGUF_DIFFUSION_MODEL,
                "--llm", settings.GGUF_LLM_MODEL,
                "--vae", settings.GGUF_VAE_MODEL,
                "--cfg-scale", str(guidance_scale),
                "--steps", str(num_inference_steps),
                "-W", str(w),
                "-H", str(h),
                "-s", str(resolved_seed),
                "-p", prompt,
                "-o", out_path,
            ]
            if settings.GGUF_OFFLOAD_CPU:
                cmd.append("--offload-to-cpu")
            if settings.GGUF_MMAP:
                cmd.append("--mmap")
            if settings.GGUF_DISABLE_PREFETCH:
                cmd.append("--disable-prefetch")
            if settings.GGUF_MAX_VRAM:
                cmd.extend(["--max-vram", str(settings.GGUF_MAX_VRAM)])
            if settings.GGUF_FLASH_ATTN:
                cmd.extend(["--flash-attn", "off,diffusion=on"])
            cmd.append("--vae-tiling")

            if ref_images:
                for idx, ref_img in enumerate(ref_images):
                    ref_path = os.path.join(tmpdir, f"ref_{idx}.png")
                    ref_img.convert("RGB").save(ref_path, format="PNG")
                    cmd.extend(["-r", ref_path])

            logger.info(f"Running sd-cli ({w}x{h}, steps={num_inference_steps}, refs={len(ref_images or [])})...")
            t0 = time.time()
            with self._infer_lock:
                proc = subprocess.run(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    timeout=settings.GGUF_TIMEOUT_SEC,
                )
            if proc.returncode != 0 or not os.path.isfile(out_path):
                tail = (proc.stdout or "").strip()[-800:]
                self._load_error = tail or f"sd-cli exited with code {proc.returncode}"
                raise RuntimeError(f"sd-cli inference failed: {self._load_error}")

            self._load_error = None
            logger.info(f"sd-cli finished in {time.time() - t0:.2f}s.")
            with Image.open(out_path) as generated:
                final_img = generated.convert("RGB").copy()
            return final_img, final_img.width, final_img.height, resolved_seed

    def _run_cloudflare(
        self,
        prompt: str,
        width: int,
        height: int,
        seed: Optional[int],
        ref_images: Optional[List[Image.Image]] = None,
    ) -> Tuple[Image.Image, int, int, int]:
        import requests

        self.load()
        resolved_seed = seed if seed is not None else random.randint(0, 2**31 - 1)
        w = snap_dimension(width, settings.MAX_WIDTH)
        h = snap_dimension(height, settings.MAX_HEIGHT)

        url = (
            f"https://api.cloudflare.com/client/v4/accounts/"
            f"{settings.CLOUDFLARE_ACCOUNT_ID}/ai/run/{settings.CLOUDFLARE_FLUX_MODEL}"
        )
        form_data = {
            "prompt": prompt,
            "width": str(w),
            "height": str(h),
        }

        files = []
        if ref_images:
            # Cloudflare FLUX.2 limits up to 4 input images, each strictly smaller than 512x512
            for idx, img in enumerate(ref_images[:4]):
                resized = img.convert("RGB").copy()
                if max(resized.width, resized.height) >= 512:
                    resized.thumbnail((504, 504), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                resized.save(buf, format="PNG")
                files.append((f"input_image_{idx}", (f"input_{idx}.png", buf.getvalue(), "image/png")))

        logger.info(
            f"Calling Cloudflare Workers AI ({settings.CLOUDFLARE_FLUX_MODEL}, {w}x{h}, refs={len(files)})..."
        )
        resp = requests.post(
            url,
            headers={"Authorization": f"Bearer {settings.CLOUDFLARE_API_TOKEN}"},
            data=form_data,
            files=files if files else None,
            timeout=settings.CLOUDFLARE_TIMEOUT_SEC,
        )
        payload = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
        if not resp.ok or not payload.get("success", True):
            err_list = payload.get("errors") or []
            err_msg = err_list[0].get("message") if err_list and isinstance(err_list[0], dict) else resp.text[:400]
            self._load_error = err_msg
            raise RuntimeError(f"Cloudflare Workers AI failed ({resp.status_code}): {err_msg}")

        b64_img = (payload.get("result") or {}).get("image")
        if not b64_img:
            raise RuntimeError("Cloudflare Workers AI returned no image data.")

        self._load_error = None
        out_img = decode_base64_image(b64_img)
        return out_img, out_img.width, out_img.height, resolved_seed

    def generate(
        self,
        prompt: str,
        width: int = 1024,
        height: int = 1024,
        num_inference_steps: int = 4,
        guidance_scale: float = 1.0,
        seed: Optional[int] = None,
    ) -> Tuple[Image.Image, int, int, int]:
        mode = self.active_backend_mode()
        if mode == "cloudflare":
            return self._run_cloudflare(prompt=prompt, width=width, height=height, seed=seed)
        if mode == "gguf":
            return self._run_sd_cli(
                prompt=prompt,
                width=width,
                height=height,
                num_inference_steps=num_inference_steps,
                guidance_scale=guidance_scale,
                seed=seed,
            )

        pipe = self.load()
        w = snap_dimension(width, settings.MAX_WIDTH)
        h = snap_dimension(height, settings.MAX_HEIGHT)
        resolved_seed, generator = self._build_generator(seed)

        with self._infer_lock:
            result = pipe(
                prompt=prompt,
                width=w,
                height=h,
                num_inference_steps=num_inference_steps,
                guidance_scale=guidance_scale,
                generator=generator,
            )
            out_image = result.images[0]

        return out_image, out_image.width, out_image.height, resolved_seed

    def edit(
        self,
        prompt: str,
        images: List[Image.Image],
        width: Optional[int] = None,
        height: Optional[int] = None,
        num_inference_steps: int = 4,
        guidance_scale: float = 1.0,
        seed: Optional[int] = None,
    ) -> Tuple[Image.Image, int, int, int]:
        if not images:
            raise ValueError("At least one input image is required for image editing/correction.")

        primary = images[0]
        raw_w = width if width is not None else primary.width
        raw_h = height if height is not None else primary.height

        mode = self.active_backend_mode()
        if mode == "cloudflare":
            if width is None and height is None and max(raw_w, raw_h) > settings.MAX_WIDTH:
                scale = settings.MAX_WIDTH / float(max(raw_w, raw_h))
                raw_w = int(round(raw_w * scale))
                raw_h = int(round(raw_h * scale))
            target_w = snap_dimension(raw_w, settings.MAX_WIDTH)
            target_h = snap_dimension(raw_h, settings.MAX_HEIGHT)
            return self._run_cloudflare(
                prompt=prompt,
                width=target_w,
                height=target_h,
                seed=seed,
                ref_images=images,
            )

        if mode == "gguf":
            if width is None and height is None and settings.GGUF_MAX_EDIT_SIDE > 0:
                longest = max(raw_w, raw_h)
                if longest > settings.GGUF_MAX_EDIT_SIDE:
                    scale = settings.GGUF_MAX_EDIT_SIDE / float(longest)
                    raw_w = int(round(raw_w * scale))
                    raw_h = int(round(raw_h * scale))
            target_w = snap_dimension(raw_w, settings.MAX_WIDTH)
            target_h = snap_dimension(raw_h, settings.MAX_HEIGHT)
            return self._run_sd_cli(
                prompt=prompt,
                width=target_w,
                height=target_h,
                num_inference_steps=num_inference_steps,
                guidance_scale=guidance_scale,
                seed=seed,
                ref_images=images,
            )

        target_w = snap_dimension(raw_w, settings.MAX_WIDTH)
        target_h = snap_dimension(raw_h, settings.MAX_HEIGHT)

        pipe = self.load()
        image_arg = primary if len(images) == 1 else images
        resolved_seed, generator = self._build_generator(seed)

        with self._infer_lock:
            result = pipe(
                prompt=prompt,
                image=image_arg,
                width=target_w,
                height=target_h,
                num_inference_steps=num_inference_steps,
                guidance_scale=guidance_scale,
                generator=generator,
            )
            out_image = result.images[0]

        return out_image, out_image.width, out_image.height, resolved_seed
