import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

async function sourceOf(directory: string): Promise<string> {
  const entries = await readdir(directory, { recursive: true });
  const files = entries.map(String).filter((name) => name.endsWith(".ts"));
  const chunks = await Promise.all(files.map(async (name) => readFile(path.join(directory, name), "utf8")));
  return chunks.join("\n");
}

describe("module boundaries", () => {
  it("keeps fetchers from importing charts or templates", async () => {
    const source = await sourceOf("src/fetch");
    assert.equal(source.includes("../chart"), false);
    assert.equal(source.includes("../templates"), false);
    assert.equal(source.includes("src/chart"), false);
    assert.equal(source.includes("src/templates"), false);
  });

  it("keeps charts and templates from importing fetchers", async () => {
    const chart = await sourceOf("src/chart");
    const templates = await sourceOf("src/templates");
    for (const source of [chart, templates]) {
      assert.equal(source.includes("../fetch"), false);
      assert.equal(source.includes("src/fetch"), false);
    }
    assert.equal(chart.includes("../templates"), false);
    assert.equal(chart.includes("../validate"), false);
    assert.equal(templates.includes("../validate"), false);
  });

  it("keeps the schema and validator free of chart, page, and fetch imports", async () => {
    const schema = await sourceOf("src/schema");
    const validate = await sourceOf("src/validate");
    for (const source of [schema, validate]) {
      assert.equal(source.includes("../chart"), false);
      assert.equal(source.includes("../templates"), false);
      assert.equal(source.includes("../fetch"), false);
    }
    assert.equal(schema.includes("../validate"), false);
    assert.equal(validate.includes("../chart"), false);
  });
});
