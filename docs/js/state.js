// État partagé : filtres globaux (ligue, année, côté) et sélection de parties (vue 3).
// Toute vue s'abonne à "change" et se redessine à partir de state.filtered().
const listeners = new Set();

export const state = {
  data: null,
  league: "all",
  year: "all",
  side: "all",
  selection: null, // Set d'identifiants teamGame, ou null
  selectionLabel: "",
  focusChamp: null, // champion cliqué dans la vue 4 (indice), surligné dans la vue 3

  on(fn) { listeners.add(fn); },
  emit(reason) { for (const fn of listeners) fn(reason); },

  setFilter(key, value) {
    this[key] = value;
    this.selection = null; // une sélection n'a plus de sens après un changement de filtre
    this.emit("filter");
  },
  setSelection(ids, label) {
    this.selection = ids && ids.size ? ids : null;
    this.selectionLabel = this.selection ? label : "";
    this.emit("selection");
  },

  setFocus(champIdx) {
    this.focusChamp = champIdx;
    this.emit("focus");
  },

  // Équipes-parties qui passent les filtres. `ignore` permet de lever un filtre (ex. comparer les ligues).
  filtered({ ignore = [] } = {}) {
    const { league, year, side } = this;
    return this.data.teamGames.filter((t) =>
      (ignore.includes("league") || league === "all" || t.game.league === league) &&
      (ignore.includes("year") || year === "all" || t.game.year === +year) &&
      (ignore.includes("side") || side === "all" || t.side === side));
  },
  selected(list) {
    return this.selection ? list.filter((t) => this.selection.has(t.id)) : list;
  },
};
