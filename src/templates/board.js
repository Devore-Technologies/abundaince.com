(() => {
  const board = document.querySelector(".price-board");
  if (!board) return;
  const search = board.querySelector("#board-search");
  const filterPills = [...board.querySelectorAll(".board-pill")];
  const filterSelect = board.querySelector("#board-filter");
  const rangePills = [...board.querySelectorAll(".range-pill")];
  const rows = [...board.querySelectorAll(".ticker")];
  const tickers = board.querySelector(".tickers");
  const rangeLabel = board.querySelector(".board-range-label");
  const sortSelect = board.querySelector("#board-sort");
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const FONT = "ui-sans-serif, system-ui, \"Segoe UI\", sans-serif";
  const INK = "var(--ink)";
  const MUTED = "var(--muted)";
  const GRID = "var(--grid)";
  const CPI = "var(--cpi-line)";
  const UP = "var(--scarcity)";
  const DOWN = "var(--abundance)";
  const UP_SOFT = "var(--scarcity-soft)";
  const DOWN_SOFT = "var(--abundance-soft)";
  const EVENT = "var(--muted)";
  const ZERO = "var(--muted)";
  const EVENT_TOP = 44;
  const EVENT_FONT = 11;
  const EVENT_EM = 0.62;
  const EVENT_MIN_GAP = 8;
  const EVENT_TIER_GAP = 16;
  let data = null;
  let range = "2020";
  let view = "total";
  let sort = "increase";
  let pending = null;
  let raf = 0;

  function parseRange(value) {
    return value === "1y" || value === "chatgpt" || value === "2020" || value === "max" ? value : "2020";
  }

  function parseView(value) {
    return value === "yearly" ? "yearly" : "total";
  }

  function parseSort(value) {
    return value === "drop" || value === "move" || value === "az" ? value : "increase";
  }

  function sortablePercent(value) {
    if (value == null || value === "") return null;
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function compareBoardSort(left, right, mode) {
    if (mode === "az") {
      const names = left.name.localeCompare(right.name, "en");
      if (names !== 0) return names;
    }
    const leftPercent = sortablePercent(left.percent);
    const rightPercent = sortablePercent(right.percent);
    const leftOk = leftPercent !== null;
    const rightOk = rightPercent !== null;
    if (leftOk !== rightOk) return leftOk ? -1 : 1;
    if (leftOk && rightOk && mode !== "az") {
      const delta = mode === "increase"
        ? rightPercent - leftPercent
        : mode === "drop"
          ? leftPercent - rightPercent
          : Math.abs(rightPercent) - Math.abs(leftPercent);
      if (delta !== 0) return delta;
    }
    return left.name.localeCompare(right.name, "en");
  }

  function rowSortKey(node) {
    return {
      name: node.getAttribute("data-label") || node.querySelector(".ticker-name")?.textContent.trim() || "",
      percent: sortablePercent(node.getAttribute("data-change")),
    };
  }

  function sortRows() {
    if (!tickers) return;
    const ordered = [...rows].sort((left, right) => compareBoardSort(rowSortKey(left), rowSortKey(right), sort));
    for (const node of ordered) tickers.appendChild(node);
  }

  function sortAria() {
    if (sort === "drop") return "Percent change, biggest drop first. Activate for biggest increase";
    return "Percent change, biggest increase first. Activate for biggest drop";
  }

  function syncSortUi() {
    if (sortSelect && "value" in sortSelect) sortSelect.value = sort;
    if (rangeLabel) rangeLabel.setAttribute("aria-label", sortAria());
  }

  function addMonths(date, count) {
    const index = Number(date.slice(0, 4)) * 12 + (Number(date.slice(5, 7)) - 1) + count;
    const year = Math.floor(index / 12);
    const month = ((index % 12) + 12) % 12;
    return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${date.slice(8, 10)}`;
  }

  function rangeFrom(latest) {
    if (range === "1y") return addMonths(`${latest.slice(0, 7)}-01`, -12);
    if (range === "chatgpt") return "2022-11-01";
    if (range === "2020") return "2020-01-01";
    return undefined;
  }

  function rangeHeader() {
    if (range === "1y") return "LAST 12 MONTHS";
    if (range === "chatgpt") return "SINCE NOV 2022";
    if (range === "2020") return "SINCE JAN 2020";
    return "SINCE FIRST READING";
  }

  function shortWhen(date) {
    return `${MONTHS[Number(date.slice(5, 7)) - 1] || date} ${date.slice(0, 4)}`;
  }

  function formatMag(value) {
    return `${(Math.round(Math.abs(value) * 10) / 10).toFixed(1)}%`;
  }

  function signed(value) {
    return `${value < 0 ? "−" : "+"}${formatMag(value)}`;
  }

  function money(value) {
    const sign = value < 0 ? "−" : "";
    const abs = Math.abs(value);
    if (abs >= 100) return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
    const cents = Math.round(abs * 100) / 100;
    if (Number.isInteger(cents)) return `${sign}$${cents.toFixed(0)}`;
    return `${sign}$${cents.toFixed(2)}`;
  }

  function priceText(value, row) {
    if (row.index) {
      const rounded = Math.round(value * 100) / 100;
      const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
      return `${text} on the price index`;
    }
    const unit = row.unit || "";
    return unit ? `${money(value)}${unit}` : money(value);
  }

  function phrasePrice(value, row) {
    if (row.index) return "";
    const phrase = row.phrase;
    return phrase ? `${money(value)} ${phrase}` : money(value);
  }

  function basePoint(points, from, frequency) {
    const numbered = points.filter((point) => point.value !== null && Number.isFinite(point.value));
    if (!from) return numbered[0] || null;
    const month = from.slice(0, 7);
    if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") {
      const inMonth = numbered.filter((point) => point.date.startsWith(month));
      if (inMonth.length) return inMonth[inMonth.length - 1];
    } else {
      const exact = numbered.find((point) => point.date === from);
      if (exact) return exact;
    }
    return numbered.find((point) => point.date >= from) || null;
  }

  function lastPoint(points) {
    return points.filter((point) => point.value !== null && Number.isFinite(point.value)).at(-1) || null;
  }

  function pointInMonth(points, date) {
    const month = date.slice(0, 7);
    return points.filter((point) => point.value !== null && Number.isFinite(point.value) && point.date.startsWith(month)).at(-1) || null;
  }

  function alignedCpiPercent(cpiPoints, startDate, endDate, itemPoints) {
    const candidates = (itemPoints && itemPoints.length ? itemPoints : [{ date: endDate, value: 1 }])
      .filter((point) => point.value !== null && point.date >= startDate && point.date <= endDate);
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const at = candidates[index];
      const base = pointInMonth(cpiPoints, startDate);
      const end = pointInMonth(cpiPoints, at.date);
      if (!base || !end || !base.value) continue;
      return (end.value / base.value - 1) * 100;
    }
    return null;
  }

  function eventLabelWidth(label) {
    return Math.max(label.length * EVENT_FONT * EVENT_EM, 24);
  }

  function abbreviateEvent(label) {
    if (label.startsWith("ChatGPT")) return "GPT '22";
    if (label.startsWith("COVID")) return "COVID";
    const cut = label.replace(/\s+'?\d{2}$/, "").trim();
    return cut && cut !== label ? cut : label;
  }

  function placeEventLabels(events, xOf, frame, minDate, maxDate) {
    const plotRight = frame.width - frame.right;
    const visible = (events || [])
      .filter((event) => event.date >= minDate && event.date <= maxDate)
      .map((event) => ({ ...event, x: xOf(event.date) }))
      .filter((event) => event.x >= frame.left - 1 && event.x <= plotRight + 1)
      .sort((left, right) => left.x - right.x);
    const occupied = [];
    const placed = [];
    const lowerY = frame.top - 6;
    const upperY = frame.top - 6 - EVENT_TIER_GAP;
    const boxFor = (x, label, anchor) => {
      const width = eventLabelWidth(label);
      if (anchor === "start") return { left: x, right: x + width };
      if (anchor === "end") return { left: x - width, right: x };
      return { left: x - width / 2, right: x + width / 2 };
    };
    const taken = (box, tier) => occupied.some((other) => other.tier === tier && box.left < other.right + EVENT_MIN_GAP && other.left < box.right + EVENT_MIN_GAP);
    for (const event of visible) {
      const anchor = event.x < frame.left + 36 ? "start" : event.x > plotRight - 36 ? "end" : "middle";
      const candidates = [event.label, abbreviateEvent(event.label)].filter((label, index, list) => list.indexOf(label) === index);
      let chosen = null;
      for (const label of candidates) {
        for (const tier of [1, 0]) {
          const box = boxFor(event.x, label, anchor);
          if (taken(box, tier)) continue;
          chosen = { x: event.x, y: tier === 1 ? lowerY : upperY, label, anchor, tier, hidden: false };
          occupied.push({ ...box, tier });
          break;
        }
        if (chosen) break;
      }
      placed.push(chosen || { x: event.x, y: lowerY, label: "", anchor, tier: 1, hidden: true });
    }
    return placed;
  }

  function lastInYear(points, year) {
    return points.filter((point) => point.value !== null && point.date.startsWith(`${year}-`)).at(-1) || null;
  }

  function yearlyBars(points, from, latest) {
    const numbered = points.filter((point) => point.value !== null && Number.isFinite(point.value));
    if (numbered.length < 2) return [];
    const currentYear = Number(latest.slice(0, 4));
    const currentMonth = Number(latest.slice(5, 7));
    const startYear = from ? Number(from.slice(0, 4)) : Number(numbered[0].date.slice(0, 4));
    const bars = [];
    for (let year = startYear; year <= currentYear; year += 1) {
      const prev = lastInYear(numbered, year - 1);
      const curr = lastInYear(numbered, year);
      if (!prev || !curr || curr.date <= prev.date || prev.value === 0) continue;
      const completeDec = prev.date.startsWith(`${year - 1}-12`) && curr.date.startsWith(`${year}-12`);
      const partial = !completeDec || (year === currentYear && currentMonth < 12);
      bars.push({
        year,
        label: partial ? `${year} YTD (partial)` : String(year),
        shortLabel: String(year),
        partial,
        percent: (curr.value / prev.value - 1) * 100,
      });
    }
    return bars;
  }

  function dayNumber(date) {
    return Math.floor(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86400000);
  }

  function escapeXml(value) {
    return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  }

  function niceTicks(min, max) {
    const span = max - min || 1;
    const raw = span / 3;
    const power = 10 ** Math.floor(Math.log10(raw));
    const fraction = raw / power;
    const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
    const ticks = [];
    for (let value = Math.ceil((min - step * 1e-6) / step) * step; value <= max + step * 1e-6; value += step) {
      ticks.push(Math.round(value / step) * step);
    }
    return ticks.length ? ticks : [min, max];
  }

  const MIN_X_LABEL_GAP = 44;

  function monthIndex(date) {
    return Number(date.slice(0, 4)) * 12 + (Number(date.slice(5, 7)) - 1);
  }

  function yearLabels(minDate, maxDate, xOf) {
    const start = Number(minDate.slice(0, 4));
    const end = Number(maxDate.slice(0, 4));
    const labels = [];
    for (let year = start; year <= end; year += 1) {
      const january = `${year}-01-01`;
      if (january >= minDate && january <= maxDate) labels.push({ date: january, label: String(year) });
      else if (year === start && monthIndex(`${year + 1}-01-01`) - monthIndex(minDate) > 3) {
        labels.push({ date: minDate, label: String(year) });
      } else if (year === end && labels.at(-1)?.label !== String(year)) {
        labels.push({ date: maxDate, label: String(year) });
      }
    }
    const spaced = [];
    for (const tick of labels) {
      const x = xOf(tick.date);
      const prev = spaced.at(-1);
      if (prev && Math.abs(x - prev.x) < MIN_X_LABEL_GAP) continue;
      spaced.push({ ...tick, x });
    }
    const last = labels.at(-1);
    if (last && spaced.at(-1)?.date !== last.date) {
      const x = xOf(last.date);
      while (spaced.length && Math.abs(x - spaced.at(-1).x) < MIN_X_LABEL_GAP) spaced.pop();
      if (!spaced.length || Math.abs(x - spaced.at(-1).x) >= MIN_X_LABEL_GAP) spaced.push({ ...last, x });
    }
    return spaced;
  }

  function sparkline(points, from, color) {
    const width = 160;
    const height = 36;
    const windowed = points.filter((point) => !from || point.date >= from);
    const numbered = windowed.filter((point) => point.value !== null);
    if (!numbered.length) return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true"></svg>`;
    const values = numbered.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || Math.abs(max) || 1;
    const t0 = dayNumber(numbered[0].date);
    const t1 = dayNumber(numbered[numbered.length - 1].date);
    const xOf = (date) => 2 + ((dayNumber(date) - t0) / (t1 === t0 ? 1 : t1 - t0)) * (width - 4);
    const yOf = (value) => 3 + ((max - value) / span) * (height - 6);
    const commands = numbered.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
    return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true"><path d="${commands}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }

  function lineChart(itemPoints, cpiPoints, from, size, events, name, frequency) {
    const itemBase = basePoint(itemPoints, from, frequency);
    const cpiBase = itemBase
      ? (pointInMonth(cpiPoints, itemBase.date) || basePoint(cpiPoints, itemBase.date, "monthly"))
      : (from ? pointInMonth(cpiPoints, from) : null) || basePoint(cpiPoints, from, "monthly");
    const width = size;
    const height = size === 720 ? 340 : 248;
    const left = size === 720 ? 56 : 48;
    const right = 102;
    const visibleEvents = events || [];
    const top = visibleEvents.length ? EVENT_TOP : 28;
    const bottom = 46;
    if (!itemBase || !cpiBase) {
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"></svg>`, points: [] };
    }
    const itemSeries = itemPoints.filter((point) => point.date >= itemBase.date).map((point) => ({
      date: point.date,
      raw: point.value,
      value: point.value === null ? null : (point.value / itemBase.value - 1) * 100,
    }));
    const cpiSeries = cpiPoints.filter((point) => point.date >= cpiBase.date).map((point) => ({
      date: point.date,
      value: point.value === null ? null : (point.value / cpiBase.value - 1) * 100,
    }));
    const dates = [...itemSeries, ...cpiSeries].map((point) => point.date);
    if (from) dates.push(from);
    const last = lastPoint(itemPoints);
    if (last) dates.push(last.date);
    const xMin = Math.min(...dates.map(dayNumber));
    const xMax = Math.max(...dates.map(dayNumber));
    const values = [...itemSeries, ...cpiSeries].flatMap((point) => (point.value === null ? [] : [point.value]));
    values.push(0);
    let yMin = Math.min(...values);
    let yMax = Math.max(...values);
    if (yMin === yMax) {
      yMin -= 1;
      yMax += 1;
    }
    const pad = (yMax - yMin) * 0.08;
    yMin -= pad;
    yMax += pad;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const xOf = (date) => (xMax === xMin ? left + plotWidth / 2 : left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
    const yOf = (value) => top + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const ticks = niceTicks(yMin, yMax);
    const grid = ticks.map((tick) => {
      const y = yOf(tick);
      const label = `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`;
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(label)}</text>`;
    }).join("");
    const pathOf = (series) => {
      const numbered = series.filter((point) => point.value !== null);
      if (!numbered.length) return "";
      const commands = numbered.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
      return commands;
    };
    const itemEnd = itemSeries.filter((point) => point.value !== null).at(-1);
    const color = itemEnd && itemEnd.value < 0 ? DOWN : UP;
    const itemPath = pathOf(itemSeries);
    const cpiPath = pathOf(cpiSeries);
    const itemLast = itemSeries.filter((point) => point.value !== null).at(-1);
    const cpiLast = cpiSeries.filter((point) => point.value !== null).at(-1);
    const labels = [
      itemLast ? `<text class="line-label" x="${(width - right + 6).toFixed(1)}" y="${(yOf(itemLast.value) + 4).toFixed(1)}" fill="${color}" font-size="12" font-family="${FONT}">${escapeXml(name)}</text>` : "",
      cpiLast ? `<text class="line-label" x="${(width - right + 6).toFixed(1)}" y="${(yOf(cpiLast.value) + 4).toFixed(1)}" fill="${CPI}" font-size="12" font-family="${FONT}">Official CPI</text>` : "",
    ].join("");
    const axisY = height - bottom;
    const xTicks = yearLabels([...dates].sort()[0], [...dates].sort().at(-1), xOf).map((tick) => (
      `<line class="x-tick" x1="${xOf(tick.date).toFixed(1)}" y1="${axisY.toFixed(1)}" x2="${xOf(tick.date).toFixed(1)}" y2="${(axisY + 5).toFixed(1)}" stroke="${GRID}"/><text class="x-label" x="${xOf(tick.date).toFixed(1)}" y="${(axisY + 16).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(tick.label)}</text>`
    )).join("");
    const minDate = [...dates].sort()[0];
    const maxDate = [...dates].sort().at(-1);
    const eventMarks = placeEventLabels(visibleEvents, xOf, { width, left, right, top }, minDate, maxDate).map((item) => {
      const mark = `<line class="event-mark" x1="${item.x.toFixed(1)}" y1="${top}" x2="${item.x.toFixed(1)}" y2="${axisY}" stroke="${EVENT}" stroke-width="1.25" stroke-dasharray="2 5" pointer-events="none"/>`;
      if (item.hidden || !item.label) return mark;
      const leader = item.y + 2 < top
        ? `<line class="event-leader" x1="${item.x.toFixed(1)}" y1="${(item.y + 2).toFixed(1)}" x2="${item.x.toFixed(1)}" y2="${top}" stroke="${EVENT}" stroke-width="1" pointer-events="none"/>`
        : "";
      return `${mark}${leader}<text class="event-label" x="${item.x.toFixed(1)}" y="${item.y.toFixed(1)}" text-anchor="${item.anchor}" fill="${EVENT}" font-size="11" font-weight="700" font-family="${FONT}">${escapeXml(item.label)}</text>`;
    }).join("");
    const zero = yMin < 0 && yMax > 0 ? `<line class="zero" x1="${left}" y1="${yOf(0).toFixed(1)}" x2="${width - right}" y2="${yOf(0).toFixed(1)}" stroke="${MUTED}" stroke-width="1.25" stroke-dasharray="3 4"/>` : "";
    const points = itemSeries.filter((point) => point.value !== null).map((point) => {
      const cpi = cpiSeries.find((row) => row.date.slice(0, 7) === point.date.slice(0, 7));
      return {
        date: point.date,
        raw: point.raw,
        value: point.value,
        cpi: cpi && cpi.value !== null ? cpi.value : null,
        x: xOf(point.date),
        y: yOf(point.value),
      };
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" data-plot-top="${top}" data-plot-bottom="${axisY}"><line class="y-axis" x1="${left}" y1="${top}" x2="${left}" y2="${axisY}" stroke="${GRID}"/><line class="x-axis" x1="${left}" y1="${axisY}" x2="${width - right}" y2="${axisY}" stroke="${GRID}"/>${grid}${zero}${eventMarks}<path d="${itemPath}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="${cpiPath}" fill="none" stroke="${CPI}" stroke-width="1.25" stroke-dasharray="6 4" stroke-linejoin="round"/>${labels}${xTicks}</svg>`;
    return { svg, points, color, plotTop: top, plotBottom: axisY };
  }

  function yearlyChart(bars, size, key) {
    const width = size;
    const height = size === 720 ? 340 : 248;
    const left = size === 720 ? 56 : 48;
    const right = 16;
    const top = 28;
    const bottom = 58;
    const hatchId = `yoy-hatch-${key}-${size}`;
    const partialId = `yoy-partial-${key}-${size}`;
    if (!bars.length) {
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="120" viewBox="0 0 ${width} 120"><text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published yearly change</text></svg>`, points: [] };
    }
    const values = bars.map((bar) => bar.percent);
    let yMin = Math.min(0, ...values);
    let yMax = Math.max(0, ...values);
    const pad = (yMax - yMin || 1) * 0.12;
    yMin -= pad;
    yMax += pad;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const yOf = (value) => top + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const zeroY = yOf(0);
    const slot = plotWidth / bars.length;
    const barWidth = Math.min(36, Math.max(10, slot * 0.55));
    const defs = `<defs><pattern id="${hatchId}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${DOWN_SOFT}"/><line x1="0" y1="0" x2="0" y2="6" stroke="${DOWN}" stroke-width="2"/></pattern><pattern id="${partialId}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="var(--grid)"/><line x1="0" y1="0" x2="6" y2="6" stroke="${MUTED}" stroke-width="1.25"/></pattern></defs>`;
    const grid = niceTicks(yMin, yMax).map((tick) => {
      const y = yOf(tick);
      const label = `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`;
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(label)}</text>`;
    }).join("");
    const points = [];
    const columns = bars.map((bar, index) => {
      const cx = left + slot * index + slot / 2;
      const y = yOf(bar.percent);
      const up = bar.percent >= 0;
      const rectY = up ? y : zeroY;
      const rectH = Math.max(1.5, Math.abs(y - zeroY));
      const fill = bar.partial ? `url(#${partialId})` : up ? UP : `url(#${hatchId})`;
      const stroke = bar.partial ? MUTED : up ? UP : DOWN;
      const dash = bar.partial ? ` stroke-dasharray="3 2"` : "";
      const label = `${up ? "+" : "−"}${Math.abs(bar.percent).toFixed(1)}%`;
      const labelY = up ? y - 6 : y + 14;
      const yearY = height - bottom + 16;
      const extra = bar.partial ? `<text class="x-label" x="${cx.toFixed(1)}" y="${(yearY + 12).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="10" font-family="${FONT}">(partial)</text>` : "";
      points.push({ date: `${bar.year}-12-01`, value: bar.percent, raw: bar.percent, cpi: null, x: cx, y, label: bar.label });
      return `<rect class="yoy-bar${bar.partial ? " partial" : up ? " up" : " down"}" x="${(cx - barWidth / 2).toFixed(1)}" y="${rectY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${rectH.toFixed(1)}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.5"${dash}/><text class="yoy-value" x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="${up ? UP : DOWN}" font-size="11" font-weight="700" font-family="${FONT}">${escapeXml(label)}</text><text class="x-label" x="${cx.toFixed(1)}" y="${yearY.toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(bar.shortLabel)}</text>${extra}`;
    }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" data-plot-top="${top}" data-plot-bottom="${height - bottom}">${defs}<line class="y-axis" x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}" stroke="${GRID}"/><line class="x-axis" x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}" stroke="${GRID}"/>${grid}<line class="zero" x1="${left}" y1="${zeroY.toFixed(1)}" x2="${width - right}" y2="${zeroY.toFixed(1)}" stroke="${ZERO}" stroke-width="1.5"/>${columns}</svg>`;
    return { svg, points, plotTop: top, plotBottom: height - bottom };
  }

  function rowMeta(node) {
    const id = node.getAttribute("data-id");
    const packed = data && data.rows.find((row) => row.id === id);
    if (!packed) return null;
    return {
      ...packed,
      index: packed.index,
      node,
    };
  }

  function readout(row, point, cpiPercent, startDate) {
    if (view === "yearly") {
      const label = point.label || shortWhen(point.date);
      return `${escapeXml(label)} · ${escapeXml(signed(point.value))} from a year earlier`;
    }
    const when = shortWhen(point.date);
    const price = priceText(point.raw, row);
    const arrow = point.value < 0 ? "▼" : "▲";
    const change = `${arrow} ${signed(point.value)} since ${shortWhen(startDate)}`;
    const cpi = cpiPercent === null || cpiPercent === undefined || !Number.isFinite(cpiPercent)
      ? "CPI no published value"
      : `CPI ${signed(cpiPercent)}`;
    return `${escapeXml(when)} · ${escapeXml(price)} · ${escapeXml(change)} · <span class="board-readout-cpi">${escapeXml(cpi)}</span>`;
  }

  function applyRow(node) {
    const row = rowMeta(node);
    if (!row) return;
    const from = rangeFrom(data.latest);
    const itemBase = basePoint(row.points, from, row.frequency);
    const end = lastPoint(row.points);
    const pill = node.querySelector(".change-pill");
    const spark = node.querySelector(".ticker-spark");
    const headline = node.querySelector(".drawer-headline");
    const compare = node.querySelector(".drawer-compare");
    const note = node.querySelector(".drawer-note");
    const readoutNode = node.querySelector(".board-readout");
    const legend = node.querySelector(".board-legend");
    if (!itemBase || !end || itemBase.value === 0) {
      node.removeAttribute("data-change");
      return;
    }
    const percent = (end.value / itemBase.value - 1) * 100;
    if (Number.isFinite(percent)) node.setAttribute("data-change", String(percent));
    else node.removeAttribute("data-change");
    const cheaper = percent < 0;
    const tone = cheaper ? "cheaper" : "pricier";
    const arrow = cheaper ? "▼" : "▲";
    node.setAttribute("data-tone", tone);
    if (pill) {
      pill.className = `change-pill ${tone}`;
      pill.innerHTML = `<span aria-hidden="true">${arrow}</span> ${signed(percent)}`;
    }
    if (spark) spark.innerHTML = sparkline(row.points, from || itemBase.date, cheaper ? DOWN : UP);
    const cpiPercent = alignedCpiPercent(data.cpi, itemBase.date, end.date, row.points);
    const priceBit = row.index ? "price index, " : `${priceText(end.value, row)}, `;
    if (headline) headline.textContent = `${row.name}: ${priceBit}${arrow} ${signed(percent)}`;
    const startBit = row.index ? `since ${shortWhen(itemBase.date)}` : `from ${phrasePrice(itemBase.value, row) || money(itemBase.value)} in ${shortWhen(itemBase.date)}`;
    const cpiBit = cpiPercent === null ? "compared with official CPI." : `compared with ${cpiPercent < 0 ? "▼" : "▲"} ${signed(cpiPercent)} for official CPI.`;
    if (compare) compare.textContent = `${cheaper ? "Down" : "Up"} ${startBit}, ${cpiBit}`;
    const starts = from && itemBase.date.slice(0, 7) > from.slice(0, 7) ? `Data starts ${shortWhen(itemBase.date)}` : "";
    if (note) {
      note.textContent = starts;
      note.hidden = !starts;
    }
    const events = (data.events || []).filter((event) => (!from || event.date >= from) && event.date <= data.latest);
    const figures = [...node.querySelectorAll("figure.board-chart")];
    const store = [];
    for (const figure of figures) {
      const size = figure.classList.contains("size-720") ? 720 : 360;
      if (view === "yearly") {
        const bars = yearlyBars(row.points, from, data.latest);
        const drawn = yearlyChart(bars, size, row.id);
        const svg = figure.querySelector("svg");
        if (svg) svg.outerHTML = drawn.svg;
        figure.dataset.kind = "yearly";
        store.push(drawn.points);
        if (legend) legend.innerHTML = `<ul class="chart-legend" aria-label="Chart legend"><li><svg class="legend-swatch" width="28" height="12" aria-hidden="true"><rect x="2" y="2" width="24" height="8" fill="${UP}"/></svg><span>Up from a year earlier</span></li><li><svg class="legend-swatch" width="28" height="12" aria-hidden="true"><rect x="2" y="2" width="24" height="8" fill="${DOWN}"/></svg><span>Down from a year earlier</span></li></ul>`;
      } else {
        const drawn = lineChart(row.points, data.cpi, from, size, events, row.name, row.frequency);
        const svg = figure.querySelector("svg");
        if (svg) svg.outerHTML = drawn.svg;
        figure.dataset.kind = "total";
        store.push(drawn.points);
        if (legend) {
          legend.innerHTML = `<ul class="chart-legend" aria-label="Chart legend"><li><svg class="legend-swatch" width="28" height="12" aria-hidden="true"><line x1="1" y1="6" x2="27" y2="6" stroke="${drawn.color}" stroke-width="2.5"/></svg><span>${escapeXml(row.name)}</span></li><li><svg class="legend-swatch" width="28" height="12" aria-hidden="true"><line x1="1" y1="6" x2="27" y2="6" stroke="${CPI}" stroke-width="2.5" stroke-dasharray="6 4"/></svg><span>Official CPI</span></li></ul>`;
        }
      }
    }
    const visible = figures.find((figure) => figure.offsetParent !== null) || figures[0];
    const slot = Math.max(0, figures.indexOf(visible));
    node._boardPoints = store[slot] || store[0] || [];
    node._boardStart = itemBase.date;
    const lastScrub = node._boardPoints.at(-1);
    if (readoutNode && lastScrub) readoutNode.innerHTML = readout(row, lastScrub, cpiPercent, itemBase.date);
  }

  function applyAll() {
    if (!data) return;
    if (rangeLabel) rangeLabel.textContent = rangeHeader();
    for (const pill of rangePills) pill.setAttribute("aria-pressed", pill.getAttribute("data-range") === range ? "true" : "false");
    for (const node of rows) {
      const pills = [...node.querySelectorAll(".view-pill")];
      for (const pill of pills) pill.setAttribute("aria-pressed", pill.getAttribute("data-view") === view ? "true" : "false");
      applyRow(node);
    }
    sortRows();
    applyFilter();
    syncSortUi();
  }

  function writeUrl() {
    const url = new URL(location.href);
    url.searchParams.set("range", range);
    if (view === "yearly") url.searchParams.set("view", "yearly");
    else url.searchParams.delete("view");
    if (sort === "increase") url.searchParams.delete("sort");
    else url.searchParams.set("sort", sort);
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    range = parseRange(params.get("range"));
    view = parseView(params.get("view"));
    sort = parseSort(params.get("sort"));
  }

  function activeFilter() {
    if (filterSelect && filterSelect.offsetParent !== null && "value" in filterSelect) {
      return String(filterSelect.value) || "all";
    }
    const pressed = filterPills.find((pill) => pill.getAttribute("aria-pressed") === "true");
    return pressed ? pressed.getAttribute("data-filter") || "all" : "all";
  }

  function syncFilterUi(filter) {
    if (filterSelect && "value" in filterSelect) filterSelect.value = filter;
    for (const pill of filterPills) {
      pill.setAttribute("aria-pressed", pill.getAttribute("data-filter") === filter ? "true" : "false");
    }
  }

  function applyFilter() {
    const query = (search && "value" in search ? String(search.value) : "").trim().toLowerCase();
    const filter = activeFilter();
    syncFilterUi(filter);
    for (const row of rows) {
      const name = row.getAttribute("data-name") || "";
      const group = row.getAttribute("data-group") || "";
      const matchesQuery = !query || name.includes(query);
      const matchesFilter = filter === "all"
        || (filter === "wallet" && group === "household")
        || (filter === "housing" && group === "housing")
        || (filter === "ai" && group === "ai");
      row.hidden = !(matchesQuery && matchesFilter);
    }
  }

  function nearestPoint(points, x) {
    let best = -1;
    let bestDist = Infinity;
    for (let index = 0; index < points.length; index += 1) {
      const dist = Math.abs(points[index].x - x);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    }
    return best;
  }

  function svgPoint(svg, clientX) {
    const rect = svg.getBoundingClientRect();
    const box = svg.viewBox.baseVal;
    const width = box && box.width ? box.width : rect.width;
    if (!rect.width) return 0;
    return ((clientX - rect.left) / rect.width) * width;
  }

  function showScrub(node, index) {
    const row = rowMeta(node);
    const points = node._boardPoints || [];
    const point = points[index];
    const readoutNode = node.querySelector(".board-readout");
    const cross = node.querySelector(".board-crosshair");
    const figure = [...node.querySelectorAll("figure.board-chart")].find((item) => item.offsetParent !== null) || node.querySelector("figure.board-chart");
    const svg = figure && figure.querySelector("svg");
    if (!row || !point || !readoutNode || !svg) return;
    readoutNode.innerHTML = readout(row, point, point.cpi, node._boardStart);
    if (cross) {
      const rect = svg.getBoundingClientRect();
      const host = (cross.parentElement || node.querySelector(".chart-sizes")).getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      const scaleX = rect.width / (box && box.width ? box.width : rect.width);
      const scaleY = rect.height / (box && box.height ? box.height : rect.height);
      const plotTop = Number(svg.getAttribute("data-plot-top"));
      const plotBottom = Number(svg.getAttribute("data-plot-bottom"));
      const top = Number.isFinite(plotTop) ? plotTop : 0;
      const bottom = Number.isFinite(plotBottom) ? plotBottom : (box && box.height ? box.height : 0);
      const px = rect.left + point.x * scaleX - host.left;
      cross.hidden = false;
      cross.style.top = `${(rect.top - host.top + top * scaleY).toFixed(1)}px`;
      cross.style.height = `${Math.max(0, (bottom - top) * scaleY).toFixed(1)}px`;
      cross.style.transform = `translate3d(${px.toFixed(1)}px,0,0)`;
    }
  }

  function clearScrub(node) {
    const points = node._boardPoints || [];
    const last = points.at(-1);
    const readoutNode = node.querySelector(".board-readout");
    const cross = node.querySelector(".board-crosshair");
    const row = rowMeta(node);
    if (row && last && readoutNode) readoutNode.innerHTML = readout(row, last, last.cpi, node._boardStart);
    if (cross) {
      cross.hidden = true;
      cross.style.transform = "translate3d(-999px,0,0)";
    }
  }

  function bindPlot(node) {
    const plot = node.querySelector(".board-plot");
    if (!plot || plot.dataset.bound) return;
    plot.dataset.bound = "true";
    plot.addEventListener("pointermove", (event) => {
      pending = { node, clientX: event.clientX, type: event.pointerType };
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          const figure = [...pending.node.querySelectorAll("figure.board-chart")].find((item) => item.offsetParent !== null) || pending.node.querySelector("figure.board-chart");
          const svg = figure && figure.querySelector("svg");
          const points = pending.node._boardPoints || [];
          if (!svg || !points.length) return;
          const x = svgPoint(svg, pending.clientX);
          const index = nearestPoint(points, x);
          if (index >= 0) showScrub(pending.node, index);
        });
      }
    });
    plot.addEventListener("pointerleave", () => {
      pending = null;
      clearScrub(node);
    });
    plot.addEventListener("pointerup", () => {
      pending = null;
      clearScrub(node);
    });
    plot.addEventListener("keydown", (event) => {
      const points = node._boardPoints || [];
      if (!points.length) return;
      if (!["ArrowRight", "ArrowLeft", "Home", "End", "Escape"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Escape") {
        clearScrub(node);
        return;
      }
      const current = node._scrubIndex == null ? points.length - 1 : node._scrubIndex;
      let index = current;
      if (event.key === "Home") index = 0;
      else if (event.key === "End") index = points.length - 1;
      else if (event.key === "ArrowRight") index = Math.min(points.length - 1, current + 1);
      else index = Math.max(0, current - 1);
      node._scrubIndex = index;
      showScrub(node, index);
    });
  }

  function resortVisible() {
    sortRows();
    applyFilter();
    syncSortUi();
  }

  if (search) search.addEventListener("input", resortVisible);
  for (const pill of filterPills) {
    pill.addEventListener("click", () => {
      syncFilterUi(pill.getAttribute("data-filter") || "all");
      resortVisible();
    });
  }
  if (filterSelect) {
    filterSelect.addEventListener("change", () => {
      syncFilterUi(String(filterSelect.value) || "all");
      resortVisible();
    });
  }
  if (sortSelect) {
    sortSelect.addEventListener("change", () => {
      sort = parseSort(sortSelect.value);
      writeUrl();
      resortVisible();
    });
  }
  if (rangeLabel) {
    rangeLabel.addEventListener("click", () => {
      sort = sort === "increase" ? "drop" : "increase";
      writeUrl();
      resortVisible();
    });
  }
  for (const pill of rangePills) {
    pill.addEventListener("click", () => {
      range = parseRange(pill.getAttribute("data-range"));
      writeUrl();
      applyAll();
    });
  }
  board.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const viewPill = target.closest(".view-pill");
    if (viewPill) {
      view = parseView(viewPill.getAttribute("data-view"));
      writeUrl();
      applyAll();
      return;
    }
    if (target.closest("a, .chart, .chart-legend, .range-pill, .view-pill, .board-plot, .board-readout, .board-sort, .board-range-label")) return;
    const button = target.closest(".ticker-toggle");
    if (!button) return;
    const controls = button.getAttribute("aria-controls");
    const drawer = controls ? document.getElementById(controls) : null;
    if (!drawer) return;
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", expanded ? "false" : "true");
    drawer.hidden = expanded;
  });

  for (const node of rows) bindPlot(node);

  const src = board.getAttribute("data-board-src");
  readUrl();
  syncSortUi();
  sortRows();
  if (src) {
    fetch(src)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!payload) return;
        data = payload;
        applyAll();
      })
      .catch(() => {});
  }
})();
