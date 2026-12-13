// Branch quote-dtm: le trincee dei binari (dati/opere.json, `trincea` di un tratto), per esempio la FAL che sottopassa la RFI.
import * as THREE from 'three';
import { Plane } from './util.js';
import { Terrain } from './terreno.js';

/**
 * Dove un tratto di binario corre più basso del terreno il DTM non basta: la maglia del terreno (15–30 m) è troppo larga per
 * uno scavo di pochi metri. Come nei sottopassi delle vie (Sottopassi, rete.js) il terreno si ritaglia (Tiles._terrain, col
 * `clip` di Sottopassi) e ai lati ci sono i muri. `line.trincea` = insieme dei punti della linea (Tiles.railLines) in trincea.
 */
const Trincee = {
  OFF: 2.6,                 // m dall'asse al muro
  MIN: 0.3,                 // m: sotto questa profondità il terreno resta com'è
  ATTACCO: 20,              // m in più ai capi: la maglia larga trascina il terreno alto oltre la fine dello scavo
  CORDOLO: 0.5,             // m: il muro sporge dal terreno

  /** I due punti ai lati del punto i della linea, a `off` m dall'asse: [sinistra, destra] in [est, nord]. */
  lati(P, i, off) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ne = -(b[1] - a[1]) / l * off, nn = (b[0] - a[0]) / l * off;
    return [[P[i][0] + ne, P[i][1] + nn], [P[i][0] - ne, P[i][1] - nn]];
  },

  /** I tratti in trincea: { line, i, lati: i quattro punti, q, bb } fra i punti i e i + 1. Si calcolano una volta, a binari pronti. */
  tratti(lines) {
    if (this._tratti) return this._tratti;
    const out = [];
    for (const line of lines) {
      if (!line.trincea?.size) continue;
      const P = line.pts, alto = (i) => Math.max(...this.lati(P, i, this.OFF).map(([e, n]) => Terrain.heightAt(e, n))) - line.ys[i] > this.MIN;
      for (let i = 0; i + 1 < P.length; i++) {
        if (!line.trincea.has(i) || !line.trincea.has(i + 1) || !(alto(i) || alto(i + 1))) continue;
        const a = this.lati(P, i, this.OFF), b = this.lati(P, i + 1, this.OFF);
        let q = [a[0], b[0], b[1], a[1]];
        if (Plane.signedArea(q) < 0) q = q.reverse();
        out.push({ line, i, a, b, q, bb: Plane.bbox(q) });
      }
    }
    return (this._tratti = out);
  },

  /** Quadrilateri da togliere dal terreno del riquadro t (stesso formato di Sottopassi.cutsFor). */
  cutsFor(t, lines) {
    return this.tratti(lines).filter(({ bb }) => bb[1] > t.e0 - 1 && bb[0] < t.e1 + 1 && bb[3] > t.n0 - 1 && bb[2] < t.n1 + 1);
  },

  /** Fondo e muri dei tratti del riquadro t (strato comune: si vedono anche da lontano, altrimenti la trincea è un buco). */
  build(t, tb, Tiles) {
    const pal = this._pal ??= { muro: new THREE.Color('#c9b98f'), cima: new THREE.Color('#ddd0b0'), fondo: new THREE.Color('#8d8371') };
    for (const { line, i, a, b } of this.tratti(Tiles.railLines ?? [])) {
      const P = line.pts;
      if (Tiles.at((P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2) !== t) continue;
      const ya = line.ys[i], yb = line.ys[i + 1], su = ([e, n], y) => Math.max(Terrain.heightAt(e, n), y) + this.CORDOLO;
      tb.quad([a[0][0], ya, -a[0][1]], [b[0][0], yb, -b[0][1]], [b[1][0], yb, -b[1][1]], [a[1][0], ya, -a[1][1]], pal.fondo, null, [0, 1, 0]);
      const fa = this.lati(P, i, this.OFF + 0.35), fb = this.lati(P, i + 1, this.OFF + 0.35);
      for (const k of [0, 1]) {
        const A = a[k], B = b[k], C = fa[k], D = fb[k], ta = su(A, ya), tz = su(B, yb), dentro = [P[i][0] - A[0], 0, A[1] - P[i][1]];
        tb.quad([A[0], ya - 0.2, -A[1]], [B[0], yb - 0.2, -B[1]], [B[0], tz, -B[1]], [A[0], ta, -A[1]], pal.muro, null, dentro);
        tb.quad([A[0], ta, -A[1]], [B[0], tz, -B[1]], [D[0], tz, -D[1]], [C[0], ta, -C[1]], pal.cima, null, [0, 1, 0]);
        tb.quad([C[0], ta - 1.4, -C[1]], [D[0], tz - 1.4, -D[1]], [D[0], tz, -D[1]], [C[0], ta, -C[1]], pal.muro, null, dentro.map((v) => -v));
      }
    }
  },
};

export { Trincee };
