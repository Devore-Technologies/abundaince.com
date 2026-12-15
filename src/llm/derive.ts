/** Cheapest token price at a fixed published score. No prices are filled in between dates. */

import type { Observation, Series } from "../schema/index.ts";
import type { BenchmarkScore, ThresholdFile, ThresholdSpec, TokenPrice } from "./types.ts";

const ARENA = "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset";
const FRONTIER = "https://www.anthropic.com/claude/fable";
const MMLU = "https://arxiv.org/abs/2009.03300";
const GPQA = "https://www.kaggle.com/benchmarks/open-benchmarks/gpqa-few-shot-diamond-set";

export function blendPrice(input: number, output: number, inputWeight = 3, outputWeight = 1): number {
  return (inputWeight * input + outputWeight * output) / (inputWeight + outputWeight);
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function money(value: number): string {
  const rounded = round6(value);
  const trimmed = rounded.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  const places = trimmed.includes(".") ? Math.max(2, trimmed.split(".")[1]?.length ?? 2) : 2;
  return `$${rounded.toFixed(places)}`;
}

function benchmarkName(id: string): string {
  if (id === "arena-text-overall") return "Arena text overall";
  if (id === "frontierswe-v2") return "FrontierSWE v2";
  if (id === "mmlu") return "MMLU";
  if (id === "gpqa-diamond") return "GPQA Diamond";
  return id;
}

function sourceUrl(benchmark: string): string {
  if (benchmark === "arena-text-overall") return ARENA;
  if (benchmark === "mmlu") return MMLU;
  if (benchmark === "gpqa-diamond") return GPQA;
  return FRONTIER;
}

interface Qualified {
  price: TokenPrice;
  score: BenchmarkScore;
  blend: number;
}

function latestScore(scores: readonly BenchmarkScore[], modelId: string, benchmark: string, onOrBefore: string): BenchmarkScore | null {
  const rows = scores
    .filter((score) => score.model_id === modelId && score.benchmark === benchmark && score.score_date <= onOrBefore && !score.quote.includes("threshold anchor"))
    .sort((left, right) => (left.score_date < right.score_date ? -1 : left.score_date > right.score_date ? 1 : 0));
  return rows.at(-1) ?? null;
}

function qualifying(prices: readonly TokenPrice[], scores: readonly BenchmarkScore[], spec: ThresholdSpec, date: string): Qualified[] {
  const found: Qualified[] = [];
  for (const price of prices) {
    if (price.date !== date) continue;
    const score = latestScore(scores, price.model_id, spec.benchmark, date);
    if (!score || score.score < spec.minimum) continue;
    found.push({ price, score, blend: blendPrice(price.input_per_million, price.output_per_million) });
  }
  return found;
}

function pick(rows: readonly Qualified[], metric: (row: Qualified) => number): Qualified[] {
  const ranked = [...rows].sort((left, right) => {
    const delta = metric(left) - metric(right);
    if (delta !== 0) return delta;
    return left.price.model_id < right.price.model_id ? -1 : left.price.model_id > right.price.model_id ? 1 : 0;
  });
  const winner = ranked[0];
  if (!winner) return [];
  const best = metric(winner);
  return ranked.filter((row) => Math.abs(metric(row) - best) < 1e-9);
}

function observation(winners: readonly Qualified[], metric: (row: Qualified) => number, spec: ThresholdSpec, kind: string): Observation {
  const winner = winners[0];
  if (!winner) throw new Error("no winner");
  const others = winners.slice(1).map((row) => row.price.model_id);
  const priceUrl = winner.price.snapshot_url ?? winner.price.source_url;
  const model = winner.price.model_name === winner.price.model_id ? winner.price.model_id : `${winner.price.model_id} (${winner.price.model_name})`;
  const tie = others.length > 0 ? ` Tied with ${others.join(", ")}.` : "";
  const note = [
    `Model ${model}. Provider ${winner.price.provider}.`,
    `Input ${money(winner.price.input_per_million)} per 1M tokens.`,
    `Output ${money(winner.price.output_per_million)} per 1M tokens.`,
    `Blend (3 × input + output) / 4 = ${money(winner.blend)}.`,
    `${benchmarkName(spec.benchmark)} ${winner.score.score.toFixed(2)} for ${winner.score.source_label}, published ${winner.score.score_date}, at or above ${spec.minimum.toFixed(2)} (${spec.anchor_model_id} on ${spec.anchor_date}).`,
    `This ${kind} price is the lowest among models with a price and a qualifying score on this date.${tie}`,
    `Price: ${priceUrl}`,
    `Score: ${winner.score.source_url}`,
  ].join(" ");
  return {
    date: winner.price.date,
    value: round6(metric(winner)),
    provenance: "derived",
    note,
  };
}

function seriesFor(spec: ThresholdSpec, kind: "blend" | "input" | "output", observations: Observation[], captured: string): Series {
  const metricLabel = kind === "blend" ? "blended" : kind;
  const source = sourceUrl(spec.benchmark);
  return {
    schema_version: 1,
    id: `${spec.series_id}-${kind}`,
    title: `Cheapest ${metricLabel} token price, ${spec.label}`,
    section: "ai-deflation",
    description: `Lowest ${metricLabel} price on each date among models with a published ${benchmarkName(spec.benchmark)} score at or above ${spec.label}. The blend is (3 × input + output) / 4.`,
    status: "available",
    source_org: "Vendor pricing pages",
    source_url: source,
    series_id: `${spec.label} / ${kind}`,
    units: "USD per 1M tokens",
    frequency: "irregular",
    last_updated: captured,
    method_notes: methodNotes(spec),
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    derived: true,
    observations,
  };
}

function methodNotes(spec: ThresholdSpec): string {
  const notes = [
    "Derived from data/llm/prices.json and data/llm/benchmarks.json.",
    "The blend is (3 × input + output) / 4, in USD per 1M tokens.",
    `The threshold is ${benchmarkName(spec.benchmark)} at or above ${spec.minimum}, the published score of ${spec.anchor_model_id} on ${spec.anchor_date}.`,
    "A model is included on a date only when a price for that model was read from a vendor page or a Wayback snapshot on that date, and a score for that model was published on or before that date.",
    "Prices are not carried to later dates and are not interpolated.",
    "A score is not copied from one model id onto another.",
    "Each date is the cheapest qualifying model among the pages read that day. The dots are not connected, because the next date can be a different set of pages.",
    "OpenRouter is recorded as a cross-check in the price file and is not the source of the value.",
    "DeepSeek values are the cache-miss peak rate. A page that lists a short-context price and a long-context price uses the short-context price.",
  ];
  if (spec.benchmark === "arena-text-overall") {
    notes.push("Arena rows are the text overall rating in the LMArena leaderboard dataset. Rows before 2024-01-09 are not used. Arena names that are only an effort setting are not used.");
  }
  if (spec.benchmark === "mmlu") {
    notes.push("MMLU uses the Hendrycks paper for GPT-3, the GPT-4 technical report for GPT-3.5 and GPT-4, the July 18, 2024 OpenAI post for GPT-4o mini, and the Kaggle Open Benchmarks MMLU board for later models.");
  }
  if (spec.benchmark === "gpqa-diamond") {
    notes.push("GPQA Diamond uses Kaggle's few-shot diamond leaderboard only. Zero-shot rows are not mixed in.");
  }
  return notes.join(" ");
}

export function deriveTokenSeries(prices: readonly TokenPrice[], scores: readonly BenchmarkScore[], thresholds: ThresholdFile): Series[] {
  const dates = [...new Set(prices.map((price) => price.date))].sort();
  const captured = prices.reduce((latest, price) => (price.captured > latest ? price.captured : latest), "");
  const series: Series[] = [];
  for (const spec of thresholds.thresholds) {
    const blends: Observation[] = [];
    const inputs: Observation[] = [];
    const outputs: Observation[] = [];
    for (const date of dates) {
      const rows = qualifying(prices, scores, spec, date);
      if (rows.length === 0) continue;
      const blendWinners = pick(rows, (row) => row.blend);
      const inputWinners = pick(rows, (row) => row.price.input_per_million);
      const outputWinners = pick(rows, (row) => row.price.output_per_million);
      blends.push(observation(blendWinners, (row) => row.blend, spec, "blended"));
      inputs.push(observation(inputWinners, (row) => row.price.input_per_million, spec, "input"));
      outputs.push(observation(outputWinners, (row) => row.price.output_per_million, spec, "output"));
    }
    if (blends.length === 0) continue;
    series.push(seriesFor(spec, "blend", blends, captured));
    series.push(seriesFor(spec, "input", inputs, captured));
    series.push(seriesFor(spec, "output", outputs, captured));
  }
  return series;
}
