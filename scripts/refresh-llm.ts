/**
 * Weekly refresh of vendor token prices and the OpenRouter cross-check.
 * Does not call the Wayback Machine. Historical snapshot rows stay as they are.
 * A page that does not parse is skipped. No price is invented.
 *
 * robots.txt was checked for the vendor doc hosts before these URLs were chosen.
 * The fetches are one at a time, with a pause between them.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { fetchFrontierFile } from "../src/fetch/epoch-frontier.ts";
import { readStoredJson } from "../src/fetch/stored.ts";
import { deriveTokenSeries } from "../src/llm/derive.ts";
import { parseAnthropicPrices, parseDeepSeekPrices, parseGooglePrices, parseGrokPrice, parseOpenAiStandard, type ParsedPrice } from "../src/llm/parse.ts";
import type { BenchmarkScore, FrontierFile, ThresholdFile, TokenPrice } from "../src/llm/types.ts";
import { validateFrontierFile, validateSeries } from "../src/validate/index.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker; weekly vendor price refresh)";
const PAUSE_MS = 1500;
const root = process.cwd();

const PAGES: { provider: string; url: string; parse: (text: string) => ParsedPrice[] }[] = [
  { provider: "OpenAI", url: "https://developers.openai.com/api/docs/pricing", parse: parseOpenAiStandard },
  { provider: "Anthropic", url: "https://platform.claude.com/docs/en/about-claude/pricing", parse: parseAnthropicPrices },
  { provider: "DeepSeek", url: "https://api-docs.deepseek.com/quick_start/pricing", parse: parseDeepSeekPrices },
  { provider: "xAI", url: "https://docs.x.ai/docs/models/grok-4.7.md", parse: (text) => { const row = parseGrokPrice(text); return row ? [row] : []; } },
  { provider: "Google", url: "https://aistudio.google.com/docs/pricing", parse: parseGooglePrices },
];

const OPENROUTER_IDS: Record<string, string> = {
  "grok-4.7": "x-ai/grok-4.7",
  "deepseek-flash": "deepseek/deepseek-v4.1-flash",
  "deepseek-v4-pro": "deepseek/deepseek-v4-pro",
};

function openRouterId(provider: string, modelId: string): string | undefined {
  if (OPENROUTER_IDS[modelId]) return OPENROUTER_IDS[modelId];
  if (provider === "OpenAI") return `openai/${modelId}`;
  if (provider === "Anthropic") return `anthropic/${modelId}`;
  if (provider === "Google") return `google/${modelId}`;
  return undefined;
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, "\n");
}

function samePrice(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(0.02, 0.01 * Math.max(Math.abs(left), Math.abs(right)));
}

async function pause(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
}

async function fetchText(url: string): Promise<string | null> {
  const accept = url.endsWith(".md") ? "text/markdown" : "text/html";
  try {
    const response = await fetch(url, { headers: { "user-agent": USER_AGENT, accept }, redirect: "follow" });
    if (!response.ok) {
      console.error(`skip ${url}: HTTP ${response.status}`);
      return null;
    }
    return await response.text();
  } catch (error) {
    console.error(`skip ${url}: ${error instanceof Error ? error.message : "fetch failed"}`);
    return null;
  }
}

interface RouterPrice {
  input: number;
  output: number;
}

async function loadOpenRouter(): Promise<Map<string, RouterPrice>> {
  const body = await fetchText("https://openrouter.ai/api/v1/models");
  const found = new Map<string, RouterPrice>();
  if (!body) return found;
  const parsed = JSON.parse(body) as { data?: { id?: string; pricing?: { prompt?: string; completion?: string } }[] };
  for (const row of parsed.data ?? []) {
    if (!row.id || row.id.includes(":batch") || row.id.includes(":free")) continue;
    const input = Number(row.pricing?.prompt) * 1_000_000;
    const output = Number(row.pricing?.completion) * 1_000_000;
    if (!Number.isFinite(input) || !Number.isFinite(output) || input <= 0 || output <= 0) continue;
    found.set(row.id, { input, output });
  }
  return found;
}

function latest(prices: readonly TokenPrice[], provider: string, modelId: string): TokenPrice | undefined {
  return prices.filter((price) => price.provider === provider && price.model_id === modelId).at(-1);
}

async function main(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const prices = JSON.parse(await readFile(path.join(root, "data/llm/prices.json"), "utf8")) as TokenPrice[];
  const router = await loadOpenRouter();
  await pause();
  let added = 0;
  for (const page of PAGES) {
    const raw = await fetchText(page.url);
    await pause();
    if (!raw) continue;
    const text = raw.trimStart().startsWith("<") ? htmlToText(raw) : raw;
    const parsed = page.parse(text);
    if (parsed.length === 0) {
      console.error(`skip ${page.provider}: parser found no prices`);
      continue;
    }
    for (const row of parsed) {
      const routerId = openRouterId(page.provider, row.model_id);
      const check = routerId ? router.get(routerId) : undefined;
      if (page.provider === "Google" && (!check || !samePrice(row.input_per_million, check.input) || !samePrice(row.output_per_million, check.output))) {
        console.error(`skip google ${row.model_id}: OpenRouter did not confirm ${row.input_per_million}/${row.output_per_million}`);
        continue;
      }
      const previous = latest(prices, page.provider, row.model_id);
      if (previous && samePrice(previous.input_per_million, row.input_per_million) && samePrice(previous.output_per_million, row.output_per_million)) continue;
      const cross = !check
        ? ""
        : samePrice(row.input_per_million, check.input) && samePrice(row.output_per_million, check.output)
          ? ` OpenRouter ${routerId} lists $${check.input} input and $${check.output} output per 1M tokens.`
          : ` OpenRouter ${routerId} lists $${check.input} input and $${check.output} output per 1M tokens, which differs from this page. The page price is the one recorded.`;
      prices.push({
        provider: page.provider,
        model_id: row.model_id,
        model_name: row.model_name,
        date: today,
        input_per_million: row.input_per_million,
        output_per_million: row.output_per_million,
        source_url: page.url,
        snapshot_url: null,
        captured: today,
        quote: row.quote,
        note: `${row.note}${cross}`,
      });
      added += 1;
      console.log(`add ${page.provider} ${row.model_id} ${row.input_per_million}/${row.output_per_million} on ${today}`);
    }
  }
  prices.sort((left, right) => {
    if (left.date !== right.date) return left.date < right.date ? -1 : 1;
    if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1;
    if (left.model_id !== right.model_id) return left.model_id < right.model_id ? -1 : 1;
    return 0;
  });
  await writeFile(path.join(root, "data/llm/prices.json"), `${JSON.stringify(prices, null, 2)}\n`);
  const previousFrontier = await readStoredJson<FrontierFile>(path.join(root, "data/llm/frontier.json"));
  const frontier = await fetchFrontierFile(today, previousFrontier);
  const frontierErrors = validateFrontierFile(frontier);
  if (frontierErrors.length > 0) {
    console.error(frontierErrors.join("\n"));
    process.exit(1);
  }
  await writeFile(path.join(root, "data/llm/frontier.json"), `${JSON.stringify(frontier, null, 2)}\n`);
  console.log(`frontier ${frontier.models.length} priced models, ${frontier.omitted_record_setters.length} unpriced record-setters, updated ${frontier.last_updated}`);
  const scores = JSON.parse(await readFile(path.join(root, "data/llm/benchmarks.json"), "utf8")) as BenchmarkScore[];
  const thresholds = JSON.parse(await readFile(path.join(root, "data/llm/thresholds.json"), "utf8")) as ThresholdFile;
  for (const series of deriveTokenSeries(prices, scores, thresholds)) {
    const errors = validateSeries(series, `${series.id}.json`);
    if (errors.length > 0) {
      console.error(errors.join("\n"));
      process.exit(1);
    }
    await writeFile(path.join(root, "data", "series", `${series.id}.json`), `${JSON.stringify(series, null, 2)}\n`);
  }
  console.log(added === 0 ? "no price changes" : `${added} new price rows`);
}

await main();
