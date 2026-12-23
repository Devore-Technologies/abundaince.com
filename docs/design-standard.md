# Devore Technologies UI/UX standard

Use this for abundAInce. The wordmark, palette, and voice in `docs/brand.md` still apply. The visual language follows `DESIGN.md`, including the `abundAInce.com Adaptations` section. No webfonts and no font CDN. Display, body, and chart labels use the system sans stack (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif`). Dates, percentages, prices, source metadata, and kickers use the system mono stack (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`) with tabular numbers. Display sits at weight 400 with `-0.03em` tracking and `1.1` line-height.

## Phone first

Design the 360px chart and the 390px page first. A second layout at 720px appears only when the viewport is at least 800px wide, so a chart is never scaled below the size it was drawn. Body padding is 12px under 800px. Content caps at 1200px. Primary actions stay easy to tap, with tap targets at least 44px on mobile. At 390px the section nav is a single row of borderless text links with a hairline bottom rule. `html` and `body` use `overflow-x: clip` and `overscroll-behavior-x: none`. Do not hide overflow behind a scrollbar with no cue.

## Answer first

The first thing on the home page is a two-column scoreboard: what AI touches, and what hits a household wallet. Each figure is computed from published values. A percent change is for a price or an index, never for a rate. An interest rate is not shown as a percent change next to prices. Each half uses plain money copy, such as "$37.50 → $0.175 / 1M tok", plus a short label and a sparkline. The rest of the page explains those answers. It does not introduce a new claim the scoreboard left out.

## Section order

The nav order is fixed: Overview, Cheaper, Pricier, Housing, CPI, Measure. Do not insert a section between them or rename a target. Prices that fell do not sit under Getting pricier. How we measure stays a collapsed `details` element.

## Every number

A number on the page has its unit, the as-of date, and the source. A chart keeps all three in the caption, the citation tip, or both. Do not invent, interpolate, or average a missing month. If the source published a note, use that note. If it did not, say "no published value." The October 2025 CPI gap uses the BLS wording already stored on the observation.

## Never color alone

Cobalt with a down arrow (`▼`) means a lower price. Terracotta with an up arrow (`▲`) means a higher price. Gray is headline CPI when it is the comparison. The words name the series too. Two series on one chart use different line styles (solid, then dashed or dotted) and a color pair that clears 3:1 against each other in both themes. A test fails if that ratio drops below 3.

## Copy

Write about an 8th-grade reading level. Short sentences. Name the thing, then the number. Do not say a price moved because of AI, or that a group "hasn't gotten the memo." Round percents to one decimal and print the raw values beside them. A percent applies to a price or an index, never to a rate. Axis labels are whole numbers when the value is within 0.05 of an integer. Dollar prices get a `$`. A whole dollar is `$60`. A small dollar amount keeps two decimals, so `$0.20`, not `$0.2`. Say `$60 per 1M tokens in Nov 2021, now $0.20`. Do not write `(USD per 1M tokens)` or the word Percent next to a dollar amount.

## Type scale

| Use | Size / weight |
|---|---|
| Body | 1.05rem, weight 400 |
| Chart title | 16px, weight 600 |
| Chart labels, ticks, line names | 12px minimum, and not scaled with the SVG |
| Answer number | 2rem, weight 500, tabular mono |
| Page title | 2.15rem, 2.5rem from 720px, weight 400, `-0.03em`, line-height 1.1 |

## Color tokens

Contrast is the WCAG ratio, measured against the paper. Default is light. Dark is an explicit toggle, not `prefers-color-scheme`. Brand orange is scarce and is not a chart encoding color.

Light paper `#f7f7f4`:

| Token | Hex | Ratio |
|---|---|---|
| Ink | `#26251e` | 14.33 |
| Body | `#5a5852` | 6.63 |
| Muted | `#57544c` | 7.04 |
| Abundance | `#0369A1` | 5.53 |
| Scarcity | `#C2410C` | 4.82 |
| Link | `#b83800` | 5.43 |
| Line 1 | `#04261C` | 15.06 |
| Line 2 | `#1F7A62` | 4.87 |

Line 1 against line 2 is 3.09. Cursor muted `#807d72` is not used for text: it is 3.84:1 on this canvas.

Dark paper `#1c1b16`, cards `#26251e`:

