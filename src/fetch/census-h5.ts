/**
 * Census table H-5 current-dollar median household income.
 * Writes nothing. Dual published values for one year stay as two rows;
 * the merger must pick a published value, never an average.
 */

import { inflateRawSync } from "node:zlib";
import type { DatedValue } from "./parse.ts";

export const CENSUS_H5_URL =
  "https://www2.census.gov/programs-surveys/cps/tables/time-series/historical-income-households/h05.xlsx";
export const CENSUS_H5_LANDING_URL =
  "https://www.census.gov/data/tables/time-series/demo/income-poverty/historical-income-households.html";
export const CENSUS_H5_FOOTNOTES_URL =
  "https://www.census.gov/topics/income-poverty/income/guidance/cps-historic-footnotes.html";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";

export interface CensusH5Row {
  year: number;
  date: string;
  value: number;
  footnoteIds: number[];
  yearLabel: string;
}

export interface CensusH5Table {
  rows: CensusH5Row[];
  footnotes: Map<number, string>;
  lastUpdated: string;
}

/** Official Census footnote texts used on H-5 All Races years 1967–1983. */
export const CENSUS_H5_FOOTNOTE_TEXT: Readonly<Record<number, string>> = {
  12: "Implementation of a new CPS ASEC processing system.",
  13: "Introduction of 1970 Census-based sample design and population controls.",
  14: "Full implementation of 1970 Census-based sample design.",
  15: "Implementation of a new CPS ASEC processing system. Questionnaire expanded to ask 11 income questions.",
  16: "Some of these estimates were derived using Pareto interpolation and may differ from published data, which were derived using linear interpolation.",
  17: "First year medians were derived using both Pareto and linear interpolation. Before this year, all medians were derived using linear interpolation.",
  18: "Implementation of 1980 Census-based population controls. Questionnaire expanded to show 27 possible values from 51 possible sources of income.",
};

export function parseYearLabel(label: string): { year: number; footnoteIds: number[] } | null {
  const match = /^(\d{4})(.*)$/.exec(label.trim());
  if (!match) return null;
  const year = Number(match[1]);
  if (!Number.isInteger(year) || year < 1900 || year > 2100) return null;
  const footnoteIds = [...match[2].matchAll(/\((\d+)\)/g)].map((item) => Number(item[1]));
  return { year, footnoteIds };
}

export function parseCensusH5Workbook(buffer: Uint8Array, _footnotes = new Map<number, string>()): CensusH5Row[] {
  const strings = parseSharedStrings(zipInflate(buffer, "xl/sharedStrings.xml"));
  const cells = parseSheetCells(zipInflate(buffer, "xl/worksheets/sheet1.xml"), strings);
  return allRacesCurrentDollarRows(cells);
}

export function allRacesCurrentDollarRows(rows: SheetRow[]): CensusH5Row[] {
  const start = rows.findIndex((row) => (row.A ?? "").trim() === "All Races");
  if (start < 0) throw new Error("Census H-5 is missing the All Races block");
  const out: CensusH5Row[] = [];
  for (const row of rows.slice(start + 1)) {
    const label = (row.A ?? "").replace(/\s+/g, " ").trim();
    if (!label) continue;
    const parsed = parseYearLabel(label);
    if (!parsed) {
      if (out.length > 0 && /^[A-Za-z]/.test(label)) break;
      continue;
    }
    const raw = row.C?.trim() ?? "";
    if (raw === "") throw new Error(`Census H-5 All Races ${parsed.year} has no current-dollar median`);
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`Census H-5 All Races ${parsed.year} current-dollar median is not a number: ${raw}`);
    out.push({
      year: parsed.year,
      date: `${parsed.year}-01-01`,
      value,
      footnoteIds: parsed.footnoteIds,
      yearLabel: label,
    });
  }
  if (out.length === 0) throw new Error("Census H-5 All Races has no current-dollar median rows");
  return out.sort((left, right) => left.year - right.year || left.yearLabel.localeCompare(right.yearLabel));
}

export function parseCensusFootnotesHtml(html: string): Map<number, string> {
  const footnotes = new Map<number, string>();
  const rowPattern = /<tr>\s*<td[^>]*>\s*(\d+)\s*\/\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
  for (const match of html.matchAll(rowPattern)) {
    const id = Number(match[1]);
    const text = decodeHtml(match[2]).replace(/\s+/g, " ").trim();
    if (Number.isInteger(id) && text) footnotes.set(id, text);
  }
  return footnotes;
}

export function footnoteTextFor(ids: readonly number[], footnotes: Map<number, string>): string[] {
  return ids.map((id) => {
    const text = footnotes.get(id) ?? CENSUS_H5_FOOTNOTE_TEXT[id];
    if (!text) return `(${id})`;
    return `(${id}) ${text}`;
  });
}

export async function fetchCensusH5(now = new Date()): Promise<CensusH5Table> {
  const workbookResponse = await request(CENSUS_H5_URL);
  const lastUpdated = httpDate(workbookResponse.headers.get("last-modified"));
  const buffer = new Uint8Array(await workbookResponse.arrayBuffer());
  let footnotes = new Map<number, string>(Object.entries(CENSUS_H5_FOOTNOTE_TEXT).map(([id, text]) => [Number(id), text]));
  try {
    const notesResponse = await request(CENSUS_H5_FOOTNOTES_URL);
    const parsed = parseCensusFootnotesHtml(await notesResponse.text());
    if (parsed.size > 0) footnotes = parsed;
  } catch {
    // Keep the published 12–18 texts already copied from Census. Do not invent others.
  }
  return {
    rows: parseCensusH5Workbook(buffer, footnotes),
    footnotes,
    lastUpdated: lastUpdated || now.toISOString().slice(0, 10),
  };
}

