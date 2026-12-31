# Manager / launcher

RUBHYSANT ships as one application. The Manager combines a release version
picker, a stable user data directory, the compatibility handshake of the
official server, a live WebGL preview of every main route and an in-app
documentation reader — all inside the same binary and web client.

## Opening the Manager

- In the app: **Manager** in the left rail, or `#/manager`.
- From the CLI:

```bash
rubhysant manager status     # app version, data dir, active/installed versions
rubhysant manager versions   # release list from web/releases.json + local copies
rubhysant manager install v0.2.0
rubhysant manager use v0.1.0
rubhysant manager doctor     # check home, data dir, active version and manifest
```

## Desktop app

The same binary is the desktop app: run `rubhysant` with no arguments (or
`rubhysant desktop`) and it starts the embedded server and opens the native
WebView window. Every launch writes `<data-dir>/desktop.log`. If no graphical
session exists (`DISPLAY`/`WAYLAND_DISPLAY` empty), it exits with a clear
message instead of panicking; if the system WebView cannot start (missing
WebKitGTK 4.1 on Linux, missing WebView2 Runtime on Windows), it logs the
reason, shows an error dialog, opens the embedded server in the default browser
and keeps the server alive as a fallback. `scripts/smoke-desktop.sh` exercises
the release archive under `xvfb-run` before upload.

## Version picker (upgrade / downgrade / switch)

The Manager page lists releases from the bundled `web/releases.json` manifest
and the GitHub releases API (when online), showing each version's Linux
`.tar.gz` and Windows `.zip` archive plus its sha256.

`rubhysant manager install <tag>`:

1. Downloads `rubhysant-<tag>-<platform>.tar.gz|zip` and `SHA256SUMS-packages`
   from `https://github.com/tonhabits/rubhysant/releases/download/<tag>`
   (override with `RUBHYSANT_RELEASE_BASE`).
2. Verifies the archive sha256 against `SHA256SUMS-packages`; a mismatch
   aborts before touching anything.
3. Extracts the archive into `<home>/versions/<tag>/` atomically (staged copy
   then rename; an existing copy of the same tag is replaced).
4. Writes `<home>/current.json` pointing at the new version.

`rubhysant manager use <tag>` switches `current.json` to an already installed
version (downgrade or upgrade). `rubhysant manager status` prints the active
version and the data directory.

### Switching from inside the app

The Manager page uses the same state and pointer through the server API:

- `GET /api/manager` reports the app version, manager home, stable data dir,
  versions dir, installed tags and the active tag (`data_safe: true`).
- `POST /api/manager/use` with `{ "tag": "v0.2.1" }` is owner-only, rejects
  unsafe or missing tags (`400`/`404`), rewrites `current.json` atomically and
  never touches user data.
- `POST /api/manager/data-dir` with `{ "path": "/home/you/rubhysant-data" }` is
  owner-only and moves the stable user data directory (see below).
- `POST /api/manager/install` with `{ "tag": "v0.4.0" }` is owner-only and runs
  the same verified installer as the CLI (download archive +
  `SHA256SUMS-packages`, sha256 check, extract, replace `<home>/versions/<tag>`,
  rewrite `current.json`); failures answer `502` with the reason and leave the
  installed versions untouched.

Each release row in `#/manager` has a **Pasang** button when the version is not
installed yet and **Pasang ulang** for a reinstall; an installed version that
is not active also gets **Jadikan aktif**. The buttons call the endpoints,
show a `Memasang …` chip while the download runs, and refresh the status chips
when it finishes. The same commands remain available in the CLI
(`rubhysant manager install <tag>` / `use <tag>`).

A **Lokasi & Data** card below the version list shows the live manager state:
the active manager version, manager home, versions folder, the stable user data
directory and the active version folder, each with a copy button, plus a
copyable command to launch the active build against the stable data directory.
It refreshes after every install or switch, so the user can see exactly where
the launcher and their data live without opening a terminal.

`<home>` defaults to:

