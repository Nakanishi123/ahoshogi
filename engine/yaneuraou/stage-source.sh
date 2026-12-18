#!/usr/bin/env bash
# Materialize the exact patched corresponding source used by both wasm builds.
set -euo pipefail
cd "$(dirname "$0")/../.."
root="$PWD"
rev="$(bash engine/check-upstream.sh yaneuraou)"
out="$root/.work/engines/yaneuraou/source-bundle"
mkdir -p "$(dirname "$out")"
bundle="$(mktemp -d "$(dirname "$out")/source-bundle.XXXXXXXX")"
trap 'rm -rf "$bundle"' EXIT
git -C engine/yaneuraou/upstream archive "$rev" \
  source tools/build/nnue_arch_gen.py tools/build/nnue_arch_common.py tools/build/nnue_dummy_gen.py LICENSE |
  tar -xf - -C "$bundle"
for patch in "$root"/engine/yaneuraou/patches/*.patch; do
  git -C "$bundle" apply --check "$patch"
  git -C "$bundle" apply "$patch"
done
cp engine/yaneuraou/{README.md,build.sh} engine/toolchains.env "$bundle/"
printf '%s\n' "$rev" > "$bundle/upstream-revision.txt"
chmod 0755 "$bundle"
rm -rf "$out"
mv "$bundle" "$out"
