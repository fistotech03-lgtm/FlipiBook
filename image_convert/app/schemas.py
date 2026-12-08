from pydantic import BaseModel, Field
from typing import List, Optional, Literal


class TextToImageRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000, description="Positive description of the image to generate")
    width: int = Field(default=1024, ge=256, le=1536, description="Output width in pixels (snapped to multiple of 16)")
    height: int = Field(default=1024, ge=256, le=1536, description="Output height in pixels (snapped to multiple of 16)")
    num_inference_steps: int = Field(default=4, ge=1, le=50, description="Denoising steps (FLUX.2-klein-4B is distilled for 4 steps)")
    guidance_scale: float = Field(default=1.0, ge=0.0, le=20.0, description="CFG scale (recommended 1.0 for FLUX.2-klein-4B)")
    seed: Optional[int] = Field(default=None, description="Optional random seed for reproducible outputs")
    output_format: Literal["png", "jpeg", "webp"] = Field(default="png")


class ImageCorrectionRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000, description="Instruction describing the desired correction/edit")
    image_base64: Optional[str] = Field(default=None, description="Primary source image as base64 or data URI")
    reference_images_base64: Optional[List[str]] = Field(
        default=None,
        description="Optional list of one or more reference images (base64 or data URI) for multi-reference editing",
    )
    width: Optional[int] = Field(default=None, ge=256, le=1536, description="Optional target width (defaults to source image width)")
    height: Optional[int] = Field(default=None, ge=256, le=1536, description="Optional target height (defaults to source image height)")
    num_inference_steps: int = Field(default=4, ge=1, le=50, description="Denoising steps (recommended 4 for FLUX.2-klein-4B)")
    guidance_scale: float = Field(default=1.0, ge=0.0, le=20.0, description="CFG scale (recommended 1.0 for FLUX.2-klein-4B)")
    seed: Optional[int] = Field(default=None, description="Optional random seed")
    output_format: Literal["png", "jpeg", "webp"] = Field(default="png")


class ImageGenerationResponse(BaseModel):
    image_base64: str
    mime_type: str
    width: int
    height: int
    seed: int
    num_inference_steps: int
    guidance_scale: float
    mode: Literal["text-to-image", "image-to-image"]
    time_taken_ms: float
