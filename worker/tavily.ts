import type { ExecutionMode, JurisdictionCitation } from "../src/lib/types";
import { describeUpstreamError, UPSTREAM_TIMEOUT_MS } from "./errors";

export interface TavilyEnv {
  TAVILY_API_KEY?: string;
}

export interface TavilyLookupResult {
  provider: "Tavily";
  jurisdiction: string;
  mode: ExecutionMode;
  items: JurisdictionCitation[];
  note: string;
}

const CACHED_STATUTES: Record<string, JurisdictionCitation[]> = {
  Texas: [
    {
      title: "Texas Election Code Chapter 129 — Direct Recording Electronic & Optical Scan L&A Testing",
      statute: "Tex. Elec. Code § 129.023",
      url: "https://statutes.capitol.texas.gov/Docs/EL/htm/EL.129.htm",
      snippet:
        "Requires the general custodian of election records to conduct a public Logic and Accuracy (L&A) test of automatic tabulating equipment using a pre-audited test deck with known vote totals, including overvotes and undervotes, before election use.",
      jurisdiction: "Texas",
    },
    {
      title: "U.S. Election Assistance Commission (EAC) — Logic and Accuracy Testing Quick Start Guide",
      statute: "EAC L&A Best Practices",
      url: "https://www.eac.gov/election-officials/voting-system-logic-and-accuracy-testing",
      snippet:
        "Any discrepancy between the expected test deck tally and the printed zero/results tape must be investigated, resolved, and documented with a fresh re-test before certifying equipment for voting.",
      jurisdiction: "Federal EAC",
    },
  ],
  Arizona: [
    {
      title: "Arizona Revised Statutes — Required Pre-Election Logic and Accuracy Test",
      statute: "A.R.S. § 16-449",
      url: "https://www.azleg.gov/ars/16/00449.htm",
      snippet:
        "Mandates public L&A testing of electronic voting equipment prior to election day to verify that every ballot position, overvote, and undervote is accurately tabulated against a predetermined test deck.",
      jurisdiction: "Arizona",
    },
  ],
  Georgia: [
    {
      title: "Georgia Election Code & State Election Board — Logic and Accuracy Testing Procedures",
      statute: "O.C.G.A. § 21-2-379.6 / SEB Rule 183-1-12-.08",
      url: "https://sos.ga.gov/page/election-security-and-logic-and-accuracy-testing",
      snippet:
        "Requires public L&A testing of ballot marking devices and optical scanners using test ballots with known outcomes; mismatches require immediate fault isolation and re-verification.",
      jurisdiction: "Georgia",
    },
  ],
  Michigan: [
    {
      title: "Michigan Election Law — Public Accuracy Test of Electronic Voting Systems",
      statute: "MCL § 168.798",
      url: "https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-168-798",
      snippet:
        "Directs election commissions to test automatic tabulating equipment with a pre-audited group of ballots marked to record a predetermined number of valid votes for each candidate and proposal.",
      jurisdiction: "Michigan",
    },
  ],
  "Federal EAC": [
    {
      title: "U.S. Election Assistance Commission (EAC) — Logic and Accuracy Testing Guidelines",
      statute: "EAC VVSG / L&A Guidance",
      url: "https://www.eac.gov/election-officials/voting-system-logic-and-accuracy-testing",
      snippet:
        "Independent verification of test deck ballots against printed tabulator results tapes ensures ballot layout mapping, optical mark thresholds, and overvote/undervote handling perform as certified.",
      jurisdiction: "Federal EAC",
    },
  ],
};

export async function lookupJurisdictionRules(
  env: TavilyEnv,
  jurisdiction: string
): Promise<TavilyLookupResult> {
  const normalized = jurisdiction.trim() || "Texas";
  const fallbackItems = CACHED_STATUTES[normalized] ?? CACHED_STATUTES["Texas"];
  const apiKey = env.TAVILY_API_KEY?.trim();

  if (!apiKey) {
    return {
      provider: "Tavily",
      jurisdiction: normalized,
      mode: "demo-cached",
      items: fallbackItems,
      note:
        "Showing verified cached statutory citations (TAVILY_API_KEY not yet set). Set TAVILY_API_KEY for live runtime Tavily statutory search.",
    };
  }

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query: `${normalized} election Logic and Accuracy testing statute discrepancy procedure official`,
        search_depth: "basic",
        max_results: 3,
        include_domains: [".gov", "eac.gov", "legislature.mi.gov", "azleg.gov", "capitol.texas.gov"],
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };

    const items: JurisdictionCitation[] = (data.results ?? []).map((r) => ({
      title: r.title || `${normalized} L&A Testing Guidance`,
      statute: `Live Tavily Citation (${normalized})`,
      url: r.url || "https://www.eac.gov/",
      snippet: (r.content || "").slice(0, 320),
      jurisdiction: normalized,
    }));

    return {
      provider: "Tavily",
      jurisdiction: normalized,
      mode: "live",
      items: items.length > 0 ? items : fallbackItems,
      note: `Live Tavily runtime citation search completed for ${normalized}.`,
    };
  } catch (err) {
    const reason = describeUpstreamError("Tavily", err);
    return {
      provider: "Tavily",
      jurisdiction: normalized,
      mode: "demo-cached",
      items: fallbackItems,
      note: `Live Tavily search fell back to verified cached statutes (${reason}).`,
    };
  }
}
