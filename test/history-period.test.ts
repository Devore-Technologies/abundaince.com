import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { boardCompareChart, matchingCpi } from "../src/chart/index.ts";
import { formatPeriod, type Series } from "../src/schema/index.ts";
import { alignedItemCpi, changeFromRange } from "../src/templates/board-range.ts";
import { compactBoardData } from "../src/templates/board.ts";
import { boardScript, fanScript, renderSite, stylesheet } from "../src/templates/index.ts";
import { formatMagnitude, percentChange } from "../src/templates/stats.ts";
import { availableSeries } from "./support.ts";
import { validateSeries } from "../src/validate/index.ts";

const BLS_2025_ANNUAL = 321.943;
const BLS_2025_ANNUALS = [{ date: "2025-01-01", value: BLS_2025_ANNUAL }] as const;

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

function lineLabel(svg: string, name: string): string | undefined {
  return [...svg.matchAll(/<text class="line-label"[^>]*>([^<]*)<\/text>/g)]
    .map((match) => match[1] ?? "")
    .find((text) => text.startsWith(name));
}

function lastItemPoint(chart: { points: { seriesIndex?: number; cpiPercent?: number | null }[] }) {
  return [...chart.points].reverse().find((point) => point.seriesIndex === 0);
}

describe("FHFA Max CPI uses the full last quarter", () => {
  it("keeps the last FHFA point, end label, and aligned CPI on the same quarter", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const fhfa = byId.get("fhfa-all-transactions");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(fhfa && cpi);
    const start = fhfa.observations.find((observation) => observation.value !== null)?.date;
    assert.ok(start);
    const aligned = alignedItemCpi(fhfa, cpi, start, BLS_2025_ANNUALS);
    assert.ok(aligned);
    assert.equal(aligned.endDate.slice(0, 7), "2026-07");
    const chart = boardCompareChart(fhfa, { ...cpi, title: "Official CPI" }, start, 360, [], BLS_2025_ANNUALS);
    const last = lastItemPoint(chart);
    assert.ok(last);
    assert.equal(last.cpiPercent, aligned.cpiPercent);
    assert.equal(last.cpiPercent === null, false);
    const rounded = formatMagnitude(aligned.cpiPercent);
    assert.match(chart.svg, new RegExp(`CPI [+\\u2212\\-]${rounded.replace("%", "\\%")}`));
    const cpiLabel = lineLabel(chart.svg, "CPI");
    assert.ok(cpiLabel);
    assert.match(cpiLabel, new RegExp(rounded.replace("%", "\\%")));
  });
});

describe("childcare 2025 uses the official BLS annual CPI", () => {
  it("does not invent an 11-month 2025 average when no official annual is given", () => {
    const months = [];
    for (let month = 1; month <= 12; month += 1) {
      const value = month === 10 ? null : 300 + month;
      months.push({ date: `2025-${String(month).padStart(2, "0")}-01`, value, provenance: "source" as const });
    }
    const cpi = availableSeries({ id: "cpi-u-headline", observations: months });
    const matched = matchingCpi(cpi, "annual");
    assert.equal(matched.observations.find((row) => row.date.startsWith("2025"))?.value, null);
    const eleven = months.filter((row) => row.value !== null).reduce((sum, row) => sum + (row.value ?? 0), 0) / 11;
    assert.notEqual(matched.observations.find((row) => row.date.startsWith("2025"))?.value, eleven);
  });

  it("uses the published BLS 2025 M13 annual of 321.943 when monthly October is missing", async () => {
    const series = await loadSeries();
    const cpi = series.find((item) => item.id === "cpi-u-headline");
    assert.ok(cpi);
    assert.equal(cpi.observations.find((row) => row.date === "2025-10-01")?.value, null);
    const matched = matchingCpi(cpi, "annual", BLS_2025_ANNUALS);
    assert.equal(matched.observations.find((row) => row.date.startsWith("2025"))?.value, BLS_2025_ANNUAL);
  });

  it("compares 2025 childcare with 2025 CPI, not 2024", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const childcare = byId.get("childcare-pce");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(childcare && cpi);
    const start = childcare.observations.find((observation) => observation.value !== null)?.date;
    assert.ok(start);
    const change = changeFromRange(childcare, start);
    assert.ok(change);
    assert.equal(change.endDate.slice(0, 4), "2025");
    const aligned = alignedItemCpi(childcare, cpi, start, BLS_2025_ANNUALS);
    assert.ok(aligned);
    assert.equal(aligned.endDate.slice(0, 4), "2025");
    assert.equal(aligned.itemPercent, change.percent);
    const base = matchingCpi(cpi, "annual", BLS_2025_ANNUALS).observations.find((row) => row.date.startsWith(start.slice(0, 4)));
    assert.ok(base && base.value !== null);
    assert.equal(aligned.cpiPercent, percentChange(base.value, BLS_2025_ANNUAL));
    assert.notEqual(aligned.endDate.slice(0, 4), "2024");
  });

  it("stores the official BLS annual averages with source, including 2025 = 321.943", async () => {
    const raw = await readFile(path.join(process.cwd(), "data", "cpi", "headline-annual.json"), "utf8");
    const file = JSON.parse(raw) as {
      source_org: string;
      source_url: string;
      method_notes: string;
      series_id: string;
      observations: { date: string; value: number }[];
    };
    assert.match(file.source_org, /Bureau of Labor Statistics/);
    assert.match(file.source_url, /cu\.data\.1\.AllItems|bls\.gov/i);
    assert.equal(file.series_id, "CUUR0000SA0");
    assert.match(file.method_notes, /M13|annual average/i);
    assert.equal(file.observations.find((row) => row.date === "2025-01-01")?.value, BLS_2025_ANNUAL);
  });
});

