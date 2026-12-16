// Voortgang synchroniseren met de pc-versie, via een geheime gist op GitHub.
// Zelfde regels als sync.py in de pc-versie: zie daar voor de uitleg van het gedeelde formaat.
import { bewaar, dezeWeek, profiel } from "./opslag.js";

const OMSCHRIJVING = "Schaaktrainer sync (niet verwijderen)";
const BESTAND = "schaaktrainer.json";
const TOKEN_SLEUTEL = "schaaktrainer-token";   // apart bewaard: komt nooit in een back-up of in de gist
const MAX_GESCHIEDENIS = 10000;

export const heeftToken = () => !!localStorage.getItem(TOKEN_SLEUTEL);
export const zetToken = (t) => (t ? localStorage.setItem(TOKEN_SLEUTEL, t.trim()) : localStorage.removeItem(TOKEN_SLEUTEL));

async function api(methode, pad, data) {
  const r = await fetch("https://api.github.com" + pad, {
    method: methode,
    headers: { Authorization: `Bearer ${localStorage.getItem(TOKEN_SLEUTEL)}`, Accept: "application/vnd.github+json",
      ...(data ? { "Content-Type": "application/json" } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (r.status === 401) throw new Error("De GitHub-sleutel klopt niet (meer).");
  if (!r.ok) throw new Error(`GitHub gaf fout ${r.status}.`);
  return r.status === 204 ? null : r.json();
}

async function leesGist(id) {
  const g = await api("GET", `/gists/${id}`);
  const f = g.files[BESTAND];
  if (!f) return null;
  if (f.truncated) return (await fetch(f.raw_url)).json();
  return JSON.parse(f.content);
}

async function zoekGist() {
  for (let pagina = 1; ; pagina++) {
    const lijst = await api("GET", `/gists?per_page=100&page=${pagina}`);
    const g = lijst.find((x) => x.description === OMSCHRIJVING && x.files[BESTAND]);
    if (g) return g.id;
    if (lijst.length < 100) return null;
  }
}

// lijsten die per item worden samengevoegd: [sleutel, score] — de versie met de meeste activiteit wint (zoals sync.py)
const LIJSTEN = {
  herspelen: ["fen", (e) => [e.pogingen || 0, e.volgende || 0]],
  doelen: ["id", (e) => [e.weg ? 1 : 0, e.gehaald ? 1 : 0]],
};
const groter = (x, y) => x[0] - y[0] || x[1] - y[1];

// ---------- telefoonprofiel <-> gedeeld formaat ----------
function naarGedeeld(p) {
  p.dagen_eigen ||= JSON.parse(JSON.stringify(p.dagen || {}));
  p.apparaat_id ||= "tel-" + Math.random().toString(16).slice(2, 10);
  for (const x of p.partijen) x.sleutel ||= `web-${x.datum}`;
  return {
    versie: 1,
    apparaten: { [p.apparaat_id]: { naam: "telefoon", dagen: p.dagen_eigen, laatst: Date.now(),
      ...(p.week_eigen ? { week: p.week_eigen } : {}) } },
    puzzels: { rating: p.rating, gespeeld: p.gespeeld, themas: p.themas,
      laatste: Math.max(0, ...p.geschiedenis.map((g) => g.tijd)) },
    geschiedenis: p.geschiedenis, gedaan: p.gedaan, cursus: p.cursus,
    eigen_puzzels: p.eigen_puzzels || [],
    partijen: p.partijen.map(({ analyse, ...x }) => x),
    computer: { rating: p.computer_rating, tijd: p.computer_tijd || 0 },
    snel: p.snel || {}, eindspel: p.eindspel || {}, lessen: p.lessen || {},
    ...(p.weekplan ? { weekplan: p.weekplan } : {}),
    ...(p.denkcheck ? { denkcheck: p.denkcheck } : {}),
    ...Object.fromEntries(Object.keys(LIJSTEN).filter((k) => p[k]?.length).map((k) => [k, p[k]])),
  };
}

function vanGedeeld(p, g) {
  Object.assign(p, { rating: g.puzzels.rating, gespeeld: g.puzzels.gespeeld, themas: g.puzzels.themas,
    geschiedenis: g.geschiedenis, gedaan: g.gedaan, cursus: g.cursus, eigen_puzzels: g.eigen_puzzels,
    computer_rating: g.computer.rating, computer_tijd: g.computer.tijd, snel: g.snel, eindspel: g.eindspel, lessen: g.lessen });
  const analyses = Object.fromEntries(p.partijen.filter((x) => x.analyse).map((x) => [x.sleutel, x.analyse]));
  p.partijen = g.partijen.map((x) => (analyses[x.sleutel] ? { ...x, analyse: analyses[x.sleutel] } : { ...x }));
  p.dagen = dagenSamen(g.apparaten);
  if (g.weekplan) p.weekplan = g.weekplan;
  if (g.denkcheck) p.denkcheck = g.denkcheck;
  for (const k of Object.keys(LIJSTEN)) if (g[k]?.length) p[k] = g[k];
  p.week_anderen = weekAnderen(g.apparaten, p.apparaat_id);
}

/** Wat de andere apparaten (de pc) deze week voor het weekplan deden, opgeteld. */
export function weekAnderen(apparaten, eigenId) {
  const week = dezeWeek(), gedaan = {};
  for (const [id, a] of Object.entries(apparaten))
    if (id !== eigenId && a.week?.week === week)
      for (const [k, n] of Object.entries(a.week.gedaan || {})) gedaan[k] = (gedaan[k] || 0) + n;
  return { week, gedaan };
}

const weekGetal = (w) => { const [j, n] = w.split("-W"); return Number(j) * 100 + Number(n); };

// ---------- samenvoegen ----------
function dagenSamen(apparaten) {
  const dagen = {};
  for (const a of Object.values(apparaten)) for (const [datum, d] of Object.entries(a.dagen || {})) {
    const doel = (dagen[datum] ||= { puzzels: 0, partijen: 0 });
    for (const [k, v] of Object.entries(d)) doel[k] = (doel[k] || 0) + v;
  }
  return dagen;
}

const activiteit = (x) => [(x.goed || 0) + (x.fout || 0), x.volgende || 0];
const groterOfGelijk = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);

export function voegSamen(a, b) {
  if (!b) return a;
  const m = { versie: 1 };
  m.apparaten = { ...b.apparaten };
  for (const [k, v] of Object.entries(a.apparaten))
    if (!m.apparaten[k] || (v.laatst || 0) >= (m.apparaten[k].laatst || 0)) m.apparaten[k] = v;
  const gezien = new Set(), gesch = [];
  for (const g of [...a.geschiedenis, ...b.geschiedenis].sort((x, y) => x.tijd - y.tijd)) {
    const s = `${g.id}|${Math.round(g.tijd / 1000)}`;
    if (!gezien.has(s)) { gezien.add(s); gesch.push(g); }
  }
  m.geschiedenis = gesch.slice(-MAX_GESCHIEDENIS);
  const nieuwste = (a.puzzels.laatste || 0) >= (b.puzzels.laatste || 0) ? a.puzzels : b.puzzels;
  m.puzzels = { ...nieuwste, gespeeld: Math.max(a.puzzels.gespeeld, b.puzzels.gespeeld, gesch.length),
    laatste: Math.max(a.puzzels.laatste || 0, b.puzzels.laatste || 0) };
  m.gedaan = [...new Set([...b.gedaan, ...a.gedaan])];
  m.cursus = {};
  for (const cid of new Set([...Object.keys(a.cursus), ...Object.keys(b.cursus)])) {
    const la = a.cursus[cid] || {}, lb = b.cursus[cid] || {};
    m.cursus[cid] = {};
    for (const i of new Set([...Object.keys(la), ...Object.keys(lb)])) {
      const x = la[i], y = lb[i];
      m.cursus[cid][i] = !y ? x : !x ? y
        : groterOfGelijk([x.gespeeld || 0, x.volgende || 0], [y.gespeeld || 0, y.volgende || 0]) ? x : y;
    }
  }
  const perFen = {};
  for (const e of [...b.eigen_puzzels, ...a.eigen_puzzels])
    if (!perFen[e.fen] || groterOfGelijk(activiteit(e), activiteit(perFen[e.fen]))) perFen[e.fen] = e;
  m.eigen_puzzels = Object.values(perFen);
  const perSleutel = {};
  for (const x of [...b.partijen, ...a.partijen]) perSleutel[x.sleutel] = x;
  m.partijen = Object.values(perSleutel).sort((x, y) => x.datum - y.datum);
  m.computer = a.computer.tijd >= b.computer.tijd ? a.computer : b.computer;
  m.snel = {};
  for (const k of new Set([...Object.keys(a.snel), ...Object.keys(b.snel)])) m.snel[k] = Math.max(a.snel[k] || 0, b.snel[k] || 0);
  m.eindspel = {};
  for (const k of new Set([...Object.keys(a.eindspel), ...Object.keys(b.eindspel)])) {
    const x = a.eindspel[k] || {}, y = b.eindspel[k] || {};
    const r = { pogingen: Math.max(x.pogingen || 0, y.pogingen || 0), gelukt: Math.max(x.gelukt || 0, y.gelukt || 0) };
    const records = [x.record, y.record].filter(Boolean);
    if (records.length) r.record = Math.min(...records);
    m.eindspel[k] = r;
  }
  m.lessen = { ...b.lessen, ...a.lessen };
  // weekplan: nieuwste week wint; binnen dezelfde week het plan dat het eerst gemaakt is (zoals sync.py)
  const plannen = [a.weekplan, b.weekplan].filter(Boolean);
  if (plannen.length) m.weekplan = plannen.sort((x, y) => weekGetal(y.week) - weekGetal(x.week) || (x.gemaakt || 0) - (y.gemaakt || 0))[0];
  for (const [k, [sleutel, score]] of Object.entries(LIJSTEN)) {
    if (!a[k]?.length && !b[k]?.length) continue;
    const per = {};
    for (const e of [...(b[k] || []), ...(a[k] || [])])
      if (!per[e[sleutel]] || groter(score(e), score(per[e[sleutel]])) >= 0) per[e[sleutel]] = e;
    m[k] = Object.values(per);
  }
  const dc = [a.denkcheck, b.denkcheck].filter(Boolean);
  if (dc.length) m.denkcheck = dc.sort((x, y) => (y.gedaan || 0) - (x.gedaan || 0))[0];
  return m;
}

let bezig = null;
/** Synchroniseert; geeft een korte tekst terug. Gooit een fout als het niet lukt. */
export function synchroniseer() {
  if (bezig) return bezig;
  bezig = (async () => {
    if (!heeftToken()) throw new Error("Nog geen GitHub-sleutel ingesteld.");
    const s = (profiel.sync ||= {});
    const eigen = naarGedeeld(profiel);
    const voor = JSON.stringify(profiel);
    const gistId = s.gist || (await zoekGist());
    const opGist = gistId ? await leesGist(gistId) : null;
    const samen = voegSamen(eigen, opGist);
    const inhoud = JSON.stringify(samen);
    let id = gistId;
    if (id) await api("PATCH", `/gists/${id}`, { files: { [BESTAND]: { content: inhoud } } });
    else id = (await api("POST", "/gists", { description: OMSCHRIJVING, public: false, files: { [BESTAND]: { content: inhoud } } })).id;
    // Alleen overnemen als je intussen niets gedaan hebt; anders zou dat verloren gaan
    // (wat in de gist staat, komt de volgende keer alsnog binnen).
    if (JSON.stringify(profiel) === voor) vanGedeeld(profiel, samen);
    s.gist = id;
    s.laatst = Date.now();
    bewaar();
    return `${samen.puzzels.gespeeld} puzzels, ${samen.partijen.length} partijen`;
  })().finally(() => { bezig = null; });
  return bezig;
}
