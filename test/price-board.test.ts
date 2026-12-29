import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { boardCompareChart, firstPublished, lastPublished, miniSparkline } from "../src/chart/index.ts";
import type { Series } from "../src/schema/index.ts";
import { BOARD_IDS, boardDataFile, boardRows, formatBoardMoney, renderPriceBoard, sortBoardRows } from "../src/templates/board.ts";
import { alignedItemCpi, annualizedPercent, changeFromBoardRange, changeFromRange, fedTargetPace, formatAnnualRate, rangeFromDate, sortKey, spanYears } from "../src/templates/board-range.ts";
import { basketScript, boardScript, chartScript, fanScript, renderSite, stylesheet, themeScript, whereAiScript } from "../src/templates/index.ts";
import { changeSince, formatMagnitude, heroComparison, HERO_AI_ID, HERO_LLM_ID, percentChange } from "../src/templates/stats.ts";
import { availableSeries } from "./support.ts";
import { validateSeries } from "../src/validate/index.ts";

async function loadSeries(): Promise<Series[]> {
  const directory = path.join(process.cwd(), "data", "series");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  const series: Series[] = [];
  for (const file of files) {
    const parsed = JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series;
    assert.deepEqual(validateSeries(parsed, file), [], file);
    series.push(parsed);
  }
  return series;
}

function tickerIds(html: string): string[] {
  return [...html.matchAll(/<article class="ticker[^"]*"[^>]*data-id="([^"]+)"/g)].map((match) => match[1] ?? "");
}

function ticker(html: string, id: string): string {
  const start = html.indexOf(`data-id="${id}"`);
  assert.ok(start >= 0, id);
  const article = html.lastIndexOf("<article", start);
  const end = html.indexOf("</article>", start);
  assert.ok(article >= 0 && end > article, id);
  return html.slice(article, end + "</article>".length);
}

function tickerPrice(row: string): string {
  return row.match(/class="ticker-value(?: [^"]*)?">([^<]+)/)?.[1] ?? "";
}

function tickerPercent(row: string): string {
  const pill = row.match(/class="change-pill[^"]*">\s*<span[^>]*>[^<]*<\/span>\s*([^<]+)/)?.[1]?.trim();
  if (pill) return pill;
  return row.match(/class="ticker-value (?:cheaper|pricier)">\s*<span[^>]*>[^<]*<\/span>\s*([^<]+)/)?.[1]?.trim() ?? "";
}

function chartEndPercent(row: string, name: string): string {
  const labels = [...row.matchAll(/class="line-label"[^>]*>([^<]+)/g)].map((match) => match[1] ?? "");
  const hit = labels.find((label) => label.startsWith(`${name} `) || label.startsWith("Tokens "));
  return hit?.split(/\s+/).at(-1) ?? "";
}

