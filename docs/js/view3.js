// Vue 3 — Remontées : une équipe en retard à 15 min = un point (x = écart à 15 min, y = écart final).
// Pinceau (brush) -> sélection partagée avec les vues 2 et 4.
import { state } from "./state.js";
import { OBJECTIVES, champIcon, leagueName } from "./data.js";
import { css, pct, num, fmtGold, wilson, widthOf, showTip, moveTip, hideTip, h, tipRow, renderTable, renderLegend, onResize } from "./util.js";

const THRESHOLD = -1500;
const HEIGHT = 440;
const margin = { top: 16, right: 20, bottom: 48, left: 64 };
let points = [], x, y, quadtree, brush, brushG, ctx, canvas, hoverRing, width;

export function initView3() {
  document.getElementById("v3-select-comebacks").addEventListener("click", () => {
    const ids = new Set(points.filter((p) => p.t.gd[15] <= THRESHOLD && p.t.win).map((p) => p.t.id));
    state.setSelection(ids, `${num(ids.size)} remontées (retard ≥ 1 500 or à 15 min puis victoire)`);
  });
  state.on((reason) => { if (reason === "filter") build(); draw(); updateBrush(); renderLeagues(); });
  onResize(() => { build(); draw(); renderLeagues(); });
  build();
  draw();
  renderLeagues();
}

function population() {
  return state.filtered().filter((t) => t.gd[15] != null && t.gd[15] < 0 && t.gdEnd != null);
}

