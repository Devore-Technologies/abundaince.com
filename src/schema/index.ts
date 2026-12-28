/** Series contract shared by data files, the validator, charts, and fetchers. */

export const SECTION_IDS = ["ai-deflation", "cpi", "realflation", "housing"] as const;

export type SectionId = (typeof SECTION_IDS)[number];

export { FAN_SPECS, FAN_WINDOWS, HEADLINE_ID, SMARTPHONES_ID, WINDOW_START } from "./fan.ts";
export type { FanSpec, FanWindow } from "./fan.ts";
export {
  HISTORY_ATTACHMENTS,
  dedicatedHistoryIds,
  historyForHost,
  hostsForHistory,
  isDedicatedHistory,
} from "./history.ts";
export type { HistoryAttachment } from "./history.ts";

export const FREQUENCIES = ["daily", "weekly", "monthly", "quarterly", "annual", "irregular"] as const;

export type Frequency = (typeof FREQUENCIES)[number];

export interface Observation {
  date: string;
  value: number | null;
  /** "source" for a copied observation. "derived" for a value calculated from published inputs. */
  provenance: string;
  note?: string;
}

export interface Series {
  schema_version: number;
  id: string;
  title: string;
  section: string;
  description: string;
  status: string;
  source_org: string;
  source_url: string;
  series_id: string;
  units: string;
  frequency: string;
  last_updated: string;
  method_notes: string;
  estimate: boolean;
  ai_attribution: boolean;
  /** Only "none" is valid. Gaps are stored as null, not filled. */
  gap_treatment: string;
  /** True when every observation is calculated from other published series. */
  derived?: boolean;
  observations: Observation[];
}

export interface FanCatalog {
  schema_version: number;
  id: string;
  title: string;
  source_org: string;
  source_url: string;
  last_updated: string;
  latest_month: string;
  method_notes: string;
  series: Series[];
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function monthIndex(date: string): number {
  return Number(date.slice(0, 4)) * 12 + (Number(date.slice(5, 7)) - 1);
}

export function addMonths(date: string, count: number): string {
  const index = monthIndex(date) + count;
  const year = Math.floor(index / 12);
  const month = ((index % 12) + 12) % 12;
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${date.slice(8, 10)}`;
}

export function formatMonth(date: string): string {
  const month = Number(date.slice(5, 7));
  return `${MONTH_NAMES[month - 1] ?? date} ${date.slice(0, 4)}`;
}

/** Year, year-quarter, or calendar month. Does not invent a missing period. */
export function formatPeriod(date: string, frequency: string): string {
  if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") return date;
  if (frequency === "annual") return date.slice(0, 4);
  if (frequency === "quarterly") {
    const month = Number(date.slice(5, 7));
    const quarter = Number.isFinite(month) ? Math.floor((month - 1) / 3) + 1 : 1;
    return `${date.slice(0, 4)} Q${quarter}`;
  }
  return formatMonth(date);
}
