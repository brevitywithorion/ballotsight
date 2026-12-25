#!/usr/bin/env node
/**
 * BallotSight live smoke test.
 * Usage: node scripts/live-smoke.mjs [baseUrl]
 * Default baseUrl: https://ballotsight.ahflipper.workers.dev
 * Exit code 0 = every check passed.
 */

const base = (process.argv[2] || process.env.BALLOTSIGHT_URL || "https://ballotsight.ahflipper.workers.dev").replace(/\/+$/, "");
const results = [];

function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

async function call(path, init) {
  const res = await fetch(base + path, { ...init, signal: AbortSignal.timeout(60_000) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { res, text, json };
}

const postJson = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function securityHeadersOk(res) {
  return (
    res.headers.get("x-content-type-options") === "nosniff" &&
    res.headers.get("referrer-policy") === "strict-origin-when-cross-origin" &&
    res.headers.get("x-frame-options") === "SAMEORIGIN"
  );
}

console.log(`BallotSight live smoke → ${base}\n`);

// Landing page + media
{
  const { res, text } = await call("/");
  check("GET / returns 200 HTML", res.status === 200 && text.includes("BallotSight"), `HTTP ${res.status}`);
  check("GET / sends security headers", securityHeadersOk(res));
}
for (const media of ["/media/ballotsight-sample-30s.mp4", "/media/la-test-deck-discrepancy.mp4", "/media/deck-b-ballot-03.png", "/media/deck-b-ballot-05.png", "/media/tape-discrepancy.png", "/media/tape-clean.png", "/media/benchmark-cases.json"]) {
  const res = await fetch(base + media, { method: "HEAD", signal: AbortSignal.timeout(30_000) });
  check(`HEAD ${media}`, res.status === 200, `HTTP ${res.status} ${res.headers.get("content-type") ?? ""}`);
}

// Health + provider modes
let health = null;
{
  const { res, json } = await call("/api/health");
  health = json;
  check("GET /api/health returns 200 ok", res.status === 200 && json?.ok === true, `HTTP ${res.status}`);
  check("GET /api/health cache-control no-store", (res.headers.get("cache-control") ?? "").includes("no-store"));
  check("GET /api/health security headers", securityHeadersOk(res));
  check(
    "Nebius direct endpoint + model",
    json?.nebius?.endpoint === "https://api.tokenfactory.nebius.com/v1/chat/completions" && json?.nebius?.model === "nvidia/Nemotron-3.5-Super-VL",
    `${json?.nebius?.model} @ ${json?.nebius?.endpoint}`
  );
  console.log(`\nProvider modes:`);
  console.log(`  Nebius Token Factory : ${json?.nebius?.mode}  (NEBIUS_API_KEY ${json?.nebius?.configured ? "ACTIVE" : "not set → deterministic replay"})`);
  console.log(`  Tavily               : ${json?.tavily?.mode}  (TAVILY_API_KEY ${json?.tavily?.configured ? "ACTIVE" : "not set → cached citations"})`);
  console.log(`  Composio             : ${json?.composio?.mode}  (COMPOSIO_API_KEY ${json?.composio?.configured ? "ACTIVE" : "not set → preview draft"})\n`);
}

// Deck B — planted discrepancies
{
  const { res, json } = await call("/api/audit", postJson({ deckId: "planted-discrepancy-2026", jurisdiction: "Texas" }));
  const r = json?.report;
  check("POST /api/audit Deck B returns 200", res.status === 200, `HTTP ${res.status}`);
  check("Deck B precinct is Bexar Test Precinct 042", r?.precinct === "Bexar Test Precinct 042", r?.precinct);
  check("Deck B has 6 ballots", r?.totalBallotsAudited === 6, String(r?.totalBallotsAudited));
  check("Deck B tape checksum F2A4-B8F2", r?.tapeChecksum === "F2A4-B8F2", r?.tapeChecksum);
  check("Deck B verdict DISCREPANCY_FOUND with 2 discrepancies", r?.overallStatus === "DISCREPANCY_FOUND" && r?.totalDiscrepancies === 2, `${r?.overallStatus} / ${r?.totalDiscrepancies}`);
  const prop = r?.discrepancies?.find((d) => d.contestId === "prop_a");
  const clerk = r?.discrepancies?.find((d) => d.contestId === "county_clerk");
  check("Ballot #3 @ 00:06.0 Proposition A FOR vs tape AGAINST", prop?.ballotNumber === 3 && prop?.timestampLabel === "00:06.0" && prop?.expectedMark === "FOR" && prop?.tapeReported === "AGAINST", `${prop?.ballotId} ${prop?.timestampLabel}`);
  check("Ballot #5 @ 00:10.8 County Clerk MARIA VASQUEZ vs tape Undervote", clerk?.ballotNumber === 5 && clerk?.timestampLabel === "00:10.8" && clerk?.expectedMark === "MARIA VASQUEZ" && /Undervote/.test(clerk?.tapeReported ?? ""), `${clerk?.ballotId} ${clerk?.timestampLabel}`);
  const propC = r?.contests?.find((c) => c.contestId === "prop_a");
  const clerkC = r?.contests?.find((c) => c.contestId === "county_clerk");
  const pf = propC?.options?.find((o) => o.optionId === "for");
  const pa = propC?.options?.find((o) => o.optionId === "against");
  const cv = clerkC?.options?.find((o) => o.optionId === "vasquez");
  check("Prop A math: hand FOR 3 / AGAINST 3, tape FOR 2 / AGAINST 4", pf?.independentCount === 3 && pf?.tapeCount === 2 && pa?.independentCount === 3 && pa?.tapeCount === 4);
  check("County Clerk math: hand VASQUEZ 4 / undervotes 0, tape VASQUEZ 3 / undervotes 1", cv?.independentCount === 4 && cv?.tapeCount === 3 && clerkC?.independentUndervotes === 0 && clerkC?.tapeUndervotes === 1);
  check("Deck B vision mode reported", typeof json?.vision?.mode === "string", `vision=${json?.vision?.mode}; tavily=${json?.citations?.mode}`);
  if (health?.nebius?.configured) {
    check("NEBIUS_API_KEY active → live Nemotron inference on Deck B", json?.vision?.mode === "live", json?.vision?.note);
  }
  if (health?.tavily?.configured) {
    check("TAVILY_API_KEY active → live citations", json?.citations?.mode === "live", json?.citations?.note);
  }
}

// Deck A — clean control
{
  const { res, json } = await call("/api/audit", postJson({ deckId: "clean-control-2026", jurisdiction: "Texas" }));
  const r = json?.report;
  check("POST /api/audit Deck A returns 200", res.status === 200, `HTTP ${res.status}`);
  check("Deck A tape checksum 654D-E1C8", r?.tapeChecksum === "654D-E1C8", r?.tapeChecksum);
  check("Deck A verdict PASS with 0 discrepancies", r?.overallStatus === "PASS" && r?.totalDiscrepancies === 0 && r?.totalBallotsAudited === 6, `${r?.overallStatus} / ${r?.totalDiscrepancies}`);
}

// Checklist gate
{
  const draft = {
    auditId: "smoke-test",
    deckName: "Planted Discrepancy Deck — 2 Mismatched Marks Caught",
    precinct: "Bexar Test Precinct 042",
    jurisdiction: "Texas",
    overallStatus: "DISCREPANCY_FOUND",
    totalDiscrepancies: 2,
    auditHashSha256: "smoke",
    reviewerName: "Smoke Test",
    discrepancySummaries: ["[00:06.0] Deck B · Ballot #3 PROPOSITION A"],
  };
  const denied = await call("/api/checklist", postJson({ ...draft, humanApproved: false }));
  check("POST /api/checklist without human approval → 400", denied.res.status === 400, `HTTP ${denied.res.status}`);
  const ok = await call("/api/checklist", postJson({ ...draft, humanApproved: true }));
  check("POST /api/checklist with human approval → 200 draft-only", ok.res.status === 200 && ok.json?.draftOnly === true, `HTTP ${ok.res.status}; mode=${ok.json?.mode}`);
  if (health?.composio?.configured) {
    check("COMPOSIO_API_KEY active → live draft", ok.json?.mode === "live", ok.json?.note);
  }
}

// Guards
{
  const m = await call("/api/audit", { method: "GET" });
  check("GET /api/audit → 405", m.res.status === 405, `HTTP ${m.res.status}`);
  const bad = await call("/api/audit", { method: "POST", headers: { "content-type": "application/json" }, body: "{bad" });
  check("POST /api/audit malformed JSON → 400", bad.res.status === 400, `HTTP ${bad.res.status}`);
  const unknown = await call("/api/audit", postJson({ deckId: "does-not-exist" }));
  check("POST /api/audit unknown deckId → 400", unknown.res.status === 400, `HTTP ${unknown.res.status}`);
  const big = await call("/api/audit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pad: "x".repeat(2 * 1024 * 1024 + 100) }) });
  check("POST /api/audit body > 2 MiB → 413", big.res.status === 413, `HTTP ${big.res.status}`);
  const nf = await call("/api/does-not-exist");
  check("GET /api/does-not-exist → 404", nf.res.status === 404, `HTTP ${nf.res.status}`);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length === 0 ? 0 : 1);
