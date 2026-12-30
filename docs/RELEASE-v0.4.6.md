# RUBHYSANT v0.4.6 — The whole app follows the language toggle

Patch release on top of v0.4.5, shipping the i18n sweep that landed on `main`
after the v0.4.5 tag (`359366a` through `3f15623`). No schema or API breaking
changes; user data in the stable data directory is untouched.

## What changed

Every page and shared surface now follows the Indonesian/English toggle end to
end, and the server-side text the app renders is structured so it can be
translated too:

- **Pages**: Play Lab (`359366a`), Codex (`353240e`), Manager (`6e06b39`),
  Masukan/feedback (`b0fd872`), Arena (`d1d229b`), Studio and shared dialogs
  (`513f22b`), Bazaar (`1fcf6fa`), Explorer Profile (`d375b39`), Observatory,
  Dimensional Ladder and Commons (`346bb37`).
- **App shell, auth gate and shared modals** (`da60c25`): `index.html` now
  carries `data-i18n` markers for the auth gate, sidebar, topbar, tooltips and
  footer; `applyI18nDom()` applies them on load and on every toggle; the
  command palette, notification modal, toasts, settings and keyboard-shortcuts
  dialogs use new `shell.*`, `auth.*`, `settings.*`, `shortcuts.*`, `palette.*`,
  `notif.*` and `toast.*` keys.
- **Server notifications** (`26b4158`): stored notifications carry a
  language-neutral `key` and `vars`; `notifText()` renders title/body in the
  player's language (including nested reason keys and achievement names) while
  keeping the Indonesian fallback for old clients and exports.
- **Live activity feed** (`3f15623`): every activity row and WebSocket
  broadcast carries `key` (`act.solve`, `act.finish`, `act.event`,
  `act.bazaar`, `act.expedition`), `vars` and `puzzle_id`; `activityText()`
  renders it with the catalogue's puzzle name in the current language.
- **Gates**: `scripts/check-i18n.mjs` now also scans the Rust server for every
  `notif.*` and `act.*` key it emits and fails if either dictionary is missing
  one. New smoke steps `shell-lang`, `notif-lang`, `act-lang` and the page
  language steps exercise the toggle in the browser.

## Verification

- `node scripts/check-i18n.mjs`: 1182 keys in id and 1182 in en, 914 literal
  `t()` keys resolve, 31 server notification keys and 5 activity keys resolve.
- `cargo test -p rubhysant-core`: 23 passed; `cargo test -p rubhysant-server`:
  54 passed (including `activity_rows_carry_a_translatable_key_and_its_vars`).
- `cargo build --release -p rubhysant-cli` clean; `rubhysant 0.4.6`.
- `node scripts/smoke-ui.mjs --room-flow`: 11 routes + room-flow + room-duo +
  solo-witness + play-a11y + codex-lang + manager-lang + feedback-lang +
  arena-lang + studio-lang + bazaar-lang + profile-lang + ladder-lang +
  observatory-lang + commons-lang + shell-lang + notif-lang + act-lang.
- CI run `52783514048` on the sweep tip `3f15623` succeeded (Ubuntu tests +
  UI smoke, Windows tests).
- GitHub release workflow run `52785845216` on `fee26a4` succeeded: Linux
  desktop smoke green before upload, Windows archive contents +
  `rubhysant.exe --version` green, attach job uploaded the archives, per-archive
  `.sha256` and `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.6-linux-x86_64.tar.gz` sha256
  `8dbb318da5644f7e341baca6cd0c04a2ad8b8d8d75307322ac5d8f3a86e1b324`,
  `rubhysant-v0.4.6-windows-x86_64.zip` sha256
  `7199eff6caebb999f0ba69a7edeb360de69a537c208638b3ad467b07e5751876`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.6`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --room-flow` against the downloaded official
  v0.4.6 Linux binary: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y + all page language steps + shell-lang + notif-lang + act-lang,
  `smoke-ui: 11 routes ok`.

## Assets

- `rubhysant-v0.4.6-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.6-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.6
rubhysant manager use v0.4.6
```
