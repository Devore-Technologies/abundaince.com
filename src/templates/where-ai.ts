/** Home-page "Where AI is helping" section. Verified points only — no interpolation. */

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
export const HUMAN_PER_MIN = 1.99;
export const AI_LOW_PER_MIN = 0.0045;
export const AI_HIGH_PER_MIN = 0.006;
export const LAB_PACE = 17_596;
export const PDB_TOTAL = 264_843;
export const PDB_2025 = 17_556;
export const ALPHA_LATEST = 241_070_489;

const SITE = "https://abundaince.com";
const LINE_1 = "#04261c";
const LINE_2 = "#1f7a62";
const INK = "#0f172a";
const MUTED = "#3e4c47";
const GRID = "#d4cdbf";
const PAPER = "#fffcf6";
const FONT = "-apple-system, BlinkMacSystemFont, &quot;Segoe UI&quot;, Roboto, sans-serif";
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

export function renderWhereAi(): string {
  return `<section class="where-ai" id="where-ai-helps"><div class="where-ai-inner"><p class="helps-eyebrow">THE OTHER SIDE OF THE LEDGER</p><h2>Where AI is making hard things 100x to 1,000x cheaper</h2><p class="helps-lede">Everyday bills went up. At the same time, AI cut the cost of intelligence, transcription, medical screening, and biology research by orders of magnitude.</p><nav class="helps-jump" aria-label="Section jump">${jump("ai-compute-cost", "AI Cost")}${jump("fda-ai-devices", "Medical")}${jump("ai-transcription", "Audio")}${jump("alphafold-biology", "Biology")}${jump("ai-milestones", "Milestones")}</nav>${costCard()}${fdaCard()}${audioCard()}${biologyCard()}${milestones()}</div></section>`;
}

function jump(id: string, label: string): string {
  return `<a href="#${id}">${escapeHtml(label)}</a>`;
}

