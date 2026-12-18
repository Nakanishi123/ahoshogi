#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
repo="$PWD"
source engine/toolchains.env
upstream="$repo/engine/mahjong/upstream"
revision=05481ce19ef2c0ad3bc366204fa2584005a33796
test "$(git -C "$upstream" rev-parse --show-toplevel)" = "$upstream"
test "$(git -C "$upstream" rev-parse HEAD)" = "$revision"
output="$repo/.work/engines/mahjong"
mkdir -p "$output"
work="$(mktemp -d "$output/build.XXXXXX")"
trap 'rm -rf "$work"' EXIT
git -C "$upstream" archive "$revision" | tar -x -C "$work"
cp engine/mahjong/decode.mjs "$work/bindings/web/src/"
python3 engine/mahjong/prepare-web.py "$work"

sdk="${EMSDK_NODE_ROOT:-$repo/.work/emsdk/node-$YANE_NODE_EMSDK}"
if [[ ! -x "$sdk/emsdk" ]]; then
  mkdir -p "$(dirname "$sdk")"
  git clone --depth 1 --branch "$YANE_NODE_EMSDK" https://github.com/emscripten-core/emsdk.git "$sdk"
fi
if [[ ! -x "$sdk/upstream/emscripten/emcc" ]]; then
  "$sdk/emsdk" install "$YANE_NODE_EMSDK"
fi
"$sdk/emsdk" activate "$YANE_NODE_EMSDK"
# Scope the Emscripten node/clang overrides to its build.
(
  set +u
  source "$sdk/emsdk_env.sh"
  set -u
  cd "$work/bindings/web"
  bash build_wasm.sh
)
"$repo/node_modules/.bin/tsc" -p "$work/bindings/web/tsconfig.build.json"
cp "$work/bindings/web/src/decode.mjs" "$work/bindings/web/wgsl/mikiri_v1.wgsl" "$work/bindings/web/dist/"
rm -rf "$output/sdk"
mv "$work/bindings/web/dist" "$output/sdk"

python=python3
if ! python3 -c 'import numpy; assert numpy.__version__ == "2.3.5"' >/dev/null 2>&1; then
  [[ -x "$output/venv/bin/python" ]] || python3 -m venv "$output/venv"
  python="$output/venv/bin/python"
  "$python" -c 'import numpy; assert numpy.__version__ == "2.3.5"' >/dev/null 2>&1 || "$python" -m pip install 'numpy==2.3.5'
fi
"$python" engine/mahjong/build-models.py "$output" "$@"
