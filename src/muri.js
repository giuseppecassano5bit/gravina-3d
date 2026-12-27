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
   * Coda 04: i bordi di Contrada Cozzarolo e Via Manzoni sotto le cave (GEO.bordi_cave, da Street View ottobre 2025), solo da vicino.
   * 1 muro a secco di tufo, 2 muretto di cemento con la rete su pali rossi, 3 guardrail, 4 sterpaglia alta, 5 la torretta di tufo,
   * 6 alberi giovani coi paletti. Misure e colori INDICATIVI. Il piede segue il terreno sulla linea (mai giù nella cava).
   */
  bordiCave(t, tb, Tiles) {
    if (!GEO.bordi_cave || t.e0 >= 360 || t.e1 <= -360 || t.n0 >= -720 || t.n1 <= -1380) return;
    const C = this._cave ??= Object.fromEntries(Object.entries({
      tufo: '#bfa97f', cima: '#cfbd93', cemento: '#b7b1a2', palo: '#8b4a38', filo: '#77756d', ferro: '#9a9da0', secco: '#a3905f',
      secco2: '#877a4c', tronco: '#6e5338', foglia: '#6f7f45', torre: '#cbb385', tetto: '#b49f74', buio: '#3b3126',
    }).map(([k, v]) => [k, new THREE.Color(v)]));
    const giro = this._ciuffo ??= new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
    const ciuffo = (e, n, y, rx, ry, colore) => tb.addGeometry(giro.clone().scale(rx, ry, rx).translate(e, y, -n), colore);
    for (const [tipo, ...f] of GEO.bordi_cave) {
      if (tipo === 5) { this._torretta(t, tb, Tiles, f, C); continue; }
      const P = DATA.pairs(f), passo = [0, 5, 3, 2, 1.1, 0, 4.5][tipo];
      let k = 0;
      for (let i = 0; i + 1 < P.length; i++) {
        const [ae, an] = P[i], [be, bn] = P[i + 1], l = Math.hypot(be - ae, bn - an);
        if (l < 0.3) continue;
        const u = [(be - ae) / l, (bn - an) / l], m = Math.max(1, Math.round(l / passo));
        for (let j = 0; j < m; j++, k++) {
          const e = ae + u[0] * (l * (j + 0.5)) / m, n = an + u[1] * (l * (j + 0.5)) / m;
          if (Tiles.at(e, n) !== t) continue;
          const y = Terrain.heightAt(e, n), lungo = l / m, h = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
          if (tipo === 1) {
            tb.box(e, n, y - 0.5, lungo + 0.04, 1.75 + h * 0.06, 0.45, u, C.tufo);
            tb.box(e, n, y + 1.25 + h * 0.06, lungo + 0.04, 0.14, 0.55, u, C.cima);
          } else if (tipo === 2) {
            tb.box(e, n, y - 0.4, lungo + 0.04, 1.2, 0.3, u, C.cemento);
            tb.box(e - u[0] * lungo / 2, n - u[1] * lungo / 2, y + 0.8, 0.08, 1.5, 0.08, u, C.palo);
            for (const q of [1.3, 1.75, 2.2]) tb.box(e, n, y + q, lungo, 0.035, 0.035, u, C.filo);
          } else if (tipo === 3) {
            tb.box(e - u[0] * lungo / 2, n - u[1] * lungo / 2, y - 0.1, 0.09, 0.85, 0.09, u, C.ferro);
            tb.box(e, n, y + 0.45, lungo + 0.02, 0.3, 0.07, u, C.ferro);
          } else if (tipo === 4) {
            for (let c = 0; c < 9; c++) {                                   // ciuffo di steli secchi, piegati e sparsi
              const g = (h * (c + 2) * 7.31) % 1, q = (g - 0.5) * 2, v = ((g * 13) % 1 - 0.5) * lungo;
              const ee = e - u[1] * q + u[0] * v, nn = n + u[0] * q + u[1] * v, yy = Terrain.heightAt(ee, nn) - 0.05, a = g * 40;
              const alt = 0.7 + ((g * 5) % 1) * 1.1, w = 0.13, dx = Math.cos(a), dz = Math.sin(a);
              const A = [ee - dx * w, yy, -nn - dz * w], B = [ee + dx * w, yy, -nn + dz * w], T = [ee - dz * alt * 0.35, yy + alt, -nn + dx * alt * 0.35], col = g > 0.45 ? C.secco : C.secco2;
              tb.tri(A, B, T, col, null, [-dz, 0.3, dx]);
              tb.tri(B, A, T, col, null, [dz, 0.3, -dx]);
            }
          } else if (tipo === 6) {
            tb.box(e, n, y - 0.1, 0.09, 1.5, 0.09, u, C.palo);
            const ee = e + u[0] * 1.4, nn = n + u[1] * 1.4, yy = Terrain.heightAt(ee, nn);
            tb.box(ee, nn, yy - 0.1, 0.18, 1.2, 0.18, u, C.tronco);
            ciuffo(ee, nn, yy + 1.6 + h * 0.3, 0.75 + h * 0.3, 0.8, C.foglia);
          }
        }
      }
    }
  },

  _torretta(t, tb, Tiles, [e, n, gradi], C) {
    if (Tiles.at(e, n) !== t) return;
    const a = (gradi * Math.PI) / 180, u = [-Math.sin(a), Math.cos(a)], y = Terrain.heightAt(e, n) - 0.4;    // u: lungo la via
    tb.box(e, n, y, 4.6, 6.8, 4.2, u, C.torre);
    tb.box(e, n, y + 6.8, 4.9, 0.22, 4.5, u, C.tetto);
    const fe = e - Math.cos(a) * 2.12, fn = n - Math.sin(a) * 2.12;                                          // il fronte verso la via
    tb.box(fe, fn, y + 5.2, 2.2, 0.5, 0.06, u, C.buio);
    tb.box(fe, fn, y + 3.0, 4.62, 0.16, 0.1, u, C.cima);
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
