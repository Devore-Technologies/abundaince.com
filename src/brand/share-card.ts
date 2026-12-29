/** Build-time 4:5 Price Board share cards from published series files. */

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
  isRateSeries,
} from "../templates/board-range.ts";
import { headlineCpiAnnuals } from "../templates/cpi-annual.ts";
import { changeSince, formatMagnitude, HERO_LLM_ID } from "../templates/stats.ts";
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

/** 4:5 so the card stays readable when X scales it to about 400px wide. */
export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 1500;
export const SHARE_DIR = "share";
export const CPI_SHARE_ID = "cpi-u-headline";

const CPI_LINE = "#5c6770";
const GRID = "#e6e5e0";
const PAD = 48;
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

const SHARE_NAMES: Record<string, string> = {
  beef: "Ground beef",
  eggs: "Eggs",
  groceries: "Groceries",
  gasoline: "Regular gasoline",
  electricity: "Electricity",
  "car-insurance": "Car insurance",
  "home-insurance": "Renters and household insurance",
  "health-insurance": "The BLS health insurance index",
  "health-insurance-premiums-family": "Family health insurance",
  "health-insurance-employee-share-family": "Your share of family health insurance",
  childcare: "Day care and preschool",
  college: "College tuition and fees",
  "used-cars": "Used cars and trucks",
  "new-cars": "New vehicles",
  rents: "Rent",
  "fhfa-purchase-only": "Home prices",
  "new-home-price": "New-home prices",
  "mortgage-payment-median-home": "Mortgage payments",
  [HERO_LLM_ID]: "AI tokens",
  [CPI_SHARE_ID]: "Overall prices",
};

const SHARE_END_NAMES: Record<string, string> = {
  college: "Tuition and fees",
  "health-insurance": "BLS index",
  "home-insurance": "Contents insurance",
  gasoline: "Gasoline",
  "health-insurance-premiums-family": "Family premium",
  "health-insurance-employee-share-family": "Your share",
  "new-home-price": "New homes",
  "mortgage-payment-median-home": "Mortgages",
};

const SHARE_SUBTITLES: Record<string, string> = {
  [HERO_LLM_ID]: "Cheapest model scoring at least GPT-3 level on a general knowledge test",
  "health-insurance": "Tracks what insurers keep after paying claims, not premiums",
  "home-insurance": "Insurance on belongings, not a full homeowner policy",
  "health-insurance-premiums-family": "Average yearly premium for a job-based family plan at private-sector firms",
  "health-insurance-employee-share-family": "Average yearly worker share of a job-based family plan at private-sector firms",
  groceries: "Food at home, not restaurant meals",
  rents: "Rent of a primary residence",
  eggs: "Grade A large eggs",
  "new-home-price": "Median sale price of new U.S. homes",
  "fhfa-purchase-only": "Purchase-only repeat sales of U.S. homes",
  "mortgage-payment-median-home": "Estimate for a median new home, 30-year fixed, 20% down, principal and interest only",
  college: "Tuition and fees, not room and board",
  [CPI_SHARE_ID]: "U.S. consumer prices",
};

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
  subtitle: string;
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
  footerLines: string[];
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
  compareCpi: boolean;
  frequency: string;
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

/** Keep a lone year or unit off its own headline line. */
export function wrapHeadline(text: string, maxWidth: number, fontSize: number): string[] {
  const lines = wrapText(text, maxWidth, fontSize);
  if (lines.length < 2) return lines;
  const last = lines.at(-1) ?? "";
  const prev = lines.at(-2) ?? "";
  const lastWords = last.split(/\s+/).filter(Boolean);
  const prevWords = prev.split(/\s+/).filter(Boolean);
  if (lastWords.length === 1 && prevWords.length > 1) {
    const moved = prevWords.at(-1) ?? "";
    const nextLast = `${moved} ${last}`.trim();
    if (moved && textWidth(nextLast, fontSize) <= maxWidth) {
      lines[lines.length - 2] = prevWords.slice(0, -1).join(" ");
      lines[lines.length - 1] = nextLast;
    }
  }
  for (let index = 0; index < lines.length - 1; index += 1) {
    const words = (lines[index] ?? "").split(/\s+/).filter(Boolean);
    if (words.at(-1) !== "since" || words.length < 2) continue;
    const next = `since ${lines[index + 1] ?? ""}`.trim();
    if (textWidth(next, fontSize) <= maxWidth) {
      lines[index] = words.slice(0, -1).join(" ");
      lines[index + 1] = next;
    }
  }
  return lines.filter(Boolean);
}

