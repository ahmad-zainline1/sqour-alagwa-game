#!/usr/bin/env bash
# Smoke test against a running local Worker:
#   npm run db:migrate:local && npx wrangler dev   (with DEV_ADMIN_LOGIN=<login> in .dev.vars)
#   npm run smoke
# Admin calls use the dev-only token "dev", honoured only on localhost when DEV_ADMIN_LOGIN is set.
set -u
API="${API:-http://127.0.0.1:8787}"
ORIGIN="http://localhost:3000"
PASS=0; FAIL=0
BODY=$(mktemp)

uuid() { python3 -c 'import uuid; print(uuid.uuid4())'; }
# jget <python expression over d>, e.g. jget "d['id']"
jget() { python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(eval(sys.argv[2]))' "$BODY" "$1"; }

# check <label> <expected status> <method> <path> [json body] [extra curl args...]
check() {
  local label=$1 want=$2 method=$3 path=$4 data=${5:-}
  shift 5 2>/dev/null || shift $#
  local args=(-s -o "$BODY" -w '%{http_code}' -X "$method" -H "Origin: $ORIGIN" "$@")
  [ -n "$data" ] && args+=(-H 'Content-Type: application/json' --data "$data")
  local got
  got=$(curl "${args[@]}" "$API$path")
  if [ "$got" = "$want" ]; then PASS=$((PASS+1)); printf '  ok   %-52s %s\n' "$label" "$got"
  else FAIL=$((FAIL+1)); printf '  FAIL %-52s want %s got %s: %s\n' "$label" "$want" "$got" "$(head -c 200 "$BODY")"; fi
}
ADMIN=(-H 'Authorization: Bearer dev')

P1=$(uuid); P2=$(uuid); P3=$(uuid); S="sess-$(uuid | cut -c1-8)"
NOW=$(($(date +%s) * 1000))
SUFFIX=$((RANDOM % 9000 + 1000))

echo "Push 1: statistics and Feedback"
check "health" 200 GET /v1/health ""
check "CORS preflight (allowed origin)" 204 OPTIONS /v1/events ""
check "disallowed origin is refused" 403 GET /v1/health "" -H 'Origin: https://evil.example'
check "events: happy batch" 204 POST /v1/events "{\"playerId\":\"$P1\",\"device\":\"phone\",\"appVersion\":\"1.4.0\",\"events\":[
  {\"name\":\"session_start\",\"ts\":$NOW,\"sessionId\":\"$S\"},
  {\"name\":\"stage_start\",\"ts\":$NOW,\"sessionId\":\"$S\",\"stageId\":31,\"props\":{\"fromCheckpoint\":false}},
  {\"name\":\"stage_fail\",\"ts\":$NOW,\"sessionId\":\"$S\",\"stageId\":31,\"props\":{\"failKind\":\"predator\",\"attemptsLeft\":4}},
  {\"name\":\"stage_win\",\"ts\":$NOW,\"sessionId\":\"$S\",\"stageId\":31,\"props\":{\"stars\":2,\"score\":1800,\"attemptsUsed\":2,\"timeSec\":61}},
  {\"name\":\"coins_earned\",\"ts\":$NOW,\"sessionId\":\"$S\",\"stageId\":31,\"props\":{\"amount\":75,\"pickups\":5}},
  {\"name\":\"upgrade_bought\",\"ts\":$NOW,\"sessionId\":\"$S\",\"props\":{\"upgrade\":\"engine\",\"level\":1,\"price\":120}},
  {\"name\":\"region_open\",\"ts\":$NOW,\"sessionId\":\"$S\",\"props\":{\"regionId\":6}},
  {\"name\":\"room_failed\",\"ts\":$NOW,\"sessionId\":\"$S\",\"props\":{\"reason\":\"ice\"}},
  {\"name\":\"client_error\",\"ts\":$NOW,\"sessionId\":\"$S\",\"props\":{\"message\":\"TypeError: x is undefined\",\"source\":\"window\"}},
  {\"name\":\"session_end\",\"ts\":$NOW,\"sessionId\":\"$S\",\"props\":{\"durationSec\":300}}]}"
check "events: text/plain body (sendBeacon)" 204 POST /v1/events "" -H 'Content-Type: text/plain' --data "{\"playerId\":\"$P2\",\"device\":\"desktop\",\"appVersion\":\"1.4.0\",\"events\":[{\"name\":\"session_start\",\"ts\":$NOW,\"sessionId\":\"$S\"}]}"
check "events: unknown event name" 400 POST /v1/events "{\"playerId\":\"$P1\",\"device\":\"phone\",\"appVersion\":\"1\",\"events\":[{\"name\":\"hack\",\"ts\":1,\"sessionId\":\"$S\"}]}"
check "events: bad playerId" 400 POST /v1/events "{\"playerId\":\"not-a-uuid\",\"device\":\"phone\",\"appVersion\":\"1\",\"events\":[{\"name\":\"session_start\",\"ts\":1,\"sessionId\":\"$S\"}]}"
check "events: empty array" 400 POST /v1/events "{\"playerId\":\"$P1\",\"device\":\"phone\",\"appVersion\":\"1\",\"events\":[]}"
check "events: nested prop value" 400 POST /v1/events "{\"playerId\":\"$P1\",\"device\":\"phone\",\"appVersion\":\"1\",\"events\":[{\"name\":\"session_start\",\"ts\":1,\"sessionId\":\"$S\",\"props\":{\"a\":{\"b\":1}}}]}"
check "events: malformed JSON" 400 POST /v1/events "{nope"
BIG=$(python3 -c 'print("x"*70000)')
check "events: body over 64 KB" 413 POST /v1/events "{\"pad\":\"$BIG\"}"
check "feedback: happy" 201 POST /v1/feedback "{\"playerId\":\"$P1\",\"rating\":4,\"comment\":\"  لعبة رائعة  \",\"stageId\":31,\"source\":\"after_win\",\"device\":\"phone\",\"appVersion\":\"1.4.0\"}"
FB_ID=$(jget "d['id']")
check "feedback: no comment" 201 POST /v1/feedback "{\"playerId\":\"$P2\",\"rating\":2,\"source\":\"menu\",\"device\":\"desktop\",\"appVersion\":\"1.4.0\"}"
check "feedback: rating 6" 400 POST /v1/feedback "{\"playerId\":\"$P1\",\"rating\":6,\"source\":\"menu\",\"device\":\"phone\",\"appVersion\":\"1\"}"
LONG=$(python3 -c 'print("a"*501)')
check "feedback: comment over 500" 400 POST /v1/feedback "{\"playerId\":\"$P1\",\"rating\":3,\"comment\":\"$LONG\",\"source\":\"menu\",\"device\":\"phone\",\"appVersion\":\"1\"}"
check "feedback: bad source" 400 POST /v1/feedback "{\"playerId\":\"$P1\",\"rating\":3,\"source\":\"popup\",\"device\":\"phone\",\"appVersion\":\"1\"}"

echo "Push 3: Registered Pilots and Coin Gifts"
NAME="صقر $SUFFIX"
check "register: happy (Arabic name)" 201 POST /v1/pilots/register "{\"playerId\":\"$P1\",\"pilotName\":\"  $NAME  \"}"
CODE=$(jget "d['pilotCode']")
echo "       Pilot Code: $CODE"
check "register: same device again" 409 POST /v1/pilots/register "{\"playerId\":\"$P1\",\"pilotName\":\"Other $SUFFIX\"}"
check "register: name taken (hamza variant)" 409 POST /v1/pilots/register "{\"playerId\":\"$P2\",\"pilotName\":\"صقر $SUFFIX\"}"
check "register: banned word" 400 POST /v1/pilots/register "{\"playerId\":\"$P2\",\"pilotName\":\"admin $SUFFIX\"}"
check "register: too short" 400 POST /v1/pilots/register "{\"playerId\":\"$P2\",\"pilotName\":\"a\"}"
check "register: punctuation" 400 POST /v1/pilots/register "{\"playerId\":\"$P2\",\"pilotName\":\"hi<script>\"}"
check "gifts: Registration Reward waiting" 200 GET "/v1/gifts?playerId=$P1" ""
GIFT_N=$(jget "d['gifts'].__len__()"); GIFT_AMT=$(jget "d['gifts'][0]['amount']"); GIFT_ID=$(jget "d['gifts'][0]['id']")
[ "$GIFT_N" = 1 ] && [ "$GIFT_AMT" = 120 ] && { PASS=$((PASS+1)); echo "  ok   one gift of 120 coins"; } || { FAIL=$((FAIL+1)); echo "  FAIL expected one 120 gift, got n=$GIFT_N amount=$GIFT_AMT"; }
check "gifts: unregistered player gets none" 200 GET "/v1/gifts?playerId=$P3" ""
check "gifts: bad playerId" 400 GET "/v1/gifts?playerId=x" ""
check "gifts/ack: other player can't ack" 204 POST /v1/gifts/ack "{\"playerId\":\"$P2\",\"giftIds\":[\"$GIFT_ID\"]}"
check "gifts: still waiting after foreign ack" 200 GET "/v1/gifts?playerId=$P1" ""
[ "$(jget "d['gifts'].__len__()")" = 1 ] && { PASS=$((PASS+1)); echo "  ok   foreign ack ignored"; } || { FAIL=$((FAIL+1)); echo "  FAIL foreign ack changed the gift"; }
check "gifts/ack: owner acks" 204 POST /v1/gifts/ack "{\"playerId\":\"$P1\",\"giftIds\":[\"$GIFT_ID\"]}"
check "gifts/ack: ack again (idempotent)" 204 POST /v1/gifts/ack "{\"playerId\":\"$P1\",\"giftIds\":[\"$GIFT_ID\"]}"
check "gifts: none left" 200 GET "/v1/gifts?playerId=$P1" ""
[ "$(jget "d['gifts'].__len__()")" = 0 ] && { PASS=$((PASS+1)); echo "  ok   gift received once"; } || { FAIL=$((FAIL+1)); echo "  FAIL gift still waiting"; }
check "restore: lowercase code moves Pilot" 200 POST /v1/pilots/restore "{\"playerId\":\"$P3\",\"pilotCode\":\" $(echo "$CODE" | tr 'A-Z' 'a-z') \"}"
check "restore: unknown code" 404 POST /v1/pilots/restore "{\"playerId\":\"$P3\",\"pilotCode\":\"FALCON-ZZZZ\"}"
check "restore: malformed code" 400 POST /v1/pilots/restore "{\"playerId\":\"$P3\",\"pilotCode\":\"???\"}"

echo "Push 2: Admin Dashboard"
check "admin/me without token" 401 GET /v1/admin/me ""
check "admin/me with fake GitHub token" 401 GET /v1/admin/me "" -H 'Authorization: Bearer ghp_definitelyNotARealToken000000000000'
check "admin/me with dev token" 200 GET /v1/admin/me "" "${ADMIN[@]}"
check "admin/stats 7d" 200 GET "/v1/admin/stats?range=7d" "" "${ADMIN[@]}"
python3 - "$BODY" <<'PY' && PASS=$((PASS+1)) || FAIL=$((FAIL+1))
import json, sys
d = json.load(open(sys.argv[1]))
t = d['totals']
s31 = next(s for s in d['stages'] if s['stageId'] == 31)
assert t['players'] >= 2 and t['sessions'] >= 2 and t['feedbackCount'] >= 2 and t['registeredPilots'] >= 1, t
assert s31['starts'] >= 1 and s31['wins'] >= 1 and s31['failsByKind']['predator'] >= 1 and s31['avgAttemptsToWin'], s31
assert len(d['daily']) == 7 and d['economy']['upgradesBought'].get('engine', 0) >= 1, d['economy']
assert d['twoPlayer']['roomsFailed'] >= 1 and any(e['message'].startswith('TypeError') for e in d['errors'])
assert any(r['regionId'] == 6 for r in d['regionsReached'])
print('  ok   stats content (players, stage 31 funnel, economy, errors, regions)')
PY
check "admin/stats all" 200 GET "/v1/admin/stats?range=all" "" "${ADMIN[@]}"
check "admin/stats bad range" 400 GET "/v1/admin/stats?range=year" "" "${ADMIN[@]}"
check "admin/feedback open" 200 GET "/v1/admin/feedback?status=open" "" "${ADMIN[@]}"
check "admin/feedback filter minRating=4" 200 GET "/v1/admin/feedback?status=all&minRating=4&stageId=31" "" "${ADMIN[@]}"
check "admin/feedback mark handled" 200 PATCH "/v1/admin/feedback/$FB_ID" '{"handled":true}' "${ADMIN[@]}"
[ "$(jget "d['handledAt'] is not None")" = True ] && { PASS=$((PASS+1)); echo "  ok   handledAt set"; } || { FAIL=$((FAIL+1)); echo "  FAIL handledAt not set"; }
check "admin/feedback unknown id" 404 PATCH "/v1/admin/feedback/99999999" '{"handled":true}' "${ADMIN[@]}"
check "admin/feedback bad body" 400 PATCH "/v1/admin/feedback/$FB_ID" '{"handled":"yes"}' "${ADMIN[@]}"
check "admin/feedback without token" 401 GET "/v1/admin/feedback" ""
check "admin/pilots search" 200 GET "/v1/admin/pilots?q=$(python3 -c "import urllib.parse; print(urllib.parse.quote('صقر'))")" "" "${ADMIN[@]}"
[ "$(jget "'$NAME' in [i['pilotName'] for i in d['items']]")" = True ] && { PASS=$((PASS+1)); echo "  ok   pilot found by search"; } || { FAIL=$((FAIL+1)); echo "  FAIL pilot not in search"; }
check "admin/gifts: gift 50 coins" 201 POST /v1/admin/gifts "{\"pilotName\":\"$NAME\",\"amount\":50,\"message\":\"شكراً على رأيك!\"}" "${ADMIN[@]}"
check "admin/gifts: amount 0" 400 POST /v1/admin/gifts "{\"pilotName\":\"$NAME\",\"amount\":0,\"message\":\"x\"}" "${ADMIN[@]}"
check "admin/gifts: unknown pilot" 404 POST /v1/admin/gifts "{\"pilotName\":\"nobody $SUFFIX\",\"amount\":5,\"message\":\"x\"}" "${ADMIN[@]}"
check "admin/gifts: without token" 401 POST /v1/admin/gifts "{\"pilotName\":\"$NAME\",\"amount\":5,\"message\":\"x\"}"
check "gifts: restored device sees Admin gift" 200 GET "/v1/gifts?playerId=$P3" ""
[ "$(jget "[g['kind'] for g in d['gifts']]")" = "['admin']" ] && { PASS=$((PASS+1)); echo "  ok   admin gift delivered to the restored device"; } || { FAIL=$((FAIL+1)); echo "  FAIL admin gift not delivered"; }
check "unknown route" 404 GET /v1/nope ""

echo "Cron: daily rollup"
check "trigger scheduled handler" 200 GET "/cdn-cgi/handler/scheduled" ""

rm -f "$BODY"
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
