# RUBHYSANT v0.4.11 — Data-directory picker, last week's board and a poll-write fix

Patch release on top of v0.4.10, shipping the Manager data-directory picker,
the Observatory weekly history line and the poll-write fix that landed on main
(`f0bc3a2`, `0a04ae7`). No schema or API breaking changes; user data in the
stable data directory is untouched.

## Added

- **Manager can move the user data directory**: `POST /api/manager/data-dir`
  (owner-only) validates a path — absolute, no `..`, not a file, never inside
  `<home>/versions/`, never the manager home itself, created if missing and
  proved writable with a probe — and stores it in `<home>/data-dir.json`, which
  `serve` and `desktop` read on the next launch. `rubhysant manager data-dir
  [<path>]` does the same from the CLI, the Manager page gained a **User data
  directory** block, and `GET /api/manager` reports `data_dir_custom` and
  `running_data_dir` so the page says honestly that the running server keeps
  writing to the folder it opened until restarted. Nothing is moved or deleted.
- **Last week's official board stays on screen**: `GET /api/universe` marks
  active events with their `kind`/`official`/`title_en`/`starts_at` and
  publishes `weekly_last` — the most recent closed weekly board with its
  champion. The Observatory prints `Minggu lalu: <board> — juara <name>` /
  `Last week: <board> — won by <name>`, and the Arena event card labels the
  weekly board with a real `papan mingguan` / `weekly board` chip instead of
  filing it under community events.

## Fixed

- **Polling the boards no longer rewrites `universe.json`**: the weekly
  rollover ran on every `GET /api/universe`/`GET /api/events` through the write
  lock, marking state dirty so every open client's poll rewrote the whole state
  file every 600 ms. `ensure_weekly_board` now reads first and writes only when
  the UTC week really has no board; `AppState::is_dirty()` and
  `polling_the_boards_does_not_rewrite_the_state_file` guard the regression.
- **Manager-home guard**: `validate_data_dir` refuses `<home>` itself with
  `err.manager.data_dir_manager_home` before creating or storing anything.

## Verification

- `cargo test -p rubhysant-server`: 63 passed; `cargo test -p rubhysant-core`:
  23 passed; release build clean.
- `node scripts/check-i18n.mjs`: 1331 keys in id and 1331 in en, every literal
  `t()` and server key resolves.
- `node scripts/smoke-ui.mjs --room-flow`: 11 routes + room-flow + room-duo +
  solo-witness + play-a11y + every language step, `smoke-ui: 11 routes ok`.
- Live probe on a fresh data dir: weekly board listed with `kind: weekly`,
  manager-home path rejected with `400 err.manager.data_dir_manager_home`,
  relative path rejected with `400 err.manager.data_dir_absolute`, and ten polls
  of `/api/universe` + `/api/events` left `universe.json` mtime untouched.
- CI run `52855354752` on code tip `d39ba9f` and CI run `52856210440` on the
  release commit `175a45e` succeeded.
- GitHub release workflow run `52856216932` succeeded: Linux desktop smoke green
  before upload, Windows archive contents + `rubhysant.exe --version` green,
  attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.11-linux-x86_64.tar.gz` sha256
  `70017dd71dd780886742dd1b73e9bcac8c255d68cb9b9d726371db7818357a70`,
  `rubhysant-v0.4.11-windows-x86_64.zip` sha256
  `7b003429dfadf8b112fcc8586f8f42e0f0f17d39cc00eb97f04bd5004ba60a9b`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 37 web files`, `rubhysant 0.4.11`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --room-flow` against the downloaded official
  v0.4.11 Linux binary: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y + every language step including `title-lang`, `smoke-ui: 11 routes ok`.

## Assets

- `rubhysant-v0.4.11-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.11-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.11
rubhysant manager use v0.4.11
```