export function shareCards(series: readonly Series[]): ShareCardModel[] {
  const byId = new Map(series.map((item) => [item.id, item]));
  const cpi = byId.get("cpi-u-headline");
  if (!cpi || cpi.status !== "available") return [];
  const cards = boardRows(byId).flatMap((row) => {
    const card = shareCardModel(row, cpi);
    return card ? [card] : [];
  });
  const cpiCard = cpiShareCard(cpi);
  return cpiCard ? [...cards, cpiCard] : cards;
}

export function shareCardModel(row: BoardRow, cpi: Series): ShareCardModel | null {
  const rate = isRateSeries(row.series);
  const aligned = alignedItemCpi(row.series, cpi, row.from, headlineCpiAnnuals());
  const chart = shareChartPoints(row.series, cpi, row.from);
  if (!chart) return null;
  const name = SHARE_NAMES[row.id] ?? row.name;
  const cheaper = row.change.percent < 0;
  const arrow = cheaper ? "▼" : "▲";
  const startWhen = formatWindowDate(row.change.startDate, row.series.frequency);
  const unitPhrase = UNIT_PHRASE[row.id] ?? unitFromUnits(row.series.units);
  const unitBit = unitPhrase ? ` ${unitPhrase}` : "";
  const headline = rate
    ? `${name} is ${formatBoardMoney(row.change.end)}${unitBit}`
    : row.index
      ? `${arrow} ${name} went ${cheaper ? "down" : "up"} ${formatMagnitude(row.change.percent)} since ${startWhen}`
      : `${name} went from ${formatBoardMoney(row.change.start)} to ${formatBoardMoney(row.change.end)}${unitBit}`;
  const changeLine = rate
    ? `${formatBoardMoney(row.change.start)} in ${startWhen}, now ${formatBoardMoney(row.change.end)}`
    : row.index
      ? ""
      : `${arrow} ${cheaper ? "Down" : "Up"} ${formatMagnitude(row.change.percent)} since ${startWhen}`;
  const cpiPercent = aligned?.cpiPercent ?? null;
  const cpiCheaper = (cpiPercent ?? 0) < 0;
  const cpiStartDate = aligned?.startDate ?? chart.cpiStartDate;
  const cpiEndDate = aligned?.endDate ?? chart.cpiEndDate;
  const sameEnd = Boolean(cpiEndDate) && row.change.endDate.slice(0, 7) === cpiEndDate.slice(0, 7);
  const through = !sameEnd && cpiEndDate ? ` through ${formatShortMonth(cpiEndDate)}` : "";
  const cpiLine = cpiPercent === null
    ? "Overall prices (CPI): no matching published month"
    : `Overall prices (CPI) ${cpiCheaper ? "▼" : "▲"} ${cpiCheaper ? "down" : "up"} ${formatMagnitude(cpiPercent)}${through}`;
  const cpiWindowNote = sameEnd || !cpiEndDate
    ? ""
    : `Overall prices (CPI) through ${formatWindowDate(cpiEndDate, cpi.frequency)}`;
  const windowLine = `${formatShortWindow(row.change.startDate, row.series.frequency)} – ${formatShortWindow(row.change.endDate, row.series.frequency)}`;
  const unitsLine = plainUnits(row.series, row.id);
  const sourceLine = sourceFooter(row.series);
  const updatedLine = `Updated ${formatShortDate(row.series.last_updated)}`;
  const gapNote = lapseNote(row.series, cpi);
  const credit = creditLine(row.series);
  return {
    id: row.id,
    name,
    title: row.series.title,
    subtitle: SHARE_SUBTITLES[row.id] ?? "",
    headline,
    changeLine,
    cpiLine,
    windowLine,
    unitsLine,
    sourceLine,
    updatedLine,
    cpiWindowNote,
    gapNote,
    creditLine: credit,
    footerLines: footerLines(windowLine, unitsLine, sourceLine, updatedLine, gapNote, credit),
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
    compareCpi: true,
    frequency: row.series.frequency,
    itemPoints: chart.itemPoints,
    cpiPoints: chart.cpiPoints,
  };
}

