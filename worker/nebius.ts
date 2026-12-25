import type { ContestDefinition, ContestTapeTotals, ExecutionMode, ExtractedBallotFrame } from "../src/lib/types";
import { describeUpstreamError, NEBIUS_TIMEOUT_MS, stripJsonFence } from "./errors";

export interface NebiusEnv {
  NEBIUS_API_KEY?: string;
  NEBIUS_API_BASE?: string;
  NEBIUS_MODEL?: string;
}

export interface NebiusVisionExtractionResult {
  provider: "Nebius Token Factory";
  endpoint: string;
  model: string;
  mode: ExecutionMode;
  latencyMs: number;
  note: string;
  ballots: ExtractedBallotFrame[];
  printedTape: ContestTapeTotals[];
}

export interface VisionImage {
  label: string;
  dataUrl: string;
}

const DEFAULT_API_BASE = "https://api.tokenfactory.nebius.com/v1";
const DEFAULT_MODEL = "nvidia/Nemotron-3.5-Super-VL";

export function getNebiusConfig(env: NebiusEnv) {
  const apiBase = (env.NEBIUS_API_BASE?.trim() || DEFAULT_API_BASE).replace(/\/+$/, "");
  const model = env.NEBIUS_MODEL?.trim() || DEFAULT_MODEL;
  const endpoint = `${apiBase}/chat/completions`;
  const hasKey = Boolean(env.NEBIUS_API_KEY && env.NEBIUS_API_KEY.trim().length > 0);
  return { apiBase, endpoint, model, hasKey };
}

function isBallotArray(value: unknown): value is ExtractedBallotFrame[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (b) =>
        b &&
        typeof b === "object" &&
        typeof (b as ExtractedBallotFrame).ballotId === "string" &&
        Array.isArray((b as ExtractedBallotFrame).marks)
    )
  );
}

function isTapeArray(value: unknown): value is ContestTapeTotals[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (t) =>
        t &&
        typeof t === "object" &&
        typeof (t as ContestTapeTotals).contestId === "string" &&
        (t as ContestTapeTotals).optionCounts &&
        typeof (t as ContestTapeTotals).optionCounts === "object"
    )
  );
}

function normalizeBallots(ballots: ExtractedBallotFrame[], fallback: ExtractedBallotFrame[]): ExtractedBallotFrame[] {
  return ballots.map((b, i) => {
    const ref = fallback.find((f) => f.sequenceNumber === b.sequenceNumber) ?? fallback[i];
    const seq = Number.isFinite(b.sequenceNumber) ? b.sequenceNumber : i + 1;
    return {
      ...b,
      sequenceNumber: seq,
      frameTimestampSec: Number.isFinite(b.frameTimestampSec) ? b.frameTimestampSec : ref?.frameTimestampSec ?? 0,
      timestampLabel: typeof b.timestampLabel === "string" && b.timestampLabel ? b.timestampLabel : ref?.timestampLabel ?? "00:00.0",
      imagePath: b.imagePath ?? ref?.imagePath,
      marks: b.marks.map((m) => {
        // The tabulator's per-ballot record (tabulatorReadAs / tapeRecordedOptionId) is benchmark
        // metadata, not something printed on the ballot image, so carry it over from the deck frame.
        // It lets the recount engine name the causal ballot and timestamp for a tape mismatch.
        const refMark = ref?.marks.find((rm) => rm.contestId === String(m.contestId));
        return {
        contestId: String(m.contestId),
        selectedOptionIds: Array.isArray(m.selectedOptionIds) ? m.selectedOptionIds.map(String) : [],
        bubbleFillScore: typeof m.bubbleFillScore === "number" ? m.bubbleFillScore : 0.9,
        confidence: typeof m.confidence === "number" ? m.confidence : 0.9,
        visualNote: typeof m.visualNote === "string" ? m.visualNote : undefined,
        ...(refMark?.tabulatorReadAs !== undefined ? { tabulatorReadAs: refMark.tabulatorReadAs } : {}),
        ...(refMark?.tapeRecordedOptionId !== undefined ? { tapeRecordedOptionId: refMark.tapeRecordedOptionId } : {}),
        };
      }),
    };
  });
}

function normalizeTape(tape: ContestTapeTotals[]): ContestTapeTotals[] {
  return tape.map((t) => {
    const optionCounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(t.optionCounts ?? {})) optionCounts[k] = Number(v) || 0;
    return {
      contestId: String(t.contestId),
      optionCounts,
      undervotes: Number(t.undervotes) || 0,
      overvotes: Number(t.overvotes) || 0,
      totalBallotsCast: Number(t.totalBallotsCast) || 0,
    };
  });
}

