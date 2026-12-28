"""Pré-traitement : CSV Oracle's Elixir (+ Data Dragon, + Leaguepedia) -> JSON légers pour D3.

Entrées (data/raw/) :
  AAAA_LoL_esports_match_data_from_OraclesElixir.csv   (téléchargés à la main, voir README)
  ddragon/champion.json, ddragon/item.json              (fetch_ddragon.py)
  leaguepedia/AAAA-MM.csv                               (fetch_leaguepedia.py, optionnel)

Sorties (docs/data/) :
  games.json  une ligne par partie, vue du côté bleu, chaînes encodées par dictionnaire
  items.json  objets de fin de partie par joueur, alignés sur les lignes de games.json

Usage : python preprocessing/build_data.py [--years 2024 2025 2026] [--all-leagues]
"""
import argparse
import datetime as dt
import json
import math
import re
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "docs" / "data"

# Ligues conservées par défaut : ligues majeures et compétitions internationales.
MAJOR_LEAGUES = {
    "LCK", "LPL", "LEC", "LCS", "LTA N", "LTA S", "LTA", "CBLOL", "PCS", "VCS", "LJL", "LCP",
    "MSI", "WLDs", "FST", "EWC",
}
POSITIONS = ["top", "jng", "mid", "bot", "sup"]
MINUTES = [10, 15, 20, 25]
FIRSTS = ["firstblood", "firsttower", "firstdragon", "firstherald", "firstbaron"]
TEAM_COLS = (
    ["gameid", "datacompleteness", "league", "year", "split", "playoffs", "date", "patch",
     "side", "position", "teamname", "champion", "gamelength", "result",
     "dragons", "elementaldrakes", "barons", "towers", "void_grubs", "totalgold"]
    + [f"ban{i}" for i in range(1, 6)] + FIRSTS + [f"golddiffat{m}" for m in MINUTES]
)
CLASS_FR = {"Fighter": "Combattant", "Tank": "Tank", "Mage": "Mage", "Assassin": "Assassin",
            "Marksman": "Tireur", "Support": "Support"}
LP_ROLE = {"Top": "top", "Jungle": "jng", "Mid": "mid", "Bot": "bot", "Support": "sup"}


def norm(name):
    """Clé de jointure tolérante pour les noms de champions et d'objets."""
    return re.sub(r"[^a-z0-9]", "", str(name).lower())


def clean(v):
    """NaN -> None et numpy -> types Python, pour json.dumps."""
    if v is None:
        return None
    if isinstance(v, (float, np.floating)):
        return None if math.isnan(v) else int(round(float(v)))
    if isinstance(v, np.integer):
        return int(v)
    return v


# ---------------------------------------------------------------- Oracle's Elixir

def load_oracle(years):
    frames = []
    for f in sorted(RAW.glob("*_LoL_esports_match_data_from_OraclesElixir.csv")):
        year = int(f.name[:4])
        if years and year not in years:
            continue
        header = pd.read_csv(f, nrows=0).columns
        cols = [c for c in header if c in TEAM_COLS or re.fullmatch(r"atakhans?", c)]
        df = pd.read_csv(f, usecols=cols, low_memory=False)
        df = df.rename(columns=lambda c: "atakhans" if re.fullmatch(r"atakhans?", c) else c)
        print(f"{f.name} : {len(df):,} lignes, {df.gameid.nunique():,} parties")
        frames.append(df)
    if not frames:
        raise SystemExit("Aucun CSV Oracle's Elixir dans data/raw/ : voir README (étape 1).")
    return pd.concat(frames, ignore_index=True)


def build_games(df, all_leagues):
    if not all_leagues:
        dropped = df.loc[~df.league.isin(MAJOR_LEAGUES), "league"].unique()
        print(f"Ligues ignorées ({len(dropped)}) : {', '.join(sorted(map(str, dropped)))}")
        df = df[df.league.isin(MAJOR_LEAGUES)]

    teams = df[df.position == "team"].drop_duplicates(["gameid", "side"])
    blue = teams[teams.side == "Blue"].set_index("gameid")
    red = teams[teams.side == "Red"].set_index("gameid")
    g = blue.add_suffix("_b").join(red.add_suffix("_r"), how="inner")

    players = df[df.position.isin(POSITIONS)].drop_duplicates(["gameid", "side", "position"])
    picks = players.pivot(index="gameid", columns=["side", "position"], values="champion")
    picks.columns = [f"pick_{s}_{p}" for s, p in picks.columns]
    g = g.join(picks, how="left")
    g = g.sort_values("date_b")
    print(f"Parties retenues : {len(g):,}")
    return g


