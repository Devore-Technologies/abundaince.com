/** Snappy Price Board home page. Numbers come from published series files. */

import { createHash } from "node:crypto";
import { boardCompareChart, firstPublished, miniSparkline } from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { formatMonth } from "../schema/index.ts";
import {
  BOARD_EVENTS,
  DEFAULT_RANGE,
  DEFAULT_SORT,
  SINCE_2020,
  alignedItemCpi,
  boardAsOf,
  changeFromRange,
  compareBoardSort,
  dataStartsNote,
  eventsInWindow,
  formatSignedPercent,
  rangeHeader,
  shortMonthYear,
  sortablePercent,
  type BoardSortId,
} from "./board-range.ts";
import { changeSince, formatMagnitude, heroComparison, HERO_AI_ID, HERO_LLM_ID, type SinceBase } from "./stats.ts";

export const BOARD_IDS = [
  "beef",
  "eggs",
  "groceries",
  "gasoline",
  "electricity",
  "car-insurance",
  "home-insurance",
  "health-insurance",
  "childcare",
  "college",
  "used-cars",
  "new-cars",
  "rents",
  "fhfa-purchase-only",
  "new-home-price",
  "mortgage-payment-median-home",
  HERO_LLM_ID,
] as const;

export const DEEP_NAV = [
  ["/ai-deflation/", "Cheaper"],
  ["/realflation/", "Pricier"],
  ["/housing/", "Housing"],
  ["/cpi/", "CPI"],
  ["/sources/", "Sources"],
] as const;

