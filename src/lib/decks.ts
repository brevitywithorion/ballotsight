import benchmark from "../../public/media/benchmark-cases.json";
import type {
  BallotContestMark,
  ContestDefinition,
  ContestTapeTotals,
  ExtractedBallotFrame,
  MockTestDeck,
} from "./types";

/**
 * Preloaded L&A test decks are generated directly from the bundled benchmark
 * (public/media/benchmark-cases.json) so the workbench, ballot PNGs, thermal tapes,
 * la-test-deck-discrepancy.mp4 and ballotsight-sample-30s.mp4 agree 1:1:
 * Bexar Test Precinct 042, 6 ballots per deck, 4 contests.
 */

interface BenchmarkBallot {
  ballot_number: number;
  file: string;
  hand_marked: Record<string, string | null>;
  tape_recorded: Record<string, string | null>;
}

interface BenchmarkTotals {
  [contestId: string]: Record<string, number>;
}

interface BenchmarkDeck {
  label: string;
  ballot_count: number;
  ballots: BenchmarkBallot[];
  tape: {
    file: string;
    printed_at: string;
    checksum: string;
    printed_totals: BenchmarkTotals;
    hand_count_totals: BenchmarkTotals;
  };
}

interface VideoSegment {
  kind: string;
  ballot_number?: number;
  sample_frame_s: number;
  sample_frame: string;
  start: string;
  end: string;
}

const BENCH = benchmark as unknown as {
  precinct: string;
  jurisdiction: string;
  disclaimer: string;
  contests: Array<{ id: string; title: string; subtitle?: string; vote_for: number; options: Array<{ id: string; label: string }> }>;
  video: { file: string; duration_s: number; segments: VideoSegment[] };
  decks: { A: BenchmarkDeck; B: BenchmarkDeck };
};

export const BENCHMARK_PRECINCT = BENCH.precinct;

export const MOCK_CONTESTS: ContestDefinition[] = BENCH.contests.map((c) => ({
  id: c.id,
  title: c.subtitle ? `${c.title} — ${c.subtitle}` : c.title,
  maxSelections: c.vote_for,
  options: c.options.map((o) => ({ id: o.id, label: o.label })),
}));

const SEGMENTS = new Map<number, VideoSegment>(
  BENCH.video.segments.filter((s) => s.kind === "ballot" && s.ballot_number).map((s) => [s.ballot_number!, s])
);

export function videoSegmentForBallot(ballotNumber: number): [string, string] | undefined {
  const seg = SEGMENTS.get(ballotNumber);
  return seg ? [seg.start, seg.end] : undefined;
}

function toTape(totals: BenchmarkTotals, ballotCount: number): ContestTapeTotals[] {
  return MOCK_CONTESTS.map((contest) => {
    const row = totals[contest.id] ?? {};
    const optionCounts: Record<string, number> = {};
    for (const opt of contest.options) optionCounts[opt.id] = row[opt.id] ?? 0;
    return {
      contestId: contest.id,
      optionCounts,
      undervotes: row.undervotes ?? 0,
      overvotes: row.overvotes ?? 0,
      totalBallotsCast: ballotCount,
    };
  });
}

function toBallots(deck: BenchmarkDeck, letter: "A" | "B"): ExtractedBallotFrame[] {
  return deck.ballots.map((b) => {
    const seg = SEGMENTS.get(b.ballot_number);
    const marks: BallotContestMark[] = MOCK_CONTESTS.map((contest) => {
      const hand = b.hand_marked[contest.id] ?? null;
      const tape = b.tape_recorded[contest.id] ?? null;
      const mark: BallotContestMark = {
        contestId: contest.id,
        selectedOptionIds: hand ? [hand] : [],
        bubbleFillScore: hand ? 0.96 : 0.02,
        confidence: 0.99,
        tapeRecordedOptionId: tape,
      };
      if (hand !== tape) {
        mark.tabulatorReadAs = tape ? [tape] : [];
        mark.visualNote =
          `Ballot #${b.ballot_number} (${contest.title.split(" — ")[0]}): ballot shows ${
            hand ? contest.options.find((o) => o.id === hand)?.label ?? hand : "no selection"
          }, printed tape recorded ${tape ? contest.options.find((o) => o.id === tape)?.label ?? tape : "Undervote"}.`;
      }
      return mark;
    });
    return {
      ballotId: `Deck ${letter} · Ballot #${b.ballot_number}`,
      sequenceNumber: b.ballot_number,
      frameTimestampSec: seg?.sample_frame_s ?? 0,
      timestampLabel: seg?.sample_frame ?? "00:00.0",
      imagePath: `/media/${b.file}`,
      marks,
    };
  });
}

function buildDeck(letter: "A" | "B", id: string, name: string, expectedStatus: MockTestDeck["expectedStatus"], description: string): MockTestDeck {
  const deck = BENCH.decks[letter];
  return {
    id,
    name,
    precinct: BENCH.precinct,
    electionLabel: "Pre-Election Logic & Accuracy Verification Deck (synthetic)",
    description,
    videoDurationSec: BENCH.video.duration_s,
    expectedStatus,
    benchmarkDeck: letter,
    tapeImagePath: `/media/${deck.tape.file}`,
    tapeChecksum: deck.tape.checksum,
    tapePrintedAt: deck.tape.printed_at,
    videoPath: letter === "B" ? `/media/${BENCH.video.file}` : undefined,
    contests: MOCK_CONTESTS,
    ballots: toBallots(deck, letter),
    printedTape: toTape(deck.tape.printed_totals, deck.ballot_count),
  };
}

export const CLEAN_CONTROL_DECK: MockTestDeck = buildDeck(
  "A",
  "clean-control-2026",
  "Clean Control Deck — 0 Discrepancies",
  "PASS",
  "Deck A: 6 synthetic L&A test ballots for Bexar Test Precinct 042. The printed results tape (checksum 654D-E1C8) matches the independent hand-mark recount on every contest."
);

export const PLANTED_DISCREPANCY_DECK: MockTestDeck = buildDeck(
  "B",
  "planted-discrepancy-2026",
  "Planted Discrepancy Deck — 2 Mismatched Marks Caught",
  "DISCREPANCY_FOUND",
  "Deck B: 6 synthetic L&A test ballots for Bexar Test Precinct 042 with two planted tabulator faults: Ballot #3 (00:06.0) Proposition A filled FOR but tape recorded AGAINST, and Ballot #5 (00:10.8) County Clerk filled MARIA VASQUEZ but tape recorded an undervote. Printed tape checksum F2A4-B8F2."
);

export const MOCK_DECKS: MockTestDeck[] = [PLANTED_DISCREPANCY_DECK, CLEAN_CONTROL_DECK];

export function getDeckById(deckId: string): MockTestDeck | undefined {
  return MOCK_DECKS.find((deck) => deck.id === deckId);
}
