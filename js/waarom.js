// De knop "Waarom?" bij de coach (zoals waarom.py op de pc): legt uit waarom een zet goed of slecht is.
//  - beschrijfZet:    wat doet een zet? (ontwikkelt, neemt het centrum, valt aan, dekt, ...)
//  - waaromBeste:     waarom de beste zet goed is (rekent zelf de 3 beste zetten uit)
//  - waaromGespeeld:  waarom jouw zet goed of minder goed was (met de analyses die de coach al had)
// Scores komen van Stockfish, vanuit de kant die aan zet is: { cp } of { mate }.
import { Chess } from "../lib/chess.js";
import { cp, engine, winkans } from "./engine.js";
import { WAARDE, STUKNAAM, aanvallenVan, hetStuk, herkenTactiek, legGevolgUit, lijnSan, materiaalVerloop, opsomming, ruilWeg } from "./uitleg.js";

const CENTRUM = new Set(["d4", "e4", "d5", "e5"]);
const STARTVELDEN = { w: new Set(["b1", "g1", "c1", "f1"]), b: new Set(["b8", "g8", "c8", "f8"]) };
const zet = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const tegen = (k) => (k === "w" ? "b" : "w");
const ALLE = [..."abcdefgh"].flatMap((l) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => l + r));

function omgedraaid(ch) {   // zelfde stelling, maar de andere kant aan zet (zoals een nulzet)
  const d = ch.fen().split(" ");
  d[1] = tegen(d[1]); d[3] = "-";
  try { return new Chess(d.join(" ")); } catch { return null; }
}
const kanRokeren = (ch) => ch.moves({ verbose: true }).some((z) => z.flags.includes("k") || z.flags.includes("q"));

export function zin(redenen) {
  if (!redenen.length) return "";
  if (redenen.length === 1) return redenen[0];
  return redenen.slice(0, -1).join(", ") + " en " + redenen.at(-1);
}

/** Korte redenen waarom een zet nuttig is, bijv. ["ontwikkelt het paard", "valt de pion op e5 aan"]. */
export function beschrijfZet(fen, uci, max = 2) {
  const bord = new Chess(fen);
  const kleur = bord.turn(), ander = tegen(kleur);
  let z;
  const na = new Chess(fen);
  try { z = na.move(zet(uci)); } catch { return []; }
  const redenen = [];
  const t = herkenTactiek(fen, uci);
  if (t && !["Onbeschermd stuk", "Penning"].includes(t[0])) redenen.push(t[0] === "Mat" ? "geeft mat" : t[0].toLowerCase());
  const rokade = z.flags.includes("k") || z.flags.includes("q");
  if (rokade) redenen.push("brengt de koning in veiligheid (rokade)");
  if (z.captured) {
    const vorige = bord.history({ verbose: true }).at(-1);
    redenen.push(vorige && vorige.to === z.to ? "neemt terug" : `slaat ${hetStuk(z.captured)} op ${z.to}`);
  }
  if (na.inCheck() && !na.isCheckmate() && !redenen.some((r) => r.includes("schaak"))) redenen.push("geeft schaak");
  if (z.promotion) redenen.push(`promoveert tot ${STUKNAAM[z.promotion]}`);
  if ("nb".includes(z.piece) && STARTVELDEN[kleur].has(z.from)) redenen.push(`ontwikkelt ${hetStuk(z.piece)}`);
  if (z.piece === "p") {
    if (CENTRUM.has(z.to)) redenen.push("neemt het centrum in");
    else if (aanvallenVan(na, z.to).some((v) => CENTRUM.has(v))) redenen.push("vecht om het centrum");
    // gaat er een lijn open voor een loper of dame?
    for (const v of ALLE) {
      const p = na.get(v);
      if (p && p.color === kleur && "bq".includes(p.type) && aanvallenVan(na, v).length >= aanvallenVan(bord, v).length + 2) {
        redenen.push(`opent de weg voor ${hetStuk(p.type)}`);
        break;
      }
    }
  }
  // rokeren mogelijk gemaakt?
  const test = omgedraaid(na);
  if (!rokade && !kanRokeren(bord) && test && kanRokeren(test)) redenen.push("maakt rokeren mogelijk");
  // valt iets aan?
  if (!rokade) {
    const eigen = na.get(z.to);
    for (const doel of aanvallenVan(na, z.to)) {
      const d = na.get(doel);
      if (d && d.color === ander && d.type !== "k" && (WAARDE[d.type] > WAARDE[eigen.type] || !na.attackers(doel, ander).length)) {
        redenen.push(`valt ${hetStuk(d.type)} op ${doel} aan`);
        break;
      }
    }
  }
  // brengt een bedreigd stuk in veiligheid?
  const aanvallers = bord.attackers(z.from, ander);
  if (z.piece !== "k" && aanvallers.length && !z.captured) {
    const laagste = Math.min(...aanvallers.map((v) => WAARDE[bord.get(v).type]));
    if ((laagste < WAARDE[z.piece] || !bord.attackers(z.from, kleur).length) && !na.attackers(z.to, ander).length) {
      redenen.push(`brengt ${hetStuk(z.piece)} in veiligheid`);
    }
  }
  // dekt een bedreigd eigen stuk?
  for (const v of ALLE) {
    const p = na.get(v);
    if (p && p.color === kleur && v !== z.to && !"kp".includes(p.type) && bord.attackers(v, ander).length &&
        !bord.attackers(v, kleur).length && na.attackers(v, kleur).length) {
      redenen.push(`dekt ${hetStuk(p.type)} op ${v}`);
      break;
    }
  }
  return [...new Set(redenen)].slice(0, max);
}

