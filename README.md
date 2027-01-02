# RUBHYSANT

<img src="docs/assets/rubhysant-icon.png" width="96" alt="Ikon aplikasi RUBHYSANT" align="right" />

**Semesta rubik yang hidup — a living Rubik's universe in Rust.**

RUBHYSANT is a self-hosted, cross-platform platform for N-dimensional twisty puzzles: 34 simulated worlds from 2D mosaics and 3D cubes/cuboids to 4D–10D hypercubes, periodic tori and Klein bottles — wrapped in a living universe server with accounts, leaderboards, seasons, events, live race rooms, a marketplace, community, a studio for publishing your own works, an embedded WebGL2 client, a native desktop shell and a single-binary CLI.

Everything is **100% Rust**: one engine crate powers the server, the CLI, the desktop shell and is compiled to WebAssembly for the browser, while the server stays the authority.

```
   ⬡ 34 worlds · 10 dimensions · 1 engine · 0 external services
```

---

## Highlights

- **Real N-dimensional engine** — sticker-permutation model shared by 2D mosaics (plane / torus / Klein bottle), 3D cubes & cuboids, 4D–10D hypercubes and D-dimensional tori. Canonical notation (`XY@Z=2-`), friendly notation (`R`, `R'`, `R2`, `2R`, `Rw`, `M/E/S`, `R(YZ)`, `X+(YZ)`), deterministic scramblers, group telemetry (cycles, order, parity) and built-in solvers (3×3 mosaic BFS; 2×2/3×3 cubes via a two-phase solver with embedded pruning tables).
- **WASM-accelerated browser core** — the exact Rust engine compiled to `wasm32-unknown-unknown` (`web/assets/rubhysant_core.wasm`, raw C ABI, no wasm-bindgen runtime). State hashing is roughly 13–30× faster and group telemetry 2.5–5× faster than the JS mirror, with automatic JS fallback. Rebuild with `bash scripts/build-wasm.sh`.
- **Custom WebGL2 N-D renderer** — iterative perspective projection from D dimensions to 3D, lens rotation planes, orbit camera with inertia, hover/pick highlight that lights the whole layer with a direction arrow, pointer-following drag-to-turn with 90° snap and 150 ms easing, layer-only slice animations with a move queue, bevel/rounded sticker shading, solid quads for 3D–6D and billboard + skeleton mode for 7D–10D, plus procedural surface immersions for torus and Klein-bottle mosaics.
- **Comfort & feel** — interactive 4-step **How to play / Cara bermain** tour that opens once on first visit and highlights the real board, camera, console and timer controls; a persistent **First-run guide / Panduan pertama** that tracks the real first-play steps (pick puzzle → scramble → turn a sticker → solve) with a **Try 2×2** shortcut; 44 px touch targets on coarse pointers; 15-second inspection timer with +2 s penalty and spoken overrun; live TPS in the HUD; persistent physics/visual/control/audio settings; colorblind palette; reduced motion; adaptive DPR; full keyboard shortcuts; macros (Seksi, Sune, T-Perm, Superflip); simple/complex/all move filters; shortcuts overlay (`?`); and a quality checklist in [docs/QUALITY.md](docs/QUALITY.md).
- **Self-hosted universe server** — Axum HTTP + WebSocket, Argon2id passwords, guest accounts, persistent `universe.json` (atomic writes, debounced background saves, no database), seeded Archivists, 34-puzzle catalog, 5-act / 34-trial Dimensional Ladder, daily challenge, seasonal events, XP/levels/titles, 18 achievements, Prism Credits, Bazaar marketplace, Commons feed + live chat, crews, community expeditions, Studio blueprints, live race rooms with chat/rematch and replay theatre. ETag/304 caching, cached catalog/solver results and a cached WASM-friendly engine.
- **Real multiplayer rooms** — Quick Match, join or create by code (or Enter), copy the room code from the room card, live watch and Play Lab panel, live room chat, ready/start with ready checkmarks, real-time progress broadcasts, rematch rounds and results; real explorers and Archivists share the same room model.
- **Community feedback → owner inbox** — in-app **Masukan** board for feature requests, bug reports and ideas with votes, statuses (`new → triaged → planned → in_progress → fixed/closed/declined`), priorities, owner notes, notifications, optional webhook delivery (Discord/Slack/ntfy/generic) with per-item delivery log, manual retry and attempt history, bulk triage with a shared owner note, archiving without losing history, and one-click GitHub issue links. The first registered explorer becomes the universe owner (or set `RUBHYSANT_OWNER`), creating a perpetual consumer ↔ developer loop.
- **Embedded web client** — the entire UI is compiled into the server binary (`include_dir!`), so one executable serves the API, WebSocket and the app. Bilingual (Bahasa Indonesia / English), command palette (`Ctrl+K`), procedural audio, procedural sigils, starfield + aurora design system.
- **Desktop shell** — `tao` + `wry` native window hosting the same universe, with the server started in-process, an embedded app icon in the window/taskbar, a Windows GUI-subsystem release binary (no console window; CLI subcommands reattach a parent console), and a Linux `.desktop` entry (`Terminal=false`, `Icon=rubhysant`) shipped in the archive.
- **Single-binary CLI** — `serve`, `desktop`, `catalog`, `scramble`, `solve`, `bench`, `export-fixtures`. Build with `--no-default-features` for a headless server/CLI on Linux without webkit2gtk.
- **Verified fairness** — every run is replayed and verified server-side; solver-assisted runs are flagged and excluded from main leaderboards.

