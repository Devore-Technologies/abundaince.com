import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { boardCompareChart, firstPublished, matchingCpi, seriesToChart } from "../src/chart/index.ts";
import { endLabelText, fanChart, loadFanCatalog, percentChange, publishedOn } from "../src/chart/fan.ts";
import { eventBox } from "../src/chart/events.ts";
import { insertSkippedPeriods, mergePreservingHistory } from "../src/fetch/index.ts";
import type { Series } from "../src/schema/index.ts";
import { HISTORY_ATTACHMENTS } from "../src/schema/index.ts";
import { alignedItemCpi, eventsForBoard } from "../src/templates/board-range.ts";
import { endLabelName } from "../src/templates/board.ts";
import { fanScript, renderSite } from "../src/templates/index.ts";
import { availableSeries } from "./support.ts";
import { validateSeries } from "../src/validate/index.ts";

async function loadSeries(): Promise<Series[]> {
  const directory = path.join(process.cwd(), "data", "series");
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  const series: Series[] = [];
  for (const file of files) {
    const parsed = JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series;
    assert.deepEqual(validateSeries(parsed, file), [], file);
    series.push(parsed);
  }
  return series;
}

function yLabels(svg: string): { x: number; text: string }[] {
  return [...svg.matchAll(/class="y-label" x="([-\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    x: Number(match[1]),
    text: match[2] ?? "",
  }));
}

function yLabelClips(svg: string): string[] {
  return yLabels(svg)
    .filter((label) => label.x - label.text.length * 12 * 0.72 < 1)
    .map((label) => `${label.text} at x=${label.x}`);
}

function svgEventLabels(svg: string) {
  return [...svg.matchAll(/<text class="event-label" x="([\d.]+)" y="([\d.]+)" text-anchor="(start|middle|end)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    anchor: (match[3] ?? "middle") as "start" | "middle" | "end",
    label: match[4] ?? "",
    tier: 0 as const,
    hidden: false,
  }));
}

function markerThroughLabel(svg: string): string[] {
  const labels = svgEventLabels(svg);
  const marks = [...svg.matchAll(/class="event-mark" x1="([\d.]+)"/g)].map((match) => Number(match[1]));
  const hits: string[] = [];
  for (const item of labels) {
    const box = eventBox(item);
    for (const x of marks) {
      if (Math.abs(x - item.x) < 0.51) continue;
      if (x > box.left + 0.5 && x < box.right - 0.5) {
        hits.push(`${item.label} [${box.left.toFixed(1)}–${box.right.toFixed(1)}] hit by mark at ${x.toFixed(1)}`);
      }
    }
  }
  return hits;
}

function monthlyYear(year: number, jan: number, rest: number): { date: string; value: number; provenance: "source" }[] {
  return Array.from({ length: 12 }, (_, index) => ({
    date: `${year}-${String(index + 1).padStart(2, "0")}-01`,
    value: index === 0 ? jan : rest,
    provenance: "source" as const,
  }));
}

describe("beef Max layout", () => {
  it("keeps 4000% and 2000% y-axis digits inside the 360px plot and keeps COVID's line off Crash '08", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const beef = byId.get("beef-cpi");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(beef && cpi);
    const from = firstPublished(beef)?.date;
    assert.ok(from);
    const latest = [...cpi.observations].reverse().find((row) => row.value !== null)?.date ?? "";
    const events = eventsForBoard("max", undefined, latest, from);
    for (const size of [360, 720] as const) {
      const svg = boardCompareChart(beef, { ...cpi, title: "Official CPI" }, from, size, events).svg;
      const clipped = yLabelClips(svg);
      const hits = markerThroughLabel(svg);
      if (size === 360) {
        const percents = yLabels(svg).map((label) => label.text);
        assert.ok(percents.some((text) => /2000%|4000%/.test(text)), `360px ticks were ${percents.join(", ")}`);
      }
      assert.equal(
        clipped.length === 0 && hits.length === 0,
        true,
        `${size}px clipped=${clipped.join("; ") || "none"} hits=${hits.join("; ") || "none"}`,
      );
      assert.match(svg, /Crash '08/);
      assert.match(svg, /COVID/);
    }
  });
});

