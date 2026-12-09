// Proiezione di uno scatto di Street View e risolutore delle ancore (zona-villa).
// Usato da tools/facciata.mjs (--ancora) e da tools/test/confronto.mjs.
//
// Convenzioni (le stesse di facciata.mjs):
//   • coordinate locali del diorama: E = (lon − 16.4134)·84132, N = (lat − 40.8174)·111132, quota Z sopra la strada;
//   • heading in gradi dal nord in senso orario, pitch positivo verso l'alto;
//   • lunghezza focale in pixel f = altezza/2 per un fov verticale di 90° (così `raddrizza --sv` ha sempre ragionato).
//     NON è verificata contro Google: con ≥3 ancore `risolvi(..., { stimaF: true })` la ricava dalla foto.
import fs from 'node:fs';

export const aEN = (lat, lon) => [(lon - 16.4134) * 84132, (lat - 40.8174) * 111132];
export const aLL = (e, n) => [40.8174 + n / 111132, 16.4134 + e / 84132];
const RAD = Math.PI / 180;

/** Larghezza e altezza di un PNG o JPEG senza librerie. */
export function dimensioni(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  throw new Error(`formato di immagine non riconosciuto: ${file}`);
}

/**
 * Pixel (x, y) di un punto del mondo (E, N, quota sopra la strada) visto da `cam`.
 * cam = { e, n, occhio (m sopra la strada), h (heading), p (pitch), f (px), w, hh (px) }. Null se è dietro la camera.
 */
export function proietta(cam, E, N, Z = 0) {
  const de = E - cam.e, dn = N - cam.n, v = Z - cam.occhio;
  const fh = de * Math.sin(cam.h * RAD) + dn * Math.cos(cam.h * RAD), r = de * Math.cos(cam.h * RAD) - dn * Math.sin(cam.h * RAD);
  const z = fh * Math.cos(cam.p * RAD) + v * Math.sin(cam.p * RAD), u = -fh * Math.sin(cam.p * RAD) + v * Math.cos(cam.p * RAD);
  return z > 0.3 ? [cam.w / 2 + (cam.f * r) / z, cam.hh / 2 - (cam.f * u) / z] : null;
}

/** «px,py=E,N» o «px,py=E,N,Z» → { px, py, E, N, Z } */
export function leggiAncora(s) {
  const m = /^\s*([\d.]+)\s*,\s*([\d.]+)\s*=\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)(?:\s*,\s*(-?[\d.]+))?\s*$/.exec(s);
  if (!m) throw new Error(`ancora non valida «${s}»: serve px,py=E,N (o px,py=E,N,Z)`);
  return { px: +m[1], py: +m[2], E: +m[3], N: +m[4], Z: m[5] === undefined ? 0 : +m[5] };
}

/** Nelder–Mead minimale: minimizza fn(x) partendo da x0, con passi iniziali `passi`. */
function nelderMead(fn, x0, passi, iter = 600) {
  const n = x0.length;
  let S = [x0, ...x0.map((_, i) => x0.map((v, k) => (k === i ? v + passi[i] : v)))].map((x) => ({ x, f: fn(x) }));
  for (let t = 0; t < iter; t++) {
    S.sort((a, b) => a.f - b.f);
    const c = x0.map((_, k) => S.slice(0, n).reduce((s, p) => s + p.x[k], 0) / n), peggio = S[n];
    const mix = (a) => c.map((v, k) => v + a * (peggio.x[k] - v));
    const rifl = mix(-1), fr = fn(rifl);
    if (fr < S[0].f) { const esp = mix(-2), fe = fn(esp); S[n] = fe < fr ? { x: esp, f: fe } : { x: rifl, f: fr }; }
    else if (fr < S[n - 1].f) S[n] = { x: rifl, f: fr };
    else {
      const con = mix(fr < peggio.f ? -0.5 : 0.5), fc = fn(con);
      if (fc < Math.min(fr, peggio.f)) S[n] = { x: con, f: fc };
      else S = S.map((p, i) => (i ? { x: p.x.map((v, k) => S[0].x[k] + 0.5 * (v - S[0].x[k])), f: 0 } : p)).map((p, i) => (i ? { ...p, f: fn(p.x) } : p));
    }
  }
  S.sort((a, b) => a.f - b.f);
  return S[0];
}

/**
 * Ricava la posizione vera dello scatto dalle ancore (punti di cui si conosce E,N,Z e il pixel).
 * Fissi: heading, pitch, dimensioni; liberi: E,N della camera. Opzionali: stimaF (focale) e stimaOcchio (altezza della camera).
 * `inizio` = [E, N] di partenza (di solito la posizione del pano letta dall'URL).
 * Restituisce { cam, residui: [px per ancora], rms }.
 */
export function risolvi({ ancore, h, p, w, hh, f, occhio = 2.5, inizio, stimaF = false, stimaOcchio = false }) {
  if (ancore.length < 1) throw new Error('serve almeno 1 ancora (meglio 2 o più: con una sola non c\'è controllo di coerenza)');
  const lib = 2 + (stimaF ? 1 : 0) + (stimaOcchio ? 1 : 0);
  if (ancore.length * 2 < lib + 1) throw new Error(`con ${ancore.length} ancore non si possono stimare ${lib} incognite: servono più punti`);
  const mk = (x) => ({ e: x[0], n: x[1], occhio: stimaOcchio ? x[stimaF ? 3 : 2] : occhio, h, p, f: stimaF ? x[2] : f, w, hh });
  const costo = (x) => {
    const cam = mk(x);
    if (cam.f < 100 || cam.occhio < 0.5 || cam.occhio > 6) return 1e12;
    let s = 0;
    for (const a of ancore) { const q = proietta(cam, a.E, a.N, a.Z); if (!q) return 1e12; s += (q[0] - a.px) ** 2 + (q[1] - a.py) ** 2; }
    return s;
  };
  const x0 = [...inizio, ...(stimaF ? [f] : []), ...(stimaOcchio ? [occhio] : [])];
  const passi = [4, 4, ...(stimaF ? [f * 0.2] : []), ...(stimaOcchio ? [0.5] : [])];
  let best = nelderMead(costo, x0, passi);
  for (let k = 0; k < 4; k++) { const b = nelderMead(costo, best.x, passi.map((v) => v / (2 + k))); if (b.f < best.f) best = b; }
  const cam = mk(best.x);
  const residui = ancore.map((a) => { const q = proietta(cam, a.E, a.N, a.Z); return q ? Math.hypot(q[0] - a.px, q[1] - a.py) : Infinity; });
  return { cam, residui, rms: Math.sqrt(best.f / ancore.length) };
}
