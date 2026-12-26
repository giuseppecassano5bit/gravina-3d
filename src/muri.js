// Muri di cinta e arcate in pietra (14/12/2026): attrezzi comuni a cimitero, Parco di Bruno e ponte della SP 243.
import * as THREE from 'three';
import { Terrain } from './terreno.js';
import { DATA, GEO } from './dati.js';

/** Tutto va nella mesh dei riquadri (TileBuilder): niente istanze, niente draw call in più. Da lontano campate più lunghe. */
const Muri = {
  /**
   * Coda 08: i muretti a secco della CTR nella campagna a nord-ovest (GEO.muretti_no), bassi e solo da vicino. Altezza 0,7 m e
   * colore INDICATIVI; la carta è del volo 2006.
   */
  muretti(t, tb, Tiles) {
    if (!GEO.muretti_no || t.e0 > -840 || t.n1 < 780) return;
    this._no ??= GEO.muretti_no.map((f) => {
      const P = DATA.pairs(f), e = P.map((p) => p[0]), n = P.map((p) => p[1]);
      return { P, box: [Math.min(...e), Math.max(...e), Math.min(...n), Math.max(...n)] };
    });
    const pietra = this._pietra ??= new THREE.Color('#b3a98f'), cima = this._cima ??= new THREE.Color('#c6bda2');
    for (const { P, box: [e0, e1, n0, n1] } of this._no) {
      if (e1 < t.e0 || e0 > t.e1 || n1 < t.n0 || n0 > t.n1) continue;
      this.muro(tb, P, t, Tiles, false, { alto: 0.7, spess: 0.25, passo: 6, colore: pietra, cima });
    }
  },

  /**
   * Muro lungo la linea P ([est, nord]…) che segue il terreno, solo le campate del riquadro t. `alto` m sul terreno più alto dei due
   * lati, `spess` mezzo spessore, `passo` campata da vicino, `colore` e `cima` THREE.Color; `pannelli`: colori alternati per campata.
   */
  muro(tb, P, t, Tiles, far, { alto, spess = 0.18, passo = 5, colore, cima, pannelli = null }) {
    for (let i = 0; i + 1 < P.length; i++) {
      const A = P[i], B = P[i + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (l < 0.05) continue;
      const m = Math.max(1, Math.ceil(l / (far ? 15 : passo))), o = [(-(B[1] - A[1]) / l) * spess, ((B[0] - A[0]) / l) * spess];
      const X = Array.from({ length: m + 1 }, (_, k) => {
        const e = A[0] + ((B[0] - A[0]) * k) / m, n = A[1] + ((B[1] - A[1]) * k) / m, lati = [-1.2, 0, 1.2].map((d) => Terrain.heightAt(e + (o[0] / spess) * d, n + (o[1] / spess) * d));
        return { s: [e + o[0], n + o[1]], d: [e - o[0], n - o[1]], g: Math.min(...lati) - 0.5, y: Math.max(...lati) + alto };
      });
      for (let k = 0; k < m; k++) {
        const a = X[k], b = X[k + 1], c = pannelli && !far ? pannelli[(i + k) % pannelli.length] : colore;
        if (Tiles.at((a.s[0] + b.d[0]) / 2, (a.s[1] + b.d[1]) / 2) !== t) continue;
        const V = (p, y) => [p[0], y, -p[1]];
        tb.quad(V(a.s, a.g), V(b.s, b.g), V(b.s, b.y), V(a.s, a.y), c, null, [o[0], 0, -o[1]]);
        tb.quad(V(a.d, a.g), V(b.d, b.g), V(b.d, b.y), V(a.d, a.y), c, null, [-o[0], 0, o[1]]);
        tb.quad(V(a.s, a.y), V(b.s, b.y), V(b.d, b.y), V(a.d, a.y), cima, null, [0, 1, 0]);
        for (const [x, out] of [[a, -1], [b, 1]]) if (!far && (out < 0 ? k === 0 : k === m - 1)) tb.quad(V(x.s, x.g), V(x.d, x.g), V(x.d, x.y), V(x.s, x.y), c, null, [out * o[1], 0, out * o[0]]);
      }
    }
  },

  /**
   * Parete piena con arcate a tutto sesto. `o` [est, nord] di partenza, `u` verso [est, nord] (unitario), `L` lunga, `w` mezzo spessore;
   * `sopra(s)` e `sotto(s)`: quote della cima e del piede a s metri; `luci`: [{ s, r, imposta }] da sinistra a destra, `imposta` la quota
   * dove comincia l'arco; `lati` spicchi per arco. Facce, intradossi, spalle e (con `cima`) la cima.
   */
  arcata(tb, { o, u, L, w, sopra, sotto, luci, lati = 6, colore, dentro, cima = null }) {
    const V = (s, d, y) => [o[0] + u[0] * s - u[1] * d, y, -(o[1] + u[1] * s + u[0] * d)], N = [-u[1], 0, -u[0]], U = [u[0], 0, -u[1]], neg = (v) => v.map((x) => -x);
    const X = [{ s: 0 }];
    for (const { s, r, imposta } of luci) {
      for (let k = 0; k <= lati; k++) { const a = Math.PI * (1 - k / lati); X.push({ s: s + r * Math.cos(a), y: imposta + r * Math.sin(a), vuoto: k < lati, capo: k === 0 ? 1 : k === lati ? -1 : 0 }); }
    }
    X.push({ s: L });
    for (let i = 0; i + 1 < X.length; i++) {
      const a = X[i], b = X[i + 1];
      if (b.s - a.s < 0.01) continue;
      const ya = a.vuoto ? a.y : sotto(a.s), yb = a.vuoto ? b.y : sotto(b.s);
      for (const v of [1, -1]) tb.quad(V(a.s, w * v, ya), V(b.s, w * v, yb), V(b.s, w * v, sopra(b.s)), V(a.s, w * v, sopra(a.s)), colore, null, v > 0 ? N : neg(N));
      if (a.vuoto) tb.quad(V(a.s, w, ya), V(b.s, w, yb), V(b.s, -w, yb), V(a.s, -w, ya), dentro, null, [0, -1, 0]);
      if (cima) tb.quad(V(a.s, w, sopra(a.s)), V(b.s, w, sopra(b.s)), V(b.s, -w, sopra(b.s)), V(a.s, -w, sopra(a.s)), cima, null, [0, 1, 0]);
    }
    for (const p of X) if (p.capo) tb.quad(V(p.s, w, sotto(p.s)), V(p.s, -w, sotto(p.s)), V(p.s, -w, p.y), V(p.s, w, p.y), dentro, null, p.capo > 0 ? U : neg(U));
    for (const [s, v] of [[0, neg(U)], [L, U]]) tb.quad(V(s, w, sotto(s)), V(s, -w, sotto(s)), V(s, -w, sopra(s)), V(s, w, sopra(s)), colore, null, v);
  },
};

export { Muri };
