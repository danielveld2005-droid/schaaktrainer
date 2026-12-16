// Spelen tegen de computer, met of zonder coach. Een lopende partij wordt bewaard (ook als je de app sluit).
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { cp, engine, winkans } from "./engine.js";
import { speel, speelZet } from "./geluid.js";
import { bewaar, confetti, el, esc, profiel, telDag, telWeek, wacht } from "./opslag.js";
import { forcerendeZetten, herkenTactiek, hetStuk, inGevaar, legGevolgUit } from "./uitleg.js";
import { waaromBeste, waaromGespeeld } from "./waarom.js";
import { herspeelSpel, herspeelUitslag, herspelenKlaar } from "./opdracht.js";

const DIEPTE = 12;         // hoe diep de coach rekent
const STRENGHEID = {
  rustig: { stop: ["Blunder"], dreiging: 25 },
  normaal: { stop: ["Blunder", "Fout"], dreiging: 15 },
  streng: { stop: ["Blunder", "Fout", "Onnauwkeurig"], dreiging: 10 },
};
export const NIVEAUS = [
  { naam: "Automatisch", rating: null }, { naam: "Beginner", rating: 500 }, { naam: "Makkelijk", rating: 750 },
  { naam: "Gemiddeld", rating: 1000 }, { naam: "Sterk", rating: 1300 }, { naam: "Expert", rating: 1700 },
];
const IJK = [[400, 380, 0.15], [500, 320, 0.12], [750, 190, 0.05], [1000, 110, 0.02], [1300, 50, 0], [1600, 20, 0], [2000, 5, 0]];

function niveauVoor(rating) {
  rating = Math.max(400, Math.min(2000, rating));
  for (let i = 0; i < IJK.length - 1; i++) {
    const [r1, t1, w1] = IJK[i], [r2, t2, w2] = IJK[i + 1];
    if (rating >= r1 && rating <= r2) {
      const f = (rating - r1) / (r2 - r1);
      return { rating, temp: t1 + f * (t2 - t1), willekeurig: w1 + f * (w2 - w1) };
    }
  }
}

function label(verlies, matToegelaten) {
  if (matToegelaten || verlies >= 30) return "Blunder";
  if (verlies >= 18) return "Fout";
  if (verlies >= 9) return "Onnauwkeurig";
  return null;
}

// FEN waarin de andere kleur aan zet is ("nulzet"): wat zou de tegenstander doen als jij niets deed?
function nulzetFen(fen) {
  const d = fen.split(" ");
  d[1] = d[1] === "w" ? "b" : "w";
  d[3] = "-";
  return d.join(" ");
}

const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

// ---------- speelstijl en voorgift (zoals schaakbrein.stijl_bonus en partij.voorgift_fen op de pc) ----------
export const STIJLEN = [["normaal", "Normaal"], ["aanvaller", "Aanvaller"], ["verdediger", "Verdediger"], ["ruiler", "Ruiler"]];
export const VOORGIFT = [["geen", "Geen"], ["paard", "Paard"], ["toren", "Toren"], ["dame", "Dame"]];
const WAARDE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const afstand = (a, b) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(+a[1] - +b[1]));

export function stijlBonus(ch, m, stijl) {
  if (!stijl || stijl === "normaal") return 0;
  const vijand = ch.board().flat().find((v) => v && v.type === "k" && v.color !== m.color)?.square;
  if (stijl === "aanvaller") {
    let b = 0;
    if (m.san.includes("+") || m.san.includes("#")) b += 25;
    if (m.captured) b += 10;
    if (vijand && m.piece !== "k") b += 6 * (afstand(m.from, vijand) - afstand(m.to, vijand));
    if (m.piece === "p" && vijand && Math.abs(m.to.charCodeAt(0) - vijand.charCodeAt(0)) <= 1) b += 10;
    return b;
  }
  if (stijl === "verdediger") {
    let b = 0;
    if (m.flags.includes("k") || m.flags.includes("q")) b += 30;
    const eigenHelft = m.color === "w" ? +m.to[1] <= 4 : +m.to[1] >= 5;
    if (eigenHelft && m.piece !== "k") b += 8;
    const koning = ch.board().flat().find((v) => v && v.type === "k" && v.color === m.color)?.square;
    if (koning && m.piece !== "k" && afstand(m.to, koning) <= 2) b += 8;
    if (m.san.includes("+")) b -= 5;
    return b;
  }
  if (stijl === "ruiler") {
    if (m.captured && !m.flags.includes("e")) return WAARDE[m.captured] === WAARDE[m.piece] && m.piece !== "p" ? 35 : 10;
    if (m.piece === "p") return 0;
    const na = new Chess(ch.fen());
    na.move(m);
    // een ruil aanbieden: vanaf het nieuwe veld een gelijkwaardig stuk aanvallen
    const d = na.fen().split(" "); d[1] = m.color; d[3] = "-";
    let probe;
    try { probe = new Chess(d.join(" ")); } catch { return 0; }
    return probe.moves({ square: m.to, verbose: true }).some((x) => x.captured && WAARDE[x.captured] === WAARDE[m.piece]) ? 15 : 0;
  }
  return 0;
}

