import type { Series } from "../../src/schema/index.ts";

function monthly(start: string, values: readonly (number | null)[]): Series["observations"] {
  const [yearText, monthText] = start.split("-");
  let year = Number(yearText);
  let month = Number(monthText);
  return values.map((value) => {
    const date = `${year}-${String(month).padStart(2, "0")}-01`;
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
    return { date, value, provenance: "source" };
  });
}

function series(partial: Partial<Series> & Pick<Series, "id" | "title" | "units" | "observations">): Series {
  return {
    schema_version: 1,
    section: "cpi",
    description: "Fixture series for share-card copy.",
    status: "available",
    source_org: "U.S. Bureau of Labor Statistics",
    source_url: "https://example.com/fixture",
    series_id: "FIXTURE",
    frequency: "monthly",
    last_updated: "2024-03-10",
    method_notes: "Fixture values. Gaps stay null.",
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    ...partial,
  };
}

/** Ground beef rises from $4.00 to $6.00, +50.0%, while CPI rises 10.0%. */
export const FIXTURE_CPI_UP: Series = series({
  id: "cpi-u-headline",
  title: "Headline CPI-U",
  units: "Index 1982-84=100",
  last_updated: "2024-03-10",
  observations: monthly("2020-01", [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]),
});

export const FIXTURE_BEEF_UP: Series = series({
  id: "beef",
  title: "Ground beef",
  units: "U.S. Dollars",
  observations: monthly("2020-01", [4, 4.2, 4.4, 4.6, 4.8, 5, 5.2, 5.4, 5.6, 5.8, 6]),
});

/** Ground beef falls from $6.00 to $4.50, −25.0%. */
export const FIXTURE_BEEF_DOWN: Series = series({
  id: "beef",
  title: "Ground beef",
  units: "U.S. Dollars",
  observations: monthly("2020-01", [6, 5.8, 5.6, 5.4, 5.2, 5, 4.9, 4.8, 4.7, 4.6, 4.5]),
});

/** Health insurance index falls from 200 to 160, −20.0%. */
export const FIXTURE_HEALTH_DOWN: Series = series({
  id: "health-insurance",
  title: "Health insurance",
  units: "Index DECEMBER 2005=100",
  observations: monthly("2020-01", [200, 196, 192, 188, 184, 180, 176, 172, 168, 164, 160]),
});

/** Seven January-to-January years, used to check year-label spacing. */
export const FIXTURE_CPI_YEARS: Series = series({
  id: "cpi-u-headline",
  title: "Headline CPI-U",
  units: "Index 1982-84=100",
  last_updated: "2026-01-10",
  observations: monthly("2020-01", Array.from({ length: 73 }, (_, index) => 100 + index * 0.4)),
});

export const FIXTURE_BEEF_YEARS: Series = series({
  id: "beef",
  title: "Ground beef",
  units: "U.S. Dollars",
  last_updated: "2026-01-10",
  observations: monthly("2020-01", Array.from({ length: 73 }, (_, index) => 4 + index * 0.03)),
});

export const FIXTURE_BEEF_HEADLINE = "Ground beef went from $4 to $6 a pound";
export const FIXTURE_BEEF_CHANGE = "▲ Up 50.0% since January 2020";
export const FIXTURE_BEEF_CPI = "Overall prices (CPI) ▲ up 10.0%";
export const FIXTURE_BEEF_DOWN_HEADLINE = "Ground beef went from $6 to $4.50 a pound";
export const FIXTURE_BEEF_DOWN_CHANGE = "▼ Down 25.0% since January 2020";
export const FIXTURE_HEALTH_HEADLINE = "▼ The BLS health insurance index went down 20.0% since January 2020";
