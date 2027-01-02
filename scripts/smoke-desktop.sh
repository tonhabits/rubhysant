#!/usr/bin/env bash
# Release-archive smoke test for the RUBHYSANT desktop app.
# Usage: scripts/smoke-desktop.sh <linux.tar.gz> [windows.zip]
set -euo pipefail

ARCHIVE="${1:?usage: smoke-desktop.sh <rubhysant-linux.tar.gz> [rubhysant-windows.zip]}"
WINDOWS_ZIP="${2:-}"
TMP="$(mktemp -d)"
PIDS=()
cleanup() {
  for p in "${PIDS[@]:-}"; do
    [ -n "$p" ] || continue
    kill -TERM "-$p" 2>/dev/null || kill "$p" 2>/dev/null || true
  done
  rm -rf "$TMP"
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

[ -f "$ARCHIVE" ] || fail "archive not found: $ARCHIVE"
tar -xzf "$ARCHIVE" -C "$TMP"
BIN="$(find "$TMP" -maxdepth 3 -type f -name rubhysant | head -1)"
[ -n "$BIN" ] && [ -x "$BIN" ] || fail "rubhysant binary missing from Linux archive"
DIR="$(dirname "$BIN")"
for f in web/index.html web/js/pages/play.js web/assets/rubhysant_core.wasm web/assets/icon.svg web/assets/icon-192.png web/assets/icon-512.png web/assets/apple-touch-icon.png web/assets/favicon.ico web/assets/manifest.json rubhysant.desktop rubhysant.png rubhysant.ico README.md SHA256SUMS.txt; do
  [ -f "$DIR/$f" ] || fail "Linux archive missing $f"
done
grep -q '^Terminal=false$' "$DIR/rubhysant.desktop" || fail "Linux desktop entry opens a terminal"
grep -q '^Icon=rubhysant$' "$DIR/rubhysant.desktop" || fail "Linux desktop entry has no app icon"
grep -q '^Exec=rubhysant$' "$DIR/rubhysant.desktop" || fail "Linux desktop entry has no Exec"
echo "archive files ok: $(cd "$DIR" && find web -type f | wc -l) web files + desktop entry + app icons"
"$BIN" --version | tee "$TMP/version.txt"
grep -q 'rubhysant ' "$TMP/version.txt" || fail "--version did not print a version"

if [ -n "$WINDOWS_ZIP" ]; then
  [ -f "$WINDOWS_ZIP" ] || fail "Windows archive not found: $WINDOWS_ZIP"
  if command -v unzip >/dev/null 2>&1; then
    LIST="$(unzip -Z1 "$WINDOWS_ZIP")"
    for f in rubhysant.exe rubhysant.ico rubhysant.png web/index.html web/js/pages/play.js web/assets/icon-192.png web/assets/favicon.ico web/assets/manifest.json web/assets/rubhysant_core.wasm README.md SHA256SUMS.txt; do
      printf '%s\n' "$LIST" | grep -q "/$f$" || fail "Windows archive missing $f"
    done
    echo "windows archive files ok"
  else
    echo "note: unzip unavailable; skipped Windows archive listing"
  fi
fi

check_desktop() {
  local label="$1"; shift
  local out="$TMP/$label.out" err="$TMP/$label.err"
  setsid xvfb-run -a "$@" >"$out" 2>"$err" &
  local pid=$!
  PIDS+=("$pid")
  local i
  for i in $(seq 1 120); do
    grep -q 'RUBHYSANT desktop → http://' "$out" 2>/dev/null && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  sleep 8
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "--- $label stdout ---"; cat "$out" || true
    echo "--- $label stderr ---"; cat "$err" || true
    fail "$label: desktop process exited before 8 seconds"
  fi
  local url
  url="$(grep -o 'http://127\.0\.0\.1:[0-9]*' "$out" | head -1 || true)"
  [ -n "$url" ] || { cat "$out"; cat "$err"; fail "$label: no desktop URL printed"; }
  local ver code
  ver="$(curl -fsS "$url/api/version" | grep -o '"ok":true' | head -1 || true)"
  [ "$ver" = '"ok":true' ] || fail "$label: internal server /api/version did not answer ok"
  code="$(curl -s -o /dev/null -w '%{http_code}' "$url/" || true)"
  [ "$code" = "200" ] || fail "$label: internal server / did not answer 200 (got $code)"
  if command -v xwininfo >/dev/null 2>&1; then
    local apid disp xauth p tree=""
    local deadline=$((SECONDS + 30))
    while [ "$SECONDS" -lt "$deadline" ]; do
      kill -0 "$pid" 2>/dev/null || fail "$label: process exited while waiting for the window"
      apid=""
      xauth=""
      for p in /proc/[0-9]*; do
        [ -r "$p/cmdline" ] || continue
        if [ "$(tr '\0' '\n' < "$p/cmdline" | head -1)" = "$BIN" ]; then
          apid="${p#/proc/}"
          break
        fi
      done
      disp=""
      if [ -n "$apid" ] && [ -r "/proc/$apid/environ" ]; then
        disp="$(tr '\0' '\n' < "/proc/$apid/environ" | sed -n 's/^DISPLAY=//p' | head -1)"
        xauth="$(tr '\0' '\n' < "/proc/$apid/environ" | sed -n 's/^XAUTHORITY=//p' | head -1)"
      fi
      if [ -n "$disp" ]; then
        if [ -n "$xauth" ]; then
          tree="$(XAUTHORITY="$xauth" xwininfo -display "$disp" -root -tree 2>/dev/null || true)"
        else
          tree="$(xwininfo -display "$disp" -root -tree 2>/dev/null || true)"
        fi
        printf '%s\n' "$tree" | grep -q 'RUBHYSANT' && break
      fi
      sleep 0.5
    done
    if [ -z "$disp" ]; then
      echo "$label: note: could not read DISPLAY of app process; skipped xwininfo check"
    else
      printf '%s\n' "$tree" | grep -q 'RUBHYSANT' || { printf '%s\n' "$tree" | head -20; fail "$label: no RUBHYSANT window on display $disp"; }
      echo "$label: window present on $disp"
    fi
  else
    echo "$label: note: xwininfo unavailable; skipped window tree check"
  fi
  echo "$label: alive >= 8s, server $url ok"
  kill -TERM "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null || true
  sleep 0.5
  kill -KILL "-$pid" 2>/dev/null || true
  return 0
}

# 1. No subcommand: double-clicking the binary must open the desktop app, not print help and exit.
NOARGS_DATA="$TMP/noargs-data"
mkdir -p "$NOARGS_DATA"
check_desktop noargs env RUBHYSANT_DATA_DIR="$NOARGS_DATA" "$BIN"
grep -q 'server tertanam siap' "$NOARGS_DATA/desktop.log" || fail "noargs: desktop.log missing startup entry"

# 2. Explicit desktop subcommand keeps working.
DESK_DATA="$TMP/desktop-data"
mkdir -p "$DESK_DATA"
check_desktop desktop "$BIN" desktop --addr 127.0.0.1:8798 --data-dir "$DESK_DATA"
grep -q 'server tertanam siap' "$DESK_DATA/desktop.log" || fail "desktop: desktop.log missing startup entry"

# 3. Headless failure is loud: non-zero exit, clear message and log, no panic abort.
FAIL_DATA="$TMP/nodisplay-data"
set +e
DISPLAY= WAYLAND_DISPLAY= "$BIN" desktop --data-dir "$FAIL_DATA" >"$TMP/nodisplay.out" 2>"$TMP/nodisplay.err"
FAIL_CODE=$?
set -e
[ "$FAIL_CODE" -ne 0 ] || fail "headless desktop exited 0 instead of reporting an error"
grep -qi 'DISPLAY' "$TMP/nodisplay.err" || { cat "$TMP/nodisplay.err"; fail "headless error message does not mention DISPLAY"; }
if grep -q 'panicked' "$TMP/nodisplay.err"; then cat "$TMP/nodisplay.err"; fail "headless desktop panicked instead of reporting a clear error"; fi
[ -f "$FAIL_DATA/desktop.log" ] || fail "headless failure did not write desktop.log"
grep -qi 'DISPLAY' "$FAIL_DATA/desktop.log" || fail "desktop.log missing the clear display error"

echo "smoke-desktop: OK"