export function voorgiftFen(soort, computer) {
  const ch = new Chess();
  if (!["paard", "toren", "dame"].includes(soort)) return ch.fen();
  const rij = computer === "w" ? "1" : "8";
  ch.remove({ paard: "b", toren: "a", dame: "d" }[soort] + rij);
  const d = ch.fen().split(" ");
  if (soort === "toren") d[2] = d[2].replace(computer === "w" ? "Q" : "q", "") || "-";
  return new Chess(d.join(" ")).fen();
}


// ---------- instellingen-scherm ----------
/** Een opdracht (kritieke stelling, uitdaging): klaargezet in profiel.opdracht_nu. */
export function opdrachtScherm(main, ctx, soort = "opdracht") {
  if (soort === "herspeel" && herspelenKlaar().length) profiel.opdracht_nu = herspeelSpel(herspelenKlaar()[0]);
  const spel = profiel.opdracht_nu;
  if (!spel) return spelenScherm(main, ctx, true);
  return partijScherm(main, ctx, JSON.parse(JSON.stringify(spel)));
}

export function spelenScherm(main, ctx, opnieuw) {
  if (profiel.lopend && !opnieuw) return partijScherm(main, ctx, profiel.lopend);
  ctx.titel("Spelen");
  const keuze = { stijl: "normaal", voorgift: "geen", ...(profiel.laatsteKeuze || { kleur: "wit", niveau: 0, coach: true }) };
  keuze.denkcheck = profiel.denkcheck_aan !== false;
  const s = el(`<div>
    <div class="kaart"><h2>Tegen de computer</h2>
      <p>Met de coach: hij waarschuwt bij fouten en dreigingen, en je mag terugnemen. Zonder coach speel je op eigen kracht.</p></div>
    <h3>Jouw kleur</h3><div class="keuzes" data-g="kleur"></div>
    <h3>Tegenstander</h3><div class="keuzes" data-g="niveau"></div>
    <p class="klein auto"></p>
    <h3>Speelstijl</h3><div class="keuzes" data-g="stijl"></div>
    <p class="klein stijl-uitleg"></p>
    <h3>Voorgift: computer speelt zonder</h3><div class="keuzes" data-g="voorgift"></div>
    <h3>Coach</h3><div class="keuzes" data-g="coach"></div>
    <div class="denk"><h3>Denkcheck</h3><div class="keuzes" data-g="denkcheck"></div>
      <p class="klein">De coach vraagt soms vóór je zet welke stukken van jou weg kunnen. Zo leer je eerst kijken.</p></div>
    <button class="knop groen" data-k="start">Start partij</button></div>`);
  main.append(s);
  const groepen = {
    kleur: [["wit", "Wit"], ["zwart", "Zwart"], ["willekeurig", "Willekeurig"]],
    niveau: NIVEAUS.map((n, i) => [i, n.rating ? `${n.naam} (±${n.rating})` : n.naam]),
    stijl: STIJLEN,
    voorgift: VOORGIFT,
    coach: [[true, "Met coach"], [false, "Zonder coach"]],
    denkcheck: [[true, "Aan"], [false, "Uit"]],
  };
  const teken = () => {
    for (const [g, opties] of Object.entries(groepen)) {
      const h = s.querySelector(`[data-g="${g}"]`);
      h.innerHTML = "";
      for (const [w, t] of opties) {
        const b = el(`<button class="${keuze[g] === w ? "aan" : ""}">${esc(t)}</button>`);
        b.onclick = () => { keuze[g] = w; teken(); };
        h.append(b);
      }
    }
    s.querySelector(".denk").style.display = keuze.coach ? "" : "none";
    s.querySelector(".auto").textContent = keuze.niveau === 0
      ? `Automatisch past zich aan: nu ±${profiel.computer_rating}. Win je, dan wordt hij sterker.` : "";
    s.querySelector(".stijl-uitleg").textContent = {
      normaal: "", aanvaller: "Speelt graag schaakjes, slagen en zetten richting je koning.",
      verdediger: "Rokeert vroeg en houdt zijn stukken dicht bij huis.",
      ruiler: "Ruilt graag stukken. Goed om eindspellen te oefenen." }[keuze.stijl]
      + (keuze.voorgift !== "geen" ? ` Voorgift: de computer begint zonder ${keuze.voorgift}; telt niet mee voor Automatisch.` : "");
  };
  teken();
  s.querySelector('[data-k="start"]').onclick = () => {
    profiel.laatsteKeuze = keuze;
    profiel.denkcheck_aan = keuze.denkcheck;
    const kleur = keuze.kleur === "willekeurig" ? (Math.random() < 0.5 ? "w" : "b") : keuze.kleur === "wit" ? "w" : "b";
    const rating = NIVEAUS[keuze.niveau].rating || profiel.computer_rating;
    const start = voorgiftFen(keuze.voorgift, kleur === "w" ? "b" : "w");
    profiel.lopend = { fen: start, zetten: [], kleur, rating, auto: keuze.niveau === 0 && keuze.voorgift === "geen",
      naam: NIVEAUS[keuze.niveau].naam, coach: keuze.coach, terugnames: 0,
      ...(keuze.stijl !== "normaal" ? { stijl: keuze.stijl } : {}),
      ...(keuze.voorgift !== "geen" ? { start_fen: start, voorgift: keuze.voorgift } : {}) };
    bewaar();
    main.innerHTML = "";
    partijScherm(main, ctx, profiel.lopend);
  };
}

