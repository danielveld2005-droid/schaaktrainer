// Analyse na een partij: elke zet beoordeeld, je grootste fouten met uitleg, en je fouten worden eigen puzzels.
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { cp, engine, winkans } from "./engine.js";
import { bewaar, el, esc, profiel } from "./opslag.js";
import { herkenTactiek, legGevolgUit } from "./uitleg.js";

const DIEPTE = 11;
export const LABEL = {
  "Beste zet": ["★", "goed"], Goed: ["✔", "goed"], Onnauwkeurig: ["?!", "let-op"],
  Fout: ["?", "oranje"], Blunder: ["??", "fout"], "Gemiste kans": ["✗", "info"],
};
const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const nauwkeurigheid = (v) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * v) - 3.1669));

function labelVoor(verlies, zet, beste, kansGemist, voor, na) {
  if (na <= -9000 && voor > -9000) return "Blunder";
  if (kansGemist) return "Gemiste kans";
  if (verlies >= 30) return "Blunder";
  if (verlies >= 18) return "Fout";
  if (verlies >= 9) return "Onnauwkeurig";
  return zet === beste ? "Beste zet" : "Goed";
}

/** Rekent de hele partij door. voortgang(deel) wordt tussendoor aangeroepen. */
export async function analyseer(zetten, kleur, voortgang = () => {}, gestopt = () => false) {
  const ch = new Chess();
  const standen = [];   // per stelling: score vanuit wit, beste zet, info
  for (let i = 0; i <= zetten.length; i++) {
    if (ch.isCheckmate()) standen.push({ cp: ch.turn() === "w" ? -10000 : 10000 });
    else if (ch.isGameOver()) standen.push({ cp: 0 });
    else {
      const info = (await engine.analyse(ch.fen(), { diepte: DIEPTE }))[0];
      const s = cp(info.score);
      standen.push({ cp: ch.turn() === "w" ? s : -s, beste: info.pv[0], info });
    }
    if (gestopt()) return null;
    voortgang((i + 1) / (zetten.length + 1));
    if (i < zetten.length) ch.move(zetVan(zetten[i]));
  }
  const bord = new Chess();
  const res = [];
  for (let i = 0; i < zetten.length; i++) {
    const wie = bord.turn(), teken = wie === "w" ? 1 : -1;
    const voor = standen[i].cp * teken, na = standen[i + 1].cp * teken, beste = standen[i].beste;
    const verlies = zetten[i] === beste ? 0 : Math.max(0, winkans(voor) - winkans(na));
    let kansGemist = false;
    if (i >= 1) {
      const kans = winkans(voor) - winkans(standen[i - 1].cp * teken) >= 20;
      kansGemist = kans && verlies >= 15;
    }
    const fen = bord.fen();
    const z = bord.move(zetVan(zetten[i]));
    const r = { ply: i, san: z.san, uci: zetten[i], kleur: wie, fen, verlies: Math.round(verlies * 10) / 10,
      label: labelVoor(verlies, zetten[i], beste, kansGemist, voor, na), beste: beste || null,
      besteSan: beste ? new Chess(fen).move(zetVan(beste)).san : null, uitleg: "", tactiek: null };
    if (wie === kleur && ["Blunder", "Fout", "Gemiste kans", "Onnauwkeurig"].includes(r.label)) {
      if (r.label === "Gemiste kans" && beste) {
        const t = herkenTactiek(fen, beste);
        r.tactiek = t && t[0];
        r.uitleg = `De tegenstander had net een fout gemaakt. Met ${r.besteSan} had je daarvan kunnen profiteren.` + (t ? " " + t[1] : "");
      } else if (standen[i + 1].info) {
        const inf = standen[i + 1].info;
        [r.uitleg, r.tactiek] = legGevolgUit(bord.fen(), inf.pv, inf.score, kleur);
      }
    }
    res.push(r);
  }
  const mijn = res.filter((r) => r.kleur === kleur);
  const telling = {};
  for (const r of mijn) telling[r.label] = (telling[r.label] || 0) + 1;
  const nauwk = mijn.length ? mijn.reduce((t, r) => t + nauwkeurigheid(r.verlies), 0) / mijn.length : 0;
  return { zetten: res, standen: standen.map((s) => s.cp), nauwkeurigheid: Math.round(nauwk), telling };
}

function maakEigenPuzzels(analyse, kleur) {
  const lijst = (profiel.eigen_puzzels ||= []);
  const bestaand = new Set(lijst.map((p) => p.fen));
  let n = 0;
  for (const r of analyse.zetten) {
    if (r.kleur !== kleur || !["Blunder", "Fout", "Gemiste kans"].includes(r.label) || !r.beste || bestaand.has(r.fen)) continue;
    lijst.push({ fen: r.fen, beste: r.beste, besteSan: r.besteSan, gespeeldSan: r.san, label: r.label,
      tactiek: r.tactiek, uitleg: r.uitleg, volgende: Date.now(), interval: 0, goed: 0, fout: 0 });
    n++;
  }
  return n;
}

