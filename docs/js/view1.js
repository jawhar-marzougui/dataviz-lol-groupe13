// Vue 1 — Taux de victoire selon l'écart d'or (tranches de 1 000 or), une courbe par ligue.
import { state } from "./state.js";
import { MINUTES, REGIONS, leagueName } from "./data.js";
import { css, pct, num, fmtGold, wilson, widthOf, showTip, moveTip, hideTip, h, tipRow, renderTable, renderLegend, segmented, onResize } from "./util.js";

const K = 8;          // tranches de -8 000 à +8 000 (les extrêmes regroupent « au-delà »)
const MIN_N = 30;     // en dessous, la tranche n'est pas tracée
const SMALL_N = 100;  // en dessous, point creux : échantillon réduit
const BUCKETS = d3.range(-K, K + 1);
const margin = { top: 16, right: 24, bottom: 48, left: 56 };
const HEIGHT = 400;

let minute = 15;
let band, marks, svg, g, x, y, paths = new Map(), focusIdx = null, currentSeries = [];

export function initView1() {
  segmented(document.getElementById("v1-minutes"),
    MINUTES.map((m) => ({ value: m, label: `${m} min` })), minute, (v) => { minute = +v; update(true); });
  document.getElementById("v1-play").addEventListener("click", play);
  state.on((reason) => { if (reason !== "focus") update(true); });
  onResize(() => { build(); update(false); });
  build();
  update(false);
}

function play() {
  const control = document.getElementById("v1-minutes");
  let i = 0;
  const step = () => {
    minute = MINUTES[i];
    control.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.value === minute)));
    update(true);
    if (++i < MINUTES.length) setTimeout(step, 1400);
  };
  step();
}

// Taux de victoire par tranche pour une liste d'équipes-parties à la minute m.
function curve(list, m) {
  const n = new Array(BUCKETS.length).fill(0), w = new Array(BUCKETS.length).fill(0);
  let used = 0;
  for (const t of list) {
    const v = t.gd[m];
    if (v == null) continue;
    used++;
    const k = Math.max(-K, Math.min(K, Math.round(v / 1000))) + K;
    n[k]++;
    if (t.win) w[k]++;
  }
  const ci = n.map((ni, i) => (ni >= MIN_N ? wilson(w[i], ni) : [null, null]));
  return { n, w, used, values: n.map((ni, i) => (ni >= MIN_N ? w[i] / ni : null)),
    lo: ci.map((c) => c[0]), hi: ci.map((c) => c[1]) };
}

function seriesDefs() {
  const defs = baseDefs();
  if (state.selection) {
    defs.push({ key: "sel", label: `Sélection (vue 3) : ${state.selectionLabel}`, color: css("--text-primary"),
      thick: true, list: state.selected(state.filtered()) });
  }
  return defs;
}

function baseDefs() {
  const all = state.filtered();
  if (state.league === "all") {
    const defs = REGIONS.map((r) => ({
      key: r.key, label: r.label, color: css(r.color),
      list: all.filter((t) => r.leagues.includes(t.game.league)),
    })).filter((s) => s.list.length >= 200);
    defs.push({ key: "all", label: "Toutes les ligues filtrées", color: css("--neutral-series"), dashed: true, list: all });
    return defs;
  }
  const region = REGIONS.find((r) => r.leagues.includes(state.league));
  return [
    { key: state.league, label: leagueName(state.league), color: css(region ? region.color : "--series-1"), list: all },
    { key: "all", label: "Toutes les ligues (référence)", color: css("--neutral-series"), dashed: true,
      list: state.filtered({ ignore: ["league"] }) },
  ];
}

