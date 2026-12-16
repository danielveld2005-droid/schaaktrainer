// Analyse na de partij, zet voor zet (zelfde regels als de pc-versie, zetanalyse.py en partijverslag.py).
// Per stelling rekent Stockfish de 3 beste zetten uit. Elke zet krijgt een cijfer (0-100), een label,
// uitleg, de beste lijn en de 3 beste alternatieven. Daarnaast: coach in 3 punten, tijd, opening en patronen.
import { Chess } from "../lib/chess.js";
import { cp, engine, winkans } from "./engine.js";
import { gegevens } from "./opslag.js";
import { WAARDE, herkenTactiek, legGevolgUit, lijnSan } from "./uitleg.js";
import { beschrijfZet, standTekst, waaromGespeeld, zin } from "./waarom.js";

export const DIEPTE = 12;
export const LABEL = {
  Briljant: ["!!", "briljant"], Sterk: ["!", "sterk"], "Beste zet": ["★", "goed"], Goed: ["✔", "goed"],
  Onnauwkeurig: ["?!", "let-op"], Fout: ["?", "oranje"], Blunder: ["??", "fout"], "Gemiste kans": ["✗", "info"],
};
export const GOED = ["Briljant", "Sterk", "Beste zet", "Goed"];
export const FOUTEN = ["Onnauwkeurig", "Fout", "Blunder", "Gemiste kans"];
const GROOT = ["Fout", "Blunder", "Gemiste kans"];
const TACTIEK_THEMA = { Vork: "fork", Penning: "pin", Spies: "skewer", Aftrekaanval: "discoveredAttack",
  "Achterste-rij-mat": "backRankMate", Mat: "mateIn2", "Onbeschermd stuk": "hangingPiece", Dubbelschaak: "doubleCheck" };

const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export const cijferVan = (verlies) => Math.max(0, Math.min(100, Math.round(100 - 2.6 * verlies)));
export const nauwkeurigheid = (v) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * v) - 3.1669));
export const zetNummer = (r) => `${Math.floor(r.ply / 2) + 1}${r.kleur === "w" ? "." : "..."}`;
const omgekeerd = (s) => (s.mate !== undefined ? { mate: -s.mate } : { cp: -s.cp });

function labelVoor(verlies, zet, beste, kansGemist, voor, na) {
  if (na <= -9000 && voor > -9000) return "Blunder";
  if (kansGemist) return "Gemiste kans";
  if (verlies >= 30) return "Blunder";
  if (verlies >= 18) return "Fout";
  if (verlies >= 9) return "Onnauwkeurig";
  return zet === beste ? "Beste zet" : "Goed";
}

function fase(ch, ply) {
  if (ply < 20) return "opening";
  let m = 0;
  for (const rij of ch.board()) for (const s of rij) if (s && s.type !== "p" && s.type !== "k") m += WAARDE[s.type];
  return m <= 20 ? "eindspel" : "middenspel";
}

/** Geeft deze zet een stuk weg? (daarna aangevallen en niet genoeg gedekt) */
export function offer(fen, uci) {
  const ch = new Chess(fen);
  const stuk = ch.get(uci.slice(0, 2));
  if (!stuk || stuk.type === "p" || stuk.type === "k") return false;
  const geslagen = ch.get(uci.slice(2, 4));
  if (geslagen && WAARDE[geslagen.type] >= WAARDE[stuk.type]) return false;
  let z;
  try { z = ch.move(zetVan(uci)); } catch { return false; }
  if (ch.inCheck() && ch.moves().length <= 2) return false;
  const tegen = stuk.color === "w" ? "b" : "w";
  const aanvallers = ch.attackers(z.to, tegen);
  if (!aanvallers.length) return false;
  const laagste = Math.min(...aanvallers.map((v) => WAARDE[ch.get(v).type]));
  return laagste < WAARDE[stuk.type] || !ch.attackers(z.to, stuk.color).length;
}

