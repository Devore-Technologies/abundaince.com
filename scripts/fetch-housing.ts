import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchHousing } from "../src/fetch/index.ts";
import type { Series } from "../src/schema/index.ts";
import { validateSeries } from "../src/validate/index.ts";

const directory = path.join(process.cwd(), "data", "series");
const incomePath = path.join(directory, "household-income.json");
let storedIncome: Series | undefined;
try {
  storedIncome = JSON.parse(await readFile(incomePath, "utf8")) as Series;
} catch {
  storedIncome = undefined;
}

const seriesList = await fetchHousing(new Date().toISOString().slice(0, 10), storedIncome);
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

await mkdir(directory, { recursive: true });
for (const series of seriesList) {
  await writeFile(path.join(directory, `${series.id}.json`), `${JSON.stringify(series, null, 2)}\n`);
  const blanks = series.observations.filter((observation) => observation.value === null).length;
  const first = series.observations.find((observation) => observation.value !== null);
  const latest = [...series.observations].reverse().find((observation) => observation.value !== null);
  console.log(
    `wrote ${series.id} ${series.series_id} (${series.observations.length} observations, first ${first?.date ?? "none"} ${first?.value ?? "none"}, latest ${latest?.date ?? "none"} ${latest?.value ?? "none"}, blank: ${blanks}, last_updated ${series.last_updated}, units ${series.units})`,
  );
}
