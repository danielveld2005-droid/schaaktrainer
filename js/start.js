// Startscherm: dagtraining met de volgende stap, je reeks, en snel naar alles toe.
import { teHerhalen } from "./cursus.js";
import { DAGDOEL, bewaar, confetti, dagGehaald, dagInfo, el, esc, gegevens, melding, profiel, reeks, weekUitdaging } from "./opslag.js";
import { eigenKlaar, zwaksteThema } from "./puzzels.js";
import { controleer } from "./prestaties.js";
import { weekRoute, weekplan } from "./weekplan.js";
import { heeftToken } from "./sync.js";
import { herspelenKlaar } from "./opdracht.js";
import { checkDoelen } from "./doelen.js";

export async function volgendeStap() {
  const dag = dagInfo();
  const nogPuzzels = DAGDOEL.puzzels - (dag.puzzels || 0);
  const lijnen = (await teHerhalen()).length;
  const eigen = eigenKlaar().length;
  if (eigen) return [`${eigen} eigen ${eigen === 1 ? "fout" : "fouten"} herhalen`, "puzzels"];
  if (herspelenKlaar().length && !(dag.herspeeld > 0)) return ["Kritieke stelling opnieuw spelen", "spelen/herspeel"];
  if (nogPuzzels > 0) return [`Nog ${nogPuzzels} puzzel${nogPuzzels === 1 ? "" : "s"}`, "puzzels"];
  if (lijnen) return [`${lijnen} openings${lijnen === 1 ? "lijn" : "lijnen"} herhalen`, "openingen/herhalen"];
  if ((dag.partijen || 0) < DAGDOEL.partijen) return ["Een partij met de coach", "spelen"];
  const open = (await weekplan()).taken.find((t) => t.gedaan < t.doel);
  if (open) return [open.kort, weekRoute(open.sleutel)];
  return [null, "puzzels"];
}

const MODI = [
  ["puzzels", "puzzels", "Puzzels", "Tactiek, extra gericht op je zwakke thema's.", "n"],
  ["coach", "spelen", "Coach", "Spelen met uitleg bij fouten en dreigingen.", "q"],
  ["openingen", "openingen", "Openingen", "Cursus van beginner tot gevorderd.", "b"],
  ["tactiek", "lessen", "Lessen", "Tactiek, matpatronen, strategie en openingsvallen.", "p"],
  ["eindspel", "eindspel", "Eindspel", "Mat zetten en pionnen promoveren.", "r"],
  ["snel", "puzzels/race", "Puzzelrace", "Zoveel mogelijk puzzels in 3 minuten.", "⚡"],
  ["snel", "snel/coord", "Coördinaten", "Vind zoveel mogelijk velden in 30 seconden.", "⊕"],
  ["snel", "snel/zicht", "Bordzicht", "Kijk 5 seconden, beantwoord dan een vraag.", "◉"],
  ["coach", "snel/dreiging", "Dreigingen", "Wat dreigt de tegenstander? Leer kijken vóór je zet.", "⚠"],
  ["denken", "denken", "Denktraining", "Rekenen, kandidaatzetten, blinddoek, beste veld, ruilen.", "✦"],
];

/** Eens per maand herinneren aan een back-up, als er geen sync met de pc is (die is zelf al een back-up). */
function backupNodig() {
  if (heeftToken() || (profiel.gespeeld || 0) + (profiel.partijen?.length || 0) < 30) return false;
  profiel.backup_start ||= Date.now();
  return Date.now() - (profiel.laatste_backup || profiel.backup_start) > 30 * 24 * 3600 * 1000;
}

export function icoon(teken) {
  return teken.length === 1 && "kqrbnp".includes(teken)
    ? `<span class="icoon"><img src="stukken/w${teken.toUpperCase()}.png" alt=""></span>`
    : `<span class="icoon">${teken}</span>`;
}

const VLAM = `<svg viewBox="0 0 30 38"><path d="M15 1c2 6 9 10 11 18 2 9-4 18-11 18S2 32 3 24c1-5 4-7 5-11 2 3 3 5 3 7 1-7 2-13 4-19z" fill="var(--oranje)"/>
  <path d="M15 17c3 4 6 7 6 12 0 4-3 7-6 7s-6-3-6-7c0-3 2-5 3-7 1 2 1 3 2 4 0-3 0-6 1-9z" fill="var(--geel)"/></svg>`;

function uitdagingKaart() {
  const u = weekUitdaging();
  return `<div class="kaart uitdaging ${u.gehaald ? "" : "klikbaar"}" ${u.gehaald ? "" : `data-ga="${u.route}"`}>
    <div class="rij"><h2>★ Weekuitdaging</h2><span class="klein ${u.gehaald ? "goed" : ""}">${u.gehaald ? "✓ gehaald" : `${u.gedaan}/${u.doel}`}</span></div>
    <p>${esc(u.tekst)}</p><div class="balk"><div style="width:${Math.round((100 * u.gedaan) / u.doel)}%"></div></div></div>`;
}

