/** Official BLS headline CPI annual averages (M13). Not mixed into the monthly series file. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { OfficialAnnual } from "../chart/index.ts";

const ANNUAL_PATH = join(process.cwd(), "data", "cpi", "headline-annual.json");

export interface HeadlineAnnualFile {
  schema_version: number;
  id: string;
  source_org: string;
  source_url: string;
  series_id: string;
  period: string;
  units: string;
  last_updated: string;
  method_notes: string;
  observations: OfficialAnnual[];
}

let cached: OfficialAnnual[] | undefined;

export function headlineCpiAnnuals(): OfficialAnnual[] {
  if (cached) return cached;
  const file = JSON.parse(readFileSync(ANNUAL_PATH, "utf8")) as HeadlineAnnualFile;
  cached = file.observations.filter((row) => Number.isFinite(row.value)).map((row) => ({ date: row.date, value: row.value }));
  return cached;
}
