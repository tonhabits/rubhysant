# RUBHYSANT v0.4.28 — the daily streak you can read, and community boards that are an allowance

Patch release on top of v0.4.27. No schema or API breaking changes; user data in
the stable data directory is untouched (every new field is serde-default).

## Added

- **The daily streak is a number the player can see**: `User.daily` — written
  only by a clean, server-watched daily clear — was readable only as today's
  best, so the run of days a daily ritual is played for was invisible. A new
  `daily_streak()` helper (in the server root, beside `today_utc`) counts the
  consecutive UTC days ending today, or ending yesterday while today is still
  unplayed, and the longest run ever built. `GET /api/daily` and
  `GET /api/universe` now publish `streak: {current, best, today_done}`, and
  `GET /api/me` `prize_state` carries the same object so the Play page reads it
  from the place it already reads the prize rules. The Observatory daily card
  prints `Runtun N hari` (plus `Rekor runtun N hari` when the best run is
  longer), the Play daily board prints `Runtun harianmu: N hari`, and both are
  hidden at zero so a new player never opens on a nought. Four new bilingual
  keys (`obs.streak`, `obs.streakBest`, `play.streak`, `play.streakBest`).

## Fixed

- **A community board is a daily allowance on both sides**: publishing an event
  or an expedition was unlimited, and so was the prize for clearing someone
  else's board — `POST /api/events` and `POST /api/expeditions` had no cap and
  the "first clean clear of another explorer's board" paid in full every time,
  so two accounts could turn published boards into an endless faucet (a live
  probe paid 216 XP + 148 credits per event, forever) while filling the Arena's
  events list and the Studio board, which nothing prunes. `MAX_BOARDS_PER_DAY`
  (4, shared by events and expeditions) now bounds publishing with
  `409 err.board.daily_max`, and `MAX_COMMUNITY_PRIZES_PER_DAY` (6, shared by
  event challenges and expeditions) bounds the full community prize: past the
  allowance a clear is a practice lap that pays only the once-a-day consolation
  out of today's budget — no credits, no completion, no event clock, no record —
  and the challenge stays open so a later day can still pay it. The spent
  allowance is announced before the first move
  (`prize_hint: {status: "practice", reason: "community_allowance"}`), reported
  as `community_prizes_left` / `boards_left` in `prize_state` and
  `GET /api/rules`, and explained by `notif.why.communityQuota`.

- **The Studio says how many community boards are left today**: the publishing
  allowance was enforced only by the refusal. The Forge and Event Architect
  forms are long and a player learned `MAX_BOARDS_PER_DAY` only from the
  `409 err.board.daily_max` the publish button returned after the whole form was
  filled. Both forms now read `prize_state.boards_left` (and the published cap
  from `GET /api/rules`) before they are drawn and print
  `Sisa papan komunitas hari ini: N/4`, refreshing after each publish, and the
  publish button is disabled with `Jatah papan komunitas hari ini habis — coba
  lagi besok` once the day is spent. Signed-out visitors see nothing. Two new
  bilingual keys (`studio.boardQuota`, `studio.boardQuotaSpent`) and a
  `studio-lang` smoke check that reads the allowance on both forms.

- **The language smoke probes all settle boot before writing the language**:
  the `err-lang` guard from `e4fe8cd` is now a shared `settleBoot` helper used
  by `act-lang`, `chat-lang` and `title-lang` too, so a late `boot()`
  `setLang(getLang())` can no longer overwrite the language mid-navigation.
  Tooling only; no server or client behavior change.

## Verification

- `node --check` on `web/js/pages/studio.js`, `web/js/pages/observatory.js`,
  `web/js/pages/play.js`, `web/js/i18n.js`, `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1379 keys in `id` and `en`, 953 literal `t()`,
  every server notification, activity, rank and API error key resolves).
- CI run `52984556588` on `0674e06` succeeded (ubuntu, windows, macOS: core and
  server tests including `a_daily_streak_counts_the_days_the_daily_was_really_cleared`
  and `a_community_board_is_not_an_endless_prize_faucet`, CLI build, JS syntax,
  `check-i18n`, headless UI smoke); release workflow run `52984563673`
  succeeded and attached the Linux and Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `06ef03b693e847b07f45e5c849f5eb05d0473aefc3c23fb8bad9f06b3c7779f7`,
  windows
  `a439fcc7a58fda314caeb5f369d5bf4b93853d3ad40c2d5d5ba724249cbff4cc`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.28`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18961 --room-flow` against
  the downloaded official v0.4.28 binary on a fresh data dir reported
  `smoke-ui: 11 routes ok` (room-flow, room-duo, solo-witness, play-a11y and
  all language steps; `studio-lang forge 1441 chars · forge boards left 4 ·
  skin 1517 chars · event 1531 chars · event boards left 4`).
