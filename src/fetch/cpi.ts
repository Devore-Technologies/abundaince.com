/**
 * Fetch headline and core CPI-U. Writes nothing. Does not import charts or pages.
 * An API key, if present, is read from the environment at runtime and is not stored.
 */

import type { Series } from "../schema/index.ts";
import { validateSeries } from "../validate/index.ts";
import { mergePreservingHistory } from "./fan.ts";
import {
  agreeOnOverlap,
  parseBlsAnnualAverages,
  parseBlsSeries,
  parseFredApiObservations,
  parseFredApiUpdated,
  parseFredCsv,
  readFredUpdatedDate,
  type DatedValue,
} from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public CPI tracker)";

interface CpiSpec {
  id: string;
  title: string;
  description: string;
  fred: string;
  bls: string;
}

const SPECS: readonly CpiSpec[] = [
  {
    id: "cpi-u-headline",
    title: "Headline CPI-U",
    description: "Consumer Price Index for All Urban Consumers, all items, U.S. city average. Not seasonally adjusted.",
    fred: "CPIAUCNS",
    bls: "CUUR0000SA0",
  },
  {
    id: "cpi-u-core",
    title: "Core CPI-U",
    description: "CPI-U, all items less food and energy, U.S. city average. Not seasonally adjusted.",
    fred: "CPILFENS",
    bls: "CUUR0000SA0L1E",
  },
];

const ALL_ITEMS_URL = "https://download.bls.gov/pub/time.series/cu/cu.data.1.AllItems";
const HEADLINE_BLS_ID = "CUUR0000SA0";

export interface HeadlineAnnualFile {
  schema_version: number;
  id: string;
  source_org: string;
  source_url: string;
  series_id: string;
  period: string;
  units: string;
  last_updated: string;
  method_notes: string;
  observations: { date: string; value: number | null }[];
}

/** Fresh published years win. Stored years the live pull omitted are kept. An empty live file is not used. */
export function mergeHeadlineAnnuals(fresh: HeadlineAnnualFile, stored?: HeadlineAnnualFile): HeadlineAnnualFile {
  const published = fresh.observations.filter((row) => row.value !== null);
  if (published.length === 0) {
    if (stored && stored.observations.some((row) => row.value !== null)) return stored;
    throw new Error("BLS annual averages response had no M13 rows");
  }
  const merged = mergePreservingHistory(
    fresh.observations.map((row) => ({ date: row.date, value: row.value })),
    (stored?.observations ?? []).map((row) => ({ date: row.date, value: row.value })),
  );
  return {
    ...fresh,
    last_updated: stored && stored.last_updated > fresh.last_updated ? stored.last_updated : fresh.last_updated,
    observations: merged.map((row) => ({ date: row.date, value: row.value })),
  };
}

/** Official BLS annual averages (M13) for headline CPI-U. Not mixed into the monthly series. */
export function buildHeadlineAnnualFile(text: string, lastUpdated: string): HeadlineAnnualFile {
  const rows = parseBlsAnnualAverages(text, HEADLINE_BLS_ID);
  const y2025 = rows.find((row) => row.date === "2025-01-01");
  const y2025Note = y2025 && y2025.value !== null
    ? ` October 2025 has no monthly value; BLS still published the 2025 annual average as ${y2025.value}.`
    : "";
  return {
    schema_version: 1,
    id: "cpi-u-headline-annual",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: ALL_ITEMS_URL,
    series_id: HEADLINE_BLS_ID,
    period: "M13",
    units: "Index, 1982–84 = 100",
    last_updated: lastUpdated,
    method_notes: `Official BLS annual averages (period M13) for headline CPI-U, all items, not seasonally adjusted, copied from cu.data.1.AllItems. These are published annual averages, not monthly interpolations and not an 11-month mean.${y2025Note} Monthly headline CPI stays in data/series/cpi-u-headline.json; annual averages are not mixed into that monthly file.`,
    observations: rows.map((row) => ({ date: row.date, value: row.value })),
  };
}

export async function fetchHeadlineAnnuals(now = new Date(), stored?: HeadlineAnnualFile): Promise<HeadlineAnnualFile> {
  const text = await requestText(ALL_ITEMS_URL);
  const fresh = buildHeadlineAnnualFile(text, now.toISOString().slice(0, 10));
  return mergeHeadlineAnnuals(fresh, stored);
}

