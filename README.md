# BallotSight

**Independent Vision Auditing for Pre-Election Logic & Accuracy (L&A) Test Decks**

Built for the **Nebius AI Builder Hackathon** (MIT License).

BallotSight watches public pre-election Logic & Accuracy (L&A) test deck videos and ballot scans, reads ballot marks and printed tabulator results tapes via **NVIDIA Nemotron 3.5 Super VL** on **Nebius Token Factory** (direct API call, no third-party router), independently recounts votes in deterministic TypeScript code, flags every discrepancy with timestamped frame evidence and an immutable SHA-256 receipt, cites jurisdiction L&A statutes via **Tavily**, and drafts a human-approved audit checklist via **Composio**.

> **Neutral Civic Verification Framing:** All bundled test decks, candidates, and precincts are fictional mock L&A verification kits built solely to demonstrate pre-election tabulator accuracy testing.

---

**Live demo:** https://ballotsight.ahflipper.workers.dev

## Bundled benchmark (1:1 alignment)

The preloaded workbench decks are generated directly from [`public/media/benchmark-cases.json`](./public/media/benchmark-cases.json), so the ballot scans, thermal tapes, `la-test-deck-discrepancy.mp4`, the 30-second sample video and the recount engine all describe the same data.

| Deck | Workbench ID | Ballots | Printed tape | Checksum | Expected |
| --- | --- | --- | --- | --- | --- |
| A — Clean Control | `clean-control-2026` | `deck-a-ballot-01..06.png` | `tape-clean.png` | `654D-E1C8` | PASS, 0 discrepancies |
| B — Planted Discrepancy | `planted-discrepancy-2026` | `deck-b-ballot-01..06.png` | `tape-discrepancy.png` | `F2A4-B8F2` | 2 discrepancies |

Contests: COUNTY CLERK, PROPOSITION A, SCHOOL BOARD DISTRICT 3, PRECINCT CONSTABLE. Video sample frames: Ballot #1 `00:01.2`, #2 `00:03.6`, #3 `00:06.0`, #4 `00:08.4`, #5 `00:10.8`, #6 `00:13.2`; results tape `00:16.2`.

## Architecture

1. **Direct Nebius Token Factory Vision Adapter (`worker/nebius.ts`)**
   - Calls `https://api.tokenfactory.nebius.com/v1/chat/completions` directly (no router) targeting `nvidia/Nemotron-3.5-Super-VL` (configurable via `NEBIUS_MODEL` and `NEBIUS_API_BASE`).
   - When live, loads the selected deck's bundled ballot scans and printed tape from static assets (or the judge's uploaded images) and sends them to the model, which reads the ballot marks. Requests time out after 25 s, and failures fall back to a labeled replay that reports only a safe reason (HTTP status, timeout) — never a secret.
   - When `NEBIUS_API_KEY` is not set, cleanly runs in clearly-labeled `demo-replay` mode using the bundled mock L&A ground truth so judges can test every workflow immediately, switching seamlessly to `live` inference the moment `NEBIUS_API_KEY` is configured.

2. **Deterministic Recount Engine (`src/lib/recount.ts`)**
   - Pure TypeScript tabulation engine — LLMs never do the vote arithmetic.
   - Independently computes per-contest candidate totals, valid undervotes, and overvotes, diffs every row against the printed results tape, isolates causal ballot frames. On the bundled **Bexar Test Precinct 042** benchmark (Deck B) it catches **Ballot #3 at `00:06.0`** (Proposition A filled FOR, tape recorded AGAINST) and **Ballot #5 at `00:10.8`** (County Clerk filled MARIA VASQUEZ, tape recorded an undervote), and signs an immutable SHA-256 audit hash via Web Crypto.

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

### Hardening

- Security headers on every response: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`.
- `/api/*` responses are `Cache-Control: no-store`.
- JSON bodies are capped at 2 MiB (`413`); malformed JSON or unknown `deckId` → `400`; non-JSON content type → `415`; unsupported method → `405` with `Allow`.
- Live smoke test against any deployment:

```bash
node scripts/live-smoke.mjs https://ballotsight.ahflipper.workers.dev
# or: npm run smoke
```

The smoke test checks the landing page, media, health, both decks' exact discrepancy math, the checklist approval gate, the 400/405/413/404 guards, and prints whether `NEBIUS_API_KEY`, `TAVILY_API_KEY` and `COMPOSIO_API_KEY` are active. Once `NEBIUS_API_KEY` is set as a Worker secret it also asserts Deck B runs in `live` mode.

---

## Local Setup & Tests

```bash
npm install
npm test          # Runs Vitest unit + Worker API tests
npm run typecheck # Runs TypeScript strict check
npm run build     # Builds Vite frontend (web-dist/) + esbuild Worker (worker-dist/)
npm run dev       # Local Vite dev server
npm run smoke     # Live smoke test against the deployed Worker
```

### Environment Variables (Cloudflare Worker Secrets)

- `NEBIUS_API_KEY` — Nebius Token Factory API key (enables live `nvidia/Nemotron-3.5-Super-VL` calls)
- `NEBIUS_MODEL` — Optional override (default: `nvidia/Nemotron-3.5-Super-VL`)
- `NEBIUS_API_BASE` — Optional override (default: `https://api.tokenfactory.nebius.com/v1`)
- `TAVILY_API_KEY` — Tavily API key for live jurisdiction statutory search
- `COMPOSIO_API_KEY` + `COMPOSIO_CONNECTED_ACCOUNT_ID` — Composio credentials for live draft-only Google Docs checklist creation

---

## License

MIT — see [LICENSE](./LICENSE).
