/** Verified leading-frontier token prices. Historical in-effect prices, not later Epoch cuts. */

import { blendPrice } from "./derive.ts";
import type {
  FrontierLeaderAnchor,
  FrontierLeaderMonth,
  FrontierLeaderTransition,
  FrontierLeadersFile,
} from "./types.ts";

export const LEADER_LAST_UPDATED = "2026-12-22";
export const LEADER_AS_OF_2026 = "2026-12-22";
export const LEADER_BLEND_FORMULA = "(3 * input + output) / 4";
export const ADA_FALLBACK_NOTE =
  "GPT-Ada (max) (ECI 177.39, OpenAI) leads with no public API price (limited access); showing highest-ECI priced model GPT-6.3 Astra (max) ($8/$40, $16.00 blend, ECI 174.75)";
export const ADA_BADGE = "Highest-ECI priced; GPT-Ada (ECI 177.39) has no public price";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function priced(input: number, output: number): Pick<FrontierLeaderTransition, "input_per_million" | "output_per_million" | "blend_per_million" | "price_status"> {
  return {
    input_per_million: input,
    output_per_million: output,
    blend_per_million: round6(blendPrice(input, output)),
    price_status: "priced",
  };
}

function missing(): Pick<FrontierLeaderTransition, "input_per_million" | "output_per_million" | "blend_per_million" | "price_status"> {
  return {
    input_per_million: null,
    output_per_million: null,
    blend_per_million: null,
    price_status: "missing",
  };
}

