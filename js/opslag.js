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
  const was = dagGehaald(dag);
  dag[soort] = (dag[soort] || 0) + 1;
  if (!was && dagGehaald(dag)) setTimeout(() => window.dispatchEvent(new Event("dagdoel")), 600);
  if (profiel.dagen_eigen) {   // na de eerste sync: apart bijhouden wat op dít apparaat gedaan is
    const eigen = (profiel.dagen_eigen[vandaag()] ||= {});
    eigen[soort] = (eigen[soort] || 0) + 1;
  }
}

// ---------- weekplan (zelfde regels als trainer.py op de pc) ----------
/** ISO-week, zoals op de pc: "2026-W51". */
export function dezeWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dag = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dag);
  const jaar = t.getUTCFullYear();
  const week = Math.ceil(((t - Date.UTC(jaar, 0, 1)) / 86400000 + 1) / 7);
  return `${jaar}-W${String(week).padStart(2, "0")}`;
}

/** Telt mee voor het weekplan: 'dreiging', 'partij', 'eindspel', 'herhalen' of 'thema:<naam>'. */
export function telWeek(sleutel, n = 1) {
  const week = dezeWeek();
  if (profiel.week_eigen?.week !== week) profiel.week_eigen = { week, gedaan: {} };
  profiel.week_eigen.gedaan[sleutel] = (profiel.week_eigen.gedaan[sleutel] || 0) + n;
  checkUitdaging();
}

// ---------- wekelijkse uitdaging (zoals trainer.weekuitdaging op de pc: zelfde lijst, zelfde volgorde) ----------
export const UITDAGINGEN = [
  { sleutel: "winst", doel: 3, tekst: "Win 3 partijen tegen de computer", route: "spelen" },
  { sleutel: "puzzel_goed", doel: 40, tekst: "Los 40 puzzels in één keer goed op", route: "puzzels" },
  { sleutel: "schoon", doel: 2, tekst: "Speel 2 partijen zonder blunder", route: "spelen" },
  { sleutel: "eindspel", doel: 3, tekst: "Haal 3 eindspellessen", route: "eindspel" },
  { sleutel: "val", doel: 3, tekst: "Zet 3 openingsvallen zonder fout", route: "reeks/vallen" },
  { sleutel: "denken", doel: 4, tekst: "Doe 4 rondes denktraining", route: "denken" },
  { sleutel: "winst_stijl", doel: 1, tekst: "Win van de Aanvaller, Verdediger of Ruiler", route: "spelen" },
  { sleutel: "herhalen", doel: 10, tekst: "Herhaal 10 openingslijnen", route: "openingen/herhalen" },
];

export function weekUitdaging() {
  const week = dezeWeek();
  const [jaar, nr] = week.split("-W").map(Number);
  const u = UITDAGINGEN[(jaar * 53 + nr) % UITDAGINGEN.length];
  const eigen = profiel.week_eigen?.week === week ? profiel.week_eigen.gedaan : {};
  const anderen = profiel.week_anderen?.week === week ? profiel.week_anderen.gedaan : {};
  const gedaan = (eigen[u.sleutel] || 0) + (anderen[u.sleutel] || 0);
  return { ...u, week, gedaan: Math.min(gedaan, u.doel), gehaald: !!profiel.lessen?.[`uitdaging:${week}`] || gedaan >= u.doel };
}

export function checkUitdaging() {
  const u = weekUitdaging();
  const lessen = (profiel.lessen ||= {});
  if (u.gedaan >= u.doel && !lessen[`uitdaging:${u.week}`]) {
    lessen[`uitdaging:${u.week}`] = true;
    profiel.uitdaging_feest = u.tekst;
    return true;
  }
  return false;
}

// Kleurthema (warm, nacht, dag) op de pagina zetten
const KOPKLEUR = { warm: "#262421", nacht: "#121826", dag: "#f6f1e7" };
export function zetKleur() {
  const k = profiel.instellingen?.kleur || "warm";
  document.documentElement.dataset.kleur = k;
  document.documentElement.dataset.tekst = profiel.instellingen?.tekst || "normaal";
  document.documentElement.dataset.contrast = profiel.instellingen?.contrast ? "hoog" : "normaal";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", KOPKLEUR[k] || KOPKLEUR.warm);
}

// Confetti als je dagdoel gehaald is
export function confetti() {
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = window.devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.append(c);
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  const kleuren = ["#e8964a", "#5fae4c", "#d9675a", "#4f97d6", "#c9a227", "#9a72cf", "#3aa898", "#f0c850"];
  const snippers = Array.from({ length: 140 }, () => ({
    x: Math.random() * innerWidth, y: -Math.random() * innerHeight * 0.6 - 10, vx: (Math.random() - 0.5) * 120,
    vy: 120 + Math.random() * 160, hoek: Math.random() * 6.28, draai: (Math.random() - 0.5) * 16,
    b: 6 + Math.random() * 5, h: 4 + Math.random() * 3, kleur: kleuren[Math.floor(Math.random() * kleuren.length)],
  }));
  const start = performance.now();
  let vorige = start;
  const stap = (nu) => {
    const dt = Math.min(0.05, (nu - vorige) / 1000);
    vorige = nu;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const s of snippers) {
      s.x += (s.vx + 40 * Math.sin(s.hoek)) * dt; s.y += s.vy * dt; s.hoek += s.draai * dt;
      g.fillStyle = s.kleur;
      g.fillRect(s.x, s.y, Math.max(1, Math.abs(s.b * Math.cos(s.hoek))), s.h);
    }
    if (nu - start < 4500) requestAnimationFrame(stap); else c.remove();
  };
  requestAnimationFrame(stap);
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

/** Speel een partij verder vanuit een stelling (na een puzzel, les of openingslijn), met de coach. */
export function speelVerder(fen, kleur) {
  profiel.lopend = { fen, start_fen: fen, zetten: [], kleur, rating: profiel.computer_rating, auto: false,
    naam: "Verder spelen", coach: true, terugnames: 0, verder: true };
  bewaar();
  location.hash = "#spelen";
}
