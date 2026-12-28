/** Timeframe presets and yearly bars for the Price Board. */

import { firstPublished, lastPublished, matchingCpi, nearestPublished, publishedBase, type OfficialAnnual } from "../chart/index.ts";
import { headlineCpiAnnuals } from "./cpi-annual.ts";
import type { Series } from "../schema/index.ts";
import { addMonths, monthIndex } from "../schema/index.ts";
import { formatMagnitude, percentChange, type SinceBase } from "./stats.ts";

export const BOARD_RANGES = ["1y", "chatgpt", "2020", "2008", "2000", "1980", "max"] as const;
export type BoardRangeId = (typeof BOARD_RANGES)[number];
export type BoardViewId = "total" | "yearly";

export const BOARD_SORTS = ["increase", "drop", "move", "az"] as const;
export type BoardSortId = (typeof BOARD_SORTS)[number];

/** Display order for the site-wide Since … dropdown, newest to oldest. */
export const BOARD_RANGE_MENU: readonly BoardRangeId[] = ["1y", "chatgpt", "2020", "2008", "2000", "1980", "max"];

export const CHATGPT_START = "2022-11-01";
export const SINCE_2020 = "2020-01-01";
export const SINCE_2008 = "2008-01-01";
export const SINCE_2000 = "2000-01-01";
export const SINCE_1980 = "1980-01-01";
export const DEFAULT_RANGE: BoardRangeId = "2020";
export const DEFAULT_VIEW: BoardViewId = "total";
export const DEFAULT_SORT: BoardSortId = "increase";
/** Skip annualizing a span shorter than about 9 months. */
export const CAGR_MIN_YEARS = 0.75;
export const FED_TARGET_PACE = "Fed target 2%";

export interface BoardSortable {
  name: string;
  percent: number | null;
  /** Compound annual rate. Used for increase/drop/move when present. */
  annual?: number | null;
}

export const SHORT_BOARD_EVENTS = [
  { date: "2020-03-01", label: "COVID '20" },
  { date: "2022-02-01", label: "Ukraine '22" },
  { date: "2022-11-01", label: "ChatGPT '22" },
  { date: "2025-04-01", label: "Tariffs '25" },
] as const;

export const MAX_BOARD_EVENTS = [
  { date: "1973-10-01", label: "Oil '73" },
  { date: "2008-09-01", label: "Crash '08" },
  { date: "2020-03-01", label: "COVID '20" },
] as const;

/** This-century window: spaced pins, no Ukraine/ChatGPT collision. */
export const CENTURY_BOARD_EVENTS = [
  { date: "2008-09-01", label: "Crash '08" },
  { date: "2020-03-01", label: "COVID '20" },
  { date: "2022-11-01", label: "ChatGPT '22" },
] as const;

/** Since 1980: Oil '73 sits before the window, so it stays off the chart. */
export const LONG_BOARD_EVENTS = [
  { date: "2008-09-01", label: "Crash '08" },
  { date: "2020-03-01", label: "COVID '20" },
  { date: "2022-11-01", label: "ChatGPT '22" },
] as const;

export const BOARD_EVENTS = SHORT_BOARD_EVENTS;

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parseRange(value: string | null | undefined): BoardRangeId {
  return (BOARD_RANGES as readonly string[]).includes(value ?? "") ? value as BoardRangeId : DEFAULT_RANGE;
}

export function parseView(value: string | null | undefined): BoardViewId {
  return value === "yearly" ? "yearly" : DEFAULT_VIEW;
}

export function parseSort(value: string | null | undefined): BoardSortId {
  if (value === "drop" || value === "move" || value === "az") return value;
  return DEFAULT_SORT;
}

