// De coach legt uit: welke tactiek zit erin, en wat verlies je? (overgezet van schaakbrein.py)
import { Chess } from "../lib/chess.js";

export const WAARDE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const STUKNAAM = { p: "pion", n: "paard", b: "loper", r: "toren", q: "dame", k: "koning" };
const MEERVOUD = { p: "pionnen", n: "paarden", b: "lopers", r: "torens", q: "dames" };
const TELWOORD = { 1: "een", 2: "twee", 3: "drie", 4: "vier" };
export const hetStuk = (t) => (t === "n" ? "het " : "de ") + STUKNAAM[t];
const RICHTINGEN = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
RICHTINGEN.q = [...RICHTINGEN.b, ...RICHTINGEN.r];
const LIJNEN = "abcdefgh";
const veldNaam = (c, r) => LIJNEN[c] + (r + 1);
const tegen = (k) => (k === "w" ? "b" : "w");

export function aanvallenVan(ch, veld) {
  // alle velden die het stuk op `veld` aanvalt
  const stuk = ch.get(veld);
  const uit = [];
  for (let c = 0; c < 8; c++) for (let r = 0; r < 8; r++) {
    const v = veldNaam(c, r);
    if (v !== veld && ch.attackers(v, stuk.color).includes(veld)) uit.push(v);
  }
  return uit;
}

function straal(ch, veld, dx, dy, max = 2) {
  const gevonden = [];
  let c = LIJNEN.indexOf(veld[0]) + dx, r = Number(veld[1]) - 1 + dy;
  while (c >= 0 && c < 8 && r >= 0 && r < 8 && gevonden.length < max) {
    const v = veldNaam(c, r);
    const p = ch.get(v);
    if (p) gevonden.push([v, p]);
    c += dx; r += dy;
  }
  return gevonden;
}

function gaatVerloren(na, veld) {
  // kan de tegenstander (aan zet in `na`) het stuk op `veld` voordelig slaan?
  const stuk = na.get(veld);
  const gedekt = na.attackers(veld, stuk.color).length > 0;
  return na.moves({ verbose: true }).some((z) => z.to === veld && (!gedekt || WAARDE[z.piece] < WAARDE[stuk.type]));
}

