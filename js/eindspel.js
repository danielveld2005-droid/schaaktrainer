// Eindspeltraining: basiseindspellen tegen een (bijna) perfecte computer, elke keer een andere stelling.
import { Chess } from "../lib/chess.js";
import { Bord } from "./bord.js";
import { engine } from "./engine.js";
import { speel, speelZet } from "./geluid.js";
import { bewaar, el, esc, gegevens, profiel, telWeek, wacht } from "./opslag.js";

const zetVan = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

export async function eindspelMenu(main, ctx, ga) {
  ctx.titel("Eindspel");
  const lessen = await gegevens("eindspel");
  main.append(el(`<div class="kaart"><p>Oefen de belangrijkste eindspellen tegen een computer die perfect verdedigt.
    Elke keer krijg je een nieuwe stelling.</p></div>`));
  for (const les of lessen) {
    const info = profiel.eindspel?.[les.id];
    const item = el(`<div class="lijst-item"><span class="stip ${les.kleur === "w" ? "wit" : "zwart"}"></span>
      <span class="naam">${esc(les.naam)}<small>${esc(les.kort)}</small></span>
      <span class="klein">${info ? `${info.gelukt}/${info.pogingen}${info.record ? ` · record ${info.record}` : ""}` : ""}</span></div>`);
    item.onclick = () => ga(`eindspel/${les.id}`);
    main.append(item);
  }
}