/** Rekent de hele partij door. voortgang(deel) wordt tussendoor aangeroepen. */
export async function analyseer(zetten, kleur, voortgang = () => {}, gestopt = () => false, diepte = DIEPTE, startFen = undefined) {
  const ch = new Chess(startFen);
  const standen = [];   // per stelling: cp vanuit wit, en de 3 beste lijnen (score vanuit wie aan zet is)
  for (let i = 0; i <= zetten.length; i++) {
    if (ch.isCheckmate()) standen.push({ cp: ch.turn() === "w" ? -10000 : 10000, lijnen: [] });
    else if (ch.isGameOver()) standen.push({ cp: 0, lijnen: [] });
    else {
      const lijnen = (await engine.analyse(ch.fen(), { diepte, multipv: 3, tijd: 2000 })).filter((l) => l.pv.length);
      const s = lijnen.length ? cp(lijnen[0].score) : 0;
      standen.push({ cp: ch.turn() === "w" ? s : -s, lijnen });
    }
    if (gestopt()) return null;
    voortgang((i + 1) / (zetten.length + 1));
    if (i < zetten.length) ch.move(zetVan(zetten[i]));
  }
  const bord = new Chess(startFen);
  const res = [];
  for (let i = 0; i < zetten.length; i++) {
    const wie = bord.turn(), teken = wie === "w" ? 1 : -1, uci = zetten[i];
    const lijnen = standen[i].lijnen, beste = lijnen[0]?.pv[0] || null;
    const voor = standen[i].cp * teken;
    const eigen = lijnen.find((l) => l.pv[0] === uci);
    const na = eigen ? cp(eigen.score) : standen[i + 1].cp * teken;
    const verlies = uci === beste ? 0 : Math.max(0, winkans(voor) - winkans(na));
    let kansGemist = false, afgestraft = false;
    if (i >= 1) {
      const kans = winkans(voor) - winkans(standen[i - 1].cp * teken) >= 20;
      kansGemist = kans && verlies >= 15;
      afgestraft = kans && verlies < 5;
    }
    let label = labelVoor(verlies, uci, beste, kansGemist, voor, na);
    const fen = bord.fen();
    if (verlies < 2 && winkans(voor) >= 8 && winkans(voor) <= 85 && winkans(na) >= 45 && offer(fen, uci)) label = "Briljant";
    else if (GOED.includes(label) && lijnen.length >= 2 && winkans(voor) <= 92 && verlies < 3
      && winkans(cp(lijnen[0].score)) - winkans(cp(lijnen[1].score)) >= 15) label = "Sterk";
    const z = bord.move(zetVan(uci));
    const sanVan = (u) => { try { return new Chess(fen).move(zetVan(u)).san; } catch { return u; } };
    const r = {
      ply: i, san: z.san, uci, kleur: wie, fen, fase: fase(bord, i), verlies: Math.round(verlies * 10) / 10,
      cijfer: cijferVan(verlies), label, beste, besteSan: beste ? sanVan(beste) : null, afgestraft,
      cpVoor: standen[i].cp, cpNa: standen[i + 1].cp, uitleg: "", tactiek: null,
      besteLijn: (lijnen[0]?.pv || []).slice(0, 8),
      alternatieven: lijnen.map((l) => [sanVan(l.pv[0]), cijferVan(Math.max(0, winkans(voor) - winkans(cp(l.score)))), l.pv[0]]),
      regels: [],
    };
    r.besteLijnSan = r.besteLijn.length ? lijnSan(fen, r.besteLijn) : "";
    const volgende = standen[i + 1].lijnen[0];
    if (wie === kleur) {
      if (label === "Gemiste kans" && beste) {
        const t = herkenTactiek(fen, beste);
        r.tactiek = t && t[0];
        r.uitleg = `De tegenstander had net een fout gemaakt. Met ${r.besteSan} had je daarvan kunnen profiteren.` + (t ? " " + t[1] : "");
      } else if (FOUTEN.includes(label) && volgende) {
        [r.uitleg, r.tactiek] = legGevolgUit(bord.fen(), volgende.pv, volgende.score, kleur);
      }
      if (lijnen.length) {
        const naInfo = eigen ? { score: eigen.score, pv: eigen.pv }
          : { score: volgende ? omgekeerd(volgende.score) : { cp: na }, pv: [uci, ...(volgende?.pv || [])] };
        try { r.regels = waaromGespeeld(fen, uci, lijnen[0], naInfo, kleur).regels; } catch { r.regels = []; }
      }
      if (label === "Gemiste kans" && r.uitleg) r.regels.unshift(r.uitleg);
      if (label === "Briljant") r.regels.unshift("Briljant! Je offert materiaal, maar de stelling wordt er juist beter van.");
      else if (label === "Sterk") r.regels.unshift("Sterk gevonden: dit was de enige zet die de stelling goed hield.");
    } else {
      const red = beschrijfZet(fen, uci, 2);
      if (GOED.includes(label)) r.regels.push(`De tegenstander speelde een goede zet${red.length ? `: ${z.san} ${zin(red)}.` : "."}`);
      else {
        r.regels.push(`Een ${label.toLowerCase()} van de tegenstander${red.length ? ` (${z.san} ${zin(red)})` : ""}.`);
        if (beste) r.regels.push(`Beter voor de tegenstander was ${r.besteSan}.`);
        if (volgende && !bord.isGameOver()) {
          const san = new Chess(bord.fen()).move(zetVan(volgende.pv[0])).san;
          r.regels.push(`Jouw kans: ${san}. Een mogelijk vervolg: ${lijnSan(bord.fen(), volgende.pv.slice(0, 5))}.`);
        }
      }
      if (!bord.isCheckmate()) r.regels.push(`Daarna: ${standTekst(standen[i + 1].cp * (kleur === "w" ? 1 : -1))}.`);
    }
    res.push(r);
  }
  const mijn = res.filter((r) => r.kleur === kleur);
  const telling = {};
  for (const r of mijn) telling[r.label] = (telling[r.label] || 0) + 1;
  const nauwk = mijn.length ? mijn.reduce((t, r) => t + nauwkeurigheid(r.verlies), 0) / mijn.length : 0;
  return { versie: 2, zetten: res, standen: standen.map((s) => s.cp), nauwkeurigheid: Math.round(nauwk), telling };
}

