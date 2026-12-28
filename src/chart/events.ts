/** Place factual date markers so labels never overlap or clip the SVG edge. */

export interface ChartEvent {
  date: string;
  label: string;
}

export interface EventFrame {
  width: number;
  left: number;
  right: number;
  top: number;
}

export interface PlacedEvent {
  x: number;
  y: number;
  label: string;
  anchor: "start" | "middle" | "end";
  tier: 0 | 1 | 2;
  hidden: boolean;
}

export const EVENT_FONT = 11;
export const EVENT_EM = 0.62;
export const EVENT_MIN_GAP = 8;
export const EVENT_TIER_GAP = 16;
export const EVENT_TOP = 54;
const EVENT_TIERS = [0, 1, 2] as const;
const EVENT_MARKER_PAD = 3;

function labelWidth(label: string): number {
  return Math.max(label.length * EVENT_FONT * EVENT_EM, 24);
}

export function eventBox(placed: PlacedEvent): { left: number; right: number; top: number; bottom: number; label: string } {
  const width = labelWidth(placed.label);
  const left = placed.anchor === "start" ? placed.x : placed.anchor === "end" ? placed.x - width : placed.x - width / 2;
  return {
    left,
    right: left + width,
    top: placed.y - EVENT_FONT,
    bottom: placed.y + 2,
    label: placed.label,
  };
}

export function eventBoxesOverlap(left: PlacedEvent, right: PlacedEvent): boolean {
  if (left.hidden || right.hidden || !left.label || !right.label) return false;
  const a = eventBox(left);
  const b = eventBox(right);
  return a.left < b.right + 0.5 && b.left < a.right + 0.5 && a.top < b.bottom + 0.5 && b.top < a.bottom + 0.5;
}

export function eventFitsFrame(placed: PlacedEvent, width: number): boolean {
  if (placed.hidden || !placed.label) return true;
  const box = eventBox(placed);
  return box.left >= 1 && box.right <= width - 1 && box.top >= 1;
}

