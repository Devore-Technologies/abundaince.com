/** HTML pages. Calls the chart function. Does not fetch or validate files. */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { longRunInflation, type LongRunInflation } from "../benchmark.ts";
import { barsToChart, FED_TARGET_ID, FED_URL, fedCitation, firstPublished, frontierLeadersToChart, frontierToChart, LONG_RUN_ID, longRunCitation, matchingCpi, percentRange, percentSinceChart, publishedBase, seriesToChart, type ChartLegendItem, type ChartOptions, type ChartResult } from "../chart/index.ts";
import { ADA_BADGE } from "../llm/frontier-leaders.ts";
import type { FrontierFile, FrontierLeadersFile } from "../llm/types.ts";
import type { Series } from "../schema/index.ts";
import { formatMonth, formatPeriod, historyForHost, hostsForHistory, isDedicatedHistory } from "../schema/index.ts";
import { headlineCpiAnnuals } from "./cpi-annual.ts";
import { renderRealInflation } from "./basket.ts";
import { boardDataFile, renderPriceBoard, renderSources, sectionNav, themeToggle } from "./board.ts";
import { renderFanChart } from "./fan.ts";
import { SECTION_PAGES } from "./sections.ts";
import { renderWhereAi } from "./where-ai.ts";
import { HEADER_MARK, WORD } from "../brand/mark.ts";
import { HOME_SOCIAL_TITLE, ogImageAlt, ogImageVersion } from "../brand/og.ts";
import { changeSince, EPOCH_LLM_ID, formatMagnitude, isStale, positiveDomain, type SinceBase } from "./stats.ts";

export { HOME_SOCIAL_TITLE } from "../brand/og.ts";

export { DEEP_NAV, boardDataFile, sectionNav, themeToggle } from "./board.ts";
export { SECTION_PAGES } from "./sections.ts";

/** TODO(web-analytics): POST /accounts/{account_id}/rum/site_info returned 403 Authentication error (Account Settings Write). The site token is public; embed the beacon once a site exists. */
export const WEB_ANALYTICS_TODO =
  "TODO(web-analytics): Cloudflare Web Analytics site was not created. POST /accounts/{account_id}/rum/site_info returned 403 Authentication error (needs Account Settings Write). After a site exists, embed the cookieless beacon with that site's public token.";

const templateDir = dirname(fileURLToPath(import.meta.url));

export const stylesheet = readFileSync(join(templateDir, "site.css"), "utf8");
export const chartScript = readFileSync(join(templateDir, "chart.js"), "utf8");
export const boardScript = readFileSync(join(templateDir, "board.js"), "utf8");
export const basketScript = readFileSync(join(templateDir, "basket.js"), "utf8");
export const whereAiScript = readFileSync(join(templateDir, "where-ai.js"), "utf8");
export const fanScript = readFileSync(join(templateDir, "fan.js"), "utf8");
export const themeScript = readFileSync(join(templateDir, "theme.js"), "utf8");

export interface SitePage {
  path: string;
  html: string;
}

export function renderSeriesCard(series: Series, options?: { compareWith?: Series; heading?: "h1" | "h3"; reference?: Series; catalog?: Map<string, Series> }): string {
  const heading = options?.heading ?? "h3";
  if (series.status !== "available") {
    return `<article class="card missing"><${heading}>${escapeHtml(series.title)}</${heading}><p class="unavailable">Series not available yet</p><p class="caption">${escapeHtml(series.description)}</p></article>`;
  }

  const partner = options?.compareWith?.status === "available" ? options.compareWith : undefined;
  const charts: string[] = [];
  if (partner) {
    const sameUnits = partner.units === series.units || (indexBase(series.units) !== null && indexBase(series.units) === indexBase(partner.units));
    if (sameUnits) {
      charts.push(responsiveFigure([series, partner], { transform: "level", title: series.title }, [series, partner], "level", options?.reference));
    } else {
      const from = laterStart(series, partner);
      charts.push(responsiveFigure([series, partner], { transform: "index100", from, overlay: true, fedTarget: "index", longRun: longRunOption(partner), title: `${series.title} vs ${partner.title}` }, [series, partner], "index100", options?.reference, indexCaption(from)));
    }
    const changeName = series.frequency === "weekly" && partner.frequency === "weekly" ? "52-week change" : "Change from a year earlier";
    charts.push(responsiveFigure([series, partner], { transform: "yoy", title: changeName }, [series, partner], "yoy", options?.reference));
    if (series.series_id === "CPIAUCSL" || series.series_id === "CPILFESL") {
      charts.push(responsiveFigure([series, partner], { transform: "mom", title: "Change from the previous month" }, [series, partner], "mom", options?.reference));
    }
  } else {
    charts.push(responsiveFigure(series, { transform: "level", title: series.title }, [series], "level", options?.reference));
    const ownChange = seriesToChart(series, { transform: "yoy", title: "Change from a year earlier" });
    if (!ownChange.svg.includes("latest plotted value none")) charts.push(responsiveFigure(series, { transform: "yoy", title: "Change from a year earlier" }, [series], "yoy", options?.reference));
  }

  const badge = series.derived
    ? `<p class="badge">Derived</p>`
    : series.estimate
      ? `<p class="badge">Estimate</p>`
      : "";
  const history = options?.catalog ? historyView(series, options.catalog, options.reference) : "";
  const hostNote = hostHistoryNote(series, options?.catalog);
  return `<article class="series">${badge}<${heading}>${escapeHtml(series.title)}</${heading}><p class="caption">${escapeHtml(series.description)}</p>${hostNote}${latestLine(series)}${charts.join("")}${history}${notesBlock(series, partner, options?.reference)}${dataBlock(series)}<p><a href="/data/${escapeHtml(series.id)}.json">Data file</a></p></article>`;
}

export const SITE_ORIGIN = "https://abundaince.com";

export function pageUrl(filePath: string): string {
  if (filePath === "index.html") return `${SITE_ORIGIN}/`;
  if (filePath.endsWith("/index.html")) return `${SITE_ORIGIN}/${filePath.slice(0, -"index.html".length)}`;
  return `${SITE_ORIGIN}/${filePath}`;
}

