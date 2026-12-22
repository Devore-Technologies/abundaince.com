/** Numbers computed from series files for headlines and comparison charts. */

import { publishedBase } from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { isIsoDate } from "../schema/index.ts";

export const HERO_LLM_ID = "llm-token-mmlu-gpt3-blend";
export const HERO_AI_ID = "llm-price-mmlu-gpt-4-0314";
export const EPOCH_LLM_ID = "llm-price-mmlu-gpt-3";
export const COMMON_BASE = "2020-01-01";
const STALE_MS = 180 * 24 * 60 * 60 * 1000;

export interface HeroComparison {
  llmStartDate: string;
  llmEndDate: string;
  llmStart: number;
  llmEnd: number;
  llmPercent: number;
  cpiStartDate: string;
  cpiEndDate: string;
  cpiStart: number;
  cpiEnd: number;
  cpiPercent: number;
}

export interface SinceBase {
  id: string;
  label: string;
  percent: number;
  startDate: string;
  endDate: string;
  start: number;
  end: number;
}

export function percentChange(start: number, end: number): number {
  return (end / start - 1) * 100;
}

/** Absolute percent, rounded to one decimal for display. The raw ratio stays in the caption. */
export function formatMagnitude(value: number): string {
  return `${(Math.round(Math.abs(value) * 10) / 10).toFixed(1)}%`;
}

export function heroComparison(llm: Series, cpi: Series): HeroComparison | null {
  const points = llm.observations.filter((observation) => observation.value !== null);
  const start = points[0];
  if (!start || start.value === null) return null;
  const cpiStart = publishedBase(cpi, `${start.date.slice(0, 7)}-01`);
  if (!cpiStart) return null;
  let end: (typeof points)[number] | undefined;
  let cpiEnd: { date: string; value: number } | null = null;
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const point = points[index];
    if (!point || point.value === null || point.date.slice(0, 7) <= start.date.slice(0, 7)) break;
    const month = publishedBase(cpi, `${point.date.slice(0, 7)}-01`);
    if (month && month.date !== cpiStart.date) {
      end = point;
      cpiEnd = month;
      break;
    }
  }
  if (!end || end.value === null || !cpiEnd) return null;
  return {
    llmStartDate: start.date,
    llmEndDate: end.date,
    llmStart: start.value,
    llmEnd: end.value,
    llmPercent: percentChange(start.value, end.value),
    cpiStartDate: cpiStart.date,
    cpiEndDate: cpiEnd.date,
    cpiStart: cpiStart.value,
    cpiEnd: cpiEnd.value,
    cpiPercent: percentChange(cpiStart.value, cpiEnd.value),
  };
}

export function changeSince(series: Series, from = COMMON_BASE): SinceBase | null {
  const base = publishedBase(series, from);
  if (!base) return null;
  const end = [...series.observations].reverse().find((observation) => observation.value !== null && observation.date > base.date);
  if (!end || end.value === null) return null;
  return {
    id: series.id,
    label: series.title,
    percent: percentChange(base.value, end.value),
    startDate: base.date,
    endDate: end.date,
    start: base.value,
    end: end.value,
  };
}

export function isStale(series: Series, reference: Series | undefined): boolean {
  if (series.source_org !== "Epoch AI" || !reference || !isIsoDate(series.last_updated)) return false;
  const latest = [...reference.observations].reverse().find((observation) => observation.value !== null);
  if (!latest) return false;
  const updated = Date.parse(`${series.last_updated}T00:00:00Z`);
  const asOf = Date.parse(`${latest.date}T00:00:00Z`);
  return asOf - updated > STALE_MS;
}

export function positiveDomain(seriesList: readonly Series[]): { min: number; max: number } | undefined {
  const values = seriesList.flatMap((series) => series.observations.flatMap((observation) => (observation.value !== null && observation.value > 0 ? [observation.value] : [])));
  if (values.length === 0) return undefined;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return { min: min / 2, max: max * 2 };
  const logMin = Math.log10(min);
  const logMax = Math.log10(max);
  const pad = (logMax - logMin) * 0.08;
  return { min: 10 ** (logMin - pad), max: 10 ** (logMax + pad) };
}
