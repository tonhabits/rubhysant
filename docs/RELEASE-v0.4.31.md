# RUBHYSANT v0.4.31 — the rules card lists the whole rule set, the race allowance is on the rooms tab, and the Play result is spoken

Patch release on top of v0.4.29, rolling up the v0.4.30 changes (race prize
allowance on the Arena rooms tab; value-based run-buffer rotation) and the
v0.4.31 rules-card change (community allowances), plus insight #7 (Play timer
role and spoken result). No schema break; existing data directories load
unchanged.

## Added

- **The Play timer is findable and the result is spoken**: the HUD timer now
  carries `role="timer"` with a bilingual `aria-label`, and after the server
  answers `POST /api/sessions/{id}/complete` the page announces a result
  summary through the existing polite live region (`play.say.result`: `Hasil:
  {time}, {moves} langkah, +{xp} XP, +{credits} Kredit Prisma.` / `Result:
  {time}, {moves} moves, +{xp} XP, +{credits} Prism Credits.`), so a
  screen-reader player hears the outcome and rewards without hunting for the
  result modal. `play-a11y` smoke requires the labelled timer and the result
  announcement. Insight cycle #7 in `docs/INSIGHTS.md`.

## Changed

- **The in-app rules card lists the two community allowances**:
  `GET /api/rules` has published `max_boards_per_day` (`MAX_BOARDS_PER_DAY` = 4
  community boards published per UTC day, shared between events and
  expeditions) and `max_community_prizes_per_day`
  (`MAX_COMMUNITY_PRIZES_PER_DAY` = 6 full community board prizes per UTC day)
  next to the rest of the fairness constants, and the Observatory's
  *Aturan & Keadilan* / *Rules & Fair Play* card — the one card in the product
  that claims to be the whole rule set — rendered ten rules and mentioned
  neither of them. Both were named where they are *spent* (the Studio Forge and
  Event Architect forms, the Arena events head, the Commons expeditions card)
  but not where they are *read*. The card now carries two more lines
  (`obs.rules.community`, `obs.rules.boards`), fed from the same `/api/rules`
  payload the other ten read, so they cannot drift from the constants the
  server enforces; the `observatory-lang` smoke step requires the publishing
  line in English.

- **The race prize allowance is named where a room is created or joined**: a
  clean, paced race finish pays the full race prize at most
  `MAX_ROOM_PRIZES_PER_DAY` = 8 times per UTC day; the rest are practice laps.
  `GET /api/me` has published the rest as `prize_state.room_races_left` since
  v0.4.0, but the only reader in the client was the Play panel's fallback hint
  — reached *after* a room was entered — so a spent allowance was learned from
  the result card. The Arena's rooms tab now shows it next to the create-room
  form: a cyan `Hadiah balapan tersisa hari ini: N` while prizes remain, the
  amber `play.prize.room` chip once the day is spent, hidden when signed out,
  refreshed from a fresh `GET /api/me` in the same request as the room list.
  One new bilingual key (`arena.room.prizeLeft`), one shared `roomPrizeChip()`
  helper in `web/js/ui.js` beside `communityPrizeChip()`; `arena-lang` smoke
  requires the chip in English.

## Fixed

- **The shared run buffer rotates by value, not by age**: `st.runs` (capped at
  6000) dropped its oldest rows on overflow — and the oldest rows are the
  records. `stats.best` keeps only a time per puzzle, so the run row is the
  artifact the all-time leaderboard, the event board, a replay URL and the
  Profile history read; after 6000 completions the fastest run on a puzzle was
  deleted by somebody else's practice lap and its replay answered `404`.
  `api::trim_runs` evicts practice laps first, then record runs, keeping a
  player's newest 20 attempts last of all, and the buffer never exceeds
  `MAX_RUNS`.

## Verification

- `node --check` on `web/js/pages/observatory.js`, `web/js/pages/arena.js`,
  `web/js/ui.js`, `web/js/i18n.js`, `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1384 keys in `id` and `en`, 960 literal `t()`
  keys resolve).
- CI and the release workflow on `v0.4.31` (pending proof commit); CI runs
  `cargo test -p rubhysant-core`, `cargo test -p rubhysant-server` (including
  `the_run_buffer_rotates_practice_laps_before_any_record`), the CLI build, JS
  syntax, `check-i18n` and the headless UI smoke (`arena-lang` reads the race
  allowance, `commons-lang` the community allowance, `observatory-lang` the
  community rules, `play-a11y` the labelled timer and result summary).
