# RUBHYSANT v0.4.3 — Desktop app fixed & release smoke

Patch release on top of v0.4.1. No schema or API breaking changes; user data
in the stable data directory is untouched.

## Root cause (owner P0 report: desktop opens then auto-closes, no window)

Reproduced on instabox against the published v0.4.1 Linux archive
(`rubhysant-v0.4.1-linux-x86_64.tar.gz`):

1. **The archive is complete.** It contains the `rubhysant` binary, the full
   `web/` bundle (36 files including `web/index.html`, JS/CSS/fonts and
   `web/assets/rubhysant_core.wasm`), `README.md` and `SHA256SUMS.txt`. The
   server embeds `web/` and `docs/` with `include_dir!`, so a missing relative
   `web/` folder cannot make the binary exit.
2. **No-argument launch exited with code 2.** `rubhysant` required a
   subcommand, so double-clicking the binary (or launching it from a desktop
   entry without arguments) printed clap's help to a terminal nobody sees and
   closed immediately — the reported "opens then auto-closes" behaviour.
3. **A missing display aborted with a panic.** `rubhysant desktop` with
   `DISPLAY=` / `WAYLAND_DISPLAY=` reached `tao::EventLoop::new()`, which
   panicked inside GTK init and aborted with exit code 134 and only a raw
   panic line on stderr — again invisible when launched from a GUI.
4. **A valid desktop session did work.** Under `xvfb-run -a timeout 15
   ./rubhysant desktop` the v0.4.1 binary stayed alive until the timeout
   (exit 124), printed `RUBHYSANT desktop → http://127.0.0.1:<port>` and the
   server answered; the window appears after the embedded universe finishes
   seeding (~6–8 s on first start of a fresh data dir).

## Added

- **In-app fairness rules card.** `GET /api/rules` publishes the constants the
  completion code branches on (`min_ms_per_move` 80, max consolations 10/day,
  room prizes 8/day, free prize 1 per puzzle/day, UTC reset hour, and
  `record_requires`), `/api/version` advertises `rules`, and the Observatory
  shows an **Aturan & Keadilan** / **Rules & Fair Play** card read from the
  server so players can see why a prize cap or unpaced run was applied.

## Fixed

- **No-argument launch opens the desktop app.** `rubhysant` with no
  subcommand now defaults to `desktop` (the explicit `rubhysant desktop`
  subcommand and all CLI commands still work; `--help`/`--version` unchanged).
- **Loud, logged desktop failures.** Every start appends timestamped lines to
  `<data-dir>/desktop.log` (startup, embedded server ready, webview error,
  fallback decision). A missing graphical session is detected before GTK starts
  and exits cleanly with code 1 and a clear message (no panic). GTK backend
  panics are caught and turned into a readable error; WebKitGTK 4.1 and Windows
  WebView2 failures carry explicit install hints.
- **Error dialog + browser fallback.** When a display exists but the native
  WebView cannot start, RUBHYSANT shows a native error dialog (zenity/kdialog/
  xmessage on Linux, osascript on macOS, PowerShell MessageBox on Windows),
  opens the embedded server in the default browser, and keeps the server
  process alive so the fallback stays usable (Ctrl+C to stop).
- **Window kept visible and alive.** The desktop shell calls
  `window.set_visible(true)` and keeps the WebView handle alive inside the tao
  event loop until `CloseRequested`.
- **Release-archive desktop smoke in CI.** New `scripts/smoke-desktop.sh`
  extracts the Linux release archive, verifies the binary + web assets, runs
  the app under `xvfb-run` for both no-argument and `desktop` launches (window
  present in the X tree, process alive ≥ 8 s, internal `/api/version` ok and
  `/` HTTP 200), and checks the headless failure path (non-zero exit, clear
  DISPLAY message, `desktop.log`, no panic). The release workflow runs it
  before uploading the Linux archive and verifies the Windows archive contents
  and `rubhysant.exe --version` on Windows. The attach job also emits per-file
  `.sha256` assets alongside `SHA256SUMS-packages`.

## Windows / WebView2

Windows 10/11 ships Microsoft Edge WebView2 Runtime; when it is missing the
WebView build fails with a clear message pointing at
https://developer.microsoft.com/microsoft-edge/webview2/, the log records it,
and RUBHYSANT falls back to opening the embedded server in the default browser
while keeping the server alive.

## Release-candidate note

The first candidate tag (`v0.4.2`) failed its own CI gate: the new Linux desktop
smoke ran `xwininfo` eight seconds after the embedded server printed its URL,
but on the slower GitHub runner the WebKit window had not been mapped yet (the
X tree held only tao's hidden 10×10 helper window), so the job stopped before
attaching assets. The smoke now polls the X tree for up to 30 seconds while the
process stays alive; the fix was verified locally and the patch was re-cut as
`v0.4.3` so the published assets come from a commit whose smoke is green.

## Verification

- `cargo check -p rubhysant-cli` (desktop feature on) clean.
- Local release archive built from the fix and tested with
  `scripts/smoke-desktop.sh`: archive files ok (36 web files); no-args launch
  window present on `:99`, alive ≥ 8 s, `/api/version` ok, `/` 200;
  `desktop` subcommand same; headless `DISPLAY=` exits non-zero with a clear
  DISPLAY message and `desktop.log`, no panic — `smoke-desktop: OK`.
- `cargo test -p rubhysant-core` and `cargo test -p rubhysant-server` pass.
- `node scripts/smoke-ui.mjs --room-flow` passes (11 routes + room-flow +
  room-duo + solo-witness + play-a11y).
- GitHub release workflow run 52691322886 succeeded: Linux desktop smoke green
  before upload, Windows archive contents + `rubhysant.exe --version` green.
- Published assets verified from the downloaded release:
  `rubhysant-v0.4.3-linux-x86_64.tar.gz` sha256
  `4304212306be1d97e1383b3cc1a924a5ef2225c683ce879ad3ba0b4f274e6b59`,
  `rubhysant-v0.4.3-windows-x86_64.zip` sha256
  `b4955631ecb785a4eea2c112ba603a1232109a8df06ed9778311b154477042bc`
  (match `SHA256SUMS-packages` and the per-archive `.sha256` assets);
  `scripts/smoke-desktop.sh linux.tar.gz windows.zip` on the downloaded assets:
  `archive files ok: 36 web files`, `rubhysant 0.4.3`, `windows archive files ok`,
  `noargs: window present on :99`, `noargs: alive >= 8s, server ... ok`,
  `desktop: window present on :99`, `desktop: alive >= 8s, server ... ok`,
  `smoke-desktop: OK`.

## Assets

- `rubhysant-v0.4.3-linux-x86_64.tar.gz` (+ `.sha256`)
- `rubhysant-v0.4.3-windows-x86_64.zip` (+ `.sha256`)
- `SHA256SUMS-packages`

Upgrade from the Manager page or:

```bash
rubhysant manager install v0.4.3
rubhysant manager use v0.4.3
```
