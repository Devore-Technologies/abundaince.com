/** Home-page Chart of the Century fan. Real BLS CPI-U only. No AI cause claims. */

import {
  FAN_WINDOWS,
  asOfCopy,
  fanAnnualPercent,
  fanChart,
  formatFanAnnual,
  formatSignedPercent,
  groupedFan,
  loadFanCatalog,
  shortMonthYear,
  type FanLine,
  type FanWindow,
  unitsCopy,
} from "../chart/fan.ts";

export function renderFanChart(): string {
  const catalog = loadFanCatalog();
  const windows = FAN_WINDOWS.map((window) => windowBlock(catalog, window)).join("");
  return `<section class="century" id="chart-of-the-century" data-window="2000"><div class="century-inner"><article class="century-card"><div class="century-head"><div class="century-copy"><p class="century-kicker">CHART OF THE CENTURY</p><h2>What got more expensive, what got cheaper</h2><p class="century-lede">Price change <span class="century-since">since Jan 2000</span>, compared with official CPI. Red rose faster than CPI in this window. Blue rose slower or fell.</p></div><div class="century-toggle" role="group" aria-label="Timeframe"><button type="button" class="century-pill" data-window="2000" aria-pressed="true">Since 2000</button><button type="button" class="century-pill" data-window="2020" aria-pressed="false">Since 2020</button><button type="button" class="century-pill" data-window="max" aria-pressed="false">Max</button></div></div>${windows}<ul class="century-legend" aria-label="Chart legend"><li><span class="century-swatch faster" aria-hidden="true"></span><span>▲ Rose faster than CPI</span></li><li><span class="century-swatch slower" aria-hidden="true"></span><span>▼ Fell or rose slower than CPI</span></li><li><span class="century-swatch cpi" aria-hidden="true"></span><span>dashed Official CPI</span></li></ul><p class="century-source">Source: U.S. Bureau of Labor Statistics, CPI-U, not seasonally adjusted. <span class="century-units">${escapeHtml(unitsCopy("2000"))}</span>. Updated ${escapeHtml(asOfCopy(catalog.latest_month))}. Oct 2025 not published by BLS.</p></article></div></section>`;
}

function windowBlock(catalog: ReturnType<typeof loadFanCatalog>, window: FanWindow): string {
  const hidden = window === "2000" ? "" : " hidden";
  const lines = fanChart(catalog, window, 360).lines;
  const groups = groupedFan(lines);
  const extraNote = window === "max"
    ? `<p class="century-note">Each line is 0% in the first month BLS published it. Start years sit on the labels and in the list. Smartphones start Dec 2019.</p>`
    : window === "2020"
      ? `<p class="century-note">BLS smartphones index starts Dec 2019.</p>`
      : "";
  const axisNote = window === "max"
    ? `<p class="century-axis-note">×2 means twice the starting price. −50% means half.</p>`
    : "";
  const latest = groups.cpi?.endDate ?? catalog.latest_month;
  const cpiFrom = window === "max" && groups.cpi ? ` from ${shortMonth(groups.cpi.startDate)}` : "";
  const readout = `${shortMonth(latest)} · Official CPI ${groups.cpi ? formatSignedPercent(groups.cpi.endPercent) : ""}${cpiFrom}`;
  const label = escapeHtml(ariaLabel(window, lines));
  return `<div class="century-window" data-window="${window}"${hidden}><p class="century-readout">${escapeHtml(readout.trim())}</p><p class="century-load-error" hidden>Max history did not load. <button type="button" class="century-retry">Try again</button></p><div class="century-crosshair" hidden aria-hidden="true"></div><div class="chart-sizes century-sizes"><figure class="chart century-chart size-360" data-fan-size="360" data-snap="x" tabindex="0" aria-label="${label}"></figure><figure class="chart century-chart size-720" data-fan-size="720" data-snap="x" tabindex="0" aria-label="${label}"></figure><figure class="chart century-chart size-wide" data-fan-size="1100" data-snap="x" tabindex="0" aria-label="${label}"></figure></div>${axisNote}${rankedList(groups, window)}${extraNote}</div>`;
}

function rankedList(groups: ReturnType<typeof groupedFan>, window: FanWindow): string {
  const faster = groups.faster.map((line) => rankRow(line, "faster", window)).join("");
  const slower = groups.slower.map((line) => rankRow(line, "slower", window)).join("");
  return `<div class="century-ranks"><section class="century-rank" aria-label="Rose faster than CPI"><h3>Rose faster than CPI ▲</h3><ol>${faster}</ol></section><section class="century-rank" aria-label="Fell or rose slower than CPI"><h3>Fell or rose slower than CPI ▼</h3><ol>${slower}</ol></section></div>`;
}

function rankRow(line: FanLine, group: "faster" | "slower", window: FanWindow): string {
  const mark = group === "faster" ? "▲" : "▼";
  const annual = formatFanAnnual(fanAnnualPercent(line.start, line.end, line.startDate, line.endDate));
  const annualHtml = annual ? `<span class="century-rank-annual">${escapeHtml(annual)}</span>` : "";
  const startHtml = window === "max"
    ? `<span class="century-rank-start">from ${escapeHtml(shortMonthYear(line.startDate))}</span>`
    : "";
  return `<li><button type="button" class="century-rank-row ${group}" data-series="${escapeHtml(line.id)}" aria-pressed="false"><span class="century-rank-name">${escapeHtml(line.title)}${startHtml}</span><span class="century-rank-pct"><span class="century-rank-total">${mark} ${escapeHtml(formatSignedPercent(line.endPercent))}</span>${annualHtml}</span></button></li>`;
}

function ariaLabel(window: FanWindow, lines: readonly FanLine[]): string {
  const names = lines.map((line) => `${line.title} ${formatSignedPercent(line.endPercent)}`).join(". ");
  return `${unitsCopy(window)}. ${names} A month with no published value is a gap.`;
}

function shortMonth(date: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${date.slice(0, 4)}`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
