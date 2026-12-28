// Vue 4 — Draft et objets : grille d'icônes de champions regroupées par classe.
// Taille = présence (choix + bans), choix ou bans ; anneau = taux de victoire (divergent, centré sur 50 %).
import { state } from "./state.js";
import { champIcon, itemIcon, loadItems } from "./data.js";
import { css, pct, num, wilson, showTip, moveTip, hideTip, h, tipRow, renderTable, segmented, onResize } from "./util.js";

const CLASSES = ["Combattant", "Tank", "Mage", "Assassin", "Tireur", "Support", "Inconnu"];
const BANDS = [
  { label: "≤ −3 000", test: (v) => v <= -3000 },
  { label: "−3 000 à −1 000", test: (v) => v > -3000 && v < -1000 },
  { label: "± 1 000", test: (v) => Math.abs(v) <= 1000 },
  { label: "+1 000 à +3 000", test: (v) => v > 1000 && v < 3000 },
  { label: "≥ +3 000", test: (v) => v >= 3000 },
];
const METRICS = [
  { value: "presence", label: "Présence (choix + bans)" },
  { value: "picks", label: "Choix" },
  { value: "bans", label: "Bans" },
];

let metric = "presence", minGames = 10;
const nodes = new Map(); // champion -> bouton (réutilisé pour animer les tailles)

export function initView4() {
  segmented(document.getElementById("v4-metric"), METRICS, metric, (v) => { metric = v; render(); });
  document.getElementById("v4-min").addEventListener("change", (e) => { minGames = +e.target.value; render(); });
  state.on(render);
  onResize(render);
  render();
}

function compute(list) {
  const data = state.data;
  const stats = data.champs.map((c) => ({ champ: c, picks: 0, wins: 0, bans: 0 }));
  const games = new Set();
  for (const t of list) {
    games.add(t.game.id);
    for (const ci of t.picks) if (ci != null) { stats[ci].picks++; if (t.win) stats[ci].wins++; }
    for (const ci of t.bans) if (ci != null) stats[ci].bans++;
  }
  const nGames = games.size || 1;
  for (const s of stats) {
    s.presence = (s.picks + s.bans) / nGames;
    s.wr = s.picks ? s.wins / s.picks : null;
    s.value = metric === "picks" ? s.picks : metric === "bans" ? s.bans : s.picks + s.bans;
  }
  return { stats, nGames };
}

function colorScale() {
  return d3.scaleDiverging()
    .domain([0.35, 0.5, 0.65]).clamp(true)
    .interpolator(d3.piecewise(d3.interpolateLab, [css("--div-neg"), css("--div-mid"), css("--div-pos")]));
}

