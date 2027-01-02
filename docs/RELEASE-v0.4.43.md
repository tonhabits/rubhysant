# RUBHYSANT v0.4.43 — player notation, inspection callouts, shareable results

Release roll-up on top of v0.4.42. No schema or API break: existing data
directories load unchanged. This release brings the five post-0.4.42
play-quality increments (QUALITY A9, A10, C6, C7 and the 4D+ guide practice
turn) into the official Linux and Windows archives.

## Added

- **Friendly scramble notation in Play Lab (QUALITY A9)** (`93d4b82`): the
  left-panel scramble sequence and **Salin scramble / Copy scramble** now show
  the notation players actually use — `R`, `R'`, `R(YZ)`, `M`, `U(XW)` —
  instead of canonical engine tokens like `YZ@X=2+`. Mosaics keep the canonical
  `B(0,1)+` because the compact label does not round-trip; the board and the
  room stream still send canonical tokens to the server.
- **Copy history in player notation (QUALITY A10)** (`f8b9bcb`): **Salin
  riwayat / Copy history** copies the same labels the history chips show, and
  chips plus move announcements normalize canonical solver/console tokens
  through `playerLabelOf`, so copied history pastes straight into the move
  console.
- **WCA inspection callouts (QUALITY C6)** (`42c5182`): during the 15 s
  inspection countdown the HUD shows and announces `8 detik` / `8 seconds` at
  7 s remaining and `12 detik` / `12 seconds` at 3 s remaining, per WCA A3b;
  the callout clears when the solve starts, the inspection resets or time runs
  out.
- **Share result summary + TPS chip (QUALITY C7)** (`b0c94df`): after a solve
  **Bagikan / Share** copies `RUBHYSANT — <puzzle> (<dim>D · <size>) · <time> ·
  <moves> langkah · <tps> TPS · <link>` (plus `dibantu solver` /
  `solver-assisted` for assisted runs) instead of only the board URL, and the
  result card gains a TPS chip (`data-result="tps"`).

## Changed

- **The 4D+ guide's last resort is the named face's own turn** (`0d1481b`):
  when the guided **Belajar** walk goes quiet *and* the four-ply search answers
  nothing (measured: 38 of 96 scrambled boards across the 2⁴, 3×3, 3⁴ and 2⁵),
  the panel now replaces the spent search button with **Putar wajah L sendiri
  (latihan)** / **Turn face L yourself (practice)** (`data-coach="own"`), which
  plays the named face's own turn through the same move path and reopens the
  guide on 38 of 38 stuck boards. It promises nothing and it has a price — no
  face turn at all avoids making a stuck board worse — and it marks nothing:
  scoring, the pace rule and the record rule are untouched. The guided walk
  itself still stops on a quiet board: a walk that broke out of six plateaus per
  walk was measured to play 4.2–5.4 extra practice turns and to end on exactly
  the same board.

## Verification

- Local gates on `0d1481b`: `node scripts/test-hint.mjs` ok (practice turn
  reopens the guide 14/14 2⁴, 9/9 3×3, 6/6 3⁴, 9/9 2⁵; 0 boards gain a
  one-colour face and 0 cost nothing; the walk ends quiet 6/6 per family);
  `node scripts/check-i18n.mjs` 1547 keys in `id` and `en`, 1093 literal `t()`
  keys resolve; `node --check scripts/smoke-ui.mjs`; `node --input-type=module
  --check` on `web/js/pages/play.js` and `web/js/i18n.js`; `git diff --check`
  clean.
- Rust gates: `cargo test -p rubhysant-core` 24 passed,
  `cargo test -p rubhysant-server` 82 passed.
- Release cut `cargo build --release -p rubhysant-cli` reports `rubhysant
  0.4.43` on the fresh binary.
- CI run `53263663764` (ubuntu, windows, macOS) and release workflow run
  `53263675281` on tag `v0.4.43` (`2e751aa`) succeeded; the release workflow
  packaged and attached the Linux and Windows archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `710a998f5c7042f105c7564950ef8c61621668ce6d4905734d8235c83dc93cf8`, windows
  `2eb45ebf8fb366b69cc6f31ff4cbd27022a5a66bc78e3073e68550596d3240d1`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: `archive files ok: 46 web files + desktop entry + app
  icons`, `rubhysant 0.4.43`, `windows archive files ok`, noargs + desktop
  window on `:99` alive ≥ 8 s with internal servers ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8995 --room-flow` against the
  downloaded official v0.4.43 Linux binary on a fresh data dir reported
  `smoke-ui: 11 routes ok` (`EXIT=0`): `scramble sequence 11 friendly labels +
  copy`, `history copy friendly labels + 11 chips`, `result card 4.81 TPS +
  share summary`, `inspection calls 8s + 12s`, `4D hover layer 1:1 (U(XW)) +
  arrow`, `deep search found none · practice turn Putar wajah L sendiri
  (latihan)`, `walk-itself 3 steps, 7 moves`, `practice 2 boards · cube-2 4.19
  TPS · 3 bars`, and `profile-lang` version `"Version RUBHYSANT v0.4.43"`.
- Gate note: the release commit `2e751aa` is the v0.4.43 cut the previous cycle
  wrote but did not commit, so `origin/main` still said `0.4.42` and no v0.4.43
  tag existed; it is committed and tagged in this cycle.
- Persistent server: the server on `:8787` already runs official v0.4.43
  (pid `3344997`, `/api/version` 0.4.43, `/api/manager`/`/api/rules`/
  `/api/health` 200, 16 users intact; v0.4.42 binary backed up as
  `target/release/rubhysant.bak-0.4.42`); `target/release/web-v0.4.43` is
  prepared from the archive web + proof `releases.json` for the next restart.
