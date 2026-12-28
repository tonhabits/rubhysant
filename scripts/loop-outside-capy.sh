#!/usr/bin/env bash
# Permanent RUBHYSANT developer + consumer loop, running outside Capy.
# Usage: scripts/loop-outside-capy.sh [--once]
set -uo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
mkdir -p data
LOCK="$REPO/data/loop.lock"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "[$(date -u +%FT%TZ)] another loop cycle is running; skipping"
  exit 0
fi
INTERVAL="$RUBHYSANT_LOOP_INTERVAL"
if [ -z "$INTERVAL" ]; then INTERVAL=900; fi
TIMEOUT="$RUBHYSANT_LOOP_TIMEOUT"
if [ -z "$TIMEOUT" ]; then TIMEOUT=1500; fi
MODEL="$RUBHYSANT_LOOP_MODEL"
if [ -z "$MODEL" ]; then MODEL=opencode/deepseek-v4.1-flash-free; fi
ONCE=0
if [ "$1" = "--once" ]; then ONCE=1; fi
log() { echo "[$(date -u +%FT%TZ)] $*"; }
run_cycle() {
  log "cycle start"
  if [ -z "$(git status --porcelain)" ]; then
    git fetch origin main --quiet || true
    git pull --ff-only origin main --quiet || log "pull skipped or failed"
  else
    log "worktree dirty; skipping pull"
  fi
  if [ -f data/universe.json ]; then
    node scripts/feedback-digest.mjs --data data/universe.json --create-issues >> data/loop-digest.log 2>&1 || true
  fi
  local prompt
  prompt="$(cat scripts/loop-prompt.md)"
  timeout "$TIMEOUT" opencode run --dir "$REPO" -m "$MODEL" --variant max --auto "$prompt"
  local code=$?
  log "opencode exit=$code head=$(git rev-parse --short HEAD 2>/dev/null || echo none) dirty=$(git status --porcelain | wc -l)"
  if [ "$code" -ne 0 ]; then
    log "cycle failed or timed out; will retry next interval"
  fi
}
if [ "$ONCE" = "1" ]; then
  run_cycle
  exit 0
fi
while true; do
  run_cycle
  log "sleeping $INTERVAL seconds"
  sleep "$INTERVAL"
done
