# RUBHYSANT Architecture

RUBHYSANT is a Cargo workspace of five crates around one simulation core. The server, CLI, desktop shell and browser client all speak the same puzzle model; the server is always the authority.

```mermaid
flowchart TB
  subgraph Browser["web/ (embedded in server binary)"]
    Main["main.js — auth gate, router, WS, palette"]
    Pages["pages/*.js — observatory, play, ladder, arena, bazaar, commons, studio, codex, profile"]
    Eng["engine.js — JS mirror of rubhysant-core"]
    Ren["renderer.js — WebGL2 N-D renderer"]
    Main --> Pages --> Eng
    Pages --> Ren --> Eng
  end

  subgraph Server["rubhysant-server"]
    Router["build_router()"]
    Api["api.rs — ~45 handlers"]
    Ws["ws.rs — presence, chat, rooms"]
    State["AppState { Mutex<UniverseState>, broadcast::Sender<Value>, data_dir }"]
    Web["serve_web() — include_dir!(web/)"]
    Router --> Api --> State
    Router --> Ws --> State
    Router --> Web
  end

  subgraph Core["rubhysant-core"]
    Puzzle["puzzle.rs"]
    Notation["notation.rs"]
    Scramble["scramble.rs"]
    Solver["solver.rs"]
    Catalog["catalog.rs"]
    Group["group.rs"]
    Rng["rng.rs"]
  end

  subgraph Wasm["rubhysant-wasm"]
    Bridge["raw C ABI bridge → web/assets/rubhysant_core.wasm"]
  end

  subgraph Bin["rubhysant-cli"]
    Cli["main.rs"]
    Desk["rubhysant-desktop (tao + wry)"]
  end

  Browser -- "HTTP /api + WS /ws" --> Router
  Api --> Core
  Ws --> Core
  Cli --> Server
  Cli --> Core
  Cli --> Desk
  Desk --> Browser
  Bridge --> Core
  Browser -. "WebAssembly fast path" .-> Bridge
```

## 1. `rubhysant-core`

The simulation heart. No I/O, no async, no globals — pure deterministic computation.

| Module | Responsibility |
| --- | --- |
| `puzzle.rs` | `PuzzleKind` (`Mosaic`, `Hypercube`, `Torus`), `Move` (`Slice`, `Block`), `Puzzle` geometry, `permutation()`, `apply_move()`, `index_of()`, `rotate_normal()`, `state_hash()`. |
| `notation.rs` | Canonical tokens (`XY@Z=2-`, `B(0,1)+`), friendly parsing (`R`, `R'`, `R2`, `2R`, `Rw`, `M/E/S`, `R(YZ)`, `X+(YZ)`), labels, `basic_moves()` generator palette. |
| `scramble.rs` | Deterministic `Rng`-driven scramblers per family, avoiding cancellations and same-layer repeats; never returns a solved scramble. |
| `solver.rs` | 3×3 mosaic BFS over the 9! state space (all topologies); 2×2/3×3 cubes via `wasm-rubiks-solver` two-phase solver with embedded pruning tables; 2×2 odd-parity embedding trick; solution replay verification. |
| `group.rs` | Cycle decomposition, order (LCM capped at 10¹⁸), parity, max cycle. |
| `catalog.rs` | 34 `PuzzleDef`s across 5 acts, 34 `Trial`s with prerequisites and rewards, 18 `AchievementDef`s, `acts()`. |
| `rng.rs` | SplitMix64-style deterministic RNG and `seed_from(&[&str])` FNV-based seed derivation. |

The `solver` Cargo feature (default on) gates the heavy two-phase solver so the WASM build stays small; `catalog.rs` caches the catalog, trials, achievements and acts in `OnceLock` for zero-allocation lookups.

### Sticker model

A puzzle is a finite set of sticker positions. A state is a permutation `state[i] = home sticker currently sitting at position i`. A move is a permutation `perm[i] = destination of the sticker at i`; applying it computes `new[perm[i]] = old[i]`.