---

## Visual documentation

![Play Lab — WebGL2 3D cube with the hovered layer highlighted and the turn arrow](docs/assets/play-webgl2-hover.png)

*Hovering a sticker lights its whole layer and draws the turn arrow; dragging follows the pointer and snaps to 90° with 150 ms easing.*

![Drag-to-turn, snap and keyboard turns animation](docs/assets/play-turn.gif)

[▶ Watch the short WebM clip (hover, drag-to-turn, snap, keyboard turns)](docs/assets/play-turn.webm)

<video controls loop muted playsinline src="docs/assets/play-turn.webm" width="720"></video>

| 4D tesseract client | Quality bar and domain research |
| --- | --- |
| ![Play Lab — 4D tesseract](docs/assets/play-tesseract.png) | [docs/QUALITY.md](docs/QUALITY.md) — core experience checklist with evidence · [docs/INSIGHTS-Q3.md](docs/INSIGHTS-Q3.md) — WCA, csTimer, Grubiks, J Perm research |

---

## Screenshots

| Observatory | Play Lab — 3D cube |
| --- | --- |
| ![Observatory](docs/screenshots/observatory.jpg) | ![Play Lab cube](docs/screenshots/play-cube-3.jpg) |

| Play Lab — 4D tesseract | Dimensional Ladder |
| --- | --- |
| ![Play Lab tesseract](docs/screenshots/play-tesseract.jpg) | ![Ladder](docs/screenshots/ladder.jpg) |

| Bazaar | Studio |
| --- | --- |
| ![Bazaar](docs/screenshots/bazaar.jpg) | ![Studio](docs/screenshots/studio.jpg) |

| Commons | Codex |
| --- | --- |
| ![Commons](docs/screenshots/commons.jpg) | ![Codex](docs/screenshots/codex.jpg) |

| Arena | Profile |
| --- | --- |
| ![Arena](docs/screenshots/arena.jpg) | ![Profile](docs/screenshots/profile.jpg) |

---

## Quick start

Requirements: Rust 1.75+ (stable), Node 18+ only for the optional engine cross-check/benchmark scripts. On Linux the desktop shell needs `webkit2gtk` dev packages; on Windows WebView2 (preinstalled on Windows 10/11); on macOS the system WebKit. The compiled WASM core is committed at `web/assets/rubhysant_core.wasm`; rebuild it after changing `rubhysant-core` with `bash scripts/build-wasm.sh` (or `scripts/build-wasm.ps1` on Windows).

