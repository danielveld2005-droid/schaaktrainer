// Stockfish (lite, één thread) draait in een Web Worker op de telefoon zelf: geen internet nodig.
// Opdrachten gaan één voor één; elke analyse geeft een belofte (Promise) terug.

class Engine {
  constructor() {
    this.worker = null;
    this.rij = Promise.resolve();
    this.luisteraar = null;
  }

  start() {
    if (this.worker) return this.klaar;
    this.worker = new Worker(new URL("../lib/stockfish/stockfish-19-lite-single.js", import.meta.url));
    this.worker.onmessage = (e) => this.luisteraar && this.luisteraar(String(e.data));
    this.klaar = this.wachtOp("uci", (r) => r === "uciok")
      .then(() => this.wachtOp("isready", (r) => r === "readyok"));
    return this.klaar;
  }

  // stuur een opdracht en wacht tot een regel aan `einde` voldoet; verzamelt alle regels
  wachtOp(opdracht, einde) {
    return new Promise((klaar) => {
      const regels = [];
      this.luisteraar = (r) => {
        regels.push(r);
        if (einde(r)) { this.luisteraar = null; klaar(regels); }
      };
      this.worker.postMessage(opdracht);
    });
  }

  /**
   * Analyse van een stelling.
   * opties: diepte, multipv, zetten (alleen deze zetten bekijken, 'searchmoves'), tijd (ms, maximum)
   * Geeft [{score: {cp} of {mate}, pv: [uci...]}...] terug, gesorteerd (beste eerst), score vanuit wie aan zet is.
   */
  analyse(fen, { diepte = 12, multipv = 1, zetten = null, tijd = null } = {}) {
    const taak = this.rij.then(async () => {
      await this.start();
      this.worker.postMessage("ucinewgame");
      this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
      this.worker.postMessage(`position fen ${fen}`);
      let go = `go depth ${diepte}`;
      if (tijd) go += ` movetime ${tijd}`;
      if (zetten && zetten.length) go += ` searchmoves ${zetten.join(" ")}`;
      const regels = await this.wachtOp(go, (r) => r.startsWith("bestmove"));
      return leesInfo(regels, multipv);
    });
    this.rij = taak.catch(() => {});
    return taak;
  }
}

function leesInfo(regels, multipv) {
  const lijnen = {};
  for (const r of regels) {
    if (!r.startsWith("info") || !r.includes(" pv ")) continue;
    const delen = r.split(" ");
    const nr = delen.includes("multipv") ? Number(delen[delen.indexOf("multipv") + 1]) : 1;
    const i = delen.indexOf("score");
    const score = delen[i + 1] === "mate" ? { mate: Number(delen[i + 2]) } : { cp: Number(delen[i + 2]) };
    if (delen[i + 3] === "lowerbound" || delen[i + 3] === "upperbound") continue;
    lijnen[nr] = { score, pv: delen.slice(delen.indexOf("pv") + 1) };
  }
  const uit = [];
  for (let n = 1; n <= multipv; n++) if (lijnen[n]) uit.push(lijnen[n]);
  if (!uit.length) {
    const best = regels.find((r) => r.startsWith("bestmove"));
    const zet = best && best.split(" ")[1];
    if (zet && zet !== "(none)") uit.push({ score: { cp: 0 }, pv: [zet] });
  }
  return uit;
}

export const engine = new Engine();

// ---------- rekenhulpjes ----------
// score in centipionnen; mat wordt een heel groot getal
export function cp(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 10000 - score.mate : -10000 - score.mate;
  return score.cp;
}

// winkans in procent (dezelfde formule als Lichess en de pc-versie)
export function winkans(c) {
  c = Math.max(-3000, Math.min(3000, c));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}
