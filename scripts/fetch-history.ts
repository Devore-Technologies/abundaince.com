import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchHistorySeries, readStoredJson } from "../src/fetch/index.ts";
import type { FanCatalog, Series } from "../src/schema/index.ts";
import { dedicatedHistoryIds } from "../src/schema/index.ts";
import { validateSeries } from "../src/validate/index.ts";

const seriesDir = path.join(process.cwd(), "data", "series");
const fanPath = path.join(process.cwd(), "data", "fan", "chart-of-the-century.json");
const stored = new Map<string, Series>();
for (const id of dedicatedHistoryIds()) {
  const series = await readStoredJson<Series>(path.join(seriesDir, `${id}.json`));
  if (series) stored.set(id, series);
}
const fan = await readStoredJson<FanCatalog>(fanPath);

const seriesList = await fetchHistorySeries(new Date().toISOString().slice(0, 10), stored, fan ?? undefined);

let failed = false;
for (const series of seriesList) {
  const errors = validateSeries(series, `${series.id}.json`);
  if (errors.length > 0) {
    failed = true;
    console.error(errors.join("\n"));
  }
  if (series.status !== "available") {
    failed = true;
    console.error(`${series.id}: ${series.description}`);
  }
}
if (failed) process.exit(1);

await mkdir(seriesDir, { recursive: true });
for (const series of seriesList) {
  await writeFile(path.join(seriesDir, `${series.id}.json`), `${JSON.stringify(series, null, 2)}\n`);
  const blanks = series.observations.filter((observation) => observation.value === null).length;
  const first = series.observations.find((observation) => observation.value !== null);
  const latest = [...series.observations].reverse().find((observation) => observation.value !== null);
  console.log(
    `wrote ${series.id} ${series.series_id} (${series.observations.length} observations, first ${first?.date ?? "none"} ${first?.value ?? "none"}, latest ${latest?.date ?? "none"} ${latest?.value ?? "none"}, blank: ${blanks}, last_updated ${series.last_updated}, units ${series.units})`,
  );
}
