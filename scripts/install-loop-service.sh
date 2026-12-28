#!/usr/bin/env bash
# Install the outside-Capy RUBHYSANT loop as a systemd user service.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR" "$REPO/data"
cat > "$UNIT_DIR/rubhysant-loop.service" <<UNIT
[Unit]
Description=RUBHYSANT perpetual developer + consumer loop (outside Capy)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=$REPO
Environment=HOME=$HOME
Environment=PATH=$PATH
Environment=RUBHYSANT_LOOP_INTERVAL=900
Environment=RUBHYSANT_LOOP_TIMEOUT=1500
ExecStart=$REPO/scripts/loop-outside-capy.sh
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
