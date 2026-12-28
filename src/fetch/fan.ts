/**
 * Fan-chart CPI-U series from BLS category files, or the public API v2
 * when BLS_API_KEY is set. Writes nothing. Unpublished months stay null.
 * A later refresh keeps stored months the live pull omitted.
 */

import { FAN_SPECS, type FanCatalog, type Series } from "../schema/index.ts";
import { blsRegistrationKey, blsYearWindows } from "./bls.ts";
import { insertSkippedPeriods } from "./fred.ts";
import { parseBlsFlatFile, parseBlsFootnotes, parseBlsSeries, parseCuSeriesCatalog, type DatedValue } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const CATALOG_URL = "https://download.bls.gov/pub/time.series/cu/cu.series";
const FOOTNOTE_URL = "https://download.bls.gov/pub/time.series/cu/cu.footnote";
const DATA_BASE = "https://download.bls.gov/pub/time.series/cu/";
const API_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/";

/** Earliest monthly CPI-U catalog year among the fan series (headline CPI). */
export const FAN_HISTORY_START_YEAR = 1913;

export const FAN_CATEGORY_FILES: Record<string, string> = {
  CUUR0000SA0: "cu.data.1.AllItems",
  CUUR0000SAF11: "cu.data.11.USFoodBeverage",
  CUUR0000SAH1: "cu.data.12.USHousing",
  CUUR0000SEHF01: "cu.data.12.USHousing",
  CUUR0000SETE: "cu.data.14.USTransportation",
  CUUR0000SEMD01: "cu.data.15.USMedical",
  CUUR0000SERA01: "cu.data.16.USRecreation",
  CUUR0000SERE01: "cu.data.16.USRecreation",
  CUUR0000SS62031: "cu.data.16.USRecreation",
  CUUR0000SS62032: "cu.data.16.USRecreation",
  CUUR0000SEEB01: "cu.data.17.USEducationAndCommunication",
  CUUR0000SEEB03: "cu.data.17.USEducationAndCommunication",
  CUUR0000SEED03: "cu.data.17.USEducationAndCommunication",
  CUUR0000SEEE01: "cu.data.17.USEducationAndCommunication",
  CUUR0000SEEE02: "cu.data.17.USEducationAndCommunication",
  CUUR0000SSEE041: "cu.data.17.USEducationAndCommunication",
};

export type FanHistorySource =
  | { kind: "flat"; file: string }
  | { kind: "api"; startYear: number; endYear: number };

export { blsRegistrationKey, blsYearWindows } from "./bls.ts";

export function fanCategoryFile(seriesId: string): string {
  const file = FAN_CATEGORY_FILES[seriesId];
  if (!file) throw new Error(`BLS category file is not mapped for fan series ${seriesId}`);
  if (/\.Current$/i.test(file) || file.includes("cu.data.0.")) {
    throw new Error(`BLS category file for ${seriesId} must not be ${file}`);
  }
  return file;
}

export function fanApiWindows(
  now = new Date(),
  startYear = FAN_HISTORY_START_YEAR,
): { startyear: number; endyear: number }[] {
  const year = now.getUTCFullYear();
  if (!Number.isInteger(year)) throw new Error(`retrieval year is invalid: ${year}`);
  return blsYearWindows(startYear, year, 20);
}

export function mergeFanRows(windows: readonly DatedValue[][]): DatedValue[] {
  const map = new Map<string, DatedValue>();
  for (const rows of windows) {
    for (const row of rows) map.set(row.date, row);
  }
  return [...map.values()].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
}

/** Fresh published values win on overlap. A fresh null does not erase a stored published value. */
export function mergePreservingHistory(fresh: readonly DatedValue[], stored: readonly DatedValue[] = []): DatedValue[] {
  const map = new Map<string, DatedValue>();
  for (const row of stored) map.set(row.date, copyDated(row));
  for (const row of fresh) {
    const previous = map.get(row.date);
    if (row.value === null && previous && previous.value !== null) continue;
    map.set(row.date, copyDated(row));
  }
  return [...map.values()].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
}

export function storedDatedValues(series: Series | undefined): DatedValue[] {
  if (!series) return [];
  return series.observations.map((observation) => ({
    date: observation.date,
    value: observation.value,
    ...(observation.note ? { note: observation.note } : {}),
  }));
}

