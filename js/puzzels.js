// Puzzels: aangepast aan je rating, met extra aandacht voor je zwakste thema's.
import { Chess } from "../lib/chess.js";
import { Bord, PIJL } from "./bord.js";
import { speel, speelZet } from "./geluid.js";
import { DAG, bewaar, el, esc, gegevens, profiel, speelVerder, telDag, telWeek, wacht } from "./opslag.js";

/** Eigen puzzels (uit je geanalyseerde partijen) die nu herhaald moeten worden. */
export function eigenKlaar() {
  return (profiel.eigen_puzzels || []).filter((p) => p.volgende <= Date.now()).sort((a, b) => a.volgende - b.volgende);
}

const verwacht = (speler, puzzel) => 1 / (1 + 10 ** ((puzzel - speler) / 400));

function themaInfo(thema) {
  return (profiel.themas[thema] ||= { rating: profiel.rating, pogingen: 0, goed: 0 });
}

function verwerk(puzzel, score) {
  const k = profiel.gespeeld < 30 ? 40 : 24;
  const oud = profiel.rating;
  profiel.rating = Math.round(oud + k * (score - verwacht(oud, puzzel.rating)));
  for (const t of puzzel.themas) {
    telWeek(`thema:${t}`);
    const info = themaInfo(t);
    info.rating = Math.round(info.rating + 40 * (score - verwacht(info.rating, puzzel.rating)));
    info.pogingen++;
    if (score === 1) info.goed++;
  }
  if (score === 1) telWeek("puzzel_goed");
  profiel.gespeeld++;
  profiel.gedaan.push(puzzel.id);
  if (profiel.gedaan.length > 4000) profiel.gedaan = profiel.gedaan.slice(-4000);
  profiel.geschiedenis.push({ id: puzzel.id, score, rating: profiel.rating, tijd: Date.now() });
  if (profiel.geschiedenis.length > 1500) profiel.geschiedenis = profiel.geschiedenis.slice(-1500);
  telDag("puzzels");
  bewaar();
  return profiel.rating - oud;
}

/** De zwakste thema's (laagste rating), pas na een paar pogingen per thema. Zelfde regel als op de pc. */
export function zwaksteThemas(n = 3, min = 3) {
  const zwak = profiel.partij_zwaktes || {};
  return Object.entries(profiel.themas).filter(([, i]) => i.pogingen >= min)
    .sort((a, b) => (a[1].rating - 15 * Math.min(5, zwak[a[0]] || 0)) - (b[1].rating - 15 * Math.min(5, zwak[b[0]] || 0)))
    .slice(0, n).map(([t]) => t);
}

export function zwaksteThema(min = 2) {
  const lijst = Object.entries(profiel.themas).filter(([, i]) => i.pogingen >= min);
  if (!lijst.length) return null;
  return lijst.sort((a, b) => a[1].rating - b[1].rating)[0][0];
}

async function kiesPuzzel(vastThema) {
  const alle = await gegevens("puzzels");
  const gedaan = new Set(profiel.gedaan);
  let thema = vastThema;
  if (thema === "focus") {   // focustraining: steeds een van je zwakste thema's
    const zwak = zwaksteThemas();
    thema = zwak.length ? zwak[Math.floor(Math.random() * zwak.length)] : null;
  }
  if (!thema && Math.random() < 0.4) thema = zwaksteThema();
  const doel = profiel.rating + (thema ? -50 : 0);
  for (let marge = 60; marge < 3000; marge *= 1.6) {
    const kandidaten = alle.filter((p) => Math.abs(p[3] - doel) <= marge && !gedaan.has(p[0]) &&
      (!thema || p[4].split(" ").includes(thema)));
    if (kandidaten.length) {
      const [id, fen, zetten, rating, themas] = kandidaten[Math.floor(Math.random() * kandidaten.length)];
      return { id, fen, zetten: zetten.split(" "), rating, themas: themas.split(" "), thema };
    }
  }
  profiel.gedaan = [];   // alles gedaan: opnieuw beginnen
  return kiesPuzzel(vastThema);
}

