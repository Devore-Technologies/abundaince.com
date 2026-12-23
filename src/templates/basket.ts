/** Household-only "What's your real inflation?" card. No AI token series. */

import type { Series } from "../schema/index.ts";
import {
  BOARD_RANGES,
  CAGR_MIN_YEARS,
  annualizedFromPercent,
  annualizedPercent,
  boardAsOf,
  changeFromBoardRange,
  fedTargetPace,
  formatAnnualRate,
  formatSignedPercent,
  round1,
  rangeSinceLabel,
  spanYears,
  type BoardRangeId,
} from "./board-range.ts";

export { rangeSinceLabel } from "./board-range.ts";

export const BASKET_ITEMS = [
  { id: "mortgage", seriesId: "mortgage-payment-median-home", label: "New mortgage", weight: 40 },
  { id: "groceries", seriesId: "groceries", label: "Family groceries", weight: 25 },
  { id: "car_insurance", seriesId: "car-insurance", label: "Car insurance", weight: 20 },
  { id: "childcare", seriesId: "childcare", label: "Childcare", weight: 20 },
  { id: "renting", seriesId: "rents", label: "Renting", weight: 35 },
] as const;

export type BasketItemId = (typeof BASKET_ITEMS)[number]["id"];

export const DEFAULT_BASKET: readonly BasketItemId[] = ["mortgage", "groceries", "car_insurance"];

export function parseBasket(value: string | null | undefined): BasketItemId[] {
  if (value == null) return [...DEFAULT_BASKET];
  const known = new Set<string>(BASKET_ITEMS.map((item) => item.id));
  const seen = new Set<BasketItemId>();
  for (const part of value.split(",")) {
    const id = part.trim();
    if (known.has(id)) seen.add(id as BasketItemId);
  }
  return BASKET_ITEMS.map((item) => item.id).filter((id) => seen.has(id));
}

export function encodeBasket(ids: readonly BasketItemId[]): string {
  return BASKET_ITEMS.map((item) => item.id).filter((id) => ids.includes(id)).join(",");
}

export function normalizedWeights(ids: readonly BasketItemId[]): Map<BasketItemId, number> {
  const selected = BASKET_ITEMS.filter((item) => ids.includes(item.id));
  const total = selected.reduce((sum, item) => sum + item.weight, 0);
  const map = new Map<BasketItemId, number>();
  if (!(total > 0)) return map;
  for (const item of selected) map.set(item.id, item.weight / total);
  return map;
}

export function weightedBasketRate(
  percents: ReadonlyMap<BasketItemId, number | null | undefined>,
  ids: readonly BasketItemId[],
): number | null {
  let sum = 0;
  let mass = 0;
  for (const item of BASKET_ITEMS) {
    if (!ids.includes(item.id)) continue;
    const percent = percents.get(item.id);
    if (typeof percent !== "number" || !Number.isFinite(percent) || item.weight <= 0) continue;
    sum += percent * item.weight;
    mass += item.weight;
  }
  if (!(mass > 0)) return null;
  return sum / mass;
}

export function basketGap(basket: number | null, cpi: number | null): number | null {
  if (basket == null || cpi == null || !Number.isFinite(basket) || !Number.isFinite(cpi)) return null;
  return basket - cpi;
}

export function gapCopy(gap: number | null, annualized = true): string {
  if (gap == null || !Number.isFinite(gap)) return "";
  const rounded = Math.round(gap * 10) / 10;
  if (Math.abs(rounded) < 0.05) return "in line with official inflation";
  const unit = annualized ? "%/yr" : "%";
  if (rounded > 0) return `▲ +${rounded.toFixed(1)}${unit} faster than official inflation`;
  return `▼ −${Math.abs(rounded).toFixed(1)}${unit} slower than official inflation`;
}

export function basketAnnualRate(basketPct: number | null, years: number | null): number | null {
  if (basketPct == null || years == null || !Number.isFinite(basketPct) || !Number.isFinite(years)) return null;
  return annualizedFromPercent(basketPct, years);
}

export function paceGapCopy(
  basketPct: number | null,
  cpiPct: number | null,
  years: number | null,
  basketAnnual: number | null,
  cpiAnnual: number | null,
): string {
  const useAnnual = years != null
    && years >= CAGR_MIN_YEARS
    && basketAnnual != null
    && cpiAnnual != null
    && Number.isFinite(basketAnnual)
    && Number.isFinite(cpiAnnual);
  if (useAnnual) return gapCopy(round1(round1(basketAnnual) - round1(cpiAnnual)), true);
  const total = basketGap(basketPct, cpiPct);
  if (total == null) return gapCopy(total, false);
  return gapCopy(round1(round1(basketPct!) - round1(cpiPct!)), false);
}

export function barWidths(basket: number | null, cpi: number | null): { basket: number; cpi: number } {
  const basketAbs = basket != null && Number.isFinite(basket) ? Math.abs(basket) : 0;
  const cpiAbs = cpi != null && Number.isFinite(cpi) ? Math.abs(cpi) : 0;
  const max = Math.max(basketAbs, cpiAbs, 1);
  return {
    basket: (basketAbs / max) * 100,
    cpi: (cpiAbs / max) * 100,
  };
}

