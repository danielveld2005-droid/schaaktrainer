// Je profiel (voortgang) bewaren op de telefoon zelf, plus het laden van de vaste gegevens.
const SLEUTEL = "schaaktrainer-profiel";
export const DAGDOEL = { puzzels: 10, partijen: 1 };
export const DAG = 24 * 3600 * 1000;

function nieuwProfiel() {
  return {
    rating: 700, gespeeld: 0, gedaan: [], themas: {}, geschiedenis: [],
    dagen: {}, cursus: {}, partijen: [], computer_rating: 700,
    instellingen: { bord: "bruin", geluid: true, strengheid: "normaal" },
  };
}

export let profiel = laad();

function laad() {
  try {
    const p = JSON.parse(localStorage.getItem(SLEUTEL));
    if (p && typeof p.rating === "number") return Object.assign(nieuwProfiel(), p);
  } catch (e) { /* kapot of leeg: opnieuw beginnen */ }
  return nieuwProfiel();
}

export function bewaar() {
  localStorage.setItem(SLEUTEL, JSON.stringify(profiel));
}

export function vervangProfiel(nieuw) {
  profiel = Object.assign(nieuwProfiel(), nieuw);
  bewaar();
}

export function wisProfiel() {
  profiel = nieuwProfiel();
  bewaar();
}

// Vraag de browser om de gegevens niet zomaar op te ruimen bij weinig opslagruimte
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- dagtraining ----------
export function vandaag(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dagInfo() {
  return profiel.dagen[vandaag()] || {};
}

export function telDag(soort) {
  const dag = (profiel.dagen[vandaag()] ||= {});
  dag[soort] = (dag[soort] || 0) + 1;
  if (profiel.dagen_eigen) {   // na de eerste sync: apart bijhouden wat op dít apparaat gedaan is
    const eigen = (profiel.dagen_eigen[vandaag()] ||= {});
    eigen[soort] = (eigen[soort] || 0) + 1;
  }
}

export function dagGehaald(dag) {
  return Object.entries(DAGDOEL).every(([k, v]) => (dag[k] || 0) >= v);
}

export function reeks() {
  let n = 0;
  const d = new Date();
  if (!dagGehaald(dagInfo())) d.setDate(d.getDate() - 1);   // vandaag telt pas mee als hij gehaald is
  while (dagGehaald(profiel.dagen[vandaag(d)] || {})) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

// ---------- vaste gegevens (puzzels, cursus, thema's) ----------
const cache = {};
export async function gegevens(naam) {
  if (!cache[naam]) cache[naam] = fetch(new URL(`../data/${naam}.json`, import.meta.url)).then((r) => r.json());
  return cache[naam];
}

// ---------- kleine hulpjes ----------
export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

export function melding(tekst, ms = 2600) {
  const m = el(`<div class="melding">${esc(tekst)}</div>`);
  document.body.append(m);
  setTimeout(() => m.remove(), ms);
}

export const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
