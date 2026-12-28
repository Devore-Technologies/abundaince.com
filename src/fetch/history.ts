/**
 * Longer official counterparts for household and housing charts.
 * Writes nothing. A later refresh keeps stored periods the live pull omitted.
 * Frequencies are never mixed: monthly stays monthly, annual stays annual.
 */

import type { FanCatalog, Series } from "../schema/index.ts";
import { fetchBlsItems, type BlsItemSpec } from "./bls.ts";
import { mergePreservingHistory, storedDatedValues } from "./fan.ts";
import { fetchPublicFredSeries, insertSkippedPeriods, type PublicFredSpec } from "./fred.ts";
import { parseBeaNipaAnnual, type DatedValue } from "./parse.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const BLS = "U.S. Bureau of Labor Statistics";
const FHFA = "U.S. Federal Housing Finance Agency";
const BEA = "U.S. Bureau of Economic Analysis";
const BEA_ANNUAL_URL = "https://apps.bea.gov/national/Release/TXT/NipaDataA.txt";
const FAN_ELECTRICITY_ID = "electricity";

export const BLS_HISTORY_SPECS: readonly BlsItemSpec[] = [
  {
    id: "rents-nsa",
    title: "Rent (unadjusted)",
    section: "housing",
    seriesId: "CUUR0000SEHA",
    seasonalCode: "U",
    dataFile: "cu.data.12.USHousing",
    descriptionNote:
      "A price index, not a dollar rent. Shown as a longer-history view next to seasonally adjusted rent. Annual averages (M13), including 1913, are not mixed into this monthly series.",
  },
  {
    id: "new-cars-nsa",
    title: "New vehicles (unadjusted)",
    section: "realflation",
    seriesId: "CUUR0000SETA01",
    seasonalCode: "U",
    dataFile: "cu.data.14.USTransportation",
    descriptionNote:
      "A price index, not a sticker price. Shown as a longer-history view next to seasonally adjusted new vehicles. Annual averages (M13) are not mixed into this monthly series.",
  },
  {
    id: "eggs-cpi",
    title: "Eggs (CPI index)",
    section: "realflation",
    seriesId: "CUUR0000SEFH",
    seasonalCode: "U",
    dataFile: "cu.data.11.USFoodBeverage",
    descriptionNote: "A price index, not dollars per dozen. Shown as a longer-history view next to the average price per dozen.",
  },
  {
    id: "beef-cpi",
    title: "Beef and veal (CPI)",
    section: "realflation",
    seriesId: "CUUR0000SEFC",
    seasonalCode: "U",
    dataFile: "cu.data.11.USFoodBeverage",
    descriptionNote:
      "A broader beef and veal price index, not dollars per pound of ground beef. Shown as a longer-history view next to the ground-beef price.",
  },
  {
    id: "gasoline-cpi",
    title: "Gasoline (CPI index)",
    section: "realflation",
    seriesId: "CUUR0000SETB01",
    seasonalCode: "U",
    dataFile: "cu.data.14.USTransportation",
    descriptionNote:
      "A price index for gasoline of all types, not dollars per gallon of regular gasoline. Shown as a longer-history view next to the weekly regular-gasoline price.",
  },
];

export const FHFA_ALL_TRANSACTIONS_SPEC: PublicFredSpec = {
  id: "fhfa-all-transactions",
  title: "All-sales house prices",
  section: "housing",
  seriesId: "USSTHPI",
  sourceOrg: FHFA,
  seasonalAdjustment: "Not Seasonally Adjusted",
};

export const CHILDCARE_PCE_ID = "childcare-pce";
export const CHILDCARE_PCE_CODE = "DCHCRG";

export async function fetchHistorySeries(
  retrieved = new Date().toISOString().slice(0, 10),
  stored: Map<string, Series> = new Map(),
  fan?: FanCatalog,
): Promise<Series[]> {
  const bls = await fetchBlsItems([...BLS_HISTORY_SPECS], retrieved);
  const fhfa = annotateHistory(
    await fetchPublicFredSeries(FHFA_ALL_TRANSACTIONS_SPEC, retrieved),
    "A house price index, not a dollar home price. Shown as a longer-history view next to the purchase-only index. The two series are not spliced.",
  );
  const childcare = await fetchChildcarePce(retrieved, stored.get(CHILDCARE_PCE_ID));
  const electricity = electricityCpiFromFan(fan?.series.find((item) => item.id === FAN_ELECTRICITY_ID), stored.get("electricity-cpi"), retrieved);
  const built = [...bls, fhfa, childcare, electricity];
  return built.map((series) => preserveHistory(series, stored.get(series.id)));
}

export function preserveHistory(fresh: Series, stored?: Series): Series {
  if (fresh.status !== "available") return stored?.status === "available" ? stored : fresh;
  const frequency = periodFrequency(fresh.frequency);
  if (!frequency) return notePreserved(fresh, stored);
  const merged = insertSkippedPeriods(mergePreservingHistory(storedDatedValues(fresh), storedDatedValues(stored)), frequency);
  return notePreserved(
    {
      ...fresh,
      last_updated: laterStamp(fresh.last_updated, stored?.last_updated ?? ""),
      observations: merged.map((row) => ({
        date: row.date,
        value: row.value,
        provenance: "source" as const,
        ...(row.note ? { note: row.note } : {}),
      })),
    },
    stored,
  );
}

