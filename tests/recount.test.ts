import { describe, expect, it } from "vitest";
import benchmark from "../public/media/benchmark-cases.json";
import { CLEAN_CONTROL_DECK, MOCK_CONTESTS, PLANTED_DISCREPANCY_DECK } from "../src/lib/decks";
import { computeAuditHash, runDeterministicRecount } from "../src/lib/recount";

const bench = benchmark as unknown as {
  precinct: string;
  decks: Record<"A" | "B", { tape: { checksum: string; file: string }; ballots: Array<{ file: string }>; expected_discrepancies: Array<{ ballot_number: number; video_timestamp: string }> }>;
};

function audit(deck: typeof CLEAN_CONTROL_DECK) {
  return runDeterministicRecount({
    deckId: deck.id,
    deckName: deck.name,
    precinct: deck.precinct,
    contests: deck.contests,
    ballots: deck.ballots,
    printedTape: deck.printedTape,
    tapeChecksum: deck.tapeChecksum,
    tapeImagePath: deck.tapeImagePath,
    auditedAt: "2026-12-21T19:00:00.000Z",
  });
}

describe("Benchmark alignment — Bexar Test Precinct 042", () => {
  it("both preloaded decks use the benchmark precinct, 6 ballots, 4 contests and benchmark assets", () => {
    for (const [deck, letter] of [
      [CLEAN_CONTROL_DECK, "A"],
      [PLANTED_DISCREPANCY_DECK, "B"],
    ] as const) {
      expect(deck.precinct).toBe("Bexar Test Precinct 042");
      expect(deck.precinct).toBe(bench.precinct);
      expect(deck.ballots).toHaveLength(6);
      expect(deck.contests.map((c) => c.id)).toEqual(["county_clerk", "prop_a", "school_board_d3", "precinct_constable"]);
      expect(deck.tapeChecksum).toBe(bench.decks[letter].tape.checksum);
      expect(deck.tapeImagePath).toBe(`/media/${bench.decks[letter].tape.file}`);
      expect(deck.ballots.map((b) => b.imagePath)).toEqual(bench.decks[letter].ballots.map((b) => `/media/${b.file}`));
    }
    expect(CLEAN_CONTROL_DECK.tapeChecksum).toBe("654D-E1C8");
    expect(PLANTED_DISCREPANCY_DECK.tapeChecksum).toBe("F2A4-B8F2");
  });

  it("uses the burned-in video sample-frame timestamps", () => {
    expect(PLANTED_DISCREPANCY_DECK.ballots.map((b) => b.timestampLabel)).toEqual([
      "00:01.2",
      "00:03.6",
      "00:06.0",
      "00:08.4",
      "00:10.8",
      "00:13.2",
    ]);
  });
});

