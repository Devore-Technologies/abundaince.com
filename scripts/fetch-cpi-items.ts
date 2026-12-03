import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchCpiItems } from "../src/fetch/index.ts";
import { validateSeries } from "../src/validate/index.ts";

const seriesList = await fetchCpiItems();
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

const directory = path.join(process.cwd(), "data", "series");
await mkdir(directory, { recursive: true });
for (const series of seriesList) {
  await writeFile(path.join(directory, `${series.id}.json`), `${JSON.stringify(series, null, 2)}\n`);
  const blanks = series.observations.filter((observation) => observation.value === null).map((observation) => observation.date);
  const latest = [...series.observations].reverse().find((observation) => observation.value !== null);
  console.log(
    `wrote ${series.id} ${series.series_id} (${series.observations.length} observations, latest ${latest?.date ?? "none"} ${latest?.value ?? "none"}, blank: ${blanks.join(", ") || "none"}, last_updated ${series.last_updated}, units ${series.units})`,
  );
}
