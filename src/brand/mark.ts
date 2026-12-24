/** Shared logomark: two diverging lines. Thin up = pricier, bold down = AI cheaper. */

export const PAPER = "#f7f7f4";
export const WORDMARK_INK = "#141413";
export const ABUNDANCE = "#0369A1";
export const SCARCITY = "#C2410C";
export const CARD = "#ffffff";
export const HAIRLINE = "#e6e5e0";
export const MUTED = "#57544c";
export const INK = "#26251e";

export const MARK_UP = "M7 16.5 L25 6.5";
export const MARK_DOWN = "M7 16.5 L25 26.5";
export const MARK_UP_WIDTH = "2";
export const MARK_DOWN_WIDTH = "3.8";

export function markSvg(options: {
  className?: string;
  backdrop?: boolean;
  abundance?: string;
  scarcity?: string;
  xmlns?: boolean;
} = {}): string {
  const abundance = options.abundance ?? ABUNDANCE;
  const scarcity = options.scarcity ?? SCARCITY;
  const cls = options.className ? ` class="${options.className}"` : "";
  const ns = options.xmlns || options.backdrop ? ` xmlns="http://www.w3.org/2000/svg"` : "";
  const backdrop = options.backdrop ? `<rect width="32" height="32" rx="8" fill="${PAPER}"/>` : "";
  return `<svg${cls}${ns} viewBox="0 0 32 32" aria-hidden="true">${backdrop}<path d="${MARK_UP}" fill="none" stroke="${scarcity}" stroke-width="${MARK_UP_WIDTH}" stroke-linecap="round"/><path d="${MARK_DOWN}" fill="none" stroke="${abundance}" stroke-width="${MARK_DOWN_WIDTH}" stroke-linecap="round"/></svg>`;
}

export const HEADER_MARK = markSvg({
  className: "mark",
  abundance: "var(--abundance)",
  scarcity: "var(--scarcity)",
});

export const WORD = `<span class="name">abund<span class="ai">AI</span>nce</span>`;
