import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { validateFanCatalog, validateFrontierFile, validateFrontierLeadersFile, validateSeries } from "../src/validate/index.ts";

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

try {
  const frontier = JSON.parse(await readFile(path.join(process.cwd(), "data", "llm", "frontier.json"), "utf8")) as unknown;
  const frontierErrors = validateFrontierFile(frontier);
  if (frontierErrors.length > 0) {
    failed = true;
    for (const message of frontierErrors) console.error(message);
  }
} catch (error) {
  failed = true;
  console.error(`frontier.json: ${error instanceof Error ? error.message : String(error)}`);
}

try {
  const leaders = JSON.parse(await readFile(path.join(process.cwd(), "data", "llm", "frontier-leaders.json"), "utf8")) as unknown;
  const leaderErrors = validateFrontierLeadersFile(leaders);
  if (leaderErrors.length > 0) {
    failed = true;
    for (const message of leaderErrors) console.error(message);
  }
} catch (error) {
  failed = true;
  console.error(`frontier-leaders.json: ${error instanceof Error ? error.message : String(error)}`);
}

try {
  const fan = JSON.parse(await readFile(path.join(process.cwd(), "data", "fan", "chart-of-the-century.json"), "utf8")) as unknown;
  const fanErrors = validateFanCatalog(fan);
  if (fanErrors.length > 0) {
    failed = true;
    for (const message of fanErrors) console.error(message);
  }
} catch (error) {
  failed = true;
  console.error(`chart-of-the-century.json: ${error instanceof Error ? error.message : String(error)}`);
}

if (failed) process.exit(1);
console.log(`validated ${files.length} series, data/llm/frontier.json, data/llm/frontier-leaders.json, and data/fan/chart-of-the-century.json`);
