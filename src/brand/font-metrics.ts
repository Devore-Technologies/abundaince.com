/** Measure share-card text with the same pinned font files resvg will draw. */

import { existsSync, readFileSync } from "node:fs";

const LIBERATION = {
  sans: "Liberation Sans",
  mono: "Liberation Mono",
  sansRegular: "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  sansBold: "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  monoRegular: "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
  monoBold: "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
};
const DEJAVU = {
  sans: "DejaVu Sans",
  mono: "DejaVu Sans Mono",
  sansRegular: "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  sansBold: "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  monoRegular: "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
  monoBold: "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
};

export interface ShareFonts {
  sans: string;
  mono: string;
  files: string[];
  sansRegular: string;
  sansBold: string;
  monoRegular: string;
  monoBold: string;
}

interface FontFace {
  unitsPerEm: number;
  glyphId: (code: number) => number;
  advance: (glyph: number) => number;
  kern: (left: number, right: number) => number;
}

const faces = new Map<string, FontFace>();

function complete(set: typeof LIBERATION): boolean {
  return [set.sansRegular, set.sansBold, set.monoRegular, set.monoBold].every((file) => existsSync(file));
}

export function shareFonts(): ShareFonts {
  const set = complete(LIBERATION) ? LIBERATION : complete(DEJAVU) ? DEJAVU : null;
  if (!set) {
    throw new Error("share card fonts missing: need Liberation or DejaVu regular and bold");
  }
  return {
    sans: set.sans,
    mono: set.mono,
    files: [set.sansRegular, set.sansBold, set.monoRegular, set.monoBold],
    sansRegular: set.sansRegular,
    sansBold: set.sansBold,
    monoRegular: set.monoRegular,
    monoBold: set.monoBold,
  };
}

export function measureShareText(text: string, fontSize: number, mono = false, weight = 400): number {
  const fonts = shareFonts();
  const bold = weight >= 600;
  const file = mono ? (bold ? fonts.monoBold : fonts.monoRegular) : bold ? fonts.sansBold : fonts.sansRegular;
  const face = loadFace(file);
  let units = 0;
  let previous = 0;
  for (const char of text) {
    const glyph = face.glyphId(char.codePointAt(0) ?? 0);
    if (previous) units += face.kern(previous, glyph);
    units += face.advance(glyph);
    previous = glyph;
  }
  return (units * fontSize) / face.unitsPerEm;
}

function loadFace(file: string): FontFace {
  const cached = faces.get(file);
  if (cached) return cached;
  const face = parseFace(readFileSync(file));
  faces.set(file, face);
  return face;
}

function parseFace(buffer: Buffer): FontFace {
  const tables = readTables(buffer);
  const head = required(tables, "head");
  const hhea = required(tables, "hhea");
  const maxp = required(tables, "maxp");
  const hmtx = required(tables, "hmtx");
  const cmap = required(tables, "cmap");
  const unitsPerEm = buffer.readUInt16BE(head + 18);
  const numberOfHMetrics = buffer.readUInt16BE(hhea + 34);
  const numGlyphs = buffer.readUInt16BE(maxp + 4);
  const cmapOffset = pickCmap(buffer, cmap);
  const kern = tables.get("kern");
  return {
    unitsPerEm,
    glyphId: (code) => glyphFromCmap(buffer, cmapOffset, code),
    advance: (glyph) => {
      const index = Math.min(Math.max(glyph, 0), Math.max(numGlyphs - 1, 0));
      if (index < numberOfHMetrics) return buffer.readUInt16BE(hmtx + index * 4);
      return buffer.readUInt16BE(hmtx + (numberOfHMetrics - 1) * 4);
    },
    kern: (left, right) => (kern === undefined ? 0 : kernValue(buffer, kern, left, right)),
  };
}

function readTables(buffer: Buffer): Map<string, number> {
  const count = buffer.readUInt16BE(4);
  const tables = new Map<string, number>();
  for (let index = 0; index < count; index += 1) {
    const entry = 12 + index * 16;
    tables.set(buffer.toString("ascii", entry, entry + 4), buffer.readUInt32BE(entry + 8));
  }
  return tables;
}

