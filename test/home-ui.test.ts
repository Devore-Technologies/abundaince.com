import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { percentSinceChart } from "../src/chart/index.ts";
import type { Series } from "../src/schema/index.ts";
import { addMonths } from "../src/schema/index.ts";
import { renderSite, stylesheet } from "../src/templates/index.ts";
import { availableSeries } from "./support.ts";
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

function sparkArticle(html: string, seriesId: string): string {
  const start = html.indexOf(`<article class="spark"><h3><a href="/series/${seriesId}/">`);
  assert.ok(start >= 0, seriesId);
  const end = html.indexOf("</article>", start);
  assert.ok(end > start, seriesId);
  return html.slice(start, end + "</article>".length);
}

function sparkSvg(article: string): string {
  const start = article.indexOf("<svg ");
  const end = article.indexOf("</svg>");
  assert.ok(start >= 0 && end > start);
  return article.slice(start, end + "</svg>".length);
}

function plotFrame(svg: string): { top: number; bottom: number; height: number } {
  const yAxis = svg.match(/<line class="y-axis" x1="[\d.]+" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/);
  assert.ok(yAxis, "missing y-axis");
  const top = Number(yAxis[1]);
  const bottom = Number(yAxis[2]);
  return { top, bottom, height: bottom - top };
}

function pathYs(svg: string, stroke: string): number[] {
  const ys: number[] = [];
  for (const path of svg.matchAll(new RegExp(`<path d="([^"]*)" fill="none" stroke="${stroke.replaceAll("(", "\\(").replaceAll(")", "\\)")}"`, "g"))) {
    for (const pair of path[1].matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)) {
      ys.push(Number(pair[2]));
    }
  }
  assert.ok(ys.length > 0, stroke);
  return ys;
}

function yLabels(svg: string): string[] {
  return [...svg.matchAll(/<text class="y-label"[^>]*>([^<]*)<\/text>/g)].map((match) => match[1] ?? "");
}

function monthly(id: string, title: string, start: number, end: number): Series {
  const observations = [];
  let date = "2020-01-01";
  let value = start;
  const months = 24;
  const step = (end - start) / months;
  for (let index = 0; index <= months; index += 1) {
    observations.push({ date, value, provenance: "source" as const });
    date = addMonths(date, 1);
    value += step;
  }
  return availableSeries({ id, title, units: "U.S. Dollars", observations });
}

describe("home spark y-axis", () => {
  it("fits each spark to its own series so a +50% peak uses at least half the plot", () => {
    const item = monthly("beef", "Ground beef", 100, 150);
    const cpi = monthly("cpi-u-headline", "Headline CPI-U", 100, 110);
    const shared = percentSinceChart(item, cpi, "2020-01-01", { min: 0, max: 200 });
    const own = percentSinceChart(item, cpi, "2020-01-01");
    const sharedFrame = plotFrame(shared.svg);
    const ownFrame = plotFrame(own.svg);
    const sharedPeak = Math.min(...pathYs(shared.svg, "var(--plot-1)"));
    const ownPeak = Math.min(...pathYs(own.svg, "var(--plot-1)"));
    const sharedShare = (sharedFrame.bottom - sharedPeak) / sharedFrame.height;
    const ownShare = (ownFrame.bottom - ownPeak) / ownFrame.height;
    assert.ok(sharedShare < 0.5, `shared peak is ${sharedShare.toFixed(2)} of plot height`);
    assert.ok(ownShare >= 0.5, `own peak is ${ownShare.toFixed(2)} of plot height`);
    assert.notDeepEqual(yLabels(own.svg), yLabels(shared.svg));
  });

  it("prints a y-axis range on a compact percent spark", () => {
    const item = monthly("beef", "Ground beef", 100, 150);
    const cpi = monthly("cpi-u-headline", "Headline CPI-U", 100, 110);
    const chart = percentSinceChart(item, cpi);
    const labels = yLabels(chart.svg);
    assert.ok(labels.length >= 2);
    assert.ok(labels.every((label) => /%/.test(label)));
    const values = labels.map((label) => Number(label.replace("−", "-").replace("%", "")));
    assert.ok(Math.max(...values) - Math.min(...values) > 0);
  });

  it("keeps Ground beef peaked and Health insurance dipping on the home page, each with its own y-axis", async () => {
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const beef = sparkSvg(sparkArticle(home.html, "beef"));
    const health = sparkSvg(sparkArticle(home.html, "health-insurance"));
    const beefFrame = plotFrame(beef);
    const healthFrame = plotFrame(health);
    const beefYs = pathYs(beef, "var(--plot-1)");
    const healthYs = pathYs(health, "var(--plot-1)");
    const beefPeakShare = (beefFrame.bottom - Math.min(...beefYs)) / beefFrame.height;
    assert.ok(beefPeakShare >= 0.5, `Ground beef peak is ${beefPeakShare.toFixed(2)} of plot height`);
    const healthStart = healthYs[0];
    const healthLow = Math.max(...healthYs);
    assert.ok(healthLow > healthStart + healthFrame.height * 0.12, `Health insurance low ${healthLow} vs start ${healthStart}`);
    const beefLabels = yLabels(beef);
    const healthLabels = yLabels(health);
    assert.ok(beefLabels.length >= 2);
    assert.ok(healthLabels.length >= 2);
    assert.notDeepEqual(beefLabels, healthLabels);
    assert.equal(healthLabels.includes("200%"), false);
    const beefTicks = beefLabels.map((label) => Number(label.replace("−", "-").replace("%", "")));
    const healthTicks = healthLabels.map((label) => Number(label.replace("−", "-").replace("%", "")));
    assert.ok(Math.max(...beefTicks) >= 70, `Ground beef y-axis max is ${Math.max(...beefTicks)}`);
    assert.ok(Math.min(...healthTicks) <= -20, `Health insurance y-axis min is ${Math.min(...healthTicks)}`);
  });
});

