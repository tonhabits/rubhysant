# RUBHYSANT v0.4.7 — Rank titles, API errors and Archivists' chat follow the toggle

Patch release on top of v0.4.6, shipping the three i18n commits that landed on
`main` after the v0.4.6 tag (`5287d81`, `5d11f5d`, `422a491`). No schema or API
breaking changes; user data in the stable data directory is untouched.

## Fixed

- **Rank titles follow the language toggle** (`5287d81`): every rank shape now
  carries its key next to the sentence (`rank_key` in `public_user` and
  completion rewards, `rank_title_key` on the XP ladder, and the level-up
  notification's `rank` var translated by `notifText()`); `rank.*` strings live
  in both dictionaries.
- **API errors follow the language toggle** (`5d11f5d`): `ApiError` carries the
  Indonesian sentence in `error` plus a language-neutral `err.*` key in
  `error_key` (159 call sites, one helper); `web/js/api.js` renders the key via
  `errorText()` and keeps the sentence as fallback for dynamic messages and old
  servers; 101 `err.*` strings in both dictionaries.
- **Archivists' chat follows the language toggle** (`422a491`): `ChatMessage`
  carries a `key` (`chat.seed.welcome|room|skin|tip|event`) plus `vars` next to
  the seeded sentence; `chatText()` renders it in the current language,
  `commons.js` shows it, player-typed lines stay keyless, and a pre-key
  `universe.json` is backfilled on load (`seed_chat_key`).
- **Gates**: `scripts/check-i18n.mjs` scans the Rust server for every `rank.*`,
  `err.*` and `chat.seed.*` key and fails when either dictionary is missing
  one; new smoke steps `err-lang` and `chat-lang` exercise the toggle in the
  browser; server tests `api_errors_carry_a_translatable_key` and
  `archivists_chat_carries_a_translatable_key` lock the shapes.

## Verification

- `node scripts/check-i18n.mjs`: 1294 keys in id and 1294 in en, 916 literal
  `t()` keys resolve, plus 31 notification, 5 activity, 6 rank, 5 archived chat
  and 99 API error keys.
- `cargo test -p rubhysant-core`: 23 passed; `cargo test -p rubhysant-server`:
  57 passed.
- `cargo build --release -p rubhysant-cli` clean; `rubhysant 0.4.7`.
- `node scripts/smoke-ui.mjs --room-flow`: 11 routes + room-flow + room-duo +
  solo-witness + play-a11y + every page language step + shell-lang + notif-lang
  + act-lang + err-lang + chat-lang.
- CI run `52798944719` on `457dad7` succeeded (Ubuntu tests + UI smoke,
  Windows tests).
- GitHub release workflow run `52798951027` succeeded: Linux desktop smoke green
  before upload, Windows archive contents + `rubhysant.exe --version` green,
  attach job uploaded the archives, per-archive `.sha256` and
  `SHA256SUMS-packages`.
- Published assets verified from the downloaded release (2026-12-30):
  `rubhysant-v0.4.7-linux-x86_64.tar.gz` sha256
  `de06ba796493518de8ea2462c5f5dd9b9bc777010fc694bc7d379aceaa8834c4`,
  `rubhysant-v0.4.7-windows-x86_64.zip` sha256
  `c41ad94df1d13d31418e719df26f70dd48fa014b4c039b6c8c088cb980e23e55`
  (match `SHA256SUMS-packages` and both per-archive `.sha256` assets).
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.7`,
  `windows archive files ok`, `noargs: window present on :99`,
  `noargs: alive >= 8s, server ... ok`, `desktop: window present on :99`,
  `desktop: alive >= 8s, server ... ok`, `smoke-desktop: OK`.
- `node scripts/smoke-ui.mjs --room-flow` against the downloaded official
  v0.4.7 Linux binary: 11 routes + room-flow + room-duo + solo-witness +
  play-a11y + every page language step + shell-lang + notif-lang + act-lang +
  err-lang (`Wrong username or password.` / `Username atau kata sandi salah.`)
  + chat-lang, `smoke-ui: 11 routes ok`.

## Assets

- `rubhysant-v0.4.7-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.7-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`
- `rubhysant_core.wasm`, `SHA256SUMS`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.7
rubhysant manager use v0.4.7
```