// ---------- de partij ----------
function partijScherm(main, ctx, spel) {
  const ch = new Chess(spel.start_fen || undefined);
  let eigenZetten = 0;
  for (const u of spel.zetten) ch.move(zetVan(u));
  const streng = STRENGHEID[profiel.instellingen.strengheid] || STRENGHEID.normaal;
  const niveau = niveauVoor(spel.rating);
  let status = "start", voor = null, tipNiveau = 0, generatie = 0, waarschuwing = null;
  let laatsteEigen = null, waaromGevraagd = null;   // voor de knop "Waarom?"
  ctx.titel(spel.coach ? "Spelen met coach" : "Partij");
  ctx.extra(`${spel.naam} ±${spel.rating}`);

  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let check = null, sindsCheck = 0;   // denkcheck: eerst kijken, dan zetten
  const bord = new Bord(scherm, {
    magZetten: () => (status === "speler" ? spel.kleur : null),
    opZet: (van, naar, promo, anim) => spelerZet(van + naar + (promo || ""), anim),
    opTik: (veld) => {
      if (status !== "denkcheck") return false;
      if (bord.markeringen.has(veld)) bord.markeringen.delete(veld); else bord.markeringen.add(veld);
      bord.teken();
      return true;
    },
  });
  bord.orientatie = spel.kleur;
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein">Jij speelt ${spel.kleur === "w" ? "wit" : "zwart"}</span></div>
    <div class="berichten"></div>
    <div class="knoppen"></div>
    <p class="zetten"></p></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);

  function bericht(tekst, klasse = "") {
    const b = $(".berichten");
    b.append(el(`<p class="${klasse}">${esc(tekst)}</p>`));
    while (b.children.length > 4) b.firstElementChild.remove();
  }

  function knoppen() {
    const k = $(".knoppen");
    k.innerHTML = "";
    const voeg = (tekst, fn, klasse = "", aan = true) => {
      const b = el(`<button class="knop ${klasse}">${esc(tekst)}</button>`);
      b.onclick = fn;
      b.disabled = !aan;
      k.append(b);
    };
    if (status === "denkcheck") {
      voeg("Klaar ✓", () => checkKlaar(), "groen");
      voeg("Overslaan", () => checkKlaar(true));
    } else if (status === "waarschuwing") {
      voeg("↶ Terugnemen", terugnemen, "groen");
      voeg("Toch spelen", doorspelen);
      voeg("Waarom?", waarom, "breed");
    } else if (status === "einde") {
      if (spel.nr !== undefined && ch.history().length >= 4) voeg("Bekijk analyse", () => { location.hash = `analyse/${spel.nr}`; }, "groen");
      if (spel.opdracht) voeg("Nog een keer", () => { main.innerHTML = ""; opdrachtScherm(main, ctx); }, "groen breed");
      else voeg("Nieuwe partij", () => { main.innerHTML = ""; spelenScherm(main, ctx, true); }, spel.nr !== undefined && ch.history().length >= 4 ? "" : "groen breed");
    } else {
      if (spel.coach) {
        voeg("Tip", tip, "", status === "speler");
        voeg("Waarom?", waarom, "", status === "speler" && (tipNiveau > 0 || !!laatsteEigen));
        voeg("Wat dreigt er?", dreiging, "", status === "speler");
      }
      if (!spel.opdracht) voeg("↶ Terugnemen", terugnemen, "", status === "speler" && ch.history().length >= 2);
      voeg("Opgeven", opgeven, "", status !== "einde");
    }
  }

  function bijwerken() {
    const st = $(".status");
    if (status === "einde") { st.textContent = spel.uitslagTekst || "Afgelopen"; st.className = "status"; }
    else if (status === "speler" || status === "waarschuwing") { st.textContent = "Jij bent aan zet"; st.className = "status goed"; }
    else if (status === "denkcheck") { st.textContent = "Denkcheck: wat kan er weg?"; st.className = "status info"; }
    else if (status === "controle") { st.textContent = "Even kijken hoe je staat…"; st.className = "status info"; }
    else { st.textContent = "De computer denkt na…"; st.className = "status klein"; }
    const h = ch.history();
    let z = spel.opdracht && status !== "einde" ? `Zet ${Math.min(eigenZetten, spel.opdracht.zetten || 8)} van ${spel.opdracht.zetten || 8} · ` : "";
    for (let i = 0; i < h.length; i++) z += (i % 2 === 0 ? `${i / 2 + 1}. ` : "") + h[i] + " ";
    $(".zetten").textContent = z;
    knoppen();
  }

  function bewaarStand() {
    spel.zetten = ch.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ""));
    if (spel.opdracht) return;   // een opdracht wordt niet als lopende partij bewaard
    profiel.lopend = spel;
    bewaar();
  }

  function doe(uci, anim = true) {
    const z = ch.move(zetVan(uci));
    bord.laatste = z;
    speelZet(z, ch.inCheck());
    bord.teken(ch, anim ? z : null);
    return z;
  }

  // ---------- beurt van de speler ----------
  let beurtStart = 0;
  async function beurtSpeler() {
    if (einde()) return;
    if (spel.opdracht && await opdrachtCheck()) return;
    status = "speler";
    beurtStart = Date.now();
    tipNiveau = 0;
    voor = null;
    sindsCheck++;
    if (spel.coach && moetDenkcheck()) startDenkcheck();
    bijwerken();
    if (!spel.coach) return;
    const gen = generatie, fen = ch.fen();
    voor = engine.analyse(fen, { diepte: DIEPTE }).then((r) => r[0]);
    const info = await voor;
    if (gen !== generatie) return;
    if (status === "denkcheck") { check.daarna = () => dreigingKijken(gen, fen, info); return; }
    if (status !== "speler") return;
    await dreigingKijken(gen, fen, info);
  }

  // ---------- denkcheck ----------
  function moetDenkcheck() {
    if (profiel.denkcheck_aan === false || ch.history().length < 6 || sindsCheck < 3 || ch.inCheck()) return false;
    const echt = Object.keys(inGevaar(ch.fen(), spel.kleur)).length > 0;
    return Math.random() < (echt ? 0.7 : 0.2);
  }
  function startDenkcheck() {
    sindsCheck = 0;
    status = "denkcheck";
    check = { gevaar: inGevaar(ch.fen(), spel.kleur), daarna: null };
    bord.markeringen.clear();
    bericht("Denkcheck! Kijk eerst, zet dan. Welke van jouw stukken kunnen nu weg? Tik ze aan op het bord en druk op Klaar. Staat niets in gevaar? Druk dan meteen op Klaar.", "info");
    speel("schaak");
  }
  function checkKlaar(overslaan = false) {
    if (status !== "denkcheck") return;
    const gevaar = check.gevaar, velden = Object.keys(gevaar);
    const gekozen = [...bord.markeringen].filter((v) => ch.get(v)?.color === spel.kleur);
    bord.markeringen.clear();
    if (!overslaan) {
      const goed = gekozen.filter((v) => gevaar[v]), gemist = velden.filter((v) => !gekozen.includes(v));
      const onterecht = gekozen.filter((v) => !gevaar[v]);
      const delen = [];
      if (!velden.length) delen.push(gekozen.length ? "Er stond niets van jou in gevaar." : "✔ Klopt: er staat niets van jou in gevaar.");
      for (const v of goed) { delen.push(`✔ Goed gezien: ${gevaar[v]}.`); bord.flits(v, true); }
      for (const v of gemist) { delen.push(`✘ Gemist: ${gevaar[v]}.`); bord.flits(v, false); }
      for (const v of onterecht) {
        const reden = ch.attackers(v, spel.kleur === "w" ? "b" : "w").length ? "hij is goed gedekt" : "niemand valt hem aan";
        const naam = hetStuk(ch.get(v).type);
        delen.push(`~ ${naam[0].toUpperCase() + naam.slice(1)} op ${v} staat veilig: ${reden}.`);
      }
      const helemaal = gemist.length === 0 && onterecht.length === 0;
      bericht(delen.join(" "), helemaal ? "goed" : gemist.length ? "fout" : "let-op");
      const [schaak, slag] = forcerendeZetten(ch.fen());
      const kansen = [];
      if (schaak.length) kansen.push("schaak geven kan met " + schaak.slice(0, 4).join(", "));
      if (slag.length) kansen.push("slaan kan met " + slag.slice(0, 4).join(", "));
      if (kansen.length) bericht(`En jouw kansen: ${kansen.join("; ")}. Is er één goed?`, "klein");
      const st = (profiel.denkcheck ||= { gedaan: 0, goed: 0 });
      st.gedaan++;
      if (helemaal) st.goed++;
      bewaar();
      speel(helemaal ? "goed" : "fout");
    }
    status = "speler";
    bord.teken();
    bijwerken();
    const daarna = check.daarna;
    check = null;
    if (daarna) daarna();
  }

  async function dreigingKijken(gen, fen, info) {
    if (gen !== generatie || status !== "speler") return;
    // dreigt er iets? (nulzet)
    if (ch.inCheck()) return;
    const n = (await engine.analyse(nulzetFen(fen), { diepte: DIEPTE - 2 }))[0];
    if (gen !== generatie || status !== "speler" || !n || !n.pv.length) return;
    const nu = cp(info.score), alsNiets = -cp(n.score);
    if (winkans(nu) - winkans(alsNiets) >= streng.dreiging) {
      const [tekst] = legGevolgUit(nulzetFen(fen), n.pv, n.score, spel.kleur);
      bord.pijlen = [{ van: n.pv[0].slice(0, 2), naar: n.pv[0].slice(2, 4), kleur: "rood" }];
      bord.teken();
      bericht(`⚠ Let op, er dreigt iets (rode pijl). ${tekst}`, "let-op");
    }
  }

  async function spelerZet(uci, anim) {
    if (status !== "speler") return;
    eigenZetten++;
    const fenVoor = ch.fen();
    bord.pijlen = []; bord.hintVeld = null;
    if (beurtStart) (spel.denktijd ||= [])[ch.history().length] = Math.round((Date.now() - beurtStart) / 100) / 10;
    beurtStart = 0;
    doe(uci, anim);
    bewaarStand();
    if (!spel.coach) return beurtComputer();
    status = "controle";
    bijwerken();
    const gen = generatie;
    const info = await voor;
    const gespeeld = (await engine.analyse(fenVoor, { diepte: DIEPTE, zetten: [uci] }))[0];
    if (gen !== generatie) return;
    if (!info || !gespeeld) return beurtComputer();
    laatsteEigen = { fen: fenVoor, uci, voor: info, na: gespeeld };
    waaromGevraagd = null;
    const best = cp(info.score), mijn = cp(gespeeld.score);
    const verlies = winkans(best) - winkans(mijn);
    const matToegelaten = gespeeld.score.mate !== undefined && gespeeld.score.mate < 0 && best > -9000;
    const l = label(verlies, matToegelaten);
    if (l && streng.stop.includes(l) && !ch.isGameOver()) {
      const fenNa = ch.fen();
      const pv = gespeeld.pv.slice(1);
      const tegenScore = gespeeld.score.mate !== undefined ? { mate: -gespeeld.score.mate } : { cp: -gespeeld.score.cp };
      const [tekst] = legGevolgUit(fenNa, pv, tegenScore, spel.kleur);
      if (pv.length) bord.pijlen = [{ van: pv[0].slice(0, 2), naar: pv[0].slice(2, 4), kleur: "rood" }];
      bord.teken();
      const woord = { Blunder: "een blunder", Fout: "een fout", Onnauwkeurig: "niet zo sterk" }[l];
      bericht(`✋ Wacht even! ${ch.history().pop()} is ${woord}. ${tekst}`, l === "Onnauwkeurig" ? "let-op" : "fout");
      speel("fout");
      waarschuwing = { uci, l };
      status = "waarschuwing";
      bijwerken();
      return;
    }
    if (info.pv[0] === uci && ch.history().length > 6) {
      const t = herkenTactiek(fenVoor, uci);
      bericht(t ? `★ Sterk! ${t[1]}` : "★ De beste zet!", "goed");
    }
    beurtComputer();
  }

  function doorspelen() {
    bord.pijlen = [];
    waarschuwing = null;
    beurtComputer();
  }

  // ---------- beurt van de computer ----------
  async function beurtComputer() {
    if (einde()) return;
    status = "computer";
    bijwerken();
    const gen = generatie, begin = Date.now();
    const moves = ch.moves({ verbose: true });
    let uci;
    if (moves.length === 1) uci = moves[0].from + moves[0].to + (moves[0].promotion || "");
    else if ((niveau.rating || 1000) < 2000) uci = await menselijkeZet(moves, niveau);
    else if (Math.random() < niveau.willekeurig) {
      const m = moves[Math.floor(Math.random() * moves.length)];
      uci = m.from + m.to + (m.promotion || "");
    } else {
      const lijnen = await engine.analyse(ch.fen(), { diepte: niveau.rating > 1500 ? 12 : 9, multipv: Math.min(8, moves.length) });
      const perUci = Object.fromEntries(moves.map((m) => [m.from + m.to + (m.promotion || ""), m]));
      const kand = lijnen.filter((l) => l.pv.length).map((l) => [l.pv[0], cp(l.score) + (perUci[l.pv[0]] ? stijlBonus(ch, perUci[l.pv[0]], spel.stijl) : 0)]);
      const beste = Math.max(...kand.map((k) => k[1]));
      const gewichten = kand.map(([, s]) => Math.exp(-(beste - s) / niveau.temp));
      let r = Math.random() * gewichten.reduce((a, b) => a + b, 0);
      uci = kand[kand.length - 1][0];
      for (let i = 0; i < kand.length; i++) { r -= gewichten[i]; if (r <= 0) { uci = kand[i][0]; break; } }
    }
    await wacht(Math.max(0, (denkTijd || 500) - (Date.now() - begin)));
    denkTijd = 0;
    if (gen !== generatie) return;
    doe(uci);
    bewaarStand();
    beurtSpeler();
  }

  // Een computer die speelt als een mens van zijn niveau (zelfde regels als de pc-versie):
  // minder diep rekenen, voorkeur voor 'natuurlijke' zetten, en kort of lang nadenken.
  let denkTijd = 0;
  const KIJK = [[600, 1], [850, 2], [1100, 3], [1350, 5], [1700, 7]];
  function natuurlijk(m, ply) {
    let bonus = 0;
    const h = ch.history({ verbose: true }), vorige = h[h.length - 1];
    const tegen = m.color === "w" ? "b" : "w";
    if (m.captured) {
      bonus += 25;
      if (vorige && vorige.to === m.to) bonus += 150;
      if (!ch.isAttacked(m.to, tegen)) bonus += 30;
    }
    if (m.san.includes("+")) bonus += 25;
    if (ch.isAttacked(m.from, tegen) && !ch.isAttacked(m.from, m.color)) bonus += 45;
    if (ply < 20) {
      const achter = m.color === "w" ? "1" : "8";
      if ("nb".includes(m.piece) && m.from[1] === achter) bonus += 25;
      if (m.piece === "p" && "de".includes(m.to[0])) bonus += 15;
      if ("qr".includes(m.piece) && !m.captured) bonus -= 20;
      if (m.flags.includes("k") || m.flags.includes("q")) bonus += 30;
    }
    if (m.piece === "k" && !m.flags.includes("k") && !m.flags.includes("q") && ply < 60) bonus -= 35;
    return bonus;
  }
  async function menselijkeZet(moves, niveau) {
    const rating = niveau.rating || 1000, ply = ch.history().length;
    const diepte = (KIJK.find(([g]) => rating < g) || [0, 10])[1];
    const lijnen = (await engine.analyse(ch.fen(), { diepte, multipv: Math.min(14, moves.length) })).filter((l) => l.pv.length);
    const perUci = Object.fromEntries(moves.map((m) => [m.from + m.to + (m.promotion || ""), m]));
    const gewichtNatuur = Math.max(0.2, Math.min(1, (1700 - rating) / 1100));
    const kand = lijnen.filter((l) => perUci[l.pv[0]]).map((l) => [l.pv[0], cp(l.score) + gewichtNatuur * natuurlijk(perUci[l.pv[0]], ply) + stijlBonus(ch, perUci[l.pv[0]], spel.stijl)]);
    let uci;
    if (!kand.length || Math.random() < niveau.willekeurig) {
      const alle = moves.map((m) => [m.from + m.to + (m.promotion || ""), natuurlijk(m, ply)]).sort((a, b) => b[1] - a[1]);
      uci = alle[Math.floor(Math.random() * Math.min(4, alle.length))][0];
    } else {
      const beste = Math.max(...kand.map((k) => k[1]));
      const temp = niveau.temp * 0.45;
      const gewichten = kand.map(([, s]) => Math.exp(-(beste - s) / temp));
      let r = Math.random() * gewichten.reduce((a, b) => a + b, 0);
      uci = kand[kand.length - 1][0];
      for (let i = 0; i < kand.length; i++) { r -= gewichten[i]; if (r <= 0) { uci = kand[i][0]; break; } }
    }
    const h = ch.history({ verbose: true }), vorige = h[h.length - 1];
    if (vorige && vorige.to === uci.slice(2, 4) && perUci[uci]?.captured) denkTijd = 400 + Math.random() * 400;
    else {
      const top = lijnen.length ? cp(lijnen[0].score) : 0;
      const dichtBij = lijnen.filter((l) => top - cp(l.score) < 40).length;
      denkTijd = Math.min(3000, 600 + Math.random() * 600 + 250 * dichtBij + (ch.inCheck() ? 500 : 0));
    }
    return uci;
  }

  // ---------- knoppen ----------
  async function tip() {
    if (status !== "speler" || !voor) return;
    const info = await voor;
    if (!info || status !== "speler") return;
    const u = info.pv[0];
    tipNiveau++;
    if (tipNiveau === 1) {
      bord.hintVeld = u.slice(0, 2);
      bericht("Tip: kijk eens naar het stuk met de gele rand.", "info");
    } else {
      bord.pijlen = [{ van: u.slice(0, 2), naar: u.slice(2, 4), kleur: "groen" }];
      bericht(`De beste zet is ${new Chess(ch.fen()).move(zetVan(u)).san}.`, "info");
    }
    bord.teken();
    bijwerken();   // knop "Waarom?" kan nu aan
  }

  // "Waarom?": na een tip waarom de beste zet goed is, anders waarom jouw (laatste) zet goed of minder goed was
  async function waarom() {
    if (status === "speler" && tipNiveau > 0) {
      const fen = ch.fen(), sleutel = "beste " + fen;
      if (waaromGevraagd === sleutel) return;
      waaromGevraagd = sleutel;
      bericht("Even rekenen…", "klein");
      const gen = generatie;
      const res = await waaromBeste(fen, spel.kleur, DIEPTE - 2);
      const b = $(".berichten");
      if (b.lastElementChild && b.lastElementChild.textContent.startsWith("Even rekenen")) b.lastElementChild.remove();
      if (gen !== generatie || status !== "speler") return;
      toonWaarom(res);
    } else if ((status === "waarschuwing" || status === "speler") && laatsteEigen) {
      const sleutel = "gespeeld " + laatsteEigen.fen + laatsteEigen.uci;
      if (waaromGevraagd === sleutel) return;
      waaromGevraagd = sleutel;
      const res = waaromGespeeld(laatsteEigen.fen, laatsteEigen.uci, laatsteEigen.voor, laatsteEigen.na, spel.kleur);
      if (status !== "waarschuwing") { res.pijlen = []; res.regels[0] = "Je vorige zet: " + res.regels[0]; }
      toonWaarom(res);
    }
  }

  function toonWaarom(res) {
    const blok = el(`<div class="waarom"><p class="info"><b>Waarom?</b> ${esc(res.regels[0])}</p>${res.regels.slice(1).map((r) => `<p>${esc(r)}</p>`).join("")}</div>`);
    const b = $(".berichten");
    b.append(blok);
    while (b.children.length > 4) b.firstElementChild.remove();
    blok.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (res.pijlen.length) { bord.pijlen = res.pijlen; bord.teken(); }
  }

  async function dreiging() {
    if (status !== "speler") return;
    if (ch.inCheck()) return bericht("Je staat schaak: dat moet je eerst oplossen!", "let-op");
    bericht("Even kijken wat de tegenstander van plan is…", "klein");
    const fen = nulzetFen(ch.fen());
    const n = (await engine.analyse(fen, { diepte: DIEPTE - 2 }))[0];
    const info = voor ? await voor : null;
    if (status !== "speler" || !n || !n.pv.length) return;
    const b = $(".berichten");
    if (b.lastElementChild && b.lastElementChild.textContent.startsWith("Even kijken")) b.lastElementChild.remove();
    bord.pijlen = [{ van: n.pv[0].slice(0, 2), naar: n.pv[0].slice(2, 4), kleur: "rood" }];
    bord.teken();
    const groot = info && winkans(cp(info.score)) - winkans(-cp(n.score)) >= 10;
    const [tekst] = legGevolgUit(fen, n.pv, n.score, spel.kleur);
    const san = new Chess(fen).move(zetVan(n.pv[0])).san;
    if (groot) bericht(`De tegenstander dreigt ${san} (rode pijl). ${tekst}`, "let-op");
    else bericht(`Geen grote dreiging. Als jij niets doet, speelt de tegenstander waarschijnlijk ${san} (rode pijl).`, "info");
  }

  function terugnemen() {
    generatie++;
    if (status === "waarschuwing") {
      ch.undo();
    } else {
      ch.undo(); ch.undo();
      laatsteEigen = null;
    }
    while (ch.turn() !== spel.kleur && ch.history().length) ch.undo();
    spel.terugnames++;
    bord.pijlen = []; bord.hintVeld = null;
    const h = ch.history({ verbose: true });
    bord.laatste = h[h.length - 1] || null;
    bord.teken(ch);
    waarschuwing = null;
    bewaarStand();
    bericht("Teruggenomen. Probeer een betere zet.", "info");
    beurtSpeler();
  }

  function opgeven() {
    if (status === "einde") return;
    generatie++;
    sluitAf("verloren", "Je hebt opgegeven.");
  }

  function einde() {
    if (!ch.isGameOver()) return false;
    if (ch.isCheckmate()) {
      const gewonnen = ch.turn() !== spel.kleur;
      sluitAf(gewonnen ? "gewonnen" : "verloren", gewonnen ? "Schaakmat! Je hebt gewonnen! 🎉" : "Schaakmat. De computer wint.");
    } else {
      const reden = ch.isStalemate() ? "pat" : ch.isThreefoldRepetition() ? "drie keer dezelfde stelling"
        : ch.isInsufficientMaterial() ? "te weinig materiaal" : "de 50-zettenregel";
      sluitAf("remise", `Remise (${reden}).`);
    }
    return true;
  }

  // ---------- opdracht ----------
  async function opdrachtCheck() {
    const o = spel.opdracht;
    if (o.doel !== "vasthouden" || eigenZetten < (o.zetten || 8)) return false;
    status = "controle";
    bijwerken();
    const gen = generatie;
    const [info] = await engine.analyse(ch.fen(), { diepte: 12 });
    if (gen !== generatie) return true;
    const stand = cp(info.score), nodig = Math.min(o.cp_voor || 0, 300) - 80;
    if (stand >= nodig) opdrachtKlaar(true, `Gelukt! Na ${eigenZetten} zetten sta je nog steeds goed (${(stand / 100).toFixed(1)}). Deze keer liet je de stelling niet glippen.`);
    else opdrachtKlaar(false, `Nog niet: na ${eigenZetten} zetten is de stand ${(stand / 100).toFixed(1)}. Probeer het later nog eens.`);
    return true;
  }
  function opdrachtKlaar(gelukt, tekst) {
    status = "einde";
    spel.uitslagTekst = gelukt ? "Gelukt!" : "Niet gelukt";
    bericht((gelukt ? "✔ " : "✘ ") + tekst, gelukt ? "goed" : "fout");
    const o = spel.opdracht;
    if (o.soort === "herspeel") {
      const d = herspeelUitslag(o.id, gelukt);
      telDag("herspeeld");
      bericht(`Deze stelling komt over ${d} dag${d === 1 ? "" : "en"} terug.`, "klein");
    } else if (o.klaar) o.klaar(gelukt);
    else window.dispatchEvent(new CustomEvent("schaaktrainer-opdracht", { detail: { opdracht: o, gelukt } }));
    if (gelukt) confetti();
    bewaar();
    speel(gelukt ? "einde" : "fout");
    bijwerken();
  }

  function sluitAf(uitslag, tekst) {
    if (spel.opdracht) {
      bericht(tekst, uitslag === "gewonnen" ? "goed" : uitslag === "verloren" ? "fout" : "info");
      const doel = spel.opdracht.doel;
      return opdrachtKlaar(uitslag === "gewonnen" || (uitslag === "remise" && doel !== "winnen") || (doel === "niet_verliezen" && uitslag !== "verloren"),
        uitslag === "gewonnen" ? "Opdracht gehaald!" : "Opdracht klaar.");
    }
    status = "einde";
    spel.uitslagTekst = { gewonnen: "Gewonnen!", verloren: "Verloren", remise: "Remise" }[uitslag];
    bericht(tekst, uitslag === "gewonnen" ? "goed" : uitslag === "verloren" ? "fout" : "info");
    profiel.partijen.push({ datum: Date.now(), kleur: spel.kleur, uitslag, tegen: spel.rating, naam: spel.naam,
      coach: spel.coach, terugnames: spel.terugnames, zetten: spel.zetten, aantal: ch.history().length,
      ...(spel.start_fen ? { start_fen: spel.start_fen } : {}),
      denktijd: spel.zetten.map((_, i) => spel.denktijd?.[i] ?? null) });
    spel.nr = profiel.partijen.length - 1;
    setTimeout(() => window.dispatchEvent(new Event("schaaktrainer-partij-klaar")), 3000);
    if (spel.auto) {
      const oud = profiel.computer_rating;
      profiel.computer_rating = Math.max(400, Math.min(2000, oud + { gewonnen: 60, remise: 0, verloren: -40 }[uitslag]));
      profiel.computer_tijd = Date.now();
      if (profiel.computer_rating !== oud)
        bericht(`De automatische computer speelt voortaan op ±${profiel.computer_rating}.`, "klein");
    }
    if (ch.history().length >= 10 || uitslag !== "verloren") telDag("partijen");
    if (spel.coach) telWeek("partij");
    if (uitslag === "gewonnen" && !spel.verder && !spel.voorgift) {
      telWeek("winst");
      if (spel.stijl) telWeek("winst_stijl");
    }
    delete profiel.lopend;
    bewaar();
    speel("einde");
    bijwerken();
  }

  // ---------- start ----------
  const h = ch.history({ verbose: true });
  bord.laatste = h[h.length - 1] || null;
  bord.teken(ch);
  if (spel.opdracht) { bericht(spel.opdracht.titel, ""); bericht(spel.opdracht.uitleg, "info"); }
  else if (spel.zetten.length) bericht("Verder met je partij.", "klein");
  else if (spel.coach) bericht("Hoi! Ik ben je coach. Ik waarschuw je bij fouten en dreigingen. Veel plezier!", "info");
  status = "laden";
  bijwerken();
  engine.start().then(() => (ch.turn() === spel.kleur ? beurtSpeler() : beurtComputer()));
  return () => { generatie++; };   // bij weggaan: lopende berekeningen negeren
}