- **Mosaic** — `n×n` cells, moves rotate a 2×2 block (`Move::Block`). Topologies: `Plane`, `Torus` (wrap), `Klein` (wrap with x-reflection when crossing the y boundary).
- **Hypercube** — `dims: Vec<u16>` (2–10 axes, each 2–12). Stickers are indexed per axis/side facet: `offsets[a] + side * axis_cells[a] + cell`. A `Move::Slice` rotates plane `(b, c)` on the layer where the fixed axis `a = v`. Normals rotate with the slice.
- **Torus** — D-dimensional periodic grid with `2·D·n^D` stickers; slice rotations wrap coordinates with `rem_euclid`.

The 3×3 fixed-center rule: for a uniform 3×3×3 hypercube (`is_uniform_cube()` requires exactly 3 axes), middle slices and wide moves are rejected because centers are fixed. For 4D+ hypercubes inner slices are valid and essential.

## 2. `rubhysant-server`

Axum 0.8 server with an in-memory `UniverseState` behind a `Mutex`, persisted atomically to `universe.json`.

### State

`UniverseState` (see `model.rs`) holds:

- `users`, `usernames`, `tokens`, `online` — accounts, Argon2id hashes, bearer tokens, presence timestamps.
- `sessions` — short-lived play sessions (puzzle, mode, seed, scramble, ref ids, completion flag).
- `runs` — every accepted run (user, puzzle, mode, time, moves, assisted, scramble, solution, stars).
- `market` — Bazaar items (skins, skylines, soundscapes, packs, templates) with ratings and downloads.
- `posts`, `crews`, `expeditions`, `blueprints`, `events`, `rooms`, `chat`, `season`, `counter`.
- `feedback`, `owner_id` — community feedback items and the universe owner (first non-guest, non-simulated registrant, or the username in `RUBHYSANT_OWNER`).

`AppState::new(data_dir, seed_if_empty)` loads `universe.json` when present, otherwise seeds a living universe (`seed.rs`): 12 Archivists, 24 market items, 12 posts, 5 crews, 3 events, 6 expeditions, a season with tiers, seeded runs for every puzzle, chat history and a daily room. Writes are debounced: mutations mark the state dirty and a background saver flushes to `universe.json.tmp` then renames (and `Drop` flushes on shutdown). The server caches the catalog JSON, solver results and serves static assets with ETag/304 + cache headers.

### Request flow: one run

```mermaid
sequenceDiagram
  participant C as Browser (engine.js)
  participant S as Server (api.rs)
  participant R as rubhysant-core
  C->>S: POST /api/sessions {puzzle_id, mode, ...}
  S->>R: scramble_tokens(puzzle, len, seed)
  S-->>C: session {id, scramble:[{token,label,moves}]}, generators, palette
  loop each move
    C->>C: engine.applyMove (instant, animated by renderer.js)
  end
  C->>S: POST /api/sessions/{id}/complete {moves, elapsed_ms, assisted}
  S->>R: replay scramble + moves → state
  S->>R: is_solved(state)?
  alt solved
    S->>S: rewards, achievements, trial/event progress, run, notifications
    S-->>C: {accepted, run, rewards, achievements, user, season}
    S-->>C: WS broadcast activity / room
  else not solved
    S-->>C: 422 {error, solved:false, in_place, stickers}
  end
```

The solver endpoint `POST /api/sessions/{id}/solve` replays the current moves, calls `solve_tokens`, and returns friendly tokens. The client applies them and submits with `assisted: true`; assisted runs earn quarter rewards and are excluded from leaderboards.

### Modes

| Mode | Seed source | Rewards | Notes |
| --- | --- | --- | --- |
| `free` | random per session | `10 + 5·difficulty` XP, `5 + 2·difficulty` credits | Any puzzle, any scramble length. |
| `trial` | trial seed | trial XP/credits on first clear; 1–3 stars by par | Prerequisites enforced; 10% XP on repeats. |
| `daily` | date seed | `25 + 4·difficulty` XP, `15 + 3·difficulty` credits | Puzzle chosen deterministically per UTC date. |
| `event` | challenge seed | challenge rewards; full-event bonus | Only while event is active; progress tracked per challenge. |
| `expedition` | expedition seed | `15 + 3·difficulty` XP, `8 + 2·difficulty` credits | Increments expedition plays/completions. |
| `room` | room seed | `20 + 4·difficulty` XP, `10 + 3·difficulty` credits | Marks room member finished; broadcasts room. |