describe("period labels", () => {
  it("names annual years and quarterly quarters instead of the first month", async () => {
    const schema = await import("../src/schema/index.ts");
    assert.equal(typeof schema.formatPeriod, "function");
    assert.equal(schema.formatPeriod("2025-01-01", "annual"), "2025");
    assert.equal(schema.formatPeriod("2026-07-01", "quarterly"), "2026 Q3");
    assert.equal(schema.formatPeriod("2026-07-01", "monthly"), "July 2026");
  });

  it("uses years and quarters in Price Board readouts and series latest lines", async () => {
    assert.match(boardScript, /function shortWhen\(date, frequency\)/);
    assert.match(boardScript, /frequency === "annual"/);
    assert.match(boardScript, /Q\$\{/);
    assert.match(boardScript, /shortWhen\([^)]*frequency/);
    const series = await loadSeries();
    const pages = renderSite(series);
    const childcare = pages.find((page) => page.path === "series/childcare-pce/index.html");
    const fhfa = pages.find((page) => page.path === "series/fhfa-all-transactions/index.html");
    assert.ok(childcare && fhfa);
    assert.match(childcare.html, /Child care \(PCE\): [^<]*\(2025\)/);
    assert.equal(childcare.html.includes("(January 2025)"), false);
    assert.match(fhfa.html, /All-sales house prices: [^<]*\(2026 Q3\)/);
    assert.equal(fhfa.html.includes("(July 2026)"), false);
  });
});

describe("history pills and load error", () => {
  it("lets the hidden attribute hide leftover history pills", () => {
    assert.match(stylesheet, /\.history-pills\[hidden\][^{]*\{[^}]*display:\s*none/);
  });

  it("does not flash a longer-history error while that fetch is in flight", () => {
    const paint = boardScript.slice(boardScript.indexOf("function paintHost"), boardScript.indexOf("function applyRow"));
    assert.equal(paint.includes("showHistoryError(host, historyOn && Boolean(row.history) && !historyReady(row))"), false);
    assert.match(paint, /historyCache\.has\(|historyPending|historyLoading/);
  });
});

describe("fan Max retry", () => {
  it("removes the failed Max script so Try again can load a new tag", () => {
    assert.match(fanScript, /onError[\s\S]{0,280}\.remove\(\)/);
    assert.equal(
      /if \(existing\) \{\s*if \(window\.FAN_CHARTS_MAX\)[\s\S]{0,220}existing\.addEventListener\("error"/.test(fanScript),
      false,
    );
    assert.match(fanScript, /century-retry[\s\S]{0,80}setWindow\("max"\)|setWindow\("max"\)[\s\S]{0,40}century-retry/);
  });

  it("retries by inserting a new Max script after the failed tag is gone", () => {
    type FakeScript = {
      src: string;
      async: boolean;
      removed: boolean;
      listeners: { load?: () => void; error?: () => void };
      addEventListener: (type: "load" | "error", fn: () => void) => void;
      remove: () => void;
    };
    const scripts: FakeScript[] = [];
    const window: { FAN_CHARTS_MAX: Record<string, object> | undefined } = { FAN_CHARTS_MAX: undefined };
    const document = {
      querySelector(sel: string): FakeScript | null {
        if (sel === 'script[src="/fan-charts-max.js"]') {
          return scripts.find((row) => row.src === "/fan-charts-max.js" && !row.removed) ?? null;
        }
        return null;
      },
      createElement(): FakeScript {
        const node: FakeScript = {
          src: "",
          async: false,
          removed: false,
          listeners: {},
          addEventListener(type, fn) {
            node.listeners[type] = fn;
          },
          remove() {
            node.removed = true;
          },
        };
        return node;
      },
      head: {
        appendChild(node: FakeScript) {
          scripts.push(node);
        },
      },
    };
    let maxLoading: Promise<void> | null = null;
    const charts: Record<string, object> = {};
    function loadMaxCharts(): Promise<void> {
      if (charts["max-360"] && charts["max-720"] && charts["max-1100"]) return Promise.resolve();
      if (maxLoading) return maxLoading;
      maxLoading = new Promise((resolve, reject) => {
        const onReady = () => resolve();
        const onError = (script: FakeScript) => {
          script.remove();
          maxLoading = null;
          reject(new Error("Max fan charts failed to load"));
        };
        const existing = document.querySelector('script[src="/fan-charts-max.js"]');
        if (existing && window.FAN_CHARTS_MAX) {
          onReady();
          return;
        }
        if (existing) existing.remove();
        const script = document.createElement();
        script.src = "/fan-charts-max.js";
        script.async = true;
        script.addEventListener("load", onReady);
        script.addEventListener("error", () => onError(script));
        document.head.appendChild(script);
      });
      return maxLoading;
    }
    const first = loadMaxCharts();
    assert.equal(scripts.length, 1);
    const failed = scripts[0];
    assert.ok(failed);
    failed.listeners.error?.();
    return first.then(
      () => {
        throw new Error("first load should fail");
      },
      async () => {
        assert.equal(failed.removed, true);
        const retry = loadMaxCharts();
        assert.equal(scripts.filter((row) => !row.removed).length, 1);
        assert.notEqual(scripts.find((row) => !row.removed), failed);
        const live = scripts.find((row) => !row.removed);
        assert.ok(live);
        window.FAN_CHARTS_MAX = { "max-360": {}, "max-720": {}, "max-1100": {} };
        live.listeners.load?.();
        await retry;
        assert.equal(scripts.filter((row) => !row.removed).length, 1);
      },
    );
  });
});

describe("series pages match embedded annual and quarterly CPI", () => {
  it("does not compare childcare or FHFA series pages to monthly CPI months", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const childcare = pages.find((page) => page.path === "series/childcare-pce/index.html");
    const fhfa = pages.find((page) => page.path === "series/fhfa-all-transactions/index.html");
    assert.ok(childcare && fhfa);
    assert.equal(childcare.html.includes("October 2025"), false);
    assert.equal(fhfa.html.includes("October 2025"), false);
    const payload = compactBoardData(new Map(series.map((item) => [item.id, item])));
    assert.ok(payload);
    assert.equal(payload.cpiAnnual?.find((row) => row.date === "2025-01-01")?.value, BLS_2025_ANNUAL);
    assert.match(boardScript, /cpiAnnual/);
  });
});

describe("BLS annual averages", () => {
  it("reads official M13 annuals, including 2025 = 321.943, and leaves monthly files monthly", async () => {
    const { parseBlsAnnualAverages } = await import("../src/fetch/parse.ts");
    assert.equal(typeof parseBlsAnnualAverages, "function");
    const rows = parseBlsAnnualAverages(
      [
        "series_id\tyear\tperiod\tvalue\tfootnote_codes",
        "CUUR0000SA0\t2024\tM13\t313.689\t",
        "CUUR0000SA0\t2025\tM01\t319.086\t",
        "CUUR0000SA0\t2025\tM10\t-\tX",
        "CUUR0000SA0\t2025\tM13\t321.943\t",
        "CUUR0000SA0L1E\t2025\tM13\t400.000\t",
      ].join("\n"),
      "CUUR0000SA0",
    );
    assert.deepEqual(
      rows.map((row) => [row.date, row.value]),
      [
        ["2024-01-01", 313.689],
        ["2025-01-01", 321.943],
      ],
    );
  });
});

function xLabelTexts(svg: string): string[] {
  return [...svg.matchAll(/<text class="x-label"[^>]*>([^<]*)<\/text>/g)].map((match) => match[1] ?? "");
}

function xLabelBoxes(svg: string): { left: number; right: number; text: string }[] {
  const labels = [...svg.matchAll(/<text class="x-label" x="([\d.]+)" y="([\d.]+)" text-anchor="(start|middle|end)"[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)];
  return labels.map((match) => {
    const x = Number(match[1]);
    const size = Number(match[4]);
    const text = match[5] ?? "";
    const width = text.length * size * 0.64;
    const anchor = match[3];
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
    return { left, right: left + width, text };
  });
}

describe("long quarterly charts use year ticks on the axis", () => {
  it("does not glue FHFA Max labels into 1975 Q11988 Q1 on a 360 chart", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const fhfa = byId.get("fhfa-all-transactions");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(fhfa && cpi);
    const start = fhfa.observations.find((observation) => observation.value !== null)?.date;
    assert.ok(start);
    const chart = boardCompareChart(fhfa, { ...cpi, title: "Official CPI" }, start, 360, [], BLS_2025_ANNUALS);
    const labels = xLabelTexts(chart.svg);
    assert.ok(labels.length > 1, `expected year ticks, got ${labels.join(", ")}`);
    const joined = labels.join("");
    assert.equal(/Q[1-4]\d{4}/.test(joined), false, `glued ticks: ${joined}`);
    assert.ok(labels.every((label) => /^\d{4}$/.test(label)), `long quarterly ticks should be years: ${labels.join(", ")}`);
    const boxes = xLabelBoxes(chart.svg);
    for (let index = 1; index < boxes.length; index += 1) {
      assert.ok(boxes[index].left >= boxes[index - 1].right + 6, `${boxes[index - 1].text} overlaps ${boxes[index].text}`);
    }
    assert.equal(formatPeriod("2026-07-01", "quarterly"), "2026 Q3");
  });

  it("spaces Price Board quarterly Max ticks as years, not YYYY Qn", () => {
    const yearLabels = boardScript.slice(boardScript.indexOf("function yearLabels"), boardScript.indexOf("function maxGapMonths"));
    assert.ok(yearLabels.includes("function yearLabels"));
    assert.equal(yearLabels.includes("quarterLabel"), false, "long quarterly axis still uses quarterLabel");
    assert.match(yearLabels, /String\(year\)/);
  });
});

describe("headline annual refresh preserves stored years", () => {
  it("keeps stored years the live pull omitted and rejects an empty annual response", async () => {
    const { mergeHeadlineAnnuals } = await import("../src/fetch/cpi.ts");
    assert.equal(typeof mergeHeadlineAnnuals, "function");
    const stored = {
      schema_version: 1 as const,
      id: "cpi-u-headline-annual",
      source_org: "U.S. Bureau of Labor Statistics",
      source_url: "https://download.bls.gov/pub/time.series/cu/cu.data.1.AllItems",
      series_id: "CUUR0000SA0",
      period: "M13",
      units: "Index, 1982–84 = 100",
      last_updated: "2026-01-01",
      method_notes: "stored",
      observations: [
        { date: "1913-01-01", value: 9.9 },
        { date: "2024-01-01", value: 313.689 },
      ],
    };
    const fresh = {
      ...stored,
      last_updated: "2026-12-28",
      method_notes: "fresh",
      observations: [
        { date: "2024-01-01", value: 313.689 },
        { date: "2025-01-01", value: 321.943 },
      ],
    };
    const merged = mergeHeadlineAnnuals(fresh, stored);
    assert.equal(merged.observations.find((row) => row.date === "1913-01-01")?.value, 9.9);
    assert.equal(merged.observations.find((row) => row.date === "2025-01-01")?.value, 321.943);
    const empty = { ...fresh, observations: [] };
    assert.throws(() => mergeHeadlineAnnuals(empty), /empty|no annual|no M13/i);
    const kept = mergeHeadlineAnnuals(empty, stored);
    assert.equal(kept.observations.find((row) => row.date === "1913-01-01")?.value, 9.9);
    assert.equal(kept.observations.length, stored.observations.length);
  });
});

describe("longer history loads only the selected chart", () => {
  it("does not fetch every attached history file when history is on", () => {
    const paint = boardScript.slice(boardScript.indexOf("function paintHost"), boardScript.indexOf("function applyRow"));
    assert.equal(
      /if \(historyOn && row\.history && !historyReady\(row\)\) \{\s*loadHistory\(row\)/.test(paint),
      false,
      "paintHost still loads history for every ticker",
    );
    assert.match(paint, /loadHistory\(/);
    assert.match(paint, /selectedId|board-studio/);
  });
});
