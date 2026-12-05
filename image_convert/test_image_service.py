#!/usr/bin/env python3
"""Quick local smoke test for FLUX.2-klein-4B Text-to-Image and Image Correction."""

import os
from PIL import Image
from app.engine import FluxKleinEngine


def main():
    engine = FluxKleinEngine.get_instance()
    print(f"Local model ready: {engine.local_model_ready()}")

    out_dir = os.path.join(os.path.dirname(__file__), "test_outputs")
    os.makedirs(out_dir, exist_ok=True)

    # 1. Text-to-Image
    img, w, h, seed = engine.generate(
        prompt="A clean studio product photograph of a minimalist hardcover book on a warm wooden desk, soft daylight",
        width=1024,
        height=1024,
        num_inference_steps=4,
        guidance_scale=1.0,
        seed=42,
    )
    t2i_path = os.path.join(out_dir, "t2i_sample.png")
    img.save(t2i_path)
    print(f"Saved T2I output ({w}x{h}, seed={seed}) -> {t2i_path}")

    # 2. Image Correction with Text
    edited, ew, eh, eseed = engine.edit(
        prompt="Keep the hardcover book on the wooden desk, change the book cover color to deep emerald green with gold foil lettering",
        images=[Image.open(t2i_path)],
        num_inference_steps=4,
        guidance_scale=1.0,
        seed=42,
    )
    edit_path = os.path.join(out_dir, "edit_sample.png")
    edited.save(edit_path)
    print(f"Saved Image Correction output ({ew}x{eh}, seed={eseed}) -> {edit_path}")


if __name__ == "__main__":
    main()
