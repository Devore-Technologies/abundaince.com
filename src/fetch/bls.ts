/**
 * Public BLS item indexes that FRED does not host.
 * Unregistered API v2 is limited to a 10-year window. Writes nothing.
 * Registered keys allow 20-year windows; Chart of the Century uses those in fetch/fan.ts.
 */

import type { SectionId, Series } from "../schema/index.ts";
import { insertSkippedPeriods } from "./fred.ts";
import { parseBlsSeries, parseCuSeriesCatalog, type DatedValue } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const CATALOG_URL = "https://download.bls.gov/pub/time.series/cu/cu.series";
const API_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/";

export interface BlsItemSpec {
  id: string;
  title: string;
  section: SectionId;
  seriesId: string;
  seasonalCode: "S" | "U";
}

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

export async function fetchBlsItems(specs: readonly BlsItemSpec[], retrieved: string): Promise<Series[]> {
  const year = Number(retrieved.slice(0, 4));
  if (!Number.isInteger(year)) throw new Error(`retrieval date is invalid: ${retrieved}`);
  const startYear = year - 9;
  const endYear = year;
  let catalogText = "";
  let lastUpdated = "";
  let payload: unknown;
  try {
    // cu.series is application/octet-stream. Accept: text/plain is a 406.
    const catalogResponse = await request(CATALOG_URL, { accept: "*/*" });
    lastUpdated = httpDate(catalogResponse.headers.get("last-modified"));
    catalogText = await catalogResponse.text();
    const apiResponse = await request(API_URL, {
      accept: "application/json",
      "content-type": "application/json",
    }, JSON.stringify({
      seriesid: specs.map((spec) => spec.seriesId),
      startyear: String(startYear),
      endyear: String(endYear),
    }));
    payload = JSON.parse(await apiResponse.text()) as unknown;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return specs.map((spec) => unavailableBlsSeries(spec, reason));
  }

  const catalog = parseCuSeriesCatalog(catalogText);
  const built: Series[] = [];
  for (const spec of specs) {
    try {
      await confirmTimeseriesPage(spec.seriesId);
      built.push(buildBlsSeries(spec, catalog, payload, lastUpdated, retrieved, startYear, endYear));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      built.push(unavailableBlsSeries(spec, reason));
    }
  }
  return built;
}

function buildBlsSeries(
  spec: BlsItemSpec,
  catalog: ReturnType<typeof parseCuSeriesCatalog>,
  payload: unknown,
  lastUpdated: string,
  retrieved: string,
  startYear: number,
  endYear: number,
): Series {
  const record = catalog.get(spec.seriesId);
  if (!record) throw new Error(`BLS cu.series has no row for ${spec.seriesId}`);
  if (record.seasonal !== spec.seasonalCode) {
    throw new Error(`BLS cu.series seasonal code for ${spec.seriesId} was ${record.seasonal}, expected ${spec.seasonalCode}`);
  }
  if (record.periodicity !== "R") throw new Error(`BLS cu.series periodicity for ${spec.seriesId} was ${record.periodicity}, expected monthly`);
  if (!record.basePeriod || !record.title) throw new Error(`BLS cu.series row for ${spec.seriesId} is missing a title or base period`);
  const seasonalAdjustment = spec.seasonalCode === "S" ? "Seasonally Adjusted" : "Not Seasonally Adjusted";
  const rows = insertSkippedPeriods(
    readApiSeries(payload, spec.seriesId).filter((row) => {
      const observationYear = Number(row.date.slice(0, 4));
      return observationYear >= startYear && observationYear <= endYear;
    }),
    "monthly",
  );
  if (!rows.some((row) => row.value !== null)) throw new Error(`BLS API returned no published monthly value for ${spec.seriesId}`);
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: spec.section,
    description: `${record.title}. ${seasonalAdjustment}.`,
    status: "available",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: `https://data.bls.gov/timeseries/${spec.seriesId}`,
    series_id: spec.seriesId,
    units: `Index ${record.basePeriod}`,
    frequency: "monthly",
    last_updated: lastUpdated,
    method_notes: [
      `${seasonalAdjustment} monthly series ${spec.seriesId}, copied on ${retrieved} from the BLS public API v2.`,
      "No registration key was used.",
      `Unregistered requests are limited to a 10-year window, so this file covers ${startYear} through ${endYear}.`,
      "Earlier history published by BLS is not in this file and was not estimated.",
      `The cu.series catalog names this item “${record.title}” and the base period ${record.basePeriod}.`,
      `Last updated is the Last-Modified date of that catalog file, ${lastUpdated}.`,
      "A blank or skipped month inside the returned window is stored as null.",
      "No value is interpolated, carried forward, or estimated.",
    ].join(" "),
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

function readApiSeries(payload: unknown, seriesId: string): DatedValue[] {
  if (!isRecord(payload) || payload.status !== "REQUEST_SUCCEEDED") {
    const message = isRecord(payload) && Array.isArray(payload.message) ? payload.message.join(" ") : "unexpected response";
    throw new Error(`BLS API request failed for ${seriesId}: ${message}`);
  }
  const results = payload.Results;
  if (!isRecord(results) || !Array.isArray(results.series)) throw new Error("BLS API results are missing");
  const series = results.series.find((item) => isRecord(item) && item.seriesID === seriesId);
  if (!series) throw new Error(`BLS API returned no series ${seriesId}`);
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
