// Applies the saved theme before first paint to avoid a light flash. Kept as a file for a strict CSP.
(function () {
  try {
    var t = localStorage.getItem("nexus-theme") || "system";
    var dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (dark) document.documentElement.classList.add("dark");
  } catch (e) {
    /* storage unavailable: keep light */
  }
})();
