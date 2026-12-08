import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { barsToChart, publishedBase, seriesToChart, seriesToSvg } from "../src/chart/index.ts";
import { availableSeries } from "./support.ts";

function moveCount(svg: string): number {
  let count = 0;
  for (const path of svg.matchAll(/<path d="([^"]*)"/g)) {
    count += path[1].match(/M/g)?.length ?? 0;
  }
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
    assert.match(svg, /Blank: October 2025, October 2026/);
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
    assert.match(svg, /Blank: August 2025, October 2025, November 2025/);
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
    assert.match(svg, /Blank: 2024-01-01, 2025-01-06/);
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
    assert.match(svg, /Blank: October 2025/);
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
});
