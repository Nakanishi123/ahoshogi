#!/usr/bin/env bash
# 2026-12-16: ahoshogi finite-search build. Apply the changes in a scratch tree.
set -euo pipefail
cd "$(dirname "$0")"
case "${1:-browser}" in
  node)    pool=4; version=4.0.23; target=node ;;
  browser) pool=8; version=3.1.43; target=browser ;;
  *) echo "expected node or browser" >&2; exit 1 ;;
esac
em++ --version | grep -F "$version" >/dev/null || { echo "Expected emsdk $version" >&2; exit 1; }
out="$PWD/bin/$target"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R source tools "$work/"
cd "$work/source"
# Keep output queued until the search finishes inside the dedicated worker.
sed -i '/^    usi_cmdexec(cmd);$/a\    if (cmd.rfind("go ", 0) == 0) engine.wait_for_search_finished();' usi.cpp
grep -q 'cmd.rfind("go "' usi.cpp
sed -i "s/PTHREAD_POOL_SIZE=32/PTHREAD_POOL_SIZE=$pool/;s/--closure 1/--closure 0/" Makefile
for width in 2048 4096; do
  dest="$out/$width"
  flags=(COMPILER=em++ TARGET_CPU=WASM YANEURAOU_EDITION=YANEURAOU_ENGINE_SFNN_ka2_${width}_8_64_progress8)
  make "${flags[@]}" clean
  make "${flags[@]}" -j"${JOBS:-2}" normal
  mkdir -p "$dest"
  cp yaneuraou.wasm "$dest/"
  if [[ $target == browser ]]; then
    cp yaneuraou.{js,worker.js} "$dest/"
  else
    cp yaneuraou.js "$dest/yaneuraou.cjs"
  fi
done