/** +1.3 -> "je staat iets beter (+1.3)", vanuit jou gezien. */
export function standTekst(c) {
  if (Math.abs(c) >= 5000) return c > 0 ? "je kunt mat zetten" : "de tegenstander kan mat zetten";
  const p = c / 100, a = Math.abs(p);
  const woorden = a < 0.4 ? "de stand is ongeveer gelijk"
    : a < 1.2 ? (p > 0 ? "je staat iets beter" : "de tegenstander staat iets beter")
      : a < 3 ? (p > 0 ? "je staat duidelijk beter" : "de tegenstander staat duidelijk beter")
        : (p > 0 ? "je staat gewonnen" : "de tegenstander staat gewonnen");
  return `${woorden} (${p > 0 ? "+" : ""}${p.toFixed(1)})`;
}

const sanVan = (fen, u) => { try { return new Chess(fen).move(zet(u)).san; } catch { return u; } };
const fenNa = (fen, u) => { const c = new Chess(fen); c.move(zet(u)); return c; };

function opbrengst(fen, pv, score, kleur) {
  if (!pv.length) return null;
  if (score.mate !== undefined && score.mate > 0) {
    return score.mate === 1 ? null : `Het leidt tot mat in ${score.mate}: ${lijnSan(fen, pv.slice(0, 2 * score.mate - 1))}.`;
  }
  const [zetten, netto, verloren, gewonnen] = materiaalVerloop(fen, pv, kleur);
  const [v, g] = ruilWeg(verloren, gewonnen);
  if (netto > 0 && g.length) {
    return `Na ${lijnSan(fen, pv.slice(0, Math.max(1, Math.min(zetten, 5))))} win je ${opsomming(g)}` + (v.length ? ` (en geef je ${opsomming(v)}).` : ".");
  }
  return pv.length >= 2 ? `Een mogelijk vervolg: ${lijnSan(fen, pv.slice(0, 5))}.` : null;
}
const omgekeerd = (s) => (s.mate !== undefined ? { mate: -s.mate } : { cp: -s.cp });
const generiek = (t) => !t || t.startsWith("De tegenstander krijgt dan het betere spel");