export function electricityCpiFromFan(fan: Series | undefined, stored: Series | undefined, retrieved: string): Series {
  if (!fan || fan.status !== "available" || fan.series_id !== "CUUR0000SEHF01") {
    return stored?.status === "available"
      ? stored
      : missingSeries(
        "electricity-cpi",
        "Electricity (CPI)",
        "realflation",
        BLS,
        "https://data.bls.gov/timeseries/CUUR0000SEHF01",
        "CUUR0000SEHF01",
        "The Chart of the Century electricity series was not available to copy.",
      );
  }
  const copied: Series = {
    ...fan,
    id: "electricity-cpi",
    title: "Electricity (CPI)",
    section: "realflation",
    description:
      "Electricity in U.S. city average, all urban consumers, not seasonally adjusted. A price index, not dollars per kilowatt-hour. Copied from the Chart of the Century BLS electricity series (CUUR0000SEHF01).",
    method_notes: [
      fan.method_notes,
      `Copied into this file on ${retrieved} from the stored Chart of the Century electricity series, the same BLS monthly index CUUR0000SEHF01.`,
      "A price index, not dollars per kilowatt-hour.",
      "Earlier stored months are kept when a later refresh omits them.",
      "No value is interpolated, carried forward, or estimated.",
    ].join(" "),
  };
  return preserveHistory(copied, stored);
}

export function buildChildcarePce(
  rows: DatedValue[],
  lastUpdated: string,
  retrieved: string,
  stored?: Series,
): Series {
  const merged = insertSkippedPeriods(mergePreservingHistory(rows, storedDatedValues(stored)), "annual");
  if (!merged.some((row) => row.value !== null)) {
    throw new Error("BEA DCHCRG returned no published annual value");
  }
  const series: Series = {
    schema_version: 1,
    id: CHILDCARE_PCE_ID,
    title: "Child care (PCE)",
    section: "realflation",
    description:
      "BEA chain-type price index for child care (DCHCRG). Annual. Not seasonally adjusted. Not the monthly BLS day-care CPI.",
    status: "available",
    source_org: BEA,
    source_url: BEA_ANNUAL_URL,
    series_id: CHILDCARE_PCE_CODE,
    units: "Index 2017=100",
    frequency: "annual",
    last_updated: laterStamp(lastUpdated, stored?.last_updated ?? ""),
    method_notes: [
      `Annual BEA series ${CHILDCARE_PCE_CODE}, copied on ${retrieved} from the public NIPA annual file ${BEA_ANNUAL_URL}.`,
      "Calendar years only. Monthly and quarterly DCHCRG values in other NIPA files are not mixed in.",
      "The published 2017 value is 100, so the units are Index 2017=100.",
      "Shown as a longer-history view next to the monthly BLS day-care CPI. The two series are not spliced.",
      "A year the file skips is stored as null.",
      "Earlier stored years are kept when a later refresh omits them.",
      "No value is interpolated, carried forward, or estimated.",
    ].join(" "),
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
  return series;
}

export async function fetchChildcarePce(retrieved: string, stored?: Series): Promise<Series> {
  try {
    const response = await fetch(BEA_ANNUAL_URL, {
      headers: { accept: "text/plain", "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`BEA NIPA annual file failed (${response.status})`);
    const lastUpdated = httpDate(response.headers.get("last-modified"));
    const rows = parseBeaNipaAnnual(await response.text(), CHILDCARE_PCE_CODE);
    const series = buildChildcarePce(rows, lastUpdated, retrieved, stored);
    const base2017 = series.observations.find((observation) => observation.date === "2017-01-01");
    if (base2017?.value !== 100) {
      throw new Error(`BEA DCHCRG 2017 was ${String(base2017?.value)}, expected 100`);
    }
    const first = series.observations.find((observation) => observation.value !== null);
    if (first?.date !== "1959-01-01") {
      throw new Error(`BEA DCHCRG first published year was ${first?.date ?? "none"}, expected 1959-01-01`);
    }
    return series;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (stored?.status === "available") return stored;
    return missingSeries(
      CHILDCARE_PCE_ID,
      "Child care (PCE)",
      "realflation",
      BEA,
      BEA_ANNUAL_URL,
      CHILDCARE_PCE_CODE,
      reason,
    );
  }
}

function annotateHistory(series: Series, note: string): Series {
  if (series.status !== "available" || series.description.includes(note)) return series;
  const method = series.method_notes.includes(note) ? series.method_notes : `${series.method_notes} ${note}`;
  return { ...series, description: `${series.description} ${note}`, method_notes: method };
}

function notePreserved(series: Series, stored?: Series): Series {
  if (series.status !== "available") return series;
  const note = "Earlier stored periods are kept when a later refresh omits them.";
  if (series.method_notes.includes(note)) {
    return { ...series, last_updated: laterStamp(series.last_updated, stored?.last_updated ?? "") };
  }
  return {
    ...series,
    last_updated: laterStamp(series.last_updated, stored?.last_updated ?? ""),
    method_notes: `${series.method_notes} ${note}`,
  };
}

function periodFrequency(frequency: string): "monthly" | "quarterly" | "annual" | undefined {
  if (frequency === "monthly" || frequency === "quarterly" || frequency === "annual") return frequency;
  return undefined;
}

function laterStamp(left: string, right: string): string {
  const valid = [left, right].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  return valid.at(-1) ?? left;
}

function httpDate(value: string | null): string {
  if (!value) throw new Error("BEA NIPA response has no Last-Modified date");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`BEA Last-Modified is not a date: ${value}`);
  return date.toISOString().slice(0, 10);
}

function missingSeries(
  id: string,
  title: string,
  section: Series["section"],
  sourceOrg: string,
  sourceUrl: string,
  seriesId: string,
  reason: string,
): Series {
  const detail = reason.replace(/\s+/g, " ").trim().slice(0, 400);
  return {
    schema_version: 1,
    id,
    title,
    section,
    description: `Series not available. ${detail}`,
    status: "missing",
    source_org: sourceOrg,
    source_url: sourceUrl,
    series_id: seriesId,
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
