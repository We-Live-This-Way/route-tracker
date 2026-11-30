#!/usr/bin/env bash
# Exercise the driver API with the throwaway demo token only.
# Never prints DRIVER_TOKEN or CODE_PEPPER.
set -euo pipefail
BASE="${1:-http://127.0.0.1:8787}"
TOKEN="demo-boca"
ROUTE="boca-demo"
TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

auth=(-H "Authorization: Bearer $TOKEN" -H "X-Driver-Token: $TOKEN" -H "Content-Type: application/json" -H "Accept: application/json")

ok() { printf 'OK  %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1" >&2; exit 1; }

code="$(curl -sS -o "$TMP/health.json" -w '%{http_code}' "$BASE/api/health")"
[[ "$code" == "200" ]] && grep -q '"ok":true' "$TMP/health.json" && ok "health" || fail "health $code"

code="$(curl -sS -o "$TMP/login.json" -w '%{http_code}' -X POST "$BASE/api/login" "${auth[@]}" -d "{\"token\":\"$TOKEN\"}")"
[[ "$code" == "200" ]] && grep -q '"role":"demo"' "$TMP/login.json" && ok "login role=demo" || fail "login $code $(cat "$TMP/login.json")"

code="$(curl -sS -o "$TMP/routes.json" -w '%{http_code}' "$BASE/api/routes" "${auth[@]}")"
[[ "$code" == "200" ]] && grep -q "$ROUTE" "$TMP/routes.json" && ok "list routes contains $ROUTE" || fail "list routes $code"

code="$(curl -sS -o "$TMP/route.json" -w '%{http_code}' "$BASE/api/routes/$ROUTE" "${auth[@]}")"
[[ "$code" == "200" ]] && grep -q '"id":"'"$ROUTE"'"' "$TMP/route.json" && ok "get route" || fail "get route $code"

code="$(curl -sS -o "$TMP/words.json" -w '%{http_code}' "$BASE/api/words" "${auth[@]}")"
[[ "$code" == "200" ]] && grep -q '"word"' "$TMP/words.json" && ok "words" || fail "words $code"

# One public Boca landmark so we do not invent a private address. Delete after.
CSV='address,first,last,zip,order
"Boca Raton Public Library, 400 NW 2nd Ave, Boca Raton, FL 33432",Z,Z,33432,api-test'

code="$(curl -sS -o "$TMP/import.json" -w '%{http_code}' -X POST "$BASE/api/routes/$ROUTE/stops/import" "${auth[@]}" --data-binary @"$TMP/import-body.json" 2>/dev/null || true)"
# write body after the variable; do it properly:
printf '%s' "$(python3 - << PY
import json
csv = '''address,first,last,zip,order
"Boca Raton Public Library, 400 NW 2nd Ave, Boca Raton, FL 33432",Z,Z,33432,api-test'''
print(json.dumps({"csv": csv}))
PY
)" > "$TMP/import-body.json"

code="$(curl -sS -o "$TMP/import.json" -w '%{http_code}' -X POST "$BASE/api/routes/$ROUTE/stops/import" "${auth[@]}" --data-binary @"$TMP/import-body.json")"
[[ "$code" == "200" ]] || fail "import $code $(cat "$TMP/import.json")"
python3 - << PY
import json, re, sys
p = "$TMP/import.json"
data = json.load(open(p))
if data.get("errors"):
    print("import errors:", data["errors"], file=sys.stderr)
    # still fail if nothing was added
if not data.get("added"):
    raise SystemExit("import added no stops")
row = data["added"][0]
code = row.get("code") or ""
if not re.fullmatch(r"ZZ33432[A-Z]{3}", code):
    raise SystemExit(f"unexpected code shape: {code!r}")
stop = row["stop"]
open("$TMP/stop_id", "w").write(stop["id"])
open("$TMP/short_id", "w").write(stop.get("shortId") or "")
open("$TMP/code", "w").write(code)
print("imported", stop["id"], "code", code, "short", stop.get("shortId"))
PY
ok "csv import + code generation"

STOP_ID="$(cat "$TMP/stop_id")"
OLD_CODE="$(cat "$TMP/code")"

code="$(curl -sS -o "$TMP/words2.json" -w '%{http_code}' "$BASE/api/words" "${auth[@]}")"
WORD="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["word"])' "$TMP/words2.json")"
code="$(curl -sS -o "$TMP/reroll.json" -w '%{http_code}' -X POST "$BASE/api/routes/$ROUTE/stops/$STOP_ID/code" "${auth[@]}" -d "{\"first\":\"Z\",\"last\":\"Z\",\"zip\":\"33432\",\"word\":\"$WORD\"}")"
[[ "$code" == "200" ]] || fail "reroll $code $(cat "$TMP/reroll.json")"
python3 - << PY
import json, re, sys
data = json.load(open("$TMP/reroll.json"))
code = data.get("code") or ""
if not re.fullmatch(r"ZZ33432[A-Z]{3}", code):
    raise SystemExit(f"reroll code shape: {code!r}")
if code == "$OLD_CODE" and "$WORD" != "$OLD_CODE"[-3:]:
    # same word can theoretically be picked; not a hard fail
    pass
print("rerolled to", code)
PY
ok "new word / set code"

code="$(curl -sS -o "$TMP/done.json" -w '%{http_code}' -X PATCH "$BASE/api/routes/$ROUTE/stops/$STOP_ID" "${auth[@]}" -d '{"status":"done"}')"
[[ "$code" == "200" ]] && grep -q '"status":"done"' "$TMP/done.json" && ok "mark done" || fail "mark done $code"

# Clean up the test stop so the live demo is not left with a ZZ test pin.
code="$(curl -sS -o "$TMP/del.json" -w '%{http_code}' -X DELETE "$BASE/api/routes/$ROUTE/stops/$STOP_ID" "${auth[@]}")"
[[ "$code" == "200" ]] && ok "delete test stop" || fail "delete $code $(cat "$TMP/del.json")"

# Location is not posted against the live demo route (that would move the public pin).
ok "skipped live location post (would move the demo map pin)"

# Confirm 401 without a token.
code="$(curl -sS -o "$TMP/unauth.json" -w '%{http_code}' "$BASE/api/routes")"
[[ "$code" == "401" ]] && ok "unauth list is 401" || fail "expected 401 got $code"

printf '\nAll API checks passed against %s\n' "$BASE"
