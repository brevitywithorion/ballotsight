import {
  CLEAN_CONTROL_DECK,
  getDeckById,
  MOCK_CONTESTS,
  MOCK_DECKS,
  PLANTED_DISCREPANCY_DECK,
} from "../src/lib/decks";
import { runDeterministicRecount } from "../src/lib/recount";
import type {
  AuditApiResponse,
  ChecklistDraftRequest,
  ContestDefinition,
  ContestTapeTotals,
  DeckEvidence,
  ExtractedBallotFrame,
  MockTestDeck,
} from "../src/lib/types";
import { createHumanApprovedChecklistDraft, type ComposioEnv } from "./composio";
import { extractBallotsWithNemotronVL, getNebiusConfig, type NebiusEnv, type VisionImage } from "./nebius";
import { lookupJurisdictionRules, type TavilyEnv } from "./tavily";

export interface Env extends NebiusEnv, TavilyEnv, ComposioEnv {
  APP_ENV?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

/** Maximum accepted JSON request body for /api/* (2 MiB). */
export const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_BALLOTS = 200;
const MAX_CONTESTS = 50;
const MAX_IMAGE_DATA_URL_CHARS = 1_500_000;

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
};

const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type,authorization",
};

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return Response.json(data, {
    status,
    headers: { ...CORS_HEADERS, ...SECURITY_HEADERS, "cache-control": "no-store", ...extra },
  });
}

function methodNotAllowed(allowed: string[]): Response {
  return json({ error: "Method not allowed", allowed }, 405, { allow: allowed.join(", ") });
}

type BodyResult = { ok: true; value: unknown } | { ok: false; response: Response };

/** Read and parse a JSON body with a strict byte cap (Content-Length and streamed size). */
async function readJsonBody(request: Request): Promise<BodyResult> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return { ok: false, response: json({ error: "Content-Type must be application/json" }, 415) };
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return { ok: false, response: json({ error: "Request body too large", maxBytes: MAX_BODY_BYTES }, 413) };
  }
  if (!request.body) return { ok: false, response: json({ error: "Invalid JSON body" }, 400) };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, response: json({ error: "Request body too large", maxBytes: MAX_BODY_BYTES }, 413) };
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, response: json({ error: "JSON body must be an object" }, 400) };
    }
    return { ok: true, value };
  } catch {
    return { ok: false, response: json({ error: "Invalid JSON body" }, 400) };
  }
}

interface AuditRequestBody {
  deckId?: unknown;
  jurisdiction?: unknown;
  deckName?: unknown;
  precinct?: unknown;
  contests?: unknown;
  customBallots?: unknown;
  customTape?: unknown;
  ballotImageDataUrl?: unknown;
  tapeImageDataUrl?: unknown;
}

function str(value: unknown, max = 200): string | undefined {
  return typeof value === "string" ? value.trim().slice(0, max) : undefined;
}

function validImageDataUrl(value: unknown): string | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  if (value.length > MAX_IMAGE_DATA_URL_CHARS) return null;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : null;
}

function validContests(value: unknown): ContestDefinition[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CONTESTS) return null;
  for (const c of value as ContestDefinition[]) {
    if (!c || typeof c.id !== "string" || typeof c.title !== "string" || !Array.isArray(c.options)) return null;
    if (!c.options.every((o) => o && typeof o.id === "string" && typeof o.label === "string")) return null;
  }
  return (value as ContestDefinition[]).map((c) => ({ ...c, maxSelections: Number(c.maxSelections) || 1 }));
}

function validBallots(value: unknown): ExtractedBallotFrame[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_BALLOTS) return null;
  for (const b of value as ExtractedBallotFrame[]) {
    if (!b || typeof b.ballotId !== "string" || !Array.isArray(b.marks)) return null;
    if (!b.marks.every((m) => m && typeof m.contestId === "string" && Array.isArray(m.selectedOptionIds))) return null;
  }
  return value as ExtractedBallotFrame[];
}

function validTape(value: unknown): ContestTapeTotals[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CONTESTS) return null;
  for (const t of value as ContestTapeTotals[]) {
    if (!t || typeof t.contestId !== "string" || !t.optionCounts || typeof t.optionCounts !== "object") return null;
  }
  return value as ContestTapeTotals[];
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadAssetImage(env: Env, origin: string, path: string, label: string): Promise<VisionImage | null> {
  if (!env.ASSETS) return null;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, origin).toString()));
    if (!res.ok) return null;
    const type = res.headers.get("content-type")?.split(";")[0] || "image/png";
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { label, dataUrl: `data:${type};base64,${bytesToBase64(bytes)}` };
  } catch {
    return null;
  }
}

