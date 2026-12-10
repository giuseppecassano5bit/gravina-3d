// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, TAU, clamp, hash2, lerp, rng, valueNoise } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { Relief, Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { Tiles } from '../riquadri.js';
import { Meninni } from './meninni.js';
import { Capotenda } from './capotenda.js';

/**
 * CASINO SCACCHI (blocco N5b, piano approvato dal committente il 14/10/2026): «Vecchia Domus Storica (Casino Scacchi)» su
 * Google, in Contrada Salsa, solo da guardare (nessuna strada ci arriva). Sulla sagoma OSM w411138777, che è indicativa (sul
 * satellite il corpo alto è quasi quadrato), il rudere di due piani senza tetto in conci di calcare chiaro con la cima crollata
 * a gradini, il portale ad arco con la cornice, le finestre del piano terra murate, le finestrelle sopra e la mensola, e di
 * lato il corpo basso con la porta (foto di utenti su Google, aprile 2026). La cappella con la vela (OSM w411137455) tra i
 * mandorli; i terrazzamenti a muretti a secco sul pendio a est e a sud-est con mandorli e ulivi, e la macchia fitta nel
 * fossato a est (satellite, indicativi). Dove guarda la facciata col portale le foto non lo dicono: qui a sud-est (README).
 */
const Scacchi = {
  ok: false,
  BB: [1140, 1320, -790, -580],
  TERRAZZE: [
    [[1205, -650], [1240, -670], [1262, -700]], [[1200, -680], [1228, -700], [1248, -730]],
    [[1185, -695], [1210, -720], [1230, -748]], [[1168, -705], [1190, -735], [1208, -762]],
  ],
  MACCHIA: Plane.dbl([[1250, -600], [1290, -640], [1300, -720], [1270, -700], [1250, -650]]),
  count: { conci: 0, terrazze: 0, alberi: 0 },
  init() {
    const G = GEO.scacchi;
    if (!G?.casino?.length) return;
    const r = Plane.orientedRect(DATA.pairs(G.casino));
    const u = r.u[0] >= 0 ? r.u : [-r.u[0], -r.u[1]], f = [u[1], -u[0]];          // lungo la sagoma verso nord-est; facciata a sud-est
    const at = (c, x, z) => [c[0] + u[0] * x + f[0] * z, c[1] + u[1] * x + f[1] * z];
    const m = at(r.c, Math.max(0, r.hl - 6), 0), w = at(m, -10, -1.5);              // corpo alto 12 × 10 m, corpo basso 8 × 7 m dietro a sinistra
    const ground = (c, hl, hw) => [-1, 1].flatMap((sx) => [-1, 1].map((sz) => Relief.at(...at(c, sx * hl, sz * hw))));
    const gm = ground(m, 6, 5), gw = ground(w, 4, 3.5);
    Object.assign(this, { ok: true, u, f, at, m, w, yc: Math.max(...gm) + 0.05, y0: Math.min(...gm) - 0.7, yw0: Math.min(...gw) - 0.7 });
    this.top = this.yc + 9.4;
    this.ywc = Math.max(...gw) + 0.05;
    if (G.cappella?.length) {
      const q = Plane.orientedRect(DATA.pairs(G.cappella));
      const to = [m[0] - q.c[0], m[1] - q.c[1]];
      const axes = [q.u, [-q.u[0], -q.u[1]], q.v, [-q.v[0], -q.v[1]]];
      const fc = axes.reduce((a, b) => (b[0] * to[0] + b[1] * to[1] > a[0] * to[0] + a[1] * to[1] ? b : a));
      const along = Math.abs(fc[0] * q.u[0] + fc[1] * q.u[1]) > 0.5;
      this.cap = { c: q.c, f: fc, d: Math.max(3.4, 2 * (along ? q.hl : q.hw)), w: Math.max(3.0, 2 * (along ? q.hw : q.hl)) };
    }
  },
  /** Niente alberelli generici attorno al Casino e alla cappella (Tiles._trees): lì i mandorli dei terrazzi. */
  inside(e, n) { return this.ok && Math.hypot(e - this.m[0], n - this.m[1]) < 26; },

  /** Da lontano (Tiles._building): i muri del corpo alto e del corpo basso, senza aperture. */
  far(tb) {
    if (!this.ok) return;
    const s = new THREE.Color('#cdc3ad'), { u, f, at } = this;
    for (const [c, hl, hw, y0, y1] of [[this.m, 6, 5, this.y0, this.top - 0.6], [this.w, 4, 3.5, this.yw0, this.ywc + 4.0]]) {
      for (const [x, z, L, d] of [[0, hw - 0.4, 2 * hl, u], [0, -hw + 0.4, 2 * hl, u], [hl - 0.4, 0, 2 * hw, f], [-hl + 0.4, 0, 2 * hw, f]]) {
        tb.box(...at(c, x, z), y0, L, y1 - y0, 0.8, d, s);
      }
    }
  },

  build() {
    if (!this.ok) return;
    const C = (...h) => h.map((x) => new THREE.Color(x));
    this.col = {
      stone: C('#d9d0bc', '#cfc5ae', '#e0d8c6', '#c8bea6', '#d4cab4'), trim: C('#e6dfcf')[0], infill: C('#bdb39d', '#b3a991'),
      stain: C('#a3998a')[0], hole: C('#29241e')[0], rubble: C('#cfc6b2', '#bfb59f', '#d8d0bd'), earth: C('#8f7f60')[0],
      plaster: C('#dcd8cc', '#d0cbbe'), roof: C('#8c6d58')[0], ivy: C('#3f5a2c', '#4b6633', '#365027'),
      grass: C('#9aa553', '#a8ae5c', '#8e9a4a'), almond: C('#7f9c4c', '#8aa656', '#74914a'), olive: C('#8a9a5b', '#7f9152'),
      bark: C('#584536')[0], dry: C('#a9a08c', '#9d947f', '#b3aa95'), shrub: C('#4a6430', '#55703a', '#3f5729'),
    };
    this.corpo(this.m, 6, 5, this.y0, this.yc, this.top, true);
    this.corpo(this.w, 4, 3.5, this.yw0, this.ywc, this.ywc + 4.2, false);
    this.cappella();
    this.terrazze();
    this.alberi();
  },

  /** Un corpo del rudere: quattro muri coi buchi veri (Meninni._wall) e la cima crollata a gradini di conci. */
  corpo(c, hl, hw, y0, yc, top, alto) {
    const tb = Tiles.builderAt(...c, 'dettagli'), col = this.col, th = 0.8, { u, f, at } = this;
    const stone = (h) => col.stone[Math.floor(h * col.stone.length) % col.stone.length];
    const cut = alto ? 1.8 : 0.7;                                              // la fascia in alto che è crollata a tratti
    const faces = [
      { z: hw, n: f, L: 2 * hl, front: true }, { z: -hw, n: [-f[0], -f[1]], L: 2 * hl },
      { x: hl, n: u, L: 2 * hw }, { x: -hl, n: [-u[0], -u[1]], L: 2 * hw, hidden: alto },
    ];
    faces.forEach((F, fi) => {
      const M = at(c, F.x ?? 0, F.z ?? 0), fr = wallFrame(tb, M, F.n), L = F.L, holes = [];
      if (alto) {
        if (F.front) {
          holes.push([-1.0, 1.0, yc - 0.1, yc + 3.1]);                          // portale
          for (const x of [-3.9, 3.9]) holes.push([x - 0.45, x + 0.45, yc + 6.0, yc + 6.9]);
          holes.push([-0.55, 0.55, yc + 5.6, yc + 7.1]);                       // la porta-finestra sopra il portale
        } else if (!F.hidden) {
          const k = F.x !== undefined ? [-2.4, 2.4] : [-3.6, 0, 3.6];
          for (const x of k) holes.push([x - 0.42, x + 0.42, yc + 6.1, yc + 6.9]);
          if (F.x !== undefined) holes.push([-0.6, 0.6, yc + 1.1, yc + 2.5]);
          else holes.push([1.6, 2.7, yc - 0.1, yc + 2.3]);
        } else holes.push([-0.4, 0.4, yc + 6.1, yc + 6.9]);
      } else if (F.front) holes.push([-0.75, 0.75, yc - 0.1, yc + 2.3]);
      else if (F.x !== undefined) holes.push([-0.45, 0.45, yc + 1.2, yc + 2.0]);
      Meninni._wall.call(this, fr, L, y0, top - cut, th, holes, stone, 41 * fi + (alto ? 0 : 400));
      // la cima crollata: conci a gradini di 0,45 m, con qualche vuoto
      const k = Math.round(L / 1.1);
      for (let i = 0; i < k; i++) {
        const xa = -L / 2 + (i * L) / k, xb = xa + L / k, v = valueNoise(i * 0.22 + fi * 3.7, alto ? 1.3 : 7.1) * 0.5 + 0.5;
        const h = Math.max(1, Math.round(clamp(v * 1.6 - 0.2, 0, 1) * (cut / 0.45))) * 0.45;   // a gradini di un concio, quasi senza vuoti
        if (hash2(i * 3 + fi, 77) < 0.06) continue;
        fr.box(xb - xa + 0.01, h, th, stone(hash2(i, fi + 9)), (xa + xb) / 2, top - cut, -th / 2);
        this.count.conci++;
      }
      if (!alto || F.hidden) return;
      fr.box(L + 0.1, 0.22, 0.16, col.trim, 0, yc + 4.9, 0.08);                 // marcapiano
      fr.box(L + 0.1, 0.5, 0.12, col.stain, 0, y0, 0.06);                       // zoccolo più scuro, umido
      if (!F.front) return;
      // portale ad arco con la cornice e la mensola sopra (foto)
      for (const s of [-1, 1]) fr.box(0.38, 3.15, 0.22, col.trim, s * 1.19, yc - 0.1, 0.11);
      fr.add(new THREE.TorusGeometry(1.19, 0.2, 4, 10, Math.PI), col.trim, 0, yc + 3.05, 0.12);
      fr.box(3.1, 0.24, 0.3, col.trim, 0, yc + 4.45, 0.15);
      fr.box(1.7, 0.18, 0.75, col.trim, 0, yc + 5.45, 0.37);                    // mensola del balconcino
      for (const s of [-1, 1]) fr.box(0.2, 1.6, 0.16, col.trim, s * 0.67, yc + 5.55, 0.08);
      fr.box(1.5, 0.2, 0.2, col.trim, 0, yc + 7.15, 0.1);
      // finestre del piano terra murate (conci più scuri dentro la cornice) e cornici delle finestrelle
      for (const x of [-3.9, 3.9]) {
        fr.box(1.3, 1.9, 0.06, col.infill[0], x, yc + 1.0, 0.03);
        for (let r = 1; r < 4; r++) fr.box(1.3, 0.04, 0.08, col.infill[1], x, yc + 1.0 + r * 0.48, 0.04);
        fr.box(1.7, 0.16, 0.24, col.trim, x, yc + 0.85, 0.12);
        fr.box(1.7, 0.24, 0.2, col.trim, x, yc + 2.9, 0.1);
        for (const s of [-1, 1]) fr.box(0.2, 2.1, 0.16, col.trim, x + s * 0.75, yc + 0.85, 0.08);
        fr.box(1.2, 0.14, 0.2, col.trim, x, yc + 5.88, 0.1);
      }
    });
    if (!alto) return;
    // dentro: terra, erba, calcinacci e un muro di spina mozzato
    const rnd = rng(7741);
    for (let k = 0; k < 16; k++) {
      const x = (rnd() - 0.5) * 2 * (hl - 1.4), z = (rnd() - 0.5) * 2 * (hw - 1.4), [e, n] = at(c, x, z), s = 0.4 + rnd() * 0.8;
      tb.box(e, n, Relief.at(e, n) - 0.2, s * 1.4, s * 0.6, s, [Math.cos(k), Math.sin(k)], col.rubble[k % 3]);
    }
    const spina = wallFrame(tb, at(c, 0.5, 0), u);
    Meninni._wall.call(this, spina, 2 * hw - 1.6, y0, yc + 5.2, 0.6, [[-0.6, 0.6, yc, yc + 2.3]], (h) => col.stone[Math.floor(h * 5) % 5], 977);
  },

  /** La cappella con la vela: capanna intonacata, tetto in coppi, porta, finestrella, edera su un fianco (foto). */
  cappella() {
    const K = this.cap;
    if (!K) return;
    const tb = Tiles.builderAt(...K.c, 'edifici'), col = this.col, { c, f, d, w } = K, p = [-f[1], f[0]];
    const P = (x, z) => [c[0] + p[0] * x + f[0] * z, c[1] + p[1] * x + f[1] * z];
    const gs = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => Relief.at(...P(sx * w / 2, sz * d / 2))));
    const g = Math.max(...gs), y0 = Math.min(...gs) - 0.5, yE = g + 3.7, yR = yE + w * 0.32;
    tb.box(...c, y0, d, yE - y0, w, f, col.plaster[0]);
    const V = (x, z, y) => { const [e, n] = P(x, z); return [e, y, -n]; };
    for (const s of [-1, 1]) {                                                  // falde
      const o = [p[0] * s, 1.2, -p[1] * s];
      tb.quad(V(s * (w / 2 + 0.3), d / 2 + 0.25, yE - 0.12), V(s * (w / 2 + 0.3), -d / 2 - 0.25, yE - 0.12), V(0, -d / 2 - 0.25, yR), V(0, d / 2 + 0.25, yR), col.roof, null, o);
    }
    for (const s of [-1, 1]) tb.tri(V(-w / 2, s * d / 2, yE), V(w / 2, s * d / 2, yE), V(0, s * d / 2, yR), col.plaster[1], null, [f[0] * s, 0, -f[1] * s]);   // timpani
    const fr = wallFrame(tb, P(0, d / 2), f);
    fr.box(w + 0.2, 0.18, 0.2, col.plaster[1], 0, yE - 0.1, 0.1);              // cornice
    for (const s of [-1, 1]) fr.box(w / 2 + 0.6, 0.16, 0.2, col.plaster[1], s * (w / 4), yE + (w * 0.32) / 2 - 0.1, 0.12, s * -Math.atan(0.64));
    // la vela sul vertice: due pilastrini, l'arco e il cappello
    for (const s of [-1, 1]) fr.box(0.32, 1.25, 0.4, col.plaster[0], s * 0.55, yR - 0.15, -0.2);
    fr.add(new THREE.TorusGeometry(0.42, 0.12, 3, 6, Math.PI), col.plaster[0], 0, yR + 1.05, -0.2);
    fr.box(1.5, 0.22, 0.5, col.plaster[1], 0, yR + 1.45, -0.2);
    fr.box(0.6, 0.35, 0.4, col.plaster[0], 0, yR + 1.67, -0.2);
    fr.box(1.0, 2.1, 0.06, col.hole, 0, g, 0.03);                              // porta
    fr.box(1.3, 0.22, 0.2, col.plaster[1], 0, g + 2.1, 0.1);
    fr.box(0.5, 0.5, 0.05, col.hole, 0, g + 2.75, 0.03);                       // finestrella
    // l'edera su un fianco e sull'angolo della facciata
    const rnd = rng(9183), side = wallFrame(tb, P(w / 2, 0), p);
    for (let k = 0; k < 9; k++) {
      const s = 0.7 + rnd() * 0.9;
      side.box(s, s * (0.8 + rnd() * 0.6), 0.25, col.ivy[k % 3], (rnd() - 0.5) * (d - 0.6), g - 0.2 + rnd() * 3.2, 0.12);
      if (k < 4) fr.box(s * 0.7, s, 0.22, col.ivy[(k + 1) % 3], w / 2 - 0.3 - rnd() * 0.6, g + rnd() * 3.4, 0.11);
    }
  },

  /** I terrazzamenti: muretti a secco a pezzi di 2,4 m che seguono il terreno (indicativi, dal satellite). */
  terrazze() {
    const col = this.col, rnd = rng(3317);
    for (const line of this.TERRAZZE) for (let k = 0; k + 1 < line.length; k++) {
      const [A, B] = [line[k], line[k + 1]], L = Math.hypot(B[0] - A[0], B[1] - A[1]), d = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], m = Math.round(L / 2.4);
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m, e = A[0] + d[0] * L * t, n = A[1] + d[1] * L * t;
        if (!Capotenda._off(e, n, 1) || Buildings.occupied(e, n)) continue;
        Tiles.builderAt(e, n, 'dettagli').box(e, n, Relief.at(e, n) - 0.4, L / m + 0.04, 1.05 + rnd() * 0.3, 0.55, d, col.dry[i % 3]);
        this.count.terrazze++;
      }
    }
  },

  /** Mandorli e ulivi sui terrazzi e attorno alla cappella, la macchia nel fossato; da lontano metà, senza tronco. */
  alberi() {
    const S = Tiles.treeShapes(), col = this.col, rnd = rng(5527), pts = [];
    for (const line of this.TERRAZZE) for (let k = 0; k + 1 < line.length; k++) {
      const [A, B] = [line[k], line[k + 1]], L = Math.hypot(B[0] - A[0], B[1] - A[1]), d = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let s = 3; s < L; s += 6 + rnd() * 2) pts.push([A[0] + d[0] * s - d[1] * 3, A[1] + d[1] * s + d[0] * 3, rnd() < 0.6 ? 'mandorlo' : 'ulivo']);
    }
    if (this.cap) for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + rnd() * 0.5, r = 7 + rnd() * 4;
      pts.push([this.cap.c[0] + Math.cos(a) * r, this.cap.c[1] + Math.sin(a) * r, 'mandorlo']);
    }
    for (let k = 0; k < 70; k++) {
      const [a, b, c, d] = Plane.bbox(this.MACCHIA), e = lerp(a, b, rnd()), n = lerp(c, d, rnd());
      if (Plane.contains(this.MACCHIA, e, n)) pts.push([e, n, 'macchia']);
    }
    pts.forEach(([e, n, kind], k) => {
      if (Terrain.conformer.clearance(e, n) < 3 || Buildings.occupied(e, n) || Math.hypot(e - this.m[0], n - this.m[1]) < 9) return;
      const g = Terrain.heightAt(e, n), s = 0.65 + rnd() * 0.4, rot = rnd() * TAU, near = Tiles.builderAt(e, n, 'alberi');
      const far = k % 2 ? Tiles.builderAt(e, n, 'alberiLontani') : null;
      const crown = (c, y, sx, sy) => { Tiles.put(near, S.round, c, e, y, n, sx, sy, sx, rot); if (far) Tiles.put(far, S.round, c, e, y, n, sx, sy, sx, rot); };
      if (kind === 'macchia') crown(col.shrub[k % 3], g + 0.9 * s, 2.2 * s, 1.5 * s);
      else if (kind === 'ulivo') { Tiles.put(near, S.trunk, col.bark, e, g - 0.2, n, 1.4, 1.4, 1.4, rot); crown(col.olive[k % 2], g + 2 * s, 1.9 * s, 1.2 * s); }
      else { Tiles.put(near, S.trunk, col.bark, e, g - 0.2, n, 1.1, 1.9 * s, 1.1, rot); crown(col.almond[k % 3], g + 2.6 * s, 2.3 * s, 1.3 * s); }
      this.count.alberi++;
    });
  },
};

export { Scacchi };
