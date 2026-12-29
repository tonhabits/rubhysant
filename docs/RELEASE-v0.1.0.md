# RUBHYSANT v0.1.0 — first release

The first tagged release of RUBHYSANT: a Rust platform for N-dimensional twisty
puzzles with a self-hosted universe server, WebGL2 browser client, WASM core,
desktop shell and CLI.

## Highlights

- **34 worlds from 2D to 10D** — mosaics, hypercubes up to the dekeract, tori,
  Klein bottles and more, all driven by one N-dimensional sticker engine.
- **Engine** — deterministic scramblers, notation parser, state hashes, group
  telemetry and a built-in solver (`rubhysant-core`).
- **WASM core** — `rubhysant-wasm` mirrors the engine in the browser and is
  cross-checked against Rust fixtures for every puzzle.
- **Web client** — WebGL2 renderer, Play Lab, Observatory, Ladder, Arena
  (leaderboards, events, live rooms), Bazaar, Commons, Studio, Codex, Profile
  and the Masukan feedback board.
- **Universe server** — HTTP + WebSocket, persistent `data/universe.json`,
  accounts and guests, sessions, leaderboards, market, community, rooms and
  the owner feedback inbox with optional webhook delivery.
- **Desktop shell** — `rubhysant desktop` starts the server in-process and opens
  a native WebView window.
- **CLI** — `serve`, `desktop`, `catalog`, `scramble`, `solve`, `bench`,
  `export-fixtures`.
- **Perpetual consumer ↔ developer loop** — feedback intake, triage, loop log
  and verification recorded in `docs/LOOP.md`, `docs/LOOP-LOG.md` and
  `docs/LOOP-STATUS.md`.

## Release assets

| Asset | What it is |
| --- | --- |
| `rubhysant-linux-x86_64` | Release binary built on Debian 13 x86_64 with the desktop feature (`serve`, `desktop`, `catalog`, `scramble`, `solve`, `bench`, `export-fixtures`). On headless Linux the `serve` and engine subcommands run without webkit; rebuild with `--no-default-features` if the WebKit runtime libraries are missing. |
| `rubhysant_core.wasm` | Pinned WASM engine core (`web/assets/rubhysant_core.wasm`, SHA-256 `63fd071f…d7b41a2`). Rebuild after engine changes with `bash scripts/build-wasm.sh`. |
| `rubhysant-web-v0.1.0.tar.gz` | Complete `web/` client bundle (HTML, CSS, JS, fonts, screenshots assets and the WASM core). The server binary also embeds this bundle. |
| `rubhysant-v0.1.0-linux-x86_64.tar.gz` | Self-contained Linux application archive built by the `release` workflow on `ubuntu-latest`: `rubhysant` binary, `web/` bundle, `README.md` and `SHA256SUMS.txt`. |
| `rubhysant-v0.1.0-windows-x86_64.zip` | Self-contained Windows application archive built by the `release` workflow on `windows-latest`: `rubhysant.exe`, `web/` bundle, `README.md` and `SHA256SUMS.txt`. |
| `SHA256SUMS` | SHA-256 checksums for the binary, WASM core and web bundle. |
| `SHA256SUMS-packages` | SHA-256 checksums for the Linux `.tar.gz` and Windows `.zip` archives. |

The Linux and Windows archives are produced by `.github/workflows/release.yml`
(matrix `ubuntu-latest` + `windows-latest`, triggered on `v*` tags or
`workflow_dispatch` with a tag input). Extract an archive and run
`./rubhysant serve --addr 127.0.0.1:8787 --data-dir data` (Linux) or
`rubhysant.exe serve --addr 127.0.0.1:8787 --data-dir data` (Windows).

Verify downloads:

```bash
sha256sum -c SHA256SUMS
sha256sum -c SHA256SUMS-packages
```

## Quick start from the assets

```bash
chmod +x rubhysant-linux-x86_64
./rubhysant-linux-x86_64 serve --addr 127.0.0.1:8787 --data-dir data
# open http://127.0.0.1:8787
```

Serve the standalone web bundle against an existing server (optional; the
release binary already embeds it):

```bash
tar -xzf rubhysant-web-v0.1.0.tar.gz
./rubhysant-linux-x86_64 serve --addr 127.0.0.1:8787 --data-dir data --web-dir web
```

CLI examples:

```bash
./rubhysant-linux-x86_64 catalog | head
./rubhysant-linux-x86_64 scramble hyper-34 --len 12 --seed 7
./rubhysant-linux-x86_64 solve cube-3 --seed 42
```

## Verification for this release

- `cargo test -p rubhysant-core` — 23 passed.
- `cargo test -p rubhysant-server` — 13 passed.
- `cargo build --release -p rubhysant-cli` — OK (`rubhysant 0.1.0`).
- `bash scripts/build-wasm.sh` — builds; the committed pinned WASM asset is
  kept unchanged for this release.
- `node scripts/smoke-ui.mjs` — 10 routes + live room flow (create room, start
  race, Play Lab redirect, server status `racing`) passed in headless Chromium.
- `./rubhysant catalog` and `./rubhysant scramble cube-3 --len 5 --seed 7` —
  OK.

## Notes

- The repository uses the SHA-256 Git object format.
- The server stores state in `data/universe.json`; the first registered account
  becomes the owner (or set `RUBHYSANT_OWNER`).
- Feedback webhook delivery uses `RUBHYSANT_FEEDBACK_WEBHOOK` with retries.
- Full documentation lives in `docs/` (architecture, puzzle universe, API,
  playing guide, feedback workflow and the loop protocol).
