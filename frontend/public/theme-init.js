// Aplica o tema salvo antes da primeira pintura (evita "piscar" claro/escuro).
// Fica em arquivo próprio porque a política de segurança (CSP) não permite scripts inline.
try {
  var t = localStorage.getItem("anhanga.theme") || "auto";
  var dark = t === "dark" || (t === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
} catch (e) {}