export function censusRowsBefore(
  rows: readonly CensusH5Row[],
  beforeYear: number,
): DatedValue[] {
  const chosen = new Map<number, CensusH5Row>();
  for (const row of rows) {
    if (row.year >= beforeYear) continue;
    const previous = chosen.get(row.year);
    if (previous && previous.value !== row.value) {
      throw new Error(
        `Census H-5 publishes two current-dollar medians for ${row.year} (${previous.value} and ${row.value}); a year before FRED must not pick one`,
      );
    }
    chosen.set(row.year, row);
  }
  return [...chosen.values()]
    .sort((left, right) => left.year - right.year)
    .map((row) => ({
      date: row.date,
      value: row.value,
      note: row.footnoteIds.length > 0 ? `Census H-5 footnote ${row.footnoteIds.map((id) => `(${id})`).join("")}` : undefined,
    }));
}

interface SheetRow {
  r: number;
  A?: string;
  C?: string;
}

function parseSharedStrings(xml: Uint8Array): string[] {
  const text = Buffer.from(xml).toString("utf8");
  const strings: string[] = [];
  const siPattern = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  for (const match of text.matchAll(siPattern)) {
    const parts = [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1]));
    strings.push(parts.join(""));
  }
  return strings;
}

function parseSheetCells(xml: Uint8Array, strings: readonly string[]): SheetRow[] {
  const text = Buffer.from(xml).toString("utf8");
  const rows: SheetRow[] = [];
  const rowPattern = /<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
  for (const match of text.matchAll(rowPattern)) {
    const r = Number(match[1]);
    const cells: SheetRow = { r };
    const cellPattern = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    for (const cell of match[2].matchAll(cellPattern)) {
      const ref = /\br="([A-Z]+)(\d+)"/.exec(cell[1]);
      if (!ref) continue;
      const col = ref[1];
      if (col !== "A" && col !== "C") continue;
      const type = /\bt="([^"]+)"/.exec(cell[1])?.[1];
      const valueMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cell[2]);
      let value = "";
      if (type === "s" && valueMatch) value = strings[Number(valueMatch[1])] ?? "";
      else if (valueMatch) value = decodeXml(valueMatch[1]);
      if (col === "A") cells.A = value;
      if (col === "C") cells.C = value;
    }
    rows.push(cells);
  }
  return rows;
}

function zipInflate(buffer: Uint8Array, name: string): Uint8Array {
  const entry = zipEntry(buffer, name);
  const start = localDataOffset(buffer, entry.localOffset);
  const compressed = buffer.subarray(start, start + entry.compressedSize);
  if (entry.compression === 0) return compressed;
  if (entry.compression !== 8) throw new Error(`xlsx entry ${name} uses compression ${entry.compression}`);
  return inflateRawSync(compressed);
}

function zipEntry(buffer: Uint8Array, name: string): {
  compression: number;
  localOffset: number;
  compressedSize: number;
} {
  const eocd = findEocd(buffer);
  const count = readU16(buffer, eocd + 10);
  const cdSize = readU32(buffer, eocd + 12);
  const cdOffset = readU32(buffer, eocd + 16);
  let cursor = cdOffset;
  const end = cdOffset + cdSize;
  for (let index = 0; index < count && cursor + 46 <= end; index += 1) {
    if (readU32(buffer, cursor) !== 0x02014b50) throw new Error("xlsx zip directory is invalid");
    const compression = readU16(buffer, cursor + 10);
    const compressedSize = readU32(buffer, cursor + 20);
    const nameLen = readU16(buffer, cursor + 28);
    const extraLen = readU16(buffer, cursor + 30);
    const commentLen = readU16(buffer, cursor + 32);
    const localOffset = readU32(buffer, cursor + 42);
    const entryName = Buffer.from(buffer.subarray(cursor + 46, cursor + 46 + nameLen)).toString("utf8");
    if (entryName === name) return { compression, localOffset, compressedSize };
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`xlsx is missing ${name}`);
}

function localDataOffset(buffer: Uint8Array, localOffset: number): number {
  if (readU32(buffer, localOffset) !== 0x04034b50) throw new Error("xlsx local file header is invalid");
  const nameLen = readU16(buffer, localOffset + 26);
  const extraLen = readU16(buffer, localOffset + 28);
  return localOffset + 30 + nameLen + extraLen;
}

function findEocd(buffer: Uint8Array): number {
  const min = Math.max(0, buffer.length - 22 - 0xffff);
  for (let index = buffer.length - 22; index >= min; index -= 1) {
    if (readU32(buffer, index) === 0x06054b50) return index;
  }
  throw new Error("xlsx is missing a zip directory");
}

function readU16(buffer: Uint8Array, offset: number): number {
  return buffer[offset] | (buffer[offset + 1] << 8);
}

function readU32(buffer: Uint8Array, offset: number): number {
  return (buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16) | (buffer[offset + 3] << 24)) >>> 0;
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
}

function decodeHtml(value: string): string {
  return decodeXml(value.replace(/<[^>]+>/g, " ").replaceAll("&quot;", '"').replaceAll("&#39;", "'"));
}

async function request(url: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { accept: "*/*", "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`request failed (${response.status}) for ${url}`);
  return response;
}

function httpDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Census Last-Modified is not a date: ${value}`);
  return date.toISOString().slice(0, 10);
}
