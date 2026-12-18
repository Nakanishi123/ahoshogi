default: build

# Initialize these source checkouts only; npm consumers do not need them.
bootstrap:
    git submodule update --init
    npm ci --ignore-scripts --no-audit --no-fund

# Install the pinned Rust and Emscripten versions (Linux).
tools:
    bash scripts/install-engine-tools.sh

# Rebuild both engines from the pinned source trees.
engines:
    npm run build:engines

# Compile TypeScript and stage the engine outputs and corresponding sources.
build:
    npm run build

lint:
    npm run lint
    npm run format:check

fmt:
    npm run format

test:
    npm test

# Verify the root-directory npm package without generating or installing a tarball.
pack: build
    npm run test:pack

browser: build
    npm run test:browser

ci: lint test
    npm run test:browser
    npm run test:pack
