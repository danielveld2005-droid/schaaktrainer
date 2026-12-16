// Openingsboom van je eigen partijen (zoals boom.py op de pc): welke zetten speel jij, en hoe pakt dat uit?
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { el, esc, profiel } from "./opslag.js";

/** [[uci, san, aantal, score%, nauwkeurigheid|null]] na de zetten in `pad`, meest gespeeld eerst (zoals partijverslag.openingsboom). */
export function openingsboom(partijen, kleur, pad) {
  const n = pad.length, per = {};
  for (const p of partijen) {
    if (p.start_fen || p.kleur !== kleur || !p.zetten || p.zetten.length <= n) continue;
    if (pad.some((u, i) => p.zetten[i] !== u)) continue;
    (per[p.zetten[n]] ||= []).push(p);
  }
  const ch = new Chess();
  for (const u of pad) ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const uit = [];
  for (const [u, lijst] of Object.entries(per)) {
    let san;
    try { san = new Chess(ch.fen()).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san; } catch { continue; }
    const w = lijst.filter((p) => p.uitslag === "gewonnen").length, r = lijst.filter((p) => p.uitslag === "remise").length;
    const acc = lijst.map((p) => p.nauwkeurigheid ?? p.analyse?.nauwkeurigheid).filter((x) => x != null);
    uit.push([u, san, lijst.length, Math.round((100 * (w + 0.5 * r)) / lijst.length), acc.length ? Math.round(acc.reduce((a, b) => a + b, 0) / acc.length) : null]);
  }
  return uit.sort((a, b) => b[2] - a[2] || (a[1] < b[1] ? -1 : 1));
}

export function boomScherm(main, ctx) {
  ctx.titel("Mijn openingsboom");
  let kleur = "w", pad = [], metImport = true;
  const kop = el(`<div class="keuzes"><button data-k="w">Jij met wit</button><button data-k="b">Jij met zwart</button><button data-k="imp"></button></div>`);
  main.append(kop);
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  const bord = new Bord(scherm, { magZetten: () => null, opZet: () => {}, opTik: (veld) => {
    const o = opties.find(([u]) => u.slice(0, 2) === veld || u.slice(2, 4) === veld);
    if (o) { pad.push(o[0]); toon(); }
    return true;
  } });
  const paneel = el(`<div class="paneel"><p class="klein pad"></p><h3 class="vraag"></h3><div class="boom-lijst"></div>
    <div class="knoppen"><button class="knop" data-k="terug">◀ Zet terug</button><button class="knop" data-k="begin">Begin</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  let opties = [];

  function toon() {
    const ch = new Chess();
    const san = [];
    for (const [i, u] of pad.entries()) {
      const z = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      san.push((i % 2 === 0 ? `${i / 2 + 1}. ` : "") + z.san);
      bord.laatste = z;
    }
    if (!pad.length) bord.laatste = null;
    opties = openingsboom(profiel.partijen.filter((p) => metImport || !p.import), kleur, pad);
    bord.orientatie = kleur;
    bord.pijlen = opties.slice(0, 3).map(([u], i) => ({ van: u.slice(0, 2), naar: u.slice(2, 4), kleur: i === 0 ? "groen" : "oranje" }));
    bord.teken(ch);
    $(".pad").textContent = san.join(" ") || "Beginstelling";
    $(".vraag").textContent = ch.turn() === kleur ? "Wat jij hier speelde:" : "Wat je tegenstanders hier speelden:";
    const totaal = opties.reduce((a, o) => a + o[2], 0) || 1;
    $(".boom-lijst").innerHTML = opties.length ? opties.slice(0, 9).map(([u, s, n, score, acc]) =>
      `<div class="lijst-item boom-regel" data-u="${u}"><span class="naam"><b>${esc(s)}</b>
        <small class="${score >= 60 ? "goed" : score < 40 ? "fout" : "let-op"}">${n}× · score ${score}%${acc != null ? ` · ${acc}% nauwk.` : ""}</small>
        <span class="boom-balk"><span style="width:${Math.max(3, (100 * n) / totaal)}%"></span></span></span></div>`).join("")
      : `<p class="klein">Hier houden je partijen op.</p>`;
    $(".boom-lijst").querySelectorAll("[data-u]").forEach((r) => (r.onclick = () => { pad.push(r.dataset.u); toon(); }));
    kop.querySelectorAll("button").forEach((b) => b.classList.toggle("aan", b.dataset.k === kleur));
    kop.querySelector('[data-k="imp"]').textContent = metImport ? "Ook import" : "Alleen app";
    $('[data-k="terug"]').disabled = !pad.length;
  }
  kop.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    if (b.dataset.k === "imp") metImport = !metImport; else kleur = b.dataset.k;
    pad = []; toon();
  }));
  $('[data-k="terug"]').onclick = () => { pad.pop(); toon(); };
  $('[data-k="begin"]').onclick = () => { pad = []; toon(); };
  toon();
}
