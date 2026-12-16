// Service worker: bewaart alle bestanden op de telefoon, zodat de app zonder internet werkt.
// Verhoog VERSIE bij elke nieuwe uitgave; dan haalt de telefoon de nieuwe bestanden op.
const VERSIE = "schaaktrainer-v12";
const BESTANDEN = [
  "./", "index.html", "style.css", "manifest.webmanifest",
  "js/analyse.js", "js/app.js", "js/bord.js", "js/cursus.js", "js/eindspel.js", "js/engine.js", "js/geluid.js",
  "js/lessen.js", "js/opslag.js", "js/partij.js", "js/profiel.js", "js/puzzels.js", "js/race.js", "js/start.js",
  "js/sync.js", "js/uitleg.js", "js/week.js", "js/snel.js", "js/prestaties.js", "js/waarom.js", "js/zetanalyse.js", "js/weekplan.js", "js/opdracht.js", "js/denken.js", "data/denk.json", "js/reeksen.js", "js/boom.js", "js/doelen.js", "data/reeksen.json",
  "lib/chess.js", "lib/stockfish/stockfish-19-lite-single.js", "lib/stockfish/stockfish-19-lite-single.wasm",
  "data/puzzels.json", "data/cursus.json", "data/themas.json", "data/lessen.json", "data/eindspel.json",
  "iconen/icoon-192.png", "iconen/icoon-512.png", "iconen/icoon-maskable-512.png", "fonts/nunito.woff2",
  ...["w", "b"].flatMap((k) => ["P", "N", "B", "R", "Q", "K"].map((s) => `stukken/${k}${s}.png`)),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSIE).then((c) => c.addAll(BESTANDEN)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((namen) => Promise.all(namen.filter((n) => n !== VERSIE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Eerst uit de opslag op de telefoon (snel en offline), anders van internet
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;   // GitHub-sync: altijd live
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