export function signedPercentLabel(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "";
  const arrow = value < 0 ? "▼" : "▲";
  return `${arrow} ${formatSignedPercent(value)}`;
}

export interface BasketItemView {
  id: BasketItemId;
  seriesId: string;
  label: string;
  weight: number;
  percents: Record<BoardRangeId, number | null>;
  source: string;
  updated: string;
}

export interface BasketCardData {
  items: BasketItemView[];
  cpi: Record<BoardRangeId, number | null>;
  cpiAnnual: Record<BoardRangeId, number | null>;
  years: Record<BoardRangeId, number | null>;
  updated: string;
  selected: BasketItemId[];
  range: BoardRangeId;
}

export function basketCardData(
  byId: Map<string, Series>,
  options: { selected?: readonly BasketItemId[]; range?: BoardRangeId } = {},
): BasketCardData | null {
  const cpi = byId.get("cpi-u-headline");
  if (!cpi || cpi.status !== "available") return null;
  const items: BasketItemView[] = [];
  for (const spec of BASKET_ITEMS) {
    const series = byId.get(spec.seriesId);
    if (!series || series.status !== "available") continue;
    items.push({
      id: spec.id,
      seriesId: spec.seriesId,
      label: spec.label,
      weight: spec.weight,
      percents: emptyRangePercents(),
      source: series.source_org,
      updated: series.last_updated,
    });
  }
  if (items.length === 0) return null;
  const listed = [cpi, ...items.map((item) => byId.get(item.seriesId)).filter((series): series is Series => series !== undefined)];
  const latest = boardAsOf(listed);
  const cpiPercents = emptyRangePercents();
  const cpiAnnual = emptyRangePercents();
  const years = emptyRangePercents();
  for (const range of BOARD_RANGES) {
    const change = changeFromBoardRange(cpi, range, latest);
    cpiPercents[range] = finiteOrNull(change?.percent);
    if (change) {
      const span = spanYears(change.startDate, change.endDate);
      years[range] = Number.isFinite(span) ? span : null;
      cpiAnnual[range] = annualizedPercent(change.start, change.end, change.startDate, change.endDate);
    }
    for (const item of items) {
      const series = byId.get(item.seriesId);
      item.percents[range] = series ? finiteOrNull(changeFromBoardRange(series, range, latest)?.percent) : null;
    }
  }
  const available = new Set(items.map((item) => item.id));
  const selected = (options.selected ?? DEFAULT_BASKET).filter((id) => available.has(id));
  return {
    items,
    cpi: cpiPercents,
    cpiAnnual,
    years,
    updated: latestUpdated(items, cpi),
    selected,
    range: options.range ?? "2020",
  };
}

