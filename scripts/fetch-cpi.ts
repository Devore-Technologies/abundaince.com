import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchCpi } from "../src/fetch/index.ts";
import { validateSeries } from "../src/validate/index.ts";

const seriesList = await fetchCpi();
for (const series of seriesList) {
  const errors = validateSeries(series, `${series.id}.json`);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
}

const directory = path.join(process.cwd(), "data", "series");
await mkdir(directory, { recursive: true });
for (const series of seriesList) {
  await writeFile(path.join(directory, `${series.id}.json`), `${JSON.stringify(series, null, 2)}\n`);
  const blanks = series.observations.filter((observation) => observation.value === null).map((observation) => observation.date);
  console.log(`wrote ${series.id} (${series.observations.length} observations, blank: ${blanks.join(", ") || "none"}, last_updated ${series.last_updated})`);
}
