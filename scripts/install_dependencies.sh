#!/bin/bash
set -euo pipefail

# Toolchains are installed on the system, at the versions in
# server/rust-toolchain.toml and .nvmrc, plus uv, which installs the
# Python in nlp/.python-version. Podman runs the test pod.
# This script only installs each package's dependencies.

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "Building server..."
(cd "$PROJECT_DIR/server" && cargo build --locked)

echo "Installing NLP service dependencies..."
(cd "$PROJECT_DIR/nlp" && uv sync --locked)

echo "Installing client dependencies..."
(cd "$PROJECT_DIR/client" && npm ci)

echo "Installing test dependencies and the test browser..."
(cd "$PROJECT_DIR/test" && npm ci && npx playwright install --with-deps chromium)
