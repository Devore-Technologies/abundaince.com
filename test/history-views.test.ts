import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { seriesToChart } from "../src/chart/index.ts";
import {
  buildChildcarePce,
  electricityCpiFromFan,
  parseBeaNipaAnnual,
  preserveHistory,
} from "../src/fetch/index.ts";
import type { Series } from "../src/schema/index.ts";
import {
  HISTORY_ATTACHMENTS,
  dedicatedHistoryIds,
  isDedicatedHistory,
} from "../src/schema/index.ts";
import { BOARD_IDS, boardDataFile, compactBoardData } from "../src/templates/board.ts";
import { alignedItemCpi } from "../src/templates/board-range.ts";
import { renderSite } from "../src/templates/index.ts";
import { availableSeries } from "./support.ts";
import { validateSeries } from "../src/validate/index.ts";

const STARTS: Record<string, { seriesId: string; date: string; frequency: string }> = {
  "rents-nsa": { seriesId: "CUUR0000SEHA", date: "1914-12-01", frequency: "monthly" },
  "new-cars-nsa": { seriesId: "CUUR0000SETA01", date: "1947-03-01", frequency: "monthly" },
  "eggs-cpi": { seriesId: "CUUR0000SEFH", date: "1935-01-01", frequency: "monthly" },
  "beef-cpi": { seriesId: "CUUR0000SEFC", date: "1935-01-01", frequency: "monthly" },
  "electricity-cpi": { seriesId: "CUUR0000SEHF01", date: "1913-12-01", frequency: "monthly" },
  "gasoline-cpi": { seriesId: "CUUR0000SETB01", date: "1935-03-01", frequency: "monthly" },
  "fhfa-all-transactions": { seriesId: "USSTHPI", date: "1975-01-01", frequency: "quarterly" },
  "childcare-pce": { seriesId: "DCHCRG", date: "1959-01-01", frequency: "annual" },
};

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

function firstDate(series: Series): string | undefined {
  return series.observations.find((observation) => observation.value !== null)?.date;
}

function ticker(html: string, id: string): string {
  const start = html.indexOf(`data-id="${id}"`);
  assert.ok(start >= 0, id);
  const article = html.lastIndexOf("<article", start);
  const end = html.indexOf("</article>", start);
  assert.ok(article >= 0 && end > article, id);
  return html.slice(article, end + "</article>".length);
}

describe("longer history series", () => {
  it("starts on the verified first published date and is not an extra Price Board row", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    for (const id of dedicatedHistoryIds()) {
      const expected = STARTS[id];
      assert.ok(expected, id);
      const item = byId.get(id);
      assert.ok(item, id);
      assert.equal(item.status, "available", id);
      assert.equal(item.series_id, expected.seriesId, id);
      assert.equal(item.frequency, expected.frequency, id);
      assert.equal(item.gap_treatment, "none", id);
      assert.equal(firstDate(item), expected.date, id);
      assert.ok(item.title.length <= 26, `${id} title ${item.title}`);
      assert.equal(BOARD_IDS.includes(id as (typeof BOARD_IDS)[number]), false, id);
      assert.equal(isDedicatedHistory(id), true, id);
    }
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    for (const id of dedicatedHistoryIds()) {
      assert.equal(home.html.includes(`data-id="${id}"`), false, id);
    }
  });

  it("never splices a longer series onto its host series_id", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    for (const attachment of HISTORY_ATTACHMENTS) {
      const host = byId.get(attachment.hostId);
      const history = byId.get(attachment.id);
      assert.ok(host && history, attachment.id);
      assert.notEqual(host.series_id, history.series_id, attachment.id);
      assert.notEqual(host.id, history.id, attachment.id);
    }
  });

  it("keeps BEA child care annual, skips monthly and quarterly rows, and preserves omitted years", () => {
    const rows = parseBeaNipaAnnual(
      [
        "DCHCRG,1959,7.538",
        "DCHCRG,1959M01,7.4",
        "DCHCRG,1959Q1,7.5",
        'DCHCRG,2017,"100.000"',
        "DCHCRG,2025,133.322",
      ].join("\n"),
      "DCHCRG",
    );
    assert.deepEqual(
      rows.map((row) => [row.date, row.value]),
      [
        ["1959-01-01", 7.538],
        ["2017-01-01", 100],
        ["2025-01-01", 133.322],
      ],
    );
    const stored = buildChildcarePce(rows, "2026-12-23", "2026-12-28");
    assert.equal(stored.frequency, "annual");
    assert.equal(stored.observations.every((row) => row.date.endsWith("-01-01")), true);
    const later = buildChildcarePce(
      [
        { date: "2017-01-01", value: 100 },
        { date: "2025-01-01", value: 133.322 },
      ],
      "2026-12-29",
      "2026-12-29",
      stored,
    );
    assert.equal(later.observations.find((row) => row.date === "1959-01-01")?.value, 7.538);
    const preserved = preserveHistory(
      availableSeries({
        id: "eggs-cpi",
        frequency: "monthly",
        observations: [
          { date: "2020-01-01", value: 2, provenance: "source" },
          { date: "2020-02-01", value: 3, provenance: "source" },
        ],
      }),
      availableSeries({
        id: "eggs-cpi",
        frequency: "monthly",
        observations: [
          { date: "1935-01-01", value: 38.6, provenance: "source" },
          { date: "2020-01-01", value: 1, provenance: "source" },
        ],
      }),
    );
    assert.equal(preserved.observations.find((row) => row.date === "1935-01-01")?.value, 38.6);
    assert.equal(preserved.observations.find((row) => row.date === "2020-01-01")?.value, 2);
  });

  it("copies electricity from the Chart of the Century series without inventing months", async () => {
    const fanText = await readFile(path.join(process.cwd(), "data", "fan", "chart-of-the-century.json"), "utf8");
    const fan = JSON.parse(fanText) as { series: Series[] };
    const electricity = fan.series.find((item) => item.id === "electricity");
    assert.ok(electricity);
    const copied = electricityCpiFromFan(electricity, undefined, "2026-12-28");
    assert.equal(copied.id, "electricity-cpi");
    assert.equal(copied.series_id, "CUUR0000SEHF01");
    assert.equal(firstDate(copied), "1913-12-01");
    assert.equal(copied.observations.length, electricity.observations.length);
    assert.deepEqual(
      copied.observations.filter((row) => row.value === null).map((row) => row.date),
      electricity.observations.filter((row) => row.value === null).map((row) => row.date),
    );
  });
});

