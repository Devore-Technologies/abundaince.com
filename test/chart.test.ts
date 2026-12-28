import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { longRunInflation } from "../src/benchmark.ts";
import { barsToChart, boardCompareChart, boardYearlyChart, LONG_RUN_ID, percentSinceChart, publishedBase, seriesToChart, seriesToSvg } from "../src/chart/index.ts";
import { addMonths } from "../src/schema/index.ts";
import { availableSeries } from "./support.ts";

function span(start: string, end: string, frequency = "monthly") {
  return availableSeries({
    frequency,
    observations: [
      { date: start, value: 10, provenance: "source" },
      { date: end, value: 12, provenance: "source" },
    ],
  });
}

function axisLabels(svg: string): { x: number; y: number; anchor: string; text: string; size: number }[] {
  return [...svg.matchAll(/<text class="x-label" x="([\d.]+)" y="([\d.]+)" text-anchor="(start|middle|end)" fill="[^"]*" font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    anchor: match[3] ?? "middle",
    size: Number(match[4]),
    text: match[5] ?? "",
  }));
}

function axisY(svg: string): number {
  const axis = svg.match(/<line class="x-axis" x1="[\d.]+" y1="([\d.]+)"/);
  assert.ok(axis);
  return Number(axis[1]);
}

function assertNoOverlap(svg: string): void {
  const width = Number(svg.match(/viewBox="0 0 (\d+)/)?.[1]);
  const labels = axisLabels(svg);
  assert.ok(labels.length > 0);
  const boxes = labels.map((label) => {
    const boxWidth = label.text.length * label.size * 0.64;
    const left = label.anchor === "start" ? label.x : label.anchor === "end" ? label.x - boxWidth : label.x - boxWidth / 2;
    return { left, right: left + boxWidth, text: label.text };
  });
  for (const box of boxes) {
    assert.ok(box.left >= 1, box.text);
    assert.ok(box.right <= width - 1, box.text);
  }
  for (let index = 1; index < boxes.length; index += 1) {
    assert.ok(boxes[index].left >= boxes[index - 1].right + 6, `${boxes[index - 1].text} overlaps ${boxes[index].text}`);
  }
}

function moveCount(svg: string): number {
  let count = 0;
  for (const path of svg.matchAll(/<path d="([^"]*)"/g)) {
    count += path[1].match(/M/g)?.length ?? 0;
  }
  count += svg.match(/class="isolated-dot"/g)?.length ?? 0;
  return count;
}

describe("seriesToSvg", () => {
  it("does not connect a line across a missing month", () => {
    const svg = seriesToSvg(availableSeries(), { transform: "level" });
    assert.equal(moveCount(svg), 2);
  });

  it("does not connect observations that skip a month even if the null row was dropped", () => {
    const svg = seriesToSvg(
      availableSeries({
        observations: [
          { date: "2025-09-01", value: 100, provenance: "source" },
          { date: "2025-11-01", value: 102, provenance: "source" },
        ],
      }),
      { transform: "level" },
    );
    assert.equal(moveCount(svg), 2);
  });

  it("computes a 12-month change only when both published values exist", () => {
    const svg = seriesToSvg(
      availableSeries({
        observations: [
          { date: "2024-09-01", value: 100, provenance: "source" },
          { date: "2024-10-01", value: 100, provenance: "source" },
          { date: "2025-09-01", value: 110, provenance: "source" },
          { date: "2025-10-01", value: null, provenance: "source" },
          { date: "2026-09-01", value: 121, provenance: "source" },
          { date: "2026-10-01", value: 130, provenance: "source" },
        ],
      }),
      { transform: "yoy", from: "2025-09-01" },
    );
    assert.match(svg, /Example index: latest plotted value 10 \(September 2026\)/);
    assert.match(svg, /October 2025, October 2026: no published value/);
    assert.equal(svg.includes("latest plotted value 130"), false);
  });

  it("computes a 1-month change only from the adjacent published month", () => {
    const svg = seriesToSvg(
      availableSeries({
        observations: [
          { date: "2025-08-01", value: 100, provenance: "source" },
          { date: "2025-09-01", value: 110, provenance: "source" },
          { date: "2025-10-01", value: null, provenance: "source" },
          { date: "2025-11-01", value: 120, provenance: "source" },
        ],
      }),
      { transform: "mom" },
    );
    assert.match(svg, /latest plotted value 10 \(September 2025\)/);
    assert.match(svg, /August 2025, October 2025, November 2025: no published value/);
    assert.equal(svg.includes("latest plotted value 120"), false);
  });

  it("computes a weekly change from the published value 364 days earlier", () => {
    const svg = seriesToSvg(
      availableSeries({
        frequency: "weekly",
        observations: [
          { date: "2024-01-01", value: 100, provenance: "source" },
          { date: "2024-12-30", value: 110, provenance: "source" },
          { date: "2025-01-06", value: 120, provenance: "source" },
        ],
      }),
      { transform: "yoy" },
    );
    assert.match(svg, /52-week percent change/);
    assert.match(svg, /latest plotted value 10 \(2024-12-30\)/);
    assert.match(svg, /2024-01-01, 2025-01-06: no published value/);
  });

  it("plots a weekly series against a monthly series using the last published week in each month", () => {
    const weekly = availableSeries({
      id: "gasoline",
      title: "Gasoline",
      frequency: "weekly",
      units: "Dollars per Gallon",
      observations: [
        { date: "2024-01-08", value: 8, provenance: "source" },
        { date: "2024-01-29", value: 10, provenance: "source" },
        { date: "2025-01-06", value: 9, provenance: "source" },
        { date: "2025-01-27", value: 12, provenance: "source" },
      ],
    });
    const monthly = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      observations: [
        { date: "2024-01-01", value: 100, provenance: "source" },
        { date: "2025-01-01", value: 110, provenance: "source" },
      ],
    });
    const svg = seriesToSvg([weekly, monthly], { transform: "yoy" });
    assert.match(svg, /last published weekly value in each month/);
    assert.match(svg, /Gasoline: latest plotted value 20 \(January 2025\)/);
    assert.match(svg, /Headline CPI-U: latest plotted value 10 \(January 2025\)/);
  });

  it("plots an irregular series only in months that have a published release", () => {
    const prices = availableSeries({
      id: "llm-price-example",
      title: "Lowest LLM price",
      frequency: "irregular",
      units: "USD per 1M Tokens",
      observations: [
        { date: "2024-03-15", value: 2, provenance: "source" },
        { date: "2025-03-20", value: 1, provenance: "source" },
      ],
    });
    const monthly = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      observations: [
        { date: "2024-03-01", value: 100, provenance: "source" },
        { date: "2024-04-01", value: 101, provenance: "source" },
        { date: "2025-03-01", value: 110, provenance: "source" },
      ],
    });
    const svg = seriesToSvg([prices, monthly], { transform: "yoy" });
    assert.match(svg, /last published value in each month/);
    assert.match(svg, /Lowest LLM price: latest plotted value -50 \(March 2025\)/);
    assert.equal(svg.includes("April 2024"), false);
  });

  it("rebases published values to 100 and leaves gaps null", () => {
    const svg = seriesToSvg(
      availableSeries({
        observations: [
          { date: "2025-09-01", value: 50, provenance: "source" },
          { date: "2025-10-01", value: null, provenance: "source" },
          { date: "2025-11-01", value: 60, provenance: "source" },
        ],
      }),
      { transform: "index100" },
    );
    assert.match(svg, /Indexed to 100/);
    assert.match(svg, /latest plotted value 120 \(November 2025\)/);
    assert.match(svg, /October 2025: no published value/);
    assert.equal(moveCount(svg), 2);
  });

  it("spaces powers of ten evenly on a log scale", () => {
    const chart = seriesToChart(
      availableSeries({
        frequency: "irregular",
        observations: [
          { date: "2022-01-01", value: 1, provenance: "source" },
          { date: "2023-01-01", value: 10, provenance: "source" },
          { date: "2024-01-01", value: 100, provenance: "source" },
        ],
      }),
      { scale: "log", title: "Token price" },
    );
    assert.match(chart.svg, /Log scale/);
    assert.equal(chart.points.length, 3);
    const gap = chart.points[0].y - chart.points[1].y;
    assert.ok(Math.abs(gap - (chart.points[1].y - chart.points[2].y)) < 0.2);
  });

  it("indexes a series from its first published value when earlier rows are null", () => {
    const ratio = availableSeries({
      id: "price-to-income",
      title: "Price to income",
      frequency: "quarterly",
      observations: [
        { date: "1963-01-01", value: null, provenance: "derived" },
        { date: "1966-10-01", value: null, provenance: "derived" },
        { date: "1967-01-01", value: 3, provenance: "derived" },
        { date: "1967-04-01", value: 6, provenance: "derived" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      observations: [
        { date: "1963-01-01", value: 30, provenance: "source" },
        { date: "1966-10-01", value: 33, provenance: "source" },
        { date: "1967-01-01", value: 34, provenance: "source" },
        { date: "1967-04-01", value: 35, provenance: "source" },
      ],
    });
    const chart = seriesToChart([ratio, cpi], {
      transform: "index100",
      from: "1963-01-01",
      overlay: true,
      size: 360,
      title: "Price to income vs Headline CPI-U",
    });
    const item = chart.points.filter((point) => point.seriesIndex === 0);
    assert.ok(item.length >= 2, "price-to-income line should plot published ratios");
    assert.equal(item[0]?.date, "1967-01-01");
    assert.equal(Math.round(item[0]?.value ?? 0), 100);
    assert.equal(Math.round(item[1]?.value ?? 0), 200);
    assert.match(chart.svg, /<path d="M[^"]*L/);
    assert.equal(ratio.observations[0]?.value, null);
  });

  it("starts the stored price-to-income overlay at 1967-Q1 and still keeps 1963 null", async () => {
    const { readFile } = await import("node:fs/promises");
    const { default: path } = await import("node:path");
    const ratio = JSON.parse(await readFile(path.join(process.cwd(), "data/series/price-to-income.json"), "utf8")) as ReturnType<typeof availableSeries>;
    const cpi = JSON.parse(await readFile(path.join(process.cwd(), "data/series/cpi-u-headline.json"), "utf8")) as ReturnType<typeof availableSeries>;
    assert.equal(ratio.observations.find((row) => row.date === "1963-01-01")?.value, null);
    const firstPublished = ratio.observations.find((row) => row.value !== null);
    assert.equal(firstPublished?.date, "1967-01-01");
    for (const size of [360, 720] as const) {
      const chart = seriesToChart([ratio, cpi], {
        transform: "index100",
        from: ratio.observations[0]?.date,
        overlay: true,
        size,
        title: "Price to income vs Headline CPI-U",
      });
      const item = chart.points.filter((point) => point.seriesIndex === 0);
      assert.ok(item.length > 10, `size ${size} drew ${item.length} price-to-income points`);
      assert.equal(item[0]?.date, "1967-01-01");
      assert.equal(Math.round(item[0]?.value ?? 0), 100);
      assert.match(chart.svg, /<path d="M[^"]*L/);
    }
  });

  it("keeps the household income line from crossing the Headline CPI-U label", async () => {
    const { readFile } = await import("node:fs/promises");
    const { default: path } = await import("node:path");
    const income = JSON.parse(await readFile(path.join(process.cwd(), "data/series/household-income.json"), "utf8")) as ReturnType<typeof availableSeries>;
    const cpi = JSON.parse(await readFile(path.join(process.cwd(), "data/series/cpi-u-headline.json"), "utf8")) as ReturnType<typeof availableSeries>;
    const from = income.observations.find((row) => row.value !== null)?.date;
    const chart = seriesToChart([income, { ...cpi, title: "Headline CPI-U" }], {
      transform: "index100",
      from,
      overlay: true,
      fedTarget: "index",
      size: 360,
      title: "Median household income vs Headline CPI-U",
    });
    const labels = [...chart.svg.matchAll(/<text class="line-label" x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
      x: Number(match[1]),
      y: Number(match[2]),
      text: match[3] ?? "",
    }));
    const cpiLabel = labels.find((label) => /Headline CPI-U|CPI/.test(label.text));
    assert.ok(cpiLabel, "CPI line label is missing");
    const axis = chart.svg.match(/<line class="x-axis" x1="[\d.]+" y1="[\d.]+" x2="([\d.]+)"/);
    assert.ok(axis);
    const plotRight = Number(axis[1]);
    assert.ok(cpiLabel.x > plotRight, `CPI label at x=${cpiLabel.x} sits on the plot (right ${plotRight})`);
    const incomePath = [...chart.svg.matchAll(/<path d="([^"]*)" fill="none" stroke="var\(--plot-1\)"/g)].flatMap((match) =>
      [...(match[1] ?? "").matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((pair) => ({ x: Number(pair[1]), y: Number(pair[2]) })),
    );
    assert.ok(incomePath.length > 2);
    const width = cpiLabel.text.length * 12 * 0.64;
    const box = { left: cpiLabel.x, right: cpiLabel.x + width, top: cpiLabel.y - 12, bottom: cpiLabel.y + 4 };
    const crossed = incomePath.some((point) => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom);
    assert.equal(crossed, false, "income line crosses the Headline CPI-U label");
  });

  it("indexes each series to its own base when overlaying CPI", () => {
    const prices = availableSeries({
      id: "eggs",
      title: "Eggs",
      units: "U.S. Dollars",
      observations: [
        { date: "2020-01-01", value: 2, provenance: "source" },
        { date: "2020-02-01", value: 3, provenance: "source" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2020-02-01", value: 110, provenance: "source" },
      ],
    });
    const chart = seriesToChart([prices, cpi], { transform: "index100", from: "2020-01-01", overlay: true });
    assert.match(chart.svg, /own published base/);
    const eggs = chart.points.filter((point) => point.seriesIndex === 0).map((point) => point.value);
    const indexedCpi = chart.points.filter((point) => point.seriesIndex === 1).map((point) => point.value);
    assert.deepEqual(eggs.map((value) => Math.round(value * 10) / 10), [100, 150]);
    assert.deepEqual(indexedCpi.map((value) => Math.round(value * 10) / 10), [100, 110]);
  });

  it("draws lower values to the left and higher values to the right", () => {
    const chart = barsToChart(
      [
        { label: "Eggs", value: 58.8 },
        { label: "Health insurance", value: -22.4 },
      ],
      { title: "Since January 2020" },
    );
    assert.match(chart.svg, /Eggs/);
    assert.match(chart.svg, /\+58\.8%/);
    assert.match(chart.svg, /−22\.4%/);
    assert.equal(chart.points.length, 2);
    assert.ok(chart.points[1].x < chart.points[0].x);
  });

  it("draws 360 and 720 layouts with 12px text and keeps the title out of the svg", () => {
    for (const size of [360, 720] as const) {
      const chart = seriesToChart(span("2020-01-01", "2026-10-01"), { title: "Household", size });
      assert.match(chart.svg, new RegExp(`viewBox="0 0 ${size} `));
      assert.match(chart.svg, /font-size="12"/);
      assert.equal(/<text[^>]*font-size="22"/.test(chart.svg), false);
      assert.equal(chart.title, "Household");
      assert.equal(chart.legend.length, 1);
      assertNoOverlap(chart.svg);
      const labels = axisLabels(chart.svg);
      assert.ok(labels.every((label) => label.size >= 12));
    }
  });

  it("labels a multi-year axis with years and keeps the labels apart", () => {
    const chart = seriesToChart(span("2020-01-01", "2026-10-01"), { title: "Household" });
    const labels = axisLabels(chart.svg);
    assert.deepEqual(labels.map((label) => label.text), ["2020", "2021", "2022", "2023", "2024", "2025", "2026"]);
    assertNoOverlap(chart.svg);
    assert.ok(labels.every((label) => label.y > axisY(chart.svg)));
    assert.match(chart.svg, /Horizontal axis: 2020, 2021, 2022, 2023, 2024, 2025, 2026/);
  });

  it("uses month-and-year ticks on a short range", () => {
    const chart = seriesToChart(span("2024-01-01", "2024-06-01"), { compact: true });
    const labels = axisLabels(chart.svg);
    assert.ok(labels.some((label) => label.text === "Jan 2024"));
    assert.ok(labels.every((label) => /^[A-Z][a-z]{2} \d{4}$/.test(label.text)));
    assertNoOverlap(chart.svg);
  });

  it("keeps year ticks inside a small multiple and a long history", () => {
    const compact = seriesToChart(span("2020-01-01", "2026-10-01"), { compact: true });
    const history = seriesToChart(span("1913-01-01", "2026-10-01"));
    for (const chart of [compact, history]) {
      const labels = axisLabels(chart.svg);
      assert.ok(labels.length >= 2);
      assert.ok(labels.every((label) => /^\d{4}$/.test(label.text)));
      assert.equal(labels[0]?.text.startsWith("19") || labels[0]?.text.startsWith("20"), true);
      assertNoOverlap(chart.svg);
      const note = chart.svg.match(/<text class="axis-note"[^>]* y="([\d.]+)"/);
      assert.ok(note);
      assert.ok(labels.every((label) => label.y <= Number(note[1]) - 12));
    }
    assert.ok(axisLabels(compact.svg).some((label) => label.text === "2020"));
    assert.ok(axisLabels(compact.svg).some((label) => label.text === "2026"));
  });

  it("labels an irregular token-price range with the years it covers", () => {
    const chart = seriesToChart(
      span("2021-11-20", "2024-10-03", "irregular"),
      { scale: "log", title: "Token price" },
    );
    assert.deepEqual(axisLabels(chart.svg).map((label) => label.text), ["2022", "2023", "2024"]);
    assertNoOverlap(chart.svg);
  });

  it("refuses a later month when the requested base month is missing", () => {
    const series = availableSeries({
      observations: [
        { date: "2020-01-01", value: null, provenance: "source" },
        { date: "2020-02-01", value: 10, provenance: "source" },
      ],
    });
    assert.equal(publishedBase(series, "2020-01-01"), null);
    const weekly = availableSeries({
      frequency: "weekly",
      observations: [
        { date: "2020-01-06", value: 2, provenance: "source" },
        { date: "2020-01-27", value: 4, provenance: "source" },
        { date: "2020-02-03", value: 5, provenance: "source" },
      ],
    });
    assert.deepEqual(publishedBase(weekly, "2020-01-01"), { date: "2020-01-27", value: 4 });
  });

  it("draws percent change since January 2020 and leaves a missing month as a gap", () => {
    const observations = [];
    let date = "2020-01-01";
    while (date <= "2026-11-01") {
      observations.push({
        date,
        value: date === "2025-10-01" ? null : 100 + (Number(date.slice(0, 4)) - 2020),
        provenance: "source" as const,
      });
      date = addMonths(date, 1);
    }
    const item = availableSeries({ id: "eggs", title: "Eggs", units: "U.S. Dollars", observations });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      observations: observations.map((observation) => ({ ...observation, value: observation.value === null ? null : 200 })),
    });
    const chart = percentSinceChart(item, cpi);
    assert.deepEqual(axisLabels(chart.svg).map((label) => label.text), ["2020", "2021", "2022", "2023", "2024", "2025", "2026"]);
    assertNoOverlap(chart.svg);
    assert.match(chart.svg, /October 2025: no published value/);
    assert.match(chart.svg, /var\(--plot-2\)/);
    assert.match(chart.svg, /stroke-dasharray="6 4"/);
    assert.match(chart.svg, /class="zero"/);
    const itemPaths = [...chart.svg.matchAll(/<path d="([^"]*)" fill="none" stroke="var\(--plot-1\)"/g)];
    assert.equal(itemPaths.length, 2);
    const october = chart.points.find((point) => point.date === "2025-10-01" && !point.reference);
    assert.equal(october, undefined);
    const march = chart.points.find((point) => point.date === "2023-03-01" && !point.reference);
    assert.ok(march);
    assert.equal(march.raw, 103);
    assert.equal(march.cpiPercent, 0);
    assert.equal(chart.points[0]?.value, 0);
  });

  it("plots weekly points instead of a monthly average", () => {
    const item = availableSeries({
      id: "gasoline",
      title: "Gasoline",
      frequency: "weekly",
      units: "Dollars per gallon",
      observations: [
        { date: "2020-01-06", value: 2, provenance: "source" },
        { date: "2020-01-13", value: 2.1, provenance: "source" },
        { date: "2020-01-20", value: 2.2, provenance: "source" },
        { date: "2020-01-27", value: 2.4, provenance: "source" },
        { date: "2020-02-03", value: 2.5, provenance: "source" },
        { date: "2020-02-10", value: null, provenance: "source" },
        { date: "2020-02-17", value: 2.8, provenance: "source" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI-U",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2020-02-01", value: null, provenance: "source" },
        { date: "2020-03-01", value: 110, provenance: "source" },
      ],
    });
    const chart = percentSinceChart(item, cpi);
    assert.match(chart.svg, /not a monthly average/);
    assert.deepEqual(chart.points.filter((point) => !point.reference).map((point) => point.date), ["2020-01-27", "2020-02-03", "2020-02-17"]);
    assert.equal(chart.points[0]?.raw, 2.4);
    assert.equal(chart.points[0]?.cpiPercent, 0);
    assert.equal(chart.points[1]?.cpiPercent, null);
    assert.match(chart.svg, /class="isolated-dot"|<path d="M/);
  });

  it("fails if two series on one chart are below 3:1 contrast", () => {
    const css = readFileSync(new URL("../src/templates/site.css", import.meta.url), "utf8");
    const blocks = [
      css.match(/:root \{([^}]+)\}/)?.[1] ?? "",
      css.match(/html\[data-theme="dark"\] \{([^}]+)\}/)?.[1] ?? "",
    ];
    assert.ok(blocks[0] && blocks[1]);
    for (const block of blocks) {
      const one = block.match(/--line-1:\s*(#[0-9a-fA-F]{6})/)?.[1];
      const two = block.match(/--line-2:\s*(#[0-9a-fA-F]{6})/)?.[1];
      assert.ok(one && two);
      const score = contrast(one, two);
      assert.ok(score >= 3, `${one} vs ${two} is ${score.toFixed(2)}`);
    }
    const left = availableSeries({
      id: "eggs",
      title: "Eggs",
      observations: [
        { date: "2025-09-01", value: 100, provenance: "source" },
        { date: "2025-10-01", value: 101, provenance: "source" },
        { date: "2025-11-01", value: 102, provenance: "source" },
      ],
    });
    const right = availableSeries({
      id: "cpi-u-headline",
      title: "Headline CPI",
      observations: [
        { date: "2025-09-01", value: 100, provenance: "source" },
        { date: "2025-10-01", value: 101, provenance: "source" },
        { date: "2025-11-01", value: 102, provenance: "source" },
      ],
    });
    const chart = seriesToChart([left, right], { title: "Eggs and CPI", size: 720 });
    assert.match(chart.svg, /stroke="var\(--line-1\)"/);
    assert.match(chart.svg, /stroke="var\(--line-2\)"/);
    assert.match(chart.svg, /stroke-dasharray="6 4"/);
    assert.match(chart.svg, /class="line-label"/);
    assert.equal(chart.svg.includes("chart-legend"), false);
  });

  it("draws a Fed 2% reference path on a percent chart and names every line", () => {
    const observations = [];
    let date = "2020-01-01";
    while (date <= "2021-01-01") {
      observations.push({ date, value: 100, provenance: "source" as const });
      date = addMonths(date, 1);
    }
    const item = availableSeries({ id: "beef", title: "Ground beef", units: "U.S. Dollars", observations });
    const cpi = availableSeries({ id: "cpi-u-headline", title: "Headline CPI-U", observations });
    const chart = percentSinceChart(item, cpi);
    const fed = chart.points.filter((point) => point.reference);
    const start = fed.find((point) => point.date === "2020-01-01");
    const year = fed.find((point) => point.date === "2021-01-01");
    assert.ok(start && year);
    assert.ok(Math.abs(start.value) < 1e-9);
    assert.ok(Math.abs(year.value - 2) < 1e-9);
    assert.match(start.note ?? "", /Reference path, not data/);
    assert.match(chart.svg, /stroke="var\(--ref\)"/);
    assert.match(chart.svg, /stroke-dasharray="14 6"/);
    assert.ok(chart.legend.some((item) => item.label === "Ground beef" && item.dash === "" && item.dots === false));
    assert.ok(chart.legend.some((item) => item.label === "All prices (headline CPI)" && item.dash === "6 4"));
    assert.ok(chart.legend.some((item) => item.label === "Fed 2% target" && item.dash === "14 6"));
    assert.ok(chart.legend.some((item) => item.label === "0% = Jan 2020 price" && item.dash === "3 4"));
  });

  it("compounds the Fed target from 100 on an indexed chart", () => {
    const observations = [
      { date: "2020-01-01", value: 50, provenance: "source" as const },
      { date: "2021-01-01", value: 60, provenance: "source" as const },
    ];
    const prices = availableSeries({ id: "eggs", title: "Eggs", observations });
    const cpi = availableSeries({ id: "cpi-u-headline", title: "Headline CPI-U", observations });
    const chart = seriesToChart([prices, cpi], {
      transform: "index100",
      from: "2020-01-01",
      overlay: true,
      fedTarget: "index",
    });
    const fed = chart.points.filter((point) => point.reference);
    const start = fed.find((point) => point.date === "2020-01-01");
    const year = fed.find((point) => point.date === "2021-01-01");
    assert.ok(start && year);
    assert.ok(Math.abs(start.value - 100) < 1e-6);
    assert.ok(Math.abs(year.value - 102) < 1e-6);
    assert.equal(chart.legend.some((item) => item.label === "Fed 2% target"), true);
  });

  it("compounds a computed long-run rate and labels an exact 3 percent average as 3% a year", () => {
    const observations = [
      { date: "1913-12-01", value: 100, provenance: "source" as const },
      { date: "2013-12-01", value: 100 * 1.03 ** 100, provenance: "source" as const },
      { date: "2020-01-01", value: 50, provenance: "source" as const },
      { date: "2021-01-01", value: 60, provenance: "source" as const },
    ];
    const cpi = availableSeries({ id: "cpi-u-headline", title: "Headline CPI-U", observations });
    const run = longRunInflation(cpi);
    assert.ok(run);
    assert.equal(run.label, "3% a year");
    assert.equal(run.usedRate, 0.03);
    assert.equal(run.startYear, 1913);
    assert.equal(run.endYear, 2013);
    assert.match(run.about, /about the U\.S\. long-run average \(1913 to 2013, computed from BLS CPI\)/);
    assert.equal(/target/i.test(`${run.label} ${run.about} ${run.note}`), false);
    const item = availableSeries({ id: "eggs", title: "Eggs", observations: observations.slice(2) });
    const chart = percentSinceChart(item, cpi);
    const start = chart.points.find((point) => point.seriesId === LONG_RUN_ID && point.date === "2020-01-01");
    const year = chart.points.find((point) => point.seriesId === LONG_RUN_ID && point.date === "2021-01-01");
    assert.ok(start && year);
    assert.ok(Math.abs(start.value) < 1e-9);
    assert.ok(Math.abs(year.value - 3) < 1e-6);
    assert.match(year.note ?? "", /Reference path, not data/);
    assert.equal(/target/i.test(year.note ?? ""), false);
    const legend = chart.legend.find((entry) => entry.label === "3% a year");
    assert.ok(legend);
    assert.equal(legend.dash, "10 3 2 3");
    assert.equal(legend.color, "var(--bench)");
    assert.match(chart.svg, /stroke="var\(--bench\)"/);
    assert.match(chart.svg, /stroke-dasharray="10 3 2 3"/);
  });

  it("keeps the reference color at least 3:1 from the other lines on its chart", () => {
    const css = readFileSync(new URL("../src/templates/site.css", import.meta.url), "utf8");
    const blocks = [
      css.match(/:root \{([^}]+)\}/)?.[1] ?? "",
      css.match(/html\[data-theme="dark"\] \{([^}]+)\}/)?.[1] ?? "",
    ];
    assert.ok(blocks[0] && blocks[1]);
    for (const block of blocks) {
      const colors = ["--plot-1", "--plot-2", "--ref"].map((token) => block.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`))?.[1]);
      assert.ok(colors.every((color) => color));
      for (let i = 0; i < colors.length; i += 1) {
        for (let j = i + 1; j < colors.length; j += 1) {
          const score = contrast(colors[i] ?? "", colors[j] ?? "");
          assert.ok(score >= 3, `${colors[i]} vs ${colors[j]} is ${score.toFixed(2)}`);
        }
      }
      const bench = block.match(/--bench:\s*(#[0-9a-fA-F]{6})/)?.[1];
      assert.ok(bench);
      assert.ok(contrast(bench, colors[0] ?? "") >= 3, `${bench} vs ${colors[0]} is ${contrast(bench, colors[0] ?? "").toFixed(2)}`);
      assert.ok(contrast(bench, colors[1] ?? "") >= 3, `${bench} vs ${colors[1]} is ${contrast(bench, colors[1] ?? "").toFixed(2)}`);
    }
  });
});

describe("board studio charts", () => {
  it("names the last point Beef +74.0% instead of the raw series title", () => {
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
        { date: "2026-10-01", value: 130.3, provenance: "source" },
      ],
    });
    const svg = boardCompareChart(item, cpi, "2020-01-01", 360).svg;
    assert.match(svg, /class="line-label"[^>]*>Beef \+74\.0%/);
    assert.match(svg, /class="line-label"[^>]*>CPI \+30\.3%/);
    assert.equal(/class="line-label"[^>]*>Ground beef</.test(svg), false);
  });

  it("groups item vs CPI bars and marks a partial year as 2026*", () => {
    const chart = boardYearlyChart([
      { year: 2025, label: "2025", shortLabel: "2025", partial: false, item: 4.2, cpi: 2.1 },
      { year: 2026, label: "2026 YTD (partial)", shortLabel: "2026*", partial: true, item: 1.5, cpi: 0.8 },
    ], 360, "test", "Beef");
    assert.match(chart.svg, />2026\*</);
    assert.match(chart.svg, /yoy-bar item up/);
    assert.match(chart.svg, /yoy-bar cpi/);
    assert.equal(chart.svg.includes("(partial)"), false);
    assert.ok(chart.legend.some((item) => item.label === "Beef"));
    assert.ok(chart.legend.some((item) => item.label === "Official CPI"));
  });

  it("thins By year x-axis ticks and colliding bar labels on long history at phone width", () => {
    const health = yearlyFixture(2006, 2026, true);
    const cars = yearlyFixture(1947, 2026, true);
    const since2020 = yearlyFixture(2020, 2026, true);
    assert.equal(health.length, 21);
    assert.equal(cars.length, 80);
    assert.equal(since2020.length, 7);

    const phoneHealth = boardYearlyChart(health, 360, "health-360", "Health insurance");
    const phoneCars = boardYearlyChart(cars, 360, "cars-360", "Car insurance");
    const phoneShort = boardYearlyChart(since2020, 360, "short-360", "Health insurance");
    const wideHealth = boardYearlyChart(health, 720, "health-720", "Health insurance");

    assertYearTicksReadable(phoneHealth.svg, { min: 4, max: 8, first: "2006", last: "2026*" });
    assertYearTicksReadable(phoneCars.svg, { min: 4, max: 8, first: "1947", last: "2026*" });
    assertYearTicksReadable(wideHealth.svg, { min: 6, max: 12, first: "2006", last: "2026*" });
    assertNoOverlap(phoneHealth.svg);
    assertNoOverlap(phoneCars.svg);
    assertNoOverlap(wideHealth.svg);
    assertNoOverlap(phoneShort.svg);
    assert.equal(axisLabels(phoneShort.svg).length, 7);

    const shortValues = valueLabels(phoneShort.svg);
    assert.equal(shortValues.length, 7, "Since 2020 keeps a percent on every bar");
    assertNoValueOverlap(phoneShort.svg);
    assert.equal(valueLabels(phoneHealth.svg).length, 0, "dense Max omits per-bar percents");
    assert.equal(valueLabels(phoneCars.svg).length, 0, "dense Max omits per-bar percents");
    assert.equal(valueLabels(wideHealth.svg).length, 0, "dense Max omits per-bar percents");
  });

  it("keeps every Since 2020 bar percent when some years are three digits", () => {
    const items = [20.7, 8.3, 11.2, 137.7, -41.0, 6.4, 8.8];
    const bars = items.map((item, index) => {
      const year = 2020 + index;
      const partial = year === 2026;
      return {
        year,
        label: partial ? `${year} YTD (partial)` : String(year),
        shortLabel: partial ? `${year}*` : String(year),
        partial,
        item,
        cpi: 2.1,
      };
    });
    const chart = boardYearlyChart(bars, 360, "eggs-360", "Eggs");
    const labels = valueLabels(chart.svg);
    assert.equal(labels.length, 7, "Since 2020 keeps a percent on every bar");
    assert.ok(labels.some((label) => label.text === "+137.7%"));
    assert.ok(labels.some((label) => label.text === "−41.0%"));
    assertNoValueOverlap(chart.svg);
    assert.equal(axisLabels(chart.svg).length, 7);
  });
});

function yearlyFixture(first: number, last: number, partialLast: boolean) {
  const bars = [];
  for (let year = first; year <= last; year += 1) {
    const partial = partialLast && year === last;
    const item = year === last ? 8.8 : year % 5 === 0 ? -3.5 : 6.4;
    bars.push({
      year,
      label: partial ? `${year} YTD (partial)` : String(year),
      shortLabel: partial ? `${year}*` : String(year),
      partial,
      item,
      cpi: 2.1,
    });
  }
  return bars;
}

function valueLabels(svg: string): { x: number; y: number; text: string; size: number; anchor: string }[] {
  return [...svg.matchAll(/<text class="yoy-value" x="([\d.]+)" y="([\d.]+)" text-anchor="(start|middle|end)"[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    anchor: match[3] ?? "middle",
    size: Number(match[4]),
    text: match[5] ?? "",
  }));
}

function assertNoValueOverlap(svg: string): void {
  const labels = valueLabels(svg).slice().sort((left, right) => left.x - right.x);
  const boxes = labels.map((label) => {
    const boxWidth = label.text.length * label.size * 0.64;
    if (label.anchor === "start") return { left: label.x, right: label.x + boxWidth, text: label.text };
    if (label.anchor === "end") return { left: label.x - boxWidth, right: label.x, text: label.text };
    return { left: label.x - boxWidth / 2, right: label.x + boxWidth / 2, text: label.text };
  });
  for (let index = 1; index < boxes.length; index += 1) {
    assert.ok(boxes[index].left >= boxes[index - 1].right + 2, `${boxes[index - 1].text} overlaps ${boxes[index].text}`);
  }
}

function assertYearTicksReadable(svg: string, spec: { min: number; max: number; first: string; last: string }): void {
  const labels = axisLabels(svg);
  const texts = labels.map((label) => label.text);
  assert.ok(labels.length >= spec.min, `too few year ticks: ${texts.join(",")}`);
  assert.ok(labels.length <= spec.max, `too many year ticks: ${texts.join(",")}`);
  assert.equal(texts[0], spec.first);
  assert.equal(texts.at(-1), spec.last);
  assert.ok(labels.every((label) => /^\d{4}\*?$/.test(label.text)));
  assert.equal(texts.join("").includes("2006007"), false, `colliding year ticks ${texts.join(",")}`);
}

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16);
    const channel = (part: number) => {
      const s = part / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel((value >> 16) & 255) + 0.7152 * channel((value >> 8) & 255) + 0.0722 * channel(value & 255);
  };
  const hi = Math.max(lum(a), lum(b));
  const lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
}
