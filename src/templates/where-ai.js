(() => {
  const root = document.querySelector(".where-ai");
  if (!root) return;
  const timers = new WeakMap();
  let pending = null;
  let raf = 0;

  function lifeText(tokens) {
    if (tokens === 1000000) return `10 novels: $60.00 → $0.07`;
    if (tokens === 100000) return `1 book: $6.00 → $0.007`;
    return `1 email: $0.03 → $0.000035`;
  }

  function setPressed(buttons, attr, value) {
    for (const button of buttons) {
      button.setAttribute("aria-pressed", button.getAttribute(attr) === value ? "true" : "false");
    }
  }

  function visibleFigure(card) {
    return [...card.querySelectorAll("figure.helps-chart")].find((figure) => figure.offsetParent !== null) || card.querySelector("figure.helps-chart");
  }

  function read(figure) {
    const node = figure && figure.querySelector(".helps-data");
    if (!node || !node.textContent) return null;
    try {
      return JSON.parse(node.textContent);
    } catch {
      return null;
    }
  }

  function readAudio(card) {
    const node = card.querySelector(".helps-audio-data");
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

  function nearest(points, x) {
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

  function readoutFor(card, point) {
    if (card.id === "ai-compute-cost") {
      return `${point.when} · ${point.name} ${point.price} · ${point.model}`;
    }
    if (card.id === "fda-ai-devices") {
      return `${point.label} · ${point.total} authorizations · ${point.radiology} radiology`;
    }
    return "";
  }

  function restReadout(card) {
    const figure = visibleFigure(card);
    const data = read(figure);
    const points = data && data.points ? data.points : [];
    if (card.id === "ai-compute-cost") {
      const last = [...points].reverse().find((point) => point.s === 0) || points.at(-1);
      if (last) card.querySelector(".helps-readout").innerHTML = readoutFor(card, last);
      return;
    }
    const last = points.at(-1);
    if (last) {
      const readout = card.querySelector(".helps-readout");
      if (readout) readout.textContent = readoutFor(card, last);
    }
  }

  function showScrub(card, point) {
    const readout = card.querySelector(".helps-readout");
    const cross = card.querySelector(".helps-crosshair");
    const figure = visibleFigure(card);
    const svg = figure && figure.querySelector("svg");
    const clip = card.querySelector(".helps-plot-clip") || card.querySelector(".helps-plot");
    if (!readout || !svg || !clip) return;
    readout.textContent = readoutFor(card, point);
    if (cross) {
      const rect = svg.getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      const clipRect = clip.getBoundingClientRect();
      const px = rect.left + (point.x / box.width) * rect.width - clipRect.left;
      cross.hidden = false;
      cross.style.transform = `translate3d(${px.toFixed(1)}px,0,0)`;
    }
  }

  function clearScrub(card) {
    const cross = card.querySelector(".helps-crosshair");
    if (cross) {
      cross.hidden = true;
      cross.style.transform = "translate3d(-999px,0,0)";
    }
    restReadout(card);
  }

  function bindPlot(card) {
    const plot = card.querySelector(".helps-plot");
    if (!plot || plot.dataset.bound) return;
    plot.dataset.bound = "true";
    plot.addEventListener("pointermove", (event) => {
      pending = { card, clientX: event.clientX };
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          const figure = visibleFigure(pending.card);
          const svg = figure && figure.querySelector("svg");
          const data = read(figure);
          if (!svg || !data || !data.points.length) return;
          const index = nearest(data.points, svgX(svg, pending.clientX));
          if (index >= 0) showScrub(pending.card, data.points[index]);
        });
      }
    });
    plot.addEventListener("pointerleave", () => {
      pending = null;
      clearScrub(card);
    });
    plot.addEventListener("pointerup", () => {
      pending = null;
      clearScrub(card);
    });
  }

  function applyScale(card, scale) {
    card.setAttribute("data-scale", scale);
    setPressed([...card.querySelectorAll("[data-scale].helps-seg-btn, [data-scale].helps-pill")], "data-scale", scale);
    for (const figure of card.querySelectorAll("figure.helps-chart")) {
      const isLog = figure.classList.contains("scale-log");
      figure.hidden = scale === "log" ? !isLog : isLog;
    }
    restReadout(card);
  }

  function applyMinutes(card, minutes) {
    const audio = readAudio(card) || {};
    const row = audio[minutes] || audio["60"];
    if (!row) return;
    card.setAttribute("data-minutes", minutes);
    setPressed([...card.querySelectorAll("[data-minutes]")], "data-minutes", minutes);
    const human = card.querySelector(".helps-human-cost");
    const ai = card.querySelector(".helps-ai-cost");
    if (human) human.textContent = row.human;
    if (ai) ai.textContent = row.ai;
    const stat = card.querySelector(".helps-stat");
    const hint = card.querySelector(".helps-stat-hint");
    const length = row.length || "1 hour";
    if (stat) stat.textContent = `${row.human} vs ${row.ai}`;
    if (hint) hint.textContent = `for ${length} of audio in Dec 2026 · human $1.99/min vs AI APIs $0.0045–$0.006/min`;
  }

  function report(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(timers.get(button));
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");
    const message = ok ? "Copied" : "Copy failed";
    if (tip) {
      tip.textContent = "";
      void button.offsetWidth;
      button.setAttribute(ok ? "data-copied" : "data-failed", "");
      requestAnimationFrame(() => {
        tip.textContent = message;
      });
    }
    timers.set(button, setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      if (tip) tip.textContent = "";
    }, 1600));
  }

  async function share(button) {
    const text = button.getAttribute("data-share") || "";
    const url = button.getAttribute("data-url") || "";
    const message = `${text} ${url}`.trim();
    if (navigator.share) {
      try {
        await navigator.share({ text: message, url });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(message);
      report(button, true);
    } catch {
      try {
        const field = document.createElement("textarea");
        field.value = message;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.left = "-9999px";
        document.body.appendChild(field);
        field.select();
        report(button, document.execCommand("copy"));
        field.remove();
      } catch {
        report(button, false);
      }
    }
  }

  root.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const jump = target.closest(".helps-jump a");
    if (jump && jump.hash) {
      const dest = document.querySelector(jump.hash);
      if (dest) {
        event.preventDefault();
        dest.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
        history.replaceState(null, "", jump.hash);
      }
      return;
    }
    const shareBtn = target.closest(".helps-share");
    if (shareBtn) {
      share(shareBtn);
      return;
    }
    const scaleBtn = target.closest("[data-scale].helps-seg-btn, [data-scale].helps-pill");
    if (scaleBtn) {
      const card = scaleBtn.closest(".helps-card");
      if (card) applyScale(card, scaleBtn.getAttribute("data-scale") || "linear");
      return;
    }
    const lifeBtn = target.closest("[data-life]");
    if (lifeBtn) {
      const card = lifeBtn.closest(".helps-card");
      const tokens = lifeBtn.getAttribute("data-life") || "1000000";
      if (card) {
        card.setAttribute("data-life", tokens);
        setPressed([...card.querySelectorAll("[data-life]")], "data-life", tokens);
        const line = card.querySelector(".helps-life");
        if (line) line.textContent = lifeText(Number(tokens));
      }
      return;
    }
    const minBtn = target.closest("[data-minutes]");
    if (minBtn) {
      const card = minBtn.closest(".helps-card");
      const minutes = minBtn.getAttribute("data-minutes") || "60";
      if (card) applyMinutes(card, minutes);
    }
  });

  for (const card of root.querySelectorAll(".helps-card")) {
    if (card.querySelector(".helps-plot")) bindPlot(card);
  }
})();
