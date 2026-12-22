/**
 * Epoch AI benchmarked models with ECI scores and published token prices.
 * Copies each model version. Does not average variants or fill missing prices.
 */

import { blendPrice } from "../llm/derive.ts";
import type { FrontierFile, FrontierModel, FrontierOmitted } from "../llm/types.ts";
import { isIsoDate } from "../schema/index.ts";
import { parseCsv } from "./epoch.ts";
import { parseFredUpdatedLabel } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const PAGE_URL = "https://epoch.ai/eci";
const CSV_URL = "https://epoch.ai/data/benchmarked_models.csv";
const LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";
const BLEND_FORMULA = "(3 * input + output) / 4";

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function parseNumber(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) throw new Error(`Epoch frontier value is not a number: ${text}`);
  return value;
}

function column(header: string[], name: string): number {
  const index = header.indexOf(name);
  if (index < 0) throw new Error(`Epoch frontier CSV is missing the ${name} column`);
  return index;
}

function displayName(model: string, display: string, unique: string, id: string): string {
  return display.trim() || unique.trim() || model.trim() || id;
}

interface ScoredRow {
  id: string;
  name: string;
  organization: string;
  released: string;
  eci: number;
  eci_ci_low: number | null;
  eci_ci_high: number | null;
  input: number | null;
  output: number | null;
  link: string;
}

export function buildFrontierFile(csvText: string, lastUpdated: string, retrieved: string): FrontierFile {
  const table = parseCsv(csvText);
  if (table.length < 2) throw new Error("Epoch frontier CSV has no observations");
  const header = table[0];
  const idIndex = column(header, "id_model_version");
  const modelIndex = column(header, "Model");
  const displayIndex = column(header, "Display name");
  const uniqueIndex = column(header, "Unique display name");
  const orgIndex = column(header, "Organization");
  const dateIndex = column(header, "Version release date");
  const inputIndex = column(header, "Input price");
  const outputIndex = column(header, "Output price");
  const eciIndex = column(header, "eci");
  const lowIndex = column(header, "eci_ci_low");
  const highIndex = column(header, "eci_ci_high");
  const linkIndex = column(header, "Link");

  const scored: ScoredRow[] = [];
  for (const row of table.slice(1)) {
    const id = row[idIndex]?.trim() ?? "";
    const eci = parseNumber(row[eciIndex] ?? "");
    const released = row[dateIndex]?.trim() ?? "";
    if (!id || eci === null) continue;
    if (!released) continue;
    if (!isIsoDate(released)) throw new Error(`Epoch frontier release date is invalid: ${released}`);
    scored.push({
      id,
      name: displayName(row[modelIndex] ?? "", row[displayIndex] ?? "", row[uniqueIndex] ?? "", id),
      organization: (row[orgIndex] ?? "").trim(),
      released,
      eci,
      eci_ci_low: parseNumber(row[lowIndex] ?? ""),
      eci_ci_high: parseNumber(row[highIndex] ?? ""),
      input: parseNumber(row[inputIndex] ?? ""),
      output: parseNumber(row[outputIndex] ?? ""),
      link: (row[linkIndex] ?? "").trim(),
    });
  }

  scored.sort((left, right) => {
    if (left.released !== right.released) return left.released < right.released ? -1 : 1;
    if (left.eci !== right.eci) return left.eci - right.eci;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });

  const recordIds = new Set<string>();
  let best = Number.NEGATIVE_INFINITY;
  for (const row of scored) {
    if (row.eci > best) {
      best = row.eci;
      recordIds.add(row.id);
    }
  }

  const models: FrontierModel[] = [];
  const omitted: FrontierOmitted[] = [];
  const seen = new Set<string>();
  for (const row of scored) {
    const priced = row.input !== null && row.output !== null && row.input > 0 && row.output > 0;
    if (priced) {
      if (seen.has(row.id)) throw new Error(`Epoch frontier CSV repeats id_model_version ${row.id}`);
      seen.add(row.id);
      models.push({
        id_model_version: row.id,
        name: row.name,
        organization: row.organization,
        released: row.released,
        eci: row.eci,
        eci_ci_low: row.eci_ci_low,
        eci_ci_high: row.eci_ci_high,
        input_per_million: row.input as number,
        output_per_million: row.output as number,
        blend_per_million: round6(blendPrice(row.input as number, row.output as number)),
        record_setter: recordIds.has(row.id),
        link: row.link,
      });
    } else if (recordIds.has(row.id)) {
      if (seen.has(row.id)) throw new Error(`Epoch frontier CSV repeats id_model_version ${row.id}`);
      seen.add(row.id);
      omitted.push({
        id_model_version: row.id,
        name: row.name,
        organization: row.organization,
        released: row.released,
        eci: row.eci,
        eci_ci_low: row.eci_ci_low,
        eci_ci_high: row.eci_ci_high,
        reason: "no published price",
      });
    }
  }

  models.sort((left, right) => {
    if (left.released !== right.released) return left.released < right.released ? -1 : 1;
    if (left.eci !== right.eci) return left.eci - right.eci;
    return left.id_model_version < right.id_model_version ? -1 : 1;
  });

  return {
    schema_version: 1,
    source_org: "Epoch AI",
    source_url: PAGE_URL,
    csv_url: CSV_URL,
    series_id: "ECI / blended token price",
    license: "CC BY 4.0",
    license_url: LICENSE_URL,
    last_updated: lastUpdated,
    retrieved,
    units: "ECI and USD per 1M blended tokens",
    blend_formula: BLEND_FORMULA,
    method_notes: [
      `Copied on ${retrieved} from Epoch AI’s benchmarked models file at ${CSV_URL}.`,
      `The ECI page is ${PAGE_URL}.`,
      "Each row is one id_model_version with a published ECI score, a published input price, a published output price, and a version release date.",
      "Variants are kept as separate rows. They are not averaged.",
      "A missing ECI, price, or date is left out. No number is interpolated.",
      `The blended price is derived as ${BLEND_FORMULA}, in USD per 1M tokens.`,
      "A new top score is a model version whose ECI is a new all-time high on its release date, among versions with a published ECI and date.",
      "Record-setters with no published input or output price are listed separately and are not drawn on the cost panel.",
      `Epoch AI publishes this under the Creative Commons Attribution 4.0 license, ${LICENSE_URL}. Credit Epoch AI.`,
    ].join(" "),
    models,
    omitted_record_setters: omitted,
  };
}

