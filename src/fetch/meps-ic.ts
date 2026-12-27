/**
 * AHRQ / U.S. Census Bureau MEPS-IC private-sector national health insurance premiums.
 * Writes nothing. Missing years, including 2007, stay null.
 */

import { inflateRawSync } from "node:zlib";
import type { Series } from "../schema/index.ts";
import { insertSkippedPeriods } from "./fred.ts";
import type { DatedValue } from "./parse.ts";

export const MEPS_IC_SOURCE_URL = "https://datatools.ahrq.gov/meps-ic/";
export const MEPS_IC_WORKBOOK_URL =
  "https://datatools.ahrq.gov/meps-ic/wp-content/uploads/sites/6/2026/07/508CompliantExport-for-MEPSICDasboardData_PrivateNatl_July2026.xlsx";
export const MEPS_IC_GAP_NOTE = "MEPS-IC was not fielded in 2007.";
const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const GAP_YEAR = 2007;

export interface MepsIcTables {
  familyPremium: DatedValue[];
  employeeShare: DatedValue[];
}

const PREMIUM_SPEC = {
  id: "health-insurance-premiums-family",
  title: "Health insurance premiums (family)",
  table: "I.D.1",
  description:
    "Average total yearly family health insurance premium (employer plus employee) per enrolled private-sector employee in the United States. MEPS-IC was not fielded in 2007, so that year is left blank.",
} as const;

const SHARE_SPEC = {
  id: "health-insurance-employee-share-family",
  title: "Health insurance employee share (family)",
  table: "I.D.2",
  description:
    "Average yearly amount employees pay toward family health insurance at private-sector firms in the United States. MEPS-IC was not fielded in 2007, so that year is left blank.",
} as const;

export async function fetchMepsIc(retrieved = new Date().toISOString().slice(0, 10)): Promise<Series[]> {
  const response = await fetch(MEPS_IC_WORKBOOK_URL, {
    headers: { accept: "*/*", "user-agent": USER_AGENT },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`MEPS-IC workbook request failed (${response.status})`);
  const lastUpdated = httpDate(response.headers.get("last-modified"));
  const buffer = new Uint8Array(await response.arrayBuffer());
  const parsed = parseMepsIcWorkbook(buffer);
  return buildMepsIcSeries(parsed, lastUpdated, retrieved);
}

export function parseMepsIcWorkbook(buffer: Uint8Array): MepsIcTables {
  const strings = parseSharedStrings(zipInflate(buffer, "xl/sharedStrings.xml"));
  const records = parseSheetRecords(zipInflate(buffer, "xl/worksheets/sheet1.xml"), strings);
  return {
    familyPremium: toAnnualSeries(records, "I.D.1"),
    employeeShare: toAnnualSeries(records, "I.D.2"),
  };
}

export function buildMepsIcSeries(tables: MepsIcTables, lastUpdated: string, retrieved: string): Series[] {
  return [
    buildOne(PREMIUM_SPEC, tables.familyPremium, lastUpdated, retrieved),
    buildOne(SHARE_SPEC, tables.employeeShare, lastUpdated, retrieved),
  ];
}

function buildOne(
  spec: typeof PREMIUM_SPEC | typeof SHARE_SPEC,
  rows: DatedValue[],
  lastUpdated: string,
  retrieved: string,
): Series {
  if (!rows.some((row) => row.value !== null)) {
    throw new Error(`MEPS-IC table ${spec.table} has no published yearly value`);
  }
  return {
    schema_version: 1,
    id: spec.id,
    title: spec.title,
    section: "realflation",
    description: spec.description,
    status: "available",
    source_org: "AHRQ / U.S. Census Bureau",
    source_url: MEPS_IC_SOURCE_URL,
    series_id: spec.table,
    units: "$/year",
    frequency: "annual",
    last_updated: lastUpdated,
    method_notes: [
      `Annual private-sector national MEPS-IC table ${spec.table}, copied on ${retrieved} from the AHRQ / U.S. Census Bureau workbook ${MEPS_IC_WORKBOOK_URL}.`,
      'Rows are United States totals (row_label = "United States", col_group = "Firm size", col_label = "Total", percent = "NO").',
      "Values are the official whole-dollar rounded figures (value_rounded).",
      "MEPS-IC was not fielded in 2007, so 2007 is stored as null.",
      "No value is interpolated, carried forward, or estimated.",
      `Last updated is the Last-Modified date of that workbook, ${lastUpdated}.`,
    ].join(" "),
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: rows.map((row) => ({
      date: row.date,
      value: row.value,
      provenance: "source" as const,
      ...(row.note ? { note: row.note } : {}),
    })),
  };
}

function toAnnualSeries(records: Record<string, string>[], table: string): DatedValue[] {
  const byYear = new Map<number, number>();
  for (const record of records) {
    if (record.table_no !== table) continue;
    if (record.row_label !== "United States") continue;
    if (record.col_group !== "Firm size") continue;
    if (record.col_label !== "Total") continue;
    if (record.percent !== "NO") continue;
    const year = Number(record.year);
    if (!Number.isInteger(year)) throw new Error(`MEPS-IC ${table} year is invalid: ${record.year}`);
    const rounded = record.value_rounded?.trim() ?? "";
    if (rounded === "") continue;
    const value = Number(rounded);
    if (!Number.isFinite(value)) throw new Error(`MEPS-IC ${table} ${year} is not a number: ${rounded}`);
    const whole = Math.round(value);
    if (byYear.has(year) && byYear.get(year) !== whole) {
      throw new Error(`MEPS-IC ${table} has two United States totals for ${year}`);
    }
    byYear.set(year, whole);
  }
  if (byYear.size === 0) throw new Error(`MEPS-IC table ${table} has no United States total rows`);
  const years = [...byYear.keys()].sort((left, right) => left - right);
  const rows: DatedValue[] = [];
  for (let year = years[0]; year <= years[years.length - 1]; year += 1) {
    const date = `${year}-01-01`;
    if (year === GAP_YEAR) {
      rows.push({ date, value: null, note: MEPS_IC_GAP_NOTE });
      continue;
    }
    const value = byYear.get(year);
    rows.push(value === undefined ? { date, value: null } : { date, value });
  }
  return insertSkippedPeriods(rows, "annual");
}

function parseSharedStrings(xml: Uint8Array): string[] {
  const text = Buffer.from(xml).toString("utf8");
  const strings: string[] = [];
  const si = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = si.exec(text))) {
    const inner = match[1] ?? "";
    strings.push([...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1] ?? "")).join(""));
  }
  return strings;
}

