// Outils communs : couleurs (lues dans les variables CSS), intervalles de confiance, tooltip, tableaux.

export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const pct = (v, digits = 0) => (v == null || Number.isNaN(v) ? "–" : `${(v * 100).toFixed(digits).replace(".", ",")} %`);
export const fmtInt = d3.format(",d");
export const fmtGold = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${d3.format(",d")(Math.abs(v)).replace(/,/g, " ")}`;
export const num = (v) => d3.format(",d")(v).replace(/,/g, " ");

// Intervalle de Wilson à 95 % pour une proportion.
export function wilson(k, n, z = 1.96) {
  if (!n) return [null, null];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

// Taille utile d'un conteneur (largeur), avec un minimum raisonnable.
export const widthOf = (el, min = 320) => Math.max(min, el.getBoundingClientRect().width);

// ---------------------------------------------------------------- Tooltip (contenu via textContent / DOM)
const tip = () => document.getElementById("tooltip");

export function showTip(event, build) {
  const el = tip();
  el.replaceChildren();
  build(el);
  el.hidden = false;
  moveTip(event);
}
export function moveTip(event) {
  const el = tip();
  if (el.hidden) return;
  let x, y;
  if (event && event.clientX != null) {
    x = event.clientX; y = event.clientY;
  } else if (event && event.target && event.target.getBoundingClientRect) {
    const r = event.target.getBoundingClientRect();
    x = r.right; y = r.top;
  } else return;
  const w = el.offsetWidth, h = el.offsetHeight;
  const left = x + 16 + w > window.innerWidth ? x - w - 16 : x + 16;
  const top = Math.min(window.innerHeight - h - 8, Math.max(8, y - h / 2));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}
export const hideTip = () => { tip().hidden = true; };

// Petit constructeur DOM : h("div", {class: "x"}, "texte", enfant…)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "style") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Ligne de tooltip : clé (trait de couleur), valeur forte, étiquette secondaire.
export function tipRow(color, value, label, dashed = false) {
  return h("div", { class: "tt-row" },
    color ? h("span", { class: `tt-key${dashed ? " dashed" : ""}`, style: { borderColor: color } }) : null,
    h("span", { class: "tt-val" }, value),
    h("span", { class: "tt-lab" }, label));
}

// Tableau accessible (vue « tableau » de chaque graphique).
export function renderTable(container, columns, rows) {
  const table = h("table", {},
    h("thead", {}, h("tr", {}, columns.map((c) => h("th", { scope: "col" }, c)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((v) => h("td", {}, v ?? "–"))))));
  container.replaceChildren(h("div", { class: "scroll" }, table));
}

// Légende HTML (le texte reste dans les encres de texte, la clé porte la couleur).
export function renderLegend(container, entries) {
  container.replaceChildren(...entries.map((e) =>
    h("span", { class: "key" },
      h("span", { class: e.shape === "rect" ? "swatch-rect" : e.shape === "dot" ? "swatch-dot"
        : e.shape === "ring" ? "swatch-ring" : `swatch-line${e.dashed ? " dashed" : ""}`,
        style: e.shape === "rect" || e.shape === "dot" ? { background: e.color } : { borderColor: e.color } }),
      e.label)));
}

// Contrôle segmenté (radiogroup accessible au clavier).
export function segmented(container, options, value, onChange) {
  const buttons = options.map((o) => h("button", {
    type: "button", role: "radio", "aria-checked": String(o.value === value), "data-value": o.value,
    onclick: () => select(o.value),
  }, o.label));
  function select(v) {
    for (const b of buttons) b.setAttribute("aria-checked", String(b.dataset.value === String(v)));
    onChange(v);
  }
  container.replaceChildren(...buttons);
  container.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const i = buttons.findIndex((b) => b.getAttribute("aria-checked") === "true");
    const j = (i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[j].focus();
    select(options[j].value);
  });
  return { set: (v) => { for (const b of buttons) b.setAttribute("aria-checked", String(b.dataset.value === String(v))); } };
}

// Redessine quand la largeur change (debounce).
export function onResize(fn) {
  let t;
  window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(fn, 150); });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", fn);
}
