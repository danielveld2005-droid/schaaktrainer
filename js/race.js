// Puzzelrace: zoveel mogelijk puzzels in 3 minuten. Ze worden steeds moeilijker; na 3 fouten is het voorbij.
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { speel, speelZet } from "./geluid.js";
import { bewaar, el, esc, gegevens, profiel, wacht } from "./opslag.js";

const DUUR = 180, MAX_FOUTEN = 3;

export async function raceScherm(main, ctx) {
  ctx.titel("⚡ Puzzelrace");
  const alle = await gegevens("puzzels");   // al gesorteerd op rating
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let p, ch, stap, kleur, score, fouten, doel, einde, status = "wacht", gebruikt, klok = null;
  const bord = new Bord(scherm, {
    magZetten: () => (status === "bezig" ? kleur : null),
    opZet: (van, naar, promo, anim) => zet(van + naar + (promo || "q"), anim),
  });
  const paneel = el(`<div class="paneel">
    <div class="rij" style="align-items:baseline">
      <div class="groot-getal tijd">3:00</div>
      <div style="text-align:right"><span class="groot-getal goed score">0</span> <span class="klein">opgelost</span></div>
    </div>
    <div class="info-regel"><span class="fouten"></span><span class="klein niveau"></span></div>
    <div class="berichten"></div>
    <div class="knoppen"><button class="knop groen breed start">Start</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  $(".start").onclick = start;
  if (location.search.includes("test")) window.testRace = () => ({ p, stap, status, score });
  const s = (profiel.snel ||= {});
  melding(s.race ? `Je record is ${s.race}. Kun je dat verbeteren?` : "Los in 3 minuten zoveel mogelijk puzzels op. Na 3 fouten is het voorbij.");

  function melding(tekst, klasse = "info") { $(".berichten").innerHTML = `<p class="${klasse}">${esc(tekst)}</p>`; }

  function bijwerken() {
    const rest = status === "bezig" ? Math.max(0, (einde - Date.now()) / 1000) : status === "wacht" ? DUUR : 0;
    $(".tijd").textContent = `${Math.floor(rest / 60)}:${String(Math.floor(rest % 60)).padStart(2, "0")}`;
    $(".tijd").className = "groot-getal tijd " + (rest < 20 && status === "bezig" ? "fout" : "");
    $(".score").textContent = score || 0;
    $(".fouten").textContent = "Fouten: " + "✘ ".repeat(fouten || 0) + "○ ".repeat(MAX_FOUTEN - (fouten || 0));
    $(".niveau").textContent = p && status === "bezig" ? `puzzel ±${p[3]} · jij speelt ${kleur === "w" ? "wit" : "zwart"}` : "";
    $(".start").style.display = status === "bezig" ? "none" : "";
    $(".start").textContent = status === "einde" ? "Nog een keer" : "Start";
  }

  function kies() {
    let lo = 0, hi = alle.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (alle[m][3] < doel) lo = m + 1; else hi = m; }
    for (let i = 0; i < 50; i++) {
      const j = Math.max(0, Math.min(alle.length - 1, lo + Math.floor(Math.random() * 300) - 150));
      if (!gebruikt.has(alle[j][0])) return alle[j];
    }
    return alle[Math.floor(Math.random() * alle.length)];
  }

  async function nieuwe() {
    p = kies();
    gebruikt.add(p[0]);
    ch = new Chess(p[1]);
    stap = 1;
    kleur = ch.turn() === "w" ? "b" : "w";
    bord.orientatie = kleur;
    const z = ch.move(zetVan(p[2].split(" ")[0]));
    bord.laatste = z; bord.pijlen = []; bord.gekozen = null;
    bord.teken(ch);
    bijwerken();
  }

  const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

  function start() {
    score = 0; fouten = 0; doel = Math.max(400, Math.min(profiel.rating - 250, 600)); gebruikt = new Set();
    einde = Date.now() + DUUR * 1000;
    status = "bezig";
    melding("Los zoveel mogelijk puzzels op!");
    clearInterval(klok);
    klok = setInterval(() => { if (status === "bezig" && Date.now() >= einde) stop("De tijd is om!"); bijwerken(); }, 250);
    nieuwe();
  }

  async function zet(uci, anim) {
    if (status !== "bezig") return;
    const zetten = p[2].split(" ");
    const juist = zetten[stap];
    const test = new Chess(ch.fen());
    let z;
    try { z = test.move(zetVan(uci)); } catch { return; }
    if (uci.slice(0, 4) === juist.slice(0, 4) && (!juist[4] || uci[4] === juist[4]) || test.isCheckmate()) {
      const echt = ch.move(zetVan(uci));
      bord.laatste = echt;
      speelZet(echt, ch.inCheck());
      bord.teken(ch, anim ? echt : null);
      stap++;
      if (test.isCheckmate() || stap >= zetten.length) {
        score++; doel += 40;
        speel("goed");
        melding(`✔ Opgelost! (${score})`, "goed");
        await wacht(250);
        if (status === "bezig") nieuwe();
      } else {
        await wacht(250);
        const t = ch.move(zetVan(zetten[stap]));
        stap++;
        bord.laatste = t;
        bord.teken(ch, t);
      }
    } else {
      fouten++;
      speel("fout");
      melding(`✘ Fout. Het was ${new Chess(ch.fen()).move(zetVan(juist)).san}.`, "fout");
      doel = Math.max(400, doel - 60);
      if (fouten >= MAX_FOUTEN) stop("Drie fouten: de race is voorbij.");
      else nieuwe();
    }
    bijwerken();
  }

  function stop(reden) {
    if (status !== "bezig") return;
    status = "einde";
    clearInterval(klok);
    s.race_gespeeld = (s.race_gespeeld || 0) + 1;
    const record = score > (s.race || 0);
    if (record) s.race = score;
    bewaar();
    speel("einde");
    melding(`${reden} Score: ${score}. ${record ? "★ Nieuw record!" : `Record: ${s.race}.`}`, record ? "let-op" : "info");
    bijwerken();
  }

  bord.orientatie = "w";
  bord.teken(new Chess());
  bijwerken();
  return () => { clearInterval(klok); status = "weg"; };
}
