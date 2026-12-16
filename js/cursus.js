// Openingscursus (dezelfde als op de pc): eerst leren met pijl en uitleg, dan uit je hoofd oefenen,
// en geleerde lijnen komen terug om te herhalen (na 1, 2, 5, 13... dagen).
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { speel, speelZet } from "./geluid.js";
import { DAG, bewaar, el, esc, gegevens, profiel, speelVerder, telWeek, wacht } from "./opslag.js";

const NODIG = 2;   // zo vaak foutloos op rij = geleerd

function info(c, i) {
  const cur = (profiel.cursus[c.id] ||= {});
  return (cur[i] ||= { gezien: false, goed_op_rij: 0, fouten: 0, gespeeld: 0 });
}
const geleerd = (c, i) => (profiel.cursus[c.id]?.[i]?.goed_op_rij || 0) >= NODIG;
const voortgang = (c) => [c.lijnen.filter((_, i) => geleerd(c, i)).length, c.lijnen.length];
const begonnen = (c) => !!profiel.cursus[c.id] && Object.keys(profiel.cursus[c.id]).length > 0;

export async function teHerhalen() {
  const { cursussen } = await gegevens("cursus");
  const nu = Date.now(), lijst = [];
  for (const c of cursussen) c.lijnen.forEach((_, i) => {
    const inf = profiel.cursus[c.id]?.[i];
    if (inf && inf.goed_op_rij >= NODIG && (inf.volgende || 0) <= nu) lijst.push([inf.volgende || 0, c, i]);
  });
  return lijst.sort((a, b) => a[0] - b[0]).map(([, c, i]) => [c, i]);
}

function planHerhaling(inf, foutloos) {
  inf.interval = foutloos ? (inf.interval ? Math.max(2, Math.round(inf.interval * 2.5)) : 1) : 0;
  inf.volgende = Date.now() + inf.interval * DAG;
  return inf.interval;
}

// ---------- overzicht ----------
export async function cursusMenu(main, ctx, ga) {
  ctx.titel("Openingscursus");
  const { niveaus, cursussen } = await gegevens("cursus");
  const herhaal = await teHerhalen();
  const aanbevolen = cursussen.find((c) => voortgang(c)[0] < voortgang(c)[1]);
  const s = el(`<div></div>`);
  main.append(s);
  if (herhaal.length) {
    const k = el(`<div class="kaart klikbaar" style="background:var(--knop-actief)"><h2>↻ Herhalen</h2>
      <p style="color:var(--tekst)">${herhaal.length} geleerde ${herhaal.length === 1 ? "lijn is" : "lijnen zijn"} vandaag aan de beurt.</p></div>`);
    k.onclick = () => ga("openingen/herhalen");
    s.append(k);
  }
  if (aanbevolen) {
    const k = el(`<div class="kaart klikbaar" style="border:2px solid var(--geel)"><h2 class="let-op">★ Aanrader: ${esc(aanbevolen.titel)}</h2>
      <p>${esc(aanbevolen.kort)}</p></div>`);
    k.onclick = () => ga(`openingen/${aanbevolen.id}`);
    s.append(k);
  }
  for (const [nr, [titel, uitleg]] of Object.entries(niveaus)) {
    s.append(el(`<h3>${esc(titel)}</h3>`));
    s.append(el(`<p class="klein" style="margin:0 0 6px">${esc(uitleg)}</p>`));
    for (const c of cursussen.filter((c) => String(c.niveau) === nr)) {
      const [g, t] = voortgang(c);
      const item = el(`<div class="lijst-item"><span class="stip ${c.kleur}"></span>
        <span class="naam">${esc(c.titel)}<small>${esc(c.kort)}</small></span>
        <span class="klein ${g === t ? "goed" : ""}">${g === t ? "✔" : begonnen(c) ? `${g}/${t}` : `0/${t}`}</span></div>`);
      item.onclick = () => ga(`openingen/${c.id}`);
      s.append(item);
    }
  }
}

