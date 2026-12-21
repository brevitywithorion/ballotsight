import type { ContestDefinition, MockTestDeck } from "./types";

export const MOCK_CONTESTS: ContestDefinition[] = [
  {
    id: "mayor",
    title: "Mayor (Fictional Civic Mock)",
    maxSelections: 1,
    options: [
      { id: "vance", label: "Elena Vance", party: "Civic Renewal" },
      { id: "thorne", label: "Marcus Thorne", party: "Metro Forward" },
      { id: "patel", label: "Priya Patel", party: "Independent" },
    ],
  },
  {
    id: "council-d4",
    title: "City Council — District 4",
    maxSelections: 1,
    options: [
      { id: "alvarez", label: "David Alvarez", party: "Nonpartisan" },
      { id: "chen", label: "Hannah Chen", party: "Nonpartisan" },
    ],
  },
  {
    id: "prop-a",
    title: "Proposition A — Municipal Parks & Trails Bond",
    maxSelections: 1,
    options: [
      { id: "yes", label: "FOR (Yes)" },
      { id: "no", label: "AGAINST (No)" },
    ],
  },
];

export const CLEAN_CONTROL_DECK: MockTestDeck = {
  id: "clean-control-2026",
  name: "Clean Control Deck — 0 Discrepancies",
  precinct: "Mock Precinct 402-A (Bexar Civic Lab)",
  electionLabel: "Pre-Election Logic & Accuracy Verification Deck",
  description:
    "12-ballot L&A control test deck including 1 intentional undervote and 1 intentional overvote. Optical tabulator tape matches the independent Nemotron 3.5 Super VL recount on every contest.",
  videoDurationSec: 30,
  expectedStatus: "PASS",
  contests: MOCK_CONTESTS,
  ballots: [
    {
      ballotId: "LA-402-01",
      sequenceNumber: 1,
      frameTimestampSec: 3,
      timestampLabel: "0:03",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.94, confidence: 0.98 },
      ],
    },
    {
      ballotId: "LA-402-02",
      sequenceNumber: 2,
      frameTimestampSec: 5,
      timestampLabel: "0:05",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["thorne"], bubbleFillScore: 0.97, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["chen"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["no"], bubbleFillScore: 0.95, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-03",
      sequenceNumber: 3,
      frameTimestampSec: 8,
      timestampLabel: "0:08",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.94, confidence: 0.98 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.96, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-04",
      sequenceNumber: 4,
      frameTimestampSec: 10,
      timestampLabel: "0:10",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["patel"], bubbleFillScore: 0.93, confidence: 0.98 },
        { contestId: "council-d4", selectedOptionIds: ["chen"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.94, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-05",
      sequenceNumber: 5,
      frameTimestampSec: 13,
      timestampLabel: "0:13",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["thorne"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.97, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["no"], bubbleFillScore: 0.95, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-06",
      sequenceNumber: 6,
      frameTimestampSec: 15,
      timestampLabel: "0:15",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.98, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["chen"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.96, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-07",
      sequenceNumber: 7,
      frameTimestampSec: 18,
      timestampLabel: "0:18",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.97, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.94, confidence: 0.98 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.95, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-08",
      sequenceNumber: 8,
      frameTimestampSec: 20,
      timestampLabel: "0:20",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["patel"], bubbleFillScore: 0.94, confidence: 0.98 },
        { contestId: "council-d4", selectedOptionIds: [], bubbleFillScore: 0.02, confidence: 0.99, visualNote: "Intentional L&A undervote check" },
        { contestId: "prop-a", selectedOptionIds: ["no"], bubbleFillScore: 0.96, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-09",
      sequenceNumber: 9,
      frameTimestampSec: 22,
      timestampLabel: "0:22",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance", "thorne"], bubbleFillScore: 0.95, confidence: 0.99, visualNote: "Intentional L&A overvote check" },
        { contestId: "council-d4", selectedOptionIds: ["chen"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.95, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-10",
      sequenceNumber: 10,
      frameTimestampSec: 25,
      timestampLabel: "0:25",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["thorne"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.96, confidence: 0.99 },
      ],
    },
    {
      ballotId: "LA-402-11",
      sequenceNumber: 11,
      frameTimestampSec: 27,
      timestampLabel: "0:27",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["chen"], bubbleFillScore: 0.94, confidence: 0.98 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.93, confidence: 0.98 },
      ],
    },
    {
      ballotId: "LA-402-12",
      sequenceNumber: 12,
      frameTimestampSec: 29,
      timestampLabel: "0:29",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["patel"], bubbleFillScore: 0.95, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "prop-a", selectedOptionIds: ["no"], bubbleFillScore: 0.95, confidence: 0.99 },
      ],
    },
  ],
  printedTape: [
    {
      contestId: "mayor",
      optionCounts: { vance: 5, thorne: 3, patel: 3 },
      undervotes: 0,
      overvotes: 1,
      totalBallotsCast: 12,
    },
    {
      contestId: "council-d4",
      optionCounts: { alvarez: 6, chen: 5 },
      undervotes: 1,
      overvotes: 0,
      totalBallotsCast: 12,
    },
    {
      contestId: "prop-a",
      optionCounts: { yes: 8, no: 4 },
      undervotes: 0,
      overvotes: 0,
      totalBallotsCast: 12,
    },
  ],
};

