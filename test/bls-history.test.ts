import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  blsCategoryFile,
  blsYearWindows,
  buildBlsItemSeries,
} from "../src/fetch/bls.ts";
import { insertSkippedPeriods } from "../src/fetch/fred.ts";
import {
  parseBlsFlatFile,
  parseBlsFootnotes,
  parseCuSeriesCatalog,
} from "../src/fetch/parse.ts";
import { validateSeries } from "../src/validate/index.ts";

const CATALOG = [
  "series_id\tarea_code\titem_code\tseasonal\tperiodicity_code\tbase_code\tbase_period\tseries_title\tfootnote_codes\tbegin_year\tbegin_period\tend_year\tend_period",
  "CUUR0000SETE\t0000\tSETE\tU\tR\tS\t1982-84=100\tMotor vehicle insurance in U.S. city average, all urban consumers, not seasonally adjusted\t\t1935\tM13\t2026\tM11",
  "CUUR0000SEME\t0000\tSEME\tU\tR\tS\tDECEMBER 2005=100\tHealth insurance in U.S. city average, all urban consumers, not seasonally adjusted\t\t2005\tM12\t2026\tM11",
].join("\n");

const FOOTNOTES = ["footnote_code\tfootnote_text", "X\tData unavailable due to the 2025 lapse in appropriations"].join("\n");

