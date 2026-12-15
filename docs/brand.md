# abundAInce brand

The site tracks what got cheaper and what got more expensive. The voice is hopeful and plain. It is a tracker, so a number always beats a slogan, and the page never says AI caused a household price to move.

## Palette

Teal means a price fell. Coral means a price rose. Gray is headline CPI when it is drawn as the comparison. Arrows and the words Down and Up carry the same meaning, so the chart is readable without color.

Light, on paper `#F3F0E8`:

| Role | Hex | Contrast on paper |
|---|---|---|
| Ink | `#1C2824` | 13.4:1 |
| Muted text | `#3E4C47` | 7.9:1 |
| Abundance | `#0B6B58` | 5.7:1 |
| Scarcity | `#A3411E` | 5.5:1 |
| CPI line | `#5C6770` | 4.9:1 |
| Second series | `#3D5A73` | 6.3:1 |
| Card | `#FFFCF6` |  |
| Grid and rules | `#DDD6C8` / `#D4CDBF` |  |

Dark mode follows `prefers-color-scheme`. Paper `#121715`, ink `#F3F0E8`, abundance `#7DEBC8`, scarcity `#F3B48A`, CPI line `#B7C0C6`. Each of those clears 9:1 on the dark paper.

Charts use these as CSS variables (`--abundance`, `--scarcity`, `--cpi-line`, `--ink`, `--slate`, `--grid`) so the same SVG follows the color scheme.

## Type

No webfonts and no font CDN. Headlines and the wordmark use the system serif stack: Iowan Old Style, Palatino, Georgia. Body, numbers, and chart labels use the system sans stack: ui-sans-serif, system-ui, Segoe UI. Big numbers are tabular.

## Logo

The mark is a 32-pixel geometric drawing: a warm sun, a price line stepping down, and a two-stroke sprout. Use it in one color each for the sun (scarcity), the line (ink), and the sprout (abundance). Do not add a gradient, a shadow, or a second metaphor.

The wordmark is abundAInce, with AI in the abundance color: abund**AI**nce. Do not spell it Abundance or Abundaince in the header.

The favicon is `src/brand/favicon.svg`. The share image is `src/brand/og.png`, 1200 by 630, with the mark, the wordmark, and the tagline on the paper background.

## Voice

One sentence of context, then the number. Say "down" and "up" next to the percent. Call an AI-attribution figure an estimate. Leave a missing month blank. Sources, units, and the last-updated date stay on the chart.