function parseSheetRecords(xml: Uint8Array, strings: string[]): Record<string, string>[] {
  const records: Record<string, string>[] = [];
  let header: string[] | null = null;
  for (const rowXml of iterateRows(xml)) {
    const cells = parseRow(rowXml, strings);
    if (!header) {
      if (cells.includes("table_no") && cells.includes("value_rounded")) header = cells;
      continue;
    }
    const table = cells[header.indexOf("table_no")] ?? "";
    if (table !== "I.D.1" && table !== "I.D.2") continue;
    const record: Record<string, string> = {};
    for (let index = 0; index < header.length; index += 1) {
      const key = header[index];
      if (key) record[key] = cells[index] ?? "";
    }
    records.push(record);
  }
  if (!header) throw new Error("MEPS-IC workbook is missing a header row");
  return records;
}

function parseRow(rowXml: string, strings: string[]): string[] {
  const cells: string[] = [];
  const pattern = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(rowXml))) {
    const attrs = match[1] ?? "";
    const inner = match[2] ?? "";
    const ref = attrs.match(/\br="([^"]+)"/)?.[1] ?? "";
    const type = attrs.match(/\bt="([^"]+)"/)?.[1] ?? "";
    const column = columnIndex(ref);
    if (column < 0) continue;
    let value = "";
    if (type === "s") {
      const index = Number(inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1]?.trim() ?? "");
      value = Number.isInteger(index) ? strings[index] ?? "" : "";
    } else if (type === "inlineStr") {
      value = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1] ?? "")).join("");
    } else {
      value = decodeXml(inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "").trim();
    }
    cells[column] = value;
  }
  return cells;
}

function* iterateRows(xml: Uint8Array): Generator<string> {
  const haystack = Buffer.from(xml.buffer, xml.byteOffset, xml.byteLength);
  const startTag = Buffer.from("<row");
  const endTag = Buffer.from("</row>");
  let from = 0;
  while (from < haystack.length) {
    const start = haystack.indexOf(startTag, from);
    if (start < 0) break;
    const end = haystack.indexOf(endTag, start);
    if (end < 0) break;
    yield haystack.subarray(start, end + endTag.length).toString("utf8");
    from = end + endTag.length;
  }
}

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0];
  if (!letters) return -1;
  let value = 0;
  for (const ch of letters) value = value * 26 + (ch.charCodeAt(0) - 64);
  return value - 1;
}

function decodeXml(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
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
  uncompressedSize: number;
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
    const uncompressedSize = readU32(buffer, cursor + 24);
    const nameLen = readU16(buffer, cursor + 28);
    const extraLen = readU16(buffer, cursor + 30);
    const commentLen = readU16(buffer, cursor + 32);
    const localOffset = readU32(buffer, cursor + 42);
    const entryName = Buffer.from(buffer.subarray(cursor + 46, cursor + 46 + nameLen)).toString("utf8");
    if (entryName === name) return { compression, localOffset, compressedSize, uncompressedSize };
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

function httpDate(value: string | null): string {
  if (!value) throw new Error("MEPS-IC workbook has no Last-Modified date");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`MEPS-IC Last-Modified is not a date: ${value}`);
  return date.toISOString().slice(0, 10);
}
