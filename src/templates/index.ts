/** HTML pages. Calls the chart function. Does not fetch or validate files. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seriesToSvg } from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { formatMonth } from "../schema/index.ts";
import { SECTION_PAGES } from "./sections.ts";

export { SECTION_PAGES } from "./sections.ts";

export const stylesheet = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "site.css"), "utf8");

export interface SitePage {
  path: string;
  html: string;
}

const NAV = [
  { href: "/", id: "home", label: "Home" },
  { href: "/ai-deflation/", id: "ai-deflation", label: "AI deflation" },
  { href: "/cpi/", id: "cpi", label: "CPI" },
  { href: "/realflation/", id: "realflation", label: "Realflation" },
  { href: "/housing/", id: "housing", label: "Housing" },
  { href: "/method/", id: "method", label: "Method" },
];

export function renderSeriesCard(series: Series, options?: { compareWith?: Series; heading?: "h1" | "h3" }): string {
  const heading = options?.heading ?? "h3";
  if (series.status !== "available") {
    const flag = series.ai_attribution
      ? `<p class="flag">Any figure that attributes a price to AI will be marked as an estimate, with the method beside it.</p>`
      : "";
    return `<article class="card missing"><${heading}>${escapeHtml(series.title)}</${heading}><p class="unavailable">Series not available yet</p><p>${escapeHtml(series.description)}</p>${flag}</article>`;
  }

  const partner = options?.compareWith?.status === "available" ? options.compareWith : undefined;
  const level = seriesToSvg(series, { transform: "level", title: `${series.title}, ${series.units}` });
  const charts = [figure(level, [series], "level")];
  if (partner) {
    const from = laterStart(series, partner);
    const sameIndex = indexBase(series.units) !== null && indexBase(series.units) === indexBase(partner.units);
    if (partner.units !== series.units && !sameIndex) {
      charts.push(figure(seriesToSvg([series, partner], { transform: "index100", from, title: `${series.title} and ${partner.title}, indexed to 100` }), [series, partner], "index100"));
    }
    const changeName = series.frequency === "weekly" && partner.frequency === "weekly" ? "52-week" : "12-month";
    charts.push(figure(seriesToSvg([series, partner], { transform: "yoy", from, title: `${changeName} percent change, ${series.title} and ${partner.title}` }), [series, partner], "yoy"));
    if (series.series_id === "CPIAUCSL" || series.series_id === "CPILFESL") {
      charts.push(figure(seriesToSvg([series, partner], { transform: "mom", from, title: `1-month percent change, ${series.title} and ${partner.title}` }), [series, partner], "mom"));
    }
  } else {
    const ownChange = seriesToSvg(series, { transform: "yoy", title: `12-month percent change, ${series.title}` });
    if (!ownChange.includes("latest plotted value none")) charts.push(figure(ownChange, [series], "yoy"));
  }

  const badge = series.derived
    ? `<p class="badge">Derived</p>`
    : series.estimate
      ? `<p class="badge">Estimate</p>`
      : "";
  const method = series.method_notes.trim() ? `<p class="method">${escapeHtml(series.method_notes)}</p>` : "";
  const weeklyNote = partner && series.frequency === "weekly" && partner.frequency === "monthly"
    ? `<p class="method">The weekly series is plotted with the monthly series using the last published weekly value in each month. Weeks are not averaged. A month with no published week is left blank.</p>`
    : partner && series.frequency === "irregular" && partner.frequency === "monthly"
      ? `<p class="method">The irregular series is plotted with the monthly series using the last published value in each month. Values are not averaged. A month with no published observation is left blank.</p>`
      : "";
  const changeNote = charts.length > 1
    ? `<p class="method">A percent change is the ratio of two published values. If either value is missing, that change is omitted.</p>`
    : "";
  return `<article class="series">${badge}<${heading}>${escapeHtml(series.title)}</${heading}><p>${escapeHtml(series.description)}</p>${latestLine(series)}${charts.join("")}${unpublishedCaption(series)}${weeklyNote}${changeNote}${method}${renderTable(series)}<p><a href="/data/${escapeHtml(series.id)}.json">Data file</a></p></article>`;
}

export function renderSite(series: Series[]): SitePage[] {
  assertCatalog(series);
  const byId = new Map(series.map((item) => [item.id, item]));
  const pages: SitePage[] = [
    { path: "index.html", html: document({ title: "abundAInce", current: "home", body: renderHome(byId) }) },
    { path: "method/index.html", html: document({ title: "Method", current: "method", body: renderMethod() }) },
    { path: "404.html", html: document({ title: "Page not found", current: "", body: `<h1>Page not found</h1><p>This page is not on the tracker.</p><p><a href="/">Back to the home page</a></p>` }) },
  ];

  for (const section of SECTION_PAGES) {
    const cards = section.seriesIds.map((id) => {
      const item = byId.get(id);
      if (!item) return "";
      return renderSeriesCard(item, { compareWith: partnerFor(item, byId) });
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
        body: renderSeriesCard(item, { compareWith: partnerFor(item, byId), heading: "h1" }),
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
    return `<section class="benchmark"><h2>Benchmark</h2><p class="unavailable">Series not available yet</p></section>`;
  }
  const level = seriesToSvg([headline, core], {
    transform: "level",
    from: "2000-01-01",
    title: "Headline and core CPI-U, 2000–present",
  });
  const change = seriesToSvg([headline, core], {
    transform: "yoy",
    from: "2000-01-01",
    title: "12-month percent change, 2000–present",
  });
  return `<section class="benchmark" id="benchmark"><h2>Benchmark</h2><p class="lede">Headline and core CPI-U, not seasonally adjusted. These are the reference lines for the other sections. The charts below start in 2000. The series pages and the data files keep the full history.</p>${figure(level, [headline, core], "level")}${combinedGap(headline, core)}${figure(change, [headline, core], "yoy")}<p class="method">The percent change uses published index levels twelve months apart. If either month is missing, that change is omitted. Nothing is interpolated.</p>${latestLine(headline)}${latestLine(core)}</section>`;
}

function renderMethod(): string {
  return `<article class="method-page"><h1>Method</h1><p>abundAInce publishes sourced price series and leaves holes where a source left holes.</p><ul><li>Each series is a JSON file with a source organization, a source URL, a series id, units, and a last-updated date.</li><li>Observations are copied from that source. A null value means the source published no number. The build rejects a file that marks a gap as filled, interpolated, or simply drops the month.</li><li>Indexing a chart to 100, or calculating a 12-month change, only rescales published pairs. It does not invent the missing month.</li><li>A number that attributes a price change to AI is an estimate. The chart says so and prints the method.</li><li>A derived series is calculated from published inputs. The page labels it derived and prints the formula. If an input is missing, that period is null.</li><li>A series with no observations is shown as “Series not available yet.” It is not given a placeholder line.</li></ul><p><a href="/">Back to the tracker</a></p></article>`;
}

function renderCompactCard(series: Series): string {
  if (series.status !== "available") {
    const flag = series.ai_attribution
      ? `<p class="flag">Any figure that attributes a price to AI will be marked as an estimate, with the method beside it.</p>`
      : "";
    return `<article class="card missing"><h3><a href="/series/${escapeHtml(series.id)}/">${escapeHtml(series.title)}</a></h3><p class="unavailable">Series not available yet</p><p>${escapeHtml(series.description)}</p>${flag}</article>`;
  }
  return `<article class="card"><h3><a href="/series/${escapeHtml(series.id)}/">${escapeHtml(series.title)}</a></h3>${latestLine(series)}${sourceLine(series)}</article>`;
}

function figure(svg: string, seriesList: Series[], transform: "level" | "yoy" | "mom" | "index100"): string {
  return `<figure class="chart">${svg}<figcaption>${seriesList.map((series) => sourceLine(series, unitsFor(series, transform, seriesList))).join("")}</figcaption></figure>`;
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

function unpublishedCaption(series: Series): string {
  const blanks = series.observations.filter((observation) => observation.value === null);
  if (blanks.length === 0) return "";
  if (blanks.length === 1) {
    return `<p class="gap">${escapeHtml(formatMonth(blanks[0].date))} has no published value. It is left blank, not estimated.</p>`;
  }
  const labels = blanks.map((observation) => formatMonth(observation.date)).join(", ");
  return `<p class="gap">These months have no published value and are left blank, not estimated: ${escapeHtml(labels)}.</p>`;
}

function combinedGap(headline: Series, core: Series): string {
  const left = headline.observations.filter((observation) => observation.value === null).map((observation) => observation.date);
  const right = core.observations.filter((observation) => observation.value === null).map((observation) => observation.date);
  if (left.length === 0 && right.length === 0) return "";
  if (left.join() === right.join() && left.length === 1) {
    return `<p class="gap">${escapeHtml(formatMonth(left[0]))} has no published value in headline or core CPI-U. It is left blank, not estimated.</p>`;
  }
  return `${unpublishedCaption(headline)}${unpublishedCaption(core)}`;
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
    ? `<h1 class="wordmark">abundAInce</h1><p class="dek">A sourced tracker of how AI is changing what things cost. Every series is charted against headline CPI. Missing numbers stay missing.</p>`
    : `<p class="wordmark"><a href="/">abundAInce</a></p>`;
  const nav = NAV.map((item) => {
    const current = item.id === options.current ? ` aria-current="page"` : "";
    return `<li><a href="${item.href}"${current}>${item.label}</a></li>`;
  }).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(options.current === "home" ? "abundAInce" : `${options.title} — abundAInce`)}</title><meta name="description" content="A sourced tracker of prices and of costs AI is changing, charted against headline CPI."><link rel="stylesheet" href="/styles.css"></head><body><a class="skip" href="#content">Skip to content</a><header class="mast"><p class="kicker">Public price tracker</p>${wordmark}<nav aria-label="Sections"><ul>${nav}</ul></nav></header><main id="content">${options.body}</main><footer><p>Published figures only. A month with no source value is left blank.</p><p><a href="/method/">Data rules</a></p></footer></body></html>`;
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