function render() {
  const all = state.filtered();
  const list = state.selected(all);
  const { stats, nGames } = compute(list);
  const base = state.selection ? compute(all) : null;
  const selMode = !!base;
  if (selMode) {
    // Taux de choix dans la sélection / taux de choix dans l'ensemble filtré.
    for (const s of stats) {
      const b = base.stats[s.champ.idx];
      const rSel = s.picks / (list.length || 1), rAll = b.picks / (all.length || 1);
      s.ratio = rAll ? rSel / rAll : null;
    }
  }
  const color = selMode ? ratioScale() : colorScale();
  const colorOf = (s) => (selMode ? (s.ratio ? color(Math.log2(s.ratio)) : null) : color(s.wr));
  const shown = stats.filter((s) => s.value > 0);
  const size = d3.scaleSqrt().domain([0, d3.max(shown, (s) => s.value) || 1]).range([12, 58]);

  const grid = document.getElementById("v4-grid");
  const totalPicks = d3.sum(stats, (s) => s.picks) || 1;
  const basePicks = base ? d3.sum(base.stats, (s) => s.picks) || 1 : 1;
  const groups = CLASSES.map((cls) => {
    const members = shown.filter((s) => s.champ.cls === cls).sort((a, b) => d3.descending(a.value, b.value));
    const share = d3.sum(members, (s) => s.picks) / totalPicks;
    const baseShare = base ? d3.sum(base.stats.filter((s) => s.champ.cls === cls), (s) => s.picks) / basePicks : null;
    return { cls, members, share, baseShare };
  }).filter((g) => g.members.length);

  grid.replaceChildren(...groups.map((g) => h("div", { class: "class-group" },
    h("div", { class: "class-head" }, h("strong", {}, g.cls),
      h("span", {}, `${pct(g.share)} des choix` + (base ? ` (${pct(g.baseShare)} sur l'ensemble filtré)` : ""))),
    h("div", { class: "class-icons" }, g.members.map((s) => champNode(s, size, colorOf, nGames, selMode))))));

  renderLegend(color, selMode);
  const top = [...shown].sort((a, b) => d3.descending(a.presence, b.presence))[0];
  document.getElementById("v4-sub").textContent = state.selection
    ? `Mode sélection : champions joués par ${state.selectionLabel}. Comparez la part de chaque classe à l'ensemble filtré.`
    : top ? `Sur ${num(nGames)} parties, le champion le plus présent est ${top.champ.name} (${pct(top.presence)} des drafts, choisi ou banni). `
      + "Cliquez sur un champion pour voir ses objets." : "";
  document.getElementById("v4-note").textContent =
    (selMode ? "En mode sélection, la couleur compare la fréquence de choix dans la sélection à l'ensemble filtré. " : "")
    + `Taux de victoire calculé sur les choix de l'équipe ; icônes atténuées et anneau gris : moins de ${minGames} parties jouées. `
    + "Classe principale selon Data Dragon (Riot Games).";

  renderTable(document.getElementById("v4-table"), ["Champion", "Classe", "Choix", "Bans", "Présence", "Victoires"],
    [...shown].sort((a, b) => d3.descending(a.presence, b.presence))
      .map((s) => [s.champ.name, s.champ.cls, num(s.picks), num(s.bans), pct(s.presence), s.picks ? pct(s.wr) : "–"]));

  if (state.focusChamp != null) renderDetail(state.focusChamp, list, all);
}

function champNode(s, size, colorOf, nGames, selMode) {
  const c = s.champ, data = state.data;
  let el = nodes.get(c.idx);
  if (!el) {
    el = h("button", { type: "button", class: "champ", "aria-label": c.name },
      h("img", { src: champIcon(data.ddragon, c.ddId), alt: "", loading: "lazy" }));
    el.addEventListener("click", () => {
      state.setFocus(state.focusChamp === c.idx ? null : c.idx);
      if (state.focusChamp == null) resetDetail();
    });
    nodes.set(c.idx, el);
  }
  const d = size(s.value);
  const enough = s.picks >= minGames;
  el.style.width = el.style.height = `${d}px`;
  el.style.borderColor = enough ? colorOf(s) : css("--grid");
  el.classList.toggle("rare", !enough);
  el.classList.toggle("selected", state.focusChamp === c.idx);
  el.setAttribute("aria-pressed", String(state.focusChamp === c.idx));
  el.onpointerenter = el.onfocus = (e) => showTip(e, (tip) => {
    tip.append(h("div", { class: "tt-title" }, `${c.name} · ${c.cls}`));
    tip.append(tipRow(null, pct(s.presence), `de présence (${num(s.picks + s.bans)} / ${num(nGames)} parties)`));
    tip.append(tipRow(null, num(s.picks), "choix"));
    tip.append(tipRow(null, num(s.bans), "bans"));
    tip.append(tipRow(enough && !selMode ? colorOf(s) : null, s.picks ? pct(s.wr) : "–",
      enough ? "de victoires" : `de victoires (moins de ${minGames} parties)`));
    if (selMode && s.ratio != null) {
      tip.append(tipRow(enough ? colorOf(s) : null, `× ${s.ratio.toFixed(2).replace(".", ",")}`,
        "taux de choix dans la sélection / ensemble filtré"));
    }
  });
  el.onpointermove = moveTip;
  el.onpointerleave = el.onblur = hideTip;
  return el;
}

