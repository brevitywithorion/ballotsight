import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  FileUp,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { AuditApiResponse, ChecklistDraftResponse } from "../lib/types";
import { MOCK_CONTESTS, PLANTED_DISCREPANCY_DECK } from "../lib/decks";

type WorkbenchTab = "planted-discrepancy-2026" | "clean-control-2026" | "custom";

const JURISDICTIONS = ["Texas", "Arizona", "Georgia", "Michigan", "Federal EAC"];

export function AuditWorkbench() {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("planted-discrepancy-2026");
  const [jurisdiction, setJurisdiction] = useState<string>("Texas");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditApiResponse | null>(null);

  // Custom upload / custom tape controls
  const [ballotImageName, setBallotImageName] = useState<string>("");
  const [ballotImageDataUrl, setBallotImageDataUrl] = useState<string | undefined>(undefined);
  const [tapeImageName, setTapeImageName] = useState<string>("");
  const [tapeImageDataUrl, setTapeImageDataUrl] = useState<string | undefined>(undefined);
  // Custom fault simulator starts from Deck B's printed tape (checksum F2A4-B8F2).
  const [customPropForTape, setCustomPropForTape] = useState<number>(2);
  const [customPropAgainstTape, setCustomPropAgainstTape] = useState<number>(4);
  const [customVasquezTape, setCustomVasquezTape] = useState<number>(3);
  const [customClerkUndervotes, setCustomClerkUndervotes] = useState<number>(1);

  // Composio checklist draft state
  const [reviewerName, setReviewerName] = useState<string>("Precinct L&A Observer");
  const [humanApproved, setHumanApproved] = useState<boolean>(false);
  const [draftLoading, setDraftLoading] = useState<boolean>(false);
  const [draftResult, setDraftResult] = useState<ChecklistDraftResponse | null>(null);

  async function runAudit(tab: WorkbenchTab, jur: string) {
    setLoading(true);
    setError(null);
    setDraftResult(null);
    try {
      const payload =
        tab === "custom"
          ? {
              deckId: "custom-upload",
              deckName: ballotImageName ? `Custom Upload (${ballotImageName})` : "Custom Judge L&A Audit",
              precinct: "Custom Judge Verification Station",
              jurisdiction: jur,
              contests: MOCK_CONTESTS,
              customBallots: PLANTED_DISCREPANCY_DECK.ballots,
              customTape: PLANTED_DISCREPANCY_DECK.printedTape.map((row) => {
                if (row.contestId === "prop_a") {
                  return { ...row, optionCounts: { ...row.optionCounts, for: customPropForTape, against: customPropAgainstTape } };
                }
                if (row.contestId === "county_clerk") {
                  return {
                    ...row,
                    optionCounts: { ...row.optionCounts, vasquez: customVasquezTape },
                    undervotes: customClerkUndervotes,
                  };
                }
                return row;
              }),
              ballotImageDataUrl,
              tapeImageDataUrl,
            }
          : { deckId: tab, jurisdiction: jur };

      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`Audit API HTTP ${res.status}`);
      const data = (await res.json()) as AuditApiResponse;
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run audit");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (activeTab !== "custom") {
      void runAudit(activeTab, jurisdiction);
    }
  }, [activeTab, jurisdiction]);

  function handleFileRead(
    file: File | undefined,
    setName: (n: string) => void,
    setDataUrl: (u: string | undefined) => void
  ) {
    if (!file) return;
    setName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleGenerateChecklist() {
    if (!result || !humanApproved) return;
    setDraftLoading(true);
    try {
      const res = await fetch("/api/checklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          auditId: result.report.auditId,
          deckName: result.report.deckName,
          precinct: result.report.precinct,
          jurisdiction,
          overallStatus: result.report.overallStatus,
          totalDiscrepancies: result.report.totalDiscrepancies,
          auditHashSha256: result.report.auditHashSha256,
          reviewerName,
          humanApproved,
          discrepancySummaries: result.report.discrepancies.map(
            (d) => `[${d.timestampLabel}] ${d.ballotId} (${d.contestTitle}): expected ${d.expectedMark}, tape reported ${d.tapeReported}`
          ),
          targetDestination: "google_docs_draft",
        }),
      });
      if (!res.ok) throw new Error(`Checklist API HTTP ${res.status}`);
      const data = (await res.json()) as ChecklistDraftResponse;
      setDraftResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checklist draft failed");
    } finally {
      setDraftLoading(false);
    }
  }

  const isClean = activeTab === "clean-control-2026";
  const tapePreviewSrc = isClean ? "/media/tape-clean.png" : "/media/tape-discrepancy.png";
  const evidence = result?.deckEvidence;
  const ballotGallery =
    evidence?.ballotImages.map((b) => b.imagePath).filter((p): p is string => Boolean(p)) ??
    (isClean
      ? [1, 2, 3, 4, 5, 6].map((n) => `/media/deck-a-ballot-0${n}.png`)
      : [1, 2, 3, 4, 5, 6].map((n) => `/media/deck-b-ballot-0${n}.png`));

  return (
    <section id="demo" className="section">
      <div className="container">
        <div className="section-header">
          <h2>Interactive Logic &amp; Accuracy Audit Workbench</h2>
          <p>
            Run a pre-loaded mock L&amp;A test deck or upload your own ballot &amp; results tape images. Every tally is
            computed deterministically in TypeScript and hashed with SHA-256.
          </p>
        </div>

        <div className="card">
          <div className="workbench-controls">
            <div className="tab-group">
              <button
                type="button"
                className={"tab-btn " + (activeTab === "planted-discrepancy-2026" ? "active" : "")}
                onClick={() => setActiveTab("planted-discrepancy-2026")}
              >
                Planted Discrepancy Deck (2 Caught)
              </button>
              <button
                type="button"
                className={"tab-btn " + (activeTab === "clean-control-2026" ? "active" : "")}
                onClick={() => setActiveTab("clean-control-2026")}
              >
                Clean Control Deck (0 Discrepancies)
              </button>
              <button
                type="button"
                className={"tab-btn " + (activeTab === "custom" ? "active" : "")}
                onClick={() => setActiveTab("custom")}
              >
                Upload Ballot / Tape
              </button>
            </div>

            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <label style={{ fontSize: "0.84rem", color: "#9eb0cc" }}>
                Jurisdiction:{" "}
                <select
                  className="select-input"
                  value={jurisdiction}
                  onChange={(e) => setJurisdiction(e.target.value)}
                >
                  {JURISDICTIONS.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={loading}
                onClick={() => void runAudit(activeTab, jurisdiction)}
              >
                <RefreshCw size={14} />
                {loading ? "Auditing..." : "Run L&A Audit"}
              </button>
            </div>
          </div>

          {activeTab === "custom" && (
            <div
              style={{
                background: "#0b1322",
                border: "1px solid rgba(56, 189, 248, 0.25)",
                borderRadius: 12,
                padding: 16,
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <FileUp size={16} color="#38bdf8" />
                <strong>Custom Ballot / Results Tape Upload &amp; Fault Simulator</strong>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                    Ballot Frame Image (PNG/JPG)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileRead(e.target.files?.[0], setBallotImageName, setBallotImageDataUrl)}
                  />
                  {ballotImageName && <div className="mono" style={{ fontSize: "0.75rem", marginTop: 4 }}>{ballotImageName}</div>}
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                    Printed Tabulator Tape Image (PNG/JPG)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileRead(e.target.files?.[0], setTapeImageName, setTapeImageDataUrl)}
                  />
                  {tapeImageName && <div className="mono" style={{ fontSize: "0.75rem", marginTop: 4 }}>{tapeImageName}</div>}
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                    Tape — Proposition A FOR (Hand count: 3)
                  </label>
                  <input
                    type="number"
                    className="text-input"
                    min={0}
                    max={6}
                    value={customPropForTape}
                    onChange={(e) => setCustomPropForTape(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                    Tape — Proposition A AGAINST (Hand count: 3)
                  </label>
                  <input
                    type="number"
                    className="text-input"
                    min={0}
                    max={6}
                    value={customPropAgainstTape}
                    onChange={(e) => setCustomPropAgainstTape(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                    Tape — County Clerk MARIA VASQUEZ (Hand count: 4)
                  </label>
                  <input
                    type="number"
                    className="text-input"
                    min={0}
                    max={6}
                    value={customVasquezTape}
                    onChange={(e) => setCustomVasquezTape(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                    Tape — County Clerk Undervotes (Hand count: 0)
                  </label>
                  <input
                    type="number"
                    className="text-input"
                    min={0}
                    max={6}
                    value={customClerkUndervotes}
                    onChange={(e) => setCustomClerkUndervotes(Number(e.target.value))}
                  />
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={loading}
                  onClick={() => void runAudit("custom", jurisdiction)}
                >
                  Submit Custom Audit to /api/audit
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="evidence-card" style={{ marginBottom: 16 }}>
              <strong>Audit Error:</strong> {error}
            </div>
          )}

          {result && (
            <>
              <div className="summary-strip">
                <div className="metric-box">
                  <div className="metric-label">Audit Verdict</div>
                  <div className="metric-value">
                    {result.report.overallStatus === "PASS" ? (
                      <span className="badge badge-pass">
                        <CheckCircle2 size={14} /> PASS (0 DISCREPANCIES)
                      </span>
                    ) : (
                      <span className="badge badge-fail">
                        <AlertTriangle size={14} /> {result.report.totalDiscrepancies} DISCREPANCIES
                      </span>
                    )}
                  </div>
                </div>
                <div className="metric-box">
                  <div className="metric-label">Ballots Audited</div>
                  <div className="metric-value">{result.report.totalBallotsAudited}</div>
                </div>
                <div className="metric-box">
                  <div className="metric-label">Vision Model (Nebius Direct)</div>
                  <div style={{ marginTop: 6 }}>
                    <span className="badge badge-info">
                      <Cpu size={13} /> {result.vision.mode}
                    </span>
                    <div className="mono" style={{ fontSize: "0.73rem", color: "#9eb0cc", marginTop: 4 }}>
                      {result.vision.model}
                    </div>
                  </div>
                </div>
                <div className="metric-box">
                  <div className="metric-label">Immutable SHA-256 Receipt</div>
                  <div className="mono" style={{ fontSize: "0.76rem", color: "#7dd3fc", marginTop: 8, wordBreak: "break-all" }}>
                    {result.report.auditHashSha256.slice(0, 24)}…
                  </div>
                </div>
              </div>

              <div style={{ fontSize: "0.84rem", color: "#9eb0cc", marginBottom: 16 }}>
                <strong style={{ color: "#f1f5fb" }}>{result.report.deckName}</strong> · {result.report.precinct}
                {evidence?.benchmarkDeck ? ` · Benchmark Deck ${evidence.benchmarkDeck}` : ""}
                {result.report.tapeChecksum ? (
                  <>
                    {" "}· Tape checksum <span className="mono" style={{ color: "#7dd3fc" }}>{result.report.tapeChecksum}</span>
                  </>
                ) : null}
                {evidence?.tapePrintedAt ? ` · Printed ${evidence.tapePrintedAt}` : ""}
                <div style={{ marginTop: 4 }}>{result.vision.note}</div>
              </div>

              <div className="workbench-grid">
                <div>
                  <h3 style={{ marginTop: 0, marginBottom: 12 }}>Independent Recount vs. Printed Results Tape</h3>
                  {result.report.contests.map((contest) => (
                    <div
                      key={contest.contestId}
                      style={{
                        background: "#0b1322",
                        border: "1px solid var(--border)",
                        borderRadius: 12,
                        padding: 14,
                        marginBottom: 14,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                        <strong>{contest.contestTitle}</strong>
                        <span className={"badge " + (contest.status === "MATCH" ? "badge-pass" : "badge-fail")}>
                          {contest.status}
                        </span>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Choice</th>
                              <th>Independent</th>
                              <th>Printed Tape</th>
                              <th>Delta</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {contest.options.map((opt) => (
                              <tr key={opt.optionId}>
                                <td>{opt.optionLabel}</td>
                                <td className="mono">{opt.independentCount}</td>
                                <td className="mono">{opt.tapeCount}</td>
                                <td
                                  className="mono"
                                  style={{ color: opt.delta === 0 ? "#4ade80" : "#fb7185", fontWeight: 700 }}
                                >
                                  {opt.delta > 0 ? `+${opt.delta}` : opt.delta}
                                </td>
                                <td>
                                  <span className={"badge " + (opt.status === "MATCH" ? "badge-pass" : "badge-fail")}>
                                    {opt.status}
                                  </span>
                                </td>
                              </tr>
                            ))}
                            <tr>
                              <td style={{ color: "#9eb0cc" }}>Undervotes</td>
                              <td className="mono">{contest.independentUndervotes}</td>
                              <td className="mono">{contest.tapeUndervotes}</td>
                              <td
                                className="mono"
                                style={{ color: contest.undervoteDelta === 0 ? "#4ade80" : "#fb7185", fontWeight: 700 }}
                              >
                                {contest.undervoteDelta > 0 ? `+${contest.undervoteDelta}` : contest.undervoteDelta}
                              </td>
                              <td>
                                <span className={"badge " + (contest.undervoteDelta === 0 ? "badge-pass" : "badge-fail")}>
                                  {contest.undervoteDelta === 0 ? "MATCH" : "MISMATCH"}
                                </span>
                              </td>
                            </tr>
                            <tr>
                              <td style={{ color: "#9eb0cc" }}>Overvotes</td>
                              <td className="mono">{contest.independentOvervotes}</td>
                              <td className="mono">{contest.tapeOvervotes}</td>
                              <td
                                className="mono"
                                style={{ color: contest.overvoteDelta === 0 ? "#4ade80" : "#fb7185", fontWeight: 700 }}
                              >
                                {contest.overvoteDelta > 0 ? `+${contest.overvoteDelta}` : contest.overvoteDelta}
                              </td>
                              <td>
                                <span className={"badge " + (contest.overvoteDelta === 0 ? "badge-pass" : "badge-fail")}>
                                  {contest.overvoteDelta === 0 ? "MATCH" : "MISMATCH"}
                                </span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}

                  <div style={{ marginTop: 18 }}>
                    <h3 style={{ marginBottom: 8 }}>Frame-by-Frame Audit Timeline</h3>
                    <div className="timeline-bar">
                      {result.report.timeline.map((pt) => (
                        <span
                          key={pt.ballotId}
                          className={"timeline-chip" + (pt.diverged ? " diverged" : "")}
                          title={`${pt.ballotId} @ ${pt.timestampLabel}`}
                        >
                          {pt.timestampLabel} · {pt.ballotId}
                          {pt.diverged ? " ⚠" : " ✓"}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 style={{ marginTop: 0, marginBottom: 12 }}>Causal Frame Evidence &amp; Results Tape</h3>

                  {result.report.discrepancies.length === 0 ? (
                    <div
                      style={{
                        background: "var(--emerald-bg)",
                        border: "1px solid rgba(34, 197, 94, 0.35)",
                        borderRadius: 12,
                        padding: 14,
                        marginBottom: 14,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#4ade80", fontWeight: 700 }}>
                        <ShieldCheck size={17} /> Zero Discrepancies Found
                      </div>
                      <p style={{ margin: "6px 0 0", fontSize: "0.86rem", color: "#cbd5e1" }}>
                        Every ballot mark, intentional undervote, and intentional overvote matched the printed tabulator
                        tape.
                      </p>
                    </div>
                  ) : (
                    result.report.discrepancies.map((disc) => (
                      <div key={disc.id} className="evidence-card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span className="badge badge-fail">{disc.timestampLabel} · {disc.ballotId}</span>
                          <span className="mono" style={{ fontSize: "0.75rem", color: "#fda4af" }}>
                            Fill {Math.round(disc.bubbleFillScore * 100)}% · Conf {Math.round(disc.confidence * 100)}%
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, marginTop: 8 }}>{disc.contestTitle}</div>
                        <div style={{ fontSize: "0.84rem", marginTop: 6 }}>
                          <div>
                            <strong>Nemotron VL Read:</strong> <span style={{ color: "#4ade80" }}>{disc.expectedMark}</span>
                          </div>
                          <div>
                            <strong>Printed Tape:</strong> <span style={{ color: "#fb7185" }}>{disc.tapeReported}</span>
                          </div>
                        </div>
                        <p style={{ margin: "8px 0 0", fontSize: "0.82rem", color: "#cbd5e1" }}>{disc.reason}</p>
                        {disc.videoSegment && (
                          <div className="mono" style={{ fontSize: "0.74rem", color: "#9eb0cc", marginTop: 6 }}>
                            Video segment {disc.videoSegment[0]}–{disc.videoSegment[1]} · sample frame {disc.timestampLabel}
                          </div>
                        )}
                        {disc.imagePath && (
                          <a href={disc.imagePath} target="_blank" rel="noreferrer">
                            <img
                              src={disc.imagePath}
                              alt={`Causal frame evidence: ${disc.ballotId}`}
                              className="media-thumb"
                              style={{ marginTop: 10 }}
                            />
                          </a>
                        )}
                      </div>
                    ))
                  )}

                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                      Printed Tabulator Results Tape ({isClean ? "Deck A · Clean Control" : "Deck B · Planted Discrepancy"}
                      {result.report.tapeChecksum ? ` · ${result.report.tapeChecksum}` : ""})
                    </div>
                    <img src={evidence?.tapeImagePath ?? tapePreviewSrc} alt="Printed tabulator results tape" className="media-thumb" />
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: "0.8rem", color: "#9eb0cc", marginBottom: 6 }}>
                      All {ballotGallery.length} Inspected Ballot Scans ({isClean ? "Deck A" : "Deck B"})
                    </div>
                    <div className="ballot-gallery">
                      {ballotGallery.map((src) => (
                        <img key={src} src={src} alt="Scanned mock L&A ballot" className="media-thumb" />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tavily Citations + Composio Human-Approved Draft */}
              <div className="workbench-grid" style={{ marginTop: 24 }}>
                <div style={{ background: "#0b1322", border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <strong style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <BookOpen size={16} color="#38bdf8" /> Tavily Jurisdiction L&amp;A Rule Citations
                    </strong>
                    <span className="badge badge-info">{result.citations.mode}</span>
                  </div>
                  <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: "#9eb0cc" }}>{result.citations.note}</p>
                  {result.citations.items.map((cit) => (
                    <div
                      key={cit.url + cit.statute}
                      style={{
                        borderTop: "1px solid var(--border)",
                        paddingTop: 10,
                        marginTop: 10,
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                        <a href={cit.url} target="_blank" rel="noreferrer">
                          {cit.statute} — {cit.title}
                        </a>
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#9eb0cc" }}>{cit.snippet}</p>
                    </div>
                  ))}
                </div>

                <div style={{ background: "#0b1322", border: "1px solid var(--border)", borderRadius: 12, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <strong style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <ClipboardCheck size={16} color="#4ade80" /> Composio Audit Checklist Draft
                    </strong>
                    <span className="badge badge-amber">DRAFT-ONLY GATE</span>
                  </div>
                  <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "#9eb0cc" }}>
                    BallotSight never files or certifies automatically. Confirm human review to generate a draft sign-off
                    checklist via Composio.
                  </p>
                  <div style={{ display: "grid", gap: 10 }}>
                    <input
                      type="text"
                      className="text-input"
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="Reviewer Name / Title"
                    />
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: "0.84rem", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={humanApproved}
                        onChange={(e) => setHumanApproved(e.target.checked)}
                        style={{ marginTop: 3 }}
                      />
                      <span>
                        I have reviewed the independent recount and causal frame evidence and authorize creating a{" "}
                        <strong>draft-only</strong> audit checklist.
                      </span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!humanApproved || draftLoading}
                      onClick={() => void handleGenerateChecklist()}
                    >
                      {draftLoading ? "Generating Draft..." : "Generate Human-Approved Draft Checklist"}
                    </button>
                  </div>

                  {draftResult && (
                    <div style={{ marginTop: 14 }}>
                      <div style={{ fontSize: "0.78rem", color: "#4ade80", marginBottom: 6 }}>
                        {draftResult.note}
                      </div>
                      <pre className="checklist-pre">{draftResult.checklistMarkdown}</pre>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