// ---------- tijd ----------
export function tijdVerslag(a, kleur, denktijd) {
  const uit = { regels: [], haastig: [], lang: [] };
  if (!denktijd) return uit;
  const mijn = [];
  for (const r of a.zetten) {
    r.denktijd = denktijd[r.ply] ?? null;
    if (r.kleur === kleur && r.denktijd != null) mijn.push(r);
  }
  if (mijn.length < 5) return uit;
  const tijden = mijn.map((r) => r.denktijd).sort((x, y) => x - y);
  const mediaan = tijden.length % 2 ? tijden[(tijden.length - 1) / 2] : (tijden[tijden.length / 2 - 1] + tijden[tijden.length / 2]) / 2;
  const totaal = tijden.reduce((x, y) => x + y, 0);
  uit.regels.push(`Je dacht gemiddeld ${Math.round(totaal / mijn.length)} seconden per zet na (meestal rond de ${Math.round(mediaan)} s).`);
  for (const r of mijn) {
    const moeilijk = r.alternatieven?.length >= 2 && r.alternatieven[1][1] < 75;
    if (GROOT.includes(r.label) && r.denktijd <= Math.max(4, 0.5 * mediaan)) uit.haastig.push(r.ply);
    else if (r.denktijd >= Math.max(30, 3 * mediaan) && !moeilijk && GOED.includes(r.label)) uit.lang.push(r.ply);
  }
  if (uit.haastig.length) {
    const r = a.zetten[uit.haastig[0]];
    uit.regels.push(`Te snel: ${zetNummer(r)} ${r.san} speelde je in ${Math.round(r.denktijd)} s, en dat werd een ${r.label.toLowerCase()}. Neem bij lastige stellingen even de tijd.`);
  }
  if (uit.lang.length) {
    const r = a.zetten[uit.lang[0]];
    uit.regels.push(`Lang nagedacht: ${zetNummer(r)} ${r.san} kostte ${Math.round(r.denktijd)} s, terwijl er meerdere goede zetten waren.`);
  }
  if (!uit.haastig.length && !uit.lang.length) uit.regels.push("Je tijd verdeelde je goed: geen fouten door haast.");
  return uit;
}

