/**
 * Chart of the Century fan. Percent change from a published window start.
 * Null months stay gaps. Color follows the active window vs headline CPI.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FanCatalog, FanWindow, Observation } from "../schema/index.ts";
import { FAN_SPECS, HEADLINE_ID, SMARTPHONES_ID, WINDOW_START, formatMonth, monthIndex } from "../schema/index.ts";

export { FAN_SPECS, FAN_WINDOWS, HEADLINE_ID, SMARTPHONES_ID, WINDOW_START } from "../schema/index.ts";
export type { FanCatalog, FanSpec, FanWindow } from "../schema/index.ts";

export const FAN_LABEL_GAP = 16;
export const FAN_MOBILE_GAP = 14;
export const FAN_LABEL_CHAR = 0.72;

export interface PercentPoint {
  date: string;
  value: number | null;
  note?: string;
}

export interface FanLine {
  id: string;
  title: string;
  shortLabel: string;
  seriesId: string;
  role: "baseline" | "item";
  group: "faster" | "slower" | "cpi";
  endPercent: number;
  startDate: string;
  endDate: string;
  start: number;
  end: number;
  points: PercentPoint[];
}

export interface PlacedLabel {
  id: string;
  text: string;
  y: number;
  trueY: number;
  leader: boolean;
}

export interface FanChartResult {
  svg: string;
  lines: FanLine[];
  labels: PlacedLabel[];
  payload: FanPayload;
}

export interface FanPayload {
  window: FanWindow;
  start: string;
  scale: "linear" | "log-index";
  yMin: number;
  yMax: number;
  months: string[];
  xs: number[];
  series: {
    id: string;
    title: string;
    group: FanLine["group"];
    startDate: string;
    endPercent: number;
    percents: (number | null)[];
  }[];
  units: string;
  since: string;
  plot: { left: number; right: number; top: number; bottom: number; width: number; height: number };
}

const FONT = "system-ui, sans-serif";
const MUTED = "var(--muted)";
const GRID = "var(--grid)";
const FASTER = "var(--scarcity)";
const SLOWER = "var(--abundance)";
const CPI = "var(--cpi-line)";
const FASTER_DASH = "";
const SLOWER_DASH = "5 3.5";
const CPI_DASH = "7 5";
const LAPSE_MONTH = "2025-10-01";

export function percentChange(start: number, end: number): number {
  return (end / start - 1) * 100;
}

export function formatSignedPercent(value: number): string {
  const mag = (Math.round(Math.abs(value) * 10) / 10).toFixed(1);
  return `${value < 0 ? "−" : "+"}${mag}%`;
}

export function windowStart(window: FanWindow): string {
  if (window === "max") return "";
  return WINDOW_START[window];
}

export function seriesVisibleInWindow(id: string, window: FanWindow): boolean {
  return id !== SMARTPHONES_ID || window !== "2000";
}

export function firstPublished(observations: readonly Observation[]): { date: string; value: number } | null {
  for (const row of observations) {
    if (row.value !== null) return { date: row.date, value: row.value };
  }
  return null;
}

export function shortYearLabel(date: string): string {
  return `’${date.slice(2, 4)}`;
}

export function shortMonthYear(date: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${date.slice(0, 4)}`;
}

export function percentToIndex(percent: number): number {
  return 100 * (1 + percent / 100);
}

export function publishedOn(observations: readonly Observation[], date: string): number | null {
  const row = observations.find((observation) => observation.date === date);
  if (!row || row.value === null) return null;
  return row.value;
}

export function latestPublished(observations: readonly Observation[]): { date: string; value: number } | null {
  for (let index = observations.length - 1; index >= 0; index -= 1) {
    const row = observations[index];
    if (row && row.value !== null) return { date: row.date, value: row.value };
  }
  return null;
}

export function percentPoints(observations: readonly Observation[], startDate: string): PercentPoint[] {
  const base = publishedOn(observations, startDate);
  if (base === null || base === 0) return [];
  return observations
    .filter((observation) => observation.date >= startDate)
    .map((observation) => ({
      date: observation.date,
      value: observation.value === null ? null : percentChange(base, observation.value),
      ...(observation.note ? { note: observation.note } : {}),
    }));
}

export function endPercent(observations: readonly Observation[], startDate: string): { percent: number; date: string } | null {
  const base = publishedOn(observations, startDate);
  const latest = latestPublished(observations.filter((observation) => observation.date >= startDate));
  if (base === null || base === 0 || !latest) return null;
  return { percent: percentChange(base, latest.value), date: latest.date };
}

/** Same CAGR as the Price Board: (end / start) ** (12 / months) - 1. Omit spans under 12 months. */
export function fanAnnualPercent(start: number, end: number, startDate: string, endDate: string): number | null {
  if (!(start > 0) || !(end > 0)) return null;
  const months = monthIndex(endDate) - monthIndex(startDate);
  if (!(months >= 12)) return null;
  return ((end / start) ** (12 / months) - 1) * 100;
}