| Token | Hex | Ratio on canvas |
|---|---|---|
| Ink | `#f3f2ed` | 15.38 |
| Body | `#c9c5b8` | 9.99 |
| Muted | `#b7b3a6` | 8.22 |
| Abundance | `#38BDF8` | 8.05 |
| Scarcity | `#FB923C` | 7.62 |
| Link | `#ffb080` | 8.4 |
| Line 1 | `#e8fff4` | 16.46 |
| Line 2 | `#2f9e7c` | 5.18 |

Line 1 against line 2 is 3.18. Body text uses ink or body. Chart lines and links clear 4.5:1. Cards are flat: `1px solid` hairline borders, `12px` card radius, `8px` control radius, and no `box-shadow`.

Charts that add the Fed reference use a separate trio, `--plot-1`, `--plot-2`, and `--ref`. Each pair clears 3:1. On light paper the reference stroke is `#B4AEA8` (1.93 against the paper). On dark paper the comparison stroke is `#42403E` (1.76 against the paper). Those two strokes stay named in the legend and use their own dash. They are not used for a sentence.

The long-run CPI line uses `--bench`: `#C8A898` on light paper and `#FFF6EE` on dark paper. It clears 3:1 against `--plot-1` and against `--plot-2` in both themes (light 9.45 and 3.10; dark 3.13 and 9.67). It does not clear 3:1 against `--ref` (light 1.01, dark 1.04). Four strokes cannot all clear 3:1 against each other, because that would need a black-to-white ratio above what sRGB can hold. The dash-dot stroke and the legend name separate the two reference paths. `--bench` is not used for a sentence.

## Charts

- Draw the SVG at 360 or 720 pixels and set CSS `width: auto; max-width: 100%`. Text is 12px in the SVG, so it stays 12px on screen.
- Titles live in HTML. Every chart has a visible legend under the line, even when it also has direct labels. Each entry is a swatch in that series' stroke and dash, plus a plain name, at 12px or larger. A name is never color alone.
- A percent change applies to a price or an index, never to a rate. The Fed 2% line is a reference path from the FOMC longer-run goal, compounded from the chart's base month. It is not a data series and not a forecast. On a percent chart it is `(1.02 ^ years) - 1`. On an indexed chart it is `100 * 1.02 ^ years`. On a CPI level chart it is the base month's headline CPI times `1.02 ^ years`. Its long dash is its own style. The citation names the FOMC Statement on Longer-Run Goals.
- The long-run line is the compound annual rate from the published December 1913 CPI-U to the latest published December, rounded to 0.1 percentage point. If that rounding is 3.0, the legend says `3% a year`. Otherwise it says the rounded rate, such as `3.2% a year`. The line compounds that rounded rate from the chart's base month. On a percent chart it is `((1 + rate) ^ years) - 1`. On an indexed chart it is `100 * (1 + rate) ^ years`. On a CPI level chart it is the base month's headline CPI times `(1 + rate) ^ years`. It is a reference path computed from BLS CPI-U (`CPIAUCNS`, which mirrors `CUUR0000SA0`). Do not call it a target. Its dash-dot stroke is its own style. The citation names the two December indexes, the unrounded rate, and the BLS source. The CSV note says the same.
- One shared note sits above a grid of small charts. Each card has a one-line source.
- Token-price small multiples in one grid share a y scale. If one series is more than three times the next, say so, and do not clip the line.
- Home household spark cards each use their own y-axis, fitted to that card's series and any reference lines on it. Print the range on the axis. If one series is more than three times the next, say so.
- A log axis labels its ends with the real first and last values.
- A CSV download on each chart is built from the points already on the page.

## Citation tip

One `i` button per series. It opens on hover, focus, or tap, and closes on Escape or a second tap. The button has `aria-describedby` pointing at the tip. The tip shows the source, series ID, units, as-of date, and a link to the method. The tip flips above the button when it would run off the screen. The same script serves every chart. Do not add a tooltip library.

## PR checklist

- Phone at 390px and desktop at 1280px both work.
- The changed number still has its unit, as-of date, and source.
- No new series value, and no filled-in gap.
- Two series on one chart still clear 3:1, and they do not share a line style.
- Copy stays plain, with no causal claim.
- `npm test`, `npm run validate`, and `npx tsc --noEmit` pass.
- Deploy `npx wrangler deploy --env test` only. Do not deploy production.
