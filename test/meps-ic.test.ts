import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { describe, it } from "node:test";
import { seriesToChart } from "../src/chart/index.ts";
import {
  MEPS_IC_GAP_NOTE,
  buildMepsIcSeries,
  parseMepsIcWorkbook,
} from "../src/fetch/meps-ic.ts";
import { validateSeries } from "../src/validate/index.ts";

const HEADERS = [
  "sector",
  "coverage",
  "year",
  "dashboard_name",
  "table_no",
  "estimate",
  "estimate_category",
  "estimate_subcategory",
  "table_description",
  "row_group",
  "row_label",
  "col_group",
  "col_label",
  "percent",
  "value",
  "value_rounded",
  "std_err",
  "std_err_rounded",
  "reliability_indicator",
];

describe("MEPS-IC family premiums", () => {
  it("reads official rounded dollars and leaves 2007 blank", () => {
    const workbook = mepsFixture([
      mepsRow({ table: "I.D.1", year: "1996", rounded: "4954", value: "4953.68" }),
      mepsRow({ table: "I.D.1", year: "2005", rounded: "10728", value: "10728.053624" }),
      mepsRow({ table: "I.D.1", year: "2006", rounded: "11381", value: "11380.995261" }),
      mepsRow({ table: "I.D.1", year: "2008", rounded: "12298", value: "12297.960113" }),
      mepsRow({ table: "I.D.1", year: "2020", rounded: "20758", value: "20758.090856" }),
      mepsRow({ table: "I.D.1", year: "2025", rounded: "26281", value: "26281.260709" }),
      mepsRow({ table: "I.D.1", year: "2005", rounded: "99999", value: "99999", percent: "YES" }),
      mepsRow({ table: "I.D.1", year: "2005", rounded: "88888", value: "88888", colLabel: "Less than 10 employees" }),
      mepsRow({ table: "I.D.2", year: "1996", rounded: "1275", value: "1275.26" }),
      mepsRow({ table: "I.D.2", year: "2005", rounded: "2585", value: "2585.1998294" }),
      mepsRow({ table: "I.D.2", year: "2020", rounded: "5978", value: "5977.5051358" }),
      mepsRow({ table: "I.D.2", year: "2025", rounded: "7314", value: "7314.3674712" }),
    ]);
    const parsed = parseMepsIcWorkbook(workbook);
    const premium = (year: string) => parsed.familyPremium.find((row) => row.date === `${year}-01-01`);
    const share = (year: string) => parsed.employeeShare.find((row) => row.date === `${year}-01-01`);
    assert.equal(premium("1996")?.value, 4954);
    assert.equal(premium("2005")?.value, 10728);
    assert.equal(premium("2006")?.value, 11381);
    assert.equal(premium("2008")?.value, 12298);
    assert.equal(premium("2020")?.value, 20758);
    assert.equal(premium("2025")?.value, 26281);
    assert.equal(premium("2007")?.value, null);
    assert.equal(premium("2007")?.note, MEPS_IC_GAP_NOTE);
    const midpoint = (11381 + 12298) / 2;
    assert.notEqual(premium("2007")?.value, midpoint);
    assert.equal(parsed.familyPremium.some((row) => row.value === 99999 || row.value === 88888), false);
    assert.equal(share("1996")?.value, 1275);
    assert.equal(share("2005")?.value, 2585);
    assert.equal(share("2020")?.value, 5978);
    assert.equal(share("2025")?.value, 7314);
    assert.equal(share("2007")?.value, null);
  });

  it("builds annual series with an honest 2007 gap and no 10-year language", () => {
    const parsed = parseMepsIcWorkbook(
      mepsFixture([
        mepsRow({ table: "I.D.1", year: "1996", rounded: "4954", value: "4953.68" }),
        mepsRow({ table: "I.D.1", year: "2025", rounded: "26281", value: "26281.26" }),
        mepsRow({ table: "I.D.2", year: "1996", rounded: "1275", value: "1275.26" }),
        mepsRow({ table: "I.D.2", year: "2025", rounded: "7314", value: "7314.37" }),
      ]),
    );
    const [premiums, share] = buildMepsIcSeries(parsed, "2026-11-30", "2026-12-27");
    assert.equal(premiums.id, "health-insurance-premiums-family");
    assert.equal(share.id, "health-insurance-employee-share-family");
    assert.equal(premiums.section, "realflation");
    assert.equal(premiums.frequency, "annual");
    assert.equal(premiums.units, "$/year");
    assert.equal(premiums.source_org, "AHRQ / U.S. Census Bureau");
    assert.equal(premiums.gap_treatment, "none");
    assert.equal(premiums.observations.find((row) => row.date === "2007-01-01")?.value, null);
    assert.equal(premiums.observations.find((row) => row.date === "2007-01-01")?.note, MEPS_IC_GAP_NOTE);
    assert.match(premiums.method_notes, /I\.D\.1/);
    assert.match(share.method_notes, /I\.D\.2/);
    assert.match(premiums.method_notes, /not fielded in 2007/);
    assert.equal(premiums.method_notes.includes("10-year window"), false, premiums.method_notes);
    assert.match(premiums.method_notes, /No value is interpolated/);
    assert.deepEqual(validateSeries(premiums, "health-insurance-premiums-family.json"), []);
    assert.deepEqual(validateSeries(share, "health-insurance-employee-share-family.json"), []);
    const chart = seriesToChart([premiums], { transform: "level" });
    assert.equal(chart.points.some((point) => point.date === "2007-01-01"), false);
    const moves = [...chart.svg.matchAll(/<path d="([^"]*)"/g)].reduce(
      (count, match) => count + (match[1].match(/M/g)?.length ?? 0),
      0,
    );
    const dots = chart.svg.match(/class="isolated-dot"/g)?.length ?? 0;
    assert.ok(moves + dots >= 2, `2007 gap should break the line, got ${moves} path moves and ${dots} dots`);
  });
});