export function renderSitemap(pages: readonly SitePage[]): string {
  const body = pages
    .filter((page) => page.path !== "404.html")
    .map((page) => `  <url>\n    <loc>${pageUrl(page.path)}</loc>\n  </url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function renderSite(series: Series[], frontier?: FrontierFile | null, leaders?: FrontierLeadersFile | null): SitePage[] {
  assertCatalog(series);
  const byId = new Map(series.map((item) => [item.id, item]));
  const reference = byId.get("cpi-u-headline");
  const ogVersion = ogImageVersion(series);
  const ogAlt = ogImageAlt(series);
  const pages: SitePage[] = [
    { path: "index.html", html: document({ title: "abundAInce", current: "home", path: "index.html", body: renderHome(byId), ogVersion, ogAlt }) },
    { path: "methodology/index.html", html: document({ title: "Methodology", current: "methodology", path: "methodology/index.html", body: renderMethod(reference), ogVersion, ogAlt }) },
    { path: "method/index.html", html: document({ title: "Methodology", current: "methodology", path: "method/index.html", body: renderMethod(reference), ogVersion, ogAlt }) },
    { path: "sources/index.html", html: document({ title: "Sources", current: "sources", path: "sources/index.html", body: renderSources(byId), ogVersion, ogAlt }) },
    { path: "404.html", html: document({ title: "Page not found", current: "", path: "404.html", body: `<h1>Page not found</h1><p>This page is not on the tracker.</p><p><a href="/">Back to the home page</a></p>`, ogVersion, ogAlt }) },
  ];

  for (const section of SECTION_PAGES) {
    const path = `${section.id}/index.html`;
    pages.push({
      path,
      html: document({
        title: section.title,
        current: section.id,
        path,
        body: renderSection(section.id, byId, reference, frontier, leaders),
        ogVersion,
        ogAlt,
      }),
    });
  }

  for (const item of series) {
    const path = `series/${item.id}/index.html`;
    pages.push({
      path,
      html: document({
        title: item.title,
        current: item.section,
        path,
        body: renderSeriesCard(item, { compareWith: partnerFor(item, byId), heading: "h1", reference, catalog: byId }),
        ogVersion,
        ogAlt,
      }),
    });
  }
  return pages;
}

function renderHome(byId: Map<string, Series>): string {
  const board = renderPriceBoard(byId, boardDataFile(byId).url);
  return board.replace("</main>", `${renderFanChart()}${renderWhereAi()}${renderRealInflation(byId)}</main>`);
}

function isInterestRate(series: Series): boolean {
  return /^percent$/i.test(series.units.trim()) || /\brate\b/i.test(series.title);
}

function longRunOption(cpi: Series | undefined): ChartOptions["longRun"] {
  if (!cpi || cpi.id !== "cpi-u-headline") return undefined;
  const run = longRunInflation(cpi);
  if (!run) return undefined;
  return { rate: run.usedRate, label: run.label, note: run.note };
}

function renderSection(id: string, byId: Map<string, Series>, reference: Series | undefined, frontier?: FrontierFile | null, leaders?: FrontierLeadersFile | null): string {
  const section = SECTION_PAGES.find((item) => item.id === id);
  if (!section) return "";
  if (id === "ai-deflation") return renderAi(section.lede, byId, reference, frontier, leaders);
  if (id === "cpi") return renderCpi(section.lede, byId, reference);
  if (id === "realflation") return `<section class="section section-realflation"><h1>Household prices</h1><p class="lede">${escapeHtml(section.lede)}</p>${renderSinceGrid(byId)}${renderMultipleGrid(section.seriesIds, byId, reference, byId.get("cpi-u-headline"))}</section>`;
  if (id === "housing") return `<section class="section section-housing" id="housing"><h1>Housing</h1><p class="lede">${escapeHtml(section.lede)}</p>${renderChangeSection(byId, "housing", "Since January 2020", "Percent change since January 2020. The quarterly new-home price is the same Census series as the monthly price, so the bars show the monthly one.", { answer: housingAnswer(byId) })}${renderMultipleGrid(section.seriesIds, byId, reference, byId.get("cpi-u-headline"))}</section>`;
  return "";
}

const FEATURED_TOKEN_IDS = ["llm-token-mmlu-gpt3-blend", "llm-token-mmlu-gpt4-blend"] as const;

function featuredTokenChart(byId: Map<string, Series>, reference: Series | undefined): string {
  const token = FEATURED_TOKEN_IDS
    .map((id) => byId.get(id))
    .filter((series): series is Series => series !== undefined && series.status === "available");
  const domain = positiveDomain(token);
  const tokenIds = token.map((series) => series.id);
  if (token.length === 0) return "";
  const titled = token.map((series) => ({
    ...series,
    title: series.series_id.replace(" / blend", ""),
  }));
  return responsiveFigure(
    titled,
    { scale: "log", title: "Token prices", yDomain: domain, unconnectedIds: tokenIds },
    titled,
    "level",
    reference,
    "Log scale. Dots are dates a price was read. They are not connected. Each series has its own line style.",
    true,
  );
}

function renderAi(lede: string, byId: Map<string, Series>, reference: Series | undefined, frontier?: FrontierFile | null, leaders?: FrontierLeadersFile | null): string {
  const llm = [...byId.values()].filter((series) => series.id.startsWith("llm-price-") && series.status === "available");
  const token = [...byId.values()].filter((series) => series.id.startsWith("llm-token-") && series.id.endsWith("-blend") && series.status === "available");
  const domain = positiveDomain(token.length > 0 ? token : llm);
  const featuredChart = featuredTokenChart(byId, reference);
  const featuredIds = new Set<string>(FEATURED_TOKEN_IDS);
  const otherBlends = token.filter((series) => !featuredIds.has(series.id));
  const otherGrid = otherBlends.length === 0
    ? ""
    : `<h2>Other bars</h2><p class="lede">Arena and FrontierSWE use the same price file. They are not the headline.</p><div class="multiples">${otherBlends.map((series) => logMultiple(series, reference, domain)).join("")}</div>`;
  const groups = new Map<string, Series[]>();
  for (const series of llm) {
    const name = series.series_id.split(" / ")[0] || series.title;
    const rows = groups.get(name) ?? [];
    rows.push(series);
    groups.set(name, rows);
  }
  const tokenParts = [...byId.values()].filter((series) => series.id.startsWith("llm-token-") && !series.id.endsWith("-blend") && series.status === "available");
  const tokenGrid = tokenParts.length === 0
    ? ""
    : `<h2>Input and output</h2><p class="lede">The cheapest input and the cheapest output among models that clear the same bar. The model can differ from the blend.</p><div class="multiples">${tokenParts.map((series) => logMultiple(series, reference, domain)).join("")}</div>`;
  const epoch = byId.get(EPOCH_LLM_ID);
  const epochHeading = epoch && epoch.status === "available" ? `Epoch ${epoch.last_updated}` : "Epoch";
  const grids = [...groups].map(([name, rows]) => `<h2>${escapeHtml(name)}</h2><div class="multiples">${rows.map((series) => logMultiple(series, reference, domain)).join("")}</div>`).join("");
  const tax = byId.get("tax-preparation");
  const cpi = byId.get("cpi-u-headline");
  const taxChart = tax && tax.status === "available" && cpi && cpi.status === "available"
    ? `<h2>Tax preparation</h2><p class="lede">The BLS index for tax return preparation, next to headline CPI.</p>${responsiveFigure([tax, cpi], { transform: "index100", overlay: true, fedTarget: "index", longRun: longRunOption(cpi), from: comparisonStart(tax, cpi), title: "Tax preparation vs CPI" }, [tax, cpi], "index100", reference, indexCaption(comparisonStart(tax, cpi)))}`
    : "";
  const missing = [...byId.values()].filter((series) => series.section === "ai-deflation" && series.status !== "available");
  const soon = missing.length === 0
    ? ""
    : `<p class="soon"><strong>No public data yet.</strong> ${missing.map((series) => `<a href="/series/${escapeHtml(series.id)}/">${escapeHtml(series.title)}</a>`).join(", ")}.</p>`;
  return `<section class="section section-ai-deflation" id="cheaper"><h1>Getting cheaper</h1><p class="lede">${escapeHtml(lede)}</p>${featuredChart}${leaderChart(leaders)}${frontierChart(frontier)}${otherGrid}${tokenGrid}<h2>${escapeHtml(epochHeading)}</h2>${grids}${taxChart}${soon}</section>`;
}

function leaderChart(leaders: FrontierLeadersFile | null | undefined): string {
  if (!leaders || leaders.yearly_anchors.length !== 4) return "";
  return `<h2>Leading frontier model price</h2><p class="lede">Leading frontier means the highest ECI model on that date. GPT-3 level and GPT-4 level mean the cheapest model at a fixed score. Small dots mark each month’s priced leader. The line connects the year-end prices. Hover or tap a month for that month’s leader.</p><p class="caption">Epoch ECI starts in February 2023, so 2020–2022 are left off this line. Davinci is not plotted as an ECI leader.</p><div class="chart-sizes">${leaderFigure(frontierLeadersToChart(leaders, { size: 360 }), leaders, "size-360")}${leaderFigure(frontierLeadersToChart(leaders, { size: 720 }), leaders, "size-720")}</div>`;
}

function leaderFigure(result: ChartResult, leaders: FrontierLeadersFile, sizeClass: string): string {
  const payload = {
    series: [{
      name: leaders.title,
      units: leaders.units,
      id: leaders.id,
      source: leaders.source_org,
      url: leaders.source_url,
      frequency: "monthly",
      updated: leaders.last_updated,
      stale: false,
      notes: [leaders.method_notes],
    }],
    points: leaders.months.map((row, index) => {
      const point = result.points[index];
      return {
        s: 0,
        date: row.as_of,
        value: row.blend_per_million,
        x: point ? Math.round(point.x * 10) / 10 : 0,
        y: point ? Math.round(point.y * 10) / 10 : 0,
        modelId: row.month,
        note: "",
        lead: {
          kind: "frontier-leader",
          month: row.label,
          name: row.name,
          org: row.organization,
          eci: formatFull(row.eci),
          input: row.input_per_million === null ? "no published price" : formatLeaderCompact(row.input_per_million),
          output: row.output_per_million === null ? "no published price" : formatLeaderCompact(row.output_per_million),
          blend: row.blend_per_million === null ? "no published price" : formatLeaderCompact(row.blend_per_million),
          since: row.leader_since,
          changes: row.leader_changes_within_month,
          fallback: row.priced_fallback,
          fallbackNote: row.fallback_note,
          capability: row.capability_name,
        },
      };
    }),
  };
  const caption = `Source: Epoch AI Capabilities Index (CC BY 4.0) + archived vendor pricing pages (OpenAI, Anthropic, Google). Units: USD per 1M tokens, 3:1 input:output blend. Last updated ${leaders.last_updated}. List price per 1M tokens is not cost per task. Reasoning models emit hidden thinking tokens. o1-mini is shown at $3/$12, the official archived price in effect while it led, not the later $1.10/$4.40. o3 is shown at $10/$40, not the later $2/$8.`;
  const rows = leaders.transitions.map((row) => {
    const price = row.price_status === "missing"
      ? "no published price"
      : `${formatMoney(row.input_per_million ?? 0)} / ${formatMoney(row.output_per_million ?? 0)}, blend ${formatMoney(row.blend_per_million ?? 0)}`;
    const links = row.sources.map((href) => `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>`).join("<br>");
    return `<tr><td>${escapeHtml(row.start)}</td><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.organization)}</td><td>${escapeHtml(formatFull(row.eci))}</td><td>${escapeHtml(price)}</td><td>${links || "—"}</td></tr>`;
  }).join("");
  return `<figure class="chart leader-chart ${sizeClass}" data-snap="x" data-month-snap="1" tabindex="0" aria-label="${escapeHtml(caption)}"><p class="sr-only">Arrow keys read each month. Escape closes the tip.</p>${chartChrome(result)}${result.svg}<div class="leader-readout" hidden></div>${legendHtml(result.legend)}<p class="leader-badge"><span class="leader-badge-mark" aria-hidden="true"></span>${escapeHtml(ADA_BADGE)}</p><script type="application/json" class="chart-data">${jsonForScript(payload)}</script><figcaption><p class="caption">${escapeHtml(caption)}</p><p class="chart-tools">${csvButton()}</p><p><a href="/data/frontier-leaders.json">Data file</a></p><details class="notes leader-sources"><summary>All 27 leader changes &amp; sources</summary><div class="leader-table-wrap"><table class="leader-table"><thead><tr><th>Since</th><th>Model</th><th>Provider</th><th>ECI</th><th>Price</th><th>Sources</th></tr></thead><tbody>${rows}</tbody></table></div></details></figcaption></figure>`;
}

function frontierChart(frontier: FrontierFile | null | undefined): string {
  if (!frontier || frontier.models.length === 0) return "";
  return `<h2>Intelligence and cost</h2><p class="lede">Each dot is a model version with a published ECI score and a published token price. Large outlined dots set a new all-time high ECI on the day they were released.</p><div class="chart-sizes">${frontierFigure(frontierToChart(frontier, { size: 360 }), frontier, "size-360")}${frontierFigure(frontierToChart(frontier, { size: 720 }), frontier, "size-720")}</div>`;
}

function frontierFigure(result: ChartResult, frontier: FrontierFile, sizeClass: string): string {
  const source = frontierSeries(frontier);
  const payload = {
    series: [{
      name: source.title,
      units: source.units,
      id: source.series_id,
      source: source.source_org,
      url: source.source_url,
      frequency: source.frequency,
      updated: source.last_updated,
      stale: false,
      notes: [source.method_notes],
    }],
    points: result.points.map((point) => {
      const model = frontier.models.find((row) => row.id_model_version === point.modelId);
      const ci = model && model.eci_ci_low !== null && model.eci_ci_high !== null
        ? `${formatFull(model.eci_ci_low)} to ${formatFull(model.eci_ci_high)}`
        : "";
      return {
        s: 0,
        date: point.date,
        value: point.value,
        x: Math.round(point.x * 10) / 10,
        y: Math.round(point.y * 10) / 10,
        modelId: point.modelId,
        panel: point.panel,
        note: "",
        lead: model
          ? {
            kind: "frontier",
            name: model.name,
            org: model.organization || "no published organization",
            released: formatDay(model.released),
            eci: formatFull(model.eci),
            ci,
            input: formatMoney(model.input_per_million),
            output: formatMoney(model.output_per_million),
            blend: formatMoney(model.blend_per_million),
            formula: "(3 × input + output) / 4",
            record: model.record_setter,
            source: frontier.csv_url,
            sourceLabel: "Epoch AI benchmarked models CSV",
          }
          : null,
      };
    }),
  };
  const omitted = omittedCaption(frontier);
  const caption = `ECI is the Epoch Capabilities Index. Cost is dollars per 1M blended tokens, (3 × input + output) / 4, marked derived. Source: Epoch AI, CC BY 4.0. Updated ${frontier.last_updated}.${omitted}`;
  return `<figure class="chart ${sizeClass}" tabindex="0" aria-label="${escapeHtml(caption)}"><p class="sr-only">Arrow keys read each model. Escape closes the tip.</p>${chartChrome(result)}${result.svg}${legendHtml(result.legend)}<script type="application/json" class="chart-data">${jsonForScript(payload)}</script><figcaption><p class="caption">${escapeHtml(caption)}</p>${sourceLine(source, source.units, undefined, true)}<p class="chart-tools">${citeControl(source)}${csvButton()}</p><p><a href="/data/frontier.json">Data file</a></p></figcaption></figure>`;
}

function frontierSeries(frontier: FrontierFile): Series {
  return {
    schema_version: 1,
    id: "llm-frontier-eci-cost",
    title: "Intelligence and cost",
    section: "ai-deflation",
    description: "Published ECI scores and blended token prices for each model version.",
    status: "available",
    source_org: frontier.source_org,
    source_url: frontier.source_url,
    series_id: frontier.series_id,
    units: frontier.units,
    frequency: "irregular",
    last_updated: frontier.last_updated,
    method_notes: frontier.method_notes,
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    derived: true,
    observations: [],
  };
}

function listOmittedNames(names: readonly string[]): string {
  if (names.length === 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

function omittedCaption(frontier: FrontierFile): string {
  const unpriced = frontier.omitted_record_setters.filter((row) => row.reason === "no published price");
  const dropped = frontier.omitted_record_setters.filter((row) => row.reason !== "no published price");
  const parts: string[] = [];
  if (unpriced.length > 0) {
    const count = unpriced.length;
    const noun = count === 1 ? "model" : "models";
    parts.push(` ${count} new-top-score ${noun} ${count === 1 ? "has" : "have"} no published price, so ${count === 1 ? "it is" : "they are"} not on the cost plot: ${listOmittedNames(unpriced.map((row) => row.name))}.`);
  }
  if (dropped.length > 0) {
    const count = dropped.length;
    const noun = count === 1 ? "model" : "models";
    const reasons = [...new Set(dropped.map((row) => row.reason))];
    parts.push(` ${count} previously recorded ${noun} ${count === 1 ? "is" : "are"} not plotted (${reasons.join("; ")}): ${listOmittedNames(dropped.map((row) => row.name))}.`);
  }
  return parts.join("");
}

function renderCpi(lede: string, byId: Map<string, Series>, reference: Series | undefined): string {
  const headline = byId.get("cpi-u-headline");
  const core = byId.get("cpi-u-core");
  const headlineSa = byId.get("cpi-u-headline-sa");
  const big = headline && core && headline.status === "available" && core.status === "available"
    ? responsiveFigure([headline, core], { transform: "level", from: "2000-01-01", title: "Headline and core CPI", fedTarget: "level", longRun: longRunOption(headline) }, [headline, core], "level", reference, "Since 2000. Earlier values are in the data file. The long dash is the Fed 2% target. The dash-dot line compounds the long-run CPI average from headline CPI in January 2000.")
    : "";
  const catalog = SECTION_PAGES.find((section) => section.id === "cpi")?.seriesIds ?? [];
  const nsa = catalog.filter((id) => id.endsWith("-nsa"));
  const sa = catalog.filter((id) => !id.endsWith("-nsa") && !id.startsWith("cpi-u-"));
  return `<section class="section section-cpi" id="cpi"><h1>Official CPI</h1><p class="lede">${escapeHtml(lede)}</p>${big}<h2>Not seasonally adjusted</h2>${renderMultipleGrid(nsa, byId, reference, headline)}<h2>Seasonally adjusted</h2>${renderMultipleGrid(sa, byId, reference, headlineSa)}</section>`;
}

function housingAnswer(byId: Map<string, Series>): string {
  const payment = byId.get("mortgage-payment-median-home");
  if (!payment || payment.status !== "available") return "";
  const change = changeSince(payment);
  if (!change) return "";
  return `The monthly mortgage payment on a median new home is ${formatWholeDollars(change.end)} as of ${shortWhen(change.endDate)}, up ${formatMagnitude(change.percent)} from January 2020.`;
}

function renderChangeSection(
  byId: Map<string, Series>,
  sectionId: string,
  title: string,
  lede: string,
  options: { embed?: boolean; caption?: string; answer?: string } = {},
): string {
  const catalog = SECTION_PAGES.find((section) => section.id === sectionId);
  const cpi = byId.get("cpi-u-headline");
  const ids = (catalog?.seriesIds ?? []).filter((id) => id !== "new-home-price-quarterly" && !isDedicatedHistory(id));
  const changes = ids
    .map((id) => byId.get(id))
    .filter((series): series is Series => series !== undefined && series.status === "available" && !isInterestRate(series))
    .map((series) => changeSince(series))
    .filter((change): change is SinceBase => change !== null);
  if (cpi && cpi.status === "available" && sectionId === "realflation" && !changes.some((change) => change.id === cpi.id)) {
    const overall = changeSince(cpi);
    if (overall) changes.push({ ...overall, label: "All consumer prices" });
  }
  changes.sort((left, right) => right.percent - left.percent);
  if (changes.length === 0) return "";
  const chart = barsToChart(changes.map((change) => ({ label: barName(byId.get(change.id), change.label), value: change.percent })), { title, showTitle: false });
  const payload = {
    series: changes.map((change) => {
      const series = byId.get(change.id);
      return {
        name: series?.title ?? change.label,
        units: `Percent change since January 2020, from ${series?.units ?? ""}`,
        id: series?.series_id ?? "",
        source: series?.source_org ?? "",
        url: series?.source_url ?? "",
        frequency: series?.frequency ?? "",
        updated: series?.last_updated ?? "",
        stale: series ? isStale(series, cpi) : false,
        notes: [
          `${plainSpan(change.start, change.end, series?.units ?? "", change.startDate)}.`,
          ...(series?.derived ? ["Derived."] : []),
          ...(series?.method_notes.trim() ? [series.method_notes.trim()] : []),
        ],
      };
    }),
    points: chart.points.map((point) => ({
      s: point.seriesIndex,
      date: point.date,
      value: point.value,
      x: Math.round(point.x * 10) / 10,
      y: Math.round(point.y * 10) / 10,
      note: point.note ?? "",
    })),
  };
  const sources = changes
    .map((change) => byId.get(change.id))
    .filter((series): series is Series => series !== undefined)
    .map((series) => sourceLine(series))
    .join("");
  const caption = options.caption ?? "Tap a bar for the raw values and the source.";
  const cites = changes
    .map((change) => {
      const series = byId.get(change.id);
      if (!series) return "";
      const name = barName(series, change.label);
      return `<li class="bar-cite"><span class="bar-cite-name">${escapeHtml(name)}</span>${citeControl(series, `Percent change since January 2020, from ${series.units}`)}</li>`;
    })
    .join("");
  const body = `<figure class="chart bars" tabindex="0" aria-label="${escapeHtml(title)}"><p class="sr-only">Arrow keys read each bar. Escape closes the tip.</p>${chart.svg}${legendHtml(chart.legend)}<script type="application/json" class="chart-data">${jsonForScript(payload)}</script><figcaption><p class="caption">${escapeHtml(caption)}</p><ul class="bar-cites">${cites}</ul><p class="chart-tools">${csvButton()}</p></figcaption></figure><details class="notes"><summary>Sources</summary>${sources}</details>`;
  if (options.embed) return body;
  const method = `${escapeHtml(lede)} A down arrow is lower. An up arrow is higher.`;
  const lead = options.answer
    ? `<p class="lede">${escapeHtml(options.answer)}</p><p class="caption">${method}</p>`
    : `<p class="lede">${method}</p>`;
  return `<section class="split" id="since-2020"><h2>${escapeHtml(title)}</h2>${lead}${body}</section>`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function renderSinceGrid(byId: Map<string, Series>): string {
  const catalog = SECTION_PAGES.find((section) => section.id === "realflation");
  const cpi = byId.get("cpi-u-headline");
  if (!catalog || !cpi || cpi.status !== "available") return "";
  const listed = catalog.seriesIds
    .filter((id) => !isDedicatedHistory(id))
    .map((id) => byId.get(id))
    .filter((series): series is Series => series !== undefined && series.status === "available");
  const changes = listed
    .map((series) => changeSince(series))
    .filter((change): change is SinceBase => change !== null);
  if (changes.length === 0) return "";
  const peaks: { name: string; abs: number; extreme: number }[] = [];
  for (const change of changes) {
    const series = byId.get(change.id);
    const range = series ? percentRange(series, cpi) : null;
    if (!range) continue;
    const extreme = Math.abs(range.min) > Math.abs(range.max) ? range.min : range.max;
    peaks.push({ name: barName(series!, series!.title), abs: Math.abs(extreme), extreme });
  }
  const lower = changes.filter((change) => change.percent < 0).sort((left, right) => left.percent - right.percent);
  const higher = changes.filter((change) => change.percent >= 0).sort((left, right) => right.percent - left.percent);
  const weekly = listed.some((series) => series.frequency === "weekly" || series.frequency === "daily");
  const run = longRunInflation(cpi);
  const bench = run ? ` The dash-dot line is ${run.label}, ${run.about}.` : "";
  const shared = `<p class="shared-note">Percent change versus January 2020. Each chart uses its own vertical scale, printed on the axis. The legend under each chart names the lines. The long dash is the Fed 2% target, a reference path, not a published price.${bench} A month with no published value is a gap.${weekly ? " Weekly prices, not a monthly average, for gasoline." : ""}</p>`;
  const gap = gapNotes(listed);
  const lowerBlock = lower.length === 0
    ? ""
    : `<section class="split sparks" id="lower"><h2>Lower than in January 2020</h2><div class="spark-grid">${lower.map((change) => sparkCard(change, byId, cpi)).join("")}</div></section>`;
  const higherBlock = `<section class="split sparks" id="pricier"><h2>Getting pricier</h2><p class="lede">These prices are higher than in January 2020.</p><p class="lede spark-link"><a href="/ai-deflation/">AI token-price chart</a></p><div class="spark-grid">${higher.map((change) => sparkCard(change, byId, cpi)).join("")}</div></section>`;
  return `${shared}${outlierNote(peaks)}${gap}${lowerBlock}${higherBlock}`;
}

function sparkCard(
  change: SinceBase,
  byId: Map<string, Series>,
  cpi: Series,
): string {
  const series = byId.get(change.id);
  if (!series) return "";
  const chart = percentSinceChart(series, cpi);
  const sign = change.percent < 0 ? "−" : "+";
  const tone = change.percent < 0 ? "down" : "up";
  const name = barName(series, series.title);
  const arrow = change.percent < 0 ? "↓" : "↑";
  return `<article class="spark"><h3><a href="/series/${escapeHtml(series.id)}/">${escapeHtml(name)}</a></h3><p class="spark-stat ${tone}"><span class="arrow" aria-hidden="true">${arrow}</span> ${sign}${formatMagnitude(change.percent)}</p>${sparkFigure(chart, series, name, cpi)}</article>`;
}

function outlierNote(peaks: { name: string; abs: number; extreme: number }[]): string {
  if (peaks.length < 2) return "";
  const sorted = [...peaks].sort((left, right) => right.abs - left.abs);
  const top = sorted[0];
  const next = sorted[1];
  if (!top || !next || top.abs <= next.abs * 3) return "";
  const sign = top.extreme < 0 ? "−" : "+";
  return `<p class="outlier">${escapeHtml(top.name)} reached ${sign}${formatMagnitude(top.extreme)} versus January 2020. That is much larger than the other prices. Its chart uses its own vertical scale.</p>`;
}

function sparkFigure(result: ChartResult, series: Series, name: string, cpi: Series): string {
  const fed = fedCitation("percent");
  const run = longRunInflation(cpi);
  const long = run ? longRunCitation(run, "percent") : null;
  const hasFed = result.points.some((point) => point.seriesId === FED_TARGET_ID);
  const hasLong = long !== null && result.points.some((point) => point.seriesId === LONG_RUN_ID);
  const refMeta = (item: Series) => ({
    name: item.title,
    units: item.units,
    id: item.series_id,
    source: item.source_org,
    url: item.source_url,
    frequency: item.frequency,
    updated: item.last_updated,
    stale: false,
    notes: [item.method_notes],
  });
  const payload = {
    series: [
      {
        name: series.title,
        units: series.units,
        id: series.series_id,
        source: series.source_org,
        url: series.source_url,
        frequency: series.frequency,
        updated: series.last_updated,
        stale: false,
        notes: series.method_notes.trim() ? [series.method_notes.trim()] : [],
      },
      ...(hasFed ? [refMeta(fed)] : []),
      ...(hasLong && long ? [refMeta(long)] : []),
    ],
    points: result.points.flatMap((point) => {
      if (point.reference) {
        const slot = point.seriesId === LONG_RUN_ID ? (hasFed ? 2 : 1) : 1;
        return [{
          s: slot,
          date: point.date,
          value: point.value,
          x: Math.round(point.x * 10) / 10,
          y: Math.round(point.y * 10) / 10,
          note: point.note ?? "",
          reference: true,
        }];
      }
      const raw = point.raw ?? point.value;
      const since = `${point.value < 0 ? "−" : "+"}${formatMagnitude(point.value)} since January 2020`;
      const cpi = point.cpiPercent == null
        ? "Headline CPI has no published value for that month."
        : `Headline CPI ${point.cpiPercent < 0 ? "−" : "+"}${formatMagnitude(point.cpiPercent)} that month`;
      return [{
        s: 0,
        date: point.date,
        value: raw,
        x: Math.round(point.x * 10) / 10,
        y: Math.round(point.y * 10) / 10,
        when: whenLabel(point.date, series.frequency),
        price: quantity(raw, series.units),
        since,
        cpi,
        note: "",
        reference: false,
      }];
    }),
  };
  return `<figure class="chart spark" data-snap="x" tabindex="0" aria-label="${escapeHtml(`${name}. Percent change versus January 2020.`)}"><p class="sr-only">Arrow keys read each point. Escape closes the tip.</p>${result.svg}${legendHtml(result.legend)}<script type="application/json" class="chart-data">${jsonForScript(payload)}</script><figcaption>${sourceCite(series)}${referenceSource(result, cpi)}<p class="chart-tools">${referenceCites(result, cpi)}${csvButton()}</p></figcaption></figure>`;
}

let citeCount = 0;

function citeControl(series: Series, units = series.units, extra = ""): string {
  citeCount += 1;
  const tipId = `cite-${series.id}-${citeCount}`;
  const more = extra ? ` ${escapeHtml(extra)}` : "";
  if (series.id === FED_TARGET_ID) {
    return `<button type="button" class="cite" aria-describedby="${tipId}" aria-expanded="false" aria-label="Citation for Fed 2% target">i</button><p class="cite-tip" id="${tipId}" role="tooltip">Reference path, not data. Source: <a href="${escapeHtml(FED_URL)}">Federal Reserve FOMC Statement on Longer-Run Goals</a>. Reaffirmed January 27, 2026. The line compounds 2% a year from this chart's base month. It is not a forecast and not a published series. <a href="/methodology/">How we measure</a>.</p>`;
  }
  if (series.id === LONG_RUN_ID) {
    const org = series.source_url
      ? `<a href="${escapeHtml(series.source_url)}">${escapeHtml(series.source_org)}</a>`
      : escapeHtml(series.source_org);
    return `<button type="button" class="cite" aria-describedby="${tipId}" aria-expanded="false" aria-label="Citation for ${escapeHtml(series.title)}">i</button><p class="cite-tip" id="${tipId}" role="tooltip">${escapeHtml(series.method_notes)} ${org}. <a href="/methodology/">How we measure</a>.</p>`;
  }
  const org = series.source_url
    ? `<a href="${escapeHtml(series.source_url)}">${escapeHtml(series.source_org)}</a>`
    : escapeHtml(series.source_org);
  const h5 = series.id === "household-income" ? " Census table H-5." : "";
  return `<button type="button" class="cite" aria-describedby="${tipId}" aria-expanded="false" aria-label="Citation for ${escapeHtml(series.title)}">i</button><p class="cite-tip" id="${tipId}" role="tooltip">Source: ${org}. Series ID: ${escapeHtml(series.series_id)}.${h5} Units: ${escapeHtml(units)}. As of <span class="nowrap">${escapeHtml(series.last_updated)}</span>.${more} <a href="/methodology/">How we measure</a>.</p>`;
}