export function formatFanAnnual(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  const mag = (Math.round(Math.abs(value) * 10) / 10).toFixed(1);
  return `${value < 0 ? "−" : "+"}${mag}%/yr`;
}

export function compareToCpi(itemPercent: number, cpiPercent: number): "faster" | "slower" {
  return itemPercent > cpiPercent ? "faster" : "slower";
}

export function pathSegments(points: readonly PercentPoint[]): { date: string; value: number }[][] {
  const runs: { date: string; value: number }[][] = [];
  let current: { date: string; value: number }[] = [];
  let previous: string | null = null;
  const flush = () => {
    if (current.length > 0) runs.push(current);
    current = [];
  };
  for (const point of points) {
    const gap = previous !== null && monthIndex(point.date) - monthIndex(previous) > 1;
    if (point.value === null || gap) flush();
    if (point.value !== null) current.push({ date: point.date, value: point.value });
    previous = point.date;
  }
  flush();
  return runs;
}

export function placeEndLabels(
  items: readonly { id: string; text: string; y: number }[],
  options: { minGap: number; top: number; bottom: number },
): PlacedLabel[] {
  const placed: PlacedLabel[] = items.map((item) => ({
    id: item.id,
    text: item.text,
    y: item.y,
    trueY: item.y,
    leader: false,
  }));
  if (placed.length === 0) return placed;
  placed.sort((left, right) => left.trueY - right.trueY || left.id.localeCompare(right.id));
  const minGap = options.minGap;
  for (let index = 1; index < placed.length; index += 1) {
    const prev = placed[index - 1];
    const current = placed[index];
    if (!prev || !current) continue;
    if (current.y - prev.y < minGap) current.y = prev.y + minGap;
  }
  const last = placed[placed.length - 1];
  if (last && last.y > options.bottom) {
    const shift = last.y - options.bottom;
    for (const item of placed) item.y -= shift;
  }
  for (let index = placed.length - 2; index >= 0; index -= 1) {
    const next = placed[index + 1];
    const current = placed[index];
    if (!next || !current) continue;
    if (next.y - current.y < minGap) current.y = next.y - minGap;
  }
  const first = placed[0];
  if (first && first.y < options.top) {
    const shift = options.top - first.y;
    for (const item of placed) item.y += shift;
  }
  for (let index = 1; index < placed.length; index += 1) {
    const prev = placed[index - 1];
    const current = placed[index];
    if (!prev || !current) continue;
    if (current.y - prev.y < minGap) current.y = prev.y + minGap;
  }
  for (const item of placed) {
    item.y = Math.min(options.bottom, Math.max(options.top, item.y));
    item.leader = Math.abs(item.y - item.trueY) >= 0.6;
  }
  return placed;
}

export function estimateLabelWidth(text: string, fontSize: number): number {
  return text.length * fontSize * FAN_LABEL_CHAR;
}

export function labelsClip(
  labels: readonly PlacedLabel[],
  options: { x: number; fontSize: number; width: number },
): boolean {
  return labels.some((label) => options.x + estimateLabelWidth(label.text, options.fontSize) > options.width - 1);
}

const MOBILE_NAMES: Record<string, string> = {
  "headline-cpi": "CPI",
  "hospital-services": "Hospital",
  "motor-vehicle-insurance": "Car ins.",
  "college-tuition": "College",
  "food-at-home": "Food",
  "movies-concerts": "Movies",
  "sporting-events": "Sports",
  televisions: "TVs",
  computers: "PCs",
  smartphones: "Phones",
};

const MAX_MOBILE_NAMES: Record<string, string> = {
  ...MOBILE_NAMES,
  "hospital-services": "Hosp.",
  "motor-vehicle-insurance": "Cars",
  "college-tuition": "College",
  shelter: "Shelter",
  "computer-software": "Soft.",
};

export function labelsOverlap(labels: readonly PlacedLabel[], minGap: number): boolean {
  const ordered = [...labels].sort((left, right) => left.y - right.y);
  for (let index = 1; index < ordered.length; index += 1) {
    const prev = ordered[index - 1];
    const current = ordered[index];
    if (!prev || !current) continue;
    if (current.y - prev.y < minGap - 0.05) return true;
  }
  return false;
}