function cpiShareCard(cpi: Series): ShareCardModel | null {
  const change = changeSince(cpi, "2020-01-01");
  if (!change) return null;
  const itemBase = firstPublished(cpi, "2020-01-01");
  if (!itemBase || itemBase.value === 0) return null;
  const cheaper = change.percent < 0;
  const arrow = cheaper ? "▼" : "▲";
  const startWhen = formatWindowDate(change.startDate, cpi.frequency);
  const itemPoints = cpi.observations
    .filter((observation) => observation.date >= itemBase.date)
    .map((observation) => ({
      date: observation.date,
      value: observation.value === null ? null : (observation.value / itemBase.value - 1) * 100,
    }));
  const windowLine = `${formatShortWindow(change.startDate, cpi.frequency)} – ${formatShortWindow(change.endDate, cpi.frequency)}`;
  const unitsLine = "U.S. price index";
  const sourceLine = "Source: BLS";
  const updatedLine = `Updated ${formatShortDate(cpi.last_updated)}`;
  const gapNote = lapseNote(cpi, cpi);
  return {
    id: CPI_SHARE_ID,
    name: SHARE_NAMES[CPI_SHARE_ID] ?? "Overall prices",
    title: cpi.title,
    subtitle: SHARE_SUBTITLES[CPI_SHARE_ID] ?? "",
    headline: `${arrow} Overall prices went ${cheaper ? "down" : "up"} ${formatMagnitude(change.percent)} since ${startWhen}`,
    changeLine: "",
    cpiLine: "",
    windowLine,
    unitsLine,
    sourceLine,
    updatedLine,
    cpiWindowNote: "",
    gapNote,
    creditLine: "",
    footerLines: footerLines(windowLine, unitsLine, sourceLine, updatedLine, gapNote, ""),
    startDate: change.startDate,
    endDate: change.endDate,
    startValue: change.start,
    endValue: change.end,
    percent: change.percent,
    cpiPercent: change.percent,
    cpiStartDate: change.startDate,
    cpiEndDate: change.endDate,
    index: true,
    rate: false,
    cheaper,
    compareCpi: false,
    frequency: cpi.frequency,
    itemPoints,
    cpiPoints: [],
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
  const headlineSize = 46;
  const headlineLines = wrapHeadline(card.headline, contentWidth, headlineSize);
  const subtitleLines = card.subtitle ? wrapHeadline(card.subtitle, contentWidth, 28) : [];
  let y = 128;
  const headlineMarkup = headlineLines.map((line, index) => {
    const top = y + index * 56;
    boxes.push(boxAt("headline", line, PAD, top, headlineSize));
    const headlineFill = card.index && !card.rate ? (card.cheaper ? ABUNDANCE : SCARCITY) : INK;
    return `<text x="${PAD}" y="${top}" font-family="${FONT_SANS}, sans-serif" font-size="${headlineSize}" font-weight="700" fill="${headlineFill}">${escapeXml(line)}</text>`;
  }).join("");
  y += headlineLines.length * 56;
  const subtitleMarkup = subtitleLines.map((line, index) => {
    const top = y + 6 + index * 34;
    boxes.push(boxAt("subtitle", line, PAD, top, 28));
    return `<text x="${PAD}" y="${top}" font-family="${FONT_SANS}, sans-serif" font-size="28" font-weight="500" fill="${MUTED}">${escapeXml(line)}</text>`;
  }).join("");
  if (subtitleLines.length) y += 6 + subtitleLines.length * 34;
  else y -= 18;
  const changeColor = card.rate ? INK : card.cheaper ? ABUNDANCE : SCARCITY;
  let changeMarkup = "";
  if (card.changeLine) {
    const changeY = y + 28;
    boxes.push(boxAt("change", card.changeLine, PAD, changeY, 34));
    changeMarkup = `<text x="${PAD}" y="${changeY}" font-family="${FONT_SANS}, sans-serif" font-size="34" font-weight="700" fill="${changeColor}">${escapeXml(card.changeLine)}</text>`;
    y = changeY + 12;
  }
  let cpiMarkup = "";
  if (card.cpiLine) {
    const cpiY = y + 28;
    boxes.push(boxAt("cpi", card.cpiLine, PAD, cpiY, 30));
    cpiMarkup = `<text x="${PAD}" y="${cpiY}" font-family="${FONT_SANS}, sans-serif" font-size="30" font-weight="600" fill="${CPI_LINE}">${escapeXml(card.cpiLine)}</text>`;
    y = cpiY + 18;
  } else {
    y += 10;
  }
  const wrappedFooter = card.footerLines.flatMap((line) => wrapText(line, contentWidth, 28, true));
  const footerBlock = wrappedFooter.length * 36;
  const chartTop = y + 8;
  const footerTop = SHARE_HEIGHT - 56 - footerBlock;
  const chartHeight = Math.max(520, footerTop - 48 - chartTop);
  const chart = drawShareChart(card, PAD, chartTop, contentWidth, chartHeight, boxes);
  const footerMarkup = wrappedFooter.map((line, index) => {
    const top = footerTop + index * 36;
    boxes.push(boxAt(`footer-${index}`, line, PAD, top, 28, true));
    return `<text x="${PAD}" y="${top}" font-family="${FONT_MONO}, monospace" font-size="28" fill="${MUTED}">${escapeXml(line)}</text>`;
  }).join("");
  boxes.push(boxAt("site", "abundaince.com", SHARE_WIDTH - PAD, 62, 26, false, "end"));
  boxes.push(boxAt("wordmark", "abundAInce", 108, 64, 32));

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}" viewBox="0 0 ${SHARE_WIDTH} ${SHARE_HEIGHT}">
  <rect width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}" fill="${PAPER}"/>
  <svg x="${PAD}" y="28" width="48" height="48" viewBox="0 0 32 32">${mark}</svg>
  <text x="108" y="64" font-family="${FONT_SANS}, sans-serif" font-size="32" font-weight="700" letter-spacing="-0.03em">
    <tspan fill="${WORDMARK_INK}">abund</tspan><tspan fill="${ABUNDANCE}">AI</tspan><tspan fill="${WORDMARK_INK}">nce</tspan>
  </text>
  <text x="${SHARE_WIDTH - PAD}" y="62" text-anchor="end" font-family="${FONT_SANS}, sans-serif" font-size="26" font-weight="500" fill="${MUTED}">abundaince.com</text>
  ${headlineMarkup}
  ${subtitleMarkup}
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