function csvButton(): string {
  return `<button type="button" class="csv">Download CSV</button>`;
}

function sourceCite(series: Series, extra = ""): string {
  const org = series.source_url
    ? `<a href="${escapeHtml(series.source_url)}">${escapeHtml(series.source_org)}</a>`
    : escapeHtml(series.source_org);
  return `<div class="source-row"><p class="source">${org}. ${escapeHtml(series.series_id)}. Updated <span class="nowrap">${escapeHtml(series.last_updated)}</span>.</p>${citeControl(series, series.units, extra)}</div>`;
}

function whenLabel(date: string, frequency: string): string {
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  const year = date.slice(0, 4);
  if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") {
    return `${month} ${Number(date.slice(8, 10))}, ${year} (weekly)`;
  }
  return `${month} ${year}`;
}

function renderMultipleGrid(ids: readonly string[], byId: Map<string, Series>, reference: Series | undefined, partner: Series | undefined): string {
  const cells = ids.filter((id) => !isDedicatedHistory(id)).map((id) => {
    const series = byId.get(id);
    if (!series || series.status !== "available" || !partner || partner.status !== "available" || series.id === partner.id) return "";
    const from = comparisonStart(series, partner);
    const chart = seriesToChart([series, partner], { transform: "index100", overlay: true, from, compact: true, fedTarget: "index", longRun: longRunOption(partner), title: series.title });
    const change = changeSince(series);
    const stat = change ? `${change.percent < 0 ? "−" : "+"}${formatMagnitude(change.percent)}` : "";
    const tone = change && change.percent < 0 ? "down" : "up";
    const arrow = !change ? "" : change.percent < 0 ? "↓ " : "↑ ";
    return `<article class="multiple"><a href="/series/${escapeHtml(series.id)}/"><h3>${escapeHtml(series.title)}</h3>${stat ? `<p class="multiple-stat ${tone}"><span class="arrow" aria-hidden="true">${arrow}</span>${stat}</p>` : ""}</a>${figure(chart, [series, partner], "index100", reference, indexCaption(from), true)}${historyReachLink(series, byId)}</article>`;
  });
  return `<div class="multiples">${cells.join("")}</div>`;
}

