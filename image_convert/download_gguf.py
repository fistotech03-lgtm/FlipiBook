#!/usr/bin/env python3
"""
Download 4-bit GGUF quantized FLUX.2-klein-4B + Qwen3-4B weights (~5.1 GB total)
for low-RAM local Apple Silicon Metal / CPU execution via stable-diffusion.cpp.
"""

import argparse
import os
from huggingface_hub import hf_hub_download


def main():
    parser = argparse.ArgumentParser(description="Download FLUX.2-klein-4B 4-bit GGUF files locally")
    parser.add_argument(
        "--output-dir",
        default=os.path.join(os.path.dirname(__file__), "models", "FLUX.2-klein-4B-GGUF"),
        help="Destination folder for GGUF weights",
    )
    parser.add_argument(
        "--quant",
        default="Q4_K_M",
        help="Quantization tag (default: Q4_K_M)",
    )
    args = parser.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    quant = args.quant

    targets = [
        ("unsloth/FLUX.2-klein-4B-GGUF", f"flux-2-klein-4b-{quant}.gguf"),
        ("unsloth/Qwen3-4B-GGUF", f"Qwen3-4B-{quant}.gguf"),
    ]

    for repo_id, filename in targets:
        print(f"Downloading {repo_id}/{filename} -> {args.output_dir}...")
        path = hf_hub_download(
            repo_id=repo_id,
            filename=filename,
            local_dir=args.output_dir,
        )
        print(f"Ready: {path}")


if __name__ == "__main__":
    main()
