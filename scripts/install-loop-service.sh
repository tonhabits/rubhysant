#!/usr/bin/env bash
# Install the RUBHYSANT loop routine as a systemd user service.
# Default: wake the Capy loop thread on Particle-1 (the cycle runs in Capy).
# RUBHYSANT_LOOP_MODE=opencode: run the local OpenCode fallback instead.
# RUBHYSANT_LOOP_MODE=automation: send the digest to the Capy automation webhook.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR" "$REPO/data"
MODE="${RUBHYSANT_LOOP_MODE:-wake}"
case "$MODE" in
  opencode)
    EXEC="$REPO/scripts/loop-outside-capy.sh"
    DESC="RUBHYSANT perpetual loop (OpenCode fallback)"
    ;;
  automation)
    EXEC="$REPO/scripts/loop-trigger-capy.sh"
    DESC="RUBHYSANT perpetual loop trigger (Capy automation webhook)"
    ;;
  *)
    EXEC="$REPO/scripts/loop-wake-capy.sh"
    DESC="RUBHYSANT perpetual loop wake (Capy thread, Particle-1)"
    ;;
esac
cat > "$UNIT_DIR/rubhysant-loop.service" <<UNIT
[Unit]
Description=$DESC
After=network-online.target

[Service]
Type=simple
WorkingDirectory=$REPO
Environment=HOME=$HOME
Environment=PATH=$PATH
Environment=RUBHYSANT_LOOP_INTERVAL=900
Environment=RUBHYSANT_LOOP_TIMEOUT=1500
ExecStart=$EXEC
Restart=always
RestartSec=30
StandardOutput=append:$REPO/data/loop.log
StandardError=append:$REPO/data/loop.log

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now rubhysant-loop.service
systemctl --user status rubhysant-loop.service --no-pager