function historyReachLink(series: Series, byId: Map<string, Series>): string {
  const attachment = historyForHost(series.id);
  if (!attachment) return "";
  const history = byId.get(attachment.id);
  if (!history || history.status !== "available") return "";
  const first = firstPublished(history);
  const hostFirst = firstPublished(series);
  const year = first?.date.slice(0, 4) ?? "";
  const sameStart = Boolean(hostFirst && first && hostFirst.date.slice(0, 7) === first.date.slice(0, 7));
  const label = sameStart
    ? (year ? `Unadjusted series from ${year}` : "Unadjusted series")
    : year
      ? `Longer ${attachment.historyLabel.toLowerCase()} history from ${year}`
      : `Longer ${attachment.historyLabel.toLowerCase()} history`;
  return `<p class="history-reach"><a href="/series/${escapeHtml(history.id)}/">${escapeHtml(label)}</a></p>`;
}

function hostHistoryNote(series: Series, byId?: Map<string, Series>): string {
  const hosts = hostsForHistory(series.id);
  if (hosts.length === 0) return "";
  const names = [...new Set(hosts.map((item) => byId?.get(item.hostId)?.title ?? item.hostId.replaceAll("-", " ")))];
  const listed = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
  return `<p class="caption history-host-note">This is the longer official series attached to ${escapeHtml(listed)}. It is not spliced onto that chart.</p>`;
}

