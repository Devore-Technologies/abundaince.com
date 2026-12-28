/**
 * Pure chart rendering. Given series values, returns an SVG string.
 * Does not read files, call the network, or know about pages.
 */

import type { LongRunInflation } from "../benchmark.ts";
import { longRunInflation } from "../benchmark.ts";
import { EVENT_TOP, placeEventLabels } from "./events.ts";
import type { FrontierFile, FrontierLeadersFile } from "../llm/types.ts";
import type { Series } from "../schema/index.ts";
import { addMonths, formatPeriod, monthIndex } from "../schema/index.ts";

export interface ChartOptions {
  transform?: "level" | "yoy" | "mom" | "index100";
  /** Inclusive ISO date. Changes are calculated on the full series, then trimmed. */
  from?: string;
  title?: string;
  /** Log scale is for positive prices, such as token prices. */
  scale?: "linear" | "log";
  /** Shorter chart for a small-multiple cell. */
  compact?: boolean;
  /**
   * Index each series to its own published base and keep every later point.
   * Used for line charts against CPI. Ignored for percent-change charts.
   */
  overlay?: boolean;
  /** Exact vertical domain, with no extra padding. Shared by small multiples. */
  yDomain?: { min: number; max: number };
  /** Series drawn as dots only. A line would connect different sets of pages. */
  unconnectedIds?: readonly string[];
  /** Keep a weekly series as weekly points when a monthly series is also drawn. */
  keepFrequency?: boolean;
  /** Series at this index and later are drawn as a faint comparison line. */
  faintFrom?: number;
  /** Series drawn faint even when they sit before faintFrom. CPI stays gray. Others are slate. */
  faintIds?: readonly string[];
  /** Color the first series teal when its last value is negative, coral when it is not. */
  signColor?: boolean;
  /** Include zero in the vertical domain and draw a zero line. */
  markZero?: boolean;
  /** Appended to vertical tick labels. "%" uses whole-number ticks. */
  tickSuffix?: string;
  /** Pixel layout. Text is 12px and the SVG is drawn at this width, not scaled. */
  size?: 360 | 720;
  /** Series drawn as a thin dashed line. */
  dashIds?: readonly string[];
  /** Name each line at its last point. */
  lineLabels?: boolean;
  /** Put line names in the right gutter instead of on the last point. */
  gutterLabels?: boolean;
  /** Gutter labels as `Beef +74.0%` using each series' last plotted percent. */
  percentEndLabels?: boolean;
  /** Dollar labels on the first series' first and last points. */
  labelEnds?: boolean;
  /** Prefix for vertical tick labels, such as "$". */
  tickPrefix?: string;
  /** Compound reference paths from the chart's base month. Not data series. */
  fedTarget?: "percent" | "index" | "level";
  /** Long-run CPI average, already computed. Drawn beside the Fed path. Not a target. */
  longRun?: { rate: number; label: string; note: string };
  /** Name for the dotted zero line in the legend. */
  zeroLabel?: string;
  /** Horizontal domain, so a late-starting series does not shrink the x-axis. */
  xDomain?: { min: string; max?: string };
  /** Factual date pins. Only dates inside the plotted window are drawn. */
  events?: readonly { date: string; label: string }[];
}

export interface ChartLegendItem {
  label: string;
  color: string;
  /** Empty string is a solid stroke. */
  dash: string;
  dots: boolean;
  /** Hollow circle, used when fill vs outline separates two groups. */
  outlined?: boolean;
}

export interface ChartPoint {
  seriesIndex: number;
  date: string;
  value: number;
  x: number;
  y: number;
  note?: string;
  /** Stored level before a percent transform. */
  raw?: number;
  /** Headline CPI percent for this point's month. Null when that month has no published value. */
  cpiPercent?: number | null;
  /** Series id, including reference paths. */
  seriesId?: string;
  /** True for a reference path. It is not a published observation. */
  reference?: boolean;
  modelId?: string;
  panel?: "eci" | "cost";
}

export interface ChartResult {
  svg: string;
  points: ChartPoint[];
  title: string;
  legend: ChartLegendItem[];
}

export interface BarSpec {
  label: string;
  value: number | null;
}

interface Point {
  date: string;
  value: number | null;
  note?: string;
}

const INK = "var(--ink)";
const MUTED = "var(--muted)";
const GRID = "var(--grid)";
const FONT = "system-ui, sans-serif";
const ABUNDANCE = "var(--abundance)";
const SCARCITY = "var(--scarcity)";
const CPI_LINE = "var(--cpi-line)";
const SLATE = "var(--slate)";
const LINE_1 = "var(--line-1)";
const LINE_2 = "var(--line-2)";
const PLOT_1 = "var(--plot-1)";
const PLOT_2 = "var(--plot-2)";
const REF = "var(--ref)";
const BENCH = "var(--bench)";
export const FED_TARGET_ID = "fed-2-target";
export const LONG_RUN_ID = "cpi-long-run";
export const FED_URL = "https://www.federalreserve.gov/monetarypolicy/files/FOMC_LongerRunGoals.pdf";
export const FED_NOTE = "Reference path, not data. Compounds 2% a year from the base month. Not a forecast and not a published price.";
const FED_DASH = "14 6";
const LONG_DASH = "10 3 2 3";

function isFaint(id: string, index: number, options: ChartOptions, faintFrom: number): boolean {
  return index >= faintFrom || (options.faintIds ?? []).includes(id);
}

function seriesColor(
  series: { id: string; points: { value: number | null }[] },
  index: number,
  itemEnd: number,
  options: ChartOptions,
  transform: string,
  scale: string,
  faintFrom: number,
  multi: boolean,
): string {
  if (series.id === FED_TARGET_ID) return REF;
  if (series.id === LONG_RUN_ID) return BENCH;
  if (options.fedTarget) return index === 0 ? PLOT_1 : PLOT_2;
  if (multi) return index === 0 ? LINE_1 : LINE_2;
  if (isFaint(series.id, index, options, faintFrom)) return series.id.startsWith("cpi-u") ? CPI_LINE : SLATE;
  return lineColor(series, index, itemEnd, options, transform, scale);
}

function lineColor(
  series: { id: string; points: { value: number | null }[] },
  index: number,
  itemEnd: number,
  options: ChartOptions,
  transform: string,
  scale: string,
): string {
  if (index > 0 && series.id.startsWith("cpi-u")) return CPI_LINE;
  if (options.signColor) return itemEnd < 0 ? ABUNDANCE : SCARCITY;
  const values = series.points.flatMap((point) => (point.value === null ? [] : [point.value]));
  const first = values[0];
  const last = values[values.length - 1];
  if (transform === "yoy" || transform === "mom") return (last ?? 0) < 0 ? ABUNDANCE : SCARCITY;
  if ((transform === "index100" || scale === "log") && first !== undefined && last !== undefined && last !== first) {
    return last < first ? ABUNDANCE : SCARCITY;
  }
  return index === 0 ? INK : SLATE;
}

export function fedCitation(mode: "percent" | "index" | "level"): Series {
  return {
    schema_version: 1,
    id: FED_TARGET_ID,
    title: "Fed 2% target",
    section: "cpi",
    description: "Reference path, not data.",
    status: "available",
    source_org: "Federal Reserve",
    source_url: FED_URL,
    series_id: "FOMC longer-run goal",
    units: mode === "percent"
      ? "Change from the base month, compounding 2% a year"
      : mode === "index"
        ? "Index, 100 at the base month, compounding 2% a year"
        : "Index points, compounding 2% a year from headline CPI in the base month",
    frequency: "monthly",
    last_updated: "2026-01-27",
    method_notes: FED_NOTE,
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: [],
  };
}

export function longRunCitation(run: LongRunInflation, mode: "percent" | "index" | "level"): Series {
  return {
    schema_version: 1,
    id: LONG_RUN_ID,
    title: run.label,
    section: "cpi",
    description: run.about,
    status: "available",
    source_org: run.sourceOrg,
    source_url: run.sourceUrl,
    series_id: run.seriesId,
    units: mode === "percent"
      ? `Change from the base month, compounding ${run.label}`
      : mode === "index"
        ? `Index, 100 at the base month, compounding ${run.label}`
        : `Index points, compounding ${run.label} from headline CPI in the base month`,
    frequency: "monthly",
    last_updated: run.updated,
    method_notes: run.note,
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: [],
  };
}

export function seriesToSvg(input: Series | readonly Series[], options: ChartOptions = {}): string {
  return seriesToChart(input, options).svg;
}

