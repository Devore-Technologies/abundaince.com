/** Build-time 1600×900 Price Board share cards from published series files. */

import { existsSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import {
  firstPublished,
  lastPublished,
  matchingCpi,
  publishedBase,
} from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { formatMonth, formatPeriod, monthIndex } from "../schema/index.ts";
import {
  BOARD_IDS,
  UNIT_PHRASE,
  boardItemName,
  boardRows,
  formatBoardMoney,
  isIndexUnits,
  type BoardRow,
} from "../templates/board.ts";
import {
  DEFAULT_RANGE,
  alignedItemCpi,
  formatSignedPercent,
  isRateSeries,
} from "../templates/board-range.ts";
import { headlineCpiAnnuals } from "../templates/cpi-annual.ts";
import { formatMagnitude, HERO_LLM_ID } from "../templates/stats.ts";
import {
  ABUNDANCE,
  CARD,
  HAIRLINE,
  INK,
  MUTED,
  PAPER,
  SCARCITY,
  WORDMARK_INK,
  markSvg,
} from "./mark.ts";
import { pngSize } from "./og.ts";

/** 16:9 so a single image sits uncropped in the X feed. */
export const SHARE_WIDTH = 1600;
export const SHARE_HEIGHT = 900;
export const SHARE_DIR = "share";

const CPI_LINE = "#5c6770";
const GRID = "#e6e5e0";
const PAD = 56;
const FONT_SANS_FILES = [
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
];
const FONT_MONO_FILES = [
  "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
];
const FONT_SANS = existsSync(FONT_SANS_FILES[0]) ? "Liberation Sans" : "DejaVu Sans";
const FONT_MONO = existsSync(FONT_MONO_FILES[0]) ? "Liberation Mono" : "DejaVu Sans Mono";
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface TextBox {
  id: string;
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface SharePoint {
  date: string;
  value: number | null;
}

export interface ShareCardModel {
  id: string;
  name: string;
  title: string;
  headline: string;
  changeLine: string;
  cpiLine: string;
  windowLine: string;
  unitsLine: string;
  sourceLine: string;
  updatedLine: string;
  cpiWindowNote: string;
  gapNote: string;
  creditLine: string;
  startDate: string;
  endDate: string;
  startValue: number;
  endValue: number;
  percent: number | null;
  cpiPercent: number | null;
  cpiStartDate: string;
  cpiEndDate: string;
  index: boolean;
  rate: boolean;
  cheaper: boolean;
  itemPoints: SharePoint[];
  cpiPoints: SharePoint[];
}

export function shareImagePath(id: string): string {
  return `${SHARE_DIR}/${id}.png`;
}

export function shareImageUrl(id: string): string {
  return `/${shareImagePath(id)}`;
}

export function shareFontFiles(): string[] {
  return [...FONT_SANS_FILES, ...FONT_MONO_FILES].filter((file) => existsSync(file));
}

export function textWidth(text: string, fontSize: number, mono = false): number {
  if (mono) return text.length * fontSize * 0.62;
  let width = 0;
  for (const char of text) {
    if (char === " ") width += 0.28;
    else if ("iljtfrI.,:;'|!".includes(char)) width += 0.34;
    else if ("mwMW@%".includes(char)) width += 0.82;
    else if ("ABCDEFGHKNOPQRSUVXYZ".includes(char)) width += 0.68;
    else if ("0123456789$+−▲▼".includes(char)) width += 0.58;
    else width += 0.54;
  }
  return width * fontSize;
}

export function wrapText(text: string, maxWidth: number, fontSize: number, mono = false): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  const pushWord = (word: string) => {
    if (textWidth(word, fontSize, mono) <= maxWidth) {
      current = word;
      return;
    }
    let chunk = "";
    for (const char of word) {
      const next = chunk + char;
      if (chunk && textWidth(next, fontSize, mono) > maxWidth) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  };
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (!current || textWidth(next, fontSize, mono) <= maxWidth) current = next;
    else {
      lines.push(current);
      pushWord(word);
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function shareCards(series: readonly Series[]): ShareCardModel[] {
  const byId = new Map(series.map((item) => [item.id, item]));
  const cpi = byId.get("cpi-u-headline");
  if (!cpi || cpi.status !== "available") return [];
  return boardRows(byId).flatMap((row) => {
    const card = shareCardModel(row, cpi);
    return card ? [card] : [];
  });
}

export function shareCardModel(row: BoardRow, cpi: Series): ShareCardModel | null {
  const rate = isRateSeries(row.series);
  const aligned = alignedItemCpi(row.series, cpi, row.from, headlineCpiAnnuals());
  const chart = shareChartPoints(row.series, cpi, row.from);
  if (!chart) return null;
  const cheaper = row.change.percent < 0;
  const arrow = cheaper ? "▼" : "▲";
  const signed = formatSignedPercent(row.change.percent);
  const startWhen = formatWindowDate(row.change.startDate, row.series.frequency);
  const endWhen = formatWindowDate(row.change.endDate, row.series.frequency);
  const unitPhrase = UNIT_PHRASE[row.id] ?? unitFromUnits(row.series.units);
  const headline = rate
    ? `${row.name} ${formatBoardMoney(row.change.end)}${unitPhrase ? ` ${unitPhrase}` : ""}`
    : row.index
      ? `${row.name} prices ${cheaper ? "down" : "up"} ${formatMagnitude(row.change.percent)} since ${startWhen}`
      : `${row.name} ${formatBoardMoney(row.change.start)} to ${formatBoardMoney(row.change.end)}${unitPhrase ? ` ${unitPhrase}` : ""}`;
  const changeLine = rate
    ? `${formatBoardMoney(row.change.start)} in ${startWhen}, now ${formatBoardMoney(row.change.end)}`
    : `${arrow} ${signed} ${cheaper ? "down" : "up"} since ${startWhen}`;
  const cpiPercent = aligned?.cpiPercent ?? null;
  const cpiCheaper = (cpiPercent ?? 0) < 0;
  const cpiLine = cpiPercent === null
    ? "Overall prices (CPI): no matching published month"
    : `Overall prices (CPI) ${cpiCheaper ? "▼" : "▲"} ${formatSignedPercent(cpiPercent)} ${cpiCheaper ? "down" : "up"}`;
  const cpiStartDate = aligned?.startDate ?? chart.cpiStartDate;
  const cpiEndDate = aligned?.endDate ?? chart.cpiEndDate;
  const sameEnd = Boolean(cpiEndDate) && row.change.endDate.slice(0, 7) === cpiEndDate.slice(0, 7);
  const cpiWindowNote = sameEnd || !cpiEndDate
    ? ""
    : `${row.name} ends ${endWhen}. Overall prices (CPI) end ${formatWindowDate(cpiEndDate, cpi.frequency)}.`;
  return {
    id: row.id,
    name: row.name,
    title: row.series.title,
    headline,
    changeLine,
    cpiLine,
    windowLine: `${startWhen} to ${endWhen}`,
    unitsLine: plainUnits(row.series),
    sourceLine: `Source: ${row.series.source_org}. Overall prices: U.S. Bureau of Labor Statistics CPI-U.`,
    updatedLine: `Updated ${formatShortDate(row.series.last_updated)}.`,
    cpiWindowNote,
    gapNote: lapseNote(row.series, cpi),
    creditLine: creditLine(row.series),
    startDate: row.change.startDate,
    endDate: row.change.endDate,
    startValue: row.change.start,
    endValue: row.change.end,
    percent: rate ? null : row.change.percent,
    cpiPercent,
    cpiStartDate,
    cpiEndDate,
    index: row.index,
    rate,
    cheaper,
    itemPoints: chart.itemPoints,
    cpiPoints: chart.cpiPoints,
  };
}

export function shareChartPoints(
  item: Series,
  cpi: Series,
  from: string,
): { itemPoints: SharePoint[]; cpiPoints: SharePoint[]; cpiStartDate: string; cpiEndDate: string } | null {
  const itemBase = firstPublished(item, from);
  const itemLast = lastPublished(item);
  if (!itemBase || !itemLast || itemBase.value === 0) return null;
  const cpiMatched = matchingCpi(cpi, item.frequency, headlineCpiAnnuals());
  const lastPeriod = periodStart(itemLast.date, item.frequency);
  const cpiWindow = {
    ...cpiMatched,
    observations: cpiMatched.observations.filter((observation) => periodStart(observation.date, item.frequency) <= lastPeriod),
  };
  const cpiBase = publishedBase(cpiWindow, periodStart(itemBase.date, item.frequency))
    ?? firstPublished(cpiWindow, itemBase.date);
  if (!cpiBase || cpiBase.value === 0) return null;
  const itemPoints = item.observations
    .filter((observation) => observation.date >= itemBase.date)
    .map((observation) => ({
      date: observation.date,
      value: observation.value === null ? null : (observation.value / itemBase.value - 1) * 100,
    }));
  const cpiPoints = cpiWindow.observations
    .filter((observation) => observation.date >= cpiBase.date)
    .map((observation) => ({
      date: observation.date,
      value: observation.value === null ? null : (observation.value / cpiBase.value - 1) * 100,
    }));
  const cpiLast = [...cpiPoints].reverse().find((point) => point.value !== null);
  return {
    itemPoints,
    cpiPoints,
    cpiStartDate: cpiBase.date,
    cpiEndDate: cpiLast?.date ?? cpiBase.date,
  };
}

export function renderShareSvg(card: ShareCardModel): { svg: string; boxes: TextBox[] } {
  const boxes: TextBox[] = [];
  const mark = markSvg({ xmlns: false }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const contentWidth = SHARE_WIDTH - PAD * 2;
  const headlineLines = wrapText(card.headline, contentWidth, 44);
  const titleLines = card.title !== card.name ? wrapText(card.title, contentWidth, 22) : [];
  let y = 118;
  const headlineMarkup = headlineLines.map((line, index) => {
    const top = y + index * 52;
    boxes.push(boxAt("headline", line, PAD, top, 44));
    return `<text x="${PAD}" y="${top}" font-family="${FONT_SANS}, sans-serif" font-size="44" font-weight="700" fill="${INK}">${escapeXml(line)}</text>`;
  }).join("");
  y += headlineLines.length * 52 + 8;
  const titleMarkup = titleLines.map((line, index) => {
    const top = y + index * 28;
    boxes.push(boxAt("title", line, PAD, top, 22));
    return `<text x="${PAD}" y="${top}" font-family="${FONT_SANS}, sans-serif" font-size="22" font-weight="500" fill="${MUTED}">${escapeXml(line)}</text>`;
  }).join("");
  y += titleLines.length * 28 + (titleLines.length ? 10 : 0);
  const changeColor = card.rate ? INK : card.cheaper ? ABUNDANCE : SCARCITY;
  const changeY = y + 28;
  boxes.push(boxAt("change", card.changeLine, PAD, changeY, 28));
  const changeMarkup = `<text x="${PAD}" y="${changeY}" font-family="${FONT_SANS}, sans-serif" font-size="28" font-weight="700" fill="${changeColor}">${escapeXml(card.changeLine)}</text>`;
  const cpiY = changeY + 36;
  boxes.push(boxAt("cpi", card.cpiLine, PAD, cpiY, 24));
  const cpiMarkup = `<text x="${PAD}" y="${cpiY}" font-family="${FONT_SANS}, sans-serif" font-size="24" font-weight="600" fill="${CPI_LINE}">${escapeXml(card.cpiLine)}</text>`;
  const footerLines = [
    card.windowLine,
    card.unitsLine,
    card.sourceLine,
    card.updatedLine,
    card.cpiWindowNote,
    card.gapNote,
    card.creditLine,
  ].filter(Boolean);
  const wrappedFooter = footerLines.flatMap((line) => wrapText(line, contentWidth, 18, true));
  const footerBlock = wrappedFooter.length * 22;
  const chartTop = cpiY + 24;
  const footerTop = SHARE_HEIGHT - 36 - footerBlock;
  const chartHeight = Math.max(280, footerTop - 20 - chartTop);
  const chart = drawShareChart(card, PAD, chartTop, contentWidth, chartHeight);
  const footerMarkup = wrappedFooter.map((line, index) => {
    const top = footerTop + index * 22;
    boxes.push(boxAt(`footer-${index}`, line, PAD, top, 18, true));
    return `<text x="${PAD}" y="${top}" font-family="${FONT_MONO}, monospace" font-size="18" fill="${MUTED}">${escapeXml(line)}</text>`;
  }).join("");
  boxes.push(boxAt("site", "abundaince.com", SHARE_WIDTH - PAD, 58, 22, false, "end"));
  boxes.push(boxAt("wordmark", "abundAInce", 112, 60, 30));

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}" viewBox="0 0 ${SHARE_WIDTH} ${SHARE_HEIGHT}">
  <rect width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}" fill="${PAPER}"/>
  <svg x="${PAD}" y="28" width="44" height="44" viewBox="0 0 32 32">${mark}</svg>
  <text x="112" y="60" font-family="${FONT_SANS}, sans-serif" font-size="30" font-weight="700" letter-spacing="-0.03em">
    <tspan fill="${WORDMARK_INK}">abund</tspan><tspan fill="${ABUNDANCE}">AI</tspan><tspan fill="${WORDMARK_INK}">nce</tspan>
  </text>
  <text x="${SHARE_WIDTH - PAD}" y="58" text-anchor="end" font-family="${FONT_SANS}, sans-serif" font-size="22" font-weight="500" fill="${MUTED}">abundaince.com</text>
  ${headlineMarkup}
  ${titleMarkup}
  ${changeMarkup}
  ${cpiMarkup}
  ${chart}
  ${footerMarkup}
</svg>
`;
  return { svg, boxes };
}

export function renderSharePng(card: ShareCardModel): Buffer {
  const fontFiles = shareFontFiles();
  if (fontFiles.length === 0) {
    throw new Error("share card fonts missing: need Liberation or DejaVu");
  }
  const { svg } = renderShareSvg(card);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" },
    background: PAPER,
    font: {
      fontFiles,
      loadSystemFonts: true,
      defaultFontFamily: FONT_SANS,
      sansSerifFamily: FONT_SANS,
      monospaceFamily: FONT_MONO,
    },
  });
  const png = Buffer.from(resvg.render().asPng());
  const size = pngSize(png);
  if (size.width !== SHARE_WIDTH || size.height !== SHARE_HEIGHT) {
    throw new Error(`share/${card.id}.png is ${size.width}x${size.height}, expected ${SHARE_WIDTH}x${SHARE_HEIGHT}`);
  }
  return png;
}

export function renderSharePngs(series: readonly Series[]): { id: string; path: string; png: Buffer; card: ShareCardModel }[] {
  return shareCards(series).map((card) => ({
    id: card.id,
    path: shareImagePath(card.id),
    png: renderSharePng(card),
    card,
  }));
}

export function boxesCollide(left: TextBox, right: TextBox, gap = 2): boolean {
  return left.left < right.right - gap
    && left.right > right.left + gap
    && left.top < right.bottom - gap
    && left.bottom > right.top + gap;
}

export function boardShareIds(): readonly string[] {
  return BOARD_IDS;
}

function drawShareChart(card: ShareCardModel, x: number, y: number, width: number, height: number): string {
  const left = 78;
  const right = 168;
  const top = 28;
  const bottom = 48;
  const plotLeft = x + left;
  const plotRight = x + width - right;
  const plotTop = y + top;
  const plotBottom = y + height - bottom;
  const dates = [...card.itemPoints, ...card.cpiPoints].map((point) => point.date).sort();
  const minDate = dates[0] ?? card.startDate;
  const maxDate = dates.at(-1) ?? card.endDate;
  const values = [...card.itemPoints, ...card.cpiPoints].flatMap((point) => (point.value === null ? [] : [point.value]));
  values.push(0);
  let yMin = Math.min(...values);
  let yMax = Math.max(...values);
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  const pad = (yMax - yMin) * 0.08;
  yMin -= pad;
  yMax += pad;
  const ticks = niceTicks(yMin, yMax);
  const xOf = (date: string) => {
    const span = Math.max(dayNumber(maxDate) - dayNumber(minDate), 1);
    return plotLeft + ((dayNumber(date) - dayNumber(minDate)) / span) * (plotRight - plotLeft);
  };
  const yOf = (value: number) => plotTop + ((yMax - value) / (yMax - yMin)) * (plotBottom - plotTop);
  const grid = ticks.map((tick) => {
    const gy = yOf(tick);
    const label = `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`;
    return `<line x1="${plotLeft}" y1="${gy.toFixed(1)}" x2="${plotRight}" y2="${gy.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text x="${plotLeft - 10}" y="${(gy + 6).toFixed(1)}" text-anchor="end" font-family="${FONT_SANS}, sans-serif" font-size="18" fill="${MUTED}">${escapeXml(label)}</text>`;
  }).join("");
  const itemColor = card.cheaper ? ABUNDANCE : SCARCITY;
  const itemPath = strokeSeries(card.itemPoints, xOf, yOf, itemColor, 4, "", card.id === HERO_LLM_ID ? "irregular" : "monthly");
  const cpiPath = strokeSeries(card.cpiPoints, xOf, yOf, CPI_LINE, 2.4, "10 7", "monthly");
  const itemLast = [...card.itemPoints].reverse().find((point) => point.value !== null);
  const cpiLast = [...card.cpiPoints].reverse().find((point) => point.value !== null);
  const labels = [
    itemLast && itemLast.value !== null
      ? { y: yOf(itemLast.value), color: itemColor, text: `${shortName(card.name)} ${formatSignedPercent(itemLast.value)}` }
      : null,
    cpiLast && cpiLast.value !== null
      ? { y: yOf(cpiLast.value), color: CPI_LINE, text: `CPI ${formatSignedPercent(cpiLast.value)}` }
      : null,
  ].filter((item): item is { y: number; color: string; text: string } => item !== null);
  labels.sort((a, b) => a.y - b.y);
  for (let index = 1; index < labels.length; index += 1) {
    const prev = labels[index - 1];
    const current = labels[index];
    if (prev && current && current.y - prev.y < 26) current.y = prev.y + 26;
  }
  const labelMarkup = labels.map((item) => (
    `<text x="${plotRight + 12}" y="${(item.y + 6).toFixed(1)}" font-family="${FONT_SANS}, sans-serif" font-size="20" font-weight="700" fill="${item.color}">${escapeXml(item.text)}</text>`
  )).join("");
  const years = yearTicks(minDate, maxDate);
  const placedYears: { year: number; x: number }[] = [];
  for (const year of years) {
    const raw = `${year}-01-01`;
    const date = raw < minDate ? minDate : raw > maxDate ? maxDate : raw;
    const x = Math.min(Math.max(xOf(date), plotLeft + 18), plotRight - 18);
    const prev = placedYears.at(-1);
    if (prev && x - prev.x < 52 && year !== years.at(-1)) continue;
    if (prev && x - prev.x < 52 && year === years.at(-1)) placedYears.pop();
    placedYears.push({ year, x });
  }
  const yearMarkup = placedYears.map((item) => (
    `<text x="${item.x.toFixed(1)}" y="${plotBottom + 28}" text-anchor="middle" font-family="${FONT_SANS}, sans-serif" font-size="18" fill="${MUTED}">${item.year}</text>`
  )).join("");
  const zero = yMin < 0 && yMax > 0
    ? `<line x1="${plotLeft}" y1="${yOf(0).toFixed(1)}" x2="${plotRight}" y2="${yOf(0).toFixed(1)}" stroke="${MUTED}" stroke-width="1.5" stroke-dasharray="4 5"/>`
    : "";
  const legendY = y + 8;
  const legend = `<line x1="${plotLeft}" y1="${legendY}" x2="${plotLeft + 36}" y2="${legendY}" stroke="${itemColor}" stroke-width="4" stroke-linecap="round"/><text x="${plotLeft + 46}" y="${legendY + 6}" font-family="${FONT_SANS}, sans-serif" font-size="20" fill="${INK}">${escapeXml(card.name)}</text>
    <line x1="${plotLeft + 280}" y1="${legendY}" x2="${plotLeft + 316}" y2="${legendY}" stroke="${CPI_LINE}" stroke-width="3" stroke-dasharray="10 7" stroke-linecap="round"/><text x="${plotLeft + 326}" y="${legendY + 6}" font-family="${FONT_SANS}, sans-serif" font-size="20" fill="${INK}">Overall prices (CPI)</text>`;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12" fill="${CARD}" stroke="${HAIRLINE}"/>
    ${legend}
    <line x1="${plotLeft}" y1="${plotTop}" x2="${plotLeft}" y2="${plotBottom}" stroke="${GRID}"/>
    <line x1="${plotLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="${GRID}"/>
    ${grid}${zero}${cpiPath}${itemPath}${labelMarkup}${yearMarkup}`;
}

function strokeSeries(
  points: readonly SharePoint[],
  xOf: (date: string) => number,
  yOf: (value: number) => number,
  color: string,
  width: number,
  dash: string,
  frequency: string,
): string {
  const maxGap = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : frequency === "annual" ? 12 : Number.POSITIVE_INFINITY;
  const runs: { date: string; value: number }[][] = [];
  let current: { date: string; value: number }[] = [];
  let previous: string | null = null;
  const flush = () => {
    if (current.length) runs.push(current);
    current = [];
  };
  for (const point of points) {
    const gap = previous !== null && monthIndex(point.date) - monthIndex(previous) > maxGap;
    if (point.value === null || gap) flush();
    if (point.value !== null) current.push({ date: point.date, value: point.value });
    previous = point.date;
  }
  flush();
  const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
  return runs.map((segment) => {
    if (segment.length === 1) {
      const point = segment[0];
      if (!point) return "";
      return `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="4" fill="${color}"/>`;
    }
    const commands = segment.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
    const dots = frequency === "irregular"
      ? segment.map((point) => `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="4.5" fill="${color}"/>`).join("")
      : "";
    return `<path d="${commands}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dashAttr}/>${dots}`;
  }).join("");
}