// ---------- opening ----------
export async function openingsVerslag(zetten, kleur, profiel, a = null, bewerk = true) {
  const uit = { regels: [], herhaal: null, leer: null, ply: null };
  const { cursussen } = await gegevens("cursus");
  const kaart = {};
  for (const c of cursussen) {
    if ((c.kleur === "wit") !== (kleur === "w")) continue;
    c.lijnen.forEach((lijn, i) => {
      const b = new Chess();
      for (const [san, , uitleg] of lijn.zetten) {
        const sleutel = b.fen().split(" ").slice(0, 4).join(" ");
        let m;
        try { m = b.move(san); } catch { break; }
        if (m.color === kleur) (kaart[sleutel] ||= []).push([c, i, m.san, uitleg]);
      }
    });
  }
  const b = new Chess();
  let inCursus = false;
  for (let ply = 0; ply < Math.min(30, zetten.length); ply++) {
    const sleutel = b.fen().split(" ").slice(0, 4).join(" ");
    if (b.turn() === kleur && kaart[sleutel]) {
      inCursus = true;
      const san = new Chess(b.fen()).move(zetVan(zetten[ply])).san;
      if (!kaart[sleutel].some((o) => o[2] === san)) {
        const [c, i, goed, uitleg] = kaart[sleutel][0];
        uit.ply = ply;
        uit.regels.push(`Bij ${Math.floor(ply / 2) + 1}.${kleur === "w" ? "" : ".."} ${san} ging je uit je cursus. In '${c.titel}' staat ${goed}: ${uitleg}`);
        const info = profiel.cursus?.[c.id]?.[i];
        if (info && (info.goed_op_rij || 0) >= 2) {
          uit.herhaal = [c.id, i];
          if (bewerk) info.volgende = Math.min(info.volgende || 0, Date.now());
          uit.regels.push("Deze lijn had je al geleerd; hij staat vandaag weer klaar om te herhalen.");
        } else {
          uit.leer = c.id;
          uit.regels.push(`Leer deze lijn in de cursus '${c.titel}'.`);
        }
        break;
      }
    } else if (b.turn() === kleur && inCursus && !kaart[sleutel]) {
      const h = b.history();
      uit.regels.push(`De tegenstander speelde ${h[h.length - 1]}: dat staat niet in je cursus. Vanaf hier moest je zelf denken.`);
      uit.ply = ply;
      break;
    }
    b.move(zetVan(zetten[ply]));
  }
  if (a) {
    const r = a.zetten.slice(0, 24).find((x) => x.kleur === kleur && GROOT.includes(x.label));
    if (r) uit.regels.push(`Je eerste fout in de opening: ${zetNummer(r)} ${r.san} (beter was ${r.besteSan}).`);
  }
  return uit;
}

// ---------- fouten bewaren en patronen ----------
export function foutenInfo(a, kleur) {
  return a.zetten.filter((r) => r.kleur === kleur && FOUTEN.includes(r.label)).map((r) => {
    const vorige = a.zetten[r.ply - 1];
    return { ply: r.ply, zet: Math.floor(r.ply / 2) + 1, fase: r.fase, label: r.label, tactiek: r.tactiek,
      denktijd: r.denktijd ?? null, na_slag: !!(vorige && vorige.san.includes("x")), na_schaak: !!(vorige && vorige.san.includes("+")),
      stand_voor: (r.cpVoor || 0) * (kleur === "w" ? 1 : -1) };
  });
}