```bash
# 1. Run the universe server (seeds a living universe on first start)
cargo run --release -p rubhysant-cli -- serve --addr 127.0.0.1:8787 --data-dir data

# 2. Open the universe
#    http://127.0.0.1:8787
```

Sign in as a guest in one click, or register an explorer account. Everything persists to `data/universe.json`.

### Desktop shell

```bash
cargo run --release -p rubhysant-cli -- desktop --addr 127.0.0.1:8787 --data-dir data
# or simply run the binary with no arguments — it opens the desktop app by default
./rubhysant
```

The CLI starts the universe server in-process (picking a free port if the requested one is busy) and opens the native window pointed at it with the RUBHYSANT app icon. A no-argument launch opens the desktop shell, so double-clicking the release binary works without a terminal/console window on Windows (the release binary uses the GUI subsystem; CLI subcommands attach the parent console). The Linux archive carries `rubhysant.desktop` (`Terminal=false`, `Icon=rubhysant`) plus `rubhysant.png`/`rubhysant.ico`; the web client links the same icon (`icon.svg`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `favicon.ico`) and `manifest.json`. Every start writes `<data-dir>/desktop.log`. If the graphical session is missing (`DISPLAY`/`WAYLAND_DISPLAY` empty) or the system WebView cannot start (WebKitGTK 4.1 on Linux, WebView2 Runtime on Windows), RUBHYSANT writes a clear log line, shows an error dialog when a display exists, falls back to opening the embedded server in the default browser, and keeps the server alive instead of exiting silently.

On a headless Linux machine without webkit2gtk, build the server/CLI without the desktop feature:

```bash
cargo run --release -p rubhysant-cli --no-default-features -- serve --addr 0.0.0.0:8787 --data-dir data
```

### Manager / launcher

One application manages its own releases. Open **Manager** in the app rail (`#/manager`) to pick a version, verify its sha256, preview every route in WebGL2 and read the full documentation in-app. From the CLI:

```bash
rubhysant manager status
rubhysant manager versions
rubhysant manager install v0.2.0   # download, verify sha256, install, activate
rubhysant manager use v0.1.0       # switch between installed versions
```

User data lives in a stable per-user data directory (`~/.local/share/rubhysant/data` on Linux, `%APPDATA%\rubhysant\data` on Windows, or `RUBHYSANT_DATA_DIR`), separate from version binaries; installing or switching versions never touches it. Older `universe.json` files are backed up and migrated automatically. See [docs/MANAGER.md](docs/MANAGER.md).

### CLI

```bash
rubhysant serve    [--addr 127.0.0.1:8787] [--data-dir <stable data dir>] [--no-seed] [--web-dir web]
rubhysant desktop  [--addr 127.0.0.1:8787] [--data-dir <stable data dir>] [--no-seed]
rubhysant manager  status | versions | install <tag> | use <tag>
rubhysant catalog  [--json]
rubhysant scramble cube-3 --len 20 --seed 42
rubhysant solve    cube-3 --seed 42
rubhysant solve    mosaic-3 --moves "B(0,0)+ B(1,1)-"
rubhysant bench    --iters 200
rubhysant export-fixtures --out fixtures.json
```

Example:

```
$ rubhysant scramble hyper-34 --len 12 --seed 7
hyper-34 · 216 stiker · seed 7 · 12 gerakan
  1. YZ@X=0+           L(YZ)
  2. XW@Y=2-           U(XW)'
  ...
```

---

## The universe

