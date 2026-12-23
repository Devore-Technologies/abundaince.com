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

  function nearestX(data, x) {
    let best = -1;
    let bestDist = Infinity;
    for (let index = 0; index < data.points.length; index += 1) {
      if (data.points[index].reference) continue;
      const dist = Math.abs(data.points[index].x - x);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    }
    return best;
  }

  function pick(chart, data, x, y, limit) {
    if (chart.dataset.snap === "x") return nearestX(data, x);
    return nearest(data, x, y, limit);
  }

  function leadHead(point) {
    const lead = point.lead;
    if (lead.kind === "cpi") {
      return `<p class="tip-value">${escapeHtml(lead.value)}</p><p class="tip-date">${escapeHtml(lead.month)}</p><p class="tip-index">${escapeHtml(lead.index)}</p>`;
    }
    if (lead.kind === "frontier-leader") {
      const changes = Array.isArray(lead.changes) && lead.changes.length
        ? `<p>Leader change: ${escapeHtml(lead.changes.join("; "))}</p>`
        : "";
      const fallback = lead.fallback
        ? `<p>GPT-Ada (max) (ECI 177.39) has no public price; showing highest-ECI priced model.</p>`
        : "";
      return `<p class="tip-value">${escapeHtml(lead.month)} · ${escapeHtml(lead.name)}</p><p>${escapeHtml(lead.org)} · ECI ${escapeHtml(lead.eci)}</p><p>${escapeHtml(lead.blend)}/1M blend (${escapeHtml(lead.input)} in / ${escapeHtml(lead.output)} out)</p><p>Led since ${escapeHtml(lead.since)}</p>${changes}${fallback}`;
    }
    if (lead.kind === "frontier") {
      const mark = lead.record ? "New top score" : "All models";
      const ci = lead.ci ? ` (CI ${escapeHtml(lead.ci)})` : "";
      const org = lead.org ? `<p>${escapeHtml(lead.org)}</p>` : "";
      const source = lead.source
        ? `<p><a href="${escapeHtml(lead.source)}">${escapeHtml(lead.sourceLabel || "Epoch AI")}</a></p>`
        : "";
      return `<p class="tip-kicker">${escapeHtml(mark)}</p><p class="tip-value">${escapeHtml(lead.name)}</p>${org}<p class="tip-date">${escapeHtml(lead.released || point.date)}</p><p>ECI ${escapeHtml(lead.eci)}${ci}</p><p>Input ${escapeHtml(lead.input)} per 1M tokens. Output ${escapeHtml(lead.output)} per 1M tokens.</p><p>Blend ${escapeHtml(lead.blend)} per 1M tokens. ${escapeHtml(lead.formula)}.</p>${source}`;
    }
    const who = [lead.model, lead.vendor].filter(Boolean).join(", ");
    const prices = [lead.input ? `Input ${lead.input}` : "", lead.output ? `Output ${lead.output}` : ""].filter(Boolean).join(". ");
    const links = (point.links || [])
      .filter((item) => item && /^https?:\/\//.test(item.href || ""))
      .map((item) => `<p><a href="${escapeHtml(item.href)}">${escapeHtml(item.label || item.href)}</a></p>`)
      .join("");
    const indexLine = lead.index ? `<p class="tip-index">${escapeHtml(lead.index)}</p>` : "";
    return `<p class="tip-value">${escapeHtml(lead.value)}</p>${who ? `<p>${escapeHtml(who)}</p>` : ""}<p class="tip-date">${escapeHtml(lead.month || point.date)}</p>${prices ? `<p>${escapeHtml(`${prices}.`)}</p>` : ""}${lead.score ? `<p>${escapeHtml(lead.score)}</p>` : ""}${links}${indexLine}`;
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
    tip.classList.remove("leader-tip");
    tip.style.maxHeight = "";
    tip.style.overflow = "";
    openChart = null;
    openIndex = -1;
    document.querySelectorAll(".focus-dot, .focus-cross").forEach((mark) => mark.remove());
    document.querySelectorAll(".leader-readout").forEach((panel) => {
      panel.hidden = true;
      panel.replaceChildren();
    });
  }

  function show(chart, index) {
    const data = read(chart);
    const point = data && data.points[index];
    const series = point && data.series[point.s];
    const svg = chart.querySelector("svg");
    if (!point || !series || !svg) return;
    openChart = chart;
    openIndex = index;
    const seriesNotes = series.notes || [];
    const link = series.url
      ? `<a href="${escapeHtml(series.url)}">${escapeHtml(series.source || "Source")}</a>`
      : escapeHtml(series.source || "");
    const stale = series.stale ? `<p class="tip-stale">Stale</p>` : "";
    const pointLinks = (point.links || [])
      .filter((item) => item && /^https?:\/\//.test(item.href || ""))
      .map((item) => `<p><a href="${escapeHtml(item.href)}">${escapeHtml(item.label || item.href)}</a></p>`)
      .join("");
    const head = point.lead
      ? leadHead(point)
      : point.when
        ? `<p class="tip-kicker">${escapeHtml(series.name || "")}</p><p class="tip-date">${escapeHtml(point.when)}</p><p class="tip-value">${escapeHtml(point.price || "")}</p><p>${escapeHtml(point.since || "")}</p><p>${escapeHtml(point.cpi || "")}</p>`
        : `<p class="tip-kicker">${escapeHtml(series.name || "")}</p><p class="tip-value">${escapeHtml(formatValue(point.value))}</p><p class="tip-date">${escapeHtml(point.date)}</p>`;
    const pointNote = point.lead ? "" : point.note ? `<p class="tip-note">${withLinks(point.note)}</p>` : "";
    const shownLinks = point.lead && point.lead.kind === "token" ? "" : pointLinks;
    const seriesIdLine = series.id ? `<p>Series ID: ${escapeHtml(series.id)}</p>` : "";
    const leader = point.lead && point.lead.kind === "frontier-leader";
    const readout = leader
      ? `${head}<p>${link} · ${escapeHtml(series.updated || "")}</p>`
      : `${head}${stale}${pointNote}${shownLinks}<p>Units: ${escapeHtml(series.units || "")}</p>${seriesIdLine}<p>Frequency: ${escapeHtml(series.frequency || "")}</p><p>Last updated: ${escapeHtml(series.updated || "")}</p><p>Source: ${link}</p>${seriesNotes.map((note) => `<p class="tip-note">${withLinks(note)}</p>`).join("")}`;
    const dock = !!leader;
    const panel = chart.querySelector(".leader-readout");
    tip.classList.toggle("leader-tip", !!leader);
    if (dock && panel) {
      panel.hidden = false;
      panel.innerHTML = readout;
      tip.hidden = true;
    } else {
      if (panel) {
        panel.hidden = true;
        panel.replaceChildren();
      }
      tip.innerHTML = readout;
      tip.hidden = false;
      const rect = svg.getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      const px = rect.left + (point.x / box.width) * rect.width;
      const py = rect.top + (point.y / box.height) * rect.height;
      const width = Math.min(leader ? 280 : 320, window.innerWidth - 16);
      let left = px + 14;
      if (left + width > window.innerWidth - 8) left = px - width - 14;
      left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - width - 8));
      tip.style.width = `${width}px`;
      tip.style.maxHeight = leader ? "none" : "";
      tip.style.overflow = leader ? "visible" : "";
      tip.style.left = `${left}px`;
      tip.style.top = `${Math.max(8, py + 16)}px`;
      const tipRect = tip.getBoundingClientRect();
      if (tipRect.bottom > window.innerHeight - 8) tip.style.top = `${Math.max(8, py - tipRect.height - 16)}px`;
      const placed = tip.getBoundingClientRect();
      if (placed.top < 8) tip.style.top = "8px";
      if (placed.bottom > window.innerHeight - 8) tip.style.top = `${Math.max(8, window.innerHeight - placed.height - 8)}px`;
    }
    document.querySelectorAll(".focus-dot, .focus-cross").forEach((mark) => mark.remove());
    const yAxis = svg.querySelector(".y-axis");
    const xAxis = svg.querySelector(".x-axis");
    if (yAxis && xAxis) {
      const cross = document.createElementNS("http://www.w3.org/2000/svg", "line");
      cross.setAttribute("class", "focus-cross");
      cross.setAttribute("x1", String(point.x));
      cross.setAttribute("x2", String(point.x));
      cross.setAttribute("y1", yAxis.getAttribute("y1") || "0");
      cross.setAttribute("y2", xAxis.getAttribute("y1") || "0");
      cross.setAttribute("stroke", "var(--ink)");
      cross.setAttribute("stroke-width", "1.25");
      cross.setAttribute("stroke-dasharray", "3 3");
      cross.setAttribute("pointer-events", "none");
      svg.appendChild(cross);
    }
    const mates = point.modelId
      ? data.points.filter((item) => item.modelId === point.modelId)
      : [point];
    for (const mate of mates) {
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("class", "focus-dot");
      dot.setAttribute("cx", String(mate.x));
      dot.setAttribute("cy", String(mate.y));
      dot.setAttribute("r", "7");
      dot.setAttribute("fill", "none");
      dot.setAttribute("stroke", "var(--ink)");
      dot.setAttribute("stroke-width", "2.5");
      svg.appendChild(dot);
    }
  }

  document.querySelectorAll("figure.chart").forEach((chart) => {
    if (chart.classList.contains("board-chart") || chart.classList.contains("helps-chart")) return;
    const svg = chart.querySelector("svg");
    if (!svg) return;
    let hovering = false;
    let touchShownAt = 0;
    chart.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch" && chart.dataset.monthSnap !== "1") return;
      hovering = true;
      const data = read(chart);
      if (!data) return;
      const at = svgPoint(svg, event.clientX, event.clientY);
      const index = pick(chart, data, at.x, at.y, 42);
      if (index >= 0) show(chart, index);
    });
    chart.addEventListener("pointerup", (event) => {
      if (event.pointerType !== "touch") return;
      const data = read(chart);
      if (!data) return;
      const at = svgPoint(svg, event.clientX, event.clientY);
      const index = pick(chart, data, at.x, at.y, 90);
      if (index < 0) return;
      touchShownAt = Date.now();
      if (openChart === chart && openIndex === index && !tip.hidden) hide();
      else show(chart, index);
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
      if (hovering || Date.now() - touchShownAt < 700) {
        hovering = false;
        return;
      }
      const data = read(chart);
      if (!data) return;
      const at = svgPoint(svg, event.clientX, event.clientY);
      const index = pick(chart, data, at.x, at.y, 90);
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
    if (event.key === "Escape") {
      hide();
      closeCite();
    }
  });

  let openCiteButton = null;

  function citeTip(button) {
    const id = button.getAttribute("aria-describedby");
    return id ? document.getElementById(id) : null;
  }

  function placeCite(node, anchor) {
    const rect = anchor.getBoundingClientRect();
    const pad = 16;
    const viewport = document.documentElement.clientWidth;
    const maxWidth = Math.max(0, viewport - pad * 2);
    node.style.boxSizing = "border-box";
    node.style.maxWidth = `${maxWidth}px`;
    node.style.width = `${Math.min(288, maxWidth)}px`;
    const width = node.getBoundingClientRect().width;
    let left = rect.left;
    if (left + width > viewport - pad) left = viewport - width - pad;
    node.style.left = `${Math.max(pad, left)}px`;
    node.style.top = `${rect.bottom + 8}px`;
    let box = node.getBoundingClientRect();
    if (box.right > viewport - pad) node.style.left = `${Math.max(pad, viewport - box.width - pad)}px`;
    box = node.getBoundingClientRect();
    if (box.left < pad) node.style.left = `${pad}px`;
    const placed = node.getBoundingClientRect();
    if (placed.bottom > window.innerHeight - 8) node.style.top = `${Math.max(8, rect.top - placed.height - 8)}px`;
  }

  function closeCite(button) {
    const current = button || openCiteButton;
    if (!current) return;
    const node = citeTip(current);
    if (node) {
      node.classList.remove("is-open");
      node.style.left = "";
      node.style.top = "";
      node.style.width = "";
      node.style.maxWidth = "";
      node.style.boxSizing = "";
    }
    current.setAttribute("aria-expanded", "false");
    if (!button || button === openCiteButton) openCiteButton = null;
  }

  function openCite(button) {
    const node = citeTip(button);
    if (!node) return;
    if (openCiteButton && openCiteButton !== button) closeCite(openCiteButton);
    node.classList.add("is-open");
    button.setAttribute("aria-expanded", "true");
    placeCite(node, button);
    openCiteButton = button;
  }

  function csvCell(value) {
    const text = String(value ?? "");
    if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
    return text;
  }

  function downloadCsv(chart) {
    const data = read(chart);
    if (!data) return;
    const leader = data.points.some((point) => point.lead && point.lead.kind === "frontier-leader");
    const frontier = data.points.some((point) => point.lead && point.lead.kind === "frontier");
    const lines = leader
      ? ["month,as_of,model,organization,eci,input_per_1m,output_per_1m,blend_per_1m,leader_since,priced_fallback"]
      : frontier
      ? ["date,model,organization,eci,eci_ci,input_per_1m,output_per_1m,blend_per_1m,formula,record_setter,source"]
      : ["date,series,series_id,value,units,source,updated,note"];
    const seen = new Set();
    for (const point of data.points) {
      if (leader) {
        const lead = point.lead || {};
        lines.push([
          lead.month,
          point.date,
          lead.name,
          lead.org,
          lead.eci,
          lead.input,
          lead.output,
          lead.blend,
          lead.since,
          lead.fallback ? "yes" : "no",
        ].map(csvCell).join(","));
        continue;
      }
      if (frontier) {
        const key = point.modelId || `${point.date}:${point.s}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const lead = point.lead || {};
        lines.push([
          point.date,
          lead.name,
          lead.org,
          lead.eci,
          lead.ci,
          lead.input,
          lead.output,
          lead.blend,
          lead.formula,
          lead.record ? "yes" : "no",
          lead.source,
        ].map(csvCell).join(","));
        continue;
      }
      const series = data.series[point.s] || {};
      lines.push([point.date, series.name, series.id, point.value, series.units, series.source, series.updated, point.note].map(csvCell).join(","));
    }
    const blob = new Blob([`${lines.join("\n")}\n`], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const name = (data.series[0] && data.series[0].id) || "chart";
    link.href = url;
    link.download = `${name}.csv`.replace(/[^\w.-]+/g, "-");
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  document.querySelectorAll("button.cite").forEach((button) => {
    const node = citeTip(button);
    if (!node) return;
    let openedAt = 0;
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      openCite(button);
      openedAt = Date.now();
    });
    button.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "touch") return;
      const next = event.relatedTarget;
      if (next instanceof Node && node.contains(next)) return;
      closeCite(button);
    });
    node.addEventListener("pointerleave", (event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && (next === button || button.contains(next))) return;
      closeCite(button);
    });
    button.addEventListener("focus", () => openCite(button));
    button.addEventListener("blur", () => {
      window.setTimeout(() => {
        const active = document.activeElement;
        if (active === button || (active instanceof Node && node.contains(active))) return;
        closeCite(button);
      }, 0);
    });
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Date.now() - openedAt < 400 && button.getAttribute("aria-expanded") === "true") return;
      if (button.getAttribute("aria-expanded") === "true") closeCite(button);
      else openCite(button);
    });
  });

  document.querySelectorAll("figure.chart .csv").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const chart = button.closest("figure.chart");
      if (chart) downloadCsv(chart);
    });
  });
})();
