# RUBHYSANT v0.4.13 — replay every attempt, prize rules before the first move, live move-stream pace

Patch release on top of v0.4.12, shipping the features that landed on main after
the v0.4.12 tag (`49dea0f`, `cd6ee3f`, `0c02577`) plus a replay button on every
attempt in the Profile history. No schema or API breaking changes; user data in
the stable data directory is untouched.

## Added

- **Every attempt on record can be watched again**: the Profile's
  **Riwayat** / **History** card showed what each attempt was worth, but there
  was no way to open it — the replay route (`GET /api/runs/{id}/replay`,
  `#/play/{puzzle_id}?replay={run_id}`) existed and the Replay Theatre offered
  only the universe's best runs. Each History row now carries a **Replay**
  button (reusing `play.replay`, aria-label naming the puzzle) that opens the
  Play page in replay mode for that run id; the `profile-lang` smoke step
  requires the button in English and records its count.
- **Every attempt stays on record, not just the records** (`0c02577`):
  `GET /api/me/runs` returns the caller's own last attempts, newest first, with
  the `assisted` / `recorded` / `paced` marks, a derived `practice` flag, a
  `total` and a `counted` tally (`limit` 1–50, token-only, never another
  player's); the Profile gains the History card with the last eight attempts,
  reason chips and nine new bilingual keys (1358 each). Insight cycle #5 is
  recorded in `docs/INSIGHTS.md`.
- **The board says what it pays before the first move** (`49dea0f`):
  `POST /api/sessions` answers with `prize_hint`
  (`{"status": "open"|"practice", "reason"}`) built by
  `session_prize_hint` from the same fields the completion branches on
  (`own_event`, `event_cleared`, `own_expedition`, `expedition_cleared`,
  `custom_board`, `free_claimed`, `daily_claimed`, `trial_cleared`,
  `room_allowance`), and the Play panel prints the matching line under
  `Hadiah & keadilan` / `Prizes & fair play` (five new bilingual keys, 1343
  each), re-reading the rules from `GET /api/me` after a run.
- **The fairness card names every mode that pays** (`cd6ee3f`): the
  Observatory's `Aturan & Keadilan` / `Rules & Fair Play` card now also
  carries the daily board, a trial, an event challenge and an expedition (four
  new bilingual keys, 1347 each); the `observatory-lang` smoke step requires
  `expedition pays in full` in English.

## Changed

- `docs/LOOP-STATUS.md` was five releases stale; it now records v0.4.12 as the
  current snapshot with the fair-play rule set, Manager commands, verification
  gates and open candidates (`cd6ee3f`).

## Verification

- Freepi verification on the code tips: `cargo test -p rubhysant-server` 67
  passed (new `my_run_history_shows_my_own_attempts_and_what_each_was_worth`
  and `session_prize_hint_names_the_rule_before_the_first_move`),
  `cargo test -p rubhysant-core` 23 passed, `node scripts/check-i18n.mjs`
  (1358 keys in `id` and `en`, 943 literal `t()`), `node scripts/smoke-ui.mjs
  --room-flow` (11 routes + room-flow + room-duo + solo-witness + play-a11y +
  every language step; `profile-lang` reads the History card, `observatory-lang`
  reads the expedition rule), and live release probes on fresh data dirs.
- Downloaded official Linux v0.4.13 binary: `rubhysant 0.4.13`.
- CI run `52900284720` on `87e8f54` succeeded; release workflow run
  `52900292860` succeeded (Linux desktop smoke before upload, Windows archive
  contents + `rubhysant.exe --version`, attach job uploaded archives,
  per-archive `.sha256` and `SHA256SUMS-packages`).
- Published assets verified from the downloaded release (2026-12-31):
  `rubhysant-v0.4.13-linux-x86_64.tar.gz` sha256
  `902c18f1a5a3ca200fc269d0839bfec7ea7a411f95526d1df98532973b66306a`,
  `rubhysant-v0.4.13-windows-x86_64.zip` sha256
  `53d0ec5cf592d773f3ebed538a5816f788d7535c4e04a21be6dba8a62c5af228`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh` on the downloaded assets: `archive files ok: 37 web
  files`, `rubhysant 0.4.13`, `windows archive files ok`, `noargs: window
  present on :99`, `noargs: alive >= 8s, server ... ok`, `desktop: window
  present on :99`, `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18913 --room-flow` against
  the downloaded official v0.4.13 Linux binary serving a fresh data dir: 11
  routes + room-flow + room-duo + `solo-witness 11 moves · 11 accepted
  flushes` + `play-a11y` + every language step, with
  `profile-lang page 2537 chars · replay buttons 2 · rank "Pengembara Baru ·
  Wanderer"`, `observatory-lang observatory 2883 chars`,
  `smoke-ui: 11 routes ok`.
- `node scripts/check-i18n.mjs`: 1358 keys in `id` and `en`, 944 literal `t()`
  keys resolve. Local release build attempt in an isolated target dir hit disk
  cleanup deleting dep-info mid-build; verification used CI plus the downloaded
  official archive as above.
