/** Home-page "Where AI is helping" section. Verified points only. No interpolation. */

export interface HelpsPoint {
  date: string;
  value: number;
  model: string;
}

export interface FdaYear {
  year: number;
  total: number;
  radiology: number;
  partial: boolean;
}

export interface AlphaPoint {
  date: string;
  value: number;
}

export const GPT3_POINTS: readonly HelpsPoint[] = [
  { date: "2021-11-20", value: 60, model: "GPT-3" },
  { date: "2022-09-01", value: 20, model: "GPT-3" },
  { date: "2023-03-06", value: 2, model: "GPT-3.5 Turbo" },
  { date: "2023-07-18", value: 0.56, model: "Llama-2-Chat-13B" },
  { date: "2023-12-01", value: 0.2, model: "Llama 2-7B" },
  { date: "2024-04-14", value: 0.13, model: "Llama 2-7B" },
  { date: "2024-07-23", value: 0.1, model: "Llama-3.1-Instruct-8B" },
  { date: "2024-09-24", value: 0.08, model: "Llama-3.2-Instruct-3B" },
  { date: "2024-10-03", value: 0.07, model: "Gemini-1.5-Flash-8B" },
];

export const GPT4_POINTS: readonly HelpsPoint[] = [
  { date: "2023-03-14", value: 37.5, model: "GPT-4-0314" },
  { date: "2023-11-06", value: 15, model: "GPT-4 Turbo" },
  { date: "2024-05-13", value: 7.5, model: "GPT-4o-2024-05" },
  { date: "2024-05-23", value: 2.19, model: "Gemini-1.5-Pro-2024-05" },
  { date: "2025-02-05", value: 0.175, model: "Gemini 2.0 Flash" },
];

export const FDA_YEARS: readonly FdaYear[] = [
  { year: 2015, total: 6, radiology: 1, partial: false },
  { year: 2016, total: 18, radiology: 11, partial: false },
  { year: 2017, total: 27, radiology: 16, partial: false },
  { year: 2018, total: 65, radiology: 40, partial: false },
  { year: 2019, total: 80, radiology: 51, partial: false },
  { year: 2020, total: 114, radiology: 99, partial: false },
  { year: 2021, total: 129, radiology: 110, partial: false },
  { year: 2022, total: 162, radiology: 138, partial: false },
  { year: 2023, total: 226, radiology: 178, partial: false },
  { year: 2024, total: 235, radiology: 183, partial: false },
  { year: 2025, total: 335, radiology: 254, partial: false },
  { year: 2026, total: 276, radiology: 200, partial: true },
];

export const ALPHA_POINTS: readonly AlphaPoint[] = [
  { date: "2021-07-01", value: 365_198 },
  { date: "2021-12-01", value: 804_872 },
  { date: "2022-01-01", value: 995_411 },
  { date: "2022-07-01", value: 214_687_406 },
  { date: "2022-11-01", value: 214_686_924 },
  { date: "2025-09-01", value: 241_070_489 },
];

export const GPT3_LAUNCH = 60;
export const GPT3_NOW = 0.07;
export const GPT4_LAUNCH = 37.5;
export const GPT4_NOW = 0.175;
export const HUMAN_PER_MIN = 1.99;
export const AI_LOW_PER_MIN = 0.0045;
export const AI_HIGH_PER_MIN = 0.006;
export const LAB_PACE = 17_596;
export const PDB_TOTAL = 264_843;
export const PDB_2025 = 17_556;
export const ALPHA_LATEST = 241_070_489;
export const FDA_LIST_TOTAL = 1_709;
export const FDA_RADIOLOGY_TOTAL = 1_295;
export const ALPHA_YEARS = 13_700;
export const END_LABEL_FONT = 12;
export const END_LABEL_BOX_GAP = 14;
/** Baselines must clear glyph height, a 14px box gap, and phone SVG shrink. */
export const END_LABEL_MIN_BASELINE = 40;

const SITE = "https://abundaince.com";
const GPT3 = "var(--ink)";
const GPT4 = "var(--abundance)";
const FDA = "var(--abundance)";
const INK = "var(--ink)";
const MUTED = "var(--muted)";
const GRID = "var(--grid)";
const SURFACE = "var(--chart-surface)";
const FONT = "ui-sans-serif, system-ui, &quot;Segoe UI&quot;, sans-serif";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function translateTokens(tokens: number): { then: number; now: number } {
  return {
    then: Math.round(GPT3_LAUNCH * tokens) / 1_000_000,
    now: Math.round(GPT3_NOW * tokens * 1_000) / 1_000_000_000,
  };
}

