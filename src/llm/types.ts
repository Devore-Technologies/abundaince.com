/** Price and benchmark rows read from public pages. The refresh script appends to these files. */

export interface TokenPrice {
  provider: string;
  model_id: string;
  model_name: string;
  date: string;
  input_per_million: number;
  output_per_million: number;
  source_url: string;
  snapshot_url: string | null;
  captured: string;
  quote: string;
  note: string;
}

export interface BenchmarkScore {
  provider: string;
  model_id: string;
  benchmark: string;
  score: number;
  score_date: string;
  source_url: string;
  source_label: string;
  quote: string;
}

export interface ThresholdSpec {
  id: string;
  benchmark: string;
  minimum: number;
  anchor_model_id: string;
  anchor_date: string;
  label: string;
  series_id: string;
}

export interface ThresholdFile {
  blend: { input_weight: number; output_weight: number; formula: string };
  thresholds: ThresholdSpec[];
}

/** One Epoch model version with a published ECI score and published token prices. */
export interface FrontierModel {
  id_model_version: string;
  name: string;
  organization: string;
  released: string;
  eci: number;
  eci_ci_low: number | null;
  eci_ci_high: number | null;
  input_per_million: number;
  output_per_million: number;
  /** Derived. (3 × input + output) / 4. */
  blend_per_million: number;
  record_setter: boolean;
  link: string;
}

export type FrontierOmittedReason = "no published price" | `no longer in Epoch AI data as of ${string}`;

export const DROPPED_EPOCH_REASON = /^no longer in Epoch AI data as of \d{4}-\d{2}-\d{2}$/;

export function isDroppedEpochReason(reason: string): boolean {
  return DROPPED_EPOCH_REASON.test(reason);
}

/** A model left off the priced plot: no published price, or Epoch no longer lists it. */
export interface FrontierOmitted {
  id_model_version: string;
  name: string;
  organization: string;
  released: string;
  eci: number;
  eci_ci_low: number | null;
  eci_ci_high: number | null;
  reason: FrontierOmittedReason;
}

export interface FrontierFile {
  schema_version: number;
  source_org: string;
  source_url: string;
  csv_url: string;
  series_id: string;
  license: string;
  license_url: string;
  last_updated: string;
  retrieved: string;
  units: string;
  blend_formula: string;
  method_notes: string;
  models: FrontierModel[];
  omitted_record_setters: FrontierOmitted[];
}

export interface FrontierLeaderTransition {
  start: string;
  end: string | null;
  name: string;
  id_model_version: string;
  organization: string;
  eci: number;
  input_per_million: number | null;
  output_per_million: number | null;
  blend_per_million: number | null;
  price_status: "priced" | "missing";
  sources: string[];
  note: string;
}

export interface FrontierLeaderMonth {
  month: string;
  as_of: string;
  label: string;
  capability_name: string;
  capability_id: string;
  capability_organization: string;
  capability_eci: number;
  capability_price_status: "priced" | "missing";
  name: string;
  id_model_version: string;
  organization: string;
  eci: number;
  leader_since: string;
  input_per_million: number | null;
  output_per_million: number | null;
  blend_per_million: number | null;
  priced_fallback: boolean;
  fallback_note: string;
  leader_changes_within_month: string[];
  sources: string[];
}

export interface FrontierLeaderAnchor {
  year: number;
  as_of: string;
  name: string;
  id_model_version: string;
  organization: string;
  eci: number;
  leader_since: string;
  input_per_million: number;
  output_per_million: number;
  blend_per_million: number;
  priced_fallback: boolean;
  fallback_note: string;
}

export interface FrontierLeadersFile {
  schema_version: number;
  id: string;
  title: string;
  source_org: string;
  source_url: string;
  csv_url: string;
  license: string;
  license_url: string;
  last_updated: string;
  units: string;
  blend_formula: string;
  method_notes: string;
  yearly_anchors: FrontierLeaderAnchor[];
  transitions: FrontierLeaderTransition[];
  months: FrontierLeaderMonth[];
}
