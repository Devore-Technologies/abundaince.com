import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import { seriesToSvg } from "../src/chart/index.ts";
import { deriveTokenSeries } from "../src/llm/derive.ts";
import { parseAnthropicPrices, parseDeepSeekPrices, parseGooglePrices, parseGrokPrice, parseOpenAiStandard } from "../src/llm/parse.ts";
import type { BenchmarkScore, ThresholdFile, TokenPrice } from "../src/llm/types.ts";
import type { Series } from "../src/schema/index.ts";
import { SECTION_PAGES, renderSite } from "../src/templates/index.ts";

async function readJson<T>(relative: string): Promise<T> {
  return JSON.parse(await readFile(path.join(process.cwd(), relative), "utf8")) as T;
}

describe("token prices", () => {
  it("derives the committed series from the price and benchmark files", async () => {
    const prices = await readJson<TokenPrice[]>("data/llm/prices.json");
    const scores = await readJson<BenchmarkScore[]>("data/llm/benchmarks.json");
    const thresholds = await readJson<ThresholdFile>("data/llm/thresholds.json");
    const derived = deriveTokenSeries(prices, scores, thresholds);
    const priceDates = new Set(prices.map((price) => price.date));
    const PRICE_ROW_BASELINE = 92;
    assert.ok(prices.length >= PRICE_ROW_BASELINE, `expected at least ${PRICE_ROW_BASELINE} price rows, got ${prices.length}`);
    const priceKeys = prices.map((price) => `${price.date}:${price.provider}:${price.model_id}`);
    assert.equal(new Set(priceKeys).size, priceKeys.length);
    const requiredDates = ["2021-11-20", "2022-09-05", "2023-04-01", "2023-07-05", "2024-05-02", "2024-07-18", "2024-11-07", "2025-01-09", "2025-05-12", "2026-01-01", "2026-01-02", "2026-11-01", "2026-12-08", "2026-12-15", "2026-12-28"];
    for (const date of requiredDates) {
      assert.ok(priceDates.has(date), date);
    }
    for (const price of prices) {
      assert.ok(price.provider);
      assert.ok(price.model_id);
      assert.ok(price.model_name);
      assert.match(price.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(typeof price.input_per_million, "number");
      assert.ok(price.input_per_million > 0);
      assert.equal(typeof price.output_per_million, "number");
      assert.ok(price.output_per_million > 0);
      assert.equal(typeof price.note, "string");
      assert.ok(price.quote.length > 10);
      assert.ok(price.source_url.startsWith("http"));
      assert.match(price.captured, /^\d{4}-\d{2}-\d{2}$/);
      if (price.snapshot_url) assert.ok(price.snapshot_url.includes("web.archive.org"));
    }
    const anchors = Object.fromEntries(scores.filter((score) => score.quote.includes("threshold anchor")).map((score) => [score.model_id, score.score]));
    for (const spec of thresholds.thresholds) {
      if (spec.benchmark === "arena-text-overall") assert.equal(spec.minimum, anchors[spec.anchor_model_id]);
    }
    assert.equal(derived.length, 18);
    for (const series of derived) {
      const committed = await readJson<Series>(`data/series/${series.id}.json`);
      assert.deepEqual(committed.observations, series.observations);
      assert.equal(committed.derived, true);
      for (const observation of series.observations) {
        assert.ok(priceDates.has(observation.date));
        assert.equal(observation.provenance, "derived");
        assert.match(observation.note ?? "", /Provider /);
        assert.match(observation.note ?? "", /Input \$/);
        assert.match(observation.note ?? "", /Output \$/);
        assert.match(observation.note ?? "", /https:\/\/|http:\/\//);
      }
    }
    const blend = derived.find((series) => series.id === "llm-token-arena-gpt35-blend");
    assert.ok(blend);
    assert.equal(blend.observations.find((observation) => observation.date === "2024-11-07")?.value, 0.175);
    assert.match(blend.observations.find((observation) => observation.date === "2024-11-07")?.note ?? "", /deepseek-v2\.5/);
    const frontier = derived.find((series) => series.id === "llm-token-frontierswe-blend");
    assert.equal(frontier?.observations[0]?.value, 8);
    assert.match(frontier?.observations[0]?.note ?? "", /Tied with gemini-4-carbon/);
    assert.match(frontier?.observations[0]?.note ?? "", /FrontierSWE v2 62\.30/);
    const gpt3 = derived.find((series) => series.id === "llm-token-mmlu-gpt3-blend");
    assert.ok(gpt3);
    const gpt3History: [string, number][] = [
      ["2021-11-20", 60],
      ["2022-09-05", 20],
      ["2023-04-01", 2],
      ["2023-07-05", 1.625],
      ["2024-07-18", 0.2625],
      ["2025-01-09", 0.2625],
      ["2026-11-01", 0.2],
      ["2026-12-08", 0.2],
      ["2026-12-15", 0.2],
    ];
    const gpt3Pairs = gpt3.observations.map((observation) => [observation.date, observation.value] as [string, number]);
    assert.deepEqual(gpt3Pairs.slice(0, gpt3History.length), gpt3History);
    assert.ok(gpt3Pairs.some((pair) => pair[0] === "2026-12-28" && pair[1] === 0.125));
    assert.match(gpt3.observations[0]?.note ?? "", /davinci/);
    assert.match(gpt3.observations.find((observation) => observation.date === "2026-12-15")?.note ?? "", /gpt-6-luna/);
    assert.match(gpt3.observations.find((observation) => observation.date === "2026-12-15")?.note ?? "", /MMLU 92\.07/);
    assert.match(gpt3.observations.find((observation) => observation.date === "2026-12-28")?.note ?? "", /gpt-6-luna/);
    const gpt4 = derived.find((series) => series.id === "llm-token-mmlu-gpt4-blend");
    assert.equal(gpt4?.observations[0]?.value, 37.5);
    assert.equal(gpt4?.observations.find((observation) => observation.date === "2026-12-15")?.value, 0.2);
    assert.equal(gpt4?.observations.find((observation) => observation.date === "2026-12-28")?.value, 0.125);
    const gpqa = derived.find((series) => series.id === "llm-token-gpqa-blend");
    const gpqaHistory: [string, number][] = [
      ["2026-11-01", 4],
      ["2026-12-08", 0.2],
      ["2026-12-15", 16],
    ];
    const gpqaPairs = gpqa?.observations.map((observation) => [observation.date, observation.value] as [string, number]) ?? [];
    assert.deepEqual(gpqaPairs.slice(0, gpqaHistory.length), gpqaHistory);
    assert.ok(gpqaPairs.some((pair) => pair[0] === "2026-12-28" && pair[1] === 10));
    const appendedDec28 = derived.flatMap((series) => series.observations.filter((observation) => observation.date === "2026-12-28"));
    assert.equal(appendedDec28.length, 9);
  });

  it("draws token prices as dots and keeps the year labels", async () => {
    const series = await readJson<Series>("data/series/llm-token-arena-gpt35-blend.json");
    const svg = seriesToSvg(series, { scale: "log", title: "Token prices", unconnectedIds: [series.id] });
    assert.equal(svg.includes("<path "), false);
    assert.ok(svg.includes("<circle "));
    assert.match(svg, /2024/);
    assert.match(svg, /2026/);
    assert.match(svg, /Dots with no line/);
  });

  it("puts the model, both prices, and the snapshot link on the AI chart", async () => {
    const directory = path.join(process.cwd(), "data", "series");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
    const series: Series[] = [];
    for (const file of files) series.push(JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series);
    const ai = renderSite(series).find((page) => page.path === "ai-deflation/index.html");
    assert.ok(ai);
    assert.match(ai.html, /web\.archive\.org\/web\/20240502185457/);
    assert.match(ai.html, /gpt-3\.5-turbo-0125/);
    assert.match(ai.html, /Input \$0\.50/);
    assert.match(ai.html, /Output \$1\.50/);
    assert.match(ai.html, /Epoch 2025-11-20/);
    assert.match(ai.html, /Stale/);
    const listed = SECTION_PAGES.find((section) => section.id === "ai-deflation")?.seriesIds ?? [];
    assert.ok(listed.includes("llm-token-arena-gpt35-blend"));
    const script = await readFile(path.join(process.cwd(), "src/templates/chart.js"), "utf8");
    assert.match(script, /function withLinks/);
    assert.match(script, /function leadHead/);
    assert.match(script, /function openCite/);
    assert.match(script, /function downloadCsv/);
    assert.match(script, /aria-expanded/);
    assert.match(script, /pointerenter/);
    assert.match(script, /text\/csv/);
    assert.match(script, /if \(event\.key === "Escape"\)/);
  });

  it("leads an indexed token tip with the dollar price and keeps CPI on its own index", async () => {
    const directory = path.join(process.cwd(), "data", "series");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
    const series: Series[] = [];
    for (const file of files) series.push(JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series);
    const aiPage = renderSite(series).find((page) => page.path === "ai-deflation/index.html");
    assert.ok(aiPage);
    const payload = aiPage.html.match(/<script type="application\/json" class="chart-data">([\s\S]*?)<\/script>/);
    assert.ok(payload?.[1]);
    const chart = JSON.parse(payload[1]) as {
      points: { date: string; lead: { kind: string; value: string; month: string; model: string; vendor: string; input: string; output: string; score: string; index: string } | null }[];
    };
    const luna = chart.points.find((point) => point.date === "2026-12-15" && point.lead?.kind === "token");
    assert.ok(luna?.lead);
    assert.equal(luna.lead.value, "$0.20 per 1M tokens");
    assert.equal(luna.lead.model, "gpt-6-luna");
    assert.equal(luna.lead.vendor, "OpenAI");
    assert.equal(luna.lead.input, "$0.10");
    assert.equal(luna.lead.output, "$0.50");
    assert.equal(luna.lead.score, "MMLU 92.07");
    assert.equal(luna.lead.index, "");
    const seriesPage = renderSite(series).find((page) => page.path === "series/llm-token-mmlu-gpt3-blend/index.html");
    assert.ok(seriesPage);
    const indexedPayload = seriesPage.html.match(/<script type="application\/json" class="chart-data">([\s\S]*?)<\/script>/);
    assert.ok(indexedPayload?.[1]);
    const indexed = JSON.parse(indexedPayload[1]) as typeof chart;
    const indexedLuna = indexed.points.find((point) => point.date === "2026-12-15" && point.lead?.kind === "token");
    assert.equal(indexedLuna?.lead?.index, "0.33 vs 100 at start");
    const cpi = indexed.points.find((point) => point.date === "2026-11-01" && point.lead?.kind === "cpi");
    assert.ok(cpi?.lead);
    assert.equal(cpi.lead.value, "336.04");
    assert.equal(cpi.lead.month, "November 2026");
    assert.match(cpi.lead.index, / vs 100 at start$/);
  });
});

describe("vendor price parsers", () => {
  it("reads standard OpenAI, Anthropic, DeepSeek, and Grok prices", () => {
    const openai = parseOpenAiStandard(`Standard
Prompt caching
Model
Input
Output
gpt-6.2-astra
$8.00
$40.00
$0.40
All models
Standard
Prompt caching
Model
Input
Output
gpt-6-cyber
$20.00
$100.00
All models
Flex
gpt-6-luna
$0.05
$0.25
All models`);
    assert.deepEqual(openai.map((row) => [row.model_id, row.input_per_million, row.output_per_million]), [
      ["gpt-6.2-astra", 8, 40],
      ["gpt-6-cyber", 20, 100],
    ]);

    const anthropic = parseAnthropicPrices(`The following table shows pricing
Claude Fable 5.2
$8 / MTok
$40 / MTok
$10 / MTok
Claude Haiku 5.5
$0.10 / MTok
for prompts up to 100,000 tokens
$0.50 / MTok
$0.50 / MTok
for prompts over 100,000 tokens
$2.50 / MTok
Batch API discount`);
    assert.deepEqual(anthropic.map((row) => [row.model_id, row.input_per_million, row.output_per_million]), [
      ["claude-fable-5.2", 8, 40],
      ["claude-haiku-5.5", 0.1, 0.5],
    ]);
    assert.match(anthropic[1]?.note ?? "", /100,000/);

    const deepseek = parseDeepSeekPrices(`MODEL
deepseek-flash
deepseek-v4-pro
1M INPUT TOKENS
(CACHE MISS)
OFF-PEAK
$0.15
$0.66
PEAK
$0.3
$1.32
1M OUTPUT TOKENS
OFF-PEAK
$0.6
$1.98
PEAK
$1.2
$3.96`);
    assert.deepEqual(deepseek.map((row) => [row.model_id, row.input_per_million, row.output_per_million]), [
      ["deepseek-flash", 0.3, 1.2],
      ["deepseek-v4-pro", 1.32, 3.96],
    ]);

    const grok = parseGrokPrice(`| Input | $2.00 | $4.00 |
| Output | $6.00 | $12.00 |`);
    assert.equal(grok?.input_per_million, 2);
    assert.equal(grok?.output_per_million, 6);

    const google = parseGooglePrices(`## Gemini 4 Carbon
\`gemini-4-carbon\`
Input price
$4.00
Output price
$20.00
per 1M tokens
## Gemini image
\`gemini-image\`
Input price
$9.00
Output price
$9.00
per 1M tokens`);
    assert.deepEqual(google.map((row) => row.model_id), ["gemini-4-carbon"]);
    assert.equal(google[0]?.output_per_million, 20);
  });
});
