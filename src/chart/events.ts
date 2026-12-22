/** Place factual event labels so they never overlap, including on long Max-range series. */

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
  tier: 0 | 1;
  hidden: boolean;
}

export const EVENT_FONT = 11;
export const EVENT_EM = 0.62;
export const EVENT_MIN_GAP = 8;
export const EVENT_TIER_GAP = 16;
export const EVENT_TOP = 44;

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

function abbreviateEvent(label: string): string {
  if (label.startsWith("ChatGPT")) return "GPT '22";
  if (label.startsWith("COVID")) return "COVID";
  const cut = label.replace(/\s+'?\d{2}$/, "").trim();
  return cut && cut !== label ? cut : label;
}

function overlapsOnTier(
  box: { left: number; right: number },
  tier: number,
  occupied: { left: number; right: number; tier: number }[],
): boolean {
  return occupied.some((other) => other.tier === tier && box.left < other.right + EVENT_MIN_GAP && other.left < box.right + EVENT_MIN_GAP);
}

function boxFor(x: number, label: string, anchor: PlacedEvent["anchor"]): { left: number; right: number } {
  const width = labelWidth(label);
  if (anchor === "start") return { left: x, right: x + width };
  if (anchor === "end") return { left: x - width, right: x };
  return { left: x - width / 2, right: x + width / 2 };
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

  const occupied: { left: number; right: number; tier: number }[] = [];
  const placed: PlacedEvent[] = [];
  const lowerY = frame.top - 6;
  const upperY = frame.top - 6 - EVENT_TIER_GAP;

  for (const event of visible) {
    const anchor: PlacedEvent["anchor"] = event.x < frame.left + 36 ? "start" : event.x > plotRight - 36 ? "end" : "middle";
    const candidates = [event.label, abbreviateEvent(event.label)].filter((label, index, list) => list.indexOf(label) === index);
    let chosen: PlacedEvent | undefined;
    for (const label of candidates) {
      for (const tier of [1, 0] as const) {
        const box = boxFor(event.x, label, anchor);
        if (overlapsOnTier(box, tier, occupied)) continue;
        chosen = { x: event.x, y: tier === 1 ? lowerY : upperY, label, anchor, tier, hidden: false };
        occupied.push({ ...box, tier });
        break;
      }
      if (chosen) break;
    }
    placed.push(chosen ?? { x: event.x, y: lowerY, label: "", anchor, tier: 1, hidden: true });
  }

  return placed;
}

export function eventMarksOverlap(placed: readonly PlacedEvent[]): boolean {
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      if (eventBoxesOverlap(placed[i]!, placed[j]!)) return true;
    }
  }
  return false;
}
