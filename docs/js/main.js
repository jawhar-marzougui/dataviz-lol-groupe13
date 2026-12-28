// Point d'entrée : chargement des données, filtres globaux, initialisation des quatre vues.
import { state } from "./state.js";
import { loadData, leagueName } from "./data.js";
import { num, h } from "./util.js";
import { initView1 } from "./view1.js";
import { initView2 } from "./view2.js";
import { initView3 } from "./view3.js";
import { initView4 } from "./view4.js";

async function main() {
  try {
    state.data = await loadData();
  } catch (err) {
    document.getElementById("loading").textContent =
      "Impossible de charger data/games.json. Lancez le pré-traitement (voir README) et servez le dossier docs/ via un serveur HTTP.";
    throw err;
  }
  const { games, leagues, years } = state.data;
  document.getElementById("loading").remove();
  document.getElementById("n-games").textContent = num(games.length);
  document.getElementById("data-span").textContent =
    `${years[0]}–${years[years.length - 1]}, ${leagues.length} ligues et compétitions`;
  document.getElementById("credits").textContent =
    `Données construites le ${state.data.built} · Data Dragon ${state.data.ddragon} · `
    + "Logo et carte : Riot Games (usage non commercial) · "
    + "Jawhar Marzougui, Wajdi Hamdoun, Mostafa Harmoush.";

  // Filtres globaux, triés par nombre de parties.
  const byLeague = d3.rollup(games, (v) => v.length, (g) => g.league);
  const fLeague = document.getElementById("f-league");
  fLeague.replaceChildren(h("option", { value: "all" }, "Toutes les ligues"),
    ...[...byLeague].sort((a, b) => b[1] - a[1])
      .map(([l, n]) => h("option", { value: l }, `${leagueName(l)} (${num(n)})`)));
  const fYear = document.getElementById("f-year");
  fYear.replaceChildren(h("option", { value: "all" }, "Toutes"), ...years.map((y) => h("option", { value: y }, y)));
  fLeague.addEventListener("change", (e) => state.setFilter("league", e.target.value));
  fYear.addEventListener("change", (e) => state.setFilter("year", e.target.value));
  document.getElementById("f-side").addEventListener("change", (e) => state.setFilter("side", e.target.value));
  document.getElementById("clear-selection").addEventListener("click", () => state.setSelection(null));

  state.on(updateStatus);
  updateStatus();

  initView1();
  initView2();
  initView3();
  initView4();
}

function updateStatus() {
  const list = state.filtered();
  const nGames = new Set(list.map((t) => t.game.id)).size;
  document.getElementById("filter-count").textContent = `${num(nGames)} parties`;
  const chip = document.getElementById("selection-chip");
  chip.hidden = !state.selection;
  document.getElementById("selection-text").textContent = state.selection ? `Sélection : ${state.selectionLabel}` : "";
}

main();
