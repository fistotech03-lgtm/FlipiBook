#!/usr/bin/env python3
"""
Download black-forest-labs/FLUX.2-klein-4B weights completely to local disk.
By default, skips the duplicate single-file `flux-2-klein-4b.safetensors` (~7.75 GB)
so only the Diffusers pipeline files (~15.99 GB) are downloaded.
"""

import argparse
import os
from huggingface_hub import snapshot_download


def main():
    parser = argparse.ArgumentParser(description="Download FLUX.2-klein-4B locally")
    parser.add_argument(
        "--repo-id",
        default=os.getenv("MODEL_ID", "black-forest-labs/FLUX.2-klein-4B"),
        help="Hugging Face repository ID",
    )
    parser.add_argument(
        "--output-dir",
        default=os.path.join(os.path.dirname(__file__), "models", "FLUX.2-klein-4B"),
        help="Local destination directory",
    )
    parser.add_argument(
        "--include-single-file",
        action="store_true",
        help="Also download flux-2-klein-4b.safetensors (+7.75 GB duplicate for ComfyUI/single-file loaders)",
    )
    parser.add_argument(
        "--token",
        default=os.getenv("HF_TOKEN") or None,
        help="Optional Hugging Face token",
    )
    args = parser.parse_args()

    ignore_patterns = ["*.jpg", "*.png"]
    if not args.include_single_file:
        ignore_patterns.append("flux-2-klein-4b.safetensors")

    os.makedirs(args.output_dir, exist_ok=True)
    print(f"Downloading {args.repo_id} -> {os.path.abspath(args.output_dir)}")
    print(f"Ignoring patterns: {ignore_patterns}")

    local_path = snapshot_download(
        repo_id=args.repo_id,
        local_dir=args.output_dir,
        ignore_patterns=ignore_patterns,
        token=args.token,
    )
    print(f"Download complete: {local_path}")


if __name__ == "__main__":
    main()