function costCard(): string {
  const life = translateTokens(1_000_000);
  const figures = (["linear", "log"] as const)
    .flatMap((scale) => [360, 720].map((size) => costFigure(scale, size as 360 | 720)))
    .join("");
  return `<article class="helps-card" id="ai-compute-cost" data-scale="linear" data-life="1000000"><p class="helps-kicker">AI COMPUTE</p><h3>Smart AI costs 850x less than in 2021</h3><p class="helps-stat">$60 → $0.07</p><p class="helps-stat-hint">per 1M tokens at GPT-3 level, roughly 10 novels</p><div class="helps-pills" role="group" aria-label="Price scale"><button type="button" class="helps-pill" data-scale="linear" aria-pressed="true">Linear</button><button type="button" class="helps-pill" data-scale="log" aria-pressed="false">Log</button></div><p class="helps-life-label">Translate to my life</p><div class="helps-pills helps-life-pills" role="group" aria-label="Translate to my life"><button type="button" class="helps-pill" data-life="500" aria-pressed="false">1 email (~500 tokens)</button><button type="button" class="helps-pill" data-life="100000" aria-pressed="false">1 book (~100k tokens)</button><button type="button" class="helps-pill" data-life="1000000" aria-pressed="true">10 novels (~1M tokens)</button></div><p class="helps-life">${escapeHtml(lifeLine(1_000_000, life.then, life.now))}</p><div class="helps-plot"><p class="helps-readout">Oct 3, 2024 · GPT-3 level $0.07 · Gemini-1.5-Flash-8B</p><div class="helps-crosshair" hidden aria-hidden="true"></div><div class="chart-sizes">${figures}</div></div>${legend([
    { label: "GPT-3 level", color: LINE_1, dash: "", dots: false },
    { label: "GPT-4 level", color: LINE_2, dash: "6 4", dots: true },
  ])}<p class="helps-why">Why it matters: a task that cost $60 in 2021 now costs 7 cents at the same skill bar.</p>${foot(
    `<a href="https://epoch.ai/data-insights/llm-inference-price-trends">Epoch AI (CC BY 4.0) &amp; Artificial Analysis</a> · Units: USD per 1M tokens (3:1 input/output weighted) · Data through Feb 2025`,
    "Smart AI costs 850x less than in 2021: $60 → $0.07 per 1M tokens at GPT-3 level.",
    `${SITE}/#ai-compute-cost`,
  )}</article>`;
}

function fdaCard(): string {
  const figures = [360, 720].map((size) => fdaFigure(size as 360 | 720)).join("");
  return `<article class="helps-card" id="fda-ai-devices"><p class="helps-kicker">HEALTHCARE</p><h3>FDA cleared 55x more AI medical tools in 2025 than in 2015</h3><p class="helps-stat">335</p><p class="helps-stat-hint">authorizations in 2025 · 1,709 total on FDA list</p><div class="helps-plot"><p class="helps-readout">2026 YTD · 276 authorizations · 200 radiology</p><div class="helps-crosshair" hidden aria-hidden="true"></div><div class="chart-sizes">${figures}</div></div>${legend([
    { label: "Full year", color: INK, dash: "", dots: false, bar: true },
    { label: "2026 YTD (partial)", color: "#64748b", dash: "3 2", dots: false, hatch: true },
  ])}<p class="helps-why">Why it matters: the FDA list of AI medical tools is much longer than it was in 2015.</p><p class="helps-note">Counts are FDA authorizations (mostly radiology: 1,295 of 1,709), not a measure of patient outcomes. FDA lists these under &quot;Super Intelligence-Enabled Medical Devices&quot; per EO 14434.</p>${foot(
    `<a href="https://www.fda.gov/medical-devices/software-medical-device-samd/artificial-intelligence-enabled-medical-devices">FDA</a> · Updated Dec 9, 2026`,
    "FDA cleared 55x more AI medical tools in 2025 than in 2015. 335 authorizations in 2025.",
    `${SITE}/#fda-ai-devices`,
  )}</article>`;
}

function audioCard(): string {
  const hour = transcribeCosts(60);
  return `<article class="helps-card" id="ai-transcription" data-minutes="60"><p class="helps-kicker">AUDIO</p><h3>1 hour of human transcription pays for ~330 hours of AI</h3><p class="helps-stat">$119.40 vs $0.27–$0.36</p><p class="helps-stat-hint">for 1 hour of audio in Dec 2026</p><div class="helps-pills" role="group" aria-label="Audio length"><button type="button" class="helps-pill" data-minutes="10" aria-pressed="false">10 min</button><button type="button" class="helps-pill" data-minutes="60" aria-pressed="true">1 hr</button><button type="button" class="helps-pill" data-minutes="600" aria-pressed="false">10 hrs</button></div><div class="helps-compare" aria-label="Human vs AI transcription cost"><div class="helps-compare-row"><p class="helps-compare-name">Human · Rev</p><div class="helps-human-bar"></div><p class="helps-human-cost">${escapeHtml(formatHelpsMoney(hour.human, true))}</p></div><p class="helps-compare-note">Up from $1.00/min in Jan 2020</p><div class="helps-compare-row helps-compare-ai"><p class="helps-compare-name">AI · OpenAI, Deepgram, AWS</p><div class="helps-ai-track"><span class="helps-ai-bar"></span><span class="helps-ai-callout"><span class="helps-ai-cost">$0.27–$0.36</span> · <span class="helps-ai-x">~330x–440x cheaper</span></span></div></div></div><p class="helps-why">Why it matters: one hour of a human typist now covers hundreds of hours of machine typing.</p><p class="helps-history">Rev human $1.00 Jan 2020 → $1.25 2021 → $1.50 Apr 2022 → $1.99 Sep 2024–Dec 2026.<br>AWS Transcribe $0.024/min 2019–May 2026 → $0.006/min batch Jun 2026.<br>OpenAI Whisper $0.006/min Mar 2023 → gpt-transcribe $0.0045/min Dec 2026.</p>${foot(
    `Rev, OpenAI, AWS, Deepgram (archived &amp; live price pages, checked Dec 22, 2026)`,
    "1 hour of human transcription pays for ~330 hours of AI. $119.40 vs $0.27–$0.36 in Dec 2026.",
    `${SITE}/#ai-transcription`,
  )}</article>`;
}

function biologyCard(): string {
  const figures = [360, 720].map((size) => alphaFigure(size as 360 | 720)).join("");
  return `<article class="helps-card" id="alphafold-biology"><p class="helps-kicker">BIOLOGY</p><h3>AI mapped 241 million protein structures in 4 years</h3><p class="helps-stat">241.1M predicted</p><p class="helps-stat-hint">vs ~17.6k/yr measured in labs</p><div class="helps-plot"><p class="helps-readout">Sep 2025 · 241,070,489 predicted structures</p><div class="helps-crosshair" hidden aria-hidden="true"></div><div class="chart-sizes">${figures}</div></div>${legend([
    { label: "AlphaFold DB", color: LINE_1, dash: "", dots: false, area: true },
    { label: "Lab pace: ~17.6k/yr experimental PDB", color: "#5c6770", dash: "6 4", dots: false },
  ])}<div class="helps-hero"><p class="helps-hero-stat">241.1 million predicted structures</p><p class="helps-hero-eq">≈ ~13,700 years at today's lab pace (17,596 experimental structures released in 2026 YTD; 264,843 total in PDB).</p></div><p class="helps-why">Why it matters: a few years of published AI predictions cover millennia of today's lab output.</p><p class="helps-note">Predicted vs. measured: AI predictions did not replace lab work — experimental PDB depositions actually hit a record 17,556 in 2025 (17,596 in 2026 YTD).</p>${foot(
    `<a href="https://ftp.ebi.ac.uk/pub/databases/alphafold/CHANGELOG.txt">EMBL-EBI / DeepMind AlphaFold DB</a> &amp; <a href="https://www.rcsb.org/">RCSB PDB</a> · Checked Dec 22, 2026`,
    "AI mapped 241 million protein structures in 4 years. 241.1M predicted vs ~17.6k/yr measured in labs.",
    `${SITE}/#alphafold-biology`,
  )}</article>`;
}

function milestones(): string {
  return `<div class="helps-shelf" id="ai-milestones"><article class="helps-card helps-featured"><p class="helps-badge"><svg class="helps-badge-icon" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="1.2" y="1.2" width="9.6" height="9.6" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.4 6.2l1.7 1.7 3.5-3.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>VERIFIED MILESTONE · NO PRICE SERIES YET</p><h3>AI weather models run global 10-day forecasts in under a minute</h3><p>DeepMind's GraphCast (2023, <cite>Science</cite>) beat top operational deterministic forecasts on 90% of 1,380 targets in under 1 minute on one TPU.</p><p>GenCast (Dec 2024, <cite>Nature</cite>) beat ECMWF's ensemble on 97.2% of 1,320 targets in ~8 minutes. ECMWF's AI model (AIFS) went fully operational on Feb 25, 2025.</p><p class="helps-links"><a href="https://arxiv.org/html/2212.12794">GraphCast</a> · <a href="https://www.nature.com/articles/s41586-024-08252-9">GenCast</a> · <a href="https://confluence.ecmwf.int/pages/viewpage.action?pageId=554152935">ECMWF AIFS</a></p></article><article class="helps-card helps-radar"><h3>Also moving fast (waiting on clean public data)</h3><ul class="helps-radar-list">${radar("Translation", "Google NMT is $20/1M chars today; no verified multi-year consumer price series yet.")}${radar("Personal tutoring", "AI tutors like Khanmigo are $4/mo ($44/yr); no verified historical tutoring price series yet.")}${radar("Image creation", "DALL-E 2 launched at $0.02/image in 2022; current APIs bill per token, so no apples-to-apples series yet.")}${radar("Accessibility & captions", "Live AI captions are widespread, but no clean public cost series is verified yet.")}${radar("Fraud & spam defense", "Public fraud complaint counts measure reporting, not AI's net effect.")}</ul></article></div>`;
}