def side_of(b, r, rule):
    """Encode quel côté a l'objectif : 1 = bleu, 2 = rouge, 0 = personne, None = inconnu."""
    out = []
    for vb, vr in zip(b, r):
        if pd.isna(vb) and pd.isna(vr):
            out.append(None)
        else:
            out.append(rule(0 if pd.isna(vb) else vb, 0 if pd.isna(vr) else vr))
    return out


def first_rule(vb, vr):
    return 1 if vb == 1 else 2 if vr == 1 else 0


def majority_rule(vb, vr):
    return 1 if vb > vr else 2 if vr > vb else 0


def soul_rule(vb, vr):
    return 1 if vb >= 4 else 2 if vr >= 4 else 0


def presence_rule(vb, vr):
    return 1 if vb >= 1 else 2 if vr >= 1 else 0


# ---------------------------------------------------------------- Data Dragon

def load_ddragon():
    base = RAW / "ddragon"
    version = (base / "version.txt").read_text().strip()
    champs = json.loads((base / "champion.json").read_text(encoding="utf-8"))["data"]
    champ_by = {}
    for c in champs.values():
        champ_by[norm(c["name"])] = (c["id"], CLASS_FR.get(c["tags"][0], c["tags"][0]))
        champ_by.setdefault(norm(c["id"]), champ_by[norm(c["name"])])
    items = json.loads((base / "item.json").read_text(encoding="utf-8"))["data"]
    item_by = {}
    for iid, it in items.items():
        if not it.get("maps", {}).get("11") or not it.get("gold", {}).get("purchasable", True):
            continue
        if len(iid) > 4:  # variantes Arena / Ornn
            continue
        item_by.setdefault(norm(it["name"]), (iid, it))
    return version, champ_by, item_by


def is_final_item(entry):
    """Objet « complet » : pas un composant ni un consommable (bottes de niveau 2+ incluses)."""
    if entry is None:
        return True  # inconnu de Data Dragon : on le garde
    _, it = entry
    tags = it.get("tags", [])
    if "Consumable" in tags or "Trinket" in tags:
        return False
    total = it.get("gold", {}).get("total", 0)
    if "Boots" in tags:
        return total >= 900
    return total >= 2000 and not it.get("into")


# ---------------------------------------------------------------- Leaguepedia (objets)

def load_items(g, item_by):
    files = sorted((RAW / "leaguepedia").glob("*.csv"))
    if not files:
        print("Pas de données Leaguepedia : items.json non généré.")
        return None
    lp = pd.concat([pd.read_csv(f, dtype=str).fillna("") for f in files], ignore_index=True)
    lp["t"] = pd.to_datetime(lp.DateTime_UTC, errors="coerce")
    # Index : ensemble des 10 champions -> parties Leaguepedia candidates.
    by_set = {}
    for gid, grp in lp.groupby("GameId"):
        if len(grp) != 10:
            continue
        key = frozenset(norm(c) for c in grp.Champion)
        items = {norm(r.Champion): [s.strip() for s in r.Items.split(";") if s.strip()]
                 for r in grp.itertuples()}
        by_set.setdefault(key, []).append((grp.t.iloc[0], items))

    names, index = [], {}

    def item_id(name):
        if name not in index:
            index[name] = len(names)
            names.append(name)
        return index[name]

    rows, matched = [], 0
    dates = pd.to_datetime(g.date_b, errors="coerce")
    for (_, game), t in zip(g.iterrows(), dates):
        champs = [game.get(f"pick_{s}_{p}") for s in ("Blue", "Red") for p in POSITIONS]
        cands = by_set.get(frozenset(norm(c) for c in champs if isinstance(c, str)), [])
        best = min(cands, key=lambda c: abs((c[0] - t).total_seconds()), default=None)
        if best is None or pd.isna(t) or abs((best[0] - t).total_seconds()) > 3 * 86400:
            rows.append(None)
            continue
        matched += 1
        sides = []
        for s in ("Blue", "Red"):
            side = []
            for p in POSITIONS:
                lst = best[1].get(norm(game.get(f"pick_{s}_{p}")), [])
                side.append([item_id(n) for n in lst if is_final_item(item_by.get(norm(n)))])
            sides.append(side)
        rows.append(sides)
    print(f"Objets Leaguepedia joints : {matched:,} / {len(g):,} parties")
    icons = [item_by.get(norm(n), (None,))[0] for n in names]
    return {"names": names, "icons": icons, "games": rows}


# ---------------------------------------------------------------- Export

