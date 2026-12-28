// Vue 2 — Objectifs neutres : taux de victoire de l'équipe qui obtient l'objectif (IC 95 %).
// Avec une sélection (vue 3) : part des équipes sélectionnées qui ont obtenu chaque objectif.
import { state } from "./state.js";
import { OBJECTIVES } from "./data.js";
import { css, pct, num, wilson, widthOf, showTip, moveTip, hideTip, h, tipRow, renderTable, renderLegend, onResize } from "./util.js";

const MIN_N = 30;
const ROW = 40, BAR = 22;
const margin = { top: 24, right: 64, bottom: 40, left: 196 };

let even = false;

export function initView2() {
  document.getElementById("v2-even").addEventListener("change", (e) => { even = e.target.checked; render(true); });
  state.on((reason) => { if (reason !== "focus") render(true); });
  onResize(() => render(false, true));
  render(false, true);
}

function stats() {
  const all = state.filtered();
  if (state.selection) {
    // Comparaison : sélection vs toutes les équipes en retard à 15 min (population de la vue 3).
    const base = all.filter((t) => t.gd[15] != null && t.gd[15] < 0);
    const sel = state.selected(all);
    const rate = (list, key) => {
      const known = list.filter((t) => t.obj[key] != null);
      const k = known.filter((t) => t.obj[key] === 1).length;
      return { k, n: known.length, v: known.length ? k / known.length : null };
    };
    return OBJECTIVES.map((o) => {
      const s = rate(sel, o.key), b = rate(base, o.key);
      return { ...o, value: s.v, n: s.n, k: s.k, ci: wilson(s.k, s.n), base: b.v, baseN: b.n };
    }).filter((d) => d.n >= 10);
  }
  const base = even && !state.selection ? all.filter((t) => t.gd[15] != null && Math.abs(t.gd[15]) <= 1000) : all;
  return OBJECTIVES.map((o) => {
    const got = base.filter((t) => t.obj[o.key] === 1);
    const known = base.filter((t) => t.obj[o.key] != null).length;
    const k = got.filter((t) => t.win).length;
    return { ...o, value: got.length ? k / got.length : null, n: got.length, k, ci: wilson(k, got.length),
      freq: known ? got.length / known : null };
  });
}

