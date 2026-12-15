// Pineta Vecchia, Parco Grottesolagne, Villa Margherita e i boschi della lama (15/12/2026, branch stadio-ponti-grottesolagne).
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { DATA, GEO } from './dati.js';
import { Terrain } from './terreno.js';
import { CanyonNord } from './canyon-nord.js';
import { Stazione } from './stazione.js';
import { Muri } from './muri.js';

/**
 * Da GEO.pinete (CTR 1:5000, volo 2006): contorno dei boschi di conifere e «rete metallica» attorno al campo; di Villa Margherita
 * anche il «muro in calce» e i vialetti. Sulle viste di Earth del
 * committente (giugno 2024) i boschi hanno ancora quel contorno e gli angoli del campo combaciano entro 1,5 m. INDICATIVI: passo, altezza
 * e specie degli alberi, altezza di muro (2 m), rete e porte. Tutto nella mesh dei riquadri (niente istanze): si scarica e si rifà con loro;
 * da lontano un albero su due, di 4 triangoli, senza rete né porte; oltre i 900 m (`far` = 'molto') uno su quattro.
 */
const Pinete = {
  PASSO: 7,                 // m fra un albero e l'altro, come nei boschi di CanyonNord
  count: 0,

  _contorni() {
    return this._b ??= (GEO.pinete?.boschi ?? []).map((a) => { const r = a.map((x) => DATA.pairs(x)); return { r, bb: Plane.bbox(r[0]) }; });
  },
  /** Vero se (e, n) è in uno di questi boschi: lì gli alberi sono quelli della mesh, non le istanze di Tiles._trees. */
  inBosco(e, n) {
    return this._contorni().some(({ r, bb }) => e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3] && Plane.contains(r[0], e, n) && !r.slice(1).some((b) => Plane.contains(b, e, n)));
  },

  build(t, tb, Tiles, far = false) {
    const p = this.PASSO, F = Tiles.formeCampo();
    if (this._contorni().some(({ bb }) => t.e0 < bb[1] && t.e1 > bb[0] && t.n0 < bb[3] && t.n1 > bb[2])) {
      for (let j = Math.floor(t.n0 / p) - 1; j * p < t.n1 + p; j++) for (let i = Math.floor(t.e0 / p) - 1; i * p < t.e1 + p; i++) {
        const h1 = hash2(i * 13 + 7, j * 29 + 5), h2 = hash2(i * 5 + 31, j * 11 + 3);
        if (h1 > 0.95 || (far === 'molto' ? (i | j) & 1 : far && (i + j) & 1) || (!far && Tiles.light && (i + 2 * j) % 3 === 0)) continue;      // sul telefono due su tre
        const e = (i + (h1 - 0.5) * 0.75) * p, n = (j + (h2 - 0.5) * 0.75) * p;
        if (Tiles.at(e, n) !== t || !this.inBosco(e, n) || Stazione.suolo(e, n) || this._sottoPonte(Tiles, e, n) || this._vialetto(e, n)) continue;
        CanyonNord._albero(t, tb, Tiles, F, hash2(i * 3 + 1, j * 7 + 13) < 0.12 ? 'cipresso' : 'pino', e, n, h1, h2, far);
      }
    }
    if (far !== 'molto' && GEO.pinete && t.e0 < 870 && t.e1 > 670 && t.n0 < 1137 && t.n1 > 920) {                  // Villa Margherita
      const C = this._cv ??= { muro: new THREE.Color('#e0d7c0'), cima: new THREE.Color('#ece5d2'), ghiaia: new THREE.Color('#d9cba9') };
      for (const f of GEO.pinete.muri) Muri.muro(tb, DATA.pairs(f), t, Tiles, far, { alto: 2, spess: 0.2, colore: C.muro, cima: C.cima, passo: 5 });
      if (!far) for (const f of GEO.pinete.vialetti) Muri.muro(tb, DATA.pairs(f), t, Tiles, far, { alto: 0.07, spess: 2, colore: C.ghiaia, cima: C.ghiaia, passo: 4 });
    }
    if (!far) this._campo(t, tb, Tiles);
  },

  /** Su un vialetto della villa o a meno di 1,8 m dal suo asse: lì niente tronchi. */
  _vialetto(e, n) {
    if (e < 700 || e > 800 || n < 935 || n > 1045) return false;
    return (GEO.pinete.vialetti ?? []).some((f) => DATA.pairs(f).some(([a, b], i, P) => {
      if (!i) return false;
      const [x, y] = P[i - 1], u = a - x, v = b - y, k = Math.min(1, Math.max(0, ((e - x) * u + (n - y) * v) / (u * u + v * v)));
      return Math.hypot(e - x - u * k, n - y - v * k) < 1.8;
    }));
  },

  /** A meno di 6 m dall'asse dei binari (ponti compresi): gola e arcate restano libere. */
  _sottoPonte(Tiles, e, n) {
    const L = this._ferro ??= (Tiles.railLines ?? []).flatMap((l) => l.pts.filter(([x, y]) => x > -300 && x < 1000 && y > 750 && y < 1500));
    return L.some(([x, y]) => (x - e) ** 2 + (y - n) ** 2 < 36);
  },

  /** La rete attorno al campo in terra e le due porte. */
  _campo(t, tb, Tiles) {
    const R = this._r ??= GEO.pinete ? DATA.pairs(GEO.pinete.rete) : [], pal = this._pal ??= { palo: new THREE.Color('#7d8780'), porta: new THREE.Color('#f3f1ea') };
    if (!R.length || t.e1 < 540 || t.e0 > 652 || t.n1 < 1140 || t.n0 > 1290) return;
    const alto = 2.2, lista = (A, B, y0, y1, s, col) => {            // una traversa: due facce, si vede da entrambe le parti
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, N = [-(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
      for (const v of [1, -1]) tb.quad([A[0], y0, -A[1]], [B[0], y1, -B[1]], [B[0], y1 + s, -B[1]], [A[0], y0 + s, -A[1]], col, null, N.map((x) => x * v));
    };
    for (let k = 0; k < R.length; k++) {
      const A = R[k], B = R[(k + 1) % R.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]), m = Math.max(1, Math.round(l / 5));
      for (let q = 0; q < m; q++) {
        const P = [A[0] + ((B[0] - A[0]) * q) / m, A[1] + ((B[1] - A[1]) * q) / m], Q = [A[0] + ((B[0] - A[0]) * (q + 1)) / m, A[1] + ((B[1] - A[1]) * (q + 1)) / m];
        if (Tiles.at(...P) !== t || Terrain.conformer.clearance(...P) < 0.5) continue;
        const y0 = Terrain.heightAt(...P), y1 = Terrain.heightAt(...Q);
        tb.box(P[0], P[1], y0 - 0.2, 0.08, alto + 0.2, 0.08, [1, 0], pal.palo);
        for (const h of [0.15, 1.15, alto - 0.06]) lista(P, Q, y0 + h, y1 + h, 0.05, pal.palo);
      }
    }
    // porte al centro dei lati corti del campo (CTR «campo da gioco»)
    const C = this.ANGOLI;
    for (const [a, b] of [[C[0], C[1]], [C[2], C[3]]]) {
      const M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      if (Tiles.at(...M) !== t) continue;
      const P = [-3.66, 3.66].map((s) => [M[0] + u[0] * s, M[1] + u[1] * s]), y = Math.max(...P.map((q) => Terrain.heightAt(...q)));
      for (const q of P) tb.box(q[0], q[1], y - 0.4, 0.14, 2.84, 0.14, u, pal.porta);
      tb.box(M[0], M[1], y + 2.37, 7.46, 0.14, 0.14, u, pal.porta);
    }
  },
  /** Angoli del campo («campo da gioco» della CTR): i primi due e gli ultimi due sono i lati corti. */
  ANGOLI: [[549, 1169.6], [610.7, 1154.6], [635.3, 1257.8], [573, 1272.6]],
};

export { Pinete };
