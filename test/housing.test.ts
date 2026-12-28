import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { monthlyPrincipalAndInterest, mortgagePayment, priceToIncome } from "../src/fetch/index.ts";
import { availableSeries } from "./support.ts";

describe("derived housing lines", () => {
  it("uses the standard 30-year payment on 80 percent of the price", () => {
    assert.equal(monthlyPrincipalAndInterest(250_000, 6), 1199.1010503055138);
    assert.equal(monthlyPrincipalAndInterest(120_000, 0), 120_000 * 0.8 / 360);
  });

  it("uses the last published weekly rate in the month and does not carry it forward", () => {
    const price = availableSeries({
      id: "new-home-price",
      frequency: "monthly",
      series_id: "MSPNHSUS",
      source_org: "U.S. Census Bureau",
      source_url: "https://fred.stlouisfed.org/series/MSPNHSUS",
      observations: [
        { date: "2024-01-01", value: 250_000, provenance: "source" },
        { date: "2024-02-01", value: 250_000, provenance: "source" },
        { date: "2024-03-01", value: null, provenance: "source" },
      ],
    });
    const rate = availableSeries({
      id: "mortgage-rate",
      frequency: "weekly",
      series_id: "MORTGAGE30US",
      source_org: "Freddie Mac",
      observations: [
        { date: "2024-01-08", value: 6, provenance: "source" },
        { date: "2024-01-29", value: 7, provenance: "source" },
        { date: "2024-03-04", value: 6, provenance: "source" },
      ],
    });
    const series = mortgagePayment(price, rate);
    assert.equal(series.derived, true);
    assert.equal(series.observations[0]?.value, monthlyPrincipalAndInterest(250_000, 7));
    assert.equal(series.observations[1]?.value, null);
    assert.equal(series.observations[2]?.value, null);
    assert.equal(series.observations.every((observation) => observation.provenance === "derived"), true);
    assert.match(series.method_notes, /not carried into a later month/);
  });

  it("divides a quarterly new-home price by the same year's income only", () => {
    const price = availableSeries({
      id: "new-home-price-quarterly",
      frequency: "quarterly",
      series_id: "MSPUS",
      source_org: "U.S. Census Bureau",
      observations: [
        { date: "2023-10-01", value: 280_000, provenance: "source" },
        { date: "2024-01-01", value: 300_000, provenance: "source" },
        { date: "2024-07-01", value: null, provenance: "source" },
        { date: "2025-01-01", value: 320_000, provenance: "source" },
      ],
    });
    const income = availableSeries({
      id: "household-income",
      frequency: "annual",
      series_id: "MEHOINUSA646N",
      observations: [
        { date: "2023-01-01", value: null, provenance: "source" },
        { date: "2024-01-01", value: 75_000, provenance: "source" },
      ],
    });
    const series = priceToIncome(price, income);
    assert.deepEqual(
      series.observations.map((observation) => observation.value),
      [null, 4, null, null],
    );
    assert.match(series.description, /Derived/);
    assert.match(series.method_notes, /another year is not used/);
    assert.match(series.method_notes, /1967–1983/);
  });
});
