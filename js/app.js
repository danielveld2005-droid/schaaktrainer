// Schakelt tussen de schermen (via #adres in de URL) en regelt de offline-modus.
import { analyseScherm } from "./analyse.js";
import { cursusMenu, cursusScherm } from "./cursus.js";
import { eindspelMenu, eindspelScherm } from "./eindspel.js";
import { lesScherm, lessenMenu } from "./lessen.js";
import { raceScherm } from "./race.js";
import { spelenScherm } from "./partij.js";
import { profielScherm } from "./profiel.js";
import { puzzelScherm } from "./puzzels.js";
import { startScherm } from "./start.js";
import { heeftToken, synchroniseer } from "./sync.js";

const main = document.getElementById("app");
const titel = document.getElementById("titel");
const extra = document.getElementById("kop-extra");
const terug = document.getElementById("terug");
let opruimen = null;
let teller = 0;

const ctx = {
  titel: (t) => { titel.textContent = t; },
  extra: (t) => { extra.textContent = t; },
};

function ga(route, opnieuw = false) {
  if (location.hash === "#" + route && opnieuw) toon();
  else location.hash = route;
}

async function toon() {
  const route = location.hash.slice(1) || "start";
  const [tab, deel] = route.split("/");
  if (opruimen) { try { opruimen(); } catch { /* */ } opruimen = null; }
  const mijn = ++teller;
  main.innerHTML = "";
  main.scrollTop = 0;
  ctx.extra("");
  const ouder = { analyse: "profiel", lessen: "start", eindspel: "start" }[tab];
  terug.hidden = !deel && !ouder;
  terug.onclick = () => ga(deel && tab !== "analyse" ? tab : ouder || tab);
  const tabKnop = ouder || tab;
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("actief", a.dataset.tab === tabKnop));
  let r;
  try {
    if (tab === "puzzels" && deel === "race") r = await raceScherm(main, ctx);
    else if (tab === "puzzels") r = await puzzelScherm(main, ctx, deel || null);
    else if (tab === "lessen") r = deel ? await lesScherm(main, ctx, deel, ga) : await lessenMenu(main, ctx, ga);
    else if (tab === "eindspel") r = deel ? await eindspelScherm(main, ctx, deel) : await eindspelMenu(main, ctx, ga);
    else if (tab === "analyse") r = await analyseScherm(main, ctx, deel);
    else if (tab === "spelen") r = await spelenScherm(main, ctx, deel === "nieuw");
    else if (tab === "openingen") r = deel ? await cursusScherm(main, ctx, deel) : await cursusMenu(main, ctx, ga);
    else if (tab === "profiel") r = await profielScherm(main, ctx, ga);
    else r = await startScherm(main, ctx, ga);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="kaart"><h2>Er ging iets mis</h2><p>${String(e.message || e)}</p></div>`;
  }
  if (mijn === teller && typeof r === "function") opruimen = r;
  else if (typeof r === "function") r();
}

window.addEventListener("hashchange", toon);
toon();

// Bij het openen (en als de app weer in beeld komt) stil synchroniseren met de pc
let laatsteSync = 0;
async function stilSync() {
  if (!heeftToken() || !navigator.onLine || Date.now() - laatsteSync < 60000) return;
  laatsteSync = Date.now();
  try {
    await synchroniseer();
    if (["start", "profiel", ""].includes(location.hash.slice(1).split("/")[0])) toon();
  } catch (e) { console.warn("Sync:", e.message); }
}
setTimeout(stilSync, 1500);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && stilSync());
window.addEventListener("schaaktrainer-partij-klaar", stilSync);

// Offline: de service worker bewaart alle bestanden op de telefoon
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Geen offline-modus:", e));
}
