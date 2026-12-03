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