export const PLANTED_DISCREPANCY_DECK: MockTestDeck = {
  id: "planted-discrepancy-2026",
  name: "Planted Discrepancy Deck — 2 Mismatched Marks Caught",
  precinct: "Mock Precinct 402-B (Bexar Civic Lab)",
  electionLabel: "Pre-Election Logic & Accuracy Fault-Injection Deck",
  description:
    "12-ballot L&A fault-injection deck simulating two real-world tabulator configuration errors: (1) a candidate-row mapping swap at 0:22 on Ballot LA-402-07 and (2) an optical light-mark threshold miss at 0:27 on Ballot LA-402-11.",
  videoDurationSec: 30,
  expectedStatus: "DISCREPANCY_FOUND",
  contests: MOCK_CONTESTS,
  ballots: [
    ...CLEAN_CONTROL_DECK.ballots.slice(0, 6),
    {
      ballotId: "LA-402-07",
      sequenceNumber: 7,
      frameTimestampSec: 22,
      timestampLabel: "0:22",
      marks: [
        {
          contestId: "mayor",
          selectedOptionIds: ["vance"],
          bubbleFillScore: 0.97,
          confidence: 0.99,
          visualNote: "Clear 97% oval fill for Elena Vance; tabulator row-map offset credited Marcus Thorne.",
          tabulatorReadAs: ["thorne"],
        },
        { contestId: "council-d4", selectedOptionIds: ["alvarez"], bubbleFillScore: 0.94, confidence: 0.98 },
        { contestId: "prop-a", selectedOptionIds: ["yes"], bubbleFillScore: 0.95, confidence: 0.99 },
      ],
    },
    {
      ...CLEAN_CONTROL_DECK.ballots[7],
      frameTimestampSec: 24,
      timestampLabel: "0:24",
    },
    {
      ...CLEAN_CONTROL_DECK.ballots[8],
      frameTimestampSec: 25,
      timestampLabel: "0:25",
    },
    {
      ...CLEAN_CONTROL_DECK.ballots[9],
      frameTimestampSec: 26,
      timestampLabel: "0:26",
    },
    {
      ballotId: "LA-402-11",
      sequenceNumber: 11,
      frameTimestampSec: 27,
      timestampLabel: "0:27",
      marks: [
        { contestId: "mayor", selectedOptionIds: ["vance"], bubbleFillScore: 0.96, confidence: 0.99 },
        { contestId: "council-d4", selectedOptionIds: ["chen"], bubbleFillScore: 0.94, confidence: 0.98 },
        {
          contestId: "prop-a",
          selectedOptionIds: ["yes"],
          bubbleFillScore: 0.84,
          confidence: 0.96,
          visualNote: "Valid 84% oval fill for FOR (Yes); scanner optical threshold dropped mark as undervote.",
          tabulatorReadAs: [],
        },
      ],
    },
    {
      ...CLEAN_CONTROL_DECK.ballots[11],
      frameTimestampSec: 29,
      timestampLabel: "0:29",
    },
  ],
  printedTape: [
    {
      contestId: "mayor",
      // Discrepancy #1: Vance is 4 instead of 5; Thorne is 4 instead of 3
      optionCounts: { vance: 4, thorne: 4, patel: 3 },
      undervotes: 0,
      overvotes: 1,
      totalBallotsCast: 12,
    },
    {
      contestId: "council-d4",
      optionCounts: { alvarez: 6, chen: 5 },
      undervotes: 1,
      overvotes: 0,
      totalBallotsCast: 12,
    },
    {
      contestId: "prop-a",
      // Discrepancy #2: Yes is 7 instead of 8; undervotes is 1 instead of 0
      optionCounts: { yes: 7, no: 4 },
      undervotes: 1,
      overvotes: 0,
      totalBallotsCast: 12,
    },
  ],
};

export const MOCK_DECKS: MockTestDeck[] = [
  PLANTED_DISCREPANCY_DECK,
  CLEAN_CONTROL_DECK,
];

export function getDeckById(deckId: string): MockTestDeck | undefined {
  return MOCK_DECKS.find((deck) => deck.id === deckId);
}
