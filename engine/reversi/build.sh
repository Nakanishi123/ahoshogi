#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
source engine/toolchains.env
work="$root/.work"
out="$work/engines/reversi"
mkdir -p "$out"
export CARGO_TARGET_DIR="$work/cargo-target"
cargo "+$MINI_RUST_VERSION" build --manifest-path engine/reversi/Cargo.toml \
  --lib --release --locked --target wasm32-unknown-unknown
cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/ahoshogi_reversi.wasm" "$out/engine.wasm"
