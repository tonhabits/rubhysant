# RUBHYSANT v0.4.44 — own algorithms, inspection control, full history

Release roll-up on top of v0.4.43. No schema or API break: existing data
directories load unchanged. This release brings the six post-0.4.43
play-quality increments (QUALITY A11, A13, C8, C9, C10 and the result-summary
time fix) into the official Linux and Windows archives.

## Added

- **Save your own algorithms and replay them (QUALITY A11)** (`c3c1024`): a
  4D+ solve repeats the same short sequences, so the right panel now carries
  **Algoritma Saya** / **My Algorithms** — a name field and **Simpan algoritma**
  / **Save algorithm** keep the sequence the console just played (or the moves
  on the board when the console was not used), each saved chip replays it
  through the same move path as the palette, and `✕` deletes it. Up to 12
  sequences per board, stored on the device (`localStorage`, key
  `rubhysant_algs_v1`); a replayed algorithm is an ordinary move, streamed and
  paced, nothing marked.
- **A saved algorithm can leave the device (QUALITY A13)** (`798fdb9`): each
  saved chip carries a `⧉` (**Salin algoritma** / **Copy algorithm**) button
  that copies the sequence in the friendly notation the console accepts
  (`R(YZ) U(XZ)'`, never a canonical `@` token); pasting it into the move
  console and pressing Enter replays the same moves.

## Changed

- **Cancel inspection with Esc (QUALITY C8)** (`d94ed65`): pressing Escape
  during the 15 s inspection countdown stops the timer, resets the HUD to
  0.00s, clears the 8 s/12 s callout and penalty, re-enables the inspection
  button, returns `data-inspection` to `idle`, and announces `Inspeksi
  dibatalkan.` / `Inspection cancelled.`; starting again runs the normal 15 s
  flow with 8 s/12 s callouts.
- **Inspection cancel on touch + `I` shortcut (QUALITY C9)** (`4c3a575`):
  while the countdown runs the Actions row shows a visible **Batalkan
  inspeksi** / **Cancel inspection** button (`data-inspection-cancel="1"`,
  hidden when idle and on cancel/reset/timeout), and `I` toggles inspection —
  start when idle, cancel while running — with `I` and Esc listed in the
  shortcuts modal.
- **Full history beyond 40 moves (QUALITY C10)** (`386081a`): once history
  passes 40 moves the history header shows **Tampilkan semua (N)** / **Show all
  (N)** (`data-history-more="1"`, `aria-expanded`), expanding every chip and
  toggling to **Ringkas 40 terakhir** / **Show last 40**; hidden at 40 moves or
  fewer and after Reset, and expanded history stops auto-scrolling to the
  bottom.

## Fixed

- **The shared result summary now prints the time on the card** (`c3c1024`):
  one clock (`resultMs`, the server's `res.run.time_ms`) now feeds the result
  card, the spoken result and the **Bagikan** / **Share** text, so the shared
  time and TPS cannot drift from the chips on the result card.

## Verification

- Local gates on `386081a`: `node --check web/js/pages/play.js web/js/i18n.js
  web/js/settings-ui.js scripts/smoke-ui.mjs`; `node scripts/check-i18n.mjs`
  1568 keys in `id` and `en`, 1112 literal `t()` keys resolve; `git diff
  --check` clean.
- Full `smoke-ui --url http://127.0.0.1:8998 --room-flow` against the official
  v0.4.43 binary serving this worktree web on a fresh data dir reported
  `smoke-ui: 11 routes ok` (`EXIT=0`, ~168 s) with `history all 43 moves +
  last 40 toggle`, `result card 4.78 TPS + share summary`, `inspection 15s +
  penalty 2.29s`, `Cancel inspection button + touch`, `I starts + Esc cancels
  inspection`, `inspection calls 8s + 12s`, `4D algorithm copied (R(YZ)
  U(XZ)') and pasted back (+2 moves)`, `4D algorithm saved, replayed (+2
  moves), copied and deleted`, and `profile-lang` v0.4.43.
- Release cut: version `0.4.44` in `Cargo.toml`, the five `rubhysant-*`
  packages in `Cargo.lock`, the footer in `web/index.html`, the README
  current-release line, `CHANGELOG.md` [Unreleased] → `[0.4.44] -
  2027-01-02`, and this release note rolling up `c3c1024`, `798fdb9`,
  `d94ed65`, `4c3a575` and `386081a`.
- CI run, release workflow, downloaded-archive checksums, `smoke-desktop.sh`
  and archive `smoke-ui` proof are recorded here by the following proof cycle.