export function mobileLabeledIds(lines: readonly FanLine[]): string[] {
  const cpi = lines.find((line) => line.role === "baseline");
  const items = lines.filter((line) => line.role === "item");
  const risers = [...items].sort((left, right) => right.endPercent - left.endPercent).slice(0, 3);
  const fallers = [...items].sort((left, right) => left.endPercent - right.endPercent).slice(0, 3);
  const ids = new Set<string>();
  if (cpi) ids.add(cpi.id);
  for (const line of [...risers, ...fallers]) ids.add(line.id);
  return [...ids];
}

export function fanLines(catalog: FanCatalog, window: FanWindow): FanLine[] {
  const byId = new Map(catalog.series.map((series) => [series.id, series]));
  const headline = byId.get(HEADLINE_ID);
  if (!headline) return [];
  const commonStart = window === "max" ? null : windowStart(window);
  const lines: FanLine[] = [];
  for (const spec of FAN_SPECS) {
    if (!seriesVisibleInWindow(spec.id, window)) continue;
    const series = byId.get(spec.id);
    if (!series || series.status !== "available") continue;
    const ownStart = firstPublished(series.observations);
    const startDate = commonStart ?? ownStart?.date;
    if (!startDate) continue;
    const startValue = publishedOn(series.observations, startDate);
    const end = endPercent(series.observations, startDate);
    const points = percentPoints(series.observations, startDate);
    const endValue = latestPublished(series.observations.filter((observation) => observation.date >= startDate));
    if (!end || points.length === 0 || startValue === null || !endValue) continue;
    const cpiEnd = endPercent(headline.observations, startDate);
    if (!cpiEnd) continue;
    const group = spec.role === "baseline" ? "cpi" : compareToCpi(end.percent, cpiEnd.percent);
    lines.push({
      id: spec.id,
      title: spec.title,
      shortLabel: spec.shortLabel,
      seriesId: spec.seriesId,
      role: spec.role,
      group,
      endPercent: end.percent,
      startDate,
      endDate: end.date,
      start: startValue,
      end: endValue.value,
      points,
    });
  }
  return lines;
}

export function groupedFan(lines: readonly FanLine[]): { faster: FanLine[]; slower: FanLine[]; cpi: FanLine | undefined } {
  const faster = lines.filter((line) => line.group === "faster").sort((left, right) => right.endPercent - left.endPercent);
  const slower = lines.filter((line) => line.group === "slower").sort((left, right) => left.endPercent - right.endPercent);
  const cpi = lines.find((line) => line.group === "cpi");
  return { faster, slower, cpi };
}

export function fanStroke(group: FanLine["group"]): { color: string; dash: string } {
  if (group === "faster") return { color: FASTER, dash: FASTER_DASH };
  if (group === "slower") return { color: SLOWER, dash: SLOWER_DASH };
  return { color: CPI, dash: CPI_DASH };
}

export const FAN_SIZES = [360, 720, 1100] as const;
export type FanSize = (typeof FAN_SIZES)[number];

export function endLabelText(line: FanLine, compact: boolean, window: FanWindow = "2000"): string {
  const names = compact && window === "max" ? MAX_MOBILE_NAMES : MOBILE_NAMES;
  const name = compact ? (names[line.id] ?? line.shortLabel) : line.shortLabel;
  const percent = formatSignedPercent(line.endPercent);
  const startTag = window === "max" && !compact ? ` ${shortYearLabel(line.startDate)}` : "";
  if (line.group === "cpi") return `${name} ${percent}${startTag}`;
  if (compact && window === "max") return `${name} ${percent}`;
  const mark = line.group === "faster" ? "▲" : "▼";
  return `${name} ${mark} ${percent}${startTag}`;
}

export function unitsCopy(window: FanWindow): string {
  if (window === "max") return "% change from each series' first published month";
  return window === "2000" ? "% change since Jan 2000" : "% change since Jan 2020";
}

export function sinceCopy(window: FanWindow): string {
  if (window === "max") return "from each series' first published month";
  return window === "2000" ? "since Jan 2000" : "since Jan 2020";
}

export function asOfCopy(latestMonth: string): string {
  return formatMonth(latestMonth);
}

const catalogPath = join(dirname(fileURLToPath(import.meta.url)), "../../data/fan/chart-of-the-century.json");

