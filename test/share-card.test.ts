import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import {
  SHARE_HEIGHT,
  SHARE_WIDTH,
  boxesCollide,
  renderSharePng,
  renderShareSvg,
  shareCards,
  shareFontFiles,
  textWidth,
  wrapText,
} from "../src/brand/share-card.ts";
import { pngSize } from "../src/brand/og.ts";
import type { Series } from "../src/schema/index.ts";
import { BOARD_IDS, boardRows, formatBoardMoney } from "../src/templates/board.ts";
import { alignedItemCpi, isRateSeries } from "../src/templates/board-range.ts";
import { headlineCpiAnnuals } from "../src/templates/cpi-annual.ts";
import { boardScript, renderSite } from "../src/templates/index.ts";
import { formatMagnitude, HERO_LLM_ID } from "../src/templates/stats.ts";
import { validateSeries } from "../src/validate/index.ts";

async function loadSeries(): Promise<Series[]> {
  const directory = path.join(process.cwd(), "data", "series");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();
  const series: Series[] = [];
  for (const file of files) {
    const parsed = JSON.parse(await readFile(path.join(directory, file), "utf8")) as Series;
    assert.deepEqual(validateSeries(parsed, file), [], file);
    series.push(parsed);
  }
  return series;
}

function decodePngRgba(png: Buffer): { width: number; height: number; pixels: Buffer } {
  assert.equal(png[0], 0x89);
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat: Buffer[] = [];
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      assert.equal(data[8], 8);
      colorType = data[9] ?? 0;
      assert.ok(colorType === 2 || colorType === 6, `color type ${colorType}`);
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const decoded = Buffer.alloc(height * stride);
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src];
    src += 1;
    const row = raw.subarray(src, src + stride);
    src += stride;
    const dest = decoded.subarray(y * stride, (y + 1) * stride);
    const prev = y === 0 ? null : decoded.subarray((y - 1) * stride, y * stride);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= bpp ? dest[x - bpp] : 0;
      const up = prev ? prev[x] : 0;
      const upLeft = prev && x >= bpp ? prev[x - bpp] : 0;
      const value = row[x] ?? 0;
      if (filter === 0) dest[x] = value;
      else if (filter === 1) dest[x] = (value + left) & 255;
      else if (filter === 2) dest[x] = (value + up) & 255;
      else if (filter === 3) dest[x] = (value + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) dest[x] = (value + paeth(left, up, upLeft)) & 255;
      else throw new Error(`unsupported PNG filter ${filter}`);
    }
  }
  if (colorType === 6) return { width, height, pixels: decoded };
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < decoded.length; i += 3, j += 4) {
    pixels[j] = decoded[i] ?? 0;
    pixels[j + 1] = decoded[i + 1] ?? 0;
    pixels[j + 2] = decoded[i + 2] ?? 0;
    pixels[j + 3] = 255;
  }
  return { width, height, pixels };
}

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) return left;
  if (pb <= pc) return up;
  return upLeft;
}

function inkCount(pixels: Buffer, width: number, x0: number, y0: number, x1: number, y1: number): number {
  let count = 0;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * width + x) * 4;
      const r = pixels[i] ?? 0;
      const g = pixels[i + 1] ?? 0;
      const b = pixels[i + 2] ?? 0;
      if (r < 230 || g < 230 || b < 220) count += 1;
    }
  }
  return count;
}