describe("BLS category flat files", () => {
  it("maps household series to category files, never cu.data.0.Current", () => {
    assert.equal(blsCategoryFile("CUUR0000SEME"), "cu.data.15.USMedical");
    assert.equal(blsCategoryFile("CUUR0000SETE"), "cu.data.14.USTransportation");
    assert.equal(blsCategoryFile("CUUR0000SEEB03"), "cu.data.17.USEducationAndCommunication");
    assert.equal(blsCategoryFile("CUUR0000SEEB01"), "cu.data.17.USEducationAndCommunication");
    assert.equal(blsCategoryFile("CUUR0000SS68023"), "cu.data.18.USOtherGoodsAndServices");
    assert.equal(blsCategoryFile("CUUR0000SEHA"), "cu.data.12.USHousing");
    assert.equal(blsCategoryFile("CUUR0000SEHF01"), "cu.data.12.USHousing");
    assert.equal(blsCategoryFile("CUUR0000SETA01"), "cu.data.14.USTransportation");
    assert.equal(blsCategoryFile("CUUR0000SETB01"), "cu.data.14.USTransportation");
    assert.equal(blsCategoryFile("CUUR0000SEFH"), "cu.data.11.USFoodBeverage");
    assert.equal(blsCategoryFile("CUUR0000SEFC"), "cu.data.11.USFoodBeverage");
    for (const seriesId of ["CUUR0000SEME", "CUUR0000SETE", "CUUR0000SEEB03", "CUUR0000SEEB01", "CUUR0000SS68023", "CUUR0000SEHA", "CUUR0000SETA01", "CUUR0000SEFH"]) {
      assert.equal(blsCategoryFile(seriesId).includes("Current"), false, seriesId);
    }
    assert.throws(() => blsCategoryFile("CUUR0000SA0"), /category file/);
    assert.throws(() => blsCategoryFile("CUUR0000SETE", { dataFile: "cu.data.0.Current" }), /must not be/);
  });

  it("chunks registered API history into 20-year windows from the catalog start", () => {
    assert.deepEqual(blsYearWindows(1935, 2026, 20), [
      { startyear: 1935, endyear: 1954 },
      { startyear: 1955, endyear: 1974 },
      { startyear: 1975, endyear: 1994 },
      { startyear: 1995, endyear: 2014 },
      { startyear: 2015, endyear: 2026 },
    ]);
    assert.deepEqual(blsYearWindows(2005, 2026, 20), [
      { startyear: 2005, endyear: 2024 },
      { startyear: 2025, endyear: 2026 },
    ]);
  });

  it("reads monthly rows, skips annual M13 averages, and keeps a blank month null", () => {
    const footnotes = parseBlsFootnotes(FOOTNOTES);
    const rows = parseBlsFlatFile(
      [
        "series_id        \tyear\tperiod\t       value\tfootnote_codes",
        "CUUR0000SETE     \t1935\tM13\t         8.9\t",
        "CUUR0000SETE     \t1947\tM03\t        11.6\t",
        "CUUR0000SETE     \t1947\tM06\t        11.7\t",
        "CUUR0000SA0      \t1947\tM03\t        21.5\t",
        "CUUR0000SETE     \t2025\tM10\t           -\tX",
        "CUUR0000SETE     \t2025\tM12\t       892.879\t",
      ].join("\n"),
      "CUUR0000SETE",
      footnotes,
    );
    assert.deepEqual(
      rows.map((row) => [row.date, row.value, row.note ?? ""]),
      [
        ["1947-03-01", 11.6, ""],
        ["1947-06-01", 11.7, ""],
        ["2025-10-01", null, "Data unavailable due to the 2025 lapse in appropriations"],
        ["2025-12-01", 892.879, ""],
      ],
    );
    assert.equal(rows.some((row) => row.date.startsWith("1935")), false);
  });

  it("leaves early periodic gaps and October 2025 as null instead of interpolating", () => {
    const footnotes = parseBlsFootnotes(FOOTNOTES);
    const parsed = parseBlsFlatFile(
      [
        "series_id\tyear\tperiod\tvalue\tfootnote_codes",
        "CUUR0000SETE\t1947\tM03\t11.6\t",
        "CUUR0000SETE\t1947\tM06\t11.7\t",
        "CUUR0000SETE\t1935\tM13\t8.9\t",
        "CUUR0000SETE\t2025\tM09\t890.473\t",
        "CUUR0000SETE\t2025\tM10\t-\tX",
        "CUUR0000SETE\t2025\tM12\t892.879\t",
      ].join("\n"),
      "CUUR0000SETE",
      footnotes,
    );
    const rows = insertSkippedPeriods(parsed, "monthly");
    const byDate = new Map(rows.map((row) => [row.date, row]));
    assert.equal(byDate.has("1947-04-01"), true);
    assert.equal(byDate.get("1947-04-01")?.value, null);
    assert.equal(byDate.get("1947-05-01")?.value, null);
    assert.equal(byDate.get("2025-10-01")?.value, null);
    assert.equal(byDate.get("2025-11-01")?.value, null);
    assert.equal(byDate.get("1947-04-01")?.note, undefined);
    const april = 11.6 + ((11.7 - 11.6) * 1) / 3;
    assert.notEqual(byDate.get("1947-04-01")?.value, april);
    assert.equal(rows[0]?.date, "1947-03-01");
  });

  it("writes a full-history series whose method note does not mention a 10-year window", () => {
    const catalog = parseCuSeriesCatalog(CATALOG);
    const footnotes = parseBlsFootnotes(FOOTNOTES);
    const rows = insertSkippedPeriods(
      parseBlsFlatFile(
        [
          "series_id\tyear\tperiod\tvalue\tfootnote_codes",
          "CUUR0000SEME\t2005\tM12\t100.0\t",
          "CUUR0000SEME\t2025\tM10\t-\tX",
          "CUUR0000SEME\t2026\tM11\t130.481\t",
        ].join("\n"),
        "CUUR0000SEME",
        footnotes,
      ),
      "monthly",
    );
    const series = buildBlsItemSeries(
      {
        id: "health-insurance",
        title: "Health insurance",
        section: "realflation",
        seriesId: "CUUR0000SEME",
        seasonalCode: "U",
        descriptionNote:
          "This BLS index measures what insurers keep after they pay claims, not the premium a household pays. The MEPS-IC family-premium series on this site track the actual yearly employer-sponsored premium.",
      },
      catalog,
      rows,
      "2026-12-10",
      "2026-12-27",
      { kind: "flat", file: "cu.data.15.USMedical" },
    );
    assert.equal(series.observations[0]?.date, "2005-12-01");
    assert.equal(series.observations.at(-1)?.date, "2026-11-01");
    assert.equal(series.observations.find((row) => row.date === "2025-10-01")?.value, null);
    assert.match(series.method_notes, /cu\.data\.15\.USMedical/);
    assert.match(series.method_notes, /annual averages/);
    assert.equal(series.method_notes.includes("10-year"), false);
    assert.match(series.description, /insurers keep after they pay claims/);
    assert.deepEqual(validateSeries(series, "health-insurance.json"), []);
  });
});
