import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { MAX_BODY_BYTES } from "../worker/index";

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://ballotsight.test${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

function expectSecurityHeaders(res: Response) {
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BallotSight Cloudflare Worker API", () => {
  it("GET /api/health reports direct Nebius config, demo modes, benchmark checksums and security headers", async () => {
    const res = await worker.fetch(new Request("https://ballotsight.test/api/health"), {});
    expect(res.status).toBe(200);
    expectSecurityHeaders(res);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as any;
    expect(body.ok).toBe(true);
    expect(body.nebius.endpoint).toBe("https://api.tokenfactory.nebius.com/v1/chat/completions");
    expect(body.nebius.model).toBe("nvidia/Nemotron-3.5-Super-VL");
    expect(body.nebius.mode).toBe("demo-replay");
    expect(body.nebius.configured).toBe(false);
    expect(body.benchmark.precinct).toBe("Bexar Test Precinct 042");
    expect(body.benchmark.decks.map((d: any) => d.tapeChecksum).sort()).toEqual(["654D-E1C8", "F2A4-B8F2"]);
  });

  it("GET /api/decks returns both aligned Bexar decks", async () => {
    const res = await worker.fetch(new Request("https://ballotsight.test/api/decks"), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.decks.map((d: any) => d.id)).toEqual(["planted-discrepancy-2026", "clean-control-2026"]);
    expect(body.decks.every((d: any) => d.ballotCount === 6 && d.precinct === "Bexar Test Precinct 042")).toBe(true);
  });

  it("POST /api/audit on Deck B returns the exact planted discrepancy math and evidence", async () => {
    const res = await worker.fetch(post("/api/audit", { deckId: "planted-discrepancy-2026", jurisdiction: "Texas" }), {});
    expect(res.status).toBe(200);
    expectSecurityHeaders(res);
    const body = (await res.json()) as any;
    expect(body.report.overallStatus).toBe("DISCREPANCY_FOUND");
    expect(body.report.totalDiscrepancies).toBe(2);
    expect(body.report.precinct).toBe("Bexar Test Precinct 042");
    expect(body.report.tapeChecksum).toBe("F2A4-B8F2");
    expect(body.report.discrepancies.map((d: any) => [d.ballotNumber, d.timestampLabel])).toEqual([
      [5, "00:10.8"],
      [3, "00:06.0"],
    ]);
    expect(body.deckEvidence.ballotImages).toHaveLength(6);
    expect(body.vision.mode).toBe("demo-replay");
    expect(body.citations.items.length).toBeGreaterThan(0);
  });

  it("POST /api/audit on Deck A passes with 0 discrepancies", async () => {
    const res = await worker.fetch(post("/api/audit", { deckId: "clean-control-2026" }), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.report.overallStatus).toBe("PASS");
    expect(body.report.totalDiscrepancies).toBe(0);
    expect(body.report.tapeChecksum).toBe("654D-E1C8");
  });

  it("POST /api/audit custom tape totals are compared in aggregate", async () => {
    const decks = (await (await worker.fetch(new Request("https://ballotsight.test/api/decks"), {})).json()) as any;
    const deckB = decks.decks.find((d: any) => d.id === "planted-discrepancy-2026");
    const customTape = deckB.printedTape.map((row: any) =>
      row.contestId === "prop_a" ? { ...row, optionCounts: { for: 3, against: 3 } } : row
    );
    const res = await worker.fetch(
      post("/api/audit", { deckId: "custom-upload", customBallots: deckB.ballots, customTape }),
      {}
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.report.totalDiscrepancies).toBe(1);
    expect(body.report.discrepancies[0].contestId).toBe("county_clerk");
    expect(body.report.discrepancies[0].category).toBe("TAPE_TOTAL_MISMATCH");
  });

  it("rejects unknown deckId, malformed JSON, non-object JSON and wrong content type with 400/415", async () => {
    expect((await worker.fetch(post("/api/audit", { deckId: "nope" }), {})).status).toBe(400);
    expect((await worker.fetch(post("/api/audit", "{not json"), {})).status).toBe(400);
    expect((await worker.fetch(post("/api/audit", "[1,2]"), {})).status).toBe(400);
    const wrongType = await worker.fetch(
      new Request("https://ballotsight.test/api/audit", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" }),
      {}
    );
    expect(wrongType.status).toBe(415);
    expect((await worker.fetch(post("/api/audit", { deckId: "custom-upload", customBallots: [] }), {})).status).toBe(400);
  });

  it("returns 413 when the JSON body exceeds the 2 MiB cap (declared and streamed)", async () => {
    const big = JSON.stringify({ deckId: "clean-control-2026", pad: "x".repeat(MAX_BODY_BYTES + 10) });
    const declared = await worker.fetch(post("/api/audit", big), {});
    expect(declared.status).toBe(413);

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const chunk = new TextEncoder().encode("x".repeat(1024 * 1024));
        controller.enqueue(chunk);
        controller.enqueue(chunk);
        controller.enqueue(chunk);
        controller.close();
      },
    });
    const streamed = await worker.fetch(
      new Request("https://ballotsight.test/api/checklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: stream,
        // @ts-expect-error duplex is required by undici for stream bodies
        duplex: "half",
      }),
      {}
    );
    expect(streamed.status).toBe(413);
  });

  it("returns 405 with Allow header for unsupported methods and 404 for unknown API paths", async () => {
    const getAudit = await worker.fetch(new Request("https://ballotsight.test/api/audit"), {});
    expect(getAudit.status).toBe(405);
    expect(getAudit.headers.get("allow")).toBe("POST");
    expectSecurityHeaders(getAudit);
    expect((await worker.fetch(post("/api/health", {}), {})).status).toBe(405);
    expect((await worker.fetch(post("/api/decks", {}), {})).status).toBe(405);
    expect((await worker.fetch(new Request("https://ballotsight.test/api/checklist"), {})).status).toBe(405);
    expect((await worker.fetch(new Request("https://ballotsight.test/api/unknown"), {})).status).toBe(404);
  });

  it("POST /api/checklist enforces humanApproved=true gate before creating draft", async () => {
    const base = {
      auditId: "bs-test",
      deckName: "Planted Discrepancy Deck — 2 Mismatched Marks Caught",
      precinct: "Bexar Test Precinct 042",
      jurisdiction: "Texas",
      overallStatus: "DISCREPANCY_FOUND",
      totalDiscrepancies: 2,
      auditHashSha256: "abc123",
      reviewerName: "L&A Observer",
      discrepancySummaries: ["[00:06.0] Deck B · Ballot #3 (PROPOSITION A): expected FOR, tape reported AGAINST"],
    };
    const denied = await worker.fetch(post("/api/checklist", { ...base, humanApproved: false }), {});
    expect(denied.status).toBe(400);

    const approved = await worker.fetch(post("/api/checklist", { ...base, humanApproved: true }), {});
    expect(approved.status).toBe(200);
    const body = (await approved.json()) as any;
    expect(body.draftOnly).toBe(true);
    expect(body.humanApproved).toBe(true);
    expect(body.mode).toBe("preview-draft");
    expect(body.checklistMarkdown).toContain("00:06.0");
  });

  it("adds security headers to static asset responses", async () => {
    const assets = { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) };
    const res = await worker.fetch(new Request("https://ballotsight.test/"), { ASSETS: assets });
    expect(res.status).toBe(200);
    expectSecurityHeaders(res);
  });
});

