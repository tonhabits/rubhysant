# RUBHYSANT v0.2.0 — Manager & launcher

Second tagged release. RUBHYSANT remains one application; this release adds the
release manager, safe version switching, stable user data and in-app preview +
documentation.

## Highlights

- **Manager / launcher page** (`#/manager`): release version picker from
  `web/releases.json` and the GitHub releases API, sha256 display, copyable
  install/switch commands, active-version and data-directory status.
- **CLI `rubhysant manager`**: `status`, `versions`, `install <tag>`,
  `use <tag>`. `install` downloads the Linux/Windows archive, verifies sha256
  against `SHA256SUMS-packages`, installs into `<home>/versions/<tag>/` and
  updates `<home>/current.json` atomically.
- **User data never touched by switching**: user data lives in the stable
  per-user data dir (`~/.local/share/rubhysant/data` on Linux,
  `%APPDATA%\rubhysant\data` on Windows, or `RUBHYSANT_DATA_DIR`), separate
  from version binaries. `serve` and `desktop` default to it.
- **Schema migration**: `UniverseState.schema_version = 2`; older
  `universe.json` files are backed up to `universe.json.bak-v<old>` before
  migration.
- **Official server compatibility**: `GET /api/version` returns version,
  `api_version`, protocol, `min_client`, schema version, data dir and features.
- **In-app documentation**: `GET /api/docs` and `GET /api/docs/{name}` serve
  the embedded README, CHANGELOG and `docs/*.md`; the Manager page renders them
  without opening GitHub.
- **Live preview**: WebGL2 preview canvas for any catalog puzzle plus route
  cards for all main pages.
- **Release archives**: Linux `.tar.gz` and Windows `.zip` built by
  `.github/workflows/release.yml`, attached with `SHA256SUMS-packages`.

## Release assets

| Asset | What it is |
| --- | --- |
| `rubhysant-v0.2.0-linux-x86_64.tar.gz` | Linux application archive: `rubhysant` binary, `web/` bundle (including `releases.json`), README, `SHA256SUMS.txt`. |
| `rubhysant-v0.2.0-windows-x86_64.zip` | Windows application archive: `rubhysant.exe`, `web/` bundle, README, `SHA256SUMS.txt`. |
| `rubhysant-linux-x86_64` | Standalone Linux binary built on Debian 13 x86_64. |
| `rubhysant_core.wasm` | Pinned WASM engine core. |
| `rubhysant-web-v0.2.0.tar.gz` | Standalone `web/` client bundle. |
| `SHA256SUMS` / `SHA256SUMS-packages` | Checksums for standalone assets and for the Linux/Windows archives. |

## Upgrade / switch

```bash
# see versions and active copy
rubhysant manager status
rubhysant manager versions

# install (or reinstall) a version with sha256 verification
rubhysant manager install v0.2.0

# switch to an already installed version (upgrade or downgrade)
rubhysant manager use v0.1.0

# run the app; data stays in the stable data dir
rubhysant serve --addr 127.0.0.1:8787
```

## Verification

- `cargo test -p rubhysant-core` — 23 passed.
- `cargo test -p rubhysant-server` — 15 passed (includes `/api/version`,
  `/api/docs`, and legacy universe backup/migration tests).
- `cargo build --release -p rubhysant-cli` — OK (`rubhysant 0.2.0`).
- `node scripts/smoke-ui.mjs` — 11 routes (including Manager) + live room flow
  (create, start, finish, rematch) passed in headless Chromium.
- `rubhysant manager install v0.1.0` / `use v0.1.0` tested with a temporary
  `RUBHYSANT_HOME`: sha256 verified, version installed and switched, data dir
  untouched.
