import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import {
  FAN_LABEL_GAP,
  FAN_MOBILE_GAP,
  FAN_SIZES,
  FAN_SPECS,
  FAN_WINDOWS,
  SMARTPHONES_ID,
  compareToCpi,
  endPercent,
  fanAnnualPercent,
  fanChart,
  fanLines,
  firstPublished,
  formatFanAnnual,
  formatSignedPercent,
  groupedFan,
  labelsClip,
  labelsOverlap,
  loadFanCatalog,
  mobileLabeledIds,
  pathSegments,
  percentPoints,
  placeEndLabels,
  publishedOn,
  seriesVisibleInWindow,
  unitsCopy,
} from "../src/chart/fan.ts";
import { blsRegistrationKey, blsYearWindows, buildFanSeries, fanApiWindows, fanCategoryFile, mergeFanRows, mergePreservingHistory } from "../src/fetch/fan.ts";
import { insertSkippedPeriods } from "../src/fetch/index.ts";
import { parseCuSeriesCatalog } from "../src/fetch/parse.ts";
import { renderFanChart } from "../src/templates/fan.ts";
import { annualizedPercent, formatAnnualRate } from "../src/templates/board-range.ts";
import { fanScript, renderSite, stylesheet } from "../src/templates/index.ts";
import { validateFanCatalog, validateSeries } from "../src/validate/index.ts";
import type { Series } from "../src/schema/index.ts";

const catalog = loadFanCatalog();

function series(id: string): Series {
  const row = catalog.series.find((item) => item.id === id);
  assert.ok(row, id);
  return row;
}

function moveCount(svg: string, id: string): number {
  let count = 0;
  for (const path of svg.matchAll(new RegExp(`class="fan-line" data-series="${id}" d="([^"]*)"`, "g"))) {
    count += path[1].match(/M/g)?.length ?? 0;
  }
  return count;
}

async function loadSeries(): Promise<Series[]> {
  const directory = path.join(process.cwd(), "data", "series");
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  const seriesList: Series[] = [];
  for (const file of files) {
    seriesList.push(JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series);
  }
  return seriesList;
}

async function homeHtml(): Promise<string> {
  const home = renderSite(await loadSeries()).find((page) => page.path === "index.html");
  assert.ok(home);
  return home.html;
}

