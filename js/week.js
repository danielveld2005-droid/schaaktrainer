// Weekoverzicht: wat je deze week deed (pc en telefoon samen), wat goed ging en waar je op kunt letten.
// Zelfde regels als weekoverzicht.py op de pc. Verschijnt vanzelf op zondag (of later voor de vorige week).
import { bewaar, dagGehaald, el, esc, gegevens, profiel, vandaag } from "./opslag.js";
import { zwaksteThemas } from "./puzzels.js";
import { maandVergelijking, patronen } from "./zetanalyse.js";

const DAGNAMEN = ["ma", "di", "wo", "do", "vr", "za", "zo"];

function maandagVan(d) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

function weekNaam(maandag) {   // ISO-week, zoals op de pc ("2026-W51")
  const d = new Date(Date.UTC(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + 3));
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function bereken(maandag) {
  const dagen = [...Array(7)].map((_, i) => new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + i));
  const perDag = dagen.map((d) => profiel.dagen[vandaag(d)] || {});
  const begin = maandag.getTime(), eind = begin + 7 * 86400000;
  const hist = profiel.geschiedenis.filter((g) => g.tijd >= begin && g.tijd < eind);
  const metRating = hist.filter((g) => g.rating !== undefined);
  const ervoor = profiel.geschiedenis.filter((g) => g.tijd < begin && g.rating !== undefined);
  const ratingBegin = ervoor.length ? ervoor.at(-1).rating : metRating.length ? metRating[0].rating : profiel.rating;
  const ratingEind = metRating.length ? metRating.at(-1).rating : ratingBegin;
  const partijen = profiel.partijen.filter((p) => p.datum >= begin && p.datum < eind);
  const nauwk = partijen.map((p) => p.analyse?.nauwkeurigheid ?? p.nauwkeurigheid).filter((x) => x != null);
  return {
    maandag, week: weekNaam(maandag),
    dagen: dagen.map((d, i) => ({ naam: DAGNAMEN[i], gehaald: dagGehaald(perDag[i]), actief: !!(perDag[i].puzzels || perDag[i].partijen) })),
    puzzels: perDag.reduce((s, d) => s + (d.puzzels || 0), 0),
    partijen: perDag.reduce((s, d) => s + (d.partijen || 0), 0),
    goed: hist.length ? Math.round((100 * hist.filter((g) => g.score >= 1).length) / hist.length) : null,
    ratingBegin, ratingEind,
    gewonnen: partijen.filter((p) => p.uitslag === "gewonnen").length,
    nauwkeurigheid: nauwk.length ? Math.round(nauwk.reduce((a, b) => a + b, 0) / nauwk.length) : null,
    gehaald: perDag.filter(dagGehaald).length,
    zwakst: zwaksteThemas(),
  };
}

/** Welke week vandaag vanzelf getoond moet worden (een maandag), of null. */
export function welkeWeek() {
  const nu = new Date();
  const maandag = maandagVan(nu);
  const kandidaat = nu.getDay() === 0 ? maandag : new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() - 7);
  if ((profiel.week_gezien || "") >= weekNaam(kandidaat)) return null;
  const w = bereken(kandidaat);
  return w.puzzels || w.partijen ? kandidaat : null;
}

function tips(w, themaNamen) {
  const goed = [], letop = [];
  const verschil = w.ratingEind - w.ratingBegin;
  if (verschil > 0) goed.push(`Je puzzelrating steeg met ${verschil} punten.`);
  else if (verschil < -20) letop.push(`Je puzzelrating zakte ${-verschil} punten: neem meer tijd per puzzel.`);
  const voorbij = Math.max(1, Math.min(7, Math.floor((Date.now() - w.maandag.getTime()) / 86400000) + 1));
  if (w.gehaald && w.gehaald >= voorbij - 1) goed.push(`Je haalde je dagdoel ${w.gehaald} van de ${voorbij} dagen.`);
  else if (voorbij >= 3 && w.gehaald < voorbij / 2) letop.push(`Dagdoel ${w.gehaald} van de ${voorbij} dagen gehaald: probeer elke dag even te spelen.`);
  if (w.goed !== null && w.goed >= 70) goed.push(`${w.goed}% van je puzzels in één keer goed.`);
  if (!w.partijen) letop.push("Geen partijen gespeeld: in een echte partij leer je het meest.");
  else if (w.nauwkeurigheid !== null) (w.nauwkeurigheid >= 75 ? goed : letop).push(`Gemiddelde nauwkeurigheid in je partijen: ${w.nauwkeurigheid}%.`);
  if (w.zwakst.length) letop.push(`Zwakste thema's: ${w.zwakst.map((t) => themaNamen[t]?.[0] || t).join(", ")}. Doe de focustraining!`);
  const pat = patronen(profiel).map(([t]) => t).filter((t) => !t.includes("Goed bezig"));
  if (pat.length) letop.push(pat[0]);
  return [goed, letop];
}

