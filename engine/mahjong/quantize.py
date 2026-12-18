#!/usr/bin/env python3
"""Pack a Mikiri v2612 Safetensors model as groupwise int2/int4/int8."""
import argparse
import hashlib
import json
import struct
from pathlib import Path

import numpy as np

MODELS = {
    "three": "a5e36dd77e476705a3f0f54f508a3d48d8472cf13945b261e148e90afb12ac24",
    "four": "00c647edef44bccef45b5df36ee5f2181fc6070bd26253968461dcb3892bae04",
    "fourH": "e3dc3a42cfdb15eca6837c9053090e36d111e9603b9b308d05cf6581f870c46d",
}
GROUP = 32
MAGIC = b"MIKIRQ1\0"


def fit_q2(groups):
    """Compare the two zero-preserving four-level codebooks per 32 weights."""
    min_scale = np.float32(2**-24)
    peak_pos = np.maximum(np.max(groups, axis=1), 0)
    peak_neg = np.maximum(-np.min(groups, axis=1), 0)
    best_err = np.full(len(groups), np.inf, dtype=np.float32)
    best_scale = np.full(len(groups), min_scale, dtype='<f2')
    best_q = np.zeros_like(groups, dtype=np.uint8)
    for zero in (1, 2):
        peak = np.maximum(peak_pos / (3-zero), peak_neg / zero)
        for ratio in (0.35, 0.50, 0.65, 0.8, 1.0, 1.2):
            scale = np.maximum(peak * ratio, min_scale).astype('<f2').astype(np.float32)
            v = np.rint(groups / scale[:,None]).clip(-zero, 3-zero)
            v2 = np.sum(v*v, axis=1)
            ls = np.sum(groups*v, axis=1) / np.maximum(v2, 1)
            # Choose between the initial scale and its least-squares refinement
            # after rounding to the actual IEEE 754 half used in the file.
            refined = np.maximum(ls,min_scale).astype('<f2').astype(np.float32)
            for candidate in (scale, refined):
                q = np.rint(groups / candidate[:,None]).clip(-zero,3-zero)
                err = np.sum((groups - q*candidate[:,None])**2, axis=1)
                good = err<best_err
                best_err[good] = err[good]
                best_scale[good] = candidate[good]*(1 if zero==1 else -1)
                best_q[good] = (q[good]+zero).astype(np.uint8)
    return best_scale, best_q


def pack(source, output, bits, expected_sha):
    data = source.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if expected_sha and digest != expected_sha:
        raise ValueError(f"SHA-256 mismatch: {source}")
    size, = struct.unpack_from("<Q", data)
    if not 16 <= size <= 1_000_000:
        raise ValueError("invalid Safetensors header")
    header = json.loads(data[8:8 + size])
    manifest = json.loads(header["__metadata__"]["mikiri"])
    if manifest["schema"] != "mikiri_v1":
        raise ValueError("not Mikiri v1")
    original = memoryview(data)[8 + size:]
    tensors = sorted(((k, v) for k, v in header.items() if k != "__metadata__"),
                     key=lambda kv: kv[1]["data_offsets"][0])
    limit = 7 if bits == 4 else 127
    pos = 0
    quantized = 0
    with output.open("wb") as out:
        out.write(MAGIC + struct.pack("<II", bits, size))
        out.write(data[8:8 + size])
        for name, t in tensors:
            a, b = t["data_offsets"]
            if t["dtype"] not in ("BF16", "F32") or a != pos or not a < b <= len(original):
                raise ValueError(f"invalid tensor: {name}")
            pos = b
            buf = original[a:b]
            dtype = "<u2" if t["dtype"] == "BF16" else "<f4"
            x = np.frombuffer(buf, dtype=dtype)
            if int(np.prod(t["shape"])) != len(x):
                raise ValueError(f"shape mismatch: {name}")
            if len(t["shape"]) < 2:
                out.write(buf)
                continue
            if t["dtype"] == "BF16":
                x = (x.astype(np.uint32) << 16).view(np.float32)
            if not np.isfinite(x).all():
                raise ValueError(f"non-finite weights: {name}")
            # Grouped in flat storage order; pad the last group only for scaling.
            groups = np.pad(x, (0, -len(x) % GROUP)).reshape(-1, GROUP)
            if bits == 2:
                scales, q = fit_q2(groups)
                if not np.isfinite(scales).all():
                    raise ValueError(f"scale overflow: {name}")
                u = q.ravel()[:len(x)]
                u = np.pad(u,(0,-len(u)%4))
                out.write(scales.tobytes())
                out.write((u[::4] | (u[1::4]<<2) | (u[2::4]<<4) | (u[3::4]<<6)).tobytes())
                quantized += len(x)
                continue
            maxabs = np.max(np.abs(groups), axis=1)
            scales = np.maximum(maxabs / limit, np.float32(2**-24)).astype("<f2")
            if not np.isfinite(scales).all():
                raise ValueError(f"scale overflow: {name}")
            q = np.rint(groups / scales.astype(np.float32)[:, None]).clip(-limit, limit)
            q = q.astype(np.int8).ravel()[:len(x)]
            out.write(scales.tobytes())
            if bits == 4:
                u = (q & 15).astype(np.uint8)
                if len(u) % 2:
                    u = np.pad(u, (0, 1))
                out.write((u[::2] | (u[1::2] << 4)).tobytes())
            else:
                out.write(q.tobytes())
            quantized += len(x)
        if pos != len(original):
            raise ValueError("trailing source bytes")
    print(f"{output.name}: {len(data)} -> {output.stat().st_size}, {quantized} quantized parameters")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--bits", type=int, choices=[2, 4, 8], required=True)
    p.add_argument("--sha256")
    opts = p.parse_args()
    pack(opts.source, opts.output, opts.bits, opts.sha256)
