import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { Series } from "../src/schema/index.ts";
import {
  barWidths,
  basketAnnualRate,
  basketCardData,
  basketGap,
  DEFAULT_BASKET,
  encodeBasket,
  gapCopy,
  normalizedWeights,
  paceGapCopy,
  parseBasket,
  signedPercentLabel,
  weightedBasketRate,
} from "../src/templates/basket.ts";
import { boardDataFile } from "../src/templates/board.ts";
import { annualizedFromPercent, annualizedPercent, BOARD_RANGES, changeFromRange, formatAnnualRate, rangeFromDate, round1 } from "../src/templates/board-range.ts";
import { basketScript, boardScript, chartScript, fanScript, renderSite, stylesheet, themeScript, whereAiScript } from "../src/templates/index.ts";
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

describe("household basket math", () => {
  it("parses URL ids in catalog order, defaults when missing, and treats an empty param as none", () => {
    assert.deepEqual(parseBasket(null), [...DEFAULT_BASKET]);
    assert.deepEqual(parseBasket(undefined), [...DEFAULT_BASKET]);
    assert.deepEqual(parseBasket(""), []);
    assert.deepEqual(parseBasket("renting,childcare"), ["childcare", "renting"]);
    assert.deepEqual(parseBasket("nope,groceries,mortgage,groceries"), ["mortgage", "groceries"]);
    assert.deepEqual(parseBasket("llm-token-mmlu-gpt3-blend,beef"), []);
    assert.equal(encodeBasket(["renting", "mortgage", "groceries"]), "mortgage,groceries,renting");
  });

  it("computes a normalized weighted average and never returns NaN", () => {
    const percents = new Map([
      ["mortgage", 80] as const,
      ["groceries", 30] as const,
      ["car_insurance", 50] as const,
    ]);
    const weights = normalizedWeights(["mortgage", "groceries", "car_insurance"]);
    assert.equal(weights.get("mortgage"), 40 / 85);
    assert.equal(weights.get("groceries"), 25 / 85);
    assert.equal(weights.get("car_insurance"), 20 / 85);
    const rate = weightedBasketRate(percents, ["mortgage", "groceries", "car_insurance"]);
    assert.equal(rate, (80 * 40 + 30 * 25 + 50 * 20) / 85);
    assert.equal(Number.isFinite(rate), true);
    assert.equal(weightedBasketRate(percents, []), null);
    assert.equal(weightedBasketRate(new Map(), ["mortgage"]), null);
    assert.equal(Number.isNaN(weightedBasketRate(new Map([["mortgage", Number.NaN]]), ["mortgage"]) as number), false);
    assert.equal(weightedBasketRate(new Map([["mortgage", Number.NaN]]), ["mortgage"]), null);
  });

  it("renormalizes when a selected bill has no published percent", () => {
    const percents = new Map([
      ["mortgage", 80] as const,
      ["groceries", null] as const,
      ["car_insurance", 50] as const,
    ]);
    const rate = weightedBasketRate(percents, ["mortgage", "groceries", "car_insurance"]);
    assert.equal(rate, (80 * 40 + 50 * 20) / 60);
    assert.equal(Number.isFinite(rate), true);
  });

  it("formats the official CPI gap without NaN or an em-dash", () => {
    assert.equal(basketGap(50, 30), 20);
    assert.equal(basketGap(null, 30), null);
    assert.equal(gapCopy(3.14), "▲ +3.1%/yr faster than official inflation");
    assert.equal(gapCopy(-0.84), "▼ −0.8%/yr slower than official inflation");
    assert.equal(gapCopy(12.34, false), "▲ +12.3% faster than official inflation");
    assert.equal(gapCopy(-2.04, false), "▼ −2.0% slower than official inflation");
    assert.equal(gapCopy(0.02), "in line with official inflation");
    assert.equal(gapCopy(null), "");
    assert.equal(gapCopy(Number.NaN), "");
    assert.equal(signedPercentLabel(80.34), "▲ +80.3%");
    assert.equal(signedPercentLabel(-1.26), "▼ −1.3%");
    assert.equal(signedPercentLabel(null), "");
    assert.equal(gapCopy(12.34).includes("\u2014"), false);
    assert.equal(gapCopy(3.14).includes("pts"), false);
  });

  it("annualizes the basket from total percent over exact window years", () => {
    const years = 6.833333333333333;
    const basket = basketAnnualRate(59.4, years);
    const expected = annualizedFromPercent(59.4, years);
    assert.ok(basket != null && expected != null);
    assert.equal(basket, expected);
    assert.ok(Math.abs(basket - ((1 + 59.4 / 100) ** (1 / years) - 1) * 100) < 1e-12);
    assert.equal(formatAnnualRate(basket).includes("%/yr"), true);
    assert.equal(basketAnnualRate(59.4, 0.5), null);
    assert.equal(basketAnnualRate(null, years), null);
    assert.equal(paceGapCopy(59.4, 30.3, years, 7.0, 3.9), "▲ +3.1%/yr faster than official inflation");
    assert.equal(paceGapCopy(9.3, 3.1, years, 2.3, 3.1), "▼ −0.8%/yr slower than official inflation");
    assert.equal(paceGapCopy(12.34, 10.0, 0.5, null, null), "▲ +2.3% faster than official inflation");
  });

  it("subtracts the rounded 1-decimal %/yr figures so the three visible numbers add up", () => {
    const years = 6.833333333333333;
    assert.equal(
      paceGapCopy(59.4, 30.3, years, 7.056548692356612, 3.9448411377089654),
      "▲ +3.2%/yr faster than official inflation",
    );
    assert.equal(
      paceGapCopy(9.3, 12.5, 4, 2.2431204181691866, 3.073974738391283),
      "▼ −0.9%/yr slower than official inflation",
    );
    assert.equal(
      paceGapCopy(59.4, 30.3, years, 7.14, 3.85),
      "▲ +3.2%/yr faster than official inflation",
    );
  });

  it("keeps comparison bars on a stable 0-100 track so empty is zero width, not NaN", () => {
    assert.deepEqual(barWidths(80, 40), { basket: 100, cpi: 50 });
    assert.deepEqual(barWidths(null, null), { basket: 0, cpi: 0 });
    const empty = barWidths(Number.NaN, Number.NaN);
    assert.equal(Number.isFinite(empty.basket) && Number.isFinite(empty.cpi), true);
    assert.equal(empty.basket, 0);
  });
});