function radar(name: string, note: string): string {
  return `<li><span class="helps-radar-name">${escapeHtml(name)}</span><span class="helps-badge helps-badge-sm">Not tracked yet</span><span class="helps-radar-note">${escapeHtml(note)}</span></li>`;
}

function costFigure(scale: "linear" | "log", size: 360 | 720): string {
  const frame = chartFrame(size, 52);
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
  const grid = ticks.map((tick) => {
    const yPos = yOf(tick);
    const label = scale === "log" ? formatHelpsMoney(tick) : `$${tick}`;
    return `<line x1="${frame.left}" y1="${yPos.toFixed(1)}" x2="${frame.width - frame.right}" y2="${yPos.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${frame.left - 8}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(label)}</text>`;
  }).join("");
  const gpt3Path = linePath(GPT3_POINTS, xOf, yOf);
  const gpt4Path = linePath(GPT4_POINTS, xOf, yOf);
  const gpt4Dots = GPT4_POINTS.map((point) => `<circle cx="${xOf(point.date).toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="3.2" fill="${PAPER}" stroke="${LINE_2}" stroke-width="1.6"/>`).join("");
  const last3 = GPT3_POINTS.at(-1)!;
  const last4 = GPT4_POINTS.at(-1)!;
  let y3 = yOf(last3.value);
  let y4 = yOf(last4.value);
  if (Math.abs(y3 - y4) < 16) {
    y4 = y3 - 16;
  }
  const labels = `<text class="end-label" x="${(frame.width - frame.right + 6).toFixed(1)}" y="${(y3 + 4).toFixed(1)}" fill="${LINE_1}" font-size="12" font-weight="700" font-family="${FONT}">$0.07</text><text class="end-label" x="${(frame.width - frame.right + 6).toFixed(1)}" y="${(y4 + 4).toFixed(1)}" fill="${LINE_2}" font-size="12" font-weight="700" font-family="${FONT}">$0.175</text>`;
  const axis = xYears(dates[0] ?? "", dates.at(-1) ?? "", xOf, frame);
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img"><line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${frame.height - frame.bottom}" x2="${frame.width - frame.right}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/>${grid}<path d="${gpt3Path}" fill="none" stroke="${LINE_1}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="${gpt4Path}" fill="none" stroke="${LINE_2}" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round"/>${gpt4Dots}${labels}${axis}${note}</svg>`;
  return `<figure class="chart helps-chart size-${size} scale-${scale}" data-snap="x" tabindex="0" aria-label="Lowest published price to match GPT-3 and GPT-4, ${scale} scale. USD per 1M tokens. Data through Feb 2025."${hidden}>${svg}<script type="application/json" class="helps-data">${jsonForScript(payload)}</script></figure>`;
}

