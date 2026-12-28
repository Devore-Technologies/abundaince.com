import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import {
  allRacesCurrentDollarRows,
  censusRowsBefore,
  extendHouseholdIncome,
  footnoteTextFor,
  parseCensusFootnotesHtml,
  parseYearLabel,
  priceToIncome,
} from "../src/fetch/index.ts";
import { availableSeries } from "./support.ts";

const H5_1967_1983: Readonly<Record<number, number>> = {
  1967: 7143,
  1968: 7743,
  1969: 8389,
  1970: 8734,
  1971: 9028,
  1972: 9697,
  1973: 10510,
  1974: 11200,
  1975: 11800,
  1976: 12690,
  1977: 13570,
  1978: 15060,
  1979: 16460,
  1980: 17710,
  1981: 19070,
  1982: 20170,
  1983: 20890,
};

describe("Census H-5 current-dollar median", () => {
  it("parses year labels and All Races current-dollar rows without averaging dual years", () => {
    assert.deepEqual(parseYearLabel("1967 (12)"), { year: 1967, footnoteIds: [12] });
    assert.deepEqual(parseYearLabel("1974 (16)(15)"), { year: 1974, footnoteIds: [16, 15] });
    const rows = allRacesCurrentDollarRows([
      { r: 1, A: "All Races" },
      { r: 2, A: "Race, Hispanic origin, and year" },
      { r: 3, A: "1967 (12)", C: "7143" },
      { r: 4, A: "1983", C: "20890" },
      { r: 4, A: "2013 (39)", C: "51939" },
      { r: 5, A: "2013", C: "53590" },
      { r: 6, A: "White" },
      { r: 7, A: "1967", C: "999999" },
    ]);
    assert.equal(rows[0]?.value, 7143);
    assert.equal(rows.filter((row) => row.year === 2013).length, 2);
    assert.throws(() => censusRowsBefore(rows, 2014));
    const extra = censusRowsBefore(rows, 1984);
    assert.deepEqual(
      extra.map((row) => [row.date, row.value]),
      [
        ["1967-01-01", 7143],
        ["1983-01-01", 20890],
      ],
    );
  });

  it("keeps Census footnote text on the backfilled years", () => {
    const html = `<table><tr><td>12/</td><td>Implementation of a new CPS ASEC processing system.</td></tr></table>`;
    const footnotes = parseCensusFootnotesHtml(html);
    assert.equal(footnotes.get(12), "Implementation of a new CPS ASEC processing system.");
    const notes = footnoteTextFor([12, 18], footnotes);
    assert.match(notes[0] ?? "", /new CPS ASEC processing system/);
    assert.match(notes[1] ?? "", /1980 Census-based population controls/);
  });
});