export function loadFanCatalog(): FanCatalog {
  return JSON.parse(readFileSync(catalogPath, "utf8")) as FanCatalog;
}

function fanFrame(size: FanSize, logScale: boolean, neededRight: number): { width: number; height: number; left: number; right: number; top: number; bottom: number } {
  if (size === 360) {
    const left = 40;
    const minPlot = logScale ? 180 : 120;
    const right = Math.min(Math.max(neededRight, 96), 360 - left - minPlot);
    return { width: 360, height: 280, left, right, top: 10, bottom: 36 };
  }
  if (size === 720) {
    const left = logScale ? 52 : 48;
    const minPlot = logScale ? 420 : 360;
    const right = Math.min(Math.max(neededRight, 120), 720 - left - minPlot);
    return { width: 720, height: 360, left, right, top: 12, bottom: 38 };
  }
  const left = logScale ? 56 : 54;
  const minPlot = logScale ? 640 : 560;
  const right = Math.min(Math.max(neededRight, 160), 1100 - left - minPlot);
  return { width: 1100, height: 520, left, right, top: 14, bottom: 40 };
}

export function fanChart(catalog: FanCatalog, window: FanWindow, size: FanSize): FanChartResult {
  const lines = fanLines(catalog, window);
  const compact = size === 360;
  const tight = size !== 1100;
  const logScale = window === "max";
  const labeled = new Set(compact ? mobileLabeledIds(lines) : lines.map((line) => line.id));
  const fontSize = compact ? 11 : size === 720 ? 12 : 13;
  const labelTexts = lines.filter((line) => labeled.has(line.id)).map((line) => endLabelText(line, tight, window));
  const neededRight = Math.ceil(Math.max(0, ...labelTexts.map((text) => estimateLabelWidth(text, fontSize))) + (compact ? 12 : 16));
  const frame = fanFrame(size, logScale, neededRight);
  const plotWidth = frame.width - frame.left - frame.right;
  const plotHeight = frame.height - frame.top - frame.bottom;
  const plotRight = frame.width - frame.right;
  const plotBottom = frame.height - frame.bottom;
  const values = lines.flatMap((line) => line.points.flatMap((point) => (point.value === null ? [] : [point.value])));
  const indexes = values.map(percentToIndex).filter((index) => index > 0);
  const y = logScale ? logIndexDomain(indexes) : domain(values);
  const dates = lines.flatMap((line) => line.points.map((point) => point.date)).sort();
  const minDate = dates[0] ?? (window === "max" ? "1913-01-01" : windowStart(window));
  const maxDate = dates.at(-1) ?? minDate;
  const xMin = dayNumber(minDate);
  const xMax = dayNumber(maxDate);
  const xOf = (date: string) => (xMax === xMin ? frame.left + plotWidth / 2 : frame.left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
  const yOf = (percent: number) => {
    if (!logScale) return frame.top + ((y.max - percent) / (y.max - y.min)) * plotHeight;
    const index = percentToIndex(percent);
    if (!(index > 0)) return plotBottom;
    return frame.top + ((Math.log10(y.max) - Math.log10(index)) / (Math.log10(y.max) - Math.log10(y.min))) * plotHeight;
  };
  const ticks = logScale ? logIndexTicks(y.min, y.max) : percentTicks(y.min, y.max);
  const grid = ticks
    .map((tick) => {
      const percent = logScale ? (tick / 100 - 1) * 100 : tick;
      const yPos = yOf(percent);
      const label = logScale ? formatLogTick(tick) : `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`;
      return `<line x1="${frame.left}" y1="${yPos.toFixed(1)}" x2="${plotRight}" y2="${yPos.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${frame.left - 6}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="${fontSize}" font-family="${FONT}" font-variant="tabular-nums">${escapeXml(label)}</text>`;
    })
    .join("");
  const axis = yearAxis(minDate, maxDate, xOf, frame, fontSize);
  const clipId = `fan-clip-${window}-${size}`;
  const drawings = [...lines]
    .sort((left, right) => Number(left.role === "item") - Number(right.role === "item"))
    .map((line) => {
      const stroke = fanStroke(line.group);
      const width = line.role === "baseline" ? (compact ? 2 : 2.4) : compact ? 1.6 : 1.85;
      const dashAttr = stroke.dash ? ` stroke-dasharray="${stroke.dash}"` : "";
      const segments = pathSegments(line.points)
        .map((segment) => {
          if (segment.length === 1) {
            const point = segment[0];
            if (!point) return "";
            const radius = compact ? 1.8 : 2.2;
            return `<circle class="fan-dot" data-series="${escapeXml(line.id)}" cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="${radius}" fill="${stroke.color}"/>`;
          }
          const commands = segment
            .map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`)
            .join(" ");
          return `<path class="fan-line" data-series="${escapeXml(line.id)}" d="${commands}" fill="none" stroke="${stroke.color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dashAttr}/>`;
        })
        .join("");
      return segments;
    })
    .join("");
  const labelItems = lines
    .filter((line) => labeled.has(line.id))
    .map((line) => {
      const last = [...line.points].reverse().find((point) => point.value !== null);
      return {
        id: line.id,
        text: endLabelText(line, tight, window),
        y: last && last.value !== null ? yOf(last.value) : plotBottom,
      };
    });
  const labels = placeEndLabels(labelItems, {
    minGap: compact ? FAN_MOBILE_GAP : size === 720 ? 15 : FAN_LABEL_GAP,
    top: frame.top + 8,
    bottom: plotBottom - 2,
  });
  const labelMarkup = labels
    .map((label) => {
      const line = lines.find((item) => item.id === label.id);
      if (!line) return "";
      const stroke = fanStroke(line.group);
      const leader = label.leader
        ? `<path class="fan-leader" data-series="${escapeXml(line.id)}" d="M${plotRight.toFixed(1)},${label.trueY.toFixed(1)} L${(plotRight + 8).toFixed(1)},${label.y.toFixed(1)}" fill="none" stroke="${stroke.color}" stroke-width="1"/>`
        : "";
      return `${leader}<text class="fan-label" data-series="${escapeXml(line.id)}" x="${(plotRight + 10).toFixed(1)}" y="${(label.y + 4).toFixed(1)}" text-anchor="start" fill="${stroke.color}" font-size="${fontSize}" font-weight="650" font-family="${FONT}" font-variant="tabular-nums">${escapeXml(label.text)}</text>`;
    })
    .join("");
  const months = uniqueDates(lines);
  const payload: FanPayload = {
    window,
    start: window === "max" ? minDate : windowStart(window),
    scale: logScale ? "log-index" : "linear",
    yMin: y.min,
    yMax: y.max,
    months,
    xs: months.map((date) => round1(xOf(date))),
    series: lines.map((line) => ({
      id: line.id,
      title: line.title,
      group: line.group,
      startDate: line.startDate,
      endPercent: round1(line.endPercent * 10) / 10,
      percents: (() => {
        const byDate = new Map(line.points.map((point) => [point.date, point.value]));
        return months.map((date) => {
          const value = byDate.get(date);
          return value === null || value === undefined ? null : round1(value * 10) / 10;
        });
      })(),
    })),
    plot: { left: frame.left, right: plotRight, top: frame.top, bottom: plotBottom, width: frame.width, height: frame.height },
    units: unitsCopy(window),
    since: sinceCopy(window),
  };
  const title = window === "max"
    ? "Price change from each series' first published month"
    : window === "2000"
      ? "Price change since January 2000"
      : "Price change since January 2020";
  const description = window === "max"
    ? `${unitsCopy(window)}. Log scale. Each line is 0% in its first published month. A month with no published value is a gap. Oct 2025 not published by BLS.`
    : `${unitsCopy(window)}. A month with no published value is a gap. Oct 2025 not published by BLS.`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="fan-svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img" aria-label="${escapeXml(`${title}. ${description}`)}" data-plot-top="${frame.top}" data-plot-bottom="${plotBottom}" overflow="hidden"><title>${escapeXml(title)}</title><desc>${escapeXml(description)}</desc><defs><clipPath id="${clipId}"><rect x="${frame.left}" y="${frame.top}" width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${plotBottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="${GRID}"/>${grid}<g clip-path="url(#${clipId})">${drawings}</g>${labelMarkup}${axis}<rect class="fan-plot" x="${frame.left}" y="${frame.top}" width="${plotWidth}" height="${plotHeight}" fill="none" pointer-events="all"/></svg>`;
  return { svg, lines, labels, payload };
}

export function lapseNote(observations: readonly Observation[]): boolean {
  return observations.some((observation) => observation.date === LAPSE_MONTH && observation.value === null);
}

function uniqueDates(lines: readonly FanLine[]): string[] {
  const dates = new Set<string>();
  for (const line of lines) {
    for (const point of line.points) dates.add(point.date);
  }
  return [...dates].sort();
}

function domain(values: number[]): { min: number; max: number } {
  if (values.length === 0) return { min: -10, max: 10 };
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const pad = Math.abs(min) * 0.08 || 1;
    return { min: min - pad, max: max + pad };
  }
  if (min > 0) min = 0;
  if (max < 0) max = 0;
  const pad = (max - min) * 0.08;
  return { min: min - pad, max: max + pad };
}

function logIndexDomain(indexes: number[]): { min: number; max: number } {
  if (indexes.length === 0) return { min: 1, max: 100 };
  const min = Math.min(...indexes);
  const max = Math.max(...indexes);
  const pad = 10 ** ((Math.log10(max) - Math.log10(Math.max(min, 0.1))) * 0.08);
  return { min: Math.max(min / pad, 0.1), max: max * pad };
}

function logIndexTicks(minIndex: number, maxIndex: number): number[] {
  const candidates = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000];
  const ticks = candidates.filter((tick) => tick >= minIndex * 0.98 && tick <= maxIndex * 1.02);
  return ticks.length >= 2 ? ticks : [minIndex, 100, maxIndex].filter((tick, index, all) => all.indexOf(tick) === index);
}

function formatLogTick(index: number): string {
  if (index >= 100) {
    const times = index / 100;
    if (Number.isInteger(times)) return `×${times}`;
    return `×${times.toFixed(1)}`;
  }
  const percent = (index / 100 - 1) * 100;
  return `${percent < 0 ? "−" : ""}${Math.abs(Math.round(percent))}%`;
}

function percentTicks(min: number, max: number): number[] {
  const span = max - min;
  const step = niceStep(span / 4);
  const start = Math.ceil((min - step * 1e-6) / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 1e-6; value += step) {
    ticks.push(Math.round(value / step) * step);
  }
  if (!ticks.includes(0) && min < 0 && max > 0) ticks.push(0);
  return [...new Set(ticks)].sort((left, right) => left - right);
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

function yearAxis(
  minDate: string,
  maxDate: string,
  xOf: (date: string) => number,
  frame: { width: number; height: number; left: number; right: number; bottom: number },
  fontSize: number,
): string {
  const startYear = Number(minDate.slice(0, 4));
  const endYear = Number(maxDate.slice(0, 4));
  const axisY = frame.height - frame.bottom;
  const plotRight = frame.width - frame.right;
  const span = endYear - startYear;
  const step = span > 80 ? 10 : span > 20 ? 5 : 2;
  const candidates: { date: string; label: string }[] = [];
  for (let year = startYear; year <= endYear; year += 1) {
    const january = `${year}-01-01`;
    const date = january < minDate ? minDate : january > maxDate ? maxDate : january;
    if (year === startYear || year === endYear || year % step === 0) {
      candidates.push({ date, label: String(year) });
    }
  }
  const last = candidates[candidates.length - 1];
  if (last && last.label !== String(endYear)) candidates.push({ date: maxDate, label: String(endYear) });
  const pitch = 4.2 * fontSize;
  const placed: { x: number; label: string; anchor: "start" | "middle" | "end" }[] = [];
  for (const tick of candidates) {
    const x = xOf(tick.date);
    const anchor: "start" | "middle" | "end" = x < frame.left + 12 ? "start" : x > plotRight - 12 ? "end" : "middle";
    const width = tick.label.length * fontSize * 0.62;
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
    const right = left + width;
    if (left < frame.left - 4 || right > frame.width - 2) continue;
    const prev = placed[placed.length - 1];
    if (prev) {
      const prevWidth = prev.label.length * fontSize * 0.62;
      const prevLeft = prev.anchor === "start" ? prev.x : prev.anchor === "end" ? prev.x - prevWidth : prev.x - prevWidth / 2;
      if (left < prevLeft + prevWidth + 8) continue;
    }
    if (x - frame.left < pitch && tick.label !== String(startYear) && tick.label !== String(endYear)) continue;
    placed.push({ x, label: tick.label, anchor });
  }
  return placed
    .map((tick) => `<line class="x-tick" x1="${tick.x.toFixed(1)}" y1="${axisY.toFixed(1)}" x2="${tick.x.toFixed(1)}" y2="${(axisY + 4).toFixed(1)}" stroke="${GRID}"/><text class="x-label" x="${tick.x.toFixed(1)}" y="${(axisY + fontSize + 6).toFixed(1)}" text-anchor="${tick.anchor}" fill="${MUTED}" font-size="${fontSize}" font-family="${FONT}" font-variant="tabular-nums">${escapeXml(tick.label)}</text>`)
    .join("");
}

function dayNumber(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