describe("price board latest sourced price", () => {
  it("prints the latest token price on the static row when CPI ends in an earlier month", () => {
    const llm = availableSeries({
      id: HERO_LLM_ID,
      title: "Cheapest blended token price, GPT-3 level",
      section: "ai-deflation",
      units: "USD per 1M tokens",
      frequency: "irregular",
      observations: [
        { date: "2021-11-20", value: 50, provenance: "derived" },
        { date: "2025-06-01", value: 1, provenance: "derived" },
        { date: "2025-07-15", value: 0.5, provenance: "derived" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI",
      section: "cpi",
      units: "Index 1982-84=100",
      frequency: "monthly",
      observations: [
        { date: "2021-11-01", value: 200, provenance: "source" },
        { date: "2025-06-01", value: 240, provenance: "source" },
      ],
    });
    const html = renderPriceBoard(new Map([[llm.id, llm], [cpi.id, cpi]]));
    const row = ticker(html, HERO_LLM_ID);
    const latestPrice = `${formatBoardMoney(0.5)}/1M tok`;
    const latestPercent = `−${formatMagnitude(percentChange(50, 0.5))}`;
    const stalePrice = `${formatBoardMoney(1)}/1M tok`;
    assert.equal(tickerPrice(row), latestPrice);
    assert.equal(tickerPercent(row), latestPercent);
    assert.equal(chartEndPercent(row, "Tokens"), latestPercent);
    assert.equal(row.includes(stalePrice), false, "static row must not keep the last CPI-month token price");
    const aligned = alignedItemCpi(llm, cpi, "2021-11-01");
    assert.ok(aligned);
    assert.equal(aligned.endDate, "2025-06-01");
    assert.match(row, new RegExp(`CPI \\+${formatMagnitude(aligned.cpiPercent).replace(".", "\\.")}`));
  });

  it("keeps every board row's static ticker and chart end label on that series' latest published point", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const byId = new Map(series.map((item) => [item.id, item]));
    const cpi = byId.get("cpi-u-headline");
    assert.ok(cpi);
    for (const id of BOARD_IDS) {
      const item = byId.get(id);
      if (!item || item.status !== "available") continue;
      const from = id === HERO_LLM_ID ? "2021-11-01" : "2020-01-01";
      const start = firstPublished(item, from);
      const end = lastPublished(item);
      assert.ok(start && end, id);
      const row = ticker(home.html, id);
      const percent = percentChange(start.value, end.value);
      const signed = `${percent < 0 ? "−" : "+"}${formatMagnitude(percent)}`;
      assert.equal(tickerPercent(row), signed, `${id} static percent`);
      const endName = id === HERO_LLM_ID ? "Tokens" : undefined;
      if (endName) assert.equal(chartEndPercent(row, endName), signed, `${id} chart end label`);
      if (!/^index/i.test(item.units.trim())) {
        const unit = id === HERO_LLM_ID ? "/1M tok" : "";
        if (unit) assert.equal(tickerPrice(row), `${formatBoardMoney(end.value)}${unit}`, `${id} static price`);
      }
      const aligned = alignedItemCpi(item, cpi, from);
      if (aligned) {
        assert.match(
          row,
          new RegExp(`CPI ${aligned.cpiPercent < 0 ? "−" : "\\+"}${formatMagnitude(aligned.cpiPercent).replace(".", "\\.")}`),
          `${id} CPI comparison`,
        );
      }
    }
  });
});

describe("board money", () => {
  it("prints whole dollars, two-decimal small dollars, and grouped mortgage-scale amounts", () => {
    assert.equal(formatBoardMoney(60), "$60");
    assert.equal(formatBoardMoney(0.2), "$0.20");
    assert.equal(formatBoardMoney(6.761), "$6.76");
    assert.equal(formatBoardMoney(3.886), "$3.89");
    assert.equal(formatBoardMoney(2133.4), "$2,133");
  });
});

describe("board compare chart", () => {
  it("puts line names in the right gutter instead of on the last point", () => {
    const item = availableSeries({
      id: "beef",
      title: "Ground beef",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2026-10-01", value: 174, provenance: "source" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Official CPI",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2026-10-01", value: 130, provenance: "source" },
      ],
    });
    const svg = boardCompareChart(item, cpi, "2020-01-01", 360).svg;
    const plotRight = Number(svg.match(/<line class="x-axis"[^>]*x2="([\d.]+)"/)?.[1]);
    const lastX = [...svg.matchAll(/<path d="([^"]*)"/g)]
      .flatMap((match) => [...match[1].matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((point) => Number(point[1])))
      .reduce((max, x) => Math.max(max, x), 0);
    const labels = [...svg.matchAll(/<text class="line-label" x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)];
    assert.ok(labels.length >= 2);
    for (const label of labels) {
      const x = Number(label[1]);
      assert.ok(x >= plotRight, `${label[3]} at ${x} overlaps the plot ending at ${plotRight}`);
      assert.ok(x > lastX, `${label[3]} at ${x} sits on the line ending at ${lastX}`);
    }
  });
});

describe("mini sparkline", () => {
  it("plots published points on an independent y-axis so a small swing still fills the spark", () => {
    const steep = availableSeries({
      id: "beef",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2021-01-01", value: 174, provenance: "source" },
      ],
    });
    const mild = availableSeries({
      id: "health-insurance",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2021-01-01", value: 90, provenance: "source" },
      ],
    });
    const steepSvg = miniSparkline(steep, "2020-01-01", { width: 100, height: 36, color: "#C2410C" });
    const mildSvg = miniSparkline(mild, "2020-01-01", { width: 100, height: 36, color: "#0F766E" });
    assert.match(steepSvg, /<path d="|<circle class="isolated-dot"/);
    assert.match(mildSvg, /<path d="|<circle class="isolated-dot"/);
    const sparkYs = (svg: string) => [
      ...[...svg.matchAll(/[ML][\d.]+,([\d.]+)/g)].map((match) => Number(match[1])),
      ...[...svg.matchAll(/\scy="([\d.]+)"/g)].map((match) => Number(match[1])),
    ];
    const steepYs = sparkYs(steepSvg);
    const mildYs = sparkYs(mildSvg);
    const steepSpan = Math.max(...steepYs) - Math.min(...steepYs);
    const mildSpan = Math.max(...mildYs) - Math.min(...mildYs);
    assert.ok(steepSpan >= 28, `steep span ${steepSpan}`);
    assert.ok(mildSpan >= 28, `mild span ${mildSpan}`);
    const steepPath = [...steepSvg.matchAll(/<path d="([^"]*)"/g)].map((match) => match[1]).join(" ");
    assert.equal(/[CSTQ]/.test(steepPath), false);
    const dashed = miniSparkline(
      availableSeries({
        id: "beef",
        observations: [
          { date: "2020-01-01", value: 100, provenance: "source" },
          { date: "2020-02-01", value: 110, provenance: "source" },
          { date: "2020-03-01", value: 120, provenance: "source" },
        ],
      }),
      "2020-01-01",
      { width: 100, height: 36, color: "var(--cpi-line)", dash: "6 4" },
    );
    assert.match(dashed, /stroke-dasharray="6 4"/);
  });

  it("breaks the line across a missing month instead of filling it in", () => {
    const gapped: Series = availableSeries({
      observations: [
        { date: "2020-01-01", value: 10, provenance: "source" },
        { date: "2020-02-01", value: null, provenance: "source" },
        { date: "2020-03-01", value: 12, provenance: "source" },
      ],
    });
    const svg = miniSparkline(gapped, "2020-01-01");
    const moves = [...svg.matchAll(/<path d="([^"]*)"/g)].reduce((count, path) => count + (path[1].match(/M/g)?.length ?? 0), 0);
    const dots = svg.match(/class="isolated-dot"/g)?.length ?? 0;
    assert.equal(moves + dots, 2);
    assert.equal(dots, 2);
  });
});

describe("snappy price board", () => {
  it("renders KPI cards, live search, filter pills, sparklines, and an expanded Ground beef chart from published files", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const html = home.html;
    const byId = new Map(series.map((item) => [item.id, item]));
    const headline = byId.get("cpi-u-headline");
    const llm = byId.get(HERO_LLM_ID);
    const beef = byId.get("beef");
    const payment = byId.get("mortgage-payment-median-home");
    const ai = byId.get(HERO_AI_ID);
    assert.ok(headline && llm && beef && payment && ai);
    const hero = heroComparison(llm, headline);
    const cpiChange = changeSince(headline);
    const mortgageChange = changeSince(payment);
    const beefChange = changeSince(beef);
    const aiChange = changeFromRange(ai, undefined);
    assert.ok(hero && cpiChange && mortgageChange && beefChange && aiChange);

    assert.match(html, /<body class="board">/);
    assert.match(html, /data-theme="light"/);
    assert.match(html, /Updated /);
    assert.match(html, /U\.S\. public data/);
    assert.match(html, /class="cite board-info"/);
    assert.match(html, /AI got 99% cheaper\. Your bills haven't… yet\?/);
    assert.match(html, /Tracking the Cost of Goods and Services in the Age of Abundance/);
    assert.match(html, /data-theme-set="light"/);
    assert.match(html, /data-theme-set="dark"/);
    assert.match(html, /src="\/theme\.js"/);
    assert.match(html, /<input id="board-search"/);
    assert.match(html, /placeholder="Search eggs, rent, insurance\.\.\."/);
    assert.match(html, />All</);
    assert.match(html, />Wallet</);
    assert.match(html, />Housing</);
    assert.match(html, />AI</);
    assert.match(html, /<select id="board-range"/);
    assert.match(html, /Since 2020 · COVID/);
    assert.match(html, /Since 2025 · Past year/);
    assert.match(html, /Since 2022 · ChatGPT/);
    assert.match(html, /Since 2008 · Great Recession/);
    assert.match(html, /Since 2000 · This century/);
    assert.match(html, /Since 1980/);
    assert.match(html, /All history · Max/);
    assert.equal(html.includes(">1Y<"), false);
    assert.equal(html.includes('class="range-pill"'), false);
    assert.match(html, /data-start-year="1984"/);
    assert.match(html, />Total</);
    assert.equal(html.includes(">Total change<"), false);
    assert.match(html, />By year</);
    assert.match(html, /class="board-studio"/);
    assert.equal(html.includes("board-more"), false);
    assert.equal(html.includes("Show all"), false);
    assert.equal(html.includes("See more"), false);
    assert.match(html, /class="board-empty"/);
    assert.match(html, /↗ Share/);
    assert.match(html, /data-selected="beef"/);
    assert.match(html, /SINCE JAN 2020/);
    assert.match(html, /class="board-list-head"/);
    assert.match(html, /<select id="board-sort"/);
    assert.match(html, />Biggest increase</);
    assert.match(html, />Biggest drop</);
    assert.match(html, />Biggest move</);
    assert.match(html, />A–Z</);
    assert.match(html, /class="board-readout"/);
    assert.match(html, /class="board-readout-cpi"/);
    assert.match(html, /class="board-plot"/);
    assert.match(html, /data-board-src="\/data\/board\.[a-f0-9]{16}\.json"/);
    assert.equal(html.includes('class="chart-data"'), false);
    assert.match(html, /src="\/board\.js"/);
    assert.match(html, /src="\/basket\.js"/);
    assert.ok(html.length < 510_000, `home HTML is ${html.length} bytes`);

    const economies = html.slice(html.indexOf('class="economies"'), html.indexOf("price-board"));
    assert.match(economies, /What AI touches/);
    assert.match(economies, /AI intelligence/);
    assert.match(economies, /Total inflation \(CPI\)/);
    assert.match(economies, /Headline CPI-U/);
    assert.match(economies, /Mar 2023–Feb 2025/);
    assert.match(economies, /since Jan 2020/);
    assert.match(economies, /YoY/);
    assert.match(economies, new RegExp(`▼[\\s\\S]*−${formatMagnitude(aiChange.percent).replace(".", "\\.")}`));
    assert.match(economies, new RegExp(`▲[\\s\\S]*\\+${formatMagnitude(cpiChange.percent).replace(".", "\\.")}`));
    assert.equal(economies.includes("Mortgage payment"), false);
    assert.equal(economies.includes("MORTGAGE30US"), false);
    assert.equal(/\bPercent\b/.test(economies), false);
    assert.equal(economies.includes("\u2014"), false);

    const nav = html.match(/<nav class="section-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const labels = [...nav.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((match) => [match[1], match[2]]);
    assert.deepEqual(labels, [
      ["/ai-deflation/", "Cheaper"],
      ["/realflation/", "Pricier"],
      ["/housing/", "Housing"],
      ["/cpi/", "CPI"],
      ["/sources/", "Sources"],
    ]);

    for (const id of BOARD_IDS) {
      const item = byId.get(id);
      if (!item || item.status !== "available") continue;
      assert.match(html, new RegExp(`data-id="${id}"`), id);
    }
    assert.equal(html.includes("data-id=\"mortgage-rate\""), false);
    assert.equal(html.includes("MORTGAGE30US"), false);
    assert.equal(html.includes("APU0000703112"), false);
    assert.equal(html.includes("GPT-3 level / blend"), false);

    assert.match(html, /Health ins\. \(family\)/);
    assert.match(html, /Health ins\. \(your share\)/);
    assert.equal(html.includes("Family premiums"), false);
    assert.equal(html.includes("Employee share"), false);

    const beefRow = ticker(html, "beef");
    assert.match(beefRow, /Ground beef/);
    assert.match(beefRow, /\$6\.76\/lb/);
    assert.match(beefRow, /class="change-pill pricier"/);
    const beefAnnual = annualizedPercent(beefChange.start, beefChange.end, beefChange.startDate, beefChange.endDate);
    assert.ok(beefRow.includes(formatAnnualRate(beefAnnual)));
    assert.match(beefRow, /class="annual-rate"/);
    assert.equal(beefRow.includes("pts vs CPI"), false);
    assert.match(beefRow, new RegExp(`\\+${formatMagnitude(beefChange.percent).replace(".", "\\.")}`));
    assert.match(beefRow, /class="sparkline"/);
    assert.match(beefRow, /<path d="/);
    assert.match(beefRow, /aria-expanded="false"/);
    assert.match(beefRow, /<button type="button" class="ticker-toggle"/);
    assert.match(beefRow, /Official CPI/);
    assert.match(beefRow, /class="chart-legend"/);
    assert.match(beefRow, /class="chart-sizes"/);
    assert.match(beefRow, /class="x-label"/);
    assert.match(beefRow, />2020</);
    assert.match(beefRow, />2026</);
    assert.match(beefRow, /stroke-dasharray="6 4"/);
    assert.match(beefRow, /COVID '20/);
    assert.match(beefRow, /Ukraine '22/);
    assert.match(beefRow, /ChatGPT '22/);
    assert.match(beefRow, /Tariffs '25/);
    assert.match(beefRow, /data-start-year="1984"/);
    assert.match(beefRow, /stroke-dasharray="2 5"/);
    assert.match(beefRow, /class="board-readout"/);
    assert.match(beefRow, /Nov 2026 · \$6\.76\/lb · ▲ \+74\.0% since Jan 2020 · <span class="board-readout-cpi">CPI \+30\.3%<\/span>/);
    assert.equal(beefRow.includes('class="chart-data"'), false);
    assert.match(beefRow, /Beef \+74\.0%/);
    const beefLabelX = Number(beefRow.match(/<text class="line-label" x="([\d.]+)"[^>]*>Beef \+74\.0%/)?.[1]);
    const plotRight = Number(beefRow.match(/<line class="x-axis"[^>]*x2="([\d.]+)"/)?.[1]);
    assert.ok(beefLabelX >= plotRight, `Beef label x ${beefLabelX} should sit in the gutter past the plot ${plotRight}`);
    assert.match(beefRow, /Source: U\.S\. Bureau of Labor Statistics/);
    assert.match(beefRow, /a pound/i);
    assert.match(beefRow, /Updated /);
    assert.match(beefRow, /lapse in appropriations/);
    assert.match(beefRow, /href="\/realflation\/"/);
    assert.match(beefRow, new RegExp(`Up from \\$3\\.89 a pound in January 2020, compared with ▲ \\+${formatMagnitude(cpiChange.percent).replace(".", "\\.")} for official CPI`));

    const eggsRow = ticker(html, "eggs");
    assert.match(eggsRow, /aria-expanded="false"/);
    assert.match(eggsRow, / hidden/);

    const tokenRow = ticker(html, HERO_LLM_ID);
    const tokenEnd = lastPublished(llm);
    assert.ok(tokenEnd);
    assert.match(tokenRow, /AI tokens/);
    assert.match(tokenRow, new RegExp(`${formatBoardMoney(tokenEnd.value).replaceAll("$", "\\$")}/1M tok`));
    assert.match(tokenRow, /class="change-pill cheaper"/);
    assert.match(tokenRow, /\$60 per 1M tokens in November 2021/);
    assert.match(tokenRow, /Data starts Nov 2021/);
    assert.equal(tokenRow.includes("(USD per 1M tokens)"), false);

    const boardSlice = html.slice(html.indexOf('class="price-board"'), html.indexOf('id="where-ai-helps"') === -1 ? html.length : html.indexOf('id="where-ai-helps"'));
    assert.equal(/\bIndex \d/.test(boardSlice), false, "Price Board must not print raw Index NNN values");
    assert.equal(boardSlice.includes("on the price index"), false);
    const fhfaRow = ticker(html, "fhfa-purchase-only");
    assert.match(fhfaRow, /FHFA index/);
    assert.match(fhfaRow, /ticker-value pricier|ticker-value cheaper/);
    assert.equal(/ticker-value[^>]*>\s*[\d.]/.test(fhfaRow), false);
    const groceriesRow = ticker(html, "groceries");
    assert.match(groceriesRow, /BLS CPI/);
    assert.equal(groceriesRow.includes("change-pill"), false);

    const benchStart = html.indexOf('class="board-bench"');
    const tickersStart = html.indexOf('class="tickers"');
    const firstTicker = html.indexOf('<article class="ticker');
    assert.ok(benchStart > tickersStart && benchStart < firstTicker, `bench ${benchStart} ticker ${firstTicker}`);
    const bench = html.slice(benchStart, html.indexOf("</article>", benchStart) + "</article>".length);
    assert.match(bench, /Official inflation \(CPI\)/);
    const cpiAnnual = annualizedPercent(cpiChange.start, cpiChange.end, cpiChange.startDate, cpiChange.endDate);
    assert.ok(bench.includes(fedTargetPace(cpiAnnual)));
    assert.match(bench, /BLS CPI-U/);
    assert.match(bench, /stroke-dasharray="6 4"/);
    assert.match(bench, /class="ticker-value pricier"/);
    assert.ok(bench.includes(`+${formatMagnitude(cpiChange.percent)}`));
    assert.equal(html.includes("pts vs CPI"), false);
    assert.equal(tickerIds(html).includes("cpi-u-headline"), false);

    const css = await readFile(path.join(process.cwd(), "src/templates/site.css"), "utf8");
    assert.match(css, /\.economies \{[\s\S]*grid-template-columns:\s*1fr 1fr/);
    assert.match(css, /\.board-controls \{[\s\S]*flex-direction:\s*column/);
    assert.match(css, /\.board-toolbar \{[\s\S]*min-height:\s*36px/);
    assert.match(css, /\.board-pill \{[\s\S]*min-height:\s*44px/);
    assert.match(css, /#c2410c/i);
    assert.match(css, /#0369a1/i);
    assert.match(css, /#f7f7f4/i);
    assert.equal(/prefers-color-scheme:\s*dark/.test(css), false);
    assert.match(css, /body\.board \.ticker-drawer figure\.chart svg \{[\s\S]*width:\s*100%/);
    assert.match(css, /@media \(min-width: 800px\) \{[\s\S]*\.chart-sizes \.size-720 \{[\s\S]*display:\s*block/);
    assert.match(css, /\.board-range-select[\s\S]*min-height:\s*36px/);
    assert.match(css, /\.board-range-wrap[\s\S]*flex:\s*1 1 100%/);
    assert.match(css, /@media \(min-width: 1024px\) \{[\s\S]*\.board-stage \{[\s\S]*grid-template-columns/);
    assert.match(css, /\.board-studio \{[\s\S]*position:\s*sticky/);
    assert.match(css, /\.board-range-select[\s\S]*appearance:\s*none/);
    assert.equal(/\.range-pills/.test(css), false);
    assert.equal(/\.range-pill \{/.test(css), false);
    assert.match(css, /\.board-sort-select[\s\S]*min-height:\s*36px/);
    assert.match(css, /\.board-range-label \{[\s\S]*min-height:\s*44px/);
    assert.match(css, /\.change-pill \{[\s\S]*border:\s*0/);
    assert.match(css, /\.annual-rate[\s\S]*font-variant-numeric:\s*tabular-nums/);
    assert.match(css, /\.board-bench \{[\s\S]*background:\s*var\(--surface-subtle\)/);
    assert.match(css, /\.ticker-cat \+ \.annual-rate::before[\s\S]*content:\s*" · "/);
    assert.equal(/\.vs-cpi/.test(css), false);
    assert.match(css, /\.board-caret/);
    assert.match(css, /\.board-search-toggle/);
    assert.match(css, /touch-action:\s*pan-y/);
    assert.match(css, /\.board-readout-cpi \{[\s\S]*white-space:\s*nowrap/);
    assert.match(css, /figure\.chart:focus-visible/);
    assert.match(css, /--chart-surface:\s*#ffffff/);
    assert.equal(/webfont|fonts\.google|typekit/i.test(css), false);

    const sources = pages.find((page) => page.path === "sources/index.html");
    assert.ok(sources);
    assert.match(sources.html, /<h1>Sources<\/h1>/);
    assert.match(sources.html, /Ground beef/);
    assert.match(sources.html, /href="\/methodology\/"/);

    for (const pathName of ["ai-deflation/index.html", "cpi/index.html", "realflation/index.html", "housing/index.html", "methodology/index.html"]) {
      assert.ok(pages.some((page) => page.path === pathName), pathName);
    }
  });

  it("filters ticker rows from the board script as you type and press filter pills", () => {
    assert.match(boardScript, /board-search/);
    assert.match(boardScript, /data-filter/);
    assert.match(boardScript, /board-filter/);
    assert.match(boardScript, /wallet/);
    assert.match(boardScript, /aria-expanded/);
    assert.match(boardScript, /aria-pressed/);
    assert.match(boardScript, /row\.hidden/);
    assert.match(boardScript, /ticker-toggle/);
    assert.match(boardScript, /replaceState/);
    assert.match(boardScript, /requestAnimationFrame/);
    assert.match(boardScript, /translate3d/);
    assert.match(boardScript, /searchParams\.set\("range"/);
    assert.match(boardScript, /data-view/);
    assert.match(boardScript, /parseSort/);
    assert.match(boardScript, /searchParams\.delete\("sort"\)/);
    assert.match(boardScript, /board-sort/);
    assert.match(boardScript, /YTD \(partial\)/);
    assert.match(boardScript, /frequency === "annual"/);
    assert.match(boardScript, /yearTickIndexes/);
    assert.match(boardScript, /valueLabelLayout/);
    assert.match(boardScript, /yearGroups/);
    assert.match(boardScript, /board-share/);
    assert.match(boardScript, /board-empty/);
    assert.match(boardScript, /ticker-since/);
    assert.match(boardScript, /Copied/);
    assert.match(boardScript, /MIN_X_LABEL_GAP/);
    assert.match(boardScript, /placeEventLabels/);
    assert.match(boardScript, /startYearNote/);
    assert.match(boardScript, /maxEvents/);
    assert.match(boardScript, /centuryEvents/);
    assert.match(boardScript, /longEvents/);
    assert.match(boardScript, /board-range/);
    assert.match(boardScript, /Since 2000 · This century/);
    assert.match(boardScript, /Since 2008 · Great Recession/);
    assert.match(boardScript, /Since 1980/);
    assert.match(boardScript, /alignedCpiPercent/);
    assert.match(boardScript, /annualizedPercent/);
    assert.match(boardScript, /paintBench/);
    assert.match(boardScript, /Fed target 2%/);
    assert.match(boardScript, /board-bench-pace/);
    assert.match(boardScript, /data-plot-top/);
    assert.match(boardScript, /abundaince:range/);
  });

  it("renders default Since 2020 rows in highest percent-change order with no load-time sort jump", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const byId = new Map(series.map((item) => [item.id, item]));
    const expected = sortBoardRows(boardRows(byId));
    assert.ok(expected.length >= 8);
    const keys = expected.map((row) =>
      sortKey({
        name: row.name,
        percent: row.change.percent,
        annual: annualizedPercent(row.change.start, row.change.end, row.change.startDate, row.change.endDate),
      }),
    );
    for (let index = 1; index < keys.length; index += 1) {
      const left = keys[index - 1];
      const right = keys[index];
      if (left == null || right == null) continue;
      assert.ok(
        left >= right,
        `${expected[index - 1]?.name} ${left} should sit above ${expected[index]?.name} ${right}`,
      );
    }
    assert.deepEqual(tickerIds(home.html), expected.map((row) => row.id));
    assert.equal(expected[0]?.id, "mortgage-payment-median-home");
    assert.equal(expected.at(-1)?.id, "llm-token-mmlu-gpt3-blend");
    const boardAt = home.html.indexOf('class="price-board"');
    const centuryAt = home.html.indexOf('id="chart-of-the-century"');
    const helpsAt = home.html.indexOf('id="where-ai-helps"');
    const basketAt = home.html.indexOf('id="real-inflation"');
    const footerAt = home.html.indexOf("<footer");
    assert.ok(boardAt >= 0 && centuryAt > boardAt && helpsAt > centuryAt && basketAt > helpsAt && footerAt > basketAt);
  });

  it("keeps the 390px board inside the viewport, with unclipped KPI cards and compact controls", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const dir = await mkdtemp(path.join(tmpdir(), "board-390-"));
    const file = path.join(dir, "board.html");
    const html = home.html
      .replace('<link rel="stylesheet" href="/styles.css">', `<style>${stylesheet}</style>`)
      .replace('<script src="/chart.js" defer></script>', "")
      .replace('<script src="/board.js" defer></script>', `<script>${boardScript}</script>`)
      .replace('<script src="/basket.js" defer></script>', `<script>${basketScript}</script>`);
    await writeFile(file, html);
    const measured = await measureBoard(chrome, `file://${file}`, 390);
    assert.equal(measured.scrollWidth <= 390, true, `page scrollWidth ${measured.scrollWidth}`);
    assert.equal(measured.kpis.length, 2);
    for (const card of measured.kpis) {
      assert.ok(card.left >= 0, `${card.name} left ${card.left}`);
      assert.ok(card.right <= 390, `${card.name} clipped at ${card.right}`);
      assert.ok(card.hintRight <= card.cardRight + 0.5, `${card.name} units clip at ${card.hintRight} > ${card.cardRight}`);
      assert.ok(card.hintBottom <= card.cardBottom + 1, `${card.name} units clipped vertically ${card.hintBottom} > ${card.cardBottom}`);
      assert.match(card.hint, /1M tok|YoY/);
      assert.ok(card.overflow === "none" || card.overflow === "visible", `${card.name} overflow ${card.overflow}`);
    }
    if (measured.pills.length > 0) {
      for (const pill of measured.pills) {
        assert.ok(pill.height >= 32, `${pill.text} height ${pill.height}`);
        assert.ok(pill.right <= 390, `${pill.text} right ${pill.right}`);
      }
    } else {
      assert.ok(measured.filterHeight >= 32, `filter height ${measured.filterHeight}`);
      assert.ok(measured.filterHeight <= 40, `filter height ${measured.filterHeight} should stay compact`);
      assert.ok(measured.filterRight <= 390, `filter right ${measured.filterRight}`);
    }
    assert.ok(measured.sortHeight >= 32, `sort height ${measured.sortHeight}`);
    assert.ok(measured.sortHeight <= 40, `sort height ${measured.sortHeight} should stay compact`);
    assert.ok(measured.sortRight <= 390, `sort right ${measured.sortRight}`);
    assert.ok(measured.rangeLabelHeight >= 44, `range label height ${measured.rangeLabelHeight}`);
    assert.ok(measured.rangeLabelRight <= 390, `range label right ${measured.rangeLabelRight}`);
    assert.equal(measured.rangeOptions.length, 7);
    assert.deepEqual(measured.rangeOptions, [
      "Since 2025 · Past year",
      "Since 2022 · ChatGPT",
      "Since 2020 · COVID",
      "Since 2008 · Great Recession",
      "Since 2000 · This century",
      "Since 1980",
      measured.rangeOptions[6],
    ]);
    assert.match(measured.rangeOptions[6] ?? "", /All history · Max/);
    assert.ok(measured.rangeHeight >= 32, `range height ${measured.rangeHeight}`);
    assert.ok(measured.rangeHeight <= 40, `range height ${measured.rangeHeight} should stay compact`);
    assert.ok(measured.rangeRight <= 390, `range right ${measured.rangeRight}`);
    assert.equal(measured.beefOpen, false);
    assert.match(measured.beefHeadline, /Ground beef/);
    assert.equal(measured.searchHidesBeef, true);
    assert.equal(measured.emptySearchShown, true);
    assert.match(measured.emptySearchText, /No items match/);
    assert.match(measured.emptySearchText, /clear search/);
    assert.equal(measured.emptyCleared, true);
    assert.equal(measured.hasMore, false);
    assert.ok(measured.visibleTickers >= 8, `visible tickers ${measured.visibleTickers}`);
    assert.equal(measured.cheaperHidesBeef, true);
    assert.equal(measured.scrollWidth, 390, `fold scrollWidth ${measured.scrollWidth}`);
    assert.ok(measured.rowsAboveFold >= 5, `only ${measured.rowsAboveFold} ticker rows above 844px`);
    assert.equal(measured.rangeFits, true, "Since dropdown label is truncated");
    assert.equal(measured.sortFits, true, "Biggest increase is truncated");
    assert.match(measured.sortText, /Biggest increase/);
    assert.ok(measured.headlineBottom > 0 && measured.headlineBottom < 844, `headline ${measured.headlineBottom}`);
    assert.ok(measured.heroBottom > 0 && measured.heroBottom < 844, `hero ${measured.heroBottom}`);
    assert.ok(measured.controlsBottom > 0 && measured.controlsBottom < 844, `controls ${measured.controlsBottom}`);
    for (const width of [768, 1440]) {
      const wide = await measureBoard(chrome, `file://${file}`, width);
      assert.equal(wide.scrollWidth <= width, true, `${width}px scrollWidth ${wide.scrollWidth}`);
      assert.equal(wide.rangeOptions.length, 7, `${width}px range options`);
      assert.ok(wide.rangeHeight >= 32, `${width}px range height ${wide.rangeHeight}`);
      assert.ok(wide.rangeHeight <= 40, `${width}px range height ${wide.rangeHeight} should stay compact`);
      assert.ok(wide.rangeRight <= width, `${width}px range right ${wide.rangeRight}`);
      assert.ok(wide.sortHeight >= 32, `${width}px sort height ${wide.sortHeight}`);
      assert.ok(wide.sortHeight <= 40, `${width}px sort height ${wide.sortHeight} should stay compact`);
      assert.ok(wide.sortRight <= width, `${width}px sort right ${wide.sortRight}`);
    }
  });

  it("sorts live rows by increase, drop, move, and A–Z, re-sorts on timeframe, and hydrates ?sort= with ?range=", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const board = boardDataFile(byId);
    const measured = await measureSort(chrome, {
      html: home.html,
      css: stylesheet,
      board: boardScript,
      chart: chartScript,
      jsonPath: board.url,
      json: board.json,
    }, 390);
    assert.equal(measured.scrollWidth <= 390, true, `page scrollWidth ${measured.scrollWidth}`);
    assert.equal(measured.errors.length, 0, measured.errors.join("\n"));
    assert.deepEqual(measured.defaultIds, measured.expectedIncrease);
    assert.deepEqual(measured.dropIds, measured.expectedDrop);
    assert.deepEqual(measured.moveIds, measured.expectedMove);
    assert.deepEqual(measured.azIds, measured.expectedAz);
    assert.match(measured.urlAfterDrop, /[?&]sort=drop/);
    assert.match(measured.urlAfterDrop, /[?&]range=2020/);
    assert.equal(/[?&]sort=/.test(measured.urlAfterIncrease), false);
    assert.match(measured.urlAfterIncrease, /[?&]range=2020/);
    assert.notDeepEqual(measured.maxIds, measured.defaultIds);
    assert.deepEqual(measured.maxIds, measured.expectedMax);
    assert.ok(measured.maxFirstName);
    assert.match(measured.maxGroceriesBadge, /940\.5%/);
    assert.deepEqual(measured.hydratedIds, measured.expectedHydrated);
    assert.equal(measured.hydratedSort, "drop");
    assert.match(measured.hydratedUrl, /[?&]sort=drop/);
    assert.match(measured.hydratedUrl, /[?&]range=max/);
    assert.equal(measured.missingLast, true);
    assert.equal(measured.helpsUntouched, true);
    assert.equal(measured.benchPinned, true);
    assert.equal(measured.benchPinnedAfterMax, true);
    assert.match(measured.benchName, /Official inflation \(CPI\)/);
    assert.match(measured.benchPace, /%\/yr · Fed target 2%/);
  });

  it("rebases badges and the chart from 1Y and ChatGPT pills, toggles yearly bars, and scrubs the readout", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const board = boardDataFile(byId);
    const beef = byId.get("beef");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(beef && cpi);
    const payload = JSON.parse(board.json) as { latest: string };
    const y1 = changeFromBoardRange(beef, "1y", payload.latest);
    const chatgpt = changeFromRange(beef, rangeFromDate("chatgpt", payload.latest));
    const since2020 = changeFromRange(beef, rangeFromDate("2020", payload.latest));
    assert.ok(y1 && chatgpt && since2020);
    assert.notEqual(formatMagnitude(y1.percent), formatMagnitude(since2020.percent));
    const measured = await measureInteractive(chrome, {
      html: home.html,
      css: stylesheet,
      board: boardScript,
      chart: chartScript,
      jsonPath: board.url,
      json: board.json,
    }, 390, {
      y1: formatMagnitude(y1.percent),
      chatgpt: formatMagnitude(chatgpt.percent),
    });
    assert.equal(measured.scrollWidth <= 390, true, `page scrollWidth ${measured.scrollWidth}`);
    assert.equal(measured.errors.length, 0, measured.errors.join("\n"));
    assert.match(measured.urlAfter1y, /[?&]range=1y/);
    assert.match(measured.badgeAfter1y, new RegExp(formatMagnitude(y1.percent).replace(".", "\\.")));
    assert.equal(measured.chartHas2020After1y, false);
    assert.match(measured.urlAfterChatgpt, /[?&]range=chatgpt/);
    assert.match(measured.badgeAfterChatgpt, new RegExp(formatMagnitude(chatgpt.percent).replace(".", "\\.")));
    assert.match(measured.urlAfter2000, /[?&]range=2000/);
    assert.equal(measured.badgeAfter2000 === measured.badgeAfterChatgpt, false);
    assert.ok(measured.centuryEvents.some((text: string) => text.includes("Crash")));
    assert.ok(measured.centuryEvents.some((text: string) => /ChatGPT|GPT/.test(text)));
    assert.equal(measured.centuryEvents.some((text: string) => text.includes("Ukraine")), false);
    assert.ok(measured.chatgptLabels.length >= 1, "Since ChatGPT should keep at least one year tick");
    assert.equal(measured.chatgptLabels.join("").includes("202223"), false, `colliding year ticks ${measured.chatgptLabels.join(",")}`);
    assert.equal(measured.chatgptLabelOverlap, false, `Since ChatGPT x-labels overlap: ${JSON.stringify(measured.chatgptBoxes)}`);
    for (let index = 1; index < measured.chatgptXs.length; index += 1) {
      const gap = measured.chatgptXs[index] - measured.chatgptXs[index - 1];
      assert.ok(gap >= 44, `Since ChatGPT SVG tick gap ${gap.toFixed(1)} between ${measured.chatgptLabels[index - 1]} and ${measured.chatgptLabels[index]}`);
    }
    assert.equal(measured.y1LabelOverlap, false, `1Y x-labels overlap: ${JSON.stringify(measured.y1Boxes)}`);
    assert.match(measured.urlAfterYearly, /view=yearly/);
    assert.equal(measured.yearlyHasUp, true);
    assert.equal(measured.yearlyHasCpi, true);
    assert.match(measured.yearlyText, /\d{4}\*/);
    assert.match(measured.yearlyReadout, /\+|−|-/);
    assert.equal(measured.yearlyHasCpi, true);
    assert.match(measured.yearlyReadout, /\(partial\)|from a year earlier/);
    assert.equal(/NaN|undefined/.test(measured.yearlyReadout), false);
    assert.match(measured.scrubText, /Ground beef|\$|%/);
    assert.equal(/NaN|undefined/.test(measured.scrubText), false);
    assert.match(measured.restText, /Nov 2026|\$6\.76/);
    assert.match(measured.annualAfter1y, /%\/yr|n\/a/);
    assert.equal(measured.annualAfter1y.includes("pts vs CPI"), false);
    assert.match(measured.benchAfter1y, /Official inflation \(CPI\)/);
    assert.match(measured.benchAfter1y, /Fed target 2%/);
    assert.match(measured.benchAfter1y, /BLS CPI-U/);
    assert.equal(spanYears(y1.startDate, y1.endDate), 1);
    const cpi1y = changeFromBoardRange(cpi, "1y", payload.latest);
    assert.ok(cpi1y);
    assert.equal(spanYears(cpi1y.startDate, cpi1y.endDate), 1);
    assert.equal(measured.benchLeft1y, measured.benchRight1y, `CPI bench ${measured.benchPace1y} vs ${measured.benchValue1y}`);
    assert.ok(measured.rowParity1y.length >= 4, "need Past year rows");
    for (const row of measured.rowParity1y) {
      assert.equal(row.left, row.right, `${row.id} left ${row.leftText} vs right ${row.rightText}`);
    }
  });

  it("keeps expanded New-home price Max CPI percents equal, event labels apart, and the scrub line in the plot", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const board = boardDataFile(byId);
    for (const width of [390, 768, 1440]) {
      const measured = await measureHomeChart(chrome, {
        html: home.html,
        css: stylesheet,
        board: boardScript,
        chart: chartScript,
        jsonPath: board.url,
        json: board.json,
      }, width);
      assert.equal(measured.errors.length, 0, `${width}px ${measured.errors.join("\n")}`);
      assert.match(measured.subtitleCpi, /\d+\.\d%/);
      assert.equal(measured.subtitleCpi, measured.readoutCpi, `${width}px subtitle ${measured.subtitleCpi} vs readout ${measured.readoutCpi}`);
      assert.equal(measured.eventOverlap, false, `${width}px event overlap ${JSON.stringify(measured.eventBoxes)}`);
      assert.ok(measured.eventTexts.length >= 1, `${width}px missing event labels`);
      assert.equal(measured.eventTexts.join("").includes("COChatGPT"), false);
      assert.ok(measured.eventTexts.some((text) => text.includes("Oil")), `${width}px Max missing Oil '73: ${measured.eventTexts.join(",")}`);
      assert.ok(measured.eventTexts.some((text) => text.includes("Crash")), `${width}px Max missing Crash '08: ${measured.eventTexts.join(",")}`);
      assert.ok(measured.eventTexts.some((text) => text.includes("COVID")), `${width}px Max missing COVID '20: ${measured.eventTexts.join(",")}`);
      assert.equal(measured.eventTexts.some((text) => /ChatGPT|GPT/.test(text)), false, `${width}px Max still has ChatGPT: ${measured.eventTexts.join(",")}`);
      assert.equal(measured.eventClip, false, `${width}px event clip ${JSON.stringify(measured.eventBoxes)}`);
      assert.equal(measured.maxStart, "since 1963", `${width}px Max start ${measured.maxStart}`);
      assert.equal(measured.crosshairHitsLegend, false, `${width}px crosshair overlaps legend`);
      assert.equal(measured.crosshairInsidePlot, true, `${width}px crosshair ${JSON.stringify(measured.crosshair)}`);
      assert.equal(measured.clickOutline, "none", `${width}px click outline ${measured.clickOutline}`);
      assert.ok(measured.legendContrast >= 7, `${width}px legend contrast ${measured.legendContrast}`);
      assert.ok(measured.darkLegendContrast >= 7, `${width}px dark legend contrast ${measured.darkLegendContrast}`);
    }
  });

  it("staggers short-window markers and updates the Max start-year when the selected series changes", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const board = boardDataFile(byId);
    const files = {
      html: home.html,
      css: stylesheet,
      board: boardScript,
      chart: chartScript,
      jsonPath: board.url,
      json: board.json,
    };
    for (const width of [390, 1440]) {
      const since2020 = await measureHomeChart(chrome, files, width, { id: "beef", range: "2020" });
      assert.equal(since2020.errors.length, 0, `${width}px ${since2020.errors.join("\n")}`);
      assert.match(since2020.subtitleCpi, /\d+\.\d%/);
      assert.equal(since2020.subtitleCpi, since2020.readoutCpi, `${width}px subtitle ${since2020.subtitleCpi} vs readout ${since2020.readoutCpi}`);
      const labels = since2020.eventTexts.join(" | ");
      assert.match(labels, /COVID/);
      assert.match(labels, /Ukraine/);
      assert.match(labels, /ChatGPT|GPT/);
      assert.match(labels, /Tariffs/);
      assert.equal(since2020.eventOverlap, false, `${width}px 2020 overlap ${JSON.stringify(since2020.eventBoxes)}`);
      assert.equal(since2020.eventClip, false, `${width}px 2020 clip ${JSON.stringify(since2020.eventBoxes)}`);
      const ukraine = since2020.eventBoxes.find((box) => box.text.includes("Ukraine"));
      const chatgpt = since2020.eventBoxes.find((box) => /ChatGPT|GPT/.test(box.text));
      assert.ok(ukraine, `${width}px missing Ukraine`);
      assert.ok(chatgpt, `${width}px missing ChatGPT`);
      assert.notEqual(ukraine?.top, chatgpt?.top, `${width}px Ukraine and ChatGPT share a vertical tier`);
      assert.equal(since2020.crosshairHitsLegend, false, `${width}px crosshair overlaps legend`);
      assert.equal(since2020.crosshairInsidePlot, true, `${width}px crosshair ${JSON.stringify(since2020.crosshair)}`);
      assert.ok(since2020.legendContrast >= 7, `${width}px legend contrast ${since2020.legendContrast}`);
      const switched = await measureHomeChart(chrome, files, width, {
        id: "new-home-price",
        range: "max",
        switchTo: "beef",
      });
      assert.equal(switched.maxStart, "since 1963", `${width}px home Max start ${switched.maxStart}`);
      assert.equal(switched.switchedMaxStart, "since 1984", `${width}px beef Max start ${switched.switchedMaxStart}`);
    }
  });
});

async function measureInteractive(
  chromePath: string,
  files: { html: string; css: string; board: string; chart: string; jsonPath: string; json: string },
  width: number,
  expected: { y1: string; chatgpt: string },
): Promise<{
  scrollWidth: number;
  errors: string[];
  urlAfter1y: string;
  badgeAfter1y: string;
  chartHas2020After1y: boolean;
  urlAfterChatgpt: string;
  badgeAfterChatgpt: string;
  urlAfter2000: string;
  badgeAfter2000: string;
  centuryEvents: string[];
  chatgptLabels: string[];
  chatgptBoxes: { text: string; left: number; right: number; x: number }[];
  chatgptCenters: number[];
  chatgptXs: number[];
  chatgptLabelOverlap: boolean;
  y1Boxes: { text: string; left: number; right: number }[];
  y1LabelOverlap: boolean;
  urlAfterYearly: string;
  yearlyHasUp: boolean;
  yearlyHasDown: boolean;
  yearlyHasCpi: boolean;
  yearlyText: string;
  yearlyReadout: string;
  scrubText: string;
  restText: string;
  annualAfter1y: string;
  benchAfter1y: string;
  benchPace1y: string;
  benchValue1y: string;
  benchLeft1y: number | null;
  benchRight1y: number | null;
  rowParity1y: { id: string; leftText: string; rightText: string; left: number | null; right: number | null }[];
}> {
  const httpPort = await freePort();
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", `http://127.0.0.1:${httpPort}`);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(files.html);
      return;
    }
    if (url.pathname === "/styles.css") {
      response.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      response.end(files.css);
      return;
    }
    if (url.pathname === "/board.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.board);
      return;
    }
    if (url.pathname === "/chart.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.chart);
      return;
    }
    if (url.pathname === "/basket.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(basketScript);
      return;
    }
    if (url.pathname === "/where-ai.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(whereAiScript);
      return;
    }
    if (url.pathname === "/fan-charts.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end("window.FAN_CHARTS = {};\n");
      return;
    }
    if (url.pathname === "/fan.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(fanScript);
      return;
    }
    if (url.pathname === "/theme.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(themeScript);
      return;
    }
    if (url.pathname === files.jsonPath) {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(files.json);
      return;
    }
    response.writeHead(404);
    response.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(httpPort, "127.0.0.1", resolve));
  const debugPort = await freePort();
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-board-int-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userData}`,
    `--window-size=${width},900`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  chrome.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  chrome.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    const page = await waitForPage(debugPort, () => {
      if (chrome.exitCode !== null) {
        throw new Error(`chrome exited early (code ${chrome.exitCode}): ${stderr.trim() || stdout.trim() || "no output"}`);
      }
    });
    const cdp = await openCdp(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/` });
    await wait(400);
    const result = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const errors = [];
        window.addEventListener("error", (event) => errors.push(String((event.error && event.error.stack) || event.message || event.error)));
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const beef = document.querySelector('[data-id="beef"]');
        for (let step = 0; step < 25 && !(beef && beef._boardPoints && beef._boardPoints.length); step += 1) await pause(100);
        const setRange = (id) => {
          const select = document.querySelector("#board-range");
          if (!select) return;
          select.value = id;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        };
        const viewPill = (view) => [...document.querySelectorAll(".view-pill")].find((item) => item.getAttribute("data-view") === view);
        function badge() {
          return (beef?.querySelector(".change-pill") || beef?.querySelector(".ticker-value"))?.textContent.replace(/\\s+/g, " ").trim() || "";
        }
        function labels() {
          const figure = [...beef.querySelectorAll("figure.board-chart")].find((item) => item.offsetParent !== null) || beef.querySelector("figure.board-chart");
          return [...(figure?.querySelectorAll(".x-label") || [])].map((item) => item.textContent).join(" ");
        }
        function xLabelBoxes() {
          const figure = [...beef.querySelectorAll("figure.board-chart")].find((item) => item.offsetParent !== null) || beef.querySelector("figure.board-chart");
          return [...(figure?.querySelectorAll("text.x-label") || [])].map((item) => {
            const box = item.getBoundingClientRect();
            return { text: item.textContent || "", left: box.left, right: box.right, x: Number(item.getAttribute("x")) };
          });
        }
        function boxesOverlap(boxes) {
          return boxes.some((box, index) => index > 0 && box.left < boxes[index - 1].right - 0.5);
        }
        setRange("1y");
        await pause(50);
        const urlAfter1y = location.href;
        const badgeAfter1y = badge();
        const annualAfter1y = beef.querySelector(".annual-rate")?.textContent.replace(/\\s+/g, " ").trim() || "";
        const benchAfter1y = document.querySelector(".board-bench")?.textContent.replace(/\\s+/g, " ").trim() || "";
        const parseTenth = (text) => {
          const match = String(text).replace(/−/g, "-").match(/([+-]?\\d+\\.\\d)/);
          return match ? Number(match[1]) : null;
        };
        const bench = document.querySelector(".board-bench");
        const benchPace1y = bench?.querySelector(".board-bench-pace")?.textContent.replace(/\\s+/g, " ").trim() || "";
        const benchValue1y = bench?.querySelector(".ticker-value")?.textContent.replace(/\\s+/g, " ").trim() || "";
        const rowParity1y = ["beef", "college", "childcare", "mortgage-payment-median-home", "new-home-price"].map((id) => {
          const node = document.querySelector('[data-id="' + id + '"]');
          const leftText = node?.querySelector(".annual-rate")?.textContent.replace(/\\s+/g, " ").trim() || "";
          const rightText = (node?.querySelector(".change-pill") || node?.querySelector(".ticker-value"))?.textContent.replace(/\\s+/g, " ").trim() || "";
          return { id, leftText, rightText, left: parseTenth(leftText), right: parseTenth(rightText) };
        });
        const chartHas2020After1y = /\\b2020\\b/.test(labels());
        const y1Boxes = xLabelBoxes();
        setRange("chatgpt");
        await pause(50);
        const urlAfterChatgpt = location.href;
        const badgeAfterChatgpt = badge();
        const chatgptBoxes = xLabelBoxes();
        setRange("2000");
        await pause(50);
        const urlAfter2000 = location.href;
        const badgeAfter2000 = badge();
        const centuryEvents = [...((([...beef.querySelectorAll("figure.board-chart")].find((item) => item.offsetParent !== null) || beef.querySelector("figure.board-chart"))?.querySelectorAll(".event-label")) || [])].map((item) => item.textContent.trim());
        viewPill("yearly")?.click();
        await pause(50);
        const urlAfterYearly = location.href;
        const yearlySvg = ([...beef.querySelectorAll("figure.board-chart")].find((item) => item.offsetParent !== null) || beef.querySelector("figure.board-chart"))?.innerHTML || "";
        const yearlyReadout = beef.querySelector(".board-readout")?.textContent || "";
        viewPill("total")?.click();
        await pause(50);
        const plot = beef.querySelector(".board-plot");
        const svg = plot?.querySelector("svg");
        const box = svg?.getBoundingClientRect();
        if (plot && box) {
          plot.dispatchEvent(new PointerEvent("pointermove", { clientX: box.left + box.width * 0.4, clientY: box.top + 40, bubbles: true, pointerType: "mouse" }));
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const scrubText = beef.querySelector(".board-readout")?.textContent || "";
        plot?.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true, pointerType: "mouse" }));
        const restText = beef.querySelector(".board-readout")?.textContent || "";
        return {
          scrollWidth: document.documentElement.scrollWidth,
          errors,
          urlAfter1y,
          badgeAfter1y,
          chartHas2020After1y,
          urlAfterChatgpt,
          badgeAfterChatgpt,
          urlAfter2000,
          badgeAfter2000,
          centuryEvents,
          chatgptLabels: chatgptBoxes.map((box) => box.text),
          chatgptBoxes,
          chatgptCenters: chatgptBoxes.map((box) => (box.left + box.right) / 2),
          chatgptXs: chatgptBoxes.map((box) => box.x),
          chatgptLabelOverlap: boxesOverlap(chatgptBoxes),
          y1Boxes,
          y1LabelOverlap: boxesOverlap(y1Boxes),
          urlAfterYearly,
          yearlyHasUp: yearlySvg.includes("yoy-bar item up") || yearlySvg.includes("yoy-bar up") || yearlySvg.includes('fill="#C2410C"') || yearlySvg.includes('fill="#c2410c"') || yearlySvg.includes("var(--scarcity)"),
          yearlyHasDown: yearlySvg.includes("yoy-bar down") || yearlySvg.includes("yoy-hatch") || yearlySvg.includes("#0F766E") || yearlySvg.includes("#0f766e") || yearlySvg.includes("var(--abundance)"),
          yearlyHasCpi: yearlySvg.includes("yoy-bar cpi") || yearlySvg.includes("yoy-cpi"),
          yearlyText: yearlySvg,
          yearlyReadout,
          scrubText,
          restText,
          annualAfter1y,
          benchAfter1y,
          benchPace1y,
          benchValue1y,
          benchLeft1y: parseTenth(benchPace1y),
          benchRight1y: parseTenth(benchValue1y),
          rowParity1y,
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    cdp.close();
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    void expected;
    return result.result.value;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const logs = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
    throw new Error(`${reason}${logs ? ` Chrome output:\n${logs}` : ""}`);
  } finally {
    if (chrome.exitCode === null) chrome.kill("SIGTERM");
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function measureSort(
  chromePath: string,
  files: { html: string; css: string; board: string; chart: string; jsonPath: string; json: string },
  width: number,
): Promise<{
  scrollWidth: number;
  errors: string[];
  defaultIds: string[];
  expectedIncrease: string[];
  dropIds: string[];
  expectedDrop: string[];
  moveIds: string[];
  expectedMove: string[];
  azIds: string[];
  expectedAz: string[];
  urlAfterDrop: string;
  urlAfterIncrease: string;
  maxIds: string[];
  expectedMax: string[];
  maxFirstName: string;
  maxGroceriesBadge: string;
  hydratedIds: string[];
  expectedHydrated: string[];
  hydratedSort: string;
  hydratedUrl: string;
  missingLast: boolean;
  helpsUntouched: boolean;
  benchPinned: boolean;
  benchPinnedAfterMax: boolean;
  benchName: string;
  benchPace: string;
}> {
  const httpPort = await freePort();
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", `http://127.0.0.1:${httpPort}`);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(files.html);
      return;
    }
    if (url.pathname === "/styles.css") {
      response.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      response.end(files.css);
      return;
    }
    if (url.pathname === "/board.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.board);
      return;
    }
    if (url.pathname === "/chart.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.chart);
      return;
    }
    if (url.pathname === "/basket.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(basketScript);
      return;
    }
    if (url.pathname === "/where-ai.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(whereAiScript);
      return;
    }
    if (url.pathname === "/fan-charts.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end("window.FAN_CHARTS = {};\n");
      return;
    }
    if (url.pathname === "/fan.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(fanScript);
      return;
    }
    if (url.pathname === "/theme.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(themeScript);
      return;
    }
    if (url.pathname === files.jsonPath) {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(files.json);
      return;
    }
    response.writeHead(404);
    response.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(httpPort, "127.0.0.1", resolve));
  const debugPort = await freePort();
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-board-sort-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userData}`,
    `--window-size=${width},900`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  chrome.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  chrome.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    const page = await waitForPage(debugPort, () => {
      if (chrome.exitCode !== null) {
        throw new Error(`chrome exited early (code ${chrome.exitCode}): ${stderr.trim() || stdout.trim() || "no output"}`);
      }
    });
    const cdp = await openCdp(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/` });
    await wait(400);
    const result = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const errors = [];
        window.addEventListener("error", (event) => errors.push(String((event.error && event.error.stack) || event.message || event.error)));
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const beef = document.querySelector('[data-id="beef"]');
        for (let step = 0; step < 25 && !(beef && beef._boardPoints && beef._boardPoints.length); step += 1) await pause(100);
        function ids() {
          return [...document.querySelectorAll(".ticker")].map((row) => row.getAttribute("data-id") || "");
        }
        function keys() {
          return [...document.querySelectorAll(".ticker")].map((row) => {
            const percentRaw = row.getAttribute("data-change");
            const annualRaw = row.getAttribute("data-annual");
            const percent = percentRaw == null || percentRaw === "" ? null : Number(percentRaw);
            const annual = annualRaw == null || annualRaw === "" ? null : Number(annualRaw);
            return {
              name: row.getAttribute("data-label") || "",
              percent: Number.isFinite(percent) ? percent : null,
              annual: Number.isFinite(annual) ? annual : null,
              id: row.getAttribute("data-id") || "",
            };
          });
        }
        function sortKey(item) {
          return item.annual != null ? item.annual : item.percent;
        }
        function expected(mode) {
          const rows = keys();
          return [...rows].sort((left, right) => {
            if (mode === "az") {
              const names = left.name.localeCompare(right.name, "en");
              if (names !== 0) return names;
            }
            const leftPercent = sortKey(left);
            const rightPercent = sortKey(right);
            const leftOk = leftPercent !== null;
            const rightOk = rightPercent !== null;
            if (leftOk !== rightOk) return leftOk ? -1 : 1;
            if (leftOk && rightOk && mode !== "az") {
              const delta = mode === "increase"
                ? rightPercent - leftPercent
                : mode === "drop"
                  ? leftPercent - rightPercent
                  : Math.abs(rightPercent) - Math.abs(leftPercent);
              if (delta !== 0) return delta;
            }
            return left.name.localeCompare(right.name, "en");
          }).map((row) => row.id);
        }
        const select = document.querySelector("#board-sort");
        const setSort = async (value) => {
          if (!select) return;
          select.value = value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          await pause(40);
        };
        const defaultIds = ids();
        const expectedIncrease = expected("increase");
        const benchPinned = document.querySelector(".tickers")?.firstElementChild?.classList.contains("board-bench") === true;
        await setSort("drop");
        const dropIds = ids();
        const expectedDrop = expected("drop");
        const urlAfterDrop = location.href;
        await setSort("move");
        const moveIds = ids();
        const expectedMove = expected("move");
        await setSort("az");
        const azIds = ids();
        const expectedAz = expected("az");
        await setSort("increase");
        const urlAfterIncrease = location.href;
        const setRange = (id) => {
          const select = document.querySelector("#board-range");
          if (!select) return;
          select.value = id;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        };
        setRange("max");
        await pause(80);
        const maxIds = ids();
        const expectedMax = expected("increase");
        const maxFirstName = document.querySelector(".ticker .ticker-name")?.textContent.trim() || "";
        const groceries = document.querySelector('[data-id="groceries"]');
        const maxGroceriesBadge = (groceries?.querySelector(".change-pill") || groceries?.querySelector(".ticker-value"))?.textContent.replace(/\\s+/g, " ").trim() || "";
        const college = document.querySelector('[data-id="college"]');
        const savedChange = college?.getAttribute("data-change");
        const savedAnnual = college?.getAttribute("data-annual");
        college?.removeAttribute("data-change");
        college?.removeAttribute("data-annual");
        await setSort("increase");
        const afterMissing = ids();
        const missingLast = afterMissing.at(-1) === "college" && afterMissing[0] !== "college";
        if (college && savedChange != null) college.setAttribute("data-change", savedChange);
        if (college && savedAnnual != null) college.setAttribute("data-annual", savedAnnual);
        await setSort("increase");
        const boardEl = document.querySelector(".price-board");
        const helpsEl = document.querySelector("#where-ai-helps");
        const helpsUntouched = Boolean(boardEl && helpsEl && (boardEl.compareDocumentPosition(helpsEl) & Node.DOCUMENT_POSITION_FOLLOWING));
        const benchName = document.querySelector(".board-bench .ticker-name")?.textContent.trim() || "";
        const benchPace = document.querySelector(".board-bench-pace")?.textContent.replace(/\\s+/g, " ").trim() || "";
        return {
          scrollWidth: document.documentElement.scrollWidth,
          errors,
          defaultIds,
          expectedIncrease,
          dropIds,
          expectedDrop,
          moveIds,
          expectedMove,
          azIds,
          expectedAz,
          urlAfterDrop,
          urlAfterIncrease,
          maxIds,
          expectedMax,
          maxFirstName,
          maxGroceriesBadge,
          hydratedIds: [],
          expectedHydrated: [],
          hydratedSort: "",
          hydratedUrl: "",
          missingLast,
          helpsUntouched,
          benchPinned,
          benchPinnedAfterMax: document.querySelector(".tickers")?.firstElementChild?.classList.contains("board-bench") === true,
          benchName,
          benchPace,
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    const first = result.result.value;
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/?sort=drop&range=max` });
    await wait(400);
    const hydrated = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const beef = document.querySelector('[data-id="beef"]');
        for (let step = 0; step < 25 && !(beef && beef._boardPoints && beef._boardPoints.length); step += 1) await pause(100);
        function ids() {
          return [...document.querySelectorAll(".ticker")].map((row) => row.getAttribute("data-id") || "");
        }
        function expected(mode) {
          const rows = [...document.querySelectorAll(".ticker")].map((row) => {
            const percentRaw = row.getAttribute("data-change");
            const annualRaw = row.getAttribute("data-annual");
            const percent = percentRaw == null || percentRaw === "" ? null : Number(percentRaw);
            const annual = annualRaw == null || annualRaw === "" ? null : Number(annualRaw);
            return {
              name: row.getAttribute("data-label") || "",
              percent: Number.isFinite(percent) ? percent : null,
              annual: Number.isFinite(annual) ? annual : null,
              id: row.getAttribute("data-id") || "",
            };
          });
          return [...rows].sort((left, right) => {
            const leftPercent = left.annual != null ? left.annual : left.percent;
            const rightPercent = right.annual != null ? right.annual : right.percent;
            const leftOk = leftPercent !== null;
            const rightOk = rightPercent !== null;
            if (leftOk !== rightOk) return leftOk ? -1 : 1;
            if (leftOk && rightOk) {
              const delta = leftPercent - rightPercent;
              if (delta !== 0) return delta;
            }
            return left.name.localeCompare(right.name, "en");
          }).map((row) => row.id);
        }
        return {
          hydratedIds: ids(),
          expectedHydrated: expected("drop"),
          hydratedSort: document.querySelector("#board-sort")?.value || "",
          hydratedUrl: location.href,
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    cdp.close();
    if (hydrated.exceptionDetails) throw new Error(JSON.stringify(hydrated.exceptionDetails));
    return { ...first, ...hydrated.result.value };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const logs = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
    throw new Error(`${reason}${logs ? ` Chrome output:\n${logs}` : ""}`);
  } finally {
    if (chrome.exitCode === null) chrome.kill("SIGTERM");
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}


async function measureHomeChart(
  chromePath: string,
  files: { html: string; css: string; board: string; chart: string; jsonPath: string; json: string },
  width: number,
  options: { id?: string; range?: string; switchTo?: string } = {},
): Promise<{
  errors: string[];
  subtitleCpi: string;
  readoutCpi: string;
  eventTexts: string[];
  eventBoxes: { text: string; left: number; right: number; top: number; bottom: number }[];
  eventOverlap: boolean;
  eventClip: boolean;
  maxStart: string;
  switchedMaxStart: string;
  crosshairHitsLegend: boolean;
  crosshairInsidePlot: boolean;
  crosshair: { top: number; bottom: number };
  clickOutline: string;
  legendContrast: number;
  darkLegendContrast: number;
}> {
  const seriesId = options.id ?? "new-home-price";
  const rangeId = options.range ?? "max";
  const switchId = options.switchTo ?? "";
  const httpPort = await freePort();
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", `http://127.0.0.1:${httpPort}`);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(files.html);
      return;
    }
    if (url.pathname === "/styles.css") {
      response.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      response.end(files.css);
      return;
    }
    if (url.pathname === "/board.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.board);
      return;
    }
    if (url.pathname === "/chart.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.chart);
      return;
    }
    if (url.pathname === "/basket.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(basketScript);
      return;
    }
    if (url.pathname === "/where-ai.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(whereAiScript);
      return;
    }
    if (url.pathname === "/fan-charts.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end("window.FAN_CHARTS = {};\n");
      return;
    }
    if (url.pathname === "/fan.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(fanScript);
      return;
    }
    if (url.pathname === "/theme.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(themeScript);
      return;
    }
    if (url.pathname === files.jsonPath) {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(files.json);
      return;
    }
    response.writeHead(404);
    response.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(httpPort, "127.0.0.1", resolve));
  const debugPort = await freePort();
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-board-home-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userData}`,
    `--window-size=${width},1100`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  chrome.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  chrome.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    const page = await waitForPage(debugPort, () => {
      if (chrome.exitCode !== null) {
        throw new Error(`chrome exited early (code ${chrome.exitCode}): ${stderr.trim() || stdout.trim() || "no output"}`);
      }
    });
    const cdp = await openCdp(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 1100,
      deviceScaleFactor: 1,
      mobile: width < 800,
    });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/?range=${rangeId}` });
    await wait(400);
    const result = await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        const errors = [];
        window.addEventListener("error", (event) => errors.push(String((event.error && event.error.stack) || event.message || event.error)));
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        function luminance(color) {
          const match = color.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
          if (!match) return 1;
          const channel = (part) => {
            const s = Number(part) / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * channel(match[1]) + 0.7152 * channel(match[2]) + 0.0722 * channel(match[3]);
        }
        function contrast(a, b) {
          const hi = Math.max(luminance(a), luminance(b));
          const lo = Math.min(luminance(a), luminance(b));
          return (hi + 0.05) / (lo + 0.05);
        }
        const seriesId = ${JSON.stringify(seriesId)};
        const rangeId = ${JSON.stringify(rangeId)};
        const switchId = ${JSON.stringify(switchId)};
        const row = document.querySelector('[data-id="' + seriesId + '"].ticker') || document.querySelector('[data-id="' + seriesId + '"]');
        const toggle = row?.querySelector(".ticker-toggle");
        document.querySelector(".board-more")?.click();
        if (toggle) toggle.click();
        const rangeSelect = document.querySelector("#board-range");
        if (rangeSelect) {
          rangeSelect.value = rangeId;
          rangeSelect.dispatchEvent(new Event("change", { bubbles: true }));
        }
        const studio = document.querySelector(".board-studio");
        for (let step = 0; step < 30 && !(row && row._boardPoints && row._boardPoints.length); step += 1) await pause(100);
        let host = studio && studio.offsetParent !== null ? studio : row;
        const compare = host?.querySelector(".drawer-compare")?.textContent || "";
        const readout = host?.querySelector(".board-readout")?.textContent || "";
        const subtitleCpi = (compare.match(/([+\\u2212-]\\d+\\.\\d%) for official CPI/) || [])[1] || "";
        const readoutCpi = (readout.match(/CPI ([+\\u2212-]\\d+\\.\\d%)/) || [])[1] || "";
        const figure = [...(host?.querySelectorAll("figure.board-chart") || [])].find((item) => item.offsetParent !== null) || host?.querySelector("figure.board-chart");
        const eventBoxes = [...(figure?.querySelectorAll("text.event-label") || [])].map((item) => {
          const box = item.getBoundingClientRect();
          return { text: item.textContent || "", left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        });
        const eventOverlap = eventBoxes.some((box, index) => eventBoxes.some((other, otherIndex) => (
          otherIndex > index
          && box.left < other.right - 0.5
          && other.left < box.right - 0.5
          && box.top < other.bottom - 0.5
          && other.top < box.bottom - 0.5
        )));
        const plot = host?.querySelector(".board-plot");
        const legend = host?.querySelector(".board-legend");
        const svg = figure?.querySelector("svg");
        const card = document.querySelector(".board-card");
        const legendEl = host?.querySelector(".board-legend .chart-legend") || legend;
        const legendContrast = legendEl && card
          ? contrast(getComputedStyle(legendEl).color, getComputedStyle(card).backgroundColor)
          : 0;
        if (plot && svg) {
          const box = svg.getBoundingClientRect();
          plot.dispatchEvent(new PointerEvent("pointermove", {
            clientX: box.left + box.width * 0.62,
            clientY: box.top + box.height * 0.45,
            bubbles: true,
            pointerType: "mouse",
          }));
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const cross = host?.querySelector(".board-crosshair");
        const crossBox = cross?.getBoundingClientRect();
        const svgBox = svg?.getBoundingClientRect();
        const legendBox = legend?.getBoundingClientRect();
        const plotTop = Number(svg?.getAttribute("data-plot-top"));
        const plotBottom = Number(svg?.getAttribute("data-plot-bottom"));
        const view = svg?.viewBox?.baseVal;
        const scaleY = svgBox && view && view.height ? svgBox.height / view.height : 1;
        const expectedTop = svgBox && Number.isFinite(plotTop) ? svgBox.top + plotTop * scaleY : svgBox?.top;
        const expectedBottom = svgBox && Number.isFinite(plotBottom) ? svgBox.top + plotBottom * scaleY : svgBox?.bottom;
        const crosshairHitsLegend = !!(crossBox && legendBox && crossBox.top < legendBox.bottom - 1 && crossBox.bottom > legendBox.top + 1);
        const crosshairInsidePlot = !!(crossBox && expectedTop != null && expectedBottom != null
          && crossBox.top >= expectedTop - 2
          && crossBox.bottom <= expectedBottom + 2);
        figure?.click();
        const clickOutline = figure ? getComputedStyle(figure).outlineStyle : "";
        const eventClip = !!(svgBox && eventBoxes.some((box) => box.left < svgBox.left - 1 || box.right > svgBox.right + 1 || box.top < svgBox.top - 1));
        const maxStart = (row?.querySelector(".ticker-since")?.textContent || "").trim();
        let switchedMaxStart = "";
        if (switchId) {
          const next = document.querySelector('[data-id="' + switchId + '"].ticker') || document.querySelector('[data-id="' + switchId + '"]');
          const nextToggle = next?.querySelector(".ticker-toggle");
          nextToggle?.click();
          for (let step = 0; step < 20; step += 1) await pause(80);
          switchedMaxStart = (next?.querySelector(".ticker-since")?.textContent || "").trim();
        }
        return {
          errors,
          subtitleCpi,
          readoutCpi,
          eventTexts: eventBoxes.map((box) => box.text),
          eventBoxes,
          eventOverlap,
          eventClip,
          maxStart,
          switchedMaxStart,
          crosshairHitsLegend,
          crosshairInsidePlot,
          crosshair: { top: crossBox?.top ?? 0, bottom: crossBox?.bottom ?? 0 },
          clickOutline,
          legendContrast,
          legendColor: legendEl ? getComputedStyle(legendEl).color : "",
          cardBg: card ? getComputedStyle(card).backgroundColor : "",
          expectedTop,
          expectedBottom,
        };
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    const light = result.result.value;
    await cdp.send("Runtime.evaluate", {
      expression: `document.documentElement.setAttribute("data-theme", "dark");`,
    });
    await wait(200);
    const darkResult = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const row = document.querySelector('[data-id="${seriesId}"].ticker') || document.querySelector('[data-id="${seriesId}"]');
        const studio = document.querySelector(".board-studio");
        const host = studio && studio.offsetParent !== null ? studio : row;
        const legendEl = host?.querySelector(".board-legend .chart-legend");
        const card = document.querySelector(".board-card");
        const figure = [...(host?.querySelectorAll("figure.board-chart") || [])].find((item) => item.offsetParent !== null);
        function luminance(color) {
          const match = color.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
          if (!match) return 1;
          const channel = (part) => {
            const s = Number(part) / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * channel(match[1]) + 0.7152 * channel(match[2]) + 0.0722 * channel(match[3]);
        }
        function contrast(a, b) {
          const hi = Math.max(luminance(a), luminance(b));
          const lo = Math.min(luminance(a), luminance(b));
          return (hi + 0.05) / (lo + 0.05);
        }
        const legendContrast = legendEl && card
          ? contrast(getComputedStyle(legendEl).color, getComputedStyle(card).backgroundColor)
          : 0;
        const chartBg = figure ? getComputedStyle(figure).backgroundColor : "";
        const cardBg = card ? getComputedStyle(card).backgroundColor : "";
        return { legendContrast, chartBg, cardBg, legendColor: legendEl ? getComputedStyle(legendEl).color : "" };
      })()`,
      returnByValue: true,
    });
    cdp.close();
    if (darkResult.exceptionDetails) throw new Error(JSON.stringify(darkResult.exceptionDetails));
    return {
      ...light,
      darkLegendContrast: darkResult.result.value.legendContrast,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const logs = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
    throw new Error(`${reason}${logs ? ` Chrome output:\\n${logs}` : ""}`);
  } finally {
    if (chrome.exitCode === null) chrome.kill("SIGTERM");
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function measureBoard(chromePath: string, url: string, width: number): Promise<{
  scrollWidth: number;
  kpis: { name: string; left: number; right: number; overflow: string; hint: string; hintRight: number; hintBottom: number; cardRight: number; cardBottom: number }[];
  pills: { text: string; height: number; right: number }[];
  rangeOptions: string[];
  rangeHeight: number;
  rangeRight: number;
  sortHeight: number;
  sortRight: number;
  filterHeight: number;
  filterRight: number;
  rangeLabelHeight: number;
  rangeLabelRight: number;
  rangeFits: boolean;
  sortFits: boolean;
  sortText: string;
  beefOpen: boolean;
  beefHeadline: string;
  searchHidesBeef: boolean;
  emptySearchShown: boolean;
  emptySearchText: string;
  emptyCleared: boolean;
  hasMore: boolean;
  visibleTickers: number;
  cheaperHidesBeef: boolean;
  rowsAboveFold: number;
  headlineBottom: number;
  heroBottom: number;
  controlsBottom: number;
}> {
  const port = await freePort();
  const height = width <= 390 ? 844 : 900;
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-board-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    `--window-size=${width},${height}`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  chrome.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  chrome.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    const page = await waitForPage(port, () => {
      if (chrome.exitCode !== null) {
        throw new Error(`chrome exited early (code ${chrome.exitCode}): ${stderr.trim() || stdout.trim() || "no output"}`);
      }
    });
    const cdp = await openCdp(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.send("Page.navigate", { url });
    await waitForBoardReady(cdp);
    const result = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const kpis = [...document.querySelectorAll(".economy")].map((card) => {
          const b = card.getBoundingClientRect();
          const hint = card.querySelector(".economy-units");
          const hb = hint?.getBoundingClientRect();
          return {
            name: card.querySelector(".economy-name")?.textContent.trim() || "",
            left: b.left,
            right: b.right,
            overflow: getComputedStyle(card).overflow,
            hint: hint?.textContent.trim() || "",
            hintRight: hb?.right ?? 0,
            hintBottom: hb?.bottom ?? 0,
            cardRight: b.right,
            cardBottom: b.bottom,
          };
        });
        const pills = [...document.querySelectorAll(".board-pill")].filter((pill) => pill.offsetParent !== null).map((pill) => {
          const b = pill.getBoundingClientRect();
          return { text: pill.textContent.trim(), height: b.height, right: b.right };
        });
        const rangeEl = document.querySelector("#board-range");
        const rangeBox = rangeEl?.getBoundingClientRect();
        const rangeOptions = [...(rangeEl?.options || [])].map((option) => option.textContent.trim());
        const beef = document.querySelector('[data-id="beef"]');
        const beefButton = beef?.querySelector(".ticker-toggle");
        const search = document.querySelector("#board-search");
        const filter = document.querySelector("#board-filter");
        const aiPill = [...document.querySelectorAll(".board-pill")].find((pill) => pill.getAttribute("data-filter") === "ai");
        const allPill = [...document.querySelectorAll(".board-pill")].find((pill) => pill.getAttribute("data-filter") === "all");
        const visibleTickers = [...document.querySelectorAll(".ticker")].filter((row) => row.hidden !== true && getComputedStyle(row).display !== "none").length;
        const hasMore = !!document.querySelector(".board-more");
        if (search) {
          search.value = "eggs";
          search.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const hiddenAfterSearch = beef?.hidden === true;
        if (search) {
          search.value = "zzzz-no-match";
          search.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const emptyEl = document.querySelector(".board-empty");
        const emptySearchShown = !!(emptyEl && emptyEl.hidden === false);
        const emptySearchText = emptyEl?.textContent.replace(/\\s+/g, " ").trim() || "";
        emptyEl?.querySelector(".board-empty-clear")?.click();
        const emptyCleared = !!(emptyEl && emptyEl.hidden === true && beef && beef.hidden === false);
        if (search) {
          search.value = "";
          search.dispatchEvent(new Event("input", { bubbles: true }));
        }
        if (filter && filter.offsetParent !== null) {
          filter.value = "ai";
          filter.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          aiPill?.click();
        }
        const hiddenAfterCheaper = beef?.hidden === true;
        if (filter && filter.offsetParent !== null) {
          filter.value = "all";
          filter.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
          allPill?.click();
        }
        const sortBox = document.querySelector("#board-sort")?.getBoundingClientRect();
        const filterBox = document.querySelector("#board-filter")?.getBoundingClientRect();
        const headingRangeBox = document.querySelector(".board-range-label")?.getBoundingClientRect();
        const sortEl = document.querySelector("#board-sort");
        const sortStyle = sortEl ? getComputedStyle(sortEl) : null;
        const rangeStyle = rangeEl ? getComputedStyle(rangeEl) : null;
        const probe = document.createElement("span");
        probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;";
        document.body.appendChild(probe);
        let rangeFits = true;
        let sortFits = true;
        if (rangeEl && rangeStyle) {
          probe.style.font = rangeStyle.font;
          probe.style.fontWeight = rangeStyle.fontWeight;
          probe.textContent = rangeEl.options[rangeEl.selectedIndex]?.text || "Since 2020 · COVID";
          const chevron = 16;
          const need = probe.getBoundingClientRect().width + parseFloat(rangeStyle.paddingLeft) + parseFloat(rangeStyle.paddingRight) + chevron;
          rangeFits = need <= rangeEl.getBoundingClientRect().width + 1;
        }
        if (sortEl && sortStyle) {
          probe.style.font = sortStyle.font;
          probe.style.fontWeight = sortStyle.fontWeight;
          probe.textContent = sortEl.options[sortEl.selectedIndex]?.text || "Biggest increase";
          const chevron = 16;
          const need = probe.getBoundingClientRect().width + parseFloat(sortStyle.paddingLeft) + parseFloat(sortStyle.paddingRight) + chevron;
          sortFits = need <= sortEl.getBoundingClientRect().width + 1;
        }
        probe.remove();
        return {
          scrollWidth: document.documentElement.scrollWidth,
          kpis,
          pills,
          rangeOptions,
          rangeHeight: rangeBox?.height ?? 0,
          rangeRight: rangeBox?.right ?? 0,
          sortHeight: sortBox?.height ?? 0,
          sortRight: sortBox?.right ?? 0,
          filterHeight: filterBox?.height ?? 0,
          filterRight: filterBox?.right ?? 0,
          rangeLabelHeight: headingRangeBox?.height ?? 0,
          rangeLabelRight: headingRangeBox?.right ?? 0,
          rangeFits,
          sortFits,
          sortText: sortEl?.options[sortEl.selectedIndex]?.text || "",
          rowsAboveFold: [...document.querySelectorAll(".ticker")].filter((row) => {
            const box = row.getBoundingClientRect();
            return box.top >= 0 && box.bottom <= 844 && box.height > 0;
          }).length,
          headlineBottom: document.querySelector(".board-headline")?.getBoundingClientRect().bottom ?? 0,
          heroBottom: document.querySelector(".economies")?.getBoundingClientRect().bottom ?? 0,
          controlsBottom: document.querySelector(".board-controls")?.getBoundingClientRect().bottom ?? 0,
          beefOpen: beefButton?.getAttribute("aria-expanded") === "true",
          beefHeadline: beef?.querySelector(".drawer-headline")?.textContent.trim() || "",
          searchHidesBeef: hiddenAfterSearch,
          emptySearchShown,
          emptySearchText,
          emptyCleared,
          hasMore,
          visibleTickers,
          cheaperHidesBeef: hiddenAfterCheaper,
        };
      })()`,
      returnByValue: true,
    });
    cdp.close();
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const logs = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
    throw new Error(`${reason}${logs ? ` Chrome output:\n${logs}` : ""}`);
  } finally {
    if (chrome.exitCode === null) chrome.kill("SIGTERM");
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForBoardReady(cdp: { send: (method: string, params?: object) => Promise<any> }): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const ready = await cdp.send("Runtime.evaluate", {
      expression: `document.readyState === "complete" && !!document.querySelector("#board-search") && document.querySelectorAll(".ticker").length > 0`,
      returnByValue: true,
    });
    if (ready.result?.value === true) {
      await wait(50);
      return;
    }
    await wait(100);
  }
  throw new Error("price board did not finish loading");
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitForPage(port: number, onTick?: () => void): Promise<{ webSocketDebuggerUrl: string }> {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    onTick?.();
    try {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json()) as { type?: string; webSocketDebuggerUrl?: string }[];
      const page = pages.find((item) => item.type === "page" && item.webSocketDebuggerUrl) ?? pages.find((item) => item.webSocketDebuggerUrl);
      if (page?.webSocketDebuggerUrl) return { webSocketDebuggerUrl: page.webSocketDebuggerUrl };
    } catch {
      // chrome is still booting
    }
    await wait(200);
  }
  throw new Error("chrome did not open a page target");
}

async function openCdp(url: string): Promise<{ send: (method: string, params?: object) => Promise<any>; close: () => void }> {
  const ws = new WebSocket(url);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", () => reject(new Error("cdp websocket failed")), { once: true });
  });
  let next = 0;
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter?.reject(new Error(JSON.stringify(message.error)));
      else waiter?.resolve(message.result);
    }
  });
  return {
    send(method, params = {}) {
      const id = ++next;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() {
      ws.close();
    },
  };
}