export function patronen(profiel, n = 20) {
  const partijen = profiel.partijen.filter((p) => p.fouten_info).slice(-n);
  if (partijen.length < 3) return [];
  const fouten = partijen.flatMap((p) => p.fouten_info).filter((f) => GROOT.includes(f.label));
  if (fouten.length < 3) return [["In je laatste partijen maak je weinig grote fouten. Goed bezig!", null]];
  const uit = [], aantal = fouten.length;
  const tel = {};
  for (const f of fouten) if (f.tactiek) { const k = f.tactiek + "|" + (f.label === "Gemiste kans"); tel[k] = (tel[k] || 0) + 1; }
  for (const [k, x] of Object.entries(tel).sort((p, q) => q[1] - p[1]).slice(0, 2)) {
    if (x < 2) continue;
    const [naam, gemist] = k.split("|");
    if (gemist === "true") uit.push([`Je miste ${x}x een ${naam.toLowerCase()} van jezelf. Kijk na elke zet van de tegenstander of er iets te halen valt.`, TACTIEK_THEMA[naam]]);
    else if (naam === "Onbeschermd stuk") uit.push([`Je liet ${x}x een stuk onbeschermd staan. Check vóór elke zet: wat staat er ongedekt?`, TACTIEK_THEMA[naam]]);
    else uit.push([`Je liet ${x}x een ${naam.toLowerCase()} toe.`, TACTIEK_THEMA[naam]]);
  }
  const naSlag = fouten.filter((f) => f.na_slag).length;
  if (naSlag >= 3 && naSlag / aantal >= 0.4) uit.push([`${naSlag} van je ${aantal} grote fouten kwamen direct na een slag van de tegenstander. Kijk dan eerst: moet ik terugnemen, of is er iets beters?`, null]);
  const naSchaak = fouten.filter((f) => f.na_schaak).length;
  if (naSchaak >= 2 && naSchaak / aantal >= 0.25) uit.push([`${naSchaak}x ging het mis direct na een schaak. Bekijk bij schaak alle drie de mogelijkheden: wegzetten, ertussen of slaan.`, null]);
  const fasen = {};
  for (const f of fouten) fasen[f.fase] = (fasen[f.fase] || 0) + 1;
  const [fs, fx] = Object.entries(fasen).sort((p, q) => q[1] - p[1])[0];
  if (fx / aantal >= 0.5) {
    const z = fouten.filter((f) => f.fase === fs).map((f) => f.zet).sort((p, q) => p - q);
    const [z1, z2] = [z[Math.floor(z.length / 4)], z[Math.floor((3 * z.length) / 4)]];
    uit.push([`De meeste fouten (${fx} van ${aantal}) maak je in ${fs === "opening" ? "de" : "het"} ${fs}, vooral rond zet ${z1 === z2 ? z1 : `${z1}-${z2}`}.`, fs === "eindspel" ? "endgame" : null]);
  }
  const metTijd = fouten.filter((f) => f.denktijd != null), snel = metTijd.filter((f) => f.denktijd <= 5);
  if (snel.length >= 2 && snel.length / Math.max(1, metTijd.length) >= 0.4) uit.push([`${snel.length} grote fouten speelde je binnen 5 seconden. Even rustig kijken scheelt veel.`, null]);
  // wat je zelf zei bij "Wat dacht je?"
  const telDenk = {};
  for (const p of partijen) if (DENKFOUTEN[p.denkfout]) telDenk[p.denkfout] = (telDenk[p.denkfout] || 0) + 1;
  const [denk, nDenk] = Object.entries(telDenk).sort((x, y) => y[1] - x[1])[0] || [];
  if (nDenk >= 2) uit.unshift([DENKFOUTEN[denk][1].replace("{n}", nDenk), null]);
  const gewonnen = fouten.filter((f) => (f.stand_voor || 0) >= 200).length;
  if (gewonnen >= 2) uit.push([`${gewonnen}x maakte je een grote fout terwijl je al gewonnen stond. Als je voor staat: eerst veilig, dan pas aanvallen.`, null]);
  return uit.slice(0, 4);
}

// ---------- kantelpunten, geschatte rating, maandvergelijking, wat dacht je? (zoals partijverslag.py) ----------
const getal = (p) => (Math.abs(p) >= 50 ? (p > 0 ? "mat" : "mat tegen") : (p >= 0 ? "+" : "") + p.toFixed(1));

