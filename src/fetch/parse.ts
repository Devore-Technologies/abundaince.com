/** Turn public FRED and BLS payloads into observations. Blank cells stay null. */

import { isIsoDate } from "../schema/index.ts";

export interface DatedValue {
  date: string;
  value: number | null;
  note?: string;
}

const SHORT_MONTHS: Record<string, string> = {
  Jan: "01",
  Feb: "02",
  Mar: "03",
  Apr: "04",
  May: "05",
  Jun: "06",
  Jul: "07",
  Aug: "08",
  Sep: "09",
  Oct: "10",
  Nov: "11",
  Dec: "12",
};

export function parseFredCsv(text: string): { seriesId: string; rows: DatedValue[] } {
  const lines = text.replaceAll("\r\n", "\n").replaceAll("\r", "\n").split("\n").filter((line) => line.trim() !== "");
  if (lines.length < 2) throw new Error("FRED CSV has no observations");
  const seriesId = lines[0].split(",")[1]?.trim();
  if (!seriesId) throw new Error("FRED CSV is missing a series id");
  const rows: DatedValue[] = [];
  for (const line of lines.slice(1)) {
    const comma = line.indexOf(",");
    if (comma < 0) throw new Error(`FRED CSV row is not comma-separated: ${line}`);
    const date = line.slice(0, comma).trim();
    if (!isIsoDate(date)) throw new Error(`FRED CSV date is invalid: ${date}`);
    rows.push({ date, value: parseSourceNumber(line.slice(comma + 1).trim()) });
  }
  return { seriesId, rows };
}

export function parseFredUpdatedLabel(label: string): string {
  const match = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/.exec(label.trim());
  if (!match) throw new Error(`FRED updated label is not a date: ${label}`);
  const month = SHORT_MONTHS[match[1]];
  if (!month) throw new Error(`FRED updated label has an unknown month: ${label}`);
  const iso = `${match[3]}-${month}-${match[2].padStart(2, "0")}`;
  if (!isIsoDate(iso)) throw new Error(`FRED updated label is not a real date: ${label}`);
  return iso;
}