describe("household inflation card", () => {
  it("renders household-only chips as the last home section, with live percents and no AI tokens", async () => {
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const html = home.html;
    const byId = new Map(series.map((item) => [item.id, item]));
    const data = basketCardData(byId);
    assert.ok(data);
    const mortgage = byId.get("mortgage-payment-median-home");
    const groceries = byId.get("groceries");
    const cars = byId.get("car-insurance");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(mortgage && groceries && cars && cpi);
    const latest = data.updated;
    const from = rangeFromDate("2020", latest);
    const mortgagePct = changeFromRange(mortgage, from)?.percent;
    const cpiChange = changeFromRange(cpi, from);
    const cpiPct = cpiChange?.percent;
    assert.ok(mortgagePct != null && cpiPct != null && cpiChange);

    const boardAt = html.indexOf('class="price-board"');
    const centuryAt = html.indexOf('id="chart-of-the-century"');
    const helpsAt = html.indexOf('id="where-ai-helps"');
    const cardAt = html.indexOf('id="real-inflation"');
    const footerAt = html.indexOf("<footer");
    const mainEnd = html.indexOf("</main>");
    assert.ok(boardAt >= 0 && centuryAt > boardAt && helpsAt > centuryAt && cardAt > helpsAt && mainEnd > cardAt && footerAt > mainEnd);
    assert.match(html.slice(cardAt, mainEnd), /YOUR HOUSEHOLD BILLS/);
    assert.match(html.slice(cardAt, mainEnd), /What's your real inflation\?/);
    assert.equal(html.slice(cardAt, mainEnd).includes('id="where-ai-helps"'), false);
    assert.equal(html.slice(cardAt, mainEnd).includes('id="chart-of-the-century"'), false);
    assert.equal(html.includes("Show all"), false);
    assert.equal(html.includes("See more"), false);

    const card = html.slice(cardAt, mainEnd);
    assert.match(card, /What's your real inflation\?/);
    assert.match(card, /New mortgage/);
    assert.match(card, /Family groceries/);
    assert.match(card, /Car insurance/);
    assert.equal(card.includes("Bought home after 2020"), false);
    assert.equal(card.includes("2 cars"), false);
    assert.match(card, /Childcare/);
    assert.match(card, />Renting</);
    assert.match(card, /\+ Add a bill/);
    assert.match(card, /class="basket-row"/);
    assert.match(card, /class="basket-add"/);
    assert.match(card, /Share my card/);
    assert.match(card, /<details class="basket-notes">/);
    assert.match(card, /<summary>How this is weighted<\/summary>/);
    assert.match(card, /Illustrative household weights/);
    assert.match(card, /motor vehicle insurance index/);
    assert.match(card, /How we measure/);
    assert.match(card, /Pick the bills you pay to compare your yearly pace against official inflation/);
    assert.match(card, /Official inflation \(CPI\)/);
    assert.match(card, /Fed target 2%/);
    assert.match(card, /since Jan 2020/);
    assert.equal(card.includes("pts above official CPI"), false);
    assert.equal(card.includes("pts below official CPI"), false);
    assert.match(card, /faster than official inflation|slower than official inflation|in line with official inflation/);
    assert.match(card, new RegExp(`▲ \\+${formatMagnitude(mortgagePct).replace(".", "\\.")}`));
    assert.match(card, new RegExp(`Official inflation \\(CPI\\)[\\s\\S]*${formatMagnitude(cpiPct).replace(".", "\\.")}`));
    const cpiAnnual = annualizedPercent(cpiChange.start, cpiChange.end, cpiChange.startDate, cpiChange.endDate);
    assert.ok(cpiAnnual != null);
    assert.match(card, new RegExp(`${formatMagnitude(cpiAnnual).replace(".", "\\.")}/yr · Fed target 2%`));
    assert.equal(card.includes("<details class=\"basket-notes\" open"), false);
    assert.equal(card.includes("llm-token"), false);
    assert.equal(card.includes("AI tokens"), false);
    assert.equal(/\bIndex \d/.test(card), false);
    assert.equal(card.includes("\u2014"), false);
    assert.match(card, /data-item="mortgage"[^>]*aria-pressed="true"/);
    assert.match(card, /data-item="groceries"[^>]*aria-pressed="true"/);
    assert.match(card, /data-item="car_insurance"[^>]*aria-pressed="true"/);
    assert.match(card, /data-item="childcare"[^>]*aria-pressed="false"/);
    assert.match(card, /data-item="renting"[^>]*aria-pressed="false"/);
    assert.match(html, /src="\/basket\.js"/);
    const css = await readFile(path.join(process.cwd(), "src/templates/site.css"), "utf8");
    assert.match(css, /\.basket-bar-fill\.basket \{[\s\S]*var\(--scarcity\)/);
    assert.match(css, /\.basket-bar-fill\.cpi \{[\s\S]*repeating-linear-gradient/);
    assert.match(css, /\.basket-row \{[\s\S]*min-height:\s*48px/);
    assert.match(css, /\.basket-row \{[\s\S]*grid-template-columns:\s*minmax\(0, 1fr\) auto auto/);
    assert.match(css, /\.basket-add \{[\s\S]*min-height:\s*44px/);
    assert.match(css, /\.basket-picker\[hidden\][\s\S]*display:\s*none/);
    assert.match(css, /\.basket-row-remove \{[\s\S]*min-width:\s*44px/);
    assert.equal(/\.basket-chip \{/.test(css), false);
    assert.match(css, /\.real-inflation-card \{[\s\S]*box-shadow:\s*none/);
  });

  it("gap copy equals rounded basket %/yr minus rounded CPI %/yr on every timeframe", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const data = basketCardData(byId);
    assert.ok(data);
    let checked = 0;
    for (const range of BOARD_RANGES) {
      const percents = new Map(data.items.map((item) => [item.id, item.percents[range]] as const));
      const basket = weightedBasketRate(percents, DEFAULT_BASKET);
      const years = data.years[range];
      const cpiAnnual = data.cpiAnnual[range];
      const basketAnnual = basketAnnualRate(basket, years);
      const copy = paceGapCopy(basket, data.cpi[range], years, basketAnnual, cpiAnnual);
      if (basketAnnual == null || cpiAnnual == null) continue;
      const expected = round1(round1(basketAnnual) - round1(cpiAnnual));
      checked += 1;
      if (Math.abs(expected) < 0.05) {
        assert.equal(copy, "in line with official inflation", range);
        continue;
      }
      const amount = `${expected > 0 ? "+" : "−"}${Math.abs(expected).toFixed(1)}%/yr`;
      const word = expected > 0 ? "faster" : "slower";
      assert.match(copy, new RegExp(`${amount.replace("+", "\\+")} ${word}`), `${range}: ${copy}`);
    }
    assert.ok(checked >= BOARD_RANGES.length);
  });

  it("hydrates row add/remove, timeframe sync, URL restore, and empty selection without NaN", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const board = boardDataFile(byId);
    const measured = await measureBasket(chrome, {
      html: home.html,
      css: stylesheet,
      board: boardScript,
      basket: basketScript,
      chart: chartScript,
      json: board.json,
      jsonPath: board.url,
    });
    assert.equal(measured.scrollWidth, 390);
    assert.equal(measured.overflow, false);
    assert.equal(measured.defaults.join(","), "mortgage,groceries,car_insurance");
    assert.deepEqual(measured.names, ["New mortgage", "Family groceries", "Car insurance"]);
    assert.equal(measured.pickerOpen, true);
    assert.equal(measured.addHiddenWhenFull, true);
    assert.equal(measured.addVisibleWhenEmpty, true);
    assert.equal(measured.defaultRate.includes("NaN"), false);
    assert.match(measured.defaultRate, /▲|▼/);
    assert.match(measured.defaultGap, /%(?:\/yr)? (faster|slower) than official inflation|in line with official inflation/);
    assert.equal(measured.defaultGap.includes("pts"), false);
    assert.match(measured.defaultPace, /%\/yr/);
    assert.match(measured.defaultCpiPace, /%\/yr · Fed target 2%/);
    assert.equal(measured.defaultCpiName, "Official inflation (CPI)");
    assert.equal(measured.toggledRate === measured.defaultRate, false);
    assert.match(measured.sharedUrl, /range=/);
    assert.match(measured.sharedUrl, /basket=mortgage,groceries,car_insurance/);
    assert.match(measured.toggledUrl, /basket=/);
    assert.match(measured.toggledUrl, /renting/);
    assert.equal(measured.emptyPrompt, "Pick at least one household bill.");
    assert.equal(measured.emptyRate, "");
    assert.equal(measured.emptyHasNaN, false);
    assert.match(measured.emptyBar, /^0(?:\.0)?%$/);
    assert.equal(measured.restored.join(","), "renting");
    assert.match(measured.restoredUrl, /basket=renting/);
    assert.equal(measured.rangeAfter1y, "1y");
    assert.equal(measured.chipAfter1y === measured.chipAfter2020, false);
    assert.equal(measured.rangeAfter2000, "2000");
    assert.equal(measured.hint2000, "since Jan 2000");
    assert.equal(measured.wideScroll, true);
    const parseTenth = (text: string): number | null => {
      const match = text.replace(/−/g, "-").match(/([+-]?\d+\.\d)/);
      return match ? Number(match[1]) : null;
    };
    for (const [id, row] of Object.entries(measured.rangePaces)) {
      const basket = parseTenth(row.basket);
      const cpi = parseTenth(row.cpi);
      const gap = parseTenth(row.gap);
      assert.ok(basket != null && cpi != null, `${id} missing pace ${JSON.stringify(row)}`);
      const expected = Math.round((basket - cpi) * 10) / 10;
      if (Math.abs(expected) < 0.05) {
        assert.match(row.gap, /in line with official inflation/, id);
        continue;
      }
      assert.equal(gap, expected, `${id}: ${basket} − ${cpi} displayed as ${row.gap}`);
    }
  });
});

async function measureBasket(chromePath: string, files: {
  html: string;
  css: string;
  board: string;
  basket: string;
  chart: string;
  json: string;
  jsonPath: string;
}): Promise<{
  scrollWidth: number;
  overflow: boolean;
  defaults: string[];
  names: string[];
  pickerOpen: boolean;
  addHiddenWhenFull: boolean;
  addVisibleWhenEmpty: boolean;
  defaultRate: string;
  defaultPace: string;
  defaultCpiPace: string;
  defaultCpiName: string;
  defaultGap: string;
  toggledRate: string;
  sharedUrl: string;
  toggledUrl: string;
  emptyPrompt: string;
  emptyRate: string;
  emptyHasNaN: boolean;
  emptyBar: string;
  restored: string[];
  restoredUrl: string;
  rangeAfter1y: string;
  chipAfter1y: string;
  chipAfter2020: string;
  rangeAfter2000: string;
  hint2000: string;
  wideScroll: boolean;
  rangePaces: Record<string, { basket: string; cpi: string; gap: string }>;
}> {
  const httpPort = await freePort();
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", `http://127.0.0.1:${httpPort}`);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(files.html);
      return;
    }
    if (url.pathname === "/styles.css") {
      response.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      response.end(files.css);
      return;
    }
    if (url.pathname === "/board.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.board);
      return;
    }
    if (url.pathname === "/basket.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.basket);
      return;
    }
    if (url.pathname === "/chart.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(files.chart);
      return;
    }
    if (url.pathname === "/where-ai.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(whereAiScript);
      return;
    }
    if (url.pathname === "/fan-charts.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end("window.FAN_CHARTS = {};\n");
      return;
    }
    if (url.pathname === "/fan.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(fanScript);
      return;
    }
    if (url.pathname === "/theme.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(themeScript);
      return;
    }
    if (url.pathname === files.jsonPath) {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(files.json);
      return;
    }
    response.writeHead(404);
    response.end("missing");
  });
  await new Promise<void>((resolve) => server.listen(httpPort, "127.0.0.1", resolve));
  const debugPort = await freePort();
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-basket-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userData}`,
    "--window-size=390,900",
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  chrome.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    const page = await waitForPage(debugPort, () => {
      if (chrome.exitCode !== null) throw new Error(`chrome exited (${chrome.exitCode}): ${stderr.trim()}`);
    });
    const cdp = await openCdp(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/` });
    await waitFor(cdp, `document.readyState === "complete" && Boolean(document.querySelector(".ticker")?._boardPoints?.length) && document.querySelectorAll(".basket-row").length >= 5 && Boolean(document.querySelector(".basket-add"))`);
    const snapshot = await evalPage(cdp, `(() => {
      const card = document.querySelector("#real-inflation");
      const rows = [...document.querySelectorAll(".basket-row")];
      const defaults = rows.filter((row) => row.getAttribute("aria-pressed") === "true" && !row.hidden).map((row) => row.getAttribute("data-item"));
      const rate = document.querySelector(".basket-figure:not(.cpi) .basket-figure-value")?.textContent.trim() || "";
      const pace = document.querySelector(".basket-figure:not(.cpi) .basket-figure-pace")?.textContent.trim() || "";
      const cpiPace = document.querySelector(".basket-figure.cpi .basket-figure-pace")?.textContent.trim() || "";
      const cpiName = document.querySelector(".basket-figure.cpi .basket-figure-name")?.textContent.trim() || "";
      const gap = document.querySelector(".basket-gap")?.textContent.trim() || "";
      const names = rows.filter((row) => !row.hidden).map((row) => row.querySelector(".basket-row-name")?.textContent.trim());
      const rangePaces = {};
      for (const id of ["2020", "1y", "chatgpt", "2008", "2000", "1980", "max"]) {
        window.dispatchEvent(new CustomEvent("abundaince:range", { detail: { range: id } }));
        rangePaces[id] = {
          basket: document.querySelector(".basket-figure:not(.cpi) .basket-figure-pace")?.textContent.trim() || "",
          cpi: document.querySelector(".basket-figure.cpi .basket-figure-pace")?.textContent.trim() || "",
          gap: document.querySelector(".basket-gap")?.textContent.trim() || "",
        };
      }
      window.dispatchEvent(new CustomEvent("abundaince:range", { detail: { range: "2020" } }));
      document.querySelector(".basket-share")?.click();
      const sharedUrl = location.search;
      const add = document.querySelector(".basket-add");
      const picker = document.querySelector(".basket-picker");
      if (add?.getAttribute("aria-expanded") !== "true") add?.click();
      const pickerOpen = add?.getAttribute("aria-expanded") === "true" && picker?.hidden === false;
      document.querySelector('.basket-pick[data-item="renting"]')?.click();
      const toggledRate = document.querySelector(".basket-figure:not(.cpi) .basket-figure-value")?.textContent.trim() || "";
      const toggledUrl = location.search;
      const addHiddenWhenFull = (() => {
        if (add?.getAttribute("aria-expanded") !== "true") add?.click();
        document.querySelector('.basket-pick[data-item="childcare"]')?.click();
        return add?.hidden === true;
      })();
      for (const row of [...document.querySelectorAll(".basket-row")].filter((item) => !item.hidden)) {
        row.querySelector(".basket-row-remove")?.click();
      }
      const emptyPrompt = document.querySelector(".basket-empty")?.textContent.trim() || "";
      const emptyRate = document.querySelector(".basket-figure:not(.cpi) .basket-figure-value")?.textContent.trim() || "";
      const emptyHidden = document.querySelector(".basket-readout")?.hidden === true;
      const emptyBar = document.querySelector(".basket-bar-fill.basket")?.style.width || "";
      const addVisibleWhenEmpty = document.querySelector(".basket-add")?.hidden === false;
      const body = document.body.innerText;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        overflow: document.documentElement.scrollWidth > 390,
        defaults,
        names,
        pickerOpen,
        addHiddenWhenFull,
        addVisibleWhenEmpty,
        defaultRate: rate,
        defaultPace: pace,
        defaultCpiPace: cpiPace,
        defaultCpiName: cpiName,
        defaultGap: gap,
        toggledRate,
        toggledUrl,
        emptyPrompt,
        emptyRate,
        emptyHasNaN: /NaN/.test(body) || /NaN/.test(emptyRate),
        emptyBar,
        emptyHidden,
        sharedUrl,
        rangePaces,
        chipAfter2020: rows.find((row) => row.getAttribute("data-item") === "mortgage")?.querySelector(".basket-row-pct")?.textContent.trim() || "",
      };
    })()`);
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${httpPort}/?range=max&basket=renting` });
    await waitFor(cdp, `document.readyState === "complete" && Boolean(document.querySelector(".ticker")?._boardPoints?.length) && document.querySelector('.basket-row[data-item="renting"]')?.getAttribute("aria-pressed") === "true" && document.querySelector('.basket-row[data-item="renting"]')?.hidden === false`);
    const restored = await evalPage(cdp, `(() => {
      const rows = [...document.querySelectorAll(".basket-row")];
      const pressed = rows.filter((row) => row.getAttribute("aria-pressed") === "true" && !row.hidden).map((row) => row.getAttribute("data-item"));
      const select = document.querySelector("#board-range");
      const before = rows.find((row) => row.getAttribute("data-item") === "mortgage")?.querySelector(".basket-row-pct")?.textContent.trim() || "";
      if (select) {
        select.value = "1y";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const after = rows.find((row) => row.getAttribute("data-item") === "mortgage")?.querySelector(".basket-row-pct")?.textContent.trim() || "";
      const rangeAfter1y = document.querySelector("#real-inflation")?.getAttribute("data-range") || "";
      if (select) {
        select.value = "2000";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const after2000 = document.querySelector("#real-inflation")?.getAttribute("data-range") || "";
      const hint2000 = document.querySelector(".basket-figure:not(.cpi) .basket-figure-hint")?.textContent.trim() || "";
      return {
        restored: pressed,
        restoredUrl: location.search,
        rangeAfter1y,
        chipAfter1y: after,
        chipBefore: before,
        rangeAfter2000: after2000,
        hint2000,
      };
    })()`);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 768, height: 900, deviceScaleFactor: 1, mobile: true });
    await wait(200);
    const mid = await evalPage(cdp, `document.documentElement.scrollWidth <= innerWidth`);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await wait(200);
    const wide = await evalPage(cdp, `document.documentElement.scrollWidth <= innerWidth`);
    cdp.close();
    return {
      scrollWidth: snapshot.scrollWidth,
      overflow: snapshot.overflow,
      defaults: snapshot.defaults,
      names: snapshot.names,
      pickerOpen: snapshot.pickerOpen,
      addHiddenWhenFull: snapshot.addHiddenWhenFull,
      addVisibleWhenEmpty: snapshot.addVisibleWhenEmpty,
      defaultRate: snapshot.defaultRate,
      defaultPace: snapshot.defaultPace,
      defaultCpiPace: snapshot.defaultCpiPace,
      defaultCpiName: snapshot.defaultCpiName,
      defaultGap: snapshot.defaultGap,
      toggledRate: snapshot.toggledRate,
      sharedUrl: snapshot.sharedUrl,
      toggledUrl: snapshot.toggledUrl,
      emptyPrompt: snapshot.emptyPrompt,
      emptyRate: snapshot.emptyRate,
      emptyHasNaN: snapshot.emptyHasNaN,
      emptyBar: snapshot.emptyBar,
      restored: restored.restored,
      restoredUrl: restored.restoredUrl,
      rangeAfter1y: restored.rangeAfter1y,
      chipAfter1y: restored.chipAfter1y,
      chipAfter2020: snapshot.chipAfter2020,
      rangeAfter2000: restored.rangeAfter2000,
      hint2000: restored.hint2000,
      wideScroll: mid === true && wide === true,
      rangePaces: snapshot.rangePaces,
    };
  } finally {
    if (chrome.exitCode === null) chrome.kill("SIGTERM");
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  cdp: { send: (method: string, params?: object) => Promise<any> },
  expression: string,
  timeout = 20_000,
): Promise<void> {
  const deadline = Date.now() + timeout;
  let last: unknown;
  while (Date.now() < deadline) {
    last = await evalPage(cdp, expression);
    if (last) return;
    await wait(100);
  }
  throw new Error(`timed out waiting for ${expression} (last=${String(last)})`);
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function waitForPage(port: number, onTick?: () => void): Promise<{ webSocketDebuggerUrl: string }> {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    onTick?.();
    try {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json()) as { type?: string; webSocketDebuggerUrl?: string }[];
      const page = pages.find((item) => item.type === "page" && item.webSocketDebuggerUrl) ?? pages.find((item) => item.webSocketDebuggerUrl);
      if (page?.webSocketDebuggerUrl) return { webSocketDebuggerUrl: page.webSocketDebuggerUrl };
    } catch {
      // chrome is still booting
    }
    await wait(200);
  }
  throw new Error("chrome did not open a page target");
}

async function openCdp(url: string): Promise<{ send: (method: string, params?: object) => Promise<any>; close: () => void }> {
  const ws = new WebSocket(url);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", () => reject(new Error("cdp websocket failed")), { once: true });
  });
  let next = 0;
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter?.reject(new Error(JSON.stringify(message.error)));
      else waiter?.resolve(message.result);
    }
  });
  return {
    send(method, params = {}) {
      const id = ++next;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() {
      ws.close();
    },
  };
}

async function evalPage(cdp: { send: (method: string, params?: object) => Promise<any> }, expression: string): Promise<any> {
  const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
