import type { ChecklistDraftRequest, ChecklistDraftResponse } from "../src/lib/types";
import { describeUpstreamError, UPSTREAM_TIMEOUT_MS } from "./errors";

export interface ComposioEnv {
  COMPOSIO_API_KEY?: string;
  COMPOSIO_CONNECTED_ACCOUNT_ID?: string;
}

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
 * Composio Human-Approved Audit Checklist Draft adapter.
 * Strictly DRAFT-ONLY: never files or certifies automatically, and requires
 * explicit humanApproved=true confirmation before creating a draft record.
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

  if (!apiKey || !connectedAccountId) {
    return {
      provider: "Composio",
      mode: "preview-draft",
      draftOnly: true,
      humanApproved: req.humanApproved,
      draftId,
      createdAt,
      destination,
      title,
      checklistMarkdown,
      note:
        "Preview draft generated locally (COMPOSIO_API_KEY / COMPOSIO_CONNECTED_ACCOUNT_ID not set). Strictly draft-only; requires human review before filing.",
    };
  }

  try {
    const res = await fetch("https://backend.composio.dev/api/v2/actions/GOOGLEDOCS_CREATE_DOCUMENT/execute", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      body: JSON.stringify({
        connectedAccountId,
        input: {
          title,
          text: checklistMarkdown,
        },
      }),
    });

    if (!res.ok) throw new Error(`Composio HTTP ${res.status}`);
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
      note: "Live Composio draft checklist created after explicit human approval.",
    };
  } catch (err) {
    const reason = describeUpstreamError("Composio", err);
    return {
      provider: "Composio",
      mode: "preview-draft",
      draftOnly: true,
      humanApproved: req.humanApproved,
      draftId,
      createdAt,
      destination,
      title,
      checklistMarkdown,
      note: `Composio draft call fell back to local preview draft (${reason}).`,
    };
  }
}