function deckEvidenceFor(deck: MockTestDeck): DeckEvidence {
  return {
    benchmarkDeck: deck.benchmarkDeck,
    precinct: deck.precinct,
    tapeImagePath: deck.tapeImagePath,
    tapeChecksum: deck.tapeChecksum,
    tapePrintedAt: deck.tapePrintedAt,
    videoPath: deck.videoPath,
    ballotImages: deck.ballots.map((b) => ({
      ballotNumber: b.sequenceNumber,
      ballotId: b.ballotId,
      imagePath: b.imagePath,
      timestampLabel: b.timestampLabel,
    })),
  };
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...CORS_HEADERS, ...SECURITY_HEADERS, "cache-control": "no-store" },
    });
  }

  if (path === "/api/health" || path === "/healthz") {
    if (method !== "GET" && method !== "HEAD") return methodNotAllowed(["GET", "HEAD"]);
    const nebius = getNebiusConfig(env);
    return json({
      ok: true,
      service: "ballotsight",
      version: "0.2.0",
      benchmark: {
        precinct: PLANTED_DISCREPANCY_DECK.precinct,
        decks: MOCK_DECKS.map((d) => ({
          id: d.id,
          benchmarkDeck: d.benchmarkDeck,
          ballots: d.ballots.length,
          tapeChecksum: d.tapeChecksum,
          expectedStatus: d.expectedStatus,
        })),
      },
      nebius: {
        endpoint: nebius.endpoint,
        model: nebius.model,
        directApi: true,
        configured: nebius.hasKey,
        mode: nebius.hasKey ? "live" : "demo-replay",
      },
      tavily: {
        configured: Boolean(env.TAVILY_API_KEY?.trim()),
        mode: env.TAVILY_API_KEY?.trim() ? "live" : "demo-cached",
      },
      composio: {
        configured: Boolean(env.COMPOSIO_API_KEY?.trim() && env.COMPOSIO_CONNECTED_ACCOUNT_ID?.trim()),
        mode: env.COMPOSIO_API_KEY?.trim() && env.COMPOSIO_CONNECTED_ACCOUNT_ID?.trim() ? "live" : "preview-draft",
      },
      limits: { maxBodyBytes: MAX_BODY_BYTES },
    });
  }

  if (path === "/api/decks") {
    if (method !== "GET" && method !== "HEAD") return methodNotAllowed(["GET", "HEAD"]);
    return json({
      decks: MOCK_DECKS.map((d) => ({
        id: d.id,
        name: d.name,
        precinct: d.precinct,
        electionLabel: d.electionLabel,
        description: d.description,
        videoDurationSec: d.videoDurationSec,
        expectedStatus: d.expectedStatus,
        benchmarkDeck: d.benchmarkDeck,
        tapeImagePath: d.tapeImagePath,
        tapeChecksum: d.tapeChecksum,
        tapePrintedAt: d.tapePrintedAt,
        ballotCount: d.ballots.length,
        contestCount: d.contests.length,
        contests: d.contests,
        ballots: d.ballots,
        printedTape: d.printedTape,
      })),
    });
  }

  if (path === "/api/audit") {
    if (method !== "POST") return methodNotAllowed(["POST"]);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.value as AuditRequestBody;

    const requestedDeckId = str(body.deckId, 80);
    const isCustom = requestedDeckId === "custom-upload" || (!requestedDeckId && body.customBallots !== undefined);
    let selectedDeck: MockTestDeck | undefined;
    if (!isCustom) {
      if (requestedDeckId) {
        selectedDeck = getDeckById(requestedDeckId);
        if (!selectedDeck) {
          return json({ error: "Unknown deckId", knownDeckIds: MOCK_DECKS.map((d) => d.id) }, 400);
        }
      } else {
        selectedDeck = PLANTED_DISCREPANCY_DECK;
      }
    }

    let contests: ContestDefinition[];
    let fallbackBallots: ExtractedBallotFrame[];
    let fallbackTape: ContestTapeTotals[];
    if (isCustom) {
      const c = body.contests === undefined ? MOCK_CONTESTS : validContests(body.contests);
      const b = validBallots(body.customBallots);
      const t = validTape(body.customTape);
      if (!c || !b || !t) {
        return json(
          { error: "Custom audits need customBallots and customTape arrays (and optionally contests) in the documented shape" },
          400
        );
      }
      contests = c;
      // Custom audits compare against the judge-supplied tape totals only, so drop any
      // benchmark per-ballot tape annotations that came bundled with the ballot frames.
      fallbackBallots = b.map((ballot) => ({
        ...ballot,
        marks: ballot.marks.map(({ tabulatorReadAs: _t, tapeRecordedOptionId: _r, ...mark }) => mark),
      }));
      fallbackTape = t;
    } else {
      contests = selectedDeck!.contests;
      fallbackBallots = selectedDeck!.ballots;
      fallbackTape = selectedDeck!.printedTape;
    }

    const ballotImage = validImageDataUrl(body.ballotImageDataUrl);
    const tapeImage = validImageDataUrl(body.tapeImageDataUrl);
    if (ballotImage === null || tapeImage === null) {
      return json({ error: "Uploaded images must be PNG/JPEG/WebP data URLs under 1.5 MB each" }, 400);
    }

    const jurisdiction = str(body.jurisdiction, 60) || "Texas";
    const deckId = selectedDeck?.id ?? "custom-upload";
    const deckName = str(body.deckName) || selectedDeck?.name || "Custom Uploaded L&A Deck";
    const precinct = str(body.precinct) || selectedDeck?.precinct || "Custom Upload Precinct";

    // Assemble images for live Nemotron 3.5 Super VL inference (only loaded when a key is configured).
    const images: VisionImage[] = [];
    if (getNebiusConfig(env).hasKey) {
      if (selectedDeck) {
        for (const b of selectedDeck.ballots) {
          if (!b.imagePath) continue;
          const img = await loadAssetImage(env, url.origin, b.imagePath, `${b.ballotId} scan (${b.timestampLabel})`);
          if (img) images.push(img);
        }
        if (selectedDeck.tapeImagePath) {
          const img = await loadAssetImage(
            env,
            url.origin,
            selectedDeck.tapeImagePath,
            `printed results tape (checksum ${selectedDeck.tapeChecksum ?? "n/a"})`
          );
          if (img) images.push(img);
        }
      }
      if (ballotImage) images.push({ label: "uploaded ballot image", dataUrl: ballotImage });
      if (tapeImage) images.push({ label: "uploaded printed results tape image", dataUrl: tapeImage });
    }

    const [vision, citations] = await Promise.all([
      extractBallotsWithNemotronVL({
        env,
        contests,
        fallbackBallots,
        fallbackTape,
        images,
        deckLabel: `${deckName} — ${precinct}`,
      }),
      lookupJurisdictionRules(env, jurisdiction),
    ]);

    const report = await runDeterministicRecount({
      deckId,
      deckName,
      precinct,
      contests,
      ballots: vision.ballots,
      printedTape: vision.printedTape,
      tapeChecksum: selectedDeck?.tapeChecksum,
      tapeImagePath: selectedDeck?.tapeImagePath,
    });

    const payload: AuditApiResponse = {
      report,
      vision: {
        provider: vision.provider,
        endpoint: vision.endpoint,
        model: vision.model,
        mode: vision.mode,
        latencyMs: vision.latencyMs,
        note: vision.note,
      },
      deckEvidence: selectedDeck ? deckEvidenceFor(selectedDeck) : undefined,
      citations,
    };
    return json(payload);
  }

  if (path === "/api/checklist") {
    if (method !== "POST") return methodNotAllowed(["POST"]);
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.value as ChecklistDraftRequest;

    if (body.humanApproved !== true) {
      return json(
        {
          error: "Human approval required",
          hint: "BallotSight checklist drafts are strictly human-in-the-loop. Confirm humanApproved: true after reviewing findings.",
        },
        400
      );
    }
    if (typeof body.auditId !== "string" || !Array.isArray(body.discrepancySummaries)) {
      return json({ error: "Checklist draft needs auditId and discrepancySummaries[]" }, 400);
    }

    const safe: ChecklistDraftRequest = {
      ...body,
      auditId: body.auditId.slice(0, 120),
      deckName: str(body.deckName) ?? "",
      precinct: str(body.precinct) ?? "",
      jurisdiction: str(body.jurisdiction, 60) ?? "Texas",
      reviewerName: str(body.reviewerName, 120) ?? "",
      auditHashSha256: str(body.auditHashSha256, 80) ?? "",
      totalDiscrepancies: Number(body.totalDiscrepancies) || 0,
      discrepancySummaries: body.discrepancySummaries.slice(0, 50).map((s) => String(s).slice(0, 500)),
      humanApproved: true,
    };
    const draft = await createHumanApprovedChecklistDraft(env, safe);
    return json(draft);
  }

  return json({ error: "Not found" }, 404);
}

