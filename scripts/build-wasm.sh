#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true
cargo build --release -p rubhysant-wasm --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/rubhysant_wasm.wasm web/assets/rubhysant_core.wasm
size=$(wc -c < web/assets/rubhysant_core.wasm | tr -d ' ')
echo "RUBHYSANT WASM core → web/assets/rubhysant_core.wasm (${size} bytes)"
