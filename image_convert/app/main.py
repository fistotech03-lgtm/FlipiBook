import asyncio
import base64
import threading
import time
import uuid
from collections import OrderedDict
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from app.config import settings
from app.engine import (
    FluxKleinEngine,
    decode_base64_image,
    decode_bytes_image,
    encode_image,
)
from app.schemas import (
    ImageCorrectionRequest,
    ImageGenerationResponse,
    TextToImageRequest,
)

app = FastAPI(
    title="FlipiBook FLUX.2-klein-4B Image Microservice",
    description="Standalone local Text-to-Image and Text-Guided Image Correction microservice powered by FLUX.2-klein-4B.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

engine = FluxKleinEngine.get_instance()
_infer_semaphore = asyncio.Semaphore(max(1, settings.MAX_CONCURRENT_INFERENCE))
_jobs: "OrderedDict[str, dict]" = OrderedDict()
_jobs_lock = threading.Lock()
_MAX_JOBS = 100


@app.on_event("startup")
def on_startup():
    if settings.PRELOAD_MODEL:
        threading.Thread(target=engine.warmup, daemon=True).start()


@app.get("/health")
def health_check():
    backend_mode = engine.active_backend_mode()
    return {
        "status": "healthy",
        "service": "FLUX.2-klein-4B-Image-Service",
        "backend_mode": backend_mode,
        "model_id": settings.CLOUDFLARE_FLUX_MODEL if backend_mode == "cloudflare" else settings.MODEL_ID,
        "model_path": (
            settings.GGUF_DIFFUSION_MODEL
            if backend_mode == "gguf"
            else ("cloudflare-workers-ai" if backend_mode == "cloudflare" else settings.MODEL_PATH)
        ),
        "local_model_ready": engine.local_model_ready(),
        "local_files_only": settings.LOCAL_FILES_ONLY,
        "model_loaded": (
            engine.pipe is not None
            if backend_mode == "diffusers"
            else (engine.gguf_ready() if backend_mode == "gguf" else engine.cloudflare_ready())
        ),
        "device": "cloudflare" if backend_mode == "cloudflare" else ("metal" if backend_mode == "gguf" else settings.DEVICE),
        "dtype": "fp8/api" if backend_mode == "cloudflare" else ("q4_k_m" if backend_mode == "gguf" else settings.DTYPE_NAME),
        "cpu_offload": settings.GGUF_OFFLOAD_CPU if backend_mode == "gguf" else settings.ENABLE_CPU_OFFLOAD,
        "last_error": engine._load_error,
    }


def _map_inference_error(exc: Exception) -> HTTPException:
    if isinstance(exc, FileNotFoundError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, ValueError):
        return HTTPException(status_code=400, detail=str(exc))
    return HTTPException(status_code=500, detail=f"Inference failed: {str(exc)}")


@app.post("/generate", response_model=ImageGenerationResponse)
async def generate_image(req: TextToImageRequest):
    start = time.time()
    try:
        try:
            await asyncio.wait_for(_infer_semaphore.acquire(), timeout=settings.MAX_QUEUE_WAIT_SEC)
        except asyncio.TimeoutError:
            raise HTTPException(status_code=503, detail="Image generator is busy. Please try again shortly.")

        try:
            img, out_w, out_h, used_seed = await asyncio.to_thread(
                engine.generate,
                prompt=req.prompt,
                width=req.width,
                height=req.height,
                num_inference_steps=req.num_inference_steps,
                guidance_scale=req.guidance_scale,
                seed=req.seed,
            )
        finally:
            _infer_semaphore.release()

        raw_bytes, mime_type = encode_image(img, req.output_format)
        elapsed_ms = round((time.time() - start) * 1000, 2)
        return ImageGenerationResponse(
            image_base64=base64.b64encode(raw_bytes).decode("ascii"),
            mime_type=mime_type,
            width=out_w,
            height=out_h,
            seed=used_seed,
            num_inference_steps=req.num_inference_steps,
            guidance_scale=req.guidance_scale,
            mode="text-to-image",
            time_taken_ms=elapsed_ms,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _map_inference_error(exc)


@app.post("/generate/binary")
async def generate_image_binary(req: TextToImageRequest):
    try:
        try:
            await asyncio.wait_for(_infer_semaphore.acquire(), timeout=settings.MAX_QUEUE_WAIT_SEC)
        except asyncio.TimeoutError:
            raise HTTPException(status_code=503, detail="Image generator is busy. Please try again shortly.")

        try:
            img, out_w, out_h, used_seed = await asyncio.to_thread(
                engine.generate,
                prompt=req.prompt,
                width=req.width,
                height=req.height,
                num_inference_steps=req.num_inference_steps,
                guidance_scale=req.guidance_scale,
                seed=req.seed,
            )
        finally:
            _infer_semaphore.release()

        raw_bytes, mime_type = encode_image(img, req.output_format)
        return Response(
            content=raw_bytes,
            media_type=mime_type,
            headers={"X-Seed": str(used_seed), "X-Width": str(out_w), "X-Height": str(out_h)},
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _map_inference_error(exc)


@app.post("/edit", response_model=ImageGenerationResponse)
async def edit_image(req: ImageCorrectionRequest):
    start = time.time()
    encoded_inputs: List[str] = []
    if req.image_base64:
        encoded_inputs.append(req.image_base64)
    if req.reference_images_base64:
        encoded_inputs.extend(req.reference_images_base64)

    if not encoded_inputs:
        raise HTTPException(status_code=400, detail="Provide 'image_base64' or 'reference_images_base64'.")

    try:
        pil_images = [decode_base64_image(item) for item in encoded_inputs]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image: {str(exc)}")

    try:
        try:
            await asyncio.wait_for(_infer_semaphore.acquire(), timeout=settings.MAX_QUEUE_WAIT_SEC)
        except asyncio.TimeoutError:
            raise HTTPException(status_code=503, detail="Image generator is busy. Please try again shortly.")

        try:
            img, out_w, out_h, used_seed = await asyncio.to_thread(
                engine.edit,
                prompt=req.prompt,
                images=pil_images,
                width=req.width,
                height=req.height,
                num_inference_steps=req.num_inference_steps,
                guidance_scale=req.guidance_scale,
                seed=req.seed,
            )
        finally:
            _infer_semaphore.release()

        raw_bytes, mime_type = encode_image(img, req.output_format)
        elapsed_ms = round((time.time() - start) * 1000, 2)
        return ImageGenerationResponse(
            image_base64=base64.b64encode(raw_bytes).decode("ascii"),
            mime_type=mime_type,
            width=out_w,
            height=out_h,
            seed=used_seed,
            num_inference_steps=req.num_inference_steps,
            guidance_scale=req.guidance_scale,
            mode="image-to-image",
            time_taken_ms=elapsed_ms,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _map_inference_error(exc)


@app.post("/edit/upload")
async def edit_image_upload(
    prompt: str = Form(...),
    image: UploadFile = File(...),
    reference_images: Optional[List[UploadFile]] = File(default=None),
    width: Optional[int] = Form(default=None),
    height: Optional[int] = Form(default=None),
    num_inference_steps: int = Form(default=4),
    guidance_scale: float = Form(default=1.0),
    seed: Optional[int] = Form(default=None),
    output_format: str = Form(default="png"),
    response_type: str = Form(default="json"),
):
    start = time.time()
    try:
        pil_images = [decode_bytes_image(await image.read())]
        if reference_images:
            for ref in reference_images:
                pil_images.append(decode_bytes_image(await ref.read()))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid uploaded image: {str(exc)}")

    try:
        try:
            await asyncio.wait_for(_infer_semaphore.acquire(), timeout=settings.MAX_QUEUE_WAIT_SEC)
        except asyncio.TimeoutError:
            raise HTTPException(status_code=503, detail="Image generator is busy. Please try again shortly.")

        try:
            img, out_w, out_h, used_seed = await asyncio.to_thread(
                engine.edit,
                prompt=prompt,
                images=pil_images,
                width=width,
                height=height,
                num_inference_steps=num_inference_steps,
                guidance_scale=guidance_scale,
                seed=seed,
            )
        finally:
            _infer_semaphore.release()

        raw_bytes, mime_type = encode_image(img, output_format)
        if response_type.lower() == "binary":
            return Response(
                content=raw_bytes,
                media_type=mime_type,
                headers={"X-Seed": str(used_seed), "X-Width": str(out_w), "X-Height": str(out_h)},
            )

        elapsed_ms = round((time.time() - start) * 1000, 2)
        return ImageGenerationResponse(
            image_base64=base64.b64encode(raw_bytes).decode("ascii"),
            mime_type=mime_type,
            width=out_w,
            height=out_h,
            seed=used_seed,
            num_inference_steps=num_inference_steps,
            guidance_scale=guidance_scale,
            mode="image-to-image",
            time_taken_ms=elapsed_ms,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _map_inference_error(exc)


async def _run_async_job(job_id: str, mode: str, payload: dict):
    start = time.time()
    try:
        try:
            await asyncio.wait_for(_infer_semaphore.acquire(), timeout=settings.MAX_QUEUE_WAIT_SEC)
        except asyncio.TimeoutError:
            with _jobs_lock:
                if job_id in _jobs:
                    _jobs[job_id].update({"status": "failed", "error": "Image generator is busy."})
            return

        try:
            if mode == "text-to-image":
                img, out_w, out_h, used_seed = await asyncio.to_thread(
                    engine.generate,
                    prompt=payload["prompt"],
                    width=payload["width"],
                    height=payload["height"],
                    num_inference_steps=payload["num_inference_steps"],
                    guidance_scale=payload["guidance_scale"],
                    seed=payload["seed"],
                )
            else:
                img, out_w, out_h, used_seed = await asyncio.to_thread(
                    engine.edit,
                    prompt=payload["prompt"],
                    images=payload["images"],
                    width=payload["width"],
                    height=payload["height"],
                    num_inference_steps=payload["num_inference_steps"],
                    guidance_scale=payload["guidance_scale"],
                    seed=payload["seed"],
                )
        finally:
            _infer_semaphore.release()

        raw_bytes, mime_type = encode_image(img, payload["output_format"])
        elapsed_ms = round((time.time() - start) * 1000, 2)
        with _jobs_lock:
            if job_id in _jobs:
                _jobs[job_id].update({
                    "status": "completed",
                    "result": {
                        "image_base64": base64.b64encode(raw_bytes).decode("ascii"),
                        "mime_type": mime_type,
                        "width": out_w,
                        "height": out_h,
                        "seed": used_seed,
                        "num_inference_steps": payload["num_inference_steps"],
                        "guidance_scale": payload["guidance_scale"],
                        "mode": mode,
                        "time_taken_ms": elapsed_ms,
                    },
                })
    except Exception as exc:
        with _jobs_lock:
            if job_id in _jobs:
                _jobs[job_id].update({"status": "failed", "error": str(exc)})


def _register_job(mode: str) -> str:
    job_id = f"fluximg_{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}"
    with _jobs_lock:
        while len(_jobs) >= _MAX_JOBS:
            _jobs.popitem(last=False)
        _jobs[job_id] = {"job_id": job_id, "mode": mode, "status": "in_progress", "result": None, "error": None}
    return job_id


@app.post("/jobs/generate", status_code=202)
async def start_generate_job(req: TextToImageRequest):
    job_id = _register_job("text-to-image")
    asyncio.create_task(_run_async_job(job_id, "text-to-image", req.model_dump()))
    return {"success": True, "job_id": job_id}


@app.post("/jobs/edit", status_code=202)
async def start_edit_job(req: ImageCorrectionRequest):
    encoded_inputs: List[str] = []
    if req.image_base64:
        encoded_inputs.append(req.image_base64)
    if req.reference_images_base64:
        encoded_inputs.extend(req.reference_images_base64)
    if not encoded_inputs:
        raise HTTPException(status_code=400, detail="Provide 'image_base64' or 'reference_images_base64'.")
    try:
        pil_images = [decode_base64_image(item) for item in encoded_inputs]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image: {str(exc)}")

    job_id = _register_job("image-to-image")
    payload = {
        "prompt": req.prompt,
        "images": pil_images,
        "width": req.width,
        "height": req.height,
        "num_inference_steps": req.num_inference_steps,
        "guidance_scale": req.guidance_scale,
        "seed": req.seed,
        "output_format": req.output_format,
    }
    asyncio.create_task(_run_async_job(job_id, "image-to-image", payload))
    return {"success": True, "job_id": job_id}


@app.get("/jobs/{job_id}")
async def get_job_status(job_id: str):
    with _jobs_lock:
        job = _jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Image job not found")
        snapshot = dict(job)
        if snapshot.get("status") in ("completed", "failed"):
            _jobs.pop(job_id, None)
    return snapshot


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=False)
