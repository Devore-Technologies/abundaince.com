import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { validateSeries } from "../src/validate/index.ts";

const directory = path.join(process.cwd(), "data", "series");
const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
if (files.length === 0) {
  console.error("no series files");
  process.exit(1);
}

let failed = false;
for (const file of files) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(path.join(directory, file), "utf8"));
  } catch (error) {
    failed = true;
    console.error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    continue;
  }
  const errors = validateSeries(parsed, file);
  if (errors.length > 0) {
    failed = true;
    for (const message of errors) console.error(message);
  }
}

if (failed) process.exit(1);
console.log(`validated ${files.length} series`);
