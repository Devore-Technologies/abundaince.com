import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { basketScript, boardScript, fanScript, renderSite, stylesheet, whereAiScript } from "../src/templates/index.ts";
import {
  ALPHA_POINTS,
  ALPHA_LATEST,
  ALPHA_YEARS,
  END_LABEL_BOX_GAP,
  END_LABEL_FONT,
  END_LABEL_MIN_BASELINE,
  FDA_YEARS,
  GPT3_POINTS,
  GPT4_POINTS,
  GPT4_LAUNCH,
  GPT4_NOW,
  HUMAN_PER_MIN,
  AI_LOW_PER_MIN,
  AI_HIGH_PER_MIN,
  LAB_PACE,
  PDB_2025,
  gpt4DropPercent,
  placeEndLabels,
  transcribeCosts,
  transcribeDropPercent,
  transcribeLabels,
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

  it("prints exact transcription dollar totals for 10 min, 1 hr, and 10 hrs", () => {
    assert.deepEqual(transcribeLabels(10), { human: "$19.90", ai: "$0.045–$0.06" });
    assert.deepEqual(transcribeLabels(60), { human: "$119.40", ai: "$0.27–$0.36" });
    assert.deepEqual(transcribeLabels(600), { human: "$1,194.00", ai: "$2.70–$3.60" });
    assert.equal(transcribeDropPercent(), 99.7);
    assert.equal(HUMAN_PER_MIN, 1.99);
    assert.equal(AI_LOW_PER_MIN, 0.0045);
    assert.equal(AI_HIGH_PER_MIN, 0.006);
  });

  it("rounds the verified GPT-4-level drop to 99.5% and AlphaFold years to 13,700", () => {
    assert.equal(GPT4_LAUNCH, 37.5);
    assert.equal(GPT4_NOW, 0.175);
    assert.equal(gpt4DropPercent(), 99.5);
    assert.equal(ALPHA_YEARS, 13_700);
    assert.equal(PDB_2025, 17_556);
    assert.equal(Math.round(ALPHA_LATEST / LAB_PACE / 100) * 100, ALPHA_YEARS);
  });

  it("staggers Epoch end-label baselines by at least a 14px box gap", () => {
    const close = placeEndLabels(200, 201, 30, 210);
    assert.ok(Math.abs(close.y3 - close.y4) >= END_LABEL_MIN_BASELINE);
    assert.ok(Math.abs(close.y3 - close.y4) - END_LABEL_FONT >= END_LABEL_BOX_GAP - 0.01);
    const apart = placeEndLabels(80, 180, 30, 210);
    assert.equal(apart.y3, 80);
    assert.equal(apart.y4, 180);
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
    assert.match(html, /Where AI is making hard things 100× to 1,000× cheaper/);
    assert.match(html, /Everyday bills went up\. At the same time, AI cut the cost of intelligence, transcription, medical screening, and biology research by orders of magnitude\./);
    assert.match(html, /href="#ai-compute-cost"[^>]*>AI Cost/);
    assert.match(html, /href="#fda-ai-devices"[^>]*>Medical/);
    assert.match(html, /href="#ai-transcription"[^>]*>Audio/);
    assert.match(html, /href="#alphafold-biology"[^>]*>Biology/);
    assert.match(html, /href="#ai-milestones"[^>]*>Milestones/);
    assert.match(html, /src="\/where-ai\.js"/);
    assert.ok(html.length < 470_000, `home HTML is ${html.length} bytes`);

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
    assert.match(card, /EPOCH AI/);
    assert.match(card, /Intelligence got 99\.5% cheaper/);
    assert.match(card, /\$37\.50 → \$0\.175/);
    assert.match(card, /GPT-3-level \$60 → \$0\.07/);
    assert.match(card, /data-scale="linear"/);
    assert.match(card, />Linear</);
    assert.match(card, />Log</);
    assert.match(card, /aria-pressed="true">Linear/);
    assert.match(card, /1 email \(~500 tokens\)/);
    assert.match(card, /1 book \(~100k tokens\)/);
    assert.match(card, /10 novels \(~1M tokens\)/);
    assert.match(card, /\$60\.00 → \$0\.07/);
    assert.match(card, /class="x-label"[^>]*>2021</);
    assert.match(card, /class="end-label gpt3-end"[^>]*>\$0\.07</);
    assert.match(card, /class="end-label gpt4-end"[^>]*>\$0\.175</);
    assert.match(card, /class="end-leader gpt3-leader"/);
    assert.match(card, /class="end-leader gpt4-leader"/);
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
    assert.equal(card.includes("—"), false);
    const linear = card.match(/class="chart helps-chart size-360 scale-linear"[\s\S]*?<\/figure>/)?.[0] ?? "";
    const y3 = Number(linear.match(/class="end-label gpt3-end" x="[\d.]+" y="([\d.]+)"/)?.[1]);
    const y4 = Number(linear.match(/class="end-label gpt4-end" x="[\d.]+" y="([\d.]+)"/)?.[1]);
    assert.ok(Number.isFinite(y3) && Number.isFinite(y4));
    assert.ok(Math.abs(y3 - y4) >= END_LABEL_MIN_BASELINE, `linear label y gap ${Math.abs(y3 - y4)}`);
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
    assert.match(card, /FDA cleared 55× more AI medical tools/);
    assert.match(card, />335</);
    assert.match(card, /6 in 2015 → 114 in 2020 → 335 in 2025/);
    assert.match(card, /276 in 2026 YTD/);
    assert.match(card, /1,709 total/);
    assert.match(card, /276 \(YTD\)/);
    assert.match(card, /class="ytd-label"[^>]*text-anchor="middle"/);
    assert.match(card, /patternTransform="rotate\(/);
    assert.match(card, /fda-bar partial/);
    assert.match(card, /stroke-dasharray="3 2"/);
    assert.match(card, /Full year/);
    assert.match(card, /2026 YTD \(partial\)/);
    assert.match(card, /Counts are FDA authorizations \(mostly radiology: 1,295 of 1,709\)/);
    assert.match(card, /Super Intelligence-Enabled Medical Devices/);
    assert.match(card, /href="https:\/\/www\.fda\.gov\/medical-devices\/software-medical-device-samd\/artificial-intelligence-enabled-medical-devices"/);
    assert.match(card, /FDA AI\/ML-Enabled Medical Devices/);
    assert.match(card, /Updated Dec 9, 2026/);
    assert.match(card, /class="x-label"[^>]*>15</);
    assert.match(card, /class="x-label"[^>]*>26</);
    assert.match(card, /class="x-label"[^>]*>2015</);
    assert.match(card, /class="x-label"[^>]*>2026</);
    assert.match(card, /https:\/\/abundaince\.com\/#fda-ai-devices/);
    assert.equal(card.includes("—"), false);
  });

  it("renders card 3 with a 1-hour default and the archived price history", async () => {
    const card = slice(await homeHtml(), "ai-transcription");
    assert.match(card, /AUDIO/);
    assert.match(card, /Transcription dropped 400×/);
    assert.match(card, /\$119\.40 vs \$0\.27–\$0\.36/);
    assert.match(card, /for 1 hour of audio in Dec 2026/);
    assert.match(card, /\$1\.99\/min/);
    assert.match(card, /\$0\.0045–\$0\.006\/min/);
    assert.match(card, />10 min</);
    assert.match(card, />1 hr</);
    assert.match(card, />10 hrs</);
    assert.match(card, /aria-pressed="true">1 hr/);
    assert.match(card, /\$119\.40/);
    assert.match(card, /\$0\.27–\$0\.36/);
    assert.match(card, /▼<\/span> −99\.7%/);
    assert.match(card, /Up from \$1\.00\/min in Jan 2020/);
    assert.match(card, /Rev human \$1\.00\/min/);
    assert.match(card, /Rev \$1\.25\/min/);
    assert.match(card, /Rev \$1\.50\/min/);
    assert.match(card, /Rev \$1\.99\/min/);
    assert.match(card, /OpenAI Whisper \$0\.006\/min/);
    assert.match(card, /gpt-transcribe \$0\.0045\/min/);
    assert.match(card, /AWS batch \$0\.006\/min/);
    assert.match(card, /helps-audio-data/);
    assert.match(card, /\$19\.90/);
    assert.match(card, /\$0\.045/);
    assert.match(card, /\$1,194\.00/);
    assert.match(card, /--bar-share:0\.3015%/);
    assert.match(card, /Drawn to scale vs \$1\.99\/min/);
    assert.match(card, /Rev, OpenAI, AWS, Deepgram/);
    assert.match(card, /checked Dec 22, 2026/);
    assert.equal(card.includes("—"), false);
  });

  it("renders card 4 with the AlphaFold dip, lab-pace floor, and time-equivalence box", async () => {
    const card = slice(await homeHtml(), "alphafold-biology");
    assert.match(card, /BIOLOGY/);
    assert.match(card, /AlphaFold mapped 13,700 years of lab pace/);
    assert.match(card, /241\.1M/);
    assert.match(card, /17,556\/yr/);
    assert.match(card, /365,198/);
    assert.match(card, /214,687,406/);
    assert.match(card, /214,686,924/);
    assert.match(card, /241,070,489/);
    assert.match(card, /~13,700 years/);
    assert.match(card, /17,596/);
    assert.match(card, /264,843/);
    assert.match(card, /Predicted vs\. measured/);
    assert.match(card, /17,556 in 2025/);
    assert.match(card, /EMBL-EBI \/ DeepMind AlphaFold DB/);
    assert.match(card, /RCSB PDB/);
    assert.match(card, /href="https:\/\/ftp\.ebi\.ac\.uk\/pub\/databases\/alphafold\/CHANGELOG\.txt"/);
    assert.match(card, /href="https:\/\/www\.rcsb\.org\/"/);
    assert.match(card, /Checked Dec 22, 2026/);
    assert.match(card, /Jul 2021/);
    assert.match(card, /Sep 2025/);
    assert.equal(card.includes("—"), false);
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
    assert.match(css, /\.helps-seg-btn[\s\S]*min-height:\s*44px/);
    assert.match(css, /touch-action:\s*pan-y/);
    assert.match(css, /\.helps-card \{[\s\S]*box-shadow:\s*none/);
    assert.match(css, /background:\s*var\(--scarcity\)/);
    assert.match(css, /background:\s*var\(--abundance\)/);
    assert.equal(/webfont|fonts\.google|typekit/i.test(css), false);
    assert.match(whereAiScript, /navigator\.share/);
    assert.match(whereAiScript, /clipboard/);
    assert.match(whereAiScript, /data-scale/);
    assert.match(whereAiScript, /helps-audio-data/);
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
      .replace('<script src="/fan-charts.js" defer></script>', "<script>window.FAN_CHARTS={};</script>")
      .replace('<script src="/fan.js" defer></script>', `<script>${fanScript}</script>`)
      .replace('<script src="/where-ai.js" defer></script>', `<script>${whereAiScript}</script>`);
    await writeFile(file, html);
    const measured = await measureHelps(chrome, `file://${file}`, 390);
    assert.equal(measured.scrollWidth, 390, `page scrollWidth ${measured.scrollWidth}`);
    assert.equal(measured.innerWidth, 390);
    assert.ok(measured.pills.length >= 5);
    for (const pill of measured.pills) {
      assert.ok(pill.height >= 44, `${pill.text} height ${pill.height}`);
      assert.ok(pill.right <= 390, `${pill.text} right ${pill.right}`);
    }
    assert.equal(measured.sectionOverflow, false);
    assert.ok(measured.ytdLabel.includes("276"));
    assert.equal(measured.partialHatched, true);
    assert.equal(measured.logHidden, true);
    assert.equal(measured.logVisibleAfterToggle, true);
    assert.ok(measured.labelGap >= 14, `390px end-label gap ${measured.labelGap}`);
    assert.equal(measured.labelsClipped, false);
    assert.equal(measured.tenMinHuman, "$19.90");
    assert.equal(measured.tenMinAi, "$0.045–$0.06");
    assert.equal(measured.tenMinStat, "$19.90 vs $0.045–$0.06");
    assert.match(measured.tenMinHint, /for 10 minutes of audio in Dec 2026/);
    assert.ok(measured.aiBarWidth >= 8, `390px AI bar width ${measured.aiBarWidth}`);
    assert.ok(measured.aiBarWidth < measured.humanBarWidth * 0.05, `390px AI ${measured.aiBarWidth} vs human ${measured.humanBarWidth}`);
    assert.equal(measured.emDashCount, 0);
    const wide = await measureHelps(chrome, `file://${file}`, 1440);
    assert.equal(wide.scrollWidth, 1440, `1440 scrollWidth ${wide.scrollWidth}`);
    assert.ok(wide.labelGap >= 14, `1440px end-label gap ${wide.labelGap}`);
    assert.equal(wide.labelsClipped, false);
    assert.ok(wide.aiBarWidth >= 8, `1440px AI bar width ${wide.aiBarWidth}`);
    assert.ok(wide.aiBarWidth < wide.humanBarWidth * 0.05, `1440px AI ${wide.aiBarWidth} vs human ${wide.humanBarWidth}`);
    assert.equal(wide.emDashCount, 0);
  });
});

async function measureHelps(chromePath: string, url: string, width: number): Promise<{
  scrollWidth: number;
  innerWidth: number;
  pills: { text: string; height: number; right: number }[];
  sectionOverflow: boolean;
  ytdLabel: string;
  partialHatched: boolean;
  logHidden: boolean;
  logVisibleAfterToggle: boolean;
  labelGap: number;
  labelsClipped: boolean;
  tenMinHuman: string;
  tenMinAi: string;
  tenMinStat: string;
  tenMinHint: string;
  humanBarWidth: number;
  aiBarWidth: number;
  emDashCount: number;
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
      mobile: width < 800,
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
        const visibleChart = [...document.querySelectorAll("#ai-compute-cost figure.helps-chart")].find((figure) => figure.offsetParent !== null);
        const gpt3 = visibleChart?.querySelector("text.gpt3-end");
        const gpt4 = visibleChart?.querySelector("text.gpt4-end");
        const svg = visibleChart?.querySelector("svg");
        let labelGap = 0;
        let labelsClipped = true;
        if (gpt3 && gpt4 && svg) {
          const a = gpt3.getBoundingClientRect();
          const b = gpt4.getBoundingClientRect();
          const box = svg.getBoundingClientRect();
          labelGap = a.top > b.bottom ? a.top - b.bottom : b.top - a.bottom;
          labelsClipped = a.right > box.right + 0.5 || b.right > box.right + 0.5 || a.left < box.left - 0.5 || b.left < box.left - 0.5 || a.top < box.top - 0.5 || b.top < box.top - 0.5;
        }
        const log = document.querySelector("#ai-compute-cost .scale-log");
        const logHidden = !log || log.hidden === true || getComputedStyle(log).display === "none";
        const toggle = [...document.querySelectorAll("#ai-compute-cost [data-scale]")].find((btn) => btn.getAttribute("data-scale") === "log");
        toggle?.click();
        const logAfter = [...document.querySelectorAll("#ai-compute-cost .scale-log")].find((figure) => getComputedStyle(figure).display !== "none") || document.querySelector("#ai-compute-cost .scale-log");
        const logVisibleAfterToggle = !!(logAfter && logAfter.hidden !== true && getComputedStyle(logAfter).display !== "none");
        const ytd = document.querySelector("#fda-ai-devices text.ytd-label, #fda-ai-devices .ytd-label");
        const partial = document.querySelector("#fda-ai-devices rect.fda-bar.partial");
        const fill = partial && (partial.getAttribute("fill") || "");
        const dash = partial && (partial.getAttribute("stroke-dasharray") || "");
        const ten = document.querySelector('#ai-transcription [data-minutes="10"]');
        ten?.click();
        const sectionText = section?.innerText || "";
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          pills,
          sectionOverflow: section ? section.scrollWidth > ${width} : true,
          ytdLabel: ytd?.textContent.trim() || "",
          partialHatched: !!(fill && fill.includes("url(") && dash),
          logHidden,
          logVisibleAfterToggle,
          labelGap,
          labelsClipped,
          tenMinHuman: document.querySelector("#ai-transcription .helps-human-cost")?.textContent.trim() || "",
          tenMinAi: document.querySelector("#ai-transcription .helps-ai-cost")?.textContent.trim() || "",
          tenMinStat: document.querySelector("#ai-transcription .helps-stat")?.textContent.trim() || "",
          tenMinHint: document.querySelector("#ai-transcription .helps-stat-hint")?.textContent.trim() || "",
          humanBarWidth: document.querySelector("#ai-transcription .helps-human-bar")?.getBoundingClientRect().width || 0,
          aiBarWidth: document.querySelector("#ai-transcription .helps-ai-bar")?.getBoundingClientRect().width || 0,
          emDashCount: (sectionText.match(/\\u2014/g) || []).length,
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