function fdaFigure(size: 360 | 720): string {
  const frame = { ...chartFrame(size, size === 360 ? 24 : 20), top: 28 };
  const hatchId = `fda-hatch-${size}`;
  const yMax = 360;
  const yOf = (value: number) => frame.top + ((yMax - value) / yMax) * plotH(frame);
  const ticks = [0, 100, 200, 300];
  const grid = ticks.map((tick) => {
    const yPos = yOf(tick);
    return `<line x1="${frame.left}" y1="${yPos.toFixed(1)}" x2="${frame.width - frame.right}" y2="${yPos.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${frame.left - 8}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${tick}</text>`;
  }).join("");
  const slot = plotW(frame) / FDA_YEARS.length;
  const barW = Math.min(28, Math.max(10, slot * 0.55));
  const yearLabels = new Set([2015, 2018, 2021, 2024, 2026]);
  const points: { date: string; total: number; radiology: number; partial: boolean; x: number; y: number; label: string }[] = [];
  const columns = FDA_YEARS.map((row, index) => {
    const cx = frame.left + slot * index + slot / 2;
    const y = yOf(row.total);
    const h = Math.max(1.5, frame.height - frame.bottom - y);
    const fill = row.partial ? `url(#${hatchId})` : INK;
    const stroke = row.partial ? "#64748b" : INK;
    const dash = row.partial ? ` stroke-dasharray="3 2"` : "";
    const yearY = frame.height - frame.bottom + 16;
    const year = yearLabels.has(row.year)
      ? `<text class="x-label" x="${cx.toFixed(1)}" y="${yearY.toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="12" font-family="${FONT}">${row.year}</text>`
      : "";
    const ytd = row.partial
      ? `<text class="ytd-label" x="${cx.toFixed(1)}" y="${yOf(348).toFixed(1)}" text-anchor="middle" fill="${INK}" stroke="${PAPER}" stroke-width="3.5" paint-order="stroke" font-size="11" font-weight="700" font-family="${FONT}">276 (YTD)</text>`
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
    return `<rect class="fda-bar${row.partial ? " partial" : ""}" x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.5"${dash}/>${ytd}${year}`;
  }).join("");
  const defs = `<defs><pattern id="${hatchId}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#e2e8f0"/><line x1="0" y1="0" x2="0" y2="6" stroke="#64748b" stroke-width="1.6"/></pattern></defs>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img">${defs}<line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${frame.height - frame.bottom}" x2="${frame.width - frame.right}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/>${grid}${columns}</svg>`;
  return `<figure class="chart helps-chart size-${size}" data-snap="x" tabindex="0" aria-label="FDA AI-enabled medical device authorizations by year, 2015 to 2026 YTD. Counts, not patient outcomes. Updated Dec 9, 2026.">${svg}<script type="application/json" class="helps-data">${jsonForScript({ points })}</script></figure>`;
}

