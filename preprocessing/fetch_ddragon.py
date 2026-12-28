"""Télécharge les métadonnées Data Dragon (Riot) : champions et objets.

Sortie : data/raw/ddragon/champion.json, data/raw/ddragon/item.json, version.txt
Les icônes ne sont pas téléchargées : le site les charge depuis le CDN Data Dragon.

Usage : python preprocessing/fetch_ddragon.py
"""
import json
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "raw" / "ddragon"
BASE = "https://ddragon.leagueoflegends.com"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    version = requests.get(f"{BASE}/api/versions.json", timeout=30).json()[0]
    for name in ("champion", "item"):
        url = f"{BASE}/cdn/{version}/data/en_US/{name}.json"
        data = requests.get(url, timeout=60).json()
        (OUT / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        print(f"{name}.json : {len(data['data'])} entrées (version {version})")
    (OUT / "version.txt").write_text(version, encoding="utf-8")


if __name__ == "__main__":
    main()