describe("longer-history switch and refresh", () => {
  it("switches the board to Max when the visitor chooses a longer-history view", async () => {
    const boardJs = await readFile(path.join(process.cwd(), "src", "templates", "board.js"), "utf8");
    assert.match(boardJs, /historyOn = historyPill\.getAttribute\("data-history"\) === "long"/);
    assert.match(
      boardJs,
      /historyOn = historyPill\.getAttribute\("data-history"\) === "long";\s*if \(historyOn\) range = "max"/,
    );
  });

  it("shows a visible longer-history load error with retry and does not cache a failed fetch", async () => {
    const boardJs = await readFile(path.join(process.cwd(), "src", "templates", "board.js"), "utf8");
    const boardTs = await readFile(path.join(process.cwd(), "src", "templates", "board.ts"), "utf8");
    assert.match(boardTs, /history-load-error/);
    assert.match(boardTs, /Try again/);
    assert.match(boardJs, /history-load-error/);
    assert.match(boardJs, /historyCache\.delete/);
    assert.match(boardJs, /history-retry/);
  });

  it("includes fetch:history in the normal refresh command and documents it", async () => {
    const pkg = JSON.parse(await readFile(path.join(process.cwd(), "package.json"), "utf8")) as { scripts: Record<string, string> };
    assert.ok(pkg.scripts["fetch:all"], "npm run fetch:all is the full refresh");
    assert.match(pkg.scripts["fetch:all"], /fetch:history/);
    const readme = await readFile(path.join(process.cwd(), "README.md"), "utf8");
    assert.match(readme, /npm run fetch:all/);
    assert.match(readme, /fetch:history/);
    assert.match(readme, /longer-history|longer history|historical series/i);
  });

  it("does not call a same-start CPI counterpart Longer unadjusted history", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const cpi = pages.find((page) => page.path === "cpi/index.html");
    assert.ok(cpi);
    assert.equal(cpi.html.includes("Longer unadjusted history from 1957"), false);
    assert.equal(cpi.html.includes("Longer unadjusted history from 1953"), false);
    assert.equal(cpi.html.includes("Longer unadjusted history from 1967"), false);
    assert.equal(cpi.html.includes("Longer unadjusted history from 1993"), false);
    assert.match(cpi.html, /Unadjusted series/);
    const apparel = pages.find((page) => page.path === "cpi/index.html");
    assert.ok(apparel);
    assert.match(cpi.html, /Longer unadjusted history from 1914/);
  });

  it("does not repeat Years stay years on the childcare series page", async () => {
    const series = await loadSeries();
    const page = renderSite(series).find((item) => item.path === "series/childcare/index.html");
    assert.ok(page);
    const copies = page.html.match(/Years stay years/g) ?? [];
    assert.equal(copies.length, 1, `repeated ${copies.length} times`);
  });
});

describe("preserve stored published values", () => {
  it("keeps a stored published month when a later pull fills that month with null", () => {
    const skipped = insertSkippedPeriods(
      [
        { date: "2020-01-01", value: 10 },
        { date: "2020-03-01", value: 12 },
      ],
      "monthly",
    );
    assert.equal(skipped.find((row) => row.date === "2020-02-01")?.value, null);
    const kept = mergePreservingHistory(skipped, [
      { date: "2020-01-01", value: 9 },
      { date: "2020-02-01", value: 11 },
    ]);
    assert.equal(kept.find((row) => row.date === "2020-01-01")?.value, 10);
    assert.equal(kept.find((row) => row.date === "2020-02-01")?.value, 11);
    assert.equal(kept.find((row) => row.date === "2020-03-01")?.value, 12);
  });
});

describe("annual and quarterly CPI matching", () => {
  it("compares annual series to annual-average CPI and labels quarters on quarterly charts", async () => {
    const janHeavy = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      frequency: "monthly",
      observations: [...monthlyYear(2020, 90, 110), ...monthlyYear(2024, 200, 100)],
    });
    const annual = availableSeries({
      id: "childcare-pce",
      title: "Child care (PCE)",
      frequency: "annual",
      observations: [
        { date: "2020-01-01", value: 10, provenance: "source" },
        { date: "2024-01-01", value: 20, provenance: "source" },
      ],
    });
    const aligned = alignedItemCpi(annual, janHeavy, "2020-01-01");
    assert.ok(aligned);
    const average2020 = (90 + 110 * 11) / 12;
    const average2024 = (200 + 100 * 11) / 12;
    assert.equal(aligned.cpiPercent, percentChange(average2020, average2024));
    assert.notEqual(aligned.cpiPercent, percentChange(90, 200));

    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const childcare = byId.get("childcare-pce");
    const fhfa = byId.get("fhfa-all-transactions");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(childcare && fhfa && cpi);
    const childChart = seriesToChart([childcare, matchingCpi(cpi, "annual")], {
      transform: "index100",
      overlay: true,
      from: firstPublished(childcare)?.date,
      size: 360,
    });
    const childYears = [...childChart.svg.matchAll(/class="x-label"[^>]*>([^<]*)<\/text>/g)].map((match) => match[1] ?? "");
    assert.ok(childYears.length > 0, "childcare has year ticks");
    assert.equal(childYears.some((label) => /Q[1-4]/.test(label)), false, `childcare ticks ${childYears.join(", ")}`);
    assert.ok(childYears.every((label) => /^\d{4}$/.test(label)), `childcare ticks ${childYears.join(", ")}`);
    const fhfaChart = seriesToChart(fhfa, {
      transform: "index100",
      from: firstPublished(fhfa)?.date,
      size: 360,
      keepFrequency: true,
    });
    const fhfaTicks = [...fhfaChart.svg.matchAll(/class="x-label"[^>]*>([^<]*)<\/text>/g)].map((match) => match[1] ?? "");
    assert.ok(fhfaTicks.length > 0, "fhfa has year ticks");
    assert.ok(fhfaTicks.every((label) => /^\d{4}$/.test(label)), `long quarterly ticks should be years: ${fhfaTicks.join(", ")}`);
    assert.equal(/Q[1-4]\d{4}/.test(fhfaTicks.join("")), false, `glued ticks: ${fhfaTicks.join("")}`);
  });
});