/** Exact verified leader changes. End dates are the next start, exclusive, except the open last row. */
export const VERIFIED_TRANSITIONS: FrontierLeaderTransition[] = [
  {
    start: "2023-02-24",
    end: "2023-03-14",
    name: "LLaMA-65B",
    id_model_version: "LLaMA-65B",
    organization: "Meta AI",
    eci: 100.72,
    ...missing(),
    sources: [],
    note: "Open weights, no official API price.",
  },
  {
    start: "2023-03-14",
    end: "2023-11-06",
    name: "GPT-4 (Mar 2023)",
    id_model_version: "gpt-4-0314",
    organization: "OpenAI",
    eci: 122.76,
    ...priced(30, 60),
    sources: ["https://web.archive.org/web/20230401063613/https://openai.com/pricing"],
    note: "",
  },
  {
    start: "2023-11-06",
    end: "2024-02-29",
    name: "GPT-4 Turbo Preview (Nov 2023)",
    id_model_version: "gpt-4-1106-preview",
    organization: "OpenAI",
    eci: 124.98,
    ...priced(10, 30),
    sources: [
      "https://openai.com/index/new-models-and-developer-products-announced-at-devday/",
      "https://web.archive.org/web/20231130101621/https://openai.com/pricing",
    ],
    note: "",
  },
  {
    start: "2024-02-29",
    end: "2024-04-09",
    name: "Claude 3 Opus",
    id_model_version: "claude-3-opus-20240229",
    organization: "Anthropic",
    eci: 125.94,
    ...priced(15, 75),
    sources: [
      "https://www.anthropic.com/news/claude-3-family",
      "https://web.archive.org/web/20240304143754/https://anthropic.com/api",
    ],
    note: "",
  },
  {
    start: "2024-04-09",
    end: "2024-05-13",
    name: "GPT-4 Turbo (Apr 2024)",
    id_model_version: "gpt-4-turbo-2024-04-09",
    organization: "OpenAI",
    eci: 126.26,
    ...priced(10, 30),
    sources: [
      "https://web.archive.org/web/20240427231923/https://openai.com/pricing",
      "https://web.archive.org/web/20240502185457/https://openai.com/api/pricing/",
    ],
    note: "",
  },
  {
    start: "2024-05-13",
    end: "2024-06-20",
    name: "GPT-4o (May 2024)",
    id_model_version: "gpt-4o-2024-05-13",
    organization: "OpenAI",
    eci: 128.58,
    ...priced(5, 15),
    sources: ["https://web.archive.org/web/20240601154721/https://openai.com/api/pricing/"],
    note: "",
  },
  {
    start: "2024-06-20",
    end: "2024-09-12",
    name: "Claude 3.5 Sonnet (Jun 2024)",
    id_model_version: "claude-3-5-sonnet-20240620",
    organization: "Anthropic",
    eci: 130,
    ...priced(3, 15),
    sources: [
      "https://www.anthropic.com/news/claude-3-5-sonnet",
      "https://web.archive.org/web/20240620172520/https://anthropic.com/pricing",
    ],
    note: "",
  },
  {
    start: "2024-09-12",
    end: "2024-12-17",
    name: "o1-mini (high)",
    id_model_version: "o1-mini-2024-09-12_high",
    organization: "OpenAI",
    eci: 135.2,
    ...priced(3, 12),
    sources: [
      "https://web.archive.org/web/20240930055209/https://openai.com/api/pricing/",
      "https://web.archive.org/web/20241026125426/https://openai.com/api/pricing/",
      "https://web.archive.org/web/20250109100914/https://openai.com/api/pricing/",
      "https://web.archive.org/web/20250201145921/https://openai.com/api/pricing/",
      "https://developers.openai.com/api/docs/models/o1-mini",
    ],
    note: "In-effect price while leading was $3/$12, not the later $1.10/$4.40 cut.",
  },
  {
    start: "2024-12-17",
    end: "2025-02-24",
    name: "o1 (high)",
    id_model_version: "o1-2024-12-17_high",
    organization: "OpenAI",
    eci: 141.05,
    ...priced(15, 60),
    sources: ["https://web.archive.org/web/20250109100914/https://openai.com/api/pricing/"],
    note: "",
  },
  {
    start: "2025-02-24",
    end: "2025-03-25",
    name: "Claude 3.7 Sonnet",
    id_model_version: "claude-3-7-sonnet-20250219",
    organization: "Anthropic",
    eci: 141.29,
    ...priced(3, 15),
    sources: [
      "https://www.anthropic.com/news/claude-3-7-sonnet",
      "https://web.archive.org/web/20250228132859/https://anthropic.com/pricing",
    ],
    note: "",
  },
  {
    start: "2025-03-25",
    end: "2025-03-31",
    name: "Gemini 2.5 Pro Exp (Mar 2025)",
    id_model_version: "gemini-2.5-pro-exp-03-25",
    organization: "Google DeepMind",
    eci: 144.28,
    ...missing(),
    sources: [
      "https://blog.google/technology/google-deepmind/gemini-model-thinking-updates-march-2025/",
      "https://web.archive.org/web/20250401004436/https://ai.google.dev/gemini-api/docs/pricing",
    ],
    note: "Experimental free or rate-limited access. No published API price.",
  },
  {
    start: "2025-03-31",
    end: "2025-04-16",
    name: "Gemini 2.5 Pro Preview (Mar 2025)",
    id_model_version: "gemini-2.5-pro-preview-03-25",
    organization: "Google DeepMind",
    eci: 144.28,
    ...priced(1.25, 10),
    sources: [
      "https://web.archive.org/web/20250421235600/https://ai.google.dev/gemini-api/docs/pricing",
      "https://web.archive.org/web/20250506015835/https://ai.google.dev/gemini-api/docs/pricing",
    ],
    note: "Price verified late via the 2025-04-21 snapshot.",
  },
  {
    start: "2025-04-16",
    end: "2025-06-10",
    name: "o3 (low)",
    id_model_version: "o3-2025-04-16_low",
    organization: "OpenAI",
    eci: 146.9,
    ...priced(10, 40),
    sources: [
      "https://web.archive.org/web/20250430193406/https://openai.com/api/pricing/",
      "https://web.archive.org/web/20250604013615/https://openai.com/api/pricing/",
    ],
    note: "In-effect price while leading was $10/$40, not the later $2/$8 cut on 2025-06-10.",
  },
  {
    start: "2025-06-10",
    end: "2025-08-07",
    name: "o3-pro",
    id_model_version: "o3-pro-2025-06-10_high",
    organization: "OpenAI",
    eci: 147.32,
    ...priced(20, 80),
    sources: [
      "https://developers.openai.com/api/docs/models/o3-pro",
      "https://epoch.ai/data/benchmarked_models.csv",
      "https://web.archive.org/web/20251231000159/https://platform.openai.com/docs/pricing",
    ],
    note: "",
  },
  {
    start: "2025-08-07",
    end: "2025-10-07",
    name: "GPT-5 (high)",
    id_model_version: "gpt-5-2025-08-07_high",
    organization: "OpenAI",
    eci: 150,
    ...priced(1.25, 10),
    sources: [
      "https://web.archive.org/web/20251004182904/https://openai.com/api/pricing/",
      "https://developers.openai.com/api/docs/models/gpt-5",
    ],
    note: "",
  },
  {
    start: "2025-10-07",
    end: "2025-11-18",
    name: "GPT-5 Pro",
    id_model_version: "gpt-5-pro-2025-10-06_high",
    organization: "OpenAI",
    eci: 151.48,
    ...priced(15, 120),
    sources: [
      "https://web.archive.org/web/20251014095925/https://openai.com/api/pricing/",
      "https://developers.openai.com/api/docs/models/gpt-5-pro",
    ],
    note: "",
  },
  {
    start: "2025-11-18",
    end: "2025-12-11",
    name: "Gemini 3 Pro Preview",
    id_model_version: "gemini-3-pro-preview",
    organization: "Google DeepMind",
    eci: 152.67,
    ...priced(2, 12),
    sources: [
      "https://web.archive.org/web/20251123161325/https://ai.google.dev/gemini-api/docs/pricing",
      "https://web.archive.org/web/20251206112346/https://ai.google.dev/gemini-api/docs/pricing",
    ],
    note: "",
  },
  {
    start: "2025-12-11",
    end: "2026-03-05",
    name: "GPT-5.2 Pro",
    id_model_version: "gpt-5.2-pro-2025-12-11_xhigh",
    organization: "OpenAI",
    eci: 157.15,
    ...priced(21, 168),
    sources: [
      "https://openai.com/index/introducing-gpt-5-2/",
      "https://web.archive.org/web/20251213043633/https://openai.com/api/pricing/",
      "https://web.archive.org/web/20260102012016/https://openai.com/api/pricing/",
    ],
    note: "",
  },
  {
    start: "2026-03-05",
    end: "2026-04-23",
    name: "GPT-5.4 Pro (xhigh)",
    id_model_version: "gpt-5.4-pro-2026-03-05_xhigh",
    organization: "OpenAI",
    eci: 160.25,
    ...priced(30, 180),
    sources: [
      "https://openai.com/index/introducing-gpt-5-4/",
      "https://web.archive.org/web/20260328175324/https://developers.openai.com/api/docs/pricing",
    ],
    note: "",
  },
  {
    start: "2026-04-23",
    end: "2026-06-09",
    name: "GPT-5.5 Pro (xhigh)",
    id_model_version: "gpt-5.5-pro_xhigh",
    organization: "OpenAI",
    eci: 162.96,
    ...priced(30, 180),
    sources: [
      "https://openai.com/index/introducing-gpt-5-5/",
      "https://web.archive.org/web/20260503061320/https://developers.openai.com/api/docs/pricing",
    ],
    note: "",
  },
  {
    start: "2026-06-09",
    end: "2026-07-24",
    name: "Claude Fable 5 (max)",
    id_model_version: "claude-fable-5_max",
    organization: "Anthropic",
    eci: 163.64,
    ...priced(10, 50),
    sources: [
      "https://www.anthropic.com/news/claude-fable-5-mythos-5",
      "https://web.archive.org/web/20260610071545/https://platform.claude.com/docs/en/about-claude/pricing",
    ],
    note: "",
  },
  {
    start: "2026-07-24",
    end: "2026-09-01",
    name: "Claude Opus 5 (max)",
    id_model_version: "claude-opus-5_max",
    organization: "Anthropic",
    eci: 164.25,
    ...priced(5, 25),
    sources: [
      "https://www.anthropic.com/news/claude-opus-5",
      "https://web.archive.org/web/20260801200108/https://platform.claude.com/docs/en/about-claude/pricing",
    ],
    note: "",
  },
  {
    start: "2026-09-01",
    end: "2026-09-03",
    name: "Claude Fable 5.1 (max)",
    id_model_version: "claude-fable-5-1_max",
    organization: "Anthropic",
    eci: 166.24,
    ...priced(10, 50),
    sources: [
      "https://www.anthropic.com/claude-fable-and-mythos-5-1",
      "https://web.archive.org/web/20260930195546/https://platform.claude.com/docs/en/about-claude/pricing",
    ],
    note: "",
  },
  {
    start: "2026-09-03",
    end: "2026-11-09",
    name: "GPT-6 Astra (max)",
    id_model_version: "gpt-6-astra_max",
    organization: "OpenAI",
    eci: 169.43,
    ...priced(10, 50),
    sources: [
      "https://web.archive.org/web/20260930103048/https://developers.openai.com/api/docs/pricing",
      "https://web.archive.org/web/20261101133115/https://developers.openai.com/api/docs/pricing",
      "https://developers.openai.com/api/docs/models/gpt-6-astra",
    ],
    note: "",
  },
  {
    start: "2026-11-09",
    end: "2026-12-11",
    name: "Claude Fable 5.2 (max)",
    id_model_version: "claude-fable-5-2_max",
    organization: "Anthropic",
    eci: 172.11,
    ...priced(8, 40),
    sources: [
      "https://www.anthropic.com/claude-fable-and-mythos-5-2",
      "https://platform.claude.com/docs/en/about-claude/pricing",
    ],
    note: "",
  },
  {
    start: "2026-12-11",
    end: "2026-12-21",
    name: "GPT-6.3 Astra (max)",
    id_model_version: "gpt-6.3-astra_max",
    organization: "OpenAI",
    eci: 174.75,
    ...priced(8, 40),
    sources: [
      "https://openai.com/index/introducing-gpt-6-3-astra/",
      "https://developers.openai.com/api/docs/pricing",
      "https://developers.openai.com/api/docs/models",
    ],
    note: "",
  },
  {
    start: "2026-12-21",
    end: null,
    name: "GPT-Ada (max)",
    id_model_version: "gpt-ada_max",
    organization: "OpenAI",
    eci: 177.39,
    ...missing(),
    sources: ["https://openai.com/index/voyager", "https://epoch.ai/data/benchmarked_models.csv"],
    note: "Limited access. No public API price.",
  },
];