function alphaFigure(size: 360 | 720): string {
  const frame = chartFrame(size, 16);
  const dates = ALPHA_POINTS.map((point) => point.date);
  const xMin = dayNumber(dates[0] ?? "");
  const xMax = dayNumber(dates.at(-1) ?? "");
  const xOf = (date: string) => (xMax === xMin ? frame.left + plotW(frame) / 2 : frame.left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotW(frame));
  const yMax = 260_000_000;
  const yOf = (value: number) => frame.top + ((yMax - value) / yMax) * plotH(frame);
  const ticks = [0, 80_000_000, 160_000_000, 240_000_000];
  const grid = ticks.map((tick) => {
    const yPos = yOf(tick);
    const label = tick === 0 ? "0" : `${tick / 1_000_000}M`;
    return `<line x1="${frame.left}" y1="${yPos.toFixed(1)}" x2="${frame.width - frame.right}" y2="${yPos.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${frame.left - 8}" y="${(yPos + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${label}</text>`;
  }).join("");
  const step = stepPath(ALPHA_POINTS, xOf, yOf, frame.height - frame.bottom);
  const floorY = yOf(LAB_PACE);
  const floor = `<line class="lab-pace" x1="${frame.left}" y1="${floorY.toFixed(1)}" x2="${frame.width - frame.right}" y2="${floorY.toFixed(1)}" stroke="#5c6770" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  const axis = xYears(dates[0] ?? "", dates.at(-1) ?? "", xOf, frame, 34);
  const points = ALPHA_POINTS.map((point) => ({
    date: point.date,
    value: point.value,
    x: round1(xOf(point.date)),
    y: round1(yOf(point.value)),
    when: formatMonthYear(point.date),
    label: `${point.value.toLocaleString("en-US")} predicted`,
  }));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}" viewBox="0 0 ${frame.width} ${frame.height}" role="img"><line class="y-axis" x1="${frame.left}" y1="${frame.top}" x2="${frame.left}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/><line class="x-axis" x1="${frame.left}" y1="${frame.height - frame.bottom}" x2="${frame.width - frame.right}" y2="${frame.height - frame.bottom}" stroke="${GRID}"/>${grid}${step}${floor}${axis}</svg>`;
  return `<figure class="chart helps-chart size-${size}" data-snap="x" tabindex="0" aria-label="AlphaFold Database predicted protein structures, July 2021 to September 2025. Predicted counts, not lab measurements.">${svg}<script type="application/json" class="helps-data">${jsonForScript({ points })}</script></figure>`;
}

