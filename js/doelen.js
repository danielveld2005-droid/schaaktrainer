// Niveaus per onderdeel, persoonlijke doelen en het jaaroverzicht (zelfde regels als doelen.py op de pc).
import { bewaar, confetti, el, esc, melding, profiel, reeks } from "./opslag.js";

export const NIVEAU_NAMEN = ["Starter", "Brons", "Zilver", "Goud", "Platina", "Meester"];
const MEDAILLE = ["#7d766d", "#c48452", "#babec6", "#e2ba3c", "#78c8d2", "#c878e6"];
const som = (lijst) => lijst.reduce((a, b) => a + b, 0);

export function dagVan(p) {
  if (p.dag) return p.dag;
  if (typeof p.datum === "number") { const d = new Date(p.datum); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  return null;
}
export function partijniveau(n = 5) {
  const l = profiel.partijen.filter((p) => p.geschat).map((p) => p.geschat).slice(-n);
  return l.length ? Math.round(som(l) / l.length) : null;
}
const lijnenGeleerd = () => som(Object.values(profiel.cursus || {}).flatMap((c) => Object.values(c).map((i) => (i?.goed_op_rij >= 2 ? 1 : 0))));
const eindspelGehaald = () => Object.values(profiel.eindspel || {}).filter((r) => r.gelukt).length;
const lessenGedaan = () => Object.entries(profiel.lessen || {}).filter(([k, v]) => v && !k.startsWith("uitdaging:")).length;
const denkrondes = () => som(Object.entries(profiel.snel || {}).filter(([k, v]) => k.endsWith("_gespeeld") && typeof v === "number").map(([, v]) => v));
const trainingsdagen = () => Object.values(profiel.dagen || {}).filter((d) => d.puzzels || d.partijen).length;
const gewonnen = () => profiel.partijen.filter((p) => p.uitslag === "gewonnen").length;

export const ONDERDELEN = [
  ["tactiek", "Tactiek", "puzzels", () => profiel.rating || 0, [800, 1000, 1200, 1400, 1600], "puzzelrating"],
  ["partijen", "Partijen", "coach", () => partijniveau() || 0, [700, 900, 1100, 1300, 1500], "geschat niveau"],
  ["openingen", "Openingen", "openingen", lijnenGeleerd, [5, 15, 30, 60, 100], "lijnen geleerd"],
  ["eindspel", "Eindspel", "eindspel", eindspelGehaald, [2, 4, 6, 8, 11], "lessen gehaald"],
  ["lessen", "Lessen", "tactiek", lessenGedaan, [3, 8, 15, 25, 35], "lessen gedaan"],
  ["denken", "Denken & snel", "denken", denkrondes, [3, 10, 25, 50, 100], "rondes"],
  ["trouw", "Volhouden", "profiel", trainingsdagen, [3, 10, 30, 60, 120], "dagen getraind"],
];

export function niveaus() {
  return ONDERDELEN.map(([sleutel, naam, modus, f, drempels, eenheid]) => {
    const waarde = f();
    const niveau = drempels.filter((d) => waarde >= d).length;
    const vorige = niveau ? drempels[niveau - 1] : 0, volgende = niveau < drempels.length ? drempels[niveau] : null;
    const deel = volgende == null ? 1 : Math.max(0, Math.min(1, (waarde - vorige) / (volgende - vorige)));
    return { sleutel, naam, modus, waarde, niveau, niveauNaam: NIVEAU_NAMEN[niveau], volgende, deel, eenheid };
  });
}

// ---------- persoonlijke doelen ----------
export const SOORTEN = {
  rating: ["Puzzelrating halen", () => profiel.rating || 0, 100, 25],
  partijniveau: ["Geschat partijniveau halen", () => partijniveau() || 0, 100, 25],
  puzzels: ["Puzzels maken", () => profiel.gespeeld || 0, 100, 25],
  winst: ["Partijen winnen", gewonnen, 5, 1],
  lijnen: ["Openingslijnen leren", lijnenGeleerd, 10, 5],
  reeks: ["Dagen op rij trainen", () => reeks(), 7, 1],
};

export function doelTekst(d) {
  const naam = SOORTEN[d.soort][0];
  if (d.soort === "rating" || d.soort === "partijniveau") return `${naam}: ${d.doel}`;
  if (d.soort === "reeks") return `${d.doel} dagen op rij trainen`;
  return `${naam}: ${d.doel - d.start} erbij`;
}

export function voorstel(soort) {
  const [, f, stap] = SOORTEN[soort];
  const nu = f();
  if (soort === "reeks") return [0, Math.max(stap, nu + 3)];
  if (soort === "partijniveau" && !nu) return [0, 800];
  return [nu, nu + stap];
}

export function nieuwDoel(soort, doel) {
  const [start] = voorstel(soort);
  const d = { id: `d${Date.now() % 1e10}${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`, soort, doel: Math.round(doel), start, gemaakt: Math.floor(Date.now() / 1000) };
  (profiel.doelen ||= []).push(d);
  return d;
}

export function doelen() {
  const uit = [];
  for (const d of profiel.doelen || []) {
    if (d.weg) continue;
    let nu = SOORTEN[d.soort][1]();
    if (d.soort === "reeks") { nu = Math.max(nu, d.beste || 0); d.beste = nu; }
    const deel = d.doel <= d.start ? 1 : Math.max(0, Math.min(1, (nu - d.start) / (d.doel - d.start)));
    if (deel >= 1 && !d.gehaald) {
      const n = new Date();
      d.gehaald = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
      profiel.doel_feest = doelTekst(d);
    }
    uit.push({ ...d, nu, deel, tekst: doelTekst(d) });
  }
  return uit;
}

export function verwijderDoel(id) {
  const d = (profiel.doelen || []).find((x) => x.id === id);
  if (d) d.weg = true;   // niet echt weg: dan blijft hij ook na een sync verwijderd
}

/** Feestje als er net een doel gehaald is (aangeroepen op het startscherm). */
export function checkDoelen() {
  doelen();
  if (profiel.doel_feest) {
    melding(`✓ Doel gehaald: ${profiel.doel_feest}`);
    confetti();
    delete profiel.doel_feest;
    bewaar();
  }
}

// ---------- jaaroverzicht ----------
export const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

export function jaarOverzicht(jaar = new Date().getFullYear()) {
  jaar = String(jaar);
  const dagen = Object.entries(profiel.dagen || {}).filter(([d]) => d.startsWith(jaar));
  const partijen = profiel.partijen.filter((p) => (dagVan(p) || "").startsWith(jaar));
  const perMaand = Array(12).fill(0);
  for (const [d, v] of dagen) perMaand[+d.slice(5, 7) - 1] += (v.puzzels || 0) + 3 * (v.partijen || 0);
  const getraind = dagen.filter(([, v]) => v.puzzels || v.partijen).map(([d]) => d).sort();
  let langste = 0, huidig = 0, vorige = null;
  for (const d of getraind) {
    const t = new Date(d + "T12:00:00").getTime();
    huidig = vorige && Math.round((t - vorige) / 864e5) === 1 ? huidig + 1 : 1;
    langste = Math.max(langste, huidig);
    vorige = t;
  }
  const ratings = (profiel.geschiedenis || []).filter((g) => g.tijd && g.rating &&
    String(new Date(g.tijd > 1e11 ? g.tijd : g.tijd * 1000).getFullYear()) === jaar).map((g) => g.rating);
  const acc = partijen.map((p) => p.nauwkeurigheid).filter((x) => x != null);
  const openingen = {};
  for (const p of partijen) if (p.opening) openingen[p.opening] = (openingen[p.opening] || 0) + 1;
  const besteMaand = perMaand.some((x) => x) ? perMaand.indexOf(Math.max(...perMaand)) : null;
  return {
    jaar, puzzels: som(dagen.map(([, v]) => v.puzzels || 0)), partijen: partijen.length,
    gewonnen: partijen.filter((p) => p.uitslag === "gewonnen").length,
    dagen: getraind.length, langsteReeks: langste,
    besteRating: ratings.length ? Math.max(...ratings) : null,
    nauwkeurigheid: acc.length ? Math.round(som(acc) / acc.length) : null,
    opening: Object.keys(openingen).sort((a, b) => openingen[b] - openingen[a])[0] || null,
    besteMaand: besteMaand != null ? MAANDEN[besteMaand] : null, perMaand,
    uitdagingen: Object.entries(profiel.lessen || {}).filter(([k, v]) => v && k.startsWith(`uitdaging:${jaar}`)).length,
    doelen: (profiel.doelen || []).filter((d) => (d.gehaald || "").startsWith(jaar)).length,
  };
}

// ---------- schermen ----------
export function doelenScherm(main, ctx, ga) {
  ctx.titel("Niveaus & doelen");
  const s = el(`<div>
    <div class="kaart"><div class="rij"><h2>Mijn doelen</h2><button class="knop klein-knop" data-k="nieuw">+ Nieuw doel</button></div>
      <div class="doelen"></div></div>
    <div class="kaart nieuw-doel" hidden><h2>Nieuw doel</h2><div class="keuzes" data-g="soort"></div>
      <div class="teller"><button class="knop" data-k="min">−</button><b class="getal"></b><button class="knop" data-k="plus">+</button></div>
      <p class="klein uitleg"></p><button class="knop groen" data-k="opslaan">Doel opslaan</button></div>
    <div class="kaart"><h2>Jouw niveau per onderdeel</h2><div class="niveaus"></div></div>
    <button class="knop breed" data-k="jaar">Jaaroverzicht</button></div>`);
  main.append(s);
  const $ = (q) => s.querySelector(q);
  let soort = "rating", [start, doel] = voorstel(soort);

  function tekenDoelen() {
    const lijst = doelen();
    const actief = lijst.filter((d) => !d.gehaald), klaar = lijst.filter((d) => d.gehaald).slice(-3);
    $(".doelen").innerHTML = lijst.length ? [...actief, ...klaar].map((d) => `<div class="doel ${d.gehaald ? "af" : ""}">
      <div class="rij"><b>${d.gehaald ? "✓ " : ""}${esc(d.tekst)}</b><button class="weg" data-id="${d.id}" aria-label="Verwijder">✕</button></div>
      <div class="rij"><div class="balk"><div style="width:${Math.round(d.deel * 100)}%"></div></div>
      <span class="klein">${d.gehaald ? `gehaald ${d.gehaald.slice(8, 10)}-${d.gehaald.slice(5, 7)}` : `${d.nu} / ${d.doel}`}</span></div></div>`).join("")
      : `<p class="klein">Nog geen doelen. Kies er een: dan zie je hier hoe ver je bent.</p>`;
    s.querySelectorAll(".weg").forEach((b) => (b.onclick = () => { verwijderDoel(b.dataset.id); bewaar(); tekenDoelen(); }));
  }
  function tekenNieuw() {
    const g = $('[data-g="soort"]');
    g.innerHTML = "";
    for (const [k, [naam]] of Object.entries(SOORTEN)) {
      const b = el(`<button class="${k === soort ? "aan" : ""}">${esc(naam)}</button>`);
      b.onclick = () => { soort = k; [start, doel] = voorstel(k); tekenNieuw(); };
      g.append(b);
    }
    $(".getal").textContent = doel;
    $(".uitleg").textContent = `${doelTekst({ soort, doel, start })} · nu: ${SOORTEN[soort][1]()}`;
  }
  const stap = (r) => { doel = Math.max(start + SOORTEN[soort][3], doel + r * SOORTEN[soort][3]); tekenNieuw(); };
  $('[data-k="nieuw"]').onclick = () => { $(".nieuw-doel").hidden = !$(".nieuw-doel").hidden; tekenNieuw(); };
  $('[data-k="min"]').onclick = () => stap(-1);
  $('[data-k="plus"]').onclick = () => stap(1);
  $('[data-k="opslaan"]').onclick = () => { nieuwDoel(soort, doel); bewaar(); $(".nieuw-doel").hidden = true; tekenDoelen(); };
  $('[data-k="jaar"]').onclick = () => ga("jaar");
  $(".niveaus").innerHTML = niveaus().map((n) => `<div class="niveau">
    <span class="medaille" style="background:${MEDAILLE[n.niveau]}">${n.niveau}</span>
    <div><div class="rij"><b>${esc(n.naam)}</b><span class="klein" style="color:${n.niveau ? MEDAILLE[n.niveau] : ""}">${n.niveauNaam}</span></div>
    <div class="balk m-${n.modus}"><div style="width:${Math.max(3, Math.round(n.deel * 100))}%"></div></div>
    <small>${n.waarde} ${n.eenheid}${n.volgende != null ? ` · ${NIVEAU_NAMEN[n.niveau + 1]} bij ${n.volgende}` : " · hoogste niveau!"}</small></div></div>`).join("");
  tekenDoelen();
}

export function jaarScherm(main, ctx) {
  let jaar = new Date().getFullYear();
  const s = el(`<div></div>`);
  main.append(s);
  function teken() {
    const j = jaarOverzicht(jaar);
    ctx.titel(`Schaakjaar ${j.jaar}`);
    const max = Math.max(1, ...j.perMaand);
    const tegels = [[j.puzzels, "puzzels gemaakt"], [j.partijen, `partijen (${j.gewonnen} gewonnen)`], [j.dagen, "dagen getraind"],
      [j.langsteReeks, "langste reeks (dagen)"], [j.besteRating ?? "–", "hoogste puzzelrating"],
      [j.nauwkeurigheid != null ? `${j.nauwkeurigheid}%` : "–", "gem. nauwkeurigheid"], [j.uitdagingen, "weekuitdagingen"], [j.doelen, "doelen gehaald"]];
    s.innerHTML = `<div class="keuzes"><button data-d="-1">◀ ${jaar - 1}</button><button class="aan">${jaar}</button><button data-d="1">${jaar + 1} ▶</button></div>
      <div class="jaar-tegels">${tegels.map(([g, l]) => `<div class="kaart"><b>${g}</b><small>${esc(l)}</small></div>`).join("")}</div>
      <div class="kaart"><h3>Training per maand</h3><div class="maanden">${j.perMaand.map((w, i) => `<div><span style="height:${Math.round((100 * w) / max)}%"></span><small>${MAANDEN[i]}</small></div>`).join("")}</div>
      ${j.besteMaand ? `<p class="klein">Je drukste maand: ${j.besteMaand}.${j.opening ? ` Meest gespeelde opening: ${esc(j.opening)}.` : ""}</p>` : ""}</div>`;
    s.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { jaar += +b.dataset.d; teken(); }));
  }
  teken();
}
