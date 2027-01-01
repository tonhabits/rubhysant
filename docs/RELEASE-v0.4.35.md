# RUBHYSANT v0.4.35 — scramble sequence display + copy, per-plane lens reset, 4D–10D view roll, race finish payout and podium

Patch release on top of v0.4.34. Main-product Play Lab simulation controls,
room race fairness and a smoke harness fix; no schema or API breaking change,
so existing data directories load unchanged.

## Added

- **The Play Lab shows the current scramble sequence (main product)**: the
  left panel now shows the session's scramble tokens in a monospace block under
  **Urutan scramble** / **Scramble sequence** (`data-scramble="sequence"`),
  with a **Salin scramble** / **Copy scramble** button that copies the
  space-separated tokens and confirms through a toast. The block updates after
  Play Again and stays hidden when a session has no scramble. New keys
  `play.scrambleSequence`, `play.copyScramble`, `play.scrambleCopied`.
  `docs/PLAYING.md` lists the block and button, and `play-a11y` smoke requires
  the shown tokens to equal the session scramble, the copy button to carry its
  accessible name, and the sequence to update after Play Again.
- **Each lens plane has its own reset button (main product)**: every
  `.lens-row` carries a `↺` button named for its plane (`Reset lensa XW` /
  `Reset lens XW`, new key `play.lensResetPlane`) that zeroes only that plane,
  updates its output and `aria-valuetext`, marks the plane active, and leaves
  the other planes untouched while the global **Reset lensa** remains.
  `docs/PLAYING.md` lists the row button, and `play-a11y` smoke sets two
  planes, clicks the first row's reset button, and requires the first at `0°`
  while the second keeps its value.
- **A 4D–10D board can be rolled like a 3D one (main product)**: the Play
  Lab's **Putar Pandangan** / **Turn View** button group and the `X` / `Y` /
  `Z` view keys are open on every hypercube; `shortcuts.nav.4` reads `Putar
  pandangan papan` / `Turn the board view`; `NdimRenderer` publishes
  `data-pitch` / `data-yaw` / `data-roll` on the canvas, and `play-a11y` smoke
  requires the `hyper-24` view group to offer six view turns, the **Z** button
  to roll the board to `0.35` and the `Z` key to take it to `0.70`.
- **A proven race finish is paid like a race**: `POST /api/rooms/{id}/finish`
  now shares the race payout with the `room` session completion through
  `pay_race` / `pay_level_up`, taking the day's full prize inside the
  `MAX_ROOM_PRIZES_PER_DAY` allowance and a once-a-day practice consolation
  otherwise, and answers with `podium { rank, total, time_ms, moves, paced,
  witnessed, assisted }`, `room_progress` and `rewards`. No `Run` is stored by
  that path, so a personal record still needs a `room` session completion.

## Fixed

- **The slower-run smoke solve is paced from the first run's stored time**: the
  `play-a11y` smoke's second solve adds a bounded pause after its first move
  sized from the first run's stored `run.time_ms` (`first + 1.2 s` minus the
  base per-move sleep, capped at 8 s), so it always outlasts the record it is
  meant to miss even when the first run is slow under load.

## Verification

- `node --check` on the changed client modules and `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1425 keys in `id` and `en`, 994 literal `t()`
  keys resolve).
- Each client increment passed full `smoke-ui --room-flow` against the official
  v0.4.34 binary serving this worktree's web on a fresh data dir:
  `smoke-ui: 11 routes ok`, `EXIT=0` (per-plane reset `Reset lensa XW → 0,
  other kept`; scramble sequence `11 tokens + copy`; `4D view roll
  0.350→0.700`; paced missed record).
- The full main `smoke-ui --room-flow` and the archive smoke run on the
  downloaded v0.4.35 artifacts in the proof turn. CI and release workflow on
  tag `v0.4.35` were pending at bump time.
- CI run `53105281983` on `a5e97a4` succeeded (ubuntu, windows, macOS: core and
  server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke); release
  workflow run `53105286715` succeeded and attached the Linux and Windows
  archives, their per-archive `.sha256` files and `SHA256SUMS-packages`.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `4ed12939b36c26d4cec88ee941f88b77f6941aab84932322bf1fdfd3f1d9abc1`, windows
  `16186065126867d026804f6bda22d0d35778a7da27994a38eef0b6389550d3bd`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.35`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8997 --room-flow` (script
  from tag `v0.4.35`) against the downloaded official v0.4.35 binary on a fresh
  data dir reported `smoke-ui: 11 routes ok` (`EXIT=0`): `play-a11y` scramble
  sequence `11 tokens + copy` · board place `Peringkat #1 dari 4` · missed
  record `"Rekor tetap 2.20s — terpaut 2.31s."` · per-plane reset `Reset lensa
  XW → 0, other kept` · `4D view roll 0.350→0.700` · console ↑ recall; and
  `profile-lang` version `"Version RUBHYSANT v0.4.35"`.
