"""Récupère les objets de fin de partie depuis Leaguepedia (API Cargo, table ScoreboardPlayers).

Oracle's Elixir ne contient pas les objets : cette table donne, pour chaque joueur
de chaque partie, son champion et ses objets finaux. Les résultats sont mis en cache
mois par mois dans data/raw/leaguepedia/AAAA-MM.csv (un mois déjà téléchargé n'est
pas redemandé, sauf le mois en cours).

Usage : python preprocessing/fetch_leaguepedia.py --start 2024-01 --end 2026-12
"""
import argparse
import csv
import datetime as dt
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "raw" / "leaguepedia"
API = "https://lol.fandom.com/api.php"
HEADERS = {"User-Agent": "lol-dataviz-student-project (Universite Lyon 1, M2)"}
FIELDS = ["GameId", "DateTime_UTC", "Champion", "Items", "Team", "Side", "Role", "PlayerWin", "OverviewPage"]

# Ligues majeures et compétitions internationales (préfixes des pages Leaguepedia).
OVERVIEW_PATTERNS = [
    "LCK/%", "LPL/%", "LEC/%", "LCS/%", "LTA %", "LTA/%", "CBLOL/%", "PCS/%", "VCS/%",
    "LJL/%", "LCP/%", "%Mid-Season Invitational%", "%Season World Championship%",
    "%First Stand%", "%Esports World Cup%",
]
PAGE = 500  # maximum autorisé sans compte


def month_range(start, end):
    y, m = map(int, start.split("-"))
    ye, me = map(int, end.split("-"))
    while (y, m) <= (ye, me):
        yield y, m
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def query(where, offset, session):
    params = {
        "action": "cargoquery", "format": "json", "tables": "ScoreboardPlayers",
        "fields": ",".join(FIELDS), "where": where,
        "order_by": "DateTime_UTC,GameId,Side,Role", "limit": PAGE, "offset": offset,
    }
    for attempt in range(8):
        try:
            r = session.get(API, params=params, headers=HEADERS, timeout=60)
            data = r.json()
        except (requests.RequestException, ValueError):
            data = {"error": {"code": "network"}}
        if "cargoquery" in data:
            return [row["title"] for row in data["cargoquery"]]
        wait = 10 * (attempt + 1)
        print(f"  erreur API ({data.get('error', {}).get('code')}), nouvelle tentative dans {wait} s")
        time.sleep(wait)
    raise RuntimeError("API Leaguepedia indisponible")


def fetch_month(y, m, session):
    first = dt.date(y, m, 1)
    nxt = dt.date(y + (m == 12), m % 12 + 1, 1)
    leagues = " OR ".join(f'OverviewPage LIKE "{p}"' for p in OVERVIEW_PATTERNS)
    where = f'DateTime_UTC >= "{first}" AND DateTime_UTC < "{nxt}" AND ({leagues})'
    rows, offset = [], 0
    while True:
        batch = query(where, offset, session)
        rows += batch
        if len(batch) < PAGE:
            return rows
        offset += PAGE
        time.sleep(1.5)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="2024-01")
    ap.add_argument("--end", default=dt.date.today().strftime("%Y-%m"))
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    this_month = dt.date.today().strftime("%Y-%m")
    session = requests.Session()
    for y, m in month_range(args.start, args.end):
        name = f"{y}-{m:02d}"
        path = OUT / f"{name}.csv"
        if path.exists() and name != this_month:
            continue
        rows = fetch_month(y, m, session)
        with path.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            for r in rows:
                r["DateTime_UTC"] = r.pop("DateTime UTC", "")
                w.writerow({k: r.get(k, "") for k in FIELDS})
        print(f"{name} : {len(rows)} lignes joueur")
        time.sleep(1.5)


if __name__ == "__main__":
    main()