function drawShareChart(
  card: ShareCardModel,
  x: number,
  y: number,
  width: number,
  height: number,
  boxes: TextBox[],
): string {
  const left = 112;
  const right = card.compareCpi ? 400 : 360;
  const top = 40;
  const bottom = 72;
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
    const box = boxAt(`ytick-${label}`, label, plotLeft - 14, gy + 10, 34, false, "end");
    boxes.push(box);
    return `<line x1="${plotLeft}" y1="${gy.toFixed(1)}" x2="${plotRight}" y2="${gy.toFixed(1)}" stroke="${GRID}" stroke-width="1.5"/><text x="${plotLeft - 14}" y="${(gy + 10).toFixed(1)}" text-anchor="end" font-family="${FONT_SANS}, sans-serif" font-size="34" fill="${MUTED}">${escapeXml(label)}</text>`;
  }).join("");
  const itemColor = card.id === CPI_SHARE_ID ? CPI_LINE : card.cheaper ? ABUNDANCE : SCARCITY;
  const itemDash = card.id === CPI_SHARE_ID ? "12 8" : "";
  const itemFreq = card.id === HERO_LLM_ID ? "irregular" : card.frequency;
  const itemPath = strokeSeries(card.itemPoints, xOf, yOf, itemColor, 5, itemDash, itemFreq);
  const cpiPath = card.compareCpi
    ? strokeSeries(card.cpiPoints, xOf, yOf, CPI_LINE, 3.2, "12 8", card.frequency === "annual" ? "annual" : "monthly")
    : "";
  const itemLast = [...card.itemPoints].reverse().find((point) => point.value !== null);
  const cpiLast = [...card.cpiPoints].reverse().find((point) => point.value !== null);
  const itemEndName = SHARE_END_NAMES[card.id] ?? card.name;
  const labels = [
    itemLast && itemLast.value !== null
      ? { y: yOf(itemLast.value), endY: yOf(itemLast.value), color: itemColor, name: itemEndName, value: formatSignedLabel(itemLast.value) }
      : null,
    card.compareCpi && cpiLast && cpiLast.value !== null
      ? { y: yOf(cpiLast.value), endY: yOf(cpiLast.value), color: CPI_LINE, name: "Overall prices", value: formatSignedLabel(cpiLast.value) }
      : null,
  ].filter((item): item is { y: number; endY: number; color: string; name: string; value: string } => item !== null);
  const placedLabels = labels.map((item) => ({
    ...item,
    lines: endLabelLines(item.name, item.value, right - 40),
  }));
  const staggerLabels = () => {
    placedLabels.sort((a, b) => a.y - b.y);
    for (let index = 1; index < placedLabels.length; index += 1) {
      const prev = placedLabels[index - 1];
      const current = placedLabels[index];
      if (!prev || !current) continue;
      const prevBottom = prev.y + prev.lines.length * 38;
      if (current.y < prevBottom + 18) current.y = prevBottom + 18;
    }
  };
  staggerLabels();
  for (const label of placedLabels) {
    const other = placedLabels.find((item) => item !== label);
    if (!other) continue;
    const top = label.y - 24;
    const bottom = label.y + (label.lines.length - 1) * 38 + 12;
    if (other.endY >= top - 10 && other.endY <= bottom + 10) {
      label.y = other.endY + (label.y >= other.endY ? 34 : -(label.lines.length * 38 + 14));
    }
  }
  staggerLabels();
  for (const label of placedLabels) {
    const minY = plotTop + 22;
    const maxY = plotBottom - (label.lines.length - 1) * 38 - 10;
    label.y = Math.min(Math.max(label.y, minY), maxY);
  }
  staggerLabels();
  const labelX = plotRight + 36;
  const labelMarkup = placedLabels.map((item, index) => (
    item.lines.map((line, lineIndex) => {
      const baseline = item.y + 10 + lineIndex * 38;
      boxes.push(boxAt(`end-${index}-${lineIndex}`, line, labelX, baseline, 30));
      return `<text x="${labelX}" y="${baseline.toFixed(1)}" font-family="${FONT_SANS}, sans-serif" font-size="30" font-weight="700" fill="${item.color}">${escapeXml(line)}</text>`;
    }).join("")
  )).join("");
  const years = yearTicks(minDate, maxDate);
  const placedYears: { year: number; x: number }[] = [];
  const yearGap = textWidth("2026", 34) + 18;
  for (const year of years) {
    const raw = `${year}-01-01`;
    const date = raw < minDate ? minDate : raw > maxDate ? maxDate : raw;
    const yearX = Math.min(Math.max(xOf(date), plotLeft + 28), plotRight - 28);
    const prev = placedYears.at(-1);
    if (prev && yearX - prev.x < yearGap && year !== years.at(-1)) continue;
    if (prev && yearX - prev.x < yearGap && year === years.at(-1)) placedYears.pop();
    placedYears.push({ year, x: yearX });
  }
  const yearMarkup = placedYears.map((item) => {
    boxes.push(boxAt(`year-${item.year}`, String(item.year), item.x, plotBottom + 46, 34, false, "middle"));
    return `<text x="${item.x.toFixed(1)}" y="${plotBottom + 46}" text-anchor="middle" font-family="${FONT_SANS}, sans-serif" font-size="34" fill="${MUTED}">${item.year}</text>`;
  }).join("");
  const zero = yMin < 0 && yMax > 0
    ? `<line x1="${plotLeft}" y1="${yOf(0).toFixed(1)}" x2="${plotRight}" y2="${yOf(0).toFixed(1)}" stroke="${MUTED}" stroke-width="1.5" stroke-dasharray="4 5"/>`
    : "";
  const gutterMask = `<rect x="${(plotRight + 2).toFixed(1)}" y="${(y + 2).toFixed(1)}" width="${(x + width - plotRight - 4).toFixed(1)}" height="${(plotBottom - y - 2).toFixed(1)}" fill="${CARD}"/>`;
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="16" fill="${CARD}" stroke="${HAIRLINE}"/>
    <line x1="${plotLeft}" y1="${plotTop}" x2="${plotLeft}" y2="${plotBottom}" stroke="${GRID}"/>
    <line x1="${plotLeft}" y1="${plotBottom}" x2="${plotRight}" y2="${plotBottom}" stroke="${GRID}"/>
    ${grid}${zero}${cpiPath}${itemPath}${gutterMask}${labelMarkup}${yearMarkup}`;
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
      return `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="5" fill="${color}"/>`;
    }
    const commands = segment.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
    const dots = frequency === "irregular"
      ? segment.map((point) => `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="5.5" fill="${color}"/>`).join("")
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
  anchor: "start" | "end" | "middle" = "start",
): TextBox {
  const width = textWidth(text, fontSize, mono);
  const left = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  return {
    id,
    text,
    left,
    right: left + width,
    top: baseline - fontSize,
    bottom: baseline + fontSize * 0.25,
  };
}

function formatSignedLabel(value: number): string {
  const sign = value < 0 ? "−" : "+";
  return `${sign}${formatMagnitude(value)}`;
}

function endLabelLines(name: string, value: string, maxWidth: number): string[] {
  const combined = `${name} ${value}`;
  if (textWidth(combined, 30) <= maxWidth) return [combined];
  return [...wrapText(name, maxWidth, 30), value];
}

function footerLines(
  windowLine: string,
  unitsLine: string,
  sourceLine: string,
  updatedLine: string,
  gapNote: string,
  credit: string,
): string[] {
  const lines = [`${windowLine} · ${unitsLine}`];
  const sourceUpdated = `${sourceLine} · ${updatedLine}`;
  if (textWidth(sourceUpdated, 28, true) <= SHARE_WIDTH - PAD * 2) lines.push(sourceUpdated);
  else lines.push(sourceLine, updatedLine);
  const extra = [gapNote, credit].filter(Boolean).join(" · ");
  if (extra) lines.push(extra);
  return lines;
}

function sourceFooter(series: Series): string {
  const item = shortOrg(series.source_org);
  if (/bureau of labor statistics/i.test(series.source_org)) return `Source: ${item}`;
  return `Source: ${item} · CPI from BLS`;
}

function shortOrg(org: string): string {
  if (/bureau of labor statistics/i.test(org)) return "BLS";
  if (/energy information administration/i.test(org)) return "EIA";
  if (/federal housing finance/i.test(org)) return "FHFA";
  if (/census bureau and freddie mac/i.test(org)) return "Census and Freddie Mac";
  if (/ahrq/i.test(org) && /census/i.test(org)) return "AHRQ and Census";
  if (/census bureau/i.test(org)) return "Census";
  if (/vendor pricing/i.test(org)) return "vendor pricing pages";
  if (/epoch ai/i.test(org)) return "Epoch AI";
  if (/bureau of economic analysis/i.test(org)) return "BEA";
  return org.replace(/^U\.S\.\s+/, "");
}

function plainUnits(series: Series, id: string): string {
  if (id === "beef") return "U.S. average price per pound";
  if (id === "eggs") return "U.S. average price per dozen";
  if (id === "electricity") return "U.S. average price per kilowatt-hour";
  if (id === "gasoline") return "U.S. average price per gallon";
  if (id === "mortgage-payment-median-home") return "monthly payment";
  if (id === "health-insurance-premiums-family") return "yearly family premium";
  if (id === "health-insurance-employee-share-family") return "yearly worker share of a family premium";
  if (id === "new-home-price") return "U.S. median price";
  if (id === HERO_LLM_ID) return "blended price per 1M tokens";
  if (id === CPI_SHARE_ID || isIndexUnits(series.units)) return "U.S. price index";
  if (/\$\/year/i.test(series.units)) return "U.S. dollars a year";
  if (UNIT_PHRASE[id]) return `U.S. average price ${UNIT_PHRASE[id]}`;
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
    || "";
  if (/lapse/i.test(noted)) return "Oct 2025: no published value";
  return noted ? `Oct 2025: ${noted}` : "Oct 2025: no published value";
}

function creditLine(series: Series): string {
  if (/epoch ai/i.test(series.source_org) || /creativecommons.org\/licenses\/by\/4.0/i.test(series.method_notes)) {
    return "Epoch AI, CC BY 4.0";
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

function formatShortWindow(date: string, frequency: string): string {
  if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") {
    return formatWindowDate(date, frequency);
  }
  if (frequency === "annual") return date.slice(0, 4);
  if (frequency === "quarterly") return formatPeriod(date, frequency);
  return formatShortMonth(date);
}

function formatShortMonth(date: string): string {
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${date.slice(0, 4)}`;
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

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export { DEFAULT_RANGE, boardItemName };
