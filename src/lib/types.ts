export type ExecutionMode = "live" | "demo-replay" | "demo-cached" | "preview-draft";

export interface ContestOption {
  id: string;
  label: string;
  party?: string;
}

export interface ContestDefinition {
  id: string;
  title: string;
  maxSelections: number;
  options: ContestOption[];
}

export interface BallotContestMark {
  contestId: string;
  selectedOptionIds: string[];
  /** Visual fill score 0..1 reported by Nemotron 3.5 Super VL */
  bubbleFillScore: number;
  /** Model extraction confidence 0..1 */
  confidence: number;
  /** Optional note from vision inspection (e.g. "light ink", "clear oval fill") */
  visualNote?: string;
  /** If known in a labeled benchmark, what the tabulator misread this ballot as */
  tabulatorReadAs?: string[];
  /**
   * Per-ballot record printed/recorded by the tabulator for this contest (benchmark ground truth or
   * per-ballot cast-vote record). null = recorded as undervote. When present on any ballot of a
   * contest, the engine compares ballot-by-ballot and names the exact causal ballot frame.
   */
  tapeRecordedOptionId?: string | null;
}

export interface ExtractedBallotFrame {
  ballotId: string;
  sequenceNumber: number;
  frameTimestampSec: number;
  timestampLabel: string;
  /** Bundled ballot scan image, e.g. /media/deck-b-ballot-03.png */
  imagePath?: string;
  marks: BallotContestMark[];
}

export interface ContestTapeTotals {
  contestId: string;
  optionCounts: Record<string, number>;
  undervotes: number;
  overvotes: number;
  totalBallotsCast: number;
}

export interface MockTestDeck {
  id: string;
  name: string;
  precinct: string;
  electionLabel: string;
  description: string;
  videoDurationSec: number;
  expectedStatus: "PASS" | "DISCREPANCY_FOUND";
  /** Benchmark deck letter from public/media/benchmark-cases.json */
  benchmarkDeck?: "A" | "B";
  tapeImagePath?: string;
  tapeChecksum?: string;
  tapePrintedAt?: string;
  videoPath?: string;
  contests: ContestDefinition[];
  ballots: ExtractedBallotFrame[];
  printedTape: ContestTapeTotals[];
}

export interface OptionComparison {
  optionId: string;
  optionLabel: string;
  independentCount: number;
  tapeCount: number;
  delta: number;
  status: "MATCH" | "MISMATCH";
}

export interface ContestRecountResult {
  contestId: string;
  contestTitle: string;
  maxSelections: number;
  totalBallotsProcessed: number;
  options: OptionComparison[];
  independentUndervotes: number;
  tapeUndervotes: number;
  undervoteDelta: number;
  independentOvervotes: number;
  tapeOvervotes: number;
  overvoteDelta: number;
  status: "MATCH" | "MISMATCH";
}

export interface DiscrepancyEvidence {
  id: string;
  contestId: string;
  contestTitle: string;
  ballotId: string;
  frameTimestampSec: number;
  timestampLabel: string;
  severity: "CRITICAL" | "WARNING";
  category:
    | "MISATTRIBUTED_MARK"
    | "MISSED_MARK_UNDERVOTE"
    | "PHANTOM_MARK_RECORDED"
    | "TAPE_TOTAL_MISMATCH"
    | "OVERVOTE_MISMATCH";
  ballotNumber?: number;
  imagePath?: string;
  videoSegment?: [string, string];
  expectedMark: string;
  tapeReported: string;
  bubbleFillScore: number;
  confidence: number;
  reason: string;
}

export interface TimelinePoint {
  sequenceNumber: number;
  ballotId: string;
  frameTimestampSec: number;
  timestampLabel: string;
  independentCumulativeValid: number;
  tapeCumulativeValid: number;
  diverged: boolean;
  discrepancyId?: string;
}

export interface RecountReport {
  auditId: string;
  deckId: string;
  deckName: string;
  precinct: string;
  auditedAt: string;
  overallStatus: "PASS" | "DISCREPANCY_FOUND";
  totalBallotsAudited: number;
  totalDiscrepancies: number;
  contests: ContestRecountResult[];
  discrepancies: DiscrepancyEvidence[];
  timeline: TimelinePoint[];
  auditHashSha256: string;
  tapeImagePath?: string;
  tapeChecksum?: string;
}

export interface JurisdictionCitation {
  title: string;
  statute: string;
  url: string;
  snippet: string;
  jurisdiction: string;
}

export interface DeckEvidence {
  benchmarkDeck?: "A" | "B";
  precinct: string;
  tapeImagePath?: string;
  tapeChecksum?: string;
  tapePrintedAt?: string;
  videoPath?: string;
  ballotImages: Array<{ ballotNumber: number; ballotId: string; imagePath?: string; timestampLabel: string }>;
}

export interface AuditApiResponse {
  report: RecountReport;
  vision: {
    provider: "Nebius Token Factory";
    endpoint: string;
    model: string;
    mode: ExecutionMode;
    latencyMs: number;
    note: string;
  };
  deckEvidence?: DeckEvidence;
  citations: {
    provider: "Tavily";
    jurisdiction: string;
    mode: ExecutionMode;
    items: JurisdictionCitation[];
    note: string;
  };
}

export interface ChecklistDraftRequest {
  auditId: string;
  deckName: string;
  precinct: string;
  jurisdiction: string;
  overallStatus: "PASS" | "DISCREPANCY_FOUND";
  totalDiscrepancies: number;
  auditHashSha256: string;
  reviewerName: string;
  humanApproved: boolean;
  discrepancySummaries: string[];
  targetDestination?: "google_docs_draft" | "google_sheets_draft" | "local_packet";
}

export interface ChecklistDraftResponse {
  provider: "Composio";
  mode: ExecutionMode;
  draftOnly: true;
  humanApproved: boolean;
  draftId: string;
  createdAt: string;
  destination: string;
  title: string;
  checklistMarkdown: string;
  note: string;
}
