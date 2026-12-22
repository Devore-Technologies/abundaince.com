/**
 * Fan-chart CPI-U series from the BLS public API v2.
 * Uses 20-year windows when BLS_API_KEY is set. Writes nothing.
 * Unpublished months stay null. Unregistered runs must skip this fetch.
 */

import { FAN_SPECS, type FanCatalog, type Series } from "../schema/index.ts";
import { blsRegistrationKey, blsYearWindows } from "./bls.ts";
import { insertSkippedPeriods } from "./fred.ts";
import { parseBlsSeries, parseCuSeriesCatalog, type DatedValue } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const CATALOG_URL = "https://download.bls.gov/pub/time.series/cu/cu.series";
const API_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/";

export { blsRegistrationKey, blsYearWindows } from "./bls.ts";

export function fanApiWindows(now = new Date()): { startyear: number; endyear: number }[] {
  const year = now.getUTCFullYear();
  if (!Number.isInteger(year)) throw new Error(`retrieval year is invalid: ${year}`);
  return blsYearWindows(2000, year, 20);
}

export function mergeFanRows(windows: readonly DatedValue[][]): DatedValue[] {
  const map = new Map<string, DatedValue>();
  for (const rows of windows) {
    for (const row of rows) map.set(row.date, row);
  }
  return [...map.values()].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
}

export function buildFanSeries(
  spec: (typeof FAN_SPECS)[number],
  catalog: ReturnType<typeof parseCuSeriesCatalog>,
  windowRows: readonly DatedValue[][],
  lastUpdated: string,
  retrieved: string,
): Series {
  const record = catalog.get(spec.seriesId);
  const title = record?.title || spec.title;
  const basePeriod = record?.basePeriod?.trim();
  const merged = insertSkippedPeriods(mergeFanRows(windowRows), "monthly");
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
    last_updated: lastUpdated,
    method_notes: [
      `Not seasonally adjusted monthly CPI-U series ${spec.seriesId}, copied on ${retrieved} from the BLS public API v2 using BLS_API_KEY.`,
      "Two 20-year windows were requested (2000-2019 and 2020 through the current year).",
      record ? `The cu.series catalog names this item “${title}”${basePeriod ? ` and the base period ${basePeriod}` : ""}.` : "",
      spec.id === "smartphones" ? "The smartphones index starts December 2019. It is omitted from the Since 2000 window." : "",
      "A blank or skipped month inside the returned window is stored as null.",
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
      "Monthly CPI-U index levels, U.S. city average, not seasonally adjusted, copied from the BLS Public Data API v2. Percent change is (latest / window start - 1) x 100 from published values only. Unpublished months stay null.",
    series,
  };
}

export async function fetchFan(now = new Date()): Promise<FanCatalog | null> {
  const key = blsRegistrationKey();
  if (!key) return null;
  const retrieved = now.toISOString().slice(0, 10);
  const windows = fanApiWindows(now);
  const seriesIds = FAN_SPECS.map((spec) => spec.seriesId);
  const catalogResponse = await request(CATALOG_URL, { accept: "*/*" });
  const lastUpdated = httpDate(catalogResponse.headers.get("last-modified"));
  const catalog = parseCuSeriesCatalog(await catalogResponse.text());
  const windowPayloads: unknown[] = [];
  for (const window of windows) {
    const apiResponse = await request(
      API_URL,
      { accept: "application/json", "content-type": "application/json" },
      JSON.stringify({
        seriesid: seriesIds,
        startyear: String(window.startyear),
        endyear: String(window.endyear),
        registrationkey: key,
        catalog: true,
      }),
    );
    windowPayloads.push(JSON.parse(await apiResponse.text()) as unknown);
  }
  const built: Series[] = [];
  for (const spec of FAN_SPECS) {
    const rows = windowPayloads.map((payload) => readApiSeries(payload, spec.seriesId));
    built.push(buildFanSeries(spec, catalog, rows, lastUpdated, retrieved));
  }
  return buildFanCatalog(built, retrieved);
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
