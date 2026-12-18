"""Download/verify the official files and generate the requested distribution assets."""
import argparse
import concurrent.futures
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path

from quantize import MODELS, pack

NAMES = {"three": "riichi-3p-2612", "four": "riichi-4p-2612", "fourH": "riichi-4p-H-2612"}
URL = "https://github.com/nanomena/mikiri/releases/download/v2612/"
CATALOG = json.loads(Path("src/mahjong/models.json").read_text())

def digest(path):
    if not path.is_file():
        return None
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def build(name, output, bits):
    weights = output / "models"
    if all(digest(weights / f"{name}-q{b}.mikiriq") == CATALOG[f"{name}-q{b}"]["sha256"] for b in bits):
        return
    sources = output / "download"
    source = sources / name
    if digest(source) != MODELS[name]:
        tmp = source.with_suffix(".part")
        provided = os.environ.get("MIKIRI_MODEL_SOURCE_DIR")
        if provided:
            shutil.copyfile(Path(provided) / name, tmp)
        else:
            subprocess.run(["curl", "--fail", "--location", "--retry", "2", "--silent",
                            "--show-error", URL + NAMES[name] + ".safetensors",
                            "--output", str(tmp)], check=True)
        if digest(tmp) != MODELS[name]:
            raise ValueError(f"Mikiri source SHA-256 mismatch: {name}")
        tmp.replace(source)
    for b in bits:
        key = f"{name}-q{b}"
        dest = weights / f"{key}.mikiriq"
        if digest(dest) == CATALOG[key]["sha256"]:
            continue
        tmp = dest.with_suffix(".part")
        pack(source, tmp, b, MODELS[name])
        if tmp.stat().st_size != CATALOG[key]["bytes"] or digest(tmp) != CATALOG[key]["sha256"]:
            raise ValueError(f"Mikiri derived SHA-256 mismatch: {key}")
        tmp.replace(dest)

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("output", type=Path)
    p.add_argument("--all-models", action="store_true")
    args = p.parse_args()
    for name in ("models", "download"):
        (args.output / name).mkdir(parents=True, exist_ok=True)
    bits = (2, 4, 8) if args.all_models else (4,)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for result in pool.map(lambda n: build(n, args.output, bits), NAMES):
            pass
