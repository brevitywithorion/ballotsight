import { videoSegmentForBallot } from "./decks";
import type {
  ContestDefinition,
  ContestRecountResult,
  ContestTapeTotals,
  DiscrepancyEvidence,
  ExtractedBallotFrame,
  OptionComparison,
  RecountReport,
  TimelinePoint,
} from "./types";

export interface RecountInput {
  deckId: string;
  deckName: string;
  precinct: string;
  contests: ContestDefinition[];
  ballots: ExtractedBallotFrame[];
  printedTape: ContestTapeTotals[];
  auditedAt?: string;
  tapeChecksum?: string;
  tapeImagePath?: string;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
  return "{" + entries.map(([k, v]) => JSON.stringify(k) + ":" + stableStringify(v)).join(",") + "}";
}

export async function computeAuditHash(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(stableStringify(payload));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function labelForOptions(contest: ContestDefinition, optionIds: string[]): string {
  if (optionIds.length === 0) return "Undervote (No Selection)";
  return optionIds
    .map((id) => contest.options.find((opt) => opt.id === id)?.label ?? id)
    .join(" + ");
}

/**
 * Deterministic L&A Recount Engine.
 * Independently tallies structured ballot marks extracted by Nemotron 3.5 Super VL,
 * compares them against the printed tabulator results tape, and produces an immutable
 * timestamped discrepancy report.
 */
export async function runDeterministicRecount(input: RecountInput): Promise<RecountReport> {
  const auditedAt = input.auditedAt ?? new Date().toISOString();
  const tapeByContest = new Map(input.printedTape.map((t) => [t.contestId, t]));
  const contestResults: ContestRecountResult[] = [];
  const discrepancies: DiscrepancyEvidence[] = [];

  for (const contest of input.contests) {
    const validOptionIds = new Set(contest.options.map((o) => o.id));
    const counts: Record<string, number> = {};
    for (const opt of contest.options) counts[opt.id] = 0;

    let independentUndervotes = 0;
    let independentOvervotes = 0;

    for (const ballot of input.ballots) {
      const mark = ballot.marks.find((m) => m.contestId === contest.id);
      const selected = (mark?.selectedOptionIds ?? []).filter((id) => validOptionIds.has(id));

      if (selected.length === 0) {
        independentUndervotes += 1;
      } else if (selected.length > contest.maxSelections) {
        independentOvervotes += 1;
      } else {
        for (const optId of selected) {
          counts[optId] = (counts[optId] ?? 0) + 1;
        }
      }
    }

    const tape = tapeByContest.get(contest.id) ?? {
      contestId: contest.id,
      optionCounts: {},
      undervotes: 0,
      overvotes: 0,
      totalBallotsCast: input.ballots.length,
    };

    const options: OptionComparison[] = contest.options.map((opt) => {
      const independentCount = counts[opt.id] ?? 0;
      const tapeCount = tape.optionCounts[opt.id] ?? 0;
      const delta = independentCount - tapeCount;
      return {
        optionId: opt.id,
        optionLabel: opt.label,
        independentCount,
        tapeCount,
        delta,
        status: delta === 0 ? "MATCH" : "MISMATCH",
      };
    });

    const undervoteDelta = independentUndervotes - tape.undervotes;
    const overvoteDelta = independentOvervotes - tape.overvotes;
    const contestHasMismatch =
      options.some((o) => o.status === "MISMATCH") || undervoteDelta !== 0 || overvoteDelta !== 0;

    contestResults.push({
      contestId: contest.id,
      contestTitle: contest.title,
      maxSelections: contest.maxSelections,
      totalBallotsProcessed: input.ballots.length,
      options,
      independentUndervotes,
      tapeUndervotes: tape.undervotes,
      undervoteDelta,
      independentOvervotes,
      tapeOvervotes: tape.overvotes,
      overvoteDelta,
      status: contestHasMismatch ? "MISMATCH" : "MATCH",
    });

    // Pinpoint causal ballot frames for any mismatch in this contest.
    // Preferred: ballot-by-ballot comparison against the tabulator's per-ballot record
    // (tabulatorReadAs or tapeRecordedOptionId), which names the exact ballot and timestamp.
    if (contestHasMismatch) {
      let matchedCausalFrame = false;
      const hasPerBallotRecord = input.ballots.some((b) => {
        const m = b.marks.find((mk) => mk.contestId === contest.id);
        return Boolean(m && (m.tabulatorReadAs !== undefined || m.tapeRecordedOptionId !== undefined));
      });

      if (hasPerBallotRecord) {
        for (const ballot of input.ballots) {
          const mark = ballot.marks.find((m) => m.contestId === contest.id);
          if (!mark) continue;
          const tapeRead: string[] | undefined =
            mark.tabulatorReadAs ??
            (mark.tapeRecordedOptionId !== undefined
              ? mark.tapeRecordedOptionId
                ? [mark.tapeRecordedOptionId]
                : []
              : undefined);
          if (!tapeRead) continue;

          const hand = mark.selectedOptionIds.filter((id) => validOptionIds.has(id));
          const actualSorted = [...hand].sort().join(",");
          const tabSorted = [...tapeRead].sort().join(",");
          if (actualSorted === tabSorted) continue;

          matchedCausalFrame = true;
          const category: DiscrepancyEvidence["category"] =
            hand.length > 0 && tapeRead.length === 0
              ? "MISSED_MARK_UNDERVOTE"
              : hand.length === 0 && tapeRead.length > 0
                ? "PHANTOM_MARK_RECORDED"
                : "MISATTRIBUTED_MARK";
          discrepancies.push({
            id: `disc-${contest.id}-ballot-${ballot.sequenceNumber}`,
            contestId: contest.id,
            contestTitle: contest.title,
            ballotId: ballot.ballotId,
            ballotNumber: ballot.sequenceNumber,
            imagePath: ballot.imagePath,
            videoSegment: videoSegmentForBallot(ballot.sequenceNumber),
            frameTimestampSec: ballot.frameTimestampSec,
            timestampLabel: ballot.timestampLabel,
            severity: "CRITICAL",
            category,
            expectedMark: labelForOptions(contest, hand),
            tapeReported: labelForOptions(contest, tapeRead),
            bubbleFillScore: mark.bubbleFillScore,
            confidence: mark.confidence,
            reason:
              mark.visualNote ??
              `Ballot #${ballot.sequenceNumber} at ${ballot.timestampLabel} shows ${labelForOptions(contest, hand)}, but the printed tape recorded ${labelForOptions(contest, tapeRead)}.`,
          });
        }
      }

      // No per-ballot record available (e.g. custom judge upload with tape totals only): aggregate evidence
      if (!matchedCausalFrame) {
        const mismatchedOpts = options.filter((o) => o.status === "MISMATCH");
        const deltaSummary = mismatchedOpts
          .map((o) => `${o.optionLabel}: independent ${o.independentCount} vs tape ${o.tapeCount}`)
          .join("; ");
        const lastBallot = input.ballots.at(-1);
        discrepancies.push({
          id: `disc-${contest.id}-aggregate`,
          contestId: contest.id,
          contestTitle: contest.title,
          ballotId: "Printed results tape",
          imagePath: input.tapeImagePath,
          frameTimestampSec: lastBallot?.frameTimestampSec ?? 0,
          timestampLabel: lastBallot?.timestampLabel ?? "00:00.0",
          severity: "CRITICAL",
          category: overvoteDelta !== 0 && mismatchedOpts.length === 0 ? "OVERVOTE_MISMATCH" : "TAPE_TOTAL_MISMATCH",
          expectedMark:
            deltaSummary ||
            `Undervotes ${independentUndervotes}, Overvotes ${independentOvervotes}`,
          tapeReported: `Tape undervotes ${tape.undervotes}, overvotes ${tape.overvotes}${
            undervoteDelta !== 0 ? ` (undervote delta ${undervoteDelta})` : ""
          }`,
          bubbleFillScore: 0.95,
          confidence: 0.97,
          reason: `Independent recount diverged from the printed tabulator tape in ${contest.title}: ${
            deltaSummary || "undervote/overvote count mismatch"
          }.`,
        });
      }
    }
  }

  // Build synchronized timeline (independent cumulative valid votes vs tape cumulative valid votes)
  const discrepancyByBallot = new Map(discrepancies.map((d) => [d.ballotId, d]));
  let independentCumulativeValid = 0;
  let tapeCumulativeValid = 0;
  const timeline: TimelinePoint[] = input.ballots.map((ballot) => {
    const disc = discrepancyByBallot.get(ballot.ballotId);
    for (const contest of input.contests) {
      const mark = ballot.marks.find((m) => m.contestId === contest.id);
      if (mark && mark.selectedOptionIds.length > 0 && mark.selectedOptionIds.length <= contest.maxSelections) {
        independentCumulativeValid += 1;
      }
      const tabIds =
        mark?.tabulatorReadAs ??
        (mark && mark.tapeRecordedOptionId !== undefined
          ? mark.tapeRecordedOptionId
            ? [mark.tapeRecordedOptionId]
            : []
          : mark?.selectedOptionIds ?? []);
      if (tabIds.length > 0 && tabIds.length <= contest.maxSelections) {
        tapeCumulativeValid += 1;
      }
    }
    // If a misattribution swapped candidates without changing valid vote count, reflect divergence explicitly
    const diverged = Boolean(disc) || independentCumulativeValid !== tapeCumulativeValid;
    return {
      sequenceNumber: ballot.sequenceNumber,
      ballotId: ballot.ballotId,
      frameTimestampSec: ballot.frameTimestampSec,
      timestampLabel: ballot.timestampLabel,
      independentCumulativeValid,
      tapeCumulativeValid,
      diverged,
      discrepancyId: disc?.id,
    };
  });

  const overallStatus = discrepancies.length === 0 ? "PASS" : "DISCREPANCY_FOUND";
  const auditId = `bs-${input.deckId}-${Date.now().toString(36)}`;

  const hashMaterial = {
    deckId: input.deckId,
    tapeChecksum: input.tapeChecksum ?? null,
    precinct: input.precinct,
    overallStatus,
    contests: contestResults,
    discrepancies,
  };
  const auditHashSha256 = await computeAuditHash(hashMaterial);

  return {
    auditId,
    deckId: input.deckId,
    deckName: input.deckName,
    precinct: input.precinct,
    auditedAt,
    overallStatus,
    totalBallotsAudited: input.ballots.length,
    totalDiscrepancies: discrepancies.length,
    contests: contestResults,
    discrepancies,
    timeline,
    auditHashSha256,
    tapeChecksum: input.tapeChecksum,
    tapeImagePath: input.tapeImagePath,
  };
}
