import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agreeOnOverlap,
  buildPublicFredSeries,
  parseBlsSeries,
  parseFredCsv,
  parseFredUpdatedLabel,
  readFredSeriesFacts,
} from "../src/fetch/index.ts";

describe("public source parsers", () => {
  it("keeps a blank FRED cell as null and does not invent months", () => {
    const parsed = parseFredCsv(
      [
        "observation_date,CPIAUCNS",
        "2025-09-01,324.800",
        "2025-10-01,",
        "2025-11-01,324.122",
      ].join("\n"),
    );
    assert.equal(parsed.seriesId, "CPIAUCNS");
    assert.deepEqual(parsed.rows, [
      { date: "2025-09-01", value: 324.8 },
      { date: "2025-10-01", value: null },
      { date: "2025-11-01", value: 324.122 },
    ]);
  });

  it("reads the FRED updated label as an ISO date", () => {
    assert.equal(parseFredUpdatedLabel("Nov 10, 2026"), "2026-11-10");
  });

  it("reads a BLS missing month as null and keeps the footnote", () => {
    const rows = parseBlsSeries({
      seriesID: "CUUR0000SA0",
      data: [
        { year: "2025", period: "M11", periodName: "November", value: "324.122", footnotes: [{}] },
        {
          year: "2025",
          period: "M10",
          periodName: "October",
          value: "-",
          footnotes: [{ code: "X", text: "Data unavailable due to the 2025 lapse in appropriations" }],
        },
        { year: "2025", period: "M13", periodName: "Annual", value: "999.000", footnotes: [{}] },
      ],
    });
    assert.deepEqual(rows, [
      { date: "2025-10-01", value: null, note: "Data unavailable due to the 2025 lapse in appropriations" },
      { date: "2025-11-01", value: 324.122 },
    ]);
  });

  it("reads units, frequency, and the latest observation from a FRED series page", () => {
    const facts = readFredSeriesFacts(fredPage("Index 1982-1984=100", "Seasonally Adjusted", "337.476", "Oct 2026"));
    assert.equal(facts.title, "Consumer Price Index for All Urban Consumers: All Items in U.S. City Average");
    assert.equal(facts.units, "Index 1982-1984=100");
    assert.equal(facts.frequency, "monthly");
    assert.equal(facts.seasonalAdjustment, "Seasonally Adjusted");
    assert.equal(facts.lastUpdated, "2026-11-10");
    assert.equal(facts.sourceOrg, "U.S. Bureau of Labor Statistics");
    assert.equal(facts.latestDate, "2026-10-01");
    assert.equal(facts.latestValue, 337.476);
  });

  it("copies the CSV, keeps a blank month null, and records a skipped month as null", () => {
    const csv = ["observation_date,CPIAUCSL", "2025-08-01,100", "2025-09-01,", "2025-11-01,102"].join("\n");
    const series = buildPublicFredSeries(
      {
        id: "cpi-u-headline-sa",
        title: "Headline CPI-U (SA)",
        section: "cpi",
        seriesId: "CPIAUCSL",
        sourceOrg: "U.S. Bureau of Labor Statistics",
        seasonalAdjustment: "Seasonally Adjusted",
      },
      csv,
      fredPage("Index 1982-1984=100", "Seasonally Adjusted", "102"),
      "2026-12-03",
    );
    assert.equal(series.units, "Index 1982-1984=100");
    assert.equal(series.frequency, "monthly");
    assert.deepEqual(
      series.observations.map((observation) => [observation.date, observation.value, observation.provenance]),
      [
        ["2025-08-01", 100, "source"],
        ["2025-09-01", null, "source"],
        ["2025-10-01", null, "source"],
        ["2025-11-01", 102, "source"],
      ],
    );
  });

  it("refuses a series page whose latest value disagrees with the CSV", () => {
    const csv = ["observation_date,CPIAUCSL", "2025-11-01,102"].join("\n");
    assert.throws(
      () =>
        buildPublicFredSeries(
          {
            id: "cpi-u-headline-sa",
            title: "Headline CPI-U (SA)",
            section: "cpi",
            seriesId: "CPIAUCSL",
            sourceOrg: "U.S. Bureau of Labor Statistics",
            seasonalAdjustment: "Seasonally Adjusted",
          },
          csv,
          fredPage("Index 1982-1984=100", "Seasonally Adjusted", "999"),
          "2026-12-03",
        ),
      /does not match the CSV/,
    );
  });

  it("rejects an overlap where one source has a number and the other has a gap", () => {
    const result = agreeOnOverlap(
      [
        { date: "2025-10-01", value: null },
        { date: "2025-11-01", value: 1 },
      ],
      [{ date: "2025-10-01", value: 1.5 }, { date: "2025-11-01", value: 1 }],
    );
    assert.equal(result.ok, false);
  });
});

function fredPage(units: string, seasonal: string, latestValue: string, latest = "Nov 2025"): string {
  return [
    '<meta property="og:title" content="Consumer Price Index for All Urban Consumers: All Items in U.S. City Average">',
    `<span class="series-meta-value-units">${units}</span>,</div><div class="default-text">${seasonal}</span>`,
    '<span class="series-meta-value-frequency">Monthly</span>',
    '<span class="series-meta-updated-date">Nov 10, 2026</span>',
    `${latest}: <span class="series-meta-observation-value">${latestValue}</span>`,
    '<a class="note-source series-source" href="https://www.bls.gov/">U.S. Bureau of Labor Statistics</a>',
  ].join("\n");
}