/** Welke tactiek voert `zet` (uci) uit in stelling `fen`? Geeft [naam, uitleg] of null. */
export function herkenTactiek(fen, uci) {
  const voor = new Chess(fen);
  const aanvaller = voor.turn(), slachtoffer = tegen(aanvaller);
  let z;
  try { z = voor.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; }
  const na = voor;   // de zet is nu gedaan
  const san = z.san, stuk = na.get(z.to);

  if (na.isCheckmate()) {
    const koning = zoekKoning(na, slachtoffer);
    const rij = Number(koning[1]) - 1, lijn = LIJNEN.indexOf(koning[0]);
    const voorRij = rij === 0 ? 1 : rij - 1;
    const velden = [lijn - 1, lijn, lijn + 1].filter((c) => c >= 0 && c < 8).map((c) => veldNaam(c, voorRij));
    const opgesloten = velden.every((v) => na.get(v) && na.get(v).color === slachtoffer);
    if ((rij === 0 || rij === 7) && "rq".includes(stuk.type) && Number(z.to[1]) - 1 === rij && opgesloten)
      return ["Achterste-rij-mat", `${san} is mat op de achterste rij: de koning zit opgesloten achter zijn eigen stukken.`];
    return ["Mat", `${san} is mat.`];
  }
  const koningVeld = zoekKoning(na, slachtoffer);
  if (na.attackers(koningVeld, aanvaller).length >= 2)
    return ["Dubbelschaak", `${san} geeft dubbelschaak: de koning moet weg en de rest valt.`];

  const veilig = !gaatVerloren(na, z.to);
  if (veilig) {
    const doelen = [];
    for (const v of aanvallenVan(na, z.to)) {
      const p = na.get(v);
      if (p && p.color === slachtoffer && p.type !== "p") {
        const ongedekt = na.attackers(v, slachtoffer).length === 0;
        if (p.type === "k" || WAARDE[p.type] > WAARDE[stuk.type] || ongedekt) doelen.push(p.type);
      }
    }
    if (doelen.length >= 2) {
      doelen.sort((a, b) => WAARDE[b] - WAARDE[a]);
      return ["Vork", `Met ${san} valt ${hetStuk(stuk.type)} tegelijk ${hetStuk(doelen[0])} en ${hetStuk(doelen[1])} aan (een vork).`];
    }
    for (const [dx, dy] of RICHTINGEN[stuk.type] || []) {
      const rij = straal(na, z.to, dx, dy);
      if (rij.length === 2 && rij[0][1].color === slachtoffer && rij[1][1].color === slachtoffer) {
        const [[s1, p1], [, p2]] = rij;
        if (p1.type === "k") {
          if (WAARDE[p2.type] >= 3)
            return ["Spies", `Met ${san} geeft ${hetStuk(stuk.type)} schaak; als de koning wegstapt, valt ${hetStuk(p2.type)} erachter (een spies).`];
        } else if (p2.type === "k") {
          return ["Penning", `Na ${san} staat ${hetStuk(p1.type)} op ${s1} vastgepend: hij mag niet weg, want dan staat de koning schaak.`];
        } else if (WAARDE[p2.type] > WAARDE[p1.type] && WAARDE[p2.type] > WAARDE[stuk.type]) {
          return ["Penning", `Na ${san} staat ${hetStuk(p1.type)} op ${s1} vastgepend: gaat hij weg, dan valt ${hetStuk(p2.type)} erachter.`];
        } else if (WAARDE[p1.type] > WAARDE[p2.type] && WAARDE[p2.type] >= 3 && WAARDE[p1.type] > WAARDE[stuk.type]) {
          return ["Spies", `Met ${san} wordt ${hetStuk(p1.type)} aangevallen; gaat die weg, dan valt ${hetStuk(p2.type)} erachter (een spies).`];
        }
      }
    }
  }
  // aftrekaanval: door de zet komt een ander lang-afstandsstuk vrij dat nu iets waardevols aanvalt
  const ervoor = new Chess(fen);
  for (const rij of na.board()) for (const s of rij) {
    if (!s || s.color !== aanvaller || s.square === z.to || !RICHTINGEN[s.type]) continue;
    for (const doel of aanvallenVan(na, s.square)) {
      const d = na.get(doel);
      if (!d || d.color !== slachtoffer || d.type === "p" || ervoor.attackers(doel, aanvaller).includes(s.square)) continue;
      if (d.type === "k" || na.attackers(doel, slachtoffer).length === 0 || WAARDE[d.type] > WAARDE[s.type])
        return ["Aftrekaanval", `Door ${san} komt de weg vrij voor ${hetStuk(s.type)} op ${s.square}, die nu ${hetStuk(d.type)} aanvalt (een aftrekaanval).`];
    }
  }
  if (z.captured) {
    const ch = new Chess(fen);
    if (ch.attackers(z.to, slachtoffer).length === 0)
      return ["Onbeschermd stuk", `${hetStuk(z.captured)[0].toUpperCase() + hetStuk(z.captured).slice(1)} op ${z.to} stond niet gedekt en gaat met ${san} verloren.`];
  }
  return null;
}

function zoekKoning(ch, kleur) {
  for (const rij of ch.board()) for (const s of rij) if (s && s.type === "k" && s.color === kleur) return s.square;
  return null;
}

// ---------- materiaal tellen langs een lijn ----------
const som = (lijst) => lijst.reduce((t, p) => t + (p.startsWith("=") ? WAARDE[p[1]] - 1 : WAARDE[p]), 0);

