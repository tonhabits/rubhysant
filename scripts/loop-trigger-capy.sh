#!/usr/bin/env bash
# Trigger the Capy RUBHYSANT automation from instabox.
# The heavy developer + consumer cycle runs in Capy; this routine only sends
# the latest feedback digest to the automation webhook.
set -o pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
mkdir -p data
LOCK="$REPO/data/loop-trigger.lock"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "[$(date -u +%FT%TZ)] another trigger is running; skipping"
  exit 0
fi
INTERVAL="${RUBHYSANT_LOOP_INTERVAL:-900}"
WEBHOOK_FILE="${RUBHYSANT_CAPY_WEBHOOK_FILE:-$HOME/.config/rubhysant-loop/webhook-url}"
WEBHOOK="${RUBHYSANT_CAPY_WEBHOOK:-}"
if [ -z "$WEBHOOK" ] && [ -f "$WEBHOOK_FILE" ]; then
  WEBHOOK="$(tr -d '\r\n' < "$WEBHOOK_FILE")"
fi
if [ -z "$WEBHOOK" ]; then
  echo "[$(date -u +%FT%TZ)] no Capy webhook configured; set RUBHYSANT_CAPY_WEBHOOK or $WEBHOOK_FILE" >&2
  exit 1
fi
ONCE=0
if [ "$1" = "--once" ]; then ONCE=1; fi
log() { echo "[$(date -u +%FT%TZ)] $*"; }
trigger_once() {
  local digest payload response code
  digest="$(node scripts/feedback-digest.mjs --data data/universe.json 2>/dev/null || true)"
  if [ -z "$digest" ]; then
    digest="RUBHYSANT feedback digest unavailable (data/universe.json missing or unreadable)."
  fi
  payload="$(node -e 'const digest=process.argv[1]; process.stdout.write(JSON.stringify({source:"instabox-routine", triggered_at:new Date().toISOString(), repo:"tonhabits/rubhysant", branch:"main", feedback_digest:digest}));' "$digest")"
  response="$(curl -sS -m 30 -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' --data "$payload" "$WEBHOOK" 2>&1)" || true
  code="$(printf '%s' "$response" | tail -n1)"
  log "webhook HTTP $code"
  if [ "$code" != "202" ] && [ "$code" != "200" ]; then
    log "webhook failed: $(printf '%s' "$response" | head -c 300)"
    return 1
  fi
  return 0
}
if [ "$ONCE" = "1" ]; then
  trigger_once
  exit $?
fi
while true; do
  trigger_once || true
  log "sleeping $INTERVAL seconds"
  sleep "$INTERVAL"
done
