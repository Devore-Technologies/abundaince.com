import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boardCompareChart, firstPublished, lastPublished, nearestPublished } from "../src/chart/index.ts";
import { monthIndex } from "../src/schema/index.ts";
import {
  alignedItemCpi,
  annualizedFromPercent,
  annualizedPercent,
  CAGR_MIN_YEARS,
  changeFromBoardRange,
  changeFromRange,
  compareBoardSort,
  cpiChangeAt,
  dataStartsNote,
  eventsForBoard,
  eventsInWindow,
  fedTargetPace,
  formatAnnualRate,
  formatSignedPercent,
  headlineAnnual,
  isRateSeries,
  kpiSinceLabel,
  maxStartCaption,
  parseRange,
  parseSort,
  parseView,
  publishedStartYear,
  rangeFromDate,
  rangeFromSeries,
  rangeHeader,
  BOARD_RANGE_MENU,
  rangeMenuLabel,
  rangeSinceLabel,
  round1,
  sortBoardItems,
  spanYears,
  startYearNote,
  kickerMonthSpan,
  yearOverYearBars,
  yearOverYearPercent,
} from "../src/templates/board-range.ts";
import { formatMagnitude } from "../src/templates/stats.ts";
import { availableSeries } from "./support.ts";

describe("board range helpers", () => {
  it("parses range and view query values, defaulting to Since 2020 and total change", () => {
    assert.equal(parseRange("1y"), "1y");
    assert.equal(parseRange("chatgpt"), "chatgpt");
    assert.equal(parseRange("2008"), "2008");
    assert.equal(parseRange("2000"), "2000");
    assert.equal(parseRange("1980"), "1980");
    assert.equal(parseRange("max"), "max");
    assert.equal(parseRange("nope"), "2020");
    assert.equal(parseView("yearly"), "yearly");
    assert.equal(parseView(""), "total");
    assert.equal(parseSort("drop"), "drop");
    assert.equal(parseSort("move"), "move");
    assert.equal(parseSort("az"), "az");
    assert.equal(parseSort("increase"), "increase");
    assert.equal(parseSort(""), "increase");
    assert.equal(parseSort("nope"), "increase");
    assert.equal(rangeFromDate("chatgpt", "2026-11-01"), "2022-11-01");
    assert.equal(rangeFromDate("2020", "2026-11-01"), "2020-01-01");
    assert.equal(rangeFromDate("2008", "2026-11-01"), "2008-01-01");
    assert.equal(rangeFromDate("2000", "2026-11-01"), "2000-01-01");
    assert.equal(rangeFromDate("1980", "2026-11-01"), "1980-01-01");
    assert.equal(rangeFromDate("1y", "2026-11-01"), "2025-11-01");
    assert.equal(rangeFromDate("max", "2026-11-01"), undefined);
    assert.equal(rangeHeader("1y"), "LAST 12 MONTHS");
    assert.equal(rangeHeader("chatgpt"), "SINCE NOV 2022");
    assert.equal(rangeHeader("2020"), "SINCE JAN 2020");
    assert.equal(rangeHeader("2008"), "SINCE JAN 2008");
    assert.equal(rangeHeader("2000"), "SINCE JAN 2000");
    assert.equal(rangeHeader("1980"), "SINCE JAN 1980");
    assert.equal(rangeHeader("max"), "SINCE FIRST READING");
    assert.equal(kpiSinceLabel("2021-11-20"), "since Nov '21");
    assert.equal(kpiSinceLabel("2020-01-01"), "since Jan '20");
    assert.equal(rangeMenuLabel("2020"), "Since 2020 · COVID");
    assert.equal(rangeMenuLabel("1y", "2026-11-01"), "Since 2025 · Past year");
    assert.equal(rangeMenuLabel("chatgpt"), "Since 2022 · ChatGPT");
    assert.equal(rangeMenuLabel("2008"), "Since 2008 · Great Recession");
    assert.equal(rangeMenuLabel("2000"), "Since 2000 · This century");
    assert.equal(rangeMenuLabel("1980"), "Since 1980");
    assert.equal(rangeMenuLabel("max"), "All history · Max");
    assert.equal(rangeMenuLabel("max", "", "1963+"), "All history · Max");
    assert.equal(kickerMonthSpan("2023-03-14", "2025-02-05"), "Mar 2023–Feb 2025");
    assert.equal(startYearNote("max", "1963-01-01"), "since 1963");
    assert.equal(startYearNote("2020", "1963-01-01", "2020-01-01"), "");
    assert.equal(startYearNote("2020", "2021-11-01", "2020-01-01"), "since 2021");
    assert.equal(startYearNote("2000", "2021-11-01", "2000-01-01"), "since 2021");
    assert.equal(rangeSinceLabel("1y"), "over past year");
    assert.equal(rangeSinceLabel("chatgpt"), "since Nov 2022");
    assert.equal(rangeSinceLabel("2020"), "since Jan 2020");
    assert.equal(rangeSinceLabel("2008"), "since Jan 2008");
    assert.equal(rangeSinceLabel("2000"), "since Jan 2000");
    assert.equal(rangeSinceLabel("1980"), "since Jan 1980");
    assert.equal(rangeSinceLabel("max"), "since first reading");
    assert.deepEqual([...BOARD_RANGE_MENU], ["1y", "chatgpt", "2020", "2008", "2000", "1980", "max"]);
  });

  it("rebases from the first real reading after a preset instead of inventing a 0% lead-in", () => {
    const series = availableSeries({
      id: "tokens",
      observations: [
        { date: "2021-11-20", value: 60, provenance: "source" },
        { date: "2023-04-01", value: 2, provenance: "source" },
      ],
    });
    const change = changeFromRange(series, "2020-01-01");
    assert.ok(change);
    assert.equal(change.startDate, "2021-11-20");
    assert.equal(change.start, 60);
    assert.equal(Math.round(change.percent), -97);
    assert.equal(dataStartsNote("2020-01-01", change.startDate), "Data starts Nov 2021");
    assert.equal(firstPublished(series, "2022-11-01")?.date, "2023-04-01");
    const century = changeFromRange(series, "2000-01-01");
    assert.ok(century);
    assert.equal(century.startDate, "2021-11-20");
    assert.equal(century.start, 60);
    assert.equal(dataStartsNote("2000-01-01", century.startDate), "Data starts Nov 2021");
  });

  it("builds Dec-to-Dec yearly bars and marks an incomplete current year as partial", () => {
    const bars = yearOverYearBars(
      [
        { date: "2019-12-01", value: 100 },
        { date: "2020-12-01", value: 110 },
        { date: "2021-12-01", value: 99 },
        { date: "2025-12-01", value: 120 },
        { date: "2026-11-01", value: 126 },
      ],
      "2020-01-01",
      "2026-11-01",
    );
    const byYear = new Map(bars.map((bar) => [bar.year, bar]));
    assert.equal(Math.round((byYear.get(2020)?.percent ?? 0) * 10) / 10, 10);
    assert.equal(byYear.get(2020)?.partial, false);
    assert.equal(Math.round((byYear.get(2021)?.percent ?? 0) * 10) / 10, -10);
    assert.equal(byYear.get(2026)?.partial, true);
    assert.equal(byYear.get(2026)?.label, "2026 YTD (partial)");
    assert.equal(byYear.get(2026)?.shortLabel, "2026*");
    assert.equal(byYear.get(2020)?.shortLabel, "2020");
    assert.ok(Math.abs((byYear.get(2026)?.percent ?? 0) - 5) < 0.01);
  });

  it("never marks an annual series' latest complete year as YTD (partial)", () => {
    const bars = yearOverYearBars(
      [
        { date: "2023-01-01", value: 100 },
        { date: "2024-01-01", value: 110 },
        { date: "2025-01-01", value: 111.54 },
      ],
      undefined,
      "2026-11-01",
      "annual",
    );
    const byYear = new Map(bars.map((bar) => [bar.year, bar]));
    assert.equal(byYear.get(2025)?.partial, false);
    assert.equal(byYear.get(2025)?.label, "2025");
    assert.equal(byYear.get(2025)?.shortLabel, "2025");
    assert.equal(bars.some((bar) => bar.partial || bar.shortLabel.endsWith("*") || bar.label.includes("YTD")), false);
    assert.equal(byYear.has(2026), false);
  });

  it("keeps factual event pins inside the active window only", () => {
    const all = eventsInWindow("2020-01-01", "2026-11-01");
    assert.deepEqual(all.map((event) => event.label), ["COVID '20", "Ukraine '22", "ChatGPT '22", "Tariffs '25"]);
    const recent = eventsInWindow("2025-11-01", "2026-11-01");
    assert.deepEqual(recent, []);
    const afterCovid = eventsInWindow("2022-11-01", "2026-11-01");
    assert.deepEqual(afterCovid.map((event) => event.label), ["ChatGPT '22", "Tariffs '25"]);
  });

  it("uses short-window markers for 1Y, ChatGPT, and Since 2020, century markers for 2000 and 2008, long markers for 1980, and Max markers for long series", () => {
    const to = "2026-11-01";
    assert.deepEqual(
      eventsForBoard("2020", "2020-01-01", to, "1984-01-01").map((event) => event.label),
      ["COVID '20", "Ukraine '22", "ChatGPT '22", "Tariffs '25"],
    );
    assert.deepEqual(
      eventsForBoard("2000", "2000-01-01", to, "1963-01-01").map((event) => event.label),
      ["Crash '08", "COVID '20", "ChatGPT '22"],
    );
    assert.deepEqual(
      eventsForBoard("2008", "2008-01-01", to, "1963-01-01").map((event) => event.label),
      ["Crash '08", "COVID '20", "ChatGPT '22"],
    );
    assert.deepEqual(
      eventsForBoard("1980", "1980-01-01", to, "1963-01-01").map((event) => event.label),
      ["Crash '08", "COVID '20", "ChatGPT '22"],
    );
    assert.equal(
      eventsForBoard("1980", "1980-01-01", to, "1963-01-01").some((event) => event.label.startsWith("Oil")),
      false,
    );
    assert.equal(
      eventsForBoard("2000", "2000-01-01", to, "1963-01-01").some((event) => event.label.startsWith("Ukraine")),
      false,
    );
    assert.deepEqual(
      eventsForBoard("chatgpt", "2022-11-01", to, "1984-01-01").map((event) => event.label),
      ["ChatGPT '22", "Tariffs '25"],
    );
    assert.deepEqual(eventsForBoard("1y", "2025-11-01", to, "1984-01-01"), []);
    assert.deepEqual(
      eventsForBoard("max", undefined, to, "1963-01-01").map((event) => event.label),
      ["Oil '73", "Crash '08", "COVID '20"],
    );
    assert.deepEqual(
      eventsForBoard("max", undefined, to, "1984-01-01").map((event) => event.label),
      ["Crash '08", "COVID '20"],
    );
    assert.deepEqual(
      eventsForBoard("max", undefined, to, "2017-01-01").map((event) => event.label),
      ["COVID '20"],
    );
    assert.deepEqual(
      eventsForBoard("max", undefined, to, "2021-11-20").map((event) => event.label),
      ["Ukraine '22", "ChatGPT '22", "Tariffs '25"],
    );
    assert.equal(maxStartCaption(publishedStartYear("1963-01-01")), "1963+");
    assert.equal(maxStartCaption(publishedStartYear("1984-01-01")), "1984+");
    assert.equal(maxStartCaption(publishedStartYear(undefined)), "");
  });

  it("aligns CPI to the item's own start and end months so a later CPI print cannot diverge", () => {
    const item = availableSeries({
      id: "new-home-price",
      title: "New-home price",
      observations: [
        { date: "1963-01-01", value: 17200, provenance: "source" },
        { date: "2026-10-01", value: 391300, provenance: "source" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Official CPI",
      observations: [
        { date: "1963-01-01", value: 30.4, provenance: "source" },
        { date: "2026-10-01", value: 337.5, provenance: "source" },
        { date: "2026-11-01", value: 336.1, provenance: "source" },
      ],
    });
    const aligned = alignedItemCpi(item, cpi, undefined);
    assert.ok(aligned);
    assert.equal(aligned.endDate, "2026-10-01");
    assert.equal(aligned.cpiPercent, cpiChangeAt(cpi, "1963-01-01", "2026-10-01"));
    assert.notEqual(aligned.cpiPercent, cpiChangeAt(cpi, "1963-01-01", "2026-11-01"));
    const chart = boardCompareChart(item, { ...cpi, title: "Official CPI" }, aligned.startDate, 360, [
      { date: "1973-10-01", label: "Oil '73" },
      { date: "2008-09-01", label: "Crash '08" },
      { date: "2020-03-01", label: "COVID '20" },
    ]);
    const last = [...chart.points].reverse().find((point) => point.seriesIndex === 0);
    assert.ok(last);
    assert.equal(last.cpiPercent, aligned.cpiPercent);
  });

  it("starts the compared line at the first real reading when the series begins after the range", () => {
    const item = availableSeries({
      id: "tokens",
      title: "AI tokens",
      observations: [
        { date: "2021-11-20", value: 60, provenance: "source" },
        { date: "2023-04-01", value: 2, provenance: "source" },
      ],
    });
    const cpi = availableSeries({
      id: "cpi-u-headline",
      title: "Official CPI",
      observations: [
        { date: "2020-01-01", value: 100, provenance: "source" },
        { date: "2021-11-01", value: 110, provenance: "source" },
        { date: "2023-04-01", value: 120, provenance: "source" },
      ],
    });
    const svg = boardCompareChart(item, cpi, "2020-01-01", 360, [
      { date: "2020-03-01", label: "COVID '20" },
      { date: "2022-02-01", label: "Ukraine '22" },
      { date: "2022-11-01", label: "ChatGPT '22" },
      { date: "2025-04-01", label: "Tariffs '25" },
    ]).svg;
    assert.match(svg, /COVID '20/);
    assert.match(svg, /Ukraine '22/);
    assert.match(svg, /ChatGPT '22|GPT '22/);
    assert.equal(svg.includes("Tariffs"), false);
    assert.match(svg, /class="event-mark"/);
    assert.match(svg, /<path d="M|class="isolated-dot"/);
  });
});

describe("board annualized percent", () => {
  it("compounds from the first and last published points and prints +/−%/yr", () => {
    assert.equal(CAGR_MIN_YEARS, 0.75);
    assert.equal(spanYears("2020-01-01", "2022-01-01"), 2);
    const up = annualizedPercent(100, 121, "2020-01-01", "2022-01-01");
    assert.ok(up !== null);
    assert.ok(Math.abs((up ?? 0) - 10) < 1e-10);
    assert.equal(formatAnnualRate(up), "+10.0%/yr");
    assert.ok(Math.abs((annualizedFromPercent(21, 2) ?? 0) - 10) < 1e-10);
    assert.equal(annualizedFromPercent(10, 0.5), null);
    const down = annualizedPercent(100, 81, "2020-01-01", "2022-01-01");
    assert.ok(down !== null);
    assert.ok(Math.abs((down ?? 0) - -10) < 1e-10);
    assert.equal(formatAnnualRate(down), "−10.0%/yr");
    assert.equal(fedTargetPace(3.9), "+3.9%/yr · Fed target 2%");
  });

  it("annualizes 1Y, 2020, and Max windows from exact month spans", () => {
    const y1 = annualizedPercent(100, 103, "2025-11-01", "2026-11-01");
    assert.equal(spanYears("2025-11-01", "2026-11-01"), 1);
    assert.ok(y1 !== null);
    assert.ok(Math.abs((y1 ?? 0) - 3) < 1e-12);
    assert.equal(formatAnnualRate(y1), "+3.0%/yr");

    const start2020 = "2020-01-01";
    const end2020 = "2026-11-01";
    const years2020 = (monthIndex(end2020) - monthIndex(start2020)) / 12;
    const since2020 = annualizedPercent(100, 130.3, start2020, end2020);
    assert.ok(years2020 > 6);
    assert.ok(since2020 !== null);
    assert.ok(Math.abs((since2020 ?? 0) - ((1.303 ** (1 / years2020) - 1) * 100)) < 1e-12);

    const start2000 = "2000-01-01";
    const end2000 = "2026-11-01";
    const years2000 = (monthIndex(end2000) - monthIndex(start2000)) / 12;
    const since2000 = annualizedPercent(100, 180, start2000, end2000);
    assert.ok(years2000 > 26);
    assert.ok(since2000 !== null);
    assert.ok(Math.abs((since2000 ?? 0) - ((1.8 ** (1 / years2000) - 1) * 100)) < 1e-12);

    const startMax = "1963-01-01";
    const endMax = "2026-10-01";
    const yearsMax = (monthIndex(endMax) - monthIndex(startMax)) / 12;
    const max = annualizedPercent(30.4, 337.5, startMax, endMax);
    assert.ok(yearsMax > 60);
    assert.ok(max !== null);
    assert.ok(Math.abs((max ?? 0) - ((337.5 / 30.4) ** (1 / yearsMax) - 1) * 100) < 1e-12);
  });

  it("refuses short spans, non-positive values, and rate series", () => {
    assert.equal(annualizedPercent(100, 110, "2026-05-01", "2026-11-01"), null);
    assert.equal(spanYears("2026-05-01", "2026-11-01"), 0.5);
    const nineMonths = annualizedPercent(100, 110, "2026-02-01", "2026-11-01");
    assert.equal(spanYears("2026-02-01", "2026-11-01"), 0.75);
    assert.ok(nineMonths !== null);
    assert.equal(annualizedPercent(0, 110, "2020-01-01", "2022-01-01"), null);
    assert.equal(annualizedPercent(-10, 110, "2020-01-01", "2022-01-01"), null);
    assert.equal(annualizedPercent(100, 0, "2020-01-01", "2022-01-01"), null);
    assert.equal(formatAnnualRate(null), "n/a");
    assert.equal(isRateSeries({ units: "Percent", title: "30-year fixed mortgage rate" }), true);
    assert.equal(isRateSeries({ units: "U.S. dollars per month", title: "Mortgage payment" }), false);
    assert.equal(isRateSeries({ units: "Index 1982-84=100", title: "Official CPI" }), false);
  });

  it("reads the latest published 12-month change from two real months", () => {
    const cpi = availableSeries({
      id: "cpi-u-headline",
      observations: [
        { date: "2025-11-01", value: 324.122, provenance: "source" },
        { date: "2026-11-01", value: 336.04, provenance: "source" },
      ],
    });
    const yoy = yearOverYearPercent(cpi, "2026-11-01");
    assert.ok(yoy !== null);
    assert.equal(formatMagnitude(yoy ?? 0), "3.7%");
  });
});

describe("1y window uses each series' own 12-month-ago reading", () => {
  const monthly = (id: string, last: string, values: Record<string, number | null>): ReturnType<typeof availableSeries> => {
    const dates = Object.keys(values).sort();
    return availableSeries({
      id,
      title: id,
      frequency: "monthly",
      observations: dates.map((date) => ({
        date,
        value: values[date] ?? null,
        provenance: "source" as const,
        ...(values[date] === null ? { note: "Data unavailable" } : {}),
      })),
      last_updated: last,
    });
  };

  it("anchors Past year to latestMonth − 12, not a later board-wide as-of date", () => {
    const cpi = monthly("cpi-u-headline", "2026-11-01", {
      "2025-10-01": 323,
      "2025-11-01": 324,
      "2025-12-01": 325,
      "2026-10-01": 335,
      "2026-11-01": 336,
    });
    const homes = monthly("new-home-price", "2026-10-01", {
      "2025-10-01": 400000,
      "2025-11-01": 398000,
      "2025-12-01": 395000,
      "2026-09-01": 370000,
      "2026-10-01": 368000,
    });
    const boardLatest = "2026-12-15";
    assert.equal(rangeFromDate("1y", boardLatest), "2025-12-01");
    assert.equal(rangeFromSeries("1y", cpi, boardLatest), "2025-11-01");
    assert.equal(rangeFromSeries("1y", homes, boardLatest), "2025-10-01");
    assert.equal(lastPublished(cpi)?.date, "2026-11-01");
    assert.equal(lastPublished(homes)?.date, "2026-10-01");

    const cpiChange = changeFromBoardRange(cpi, "1y", boardLatest);
    const homeChange = changeFromBoardRange(homes, "1y", boardLatest);
    assert.ok(cpiChange && homeChange);
    assert.equal(cpiChange.startDate, "2025-11-01");
    assert.equal(cpiChange.endDate, "2026-11-01");
    assert.equal(spanYears(cpiChange.startDate, cpiChange.endDate), 1);
    assert.equal(homeChange.startDate, "2025-10-01");
    assert.equal(homeChange.endDate, "2026-10-01");
    assert.equal(spanYears(homeChange.startDate, homeChange.endDate), 1);

    const boardWideCpi = changeFromRange(cpi, rangeFromDate("1y", boardLatest));
    assert.ok(boardWideCpi);
    assert.equal(boardWideCpi.startDate, "2025-12-01");
    assert.equal(spanYears(boardWideCpi.startDate, boardWideCpi.endDate), 11 / 12);

    const cpiAnnual = annualizedPercent(cpiChange.start, cpiChange.end, cpiChange.startDate, cpiChange.endDate);
    assert.ok(cpiAnnual !== null);
    assert.equal(formatMagnitude(cpiChange.percent), formatMagnitude(cpiAnnual ?? Number.NaN));
    const homeAnnual = annualizedPercent(homeChange.start, homeChange.end, homeChange.startDate, homeChange.endDate);
    assert.ok(homeAnnual !== null);
    assert.equal(formatMagnitude(homeChange.percent), formatMagnitude(homeAnnual ?? Number.NaN));
    assert.equal(formatAnnualRate(headlineAnnual("1y", cpiChange.percent, cpiAnnual, 1)), formatSignedPercent(cpiChange.percent) + "/yr");
  });

  it("falls back to the nearest earlier published month when the exact year-ago month is unpublished", () => {
    const series = monthly("college", "2026-11-01", {
      "2025-09-01": 100,
      "2025-10-01": 101,
      "2025-11-01": null,
      "2025-12-01": 104,
      "2026-10-01": 110,
      "2026-11-01": 112,
    });
    assert.equal(publishedStartYear(nearestPublished(series, "2025-11-01")?.date), 2025);
    assert.equal(nearestPublished(series, "2025-11-01")?.date, "2025-10-01");
    assert.equal(nearestPublished(series, "2025-11-01")?.value, 101);
    const change = changeFromBoardRange(series, "1y", "2026-12-15");
    assert.ok(change);
    assert.equal(change.startDate, "2025-10-01");
    assert.equal(change.endDate, "2026-11-01");
    assert.equal(change.start, 101);
    assert.equal(change.end, 112);
    const interpolated = series.observations.some((observation) => observation.date === "2025-11-01" && observation.value !== null);
    assert.equal(interpolated, false);
  });

  it("falls back to the nearest later published month when no earlier point exists", () => {
    const series = monthly("short", "2026-11-01", {
      "2025-11-01": null,
      "2025-12-01": 100,
      "2026-11-01": 110,
    });
    assert.equal(nearestPublished(series, "2025-11-01", { before: "2026-11-01" })?.date, "2025-12-01");
    const change = changeFromBoardRange(series, "1y", "2026-12-15");
    assert.ok(change);
    assert.equal(change.startDate, "2025-12-01");
    assert.equal(change.endDate, "2026-11-01");
  });

  it("on Past year, the left %/yr matches the right window % instead of a stretched CAGR", () => {
    const percent = 3.7;
    const stretched = annualizedPercent(100, 103.7, "2025-12-01", "2026-11-01");
    assert.ok(stretched !== null);
    assert.equal(formatMagnitude(stretched ?? 0) === formatMagnitude(percent), false);
    assert.equal(formatAnnualRate(headlineAnnual("1y", percent, stretched, 11 / 12)), "+3.7%/yr");
    assert.equal(formatAnnualRate(headlineAnnual("1y", percent, stretched, 1)), "+3.7%/yr");
    assert.equal(headlineAnnual("2020", percent, stretched, 6.8), stretched);
    assert.equal(round1(7.056548692356612), 7.1);
    assert.equal(round1(3.9448411377089654), 3.9);
    assert.equal(round1(round1(7.056548692356612) - round1(3.9448411377089654)), 3.2);
  });
});

describe("board percent sort", () => {
  const sample = [
    { name: "Eggs", percent: 57.5 },
    { name: "AI tokens", percent: -99.7 },
    { name: "Groceries", percent: 33.3 },
    { name: "Rate", percent: null },
    { name: "Beef", percent: 74.0 },
    { name: "Broken", percent: Number.NaN },
  ];

  it("orders biggest increase, drop, move, and A–Z, with missing percents last in numeric modes", () => {
    assert.deepEqual(sortBoardItems(sample, "increase").map((row) => row.name), [
      "Beef",
      "Eggs",
      "Groceries",
      "AI tokens",
      "Broken",
      "Rate",
    ]);
    assert.deepEqual(sortBoardItems(sample, "drop").map((row) => row.name), [
      "AI tokens",
      "Groceries",
      "Eggs",
      "Beef",
      "Broken",
      "Rate",
    ]);
    assert.deepEqual(sortBoardItems(sample, "move").map((row) => row.name), [
      "AI tokens",
      "Beef",
      "Eggs",
      "Groceries",
      "Broken",
      "Rate",
    ]);
    assert.deepEqual(sortBoardItems(sample, "az").map((row) => row.name), [
      "AI tokens",
      "Beef",
      "Broken",
      "Eggs",
      "Groceries",
      "Rate",
    ]);
  });

  it("treats undefined, NaN, and non-numeric values as missing and never ranks them above a real percent", () => {
    assert.ok(compareBoardSort({ name: "A", percent: null }, { name: "B", percent: 1 }, "increase") > 0);
    assert.ok(compareBoardSort({ name: "A", percent: Number.NaN }, { name: "B", percent: -1 }, "drop") > 0);
    assert.ok(compareBoardSort({ name: "A", percent: Number.POSITIVE_INFINITY }, { name: "B", percent: 0 }, "move") > 0);
    assert.equal(compareBoardSort({ name: "A", percent: null }, { name: "B", percent: Number.NaN }, "increase") < 0, true);
  });

  it("ranks mixed-start windows by annualized %/yr, not cumulative %", () => {
    const mixed = [
      { name: "Long climb", percent: 900, annual: 4 },
      { name: "Short spike", percent: 80, annual: 12 },
    ];
    assert.deepEqual(sortBoardItems(mixed, "increase").map((row) => row.name), [
      "Short spike",
      "Long climb",
    ]);
    assert.deepEqual(sortBoardItems(mixed, "drop").map((row) => row.name), [
      "Long climb",
      "Short spike",
    ]);
    assert.ok(compareBoardSort({ name: "A", percent: 10, annual: null }, { name: "B", percent: 5, annual: null }, "increase") < 0);
  });
});