export function monthEndDate(month: string): string {
  if (month === "2026-12") return LEADER_AS_OF_2026;
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;
  return `${name} ${month.slice(0, 4)}`;
}

export function leaderAt(date: string, transitions: readonly FrontierLeaderTransition[] = VERIFIED_TRANSITIONS): FrontierLeaderTransition {
  const found = transitions.find((row) => row.start <= date && (row.end === null || date < row.end));
  if (!found) throw new Error(`no leading frontier model on ${date}`);
  return found;
}

export function monthsFrom(start = "2023-03", end = "2026-12"): string[] {
  const months: string[] = [];
  let year = Number(start.slice(0, 4));
  let month = Number(start.slice(5, 7));
  const endYear = Number(end.slice(0, 4));
  const endMonth = Number(end.slice(5, 7));
  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

function changesInMonth(month: string, transitions: readonly FrontierLeaderTransition[]): string[] {
  return transitions.filter((row) => row.start.startsWith(month)).map((row) => `${row.start} ${row.name}`);
}

function displayLeader(capability: FrontierLeaderTransition, transitions: readonly FrontierLeaderTransition[]): {
  shown: FrontierLeaderTransition;
  fallback: boolean;
} {
  if (capability.price_status === "priced") return { shown: capability, fallback: false };
  const prior = [...transitions].reverse().find((row) => row.start < capability.start && row.price_status === "priced");
  if (!prior) throw new Error(`no priced fallback for ${capability.name}`);
  return { shown: prior, fallback: true };
}

export function deriveLeaderMonths(transitions: readonly FrontierLeaderTransition[] = VERIFIED_TRANSITIONS): FrontierLeaderMonth[] {
  return monthsFrom().map((month) => {
    const asOf = monthEndDate(month);
    const capability = leaderAt(asOf, transitions);
    const { shown, fallback } = displayLeader(capability, transitions);
    return {
      month,
      as_of: asOf,
      label: monthLabel(month),
      capability_name: capability.name,
      capability_id: capability.id_model_version,
      capability_organization: capability.organization,
      capability_eci: capability.eci,
      capability_price_status: capability.price_status,
      name: shown.name,
      id_model_version: shown.id_model_version,
      organization: shown.organization,
      eci: shown.eci,
      leader_since: shown.start,
      input_per_million: shown.input_per_million,
      output_per_million: shown.output_per_million,
      blend_per_million: shown.blend_per_million,
      priced_fallback: fallback,
      fallback_note: fallback ? ADA_FALLBACK_NOTE : "",
      leader_changes_within_month: changesInMonth(month, transitions),
      sources: shown.sources,
    };
  });
}

export function deriveYearlyAnchors(months: readonly FrontierLeaderMonth[] = deriveLeaderMonths()): FrontierLeaderAnchor[] {
  const wanted = [
    { year: 2023, month: "2023-12", as_of: "2023-12-31" },
    { year: 2024, month: "2024-12", as_of: "2024-12-31" },
    { year: 2025, month: "2025-12", as_of: "2025-12-31" },
    { year: 2026, month: "2026-12", as_of: LEADER_AS_OF_2026 },
  ];
  return wanted.map((item) => {
    const row = months.find((month) => month.month === item.month);
    if (!row || row.blend_per_million === null || row.input_per_million === null || row.output_per_million === null) {
      throw new Error(`yearly anchor ${item.year} is missing a priced leader`);
    }
    return {
      year: item.year,
      as_of: item.as_of,
      name: row.name,
      id_model_version: row.id_model_version,
      organization: row.organization,
      eci: row.eci,
      leader_since: row.leader_since,
      input_per_million: row.input_per_million,
      output_per_million: row.output_per_million,
      blend_per_million: row.blend_per_million,
      priced_fallback: row.priced_fallback,
      fallback_note: row.priced_fallback ? ADA_BADGE : "",
    };
  });
}

export function verifiedFrontierLeadersFile(): FrontierLeadersFile {
  const months = deriveLeaderMonths();
  return {
    schema_version: 1,
    id: "llm-frontier-leaders",
    title: "Leading frontier model price",
    source_org: "Epoch AI Capabilities Index + archived vendor pricing pages (OpenAI, Anthropic, Google)",
    source_url: "https://epoch.ai/eci",
    csv_url: "https://epoch.ai/data/benchmarked_models.csv",
    license: "CC BY 4.0",
    license_url: "https://creativecommons.org/licenses/by/4.0/",
    last_updated: LEADER_LAST_UPDATED,
    units: "USD per 1M tokens, 3:1 input:output blend",
    blend_formula: LEADER_BLEND_FORMULA,
    method_notes:
      "Leading frontier means the highest ECI model on that date. GPT-3 level and GPT-4 level mean the cheapest model at a fixed score. Epoch ECI starts in February 2023, so 2020–2022 are left off this line. Davinci is not plotted as an ECI leader. Prices are the official archived list prices in effect while each model led. o1-mini is $3/$12, not the later $1.10/$4.40. o3 is $10/$40, not the later $2/$8. The blend is (3 × input + output) / 4. A missing price is left missing. December 2026 is as of 2026-12-22: GPT-Ada (max) leads on ECI with no public price, so the plotted point is the highest-ECI priced model, GPT-6.3 Astra (max). List price per 1M tokens is not cost per task, because reasoning models emit hidden thinking tokens. Credit Epoch AI under CC BY 4.0.",
    yearly_anchors: deriveYearlyAnchors(months),
    transitions: VERIFIED_TRANSITIONS,
    months,
  };
}