export async function fetchCpi(now = new Date()): Promise<Series[]> {
  const fredKey = optionalEnv("FRED_API_KEY");
  const blsKey = optionalEnv("BLS_API_KEY");
  const retrieved = now.toISOString().slice(0, 10);
  const bls = await fetchBls(SPECS.map((spec) => spec.bls), blsKey);
  const seriesList: Series[] = [];

  for (const spec of SPECS) {
    const fred = await fetchFred(spec.fred, fredKey);
    const checked = bls.get(spec.bls);
    if (!checked) throw new Error(`BLS did not return ${spec.bls}`);
    const overlap = agreeOnOverlap(fred.rows, checked);
    if (!overlap.ok) {
      throw new Error(`FRED ${spec.fred} and BLS ${spec.bls} disagree: ${overlap.errors.slice(0, 5).join("; ")}`);
    }
    const notes = new Map(checked.filter((row) => row.note).map((row) => [row.date, row.note]));
    const series = buildSeries(spec, fred, notes, retrieved, fredKey);
    const errors = validateSeries(series, `${spec.id}.json`);
    if (errors.length > 0) throw new Error(errors.join("\n"));
    seriesList.push(series);
  }
  return seriesList;
}

function buildSeries(
  spec: CpiSpec,
  fred: { rows: DatedValue[]; lastUpdated: string },
  notes: Map<string, string | undefined>,
  retrieved: string,
  fredKey: string | undefined,
): Series {
  const observations = [...fred.rows]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((row) => {
      const note = notes.get(row.date);
      const observation: Series["observations"][number] = { date: row.date, value: row.value, provenance: "source" };
      if (note) observation.note = note;
      return observation;
    });
  const access = fredKey ? "the FRED API using FRED_API_KEY from the environment" : "the FRED public CSV, with no API key";
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: "cpi",
    description: spec.description,
    status: "available",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: `https://fred.stlouisfed.org/series/${spec.fred}`,
    series_id: spec.fred,
    units: "Index, 1982–84 = 100",
    frequency: "monthly",
    last_updated: fred.lastUpdated,
    method_notes: `Not seasonally adjusted CPI-U. Retrieved ${retrieved} from ${access}. Each overlapping month was checked against BLS series ${spec.bls}; the file is not written if a month disagrees. Months with no published value are stored as null and are not filled. Monthly observations are dated the first of the month, matching FRED. FRED series ${spec.fred} mirrors BLS ${spec.bls}.`,
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations,
  };
}

async function fetchFred(seriesId: string, apiKey: string | undefined): Promise<{ rows: DatedValue[]; lastUpdated: string }> {
  if (apiKey) {
    const observationsUrl = new URL("https://api.stlouisfed.org/fred/series/observations");
    observationsUrl.searchParams.set("series_id", seriesId);
    observationsUrl.searchParams.set("file_type", "json");
    observationsUrl.searchParams.set("api_key", apiKey);
    const metaUrl = new URL("https://api.stlouisfed.org/fred/series");
    metaUrl.searchParams.set("series_id", seriesId);
    metaUrl.searchParams.set("file_type", "json");
    metaUrl.searchParams.set("api_key", apiKey);
    const observations = parseFredApiObservations(JSON.parse(await requestText(observationsUrl)));
    const lastUpdated = parseFredApiUpdated(JSON.parse(await requestText(metaUrl)));
    return { rows: observations, lastUpdated };
  }
  const csvUrl = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`;
  const parsed = parseFredCsv(await requestText(csvUrl));
  if (parsed.seriesId !== seriesId) throw new Error(`FRED CSV header was ${parsed.seriesId}, expected ${seriesId}`);
  const lastUpdated = readFredUpdatedDate(await requestText(`https://fred.stlouisfed.org/series/${encodeURIComponent(seriesId)}`));
  return { rows: parsed.rows, lastUpdated };
}

async function fetchBls(seriesIds: string[], apiKey: string | undefined): Promise<Map<string, DatedValue[]>> {
  const body: Record<string, unknown> = {
    seriesid: seriesIds,
    startyear: "2017",
    endyear: String(new Date().getUTCFullYear()),
  };
  if (apiKey) body.registrationkey = apiKey;
  console.log(JSON.stringify({ message: "bls request", auth: apiKey ? "env" : "keyless", series: seriesIds }));
  const text = await requestText("https://api.bls.gov/publicAPI/v2/timeseries/data/", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const payload: unknown = JSON.parse(text);
  if (!isRecord(payload) || payload.status !== "REQUEST_SUCCEEDED" || !isRecord(payload.Results) || !Array.isArray(payload.Results.series)) {
    throw new Error(`BLS request failed (${isRecord(payload) ? String(payload.status) : "invalid payload"})`);
  }
  const map = new Map<string, DatedValue[]>();
  for (const series of payload.Results.series) {
    if (!isRecord(series) || typeof series.seriesID !== "string") throw new Error("BLS series is missing an id");
    map.set(series.seriesID, parseBlsSeries(series));
  }
  return map;
}

async function requestText(url: string | URL, init?: RequestInit): Promise<string> {
  const response = await fetch(url, {
    ...init,
    headers: { accept: "text/csv, text/html, application/json", "user-agent": USER_AGENT, ...init?.headers },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`request failed (${response.status}) for ${redact(url)}`);
  return response.text();
}

function redact(url: string | URL): string {
  const parsed = new URL(url);
  if (parsed.searchParams.has("api_key")) parsed.searchParams.set("api_key", "redacted");
  return parsed.toString();
}

function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
