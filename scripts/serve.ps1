# Start the RUBHYSANT universe server (release build).
# Usage: scripts\serve.ps1 [-Addr 127.0.0.1:8787] [-DataDir data]
param(
  [string]$Addr = "127.0.0.1:8787",
  [string]$DataDir = "data"
)
Set-Location (Split-Path -Parent $PSScriptRoot)
cargo run --release -p rubhysant-cli -- serve --addr $Addr --data-dir $DataDir
