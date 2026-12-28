$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
rustup target add wasm32-unknown-unknown | Out-Null
cargo build --release -p rubhysant-wasm --target wasm32-unknown-unknown
Copy-Item target/wasm32-unknown-unknown/release/rubhysant_wasm.wasm web/assets/rubhysant_core.wasm -Force
$size = (Get-Item web/assets/rubhysant_core.wasm).Length
Write-Host "RUBHYSANT WASM core -> web/assets/rubhysant_core.wasm ($size bytes)"
