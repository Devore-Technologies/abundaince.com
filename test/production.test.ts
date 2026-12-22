import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import worker from "../src/index.ts";
import type { Series } from "../src/schema/index.ts";
import { WEB_ANALYTICS_TODO, renderSite } from "../src/templates/index.ts";
import { SECTION_PAGES } from "../src/templates/sections.ts";
import { availableSeries } from "./support.ts";

function env() {
  return {
    ASSETS: {
      async fetch() {
        return new Response("<html>ok</html>", { status: 200, headers: { "content-type": "text/html" } });
      },
    },
  };
}

describe("production worker", () => {
  it("redirects www.abundaince.com to the apex with 301", async () => {
    const response = await worker.fetch(new Request("https://www.abundaince.com/cpi/?q=1"), env() as never);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), "https://abundaince.com/cpi/?q=1");
  });

  it("serves the apex without redirecting", async () => {
    const response = await worker.fetch(new Request("https://abundaince.com/"), env() as never);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("location"), null);
  });

  it("caches hashed board JSON for a year and leaves HTML uncached by that rule", async () => {
    const json = await worker.fetch(
      new Request("https://abundaince.com/data/board.0123456789abcdef.json"),
      env() as never,
    );
    assert.equal(json.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
    const home = await worker.fetch(new Request("https://abundaince.com/"), env() as never);
    assert.notEqual(home.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  });

  it("allows the cookieless Web Analytics beacon in CSP", async () => {
    const response = await worker.fetch(new Request("https://abundaince.com/"), env() as never);
    const csp = response.headers.get("Content-Security-Policy") ?? "";
    assert.match(csp, /script-src[^;]*https:\/\/static\.cloudflareinsights\.com/);
    assert.match(csp, /connect-src[^;]*'self'/);
    assert.match(csp, /connect-src[^;]*https:\/\/cloudflareinsights\.com/);
  });
});

describe("web analytics", () => {
  it("leaves a marked TODO when the rum site_info API cannot create a site", () => {
    assert.match(WEB_ANALYTICS_TODO, /TODO\(web-analytics\)/);
    assert.match(WEB_ANALYTICS_TODO, /403/);
    const pages = renderSite(catalogForRender());
    const home = pages.find((page) => page.path === "index.html");
    assert.ok(home);
    assert.match(home.html, /TODO\(web-analytics\)/);
    assert.equal(home.html.includes("beacon.min.js"), false);
  });
});

describe("wrangler production config", () => {
  it("names the production worker abundaince alongside abundaince-test custom domains", async () => {
    const text = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    assert.match(text, /"name": "abundaince-test"/);
    assert.match(text, /"name": "abundaince"/);
    assert.match(text, /"pattern": "abundaince.com"/);
    assert.match(text, /"pattern": "www\.abundaince.com"/);
    assert.match(text, /custom_domain": true/);
  });
});

function catalogForRender(): Series[] {
  const listed = SECTION_PAGES.flatMap((section) => [...section.seriesIds]);
  return listed.map((id) =>
    availableSeries({
      id,
      title: id,
      section: SECTION_PAGES.find((section) => section.seriesIds.includes(id))?.id ?? "cpi",
      status: "missing",
      source_org: "",
      source_url: "",
      series_id: "",
      units: "",
      frequency: "",
      last_updated: "",
      method_notes: "",
      observations: [],
    }),
  );
}