describe("household income and price-to-income backfill", () => {
  it("prepends Census H-5 years before FRED and keeps them when Census is missing", () => {
    const fred = availableSeries({
      id: "household-income",
      title: "Median household income",
      section: "housing",
      series_id: "MEHOINUSA646N",
      source_org: "U.S. Census Bureau",
      source_url: "https://fred.stlouisfed.org/series/MEHOINUSA646N",
      units: "Current Dollars",
      frequency: "annual",
      observations: [
        { date: "1984-01-01", value: 22420, provenance: "source" },
        { date: "1985-01-01", value: 23620, provenance: "source" },
      ],
    });
    const census = {
      rows: Object.entries(H5_1967_1983).map(([year, value]) => ({
        year: Number(year),
        date: `${year}-01-01`,
        value,
        footnoteIds: year === "1967" ? [12] : [],
        yearLabel: year === "1967" ? "1967 (12)" : year,
      })),
      footnotes: new Map([[12, "Implementation of a new CPS ASEC processing system."]]),
      lastUpdated: "2026-09-16",
    };
    const extended = extendHouseholdIncome(fred, census, undefined, "2026-12-28");
    assert.equal(extended.observations[0]?.date, "1967-01-01");
    assert.equal(extended.observations[0]?.value, 7143);
    assert.equal(extended.observations.find((row) => row.date === "1984-01-01")?.value, 22420);
    assert.match(extended.source_url, /census\.gov/);
    assert.match(extended.method_notes, /H-5/);
    assert.match(extended.method_notes, /new CPS ASEC processing system/);
    assert.match(extended.method_notes, /not an average/);
    const storedOnly = extendHouseholdIncome(fred, undefined, extended, "2026-12-28");
    assert.equal(storedOnly.observations.find((row) => row.date === "1967-01-01")?.value, 7143);
    assert.match(storedOnly.method_notes, /stored Census/);
    const laterFred = availableSeries({
      ...fred,
      observations: [
        { date: "1984-01-01", value: 22421, provenance: "source" },
        { date: "1985-01-01", value: 23620, provenance: "source" },
      ],
    });
    const refreshed = extendHouseholdIncome(laterFred, undefined, extended, "2026-12-29");
    assert.equal(refreshed.observations.find((row) => row.date === "1967-01-01")?.value, 7143);
    assert.equal(refreshed.observations.find((row) => row.date === "1984-01-01")?.value, 22421);
  });

  it("keeps stored early years and footnotes when Census returns only part of 1967–1983", () => {
    const fred = availableSeries({
      id: "household-income",
      title: "Median household income",
      section: "housing",
      series_id: "MEHOINUSA646N",
      source_org: "U.S. Census Bureau",
      last_updated: "2026-12-10",
      observations: [
        { date: "1984-01-01", value: 22420, provenance: "source" },
      ],
    });
    const stored = availableSeries({
      ...fred,
      last_updated: "2026-12-10",
      observations: [
        { date: "1967-01-01", value: 7143, provenance: "source", note: "Census H-5 footnote (12)" },
        { date: "1968-01-01", value: 7743, provenance: "source" },
        { date: "1984-01-01", value: 22420, provenance: "source" },
      ],
      method_notes: "stored Census table H-5 current-dollar medians. (12) Implementation of a new CPS ASEC processing system.",
    });
    const partial = {
      rows: [{ year: 1968, date: "1968-01-01", value: 7743, footnoteIds: [] as number[], yearLabel: "1968" }],
      footnotes: new Map<number, string>(),
      lastUpdated: "2026-09-16",
    };
    const merged = extendHouseholdIncome(fred, partial, stored, "2026-12-28");
    assert.equal(merged.observations.find((row) => row.date === "1967-01-01")?.value, 7143);
    assert.equal(merged.observations.find((row) => row.date === "1967-01-01")?.note, "Census H-5 footnote (12)");
    assert.equal(merged.observations.find((row) => row.date === "1968-01-01")?.value, 7743);
    assert.match(merged.method_notes, /H-5/);
    assert.match(merged.method_notes, /new CPS ASEC processing system/);
    assert.equal(merged.last_updated, "2026-12-10");
  });

  it("extends price-to-income to 1967 from published Census home prices and leaves earlier quarters null", () => {
    const income = availableSeries({
      id: "household-income",
      frequency: "annual",
      series_id: "MEHOINUSA646N",
      observations: [
        { date: "1967-01-01", value: 7143, provenance: "source" },
        { date: "1984-01-01", value: 22420, provenance: "source" },
      ],
    });
    const price = availableSeries({
      id: "new-home-price-quarterly",
      frequency: "quarterly",
      series_id: "MSPUS",
      source_org: "U.S. Census Bureau",
      observations: [
        { date: "1963-01-01", value: 17800, provenance: "source" },
        { date: "1967-01-01", value: 22300, provenance: "source" },
        { date: "1984-01-01", value: 78200, provenance: "source" },
      ],
    });
    const series = priceToIncome(price, income);
    assert.equal(series.observations[0]?.value, null);
    assert.equal(series.observations[1]?.value, 22300 / 7143);
    assert.equal(series.observations[2]?.value, 78200 / 22420);
    assert.match(series.method_notes, /1967–1983/);
  });

  it("keeps the committed 1967–1983 Census values on the stored series", async () => {
    const income = JSON.parse(await readFile(path.join(process.cwd(), "data/series/household-income.json"), "utf8")) as {
      observations: { date: string; value: number | null }[];
      source_url: string;
      method_notes: string;
    };
    const ratio = JSON.parse(await readFile(path.join(process.cwd(), "data/series/price-to-income.json"), "utf8")) as {
      observations: { date: string; value: number | null }[];
    };
    for (const [year, value] of Object.entries(H5_1967_1983)) {
      const row = income.observations.find((item) => item.date === `${year}-01-01`);
      assert.equal(row?.value, value, year);
    }
    assert.equal(income.observations.find((item) => item.date === "1984-01-01")?.value, 22420);
    assert.match(income.source_url, /census\.gov/);
    assert.match(income.method_notes, /H-5/);
    const q1 = ratio.observations.find((item) => item.date === "1967-01-01");
    assert.ok(q1 && q1.value !== null);
    assert.ok(Math.abs((q1.value ?? 0) - 22300 / 7143) < 1e-12);
    assert.equal(ratio.observations.find((item) => item.date === "1963-01-01")?.value, null);
  });

  it("names Census H-5 on the visible household-income citation", async () => {
    const { renderSite } = await import("../src/templates/index.ts");
    const { readdir } = await import("node:fs/promises");
    const directory = path.join(process.cwd(), "data", "series");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
    const seriesList = [];
    for (const file of files) {
      seriesList.push(JSON.parse(await readFile(path.join(directory, file), "utf8")));
    }
    const page = renderSite(seriesList).find((item) => item.path === "series/household-income/index.html");
    assert.ok(page);
    const sources = [...page.html.matchAll(/<p class="source">([\s\S]*?)<\/p>/g)].map((match) => match[1] ?? "");
    assert.ok(sources.some((line) => /H-5/.test(line)), "series page source line should name Census H-5");
    const housing = renderSite(seriesList).find((item) => item.path === "housing/index.html");
    assert.ok(housing);
    const incomeCard = housing.html.match(/<article class="multiple"><a href="\/series\/household-income\/"[\s\S]*?<\/article>/)?.[0];
    assert.ok(incomeCard);
    const housingSources = [...incomeCard.matchAll(/<p class="source">([\s\S]*?)<\/p>/g)].map((match) => match[1] ?? "");
    assert.ok(housingSources.some((line) => /H-5/.test(line)), `housing card source line should name Census H-5, got ${housingSources[0] ?? "none"}`);
  });
});

describe("stored history reads", () => {
  it("ignores a missing stored file and throws other read errors", async () => {
    const { readStoredJson } = await import("../src/fetch/index.ts");
    const missing = await readStoredJson("/tmp/abundaince-does-not-exist-94f0.json");
    assert.equal(missing, undefined);
    await assert.rejects(() => readStoredJson("/tmp"), /EISDIR|EACCES|not a file|Unexpected|JSON/);
  });
});