function abbreviateEvent(label: string): string {
  if (label.startsWith("ChatGPT")) return "GPT '22";
  if (label.startsWith("COVID")) return "COVID";
  const cut = label.replace(/\s+'?\d{2}$/, "").trim();
  return cut && cut !== label ? cut : label;
}

function unique<T>(items: readonly T[]): T[] {
  return items.filter((item, index, list) => list.indexOf(item) === index);
}

function boxFor(x: number, label: string, anchor: PlacedEvent["anchor"]): { left: number; right: number } {
  const width = labelWidth(label);
  if (anchor === "start") return { left: x, right: x + width };
  if (anchor === "end") return { left: x - width, right: x };
  return { left: x - width / 2, right: x + width / 2 };
}

function placementConflict(left: PlacedEvent, right: PlacedEvent): boolean {
  if (left.hidden || right.hidden || !left.label || !right.label) return false;
  const a = eventBox(left);
  const b = eventBox(right);
  const gap = left.tier === right.tier ? EVENT_MIN_GAP : 0.5;
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + 0.5 && b.top < a.bottom + 0.5;
}

function defaultAnchor(x: number, frame: EventFrame, plotRight: number): PlacedEvent["anchor"] {
  if (x < frame.left + 36) return "start";
  if (x > plotRight - 36) return "end";
  return "middle";
}

function yOfTier(frame: EventFrame, tier: PlacedEvent["tier"]): number {
  return frame.top - 6 - EVENT_TIER_GAP * tier;
}

function markerHitsBox(markerX: number, box: { left: number; right: number }, selfX: number): boolean {
  if (Math.abs(markerX - selfX) < 0.51) return false;
  return markerX > box.left - EVENT_MARKER_PAD && markerX < box.right + EVENT_MARKER_PAD;
}

function otherMarkerHits(
  box: { left: number; right: number },
  selfX: number,
  visible: readonly { x: number }[],
): boolean {
  return visible.some((event) => markerHitsBox(event.x, box, selfX));
}

function greedyPlace(
  visible: readonly (ChartEvent & { x: number })[],
  frame: EventFrame,
  plotRight: number,
): PlacedEvent[] {
  const occupied: { left: number; right: number; tier: number }[] = [];
  const placed: PlacedEvent[] = [];
  for (const event of visible) {
    const preferred = defaultAnchor(event.x, frame, plotRight);
    const labels = unique([event.label, abbreviateEvent(event.label)]);
    const anchors = unique([preferred, "start", "middle", "end"] as const);
    let chosen: PlacedEvent | undefined;
    for (const label of labels) {
      for (const anchor of anchors) {
        for (const tier of EVENT_TIERS) {
          const box = boxFor(event.x, label, anchor);
          if (box.left < 1 || box.right > frame.width - 1) continue;
          if (occupied.some((other) => other.tier === tier && box.left < other.right + EVENT_MIN_GAP && other.left < box.right + EVENT_MIN_GAP)) continue;
          if (otherMarkerHits(box, event.x, visible)) continue;
          const candidate: PlacedEvent = { x: event.x, y: yOfTier(frame, tier), label, anchor, tier, hidden: false };
          if (eventBox(candidate).top < 1) continue;
          chosen = candidate;
          occupied.push({ ...box, tier });
          break;
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    placed.push(chosen ?? { x: event.x, y: yOfTier(frame, 0), label: "", anchor: preferred, tier: 0, hidden: true });
  }
  return placed;
}

function searchPlace(
  visible: readonly (ChartEvent & { x: number })[],
  frame: EventFrame,
  plotRight: number,
): PlacedEvent[] | null {
  const placed: PlacedEvent[] = [];
  const fit = (candidate: PlacedEvent): boolean => {
    if (!eventFitsFrame(candidate, frame.width)) return false;
    if (placed.some((other) => placementConflict(other, candidate))) return false;
    return !otherMarkerHits(eventBox(candidate), candidate.x, visible);
  };
  const walk = (index: number): boolean => {
    if (index >= visible.length) return true;
    const event = visible[index]!;
    const preferred = defaultAnchor(event.x, frame, plotRight);
    const labels = unique([event.label, abbreviateEvent(event.label)]);
    const anchors = unique([preferred, "start", "middle", "end"] as const);
    for (const label of labels) {
      for (const anchor of anchors) {
        for (const tier of EVENT_TIERS) {
          const candidate: PlacedEvent = { x: event.x, y: yOfTier(frame, tier), label, anchor, tier, hidden: false };
          if (!fit(candidate)) continue;
          placed.push(candidate);
          if (walk(index + 1)) return true;
          placed.pop();
        }
      }
    }
    return false;
  };
  return walk(0) ? [...placed] : null;
}

export function placeEventLabels(
  events: readonly ChartEvent[],
  xOf: (date: string) => number,
  frame: EventFrame,
  minDate: string,
  maxDate: string,
): PlacedEvent[] {
  const plotRight = frame.width - frame.right;
  const visible = events
    .filter((event) => event.date >= minDate && event.date <= maxDate)
    .map((event) => ({ ...event, x: xOf(event.date) }))
    .filter((event) => event.x >= frame.left - 1 && event.x <= plotRight + 1)
    .sort((left, right) => left.x - right.x || left.date.localeCompare(right.date));

  return searchPlace(visible, frame, plotRight) ?? greedyPlace(visible, frame, plotRight);
}

export function eventMarksOverlap(placed: readonly PlacedEvent[]): boolean {
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      if (eventBoxesOverlap(placed[i]!, placed[j]!)) return true;
    }
  }
  return false;
}

export function eventMarksClip(placed: readonly PlacedEvent[], width: number): boolean {
  return placed.some((item) => !eventFitsFrame(item, width));
}
