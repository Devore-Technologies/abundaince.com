(() => {
  const board = document.querySelector(".price-board");
  if (!board) return;
  const search = board.querySelector("#board-search");
  const pills = [...board.querySelectorAll(".board-pill")];
  const rows = [...board.querySelectorAll(".ticker")];

  function activeFilter() {
    const pressed = pills.find((pill) => pill.getAttribute("aria-pressed") === "true");
    return pressed ? pressed.getAttribute("data-filter") || "all" : "all";
  }

  function apply() {
    const query = (search && "value" in search ? String(search.value) : "").trim().toLowerCase();
    const filter = activeFilter();
    for (const row of rows) {
      const name = row.getAttribute("data-name") || "";
      const tone = row.getAttribute("data-tone") || "";
      const group = row.getAttribute("data-group") || "";
      const matchesQuery = !query || name.includes(query);
      const matchesFilter = filter === "all"
        || (filter === "cheaper" && tone === "cheaper")
        || (filter === "pricier" && tone === "pricier")
        || (filter === "housing" && group === "housing")
        || (filter === "ai" && group === "ai");
      row.hidden = !(matchesQuery && matchesFilter);
    }
  }

  if (search) search.addEventListener("input", apply);
  for (const pill of pills) {
    pill.addEventListener("click", () => {
      for (const other of pills) other.setAttribute("aria-pressed", other === pill ? "true" : "false");
      apply();
    });
  }

  board.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("a, .chart, .chart-legend")) return;
    const button = target.closest(".ticker-toggle");
    if (!button) return;
    const controls = button.getAttribute("aria-controls");
    const drawer = controls ? document.getElementById(controls) : null;
    if (!drawer) return;
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", expanded ? "false" : "true");
    drawer.hidden = expanded;
  });
})();
