// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, TAU, lerp, rng } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { GOLA, Gola, Ravine, Terrain } from '../terreno.js';
import { MeshFit, Tiles } from '../riquadri.js';
import { Details } from './index.js';

/**
 * CAPOTENDA (blocco N5, piano approvato dal committente il 14/10/2026): la gola è in GOLA e Gola (sezione 4), i laghetti nel
 * nastro del torrente (World.buildRiver). Qui, nello strato dei dettagli (solo da vicino, dopo «Parti» con Tiles.later): i
 * sassi del guado (OSM w578916735, ford=stepping_stones); la passerella di legno col corrimano (sul satellite a zoom 20 è il
 * sentiero OSM a zig-zag) e la bancata con le bocche delle cave di salnitro e le grate (foto di utenti del 2020 e del 2022;
 * non sono in OSM: posizione indicativa); la grotta del Padre Eterno al punto OSM n4491972089; muretti a secco (indicativi,
 * dal satellite) e la rovina OSM n13243527101; i filari della vigna di Botromagno (GEO.capotenda.vigna: nord-sud ogni
 * 2,5 m, a spalliera); cespugli sulle pareti della gola. Niente sulle vie e sui sentieri.
 */
const Capotenda = {
  BB: [-840, -360, 700, 1330],
  PASSERELLA: [-728, -664, 866, 902], CAVE: [-694, -644, 867, 895], GROTTA: [-622, 873], ROVINA: [-621, 966],
  MURETTI: [
    [[-640, 958], [-631, 979], [-612, 984], [-600, 978]], [[-633, 955], [-627, 944], [-611, 940]],
    [[-706, 948], [-690, 952], [-688, 963], [-704, 961], [-706, 948]], [[-694, 990], [-676, 992], [-674, 1002], [-692, 1000]],
    [[-660, 915], [-648, 920], [-640, 932]],
  ],
  count: { sassi: 0, passerella: 0, cave: 0, muretti: 0, filari: 0, cespugli: 0 },
  build() {
    const C = (...h) => h.map((x) => new THREE.Color(x));
    this.col = {
      stone: C('#d3ccb8', '#c2baa3', '#dcd5c2', '#b9b098'), rock: C('#e2dccd', '#d4ccb8', '#cbc2ab', '#dbd4c2'), damp: C('#b0a68d')[0],
      hole: C('#2b241d')[0], iron: C('#3b3630')[0], wood: C('#9a7a55', '#8a6c4a', '#a5855e'), rail: C('#7d6243')[0],
      leaf: C('#5d7a30', '#68852f', '#56722c'), trunk: C('#6d5a43')[0], dry: C('#a49a7a', '#b3a988', '#988e70'), shrub: C('#5b6b35', '#677a3c', '#4f6230'),
    };
    for (const f of ['guado', 'passerella', 'cave', 'grotta', 'muretti', 'vigna', 'verde']) this[f]();
  },
  _tb(e, n, layer = 'dettagli') { return Tiles.builderAt(e, n, layer); },
  _free(e, n, gap) { return Terrain.conformer.clearance(e, n) > gap; },
  /** Fuori dal passaggio di ogni via e sentiero (come simula: mezza larghezza − 0,2 m), con `m` di margine. */
  _off(e, n, m = 0.15) { const c = Details.net.closestSample(e, n); return !c || c.d > c.edge.width / 2 - 0.2 + m; },

  /** I sassi del guado, uno ogni 1,1 m dove il sentiero passa sull'acqua (edge.wet), con la cima alla quota del sentiero. */
  guado() {
    const edge = Details.net.edges.find((x) => x.wet), r = rng(5309);
    if (!edge) return;
    const S = edge.samples, P = [];
    for (let i = 0; i <= edge.count; i++) if (edge.wet[i]) P.push(i);
    const k = Math.max(2, Math.round(((P.length - 1) * edge.step) / 1.1) + 1);
    for (let j = 0; j < k; j++) {
      const f = P[0] + (j / (k - 1)) * (P[P.length - 1] - P[0]), i = Math.min(Math.floor(f), edge.count - 1), t = f - i;
      const at = (o) => lerp(S[i * 3 + o], S[i * 3 + 3 + o], t), x = at(0) + (r() - 0.5) * 0.2, z = at(2) + (r() - 0.5) * 0.2, rad = 0.4 + r() * 0.1;
      const giro = r() * TAU, tinta = Math.floor(r() * 4);
      if (MeshFit.quota(x, -z) > at(1) - 0.02) continue;       // già sulla riva: il terreno lo coprirebbe
      const g = new THREE.CylinderGeometry(rad * 0.95, rad * 1.1, 0.8, 7).rotateY(giro).scale(1.15, 1, 0.85).translate(x, at(1) - 0.4, z);
      this._tb(x, -z).addGeometry(g, this.col.stone[tinta]);
      this.count.sassi++;
    }
  },

  /** I campioni dei sentieri di Capotenda dentro il rettangolo bb, a pezzi contigui: [[x, y, z, edge], …]. */
  _runs(bb) {
    const out = [];
    for (const edge of Details.net.edges) {
      if (!edge.walk || edge.turn || !/Capotenda/.test(edge.name)) continue;
      const S = edge.samples;
      let cur = null;
      for (let i = 0; i <= edge.count; i++) {
        const e = S[i * 3], n = -S[i * 3 + 2];
        if (e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3]) (cur ??= (out.push([]), out[out.length - 1])).push([e, S[i * 3 + 1], S[i * 3 + 2], edge]);
        else cur = null;
      }
    }
    return out.filter((r) => r.length > 1);
  },

  /** La passerella: assi di traverso sul sentiero (agli incroci resta la terra) e il corrimano fuori dal passaggio. */
  passerella() {
    const c = new THREE.Color();
    for (const run of this._runs(this.PASSERELLA)) {
      let along = 0, post = 0;
      for (let k = 0; k + 1 < run.length; k++) {
        const [x0, y0, z0, edge] = run[k], [x1, y1, z1] = run[k + 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l;
        const tb = this._tb(x0, -z0), V = (x, y, z, s) => [x - uz * s, y + 0.12, z + ux * s];
        c.copy(this.col.wood[Math.floor(along / 0.7) % 3]);
        if (![edge.a, edge.b].some((N) => N.edges.length > 2 && Math.hypot(N.e - x0, N.n + z0) < 3.2)) tb.quad(V(x0, y0, z0, 1.15), V(x0, y0, z0, -1.15), V(x1, y1, z1, -1.15), V(x1, y1, z1, 1.15), c, null, [0, 1, 0]);
        along += l;
        this.count.passerella += 2;
        if (along - post < 2) continue;
        post = along;
        for (const s of [1.35, -1.35]) {                                               // paletto e tratto fino al paletto di prima
          const [px, , pz] = V(x1, 0, z1, s), [qx, , qz] = V(x0, 0, z0, s), g = Terrain.heightAt(px, -pz), lo = Math.min(g, y1) - 0.1, top = Math.max(g, y1) + 1;
          if (!this._off(px, -pz)) continue;
          tb.box(px, -pz, lo, 0.11, top - lo, 0.11, [ux, -uz], this.col.rail);
          const L = Math.hypot(px - qx, pz - qz);
          if (L > 0.3 && L < 3.2 && [0, 0.25, 0.5, 0.75].every((t) => this._off(lerp(qx, px, t), -lerp(qz, pz, t))))
            tb.box((px + qx) / 2, -(pz + qz) / 2, (top + Math.max(Terrain.heightAt(qx, -qz), y0) + 1) / 2 - 0.05, L, 0.08, 0.09, [(px - qx) / L, -(pz - qz) / L], this.col.rail);
          this.count.passerella++;
        }
      }
    }
  },

  /** Lastrone di roccia: fronte da F0 a F1 ([est, nord], base y0, cima ya e yb), profondo `dep` verso `nrm`, spigoli mossi. */
  _slab(tb, F0, F1, nrm, dep, y0, ya, yb, color, r) {
    const j = () => (r() - 0.5) * 0.5, P = (F, k, y) => [F[0] + nrm[0] * k + j(), y, -(F[1] + nrm[1] * k) + j()];
    const A = P(F0, 0, y0), B = P(F1, 0, y0), A1 = P(F0, 0, ya), B1 = P(F1, 0, yb), C = P(F1, dep, y0), D = P(F0, dep, y0), C1 = P(F1, dep, yb + j() * 2), D1 = P(F0, dep, ya + j() * 2);
    tb.quad(A, B, B1, A1, color, null, [-nrm[0], 0, nrm[1]]);
    tb.quad(A1, B1, C1, D1, color, null, [0, 1, 0]);
    tb.quad(B, C, C1, B1, color, null, [F1[0] - F0[0], 0, F0[1] - F1[1]]);
    tb.quad(D, A, A1, D1, color, null, [F0[0] - F1[0], 0, F1[1] - F0[1]]);
    tb.quad(C, D, D1, C1, color, null, [nrm[0], 0, -nrm[1]]);
  },

  /**
   * La bancata delle cave di salnitro, a 3,4 m dal sentiero dal lato lontano dalla gola: zoccolo umido con le bocche
   * rettangolari, cengia sporgente, cima mossa (foto del 2020); due bocche con la grata di ferro alta (foto del 2022).
   */
  cave() {
    const run = this._runs(this.CAVE).sort((a, b) => b.length - a.length)[0], r = rng(4417), col = this.col, c = new THREE.Color();
    if (!run) return;
    const front = [];
    let along = 0, last = -1e9, side = 0;
    for (let i = 1; i < run.length; i++) {
      along += Math.hypot(run[i][0] - run[i - 1][0], run[i][2] - run[i - 1][2]);
      if (along - last < 3 && i < run.length - 1) continue;
      last = along;
      const [x, y, z] = run[i], a = run[Math.max(0, i - 3)], b = run[Math.min(run.length - 1, i + 3)], te = b[0] - a[0], tn = a[2] - b[2], tl = Math.hypot(te, tn) || 1;
      side ||= Ravine.side(x - tn / tl * 8, -z + te / tl * 8).d > Ravine.side(x + tn / tl * 8, -z - te / tl * 8).d ? 1 : -1;
      const nrm = [(-tn / tl) * side, (te / tl) * side];
      front.push({ F: [x + nrm[0] * 3.4, -z + nrm[1] * 3.4], nrm, y });
    }
    for (let k = 0; k + 1 < front.length; k++) {
      const { F: F0, y: ya } = front[k], { F: F1, y: yb } = front[k + 1];
      if (!this._free(...F0, 1.4) || !this._free(...F1, 1.4)) continue;
      const nrm = [(front[k].nrm[0] + front[k + 1].nrm[0]) / 2, (front[k].nrm[1] + front[k + 1].nrm[1]) / 2], tb = this._tb(...F0);
      const sh = (F, d) => [F[0] + nrm[0] * d, F[1] + nrm[1] * d], g = Math.min(Terrain.heightAt(...F0), Terrain.heightAt(...F1), ya, yb) - 0.7;
      const h = Math.max(5.6, Terrain.heightAt(...sh(F0, 5)) - g + 1.4, Terrain.heightAt(...sh(F1, 5)) - g + 1.4);
      this._slab(tb, F0, F1, nrm, 4.5, g, g + 3.6 + r() * 0.3, g + 3.6 + r() * 0.3, c.copy(col.rock[k % 4]).lerp(col.damp, 0.4), r);
      this._slab(tb, sh(F0, -0.7), sh(F1, -0.7), nrm, 4.6, g + 3.5, g + 4.5 + r() * 0.3, g + 4.5 + r() * 0.3, col.rock[(k + 1) % 4], r);
      this._slab(tb, sh(F0, 0.5), sh(F1, 0.5), nrm, 4, g + 4.4, g + h + (r() - 0.5) * 1.4, g + h + (r() - 0.5) * 1.4, col.rock[(k + 3) % 4], r);
      const kind = [1, 0, 0, 2, 0, 1, 0, 3, 0, 0, 1, 0][k % 12];                           // 1 bocca, 2 bocca larga, 3 alta; 2 e 3 con la grata
      if (!kind) continue;
      const L = Math.hypot(F1[0] - F0[0], F1[1] - F0[1]), u = [(F1[0] - F0[0]) / L, (F1[1] - F0[1]) / L], M = sh([(F0[0] + F1[0]) / 2, (F0[1] + F1[1]) / 2], -0.04);
      const bw = Math.min(L - 0.6, [0, 1.1, 2.4, 1.5][kind]), bh = [0, 1.8, 2.6, 2.9][kind], b0 = g + 0.7;
      const Q = (s, hh, o = 0) => [M[0] + u[0] * s - nrm[0] * o, b0 + hh, -(M[1] + u[1] * s - nrm[1] * o)];
      tb.quad(Q(-bw / 2, 0), Q(bw / 2, 0), Q(bw / 2, bh), Q(-bw / 2, bh), col.hole, null, [-nrm[0], 0, nrm[1]]);
      if (kind > 1) {
        for (let q = 0; q <= 6; q++) { const p = Q(-bw / 2 + (q * bw) / 6, 0, 0.1); tb.box(p[0], -p[2], b0, 0.05, bh, 0.05, u, col.iron); }
        for (const hh of [0.15, bh / 2, bh - 0.1]) { const p = Q(0, 0, 0.1); tb.box(p[0], -p[2], b0 + hh, bw, 0.06, 0.05, u, col.iron); }
      }
      this.count.cave++;
    }
  },

  /** La grotta del Padre Eterno: uno sperone di roccia col fronte verso il torrente e la bocca ad arco. */
  grotta() {
    const [e0, n0] = this.GROTTA, q = Ravine.side(e0, n0), d = Math.hypot(q.e - e0, q.n - n0) || 1, r = rng(2208);
    const ne = (q.e - e0) / d, nn = (q.n - n0) / d, u = [-nn, ne], fe = e0 + ne * 1.5, fn = n0 + nn * 1.5;   // [ne, nn]: verso il torrente
    const gf = Terrain.heightAt(fe + ne * 0.8, fn + nn * 0.8), tb = this._tb(e0, n0), top = Math.max(Terrain.heightAt(e0 - ne * 4, n0 - nn * 4) + 0.3, gf + 4.6);
    const F = (s) => [fe + u[0] * s, fn + u[1] * s];
    this._slab(tb, F(-4), F(-1), [-ne, -nn], 5, gf - 1.5, top - 0.8, top, GOLA.pal[1], r);
    this._slab(tb, F(-1.3), F(1.3), [-ne, -nn], 5, gf - 1.5, top, top + 0.3, GOLA.pal[3], r);
    this._slab(tb, F(1), F(3.8), [-ne, -nn], 5, gf - 1.5, top + 0.2, top - 1.1, GOLA.pal[2], r);
    const arch = new THREE.Shape();
    arch.moveTo(-1.1, 0); arch.lineTo(1.1, 0); arch.lineTo(1.1, 1.5); arch.absarc(0, 1.5, 1.1, 0, Math.PI, false); arch.lineTo(-1.1, 0);
    const g = new THREE.ShapeGeometry(arch, 4).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0], 0, -u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(ne, 0, -nn)));
    tb.addGeometry(g.translate(fe + ne * 0.05, gf + 0.2, -(fn + nn * 0.05)), this.col.hole);
  },

  /** Muretti a secco (0,8–1,1 m, con le brecce) e la rovina: un ricovero di 5 × 4 m senza tetto, coi muri crollati a tratti. */
  muretti() {
    const r = rng(8821), c = new THREE.Color();
    const wall = (A, B, step, hmin, hvar, gap, th) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], m = Math.max(1, Math.round(L / step)), l = L / m + 0.06;
      for (let j = 0; j < m; j++) {
        const e = lerp(A[0], B[0], (j + 0.5) / m), n = lerp(A[1], B[1], (j + 0.5) / m), h = hmin + r() * hvar;
        if (r() < gap || [-0.5, 0, 0.5].some((t) => !this._free(e + u[0] * l * t, n + u[1] * l * t, 1.0))) continue;
        const g = Math.min(Terrain.heightAt(e - u[0] * l / 2, n - u[1] * l / 2), Terrain.heightAt(e + u[0] * l / 2, n + u[1] * l / 2)) - 0.3;
        this._tb(e, n).box(e, n, g, l, h + 0.3, th, u, c.copy(this.col.dry[Math.floor(r() * 3)]));
        this.count.muretti++;
      }
    };
    for (const line of this.MURETTI) for (let k = 0; k + 1 < line.length; k++) wall(line[k], line[k + 1], 2.6, 0.75, 0.35, 0.12, 0.7);
    const [e0, n0] = this.ROVINA, R = [[-2.5, -2], [2.5, -2], [2.5, 2], [-2.5, 2]].map(([x, y]) => [e0 + 0.8 * x - 0.6 * y, n0 + 0.6 * x + 0.8 * y]);
    R.forEach((A, k) => wall(A, R[(k + 1) % 4], 1.25, 0.6, 1.7, 0.15, 0.6));
  },

  /** I filari della vigna: siepi verdi a spalliera nord-sud ogni 2,5 m, coi ceppi scuri sotto, a tratti di 12 m. */
  vigna() {
    const P = GEO.capotenda?.vigna?.length ? DATA.pairs(GEO.capotenda.vigna) : null;
    if (!P) return;
    const [a, b] = Plane.bbox(P), col = this.col;
    for (let x = Math.ceil((a + 1.25) / 2.5) * 2.5, row = 0; x < b; x += 2.5, row++) {
      const ys = [];                                                                   // dove il filare entra ed esce dal poligono
      P.forEach(([e0, n0], i) => { const [e1, n1] = P[(i + 1) % P.length]; if ((e0 <= x) !== (e1 <= x)) ys.push(n0 + ((x - e0) / (e1 - e0)) * (n1 - n0)); });
      ys.sort((p, q) => p - q);
      for (let k = 0; k + 1 < ys.length; k += 2) {
        const n0 = ys[k] + 1.2, n1 = ys[k + 1] - 1.2, m = Math.max(1, Math.round((n1 - n0) / 12)), C = col.leaf[row % 3];
        if (n1 - n0 < 3) continue;
        for (let j = 0; j < m; j++) {
          const na = lerp(n0, n1, j / m), nb = lerp(n0, n1, (j + 1) / m), ga = Terrain.heightAt(x, na), gb = Terrain.heightAt(x, nb), tb = this._tb(x, (na + nb) / 2);
          const V = (s, n, h, w) => [x + s * w, (n === na ? ga : gb) + h, -n];
          for (const s of [1, -1]) {
            tb.quad(V(s, na, -0.1, 0.11), V(s, nb, -0.1, 0.11), V(s, nb, 0.55, 0.22), V(s, na, 0.55, 0.22), col.trunk, null, [s, 0, 0]);
            tb.quad(V(s, na, 0.55, 0.22), V(s, nb, 0.55, 0.22), V(s, nb, 1.4, 0.3), V(s, na, 1.4, 0.3), C, null, [s, 0, 0]);
          }
          tb.quad(V(1, na, 1.4, 0.3), V(1, nb, 1.4, 0.3), V(-1, nb, 1.4, 0.3), V(-1, na, 1.4, 0.3), C, null, [0, 1, 0]);
          for (const [n, last, o] of [[na, j === 0, 1], [nb, j === m - 1, -1]]) if (last) tb.quad(V(1, n, -0.1, 0.3), V(-1, n, -0.1, 0.3), V(-1, n, 1.4, 0.3), V(1, n, 1.4, 0.3), C, null, [0, 0, o]);
        }
        this.count.filari++;
      }
    }
  },

  /** Cespugli sulle pareti della gola, lontano dai sentieri. */
  verde() {
    const round = Tiles.treeShapes().round, r = rng(6143), [a, b, c, d] = GOLA.box;
    for (let k = 0; k < 160; k++) {
      const e = lerp(a, b, r()), n = lerp(c, d, r()), q = Ravine.bed(e, n), s = 0.7 + r() * 0.8, rot = r() * TAU;
      if (q.d < 4 || q.d > GOLA.wall + 6 || Gola.weight(q.s) < 0.3 || !this._free(e, n, 2.2) || Gola.path(e, n) < 3) continue;
      Tiles.put(this._tb(e, n, 'alberi'), round, this.col.shrub[k % 3], e, Terrain.heightAt(e, n) + 0.35 * s, n, 1.3 * s, 0.9 * s, 1.3 * s, rot);
      this.count.cespugli++;
    }
  },
};

export { Capotenda };