export async function startScherm(main, ctx, ga) {
  ctx.titel("Schaaktrainer");
  const dag = dagInfo();
  const [stap, doel] = await volgendeStap();
  const gehaald = dagGehaald(dag);
  const n = reeks();
  const themas = await gegevens("themas");
  const zwak = zwaksteThema();
  const gedaan = Object.fromEntries(Object.entries(DAGDOEL).map(([k, v]) => [k, Math.min(dag[k] || 0, v)]));
  const deel = Object.values(gedaan).reduce((a, b) => a + b, 0) / Object.values(DAGDOEL).reduce((a, b) => a + b, 0);
  const omtrek = 2 * Math.PI * 36;
  const uur = new Date().getHours();
  const groet = uur < 6 ? "Goedenacht" : uur < 12 ? "Goedemorgen" : uur < 18 ? "Goedemiddag" : "Goedenavond";
  const eigen = eigenKlaar().length;
  const records = { "puzzels/race": profiel.snel?.race, "snel/coord": profiel.snel?.coord_wit, "snel/zicht": profiel.snel?.zicht,
    "snel/dreiging": profiel.snel?.dreiging };
  const plan = await weekplan();
  const af = plan.taken.filter((t) => t.gedaan >= t.doel).length;
  const vink = (k, label) => `<span><span class="${gedaan[k] >= DAGDOEL[k] ? "v" : "o"}">${gedaan[k] >= DAGDOEL[k] ? "✓" : "○"}</span>
    ${label} ${gedaan[k]}/${DAGDOEL[k]}</span>`;
  const s = el(`<div>
    <div class="groet"><h2>${groet}!</h2><span>Rating ${profiel.rating} · ${profiel.gespeeld} puzzels</span></div>
    <div class="held">
      <div class="ring ${gehaald ? "vol" : ""}"><svg viewBox="0 0 84 84"><circle class="achter" cx="42" cy="42" r="36"/>
        <circle class="voor" cx="42" cy="42" r="36" stroke-dasharray="${omtrek}" stroke-dashoffset="${omtrek}"/></svg>
        <div><b>${Math.round(100 * deel)}%</b><small>vandaag</small></div></div>
      <div><h2>Dagtraining</h2>
        <div class="vinkjes">${vink("puzzels", "Puzzels")}${vink("partijen", "Partij")}</div>
        <button class="verder-knop dag">${gehaald || !stap ? "Doel gehaald! Nog meer? →" : "Verder: " + esc(stap.charAt(0).toLowerCase() + stap.slice(1)) + " →"}</button></div>
      <div class="vlam ${n ? "" : "uit"}">${VLAM}<b>${n}</b><small>dag${n === 1 ? "" : "en"} op rij</small></div>
    </div>
    <div class="kaart weekplan"><div class="rij"><h2>Weekplan</h2><span class="klein ${af === plan.taken.length ? "goed" : ""}">${af}/${plan.taken.length} af</span></div>
      ${plan.reden ? `<p class="klein">Waarom: ${esc(plan.reden)}</p>` : ""}
      ${plan.taken.map((t) => `<div class="taak ${t.gedaan >= t.doel ? "af" : "klikbaar"}" ${t.gedaan >= t.doel ? "" : `data-ga="${weekRoute(t.sleutel)}"`}>
        <span class="${t.gedaan >= t.doel ? "goed" : "oranje"}">${t.gedaan >= t.doel ? "✓" : "○"}</span>
        <span class="naam">${esc(t.tekst)}</span><span class="klein">${Math.min(t.gedaan, t.doel)}/${t.doel}</span>
        <div class="balk"><div style="width:${Math.round((100 * Math.min(t.gedaan, t.doel)) / t.doel)}%"></div></div></div>`).join("")}</div>
    ${uitdagingKaart()}
    ${profiel.lopend ? `<div class="kaart klikbaar verder m-coach" style="border-left:4px solid var(--accent)"><h2>▶ Verder met je partij</h2>
      <p>${profiel.lopend.zetten.length} zetten gespeeld tegen ${esc(profiel.lopend.naam)}.</p></div>` : ""}
    <div class="modi">${MODI.map(([m, route, titel, uitleg, teken], i) => `<div class="modus m-${m}" data-ga="${route}">
      ${icoon(teken)}<span class="getal ${i === 0 && eigen ? "badge" : ""}">${i === 0 && eigen ? `${eigen} eigen` : records[route] ? "★ " + records[route] : ""}</span>
      <h3>${titel}</h3><p>${uitleg}</p></div>`).join("")}</div>
    ${backupNodig() ? `<div class="kaart klikbaar backup-tip" data-ga="profiel" style="border-left:4px solid var(--geel)">
      <h3>Tijd voor een back-up</h3><p class="klein">Je voortgang staat alleen op deze telefoon. Tik hier en kies <b>Back-up maken</b>
      (of koppel de pc via Sync: dan is de gist je back-up).</p></div>` : ""}
    ${zwak ? `<p class="zwak-tip">Zwakste thema: <b>${esc(themas[zwak][0])}</b>. Dat komt vaker terug in je puzzels.</p>` : ""}
  </div>`);
  main.append(s);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    s.querySelector(".ring .voor").style.strokeDashoffset = String(omtrek * (1 - deel));
  }));
  s.querySelector(".dag").onclick = () => ga(doel);
  const verder = s.querySelector(".verder");
  if (verder) verder.onclick = () => ga("spelen");
  s.querySelectorAll("[data-ga]").forEach((k) => (k.onclick = () => ga(k.dataset.ga)));
  controleer();
  checkDoelen();
  if (profiel.uitdaging_feest) {
    delete profiel.uitdaging_feest;
    bewaar();
    confetti();
    melding("★ Weekuitdaging gehaald!");
  }
}