export function transcribeCosts(minutes: number): { human: number; aiLow: number; aiHigh: number } {
  return {
    human: Math.round(HUMAN_PER_MIN * minutes * 100) / 100,
    aiLow: Math.round(AI_LOW_PER_MIN * minutes * 1e8) / 1e8,
    aiHigh: Math.round(AI_HIGH_PER_MIN * minutes * 1e8) / 1e8,
  };
}

export function transcribeLabels(minutes: number): { human: string; ai: string } {
  const costs = transcribeCosts(minutes);
  return {
    human: formatHelpsMoney(costs.human, true),
    ai: `${formatHelpsMoney(costs.aiLow)}–${formatHelpsMoney(costs.aiHigh)}`,
  };
}

export function gpt4DropPercent(): number {
  return Math.round(Math.abs((GPT4_NOW / GPT4_LAUNCH - 1) * 100) * 10) / 10;
}

export function transcribeDropPercent(): number {
  return Math.round(Math.abs((AI_HIGH_PER_MIN / HUMAN_PER_MIN - 1) * 100) * 10) / 10;
}

export function placeEndLabels(
  y3: number,
  y4: number,
  yMin: number,
  yMax: number,
  minBaseline = END_LABEL_MIN_BASELINE,
): { y3: number; y4: number } {
  let a = y3;
  let b = y4;
  if (Math.abs(a - b) < minBaseline) {
    if (a >= b) {
      b = a - minBaseline;
      if (b < yMin) {
        b = yMin;
        a = Math.min(yMax, b + minBaseline);
      }
    } else {
      a = b - minBaseline;
      if (a < yMin) {
        a = yMin;
        b = Math.min(yMax, a + minBaseline);
      }
    }
  }
  if (a > yMax) a = yMax;
  if (b > yMax) b = yMax;
  if (a < yMin) a = yMin;
  if (b < yMin) b = yMin;
  if (Math.abs(a - b) < minBaseline) {
    if (a >= b) b = Math.max(yMin, a - minBaseline);
    else a = Math.max(yMin, b - minBaseline);
  }
  return { y3: a, y4: b };
}

export function renderWhereAi(): string {
  return `<section class="where-ai" id="where-ai-helps"><div class="where-ai-inner"><p class="helps-eyebrow">THE OTHER SIDE OF THE LEDGER</p><h2>Where AI is making hard things 100× to 1,000× cheaper</h2><p class="helps-lede">Everyday bills went up. At the same time, AI cut the cost of intelligence, transcription, medical screening, and biology research by orders of magnitude.</p><nav class="helps-jump" aria-label="Section jump">${jump("ai-compute-cost", "AI Cost")}${jump("fda-ai-devices", "Medical")}${jump("ai-transcription", "Audio")}${jump("alphafold-biology", "Biology")}${jump("ai-milestones", "Milestones")}</nav>${costCard()}${fdaCard()}${audioCard()}${biologyCard()}${milestones()}</div></section>`;
}

function jump(id: string, label: string): string {
  return `<a href="#${id}">${escapeHtml(label)}</a>`;
}

