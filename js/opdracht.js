// Opdrachten in een partij: een kritieke stelling opnieuw spelen (zoals eigen puzzels: terug na 1, 3, 9... dagen).
// Zelfde regels als trainer.py op de pc.
import { profiel } from "./opslag.js";

const DAG = 24 * 3600 * 1000;

export function herspeelToevoegen(fen, kleur, cpVoor, san, besteSan, bron = "") {
  const lijst = (profiel.herspelen ||= []);
  if (lijst.some((h) => h.fen === fen)) return null;
  const item = { id: "h" + (Date.now() % 1e10), fen, kleur: kleur === "w" ? "wit" : "zwart", cp_voor: cpVoor, san,
    beste_san: besteSan, bron, volgende: Date.now() / 1000, interval: 0, gelukt: 0, pogingen: 0 };
  lijst.push(item);
  profiel.herspelen = lijst.slice(-40);
  return item;
}

export const herspelenKlaar = () => (profiel.herspelen || []).filter((h) => (h.volgende || 0) * 1000 <= Date.now());

export function herspeelUitslag(id, gelukt) {
  const h = (profiel.herspelen || []).find((x) => x.id === id);
  if (!h) return 1;
  h.pogingen++;
  if (gelukt) { h.gelukt++; h.interval = h.interval ? Math.min(60, h.interval * 3) : 3; } else h.interval = 1;
  h.volgende = (Date.now() + h.interval * DAG) / 1000;
  return h.interval;
}

/** Een partij-opdracht vanuit de stelling van vóór je fout, tegen een sterke computer. */
export function herspeelSpel(h) {
  return { fen: h.fen, start_fen: h.fen, zetten: [], kleur: h.kleur === "wit" ? "w" : "b",
    rating: Math.max(1300, (profiel.computer_rating || 700) + 400), auto: false, naam: "Sterk", coach: false, terugnames: 0,
    opdracht: { soort: "herspeel", id: h.id, doel: "vasthouden", zetten: 8, cp_voor: h.cp_voor,
      titel: "Kritieke stelling opnieuw spelen",
      uitleg: `Hier speelde je eerder ${h.san} en ging het mis (beter was ${h.beste_san}). Speel nu 8 zetten zonder de stelling weg te geven.` } };
}

/** Opent een opdracht in het partijscherm. */
export function startOpdracht(spel) {
  profiel.opdracht_nu = spel;
  location.hash = "spelen/opdracht";
}