export function seriesToChart(input: Series | readonly Series[], options: ChartOptions = {}): ChartResult {
  const seriesList = Array.isArray(input) ? [...input] : [input];
  const transform = options.transform ?? "level";
  const scale = options.scale ?? "linear";
  const compact = options.compact === true;
  const sized = options.size === 360 || options.size === 720;
  const gutterLabels = options.gutterLabels === true || (options.overlay === true && transform === "index100" && !compact);
  const chartOptions: ChartOptions = { ...options, gutterLabels };
  const projected = withFedTarget(project(seriesList, chartOptions), chartOptions);
  const legendRows = compact || sized ? 0 : Math.max(1, Math.ceil(projected.length / 2));
  const frame = layout(compact, legendRows, chartOptions.size);
  if (chartOptions.gutterLabels) frame.right = Math.max(frame.right, chartOptions.percentEndLabels ? 118 : 102);
  if (options.events && options.events.length > 0) frame.top = Math.max(frame.top, EVENT_TOP);
  const labelSize = sized || compact ? 12 : 18;
  const title = options.title ?? seriesList[0]?.title ?? "Series";
  const description = `${describe(projected, transform, scale, options.overlay === true, options.keepFrequency === true)}${options.unconnectedIds && options.unconnectedIds.length > 0 ? " Dots with no line are observation dates and are not connected." : ""}`;
  const values = projected.flatMap((series) => series.points.flatMap((point) => (point.value === null || (scale === "log" && point.value <= 0) ? [] : [point.value])));
  if (options.markZero && scale === "linear") values.push(0);
  if (values.length === 0) {
    return {
      svg: svgShell(frame, title, description, `<text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published values</text>`),
      points: [],
      title,
      legend: [],
    };
  }

  const dates = projected.flatMap((series) => series.points.map((point) => point.date));
  if (options.xDomain?.min) dates.push(options.xDomain.min);
  if (options.xDomain?.max) dates.push(options.xDomain.max);
  const xMin = Math.min(...dates.map(dayNumber));
  const xMax = Math.max(...dates.map(dayNumber));
  const y = options.yDomain ?? domain(values, scale);
  const tickValues = scale === "log" ? logTicks(y.min, y.max) : rangeTicks(y.min, y.max, 4);
  const tickLabels = tickValues.map((tick) => {
    const rawLabel = options.tickSuffix === "%" ? `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%` : formatTick(tick, scale);
    return `${options.tickPrefix ?? ""}${rawLabel}`;
  });
  frame.left = yAxisGutter(tickLabels, labelSize, frame.left);
  const plotWidth = frame.width - frame.left - frame.right;
  const plotHeight = frame.height - frame.top - frame.bottom;
  const xOf = (date: string) => (xMax === xMin ? frame.left + plotWidth / 2 : frame.left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
  const yOf = (value: number) => {
    if (scale === "log") {
      const logMin = Math.log10(y.min);
      const logMax = Math.log10(y.max);
      return frame.top + ((logMax - Math.log10(value)) / (logMax - logMin)) * plotHeight;
    }
    return frame.top + ((y.max - value) / (y.max - y.min)) * plotHeight;
  };

  const grid = tickValues
    .map((tick, index) => {
      const yPosition = yOf(tick);
      const label = tickLabels[index] ?? "";
      return `<line x1="${frame.left}" y1="${yPosition.toFixed(1)}" x2="${frame.width - frame.right}" y2="${yPosition.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${frame.left - 8}" y="${(yPosition + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="${labelSize}" font-family="${FONT}">${escapeXml(label)}</text>`;
    })
    .join("");

  const multi = projected.length > 1;
  const itemEnd = [...(projected[0]?.points ?? [])].reverse().find((point) => point.value !== null)?.value ?? 0;
  const faintFrom = options.faintFrom ?? Number.POSITIVE_INFINITY;
  const points: ChartPoint[] = [];
  const drawings = projected
    .map((series, index) => ({ series, index }))
    .sort((left, right) => Number(isFaint(right.series.id, right.index, options, faintFrom)) - Number(isFaint(left.series.id, left.index, options, faintFrom)))
    .map(({ series, index }) => {
      const faint = isFaint(series.id, index, options, faintFrom);
      const dash = strokeDash(series.id, index, options, multi);
      const color = seriesColor(series, index, itemEnd, options, transform, scale, faintFrom, multi);
      const stroke = series.id === FED_TARGET_ID || series.id === LONG_RUN_ID ? 3 : dash ? 1.25 : faint ? 1.5 : compact ? 2.4 : 3;
      const maxGap = maxGapMonths(series.frequency);
      const plotted = series.points.map((point) => (scale === "log" && point.value !== null && point.value <= 0 ? { ...point, value: null } : point));
      for (const point of plotted) {
        if (point.value === null) continue;
        points.push({
          seriesIndex: index,
          seriesId: series.id,
          date: point.date,
          value: point.value,
          x: xOf(point.date),
          y: yOf(point.value),
          note: point.note,
          reference: series.id === FED_TARGET_ID || series.id === LONG_RUN_ID,
        });
      }
      const showDots = plotted.filter((point) => point.value !== null).length <= 24 || series.frequency === "irregular";
      const dotsOnly = (options.unconnectedIds ?? []).includes(series.id);
      return contiguous(plotted, maxGap)
        .map((segment) => {
          const radius = compact ? 2.4 : 3.2;
          if (segment.length === 1) {
            const point = segment[0];
            if (!point || compact) return "";
            return `<circle class="isolated-dot" cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="${radius}" fill="${color}"/>`;
          }
          const commands = segment
            .map((point, pointIndex) => `${pointIndex === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`)
            .join(" ");
          const dots = showDots || dotsOnly
            ? segment
                .map((point) => `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="${radius}" fill="${color}"/>`)
                .join("")
            : "";
          const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
          const path = dotsOnly ? "" : `<path d="${commands}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"${dashAttr}/>`;
          return `${path}${dots}`;
        })
        .join("");
    })
    .join("");

  const noteY = (frame.height - 8).toFixed(1);
  const axisDisclosure = scale === "linear" && y.min > 0
    ? `<text class="axis-note" x="${frame.left}" y="${noteY}" fill="${MUTED}" font-size="${labelSize}" font-family="${FONT}">Vertical axis does not start at zero.</text>`
    : scale === "log"
      ? `<text class="axis-note" x="${frame.left}" y="${noteY}" fill="${MUTED}" font-size="${labelSize}" font-family="${FONT}">Log scale.</text>`
      : "";
  const axisDates = [...dates].sort();
  const axis = xAxisMarkup(axisDates[0] ?? "", axisDates.at(-1) ?? "", xOf, frame, labelSize, projected[0]?.frequency);
  const legendItems = projected.map((series, index) => ({
    label: series.label,
    color: seriesColor(series, index, itemEnd, options, transform, scale, faintFrom, multi),
    dash: strokeDash(series.id, index, options, multi),
    dots: (options.unconnectedIds ?? []).includes(series.id),
  }));
  if (options.zeroLabel) legendItems.push({ label: options.zeroLabel, color: MUTED, dash: "3 4", dots: false });
  const legend = sized || compact
    ? ""
    : legendItems
        .map((item, index) => {
          const x = frame.left + (index % 2) * 210;
          const y = 46 + Math.floor(index / 2) * 24;
          const dashAttr = item.dash ? ` stroke-dasharray="${item.dash}"` : "";
          return `<line x1="${x}" y1="${y}" x2="${x + 22}" y2="${y}" stroke="${item.color}" stroke-width="5"${dashAttr}/><text x="${x + 28}" y="${y + 6}" fill="${INK}" font-size="16" font-family="${FONT}">${escapeXml(shortLabel(item.label, 16))}</text>`;
        })
        .join("");
  const titleText = sized || compact ? "" : `<text x="${frame.left}" y="24" fill="${INK}" font-size="22" font-weight="700" font-family="${FONT}">${escapeXml(shortLabel(title, 28))}</text>`;
  const axisNote = scale === "log" ? " Log scale." : y.min > 0 ? " Vertical axis does not start at zero." : "";
  const axisSentence = axis.summary ? ` Horizontal axis: ${axis.summary}.` : "";
  const marks = chartOptions.lineLabels || chartOptions.labelEnds || chartOptions.percentEndLabels || (!compact && multi)
    ? endLabelMarkup(projected, chartOptions, {
      compact,
      multi,
      transform,
      scale,
      faintFrom,
      itemEnd,
      xOf,
      yOf,
      frame,
    })
    : "";
  const zeroLine = options.markZero && scale === "linear" && y.min < 0 && y.max > 0
    ? `<line class="zero" x1="${frame.left}" y1="${yOf(0).toFixed(1)}" x2="${frame.width - frame.right}" y2="${yOf(0).toFixed(1)}" stroke="${MUTED}" stroke-width="1.25" stroke-dasharray="3 4"/>`
    : "";
  const eventMarks = eventMarkup(options.events ?? [], xOf, frame, axisDates[0] ?? "", axisDates.at(-1) ?? "");
  return {
    svg: svgShell(
      frame,
      title,
      `${description}${axisNote}${axisSentence}`,
      `${titleText}${legend}<line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${frame.height - frame.bottom}" x2="${frame.width - frame.right}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/>${grid}${zeroLine}${eventMarks}${drawings}${marks}${axis.markup}${axisDisclosure}`,
    ),
    points,
    title,
    legend: legendItems,
  };
}

function endLabelMarkup(
  projected: readonly { id: string; label: string; points: { date: string; value: number | null }[] }[],
  options: ChartOptions,
  ctx: {
    compact: boolean;
    multi: boolean;
    transform: string;
    scale: string;
    faintFrom: number;
    itemEnd: number;
    xOf: (date: string) => number;
    yOf: (value: number) => number;
    frame: { width: number; height: number; left: number; right: number; top: number; bottom: number };
  },
): string {
  const plotRight = ctx.frame.width - ctx.frame.right;
  const plotTop = ctx.frame.top;
  const plotBottom = ctx.frame.height - ctx.frame.bottom;
  const placed: { index: number; x: number; y: number; first: { date: string; value: number }; last: { date: string; value: number }; color: string; gutter: boolean; anchor: "start" | "end" }[] = [];
  for (const [index, series] of projected.entries()) {
    const plotted = series.points.filter((point): point is { date: string; value: number } => point.value !== null && !(ctx.scale === "log" && point.value <= 0));
    const first = plotted[0];
    const last = plotted[plotted.length - 1];
    if (!first || !last) continue;
    const color = seriesColor(series, index, ctx.itemEnd, options, ctx.transform, ctx.scale, ctx.faintFrom, ctx.multi);
    const x = ctx.xOf(last.date);
    const y = ctx.yOf(last.value);
    const gutter = options.gutterLabels === true;
    const anchor = gutter ? "start" : x > ctx.frame.width - 96 ? "end" : "start";
    placed.push({ index, x, y, first, last, color, gutter, anchor });
  }
  if (options.percentEndLabels) {
    const ordered = [...placed].sort((left, right) => left.y - right.y);
    for (let index = 1; index < ordered.length; index += 1) {
      const prev = ordered[index - 1];
      const current = ordered[index];
      if (!prev || !current) continue;
      if (current.y - prev.y < 18) current.y = Math.min(plotBottom - 4, prev.y + 18);
    }
    for (let index = ordered.length - 2; index >= 0; index -= 1) {
      const next = ordered[index + 1];
      const current = ordered[index];
      if (!next || !current) continue;
      if (next.y - current.y < 18) current.y = Math.max(plotTop + 10, next.y - 18);
    }
  }
  return placed.map((item) => {
    const series = projected[item.index];
    if (!series) return "";
    const labelX = item.gutter ? plotRight + 6 : item.anchor === "end" ? item.x - 6 : item.x + 6;
    const labelY = item.gutter ? item.y + 4 : item.y - 8;
    const parts: string[] = [];
    const referenceLine = series.id === FED_TARGET_ID || series.id === LONG_RUN_ID;
    if ((options.lineLabels || options.percentEndLabels || (!ctx.compact && ctx.multi)) && !(options.labelEnds && item.index > 0) && !referenceLine) {
      const text = options.percentEndLabels
        ? `${endLabelName(series.label)} ${signedPercentLabel(item.last.value)}`
        : endLabelName(series.label);
      parts.push(`<text class="line-label" x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${item.anchor}" fill="${item.color}" font-size="12" font-family="${FONT}">${escapeXml(text)}</text>`);
    }
    if (options.labelEnds && item.index === 0) {
      parts.push(`<text class="end-label" x="${(ctx.xOf(item.first.date) + 8).toFixed(1)}" y="${(ctx.yOf(item.first.value) + 16).toFixed(1)}" fill="${item.color}" font-size="12" font-weight="700" font-family="${FONT}">${escapeXml(dollarLabel(item.first.value))}</text>`);
      parts.push(`<text class="end-label" x="${labelX.toFixed(1)}" y="${(item.y + 16).toFixed(1)}" text-anchor="${item.anchor}" fill="${item.color}" font-size="12" font-weight="700" font-family="${FONT}">${escapeXml(dollarLabel(item.last.value))}</text>`);
    }
    return parts.join("");
  }).join("");
}

function endLabelName(label: string): string {
  if (/official cpi/i.test(label)) return "CPI";
  if (/headline cpi/i.test(label)) return "CPI";
  if (/household income/i.test(label)) return "Income";
  if (/ground beef/i.test(label)) return "Beef";
  if (/new-home/i.test(label)) return "Homes";
  if (/mortgage/i.test(label)) return "Mortgage";
  if (/ai tokens/i.test(label)) return "Tokens";
  const first = label.trim().split(/\s+/)[0] ?? label;
  return first.length <= 12 ? first : shortLabel(label, 10);
}

function signedPercentLabel(value: number): string {
  const mag = (Math.round(Math.abs(value) * 10) / 10).toFixed(1);
  return `${value < 0 ? "−" : "+"}${mag}%`;
}

/** Two stacked panels: ECI on a linear scale, blended token cost on a log scale. Shared time axis. */
export function frontierToChart(frontier: FrontierFile, options: { size?: 360 | 720 } = {}): ChartResult {
  const size = options.size === 720 ? 720 : 360;
  const width = size;
  const left = size === 720 ? 64 : 60;
  const right = 12;
  const labelSize = 12;
  const panelLabel = 16;
  const gap = 18;
  const plotHeight = size === 720 ? 168 : 128;
  const topPad = 8;
  const eciTop = topPad + panelLabel;
  const eciBottom = eciTop + plotHeight;
  const costTop = eciBottom + gap + panelLabel;
  const costBottom = costTop + plotHeight;
  const bottom = 46;
  const height = costBottom + bottom;
  const plotWidth = width - left - right;
  const title = "Intelligence and cost";
  const models = [...frontier.models].sort((leftModel, rightModel) => {
    if (leftModel.released !== rightModel.released) return leftModel.released < rightModel.released ? -1 : 1;
    if (leftModel.eci !== rightModel.eci) return leftModel.eci - rightModel.eci;
    return leftModel.id_model_version < rightModel.id_model_version ? -1 : 1;
  });
  if (models.length === 0) {
    return {
      svg: svgShell({ width, height: 120 }, title, "No published values", `<text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published values</text>`),
      points: [],
      title,
      legend: [],
    };
  }

  const dates = models.map((model) => model.released);
  const xMin = Math.min(...dates.map(dayNumber));
  const xMax = Math.max(...dates.map(dayNumber));
  const eciValues = models.map((model) => model.eci);
  const costValues = models.map((model) => model.blend_per_million).filter((value) => value > 0);
  const eciDomain = domain(eciValues, "linear");
  const costDomain = domain(costValues, "log");
  const xOf = (date: string) => (xMax === xMin ? left + plotWidth / 2 : left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
  const eciY = (value: number) => eciTop + ((eciDomain.max - value) / (eciDomain.max - eciDomain.min)) * plotHeight;
  const costY = (value: number) => {
    const logMin = Math.log10(costDomain.min);
    const logMax = Math.log10(costDomain.max);
    return costTop + ((logMax - Math.log10(value)) / (logMax - logMin)) * plotHeight;
  };

  const eciTicks = niceTicks(eciDomain.min, eciDomain.max, 4);
  const actualCostMin = Math.min(...costValues);
  const actualCostMax = Math.max(...costValues);
  const innerLog = logTicks(costDomain.min, costDomain.max).filter(
    (tick) => tick > actualCostMin * 1.08 && tick < actualCostMax / 1.08,
  );
  const costTicks = spaceLogTicks(actualCostMin, innerLog, actualCostMax, costY);

  const eciGrid = eciTicks
    .map((tick) => {
      const y = eciY(tick);
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="${labelSize}" font-family="${FONT}">${escapeXml(formatTick(tick, "linear"))}</text>`;
    })
    .join("");
  const costGrid = costTicks
    .map((tick) => {
      const y = costY(tick);
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="${labelSize}" font-family="${FONT}">${escapeXml(dollarAxis(tick))}</text>`;
    })
    .join("");

  const records = models.filter((model) => model.record_setter);
  const eciStep = stepPath(records, xOf, eciY, (model) => model.eci);
  const costStep = stepPath(records, xOf, costY, (model) => model.blend_per_million);
  const allDots = models
    .flatMap((model) => [
      `<circle class="all-model" cx="${xOf(model.released).toFixed(1)}" cy="${eciY(model.eci).toFixed(1)}" r="${size === 720 ? 2 : 1.7}" fill="${MUTED}"/>`,
      `<circle class="all-model" cx="${xOf(model.released).toFixed(1)}" cy="${costY(model.blend_per_million).toFixed(1)}" r="${size === 720 ? 2 : 1.7}" fill="${MUTED}"/>`,
    ])
    .join("");
  const frontierDots = records
    .flatMap((model) => [
      `<circle class="frontier-model" cx="${xOf(model.released).toFixed(1)}" cy="${eciY(model.eci).toFixed(1)}" r="${size === 720 ? 5 : 4.2}" fill="var(--paper)" stroke="${INK}" stroke-width="1.75"/>`,
      `<circle class="frontier-model" cx="${xOf(model.released).toFixed(1)}" cy="${costY(model.blend_per_million).toFixed(1)}" r="${size === 720 ? 5 : 4.2}" fill="var(--paper)" stroke="${INK}" stroke-width="1.75"/>`,
    ])
    .join("");

  const points: ChartPoint[] = models.flatMap((model) => [
    { seriesIndex: 0, date: model.released, value: model.eci, x: xOf(model.released), y: eciY(model.eci), modelId: model.id_model_version, panel: "eci" as const, seriesId: "eci" },
    { seriesIndex: 0, date: model.released, value: model.blend_per_million, x: xOf(model.released), y: costY(model.blend_per_million), modelId: model.id_model_version, panel: "cost" as const, seriesId: "cost" },
  ]);

  const axis = xAxisMarkup(dates[0] ?? "", dates.at(-1) ?? "", xOf, { width, height, left, right, bottom: height - costBottom }, labelSize);
  const labels = `<text x="${left}" y="${(eciTop - 4).toFixed(1)}" fill="${INK}" font-size="${labelSize}" font-family="${FONT}">ECI</text><text x="${left}" y="${(costTop - 4).toFixed(1)}" fill="${INK}" font-size="${labelSize}" font-family="${FONT}">$ per 1M tokens</text>`;
  const noteY = (height - 8).toFixed(1);
  const logNote = `<text class="axis-note" x="${left}" y="${noteY}" fill="${MUTED}" font-size="${labelSize}" font-family="${FONT}">Log scale.</text>`;
  const description = `Each dot is a model version with a published Epoch Capabilities Index score and a published token price. Large outlined dots set a new all-time high ECI on the day they were released. Cost is dollars per 1M blended tokens. Log scale. Horizontal axis: ${axis.summary}.`;
  const body = `${labels}<line class="y-axis" x1="${left}" y1="${eciTop}" x2="${left}" y2="${costBottom}" stroke="${GRID}"/><line class="x-axis" x1="${left}" y1="${costBottom}" x2="${width - right}" y2="${costBottom}" stroke="${GRID}"/>${eciGrid}${costGrid}<path class="frontier-step" d="${eciStep}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="square"/><path class="frontier-step" d="${costStep}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="square"/>${allDots}${frontierDots}${axis.markup}${logNote}`;
  return {
    svg: svgShell({ width, height }, title, description, body),
    points,
    title,
    legend: [
      { label: "All models", color: MUTED, dash: "", dots: true },
      { label: "New top score", color: INK, dash: "", dots: true, outlined: true },
    ],
  };
}

/** Year-end leading-frontier blend prices, with a small dot for every priced monthly leader. */
export function frontierLeadersToChart(leaders: FrontierLeadersFile, options: { size?: 360 | 720 } = {}): ChartResult {
  const size = options.size === 720 ? 720 : 360;
  const width = size;
  const left = size === 720 ? 64 : 58;
  const right = size === 720 ? 36 : 22;
  const top = 28;
  const bottom = 46;
  const plotHeight = size === 720 ? 220 : 168;
  const height = top + plotHeight + bottom;
  const plotWidth = width - left - right;
  const title = "Leading frontier model price";
  const anchors = leaders.yearly_anchors;
  const months = leaders.months.filter((row) => row.blend_per_million !== null);
  if (anchors.length !== 4 || months.length === 0) {
    return {
      svg: svgShell({ width, height: 120 }, title, "No published values", `<text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published values</text>`),
      points: [],
      title,
      legend: [],
    };
  }

  const xMinDate = "2023-03-01";
  const xMaxDate = "2026-12-22";
  const xMin = dayNumber(xMinDate);
  const xMax = dayNumber(xMaxDate);
  const values = [
    ...anchors.map((row) => row.blend_per_million),
    ...months.map((row) => row.blend_per_million as number),
  ];
  const costDomain = domain(values, "log");
  const xEndPad = 8;
  const xOf = (date: string) => left + ((dayNumber(date) - xMin) / (xMax - xMin)) * (plotWidth - xEndPad);
  const yOf = (value: number) => {
    const logMin = Math.log10(costDomain.min);
    const logMax = Math.log10(costDomain.max);
    return top + ((logMax - Math.log10(value)) / (logMax - logMin)) * plotHeight;
  };

  const ticks = [5, 10, 20, 50, 70].filter((tick) => tick > costDomain.min && tick < costDomain.max);
  const grid = ticks
    .map((tick) => {
      const y = yOf(tick);
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(`$${tick}`)}</text>`;
    })
    .join("");

  const line = anchors
    .map((row, index) => `${index === 0 ? "M" : "L"}${xOf(row.as_of).toFixed(1)},${yOf(row.blend_per_million).toFixed(1)}`)
    .join(" ");
  const monthRadius = size === 720 ? 3 : 2.5;
  const monthDots = months
    .map((row) => {
      const x = xOf(row.as_of);
      const y = yOf(row.blend_per_million as number);
      return `<circle class="leader-month" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${monthRadius}" fill="${MUTED}" fill-opacity="0.78"/>`;
    })
    .join("");
  const markers = anchors
    .map((row) => {
      const x = xOf(row.as_of);
      const y = yOf(row.blend_per_million);
      if (row.priced_fallback) {
        return `<circle class="leader-year leader-fallback" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.2" fill="var(--paper)" stroke="${LINE_1}" stroke-width="2.2"/>`;
      }
      return `<rect class="leader-year" x="${(x - 4.2).toFixed(1)}" y="${(y - 4.2).toFixed(1)}" width="8.4" height="8.4" fill="${LINE_1}"/>`;
    })
    .join("");
  const labels = anchors
    .map((row, index) => {
      const x = xOf(row.as_of);
      const y = yOf(row.blend_per_million);
      const text = leaderDollar(row.blend_per_million);
      const last = index === anchors.length - 1;
      const labelY = index === 0
        ? y + 18
        : last
          ? y + (size === 360 ? 42 : 20)
          : index === 2
            ? y - (size === 360 ? 18 : 12)
            : y - 12;
      const dx = index === 0 ? -2 : last ? -12 : 0;
      const anchor = index === 0 ? "start" : index === anchors.length - 1 ? "end" : "middle";
      return `<text class="leader-label" x="${(x + dx).toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}" fill="${INK}" font-size="12" font-family="${FONT}">${escapeXml(text)}</text>`;
    })
    .join("");

  const yearMarks = [2023, 2024, 2025, 2026]
    .map((year) => {
      const date = year === 2023 ? "2023-06-15" : year === 2026 ? "2026-07-01" : `${year}-07-01`;
      const x = xOf(date);
      return `<text class="x-label" x="${x.toFixed(1)}" y="${(height - 18).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="12" font-family="${FONT}">${year}</text>`;
    })
    .join("");

  const points: ChartPoint[] = months.map((row) => ({
    seriesIndex: 0,
    date: row.as_of,
    value: row.blend_per_million as number,
    x: xOf(row.as_of),
    y: yOf(row.blend_per_million as number),
    modelId: row.month,
    seriesId: "llm-frontier-leaders",
  }));

  const body = `<line class="y-axis" x1="${left}" y1="${top}" x2="${left}" y2="${top + plotHeight}" stroke="${GRID}"/><line class="x-axis" x1="${left}" y1="${top + plotHeight}" x2="${width - right}" y2="${top + plotHeight}" stroke="${GRID}"/>${grid}${monthDots}<path class="leader-line" d="${line}" fill="none" stroke="${LINE_1}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>${markers}${labels}${yearMarks}<text class="axis-note" x="${left}" y="${(height - 4).toFixed(1)}" fill="${MUTED}" font-size="12" font-family="${FONT}">Log scale.</text>`;
  return {
    svg: svgShell({ width, height, top, bottom }, title, "Monthly leading frontier blended token prices as small dots, with a year-end line, on a log scale. Hover a month from March 2023 through December 2026.", body),
    points,
    title,
    legend: [
      { label: "Year-end leading frontier", color: LINE_1, dash: "", dots: false },
      { label: "Monthly leader", color: MUTED, dash: "", dots: true },
      { label: "Dec 2026 priced fallback", color: LINE_1, dash: "", dots: true, outlined: true },
    ],
  };
}

function stepPath(
  records: FrontierFile["models"],
  xOf: (date: string) => number,
  yOf: (value: number) => number,
  valueOf: (model: FrontierFile["models"][number]) => number,
): string {
  if (records.length === 0) return "";
  const first = records[0];
  const commands = [`M${xOf(first.released).toFixed(1)},${yOf(valueOf(first)).toFixed(1)}`];
  for (let index = 1; index < records.length; index += 1) {
    const current = records[index];
    commands.push(`H${xOf(current.released).toFixed(1)}`);
    commands.push(`V${yOf(valueOf(current)).toFixed(1)}`);
  }
  return commands.join(" ");
}

function spaceLogTicks(
  actualMin: number,
  inner: number[],
  actualMax: number,
  yOf: (value: number) => number,
  minGap = 16,
): number[] {
  const kept = [actualMin];
  for (const tick of inner) {
    const previous = kept[kept.length - 1];
    if (previous === undefined) continue;
    if (Math.abs(yOf(tick) - yOf(previous)) < minGap) continue;
    if (Math.abs(yOf(tick) - yOf(actualMax)) < minGap) continue;
    kept.push(tick);
  }
  if (actualMax !== actualMin) kept.push(actualMax);
  return kept;
}

function leaderDollar(value: number): string {
  if (Math.abs(value - 3.4375) < 1e-9) return "$3.4375";
  return `$${value.toFixed(2)}`;
}

function dollarAxis(value: number): string {
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  if (Math.abs(rounded) >= 1 && Math.abs(rounded - Math.round(rounded)) < 0.05) return `$${Math.round(rounded)}`;
  const trimmed = rounded.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  const fraction = trimmed.split(".")[1] ?? "";
  if (fraction.length === 0) return `$${trimmed}`;
  return `$${rounded.toFixed(Math.max(2, Math.min(2, fraction.length)))}`;
}

/** Min and max percent change versus a published base, including headline CPI. */
export function percentRange(item: Series, cpi: Series, from = "2020-01-01"): { min: number; max: number } | null {
  const itemBase = publishedBase(item, from);
  const cpiBase = publishedBase(cpi, from);
  if (!itemBase || !cpiBase) return null;
  const values = [...percentSeries(item, itemBase).observations, ...percentSeries(cpi, cpiBase).observations].flatMap((observation) =>
    observation.value === null ? [] : [observation.value],
  );
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Percent change versus a published base, with headline CPI as a faint line. Null months stay gaps. */
export function percentSinceChart(
  item: Series,
  cpi: Series,
  from = "2020-01-01",
  yDomain?: { min: number; max: number },
): ChartResult {
  const itemBase = publishedBase(item, from);
  const cpiBase = publishedBase(cpi, from);
  if (!itemBase || !cpiBase) return { svg: "", points: [], title: item.title, legend: [] };
  const itemPct = percentSeries(item, itemBase);
  const cpiPct = percentSeries({ ...cpi, title: "All prices (headline CPI)" }, cpiBase);
  const chart = seriesToChart([itemPct, cpiPct], {
    compact: true,
    keepFrequency: true,
    faintIds: [cpi.id],
    signColor: true,
    markZero: true,
    tickSuffix: "%",
    title: item.title,
    yDomain,
    fedTarget: "percent",
    longRun: longRunPath(cpi),
    from,
    zeroLabel: from.startsWith("2020-01") ? "0% = Jan 2020 price" : "0% at the base month",
  });
  const cpiByMonth = new Map(cpiPct.observations.map((observation) => [observation.date.slice(0, 7), observation.value]));
  const rawByDate = new Map(item.observations.map((observation) => [observation.date, observation.value]));
  return {
    svg: chart.svg,
    title: chart.title,
    legend: chart.legend,
    points: chart.points.flatMap((point) => {
      if (point.reference) return [point];
      if (point.seriesIndex !== 0) return [];
      return [{
        ...point,
        raw: rawByDate.get(point.date) ?? undefined,
        cpiPercent: cpiByMonth.has(point.date.slice(0, 7)) ? cpiByMonth.get(point.date.slice(0, 7)) ?? null : null,
      }];
    }),
  };
}

export interface OfficialAnnual {
  date: string;
  value: number;
}

/** Item vs official CPI, percent change since a published base. No Fed or long-run overlay. */
export function boardCompareChart(
  item: Series,
  cpi: Series,
  from: string,
  size: 360 | 720 = 360,
  events: readonly { date: string; label: string }[] = [],
  officialAnnuals: readonly OfficialAnnual[] = [],
): ChartResult {
  const itemBase = firstPublished(item, from);
  const itemLast = [...item.observations].reverse().find((observation) => observation.value !== null);
  const cpiMatched = matchingCpi(cpi, item.frequency, officialAnnuals);
  const lastPeriod = itemLast ? periodStart(itemLast.date, item.frequency) : "";
  const cpiWindow = lastPeriod
    ? {
      ...cpiMatched,
      observations: cpiMatched.observations.filter((observation) => periodStart(observation.date, item.frequency) <= lastPeriod),
    }
    : cpiMatched;
  const cpiBase = itemBase
    ? publishedBase(cpiWindow, periodStart(itemBase.date, item.frequency)) ?? firstPublished(cpiWindow, itemBase.date)
    : publishedBase(cpiWindow, periodStart(from, item.frequency)) ?? firstPublished(cpiWindow, from);
  if (!itemBase || !cpiBase) return { svg: "", points: [], title: item.title, legend: [] };
  const itemPct = percentSeries(item, itemBase);
  const cpiPct = percentSeries({ ...cpiWindow, title: "Official CPI" }, cpiBase);
  const latest = itemLast?.date
    ?? [...item.observations, ...cpiWindow.observations]
      .filter((observation) => observation.value !== null)
      .map((observation) => observation.date)
      .sort()
      .at(-1);
  const chart = seriesToChart([itemPct, cpiPct], {
    size,
    keepFrequency: true,
    dashIds: [cpi.id],
    markZero: true,
    tickSuffix: "%",
    title: item.title,
    from: itemBase.date,
    xDomain: { min: from, max: latest },
    gutterLabels: true,
    percentEndLabels: true,
    events,
  });
  const cpiByMonth = new Map(cpiPct.observations.map((observation) => [observation.date.slice(0, 7), observation.value]));
  const rawByDate = new Map(item.observations.map((observation) => [observation.date, observation.value]));
  return {
    svg: chart.svg,
    title: chart.title,
    legend: chart.legend,
    points: chart.points.map((point) => (
      point.seriesIndex === 0
        ? {
          ...point,
          raw: rawByDate.get(point.date) ?? undefined,
          cpiPercent: cpiByMonth.has(point.date.slice(0, 7)) ? cpiByMonth.get(point.date.slice(0, 7)) ?? null : null,
        }
        : point
    )),
  };
}

/** Mini trend from published points only. Each series uses its own vertical scale. */
export function miniSparkline(
  series: Series,
  from: string,
  options: { width?: number; height?: number; color?: string; dash?: string; strokeWidth?: number; endRadius?: number } = {},
): string {
  const width = options.width ?? 120;
  const height = options.height ?? 36;
  const padX = 2;
  const padY = 3;
  const color = options.color ?? "currentColor";
  const strokeWidth = options.strokeWidth ?? 1.8;
  const endRadius = options.endRadius ?? 2.4;
  const dash = options.dash ? ` stroke-dasharray="${options.dash}"` : "";
  const windowed = series.observations.filter((observation) => observation.date >= from);
  const numbered = windowed.filter((observation): observation is { date: string; value: number; provenance: string; note?: string } => observation.value !== null);
  if (numbered.length === 0) {
    return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false"></svg>`;
  }
  const values = numbered.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) || 1;
  const first = numbered[0];
  const last = numbered[numbered.length - 1];
  const t0 = dayNumber(first.date);
  const t1 = dayNumber(last.date);
  const xOf = (date: string) => padX + ((dayNumber(date) - t0) / (t1 === t0 ? 1 : t1 - t0)) * (width - padX * 2);
  const yOf = (value: number) => padY + ((max - value) / span) * (height - padY * 2);
  const runs = contiguous(windowed, maxGapMonths(series.frequency));
  const paths = runs
    .filter((run) => run.length > 0)
    .map((run) => {
      if (run.length === 1) {
        const point = run[0];
        if (!point) return "";
        return `<circle class="isolated-dot" cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="${endRadius}" fill="${color}"/>`;
      }
      const commands = run
        .map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`)
        .join(" ");
      return `<path d="${commands}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`;
    })
    .join("");
  const end = `<circle class="spark-end" cx="${xOf(last.date).toFixed(1)}" cy="${yOf(last.value).toFixed(1)}" r="${endRadius}" fill="${color}"/>`;
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false">${paths}${end}</svg>`;
}

function percentSeries(series: Series, base: { date: string; value: number }): Series {
  return {
    ...series,
    observations: series.observations
      .filter((observation) => observation.date >= base.date)
      .map((observation) => ({
        ...observation,
        value: observation.value === null || base.value === 0 ? null : (observation.value / base.value - 1) * 100,
        provenance: "derived",
      })),
  };
}

const YOY_ITEM = "var(--scarcity)";
const YOY_CPI = "var(--cpi-line)";
const YOY_ZERO = "var(--muted)";

export interface YearGroupBar {
  year: number;
  label: string;
  shortLabel: string;
  partial: boolean;
  item: number;
  cpi: number | null;
}

/** Calendar-year grouped bars: solid item vs hatched official CPI. */
export function boardYearlyChart(
  bars: readonly YearGroupBar[],
  size: 360 | 720 = 360,
  key = "yoy",
  itemName = "Item",
): ChartResult {
  const width = size;
  const height = size === 720 ? 340 : 248;
  const right = 16;
  const top = 28;
  const bottom = 46;
  const title = "By year";
  const hatchId = `yoy-cpi-${key}-${size}`;
  const legend = [
    { label: itemName, color: YOY_ITEM, dash: "", dots: false },
    { label: "Official CPI", color: YOY_CPI, dash: "", dots: false },
  ];
  if (bars.length === 0) {
    return {
      svg: svgShell({ width, height: 120, top, bottom: 16 }, title, "No published yearly change", `<text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published yearly change</text>`),
      points: [],
      title,
      legend,
    };
  }
  const values = bars.flatMap((bar) => [bar.item, ...(bar.cpi === null ? [] : [bar.cpi])]);
  const y = domain([...values, 0], "linear");
  const tickValues = rangeTicks(y.min, y.max, 4);
  const tickLabels = tickValues.map((tick) => `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`);
  const left = yAxisGutter(tickLabels, 12, size === 720 ? 56 : 52);
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const yOf = (value: number) => top + ((y.max - value) / (y.max - y.min)) * plotHeight;
  const zeroY = yOf(0);
  const slot = plotWidth / bars.length;
  const pair = Math.min(18, Math.max(5, slot * 0.32));
  const gap = Math.min(4, pair * 0.2);
  const yearTexts = bars.map((bar) => (bar.partial ? `${bar.year}*` : String(bar.year)));
  const centers = bars.map((_, index) => left + slot * index + slot / 2);
  const tickAt = new Set(yearTickIndexes(yearTexts, centers, 12, width));
  const itemCenters = centers.map((cx) => cx - pair / 2 - gap / 2);
  const valueTexts = bars.map((bar) => `${bar.item >= 0 ? "+" : "−"}${Math.abs(bar.item).toFixed(1)}%`);
  const valueLayout = valueLabelLayout(valueTexts, itemCenters, width);
  const valueAt = new Set(valueLayout.indexes);
  const defs = `<defs><pattern id="${hatchId}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--chart-surface)"/><line x1="0" y1="0" x2="0" y2="5" stroke="${YOY_CPI}" stroke-width="1.6"/></pattern></defs>`;
  const grid = tickValues.map((tick, index) => {
    const yPosition = yOf(tick);
    const label = tickLabels[index] ?? "";
    return `<line x1="${left}" y1="${yPosition.toFixed(1)}" x2="${width - right}" y2="${yPosition.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${left - 8}" y="${(yPosition + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(label)}</text>`;
  }).join("");
  const points: ChartPoint[] = [];
  const columns = bars.map((bar, index) => {
    const cx = centers[index] ?? 0;
    const itemX = cx - pair - gap / 2;
    const cpiX = cx + gap / 2;
    const itemY = yOf(bar.item);
    const itemUp = bar.item >= 0;
    const itemRectY = itemUp ? itemY : zeroY;
    const itemH = Math.max(1.5, Math.abs(itemY - zeroY));
    const itemFill = bar.item < 0 ? "var(--abundance)" : YOY_ITEM;
    const itemBar = `<rect class="yoy-bar item${bar.item < 0 ? " down" : " up"}" x="${itemX.toFixed(1)}" y="${itemRectY.toFixed(1)}" width="${pair.toFixed(1)}" height="${itemH.toFixed(1)}" rx="1.5" fill="${itemFill}"/>`;
    let cpiBar = "";
    if (bar.cpi !== null) {
      const cpiY = yOf(bar.cpi);
      const cpiUp = bar.cpi >= 0;
      const cpiRectY = cpiUp ? cpiY : zeroY;
      const cpiH = Math.max(1.5, Math.abs(cpiY - zeroY));
      cpiBar = `<rect class="yoy-bar cpi" x="${cpiX.toFixed(1)}" y="${cpiRectY.toFixed(1)}" width="${pair.toFixed(1)}" height="${cpiH.toFixed(1)}" rx="1.5" fill="url(#${hatchId})" stroke="${YOY_CPI}" stroke-width="1"/>`;
      points.push({
        seriesIndex: 1,
        date: `${bar.year}-12-01`,
        value: bar.cpi,
        x: cpiX + pair / 2,
        y: cpiY,
        note: bar.label,
      });
    }
    points.push({
      seriesIndex: 0,
      date: `${bar.year}-12-01`,
      value: bar.item,
      x: itemX + pair / 2,
      y: itemY,
      note: bar.label,
      cpiPercent: bar.cpi,
    });
    const yearY = height - bottom + 16;
    const labelY = itemUp ? itemY - 6 : itemY + 14;
    const yearMarkup = tickAt.has(index)
      ? `<text class="x-label" x="${cx.toFixed(1)}" y="${yearY.toFixed(1)}" text-anchor="${tickAnchor(cx, yearTexts[index] ?? "", 12, width)}" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(yearTexts[index] ?? "")}</text>`
      : "";
    const valueMarkup = valueAt.has(index)
      ? `<text class="yoy-value" x="${(itemX + pair / 2).toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${tickAnchor(itemX + pair / 2, valueTexts[index] ?? "", valueLayout.fontSize, width)}" fill="${itemFill}" font-size="${valueLayout.fontSize}" font-weight="700" font-family="${FONT}">${escapeXml(valueTexts[index] ?? "")}</text>`
      : "";
    return `${itemBar}${cpiBar}${valueMarkup}${yearMarkup}`;
  }).join("");
  const zero = `<line class="zero" x1="${left}" y1="${zeroY.toFixed(1)}" x2="${width - right}" y2="${zeroY.toFixed(1)}" stroke="${YOY_ZERO}" stroke-width="1.5"/>`;
  const description = `Year-over-year percent change. Solid bars are ${itemName}. Hatched bars are official CPI. A star marks a partial year.`;
  return {
    svg: svgShell(
      { width, height, top, bottom },
      title,
      description,
      `${defs}<line class="y-axis" x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}" stroke="${GRID}"/><line class="x-axis" x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}" stroke="${GRID}"/>${grid}${zero}${columns}`,
    ),
    points,
    title,
    legend,
  };
}

export function barsToChart(bars: readonly BarSpec[], options: { title?: string; showTitle?: boolean } = {}): ChartResult {
  const drawn = bars.filter((bar): bar is { label: string; value: number } => bar.value !== null && Number.isFinite(bar.value));
  const title = options.title ?? "Percent change";
  const showTitle = options.showTitle !== false && title !== "";
  const width = 360;
  const row = 58;
  const top = showTitle ? 36 : 8;
  const height = top + Math.max(drawn.length, 1) * row + 8;
  if (drawn.length === 0) {
    return {
      svg: svgShell({ width, height: 120 }, title, "No published values", `<text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published values</text>`),
      points: [],
      title,
      legend: [],
    };
  }
  const max = Math.max(...drawn.map((bar) => Math.abs(bar.value)), 1);
  const left = 16;
  const right = 16;
  const mid = width / 2;
  const span = width / 2 - 20;
  const points: ChartPoint[] = [];
  const rows = drawn
    .map((bar, index) => {
      const y = top + index * row;
      const magnitude = (Math.abs(bar.value) / max) * span;
      const barX = bar.value < 0 ? mid - magnitude : mid;
      const color = bar.value < 0 ? ABUNDANCE : SCARCITY;
      const valueLabel = `${bar.value > 0 ? "↑ +" : "↓ −"}${Math.abs(bar.value).toFixed(1)}%`;
      points.push({
        seriesIndex: index,
        date: title,
        value: bar.value,
        x: barX + magnitude / 2,
        y: y + 28,
        note: bar.value < 0 ? "Lower since the base." : "Higher since the base.",
      });
      return `<text x="${left}" y="${y + 14}" fill="${INK}" font-size="16" font-weight="700" font-family="${FONT}">${escapeXml(bar.label)}</text><text x="${width - right}" y="${y + 14}" text-anchor="end" fill="${color}" font-size="16" font-weight="700" font-family="${FONT}">${valueLabel}</text><line x1="${mid}" y1="${y + 20}" x2="${mid}" y2="${y + 46}" stroke="${INK}" stroke-width="1.5"/><rect x="${barX.toFixed(1)}" y="${y + 24}" width="${Math.max(magnitude, 1).toFixed(1)}" height="18" rx="4" fill="${color}"/>`;
    })
    .join("");
  const description = `${title}. A down arrow is lower. An up arrow is higher. ${drawn.map((bar) => `${bar.label}: ${bar.value.toFixed(1)} percent`).join(". ")}.`;
  const titleText = showTitle ? `<text x="${left}" y="22" fill="${INK}" font-size="18" font-weight="700" font-family="${FONT}">${escapeXml(shortLabel(title, 36))}</text>` : "";
  return {
    svg: svgShell(
      { width, height },
      title || "Percent change",
      description,
      `${titleText}${rows}`,
    ),
    points,
    title: title || "Percent change",
    legend: [
      ...(drawn.some((bar) => bar.value < 0) ? [{ label: "Lower", color: ABUNDANCE, dash: "", dots: false }] : []),
      ...(drawn.some((bar) => bar.value >= 0) ? [{ label: "Higher", color: SCARCITY, dash: "", dots: false }] : []),
    ],
  };
}

/** First published value on or after `from`, or the first published value when `from` is omitted. Never interpolates. */
export function firstPublished(series: Series, from?: string): { date: string; value: number } | null {
  if (from) {
    const exact = publishedBase(series, from);
    if (exact) return exact;
  }
  for (const observation of series.observations) {
    if (observation.value === null) continue;
    if (from && observation.date < from) continue;
    return { date: observation.date, value: observation.value };
  }
  return null;
}

/** Last published value. Never interpolates. */
export function lastPublished(series: Series): { date: string; value: number } | null {
  for (let index = series.observations.length - 1; index >= 0; index -= 1) {
    const observation = series.observations[index];
    if (!observation || observation.value === null) continue;
    return { date: observation.date, value: observation.value };
  }
  return null;
}

/**
 * Published value nearest to `from`. Exact month wins.
 * Ties prefer the earlier month. Never interpolates or fills a gap.
 */
export function nearestPublished(
  series: Series,
  from: string,
  options?: { before?: string },
): { date: string; value: number } | null {
  const exact = publishedBase(series, from);
  if (exact && (!options?.before || exact.date < options.before)) return exact;
  const target = monthIndex(from);
  let best: { date: string; value: number } | null = null;
  let bestDist = Infinity;
  for (const observation of series.observations) {
    if (observation.value === null) continue;
    if (options?.before && observation.date >= options.before) continue;
    const dist = Math.abs(monthIndex(observation.date) - target);
    if (!best || dist < bestDist || (dist === bestDist && observation.date < best.date)) {
      best = { date: observation.date, value: observation.value };
      bestDist = dist;
    }
  }
  return best;
}

/** Published value used as 100, or as the start of a percent change. A missing base month stays missing. */
export function publishedBase(series: Series, from: string): { date: string; value: number } | null {
  const month = from.slice(0, 7);
  if (series.frequency === "weekly" || series.frequency === "daily" || series.frequency === "irregular") {
    const inMonth = series.observations.filter((observation) => observation.date.startsWith(month) && observation.value !== null);
    const chosen = inMonth[inMonth.length - 1];
    if (!chosen || chosen.value === null) return null;
    return { date: chosen.date, value: chosen.value };
  }
  const exact = series.observations.find((observation) => observation.date === from);
  if (!exact || exact.value === null) return null;
  return { date: exact.date, value: exact.value };
}

const Y_LABEL_EM = 0.72;
const Y_LABEL_PAD = 12;

function yAxisGutter(labels: readonly string[], fontSize: number, minLeft: number): number {
  let widest = 24;
  for (const label of labels) {
    const width = label.length * fontSize * Y_LABEL_EM;
    if (width > widest) widest = width;
  }
  return Math.max(minLeft, Math.ceil(widest + Y_LABEL_PAD));
}

function periodStart(date: string, frequency: string): string {
  if (frequency === "annual") return `${date.slice(0, 4)}-01-01`;
  if (frequency === "quarterly") {
    const month = Number(date.slice(5, 7));
    const start = Number.isFinite(month) ? Math.floor((month - 1) / 3) * 3 + 1 : 1;
    return `${date.slice(0, 4)}-${String(start).padStart(2, "0")}-01`;
  }
  return `${date.slice(0, 7)}-01`;
}

/** Average of published months in the same year or quarter. Incomplete periods stay null unless BLS published an official annual (M13). */
export function matchingCpi(
  cpi: Series,
  frequency: string,
  officialAnnuals: readonly OfficialAnnual[] = [],
): Series {
  if (frequency !== "annual" && frequency !== "quarterly") return cpi;
  const needed = frequency === "annual" ? 12 : 3;
  const officialByYear = new Map(officialAnnuals.map((row) => [row.date.slice(0, 4), row.value]));
  const groups = new Map<string, { date: string; values: (number | null)[] }>();
  for (const row of cpi.observations) {
    const key = periodStart(row.date, frequency);
    const group = groups.get(key) ?? { date: key, values: [] };
    group.values.push(row.value);
    groups.set(key, group);
  }
  const observations = [...groups.values()]
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((group) => {
      const incomplete = group.values.length !== needed || group.values.some((value) => value === null);
      if (incomplete) {
        const official = frequency === "annual" ? officialByYear.get(group.date.slice(0, 4)) : undefined;
        if (official !== undefined && Number.isFinite(official)) {
          return {
            date: group.date,
            value: official,
            provenance: "source" as const,
            note: "BLS annual average (M13).",
          };
        }
        return { date: group.date, value: null, provenance: "derived" as const };
      }
      const sum = group.values.reduce<number>((total, value) => total + (value ?? 0), 0);
      return { date: group.date, value: sum / needed, provenance: "derived" as const };
    });
  return { ...cpi, frequency, observations };
}

function layout(compact: boolean, legendRows = 1, size?: 360 | 720): { width: number; height: number; left: number; right: number; top: number; bottom: number } {
  if (size === 360 || size === 720) {
    return {
      width: size,
      height: size === 720 ? 340 : 248,
      left: size === 720 ? 56 : 52,
      right: 12,
      top: 12,
      bottom: 46,
    };
  }
  if (compact) return { width: 360, height: 236, left: 54, right: 12, top: 16, bottom: 58 };
  const top = 42 + legendRows * 26;
  return { width: 480, height: top + 328, left: 64, right: 16, top, bottom: 70 };
}

function longRunPath(cpi: Series): { rate: number; label: string; note: string } | undefined {
  const run = longRunInflation(cpi);
  if (!run) return undefined;
  return { rate: run.usedRate, label: run.label, note: run.note };
}

function strokeDash(id: string, index: number, options: ChartOptions, multi: boolean): string {
  if (id === FED_TARGET_ID) return FED_DASH;
  if (id === LONG_RUN_ID) return LONG_DASH;
  const dashed = (options.dashIds ?? []).includes(id);
  if (dashed || (multi && index > 0)) return index % 2 === 0 ? "1.5 3" : "6 4";
  return "";
}

function withFedTarget(projected: Projected[], options: ChartOptions): Projected[] {
  if (options.fedTarget !== "percent" && options.fedTarget !== "index" && options.fedTarget !== "level") return projected;
  const extra: Projected[] = [];
  const fed = referenceProjection(projected, {
    id: FED_TARGET_ID,
    label: "Fed 2% target",
    rate: 0.02,
    note: FED_NOTE,
    mode: options.fedTarget,
    from: options.from,
  });
  if (fed) extra.push(fed);
  if (options.longRun) {
    const run = referenceProjection(projected, {
      id: LONG_RUN_ID,
      label: options.longRun.label,
      rate: options.longRun.rate,
      note: options.longRun.note,
      mode: options.fedTarget,
      from: options.from,
    });
    if (run) extra.push(run);
  }
  return extra.length === 0 ? projected : [...projected, ...extra];
}

function referenceProjection(
  projected: Projected[],
  spec: { id: string; label: string; rate: number; note: string; mode: "percent" | "index" | "level"; from: string | undefined },
): Projected | null {
  const dates = projected.flatMap((series) => series.points.map((point) => point.date)).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (!first || !last) return null;
  const base = `${(spec.from ?? first).slice(0, 7)}-01`;
  const end = `${last.slice(0, 7)}-01`;
  if (end < base) return null;
  let baseValue = 100;
  if (spec.mode === "level") {
    const anchor = projected[0]?.points.find((point) => point.date.slice(0, 7) === base.slice(0, 7) && point.value !== null);
    if (!anchor || anchor.value === null) return null;
    baseValue = anchor.value;
  }
  const points: Point[] = [];
  let date = base;
  while (date <= end) {
    const years = (monthIndex(date) - monthIndex(base)) / 12;
    const grown = (1 + spec.rate) ** years;
    const value = spec.mode === "percent" ? (grown - 1) * 100 : spec.mode === "index" ? 100 * grown : baseValue * grown;
    points.push({ date, value, note: spec.note });
    date = addMonths(date, 1);
  }
  return { id: spec.id, label: spec.label, frequency: "monthly", collapsedFrom: "", points };
}

function project(seriesList: Series[], options: ChartOptions): Projected[] {
  const mode = options.transform ?? "level";
  const from = options.from;
  if (options.overlay && mode === "index100") {
    return seriesList.map((series) => ({
      id: series.id,
      label: series.title,
      frequency: series.frequency,
      collapsedFrom: "",
      points: ownIndex(series, from),
    }));
  }
  const aligned = options.keepFrequency
    ? seriesList.map((series) => ({ series, collapsedFrom: "" as const }))
    : alignSparseWithMonthly(seriesList);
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
        : series.observations.map((observation) => ({ date: observation.date, value: observation.value, note: observation.note }));
    const windowed = from ? points.filter((point) => point.date >= from) : points;
    return {
      id: series.id,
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
  id: string;
  label: string;
  frequency: string;
  collapsedFrom: "" | "weekly" | "irregular";
  points: Point[];
}

function ownIndex(series: Series, from: string | undefined): Point[] {
  const base = firstPublished(series, from);
  if (!base) return [];
  return series.observations
    .filter((observation) => observation.date >= base.date)
    .map((observation) => ({
      date: observation.date,
      value: observation.value === null ? null : (observation.value / base.value) * 100,
      note: observation.note,
    }));
}

function alignSparseWithMonthly(seriesList: Series[]): { series: Series; collapsedFrom: "" | "weekly" | "irregular" }[] {
  const hasMonthly = seriesList.some((series) => series.frequency === "monthly");
  return seriesList.map((series) => {
    if (!hasMonthly || (series.frequency !== "weekly" && series.frequency !== "irregular")) {
      return { series, collapsedFrom: "" };
    }
    return {
      collapsedFrom: series.frequency,
      series: { ...series, frequency: "monthly", observations: lastPublishedWeekByMonth(series.observations, series.frequency) },
    };
  });
}

function lastPublishedWeekByMonth(observations: Series["observations"], frequency: string): Series["observations"] {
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
      const note = chosen
        ? [chosen.note, `Last published ${frequency} observation: ${chosen.date}`].filter(Boolean).join(". ")
        : undefined;
      return { date, value: chosen ? chosen.value : null, provenance: chosen?.provenance ?? "source", note };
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
      return { date: observation.date, value: null, note: observation.note };
    }
    return { date: observation.date, value: (observation.value / base - 1) * 100, note: observation.note };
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
      return { date: observation.date, value: null, note: observation.note };
    }
    return { date: observation.date, value: (observation.value / base - 1) * 100, note: observation.note };
  });
}

