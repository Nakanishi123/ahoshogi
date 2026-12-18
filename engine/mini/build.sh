#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
source engine/toolchains.env
rev="$(bash engine/check-upstream.sh mini)"
work="$root/.work"
out="$work/engines/mini"
mkdir -p "$work"
src="$(mktemp -d "$work/mini.XXXXXXXX")"
trap 'rm -rf "$src"' EXIT
git -C engine/mini/upstream archive "$rev" | tar -xf - -C "$src"
for patch in "$root"/engine/mini/patches/*.patch; do
  git -C "$src" apply --check "$patch"
  git -C "$src" apply "$patch"
done
cp engine/mini/ka2.rs "$src/src/eval/nnue.rs"

# Export the shim from the same source as the engine, not from an independent copy.
cp "$src/bindings/wasm/mini.js" "$src/mini.js"
export CARGO_TARGET_DIR="$work/cargo-target"
for variant in engine scaled; do
  export RUSTFLAGS="-C target-feature=+simd128 -C debug-assertions=no --check-cfg=cfg(ahoshogi_scaled)"
  if [[ "$variant" == scaled ]]; then
    RUSTFLAGS+=" --cfg ahoshogi_scaled"
  fi
  cargo "+$MINI_RUST_VERSION" rustc --manifest-path "$src/Cargo.toml" --lib --release --locked \
    --crate-type cdylib --target wasm32-unknown-unknown --features c-api
  cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/rsshogi_nnue_mini.wasm" "$src/$variant.wasm"
done
mkdir -p "$out"
cp "$src"/{mini.js,engine.wasm,scaled.wasm} "$out/"
printf '%s\n' "$rev" > "$out/upstream-revision.txt"