/** Speelt `pv` na vanaf `fen` en telt wat `kleur` verliest/wint tot de stelling rustig is. */
export function materiaalVerloop(fen, pv, kleur, max = 10) {
  const ch = new Chess(fen);
  const verloren = [], gewonnen = [], rust = [];
  for (let i = 0; i < Math.min(pv.length, max); i++) {
    const u = pv[i];
    let z;
    try { z = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    const mijn = z.color === kleur;
    if (z.captured) (mijn ? gewonnen : verloren).push(z.captured);
    if (z.promotion) (mijn ? gewonnen : verloren).push("=" + z.promotion);
    const volgende = pv[i + 1];
    const slaatNog = volgende && ch.moves({ verbose: true }).some((m) => m.from + m.to === volgende.slice(0, 4) && m.captured);
    if (!slaatNog) rust.push([i + 1, som(gewonnen) - som(verloren), [...verloren], [...gewonnen]]);
  }
  if (!rust.length) return [0, 0, [], []];
  const laatste = rust[rust.length - 1];
  return rust.find((p) => p[1] === laatste[1] && p[2].length === laatste[2].length) || laatste;
}

export function opsomming(stukken) {
  const soorten = [...new Set(stukken)].sort((a, b) => WAARDE[b] - WAARDE[a]);
  const delen = soorten.map((s) => {
    const n = stukken.filter((x) => x === s).length;
    return `${TELWOORD[n] || n} ${n === 1 ? STUKNAAM[s] : MEERVOUD[s]}`;
  });
  if (delen.length <= 1) return delen.join("");
  return delen.slice(0, -1).join(", ") + " en " + delen[delen.length - 1];
}

export function ruilWeg(verloren, gewonnen) {
  const v = verloren.filter((p) => !p.startsWith("=")), g = gewonnen.filter((p) => !p.startsWith("="));
  for (const p of [...v]) {
    const i = g.indexOf(p);
    if (i >= 0) { g.splice(i, 1); v.splice(v.indexOf(p), 1); }
  }
  return [v, g];
}

/**
 * Stukken van `kleur` die nu weg kunnen: aangevallen en niet gedekt, of aangevallen door iets goedkopers
 * (zelfde regel als in_gevaar op de pc). Geeft { veld: uitleg }. De koning telt niet mee.
 */
export function inGevaar(fen, kleur) {
  // de tegenstander laten zetten: dan tellen alleen aanvallers die echt kunnen slaan (geen gepende stukken)
  const delen = fen.split(" ");
  delen[1] = tegen(kleur); delen[3] = "-";
  let ander;
  try { ander = new Chess(delen.join(" ")); } catch { return {}; }
  const ch = new Chess(fen);
  const slagen = ander.moves({ verbose: true }).filter((m) => m.captured);
  const uit = {};
  for (const rij of ch.board()) for (const s of rij) {
    if (!s || s.color !== kleur || s.type === "k") continue;
    const aanvallers = slagen.filter((m) => m.to === s.square);
    if (!aanvallers.length) continue;
    const goedkoopst = aanvallers.reduce((a, b) => (WAARDE[b.piece] < WAARDE[a.piece] ? b : a));
    const gedekt = ch.attackers(s.square, kleur).length > 0;
    const naam = `${hetStuk(s.type)} op ${s.square}`, door = `${hetStuk(goedkoopst.piece)} op ${goedkoopst.from}`;
    if (!gedekt) uit[s.square] = `${naam}: aangevallen door ${door} en niet gedekt`;
    else if (WAARDE[goedkoopst.piece] < WAARDE[s.type]) uit[s.square] = `${naam}: aangevallen door ${door}, die minder waard is`;
  }
  return uit;
}

/** Jouw schaakjes en slagen in deze stelling (SAN), voor de denkcheck. */
export function forcerendeZetten(fen) {
  const schaak = [], slag = [];
  for (const m of new Chess(fen).moves({ verbose: true })) {
    if (m.san.includes("+") || m.san.includes("#")) schaak.push(m.san);
    else if (m.captured) slag.push(m.san);
  }
  return [schaak, slag];
}

/** Waarom is pv[0] (van de tegenstander, die in `fen` aan zet is) gevaarlijk voor `ik`? */
export function legDreigingUit(fen, pv, ik) {
  const ch = new Chess(fen);
  let z;
  try { z = ch.move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] }); } catch { return ""; }
  if (ch.isCheckmate()) return `${z.san} is mat!`;
  const delen = [];
  const t = herkenTactiek(fen, pv[0]);
  if (t) delen.push(`${t[0]}: ${t[1]}`);
  let lijst = pv.slice(0, 6);
  const b = new Chess(fen);
  for (let i = 0; i < lijst.length; i++) {
    try { b.move({ from: lijst[i].slice(0, 2), to: lijst[i].slice(2, 4), promotion: lijst[i][4] }); }
    catch { lijst = lijst.slice(0, i); break; }
    if (b.isCheckmate()) { delen.push(`Na ${lijnSan(fen, lijst.slice(0, i + 1))} sta je mat.`); return delen.join(" "); }
  }
  const [, netto, , gewonnen] = materiaalVerloop(fen, lijst, tegen(ik));
  if (netto > 0 && gewonnen.length) delen.push(`Na ${lijnSan(fen, lijst)} ben je ${opsomming(gewonnen.filter((p) => !p.startsWith("=")))} kwijt.`);
  else if (!delen.length) delen.push(`Na ${lijnSan(fen, lijst)} sta je duidelijk slechter.`);
  return delen.join(" ");
}

