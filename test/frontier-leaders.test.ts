import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import { frontierLeadersToChart } from "../src/chart/index.ts";
import { blendPrice } from "../src/llm/derive.ts";
import { ADA_FALLBACK_NOTE, deriveLeaderMonths, verifiedFrontierLeadersFile } from "../src/llm/frontier-leaders.ts";
import type { FrontierLeadersFile } from "../src/llm/types.ts";
import type { Series } from "../src/schema/index.ts";
import { renderSite } from "../src/templates/index.ts";
import { validateFrontierLeadersFile } from "../src/validate/index.ts";

async function readLeaders(): Promise<FrontierLeadersFile> {
  return JSON.parse(await readFile(path.join(process.cwd(), "data/llm/frontier-leaders.json"), "utf8")) as FrontierLeadersFile;
}

describe("leading frontier prices", () => {
  it("keeps the 3:1 blend on every priced transition, including the historical o1-mini and o3 prices", async () => {
    const file = await readLeaders();
    assert.deepEqual(validateFrontierLeadersFile(file), []);
    assert.equal(file.transitions.length, 27);
    for (const row of file.transitions) {
      if (row.price_status === "missing") {
        assert.equal(row.input_per_million, null);
        assert.equal(row.output_per_million, null);
        assert.equal(row.blend_per_million, null);
        continue;
      }
      assert.equal(row.blend_per_million, blendPrice(row.input_per_million ?? 0, row.output_per_million ?? 0));
    }
    const o1mini = file.transitions.find((row) => row.id_model_version === "o1-mini-2024-09-12_high");
    const o3 = file.transitions.find((row) => row.id_model_version === "o3-2025-04-16_low");
    assert.ok(o1mini && o3);
    assert.equal(o1mini.input_per_million, 3);
    assert.equal(o1mini.output_per_million, 12);
    assert.equal(o1mini.blend_per_million, 5.25);
    assert.equal(o3.input_per_million, 10);
    assert.equal(o3.output_per_million, 40);
    assert.equal(o3.blend_per_million, 17.5);
    assert.notEqual(o1mini.input_per_million, 1.1);
    assert.notEqual(o3.input_per_million, 2);
  });

  it("covers all 46 months from 2023-03 through 2026-12 with the verified month-end leaders", async () => {
    const file = await readLeaders();
    const derived = deriveLeaderMonths(file.transitions);
    assert.equal(file.months.length, 46);
    assert.deepEqual(file.months.map((row) => row.month), derived.map((row) => row.month));
    assert.equal(file.months[0]?.month, "2023-03");
    assert.equal(file.months.at(-1)?.month, "2026-12");
    const expected: Record<string, [string, number]> = {
      "2023-03": ["GPT-4 (Mar 2023)", 37.5],
      "2023-10": ["GPT-4 (Mar 2023)", 37.5],
      "2023-11": ["GPT-4 Turbo Preview (Nov 2023)", 15],
      "2024-01": ["GPT-4 Turbo Preview (Nov 2023)", 15],
      "2024-02": ["Claude 3 Opus", 30],
      "2024-03": ["Claude 3 Opus", 30],
      "2024-04": ["GPT-4 Turbo (Apr 2024)", 15],
      "2024-05": ["GPT-4o (May 2024)", 7.5],
      "2024-06": ["Claude 3.5 Sonnet (Jun 2024)", 6],
      "2024-08": ["Claude 3.5 Sonnet (Jun 2024)", 6],
      "2024-09": ["o1-mini (high)", 5.25],
      "2024-11": ["o1-mini (high)", 5.25],
      "2024-12": ["o1 (high)", 26.25],
      "2025-01": ["o1 (high)", 26.25],
      "2025-02": ["Claude 3.7 Sonnet", 6],
      "2025-03": ["Gemini 2.5 Pro Preview (Mar 2025)", 3.4375],
      "2025-04": ["o3 (low)", 17.5],
      "2025-05": ["o3 (low)", 17.5],
      "2025-06": ["o3-pro", 35],
      "2025-07": ["o3-pro", 35],
      "2025-08": ["GPT-5 (high)", 3.4375],
      "2025-09": ["GPT-5 (high)", 3.4375],
      "2025-10": ["GPT-5 Pro", 41.25],
      "2025-11": ["Gemini 3 Pro Preview", 4.5],
      "2025-12": ["GPT-5.2 Pro", 57.75],
      "2026-02": ["GPT-5.2 Pro", 57.75],
      "2026-03": ["GPT-5.4 Pro (xhigh)", 67.5],
      "2026-04": ["GPT-5.5 Pro (xhigh)", 67.5],
      "2026-05": ["GPT-5.5 Pro (xhigh)", 67.5],
      "2026-06": ["Claude Fable 5 (max)", 20],
      "2026-07": ["Claude Opus 5 (max)", 10],
      "2026-08": ["Claude Opus 5 (max)", 10],
      "2026-09": ["GPT-6 Astra (max)", 20],
      "2026-10": ["GPT-6 Astra (max)", 20],
      "2026-11": ["Claude Fable 5.2 (max)", 16],
      "2026-12": ["GPT-6.3 Astra (max)", 16],
    };
    for (const [month, [name, blend]] of Object.entries(expected)) {
      const row = file.months.find((item) => item.month === month);
      assert.ok(row, month);
      assert.equal(row.name, name, month);
      assert.equal(row.blend_per_million, blend, month);
    }
    const march2025 = file.months.find((row) => row.month === "2025-03");
    assert.deepEqual(march2025?.leader_changes_within_month, [
      "2025-03-25 Gemini 2.5 Pro Exp (Mar 2025)",
      "2025-03-31 Gemini 2.5 Pro Preview (Mar 2025)",
    ]);
    const december = file.months.find((row) => row.month === "2026-12");
    assert.ok(december);
    assert.equal(december.capability_name, "GPT-Ada (max)");
    assert.equal(december.capability_price_status, "missing");
    assert.equal(december.name, "GPT-6.3 Astra (max)");
    assert.equal(december.priced_fallback, true);
    assert.equal(december.fallback_note, ADA_FALLBACK_NOTE);
    assert.deepEqual(december.leader_changes_within_month, [
      "2026-12-11 GPT-6.3 Astra (max)",
      "2026-12-21 GPT-Ada (max)",
    ]);
  });

  it("plots exactly four yearly anchors and keeps the committed file equal to the verified builder", async () => {
    const file = await readLeaders();
    assert.deepEqual(file, verifiedFrontierLeadersFile());
    assert.deepEqual(file.yearly_anchors.map((row) => [row.year, row.name, row.blend_per_million]), [
      [2023, "GPT-4 Turbo Preview (Nov 2023)", 15],
      [2024, "o1 (high)", 26.25],
      [2025, "GPT-5.2 Pro", 57.75],
      [2026, "GPT-6.3 Astra (max)", 16],
    ]);
    const chart = frontierLeadersToChart(file, { size: 360 });
    const yearMarks = chart.svg.match(/class="leader-year/g) ?? [];
    assert.equal(yearMarks.length, 4);
    assert.equal(chart.points.length, 46);
    assert.match(chart.svg, /leader-fallback/);
    assert.match(chart.svg, /\$15\.00/);
    assert.match(chart.svg, /\$26\.25/);
    assert.match(chart.svg, /\$57\.75/);
    assert.match(chart.svg, /\$16\.00/);
    assert.match(chart.svg, />\$5</);
    assert.match(chart.svg, />\$10</);
    assert.match(chart.svg, />\$20</);
    assert.match(chart.svg, />\$50</);
    assert.equal(chart.svg.includes("$3.44"), false);
    assert.equal(chart.svg.includes("$67.50"), false);
    const firstLabel = chart.svg.match(/<text class="leader-label" x="([\d.]+)" y="([\d.]+)"[^>]*>\$15\.00<\/text>/);
    const firstMark = chart.svg.match(/<rect class="leader-year" x="([\d.]+)" y="([\d.]+)"/);
    assert.ok(firstLabel && firstMark);
    assert.ok(Number(firstLabel[2]) > Number(firstMark[2]) + 8, "2023 $15.00 sits below the square");
    assert.match(chart.svg, /2023/);
    assert.match(chart.svg, /2026/);
    assert.equal(chart.svg.includes("Davinci"), false);
    assert.ok(chart.legend.some((item) => item.label === "Year-end leading frontier"));
    assert.ok(chart.legend.some((item) => item.label === "Dec 2026 priced fallback" && item.outlined === true));
  });

  it("puts the leading-frontier chart on Getting cheaper and keeps the GPT-3, GPT-4, and intelligence charts", async () => {
    const directory = path.join(process.cwd(), "data", "series");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
    const series: Series[] = [];
    for (const file of files) series.push(JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series);
    const frontier = JSON.parse(await readFile(path.join(process.cwd(), "data/llm/frontier.json"), "utf8"));
    const leaders = await readLeaders();
    const pages = renderSite(series, frontier, leaders);
    const ai = pages.find((page) => page.path === "ai-deflation/index.html");
    assert.ok(ai);
    const tokenAt = ai.html.indexOf("Token prices");
    const leaderAt = ai.html.indexOf("Leading frontier model price");
    const intelAt = ai.html.indexOf("Intelligence and cost");
    assert.ok(tokenAt >= 0 && leaderAt > tokenAt && intelAt > leaderAt);
    assert.match(ai.html, /highest ECI model on that date/);
    assert.match(ai.html, /cheapest model at a fixed score/);
    assert.match(ai.html, /2020–2022 are left off this line/);
    assert.match(ai.html, /Highest-ECI priced; GPT-Ada \(ECI 177.39\) has no public price/);
    assert.match(ai.html, /not cost per task/);
    assert.match(ai.html, /\$3\/\$12/);
    assert.match(ai.html, /\$10\/\$40/);
    assert.match(ai.html, /All 27 leader changes &amp; sources/);
    assert.match(ai.html, /kind":"frontier-leader"/);
    assert.match(ai.html, /class="leader-readout"/);
    assert.match(ai.html, /class="leader-badge"/);
    assert.match(ai.html, /data-snap="x"/);
    assert.match(ai.html, /GPT-5.4 Pro/);
    assert.match(ai.html, /Claude Fable 5.2/);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    assert.equal(home.html.includes("Leading frontier model price"), false);
  });
});