/**
 * Serve static assets through the Worker so security headers apply, while preserving
 * HTTP Range semantics (needed for video seeking) that the asset binding drops when
 * invoked from Worker code.
 */
async function serveAsset(request: Request, env: Env): Promise<Response> {
  const asset = await env.ASSETS!.fetch(request);
  const headers = new Headers(asset.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  headers.set("accept-ranges", "bytes");

  const range = request.headers.get("range");
  const method = request.method.toUpperCase();
  if (!range || asset.status !== 200 || (method !== "GET" && method !== "HEAD") || !asset.body) {
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match || (match[1] === "" && match[2] === "")) {
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }

  const bytes = new Uint8Array(await asset.arrayBuffer());
  const size = bytes.byteLength;
  let start: number;
  let end: number;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    headers.set("content-range", `bytes */${size}`);
    headers.delete("content-length");
    return new Response(null, { status: 416, headers });
  }
  const slice = bytes.subarray(start, end + 1);
  headers.set("content-range", `bytes ${start}-${end}/${size}`);
  headers.set("content-length", String(slice.byteLength));
  return new Response(method === "HEAD" ? null : slice, { status: 206, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") {
      try {
        return await handleApi(request, env, url);
      } catch {
        return json({ error: "Internal error" }, 500);
      }
    }
    if (env.ASSETS) {
      return serveAsset(request, env);
    }
    return new Response("BallotSight API Worker is running. Static assets binding not configured.", {
      status: 200,
      headers: { ...SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8" },
    });
  },
};

void CLEAN_CONTROL_DECK;
