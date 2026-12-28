/**
 * Public housing series and two derived lines. Writes nothing.
 * Derived values use only published inputs from the same period.
 */

import type { Observation, Series } from "../schema/index.ts";
import {
  CENSUS_H5_FOOTNOTES_URL,
  CENSUS_H5_LANDING_URL,
  CENSUS_H5_URL,
  censusRowsBefore,
  fetchCensusH5,
  footnoteTextFor,
  type CensusH5Table,
} from "./census-h5.ts";
import { fetchPublicFredSeries, insertSkippedPeriods, type PublicFredSpec } from "./fred.ts";
import type { DatedValue } from "./parse.ts";

const BLS = "U.S. Bureau of Labor Statistics";
const CENSUS = "U.S. Census Bureau";
const FHFA = "U.S. Federal Housing Finance Agency";
const FREDDIE = "Freddie Mac";

const HOUSING_SPECS: readonly PublicFredSpec[] = [
  { id: "fhfa-purchase-only", title: "FHFA purchase-only house price index", section: "housing", seriesId: "HPIPONM226S", sourceOrg: FHFA, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "rents", title: "Rent of primary residence", section: "housing", seriesId: "CUSR0000SEHA", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "owners-equivalent-rent", title: "Owners' equivalent rent", section: "housing", seriesId: "CUSR0000SEHC", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "new-home-price", title: "Median new-home price", section: "housing", seriesId: "MSPNHSUS", sourceOrg: CENSUS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "new-home-price-quarterly", title: "Median new-home price, quarterly", section: "housing", seriesId: "MSPUS", sourceOrg: CENSUS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "mortgage-rate", title: "30-year fixed mortgage rate", section: "housing", seriesId: "MORTGAGE30US", sourceOrg: FREDDIE, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "household-income", title: "Median household income", section: "housing", seriesId: "MEHOINUSA646N", sourceOrg: CENSUS, seasonalAdjustment: "Not Seasonally Adjusted" },
];

export const MORTGAGE_FORMULA = "Monthly principal and interest equals the payment on a 30-year fixed loan for 80 percent of the Census median new-home price (MSPNHSUS). The interest rate is the last published Freddie Mac 30-year weekly rate (MORTGAGE30US) in that month, divided by 12. Taxes and insurance are excluded. If the price is blank or that month has no published weekly rate, the payment is null. The rate is not carried into a later month.";

export const PRICE_TO_INCOME_FORMULA = "Price to income is the quarterly Census median new-home price (MSPUS) divided by Census median household income for the same calendar year. Income is Census table H-5 current-dollar median household income (All Races) for 1967–1983 and FRED MEHOINUSA646N, which matches H-5, for 1984 onward. If either published value is missing, the ratio is null. Income from another year is not used.";

export function monthlyPrincipalAndInterest(price: number, annualPercent: number): number {
  const loan = price * 0.8;
  const monthlyRate = annualPercent / 100 / 12;
  const payments = 360;
  if (monthlyRate === 0) return loan / payments;
  const growth = (1 + monthlyRate) ** payments;
  return (loan * monthlyRate * growth) / (growth - 1);
}

export function mortgagePayment(price: Series, rate: Series): Series {
  if (price.status !== "available" || rate.status !== "available") {
    return missingDerived(
      "mortgage-payment-median-home",
      "Mortgage payment on a median home",
      "A published input is missing, so the payment is not calculated.",
    );
  }
  const rates = lastPublishedInMonth(rate);
  const observations = price.observations.map((observation) => {
    const annualPercent = rates.get(observation.date.slice(0, 7));
    if (observation.value === null || annualPercent === undefined) {
      return { date: observation.date, value: null, provenance: "derived" as const };
    }
    return {
      date: observation.date,
      value: monthlyPrincipalAndInterest(observation.value, annualPercent),
      provenance: "derived" as const,
    };
  });
  return derivedSeries({
    id: "mortgage-payment-median-home",
    title: "Mortgage payment on a median home",
    description: `Derived. ${MORTGAGE_FORMULA}`,
    sourceOrg: `${price.source_org} and ${rate.source_org}`,
    sourceUrl: price.source_url,
    seriesId: `${price.series_id}/${rate.series_id}`,
    units: "U.S. Dollars per month",
    frequency: "monthly",
    lastUpdated: laterDate(price.last_updated, rate.last_updated),
    methodNotes: MORTGAGE_FORMULA,
    observations,
  });
}

