import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchFan } from "../src/fetch/fan.ts";
import { validateFanCatalog } from "../src/validate/index.ts";

const catalog = await fetchFan();
if (!catalog) {
  console.log("skip fetch:fan: BLS_API_KEY is not set");
  process.exit(0);
}

const errors = validateFanCatalog(catalog);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}

const directory = path.join(process.cwd(), "data", "fan");
await mkdir(directory, { recursive: true });
const target = path.join(directory, "chart-of-the-century.json");
await writeFile(target, `${JSON.stringify(catalog, null, 2)}\n`);
const blanks = catalog.series.flatMap((series) =>
  series.observations.filter((observation) => observation.value === null).map((observation) => `${series.id}:${observation.date.slice(0, 7)}`),
);
console.log(
  `wrote chart-of-the-century (${catalog.series.length} series, latest ${catalog.latest_month}, blank: ${blanks.length}, last_updated ${catalog.last_updated})`,
);