function ratioScale() {
  return d3.scaleDiverging()
    .domain([-1, 0, 1]).clamp(true)
    .interpolator(d3.piecewise(d3.interpolateLab, [css("--div-neg"), css("--div-mid"), css("--div-pos")]));
}

function renderLegend(color, selMode) {
  const stops = d3.range(0, 1.01, 0.1).map((t) => (selMode ? color(-1 + t * 2) : color(0.35 + t * 0.3)));
  const ramp = h("span", { class: "ramp", style: { background: `linear-gradient(90deg, ${stops.join(",")})` } });
  document.getElementById("v4-legend").replaceChildren(
    selMode
      ? h("span", { class: "key" }, "Choisi dans la sélection :", h("span", {}, "≤ ½ × moins souvent"), ramp,
        h("span", {}, "≥ 2 × plus souvent"), h("span", {}, "· gris = autant que l'ensemble filtré"))
      : h("span", { class: "key" }, "Taux de victoire :", h("span", {}, "≤ 35 %"), ramp, h("span", {}, "≥ 65 %"), h("span", {}, "· centre gris = 50 %")),
    h("span", { class: "key" }, `Taille = ${METRICS.find((m) => m.value === metric).label.toLowerCase()}`));
}

function resetDetail() {
  document.getElementById("v4-detail").replaceChildren(h("p", { class: "panel-empty" },
    "Cliquez sur un champion pour voir son taux de victoire selon l'écart d'or à 15 min et ses objets les plus achetés."));
}

async function renderDetail(ci, list, all) {
  const data = state.data, c = data.champs[ci];
  const panel = document.getElementById("v4-detail");
  const mine = list.filter((t) => t.picks.includes(ci));
  const bans = list.filter((t) => t.bans.includes(ci)).length;
  const wins = mine.filter((t) => t.win).length;

  // Taux de victoire par tranche d'écart d'or à 15 min, comparé à toutes les équipes.
  const bands = BANDS.map((b) => {
    const sub = mine.filter((t) => t.gd[15] != null && b.test(t.gd[15]));
    const ref = all.filter((t) => t.gd[15] != null && b.test(t.gd[15]));
    const k = sub.filter((t) => t.win).length;
    return { ...b, n: sub.length, v: sub.length >= 5 ? k / sub.length : null, ci: wilson(k, sub.length),
      ref: ref.length ? ref.filter((t) => t.win).length / ref.length : null };
  });

  panel.replaceChildren(
    h("div", { class: "detail-head" },
      h("img", { src: champIcon(data.ddragon, c.ddId), alt: "" }),
      h("div", {}, h("div", { class: "big" }, c.name), h("div", { class: "panel-sub" }, c.cls))),
    h("div", { class: "stat-row" },
      h("div", {}, h("b", {}, num(mine.length)), "choix"),
      h("div", {}, h("b", {}, num(bans)), "bans"),
      h("div", {}, h("b", {}, mine.length ? pct(wins / mine.length) : "–"), "victoires")),
    h("h3", {}, "Victoires selon l'écart d'or à 15 min"),
    bandChart(bands),
    h("h3", { style: { marginTop: "14px" } }, "Objets les plus achetés"),
    h("p", { class: "panel-empty", id: "v4-items" }, "Chargement des objets…"));

  const items = await loadItems();
  const target = document.getElementById("v4-items");
  if (!target) return;
  if (!items) { target.textContent = "Objets indisponibles (items.json absent : voir README)."; return; }
  const counts = new Map();
  let known = 0;
  for (const t of mine) {
    const byGame = items.games[t.game.id];
    if (!byGame) continue;
    const pos = t.picks.indexOf(ci);
    const bought = byGame[t.side === "b" ? 0 : 1][pos];
    if (!bought) continue;
    known++;
    for (const it of new Set(bought)) counts.set(it, (counts.get(it) || 0) + 1);
  }
  if (!known) { target.textContent = "Aucune partie de ce champion n'a d'objets connus (Leaguepedia)."; return; }
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
  target.replaceWith(h("div", {},
    h("p", { class: "panel-sub" }, `Part des parties où l'objet est acheté (${num(known)} parties avec objets connus).`),
    h("ul", { class: "item-list" }, top.map(([it, n]) => h("li", {},
      items.icons[it] ? h("img", { src: itemIcon(items.ddragon || data.ddragon, items.icons[it]), alt: "" }) : h("span"),
      h("span", {}, items.names[it]),
      h("span", { class: "pct" }, pct(n / known)))))));
}

