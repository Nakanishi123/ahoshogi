#!/usr/bin/env bash
# Linux build prerequisites (make, Python 3, git, tar and rustup) must already exist.
set -euo pipefail
cd "$(dirname "$0")/.."
source engine/toolchains.env
rustup toolchain install "$MINI_RUST_VERSION" --profile minimal --target wasm32-unknown-unknown
install_emsdk() {
  local dir="$1" version="$2"
  mkdir -p "$(dirname "$dir")"
  if [[ ! -x "$dir/emsdk" ]]; then
    git clone --depth 1 --branch "$version" https://github.com/emscripten-core/emsdk.git "$dir"
  fi
  "$dir/emsdk" install "$version"
}
# Different releases replace the same upstream/ directory; never share a checkout.
install_emsdk "${EMSDK_BROWSER_ROOT:-$PWD/.work/emsdk/browser-$YANE_BROWSER_EMSDK}" "$YANE_BROWSER_EMSDK"
install_emsdk "${EMSDK_NODE_ROOT:-$PWD/.work/emsdk/node-$YANE_NODE_EMSDK}" "$YANE_NODE_EMSDK"
