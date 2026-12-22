import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { basketScript, boardScript, renderSite, stylesheet, whereAiScript } from "../src/templates/index.ts";
import {
  ALPHA_POINTS,
  FDA_YEARS,
  GPT3_POINTS,
  GPT4_POINTS,
  transcribeCosts,
  translateTokens,
} from "../src/templates/where-ai.ts";
import type { Series } from "../src/schema/index.ts";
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

async function homeHtml(): Promise<string> {
  const home = renderSite(await loadSeries()).find((page) => page.path === "index.html");
  assert.ok(home);
  return home.html;
}

function slice(html: string, id: string): string {
  const start = html.indexOf(`id="${id}"`);
  assert.ok(start >= 0, id);
  const article = html.lastIndexOf("<article", start);
  const end = html.indexOf("</article>", start);
  assert.ok(article >= 0 && end > article, id);
  return html.slice(article, end + "</article>".length);
}

describe("translate and transcribe math", () => {
  it("uses only the verified $60 and $0.07 rates for token life translations", () => {
    assert.equal(translateTokens(1_000_000).then, 60);
    assert.equal(translateTokens(1_000_000).now, 0.07);
    assert.equal(translateTokens(100_000).then, 6);
    assert.equal(translateTokens(100_000).now, 0.007);
    assert.equal(translateTokens(500).then, 0.03);
    assert.equal(translateTokens(500).now, 0.000035);
  });

  it("uses only the verified per-minute rates for transcription", () => {
    const hour = transcribeCosts(60);
    assert.equal(hour.human, 119.4);
    assert.equal(hour.aiLow, 0.27);
    assert.equal(hour.aiHigh, 0.36);
    const ten = transcribeCosts(10);
    assert.equal(ten.human, 19.9);
    assert.equal(Math.round(ten.aiLow * 100) / 100, 0.05);
    assert.equal(ten.aiHigh, 0.06);
    const long = transcribeCosts(600);
    assert.equal(long.human, 1194);
    assert.equal(long.aiLow, 2.7);
    assert.equal(long.aiHigh, 3.6);
  });
});

describe("verified series honesty", () => {
  it("keeps the exact GPT-3, GPT-4, FDA, and AlphaFold points with no extras", () => {
    assert.deepEqual(GPT3_POINTS.map((point) => [point.date, point.value, point.model]), [
      ["2021-11-20", 60, "GPT-3"],
      ["2022-09-01", 20, "GPT-3"],
      ["2023-03-06", 2, "GPT-3.5 Turbo"],
      ["2023-07-18", 0.56, "Llama-2-Chat-13B"],
      ["2023-12-01", 0.2, "Llama 2-7B"],
      ["2024-04-14", 0.13, "Llama 2-7B"],
      ["2024-07-23", 0.1, "Llama-3.1-Instruct-8B"],
      ["2024-09-24", 0.08, "Llama-3.2-Instruct-3B"],
      ["2024-10-03", 0.07, "Gemini-1.5-Flash-8B"],
    ]);
    assert.deepEqual(GPT4_POINTS.map((point) => [point.date, point.value, point.model]), [
      ["2023-03-14", 37.5, "GPT-4-0314"],
      ["2023-11-06", 15, "GPT-4 Turbo"],
      ["2024-05-13", 7.5, "GPT-4o-2024-05"],
      ["2024-05-23", 2.19, "Gemini-1.5-Pro-2024-05"],
      ["2025-02-05", 0.175, "Gemini 2.0 Flash"],
    ]);
    assert.equal(FDA_YEARS.length, 12);
    assert.equal(FDA_YEARS[0]?.year, 2015);
    assert.equal(FDA_YEARS[0]?.total, 6);
    assert.equal(FDA_YEARS.at(-1)?.year, 2026);
    assert.equal(FDA_YEARS.at(-1)?.total, 276);
    assert.equal(FDA_YEARS.at(-1)?.partial, true);
    assert.equal(ALPHA_POINTS.at(-1)?.value, 241_070_489);
    assert.equal(ALPHA_POINTS[3]?.value, 214_687_406);
    assert.equal(ALPHA_POINTS[4]?.value, 214_686_924);
  });
});

