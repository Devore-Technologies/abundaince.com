import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateSeries } from "../src/validate/index.ts";
import { availableSeries } from "./support.ts";

describe("validateSeries", () => {
  it("accepts a sourced monthly series that keeps an official gap as null", () => {
    const errors = validateSeries(availableSeries(), "example-index.json");
    assert.deepEqual(errors, []);
  });

  it("rejects a series with no source org, source URL, units, or last updated", () => {
    for (const field of ["source_org", "source_url", "units", "last_updated"] as const) {
      const errors = validateSeries(availableSeries({ [field]: "" }), "example-index.json");
      assert.ok(
        errors.some((error) => error.includes(field)),
        `expected an error naming ${field}, got ${errors.join("; ")}`,
      );
    }
  });

  it("rejects a gap that was filled or omitted", () => {
    const interpolated = availableSeries({
      observations: [
        { date: "2025-09-01", value: 100, provenance: "source" },
        {
          date: "2025-10-01",
          value: 101,
          provenance: "interpolated",
        },
        { date: "2025-11-01", value: 102, provenance: "source" },
      ],
    });
    const interpolatedErrors = validateSeries(interpolated, "example-index.json");
    assert.ok(interpolatedErrors.some((error) => error.includes("provenance")));

    const flagged = availableSeries();
    (flagged.observations[1] as { filled?: boolean }).filled = true;
    const flaggedErrors = validateSeries(flagged, "example-index.json");
    assert.ok(flaggedErrors.length > 0);

    const omitted = availableSeries({
      observations: [
        { date: "2025-09-01", value: 100, provenance: "source" },
        { date: "2025-11-01", value: 102, provenance: "source" },
      ],
    });
    const omittedErrors = validateSeries(omitted, "example-index.json");
    assert.ok(
      omittedErrors.some((error) => error.includes("2025-10") && error.includes("null")),
      omittedErrors.join("; "),
    );

    const treatment = availableSeries({ gap_treatment: "linear" as "none" });
    const treatmentErrors = validateSeries(treatment, "example-index.json");
    assert.ok(treatmentErrors.some((error) => error.includes("gap_treatment")));
  });

  it("rejects a number on a month the source marked unavailable", () => {
    const series = availableSeries({
      observations: [
        { date: "2025-09-01", value: 100, provenance: "source" },
        {
          date: "2025-10-01",
          value: 101,
          provenance: "source",
          note: "Data unavailable",
        },
        { date: "2025-11-01", value: 102, provenance: "source" },
      ],
    });
    const errors = validateSeries(series, "example-index.json");
    assert.ok(errors.some((error) => error.includes("unavailable")));
  });

  it("requires an estimate flag and a method when a number is attributed to AI", () => {
    const unflagged = availableSeries({
      section: "ai-deflation",
      ai_attribution: true,
      estimate: false,
      method_notes: "Compared listed API prices with a payroll index.",
    });
    assert.ok(
      validateSeries(unflagged, "example-index.json").some((error) => error.includes("estimate")),
    );

    const noMethod = availableSeries({
      section: "ai-deflation",
      ai_attribution: true,
      estimate: true,
      method_notes: "   ",
    });
    assert.ok(
      validateSeries(noMethod, "example-index.json").some((error) => error.includes("method_notes")),
    );

    const flagged = availableSeries({
      section: "ai-deflation",
      ai_attribution: true,
      estimate: true,
      method_notes: "Median posted API price. This is an estimate, not a transaction price.",
    });
    assert.deepEqual(validateSeries(flagged, "example-index.json"), []);
  });

  it("accepts a missing series with no observations and rejects one that smuggles a value", () => {
    const missing = availableSeries({
      status: "missing",
      source_org: "",
      source_url: "",
      series_id: "",
      units: "",
      frequency: "",
      last_updated: "",
      method_notes: "",
      observations: [],
    });
    assert.deepEqual(validateSeries(missing, "example-index.json"), []);

    const smuggled = availableSeries({
      status: "missing",
      observations: [{ date: "2025-01-01", value: 1, provenance: "source" }],
    });
    assert.ok(validateSeries(smuggled, "example-index.json").some((error) => error.includes("missing")));
  });

  it("accepts a derived series and rejects a copied series that uses derived provenance", () => {
    const derived = availableSeries({
      derived: true,
      method_notes: "Calculated from published inputs. A missing input stays null.",
      observations: [
        { date: "2025-09-01", value: 100, provenance: "derived" },
        { date: "2025-10-01", value: null, provenance: "derived" },
        { date: "2025-11-01", value: 102, provenance: "derived" },
      ],
    });
    assert.deepEqual(validateSeries(derived, "example-index.json"), []);

    const copied = availableSeries({
      observations: [{ date: "2025-11-01", value: 1, provenance: "derived" }],
    });
    assert.ok(validateSeries(copied, "example-index.json").some((error) => error.includes("provenance must be source")));
  });

  it("rejects a file whose id does not match the file name", () => {
    const errors = validateSeries(availableSeries({ id: "other" }), "example-index.json");
    assert.ok(errors.some((error) => error.includes("example-index")));
  });
});
