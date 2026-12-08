(() => {
  const tip = document.createElement("div");
  tip.id = "chart-tip";
  tip.className = "tooltip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.appendChild(tip);

  let openChart = null;
  let openIndex = -1;

  function read(chart) {
    const node = chart.querySelector(".chart-data");
    if (!node || !node.textContent) return null;
    try {
      return JSON.parse(node.textContent);
    } catch {
      return null;
    }
  }

  function svgPoint(svg, clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    const box = svg.viewBox.baseVal;
    const width = box && box.width ? box.width : rect.width;
    const height = box && box.height ? box.height : rect.height;
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * width,
      y: ((clientY - rect.top) / rect.height) * height,
    };
  }

  function nearest(data, x, y, limit) {
    let best = -1;
    let bestDist = limit;
    for (let index = 0; index < data.points.length; index += 1) {
      const point = data.points[index];
      const dist = Math.hypot(point.x - x, point.y - y);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    }
    return best;
  }

  function formatValue(value) {
    if (!Number.isFinite(value)) return "";
    const text = value.toFixed(6).replace(/\.?0+$/, "");
    return text === "-0" ? "0" : text;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function withLinks(value) {
    return escapeHtml(value).replace(/https?:\/\/[^\s<]+/g, (url) => {
      const clean = url.replace(/[),.;]+$/u, "");
      return `<a href="${clean}">${clean}</a>${url.slice(clean.length)}`;
    });
  }

  function hide() {
    tip.hidden = true;
    openChart = null;
    openIndex = -1;
    document.querySelectorAll(".focus-dot").forEach((dot) => dot.remove());
  }

  function show(chart, index) {
    const data = read(chart);
    const point = data && data.points[index];
    const series = point && data.series[point.s];
    const svg = chart.querySelector("svg");
    if (!point || !series || !svg) return;
    openChart = chart;
    openIndex = index;
    const notes = [];
    if (point.note) notes.push(point.note);
    for (const note of series.notes || []) notes.push(note);
    const link = series.url
      ? `<a href="${escapeHtml(series.url)}">${escapeHtml(series.source || "Source")}</a>`
      : escapeHtml(series.source || "");
    const stale = series.stale ? `<p class="tip-stale">Stale</p>` : "";
    const pointLinks = (point.links || [])
      .filter((item) => item && /^https?:\/\//.test(item.href || ""))
      .map((item) => `<p><a href="${escapeHtml(item.href)}">${escapeHtml(item.label || item.href)}</a></p>`)
      .join("");
    tip.innerHTML = `<p class="tip-kicker">${escapeHtml(series.name || "")}</p><p class="tip-value">${escapeHtml(formatValue(point.value))}</p><p class="tip-date">${escapeHtml(point.date)}</p>${stale}<p>Units: ${escapeHtml(series.units || "")}</p><p>Series ID: ${escapeHtml(series.id || "none")}</p><p>Frequency: ${escapeHtml(series.frequency || "")}</p><p>Last updated: ${escapeHtml(series.updated || "")}</p><p>Source: ${link}</p>${notes.map((note) => `<p class="tip-note">${withLinks(note)}</p>`).join("")}${pointLinks}`;
    tip.hidden = false;
    const rect = svg.getBoundingClientRect();
    const box = svg.viewBox.baseVal;
    const px = rect.left + (point.x / box.width) * rect.width;
    const py = rect.top + (point.y / box.height) * rect.height;
    const width = Math.min(320, window.innerWidth - 16);
    let left = px + 14;
    if (left + width > window.innerWidth - 8) left = Math.max(8, px - width - 14);
    tip.style.width = `${width}px`;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, py + 16)}px`;
    const tipRect = tip.getBoundingClientRect();
    if (tipRect.bottom > window.innerHeight - 8) tip.style.top = `${Math.max(8, py - tipRect.height - 16)}px`;
    document.querySelectorAll(".focus-dot").forEach((dot) => dot.remove());
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("class", "focus-dot");
    dot.setAttribute("cx", String(point.x));
    dot.setAttribute("cy", String(point.y));
    dot.setAttribute("r", "7");
    dot.setAttribute("fill", "none");
    dot.setAttribute("stroke", "#102033");
    dot.setAttribute("stroke-width", "2.5");
    svg.appendChild(dot);
  }

  document.querySelectorAll("figure.chart").forEach((chart) => {
    const svg = chart.querySelector("svg");
    if (!svg) return;
    let hovering = false;
    chart.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      hovering = true;
      const data = read(chart);
      if (!data) return;
      const at = svgPoint(svg, event.clientX, event.clientY);
      const index = nearest(data, at.x, at.y, 42);
      if (index >= 0) show(chart, index);
    });
    chart.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch") return;
      const next = event.relatedTarget;
      if (next instanceof Node && tip.contains(next)) return;
      hide();
    });
    chart.addEventListener("click", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("a, button, summary")) return;
      if (hovering) {
        hovering = false;
        return;
      }
      const data = read(chart);
      if (!data) return;
      const at = svgPoint(svg, event.clientX, event.clientY);
      const index = nearest(data, at.x, at.y, 90);
      if (index < 0) {
        hide();
        return;
      }
      if (openChart === chart && openIndex === index && !tip.hidden) hide();
      else show(chart, index);
    });
    chart.addEventListener("keydown", (event) => {
      const data = read(chart);
      if (!data || data.points.length === 0) return;
      if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End", "Escape"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Escape") {
        hide();
        return;
      }
      let index = openChart === chart ? openIndex : -1;
      const step = event.shiftKey ? 12 : 1;
      if (event.key === "Home" || index < 0) index = 0;
      else if (event.key === "End") index = data.points.length - 1;
      else if (event.key === "ArrowRight" || event.key === "ArrowDown") index = Math.min(data.points.length - 1, index + step);
      else index = Math.max(0, index - step);
      show(chart, index);
    });
  });

  tip.addEventListener("pointerleave", () => hide());
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
})();