/** De zetten waarop de partij het meest omsloeg: [[ply, tekst, goedVoorJou]]. */
export function kantelpunten(analyse, kleur, n = 3) {
  const t = kleur === "w" ? 1 : -1;
  return analyse.zetten.filter((r) => r.verlies >= 12)
    .sort((a, b) => b.verlies - a.verlies).slice(0, n).sort((a, b) => a.ply - b.ply)
    .map((r) => {
      const mijn = r.kleur === kleur;
      return [r.ply, `${zetNummer(r)} ${r.san}: ${mijn ? "Jij gaf hier veel weg" : "De tegenstander gaf hier veel weg"} `
        + `(stand ${getal((r.cpVoor * t) / 100)} → ${getal((r.cpNa * t) / 100)}${r.besteSan ? `, beter was ${r.besteSan}` : ""}).`, !mijn];
    });
}

export function gemiddeldVerlies(analyse, kleur) {
  const t = kleur === "w" ? 1 : -1, klem = (x) => Math.max(-1000, Math.min(1000, x));
  const v = analyse.zetten.filter((r) => r.kleur === kleur).map((r) => Math.max(0, klem(r.cpVoor * t) - klem(r.cpNa * t)));
  return v.length >= 8 ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Ruwe schatting van je speelsterkte in deze partij (afgerond op 25), of null bij een korte partij. */
export function geschatteRating(analyse, kleur) {
  const acpl = gemiddeldVerlies(analyse, kleur);
  if (acpl === null) return null;
  return Math.round(Math.max(400, Math.min(2600, 3000 * Math.exp(-0.0125 * acpl))) / 25) * 25;
}

/** Je grootste eigen fout in een stelling die nog niet verloren was (om opnieuw te spelen). */
export function grootsteFout(analyse, kleur) {
  const t = kleur === "w" ? 1 : -1;
  const k = analyse.zetten.filter((r) => r.kleur === kleur && GROOT.includes(r.label) && r.cpVoor * t >= -150 && r.besteSan);
  return k.length ? k.reduce((a, b) => (b.verlies > a.verlies ? b : a)) : null;
}

export const DENKFOUTEN = {
  niet_gezien: ["Ik zag de dreiging niet", "Je zei {n}x dat je de dreiging niet zag. Doe vaker 'Dreigingen zien' en kijk vóór elke zet: wat wil de tegenstander?"],
  verkeerd_gerekend: ["Ik dacht dat het kon", "{n}x dacht je dat een zet kon, maar je rekende verkeerd. De rekentraining helpt: speel de lijn eerst in je hoofd helemaal uit."],
  haast: ["Ik had haast", "{n}x speelde je te snel. Neem bij elke slag of schaak even 10 tellen."],
  geen_plan: ["Ik wist niet wat ik moest doen", "{n}x wist je niet wat je moest doen. De strategielessen geven je vaste plannetjes voor zulke stellingen."],
};

const maandVan = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const gem = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

export function maandCijfers(profiel, maand) {
  const g = (profiel.geschiedenis || []).filter((x) => maandVan(x.tijd) === maand);
  const ps = (profiel.partijen || []).filter((x) => maandVan(x.datum) === maand);
  const nk = ps.map((x) => x.nauwkeurigheid).filter((x) => x != null), gs = ps.map((x) => x.geschat).filter(Boolean);
  const mf = ps.filter((x) => x.fouten_info);
  const grote = mf.flatMap((x) => x.fouten_info).filter((f) => GROOT.includes(f.label));
  return { maand, puzzels: g.length, goed: g.length ? Math.round((100 * g.filter((x) => x.score === 1).length) / g.length) : null,
    partijen: ps.length, nauwkeurigheid: nk.length ? Math.round(gem(nk)) : null,
    fouten_per_partij: mf.length ? Math.round((10 * grote.length) / mf.length) / 10 : null,
    geschat: gs.length ? Math.round(gem(gs) / 25) * 25 : null,
    haast: grote.filter((f) => f.denktijd != null && f.denktijd <= 5).length };
}

/** [deze maand, vorige maand, [[tekst, beter]]] */
export function maandVergelijking(profiel, d = new Date()) {
  const nu = maandVan(d.getTime()), v = new Date(d.getFullYear(), d.getMonth() - 1, 15);
  const a = maandCijfers(profiel, nu), b = maandCijfers(profiel, maandVan(v.getTime()));
  const regels = [];
  const vgl = (k, tekst, hoger = true, e = "") => {
    const x = a[k], y = b[k];
    if (x == null || y == null) return;
    if (x === y) regels.push([`${tekst}: gelijk gebleven (${x}${e}).`, null]);
    else regels.push([`${tekst}: ${y.toFixed ? (Number.isInteger(y) ? y : y.toFixed(1)) : y}${e} → ${Number.isInteger(x) ? x : x.toFixed(1)}${e}.`, (x > y) === hoger]);
  };
  vgl("geschat", "Geschat speelniveau in je partijen");
  vgl("nauwkeurigheid", "Nauwkeurigheid", true, "%");
  vgl("fouten_per_partij", "Grote fouten per partij", false);
  vgl("goed", "Puzzels in één keer goed", true, "%");
  vgl("puzzels", "Aantal puzzels");
  vgl("partijen", "Aantal partijen");
  vgl("haast", "Grote fouten binnen 5 seconden", false);
  return [a, b, regels];
}

// ---------- de coach: 3 punten ----------
export function coachSamenvatting(a, kleur, opening = null, tijd = null) {
  const mijn = a.zetten.filter((r) => r.kleur === kleur);
  if (!mijn.length) return [];
  const punten = [];
  const top = mijn.find((r) => r.label === "Briljant" || r.label === "Sterk");
  if (top) punten.push(["goed", `${zetNummer(top)} ${top.san} ${top.label === "Briljant" ? "was briljant: een offer dat de stelling beter maakt." : "was sterk gevonden: de enige goede zet."}`, { ply: top.ply }]);
  else {
    const spannend = mijn.filter((r) => { const w = winkans(r.cpVoor * (kleur === "w" ? 1 : -1)); return w >= 8 && w <= 92; });
    const lijst = spannend.length ? spannend : mijn;
    const n = lijst.filter((r) => GOED.includes(r.label)).length;
    punten.push(["goed", `${n} van je ${lijst.length} zetten${spannend.length < mijn.length ? " (zolang het spannend was)" : ""} waren goed of de beste zet.`, null]);
  }
  const fouten = mijn.filter((r) => GROOT.includes(r.label)).sort((x, y) => y.verlies - x.verlies);
  if (fouten.length) {
    const r = fouten[0];
    let t = r.label === "Gemiste kans" ? `${zetNummer(r)} ${r.san}: je miste ${r.besteSan}${r.tactiek ? ` (${r.tactiek.toLowerCase()})` : ""}.`
      : `${zetNummer(r)} ${r.san} kostte het meest (cijfer ${r.cijfer}). Beter was ${r.besteSan}.`;
    if (tijd?.haastig.includes(r.ply)) t += ` Je speelde hem in ${Math.round(r.denktijd)} s: neem daar meer tijd voor.`;
    punten.push(["werk", t, { ply: r.ply }]);
  } else if (mijn.some((r) => r.label === "Onnauwkeurig")) {
    punten.push(["werk", "Geen grote fouten, alleen wat onnauwkeurigheden. Zoek in rustige stellingen naar de actiefste zet.", null]);
  }
  const tactiek = fouten.find((r) => r.tactiek && TACTIEK_THEMA[r.tactiek]);
  if (tactiek) punten.push(["oefen", `Oefening: puzzels over '${tactiek.tactiek.toLowerCase()}'.`, { thema: TACTIEK_THEMA[tactiek.tactiek] }]);
  else if (opening?.herhaal) punten.push(["oefen", "Oefening: herhaal de openingslijn waar je uit ging.", { route: "openingen/herhalen" }]);
  else if (opening?.leer) punten.push(["oefen", "Oefening: leer de openingslijn uit je cursus.", { route: `openingen/${opening.leer}` }]);
  else if (fouten.length) punten.push(["oefen", "Oefening: speel je grootste fout na als puzzel (Probeer zelf).", { ply: fouten[0].ply, probeer: true }]);
  else punten.push(["oefen", "Oefening: probeer een hoger niveau, je speelde sterk.", null]);
  return punten.slice(0, 3);
}