def export(g, champ_by, version):
    leagues = sorted(g.league_b.astype(str).unique())
    teams = sorted(set(g.teamname_b.astype(str)) | set(g.teamname_r.astype(str)))
    champ_set = set()
    for s in ("Blue", "Red"):
        for p in POSITIONS:
            if f"pick_{s}_{p}" in g:
                champ_set |= set(g[f"pick_{s}_{p}"].dropna().astype(str))
    for side in ("b", "r"):
        for i in range(1, 6):
            champ_set |= set(g[f"ban{i}_{side}"].dropna().astype(str))
    champs = sorted(champ_set)
    li, ti, ci = ({v: i for i, v in enumerate(lst)} for lst in (leagues, teams, champs))
    missing = [c for c in champs if norm(c) not in champ_by]
    if missing:
        print(f"Champions absents de Data Dragon : {missing}")
    champ_meta = [list(champ_by.get(norm(c), (None, "Inconnu"))) for c in champs]

    objectives = {
        "fb": side_of(g.firstblood_b, g.firstblood_r, first_rule),
        "ft": side_of(g.firsttower_b, g.firsttower_r, first_rule),
        "fd": side_of(g.firstdragon_b, g.firstdragon_r, first_rule),
        "grubs": side_of(g.get("void_grubs_b"), g.get("void_grubs_r"), majority_rule)
        if "void_grubs_b" in g else [None] * len(g),
        "fh": side_of(g.firstherald_b, g.firstherald_r, first_rule),
        # Atakhan n'existe que depuis 2025 (la colonne existe aussi en 2024, remplie de 0).
        "atakhan": [None if y < 2025 else v for y, v in
                    zip(g.year_b, side_of(g.atakhans_b, g.atakhans_r, presence_rule))]
        if "atakhans_b" in g else [None] * len(g),
        "fbaron": side_of(g.firstbaron_b, g.firstbaron_r, first_rule),
        "soul": side_of(g.elementaldrakes_b, g.elementaldrakes_r, soul_rule),
    }

    fields = (["league", "year", "playoffs", "date", "patch", "blue", "red", "win", "len"]
              + [f"gd{m}" for m in MINUTES] + ["gdEnd"] + list(objectives)
              + ["bPicks", "rPicks", "bBans", "rBans"])
    rows = []
    for k, (_, r) in enumerate(g.iterrows()):
        def champ_list(vals):
            return [ci[v] if isinstance(v, str) and v in ci else None for v in vals]
        row = [
            li[str(r.league_b)], clean(r.year_b), clean(r.playoffs_b), str(r.date_b)[:10],
            None if pd.isna(r.patch_b) else f"{float(r.patch_b):.2f}",
            ti[str(r.teamname_b)], ti[str(r.teamname_r)], 1 if r.result_b == 1 else 2,
            clean(r.gamelength_b),
            *[clean(r[f"golddiffat{m}_b"]) for m in MINUTES],
            clean(r.totalgold_b - r.totalgold_r),
            *[objectives[o][k] for o in objectives],
            champ_list(r.get(f"pick_Blue_{p}") for p in POSITIONS),
            champ_list(r.get(f"pick_Red_{p}") for p in POSITIONS),
            champ_list(r.get(f"ban{i}_b") for i in range(1, 6)),
            champ_list(r.get(f"ban{i}_r") for i in range(1, 6)),
        ]
        rows.append(row)

    out = {
        "built": dt.date.today().isoformat(), "ddragon": version,
        "fields": fields, "positions": POSITIONS,
        "dict": {"league": leagues, "team": teams, "champ": champs},
        "champMeta": champ_meta, "rows": rows,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / "games.json"
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"games.json : {len(rows):,} parties, {path.stat().st_size / 1e6:.1f} Mo")


def report(g):
    complete = g.golddiffat15_b.notna()
    tab = (pd.DataFrame({"ligue": g.league_b, "annee": g.year_b, "complete": complete})
           .groupby(["ligue", "annee"]).agg(parties=("complete", "size"), avec_or15=("complete", "mean")))
    tab["avec_or15"] = (tab.avec_or15 * 100).round(0).astype(int).astype(str) + " %"
    print(tab.to_string())


def main():
    global RAW, OUT
    ap = argparse.ArgumentParser()
    ap.add_argument("--years", type=int, nargs="*", default=None)
    ap.add_argument("--all-leagues", action="store_true")
    ap.add_argument("--raw", type=Path, default=RAW, help="dossier des données brutes")
    ap.add_argument("--out", type=Path, default=OUT, help="dossier de sortie (docs/data)")
    args = ap.parse_args()
    RAW, OUT = args.raw, args.out

    df = load_oracle(set(args.years) if args.years else None)
    g = build_games(df, args.all_leagues)
    report(g)
    version, champ_by, item_by = load_ddragon()
    export(g, champ_by, version)
    items = load_items(g, item_by)
    if items is not None:
        items["ddragon"] = version
        path = OUT / "items.json"
        path.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"items.json : {path.stat().st_size / 1e6:.1f} Mo")


if __name__ == "__main__":
    main()
