/* Light / dark theme. Runs in <head> so the right palette is set before the first paint.
 * Order of preference: the reader's saved choice, then their system setting, then light. */
(function () {
  var KEY = "uneven-theme", root = document.documentElement, saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  var mq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  function current() { return saved === "dark" || saved === "light" ? saved : (mq && mq.matches ? "dark" : "light"); }
  function apply() {
    var t = current();
    root.setAttribute("data-theme", t);
    var b = document.getElementById("theme-btn");
    if (b) { b.setAttribute("aria-pressed", t === "dark" ? "true" : "false"); b.querySelector(".tl").textContent = t === "dark" ? "Light" : "Dark"; b.setAttribute("aria-label", "Switch to " + (t === "dark" ? "light" : "dark") + " mode"); }
    document.dispatchEvent(new CustomEvent("themechange", { detail: t }));
  }
  root.setAttribute("data-theme", current());
  if (mq && mq.addEventListener) mq.addEventListener("change", function () { if (!saved) apply(); });
  document.addEventListener("DOMContentLoaded", function () {
    var b = document.getElementById("theme-btn");
    if (b) b.addEventListener("click", function () {
      saved = current() === "dark" ? "light" : "dark";
      try { localStorage.setItem(KEY, saved); } catch (e) {}
      apply();
    });
    apply();
  });
})();
