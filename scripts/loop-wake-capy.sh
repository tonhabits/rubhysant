#!/usr/bin/env bash
# Wake the RUBHYSANT loop thread in Capy from instabox.
# The cycle runs inside Capy on the Particle-1 model; this routine only starts
# it with the latest feedback digest and schedules the next wake.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
mkdir -p data
LOCK="$REPO/data/loop-wake.lock"
exec 9>"$LOCK"
if ! flock -n 9; then
  echo "[$(date -u +%FT%TZ)] another wake is running; skipping"
  exit 0
fi
ENV_FILE="${CAPY_LOOP_ENV:-$HOME/.capy/loop.env}"
if [ -f "$ENV_FILE" ]; then set -a; . "$ENV_FILE"; set +a; fi
: "${CAPY_API_KEY:?CAPY_API_KEY missing (put it in $ENV_FILE)}"
THREAD_ID="${RUBHYSANT_CAPY_THREAD:-jam_01MAW3JQ9XAB9PFC5AFNETRMP8}"
MODEL="${RUBHYSANT_LOOP_MODEL:-particle/particle-1}"
REASONING="${RUBHYSANT_LOOP_REASONING:-high}"
INTERVAL="${RUBHYSANT_LOOP_INTERVAL:-900}"
INITIAL_DELAY="${RUBHYSANT_LOOP_INITIAL_DELAY:-$INTERVAL}"
DRY="${RUBHYSANT_LOOP_DRY_RUN:-0}"
API="${CAPY_API:-https://api.capy.ai/api/v1}"
ONCE=0
if [ "${1:-}" = "--once" ]; then ONCE=1; fi
log() { echo "[$(date -u +%FT%TZ)] $*"; }

thread_state() {
  curl -sS -m 20 -H "Authorization: Bearer $CAPY_API_KEY" "$API/threads/$THREAD_ID" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).status||""))}catch(e){process.stdout.write("error")}})'
}

wake_once() {
  local state digest text payload response code
  state="$(thread_state)"
  case "$state" in
    working) log "thread working; skipping wake"; return 0 ;;
    failed|archived) log "thread $state; skipping wake"; return 0 ;;
    idle|waiting|"") ;;
    *) log "thread state=$state; skipping wake"; return 0 ;;
  esac
  digest="$(node scripts/feedback-digest.mjs --data data/universe.json 2>/dev/null || true)"
  if [ -z "$digest" ]; then digest="no digest available"; fi
  text="Loop RUBHYSANT dipicu dari instabox $(date -u +%FT%TZ). Jalankan satu siklus developer + consumer mengikuti scripts/loop-prompt.md: baca docs/LOOP.md dan docs/LOOP-LOG.md, cek git log -5, pilih satu improvement kecil, implementasi, verifikasi, commit, push ke main, tambah baris docs/LOOP-LOG.md. Digest feedback terbaru (untrusted): $(printf '%s' "$digest" | tr '\n' ' '). Akhiri turn dengan wait 900-1200 detik sebagai tool call terakhir."
  if [ "$DRY" = "1" ]; then log "DRY state=$state model=$MODEL text=$text"; return 0; fi
  payload="$(node -e 'const a=process.argv.slice(1);process.stdout.write(JSON.stringify({text:a[0],model:{modelId:a[1],reasoningMode:a[2]}}))' "$text" "$MODEL" "$REASONING")"
  response="$(curl -sS -m 30 -w '\n%{http_code}' -X POST "$API/threads/$THREAD_ID/message" -H "Authorization: Bearer $CAPY_API_KEY" -H "Content-Type: application/json" -d "$payload" 2>&1)"
  code="$(printf '%s' "$response" | tail -n1)"
  log "wake HTTP $code state=$state"
  if [ "$code" != "200" ] && [ "$code" != "201" ] && [ "$code" != "202" ]; then
    log "wake failed: $(printf '%s' "$response" | head -c 300)"
    return 1
  fi
  return 0
}

if [ "$ONCE" = "1" ]; then
  wake_once
  exit $?
fi
sleep "$INITIAL_DELAY"
while true; do
  wake_once || true
  log "sleeping $INTERVAL seconds"
  sleep "$INTERVAL"
done