function render(animate, rebuild = false) {
  const el = document.getElementById("v2-chart");
  const selMode = !!state.selection;
  const evenBox = document.getElementById("v2-even");
  evenBox.disabled = selMode;
  evenBox.parentElement.title = selMode ? "Sans effet en mode sélection" : "";
  const all = stats();
  const rows = all.filter((d) => d.value != null && d.n >= (selMode ? 10 : MIN_N))
    .sort((a, b) => d3.descending(a.value, b.value));
  const hidden = all.filter((d) => !rows.includes(d)).map((d) => d.label);
  const width = widthOf(el);
  const height = margin.top + margin.bottom + OBJECTIVES.length * ROW;

  let svg = d3.select(el).select("svg");
  if (rebuild || svg.empty()) {
    el.replaceChildren();
    svg = d3.select(el).append("svg").attr("role", "img")
      .attr("aria-label", "Taux de victoire selon l'objectif obtenu");
    svg.append("g").attr("class", "grid");
    svg.append("g").attr("class", "axis x");
    svg.append("g").attr("class", "rows");
    svg.append("line").attr("class", "ref-line half");
    svg.append("text").attr("class", "ref-label half");
    svg.append("text").attr("class", "axis-title");
  }
  svg.attr("width", width).attr("height", height);
  const x = d3.scaleLinear().domain([0, 1]).range([margin.left, width - margin.right]);
  const yPos = (i) => margin.top + i * ROW;
  const dur = animate ? 750 : 0;
  const bottom = margin.top + OBJECTIVES.length * ROW;

  svg.select(".grid").attr("transform", `translate(0,${bottom})`)
    .call(d3.axisBottom(x).tickValues([0, .25, .5, .75, 1]).tickSize(-(bottom - margin.top + 8)).tickFormat(""));
  svg.select(".axis.x").attr("transform", `translate(0,${bottom})`)
    .call(d3.axisBottom(x).tickValues([0, .25, .5, .75, 1]).tickFormat((d) => `${d * 100} %`));
  svg.select(".axis-title").attr("x", (margin.left + width - margin.right) / 2).attr("y", height - 6)
    .attr("text-anchor", "middle")
    .text(selMode ? "Part des équipes ayant obtenu l'objectif" : "Taux de victoire de l'équipe qui obtient l'objectif");
  svg.select(".ref-line.half").style("display", selMode ? "none" : null)
    .attr("x1", x(.5)).attr("x2", x(.5)).attr("y1", margin.top - 8).attr("y2", bottom);
  svg.select(".ref-label.half").style("display", selMode ? "none" : null)
    .attr("x", x(.5) + 4).attr("y", margin.top - 10).text("50 %");

  const color = css("--series-1"), ink = css("--text-primary");
  const row = svg.select(".rows").selectAll("g.row").data(rows, (d) => d.key).join(
    (enter) => {
      const gr = enter.append("g").attr("class", "row").attr("transform", (_, i) => `translate(0,${yPos(i)})`)
        .attr("opacity", 0).attr("tabindex", 0);
      gr.append("rect").attr("class", "hit").attr("fill", "transparent");
      gr.append("text").attr("class", "cat-label").attr("text-anchor", "end").attr("dy", "0.35em");
      gr.append("path").attr("class", "bar");
      gr.append("line").attr("class", "ci");
      gr.append("line").attr("class", "base");
      gr.append("text").attr("class", "bar-label").attr("dy", "0.35em");
      return gr;
    },
    (upd) => upd,
    (exit) => exit.transition().duration(dur / 2).attr("opacity", 0).remove(),
  );
  row.transition().duration(dur).attr("transform", (_, i) => `translate(0,${yPos(i)})`).attr("opacity", 1);

  row.select(".hit").attr("x", 0).attr("width", width).attr("y", 0).attr("height", ROW);
  row.select(".cat-label").attr("x", margin.left - 12).attr("y", ROW / 2).text((d) => d.label);
  // Barre : extrémité arrondie côté donnée, ancrée à la ligne de base.
  row.select(".bar").attr("fill", color).transition().duration(dur)
    .attr("d", (d) => roundedBar(x(0), (ROW - BAR) / 2, Math.max(0, x(d.value) - x(0)), BAR, 4));
  row.select(".ci").attr("stroke", ink).attr("stroke-width", 1.5).attr("opacity", 0.7)
    .transition().duration(dur)
    .attr("x1", (d) => x(d.ci[0])).attr("x2", (d) => x(d.ci[1])).attr("y1", ROW / 2).attr("y2", ROW / 2);
  row.select(".base").style("display", selMode ? null : "none")
    .attr("stroke", ink).attr("stroke-width", 2.5)
    .transition().duration(dur)
    .attr("x1", (d) => x(d.base ?? 0)).attr("x2", (d) => x(d.base ?? 0)).attr("y1", 4).attr("y2", ROW - 4);
  row.select(".bar-label").transition().duration(dur)
    .attr("x", (d) => x(Math.max(d.value, d.ci[1] ?? d.value, selMode ? d.base ?? 0 : 0)) + 8).attr("y", ROW / 2)
    .text((d) => pct(d.value));

  row.on("pointerenter focus", (e, d) => {
    d3.select(e.currentTarget).select(".bar").attr("fill-opacity", 0.8).attr("stroke", ink).attr("stroke-width", 1);
    showTip(e, (tip) => tooltip(tip, d, selMode, color));
  }).on("pointermove", moveTip)
    .on("pointerleave blur", (e) => {
      d3.select(e.currentTarget).select(".bar").attr("fill-opacity", 1).attr("stroke", null);
      hideTip();
    });

  renderLegend(document.getElementById("v2-legend"), selMode
    ? [{ shape: "rect", color, label: `Sélection : ${state.selectionLabel}` },
      { color: ink, label: "Toutes les équipes en retard à 15 min (repère vertical)" },
      { color: ink, label: "Intervalle de confiance à 95 %" }]
    : [{ shape: "rect", color, label: "Taux de victoire de l'équipe qui obtient l'objectif" },
      { color: ink, label: "Intervalle de confiance à 95 %" }]);

  const top = rows[0];
  document.getElementById("v2-sub").textContent = selMode
    ? "Mode sélection : quels objectifs les équipes sélectionnées dans la vue 3 ont-elles pris, comparées à l'ensemble des équipes en retard à 15 min ?"
    : top ? `${even ? "Parmi les parties serrées à 15 min (± 1 000 or), " : ""}l'équipe qui obtient « ${top.label} » gagne ${pct(top.value)} de ses parties. `
      + "Cochez « à écart d'or égal » pour séparer l'effet de l'objectif de l'avance déjà acquise." : "";
  document.getElementById("v2-note").textContent =
    (hidden.length ? `Non affichés (moins de ${selMode ? 10 : MIN_N} parties ou objectif inexistant sur la période) : ${hidden.join(", ")}. ` : "")
    + (even && !selMode ? "Les parties sans données d'or à 15 min (surtout LPL) sont exclues dans ce mode." : "");

  renderTable(document.getElementById("v2-table"),
    selMode ? ["Objectif", "Sélection", "IC 95 %", "Toutes équipes en retard", "n sélection"]
      : ["Objectif", "Taux de victoire", "IC 95 %", "Parties avec l'objectif", "Fréquence"],
    rows.map((d) => selMode
      ? [d.label, pct(d.value, 1), `${pct(d.ci[0])} – ${pct(d.ci[1])}`, pct(d.base, 1), num(d.n)]
      : [d.label, pct(d.value, 1), `${pct(d.ci[0])} – ${pct(d.ci[1])}`, num(d.n), pct(d.freq)]));
}

function tooltip(el, d, selMode, color) {
  el.append(h("div", { class: "tt-title" }, d.label));
  if (selMode) {
    el.append(tipRow(color, pct(d.value, 1), `des équipes sélectionnées l'ont obtenu (${num(d.k)} / ${num(d.n)})`));
    el.append(tipRow(css("--text-primary"), pct(d.base, 1), "parmi toutes les équipes en retard à 15 min"));
  } else {
    el.append(tipRow(color, pct(d.value, 1), `de victoires (${num(d.k)} / ${num(d.n)} parties)`));
    el.append(h("div", { class: "tt-sub" }, `IC 95 % : ${pct(d.ci[0])} – ${pct(d.ci[1])} · objectif pris dans ${pct(d.freq)} des cas par cette équipe`));
  }
}

function roundedBar(x0, y0, w, hgt, r) {
  r = Math.min(r, w / 2, hgt / 2);
  return `M${x0},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + hgt - r}Q${x0 + w},${y0 + hgt} ${x0 + w - r},${y0 + hgt}H${x0}Z`;
}