/**
 * Direct Nebius Token Factory vision client targeting NVIDIA Nemotron 3.5 Super VL.
 * Calls https://api.tokenfactory.nebius.com/v1/chat/completions directly (no third-party router).
 * Without NEBIUS_API_KEY it returns a clearly-labeled deterministic replay of the benchmark
 * ground truth. With NEBIUS_API_KEY it sends the ballot scans + printed tape to the model and
 * uses the model's reading of the ballot marks; the printed tape totals come from the model when
 * it returns them, otherwise from the known deck tape (stated in the note).
 */
export async function extractBallotsWithNemotronVL(params: {
  env: NebiusEnv;
  contests: ContestDefinition[];
  fallbackBallots: ExtractedBallotFrame[];
  fallbackTape: ContestTapeTotals[];
  images: VisionImage[];
  deckLabel: string;
}): Promise<NebiusVisionExtractionResult> {
  const startedAt = Date.now();
  const { endpoint, model, hasKey } = getNebiusConfig(params.env);
  const replay = (note: string): NebiusVisionExtractionResult => ({
    provider: "Nebius Token Factory",
    endpoint,
    model,
    mode: "demo-replay",
    latencyMs: Math.max(1, Date.now() - startedAt),
    note,
    ballots: params.fallbackBallots,
    printedTape: params.fallbackTape,
  });

  if (!hasKey) {
    return replay(
      "Deterministic benchmark replay active (NEBIUS_API_KEY not yet set). Set NEBIUS_API_KEY to invoke NVIDIA Nemotron 3.5 Super VL directly on Nebius Token Factory."
    );
  }
  if (params.images.length === 0) {
    return replay(
      "NEBIUS_API_KEY is set, but no ballot or tape images were available to send, so the deterministic benchmark replay was used."
    );
  }

  const contestSchema = params.contests.map((c) => ({
    contestId: c.id,
    title: c.title,
    maxSelections: c.maxSelections,
    optionIds: c.options.map((o) => o.id),
  }));
  const timing = params.fallbackBallots.map((b) => ({
    ballotId: b.ballotId,
    sequenceNumber: b.sequenceNumber,
    frameTimestampSec: b.frameTimestampSec,
    timestampLabel: b.timestampLabel,
  }));

  const contentParts: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: [
        `You are BallotSight's Logic & Accuracy (L&A) vision extractor for ${params.deckLabel}.`,
        "Images follow in this order: " + params.images.map((img, i) => `${i + 1}) ${img.label}`).join("; ") + ".",
        "For EACH ballot image, read which oval is filled in every contest. Report ONLY what is visibly marked on the ballot; do not copy the printed tape.",
        "From the printed results tape image (if present), read the printed totals per contest, including undervotes and overvotes.",
        'Return STRICT JSON: {"ballots":[{"ballotId":string,"sequenceNumber":number,"marks":[{"contestId":string,"selectedOptionIds":string[],"bubbleFillScore":number,"confidence":number,"visualNote":string}]}],"printedTape":[{"contestId":string,"optionCounts":{optionId:number},"undervotes":number,"overvotes":number,"totalBallotsCast":number}]}',
        "Contest schema: " + JSON.stringify(contestSchema),
        "Ballot identifiers and video timestamps: " + JSON.stringify(timing),
      ].join("\n"),
    },
    ...params.images.map((img) => ({ type: "image_url", image_url: { url: img.dataUrl } })),
  ];

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.env.NEBIUS_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 12000,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You extract structured optical-scan ballot marks and printed tabulator results tape numbers for civic Logic & Accuracy auditing. Output valid JSON only.",
          },
          { role: "user", content: contentParts },
        ],
      }),
      signal: AbortSignal.timeout(NEBIUS_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`Nebius Token Factory HTTP ${response.status}`);
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(stripJsonFence(raw)) as { ballots?: unknown; printedTape?: unknown };

    if (!isBallotArray(parsed.ballots)) {
      return replay("Live Nebius response did not contain readable ballot marks; deterministic benchmark replay used.");
    }

    const tapeFromModel = isTapeArray(parsed.printedTape);
    return {
      provider: "Nebius Token Factory",
      endpoint,
      model,
      mode: "live",
      latencyMs: Date.now() - startedAt,
      note: tapeFromModel
        ? `Live direct Nebius Token Factory inference (${model}) read ${params.images.length} image(s): ballot marks and printed tape totals come from the model.`
        : `Live direct Nebius Token Factory inference (${model}) read ${params.images.length} image(s): ballot marks come from the model; printed tape totals use the known deck tape.`,
      ballots: normalizeBallots(parsed.ballots, params.fallbackBallots),
      printedTape: tapeFromModel ? normalizeTape(parsed.printedTape as ContestTapeTotals[]) : params.fallbackTape,
    };
  } catch (err) {
    return replay(`Live Nebius call fell back to deterministic replay (${describeUpstreamError("Nebius Token Factory", err, NEBIUS_TIMEOUT_MS)}).`);
  }
}
