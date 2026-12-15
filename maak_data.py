#!/usr/bin/env python3
"""
Zet gegevens van de pc-versie (../schaaktrainer) om naar JSON voor de telefoonversie.
Starten (met de venv van de pc-versie):
    ../schaaktrainer/.venv/bin/python maak_data.py
"""
import csv
import json
import random
import sys
from pathlib import Path

HIER = Path(__file__).parent
PC = HIER.parent / "schaaktrainer"
sys.path.insert(0, str(PC))

import chess  # noqa: E402

from cursus_data import CURSUSSEN, NIVEAUS  # noqa: E402
from trainer import THEMAS  # noqa: E402
from uitleg import beschrijf_zet, zin  # noqa: E402

PER_BAKJE = 450          # puzzels per 100 ratingpunten
random.seed(7)


def puzzels():
    bakjes = {}
    with open(PC / "data" / "puzzels.csv") as f:
        for r in csv.DictReader(f):
            rating = int(r["Rating"])
            themas = [t for t in r["Themes"].split() if t in THEMAS]
            if not themas or not 400 <= rating < 2400:
                continue
            bakjes.setdefault(rating // 100, []).append(
                [r["PuzzleId"], r["FEN"], r["Moves"], rating, " ".join(themas)])
    lijst = []
    for b in sorted(bakjes):
        rij = bakjes[b]
        random.shuffle(rij)
        lijst += rij[:PER_BAKJE]
    lijst.sort(key=lambda p: p[3])
    return lijst


def cursussen():
    uit = []
    for c in CURSUSSEN:
        lijnen = []
        for lijn in c["lijnen"]:
            bord = chess.Board()
            zetten = []
            for san, tekst in lijn["zetten"]:
                zet = bord.parse_san(san)
                if not tekst:
                    redenen = beschrijf_zet(bord, zet)
                    tekst = f"Deze zet {zin(redenen)}." if redenen else ""
                zetten.append([san, zet.uci(), tekst])
                bord.push(zet)
            lijnen.append({"naam": lijn["naam"], "zetten": zetten, "slot": lijn.get("slot", "")})
        uit.append({k: c[k] for k in ("id", "niveau", "kleur", "titel", "kort", "intro")} | {"lijnen": lijnen})
    return {"niveaus": {str(k): v for k, v in NIVEAUS.items()}, "cursussen": uit}


if __name__ == "__main__":
    data = HIER / "data"
    data.mkdir(exist_ok=True)
    p = puzzels()
    (data / "puzzels.json").write_text(json.dumps(p, separators=(",", ":")))
    (data / "cursus.json").write_text(json.dumps(cursussen(), ensure_ascii=False, separators=(",", ":")))
    (data / "themas.json").write_text(json.dumps(THEMAS, ensure_ascii=False))
    print(f"{len(p)} puzzels, {len(CURSUSSEN)} cursussen, {len(THEMAS)} thema's")
