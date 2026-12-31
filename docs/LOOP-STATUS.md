# RUBHYSANT loop status

Self-check snapshot: 2026-12-31 01:40 UTC (06:40 WIB, 1 Jan), by rubhysant(1) (HOME-7).
Previous snapshot: 2026-12-30 00:10 UTC — five releases and ~40 cycles behind
(see the "Superseded" note at the bottom for what it claimed).

## Release

- **v0.4.12** is the current release: https://github.com/tonhabits/rubhysant/releases/tag/v0.4.12
  (tag v0.4.12 → 390b7cf). 7 assets: Linux `.tar.gz` + Windows `.zip` archives,
  standalone binary, pinned WASM core, web bundle, SHA256SUMS,
  SHA256SUMS-packages. Workflow run 52871956054 green; archives verified with
  `sha256sum -c` and `scripts/smoke-desktop.sh`; downloaded binary `doctor`
  reported `[OK] release-manifest: 14 versi`, `[WARN] active-version` on a
  fresh home.
- **v0.4.12 archive sha256** (matches `SHA256SUMS-packages`, each per-archive
  `.sha256` and `web/releases.json`): linux
  `a08807185a96e251897094669bd7fcd3828e153974922cc42721d1f9978c888d`,
  windows `1ef205b1c8e0ca39ebb567703ed6e5854b2e565a3381e43b64cadf125893d0a2`.
- v0.4.12 collects: `rubhysant manager doctor` (home/data-dir/current.json/
  manifest health, `--json`, exit 1 on failure), the data-dir guard test
  hardening (944b299), plus the unreleased fairness work shipped since v0.4.11:
  `prize_state` on `GET /api/me` (`Hadiah & keadilan` panel), the per-move
  move-stream flush (`1558493`, so a quick honest run keeps its record) and
  `prize_hint` on `POST /api/sessions` (49dea0f).
- Earlier tags in `web/releases.json` (14 versions listed): v0.4.11 (data-dir
  picker, weekly `weekly_last` board, poll-write fix), v0.4.10 (LiveOps
  schedule transition), v0.4.9, v0.4.8 (LiveOps schedule card), v0.4.7 (rank
  titles / API errors / Archivists chat i18n), v0.4.6 (the 13-commit i18n
  sweep), v0.4.5, v0.4.4, v0.4.3, v0.4.1, v0.4.0, v0.3.0, v0.2.1, v0.2.0,
  v0.1.0. Every tag is audited against its live `SHA256SUMS-packages` in
  `docs/RELEASE-AUDIT.md`.
- Release notes per version live in `docs/RELEASE-v0.4.x.md`; `CHANGELOG.md`
  carries the same text under each `[x.y.z]` heading.

## Fair play (what the server enforces, and where a player reads it)

- The record rule: a run is a record only when it is **clean** (no solver),
  on a **server-drawn** board, **catalogue length**, and **watched** (its moves
  streamed land by land, gaps averaging at least `MIN_MS_PER_MOVE` = 80 ms).
  `GET /api/rules` publishes `record_requires` and the constants.
- The prize rule: only a clean, watched run pays a counted tier. Unwatched,
  assisted, client-drawn (`custom_board`) and own-board runs pay a bounded
  daily consolation (a tenth of the XP, no credits, `MAX_CONSOLATIONS_PER_DAY`
  = 10, then 0). Full prizes: a free board once per puzzle per UTC day, the
  daily board's first clean clear, a trial's first clear, an event challenge
  once (+ the bonus when all are done), another explorer's expedition first
  clear, and `MAX_ROOM_PRIZES_PER_DAY` = 8 races a day.
- Where a player reads it: `prize_state` in `GET /api/me` (the Play panel's
  `Hadiah & keadilan` block), `prize_hint` in `POST /api/sessions` (this
  board's own rule before the first move: `custom_board`, `free_claimed`,
  `daily_claimed`, `trial_cleared`, `own_event`, `event_cleared`,
  `own_expedition`, `expedition_cleared`, `room_allowance`), the result-card
  chips, and the Observatory's **Aturan & Keadilan** card, which now names all
  six paying modes next to `GET /api/rules`.
- Race integrity: the board is drawn at the start gun, a finish needs a proof
  replayed against the room scramble, the solver mark lives on the round
  (`Room.round_solver`), and `RoomView.ranking` puts clean, paced finishes
  first.

## Manager / launcher