function required(tables: Map<string, number>, tag: string): number {
  const offset = tables.get(tag);
  if (offset === undefined) throw new Error(`font missing ${tag} table`);
  return offset;
}

function pickCmap(buffer: Buffer, cmap: number): number {
  const count = buffer.readUInt16BE(cmap + 2);
  let chosen = 0;
  let score = -1;
  for (let index = 0; index < count; index += 1) {
    const record = cmap + 4 + index * 8;
    const platform = buffer.readUInt16BE(record);
    const encoding = buffer.readUInt16BE(record + 2);
    const offset = cmap + buffer.readUInt32BE(record + 4);
    const format = buffer.readUInt16BE(offset);
    const next = platform === 3 && encoding === 10 && format === 12
      ? 4
      : platform === 3 && encoding === 1 && format === 4
        ? 3
        : platform === 0 && (format === 4 || format === 12)
          ? 2
          : format === 4 || format === 12
            ? 1
            : 0;
    if (next > score) {
      score = next;
      chosen = offset;
    }
  }
  if (!chosen) throw new Error("font missing a usable cmap");
  return chosen;
}

function glyphFromCmap(buffer: Buffer, cmap: number, code: number): number {
  const format = buffer.readUInt16BE(cmap);
  if (format === 12) return glyphFromFormat12(buffer, cmap, code);
  if (format === 4) return glyphFromFormat4(buffer, cmap, code);
  return 0;
}

function glyphFromFormat12(buffer: Buffer, cmap: number, code: number): number {
  const groups = buffer.readUInt32BE(cmap + 12);
  for (let index = 0; index < groups; index += 1) {
    const group = cmap + 16 + index * 12;
    const start = buffer.readUInt32BE(group);
    const end = buffer.readUInt32BE(group + 4);
    if (code < start || code > end) continue;
    return buffer.readUInt32BE(group + 8) + (code - start);
  }
  return 0;
}

function glyphFromFormat4(buffer: Buffer, cmap: number, code: number): number {
  if (code > 0xffff) return 0;
  const segCount = buffer.readUInt16BE(cmap + 6) / 2;
  const endCodes = cmap + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const deltas = startCodes + segCount * 2;
  const rangeOffsets = deltas + segCount * 2;
  for (let index = 0; index < segCount; index += 1) {
    const end = buffer.readUInt16BE(endCodes + index * 2);
    if (code > end) continue;
    const start = buffer.readUInt16BE(startCodes + index * 2);
    if (code < start) return 0;
    const delta = buffer.readInt16BE(deltas + index * 2);
    const rangeOffset = buffer.readUInt16BE(rangeOffsets + index * 2);
    if (rangeOffset === 0) return (code + delta) & 0xffff;
    const glyphOffset = rangeOffsets + index * 2 + rangeOffset + (code - start) * 2;
    const glyph = buffer.readUInt16BE(glyphOffset);
    return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
  }
  return 0;
}

function kernValue(buffer: Buffer, kern: number, left: number, right: number): number {
  const tables = buffer.readUInt16BE(kern + 2);
  let offset = kern + 4;
  let value = 0;
  for (let index = 0; index < tables; index += 1) {
    const length = buffer.readUInt16BE(offset + 2);
    const coverage = buffer.readUInt16BE(offset + 4);
    const format = coverage >> 8;
    if (format === 0) {
      const pairs = buffer.readUInt16BE(offset + 6);
      let low = 0;
      let high = pairs - 1;
      const key = ((left & 0xffff) << 16) | (right & 0xffff);
      while (low <= high) {
        const mid = (low + high) >> 1;
        const pair = offset + 14 + mid * 6;
        const pairKey = buffer.readUInt32BE(pair);
        if (pairKey === key) {
          value += buffer.readInt16BE(pair + 4);
          break;
        }
        if (pairKey < key) low = mid + 1;
        else high = mid - 1;
      }
    }
    offset += length;
  }
  return value;
}
