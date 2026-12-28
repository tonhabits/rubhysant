# Why Rust (and why not Blood)

RUBHYSANT is 100% Rust: the simulation core, the universe server, the desktop shell and the CLI. This was a deliberate engineering decision, not a stylistic one.

## The requirements

1. **One engine, many surfaces.** The same permutation logic must run in the server (verification, solvers, seeding), the CLI (benchmarks, fixtures), the desktop shell and the browser (instant feedback). Divergent implementations would be a correctness hazard.
2. **Heavy computation on modest hardware.** A 10-dimensional dekeract has 10,240 stickers; a single move permutes all of them. Scrambling, replaying and solving must stay interactive. The 3×3 mosaic solver explores up to 362,880 states; the two-phase cube solver loads large pruning tables.
3. **Public-facing server.** Registration, login, chat, marketplace publishing and room broadcasts all take untrusted input. Memory safety is not optional.
4. **Cross-platform distribution.** Windows, Linux and macOS should each get a single executable that serves the API, the WebSocket, the embedded web client and the desktop window.
5. **No external services.** Self-hosted means one binary + one JSON file: no database, no CDN, no runtime.

## How Rust meets them

| Requirement | Rust answer |
| --- | --- |
| One engine | `rubhysant-core` is a pure library with no I/O. The server, CLI and desktop depend on it directly. The browser mirror (`web/js/engine.js`) is verified against Rust-exported fixtures for all 34 puzzles (state hash, cycles, order, parity, solution replay). |
| Performance | Native code with zero-cost abstractions. Permutations are `Vec<u32>` / `Uint32Array`; move application is a single linear pass. The two-phase solver's pruning tables are embedded in the binary (`assets/pruning_tables.bin`) and loaded once via `OnceLock`. The 3×3 mosaic BFS is precomputed per topology and cached. |
| Memory safety | No `unsafe` in the workspace. Rust eliminates buffer overflows, use-after-free and data races at compile time — exactly the bug classes that plague network-facing C/C++ servers. |
| Single binary | `include_dir!` embeds the entire web client into the server. `tao` + `wry` use the OS WebView (WebView2 on Windows, WebKitGTK on Linux, WKWebView on macOS) instead of bundling a browser. `cargo build --release` produces `rubhysant(.exe)`. |
| Ecosystem | `axum` + `tokio` for HTTP/WebSocket, `argon2` for password hashing, `serde`/`serde_json` for the persistent model, `clap` for the CLI, `wasm-rubiks-solver` for the two-phase cube solver. All are mature, audited and actively maintained. |
| Determinism | A tiny SplitMix64 RNG and FNV-based seed derivation in `rng.rs` give identical scrambles on every platform and in both engines. No floating-point randomness, no hash-map iteration order in any output. |

## Why not Blood?

Blood is an experimental language exploring a novel ownership model (value ownership with "temporaries" and reference capabilities). It is genuinely interesting research, but it does not meet the requirements above today:

- **No production-ready ecosystem** for HTTP/WebSocket servers, password hashing, JSON persistence, WebGL/WebView desktop shells or a two-phase Rubik's solver.
- **No stable toolchain or long-term support guarantees**, which is a poor fit for a self-hosted server that stores accounts and persistent world state.
- **Small community and tooling**: fewer crates, less editor support, fewer security audits.
- **Hiring and contribution**: Rust is widely known; Blood is not.

The honest engineering answer: if Blood matures to the point where it can host an Axum-class server, a WebView shell and a verified solver ecosystem, the pure `rubhysant-core` crate is the natural first candidate for a port — its API is small, deterministic and I/O-free. Until then, Rust is the only choice that delivers the whole platform today.

## What Rust buys the player

- Instant moves: the browser engine mirrors Rust, so animations never wait for a round trip.
- Fair play: every run is replayed in Rust before it is accepted; the leaderboard cannot be spoofed by a modified client.
- A living universe that starts in one command and keeps working offline, on localhost, with no accounts on anyone else's server.