function costCard(): string {
  const life = translateTokens(1_000_000);
  const drop = gpt4DropPercent();
  const figures = (["linear", "log"] as const)
    .flatMap((scale) => [360, 720].map((size) => costFigure(scale, size as 360 | 720)))
    .join("");
  return `<article class="helps-card" id="ai-compute-cost" data-scale="linear" data-life="1000000"><p class="helps-kicker">EPOCH AI</p><h3>Intelligence got 99.5% cheaper</h3><p class="helps-stat"><span aria-hidden="true">▼</span> −${drop.toFixed(1)}%</p><p class="helps-stat-hint">GPT-4-level $37.50 → $0.175 per 1M tokens. GPT-3-level $60 → $0.07.</p><div class="helps-seg" role="group" aria-label="Price scale"><button type="button" class="helps-seg-btn" data-scale="linear" aria-pressed="true">Linear</button><button type="button" class="helps-seg-btn" data-scale="log" aria-pressed="false">Log</button></div><p class="helps-life-label">Translate to my life</p><div class="helps-pills helps-life-pills" role="group" aria-label="Translate to my life"><button type="button" class="helps-pill" data-life="500" aria-pressed="false">1 email (~500 tokens)</button><button type="button" class="helps-pill" data-life="100000" aria-pressed="false">1 book (~100k tokens)</button><button type="button" class="helps-pill" data-life="1000000" aria-pressed="true">10 novels (~1M tokens)</button></div><p class="helps-life">${escapeHtml(lifeLine(1_000_000, life.then, life.now))}</p><div class="helps-plot"><p class="helps-readout">Oct 3, 2024 · GPT-3 level $0.07 · Gemini-1.5-Flash-8B</p><div class="helps-plot-clip"><div class="helps-crosshair" hidden aria-hidden="true"></div><div class="chart-sizes">${figures}</div></div></div>${legend([
    { label: "GPT-3 level", color: GPT3, dash: "", dots: false },
    { label: "GPT-4 level", color: GPT4, dash: "6 4", dots: true },
  ])}<p class="helps-why">Why it matters: the same GPT-4 skill bar that cost $37.50 in 2023 now costs $0.175.</p>${foot(
    `<a href="https://epoch.ai/data-insights/llm-inference-price-trends">Epoch AI (CC BY 4.0) &amp; Artificial Analysis</a> · Units: USD per 1M tokens (3:1 input/output weighted) · Data through Feb 2025`,
    "Intelligence got 99.5% cheaper. GPT-4-level $37.50 to $0.175 per 1M tokens.",
    `${SITE}/#ai-compute-cost`,
  )}</article>`;
}

function fdaCard(): string {
  const figures = [360, 720].map((size) => fdaFigure(size as 360 | 720)).join("");
  return `<article class="helps-card" id="fda-ai-devices"><p class="helps-kicker">HEALTHCARE</p><h3>FDA cleared 55× more AI medical tools</h3><p class="helps-stat">335</p><p class="helps-stat-hint">authorizations in 2025 · 6 in 2015 → 114 in 2020 → 335 in 2025 · 276 in 2026 YTD · 1,709 total</p><div class="helps-plot"><p class="helps-readout">2026 YTD · 276 authorizations · 200 radiology</p><div class="helps-plot-clip"><div class="helps-crosshair" hidden aria-hidden="true"></div><div class="chart-sizes">${figures}</div></div></div>${legend([
    { label: "Full year", color: FDA, dash: "", dots: false, bar: true },
    { label: "2026 YTD (partial)", color: FDA, dash: "3 2", dots: false, hatch: true },
  ])}<p class="helps-why">Why it matters: the FDA list of AI medical tools is much longer than it was in 2015.</p><p class="helps-note">Counts are FDA authorizations (mostly radiology: 1,295 of 1,709), not a measure of patient outcomes. FDA lists these under &quot;Super Intelligence-Enabled Medical Devices&quot; per EO 14434.</p>${foot(
    `<a href="https://www.fda.gov/medical-devices/software-medical-device-samd/artificial-intelligence-enabled-medical-devices">FDA AI/ML-Enabled Medical Devices</a> · Units: annual authorizations · Updated Dec 9, 2026`,
    "FDA cleared 55x more AI medical tools in 2025 than in 2015. 335 authorizations in 2025.",
    `${SITE}/#fda-ai-devices`,
  )}</article>`;
}

function audioCard(): string {
  const hour = transcribeLabels(60);
  const drop = transcribeDropPercent();
  const aiShare = (AI_HIGH_PER_MIN / HUMAN_PER_MIN) * 100;
  const payload = {
    10: { ...transcribeLabels(10), length: "10 minutes" },
    60: { ...transcribeLabels(60), length: "1 hour" },
    600: { ...transcribeLabels(600), length: "10 hours" },
  };
  return `<article class="helps-card" id="ai-transcription" data-minutes="60"><p class="helps-kicker">AUDIO</p><h3>Transcription dropped 400×</h3><p class="helps-stat">${escapeHtml(hour.human)} vs ${escapeHtml(hour.ai)}</p><p class="helps-stat-hint">for 1 hour of audio in Dec 2026 · human $1.99/min vs AI APIs $0.0045–$0.006/min</p><div class="helps-seg" role="group" aria-label="Audio length"><button type="button" class="helps-seg-btn" data-minutes="10" aria-pressed="false">10 min</button><button type="button" class="helps-seg-btn" data-minutes="60" aria-pressed="true">1 hr</button><button type="button" class="helps-seg-btn" data-minutes="600" aria-pressed="false">10 hrs</button></div><div class="helps-compare" aria-label="Human vs AI transcription cost"><div class="helps-compare-row"><p class="helps-compare-name">Human · Rev <span class="helps-rate">$1.99/min</span></p><div class="helps-bar-track"><span class="helps-human-bar"></span></div><p class="helps-human-cost">${escapeHtml(hour.human)}</p></div><p class="helps-compare-note">Up from $1.00/min in Jan 2020</p><div class="helps-compare-row helps-compare-ai"><p class="helps-compare-name">AI APIs · OpenAI, AWS <span class="helps-rate">$0.0045–$0.006/min</span></p><div class="helps-bar-track" style="--bar-share:${aiShare.toFixed(4)}%"><span class="helps-ai-bar"></span></div><p class="helps-bar-scale">Drawn to scale vs $1.99/min (AI bar is ${aiShare.toFixed(1)}% as wide; shown at 8px so it stays visible).</p><p class="helps-ai-line"><span class="helps-ai-cost">${escapeHtml(hour.ai)}</span> <span class="helps-drop"><span aria-hidden="true">▼</span> −${drop.toFixed(1)}%</span></p></div></div><ol class="helps-strip" aria-label="Verified vendor snapshot, 2020 to 2026">${vendor("2020", "Rev human $1.00/min")}${vendor("2021", "Rev $1.25/min")}${vendor("2022", "Rev $1.50/min")}${vendor("2023", "OpenAI Whisper $0.006/min")}${vendor("2024", "Rev $1.99/min")}${vendor("2026", "gpt-transcribe $0.0045/min · AWS batch $0.006/min")}</ol><p class="helps-why">Why it matters: one hour of a human typist now covers hundreds of hours of machine typing.</p>${foot(
    `Rev, OpenAI, AWS, Deepgram (archived &amp; live price pages, checked Dec 22, 2026) · Units: USD per minute of audio`,
    "Transcription dropped 400x. $119.40 vs $0.27-$0.36 for 1 hour in Dec 2026.",
    `${SITE}/#ai-transcription`,
  )}<script type="application/json" class="helps-audio-data">${jsonForScript(payload)}</script></article>`;
}

function biologyCard(): string {
  return `<article class="helps-card" id="alphafold-biology"><p class="helps-kicker">BIOLOGY</p><h3>AlphaFold mapped 13,700 years of lab pace</h3><div class="helps-hero"><p class="helps-hero-kicker">Predicted vs measured</p><p class="helps-stat">~13,700 years</p><p class="helps-hero-eq">241,070,489 predicted structures ÷ 17,596 experimental PDB releases in 2026 YTD.</p></div><div class="helps-tiles"><div class="helps-tile"><p class="helps-tile-kicker">Predicted · AlphaFold DB</p><p class="helps-tile-stat">241.1M</p><p class="helps-tile-hint">241,070,489 structures as of Sep 2025</p></div><div class="helps-tile"><p class="helps-tile-kicker">Measured · RCSB PDB</p><p class="helps-tile-stat">17,556/yr</p><p class="helps-tile-hint">experimental structures in 2025</p></div></div><ol class="helps-strip" aria-label="AlphaFold and PDB milestones, 2021 to 2026">${milestone("Jul 2021", "365,198 predicted")}${milestone("Dec 2021", "804,872 predicted")}${milestone("Jan 2022", "995,411 predicted")}${milestone("Jul 2022", "214,687,406 predicted")}${milestone("Nov 2022", "214,686,924 predicted")}${milestone("Sep 2025", "241,070,489 predicted")}${milestone("2026 YTD", "17,596 experimental PDB · 264,843 total")}</ol><p class="helps-why">Why it matters: a few years of published AI predictions cover millennia of today's lab output.</p><p class="helps-note">Predicted vs. measured: AI predictions did not replace lab work. Experimental PDB depositions hit a record 17,556 in 2025 (17,596 in 2026 YTD).</p>${foot(
    `<a href="https://ftp.ebi.ac.uk/pub/databases/alphafold/CHANGELOG.txt">EMBL-EBI / DeepMind AlphaFold DB</a> &amp; <a href="https://www.rcsb.org/">RCSB PDB</a> · Units: predicted structures vs experimental depositions per year · Checked Dec 22, 2026`,
    "AlphaFold mapped 13,700 years of lab pace. 241.1M predicted vs 17,556/yr measured.",
    `${SITE}/#alphafold-biology`,
  )}</article>`;
}

function vendor(when: string, detail: string): string {
  return `<li><span class="helps-strip-when">${escapeHtml(when)}</span><span class="helps-strip-detail">${escapeHtml(detail)}</span></li>`;
}

function milestone(when: string, detail: string): string {
  return vendor(when, detail);
}

function milestones(): string {
  return `<div class="helps-shelf" id="ai-milestones"><article class="helps-card helps-featured"><p class="helps-badge"><svg class="helps-badge-icon" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="1.2" y="1.2" width="9.6" height="9.6" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.4 6.2l1.7 1.7 3.5-3.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>VERIFIED MILESTONE · NO PRICE SERIES YET</p><h3>AI weather models run global 10-day forecasts in under a minute</h3><p>DeepMind's GraphCast (2023, <cite>Science</cite>) beat top operational deterministic forecasts on 90% of 1,380 targets in under 1 minute on one TPU.</p><p>GenCast (Dec 2024, <cite>Nature</cite>) beat ECMWF's ensemble on 97.2% of 1,320 targets in ~8 minutes. ECMWF's AI model (AIFS) went fully operational on Feb 25, 2025.</p><p class="helps-links"><a href="https://arxiv.org/html/2212.12794">GraphCast</a> · <a href="https://www.nature.com/articles/s41586-024-08252-9">GenCast</a> · <a href="https://confluence.ecmwf.int/pages/viewpage.action?pageId=554152935">ECMWF AIFS</a></p></article><article class="helps-card helps-radar"><h3>Also moving fast (waiting on clean public data)</h3><ul class="helps-radar-list">${radar("Translation", "Google NMT is $20/1M chars today; no verified multi-year consumer price series yet.")}${radar("Personal tutoring", "AI tutors like Khanmigo are $4/mo ($44/yr); no verified historical tutoring price series yet.")}${radar("Image creation", "DALL-E 2 launched at $0.02/image in 2022; current APIs bill per token, so no apples-to-apples series yet.")}${radar("Accessibility & captions", "Live AI captions are widespread, but no clean public cost series is verified yet.")}${radar("Fraud & spam defense", "Public fraud complaint counts measure reporting, not AI's net effect.")}</ul></article></div>`;
}