export function sortablePercent(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Rank by annualized %/yr when that rate exists, else by total %. */
export function sortKey(item: BoardSortable): number | null {
  return sortablePercent(item.annual) ?? sortablePercent(item.percent);
}

export function compareBoardSort(left: BoardSortable, right: BoardSortable, sort: BoardSortId): number {
  if (sort === "az") {
    const names = left.name.localeCompare(right.name, "en");
    if (names !== 0) return names;
  }
  const leftPercent = sortKey(left);
  const rightPercent = sortKey(right);
  const leftOk = leftPercent !== null;
  const rightOk = rightPercent !== null;
  if (leftOk !== rightOk) return leftOk ? -1 : 1;
  if (leftOk && rightOk && sort !== "az") {
    const delta = sort === "increase"
      ? rightPercent - leftPercent
      : sort === "drop"
        ? leftPercent - rightPercent
        : Math.abs(rightPercent) - Math.abs(leftPercent);
    if (delta !== 0) return delta;
  }
  return left.name.localeCompare(right.name, "en");
}

export function sortBoardItems<T extends BoardSortable>(items: readonly T[], sort: BoardSortId): T[] {
  return [...items].sort((left, right) => compareBoardSort(left, right, sort));
}

export function rangeFromDate(range: BoardRangeId, latest: string): string | undefined {
  if (range === "1y") {
    const month = `${latest.slice(0, 7)}-01`;
    return addMonths(month, -12);
  }
  if (range === "chatgpt") return CHATGPT_START;
  if (range === "2020") return SINCE_2020;
  if (range === "2008") return SINCE_2008;
  if (range === "2000") return SINCE_2000;
  if (range === "1980") return SINCE_1980;
  return undefined;
}

/** 1y uses this series' last published month, not a later board-wide as-of date. */
export function rangeFromSeries(range: BoardRangeId, series: Series, boardLatest: string): string | undefined {
  if (range === "1y") {
    const last = lastPublished(series);
    return last ? rangeFromDate("1y", last.date) : rangeFromDate("1y", boardLatest);
  }
  return rangeFromDate(range, boardLatest);
}

export function rangeHeader(range: BoardRangeId): string {
  if (range === "1y") return "LAST 12 MONTHS";
  if (range === "chatgpt") return "SINCE NOV 2022";
  if (range === "2020") return "SINCE JAN 2020";
  if (range === "2008") return "SINCE JAN 2008";
  if (range === "2000") return "SINCE JAN 2000";
  if (range === "1980") return "SINCE JAN 1980";
  return "SINCE FIRST READING";
}

/** Visible label for the site-wide Since … dropdown. */
export function rangeMenuLabel(range: BoardRangeId, latest = "", _maxStart = ""): string {
  if (range === "2020") return "Since 2020 · COVID";
  if (range === "1y") {
    const from = latest ? rangeFromDate("1y", latest) : undefined;
    const year = from?.slice(0, 4);
    return year ? `Since ${year} · Past year` : "Past year";
  }
  if (range === "chatgpt") return "Since 2022 · ChatGPT";
  if (range === "2008") return "Since 2008 · Great Recession";
  if (range === "2000") return "Since 2000 · This century";
  if (range === "1980") return "Since 1980";
  return "All history · Max";
}

export function rangeSinceLabel(range: BoardRangeId): string {
  if (range === "1y") return "over past year";
  if (range === "chatgpt") return "since Nov 2022";
  if (range === "2020") return "since Jan 2020";
  if (range === "2008") return "since Jan 2008";
  if (range === "2000") return "since Jan 2000";
  if (range === "1980") return "since Jan 1980";
  return "since first reading";
}

export function kpiSinceLabel(date: string): string {
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  return `since ${month} '${date.slice(2, 4)}`;
}

export function shortMonthYear(date: string): string {
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${date.slice(0, 4)}`;
}

export function shortPeriod(date: string, frequency: string): string {
  if (frequency === "annual") return date.slice(0, 4);
  if (frequency === "quarterly") {
    const month = Number(date.slice(5, 7));
    const quarter = Number.isFinite(month) ? Math.floor((month - 1) / 3) + 1 : 1;
    return `${date.slice(0, 4)} Q${quarter}`;
  }
  return shortMonthYear(date);
}

export function dataStartsNote(rangeStart: string | undefined, firstDate: string): string {
  if (!rangeStart) return "";
  if (firstDate.slice(0, 7) <= rangeStart.slice(0, 7)) return "";
  return `Data starts ${shortMonthYear(firstDate)}`;
}

export function boardAsOf(seriesList: readonly Series[]): string {
  const dates = seriesList.flatMap((series) => {
    const last = [...series.observations].reverse().find((observation) => observation.value !== null);
    return last ? [last.date] : [];
  }).sort();
  return dates.at(-1) ?? "";
}

export function changeFromRange(series: Series, from: string | undefined): SinceBase | null {
  const base = from ? firstPublished(series, from) : firstPublished(series);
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

/** Percent change for a board timeframe. Past year is latestMonth − 12 on this series. */
export function changeFromBoardRange(series: Series, range: BoardRangeId, boardLatest: string): SinceBase | null {
  if (range === "1y") {
    const last = lastPublished(series);
    if (!last) return null;
    const target = rangeFromDate("1y", last.date);
    if (!target) return null;
    const base = nearestPublished(series, target, { before: last.date });
    if (!base) return null;
    return {
      id: series.id,
      label: series.title,
      percent: percentChange(base.value, last.value),
      startDate: base.date,
      endDate: last.date,
      start: base.value,
      end: last.value,
    };
  }
  return changeFromRange(series, rangeFromDate(range, boardLatest));
}

export interface YearBar {
  year: number;
  label: string;
  shortLabel: string;
  partial: boolean;
  percent: number;
}

export function yearOverYearBars(
  observations: readonly { date: string; value: number | null }[],
  from: string | undefined,
  latest: string,
  frequency?: string,
): YearBar[] {
  const published = observations.filter((observation): observation is { date: string; value: number } => observation.value !== null);
  if (published.length < 2) return [];
  const currentYear = Number(latest.slice(0, 4));
  const currentMonth = Number(latest.slice(5, 7));
  const startYear = from ? Number(from.slice(0, 4)) : Number(published[0].date.slice(0, 4));
  const annual = frequency === "annual";
  const bars: YearBar[] = [];
  for (let year = startYear; year <= currentYear; year += 1) {
    const prev = lastInYear(published, year - 1);
    const curr = lastInYear(published, year);
    if (!prev || !curr || curr.date <= prev.date || prev.value === 0) continue;
    const completeDec = prev.date.startsWith(`${year - 1}-12`) && curr.date.startsWith(`${year}-12`);
    const partial = annual ? false : (!completeDec || (year === currentYear && currentMonth < 12));
    bars.push({
      year,
      label: partial ? `${year} YTD (partial)` : String(year),
      shortLabel: partial ? `${year}*` : String(year),
      partial,
      percent: percentChange(prev.value, curr.value),
    });
  }
  return bars;
}

function lastInYear(published: readonly { date: string; value: number }[], year: number): { date: string; value: number } | undefined {
  const prefix = `${year}-`;
  return published.filter((observation) => observation.date.startsWith(prefix)).at(-1);
}

export function formatSignedPercent(value: number): string {
  const sign = value < 0 ? "−" : "+";
  return `${sign}${formatMagnitude(value)}`;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * On Past year, the window % is already a year. Show that figure as /yr
 * so the left subtitle cannot disagree with the right headline.
 */
export function headlineAnnual(
  range: BoardRangeId,
  windowPercent: number | null | undefined,
  annual: number | null | undefined,
  years: number | null | undefined,
): number | null {
  if (range === "1y") {
    if (windowPercent == null || !Number.isFinite(windowPercent)) return null;
    if (years != null && Number.isFinite(years) && Math.abs(years - 1) <= 1.5 / 12) return windowPercent;
  }
  return annual != null && Number.isFinite(annual) ? annual : null;
}

/** Exact elapsed years between two ISO dates, using published month indexes. */
export function spanYears(startDate: string, endDate: string): number {
  return (monthIndex(endDate) - monthIndex(startDate)) / 12;
}

/** A percent change applies to a price or an index, never to a rate. */
export function isRateSeries(series: { units: string; title?: string }): boolean {
  return /^percent$/i.test(series.units.trim()) || /\brate\b/i.test(series.title ?? "");
}

/**
 * Compound annual growth rate from two published points.
 * Returns null when values are not positive or the span is shorter than ~9 months.
 */
export function annualizedPercent(start: number, end: number, startDate: string, endDate: string): number | null {
  if (!(start > 0) || !(end > 0)) return null;
  const years = spanYears(startDate, endDate);
  return annualizedFromPercent(((end / start) - 1) * 100, years);
}

/**
 * Compound annual rate from a total percent change over exact elapsed years.
 * Returns null when the span is shorter than ~9 months or the ending level is not positive.
 */
export function annualizedFromPercent(percent: number, years: number): number | null {
  if (!Number.isFinite(percent) || !(years >= CAGR_MIN_YEARS)) return null;
  const end = 1 + percent / 100;
  if (!(end > 0)) return null;
  return (end ** (1 / years) - 1) * 100;
}

export function formatAnnualRate(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "n/a";
  return `${formatSignedPercent(value)}/yr`;
}

export function fedTargetPace(annual: number | null | undefined): string {
  return `${formatAnnualRate(annual)} · ${FED_TARGET_PACE}`;
}

export function eventsInWindow(
  from: string | undefined,
  to: string,
  catalog: readonly { date: string; label: string }[] = SHORT_BOARD_EVENTS,
): { date: string; label: string }[] {
  return catalog.filter((event) => (!from || event.date >= from) && event.date <= to).map((event) => ({
    date: event.date,
    label: event.label,
  }));
}

/** Short windows use recent markers. 2000 and 2008 use this-century pins. 1980 uses long-run pins inside the window. Max uses three multi-decade pins, unless the series starts in 2020 or later. */
export function eventsForBoard(
  range: BoardRangeId,
  from: string | undefined,
  to: string,
  seriesStart: string,
): { date: string; label: string }[] {
  const useMax = range === "max" && seriesStart.slice(0, 4) < "2020";
  const catalog = useMax
    ? MAX_BOARD_EVENTS
    : range === "1980" && seriesStart.slice(0, 4) < "2020"
      ? LONG_BOARD_EVENTS
      : range === "2000" || range === "2008"
        ? CENTURY_BOARD_EVENTS
        : SHORT_BOARD_EVENTS;
  const windowFrom = range === "max" ? seriesStart : from;
  return eventsInWindow(windowFrom, to, catalog);
}

export function publishedStartYear(date: string | undefined): number | null {
  if (!date || date.length < 4) return null;
  const year = Number(date.slice(0, 4));
  return Number.isFinite(year) ? year : null;
}

/** Uppercased by CSS on hero kickers: `Mar 2023–Feb 2025`. */
export function kickerMonthSpan(startDate: string, endDate: string): string {
  return `${shortMonthYear(startDate)}–${shortMonthYear(endDate)}`;
}

/** Row meta such as `since 1963` on Max, or when a series starts after the window. */
export function startYearNote(range: BoardRangeId, firstDate: string, windowStart?: string): string {
  const year = publishedStartYear(firstDate);
  if (year === null) return "";
  if (range === "max") return `since ${year}`;
  if (windowStart && firstDate.slice(0, 7) > windowStart.slice(0, 7)) return `since ${year}`;
  return "";
}

/** Latest published 12-month change. Null when either month is missing. */
export function yearOverYearPercent(series: Series, atDate: string): number | null {
  const month = `${atDate.slice(0, 7)}-01`;
  const end = publishedBase(series, month);
  const prior = publishedBase(series, addMonths(month, -12));
  if (!end || !prior || prior.value === 0) return null;
  return percentChange(prior.value, end.value);
}

export function maxStartCaption(year: number | null | undefined): string {
  return year ? `${year}+` : "";
}

export function cpiChangeAt(cpi: Series, fromDate: string, atDate: string): number | null {
  const base = publishedBase(cpi, `${fromDate.slice(0, 7)}-01`);
  const point = publishedBase(cpi, `${atDate.slice(0, 7)}-01`);
  if (!base || !point || base.value === 0) return null;
  return percentChange(base.value, point.value);
}

/** Item percent and CPI percent over the same published start and end period. */
export function alignedItemCpi(
  item: Series,
  cpi: Series,
  from: string | undefined,
  officialAnnuals: readonly OfficialAnnual[] = headlineCpiAnnuals(),
): { startDate: string; endDate: string; itemPercent: number; cpiPercent: number } | null {
  const change = changeFromRange(item, from);
  if (!change) return null;
  const cpiMatched = matchingCpi(cpi, item.frequency, officialAnnuals);
  const points = item.observations.filter((observation) => (
    observation.value !== null
    && observation.date >= change.startDate
    && observation.date <= change.endDate
  ));
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const at = points[index];
    if (!at || at.value === null) continue;
    const cpiPercent = cpiChangeAt(cpiMatched, change.startDate, at.date);
    if (cpiPercent === null) continue;
    const itemPercent = at.date === change.endDate ? change.percent : percentChange(change.start, at.value);
    return {
      startDate: change.startDate,
      endDate: at.date,
      itemPercent,
      cpiPercent,
    };
  }
  return null;
}
