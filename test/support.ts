import type { Series } from "../src/schema/index.ts";

export function availableSeries(overrides: Partial<Series> = {}): Series {
  return {
    schema_version: 1,
    id: "example-index",
    title: "Example index",
    section: "cpi",
    description: "A fixture series used in tests.",
    status: "available",
    source_org: "Example Statistical Agency",
    source_url: "https://example.com/series/example-index",
    series_id: "EXAMPLE",
    units: "Index",
    frequency: "monthly",
    last_updated: "2026-11-10",
    method_notes: "Copied from the source. Gaps stay null.",
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: [
      { date: "2025-09-01", value: 100, provenance: "source" },
      { date: "2025-10-01", value: null, provenance: "source", note: "Data unavailable" },
      { date: "2025-11-01", value: 102, provenance: "source" },
    ],
    ...overrides,
  };
}
