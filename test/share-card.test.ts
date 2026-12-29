import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import {
  CPI_SHARE_ID,
  SHARE_HEIGHT,
  SHARE_WIDTH,
  boxesCollide,
  renderSharePng,
  renderShareSvg,
  shareCards,
  shareFontFiles,
  textWidth,
  wrapHeadline,
  wrapText,
} from "../src/brand/share-card.ts";
import { pngSize } from "../src/brand/og.ts";
import type { Series } from "../src/schema/index.ts";
import { BOARD_IDS, boardRows, formatBoardMoney } from "../src/templates/board.ts";
import { alignedItemCpi, isRateSeries } from "../src/templates/board-range.ts";
import { headlineCpiAnnuals } from "../src/templates/cpi-annual.ts";
import { boardScript, renderSite } from "../src/templates/index.ts";
import { changeSince, formatMagnitude, HERO_LLM_ID } from "../src/templates/stats.ts";
import { validateSeries } from "../src/validate/index.ts";
import {
  FIXTURE_BEEF_CHANGE,
  FIXTURE_BEEF_CPI,
  FIXTURE_BEEF_DOWN,
  FIXTURE_BEEF_DOWN_CHANGE,
  FIXTURE_BEEF_DOWN_HEADLINE,
  FIXTURE_BEEF_HEADLINE,
  FIXTURE_BEEF_UP,
  FIXTURE_BEEF_YEARS,
  FIXTURE_CPI_UP,
  FIXTURE_CPI_YEARS,
  FIXTURE_HEALTH_DOWN,
  FIXTURE_HEALTH_HEADLINE,
} from "./fixtures/share-card-series.ts";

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
  it("builds one 4:5 card per board chart from the same published numbers", async () => {
    const series = await loadSeries();
    const byId = new Map(series.map((item) => [item.id, item]));
    const cpi = byId.get("cpi-u-headline");
    assert.ok(cpi);
    const rows = boardRows(byId);
    const cards = shareCards(series);
    const boardCards = cards.filter((card) => card.id !== CPI_SHARE_ID);
    assert.equal(boardCards.length, rows.length);
    assert.deepEqual(boardCards.map((card) => card.id).sort(), [...BOARD_IDS].filter((id) => rows.some((row) => row.id === id)).sort());
    assert.ok(cards.some((card) => card.id === CPI_SHARE_ID));
    assert.equal(SHARE_WIDTH / SHARE_HEIGHT, 4 / 5);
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
        const cue = `${card.headline} ${card.changeLine}`;
        assert.match(cue, /[▲▼]/);
        assert.match(cue, /Up|Down|went up|went down/);
        assert.equal(/\+\d+\.\d% up/.test(cue), false, `${row.id} repeats the direction`);
        assert.equal(/−\d+\.\d% down/.test(cue), false, `${row.id} repeats the direction`);
      }
      const aligned = alignedItemCpi(row.series, cpi, row.from, headlineCpiAnnuals());
      if (aligned) {
        assert.equal(card.cpiPercent, aligned.cpiPercent, row.id);
        assert.equal(card.cpiEndDate, aligned.endDate, row.id);
        if (row.change.endDate.slice(0, 7) !== aligned.endDate.slice(0, 7)) {
          assert.match(card.cpiLine, /through /);
          assert.match(card.cpiWindowNote, /through /);
        } else {
          assert.equal(card.cpiWindowNote, "");
          assert.equal(/through /.test(card.cpiLine), false, row.id);
        }
      }
      if (row.index) {
        assert.match(card.headline, new RegExp(`${formatMagnitude(row.change.percent).replace(".", "\\.")}`));
        assert.equal(card.headline.includes("$"), false, row.id);
        assert.equal(card.changeLine, "", `${row.id} should not repeat the index headline`);
      } else if (!isRateSeries(row.series)) {
        assert.match(card.headline, new RegExp(formatBoardMoney(row.change.start).replace("$", "\\$")));
        assert.match(card.headline, new RegExp(formatBoardMoney(row.change.end).replace("$", "\\$")));
        assert.match(card.headline, /went from/);
      }
      assert.match(card.sourceLine, /Source:/);
      assert.match(card.updatedLine, /Updated /);
      assert.equal(card.sourceLine.includes("U.S. Bureau of Labor Statistics. Overall prices"), false, row.id);
      const missingOctober = row.series.observations.find((observation) => observation.date.startsWith("2025-10") && observation.value === null);
      if (missingOctober) {
        const plotted = card.itemPoints.find((point) => point.date === missingOctober.date);
        assert.equal(plotted?.value, null, `${row.id} must keep the October 2025 gap`);
      }
    }

    const beef = cards.find((card) => card.id === "beef");
    const beefRow = rows.find((row) => row.id === "beef");
    assert.ok(beef && beefRow);
    assert.equal(beef.headline, `Ground beef went from ${formatBoardMoney(beefRow.change.start)} to ${formatBoardMoney(beefRow.change.end)} a pound`);
    assert.equal(beef.changeLine, `${beefRow.change.percent < 0 ? "▼ Down" : "▲ Up"} ${formatMagnitude(beefRow.change.percent)} since January 2020`);
    assert.equal(beef.cpiPercent, alignedItemCpi(beefRow.series, cpi, beefRow.from, headlineCpiAnnuals())?.cpiPercent ?? null);
    assert.match(beef.cpiLine, /Overall prices \(CPI\)/);
    assert.match(beef.footerLines.join(" "), /U\.S\. average price per pound/);
    assert.match(beef.footerLines.join(" "), /Source: BLS/);
    assert.equal(beef.footerLines.join(" ").includes("A pound"), false);
    const oct = beef.itemPoints.find((point) => point.date.startsWith("2025-10"));
    assert.equal(oct?.value, null);

    const tokens = cards.find((card) => card.id === HERO_LLM_ID);
    const tokenRow = rows.find((row) => row.id === HERO_LLM_ID);
    assert.ok(tokens && tokenRow);
    assert.equal(tokens.headline.startsWith(`AI tokens went from ${formatBoardMoney(tokenRow.change.start)} to `), true);
    assert.match(tokens.subtitle, /general knowledge test/);
    assert.match(tokens.subtitle, /GPT-3 level/);
    assert.equal(/caused|because of AI/i.test(`${tokens.headline} ${tokens.subtitle}`), false);
    assert.equal(/epoch ai/i.test(`${tokens.sourceLine} ${tokens.creditLine} ${tokens.footerLines.join(" ")}`), false);
    if (tokens.endDate.slice(0, 7) !== tokens.cpiEndDate.slice(0, 7)) assert.match(tokens.cpiLine, /through /);
    assert.match(tokens.sourceLine, /vendor pricing pages/);
    assert.match(tokens.sourceLine, /CPI from BLS/);
    assert.match(tokens.footerLines.join(" "), /blended price per 1M tokens/);
    assert.equal(tokens.footerLines.some((line) => /^\d{4}$/.test(line)), false);
    for (const line of tokens.footerLines) {
      assert.ok(textWidth(line, 28, true) <= SHARE_WIDTH - 96, line);
    }
    const tokenYears = [...renderShareSvg(tokens).svg.matchAll(/>(20\d\d)</g)].map((match) => match[1]);
    assert.ok(tokenYears.includes(tokens.startDate.slice(0, 4)) || tokenYears.includes(String(Number(tokens.startDate.slice(0, 4)) + 1)), tokenYears.join(","));
    assert.ok(tokenYears.includes(tokens.endDate.slice(0, 4)), tokenYears.join(","));
    const tokenYearXs = [...renderShareSvg(tokens).svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" text-anchor="middle"[^>]*>(20\d\d)<\/text>/g)]
      .map((match) => Number(match[1]));
    for (let index = 1; index < tokenYearXs.length; index += 1) {
      assert.ok((tokenYearXs[index] ?? 0) - (tokenYearXs[index - 1] ?? 0) >= 96, `token years collide: ${tokenYearXs.join(",")}`);
    }

    const college = cards.find((card) => card.id === "college");
    const collegeRow = rows.find((row) => row.id === "college");
    assert.ok(college && collegeRow);
    assert.match(college.headline, new RegExp(`College tuition and fees went ${collegeRow.change.percent < 0 ? "down" : "up"} `));
    assert.equal(college.headline.includes("$"), false);
    assert.equal(college.changeLine, "");
    for (const card of cards) {
      const lines = wrapHeadline(card.headline, SHARE_WIDTH - 96, 46, 700);
      assert.equal(lines.some((line) => /\bsince$/.test(line)), false, `${card.id} headline leaves since alone: ${lines.join(" | ")}`);
    }

    const cars = cards.find((card) => card.id === "car-insurance");
    const carsRow = rows.find((row) => row.id === "car-insurance");
    assert.ok(cars && carsRow);
    assert.match(cars.headline, new RegExp(`Car insurance went ${carsRow.change.percent < 0 ? "down" : "up"} `));
    assert.equal(cars.headline.includes("Car prices"), false);
    assert.match(renderShareSvg(cars).svg, /Car insurance/);

    const health = cards.find((card) => card.id === "health-insurance");
    const homeIns = cards.find((card) => card.id === "home-insurance");
    const mortgage = cards.find((card) => card.id === "mortgage-payment-median-home");
    assert.ok(health && homeIns && mortgage);
    assert.match(health.headline, /The BLS health insurance index went /);
    assert.match(health.subtitle, /insurers keep after paying claims/);
    assert.match(health.subtitle, /not premiums/);
    assert.equal(health.headline.includes("Health insurance went"), false);
    assert.match(homeIns.headline, /Renters and household insurance went /);
    assert.match(homeIns.subtitle, /belongings/);
    assert.match(homeIns.subtitle, /not a full homeowner policy/);
    assert.match(mortgage.subtitle, /median new home/);
    assert.match(mortgage.subtitle, /30-year fixed/);
    assert.match(mortgage.subtitle, /20% down/);
    assert.match(mortgage.subtitle, /principal and interest only/);

    const family = cards.find((card) => card.id === "health-insurance-premiums-family");
    const share = cards.find((card) => card.id === "health-insurance-employee-share-family");
    assert.ok(family && share);
    assert.match(family.headline, /Family health insurance went from /);
    assert.match(family.subtitle, /job-based/);
    assert.match(family.subtitle, /private-sector/);
    assert.match(share.headline, /Your share of family health insurance went from /);
    assert.match(share.subtitle, /job-based/);
    assert.match(share.subtitle, /private-sector/);

    const groceries = cards.find((card) => card.id === "groceries");
    const rents = cards.find((card) => card.id === "rents");
    const eggs = cards.find((card) => card.id === "eggs");
    assert.ok(groceries && rents && eggs);
    assert.match(groceries.subtitle, /Food at home/);
    assert.match(groceries.subtitle, /not restaurant meals/);
    assert.equal(rents.subtitle, "");
    assert.equal(eggs.subtitle, "");
    assert.match(eggs.footerLines.join(" "), /Grade A large/);
    assert.equal(college.subtitle, "");
    const homes = cards.find((card) => card.id === "fhfa-purchase-only");
    assert.ok(homes);
    assert.match(homes.subtitle, /repeat sales of the same homes/);

    const cpiChange = changeSince(cpi, "2020-01-01");
    const cpiCard = cards.find((card) => card.id === CPI_SHARE_ID);
    assert.ok(cpiChange && cpiCard);
    assert.equal(cpiCard.percent, cpiChange.percent);
    assert.match(cpiCard.headline, new RegExp(`Overall prices went ${cpiChange.percent < 0 ? "down" : "up"} `));
    assert.equal(cpiCard.compareCpi, false);
  });

  it("wraps every title and source line inside the card with no collisions", async () => {
    const series = await loadSeries();
    const cards = shareCards(series);
    const longestTitle = [...cards].sort((left, right) => right.title.length - left.title.length)[0];
    const longestSource = [...cards].sort((left, right) => right.sourceLine.length - left.sourceLine.length)[0];
    assert.ok(longestTitle && longestSource);
    assert.ok(longestTitle.title.length >= 20, longestTitle.title);
    assert.ok(longestSource.sourceLine.length >= 12, longestSource.sourceLine);

    for (const card of cards) {
      const { svg, boxes } = renderShareSvg(card);
      assert.match(svg, /width="1200"/);
      assert.match(svg, /height="1500"/);
      assert.match(svg, /abundaince\.com/);
      if (card.compareCpi) assert.match(svg, /Overall prices \(CPI\)/);
      assert.match(svg, /20\d\d/);
      assert.equal(svg.includes("because of AI"), false);
      assert.equal(/caused/.test(svg), false);
      for (const line of wrapHeadline(card.headline, SHARE_WIDTH - 96, 46, 700)) {
        assert.ok(textWidth(line, 46, false, 700) <= SHARE_WIDTH - 96, `${card.id} headline line ${line}`);
        assert.equal(/^\d{4}$/.test(line), false, `${card.id} headline leaves a year alone: ${line}`);
      }
      for (const line of wrapText(card.sourceLine, SHARE_WIDTH - 96, 28, true)) {
        assert.ok(textWidth(line, 28, true) <= SHARE_WIDTH - 96, `${card.id} source line ${line}`);
      }
      const yearBoxes = boxes.filter((box) => box.id.startsWith("year-"));
      for (let index = 1; index < yearBoxes.length; index += 1) {
        const prev = yearBoxes[index - 1];
        const current = yearBoxes[index];
        if (!prev || !current) continue;
        assert.ok(current.left - prev.right >= 12, `${card.id} year labels collide: ${prev.text} / ${current.text}`);
      }
      const endLabels = boxes.filter((box) => box.id.startsWith("end-")).map((box) => box.text);
      if (card.id === "health-insurance") {
        assert.ok(endLabels.some((text) => text.includes("BLS index") && text.includes(formatMagnitude(card.percent ?? 0))), endLabels.join(" | "));
        assert.equal(endLabels.some((text) => text.includes("Health insurance")), false, endLabels.join(" | "));
      }
      if (card.id === CPI_SHARE_ID) {
        assert.ok(endLabels.some((text) => text.includes("Overall prices") && text.includes(formatMagnitude(card.percent ?? 0))), endLabels.join(" | "));
      }
      for (const box of boxes) {
        assert.ok(box.left >= 16, `${card.id} ${box.id} left ${box.left}`);
        assert.ok(box.right <= SHARE_WIDTH - 16, `${card.id} ${box.id} right ${box.right} ${box.text}`);
        assert.ok(box.top >= 12, `${card.id} ${box.id} top ${box.top}`);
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
    assert.match(renderShareSvg(sourceCard).svg, /Source:/);
  });

  it("keeps rendered card pixels inside a clear margin on every share image", async () => {
    const series = await loadSeries();
    const cards = shareCards(series);
    const margin = 32;
    for (const card of cards) {
      const decoded = decodePngRgba(renderSharePng(card));
      let minX = decoded.width;
      let minY = decoded.height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < decoded.height; y += 1) {
        for (let x = 0; x < decoded.width; x += 1) {
          const i = (y * decoded.width + x) * 4;
          const r = decoded.pixels[i] ?? 0;
          const g = decoded.pixels[i + 1] ?? 0;
          const b = decoded.pixels[i + 2] ?? 0;
          if (r < 230 || g < 230 || b < 220) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
      assert.ok(maxX >= 0, `${card.id} rendered no ink`);
      assert.ok(minX >= margin, `${card.id} left margin ${minX}`);
      assert.ok(minY >= margin, `${card.id} top margin ${minY}`);
      assert.ok(decoded.width - 1 - maxX >= margin, `${card.id} right margin ${decoded.width - 1 - maxX}`);
      assert.ok(decoded.height - 1 - maxY >= margin, `${card.id} bottom margin ${decoded.height - 1 - maxY}`);
    }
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
    const headlineInk = inkCount(decoded.pixels, decoded.width, 48, 90, 1100, 200);
    assert.ok(headlineInk > 400, `headline ink pixels ${headlineInk}`);
    const footerInk = inkCount(decoded.pixels, decoded.width, 48, 1280, 1100, 1480);
    assert.ok(footerInk > 80, `footer ink pixels ${footerInk}`);
  });

  it("pins exact share-card copy on fixtures, including a later price drop", () => {
    const up = shareCards([FIXTURE_BEEF_UP, FIXTURE_CPI_UP]);
    const beef = up.find((card) => card.id === "beef");
    assert.ok(beef);
    assert.equal(beef.headline, FIXTURE_BEEF_HEADLINE);
    assert.equal(beef.changeLine, FIXTURE_BEEF_CHANGE);
    assert.equal(beef.cpiLine, FIXTURE_BEEF_CPI);
    assert.match(beef.footerLines.join(" "), /Jan 2020 – Nov 2020/);
    assert.equal(formatMagnitude(beef.percent ?? Number.NaN), "50.0%");
    assert.equal(formatMagnitude(beef.cpiPercent ?? Number.NaN), "10.0%");

    const down = shareCards([FIXTURE_BEEF_DOWN, FIXTURE_CPI_UP]);
    const cheaper = down.find((card) => card.id === "beef");
    assert.ok(cheaper);
    assert.equal(cheaper.headline, FIXTURE_BEEF_DOWN_HEADLINE);
    assert.equal(cheaper.changeLine, FIXTURE_BEEF_DOWN_CHANGE);
    assert.equal(cheaper.cheaper, true);
    assert.match(cheaper.cpiLine, /▲ up 10\.0%/);

    const healthCards = shareCards([FIXTURE_HEALTH_DOWN, FIXTURE_CPI_UP]);
    const health = healthCards.find((card) => card.id === "health-insurance");
    assert.ok(health);
    assert.equal(health.headline, FIXTURE_HEALTH_HEADLINE);
    assert.equal(health.changeLine, "");
    assert.match(health.subtitle, /not premiums/);
    const healthLabels = renderShareSvg(health).boxes.filter((box) => box.id.startsWith("end-")).map((box) => box.text);
    assert.ok(healthLabels.some((text) => text.includes("BLS index") && text.includes("20.0")), healthLabels.join(" | "));
  });

  it("keeps fixture year labels from colliding across a multi-year window", () => {
    const cards = shareCards([FIXTURE_BEEF_YEARS, FIXTURE_CPI_YEARS]);
    const beef = cards.find((card) => card.id === "beef");
    assert.ok(beef);
    const { boxes } = renderShareSvg(beef);
    const years = boxes.filter((box) => box.id.startsWith("year-"));
    assert.ok(years.length >= 2, "expected year labels");
    assert.equal(years[0]?.text, "2020");
    assert.equal(years.at(-1)?.text, "2026");
    for (let index = 1; index < years.length; index += 1) {
      const prev = years[index - 1];
      const current = years[index];
      if (!prev || !current) continue;
      assert.ok(current.left - prev.right >= 12, `fixture years collide: ${prev.text} / ${current.text}`);
    }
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
    assert.match(boardScript, /shareImageFiles/);
    assert.match(boardScript, /AbortError/);
    assert.match(boardScript, /Share image · Since Jan 2020/);
    assert.match(boardScript, /prefetchShareImage\(selectedId\)/);
    assert.match(boardScript, /Preparing image/);
    const shareFn = boardScript.slice(boardScript.indexOf("function shareImage"), boardScript.indexOf("async function shareChart"));
    assert.equal(shareFn.includes("await "), false, "shareImage must call navigator.share without awaiting a fetch");
    assert.match(shareFn, /if \(!file && navigator\.share\)/);
    const preparing = shareFn.slice(shareFn.indexOf("if (!file && navigator.share)"));
    assert.match(preparing, /Preparing image/);
    assert.match(preparing, /return;/);
    assert.equal(preparing.slice(0, preparing.indexOf("return;")).includes("downloadShareImage"), false, "a missing file on a share-capable phone must not download");
    const build = await readFile(path.join(process.cwd(), "scripts/build.ts"), "utf8");
    assert.match(build, /renderSharePngs/);
  });
});
