/** HTML pages. Calls the chart function. Does not fetch or validate files. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seriesToChart, type ChartResult } from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { formatMonth, isIsoDate } from "../schema/index.ts";
import { SECTION_PAGES } from "./sections.ts";

export { SECTION_PAGES } from "./sections.ts";

const templateDir = dirname(fileURLToPath(import.meta.url));

export const stylesheet = readFileSync(join(templateDir, "site.css"), "utf8");
export const chartScript = readFileSync(join(templateDir, "chart.js"), "utf8");

export interface SitePage {
  path: string;
  html: string;
}

const NAV = [
  { href: "/", id: "home", label: "Home" },
  { href: "/ai-deflation/", id: "ai-deflation", label: "AI" },
  { href: "/cpi/", id: "cpi", label: "CPI" },
  { href: "/realflation/", id: "realflation", label: "Household" },
  { href: "/housing/", id: "housing", label: "Housing" },
  { href: "/methodology/", id: "methodology", label: "Methodology" },
];

const STALE_MS = 180 * 24 * 60 * 60 * 1000;

export function renderSeriesCard(series: Series, options?: { compareWith?: Series; heading?: "h1" | "h3"; reference?: Series }): string {
  const heading = options?.heading ?? "h3";
  if (series.status !== "available") {
    return `<article class="card missing"><${heading}>${escapeHtml(series.title)}</${heading}><p class="unavailable">Series not available yet</p><p class="caption">${escapeHtml(series.description)}</p></article>`;
  }

  const partner = options?.compareWith?.status === "available" ? options.compareWith : undefined;
  const level = seriesToChart(series, { transform: "level", title: series.title });
  const charts = [figure(level, [series], "level", options?.reference)];
  if (partner) {
    const from = laterStart(series, partner);
    const sameIndex = indexBase(series.units) !== null && indexBase(series.units) === indexBase(partner.units);
    if (partner.units !== series.units && !sameIndex) {
      charts.push(figure(seriesToChart([series, partner], { transform: "index100", from, title: `${series.title} and ${partner.title}` }), [series, partner], "index100", options?.reference));
    }
    const changeName = series.frequency === "weekly" && partner.frequency === "weekly" ? "52-week change" : "Change from a year earlier";
    charts.push(figure(seriesToChart([series, partner], { transform: "yoy", from, title: changeName }), [series, partner], "yoy", options?.reference));
    if (series.series_id === "CPIAUCSL" || series.series_id === "CPILFESL") {
      charts.push(figure(seriesToChart([series, partner], { transform: "mom", from, title: "Change from the previous month" }), [series, partner], "mom", options?.reference));
    }
  } else {
    const ownChange = seriesToChart(series, { transform: "yoy", title: "Change from a year earlier" });
    if (!ownChange.svg.includes("latest plotted value none")) charts.push(figure(ownChange, [series], "yoy", options?.reference));
  }

  const badge = series.derived
    ? `<p class="badge">Derived</p>`
    : series.estimate
      ? `<p class="badge">Estimate</p>`
      : "";
  return `<article class="series">${badge}<${heading}>${escapeHtml(series.title)}</${heading}><p class="caption">${escapeHtml(series.description)}</p>${latestLine(series)}${charts.join("")}${notesBlock(series, partner, options?.reference)}${dataBlock(series)}<p><a href="/data/${escapeHtml(series.id)}.json">Data file</a></p></article>`;
}

export function renderSite(series: Series[]): SitePage[] {
  assertCatalog(series);
  const byId = new Map(series.map((item) => [item.id, item]));
  const reference = byId.get("cpi-u-headline");
  const pages: SitePage[] = [
    { path: "index.html", html: document({ title: "abundAInce", current: "home", body: renderHome(byId) }) },
    { path: "methodology/index.html", html: document({ title: "Methodology", current: "methodology", body: renderMethod() }) },
    { path: "method/index.html", html: document({ title: "Methodology", current: "methodology", body: renderMethod() }) },
    { path: "404.html", html: document({ title: "Page not found", current: "", body: `<h1>Page not found</h1><p>This page is not on the tracker.</p><p><a href="/">Back to the home page</a></p>` }) },
  ];

  for (const section of SECTION_PAGES) {
    const cards = section.seriesIds.map((id) => {
      const item = byId.get(id);
      if (!item) return "";
      return renderSeriesCard(item, { compareWith: partnerFor(item, byId), reference });
    });
    pages.push({
      path: `${section.id}/index.html`,
      html: document({
        title: section.title,
        current: section.id,
        body: `<section class="section section-${section.id}"><h1>${escapeHtml(section.title)}</h1><p class="lede">${escapeHtml(section.lede)}</p>${cards.join("")}</section>`,
      }),
    });
  }

  for (const item of series) {
    pages.push({
      path: `series/${item.id}/index.html`,
      html: document({
        title: item.title,
        current: item.section,
        body: renderSeriesCard(item, { compareWith: partnerFor(item, byId), heading: "h1", reference }),
      }),
    });
  }
  return pages;
}

function renderHome(byId: Map<string, Series>): string {
  const sections = SECTION_PAGES.map((section) => {
    const cards = section.seriesIds
      .map((id) => byId.get(id))
      .filter((item): item is Series => item !== undefined)
      .map((item) => renderCompactCard(item))
      .join("");
    return `<section class="section section-${section.id}" id="${section.id}"><h2>${escapeHtml(section.title)}</h2><p class="lede">${escapeHtml(section.lede)}</p><div class="cards">${cards}</div><p><a href="/${section.id}/">Open ${escapeHtml(section.title)}</a></p></section>`;
  }).join("");
  return `${renderBenchmark(byId)}${sections}`;
}

function renderBenchmark(byId: Map<string, Series>): string {
  const headline = byId.get("cpi-u-headline");
  const core = byId.get("cpi-u-core");
  if (!headline || headline.status !== "available" || !core || core.status !== "available") {
    return `<section class="benchmark"><h2>Prices</h2><p class="unavailable">Series not available yet</p></section>`;
  }
  const level = seriesToChart([headline, core], {
    transform: "level",
    from: "2000-01-01",
    title: "Headline and core CPI",
  });
  const change = seriesToChart([headline, core], {
    transform: "yoy",
    from: "2000-01-01",
    title: "Change from a year earlier",
  });
  return `<section class="benchmark" id="benchmark"><h2>Prices</h2><p class="lede">Headline and core CPI since 2000. A missing month stays blank.</p>${latestLine(headline)}${figure(level, [headline, core], "level", headline)}${figure(change, [headline, core], "yoy", headline)}</section>`;
}

function renderMethod(): string {
  return `<article class="method-page"><h1>Methodology</h1><p class="lede">Every number on this site is copied from a public source, or calculated from those copies. Nothing is filled in.</p><h2>What a chart shows</h2><ul><li>The line is the published series. A month with no published value is a gap, not a guess.</li><li>Hover a point on a large screen, or tap it on a phone. Arrow keys move across points. The tip shows the value, date, units, series ID, source, frequency, last updated date, and notes.</li><li>The source line under the chart stays visible. Notes and the data table sit behind the chart.</li><li>A blue line and an orange line are the two series in the legend. Color is not the only label.</li><li>Indexing to 100, or a percent change, only rescales published pairs. If either value is missing, that point is omitted.</li><li>A weekly or irregular series drawn with a monthly series uses the last published value in each month. Values are not averaged.</li></ul><h2>Flags</h2><ul><li>Derived means the value is calculated from other published series. The formula is in Notes. A missing input stays blank.</li><li>Estimate means a number attributes a change to AI. The method is printed with it.</li><li>Stale means an Epoch AI file was last updated more than six months before the latest headline CPI month.</li></ul><h2>What is left out</h2><p>Case-Shiller, Zillow, NAR existing-home prices, KBB, Manheim, and Truflation are not shown. The tracker uses U.S. government series, the public Freddie Mac mortgage rate, and Epoch AI prices under Creative Commons Attribution 4.0.</p><p><a href="/">Back to the tracker</a></p></article>`;
}

function renderCompactCard(series: Series): string {
  if (series.status !== "available") {
    return `<article class="card missing"><h3><a href="/series/${escapeHtml(series.id)}/">${escapeHtml(series.title)}</a></h3><p class="unavailable">Series not available yet</p><p class="caption">${escapeHtml(series.description)}</p></article>`;
  }
  return `<article class="card"><h3><a href="/series/${escapeHtml(series.id)}/">${escapeHtml(series.title)}</a></h3>${latestLine(series)}${sourceLine(series)}</article>`;
}

function figure(result: ChartResult, seriesList: Series[], transform: "level" | "yoy" | "mom" | "index100", reference: Series | undefined): string {
  const payload = {
    series: seriesList.map((series) => ({
      name: series.title,
      units: unitsFor(series, transform, seriesList),
      id: series.series_id,
      source: series.source_org,
      url: series.source_url,
      frequency: series.frequency,
      updated: series.last_updated,
      stale: isStale(series, reference),
      notes: citationNotes(series, reference, seriesList),
    })),
    points: result.points.map((point) => ({
      s: point.seriesIndex,
      date: point.date,
      value: point.value,
      x: Math.round(point.x * 10) / 10,
      y: Math.round(point.y * 10) / 10,
      note: point.note ?? "",
    })),
  };
  const caption = chartCaption(seriesList[0], transform);
  return `<figure class="chart" tabindex="0" aria-label="${escapeHtml(`${caption} Arrow keys read each point. Escape closes the tip.`)}">${result.svg}<script type="application/json" class="chart-data">${jsonForScript(payload)}</script><figcaption><p class="caption">${escapeHtml(caption)}</p>${seriesList.map((series) => sourceLine(series, unitsFor(series, transform, seriesList))).join("")}</figcaption></figure>`;
}

function chartCaption(series: Series | undefined, transform: "level" | "yoy" | "mom" | "index100"): string {
  if (transform === "yoy") return "Change from a year earlier. A missing month is skipped.";
  if (transform === "mom") return "Change from the previous month. A missing month is skipped.";
  if (transform === "index100") return "Indexed to 100 at the first shared published point.";
  return series?.description ?? "Published values.";
}

function citationNotes(series: Series, reference: Series | undefined, seriesList: Series[]): string[] {
  const notes: string[] = [];
  if (series.estimate) notes.push("Estimate.");
  if (series.derived) notes.push("Derived.");
  if (isStale(series, reference)) {
    const latest = reference ? [...reference.observations].reverse().find((observation) => observation.value !== null) : undefined;
    const asOf = latest ? ` (${formatMonth(latest.date)})` : "";
    notes.push(`Stale. ${series.source_org} last updated this file on ${series.last_updated}, more than six months before the latest headline CPI month${asOf}.`);
  }
  if (series.method_notes.trim()) notes.push(series.method_notes.trim());
  const partner = seriesList.find((item) => item.id !== series.id);
  if (partner && series.frequency === "weekly" && partner.frequency === "monthly") {
    notes.push("The weekly series is plotted with the monthly series using the last published weekly value in each month. Weeks are not averaged. A month with no published week is left blank.");
  }
  if (partner && series.frequency === "irregular" && partner.frequency === "monthly") {
    notes.push("The irregular series is plotted with the monthly series using the last published value in each month. Values are not averaged. A month with no published observation is left blank.");
  }
  if (seriesList.length > 1) notes.push("A percent change is the ratio of two published values. If either value is missing, that change is omitted.");
  const blanks = series.observations.filter((observation) => observation.value === null);
  if (blanks.length === 1) notes.push(`${formatMonth(blanks[0].date)} has no published value. It is left blank, not estimated.`);
  else if (blanks.length > 1) {
    const labels = blanks.slice(0, 8).map((observation) => formatMonth(observation.date));
    const extra = blanks.length > labels.length ? `, and ${blanks.length - labels.length} more` : "";
    notes.push(`No published value, left blank: ${labels.join(", ")}${extra}.`);
  }
  return notes;
}

function notesBlock(series: Series, partner: Series | undefined, reference: Series | undefined): string {
  const notes = citationNotes(series, reference, partner ? [series, partner] : [series]);
  if (notes.length === 0) return "";
  return `<details class="notes"><summary>Notes</summary>${notes.map((note) => `<p>${escapeHtml(note)}</p>`).join("")}</details>`;
}

function dataBlock(series: Series): string {
  return `<details class="data"><summary>Data table</summary>${renderTable(series)}</details>`;
}

function isStale(series: Series, reference: Series | undefined): boolean {
  if (series.source_org !== "Epoch AI" || !reference || !isIsoDate(series.last_updated)) return false;
  const latest = [...reference.observations].reverse().find((observation) => observation.value !== null);
  if (!latest) return false;
  const updated = Date.parse(`${series.last_updated}T00:00:00Z`);
  const asOf = Date.parse(`${latest.date}T00:00:00Z`);
  return asOf - updated > STALE_MS;
}

function unitsFor(series: Series, transform: "level" | "yoy" | "mom" | "index100", seriesList: Series[]): string {
  const mixedWeekly = seriesList.some((item) => item.frequency === "weekly") && seriesList.some((item) => item.frequency === "monthly");
  if (transform === "yoy" && series.frequency === "weekly" && !mixedWeekly) return `52-week percent change, computed from ${series.units}`;
  if (transform === "yoy") return `12-month percent change, computed from ${series.units}`;
  if (transform === "mom") return `1-month percent change, computed from ${series.units}`;
  if (transform === "index100") return `Index, 100 at the first shared published month. Original units: ${series.units}`;
  return series.units;
}

function sourceLine(series: Series, units = series.units): string {
  const org = series.source_url
    ? `<a href="${escapeHtml(series.source_url)}">${escapeHtml(series.source_org)}</a>`
    : escapeHtml(series.source_org);
  const id = series.series_id ? ` Series ID: ${escapeHtml(series.series_id)}.` : "";
  const frequency = series.frequency ? ` Frequency: ${escapeHtml(series.frequency)}.` : "";
  return `<p class="source">Source: ${org}.${id} Units: ${escapeHtml(units)}.${frequency} Last updated: ${escapeHtml(series.last_updated)}.</p>`;
}

function laterStart(left: Series, right: Series): string | undefined {
  const a = left.observations[0]?.date;
  const b = right.observations[0]?.date;
  if (!a || !b) return undefined;
  const start = a > b ? a : b;
  if (left.frequency === "weekly" || right.frequency === "weekly" || left.frequency === "irregular" || right.frequency === "irregular") {
    return `${start.slice(0, 7)}-01`;
  }
  return start;
}

function indexBase(units: string): string | null {
  if (/^Index/.test(units) && /1982-1984|1982-84|1982–84/.test(units)) return "1982-84";
  if (/^Index/.test(units) && /1997/.test(units)) return "1997";
  return null;
}

function latestLine(series: Series): string {
  const latest = [...series.observations].reverse().find((observation) => observation.value !== null);
  if (!latest || latest.value === null) return `<p class="latest">${escapeHtml(series.title)}: no published value.</p>`;
  const when = series.frequency === "weekly" || series.frequency === "daily" || series.frequency === "irregular"
    ? latest.date
    : formatMonth(latest.date);
  return `<p class="latest">${escapeHtml(series.title)}: ${formatFull(latest.value)} (${escapeHtml(when)}).</p>`;
}

function renderTable(series: Series): string {
  const rows = [...series.observations].reverse().slice(0, 24).map((observation) => {
    const value = observation.value === null ? "not published" : escapeHtml(formatFull(observation.value));
    const note = observation.note ? ` <span class="note">${escapeHtml(observation.note)}</span>` : "";
    return `<tr><th scope="row">${escapeHtml(observation.date)}</th><td>${value}${note}</td></tr>`;
  });
  return `<table><caption>Recent observations. A month the source did not publish is marked not published.</caption><thead><tr><th>Date</th><th>Value</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

function partnerFor(series: Series, byId: Map<string, Series>): Series | undefined {
  if (series.status !== "available") return undefined;
  const partnerId = series.id === "cpi-u-headline" ? "cpi-u-core" : "cpi-u-headline";
  const partner = byId.get(partnerId);
  if (!partner || partner.status !== "available" || partner.id === series.id) return undefined;
  return partner;
}

function assertCatalog(series: Series[]): void {
  const known = new Set(series.map((item) => item.id));
  const listed = new Set<string>();
  for (const section of SECTION_PAGES) {
    for (const id of section.seriesIds) {
      if (listed.has(id)) throw new Error(`duplicate catalog id ${id}`);
      listed.add(id);
      if (!known.has(id)) throw new Error(`section list includes ${id} but no series file is loaded`);
    }
  }
  for (const item of series) {
    if (!listed.has(item.id)) throw new Error(`${item.id} is not listed in the section catalog`);
  }
}

function document(options: { title: string; current: string; body: string }): string {
  const home = options.current === "home";
  const wordmark = home
    ? `<h1 class="wordmark">abundAInce</h1><p class="dek">What got cheaper, and what got more expensive.</p>`
    : `<p class="wordmark"><a href="/">abundAInce</a></p>`;
  const nav = NAV.map((item) => {
    const current = item.id === options.current ? ` aria-current="page"` : "";
    return `<li><a href="${item.href}"${current}>${item.label}</a></li>`;
  }).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(options.current === "home" ? "abundAInce" : `${options.title} — abundAInce`)}</title><meta name="description" content="Prices people pay, charted against headline CPI. AI prices included."><link rel="stylesheet" href="/styles.css"></head><body><a class="skip" href="#content">Skip to content</a><header class="mast"><p class="kicker">Price tracker</p>${wordmark}<nav aria-label="Sections"><ul>${nav}</ul></nav></header><main id="content">${options.body}</main><footer><p>Published figures only. A month with no source value is left blank.</p><p><a href="/methodology/">Methodology</a></p></footer><script src="/chart.js" defer></script></body></html>`;
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function formatFull(value: number): string {
  const text = value.toFixed(6).replace(/\.?0+$/, "");
  return text === "-0" ? "0" : text;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