function niceTicks(min: number, max: number): number[] {
  const span = max - min;
  if (!(span > 0)) return [0];
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
  const start = Math.ceil((min - step * 1e-6) / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 1e-6; value += step) {
    ticks.push(Math.round(value / step) * step);
  }
  if (!ticks.includes(0) && min < 0 && max > 0) ticks.push(0);
  return ticks.sort((a, b) => a - b);
}

function yearTicks(minDate: string, maxDate: string): number[] {
  const start = Number(minDate.slice(0, 4));
  const end = Number(maxDate.slice(0, 4));
  const years: number[] = [];
  for (let year = start; year <= end; year += 1) years.push(year);
  if (years.length <= 8) return years;
  const step = years.length > 16 ? 5 : 2;
  return years.filter((year, index) => index === 0 || index === years.length - 1 || year % step === 0);
}

function boxAt(
  id: string,
  text: string,
  x: number,
  baseline: number,
  fontSize: number,
  mono = false,
  anchor: "start" | "end" = "start",
): TextBox {
  const width = textWidth(text, fontSize, mono);
  const left = anchor === "end" ? x - width : x;
  return {
    id,
    text,
    left,
    right: left + width,
    top: baseline - fontSize,
    bottom: baseline + fontSize * 0.25,
  };
}

function shortName(name: string): string {
  if (/ground beef/i.test(name)) return "Beef";
  if (/ai tokens/i.test(name)) return "Tokens";
  if (/mortgage/i.test(name)) return "Mortgage";
  if (/new-home/i.test(name)) return "Homes";
  const first = name.trim().split(/\s+/)[0] ?? name;
  return first.length <= 12 ? first : first.slice(0, 10);
}

