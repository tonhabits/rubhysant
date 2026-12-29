# Changelog

All notable changes to RUBHYSANT are recorded here. Versions follow
`MAJOR.MINOR.PATCH`; releases ship Linux (`.tar.gz`) and Windows (`.zip`)
application archives plus the pinned WASM core and web bundle.

## [0.2.0] — 2026-12-29

### Added

- **Manager / launcher** inside the single app (`#/manager`): release version
  picker backed by `web/releases.json` and the GitHub releases API, sha256
  verification, active-version switch, stable user data directory, live 3D
  preview of every main route and an in-app documentation reader.
- **CLI `rubhysant manager`**: `status`, `versions`, `install <tag>` and
  `use <tag>` — downloads the Linux/Windows archive, verifies sha256 against
  `SHA256SUMS-packages`, installs into a versions directory and switches the
  active pointer without touching user data.
- **Stable data directory**: `serve` and `desktop` default to
  `$RUBHYSANT_DATA_DIR` or the per-user data dir (`~/.local/share/rubhysant/data`
  on Linux, `%APPDATA%\rubhysant\data` on Windows) so reinstalling or switching
  versions never touches `universe.json`.
- **Universe schema versioning**: `UniverseState.schema_version` (current `2`)
  with a backup (`universe.json.bak-v<old>`) written before migrating older
  files.
- **Official server compatibility endpoint**: `GET /api/version` returns the app
  version, API/protocol version, minimum client, schema version and data dir;
  `GET /api/docs` and `GET /api/docs/{name}` serve the embedded README,
  CHANGELOG and `docs/*.md` for the in-app reader.
- **Release workflow** (`.github/workflows/release.yml`): matrix build on
  `ubuntu-latest` and `windows-latest` producing
  `rubhysant-v<tag>-linux-x86_64.tar.gz` and
  `rubhysant-v<tag>-windows-x86_64.zip` with binary, web bundle, README and
  `SHA256SUMS.txt`, attached to the GitHub Release with `SHA256SUMS-packages`.

### Changed

- Web client navigation and command palette include the Manager page.
- Release notes and README document the manager, data safety and release
  archives.

### Verification

- `cargo test -p rubhysant-core` (23 tests), `cargo test -p rubhysant-server`
  (new version/docs/migration tests), `cargo build --release -p rubhysant-cli`,
  `node scripts/smoke-ui.mjs` (all main routes + room flow + manager route).

## [0.1.0] — 2026-12-29

### Added

- First tagged release: 34 worlds from 2D to 10D, N-dimensional engine with
  scramblers, notation, solvers and group telemetry, WASM core, WebGL2 web
  client, self-hosted universe server (HTTP + WebSocket), desktop shell, CLI
  (`serve`, `desktop`, `catalog`, `scramble`, `solve`, `bench`,
  `export-fixtures`) and the perpetual feedback loop.
- Release assets: Linux binary, pinned `rubhysant_core.wasm`, web bundle,
  `SHA256SUMS`, plus Linux `.tar.gz` and Windows `.zip` application archives.

[0.2.0]: docs/RELEASE-v0.2.0.md
[0.1.0]: docs/RELEASE-v0.1.0.md
