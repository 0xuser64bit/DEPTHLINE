#!/usr/bin/env bash
# DEPTHLINE end-to-end acceptance smoke (docs §12 scenario) — run against a
# running instance: BASE=http://localhost:3111 ./scripts/e2e-smoke.sh
set -euo pipefail

BASE="${BASE:-http://localhost:3111}"
MINT="${1:-74SBV4zDXxTRgv1pEMoECskKBkZHc2yGPnc7GYVepump}" # swarms (long-tail)
USDC="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
DEBT="${2:-$USDC}"

say() { printf "\n== %s\n" "$*"; }

say "1. invalid address → 400"
code=$(curl -s -o /tmp/e2e1.json -w "%{http_code}" "$BASE/api/mint/notarealaddress")
grep -q '"code":"invalid_address"' /tmp/e2e1.json && echo "ok: rejected ($code)" || { cat /tmp/e2e1.json; exit 1; }

say "2. unknown mint → 404"
code=$(curl -s -o /tmp/e2e2.json -w "%{http_code}" "$BASE/api/mint/4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4")
grep -q '"code":"not_found"' /tmp/e2e2.json && echo "ok: not found ($code)" || { cat /tmp/e2e2.json; exit 1; }

say "3. verify mint (onchain facts)"
curl -sf "$BASE/api/mint/$MINT" > /tmp/e2e3.json
python3 - <<'EOF'
import json
d = json.load(open("/tmp/e2e3.json"))["data"]
assert d["mint"]["exists"] and d["mint"]["decimals"] >= 0
assert d["mint"]["provenance"]["kind"] == "onchain"
print("ok:", d["token"]["symbol"], "decimals", d["mint"]["decimals"], "freeze", d["mint"]["freezeAuthority"])
EOF

say "4. market structure (pools + ohlcv)"
curl -sf "$BASE/api/market/$MINT?ohlcv=1" > /tmp/e2e4.json
python3 - <<'EOF'
import json
d = json.load(open("/tmp/e2e4.json"))["data"]
m = d["market"]
print("ok: pools", len(m["pools"]), "reserve", round(m["totalReserveUsd"]), "vol", m["volatility"]["annualizedParkinson"], "gaps", m["dataGaps"])
EOF

say "5. quote ladder (streaming, real quotes)"
cat > /tmp/e2e5-body.json <<EOF
{"collateralMint":"$MINT","debtMint":"$DEBT","exposureUsd":5000,"impactConstraintPct":5,"ladderUsd":[500,5000,20000],"slippageBps":50,"engines":["onchain-dex"]}
EOF
curl -sf -N -m 120 -X POST "$BASE/api/ladder" -H "content-type: application/json" -d @/tmp/e2e5-body.json > /tmp/e2e5.ndjson
python3 - <<'EOF'
import json
rows, prices, caps = [], None, []
for line in open("/tmp/e2e5.ndjson"):
    e = json.loads(line)
    if e["type"] == "row": rows.append(e["row"])
    elif e["type"] == "price": prices = (e["collateral"], e["debt"])
    elif e["type"] == "capacity": caps.append(e["capacity"])
assert prices is not None, "reference prices missing"
quoted = [r for r in rows if r["status"] == "quoted"]
assert quoted, "no quotes succeeded"
for r in quoted:
    assert abs(r["referenceOutputUsd"] - r["inputUsd"]) < 1e-6
print("ok: rows", len(rows), "quoted", len(quoted), "maxPass", caps[-1]["maxObservedPassingUsd"])
EOF

say "6. report assembly + fetch (share link)"
python3 - <<'EOF'
import json
rows = []
for line in open("/tmp/e2e5.ndjson"):
    e = json.loads(line)
    if e["type"] == "row":
        r = e["row"]
        rows.append({
            "sizeUsd": r["sizeUsd"], "engine": r["engine"], "status": r["status"],
            "inputRaw": r["inputRaw"], "outRaw": r.get("outRaw"),
            "priceImpactPct": r.get("apiPriceImpactPct"), "legs": r.get("legs", []),
            "quoteAt": r["quoteAt"], "error": r.get("error"),
        })
json.dump(rows, open("/tmp/e2e6-quotes.json", "w"))
EOF
python3 - <<EOF
import json
prices = []
for line in open("/tmp/e2e5.ndjson"):
    e = json.loads(line)
    if e["type"] == "price":
        prices = [e["collateral"], e["debt"]]
json.dump(prices, open("/tmp/e2e6-prices.json", "w"))
EOF
python3 - <<EOF
import json
m = json.load(open("/tmp/e2e3.json"))["data"]
body = {
    "scenario": json.load(open("/tmp/e2e5-body.json")),
    "mint": m["mint"],
    "token": m["token"],
    "market": None,
    "concentration": None,
    "prices": json.load(open("/tmp/e2e6-prices.json")),
    "rawQuotes": json.load(open("/tmp/e2e6-quotes.json")),
}
json.dump(body, open("/tmp/e2e6-body.json", "w"))
EOF
curl -sf -X POST "$BASE/api/report" -H "content-type: application/json" -d @/tmp/e2e6-body.json > /tmp/e2e6.json
RID=$(python3 -c 'import json; print(json.load(open("/tmp/e2e6.json"))["data"]["id"])')
curl -sf "$BASE/api/report?id=$RID" > /tmp/e2e7.json
python3 - <<'EOF'
import json
r = json.load(open("/tmp/e2e7.json"))["data"]["report"]
assert r["verdict"] in {"capacity_sufficient","capacity_partial","capacity_insufficient","capacity_unknown","no_executable_route","insufficient_data"}
assert r["capacity"]["rows"], "capacity rows missing"
print("ok: verdict", r["verdict"], "| findings", len(r["findings"]), "| completeness", r["dataCompleteness"]["present"])
EOF

say "ACCEPTANCE: all steps passed"
