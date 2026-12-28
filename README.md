# abundAInce

Tracking the Cost of Goods and Services in the Age of Abundance.

abundAInce.com is a sourced tracker of how AI is changing what things cost. Every series is charted against headline CPI. The home page leads with one comparison computed from the files: the lowest GPT-3-level MMLU token price against headline CPI over the same months. Household prices are line charts of the percent change since January 2020. Source, units, and notes sit on the chart tip and under Notes. The rules are on `/methodology/`. If a number is not in a source file, the page says so.

The Worker `abundaince-test` is the default deploy target (`npx wrangler deploy`). Production (`abundaince`, custom domains abundaince.com and www.abundaince.com) is deployed only by manual GitHub Actions dispatch of the deploy workflow. Do not deploy production until the domain nameservers point at Cloudflare. Do not commit secrets.

## What renders

Headline CPI-U and core CPI-U (not seasonally adjusted) are the reference lines. Seasonally adjusted headline, core, and the CPI-U groups are drawn from the FRED public CSV of the BLS series. October 2025 is null where the source published no value. The chart leaves that month blank.

The household basket is loaded from public BLS prices and CPI item indexes, plus the EIA weekly regular gasoline price. Item indexes that FRED does not publish are copied from the official BLS CPI-U category flat files, so the full published monthly history is kept. When `BLS_API_KEY` is set, the same history is pulled in 20-year API windows. Family health insurance premiums come from the AHRQ / U.S. Census Bureau MEPS-IC private-sector national tables.

Housing uses the FHFA purchase-only index, BLS rent and owners' equivalent rent, Census new-home prices and household income, and the Freddie Mac 30-year mortgage rate. The mortgage payment and price-to-income lines are derived from those published series.

AI deflation copies Epoch AI’s lowest published inference price at each fixed performance level (CC BY 4.0). The fitted regression column is not copied. The Getting cheaper page also charts Epoch AI’s benchmarked models file: ECI scores on a linear scale and blended token prices on a log scale. Each dot is one model version. Variants are not averaged, and a missing price is left out. Tax return preparation is the BLS item index. Translation, transcription, stock images, freelance coding, and customer support have no public time series yet.

A series with no loaded file is an explicit card: **Series not available yet**. Those cards are not charts. Case-Shiller is not listed. It is a proprietary index.

## Modules

The site is split so the pages can move to another host later. These pieces do not reach into each other:

1. **Data and schema** (`data/series/*.json`, `src/schema`) is the series contract: id, source, units, observations.
2. **Validator** (`src/validate`) checks that contract. It does not render or fetch.
3. **Charts** (`src/chart`) is a pure function, `seriesToSvg`, from series values to an SVG string. `seriesToChart` returns that SVG plus the point coordinates a tooltip uses.
4. **Templates** (`src/templates`) are the HTML layout. They call the chart functions. A small `chart.js` file handles hover, tap, and arrow keys. They do not fetch.
5. **Fetchers** (`src/fetch`, `scripts/fetch-cpi.ts`) download public sources and return series files. They do not import charts or templates.

`scripts/build.ts` is the only composition step: read the files, validate, render, write `dist/`. `src/index.ts` is a thin Worker that serves those static files.

## Data rules

- A published series needs `source_org`, `source_url`, `series_id`, `units`, `frequency`, `last_updated`, and `method_notes`.
- Observations are `{ "date", "value", "provenance" }`. `provenance` is `"source"` for a copied number. A calculated series sets `derived` to true and uses `"derived"`. Do not invent an input. If an input is missing, the calculated period is null.
- A month the source did not publish is stored as `"value": null`. Do not interpolate, carry forward, or omit the month from a monthly series. `gap_treatment` must be `"none"`. The validator fails the build otherwise.
- Indexing a chart to 100, or a 12-month percent change, only rescales published pairs. A pair with a null month is skipped.
- `ai_attribution: true` requires `estimate: true`. Once the series has observations, `method_notes` must explain the estimate, and the page prints that method.
- `status: "missing"` means `observations` is empty. The page shows “Series not available yet” and no SVG.
- Files are versioned in git. Replace a file in a new commit when a source revises it. Do not rewrite history to hide a revision.

`npm run validate` and `npm run build` both exit non-zero when a file breaks these rules. `npm test` covers the validator, the chart gaps, and the missing-series card.

## Series file

`data/series/<id>.json`:

```json
{
  "schema_version": 1,
  "id": "eggs",
  "title": "Eggs",
  "section": "realflation",
  "description": "What this series will measure, with no invented number.",
  "status": "missing",
  "source_org": "",
  "source_url": "",
  "series_id": "",
  "units": "",
  "frequency": "",
  "last_updated": "",
  "method_notes": "",
  "estimate": false,
  "ai_attribution": false,
  "gap_treatment": "none",
  "observations": []
}
```

