// Chargement et décodage de games.json (format colonnes + dictionnaires, voir build_data.py).
export const MINUTES = [10, 15, 20, 25];
export const OBJECTIVES = [
  { key: "fb", label: "Premier sang" },
  { key: "ft", label: "Première tour" },
  { key: "fd", label: "Premier dragon" },
  { key: "grubs", label: "Larves du Néant (majorité)" },
  { key: "fh", label: "Premier héraut" },
  { key: "atakhan", label: "Atakhan" },
  { key: "fbaron", label: "Premier Baron" },
  { key: "soul", label: "Âme du dragon" },
];

// Ligues comparées dans la vue 1 (couleur fixe par entité). LCS et LTA Nord = même région.
export const REGIONS = [
  { key: "LCK", label: "LCK", leagues: ["LCK"], color: "--series-1" },
  { key: "LPL", label: "LPL", leagues: ["LPL"], color: "--series-2" },
  { key: "LEC", label: "LEC", leagues: ["LEC"], color: "--series-3" },
  { key: "NA", label: "Amérique du Nord (LCS / LTA N)", leagues: ["LCS", "LTA N"], color: "--series-4" },
];

const LEAGUE_NAMES = {
  WLDs: "Worlds", MSI: "MSI", FST: "First Stand", EWC: "Esports World Cup",
  "LTA N": "LTA Nord", "LTA S": "LTA Sud",
};
export const leagueName = (code) => LEAGUE_NAMES[code] || code;

export async function loadData() {
  const raw = await d3.json("data/games.json");
  const F = Object.fromEntries(raw.fields.map((f, i) => [f, i]));
  const D = raw.dict;
  const games = raw.rows.map((r, id) => ({
    id,
    league: D.league[r[F.league]],
    year: r[F.year],
    playoffs: r[F.playoffs] === 1,
    date: r[F.date],
    patch: r[F.patch],
    teams: { b: D.team[r[F.blue]], r: D.team[r[F.red]] },
    winSide: r[F.win] === 1 ? "b" : "r",
    len: r[F.len],
    gd: Object.fromEntries(MINUTES.map((m) => [m, r[F[`gd${m}`]]])),
    gdEnd: r[F.gdEnd],
    obj: Object.fromEntries(OBJECTIVES.map((o) => [o.key, r[F[o.key]]])),
    picks: { b: r[F.bPicks], r: r[F.rPicks] },
    bans: { b: r[F.bBans], r: r[F.rBans] },
  }));

  // Deux enregistrements par partie : le point de vue de chaque équipe.
  const teamGames = [];
  for (const g of games) {
    for (const side of ["b", "r"]) {
      const opp = side === "b" ? "r" : "b";
      const sign = side === "b" ? 1 : -1;
      const code = side === "b" ? 1 : 2;
      teamGames.push({
        id: g.id * 2 + (side === "r" ? 1 : 0),
        game: g,
        side,
        team: g.teams[side],
        opp: g.teams[opp],
        win: g.winSide === side,
        gd: Object.fromEntries(MINUTES.map((m) => [m, g.gd[m] == null ? null : sign * g.gd[m]])),
        gdEnd: g.gdEnd == null ? null : sign * g.gdEnd,
        // 1 = l'équipe a l'objectif, -1 = l'adversaire l'a, 0 = personne, null = inconnu / n'existe pas.
        obj: Object.fromEntries(OBJECTIVES.map((o) => {
          const v = g.obj[o.key];
          return [o.key, v == null ? null : v === 0 ? 0 : v === code ? 1 : -1];
        })),
        picks: g.picks[side],
        oppPicks: g.picks[opp],
        bans: g.bans[side],
      });
    }
  }

  const champs = D.champ.map((name, i) => ({
    idx: i,
    name,
    ddId: raw.champMeta[i][0],
    cls: raw.champMeta[i][1],
  }));

  return {
    games,
    teamGames,
    champs,
    positions: raw.positions,
    ddragon: raw.ddragon,
    built: raw.built,
    leagues: D.league,
    years: [...new Set(games.map((g) => g.year))].sort(),
  };
}

let itemsPromise = null;
// Chargé à la demande (vue 4) : objets de fin de partie, alignés sur les parties.
export function loadItems() {
  itemsPromise ??= d3.json("data/items.json").catch(() => null);
  return itemsPromise;
}

export const champIcon = (version, ddId) =>
  ddId ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${ddId}.png` : "";
export const itemIcon = (version, id) =>
  id ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${id}.png` : "";