describe("fan catalog", () => {
  it("validates the committed BLS fan dataset and keeps official gaps as null", () => {
    assert.deepEqual(validateFanCatalog(catalog), []);
    assert.equal(catalog.series.length, 16);
    assert.deepEqual(
      catalog.series.map((item) => item.id),
      FAN_SPECS.map((spec) => spec.id),
    );
    for (const item of catalog.series) {
      assert.deepEqual(validateSeries(item, `${item.id}.json`), [], item.id);
      assert.equal(item.gap_treatment, "none");
      assert.equal(item.ai_attribution, false);
      assert.equal(item.estimate, false);
    }
    assert.equal(publishedOn(series("headline-cpi").observations, "2025-10-01"), null);
    assert.equal(publishedOn(series("hospital-services").observations, "2022-10-01"), null);
    assert.equal(publishedOn(series("hospital-services").observations, "2024-08-01"), null);
    assert.equal(publishedOn(series("sporting-events").observations, "2020-07-01"), null);
    assert.equal(publishedOn(series("sporting-events").observations, "2020-12-01"), null);
    assert.notEqual(publishedOn(series("wireless-telephone").observations, "2025-10-01"), null);
    assert.equal(series(SMARTPHONES_ID).observations[0]?.date, "2019-12-01");
    assert.equal(publishedOn(series(SMARTPHONES_ID).observations, "2000-01-01"), null);
    assert.equal(firstPublished(series("headline-cpi").observations)?.date, "1913-01-01");
    assert.equal(firstPublished(series("headline-cpi").observations)?.value, 9.8);
    assert.equal(firstPublished(series("hospital-services").observations)?.date, "1996-12-01");
    assert.equal(firstPublished(series("motor-vehicle-insurance").observations)?.date, "1947-03-01");
    assert.equal(firstPublished(series("college-tuition").observations)?.date, "1977-12-01");
    assert.equal(firstPublished(series("childcare").observations)?.date, "1990-12-01");
    assert.equal(firstPublished(series("electricity").observations)?.date, "1913-12-01");
    assert.equal(firstPublished(series("sporting-events").observations)?.date, "1997-12-01");
    assert.equal(firstPublished(series("shelter").observations)?.date, "1952-12-01");
    assert.equal(firstPublished(series("movies-concerts").observations)?.date, "1997-12-01");
    assert.equal(firstPublished(series("food-at-home").observations)?.date, "1947-01-01");
    assert.equal(firstPublished(series("wireless-telephone").observations)?.date, "1997-12-01");
    assert.equal(firstPublished(series("computer-software").observations)?.date, "1997-12-01");
    assert.equal(firstPublished(series("toys").observations)?.date, "1977-12-01");
    assert.equal(firstPublished(series("computers").observations)?.date, "1997-12-01");
    assert.equal(firstPublished(series("televisions").observations)?.date, "1950-12-01");
    assert.equal(firstPublished(series(SMARTPHONES_ID).observations)?.date, "2019-12-01");
    assert.equal(
      series("motor-vehicle-insurance").observations.some((row) => row.date.slice(0, 4) === "1935" && row.value !== null),
      false,
      "annual 1935 motor vehicle insurance is not stored as a month",
    );
  });

  it("matches the verified one-decimal percent changes for both windows", () => {
    const headline = series("headline-cpi");
    assert.equal(formatSignedPercent(endPercent(headline.observations, "2000-01-01")!.percent), "+99.1%");
    assert.equal(formatSignedPercent(endPercent(headline.observations, "2020-01-01")!.percent), "+30.3%");
    assert.equal(formatSignedPercent(endPercent(series("hospital-services").observations, "2000-01-01")!.percent), "+314.2%");
    assert.equal(formatSignedPercent(endPercent(series("food-at-home").observations, "2000-01-01")!.percent), "+94.6%");
    assert.equal(formatSignedPercent(endPercent(series("college-tuition").observations, "2020-01-01")!.percent), "+14.8%");
    assert.equal(formatSignedPercent(endPercent(series("sporting-events").observations, "2020-01-01")!.percent), "+14.5%");
    assert.equal(formatSignedPercent(endPercent(series(SMARTPHONES_ID).observations, "2020-01-01")!.percent), "−64.7%");
  });
});

