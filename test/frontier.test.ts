import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import { frontierToChart } from "../src/chart/index.ts";
import { buildFrontierFile, readFrontierUpdated } from "../src/fetch/epoch-frontier.ts";
import { blendPrice } from "../src/llm/derive.ts";
import type { FrontierFile } from "../src/llm/types.ts";
import type { Series } from "../src/schema/index.ts";
import { SECTION_PAGES, renderSite } from "../src/templates/index.ts";
import { validateFrontierFile } from "../src/validate/index.ts";

const HEADER = [
  "Model",
  "id_model_version",
  "Display name",
  "Organization",
  "Country (of organization)",
  "Version release date",
  "Model accessibility",
  "Publication date",
  "Parameters",
  "Training compute (FLOP)",
  "Confidence",
  "Description",
  "Unique display name",
  "Model aggregation",
  "Input price",
  "Output price",
  "Knowledge cutoff date",
  "Training hardware",
  "Training time (hours)",
  "Training dataset size (total)",
  "Reference",
  "Link",
  "model_group",
  "slug",
  "eci",
  "eci_ci_low",
  "eci_ci_high",
];

function csvRow(fields: Record<string, string>): string {
  return HEADER.map((name) => {
    const value = fields[name] ?? "";
    return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  }).join(",");
}

function sampleCsv(): string {
  return [
    HEADER.join(","),
    csvRow({
      Model: "LLaMA-65B",
      id_model_version: "LLaMA-65B",
      "Display name": "LLaMA-65B",
      Organization: "Meta AI",
      "Version release date": "2023-02-24",
      eci: "100.72",
      eci_ci_low: "98.1",
      eci_ci_high: "103.4",
      slug: "llama-65b",
    }),
    csvRow({
      Model: "GPT-4",
      id_model_version: "gpt-4-0314",
      "Display name": "GPT-4 (Mar 2023)",
      Organization: "OpenAI",
      "Version release date": "2023-03-14",
      "Input price": "30.0",
      "Output price": "60.0",
      eci: "122.76",
      eci_ci_low: "120.1",
      eci_ci_high: "125.4",
      Link: "https://openai.com/research/gpt-4",
      slug: "gpt-4",
    }),
    csvRow({
      Model: "GPT-4",
      id_model_version: "gpt-4-0314-high",
      "Display name": "GPT-4 (Mar 2023, high)",
      Organization: "OpenAI",
      "Version release date": "2023-03-14",
      "Input price": "30.0",
      "Output price": "60.0",
      eci: "123.10",
      eci_ci_low: "120.5",
      eci_ci_high: "125.8",
      slug: "gpt-4",
    }),
    csvRow({
      Model: "Claude 3.5 Sonnet",
      id_model_version: "claude-3-5-sonnet",
      "Display name": "Claude 3.5 Sonnet (Jun 2024)",
      Organization: "Anthropic",
      "Version release date": "2024-06-20",
      "Input price": "3.0",
      "Output price": "15.0",
      eci: "130.0",
      eci_ci_low: "128.0",
      eci_ci_high: "132.0",
      slug: "claude-3-5-sonnet",
    }),
    csvRow({
      Model: "GPT-Ada",
      id_model_version: "gpt-ada_max",
      "Display name": "GPT-Ada (max)",
      Organization: "OpenAI",
      "Version release date": "2026-12-21",
      eci: "177.39",
      eci_ci_low: "172.72",
      eci_ci_high: "182.81",
      slug: "gpt-ada",
    }),
    csvRow({
      Model: "Skip me",
      id_model_version: "no-date-model",
      "Display name": "No date",
      Organization: "OpenAI",
      "Input price": "1.25",
      "Output price": "10.0",
      eci: "150.0",
      slug: "no-date",
    }),
  ].join("\n");
}

function sampleFrontier(): FrontierFile {
  return buildFrontierFile(sampleCsv(), "2026-12-22", "2026-12-22");
}

