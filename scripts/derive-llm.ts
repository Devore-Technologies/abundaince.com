import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { deriveTokenSeries } from "../src/llm/derive.ts";
import type { BenchmarkScore, ThresholdFile, TokenPrice } from "../src/llm/types.ts";
import { validateSeries } from "../src/validate/index.ts";

const root = process.cwd();

async function readJson<T>(relative: string): Promise<T> {
  return JSON.parse(await readFile(path.join(root, relative), "utf8")) as T;
}

const prices = await readJson<TokenPrice[]>("data/llm/prices.json");
const scores = await readJson<BenchmarkScore[]>("data/llm/benchmarks.json");
const thresholds = await readJson<ThresholdFile>("data/llm/thresholds.json");
const seriesList = deriveTokenSeries(prices, scores, thresholds);
const directory = path.join(root, "data", "series");

for (const series of seriesList) {
  const errors = validateSeries(series, `${series.id}.json`);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  await writeFile(path.join(directory, `${series.id}.json`), `${JSON.stringify(series, null, 2)}\n`);
  const latest = series.observations.at(-1);
  console.log(`wrote ${series.id} (${series.observations.length} observations, latest ${latest?.date} ${latest?.value})`);
}
