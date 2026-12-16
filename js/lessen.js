// Tactieklessen: uitleg + een voorbeeld om zelf te proberen, daarna puzzels over precies dat thema.
import { tabs } from "./reeksen.js";
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { speel, speelZet } from "./geluid.js";
import { bewaar, el, esc, gegevens, profiel } from "./opslag.js";

export async function lessenMenu(main, ctx, ga) {
  ctx.titel("Lessen");
  const lessen = await gegevens("lessen");
  main.append(tabs("tactiek", ga));
  // aanraders: de thema's waar je het zwakst in bent
  const score = (t) => profiel.themas[t]?.pogingen ? profiel.themas[t].rating : profiel.rating + 1;
  const zwak = new Set(lessen.map((l) => l.thema).sort((a, b) => score(a) - score(b)).slice(0, 3)
    .filter((t) => profiel.themas[t]?.pogingen));
  main.append(el(`<div class="kaart"><p>Leer een tactiek: eerst uitleg met een voorbeeld, daarna puzzels over dat thema.
    ${zwak.size ? "De lessen met ★ raadt de coach aan: daar ben je nu het zwakst in." : ""}</p></div>`));
  for (const les of lessen) {
    const info = profiel.themas[les.thema];
    const item = el(`<div class="lijst-item"><span class="naam ${zwak.has(les.thema) ? "let-op" : ""}">${zwak.has(les.thema) ? "★ " : ""}${esc(les.titel)}
      <small>${info?.pogingen ? `jouw rating ${info.rating} · ${info.goed}/${info.pogingen} goed` : "nog niet geoefend"}</small></span>
      <span class="klein">${profiel.lessen?.[les.thema] ? "✔" : ""}</span></div>`);
    item.onclick = () => ga(`lessen/${les.thema}`);
    main.append(item);
  }
}

export async function lesScherm(main, ctx, thema, ga) {
  const les = (await gegevens("lessen")).find((l) => l.thema === thema);
  if (!les) return;
  ctx.titel(les.titel);
  (profiel.lessen ||= {})[thema] = true;
  bewaar();
  const vb = les.voorbeelden[0];
  const ch = new Chess(vb.fen);
  let klaar = false, pogingen = 0;
  main.append(el(`<div class="kaart"><h2>${esc(les.titel)}</h2><p>${esc(les.uitleg)}</p></div>`));
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  const ik = ch.turn();
  const bord = new Bord(scherm, {
    magZetten: () => (klaar ? null : ik),
    opZet: (van, naar, promo) => probeer(van + naar + (promo || "")),
  });
  bord.orientatie = ik;
  const paneel = el(`<div class="paneel"><div class="berichten"><p class="info">Probeer het zelf: ${ik === "w" ? "wit" : "zwart"} aan zet. Wat is de beste zet?</p></div>
    <div class="knoppen"><button class="knop" data-k="hint">Hint</button><button class="knop groen" data-k="puzzels">Oefen met puzzels</button></div></div>`);
  scherm.append(paneel);
  const b = paneel.querySelector(".berichten");
  paneel.querySelector('[data-k="hint"]').onclick = () => {
    if (klaar) return;
    bord.hintVeld = vb.uci.slice(0, 2);
    if (++pogingen >= 2) bord.pijlen = [{ van: vb.uci.slice(0, 2), naar: vb.uci.slice(2, 4), kleur: "groen" }];
    bord.teken();
  };
  paneel.querySelector('[data-k="puzzels"]').onclick = () => ga(`puzzels/${thema}`);
  bord.teken(ch);

  function probeer(uci) {
    const test = new Chess(ch.fen());
    let z;
    try { z = test.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return; }
    if (uci.slice(0, 4) === vb.uci.slice(0, 4) || test.isCheckmate()) {
      const echt = ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      klaar = true;
      bord.laatste = echt; bord.pijlen = []; bord.hintVeld = null;
      speelZet(echt, ch.inCheck());
      bord.teken(ch, echt);
      speel("goed");
      b.innerHTML = `<p class="goed">✔ ${esc(echt.san)}! ${esc(vb.uitleg)}</p><p class="info">Nu de puzzels: tik op "Oefen met puzzels".</p>`;
    } else {
      speel("fout");
      pogingen++;
      bord.teken(ch);
      b.innerHTML = `<p class="fout">✘ ${esc(z.san)} is het niet. Kijk nog eens goed (of gebruik de hint).</p>`;
    }
  }
}
