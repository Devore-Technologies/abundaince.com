import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchCpi, fetchHeadlineAnnuals, readStoredJson, type HeadlineAnnualFile } from "../src/fetch/index.ts";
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

const annualDir = path.join(process.cwd(), "data", "cpi");
const annualPath = path.join(annualDir, "headline-annual.json");
const storedAnnuals = await readStoredJson<HeadlineAnnualFile>(annualPath);
const annuals = await fetchHeadlineAnnuals(new Date(), storedAnnuals);
await mkdir(annualDir, { recursive: true });
await writeFile(annualPath, `${JSON.stringify(annuals, null, 2)}\n`);
console.log(`wrote cpi-u-headline-annual (${annuals.observations.length} annual averages, last_updated ${annuals.last_updated})`);
