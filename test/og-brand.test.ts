import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { HOME_SOCIAL_TITLE, OG_HEIGHT, OG_WIDTH, ogImageVersion, pngSize, renderOgPng, renderOgSvg } from "../src/brand/og.ts";
import type { Series } from "../src/schema/index.ts";
import { stylesheet, renderSite } from "../src/templates/index.ts";
import { changeFromRange } from "../src/templates/board-range.ts";
import { changeSince, formatMagnitude, HERO_AI_ID } from "../src/templates/stats.ts";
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

function meta(html: string, attr: string, name: string): string {
  return html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1] ?? "";
}

describe("build-time og.png", () => {
  it("renders a 1200x630 PNG from live AI intelligence and headline CPI, not hardcoded percents", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const ai = byId.get(HERO_AI_ID);
    const cpi = byId.get("cpi-u-headline");
    assert.ok(ai && cpi);
    const aiChange = changeFromRange(ai, undefined);
    const cpiChange = changeSince(cpi);
    assert.ok(aiChange && cpiChange);
    const svg = renderOgSvg(series);
    assert.match(svg, /width="1200"/);
    assert.match(svg, /height="630"/);
    assert.match(svg, /#f7f7f4/);
    assert.match(svg, new RegExp(`−${formatMagnitude(aiChange.percent).replace(".", "\\.")}`));
    assert.match(svg, new RegExp(formatMagnitude(cpiChange.percent).replace(".", "\\.")));
    assert.match(svg, /AI intelligence/);
    assert.match(svg, /Headline CPI/);
    assert.match(svg, /GPT-4 level · /);
    assert.match(svg, /Since 20\d\d/);
    assert.match(svg, /Public U\.S\. data · Updated /);
    assert.match(svg, /AI got \d+% cheaper\./);
    assert.match(svg, /Your bills haven't… yet\?/);
    assert.equal(svg.includes("Tracking the Cost of Goods and Services in the Age of Abundance"), false);
    const png = renderOgPng(series);
    assert.ok(png.length > 8_000);
    assert.deepEqual(pngSize(png), { width: OG_WIDTH, height: OG_HEIGHT });
    const build = await readFile(path.join(process.cwd(), "scripts/build.ts"), "utf8");
    assert.match(build, /renderOgPng/);
    assert.equal(build.includes("src/brand/og.png"), false);
  });
});

describe("og and twitter titles", () => {
  it("keeps the homepage document title and description full, and shortens og/twitter titles under 40 characters", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    assert.equal(HOME_SOCIAL_TITLE, "abundAInce · AI vs. everyday prices");
    assert.ok(HOME_SOCIAL_TITLE.length < 40);
    assert.match(home.html, /<title>abundAInce: Tracking the Cost of Goods and Services in the Age of Abundance<\/title>/);
    assert.equal(meta(home.html, "property", "og:title"), HOME_SOCIAL_TITLE);
    assert.equal(meta(home.html, "name", "twitter:title"), HOME_SOCIAL_TITLE);
    assert.equal(meta(home.html, "property", "og:description"), "Tracking the Cost of Goods and Services in the Age of Abundance");
    assert.equal(meta(home.html, "name", "twitter:description"), "Tracking the Cost of Goods and Services in the Age of Abundance");
    const hash = ogImageVersion(series);
    assert.match(hash, /^[a-f0-9]{8}$/);
    assert.equal(meta(home.html, "property", "og:image"), `https://abundaince.com/og.png?v=${hash}`);
    assert.equal(meta(home.html, "name", "twitter:image"), `https://abundaince.com/og.png?v=${hash}`);
    assert.equal(meta(home.html, "property", "og:image:width"), "1200");
    assert.equal(meta(home.html, "property", "og:image:height"), "630");
    assert.match(meta(home.html, "property", "og:image:alt"), /AI intelligence/);
    const eggs = pages.find((page) => page.path === "series/eggs/index.html");
    assert.ok(eggs);
    assert.equal(meta(eggs.html, "property", "og:title"), "Eggs · abundAInce");
    assert.equal(meta(eggs.html, "name", "twitter:title"), "Eggs · abundAInce");
    assert.match(eggs.html, /<title>Eggs \| abundAInce<\/title>/);
    const method = pages.find((page) => page.path === "methodology/index.html");
    assert.ok(method);
    assert.equal(meta(method.html, "property", "og:title"), "Methodology · abundAInce");
    for (const page of pages) {
      const title = meta(page.html, "property", "og:title");
      assert.match(title, /abundAInce/, page.path);
      assert.equal(title.includes("Tracking the Cost of Goods and Services in the Age of Abundance"), false, page.path);
      assert.equal(meta(page.html, "name", "twitter:title"), title, page.path);
    }
  });
});

describe("favicon and wordmark", () => {
  it("draws both diverging strokes in favicon.svg and paints AI cobalt in the wordmark", async () => {
    const favicon = await readFile(path.join(process.cwd(), "src/brand/favicon.svg"), "utf8");
    assert.match(favicon, /#C2410C/);
    assert.match(favicon, /#0369A1/);
    assert.match(favicon, /stroke-width="2"/);
    assert.match(favicon, /stroke-width="3.8"/);
    assert.match(stylesheet, /--wordmark-ink:\s*#141413/);
    assert.match(stylesheet, /\.wordmark \.ai \{\n  color: var\(--abundance\);\n  font-weight: 700;/);
    assert.match(stylesheet, /color: var\(--wordmark-ink\);\n  font-size: 2\.15rem;\n  font-weight: 700;\n  letter-spacing: -0\.03em;/);
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    assert.match(home.html, /class="mark"/);
    assert.match(home.html, /abund<span class="ai">AI<\/span>nce/);
    assert.match(home.html, /M7 16\.5 L25 6\.5/);
    assert.match(home.html, /M7 16\.5 L25 26\.5/);
  });
});