function build() {
  const el = document.getElementById("v3-chart");
  width = widthOf(el);
  el.replaceChildren();
  const list = population();
  const xMin = Math.min(-6000, d3.quantile(list.map((t) => t.gd[15]).sort(d3.ascending), 0.002) ?? -6000);
  const yMax = Math.max(8000, d3.quantile(list.map((t) => Math.abs(t.gdEnd)).sort(d3.ascending), 0.998) ?? 8000);
  x = d3.scaleLinear().domain([xMin, 0]).nice().range([margin.left, width - margin.right]).clamp(true);
  y = d3.scaleLinear().domain([-yMax, yMax]).nice().range([HEIGHT - margin.bottom, margin.top]).clamp(true);
  points = list.map((t) => ({ t, px: x(t.gd[15]), py: y(t.gdEnd) }));
  quadtree = d3.quadtree(points, (p) => p.px, (p) => p.py);

  const dpr = window.devicePixelRatio || 1;
  canvas = d3.select(el).append("canvas").attr("width", width * dpr).attr("height", HEIGHT * dpr)
    .style("width", `${width}px`).style("height", `${HEIGHT}px`).style("position", "absolute").node();
  ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  const svg = d3.select(el).append("svg").attr("width", width).attr("height", HEIGHT).style("position", "relative")
    .attr("role", "img").attr("aria-label", "Nuage de points des équipes en retard à 15 minutes");
  el.style.height = `${HEIGHT}px`;

  // Zone des remontées (surlignée) et repères.
  svg.append("rect").attr("x", x.range()[0]).attr("y", margin.top)
    .attr("width", x(THRESHOLD) - x.range()[0]).attr("height", y(0) - margin.top).attr("fill", css("--highlight"));
  svg.append("text").attr("class", "annotation").attr("x", x.range()[0] + 8).attr("y", margin.top + 16)
    .text("Remontées : retard ≥ 1 500 or à 15 min, puis victoire");
  svg.append("g").attr("class", "grid").attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(8).tickSize(-(width - margin.left - margin.right)).tickFormat(""));
  svg.append("g").attr("class", "axis no-domain").attr("transform", `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(8).tickFormat(fmtGold).tickSize(0).tickPadding(8));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${HEIGHT - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(8).tickFormat(fmtGold));
  svg.append("line").attr("class", "ref-line").attr("x1", x(THRESHOLD)).attr("x2", x(THRESHOLD))
    .attr("y1", margin.top).attr("y2", HEIGHT - margin.bottom);
  svg.append("line").attr("class", "ref-line").attr("x1", margin.left).attr("x2", width - margin.right)
    .attr("y1", y(0)).attr("y2", y(0));
  svg.append("text").attr("class", "axis-title").attr("x", (margin.left + width - margin.right) / 2).attr("y", HEIGHT - 8)
    .attr("text-anchor", "middle").text("Écart d'or à 15 min de l'équipe en retard");
  svg.append("text").attr("class", "axis-title").attr("transform", "rotate(-90)")
    .attr("x", -(margin.top + HEIGHT - margin.bottom) / 2).attr("y", 14).attr("text-anchor", "middle")
    .text("Écart d'or en fin de partie");

  brush = d3.brush().extent([[margin.left, margin.top], [width - margin.right, HEIGHT - margin.bottom]])
    .on("end", (event) => {
      if (!event.sourceEvent) return; // déplacement programmatique
      if (!event.selection) { state.setSelection(null); return; }
      const [[x0, y0], [x1, y1]] = event.selection;
      const ids = new Set(points.filter((p) => p.px >= x0 && p.px <= x1 && p.py >= y0 && p.py <= y1).map((p) => p.t.id));
      if (!ids.size) { brushG.call(brush.move, null); state.setSelection(null); return; }
      const won = points.filter((p) => ids.has(p.t.id) && p.t.win).length;
      state.setSelection(ids, `${num(ids.size)} équipes sélectionnées (${pct(ids.size ? won / ids.size : 0)} de victoires)`);
    });
  brushG = svg.append("g").attr("class", "brush").call(brush);
  hoverRing = svg.append("circle").attr("r", 6).attr("fill", "none").attr("stroke", css("--text-primary"))
    .attr("stroke-width", 2).style("pointer-events", "none").style("display", "none");

  svg.on("pointermove", (event) => {
    const [mx, my] = d3.pointer(event);
    const p = quadtree.find(mx, my, 12);
    if (!p || event.buttons) { hoverRing.style("display", "none"); hideTip(); return; }
    hoverRing.style("display", null).attr("cx", p.px).attr("cy", p.py);
    showTip(event, (tip) => gameTooltip(tip, p.t));
  }).on("pointerleave", () => { hoverRing.style("display", "none"); hideTip(); });
}

function draw() {
  if (!ctx) return;
  ctx.clearRect(0, 0, width, HEIGHT);
  const sel = state.selection;
  const win = css("--series-1"), loss = css("--series-2");
  const pass = (wins, selected) => {
    ctx.fillStyle = wins ? win : loss;
    ctx.globalAlpha = sel ? (selected ? 0.85 : 0.08) : 0.5;
    ctx.beginPath();
    for (const p of points) {
      if (p.t.win !== wins || Boolean(sel && sel.has(p.t.id)) !== selected) continue;
      ctx.moveTo(p.px + 2.5, p.py);
      ctx.arc(p.px, p.py, 2.5, 0, 2 * Math.PI);
    }
    ctx.fill();
  };
  // Défaites d'abord, victoires par-dessus ; la sélection passe au premier plan.
  pass(false, false); pass(true, false);
  if (sel) { pass(false, true); pass(true, true); }
  ctx.globalAlpha = 1;

  // Champion cliqué dans la vue 4 : ses parties passent au premier plan, cerclées.
  const fc = state.focusChamp;
  const focusPts = fc == null ? [] : points.filter((p) => p.t.picks.includes(fc));
  if (fc != null) {
    ctx.fillStyle = css("--surface-1");
    ctx.globalAlpha = 0.6;
    ctx.fillRect(margin.left, margin.top, width - margin.left - margin.right, HEIGHT - margin.top - margin.bottom);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = css("--text-primary");
    for (const p of focusPts) {
      ctx.beginPath();
      ctx.arc(p.px, p.py, 3.5, 0, 2 * Math.PI);
      ctx.fillStyle = p.t.win ? win : loss;
      ctx.fill();
      ctx.stroke();
    }
  }
  const champName = fc == null ? null : state.data.champs[fc].name;

  renderLegend(document.getElementById("v3-legend"), [
    { shape: "dot", color: win, label: "L'équipe en retard gagne" },
    { shape: "dot", color: loss, label: "L'équipe en retard perd" },
    { shape: "rect", color: css("--highlight"), label: "Zone des remontées" },
    ...(fc != null ? [{ shape: "ring", color: css("--text-primary"),
      label: `Équipes ayant joué ${champName} (vue 4 : recliquez sur le champion pour retirer)` }] : []),
  ]);

  const behind = points.filter((p) => p.t.gd[15] <= THRESHOLD);
  const comebacks = behind.filter((p) => p.t.win).length;
  document.getElementById("v3-sub").textContent =
    `${pct(behind.length ? comebacks / behind.length : null, 1)} des équipes en retard d'au moins 1 500 or à 15 min finissent par gagner `
    + `(${num(comebacks)} remontées sur ${num(behind.length)} parties). `
    + (fc != null ? focusSentence(champName, focusPts) : "Survolez un point pour voir la draft et les objectifs pris.");
  document.getElementById("v3-note").textContent =
    `${num(points.length)} équipes en retard à 15 min affichées. Parties sans données d'or à 15 min exclues (surtout LPL). `
    + "Les valeurs extrêmes sont ramenées au bord du graphique.";
}

function focusSentence(name, pts) {
  const behind = pts.filter((p) => p.t.gd[15] <= THRESHOLD);
  const k = behind.filter((p) => p.t.win).length;
  return `Avec ${name} : ${num(pts.length)} équipes en retard, dont ${num(behind.length)} d'au moins 1 500 or, `
    + `qui remontent dans ${pct(behind.length ? k / behind.length : null, 1)} des cas.`;
}