describe("PR 59 leftovers", () => {
  it("prints the household income overlay name in full at 360 and 720", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const income = byId.get("household-income");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(income && cpi);
    const from = firstPublished(income)?.date;
    for (const size of [360, 720] as const) {
      const chart = seriesToChart([income, { ...cpi, title: "Headline CPI-U" }], {
        transform: "index100",
        overlay: true,
        from,
        size,
        title: "Median household income vs Headline CPI-U",
      });
      assert.equal(chart.svg.includes("Median househol…"), false, `${size}px still truncates the income label`);
      assert.match(chart.svg, /class="line-label"[^>]*>Income</);
    }
    const housing = renderSite(series).find((page) => page.path === "housing/index.html");
    assert.ok(housing);
    assert.equal(housing.html.includes("Median househol…"), false);
    assert.equal(endLabelName("Median household income"), "Income");
  });

  it("puts the fan Max load error on the visible card and uses a clear car-insurance mobile label", async () => {
    const html = renderSite(await loadSeries()).find((page) => page.path === "index.html")?.html ?? "";
    const century = html.slice(html.indexOf('id="chart-of-the-century"'), html.indexOf('id="where-ai-helps"'));
    const errorAt = century.indexOf("century-load-error");
    const maxWindow = century.indexOf('data-window="max" hidden');
    assert.ok(errorAt >= 0, "missing century-load-error");
    assert.ok(errorAt < maxWindow || !century.slice(maxWindow).includes("century-load-error"), "error sits inside the hidden Max panel");
    assert.match(fanScript, /root\.querySelector\("\.century-load-error"\)/);
    assert.match(fanScript, /go\(\);\s*showLoadError|showLoadError\(\);\s*go/);
    const insurance = fanChart(loadFanCatalog(), "max", 360).lines.find((line) => line.id === "motor-vehicle-insurance");
    assert.ok(insurance);
    const maxPhone = endLabelText(insurance, true, "max");
    assert.match(maxPhone, /Car ins/);
    assert.equal(/\bCars\b/.test(maxPhone), false);
    assert.match(century, /Start years sit in the list/);
    assert.equal(century.includes("Start years sit on the labels and in the list"), false);
  });

  it("rebases fan CPI from original percent values, not rounded payload copies", () => {
    const catalog = loadFanCatalog();
    const drawn = fanChart(catalog, "max", 360);
    const cpiPayload = drawn.payload.series.find((row) => row.id === "headline-cpi");
    const item = drawn.payload.series.find((row) => row.id === "motor-vehicle-insurance");
    assert.ok(cpiPayload && item);
    const observations = catalog.series.find((row) => row.id === "headline-cpi")?.observations ?? [];
    const startIndex = drawn.payload.months.indexOf(item.startDate);
    const last = drawn.payload.months.length - 1;
    const startDate = drawn.payload.months[startIndex];
    const endDate = drawn.payload.months[last];
    assert.ok(startDate && endDate);
    const originalStart = publishedOn(observations, startDate);
    const originalEnd = publishedOn(observations, endDate);
    assert.ok(originalStart !== null && originalEnd !== null);
    const original = percentChange(originalStart, originalEnd);
    const payloadStart = cpiPayload.percents[startIndex];
    const payloadEnd = cpiPayload.percents[last];
    assert.ok(payloadStart != null && payloadEnd != null);
    const fromPayload = percentChange(100 * (1 + payloadStart / 100), 100 * (1 + payloadEnd / 100));
    assert.ok(
      Math.abs(fromPayload - original) < 0.05,
      `payload rebase ${fromPayload.toFixed(4)} vs original ${original.toFixed(4)}`,
    );
    const raw = percentChange(publishedOn(observations, cpiPayload.startDate) ?? 1, originalEnd);
    assert.ok(Math.abs(cpiPayload.endPercent - raw) < 1e-9, `endPercent ${cpiPayload.endPercent} vs raw ${raw}`);
  });
});

describe("history attachments still exist", () => {
  it("keeps every published attachment id", () => {
    assert.ok(HISTORY_ATTACHMENTS.length >= 8);
  });
});
