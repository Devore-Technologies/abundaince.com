# abundAInce brand

The site tracks what got cheaper and what got more expensive. The voice is hopeful and plain. It is a tracker, so a number always beats a slogan, and the page never says AI caused a household price to move.

## Palette

Deep editorial cobalt means a price fell (`▼`, `−`). Burnt terracotta means a price rose (`▲`, `+`). Gray is headline CPI when it is drawn as the comparison. Arrows and signs carry the same meaning, so the chart is readable without color.

Light is the default (`data-theme="light"`), on warm cream `#f7f7f4`:

| Role | Hex | Contrast on paper |
|---|---|---|
| Ink | `#26251e` | 14.3:1 |
| Body | `#5a5852` | 6.6:1 |
| Muted text | `#57544c` | 7.0:1 |
| Abundance (▼ cheaper) | `#0369A1` | 5.5:1 |
| Scarcity (▲ pricier) | `#C2410C` | 4.8:1 |
| Link | `#b83800` | 5.4:1 |
| Brand orange | `#f54e00` | scarce accent, not a chart stroke |
| CPI line | `#5C6770` | 5.4:1 |
| Card | `#FFFFFF` |  |
| Grid and rules | `#e6e5e0` |  |

Dark mode is optional (`data-theme="dark"`), not automatic from `prefers-color-scheme`. A compact icon toggle in the header persists the choice in `localStorage` and can be overridden with `?theme=dark` or `?theme=light`. Dark paper `#1c1b16`, cards `#26251e`, ink `#f3f2ed`, muted `#b7b3a6`, abundance `#38BDF8`, scarcity `#FB923C`, rules `#3f3c34`. Cards stay flat: `1px` hairline borders, `12px` radius, and no drop shadows.

Charts use these as CSS variables (`--abundance`, `--scarcity`, `--cpi-line`, `--ink`, `--slate`, `--grid`) so the same SVG follows the theme.

## Type

No webfonts and no font CDN. Headlines, the wordmark, body, and chart labels use the system sans stack: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif`. Display sits at weight 400 with `-0.03em` tracking. The wordmark is weight 700 with the same `-0.03em` tracking. Dates, percentages, prices, source metadata, and kickers use `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`. Big numbers are tabular.

## Logo

The mark is a 32-pixel pair of diverging lines from one origin: a thin upward terracotta stroke (`#C2410C`, pricier / bills) and a bold downward cobalt stroke (`#0369A1`, cheaper / AI). Direction and stroke weight both carry the meaning, so the mark stays readable without color. Do not add a gradient, a shadow, or a second metaphor.

The wordmark is abundAInce, with AI in abundance cobalt (`#0369A1` light, `#38BDF8` dark) and the rest in deep charcoal (`#141413` light, light ink dark). Do not spell it Abundance or Abundaince in the header. Orange stays scarce and is not the cheaper/pricier encoding.

The favicon is `src/brand/favicon.svg`. The share image is generated at build time as `og.png`, 1200 by 630, from the live AI intelligence and headline CPI figures. It is served at `/og.png` and referenced as `/og.png?v=<8-char-hash>` in `og:image` and `twitter:image`.

## Voice

One sentence of context, then the number. Say "down" and "up" next to the percent. Call an AI-attribution figure an estimate. Leave a missing month blank. Sources, units, and the last-updated date stay on the chart.
