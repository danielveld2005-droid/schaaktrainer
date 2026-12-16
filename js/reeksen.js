// Lesreeksen naast de tactieklessen (zoals reeksen.py op de pc): matpatronen, strategie en openingsvallen.
// Data: data/reeksen.json. Voortgang: profiel.lessen["reeks:<id>"] (wordt meegesynchroniseerd).
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { speel, speelZet } from "./geluid.js";
import { bewaar, el, esc, gegevens, profiel, speelVerder, telWeek } from "./opslag.js";

export const REEKSEN = [["tactiek", "Tactiek"], ["matpatronen", "Matpatronen"], ["strategie", "Strategie"], ["vallen", "Vallen"]];
const UITLEG = {
  matpatronen: "Klassieke matpatronen: herken ze, dan zie je mat veel sneller.",
  strategie: "Wat doe je als er geen tactiek is? Plannen voor stukken en pionnen.",
  vallen: "Bekende vallen in de opening: zet ze zelf, en leer ze te voorkomen.",
};
const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const pijl = (u, kleur = "groen") => ({ van: u.slice(0, 2), naar: u.slice(2, 4), kleur });

export function tabs(actief, ga) {
  const t = el(`<div class="keuzes reeks-tabs">${REEKSEN.map(([k, n]) => `<button data-t="${k}" class="${k === actief ? "aan" : ""}">${n}</button>`).join("")}</div>`);
  t.querySelectorAll("button").forEach((b) => (b.onclick = () => ga(b.dataset.t === "tactiek" ? "lessen" : `reeks/${b.dataset.t}`)));
  return t;
}

function voortgang(id) {
  const v = profiel.lessen?.[`reeks:${id}`];
  if (!v) return "";
  return v.van ? `✔ ${v.score}/${v.van}` : "✔";
}

function bewaarVoortgang(id, score, van) {
  const lessen = (profiel.lessen ||= {});
  const oud = typeof lessen[`reeks:${id}`] === "object" ? lessen[`reeks:${id}`] : {};
  const nieuw = { ...oud, gezien: true };
  if (score != null && score >= (oud.score ?? -1)) Object.assign(nieuw, { score, van });
  lessen[`reeks:${id}`] = nieuw;
  bewaar();
}

export async function reeksMenu(main, ctx, ga, soort) {
  ctx.titel("Lessen");
  const data = await gegevens("reeksen");
  main.append(tabs(soort, ga));
  main.append(el(`<div class="kaart"><p>${esc(UITLEG[soort] || "")}</p></div>`));
  for (const les of data[soort] || []) {
    const sub = soort === "vallen" ? `Jij: ${les.kleur === "w" ? "wit" : "zwart"} · ${les.san.slice(0, 6).join(" ")} …` : les.uitleg;
    const item = el(`<div class="lijst-item"><span class="naam">${esc(les.titel)}<small>${esc(sub.length > 90 ? sub.slice(0, 88) + "…" : sub)}</small></span>
      <span class="klein goed">${voortgang(les.id)}</span></div>`);
    item.onclick = () => ga(`reeksles/${soort}.${les.id}`);
    main.append(item);
  }
}

