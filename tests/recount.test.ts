import { describe, expect, it } from "vitest";
import { CLEAN_CONTROL_DECK, MOCK_CONTESTS, PLANTED_DISCREPANCY_DECK } from "../src/lib/decks";
import { computeAuditHash, runDeterministicRecount } from "../src/lib/recount";

describe("Deterministic Recount Engine", () => {
  it("passes Clean Control Deck with 0 discrepancies and counts undervotes/overvotes accurately", async () => {
    const report = await runDeterministicRecount({
      deckId: CLEAN_CONTROL_DECK.id,
      deckName: CLEAN_CONTROL_DECK.name,
      precinct: CLEAN_CONTROL_DECK.precinct,
      contests: CLEAN_CONTROL_DECK.contests,
      ballots: CLEAN_CONTROL_DECK.ballots,
      printedTape: CLEAN_CONTROL_DECK.printedTape,
      auditedAt: "2026-12-21T19:00:00.000Z",
    });

    expect(report.overallStatus).toBe("PASS");
    expect(report.totalBallotsAudited).toBe(12);
    expect(report.totalDiscrepancies).toBe(0);
    expect(report.discrepancies).toHaveLength(0);

    const mayor = report.contests.find((c) => c.contestId === "mayor");
    expect(mayor?.status).toBe("MATCH");
    expect(mayor?.independentOvervotes).toBe(1);
    expect(mayor?.tapeOvervotes).toBe(1);

    const council = report.contests.find((c) => c.contestId === "council-d4");
    expect(council?.status).toBe("MATCH");
    expect(council?.independentUndervotes).toBe(1);
    expect(council?.tapeUndervotes).toBe(1);

    expect(report.auditHashSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("catches both planted discrepancies with exact timestamps (0:22 and 0:27)", async () => {
    const report = await runDeterministicRecount({
      deckId: PLANTED_DISCREPANCY_DECK.id,
      deckName: PLANTED_DISCREPANCY_DECK.name,
      precinct: PLANTED_DISCREPANCY_DECK.precinct,
      contests: PLANTED_DISCREPANCY_DECK.contests,
      ballots: PLANTED_DISCREPANCY_DECK.ballots,
      printedTape: PLANTED_DISCREPANCY_DECK.printedTape,
      auditedAt: "2026-12-21T19:00:00.000Z",
    });

    expect(report.overallStatus).toBe("DISCREPANCY_FOUND");
    expect(report.totalDiscrepancies).toBe(2);

    const mayorDisc = report.discrepancies.find((d) => d.contestId === "mayor");
    expect(mayorDisc).toBeDefined();
    expect(mayorDisc?.ballotId).toBe("LA-402-07");
    expect(mayorDisc?.timestampLabel).toBe("0:22");
    expect(mayorDisc?.category).toBe("MISATTRIBUTED_MARK");
    expect(mayorDisc?.expectedMark).toContain("Elena Vance");
    expect(mayorDisc?.tapeReported).toContain("Marcus Thorne");

    const propDisc = report.discrepancies.find((d) => d.contestId === "prop-a");
    expect(propDisc).toBeDefined();
    expect(propDisc?.ballotId).toBe("LA-402-11");
    expect(propDisc?.timestampLabel).toBe("0:27");
    expect(propDisc?.category).toBe("MISSED_MARK_UNDERVOTE");

    const divergedPoints = report.timeline.filter((pt) => pt.diverged);
    expect(divergedPoints.some((pt) => pt.timestampLabel === "0:22")).toBe(true);
    expect(divergedPoints.some((pt) => pt.timestampLabel === "0:27")).toBe(true);
  });

  it("detects aggregate tape mismatch on custom uploads without tabulatorReadAs annotations", async () => {
    const report = await runDeterministicRecount({
      deckId: "custom-upload",
      deckName: "Judge Custom Test",
      precinct: "Custom Precinct",
      contests: [MOCK_CONTESTS[0]],
      ballots: [
        {
          ballotId: "CUST-01",
          sequenceNumber: 1,
          frameTimestampSec: 4,
          timestampLabel: "0:04",
          marks: [{ contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.98, confidence: 0.99 }],
        },
        {
          ballotId: "CUST-02",
          sequenceNumber: 2,
          frameTimestampSec: 9,
          timestampLabel: "0:09",
          marks: [{ contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.95, confidence: 0.98 }],
        },
      ],
      printedTape: [
        {
          contestId: "mayor",
          optionCounts: { vance: 1, thorne: 1, patel: 0 },
          undervotes: 0,
          overvotes: 0,
          totalBallotsCast: 2,
        },
      ],
    });

    expect(report.overallStatus).toBe("DISCREPANCY_FOUND");
    expect(report.totalDiscrepancies).toBe(1);
    expect(report.discrepancies[0].category).toBe("TAPE_TOTAL_MISMATCH");
  });

  it("produces deterministic SHA-256 hashes independent of key order", async () => {
    const h1 = await computeAuditHash({ b: 2, a: 1 });
    const h2 = await computeAuditHash({ a: 1, b: 2 });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });
});
