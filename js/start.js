// Startscherm: dagtraining met de volgende stap, je reeks, en snel naar alles toe.
import { teHerhalen } from "./cursus.js";
import { DAGDOEL, dagGehaald, dagInfo, el, esc, gegevens, profiel, reeks } from "./opslag.js";
import { eigenKlaar, zwaksteThema } from "./puzzels.js";
import { controleer } from "./prestaties.js";

export async function volgendeStap() {
  const dag = dagInfo();
  const nogPuzzels = DAGDOEL.puzzels - (dag.puzzels || 0);
  const lijnen = (await teHerhalen()).length;
  const eigen = eigenKlaar().length;
  if (eigen) return [`${eigen} eigen ${eigen === 1 ? "fout" : "fouten"} herhalen`, "puzzels"];
  if (nogPuzzels > 0) return [`Nog ${nogPuzzels} puzzel${nogPuzzels === 1 ? "" : "s"}`, "puzzels"];
  if (lijnen) return [`${lijnen} openings${lijnen === 1 ? "lijn" : "lijnen"} herhalen`, "openingen/herhalen"];
  if ((dag.partijen || 0) < DAGDOEL.partijen) return ["Een partij met de coach", "spelen"];
  return [null, "puzzels"];
}

export async function startScherm(main, ctx, ga) {
  ctx.titel("Schaaktrainer");
  const dag = dagInfo();
  const [stap, doel] = await volgendeStap();
  const gehaald = dagGehaald(dag);
  const n = reeks();
  const themas = await gegevens("themas");
  const zwak = zwaksteThema();
  const balk = (g, d) => `<div class="balk"><div style="width:${Math.min(100, (100 * g) / d)}%"></div></div>`;
  const s = el(`<div>
    <div class="kaart klikbaar dag">
      <div class="rij" style="align-items:flex-start">
        <div><h2>Dagtraining</h2>
          <p class="${gehaald ? "goed" : "info"}" style="font-weight:600">${gehaald ? "✔ Doel gehaald! Morgen weer." : "▶ " + esc(stap)}</p></div>
        <div style="flex:none;text-align:right"><span class="groot-getal ${n ? "let-op" : "klein"}">${n}</span>
          <div class="klein">dag${n === 1 ? "" : "en"} op rij</div></div>
      </div>
      <p>Puzzels ${Math.min(dag.puzzels || 0, DAGDOEL.puzzels)}/${DAGDOEL.puzzels}</p>${balk(dag.puzzels || 0, DAGDOEL.puzzels)}
      <p>Partij ${Math.min(dag.partijen || 0, DAGDOEL.partijen)}/${DAGDOEL.partijen}</p>${balk(dag.partijen || 0, DAGDOEL.partijen)}
    </div>
    ${profiel.lopend ? `<div class="kaart klikbaar verder" style="background:var(--knop-actief)"><h2>▶ Verder met je partij</h2>
      <p style="color:var(--tekst)">${profiel.lopend.zetten.length} zetten gespeeld tegen ${esc(profiel.lopend.naam)}.</p></div>` : ""}
    <div class="kaart"><div class="rij">
      <div><div class="klein">Puzzelrating</div><div class="groot-getal">${profiel.rating}</div></div>
      <div><div class="klein">Puzzels</div><div class="groot-getal">${profiel.gespeeld}</div></div>
      <div><div class="klein">Partijen</div><div class="groot-getal">${profiel.partijen.length}</div></div>
    </div>${zwak ? `<p>Zwakste thema: <b>${esc(themas[zwak][0])}</b> — dat komt vaker terug in je puzzels.</p>` : ""}</div>
    <div class="kaart klikbaar" data-ga="puzzels"><h2>♟ Puzzels</h2><p>Tactiek trainen, aangepast aan jouw zwakke punten.</p></div>
    <div class="kaart klikbaar" data-ga="spelen"><h2>♛ Spelen met coach</h2><p>De coach waarschuwt voor fouten en dreigingen.</p></div>
    <div class="kaart klikbaar" data-ga="openingen"><h2>♝ Openingscursus</h2><p>Van beginner tot gevorderd, met uitleg bij elke zet.</p></div>
    <div class="kaart klikbaar" data-ga="lessen"><h2>♟ Tactieklessen</h2><p>Wat is een vork, penning of spies? Uitleg + puzzels.</p></div>
    <div class="kaart klikbaar" data-ga="eindspel"><h2>♜ Eindspel</h2><p>Mat zetten met dame of toren, pionnen promoveren.</p></div>
    <div class="kaart klikbaar" data-ga="puzzels/race"><h2>⚡ Puzzelrace</h2><p>Zoveel mogelijk puzzels in 3 minuten.${profiel.snel?.race ? ` Record: ${profiel.snel.race}.` : ""}</p></div>
    <div class="kaart klikbaar" data-ga="snel/coord"><h2>⊕ Coördinaten</h2><p>Vind zoveel mogelijk velden in 30 seconden.${profiel.snel?.coord_wit ? ` Record: ${profiel.snel.coord_wit}.` : ""}</p></div>
    <div class="kaart klikbaar" data-ga="snel/zicht"><h2>◉ Bordzicht</h2><p>Kijk 5 seconden, beantwoord dan een vraag uit je hoofd.${profiel.snel?.zicht ? ` Record: ${profiel.snel.zicht}/10.` : ""}</p></div>
  </div>`);
  main.append(s);
  s.querySelector(".dag").onclick = () => ga(doel);
  const verder = s.querySelector(".verder");
  if (verder) verder.onclick = () => ga("spelen");
  s.querySelectorAll("[data-ga]").forEach((k) => (k.onclick = () => ga(k.dataset.ga)));
  controleer();
}