function historyView(host: Series, byId: Map<string, Series>, reference: Series | undefined): string {
  const attachment = historyForHost(host.id);
  if (!attachment || attachment.id === host.id) return "";
  const history = byId.get(attachment.id);
  const cpi = byId.get("cpi-u-headline");
  if (!history || history.status !== "available" || !cpi || cpi.status !== "available") return "";
  const first = firstPublished(history);
  const year = first?.date.slice(0, 4) ?? "";
  const heading = year ? `Longer history from ${year}` : "Longer history";
  if (history.id === cpi.id) {
    return `<section class="history-view" aria-label="${escapeHtml(heading)}"><h2>${escapeHtml(heading)}</h2><p class="caption">${escapeHtml(attachment.measure)} The unadjusted series is already compared on this page. The two series are not spliced.</p><p class="history-reach"><a href="/series/${escapeHtml(history.id)}/">${year ? `Open unadjusted headline CPI from ${year}` : "Open unadjusted headline CPI"}</a></p></section>`;
  }
  const from = laterStart(history, cpi);
  const partner = matchingCpi(cpi, history.frequency, headlineCpiAnnuals());
  return `<section class="history-view" aria-label="${escapeHtml(heading)}"><h2>${escapeHtml(heading)}</h2><p class="caption">${escapeHtml(attachment.measure)} Compared with headline CPI over the same span. The two series are not spliced.</p>${responsiveFigure([history, partner], { transform: "index100", from, overlay: true, title: `${history.title} vs headline CPI` }, [history, partner], "index100", reference, indexCaption(from))}<p class="caption">Source: ${escapeHtml(history.source_org)}. ${escapeHtml(history.units)}. Updated ${escapeHtml(history.last_updated)}. <a href="/series/${escapeHtml(history.id)}/">Open this series</a></p></section>`;
}

function logMultiple(series: Series, reference: Series | undefined, domain: { min: number; max: number } | undefined): string {
  const unconnectedIds = series.id.startsWith("llm-token-") ? [series.id] : [];
  const chart = seriesToChart(series, { scale: "log", compact: true, title: series.series_id, yDomain: domain, unconnectedIds });
  const start = series.observations.find((observation) => observation.value !== null);
  const end = [...series.observations].reverse().find((observation) => observation.value !== null);
  const change = start && end && start.value !== null && end.value !== null && start.date !== end.date
    ? (end.value / start.value - 1) * 100
    : null;
  const stat = change === null ? "" : `${change < 0 ? "−" : "+"}${formatMagnitude(change)}`;
  const tone = change !== null && change < 0 ? "down" : "up";
  const arrow = change === null ? "" : change < 0 ? "↓ " : "↑ ";
  return `<article class="multiple"><a href="/series/${escapeHtml(series.id)}/"><h3>${escapeHtml(series.series_id)}</h3>${stat ? `<p class="multiple-stat ${tone}"><span class="arrow" aria-hidden="true">${arrow}</span>${stat}</p>` : ""}</a>${figure(chart, [series], "level", reference, "Log scale.", true)}</article>`;
}

