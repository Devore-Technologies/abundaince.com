import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchFan } from "../src/fetch/fan.ts";
import type { FanCatalog } from "../src/schema/index.ts";
import { validateFanCatalog } from "../src/validate/index.ts";

const directory = path.join(process.cwd(), "data", "fan");
const target = path.join(directory, "chart-of-the-century.json");

let stored: FanCatalog | null = null;
try {
  stored = JSON.parse(await readFile(target, "utf8")) as FanCatalog;
} catch {
  stored = null;
}

const catalog = await fetchFan(new Date(), stored);

const errors = validateFanCatalog(catalog);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}

await mkdir(directory, { recursive: true });
await writeFile(target, `${JSON.stringify(catalog, null, 2)}\n`);
const blanks = catalog.series.flatMap((series) =>
  series.observations.filter((observation) => observation.value === null).map((observation) => `${series.id}:${observation.date.slice(0, 7)}`),
);
const starts = catalog.series
  .map((series) => {
    const first = series.observations.find((observation) => observation.value !== null);
    return `${series.id} ${first?.date.slice(0, 7) ?? "none"}`;
  })
  .join(", ");
console.log(
  `wrote chart-of-the-century (${catalog.series.length} series, latest ${catalog.latest_month}, blank: ${blanks.length}, last_updated ${catalog.last_updated}; starts: ${starts})`,
);
