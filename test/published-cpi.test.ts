import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { seriesToSvg } from "../src/chart/index.ts";
import type { Series } from "../src/schema/index.ts";
import { monthIndex } from "../src/schema/index.ts";
import { SECTION_PAGES, renderSite } from "../src/templates/index.ts";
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
    assert.equal(headline.last_updated, "2026-11-10");
    assert.equal(core.last_updated, "2026-11-10");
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
    const eggs = pages.find((page) => page.path === "series/eggs/index.html");
    const headlinePage = pages.find((page) => page.path === "series/cpi-u-headline/index.html");
    assert.ok(home && eggs && headlinePage);
    const missing = series.filter((item) => item.status === "missing").length;
    assert.equal((home.html.match(/Series not available yet/g) ?? []).length, missing);
    assert.match(home.html, /<svg/);
    assert.match(eggs.html, /Series not available yet/);
    assert.equal(eggs.html.includes("<svg"), false);
    assert.match(headlinePage.html, /Source: <a href="https:\/\/fred\.stlouisfed\.org\/series\/CPIAUCNS">U\.S\. Bureau of Labor Statistics<\/a>/);
    assert.match(headlinePage.html, /Frequency: monthly/);
    assert.match(headlinePage.html, /Units: Index, 1982–84 = 100/);
    assert.match(headlinePage.html, /Last updated: 2026-11-10/);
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
    assert.equal(sa.last_updated, "2026-11-10");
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
  });
});
