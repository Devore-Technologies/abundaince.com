(() => {
  const board = document.querySelector(".price-board");
  if (!board) return;
  const search = board.querySelector("#board-search");
  const searchToggle = board.querySelector(".board-search-toggle");
  const filterPills = [...board.querySelectorAll(".board-pill")];
  const filterSelect = board.querySelector("#board-filter");
  const rangeSelect = board.querySelector("#board-range");
  const rows = [...board.querySelectorAll(".ticker")];
  const tickers = board.querySelector(".tickers");
  const studio = board.querySelector(".board-studio");
  const empty = board.querySelector(".board-empty");
  const rangeLabel = board.querySelector(".board-range-label");
  const sortSelect = board.querySelector("#board-sort");
  const desktopQuery = window.matchMedia("(min-width: 1024px)");
  const CAGR_MIN_YEARS = 0.75;
  const FED_TARGET_PACE = "Fed target 2%";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const FONT = "system-ui, sans-serif";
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
  const EVENT_TOP = 54;
  const EVENT_FONT = 11;
  const EVENT_EM = 0.62;
  const EVENT_MIN_GAP = 8;
  const EVENT_TIER_GAP = 16;
  const EVENT_TIERS = [0, 1, 2];
  const EVENT_MARKER_PAD = 3;
  const Y_LABEL_EM = 0.72;
  const Y_LABEL_PAD = 12;
  let data = null;
  let range = "2020";
  let view = "total";
  let sort = "increase";
  let historyOn = false;
  const historyCache = new Map();
  let pending = null;
  let raf = 0;
  let selectedId = board.getAttribute("data-selected") || rows.find((row) => row.classList.contains("is-selected"))?.getAttribute("data-id") || "beef";

  function parseRange(value) {
    return value === "1y" || value === "chatgpt" || value === "2020" || value === "2008" || value === "2000" || value === "1980" || value === "max" ? value : "2020";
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
    const leftPercent = sortablePercent(left.annual) ?? sortablePercent(left.percent);
    const rightPercent = sortablePercent(right.annual) ?? sortablePercent(right.percent);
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
      annual: sortablePercent(node.getAttribute("data-annual")),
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
    if (range === "1y") return latest ? addMonths(`${latest.slice(0, 7)}-01`, -12) : undefined;
    if (range === "chatgpt") return "2022-11-01";
    if (range === "2020") return "2020-01-01";
    if (range === "2008") return "2008-01-01";
    if (range === "2000") return "2000-01-01";
    if (range === "1980") return "1980-01-01";
    return undefined;
  }

  function nearestPublishedPoint(points, from, before, frequency) {
    if (!points || !from) return null;
    const numbered = points.filter((point) => point.value !== null && Number.isFinite(point.value));
    const month = from.slice(0, 7);
    if (frequency === "weekly" || frequency === "daily" || frequency === "irregular") {
      const inMonth = numbered.filter((point) => point.date.startsWith(month) && (!before || point.date < before));
      if (inMonth.length) return inMonth[inMonth.length - 1];
    } else {
      const exact = numbered.find((point) => point.date === from);
      if (exact && (!before || exact.date < before)) return exact;
    }
    const target = Number(from.slice(0, 4)) * 12 + (Number(from.slice(5, 7)) - 1);
    let best = null;
    let bestDist = Infinity;
    for (const point of numbered) {
      if (before && point.date >= before) continue;
      const index = Number(point.date.slice(0, 4)) * 12 + (Number(point.date.slice(5, 7)) - 1);
      const dist = Math.abs(index - target);
      if (!best || dist < bestDist || (dist === bestDist && point.date < best.date)) {
        best = point;
        bestDist = dist;
      }
    }
    return best;
  }

  function windowBase(points, frequency) {
    if (!points) return null;
    if (range !== "1y") return basePoint(points, rangeFrom(data && data.latest), frequency);
    const end = lastPoint(points);
    if (!end || !end.date) return null;
    const from = addMonths(`${end.date.slice(0, 7)}-01`, -12);
    return nearestPublishedPoint(points, from, end.date, frequency);
  }

  function headlineAnnual(windowPercent, annual, years) {
    if (range === "1y") {
      if (windowPercent == null || !Number.isFinite(windowPercent)) return null;
      if (years != null && Number.isFinite(years) && Math.abs(years - 1) <= 1.5 / 12) return windowPercent;
    }
    return annual != null && Number.isFinite(annual) ? annual : null;
  }

  function rangeHeader() {
    if (range === "1y") return "LAST 12 MONTHS";
    if (range === "chatgpt") return "SINCE NOV 2022";
    if (range === "2020") return "SINCE JAN 2020";
    if (range === "2008") return "SINCE JAN 2008";
    if (range === "2000") return "SINCE JAN 2000";
    if (range === "1980") return "SINCE JAN 1980";
    return "SINCE FIRST READING";
  }

  function rangeMenuLabel(id, latest, maxStart) {
    if (id === "2020") return "Since 2020 · COVID";
    if (id === "1y") {
      const from = latest ? addMonths(`${latest.slice(0, 7)}-01`, -12) : "";
      const year = from ? from.slice(0, 4) : "";
      return year ? `Since ${year} · Past year` : "Past year";
    }
    if (id === "chatgpt") return "Since 2022 · ChatGPT";
    if (id === "2008") return "Since 2008 · Great Recession";
    if (id === "2000") return "Since 2000 · This century";
    if (id === "1980") return "Since 1980";
    return "All history · Max";
  }

  function startYearNote(firstDate, windowFrom) {
    const year = firstDate ? firstDate.slice(0, 4) : "";
    if (!year) return "";
    if (range === "max") return `since ${year}`;
    if (windowFrom && firstDate.slice(0, 7) > windowFrom.slice(0, 7)) return `since ${year}`;
    return "";
  }

  function shortWhen(date, frequency) {
    if (frequency === "annual") return date.slice(0, 4);
    if (frequency === "quarterly") {
      const month = Number(date.slice(5, 7));
      const quarter = Number.isFinite(month) ? Math.floor((month - 1) / 3) + 1 : 1;
      return `${date.slice(0, 4)} Q${quarter}`;
    }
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
    if (row.index) return "";
    const unit = row.unit || "";
    return unit ? `${money(value)}${unit}` : money(value);
  }

  function endLabelName(name) {
    if (/official cpi/i.test(name)) return "CPI";
    if (/headline cpi/i.test(name)) return "CPI";
    if (/household income/i.test(name)) return "Income";
    if (/ground beef/i.test(name)) return "Beef";
    if (/new-home/i.test(name)) return "Homes";
    if (/mortgage/i.test(name)) return "Mortgage";
    if (/ai tokens/i.test(name)) return "Tokens";
    const first = String(name).trim().split(/\s+/)[0] || name;
    return first.length <= 12 ? first : first.slice(0, 10);
  }

  function isDesktop() {
    return desktopQuery.matches;
  }

  function phrasePrice(value, row) {
    if (row.index) return "";
    const phrase = row.phrase;
    return phrase ? `${money(value)} ${phrase}` : money(value);
  }

  function basePoint(points, from, frequency) {
    if (!points) return null;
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
    if (!points) return null;
    return points.filter((point) => point.value !== null && Number.isFinite(point.value)).at(-1) || null;
  }

  function pointInMonth(points, date) {
    if (!date) return null;
    const month = date.slice(0, 7);
    return points.filter((point) => point.value !== null && Number.isFinite(point.value) && point.date.startsWith(month)).at(-1) || null;
  }

  function periodStart(date, frequency) {
    if (frequency === "annual") return `${date.slice(0, 4)}-01-01`;
    if (frequency === "quarterly") {
      const month = Number(date.slice(5, 7));
      const start = Number.isFinite(month) ? Math.floor((month - 1) / 3) * 3 + 1 : 1;
      return `${date.slice(0, 4)}-${String(start).padStart(2, "0")}-01`;
    }
    return date;
  }

  function matchingCpiPoints(cpiPoints, frequency, officialAnnuals) {
    if (frequency !== "annual" && frequency !== "quarterly") return cpiPoints;
    const needed = frequency === "annual" ? 12 : 3;
    const officialByYear = new Map((officialAnnuals || []).map((row) => [String(row.date).slice(0, 4), row.value]));
    const groups = new Map();
    for (const point of cpiPoints) {
      const key = periodStart(point.date, frequency);
      const group = groups.get(key) || { date: key, values: [] };
      group.values.push(point.value);
      groups.set(key, group);
    }
    return [...groups.values()].sort((left, right) => left.date.localeCompare(right.date)).map((group) => {
      const incomplete = group.values.length !== needed || group.values.some((value) => value === null || !Number.isFinite(value));
      if (incomplete) {
        const official = frequency === "annual" ? officialByYear.get(group.date.slice(0, 4)) : undefined;
        if (official !== undefined && Number.isFinite(official)) return { date: group.date, value: official };
        return { date: group.date, value: null };
      }
      return { date: group.date, value: group.values.reduce((total, value) => total + value, 0) / needed };
    });
  }

  function alignedCpiPercent(cpiPoints, startDate, endDate, itemPoints, frequency) {
    const matched = matchingCpiPoints(cpiPoints, frequency, data && data.cpiAnnual);
    const candidates = (itemPoints && itemPoints.length ? itemPoints : [{ date: endDate, value: 1 }])
      .filter((point) => point.value !== null && point.date >= startDate && point.date <= endDate);
    for (let index = candidates.length - 1; index >= 0; index -= 1) {
      const at = candidates[index];
      const base = pointInMonth(matched, periodStart(startDate, frequency || "monthly"));
      const end = pointInMonth(matched, periodStart(at.date, frequency || "monthly"));
      if (!base || !end || !base.value) continue;
      return (end.value / base.value - 1) * 100;
    }
    return null;
  }

  function axisLeft(size, labels) {
    let widest = 24;
    for (const label of labels) {
      const width = label.length * 12 * Y_LABEL_EM;
      if (width > widest) widest = width;
    }
    return Math.max(size === 720 ? 56 : 52, Math.ceil(widest + Y_LABEL_PAD));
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

  function uniqueList(items) {
    return items.filter((item, index, list) => list.indexOf(item) === index);
  }

  function eventBox(placed) {
    const width = eventLabelWidth(placed.label);
    const left = placed.anchor === "start" ? placed.x : placed.anchor === "end" ? placed.x - width : placed.x - width / 2;
    return { left, right: left + width, top: placed.y - EVENT_FONT, bottom: placed.y + 2 };
  }

  function eventFitsFrame(placed, width) {
    if (placed.hidden || !placed.label) return true;
    const box = eventBox(placed);
    return box.left >= 1 && box.right <= width - 1 && box.top >= 1;
  }

  function placementConflict(left, right) {
    if (left.hidden || right.hidden || !left.label || !right.label) return false;
    const a = eventBox(left);
    const b = eventBox(right);
    const gap = left.tier === right.tier ? EVENT_MIN_GAP : 0.5;
    return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + 0.5 && b.top < a.bottom + 0.5;
  }

  function placeEventLabels(events, xOf, frame, minDate, maxDate) {
    const plotRight = frame.width - frame.right;
    const visible = (events || [])
      .filter((event) => event.date >= minDate && event.date <= maxDate)
      .map((event) => ({ ...event, x: xOf(event.date) }))
      .filter((event) => event.x >= frame.left - 1 && event.x <= plotRight + 1)
      .sort((left, right) => left.x - right.x || left.date.localeCompare(right.date));
    const yOfTier = (tier) => frame.top - 6 - EVENT_TIER_GAP * tier;
    const defaultAnchor = (x) => (x < frame.left + 36 ? "start" : x > plotRight - 36 ? "end" : "middle");
    const boxFor = (x, label, anchor) => {
      const width = eventLabelWidth(label);
      if (anchor === "start") return { left: x, right: x + width };
      if (anchor === "end") return { left: x - width, right: x };
      return { left: x - width / 2, right: x + width / 2 };
    };
    const markerHits = (box, selfX) => visible.some((event) => (
      Math.abs(event.x - selfX) >= 0.51
      && event.x > box.left - EVENT_MARKER_PAD
      && event.x < box.right + EVENT_MARKER_PAD
    ));
    const searched = [];
    const walk = (index) => {
      if (index >= visible.length) return true;
      const event = visible[index];
      const preferred = defaultAnchor(event.x);
      const labels = uniqueList([event.label, abbreviateEvent(event.label)]);
      const anchors = uniqueList([preferred, "start", "middle", "end"]);
      for (const label of labels) {
        for (const anchor of anchors) {
          for (const tier of EVENT_TIERS) {
            const candidate = { x: event.x, y: yOfTier(tier), label, anchor, tier, hidden: false };
            if (!eventFitsFrame(candidate, frame.width)) continue;
            if (searched.some((other) => placementConflict(other, candidate))) continue;
            if (markerHits(eventBox(candidate), candidate.x)) continue;
            searched.push(candidate);
            if (walk(index + 1)) return true;
            searched.pop();
          }
        }
      }
      return false;
    };
    if (walk(0)) return searched.slice();
    const occupied = [];
    const placed = [];
    for (const event of visible) {
      const preferred = defaultAnchor(event.x);
      const labels = uniqueList([event.label, abbreviateEvent(event.label)]);
      const anchors = uniqueList([preferred, "start", "middle", "end"]);
      let chosen = null;
      for (const label of labels) {
        for (const anchor of anchors) {
          for (const tier of EVENT_TIERS) {
            const box = boxFor(event.x, label, anchor);
            if (box.left < 1 || box.right > frame.width - 1) continue;
            if (occupied.some((other) => other.tier === tier && box.left < other.right + EVENT_MIN_GAP && other.left < box.right + EVENT_MIN_GAP)) continue;
            if (markerHits(box, event.x)) continue;
            const candidate = { x: event.x, y: yOfTier(tier), label, anchor, tier, hidden: false };
            if (eventBox(candidate).top < 1) continue;
            chosen = candidate;
            occupied.push({ ...box, tier });
            break;
          }
          if (chosen) break;
        }
        if (chosen) break;
      }
      placed.push(chosen || { x: event.x, y: yOfTier(0), label: "", anchor: preferred, tier: 0, hidden: true });
    }
    return placed;
  }

  function lastInYear(points, year) {
    return points.filter((point) => point.value !== null && point.date.startsWith(`${year}-`)).at(-1) || null;
  }

  function yearlyBars(points, from, latest, frequency) {
    const numbered = points.filter((point) => point.value !== null && Number.isFinite(point.value));
    if (numbered.length < 2 || !latest) return [];
    const currentYear = Number(latest.slice(0, 4));
    const currentMonth = Number(latest.slice(5, 7));
    const startYear = from ? Number(from.slice(0, 4)) : Number(numbered[0].date.slice(0, 4));
    const annual = frequency === "annual";
    const bars = [];
    for (let year = startYear; year <= currentYear; year += 1) {
      const prev = lastInYear(numbered, year - 1);
      const curr = lastInYear(numbered, year);
      if (!prev || !curr || curr.date <= prev.date || prev.value === 0) continue;
      const completeDec = prev.date.startsWith(`${year - 1}-12`) && curr.date.startsWith(`${year}-12`);
      const partial = annual ? false : (!completeDec || (year === currentYear && currentMonth < 12));
      bars.push({
        year,
        label: partial ? `${year} YTD (partial)` : String(year),
        shortLabel: partial ? `${year}*` : String(year),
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
    if (!date) return 0;
    return Number(date.slice(0, 4)) * 12 + (Number(date.slice(5, 7)) - 1);
  }

  function yearLabels(minDate, maxDate, xOf) {
    if (!minDate || !maxDate) return [];
    const start = Number(minDate.slice(0, 4));
    const end = Number(maxDate.slice(0, 4));
    const labels = [];
    const name = (_date, year) => String(year);
    for (let year = start; year <= end; year += 1) {
      const january = `${year}-01-01`;
      if (january >= minDate && january <= maxDate) labels.push({ date: january, label: name(january, year) });
      else if (year === start && monthIndex(`${year + 1}-01-01`) - monthIndex(minDate) > 3) {
        labels.push({ date: minDate, label: name(minDate, year) });
      } else if (year === end && labels.at(-1)?.label !== name(maxDate, year)) {
        labels.push({ date: maxDate, label: name(maxDate, year) });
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

  function maxGapMonths(frequency) {
    if (frequency === "monthly") return 1;
    if (frequency === "quarterly") return 3;
    if (frequency === "annual") return 12;
    return Infinity;
  }

  function pathSegments(points, frequency) {
    const maxGap = maxGapMonths(frequency);
    const runs = [];
    let current = [];
    let previous = null;
    for (const point of points) {
      const gap = previous !== null && monthIndex(point.date) - monthIndex(previous) > maxGap;
      if (point.value === null || !Number.isFinite(point.value) || gap) {
        if (current.length) runs.push(current);
        current = [];
      }
      if (point.value !== null && Number.isFinite(point.value)) current.push(point);
      previous = point.date;
    }
    if (current.length) runs.push(current);
    return runs;
  }

  function sparkline(points, from, color, dash, frequency) {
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
    const last = numbered[numbered.length - 1];
    const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
    const paths = pathSegments(windowed, frequency).map((segment) => {
      if (segment.length === 1) {
        return `<circle class="isolated-dot" cx="${xOf(segment[0].date).toFixed(1)}" cy="${yOf(segment[0].value).toFixed(1)}" r="2.2" fill="${color}"/>`;
      }
      const commands = segment.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
      return `<path d="${commands}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"${dashAttr}/>`;
    }).join("");
    const end = last ? `<circle class="spark-end" cx="${xOf(last.date).toFixed(1)}" cy="${yOf(last.value).toFixed(1)}" r="2.4" fill="${color}"/>` : "";
    return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${paths}${end}</svg>`;
  }

  function annualizedPercent(start, end, startDate, endDate) {
    if (!(start > 0) || !(end > 0)) return null;
    const years = (monthIndex(endDate) - monthIndex(startDate)) / 12;
    if (!(years >= CAGR_MIN_YEARS)) return null;
    return ((end / start) ** (1 / years) - 1) * 100;
  }

  function formatAnnualRate(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "n/a";
    return `${signed(value)}/yr`;
  }

  function annualRateHtml(value) {
    return `<span class="annual-rate">${escapeXml(formatAnnualRate(value))}</span>`;
  }

  function lineChart(itemPoints, cpiPoints, from, size, events, name, frequency) {
    const itemBase = basePoint(itemPoints, from, frequency);
    const itemEndObs = lastPoint(itemPoints);
    const cpiFreq = frequency === "annual" || frequency === "quarterly" ? frequency : "monthly";
    const cpiMatched = matchingCpiPoints(cpiPoints, cpiFreq, data && data.cpiAnnual);
    const lastPeriod = itemEndObs ? periodStart(itemEndObs.date, cpiFreq) : "";
    const cpiWindow = lastPeriod
      ? cpiMatched.filter((point) => periodStart(point.date, cpiFreq) <= lastPeriod)
      : cpiMatched;
    const cpiBaseDate = itemBase ? periodStart(itemBase.date, cpiFreq) : (from ? periodStart(from, cpiFreq) : "");
    const cpiBase = (cpiBaseDate ? pointInMonth(cpiWindow, cpiBaseDate) : null)
      || (itemBase ? basePoint(cpiWindow, itemBase.date, cpiFreq) : null)
      || basePoint(cpiWindow, from, cpiFreq);
    const width = size;
    const height = size === 720 ? 340 : 248;
    const right = 118;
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
    const cpiSeries = cpiWindow.filter((point) => point.date >= cpiBase.date).map((point) => ({
      date: point.date,
      value: point.value === null ? null : (point.value / cpiBase.value - 1) * 100,
    }));
    const dates = [...itemSeries, ...cpiSeries].map((point) => point.date).filter(Boolean);
    if (from) dates.push(from);
    if (itemEndObs) dates.push(itemEndObs.date);
    if (!dates.length) {
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"></svg>`, points: [] };
    }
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
    const ticks = niceTicks(yMin, yMax);
    const tickLabels = ticks.map((tick) => `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`);
    const left = axisLeft(size, tickLabels);
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const xOf = (date) => (xMax === xMin ? left + plotWidth / 2 : left + ((dayNumber(date) - xMin) / (xMax - xMin)) * plotWidth);
    const yOf = (value) => top + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const grid = ticks.map((tick, index) => {
      const y = yOf(tick);
      const label = tickLabels[index] || "";
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(label)}</text>`;
    }).join("");
    const marksOf = (series, stroke, width, dash, freq) => pathSegments(series, freq).map((segment) => {
      if (segment.length === 1) {
        return `<circle class="isolated-dot" cx="${xOf(segment[0].date).toFixed(1)}" cy="${yOf(segment[0].value).toFixed(1)}" r="3" fill="${stroke}"/>`;
      }
      const commands = segment.map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.date).toFixed(1)},${yOf(point.value).toFixed(1)}`).join(" ");
      const dashAttr = dash ? ` stroke-dasharray="${dash}"` : "";
      return `<path d="${commands}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dashAttr}/>`;
    }).join("");
    const itemEnd = itemSeries.filter((point) => point.value !== null).at(-1);
    const color = itemEnd && itemEnd.value < 0 ? DOWN : UP;
    const itemPath = marksOf(itemSeries, color, 3, "", frequency);
    const cpiPath = marksOf(cpiSeries, CPI, 1.25, "6 4", cpiFreq);
    const itemLast = itemSeries.filter((point) => point.value !== null).at(-1);
    const cpiLast = cpiSeries.filter((point) => point.value !== null).at(-1);
    const axisY = height - bottom;
    const labelX = width - right + 6;
    const ends = [
      itemLast ? { y: yOf(itemLast.value) + 4, color, text: `${endLabelName(name)} ${signed(itemLast.value)}` } : null,
      cpiLast ? { y: yOf(cpiLast.value) + 4, color: CPI, text: `${endLabelName("Official CPI")} ${signed(cpiLast.value)}` } : null,
    ].filter(Boolean);
    ends.sort((left, right) => left.y - right.y);
    const labelGap = 18;
    for (let index = 1; index < ends.length; index += 1) {
      if (ends[index].y - ends[index - 1].y < labelGap) ends[index].y = Math.min(axisY - 4, ends[index - 1].y + labelGap);
    }
    for (let index = ends.length - 2; index >= 0; index -= 1) {
      if (ends[index + 1].y - ends[index].y < labelGap) ends[index].y = Math.max(top + 10, ends[index + 1].y - labelGap);
    }
    const labels = ends.map((item) => `<text class="line-label" x="${labelX.toFixed(1)}" y="${item.y.toFixed(1)}" fill="${item.color}" font-size="12" font-family="${FONT}">${escapeXml(item.text)}</text>`).join("");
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
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" data-plot-top="${top}" data-plot-bottom="${axisY}"><line class="y-axis" x1="${left}" y1="${top}" x2="${left}" y2="${axisY}" stroke="${GRID}"/><line class="x-axis" x1="${left}" y1="${axisY}" x2="${width - right}" y2="${axisY}" stroke="${GRID}"/>${grid}${zero}${eventMarks}${itemPath}${cpiPath}${labels}${xTicks}</svg>`;
    return { svg, points, color, plotTop: top, plotBottom: axisY };
  }

  function yearGroups(itemPoints, cpiPoints, from, latest, frequency) {
    const itemBars = yearlyBars(itemPoints, from, latest, frequency);
    const cpiMatched = matchingCpiPoints(cpiPoints, frequency === "annual" || frequency === "quarterly" ? frequency : "monthly", data && data.cpiAnnual);
    const cpiByYear = new Map(yearlyBars(cpiMatched, from, latest, frequency === "annual" || frequency === "quarterly" ? frequency : undefined).map((bar) => [bar.year, bar.percent]));
    return itemBars.map((bar) => ({
      ...bar,
      item: bar.percent,
      cpi: cpiByYear.has(bar.year) ? cpiByYear.get(bar.year) : null,
    }));
  }

  function tickAnchor(x, text, fontSize, svgWidth) {
    const width = text.length * fontSize * 0.64;
    if (x - width / 2 < 1) return "start";
    if (x + width / 2 > svgWidth - 1) return "end";
    return "middle";
  }

  function labelBox(x, text, fontSize, svgWidth) {
    const width = text.length * fontSize * 0.64;
    const anchor = tickAnchor(x, text, fontSize, svgWidth);
    if (anchor === "start") return { left: x, right: x + width };
    if (anchor === "end") return { left: x - width, right: x };
    return { left: x - width / 2, right: x + width / 2 };
  }

  function indexesFit(indexes, labels, xs, fontSize, svgWidth, gap) {
    const boxes = indexes.map((index) => labelBox(xs[index], labels[index], fontSize, svgWidth));
    if (boxes.some((box) => box.left < 1 || box.right > svgWidth - 1)) return false;
    for (let i = 1; i < boxes.length; i += 1) {
      if (boxes[i].left < boxes[i - 1].right + gap) return false;
    }
    return true;
  }

  function yearTickIndexes(labels, xs, fontSize, svgWidth) {
    const count = labels.length;
    if (count === 0) return [];
    const all = labels.map((_, index) => index);
    if (indexesFit(all, labels, xs, fontSize, svgWidth, 6)) return all;
    const maxWidth = Math.max(...labels.map((label) => label.length * fontSize * 0.64));
    const spanPx = Math.max(xs[count - 1] - xs[0], 1);
    const maxLabels = Math.max(2, Math.min(count, Math.floor(spanPx / (maxWidth + 6)) + 1));
    const raw = (count - 1) / Math.max(maxLabels - 1, 1);
    const steps = [1, 2, 5, 10, 20, 25, 50, 100];
    const step = steps.find((value) => value >= raw - 0.01) ?? 100;
    const grid = [];
    for (let index = 0; index < count; index += step) grid.push(index);
    const last = count - 1;
    const ordered = [last, ...grid.filter((index) => index !== last)];
    const kept = [];
    for (const index of ordered) {
      const next = [...kept, index].sort((left, right) => left - right);
      if (indexesFit(next, labels, xs, fontSize, svgWidth, 6)) kept.push(index);
    }
    return kept.sort((left, right) => left - right);
  }

  function valueLabelsFit(indexes, labels, xs, fontSize, svgWidth) {
    const boxes = indexes.map((index) => labelBox(xs[index], labels[index], fontSize, svgWidth));
    for (let i = 1; i < boxes.length; i += 1) {
      if (boxes[i].left < boxes[i - 1].right + 2) return false;
    }
    return true;
  }

  function valueLabelLayout(labels, xs, svgWidth) {
    const sizes = labels.length <= 8 ? [11, 10, 9, 8] : [11];
    for (const fontSize of sizes) {
      const all = labels.map((_, index) => index);
      if (valueLabelsFit(all, labels, xs, fontSize, svgWidth)) return { indexes: all, fontSize };
    }
    return { indexes: [], fontSize: 11 };
  }

  function yearlyChart(bars, size, key) {
    const width = size;
    const height = size === 720 ? 340 : 248;
    const right = 16;
    const top = 28;
    const bottom = 46;
    const hatchId = `yoy-cpi-${key}-${size}`;
    if (!bars.length) {
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="120" viewBox="0 0 ${width} 120"><text x="16" y="48" fill="${MUTED}" font-size="12" font-family="${FONT}">No published yearly change</text></svg>`, points: [] };
    }
    const values = bars.flatMap((bar) => [bar.item, ...(bar.cpi === null ? [] : [bar.cpi])]);
    let yMin = Math.min(0, ...values);
    let yMax = Math.max(0, ...values);
    const pad = (yMax - yMin || 1) * 0.12;
    yMin -= pad;
    yMax += pad;
    const ticks = niceTicks(yMin, yMax);
    const tickLabels = ticks.map((tick) => `${tick < 0 ? "−" : ""}${Math.abs(Math.round(tick))}%`);
    const left = axisLeft(size, tickLabels);
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const yOf = (value) => top + ((yMax - value) / (yMax - yMin)) * plotHeight;
    const zeroY = yOf(0);
    const slot = plotWidth / bars.length;
    const pair = Math.min(18, Math.max(5, slot * 0.32));
    const gap = Math.min(4, pair * 0.2);
    const yearTexts = bars.map((bar) => (bar.partial ? `${bar.year}*` : String(bar.year)));
    const centers = bars.map((_, index) => left + slot * index + slot / 2);
    const tickAt = new Set(yearTickIndexes(yearTexts, centers, 12, width));
    const itemCenters = centers.map((cx) => cx - pair / 2 - gap / 2);
    const valueTexts = bars.map((bar) => `${bar.item >= 0 ? "+" : "−"}${Math.abs(bar.item).toFixed(1)}%`);
    const valueLayout = valueLabelLayout(valueTexts, itemCenters, width);
    const valueAt = new Set(valueLayout.indexes);
    const defs = `<defs><pattern id="${hatchId}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--chart-surface)"/><line x1="0" y1="0" x2="0" y2="5" stroke="${CPI}" stroke-width="1.6"/></pattern></defs>`;
    const grid = ticks.map((tick, index) => {
      const y = yOf(tick);
      const label = tickLabels[index] || "";
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}" stroke="${GRID}"/><text class="y-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(label)}</text>`;
    }).join("");
    const points = [];
    const columns = bars.map((bar, index) => {
      const cx = centers[index];
      const itemX = cx - pair - gap / 2;
      const cpiX = cx + gap / 2;
      const itemY = yOf(bar.item);
      const itemUp = bar.item >= 0;
      const itemRectY = itemUp ? itemY : zeroY;
      const itemH = Math.max(1.5, Math.abs(itemY - zeroY));
      const itemFill = bar.item < 0 ? DOWN : UP;
      const labelY = itemUp ? itemY - 6 : itemY + 14;
      const yearY = height - bottom + 16;
      const itemBar = `<rect class="yoy-bar item${bar.item < 0 ? " down" : " up"}" x="${itemX.toFixed(1)}" y="${itemRectY.toFixed(1)}" width="${pair.toFixed(1)}" height="${itemH.toFixed(1)}" rx="1.5" fill="${itemFill}"/>`;
      let cpiBar = "";
      if (bar.cpi !== null) {
        const cpiY = yOf(bar.cpi);
        const cpiUp = bar.cpi >= 0;
        const cpiRectY = cpiUp ? cpiY : zeroY;
        const cpiH = Math.max(1.5, Math.abs(cpiY - zeroY));
        cpiBar = `<rect class="yoy-bar cpi" x="${cpiX.toFixed(1)}" y="${cpiRectY.toFixed(1)}" width="${pair.toFixed(1)}" height="${cpiH.toFixed(1)}" rx="1.5" fill="url(#${hatchId})" stroke="${CPI}" stroke-width="1"/>`;
        points.push({ date: `${bar.year}-12-01`, value: bar.cpi, raw: bar.cpi, cpi: bar.cpi, x: cpiX + pair / 2, y: cpiY, label: bar.label, seriesIndex: 1 });
      }
      points.push({ date: `${bar.year}-12-01`, value: bar.item, raw: bar.item, cpi: bar.cpi, x: itemX + pair / 2, y: itemY, label: bar.label, seriesIndex: 0 });
      const yearMarkup = tickAt.has(index)
        ? `<text class="x-label" x="${cx.toFixed(1)}" y="${yearY.toFixed(1)}" text-anchor="${tickAnchor(cx, yearTexts[index], 12, width)}" fill="${MUTED}" font-size="12" font-family="${FONT}">${escapeXml(yearTexts[index])}</text>`
        : "";
      const valueMarkup = valueAt.has(index)
        ? `<text class="yoy-value" x="${(itemX + pair / 2).toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${tickAnchor(itemX + pair / 2, valueTexts[index], valueLayout.fontSize, width)}" fill="${itemFill}" font-size="${valueLayout.fontSize}" font-weight="700" font-family="${FONT}">${escapeXml(valueTexts[index])}</text>`
        : "";
      return `${itemBar}${cpiBar}${valueMarkup}${yearMarkup}`;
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

  function overlayRow(row) {
    if (!historyOn || !row || !row.history || !row.history.points) return row;
    const history = row.history;
    return {
      ...row,
      name: history.name,
      index: true,
      indexLabel: history.indexLabel || "Price index",
      unit: "",
      phrase: "",
      frequency: history.frequency,
      source: history.source,
      updated: history.updated,
      rate: false,
      points: history.points,
      historyMeasure: history.measure,
    };
  }

  function historyReady(row) {
    return Boolean(row && row.history && Array.isArray(row.history.points) && row.history.points.length);
  }

  function loadHistory(row) {
    if (!row || !row.history) return Promise.resolve(null);
    if (historyReady(row)) return Promise.resolve(row.history);
    const id = row.history.id;
    if (historyCache.has(id)) return historyCache.get(id);
    const pending = fetch(`/data/${encodeURIComponent(id)}.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((series) => {
        if (!series || series.status !== "available" || !Array.isArray(series.observations)) {
          historyCache.delete(id);
          return null;
        }
        const packed = data && data.rows.find((item) => item.history && item.history.id === id);
        if (packed && packed.history) {
          packed.history.points = series.observations.map((observation) => ({ date: observation.date, value: observation.value }));
          packed.history.units = series.units || packed.history.units;
          packed.history.source = series.source_org || packed.history.source;
          packed.history.updated = series.last_updated || packed.history.updated;
          packed.history.frequency = series.frequency || packed.history.frequency;
        }
        return packed ? packed.history : null;
      })
      .catch(() => {
        historyCache.delete(id);
        return null;
      });
    historyCache.set(id, pending);
    return pending;
  }

  function showHistoryError(host, show) {
    let node = host.querySelector(".history-load-error");
    if (!node && show) {
      const pills = host.querySelector(".history-pills");
      if (pills) {
        pills.insertAdjacentHTML("afterend", `<p class="history-load-error">Longer history did not load. <button type="button" class="history-retry">Try again</button></p>`);
        node = host.querySelector(".history-load-error");
      }
    }
    if (node) node.hidden = !show;
  }

  function historySwitchHtml(history) {
    return `<div class="history-pills" role="group" aria-label="History length"><button type="button" class="view-pill" data-history="host" aria-pressed="true">${escapeXml(history.hostLabel)}</button><button type="button" class="view-pill" data-history="long" aria-pressed="false">${escapeXml(history.historyLabel)}</button></div><p class="history-measure" hidden>${escapeXml(history.measure)}</p><p class="history-load-error" hidden>Longer history did not load. <button type="button" class="history-retry">Try again</button></p>`;
  }

  function syncHistoryPills(host, row) {
    const has = Boolean(row && row.history);
    let group = host.querySelector(".history-pills");
    let measure = host.querySelector(".history-measure");
    if (!has) {
      if (group) group.hidden = true;
      if (measure) measure.hidden = true;
      showHistoryError(host, false);
      return;
    }
    if (!group) {
      const head = host.querySelector(".studio-head");
      if (!head) return;
      head.insertAdjacentHTML("afterend", historySwitchHtml(row.history));
      group = host.querySelector(".history-pills");
      measure = host.querySelector(".history-measure");
    }
    group.hidden = false;
    const hostBtn = group.querySelector('[data-history="host"]');
    const longBtn = group.querySelector('[data-history="long"]');
    if (hostBtn) hostBtn.textContent = row.history.hostLabel;
    if (longBtn) longBtn.textContent = row.history.historyLabel;
    const on = historyOn && historyReady(row);
    if (hostBtn) hostBtn.setAttribute("aria-pressed", on ? "false" : "true");
    if (longBtn) longBtn.setAttribute("aria-pressed", on ? "true" : "false");
    if (measure) {
      measure.textContent = row.history.measure;
      measure.hidden = !on;
    }
  }

  function readout(row, point, cpiPercent, startDate) {
    if (view === "yearly") {
      const label = point.label || shortWhen(point.date, row.frequency);
      const who = point.seriesIndex === 1 ? "Official CPI " : "";
      return `${escapeXml(label)} · ${escapeXml(who)}${escapeXml(signed(point.value))} from a year earlier`;
    }
    const when = shortWhen(point.date, row.frequency);
    const price = priceText(point.raw, row);
    const arrow = point.value < 0 ? "▼" : "▲";
    const change = `${arrow} ${signed(point.value)} since ${shortWhen(startDate, row.frequency)}`;
    const cpi = cpiPercent === null || cpiPercent === undefined || !Number.isFinite(cpiPercent)
      ? "CPI no published value"
      : `CPI ${signed(cpiPercent)}`;
    if (row.index || !price) {
      return `${escapeXml(when)} · ${escapeXml(change)} · <span class="board-readout-cpi">${escapeXml(cpi)}</span>`;
    }
    return `${escapeXml(when)} · ${escapeXml(price)} · ${escapeXml(change)} · <span class="board-readout-cpi">${escapeXml(cpi)}</span>`;
  }

  function paintBench() {
    const bench = board.querySelector(".board-bench");
    if (!bench || !data) return;
    const itemBase = windowBase(data.cpi, "monthly");
    const end = lastPoint(data.cpi);
    if (!itemBase || !end || !itemBase.date || !end.date || !(itemBase.value > 0) || !(end.value > 0)) return;
    const from = range === "1y" ? itemBase.date : rangeFrom(data.latest);
    const percent = (end.value / itemBase.value - 1) * 100;
    const cheaper = percent < 0;
    const tone = cheaper ? "cheaper" : "pricier";
    const arrow = cheaper ? "▼" : "▲";
    const years = (monthIndex(end.date) - monthIndex(itemBase.date)) / 12;
    const annual = headlineAnnual(percent, annualizedPercent(itemBase.value, end.value, itemBase.date, end.date), years);
    const figure = bench.querySelector(".ticker-figure");
    if (figure) {
      figure.innerHTML = `<span class="ticker-value ${tone}"><span aria-hidden="true">${arrow}</span> ${signed(percent)}</span><span class="ticker-index-note">BLS CPI-U</span>`;
    }
    const spark = bench.querySelector(".ticker-spark");
    if (spark) spark.innerHTML = sparkline(data.cpi, from || itemBase.date, CPI, "6 4", "monthly");
    const pace = bench.querySelector(".board-bench-pace");
    if (pace) {
      const rate = formatAnnualRate(annual);
      pace.textContent = rate === "n/a" ? FED_TARGET_PACE : `${rate} · ${FED_TARGET_PACE}`;
    }
  }

  function tickerFigureHtml(row, end, percent, tone, arrow) {
    if (row.index) {
      return `<span class="ticker-value ${tone}"><span aria-hidden="true">${arrow}</span> ${signed(percent)}</span><span class="ticker-index-note">${escapeXml(row.indexLabel || "")}</span>`;
    }
    return `<span class="ticker-value">${escapeXml(priceText(end.value, row))}</span><span class="change-pill ${tone}"><span aria-hidden="true">${arrow}</span> ${signed(percent)}</span>`;
  }

  function syncViewPills(host) {
    for (const pill of host.querySelectorAll(".view-pill")) {
      pill.setAttribute("aria-pressed", pill.getAttribute("data-view") === view ? "true" : "false");
    }
  }

  function paintCharts(host, row, from, events) {
    const figures = [...host.querySelectorAll("figure.board-chart")];
    const legend = host.querySelector(".board-legend");
    const store = [];
    const key = `${row.id}-${host.classList.contains("board-studio") ? "studio" : "row"}`;
    for (const figure of figures) {
      const size = figure.classList.contains("size-720") ? 720 : 360;
      if (view === "yearly") {
        const bars = yearGroups(row.points, data.cpi, from, data.latest, row.frequency);
        const drawn = yearlyChart(bars, size, key);
        const svg = figure.querySelector("svg");
        if (svg) svg.outerHTML = drawn.svg;
        figure.dataset.kind = "yearly";
        store.push(drawn.points);
        if (legend) {
          legend.innerHTML = `<ul class="chart-legend" aria-label="Chart legend"><li><svg class="legend-swatch" width="28" height="12" aria-hidden="true"><rect x="2" y="2" width="24" height="8" fill="${UP}"/></svg><span>${escapeXml(row.name)}</span></li><li><svg class="legend-swatch" width="28" height="12" aria-hidden="true"><rect x="2" y="2" width="24" height="8" fill="${CPI}"/></svg><span>Official CPI</span></li></ul>`;
        }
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
    host._boardPoints = store[slot] || store[0] || [];
  }

  function paintHost(host, row) {
    const tickerBase = windowBase(row.points, row.frequency);
    const tickerEnd = lastPoint(row.points);
    if (!tickerBase || !tickerEnd || !tickerBase.date || !tickerEnd.date || tickerBase.value === 0) {
      if (host.classList.contains("ticker")) host.removeAttribute("data-change");
      return;
    }
    const tickerFrom = range === "1y" ? tickerBase.date : rangeFrom(data.latest);
    const tickerPercent = (tickerEnd.value / tickerBase.value - 1) * 100;
    const tickerCheaper = tickerPercent < 0;
    const tickerTone = tickerCheaper ? "cheaper" : "pricier";
    const tickerArrow = tickerCheaper ? "▼" : "▲";
    const tickerCpi = alignedCpiPercent(data.cpi, tickerBase.date, tickerEnd.date, row.points, row.frequency);
    if (host.classList.contains("ticker")) {
      if (Number.isFinite(tickerPercent)) host.setAttribute("data-change", String(tickerPercent));
      else host.removeAttribute("data-change");
      host.setAttribute("data-tone", tickerTone);
      if (tickerCpi !== null) host.setAttribute("data-cpi", String(tickerCpi));
      const figure = host.querySelector(".ticker-figure");
      if (figure) figure.innerHTML = tickerFigureHtml(row, tickerEnd, tickerPercent, tickerTone, tickerArrow);
      const spark = host.querySelector(".ticker-spark");
      if (spark) spark.innerHTML = sparkline(row.points, tickerBase.date, tickerCheaper ? DOWN : UP, "", row.frequency);
      const years = (monthIndex(tickerEnd.date) - monthIndex(tickerBase.date)) / 12;
      const rawAnnual = row.rate || host.getAttribute("data-rate") === "true"
        ? null
        : annualizedPercent(tickerBase.value, tickerEnd.value, tickerBase.date, tickerEnd.date);
      const annual = headlineAnnual(tickerPercent, rawAnnual, years);
      if (annual !== null && Number.isFinite(annual)) host.setAttribute("data-annual", String(annual));
      else host.removeAttribute("data-annual");
      const pace = host.querySelector(".annual-rate");
      if (pace) pace.outerHTML = annualRateHtml(annual);
      const since = host.querySelector(".ticker-since");
      if (since) {
        const first = seriesStartDate(row, host);
        const note = startYearNote(first, tickerFrom);
        since.textContent = note;
        since.hidden = !note;
      }
    }
    const charted = overlayRow(row);
    const itemBase = windowBase(charted.points, charted.frequency);
    const end = lastPoint(charted.points);
    if (!itemBase || !end || !itemBase.date || !end.date || itemBase.value === 0) return;
    const from = range === "1y" ? itemBase.date : rangeFrom(data.latest);
    const percent = (end.value / itemBase.value - 1) * 100;
    const cheaper = percent < 0;
    const arrow = cheaper ? "▼" : "▲";
    const cpiPercent = alignedCpiPercent(data.cpi, itemBase.date, end.date, charted.points, charted.frequency);
    const headline = host.querySelector(".studio-headline, .drawer-headline");
    const priceBit = charted.index ? "" : (priceText(end.value, charted) ? `${priceText(end.value, charted)}, ` : "");
    if (headline) headline.textContent = `${charted.name}: ${priceBit}${arrow} ${signed(percent)}`;
    const compare = host.querySelector(".drawer-compare");
    const startBit = charted.index ? `since ${shortWhen(itemBase.date, charted.frequency)}` : `from ${phrasePrice(itemBase.value, charted) || money(itemBase.value)} in ${shortWhen(itemBase.date, charted.frequency)}`;
    const cpiBit = cpiPercent === null ? "compared with official CPI." : `compared with ${cpiPercent < 0 ? "▼" : "▲"} ${signed(cpiPercent)} for official CPI.`;
    if (compare) compare.textContent = `${cheaper ? "Down" : "Up"} ${startBit}, ${cpiBit}`;
    const note = host.querySelector(".drawer-note");
    const starts = from && itemBase.date.slice(0, 7) > from.slice(0, 7) ? `Data starts ${shortWhen(itemBase.date, charted.frequency)}` : "";
    if (note) {
      note.textContent = starts;
      note.hidden = !starts;
    }
    const title = host.querySelector(".studio-title");
    if (title) title.textContent = charted.name;
    const foot = host.querySelector(".drawer-foot");
    if (foot) {
      if (!host._hostFoot) host._hostFoot = foot.textContent;
      if (historyOn && row.history && historyReady(row)) {
        foot.textContent = `Source: ${row.history.source}. ${row.history.units}. Updated ${shortWhen(row.history.updated)}.`;
      } else {
        foot.textContent = host._hostFoot;
      }
    }
    const events = eventsForRow(charted);
    paintCharts(host, charted, from, events);
    host._boardStart = itemBase.date;
    const readoutNode = host.querySelector(".board-readout");
    const lastScrub = (host._boardPoints || []).at(-1);
    if (readoutNode && lastScrub) readoutNode.innerHTML = readout(charted, lastScrub, cpiPercent, itemBase.date);
    syncViewPills(host);
    syncHistoryPills(host, row);
    const selectedHost = host.classList.contains("board-studio") || host.getAttribute("data-id") === selectedId;
    if (historyOn && selectedHost && row.history && !historyReady(row)) {
      loadHistory(row).then((result) => {
        const node = host.classList.contains("ticker") ? host : selectedTicker();
        const next = node ? rowMeta(node) : row;
        if (result && next && historyReady(next)) paintHost(host, next);
        else showHistoryError(host, true);
      });
    }
    showHistoryError(host, selectedHost && historyOn && Boolean(row.history) && !historyReady(row) && !historyCache.has(row.history.id));
  }

  function applyRow(node) {
    const row = rowMeta(node);
    if (!row) return;
    paintHost(node, row);
  }

  function seriesStartDate(row, node) {
    const first = row && row.points ? row.points.find((point) => point.value !== null) : null;
    if (first) return first.date;
    return node && node.getAttribute ? node.getAttribute("data-start-year") || "" : "";
  }

  function eventsForRow(row) {
    const start = seriesStartDate(row) || "";
    const itemBase = windowBase(row.points, row.frequency);
    const from = range === "1y" ? (itemBase ? itemBase.date : rangeFrom(data.latest)) : rangeFrom(data.latest);
    const last = lastPoint(row.points);
    const useMax = range === "max" && start.slice(0, 4) < "2020";
    const catalog = useMax
      ? (data.maxEvents || [])
      : range === "1980" && start.slice(0, 4) < "2020"
        ? (data.longEvents || [])
        : range === "2000" || range === "2008"
          ? (data.centuryEvents || [])
          : (data.events || []);
    const windowFrom = range === "max" ? start : from;
    const windowTo = range === "max" && last ? last.date : data.latest;
    return catalog.filter((event) => (!windowFrom || event.date >= windowFrom) && event.date <= windowTo);
  }

  function syncMaxStart() {
    const option = rangeSelect && rangeSelect.querySelector('option[value="max"]');
    if (option) option.textContent = rangeMenuLabel("max", data ? data.latest : "", "");
  }

  function selectedTicker() {
    return rows.find((row) => row.getAttribute("data-id") === selectedId) || rows[0] || null;
  }

  function selectRow(node) {
    selectedId = node.getAttribute("data-id") || selectedId;
    board.setAttribute("data-selected", selectedId);
    syncMaxStart();
    for (const row of rows) {
      const on = row === node;
      row.classList.toggle("is-selected", on);
      row.querySelector(".ticker-toggle")?.setAttribute("aria-pressed", on ? "true" : "false");
    }
    if (!studio || !data) return;
    studio.setAttribute("data-id", selectedId);
    const packed = rowMeta(node);
    if (packed) {
      paintHost(studio, packed);
      if (historyOn && packed.history && !historyReady(packed)) {
        loadHistory(packed).then(() => {
          const next = rowMeta(node);
          if (next) paintHost(studio, next);
        });
      }
    }
    const srcFoot = node.querySelector(".drawer-foot");
    const destFoot = studio.querySelector(".drawer-foot");
    if (srcFoot && destFoot) {
      destFoot.innerHTML = srcFoot.innerHTML;
      studio._hostFoot = destFoot.textContent;
    }
    const srcMore = node.querySelector(".drawer-more a");
    const destMore = studio.querySelector(".drawer-more a");
    if (srcMore && destMore) {
      destMore.setAttribute("href", srcMore.getAttribute("href") || destMore.getAttribute("href") || "#");
      destMore.textContent = srcMore.textContent;
    }
    const destImage = studio.querySelector(".board-share-image");
    if (destImage && selectedId) destImage.setAttribute("data-share-image", `/share/${selectedId}.png`);
    if (selectedId) prefetchShareImage(selectedId);
    syncShareImageButtons();
  }

  function applyPreview() {
    for (const row of rows) row.classList.remove("is-collapsed");
  }

  function applyAll() {
    if (!data) return;
    if (rangeLabel) rangeLabel.textContent = rangeHeader();
    if (rangeSelect && "value" in rangeSelect) {
      rangeSelect.value = range;
      const option1y = rangeSelect.querySelector('option[value="1y"]');
      if (option1y) option1y.textContent = rangeMenuLabel("1y", data.latest, "");
    }
    for (const node of rows) applyRow(node);
    paintBench();
    sortRows();
    applyFilter();
    applyPreview();
    syncSortUi();
    syncShareImageButtons();
    const selected = selectedTicker();
    if (selected) selectRow(selected);
    window.dispatchEvent(new CustomEvent("abundaince:range", { detail: { range } }));
  }

  function writeUrl() {
    const url = new URL(location.href);
    url.searchParams.set("range", range);
    if (view === "yearly") url.searchParams.set("view", "yearly");
    else url.searchParams.delete("view");
    if (sort === "increase") url.searchParams.delete("sort");
    else url.searchParams.set("sort", sort);
    if (historyOn) url.searchParams.set("history", "1");
    else url.searchParams.delete("history");
    history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    range = parseRange(params.get("range"));
    view = parseView(params.get("view"));
    sort = parseSort(params.get("sort"));
    historyOn = params.get("history") === "1";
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
    const shown = rows.filter((row) => !row.hidden).length;
    if (empty) {
      if (query && shown === 0) {
        empty.hidden = false;
        empty.replaceChildren();
        empty.append("No items match “", query, "”. Try another term, or ");
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "board-empty-clear";
        clear.textContent = "clear search";
        clear.addEventListener("click", () => {
          if (search && "value" in search) search.value = "";
          board.classList.remove("is-searching");
          if (searchToggle) {
            searchToggle.setAttribute("aria-expanded", "false");
            searchToggle.setAttribute("aria-label", "Search prices");
          }
          resortVisible();
        });
        empty.append(clear, ".");
      } else {
        empty.hidden = true;
        empty.replaceChildren();
      }
    }
    applyPreview();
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
    const row = overlayRow(rowMeta(node));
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
    const row = overlayRow(rowMeta(node));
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
    applyPreview();
    syncSortUi();
  }

  const shareImageCache = new Map();
  const shareImageFiles = new Map();

  function shareImageUrl(id) {
    return id ? `/share/${id}.png` : "";
  }

  function shareImageLabel() {
    return range === "2020" && !historyOn ? "Share image" : "Share image · Since Jan 2020";
  }

  function syncShareImageButtons() {
    const label = shareImageLabel();
    for (const button of board.querySelectorAll(".board-share-image")) {
      button.textContent = label;
    }
  }

  function prefetchShareImage(id) {
    const url = shareImageUrl(id);
    if (!url) return Promise.resolve(null);
    if (shareImageFiles.has(id)) return Promise.resolve(shareImageFiles.get(id) || null);
    if (shareImageCache.has(id)) return shareImageCache.get(id) || Promise.resolve(null);
    const pendingFile = fetch(url)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        const file = blob ? new File([blob], `abundaince-${id}.png`, { type: "image/png" }) : null;
        if (file) shareImageFiles.set(id, file);
        return file;
      })
      .catch(() => null);
    shareImageCache.set(id, pendingFile);
    return pendingFile;
  }

  function downloadShareImage(button, id, file, url) {
    const absolute = new URL(url, location.href).toString();
    const link = document.createElement("a");
    link.href = file ? URL.createObjectURL(file) : absolute;
    link.download = file ? file.name : `abundaince-${id || "chart"}.png`;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    if (file) {
      shareStatus(button, "Image saved");
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1500);
      return;
    }
    window.open(absolute, "_blank", "noopener");
    shareStatus(button, "Opened image");
  }

  function shareStatus(button, message) {
    const host = button.closest(".drawer-more");
    const status = host ? host.querySelector(".board-share-status") : null;
    if (!status) return;
    status.textContent = message;
    window.setTimeout(() => {
      if (status.textContent === message) status.textContent = "";
    }, 2200);
  }

  function shareImage(button) {
    const host = button.closest(".board-studio, .ticker") || board;
    const id = host.getAttribute("data-id") || "";
    const url = shareImageUrl(id) || button.getAttribute("data-share-image") || "";
    const title = host.querySelector(".studio-headline, .drawer-headline")?.textContent.trim() || "Price Board";
    const file = shareImageFiles.get(id) || null;
    if (!file) prefetchShareImage(id);
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      const sharing = navigator.share({ files: [file], title, text: `${title} · abundaince.com` });
      if (sharing && typeof sharing.then === "function") {
        sharing.catch((error) => {
          if (error && (error.name === "AbortError" || error.name === "NotAllowedError")) return;
          downloadShareImage(button, id, file, url);
        });
      }
      return;
    }
    if (!file && navigator.share) {
      shareStatus(button, "Preparing image");
      prefetchShareImage(id).then((ready) => {
        if (ready) shareStatus(button, "Tap again to share");
      });
      return;
    }
    downloadShareImage(button, id, file, url);
  }

  async function shareChart(button) {
    const host = button.closest(".board-studio, .ticker") || board;
    const title = host.querySelector(".studio-headline, .drawer-headline")?.textContent.trim() || "Price Board";
    const url = location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: title, url });
        return;
      }
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      const previous = button.textContent;
      button.textContent = "Copied";
      window.setTimeout(() => {
        button.textContent = previous;
      }, 1600);
    } catch {
      // Share is best-effort.
    }
  }

  if (search) search.addEventListener("input", resortVisible);
  if (searchToggle) {
    searchToggle.addEventListener("click", () => {
      const open = board.classList.toggle("is-searching");
      searchToggle.setAttribute("aria-expanded", open ? "true" : "false");
      searchToggle.setAttribute("aria-label", open ? "Close search" : "Search prices");
      if (open && search && "focus" in search) search.focus();
    });
  }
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
  if (rangeSelect) {
    rangeSelect.addEventListener("change", () => {
      range = parseRange(rangeSelect.value);
      writeUrl();
      applyAll();
    });
  }
  board.addEventListener("pointerdown", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const imageBtn = target.closest(".board-share-image");
    if (!imageBtn) return;
    const host = imageBtn.closest(".board-studio, .ticker") || board;
    prefetchShareImage(host.getAttribute("data-id") || "");
  });
  board.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const imageBtn = target.closest(".board-share-image");
    if (imageBtn) {
      event.preventDefault();
      shareImage(imageBtn);
      return;
    }
    const shareBtn = target.closest(".board-share");
    if (shareBtn) {
      event.preventDefault();
      shareChart(shareBtn);
      return;
    }
    const historyRetry = target.closest(".history-retry");
    if (historyRetry) {
      event.preventDefault();
      const packed = selectedTicker() ? rowMeta(selectedTicker()) : null;
      if (packed && packed.history) {
        historyCache.delete(packed.history.id);
        loadHistory(packed).then(() => applyAll());
      }
      return;
    }
    const historyPill = target.closest("[data-history]");
    if (historyPill) {
      event.preventDefault();
      historyOn = historyPill.getAttribute("data-history") === "long";
      if (historyOn) range = "max";
      writeUrl();
      const packed = selectedTicker() ? rowMeta(selectedTicker()) : null;
      if (historyOn && packed && packed.history && !historyReady(packed)) {
        loadHistory(packed).then(() => applyAll());
      } else {
        applyAll();
      }
      return;
    }
    const viewPill = target.closest(".view-pill");
    if (viewPill) {
      view = parseView(viewPill.getAttribute("data-view"));
      writeUrl();
      applyAll();
      return;
    }
    if (target.closest("a, .chart, .chart-legend, .view-pill, .board-plot, .board-readout, .board-sort, .board-range-wrap, .board-range-label, .board-share, .board-share-image, .board-share-status, .board-toolbar, .board-search-toggle, .board-controls")) return;
    const button = target.closest(".ticker-toggle");
    if (!button) return;
    const article = button.closest(".ticker");
    if (article) selectRow(article);
    if (isDesktop()) return;
    const controls = button.getAttribute("aria-controls");
    const drawer = controls ? document.getElementById(controls) : null;
    if (!drawer) return;
    article?.classList.remove("is-collapsed");
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", expanded ? "false" : "true");
    drawer.hidden = expanded;
    if (!expanded) {
      prefetchShareImage(article?.getAttribute("data-id") || "");
      syncShareImageButtons();
    }
  });

  if (typeof desktopQuery.addEventListener === "function") {
    desktopQuery.addEventListener("change", () => applyPreview());
  } else if (typeof desktopQuery.addListener === "function") {
    desktopQuery.addListener(() => applyPreview());
  }

  for (const node of rows) bindPlot(node);
  if (studio) bindPlot(studio);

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
        const packed = selectedTicker() ? rowMeta(selectedTicker()) : null;
        if (historyOn && packed && packed.history && !historyReady(packed)) {
          loadHistory(packed).then(() => applyAll());
        } else {
          applyAll();
        }
      })
      .catch(() => {});
  }
})();
