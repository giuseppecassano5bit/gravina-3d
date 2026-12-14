// Il cimitero comunale (14/12/2026): le file di cappelle, il muro di cinta e i cipressi, dagli ingombri della CTR (GEO.cimitero).
import * as THREE from 'three';
import { Plane, TAU, hash2 } from './util.js';
import { DATA, GEO } from './dati.js';
import { Terrain } from './terreno.js';
import { Buildings } from './edifici.js';

/**
 * Le sagome delle file sono edifici di tipo 14 (dati/zolle/citta.json); viali e aiuole li disegna lo shader dei campi
 * (src/campi.js, tipi 5 e 6). Tutto sta nella mesh dei riquadri: si scarica e si rifà con loro, niente istanze fisse.
 * INDICATIVI (la CTR non li dà): la divisione delle file in cappelle, altezze, porte, colori e frontoni, l'altezza del muro, la
 * specie degli alberi e i cipressi in più attorno alle aiuole a est (`piu`, richiesta del committente).
 */
const Cimitero = {
  MODULO: 3.3,              // m: larghezza di una cappella lungo la fila
  MURO: 2.4,                // m: altezza del muro di cinta
  count: { file: 0, cappelle: 0, cipressi: 0 },

  pal() {
    const C = (h) => new THREE.Color(h);
    return this._pal ??= {
      muri: ['#d9c9a3', '#cdb88c', '#e0d5ba', '#c9bda2', '#d8d2c4', '#d2c097'].map(C), tetti: ['#c3b79b', '#b7ad99', '#cbbf9f'].map(C), coppi: C('#b8a281'),
      cinta: C('#cdbd98'), cima: C('#ddd1b3'), tronco: C('#5f4a38'), cipresso: ['#3c5531', '#46603a', '#364d2d'].map(C), acqua: C('#6f9aa6'), vasca: C('#d8d0bd'),
    };
  },

  /** Una fila di cappelle. Da vicino a moduli, ognuno con la sua altezza, la porta su ogni fronte (shader) e a volte il frontone; da lontano un corpo solo. */
  building(tb, b, far, CAPPELLA) {
    const pal = this.pal(), c = new THREE.Color(), ring = b.rings[0], area = Math.abs(Plane.signedArea(ring));
    if (far) {
      if (far === 'molto' && area < 60) return;
      let keep = Plane.simplify(ring, far === 'molto' ? 4 : 1.2);
      if (keep.length < 3) keep = Plane.simplify(ring, 1.2);
      const g = b.ground[0], top = keep.reduce((s, i) => s + g[i], 0) / keep.length + (area < 12 ? 2.4 : b.height);
      this._corpo(tb, keep.map((i) => ring[i]), b.base, top, c.copy(pal.muri[Math.floor(b.seed * 5.99)]), pal.tetti[Math.floor(b.seed * 17) % 3], null);
      return;
    }
    const R = Plane.orientedRect(ring), m = Math.max(1, Math.round((2 * R.hl) / this.MODULO)), l = (2 * R.hl) / m, lungo = ([e, n]) => (e - R.c[0]) * R.u[0] + (n - R.c[1]) * R.u[1];
    const M = [], recinto = this._recinto ??= DATA.pairs(GEO.cimitero.recinto);
    for (let i = 0; i < m; i++) {
      const a = -R.hl + i * l, z = a + l;
      let P = ring;
      if (i > 0) P = Plane.clipHalfPlane(P, (p) => lungo(p) - a);
      if (i < m - 1) P = Plane.clipHalfPlane(P, (p) => z - lungo(p));
      P = P.filter((p, k) => { const q = P[(k + 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02; });
      if (P.length < 3 || Math.abs(Plane.signedArea(P)) < 0.3) { M.push(null); continue; }
      if (Plane.signedArea(P) < 0) P.reverse();
      const h = hash2(b.index * 61 + i, 77), alto = area < 12 ? 2.2 + 0.5 * h : b.height - 0.5 + 1.1 * h;
      M.push({ P, a, z, h, y: Math.max(...P.map((p) => Terrain.heightAt(...p))) + alto });
    }
    M.forEach((q, i) => {
      if (!q) return;
      const muro = pal.muri[Math.floor(hash2(b.index * 13 + i, 41) * 5.99)], prima = M[i - 1], dopo = M[i + 1];
      c.copy(muro).multiplyScalar(0.95 + 0.1 * q.h);
      const sotto = (P, Q) => {                          // quota da cui parte il muro: sui tagli fra due cappelle, il tetto della più bassa
        const s = lungo(P), t = lungo(Q), su = (x) => Math.abs(s - x) < 0.02 && Math.abs(t - x) < 0.02;
        return su(q.a) && prima ? prima.y : su(q.z) && dopo ? dopo.y : null;
      };
      // porte solo verso l'interno: le file sul bordo danno le spalle alla strada, cieche
      const fronte = (P, Q, len) => len > 1.7 && Math.abs((Q[0] - P[0]) * R.u[0] + (Q[1] - P[1]) * R.u[1]) > 0.9 * len
        && Plane.contains(recinto, (P[0] + Q[0]) / 2 + ((Q[1] - P[1]) / len) * 2.5, (P[1] + Q[1]) / 2 - ((Q[0] - P[0]) / len) * 2.5);
      const frontone = q.P.length === 4 && q.h > 0.55 && area > 12 && 2 * R.hw < 13;
      this._corpo(tb, q.P, b.base, q.y, c, frontone ? null : pal.tetti[Math.floor(q.h * 29) % 3], { CAPPELLA, sotto, fronte });
      if (frontone) this._frontone(tb, q, R, lungo, c, pal);
      this.count.cappelle++;
    });
    this.count.file++;
  },

  /** Muri e tetto piano di un poligono antiorario o orario: `come` = { CAPPELLA, sotto, fronte } da vicino. `tetto` null: senza. */
  _corpo(tb, P, base, top, muro, tetto, come) {
    const verso = Plane.signedArea(P) > 0 ? 1 : -1;
    for (let i = 0; i < P.length; i++) {
      const A = P[i], B = P[(i + 1) % P.length], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (len < 0.05) continue;
      const taglio = come?.sotto(A, B) ?? null, y0 = taglio ?? base;
      if (y0 >= top - 0.02) continue;
      let info = null;
      if (come && taglio === null) {
        const ga = Terrain.heightAt(...A), gb = Terrain.heightAt(...B), x = come.fronte(A, B, len) ? len / 2 : 99, K = come.CAPPELLA;
        info = [K, ga, top, x === 99 ? 99 : -x, K, gb, top, x, K, gb, top, x, K, ga, top, x === 99 ? 99 : -x];
      }
      tb.quad([A[0], y0, -A[1]], [B[0], y0, -B[1]], [B[0], top, -B[1]], [A[0], top, -A[1]], muro, info, [(B[1] - A[1]) * verso, 0, (B[0] - A[0]) * verso]);
    }
    if (!tetto) return;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(P.map(([e, n]) => new THREE.Vector2(e, n)), [])) {
      tb.tri([P[i][0], top, -P[i][1]], [P[j][0], top, -P[j][1]], [P[k][0], top, -P[k][1]], tetto, null, [0, 1, 0]);
    }
  },

  /** Tetto a due falde di una cappella di quattro lati: i timpani sui due fronti della fila. */
  _frontone(tb, q, R, lungo, muro, pal) {
    const V = (p, y) => [p[0], y, -p[1]], mezzo = (p, r) => [(p[0] + r[0]) / 2, (p[1] + r[1]) / 2], { P, y } = q;
    // i due lati lungo la fila (i fronti): quelli più paralleli all'asse
    const par = (k) => { const A = P[k], B = P[(k + 1) % 4]; return Math.abs(lungo(B) - lungo(A)) / (Math.hypot(B[0] - A[0], B[1] - A[1]) || 1); };
    const k = par(0) + par(2) > par(1) + par(3) ? 0 : 1, [A, B, C, D] = [0, 1, 2, 3].map((i) => P[(k + i) % 4]);
    const E = V(mezzo(A, B), y + 0.75), F = V(mezzo(C, D), y + 0.75), e = [E[0] - F[0], 0, E[2] - F[2]];
    tb.tri(V(A, y), V(B, y), E, muro, null, e);
    tb.tri(V(C, y), V(D, y), F, muro, null, [-e[0], 0, -e[2]]);
    tb.quad(V(B, y), V(C, y), F, E, pal.coppi, null, [0, 1, 0]);
    tb.quad(V(D, y), V(A, y), E, F, pal.coppi, null, [0, 1, 0]);
  },

  /** Alberi del cimitero, una volta: quelli della CTR e, `piu`, quelli attorno alle aiuole a est. [est, nord, caso] */
  alberi() {
    if (this._alberi) return this._alberi;
    const G = GEO.cimitero, veri = DATA.pairs(G.alberi), piu = [];
    const libero = (e, n) => Terrain.conformer.clearance(e, n) > 1.6 && !Buildings.occupied(e, n);
    for (const flat of G.aiuole) {
      const ring = DATA.pairs(flat), [ce, cn] = Plane.centroid(ring);
      if (ce < 40) continue;                             // solo il settore a est: le quattro aiuole quadrate e quella a triangolo
      const D = ring.map(([e, n]) => { const l = Math.hypot(ce - e, cn - n) || 1; return [e + ((ce - e) / l) * 2.2, n + ((cn - n) / l) * 2.2]; });
      D.forEach((A, i) => {
        const B = D[(i + 1) % D.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]), m = Math.max(1, Math.round(l / 8));
        for (let k = 0; k < m; k++) piu.push([A[0] + ((B[0] - A[0]) * k) / m, A[1] + ((B[1] - A[1]) * k) / m]);
      });
    }
    const out = veri.filter((p) => libero(...p));
    for (const p of piu) if (libero(...p) && !out.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 5)) out.push(p);
    this.count.cipressi = out.length;
    return (this._alberi = out.map(([e, n]) => [e, n, hash2(Math.round(e * 10), Math.round(n * 10))]));
  },

  /** Un cipresso: fuso a cinque lati su un tronco corto (20 triangoli); da lontano solo il cono. */
  _cipresso(tb, e, n, r, far) {
    const pal = this.pal(), g = Terrain.heightAt(e, n), h = 7 + 4 * r, R = 0.85 + 0.35 * r, k = far ? 4 : 5, c = pal.cipresso[Math.floor(r * 2.99)], chiaro = this._chiaro ??= new THREE.Color();
    const anello = (rr, y, gir) => Array.from({ length: k }, (_, i) => { const a = gir + (i / k) * TAU; return [e + Math.cos(a) * rr, y, -n + Math.sin(a) * rr]; });
    const gir = r * 7, B = anello(far ? R : R * 0.55, g + (far ? 0.4 : 0.7), gir), M = far ? B : anello(R, g + 0.7 + h * 0.28, gir), cima = [e, g + h, -n];
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k, out = [(M[i][0] + M[j][0]) / 2 - e, 0.2, (M[i][2] + M[j][2]) / 2 + n];
      chiaro.copy(c).multiplyScalar(0.9 + 0.18 * hash2(i, Math.round(e * 7)));
      if (!far) tb.quad(B[i], B[j], M[j], M[i], chiaro, null, out);
      tb.tri(M[i], M[j], cima, chiaro, null, out);
    }
    if (far) return;
    const T = [0, 1, 2].map((i) => { const a = (i / 3) * TAU; return [Math.cos(a) * 0.16, Math.sin(a) * 0.16]; });
    T.forEach(([x, z], i) => { const [p, q] = T[(i + 1) % 3]; tb.quad([e + x, g - 0.2, -n + z], [e + p, g - 0.2, -n + q], [e + p, g + 0.9, -n + q], [e + x, g + 0.9, -n + z], pal.tronco, null, [x + p, 0, z + q]); });
  },

  /** Muro di cinta, cipressi e fontana del riquadro t. */
  build(t, tb, Tiles, far = false) {
    const G = GEO.cimitero;
    if (!G || t.e0 > 180 || t.e1 < -240 || t.n0 > -550 || t.n1 < -800) return;
    const pal = this.pal(), S = 0.18;
    for (const flat of G.muri) {
      const P = DATA.pairs(flat);
      for (let i = 0; i + 1 < P.length; i++) {
        const A = P[i], B = P[i + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), m = Math.max(1, Math.ceil(l / (far ? 15 : 5))), o = [(-(B[1] - A[1]) / l) * S, ((B[0] - A[0]) / l) * S];
        const X = Array.from({ length: m + 1 }, (_, k) => {
          const e = A[0] + ((B[0] - A[0]) * k) / m, n = A[1] + ((B[1] - A[1]) * k) / m, lati = [-1.2, 0, 1.2].map((d) => Terrain.heightAt(e + (o[0] / S) * d, n + (o[1] / S) * d));
          return { s: [e + o[0], n + o[1]], d: [e - o[0], n - o[1]], g: Math.min(...lati) - 0.5, y: Math.max(...lati) + this.MURO };
        });
        for (let k = 0; k < m; k++) {
          const a = X[k], b = X[k + 1];
          if (Tiles.at((a.s[0] + b.d[0]) / 2, (a.s[1] + b.d[1]) / 2) !== t) continue;
          const V = (p, y) => [p[0], y, -p[1]];
          tb.quad(V(a.s, a.g), V(b.s, b.g), V(b.s, b.y), V(a.s, a.y), pal.cinta, null, [o[0], 0, -o[1]]);
          tb.quad(V(a.d, a.g), V(b.d, b.g), V(b.d, b.y), V(a.d, a.y), pal.cinta, null, [-o[0], 0, o[1]]);
          tb.quad(V(a.s, a.y), V(b.s, b.y), V(b.d, b.y), V(a.d, a.y), pal.cima, null, [0, 1, 0]);
          for (const [x, out] of [[a, -1], [b, 1]]) if (!far && (out < 0 ? k === 0 : k === m - 1)) tb.quad(V(x.s, x.g), V(x.d, x.g), V(x.d, x.y), V(x.s, x.y), pal.cinta, null, [out * o[1], 0, out * o[0]]);
        }
      }
    }
    for (const [e, n, r] of this.alberi()) if (Tiles.at(e, n) === t) this._cipresso(tb, e, n, r, far);
    if (far || !G.fontana.length) return;
    const ring = DATA.pairs(G.fontana), [e, n] = Plane.centroid(ring);
    if (Tiles.at(e, n) !== t) return;
    const g = Math.min(...ring.map((p) => Terrain.heightAt(...p))), y = Math.max(...ring.map((p) => Terrain.heightAt(...p))) + 0.6;     // la vasca (sagoma CTR), forma semplice
    this._corpo(tb, ring, g - 0.4, y, pal.vasca, pal.acqua, null);
  },
};

export { Cimitero };