describe("where AI helps home section", () => {
  it("sits below the Price Board with the specified hook, jump pills, and four cards", async () => {
    const html = await homeHtml();
    const boardAt = html.indexOf('class="price-board"');
    const sectionAt = html.indexOf('id="where-ai-helps"');
    assert.ok(boardAt >= 0);
    assert.ok(sectionAt > boardAt);
    assert.ok(html.indexOf("</main>") > sectionAt);

    assert.match(html, /THE OTHER SIDE OF THE LEDGER/);
    assert.match(html, /Where AI is making hard things 100x to 1,000x cheaper/);
    assert.match(html, /Everyday bills went up\. At the same time, AI cut the cost of intelligence, transcription, medical screening, and biology research by orders of magnitude\./);
    assert.match(html, /href="#ai-compute-cost"[^>]*>AI Cost/);
    assert.match(html, /href="#fda-ai-devices"[^>]*>Medical/);
    assert.match(html, /href="#ai-transcription"[^>]*>Audio/);
    assert.match(html, /href="#alphafold-biology"[^>]*>Biology/);
    assert.match(html, /href="#ai-milestones"[^>]*>Milestones/);
    assert.match(html, /src="\/where-ai\.js"/);
    assert.ok(html.length < 450_000, `home HTML is ${html.length} bytes`);

    const nav = html.match(/<nav class="section-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const labels = [...nav.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((match) => [match[1], match[2]]);
    assert.deepEqual(labels, [
      ["/ai-deflation/", "Cheaper"],
      ["/realflation/", "Pricier"],
      ["/housing/", "Housing"],
      ["/cpi/", "CPI"],
      ["/sources/", "Sources"],
    ]);
  });

  it("renders card 1 with a linear default, log toggle, life pills, and both series styles", async () => {
    const card = slice(await homeHtml(), "ai-compute-cost");
    assert.match(card, /AI COMPUTE/);
    assert.match(card, /Smart AI costs 850x less than in 2021/);
    assert.match(card, /\$60 → \$0\.07/);
    assert.match(card, /per 1M tokens at GPT-3 level, roughly 10 novels/);
    assert.match(card, /data-scale="linear"/);
    assert.match(card, />Linear</);
    assert.match(card, />Log</);
    assert.match(card, /aria-pressed="true">Linear/);
    assert.match(card, /1 email \(~500 tokens\)/);
    assert.match(card, /1 book \(~100k tokens\)/);
    assert.match(card, /10 novels \(~1M tokens\)/);
    assert.match(card, /\$60\.00 → \$0\.07/);
    assert.match(card, /class="x-label"[^>]*>2021</);
    assert.match(card, />\$0\.07</);
    assert.match(card, />\$0\.175</);
    assert.match(card, /GPT-3 level/);
    assert.match(card, /GPT-4 level/);
    assert.match(card, /stroke-dasharray="6 4"/);
    assert.match(card, /scale-linear/);
    assert.match(card, /scale-log/);
    assert.match(card, /Epoch AI \(CC BY 4\.0\) &amp; Artificial Analysis/);
    assert.match(card, /href="https:\/\/epoch\.ai\/data-insights\/llm-inference-price-trends"/);
    assert.match(card, /USD per 1M tokens \(3:1 input\/output weighted\)/);
    assert.match(card, /Data through Feb 2025/);
    assert.match(card, /class="helps-share"/);
    assert.match(card, /https:\/\/abundaince\.com\/#ai-compute-cost/);
    assert.match(card, /class="helps-readout"/);
    assert.match(card, /touch-action: pan-y|helps-plot/);
    for (const date of GPT3_POINTS.map((point) => point.date)) {
      assert.match(card, new RegExp(date));
    }
    for (const date of GPT4_POINTS.map((point) => point.date)) {
      assert.match(card, new RegExp(date));
    }
  });

  it("renders card 2 with a hatched 2026 YTD bar labeled 276 (YTD)", async () => {
    const card = slice(await homeHtml(), "fda-ai-devices");
    assert.match(card, /HEALTHCARE/);
    assert.match(card, /FDA cleared 55x more AI medical tools in 2025 than in 2015/);
    assert.match(card, />335</);
    assert.match(card, /authorizations in 2025 · 1,709 total on FDA list/);
    assert.match(card, /276 \(YTD\)/);
    assert.match(card, /class="ytd-label"[^>]*text-anchor="middle"/);
    assert.match(card, /patternTransform="rotate\(/);
    assert.match(card, /stroke-dasharray="3 2"/);
    assert.match(card, /Full year/);
    assert.match(card, /2026 YTD \(partial\)/);
    assert.match(card, /Counts are FDA authorizations \(mostly radiology: 1,295 of 1,709\)/);
    assert.match(card, /Super Intelligence-Enabled Medical Devices/);
    assert.match(card, /href="https:\/\/www\.fda\.gov\/medical-devices\/software-medical-device-samd\/artificial-intelligence-enabled-medical-devices"/);
    assert.match(card, /Updated Dec 9, 2026/);
    assert.match(card, /class="x-label"[^>]*>2015</);
    assert.match(card, /class="x-label"[^>]*>2026</);
    assert.match(card, /https:\/\/abundaince\.com\/#fda-ai-devices/);
  });

  it("renders card 3 with a 1-hour default and the archived price history", async () => {
    const card = slice(await homeHtml(), "ai-transcription");
    assert.match(card, /AUDIO/);
    assert.match(card, /1 hour of human transcription pays for ~330 hours of AI/);
    assert.match(card, /\$119\.40 vs \$0\.27–\$0\.36/);
    assert.match(card, /for 1 hour of audio in Dec 2026/);
    assert.match(card, />10 min</);
    assert.match(card, />1 hr</);
    assert.match(card, />10 hrs</);
    assert.match(card, /aria-pressed="true">1 hr/);
    assert.match(card, /\$119\.40/);
    assert.match(card, /\$0\.27–\$0\.36/);
    assert.match(card, /~330x–440x cheaper/);
    assert.match(card, /Up from \$1\.00\/min in Jan 2020/);
    assert.match(card, /\$1\.00 Jan 2020/);
    assert.match(card, /\$1\.25 2021/);
    assert.match(card, /\$1\.50 Apr 2022/);
    assert.match(card, /\$1\.99 Sep 2024–Dec 2026/);
    assert.match(card, /\$0\.024\/min 2019–May 2026/);
    assert.match(card, /\$0\.006\/min batch Jun 2026/);
    assert.match(card, /gpt-transcribe/);
    assert.match(card, /\$0\.0045\/min/);
    assert.match(card, /Rev, OpenAI, AWS, Deepgram/);
    assert.match(card, /checked Dec 22, 2026/);
  });

  it("renders card 4 with the AlphaFold dip, lab-pace floor, and time-equivalence box", async () => {
    const card = slice(await homeHtml(), "alphafold-biology");
    assert.match(card, /BIOLOGY/);
    assert.match(card, /AI mapped 241 million protein structures in 4 years/);
    assert.match(card, /241\.1M predicted/);
    assert.match(card, /vs ~17\.6k\/yr measured in labs/);
    assert.match(card, /365,198/);
    assert.match(card, /214,687,406/);
    assert.match(card, /214,686,924/);
    assert.match(card, /241,070,489/);
    assert.match(card, /Lab pace/);
    assert.match(card, /~13,700 years/);
    assert.match(card, /17,596/);
    assert.match(card, /264,843/);
    assert.match(card, /Predicted vs\. measured/);
    assert.match(card, /17,556 in 2025/);
    assert.match(card, /href="https:\/\/ftp\.ebi\.ac\.uk\/pub\/databases\/alphafold\/CHANGELOG\.txt"/);
    assert.match(card, /href="https:\/\/www\.rcsb\.org\/"/);
    assert.match(card, /Checked Dec 22, 2026/);
    assert.match(card, /class="x-label"[^>]*>2021</);
    assert.match(card, /class="x-label"[^>]*>2025</);
  });

  it("closes with a featured weather milestone and one radar card, not five empty cards", async () => {
    const html = await homeHtml();
    const start = html.indexOf('id="ai-milestones"');
    assert.ok(start >= 0);
    const block = html.slice(start, html.indexOf("</section>", start) + 10);
    assert.match(block, /VERIFIED MILESTONE · NO PRICE SERIES YET/);
    assert.match(block, /AI weather models run global 10-day forecasts in under a minute/);
    assert.match(block, /GraphCast/);
    assert.match(block, /90%/);
    assert.match(block, /GenCast/);
    assert.match(block, /97\.2%/);
    assert.match(block, /Feb 25, 2025/);
    assert.match(block, /href="https:\/\/arxiv\.org\/html\/2212\.12794"/);
    assert.match(block, /href="https:\/\/www\.nature\.com\/articles\/s41586-024-08252-9"/);
    assert.match(block, /href="https:\/\/confluence\.ecmwf\.int\/pages\/viewpage\.action\?pageId=554152935"/);
    assert.match(block, /Also moving fast \(waiting on clean public data\)/);
    assert.match(block, /Not tracked yet/);
    assert.match(block, /Translation/);
    assert.match(block, /Personal tutoring/);
    assert.match(block, /Image creation/);
    assert.match(block, /Accessibility &amp; captions/);
    assert.match(block, /Fraud &amp; spam defense/);
    assert.equal((block.match(/Not tracked yet/g) ?? []).length, 5);
  });

  it("pairs color with words and line styles, and keeps tap targets at 44px in CSS", async () => {
    const css = await readFile(path.join(process.cwd(), "src/templates/site.css"), "utf8");
    assert.match(css, /#where-ai-helps|#where-ai|\.where-ai/);
    assert.match(css, /\.helps-pill[\s\S]*min-height:\s*44px/);
    assert.match(css, /\.helps-share[\s\S]*min-height:\s*44px/);
    assert.match(css, /touch-action:\s*pan-y/);
    assert.equal(/webfont|fonts\.google|typekit/i.test(css), false);
    assert.match(whereAiScript, /navigator\.share/);
    assert.match(whereAiScript, /clipboard/);
    assert.match(whereAiScript, /data-scale/);
    assert.match(whereAiScript, /Copied/);
    assert.equal(whereAiScript.includes("caused"), false);
  });

  it("keeps the 390px section inside the viewport with 44px jump pills", async (t) => {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((file) => existsSync(file));
    if (!chrome) {
      t.skip("google-chrome is not installed");
      return;
    }
    const home = renderSite(await loadSeries()).find((page) => page.path === "index.html");
    assert.ok(home);
    const dir = await mkdtemp(path.join(tmpdir(), "helps-390-"));
    const file = path.join(dir, "home.html");
    const html = home.html
      .replace('<link rel="stylesheet" href="/styles.css">', `<style>${stylesheet}</style>`)
      .replace('<script src="/chart.js" defer></script>', "")
      .replace('<script src="/board.js" defer></script>', `<script>${boardScript}</script>`)
      .replace('<script src="/basket.js" defer></script>', `<script>${basketScript}</script>`)
      .replace('<script src="/where-ai.js" defer></script>', `<script>${whereAiScript}</script>`);
    await writeFile(file, html);
    const measured = await measureHelps(chrome, `file://${file}`, 390);
    assert.equal(measured.scrollWidth <= 390, true, `page scrollWidth ${measured.scrollWidth}`);
    assert.ok(measured.pills.length >= 5);
    for (const pill of measured.pills) {
      assert.ok(pill.height >= 44, `${pill.text} height ${pill.height}`);
      assert.ok(pill.right <= 390, `${pill.text} right ${pill.right}`);
    }
    assert.equal(measured.sectionOverflow, false);
    assert.ok(measured.ytdLabel.includes("276"));
    assert.equal(measured.logHidden, true);
    assert.equal(measured.logVisibleAfterToggle, true);
  });
});

async function measureHelps(chromePath: string, url: string, width: number): Promise<{
  scrollWidth: number;
  pills: { text: string; height: number; right: number }[];
  sectionOverflow: boolean;
  ytdLabel: string;
  logHidden: boolean;
  logVisibleAfterToggle: boolean;
}> {
  const port = await freePort();
  const userData = await mkdtemp(path.join(tmpdir(), "chrome-helps-"));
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
    await wait(700);
    const result = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const section = document.querySelector("#where-ai-helps");
        const pills = [...document.querySelectorAll(".helps-jump a")].map((pill) => {
          const b = pill.getBoundingClientRect();
          return { text: pill.textContent.trim(), height: b.height, right: b.right };
        });
        const log = document.querySelector("#ai-compute-cost .scale-log");
        const logHidden = !log || log.hidden === true || getComputedStyle(log).display === "none";
        const toggle = [...document.querySelectorAll("#ai-compute-cost [data-scale]")].find((btn) => btn.getAttribute("data-scale") === "log");
        toggle?.click();
        const logAfter = document.querySelector("#ai-compute-cost .scale-log.size-360") || document.querySelector("#ai-compute-cost .scale-log");
        const logVisibleAfterToggle = !!(logAfter && logAfter.hidden !== true && getComputedStyle(logAfter).display !== "none");
        const ytd = document.querySelector("#fda-ai-devices text.ytd-label, #fda-ai-devices .ytd-label");
        return {
          scrollWidth: document.documentElement.scrollWidth,
          pills,
          sectionOverflow: section ? section.scrollWidth > ${width} : true,
          ytdLabel: ytd?.textContent.trim() || "",
          logHidden,
          logVisibleAfterToggle,
        };
      })()`,
      returnByValue: true,
    });
    cdp.close();
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const logs = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
    throw new Error(`${reason}${logs ? ` Chrome output:\n${logs}` : ""}`);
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
