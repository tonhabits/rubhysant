# RUBHYSANT

**Semesta rubik yang hidup — a living Rubik's universe in Rust.**

RUBHYSANT is a self-hosted, cross-platform platform for N-dimensional twisty puzzles: 34 simulated worlds from 2D mosaics and 3D cubes/cuboids to 4D–10D hypercubes, periodic tori and Klein bottles — wrapped in a living universe server with accounts, leaderboards, seasons, events, live race rooms, a marketplace, community, a studio for publishing your own works, an embedded WebGL2 client, a native desktop shell and a single-binary CLI.

Everything is **100% Rust**: one engine crate powers the server, the CLI, the desktop shell and is mirrored in the browser for instant feedback while the server stays the authority.

```
   ⬡ 34 worlds · 10 dimensions · 1 engine · 0 external services
```

---

## Highlights

- **Real N-dimensional engine** — sticker-permutation model shared by 2D mosaics (plane / torus / Klein bottle), 3D cubes & cuboids, 4D–10D hypercubes and D-dimensional tori. Canonical notation (`XY@Z=2-`), friendly notation (`R`, `R'`, `R2`, `2R`, `Rw`, `M/E/S`, `R(YZ)`, `X+(YZ)`), deterministic scramblers, group telemetry (cycles, order, parity) and built-in solvers (3×3 mosaic BFS; 2×2/3×3 cubes via a two-phase solver with embedded pruning tables).
- **Custom WebGL2 N-D renderer** — iterative perspective projection from D dimensions to 3D, lens rotation planes, orbit camera, animated slice/block moves, solid quads for 3D–6D and billboard + skeleton mode for 7D–10D, plus procedural surface immersions for torus and Klein-bottle mosaics.
- **Self-hosted universe server** — Axum HTTP + WebSocket, Argon2id passwords, guest accounts, persistent `universe.json` (atomic writes, no database), seeded Archivists, 34-puzzle catalog, 5-act / 34-trial Dimensional Ladder, daily challenge, seasonal events, XP/levels/titles, 18 achievements, Prism Credits, Bazaar marketplace, Commons feed + live chat, crews, community expeditions, Studio blueprints, live race rooms and replay theatre.
- **Embedded web client** — the entire UI is compiled into the server binary (`include_dir!`), so one executable serves the API, WebSocket and the app. Bilingual (Bahasa Indonesia / English), command palette (`Ctrl+K`), procedural audio, procedural sigils, starfield + aurora design system.
- **Desktop shell** — `tao` + `wry` native window hosting the same universe, with the server started in-process.
- **Single-binary CLI** — `serve`, `desktop`, `catalog`, `scramble`, `solve`, `bench`, `export-fixtures`.
- **Verified fairness** — every run is replayed and verified server-side; solver-assisted runs are flagged and excluded from main leaderboards.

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

Requirements: Rust 1.75+ (stable), Node 18+ only for the optional engine cross-check script. On Linux the desktop shell needs `webkit2gtk` dev packages; on Windows WebView2 (preinstalled on Windows 10/11); on macOS the system WebKit.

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
```

The CLI starts the universe server in-process (picking a free port if the requested one is busy) and opens the native window pointed at it.

### CLI

```bash
rubhysant serve    [--addr 127.0.0.1:8787] [--data-dir data] [--no-seed] [--web-dir web]
rubhysant desktop  [--addr 127.0.0.1:8787] [--data-dir data] [--no-seed]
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
| **Ruang Main (Play Lab)** | The N-dimensional workbench: WebGL2 stage, move palette, typed move console, lens sliders, group telemetry, history, skins, solver, replay mode. Modes: free, ladder trial, daily, event challenge, expedition, live room, replay. |
| **Tangga Dimensi (Ladder)** | Five acts, 34 trials with prerequisites, par moves/time, 1–3 stars, XP and Prism Credit rewards. |
| **Arena** | Leaderboards (daily / weekly / all-time / XP, filterable by puzzle), seasonal & community events with challenge checklists and event leaderboards, live race rooms with simulated Archivists and real-time progress. |
| **Bazaar** | Marketplace for skins, skylines, soundscapes, packs and templates. Acquire with Prism Credits, rate, equip, publish your own works. |
| **Commons** | Community transmissions with channels, likes and comments; live WebSocket chat; crews; community expeditions. |
| **Studio** | Expedition forge, skin atelier with live preview, event architect, personal blueprints, replay theatre. |
| **Codex** | Encyclopedia: how many Rubik positions exist, how dimensions work, notation, full catalog, architecture, why Rust, API reference, explorer tips. |
| **Profil** | Identity, level/XP, season tier rewards, achievements, inventory & equipping, best times, settings. |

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
  rubhysant-server/    Axum universe server, persistence, WebSocket, embedded web client
  rubhysant-desktop/   tao + wry native shell
  rubhysant-cli/       single binary `rubhysant`
web/                   embedded web client (HTML, CSS, ES modules, fonts, favicon)
docs/                  architecture, puzzle universe, API, why Rust, playing guide
scripts/               engine cross-check + dev helpers
.github/workflows/     CI (Windows / Linux / macOS) and auto-merge
```

---

## Verification

```bash
# Rust engine tests (22 tests: permutations, notation, scramblers, solvers, catalog)
cargo test -p rubhysant-core

# Server smoke test: auth → session → solver → complete → leaderboard → market → community → daily → room
cargo test -p rubhysant-server

# Cross-check the browser JS engine against Rust fixtures (all 34 puzzles)
cargo run --release -p rubhysant-cli -- export-fixtures --out fixtures.json
node scripts/verify-engine.mjs fixtures.json
```

The JS engine must reproduce the exact FNV-1a state hash, cycle metrics, order and parity for every puzzle, and replay every solver solution to the solved state.

---

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — crates, data model, request flows, persistence, WebSocket protocol, security.
- [docs/PUZZLE-UNIVERSE.md](docs/PUZZLE-UNIVERSE.md) — the mathematics of the 34 worlds: sticker model, hypercubes, tori, Klein bottles, notation, solvers, rendering.
- [docs/API.md](docs/API.md) — complete REST + WebSocket reference.
- [docs/WHY-RUST.md](docs/WHY-RUST.md) — why the platform is 100% Rust (and why not Blood).
- [docs/PLAYING.md](docs/PLAYING.md) — controls, notation cheat sheet, solver etiquette, progression.

---

## License

MIT — see [LICENSE](LICENSE).