export function readFredUpdatedDate(html: string): string {
  const match = html.match(/series-meta-updated-date">([A-Za-z]+ \d{1,2}, \d{4})/);
  if (!match) throw new Error("FRED page did not include an updated date");
  return parseFredUpdatedLabel(match[1]);
}

export interface FredPageFacts {
  title: string;
  units: string;
  frequencyLabel: string;
  frequency: "daily" | "weekly" | "monthly" | "quarterly" | "annual";
  seasonalAdjustment: "Seasonally Adjusted" | "Not Seasonally Adjusted";
  lastUpdated: string;
  sourceOrg: string;
  sourceHref: string;
  latestDate: string;
  latestValue: number | null;
}

const FREQUENCY_LABELS: Record<string, FredPageFacts["frequency"]> = {
  Daily: "daily",
  Weekly: "weekly",
  Monthly: "monthly",
  Quarterly: "quarterly",
  Annual: "annual",
};

/** Read the fields a FRED series page prints. Does not invent a unit, frequency, or date. */
export function readFredSeriesFacts(html: string): FredPageFacts {
  const title = decodeHtml(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1]?.trim() ?? "");
  if (!title) throw new Error("FRED page did not include a series title");
  const units = decodeHtml(html.match(/series-meta-value-units">([^<]+)/)?.[1]?.trim() ?? "");
  if (!units) throw new Error("FRED page did not include units");
  const aroundUnits = html.match(/series-meta-value-units">[^<]*<\/span>([\s\S]{0,240})/)?.[1] ?? "";
  const seasonalAdjustment = /Not Seasonally Adjusted/.test(aroundUnits)
    ? "Not Seasonally Adjusted"
    : /Seasonally Adjusted/.test(aroundUnits)
      ? "Seasonally Adjusted"
      : undefined;
  if (!seasonalAdjustment) throw new Error("FRED page did not include seasonal adjustment");
  const frequencyHtml = html.match(/series-meta-value-frequency">([\s\S]*?)<\/span>/)?.[1];
  const frequencyLabel = frequencyHtml
    ?.replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!frequencyLabel) throw new Error("FRED page did not include a frequency");
  const frequencyName = frequencyLabel.replace(/,.*$/, "").trim();
  const frequency = FREQUENCY_LABELS[frequencyName];
  if (!frequency) throw new Error(`FRED frequency is not supported: ${frequencyLabel}`);
  const source = html.match(/class="note-source[^"]*"[^>]*href="([^"]+)"[^>]*>\s*([^<]+)/);
  if (!source) throw new Error("FRED page did not include a source");
  const sourceHref = source[1].trim();
  const sourceOrg = decodeHtml(source[2].trim().replace(/\s+/g, " "));
  if (!sourceOrg || !/^https?:\/\//.test(sourceHref)) throw new Error("FRED page source is incomplete");
  const latest = readLatestObservation(html);
  return {
    title,
    units,
    frequencyLabel,
    frequency,
    seasonalAdjustment,
    lastUpdated: readFredUpdatedDate(html),
    sourceOrg,
    sourceHref,
    latestDate: latest.date,
    latestValue: latest.value,
  };
}

function readLatestObservation(html: string): { date: string; value: number | null } {
  const found: { index: number; date: string; raw: string }[] = [];
  const iso = html.match(/(\d{4}-\d{2}-\d{2}):\s*<span class="series-meta-observation-value">([^<]*)<\/span>/);
  if (iso?.index !== undefined) {
    if (!isIsoDate(iso[1])) throw new Error(`FRED latest observation date is invalid: ${iso[1]}`);
    found.push({ index: iso.index, date: iso[1], raw: iso[2] });
  }
  const quarter = html.match(/Q([1-4])\s+(\d{4}):\s*<span class="series-meta-observation-value">([^<]*)<\/span>/);
  if (quarter?.index !== undefined) {
    const month = ["01", "04", "07", "10"][Number(quarter[1]) - 1];
    found.push({ index: quarter.index, date: `${quarter[2]}-${month}-01`, raw: quarter[3] });
  }
  const named = html.match(/([A-Z][a-z]{2})\s+(\d{4}):\s*<span class="series-meta-observation-value">([^<]*)<\/span>/);
  if (named?.index !== undefined) {
    const month = SHORT_MONTHS[named[1]];
    if (!month) throw new Error(`FRED latest observation has an unknown month: ${named[1]}`);
    found.push({ index: named.index, date: `${named[2]}-${month}-01`, raw: named[3] });
  }
  const annual = html.match(/(?:^|[\s>])(\d{4}):\s*<span class="series-meta-observation-value">([^<]*)<\/span>/);
  if (annual?.index !== undefined) found.push({ index: annual.index, date: `${annual[1]}-01-01`, raw: annual[2] });
  const latest = found.sort((left, right) => left.index - right.index)[0];
  if (!latest || !isIsoDate(latest.date)) throw new Error("FRED page did not include a latest observation");
  return { date: latest.date, value: parseSourceNumber(latest.raw.replaceAll(",", "").trim()) };
}

function decodeHtml(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replace(/&#(\d+);/g, (_, digits: string) => String.fromCodePoint(Number(digits)));
}

export function parseFredApiObservations(payload: unknown): DatedValue[] {
  if (!isRecord(payload) || !Array.isArray(payload.observations)) throw new Error("FRED API observations payload is invalid");
  return payload.observations.map((entry) => {
    if (!isRecord(entry) || typeof entry.date !== "string" || typeof entry.value !== "string") {
      throw new Error("FRED API observation is invalid");
    }
    if (!isIsoDate(entry.date)) throw new Error(`FRED API date is invalid: ${entry.date}`);
    return { date: entry.date, value: parseSourceNumber(entry.value.trim()) };
  });
}

export function parseFredApiUpdated(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.seriess) || !isRecord(payload.seriess[0])) {
    throw new Error("FRED API series payload is invalid");
  }
  const raw = payload.seriess[0].last_updated;
  if (typeof raw !== "string") throw new Error("FRED API series has no last_updated");
  const date = raw.slice(0, 10);
  if (!isIsoDate(date)) throw new Error("FRED API last_updated is not a date");
  return date;
}

export interface CuSeriesRecord {
  seriesId: string;
  seasonal: string;
  periodicity: string;
  basePeriod: string;
  title: string;
  beginYear: string;
  beginPeriod: string;
  endYear: string;
  endPeriod: string;
}

/** Read BLS cu.footnote codes. Unknown codes stay as the raw letter. */
export function parseBlsFootnotes(text: string): Map<string, string> {
  const footnotes = new Map<string, string>();
  for (const line of text.replaceAll("\r\n", "\n").split("\n")) {
    if (line.trim() === "" || line.startsWith("footnote_code")) continue;
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const code = line.slice(0, tab).trim();
    const note = line.slice(tab + 1).trim();
    if (code && note) footnotes.set(code, note);
  }
  return footnotes;
}

/**
 * Read official BLS annual averages (period M13) from a cu.data.* category file.
 * Monthly rows are skipped. A blank or "-" value stays null.
 */
export function parseBlsAnnualAverages(text: string, seriesId: string): DatedValue[] {
  const rows: DatedValue[] = [];
  for (const line of text.replaceAll("\r\n", "\n").split("\n")) {
    if (line.trim() === "" || line.startsWith("series_id")) continue;
    const parts = line.split("\t");
    if (parts.length < 4) continue;
    if (parts[0].trim() !== seriesId) continue;
    if (parts[2].trim() !== "M13") continue;
    const year = parts[1].trim();
    const date = `${year}-01-01`;
    if (!isIsoDate(date)) throw new Error(`BLS annual date is invalid: ${date}`);
    rows.push({ date, value: parseSourceNumber(parts[3].trim() === "-" ? "" : parts[3].trim()) });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

/**
 * Read monthly rows from a BLS cu.data.* category file.
 * Annual averages (M13) are skipped. A blank or "-" value stays null.
 */
export function parseBlsFlatFile(text: string, seriesId: string, footnotes = new Map<string, string>()): DatedValue[] {
  const rows: DatedValue[] = [];
  for (const line of text.replaceAll("\r\n", "\n").split("\n")) {
    if (line.trim() === "" || line.startsWith("series_id")) continue;
    const parts = line.split("\t");
    if (parts.length < 4) continue;
    if (parts[0].trim() !== seriesId) continue;
    const period = parts[2].trim();
    if (!/^M(0[1-9]|1[0-2])$/.test(period)) continue;
    const year = parts[1].trim();
    const date = `${year}-${period.slice(1)}-01`;
    if (!isIsoDate(date)) throw new Error(`BLS date is invalid: ${date}`);
    const value = parseSourceNumber(parts[3].trim() === "-" ? "" : parts[3].trim());
    const codes = (parts[4] ?? "").trim();
    const note = codes
      .split(/(?=[A-Z])/)
      .map((code) => code.trim())
      .filter(Boolean)
      .map((code) => footnotes.get(code) ?? "")
      .filter(Boolean)
      .join("; ");
    const row: DatedValue = { date, value };
    if (note) row.note = note;
    rows.push(row);
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

/** Read the public BLS cu.series catalog. The series title and base period come from that file. */
export function parseCuSeriesCatalog(text: string): Map<string, CuSeriesRecord> {
  const catalog = new Map<string, CuSeriesRecord>();
  for (const line of text.replaceAll("\r\n", "\n").split("\n")) {
    if (line.trim() === "" || line.startsWith("series_id")) continue;
    const parts = line.split("\t");
    if (parts.length < 13) continue;
    const seriesId = parts[0].trim();
    if (!seriesId) continue;
    catalog.set(seriesId, {
      seriesId,
      seasonal: parts[3].trim(),
      periodicity: parts[4].trim(),
      basePeriod: parts[6].trim(),
      title: parts[7].trim(),
      beginYear: parts[9].trim(),
      beginPeriod: parts[10].trim(),
      endYear: parts[11].trim(),
      endPeriod: parts[12].trim(),
    });
  }
  return catalog;
}

export function parseBlsSeries(input: unknown): DatedValue[] {
  if (!isRecord(input) || !Array.isArray(input.data)) throw new Error("BLS series payload is invalid");
  const rows: DatedValue[] = [];
  for (const point of input.data) {
    if (!isRecord(point) || typeof point.year !== "string" || typeof point.period !== "string" || typeof point.value !== "string") {
      throw new Error("BLS observation is invalid");
    }
    if (!/^M(0[1-9]|1[0-2])$/.test(point.period)) continue;
    const date = `${point.year}-${point.period.slice(1)}-01`;
    if (!isIsoDate(date)) throw new Error(`BLS date is invalid: ${date}`);
    const note = footnoteText(point.footnotes);
    const row: DatedValue = { date, value: parseSourceNumber(point.value === "-" ? "" : point.value.trim()) };
    if (note) row.note = note;
    rows.push(row);
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return rows;
}

export function agreeOnOverlap(
  left: DatedValue[],
  right: DatedValue[],
): { ok: boolean; errors: string[] } {
  if (left.length === 0 || right.length === 0) return { ok: false, errors: ["overlap is empty"] };
  const leftDates = left.map((row) => row.date).sort();
  const rightDates = right.map((row) => row.date).sort();
  const start = leftDates[0] > rightDates[0] ? leftDates[0] : rightDates[0];
  const end = leftDates[leftDates.length - 1] < rightDates[rightDates.length - 1]
    ? leftDates[leftDates.length - 1]
    : rightDates[rightDates.length - 1];
  if (start > end) return { ok: false, errors: ["ranges do not overlap"] };

  const leftMap = new Map(left.map((row) => [row.date, row.value]));
  const rightMap = new Map(right.map((row) => [row.date, row.value]));
  const dates = new Set<string>();
  for (const date of leftMap.keys()) if (date >= start && date <= end) dates.add(date);
  for (const date of rightMap.keys()) if (date >= start && date <= end) dates.add(date);

  const errors: string[] = [];
  for (const date of [...dates].sort()) {
    if (!leftMap.has(date) || !rightMap.has(date)) {
      errors.push(`${date} is missing from one source`);
      continue;
    }
    const a = leftMap.get(date) ?? null;
    const b = rightMap.get(date) ?? null;
    if (!sameValue(a, b)) errors.push(`${date} disagrees (${String(a)} vs ${String(b)})`);
  }
  return { ok: errors.length === 0, errors };
}

function footnoteText(footnotes: unknown): string {
  if (!Array.isArray(footnotes)) return "";
  return footnotes
    .flatMap((footnote) => {
      if (!isRecord(footnote) || typeof footnote.text !== "string") return [];
      const text = footnote.text.trim();
      return text ? [text] : [];
    })
    .join("; ");
}

/**
 * Annual NIPA underlying-detail rows only. Period must be a calendar year.
 * Monthly (1959M01) and quarterly (1959Q1) rows are skipped, never converted.
 */
export function parseBeaNipaAnnual(text: string, seriesCode: string): DatedValue[] {
  if (!/^[A-Z0-9]+$/.test(seriesCode)) throw new Error(`BEA series code is invalid: ${seriesCode}`);
  const lines = text.replaceAll("\r\n", "\n").replaceAll("\r", "\n").split("\n");
  const rows: DatedValue[] = [];
  const seen = new Set<string>();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith(`${seriesCode},`)) continue;
    if (/^[A-Z0-9]+,\d{4}[MQ]\d{1,2},/.test(line)) continue;
    const match = /^([A-Z0-9]+),(\d{4}),(.*)$/.exec(line);
    if (!match) throw new Error(`BEA NIPA annual row is invalid: ${line}`);
    if (match[1] !== seriesCode) continue;
    const date = `${match[2]}-01-01`;
    if (!isIsoDate(date)) throw new Error(`BEA NIPA year is invalid: ${match[2]}`);
    if (seen.has(date)) throw new Error(`BEA NIPA duplicate year ${match[2]} for ${seriesCode}`);
    seen.add(date);
    let cell = match[3].trim();
    if (cell.startsWith('"') && cell.endsWith('"')) cell = cell.slice(1, -1);
    rows.push({ date, value: parseSourceNumber(cell.replaceAll(",", "").trim()) });
  }
  if (rows.length === 0) throw new Error(`BEA NIPA annual file has no rows for ${seriesCode}`);
  return rows.sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
}

function parseSourceNumber(raw: string): number | null {
  if (raw === "" || raw === ".") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`source value is not a number: ${raw}`);
  return value;
}

function sameValue(left: number | null, right: number | null): boolean {
  if (left === null || right === null) return left === right;
  return Math.abs(left - right) < 0.00051;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