export function renderRealInflation(byId: Map<string, Series>): string {
  const data = basketCardData(byId);
  if (!data) return "";
  const range = data.range;
  const percents = new Map(data.items.map((item) => [item.id, item.percents[range]] as const));
  const basket = weightedBasketRate(percents, data.selected);
  const cpi = data.cpi[range];
  const years = data.years[range];
  const cpiAnnual = data.cpiAnnual[range];
  const empty = data.selected.length === 0 || basket == null;
  const basketAnnual = empty ? null : basketAnnualRate(basket, years);
  const widths = barWidths(empty ? null : basket, empty ? null : cpi);
  const selectedSet = new Set(data.selected);
  const rows = data.items.map((item) => rowHtml(item, range, selectedSet.has(item.id))).join("");
  const picks = data.items.map((item) => pickHtml(item, selectedSet.has(item.id))).join("");
  const allOn = data.items.every((item) => selectedSet.has(item.id));
  const cpiAttrs = BOARD_RANGES.map((id) => ` data-cpi-${id}="${attrNumber(data.cpi[id])}"`).join("");
  const annualAttrs = BOARD_RANGES.map((id) => ` data-cpi-annual-${id}="${attrNumber(data.cpiAnnual[id])}"`).join("");
  const yearAttrs = BOARD_RANGES.map((id) => ` data-years-${id}="${attrNumber(data.years[id])}"`).join("");
  const basketLabel = empty ? "" : signedPercentLabel(basket);
  const cpiLabel = cpi == null ? "" : formatSignedPercent(cpi);
  const basketPace = empty || basketAnnual == null ? "" : formatAnnualRate(basketAnnual);
  const cpiPace = cpiAnnual == null ? "" : fedTargetPace(cpiAnnual);
  const gap = empty ? "" : paceGapCopy(basket, cpi, years, basketAnnual, cpiAnnual);
  const basketTone = basket != null && basket < 0 ? "cheaper" : "pricier";
  const sources = uniqueSources(data.items);
  const weightLine = BASKET_ITEMS.map((item) => `${item.label} ${item.weight}`).join(", ");
  return `<section class="real-inflation" id="real-inflation" data-range="${escapeHtml(range)}"${cpiAttrs}${annualAttrs}${yearAttrs}><div class="real-inflation-inner"><article class="real-inflation-card"><p class="basket-kicker">YOUR HOUSEHOLD BILLS</p><h2>What's your real inflation?</h2><p class="basket-lede">Pick the bills you pay to compare your yearly pace against official inflation.</p><div class="basket-list" role="list" aria-label="Bills in your basket">${rows}</div><div class="basket-add-wrap"><button type="button" class="basket-add" aria-expanded="false" aria-controls="basket-picker"${allOn ? " hidden" : ""}>+ Add a bill</button><div id="basket-picker" class="basket-picker" hidden role="listbox" aria-label="Add a household bill">${picks}</div></div><div class="basket-readout"${empty ? " hidden" : ""}><div class="basket-figure ${basketTone}"><p class="basket-figure-name">Your basket</p><p class="basket-figure-value">${escapeHtml(basketLabel)}</p><p class="basket-figure-pace">${escapeHtml(basketPace)}</p><p class="basket-figure-hint">${escapeHtml(rangeSinceLabel(range))}</p></div><div class="basket-figure cpi"><p class="basket-figure-name">Official inflation (CPI)</p><p class="basket-figure-value">${escapeHtml(cpiLabel)}</p><p class="basket-figure-pace">${escapeHtml(cpiPace)}</p></div></div><p class="basket-gap"${empty ? " hidden" : ""}>${escapeHtml(gap)}</p><p class="basket-empty"${empty ? "" : " hidden"}>Pick at least one household bill.</p><div class="basket-bars" aria-hidden="true"><div class="basket-bar-row"><span class="basket-bar-name">Your basket</span><div class="basket-bar-track"><span class="basket-bar-fill basket" style="width: ${widths.basket.toFixed(1)}%"></span></div></div><div class="basket-bar-row"><span class="basket-bar-name">Official inflation</span><div class="basket-bar-track"><span class="basket-bar-fill cpi" style="width: ${widths.cpi.toFixed(1)}%"></span></div></div></div><details class="basket-notes"><summary>How this is weighted</summary><p>Illustrative household weights, scaled to the bills you pick: ${escapeHtml(weightLine)}. Car insurance uses the BLS motor vehicle insurance index. Not a forecast, and not a claim that AI moved a household bill.</p></details><p class="basket-source">Source: ${escapeHtml(sources)}. Updated ${escapeHtml(formatShortDate(data.updated))}. <a href="/methodology/">How we measure</a>.</p><span class="basket-share-wrap"><button type="button" class="basket-share">Share my card</button><span class="basket-share-status" role="status"></span></span></article></div></section>`;
}

function rowHtml(item: BasketItemView, range: BoardRangeId, on: boolean): string {
  const percent = item.percents[range];
  const tone = percent != null && percent < 0 ? "cheaper" : "pricier";
  const label = signedPercentLabel(percent) || "no published value";
  const attrs = BOARD_RANGES.map((id) => ` data-p-${id}="${attrNumber(item.percents[id])}"`).join("");
  return `<div class="basket-row" role="listitem" data-item="${escapeHtml(item.id)}" data-weight="${item.weight}" data-label="${escapeHtml(item.label)}" aria-pressed="${on ? "true" : "false"}"${on ? "" : " hidden"}${attrs}><span class="basket-row-name">${escapeHtml(item.label)}</span><span class="basket-row-pct ${tone}">${escapeHtml(label)}</span><button type="button" class="basket-row-remove" aria-label="Remove ${escapeHtml(item.label)}">×</button></div>`;
}

function pickHtml(item: BasketItemView, on: boolean): string {
  return `<button type="button" class="basket-pick" data-item="${escapeHtml(item.id)}" role="option"${on ? " hidden" : ""}>${escapeHtml(item.label)}</button>`;
}

function emptyRangePercents(): Record<BoardRangeId, number | null> {
  return { "1y": null, chatgpt: null, "2020": null, "2008": null, "2000": null, "1980": null, max: null };
}

function finiteOrNull(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function attrNumber(value: number | null): string {
  return value == null ? "" : String(value);
}

function uniqueSources(items: readonly BasketItemView[]): string {
  const names: string[] = [];
  for (const item of items) {
    if (!names.includes(item.source)) names.push(item.source);
  }
  if (names.length === 0) return "published household series";
  if (names.length === 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

function latestUpdated(items: readonly BasketItemView[], cpi: Series): string {
  const dates = [...items.map((item) => item.updated), cpi.last_updated].filter(Boolean).sort();
  return dates.at(-1) ?? "";
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatShortDate(date: string): string {
  if (!date) return "";
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  const day = Number(date.slice(8, 10));
  if (!Number.isFinite(day) || date.length < 10) return `${month} ${date.slice(0, 4)}`;
  return `${month} ${day}, ${date.slice(0, 4)}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