function updateBrush() {
  if (!state.selection && brushG) brushG.call(brush.move, null);
}

function gameTooltip(el, t) {
  const g = t.game, data = state.data;
  el.append(h("div", { class: "tt-title" }, `${t.team} contre ${t.opp}`));
  el.append(h("div", { class: "tt-sub" },
    `${leagueName(g.league)} · ${g.date} · côté ${t.side === "b" ? "bleu" : "rouge"} · ${Math.round(g.len / 60)} min`));
  el.append(tipRow(null, `${fmtGold(t.gd[15])} or`, "à 15 min"));
  el.append(tipRow(null, `${fmtGold(t.gdEnd)} or`, "en fin de partie"));
  el.append(tipRow(t.win ? css("--series-1") : css("--series-2"), t.win ? "Victoire" : "Défaite", `de ${t.team}`));
  const taken = OBJECTIVES.filter((o) => t.obj[o.key] === 1).map((o) => o.label);
  el.append(h("div", { class: "tt-sub", style: { marginTop: "6px" } },
    `Objectifs pris : ${taken.length ? taken.join(", ") : "aucun des objectifs suivis"}`));
  const icons = (list) => h("span", {}, (list || []).map((ci) => {
    const c = ci == null ? null : data.champs[ci];
    return c ? h("img", { src: champIcon(data.ddragon, c.ddId), alt: c.name, title: c.name }) : null;
  }));
  el.append(h("div", { class: "tt-draft" },
    h("span", { class: "tt-lab" }, t.team), icons(t.picks),
    h("span", { class: "tt-lab" }, t.opp), icons(t.oppPicks)));
}

// Panneau latéral : taux de remontée par ligue (filtres année et côté appliqués, toutes ligues).
function renderLeagues() {
  const el = document.getElementById("v3-leagues");
  const list = state.filtered({ ignore: ["league"] }).filter((t) => t.gd[15] != null && t.gd[15] <= THRESHOLD);
  const rows = d3.rollups(list, (v) => ({ n: v.length, k: v.filter((t) => t.win).length }), (t) => t.game.league)
    .map(([league, s]) => ({ league, ...s, rate: s.k / s.n, ci: wilson(s.k, s.n) }))
    .filter((d) => d.n >= 20)
    .sort((a, b) => d3.descending(a.rate, b.rate));
  const w = Math.max(240, el.getBoundingClientRect().width), rowH = 24, left = 124, right = 44;
  const xs = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.rate) || 0.3]).nice().range([left, w - right]);
  el.replaceChildren();
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", rows.length * rowH + 8)
    .attr("role", "img").attr("aria-label", "Taux de remontée par ligue");
  const color = css("--series-1");
  const gr = svg.selectAll("g").data(rows).join("g").attr("transform", (_, i) => `translate(0,${i * rowH + 4})`)
    .attr("tabindex", 0);
  gr.append("rect").attr("width", w).attr("height", rowH).attr("fill", "transparent");
  gr.append("text").attr("class", "cat-label").attr("x", left - 8).attr("y", rowH / 2).attr("dy", "0.35em")
    .attr("text-anchor", "end").attr("font-weight", (d) => (d.league === state.league ? 700 : null))
    .text((d) => leagueName(d.league));
  gr.append("rect").attr("x", left).attr("y", 5).attr("height", rowH - 10).attr("rx", 3)
    .attr("width", (d) => Math.max(1, xs(d.rate) - left)).attr("fill", color)
    .attr("fill-opacity", (d) => (state.league === "all" || d.league === state.league ? 1 : 0.35));
  gr.append("text").attr("class", "bar-label").attr("x", (d) => xs(d.rate) + 6).attr("y", rowH / 2).attr("dy", "0.35em")
    .text((d) => pct(d.rate));
  gr.on("pointerenter focus", (e, d) => showTip(e, (tip) => {
    tip.append(h("div", { class: "tt-title" }, leagueName(d.league)));
    tip.append(tipRow(color, pct(d.rate, 1), `de remontées (${num(d.k)} / ${num(d.n)})`));
    tip.append(h("div", { class: "tt-sub" }, `IC 95 % : ${pct(d.ci[0])} – ${pct(d.ci[1])}`));
  })).on("pointermove", moveTip).on("pointerleave blur", hideTip);
  if (!rows.length) el.append(h("p", { class: "panel-empty" }, "Pas assez de parties avec données d'or."));

  renderTable(document.getElementById("v3-table"), ["Ligue", "Taux de remontée", "IC 95 %", "Remontées", "Équipes en retard ≥ 1 500"],
    rows.map((d) => [leagueName(d.league), pct(d.rate, 1), `${pct(d.ci[0])} – ${pct(d.ci[1])}`, num(d.k), num(d.n)]));
}