describe("fan window grouping", () => {
  it("omits smartphones from Since 2000 and includes them in Since 2020 and Max", () => {
    assert.equal(seriesVisibleInWindow(SMARTPHONES_ID, "2000"), false);
    assert.equal(seriesVisibleInWindow(SMARTPHONES_ID, "2020"), true);
    assert.equal(seriesVisibleInWindow(SMARTPHONES_ID, "max"), true);
    const since2000 = fanLines(catalog, "2000");
    const since2020 = fanLines(catalog, "2020");
    const max = fanLines(catalog, "max");
    assert.equal(since2000.some((line) => line.id === SMARTPHONES_ID), false);
    assert.equal(since2020.some((line) => line.id === SMARTPHONES_ID), true);
    assert.equal(max.some((line) => line.id === SMARTPHONES_ID), true);
    assert.equal(since2000.some((line) => line.id === "headline-cpi"), true);
    assert.equal(since2000.length, 15);
    assert.equal(since2020.length, 16);
    assert.equal(max.length, 16);
    assert.deepEqual([...FAN_WINDOWS], ["2000", "2020", "max"]);
    const cpiMax = max.find((line) => line.id === "headline-cpi");
    const phonesMax = max.find((line) => line.id === SMARTPHONES_ID);
    assert.equal(cpiMax?.startDate, "1913-01-01");
    assert.equal(phonesMax?.startDate, "2019-12-01");
    assert.equal(cpiMax?.endPercent === since2000.find((line) => line.id === "headline-cpi")?.endPercent, false);
    assert.match(unitsCopy("max"), /first published month/);
  });

  it("groups Food at home and college by the active window vs CPI, not a hardcoded list", () => {
    const cpi2000 = endPercent(series("headline-cpi").observations, "2000-01-01")!.percent;
    const cpi2020 = endPercent(series("headline-cpi").observations, "2020-01-01")!.percent;
    const food2000 = endPercent(series("food-at-home").observations, "2000-01-01")!.percent;
    const food2020 = endPercent(series("food-at-home").observations, "2020-01-01")!.percent;
    const college2020 = endPercent(series("college-tuition").observations, "2020-01-01")!.percent;
    const sport2020 = endPercent(series("sporting-events").observations, "2020-01-01")!.percent;
    assert.equal(compareToCpi(food2000, cpi2000), "slower");
    assert.equal(compareToCpi(food2020, cpi2020), "faster");
    assert.equal(compareToCpi(college2020, cpi2020), "slower");
    assert.equal(compareToCpi(sport2020, cpi2020), "slower");
    const grouped2000 = groupedFan(fanLines(catalog, "2000"));
    const grouped2020 = groupedFan(fanLines(catalog, "2020"));
    assert.equal(grouped2000.slower.some((line) => line.id === "food-at-home"), true);
    assert.equal(grouped2000.faster.some((line) => line.id === "food-at-home"), false);
    assert.equal(grouped2020.faster.some((line) => line.id === "food-at-home"), true);
    assert.equal(grouped2020.slower.some((line) => line.id === "college-tuition"), true);
    assert.equal(grouped2020.slower.some((line) => line.id === "sporting-events"), true);
    assert.equal(grouped2020.faster.some((line) => line.id === "hospital-services"), true);
  });

  it("prints Price Board CAGR on Since 2020 and Since 2000 list rows from published start and end months", async () => {
    const html = renderFanChart();
    const insurance2020 = fanLines(catalog, "2020").find((line) => line.id === "motor-vehicle-insurance");
    const hospital2000 = fanLines(catalog, "2000").find((line) => line.id === "hospital-services");
    assert.ok(insurance2020 && hospital2000);
    assert.equal(insurance2020.startDate, "2020-01-01");
    assert.equal(hospital2000.startDate, "2000-01-01");
    const insuranceAnnual = fanAnnualPercent(insurance2020.start, insurance2020.end, insurance2020.startDate, insurance2020.endDate);
    const hospitalAnnual = fanAnnualPercent(hospital2000.start, hospital2000.end, hospital2000.startDate, hospital2000.endDate);
    const boardInsurance = annualizedPercent(insurance2020.start, insurance2020.end, insurance2020.startDate, insurance2020.endDate);
    const boardHospital = annualizedPercent(hospital2000.start, hospital2000.end, hospital2000.startDate, hospital2000.endDate);
    assert.ok(insuranceAnnual !== null && hospitalAnnual !== null);
    assert.equal(insuranceAnnual, boardInsurance);
    assert.equal(hospitalAnnual, boardHospital);
    assert.equal(formatFanAnnual(insuranceAnnual), formatAnnualRate(boardInsurance));
    assert.equal(formatFanAnnual(hospitalAnnual), formatAnnualRate(boardHospital));
    const months2020 = (Number(insurance2020.endDate.slice(0, 4)) * 12 + Number(insurance2020.endDate.slice(5, 7)) - 1)
      - (Number(insurance2020.startDate.slice(0, 4)) * 12 + Number(insurance2020.startDate.slice(5, 7)) - 1);
    const expected2020 = ((insurance2020.end / insurance2020.start) ** (12 / months2020) - 1) * 100;
    assert.ok(Math.abs((insuranceAnnual ?? 0) - expected2020) < 1e-12);
    assert.match(html, new RegExp(`Motor vehicle insurance</span><span class="century-rank-pct"><span class="century-rank-total">▲ ${formatSignedPercent(insurance2020.endPercent).replace("+", "\\+")}</span><span class="century-rank-annual">${formatFanAnnual(insuranceAnnual).replace("+", "\\+")}</span>`));
    assert.match(html, new RegExp(`Hospital services</span><span class="century-rank-pct"><span class="century-rank-total">▲ ${formatSignedPercent(hospital2000.endPercent).replace("+", "\\+")}</span><span class="century-rank-annual">${formatFanAnnual(hospitalAnnual).replace("+", "\\+")}</span>`));
    assert.equal(fanAnnualPercent(100, 110, "2026-01-01", "2026-11-01"), null);
    assert.equal(formatFanAnnual(null), "");
  });
});

