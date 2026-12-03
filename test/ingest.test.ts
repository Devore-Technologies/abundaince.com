import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agreeOnOverlap,
  parseBlsSeries,
  parseFredCsv,
  parseFredUpdatedLabel,
} from "../src/fetch/index.ts";

describe("public source parsers", () => {
  it("keeps a blank FRED cell as null and does not invent months", () => {
    const parsed = parseFredCsv(
      [
        "observation_date,CPIAUCNS",
        "2025-09-01,324.800",
        "2025-10-01,",
        "2025-11-01,324.122",
      ].join("\n"),
    );
    assert.equal(parsed.seriesId, "CPIAUCNS");
    assert.deepEqual(parsed.rows, [
      { date: "2025-09-01", value: 324.8 },
      { date: "2025-10-01", value: null },
      { date: "2025-11-01", value: 324.122 },
    ]);
  });

  it("reads the FRED updated label as an ISO date", () => {
    assert.equal(parseFredUpdatedLabel("Nov 10, 2026"), "2026-11-10");
  });

  it("reads a BLS missing month as null and keeps the footnote", () => {
    const rows = parseBlsSeries({
      seriesID: "CUUR0000SA0",
      data: [
        { year: "2025", period: "M11", periodName: "November", value: "324.122", footnotes: [{}] },
        {
          year: "2025",
          period: "M10",
          periodName: "October",
          value: "-",
          footnotes: [{ code: "X", text: "Data unavailable due to the 2025 lapse in appropriations" }],
        },
        { year: "2025", period: "M13", periodName: "Annual", value: "999.000", footnotes: [{}] },
      ],
    });
    assert.deepEqual(rows, [
      { date: "2025-10-01", value: null, note: "Data unavailable due to the 2025 lapse in appropriations" },
      { date: "2025-11-01", value: 324.122 },
    ]);
  });

  it("rejects an overlap where one source has a number and the other has a gap", () => {
    const result = agreeOnOverlap(
      [
        { date: "2025-10-01", value: null },
        { date: "2025-11-01", value: 1 },
      ],
      [{ date: "2025-10-01", value: 1.5 }, { date: "2025-11-01", value: 1 }],
    );
    assert.equal(result.ok, false);
  });
});