function chartFrame(size: 360 | 720, right: number): { width: number; height: number; left: number; right: number; top: number; bottom: number } {
  return {
    width: size,
    height: size === 720 ? 260 : 240,
    left: size === 720 ? 52 : 44,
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

function stepPath(
  points: readonly AlphaPoint[],
  xOf: (date: string) => number,
  yOf: (value: number) => number,
  baseline: number,
): string {
  if (points.length === 0) return "";
  const first = points[0]!;
  const commands = [`M${xOf(first.date).toFixed(1)},${baseline.toFixed(1)}`, `L${xOf(first.date).toFixed(1)},${yOf(first.value).toFixed(1)}`];
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1]!;
    const point = points[index]!;
    commands.push(`L${xOf(point.date).toFixed(1)},${yOf(prev.value).toFixed(1)}`);
    commands.push(`L${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`);
  }
  const last = points.at(-1)!;
  commands.push(`L${(xOf(last.date)).toFixed(1)},${baseline.toFixed(1)} Z`);
  const line = points.map((point, index) => {
    if (index === 0) return `M${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`;
    const prev = points[index - 1]!;
    return `L${xOf(point.date).toFixed(1)},${yOf(prev.value).toFixed(1)} L${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`;
  }).join(" ");
  return `<path d="${commands.join(" ")}" fill="${LINE_1}" fill-opacity="0.16" stroke="none"/><path d="${line}" fill="none" stroke="${LINE_1}" stroke-width="2.4" stroke-linejoin="round"/>`;
}

function xYears(
  minDate: string,
  maxDate: string,
  xOf: (date: string) => number,
  frame: { height: number; bottom: number },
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
  return ticks.map((tick) => `<line class="x-tick" x1="${tick.x.toFixed(1)}" y1="${axisY.toFixed(1)}" x2="${tick.x.toFixed(1)}" y2="${(axisY + 5).toFixed(1)}" stroke="${GRID}"/><text class="x-label" x="${tick.x.toFixed(1)}" y="${(axisY + 16).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="12" font-family="${FONT}">${tick.label}</text>`).join("");
}

function legend(items: { label: string; color: string; dash: string; dots: boolean; bar?: boolean; hatch?: boolean; area?: boolean }[]): string {
  const rows = items.map((item) => {
    let swatch: string;
    if (item.hatch) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><defs><pattern id="lg-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#e2e8f0"/><line x1="0" y1="0" x2="0" y2="4" stroke="${item.color}" stroke-width="1.4"/></pattern></defs><rect x="1" y="2" width="26" height="8" fill="url(#lg-hatch)" stroke="${item.color}" stroke-width="1.2" stroke-dasharray="3 2"/></svg>`;
    } else if (item.bar) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><rect x="1" y="2" width="26" height="8" fill="${item.color}"/></svg>`;
    } else if (item.area) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><rect x="1" y="2" width="26" height="8" fill="${item.color}" fill-opacity="0.2" stroke="${item.color}" stroke-width="2"/></svg>`;
    } else if (item.dots) {
      swatch = `<svg class="legend-swatch" width="28" height="12" aria-hidden="true" focusable="false"><line x1="1" y1="6" x2="27" y2="6" stroke="${item.color}" stroke-width="2.5" stroke-dasharray="${item.dash}"/><circle cx="14" cy="6" r="2.6" fill="${PAPER}" stroke="${item.color}" stroke-width="1.4"/></svg>`;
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

function formatMonthYear(date: string): string {
  const month = MONTHS[Number(date.slice(5, 7)) - 1] ?? date;
  return `${month} ${date.slice(0, 4)}`;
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
