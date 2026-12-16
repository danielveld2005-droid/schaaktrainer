// Denktraining (zoals denken.py op de pc): rekenen, kandidaatzetten, blinddoek, beste veld en ruilen of niet.
// Beste veld, ruilen en kandidaatzetten gebruiken data/denk.json (vooraf met Stockfish uitgerekend).
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { speel } from "./geluid.js";
import { bewaar, el, esc, gegevens, profiel, telWeek } from "./opslag.js";

const snel = () => (profiel.snel ||= {});
const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const stand = (c) => (c >= 0 ? "+" : "") + (c / 100).toFixed(1);
const schud = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
const STUKNAAM = { p: "pion", n: "paard", b: "loper", r: "toren", q: "dame", k: "koning" };
const HET = { p: "de", n: "het", b: "de", r: "de", q: "de", k: "de" };
const hetStuk = (t) => `${HET[t]} ${STUKNAAM[t]}`;
const pijl = (u, kleur) => ({ van: u.slice(0, 2), naar: u.slice(2, 4), kleur });

/** Zetten als tekst mét zetnummers, bijv. "12. Pxe5 Pxe5 13. Dh5". */
export function genummerd(fen, zetten) {
  const ch = new Chess(fen), uit = [];
  zetten.forEach((u, i) => {
    const nr = ch.moveNumber(), wit = ch.turn() === "w";
    const san = ch.move(zetVan(u)).san;
    uit.push(wit ? `${nr}. ${san}` : (i === 0 ? `${nr}... ` : "") + san);
  });
  return uit.join(" ");
}

function zoekPuzzel(alle, doel, gebruikt, voorwaarde = () => true) {
  let lo = 0, hi = alle.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (alle[m][3] < doel) lo = m + 1; else hi = m; }
  for (const breedte of [150, 400, 1500, alle.length]) {
    for (let k = 0; k < 60; k++) {
      const j = Math.max(0, Math.min(alle.length - 1, lo + Math.floor(Math.random() * (2 * breedte + 1)) - breedte));
      if (!gebruikt.has(alle[j][0]) && voorwaarde(alle[j])) return alle[j];
    }
  }
  return alle[Math.floor(Math.random() * alle.length)];
}

/** Uitleg waarom een veld goed (of minder goed) is voor een stuk. */
export function veldUitleg(fen, uci) {
  const ch = new Chess(fen);
  const stuk = ch.get(uci.slice(0, 2));
  const bereik = (c, veld) => { // velden die het stuk vanaf `veld` aanvalt
    const d = c.fen().split(" "); d[1] = stuk.color; d[3] = "-";
    try { const x = new Chess(d.join(" ")); return x.moves({ square: veld, verbose: true }).length; } catch { return 0; }
  };
  const nu = bereik(ch, uci.slice(0, 2));
  const na = new Chess(fen); na.move(zetVan(uci));
  const dan = bereik(na, uci.slice(2, 4));
  const delen = [];
  if (dan > nu) delen.push(`vanaf ${uci.slice(2, 4)} heeft ${hetStuk(stuk.type)} ${dan} zetten in plaats van ${nu}`);
  const d = na.fen().split(" "); d[1] = stuk.color; d[3] = "-";
  let aangevallen = [];
  try { aangevallen = new Chess(d.join(" ")).moves({ square: uci.slice(2, 4), verbose: true }).filter((m) => m.captured && m.captured !== "k").map((m) => hetStuk(m.captured)); } catch { /* */ }
  if (aangevallen.length) delen.push("het valt " + [...new Set(aangevallen)].sort().join(" en ") + " aan");
  const f = "abcdefgh".indexOf(uci[2]), r = Number(uci[3]) - 1;
  if (stuk.type === "n" && f >= 2 && f <= 5 && r >= 2 && r <= 5) delen.push("een paard in het centrum is sterk");
  if (stuk.type === "n" && (f === 0 || f === 7)) delen.push("een paard aan de rand heeft weinig velden");
  if (na.isAttacked(uci.slice(2, 4), stuk.color === "w" ? "b" : "w") && !na.isAttacked(uci.slice(2, 4), stuk.color)) delen.push("maar daar kan het zomaar geslagen worden");
  if (!delen.length) return "";
  const t = delen.join("; ");
  return t[0].toUpperCase() + t.slice(1) + ".";
}