function bandChart(bands) {
  const w = 280, hgt = 168, m = { top: 10, right: 10, bottom: 38, left: 40 };
  const svg = d3.create("svg").attr("width", w).attr("height", hgt).attr("role", "img")
    .attr("aria-label", "Taux de victoire du champion selon l'écart d'or à 15 minutes");
  const xb = d3.scaleBand().domain(bands.map((b) => b.label)).range([m.left, w - m.right]).padding(0.3);
  const yb = d3.scaleLinear().domain([0, 1]).range([hgt - m.bottom, m.top]);
  svg.append("g").attr("class", "grid").attr("transform", `translate(${m.left},0)`)
    .call(d3.axisLeft(yb).tickValues([0, .5, 1]).tickSize(-(w - m.left - m.right)).tickFormat(""));
  svg.append("g").attr("class", "axis no-domain").attr("transform", `translate(${m.left},0)`)
    .call(d3.axisLeft(yb).tickValues([0, .5, 1]).tickFormat((d) => `${d * 100} %`).tickSize(0).tickPadding(6));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${hgt - m.bottom})`)
    .call(d3.axisBottom(xb).tickSize(0).tickPadding(6).tickFormat((d, i) => ["≤−3k", "−3/−1k", "±1k", "+1/+3k", "≥+3k"][i]));
  svg.append("text").attr("class", "axis-title").attr("x", (m.left + w - m.right) / 2).attr("y", hgt - 4)
    .attr("text-anchor", "middle").text("Écart d'or à 15 min");
  const ink = css("--text-primary"), color = css("--series-1");
  const gr = svg.selectAll("g.band").data(bands).join("g").attr("class", "band")
    .attr("transform", (b) => `translate(${xb(b.label) + xb.bandwidth() / 2},0)`);
  gr.filter((b) => b.ref != null).append("line").attr("x1", -10).attr("x2", 10)
    .attr("y1", (b) => yb(b.ref)).attr("y2", (b) => yb(b.ref)).attr("stroke", css("--neutral-series")).attr("stroke-width", 2);
  gr.filter((b) => b.v != null).append("line").attr("y1", (b) => yb(b.ci[0])).attr("y2", (b) => yb(b.ci[1]))
    .attr("stroke", ink).attr("opacity", 0.6);
  gr.filter((b) => b.v != null).append("circle").attr("r", 5).attr("cy", (b) => yb(b.v))
    .attr("fill", color).attr("stroke", css("--surface-1")).attr("stroke-width", 2);
  gr.append("rect").attr("x", -xb.bandwidth() / 2).attr("width", xb.bandwidth()).attr("y", m.top)
    .attr("height", hgt - m.top - m.bottom).attr("fill", "transparent")
    .on("pointerenter", (e, b) => showTip(e, (tip) => {
      tip.append(h("div", { class: "tt-title" }, `Écart à 15 min : ${b.label} or`));
      tip.append(tipRow(color, b.v == null ? "n < 5" : pct(b.v), `avec ce champion (${num(b.n)} parties)`));
      tip.append(tipRow(css("--neutral-series"), pct(b.ref), "toutes équipes (repère gris)"));
    })).on("pointermove", moveTip).on("pointerleave", hideTip);
  const node = svg.node();
  const wrap = h("div", {}, node,
    h("div", { class: "panel-sub" }, "Point bleu = ce champion (IC 95 %) · trait gris = toutes les équipes dans la même situation."));
  return wrap;
}