// ---------- een cursus doen (of herhalen) ----------
export async function cursusScherm(main, ctx, id) {
  const { cursussen } = await gegevens("cursus");
  let rij = null, totaal = 0;
  let c = cursussen.find((x) => x.id === id);
  if (id === "herhalen") {
    rij = await teHerhalen();
    totaal = rij.length;
    if (!rij.length) { main.append(el(`<div class="kaart"><h2>Niets te herhalen</h2><p>Alles is bij! Kom morgen terug.</p></div>`)); return; }
    c = rij[0][0];
  }
  if (!c) return;
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ik, lijnNr, lijn, ch, ply, modus, fouten, pogingen, status = "wacht", gen = 0;
  const bord = new Bord(scherm, {
    magZetten: () => (status === "speler" ? ik : null),
    opZet: (van, naar, promo, anim) => spelerZet(van + naar + (promo || ""), anim),
  });
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein voortgang"></span></div>
    <div class="berichten"></div>
    <div class="knoppen">
      <button class="knop" data-k="hint">Hint</button>
      <button class="knop" data-k="opnieuw">Opnieuw</button>
      <button class="knop groen breed" data-k="volgende">Volgende lijn</button>
      <button class="knop breed" data-k="speelverder">Speel verder ▶</button>
    </div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  $('[data-k="hint"]').onclick = hint;
  $('[data-k="opnieuw"]').onclick = () => start(lijnNr);
  $('[data-k="volgende"]').onclick = () => start(null);
  $('[data-k="speelverder"]').onclick = () => speelVerder(ch.fen(), ik);

  function bericht(tekst, klasse = "", wis = false) {
    const b = $(".berichten");
    if (wis) b.innerHTML = "";
    b.append(el(`<p class="${klasse}">${esc(tekst)}</p>`));
    while (b.children.length > 4) b.firstElementChild.remove();
  }

  function bijwerken() {
    ctx.titel(c.titel);
    $(".status").textContent = status === "klaar" ? "Lijn klaar" : modus === "leren" ? "Nieuw: kijk en leer" : "Uit je hoofd";
    const [g, t] = voortgang(c);
    $(".voortgang").textContent = rij ? `herhalen ${totaal - rij.length}/${totaal}` : `${g}/${t} geleerd`;
    $('[data-k="hint"]').disabled = status !== "speler";
    $('[data-k="volgende"]').style.display = status === "klaar" ? "" : "none";
    $('[data-k="speelverder"]').style.display = status === "klaar" && !ch.isGameOver() ? "" : "none";
  }

  function kiesLijn() {
    const nrs = c.lijnen.map((_, i) => i);
    const nieuw = nrs.filter((i) => !info(c, i).gezien);
    if (nieuw.length) return nieuw[0];
    const niet = nrs.filter((i) => !geleerd(c, i) && i !== lijnNr);
    if (niet.length) return niet.sort((a, b) => info(c, a).goed_op_rij - info(c, b).goed_op_rij)[0];
    return nrs[Math.floor(Math.random() * nrs.length)];
  }

  function start(nr) {
    gen++;
    if (nr === null && rij) {
      if (!rij.length) {
        status = "klaar";
        bericht("★ Alles herhaald voor vandaag! Morgen komen er weer lijnen terug.", "let-op", true);
        bijwerken();
        $('[data-k="volgende"]').style.display = "none";
        return;
      }
      [c, nr] = rij.shift();
    }
    lijnNr = nr === null ? kiesLijn() : nr;
    lijn = c.lijnen[lijnNr];
    ik = c.kleur === "wit" ? "w" : "b";
    bord.orientatie = ik;
    modus = info(c, lijnNr).gezien ? "oefenen" : "leren";
    ch = new Chess();
    ply = 0; fouten = 0; pogingen = 0;
    bord.laatste = null; bord.pijlen = []; bord.hintVeld = null;
    bord.teken(ch);
    const eersteKeer = !c.lijnen.some((_, i) => info(c, i).gezien);
    if (modus === "leren") {
      bericht(eersteKeer ? c.intro : `Nieuwe lijn: ${lijn.naam}.`, "", true);
      bericht("Volg de groene pijl en lees waarom de zet goed is.", "info");
    } else {
      bericht(`${rij ? "Herhalen" : "Oefenen"}: ${lijn.naam}. Speel de zetten uit je hoofd.`, "info", true);
    }
    volgende();
  }

  async function volgende() {
    if (ply >= lijn.zetten.length) return klaar();
    const [san, uci, uitleg] = lijn.zetten[ply];
    if (ch.turn() === ik) {
      status = "speler";
      pogingen = 0;
      if (modus === "leren") {
        bord.pijlen = [{ van: uci.slice(0, 2), naar: uci.slice(2, 4), kleur: "groen" }];
        bord.teken();
        bericht(`Speel ${san}. ${uitleg}`);
      }
      bijwerken();
    } else {
      status = "tegenstander";
      bijwerken();
      const g = gen;
      await wacht(700);
      if (g !== gen) return;
      const z = ch.move(san);
      bord.laatste = z;
      speelZet(z, ch.inCheck());
      bord.teken(ch, z);
      bericht(`Tegenstander: ${san}${uitleg ? " — " + uitleg : ""}`, "klein");
      ply++;
      volgende();
    }
  }

  function spelerZet(uci, anim) {
    if (status !== "speler") return;
    const [san, juist, uitleg] = lijn.zetten[ply];
    bord.hintVeld = null;
    if (uci === juist) {
      const z = ch.move(san);
      bord.laatste = z;
      bord.pijlen = [];
      speelZet(z, ch.inCheck());
      bord.teken(ch, anim ? z : null);
      bericht(modus === "oefenen" && uitleg ? `✔ ${san} — ${uitleg}` : `✔ ${san}`, "goed");
      ply++;
      return volgende();
    }
    fouten++; pogingen++;
    speel("fout");
    let fout = uci;
    try { fout = new Chess(ch.fen()).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { /* */ }
    if (modus === "oefenen" && pogingen === 1) {
      bord.hintVeld = juist.slice(0, 2);
      bericht(`✘ ${fout} is niet de zet uit deze lijn. Kijk naar het stuk met de gele rand.`, "fout");
    } else {
      bord.pijlen = [{ van: juist.slice(0, 2), naar: juist.slice(2, 4), kleur: "groen" }];
      bericht(`✘ ${fout} is niet de zet uit deze lijn. Hier speel je ${san}: ${uitleg}`, "fout");
    }
    bord.teken(ch);
  }

  function hint() {
    if (status !== "speler") return;
    bord.hintVeld = lijn.zetten[ply][1].slice(0, 2);
    bord.teken();
    if (modus === "oefenen") fouten++;
  }

  function klaar() {
    status = "klaar";
    bord.pijlen = [];
    const inf = info(c, lijnNr);
    inf.gespeeld++;
    inf.fouten += fouten;
    if (modus === "leren") {
      inf.gezien = true;
      bericht("Lijn bekeken! Volgende keer speel je hem uit je hoofd.", "goed");
    } else if (fouten === 0) {
      if (rij) telWeek("herhalen");
      inf.goed_op_rij++;
      if (inf.goed_op_rij >= NODIG) {
        const d = planHerhaling(inf, true);
        bericht(`✔ Foutloos! ${inf.goed_op_rij === NODIG ? "Deze lijn ken je nu. " : ""}Hij komt over ${d} dag${d > 1 ? "en" : ""} terug om te herhalen.`, "goed");
      } else {
        bericht(`✔ Foutloos! Nog ${NODIG - inf.goed_op_rij}x foutloos en je kent hem.`, "goed");
      }
      speel("goed");
    } else {
      inf.goed_op_rij = 0;
      if (inf.interval) planHerhaling(inf, false);
      if (rij && !rij.some(([x, i]) => x === c && i === lijnNr)) { rij.push([c, lijnNr]); totaal++; }
      bericht(`Lijn klaar met ${fouten} fout${fouten > 1 ? "en" : ""}. Hij komt terug.`, "let-op");
    }
    if (lijn.slot) bericht(lijn.slot, "info");
    bewaar();
    bijwerken();
  }

  start(null);
  return () => { gen++; };
}