export function buildFanSeries(
  spec: (typeof FAN_SPECS)[number],
  catalog: ReturnType<typeof parseCuSeriesCatalog>,
  windowRows: readonly DatedValue[][],
  lastUpdated: string,
  retrieved: string,
  source: FanHistorySource,
  stored: readonly DatedValue[] = [],
  storedLastUpdated = "",
): Series {
  const record = catalog.get(spec.seriesId);
  const title = record?.title || spec.title;
  const basePeriod = record?.basePeriod?.trim();
  const merged = insertSkippedPeriods(mergePreservingHistory(mergeFanRows(windowRows), stored), "monthly");
  if (!merged.some((row) => row.value !== null)) {
    throw new Error(`BLS API returned no published monthly value for ${spec.seriesId}`);
  }
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: "cpi",
    description: `${title}. U.S. city average. Not seasonally adjusted.`,
    status: "available",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: `https://data.bls.gov/timeseries/${spec.seriesId}`,
    series_id: spec.seriesId,
    units: basePeriod ? `Index ${basePeriod}` : "Index",
    frequency: "monthly",
    last_updated: laterStamp(lastUpdated, storedLastUpdated),
    method_notes: [
      `Not seasonally adjusted monthly CPI-U series ${spec.seriesId}, ${sourceNote(source, retrieved)}`,
      "Monthly periods only; annual averages (M13) are not mixed into this series.",
      record ? `The cu.series catalog names this item “${title}”${basePeriod ? ` and the base period ${basePeriod}` : ""}.` : "",
      spec.id === "smartphones"
        ? "The smartphones index starts December 2019. It is omitted from the Since 2000 window and included in Since 2020 and Max."
        : "",
      "A blank or skipped month inside the published history is stored as null.",
      "Earlier stored months are kept when a later refresh omits them.",
      "No value is interpolated, carried forward, or estimated.",
    ]
      .filter(Boolean)
      .join(" "),
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: merged.map((row) => ({
      date: row.date,
      value: row.value,
      provenance: "source" as const,
      ...(row.note ? { note: row.note } : {}),
    })),
  };
}

export function buildFanCatalog(series: Series[], retrieved: string): FanCatalog {
  const latest = series
    .flatMap((item) => item.observations.filter((observation) => observation.value !== null).map((observation) => observation.date))
    .sort()
    .at(-1) ?? "";
  return {
    schema_version: 1,
    id: "chart-of-the-century",
    title: "What got more expensive, what got cheaper",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: "https://www.bls.gov/cpi/",
    last_updated: retrieved,
    latest_month: latest,
    method_notes:
      "Monthly CPI-U index levels, U.S. city average, not seasonally adjusted, copied from the BLS Public Data API v2 or the official CPI-U category files. Percent change is (latest / window start - 1) x 100 from published values only. The Max window uses each series' own first published month. Unpublished months stay null.",
    series,
  };
}

export async function fetchFan(now = new Date(), stored: FanCatalog | null = null): Promise<FanCatalog> {
  const retrieved = now.toISOString().slice(0, 10);
  const catalogResponse = await request(CATALOG_URL, { accept: "*/*" });
  const lastUpdated = httpDate(catalogResponse.headers.get("last-modified"));
  const catalog = parseCuSeriesCatalog(await catalogResponse.text());
  const key = blsRegistrationKey();
  const storedById = new Map((stored?.series ?? []).map((series) => [series.id, series]));
  const year = now.getUTCFullYear();
  const starts = FAN_SPECS.map((spec) => Number(catalog.get(spec.seriesId)?.beginYear)).filter((value) => Number.isInteger(value));
  const startYear = starts.length > 0 ? Math.min(...starts) : FAN_HISTORY_START_YEAR;
  const bySeries = key
    ? await readApiHistory(year, startYear, key)
    : await readFlatHistory();
  const built: Series[] = [];
  for (const spec of FAN_SPECS) {
    const source: FanHistorySource = key
      ? { kind: "api", startYear, endYear: year }
      : { kind: "flat", file: fanCategoryFile(spec.seriesId) };
    built.push(
      buildFanSeries(
        spec,
        catalog,
        [bySeries.get(spec.seriesId) ?? []],
        lastUpdated,
        retrieved,
        source,
        storedDatedValues(storedById.get(spec.id)),
        storedById.get(spec.id)?.last_updated ?? "",
      ),
    );
  }
  return buildFanCatalog(built, retrieved);
}