- Linux: `$RUBHYSANT_HOME`, else `$XDG_DATA_HOME/rubhysant`, else
  `~/.local/share/rubhysant`.
- Windows: `$RUBHYSANT_HOME`, else `%APPDATA%\rubhysant`.

## Choosing the data directory

The **User data directory** block at the bottom of the Lokasi & Data card edits
the same value the launcher reads on startup, so the folder can be moved
without editing an environment variable:

- `rubhysant manager data-dir` prints the current directory and where it came
  from; `rubhysant manager data-dir <absolute path>` stores a new one.
- `POST /api/manager/data-dir` does the same from the page (owner only) and
  answers `400` with an `error_key` for a path that cannot be used.

The path is validated before anything is written: it must be absolute (`~` is
expanded), it may not contain `..`, it may not point at a file and it may never
sit inside `<home>/versions/` — release archives and user data never mix. The
directory is created if missing and a write probe proves it is writable.

The choice is stored in `<home>/data-dir.json` and wins over the built-in
default, while `RUBHYSANT_DATA_DIR` (and an explicit `--data-dir`) still win
over it. **Nothing is moved or deleted**: the old directory keeps every file,
and the running server keeps writing to the directory it already opened until
it is started again — `GET /api/manager` reports both (`data_dir` for the next
launch, `running_data_dir` for this process) so the page can say so.

## Health check (`manager doctor`)

`rubhysant manager doctor` checks the manager home is writable, the chosen
data directory passes the same validation and write probe as the picker (and is
not inside `versions/` or the manager home itself), `data-dir.json` and
`current.json` parse cleanly, the active version folder exists, and the bundled
release manifest lists releases. Each line is tagged `OK`, `WARN` or `FAIL`;
the command exits 1 when any check fails and `--json` prints the checks for
scripts. A fresh install with no active version yet reports a warning, not a
failure.

## User data safety

User data lives in `<home>/data` (override with the picker above,
`RUBHYSANT_DATA_DIR` or `--data-dir`), completely separate from
`<home>/versions/<tag>/`. Installing,
reinstalling or switching versions only reads and writes the versions directory
and `current.json`; it never touches `data/universe.json`. Profiles, rooms,
feedback, runs and the owner inbox therefore survive every upgrade and
downgrade, as long as the user does not log out or delete their account.

`serve` and `desktop` default to this stable data directory instead of a
working-directory-relative `data` folder.

On load, an older `universe.json` is migrated forward: the server copies it to
`universe.json.bak-v<old>` before writing the current schema
(`schema_version: 2`), so a downgrade or interrupted upgrade never loses data.

## Official server compatibility

Every release serves the same stable API under `/api` plus
`GET /api/version`:

```json
{ "version": "0.2.0", "api_version": "1", "protocol": "rubhysant-http-v1+ws-v1", "min_client": "0.1.0", "schema_version": 2 }
```

`api_version` / `protocol` only change on breaking revisions, so clients from
older versions keep connecting to the official server. New fields are additive.

## Preview and documentation in-app

The Manager page includes:

- a live WebGL2 preview canvas where any catalog puzzle (2D–10D) can be
  selected and rotated;
- cards linking to every main route (Observatory, Play Lab, Ladder, Arena,
  Bazaar, Commons, Studio, Codex, Profile, Masukan);
- a documentation reader backed by `/api/docs` that renders README,
  CHANGELOG, release notes, LOOP.md, PLAYING.md, API.md and the other guides
  without leaving the app or opening GitHub.

## Releases

`.github/workflows/release.yml` runs on `v*` tags or `workflow_dispatch`
(input `tag`). It builds on `ubuntu-latest` and `windows-latest` and attaches
`rubhysant-v<tag>-linux-x86_64.tar.gz`, `rubhysant-v<tag>-windows-x86_64.zip`
(binary + `web/` bundle + README + `SHA256SUMS.txt`) and
`SHA256SUMS-packages` to the GitHub Release.
