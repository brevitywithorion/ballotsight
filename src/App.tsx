import { ArrowRight, ExternalLink, Github, ShieldCheck } from "lucide-react";
import { AuditWorkbench } from "./components/AuditWorkbench";
import { VideoPreview } from "./components/VideoPreview";

const GITHUB_URL = "https://github.com/brevitywithorion/ballotsight";

export default function App() {
  return (
    <div>
      <header className="navbar">
        <div className="container navbar-inner">
          <a href="#" className="brand" style={{ textDecoration: "none" }}>
            <span className="brand-mark">BS</span>
            <span>BallotSight</span>
          </a>
          <nav className="nav-links">
            <a href="#how-it-works">Architecture</a>
            <a href="#demo">Interactive Demo</a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Github size={16} /> GitHub (MIT)
            </a>
            <a href="#demo" className="btn btn-primary btn-sm">
              Try L&amp;A Demo
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <div className="eyebrow">
                <ShieldCheck size={15} /> Nebius AI Builder Hackathon · Civic Verification
              </div>
              <h1>Independent Vision Auditing for Election Logic &amp; Accuracy Tests.</h1>
              <p className="hero-sub">
                BallotSight watches pre-election Logic &amp; Accuracy (L&amp;A) test deck videos, reads ballot marks and
                printed tabulator results tapes with <strong>NVIDIA Nemotron 3.5 Super VL</strong> directly on{" "}
                <strong>Nebius Token Factory</strong>, independently recounts every contest in deterministic code, flags
                every discrepancy with timestamped frame evidence, cites jurisdiction L&amp;A statutes via{" "}
                <strong>Tavily</strong>, and drafts a human-approved checklist via <strong>Composio</strong>.
              </p>
              <div className="hero-actions">
                <a href="#demo" className="btn btn-primary">
                  Try Interactive L&amp;A Audit Demo <ArrowRight size={16} />
                </a>
                <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="btn btn-secondary">
                  <Github size={16} /> View MIT Source <ExternalLink size={14} />
                </a>
              </div>
              <div className="stack-pills">
                <span className="pill">Nebius Token Factory (Direct API)</span>
                <span className="pill">nvidia/Nemotron-3.5-Super-VL</span>
                <span className="pill">Deterministic TS Recount + SHA-256</span>
                <span className="pill">Tavily Statutory Citations</span>
                <span className="pill">Composio Draft-Only Sign-Off</span>
              </div>
            </div>

            <VideoPreview />
          </div>
        </section>

        <section id="how-it-works" className="section">
          <div className="container">
            <div className="section-header">
              <h2>Four-Stage Verifiable Audit Pipeline</h2>
              <p>
                Vision models read marks; deterministic code does the math. Every mismatch links back to the exact video
                timestamp and ballot frame.
              </p>
            </div>
            <div className="pipeline-grid">
              <div className="pipeline-step">
                <div className="step-num">01 · VISION EXTRACTION</div>
                <h3>Nemotron 3.5 Super VL</h3>
                <p>
                  Direct API call to <span className="mono">api.tokenfactory.nebius.com/v1/chat/completions</span> (no router)
                  reads ballot ovals, fill scores, and printed tabulator results tapes.
                </p>
              </div>
              <div className="pipeline-step">
                <div className="step-num">02 · DETERMINISTIC MATH</div>
                <h3>Independent Recount Engine</h3>
                <p>
                  Pure TypeScript tabulator enforces contest rules, counts undervotes &amp; overvotes, compares against
                  the printed tape, and signs an immutable SHA-256 audit receipt.
                </p>
              </div>
              <div className="pipeline-step">
                <div className="step-num">03 · RULE GROUNDING</div>
                <h3>Tavily Statutory Lookup</h3>
                <p>
                  Cites applicable state election code L&amp;A procedures (e.g., Tex. Elec. Code Ch. 129, A.R.S. § 16-449,
                  EAC guidelines) for handling flagged discrepancies.
                </p>
              </div>
              <div className="pipeline-step">
                <div className="step-num">04 · HUMAN SIGN-OFF</div>
                <h3>Composio Draft Checklist</h3>
                <p>
                  Strictly draft-only workflow requiring explicit human confirmation before creating an audit remediation
                  checklist packet.
                </p>
              </div>
            </div>
          </div>
        </section>

        <AuditWorkbench />
      </main>

      <footer className="footer">
        <div className="container" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <strong>BallotSight</strong> — Open-source MIT civic verification tool using fictional mock L&amp;A ballots.
          </div>
          <div style={{ display: "flex", gap: 16 }}>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub Repository
            </a>
            <a href="/api/health" target="_blank" rel="noreferrer">
              API Health
            </a>
            <a href="/api/decks" target="_blank" rel="noreferrer">
              Benchmark Decks JSON
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