const VERBORGEN = { 1: ["p"], 2: ["p", "n", "b"], 3: ["p", "n", "b", "r", "q"], 4: ["p", "n", "b", "r", "q", "k"] };
const VERBORGEN_TEKST = { 1: "de pionnen", 2: "pionnen, paarden en lopers", 3: "alles behalve de koningen", 4: "alle stukken" };

export const DENK = [
  ["rekenen", "Rekenen", "Speel zetten in je hoofd na en kies de beste.", "∑", 8],
  ["kandidaat", "Kandidaten", "Kies 3 zetten die je zou overwegen. Zat de beste erbij?", "✦", 6],
  ["blinddoek", "Blinddoek", "Onthoud de stelling: stukken verdwijnen, jij lost het toch op.", "◌", 8],
  ["veld", "Beste veld", "Waar staat dit stuk het best?", "⌖", 8],
  ["ruilen", "Ruilen?", "Is deze ruil een goed idee? Ja of nee, en waarom.", "⇄", 8],
];

export async function denkScherm(main, ctx, soort) {
  const [sleutel, titel, , , RONDES] = DENK.find((d) => d[0] === soort) || DENK[0];
  ctx.titel(titel === "Ruilen?" ? "Ruilen of niet?" : titel === "Rekenen" ? "Rekentraining" : titel === "Kandidaten" ? "Kandidaatzetten" : titel);
  const puzzels = ["rekenen", "blinddoek"].includes(sleutel)
    ? (await gegevens("puzzels")).slice().sort((a, b) => a[3] - b[3]) : null;
  const data = puzzels ? null : schud([...(await gegevens("denk"))[{ kandidaat: "kandidaat", veld: "veld", ruilen: "ruil" }[sleutel]]]);
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ronde = 0, score = 0, status = "wacht", ch = new Chess(), gebruikt = new Set(), timer = null;
  let doel = Math.max(450, (profiel.rating || 800) - (sleutel === "blinddoek" ? 300 : 250));
  let diepte = 2, niveau = 1, opRij = 0;
  let v = {};   // gegevens van de huidige vraag
  const bord = new Bord(scherm, {
    magZetten: () => (status === "vraag" && ["kandidaat", "blinddoek"].includes(sleutel) ? ch.turn() : null),
    opZet: (van, naar, promo) => zet(van + naar + (promo || "")),
    opTik: (veld) => {
      if (sleutel !== "veld" || status !== "vraag") return false;
      const u = v.opties.find((o) => o[0].slice(2, 4) === veld);
      if (u) kiesVeld(u);
      return true;
    },
  });
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein stand"></span></div>
    <div class="berichten"></div><div class="keuzes denk-keuzes"></div>
    <div class="knoppen"><button class="knop breed extra"></button><button class="knop groen breed verder">Start</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  const melding = (html) => { $(".berichten").innerHTML = html; };
  const keuzes = (opties, actie) => {
    $(".keuzes").innerHTML = opties.map(([t], i) => `<button data-i="${i}">${esc(t)}</button>`).join("");
    $(".keuzes").querySelectorAll("button").forEach((b) => (b.onclick = () => actie(opties[Number(b.dataset.i)][1])));
  };

  function klaar(goed, html) {
    if (goed) score++;
    speel(goed ? "goed" : "fout");
    status = "antwoord";
    $(".keuzes").innerHTML = "";
    if (ronde >= RONDES) {
      const s = snel();
      s[`${sleutel}_gespeeld`] = (s[`${sleutel}_gespeeld`] || 0) + 1;
      const record = score > (s[sleutel] || 0);
      if (record) s[sleutel] = score;
      telWeek("denken");
      bewaar();
      html += `<p class="let-op"><b>Klaar: ${score}/${RONDES}. ${record ? "★ Nieuw record!" : `Record: ${s[sleutel]}/${RONDES}`}</b></p>`;
    }
    melding(html);
    bord.teken(ch);
    bijwerken();
  }

  // ---------- de vijf soorten vragen ----------
  const vragen = {
    rekenen() {
      let n = diepte;
      const p = zoekPuzzel(puzzels, doel, gebruikt, (q) => q[2].split(" ").length >= n + 2);
      gebruikt.add(p[0]);
      const zetten = p[2].split(" ");
      n = Math.min(n, zetten.length - 2); n -= n % 2;
      ch = new Chess(p[1]);
      const z0 = ch.move(zetVan(zetten[0]));
      bord.laatste = z0; bord.orientatie = ch.turn();
      const eind = new Chess(ch.fen());
      for (const u of zetten.slice(1, 1 + n)) eind.move(zetVan(u));
      const juist = zetten[1 + n];
      const andere = schud(eind.moves({ verbose: true }).filter((m) => m.lan.slice(0, 4) !== juist.slice(0, 4)))
        .sort((a, b) => (b.captured ? 2 : 0) + (b.san.includes("+") ? 1 : 0) - (a.captured ? 2 : 0) - (a.san.includes("+") ? 1 : 0));
      const opties = schud([[new Chess(eind.fen()).move(zetVan(juist)).san, juist], ...andere.slice(0, 3).map((m) => [m.san, m.lan])]);
      v = { start: ch.fen(), lijn: zetten.slice(1, 1 + n), juist, rest: zetten.slice(1 + n), eind: eind.fen() };
      melding(n ? `<p>Speel deze zetten in je hoofd na. Het bord blijft staan!</p><p class="info"><b>${esc(genummerd(v.start, v.lijn))}</b></p>
        <p>Wat is daarna de sterkste zet voor jou?</p>` : `<p>Wat is de sterkste zet?</p>`);
      keuzes(opties.map(([san, u], i) => [`${i + 1}. ${san}`, u]), kiesReken);
    },
    kandidaat() {
      v = { s: data[(ronde - 1) % data.length], gekozen: [] };
      ch = new Chess(v.s.fen);
      bord.orientatie = ch.turn();
      melding(`<p>Een sterke speler kijkt eerst naar een paar <b>kandidaatzetten</b> en kiest pas daarna.</p>
        <p class="info">Kies 3 zetten die jij zou overwegen: zet ze op het bord. Ze blijven als pijl staan.</p>`);
    },
    blinddoek() {
      const p = zoekPuzzel(puzzels, doel, gebruikt);
      gebruikt.add(p[0]);
      const zetten = p[2].split(" ");
      ch = new Chess(p[1]);
      const z0 = ch.move(zetVan(zetten[0]));
      bord.laatste = z0; bord.orientatie = ch.turn();
      bord.verborgen = new Set();
      v = { oplossing: zetten[1] };
      status = "kijken";
      const tijd = 7 + niveau;
      melding(`<p>Onthoud de stelling. Jij speelt ${ch.turn() === "w" ? "wit" : "zwart"}.</p>
        <p class="info">Straks verdwijnen ${VERBORGEN_TEKST[niveau]}. Zoek dan de beste zet.</p>
        <div class="balk"><div class="aftellen" style="width:100%"></div></div>`);
      requestAnimationFrame(() => { const a = $(".aftellen"); if (a) { a.style.transition = `width ${tijd}s linear`; a.style.width = "0%"; } });
      timer = setTimeout(verberg, tijd * 1000);
    },
    veld() {
      v = { s: data[(ronde - 1) % data.length] };
      v.opties = v.s.zetten;
      ch = new Chess(v.s.fen);
      bord.orientatie = ch.turn();
      bord.hintVeld = v.s.veld;
      bord.markeringen = new Set(v.opties.map((o) => o[0].slice(2, 4)));
      melding(`<p>Waar staat ${hetStuk(ch.get(v.s.veld).type)} op ${v.s.veld} het best?</p>
        <p class="info">Tik een van de omcirkelde velden.</p>
        <p class="klein">Denk aan: hoeveel velden heeft het stuk daar, wat valt het aan, en is het veilig?</p>`);
    },
    ruilen() {
      v = { s: data[(ronde - 1) % data.length] };
      ch = new Chess(v.s.fen);
      bord.orientatie = ch.turn();
      const r = v.s.ruil[0];
      bord.pijlen = [pijl(r, "oranje")];
      const voor = v.s.materiaal;
      const mat = voor === 0 ? "Het materiaal is gelijk." : `Je staat ${Math.abs(voor)} ${Math.abs(voor) === 1 ? "punt" : "punten"} ${voor > 0 ? "voor" : "achter"} in materiaal.`;
      melding(`<p>Jij speelt ${ch.turn() === "w" ? "wit" : "zwart"}. Je kunt je ${STUKNAAM[ch.get(r.slice(0, 2)).type]} ruilen tegen zijn
        ${STUKNAAM[ch.get(r.slice(2, 4)).type]} met <b>${esc(v.s.ruil[1])}</b> (oranje pijl).</p><p class="klein">${mat}</p>
        <p class="info">Is ruilen hier een goed idee?</p>`);
      keuzes([["Ja, ruilen", true], ["Nee, niet", false]], kiesRuil);
    },
  };

  // ---------- antwoorden ----------
  function kiesReken(u) {
    if (status !== "vraag") return;
    const na = new Chess(v.eind), san = na.move(zetVan(u)).san;
    const goed = u.slice(0, 4) === v.juist.slice(0, 4) || na.isCheckmate();
    const juistSan = new Chess(v.eind).move(zetVan(v.juist)).san;
    let html;
    if (goed) {
      opRij++; doel += 30;
      html = `<p class="goed">✔ Goed gerekend: ${esc(juistSan)}!</p>`;
      if (opRij >= 2 && diepte < 6) { diepte += 2; opRij = 0; html += `<p class="let-op">Knap! Volgende keer ${diepte} zetten vooruit.</p>`; }
    } else {
      opRij = 0; doel = Math.max(400, doel - 50); if (diepte > 2) diepte -= 2;
      html = `<p class="fout">✘ ${esc(san)} is het niet. Het was ${esc(juistSan)}.</p>`;
    }
    html += `<p>De hele lijn: ${esc(genummerd(v.eind, v.rest))}</p><p class="klein">Het bord toont nu de stelling na de lijn.</p>`;
    ch = new Chess(v.eind);
    bord.laatste = v.lijn.length ? { from: v.lijn.at(-1).slice(0, 2), to: v.lijn.at(-1).slice(2, 4) } : null;
    bord.pijlen = [pijl(v.juist, "groen")];
    klaar(goed, html);
  }

  function zet(u) {
    if (status !== "vraag") return;
    if (sleutel === "kandidaat") {
      const i = v.gekozen.findIndex((x) => x.slice(0, 4) === u.slice(0, 4));
      if (i >= 0) v.gekozen.splice(i, 1);
      else if (v.gekozen.length < 3) v.gekozen.push(u);
      bord.pijlen = v.gekozen.map((x) => pijl(x, "oranje"));
      bord.teken(ch);
      bijwerken();
      return;
    }
    // blinddoek
    const na = new Chess(ch.fen()), san = na.move(zetVan(u)).san;
    const goed = u.slice(0, 4) === v.oplossing.slice(0, 4) || na.isCheckmate();
    const juist = new Chess(ch.fen()).move(zetVan(v.oplossing)).san;
    bord.verborgen = new Set();
    bord.pijlen = [pijl(v.oplossing, "groen")];
    let html;
    if (goed) {
      opRij++; doel += 25;
      html = `<p class="goed">✔ Goed: ${esc(san)}, en dat zonder te kijken!</p>`;
      if (opRij >= 2 && niveau < 4) { niveau++; opRij = 0; html += `<p class="let-op">Niveau omhoog: nu verdwijnen ${VERBORGEN_TEKST[niveau]}.</p>`; }
    } else {
      opRij = 0; doel = Math.max(400, doel - 50); if (niveau > 1) niveau--;
      html = `<p class="fout">✘ ${esc(san)} is het niet. Het was ${esc(juist)}.</p>`;
    }
    const s = snel();
    if (niveau > (s.blinddoek_niveau || 0)) s.blinddoek_niveau = niveau;
    klaar(goed, html);
  }

  function verberg() {
    clearTimeout(timer);
    if (status !== "kijken") return;
    bord.verborgen = new Set(VERBORGEN[niveau]);
    bord.laatste = null;
    status = "vraag";
    melding(`<p>Nu zijn ${VERBORGEN_TEKST[niveau]} onzichtbaar. Wat is de beste zet?</p><p class="klein">Tik of sleep het stuk, ook als je het niet ziet.</p>`);
    bord.teken(ch);
    bijwerken();
  }

  function controleer() {
    if (status !== "vraag" || v.gekozen.length < 3) return;
    const top = v.s.zetten, beste = top[0];
    const per = Object.fromEntries(top.map(([u, san, c]) => [u.slice(0, 4), [san, c]]));
    let goedN = 0, regels = "";
    for (const u of v.gekozen) {
      const san = new Chess(ch.fen()).move(zetVan(u)).san, x = per[u.slice(0, 4)];
      if (x && beste[2] - x[1] <= 50) { goedN++; regels += `<p class="goed">✔ ${esc(san)}: sterke kandidaat (${stand(x[1])}).</p>`; }
      else if (x) regels += `<p class="let-op">• ${esc(san)}: in de top 5, maar ${((beste[2] - x[1]) / 100).toFixed(1)} minder goed (${stand(x[1])}).</p>`;
      else regels += `<p class="fout">✘ ${esc(san)}: niet bij de 5 beste zetten.</p>`;
    }
    const gevonden = v.gekozen.some((u) => u.slice(0, 4) === beste[0].slice(0, 4));
    const top3 = top.slice(0, 3).map(([u]) => u.slice(0, 4));
    bord.pijlen = [...top.slice(0, 3).map(([u]) => pijl(u, "groen")), ...v.gekozen.filter((u) => !top3.includes(u.slice(0, 4))).map((u) => pijl(u, "rood"))];
    klaar(gevonden, (gevonden ? `<p class="goed">✔ De beste zet ${esc(beste[1])} zat erbij!</p>`
      : `<p class="oranje">De beste zet was ${esc(beste[1])} (${stand(beste[2])}). Die zat er niet bij.</p>`) + regels
      + `<p>Stockfish top 3: ${top.slice(0, 3).map(([, san, c]) => `${esc(san)} (${stand(c)})`).join(", ")}.</p><p class="klein">${goedN} van je 3 kandidaten waren goed.</p>`);
  }

  function kiesVeld([u, san, c]) {
    const beste = v.opties[0], verschil = beste[2] - c, goed = verschil <= 40;
    bord.markeringen = new Set(); bord.hintVeld = null;
    bord.pijlen = [pijl(beste[0], "groen"), ...(u === beste[0] ? [] : [pijl(u, goed ? "oranje" : "rood")])];
    let html = u === beste[0] ? `<p class="goed">✔ Precies: ${esc(san)} is het beste veld (${stand(c)}).</p>`
      : goed ? `<p class="goed">✔ Goed: ${esc(san)} is bijna even sterk (${stand(c)}). Het allerbeste was ${esc(beste[1])}.</p>`
        : `<p class="fout">✘ ${esc(san)} (${stand(c)}) is ${(verschil / 100).toFixed(1)} minder goed. Beter was ${esc(beste[1])} (${stand(beste[2])}).</p>`;
    html += `<p>Waarom ${esc(beste[1])}? ${esc(veldUitleg(v.s.fen, beste[0]) || "Stockfish rekent uit dat het stuk daar het meeste doet; kijk welke velden en stukken het vanaf daar bestrijkt.")}</p>`;
    if (u !== beste[0] && !goed) { const s = veldUitleg(v.s.fen, u); if (s) html += `<p class="klein">Bij ${esc(san)}: ${esc(s[0].toLowerCase() + s.slice(1))}</p>`; }
    klaar(goed, html);
  }

  function kiesRuil(ja) {
    if (status !== "vraag") return;
    const s = v.s, cR = s.ruil[2], cA = s.alternatief[2], beter = cR > cA, goed = ja === beter;
    bord.pijlen = [pijl(s.ruil[0], beter ? "groen" : "rood"), pijl(s.alternatief[0], beter ? "rood" : "groen")];
    let html = `<p class="${goed ? "goed" : "fout"}">${goed ? "✔ Goed!" : "✘ Helaas."} ${beter ? "Ruilen is hier beter." : "Hier kun je beter niet ruilen."}</p>
      <p>Na ${esc(s.ruil[1])} staat het ${stand(cR)}; met de beste andere zet (${esc(s.alternatief[1])}) ${stand(cA)}.</p>`;
    const voor = s.materiaal;
    html += `<p class="klein">${beter && voor >= 2 ? "Vuistregel: sta je voor, ruil dan stukken. Hoe leger het bord, hoe zwaarder je voorsprong telt."
      : !beter && voor <= -2 ? "Vuistregel: sta je achter, ruil dan juist niet. Je hebt je stukken nodig voor tegenspel."
        : !beter ? `Er is iets beters dan ruilen: ${esc(s.alternatief[1])}. Ruil een actief stuk niet zomaar weg.`
          : "Hier helpt de ruil: een sterk stuk van de tegenstander verdwijnt, of je wint er tempo mee."}</p>`;
    klaar(goed, html);
  }

  // ---------- verloop ----------
  function volgende() {
    if (ronde >= RONDES) { ronde = 0; score = 0; gebruikt = new Set(); }
    ronde++;
    bord.pijlen = []; bord.markeringen = new Set(); bord.hintVeld = null; bord.laatste = null; bord.verborgen = new Set();
    $(".keuzes").innerHTML = "";
    status = "vraag";
    vragen[sleutel]();
    bord.teken(ch);
    bijwerken();
  }

  function bijwerken() {
    const extra = sleutel === "rekenen" ? ` · ${diepte} zetten vooruit` : sleutel === "blinddoek" ? ` · niveau ${niveau}` : "";
    $(".status").textContent = status === "wacht" ? "" : `Ronde ${ronde}/${RONDES}${extra}`;
    $(".stand").textContent = status === "wacht" ? "" : `${score} goed`;
    const ex = $(".extra");
    ex.style.display = "none";
    if (sleutel === "kandidaat" && status === "vraag") {
      ex.style.display = "";
      ex.textContent = v.gekozen.length === 3 ? "Controleer" : `Nog ${3 - v.gekozen.length} kiezen`;
      ex.disabled = v.gekozen.length < 3;
      ex.className = "knop breed extra" + (v.gekozen.length === 3 ? " groen" : "");
      ex.onclick = controleer;
    } else if (sleutel === "blinddoek" && status === "kijken") {
      ex.style.display = ""; ex.disabled = false; ex.className = "knop groen breed extra";
      ex.textContent = "Onthouden, start"; ex.onclick = verberg;
    }
    $(".verder").style.display = status === "antwoord" || status === "wacht" ? "" : "none";
    $(".verder").textContent = status === "wacht" ? "Start" : ronde >= RONDES ? "Nog een ronde" : "Volgende";
  }
  $(".verder").onclick = volgende;
  const rec = snel()[sleutel];
  melding(`<p>${esc(DENK.find((d) => d[0] === sleutel)[2])} ${RONDES} vragen per ronde.${rec ? ` Record: ${rec}/${RONDES}.` : ""}</p>`);
  bord.teken(ch);
  bijwerken();
  return () => clearTimeout(timer);
}

export function denkMenu(main, ctx, ga) {
  ctx.titel("Denktraining");
  main.append(el(`<div class="kaart"><p>Leer zelf nadenken in plaats van alleen patronen herkennen: rekenen, plannen en
    je stukken goed neerzetten. Elke oefening duurt een paar minuten.</p></div>`));
  for (const [sleutel, titel, uitleg, teken, rondes] of DENK) {
    const rec = snel()[sleutel];
    const item = el(`<div class="lijst-item"><span class="icoon-klein">${teken}</span>
      <span class="naam">${esc(titel)}<small>${esc(uitleg)}</small></span>
      <span class="klein">${rec ? `record ${rec}/${rondes}` : ""}</span></div>`);
    item.onclick = () => ga(`denken/${sleutel}`);
    main.append(item);
  }
}