| Surface | What it is |
| --- | --- |
| **Observatorium** | Living dashboard: featured world with live 3D/4D preview, universe stats, daily challenge with scramble preview, live activity feed, online explorers, active events, season progress. |
| **Ruang Main (Play Lab)** | The N-dimensional workbench: WASM-accelerated engine, WebGL2 stage with drag-to-turn faces, move palette with simple/complex/all filters, typed move console, macros, lens sliders, group telemetry, history + redo, skins, solver, replay mode, settings and shortcuts overlays. Modes: free, ladder trial, daily, event challenge, expedition, live room (with chat/rematch), replay. |
| **Tangga Dimensi (Ladder)** | Five acts, 34 trials with prerequisites, par moves/time, 1–3 stars, XP and Prism Credit rewards. |
| **Arena** | Leaderboards (daily / weekly / all-time / XP, filterable by puzzle), seasonal & community events with challenge checklists and event leaderboards, live race rooms with Quick Match, join-by-code, real explorers + Archivists, live chat, ready/start, real-time progress, rematch and results. |
| **Bazaar** | Marketplace for skins, skylines, soundscapes, packs and templates. Acquire with Prism Credits, rate, equip, publish your own works. |
| **Commons** | Community transmissions with channels, likes and comments; live WebSocket chat; crews; community expeditions. |
| **Studio** | Expedition forge, skin atelier with live preview, event architect, personal blueprints, replay theatre. |
| **Codex** | Encyclopedia: how many Rubik positions exist, how dimensions work, notation, full catalog, architecture, why Rust, API reference, explorer tips. |
| **Profil** | Identity, level/XP, season tier rewards, achievements, inventory & equipping, best times, settings. |
| **Masukan (Feedback)** | Community feedback board: send feature requests, bug reports and ideas, vote, filter, follow your submissions, and (for the universe owner) triage the inbox with statuses, priorities, owner notes and GitHub issue links. |

### The 34 worlds

| Act | Worlds |
| --- | --- |
| **I — Fajar** | Mosaik 3×3, Kubus 2×2, Kuboid 2×2×3, Mosaik 4×4, Kubus 3×3, Kuboid 2×3×3 |
| **II — Cakrawala Ketiga** | Kuboid 2×2×4, Kubus 4×4, Kuboid 3×3×4, Kuboid 3×4×4, Kubus 5×5, Kuboid 3×3×5, Kubus 6×6, Kuboid 4×4×5, Kubus 7×7 |
| **III — Gerbang Keempat** | Mosaik Torus 3×3, Mosaik Klein 3×3, Torus 3×3×3, Tesseract 2⁴, Hiperkuboid 2×2×3×3, Tesseract 3⁴, Tesseract 4⁴, Mosaik Torus 4×4, Mosaik Klein 4×4, Torus 4D 2⁴ |
| **IV — Melampaui Bayangan** | Penteract 2⁵, Torus 5D 2⁵, Penteract 3⁵, Hexeract 2⁶, Hexeract 3⁶ |
| **V — Yang Tak Terjangkau** | Hepteract 2⁷, Octeract 2⁸, Enneract 2⁹, Dekeract 2¹⁰ |

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser / Desktop WebView"]
    UI["web/ — HTML + CSS + ES modules"]
    JS["engine.js — JS mirror of the engine"]
    GL["renderer.js — WebGL2 N-D renderer"]
    UI --> JS --> GL
  end

  subgraph Server["rubhysant-server (Axum)"]
    API["/api REST handlers"]
    WS["/ws WebSocket hub"]
    STATE["AppState — Mutex<UniverseState>"]
    DISK["universe.json (atomic writes)"]
    WEB["Embedded web/ via include_dir!"]
    API --> STATE
    WS --> STATE
    STATE --> DISK
  end

  subgraph Core["rubhysant-core"]
    PUZ["puzzle.rs — sticker permutations"]
    NOT["notation.rs — canonical + friendly"]
    SCR["scramble.rs — deterministic"]
    SOL["solver.rs — BFS + two-phase"]
    CAT["catalog.rs — 34 worlds, trials, achievements"]
  end

  subgraph Bin["rubhysant-cli"]
    CLI["serve · desktop · catalog · scramble · solve · bench · export-fixtures"]
    DESK["rubhysant-desktop — tao + wry"]
  end

  UI -- "fetch /api + WebSocket" --> API
  UI -- "static assets" --> WEB
  API --> Core
  CLI --> Server
  CLI --> Core
  CLI --> DESK
  DESK --> UI
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design, data model and request flows.

