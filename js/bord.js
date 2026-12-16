// Het schaakbord: tekenen, tikken of slepen, pijlen, promotiekeuze en een korte animatie.
import { profiel } from "./opslag.js";

const LIJNEN = "abcdefgh";
export const PIJL = { groen: "rgba(90,170,80,.8)", rood: "rgba(220,80,70,.75)", blauw: "rgba(80,140,220,.75)", oranje: "rgba(240,150,40,.8)" };

export function stukPlaatje(kleur, type) {
  return `stukken/${kleur}${type.toUpperCase()}.png`;
}

export class Bord {
  /**
   * houder: element waar het bord in komt
   * opties.magZetten(): welke kleur nu mag zetten ('w' / 'b') of null
   * opties.opZet(van, naar, promotie): wordt aangeroepen bij een zet
   */
  constructor(houder, opties) {
    this.opties = opties;
    this.chess = null;
    this.orientatie = "w";
    this.laatste = null;
    this.pijlen = [];
    this.hintVeld = null;
    this.markeringen = new Set();   // velden die je aantikt (denkcheck): opties.opTik(veld) beslist
    this.verborgen = new Set();     // stuksoorten die niet getekend worden (blinddoek)
    this.gekozen = null;
    this.wrap = document.createElement("div");
    this.wrap.className = "bord-wrap";
    this.el = document.createElement("div");
    this.el.className = `bord ${profiel.instellingen.bord || "bruin"}-thema`;
    this.wrap.append(this.el);
    houder.append(this.wrap);
    this.velden = [];
    for (let i = 0; i < 64; i++) {
      const v = document.createElement("div");
      this.el.append(v);
      this.velden.push(v);
    }
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("viewBox", "0 0 8 8");
    this.svg.classList.add("pijlen");
    this.el.append(this.svg);
    if (location.search.includes("test")) window.testBord = this;   // alleen voor de automatische test
    this.el.addEventListener("pointerdown", (e) => this.neer(e));
    this.el.addEventListener("pointermove", (e) => this.beweeg(e));
    this.el.addEventListener("pointerup", (e) => this.los(e));
    this.el.addEventListener("pointercancel", () => this.stopSlepen());
    this.el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // ---------- coördinaten ----------
  veldOp(i) {   // index 0..63 in het raster -> veldnaam
    const r = Math.floor(i / 8), c = i % 8;
    return this.orientatie === "w" ? LIJNEN[c] + (8 - r) : LIJNEN[7 - c] + (r + 1);
  }

  plek(veld) {  // veldnaam -> [kolom, rij] in het raster
    const c = LIJNEN.indexOf(veld[0]), r = Number(veld[1]);
    return this.orientatie === "w" ? [c, 8 - r] : [7 - c, r - 1];
  }

  veldBij(e) {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8);
    const y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.veldOp(y * 8 + x);
  }

  doelen(van) {
    return this.chess.moves({ square: van, verbose: true }).map((z) => z.to);
  }

  // ---------- tekenen ----------
  teken(chess, anim = null) {
    if (chess) this.chess = chess;
    const ch = this.chess;
    const doelen = this.gekozen ? new Set(this.doelen(this.gekozen)) : new Set();
    const schaakVeld = ch.inCheck() ? this.koningVan(ch.turn()) : null;
    for (let i = 0; i < 64; i++) {
      const veld = this.veldOp(i);
      const v = this.velden[i];
      const c = LIJNEN.indexOf(veld[0]), r = Number(veld[1]);
      const stuk = ch.get(veld);
      let klassen = "veld " + ((c + r) % 2 === 1 ? "l" : "d");
      if (this.laatste && (veld === this.laatste.from || veld === this.laatste.to)) klassen += " laatst";
      if (veld === this.gekozen) klassen += " gekozen";
      if (veld === schaakVeld) klassen += " schaak";
      if (veld === this.hintVeld) klassen += " hint";
      if (this.markeringen.has(veld)) klassen += " gemarkeerd";
      if (doelen.has(veld)) klassen += " doel" + (stuk ? " bezet" : "");
      v.className = klassen;
      let html = "";
      if (i % 8 === 0) html += `<span class="co rij">${veld[1]}</span>`;
      if (i >= 56) html += `<span class="co lijn">${veld[0]}</span>`;
      if (stuk && !this.verborgen.has(stuk.type)) html += `<img class="stuk" src="${stukPlaatje(stuk.color, stuk.type)}" alt="" draggable="false">`;
      v.innerHTML = html;
    }
    if (anim) this.animeer(anim.from, anim.to);
    this.tekenPijlen();
  }

  // Laat een veld even groen (goed) of rood (fout) oplichten
  flits(veld, goed = true) {
    const [c, r] = this.plek(veld);
    const f = document.createElement("div");
    f.className = "flits " + (goed ? "goed" : "fout");
    f.style.left = c * 12.5 + "%";
    f.style.top = r * 12.5 + "%";
    this.el.append(f);
    setTimeout(() => f.remove(), 850);
  }