function renderMethod(cpi: Series | undefined): string {
  const run = cpi && cpi.status === "available" ? longRunInflation(cpi) : null;
  const benchName = run ? run.label : "the long-run CPI average";
  const bench = run ? ` The dash-dot line is ${run.label}, ${run.about}. It compounds that rounded rate from the chart's base month. The citation names the two December indexes and the BLS source. The headline and core CPI chart draws the same two reference paths from January 2000, in index points, starting from that month's headline CPI.` : "";
  return `<article class="method-page"><h1>Methodology</h1><p class="lede">Every number on this site is copied from a public source, or calculated from those copies. Nothing is filled in.</p><h2>The headline</h2><p>The home page compares the lowest published price to match GPT-3 on MMLU with headline CPI. The AI percent is the last token price in a month that also has a published CPI value, divided by the first price, minus one. CPI uses the published index for those two calendar months. If the first month has no CPI, or no later price shares a month with CPI, the headline is not shown. Percents on the page are rounded to one decimal. The raw values are printed beside them.</p><p>The home page uses our own GPT-3 level series: the cheapest model at or above GPT-3’s published MMLU score on each day a price was read. The percent runs from the first of those prices to the last one whose calendar month also has a published headline CPI value. A later dot can sit past that month, and it stays on the chart. Headline CPI is published through November 2026, so a December 2026 token price is not in the percent. The home chart shows those prices in dollars on a log scale, with the first and last prices labeled. Epoch’s GPT-3 series is a dashed line labeled Epoch AI estimate. The file date stays in the citation. It is not the headline. Headline CPI is not on that chart. The panel under it says what $100 of the November 2021 basket costs in the latest month both series share.</p><h2>Since January 2020</h2><p>The household cards are the percent change since January 2020. Each card is one price. The legend names the price, all prices (headline CPI), the Fed 2% target, ${benchName}, and the line at 0%. The Fed line compounds 2% a year from January 2020. It is a reference path, not a published price.${bench} A monthly series needs a published value on January 1, 2020. A weekly series uses the last published week in January 2020 and is drawn as weekly points, not a monthly average. A series without that base is left off. The percent is the latest published value divided by that base, minus one. A month the source did not publish is a gap. The housing page still uses a bar chart for its own comparison. The smaller index charts use January 2020 as 100.</p><h2>Chart of the Century</h2><p>The home-page fan is monthly CPI-U, not seasonally adjusted, copied from BLS. Since 2000 and Since 2020 each use a shared start month, so every line is 0% in January of that year. Max uses each series’ first published month as 0%. Series start in different years; those dates are labeled. A month BLS did not publish, including October 2025, stays a gap. Smartphones start in December 2019 and are left off the Since 2000 window. Percent change is latest divided by that start, minus one. Color compares each item with official CPI over the same span.</p><h2>Household income</h2><p>Median household income on the housing page is Census table H-5 current-dollar median income for all races. Years 1967–1983 come from that workbook. Years 1984 onward come from FRED series MEHOINUSA646N, which matches the same H-5 current-dollar column. A year Census prints twice uses the FRED figure, one of the published values, not an average. The inflation-adjusted H-5 column is not used. Price to income is the quarterly Census median new-home price (MSPUS) divided by that year’s income. Census methodology footnotes on the early years stay in the series notes.</p><h2>Longer history</h2><p>Some household charts also have a longer official series: an unadjusted CPI index, a broader house-price index, or an annual child-care index. That view sits on a switch next to the usual chart. The two series are never spliced into one line. Each longer view is compared with headline CPI over the same span, and it names the source, units, and last-updated date. Annual series stay annual. Quarterly series stay quarterly. Headline CPI is averaged over the same year or quarter, using every published month in that period, not only the first month. When a year is incomplete, the comparison uses the official BLS annual average (period M13) if BLS published one — 2025 is 321.943 even though October 2025 has no monthly value — and stays blank if BLS did not. A published gap stays a gap.</p><h2>What a chart shows</h2><ul><li>The line is the published series. A month with no published value is a gap, not a guess.</li><li>Hover a point on a large screen, or tap it on a phone. Arrow keys move across points. The tip shows the value, date, units, series ID, source, frequency, last updated date, and notes. A note can link to the price snapshot and the score source. On an indexed token-price chart, the big number is the published dollar price, and the index versus 100 is a smaller line. On the CPI line of that chart, the big number is the published CPI index and the line under it is the month.</li><li>On a household card, hover or tap anywhere on the chart. The tip names the month, the published price and its units, the percent since January 2020, and headline CPI for that month.</li><li>The source line under the chart stays visible. Notes and the data table sit behind the chart.</li><li>Cobalt, with a down arrow, is a lower price. Terracotta, with an up arrow, is a higher price. The gray line is headline CPI when it is the comparison. The words name them too.</li><li>Indexing to 100, or a percent change, only rescales published pairs. If either value is missing, that point is omitted.</li><li>On a year-over-year chart, a weekly or irregular series drawn with a monthly series uses the last published value in each month. Values are not averaged.</li><li>Token-price charts use a log scale. The Epoch regression column is not copied and is not drawn. The new token series are dots. A line is not drawn between them.</li></ul><h2>Token prices</h2><p>The AI page’s main chart is calculated from prices read on vendor pages and from dated Wayback snapshots, plus scores read from papers and open leaderboards. Nothing is filled in between those dates. The blend is three parts input plus one part output, divided by four. The headline bar is MMLU at or above 43.9, GPT-3 X-Large’s few-shot score in Hendrycks et al. A second bar is MMLU at or above 86.4, GPT-4’s score in the GPT-4 technical report. A third bar is GPQA Diamond few-shot at or above 84.85, Claude Haiku 5.5’s score on Kaggle’s few-shot diamond board. Two older bars use the LMArena text overall rating: at or above gpt-3.5-turbo-1106 on the 2024-05-27 leaderboard, and at or above gpt-4-0613 on that same date. Another uses FrontierSWE v2 from Anthropic’s November 9, 2026 table, at or above Claude Fable 5.1’s score on that table. A model counts on a date only when that date has its price and a score published on or before that date. A score is not copied onto a different model id. Arena names that are only an effort setting are not used. OpenRouter is a cross-check in the price file, not the source of the number. DeepSeek uses the cache-miss peak rate. A page with a short-context price and a long-context price uses the short-context price.</p><p>Each dot is the cheapest qualifying model among the pages read that day. Most days are one vendor. Groq, Mistral, Together, and other Meta hosts did not publish a token table in the pages that could be read. A day is left off a bar when none of the models priced that day has a stored score for that bar.</p><h2>Intelligence and cost</h2><p>The Getting cheaper page also charts Epoch AI’s benchmarked models file (CC BY 4.0). Each dot is one model version with a published Epoch Capabilities Index (ECI) score, a published input price, a published output price, and a version release date. Variants stay as separate dots. They are not averaged. A missing score, price, or date is left out. The blended cost is derived as (3 × input + output) / 4. Large outlined dots are versions that set a new all-time high ECI on their release date. The step line connects those record-setters. Record-setters with no published price, such as the February 2023 LLaMA models, are named in the caption and are not drawn on the cost panel. Models previously recorded that Epoch AI no longer lists, such as GPT-3.5 Turbo (Jan 2024), Claude Opus 4.6 (120k thinking), and GPT-5.4 Pro (no thinking) as of 2026-12-28, are named in the caption. Their stale scores are not plotted.</p><h2>Flags</h2><ul><li>Derived means the value is calculated from other published series. The formula is in Notes. A missing input stays blank.</li><li>Estimate means a number attributes a change to AI. The method is printed with it.</li><li>Stale means an Epoch AI file was last updated more than six months before the latest headline CPI month.</li></ul><h2>What is left out</h2><p>Case-Shiller, Zillow, NAR existing-home prices, KBB, Manheim, and Truflation are not shown. The tracker uses U.S. government series, the public Freddie Mac mortgage rate, and Epoch AI prices under Creative Commons Attribution 4.0. Machine translation, speech transcription, stock images, freelance coding, and customer support have no public time series yet.</p><p><a href="/">Back to the tracker</a></p></article>`;
}

function responsiveFigure(
  input: Series | readonly Series[],
  options: ChartOptions,
  seriesList: Series[],
  transform: "level" | "yoy" | "mom" | "index100",
  reference: Series | undefined,
  captionText?: string,
  dense = false,
): string {
  return `<div class="chart-sizes">${figure(seriesToChart(input, { ...options, size: 360 }), seriesList, transform, reference, captionText, dense, "size-360")}${figure(seriesToChart(input, { ...options, size: 720 }), seriesList, transform, reference, captionText, dense, "size-720")}</div>`;
}

function chartChrome(result: ChartResult): string {
  if (result.legend.length === 0 && !result.title) return "";
  if (!result.title) return "";
  return `<div class="chart-chrome"><p class="chart-title">${escapeHtml(result.title)}</p></div>`;
}

function figure(
  result: ChartResult,
  seriesList: Series[],
  transform: "level" | "yoy" | "mom" | "index100",
  reference: Series | undefined,
  captionText?: string,
  dense = false,
  sizeClass = "",
): string {
  const listed = withReferenceSeries(result, seriesList, transform);
  const headline = seriesList.find((series) => series.id === "cpi-u-headline");
  const run = headline ? longRunInflation(headline) : null;
  const payload = {
    series: listed.map((series) => ({
      name: series.title,
      units: series.id === FED_TARGET_ID || series.id === LONG_RUN_ID ? series.units : unitsFor(series, transform, seriesList),
      id: series.series_id,
      source: series.source_org,
      url: series.source_url,
      frequency: series.frequency,
      updated: series.last_updated,
      stale: isStale(series, reference),
      notes: citationNotes(series, reference, listed, true, transform),
    })),
    points: result.points.map((point) => {
      const series = listed[point.seriesIndex];
      const note = point.note ?? "";
      return {
        s: point.seriesIndex,
        date: point.date,
        value: point.value,
        x: Math.round(point.x * 10) / 10,
        y: Math.round(point.y * 10) / 10,
        note: tipNote(note),
        links: pointLinks(note),
        lead: indexedAiLead(transform, listed, series, point.date, point.value, note),
        ...(point.reference ? { reference: true } : {}),
      };
    }),
  };
  const caption = captionText ?? chartCaption(seriesList[0], transform);
  const chrome = sizeClass ? chartChrome(result) : "";
  const cites = listed.map((series) => citeControl(series, series.id === FED_TARGET_ID || series.id === LONG_RUN_ID ? series.units : unitsFor(series, transform, seriesList))).join("");
  const sources = listed.map((series) => series.id === FED_TARGET_ID || series.id === LONG_RUN_ID
    ? referenceSourceLine(series, run)
    : sourceLine(series, unitsFor(series, transform, seriesList), reference, dense)).join("");
  return `<figure class="chart${sizeClass ? ` ${sizeClass}` : ""}" tabindex="0" aria-label="${escapeHtml(caption)}"><p class="sr-only">Arrow keys read each point. Escape closes the tip.</p>${chrome}${result.svg}${legendHtml(result.legend)}<script type="application/json" class="chart-data">${jsonForScript(payload)}</script><figcaption><p class="caption">${escapeHtml(caption)}</p>${sources}<p class="chart-tools">${cites}${csvButton()}</p></figcaption></figure>`;
}