describe("Epoch frontier file", () => {
  it("keeps each priced model version, computes the 3:1 blend, and does not average variants", () => {
    const file = sampleFrontier();
    assert.equal(file.source_org, "Epoch AI");
    assert.equal(file.license_url, "https://creativecommons.org/licenses/by/4.0/");
    assert.match(file.method_notes, /Creative Commons Attribution 4\.0/);
    assert.match(file.method_notes, /\(3 \* input \+ output\) \/ 4|3 × input/);
    assert.equal(file.models.length, 3);
    const ids = file.models.map((model) => model.id_model_version).sort();
    assert.deepEqual(ids, ["claude-3-5-sonnet", "gpt-4-0314", "gpt-4-0314-high"]);
    const gpt4 = file.models.find((model) => model.id_model_version === "gpt-4-0314");
    const gpt4High = file.models.find((model) => model.id_model_version === "gpt-4-0314-high");
    assert.ok(gpt4 && gpt4High);
    assert.equal(gpt4.eci, 122.76);
    assert.equal(gpt4High.eci, 123.1);
    assert.equal(gpt4.blend_per_million, blendPrice(30, 60));
    assert.equal(gpt4.blend_per_million, 37.5);
    assert.equal(gpt4.input_per_million, 30);
    assert.equal(gpt4.output_per_million, 60);
    assert.notEqual(gpt4.eci, (gpt4.eci + gpt4High.eci) / 2);
    assert.equal(file.models.some((model) => model.id_model_version === "no-date-model"), false);
  });

  it("flags new all-time high ECI scores and lists record-setters with no published price", () => {
    const file = sampleFrontier();
    const records = file.models.filter((model) => model.record_setter).map((model) => model.id_model_version);
    assert.deepEqual(records, ["gpt-4-0314", "gpt-4-0314-high", "claude-3-5-sonnet"]);
    const omitted = file.omitted_record_setters.map((model) => model.id_model_version);
    assert.deepEqual(omitted, ["LLaMA-65B", "gpt-ada_max"]);
    assert.equal(file.omitted_record_setters.every((model) => model.reason === "no published price"), true);
    assert.equal(file.models.some((model) => model.id_model_version === "LLaMA-65B"), false);
    assert.equal(file.models.some((model) => model.id_model_version === "gpt-ada_max"), false);
  });

  it("reads the CC BY license and Updated date from the Epoch ECI page", () => {
    const html = [
      '<link rel="preload" as="fetch" href="/data/benchmarked_models.csv">',
      '<a href="/data/eci_scores.csv">ECI model scores</a>',
      "<span>CSV, Updated Dec. 22, 2026</span>",
      '<a href="https://creativecommons.org/licenses/by/4.0/">Creative Commons Attribution license</a>',
    ].join("");
    assert.equal(readFrontierUpdated(html), "2026-12-22");
    assert.throws(() => readFrontierUpdated('<a href="/data/eci_scores.csv">scores</a>'), /benchmarked_models/);
    assert.throws(
      () => readFrontierUpdated('<link href="/data/benchmarked_models.csv"><a href="https://creativecommons.org/licenses/by/4.0/">cc</a>'),
      /updated/i,
    );
  });

  it("rejects a frontier file that fills a missing price or averages versions", () => {
    const file = sampleFrontier();
    assert.deepEqual(validateFrontierFile(file), []);
    const averaged = structuredClone(file);
    averaged.models = [
      {
        ...averaged.models[0],
        id_model_version: "gpt-4-mean",
        eci: 122.93,
        blend_per_million: 99,
      },
    ];
    const blendErrors = validateFrontierFile(averaged);
    assert.ok(blendErrors.some((error) => /blend/i.test(error)), blendErrors.join("; "));

    const invented = structuredClone(file);
    invented.omitted_record_setters = [];
    invented.models.push({
      id_model_version: "LLaMA-65B",
      name: "LLaMA-65B",
      organization: "Meta AI",
      released: "2023-02-24",
      eci: 100.72,
      eci_ci_low: 98.1,
      eci_ci_high: 103.4,
      input_per_million: 0,
      output_per_million: 0,
      blend_per_million: 0,
      record_setter: true,
      link: "",
    });
    const priceErrors = validateFrontierFile(invented);
    assert.ok(priceErrors.some((error) => /price/i.test(error)), priceErrors.join("; "));
  });
});