export function priceToIncome(price: Series, income: Series): Series {
  if (price.status !== "available" || income.status !== "available") {
    return missingDerived(
      "price-to-income",
      "Price to income",
      "A published input is missing, so the ratio is not calculated.",
    );
  }
  const incomeByYear = new Map(income.observations.map((observation) => [observation.date.slice(0, 4), observation.value]));
  const observations = price.observations.map((observation) => {
    const annualIncome = incomeByYear.get(observation.date.slice(0, 4));
    if (observation.value === null || annualIncome === undefined || annualIncome === null || annualIncome === 0) {
      return { date: observation.date, value: null, provenance: "derived" as const };
    }
    return { date: observation.date, value: observation.value / annualIncome, provenance: "derived" as const };
  });
  return derivedSeries({
    id: "price-to-income",
    title: "Price to income",
    description: `Derived. ${PRICE_TO_INCOME_FORMULA}`,
    sourceOrg: price.source_org,
    sourceUrl: price.source_url,
    seriesId: `${price.series_id}/${income.series_id}`,
    units: "Ratio of median new-home price to median household income",
    frequency: price.frequency,
    lastUpdated: laterDate(price.last_updated, income.last_updated),
    methodNotes: PRICE_TO_INCOME_FORMULA,
    observations,
  });
}

export async function fetchHousing(
  retrieved = new Date().toISOString().slice(0, 10),
  storedIncome?: Series,
): Promise<Series[]> {
  const loaded: Series[] = [];
  for (const spec of HOUSING_SPECS) {
    const series = await fetchPublicFredSeries(spec, retrieved);
    loaded.push(spec.id === "mortgage-rate" ? citeFreddieMac(series) : series);
  }
  const byId = new Map(loaded.map((series) => [series.id, series]));
  const price = byId.get("new-home-price");
  const rate = byId.get("mortgage-rate");
  const quarterly = byId.get("new-home-price-quarterly");
  const fredIncome = byId.get("household-income");
  if (!price || !rate || !quarterly || !fredIncome) throw new Error("housing inputs were not fetched");
  let census: CensusH5Table | undefined;
  try {
    census = await fetchCensusH5(new Date(`${retrieved}T00:00:00Z`));
  } catch (error) {
    console.warn(`Census H-5 was not read: ${error instanceof Error ? error.message : String(error)}`);
    census = undefined;
  }
  const income = extendHouseholdIncome(fredIncome, census, storedIncome, retrieved);
  byId.set("household-income", income);
  const seriesList = loaded.map((series) => (series.id === "household-income" ? income : series));
  return [...seriesList, mortgagePayment(price, rate), priceToIncome(quarterly, income)];
}

export function extendHouseholdIncome(
  fred: Series,
  census: CensusH5Table | undefined,
  stored: Series | undefined,
  retrieved: string,
): Series {
  if (fred.status !== "available") return fred;
  const fredFirst = firstPublishedYear(fred.observations);
  if (fredFirst === null) return fred;
  const censusExtra = census ? censusRowsBefore(census.rows, fredFirst) : [];
  const storedExtra = storedDatedBefore(stored, fredFirst);
  const extra = mergeDated(storedExtra, censusExtra);
  if (extra.length === 0) return fred;
  const merged = insertSkippedPeriods(
    mergeDated(extra, fred.observations.map(observationToDated)),
    "annual",
  );
  const footnoteIds = [
    ...new Set([
      ...(census?.rows.filter((row) => row.year < fredFirst).flatMap((row) => row.footnoteIds) ?? []),
      ...footnoteIdsFromNotes(extra),
    ]),
  ];
  const usedNotes = footnoteTextFor(footnoteIds, census?.footnotes ?? new Map());
  const censusCite = censusExtra.length > 0
    ? `Years ${extra[0]?.date.slice(0, 4)}–${fredFirst - 1} are the All Races current-dollar median from Census table H-5 (${CENSUS_H5_URL}), retrieved ${retrieved}.`
    : `Years before ${fredFirst} are stored Census table H-5 current-dollar medians kept because the live H-5 workbook was not read.`;
  const overlapNote =
    "Overlapping 1984-forward values come from FRED MEHOINUSA646N and match the published Census H-5 current-dollar median; a year with two Census rows uses the FRED value, which is one of those published figures, not an average.";
  const footnoteNote = usedNotes.length > 0
    ? `Census methodology footnotes on the backfilled years: ${usedNotes.join(" ")} Full note list: ${CENSUS_H5_FOOTNOTES_URL}.`
    : `Census methodology footnotes: ${CENSUS_H5_FOOTNOTES_URL}.`;
  return {
    ...fred,
    last_updated: latestDate(fred.last_updated, stored?.last_updated ?? "", census?.lastUpdated ?? ""),
    source_url: CENSUS_H5_LANDING_URL,
    method_notes: [
      censusCite,
      overlapNote,
      fred.method_notes,
      "The inflation-adjusted H-5 column is not used.",
      footnoteNote,
      "A later FRED refresh keeps the pre-1984 Census years. No value is interpolated, carried forward, or estimated.",
    ].join(" "),
    observations: merged.map((row) => ({
      date: row.date,
      value: row.value,
      provenance: "source" as const,
      ...(row.note ? { note: row.note } : {}),
    })),
  };
}