export function lijnSan(fen, pv) {
  const ch = new Chess(fen);
  const uit = [];
  for (const u of pv) {
    let z;
    try { z = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    const nr = ch.moveNumber() - (z.color === "b" ? 1 : 0);
    uit.push(z.color === "w" ? `${nr}.${z.san}` : (uit.length ? z.san : `${nr}...${z.san}`));
  }
  return uit.join(" ");
}

/**
 * Legt uit wat de tegenstander kan doen in `fen` (tegenstander aan zet) met lijn `pv`.
 * score = Stockfish-score vanuit de tegenstander. kleur = jouw kleur.
 */
export function legGevolgUit(fen, pv, score, kleur) {
  if (!pv.length) return ["", null];
  const ch = new Chess(fen);
  let eerste;
  try { eerste = ch.move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] }).san; } catch { return ["", null]; }
  if (score.mate !== undefined && score.mate > 0) {
    const n = score.mate;
    if (n === 1) return [`De tegenstander geeft dan mat met ${eerste}!`, "Mat"];
    return [`De tegenstander kan dan in ${n} zetten mat geven: ${lijnSan(fen, pv.slice(0, 2 * n - 1))}.`, "Mat"];
  }
  let tactiek = herkenTactiek(fen, pv[0]);
  if (!tactiek && pv.length >= 3) {
    const b = new Chess(fen);
    try {
      b.move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] });
      b.move({ from: pv[1].slice(0, 2), to: pv[1].slice(2, 4), promotion: pv[1][4] });
      tactiek = herkenTactiek(b.fen(), pv[2]);
    } catch { /* lijn klopt niet meer */ }
  }
  const [zetten, netto, verloren, gewonnen] = materiaalVerloop(fen, pv, kleur);
  const delen = [];
  if (tactiek) delen.push(tactiek[1]);
  if (netto < 0) {
    const lijn = lijnSan(fen, pv.slice(0, Math.min(zetten, 4))) + (zetten > 4 ? " …" : "");
    const [v, g] = ruilWeg(verloren, gewonnen);
    if (verloren.some((p) => p.startsWith("="))) delen.push(`Na ${lijn} krijgt de tegenstander een nieuwe dame.`);
    else if (v.length && g.length) delen.push(`Na ${lijn} verlies je ${opsomming(v)} en win je maar ${opsomming(g)}.`);
    else if (v.length) delen.push(`Na ${lijn} ben je ${opsomming(v)} kwijt.`);
    else delen.push(`Na ${lijn} sta je ${-netto} punt${-netto === 1 ? "" : "en"} aan materiaal achter.`);
  }
  if (!delen.length) delen.push(`De tegenstander krijgt dan het betere spel, te beginnen met ${eerste}.`);
  return [delen.join(" "), tactiek ? tactiek[0] : null];
}
