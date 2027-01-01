# RUBHYSANT v0.4.33 — N-dimensional lens and camera controls, record chase and result gap, accessible tablists and live chat logs

Patch release on top of v0.4.32. Client-side simulation and accessibility work
plus one additive `personal_best` field on `POST /api/sessions/{id}/complete`;
no schema or API breaking change, so existing data directories load unchanged.

## Added

- **N-dimensional lens and camera controls (main product)**: the Play Lab lens
  header now carries **Reset lensa** / **Reset lens** for 4D–10D puzzles (zeroes
  every projection plane, freezes automatic lens drift and syncs sliders,
  degree outputs and `aria-valuetext`) and **Reset kamera** / **Reset camera**
  for the orbit camera (moved into `NdimRenderer._defaultCameraPose()` and
  `resetCamera()`, leaves lens angles untouched and announces the reset through
  the polite live region). `Home` resets the camera and `Shift+Home` resets the
  lens on 4D+; the shortcuts overlay and `docs/PLAYING.md` list both. `[` / `]`
  rotate the active lens plane chosen by focusing or moving its slider, and the
  4D+ move console placeholder shows `R(YZ) U(XZ)` while bare face tokens
  (`R`, `U'`, `F2`, `A`, `K`…) expand through `engine.defaultPlaneForFace()`
  like the keyboard shortcuts. `play-a11y` smoke proves lens reset, active-plane
  rotation, camera reset (lens kept), Home/Shift+Home and bare `R` → `R(YZ)`.
- **Record chase and result feedback**: `POST /api/sessions/{id}/complete`
  reports `personal_best { puzzle_id, improved, time_ms, previous_ms }`; the
  result card names a broken record (or the first one) and the polite live
  region speaks it. The Play HUD names the record to beat (`data-pb="target"`),
  and a clean, slower run prints `Rekor tetap {time} — terpaut {gap}.` / `Record
  stays {time} — {gap} away.` with the spoken form. The Profile Best Times card
  reads in catalogue order, shows every record with a `Rekor n/total papan`
  chip and gives each row a **Kalahkan** / **Beat it** button. `docs/API.md`
  documents `personal_best`.

## Fixed

- **Accessible tablists**: Bazaar categories, the Arena leaderboard scope
  strip, Manager docs chips and Play move groups are labelled
  `role="tablist"`/`role="tabpanel"` pairs with roving tabindex and arrow-key
  moves through the shared `wireTablist()` in `web/js/ui.js`; Settings, Studio
  and Masukan drop their private arrow-key copies. The Play palette swatches
  are a labelled group with per-swatch names and `aria-pressed`.
- **Accessible names, values and state**: Play 4D lens sliders have linked
  labels/outputs, axis names and degree `aria-valuetext`; Settings sliders
  expose formatted `aria-valuetext` and linked readouts; Commons chat send/like
  buttons are named and report pressed/expanded state; Manager location copy
  buttons have distinct names; Auto Rotate reports `aria-pressed`; the replay
  step slider announces `Langkah n dari m`; replay Play/Pause and the replay
  info box follow the language toggle.
- **Live chat logs**: the Commons live-comms list, Play room chat and Arena
  *Tonton Langsung* / *Watch Live* room-watch modal all use labelled
  `role="log"`, `aria-live="polite"`, `aria-relevant="additions"` containers;
  `room-flow` opens the watch modal, requires a rendered message and closes it.

## Verification

- `node --check` on the changed client modules and `scripts/smoke-ui.mjs`;
  `node scripts/check-i18n.mjs` (1416 keys in `id` and `en`, 987 literal `t()`
  keys resolve).
- Full `node scripts/smoke-ui.mjs --url http://127.0.0.1:8997 --room-flow`
  against the official v0.4.32 binary serving this worktree's `web/` over a
  fresh data dir passed: `smoke-ui: 11 routes ok` (`room-flow` including Arena
  room-watch chat log, `room-duo`, `solo-witness`, `play-a11y` with lens reset
  3/3 · lens `]` rotates active 0.7 · camera reset + lens kept · Home +
  Shift+Home reset camera/lens · 4D console hint + bare R→R(YZ), `commons-a11y`
  chat log polite, `manager-a11y` copy labels 3/3, and every language step).
- CI run `53088883404` on `de46f7e` succeeded (ubuntu, windows, macOS: core and
  server tests, CLI build, JS syntax, `check-i18n`, headless UI smoke); release
  workflow run `53088888586` succeeded and attached the Linux and Windows
  archives.
- Downloaded assets verified against `SHA256SUMS-packages` and each
  per-archive `.sha256`: linux
  `ddbf7c46727a289279c1282ddeac3a4637e83e05ae252e3e4a35bd0a41da8ac5`, windows
  `3a6b42d1ca0a14c419aba4b2188f47f881c854718b7b31ae5b8fa329771fe1b4`.
- `bash scripts/smoke-desktop.sh` on the downloaded archives reported
  `smoke-desktop: OK`: 37 web files, `rubhysant 0.4.33`, noargs + desktop
  window on `:99` alive >= 8 s, Windows archive files ok.
- `node scripts/smoke-ui.mjs --url http://127.0.0.1:8997 --room-flow` (script
  from tag `de46f7e`) against the downloaded official v0.4.33 binary on a fresh
  data dir reported `smoke-ui: 11 routes ok` (room-flow including Arena
  room-watch chat log, room-duo, solo-witness, `play-a11y ... lens reset 3/3 ·
  lens ] rotates active 0.7 · camera reset + lens kept · Home + Shift+Home
  reset camera/lens · 4D console hint + bare R→R(YZ)`, `commons-a11y ... chat
  log polite`, `manager-a11y ... copy labels 3/3`, `profile-lang ... version
  "Version RUBHYSANT v0.4.33"`).
- Post-tag main commit `19d58ea` (record gap reported from the server instead
  of the page stopwatch) landed after the tag and is queued for the next
  release; the v0.4.33 artifacts are built from `de46f7e`.