- In-app page `#/manager`: version picker (manifest + GitHub API), sha256,
  **Pasang** / **Pasang ulang** / **Jadikan aktif**, a **Lokasi & Data** card
  (manager home, versions folder, user data dir, active folder, launch
  command), live WebGL preview, route gallery, embedded docs reader.
- CLI: `rubhysant manager status|versions|install <tag>|use <tag>|data-dir|doctor`.
  `doctor` checks the manager home (write probe), the chosen data directory,
  `data-dir.json` / `current.json` parsing, the active version folder, the
  installed versions and the bundled release manifest; `OK`/`WARN`/`FAIL`,
  exit 1 on failure, `--json` for scripts.
- Server: `GET /api/manager`, `POST /api/manager/install`,
  `POST /api/manager/use` (owner-only, safe-tag validation before any network
  access), `POST /api/manager/data-dir` (absolute path, write-probed, refuses
  the manager home itself). Data lives in
  `~/.local/share/rubhysant/data` (or `RUBHYSANT_DATA_DIR`); versions and
  `current.json` sit beside it in the manager home.

## Verification gates in use

- `cargo test -p rubhysant-server` — 66 passed after the `prize_hint` cycle.
- `cargo test -p rubhysant-core` — 23 passed.
- `cargo build --release -p rubhysant-cli` — 0.4.12.
- `node scripts/check-i18n.mjs` — 1347 keys in `id` and `en`, 939 literal
  `t()` keys, 31 server notification keys, 5 activity keys, 6 rank keys, 5
  archived chat keys, 12 Archivist title keys, 106 API error keys.
- `node scripts/smoke-ui.mjs --room-flow` — 11 routes + room-flow + room-duo
  + solo-witness (one accepted `/move` flush per move) + play-a11y + every
  language step (`shell-lang`, `notif-lang`, `act-lang`, `err-lang`,
  `chat-lang`, `arena-lang`, `manager-lang`, `studio-lang`, `bazaar-lang`,
  `profile-lang`, `ladder-lang`, `observatory-lang`, `commons-lang`).

## Loop stack

- Thread `rubhysant(1)` (HOME-7) on **Particle-1**; the instabox routine
  `scripts/loop-wake-capy.sh` wakes the thread on its interval and a summary
  email goes to the owner through `~/.capy/bin/owner-mail.py`.
- Each cycle picks one small improvement or real verification, critiques the
  previous cycle with evidence, verifies, commits and pushes to `main`,
  appends a row to `docs/LOOP-LOG.md`, a note to `docs/LOOP.md` and a
  `CHANGELOG.md` entry.
- Owner inbox (in-app Masukan): 0 open items — every recent cycle has chosen
  its item from the code, the docs and `docs/INSIGHTS.md` instead.

## Repository

- Branch `main`; HEAD after the rules-card cycle is the commit listed in
  `docs/LOOP-LOG.md`'s last row. Since v0.4.12 the tree holds the Observatory
  rules card completion (daily/trial/event/expedition lines, 4 new bilingual
  keys) and this status refresh.
- Docs: `CHANGELOG.md`, `docs/API.md`, `docs/PLAYING.md`, `docs/MANAGER.md`,
  `docs/INSIGHTS.md`, `docs/LOOP.md`, `docs/LOOP-LOG.md`,
  `docs/RELEASE-v0.4.x.md`, `docs/RELEASE-AUDIT.md`.
- CI: `.github/workflows/` — CI on push (cargo test + check-i18n + smoke-ui)
  and a release workflow on tag; the repo is SHA-256 object format, so CI
  initialises the checkout with `git init --object-format=sha256`.

## Next

- Per-move submission is the remaining answer to client-side solving: a script
  that streams one token every 81 ms is paced by the letter of the rule, and
  only server-side puzzle-state validation per move would refuse it.
- An insight cycle from `docs/INSIGHTS.md` (last recorded cycle was #4).
- Keep the loop fed with real consumer feedback; the owner inbox is at 0 open
  items again.

## Superseded (kept for the record)

The 2026-12-30 snapshot called v0.4.0 the latest release, listed "in-app
install button", "data-dir picker", "cap the count of practice consolations"
and "server-verified pacing for solo runs" as open candidates — all of them
shipped between v0.4.1 and v0.4.11 — and its repository section named 864ffe9
as the newest commit. `docs/LOOP.md` holds the cycle-by-cycle notes; that file
is the history, this one is the present.