### Repository layout

```
crates/
  rubhysant-core/      N-dimensional puzzle engine, notation, scramblers, solvers, catalog
  rubhysant-wasm/      raw C-ABI WebAssembly bridge for the core engine
  rubhysant-server/    Axum universe server, persistence, WebSocket, embedded web client
  rubhysant-desktop/   tao + wry native shell
  rubhysant-cli/       single binary `rubhysant`
web/                   embedded web client (HTML, CSS, ES modules, fonts, app icons, manifest, WASM core)
packaging/             Linux desktop entry (rubhysant.desktop)
docs/                  architecture, puzzle universe, API, why Rust, playing guide, feedback loop
scripts/               engine cross-check, benchmark, WASM build, feedback digest + dev helpers
.github/               CI (Windows / Linux / macOS), auto-merge, issue templates
.github/workflows/     CI and auto-merge workflows
```

---

## Community feedback loop

RUBHYSANT is built as a perpetual **consumer ↔ developer loop**: players submit bugs, feature requests and ideas from inside the app; the owner triages them in a private inbox; work ships back to the same app; new features generate new feedback.

- **Consumers** open **Masukan** (`#/feedback`) or the **Laporkan** button in the Play Lab, pick a kind (`feature`, `bug`, `idea`, `other`), submit, vote on other ideas, and follow their own submissions.
- **The owner** is the first non-guest registered account (or the username in `RUBHYSANT_OWNER`). The owner gets an inbox tab, topbar badge, notifications, and can set status (`new → triaged → planned → in_progress → fixed/closed/declined`), priority, owner notes and seen state.
- **Delivery** happens through the persistent inbox, in-app notifications, live WebSocket broadcasts, optional `RUBHYSANT_FEEDBACK_WEBHOOK` (Discord/Slack/ntfy/generic) and prefilled GitHub issues using the repo's issue templates.
- **Closing the loop** notifies the submitter when the status changes, so the consumer sees their feedback become a shipped change.

See [docs/FEEDBACK.md](docs/FEEDBACK.md) for the full workflow, status meanings, webhook payloads and API.

---

## Verification

```bash
# Rust engine tests (23 tests: permutations, notation, scramblers, solvers, catalog)
cargo test -p rubhysant-core

# Server smoke test (15 tests): auth → session → solver → complete → leaderboard → market → community → daily → rooms → feedback inbox, plus /api/version, /api/docs and schema migration
cargo test -p rubhysant-server

# Headless-browser UI smoke over the eleven main routes (including Manager) plus a live room flow
cargo build --release -p rubhysant-cli
node scripts/smoke-ui.mjs

# Build the WASM core (also run in CI)
bash scripts/build-wasm.sh

# Cross-check the browser JS mirror AND the WASM core against Rust fixtures (all 34 puzzles)
cargo run --release -p rubhysant-cli -- export-fixtures --out fixtures.json
node scripts/verify-engine.mjs fixtures.json

# Benchmark JS mirror vs WASM core (applyToken / metrics / stateHash)
node scripts/bench-engine.mjs
```

The JS engine and the WASM core must reproduce the exact FNV-1a state hash, cycle metrics, order and parity for every puzzle, and replay every solver solution to the solved state. On the reference machine the WASM core is roughly 13–30× faster at state hashing and 2.5–5× faster at group telemetry, with applyToken up to ~2.3× faster on 3×3 and ~1.6× faster on 10D.

---

## Releases