### Feedback flow

`POST /api/feedback` stores a `Feedback` item in `UniverseState.feedback`, notifies every owner account, broadcasts a `feedback` WebSocket frame, and (when `RUBHYSANT_FEEDBACK_WEBHOOK` is set) POSTs a JSON payload to Discord/Slack/ntfy/generic endpoints. The owner triages via `PATCH /api/feedback/{id}` (status, priority, owner note, seen); status changes notify the submitter. `GET /api/feedback` serves the public board with votes and filters; `GET /api/feedback/inbox` is owner-only. Every view includes a prefilled GitHub issue URL built from `.github/ISSUE_TEMPLATE/`.

### WebSocket (`/ws?token=`)

- On connect: sends `hello` with `server_time`, full `rooms` payloads, last 30 `chat` messages and `you`.
- Broadcasts: `presence` (online counts + explorers), `chat` (new message), `rooms` (full room payloads), `room` (full room view), `room_chat` (room chat message), `feedback` (board/inbox update), `activity` (universe feed).
- Incoming: `{type:"chat", body}` (auth required, 500 chars max), `{type:"ping"}`, `{type:"rooms"}`.
- Presence is refreshed every 30 s; a user counts as online if seen within 180 s.

### Static web client

`serve_web` serves files from `RUBHYSANT_WEB_DIR` when set (useful for development), otherwise from the embedded `web/` directory compiled with `include_dir!`. Unknown extension-less paths fall back to `index.html` (SPA routing via hash is client-side). Responses carry ETag/304 validation and cache headers: assets under `assets/` (including `rubhysant_core.wasm`) are cached for a day; HTML/CSS/JS are `no-cache`.

### Security

- Passwords hashed with Argon2id (per-user salt derived from user id, username and timestamp; stored as PHC string).
- Bearer tokens are 256-bit random hex; stored in `tokens` map.
- Guests get a temporary account (`is_guest`) with starter inventory; they can play and post but are excluded from the XP leaderboard.
- Every completion is replayed server-side; the client cannot claim a win without a valid move sequence.
- CORS allows `*` for the API (self-hosted, token-authenticated); no cookies are used.

## 3. `rubhysant-desktop`

A thin native shell: `tao` creates a 1440×920 window, `wry` hosts the system WebView pointed at the embedded server URL. Devtools are enabled in debug builds. The CLI starts the server on a background thread (picking a free port if needed), waits for the TCP port, then runs the event loop. `rubhysant` with no arguments defaults to `desktop`. Startup failures are written to `<data-dir>/desktop.log`, reported through a native dialog when a display exists, and fall back to opening the embedded server in the browser while keeping the server alive; a missing `DISPLAY`/`WAYLAND_DISPLAY` on Linux exits with a clear message rather than a GTK panic.

## 4. `rubhysant-cli`

One binary, `rubhysant`:

| Command | Description |
| --- | --- |
| `serve` | Runs the universe server with `--addr`, `--data-dir`, `--no-seed`, `--web-dir`. |
| `desktop` | Starts the server in-process and opens the desktop shell. |
| `catalog` | Prints the 34-world catalog (or `--json`). |
| `scramble` | Prints a deterministic scramble with canonical tokens and friendly labels. |
| `solve` | Scrambles (or applies `--moves`) and solves with the built-in solver, verifying the result. |
| `bench` | Measures scramble, move application and metrics per puzzle. |
| `export-fixtures` | Writes deterministic fixtures (scramble, state hash, metrics, solution) for the JS + WASM engine cross-check. |

The `desktop` feature is enabled by default; build with `--no-default-features` for a headless server/CLI on Linux without webkit2gtk.

## 5. Web client

`web/` is a dependency-free ES-module application:

- `main.js` — auth gate (login / register / guest) with a live tesseract demo, app shell chrome, hash router, WebSocket wiring, command palette (`Ctrl+K`), notifications, theme application.
- `store.js` — shared `app` state, event emitter, catalog helpers, equipped item payloads.
- `api.js` — fetch wrapper with bearer token and `ApiError`; reconnecting WebSocket client.
- `wasm.js` — loads `assets/rubhysant_core.wasm` (raw C ABI) and exposes `initWasm()`, `setWasm()`, `wasm()`.
- `engine.js` — line-for-line mirror of the Rust engine (permutations, notation parsing, metrics, FNV-1a state hash) with WASM fast paths for `applyMove`, `applyToken`, `metrics`, `stateHash`, `isSolved` and `scramble`, plus token/permutation caches and automatic JS fallback.
- `settings.js` / `settings-ui.js` — persistent physics/visual/control/audio settings, colorblind palette, settings modal and shortcuts overlay.
- `renderer.js` — WebGL2 renderer: quads / billboards / surface modes, lens planes, orbit + zoom, multi-move animation with easing and inertia, drag-to-turn 3D faces, adaptive DPR, colorblind palette, skeleton edges, core cube.
- `pages/feedback.js` — Masukan board, my submissions, owner inbox, send/manage modals, voting, markdown copy and GitHub issue links.
- `ui.js` — DOM helpers (`h`, `icon`, `toast`, `openModal`, `confirmDialog`), formatters, procedural sigils, cosmos starfield.
- `audio.js` — procedural WebAudio soundscape (no audio files).
- `i18n.js` — Indonesian / English dictionary and `L(obj, field)` localization.
- `pages/*.js` — one module per route, each exporting `renderX(view, param, query)` and returning a cleanup function.

### Rendering pipeline

1. **Geometry** — for each sticker, compute its D-dimensional center and tangent directions; quads mode builds `(D−1)(D−2)/2 · 2^(D−3)` quads per sticker (6 for 4D, 24 for 5D, 80 for 6D); billboards mode stores centers + cubie skeleton edges.
2. **Lens rotation** — rotate coordinate pairs `(i, j)` by lens angles (e.g. `XW`, `YW`, `ZW` for 4D; plus `XV`, `YV` for 5D+). Dragging with right mouse / Shift adjusts lens planes; sliders expose them directly.
3. **Iterative perspective** — for `k = D−1 … 3`: `scale = f / max(dist − p[k], 0.25)`, multiply lower coordinates by `scale`.
4. **Camera** — orbit camera (yaw/pitch/distance) and 42° perspective matrix; animated moves rotate the affected layer's vertices around the move plane while interpolating sticker colors from the previous state. Multi-move sequences animate in order with configurable easing/inertia; drag-to-turn picks a 3D face and commits a turn on release.
5. **Shading** — face normal from projected quad, half-Lambert style shading, rounded-rectangle sticker mask in the fragment shader, soft point sprites for billboards, translucent skeleton lines. Settings control render scale/DPR, glow, trails, reduced motion and the colorblind-safe palette.

## 6. Persistence & operations

- Single file `data/universe.json`; debounced background saves with atomic temp-file + rename, plus a final flush on shutdown.
- Runs are capped at 6000 and rotate by value, not by age: practice laps (assisted, client-drawn or impossibly paced) and every row older than a player's newest 20 attempts go before any record run does, so the shared buffer never forgets a record - the boards, replays and Profile history all read it (`api::trim_runs`); chat at 120 messages; room chat at 60 per room; feedback at 2000 items; notifications at 40 per user; sessions pruned after 24 h once completed.
- Optional `RUBHYSANT_FEEDBACK_WEBHOOK` delivers new feedback to Discord/Slack/ntfy/generic endpoints; `RUBHYSANT_OWNER` pins the owner username.
- The server binds `127.0.0.1` by default. For LAN play, pass `--addr 0.0.0.0:8787` explicitly.
- No external database, cache, CDN or font network calls: fonts are bundled WOFF2, audio is synthesized, sigils and starfield are procedural.