function rebaseTogether(seriesList: Projected[]): Projected[] {
  const dates = [...new Set(seriesList.flatMap((series) => series.points.map((point) => point.date)))].sort();
  const maps = seriesList.map((series) => new Map(series.points.map((point) => [point.date, point])));
  const baseDate = dates.find((date) => maps.every((values) => {
    const point = values.get(date);
    return point !== undefined && point.value !== null && point.value !== 0;
  }));
  if (!baseDate) {
    return seriesList.map((series) => ({ ...series, points: series.points.map((point) => ({ date: point.date, value: null, note: point.note })) }));
  }
  return seriesList.map((series, index) => {
    const values = maps[index];
    const base = values.get(baseDate)?.value;
    return {
      ...series,
      points: dates.map((date) => {
        const point = values.get(date);
        const value = point?.value;
        if (date < baseDate || value === undefined || value === null || base === undefined || base === null || base === 0) {
          return { date, value: null, note: point?.note };
        }
        return { date, value: (value / base) * 100, note: point?.note };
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

function describe(projected: Projected[], transform: ChartOptions["transform"], scale: "linear" | "log", overlay: boolean, keepFrequency = false): string {
  const sentences: string[] = [];
  if (scale === "log") sentences.push("Log scale. Non-positive values are omitted.");
  if (overlay && transform === "index100") sentences.push("Indexed to 100 at each series' own published base.");
  if (keepFrequency && projected.some((series) => series.frequency === "weekly") && projected.some((series) => series.frequency === "monthly")) {
    sentences.push("Weekly points are each published week, not a monthly average.");
  }
  if (projected.some((series) => series.collapsedFrom === "weekly")) {
    sentences.push("A weekly series drawn with a monthly series uses the last published weekly value in each month. Weeks are not averaged.");
  }
  if (projected.some((series) => series.collapsedFrom === "irregular")) {
    sentences.push("An irregular series drawn with a monthly series uses the last published value in each month. Values are not averaged.");
  }
  if (transform === "index100" && !overlay) sentences.push("Indexed to 100 at the first published value in the window.");
  if (transform === "yoy" && projected.some((series) => series.frequency === "weekly")) {
    sentences.push("52-week percent change from the published value 364 days earlier. A missing week is omitted, not estimated.");
  } else if (transform === "yoy") {
    sentences.push("12-month percent change from published values. A missing month is omitted, not estimated.");
  }
  if (transform === "mom") sentences.push("1-month percent change from adjacent published values. A missing month is omitted, not estimated.");
  for (const series of projected) {
    const latest = [...series.points].reverse().find((point) => point.value !== null);
    const blanks = series.points.filter((point) => point.value === null);
    const latestText = latest?.value !== undefined && latest.value !== null
      ? `latest plotted value ${formatPlotted(latest.value)} (${formatPointDate(latest.date, series.frequency)})`
      : "latest plotted value none";
    const blankText = gapSentence(blanks, series.frequency);
    sentences.push(blankText ? `${series.label}: ${latestText}. ${blankText}` : `${series.label}: ${latestText}.`);
  }
  return sentences.join(" ");
}

function gapSentence(blanks: { date: string; note?: string }[], frequency: string): string {
  if (blanks.length === 0) return "";
  const noted = blanks.filter((point) => point.note?.trim());
  if (noted.length > 0) {
    return noted
      .slice(0, 8)
      .map((point) => `${formatPointDate(point.date, frequency)}: ${point.note?.trim()}`)
      .join(". ") + ".";
  }
  const labels = blanks.slice(0, 8).map((point) => formatPointDate(point.date, frequency));
  return `${labels.join(", ")}: no published value.`;
}

function formatPointDate(date: string, frequency: string): string {
  return formatPeriod(date, frequency);
}

function maxGapMonths(frequency: string): number {
  if (frequency === "monthly") return 1;
  if (frequency === "quarterly") return 3;
  if (frequency === "annual") return 12;
  return Number.POSITIVE_INFINITY;
}

function domain(values: number[], scale: "linear" | "log"): { min: number; max: number } {
  if (scale === "log") {
    const positive = values.filter((value) => value > 0);
    const min = Math.min(...positive);
    const max = Math.max(...positive);
    if (min === max) {
      return { min: min / 2, max: max * 2 };
    }
    const logMin = Math.log10(min);
    const logMax = Math.log10(max);
    const pad = (logMax - logMin) * 0.08;
    return { min: 10 ** (logMin - pad), max: 10 ** (logMax + pad) };
  }
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    return { min: min - pad, max: max + pad };
  }
  const pad = (max - min) * 0.08;
  return { min: min - pad, max: max + pad };
}

function rangeTicks(min: number, max: number, count: number): number[] {
  const ticks = niceTicks(min, max, count);
  const span = max - min;
  if (!(span > 0) || ticks.length === 0) return ticks;
  if (ticks[0] > min + span * 0.12) ticks.unshift(min);
  if (ticks[ticks.length - 1] < max - span * 0.12) ticks.push(max);
  return ticks;
}

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const step = niceStep(span / Math.max(count - 1, 1));
  const start = Math.ceil((min - step * 1e-6) / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 1e-6; value += step) {
    const rounded = Math.round(value / step) * step;
    if (rounded >= min - step * 0.01 && rounded <= max + step * 0.01) ticks.push(rounded);
  }
  return ticks.length >= 2 ? ticks : [min, max];
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

function logTicks(min: number, max: number): number[] {
  const start = Math.ceil(Math.log10(min) - 1e-9);
  const end = Math.floor(Math.log10(max) + 1e-9);
  const ticks: number[] = [];
  for (let power = start; power <= end; power += 1) ticks.push(10 ** power);
  if (ticks.length >= 2) return ticks;
  return [min, max];
}

function dollarLabel(value: number): string {
  const cents = Math.round(value * 100) / 100;
  if (Math.abs(cents) >= 1 && Math.abs(cents - Math.round(cents)) < 1e-9) return `$${Math.round(cents)}`;
  return `$${cents.toFixed(2)}`;
}

function formatTick(value: number, scale: "linear" | "log"): string {
  if (scale === "log") {
    const abs = Math.abs(value);
    if (abs >= 100) return value.toFixed(0);
    if (abs >= 1) return String(Math.round(value * 10) / 10);
    return value.toPrecision(2).replace(/\.?0+$/, "");
  }
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) < 0.05) return String(rounded);
  const text = value.toFixed(1);
  return text === "-0.0" ? "0" : text.replace(/\.0$/, "");
}

function formatPlotted(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function dayNumber(date: string): number {
  return Math.floor(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000);
}

function shortLabel(value: string, max = 32): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

const MONTH_ABBREVIATIONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Upper bound on glyph width for this font stack, so ticks stay apart on a phone. */
const LABEL_EM = 0.64;
const LABEL_GAP = 6;
const VALUE_LABEL_GAP = 2;

function tickAnchor(x: number, text: string, fontSize: number, svgWidth: number): "start" | "middle" | "end" {
  const width = text.length * fontSize * LABEL_EM;
  if (x - width / 2 < 1) return "start";
  if (x + width / 2 > svgWidth - 1) return "end";
  return "middle";
}

function labelBox(x: number, text: string, fontSize: number, svgWidth: number): { left: number; right: number } {
  const width = text.length * fontSize * LABEL_EM;
  const anchor = tickAnchor(x, text, fontSize, svgWidth);
  if (anchor === "start") return { left: x, right: x + width };
  if (anchor === "end") return { left: x - width, right: x };
  return { left: x - width / 2, right: x + width / 2 };
}

function indexesFit(indexes: readonly number[], labels: readonly string[], xs: readonly number[], fontSize: number, svgWidth: number, gap: number): boolean {
  const boxes = indexes.map((index) => labelBox(xs[index] ?? 0, labels[index] ?? "", fontSize, svgWidth));
  if (boxes.some((box) => box.left < 1 || box.right > svgWidth - 1)) return false;
  for (let i = 1; i < boxes.length; i += 1) {
    if (boxes[i].left < boxes[i - 1].right + gap) return false;
  }
  return true;
}

function yearTickIndexes(labels: readonly string[], xs: readonly number[], fontSize: number, svgWidth: number): number[] {
  const count = labels.length;
  if (count === 0) return [];
  const all = labels.map((_, index) => index);
  if (indexesFit(all, labels, xs, fontSize, svgWidth, LABEL_GAP)) return all;
  const maxWidth = Math.max(...labels.map((label) => label.length * fontSize * LABEL_EM));
  const spanPx = Math.max((xs[count - 1] ?? 0) - (xs[0] ?? 0), 1);
  const maxLabels = Math.max(2, Math.min(count, Math.floor(spanPx / (maxWidth + LABEL_GAP)) + 1));
  const raw = (count - 1) / Math.max(maxLabels - 1, 1);
  const steps = [1, 2, 5, 10, 20, 25, 50, 100];
  const step = steps.find((value) => value >= raw - 0.01) ?? 100;
  const grid: number[] = [];
  for (let index = 0; index < count; index += step) grid.push(index);
  const last = count - 1;
  const ordered = [last, ...grid.filter((index) => index !== last)];
  const kept: number[] = [];
  for (const index of ordered) {
    const next = [...kept, index].sort((left, right) => left - right);
    if (indexesFit(next, labels, xs, fontSize, svgWidth, LABEL_GAP)) kept.push(index);
  }
  return kept.sort((left, right) => left - right);
}

function valueLabelsFit(indexes: readonly number[], labels: readonly string[], xs: readonly number[], fontSize: number, svgWidth: number): boolean {
  const boxes = indexes.map((index) => labelBox(xs[index] ?? 0, labels[index] ?? "", fontSize, svgWidth));
  for (let i = 1; i < boxes.length; i += 1) {
    if (boxes[i].left < boxes[i - 1].right + VALUE_LABEL_GAP) return false;
  }
  return true;
}

function valueLabelLayout(labels: readonly string[], xs: readonly number[], svgWidth: number): { indexes: number[]; fontSize: number } {
  const sizes = labels.length <= 8 ? [11, 10, 9, 8] : [11];
  for (const fontSize of sizes) {
    const all = labels.map((_, index) => index);
    if (valueLabelsFit(all, labels, xs, fontSize, svgWidth)) return { indexes: all, fontSize };
  }
  return { indexes: [], fontSize: 11 };
}

interface AxisTick {
  date: string;
  label: string;
  slot: number;
}

interface PlacedTick {
  x: number;
  label: string;
  anchor: "start" | "middle" | "end";
}

function xAxisMarkup(
  minDate: string,
  maxDate: string,
  xOf: (date: string) => number,
  frame: { width: number; height: number; left: number; right: number; bottom: number },
  fontSize: number,
  frequency?: string,
): { markup: string; summary: string } {
  if (!minDate || !maxDate) return { markup: "", summary: "" };
  const placed = chooseXLabels(minDate, maxDate, xOf, frame.width, fontSize, frequency);
  const axisY = frame.height - frame.bottom;
  const labelY = axisY + fontSize + 4;
  const markup = placed
    .map((tick) => `<line class="x-tick" x1="${tick.x.toFixed(1)}" y1="${axisY.toFixed(1)}" x2="${tick.x.toFixed(1)}" y2="${(axisY + 5).toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="x-label" x="${tick.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${tick.anchor}" fill="${MUTED}" font-size="${fontSize}" font-family="${FONT}">${escapeXml(tick.label)}</text>`)
    .join("");
  return { markup, summary: placed.map((tick) => tick.label).join(", ") };
}

function quarterLabel(date: string): string {
  const quarter = Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1;
  return `${date.slice(0, 4)} Q${quarter}`;
}

function chooseXLabels(
  minDate: string,
  maxDate: string,
  xOf: (date: string) => number,
  svgWidth: number,
  fontSize: number,
  frequency?: string,
): PlacedTick[] {
  const spanMonths = monthIndex(maxDate) - monthIndex(minDate);
  const candidates = frequency === "quarterly"
    ? (spanMonths < 48 ? quarterTicks(minDate, maxDate) : yearTicks(minDate, maxDate).map((tick) => ({ ...tick, label: quarterLabel(tick.date) })))
    : spanMonths < 18 ? monthTicks(minDate, maxDate) : yearTicks(minDate, maxDate);
  const first = candidates[0];
  if (!first) return [];
  const yearly = /^\d{4}$/.test(first.label);
  const pool = ticksOnStep(candidates, labelStep(candidates, xOf, fontSize, yearly), yearly);
  const placed = layoutTicks(packTicks(pool, xOf, svgWidth, fontSize), xOf, svgWidth, fontSize);
  if (placed && placed.length > 0) return placed;
  return [{ x: Math.max(xOf(first.date), 1), label: first.label, anchor: "start" }];
}

function labelStep(candidates: AxisTick[], xOf: (date: string) => number, fontSize: number, yearly: boolean): number {
  const first = candidates[0];
  const last = candidates[candidates.length - 1];
  if (!first || !last || first.date === last.date) return 1;
  const spanPx = Math.max(Math.abs(xOf(last.date) - xOf(first.date)), 1);
  const pitch = first.label.length * fontSize * LABEL_EM + LABEL_GAP;
  const maxLabels = Math.max(2, Math.floor(spanPx / pitch) + 1);
  const raw = (last.slot - first.slot) / Math.max(maxLabels - 1, 1);
  const steps = yearly ? [1, 2, 5, 10, 20, 25, 50, 100] : [1, 2, 3, 4, 6, 12];
  return steps.find((step) => step >= raw - 0.01) ?? steps[steps.length - 1] ?? 1;
}

function ticksOnStep(candidates: AxisTick[], step: number, yearly: boolean): AxisTick[] {
  const grid = yearly
    ? candidates.filter((tick) => tick.slot % step === 0)
    : candidates.filter((_, index) => index % step === 0);
  const first = candidates[0];
  const last = candidates[candidates.length - 1];
  const pool = [...grid];
  if (first && !pool.some((tick) => tick.date === first.date)) pool.push(first);
  if (last && !pool.some((tick) => tick.date === last.date)) pool.push(last);
  const seen = new Set<string>();
  return pool.filter((tick) => {
    if (seen.has(tick.date)) return false;
    seen.add(tick.date);
    return true;
  });
}

function packTicks(pool: AxisTick[], xOf: (date: string) => number, svgWidth: number, fontSize: number): AxisTick[] {
  const last = pool[pool.length - 1];
  const chosen: AxisTick[] = [];
  if (last && layoutTicks([last], xOf, svgWidth, fontSize)) chosen.push(last);
  for (const tick of pool) {
    if (tick.date === last?.date) continue;
    if (layoutTicks([...chosen, tick], xOf, svgWidth, fontSize)) chosen.push(tick);
  }
  return chosen;
}

function quarterTicks(minDate: string, maxDate: string): AxisTick[] {
  const ticks: AxisTick[] = [];
  let cursor = periodStart(minDate, "quarterly");
  while (cursor.slice(0, 7) <= maxDate.slice(0, 7) && ticks.length < 48) {
    const date = cursor < minDate ? minDate : cursor > maxDate ? maxDate : cursor;
    ticks.push({ date, label: quarterLabel(date), slot: monthIndex(date) });
    cursor = addMonths(periodStart(cursor, "quarterly"), 3);
  }
  return ticks;
}

function yearTicks(minDate: string, maxDate: string): AxisTick[] {
  const startYear = Number(minDate.slice(0, 4));
  const endYear = Number(maxDate.slice(0, 4));
  const ticks: AxisTick[] = [];
  for (let year = startYear; year <= endYear; year += 1) {
    const january = `${year}-01-01`;
    if (january >= minDate && january <= maxDate) ticks.push({ date: january, label: String(year), slot: year });
    else if (year === startYear && monthIndex(`${year + 1}-01-01`) - monthIndex(minDate) > 3) {
      ticks.push({ date: minDate, label: String(year), slot: year });
    }
    else if (year === endYear && ticks.at(-1)?.slot !== year) ticks.push({ date: maxDate, label: String(year), slot: year });
  }
  return ticks;
}

function monthTicks(minDate: string, maxDate: string): AxisTick[] {
  const ticks: AxisTick[] = [];
  let monthStart = `${minDate.slice(0, 7)}-01`;
  while (monthStart.slice(0, 7) <= maxDate.slice(0, 7) && ticks.length < 40) {
    const date = monthStart < minDate ? minDate : monthStart > maxDate ? maxDate : monthStart;
    ticks.push({ date, label: `${MONTH_ABBREVIATIONS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`, slot: monthIndex(date) });
    monthStart = addMonths(monthStart, 1);
  }
  return ticks;
}

function layoutTicks(
  ticks: AxisTick[],
  xOf: (date: string) => number,
  svgWidth: number,
  fontSize: number,
): PlacedTick[] | null {
  const sorted = [...ticks].sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
  const boxes: { left: number; right: number; placed: PlacedTick }[] = [];
  for (const tick of sorted) {
    const width = tick.label.length * fontSize * LABEL_EM;
    const x = xOf(tick.date);
    let anchor: PlacedTick["anchor"] = "middle";
    let left = x - width / 2;
    let right = x + width / 2;
    if (left < 1) {
      anchor = "start";
      left = x;
      right = x + width;
    } else if (right > svgWidth - 1) {
      anchor = "end";
      right = x;
      left = x - width;
    }
    if (left < 1 || right > svgWidth - 1) return null;
    boxes.push({ left, right, placed: { x, label: tick.label, anchor } });
  }
  for (let index = 1; index < boxes.length; index += 1) {
    if (boxes[index].left < boxes[index - 1].right + LABEL_GAP) return null;
  }
  return boxes.map((box) => box.placed);
}

function eventMarkup(
  events: readonly { date: string; label: string }[],
  xOf: (date: string) => number,
  frame: { width: number; height: number; left: number; right: number; top: number; bottom: number },
  minDate: string,
  maxDate: string,
): string {
  if (!minDate || !maxDate) return "";
  const placed = placeEventLabels(events, xOf, frame, minDate, maxDate);
  if (placed.length === 0) return "";
  const axisY = frame.height - frame.bottom;
  return placed.map((item) => {
    const mark = `<line class="event-mark" x1="${item.x.toFixed(1)}" y1="${frame.top.toFixed(1)}" x2="${item.x.toFixed(1)}" y2="${axisY.toFixed(1)}" stroke="${MUTED}" stroke-width="1.25" stroke-dasharray="2 5" pointer-events="none"/>`;
    if (item.hidden || !item.label) return mark;
    const leader = item.y + 2 < frame.top
      ? `<line class="event-leader" x1="${item.x.toFixed(1)}" y1="${(item.y + 2).toFixed(1)}" x2="${item.x.toFixed(1)}" y2="${frame.top.toFixed(1)}" stroke="${MUTED}" stroke-width="1" pointer-events="none"/>`
      : "";
    return `${mark}${leader}<text class="event-label" x="${item.x.toFixed(1)}" y="${item.y.toFixed(1)}" text-anchor="${item.anchor}" fill="${MUTED}" font-size="11" font-weight="700" font-family="${FONT}">${escapeXml(item.label)}</text>`;
  }).join("");
}

function svgShell(
  frame: { width: number; height: number; top?: number; bottom?: number },
  title: string,
  description: string,
  body: string,
): string {
  const plotTop = frame.top;
  const plotBottom = frame.bottom !== undefined ? frame.height - frame.bottom : undefined;
  const plotAttrs = plotTop !== undefined && plotBottom !== undefined
    ? ` data-plot-top="${plotTop}" data-plot-bottom="${plotBottom}"`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img" aria-label="${escapeXml(`${title}. ${description}`)}"${plotAttrs}><title>${escapeXml(title)}</title><desc>${escapeXml(description)}</desc>${body}</svg>`;
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
