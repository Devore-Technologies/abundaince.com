/**
 * Epoch AI lowest inference price at a fixed performance level.
 * Copies the published token price. Does not copy the regression column.
 */

import type { Series } from "../schema/index.ts";
import { isIsoDate } from "../schema/index.ts";
import { fetchBlsItems } from "./bls.ts";
import { parseFredUpdatedLabel } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const PAGE_URL = "https://epoch.ai/data-insights/llm-inference-price-trends";
const CSV_URL = "https://epoch.ai/data/charts/llm-inference-price-trends/lowest_price_models_data.csv";
const LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";

const MISSING_AI = [
  ["machine-translation", "Machine translation"],
  ["speech-transcription", "Speech transcription"],
  ["stock-images", "Stock images"],
  ["freelance-coding-rates", "Freelance coding rates"],
  ["customer-support", "Customer support"],
] as const;

export function buildEpochSeries(csvText: string, lastUpdated: string, retrieved: string): Series[] {
  const table = parseCsv(csvText);
  if (table.length < 2) throw new Error("Epoch CSV has no observations");
  const header = table[0];
  const column = (name: string) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`Epoch CSV is missing the ${name} column`);
    return index;
  };
  const benchmarkIndex = column("Benchmark");
  const thresholdIndex = column("Threshold model");
  const rangeIndex = column("Performance range");
  const modelIndex = column("Model Name");
  const dateIndex = column("Release Date");
  const priceIndex = column("USD per 1M Tokens");
  if (header.includes("Predicted log price") === false) {
    throw new Error("Epoch CSV is missing the Predicted log price column, so the published price column cannot be checked");
  }

  const groups = new Map<string, { benchmark: string; threshold: string; range: string; rows: { date: string; value: number; model: string }[] }>();
  for (const row of table.slice(1)) {
    const benchmark = row[benchmarkIndex]?.trim() ?? "";
    const threshold = row[thresholdIndex]?.trim() ?? "";
    const range = row[rangeIndex]?.trim() ?? "";
    const model = row[modelIndex]?.trim() ?? "";
    const date = row[dateIndex]?.trim() ?? "";
    const priceText = row[priceIndex]?.trim() ?? "";
    if (!benchmark || !threshold || !model) throw new Error("Epoch CSV row is missing a benchmark, threshold, or model");
    if (!isIsoDate(date)) throw new Error(`Epoch release date is invalid: ${date}`);
    if (priceText === "") throw new Error(`Epoch price is blank for ${benchmark} ${threshold} on ${date}`);
    const value = Number(priceText);
    if (!Number.isFinite(value)) throw new Error(`Epoch price is not a number: ${priceText}`);
    const id = epochSeriesId(benchmark, threshold);
    const group = groups.get(id) ?? { benchmark, threshold, range, rows: [] };
    if (group.range !== range) throw new Error(`Epoch performance range changed inside ${id}`);
    group.rows.push({ date, value, model });
    groups.set(id, group);
  }

  return [...groups].map(([id, group]) => {
    const rows = [...group.rows].sort((left, right) => (left.date < right.date ? -1 : 1));
    for (let index = 1; index < rows.length; index += 1) {
      if (rows[index].date <= rows[index - 1].date) throw new Error(`Epoch dates are not strictly increasing for ${id}`);
    }
    return {
      schema_version: 1,
      id,
      title: `Lowest LLM price, ${group.benchmark}, ${group.threshold}`,
      section: "ai-deflation",
      description: `Lowest published inference price at a fixed performance level. Benchmark ${group.benchmark}. Threshold model ${group.threshold}. Performance range ${group.range}.`,
      status: "available",
      source_org: "Epoch AI",
      source_url: PAGE_URL,
      series_id: `${group.benchmark} / ${group.threshold}`,
      units: "USD per 1M Tokens",
      frequency: "irregular",
      last_updated: lastUpdated,
      method_notes: [
        `Copied on ${retrieved} from Epoch AI’s lowest-inference-price table at ${PAGE_URL}.`,
        "The file is lowest_price_models_data.csv.",
        "Each value is the USD per 1M Tokens cell for that benchmark and threshold.",
        "The release date is the date in the file.",
        "The model name is stored on the observation note.",
        "Epoch also publishes a predicted log price from a log-linear regression. That column is not copied.",
        "No price is inserted between release dates.",
        "The insight page says the dataset combines Artificial Analysis and Epoch AI prices and scores.",
        `Epoch AI publishes this under the Creative Commons Attribution 4.0 license, ${LICENSE_URL}. Credit Epoch AI.`,
      ].join(" "),
      estimate: false,
      ai_attribution: false,
      gap_treatment: "none",
      observations: rows.map((row) => ({
        date: row.date,
        value: row.value,
        provenance: "source" as const,
        note: `Model: ${row.model}`,
      })),
    };
  });
}

export function missingAiSeries(): Series[] {
  return MISSING_AI.map(([id, title]) => ({
    schema_version: 1,
    id,
    title,
    section: "ai-deflation",
    description: "No public time series yet.",
    status: "missing",
    source_org: "",
    source_url: "",
    series_id: "",
    units: "",
    frequency: "",
    last_updated: "",
    method_notes: "",
    estimate: true,
    ai_attribution: true,
    gap_treatment: "none",
    observations: [],
  }));
}

export async function fetchAiSeries(retrieved = new Date().toISOString().slice(0, 10)): Promise<Series[]> {
  const epoch = await fetchEpoch(retrieved);
  const [taxPrep] = await fetchBlsItems(
    [
      {
        id: "tax-preparation",
        title: "Tax return preparation and other accounting fees",
        section: "ai-deflation",
        seriesId: "CUUR0000SS68023",
        seasonalCode: "U",
      },
    ],
    retrieved,
  );
  return [...epoch, taxPrep, ...missingAiSeries()];
}

export function epochSeriesId(benchmark: string, threshold: string): string {
  return `llm-price-${`${benchmark} ${threshold}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

async function fetchEpoch(retrieved: string): Promise<Series[]> {
  const page = await request(PAGE_URL, "text/html");
  const html = await page.text();
  if (!html.includes("/data/charts/llm-inference-price-trends/lowest_price_models_data.csv")) {
    throw new Error("Epoch insight page does not link the lowest-price CSV");
  }
  if (!html.includes(LICENSE_URL)) throw new Error("Epoch insight page does not link the CC BY 4.0 license");
  const lastUpdated = readEpochUpdated(html);
  const csv = await request(CSV_URL, "text/csv");
  const series = buildEpochSeries(await csv.text(), lastUpdated, retrieved);
  const authors = ["Ben Cottier", "Ben Snodin", "David Owen", "Tom Adamczewski"];
  if (!authors.every((name) => html.includes(name))) return series;
  const credit = ` Authors named on the page: ${authors.join(", ")}.`;
  return series.map((item) => ({ ...item, method_notes: `${item.method_notes}${credit}` }));
}

function readEpochUpdated(html: string): string {
  const marker = 'href="/data/charts/llm-inference-price-trends/lowest_price_models_data.csv"';
  const at = html.indexOf(marker);
  const slice = at < 0 ? "" : html.slice(at, at + 800);
  const match = slice.match(/Updated\s+([A-Z][a-z]{2,8}\.?\s+\d{1,2},\s+\d{4})/);
  if (!match) throw new Error("Epoch page did not include an updated date for the lowest-price CSV");
  return parseFredUpdatedLabel(match[1].replace(/\./g, ""));
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((record) => record.some((value) => value.trim() !== ""));
}

async function request(url: string, accept: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { accept, "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`request failed (${response.status}) for ${url}`);
  return response;
}