function firstPublishedYear(observations: readonly Observation[]): number | null {
  const first = observations.find((observation) => observation.value !== null);
  if (!first) return null;
  const year = Number(first.date.slice(0, 4));
  return Number.isInteger(year) ? year : null;
}

function storedDatedBefore(stored: Series | undefined, beforeYear: number): DatedValue[] {
  if (!stored) return [];
  return stored.observations
    .filter((observation) => Number(observation.date.slice(0, 4)) < beforeYear)
    .map(observationToDated);
}

function observationToDated(observation: Observation): DatedValue {
  return {
    date: observation.date,
    value: observation.value,
    ...(observation.note ? { note: observation.note } : {}),
  };
}

function mergeDated(left: readonly DatedValue[], right: readonly DatedValue[]): DatedValue[] {
  const map = new Map<string, DatedValue>();
  for (const row of left) map.set(row.date, { date: row.date, value: row.value, ...(row.note ? { note: row.note } : {}) });
  for (const row of right) {
    const previous = map.get(row.date);
    const note = row.note || previous?.note;
    map.set(row.date, { date: row.date, value: row.value, ...(note ? { note } : {}) });
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function citeFreddieMac(series: Series): Series {
  if (series.status !== "available") return series;
  return {
    ...series,
    method_notes: `${series.method_notes} Freddie Mac Primary Mortgage Market Survey. FRED marks this series copyrighted, citation required. This file cites Freddie Mac and stores the published weekly rate.`,
  };
}

function lastPublishedInMonth(series: Series): Map<string, number> {
  const chosen = new Map<string, { date: string; value: number }>();
  for (const observation of series.observations) {
    if (observation.value === null) continue;
    const month = observation.date.slice(0, 7);
    const previous = chosen.get(month);
    if (!previous || observation.date > previous.date) chosen.set(month, { date: observation.date, value: observation.value });
  }
  return new Map([...chosen].map(([month, observation]) => [month, observation.value]));
}

function laterDate(left: string, right: string): string {
  return latestDate(left, right);
}

function latestDate(...dates: string[]): string {
  const valid = dates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  return valid.at(-1) ?? dates.find(Boolean) ?? "";
}

function footnoteIdsFromNotes(rows: readonly DatedValue[]): number[] {
  const ids: number[] = [];
  for (const row of rows) {
    for (const match of (row.note ?? "").matchAll(/\((\d+)\)/g)) ids.push(Number(match[1]));
  }
  return ids;
}

function derivedSeries(input: {
  id: string;
  title: string;
  description: string;
  sourceOrg: string;
  sourceUrl: string;
  seriesId: string;
  units: string;
  frequency: string;
  lastUpdated: string;
  methodNotes: string;
  observations: Series["observations"];
}): Series {
  return {
    schema_version: 1,
    id: input.id,
    title: input.title,
    section: "housing",
    description: input.description,
    status: input.observations.some((observation) => observation.value !== null) ? "available" : "missing",
    source_org: input.sourceOrg,
    source_url: input.sourceUrl,
    series_id: input.seriesId,
    units: input.units,
    frequency: input.frequency,
    last_updated: input.lastUpdated,
    method_notes: input.methodNotes,
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    derived: true,
    observations: input.observations,
  };
}

function missingDerived(id: string, title: string, reason: string): Series {
  return {
    schema_version: 1,
    id,
    title,
    section: "housing",
    description: `Series not available. ${reason}`,
    status: "missing",
    source_org: "",
    source_url: "",
    series_id: "",
    units: "",
    frequency: "",
    last_updated: "",
    method_notes: "",
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    derived: true,
    observations: [],
  };
}
