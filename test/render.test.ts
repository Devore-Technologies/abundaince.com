import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderSeriesCard } from "../src/templates/index.ts";
import { availableSeries } from "./support.ts";

describe("renderSeriesCard", () => {
  it("renders an explicit missing card and no chart", () => {
    const html = renderSeriesCard(
      availableSeries({
        status: "missing",
        title: "Eggs",
        description: "Retail price of eggs.",
        source_org: "",
        source_url: "",
        series_id: "",
        units: "",
        frequency: "",
        last_updated: "",
        method_notes: "",
        observations: [],
      }),
    );
    assert.match(html, /Series not available yet/);
    assert.equal(html.includes("<svg"), false);
    assert.equal(html.includes("<path"), false);
  });

  it("prints source, units, and last updated on a chart", () => {
    const html = renderSeriesCard(availableSeries());
    assert.match(html, /<svg/);
    assert.match(html, /Source: <a href="https:\/\/example.com\/series\/example-index">Example Statistical Agency<\/a>/);
    assert.match(html, /Units: Index/);
    assert.match(html, /Frequency: monthly/);
    assert.match(html, /Last updated: <span class="nowrap">2026-11-10<\/span>/);
    assert.match(html, /not published/);
    assert.equal(html.includes(">0<"), false);
  });

  it("flags an AI-attribution series as an estimate and shows the method", () => {
    const html = renderSeriesCard(
      availableSeries({
        section: "ai-deflation",
        title: "LLM tokens",
        ai_attribution: true,
        estimate: true,
        units: "USD per million tokens",
        method_notes: "Median posted API price across three vendors.",
      }),
    );
    assert.match(html, /Estimate/);
    assert.match(html, /Median posted API price across three vendors\./);
    assert.match(html, /type="application\/json" class="chart-data"/);
    assert.match(html, /<details class="notes">/);
    assert.match(html, /<details class="data">/);
  });

  it("escapes titles instead of interpreting them as markup", () => {
    const html = renderSeriesCard(
      availableSeries({
        title: "<script>alert(1)</script>",
        status: "missing",
        source_org: "",
        source_url: "",
        series_id: "",
        units: "",
        frequency: "",
        last_updated: "",
        method_notes: "",
        observations: [],
      }),
    );
    assert.equal(html.includes("<script>"), false);
    assert.match(html, /&lt;script&gt;/);
  });
});
