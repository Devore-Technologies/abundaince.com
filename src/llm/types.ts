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

/** An ECI record-setter left off the priced plot because Epoch published no price. */
export interface FrontierOmitted {
  id_model_version: string;
  name: string;
  organization: string;
  released: string;
  eci: number;
  eci_ci_low: number | null;
  eci_ci_high: number | null;
  reason: "no published price";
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