describe("fan gaps and labels", () => {
  it("breaks SVG paths on null months instead of interpolating", () => {
    const hospital = percentPoints(series("hospital-services").observations, "2000-01-01");
    const sport = percentPoints(series("sporting-events").observations, "2000-01-01");
    assert.equal(hospital.find((point) => point.date === "2025-10-01")?.value, null);
    assert.ok(pathSegments(hospital).length >= 4);
    assert.ok(pathSegments(sport).length >= 3);
    const connected = hospital.filter((point) => point.date === "2025-09-01" || point.date === "2025-11-01");
    const fake = pathSegments([
      { date: "2025-09-01", value: connected[0]?.value ?? 0 },
      { date: "2025-10-01", value: 0 },
      { date: "2025-11-01", value: connected[1]?.value ?? 0 },
    ]);
    assert.equal(fake.length, 1);
    const honest = pathSegments(hospital.filter((point) => point.date >= "2025-09-01" && point.date <= "2025-11-01"));
    assert.equal(honest.length, 2);
    const svg = fanChart(catalog, "2000", 1100).svg;
    assert.ok(moveCount(svg, "hospital-services") >= 4);
    assert.ok(moveCount(svg, "sporting-events") >= 3);
    assert.match(svg, /Oct 2025 not published by BLS/);
  });

  it("resolves right-edge labels so no two labels sit closer than the minimum gap", () => {
    const stacked = placeEndLabels(
      [
        { id: "a", text: "A +1.0%", y: 100 },
        { id: "b", text: "B +1.0%", y: 100 },
        { id: "c", text: "C +1.0%", y: 101 },
        { id: "d", text: "D +1.0%", y: 102 },
      ],
      { minGap: FAN_LABEL_GAP, top: 20, bottom: 400 },
    );
    assert.equal(labelsOverlap(stacked, FAN_LABEL_GAP), false);
    assert.ok(stacked.every((label) => label.y >= 20 && label.y <= 400));
    assert.ok(stacked.filter((label) => label.leader).length >= 2);
    const wide = fanChart(catalog, "2000", 1100);
    assert.equal(labelsOverlap(wide.labels, FAN_LABEL_GAP), false);
    assert.equal(wide.labels.length, wide.lines.length);
    const phone = fanChart(catalog, "2000", 360);
    assert.equal(labelsOverlap(phone.labels, FAN_MOBILE_GAP), false);
    const labeled = mobileLabeledIds(phone.lines);
    assert.equal(labeled.length, 7);
    assert.ok(labeled.includes("headline-cpi"));
    assert.ok(labeled.includes("hospital-services"));
    assert.ok(labeled.includes("televisions"));
    assert.equal(phone.labels.length, 7);
    const since2020 = fanChart(catalog, "2020", 1100);
    assert.ok(since2020.labels.some((label) => label.id === SMARTPHONES_ID && /−64\.7%/.test(label.text)));
    assert.equal(fanChart(catalog, "2000", 1100).labels.some((label) => label.id === SMARTPHONES_ID), false);
    for (const window of FAN_WINDOWS) {
      for (const size of FAN_SIZES) {
        const drawn = fanChart(catalog, window, size);
        const fontSize = size === 360 ? 11 : size === 720 ? 12 : 13;
        const minGap = size === 360 ? FAN_MOBILE_GAP : size === 720 ? 15 : FAN_LABEL_GAP;
        assert.equal(
          labelsClip(drawn.labels, { x: drawn.payload.plot.right + 10, fontSize, width: drawn.payload.plot.width }),
          false,
          `${window} ${size}`,
        );
        assert.equal(drawn.svg.includes(`font-size="${fontSize}"`), true);
        assert.equal(labelsOverlap(drawn.labels, minGap), false, `${window} ${size} overlap`);
      }
    }
    assert.match(fanChart(catalog, "2000", 360).labels.find((label) => label.id === "hospital-services")?.text ?? "", /Hospital ▲ \+314\.2%/);
    const maxWide = fanChart(catalog, "max", 1100);
    assert.equal(maxWide.payload.scale, "log-index");
    assert.match(maxWide.labels.find((label) => label.id === "headline-cpi")?.text ?? "", /’13/);
    assert.match(maxWide.svg, /1913/);
    assert.match(maxWide.svg, /times the starting price|first published month/);
  });
});

