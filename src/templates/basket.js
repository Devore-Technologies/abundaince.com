(() => {
  const root = document.querySelector(".real-inflation");
  if (!root) return;
  const chips = [...root.querySelectorAll(".basket-chip")];
  const readout = root.querySelector(".basket-readout");
  const basketValue = root.querySelector(".basket-figure:not(.cpi) .basket-figure-value");
  const basketPace = root.querySelector(".basket-figure:not(.cpi) .basket-figure-pace");
  const basketHint = root.querySelector(".basket-figure:not(.cpi) .basket-figure-hint");
  const basketName = root.querySelector(".basket-figure:not(.cpi)");
  const cpiValue = root.querySelector(".basket-figure.cpi .basket-figure-value");
  const cpiPace = root.querySelector(".basket-figure.cpi .basket-figure-pace");
  const CAGR_MIN_YEARS = 0.75;
  const FED_TARGET_PACE = "Fed target 2%";
  const gapNode = root.querySelector(".basket-gap");
  const emptyNode = root.querySelector(".basket-empty");
  const basketBar = root.querySelector(".basket-bar-fill.basket");
  const cpiBar = root.querySelector(".basket-bar-fill.cpi");
  const shareBtn = root.querySelector(".basket-share");
  const shareStatus = root.querySelector(".basket-share-status");
  const KNOWN = ["mortgage", "groceries", "car_insurance", "childcare", "renting"];
  const DEFAULTS = ["mortgage", "groceries", "car_insurance"];
  let range = parseRange(root.getAttribute("data-range"));
  let selected = parseBasket(null);

  function parseRange(value) {
    return value === "1y" || value === "chatgpt" || value === "2020" || value === "max" ? value : "2020";
  }

  function parseBasket(value) {
    if (value == null) return DEFAULTS.filter((id) => chips.some((chip) => chip.getAttribute("data-item") === id));
    const known = new Set(KNOWN);
    const seen = new Set();
    for (const part of String(value).split(",")) {
      const id = part.trim();
      if (known.has(id) && chips.some((chip) => chip.getAttribute("data-item") === id)) seen.add(id);
    }
    return KNOWN.filter((id) => seen.has(id));
  }

  function encodeBasket(ids) {
    return ids.join(",");
  }

  function rangeSince(id) {
    if (id === "1y") return "last 12 months";
    if (id === "chatgpt") return "since ChatGPT";
    if (id === "2020") return "since Jan 2020";
    return "since first reading";
  }

  function finite(value) {
    if (value == null || value === "") return null;
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function formatMag(value) {
    return `${(Math.round(Math.abs(value) * 10) / 10).toFixed(1)}%`;
  }

  function signed(value) {
    return `${value < 0 ? "−" : "+"}${formatMag(value)}`;
  }

  function signedLabel(value) {
    if (value == null) return "";
    return `${value < 0 ? "▼" : "▲"} ${signed(value)}`;
  }

  function chipPercent(chip) {
    return finite(chip.getAttribute(`data-p-${range}`));
  }

  function cpiPercent() {
    return finite(root.getAttribute(`data-cpi-${range}`));
  }

  function cpiAnnual() {
    return finite(root.getAttribute(`data-cpi-annual-${range}`));
  }

  function windowYears() {
    return finite(root.getAttribute(`data-years-${range}`));
  }

  function annualizedFromPercent(percent, years) {
    if (!Number.isFinite(percent) || !(years >= CAGR_MIN_YEARS)) return null;
    const end = 1 + percent / 100;
    if (!(end > 0)) return null;
    return (end ** (1 / years) - 1) * 100;
  }

  function formatAnnualRate(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "";
    return `${signed(value)}/yr`;
  }

  function fedTargetPace(annual) {
    const pace = formatAnnualRate(annual);
    return pace ? `${pace} · ${FED_TARGET_PACE}` : "";
  }

  function weightedRate() {
    let sum = 0;
    let mass = 0;
    for (const chip of chips) {
      const id = chip.getAttribute("data-item");
      if (!selected.includes(id)) continue;
      const percent = chipPercent(chip);
      const weight = finite(chip.getAttribute("data-weight"));
      if (percent == null || weight == null || !(weight > 0)) continue;
      sum += percent * weight;
      mass += weight;
    }
    if (!(mass > 0)) return null;
    const rate = sum / mass;
    return Number.isFinite(rate) ? rate : null;
  }

  function gapCopy(gap, annualized) {
    if (gap == null || !Number.isFinite(gap)) return "";
    const rounded = Math.round(gap * 10) / 10;
    if (Math.abs(rounded) < 0.05) return "in line with official inflation";
    const unit = annualized ? "%/yr" : "%";
    if (rounded > 0) return `▲ +${rounded.toFixed(1)}${unit} faster than official inflation`;
    return `▼ −${Math.abs(rounded).toFixed(1)}${unit} slower than official inflation`;
  }

  function paceGapCopy(basket, cpi, years, basketAnnual, officialAnnual) {
    const useAnnual = years != null
      && years >= CAGR_MIN_YEARS
      && basketAnnual != null
      && officialAnnual != null
      && Number.isFinite(basketAnnual)
      && Number.isFinite(officialAnnual);
    if (useAnnual) return gapCopy(basketAnnual - officialAnnual, true);
    return gapCopy(basketGap(basket, cpi), false);
  }

  function barWidths(basket, cpi) {
    const basketAbs = basket != null && Number.isFinite(basket) ? Math.abs(basket) : 0;
    const cpiAbs = cpi != null && Number.isFinite(cpi) ? Math.abs(cpi) : 0;
    const max = Math.max(basketAbs, cpiAbs, 1);
    return {
      basket: (basketAbs / max) * 100,
      cpi: (cpiAbs / max) * 100,
    };
  }

  function writeUrl() {
    const url = new URL(location.href);
    url.searchParams.set("range", range);
    url.searchParams.delete("basket");
    const rest = url.searchParams.toString();
    const basket = encodeBasket(selected);
    const search = rest ? `?${rest}&basket=${basket}` : `?basket=${basket}`;
    history.replaceState(null, "", `${url.pathname}${search}${url.hash}`);
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    range = parseRange(params.get("range") || root.getAttribute("data-range"));
    selected = parseBasket(params.has("basket") ? params.get("basket") : null);
  }

  function syncChips() {
    for (const chip of chips) {
      const id = chip.getAttribute("data-item");
      const on = selected.includes(id);
      chip.setAttribute("aria-pressed", on ? "true" : "false");
      const percent = chipPercent(chip);
      const pct = chip.querySelector(".basket-chip-pct");
      if (pct) {
        pct.textContent = percent == null ? "no published value" : signedLabel(percent);
        pct.classList.toggle("cheaper", percent != null && percent < 0);
        pct.classList.toggle("pricier", percent == null || percent >= 0);
      }
    }
  }

  function render() {
    root.setAttribute("data-range", range);
    syncChips();
    const basket = weightedRate();
    const cpi = cpiPercent();
    const years = windowYears();
    const officialAnnual = cpiAnnual();
    const empty = selected.length === 0 || basket == null;
    const basketAnnual = empty || basket == null || years == null ? null : annualizedFromPercent(basket, years);
    const widths = barWidths(empty ? null : basket, empty ? null : cpi);
    if (readout) readout.hidden = empty;
    if (emptyNode) emptyNode.hidden = !empty;
    if (gapNode) {
      gapNode.hidden = empty;
      gapNode.textContent = empty ? "" : paceGapCopy(basket, cpi, years, basketAnnual, officialAnnual);
    }
    if (basketValue) basketValue.textContent = empty ? "" : signedLabel(basket);
    if (cpiValue) cpiValue.textContent = cpi == null ? "" : signed(cpi);
    if (basketPace) basketPace.textContent = empty || basketAnnual == null ? "" : formatAnnualRate(basketAnnual);
    if (cpiPace) cpiPace.textContent = officialAnnual == null ? "" : fedTargetPace(officialAnnual);
    if (basketHint) basketHint.textContent = rangeSince(range);
    if (basketName) {
      basketName.classList.toggle("cheaper", basket != null && basket < 0);
      basketName.classList.toggle("pricier", basket == null || basket >= 0);
    }
    if (basketBar) basketBar.style.width = `${widths.basket.toFixed(1)}%`;
    if (cpiBar) cpiBar.style.width = `${widths.cpi.toFixed(1)}%`;
  }

  function basketGap(basket, cpi) {
    if (basket == null || cpi == null || !Number.isFinite(basket) || !Number.isFinite(cpi)) return null;
    return basket - cpi;
  }

  function setRange(next) {
    const parsed = parseRange(next);
    if (parsed === range) {
      render();
      return;
    }
    range = parsed;
    render();
  }

  async function shareCard(button) {
    writeUrl();
    const url = location.href;
    const title = "What's your real inflation?";
    const basket = weightedRate();
    const cpi = cpiPercent();
    const text = basket == null || cpi == null
      ? title
      : `${title} Your basket ${signed(basket)} vs official inflation ${signed(cpi)}, ${rangeSince(range)}.`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
        return;
      }
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      button.setAttribute("data-copied", "");
      if (shareStatus) shareStatus.textContent = "Copied link";
      window.setTimeout(() => {
        button.removeAttribute("data-copied");
        if (shareStatus) shareStatus.textContent = "";
      }, 1600);
    } catch {
      try {
        const field = document.createElement("textarea");
        field.value = url;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.left = "-9999px";
        document.body.appendChild(field);
        field.select();
        const ok = document.execCommand("copy");
        field.remove();
        if (shareStatus) shareStatus.textContent = ok ? "Copied link" : "Copy failed";
      } catch {
        if (shareStatus) shareStatus.textContent = "Copy failed";
      }
    }
  }

  for (const chip of chips) {
    chip.addEventListener("click", () => {
      const id = chip.getAttribute("data-item");
      if (!id) return;
      selected = selected.includes(id) ? selected.filter((item) => item !== id) : parseBasket(`${encodeBasket(selected)},${id}`);
      writeUrl();
      render();
    });
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const pill = target.closest(".range-pill");
    if (pill) {
      setRange(pill.getAttribute("data-range"));
      return;
    }
    if (target.closest(".basket-share") === shareBtn && shareBtn) {
      event.preventDefault();
      shareCard(shareBtn);
    }
  });

  window.addEventListener("abundaince:range", (event) => {
    const next = event && event.detail ? event.detail.range : "";
    setRange(next);
  });

  window.addEventListener("popstate", () => {
    readUrl();
    render();
  });

  readUrl();
  render();
})();
