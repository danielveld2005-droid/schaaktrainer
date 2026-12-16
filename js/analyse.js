// Analyse na een partij: elke zet met cijfer, label en uitleg, de beste lijn om na te spelen,
// zelf een betere zet zoeken, en de coach in 3 punten. De rekenregels staan in zetanalyse.js.
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { cp, engine, winkans } from "./engine.js";
import { speel } from "./geluid.js";
import { bewaar, el, esc, profiel, telWeek } from "./opslag.js";
import { beschrijfZet, zin } from "./waarom.js";
import { DENKFOUTEN, FOUTEN, LABEL, analyseer, cijferVan, coachSamenvatting, foutenInfo, geschatteRating, grootsteFout,
  kantelpunten, openingsVerslag, patronen, tijdVerslag, zetNummer } from "./zetanalyse.js";
import { herspeelSpel, herspeelToevoegen, startOpdracht } from "./opdracht.js";

export { LABEL, analyseer };
const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const cijferKlasse = (c) => (c >= 85 ? "goed" : c >= 55 ? "let-op" : c >= 30 ? "oranje" : "fout");

function maakEigenPuzzels(analyse, kleur, ookStraf = false) {
  const lijst = (profiel.eigen_puzzels ||= []);
  const bestaand = new Set(lijst.map((p) => p.fen));
  let n = 0;
  // geïmporteerde partijen: ook de grote fouten van je tegenstander ("hoe straf je dit af?"), max 3 (zoals de pc)
  if (ookStraf) {
    let s = 0;
    for (let i = 0; i + 1 < analyse.zetten.length && s < 3; i++) {
      const r = analyse.zetten[i], v = analyse.zetten[i + 1];
      if (r.kleur === kleur || !["Blunder", "Fout"].includes(r.label) || !v.beste || ["Blunder", "Fout", "Gemiste kans"].includes(v.label) || bestaand.has(v.fen)) continue;
      lijst.push({ fen: v.fen, beste: v.beste, besteSan: v.besteSan, gespeeldSan: v.san, label: "Straf", straf: true, tegenSan: r.san,
        tactiek: v.tactiek, uitleg: v.uitleg, volgende: Date.now(), interval: 0, goed: 0, fout: 0 });
      bestaand.add(v.fen); n++; s++;
    }
  }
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
  ctx.extra(`${partij.uitslag} · ${new Date(partij.datum).toLocaleDateString("nl-NL")}`);
  const hier = location.hash;
  const weg = () => location.hash !== hier;
  let n = 0;
  if (partij.analyse?.versie !== 2) {
    const k = el(`<div class="kaart"><h2>Stockfish bekijkt je partij…</h2><div class="balk"><div style="width:0%"></div></div>
      <p class="klein">Per stelling worden de 3 beste zetten uitgerekend: ongeveer 1 à 2 seconden per zet.</p></div>`);
    main.append(k);
    const a = await analyseer(partij.zetten, partij.kleur,
      (d) => { k.querySelector(".balk div").style.width = `${Math.round(d * 100)}%`; }, weg, undefined, partij.start_fen);
    if (!a || weg()) return;
    const eerste = !partij.analyse;
    partij.analyse = a;
    partij.nauwkeurigheid = a.nauwkeurigheid;
    tijdVerslag(a, partij.kleur, partij.denktijd);
    partij.fouten_info = foutenInfo(a, partij.kleur);
    partij.cijfers = a.zetten.map((r) => (r.kleur === partij.kleur ? r.cijfer : null));
    partij.geschat = geschatteRating(a, partij.kleur);
    if (eerste) {
      const mijn = a.zetten.filter((r) => r.kleur === partij.kleur);
      if (!partij.import && mijn.length >= 15 && !mijn.some((r) => r.label === "Blunder")) telWeek("schoon");
      n = maakEigenPuzzels(a, partij.kleur, !!partij.import);
      const g = grootsteFout(a, partij.kleur);
      if (g) herspeelToevoegen(g.fen, partij.kleur, g.cpVoor * (partij.kleur === "w" ? 1 : -1), g.san, g.besteSan,
        new Date(partij.datum).toLocaleDateString("nl-NL"));
      if (!partij.start_fen) await openingsVerslag(partij.zetten, partij.kleur, profiel, a, true);
    }
    bewaar();
    k.remove();
  }
  await toon(main, partij, n);
}