export async function puzzelScherm(main, ctx, vastThema = null) {
  const themaNamen = await gegevens("themas");
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let p, ch, stap, kleur, status = "wacht", score = 1, hintNiveau = 0, verwerkt = false;

  const bord = new Bord(scherm, {
    magZetten: () => (status === "aan_zet" ? kleur : null),
    opZet: (van, naar, promotie, anim) => probeer(van + naar + (promotie || ""), anim),
  });
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein rating"></span></div>
    <div class="berichten"></div>
    <div class="knoppen">
      <button class="knop" data-k="hint">Hint</button>
      <button class="knop" data-k="oplossing">Oplossing</button>
      <button class="knop groen breed" data-k="volgende">Volgende puzzel</button>
<button class="knop breed" data-k="speelverder">Speel verder ▶</button>
      <button class="knop breed" data-k="race" style="display:${vastThema ? "none" : ""}">⚡ Puzzelrace</button>
    </div></div>`);
  scherm.append(paneel);
  const $ = (s) => paneel.querySelector(s);
  const knop = (k) => paneel.querySelector(`[data-k="${k}"]`);
  if (location.search.includes("test")) window.testPuzzel = () => ({ p, stap, status });
  knop("hint").onclick = hint;
  knop("oplossing").onclick = toonOplossing;
  knop("volgende").onclick = nieuw;
  knop("speelverder").onclick = () => speelVerder(ch.fen(), kleur);
  knop("race").onclick = () => { location.hash = "puzzels/race"; };

  function bericht(tekst, klasse = "", nieuwBlok = false) {
    if (nieuwBlok) $(".berichten").innerHTML = "";
    $(".berichten").append(el(`<p class="${klasse}">${esc(tekst)}</p>`));
  }

  function bijwerken() {
    $(".status").textContent = status === "klaar" ? "Klaar" : kleur === "w" ? "Wit aan zet" : "Zwart aan zet";
    $(".status").className = "status " + (status === "klaar" ? "goed" : "");
    $(".rating").textContent = p && p.eigen ? "eigen puzzel" : `jouw rating ${profiel.rating} · puzzel ±${p ? p.rating : "?"}`;
    knop("hint").disabled = status !== "aan_zet";
    knop("oplossing").disabled = status !== "aan_zet";
    knop("volgende").style.display = status === "klaar" ? "" : "none";
    knop("speelverder").style.display = status === "klaar" && !ch.isGameOver() ? "" : "none";
    ctx.titel(vastThema === "focus" ? "Focustraining" : vastThema ? `Puzzels · ${themaNamen[vastThema][0]}` : "Puzzels");
  }

  function doeZet(uci, anim = true) {
    const z = ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    bord.laatste = z;
    speelZet(z, ch.inCheck());
    bord.teken(ch, anim ? z : null);
    return z;
  }

  async function nieuw() {
    status = "wacht";
    const eigen = !vastThema && eigenKlaar()[0];
    if (eigen) {
      p = { eigen, id: "eigen", fen: eigen.fen, zetten: ["", eigen.beste], rating: "eigen", themas: [] };
      ch = new Chess(p.fen);
      kleur = ch.turn();
      bord.orientatie = kleur;
      bord.laatste = null; bord.pijlen = []; bord.hintVeld = null;
      score = 1; hintNiveau = 0; verwerkt = false; stap = 1;
      bord.teken(ch);
      if (eigen.straf) bericht(`★ Uit je online partij: je tegenstander speelde net ${eigen.tegenSan}, een grote fout. Hoe straf je dat af?`, "let-op", true);
      else bericht(`★ Uit je eigen partij: hier speelde je ${eigen.gespeeldSan} (${eigen.label.toLowerCase()}). Wat was beter?`, "let-op", true);
      status = "aan_zet";
      bijwerken();
      return;
    }
    p = await kiesPuzzel(vastThema);
    ch = new Chess(p.fen);
    kleur = ch.turn() === "w" ? "b" : "w";   // de eerste zet is van de tegenstander
    bord.orientatie = kleur;
    bord.laatste = null; bord.pijlen = []; bord.hintVeld = null;
    score = 1; hintNiveau = 0; verwerkt = false; stap = 1;
    bord.teken(ch);
    const naam = p.thema ? ` (oefenen: ${themaNamen[p.thema][0]})` : "";
    bericht(`Jij speelt ${kleur === "w" ? "wit" : "zwart"}. Vind de beste zet!${naam}`, "", true);
    bijwerken();
    await wacht(600);
    doeZet(p.zetten[0]);
    status = "aan_zet";
    bijwerken();
  }

  function klaar(gelukt) {
    status = "klaar";
    if (!verwerkt && p.eigen) {
      verwerkt = true;
      const e = p.eigen;
      if (gelukt && score === 1) {
        e.goed++;
        e.interval = e.interval ? Math.max(2, Math.round(e.interval * 2.5)) : 1;
        bericht(`✔ Goed! Deze puzzel komt over ${e.interval} dag${e.interval > 1 ? "en" : ""} terug.`, "goed");
      } else {
        e.fout++;
        e.interval = 0;
        bericht(`De beste zet was ${e.besteSan}. Deze puzzel komt snel terug.`, "let-op");
      }
      if (e.uitleg) bericht(e.uitleg, "info");
      e.volgende = Date.now() + e.interval * DAG;
      telDag("puzzels");
      bewaar();
    } else if (!verwerkt) {
      verwerkt = true;
      const verschil = verwerk(p, gelukt ? score : 0);
      const teken = verschil >= 0 ? "+" : "";
      if (gelukt) bericht(`✔ Opgelost! Rating ${profiel.rating} (${teken}${verschil}).`, "goed");
      else bericht(`Rating ${profiel.rating} (${teken}${verschil}).`, "klein");
      const namen = p.themas.map((t) => themaNamen[t][0]).join(", ");
      bericht(`Thema: ${namen}.`, "info");
    }
    speel(gelukt ? "goed" : "fout");
    bijwerken();
  }

  async function probeer(uci, anim) {
    if (status !== "aan_zet") return;
    const juist = p.zetten[stap];
    const test = new Chess(ch.fen());
    let mat = false;
    try { test.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); mat = test.isCheckmate(); } catch { return; }
    if (uci === juist || (mat && stap === p.zetten.length - 1)) {
      doeZet(uci, anim);
      bord.flits(uci.slice(2, 4), true);
      bord.hintVeld = null; bord.pijlen = [];
      stap++;
      if (stap >= p.zetten.length) return klaar(true);
      status = "tegenzet";
      bericht("✔ Goed! Ga zo door.", "goed");
      bijwerken();
      await wacht(450);
      doeZet(p.zetten[stap]);
      stap++;
      status = "aan_zet";
      bijwerken();
    } else {
      speel("fout");
      score = 0;
      bord.teken(ch);
      bord.flits(uci.slice(2, 4), false);
      bericht(`✘ ${test.history().pop()} is het niet. Probeer het nog eens (of bekijk de oplossing).`, "fout");
    }
  }

  function hint() {
    const juist = p.zetten[stap];
    hintNiveau++;
    score = Math.min(score, 0.5);
    if (hintNiveau === 1) {
      bord.hintVeld = juist.slice(0, 2);
      bericht("Hint: kijk naar het stuk met de gele rand.", "let-op");
    } else {
      bord.pijlen = [{ van: juist.slice(0, 2), naar: juist.slice(2, 4), kleur: "groen" }];
    }
    bord.teken();
  }

  async function toonOplossing() {
    status = "oplossing";
    bijwerken();
    bericht("De oplossing:", "info");
    if (!p.zetten[0]) stap = Math.max(stap, 1);
    while (stap < p.zetten.length) {
      const u = p.zetten[stap];
      bord.pijlen = [{ van: u.slice(0, 2), naar: u.slice(2, 4), kleur: stap % 2 ? "groen" : PIJL.rood }];
      bord.teken();
      await wacht(700);
      bord.pijlen = [];
      doeZet(u);
      stap++;
      await wacht(400);
    }
    klaar(false);
  }

  await nieuw();
}
