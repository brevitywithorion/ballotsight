# BallotSight

**Independent Vision Auditing for Pre-Election Logic & Accuracy (L&A) Test Decks**

Built for the **Nebius AI Builder Hackathon** (MIT License).

BallotSight watches public pre-election Logic & Accuracy (L&A) test deck videos and ballot scans, reads ballot marks and printed tabulator results tapes via **NVIDIA Nemotron 3.5 Super VL** on **Nebius Token Factory** (direct API call, no third-party router), independently recounts votes in deterministic TypeScript code, flags every discrepancy with timestamped frame evidence and an immutable SHA-256 receipt, cites jurisdiction L&A statutes via **Tavily**, and drafts a human-approved audit checklist via **Composio**.

> **Neutral Civic Verification Framing:** All bundled test decks, candidates, and precincts are fictional mock L&A verification kits built solely to demonstrate pre-election tabulator accuracy testing.

---

## Architecture

1. **Direct Nebius Token Factory Vision Adapter (`worker/nebius.ts`)**
   - Calls `https://api.studio.nebius.com/v1/chat/completions` directly (no router) targeting `nvidia/Nemotron-3.5-Super-VL` (configurable via `NEBIUS_MODEL` and `NEBIUS_API_BASE`).
   - Extracts structured ballot marks, oval fill scores, confidence scores, and printed tabulator tape totals from ballot/tape images.
   - When `NEBIUS_API_KEY` is not set, cleanly runs in clearly-labeled `demo-replay` mode using the bundled mock L&A ground truth so judges can test every workflow immediately, switching seamlessly to `live` inference the moment `NEBIUS_API_KEY` is configured.

2. **Deterministic Recount Engine (`src/lib/recount.ts`)**
   - Pure TypeScript tabulation engine — LLMs never do the vote arithmetic.
   - Independently computes per-contest candidate totals, valid undervotes, and overvotes, diffs every row against the printed results tape, isolates causal ballot frames (e.g., `0:22` Ballot `LA-402-07` candidate swap and `0:27` Ballot `LA-402-11` missed light mark), and signs an immutable SHA-256 audit hash via Web Crypto.

3. **Tavily Jurisdiction Rule Lookup (`worker/tavily.ts`)**
   - Queries `https://api.tavily.com/search` at runtime when `TAVILY_API_KEY` is configured to cite applicable state L&A testing statutes and EAC guidance, with clearly-labeled verified cached statutory citations in demo mode.

4. **Composio Human-Approved Audit Checklist Draft (`worker/composio.ts`)**
   - Enforces a mandatory `humanApproved: true` gate and strictly creates **draft-only** sign-off checklists (never auto-files or auto-certifies).

---

## API Endpoints

- `GET /api/health` — Service status, direct Nebius Token Factory endpoint/model config, and live vs. demo mode indicators.
- `GET /api/decks` — Returns both pre-loaded mock L&A test decks (`planted-discrepancy-2026` and `clean-control-2026`).
- `POST /api/audit` — Runs Nemotron 3.5 Super VL extraction (or deterministic benchmark replay), deterministic recount, and Tavily jurisdiction citations.
- `POST /api/checklist` — Generates a human-approved, draft-only Composio L&A audit checklist packet.

---

## Local Setup & Tests

```bash
npm install
npm test          # Runs Vitest unit + Worker API tests
npm run typecheck # Runs TypeScript strict check
npm run build     # Builds Vite frontend (web-dist/) + esbuild Worker (worker-dist/)
npm run dev       # Local Vite dev server
```

### Environment Variables (Cloudflare Worker Secrets)

- `NEBIUS_API_KEY` — Nebius Token Factory API key (enables live `nvidia/Nemotron-3.5-Super-VL` calls)
- `NEBIUS_MODEL` — Optional override (default: `nvidia/Nemotron-3.5-Super-VL`)
- `NEBIUS_API_BASE` — Optional override (default: `https://api.studio.nebius.com/v1`)
- `TAVILY_API_KEY` — Tavily API key for live jurisdiction statutory search
- `COMPOSIO_API_KEY` + `COMPOSIO_CONNECTED_ACCOUNT_ID` — Composio credentials for live draft-only Google Docs checklist creation

---

## License

MIT — see [LICENSE](./LICENSE).
