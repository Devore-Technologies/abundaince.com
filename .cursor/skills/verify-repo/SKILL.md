---
name: verify-repo
description: Use when verifying UI, data, copy, or chart changes on abundaince.com before claiming a fix works.
---

# Verify abundaince.com

Node.js 22+. Do not invent scripts. Do not deploy production.

## Install and local server

```bash
npm ci                 # CI uses this; `npm install` is fine locally
npm run dev            # `npm run build` then `wrangler dev`
```

Wrangler prints the URL (usually `http://127.0.0.1:8787`). There is no preview script. Rebuild or restart after source changes.

Pages: `/`, `/ai-deflation/`, `/realflation/`, `/housing/`, `/cpi/`, `/methodology/`, `/series/<id>/`.

## Commands (match CI)

`.github/workflows/check.yml` on every PR/push:

```bash
npm ci
npm test
npm run validate
npm run build
npm run typecheck
```

Local one-shot: `npm run check` (validate → test → typecheck → build). Same four scripts, different order.

| Script | Actual command / job |
|---|---|
| `npm test` | `node --experimental-strip-types --test test/*.test.ts` |
| `npm run validate` | series contract on `data/series/*.json` |
| `npm run typecheck` | `wrangler types && tsc --noEmit` |
| `npm run build` | validate, then write `dist/` |

No lint script. `fetch:*` / `derive:llm` are not in check CI.

## Viewport screenshots

No screenshot script in the repo. This environment has `google-chrome` / `google-chrome-stable`. Capture the **changed page** at 390, 768, and 1440 before and after:

```bash
# leave `npm run dev` running; use the URL Wrangler printed
mkdir -p /tmp/verify-screens
for w in 390 768 1440; do
  timeout 20 google-chrome --headless --disable-gpu --no-sandbox --hide-scrollbars \
    --window-size="${w},900" \
    --screenshot="/tmp/verify-screens/${label}-${w}.png" \
    "http://127.0.0.1:8787/${path}"
  test -s "/tmp/verify-screens/${label}-${w}.png"
done
```

Chrome writes the PNG then may hang; `timeout 20` is enough once `bytes written to file` appears. Exit 124 is fine if the file is non-empty.

If Chrome is missing, use the computerUseV2 subagent at those widths. Then **open each PNG**. If the intended fix is not visible, verification failed.

Layout: 360px charts until 800px wide; 720px charts only at ≥800px. 390 and 768 must stay the phone layout; 1440 is the wide layout.

## Expanded interactive charts (mandatory on every UI PR)

A collapsed home ticker is **not** enough. Every UI PR must open at least one expanded Price Board chart and inspect it in the browser (or Chrome screenshots) before claiming the change works.

Capture **expanded** interactive chart states, not just the collapsed home list:

1. Expand `New-home price` (a 1963–present series).
2. Shot `?range=2020` (Since 2020) **and** `?range=max` (Max).
3. Do that at **390px and 1440px** (768px as well when layout or labels changed).
4. On Max, scrub the chart so the vertical crosshair is visible.

Then check each shot against this list. If any item fails, verification failed — do not ship.

| | Check |
|---|---|
| (a) | Legend text contrast on the card surface. Legend sits on the card, not on a dark plot. Ink/muted text on the light card (or the matching dark-theme card) clears ≥7:1. Card background, chart background, legend, axis ticks, and event labels all come from the **same** theme tokens. Light text on a light card, or a dark charcoal plot inside a white card, is a fail. Check both `prefers-color-scheme: light` and `dark` if the page supports dark mode. |
| (b) | Zero event-marker label collisions in `Max` on long 1963–2026 series. `COVID '20` and `ChatGPT '22` must not render as `COChatGPT '22` or any overlapping pair. Two-tier stagger with leader lines, or dropped/abbreviated labels, are allowed; overlapping glyphs are not. Repeat at 390px, 768px, and 1440px for `1Y`, `Since ChatGPT`, `Since 2020`, and `Max`. |
| (c) | Scrub crosshair clipped strictly inside the plot box (`y1 = plotTop`, `y2 = plotBottom`, `overflow: hidden` on the SVG/wrapper). It must not stick through the legend above the chart. |
| (d) | Subtitle CPI % matches the default (latest-point) readout CPI % to the decimal. Both use the series' own start-to-end months, not CPI's later last date. |
| (e) | Focus ring is `:focus-visible` only. A mouse click or touch scrub must not leave a mint outline around the chart; keyboard Tab still shows a clean ring. |

`npm test` covers CPI matching and event-label non-overlap. Screenshots still have to show the five checks; a passing test run is not a substitute for opening the PNGs.

## Repo rules

Enforced by `npm test` / `npm run validate` (and documented in `docs/design-standard.md`):

- Every number has unit, as-of date, and source. Chart `i` citation tips stay.
- Do not invent, interpolate, or fill a missing month. `gap_treatment` is `"none"`.
- Two series on one chart: different line styles and ≥3:1 contrast (test fails below 3).
- Nav order is fixed: Overview, Cheaper, Pricier, Housing, CPI, Measure.
- Copy: 8th-grade, no causal AI claims, percents to one decimal, `$60` / `$0.20`.
- Deploy test only (`npx wrangler deploy --env test`) when asked. Never production.

After UI/data/copy work: run `npm run check` and inspect the three viewport screenshots of the changed page.
