import { describe, expect, it } from "vitest";
import worker from "../worker/index";

describe("BallotSight Cloudflare Worker API", () => {
  it("GET /api/health returns Nebius Token Factory config and demo-replay status", async () => {
    const res = await worker.fetch(new Request("https://ballotsight.test/api/health"), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      service: string;
      nebius: { endpoint: string; model: string; mode: string };
    };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("ballotsight");
    expect(body.nebius.endpoint).toBe("https://api.studio.nebius.com/v1/chat/completions");
    expect(body.nebius.model).toBe("nvidia/Nemotron-3.5-Super-VL");
    expect(body.nebius.mode).toBe("demo-replay");
  });

  it("GET /api/decks returns both L&A test decks", async () => {
    const res = await worker.fetch(new Request("https://ballotsight.test/api/decks"), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { decks: Array<{ id: string }> };
    expect(body.decks.map((d) => d.id)).toEqual(["planted-discrepancy-2026", "clean-control-2026"]);
  });

  it("POST /api/audit runs deterministic recount + Tavily citations for Planted Discrepancy Deck", async () => {
    const res = await worker.fetch(
      new Request("https://ballotsight.test/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deckId: "planted-discrepancy-2026", jurisdiction: "Texas" }),
      }),
      {}
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      report: { overallStatus: string; totalDiscrepancies: number };
      vision: { mode: string; model: string };
      citations: { mode: string; items: Array<{ statute: string }> };
    };
    expect(body.report.overallStatus).toBe("DISCREPANCY_FOUND");
    expect(body.report.totalDiscrepancies).toBe(2);
    expect(body.vision.mode).toBe("demo-replay");
    expect(body.vision.model).toBe("nvidia/Nemotron-3.5-Super-VL");
    expect(body.citations.items.length).toBeGreaterThan(0);
  });

  it("POST /api/checklist enforces humanApproved=true gate before creating draft", async () => {
    const denied = await worker.fetch(
      new Request("https://ballotsight.test/api/checklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          auditId: "bs-test",
          deckName: "Planted Discrepancy Deck",
          precinct: "Precinct 402-B",
          jurisdiction: "Texas",
          overallStatus: "DISCREPANCY_FOUND",
          totalDiscrepancies: 2,
          auditHashSha256: "abc123",
          reviewerName: "Election Clerk",
          humanApproved: false,
          discrepancySummaries: ["0:22 Mayor mismatch"],
        }),
      }),
      {}
    );
    expect(denied.status).toBe(400);

    const approved = await worker.fetch(
      new Request("https://ballotsight.test/api/checklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          auditId: "bs-test",
          deckName: "Planted Discrepancy Deck",
          precinct: "Precinct 402-B",
          jurisdiction: "Texas",
          overallStatus: "DISCREPANCY_FOUND",
          totalDiscrepancies: 2,
          auditHashSha256: "abc123",
          reviewerName: "Election Clerk",
          humanApproved: true,
          discrepancySummaries: ["0:22 Mayor mismatch"],
        }),
      }),
      {}
    );
    expect(approved.status).toBe(200);
    const body = (await approved.json()) as { draftOnly: boolean; humanApproved: boolean; checklistMarkdown: string };
    expect(body.draftOnly).toBe(true);
    expect(body.humanApproved).toBe(true);
    expect(body.checklistMarkdown).toContain("0:22 Mayor mismatch");
  });
});