async function toon(main, partij, nieuwePuzzels) {
  const a = partij.analyse, kleur = partij.kleur;
  const tijd = tijdVerslag(a, kleur, partij.denktijd);
  const opening = partij.start_fen ? { regels: [] } : await openingsVerslag(partij.zetten, kleur, profiel, a, false);
  const coach = coachSamenvatting(a, kleur, opening, tijd);
  const telling = Object.keys(LABEL).filter((l) => a.telling[l])
    .map((l) => `<span class="${LABEL[l][1]}">${LABEL[l][0]} ${a.telling[l]}</span>`).join(" · ");
  const icoon = { goed: ["✓", "goed"], werk: ["▲", "oranje"], oefen: ["▶", "info"] };
  const kop = el(`<div class="kaart">
    <div class="rij"><div><div class="groot-getal">${a.nauwkeurigheid}%</div><div class="klein">nauwkeurigheid</div></div>
      <div style="flex:2" class="klein">${telling}</div></div>
    ${nieuwePuzzels ? `<p class="let-op">★ ${nieuwePuzzels} van je fouten ${nieuwePuzzels === 1 ? "is" : "zijn"} nu een eigen puzzel.</p>` : ""}
    <div class="deze-partij"></div>
    ${coach.length ? `<h3 style="color:var(--hoofd)">De coach</h3>` + coach.map(([s, t, actie], i) =>
      `<p class="${actie ? "klikbaar" : ""}" data-coach="${i}"><span class="${icoon[s][1]}"><b>${icoon[s][0]}</b></span> ${esc(t)}</p>`).join("") : ""}
    ${opening.regels.length ? `<h3 style="color:#4f97d6">Opening</h3>` + opening.regels.map((t) => `<p>${esc(t)}</p>`).join("") : ""}
    ${tijd.regels.length ? `<h3 style="color:#3aa898">Tijd</h3>` + tijd.regels.map((t) => `<p>${esc(t)}</p>`).join("") : ""}
  </div>`);
  main.append(kop);

  // ---------- deze partij: niveau, kantelpunten, opnieuw spelen, wat dacht je? ----------
  const geschat = partij.geschat ?? geschatteRating(a, kleur), kantel = kantelpunten(a, kleur), grootste = grootsteFout(a, kleur);
  function tekenDezePartij() {
    const d = kop.querySelector(".deze-partij");
    if (!geschat && !kantel.length && !grootste) return;
    d.innerHTML = `<h3 style="color:#b07fd6">Deze partij</h3>
      ${geschat ? `<p>Je speelde deze partij op ongeveer <b>±${geschat}</b> <span class="klein">(geschat uit je gemiddelde verlies per zet)</span>.</p>` : ""}
      ${kantel.map(([p, t, voorJou]) => `<p class="klikbaar ${voorJou ? "info" : "oranje"}" data-ply="${p}">${voorJou ? "◇" : "◆"} ${esc(t)}</p>`).join("")}
      ${grootste ? `<button class="knop groen breed" data-herspeel>▶ Speel je grootste fout (${zetNummer(grootste)} ${esc(grootste.san)}) opnieuw</button>
        <p class="klein">Houd de stelling 8 zetten vast tegen een sterke computer. Lukt het, dan komt hij later terug om te herhalen.</p>` : ""}
      ${grootste ? (partij.denkfout ? `<p class="klein">Wat dacht je bij ${esc(grootste.san)}: "${DENKFOUTEN[partij.denkfout][0]}". Dat telt mee in je patronen.</p>`
        : `<p>Wat dacht je bij <b>${zetNummer(grootste)} ${esc(grootste.san)}</b>?</p><div class="denkfouten">${Object.entries(DENKFOUTEN)
          .map(([k, [t]]) => `<button class="knop" data-denk="${k}">${t}</button>`).join("")}</div>`) : ""}`;
    d.querySelectorAll("[data-ply]").forEach((x) => (x.onclick = () => { ga(Number(x.dataset.ply) + 1); scherm.scrollIntoView({ behavior: "smooth" }); }));
    d.querySelectorAll("[data-denk]").forEach((x) => (x.onclick = () => { partij.denkfout = x.dataset.denk; bewaar(); tekenDezePartij(); }));
    const hk = d.querySelector("[data-herspeel]");
    if (hk) hk.onclick = () => {
      const h = herspeelToevoegen(grootste.fen, kleur, grootste.cpVoor * (kleur === "w" ? 1 : -1), grootste.san, grootste.besteSan)
        || profiel.herspelen.find((x) => x.fen === grootste.fen);
      bewaar();
      startOpdracht(herspeelSpel(h));
    };
  }

  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let modus = "partij";          // partij | lijn | probeer
  let variant = null, probeer = null;
  const bord = new Bord(scherm, {
    magZetten: () => (modus === "probeer" && probeer.status === "aan_zet" ? kleur : null),
    opZet: (van, naar, promo) => probeerZet(van + naar + (promo || "")),
  });
  bord.orientatie = kleur;
  const paneel = el(`<div class="paneel"><div class="berichten"></div>
    <div class="knoppen stap"><button class="knop" data-k="-1">◀ Vorige</button><button class="knop" data-k="1">Volgende ▶</button></div>
    <div class="knoppen extra"></div>
    <p class="zetten"></p></div>`);
  scherm.append(paneel);
  const berichten = paneel.querySelector(".berichten"), extra = paneel.querySelector(".extra");
  let ply = a.zetten.length;

  const chNa = (n, lijst = a.zetten.map((r) => r.uci)) => {
    const ch = new Chess(partij.start_fen || undefined);
    for (let i = 0; i < n; i++) ch.move(zetVan(lijst[i]));
    return ch;
  };
  const pijl = (u, k = "groen") => ({ van: u.slice(0, 2), naar: u.slice(2, 4), kleur: k });

  function knoppen(lijst) {
    extra.innerHTML = "";
    for (const [tekst, actie, klas] of lijst) {
      const b = el(`<button class="knop ${klas || ""}">${tekst}</button>`);
      b.onclick = actie;
      extra.append(b);
    }
  }

  function ga(n) {
    modus = "partij"; variant = probeer = null;
    ply = Math.max(0, Math.min(a.zetten.length, n));
    const ch = chNa(ply);
    const r = a.zetten[ply - 1];
    bord.laatste = r ? { from: r.uci.slice(0, 2), to: r.uci.slice(2, 4) } : null;
    bord.pijlen = r && r.beste && FOUTEN.includes(r.label) ? [pijl(r.beste)] : [];
    bord.teken(ch);
    if (!r) {
      berichten.innerHTML = `<p class="klein">Beginstelling. Tik op Volgende of op een zet.</p>`;
      knoppen([]);
    } else {
      const [t, k] = LABEL[r.label];
      const wie = r.kleur === kleur ? "Jij" : "Tegenstander";
      berichten.innerHTML = `<div class="zet-kop"><b>${zetNummer(r)} ${esc(r.san)}</b><span class="label-plaatje ${k}">${t} ${r.label}</span></div>
        <div class="cijfer"><span class="klein">${wie} · cijfer</span> <b class="${cijferKlasse(r.cijfer)}">${r.cijfer}</b>
          <div class="balk"><div class="${cijferKlasse(r.cijfer)}-balk" style="width:${Math.max(3, r.cijfer)}%"></div></div></div>
        ${r.denktijd != null ? `<p class="klein">Bedenktijd: ${Math.round(r.denktijd)} s</p>` : ""}
        ${(r.regels.length ? r.regels : r.uitleg ? [r.uitleg] : []).map((x) => `<p>• ${esc(x)}</p>`).join("")}
        <div class="alternatieven"><span class="klein">Beste:</span>${r.alternatieven.map(([san, c, u]) =>
          `<button class="${u === r.uci ? "eigen" : ""}" data-alt="${u}"><span class="${cijferKlasse(c)}">${esc(san)} ${c}</span></button>`).join("")}</div>`;
      berichten.querySelectorAll("[data-alt]").forEach((b) => (b.onclick = () => { bord.pijlen = [pijl(b.dataset.alt)]; bord.teken(); }));
      const lijst = [];
      if (r.besteLijn.length) lijst.push(["▶ Beste lijn", () => startLijn(r)]);
      if (r.kleur === kleur && FOUTEN.includes(r.label)) lijst.push(["✎ Probeer zelf", () => startProbeer(r), "groen"]);
      knoppen(lijst);
    }
    tekenZetten();
  }

  function tekenZetten() {
    const z = paneel.querySelector(".zetten");
    z.innerHTML = a.zetten.map((x, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : "") +
      `<span class="klikbaar ${!["Goed", "Beste zet"].includes(x.label) ? LABEL[x.label][1] : ""}" data-ply="${i + 1}"
        style="${i + 1 === ply ? "background:var(--kaart-hover);border-radius:4px;padding:0 3px" : ""}">${esc(x.san)}${!["Goed", "Beste zet"].includes(x.label) ? LABEL[x.label][0] : ""}${x.kleur === kleur ? `<sub class="${cijferKlasse(x.cijfer)}">${x.cijfer}</sub>` : ""}</span>`).join(" ");
    z.querySelectorAll("[data-ply]").forEach((s) => (s.onclick = () => ga(Number(s.dataset.ply))));
  }

  // ---------- de beste lijn naspelen ----------
  function startLijn(r, lijn = r.besteLijn, titel = `Beste lijn in plaats van ${zetNummer(r)} ${r.san}`) {
    modus = "lijn";
    variant = { basis: r.ply, lijn, i: 0, titel };
    toonLijn();
  }
  function toonLijn() {
    const v = variant;
    const basis = chNa(v.basis);
    const ch = new Chess(basis.fen());
    const sans = [];
    for (const u of v.lijn) { try { sans.push(ch.move(zetVan(u)).san); } catch { break; } }
    const nu = new Chess(basis.fen());
    for (let i = 0; i < v.i; i++) nu.move(zetVan(v.lijn[i]));
    bord.laatste = v.i ? { from: v.lijn[v.i - 1].slice(0, 2), to: v.lijn[v.i - 1].slice(2, 4) } : null;
    bord.pijlen = v.i < sans.length ? [pijl(v.lijn[v.i])] : [];
    bord.teken(nu);
    berichten.innerHTML = `<p class="goed"><b>${esc(v.titel)}</b></p><div class="lijn">${sans.map((s, i) =>
      `<button class="${i + 1 === v.i ? "aan" : ""}" data-i="${i + 1}">${esc(s)}</button>`).join("")}</div>
      <p class="klein">${v.i < sans.length ? "Stap met ◀ ▶ door de lijn. De groene pijl is de volgende zet." : "Einde van de lijn."}</p>`;
    berichten.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { v.i = Number(b.dataset.i); toonLijn(); }));
    knoppen([["Terug naar de partij", () => ga(ply)]]);
  }

  // ---------- zelf een betere zet zoeken ----------
  function startProbeer(r) {
    modus = "probeer";
    probeer = { r, status: "aan_zet", regels: [] };
    toonProbeer();
  }
  function toonProbeer() {
    const ch = chNa(probeer.r.ply);
    if (probeer.zet) ch.move(zetVan(probeer.zet));
    bord.laatste = probeer.zet ? { from: probeer.zet.slice(0, 2), to: probeer.zet.slice(2, 4) } : null;
    bord.pijlen = [];
    bord.teken(ch);
    berichten.innerHTML = `<p style="color:var(--hoofd)"><b>Probeer zelf</b></p>
      <p>In de partij speelde je ${esc(probeer.r.san)} (cijfer ${probeer.r.cijfer}). Vind jij iets beters? Doe een zet op het bord.</p>
      ${probeer.regels.map(([t, k]) => `<p class="${k}">${esc(t)}</p>`).join("")}`;
    knoppen([["Opnieuw", () => { probeer.zet = null; probeer.status = "aan_zet"; toonProbeer(); }],
      ["Toon oplossing", () => startLijn(probeer.r, probeer.r.besteLijn, `Oplossing: ${probeer.r.besteSan}`)],
      ["Terug naar de partij", () => ga(ply)]]);
  }
  async function probeerZet(uci) {
    if (modus !== "probeer" || probeer.status !== "aan_zet") return;
    const r = probeer.r, fen = r.fen;
    let san;
    try { san = new Chess(fen).move(zetVan(uci)).san; } catch { return; }
    probeer.zet = uci;
    probeer.status = "rekenen";
    let c = uci === r.uci ? r.cijfer : r.alternatieven.find((x) => x[2] === uci)?.[1];
    if (c === undefined) {
      probeer.regels = [[`${san}: even rekenen…`, "klein"]];
      toonProbeer();
      const voor = r.cpVoor * (kleur === "w" ? 1 : -1);
      const [info] = await engine.analyse(fen, { diepte: 11, zetten: [uci] });
      if (modus !== "probeer" || probeer.zet !== uci) return;
      c = cijferVan(Math.max(0, winkans(voor) - winkans(cp(info.score))));
    }
    const red = beschrijfZet(fen, uci, 2);
    if (c >= 90) {
      probeer.regels = [[`✔ ${san}: cijfer ${c}. Goed gevonden!${red.length ? ` Hij ${zin(red)}.` : ""}`, "goed"]];
      speel("goed");
    } else if (uci === r.uci) probeer.regels = [[`✘ ${san} speelde je ook in de partij (cijfer ${c}). Zoek iets anders.`, "fout"]];
    else if (c > r.cijfer + 10) probeer.regels = [[`~ ${san}: cijfer ${c}. Beter dan in de partij, maar er is nog iets sterkers.`, "let-op"]];
    else probeer.regels = [[`✘ ${san}: cijfer ${c}. Niet beter dan je partijzet.`, "fout"]];
    if (c < 90) speel("fout");
    probeer.status = "klaar";
    toonProbeer();
  }

  paneel.querySelector('[data-k="-1"]').onclick = () => (modus === "lijn" ? (variant.i = Math.max(0, variant.i - 1), toonLijn()) : modus === "partij" && ga(ply - 1));
  paneel.querySelector('[data-k="1"]').onclick = () => (modus === "lijn" ? (variant.i = Math.min(variant.lijn.length, variant.i + 1), toonLijn()) : modus === "partij" && ga(ply + 1));
  tekenDezePartij();
  kop.querySelectorAll("[data-coach]").forEach((p) => {
    const actie = coach[Number(p.dataset.coach)][2];
    if (!actie) return;
    p.onclick = () => {
      if (actie.thema) location.hash = `puzzels/${actie.thema}`;
      else if (actie.route) location.hash = actie.route;
      else {
        ga(actie.ply + 1);
        if (actie.probeer) startProbeer(a.zetten[actie.ply]);
        scherm.scrollIntoView({ behavior: "smooth" });
      }
    };
  });
  const eerste = a.zetten.filter((r) => r.kleur === kleur && ["Blunder", "Fout", "Gemiste kans"].includes(r.label))
    .sort((x, y) => y.verlies - x.verlies)[0];
  ga(eerste ? eerste.ply + 1 : ply);
}

export { patronen };