describe("section nav at 390px", () => {
  it("wraps all six section links into the viewport instead of a hidden sideways scroller", async () => {
    const css = await readFile(path.join(process.cwd(), "src/templates/site.css"), "utf8");
    assert.match(css, /min-height:\s*44px/);
    assert.match(css, /min-width:\s*44px/);
    const navBlock = css.match(/\.section-nav \{([^}]+)\}/)?.[1] ?? "";
    assert.match(navBlock, /flex-wrap:\s*wrap|display:\s*grid/);
    const mobile = [...css.matchAll(/@media \(max-width: \d+px\) \{([\s\S]*?)\n\}/g)]
      .map((match) => match[1] ?? "")
      .join("\n");
    assert.match(mobile, /flex-wrap:\s*wrap|grid-template-columns:\s*repeat\(3/);
    assert.equal(/scrollbar-width:\s*none/.test(mobile) && /overflow-x:\s*auto/.test(navBlock + mobile), false);
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const nav = home.html.match(/<nav class="section-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const labels = [...nav.matchAll(/<a href="[^"]*">([^<]+)<\/a>/g)].map((match) => match[1]);
    assert.deepEqual(labels, ["Overview", "Cheaper", "Pricier", "Housing", "CPI", "Measure"]);
  });

  it("keeps all six nav link boxes inside a 390px viewport", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const nav = home.html.match(/<nav class="section-nav"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav);
    const dir = await mkdtemp(path.join(tmpdir(), "nav-390-"));
    const file = path.join(dir, "nav.html");
    await writeFile(
      file,
      `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${stylesheet}</style></head><body>${nav}<main id="content"><p>Page body</p></main></body></html>`,
    );
    const boxes = await measureNav(chrome, `file://${file}`, 390);
    assert.equal(boxes.scrollWidth <= 390, true, `page scrollWidth ${boxes.scrollWidth}`);
    assert.equal(boxes.links.length, 6);
    for (const link of boxes.links) {
      assert.ok(link.left >= 0, `${link.text} left ${link.left}`);
      assert.ok(link.right <= 390, `${link.text} right ${link.right}`);
    }
  });
});

async function measureNav(chromePath: string, url: string, width: number): Promise<{
  scrollWidth: number;
  links: { text: string; left: number; right: number }[];
}> {
  const port = await freePort();
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-nav-"));
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--remote-allow-origins=*",
    `--remote-debugging-address=127.0.0.1`,
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    `--window-size=${width},900`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  chrome.stdout?.on("data", (chunk) => {
    stdout += String(chunk);
  });
  chrome.stderr?.on("data", (chunk) => {
    stderr += String(chunk);
  });
  try {
    const page = await waitForPage(port, () => {
      if (chrome.exitCode !== null) {
        throw new Error(`chrome exited early (code ${chrome.exitCode}): ${stderr.trim() || stdout.trim() || "no output"}`);
      }
    });
    const cdp = await openCdp(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await cdp.send("Page.navigate", { url });
    await wait(500);
    const result = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const nav = document.querySelector(".section-nav");
        const links = [...nav.querySelectorAll("a")].map((a) => {
          const b = a.getBoundingClientRect();
          return { text: a.textContent.trim(), left: b.left, right: b.right };
        });
        return { scrollWidth: document.documentElement.scrollWidth, links };
      })()`,
      returnByValue: true,
    });
    cdp.close();
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const logs = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
    const exitText = chrome.exitCode !== null
      ? ` chrome exited (code ${chrome.exitCode}, signal ${chrome.signalCode}).`
      : "";
    throw new Error(`${reason}.${exitText}${logs ? ` Chrome output:\n${logs}` : ""}`);
  } finally {
    if (chrome.exitCode === null) chrome.kill("SIGTERM");
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
