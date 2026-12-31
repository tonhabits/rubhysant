# RUBHYSANT v0.4.27 — a departed racer keeps their result, and the err-lang probe settles boot

Patch release on top of v0.4.26. No breaking API changes; `RoomMember` gains a
defaulted `left` flag, so existing data directories load unchanged.

## Fixed

- **A racer who leaves cannot edit the podium**: `POST /api/rooms/{id}/leave`
  deleted the membership row, so a finish that was already on the round's board
  disappeared with it — from `Room.ranking`, from the live board, from the
  result card and from the series point — and, worse, a solver-assisted or
  impossibly paced finish could be erased by leaving and joining the same board
  again with a clean, empty row. A racer who already has a result for the
  current round now keeps that row, flagged `left: true`: it stays on the podium
  (behind every racer still in the room) and in every result card as a
  `keluar` / `left` tag, it takes no seat (the 8-seat limit, the ready count,
  `member_count` and the chat door ignore it) and it no longer holds the race
  open — `refresh_room` closes the round when the racers still in the room are
  done, so one player walking out can neither freeze nor end a race for
  everyone else. Joining again revives the same row with its finish, `assisted`
  and `paced` flags intact and a second completion of the round is refused with
  `409`; the next rematch drops the departed rows. The series point goes only to
  a racer still in the room.

- **The `err-lang` smoke probe can no longer read the previous document**: the
  probe wrote `rubhysant_lang` on the old page and navigated immediately, while
  the old page's `boot()` could still call `setLang(getLang())` after
  `GET /api/version` and write the previous language back to localStorage as the
  new page initialized. The probe now waits for the current page's boot to
  settle before writing the language and waits for the new URL plus its boot to
  settle before importing `api.js` and reading the 401. Tooling only; no server
  or client behavior change.

## Verification

- `node --check` on `web/js/pages/arena.js`, `web/js/pages/play.js`,
  `web/js/main.js`, `web/js/i18n.js`, `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1370 keys in `id` and `en`, 949 literal `t()`,
  every server notification, activity, rank and API error key resolves).
- CI run `52971722940` on `bb28e07` succeeded (ubuntu, windows, macOS: core and
  server tests including `a_finished_racer_who_leaves_keeps_their_result_on_the_board`,
  CLI build, JS syntax, `check-i18n`, headless UI smoke); release workflow run
  `52971729373` succeeded and attached the Linux and Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `c951d299bca827571ba154854fc782d6fd2eafb219a4197cd56d21f612d123e5`,
  windows
  `6fd9d6ce0a5dcbac21abce8668bd2abc356242df182742b16487d873524ae4db`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.27`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:18959 --room-flow` against
  the downloaded official v0.4.27 binary on a fresh data dir reported
  `smoke-ui: 11 routes ok` (room-flow, room-duo, solo-witness, play-a11y and
  all language steps, `err-lang` en/id both correct on the first pass).
