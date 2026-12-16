/** Long-run CPI average and the comparison against a steady annual rate. */

import type { Series } from "./schema/index.ts";
import { monthIndex } from "./schema/index.ts";

export const FED_ANNUAL_RATE = 0.02;

export interface LongRunInflation {
  startYear: number;
  endYear: number;
  startDate: string;
  endDate: string;
  start: number;
  end: number;
  /** Unrounded compound annual rate, such as 0.03154. */
  rate: number;
  /** Rate rounded to 0.1 percentage point, used to draw the path. */
  usedRate: number;
  /** "3% a year" when the rounded rate is 3.0, otherwise "3.2% a year". */
  label: string;
  /** "about the U.S. long-run average (1913 to 2025, computed from BLS CPI)" */
  about: string;
  /** Plain method for the citation tip and the CSV note. Does not call the rate a target. */
  note: string;
  sourceOrg: string;
  sourceUrl: string;
  seriesId: string;
  updated: string;
}

export interface BenchmarkWindow {
  years: number;
  actual: number;
  /** Compound annual rate of the actual change, in percentage points. */
  actualAnnual: number;
  fedPercent: number;
  longPercent: number;
  nowDollars: number;
  fedDollars: number;
  longDollars: number;
}

function plainNumber(value: number): string {
  const text = value.toFixed(6).replace(/\.?0+$/, "");
  return text === "-0" ? "0" : text;
}

/**
 * Compound annual CPI-U inflation from the published December of the first year
 * (1913 when that December exists) to the latest published December.
 * A year without a December value is not the end year. A missing month inside
 * the span is left as a gap and is not filled to make an annual average.
 */
export function longRunInflation(series: Series): LongRunInflation | null {
  const decembers = series.observations.filter((observation) => observation.date.endsWith("-12-01") && observation.value !== null && observation.value > 0);
  const earliest = decembers[0];
  const start = decembers.find((observation) => observation.date.startsWith("1913-")) ?? earliest;
  const end = decembers[decembers.length - 1];
  if (!start || !end || start.value === null || end.value === null || start.date >= end.date) return null;
  const startYear = Number(start.date.slice(0, 4));
  const endYear = Number(end.date.slice(0, 4));
  const years = endYear - startYear;
  if (years <= 0) return null;
  const rate = (end.value / start.value) ** (1 / years) - 1;
  const tenths = Math.round(rate * 1000) / 10;
  const usedRate = tenths / 100;
  const label = tenths === 3 ? "3% a year" : `${tenths.toFixed(1)}% a year`;
  const about = `about the U.S. long-run average (${startYear} to ${endYear}, computed from BLS CPI)`;
  const unrounded = `${(rate * 100).toFixed(2)}% a year`;
  const blsId = series.series_id === "CPIAUCNS" ? `, which mirrors BLS series CUUR0000SA0` : "";
  const note = `Reference path, not data. The compound annual rate from the published December ${startYear} CPI-U (${plainNumber(start.value)}) to the published December ${endYear} CPI-U (${plainNumber(end.value)}) is ${unrounded}. That rounds to ${label}. The line compounds ${label} from this chart's base month. Not a forecast and not a published price. Source: ${series.source_org}, ${series.series_id}${blsId}.`;
  return {
    startYear,
    endYear,
    startDate: start.date,
    endDate: end.date,
    start: start.value,
    end: end.value,
    rate,
    usedRate,
    label,
    about,
    note,
    sourceOrg: series.source_org,
    sourceUrl: series.source_url,
    seriesId: series.series_id,
    updated: series.last_updated,
  };
}

/** Percent change and the $100 basket over the exact month span, at 2% and at the long-run rate. */
export function benchmarkWindow(startDate: string, endDate: string, start: number, end: number, annualRate: number): BenchmarkWindow {
  const years = (monthIndex(endDate) - monthIndex(startDate)) / 12;
  const fedGrowth = (1 + FED_ANNUAL_RATE) ** years;
  const longGrowth = (1 + annualRate) ** years;
  const actualAnnual = years > 0 && start > 0 ? ((end / start) ** (1 / years) - 1) * 100 : 0;
  return {
    years,
    actual: (end / start - 1) * 100,
    actualAnnual,
    fedPercent: (fedGrowth - 1) * 100,
    longPercent: (longGrowth - 1) * 100,
    nowDollars: (100 * end) / start,
    fedDollars: 100 * fedGrowth,
    longDollars: 100 * longGrowth,
  };
}