async function readFlatHistory(): Promise<Map<string, DatedValue[]>> {
  const footnoteResponse = await request(FOOTNOTE_URL, { accept: "*/*" });
  const footnotes = parseBlsFootnotes(await footnoteResponse.text());
  const files = new Map<string, string>();
  for (const spec of FAN_SPECS) {
    const file = fanCategoryFile(spec.seriesId);
    if (!files.has(file)) {
      const response = await request(`${DATA_BASE}${file}`, { accept: "*/*" });
      files.set(file, await response.text());
    }
  }
  const bySeries = new Map<string, DatedValue[]>();
  for (const spec of FAN_SPECS) {
    const file = fanCategoryFile(spec.seriesId);
    const text = files.get(file);
    if (text === undefined) throw new Error(`BLS category file ${file} was not downloaded`);
    bySeries.set(spec.seriesId, parseBlsFlatFile(text, spec.seriesId, footnotes));
  }
  return bySeries;
}

async function readApiHistory(endYear: number, startYear: number, key: string): Promise<Map<string, DatedValue[]>> {
  const windows = fanApiWindows(new Date(Date.UTC(endYear, 0, 1)), startYear);
  const seriesIds = FAN_SPECS.map((spec) => spec.seriesId);
  const windowRows: DatedValue[][][] = [];
  for (const window of windows) {
    const apiResponse = await request(
      API_URL,
      { accept: "application/json", "content-type": "application/json" },
      JSON.stringify({
        seriesid: seriesIds,
        startyear: String(window.startyear),
        endyear: String(window.endyear),
        registrationkey: key,
      }),
    );
    const payload = JSON.parse(await apiResponse.text()) as unknown;
    windowRows.push(seriesIds.map((seriesId) => readApiSeries(payload, seriesId)));
  }
  const bySeries = new Map<string, DatedValue[]>();
  for (let index = 0; index < FAN_SPECS.length; index += 1) {
    const spec = FAN_SPECS[index];
    bySeries.set(spec.seriesId, mergeFanRows(windowRows.map((window) => window[index] ?? [])));
  }
  return bySeries;
}

function sourceNote(source: FanHistorySource, retrieved: string): string {
  if (source.kind === "flat") {
    return `copied on ${retrieved} from the BLS CPI-U category flat file ${source.file}.`;
  }
  return `copied on ${retrieved} from the BLS public API v2 using BLS_API_KEY. Requests used 20-year windows covering ${source.startYear} through ${source.endYear}.`;
}

function copyDated(row: DatedValue): DatedValue {
  return { date: row.date, value: row.value, ...(row.note ? { note: row.note } : {}) };
}

function laterStamp(left: string, right: string): string {
  const valid = [left, right].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  return valid.at(-1) ?? left;
}

function readApiSeries(payload: unknown, seriesId: string): DatedValue[] {
  if (!isRecord(payload) || payload.status !== "REQUEST_SUCCEEDED") {
    const message = isRecord(payload) && Array.isArray(payload.message) ? payload.message.join(" ") : "unexpected response";
    throw new Error(`BLS API request failed for ${seriesId}: ${message}`);
  }
  const results = payload.Results;
  if (!isRecord(results) || !Array.isArray(results.series)) throw new Error("BLS API results are missing");
  const series = results.series.find((item) => isRecord(item) && item.seriesID === seriesId);
  if (!series) return [];
  return parseBlsSeries(series);
}

function httpDate(value: string | null): string {
  if (!value) throw new Error("BLS cu.series response has no Last-Modified date");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`BLS Last-Modified is not a date: ${value}`);
  return date.toISOString().slice(0, 10);
}

async function request(url: string, headers: Record<string, string>, body?: string): Promise<Response> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { "user-agent": USER_AGENT, ...headers },
    body,
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`request failed (${response.status}) for ${url}`);
  return response;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
