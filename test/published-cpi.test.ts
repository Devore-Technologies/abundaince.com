import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { benchmarkWindow, longRunInflation } from "../src/benchmark.ts";
import { LONG_RUN_ID, percentRange, percentSinceChart, seriesToChart, seriesToSvg } from "../src/chart/index.ts";
import type { Series } from "../src/schema/index.ts";
import { monthIndex } from "../src/schema/index.ts";
import { SECTION_PAGES, renderSite } from "../src/templates/index.ts";
import { changeSince, formatMagnitude, heroComparison, HERO_LLM_ID } from "../src/templates/stats.ts";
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

function fillWidth(html: string, kind: string): number {
  const row = html.match(new RegExp(`class="bench-${kind}"[\\s\\S]*?class="bench-fill"[^>]*width="([\\d.]+)"`));
  assert.ok(row, kind);
  return Number(row[1]);
}

function valueOn(series: Series, date: string): number | null | undefined {
  return series.observations.find((observation) => observation.date === date)?.value;
}

describe("published series", () => {
  it("keeps the official CPI gap empty and charts headline against core", async () => {
    const series = await loadSeries();
    const headline = series.find((item) => item.id === "cpi-u-headline");
    const core = series.find((item) => item.id === "cpi-u-core");
    assert.ok(headline && core);
    assert.equal(headline.status, "available");
    assert.equal(core.status, "available");
    assert.equal(valueOn(headline, "2025-09-01"), 324.8);
    assert.equal(valueOn(headline, "2025-10-01"), null);
    assert.equal(valueOn(headline, "2025-11-01"), 324.122);
    assert.equal(valueOn(headline, "2026-10-01"), 337.511);
    assert.equal(valueOn(core, "2025-10-01"), null);
    assert.equal(valueOn(core, "2026-10-01"), 339.921);
    assert.equal(headline.observations[0]?.date, "1913-01-01");
    assert.equal(core.observations[0]?.date, "1957-01-01");
    assert.equal(headline.last_updated, "2026-12-10");
    assert.equal(core.last_updated, "2026-12-10");
    assert.match(headline.units, /1982/);
    assert.equal(headline.estimate, false);
    assert.equal(headline.gap_treatment, "none");
    for (const item of [headline, core]) {
      const span = monthIndex(item.observations.at(-1)!.date) - monthIndex(item.observations[0].date) + 1;
      assert.equal(item.observations.length, span);
      assert.equal(item.observations.filter((observation) => observation.value === null).length, 1);
      assert.equal(item.observations.every((observation) => observation.provenance === "source"), true);
    }

    const slice: Series = {
      ...headline,
      observations: headline.observations.filter((observation) => observation.date >= "2025-09-01" && observation.date <= "2025-11-01"),
    };
    const svg = seriesToSvg(slice, { transform: "level" });
    const moves = [...svg.matchAll(/<path d="([^"]*)"/g)].reduce((count, pathData) => count + (pathData[1].match(/M/g)?.length ?? 0), 0);
    assert.equal(moves, 2);

    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    const stockImages = pages.find((page) => page.path === "series/stock-images/index.html");
    const headlinePage = pages.find((page) => page.path === "series/cpi-u-headline/index.html");
    assert.ok(home && stockImages && headlinePage);
    assert.equal((home.html.match(/Series not available yet/g) ?? []).length, 0);
    assert.match(home.html, /class="chart-sizes"/);
    assert.match(home.html, /class="chart size-360"/);
    assert.match(home.html, /class="chart size-720"/);
    assert.match(home.html, /class="chart-title">Price per 1M tokens</);
    assert.match(home.html, /What \$100 of 2021 stuff costs now/);
    assert.match(home.html, /\$120\.90/);
    assert.match(home.html, /stroke-dasharray="6 4"/);
    assert.match(home.html, />\$60</);
    assert.match(home.html, />\$0\.20</);
    assert.match(home.html, /class="line-label"/);
    assert.match(home.html, /class="chart-legend"/);
    const heroHtml = home.html.slice(home.html.indexOf('id="hero"'), home.html.indexOf('id="cheaper"'));
    assert.match(heroHtml, /Epoch AI estimate/);
    assert.match(heroHtml, /GPT-3 level/);
    assert.match(heroHtml, /<ul class="chart-legend"[^>]*>[\s\S]*stroke-dasharray="6 4"/);
    const beefAt = home.html.indexOf('href="/series/beef/"');
    const beefEnd = home.html.indexOf("<article", beefAt);
    const beefCard = home.html.slice(beefAt, beefEnd > beefAt ? beefEnd : beefAt + 60000);
    assert.match(beefCard, /All prices \(headline CPI\)/);
    assert.match(beefCard, /Fed 2% target/);
    assert.match(beefCard, /3\.2% a year/);
    assert.match(beefCard, /stroke-dasharray="10 3 2 3"/);
    assert.match(beefCard, /stroke="var\(--bench\)"/);
    assert.match(beefCard, /about the U\.S\. long-run average \(1913 to 2025, computed from BLS CPI\)/);
    assert.match(beefCard, /CUUR0000SA0/);
    const longTip = beefCard.match(/Citation for 3\.2% a year[\s\S]*?<\/p>/)?.[0] ?? "";
    assert.match(longTip, /December 1913/);
    assert.match(longTip, /December 2025/);
    assert.equal(/target/i.test(longTip), false);
    assert.match(beefCard, /0% = Jan 2020 price/);
    assert.match(beefCard, /Reference path, not data/);
    assert.match(beefCard, /https:\/\/www\.federalreserve\.gov\/monetarypolicy\/files\/FOMC_LongerRunGoals\.pdf/);
    const housingHome = home.html.slice(home.html.indexOf('id="housing"'), home.html.indexOf('id="cpi"'));
    assert.match(housingHome, /class="chart-legend"/);
    const cpiHome = home.html.slice(home.html.indexOf('id="cpi"'), home.html.indexOf('id="measure"'));
    assert.match(cpiHome, /class="chart-legend"/);
    assert.match(cpiHome, /Headline CPI-U/);
    assert.match(cpiHome, /Core CPI-U/);
    assert.match(cpiHome, /Fed 2% target/);
    assert.match(cpiHome, /<span>3\.2% a year<\/span>/);
    assert.match(cpiHome, /stroke-dasharray="10 3 2 3"/);
    const standard = await readFile(path.join(process.cwd(), "docs/design-standard.md"), "utf8");
    assert.match(standard, /visible legend/);
    assert.match(standard, /even when it also has direct labels/);
    assert.match(standard, /Do not call it a target/);
    const script = await readFile(path.join(process.cwd(), "src/templates/chart.js"), "utf8");
    assert.match(script, /date,series,series_id,value,units,source,updated,note/);
    assert.match(home.html, /<svg/);
    assert.match(home.html, /AI prices fell/);
    const hero = heroComparison(series.find((item) => item.id === HERO_LLM_ID)!, headline);
    assert.ok(hero);
    assert.equal(hero.llmStartDate, "2021-11-20");
    assert.equal(hero.llmEndDate, "2026-11-01");
    assert.equal(hero.llmStart, 60);
    assert.equal(hero.llmEnd, 0.2);
    assert.equal(hero.cpiStartDate, "2021-11-01");
    assert.equal(hero.cpiEndDate, "2026-11-01");
    assert.equal(hero.cpiStart, 277.948);
    assert.equal(hero.cpiEnd, 336.04);
    const run = longRunInflation(headline);
    assert.ok(run);
    assert.equal(run.startYear, 1913);
    assert.equal(run.endYear, 2025);
    assert.equal(run.start, 10);
    assert.equal(run.end, 324.054);
    assert.equal(run.label, "3.2% a year");
    assert.equal(run.usedRate, 0.032);
    assert.match(run.about, /about the U\.S\. long-run average \(1913 to 2025, computed from BLS CPI\)/);
    assert.equal(/target/i.test(`${run.label} ${run.about} ${run.note}`), false);
    const heroSpan = benchmarkWindow(hero.cpiStartDate, hero.cpiEndDate, hero.cpiStart, hero.cpiEnd, run.usedRate);
    assert.equal(heroSpan.years, 5);
    assert.equal(formatMagnitude(heroSpan.actual), "20.9%");
    assert.equal(formatMagnitude(heroSpan.longPercent), "17.1%");
    assert.equal(formatMagnitude(heroSpan.fedPercent), "10.4%");
    const heroAnnual = ((hero.cpiEnd / hero.cpiStart) ** (1 / heroSpan.years) - 1) * 100;
    assert.ok(Math.abs(heroSpan.actualAnnual - heroAnnual) < 1e-9);
    assert.equal(formatMagnitude(heroSpan.actualAnnual), "3.9%");
    assert.notEqual(formatMagnitude(heroSpan.actual / heroSpan.years), formatMagnitude(heroSpan.actualAnnual));
    assert.equal(heroSpan.nowDollars.toFixed(2), "120.90");
    assert.equal(heroSpan.fedDollars.toFixed(2), "110.41");
    const up = heroHtml.slice(heroHtml.indexOf('class="hero-stat up"'), heroHtml.indexOf("cost-panel"));
    assert.match(up, /\+20\.9% <span class="per-year">\(3\.9% a year\)<\/span>/);
    assert.match(up, /Actual<\/span><span class="bench-num">\+20\.9% \(3\.9%\/yr\)<\/span>/);
    assert.match(up, /All consumer prices \(CPI\), Nov 2021 to Nov 2026/);
    assert.equal(fillWidth(up, "actual"), 100);
    assert.ok(Math.abs(fillWidth(up, "long") - (heroSpan.longPercent / heroSpan.actual) * 100) < 0.15);
    assert.ok(Math.abs(fillWidth(up, "fed") - (heroSpan.fedPercent / heroSpan.actual) * 100) < 0.15);
    assert.ok(fillWidth(up, "fed") < fillWidth(up, "long"));
    assert.equal(up.includes('style="width'), false);
    assert.match(up, /At 3\.2%\/yr/);
    assert.match(up, /\+17\.1%/);
    assert.match(up, /At 2%\/yr \(Fed target\)/);
    assert.match(up, /\+10\.4%/);
    assert.match(up, /\$100 of stuff in Nov 2021 costs \$120\.90 now\. At the Fed&#39;s 2% target it would be \$110\.41\./);
    assert.match(up, /3\.2% a year is about the U\.S\. long-run average \(1913 to 2025, computed from BLS CPI\)\./);
    const upCaption = up.match(/<p class="caption">([^<]*)<\/p>/)?.[1] ?? "";
    assert.equal(upCaption.includes("277.948"), false);
    assert.equal(upCaption.includes("336.04"), false);
    assert.match(up, /277\.948 in Nov 2021 and 336\.04 in Nov 2026/);
    assert.match(home.html, new RegExp(formatMagnitude(hero.llmPercent).replace(".", "\\.")));
    assert.match(home.html, new RegExp(formatMagnitude(hero.cpiPercent).replace(".", "\\.")));
    const beef = series.find((item) => item.id === "beef");
    assert.ok(beef);
    const beefChange = changeSince(beef);
    assert.ok(beefChange);
    assert.match(home.html, new RegExp(beef.title));
    assert.match(home.html, new RegExp(formatMagnitude(beefChange.percent).replace(".", "\\.")));
    assert.match(home.html, /<title>abundAInce: Tracking the Cost of Goods and Services in the Age of Abundance<\/title>/);
    assert.match(home.html, /<p class="dek">Tracking the Cost of Goods and Services in the Age of Abundance<\/p>/);
    assert.match(home.html, /<meta name="description" content="Tracking the Cost of Goods and Services in the Age of Abundance">/);
    assert.match(home.html, /<meta property="og:title" content="abundAInce: Tracking the Cost of Goods and Services in the Age of Abundance">/);
    assert.match(home.html, /<meta property="og:description" content="Tracking the Cost of Goods and Services in the Age of Abundance">/);
    assert.match(home.html, /<meta name="twitter:card" content="summary_large_image">/);
    assert.match(home.html, /<meta property="og:image" content="https:\/\/abundaince.com\/og.png">/);
    assert.match(home.html, /id="cheaper"/);
    assert.match(home.html, /id="pricier"/);
    for (const href of ["#hero", "#cheaper", "#pricier", "#housing", "#cpi", "#measure"]) {
      assert.match(home.html, new RegExp(`<a href="${href}">`));
    }
    const css = await readFile(path.join(process.cwd(), "src/templates/site.css"), "utf8");
    assert.match(css, /min-height:\s*44px/);
    assert.match(css, /min-width:\s*44px/);
    assert.match(css, /flex-wrap:\s*wrap/);
    assert.match(css, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
    assert.match(home.html, /<meta name="twitter:title" content="abundAInce: Tracking the Cost of Goods and Services in the Age of Abundance">/);
    assert.match(home.html, /<meta name="twitter:description" content="Tracking the Cost of Goods and Services in the Age of Abundance">/);
    assert.match(home.html, /These prices are higher than in January 2020\./);
    assert.equal(home.html.includes("haven't gotten the memo"), false);
    assert.equal(home.html.includes("Blank: none"), false);
    assert.match(home.html, /<a href="\/ai-deflation\/">AI token-price chart<\/a>/);
    assert.match(home.html, /class="spark-grid"/);
    assert.match(home.html, /data-snap="x"/);
    assert.match(home.html, /class="shared-note"/);
    assert.match(home.html, /Weekly prices, not a monthly average/);
    const health = series.find((item) => item.id === "health-insurance");
    assert.ok(health);
    const healthChange = changeSince(health);
    assert.ok(healthChange && healthChange.percent < 0);
    const lower = home.html.slice(home.html.indexOf('id="lower"'), home.html.indexOf('id="pricier"'));
    const pricier = home.html.slice(home.html.indexOf('id="pricier"'), home.html.indexOf('id="housing"'));
    assert.match(lower, /health-insurance/);
    assert.match(lower, /−24\.2%/);
    assert.equal(pricier.includes("health-insurance"), false);
    assert.match(lower, /aria-describedby="cite-health-insurance-/);
    assert.match(lower, /Series ID: CUUR0000SEME/);
    assert.match(lower, /As of/);
    assert.match(lower, /How we measure/);
    assert.match(lower, /class="csv"/);
    assert.match(lower, /CUUR0000SEME/);
    const eggs = series.find((item) => item.id === "eggs");
    assert.ok(eggs);
    const eggRange = percentRange(eggs, headline);
    assert.ok(eggRange && eggRange.max > 300);
    assert.match(home.html, new RegExp(`Eggs reached \\+${formatMagnitude(eggRange.max).replace(".", "\\.")}`));
    assert.match(home.html, /Each chart uses its own vertical scale/);
    assert.match(home.html, /own vertical scale, printed on the axis/);
    assert.match(home.html, /October 2025: Data unavailable due to the 2025 lapse in appropriations/);
    assert.match(home.html, /class="sr-only"/);
    assert.match(home.html, /Biggest drop/);
    assert.match(home.html, /Biggest rise/);
    assert.match(home.html, />Inflation</);
    assert.match(home.html, /GPT-3 level token price/);
    assert.match(home.html, /Headline CPI since January 2020/);
    const answers = home.html.slice(home.html.indexOf('class="answers"'), home.html.indexOf('id="hero"'));
    assert.equal(formatMagnitude(beefChange.percent), "74.0%");
    assert.equal(beefChange.start, 3.886);
    assert.equal(beefChange.end, 6.761);
    assert.match(answers, /Ground beef/);
    assert.match(answers, /\$3\.886 in Jan 2020, now \$6\.761/);
    assert.match(answers, /\+74\.0%/);
    assert.match(answers, /\$60 per 1M tokens in Nov 2021, now \$0\.20/);
    assert.match(answers, /class="cite"/);
    assert.match(answers, /APU0000703112/);
    assert.equal(answers.includes("Mortgage rate"), false);
    assert.equal(answers.includes("MORTGAGE30US"), false);
    assert.equal(answers.includes("(USD per 1M tokens)"), false);
    assert.equal(answers.includes("Frequency:"), false);
    assert.equal(/\bPercent\b/.test(answers), false);
    assert.match(home.html, /\$60 per 1M tokens in Nov 2021, now \$0\.20/);
    assert.equal(home.html.includes("(USD per 1M tokens)"), false);
    const cpiChange = changeSince(headline);
    assert.ok(cpiChange);
    assert.match(home.html, new RegExp(formatMagnitude(cpiChange.percent).replace(".", "\\.")));
    const inflationSpan = benchmarkWindow(cpiChange.startDate, cpiChange.endDate, cpiChange.start, cpiChange.end, run.usedRate);
    const inflationAnnual = ((cpiChange.end / cpiChange.start) ** (1 / inflationSpan.years) - 1) * 100;
    assert.ok(Math.abs(inflationSpan.actualAnnual - inflationAnnual) < 1e-9);
    assert.equal(formatMagnitude(inflationSpan.actualAnnual), "3.9%");
    const inflation = answers.slice(answers.indexOf(">Inflation<"));
    assert.match(inflation, /\+30\.3% <span class="per-year">\(3\.9% a year\)<\/span>/);
    assert.match(inflation, /Actual<\/span><span class="bench-num">\+30\.3% \(3\.9%\/yr\)<\/span>/);
    assert.equal(fillWidth(inflation, "actual"), 100);
    assert.ok(Math.abs(fillWidth(inflation, "long") - (inflationSpan.longPercent / inflationSpan.actual) * 100) < 0.15);
    assert.ok(fillWidth(inflation, "fed") < fillWidth(inflation, "long"));
    assert.equal(inflation.includes('style="width'), false);
    assert.match(inflation, /All consumer prices \(CPI\), Jan 2020 to Nov 2026/);
    assert.match(inflation, /At 3\.2%\/yr/);
    assert.match(inflation, new RegExp(`\\+${formatMagnitude(inflationSpan.longPercent).replace(".", "\\.")}`));
    assert.match(inflation, new RegExp(`\\+${formatMagnitude(inflationSpan.fedPercent).replace(".", "\\.")}`));
    assert.match(inflation, new RegExp(`\\$100 of stuff in Jan 2020 costs \\$${inflationSpan.nowDollars.toFixed(2)} now`));
    assert.match(inflation, new RegExp(`At the Fed&#39;s 2% target it would be \\$${inflationSpan.fedDollars.toFixed(2)}`));
    assert.equal(inflation.includes("277.948"), false);
    const beefChart = percentSinceChart(beef, headline);
    const octoberItem = beefChart.points.find((point) => point.date === "2025-10-01" && point.seriesId === "beef");
    const octoberBench = beefChart.points.find((point) => point.date === "2025-10-01" && point.seriesId === LONG_RUN_ID);
    assert.equal(octoberItem, undefined);
    assert.ok(octoberBench);
    assert.match(octoberBench.note ?? "", /not a published price/);
    const cpiChart = seriesToChart([headline, core], {
      transform: "level",
      from: "2000-01-01",
      fedTarget: "level",
      longRun: { rate: run.usedRate, label: run.label, note: run.note },
    });
    const base = valueOn(headline, "2000-01-01");
    assert.equal(base, 168.8);
    const benchStart = cpiChart.points.find((point) => point.seriesId === LONG_RUN_ID && point.date === "2000-01-01");
    const benchYear = cpiChart.points.find((point) => point.seriesId === LONG_RUN_ID && point.date === "2001-01-01");
    const fedYear = cpiChart.points.find((point) => point.seriesId === "fed-2-target" && point.date === "2001-01-01");
    assert.ok(benchStart && benchYear && fedYear && base !== null && base !== undefined);
    assert.ok(Math.abs(benchStart.value - base) < 1e-6);
    assert.ok(Math.abs(benchYear.value - base * 1.032) < 1e-6);
    assert.ok(Math.abs(fedYear.value - base * 1.02) < 1e-6);
    assert.match(housingHome, /class="chart bars"/);
    assert.match(housingHome, /Percent change since January 2020\./);
    assert.match(home.html, /class="chart-title">Headline and core CPI/);
    assert.match(home.html, /<summary>How we measure<\/summary>/);
    assert.equal(home.html.includes("<h2>How we measure</h2>"), false);
    assert.equal(home.html.includes("Tap a bar"), false);
    const household = pages.find((page) => page.path === "realflation/index.html");
    const housingPage = pages.find((page) => page.path === "housing/index.html");
    assert.ok(household && housingPage);
    assert.match(household.html, /class="spark-grid"/);
    assert.match(housingPage.html, /Tap a bar/);
    const aiPage = pages.find((page) => page.path === "ai-deflation/index.html");
    assert.ok(aiPage);
    assert.match(aiPage.html, /Log scale/);
    assert.equal((aiPage.html.match(/No public data yet/g) ?? []).length, 1);
    for (const name of ["Machine translation", "Speech transcription", "Stock images", "Freelance coding rates", "Customer support"]) {
      assert.match(aiPage.html, new RegExp(name));
    }
    assert.match(stockImages.html, /Series not available yet/);
    assert.equal(stockImages.html.includes('class="chart"'), false);
    assert.match(headlinePage.html, /Source: <a href="https:\/\/fred\.stlouisfed\.org\/series\/CPIAUCNS">U\.S\. Bureau of Labor Statistics<\/a>/);
    assert.match(headlinePage.html, /Frequency: monthly/);
    assert.match(headlinePage.html, /Units: Index, 1982–84 = 100/);
    assert.match(headlinePage.html, /Last updated: <span class="nowrap">2026-12-10<\/span>/);
    assert.match(headlinePage.html, /337\.511/);
    assert.match(headlinePage.html, /not published/);

    const listed = SECTION_PAGES.flatMap((section) => section.seriesIds);
    assert.deepEqual(listed.slice().sort(), series.map((item) => item.id).sort());
    assert.equal(series.some((item) => item.id === "case-shiller"), false);

    const sa = series.find((item) => item.id === "cpi-u-headline-sa");
    assert.ok(sa);
    assert.equal(sa.series_id, "CPIAUCSL");
    assert.equal(sa.status, "available");
    assert.equal(sa.units, "Index 1982-1984=100");
    assert.equal(sa.frequency, "monthly");
    assert.equal(sa.last_updated, "2026-12-10");
    assert.equal(valueOn(sa, "2025-10-01"), null);
    assert.equal(valueOn(sa, "2026-10-01"), 337.476);
    assert.match(sa.source_url, /^https:\/\/fred\.stlouisfed\.org\/series\/CPIAUCSL$/);
    const saPage = pages.find((page) => page.path === "series/cpi-u-headline-sa/index.html");
    assert.ok(saPage);
    assert.match(saPage.html, /Frequency: monthly/);
    assert.match(saPage.html, /1-month percent change/);
    assert.match(saPage.html, /CPIAUCNS/);

    const nsaIds = [
      ["cpi-food-nsa", "CPIUFDNS"],
      ["cpi-food-at-home-nsa", "CUUR0000SAF11"],
      ["cpi-food-away-from-home-nsa", "CUUR0000SEFV"],
      ["cpi-energy-nsa", "CPIENGNS"],
      ["cpi-housing-nsa", "CPIHOSNS"],
      ["cpi-shelter-nsa", "CUUR0000SAH1"],
      ["cpi-apparel-nsa", "CPIAPPNS"],
      ["cpi-transportation-nsa", "CPITRNNS"],
      ["cpi-medical-care-nsa", "CPIMEDNS"],
      ["cpi-recreation-nsa", "CPIRECNS"],
      ["cpi-education-and-communication-nsa", "CPIEDUNS"],
      ["cpi-other-goods-and-services-nsa", "CPIOGSNS"],
      ["cpi-commodities-nsa", "CUUR0000SAC"],
      ["cpi-services-nsa", "CUUR0000SAS"],
    ] as const;
    for (const [id, fredId] of nsaIds) {
      const item = series.find((entry) => entry.id === id);
      assert.ok(item, id);
      assert.equal(item.status, "available");
      assert.equal(item.series_id, fredId);
      assert.match(item.description, /Not Seasonally Adjusted/);
      assert.equal(item.source_org, "U.S. Bureau of Labor Statistics");
      assert.equal(valueOn(item, "2025-10-01"), null);
    }

    const basket = [
      ["groceries", "CUSR0000SAF11", "2026-10-01", 322.535],
      ["eggs", "APU0000708111", "2026-10-01", 2.32],
      ["beef", "APU0000703112", "2026-10-01", 6.755],
      ["gasoline", "GASREGW", "2026-11-30", 3.505],
      ["electricity", "APU000072610", "2026-10-01", 0.19],
      ["home-insurance", "CUUR0000SEHD", "2026-10-01", 175.294],
      ["new-cars", "CUSR0000SETA01", "2026-10-01", 179.924],
      ["used-cars", "CUSR0000SETA02", "2026-10-01", 179.946],
      ["car-insurance", "CUUR0000SETE", "2026-10-01", 854.597],
      ["health-insurance", "CUUR0000SEME", "2026-10-01", 133.634],
      ["childcare", "CUUR0000SEEB03", "2026-10-01", 407.844],
      ["college", "CUUR0000SEEB01", "2026-10-01", 1004.597],
    ] as const;
    for (const [id, seriesId, date, value] of basket) {
      const item = series.find((entry) => entry.id === id);
      assert.ok(item, id);
      assert.equal(item.status, "available");
      assert.equal(item.series_id, seriesId);
      assert.equal(item.section, "realflation");
      assert.equal(valueOn(item, date), value);
      assert.equal(item.observations.every((observation) => observation.provenance === "source"), true);
    }
    const gasoline = series.find((item) => item.id === "gasoline");
    assert.ok(gasoline);
    assert.equal(gasoline.frequency, "weekly");
    assert.equal(gasoline.source_org, "U.S. Energy Information Administration");
    assert.match(gasoline.method_notes, /EMM_EPMR_PTE_NUS_DPG/);
    const gasolinePage = pages.find((page) => page.path === "series/gasoline/index.html");
    assert.ok(gasolinePage);
    assert.match(gasolinePage.html, /last published weekly value in each month/);
    assert.match(gasolinePage.html, /CPIAUCNS/);
    const carInsurance = series.find((item) => item.id === "car-insurance");
    assert.ok(carInsurance);
    assert.equal(carInsurance.observations[0]?.date, "2017-01-01");
    assert.match(carInsurance.method_notes, /10-year window/);
    assert.equal(valueOn(carInsurance, "2025-10-01"), null);
    assert.equal(valueOn(carInsurance, "2025-11-01"), null);

    const housing = [
      ["fhfa-purchase-only", "HPIPONM226S", "2026-09-01", 444.44],
      ["rents", "CUSR0000SEHA", "2026-10-01", 451.337],
      ["owners-equivalent-rent", "CUSR0000SEHC", "2026-10-01", 446.687],
      ["new-home-price", "MSPNHSUS", "2026-10-01", 391300],
      ["new-home-price-quarterly", "MSPUS", "2026-07-01", 393300],
      ["mortgage-rate", "MORTGAGE30US", "2026-11-25", 7.21],
      ["household-income", "MEHOINUSA646N", "2025-01-01", 87460],
    ] as const;
    for (const [id, seriesId, date, value] of housing) {
      const item = series.find((entry) => entry.id === id);
      assert.ok(item, id);
      assert.equal(item.status, "available");
      assert.equal(item.section, "housing");
      assert.equal(item.series_id, seriesId);
      assert.equal(valueOn(item, date), value);
      assert.equal(item.derived, undefined);
    }
    const quarterlyPrice = series.find((item) => item.id === "new-home-price-quarterly");
    assert.ok(quarterlyPrice);
    assert.match(quarterlyPrice.description, /New Houses/);
    assert.equal(quarterlyPrice.source_org, "U.S. Census Bureau");
    const rate = series.find((item) => item.id === "mortgage-rate");
    assert.ok(rate);
    assert.equal(rate.source_org, "Freddie Mac");
    assert.match(rate.method_notes, /citation required/);
    const payment = series.find((item) => item.id === "mortgage-payment-median-home");
    const ratio = series.find((item) => item.id === "price-to-income");
    assert.ok(payment && ratio);
    assert.equal(payment.derived, true);
    assert.equal(ratio.derived, true);
    assert.equal(payment.observations.every((observation) => observation.provenance === "derived"), true);
    assert.equal(valueOn(payment, "1963-01-01"), null);
    assert.equal(valueOn(ratio, "2026-07-01"), null);
    assert.match(payment.method_notes, /80 percent/);
    const paymentPage = pages.find((page) => page.path === "series/mortgage-payment-median-home/index.html");
    assert.ok(paymentPage);
    assert.match(paymentPage.html, /Derived/);
    const llm = series.find((item) => item.id === "llm-price-mmlu-gpt-3");
    assert.ok(llm);
    assert.equal(llm.status, "available");
    assert.equal(llm.frequency, "irregular");
    assert.equal(llm.estimate, false);
    assert.equal(valueOn(llm, "2021-11-20"), 60);
    assert.equal(valueOn(llm, "2024-10-03"), 0.07);
    assert.equal(llm.last_updated, "2025-11-20");
    assert.match(llm.method_notes, /Creative Commons Attribution 4\.0/);
    const llmPage = pages.find((page) => page.path === "series/llm-price-mmlu-gpt-3/index.html");
    const methodology = pages.find((page) => page.path === "methodology/index.html");
    assert.ok(llmPage && methodology);
    assert.match(llmPage.html, /Stale\. Epoch AI last updated this file on 2025-11-20/);
    assert.match(llmPage.html, /chart-data/);
    assert.match(methodology.html, /<h1>Methodology<\/h1>/);
    assert.match(home.html, /src="\/chart\.js"/);
    assert.equal(JSON.stringify(llm).includes("Predicted"), false);
    const tax = series.find((item) => item.id === "tax-preparation");
    assert.ok(tax);
    assert.equal(tax.series_id, "CUUR0000SS68023");
    assert.equal(valueOn(tax, "2026-10-01"), 369.976);
    assert.match(tax.method_notes, /10-year window/);
    for (const id of ["machine-translation", "speech-transcription", "stock-images", "freelance-coding-rates", "customer-support"]) {
      const item = series.find((entry) => entry.id === id);
      assert.ok(item, id);
      assert.equal(item.status, "missing");
      assert.match(item.description, /No public time series yet/);
    }
    assert.equal(series.some((item) => /case-shiller|zillow|truflation|manheim/i.test(item.id + item.title + item.description)), false);
  });
});
