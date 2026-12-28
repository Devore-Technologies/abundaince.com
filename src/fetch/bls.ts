/**
 * Public BLS item indexes that FRED does not host.
 * Monthly refreshes read the official CPI-U category flat files so history
 * is not capped at the unregistered API's 10-year window. When BLS_API_KEY
 * is set, the same history is pulled in 20-year API windows. Writes nothing.
 */

import type { SectionId, Series } from "../schema/index.ts";
import { insertSkippedPeriods } from "./fred.ts";
import {
  parseBlsFlatFile,
  parseBlsFootnotes,
  parseBlsSeries,
  parseCuSeriesCatalog,
  type DatedValue,
} from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const CATALOG_URL = "https://download.bls.gov/pub/time.series/cu/cu.series";
const FOOTNOTE_URL = "https://download.bls.gov/pub/time.series/cu/cu.footnote";
const DATA_BASE = "https://download.bls.gov/pub/time.series/cu/";
const API_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/";

const CATEGORY_FILES: Record<string, string> = {
  CUUR0000SEME: "cu.data.15.USMedical",
  CUUR0000SETE: "cu.data.14.USTransportation",
  CUUR0000SEEB03: "cu.data.17.USEducationAndCommunication",
  CUUR0000SEEB01: "cu.data.17.USEducationAndCommunication",
  CUUR0000SS68023: "cu.data.18.USOtherGoodsAndServices",
  CUUR0000SEHA: "cu.data.12.USHousing",
  CUUR0000SEHF01: "cu.data.12.USHousing",
  CUUR0000SETA01: "cu.data.14.USTransportation",
  CUUR0000SETB01: "cu.data.14.USTransportation",
  CUUR0000SEFH: "cu.data.11.USFoodBeverage",
  CUUR0000SEFC: "cu.data.11.USFoodBeverage",
};

export interface BlsItemSpec {
  id: string;
  title: string;
  section: SectionId;
  seriesId: string;
  seasonalCode: "S" | "U";
  dataFile?: string;
  descriptionNote?: string;
}

export type BlsHistorySource =
  | { kind: "flat"; file: string }
  | { kind: "api"; startYear: number; endYear: number };

export function blsRegistrationKey(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env.BLS_API_KEY?.trim();
  return value ? value : undefined;
}

/** Registered BLS API v2 allows 20 years per request. Unregistered stays at 10. */
export function blsYearWindows(startYear: number, endYear: number, span = 20): { startyear: number; endyear: number }[] {
  if (!Number.isInteger(startYear) || !Number.isInteger(endYear) || startYear > endYear || span < 1) {
    throw new Error(`BLS year window is invalid: ${startYear}-${endYear} span ${span}`);
  }
  const windows: { startyear: number; endyear: number }[] = [];
  for (let year = startYear; year <= endYear; year += span) {
    windows.push({ startyear: year, endyear: Math.min(year + span - 1, endYear) });
  }
  return windows;
}

/** Category file for a CPI-U series. Never cu.data.0.Current, which starts in 1997 for some series. */
export function blsCategoryFile(seriesId: string, spec?: Pick<BlsItemSpec, "dataFile">): string {
  const file = spec?.dataFile?.trim() || CATEGORY_FILES[seriesId];
  if (!file) throw new Error(`BLS category file is not mapped for ${seriesId}`);
  if (/\.Current$/i.test(file) || file.includes("cu.data.0.")) {
    throw new Error(`BLS category file for ${seriesId} must not be ${file}`);
  }
  return file;
}

export async function fetchBlsItems(specs: readonly BlsItemSpec[], retrieved: string): Promise<Series[]> {
  const year = Number(retrieved.slice(0, 4));
  if (!Number.isInteger(year)) throw new Error(`retrieval date is invalid: ${retrieved}`);
  let catalogText = "";
  let footnoteText = "";
  let lastUpdated = "";
  try {
    const catalogResponse = await request(CATALOG_URL, { accept: "*/*" });
    lastUpdated = httpDate(catalogResponse.headers.get("last-modified"));
    catalogText = await catalogResponse.text();
    const footnoteResponse = await request(FOOTNOTE_URL, { accept: "*/*" });
    footnoteText = await footnoteResponse.text();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return specs.map((spec) => unavailableBlsSeries(spec, reason));
  }

  const catalog = parseCuSeriesCatalog(catalogText);
  const footnotes = parseBlsFootnotes(footnoteText);
  const key = blsRegistrationKey();
  try {
    const bySeries = key
      ? await readApiHistory(specs, catalog, year, key)
      : await readFlatHistory(specs, footnotes);
    const built: Series[] = [];
    for (const spec of specs) {
      try {
        await confirmTimeseriesPage(spec.seriesId);
        const record = catalog.get(spec.seriesId);
        const startYear = Number(record?.beginYear);
        const source: BlsHistorySource = key
          ? { kind: "api", startYear: Number.isInteger(startYear) ? startYear : year - 19, endYear: year }
          : { kind: "flat", file: blsCategoryFile(spec.seriesId, spec) };
        const rows = insertSkippedPeriods(bySeries.get(spec.seriesId) ?? [], "monthly");
        built.push(buildBlsItemSeries(spec, catalog, rows, lastUpdated, retrieved, source));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        built.push(unavailableBlsSeries(spec, reason));
      }
    }
    return built;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return specs.map((spec) => unavailableBlsSeries(spec, reason));
  }
}

