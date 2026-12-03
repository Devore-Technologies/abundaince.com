/**
 * Pure chart rendering. Given series values, returns an SVG string.
 * Does not read files, call the network, or know about pages.
 */

import type { Series } from "../schema/index.ts";
import { addMonths, formatMonth, monthIndex } from "../schema/index.ts";

export interface ChartOptions {
  transform?: "level" | "yoy" | "mom" | "index100";
  /** Inclusive ISO date. Changes are calculated on the full series, then trimmed. */
  from?: string;
  title?: string;
}

interface Point {
  date: string;
  value: number | null;
}

const PALETTE = ["#9a3412", "#1d4e89", "#0f5f5c", "#8a5a12"];
const WIDTH = 800;
const HEIGHT = 430;
const LEFT = 58;
const RIGHT = 18;
const TOP = 58;
const BOTTOM = 36;

export function seriesToSvg(input: Series | readonly Series[], options: ChartOptions = {}): string {
  const seriesList = Array.isArray(input) ? [...input] : [input];
  const transform = options.transform ?? "level";
  const projected = project(seriesList, transform, options.from);
  const title = options.title ?? seriesList[0]?.title ?? "Series";
  const description = describe(projected, transform);
  const values = projected.flatMap((series) => series.points.flatMap((point) => (point.value === null ? [] : [point.value])));
  if (values.length === 0) {
    return svgShell(title, description, `<text x="40" y="120" fill="#5c564c" font-size="16" font-family="Georgia, Palatino, serif">No published values</text>`);
  }

  const dates = projected.flatMap((series) => series.points.map((point) => point.date));
  const xMin = Math.min(...dates.map(dayNumber));
  const xMax = Math.max(...dates.map(dayNumber));
  const y = domain(values);
  const plotWidth = WIDTH - LEFT - RIGHT;
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const xOf = (date: string) => (xMax === xMin ? LEFT + plotWidth / 2 : LEFT + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
  const yOf = (value: number) => TOP + ((y.max - value) / (y.max - y.min)) * plotHeight;

  const grid = ticks(y.min, y.max, 4)
    .map((tick) => {
      const yPosition = yOf(tick);
      return `<line x1="${LEFT}" y1="${yPosition.toFixed(1)}" x2="${WIDTH - RIGHT}" y2="${yPosition.toFixed(1)}" stroke="#e4dccf" stroke-width="1"/><text x="${LEFT - 8}" y="${(yPosition + 4).toFixed(1)}" text-anchor="end" fill="#5c564c" font-size="12" font-family="Georgia, Palatino, serif">${escapeXml(formatTick(tick))}</text>`;
    })
    .join("");

  const drawings = projected
    .map((series, index) => {
      const color = PALETTE[index % PALETTE.length];
      const maxGap = maxGapMonths(series.frequency);
      return contiguous(series.points, maxGap)
        .map((segment) => {
          const commands = segment
            .map((point, pointIndex) => `${pointIndex === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`)
            .join(" ");
          const dot =
            segment.length === 1
              ? `<circle cx="${xOf(segment[0].date).toFixed(1)}" cy="${yOf(segment[0].value).toFixed(1)}" r="2.6" fill="${color}"/>`
              : "";
          return `<path d="${commands}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"/>${dot}`;
        })
        .join("");
    })
    .join("");

  const axisDisclosure = y.min > 0
    ? `<text x="${LEFT}" y="${HEIGHT - 12}" fill="#5c564c" font-size="12" font-family="Georgia, Palatino, serif">Vertical axis does not start at zero.</text>`
    : "";
  const legend = projected
    .map((series, index) => {
      const x = LEFT + index * 180;
      const color = PALETTE[index % PALETTE.length];
      return `<line x1="${x}" y1="40" x2="${x + 18}" y2="40" stroke="${color}" stroke-width="2.5"/><text x="${x + 24}" y="44" fill="#1c1915" font-size="13" font-family="Georgia, Palatino, serif">${escapeXml(series.label)}</text>`;
    })
    .join("");

  const axisNote = y.min > 0 ? " Vertical axis does not start at zero." : "";
  return svgShell(
    title,
    `${description}${axisNote}`,
    `<text x="${LEFT}" y="22" fill="#1c1915" font-size="16" font-family="Georgia, Palatino, serif">${escapeXml(title)}</text>${legend}<line x1="${LEFT}" y1="${TOP}" x2="${LEFT}" y2="${HEIGHT - BOTTOM}" stroke="#cfc6b8"/><line x1="${LEFT}" y1="${HEIGHT - BOTTOM}" x2="${WIDTH - RIGHT}" y2="${HEIGHT - BOTTOM}" stroke="#cfc6b8"/>${grid}${drawings}${axisDisclosure}`,
  );
}

function project(seriesList: Series[], transform: ChartOptions["transform"], from: string | undefined): Projected[] {
  const mode = transform ?? "level";
  const aligned = alignSparseWithMonthly(seriesList);
  const anchorDates = new Set(
    aligned
      .filter((item) => item.collapsedFrom !== "")
      .flatMap((item) => item.series.observations.map((observation) => observation.date)),
  );
  let projected = aligned.map(({ series, collapsedFrom }) => {
    const points = mode === "yoy"
      ? yearOverYear(series)
      : mode === "mom"
        ? monthOverMonth(series.observations)
        : series.observations.map((observation) => ({ date: observation.date, value: observation.value }));
    const windowed = from ? points.filter((point) => point.date >= from) : points;
    return {
      label: series.title,
      frequency: series.frequency,
      collapsedFrom,
      points: anchorDates.size > 0 ? windowed.filter((point) => anchorDates.has(point.date)) : windowed,
    };
  });
  if (mode === "index100") projected = rebaseTogether(projected);
  return projected;
}

interface Projected {
  label: string;
  frequency: string;
  collapsedFrom: "" | "weekly" | "irregular";
  points: Point[];
}

function alignSparseWithMonthly(seriesList: Series[]): { series: Series; collapsedFrom: "" | "weekly" | "irregular" }[] {
  const hasMonthly = seriesList.some((series) => series.frequency === "monthly");
  return seriesList.map((series) => {
    if (!hasMonthly || (series.frequency !== "weekly" && series.frequency !== "irregular")) {
      return { series, collapsedFrom: "" };
    }
    return {
      collapsedFrom: series.frequency,
      series: { ...series, frequency: "monthly", observations: lastPublishedWeekByMonth(series.observations) },
    };
  });
}

function lastPublishedWeekByMonth(observations: Series["observations"]): Series["observations"] {
  const grouped = new Map<string, Series["observations"]>();
  for (const observation of observations) {
    const date = `${observation.date.slice(0, 7)}-01`;
    const rows = grouped.get(date) ?? [];
    rows.push(observation);
    grouped.set(date, rows);
  }
  return [...grouped.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([date, rows]) => {
      const published = rows.filter((row) => row.value !== null).sort((left, right) => (left.date < right.date ? -1 : 1));
      const chosen = published[published.length - 1];
      return { date, value: chosen ? chosen.value : null, provenance: "source" };
    });
}

function yearOverYear(series: Series): Point[] {
  if (series.frequency === "weekly") return changeOverDays(series.observations, -364);
  return changeOver(series.observations, -12);
}

function monthOverMonth(observations: Series["observations"]): Point[] {
  return changeOver(observations, -1);
}

function changeOverDays(observations: Series["observations"], days: number): Point[] {
  const values = new Map(observations.map((observation) => [observation.date, observation.value]));
  return observations.map((observation) => {
    const base = values.get(addDays(observation.date, days));
    if (base === undefined || base === null || base === 0 || observation.value === null) {
      return { date: observation.date, value: null };
    }
    return { date: observation.date, value: (observation.value / base - 1) * 100 };
  });
}

function addDays(date: string, days: number): string {
  const utc = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return new Date(utc + days * 86_400_000).toISOString().slice(0, 10);
}

function changeOver(observations: Series["observations"], months: number): Point[] {
  const values = new Map(observations.map((observation) => [observation.date, observation.value]));
  return observations.map((observation) => {
    const base = values.get(addMonths(observation.date, months));
    if (base === undefined || base === null || base === 0 || observation.value === null) {
      return { date: observation.date, value: null };
    }
    return { date: observation.date, value: (observation.value / base - 1) * 100 };
  });
}

function rebaseTogether(seriesList: Projected[]): Projected[] {
  const dates = [...new Set(seriesList.flatMap((series) => series.points.map((point) => point.date)))].sort();
  const maps = seriesList.map((series) => new Map(series.points.map((point) => [point.date, point.value])));
  const baseDate = dates.find((date) => maps.every((values) => {
    const value = values.get(date);
    return value !== undefined && value !== null && value !== 0;
  }));
  if (!baseDate) {
    return seriesList.map((series) => ({ ...series, points: series.points.map((point) => ({ date: point.date, value: null })) }));
  }
  return seriesList.map((series, index) => {
    const values = maps[index];
    const base = values.get(baseDate);
    return {
      ...series,
      points: dates.map((date) => {
        const value = values.get(date);
        if (date < baseDate || value === undefined || value === null || base === undefined || base === null || base === 0) {
          return { date, value: null };
        }
        return { date, value: (value / base) * 100 };
      }),
    };
  });
}

function contiguous(points: Point[], maxGap: number): { date: string; value: number }[][] {
  const ordered = [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const runs: { date: string; value: number }[][] = [];
  let current: { date: string; value: number }[] = [];
  let previous: string | null = null;
  const flush = () => {
    if (current.length > 0) runs.push(current);
    current = [];
  };
  for (const point of ordered) {
    const gap = previous !== null && monthIndex(point.date) - monthIndex(previous) > maxGap;
    if (point.value === null || gap) flush();
    if (point.value !== null) current.push({ date: point.date, value: point.value });
    previous = point.date;
  }
  flush();
  return runs;
}

function describe(projected: Projected[], transform: ChartOptions["transform"]): string {
  const sentences: string[] = [];
  if (projected.some((series) => series.collapsedFrom === "weekly")) {
    sentences.push("A weekly series drawn with a monthly series uses the last published weekly value in each month. Weeks are not averaged.");
  }
  if (projected.some((series) => series.collapsedFrom === "irregular")) {
    sentences.push("An irregular series drawn with a monthly series uses the last published value in each month. Values are not averaged.");
  }
  if (transform === "index100") sentences.push("Indexed to 100 at the first published value in the window.");
  if (transform === "yoy" && projected.some((series) => series.frequency === "weekly")) {
    sentences.push("52-week percent change from the published value 364 days earlier. A missing week is omitted, not estimated.");
  } else if (transform === "yoy") {
    sentences.push("12-month percent change from published values. A missing month is omitted, not estimated.");
  }
  if (transform === "mom") sentences.push("1-month percent change from adjacent published values. A missing month is omitted, not estimated.");
  for (const series of projected) {
    const latest = [...series.points].reverse().find((point) => point.value !== null);
    const blanks = series.points.filter((point) => point.value === null).map((point) => formatPointDate(point.date, series.frequency));
    const latestText = latest?.value !== undefined && latest.value !== null
      ? `latest plotted value ${formatPlotted(latest.value)} (${formatPointDate(latest.date, series.frequency)})`
      : "latest plotted value none";
    const blankText = blanks.length > 0 ? `Blank: ${blanks.join(", ")}` : "Blank: none";
    sentences.push(`${series.label}: ${latestText}. ${blankText}.`);
  }
  return sentences.join(" ");
}

function formatPointDate(date: string, frequency: string): string {
  if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") return date;
  return formatMonth(date);
}

function maxGapMonths(frequency: string): number {
  if (frequency === "monthly") return 1;
  if (frequency === "quarterly") return 3;
  if (frequency === "annual") return 12;
  return Number.POSITIVE_INFINITY;
}

function domain(values: number[]): { min: number; max: number } {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    return { min: min - pad, max: max + pad };
  }
  const pad = (max - min) * 0.08;
  return { min: min - pad, max: max + pad };
}

function ticks(min: number, max: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => min + ((max - min) * index) / (count - 1));
}

function formatTick(value: number): string {
  if (Math.abs(value) >= 100) return value.toFixed(0);
  const text = value.toFixed(1);
  return text === "-0.0" ? "0.0" : text;
}

function formatPlotted(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function dayNumber(date: string): number {
  return Math.floor(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000);
}

function svgShell(title: string, description: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeXml(`${title}. ${description}`)}"><title>${escapeXml(title)}</title><desc>${escapeXml(description)}</desc>${body}</svg>`;
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