describe("Live Nebius Token Factory path (mocked upstream)", () => {
  const assets = {
    fetch: async (req: Request) =>
      new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } , status: new URL(req.url).pathname.startsWith("/media/") ? 200 : 404 }),
  };

  it("sends bundled Deck B ballot + tape images directly to api.tokenfactory.nebius.com and uses model marks", async () => {
    const decks = (await (await worker.fetch(new Request("https://ballotsight.test/api/decks"), {})).json()) as any;
    const deckB = decks.decks.find((d: any) => d.id === "planted-discrepancy-2026");
    const modelBallots = deckB.ballots.map((b: any) => ({
      ballotId: b.ballotId,
      sequenceNumber: b.sequenceNumber,
      marks: b.marks.map((m: any) => ({ contestId: m.contestId, selectedOptionIds: m.selectedOptionIds, bubbleFillScore: 0.95, confidence: 0.98 })),
    }));
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("tavily")) return new Response("{}", { status: 500 });
      return Response.json({ choices: [{ message: { content: JSON.stringify({ ballots: modelBallots }) } }] });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await worker.fetch(post("/api/audit", { deckId: "planted-discrepancy-2026" }), {
      ASSETS: assets,
      NEBIUS_API_KEY: "test-key-not-real",
    });
    const body = (await res.json()) as any;
    const nebiusCall = fetchMock.mock.calls.find((c) => String(c[0]).startsWith("https://api.tokenfactory.nebius.com/v1/chat/completions"));
    expect(nebiusCall).toBeDefined();
    const sent = JSON.parse((nebiusCall as any)[1].body);
    expect(sent.model).toBe("nvidia/Nemotron-3.5-Super-VL");
    const images = sent.messages[1].content.filter((p: any) => p.type === "image_url");
    expect(images).toHaveLength(7);
    expect((nebiusCall as any)[1].signal).toBeInstanceOf(AbortSignal);
    expect(body.vision.mode).toBe("live");
    expect(body.report.totalDiscrepancies).toBe(2);
    expect(JSON.stringify(body)).not.toContain("test-key-not-real");
  });

  it("falls back to labeled replay on upstream failure without leaking the key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connect failed with Bearer test-key-not-real");
      })
    );
    const res = await worker.fetch(post("/api/audit", { deckId: "clean-control-2026" }), {
      ASSETS: assets,
      NEBIUS_API_KEY: "test-key-not-real",
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("test-key-not-real");
    const body = JSON.parse(text);
    expect(body.vision.mode).toBe("demo-replay");
    expect(body.vision.note).toContain("Nebius Token Factory request failed");
    expect(body.report.overallStatus).toBe("PASS");
  });

  it("reports upstream HTTP status on non-OK Nebius responses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unauthorized test-key-not-real", { status: 401 })));
    const res = await worker.fetch(post("/api/audit", { deckId: "clean-control-2026" }), {
      ASSETS: assets,
      NEBIUS_API_KEY: "test-key-not-real",
    });
    const text = await res.text();
    expect(text).not.toContain("test-key-not-real");
    expect(JSON.parse(text).vision.note).toContain("HTTP 401");
  });
});
