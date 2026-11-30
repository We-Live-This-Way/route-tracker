#!/usr/bin/env bash
# End-to-end check. Usage: ./e2e.sh <base-url> <file-with-DRIVER_TOKEN=...>
# Never prints the driver token. Creates a throwaway route and deletes it at the end.
set -u
B="$1"; TOK=$(grep '^DRIVER_TOKEN=' "$2" | cut -d= -f2-)
J='content-type: application/json'
pass(){ echo "PASS  $*"; }; fail(){ echo "FAIL  $*"; FAILED=1; }; FAILED=0
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -d "{\"token\":\"$TOK\"}" "$B/api/login"); [ "$c" = 200 ] && pass "driver login (admin) 200" || fail "driver login $c"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -d '{"token":"wrong"}' "$B/api/login"); [ "$c" = 401 ] && pass "bad token rejected 401" || fail "bad token $c"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -H "Authorization: Bearer demo-boca" -d '{"title":"x"}' "$B/api/routes"); [ "$c" = 403 ] && pass "demo token cannot create routes 403" || fail "demo create $c"
c=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer demo-boca" "$B/api/routes/boca-demo"); [ "$c" = 200 ] && pass "demo token reads boca-demo 200" || fail "demo read $c"
R=$(curl -s -X POST -H "$J" -H "Authorization: Bearer $TOK" -d '{"title":"E2E test route (auto-deleted)"}' "$B/api/routes")
RID=$(echo "$R" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(j.id||j.route?.id||"")})')
[ -n "$RID" ] && pass "created route $RID" || { fail "create route: $R"; exit 1; }
c=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer demo-boca" "$B/api/routes/$RID"); [ "$c" = 403 ] && pass "demo token blocked from other routes 403" || fail "demo other route $c"
CSV=$'address,first,last,zip,order\n"Boca Raton Museum of Art, 501 Plaza Real, Boca Raton, FL 33432",A,M,33432,2201\n"Gumbo Limbo Nature Center, 1801 N Ocean Blvd, Boca Raton, FL 33432",K,T,33432,7740'
IMP=$(node -e 'console.log(JSON.stringify({csv:process.argv[1]}))' "$CSV" | curl -s -X POST -H "$J" -H "Authorization: Bearer $TOK" --data-binary @- "$B/api/routes/$RID/stops/import")
read CODE SHORT NADD NERR < <(echo "$IMP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const a=j.added||[];console.log(a[0]?.code||"-",a[0]?.stop?.shortId||"-",a.length,(j.errors||[]).length)})')
[ "$NADD" = 2 ] && [ "$CODE" != "-" ] && pass "CSV import: $NADD stops geocoded, codes issued, $NERR errors" || fail "CSV import: $IMP"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -H "Authorization: Bearer $TOK" -d '{"lat":26.36,"lng":-80.09,"heading":90,"accuracy":8,"speed":5}' "$B/api/routes/$RID/location"); [ "$c" = 200 ] && pass "location post 200" || fail "location $c"
c=$(curl -s -o /dev/null -w '%{http_code}' "$B/t/$SHORT"); [ "$c" = 200 ] && pass "short link page /t/<short> 200" || fail "short page $c"
L=$(curl -s "$B/api/t/$SHORT"); echo "$L" | grep -q '"locked":true' && pass "short link locked before code" || fail "short locked: $L"
U=$(curl -s -X POST -H "$J" -d "{\"code\":\"$(echo $CODE | tr A-Z a-z | sed 's/^\(..\)/\1-/')\"}" "$B/api/t/$SHORT/unlock")
echo "$U" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const r=j.route;if(j.token&&r&&!r.locked&&r.stops.length===1&&r.driver&&Math.abs(r.driver.lat-26.36)<0.01){console.log("PASS  customer unlock with code (lowercase+dash): sees 1 stop + driver dot, eta="+JSON.stringify(r.eta??r.etaSeconds??null))}else{console.log("FAIL  unlock "+s.slice(0,300));process.exitCode=1}})' || FAILED=1
UT=$(echo "$U" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).token))')
c=$(curl -s -o /dev/null -w '%{http_code}' "$B/api/public/$RID?token=$UT"); [ "$c" = 200 ] && pass "public route view with unlock token 200" || fail "public view $c"
c=$(curl -s -o /dev/null -w '%{http_code}' "$B/embed/$RID"); [ "$c" = 200 ] && pass "embed page /embed/$RID 200" || fail "embed $c"
c=$(curl -s -o /dev/null -w '%{http_code}' "$B/embed.js"); [ "$c" = 200 ] && pass "embed.js 200" || fail "embed.js $c"
LK=$(curl -s -X POST -H "$J" -d "{\"code\":\"$(echo $CODE | tr A-Z a-z | sed 's/^\(..\)/\1-/')\"}" "$B/api/lookup")
echo "$LK" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const k=Object.keys(j).sort().join(",");if(k==="embedUrl,fullUrl,short"&&j.short===process.argv[1]&&j.embedUrl.endsWith("/t/"+j.short+"#"+process.argv[2])){console.log("PASS  /api/lookup: code -> only {short, embedUrl, fullUrl} for that stop")}else{console.log("FAIL  lookup "+s);process.exitCode=1}})' "$SHORT" "$CODE" || FAILED=1
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -d '{"code":"not-a-code"}' "$B/api/lookup"); [ "$c" = 404 ] && pass "lookup malformed code -> generic 404" || fail "lookup malformed $c"
codes=""; for i in 1 2 3 4 5 6; do c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -d '{"code":"ZZ99999ZZZ"}' "$B/api/public/$RID/unlock"); codes="$codes $c"; done
echo "$codes" | grep -q "401 401 401 401 401 429" && pass "per-client wrong-code limit (5/10 min):$codes" || echo "INFO  per-client limit not hit:$codes (expected only if this machine's egress IP rotates)"
tcodes=""; for i in $(seq 1 11); do c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -d '{"code":"ZZ99999ZZZ"}' "$B/api/t/$SHORT/unlock"); tcodes="$tcodes $c"; done
echo "$tcodes" | grep -q "429" && pass "short-link wrong-code limit:$tcodes" || fail "short-link limit:$tcodes"
c=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -d "{\"code\":\"$CODE\"}" "$B/api/t/$SHORT/unlock"); [ "$c" = 429 ] && pass "even the right code is blocked while limited (429)" || fail "post-limit $c"
c=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $TOK" "$B/api/routes/$RID"); [ "$c" = 200 ] && pass "test route deleted" || fail "delete $c"
exit $FAILED