  koningVan(kleur) {
    for (const rij of this.chess.board()) for (const s of rij) if (s && s.type === "k" && s.color === kleur) return s.square;
    return null;
  }

  animeer(van, naar) {
    const [c1, r1] = this.plek(van), [c2, r2] = this.plek(naar);
    const img = this.velden[r2 * 8 + c2].querySelector(".stuk");
    if (!img) return;
    img.style.transition = "none";
    img.style.transform = `translate(${(c1 - c2) * 100}%, ${(r1 - r2) * 100}%)`;
    img.style.zIndex = 6;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      img.style.transition = "transform .16s ease-out";
      img.style.transform = "";
    }));
  }

  tekenPijlen() {
    let s = "";
    for (const { van, naar, kleur } of this.pijlen) {
      const [c1, r1] = this.plek(van), [c2, r2] = this.plek(naar);
      const x1 = c1 + 0.5, y1 = r1 + 0.5, x2 = c2 + 0.5, y2 = r2 + 0.5;
      const hoek = Math.atan2(y2 - y1, x2 - x1), kop = 0.42;
      const ex = x2 - Math.cos(hoek) * kop * 0.8, ey = y2 - Math.sin(hoek) * kop * 0.8;
      const lx = x2 - Math.cos(hoek - 0.5) * kop, ly = y2 - Math.sin(hoek - 0.5) * kop;
      const rx = x2 - Math.cos(hoek + 0.5) * kop, ry = y2 - Math.sin(hoek + 0.5) * kop;
      const k = PIJL[kleur] || kleur;
      s += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${k}" stroke-width=".17" stroke-linecap="round"/>`;
      s += `<polygon points="${x2},${y2} ${lx},${ly} ${rx},${ry}" fill="${k}"/>`;
    }
    this.svg.innerHTML = s;
  }

  // ---------- invoer ----------
  neer(e) {
    const veld = this.veldBij(e);
    if (veld && this.opties.opTik?.(veld)) { e.preventDefault(); return; }
    const kleur = this.opties.magZetten();
    if (!veld || !kleur || this.promotieOpen) return;
    e.preventDefault();
    if (this.gekozen && this.gekozen !== veld && this.doelen(this.gekozen).includes(veld)) {
      this.probeer(this.gekozen, veld);
      return;
    }
    const stuk = this.chess.get(veld);
    if (stuk && stuk.color === kleur && this.chess.turn() === kleur) {
      this.gekozen = veld;
      this.druk = { x: e.clientX, y: e.clientY, veld };
      this.el.setPointerCapture(e.pointerId);
    } else {
      this.gekozen = null;
    }
    this.teken();
  }

  beweeg(e) {
    if (!this.druk) return;
    if (!this.sleep) {
      if (Math.hypot(e.clientX - this.druk.x, e.clientY - this.druk.y) < 6) return;
      const [c, r] = this.plek(this.druk.veld);
      const img = this.velden[r * 8 + c].querySelector(".stuk");
      if (!img) return;
      const maat = this.el.getBoundingClientRect().width / 8;
      this.sleep = document.createElement("img");
      this.sleep.src = img.src;
      this.sleep.className = "sleep";
      this.sleep.style.width = this.sleep.style.height = maat * 1.15 + "px";
      document.body.append(this.sleep);
      img.classList.add("weg");
    }
    this.sleep.style.left = e.clientX + "px";
    this.sleep.style.top = e.clientY + "px";
  }

  los(e) {
    if (!this.druk) return;
    const gesleept = !!this.sleep;
    const van = this.druk.veld;
    this.stopSlepen();
    if (gesleept) {
      const naar = this.veldBij(e);
      if (naar && naar !== van && this.doelen(van).includes(naar)) this.probeer(van, naar, false);
      else this.teken();
    }
  }

  stopSlepen() {
    if (this.sleep) this.sleep.remove();
    this.sleep = null;
    this.druk = null;
  }

  async probeer(van, naar, anim = true) {
    const zetten = this.chess.moves({ square: van, verbose: true }).filter((z) => z.to === naar);
    if (!zetten.length) return;
    let promotie;
    if (zetten.some((z) => z.promotion)) {
      promotie = await this.kiesPromotie(this.chess.turn());
      if (!promotie) { this.gekozen = null; this.teken(); return; }
    }
    this.gekozen = null;
    this.hintVeld = null;
    this.opties.opZet(van, naar, promotie, anim);
  }

  kiesPromotie(kleur) {
    return new Promise((klaar) => {
      this.promotieOpen = true;
      const laag = document.createElement("div");
      laag.className = "promotie";
      for (const t of ["q", "r", "b", "n"]) {
        const b = document.createElement("button");
        b.innerHTML = `<img src="${stukPlaatje(kleur, t)}" alt="${t}">`;
        b.onclick = (e) => { e.stopPropagation(); sluit(t); };
        laag.append(b);
      }
      laag.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (e.target === laag) sluit(null); });
      const sluit = (t) => { laag.remove(); this.promotieOpen = false; klaar(t); };
      this.el.append(laag);
    });
  }
}
