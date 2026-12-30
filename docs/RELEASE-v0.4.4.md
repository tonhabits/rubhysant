# RUBHYSANT v0.4.4 — A prize needs a watched pace

Patch release on top of v0.4.3, shipping the watched-prize fix (`adf799f`)
that was on `main` but not yet in any release archive. No schema or API
breaking changes; user data in the stable data directory is untouched.

## Root cause

`recorded` already required `witnessed`, but every reward tier still paid full
prizes on `paced` alone. `paced` falls back to the finish's
`elapsed_ms >= moves * 80 ms` claim when no move stream was witnessed, and a
claim can be satisfied by waiting: a script could open a board, wait out
`moves * 80 ms`, and post an offline solution with no move stream to collect
the free-board prize, daily prize, trial stars, event challenge/bonus and
expedition clear (1380 XP and 586 credits a day on the free boards alone).

## Fixed

- **Watched pace gates every counted reward tier.** `session_complete` now
  derives `watched = witnessed && paced` and requires it for trial clears,
  daily prize/best, event challenge + bonus, expedition clear and the
  free-board prize. An unstreamed or mismatched run pays only the bounded
  practice consolation (`counted: false`, a tenth of the XP, no credits) and
  leaves prize/trial/daily bests untouched. `trial_progress`,
  `daily_progress`, `event_progress`, `expedition_progress` and
  `free_progress` report `witnessed`; the result card shows
  `Langkah tidak terekam` / `Moves not witnessed`.
- **Tests play real move streams.** Reward tests now play a one-move board
  through `play_one_move_board`, and `an_unwatched_solve_cannot_take_the_prize`
  proves unstreamed free, daily and trial clears pay a tenth with
  `counted: false, witnessed: false`, no credits, and untouched bests, while
  the same boards streamed take the full prizes.
- Also included since v0.4.3: the bundled release manifest carries the v0.4.3
  hashes (`23d8d8e`).

## Verification

- `cargo test -p rubhysant-core`: 23 passed.
- `cargo test -p rubhysant-server`: 52 passed, including
  `an_unwatched_solve_cannot_take_the_prize`.
- `cargo build --release -p rubhysant-cli` clean.
- `node --input-type=module --check web/js/pages/play.js`;
  `node scripts/smoke-ui.mjs --room-flow`: 11 routes + room-flow + room-duo +
  solo-witness + play-a11y.
- GitHub release workflow run `52703705600` succeeded: Linux desktop smoke
  green before upload, Windows archive contents + `rubhysant.exe --version`
  green, attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.4-linux-x86_64.tar.gz` sha256
  `41c02f5fcd20d8de9a1e6dec295c2b5fcfe16c4ba4df98c48619a0d0a402b728`,
  `rubhysant-v0.4.4-windows-x86_64.zip` sha256
  `b33b657c013527303c0f0f4e9f8fa26f50da5527019b3f780d42c3b95b7165aa`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.4`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.

## Assets

- `rubhysant-v0.4.4-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.4-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.4
rubhysant manager use v0.4.4
```