describe("fan fetch pipeline", () => {
  it("requests 20-year windows from 1913 and keeps stored months a later pull omitted", () => {
    assert.deepEqual(blsYearWindows(2000, 2026, 20), [
      { startyear: 2000, endyear: 2019 },
      { startyear: 2020, endyear: 2026 },
    ]);
    assert.deepEqual(fanApiWindows(new Date("2026-12-22T00:00:00Z")), [
      { startyear: 1913, endyear: 1932 },
      { startyear: 1933, endyear: 1952 },
      { startyear: 1953, endyear: 1972 },
      { startyear: 1973, endyear: 1992 },
      { startyear: 1993, endyear: 2012 },
      { startyear: 2013, endyear: 2026 },
    ]);
    assert.equal(blsRegistrationKey({}), undefined);
    assert.equal(blsRegistrationKey({ BLS_API_KEY: "   " }), undefined);
    assert.equal(blsRegistrationKey({ BLS_API_KEY: "secret-key" }), "secret-key");
    assert.equal(fanCategoryFile("CUUR0000SA0"), "cu.data.1.AllItems");
    assert.throws(() => fanCategoryFile("NOPE"));
    const merged = insertSkippedPeriods(
      mergeFanRows([
        [
          { date: "2025-09-01", value: 100 },
          { date: "2025-11-01", value: 102 },
        ],
        [{ date: "2026-01-01", value: 103 }],
      ]),
      "monthly",
    );
    assert.deepEqual(
      merged.map((row) => [row.date, row.value]),
      [
        ["2025-09-01", 100],
        ["2025-10-01", null],
        ["2025-11-01", 102],
        ["2025-12-01", null],
        ["2026-01-01", 103],
      ],
    );
    const preserved = mergePreservingHistory(
      [{ date: "2000-01-01", value: 101 }, { date: "2020-01-01", value: 200 }],
      [{ date: "1913-01-01", value: 9.8 }, { date: "2000-01-01", value: 100 }],
    );
    assert.deepEqual(
      preserved.map((row) => [row.date, row.value]),
      [
        ["1913-01-01", 9.8],
        ["2000-01-01", 101],
        ["2020-01-01", 200],
      ],
    );
    const built = buildFanSeries(
      FAN_SPECS[1],
      parseCuSeriesCatalog("series_id\tfoo\tbar\tseasonal_code\tperiodicity_code\tbaz\tbase_period\tseries_title\tx\tbegin_year\tbegin_period\tend_year\tend_period\nCUUR0000SEMD01\t.\t.\tU\tR\t.\tDecember 1996=100\tHospital services\t.\t1996\tM12\t2026\tM11\n"),
      [[{ date: "2000-01-01", value: 100 }], [{ date: "2020-01-01", value: 200 }]],
      "2026-12-22",
      "2026-12-22",
      { kind: "api", startYear: 1913, endYear: 2026 },
      [{ date: "1996-12-01", value: 100 }],
    );
    assert.equal(built.observations.find((row) => row.date === "2019-12-01")?.value, null);
    assert.equal(built.observations.find((row) => row.date === "1996-12-01")?.value, 100);
    assert.equal(built.observations.find((row) => row.date === "2000-01-01")?.value, 100);
    assert.equal(built.observations.find((row) => row.date === "2020-01-01")?.value, 200);
    assert.equal(built.gap_treatment, "none");
    assert.match(built.method_notes, /Earlier stored months are kept/);
  });
});