export function themeToggle(): string {
  return `<div class="theme-toggle" role="group" aria-label="Color theme"><button type="button" class="theme-btn" data-theme-set="light" aria-pressed="true">Light</button><button type="button" class="theme-btn" data-theme-set="dark" aria-pressed="false">Dark</button></div>`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HOUSEHOLD_BASE = "2020-01-01";
const AI_BASE = "2021-11-01";
const SPARK_CHEAPER = "var(--abundance)";
const SPARK_PRICIER = "var(--scarcity)";

const PLAIN_NAMES: Record<string, string> = {
  beef: "Ground beef",
  eggs: "Eggs",
  groceries: "Groceries",
  gasoline: "Gasoline",
  electricity: "Electricity",
  "car-insurance": "Car insurance",
  "home-insurance": "Home insurance",
  "health-insurance": "Health insurance",
  childcare: "Day care",
  college: "College",
  "used-cars": "Used cars",
  "new-cars": "New vehicles",
  rents: "Rent",
  "fhfa-purchase-only": "Home prices",
  "new-home-price": "New-home price",
  "mortgage-payment-median-home": "Mortgage payment",
  [HERO_LLM_ID]: "AI tokens",
};

export const UNIT_PHRASE: Record<string, string> = {
  beef: "a pound",
  eggs: "a dozen",
  electricity: "a kilowatt-hour",
  gasoline: "a gallon",
  "mortgage-payment-median-home": "a month",
  [HERO_LLM_ID]: "per 1M tokens",
};

export const HEADLINE_UNIT: Record<string, string> = {
  beef: "/lb",
  eggs: "/dozen",
  electricity: "/kWh",
  gasoline: "/gal",
  "mortgage-payment-median-home": "/mo",
  [HERO_LLM_ID]: " per 1M tokens",
};

const SECTION_HREF: Record<string, string> = {
  "ai-deflation": "/ai-deflation/",
  realflation: "/realflation/",
  housing: "/housing/",
  cpi: "/cpi/",
};

export interface BoardRow {
  id: string;
  name: string;
  series: Series;
  change: SinceBase;
  from: string;
  group: "household" | "housing" | "ai";
  cheaper: boolean;
  priceLine: string;
  headlinePrice: string;
}

export function boardItemName(id: string, fallback = id): string {
  return PLAIN_NAMES[id] ?? fallback;
}

export function formatBoardMoney(value: number): string {
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  if (abs >= 100) {
    return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
  }
  const cents = Math.round(abs * 100) / 100;
  if (Number.isInteger(cents)) return `${sign}$${cents.toFixed(0)}`;
  return `${sign}$${cents.toFixed(2)}`;
}

export function isIndexUnits(units: string): boolean {
  return /^index/i.test(units.trim());
}

export function boardRows(byId: Map<string, Series>): BoardRow[] {
  const rows: BoardRow[] = [];
  for (const id of BOARD_IDS) {
    const series = byId.get(id);
    if (!series || series.status !== "available") continue;
    const from = id === HERO_LLM_ID ? AI_BASE : HOUSEHOLD_BASE;
    const change = id === HERO_LLM_ID ? llmChange(series, byId.get("cpi-u-headline")) : changeSince(series, from);
    if (!change) continue;
    rows.push({
      id,
      name: boardItemName(id, series.title),
      series,
      change,
      from,
      group: id === HERO_LLM_ID ? "ai" : series.section === "housing" ? "housing" : "household",
      cheaper: change.percent < 0,
      priceLine: priceSubtitle(series, change.end),
      headlinePrice: headlinePrice(series, change.end),
    });
  }
  return rows;
}

export function sortBoardRows(rows: readonly BoardRow[], sort: BoardSortId = DEFAULT_SORT): BoardRow[] {
  return [...rows].sort((left, right) =>
    compareBoardSort(
      { name: left.name, percent: sortablePercent(left.change.percent) },
      { name: right.name, percent: sortablePercent(right.change.percent) },
      sort,
    ),
  );
}

export function renderPriceBoard(byId: Map<string, Series>, boardSrc?: string): string {
  const cpi = byId.get("cpi-u-headline");
  const rows = sortBoardRows(boardRows(byId));
  const llm = byId.get(HERO_LLM_ID);
  const mortgage = rows.find((row) => row.id === "mortgage-payment-median-home");
  const beef = rows.find((row) => row.id === "beef");
  const hero = llm && cpi && llm.status === "available" && cpi.status === "available" ? heroComparison(llm, cpi) : null;
  const cpiChange = cpi && cpi.status === "available" ? changeSince(cpi, HOUSEHOLD_BASE) : null;
  const updated = latestUpdated(rows, cpi);
  const src = boardSrc ?? boardDataFile(byId).url;
  const word = `<span class="name">abund<span class="ai">AI</span>nce</span>`;
  const nav = DEEP_NAV.map(([href, label]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join("");
  const ranges = [
    ["1y", "1Y", "Last 12 months"],
    ["chatgpt", "ChatGPT", "Since ChatGPT"],
    ["2020", "2020", "Since 2020"],
    ["max", "Max", "Since first reading"],
  ] as const;
  const rangePills = ranges.map(([id, label, full]) => {
    const on = id === DEFAULT_RANGE;
    return `<button type="button" class="range-pill" data-range="${id}" aria-pressed="${on ? "true" : "false"}" aria-label="${escapeHtml(full)}">${escapeHtml(label)}</button>`;
  }).join("");
  const sorts = [
    ["increase", "Biggest increase"],
    ["drop", "Biggest drop"],
    ["move", "Biggest move"],
    ["az", "A–Z"],
  ] as const;
  const sortOptions = sorts.map(([id, label]) => {
    const on = id === DEFAULT_SORT;
    return `<option value="${id}"${on ? " selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
  const filters = [
    ["all", "All"],
    ["wallet", "Wallet"],
    ["housing", "Housing"],
    ["ai", "AI"],
  ] as const;
  const filterPills = filters.map(([id, label], index) => {
    const on = index === 0;
    return `<button type="button" class="board-pill" data-filter="${id}" aria-pressed="${on ? "true" : "false"}">${escapeHtml(label)}</button>`;
  }).join("");
  const filterOptions = filters.map(([id, label], index) => `<option value="${id}"${index === 0 ? " selected" : ""}>${escapeHtml(label)}</option>`).join("");
  const controls = `<div class="board-controls"><div class="range-pills" role="group" aria-label="Timeframe">${rangePills}</div><div class="board-filter-wrap"><label class="sr-only" for="board-filter">Price category</label><select id="board-filter" class="board-filter-select">${filterOptions}</select></div><div class="board-filters" role="group" aria-label="Price category">${filterPills}</div><div class="board-sort"><label class="sr-only" for="board-sort">Sort prices</label><select id="board-sort" class="board-sort-select">${sortOptions}</select></div></div>`;
  const listHead = `<div class="board-list-head"><h2 class="board-heading">Price Board</h2><button type="button" class="board-range-label" aria-label="Percent change, biggest increase first. Activate for biggest drop">${escapeHtml(rangeHeader(DEFAULT_RANGE))}</button></div>`;
  const aiSeries = byId.get(HERO_AI_ID);
  const aiChange = aiSeries && aiSeries.status === "available" ? changeFromRange(aiSeries, undefined) : null;
  const cheaperFloor = Math.floor(Math.abs((aiChange ?? (hero ? { percent: hero.llmPercent } : { percent: 99 })).percent) + 1e-9);
  const headline = `<h1 class="board-headline">AI got ${cheaperFloor}% cheaper. Your bills didn't.</h1>`;
  const cpiLine = cpiChange
    ? `Official CPI is up +${formatMagnitude(cpiChange.percent)}.`
    : "Official CPI is the comparison line on every chart.";
  const subhead = `<p class="board-subhead">Verified U.S. public data since Jan 2020. ${escapeHtml(cpiLine)} Every chart lists its source, units, and date.</p>`;
  return `<header class="board-mast"><div class="board-inner"><div class="board-brand"><div class="board-brand-copy"><p class="wordmark">${word}</p><p class="board-tagline">Tracking the Cost of Goods and Services in the Age of Abundance</p></div><div class="board-brand-meta"><p class="board-updated">Updated ${escapeHtml(formatShortDate(updated))}</p>${themeToggle()}</div></div><nav class="section-nav" aria-label="Sections">${nav}</nav>${headline}${subhead}${twoEconomies({ aiSeries, aiChange, mortgage, beef, hero, cpiChange })}</div></header><main id="content"><section class="price-board" aria-label="Price board" data-board-src="${escapeHtml(src)}"><div class="board-card">${controls}<label class="sr-only" for="board-search">Search prices</label><input id="board-search" class="board-search" type="search" placeholder="Search eggs, rent, insurance..." autocomplete="off">${listHead}<div class="tickers">${rows.map((row) => tickerRow(row, cpi, false)).join("")}</div></div></section></main>`;
}

export interface BoardPoint {
  date: string;
  value: number | null;
}

export interface CompactBoardRow {
  id: string;
  name: string;
  unit: string;
  phrase: string;
  index: boolean;
  group: "household" | "housing" | "ai";
  frequency: string;
  source: string;
  updated: string;
  points: BoardPoint[];
}

export interface CompactBoardData {
  latest: string;
  chatgpt: string;
  events: { date: string; label: string }[];
  cpi: BoardPoint[];
  rows: CompactBoardRow[];
}

export function compactBoardData(byId: Map<string, Series>): CompactBoardData | null {
  const cpi = byId.get("cpi-u-headline");
  if (!cpi || cpi.status !== "available") return null;
  const rows: CompactBoardRow[] = [];
  for (const id of BOARD_IDS) {
    const series = byId.get(id);
    if (!series || series.status !== "available") continue;
    const from = id === HERO_LLM_ID ? series.observations.find((observation) => observation.value !== null)?.date ?? SINCE_2020 : HOUSEHOLD_BASE;
    const change = changeSince(series, from);
    if (!change && !firstPublished(series)) continue;
    rows.push({
      id,
      name: boardItemName(id, series.title),
      unit: HEADLINE_UNIT[id] ?? "",
      phrase: UNIT_PHRASE[id] ?? "",
      index: isIndexUnits(series.units),
      group: id === HERO_LLM_ID ? "ai" : series.section === "housing" ? "housing" : "household",
      frequency: series.frequency,
      source: series.source_org,
      updated: series.last_updated,
      points: series.observations.map((observation) => ({ date: observation.date, value: observation.value })),
    });
  }
  if (rows.length === 0) return null;
  const listed = [cpi, ...rows.map((row) => byId.get(row.id)).filter((series): series is Series => series !== undefined)];
  return {
    latest: boardAsOf(listed),
    chatgpt: "2022-11-01",
    events: BOARD_EVENTS.map((event) => ({ date: event.date, label: event.label })),
    cpi: cpi.observations.map((observation) => ({ date: observation.date, value: observation.value })),
    rows,
  };
}

export function boardDataFile(byId: Map<string, Series>): { url: string; path: string; json: string } {
  const payload = compactBoardData(byId) ?? { latest: "", chatgpt: "2022-11-01", events: [], cpi: [], rows: [] };
  const json = JSON.stringify(payload);
  const hash = createHash("sha256").update(json).digest("hex").slice(0, 16);
  const file = `board.${hash}.json`;
  return { url: `/data/${file}`, path: `data/${file}`, json };
}

export function renderSources(byId: Map<string, Series>): string {
  const groups = [
    ["realflation", "Household prices", "/realflation/"],
    ["housing", "Housing", "/housing/"],
    ["ai-deflation", "Getting cheaper", "/ai-deflation/"],
    ["cpi", "Official CPI", "/cpi/"],
  ] as const;
  const blocks = groups.map(([section, title, href]) => {
    const items = [...byId.values()].filter((series) => series.section === section && series.status === "available");
    if (items.length === 0) return "";
    const rows = items.map((series) => {
      const name = boardItemName(series.id, series.title);
      const org = series.source_url
        ? `<a href="${escapeHtml(series.source_url)}">${escapeHtml(series.source_org)}</a>`
        : escapeHtml(series.source_org);
      return `<li><a href="/series/${escapeHtml(series.id)}/">${escapeHtml(name)}</a> · ${org}. ${escapeHtml(plainUnits(series))}. Updated ${escapeHtml(formatShortDate(series.last_updated))}.</li>`;
    }).join("");
    return `<h2>${escapeHtml(title)}</h2><p class="lede"><a href="${href}">Open this section</a></p><ul class="source-list">${rows}</ul>`;
  }).join("");
  return `<article class="method-page"><h1>Sources</h1><p class="lede">Every number is copied from a public source. A month with no source value is left blank.</p>${blocks}<p><a href="/methodology/">How we measure</a></p></article>`;
}

function twoEconomies(input: {
  aiSeries: Series | undefined;
  aiChange: SinceBase | null;
  mortgage: BoardRow | undefined;
  beef: BoardRow | undefined;
  hero: ReturnType<typeof heroComparison>;
  cpiChange: SinceBase | null;
}): string {
  const left = economyAi(input.aiSeries, input.aiChange, input.hero);
  const right = economyWallet(input.mortgage, input.beef, input.cpiChange);
  if (!left && !right) return "";
  return `<section class="economies" aria-label="Two economies">${left}${right}</section>`;
}

function economyAi(aiSeries: Series | undefined, aiChange: SinceBase | null, hero: ReturnType<typeof heroComparison>): string {
  if (!aiSeries || !aiChange) return "";
  const spark = miniSparkline(aiSeries, aiChange.startDate, { width: 88, height: 26, color: SPARK_CHEAPER });
  const units = `${formatHeroPrice(aiChange.start)} → ${formatHeroPrice(aiChange.end)} / 1M tok`;
  const more = hero
    ? `<p class="economy-more"><span aria-hidden="true">▼</span> −${formatMagnitude(hero.llmPercent)} AI tokens: ${formatHeroPrice(hero.llmStart)} → ${formatHeroPrice(hero.llmEnd)} / 1M tok</p>`
    : "";
  return `<article class="economy cheaper"><p class="economy-kicker"><span aria-hidden="true">▼</span> What AI touches</p><p class="economy-stat"><span aria-hidden="true">▼</span> −${formatMagnitude(aiChange.percent)}</p><p class="economy-name">AI intelligence</p><div class="economy-spark">${spark}</div><p class="economy-units">${escapeHtml(units)}</p>${more}</article>`;
}

function economyWallet(mortgage: BoardRow | undefined, beef: BoardRow | undefined, cpiChange: SinceBase | null): string {
  if (!mortgage) return "";
  const spark = miniSparkline(mortgage.series, mortgage.change.startDate, { width: 88, height: 26, color: SPARK_PRICIER });
  const units = `${formatHeroPrice(mortgage.change.start)} → ${formatHeroPrice(mortgage.change.end)} / mo`;
  const beefBit = beef ? `${formatSignedPercent(beef.change.percent)} Ground beef ${beef.headlinePrice}` : "";
  const cpiBit = cpiChange ? `Official CPI +${formatMagnitude(cpiChange.percent)}` : "";
  const more = beefBit || cpiBit
    ? `<p class="economy-more"><span aria-hidden="true">▲</span> ${escapeHtml([beefBit, cpiBit].filter(Boolean).join(" · "))}</p>`
    : "";
  return `<article class="economy pricier"><p class="economy-kicker"><span aria-hidden="true">▲</span> What hits your wallet</p><p class="economy-stat"><span aria-hidden="true">▲</span> +${formatMagnitude(mortgage.change.percent)}</p><p class="economy-name">Mortgage payment</p><div class="economy-spark">${spark}</div><p class="economy-units">${escapeHtml(units)}</p>${more}</article>`;
}

function formatHeroPrice(value: number): string {
  if (Math.abs(value) >= 100) return formatBoardMoney(value);
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  const trimmed = rounded.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  const fraction = trimmed.split(".")[1] ?? "";
  if (fraction.length === 0) return `$${trimmed}`;
  return `$${rounded.toFixed(Math.max(2, fraction.length))}`;
}

function tickerRow(row: BoardRow, cpi: Series | undefined, open: boolean): string {
  const tone = row.cheaper ? "cheaper" : "pricier";
  const arrow = row.cheaper ? "▼" : "▲";
  const sign = row.cheaper ? "−" : "+";
  const word = row.cheaper ? "cheaper" : "pricier";
  const sparkColor = row.cheaper ? SPARK_CHEAPER : SPARK_PRICIER;
  const spark = miniSparkline(row.series, row.from, { width: 160, height: 36, color: sparkColor });
  const drawerId = `drawer-${row.id}`;
  const search = `${row.name} ${row.id.replaceAll("-", " ")}`.toLowerCase();
  const sub = row.priceLine
    ? `${row.priceLine} · ${word}`
    : `price index · ${word}`;
  const unit = HEADLINE_UNIT[row.id] ?? "";
  const phrase = UNIT_PHRASE[row.id] ?? "";
  const index = isIndexUnits(row.series.units) ? "true" : "false";
  const changeAttr = Number.isFinite(row.change.percent) ? ` data-change="${row.change.percent}"` : "";
  return `<article class="ticker" data-id="${escapeHtml(row.id)}" data-name="${escapeHtml(search)}" data-label="${escapeHtml(row.name)}" data-tone="${tone}" data-group="${row.group}" data-unit="${escapeHtml(unit)}" data-phrase="${escapeHtml(phrase)}" data-index="${index}" data-frequency="${escapeHtml(row.series.frequency)}"${changeAttr}><h3 class="ticker-heading"><button type="button" class="ticker-toggle" aria-expanded="${open ? "true" : "false"}" aria-controls="${drawerId}"><span class="ticker-copy"><span class="ticker-name">${escapeHtml(row.name)}</span><span class="ticker-sub">${escapeHtml(sub)}</span></span><span class="ticker-spark">${spark}</span><span class="change-pill ${tone}"><span aria-hidden="true">${arrow}</span> ${sign}${formatMagnitude(row.change.percent)}</span></button></h3><div class="ticker-drawer" id="${drawerId}"${open ? "" : " hidden"}>${drawerBody(row, cpi)}</div></article>`;
}

function drawerBody(row: BoardRow, cpi: Series | undefined): string {
  const arrow = row.cheaper ? "▼" : "▲";
  const sign = row.cheaper ? "−" : "+";
  const priceBit = row.headlinePrice ? `${row.headlinePrice}, ` : "";
  const headline = `${row.name}: ${priceBit}${arrow} ${sign}${formatMagnitude(row.change.percent)}`;
  const aligned = cpi && cpi.status === "available" ? alignedItemCpi(row.series, cpi, row.from) : null;
  const cpiPercent = aligned?.cpiPercent ?? null;
  const cpiBit = cpiPercent !== null
    ? `compared with ${cpiPercent < 0 ? "▼ −" : "▲ +"}${formatMagnitude(cpiPercent)} for official CPI.`
    : "compared with official CPI.";
  const startPhrase = startCopy(row);
  const direction = row.cheaper ? "Down" : "Up";
  const compare = `${direction} ${startPhrase}, ${cpiBit}`;
  const first = firstPublished(row.series, row.from);
  const note = first ? dataStartsNote(HOUSEHOLD_BASE, first.date) : "";
  const noteHtml = note ? `<p class="drawer-note">${escapeHtml(note)}</p>` : `<p class="drawer-note" hidden></p>`;
  const events = cpi ? eventsInWindow(row.from, boardAsOf([row.series, cpi])) : [...BOARD_EVENTS];
  const chart = cpi && cpi.status === "available"
    ? boardCompareChart(namedSeries(row), { ...cpi, title: "Official CPI", series_id: "" }, row.from, 360, events)
    : null;
  const charts = cpi && cpi.status === "available" && chart
    ? `<div class="board-chart-card"><div class="view-pills" role="group" aria-label="Chart view"><button type="button" class="view-pill" data-view="total" aria-pressed="true">Total change</button><button type="button" class="view-pill" data-view="yearly" aria-pressed="false">By year</button></div><p class="board-readout">${readoutLine(row, cpiPercent)}</p><div class="board-plot"><div class="board-legend">${legendHtml(chart.legend)}</div><div class="chart-sizes"><div class="board-crosshair" hidden aria-hidden="true"></div>${boardFigure(row, cpi, 360, events)}${boardFigure(row, cpi, 720, events)}</div></div></div>`
    : "";
  const href = SECTION_HREF[row.series.section] ?? "/";
  const sectionLabel = row.group === "ai" ? "All AI prices" : row.group === "housing" ? "Housing charts" : "Household prices";
  return `<p class="drawer-headline">${escapeHtml(headline)}</p><p class="drawer-compare">${escapeHtml(compare)}</p>${noteHtml}${charts}<p class="drawer-foot">${escapeHtml(footerLine(row, cpi))}</p><p class="drawer-more"><a href="${escapeHtml(href)}">${escapeHtml(sectionLabel)}</a></p>`;
}

function namedSeries(row: BoardRow): Series {
  return { ...row.series, title: row.name, series_id: "" };
}

function boardFigure(row: BoardRow, cpi: Series, size: 360 | 720, events: readonly { date: string; label: string }[]): string {
  const chart = boardCompareChart(namedSeries(row), { ...cpi, title: "Official CPI", series_id: "" }, row.from, size, events);
  const caption = `Percent change since ${formatMonth(row.from)}. The solid line is ${row.name}. The dashed line is official CPI.`;
  return `<figure class="chart board-chart size-${size}" data-snap="x" data-id="${escapeHtml(row.id)}" tabindex="0" aria-label="${escapeHtml(caption)}"><p class="sr-only">Arrow keys read each point. Escape closes the tip.</p>${chart.svg}</figure>`;
}

function readoutLine(row: BoardRow, cpiPercent: number | null): string {
  const when = shortMonthYear(row.change.endDate);
  const price = row.headlinePrice || "price index";
  const arrow = row.cheaper ? "▼" : "▲";
  const change = `${arrow} ${formatSignedPercent(row.change.percent)} since ${shortMonthYear(row.change.startDate)}`;
  const cpi = cpiPercent !== null && Number.isFinite(cpiPercent) ? `CPI ${formatSignedPercent(cpiPercent)}` : "CPI";
  return `${escapeHtml(when)} · ${escapeHtml(price)} · ${escapeHtml(change)} · <span class="board-readout-cpi">${escapeHtml(cpi)}</span>`;
}

function legendHtml(items: { label: string; color: string; dash: string; dots: boolean }[]): string {
  if (items.length === 0) return "";
  const rows = items.map((item) => {
    const dash = item.dash ? ` stroke-dasharray="${item.dash}"` : "";
    const swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><line x1="1" y1="6" x2="27" y2="6" stroke="${item.color}" stroke-width="2.5" stroke-linecap="round"${dash}/></svg>`;
    return `<li>${swatch}<span>${escapeHtml(item.label)}</span></li>`;
  }).join("");
  return `<ul class="chart-legend" aria-label="Chart legend">${rows}</ul>`;
}

function llmChange(llm: Series, cpi: Series | undefined): SinceBase | null {
  if (!cpi || cpi.status !== "available") return changeSince(llm, AI_BASE);
  const hero = heroComparison(llm, cpi);
  if (!hero) return changeSince(llm, AI_BASE);
  return {
    id: llm.id,
    label: llm.title,
    percent: hero.llmPercent,
    startDate: hero.llmStartDate,
    endDate: hero.llmEndDate,
    start: hero.llmStart,
    end: hero.llmEnd,
  };
}

function priceSubtitle(series: Series, value: number): string {
  if (isIndexUnits(series.units)) return "";
  const money = formatBoardMoney(value);
  const unit = UNIT_PHRASE[series.id] ?? unitFromUnits(series.units);
  return unit ? `${money} ${unit}` : money;
}

function headlinePrice(series: Series, value: number): string {
  if (isIndexUnits(series.units)) return "price index";
  const money = formatBoardMoney(value);
  const unit = HEADLINE_UNIT[series.id];
  if (unit) return `${money}${unit}`;
  const phrase = UNIT_PHRASE[series.id] ?? unitFromUnits(series.units);
  return phrase ? `${money} ${phrase}` : money;
}

function startCopy(row: BoardRow): string {
  const when = formatMonth(row.change.startDate);
  if (isIndexUnits(row.series.units)) return `since ${when}`;
  const money = formatBoardMoney(row.change.start);
  const unit = UNIT_PHRASE[row.id] ?? unitFromUnits(row.series.units);
  const amount = unit ? `${money} ${unit}` : money;
  return `from ${amount} in ${when}`;
}

function footerLine(row: BoardRow, cpi: Series | undefined): string {
  const units = plainUnits(row.series);
  const lapse = lapseNote(row.series, cpi);
  const lapseText = lapse ? ` ${lapse}` : "";
  return `Source: ${row.series.source_org}. ${units}. Updated ${formatShortDate(row.series.last_updated)}.${lapseText}`;
}

function lapseNote(series: Series, cpi: Series | undefined): string {
  const own = series.observations.find((observation) => observation.date.startsWith("2025-10") && observation.value === null);
  if (!own) return "";
  const noted = own.note?.trim()
    || cpi?.observations.find((observation) => observation.date.startsWith("2025-10") && observation.note)?.note?.trim()
    || "Data unavailable due to the 2025 lapse in appropriations";
  return `October 2025: ${noted}.`;
}

function plainUnits(series: Series): string {
  if (UNIT_PHRASE[series.id]) return capitalize(UNIT_PHRASE[series.id]);
  if (isIndexUnits(series.units)) return "Price index";
  if (/dollar|usd/i.test(series.units)) return "U.S. dollars";
  return series.units;
}

function unitFromUnits(units: string): string {
  if (/per\s+gallon/i.test(units)) return "a gallon";
  if (/per\s+month/i.test(units)) return "a month";
  if (/per\s+1m\s+tokens/i.test(units)) return "per 1M tokens";
  return "";
}

function formatShortDate(date: string): string {
  if (!date) return "";
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  const day = Number(date.slice(8, 10));
  if (!Number.isFinite(day) || date.length < 10) return `${month} ${date.slice(0, 4)}`;
  return `${month} ${day}, ${date.slice(0, 4)}`;
}

function latestUpdated(rows: BoardRow[], cpi: Series | undefined): string {
  const dates = [...rows.map((row) => row.series.last_updated), cpi?.last_updated ?? ""].filter(Boolean).sort();
  return dates.at(-1) ?? "";
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
