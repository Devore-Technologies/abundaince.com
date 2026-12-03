/**
 * Keyless FRED public CSV plus the series page.
 * Writes nothing. Does not import charts or pages.
 */

import type { SectionId, Series } from "../schema/index.ts";
import { addMonths } from "../schema/index.ts";
import { parseFredCsv, readFredSeriesFacts, type DatedValue, type FredPageFacts } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";

export interface PublicFredSpec {
  id: string;
  title: string;
  section: SectionId;
  seriesId: string;
  sourceOrg: string;
  seasonalAdjustment: FredPageFacts["seasonalAdjustment"];
}

export function buildPublicFredSeries(spec: PublicFredSpec, csvText: string, html: string, retrieved: string): Series {
  const parsed = parseFredCsv(csvText.replace(/^\uFEFF/, ""));
  if (parsed.seriesId !== spec.seriesId) {
    throw new Error(`FRED CSV header was ${parsed.seriesId}, expected ${spec.seriesId}`);
  }
  const facts = readFredSeriesFacts(html);
  if (facts.sourceOrg !== spec.sourceOrg) {
    throw new Error(`FRED page source was ${facts.sourceOrg}, expected ${spec.sourceOrg}`);
  }
  if (facts.seasonalAdjustment !== spec.seasonalAdjustment) {
    throw new Error(`FRED page seasonal adjustment was ${facts.seasonalAdjustment}, expected ${spec.seasonalAdjustment}`);
  }
  const rows = insertSkippedPeriods(parsed.rows, facts.frequency);
  const published = rows.find((row) => row.date === facts.latestDate);
  if (!published) throw new Error(`FRED page latest date ${facts.latestDate} is not in the CSV for ${spec.seriesId}`);
  if (!samePublishedValue(published.value, facts.latestValue)) {
    throw new Error(
      `FRED page latest value ${String(facts.latestValue)} does not match the CSV value ${String(published.value)} for ${spec.seriesId} on ${facts.latestDate}`,
    );
  }
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: spec.section,
    description: `${facts.title}. ${facts.seasonalAdjustment}.`,
    status: "available",
    source_org: facts.sourceOrg,
    source_url: `https://fred.stlouisfed.org/series/${spec.seriesId}`,
    series_id: spec.seriesId,
    units: facts.units,
    frequency: facts.frequency,
    last_updated: facts.lastUpdated,
    method_notes: methodNotes(spec, facts, retrieved),
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: rows.map((row) => ({ date: row.date, value: row.value, provenance: "source" as const })),
  };
}

export function unavailableFredSeries(spec: PublicFredSpec, reason: string): Series {
  const detail = reason.replace(/\s+/g, " ").trim().slice(0, 400);
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: spec.section,
    description: `Series not available. ${detail}`,
    status: "missing",
    source_org: spec.sourceOrg,
    source_url: `https://fred.stlouisfed.org/series/${spec.seriesId}`,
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

export async function fetchPublicFredSeries(spec: PublicFredSpec, retrieved: string): Promise<Series> {
  const csvUrl = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(spec.seriesId)}`;
  const pageUrl = `https://fred.stlouisfed.org/series/${encodeURIComponent(spec.seriesId)}`;
  try {
    const csv = await requestText(csvUrl);
    const html = await requestText(pageUrl);
    return buildPublicFredSeries(spec, csv, html, retrieved);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return unavailableFredSeries(spec, reason);
  }
}

function methodNotes(spec: PublicFredSpec, facts: FredPageFacts, retrieved: string): string {
  const gap =
    facts.frequency === "monthly" || facts.frequency === "quarterly" || facts.frequency === "annual"
      ? `A ${facts.frequency} period the CSV skips is stored as null.`
      : "A period the CSV omits is omitted here. It is not filled from a neighboring period.";
  return [
    `${facts.seasonalAdjustment} ${facts.frequencyLabel.toLowerCase()} series ${spec.seriesId}, copied on ${retrieved} from the FRED public CSV.`,
    "No API key was used.",
    `The FRED series page names the source as ${facts.sourceOrg} and the units as ${facts.units}.`,
    "A blank cell is stored as null.",
    gap,
    "No value is interpolated, carried forward, or estimated.",
    `The latest observation printed on the series page, ${facts.latestDate}, matched the CSV.`,
  ].join(" ");
}

export function insertSkippedPeriods(rows: DatedValue[], frequency: FredPageFacts["frequency"]): DatedValue[] {
  const step = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : frequency === "annual" ? 12 : 0;
  const sorted = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: DatedValue[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const row = sorted[index];
    if (step !== 0 && !row.date.endsWith("-01")) throw new Error(`${frequency} observation ${row.date} is not dated on the first`);
    if (index > 0 && row.date === sorted[index - 1].date) throw new Error(`duplicate observation date ${row.date}`);
    if (step !== 0 && index > 0) {
      let expected = addMonths(sorted[index - 1].date, step);
      while (expected < row.date) {
        out.push({ date: expected, value: null });
        expected = addMonths(expected, step);
      }
    }
    out.push(row);
  }
  return out;
}

function samePublishedValue(csvValue: number | null, pageValue: number | null): boolean {
  if (csvValue === null || pageValue === null) return csvValue === pageValue;
  return Math.abs(csvValue - pageValue) < 0.00051;
}

async function requestText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { accept: "text/csv, text/html", "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`request failed (${response.status}) for ${url}`);
  return response.text();
}
