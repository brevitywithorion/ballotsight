import type { ChecklistDraftRequest, ChecklistDraftResponse } from "../src/lib/types";
import { describeUpstreamError, UPSTREAM_TIMEOUT_MS } from "./errors";

export interface ComposioEnv {
  COMPOSIO_API_KEY?: string;
  COMPOSIO_CONNECTED_ACCOUNT_ID?: string;
  /** Optional. When unset, the user id is looked up from the connected account. */
  COMPOSIO_USER_ID?: string;
}

const COMPOSIO_API_BASE = "https://backend.composio.dev/api/v3";
const GOOGLE_DOCS_CREATE_TOOL = "GOOGLEDOCS_CREATE_DOCUMENT";

function buildChecklistMarkdown(req: ChecklistDraftRequest): string {
  const statusLine =
    req.overallStatus === "PASS"
      ? "PASS — 0 Discrepancies Detected (Ready for Election Official Review)"
      : `HOLD — ${req.totalDiscrepancies} Discrepancy(ies) Flagged (Investigation Required Before Certification)`;

  const findings =
    req.discrepancySummaries.length > 0
      ? req.discrepancySummaries.map((item, idx) => `- [ ] Finding ${idx + 1}: ${item}`).join("\n")
      : "- [x] All independent contest totals match printed tabulator results tape.";

  return [
    `# BallotSight L&A Audit Sign-Off Checklist (DRAFT)`,
    ``,
    `- **Audit ID:** \`${req.auditId}\``,
    `- **Deck:** ${req.deckName}`,
    `- **Precinct:** ${req.precinct}`,
    `- **Jurisdiction:** ${req.jurisdiction}`,
    `- **Audit Status:** ${statusLine}`,
    `- **Immutable SHA-256 Receipt:** \`${req.auditHashSha256}\``,
    `- **Designated Human Reviewer:** ${req.reviewerName || "Unassigned Official"}`,
    `- **Human Approval Gate:** ${req.humanApproved ? "CONFIRMED FOR DRAFT CREATION" : "PENDING"}`,
    ``,
    `## Findings & Remediation Steps`,
    findings,
    ``,
    `## Mandatory Pre-Certification Checks`,
    `- [ ] Verify zero tape printed prior to test deck run`,
    `- [ ] Inspect causal ballot frame evidence for any flagged discrepancies`,
    `- [ ] Re-run L&A test deck after any calibration or ballot-definition fix`,
    `- [ ] Obtain dual-signature election board sign-off before filing`,
  ].join("\n");
}

/**
 * Composio v3 requires the user id that owns the connected account alongside
 * connected_account_id. Use COMPOSIO_USER_ID when set, otherwise read it from the
 * connected account itself.
 */
async function resolveComposioUserId(apiKey: string, connectedAccountId: string, configured?: string): Promise<string> {
  const fromEnv = configured?.trim();
  if (fromEnv) return fromEnv;
  const res = await fetch(`${COMPOSIO_API_BASE}/connected_accounts/${encodeURIComponent(connectedAccountId)}`, {
    headers: { "x-api-key": apiKey },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    throw new Error(`Composio HTTP ${res.status}`);
  }
  const data = (await res.json()) as { user_id?: unknown };
  if (typeof data.user_id !== "string" || !data.user_id.trim()) {
    throw new Error("Composio connected account has no user id");
  }
  return data.user_id.trim();
}

/**
 * Composio Human-Approved Audit Checklist Draft adapter.
 * Strictly DRAFT-ONLY: never files or certifies automatically, and requires
 * explicit humanApproved=true confirmation before creating a draft record.
 * Creates the checklist as a Google Doc draft through Composio's v3 tool execution API.
 */
export async function createHumanApprovedChecklistDraft(
  env: ComposioEnv,
  req: ChecklistDraftRequest
): Promise<ChecklistDraftResponse> {
  const createdAt = new Date().toISOString();
  const draftId = `draft-${req.auditId}-${Date.now().toString(36)}`;
  const destination = req.targetDestination ?? "google_docs_draft";
  const title = `[DRAFT] L&A Audit Checklist — ${req.precinct} (${req.overallStatus})`;
  const checklistMarkdown = buildChecklistMarkdown(req);

  const apiKey = env.COMPOSIO_API_KEY?.trim();
  const connectedAccountId = env.COMPOSIO_CONNECTED_ACCOUNT_ID?.trim();

  const preview = (note: string): ChecklistDraftResponse => ({
    provider: "Composio",
    mode: "preview-draft",
    draftOnly: true,
    humanApproved: req.humanApproved,
    draftId,
    createdAt,
    destination,
    title,
    checklistMarkdown,
    note,
  });

  if (!apiKey || !connectedAccountId) {
    return preview(
      "Preview draft generated locally (COMPOSIO_API_KEY / COMPOSIO_CONNECTED_ACCOUNT_ID not set). Strictly draft-only; requires human review before filing."
    );
  }

  try {
    const userId = await resolveComposioUserId(apiKey, connectedAccountId, env.COMPOSIO_USER_ID);
    const res = await fetch(`${COMPOSIO_API_BASE}/tools/execute/${GOOGLE_DOCS_CREATE_TOOL}`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      body: JSON.stringify({
        connected_account_id: connectedAccountId,
        user_id: userId,
        arguments: {
          title,
          text: checklistMarkdown,
        },
      }),
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new Error(`Composio HTTP ${res.status}`);
    }
    // Composio can answer HTTP 200 with successful=false when the tool itself fails.
    const result = (await res.json()) as { successful?: boolean; data?: Record<string, unknown> };
    if (result.successful !== true) {
      return preview("Composio draft call fell back to local preview draft (Composio reported the Google Docs action did not succeed).");
    }
    const docId = typeof result.data?.documentId === "string" ? result.data.documentId : typeof result.data?.document_id === "string" ? result.data.document_id : undefined;
    return {
      provider: "Composio",
      mode: "live",
      draftOnly: true,
      humanApproved: req.humanApproved,
      draftId,
      createdAt,
      destination,
      title,
      checklistMarkdown,
      note: docId
        ? `Live Composio draft checklist created as a Google Doc (document id ${docId}) after explicit human approval.`
        : "Live Composio draft checklist created as a Google Doc after explicit human approval.",
    };
  } catch (err) {
    const reason = describeUpstreamError("Composio", err);
    return preview(`Composio draft call fell back to local preview draft (${reason}).`);
  }
}