`section` is one of `ai-deflation`, `cpi`, `realflation`, `housing`. Monthly observations are dated `YYYY-MM-01`.

## Add a series

1. Add `data/series/<id>.json` with a real source. Use `null` for unpublished periods.
2. Add the same id to that section’s list in `src/templates/sections.ts`, in the order it should appear.
3. If the number attributes a change to AI, set `ai_attribution` and `estimate` to true and write the method in `method_notes`.
4. Run `npm run validate` and `npm test`.

To refresh headline and core CPI, copy `scripts/fetch-cpi.ts`. It reads the public FRED CSV (or the FRED API when `FRED_API_KEY` is set) and checks every overlapping month against BLS. It refuses to write the file if the two sources disagree.

`npm run fetch:cpi-items` reloads the seasonally adjusted and not seasonally adjusted CPI groups from the keyless FRED CSV at `https://fred.stlouisfed.org/graph/fredgraph.csv?id=ID`. It also reads the FRED series page for the title, units, frequency, seasonal adjustment, source, and latest observation. The file is not written if that page disagrees with the CSV.

`npm run fetch:housing` reloads the public housing series from the same FRED CSV. Median household income then prepends Census table H-5 current-dollar All Races medians for 1967–1983. FRED MEHOINUSA646N keeps 1984 onward. A later refresh that omits those early years keeps the stored Census values. The mortgage payment and the price-to-income ratio are calculated from Census new-home prices. They are labeled derived. A period with a missing input stays null. Price-to-income starts in 1967, the first year both MSPUS and H-5 income are published.

`npm run fetch:basket` reloads the household basket the same way. Groceries, eggs, ground beef, electricity, tenants and household insurance, and new and used vehicles come from the FRED CSV. Weekly gasoline is FRED series GASREGW, checked against the EIA weekly regular all-formulations series EMM_EPMR_PTE_NUS_DPG. Motor vehicle insurance, health insurance, day care and preschool, college tuition, and tax preparation are not on FRED. Those series are copied from the official BLS CPI-U category files (`cu.data.14` through `cu.data.18`), never `cu.data.0.Current`, which starts in 1997 for some series. When `BLS_API_KEY` is set, the same full history is requested in 20-year API windows. A blank month, including October 2025, stays null.

`npm run fetch:meps-ic` reloads the two annual family premium series from the AHRQ / U.S. Census Bureau MEPS-IC private-sector national workbook. Table I.D.1 is the average total family premium. Table I.D.2 is the employee contribution. 2007 is stored as null because MEPS-IC was not fielded that year.

`npm run fetch:fan` reloads the Chart of the Century CPI-U series into `data/fan/chart-of-the-century.json` from the official BLS CPI-U category flat files, from each series’ first published month. When `BLS_API_KEY` is set, the same full history is requested in 20-year API windows starting in 1913. A later refresh keeps stored months the live pull omitted. Unpublished months stay null. Annual averages (M13) are not mixed in. The electricity line is also copied into `data/series/electricity-cpi.json` for the longer-history switch on the household electricity chart.

The normal full refresh is `npm run fetch:all`. It runs headline CPI, CPI items, the household basket, MEPS-IC, the Chart of the Century, housing, and the longer-history series (`fetch:history`). Run that after a BLS or FRED release so the attached history files stay in the same pass as the rest of the site.

`npm run fetch:history` reloads only those longer official counterparts attached to household charts: BLS unadjusted rent, new vehicles, eggs, beef and veal, and gasoline; the FHFA all-transactions house price index (USSTHPI); and BEA’s annual child-care price index (DCHCRG). Electricity reuses the Chart of the Century series (`fetch:fan` also copies it). These files are not extra Price Board rows. A later refresh keeps stored published periods the live pull omitted, including a month a later file fills with null. Annual DCHCRG stays annual. Series are never spliced.

## Fetch CPI

```bash
npm run fetch:cpi
```

No key is required. The committed CPI files were fetched that way. Optional keys are read from the environment at runtime and are never written into the repo:

```bash
# see .env.example
FRED_API_KEY=... BLS_API_KEY=... npm run fetch:cpi
```

`FRED_API_KEY` switches the download from the public CSV to the FRED API. `BLS_API_KEY` is sent as the BLS registration key for the CPI cross-check, for `npm run fetch:fan` 20-year windows, and for full-history household BLS item refreshes. Without the key, those item indexes still load full history from the category flat files. Neither value is logged.

## Local development

Requires Node.js 22 or newer.

```bash
npm install
npm test
npm run dev
```

`npm run dev` validates the series, writes static HTML and SVG into `dist/`, and starts Wrangler on the local URL it prints (usually `http://127.0.0.1:8787`). `npm run check` runs validate, test, typecheck, and build.

`npm run dev` uses the top-level Worker name `abundaince-test`. Production is `wrangler deploy --env production`.
