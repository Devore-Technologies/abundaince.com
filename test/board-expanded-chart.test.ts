import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { boardCompareChart, firstPublished } from "../src/chart/index.ts";
import { EVENT_TOP, eventFitsFrame, eventMarksClip, eventMarksOverlap, placeEventLabels, type PlacedEvent } from "../src/chart/events.ts";
import type { Series } from "../src/schema/index.ts";
import { headlineCpiAnnuals } from "../src/templates/cpi-annual.ts";
import { BOARD_IDS, boardItemName } from "../src/templates/board.ts";
import {
  BOARD_RANGES,
  SHORT_BOARD_EVENTS,
  alignedItemCpi,
  eventsForBoard,
  rangeFromSeries,
} from "../src/templates/board-range.ts";
import { boardScript, renderSite, stylesheet } from "../src/templates/index.ts";
import { formatMagnitude } from "../src/templates/stats.ts";
import { validateSeries } from "../src/validate/index.ts";

async function loadSeries(): Promise<Series[]> {
  const directory = path.join(process.cwd(), "data", "series");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  const series: Series[] = [];
  for (const file of files) {
    const parsed = JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series;
    assert.deepEqual(validateSeries(parsed, file), [], file);
    series.push(parsed);
  }
  return series;
}

function ticker(html: string, id: string): string {
  const start = html.indexOf(`data-id="${id}"`);
  assert.ok(start >= 0, id);
  const article = html.lastIndexOf("<article", start);
  const end = html.indexOf("</article>", start);
  assert.ok(article >= 0 && end > article, id);
  return html.slice(article, end + "</article>".length);
}

function svgEventLabels(svg: string): PlacedEvent[] {
  return [...svg.matchAll(/<text class="event-label" x="([\d.]+)" y="([\d.]+)" text-anchor="(start|middle|end)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    x: Number(match[1]),
    y: Number(match[2]),
    anchor: (match[3] ?? "middle") as PlacedEvent["anchor"],
    label: match[4] ?? "",
    tier: 0,
    hidden: false,
  }));
}

function dayNumber(date: string): number {
  return Math.floor(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86400000);
}

