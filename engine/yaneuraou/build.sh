#!/usr/bin/env bash
# Run from a checkout or from the corresponding-source bundle in the npm package.
set -euo pipefail
caller_cwd="$PWD"
cd "$(dirname "$0")"
default_sdk=""
default_out="$PWD/wasm"
if [[ -f stage-source.sh ]]; then
  default_sdk="$(realpath -m ../../.work/emsdk)"
  default_out="$(realpath -m ../../.work/engines/yaneuraou/wasm)"
  bash stage-source.sh
  cd ../../.work/engines/yaneuraou/source-bundle
fi
source toolchains.env
case "${1:-browser}" in
  node) pool=4; version="$YANE_NODE_EMSDK"; target=node; sdk="${EMSDK_NODE_ROOT:-}" ;;
  browser) pool=8; version="$YANE_BROWSER_EMSDK"; target=browser; sdk="${EMSDK_BROWSER_ROOT:-}" ;;
  *) echo "expected node or browser" >&2; exit 1 ;;
esac
# SDK releases use independent directories; activation is confined to this build.
if [[ -z "$sdk" && -n "$default_sdk" && -x "$default_sdk/$target-$version/emsdk" ]]; then
  sdk="$default_sdk/$target-$version"
fi
if [[ -n "$sdk" ]]; then
  if [[ "$sdk" != /* ]]; then sdk="$caller_cwd/$sdk"; fi
  "$sdk/emsdk" activate "$version"
  source "$sdk/emsdk_env.sh"
fi
em++ --version | grep -F "$version" >/dev/null || { echo "Expected emsdk $version" >&2; exit 1; }
out_root="${2:-$default_out}"
if [[ "$out_root" != /* ]]; then out_root="$caller_cwd/$out_root"; fi
out="$(realpath -m "$out_root/$target")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -R source tools "$work/"
cd "$work/source"
for width in 2048 4096; do
  dest="$out/$width"
  flags=(COMPILER=em++ TARGET_CPU=WASM "AHOSHOGI_PTHREAD_POOL_SIZE=$pool" AHOSHOGI_CLOSURE=0
    "YANEURAOU_EDITION=YANEURAOU_ENGINE_SFNN_ka2_${width}_8_64_progress8")
  make "${flags[@]}" clean
  make "${flags[@]}" -j"${JOBS:-2}" normal
  mkdir -p "$dest"
  cp yaneuraou.wasm "$dest/"
  if [[ "$target" == browser ]]; then
    cp yaneuraou.{js,worker.js} "$dest/"
  else
    cp yaneuraou.js "$dest/yaneuraou.cjs"
  fi
done
