// Korte geluidjes, gemaakt met de Web Audio API (geen geluidsbestanden nodig).
import { profiel } from "./opslag.js";

let ctx = null;

function toon(freq, duur, type = "sine", volume = 0.18, start = 0) {
  if (!profiel.instellingen.geluid) return;
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + duur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duur);
}

export function speel(soort) {
  try {
    if (soort === "zet") toon(220, 0.07, "triangle", 0.25);
    else if (soort === "slag") { toon(180, 0.09, "triangle", 0.3); toon(120, 0.08, "triangle", 0.2, 0.03); }
    else if (soort === "schaak") { toon(660, 0.12, "square", 0.08); }
    else if (soort === "goed") { toon(660, 0.12); toon(880, 0.18, "sine", 0.18, 0.1); }
    else if (soort === "fout") { toon(200, 0.25, "sawtooth", 0.08); }
    else if (soort === "einde") { toon(523, 0.15); toon(659, 0.15, "sine", 0.18, 0.12); toon(784, 0.3, "sine", 0.18, 0.24); }
  } catch { /* geen geluid mogelijk: niet erg */ }
}

// Het juiste geluid bij een zet (resultaat van chess.move)
export function speelZet(zet, schaak) {
  speel(schaak ? "schaak" : zet.captured ? "slag" : "zet");
}
