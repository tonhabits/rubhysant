# RUBHYSANT v0.4.30 — the race prize allowance, said before the room is opened, and a run buffer that keeps its records

Patch release on top of v0.4.29. One client change and one server change; no
schema break, so existing data directories load unchanged.

## Changed

- **The race prize allowance is named where a room is created or joined**: a
  clean, paced race finish pays the full race prize at most
  `MAX_ROOM_PRIZES_PER_DAY` = 8 times per UTC day, and the rest are practice
  laps. `GET /api/me` has published the rest as `prize_state.room_races_left`
  since v0.4.0, but the only reader in the whole client was the Play panel's
  fallback hint — reached *after* a room was already entered — so a host whose
  day of race prizes was spent set up a room, raced it out and learned from the
  result card that it paid a consolation. The Arena's rooms tab now carries the
  allowance next to the create-room form: a cyan chip `Hadiah balapan tersisa
  hari ini: N` while prizes remain and the amber `Jatah hadiah balapan hari ini
  habis — balapan ini latihan.` (the existing `play.prize.room` key) once the
  day is spent, hidden when signed out. The rooms read joins a fresh
  `GET /api/me` in the same request as the room list, so a race finished a
  moment ago cannot leave the tab advertising prizes the server will no longer
  pay. One new bilingual key (`arena.room.prizeLeft`), one shared
  `roomPrizeChip()` helper in `web/js/ui.js` beside `communityPrizeChip()`;
  `arena-lang` smoke now requires the chip in English on the rooms tab.

## Fixed

- **The shared run buffer rotates by value, not by age**: `st.runs` (capped at
  6000) used to drop its oldest rows on overflow — and the oldest rows are the
  records. `stats.best` keeps only a time per puzzle, so the run row is the
  artifact that the all-time leaderboard, the event board, a replay URL and the
  Profile history all read; after 6000 completions the fastest run on a puzzle
  was deleted by somebody else's practice lap and its replay answered `404`.
  `api::trim_runs` now evicts practice laps first (outside the player's own
  history, then inside it), then record runs outside it, and a player's newest
  20 attempts last of all; within a tier the oldest goes first and the buffer
  still never exceeds `MAX_RUNS`.

## Verification

- `cargo test -p rubhysant-server` **77 passed** (new
  `the_run_buffer_rotates_practice_laps_before_any_record`), `cargo test -p
  rubhysant-core` **23 passed**, `cargo build --release -p rubhysant-cli`
  0.4.30.
- `node --check` on `web/js/ui.js`, `web/js/pages/arena.js`, `web/js/i18n.js`,
  `scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs` (1381 keys in `id` and
  `en`, 957 literal `t()` keys resolve).
- `node scripts/smoke-ui.mjs` (spawns the release binary): 11 routes +
  room-flow + room-duo + solo-witness + play-a11y + every language step, with
  `arena-lang ... rooms 1214 chars · races 8`.
- Live release-server probe on a fresh data directory, headless Chromium: with
  `room_races_left: 8` the Arena rooms tab rendered
  `8 | chip cyan | Hadiah balapan tersisa hari ini: 8`; after the day's eight
  race prizes were marked spent in the state and the server restarted,
  `GET /api/me` reported `room_races_left: 0` and the same tab rendered
  `0 | chip amber | Jatah hadiah balapan hari ini habis — balapan ini latihan.`
