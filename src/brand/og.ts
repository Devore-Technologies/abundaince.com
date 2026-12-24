/** Build-time 1200×630 Open Graph card from published series files. */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { miniSparkline } from "../chart/index.ts";
import type { Series } from "../schema/index.ts";
import { changeFromRange, formatSignedPercent, kickerMonthSpan, shortMonthYear } from "../templates/board-range.ts";
import { changeSince, COMMON_BASE, formatMagnitude, HERO_AI_ID } from "../templates/stats.ts";
import {
  ABUNDANCE,
  CARD,
  HAIRLINE,
  INK,
  MUTED,
  PAPER,
  SCARCITY,
  WORDMARK_INK,
  markSvg,
} from "./mark.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_SAFE_BOTTOM = 88;
export const HOME_SOCIAL_TITLE = "abundAInce · AI vs. everyday prices";

const FONT_SANS_FILES = [
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
];
const FONT_MONO_FILES = [
  "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
];

const FONT_SANS = existsSync(FONT_SANS_FILES[0]) ? "Liberation Sans" : "DejaVu Sans";

export interface OgStat {
  stat: string;
  name: string;
  window: string;
  spark: string;
  tone: "cheaper" | "pricier";
}

export interface OgCard {
  headline: string;
  updated: string;
  ai: OgStat | null;
  cpi: OgStat | null;
}

export function ogCard(series: readonly Series[]): OgCard {
  const byId = new Map(series.map((item) => [item.id, item]));
  const aiSeries = byId.get(HERO_AI_ID);
  const cpi = byId.get("cpi-u-headline");
  const aiChange = aiSeries && aiSeries.status === "available" ? changeFromRange(aiSeries, undefined) : null;
  const cpiChange = cpi && cpi.status === "available" ? changeSince(cpi, COMMON_BASE) : null;
  const cheaperFloor = Math.floor(Math.abs((aiChange ?? { percent: 99 }).percent) + 1e-9);
  const dates = series.map((item) => item.last_updated).filter(Boolean).sort();
  const latest = dates.at(-1) ?? "";
  return {
    headline: `AI got ${cheaperFloor}% cheaper. Your bills haven't… yet?`,
    updated: latest ? shortMonthYear(latest) : "",
    ai: aiSeries && aiChange
      ? {
        stat: `▼ −${formatMagnitude(aiChange.percent)}`,
        name: "AI intelligence",
        window: `GPT-4 level · ${kickerMonthSpan(aiChange.startDate, aiChange.endDate)}`,
        spark: miniSparkline(aiSeries, aiChange.startDate, {
          width: 470,
          height: 52,
          color: ABUNDANCE,
          strokeWidth: 3,
          endRadius: 4,
        }),
        tone: "cheaper",
      }
      : null,
    cpi: cpi && cpiChange
      ? {
        stat: `▲ ${formatSignedPercent(cpiChange.percent)}`,
        name: "Headline CPI",
        window: `Since ${cpiChange.startDate.slice(0, 4)}`,
        spark: miniSparkline(cpi, cpiChange.startDate, {
          width: 470,
          height: 52,
          color: SCARCITY,
          strokeWidth: 3,
          endRadius: 4,
        }),
        tone: "pricier",
      }
      : null,
  };
}