export function readFrontierUpdated(html: string): string {
  if (!html.includes("/data/benchmarked_models.csv")) {
    throw new Error("Epoch ECI page does not link benchmarked_models.csv");
  }
  if (!html.includes(LICENSE_URL)) throw new Error("Epoch ECI page does not link the CC BY 4.0 license");
  const markers = ['href="/data/benchmarked_models.csv"', 'href="/data/eci_scores.csv"'];
  for (const marker of markers) {
    const at = html.indexOf(marker);
    const slice = at < 0 ? "" : html.slice(at, at + 1600);
    const match = slice.match(/Updated\s+([A-Z][a-z]{2,8}\.?\s+\d{1,2},\s+\d{4})/);
    if (match) return parseFredUpdatedLabel(match[1].replace(/\./g, ""));
  }
  const match = html.match(/Updated\s+([A-Z][a-z]{2,8}\.?\s+\d{1,2},\s+\d{4})/);
  if (!match) throw new Error("Epoch ECI page did not include an updated date");
  return parseFredUpdatedLabel(match[1].replace(/\./g, ""));
}

export async function fetchFrontierFile(retrieved = new Date().toISOString().slice(0, 10)): Promise<FrontierFile> {
  const page = await request(PAGE_URL, "text/html");
  const lastUpdated = readFrontierUpdated(await page.text());
  const csv = await request(CSV_URL, "text/csv");
  return buildFrontierFile(await csv.text(), lastUpdated, retrieved);
}

async function request(url: string, accept: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { accept, "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`request failed (${response.status}) for ${url}`);
  return response;
}