function radar(name: string, note: string): string {
  return `<li><span class="helps-radar-name">${escapeHtml(name)}</span><span class="helps-badge helps-badge-sm">Not tracked yet</span><span class="helps-radar-note">${escapeHtml(note)}</span></li>`;
}

function costFigure(scale: "linear" | "log", size: 360 | 720): string {
  const frame = chartFrame(size, size === 360 ? 64 : 72);
  const hidden = scale === "log" ? " hidden" : "";
  const all = [...GPT3_POINTS, ...GPT4_POINTS];
  const dates = all.map((point) => point.date).sort();
  const xMin = dayNumber(dates[0] ?? "");
  const xMax = dayNumber(dates.at(-1) ?? "");
  const xOf = (date: string) => (xMax === xMin ? frame.left + plotW(frame) / 2 : frame.left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotW(frame));
  const y = scale === "log"
    ? { min: 0.05, max: 80 }
    : { min: 0, max: 66 };
  const yOf = (value: number) => {
    if (scale === "log") {
      return frame.top + ((Math.log10(y.max) - Math.log10(value)) / (Math.log10(y.max) - Math.log10(y.min))) * plotH(frame);
    }
    return frame.top + ((y.max - value) / (y.max - y.min)) * plotH(frame);
  };
  const ticks = scale === "log" ? [0.1, 1, 10] : [0, 20, 40, 60];
  const tickSize = 12;
  const grid = ticks.map((tick) => {
    const yPos = yOf(tick);
    const label = scale === "log" ? formatHelpsMoney(tick) : `$${tick}`;
    return `<line x1="${frame.left}" y1="${yPos.toFixed(1)}" x2="${frame.width - frame.right}" y2="${yPos.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${frame.left - 8}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="${tickSize}" font-family="${FONT}">${escapeXml(label)}</text>`;
  }).join("");
  const gpt3Path = linePath(GPT3_POINTS, xOf, yOf);
  const gpt4Path = linePath(GPT4_POINTS, xOf, yOf);
  const gpt4Dots = GPT4_POINTS.map((point) => `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="3.2" fill="${SURFACE}" stroke="${GPT4}" stroke-width="1.6"/>`).join("");
  const last3 = GPT3_POINTS.at(-1)!;
  const last4 = GPT4_POINTS.at(-1)!;
  const plotRight = frame.width - frame.right;
  const yMin = frame.top + END_LABEL_FONT;
  const yMax = frame.height - frame.bottom - 2;
  const placed = placeEndLabels(yOf(last3.value), yOf(last4.value), yMin, yMax);
  const x3 = xOf(last3.date);
  const x4 = xOf(last4.date);
  const y3Data = yOf(last3.value);
  const y4Data = yOf(last4.value);
  const leaders = `<path class="end-leader gpt3-leader" d="M${x3.toFixed(1)},${y3Data.toFixed(1)} L${plotRight.toFixed(1)},${y3Data.toFixed(1)} L${plotRight.toFixed(1)},${placed.y3.toFixed(1)}" fill="none" stroke="${GPT3}" stroke-width="1"/><path class="end-leader gpt4-leader" d="M${x4.toFixed(1)},${y4Data.toFixed(1)} L${plotRight.toFixed(1)},${y4Data.toFixed(1)} L${plotRight.toFixed(1)},${placed.y4.toFixed(1)}" fill="none" stroke="${GPT4}" stroke-width="1"/>`;
  const labels = `<text class="end-label gpt3-end" x="${(plotRight + 6).toFixed(1)}" y="${(placed.y3 + 4).toFixed(1)}" fill="${GPT3}" font-size="${END_LABEL_FONT}" font-weight="700" font-family="${FONT}">$0.07</text><text class="end-label gpt4-end" x="${(plotRight + 6).toFixed(1)}" y="${(placed.y4 + 4).toFixed(1)}" fill="${GPT4}" font-size="${END_LABEL_FONT}" font-weight="700" font-family="${FONT}">$0.175</text>`;
  const axis = xYears(dates[0] ?? "", dates.at(-1) ?? "", xOf, frame, 12);
  const note = scale === "log"
    ? `<text class="axis-note" x="${frame.left}" y="${(frame.height - 8).toFixed(1)}" fill="${MUTED}" font-size="12" font-family="${FONT}">Log scale.</text>`
    : "";
  const payload = {
    points: [
      ...GPT3_POINTS.map((point) => ({
        s: 0,
        date: point.date,
        value: point.value,
        model: point.model,
        x: round1(xOf(point.date)),
        y: round1(yOf(point.value)),
        when: formatDay(point.date),
        price: formatHelpsMoney(point.value),
        name: "GPT-3 level",
      })),
      ...GPT4_POINTS.map((point) => ({
        s: 1,
        date: point.date,
        value: point.value,
        model: point.model,
        x: round1(xOf(point.date)),
        y: round1(yOf(point.value)),
        when: formatDay(point.date),
        price: formatHelpsMoney(point.value),
        name: "GPT-4 level",
      })),
    ],
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img" overflow="hidden"><line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${frame.height - frame.bottom}" x2="${plotRight}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/>${grid}<path d="${gpt3Path}" fill="none" stroke="${GPT3}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="${gpt4Path}" fill="none" stroke="${GPT4}" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round"/>${gpt4Dots}${leaders}${labels}${axis}${note}</svg>`;
  return `<figure class="chart helps-chart size-${size} scale-${scale}" data-snap="x" tabindex="0" aria-label="Lowest published price to match GPT-3 and GPT-4, ${scale} scale. USD per 1M tokens. Data through Feb 2025."${hidden}>${svg}<script type="application/json" class="helps-data">${jsonForScript(payload)}</script></figure>`;
}

function fdaFigure(size: 360 | 720): string {
  const frame = { ...chartFrame(size, size === 360 ? 16 : 20), top: 36, bottom: 40 };
  const hatchId = `fda-hatch-${size}`;
  const yMax = 360;
  const yOf = (value: number) => frame.top + ((yMax - value) / yMax) * plotH(frame);
  const ticks = [0, 100, 200, 300];
  const tickSize = 12;
  const grid = ticks.map((tick) => {
    const yPos = yOf(tick);
    return `<line x1="${frame.left}" y1="${yPos.toFixed(1)}" x2="${frame.width - frame.right}" y2="${yPos.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${frame.left - 8}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="${tickSize}" font-family="${FONT}">${tick}</text>`;
  }).join("");
  const slot = plotW(frame) / FDA_YEARS.length;
  const barW = Math.min(28, Math.max(10, slot * 0.55));
  const yearFont = size === 360 ? 11 : 12;
  const points: { date: string; total: number; radiology: number; partial: boolean; x: number; y: number; label: string }[] = [];
  const columns = FDA_YEARS.map((row, index) => {
    const cx = frame.left + slot * index + slot / 2;
    const y = yOf(row.total);
    const h = Math.max(1.5, frame.height - frame.bottom - y);
    const fill = row.partial ? `url(#${hatchId})` : FDA;
    const stroke = FDA;
    const dash = row.partial ? ` stroke-dasharray="3 2"` : "";
    const yearY = frame.height - frame.bottom + 16;
    const yearLabel = size === 360 ? String(row.year).slice(2) : String(row.year);
    const year = `<text class="x-label" x="${cx.toFixed(1)}" y="${yearY.toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="${yearFont}" font-family="${FONT}">${yearLabel}</text>`;
    const ytd = row.partial
      ? `<text class="ytd-label" x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="${INK}" stroke="${SURFACE}" stroke-width="3.5" paint-order="stroke" font-size="11" font-weight="700" font-family="${FONT}">276 (YTD)</text>`
      : "";
    points.push({
      date: `${row.year}-01-01`,
      total: row.total,
      radiology: row.radiology,
      partial: row.partial,
      x: round1(cx),
      y: round1(y),
      label: row.partial ? `${row.year} YTD` : String(row.year),
    });
    return `<rect class="fda-bar${row.partial ? " partial" : ""}" x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="0" fill="${fill}" stroke="${stroke}" stroke-width="${row.partial ? "1.5" : "0"}"${dash}/>${ytd}${year}`;
  }).join("");
  const defs = `<defs><pattern id="${hatchId}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${SURFACE}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${FDA}" stroke-width="1.6"/></pattern></defs>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img" overflow="hidden">${defs}<line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${frame.height - frame.bottom}" x2="${frame.width - frame.right}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/>${grid}${columns}</svg>`;
  return `<figure class="chart helps-chart size-${size}" data-snap="x" tabindex="0" aria-label="FDA AI-enabled medical device authorizations by year, 2015 to 2026 YTD. Counts, not patient outcomes. Updated Dec 9, 2026.">${svg}<script type="application/json" class="helps-data">${jsonForScript({ points })}</script></figure>`;
}

function chartFrame(size: 360 | 720, right: number): { width: number; height: number; left: number; right: number; top: number; bottom: number } {
  return {
    width: size,
    height: size === 720 ? 260 : 240,
    left: size === 720 ? 52 : 48,
    right,
    top: 22,
    bottom: 36,
  };
}

function plotW(frame: { width: number; left: number; right: number }): number {
  return frame.width - frame.left - frame.right;
}

function plotH(frame: { height: number; top: number; bottom: number }): number {
  return frame.height - frame.top - frame.bottom;
}

function linePath(points: readonly HelpsPoint[], xOf: (date: string) => number, yOf: (value: number) => number): string {
  return points.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
}

function xYears(
  minDate: string,
  maxDate: string,
  xOf: (date: string) => number,
  frame: { height: number; bottom: number },
  fontSize: number,
  minGap = 44,
): string {
  const start = Number(minDate.slice(0, 4));
  const end = Number(maxDate.slice(0, 4));
  const ticks: { date: string; label: string; x: number }[] = [];
  for (let year = start; year <= end; year += 1) {
    const january = `${year}-01-01`;
    const date = january < minDate ? minDate : january > maxDate ? maxDate : january;
    const x = xOf(date);
    const prev = ticks.at(-1);
    if (prev && Math.abs(x - prev.x) < minGap) continue;
    ticks.push({ date, label: String(year), x });
  }
  const last = ticks.at(-1);
  if (last && last.label !== String(end)) {
    const x = xOf(maxDate);
    while (ticks.length && Math.abs(x - ticks.at(-1)!.x) < minGap) ticks.pop();
    ticks.push({ date: maxDate, label: String(end), x });
  }
  const axisY = frame.height - frame.bottom;
  return ticks.map((tick) => `<line class="x-tick" x1="${tick.x.toFixed(1)}" y1="${axisY.toFixed(1)}" x2="${tick.x.toFixed(1)}" y2="${(axisY + 5).toFixed(1)}" stroke="${GRID}"/><text class="x-label" x="${tick.x.toFixed(1)}" y="${(axisY + 16).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="${fontSize}" font-family="${FONT}">${tick.label}</text>`).join("");
}

function legend(items: { label: string; color: string; dash: string; dots: boolean; bar?: boolean; hatch?: boolean; area?: boolean }[]): string {
  const rows = items.map((item, index) => {
    let swatch: string;
    if (item.hatch) {
      const hatchId = `lg-hatch-${index}`;
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><defs><pattern id="${hatchId}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="${SURFACE}"/><line x1="0" y1="0" x2="0" y2="4" stroke="${item.color}" stroke-width="1.4"/></pattern></defs><rect x="1" y="2" width="26" height="8" fill="url(#${hatchId})" stroke="${item.color}" stroke-width="1.2" stroke-dasharray="3 2"/></svg>`;
    } else if (item.bar) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><rect x="1" y="2" width="26" height="8" fill="${item.color}"/></svg>`;
    } else if (item.area) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><rect x="1" y="2" width="26" height="8" fill="${item.color}" fill-opacity="0.2" stroke="${item.color}" stroke-width="2"/></svg>`;
    } else if (item.dots) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><line x1="1" y1="6" x2="27" y2="6" stroke="${item.color}" stroke-width="2.5" stroke-dasharray="${item.dash}"/><circle cx="14" cy="6" r="2.6" fill="${SURFACE}" stroke="${item.color}" stroke-width="1.4"/></svg>`;
    } else {
      const dash = item.dash ? ` stroke-dasharray="${item.dash}"` : "";
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><line x1="1" y1="6" x2="27" y2="6" stroke="${item.color}" stroke-width="2.5"${dash}/></svg>`;
    }
    return `<li>${swatch}<span>${escapeHtml(item.label)}</span></li>`;
  }).join("");
  return `<ul class="chart-legend" aria-label="Chart legend">${rows}</ul>`;
}