/** Waarom is de beste zet in `fen` goed? Geeft { regels, pijlen }. */
export async function waaromBeste(fen, kleur, diepte = 12) {
  const lijnen = (await engine.analyse(fen, { diepte, multipv: 3 })).filter((l) => l.pv.length);
  if (!lijnen.length) return { regels: ["Hier valt niets uit te leggen: er is geen zet meer."], pijlen: [] };
  const [eerste] = lijnen, beste = eerste.pv[0], san = sanVan(fen, beste);
  const redenen = beschrijfZet(fen, beste, 3);
  const regels = [redenen.length ? `${san} ${zin(redenen)}.` : `${san} is volgens de computer de sterkste zet, ook al is het een rustige zet.`];
  const o = opbrengst(fen, eerste.pv, eerste.score, kleur);
  if (o) regels.push(o);
  const geeftMat = fenNa(fen, beste).isCheckmate();
  const besteCp = cp(eerste.score);
  if (lijnen.length >= 2) {
    const tweede = lijnen[1], san2 = sanVan(fen, tweede.pv[0]), tweedeCp = cp(tweede.score);
    const verschil = winkans(besteCp) - winkans(tweedeCp);
    if (verschil < 4) regels.push(`${san2} is bijna net zo goed, dus dat had ook gekund.`);
    else if (verschil < 15) regels.push(`${san2} kan ook, maar is iets zwakker.`);
    else {
      regels.push(`Andere zetten zijn duidelijk minder. Na ${san2}: ${standTekst(tweedeCp)}.`);
      const [t] = legGevolgUit(fenNa(fen, tweede.pv[0]).fen(), tweede.pv.slice(1), omgekeerd(tweede.score), kleur);
      if (!generiek(t)) regels.push(`Waarom ${san2} minder is: ${t}`);
    }
  }
  if (!geeftMat) regels.push(`Na ${san}: ${standTekst(besteCp)}.`);
  return { regels, pijlen: [{ van: beste.slice(0, 2), naar: beste.slice(2, 4), kleur: "groen" }] };
}

/** Waarom was `uci` in `fen` goed of minder goed? voor/na = analyses van de coach (vanuit jou). */
/** Eerste woord klein, als het een gewoon woord is (geen zet zoals Nxh5). */
const klein = (t) => (["De", "Het", "Na", "Met", "Je", "Dan", "Een"].includes(t.split(" ")[0]) ? t[0].toLowerCase() + t.slice(1) : t);

export function waaromGespeeld(fen, uci, voor, na, kleur) {
  const san = sanVan(fen, uci), beste = voor.pv[0];
  const voorCp = cp(voor.score), naCp = cp(na.score);
  const verlies = uci === beste ? 0 : Math.max(0, winkans(voorCp) - winkans(naCp));
  const redenen = beschrijfZet(fen, uci, 3);
  const regels = [], pijlen = [];
  const bordNa = fenNa(fen, uci);
  const antwoord = na.pv.slice(1);
  if (uci === beste || verlies < 3) {
    regels.push(`${san} was ${uci === beste ? "de beste zet" : "een prima zet"}${redenen.length ? `: hij ${zin(redenen)}.` : "."}`);
    const o = opbrengst(fen, na.pv, na.score, kleur);
    if (o) regels.push(o);
    if (uci !== beste && beste) regels.push(`${sanVan(fen, beste)} was nog net iets beter, maar het verschil is heel klein.`);
  } else {
    // eerst het probleem, daarna pas wat er wél goed aan was
    const [t] = antwoord.length ? legGevolgUit(bordNa.fen(), antwoord, omgekeerd(na.score), kleur) : [""];
    if (!generiek(t)) regels.push(`Het probleem met ${san}: ${klein(t)}`);
    else if (verlies >= 15 && antwoord.length) regels.push(`Na ${san} kan de tegenstander sterk antwoorden met ${sanVan(bordNa.fen(), antwoord[0])}.`);
    else if (beste) regels.push(`Er gaat niets echt mis met ${san}, maar hij doet minder dan ${sanVan(fen, beste)}.`);
    if (redenen.length) regels.push(`Wel goed aan ${san}: hij ${zin(redenen)}.`);
    if (antwoord.length) pijlen.push({ van: antwoord[0].slice(0, 2), naar: antwoord[0].slice(2, 4), kleur: "rood" });
    if (beste) {
      const rb = beschrijfZet(fen, beste, 3);
      regels.push(`${sanVan(fen, beste)} was beter${rb.length ? `: die zet ${zin(rb)}.` : "."}`);
      const o = opbrengst(fen, voor.pv, voor.score, kleur);
      if (o) regels.push(o);
    }
    if (verlies < 8) regels.push("Het verschil is niet groot; het is vooral een gemiste kans om beter te staan.");
  }
  if (!bordNa.isCheckmate()) regels.push(`Vóór je zet: ${standTekst(voorCp)}. Na ${san}: ${standTekst(naCp)}.`);
  return { regels, pijlen };
}