describe("Deterministic Recount Engine", () => {
  it("passes Clean Control Deck A with 0 discrepancies and exact hand-count totals", async () => {
    const report = await audit(CLEAN_CONTROL_DECK);
    expect(report.overallStatus).toBe("PASS");
    expect(report.totalBallotsAudited).toBe(6);
    expect(report.totalDiscrepancies).toBe(0);
    expect(report.contests.every((c) => c.status === "MATCH")).toBe(true);

    const clerk = report.contests.find((c) => c.contestId === "county_clerk")!;
    expect(clerk.options.map((o) => [o.optionId, o.independentCount, o.tapeCount])).toEqual([
      ["vasquez", 4, 4],
      ["whitfield", 2, 2],
    ]);
    const prop = report.contests.find((c) => c.contestId === "prop_a")!;
    expect(prop.options.map((o) => [o.optionId, o.independentCount, o.tapeCount])).toEqual([
      ["for", 3, 3],
      ["against", 3, 3],
    ]);
    expect(report.timeline.some((p) => p.diverged)).toBe(false);
    expect(report.auditHashSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(report.tapeChecksum).toBe("654D-E1C8");
  });

  it("catches both planted Deck B discrepancies at Ballot #3 (00:06.0) and Ballot #5 (00:10.8)", async () => {
    const report = await audit(PLANTED_DISCREPANCY_DECK);
    expect(report.overallStatus).toBe("DISCREPANCY_FOUND");
    expect(report.totalDiscrepancies).toBe(2);

    const prop = report.contests.find((c) => c.contestId === "prop_a")!;
    expect(prop.status).toBe("MISMATCH");
    expect(prop.options.find((o) => o.optionId === "for")).toMatchObject({ independentCount: 3, tapeCount: 2, delta: 1 });
    expect(prop.options.find((o) => o.optionId === "against")).toMatchObject({ independentCount: 3, tapeCount: 4, delta: -1 });

    const clerk = report.contests.find((c) => c.contestId === "county_clerk")!;
    expect(clerk.status).toBe("MISMATCH");
    expect(clerk.options.find((o) => o.optionId === "vasquez")).toMatchObject({ independentCount: 4, tapeCount: 3, delta: 1 });
    expect(clerk.options.find((o) => o.optionId === "whitfield")).toMatchObject({ independentCount: 2, tapeCount: 2 });
    expect([clerk.independentUndervotes, clerk.tapeUndervotes]).toEqual([0, 1]);

    expect(report.contests.find((c) => c.contestId === "school_board_d3")!.status).toBe("MATCH");
    expect(report.contests.find((c) => c.contestId === "precinct_constable")!.status).toBe("MATCH");

    const propDisc = report.discrepancies.find((d) => d.contestId === "prop_a")!;
    expect(propDisc.ballotNumber).toBe(3);
    expect(propDisc.timestampLabel).toBe("00:06.0");
    expect(propDisc.category).toBe("MISATTRIBUTED_MARK");
    expect(propDisc.expectedMark).toBe("FOR");
    expect(propDisc.tapeReported).toBe("AGAINST");
    expect(propDisc.imagePath).toBe("/media/deck-b-ballot-03.png");
    expect(propDisc.videoSegment).toEqual(["00:04.8", "00:07.2"]);

    const clerkDisc = report.discrepancies.find((d) => d.contestId === "county_clerk")!;
    expect(clerkDisc.ballotNumber).toBe(5);
    expect(clerkDisc.timestampLabel).toBe("00:10.8");
    expect(clerkDisc.category).toBe("MISSED_MARK_UNDERVOTE");
    expect(clerkDisc.expectedMark).toBe("MARIA VASQUEZ");
    expect(clerkDisc.tapeReported).toContain("Undervote");
    expect(clerkDisc.imagePath).toBe("/media/deck-b-ballot-05.png");

    const expected = bench.decks.B.expected_discrepancies;
    expect(report.discrepancies.map((d) => d.ballotNumber).sort()).toEqual(expected.map((e) => e.ballot_number).sort());
    expect(report.discrepancies.map((d) => d.timestampLabel).sort()).toEqual(expected.map((e) => e.video_timestamp).sort());

    const diverged = report.timeline.filter((pt) => pt.diverged).map((pt) => pt.sequenceNumber);
    expect(diverged).toContain(3);
    expect(diverged).toContain(5);
    expect(diverged).not.toContain(1);
    expect(diverged).not.toContain(2);
  });

  it("detects aggregate tape mismatch on custom uploads without per-ballot tape records", async () => {
    const report = await runDeterministicRecount({
      deckId: "custom-upload",
      deckName: "Judge Custom Test",
      precinct: "Custom Precinct",
      contests: [MOCK_CONTESTS[1]],
      ballots: [
        {
          ballotId: "CUST-01",
          sequenceNumber: 1,
          frameTimestampSec: 1.2,
          timestampLabel: "00:01.2",
          marks: [{ contestId: "prop_a", selectedOptionIds: ["for"], bubbleFillScore: 0.98, confidence: 0.99 }],
        },
        {
          ballotId: "CUST-02",
          sequenceNumber: 2,
          frameTimestampSec: 3.6,
          timestampLabel: "00:03.6",
          marks: [{ contestId: "prop_a", selectedOptionIds: ["for"], bubbleFillScore: 0.95, confidence: 0.98 }],
        },
      ],
      printedTape: [
        { contestId: "prop_a", optionCounts: { for: 1, against: 1 }, undervotes: 0, overvotes: 0, totalBallotsCast: 2 },
      ],
    });

    expect(report.overallStatus).toBe("DISCREPANCY_FOUND");
    expect(report.totalDiscrepancies).toBe(1);
    expect(report.discrepancies[0].category).toBe("TAPE_TOTAL_MISMATCH");
  });

  it("counts overvotes deterministically when more than vote-for selections are marked", async () => {
    const report = await runDeterministicRecount({
      deckId: "custom-overvote",
      deckName: "Overvote",
      precinct: "Custom",
      contests: [MOCK_CONTESTS[0]],
      ballots: [
        {
          ballotId: "OV-01",
          sequenceNumber: 1,
          frameTimestampSec: 0,
          timestampLabel: "00:00.0",
          marks: [
            { contestId: "county_clerk", selectedOptionIds: ["vasquez", "whitfield"], bubbleFillScore: 0.9, confidence: 0.9 },
          ],
        },
      ],
      printedTape: [
        { contestId: "county_clerk", optionCounts: { vasquez: 0, whitfield: 0 }, undervotes: 0, overvotes: 1, totalBallotsCast: 1 },
      ],
    });
    const clerk = report.contests[0];
    expect(clerk.independentOvervotes).toBe(1);
    expect(clerk.options.every((o) => o.independentCount === 0)).toBe(true);
    expect(report.overallStatus).toBe("PASS");
  });

  it("produces deterministic SHA-256 hashes independent of key order", async () => {
    const h1 = await computeAuditHash({ b: 2, a: 1 });
    const h2 = await computeAuditHash({ a: 1, b: 2 });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    const r1 = await audit(PLANTED_DISCREPANCY_DECK);
    const r2 = await audit(PLANTED_DISCREPANCY_DECK);
    expect(r1.auditHashSha256).toBe(r2.auditHashSha256);
  });
});
