import { CLEAN_CONTROL_DECK, getDeckById, MOCK_CONTESTS, MOCK_DECKS, PLANTED_DISCREPANCY_DECK } from "../src/lib/decks";
import { runDeterministicRecount } from "../src/lib/recount";
import type {
  AuditApiResponse,
  ChecklistDraftRequest,
  ContestDefinition,
  ContestTapeTotals,
  ExtractedBallotFrame,
} from "../src/lib/types";
import { createHumanApprovedChecklistDraft, type ComposioEnv } from "./composio";
import { extractBallotsWithNemotronVL, getNebiusConfig, type NebiusEnv } from "./nebius";
import { lookupJurisdictionRules, type TavilyEnv } from "./tavily";

export interface Env extends NebiusEnv, TavilyEnv, ComposioEnv {
  APP_ENV?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type,authorization",
  "cache-control": "no-store",
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: CORS_HEADERS });
}

interface AuditRequestBody {
  deckId?: string;
  jurisdiction?: string;
  deckName?: string;
  precinct?: string;
  contests?: ContestDefinition[];
  customBallots?: ExtractedBallotFrame[];
  customTape?: ContestTapeTotals[];
  ballotImageDataUrl?: string;
  tapeImageDataUrl?: string;
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if ((path === "/api/health" || path === "/healthz") && (method === "GET" || method === "HEAD")) {
    const nebius = getNebiusConfig(env);
    return json({
      ok: true,
      service: "ballotsight",
      version: "0.1.0",
      nebius: {
        endpoint: nebius.endpoint,
        model: nebius.model,
        mode: nebius.hasKey ? "live" : "demo-replay",
      },
      tavily: {
        mode: env.TAVILY_API_KEY?.trim() ? "live" : "demo-cached",
      },
      composio: {
        mode: env.COMPOSIO_API_KEY?.trim() && env.COMPOSIO_CONNECTED_ACCOUNT_ID?.trim() ? "live" : "preview-draft",
      },
    });
  }

  if (path === "/api/decks" && method === "GET") {
    return json({
      decks: MOCK_DECKS.map((d) => ({
        id: d.id,
        name: d.name,
        precinct: d.precinct,
        electionLabel: d.electionLabel,
        description: d.description,
        videoDurationSec: d.videoDurationSec,
        expectedStatus: d.expectedStatus,
        ballotCount: d.ballots.length,
        contestCount: d.contests.length,
        contests: d.contests,
        ballots: d.ballots,
        printedTape: d.printedTape,
      })),
    });
  }

  if (path === "/api/audit" && method === "POST") {
    let body: AuditRequestBody;
    try {
      body = (await request.json()) as AuditRequestBody;
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    const jurisdiction = (body.jurisdiction || "Texas").trim();
    const selectedDeck =
      (body.deckId ? getDeckById(body.deckId) : undefined) ??
      (body.customBallots ? undefined : PLANTED_DISCREPANCY_DECK);

    const contests = body.contests ?? selectedDeck?.contests ?? MOCK_CONTESTS;
    const fallbackBallots = body.customBallots ?? selectedDeck?.ballots ?? CLEAN_CONTROL_DECK.ballots;
    const fallbackTape = body.customTape ?? selectedDeck?.printedTape ?? CLEAN_CONTROL_DECK.printedTape;
    const deckId = body.deckId ?? (body.customBallots ? "custom-upload" : PLANTED_DISCREPANCY_DECK.id);
    const deckName = body.deckName ?? selectedDeck?.name ?? "Custom Uploaded L&A Deck";
    const precinct = body.precinct ?? selectedDeck?.precinct ?? "Custom Upload Precinct";

    const [vision, citations] = await Promise.all([
      extractBallotsWithNemotronVL({
        env,
        contests,
        fallbackBallots,
        fallbackTape,
        ballotImageDataUrl: body.ballotImageDataUrl,
        tapeImageDataUrl: body.tapeImageDataUrl,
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
      citations,
    };
    return json(payload);
  }

  if (path === "/api/checklist" && method === "POST") {
    let body: ChecklistDraftRequest;
    try {
      body = (await request.json()) as ChecklistDraftRequest;
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    if (!body.humanApproved) {
      return json(
        {
          error: "Human approval required",
          hint: "BallotSight checklist drafts are strictly human-in-the-loop. Confirm humanApproved: true after reviewing findings.",
        },
        400
      );
    }

    const draft = await createHumanApprovedChecklistDraft(env, body);
    return json(draft);
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") {
      return handleApi(request, env, url);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("BallotSight API Worker is running. Static assets binding not configured.", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};
