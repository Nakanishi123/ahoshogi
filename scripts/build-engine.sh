#!/usr/bin/env bash
# Optional rebuild of the two bundled MIT modules. Requires the wasm32-unknown-unknown target.
set -euo pipefail
cd "$(dirname "$0")/.."
rev=4849e647deefed535d0902f80dccec21458dc79f
repo=${ENGINE_REPO:-.work/rsshogi-nnue-mini}
mkdir -p .work
if [[ ! -d "$repo" ]]; then
    git clone --filter=blob:none https://github.com/nyoki-mtl/rsshogi-nnue-mini.git "$repo"
fi
src=$(mktemp -d .work/engine.XXXXXXXX)
git -C "$repo" archive "$rev" | tar -xf - -C "$src"
patch -d "$src" -p1 < engine/multipv.patch
cp engine/ka2.rs "$src/src/eval/nnue.rs"
export CARGO_TARGET_DIR="$PWD/.work/wasm-target"
export RUSTFLAGS="-C target-feature=+simd128 -C debug-assertions=no"
for variant in engine scaled; do
    if [[ "$variant" == scaled ]]; then
        sed -i 's|(score / 24).clamp|(score / 24 * 3 / 2).clamp|' "$src/src/eval/nnue.rs"
    fi
    cargo rustc --manifest-path "$src/Cargo.toml" --lib --release --locked \
        --crate-type cdylib --target wasm32-unknown-unknown --features c-api
    cp "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/rsshogi_nnue_mini.wasm" "$src/$variant.wasm"
done
cp "$src/engine.wasm" "$src/scaled.wasm" assets/
