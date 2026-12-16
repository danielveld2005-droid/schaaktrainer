// Het weekplan: elke maandag een nieuw plan uit je patronen en zwakke punten (zoals trainer.py op de pc).
// Pc en telefoon delen het plan via de sync; wat je op elk apparaat doet, telt samen mee.
import { dezeWeek, gegevens, profiel } from "./opslag.js";
import { zwaksteThemas } from "./puzzels.js";
import { patronen } from "./zetanalyse.js";

async function maakWeekplan() {
  const pat = patronen(profiel);
  const themas = await gegevens("themas");
  const taken = [{ sleutel: "dreiging", tekst: "Dreigingen zien (ronde van 10)", kort: "Dreigingen zien", doel: 3 }];
  let thema = pat.map(([, th]) => th).find((th) => th && themas[th]);
  if (!thema) thema = zwaksteThemas(1)[0] || null;
  if (thema) taken.push({ sleutel: `thema:${thema}`, tekst: `Puzzels: ${themas[thema][0]}`, kort: themas[thema][0], doel: 15 });
  if (!thema || pat.some(([t]) => t.includes("rekentraining") || t.includes("strategielessen")))
    taken.push({ sleutel: "denken", tekst: "Denktraining (rondes)", kort: "Denktraining", doel: 2 });
  taken.push({ sleutel: "partij", tekst: "Partij met de coach (met denkcheck)", kort: "Coachpartij", doel: 2 });
  const lessen = await gegevens("eindspel");
  const eindspelFout = pat.some(([t]) => t.includes("eindspel"));
  const nieuw = lessen.filter((l) => !profiel.eindspel?.[l.id]?.gelukt);
  if (eindspelFout || nieuw.length) taken.push({ sleutel: "eindspel", tekst: "Eindspeltraining gehaald", kort: "Eindspel", doel: 1 });
  else taken.push({ sleutel: "herhalen", tekst: "Openingslijnen foutloos herhalen", kort: "Openingen herhalen", doel: 3 });
  const reden = pat.map(([t]) => t).find((t) => !t.includes("Goed bezig")) || null;
  profiel.weekplan = { week: dezeWeek(), taken: taken.slice(0, 4), reden, gemaakt: Date.now() };
  return profiel.weekplan;
}

/** Het plan van deze week, met per taak hoeveel er al gedaan is (dit apparaat + de andere). */
export async function weekplan() {
  let plan = profiel.weekplan;
  if (!plan || plan.week !== dezeWeek()) plan = await maakWeekplan();
  const eigen = profiel.week_eigen?.week === plan.week ? profiel.week_eigen.gedaan : {};
  const anderen = profiel.week_anderen?.week === plan.week ? profiel.week_anderen.gedaan : {};
  return { ...plan, taken: plan.taken.map((t) => ({ ...t, gedaan: (eigen[t.sleutel] || 0) + (anderen[t.sleutel] || 0) })) };
}

export async function weekplanOpen() {
  return (await weekplan()).taken.filter((t) => t.gedaan < t.doel);
}

/** De route in de app die bij een taak hoort. */
export function weekRoute(sleutel) {
  if (sleutel === "dreiging") return "snel/dreiging";
  if (sleutel.startsWith("thema:")) return `puzzels/${sleutel.slice(6)}`;
  if (sleutel === "eindspel") return "eindspel";
  if (sleutel === "denken") return "denken";
  if (sleutel === "herhalen") return "openingen/herhalen";
  return "spelen";
}