export async function eindspelScherm(main, ctx, id) {
  const les = (await gegevens("eindspel")).find((l) => l.id === id);
  if (!les) return;
  ctx.titel(les.naam);
  const scherm = el(`<div class="bordscherm"></div>`);
  main.append(scherm);
  let ch, status = "wacht", gen = 0;
  const ik = les.kleur;
  const bord = new Bord(scherm, {
    magZetten: () => (status === "speler" ? ik : null),
    opZet: (van, naar, promo, anim) => spelerZet(van + naar + (promo || ""), anim),
  });
  bord.orientatie = ik;
  const paneel = el(`<div class="paneel">
    <div class="info-regel"><span class="status"></span><span class="klein teller"></span></div>
    <div class="berichten"></div>
    <div class="knoppen"><button class="knop" data-k="tip">Tip</button><button class="knop groen" data-k="nieuw">Nieuwe stelling</button></div></div>`);
  scherm.append(paneel);
  const $ = (q) => paneel.querySelector(q);
  $('[data-k="nieuw"]').onclick = nieuw;
  $('[data-k="tip"]').onclick = tip;

  function bericht(tekst, klasse = "", wis = false) {
    const b = $(".berichten");
    if (wis) b.innerHTML = "";
    b.append(el(`<p class="${klasse}">${esc(tekst)}</p>`));
    while (b.children.length > 3) b.firstElementChild.remove();
  }

  function bijwerken() {
    $(".status").textContent = status === "einde" ? "Klaar" : status === "speler" ? "Jij bent aan zet" : "De computer denkt na…";
    $(".status").className = "status " + (status === "speler" ? "goed" : "");
    $(".teller").textContent = les.doel === "houden" ? `zet ${Math.min(les.zetten, Math.floor((ch.history().length + (ik === "b" ? 1 : 0)) / 2))} van ${les.zetten}`
      : `zet ${Math.ceil((ch.history().length + 1) / 2)}`;
    $('[data-k="tip"]').disabled = status !== "speler";
  }

  function doe(uci, anim = true) {
    const z = ch.move(zetVan(uci));
    bord.laatste = z; bord.pijlen = []; bord.hintVeld = null;
    speelZet(z, ch.inCheck());
    bord.teken(ch, anim ? z : null);
    return z;
  }

  function nieuw() {
    gen++;
    ch = new Chess(les.stellingen[Math.floor(Math.random() * les.stellingen.length)]);
    bord.laatste = null; bord.pijlen = []; bord.hintVeld = null;
    bord.teken(ch);
    bericht(les.uitleg, "info", true);
    volgende();
  }

  function volgende() {
    if (check()) return;
    if (ch.turn() === ik) { status = "speler"; bijwerken(); }
    else computer();
  }

  async function computer() {
    status = "computer";
    bijwerken();
    const g = gen, begin = Date.now();
    const r = await engine.analyse(ch.fen(), { diepte: 18, tijd: 1500 });
    await wacht(Math.max(0, 400 - (Date.now() - begin)));
    if (g !== gen || !r.length) return;
    doe(r[0].pv[0]);
    volgende();
  }

  function spelerZet(uci, anim) {
    if (status !== "speler") return;
    doe(uci, anim);
    volgende();
  }

  async function tip() {
    if (status !== "speler") return;
    const g = gen;
    const r = await engine.analyse(ch.fen(), { diepte: 16, tijd: 1500 });
    if (g !== gen || status !== "speler" || !r.length) return;
    const u = r[0].pv[0];
    bord.pijlen = [{ van: u.slice(0, 2), naar: u.slice(2, 4), kleur: "groen" }];
    bord.teken();
    bericht(`Tip: ${new Chess(ch.fen()).move(zetVan(u)).san}`, "info");
  }

  // ---------- is het doel gehaald (of mislukt)? ----------
  function heeft(kleur, types) {
    return ch.board().flat().some((s) => s && s.color === kleur && types.includes(s.type));
  }

  function check() {
    const zetten = Math.ceil(ch.history().length / 2);
    const laatste = ch.history({ verbose: true }).pop();
    const tegen = ik === "w" ? "b" : "w";
    if (les.doel === "mat") {
      if (ch.isCheckmate()) return klaar(ch.turn() !== ik, `Schaakmat in ${zetten} zetten. Goed gedaan!`, zetten);
      if (ch.isStalemate()) return klaar(false, "Pat! De koning kan niet bewegen maar staat niet schaak: dat is remise.");
      if (ch.isDraw()) return klaar(false, "Remise.");
      if (!heeft(ik, "qr")) return klaar(false, "Je stuk is verloren gegaan, nu kun je niet meer mat zetten.");
    } else if (les.doel === "promotie") {
      if (laatste && laatste.promotion && laatste.color === ik) {
        const veilig = ch.attackers(laatste.to, tegen).length === 0 || ch.attackers(laatste.to, ik).length > 0;
        if (veilig) return klaar(true, `Gepromoveerd in ${zetten} zetten, en je nieuwe stuk staat veilig!`);
      }
      if (ch.isDraw()) return klaar(false, "Remise: de pion is niet doorgekomen.");
      if (!heeft(ik, "pq")) return klaar(false, "Je pion is geslagen.");
    } else if (les.doel === "remise") {
      if (laatste && laatste.promotion && laatste.color === tegen) {
        const veilig = ch.attackers(laatste.to, ik).length === 0 || ch.attackers(laatste.to, tegen).length > 0;
        if (veilig) return klaar(false, "De tegenstander heeft gepromoveerd.");
      }
      if (!heeft(tegen, "pqr")) return klaar(true, "Je hebt de pion tegengehouden: remise. Goed verdedigd!");
      if (ch.isDraw()) return klaar(true, "Remise! Goed verdedigd.");
      if (ch.isCheckmate()) return klaar(false, "Schaakmat…");
    } else if (les.doel === "houden") {
      if (laatste && laatste.promotion && laatste.color === tegen) {
        const veilig = ch.attackers(laatste.to, ik).length === 0 || ch.attackers(laatste.to, tegen).length > 0;
        if (veilig) return klaar(false, "De tegenstander heeft gepromoveerd.");
      }
      if (ch.isCheckmate()) return klaar(false, "Schaakmat…");
      if (!heeft(tegen, "pq") || ch.isDraw()) return klaar(true, "Remise! De pion is weg: goed verdedigd.");
      if (!heeft(ik, "r")) return klaar(false, "Je toren is verloren gegaan.");
      const mijn = Math.floor((ch.history().length + (ik === "b" ? 1 : 0)) / 2);
      if (ch.turn() === ik && mijn >= les.zetten) return klaar(true, `${les.zetten} zetten volgehouden. Dit is remise: goed verdedigd!`);
    }
    return false;
  }

  function klaar(gelukt, tekst, zetten) {
    status = "einde";
    bericht((gelukt ? "✔ " : "✘ ") + tekst, gelukt ? "goed" : "fout");
    speel(gelukt ? "einde" : "fout");
    const info = ((profiel.eindspel ||= {})[les.id] ||= { pogingen: 0, gelukt: 0 });
    info.pogingen++;
    if (gelukt) {
      info.gelukt++;
      telWeek("eindspel");
      if (les.doel === "mat" && (!info.record || zetten < info.record)) {
        info.record = zetten;
        bericht(`★ Nieuw record: mat in ${zetten} zetten!`, "let-op");
      }
    }
    bewaar();
    bijwerken();
    return true;
  }

  nieuw();
  return () => { gen++; };
}
