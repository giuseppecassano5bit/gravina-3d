// I fronti di una via (fase 3, C2): i lati delle sagome che la guardano, in ordine lungo la via, con ciò che il diorama sa
// già di ognuno. Usato da `facciata.mjs fronti --via` e da `pacchetto.mjs crea`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sagome, vie } from './sagome.mjs';
import { aLL } from './proiezione.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const dati = (f) => JSON.parse(fs.readFileSync(path.join(HERE, '../dati', f)));
const MAX = 14, MIN = 2;   // distanza massima dalla via e lunghezza minima di un fronte (m)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (v) => Math.hypot(v[0], v[1]);
const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
const tondo = (v) => Math.round(v * 10) / 10;
const siTagliano = (p, q, r, s) => cross(sub(q, p), sub(r, p)) * cross(sub(q, p), sub(s, p)) < 0
  && cross(sub(s, r), sub(p, r)) * cross(sub(s, r), sub(q, r)) < 0;
const dentro = (p, e, n) => p.reduce((c, [a, b], i) => { const [x, y] = p[(i + p.length - 1) % p.length]; return (b > n) !== (y > n) && e < ((x - a) * (n - b)) / (y - b) + a ? !c : c; }, false);

/** Il punto della via più vicino a m, con la distanza progressiva lungo i pezzi. */
function vicino(m, pezzi) {
  let best = null, s0 = 0;
  for (const punti of pezzi) {
    for (let i = 0; i + 1 < punti.length; i++) {
      const a = punti[i], d = sub(punti[i + 1], a), L = len(d);
      const t = L ? Math.max(0, Math.min(1, ((m[0] - a[0]) * d[0] + (m[1] - a[1]) * d[1]) / L / L)) : 0;
      const p = [a[0] + d[0] * t, a[1] + d[1] * t], dist = len(sub(m, p));
      if (!best || dist < best.dist) best = { p, dist, s: s0 + L * t, dir: L ? [d[0] / L, d[1] / L] : [1, 0] };
      s0 += L;
    }
  }
  return best;
}

/** I lati di un anello, uniti quando sono quasi allineati; a = sinistra e b = destra di chi guarda da fuori. */
function lati(anello) {
  let r = anello.slice();
  if (len(sub(r[0], r[r.length - 1])) < 0.01) r.pop();
  const area = r.reduce((s, p, i) => s + cross(p, r[(i + 1) % r.length]), 0);
  if (area < 0) r.reverse();   // antiorario: il fuori è a destra di P→Q
  const ang = (i) => { const d = sub(r[(i + 1) % r.length], r[i % r.length]); return Math.atan2(d[1], d[0]); };
  const piega = (i) => Math.abs(Math.atan2(Math.sin(ang(i) - ang(i - 1 + r.length)), Math.cos(ang(i) - ang(i - 1 + r.length)))) > 0.1;
  const capi = r.map((_, i) => i).filter(piega);
  return capi.map((i, k) => [r[i], r[capi[(k + 1) % capi.length]]]).filter(([a, b]) => len(sub(b, a)) >= MIN);
}

/** La riga di prospetti.json che copre il lato a–b (entro 80 cm), o -1. */
function riga(a, b, righe) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return righe.findIndex((r) => {
    const d = sub(r.b, r.a), L = len(d), u = [d[0] / L, d[1] / L];
    const fuori = (p) => Math.abs(cross(u, sub(p, r.a))), s = (m[0] - r.a[0]) * u[0] + (m[1] - r.a[1]) * u[1];
    return fuori(a) < 0.8 && fuori(b) < 0.8 && s > 0 && s < L;
  });
}

/** Altezza e tetto che il diorama usa oggi per la sagoma (stessa precedenza di src/edifici.js). */
function oggi(p, edifici, ctr, zone, tetti) {
  const r = len(sub(p[0], p[p.length - 1])) < 0.01 ? p.slice(0, -1) : p;
  const c = [0, 1].map((k) => r.reduce((s, v) => s + v[k], 0) / r.length);
  const ed = edifici.find((v) => len(sub(v.at, c)) < v.r);
  const inZona = zone.some(({ zona: [e0, n0, e1, n1] }) => c[0] > e0 && c[0] < e1 && c[1] > n0 && c[1] < n1);
  const q = ctr.find((v) => Math.abs(v[0] - c[0]) < 0.15 && Math.abs(v[1] - c[1]) < 0.15);
  const altezza = ed?.alto ? `${ed.alto} m (edifici.json)` : ed?.gronda ? `gronda ${ed.gronda} (edifici.json)`
    : q && inZona ? `${q[2]} m (CTR)` : q ? `stima (CTR ${q[2]} m, zona spenta)` : 'stima';
  const t = tetti.find(([e, n]) => dentro(r, e, n));
  const tetto = ed?.tetto || ed?.colore ? `${ed.tetto ?? ''} ${ed.colore ?? ''} (edifici.json)`.trim()
    : t ? `${t[3] ? 'coppi' : 'piano'} ${t[2]} (Earth)` : 'a caso';
  return { centro: [tondo(c[0]), tondo(c[1])], altezza, tetto };
}