function legendHtml(items: ChartLegendItem[]): string {
  if (items.length === 0) return "";
  const rows = items.map((item) => {
    const swatch = item.outlined
      ? `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><line x1="1" y1="6" x2="27" y2="6" stroke="${item.color}" stroke-width="2" stroke-linecap="square"/><circle cx="14" cy="6" r="3.2" fill="var(--paper)" stroke="${item.color}" stroke-width="1.6"/></svg>`
      : item.dots
      ? `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><circle cx="5" cy="6" r="2.2" fill="${item.color}"/><circle cx="14" cy="6" r="2.2" fill="${item.color}"/><circle cx="23" cy="6" r="2.2" fill="${item.color}"/></svg>`
      : `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><line x1="1" y1="6" x2="27" y2="6" stroke="${item.color}" stroke-width="2.5" stroke-linecap="round"${item.dash ? ` stroke-dasharray="${item.dash}"` : ""}/></svg>`;
    return `<li>${swatch}<span>${escapeHtml(item.label)}</span></li>`;
  }).join("");
  return `<ul class="chart-legend" aria-label="Chart legend">${rows}</ul>`;
}

function referenceMode(transform: "level" | "yoy" | "mom" | "index100"): "percent" | "index" | "level" {
  if (transform === "index100") return "index";
  if (transform === "level") return "level";
  return "percent";
}

function withReferenceSeries(result: ChartResult, seriesList: Series[], transform: "level" | "yoy" | "mom" | "index100"): Series[] {
  const present = new Set(result.points.filter((point) => point.reference).map((point) => point.seriesId));
  const mode = referenceMode(transform);
  const extras: Series[] = [];
  if (present.has(FED_TARGET_ID) && !seriesList.some((series) => series.id === FED_TARGET_ID)) extras.push(fedCitation(mode));
  if (present.has(LONG_RUN_ID) && !seriesList.some((series) => series.id === LONG_RUN_ID)) {
    const headline = seriesList.find((series) => series.id === "cpi-u-headline");
    const run = headline ? longRunInflation(headline) : null;
    if (run) extras.push(longRunCitation(run, mode));
  }
  return extras.length === 0 ? seriesList : [...seriesList, ...extras];
}

function referenceLine(): string {
  return `<p class="source">Reference path, not data. <a href="${escapeHtml(FED_URL)}">Federal Reserve FOMC Statement on Longer-Run Goals</a>. Reaffirmed <span class="nowrap">January 27, 2026</span>.</p>`;
}

function referenceSourceLine(series: Series, run: LongRunInflation | null): string {
  if (series.id === LONG_RUN_ID) {
    const about = run?.about ?? series.description;
    return `<p class="source">${escapeHtml(series.title)} is ${escapeHtml(about)}.</p>`;
  }
  return referenceLine();
}

function referenceSource(result: ChartResult, cpi: Series): string {
  const parts: string[] = [];
  if (result.points.some((point) => point.seriesId === FED_TARGET_ID)) parts.push(referenceLine());
  const run = longRunInflation(cpi);
  if (run && result.points.some((point) => point.seriesId === LONG_RUN_ID)) {
    parts.push(`<p class="source">${escapeHtml(run.label)} is ${escapeHtml(run.about)}.</p>`);
  }
  return parts.join("");
}

function referenceCites(result: ChartResult, cpi: Series): string {
  const parts: string[] = [];
  if (result.points.some((point) => point.seriesId === FED_TARGET_ID)) parts.push(citeControl(fedCitation("percent")));
  const run = longRunInflation(cpi);
  if (run && result.points.some((point) => point.seriesId === LONG_RUN_ID)) parts.push(citeControl(longRunCitation(run, "percent")));
  return parts.join("");
}

function indexedAiChart(transform: "level" | "yoy" | "mom" | "index100", seriesList: Series[]): boolean {
  return (transform === "index100" || transform === "level") && seriesList.some((series) => series.id.startsWith("llm-"));
}

function formatLeaderCompact(value: number): string {
  if (Math.abs(value - 3.4375) < 1e-9) return "$3.4375";
  if (Math.abs(value - Math.round(value)) < 1e-9) return `$${Math.round(value)}`;
  return `$${value.toFixed(2)}`;
}

function formatMoney(value: number): string {
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  const trimmed = rounded.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  const fraction = trimmed.split(".")[1] ?? "";
  if (fraction.length === 0) return `$${trimmed}`;
  return `$${rounded.toFixed(Math.max(2, fraction.length))}`;
}

function formatWholeDollars(value: number): string {
  const rounded = Math.round(Math.abs(value));
  const grouped = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "−" : ""}$${grouped}`;
}

function formatIndexLine(index: number): string {
  const rounded = Math.round(index * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${text} vs 100 at start`;
}

function tokenFacts(note: string): { model: string; vendor: string; input: string; output: string; score: string } {
  const model = note.match(/Model:?\s*([^.]+)/)?.[1]?.trim() ?? "";
  const vendor = note.match(/Provider ([^.]+)\./)?.[1]?.trim() ?? "";
  const input = note.match(/Input (\$[\d.]+) per 1M tokens/)?.[1] ?? "";
  const output = note.match(/Output (\$[\d.]+) per 1M tokens/)?.[1] ?? "";
  const score = note.match(/(?:MMLU|GPQA Diamond|Arena text overall|FrontierSWE v2) [\d.]+/)?.[0] ?? "";
  return { model, vendor, input, output, score };
}

function indexedAiLead(
  transform: "level" | "yoy" | "mom" | "index100",
  seriesList: Series[],
  series: Series | undefined,
  date: string,
  index: number,
  note: string,
): { kind: "token" | "cpi"; value: string; month: string; model: string; vendor: string; input: string; output: string; score: string; index: string } | null {
  if (!series || !indexedAiChart(transform, seriesList)) return null;
  const raw = series.observations.find((observation) => observation.date === date && observation.value !== null)?.value;
  if (raw == null) return null;
  const indexLine = transform === "index100" ? formatIndexLine(index) : "";
  if (series.id.startsWith("cpi-")) {
    return { kind: "cpi", value: formatFull(raw), month: formatMonth(date), model: "", vendor: "", input: "", output: "", score: "", index: indexLine };
  }
  const facts = tokenFacts(note);
  const vendor = facts.vendor || (series.source_org === "Epoch AI" ? "Epoch AI" : "");
  return {
    kind: "token",
    value: `${formatMoney(raw)} per 1M tokens`,
    month: formatDay(date),
    model: facts.model,
    vendor,
    input: facts.input,
    output: facts.output,
    score: facts.score,
    index: indexLine,
  };
}

function pointLinks(note: string): { label: string; href: string }[] {
  const links: { label: string; href: string }[] = [];
  const price = note.match(/Price: (https?:\/\/\S+)/);
  const score = note.match(/Score: (https?:\/\/\S+)/);
  if (price?.[1]) links.push({ label: "Price snapshot", href: price[1] });
  if (score?.[1]) links.push({ label: "Score source", href: score[1] });
  return links;
}

function tipNote(note: string): string {
  return note.replace(/ Price: https?:\/\/\S+/, "").replace(/ Score: https?:\/\/\S+/, "").trim();
}

function chartCaption(series: Series | undefined, transform: "level" | "yoy" | "mom" | "index100"): string {
  if (transform === "yoy") return "Change from a year earlier. A missing month is skipped.";
  if (transform === "mom") return "Change from the previous month. A missing month is skipped.";
  if (transform === "index100") return "Indexed to 100 at the first shared published point.";
  return series?.description ?? "Published values.";
}