describe("fan homepage section", () => {
  it("places the fan after the Price Board and before Where AI, with both windows and no causal AI copy", async () => {
    const html = await homeHtml();
    const board = html.indexOf('class="price-board"');
    const century = html.indexOf('id="chart-of-the-century"');
    const inflation = html.indexOf('id="real-inflation"');
    const where = html.indexOf('id="where-ai-helps"');
    assert.ok(board >= 0 && century > board && where > century && inflation > where);
    assert.match(html, /What got more expensive, what got cheaper/);
    assert.match(html, /Price change <span class="century-since">since Jan 2000<\/span>/);
    assert.match(html, /Since 2000/);
    assert.match(html, /Since 2020/);
    assert.match(html, />Max</);
    assert.match(html, /data-window="max"/);
    assert.match(html, /data-window="2000" aria-pressed="true"/);
    assert.match(html, /Rose faster than CPI/);
    assert.match(html, /Fell or rose slower than CPI/);
    assert.match(html, /dashed Official CPI/);
    assert.match(html, /U\.S\. Bureau of Labor Statistics, CPI-U, not seasonally adjusted/);
    assert.match(html, /% change since Jan 2000/);
    assert.match(html, /Oct 2025 not published by BLS/);
    assert.match(html, /BLS smartphones index starts Dec 2019/);
    assert.match(html, /size-wide/);
    assert.match(html, /−64\.7%/);
    assert.match(html, /\+314\.2%/);
    const section = html.slice(century, where);
    assert.equal(section.includes("—"), false);
    assert.equal(/because of AI|AI caused|AI moved|driven by AI/i.test(section), false);
    assert.match(stylesheet, /min-height:\s*44px/);
    assert.match(html, /century-rank-annual/);
    assert.match(html, /%\s*\/yr|%\/yr/);
    assert.match(stylesheet, /\.century-rank-annual/);
    assert.match(stylesheet, /\.century-ranks \{[\s\S]*display:\s*grid/);
    assert.match(html, /<script src="\/fan-charts\.js" defer>/);
    assert.match(html, /<script src="\/fan\.js" defer>/);
    assert.match(fanScript, /century-since/);
    assert.match(renderFanChart(), /chart-of-the-century/);
    const source = await readFile(path.join(process.cwd(), "scripts/fetch-fan.ts"), "utf8");
    assert.match(source, /stored/);
    assert.match(source, /fetchFan\(new Date\(\), stored\)/);
    assert.match(fanScript, /fan-charts-max\.js/);
    assert.match(html, /from each series/);
  });

  it("draws isolated published months as dots and does not connect across gaps", () => {
    const svg = fanChart(catalog, "max", 1100).svg;
    const tvs = series("televisions");
    const beforeMonthly = tvs.observations.filter((row) => row.date < "1966-12-01" && row.value !== null);
    assert.equal(beforeMonthly.length, 60);
    assert.equal(tvs.observations.find((row) => row.date === "1950-12-01")?.value !== null, true);
    const isolatedIds = ["electricity", "motor-vehicle-insurance", "televisions"] as const;
    let isolated = 0;
    let dots = 0;
    for (const id of isolatedIds) {
      const line = fanLines(catalog, "max").find((item) => item.id === id);
      assert.ok(line, id);
      isolated += pathSegments(line.points).filter((segment) => segment.length === 1).length;
      dots += [...svg.matchAll(new RegExp(`class="fan-dot" data-series="${id}"`, "g"))].length;
      for (const path of svg.matchAll(new RegExp(`class="fan-line" data-series="${id}" d="([^"]*)"`, "g"))) {
        assert.match(path[1] ?? "", /L/, `${id} path should connect at least two months`);
      }
    }
    assert.equal(isolated, 227);
    assert.equal(dots, isolated);
    assert.ok([...svg.matchAll(/class="fan-dot" data-series="televisions"/g)].length >= 60);
  });

  it("gives the Max plot most of the chart width on a phone and a tablet-width drawing", () => {
    const phone = fanChart(catalog, "max", 360);
    const plotWidth = phone.payload.plot.right - phone.payload.plot.left;
    assert.ok(plotWidth >= 180, `phone Max plot is ${plotWidth}px of ${phone.payload.plot.width}`);
    assert.ok(plotWidth / phone.payload.plot.width >= 0.5, `phone Max plot is ${plotWidth} of ${phone.payload.plot.width}`);
    const tablet = fanChart(catalog, "max", 720);
    const tabletPlot = tablet.payload.plot.right - tablet.payload.plot.left;
    assert.equal(tablet.payload.plot.width, 720);
    assert.ok(tabletPlot >= 420, `tablet Max plot is ${tabletPlot}px`);
    assert.ok(tabletPlot / 720 >= 0.58, `tablet Max plot is ${tabletPlot} of 720`);
    assert.match(renderFanChart(), /data-fan-size="720"/);
    assert.match(stylesheet, /century-sizes[\s\S]*size-720/);
  });

  it("labels every Max readout value with its start date and compares CPI over the same span", () => {
    const drawn = fanChart(catalog, "max", 1100);
    const hospital = drawn.payload.series.find((row) => row.id === "hospital-services");
    const cpi = drawn.payload.series.find((row) => row.id === "headline-cpi");
    assert.ok(hospital && cpi);
    assert.equal(hospital.startDate, "1996-12-01");
    assert.equal(cpi.startDate, "1913-01-01");
    const startIndex = drawn.payload.months.indexOf(hospital.startDate);
    const last = drawn.payload.months.length - 1;
    assert.ok(startIndex >= 0);
    const cpiAtStart = cpi.percents[startIndex];
    const cpiAtEnd = cpi.percents[last];
    assert.ok(cpiAtStart != null && cpiAtEnd != null);
    const startIndexValue = 100 * (1 + cpiAtStart / 100);
    const endIndexValue = 100 * (1 + cpiAtEnd / 100);
    const sameSpan = (endIndexValue / startIndexValue - 1) * 100;
    assert.match(fanScript, /from \$\{formatMonth\(item\.startDate\)\}/);
    assert.match(fanScript, /from \$\{formatMonth\(cpiStartDate\)\}|Official CPI \$\{[^}]*\} from/);
    assert.match(fanScript, /100 \* \(1 \+ |rebase|sameSpan|item\.startDate/);
    assert.ok(Math.abs(sameSpan) > 0);
    assert.notEqual(Math.round(sameSpan * 10) / 10, Math.round(cpiAtEnd * 10) / 10);
  });

  it("explains Max in plain words and puts the mixed axis next to the chart", async () => {
    const html = await homeHtml();
    const century = html.slice(html.indexOf('id="chart-of-the-century"'), html.indexOf('id="where-ai-helps"'));
    assert.equal(century.includes("Color follows the selected window, not a fixed list."), false);
    assert.match(century, /rose faster than CPI in this window|Red rose faster/i);
    assert.match(century, /century-axis-note/);
    assert.match(century, /×2 means twice|twice the starting price/i);
    assert.match(century, /−50% means half|half the starting price/i);
  });

  it("does not apply a late Max load after the user left, and failed loads can retry", () => {
    assert.match(fanScript, /wantedWindow|pendingWindow|requestedWindow/);
    assert.match(fanScript, /if \(windowId === "max"\)/);
    assert.match(fanScript, /maxLoading = null/);
    assert.match(fanScript, /Try again|Retry|failed to load/i);
    assert.equal(/loadMaxCharts\(\)\.then\(go\)\.catch\(\(\) => go\(\)\)/.test(fanScript), false);
  });
});
