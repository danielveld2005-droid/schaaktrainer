// Snelle training (zoals op de pc): coördinaten zoeken in 30 seconden, en bordzicht
// (5 seconden naar een stelling kijken, dan een vraag beantwoorden zonder het bord te zien),
// en dreigingen zien (de tegenstander is aan zet: welke zet van hem is gevaarlijk?).
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { speel } from "./geluid.js";
import { bewaar, el, esc, gegevens, profiel, telWeek } from "./opslag.js";
import { legDreigingUit } from "./uitleg.js";

const LIJNEN = "abcdefgh";
const ALLE_VELDEN = [...LIJNEN].flatMap((l) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => l + r));
const willekeurig = (lijst) => lijst[Math.floor(Math.random() * lijst.length)];
const snel = () => (profiel.snel ||= {});

function flits(bord, veld, klasse) {
  const [c, r] = bord.plek(veld);
  const v = bord.velden[r * 8 + c];
  v.classList.add(klasse);
  setTimeout(() => v.classList.remove(klasse), 350);
}

// ---------- coördinaten ----------
export async function coordScherm(main, ctx) {
  const DUUR = 30;
  ctx.titel("Coördinaten");
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let status = "wacht", score = 0, doel = null, einde = 0, klok = null, kleur = "w";
  const bord = new Bord(scherm, { magZetten: () => null, opZet: () => {} });
  bord.el.classList.add("zonder-co");
  bord.teken({ get: () => null, inCheck: () => false, turn: () => "w", moves: () => [] });   // leeg bord
  const paneel = el(`<div class="paneel">
    <div class="rij" style="align-items:baseline"><div class="groot-getal tijd">0:30</div>
      <div style="text-align:right"><span class="groot-getal goed score">0</span> <span class="klein">gevonden</span></div></div>
    <div class="coord-doel"></div>
    <div class="berichten"></div>
    <div class="knoppen"><button class="knop groen breed start">Start</button><button class="knop breed kant"></button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  const sleutel = () => (kleur === "w" ? "coord_wit" : "coord_zwart");

  function bijwerken() {
    const rest = status === "bezig" ? Math.max(0, (einde - Date.now()) / 1000) : status === "wacht" ? DUUR : 0;
    $(".tijd").textContent = `0:${String(Math.ceil(rest)).padStart(2, "0")}`;
    $(".score").textContent = score;
    $(".coord-doel").textContent = status === "bezig" ? doel : "";
    $(".start").style.display = status === "bezig" ? "none" : "";
    $(".start").textContent = status === "einde" ? "Nog een keer" : "Start";
    $(".kant").style.display = status === "bezig" ? "none" : "";
    $(".kant").textContent = `Bord vanaf ${kleur === "w" ? "wit" : "zwart"} (wissel)`;
  }
  function melding(tekst, klasse = "info") { $(".berichten").innerHTML = `<p class="${klasse}">${esc(tekst)}</p>`; }

  function start() {
    status = "bezig"; score = 0; einde = Date.now() + DUUR * 1000; doel = willekeurig(ALLE_VELDEN);
    melding("Tik op het veld dat hierboven staat.");
    clearInterval(klok);
    klok = setInterval(() => { if (Date.now() >= einde) stop(); bijwerken(); }, 200);
    bijwerken();
  }
  function stop() {
    clearInterval(klok);
    status = "einde";
    const s = snel();
    s.coord_gespeeld = (s.coord_gespeeld || 0) + 1;
    const record = score > (s[sleutel()] || 0);
    if (record) s[sleutel()] = score;
    bewaar();
    speel("einde");
    melding(record ? `★ Nieuw record: ${score} velden!` : `${score} velden gevonden. Je record is ${s[sleutel()]}.`, record ? "let-op" : "info");
    bijwerken();
  }
  bord.el.addEventListener("pointerdown", (e) => {
    if (status !== "bezig") return;
    const veld = bord.veldBij(e);
    if (!veld) return;
    if (veld === doel) {
      score++;
      flits(bord, veld, "flits-goed");
      const vorige = doel;
      while (doel === vorige) doel = willekeurig(ALLE_VELDEN);
    } else {
      flits(bord, veld, "flits-fout");
      speel("fout");
    }
    bijwerken();
  });
  $(".start").onclick = start;
  $(".kant").onclick = () => { kleur = kleur === "w" ? "b" : "w"; bord.orientatie = kleur; bord.teken(); bijwerken(); };
  const s = snel();
  melding(s[sleutel()] ? `Vind in 30 seconden zoveel mogelijk velden. Record: ${s[sleutel()]}.` : "Vind in 30 seconden zoveel mogelijk velden. Er staan geen letters en cijfers op het bord!");
  bijwerken();
  return () => clearInterval(klok);
}

// ---------- bordzicht ----------
const STUKNAAM = { n: "paard", b: "loper", r: "toren", q: "dame", k: "koning", p: "pion" };
const HET = { n: "het paard", b: "de loper", r: "de toren", q: "de dame", k: "de koning", p: "de pion" };
const WAARDE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function stukken(ch) {
  return ch.board().flat().filter(Boolean);
}

/** Een vraag over de stelling: { vraag, opties, juist, uitleg, velden }. Zelfde soorten vragen als op de pc. */
export function maakVraag(ch) {
  const ik = ch.turn(), jij = ik === "w" ? "wit" : "zwart";
  const zetten = ch.moves({ verbose: true });
  const soort = willekeurig(["stuk_op", "schaak", "hangend", "zetten", "slaan"]);

  if (soort === "stuk_op") {
    const s = willekeurig(stukken(ch).filter((x) => x.type !== "p"));
    const juist = `${s.color === "w" ? "witte" : "zwarte"} ${STUKNAAM[s.type]}`;
    const opties = new Set([juist]);
    while (opties.size < 4) opties.add(`${willekeurig(["witte", "zwarte"])} ${STUKNAAM[willekeurig(["n", "b", "r", "q", "k"])]}`);
    return { vraag: `Welk stuk stond er op ${s.square}?`, opties: [...opties].sort(), juist,
      uitleg: `Op ${s.square} stond een ${juist}.`, velden: [s.square] };
  }
  if (soort === "schaak") {
    const schaak = zetten.filter((z) => z.san.includes("+") || z.san.includes("#"));
    return { vraag: `Kan ${jij} (aan zet) schaak geven?`, opties: ["Ja", "Nee"], juist: schaak.length ? "Ja" : "Nee",
      uitleg: schaak.length ? `Ja, bijvoorbeeld ${schaak[0].san}.` : `Nee, ${jij} kan geen schaak geven.`,
      velden: schaak.length ? [schaak[0].to] : [] };
  }
  if (soort === "hangend") {
    const kleur = willekeurig([ik, ik === "w" ? "b" : "w"]);
    const naam = kleur === "w" ? "wit" : "zwart", ander = kleur === "w" ? "b" : "w";
    const hangend = stukken(ch).filter((s) => s.color === kleur && s.type !== "k" &&
      ch.attackers(s.square, ander).length && !ch.attackers(s.square, kleur).length);
    return { vraag: `Staat er een stuk van ${naam} aangevallen én onbeschermd?`, opties: ["Ja", "Nee"],
      juist: hangend.length ? "Ja" : "Nee",
      uitleg: hangend.length ? `Ja: ${HET[hangend[0].type]} op ${hangend[0].square} wordt aangevallen en is niet gedekt.`
        : `Nee, alle aangevallen stukken van ${naam} zijn gedekt.`,
      velden: hangend.slice(0, 1).map((s) => s.square) };
  }
  if (soort === "zetten") {
    const eigen = stukken(ch).filter((s) => s.color === ik && "nbrq".includes(s.type));
    if (eigen.length) {
      const s = willekeurig(eigen);
      const n = zetten.filter((z) => z.from === s.square).length;
      let opties = [...new Set([n, Math.max(0, n - 1), n + 1, n + 2, Math.max(0, n - 2)])].sort((a, b) => a - b).slice(0, 4);
      if (!opties.includes(n)) opties[opties.length - 1] = n;
      opties = [...new Set(opties)].sort((a, b) => a - b).map(String);
      const het = HET[s.type];
      return { vraag: `Hoeveel zetten kan ${het} op ${s.square} doen?`, opties, juist: String(n),
        uitleg: `${het[0].toUpperCase() + het.slice(1)} op ${s.square} heeft ${n} ${n === 1 ? "zet" : "zetten"}.`, velden: [s.square] };
    }
  }
  const slaan = zetten.filter((z) => z.captured);
  const beste = slaan.sort((a, b) => WAARDE[b.captured] - WAARDE[a.captured])[0];
  return { vraag: `Kan ${jij} (aan zet) iets slaan?`, opties: ["Ja", "Nee"], juist: beste ? "Ja" : "Nee",
    uitleg: beste ? `Ja, bijvoorbeeld ${beste.san}.` : `Nee, ${jij} kan niets slaan.`, velden: beste ? [beste.to] : [] };
}

export async function zichtScherm(main, ctx) {
  const RONDES = 10, KIJKTIJD = 5;
  ctx.titel("Bordzicht");
  const alle = await gegevens("puzzels");
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ronde = 0, score = 0, vraag = null, status = "wacht", timer = null;
  const bord = new Bord(scherm, { magZetten: () => null, opZet: () => {} });
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein stand"></span></div>
    <div class="berichten"></div>
    <div class="keuzes zicht-opties"></div>
    <div class="knoppen"><button class="knop groen breed verder">Start</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);

  function melding(tekst, klasse = "info") { $(".berichten").innerHTML = `<p class="${klasse}">${esc(tekst)}</p>`; }

  function volgende() {
    if (ronde >= RONDES) { ronde = 0; score = 0; }
    ronde++;
    const p = willekeurig(alle);
    const ch = new Chess(p[1]);
    const z = p[2].split(" ")[0];
    ch.move({ from: z.slice(0, 2), to: z.slice(2, 4), promotion: z[4] });
    bord.orientatie = ch.turn();
    bord.hintVeld = null;
    bord.el.classList.remove("verborgen");
    bord.teken(ch);
    vraag = maakVraag(ch);
    status = "kijken";
    $(".zicht-opties").innerHTML = "";
    $(".verder").style.display = "none";
    let rest = KIJKTIJD;
    melding(`Kijk goed: nog ${rest} seconden...`);
    clearInterval(timer);
    timer = setInterval(() => {
      rest--;
      if (rest > 0) { melding(`Kijk goed: nog ${rest} seconden...`); return; }
      clearInterval(timer);
      status = "vraag";
      bord.el.classList.add("verborgen");
      melding(vraag.vraag, "");
      $(".zicht-opties").innerHTML = vraag.opties.map((o) => `<button>${esc(o)}</button>`).join("");
      $(".zicht-opties").querySelectorAll("button").forEach((b) => (b.onclick = () => antwoord(b.textContent, b)));
      bijwerken();
    }, 1000);
    bijwerken();
  }

  function antwoord(optie, knop) {
    if (status !== "vraag") return;
    const goed = optie === vraag.juist;
    if (goed) score++;
    speel(goed ? "goed" : "fout");
    status = "antwoord";
    knop.classList.add(goed ? "aan" : "fout");
    bord.el.classList.remove("verborgen");
    if (vraag.velden[0]) { bord.hintVeld = vraag.velden[0]; bord.teken(); }
    let tekst = (goed ? "✔ Goed! " : "✘ Helaas. ") + vraag.uitleg;
    if (ronde >= RONDES) {
      const s = snel();
      s.zicht_gespeeld = (s.zicht_gespeeld || 0) + 1;
      const record = score > (s.zicht || 0);
      if (record) s.zicht = score;
      bewaar();
      tekst += record ? ` ★ Nieuw record: ${score}/${RONDES}!` : ` Eindscore ${score}/${RONDES} (record ${s.zicht}).`;
    }
    melding(tekst, goed ? "goed" : "fout");
    $(".verder").style.display = "";
    $(".verder").textContent = ronde >= RONDES ? "Nog een ronde" : "Volgende";
    bijwerken();
  }

  function bijwerken() {
    $(".status").textContent = status === "wacht" ? "" : `Vraag ${ronde}/${RONDES}`;
    $(".stand").textContent = status === "wacht" ? "" : `${score} goed`;
  }
  $(".verder").onclick = volgende;
  const rec = snel().zicht;
  melding(`Je krijgt 5 seconden om naar een stelling te kijken. Daarna verdwijnt het bord en krijg je een vraag.${rec ? ` Record: ${rec}/10.` : ""}`);
  bord.teken(new Chess());
  return () => clearInterval(timer);
}

// ---------- dreigingen zien ----------
export async function dreigingScherm(main, ctx) {
  const RONDES = 10;
  ctx.titel("Dreigingen zien");
  const alle = (await gegevens("puzzels")).filter((p) => p[2].split(" ").length >= 2).sort((a, b) => a[3] - b[3]);
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ronde = 0, score = 0, status = "wacht", ch = null, ik = "w", pv = [], gebruikt = new Set();
  let doel = Math.max(450, (profiel.rating || 800) - 150);
  const bord = new Bord(scherm, {
    magZetten: () => (status === "vraag" ? ch.turn() : null),
    opZet: (van, naar, promo) => antwoord(van + naar + (promo || "")),
  });
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein stand"></span></div>
    <div class="berichten"></div>
    <div class="knoppen"><button class="knop breed weet-niet">Ik zie het niet</button>
      <button class="knop groen breed verder">Start</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  const melding = (html) => { $(".berichten").innerHTML = html; };

  function kies() {
    let lo = 0, hi = alle.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (alle[m][3] < doel) lo = m + 1; else hi = m; }
    for (let k = 0; k < 40; k++) {
      const j = Math.max(0, Math.min(alle.length - 1, lo + Math.floor(Math.random() * 241) - 120));
      if (!gebruikt.has(alle[j][0])) return alle[j];
    }
    return willekeurig(alle);
  }

  function volgende() {
    if (ronde >= RONDES) { ronde = 0; score = 0; gebruikt = new Set(); }
    ronde++;
    const p = kies();
    gebruikt.add(p[0]);
    ch = new Chess(p[1]);
    const zetten = p[2].split(" ");
    const z = ch.move({ from: zetten[0].slice(0, 2), to: zetten[0].slice(2, 4), promotion: zetten[0][4] });
    pv = zetten.slice(1);
    ik = z.color;
    bord.orientatie = ik;
    bord.laatste = z;
    bord.pijlen = [];
    bord.teken(ch);
    status = "vraag";
    melding(`<p>Jij deed net de gele zet. Nu is de <b>tegenstander</b> aan zet. Welke zet van hem is gevaarlijk?
      Zet zijn stuk op het bord.</p><p class="klein">Tip: kijk naar schaakjes, slagen en aanvallen op je stukken.</p>`);
    bijwerken();
  }

  function antwoord(uci) {
    if (status !== "vraag") return;
    const fen = ch.fen();
    let goed = false, san = null;
    if (uci) {
      const test = new Chess(fen);
      try { san = test.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return; }
      goed = uci.slice(0, 4) === pv[0].slice(0, 4) || test.isCheckmate();
    }
    const juist = new Chess(fen).move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] }).san;
    const uitleg = legDreigingUit(fen, pv, ik);
    if (goed) { score++; doel += 40; speel("goed"); bord.flits(uci.slice(2, 4), true); }
    else { doel = Math.max(400, doel - 60); speel("fout"); if (uci) bord.flits(uci.slice(2, 4), false); }
    bord.pijlen = [{ van: pv[0].slice(0, 2), naar: pv[0].slice(2, 4), kleur: "rood" }];
    bord.teken(ch);
    status = "antwoord";
    let html = goed ? `<p class="goed">✔ Goed gezien: ${esc(san)}!</p>`
      : `<p class="fout">✘ ${san ? `${esc(san)} is niet de gevaarlijkste zet. ` : ""}De dreiging was ${esc(juist)} (rode pijl).</p>`;
    html += `<p>${esc(uitleg)}</p>`;
    if (ronde >= RONDES) {
      const s = snel();
      s.dreiging_gespeeld = (s.dreiging_gespeeld || 0) + 1;
      const record = score > (s.dreiging || 0);
      if (record) s.dreiging = score;
      telWeek("dreiging");
      bewaar();
      html += `<p class="let-op"><b>Klaar: ${score}/${RONDES}. ${record ? "★ Nieuw record!" : `Record: ${s.dreiging}/${RONDES}`}</b></p>`;
    }
    melding(html);
    bijwerken();
  }

  function bijwerken() {
    $(".status").textContent = status === "wacht" ? "" : `Stelling ${ronde}/${RONDES}`;
    $(".stand").textContent = status === "wacht" ? "" : `${score} goed`;
    $(".weet-niet").style.display = status === "vraag" ? "" : "none";
    $(".verder").style.display = status === "vraag" ? "none" : "";
    $(".verder").textContent = status === "wacht" ? "Start" : ronde >= RONDES ? "Nog een ronde" : "Volgende";
  }
  $(".verder").onclick = volgende;
  $(".weet-niet").onclick = () => antwoord(null);
  const rec = snel().dreiging;
  melding(`<p>Je ziet een stelling waarin de tegenstander aan zet is. Zie jij wat hij dreigt? 10 stellingen per ronde;
    ze worden moeilijker als het goed gaat.${rec ? ` Record: ${rec}/10.` : ""}</p>`);
  bord.teken(new Chess());
  bijwerken();
}
