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
- CI and the release workflow on `v0.4.29` (pending proof commit); CI runs
  `cargo test -p rubhysant-core`, `cargo test -p rubhysant-server`, the CLI
  build, JS syntax, `check-i18n` and the headless UI smoke (`arena-lang` reads
  `allowance 6`, `commons-lang` requires the English chip text).