export async function weekScherm(main, ctx, ga, maandagTekst) {
  const themaNamen = await gegevens("themas");
  let maandag = maandagTekst ? new Date(maandagTekst + "T00:00") : maandagVan(new Date());
  ctx.titel("Weekoverzicht");
  const s = el(`<div></div>`);
  main.append(s);

  const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
  const mnaam = (m) => MAANDEN[Number(m.slice(5)) - 1];
  let maand = false;
  function toonMaand() {
    const [a, b, regels] = maandVergelijking(profiel);
    const tegel = (kop, x, y, e = "") => `<div><div class="klein">${kop}</div><div class="groot-getal">${x ?? "–"}${x != null ? e : ""}</div>
      <div class="klein">vorige maand: ${y ?? "–"}${y != null ? e : ""}</div></div>`;
    s.innerHTML = `
      <div class="kaart"><div class="rij"><h2>${mnaam(a.maand)}</h2><span class="klein">naast ${mnaam(b.maand)} · pc en telefoon samen</span></div>
        <div class="week-tegels">${tegel("Puzzels", a.puzzels, b.puzzels)}${tegel("Partijen", a.partijen, b.partijen)}
          ${tegel("Nauwkeurigheid", a.nauwkeurigheid, b.nauwkeurigheid, "%")}${tegel("Geschat niveau", a.geschat, b.geschat)}</div></div>
      <div class="kaart"><h2>Wat veranderde er?</h2>${regels.length ? regels.map(([t, beter]) =>
        `<p><b class="${beter ? "goed" : beter === false ? "oranje" : "klein"}">${beter ? "▲" : beter === false ? "▼" : "="}</b> ${esc(t)}</p>`).join("")
        : "<p class='klein'>Nog te weinig gegevens om te vergelijken. Kom volgende maand terug!</p>"}</div>
      <div class="knoppen"><button class="knop breed" data-k="week">◀ Terug naar de week</button></div>`;
    s.querySelector('[data-k="week"]').onclick = () => { maand = false; toon(); };
  }

  function toon() {
    if (maand) return toonMaand();
    const w = bereken(maandag);
    if ((profiel.week_gezien || "") < w.week) { profiel.week_gezien = w.week; bewaar(); }
    const zondag = new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + 6);
    const verschil = w.ratingEind - w.ratingBegin;
    const [goed, letop] = tips(w, themaNamen);
    const volgendeKan = new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + 7) <= new Date();
    s.innerHTML = `
      <div class="kaart"><div class="rij"><h2>${maandag.getDate()}-${maandag.getMonth() + 1} t/m ${zondag.getDate()}-${zondag.getMonth() + 1}</h2>
        <span class="klein">pc en telefoon samen</span></div>
        <div class="week-tegels">
          <div><div class="klein">Puzzels</div><div class="groot-getal">${w.puzzels}</div><div class="klein">${w.goed !== null ? w.goed + "% in één keer goed" : "nog geen"}</div></div>
          <div><div class="klein">Rating</div><div class="groot-getal ${verschil > 0 ? "goed" : verschil < 0 ? "fout" : ""}">${w.ratingEind}</div><div class="klein">${verschil >= 0 ? "+" : ""}${verschil} deze week</div></div>
          <div><div class="klein">Partijen</div><div class="groot-getal">${w.partijen}</div><div class="klein">${w.gewonnen} gewonnen</div></div>
          <div><div class="klein">Dagdoel</div><div class="groot-getal">${w.gehaald}/7</div>
            <div class="week-dagen">${w.dagen.map((d) => `<span class="${d.gehaald ? "gehaald" : d.actief ? "actief" : ""}" title="${d.naam}"></span>`).join("")}</div></div>
        </div></div>
      <div class="kaart"><h2 class="goed">Wat ging goed</h2>${goed.length ? goed.map((x) => `<p>• ${esc(x)}</p>`).join("") : "<p class='klein'>—</p>"}</div>
      <div class="kaart"><h2 class="let-op">Hier kun je op letten</h2>${letop.length ? letop.map((x) => `<p>• ${esc(x)}</p>`).join("") : "<p class='klein'>—</p>"}</div>
      <div class="knoppen">
        <button class="knop" data-k="vorige">◀ Vorige week</button>
        <button class="knop" data-k="volgende" ${volgendeKan ? "" : "disabled"}>Volgende ▶</button>
        ${w.zwakst.length ? `<button class="knop groen breed" data-k="focus">Focustraining</button>` : ""}
        <button class="knop breed" data-k="maand">Vergelijk deze maand met de vorige</button>
      </div>`;
    s.querySelector('[data-k="maand"]').onclick = () => { maand = true; toon(); };
    s.querySelector('[data-k="vorige"]').onclick = () => { maandag = new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() - 7); toon(); };
    s.querySelector('[data-k="volgende"]').onclick = () => { if (volgendeKan) { maandag = new Date(maandag.getFullYear(), maandag.getMonth(), maandag.getDate() + 7); toon(); } };
    const f = s.querySelector('[data-k="focus"]');
    if (f) f.onclick = () => ga("puzzels/focus");
  }
  toon();
}
