# RUBHYSANT v0.4.8 — Official weekly board, role-title i18n and a LiveOps schedule

Patch release on top of v0.4.7, shipping the fixes and features that landed on
`main` after the v0.4.7 tag (`7a02acf`, `3e4a9cc`) plus insight cycle #3's
LiveOps schedule card on Play. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Added

- **An official weekly board (LiveOps cadence)** (`3e4a9cc`):
  `seed::ensure_weekly_event` draws one official event per UTC week (Monday
  00:00 UTC, seven-day window) from the catalogue rotation (`cube-3`,
  `hyper-24`, `mosaic-4`, `torus-3`, `hyper-25`), with a server-drawn scramble,
  bilingual `title`/`title_en`, three Archivists on the board and only the last
  four weekly boards kept. It runs on boot and on the first `GET /api/events`
  of the week; weekly clears use the same event branch and record rule.
  `GET /api/rules` publishes `weekly_event_reset_day` and
  `weekly_event_reset_utc_hour`.
- **A LiveOps schedule on the Play page (insight cycle #3)**: the Play left
  panel shows a **Jadwal LiveOps** / **LiveOps schedule** card from the server's
  clock — next UTC daily reset countdown (`GET /api/rules`
  `daily_reset_utc_hour` + `server_time`), the running event's end countdown or
  the next event's start countdown (`GET /api/events`), and the season's days
  left, with a link to the Arena. Countdowns tick every second and the interval
  is cleared on dispose; five new bilingual keys bring both dictionaries to
  1311 keys.

## Fixed

- **The Archivists' role titles follow the language toggle** (`7a02acf`):
  `User.title_key` carries a `bot.title.*` key beside the stored title, every
  user shape (leaderboards, XP board, online list, crew members, WebSocket
  presence/hello, transmission/expedition `author_title`) sends it, and
  `titleText()` renders it in the current language with the stored title as
  fallback; `migrate_state` backfills keys into older `universe.json` files.
- **The Arena's Archivist tag and the Observatory's event rows follow the
  language toggle** (`3e4a9cc`): the hard-coded `arsiparis` tag goes through
  `t('arena.room.archivist')` and event rows use `L(ev, 'title')`.

## Verification

- `node scripts/check-i18n.mjs`: 1311 keys in id and 1311 in en, 921 literal
  `t()` keys resolve, plus 31 notification, 5 activity, 6 rank, 5 archived chat,
  12 Archivist title and 99 API error keys.
- `node --check web/js/pages/play.js web/js/i18n.js scripts/smoke-ui.mjs`.
- `node scripts/smoke-ui.mjs --room-flow` with a binary built from main and
  `RUBHYSANT_WEB_DIR=web`: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y (now asserting `Reset harian` in Indonesian and `Daily reset` in
  English on the LiveOps schedule card) + all language steps including
  `title-lang`.
- CI run `52814824395` on `bda3ea7` succeeded (Ubuntu tests + UI smoke,
  Windows tests); CI runs `52810080794` (`3e4a9cc`) and `52808362705` (`7a02acf`)
  also succeeded.
- GitHub release workflow run `52814829486` succeeded: Linux desktop smoke green
  before upload, Windows archive contents + `rubhysant.exe --version` green,
  attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.8-linux-x86_64.tar.gz` sha256
  `14c8d789461bf0a69deaa6736cb8228827877b8a12609e9ba1a2c7f95299e7e9`,
  `rubhysant-v0.4.8-windows-x86_64.zip` sha256
  `bd3e0136eda0fa4f7808cb377f07dc8d7d6dc808384567f43236701dc9d8cade`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.8`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --room-flow` against the downloaded official
  v0.4.8 Linux binary: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y (with the LiveOps schedule `Reset harian` / `Daily reset` checks)
  + all language steps including `title-lang`, `smoke-ui: 11 routes ok`.

## Assets

- `rubhysant-v0.4.8-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.8-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.8
rubhysant manager use v0.4.8
```