function foot(source: string, share: string, url: string): string {
  return `<div class="helps-foot"><p class="source">Source: ${source}.</p><span class="helps-share-wrap"><button type="button" class="helps-share" data-share="${escapeHtml(share)}" data-url="${escapeHtml(url)}">Share</button><span class="helps-share-status" role="status"></span></span></div>`;
}

function lifeLine(tokens: number, then: number, now: number): string {
  if (tokens === 1_000_000) return `10 novels: ${formatHelpsMoney(then, true)} → ${formatHelpsMoney(now)}`;
  if (tokens === 100_000) return `1 book: ${formatHelpsMoney(then, true)} → ${formatHelpsMoney(now)}`;
  return `1 email: ${formatHelpsMoney(then)} → ${formatHelpsMoney(now)}`;
}

export function formatHelpsMoney(value: number, forceCents = false): string {
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  if (forceCents) {
    const grouped = abs.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${sign}$${grouped}`;
  }
  if (abs >= 100) return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
  if (abs >= 1) {
    const cents = Math.round(abs * 100) / 100;
    if (Number.isInteger(cents)) return `${sign}$${cents.toFixed(0)}`;
    return `${sign}$${cents.toFixed(2)}`;
  }
  if (abs >= 0.01) {
    const thousandths = Math.round(abs * 1000) / 1000;
    if (Math.abs(thousandths * 100 - Math.round(thousandths * 100)) > 1e-9) {
      return `${sign}$${thousandths.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}`;
    }
    return `${sign}$${abs.toFixed(2)}`;
  }
  const text = abs.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
  return `${sign}$${text}`;
}

function formatDay(date: string): string {
  const month = MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${Number(date.slice(8, 10))}, ${date.slice(0, 4)}`;
}

function dayNumber(date: string): number {
  return Math.floor(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