// ---------- het scherm ----------
export async function analyseScherm(main, ctx, nr) {
  const partij = profiel.partijen[Number(nr)];
  ctx.titel("Analyse");
  if (!partij) { main.append(el(`<div class="kaart"><p>Deze partij bestaat niet (meer).</p></div>`)); return; }
  ctx.titel("Analyse");
  ctx.extra(`${partij.uitslag} · ${new Date(partij.datum).toLocaleDateString("nl-NL")}`);
  const hier = location.hash;
  const weg = () => location.hash !== hier;
  if (!partij.analyse) {
    const k = el(`<div class="kaart"><h2>Stockfish bekijkt je partij…</h2><div class="balk"><div style="width:0%"></div></div>
      <p class="klein">Dit duurt even (ongeveer een seconde per zet).</p></div>`);
    main.append(k);
    const a = await analyseer(partij.zetten, partij.kleur,
      (d) => { k.querySelector(".balk div").style.width = `${Math.round(d * 100)}%`; }, weg);
    if (!a || weg()) return;
    partij.analyse = a;
    const n = maakEigenPuzzels(a, partij.kleur);
    bewaar();
    k.remove();
    if (n) main.append(el(`<div class="kaart" style="background:var(--knop-actief)"><p style="color:var(--tekst)">★ ${n} van je fouten ${n === 1 ? "is" : "zijn"} nu een eigen puzzel. Die komen vanzelf terug bij Puzzels.</p></div>`));
  }
  toon(main, partij);
}

function toon(main, partij) {
  const a = partij.analyse, kleur = partij.kleur;
  const fouten = a.zetten.filter((r) => r.kleur === kleur && ["Blunder", "Fout", "Gemiste kans"].includes(r.label))
    .sort((x, y) => y.verlies - x.verlies).slice(0, 3);
  const telling = Object.keys(LABEL).filter((l) => a.telling[l])
    .map((l) => `<span class="${LABEL[l][1]}">${LABEL[l][0]} ${a.telling[l]} ${l.toLowerCase()}</span>`).join(" · ");
  const kop = el(`<div class="kaart"><div class="rij"><div><div class="groot-getal">${a.nauwkeurigheid}%</div><div class="klein">nauwkeurigheid</div></div>
    <div style="flex:2" class="klein">${telling}</div></div>
    ${fouten.length ? `<h3>Wat kon beter</h3>` + fouten.map((r) => `<p class="klikbaar" data-ply="${r.ply}">
      <b>${Math.floor(r.ply / 2) + 1}${r.kleur === "w" ? "." : "..."} ${esc(r.san)}</b> <span class="${LABEL[r.label][1]}">${r.label.toLowerCase()}</span> → beter ${esc(r.besteSan)}</p>`).join("")
      : `<p class="goed">Geen fouten of blunders. Knap!</p>`}</div>`);
  main.append(kop);
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  const bord = new Bord(scherm, { magZetten: () => null, opZet: () => {} });
  bord.orientatie = kleur;
  const paneel = el(`<div class="paneel"><div class="berichten"></div>
    <div class="knoppen"><button class="knop" data-k="-1">◀ Vorige</button><button class="knop" data-k="1">Volgende ▶</button></div>
    <p class="zetten"></p></div>`);
  scherm.append(paneel);
  let ply = a.zetten.length;   // aantal gespeelde zetten in de getoonde stelling

  function ga(n) {
    ply = Math.max(0, Math.min(a.zetten.length, n));
    const ch = new Chess();
    for (let i = 0; i < ply; i++) ch.move(zetVan(a.zetten[i].uci));
    const r = a.zetten[ply - 1];
    bord.laatste = r ? { from: r.uci.slice(0, 2), to: r.uci.slice(2, 4) } : null;
    bord.pijlen = r && r.beste && r.beste !== r.uci && r.label !== "Goed" ? [{ van: r.beste.slice(0, 2), naar: r.beste.slice(2, 4), kleur: "groen" }] : [];
    bord.teken(ch);
    const b = paneel.querySelector(".berichten");
    if (!r) b.innerHTML = `<p class="klein">Beginstelling. Tik op Volgende of op een zet.</p>`;
    else {
      const [t, k] = LABEL[r.label];
      b.innerHTML = `<p><b>${Math.floor(r.ply / 2) + 1}${r.kleur === "w" ? "." : "..."} ${esc(r.san)}</b> <span class="${k}">${t} ${r.label}</span></p>` +
        (r.besteSan && r.beste !== r.uci && r.label !== "Goed" && r.label !== "Beste zet" ? `<p class="goed">Beter was ${esc(r.besteSan)} (groene pijl).</p>` : "") +
        (r.uitleg ? `<p class="info">${esc(r.uitleg)}</p>` : "");
    }
    const z = paneel.querySelector(".zetten");
    z.innerHTML = a.zetten.map((x, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : "") +
      `<span class="klikbaar ${x.kleur === kleur && LABEL[x.label][1] !== "goed" ? LABEL[x.label][1] : ""}" data-ply="${i + 1}"
        style="${i + 1 === ply ? "background:var(--kaart-hover);border-radius:4px;padding:0 3px" : ""}">${esc(x.san)}${x.kleur === kleur && !["Goed", "Beste zet"].includes(x.label) ? LABEL[x.label][0] : ""}</span>`).join(" ");
    z.querySelectorAll("[data-ply]").forEach((s) => (s.onclick = () => ga(Number(s.dataset.ply))));
  }
  paneel.querySelector('[data-k="-1"]').onclick = () => ga(ply - 1);
  paneel.querySelector('[data-k="1"]').onclick = () => ga(ply + 1);
  kop.querySelectorAll("[data-ply]").forEach((p) => (p.onclick = () => { ga(Number(p.dataset.ply) + 1); scherm.scrollIntoView({ behavior: "smooth" }); }));
  ga(fouten.length ? fouten[0].ply + 1 : ply);
}
