import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import type { Series } from "../src/schema/index.ts";
import { pageUrl, renderSite, renderSitemap, SITE_ORIGIN, stylesheet } from "../src/templates/index.ts";
import { changeSince, formatMagnitude } from "../src/templates/stats.ts";
import { validateSeries } from "../src/validate/index.ts";
import worker from "../src/index.ts";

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

function titleOf(html: string): string {
  return html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
}

function attr(html: string, selector: { tag: string; attr: string; value?: string; name?: string }): string | undefined {
  const pattern = selector.value
    ? new RegExp(`<${selector.tag}[^>]*${selector.attr}="${selector.value}"[^>]*${selector.name}="([^"]*)"`, "i")
    : new RegExp(`<${selector.tag}[^>]*${selector.attr}="([^"]*)"`, "i");
  return html.match(pattern)?.[1];
}

describe("W5 doubled series H1", () => {
  it("keeps one H1 on series pages and does not fake-bold the display headings", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const eggs = pages.find((page) => page.path === "series/eggs/index.html");
    assert.ok(eggs);
    assert.equal([...eggs.html.matchAll(/<h1\b/g)].length, 1);
    assert.match(eggs.html, /<h1>Eggs<\/h1>/);
    assert.equal((eggs.html.match(/<h1>Eggs<\/h1>/g) ?? []).length, 1);
    const headingBlock = stylesheet.match(/h1,\s*h2,\s*\.wordmark \{([^}]+)\}/)?.[1] ?? "";
    assert.match(headingBlock, /font-synthesis:\s*none/);
    assert.match(headingBlock, /var\(--font-sans\)/);
    assert.match(stylesheet, /--font-sans:\s*system-ui/);
    assert.match(headingBlock, /font-weight:\s*400/);
    assert.match(headingBlock, /letter-spacing:\s*-0\.03em/);
    assert.equal(/text-shadow/.test(headingBlock), false);
    assert.equal(/content:/.test(headingBlock), false);
    const h1Block = stylesheet.match(/\nh1 \{([^}]+)\}/)?.[1] ?? "";
    assert.match(h1Block, /letter-spacing:\s*-0\.03em/);
    assert.match(h1Block, /font-weight:\s*400/);
    for (const page of pages.filter((item) => item.path.startsWith("series/"))) {
      assert.equal([...page.html.matchAll(/<h1\b/g)].length, 1, page.path);
    }
  });
});

describe("W9 housing answer first", () => {
  it("leads the housing H2 with a sourced payment number, not the Census method note", async () => {
    const series = await loadSeries();
    const payment = series.find((item) => item.id === "mortgage-payment-median-home");
    assert.ok(payment);
    const change = changeSince(payment);
    assert.ok(change);
    const dollars = `$${Math.round(change.end).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
    const housing = renderSite(series).find((page) => page.path === "housing/index.html");
    assert.ok(housing);
    const block = housing.html.match(/<section class="split" id="since-2020">([\s\S]*?)<\/section>/)?.[1] ?? "";
    assert.match(block, /<h2>Since January 2020<\/h2>/);
    const afterHeading = block.replace(/^[\s\S]*?<h2>Since January 2020<\/h2>/, "");
    const firstText = afterHeading.match(/<p class="[^"]*">([^<]*)<\/p>/)?.[1] ?? "";
    assert.match(firstText, new RegExp(dollars.replaceAll("$", "\\$")));
    assert.match(firstText, new RegExp(formatMagnitude(change.percent).replaceAll("%", "\\%")));
    assert.match(firstText, /January 2020/);
    assert.equal(/Census/.test(firstText), false);
    assert.equal(/quarterly new-home price/.test(firstText), false);
    assert.match(afterHeading, /Census series as the monthly price/);
  });
});

describe("M2 sitemap.xml", () => {
  it("lists every public HTML route at https://abundaince.com", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    const xml = renderSitemap(pages);
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
    assert.match(xml, /xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9"/);
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1] ?? "");
    const expected = pages.filter((page) => page.path !== "404.html").map((page) => pageUrl(page.path));
    assert.deepEqual(locs.sort(), [...expected].sort());
    assert.ok(locs.includes(`${SITE_ORIGIN}/`));
    assert.ok(locs.includes(`${SITE_ORIGIN}/housing/`));
    assert.ok(locs.includes(`${SITE_ORIGIN}/series/eggs/`));
    assert.equal(locs.includes(`${SITE_ORIGIN}/404.html`), false);
    const build = await readFile(path.join(process.cwd(), "scripts/build.ts"), "utf8");
    assert.match(build, /sitemap\.xml/);
    assert.match(build, /renderSitemap/);
  });

  it("returns HTTP 200 for GET /sitemap.xml from the worker", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE_ORIGIN}/</loc></url>\n</urlset>\n`;
    const response = await worker.fetch(
      new Request(`${SITE_ORIGIN}/sitemap.xml`),
      {
        ASSETS: {
          async fetch(request: Request) {
            const url = new URL(request.url);
            if (url.pathname === "/sitemap.xml") {
              return new Response(xml, { status: 200, headers: { "content-type": "application/xml" } });
            }
            return new Response("missing", { status: 404 });
          },
        },
      } as never,
    );
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<urlset/);
  });
});

describe("M3 title tags", () => {
  it("uses a pipe in document titles and never an em-dash", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    for (const page of pages) {
      const title = titleOf(page.html);
      assert.equal(title.includes("\u2014"), false, `${page.path}: ${title}`);
      assert.equal(title.includes("—"), false, page.path);
      if (page.path === "index.html") {
        assert.match(title, /^abundAInce:/);
        assert.equal(title.includes("|"), false);
      } else {
        assert.match(title, / \| abundAInce$/);
      }
    }
    const eggs = pages.find((page) => page.path === "series/eggs/index.html");
    assert.equal(titleOf(eggs?.html ?? ""), "Eggs | abundAInce");
  });
});

describe("M5 canonical and og:image", () => {
  it("emits an absolute canonical link and https og:image on every HTML page", async () => {
    const series = await loadSeries();
    const pages = renderSite(series);
    for (const page of pages) {
      const canonical = attr(page.html, { tag: "link", attr: "rel", value: "canonical", name: "href" });
      assert.equal(canonical, pageUrl(page.path), page.path);
      assert.ok(canonical?.startsWith(`${SITE_ORIGIN}/`), page.path);
      const image = page.html.match(/<meta property="og:image" content="([^"]*)"/)?.[1];
      assert.match(image ?? "", new RegExp(`^${SITE_ORIGIN.replaceAll(".", "\\.")}/og\\.png\\?v=[a-f0-9]{8}$`), page.path);
      assert.ok(image?.startsWith("https://"), page.path);
      const twitter = page.html.match(/<meta name="twitter:image" content="([^"]*)"/)?.[1];
      assert.equal(twitter, image, page.path);
    }
  });
});