export async function reeksLes(main, ctx, ga, sleutel) {
  const [soort, id] = sleutel.split(".");
  const les = ((await gegevens("reeksen"))[soort] || []).find((l) => l.id === id);
  if (!les) return;
  ctx.titel(les.titel);
  if (soort === "vallen") return valScherm(main, les);
  const uitleg = el(`<div class="kaart"><h2>${esc(les.titel)}</h2><p>${esc(les.uitleg)}</p></div>`);
  main.append(uitleg);
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ch, ik, status = "speler", modus = "voorbeeld", nr = 0, oplossing = [], goede = null, fout = false, score = 0;
  const items = soort === "matpatronen" ? les.puzzels : les.oefen || [];
  const bord = new Bord(scherm, {
    magZetten: () => (status === "speler" ? ik : null),
    opZet: (van, naar, promo) => zet(van + naar + (promo || "")),
  });
  const paneel = el(`<div class="paneel"><div class="info-regel"><span class="status"></span><span class="klein stand"></span></div>
    <div class="berichten"></div>
    <div class="knoppen"><button class="knop" data-k="hint">Hint</button><button class="knop groen" data-k="verder">Oefenen</button>
    <button class="knop breed" data-k="speelverder">Speel verder ▶</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  const melding = (html, erbij = false) => { $(".berichten").innerHTML = (erbij ? $(".berichten").innerHTML : "") + html; };

  function toonVoorbeeld() {
    modus = "voorbeeld";
    const vb = les.voorbeelden[nr % les.voorbeelden.length];
    ch = new Chess(vb.fen); ik = ch.turn();
    oplossing = [vb.uci]; goede = null; status = "speler";
    bord.orientatie = ik; bord.laatste = null; bord.pijlen = []; bord.hintVeld = null;
    bord.teken(ch);
    melding(`<p class="info">Voorbeeld${les.voorbeelden.length > 1 ? ` ${nr % les.voorbeelden.length + 1}/${les.voorbeelden.length}` : ""}: jij speelt ${ik === "w" ? "wit" : "zwart"}. Wat is de beste zet?</p>`);
    bijwerken();
  }

  function oefen() {
    if (modus === "voorbeeld") { modus = "oefen"; nr = 0; score = 0; uitleg.querySelector("p").classList.add("klein"); }
    else nr++;
    if (nr >= items.length) {
      bewaarVoortgang(les.id, score, items.length);
      if (soort === "matpatronen") telWeek("denken");
      melding(`<p class="let-op"><b>Klaar: ${score}/${items.length} in één keer goed.</b></p>`);
      status = "klaar"; modus = "einde";
      bijwerken();
      return;
    }
    fout = false;
    const it = items[nr];
    if (soort === "matpatronen") {
      ch = new Chess(it[1]);
      const z = it[2].split(" ");
      bord.laatste = ch.move(zetVan(z[0]));
      oplossing = z.slice(1); goede = null;
    } else {
      ch = new Chess(it.fen);
      const beste = it.zetten[0][2];
      goede = it.zetten.filter(([, , c]) => beste - c <= 40);
      oplossing = [it.zetten[0][0]];
      bord.laatste = null;
    }
    ik = ch.turn(); status = "speler";
    bord.orientatie = ik; bord.pijlen = []; bord.hintVeld = null;
    bord.teken(ch);
    melding(`<p class="info">${nr + 1}/${items.length} · jij speelt ${ik === "w" ? "wit" : "zwart"}. ${soort === "matpatronen" ? "Zet mat met dit patroon!" : "Zoek de zet die past bij de les."}</p>`);
    bijwerken();
  }

  function zet(uci) {
    if (status !== "speler") return;
    const test = new Chess(ch.fen());
    let z;
    try { z = test.move(zetVan(uci)); } catch { return; }
    const juist = oplossing[0];
    const goed = uci.slice(0, 4) === juist.slice(0, 4) || test.isCheckmate() || (goede && goede.some(([u]) => u.slice(0, 4) === uci.slice(0, 4)));
    if (!goed) {
      speel("fout"); fout = true;
      bord.hintVeld = juist.slice(0, 2); bord.teken(ch);
      melding(`<p class="fout">✘ ${esc(z.san)} is het niet. Kijk naar het stuk met de gele rand.</p>`, true);
      return;
    }
    const echt = ch.move(zetVan(uci));
    speelZet(echt, ch.inCheck());
    bord.laatste = echt; bord.hintVeld = null; bord.pijlen = [];
    oplossing.shift();
    if (ch.isCheckmate() || !oplossing.length || goede || modus === "voorbeeld") return klaar(true, `✔ ${esc(echt.san)}${ch.isCheckmate() ? " is mat!" : ", goed!"}`);
    const antwoord = ch.move(zetVan(oplossing.shift()));
    bord.laatste = antwoord;
    bord.teken(ch, antwoord);
    if (!oplossing.length) return klaar(true, `✔ ${esc(echt.san)}, goed!`);
    melding(`<p class="goed">✔ ${esc(echt.san)}. De tegenstander speelt ${esc(antwoord.san)}. En nu?</p>`, true);
  }

  function klaar(goed, tekst) {
    status = "klaar";
    if (goed) speel("goed");
    if (modus === "voorbeeld") {
      bewaarVoortgang(les.id);
      melding(`<p class="goed">${tekst}</p><p>${esc(les.voorbeelden[nr % les.voorbeelden.length].uitleg)}</p>`, true);
    } else {
      if (goed && !fout) score++;
      let extra = "";
      if (goede && goed) { const andere = goede.filter(([u]) => u !== bord.laatste?.lan).map(([, s]) => s); if (andere.length) extra = `<p class="klein">Ook goed: ${esc(andere.join(", "))}.</p>`; }
      melding(`<p class="${goed ? "goed" : "let-op"}">${tekst}</p>${extra}`, true);
      if (nr + 1 >= items.length) { oefen(); return; }
    }
    bord.teken(ch);
    bijwerken();
  }

  function hint() {
    if (status !== "speler") return;
    if (bord.hintVeld) {
      bord.pijlen = [pijl(oplossing[0])];
      fout = true;
      const san = new Chess(ch.fen()).move(zetVan(oplossing[0])).san;
      klaar(false, `De zet is ${esc(san)} (groene pijl).`);
    } else { bord.hintVeld = oplossing[0].slice(0, 2); fout = true; bord.teken(ch); }
  }

  function bijwerken() {
    $(".status").textContent = modus === "voorbeeld" ? "Voorbeeld" : modus === "einde" ? "Klaar" : `Oefenen ${nr + 1}/${items.length}`;
    $(".stand").textContent = modus === "voorbeeld" ? "" : `${score} goed`;
    $('[data-k="hint"]').disabled = status !== "speler";
    const v = $('[data-k="verder"]');
    v.textContent = modus === "voorbeeld" ? (items.length ? "Oefenen" : "Terug") : modus === "einde" ? "Nog een keer" : "Volgende";
    v.style.display = modus === "voorbeeld" || status === "klaar" ? "" : "none";
    $('[data-k="speelverder"]').style.display = status === "klaar" && modus !== "einde" && !ch.isGameOver() ? "" : "none";
  }
  $('[data-k="speelverder"]').onclick = () => speelVerder(ch.fen(), ik);
  $('[data-k="hint"]').onclick = hint;
  $('[data-k="verder"]').onclick = () => {
    if (modus === "voorbeeld" && !items.length) return ga(`reeks/${soort}`);
    if (modus === "einde") { modus = "voorbeeld"; nr = -1; }
    oefen();
  };
  toonVoorbeeld();
}

function valScherm(main, val) {
  const ik = val.kleur;
  main.append(el(`<div class="kaart"><p>Jij speelt ${ik === "w" ? "wit" : "zwart"} en zet de val. De computer speelt de zetten van het slachtoffer.</p></div>`));
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ch, zetten, fouten, status;
  const bord = new Bord(scherm, {
    magZetten: () => (status === "speler" ? ik : null),
    opZet: (van, naar, promo) => zet(van + naar + (promo || "")),
  });
  bord.orientatie = ik;
  const paneel = el(`<div class="paneel"><p class="zetten klein"></p><div class="berichten"></div>
    <div class="knoppen"><button class="knop" data-k="tip">Welke zet?</button><button class="knop groen" data-k="opnieuw">Nog een keer</button>
    <button class="knop breed" data-k="speelverder">Speel verder ▶</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);

  function start() {
    ch = new Chess(); zetten = [...val.zetten]; fouten = 0; status = "speler";
    bord.laatste = null; bord.pijlen = []; bord.hintVeld = null;
    $(".berichten").innerHTML = `<p class="info">Jij begint. Weet je de eerste zet van deze val niet? Tik op "Welke zet?".</p>`;
    computer();
  }
  function computer() {
    while (zetten.length && ch.turn() !== ik) bord.laatste = ch.move(zetVan(zetten.shift()));
    bord.teken(ch);
    $(".zetten").textContent = val.san.slice(0, ch.history().length).join(" ");
    if (!zetten.length) return klaar();
    bijwerken();
  }
  function zet(uci) {
    if (status !== "speler") return;
    const juist = zetten[0];
    if (uci.slice(0, 4) !== juist.slice(0, 4)) {
      let san = uci;
      try { san = new Chess(ch.fen()).move(zetVan(uci)).san; } catch { return; }
      fouten++; speel("fout");
      bord.hintVeld = juist.slice(0, 2); bord.teken(ch);
      $(".berichten").innerHTML = `<p class="fout">✘ ${esc(san)} hoort niet bij deze val. Kijk naar het stuk met de gele rand.</p>`;
      return;
    }
    const echt = ch.move(zetVan(zetten.shift()));
    speelZet(echt, ch.inCheck());
    bord.laatste = echt; bord.hintVeld = null; bord.pijlen = [];
    $(".berichten").innerHTML = `<p class="goed">✔ ${esc(echt.san)}</p>`;
    setTimeout(computer, 350);
    bord.teken(ch, echt);
    status = "wacht";
    setTimeout(() => { if (status === "wacht") status = "speler"; bijwerken(); }, 360);
  }
  function klaar() {
    status = "klaar";
    speel("einde");
    $(".berichten").innerHTML = `<p class="goed">✔ De val is dichtgeklapt!${fouten ? "" : " Zonder fouten."}</p><p>${esc(val.uitleg)}</p><p class="info">${esc(val.voorkom)}</p>`;
    bewaarVoortgang(val.id, fouten ? 0 : 1, 1);
    if (!fouten) telWeek("val");
    bijwerken();
  }
  function bijwerken() {
    $('[data-k="tip"]').style.display = status === "klaar" ? "none" : "";
    $('[data-k="opnieuw"]').style.display = status === "klaar" ? "" : "none";
    $('[data-k="speelverder"]').style.display = status === "klaar" && !ch.isGameOver() ? "" : "none";
  }
  $('[data-k="speelverder"]').onclick = () => speelVerder(ch.fen(), ik);
  $('[data-k="tip"]').onclick = () => { if (status === "speler") { bord.pijlen = [pijl(zetten[0])]; fouten++; bord.teken(ch); } };
  $('[data-k="opnieuw"]').onclick = start;
  start();
}
