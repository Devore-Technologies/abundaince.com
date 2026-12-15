import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Series } from "../src/schema/index.ts";
import { chartScript, renderSite, stylesheet } from "../src/templates/index.ts";
import { validateSeries } from "../src/validate/index.ts";

const root = process.cwd();
const dataDir = path.join(root, "data", "series");
const dist = path.join(root, "dist");
const files = (await readdir(dataDir)).filter((name) => name.endsWith(".json")).sort();
const series: Series[] = [];
let failed = false;

for (const file of files) {
  const parsed: unknown = JSON.parse(await readFile(path.join(dataDir, file), "utf8"));
  const errors = validateSeries(parsed, file);
  if (errors.length > 0) {
    failed = true;
    for (const message of errors) console.error(message);
    continue;
  }
  series.push(parsed as Series);
}

if (failed) process.exit(1);

const pages = renderSite(series);
await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "data"), { recursive: true });
await writeFile(path.join(dist, "styles.css"), stylesheet);
await writeFile(path.join(dist, "chart.js"), chartScript);
await writeFile(path.join(dist, "favicon.svg"), await readFile(path.join(root, "src/brand/favicon.svg")));
await writeFile(path.join(dist, "og.png"), await readFile(path.join(root, "src/brand/og.png")));
for (const page of pages) {
  const target = path.join(dist, page.path);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, page.html);
}
for (const file of files) {
  await writeFile(path.join(dist, "data", file), await readFile(path.join(dataDir, file)));
}
const available = series.filter((item) => item.status === "available").length;
console.log(`built ${pages.length} pages, ${available} charted series, ${series.length - available} missing`);
