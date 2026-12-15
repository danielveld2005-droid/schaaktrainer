// Prestaties (badges): dezelfde als op de pc. Worden bij het openen van het startscherm en het profiel
// gecontroleerd; nieuwe verschijnen als melding.
import { bewaar, gegevens, melding, profiel, reeks } from "./opslag.js";

const eigenPartijen = () => profiel.partijen.filter((x) => !x.import);
const nauwk = (x) => x.analyse?.nauwkeurigheid ?? x.nauwkeurigheid ?? 0;
const tegen = (x) => x.tegen ?? x.computer_rating ?? 0;
const eindspel = (les) => (profiel.eindspel?.[les]?.gelukt || 0) > 0;
const snel = (k) => profiel.snel?.[k] || 0;

function besteReeks() {
  const nu = reeks();
  if (nu > (profiel.beste_reeks || 0)) profiel.beste_reeks = nu;
  return Math.max(nu, profiel.beste_reeks || 0);
}

// [id, symbool, titel, uitleg, controle(cursussenKlaar)]
export const PRESTATIES = [
  ["eerste_puzzel", "♞", "Eerste puzzel", "Los je eerste puzzel op.", () => profiel.gespeeld >= 1],
  ["puzzels_50", "♞", "Puzzelaar", "Speel 50 puzzels.", () => profiel.gespeeld >= 50],
  ["puzzels_250", "♞", "Puzzelfanaat", "Speel 250 puzzels.", () => profiel.gespeeld >= 250],
  ["rating_800", "↑", "800+", "Haal een puzzelrating van 800.", () => profiel.rating >= 800],
  ["rating_1000", "↑", "1000+", "Haal een puzzelrating van 1000.", () => profiel.rating >= 1000],
  ["rating_1200", "↑", "1200+", "Haal een puzzelrating van 1200.", () => profiel.rating >= 1200],
  ["eerste_partij", "♚", "Eerste partij", "Speel een partij uit tegen de computer.", () => eigenPartijen().length >= 1],
  ["eerste_winst", "♚", "Eerste overwinning", "Win een partij van de computer.", () => eigenPartijen().some((x) => x.uitslag === "gewonnen")],
  ["winst_1000", "♚", "Sterk gespeeld", "Win van de computer op niveau 'Gemiddeld' (±1000) of hoger.",
    () => eigenPartijen().some((x) => x.uitslag === "gewonnen" && tegen(x) >= 1000)],
  ["winst_1300", "♛", "Reuzendoder", "Win van de computer op niveau 'Sterk' (±1300) of hoger.",
    () => eigenPartijen().some((x) => x.uitslag === "gewonnen" && tegen(x) >= 1300)],
  ["zonder_terug", "✔", "Op eigen kracht", "Win een coachpartij zonder terug te nemen.",
    () => eigenPartijen().some((x) => x.uitslag === "gewonnen" && (x.coach || x.modus === "Coach") && !x.terugnames)],
  ["nauwkeurig_80", "◎", "Nauwkeurig", "Speel een partij met 80% nauwkeurigheid of meer.", () => eigenPartijen().some((x) => nauwk(x) >= 80)],
  ["nauwkeurig_90", "◎", "Messcherp", "Speel een partij met 90% nauwkeurigheid of meer.", () => eigenPartijen().some((x) => nauwk(x) >= 90)],
  ["eigen_10", "★", "Leren van fouten", "Los 10 puzzels uit je eigen partijen goed op.",
    () => (profiel.eigen_puzzels || []).reduce((s, x) => s + (x.goed || 0), 0) >= 10],
  ["dame_mat", "♛", "Matzetter", "Zet mat met dame en koning.", () => eindspel("dame_mat")],
  ["toren_mat", "♜", "Torenmeester", "Zet mat met toren en koning.", () => eindspel("toren_mat")],
  ["twee_torens", "♜", "Trap af", "Zet mat met twee torens.", () => eindspel("twee_torens")],
  ["pion_promotie", "♟", "Nieuwe dame", "Laat een pion promoveren in de eindspeltraining.", () => eindspel("pion_promoveren")],
  ["reeks_3", "✦", "Op dreef", "Haal 3 dagen op rij je dagdoel.", () => besteReeks() >= 3],
  ["reeks_7", "✦", "Een hele week", "Haal 7 dagen op rij je dagdoel.", () => besteReeks() >= 7],
  ["reeks_30", "✦", "Een maand lang", "Haal 30 dagen op rij je dagdoel.", () => besteReeks() >= 30],
  ["race_10", "⚡", "Snelle denker", "Los 10 puzzels op in één puzzelrace.", () => snel("race") >= 10],
  ["race_20", "⚡", "Bliksem", "Los 20 puzzels op in één puzzelrace.", () => snel("race") >= 20],
  ["coord_20", "⊕", "Bordkenner", "Vind 20 velden in één coördinatenronde.", () => Math.max(snel("coord_wit"), snel("coord_zwart")) >= 20],
  ["zicht_8", "◉", "Fotografisch geheugen", "Haal 8/10 bij bordzicht.", () => snel("zicht") >= 8],
  ["les_alle", "♟", "Alle lessen", "Bekijk alle tactieklessen.", () => Object.keys(profiel.lessen || {}).length >= 10],
  ["cursus_1", "♝", "Openingsleerling", "Rond een openingscursus af.", (klaar) => klaar >= 1],
  ["cursus_4", "♝", "Repertoire", "Rond 4 openingscursussen af.", (klaar) => klaar >= 4],
  ["import", "⇩", "Verzamelaar", "Importeer je partijen van Lichess of Chess.com.", () => profiel.partijen.some((x) => x.import)],
];

async function cursussenKlaar() {
  const { cursussen } = await gegevens("cursus");
  return cursussen.filter((c) => c.lijnen.every((_, i) => (profiel.cursus[c.id]?.[i]?.goed_op_rij || 0) >= 2)).length;
}

/** Controleert welke prestaties nieuw gehaald zijn, bewaart ze en laat ze zien. */
export async function controleer() {
  const behaald = (profiel.prestaties ||= {});
  const klaar = await cursussenKlaar();
  const nieuw = [];
  for (const [id, symbool, titel, , controle] of PRESTATIES) {
    if (behaald[id]) continue;
    let gehaald = false;
    try { gehaald = controle(klaar); } catch { /* ontbrekende gegevens: nog niet gehaald */ }
    if (gehaald) { behaald[id] = new Date().toLocaleDateString("nl-NL"); nieuw.push(`${symbool} ${titel}`); }
  }
  if (nieuw.length) {
    bewaar();
    melding(`Nieuwe prestatie${nieuw.length > 1 ? "s" : ""}: ${nieuw.join(", ")}`, 4500);
  }
  return nieuw;
}

export function prestatiesHtml(esc) {
  const behaald = profiel.prestaties || {};
  return `<div class="prestaties">${PRESTATIES.map(([id, symbool, titel, uitleg]) =>
    `<div class="prestatie ${behaald[id] ? "behaald" : ""}"><span class="symbool">${symbool}</span>
      <span><b>${esc(titel)}</b><small>${esc(uitleg)}${behaald[id] ? ` · ${esc(behaald[id])}` : ""}</small></span></div>`).join("")}</div>`;
}
