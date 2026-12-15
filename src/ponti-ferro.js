// I due ponti ferroviari ad arcate sulla lama della Pineta (15/12/2026): RFI in primo piano, FAL dietro.
import * as THREE from 'three';
import { lerp } from './util.js';
import { Terrain } from './terreno.js';
import { Muri } from './muri.js';

/**
 * Asse e quota del ferro dalla CTR (GEO.rails). Arcate misurate sulla vista di Earth «Foto 3» (15/12/2026), intersecando i raggi della foto
 * col piano della facciata: RFI campate da 17 m e luci da 13,5; FAL campate da 14 m e luci da 11. Errore circa mezzo metro. INDICATIVE le tre
 * arcate della FAL dalla parte della strada, coperte dagli alberi (`finte`: stesso passo delle quattro che si vedono), e lo spessore dei ponti.
 * Tutto nella mesh dei riquadri: nessuna draw call in più.
 */
const PontiFerro = {
  ARCHI: [
    { nome: 'RFI', asse: [[56, 1212], [64, 1195], [74, 1179], [93, 1152], [104, 1138], [116, 1123]], centri: [27.4, 44.3, 61.2, 78.6, 96], r: 6.75, chiave: 2.3 },
    { nome: 'FAL', asse: [[202, 1119], [200, 1143], [193, 1183], [184, 1210], [173, 1226]], centri: [12.6, 26.8, 41, 55.1, 69.5, 83.2, 97.3], r: 5.5, chiave: 1.9, finte: 3 },
  ],
  W: 2.35,                  // m: mezza larghezza (come l'impalcato di Tiles._viaduct)

  /** Il ponte ad arcate di cui fa parte la linea, o null. */
  di(line) {
    if (line._arcate !== undefined) return line._arcate;
    const vicino = ([e, n]) => line.pts.some((p) => Math.hypot(p[0] - e, p[1] - n) < 3);
    const p = line.bridge ? this.ARCHI.find((a) => vicino(a.asse[0]) || vicino(a.asse[a.asse.length - 1])) ?? null : null;
    if (p) (p.linee ??= []).push(line);
    return (line._arcate = p);
  },
  /** Prepara ascisse e quote del ferro lungo l'asse. */
  prepara(linee) {
    for (const l of linee) this.di(l);
    for (const p of this.ARCHI) {
      p.s = [0];
      for (let i = 1; i < p.asse.length; i++) p.s.push(p.s[i - 1] + Math.hypot(p.asse[i][0] - p.asse[i - 1][0], p.asse[i][1] - p.asse[i - 1][1]));
      p.L = p.s[p.s.length - 1];
    }
    this.ok = true;
  },
  punto(p, s) {
    const i = Math.max(0, Math.min(p.s.length - 2, p.s.findIndex((x) => x > s) - 1)), j = s >= p.L ? p.s.length - 2 : i, k = (s - p.s[j]) / (p.s[j + 1] - p.s[j]);
    return [lerp(p.asse[j][0], p.asse[j + 1][0], k), lerp(p.asse[j][1], p.asse[j + 1][1], k)];
  },
  ferro(p, s) {
    const [e, n] = this.punto(p, s);
    let d0 = Infinity, y = 0;
    for (const L of p.linee ?? []) for (let i = 0; i + 1 < L.pts.length; i++) {
      const A = L.pts[i], B = L.pts[i + 1], l2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1, k = Math.max(0, Math.min(1, ((e - A[0]) * (B[0] - A[0]) + (n - A[1]) * (B[1] - A[1])) / l2));
      const d = Math.hypot(A[0] + (B[0] - A[0]) * k - e, A[1] + (B[1] - A[1]) * k - n);
      if (d < d0) { d0 = d; y = lerp(L.ys[i], L.ys[i + 1], k); }
    }
    return y;
  },

  /** Le campate che cadono nel riquadro t: ognuna è dritta, da metà pila a metà pila; ai capi le spalle piene. */
  build(t, tb, Tiles) {
    if (!this.ok) this.prepara(Tiles.railLines ?? []);
    const pal = this._pal ??= { muro: new THREE.Color('#d6ccb4'), dentro: new THREE.Color('#a79c85'), pila: new THREE.Color('#e0d7c0') };
    for (const p of this.ARCHI) {
      if (!p.linee) continue;
      const C = p.centri, tagli = [0, C[0] - p.r - 1.6, ...C.slice(1).map((c, i) => (c + C[i]) / 2), C[C.length - 1] + p.r + 1.6, p.L];
      for (let k = 0; k + 1 < tagli.length; k++) {
        const s0 = tagli[k], s1 = tagli[k + 1];
        if (s1 - s0 < 0.5) continue;
        const A = this.punto(p, s0), B = this.punto(p, s1);
        if (Tiles.at((A[0] + B[0]) / 2, (A[1] + B[1]) / 2) !== t) continue;
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], ya = this.ferro(p, s0), yb = this.ferro(p, s1), arco = k > 0 && k <= C.length;
        const suolo = (s) => { const e = A[0] + u[0] * s, n = A[1] + u[1] * s; let y = Infinity; for (const q of [-3, 0, 3]) for (const d of [-2.4, 0, 2.4]) y = Math.min(y, Terrain.heightAt(e + u[0] * q - u[1] * d, n + u[1] * q + u[0] * d)); return y - 1.2; };
        const sopra = (s) => lerp(ya, yb, s / L) - 0.5;
        const c = arco ? ((C[k - 1] - s0) / (s1 - s0)) * L : 0;
        // l'arco si appoggia sul terreno dove la collina sale sopra l'imposta
        const luci = arco ? [{ s: c, r: p.r, imposta: sopra(c) - p.chiave + 0.5 - p.r }] : [];
        Muri.arcata(tb, { o: A, u, L, w: this.W, sopra, sotto: (s) => Math.min(suolo(s), sopra(s) - 0.3), luci, lati: 8, colore: pal.muro, dentro: pal.dentro });
        // lesena: la pila sporge di poco fino al parapetto
        if (k > 0 && k <= C.length) {
          const g = suolo(0), y = sopra(0) + 0.3;
          for (const v of [1, -1]) {
            const V = (s, d, q) => [A[0] + u[0] * s - u[1] * d * v, q, -(A[1] + u[1] * s + u[0] * d * v)], w = this.W + 0.25;
            tb.quad(V(-1, w, g), V(1, w, g), V(1, w, y), V(-1, w, y), pal.pila, null, [-u[1] * v, 0, -u[0] * v]);
            for (const q of [-1, 1]) tb.quad(V(q, this.W - 0.1, g), V(q, w, g), V(q, w, y), V(q, this.W - 0.1, y), pal.pila, null, [u[0] * q, 0, -u[1] * q]);
          }
        }
      }
    }
  },
};

export { PontiFerro };
