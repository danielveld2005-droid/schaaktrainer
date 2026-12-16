// Schakelt tussen de schermen (via #adres in de URL) en regelt de offline-modus.
import { analyseScherm } from "./analyse.js";
import { cursusMenu, cursusScherm } from "./cursus.js";
import { eindspelMenu, eindspelScherm } from "./eindspel.js";
import { lesScherm, lessenMenu } from "./lessen.js";
import { raceScherm } from "./race.js";
import { coordScherm, dreigingScherm, zichtScherm } from "./snel.js";
import { opdrachtScherm, spelenScherm } from "./partij.js";
import { denkMenu, denkScherm } from "./denken.js";
import { reeksLes, reeksMenu } from "./reeksen.js";
import { boomScherm } from "./boom.js";
import { doelenScherm, jaarScherm } from "./doelen.js";
import { profielScherm } from "./profiel.js";
import { puzzelScherm } from "./puzzels.js";
import { startScherm } from "./start.js";
import { heeftToken, synchroniseer } from "./sync.js";
import { weekScherm, welkeWeek } from "./week.js";
import { confetti, melding, zetKleur } from "./opslag.js";

zetKleur();
window.addEventListener("dagdoel", () => { confetti(); melding("Dagdoel gehaald! Goed gedaan!", 3500); });

const main = document.getElementById("app");
const titel = document.getElementById("titel");
const extra = document.getElementById("kop-extra");
const terug = document.getElementById("terug");
let opruimen = null;
let teller = 0;
let weekGetoond = false;

const ctx = {
  titel: (t) => { titel.textContent = t; },
  extra: (t) => { extra.textContent = t; },
};

function ga(route, opnieuw = false) {
  if (location.hash === "#" + route && opnieuw) toon();
  else location.hash = route;
}

async function toon() {
  let route = location.hash.slice(1) || "start";
  if (route === "start" && !weekGetoond) {   // zondag (of later): eerst het weekoverzicht
    weekGetoond = true;
    const w = welkeWeek();
    if (w) { location.hash = `week/${w.getFullYear()}-${String(w.getMonth() + 1).padStart(2, "0")}-${String(w.getDate()).padStart(2, "0")}`; return; }
  }
  const [tab, deel] = route.split("/");
  if (opruimen) { try { opruimen(); } catch { /* */ } opruimen = null; }
  const mijn = ++teller;
  main.innerHTML = "";
  main.scrollTop = 0;
  ctx.extra("");
  const ouder = { analyse: "profiel", lessen: "start", eindspel: "start", week: "profiel", snel: "start", denken: "start", reeks: "lessen", reeksles: "lessen", boom: "profiel", doelen: "profiel", jaar: "profiel" }[tab];
  terug.hidden = !deel && !ouder;
  terug.onclick = () => ga(tab === "reeksles" ? `reeks/${deel.split(".")[0]}` : deel && !["analyse", "week", "snel", "reeks"].includes(tab) ? tab : ouder || tab);
  const tabKnop = ouder || tab;
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("actief", a.dataset.tab === tabKnop));
  let r;
  try {
    if (tab === "puzzels" && deel === "race") r = await raceScherm(main, ctx);
    else if (tab === "snel" && deel === "zicht") r = await zichtScherm(main, ctx);
    else if (tab === "snel" && deel === "dreiging") r = await dreigingScherm(main, ctx);
    else if (tab === "snel") r = await coordScherm(main, ctx);
    else if (tab === "reeks") r = await reeksMenu(main, ctx, ga, deel || "matpatronen");
    else if (tab === "reeksles") r = await reeksLes(main, ctx, ga, deel);
    else if (tab === "boom") r = await boomScherm(main, ctx);
    else if (tab === "doelen") r = await doelenScherm(main, ctx, ga);
    else if (tab === "jaar") r = await jaarScherm(main, ctx);
    else if (tab === "denken") r = deel ? await denkScherm(main, ctx, deel) : await denkMenu(main, ctx, ga);
    else if (tab === "puzzels") r = await puzzelScherm(main, ctx, deel || null);
    else if (tab === "lessen") r = deel ? await lesScherm(main, ctx, deel, ga) : await lessenMenu(main, ctx, ga);
    else if (tab === "eindspel") r = deel ? await eindspelScherm(main, ctx, deel) : await eindspelMenu(main, ctx, ga);
    else if (tab === "analyse") r = await analyseScherm(main, ctx, deel);
    else if (tab === "spelen" && (deel === "opdracht" || deel === "herspeel")) r = await opdrachtScherm(main, ctx, deel);
    else if (tab === "spelen") r = await spelenScherm(main, ctx, deel === "nieuw");
    else if (tab === "openingen") r = deel ? await cursusScherm(main, ctx, deel) : await cursusMenu(main, ctx, ga);
    else if (tab === "profiel") r = await profielScherm(main, ctx, ga);
    else if (tab === "week") r = await weekScherm(main, ctx, ga, deel);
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
document.addEventListener("visibilitychange", () => stilSync());   // ook bij wegklikken: dan ziet de pc het meteen
window.addEventListener("hashchange", () => { if (["", "start"].includes(location.hash.slice(1))) stilSync(); });
window.addEventListener("schaaktrainer-partij-klaar", stilSync);

// Offline: de service worker bewaart alle bestanden op de telefoon
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Geen offline-modus:", e));
}