describe("longer history UI", () => {
  it("puts a labeled switch on the host Price Board chart and keeps dollar and adjusted charts", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    const rents = ticker(home.html, "rents");
    assert.match(rents, /data-history="host"/);
    assert.match(rents, /data-history="long"/);
    assert.match(rents, /Unadjusted from 1914/);
    assert.match(rents, /BLS unadjusted rent of primary residence, a price index/);
    const eggs = ticker(home.html, "eggs");
    assert.match(eggs, />Dollars</);
    assert.match(eggs, /Index from 1935/);
    assert.match(eggs, /Not dollars per dozen/);
    const compact = compactBoardData(new Map(series.map((item) => [item.id, item])));
    assert.ok(compact);
    const rentRow = compact.rows.find((row) => row.id === "rents");
    assert.ok(rentRow?.history);
    assert.equal("points" in rentRow.history, false);
    assert.equal(rentRow.history.id, "rents-nsa");
    const payload = JSON.parse(boardDataFile(new Map(series.map((item) => [item.id, item]))).json) as { rows: { id: string; history?: { points?: unknown } }[] };
    assert.equal(payload.rows.some((row) => row.history && "points" in row.history), false);
  });

  it("links seasonally adjusted CPI cards to the stored unadjusted series", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const cpi = pages.find((page) => page.path === "cpi/index.html");
    assert.ok(cpi);
    assert.match(cpi.html, /Longer unadjusted history from/);
    assert.match(cpi.html, /href="\/series\/cpi-apparel-nsa\/"/);
    assert.match(cpi.html, /href="\/series\/cpi-food-at-home-nsa\/"/);
    const apparel = pages.find((page) => page.path === "series/cpi-apparel/index.html");
    assert.ok(apparel);
    assert.match(apparel.html, /class="history-view"/);
    assert.match(apparel.html, /BLS unadjusted apparel index/);
    const eggs = pages.find((page) => page.path === "series/eggs/index.html");
    assert.ok(eggs);
    assert.match(eggs.html, /Eggs \(CPI index\) vs headline CPI/);
    assert.match(eggs.html, /Not dollars per dozen/);
    const childcare = pages.find((page) => page.path === "series/childcare/index.html");
    assert.ok(childcare);
    assert.match(childcare.html, /Years stay years/);
    const household = pages.find((page) => page.path === "realflation/index.html");
    assert.ok(household);
    assert.equal(household.html.includes('href="/series/eggs-cpi/"') && household.html.includes("Longer index history from 1935"), true);
    assert.equal(household.html.includes("<h3>Eggs (CPI index)</h3>"), false);
  });

  it("compares each longer view with headline CPI over the same published span", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const cpi = byId.get("cpi-u-headline");
    assert.ok(cpi);
    for (const id of dedicatedHistoryIds()) {
      const history = byId.get(id);
      assert.ok(history);
      const start = firstDate(history);
      assert.ok(start);
      const aligned = alignedItemCpi(history, cpi, start);
      assert.ok(aligned, id);
      assert.equal(Number.isFinite(aligned.itemPercent), true, id);
      assert.equal(Number.isFinite(aligned.cpiPercent), true, id);
      const page = renderSite(series).find((item) => item.path === `series/${id}/index.html`);
      assert.ok(page, id);
      assert.match(page.html, /Official CPI|Headline CPI|cpi-u-headline/i);
      assert.match(page.html, /chart-legend/);
      assert.match(page.html, new RegExp(history.source_org.replaceAll(".", "\\.")));
      assert.match(page.html, /Last updated:|Updated /);
    }
  });

  it("scrubs the longer view as an index, not the host dollar price", async () => {
    const boardJs = await readFile(path.join(process.cwd(), "src", "templates", "board.js"), "utf8");
    assert.match(boardJs, /function showScrub\(node, index\) \{\n    const row = overlayRow\(rowMeta\(node\)\);/);
    assert.match(boardJs, /function clearScrub\(node\) \{[\s\S]*?const row = overlayRow\(rowMeta\(node\)\);/);
  });

  it("draws an isolated published point as a dot and leaves a gap as a break", () => {
    const series = availableSeries({
      frequency: "monthly",
      observations: [
        { date: "1935-01-01", value: 10, provenance: "source" },
        { date: "1935-02-01", value: null, provenance: "source" },
        { date: "1935-03-01", value: 12, provenance: "source" },
        { date: "1935-04-01", value: 13, provenance: "source" },
      ],
    });
    const chart = seriesToChart(series, { transform: "level" });
    assert.equal(chart.points.some((point) => point.date === "1935-02-01"), false);
    assert.match(chart.svg, /class="isolated-dot"/);
    const paths = [...chart.svg.matchAll(/<path d="([^"]*)" fill="none"/g)];
    assert.equal(paths.length, 1);
    assert.match(paths[0]?.[1] ?? "", /M[\d.]+,[\d.]+ L[\d.]+,[\d.]+/);
  });
});
