// Profiel: grafiek, thema's, partijen, instellingen en een back-up maken/terugzetten.
import { heeftToken, synchroniseer, zetToken } from "./sync.js";
import { PRESTATIES, controleer, prestatiesHtml } from "./prestaties.js";
import { patronen } from "./zetanalyse.js";
import { bewaar, el, esc, gegevens, melding, profiel, vervangProfiel, wisProfiel, zetKleur } from "./opslag.js";

function grafiek(punten, leeg = "Speel een paar puzzels om je rating te volgen.", kleur = "var(--groen)") {
  if (punten.length < 2) return `<div class="grafiek" style="display:flex;align-items:center;justify-content:center"><span class="klein">${leeg}</span></div>`;
  const min = Math.min(...punten) - 20, max = Math.max(...punten) + 20;
  const w = 300, h = 140;
  const pts = punten.map((p, i) => `${(i / (punten.length - 1)) * w},${h - ((p - min) / (max - min)) * h}`).join(" ");
  return `<svg class="grafiek" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <polyline points="${pts}" fill="none" stroke="${kleur}" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>
    <div class="rij klein" style="margin-top:4px"><span>${Math.round(min + 20)}</span><span style="text-align:right">${Math.round(max - 20)}</span></div>`;
}

export async function profielScherm(main, ctx, ga) {
  ctx.titel("Mijn profiel");
  await controleer();
  const themas = await gegevens("themas");
  const p = profiel;
  const ratings = p.geschiedenis.slice(-150).map((g) => g.rating);
  const niveaus = p.partijen.map((x) => x.geschat).filter(Boolean).slice(-40);
  const gewonnen = p.partijen.filter((x) => x.uitslag === "gewonnen").length;
  const remise = p.partijen.filter((x) => x.uitslag === "remise").length;
  const pat = patronen(p);
  const lijst = Object.entries(p.themas).filter(([t, i]) => i.pogingen && themas[t]).sort((a, b) => a[1].rating - b[1].rating);
  const keuzes = (g, opties) => `<div class="keuzes" data-g="${g}">${opties.map(([w, t]) =>
    `<button data-w="${w}" class="${String(p.instellingen[g]) === String(w) ? "aan" : ""}">${t}</button>`).join("")}</div>`;
  const s = el(`<div>
    <div class="kaart"><h2>Puzzelrating: ${p.rating}</h2>${grafiek(ratings)}</div>
    ${niveaus.length ? `<div class="kaart"><h2>Geschat speelniveau: ±${niveaus[niveaus.length - 1]}</h2>
      ${grafiek(niveaus, "Analyseer nog een partij om je niveau te volgen.", "#b07fd6")}
      <p class="klein">Per geanalyseerde partij, geschat uit je gemiddelde verlies per zet.</p></div>` : ""}
    <div class="knoppen" style="margin-bottom:12px">
      <button class="knop breed" data-k="week">Weekoverzicht</button>
      <button class="knop breed" data-k="boom">Openingsboom</button>
      <button class="knop breed" data-k="doelen">Niveaus & doelen</button>
      <button class="knop breed" data-k="jaar">Jaaroverzicht</button>
      ${lijst.length ? `<button class="knop groen breed" data-k="focus">Focustraining zwakke thema's</button>` : ""}
    </div>
    ${pat.length ? `<div class="kaart"><h2 class="oranje">Patronen in je fouten</h2>${pat.map(([t, th]) =>
      `<p class="${th ? "klikbaar" : ""}" ${th ? `data-thema="${th}"` : ""}>• ${esc(t)}${th ? ' <span class="info">› oefenen</span>' : ""}</p>`).join("")}</div>` : ""}
    <div class="kaart"><h2>Thema's</h2>
      ${lijst.length ? lijst.map(([t, i]) => `<div class="lijst-item" data-thema="${t}" style="background:var(--paneel)">
        <span class="naam">${esc(themas[t][0])}<small>${i.goed}/${i.pogingen} goed · tik om te oefenen</small></span>
        <span class="${i.rating < p.rating - 50 ? "fout" : i.rating > p.rating + 50 ? "goed" : ""}">${i.rating}</span></div>`).join("")
        : `<p>Nog geen puzzels gespeeld.</p>`}
    </div>
    <div class="kaart"><h2>Partijen</h2>
      <p>${p.partijen.length} gespeeld · ${gewonnen} gewonnen · ${remise} remise · ${p.partijen.length - gewonnen - remise} verloren</p>
      <p>De automatische computer speelt nu op ±${p.computer_rating}.</p>
      ${p.partijen.map((x, i) => [x, i]).slice(-8).reverse().map(([x, i]) => `<p class="klein klikbaar" data-partij="${i}">${new Date(x.datum).toLocaleDateString("nl-NL")} ·
        ${x.kleur === "w" ? "wit" : "zwart"} tegen ${esc(x.naam)} (±${x.tegen}) · <span class="${x.uitslag === "gewonnen" ? "goed" : x.uitslag === "verloren" ? "fout" : ""}">${x.uitslag}</span>
        ${x.analyse ? ` · ${x.analyse.nauwkeurigheid}%` : ""} <span class="info">› analyse</span></p>`).join("")}
    </div>
    <div class="kaart"><h2>Prestaties (${Object.keys(p.prestaties || {}).length}/${PRESTATIES.length})</h2>${prestatiesHtml(esc)}</div>
    <div class="kaart"><h2>Instellingen</h2>
      <h3>Kleurthema</h3>${keuzes("kleur", [["warm", "Warm"], ["nacht", "Nacht"], ["dag", "Dag"]])}
      <h3>Tekstgrootte</h3>${keuzes("tekst", [["normaal", "Normaal"], ["groot", "Groot"]])}
      <h3>Contrast</h3>${keuzes("contrast", [[false, "Normaal"], [true, "Hoog"]])}
      <h3>Bordkleuren</h3>${keuzes("bord", [["bruin", "Bruin"], ["groen", "Groen"], ["blauw", "Blauw"], ["grijs", "Grijs"], ["marmer", "Marmer"]])}
      <h3>Geluid</h3>${keuzes("geluid", [[true, "Aan"], [false, "Uit"]])}
      <h3>Coach</h3>${keuzes("strengheid", [["rustig", "Rustig"], ["normaal", "Normaal"], ["streng", "Streng"]])}
      <p class="klein">Rustig: alleen bij blunders. Normaal: bij fouten en blunders. Streng: ook bij kleine onnauwkeurigheden.</p>
    </div>
    <div class="kaart"><h2>Synchroniseren met de pc</h2>
      ${heeftToken() ? `<p>Je voortgang wordt bij het openen van de app en na elke partij gedeeld met je pc
        (via een geheime gist op GitHub).${p.sync?.laatst ? ` Laatst: ${new Date(p.sync.laatst).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" })}.` : ""}</p>
        <div class="knoppen"><button class="knop groen" data-k="sync">⇅ Nu synchroniseren</button>
        <button class="knop" data-k="token-weg">Uitzetten</button></div>`
      : `<p>Plak hier eenmalig je GitHub-sleutel (token met alleen het recht <b>gist</b>). Daarna deelt de app je voortgang automatisch met de pc.</p>
        <input class="invoer" type="password" placeholder="ghp_… of github_pat_…" autocomplete="off">
        <div class="knoppen"><button class="knop groen breed" data-k="token">Opslaan en synchroniseren</button></div>`}
      <p class="klein sync-status"></p>
    </div>
    <div class="kaart"><h2>Back-up</h2>
      <p>Je voortgang staat alleen op dit apparaat. Maak af en toe een back-up, bijvoorbeeld voor een nieuwe telefoon.</p>
      <div class="knoppen">
        <button class="knop" data-k="export">Back-up maken</button>
        <button class="knop" data-k="import">Back-up terugzetten</button>
        <button class="knop breed" data-k="wis" style="color:var(--rood)">Alles wissen</button>
      </div>
      <input type="file" accept="application/json,.json" hidden>
    </div>
    <p class="klein" style="text-align:center">Stukken: cburnett (CC BY-SA 3.0) · Stockfish (GPLv3) · chess.js (BSD) · puzzels: Lichess (CC0)</p>
  </div>`);
  main.append(s);
  s.querySelectorAll("[data-partij]").forEach((r) => (r.onclick = () => ga(`analyse/${r.dataset.partij}`)));
  s.querySelectorAll("[data-thema]").forEach((r) => (r.onclick = () => ga(`puzzels/${r.dataset.thema}`)));
  s.querySelector('[data-k="week"]').onclick = () => ga("week");
  s.querySelector('[data-k="boom"]').onclick = () => ga("boom");
  s.querySelector('[data-k="doelen"]').onclick = () => ga("doelen");
  s.querySelector('[data-k="jaar"]').onclick = () => ga("jaar");
  const focus = s.querySelector('[data-k="focus"]');
  if (focus) focus.onclick = () => ga("puzzels/focus");
  s.querySelectorAll(".keuzes").forEach((g) => g.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    const w = b.dataset.w;
    p.instellingen[g.dataset.g] = w === "true" ? true : w === "false" ? false : w;
    bewaar();
    if (["kleur", "tekst", "contrast"].includes(g.dataset.g)) zetKleur();
    g.querySelectorAll("button").forEach((x) => x.classList.toggle("aan", x === b));
  })));
  const syncStatus = s.querySelector(".sync-status");
  const doeSync = async () => {
    syncStatus.textContent = "Bezig met synchroniseren…";
    try { syncStatus.textContent = "✔ Gelukt: " + (await synchroniseer()) + "."; setTimeout(() => ga("profiel"), 1200); }
    catch (e) { syncStatus.textContent = "✖ " + e.message; }
  };
  const knopSync = s.querySelector('[data-k="sync"]');
  if (knopSync) knopSync.onclick = doeSync;
  const knopToken = s.querySelector('[data-k="token"]');
  if (knopToken) knopToken.onclick = () => {
    const t = s.querySelector(".invoer").value.trim();
    if (!t) { syncStatus.textContent = "Plak eerst de sleutel in het vak."; return; }
    zetToken(t);
    doeSync();
  };
  const knopWeg = s.querySelector('[data-k="token-weg"]');
  if (knopWeg) knopWeg.onclick = () => { zetToken(null); ga("profiel"); };
  s.querySelector('[data-k="export"]').onclick = () => {
    const blob = new Blob([JSON.stringify(profiel)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `schaaktrainer-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    profiel.laatste_backup = Date.now();
    bewaar();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const bestand = s.querySelector("input[type=file]");
  s.querySelector('[data-k="import"]').onclick = () => bestand.click();
  bestand.onchange = async () => {
    try {
      const nieuw = JSON.parse(await bestand.files[0].text());
      if (typeof nieuw.rating !== "number") throw new Error();
      if (!confirm("Je huidige voortgang wordt vervangen door de back-up. Doorgaan?")) return;
      vervangProfiel(nieuw);
      melding("Back-up teruggezet!");
      ga("profiel", true);
    } catch { melding("Dit is geen geldige back-up."); }
  };
  s.querySelector('[data-k="wis"]').onclick = () => {
    if (!confirm("Weet je zeker dat je ALLE voortgang wilt wissen? Dit kan niet ongedaan worden.")) return;
    wisProfiel();
    ga("start", true);
  };
}
