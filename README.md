# Schaaktrainer (telefoonversie)

Schaaktrainer als web-app: werkt in de browser van je telefoon en ook **zonder internet**
(na de eerste keer openen). Zet hem op je beginscherm via het browsermenu → *Toevoegen aan startscherm*.

- **Puzzels** (Lichess, CC0) die zich aanpassen aan je rating en je zwakste thema's
- **Spelen met coach**: waarschuwt bij fouten en dreigingen, met tip en terugnemen
- **Openingscursus** met herhaling op tussenpozen (dezelfde cursus als de pc-versie)
- **Tactieklessen** (10 thema's) en **eindspeltraining** (5 basiseindspellen tegen Stockfish)
- **Puzzelrace**: zoveel mogelijk puzzels in 3 minuten
- **Analyse na een partij**: fouten met uitleg; je fouten worden eigen puzzels met herhaling
- **Synchroniseren met de pc-versie** via een geheime gist op je eigen GitHub-account
- **Dagtraining** met reeks, **profiel** met grafiek, back-up maken/terugzetten

Alles staat op je eigen telefoon (localStorage); er wordt niets naar een server gestuurd.

## Bestanden
| | |
|---|---|
| `index.html`, `style.css` | de pagina en opmaak |
| `js/` | de schermen (`start`, `puzzels`, `partij`, `cursus`, `profiel`), het bord, Stockfish-koppeling en uitleg |
| `sw.js` | service worker: bewaart alles voor offline gebruik (verhoog `VERSIE` bij een nieuwe uitgave) |
| `data/` | puzzels (15.000), cursus, lessen, eindspelstellingen en thema's, gemaakt met `maak_data.py` uit de pc-versie |
| `tests/test.html` | automatische test (open via een lokale webserver) |

Lokaal proberen: `python3 -m http.server 8765` en open <http://localhost:8765>.

## Licenties en makers
- **Stockfish 19 (lite, single-threaded WASM)** via [stockfish.js](https://github.com/nmrugg/stockfish.js) — GPLv3, zie `lib/stockfish/LICENSE-GPL3.txt`.
  Broncode: <https://github.com/official-stockfish/Stockfish> en <https://github.com/nmrugg/stockfish.js>.
- **chess.js** — BSD-2-Clause, zie `lib/chess.js.LICENSE.txt`.
- **Schaakstukken** "cburnett" door Colin M.L. Burnett — CC BY-SA 3.0.
- **Puzzels**: [Lichess puzzle database](https://database.lichess.org/#puzzles) — CC0.
- De eigen code van deze app valt, omdat Stockfish meegeleverd wordt, ook onder GPLv3.
