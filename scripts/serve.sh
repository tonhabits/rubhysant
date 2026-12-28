#!/usr/bin/env bash
# Start the RUBHYSANT universe server (release build).
# Usage: scripts/serve.sh [--addr 127.0.0.1:8787] [--data-dir data]
set -euo pipefail
cd "$(dirname "$0")/.."
exec cargo run --release -p rubhysant-cli -- serve "$@"
