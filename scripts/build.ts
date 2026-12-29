import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { renderOgPng } from "../src/brand/og.ts";
import { renderSharePngs } from "../src/brand/share-card.ts";
import type { FrontierFile, FrontierLeadersFile } from "../src/llm/types.ts";
import type { Series } from "../src/schema/index.ts";
import { FAN_SIZES, FAN_WINDOWS, fanChart, loadFanCatalog } from "../src/chart/fan.ts";
import { basketScript, boardDataFile, boardScript, chartScript, fanScript, renderSite, renderSitemap, stylesheet, themeScript, whereAiScript } from "../src/templates/index.ts";
import { validateFanCatalog, validateFrontierFile, validateFrontierLeadersFile, validateSeries } from "../src/validate/index.ts";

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

const frontierParsed: unknown = JSON.parse(await readFile(path.join(root, "data", "llm", "frontier.json"), "utf8"));
const frontierErrors = validateFrontierFile(frontierParsed);
if (frontierErrors.length > 0) {
  failed = true;
  for (const message of frontierErrors) console.error(message);
}

try {
  const fanParsed: unknown = JSON.parse(await readFile(path.join(root, "data", "fan", "chart-of-the-century.json"), "utf8"));
  const fanErrors = validateFanCatalog(fanParsed);
  if (fanErrors.length > 0) {
    failed = true;
    for (const message of fanErrors) console.error(message);
  }
} catch (error) {
  failed = true;
  console.error(`chart-of-the-century.json: ${error instanceof Error ? error.message : String(error)}`);
}

if (failed) process.exit(1);

const leadersParsed: unknown = JSON.parse(await readFile(path.join(root, "data", "llm", "frontier-leaders.json"), "utf8"));
const leaderErrors = validateFrontierLeadersFile(leadersParsed);
if (leaderErrors.length > 0) {
  failed = true;
  for (const message of leaderErrors) console.error(message);
}

if (failed) process.exit(1);

const frontier = frontierParsed as FrontierFile;
const leaders = leadersParsed as FrontierLeadersFile;
const byId = new Map(series.map((item) => [item.id, item]));
const board = boardDataFile(byId);
const pages = renderSite(series, frontier, leaders);
await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "data"), { recursive: true });
await writeFile(path.join(dist, "styles.css"), stylesheet);
await writeFile(path.join(dist, "chart.js"), chartScript);
await writeFile(path.join(dist, "board.js"), boardScript);
await writeFile(path.join(dist, "basket.js"), basketScript);
await writeFile(path.join(dist, "where-ai.js"), whereAiScript);
await writeFile(path.join(dist, "fan.js"), fanScript);
const fanCatalog = loadFanCatalog();
const fanCharts: Record<string, { svg: string; payload: ReturnType<typeof fanChart>["payload"] }> = {};
const fanChartsMax: Record<string, { svg: string; payload: ReturnType<typeof fanChart>["payload"] }> = {};
for (const window of FAN_WINDOWS) {
  for (const size of FAN_SIZES) {
    const drawn = fanChart(fanCatalog, window, size);
    const pack = { svg: drawn.svg, payload: drawn.payload };
    if (window === "max") fanChartsMax[`${window}-${size}`] = pack;
    else fanCharts[`${window}-${size}`] = pack;
  }
}
await writeFile(path.join(dist, "fan-charts.js"), `window.FAN_CHARTS = ${JSON.stringify(fanCharts).replaceAll("<", "\\u003c")};\n`);
await writeFile(path.join(dist, "fan-charts-max.js"), `window.FAN_CHARTS_MAX = ${JSON.stringify(fanChartsMax).replaceAll("<", "\\u003c")};\n`);
await writeFile(path.join(dist, "theme.js"), themeScript);
await writeFile(path.join(dist, board.path), board.json);
await writeFile(path.join(dist, "favicon.svg"), await readFile(path.join(root, "src/brand/favicon.svg")));
await writeFile(path.join(dist, "og.png"), renderOgPng(series));
const shareCards = renderSharePngs(series);
for (const card of shareCards) {
  const target = path.join(dist, card.path);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, card.png);
}
await writeFile(path.join(dist, "sitemap.xml"), renderSitemap(pages));
for (const page of pages) {
  const target = path.join(dist, page.path);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, page.html);
}
for (const file of files) {
  await writeFile(path.join(dist, "data", file), await readFile(path.join(dataDir, file)));
}
await writeFile(path.join(dist, "data", "frontier.json"), `${JSON.stringify(frontier, null, 2)}\n`);
await writeFile(path.join(dist, "data", "frontier-leaders.json"), `${JSON.stringify(leaders, null, 2)}\n`);
await mkdir(path.join(dist, "data", "fan"), { recursive: true });
await writeFile(
  path.join(dist, "data", "fan", "chart-of-the-century.json"),
  await readFile(path.join(root, "data", "fan", "chart-of-the-century.json")),
);
const available = series.filter((item) => item.status === "available").length;
console.log(`built ${pages.length} pages, ${available} charted series, ${series.length - available} missing`);
