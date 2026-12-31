# RUBHYSANT v0.4.29 — the community prize allowance, said before the board is opened

Patch release on top of v0.4.28. Client-only change: no server, schema or API
difference, so existing data directories load unchanged.

## Changed

- **The allowance is on the card where a player picks a community board**: the
  full community prize (an event challenge or someone else's expedition) is a
  daily allowance of `MAX_COMMUNITY_PRIZES_PER_DAY` = 6, shared by both kinds of
  board, and `GET /api/me` publishes the rest as
  `prize_state.community_prizes_left`. Until now the only surface that read it
  was the Play panel's prize hint — after the board had already been chosen —
  so a spent allowance was learned from a practice lap. The Arena's events tab
  and the Commons expeditions card now show it before the board is opened: a
  cyan chip `Hadiah papan komunitas tersisa hari ini: N` while prizes remain,
  and the amber `Jatah hadiah papan komunitas hari ini habis — putaran ini
  latihan.` (the existing `play.prize.community` key) once the day is spent.
  Both reads go with a fresh `GET /api/me` in the same request as the
  events/expeditions list, so a lap played a moment earlier cannot leave the
  page advertising prizes the server will no longer pay. One new bilingual key
  (`arena.ev.prizeLeft`), one shared `communityPrizeChip()` helper in
  `web/js/ui.js`.

## Verification

- `node --check` on `web/js/ui.js`, `web/js/pages/arena.js`,
  `web/js/pages/commons.js`, `web/js/i18n.js`, `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1380 keys in `id` and `en`, 955 literal `t()`
  keys resolve).
- CI run `52993188383` on `de91dec` succeeded after a rerun: ubuntu and windows
  passed first, macOS was cancelled by the runner queue and the rerun passed
  (core and server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke
  with `arena-lang ... allowance 6`). Release workflow run `52993195646`
  succeeded and attached the Linux and Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `78968a0f9454b8392fb75a7597f4720721dfe3875c1e15feda60cd76e6a2350b`,
  windows
  `6e0114b657d9650b36743fcfcd72397c996b761b5d20a15c36c6074de2e08a10`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.29`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18962 --room-flow` against
  the downloaded official v0.4.29 binary on a fresh data dir reported
  `smoke-ui: 11 routes ok` (room-flow, room-duo, solo-witness, play-a11y and
  all language steps; `arena-lang boards 1693 chars · events 1959 chars ·
  allowance 6 · rooms 1188 chars`, `commons-lang commons 6642 chars · modal 42
  chars`, `studio-lang ... forge boards left 4 ... event boards left 4`).
