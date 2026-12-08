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