function mepsRow(input: {
  table: "I.D.1" | "I.D.2";
  year: string;
  rounded: string;
  value: string;
  percent?: string;
  colLabel?: string;
  rowLabel?: string;
}): string[] {
  const row = Array.from({ length: HEADERS.length }, () => "");
  row[0] = "Private";
  row[1] = "National";
  row[2] = input.year;
  row[3] = "Premiums/Contributions/Enrollments";
  row[4] = input.table;
  row[5] = input.table === "I.D.1"
    ? "Average total family premium (in dollars) per enrolled employee"
    : "Average total employee contribution (in dollars) per enrolled employee for family coverage";
  row[10] = input.rowLabel ?? "United States";
  row[11] = "Firm size";
  row[12] = input.colLabel ?? "Total";
  row[13] = input.percent ?? "NO";
  row[14] = input.value;
  row[15] = input.rounded;
  return row;
}

function mepsFixture(rows: string[][]): Uint8Array {
  const strings: string[] = [];
  const index = new Map<string, number>();
  const intern = (value: string): number => {
    const found = index.get(value);
    if (found !== undefined) return found;
    const next = strings.length;
    strings.push(value);
    index.set(value, next);
    return next;
  };
  for (const header of HEADERS) intern(header);
  const cell = (ref: string, value: string, shared: boolean): string => {
    if (shared) return `<c r="${ref}" t="s"><v>${intern(value)}</v></c>`;
    return `<c r="${ref}"><v>${escapeXml(value)}</v></c>`;
  };
  const col = (index: number): string => {
    let n = index + 1;
    let out = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };
  const sheetRows = [HEADERS, ...rows].map((values, rowIndex) => {
    const r = rowIndex + 1;
    const cells = values.map((value, column) => cell(`${col(column)}${r}`, value, !/^-?\d+(\.\d+)?$/.test(value) || column < 14));
    return `<row r="${r}">${cells.join("")}</row>`;
  });
  const ns = "http://purl.oclc.org/ooxml/spreadsheetml/main";
  const sst = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="${ns}" count="${strings.length}" uniqueCount="${strings.length}">${strings.map((text) => `<si><t>${escapeXml(text)}</t></si>`).join("")}</sst>`;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${ns}"><sheetData>${sheetRows.join("")}</sheetData></worksheet>`;
  return zipStore([
    { name: "xl/sharedStrings.xml", data: Buffer.from(sst) },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(sheet) },
  ]);
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const data = Buffer.from(file.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length + data.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    data.copy(local, 30 + name.length);
    locals.push(local);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, eocd]);
}