/** Il nome della via di GEO che corrisponde a quello scritto (anche solo un pezzo, se è uno solo). */
function nomeVia(chiesta, tutte) {
  const q = chiesta.toLowerCase(), nomi = [...new Set(tutte.map((v) => v.nome).filter(Boolean))];
  const trovati = nomi.filter((n) => n.toLowerCase() === q);
  const parziali = trovati.length ? trovati : nomi.filter((n) => n.toLowerCase().includes(q));
  if (parziali.length !== 1) throw new Error(parziali.length ? `più vie: ${parziali.join(', ')}` : `nessuna via «${chiesta}»`);
  return parziali[0];
}

export async function fronti(chiesta, tratto = null) {
  const [S, V] = [await sagome(), await vie()];
  const via = nomeVia(chiesta, V), pezzi = V.filter((v) => v.nome === via).map((v) => v.punti);
  const edifici = dati('edifici.json').edifici, ctr = dati('ctr.json').altezze, zone = dati('ctr-zone.json').zone,
    tetti = dati('earth-tetti.json').tetti, righe = dati('prospetti.json').prospetti;
  const tutti = S.filter((p) => p.length > 2).map((p) => ({ p, lati: lati(p) }));
  const muri = S.flatMap((p) => p.map((a, i) => [a, p[(i + 1) % p.length]]));
  const out = [];
  for (const { p, lati: L } of tutti) {
    for (const [a, b] of L) {
      const d = sub(b, a), l = len(d), fuori = [d[1] / l, -d[0] / l];
      const visto = [0.5, 0.2, 0.8].map((t) => {
        const m = [a[0] + d[0] * t, a[1] + d[1] * t], v = vicino(m, pezzi);
        if (!v || v.dist > MAX) return null;
        const verso = sub(v.p, m);
        if ((verso[0] * fuori[0] + verso[1] * fuori[1]) / (len(verso) || 1) < 0.5) return null;
        const m0 = [m[0] + fuori[0] * 0.25, m[1] + fuori[1] * 0.25];
        return muri.some(([r, s]) => siTagliano(m0, v.p, r, s)) ? null : v;
      }).find(Boolean);
      if (!visto) continue;
      if (tratto) { const [e0, n0, e1, n1] = tratto, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (m[0] < Math.min(e0, e1) || m[0] > Math.max(e0, e1) || m[1] < Math.min(n0, n1) || m[1] > Math.max(n0, n1)) continue; }
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v = vicino(m, pezzi);
      const lato = cross(v.dir, sub(m, v.p)) > 0 ? 'sx' : 'dx';
      out.push({ a, b, lung: tondo(l), dist: tondo(v.dist), s: v.s, lato, cam: v.p.map(tondo), fuori, riga: riga(a, b, righe), ...oggi(p, edifici, ctr, zone, tetti) });
    }
  }
  out.sort((x, y) => x.lato.localeCompare(y.lato) || x.s - y.s);
  out.forEach((f, i) => { f.id = `F${String(i + 1).padStart(2, '0')}`; });
  return { via, fronti: out, righe };
}

export const linkStreetView = (cam, h) => {
  const [lat, lon] = aLL(...cam);
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}&heading=${Math.round(h)}&pitch=18&fov=90`;
};
export const linkEarth = (e, n) => { const [lat, lon] = aLL(e, n); return `https://earth.google.com/web/@${lat.toFixed(6)},${lon.toFixed(6)},350a,95d,35y,115h,55t,0r`; };

export function stampa({ via, fronti: F, righe }) {
  console.log(`${via}: ${F.length} fronti, ${F.filter((f) => f.riga < 0).length} senza riga (lato sx/dx andando nel verso dei pezzi di via)`);
  for (const f of F) {
    console.log(`${f.id} ${f.lato}  a [${f.a}]  b [${f.b}]  L ${f.lung} m  a ${f.dist} m dalla mezzeria · altezza ${f.altezza} · tetto ${f.tetto}`
      + (f.riga >= 0 ? `\n      già rilevato: n. ${f.riga} «${righe[f.riga].fonte}»` : ''));
  }
}