describe("price board share cards", () => {
  it("builds one 16:9 card per board chart from the same published numbers", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const cpi = byId.get("cpi-u-headline");
    assert.ok(cpi);
    const rows = boardRows(byId);
    const cards = shareCards(series);
    assert.equal(cards.length, rows.length);
    assert.deepEqual(cards.map((card) => card.id).sort(), [...BOARD_IDS].filter((id) => rows.some((row) => row.id === id)).sort());
    assert.equal(SHARE_WIDTH / SHARE_HEIGHT, 16 / 9);
    assert.ok(shareFontFiles().length > 0, "Liberation or DejaVu fonts must be installed for share cards");

    for (const row of rows) {
      const card = cards.find((item) => item.id === row.id);
      assert.ok(card, row.id);
      assert.equal(card.startValue, row.change.start, row.id);
      assert.equal(card.endValue, row.change.end, row.id);
      assert.equal(card.startDate, row.change.startDate, row.id);
      assert.equal(card.endDate, row.change.endDate, row.id);
      if (isRateSeries(row.series)) {
        assert.equal(card.percent, null, row.id);
        assert.equal(card.headline.includes("%"), false, row.id);
      } else {
        assert.equal(card.percent, row.change.percent, row.id);
        assert.match(card.changeLine, /[▲▼]/);
        assert.match(card.changeLine, /[+\u2212]/);
        assert.match(card.changeLine, /up|down/);
      }
      const aligned = alignedItemCpi(row.series, cpi, row.from, headlineCpiAnnuals());
      if (aligned) {
        assert.equal(card.cpiPercent, aligned.cpiPercent, row.id);
        assert.equal(card.cpiEndDate, aligned.endDate, row.id);
        if (row.change.endDate.slice(0, 7) !== aligned.endDate.slice(0, 7)) {
          assert.match(card.cpiWindowNote, /Overall prices \(CPI\) end/);
        } else {
          assert.equal(card.cpiWindowNote, "");
        }
      }
      if (row.index) {
        assert.match(card.headline, new RegExp(`${formatMagnitude(row.change.percent).replace(".", "\\.")}`));
        assert.equal(card.headline.includes("$"), false, row.id);
      } else if (!isRateSeries(row.series)) {
        assert.match(card.headline, new RegExp(formatBoardMoney(row.change.start).replace("$", "\\$")));
        assert.match(card.headline, new RegExp(formatBoardMoney(row.change.end).replace("$", "\\$")));
      }
      assert.match(card.sourceLine, new RegExp(row.series.source_org.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.match(card.updatedLine, /Updated /);
      const missingOctober = row.series.observations.find((observation) => observation.date.startsWith("2025-10") && observation.value === null);
      if (missingOctober) {
        const plotted = card.itemPoints.find((point) => point.date === missingOctober.date);
        assert.equal(plotted?.value, null, `${row.id} must keep the October 2025 gap`);
      }
    }

    const beef = cards.find((card) => card.id === "beef");
    assert.ok(beef);
    assert.equal(beef.headline, "Ground beef $3.89 to $6.76 a pound");
    assert.match(beef.changeLine, /▲ \+74\.0% up since January 2020/);
    assert.match(beef.cpiLine, /Overall prices \(CPI\)/);
    assert.match(beef.windowLine, /January 2020 to November 2026/);
    const oct = beef.itemPoints.find((point) => point.date.startsWith("2025-10"));
    assert.equal(oct?.value, null);

    const tokens = cards.find((card) => card.id === HERO_LLM_ID);
    assert.ok(tokens);
    assert.match(tokens.headline, /^AI tokens \$60 to /);
    assert.match(tokens.cpiWindowNote, /AI tokens ends /);
    assert.match(tokens.cpiWindowNote, /Overall prices \(CPI\) end /);
    const tokenYears = [...renderShareSvg(tokens).svg.matchAll(/>(20\d\d)</g)].map((match) => match[1]);
    assert.ok(tokenYears.includes("2022") || tokenYears.includes("2021"), tokenYears.join(","));
    assert.ok(tokenYears.includes("2026"), tokenYears.join(","));
    const tokenYearXs = [...renderShareSvg(tokens).svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" text-anchor="middle"[^>]*>(20\d\d)<\/text>/g)]
      .map((match) => Number(match[1]));
    for (let index = 1; index < tokenYearXs.length; index += 1) {
      assert.ok((tokenYearXs[index] ?? 0) - (tokenYearXs[index - 1] ?? 0) >= 52, `token years collide: ${tokenYearXs.join(",")}`);
    }

    const college = cards.find((card) => card.id === "college");
    assert.ok(college);
    assert.match(college.headline, /College prices up /);
    assert.equal(college.headline.includes("$"), false);
  });

  it("wraps every title and source line inside the card with no collisions", async () => {
    const series = await loadSeries();
    const cards = shareCards(series);
    const longestTitle = [...cards].sort((left, right) => right.title.length - left.title.length)[0];
    const longestSource = [...cards].sort((left, right) => right.sourceLine.length - left.sourceLine.length)[0];
    assert.ok(longestTitle && longestSource);
    assert.ok(longestTitle.title.length >= 20, longestTitle.title);
    assert.ok(longestSource.sourceLine.length >= 40, longestSource.sourceLine);

    for (const card of cards) {
      const { svg, boxes } = renderShareSvg(card);
      assert.match(svg, /width="1600"/);
      assert.match(svg, /height="900"/);
      assert.match(svg, /abundaince\.com/);
      assert.match(svg, /Overall prices \(CPI\)/);
      assert.match(svg, /20\d\d/);
      assert.equal(svg.includes("because of AI"), false);
      assert.equal(/caused/.test(svg), false);
      for (const line of wrapText(card.title, SHARE_WIDTH - 112, 22)) {
        assert.ok(textWidth(line, 22) <= SHARE_WIDTH - 112, `${card.id} title line ${line}`);
      }
      for (const line of wrapText(card.sourceLine, SHARE_WIDTH - 112, 18, true)) {
        assert.ok(textWidth(line, 18, true) <= SHARE_WIDTH - 112, `${card.id} source line ${line}`);
      }
      for (const box of boxes) {
        assert.ok(box.left >= 24, `${card.id} ${box.id} left ${box.left}`);
        assert.ok(box.right <= SHARE_WIDTH - 24, `${card.id} ${box.id} right ${box.right} ${box.text}`);
        assert.ok(box.top >= 16, `${card.id} ${box.id} top ${box.top}`);
        assert.ok(box.bottom <= SHARE_HEIGHT - 12, `${card.id} ${box.id} bottom ${box.bottom} ${box.text}`);
      }
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const left = boxes[i];
          const right = boxes[j];
          if (!left || !right) continue;
          assert.equal(boxesCollide(left, right), false, `${card.id} ${left.id} overlaps ${right.id}: "${left.text}" / "${right.text}"`);
        }
      }
    }

    const titleCard = cards.find((card) => card.id === longestTitle.id);
    const sourceCard = cards.find((card) => card.id === longestSource.id);
    assert.ok(titleCard && sourceCard);
    assert.match(renderShareSvg(titleCard).svg, new RegExp(titleCard.title.slice(0, 18).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(renderShareSvg(sourceCard).svg, /Source:/);
  });

  it("renders readable PNG text with installed fonts and keeps Oct 2025 as a break", async () => {
    const series = await loadSeries();
    const cards = shareCards(series);
    const beef = cards.find((card) => card.id === "beef");
    assert.ok(beef);
    const { svg } = renderShareSvg(beef);
    const beefPaths = [...svg.matchAll(/<path d="[^"]+" fill="none" stroke="#C2410C"/g)];
    assert.ok(beefPaths.length >= 2, `expected a gap break, got ${beefPaths.length} beef paths`);
    const png = renderSharePng(beef);
    assert.deepEqual(pngSize(png), { width: SHARE_WIDTH, height: SHARE_HEIGHT });
    const decoded = decodePngRgba(png);
    assert.equal(decoded.width, SHARE_WIDTH);
    const headlineInk = inkCount(decoded.pixels, decoded.width, 56, 80, 1200, 170);
    assert.ok(headlineInk > 400, `headline ink pixels ${headlineInk}`);
    const footerInk = inkCount(decoded.pixels, decoded.width, 56, 720, 1400, 890);
    assert.ok(footerInk > 80, `footer ink pixels ${footerInk}`);
  });

  it("adds a Share image control without fetching cards on first paint", async () => {
    const series = await loadSeries();
    const home = renderSite(series).find((page) => page.path === "index.html");
    assert.ok(home);
    assert.match(home.html, /class="board-share-image"/);
    assert.match(home.html, /Share image/);
    assert.match(home.html, /data-share-image="\/share\/beef\.png"/);
    assert.match(home.html, /↗ Share/);
    assert.equal(home.html.includes("<img src=\"/share/"), false);
    assert.equal(home.html.includes("rel=\"preload\""), false);
    assert.match(boardScript, /board-share-image/);
    assert.match(boardScript, /canShare/);
    assert.match(boardScript, /navigator\.share/);
    const build = await readFile(path.join(process.cwd(), "scripts/build.ts"), "utf8");
    assert.match(build, /renderSharePngs/);
  });
});