function citationNotes(
  series: Series,
  reference: Series | undefined,
  seriesList: Series[],
  dense = false,
  transform: "level" | "yoy" | "mom" | "index100" = "level",
): string[] {
  const notes: string[] = [];
  if (series.estimate) notes.push("Estimate.");
  if (series.derived) notes.push("Derived.");
  if (isStale(series, reference)) {
    const latest = reference ? [...reference.observations].reverse().find((observation) => observation.value !== null) : undefined;
    const asOf = latest ? ` (${formatMonth(latest.date)})` : "";
    notes.push(`Stale. ${series.source_org} last updated this file on ${series.last_updated}, more than six months before the latest headline CPI month${asOf}.`);
  }
  if (series.method_notes.trim()) {
    notes.push(dense ? "See Notes or the methodology page for the full method." : series.method_notes.trim());
  }
  const partner = seriesList.find((item) => item.id !== series.id);
  const aligned = transform === "yoy" || transform === "mom";
  if (aligned && partner && series.frequency === "weekly" && partner.frequency === "monthly") {
    notes.push("The weekly series is plotted with the monthly series using the last published weekly value in each month. Weeks are not averaged. A month with no published week is left blank.");
  }
  if (aligned && partner && series.frequency === "irregular" && partner.frequency === "monthly") {
    notes.push("The irregular series is plotted with the monthly series using the last published value in each month. Values are not averaged. A month with no published observation is left blank.");
  }
  if (aligned && seriesList.length > 1) notes.push("A percent change is the ratio of two published values. If either value is missing, that change is omitted.");
  const blanks = series.observations.filter((observation) => observation.value === null);
  if (blanks.length === 1) notes.push(`${formatPeriod(blanks[0].date, series.frequency)} has no published value. It is left blank, not estimated.`);
  else if (blanks.length > 1) {
    const labels = blanks.slice(0, 8).map((observation) => formatPeriod(observation.date, series.frequency));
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

function unitsFor(series: Series, transform: "level" | "yoy" | "mom" | "index100", seriesList: Series[]): string {
  const mixedWeekly = seriesList.some((item) => item.frequency === "weekly") && seriesList.some((item) => item.frequency === "monthly");
  if (transform === "yoy" && series.frequency === "weekly" && !mixedWeekly) return `52-week percent change, computed from ${series.units}`;
  if (transform === "yoy") return `12-month percent change, computed from ${series.units}`;
  if (transform === "mom") return `1-month percent change, computed from ${series.units}`;
  if (transform === "index100") return `Index, 100 at the published base. Original units: ${series.units}`;
  return series.units;
}

function sourceLine(series: Series, units = series.units, reference?: Series, dense = false): string {
  const org = series.source_url
    ? `<a href="${escapeHtml(series.source_url)}">${escapeHtml(series.source_org)}</a>`
    : escapeHtml(series.source_org);
  const stale = reference && isStale(series, reference) ? " Stale." : "";
  const h5 = series.id === "household-income" ? " Census table H-5." : "";
  if (dense) return `<p class="source">${org}. ${escapeHtml(series.series_id)}.${h5} Updated <span class="nowrap">${escapeHtml(series.last_updated)}</span>.${stale}</p>`;
  const id = series.series_id ? ` Series ID: ${escapeHtml(series.series_id)}.` : "";
  const frequency = series.frequency ? ` Frequency: ${escapeHtml(series.frequency)}.` : "";
  return `<p class="source">Source: ${org}.${id}${h5} Units: ${escapeHtml(units)}.${frequency} Last updated: <span class="nowrap">${escapeHtml(series.last_updated)}</span>.${stale}</p>`;
}

function barName(series: Series | undefined, fallback: string): string {
  const names: Record<string, string> = {
    "cpi-u-headline": "All consumer prices",
    "fhfa-purchase-only": "House prices",
    "owners-equivalent-rent": "Owner rent",
    "mortgage-payment-median-home": "Mortgage payment",
    "new-home-price": "New-home price",
    "household-income": "Household income",
    "mortgage-rate": "Mortgage rate",
    rents: "Rent",
    "price-to-income": "Price to income",
    "car-insurance": "Car insurance",
    "home-insurance": "Home insurance",
    "health-insurance": "Health insurance",
    "health-insurance-premiums-family": "Health ins. (family)",
    "health-insurance-employee-share-family": "Health ins. (your share)",
  };
  return (series && names[series.id]) || fallback;
}

function comparisonStart(series: Series, partner: Series): string | undefined {
  if (publishedBase(series, "2020-01-01") && publishedBase(partner, "2020-01-01")) return "2020-01-01";
  return laterStart(series, partner);
}

function indexCaption(from: string | undefined): string {
  if (from === "2020-01-01") return "Indexed to 100 in January 2020. Each line uses its own published value that month.";
  return "Indexed to 100 at each series' own published base.";
}

function formatDay(date: string): string {
  const month = formatMonth(date).split(" ")[0] ?? date;
  return `${month} ${Number(date.slice(8, 10))}, ${date.slice(0, 4)}`;
}

function laterStart(left: Series, right: Series): string | undefined {
  const a = firstPublished(left)?.date ?? left.observations[0]?.date;
  const b = firstPublished(right)?.date ?? right.observations[0]?.date;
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
  const when = formatPeriod(latest.date, series.frequency);
  return `<p class="latest">${escapeHtml(series.title)}: ${escapeHtml(quantity(latest.value, series.units))} (${escapeHtml(when)}).</p>`;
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
  if (series.frequency === "annual" || series.frequency === "quarterly") {
    return matchingCpi(partner, series.frequency, headlineCpiAnnuals());
  }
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

const TAGLINE = "Tracking the Cost of Goods and Services in the Age of Abundance";
const SITE_TITLE = `abundAInce: ${TAGLINE}`;

function document(options: { title: string; current: string; body: string; path: string; ogVersion: string; ogAlt: string }): string {
  const home = options.current === "home";
  const name = `<p class="wordmark"><a href="/">${HEADER_MARK}${WORD}</a></p>`;
  const nav = sectionNav(options.current);
  const pageTitle = home ? SITE_TITLE : `${options.title} | abundAInce`;
  const description = escapeHtml(TAGLINE);
  const socialTitle = escapeHtml(home ? HOME_SOCIAL_TITLE : `${options.title} · abundAInce`);
  const canonical = pageUrl(options.path);
  const ogImage = `${SITE_ORIGIN}/og.png?v=${options.ogVersion}`;
  const ogAlt = escapeHtml(options.ogAlt);
  const scripts = home
    ? `<script src="/chart.js" defer></script><script src="/board.js" defer></script><script src="/basket.js" defer></script><script src="/fan-charts.js" defer></script><script src="/fan.js" defer></script><script src="/where-ai.js" defer></script>`
    : `<script src="/chart.js" defer></script>`;
  const head = `<!DOCTYPE html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(pageTitle)}</title><link rel="canonical" href="${escapeHtml(canonical)}"><meta name="description" content="${description}"><meta property="og:title" content="${socialTitle}"><meta property="og:description" content="${description}"><meta property="og:type" content="website"><meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:image" content="${ogImage}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${ogAlt}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${socialTitle}"><meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${ogImage}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/styles.css"><script src="/theme.js"></script></head>`;
  if (home) {
    return `${head}<body class="board"><a class="skip" href="#content">Skip to content</a>${options.body}<footer><p>Published figures only. A month with no source value is left blank.</p><p><a href="/methodology/">Methodology</a> · <a href="/sources/">Sources</a></p></footer>${scripts}<!-- ${WEB_ANALYTICS_TODO} --></body></html>`;
  }
  return `${head}<body><a class="skip" href="#content">Skip to content</a><header class="mast"><div class="brand">${name}<p class="dek">${escapeHtml(TAGLINE)}</p></div>${themeToggle()}</header><nav class="section-nav" aria-label="Sections">${nav}</nav><main id="content">${options.body}</main><footer><p>Published figures only. A month with no source value is left blank.</p><p><a href="/methodology/">Methodology</a> · <a href="/sources/">Sources</a></p></footer>${scripts}<!-- ${WEB_ANALYTICS_TODO} --></body></html>`;
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function shortWhen(date: string): string {
  const month = SHORT_MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${date.slice(0, 4)}`;
}

function unitPhrase(units: string): string {
  if (/\$\/year/i.test(units)) return " a year";
  const per = units.match(/\bper\s+(.+)$/i)?.[1]?.trim();
  if (!per) return "";
  const words = per.replace(/^1m\b/i, "1M");
  return ` per ${words.charAt(0).toLowerCase()}${words.slice(1)}`;
}

function moneyForUnits(value: number, units: string): string {
  if (/\$\/year/i.test(units)) return `${formatWholeDollars(value)} a year`;
  return `${formatMoney(value)}${unitPhrase(units)}`;
}

function plainSpan(start: number, end: number, units: string, startDate: string): string {
  if (/USD|dollar|\$/i.test(units)) return `${moneyForUnits(start, units)} in ${shortWhen(startDate)}, now ${moneyForUnits(end, units)}`;
  return `${formatFull(start)} in ${shortWhen(startDate)}, now ${formatFull(end)}`;
}

function quantity(value: number, units: string): string {
  if (/\$\/year/i.test(units)) return moneyForUnits(value, units);
  if (/USD|dollar/i.test(units)) return `${formatMoney(value)}${unitPhrase(units)}`;
  if (/^percent$/i.test(units.trim())) return `${formatFull(value)}%`;
  return `${formatFull(value)} ${units}`;
}

function gapNotes(seriesList: Series[]): string {
  const byNote = new Map<string, string[]>();
  for (const series of seriesList) {
    for (const observation of series.observations) {
      if (observation.value !== null) continue;
      const note = observation.note?.trim() || "no published value";
      const label = formatPeriod(observation.date, series.frequency);
      const months = byNote.get(note) ?? [];
      if (!months.includes(label)) months.push(label);
      byNote.set(note, months);
    }
  }
  return [...byNote].map(([note, months]) => {
    const body = /[.!?]$/.test(note) ? note : `${note}.`;
    return `<p class="gap">${escapeHtml(months.slice(0, 6).join(", "))}: ${escapeHtml(body)}</p>`;
  }).join("");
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