function plainUnits(series: Series): string {
  if (/\$\/year/i.test(series.units)) return "U.S. dollars a year";
  if (UNIT_PHRASE[series.id]) return capitalize(UNIT_PHRASE[series.id]);
  if (isIndexUnits(series.units)) return "Price index";
  if (/dollar|usd/i.test(series.units)) return "U.S. dollars";
  return series.units;
}

function unitFromUnits(units: string): string {
  if (/per\s+gallon/i.test(units)) return "a gallon";
  if (/per\s+month/i.test(units)) return "a month";
  if (/per\s+1m\s+tokens/i.test(units)) return "per 1M tokens";
  if (/\$\/year/i.test(units)) return "a year";
  return "";
}

function lapseNote(series: Series, cpi: Series): string {
  const own = series.observations.find((observation) => observation.date.startsWith("2025-10") && observation.value === null);
  if (!own) return "";
  const noted = own.note?.trim()
    || cpi.observations.find((observation) => observation.date.startsWith("2025-10") && observation.note)?.note?.trim()
    || "Data unavailable due to the 2025 lapse in appropriations";
  return `October 2025: ${noted}.`;
}

function creditLine(series: Series): string {
  if (/epoch ai/i.test(series.source_org) || /creativecommons.org\/licenses\/by\/4.0/i.test(series.method_notes)) {
    return "Credit Epoch AI, CC BY 4.0.";
  }
  return "";
}

function formatWindowDate(date: string, frequency: string): string {
  if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") {
    const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
    const day = Number(date.slice(8, 10));
    return Number.isFinite(day) ? `${month} ${day}, ${date.slice(0, 4)}` : formatMonth(date);
  }
  return formatPeriod(date, frequency);
}

function formatShortDate(date: string): string {
  if (!date) return "";
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  const day = Number(date.slice(8, 10));
  if (!Number.isFinite(day) || date.length < 10) return `${month} ${date.slice(0, 4)}`;
  return `${month} ${day}, ${date.slice(0, 4)}`;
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

function dayNumber(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86400000;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export { DEFAULT_RANGE, boardItemName };