function build() {
  const el = document.getElementById("v1-chart");
  const width = widthOf(el);
  el.replaceChildren();
  paths = new Map();
  svg = d3.select(el).append("svg").attr("width", width).attr("height", HEIGHT)
    .attr("role", "img").attr("aria-label", "Taux de victoire selon l'écart d'or").attr("tabindex", 0);
  x = d3.scaleLinear().domain([-K * 1000, K * 1000]).range([margin.left, width - margin.right]);
  y = d3.scaleLinear().domain([0, 1]).range([HEIGHT - margin.bottom, margin.top]);

  svg.append("g").attr("class", "grid")
    .attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).tickValues([0, 0.25, 0.5, 0.75, 1]).tickSize(-(width - margin.left - margin.right)).tickFormat(""));
  svg.append("g").attr("class", "axis no-domain")
    .attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).tickValues([0, 0.25, 0.5, 0.75, 1]).tickFormat((d) => `${d * 100} %`).tickSize(0).tickPadding(8));
  svg.append("g").attr("class", "axis")
    .attr("transform", `translate(0,${HEIGHT - margin.bottom})`)
    .call(d3.axisBottom(x).tickValues(d3.range(-K * 1000, K * 1000 + 1, 2000))
      .tickFormat((d) => (Math.abs(d) === K * 1000 ? `${d > 0 ? "≥ +" : "≤ −"}${num(Math.abs(d))}` : fmtGold(d))));
  svg.append("text").attr("class", "axis-title").attr("x", (margin.left + width - margin.right) / 2)
    .attr("y", HEIGHT - 8).attr("text-anchor", "middle").text("Écart d'or de l'équipe (pièces d'or, tranches de 1 000)");

  svg.append("line").attr("class", "ref-line")
    .attr("x1", margin.left).attr("x2", width - margin.right).attr("y1", y(0.5)).attr("y2", y(0.5));
  svg.append("text").attr("class", "ref-label").attr("x", width - margin.right).attr("y", y(0.5) - 6)
    .attr("text-anchor", "end").text("50 %");
  svg.append("line").attr("class", "ref-line").attr("y1", margin.top).attr("y2", HEIGHT - margin.bottom)
    .attr("x1", x(0)).attr("x2", x(0));

  band = svg.append("path").attr("class", "ci-band");
  g = svg.append("g");
  marks = svg.append("g");
  const cross = svg.append("line").attr("class", "crosshair").attr("y1", margin.top).attr("y2", HEIGHT - margin.bottom).style("display", "none");
  const dots = svg.append("g");

  const showAt = (i, event) => {
    focusIdx = i;
    const cx = x(BUCKETS[i] * 1000);
    cross.style("display", null).attr("x1", cx).attr("x2", cx);
    dots.selectAll("circle").data(currentSeries.filter((s) => s.curve.values[i] != null), (s) => s.key)
      .join("circle").attr("r", 4.5).attr("cx", cx).attr("cy", (s) => y(s.curve.values[i]))
      .attr("fill", (s) => s.color).attr("stroke", css("--surface-1")).attr("stroke-width", 2);
    const b = BUCKETS[i] * 1000;
    const range = Math.abs(BUCKETS[i]) === K ? `${b > 0 ? "≥ +" : "≤ −"}${num(K * 1000 - 500)} or`
      : `${fmtGold(b - 500)} à ${fmtGold(b + 500)} or`;
    showTip(event, (el) => {
      el.append(h("div", { class: "tt-title" }, `Écart d'or à ${minute} min : ${range}`));
      for (const s of currentSeries) {
        const v = s.curve.values[i];
        el.append(tipRow(s.color, v == null ? "n < 30" : pct(v), `${s.label} · ${num(s.curve.n[i])} parties`, s.dashed));
      }
    });
  };
  const hide = () => { cross.style("display", "none"); dots.selectAll("circle").remove(); hideTip(); focusIdx = null; };
  const idxFromX = (px) => BUCKETS.indexOf(Math.max(-K, Math.min(K, Math.round(x.invert(px) / 1000))));

  svg.append("rect").attr("x", margin.left).attr("y", margin.top)
    .attr("width", width - margin.left - margin.right).attr("height", HEIGHT - margin.top - margin.bottom)
    .attr("fill", "transparent")
    .on("pointermove", (e) => { showAt(idxFromX(d3.pointer(e)[0]), e); moveTip(e); })
    .on("pointerleave", hide);
  svg.on("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(BUCKETS.length - 1, (focusIdx ?? K) + (e.key === "ArrowRight" ? 1 : -1)));
    const r = svg.node().getBoundingClientRect();
    showAt(i, { clientX: r.left + x(BUCKETS[i] * 1000), clientY: r.top + y(0.5) });
  }).on("blur", hide);
}

