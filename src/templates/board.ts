/** Snappy Price Board home page. Numbers come from published series files. */

import { createHash } from "node:crypto";
import { boardCompareChart, firstPublished, miniSparkline } from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { formatMonth } from "../schema/index.ts";
import {
  BOARD_EVENTS,
  DEFAULT_RANGE,
  DEFAULT_SORT,
  MAX_BOARD_EVENTS,
  SINCE_2020,
  alignedItemCpi,
  annualizedPercent,
  boardAsOf,
  changeFromRange,
  compareBoardSort,
  dataStartsNote,
  eventsForBoard,
  fedTargetPace,
  formatAnnualRate,
  formatSignedPercent,
  isRateSeries,
  maxStartCaption,
  publishedStartYear,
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

const SUN_ICON = `<svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 3.2v1.8M12 19v1.8M4.9 4.9l1.3 1.3M17.8 17.8l1.3 1.3M3.2 12h1.8M19 12h1.8M4.9 19.1l1.3-1.3M17.8 6.2l1.3-1.3"/></svg>`;
const MOON_ICON = `<svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M15.2 4.2A8.2 8.2 0 1 0 20 14.6 6.2 6.2 0 0 1 15.2 4.2z"/></svg>`;
const CARET_ICON = `<svg class="board-caret" viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M1.4 1.6 6 6.2 10.6 1.6"/></svg>`;
const SEARCH_ICON = `<svg class="board-search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="m16.2 16.2 4.2 4.2"/></svg>`;

export function themeToggle(): string {
  return `<div class="theme-toggle" role="group" aria-label="Color theme"><button type="button" class="theme-btn" data-theme-set="light" aria-pressed="true" aria-label="Switch to light mode">${SUN_ICON}</button><button type="button" class="theme-btn" data-theme-set="dark" aria-pressed="false" aria-label="Switch to dark mode">${MOON_ICON}</button></div>`;
}

export function sectionNav(current = ""): string {
  return DEEP_NAV.map(([href, label]) => {
    const id = href.replace(/^\/|\/$/g, "");
    const on = current === id;
    return `<a href="${escapeHtml(href)}"${on ? ' aria-current="page"' : ""}>${escapeHtml(label)}</a>`;
  }).join("");
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const HOUSEHOLD_BASE = "2020-01-01";
const AI_BASE = "2021-11-01";
const DEFAULT_SELECTED = "beef";
export const BOARD_PREVIEW = 5;
const SPARK_CHEAPER = "var(--abundance)";
const SPARK_PRICIER = "var(--scarcity)";
const SPARK_CPI = "var(--cpi-line)";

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
  eggs: "/doz",
  electricity: "/kWh",
  gasoline: "/gal",
  "mortgage-payment-median-home": "/mo",
  [HERO_LLM_ID]: "/1M tok",
};

const CATEGORY: Record<string, string> = {
  beef: "Food",
  eggs: "Food",
  groceries: "Food",
  gasoline: "Energy",
  electricity: "Energy",
  "car-insurance": "Insurance",
  "home-insurance": "Insurance",
  "health-insurance": "Insurance",
  childcare: "Care",
  college: "Education",
  "used-cars": "Vehicles",
  "new-cars": "Vehicles",
  rents: "Housing",
  "fhfa-purchase-only": "Housing",
  "new-home-price": "Housing",
  "mortgage-payment-median-home": "Housing",
  [HERO_LLM_ID]: "AI",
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
  category: string;
  cheaper: boolean;
  index: boolean;
  indexLabel: string;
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

export function categoryLabel(id: string, group: BoardRow["group"]): string {
  return CATEGORY[id] ?? (group === "ai" ? "AI" : group === "housing" ? "Housing" : "Prices");
}

export function indexSourceLabel(series: Series): string {
  if (!isIndexUnits(series.units)) return "";
  if (series.id === "fhfa-purchase-only" || /fhfa|federal housing/i.test(series.source_org)) return "FHFA index";
  return "BLS CPI";
}

export function endLabelName(name: string): string {
  if (/official cpi/i.test(name)) return "CPI";
  if (/ground beef/i.test(name)) return "Beef";
  if (/new-home/i.test(name)) return "Homes";
  if (/mortgage/i.test(name)) return "Mortgage";
  if (/ai tokens/i.test(name)) return "Tokens";
  const first = name.trim().split(/\s+/)[0] ?? name;
  return first.length <= 12 ? first : first.slice(0, 10);
}

export function boardRows(byId: Map<string, Series>): BoardRow[] {
  const rows: BoardRow[] = [];
  for (const id of BOARD_IDS) {
    const series = byId.get(id);
    if (!series || series.status !== "available") continue;
    const from = id === HERO_LLM_ID ? AI_BASE : HOUSEHOLD_BASE;
    const change = id === HERO_LLM_ID ? llmChange(series, byId.get("cpi-u-headline")) : changeSince(series, from);
    if (!change) continue;
    const group = id === HERO_LLM_ID ? "ai" as const : series.section === "housing" ? "housing" as const : "household" as const;
    const index = isIndexUnits(series.units);
    rows.push({
      id,
      name: boardItemName(id, series.title),
      series,
      change,
      from,
      group,
      category: categoryLabel(id, group),
      cheaper: change.percent < 0,
      index,
      indexLabel: indexSourceLabel(series),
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
  const selectedId = rows.some((row) => row.id === DEFAULT_SELECTED) ? DEFAULT_SELECTED : rows[0]?.id;
  const selected = rows.find((row) => row.id === selectedId);
  const selectedStart = selected ? maxStartCaption(publishedStartYear(firstPublished(selected.series)?.date)) : "";
  const word = `<span class="name">abund<span class="ai">AI</span>nce</span>`;
  const nav = sectionNav();
  const ranges = [
    ["1y", "1Y", "Last 12 months"],
    ["chatgpt", "ChatGPT", "Since ChatGPT"],
    ["2020", "2020", "Since 2020"],
    ["max", "Max", "Since first reading"],
  ] as const;
  const rangePills = ranges.map(([id, label, full]) => {
    const on = id === DEFAULT_RANGE;
    if (id === "max") {
      const aria = selectedStart ? `${full}, ${selectedStart}` : full;
      const sub = `<span class="range-start" data-max-start>${escapeHtml(selectedStart)}</span>`;
      return `<button type="button" class="range-pill" data-range="${id}" aria-pressed="${on ? "true" : "false"}" aria-label="${escapeHtml(aria)}"><span class="range-label">${escapeHtml(label)}</span>${sub}</button>`;
    }
    return `<button type="button" class="range-pill" data-range="${id}" aria-pressed="${on ? "true" : "false"}" aria-label="${escapeHtml(full)}"><span class="range-label">${escapeHtml(label)}</span></button>`;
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
  const controls = `<div class="board-controls"><div class="range-pills" role="group" aria-label="Timeframe">${rangePills}</div><div class="board-toolbar"><div class="board-filter-wrap"><label class="sr-only" for="board-filter">Price category</label><select id="board-filter" class="board-filter-select">${filterOptions}</select>${CARET_ICON}</div><div class="board-filters" role="group" aria-label="Price category">${filterPills}</div><div class="board-sort"><label class="sr-only" for="board-sort">Sort prices</label><select id="board-sort" class="board-sort-select">${sortOptions}</select>${CARET_ICON}</div><button type="button" class="board-search-toggle" aria-label="Search prices" aria-expanded="false" aria-controls="board-search">${SEARCH_ICON}</button><label class="sr-only" for="board-search">Search prices</label><input id="board-search" class="board-search" type="search" placeholder="Search eggs, rent, insurance..." autocomplete="off"></div></div>`;
  const listHead = `<div class="board-list-head"><h2 class="board-heading">Price Board</h2><button type="button" class="board-range-label" aria-label="Percent change, biggest increase first. Activate for biggest drop">${escapeHtml(rangeHeader(DEFAULT_RANGE))}</button></div>`;
  const moreCount = Math.max(0, rows.length - BOARD_PREVIEW);
  const more = `<button type="button" class="board-more"${moreCount === 0 ? " hidden" : ""}>Show all ${rows.length} items (${moreCount} more)</button>`;
  const studio = selected ? `<aside class="board-studio" data-id="${escapeHtml(selected.id)}" aria-label="Studio chart">${chartCard(selected, cpi, true)}</aside>` : "";
  const bench = cpiBenchHtml(cpi);
  const aiSeries = byId.get(HERO_AI_ID);
  const aiChange = aiSeries && aiSeries.status === "available" ? changeFromRange(aiSeries, undefined) : null;
  const cheaperFloor = Math.floor(Math.abs((aiChange ?? (hero ? { percent: hero.llmPercent } : { percent: 99 })).percent) + 1e-9);
  const headline = `<h1 class="board-headline">AI got ${cheaperFloor}% cheaper. Your bills didn't.</h1>`;
  const cpiLine = cpiChange
    ? `Official CPI is up +${formatMagnitude(cpiChange.percent)}.`
    : "Official CPI is the comparison line on every chart.";
  const subhead = `<p class="board-subhead"><span class="board-asof">Updated ${escapeHtml(formatShortDate(updated))}.</span> Verified U.S. public data since Jan 2020. ${escapeHtml(cpiLine)} Every chart lists its source, units, and date.</p>`;
  return `<header class="board-mast"><div class="board-inner"><div class="board-brand"><div class="board-brand-copy"><p class="wordmark">${word}</p><p class="board-tagline">Tracking the Cost of Goods and Services in the Age of Abundance</p></div><div class="board-brand-meta">${themeToggle()}</div></div><nav class="section-nav" aria-label="Sections">${nav}</nav>${headline}${subhead}${twoEconomies({ aiSeries, aiChange, mortgage, beef, hero, cpiChange })}</div></header><main id="content"><section class="price-board" aria-label="Price board" data-board-src="${escapeHtml(src)}" data-selected="${escapeHtml(selectedId ?? "")}"><div class="board-card">${controls}<div class="board-stage"><div class="board-list">${listHead}<div class="tickers">${bench}${rows.map((row, index) => tickerRow(row, cpi, row.id === selectedId, index >= BOARD_PREVIEW)).join("")}</div>${more}</div>${studio}</div></div></section></main>`;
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
  indexLabel: string;
  group: "household" | "housing" | "ai";
  category: string;
  frequency: string;
  source: string;
  updated: string;
  rate: boolean;
  points: BoardPoint[];
}

export interface CompactBoardData {
  latest: string;
  chatgpt: string;
  events: { date: string; label: string }[];
  maxEvents: { date: string; label: string }[];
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
    const group = id === HERO_LLM_ID ? "ai" as const : series.section === "housing" ? "housing" as const : "household" as const;
    const index = isIndexUnits(series.units);
    rows.push({
      id,
      name: boardItemName(id, series.title),
      unit: HEADLINE_UNIT[id] ?? "",
      phrase: UNIT_PHRASE[id] ?? "",
      index,
      indexLabel: indexSourceLabel(series),
      group,
      category: categoryLabel(id, group),
      frequency: series.frequency,
      source: series.source_org,
      updated: series.last_updated,
      rate: isRateSeries(series),
      points: series.observations.map((observation) => ({ date: observation.date, value: observation.value })),
    });
  }
  if (rows.length === 0) return null;
  const listed = [cpi, ...rows.map((row) => byId.get(row.id)).filter((series): series is Series => series !== undefined)];
  return {
    latest: boardAsOf(listed),
    chatgpt: "2022-11-01",
    events: BOARD_EVENTS.map((event) => ({ date: event.date, label: event.label })),
    maxEvents: MAX_BOARD_EVENTS.map((event) => ({ date: event.date, label: event.label })),
    cpi: cpi.observations.map((observation) => ({ date: observation.date, value: observation.value })),
    rows,
  };
}

export function boardDataFile(byId: Map<string, Series>): { url: string; path: string; json: string } {
  const payload = compactBoardData(byId) ?? { latest: "", chatgpt: "2022-11-01", events: [], maxEvents: [], cpi: [], rows: [] };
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

function tickerRow(row: BoardRow, cpi: Series | undefined, selected: boolean, collapsed: boolean): string {
  const tone = row.cheaper ? "cheaper" : "pricier";
  const arrow = row.cheaper ? "▼" : "▲";
  const sign = row.cheaper ? "−" : "+";
  const sparkColor = row.cheaper ? SPARK_CHEAPER : SPARK_PRICIER;
  const spark = miniSparkline(row.series, row.from, { width: 160, height: 36, color: sparkColor });
  const drawerId = `drawer-${row.id}`;
  const search = `${row.name} ${row.id.replaceAll("-", " ")} ${row.category}`.toLowerCase();
  const unit = HEADLINE_UNIT[row.id] ?? "";
  const phrase = UNIT_PHRASE[row.id] ?? "";
  const aligned = cpi && cpi.status === "available" ? alignedItemCpi(row.series, cpi, row.from) : null;
  const cpiPercent = aligned?.cpiPercent ?? null;
  const annual = isRateSeries(row.series)
    ? null
    : annualizedPercent(row.change.start, row.change.end, row.change.startDate, row.change.endDate);
  const changeAttr = Number.isFinite(row.change.percent) ? ` data-change="${row.change.percent}"` : "";
  const cpiAttr = cpiPercent !== null ? ` data-cpi="${cpiPercent}"` : "";
  const figure = row.index
    ? `<span class="ticker-value ${tone}"><span aria-hidden="true">${arrow}</span> ${sign}${formatMagnitude(row.change.percent)}</span><span class="ticker-index-note">${escapeHtml(row.indexLabel)}</span>`
    : `<span class="ticker-value">${escapeHtml(row.headlinePrice)}</span><span class="change-pill ${tone}"><span aria-hidden="true">${arrow}</span> ${sign}${formatMagnitude(row.change.percent)}</span>`;
  const pace = annualRateHtml(annual);
  const collapsedClass = collapsed ? " is-collapsed" : "";
  const selectedClass = selected ? " is-selected" : "";
  const startYear = publishedStartYear(firstPublished(row.series)?.date);
  const startAttr = startYear ? ` data-start-year="${startYear}"` : "";
  const rateAttr = isRateSeries(row.series) ? ` data-rate="true"` : "";
  return `<article class="ticker${selectedClass}${collapsedClass}" data-id="${escapeHtml(row.id)}" data-name="${escapeHtml(search)}" data-label="${escapeHtml(row.name)}" data-tone="${tone}" data-group="${row.group}" data-category="${escapeHtml(row.category)}" data-unit="${escapeHtml(unit)}" data-phrase="${escapeHtml(phrase)}" data-index="${row.index ? "true" : "false"}" data-index-label="${escapeHtml(row.indexLabel)}" data-frequency="${escapeHtml(row.series.frequency)}"${startAttr}${changeAttr}${cpiAttr}${rateAttr}><h3 class="ticker-heading"><button type="button" class="ticker-toggle" aria-expanded="false" aria-controls="${drawerId}" aria-pressed="${selected ? "true" : "false"}"><span class="ticker-accent" aria-hidden="true"></span><span class="ticker-copy"><span class="ticker-name">${escapeHtml(row.name)}</span><span class="ticker-meta"><span class="ticker-cat">${escapeHtml(row.category)}</span>${pace}</span></span><span class="ticker-spark">${spark}</span><span class="ticker-figure">${figure}</span></button></h3><div class="ticker-drawer" id="${drawerId}" hidden>${drawerBody(row, cpi)}</div></article>`;
}

function annualRateHtml(value: number | null): string {
  return `<span class="annual-rate">${escapeHtml(formatAnnualRate(value))}</span>`;
}

function cpiBenchHtml(cpi: Series | undefined): string {
  if (!cpi || cpi.status !== "available") return "";
  const change = changeSince(cpi, HOUSEHOLD_BASE);
  if (!change) return "";
  const annual = annualizedPercent(change.start, change.end, change.startDate, change.endDate);
  const cheaper = change.percent < 0;
  const tone = cheaper ? "cheaper" : "pricier";
  const arrow = cheaper ? "▼" : "▲";
  const spark = miniSparkline(cpi, HOUSEHOLD_BASE, { width: 160, height: 36, color: SPARK_CPI, dash: "6 4" });
  const figure = `<span class="ticker-value ${tone}"><span aria-hidden="true">${arrow}</span> ${formatSignedPercent(change.percent)}</span><span class="ticker-index-note">BLS CPI-U</span>`;
  return `<article class="board-bench" data-id="cpi-u-headline" aria-label="Official inflation (CPI) benchmark"><div class="board-bench-row"><span class="ticker-accent" aria-hidden="true"></span><span class="ticker-copy"><span class="ticker-name">Official inflation (CPI)</span><span class="ticker-meta"><span class="board-bench-pace">${escapeHtml(fedTargetPace(annual))}</span></span></span><span class="ticker-spark">${spark}</span><span class="ticker-figure">${figure}</span></div></article>`;
}

function drawerBody(row: BoardRow, cpi: Series | undefined): string {
  return chartCard(row, cpi, false);
}

function chartCard(row: BoardRow, cpi: Series | undefined, studio: boolean): string {
  const arrow = row.cheaper ? "▼" : "▲";
  const sign = row.cheaper ? "−" : "+";
  const priceBit = row.index ? "" : row.headlinePrice ? `${row.headlinePrice}, ` : "";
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
  const seriesStart = firstPublished(row.series)?.date ?? row.from;
  const note = first ? dataStartsNote(HOUSEHOLD_BASE, first.date) : "";
  const noteHtml = note ? `<p class="drawer-note">${escapeHtml(note)}</p>` : `<p class="drawer-note" hidden></p>`;
  const events = cpi
    ? eventsForBoard(DEFAULT_RANGE, row.from, boardAsOf([row.series, cpi]), seriesStart)
    : [...BOARD_EVENTS];
  const chart = cpi && cpi.status === "available"
    ? boardCompareChart(namedSeries(row), { ...cpi, title: "Official CPI", series_id: "" }, row.from, 360, events)
    : null;
  const charts = cpi && cpi.status === "available" && chart
    ? `<div class="board-chart-card"><div class="studio-head"><p class="studio-title">${escapeHtml(row.name)}</p><div class="view-pills" role="group" aria-label="Chart view"><button type="button" class="view-pill" data-view="total" aria-pressed="true">Total</button><button type="button" class="view-pill" data-view="yearly" aria-pressed="false">By year</button></div></div><p class="board-readout">${readoutLine(row, cpiPercent)}</p><div class="board-plot"><div class="board-legend">${legendHtml(chart.legend)}</div><div class="chart-sizes"><div class="board-crosshair" hidden aria-hidden="true"></div>${boardFigure(row, cpi, 360, events)}${boardFigure(row, cpi, 720, events)}</div></div></div>`
    : "";
  const href = SECTION_HREF[row.series.section] ?? "/";
  const sectionLabel = row.group === "ai" ? "All AI prices" : row.group === "housing" ? "Housing charts" : "Household prices";
  const share = `<button type="button" class="board-share">↗ Share</button>`;
  const titleClass = studio ? "studio-headline" : "drawer-headline";
  return `<p class="${titleClass}">${escapeHtml(headline)}</p><p class="drawer-compare">${escapeHtml(compare)}</p>${noteHtml}${charts}<p class="drawer-foot">${escapeHtml(footerLine(row, cpi))}</p><p class="drawer-more"><a href="${escapeHtml(href)}">${escapeHtml(sectionLabel)}</a>${share}</p>`;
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
  const arrow = row.cheaper ? "▼" : "▲";
  const change = `${arrow} ${formatSignedPercent(row.change.percent)} since ${shortMonthYear(row.change.startDate)}`;
  const cpi = cpiPercent !== null && Number.isFinite(cpiPercent) ? `CPI ${formatSignedPercent(cpiPercent)}` : "CPI";
  const price = row.index ? change : `${row.headlinePrice} · ${change}`;
  if (row.index) {
    return `${escapeHtml(when)} · ${escapeHtml(change)} · <span class="board-readout-cpi">${escapeHtml(cpi)}</span>`;
  }
  return `${escapeHtml(when)} · ${escapeHtml(price)} · <span class="board-readout-cpi">${escapeHtml(cpi)}</span>`;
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
  if (isIndexUnits(series.units)) return "";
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
