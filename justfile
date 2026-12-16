default: build

# Install pinned development dependencies without install hooks.
install:
    npm ci --ignore-scripts --no-audit --no-fund

_deps:
    @test -x node_modules/.bin/tsc || just install

# Compile TypeScript, emit declarations and bundle the prebuilt WASM and model chunks.
build: _deps
    npm run build:all

lint: _deps
    npm run lint
    npm run format:check

fmt: _deps
    npm run format

test: build
    node --test test/*.test.js

# Install the tarballs into a separate TypeScript project and run a smoke test.
pack: build
    npm run test:pack

browser: build
    npm run test:browser

ci: lint test browser

# Optional. Activate the emsdk version listed in packages/yaneuraou/README.md first.
wasm target="browser":
    bash packages/yaneuraou/build.sh {{quote(target)}}
    just build

# Optional. Rebuild the built-in MIT engines from pinned Rust sources.
wasm-mini:
    bash scripts/build-engine.sh
    just build