function update(animate) {
  const defs = seriesDefs();
  const computed = defs.map((s) => ({ ...s, curve: curve(s.list, minute) }));
  // Une ligue sans données d'or à cette minute (ex. LPL 2024-2025) n'est pas tracée.
  const dropped = computed.filter((s) => s.key !== "all" && s.key !== "sel" && s.curve.used < 200);
  currentSeries = computed.filter((s) => !dropped.includes(s));
  const line = d3.line().defined((v) => v != null).x((_, i) => x(BUCKETS[i] * 1000)).y((v) => y(v)).curve(d3.curveMonotoneX);

  g.selectAll("path.series").data(currentSeries, (s) => s.key).join(
    (enter) => enter.append("path").attr("class", "series").attr("fill", "none").attr("stroke-width", 2)
      .attr("stroke-linejoin", "round").attr("stroke-linecap", "round")
      .each(function (s) { this.__values = s.curve.values; })
      .attr("d", (s) => line(s.curve.values) || ""),
    (upd) => upd,
    (exit) => exit.remove(),
  )
    .attr("stroke", (s) => s.color)
    .attr("stroke-width", (s) => (s.thick ? 3 : 2))
    .attr("stroke-dasharray", (s) => (s.dashed ? "5 4" : null))
    .transition().duration(animate ? 900 : 0).ease(d3.easeCubicInOut)
    .attrTween("d", function (s) {
      const a = this.__values || s.curve.values, b = s.curve.values;
      this.__values = b;
      return (t) => line(b.map((v, i) => (v == null ? null : a[i] == null ? v : a[i] + (v - a[i]) * t))) || "";
    });

  renderLegend(document.getElementById("v1-legend"),
    [...currentSeries.map((s) => ({ label: s.label, color: s.color, dashed: s.dashed })),
      { shape: "rect", color: `color-mix(in srgb, ${css("--neutral-series")} 22%, transparent)`, label: "IC 95 % (référence)" },
      { shape: "ring", color: css("--text-secondary"), label: `Moins de ${SMALL_N} parties dans la tranche` }]);

  // Lecture guidée : seuil à partir duquel l'équipe en tête gagne 75 % des parties.
  const ref = currentSeries.find((s) => s.key === "all");
  drawBandAndMarks(ref, animate);
  const at3 = ref.curve.values[K + 3];
  const k75 = BUCKETS.findIndex((b, i) => b > 0 && ref.curve.values[i] != null && ref.curve.values[i] >= 0.75);
  const sub = document.getElementById("v1-sub");
  sub.textContent = `À ${minute} min, une équipe avec environ 3 000 or d'avance gagne ${pct(at3)} de ses parties`
    + (k75 >= 0 ? ` ; le seuil de 75 % de victoires est atteint dès ≈ ${fmtGold(BUCKETS[k75] * 1000)} or.` : ".")
    + " Plus la courbe est raide, plus l'avance en or est décisive.";

  const total = ref.list.length;
  const used = ref.curve.used;
  document.getElementById("v1-note").textContent =
    `${num(total - used)} équipes-parties sur ${num(total)} sont exclues à ${minute} min `
    + `(données d'or absentes, surtout en LPL${minute >= 20 ? ", ou partie terminée avant cette minute" : ""}). `
    + selectionCaveat()
    + (dropped.length ? `Non tracé faute de données d'or : ${dropped.map((s) => s.label).join(", ")}. ` : "")
    + `Tranches de moins de ${MIN_N} parties non tracées. Les extrémités regroupent les écarts au-delà de ± 7 500 or.`;

  renderTable(document.getElementById("v1-table"),
    ["Écart d'or", ...currentSeries.map((s) => s.label)],
    BUCKETS.map((b, i) => [fmtGold(b * 1000), ...currentSeries.map((s) =>
      `${pct(s.curve.values[i])} (n = ${num(s.curve.n[i])})`)]));
}

// Bande d'IC 95 % pour la série de référence et points creux là où l'échantillon est réduit.
function drawBandAndMarks(ref, animate) {
  const area = d3.area().defined((d) => d[0] != null)
    .x((_, i) => x(BUCKETS[i] * 1000)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(d3.curveMonotoneX);
  const next = ref.curve.lo.map((lo, i) => [lo, ref.curve.hi[i]]);
  const node = band.node();
  const prev = node.__pairs || next;
  node.__pairs = next;
  band.attr("fill", ref.color).attr("fill-opacity", 0.12)
    .transition().duration(animate ? 900 : 0).ease(d3.easeCubicInOut)
    .attrTween("d", () => (t) => area(next.map((d, i) => (d[0] == null ? [null, null]
      : prev[i][0] == null ? d : [prev[i][0] + (d[0] - prev[i][0]) * t, prev[i][1] + (d[1] - prev[i][1]) * t]))) || "");

  const small = currentSeries.flatMap((s) => s.curve.values.map((v, i) => ({ s, i, v, n: s.curve.n[i] })))
    .filter((d) => d.v != null && d.n < SMALL_N);
  marks.selectAll("circle").data(small, (d) => `${d.s.key}-${d.i}`).join("circle")
    .attr("r", 4).attr("fill", css("--surface-1")).attr("stroke", (d) => d.s.color).attr("stroke-width", 1.5)
    .style("pointer-events", "none")
    .attr("cx", (d) => x(BUCKETS[d.i] * 1000))
    .attr("opacity", 0).attr("cy", (d) => y(d.v))
    .transition().delay(animate ? 900 : 0).duration(200).attr("opacity", 1);
}

// Une sélection faite uniquement de victoires (ex. les remontées) donne une courbe à 100 % par construction.
function selectionCaveat() {
  const sel = currentSeries.find((s) => s.key === "sel");
  if (!sel || !sel.list.length) return "";
  const wins = sel.list.filter((t) => t.win).length;
  if (wins === sel.list.length) return "La sélection ne contient que des victoires : sa courbe est à 100 % par construction. ";
  if (wins === 0) return "La sélection ne contient que des défaites : sa courbe est à 0 % par construction. ";
  return "";
}