function xOfWindow(minDate: string, maxDate: string, left: number, plotWidth: number): (date: string) => number {
  const xMin = dayNumber(minDate);
  const xMax = dayNumber(maxDate);
  return (date) => (xMax === xMin ? left + plotWidth / 2 : left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
}

function cpiFromDrawer(rowHtml: string): { subtitle: string; readout: string } {
  const subtitle = rowHtml.match(/compared with [↑↓▲▼] ([+\−]\d+\.\d%) for official CPI/)?.[1] ?? "";
  const readout = rowHtml.match(/board-readout-cpi">CPI ([+\−]\d+\.\d%)/)?.[1] ?? "";
  return { subtitle, readout };
}

describe("event marker placement", () => {
  it("never lets two event labels occupy the same pixels when marks sit under 78px apart", () => {
    const placed = placeEventLabels(
      [
        { date: "2020-03-01", label: "COVID '20" },
        { date: "2022-11-01", label: "ChatGPT '22" },
      ],
      (date) => (date.startsWith("2020") ? 100 : 109),
      { width: 360, left: 48, right: 102, top: EVENT_TOP },
      "1963-01-01",
      "2026-10-01",
    );
    assert.equal(placed.length, 2);
    assert.equal(eventMarksOverlap(placed), false);
    assert.equal(eventMarksClip(placed, 360), false);
    const shown = placed.filter((item) => !item.hidden && item.label);
    assert.equal(shown.length, 2);
    assert.equal(eventMarksOverlap(shown), false, "close labels must not occupy the same pixels");
  });

  it("staggers Ukraine '22 and ChatGPT '22 on short-window 360 and 720 charts without clipping", () => {
    const short = [...SHORT_BOARD_EVENTS];
    const minDate = "2020-01-01";
    const maxDate = "2026-11-01";
    for (const size of [360, 720] as const) {
      const left = size === 720 ? 56 : 48;
      const right = 118;
      const plotWidth = size - left - right;
      const placed = placeEventLabels(
        short,
        xOfWindow(minDate, maxDate, left, plotWidth),
        { width: size, left, right, top: EVENT_TOP },
        minDate,
        maxDate,
      );
      const shown = placed.filter((item) => !item.hidden && item.label);
      assert.equal(shown.length, 4, `${size}px missing short-window labels ${JSON.stringify(shown)}`);
      assert.equal(eventMarksOverlap(placed), false, `${size}px overlap ${JSON.stringify(shown)}`);
      assert.equal(eventMarksClip(placed, size), false, `${size}px clipped ${JSON.stringify(shown)}`);
      for (const item of shown) assert.equal(eventFitsFrame(item, size), true, `${size}px ${item.label} clips`);
      const ukraine = shown.find((item) => item.label.startsWith("Ukraine"));
      const chatgpt = shown.find((item) => item.label.startsWith("ChatGPT") || item.label.startsWith("GPT"));
      assert.ok(ukraine, `${size}px missing Ukraine`);
      assert.ok(chatgpt, `${size}px missing ChatGPT`);
      assert.notEqual(ukraine?.y, chatgpt?.y, `${size}px Ukraine and ChatGPT share a tier`);
    }
  });

  it("keeps Max markers collision-free on New-home price, Ground beef, and short post-2020 series", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const cpi = byId.get("cpi-u-headline");
    assert.ok(cpi);
    const latest = [...cpi.observations].reverse().find((observation) => observation.value !== null)?.date ?? "";
    const cases = [
      { id: "new-home-price", labels: ["Oil '73", "Crash '08", "COVID '20"] },
      { id: "beef", labels: ["Crash '08", "COVID '20"] },
      { id: "llm-token-mmlu-gpt3-blend", labels: ["Ukraine '22", "ChatGPT '22", "Tariffs '25"] },
    ] as const;
    for (const itemCase of cases) {
      const item = byId.get(itemCase.id);
      assert.ok(item, itemCase.id);
      const from = firstPublished(item)?.date;
      assert.ok(from, itemCase.id);
      const events = eventsForBoard("max", undefined, latest, from);
      assert.deepEqual(events.map((event) => event.label), [...itemCase.labels], itemCase.id);
      for (const size of [360, 720] as const) {
        const svg: string = boardCompareChart(item, { ...cpi, title: "Official CPI" }, from, size, events).svg;
        const labels = svgEventLabels(svg);
        assert.ok(labels.length >= 1, `${itemCase.id} ${size}px missing event labels`);
        assert.equal(eventMarksOverlap(labels), false, `${itemCase.id} ${size}px overlap ${JSON.stringify(labels)}`);
        assert.equal(eventMarksClip(labels, size), false, `${itemCase.id} ${size}px clipped ${JSON.stringify(labels)}`);
        for (const expected of itemCase.labels) {
          const pattern = expected.startsWith("ChatGPT")
            ? /ChatGPT '22|GPT '22/
            : expected.startsWith("Ukraine")
              ? /Ukraine(?: '22)?/
              : new RegExp(expected.replace("'", "\\'"));
          assert.match(svg, pattern, `${itemCase.id} ${size}px missing ${expected}`);
        }
        if (itemCase.id === "new-home-price" || itemCase.id === "beef") {
          assert.equal(svg.includes("ChatGPT"), false, `${itemCase.id} Max should not pin ChatGPT`);
          assert.equal(svg.includes("Ukraine"), false, `${itemCase.id} Max should not pin Ukraine`);
        }
        assert.match(svg, /class="event-mark"/);
        assert.match(svg, /fill="var\(--muted\)"/);
      }
    }
    const home = firstPublished(byId.get("new-home-price")!)?.date ?? "";
    const maxEvents = eventsForBoard("max", undefined, latest, home);
    assert.deepEqual(maxEvents.map((event) => event.label), ["Oil '73", "Crash '08", "COVID '20"]);
    const since2020 = eventsForBoard("2020", "2020-01-01", latest, home);
    assert.deepEqual(since2020.map((event) => event.label), ["COVID '20", "Ukraine '22", "ChatGPT '22", "Tariffs '25"]);
    const since2000 = eventsForBoard("2000", "2000-01-01", latest, home);
    assert.deepEqual(since2000.map((event) => event.label), ["Crash '08", "COVID '20", "ChatGPT '22"]);
    const since2008 = eventsForBoard("2008", "2008-01-01", latest, home);
    assert.deepEqual(since2008.map((event) => event.label), ["Crash '08", "COVID '20", "ChatGPT '22"]);
    const since1980 = eventsForBoard("1980", "1980-01-01", latest, home);
    assert.deepEqual(since1980.map((event) => event.label), ["Crash '08", "COVID '20", "ChatGPT '22"]);
    for (const size of [360, 720] as const) {
      const svg: string = boardCompareChart(byId.get("new-home-price")!, { ...cpi, title: "Official CPI" }, "2000-01-01", size, since2000).svg;
      const labels = svgEventLabels(svg);
      assert.equal(eventMarksOverlap(labels), false, `2000 ${size}px overlap ${JSON.stringify(labels)}`);
      assert.equal(eventMarksClip(labels, size), false, `2000 ${size}px clipped ${JSON.stringify(labels)}`);
      assert.match(svg, /Crash '08/);
      assert.match(svg, /COVID/);
      assert.match(svg, /ChatGPT '22|GPT '22/);
      assert.equal(svg.includes("Ukraine"), false, `2000 ${size}px should not pin Ukraine`);
    }
    for (const [range, from, events] of [["2008", "2008-01-01", since2008], ["1980", "1980-01-01", since1980]] as const) {
      for (const size of [360, 720] as const) {
        const svg: string = boardCompareChart(byId.get("new-home-price")!, { ...cpi, title: "Official CPI" }, from, size, events).svg;
        const labels = svgEventLabels(svg);
        assert.equal(eventMarksOverlap(labels), false, `${range} ${size}px overlap ${JSON.stringify(labels)}`);
        assert.equal(eventMarksClip(labels, size), false, `${range} ${size}px clipped ${JSON.stringify(labels)}`);
        assert.match(svg, /Crash '08/);
        assert.match(svg, /COVID/);
        assert.equal(svg.includes("Oil"), false, `${range} ${size}px should not pin Oil '73`);
        assert.equal(svg.includes("Ukraine"), false, `${range} ${size}px should not pin Ukraine`);
      }
    }
  });
});

describe("subtitle CPI matches default readout CPI", () => {
  it("matches to the decimal for every board series and timeframe", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const cpi = byId.get("cpi-u-headline");
    assert.ok(cpi);
    const latest = [...cpi.observations].reverse().find((observation) => observation.value !== null)?.date ?? "";
    let checked = 0;
    for (const id of BOARD_IDS) {
      const item = byId.get(id);
      if (!item || item.status !== "available") continue;
      for (const range of BOARD_RANGES) {
        const annuals = headlineCpiAnnuals();
        const aligned = alignedItemCpi(item, cpi, rangeFromSeries(range, item, latest), annuals);
        if (!aligned) continue;
        const from = aligned.startDate;
        const chart = boardCompareChart(item, { ...cpi, title: "Official CPI" }, from, 360, [], annuals);
        const last = [...chart.points].reverse().find((point) => point.seriesIndex === 0 && point.cpiPercent != null);
        assert.ok(last, `${id} ${range} missing last overlapping CPI point`);
        assert.equal(last.cpiPercent, aligned.cpiPercent, `${id} ${range}: last-point CPI ${last.cpiPercent} vs aligned ${aligned.cpiPercent}`);
        const subtitle = formatMagnitude(aligned.cpiPercent);
        const readout = formatMagnitude(last.cpiPercent ?? Number.NaN);
        assert.equal(subtitle, readout, `${id} ${range}: subtitle CPI ${subtitle} vs readout ${readout}`);
        checked += 1;
      }
    }
    assert.ok(checked >= BOARD_IDS.length, `only checked ${checked} series/range pairs`);
  });

  it("prints the same CPI percent in the expanded drawer subtitle and readout on the default home page", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    for (const id of BOARD_IDS) {
      if (!home.html.includes(`data-id="${id}"`)) continue;
      const row = ticker(home.html, id);
      const pair = cpiFromDrawer(row);
      assert.equal(pair.subtitle, pair.readout, `${boardItemName(id)} subtitle ${pair.subtitle} vs readout ${pair.readout}`);
      if (pair.subtitle) assert.match(pair.subtitle, /\d+\.\d%/);
    }
  });
});

describe("expanded chart CSS and script guards", () => {
  it("pins board theme tokens, clips the crosshair, and uses :focus-visible instead of :focus rings", () => {
    assert.match(stylesheet, /:root \{[\s\S]*--chart-surface:\s*#ffffff/);
    assert.match(stylesheet, /:root \{[\s\S]*--ink:\s*#26251e/);
    assert.match(stylesheet, /:root \{[\s\S]*--muted:\s*#57544c/);
    assert.match(stylesheet, /html\[data-theme="dark"\] \{[\s\S]*--chart-surface:\s*#26251e/);
    assert.match(stylesheet, /\.board-chart-card \.chart-sizes \{[\s\S]*overflow:\s*hidden/);
    assert.match(stylesheet, /body\.board \.ticker-drawer figure\.chart \{[\s\S]*overflow:\s*hidden/);
    assert.match(stylesheet, /body\.board \.board-legend[\s\S]*color:\s*var\(--ink\)/);
    assert.match(stylesheet, /figure\.chart:focus \{[\s\S]*outline:\s*none/);
    assert.match(stylesheet, /figure\.chart:focus-visible \{[\s\S]*outline:\s*2px solid var\(--focus\)/);
    assert.equal(/figure\.chart:focus\s*\{[^}]*outline:\s*3px/.test(stylesheet), false);
    assert.match(boardScript, /placeEventLabels/);
    assert.match(boardScript, /alignedCpiPercent/);
    assert.match(boardScript, /data-plot-top/);
    assert.match(boardScript, /data-plot-bottom/);
    assert.match(boardScript, /EVENT_TOP/);
  });
});
