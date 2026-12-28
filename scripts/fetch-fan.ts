import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { electricityCpiFromFan } from "../src/fetch/history.ts";
import { fetchFan } from "../src/fetch/fan.ts";
import { readStoredJson } from "../src/fetch/stored.ts";
import type { FanCatalog, Series } from "../src/schema/index.ts";
import { validateFanCatalog, validateSeries } from "../src/validate/index.ts";

const directory = path.join(process.cwd(), "data", "fan");
const target = path.join(directory, "chart-of-the-century.json");

const stored = (await readStoredJson<FanCatalog>(target)) ?? null;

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

const seriesDir = path.join(process.cwd(), "data", "series");
const storedElectricity = await readStoredJson<Series>(path.join(seriesDir, "electricity-cpi.json"));
const electricity = electricityCpiFromFan(
  catalog.series.find((item) => item.id === "electricity"),
  storedElectricity,
  catalog.last_updated,
);
const electricityErrors = validateSeries(electricity, "electricity-cpi.json");
if (electricityErrors.length > 0 || electricity.status !== "available") {
  console.error(electricityErrors.join("\n") || electricity.description);
  process.exit(1);
}
await mkdir(seriesDir, { recursive: true });
await writeFile(path.join(seriesDir, "electricity-cpi.json"), `${JSON.stringify(electricity, null, 2)}\n`);
const first = electricity.observations.find((observation) => observation.value !== null);
console.log(`wrote electricity-cpi ${electricity.series_id} (first ${first?.date ?? "none"}, last_updated ${electricity.last_updated})`);