export function renderOgSvg(series: readonly Series[]): string {
  const card = ogCard(series);
  const mark = markSvg({ xmlns: false }).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const meta = card.updated ? `Public U.S. data · Updated ${card.updated}` : "Public U.S. data";
  const headline = splitHeadline(card.headline);
  const cardY = 214;
  const cardH = OG_HEIGHT - OG_SAFE_BOTTOM - cardY;
  const gap = 20;
  const padX = 56;
  const cardW = (OG_WIDTH - padX * 2 - gap) / 2;
  const leftX = padX;
  const rightX = padX + cardW + gap;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="${PAPER}"/>
  <svg x="56" y="28" width="44" height="44" viewBox="0 0 32 32">${mark}</svg>
  <text x="112" y="60" font-family="${FONT_SANS}, system-ui, sans-serif" font-size="30" font-weight="700" letter-spacing="-0.03em">
    <tspan fill="${WORDMARK_INK}">abund</tspan><tspan fill="${ABUNDANCE}">AI</tspan><tspan fill="${WORDMARK_INK}">nce</tspan>
  </text>
  <text x="1144" y="58" text-anchor="end" font-family="${FONT_SANS}, system-ui, sans-serif" font-size="16" font-weight="500" fill="${MUTED}">${escapeXml(meta)}</text>
  <text x="56" y="126" font-family="${FONT_SANS}, system-ui, sans-serif" font-size="46" font-weight="700" letter-spacing="-0.03em" fill="${INK}">
    <tspan x="56" dy="0">${escapeXml(headline[0])}</tspan>
    <tspan x="56" dy="54">${escapeXml(headline[1])}</tspan>
  </text>
  ${statCard(card.ai, leftX, cardY, cardW, cardH)}
  ${statCard(card.cpi, rightX, cardY, cardW, cardH)}
</svg>
`;
}

export function ogImageVersion(series: readonly Series[]): string {
  return createHash("sha256").update(renderOgSvg(series)).digest("hex").slice(0, 8);
}

export function ogImageAlt(series: readonly Series[]): string {
  const card = ogCard(series);
  if (card.ai && card.cpi) {
    return `abundAInce scoreboard: AI intelligence ${card.ai.stat} versus headline CPI ${card.cpi.stat}`;
  }
  return "abundAInce scoreboard: AI intelligence versus everyday prices";
}

export function pngSize(png: Uint8Array): { width: number; height: number } {
  if (png.length < 24 || png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) {
    throw new Error("not a PNG");
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

export function renderOgPng(series: readonly Series[]): Buffer {
  const svg = renderOgSvg(series);
  const fontFiles = [...FONT_SANS_FILES, ...FONT_MONO_FILES].filter((file) => existsSync(file));
  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" },
    background: PAPER,
    font: {
      fontFiles,
      loadSystemFonts: true,
      defaultFontFamily: FONT_SANS,
      sansSerifFamily: FONT_SANS,
    },
  });
  const image = resvg.render();
  const png = Buffer.from(image.asPng());
  const size = pngSize(png);
  if (size.width !== OG_WIDTH || size.height !== OG_HEIGHT) {
    throw new Error(`og.png is ${size.width}x${size.height}, expected ${OG_WIDTH}x${OG_HEIGHT}`);
  }
  return png;
}

function statCard(stat: OgStat | null, x: number, y: number, width: number, height: number): string {
  const clip = `card-${Math.round(x)}`;
  const accent = stat?.tone === "pricier" ? SCARCITY : ABUNDANCE;
  const spark = stat ? placeSpark(stat.spark, x + 28, y + 168, width - 56, 52) : "";
  const body = stat
    ? `<text x="${x + 28}" y="${y + 92}" font-family="${FONT_SANS}, system-ui, sans-serif" font-size="58" font-weight="700" fill="${accent}">${escapeXml(stat.stat)}</text>
    <text x="${x + 28}" y="${y + 128}" font-family="${FONT_SANS}, system-ui, sans-serif" font-size="22" font-weight="700" fill="${INK}">${escapeXml(stat.name)}</text>
    ${spark}
    <text x="${x + 28}" y="${y + height - 28}" font-family="${FONT_SANS}, system-ui, sans-serif" font-size="16" font-weight="500" fill="${MUTED}">${escapeXml(stat.window)}</text>`
    : "";
  return `<defs><clipPath id="${clip}"><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12"/></clipPath></defs>
  <g clip-path="url(#${clip})">
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${CARD}"/>
    <rect x="${x}" y="${y}" width="${width}" height="4" fill="${accent}"/>
    ${body}
  </g>
  <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="12" fill="none" stroke="${HAIRLINE}" stroke-width="1"/>`;
}

function placeSpark(svg: string, x: number, y: number, width: number, height: number): string {
  return svg
    .replace("<svg ", `<svg x="${x}" y="${y}" `)
    .replace(/width="[^"]+" height="[^"]+"/, `width="${width}" height="${height}"`);
}

function splitHeadline(headline: string): [string, string] {
  const pivot = headline.indexOf(". ");
  if (pivot < 0) return [headline, ""];
  return [headline.slice(0, pivot + 1), headline.slice(pivot + 2)];
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
