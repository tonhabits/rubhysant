# RUBHYSANT v0.4.12 — `manager doctor`, prize rules up front and per-move streaming

Patch release on top of v0.4.11, shipping the fixes that landed on main after
the v0.4.11 tag (`1558493`, `6e551d3`) plus `rubhysant manager doctor`. No
schema or API breaking changes; user data in the stable data directory is
untouched.

## Added

- **The prize rules are told before the run** (`6e551d3`): `GET /api/me` now
  publishes `prize_state` (`date`, `free_claimed_today`, `daily_claimed`,
  `consolations_left`, `room_races_left`, `min_ms_per_move`) from the same
  counters the completion code branches on, and the Play panel shows
  `Hadiah & keadilan` / `Prizes & fair play` before the first move (re-read
  after every run). The `play-a11y` smoke step requires the hint in both
  languages.
- **`rubhysant manager doctor`**: checks the manager home is writable (real
  probe), the chosen user data directory passes the same validation and write
  probe as the picker (absolute, not a file, not inside `versions/`, not the
  manager home), `data-dir.json` and `current.json` parse cleanly, the active
  version folder exists, installed versions are listed, and the bundled release
  manifest is readable. Each line is `OK`, `WARN` or `FAIL`; exit code 1 on any
  failure; `--json` prints `{ ok, checks: [{ name, level, detail }] }` for
  scripts.
- **Test hardening included** (`944b299`):
  `manager_data_dir_guards_reject_bad_paths_before_storing_anything` now
  captures the stored data-dir choice before bad-path requests and requires it
  unchanged, instead of assuming no `data-dir.json` exists (which failed on any
  machine that had already picked a data directory).

## Fixed

- **A quick honest run keeps its record** (`1558493`): the Play move stream
  used a 150 ms trailing debounce, so a fast player's moves arrived in one
  request and collapsed to a zero-length watched span (`paced: false`, no
  record, only the consolation). The stream now flushes on every move (chained
  in order) and `solo-witness` plays a quick 110 ms-per-move game requiring one
  accepted `/move` flush per move.

## Verification

- Freepi verification on the code tip: `cargo test -p rubhysant-server` 64
  passed (new `prize_state_publishes_what_todays_rules_still_allow`),
  `cargo test -p rubhysant-core` 23 passed, release build 0.4.11,
  `node scripts/check-i18n.mjs` (1338 id/en keys, 935 literal `t()`),
  `node scripts/smoke-ui.mjs --room-flow` 11 routes + room-flow + room-duo +
  solo-witness 11 moves · 11 accepted flushes + play-a11y with the new hint in
  Indonesian and English; live probe: fresh `prize_state`
  `{consolations_left 10, room_races_left 8, free_claimed_today [],
  daily_claimed false, min_ms_per_move 80}`, `consolations_left 9` after one
  practice lap.
- Unit test `manager::tests::doctor_reports_healthy_home_and_broken_state`:
  passed (`1 passed; 63 filtered out`); fresh home has no failures
  (active-version warn, data-dir ok); corrupt `current.json` +
  corrupt `data-dir.json` produce `fail` checks and `doctor_ok == false`.
- CLI `rubhysant 0.4.12 manager doctor` on a fresh home: `[OK] manager-home`,
  `[OK] data-dir-choice`, `[OK] data-dir`, `[WARN] active-version`,
  `[OK] versions`, `[OK] release-manifest: 14 versi di manifest bawaan`,
  exit 0; `--json` printed `{ checks: [...] }`; with a corrupt `current.json`
  the same run printed `[FAIL] active-version: ... rusak atau tanpa tag` and
  exited 1.
- CI and release workflow on `v0.4.12`: pending publication.

## Assets

- `rubhysant-v0.4.12-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.12-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.12
rubhysant manager use v0.4.12
```
