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

  function restReadout(block) {
    const figure = visibleFigure(block);
    const data = read(figure);
    if (!data) return;
    const cpi = data.series.find((row) => row.id === "headline-cpi");
    const last = data.months.length - 1;
    const date = data.months[last];
    const cpiValue = cpi && cpi.percents[last];
    const readout = block.querySelector(".century-readout");
    if (readout && date) {
      readout.textContent = cpiValue == null
        ? `${formatMonth(date)} · Official CPI no published value`
        : `${formatMonth(date)} · Official CPI ${signed(cpiValue)}`;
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
    const cpiValue = cpi ? cpi.percents[monthIndex] : null;
    const itemText = itemValue == null ? "no published value" : signed(itemValue);
    const cpiText = cpiValue == null ? "no published value" : signed(cpiValue);
    readout.textContent = `${formatMonth(date)} · ${item.title} ${itemText} · Official CPI ${cpiText}`;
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
    const top = (plot.top / height) * rect.height;
    const bottom = (plot.bottom / height) * rect.height;
    const px = (x / width) * rect.width;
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

  function setWindow(windowId) {
    root.setAttribute("data-window", windowId);
    for (const button of root.querySelectorAll(".century-pill")) {
      button.setAttribute("aria-pressed", button.getAttribute("data-window") === windowId ? "true" : "false");
    }
    for (const block of root.querySelectorAll(".century-window")) {
      block.hidden = block.getAttribute("data-window") !== windowId;
    }
    const units = root.querySelector(".century-units");
    if (units) units.textContent = windowId === "2020" ? "% change since Jan 2020" : "% change since Jan 2000";
    const since = root.querySelector(".century-since");
    if (since) since.textContent = windowId === "2020" ? "since Jan 2020" : "since Jan 2000";
    const block = visibleWindow();
    if (block) lockSeries(block, "");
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

  function seriesAt(data, x, y) {
    const month = nearestMonth(data, x);
    if (y == null) return { month, id: "" };
    let best = "";
    let bestDist = 28;
    for (const row of data.series) {
      const value = row.percents[month];
      if (value == null) continue;
      const plot = data.plot;
      const values = data.series.flatMap((item) => item.percents.filter((point) => point != null));
      const min = Math.min(0, ...values);
      const max = Math.max(0, ...values);
      const pad = (max - min) * 0.08;
      const yMin = min - pad;
      const yMax = max + pad;
      const py = plot.top + ((yMax - value) / (yMax - yMin)) * (plot.bottom - plot.top);
      const dist = Math.abs(py - y);
      if (dist < bestDist) {
        best = row.id;
        bestDist = dist;
      }
    }
    return { month, id: best };
  }

  root.addEventListener("click", (event) => {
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
