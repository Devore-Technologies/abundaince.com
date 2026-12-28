(() => {
  const root = document.querySelector(".century");
  if (!root) return;
  const charts = window.FAN_CHARTS || {};

  function hydrate() {
    for (const figure of root.querySelectorAll("figure.century-chart")) {
      if (figure.querySelector("svg")) continue;
      const block = figure.closest(".century-window");
      const windowId = block && block.getAttribute("data-window");
      const size = figure.getAttribute("data-fan-size");
      const pack = charts[`${windowId}-${size}`];
      if (!pack) continue;
      figure.insertAdjacentHTML("afterbegin", pack.svg);
      const script = document.createElement("script");
      script.type = "application/json";
      script.className = "fan-data";
      script.textContent = JSON.stringify(pack.payload);
      figure.appendChild(script);
    }
  }

  hydrate();

  let maxLoading = null;
  let wantedWindow = root.getAttribute("data-window") || "2000";

  function loadMaxCharts() {
    if (charts["max-360"] && charts["max-720"] && charts["max-1100"]) return Promise.resolve();
    if (maxLoading) return maxLoading;
    maxLoading = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="/fan-charts-max.js"]');
      const onReady = () => {
        const extra = window.FAN_CHARTS_MAX || {};
        for (const key of Object.keys(extra)) charts[key] = extra[key];
        hydrate();
        resolve();
      };
      const onError = () => {
        maxLoading = null;
        reject(new Error("Max fan charts failed to load"));
      };
      if (existing) {
        if (window.FAN_CHARTS_MAX) {
          onReady();
          return;
        }
        existing.addEventListener("load", onReady, { once: true });
        existing.addEventListener("error", onError, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "/fan-charts-max.js";
      script.async = true;
      script.addEventListener("load", onReady, { once: true });
      script.addEventListener("error", onError, { once: true });
      document.head.appendChild(script);
    });
    return maxLoading;
  }

  function loadErrorNode() {
    return root.querySelector(".century-window[data-window='max'] .century-load-error");
  }

  function hideLoadError() {
    const node = loadErrorNode();
    if (node) node.hidden = true;
  }

  function showLoadError() {
    const node = loadErrorNode();
    if (node) node.hidden = false;
  }

  function visibleWindow() {
    return root.querySelector(`.century-window[data-window="${root.getAttribute("data-window") || "2000"}"]`);
  }

  function visibleFigure(block) {
    return [...block.querySelectorAll("figure.century-chart")].find((figure) => figure.offsetParent !== null)
      || block.querySelector("figure.century-chart");
  }

  function read(figure) {
    const node = figure && figure.querySelector(".fan-data");
    if (!node || !node.textContent) return null;
    try {
      return JSON.parse(node.textContent);
    } catch {
      return null;
    }
  }

  function svgX(svg, clientX) {
    const rect = svg.getBoundingClientRect();
    const box = svg.viewBox.baseVal;
    const width = box && box.width ? box.width : rect.width;
    if (!rect.width) return 0;
    return ((clientX - rect.left) / rect.width) * width;
  }

  function nearestMonth(data, x) {
    let best = 0;
    let bestDist = Infinity;
    for (let index = 0; index < data.xs.length; index += 1) {
      const dist = Math.abs(data.xs[index] - x);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    }
    return best;
  }

  function formatMonth(date) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = months[Number(date.slice(5, 7)) - 1] || date;
    return `${month} ${date.slice(0, 4)}`;
  }

  function signed(value) {
    const mag = (Math.round(Math.abs(value) * 10) / 10).toFixed(1);
    return `${value < 0 ? "−" : "+"}${mag}%`;
  }

  function setHighlight(block, id, locked) {
    const figures = block.querySelectorAll("figure.century-chart");
    for (const figure of figures) {
      if (locked) figure.setAttribute("data-active", id || "");
      const svg = figure.querySelector("svg");
      if (!svg) continue;
      const nodes = svg.querySelectorAll("[data-series]");
      for (const node of nodes) {
        const match = !id || node.getAttribute("data-series") === id;
        node.setAttribute("data-dim", match ? "false" : "true");
      }
    }
    for (const row of block.querySelectorAll(".century-rank-row")) {
      row.setAttribute("aria-pressed", locked && row.getAttribute("data-series") === id ? "true" : "false");
    }
  }

  function rebasePercent(current, start) {
    if (current == null || start == null) return null;
    const currentIndex = 100 * (1 + current / 100);
    const startIndex = 100 * (1 + start / 100);
    if (!(startIndex > 0)) return null;
    return (currentIndex / startIndex - 1) * 100;
  }

  function restReadout(block) {
    const figure = visibleFigure(block);
    const data = read(figure);
    if (!data) return;
    const cpi = data.series.find((row) => row.id === "headline-cpi");
    const last = data.months.length - 1;
    const date = data.months[last];
    const cpiValue = cpi && cpi.percents[last];
    const readout = block.querySelector(".century-readout");
    const cpiStart = data.window === "max" && cpi && cpi.startDate
      ? ` from ${formatMonth(cpi.startDate)}`
      : "";
    if (readout && date) {
      readout.textContent = cpiValue == null
        ? `${formatMonth(date)} · Official CPI no published value${cpiStart}`
        : `${formatMonth(date)} · Official CPI ${signed(cpiValue)}${cpiStart}`;
    }
    hideCrosshair(block);
  }

  function showReadout(block, data, monthIndex, seriesId) {
    const date = data.months[monthIndex];
    const cpi = data.series.find((row) => row.id === "headline-cpi");
    const item = data.series.find((row) => row.id === seriesId) || cpi;
    const readout = block.querySelector(".century-readout");
    if (!readout || !date || !item) return;
    const itemValue = item.percents[monthIndex];
    const cpiStartDate = data.window === "max" && item.id !== "headline-cpi" && item.startDate
      ? item.startDate
      : (cpi && cpi.startDate);
    const cpiStartMonth = cpi && cpiStartDate ? data.months.indexOf(cpiStartDate) : -1;
    const cpiAtStart = cpiStartMonth >= 0 && cpi ? cpi.percents[cpiStartMonth] : null;
    const cpiRaw = cpi ? cpi.percents[monthIndex] : null;
    const cpiValue = data.window === "max" && item.id !== "headline-cpi"
      ? rebasePercent(cpiRaw, cpiAtStart)
      : cpiRaw;
    const itemText = itemValue == null ? "no published value" : signed(itemValue);
    const cpiText = cpiValue == null ? "no published value" : signed(cpiValue);
    const start = data.window === "max" && item.startDate
      ? ` from ${formatMonth(item.startDate)}`
      : "";
    const cpiStart = data.window === "max" && cpiStartDate
      ? ` from ${formatMonth(cpiStartDate)}`
      : "";
    readout.textContent = `${formatMonth(date)} · ${item.title} ${itemText}${start} · Official CPI ${cpiText}${cpiStart}`;
    const x = data.xs[monthIndex];
    const hair = block.querySelector(".century-crosshair");
    const figure = visibleFigure(block);
    const svg = figure && figure.querySelector("svg");
    if (!hair || !svg || x == null) return;
    const rect = svg.getBoundingClientRect();
    const box = svg.viewBox.baseVal;
    const width = box && box.width ? box.width : rect.width;
    const height = box && box.height ? box.height : rect.height;
    const plot = data.plot;
    const left = (plot.left / width) * rect.width;
    const right = (plot.right / width) * rect.width;
    const top = (plot.top / height) * rect.height;
    const bottom = (plot.bottom / height) * rect.height;
    const px = Math.min(right, Math.max(left, (x / width) * rect.width));
    const winRect = block.getBoundingClientRect();
    hair.hidden = false;
    hair.style.left = `${rect.left - winRect.left + px}px`;
    hair.style.top = `${rect.top - winRect.top + top}px`;
    hair.style.height = `${Math.max(0, bottom - top)}px`;
  }

  function hideCrosshair(block) {
    const hair = block.querySelector(".century-crosshair");
    if (hair) hair.hidden = true;
  }

  function applyWindowCopy(windowId) {
    const block = visibleWindow();
    const figure = block && visibleFigure(block);
    const data = figure && read(figure);
    const units = root.querySelector(".century-units");
    const since = root.querySelector(".century-since");
    if (units) {
      units.textContent = data && data.units
        ? data.units
        : windowId === "max"
          ? "% change from each series' first published month"
          : windowId === "2020"
            ? "% change since Jan 2020"
            : "% change since Jan 2000";
    }
    if (since) {
      since.textContent = data && data.since
        ? data.since
        : windowId === "max"
          ? "from each series' first published month"
          : windowId === "2020"
            ? "since Jan 2020"
            : "since Jan 2000";
    }
  }

  function setWindow(windowId) {
    wantedWindow = windowId;
    const go = () => {
      if (wantedWindow !== windowId) return;
      root.setAttribute("data-window", windowId);
      for (const button of root.querySelectorAll(".century-pill")) {
        button.setAttribute("aria-pressed", button.getAttribute("data-window") === windowId ? "true" : "false");
      }
      for (const block of root.querySelectorAll(".century-window")) {
        block.hidden = block.getAttribute("data-window") !== windowId;
      }
      applyWindowCopy(windowId);
      const block = visibleWindow();
      if (block) lockSeries(block, "");
    };
    if (windowId === "max") {
      hideLoadError();
      loadMaxCharts().then(() => {
        hideLoadError();
        go();
      }).catch(() => {
        if (wantedWindow !== "max") return;
        showLoadError();
      });
      return;
    }
    hideLoadError();
    go();
  }

  function lockSeries(block, id) {
    setHighlight(block, id, true);
    const figure = visibleFigure(block);
    const data = read(figure);
    if (!data) return;
    if (!id) {
      restReadout(block);
      return;
    }
    showReadout(block, data, data.months.length - 1, id);
  }

  function yOfValue(data, value) {
    const plot = data.plot;
    const yMin = data.yMin;
    const yMax = data.yMax;
    if (data.scale === "log-index" && yMin > 0 && yMax > 0) {
      const index = 100 * (1 + value / 100);
      if (!(index > 0)) return plot.bottom;
      return plot.top + ((Math.log10(yMax) - Math.log10(index)) / (Math.log10(yMax) - Math.log10(yMin))) * (plot.bottom - plot.top);
    }
    if (typeof yMin === "number" && typeof yMax === "number" && yMax !== yMin) {
      return plot.top + ((yMax - value) / (yMax - yMin)) * (plot.bottom - plot.top);
    }
    const values = data.series.flatMap((item) => item.percents.filter((point) => point != null));
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values);
    const pad = (max - min) * 0.08;
    const lo = min - pad;
    const hi = max + pad;
    return plot.top + ((hi - value) / (hi - lo)) * (plot.bottom - plot.top);
  }

  function seriesAt(data, x, y) {
    const month = nearestMonth(data, x);
    if (y == null) return { month, id: "" };
    let best = "";
    let bestDist = 28;
    for (const row of data.series) {
      const value = row.percents[month];
      if (value == null) continue;
      const py = yOfValue(data, value);
      const dist = Math.abs(py - y);
      if (dist < bestDist) {
        best = row.id;
        bestDist = dist;
      }
    }
    return { month, id: best };
  }

  root.addEventListener("click", (event) => {
    const retry = event.target.closest(".century-retry");
    if (retry) {
      setWindow("max");
      return;
    }
    const pill = event.target.closest(".century-pill");
    if (pill) {
      setWindow(pill.getAttribute("data-window") || "2000");
      return;
    }
    const row = event.target.closest(".century-rank-row");
    if (row) {
      const block = row.closest(".century-window");
      const id = row.getAttribute("data-series") || "";
      const on = row.getAttribute("aria-pressed") === "true";
      lockSeries(block, on ? "" : id);
    }
  });

  for (const figure of root.querySelectorAll("figure.century-chart")) {
    figure.addEventListener("pointerdown", () => figure.focus({ preventScroll: true }));
    figure.addEventListener("pointermove", (event) => {
      const block = figure.closest(".century-window");
      const svg = figure.querySelector("svg");
      const data = read(figure);
      if (!block || !svg || !data) return;
      const x = svgX(svg, event.clientX);
      const rect = svg.getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      const height = box && box.height ? box.height : rect.height;
      const y = ((event.clientY - rect.top) / rect.height) * height;
      const active = figure.getAttribute("data-active") || "";
      const found = seriesAt(data, x, y);
      const id = active || found.id || "headline-cpi";
      if (!active) setHighlight(block, found.id || "", false);
      showReadout(block, data, found.month, id);
    });
    figure.addEventListener("pointerleave", () => {
      const block = figure.closest(".century-window");
      if (!block) return;
      const active = figure.getAttribute("data-active") || "";
      setHighlight(block, active, Boolean(active));
      if (!active) restReadout(block);
    });
    figure.addEventListener("click", (event) => {
      const block = figure.closest(".century-window");
      const svg = figure.querySelector("svg");
      const data = read(figure);
      if (!block || !svg || !data) return;
      const target = event.target.closest("[data-series]");
      if (target && target.getAttribute("data-series")) {
        const id = target.getAttribute("data-series");
        const on = figure.getAttribute("data-active") === id;
        lockSeries(block, on ? "" : id);
        return;
      }
      const x = svgX(svg, event.clientX);
      const rect = svg.getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      const height = box && box.height ? box.height : rect.height;
      const y = ((event.clientY - rect.top) / rect.height) * height;
      const found = seriesAt(data, x, y);
      if (found.id) {
        const on = figure.getAttribute("data-active") === found.id;
        lockSeries(block, on ? "" : found.id);
      }
    });
    figure.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Escape") return;
      const block = figure.closest(".century-window");
      const data = read(figure);
      if (!block || !data) return;
      if (event.key === "Escape") {
        setHighlight(block, "");
        restReadout(block);
        return;
      }
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      const current = Number(figure.getAttribute("data-month") || data.months.length - 1);
      const next = Math.max(0, Math.min(data.months.length - 1, current + step));
      figure.setAttribute("data-month", String(next));
      const id = figure.getAttribute("data-active") || "headline-cpi";
      showReadout(block, data, next, id);
    });
  }

  const ready = visibleWindow();
  if (ready) restReadout(ready);
})();