export function buildBlsItemSeries(
  spec: BlsItemSpec,
  catalog: ReturnType<typeof parseCuSeriesCatalog>,
  rows: DatedValue[],
  lastUpdated: string,
  retrieved: string,
  source: BlsHistorySource,
): Series {
  const record = catalog.get(spec.seriesId);
  if (!record) throw new Error(`BLS cu.series has no row for ${spec.seriesId}`);
  if (record.seasonal !== spec.seasonalCode) {
    throw new Error(`BLS cu.series seasonal code for ${spec.seriesId} was ${record.seasonal}, expected ${spec.seasonalCode}`);
  }
  if (record.periodicity !== "R") throw new Error(`BLS cu.series periodicity for ${spec.seriesId} was ${record.periodicity}, expected monthly`);
  if (!record.basePeriod || !record.title) throw new Error(`BLS cu.series row for ${spec.seriesId} is missing a title or base period`);
  if (!rows.some((row) => row.value !== null)) throw new Error(`BLS returned no published monthly value for ${spec.seriesId}`);
  const seasonalAdjustment = spec.seasonalCode === "S" ? "Seasonally Adjusted" : "Not Seasonally Adjusted";
  const description = spec.descriptionNote
    ? `${record.title}. ${seasonalAdjustment}. ${spec.descriptionNote}`
    : `${record.title}. ${seasonalAdjustment}.`;
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: spec.section,
    description,
    status: "available",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: `https://data.bls.gov/timeseries/${spec.seriesId}`,
    series_id: spec.seriesId,
    units: `Index ${record.basePeriod}`,
    frequency: "monthly",
    last_updated: lastUpdated,
    method_notes: methodNotes(spec, record, seasonalAdjustment, retrieved, lastUpdated, source),
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: rows.map((row) => ({
      date: row.date,
      value: row.value,
      provenance: "source" as const,
      ...(row.note ? { note: row.note } : {}),
    })),
  };
}

export function unavailableBlsSeries(spec: BlsItemSpec, reason: string): Series {
  const detail = reason.replace(/\s+/g, " ").trim().slice(0, 400);
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: spec.section,
    description: `Series not available. ${detail}`,
    status: "missing",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: `https://data.bls.gov/timeseries/${spec.seriesId}`,
    series_id: spec.seriesId,
    units: "",
    frequency: "",
    last_updated: "",
    method_notes: "",
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: [],
  };
}

function methodNotes(
  spec: BlsItemSpec,
  record: { title: string; basePeriod: string },
  seasonalAdjustment: string,
  retrieved: string,
  lastUpdated: string,
  source: BlsHistorySource,
): string {
  const pull = source.kind === "flat"
    ? `copied on ${retrieved} from the BLS CPI-U category flat file ${source.file}.`
    : `copied on ${retrieved} from the BLS public API v2 using BLS_API_KEY. Requests used 20-year windows covering ${source.startYear} through ${source.endYear}.`;
  const extra = spec.descriptionNote ? ` ${spec.descriptionNote}` : "";
  return [
    `${seasonalAdjustment} monthly series ${spec.seriesId}, ${pull}`,
    "Monthly periods only; annual averages (M13) are not mixed into this series.",
    `The cu.series catalog names this item “${record.title}” and the base period ${record.basePeriod}.`,
    `Last updated is the Last-Modified date of that catalog file, ${lastUpdated}.`,
    "A blank or skipped month inside the published history is stored as null.",
    "No value is interpolated, carried forward, or estimated.",
  ].join(" ") + extra;
}

async function readFlatHistory(specs: readonly BlsItemSpec[], footnotes: Map<string, string>): Promise<Map<string, DatedValue[]>> {
  const files = new Map<string, string>();
  for (const spec of specs) {
    const file = blsCategoryFile(spec.seriesId, spec);
    if (!files.has(file)) {
      const response = await request(`${DATA_BASE}${file}`, { accept: "*/*" });
      files.set(file, await response.text());
    }
  }
  const bySeries = new Map<string, DatedValue[]>();
  for (const spec of specs) {
    const file = blsCategoryFile(spec.seriesId, spec);
    const text = files.get(file);
    if (text === undefined) throw new Error(`BLS category file ${file} was not downloaded`);
    bySeries.set(spec.seriesId, parseBlsFlatFile(text, spec.seriesId, footnotes));
  }
  return bySeries;
}

async function readApiHistory(
  specs: readonly BlsItemSpec[],
  catalog: ReturnType<typeof parseCuSeriesCatalog>,
  endYear: number,
  key: string,
): Promise<Map<string, DatedValue[]>> {
  const starts = specs.map((spec) => Number(catalog.get(spec.seriesId)?.beginYear)).filter((year) => Number.isInteger(year));
  const startYear = starts.length > 0 ? Math.min(...starts) : endYear - 19;
  const windows = blsYearWindows(startYear, endYear, 20);
  const seriesIds = specs.map((spec) => spec.seriesId);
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
  for (let index = 0; index < specs.length; index += 1) {
    const spec = specs[index];
    bySeries.set(spec.seriesId, mergeDatedValues(windowRows.map((window) => window[index] ?? [])));
  }
  return bySeries;
}

function mergeDatedValues(windows: readonly DatedValue[][]): DatedValue[] {
  const map = new Map<string, DatedValue>();
  for (const rows of windows) {
    for (const row of rows) map.set(row.date, row);
  }
  return [...map.values()].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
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

async function confirmTimeseriesPage(seriesId: string): Promise<void> {
  const url = `https://data.bls.gov/timeseries/${seriesId}`;
  const response = await request(url, { accept: "text/html" });
  const html = await response.text();
  if (!html.includes(seriesId)) throw new Error(`BLS timeseries page did not name ${seriesId}`);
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
