// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { Plane, TAU, hash2, rng } from '../util.js';
import { COVER, DATA, GEO } from '../dati.js';
import { Relief, Terrain } from '../terreno.js';
import { Campi } from '../campi.js';
import { wallFrame } from '../mondo.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiBoscoDaVicino = {

  /**
   * BLOCCO L, IL BOSCO DA VICINO (GEO.bosco, posizioni del diorama; zone a scala reale).
   * Area Quercus: i tre campi di OSM (il centrale da tennis, gli altri da calcetto, come dice
   * GravinaLife e mostra il satellite) con la rete, la tribunetta e i tavoli (maneggio e giochi tolti
   * nel blocco M1: non ci sono); il parcheggio «Terra Rossa» lungo la strada. Vivaio: vasche con
   * l'acqua verde e aiuole in file. Davanti al vivaio l'area pic-nic (indicazione del committente, forme da Street View):
   * spiazzo di ghiaia, staccionate a due traverse, scaletta col corrimano, la scritta «SIC DIFESA
   * GRANDE» sul pendio verso la strada, vialetti bordati, tavoli, querce giovani coi tutori, pini,
   * cipressi e un lampione. Tutto nello strato dei dettagli dei riquadri, mai sulla carreggiata.
   */
  bosco() {
    const B = GEO.bosco;
    if (!B) return;
    const C = (h) => new THREE.Color(h), P = (flat) => DATA.pairs(flat);
    const col = {
      tennis: C('#5d8c47'), turf: C('#3f7a3c'), line: C('#f1eee4'), mesh: C('#2f4a3a'), wood: C('#8a6443'), woodDark: C('#654630'),
      gravel: C('#e4dfd3'), dirt: C('#a07f5c'), concrete: C('#c9c3b6'), water: C('#5d8757'), white: C('#f7f5ef'),
      leaf: [C('#56682f'), C('#6a7a36'), C('#4a5e2c')], pine: [C('#4f6b35'), C('#5b7a3a')], bark: C('#6b4a33'),
    };
    const dir = (a) => [Math.cos(a), Math.sin(a)];
    const at = (c, a, x, y) => { const u = dir(a); return [c[0] + u[0] * x - u[1] * y, c[1] + u[1] * x + u[0] * y]; };
    /** Lastra orientata (angolo `a`) che copre il terreno sotto: restituisce la quota del piano. */
    const slab = (tb, c, a, L, W, color, lift = 0.05, top = null) => {
      const hs = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => Terrain.heightAt(...at(c, a, (x * L) / 2, (y * W) / 2)));
      const y1 = top ?? Math.max(...hs) + lift, y0 = Math.min(...hs) - 0.4;
      tb.addGeometry(new THREE.BoxGeometry(L, y1 - y0, W).rotateY(a).translate(c[0], (y0 + y1) / 2, -c[1]), color);
      return y1;
    };
    /** Rettangolo della sagoma e se è tutto libero dalle vie. */
    const rectOf = (pts) => { const r = Plane.orientedRect(pts); return { c: r.c, a: Math.atan2(r.u[1], r.u[0]), L: 2 * r.hl, W: 2 * r.hw }; };
    const clearRect = (c, a, L, W, gap = 0.4) => [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]
      .every(([x, y]) => this.free(...at(c, a, (x * L) / 2, (y * W) / 2), gap));
    /** Toppe quadrate di `size` m dove il poligono è libero (parcheggio, spiazzi): niente sulla strada. */
    const patch = (pts, color, size = 3) => {
      const bb = Plane.bbox(pts);
      for (let e = bb[0] + size / 2; e < bb[1]; e += size) for (let n = bb[2] + size / 2; n < bb[3]; n += size) {
        if (!Plane.contains(pts, e, n) || !this.free(e, n, size * 0.6)) continue;
        slab(this.near([e, n]), [e, n], 0, size + 0.05, size + 0.05, color, 0.03);
      }
    };
    const table = (tb, c, a) => {                                            // tavolo da pic-nic con le due panche
      const y = Terrain.heightAt(...c);
      tb.addGeometry(new THREE.BoxGeometry(1.9, 0.07, 0.8).rotateY(a).translate(c[0], y + 0.75, -c[1]), col.wood);
      for (const s of [-1, 1]) {
        const p = at(c, a, 0, s * 0.72);
        tb.addGeometry(new THREE.BoxGeometry(1.9, 0.06, 0.3).rotateY(a).translate(p[0], y + 0.45, -p[1]), col.wood);
        const q = at(c, a, s * 0.75, 0);
        tb.addGeometry(new THREE.BoxGeometry(0.1, 0.75, 1.6).rotateY(a).translate(q[0], y + 0.37, -q[1]), col.woodDark);
      }
    };
    /** Punti liberi in un anello attorno a `c`, a distanze tra r0 e r1, lontani fra loro almeno `gap`. */
    const spots = (c, r0, r1, count, gap, seed, test = () => true) => {
      const rnd = rng(seed), out = [];
      for (let k = 0; k < count * 30 && out.length < count; k++) {
        const a = rnd() * TAU, r = r0 + rnd() * (r1 - r0), p = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r];
        if (this.free(p[0], p[1], 2.2) && test(p) && out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > gap)) out.push(p);
      }
      return out;
    };

    // ── Area Quercus ──
    for (const [kind, flat] of B.campi) {
      const r = rectOf(P(flat)), tb = this.near(r.c);
      if (!clearRect(r.c, r.a, r.L, r.W, 0.2)) continue;
      const y = slab(tb, r.c, r.a, r.L, r.W, kind === 0 ? col.tennis : col.turf, 0.06);
      const line = (x, yy, L, W) => { const p = at(r.c, r.a, x, yy); tb.addGeometry(new THREE.BoxGeometry(L, 0.02, W).rotateY(r.a).translate(p[0], y + 0.01, -p[1]), col.line); };
      for (const s of [-1, 1]) { line(0, s * (r.W / 2 - 1.2), r.L - 2.2, 0.1); line(s * (r.L / 2 - 1.1), 0, 0.1, r.W - 2.3); }
      line(0, 0, 0.1, r.W - 2.3);
      if (kind === 0) {                                                   // rete del tennis
        const p = at(r.c, r.a, 0, 0);
        tb.addGeometry(new THREE.BoxGeometry(0.05, 0.95, r.W - 1.6).rotateY(r.a).translate(p[0], y + 0.47, -p[1]), col.mesh);
      } else {
        for (const s of [-1, 1]) {                                        // porte del calcetto
          const p = at(r.c, r.a, s * (r.L / 2 - 1.2), 0);
          for (const q of [-1.5, 1.5]) { const g = at(p, r.a, 0, q); tb.addGeometry(new THREE.BoxGeometry(0.1, 2, 0.1).translate(g[0], y + 1, -g[1]), col.white); }
          tb.addGeometry(new THREE.BoxGeometry(0.1, 0.1, 3.1).rotateY(r.a).translate(p[0], y + 2, -p[1]), col.white);
        }
      }
      const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, yy]) => at(r.c, r.a, (x * r.L) / 2, (yy * r.W) / 2));
      k.forEach((A, i) => this.fence(this.minore(A, tb), A, k[(i + 1) % 4], 3.2, col.mesh, { step: 3, rail: true, thin: true }));   // fase 4, blocco 2
    }
    {
      const r = rectOf(P(B.tribuna)), tb = this.near(r.c), y = Terrain.heightAt(...r.c);   // tribunetta a tre gradoni
      for (let k = 0; k < 3; k++) {
        const p = at(r.c, r.a, 0, (k - 1) * (r.W / 3));
        tb.addGeometry(new THREE.BoxGeometry(r.L, 0.45 * (k + 1), r.W / 3).rotateY(r.a).translate(p[0], y + 0.22 * (k + 1), -p[1]), col.concrete);
      }
    }
    const q = B.quercus, sport = (p) => Relief.coverAt(...p) === COVER.SPORT && Campi.at(...p).tipo !== Campi.TIPO.PISTA;
    // Blocco M1: il committente ha detto che maneggio e giochi non ci sono; restano i tavoli.
    for (const [k, p] of spots(q, 14, 40, 5, 6, 77, sport).entries()) table(this.near(p), p, hash2(k, 5) * TAU);

    // ── Vivaio: vasche e aiuole in file ──
    for (const flat of B.vasche) {
      const r = rectOf(P(flat)), tb = this.near(r.c);
      if (!clearRect(r.c, r.a, r.L, r.W, 0.5)) continue;
      const top = slab(tb, r.c, r.a, r.L, r.W, col.concrete, 0.7);
      slab(tb, r.c, r.a, r.L - 0.8, r.W - 0.8, col.water, 0, top + 0.02);
    }
    {
      const c = B.aiuole, road = this.net.closestSample(...c), S = road.edge.samples, k = Math.min(road.i, road.edge.count - 1) * 3;
      const a = Math.atan2(-(S[k + 5] - S[k + 2]), S[k + 3] - S[k]), rnd = rng(311);
      for (let row = 0; row < 9; row++) for (let i = 0; i < 16; i++) {
        const p = at(c, a, (i - 7.5) * 1.8, (row - 4) * 3.2);
        if (!this.free(p[0], p[1], 1.5)) continue;
        const tb = this.near(p), y = Terrain.heightAt(...p);
        if (i === 0) slab(tb, at(c, a, 0, (row - 4) * 3.2), a, 29, 1.3, col.dirt, 0.04);
        const g = new THREE.IcosahedronGeometry(0.35 + rnd() * 0.25, 0).scale(1, 0.8, 1).translate(p[0], y + 0.4, -p[1]);
        tb.addGeometry(g, col.leaf[Math.floor(rnd() * 3)]);
      }
    }

    // ── Area pic-nic e scritta «SIC DIFESA GRANDE» davanti al vivaio ──
    this.picnic(B, col, { at, dir, slab, table, spots, patch });
  },

  /** Area pic-nic davanti al vivaio: il sistema locale è la strada (u lungo la via, v verso il prato). */
  picnic(B, col, { at, slab, table, spots }) {
    const [se, sn] = B.scritta, road = this.net.closestSample(se, sn), E = road.edge, S = E.samples;
    const k = Math.min(road.i, E.count - 1) * 3, R = [S[k], -S[k + 2]];
    let u = [S[k + 3] - S[k], -(S[k + 5] - S[k + 2])];
    const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul];
    let v = [-u[1], u[0]];
    if ((se - R[0]) * v[0] + (sn - R[1]) * v[1] < 0) v = [-v[0], -v[1]];
    const L = (x, y) => [R[0] + u[0] * x + v[0] * y, R[1] + u[1] * x + v[1] * y];
    const a = Math.atan2(u[1], u[0]), w = E.width / 2;
    const v0 = w + 0.9, v1 = v0 + 6.5, v2 = v1 + 6;                    // spiazzo, staccionata bassa, staccionata alta
    // spiazzo di ghiaia bianca lungo la strada: una superficie che segue il terreno, a quadrati di 1,5 m
    const gy = (x, y) => { const p = L(x, y); return [p[0], Terrain.heightAt(...p) + 0.16, -p[1]]; };
    for (let x = -18; x < 18; x += 1.5) for (let y = v0 + 0.3; y < v1 - 0.1; y += 1.5) {
      const p = L(x + 0.75, y + 0.75);
      if (!this.free(p[0], p[1], 0.4)) continue;
      const q = [gy(x, y), gy(x + 1.5, y), gy(x + 1.5, y + 1.5), gy(x, y + 1.5)];
      if (u[0] * v[1] - u[1] * v[0] < 0) q.reverse();                  // sempre in senso antiorario visto dall'alto
      this.near(p).quad(...q, col.gravel);
    }
    const stairX = 13;
    for (const [vy, from, to] of [[v1, -18, 18], [v2, -18, 18]]) {
      for (const [x0, x1] of [[from, stairX - 1], [stairX + 1, to]]) this.fence(this.minore(L((x0 + x1) / 2, vy)), L(x0, vy), L(x1, vy), 1.1, col.wood, { rail: true, step: 2.5 });
    }
    for (let i = 0; i < 9; i++) {                                     // scaletta di legno col corrimano
      const vy = v1 + (i + 0.5) * ((v2 - v1) / 9), p = L(stairX, vy), tb = this.near(p), y = Terrain.heightAt(...p) + i * 0.08;
      tb.addGeometry(new THREE.BoxGeometry(1.6, 0.12, 0.5).rotateY(a).translate(p[0], y + 0.1, -p[1]), col.wood);
      for (const s of [-1, 1]) if (i % 2 === 0) { const q = L(stairX + s * 0.9, vy); tb.addGeometry(new THREE.BoxGeometry(0.08, 1, 0.08).translate(q[0], y + 0.5, -q[1]), col.woodDark); }
    }
    for (const s of [-1, 1]) this.fence(this.minore(L(stairX + s * 0.9, (v1 + v2) / 2)), L(stairX + s * 0.9, v1), L(stairX + s * 0.9, v2), 1, col.woodDark, { rail: true, step: 6 });
    this.scritta(L(-2, (v1 + v2) / 2 - 0.6), [-v[0], -v[1]], col);
    // prato in pendio: vialetti di ghiaia bordati di travetti, tavoli, alberi giovani coi tutori, pini, cipressi, un lampione
    const lawn = L(0, v2 + 16);
    for (const [dx, dy, len, rot] of [[0, 0, 30, 0], [8, 0, 26, Math.PI / 2]]) {
      const p = at(lawn, a, dx, dy), aa = a + rot;
      if (!this.free(p[0], p[1], 1)) continue;
      const tb = this.near(p);
      slab(tb, p, aa, len, 1.6, col.gravel, 0.04);
      for (const sy of [-0.9, 0.9]) { const q = at(p, aa, 0, sy); tb.addGeometry(new THREE.BoxGeometry(len, 0.14, 0.14).rotateY(aa).translate(q[0], Terrain.heightAt(...q) + 0.1, -q[1]), col.woodDark); }
    }
    const inLawn = (p) => { const d = [p[0] - R[0], p[1] - R[1]], y = d[0] * v[0] + d[1] * v[1]; return y > v2 + 2 && y < v2 + 34; };
    const places = spots(lawn, 4, 22, 24, 4.5, 404, inLawn), rnd = rng(405);
    places.forEach((p, i) => {
      const tb = this.near(p), y = Terrain.heightAt(...p);
      if (i < 6) table(tb, p, a + (rnd() - 0.5) * 0.4);
      else if (i < 14) {                                                // quercia giovane coi tre tutori
        this.tree(tb, p[0], p[1], 3.2 + rnd(), 1.1, col.bark, col.leaf, i, 0.6);
        for (let t = 0; t < 3; t++) { const q = [p[0] + Math.cos(t * 2.1) * 0.45, p[1] + Math.sin(t * 2.1) * 0.45]; tb.addGeometry(new THREE.BoxGeometry(0.07, 1.8, 0.07).translate(q[0], y + 0.9, -q[1]), col.wood); }
      } else if (i < 19) this.tree(tb, p[0], p[1], 11 + rnd() * 4, 3, col.bark, col.pine, i, 0.8);   // pino
      else if (i < 23) { const h = 8 + rnd() * 3; tb.addGeometry(new THREE.ConeGeometry(0.9, h, 6).translate(p[0], y + h / 2 + 0.4, -p[1]), new THREE.Color('#3f5a32')); }
      else {                                                            // lampione
        tb.addGeometry(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 5).translate(p[0], y + 2.1, -p[1]), this.col.iron);
        tb.addGeometry(new THREE.BoxGeometry(0.4, 0.45, 0.4).translate(p[0], y + 4.3, -p[1]), new THREE.Color('#f3e2b0'));
      }
    });
  },

  /**
   * Scritta «SIC DIFESA GRANDE»: lettere bianche a blocchi (5 × 7 quadretti, uniti per righe) in
   * rilievo, inclinate sul pendio e rivolte alla strada, con la fogliolina alla fine. Un'unica mesh
   * (lo strato dei dettagli del riquadro), circa 23 m di scritta alta 1,7 m: si legge dalla strada.
   */
  scritta(M, facing, col) {
    const FONT = {
      S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
      C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
      F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'], E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
      A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
      R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    };
    const text = 'SIC DIFESA GRANDE', px = 0.24, tilt = -0.6, depth = 0.22;
    const width = [...text].reduce((w, ch) => w + (ch === ' ' ? 3 : 6), -1) * px;
    const tb = this.near(M), f = wallFrame(tb, M, facing), y0 = Terrain.heightAt(...M) + 0.1;
    let x = -width / 2 - 1;
    const put = (g, color) => f.add(g.rotateX(tilt), color, 0, y0, 0);
    for (const ch of text) {
      if (ch === ' ') { x += 3 * px; continue; }
      FONT[ch].forEach((row, r) => {
        for (let c0 = 0; c0 < 5; c0++) {
          if (row[c0] !== '1' || (c0 > 0 && row[c0 - 1] === '1')) continue;
          let c1 = c0;
          while (c1 < 4 && row[c1 + 1] === '1') c1++;
          const w = (c1 - c0 + 1) * px;
          put(new THREE.BoxGeometry(w, px, depth).translate(x + c0 * px + w / 2, (6 - r) * px + px / 2, depth / 2), col.white);
        }
      });
      x += 6 * px;
    }
    const leaf = new THREE.Shape();                                     // la fogliolina verde in fondo
    leaf.moveTo(0, 0); leaf.quadraticCurveTo(0.9, 0.2, 1.1, 1.3); leaf.quadraticCurveTo(0.1, 1.2, 0, 0);
    put(new THREE.ExtrudeGeometry(leaf, { depth, bevelEnabled: false }).translate(x + 0.1, 0.2, 0), col.leaf[1]);
  },
};

export { metodiBoscoDaVicino };