describe("frontier chart", () => {
  it("draws two stacked panels, muted dots for every priced model, and outlined record-setters on a step line", () => {
    const file = sampleFrontier();
    const chart = frontierToChart(file, { size: 360 });
    assert.match(chart.svg, /viewBox="0 0 360 /);
    assert.match(chart.svg, />ECI</);
    assert.match(chart.svg, /\$ per 1M tokens/);
    assert.ok(chart.legend.some((item) => item.label === "All models" && item.dots === true));
    assert.ok(chart.legend.some((item) => item.label === "New top score" && item.dots === true && item.dash === ""));
    const allDots = chart.svg.match(/class="all-model"/g) ?? [];
    const frontierDots = chart.svg.match(/class="frontier-model"/g) ?? [];
    assert.equal(allDots.length, 6);
    assert.equal(frontierDots.length, 6);
    assert.match(chart.svg, /class="frontier-step"/);
    assert.match(chart.svg, / class="x-label"/);
    assert.match(chart.svg, /2023/);
    assert.match(chart.svg, /2024/);
    assert.match(chart.svg, /Log scale/);
    assert.equal(chart.points.length, 6);
    const sonnet = chart.points.find((point) => point.modelId === "claude-3-5-sonnet" && point.panel === "cost");
    assert.ok(sonnet);
    assert.equal(sonnet.value, 6);
  });

  it("keeps year labels inside the 360px chart", () => {
    const chart = frontierToChart(sampleFrontier(), { size: 360 });
    const width = Number(chart.svg.match(/viewBox="0 0 (\d+)/)?.[1]);
    const labels = [...chart.svg.matchAll(/<text class="x-label" x="([\d.]+)" y="([\d.]+)" text-anchor="(start|middle|end)"[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)];
    assert.ok(labels.length >= 2);
    const boxes = labels.map((match) => {
      const x = Number(match[1]);
      const size = Number(match[4]);
      const text = match[5] ?? "";
      const boxWidth = text.length * size * 0.64;
      const anchor = match[3];
      const left = anchor === "start" ? x : anchor === "end" ? x - boxWidth : x - boxWidth / 2;
      return { left, right: left + boxWidth, text };
    });
    for (const box of boxes) {
      assert.ok(box.left >= 1, box.text);
      assert.ok(box.right <= width - 1, box.text);
    }
  });

  it("keeps dollar ticks inside the 360px left gutter", async () => {
    const file = JSON.parse(await readFile(path.join(process.cwd(), "data/llm/frontier.json"), "utf8")) as FrontierFile;
    const chart = frontierToChart(file, { size: 360 });
    const ticks = [...chart.svg.matchAll(/<text class="y-label" x="([\d.]+)" y="([\d.]+)" text-anchor="end"[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)];
    assert.ok(ticks.length >= 4);
    for (const match of ticks) {
      const x = Number(match[1]);
      const size = Number(match[3]);
      const text = match[4] ?? "";
      const left = x - text.length * size * 0.64;
      assert.ok(left >= 1, `${text} left ${left}`);
    }
  });
});

describe("committed Epoch frontier file", () => {
  it("validates the copied file and keeps LLaMA and GPT-Ada off the priced plot", async () => {
    const file = JSON.parse(await readFile(path.join(process.cwd(), "data/llm/frontier.json"), "utf8")) as FrontierFile;
    assert.deepEqual(validateFrontierFile(file), []);
    assert.ok(file.models.length > 100);
    assert.ok(file.models.every((model) => model.input_per_million > 0 && model.output_per_million > 0));
    assert.ok(file.omitted_record_setters.some((model) => /llama/i.test(model.name) || /llama/i.test(model.id_model_version)));
    assert.ok(file.omitted_record_setters.some((model) => /ada/i.test(model.name) || /ada/i.test(model.id_model_version)));
    assert.equal(file.license, "CC BY 4.0");
    assert.equal(file.csv_url, "https://epoch.ai/data/benchmarked_models.csv");
  });
});

describe("Getting cheaper page", () => {
  it("places the frontier chart after the featured token charts and keeps the section nav order", async () => {
    const directory = path.join(process.cwd(), "data", "series");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
    const series: Series[] = [];
    for (const file of files) series.push(JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series);
    const frontier = sampleFrontier();
    const pages = renderSite(series, frontier);
    const ai = pages.find((page) => page.path === "ai-deflation/index.html");
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(ai && home);
    const featuredAt = ai.html.indexOf("Token prices");
    const frontierAt = ai.html.indexOf("Intelligence and cost");
    const otherAt = ai.html.indexOf("Other bars");
    assert.ok(featuredAt >= 0 && frontierAt > featuredAt);
    assert.ok(otherAt < 0 || otherAt > frontierAt);
    assert.match(ai.html, /All models/);
    assert.match(ai.html, /New top score/);
    assert.match(ai.html, /Epoch AI/);
    assert.match(ai.html, /CC BY 4\.0|Creative Commons Attribution 4\.0/);
    assert.match(ai.html, /LLaMA-65B/);
    assert.match(ai.html, /GPT-Ada/);
    assert.match(ai.html, /no published price/);
    assert.match(ai.html, /\(3 × input \+ output\) \/ 4/);
    assert.match(ai.html, /class="chart-legend"/);
    assert.match(ai.html, /kind":"frontier"/);
    assert.equal(home.html.includes('id="cheaper"'), true);
    const nav = home.html.match(/<nav class="section-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    assert.match(nav, /#hero">Overview[\s\S]*#cheaper">Cheaper[\s\S]*#pricier">Pricier[\s\S]*#housing">Housing[\s\S]*#cpi">CPI[\s\S]*#measure">Measure/);
    const listed = SECTION_PAGES.find((section) => section.id === "ai-deflation")?.seriesIds ?? [];
    assert.equal(listed[0], "llm-token-mmlu-gpt3-blend");
    assert.equal(listed[3], "llm-token-mmlu-gpt4-blend");
  });
});
