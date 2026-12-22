(() => {
  const STORAGE = "abundaince-theme";
  const root = document.documentElement;

  function allowed(value) {
    return value === "dark" || value === "light" ? value : "";
  }

  function syncButtons(theme) {
    for (const button of document.querySelectorAll("[data-theme-set]")) {
      button.setAttribute("aria-pressed", button.getAttribute("data-theme-set") === theme ? "true" : "false");
    }
  }

  function apply(theme) {
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
    syncButtons(theme);
  }

  function persist(theme) {
    try {
      localStorage.setItem(STORAGE, theme);
    } catch {
      // private mode
    }
    const url = new URL(location.href);
    if (url.searchParams.has("theme")) {
      url.searchParams.set("theme", theme);
      history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }

  function stored() {
    try {
      return allowed(localStorage.getItem(STORAGE) || "");
    } catch {
      return "";
    }
  }

  const query = allowed(new URLSearchParams(location.search).get("theme") || "");
  apply(query || stored() || "light");
  document.addEventListener("DOMContentLoaded", () => {
    syncButtons(root.getAttribute("data-theme") || "light");
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest("[data-theme-set]");
    if (!button) return;
    const theme = allowed(button.getAttribute("data-theme-set") || "");
    if (!theme) return;
    apply(theme);
    persist(theme);
  });
})();
