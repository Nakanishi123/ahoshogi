#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash engine/mini/build.sh
bash engine/yaneuraou/build.sh browser
bash engine/yaneuraou/build.sh node
bash engine/reversi/build.sh
bash engine/mahjong/build.sh
