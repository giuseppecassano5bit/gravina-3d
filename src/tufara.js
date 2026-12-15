// La Tufara e la gola a sud del centro (14/12/2026): ruderi, gradoni di roccia e alberi isolati dalla CTR (GEO.tufara, edifici di tipo 15).
import * as THREE from 'three';
import { Plane, fbm, hash2 } from './util.js';
import { DATA, GEO } from './dati.js';
import { Campi } from './campi.js';
import { Terrain } from './terreno.js';
import { Buildings } from './edifici.js';
import { Parco } from './parco.js';
import { World } from './mondo.js';

/**
 * Tutto nella mesh dei riquadri (si scarica e si rifà con loro). Dalla CTR: sagome dei ruderi, linee «roccia affiorante» e alberi
 * isolati; dal DTM il salto dei gradoni. INDICATIVI: altezza e profilo rotto dei muri, varchi, specie degli alberi. Le pareti sono
 * roccia nuda: grotte e facciate rupestri non si inventano.
 */
const Tufara = {
  SPESSORE: 0.6,            // m: muri dei ruderi
  count: { ruderi: 0, gradoni: 0, alberi: 0, cespugli: 0 },

  pal() {
    const C = (h) => new THREE.Color(h);
    return this._pal ??= {
      muri: ['#cdb88c', '#c2ad84', '#d6c59d'].map(C), cima: C('#b5a27c'), dentro: C('#a99a72'), tronco: C('#6b4a33'),
      sotto: ['#4f5d32', '#5a6a3b', '#56682f'].map(C), sopra: ['#7d8d54', '#88977a', '#75864a'].map(C),
    };
  },

  /** Un rudere: muri spessi senza tetto, con la cima rotta a gradini e qualche varco; da lontano lo stesso guscio con la cima piatta. */
  building(tb, b, far) {
    const pal = this.pal(), c = new THREE.Color(), V = (p, y) => [p[0], y, -p[1]], s = this.SPESSORE;
    let ring = b.rings[0];
    if (far) { const keep = Plane.simplify(ring, far === 'molto' ? 3 : 1.2); if (keep.length > 2) ring = keep.map((i) => ring[i]); }
    if (Plane.signedArea(ring) < 0) ring = [...ring].reverse();
    const n = ring.length, muro = pal.muri[Math.floor(b.seed * 2.99)];
    const N = ring.map((P, i) => { const Q = ring[(i + 1) % n], l = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1; return [(Q[1] - P[1]) / l, -(Q[0] - P[0]) / l, l]; });   // normali in fuori
    for (let i = 0; i < n; i++) {
      const P = ring[i], Q = ring[(i + 1) % n], [ox, on, l] = N[i];
      if (l < 0.3) continue;
      const m = far ? 1 : Math.max(1, Math.round(l / 2.6));
      let prima = null;
      for (let k = 0; k < m; k++) {
        const h = hash2(b.index * 31 + i, k * 7 + 5), varco = !far && m > 2 && k > 0 && k < m - 1 && h > 0.86;
        const A = [P[0] + ((Q[0] - P[0]) * k) / m, P[1] + ((Q[1] - P[1]) * k) / m], B = [P[0] + ((Q[0] - P[0]) * (k + 1)) / m, P[1] + ((Q[1] - P[1]) * (k + 1)) / m];
        const g = Math.max(Terrain.heightAt(...A), Terrain.heightAt(...B)), y = g + (far ? b.height * 0.8 : varco ? 0.4 : b.height * (0.45 + 0.6 * h));
        const a = [A[0] - ox * s, A[1] - on * s], z = [B[0] - ox * s, B[1] - on * s];
        c.copy(muro).multiplyScalar(0.93 + 0.12 * hash2(i, k + b.index));
        tb.quad(V(A, b.base), V(B, b.base), V(B, y), V(A, y), c, null, [ox, 0, -on]);
        tb.quad(V(a, b.base), V(z, b.base), V(z, y), V(a, y), c, null, [-ox, 0, on]);
        tb.quad(V(A, y), V(B, y), V(z, y), V(a, y), pal.cima, null, [0, 1, 0]);
        // spalle: fra un pezzo e l'altro e ai capi del muro
        const spalla = (p, q, y0, y1, v) => { if (Math.abs(y1 - y0) > 0.02) tb.quad(V(p, Math.min(y0, y1)), V(q, Math.min(y0, y1)), V(q, Math.max(y0, y1)), V(p, Math.max(y0, y1)), c, null, [on * v, 0, ox * v]); };
        if (!far) {
          spalla(A, a, prima ?? b.base, y, prima === null || y > prima ? 1 : -1);
          if (k === m - 1) spalla(B, z, b.base, y, -1);
        }
        prima = y;
      }
    }
    if (!far) this.count.ruderi++;
  },

  /** Gradoni: [ [est, nord, quota del piede, quota della cima, est e nord dove la cima rientra nel pendio] … ] per ogni linea. */
  _gradoni(H, linee) {
    return linee.map((flat) => {
      const P = [];
      for (let i = 0; i < flat.length; i += 3) P.push(flat.slice(i, i + 3));
      const dir = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
      // il monte sta da una parte sola per tutta la linea
      const v = Math.sign(P.reduce((s, p, i) => s + H(p[0] + dir[i][0] * 3, p[1] + dir[i][1] * 3) - H(p[0] - dir[i][0] * 3, p[1] - dir[i][1] * 3), 0)) || 1;
      return P.map(([e, n, salto], i) => {
        const [x, y] = [dir[i][0] * v, dir[i][1] * v], g = H(e, n), capo = Math.min(i, P.length - 1 - i);
        const alto = !capo ? 0 : (capo === 1 && P.length > 3 ? 0.5 : 1) * Math.min(2, salto * (0.5 + 0.35 * hash2(Math.round(e * 10), Math.round(n * 10))));
        let d = 0.6;
        while (d < 4.5 && H(e + x * d, n + y * d) < g + alto) d += 0.5;
        const su = Math.min(g + alto, H(e + x * d, n + y * d) + 0.1);
        return { e, n, g, su: Math.max(g, su), E: e + x * (d + 0.4), N: n + y * (d + 0.4), x, y };
      });
    });
  },

  /** Il punto sta su un gradone (o subito sotto)? Lì niente ulivi. */
  suGradone(e, n) {
    if (!GEO.tufara || e > 60 || e < -320 || n > -320 || n < -810) return false;
    for (const L of GEO.tufara.gradoni) {
      for (let i = 0; i + 4 < L.length; i += 3) {
        const x = L[i + 3] - L[i], y = L[i + 4] - L[i + 1], k = Math.min(1, Math.max(0, ((e - L[i]) * x + (n - L[i + 1]) * y) / (x * x + y * y)));
        if (Math.hypot(e - L[i] - x * k, n - L[i + 1] - y * k) < 3.2) return true;
      }
    }
    return false;
  },

  /**
   * Macchia negli incolti della CTR nel Parco di Bruno (PARCO): cespugli a chiazze, dove e di che specie è INDICATIVO (la CTR dà solo
   * il contorno dell'incolto). Da lontano uno su tre, 4 triangoli.
   */
  PARCO: [-505, -285, -720, -330],
  _macchia(t, tb, Tiles, F, far) {
    const [a, b, c, d] = this.PARCO, p = 5, verdi = this._verdi ??= ['#6d7c3f', '#7f8a4a', '#5d6d38'].map((h) => new THREE.Color(h)), chiari = this._chiari ??= ['#8e9655', '#9ba060', '#7d8a4c'].map((h) => new THREE.Color(h));
    for (let j = Math.ceil(Math.max(c, t.n0) / p); j * p < Math.min(d, t.n1); j++) {
      for (let i = Math.ceil(Math.max(a, t.e0) / p); i * p < Math.min(b, t.e1); i++) {
        const h1 = hash2(i * 11 + 5, j * 19 + 7), h2 = hash2(i * 3 + 23, j * 5 + 1), e = (i + (h1 - 0.5) * 0.8) * p, n = (j + (h2 - 0.5) * 0.8) * p;
        if (!(Tiles.at(e, n) === t) || (far && (i + 2 * j) % 3) || fbm(e * 0.05, n * 0.05, 2) + h1 * 0.5 < 0.18) continue;
        const s = 0.7 + 0.6 * h2, k = Math.floor(h1 * 2.99);
        if (Campi.at(e, n).tipo !== Campi.TIPO.INCOLTO || Terrain.conformer.clearance(e, n) < 1.4 * s + 0.8 || Buildings.occupied(e, n) || this.suGradone(e, n) || Parco.inBosco(e, n)) continue;
        Tiles.put(tb, far ? F.lontana : F.chioma, verdi[k], e, Terrain.heightAt(e, n) + 0.45 * s, n, 1.4 * s, (far ? 0.6 : 0.95) * s, 1.3 * s, h1 * 6, chiari[k]);
        if (!far) this.count.cespugli++;
      }
    }
  },

  /** I gradoni di roccia del riquadro t lungo le `linee` della CTR (anche quelle di CanyonNord); restituisce quanti pezzi ha fatto. */
  rocce(t, tb, Tiles, PARETE, linee) {
    const c = new THREE.Color();
    let fatti = 0;
    for (const L of this._gradoni((e, n) => Tiles._meshY(e, n), linee)) {
      for (let i = 0; i + 1 < L.length; i++) {
        const a = L[i], b = L[i + 1], me = (a.e + b.e) / 2, mn = (a.n + b.n) / 2;
        if (Tiles.at(me, mn) !== t || a.su - a.g + b.su - b.g < 0.5 || [a, b].some((p) => Terrain.conformer.clearance(p.e, p.n) < 1.5 || Terrain.conformer.clearance(p.E, p.N) < 1.5)) continue;
        World.rockColor(c, me, mn);
        const fuori = [-(a.x + b.x) / 2, 0, (a.y + b.y) / 2], piede = Math.min(a.g, b.g), cima = Math.max(a.su, b.su);
        tb.quad([a.e, a.g - 0.6, -a.n], [b.e, b.g - 0.6, -b.n], [b.e, b.su, -b.n], [a.e, a.su, -a.n], c, [PARETE, piede, cima, 0, PARETE, piede, cima, 0, PARETE, piede, cima, 0, PARETE, piede, cima, 0], fuori);
        tb.quad([a.e, a.su, -a.n], [b.e, b.su, -b.n], [b.E, b.su - 0.1, -b.N], [a.E, a.su - 0.1, -a.N], c.multiplyScalar(0.97), null, [0, 1, 0]);
        fatti++;
      }
    }
    return fatti;
  },

  /** Gradoni e alberi isolati del riquadro t. `PARETE`: il tipo di superficie della roccia. */
  build(t, tb, Tiles, PARETE, far = false) {
    const G = GEO.tufara;
    if (!G || t.e0 > 60 || t.e1 < -510 || t.n0 > -320 || t.n1 < -810) return;
    const pal = this.pal(), mio = (e, n) => Tiles.at(e, n) === t;
    if (!far) this.count.gradoni += this.rocce(t, tb, Tiles, PARETE, G.gradoni);
    const F = Tiles.formeCampo();
    this._macchia(t, tb, Tiles, F, far);
    for (const [e, n] of DATA.pairs(G.alberi)) {
      if (!mio(e, n)) continue;
      const h1 = hash2(Math.round(e * 10), Math.round(n * 10)), h2 = hash2(Math.round(n * 10), Math.round(e * 10)), s = 0.9 + 0.5 * h1, k = Math.floor(h2 * 2.99);
      if (Terrain.conformer.clearance(e, n) < 2.3 * s + 0.6 || Buildings.occupied(e, n)) continue;
      const g = Terrain.heightAt(e, n);
      if (!far) Tiles.put(tb, F.tronco, pal.tronco, e, g - 0.2, n, 1.5, 2.2 * s, 1.5, h1 * 6);
      Tiles.put(tb, far ? F.lontana : F.chioma, pal.sotto[k], e, g + 2.9 * s, n, 2.2 * s, 1.8 * s, 2.1 * s, h1 * 6, pal.sopra[k]);
      if (!far) this.count.alberi++;
    }
  },
};

export { Tufara };