Current release: **v0.4.44** — see [docs/RELEASE-v0.4.44.md](docs/RELEASE-v0.4.44.md) (saved and copyable algorithms, inspection cancel by touch button, Esc or I, full history beyond 40 moves, and a result card that shares the server's own time and TPS) and [docs/RELEASE-v0.4.43.md](docs/RELEASE-v0.4.43.md) (readable player notation for scramble and history, WCA 8 s/12 s inspection callouts, shareable result summary with TPS chip, and a 4D+ guide practice turn that states its price) and [docs/RELEASE-v0.4.42.md](docs/RELEASE-v0.4.42.md) (direct hover and drag-to-turn on 4D–10D hypercubes with plane selection and live preview) and [docs/RELEASE-v0.4.41.md](docs/RELEASE-v0.4.41.md) (4D+ Belajar auto-walk and deeper search, 3×3 wide/slice notation `Rw`/`M/E/S` with fixed centers, Rust `B(XY)`/`B(XY)2` parser fix, practice stats with TPS and sparkline) and [docs/RELEASE-v0.4.40.md](docs/RELEASE-v0.4.40.md) (play-quality sprint: hover/drag/layer animation, inspection/TPS, how-to-play tour, 44 px touch targets, first-run guide, 4D Belajar walk, B-face streaming, app icon + true desktop packaging) and [docs/RELEASE-v0.4.39.md](docs/RELEASE-v0.4.39.md) (checked face hints turn/pair/plan, hint cache, history chip rewind) and [docs/RELEASE-v0.4.38.md](docs/RELEASE-v0.4.38.md) (next-face hint, finished-face counts, console view tokens on every hypercube) and [docs/RELEASE-v0.4.37.md](docs/RELEASE-v0.4.37.md) (4D+ guide and goal, console repeats and lowercase tokens, history copy, race-finish record) and [docs/RELEASE-v0.4.36.md](docs/RELEASE-v0.4.36.md) (Home / `[` `]` on focused lens sliders, spoken lens resets) and [docs/RELEASE-v0.4.35.md](docs/RELEASE-v0.4.35.md) (scramble sequence display + copy, per-plane lens reset, 4D–10D view roll, race finish payout + podium) and [docs/RELEASE-v0.4.34.md](docs/RELEASE-v0.4.34.md) (move-console command history, active lens plane marker, record board place and caller standing) and [docs/RELEASE-v0.4.33.md](docs/RELEASE-v0.4.33.md) (N-dimensional lens and camera controls, record chase and result gap, accessible tablists and live chat logs) and [docs/RELEASE-v0.4.32.md](docs/RELEASE-v0.4.32.md) (weekly rollover in the rules card, Commons channel tablist, Feedback/Bazaar/Commons accessible names) and [docs/RELEASE-v0.4.31.md](docs/RELEASE-v0.4.31.md) (the in-app rules card lists the community allowances) and [docs/RELEASE-v0.4.30.md](docs/RELEASE-v0.4.30.md) (the race prize allowance on the Arena rooms tab; a run buffer that keeps its records) and [docs/RELEASE-v0.4.29.md](docs/RELEASE-v0.4.29.md) (the community prize allowance is named before a community board is opened) and [docs/RELEASE-v0.4.28.md](docs/RELEASE-v0.4.28.md) (daily streak read-back, community board publishing/prize allowances and the Studio quota shown before the form) and [docs/RELEASE-v0.4.27.md](docs/RELEASE-v0.4.27.md) (a departed racer keeps their result on the board; the err-lang smoke probe settles boot) and [docs/RELEASE-v0.4.26.md](docs/RELEASE-v0.4.26.md) (the sign-in gate tabs are a wired tablist/tabpanel) and [docs/RELEASE-v0.4.25.md](docs/RELEASE-v0.4.25.md) (a wall-clock board cannot be written after its window) and [docs/RELEASE-v0.4.24.md](docs/RELEASE-v0.4.24.md) (Masukan board tabs are a wired tablist/tabpanel) and [docs/RELEASE-v0.4.23.md](docs/RELEASE-v0.4.23.md) (Arena tabs are a wired tablist/tabpanel) and [docs/RELEASE-v0.4.22.md](docs/RELEASE-v0.4.22.md) (Manager no longer calls GitHub from the browser) and [docs/RELEASE-v0.4.21.md](docs/RELEASE-v0.4.21.md) (live move-stream pace, watched-stream time floors, room series score) and [docs/RELEASE-v0.4.20.md](docs/RELEASE-v0.4.20.md) (Settings tabs are a real tablist/tabpanel) and [docs/RELEASE-v0.4.19.md](docs/RELEASE-v0.4.19.md) (route title keeps the RUBHYSANT tagline) and [docs/RELEASE-v0.4.18.md](docs/RELEASE-v0.4.18.md) (each route names its page) and [docs/RELEASE-v0.4.17.md](docs/RELEASE-v0.4.17.md) (modals keep keyboard focus inside the dialog) and [docs/RELEASE-v0.4.16.md](docs/RELEASE-v0.4.16.md) (keyboard focus is always visible) and [docs/RELEASE-v0.4.15.md](docs/RELEASE-v0.4.15.md) (footer and Profile show the running server version) and [docs/RELEASE-v0.4.14.md](docs/RELEASE-v0.4.14.md) (settings toggles announce their state with ARIA) and [docs/RELEASE-v0.4.13.md](docs/RELEASE-v0.4.13.md) (attempt history with replay, prize rules before the first move, move-stream pace live, manager doctor) and [docs/RELEASE-v0.4.12.md](docs/RELEASE-v0.4.12.md) (`rubhysant manager doctor` health check) and [docs/RELEASE-v0.4.11.md](docs/RELEASE-v0.4.11.md) (Manager data-directory picker, last week's board on Observatory, poll-write fix) and [docs/RELEASE-v0.4.10.md](docs/RELEASE-v0.4.10.md) (the LiveOps schedule transitions live across event boundaries) and [docs/RELEASE-v0.4.9.md](docs/RELEASE-v0.4.9.md) (the LiveOps schedule now lists the last ended board) and [docs/RELEASE-v0.4.8.md](docs/RELEASE-v0.4.8.md) (official weekly board, role-title i18n and a LiveOps schedule on Play) and [docs/RELEASE-v0.4.7.md](docs/RELEASE-v0.4.7.md) (rank titles, API errors and the Archivists' chat follow the language toggle) and [docs/RELEASE-v0.4.6.md](docs/RELEASE-v0.4.6.md) (the whole app, server notifications and live activity follow the language toggle) and [docs/RELEASE-v0.4.5.md](docs/RELEASE-v0.4.5.md) (a missing translation no longer ships as its own key; dictionary gate) and [docs/RELEASE-v0.4.4.md](docs/RELEASE-v0.4.4.md) (a prize needs a pace the server watched, not a time claim) and [docs/RELEASE-v0.4.3.md](docs/RELEASE-v0.4.3.md) (desktop app no-arg launch, loud errors/logs, browser fallback and release-archive desktop smoke), [docs/RELEASE-v0.4.1.md](docs/RELEASE-v0.4.1.md) (a server-watched pace behind every record and a bounded reward economy on every board), [docs/RELEASE-v0.4.0.md](docs/RELEASE-v0.4.0.md) (fair records and in-app Manager install/reinstall), [docs/RELEASE-v0.3.0.md](docs/RELEASE-v0.3.0.md) (in-app Manager state/switch API and ghost-room pruning) and [docs/RELEASE-v0.2.1.md](docs/RELEASE-v0.2.1.md) (room trust fixes). GitHub Release assets:

- `rubhysant-v0.4.43-linux-x86_64.tar.gz` and `rubhysant-v0.4.43-windows-x86_64.zip` — self-contained application archives (binary + `web/` bundle + README + `rubhysant.desktop` + `rubhysant.png`/`rubhysant.ico` app icons + `SHA256SUMS.txt`) built by `.github/workflows/release.yml` on `ubuntu-latest` and `windows-latest`; the Linux archive is smoke-tested under `xvfb-run` (window present, process alive ≥ 8 s, internal HTTP 200, loud headless failure) before upload.
- `rubhysant-v0.4.43-linux-x86_64.tar.gz.sha256` and `rubhysant-v0.4.43-windows-x86_64.zip.sha256` — per-archive checksums, alongside `SHA256SUMS-packages`.
- `rubhysant_core.wasm` — pinned WASM engine core.
- `SHA256SUMS` and `SHA256SUMS-packages` — checksums for the binary/WASM/web assets and for the Linux/Windows archives.

Release history: **v0.4.11** (data-dir picker + last week board + poll-write fix), **v0.4.10** (LiveOps schedule live + release audit), **v0.4.9** (last ended board in LiveOps schedule), **v0.4.8** (weekly board + LiveOps schedule), **v0.4.7** (rank/API error/chat i18n), **v0.4.6** (full i18n sweep in release artifacts), **v0.4.5** (i18n dictionary gate), **v0.4.4** (watched prize fix in release artifacts), **v0.4.3** (desktop app fixed & release smoke), **v0.4.1** (watched pace & bounded rewards), **v0.4.0** (fair records & in-app install), **v0.3.0** (in-app Manager switch & Arena cleanup), **v0.2.1** (room trust fixes), **v0.2.0** (Manager & launcher), **v0.1.0** (first release).

Verify and run:

```bash
sha256sum -c SHA256SUMS
chmod +x rubhysant-linux-x86_64
./rubhysant-linux-x86_64 serve --addr 127.0.0.1:8787 --data-dir data
```

---

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — crates, data model, request flows, persistence, WebSocket protocol, security.
- [docs/PUZZLE-UNIVERSE.md](docs/PUZZLE-UNIVERSE.md) — the mathematics of the 34 worlds: sticker model, hypercubes, tori, Klein bottles, notation, solvers, rendering.
- [docs/API.md](docs/API.md) — complete REST + WebSocket reference.
- [docs/WHY-RUST.md](docs/WHY-RUST.md) — why the platform is 100% Rust (and why not Blood).
- [docs/PLAYING.md](docs/PLAYING.md) — controls, shortcuts, settings, screen-reader/keyboard play, multiplayer, feedback, notation cheat sheet, solver etiquette, progression.
- [docs/FEEDBACK.md](docs/FEEDBACK.md) — the community feedback → owner inbox → development loop.
- [docs/LOOP.md](docs/LOOP.md) — the perpetual consumer ↔ developer loop protocol, automation contract and instabox runbook.
- [docs/MANAGER.md](docs/MANAGER.md) — release manager/launcher: version picker, sha256 verification, stable data dir, server compatibility, in-app preview and docs.
- [CHANGELOG.md](CHANGELOG.md) — release history.
- [docs/LOOP-LOG.md](docs/LOOP-LOG.md) — shipped loop cycles with commits and verification.
- [docs/INSIGHTS.md](docs/INSIGHTS.md) — dated developer/consumer research (sources, findings, real needs) that drives the loop's next improvements.
- [docs/INSIGHTS-Q3.md](docs/INSIGHTS-Q3.md) — Q3 play-quality research: WCA inspection, csTimer timing/TPS, Grubiks drag/swipe, J Perm finger-trick flow.
- [docs/QUALITY.md](docs/QUALITY.md) — the core play-experience checklist; every cycle closes at least one item with evidence.
- [docs/RELEASE-v0.1.0.md](docs/RELEASE-v0.1.0.md) — first release notes, assets, checksums and verification.
- [docs/RELEASE-v0.2.0.md](docs/RELEASE-v0.2.0.md) — Manager & launcher release notes.
- [docs/RELEASE-v0.2.1.md](docs/RELEASE-v0.2.1.md) — room trust fixes release notes.
- [docs/RELEASE-v0.3.0.md](docs/RELEASE-v0.3.0.md) — in-app Manager switch & Arena cleanup release notes.
- [docs/RELEASE-v0.4.1.md](docs/RELEASE-v0.4.1.md) — watched pace & bounded rewards release notes.
- [docs/RELEASE-v0.4.0.md](docs/RELEASE-v0.4.0.md) — fair records & in-app install release notes.

---

## License

MIT — see [LICENSE](LICENSE).
