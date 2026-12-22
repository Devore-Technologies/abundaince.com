# abundAInce brand

The site tracks what got cheaper and what got more expensive. The voice is hopeful and plain. It is a tracker, so a number always beats a slogan, and the page never says AI caused a household price to move.

## Palette

Deep editorial cobalt means a price fell (`▼`, `−`). Burnt terracotta means a price rose (`▲`, `+`). Gray is headline CPI when it is drawn as the comparison. Arrows and signs carry the same meaning, so the chart is readable without color.

Light is the default (`data-theme="light"`), on paper `#FAF8F4`:

| Role | Hex | Contrast on paper |
|---|---|---|
| Ink | `#141413` | 16.6:1 |
| Muted text | `#57534E` | 7.1:1 |
| Abundance (▼ cheaper) | `#0369A1` | 5.7:1 |
| Scarcity (▲ pricier) | `#C2410C` | 5.3:1 |
| CPI line | `#5C6770` | 5.0:1 |
| Card | `#FFFFFF` |  |
| Grid and rules | `#E5E0D8` |  |

Dark mode is optional (`data-theme="dark"`), not automatic from `prefers-color-scheme`. A `Light | Dark` toggle in the header persists the choice in `localStorage` and can be overridden with `?theme=dark` or `?theme=light`. Dark paper `#141413`, cards `#1C1B19`, ink `#F5F2EB`, muted `#A8A29E`, abundance `#38BDF8`, scarcity `#FB923C`, rules `#2E2C28`. Cards stay flat: `1px` hairline borders and no drop shadows.

Charts use these as CSS variables (`--abundance`, `--scarcity`, `--cpi-line`, `--ink`, `--slate`, `--grid`) so the same SVG follows the theme.

## Type

No webfonts and no font CDN. Headlines and the wordmark use the system serif stack: Iowan Old Style, Palatino, Georgia. Body, numbers, and chart labels use the system sans stack: ui-sans-serif, system-ui, Segoe UI. Big numbers are tabular.

## Logo

The mark is a 32-pixel geometric drawing: a warm sun, a price line stepping down, and a two-stroke sprout. Use it in one color each for the sun (scarcity), the line (ink), and the sprout (abundance). Do not add a gradient, a shadow, or a second metaphor.

The wordmark is abundAInce, with AI in the abundance color: abund**AI**nce. Do not spell it Abundance or Abundaince in the header.

The favicon is `src/brand/favicon.svg`. The share image is `src/brand/og.png`, 1200 by 630, with the mark, the wordmark, and the tagline on the paper background.

## Voice

One sentence of context, then the number. Say "down" and "up" next to the percent. Call an AI-attribution figure an estimate. Leave a missing month blank. Sources, units, and the last-updated date stay on the chart.
