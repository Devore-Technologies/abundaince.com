import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import type { Series } from "../src/schema/index.ts";
import { renderSite, stylesheet, themeScript } from "../src/templates/index.ts";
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

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16);
    const channel = (part: number) => {
      const s = part / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel((value >> 16) & 255) + 0.7152 * channel((value >> 8) & 255) + 0.0722 * channel(value & 255);
  };
  const hi = Math.max(lum(a), lum(b));
  const lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
}

describe("editorial theme system", () => {
  it("defaults to light tokens, keeps ink and muted above contrast floors, and never auto-flips from the OS", () => {
    const light = stylesheet.match(/:root \{([^}]+)\}/)?.[1] ?? "";
    const dark = stylesheet.match(/html\[data-theme="dark"\] \{([^}]+)\}/)?.[1] ?? "";
    assert.match(light, /--paper:\s*#FAF8F4/);
    assert.match(light, /--card:\s*#FFFFFF/);
    assert.match(light, /--ink:\s*#141413/);
    assert.match(light, /--muted:\s*#57534E/);
    assert.match(light, /--abundance:\s*#0369A1/);
    assert.match(light, /--scarcity:\s*#C2410C/);
    assert.match(light, /--shadow:\s*none/);
    assert.match(dark, /--paper:\s*#141413/);
    assert.match(dark, /--card:\s*#1C1B19/);
    assert.match(dark, /--ink:\s*#F5F2EB/);
    assert.match(dark, /--muted:\s*#A8A29E/);
    assert.match(dark, /--abundance:\s*#38BDF8/);
    assert.match(dark, /--scarcity:\s*#FB923C/);
    assert.equal(/prefers-color-scheme/.test(stylesheet), false);
    assert.ok(contrast("#141413", "#FAF8F4") >= 7);
    assert.ok(contrast("#57534E", "#FAF8F4") >= 4.5);
    assert.ok(contrast("#F5F2EB", "#141413") >= 7);
    assert.ok(contrast("#A8A29E", "#141413") >= 4.5);
    assert.match(stylesheet, /font-variant-numeric:\s*tabular-nums/);
    assert.equal(/fonts\.google|typekit|webfont/i.test(stylesheet), false);
  });

  it("puts a Light | Dark toggle and query-param override on every page", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    for (const page of pages.filter((item) => item.path !== "404.html")) {
      assert.match(page.html, /data-theme="light"/, page.path);
      assert.match(page.html, /src="\/theme\.js"/, page.path);
      assert.match(page.html, /data-theme-set="light"/, page.path);
      assert.match(page.html, /data-theme-set="dark"/, page.path);
    }
    assert.match(themeScript, /localStorage/);
    assert.match(themeScript, /URLSearchParams\(location\.search\)\.get\("theme"\)/);
    assert.match(themeScript, /data-theme-set/);
    assert.match(themeScript, /DOMContentLoaded/);
    assert.equal(themeScript.includes("prefers-color-scheme"), false);
  });

  it("hydrates the two-economies hero from published GPT-4-level, mortgage, beef, and CPI files", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    const ai = byId.get(HERO_AI_ID);
    const mortgage = byId.get("mortgage-payment-median-home");
    const beef = byId.get("beef");
    const cpi = byId.get("cpi-u-headline");
    assert.ok(ai && mortgage && beef && cpi);
    const aiChange = changeFromRange(ai, undefined);
    const mortgageChange = changeSince(mortgage);
    const beefChange = changeSince(beef);
    const cpiChange = changeSince(cpi);
    assert.ok(aiChange && mortgageChange && beefChange && cpiChange);
    assert.match(home.html, new RegExp(`−${formatMagnitude(aiChange.percent).replace(".", "\\.")}`));
    assert.match(home.html, /\$37\.50 → \$0\.175 \/ 1M tok/);
    const mast = home.html.slice(0, home.html.indexOf("price-board"));
    assert.match(mast, /Total inflation \(CPI\)/);
    assert.match(mast, /Headline CPI-U/);
    assert.match(mast, new RegExp(`\\+${formatMagnitude(cpiChange.percent).replace(".", "\\.")}`));
    assert.equal(mast.includes("Mortgage payment"), false);
    assert.match(home.html, /Mortgage payment/);
    assert.match(home.html, /class="board-controls"/);
    assert.match(home.html, /<select id="board-filter"/);
    assert.equal(mast.includes("\u2014"), false);
  });
});
