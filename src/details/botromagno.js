// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { Plane, TAU, clamp, hash2, lerp, rng, valueNoise } from '../util.js';
import { COVER } from '../dati.js';
import { Relief, SpondaOvest, Terrain } from '../terreno.js';
import { Botromagno, Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiBotromagno = {

  /**
   * BLOCCO M1, IL VERSANTE DI BOTROMAGNO: le rovine devono sembrare rovine (decisione del
   * committente). Sul contorno reale di ogni sagoma OSM building=ruins un muro a secco di blocchi
   * irregolari di calcare e tufo, alto 0,3–1,2 m con brecce e tratti crollati; dentro il fondo di
   * terra, attorno i conci caduti, l'erba secca e qualche cespuglio. Nell'area degli scavi
   * (w484764621, lontano dalle vie) le tombe scavate nella roccia: a fossa (qualcuna con la lastra
   * spostata), a semicamera, a camera con il dromos, e il recinto funerario con sei tombe in serie
   * (Stanze Orsini); le buche per i pali delle capanne del IX–VIII secolo a.C.; sulla roccia crepe,
   * massi ed erba secca. Forme stilizzate; tutto nello strato dei dettagli: si vede solo da vicino.
   */
  botromagno() {
    const { ruins, scavi, scaviBB } = Botromagno.data;
    if (!ruins.length && !scavi) return;
    const C = (h) => new THREE.Color(h), c = new THREE.Color();
    const col = {
      stone: ['#cfc6b0', '#c2b89f', '#b3a98f', '#d8c9a2', '#a99d84', '#c9b48a'].map(C), rock: C('#d3cbb7'), rockDark: C('#b1a88f'),
      hole: C('#2f2720'), shade: C('#4a3f33'), earth: C('#977f60'), crack: C('#7d7462'),
      grass: [C('#b9a35f'), C('#a8995a'), C('#c2ad6a')], bush: [C('#6f7a44'), C('#7d8549'), C('#5f6b3c')],
    };
    const tuft = new THREE.ConeGeometry(0.22, 0.45, 4, 1, true).toNonIndexed(), bushG = new THREE.OctahedronGeometry(0.5, 0), boulder = new THREE.IcosahedronGeometry(0.5, 0);
    const put = (geo, color, e, y, n, sx, sy, sz, rot) => Tiles.put(this.near([e, n]), geo, color, e, y, n, sx, sy, sz, rot);
    const dir = (a) => [Math.cos(a), Math.sin(a)];
    const at = (p, a, x, y) => { const u = dir(a); return [p[0] + u[0] * x - u[1] * y, p[1] + u[1] * x + u[0] * y]; };
    /** Lastra orientata appoggiata al terreno (la parte sotto entra nel terreno): restituisce la quota del piano. */
    const slab = (p, a, L, W, color, top = 0.04) => {
      const hs = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, y]) => Terrain.heightAt(...at(p, a, (x * L) / 2, (y * W) / 2)));
      const y1 = Math.max(...hs) + top, y0 = Math.min(...hs) - 0.3;
      this.near(p).addGeometry(new THREE.BoxGeometry(L, y1 - y0, W).rotateY(a).translate(p[0], (y0 + y1) / 2, -p[1]), color);
      return y1;
    };
    /** Quadrilatero piatto orientato alla quota y (buchi, aperture viste dall'alto). */
    const flat = (p, a, L, W, y, color) => {
      const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => { const q = at(p, a, (x * L) / 2, (z * W) / 2); return [q[0], y, -q[1]]; });
      this.near(p).quad(k[0], k[1], k[2], k[3], color, null, [0, 1, 0]);
    };
    const free = (e, n, gap) => this.free(e, n, gap) && !Botromagno.nearRuin(e, n, 0.6);

    // ── Rovine: muri a secco sul contorno reale ──
    ruins.forEach((ruin, ri) => {
      if (Plane.contains(ruin.pts, ...SpondaOvest.TORRE)) return;      // 15/12/2026: lì c'è la torre (SpondaOvest.build)
      const pts = ruin.pts, rnd = rng(9001 + ri), ccw = Plane.signedArea(pts) > 0;
      const th = clamp(Math.sqrt(ruin.area) * 0.12 + 0.25, 0.3, 0.6);
      let along = 0;
      for (let i = 0; i < pts.length; i++) {
        const P = pts[i], Q = pts[(i + 1) % pts.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 0.25) continue;
        const u = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len], inward = ccw ? [-u[1], u[0]] : [u[1], -u[0]];
        const k = Math.max(1, Math.round(len / 1.05));
        for (let q = 0; q < k; q++) {
          const t = (q + 0.5) / k, v = valueNoise((along + t * len) * 0.32 + ri * 7.1, ri * 3.3) * 0.5 + 0.5;
          if (v < 0.17) continue;                                                   // breccia
          const h = v < 0.32 ? 0.12 + rnd() * 0.14 : 0.3 + ((v - 0.32) / 0.68) * 0.9;   // tratto crollato, oppure 0,3–1,2 m
          const e = lerp(P[0], Q[0], t) + inward[0] * th * 0.45, n = lerp(P[1], Q[1], t) + inward[1] * th * 0.45;
          // blocco 6: lontano dal bordo della via (0,9 m; prima 0,6 e 0,3): un concio ai margini sporgeva sul Sentiero degli scavi
          if (!this.free(e, n, 0.9)) continue;
          const y = Terrain.heightAt(e, n) - 0.2, a = (rnd() - 0.5) * 0.14, uu = [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[1] * Math.cos(a) + u[0] * Math.sin(a)];
          const tb = this.near([e, n]);
          tb.box(e, n, y, len / k + 0.08 + (rnd() - 0.4) * 0.16, h + 0.2, th * (0.85 + rnd() * 0.3), uu, col.stone[Math.floor(rnd() * 6)]);
          if (h > 0.65 && rnd() < 0.55) {                                            // un concio più piccolo sopra: il filare irregolare
            const o = (rnd() - 0.5) * 0.3;
            tb.box(e + u[0] * o, n + u[1] * o, y + h + 0.18, 0.35 + rnd() * 0.3, 0.18 + rnd() * 0.14, th * 0.8, uu, col.stone[Math.floor(rnd() * 6)]);
          }
        }
        along += len;
      }
      // fondo dell'ambiente scoperchiato: terra battuta e roccia
      if (ruin.area > 5) {
        const tb = this.near(ruin.c), hy = pts.map(([e, n]) => Terrain.heightAt(e, n) + 0.05);
        for (const [x, y, z] of THREE.ShapeUtils.triangulateShape(pts.map(([e, n]) => new THREE.Vector2(e, n)), [])) {
          if ([x, y, z].some((k) => !this.free(pts[k][0], pts[k][1], 0))) continue;      // il sentiero passa su un angolo della rovina
          const A = [pts[x][0], hy[x], -pts[x][1]], B = [pts[y][0], hy[y], -pts[y][1]], D = [pts[z][0], hy[z], -pts[z][1]];
          tb.tri(A, B, D, c.copy(col.earth).lerp(col.rockDark, hash2(ri, x) * 0.5), null, [0, 1, 0]);
        }
      }
      // conci caduti attorno, erba secca e cespugli tra le pietre
      for (let q = 0; q < 3 + Math.min(4, ruin.area / 15); q++) {
        const a = rnd() * TAU, d = Math.sqrt(ruin.area) * 0.5 + 0.6 + rnd() * 1.8, e = ruin.c[0] + Math.cos(a) * d, n = ruin.c[1] + Math.sin(a) * d;
        if (!this.free(e, n, 0.6) || Botromagno.nearRuin(e, n, 0.15)) continue;
        const s = 0.3 + rnd() * 0.3, y = Terrain.heightAt(e, n);
        this.near([e, n]).addGeometry(new THREE.BoxGeometry(s * 1.5, s, s).rotateZ((rnd() - 0.5) * 0.5).rotateY(rnd() * TAU).translate(e, y + s * 0.3, -n), col.stone[Math.floor(rnd() * 6)]);
      }
      for (let q = 0; q < 2 + Math.min(3, ruin.area / 20); q++) {
        const a = rnd() * TAU, d = rnd() * Math.sqrt(ruin.area) * 0.6, e = ruin.c[0] + Math.cos(a) * d, n = ruin.c[1] + Math.sin(a) * d;
        if (!this.free(e, n, 0.6)) continue;
        const y = Terrain.heightAt(e, n);
        if (q === 0 && ruin.area > 20) put(bushG, col.bush[q % 3], e, y + 0.3, n, 1.1, 0.8, 1.1, rnd() * TAU);
        else put(tuft, col.grass[q % 3], e, y + 0.2, n, 1, 1, 1, rnd() * TAU);
      }
    });
    if (!scavi) return;

    // ── Area degli scavi: punti liberi, lontani dalle vie e dalle rovine ──
    const taken = [];
    const spot = (rnd, r, gap, near = 30) => {
      for (let k = 0; k < 400; k++) {
        const e = lerp(scaviBB[0], scaviBB[1], rnd()), n = lerp(scaviBB[2], scaviBB[3], rnd());
        if (!Botromagno.inScavi(e, n) || !free(e, n, gap)) continue;
        if (taken.some(([x, y, rr]) => Math.hypot(x - e, y - n) < r + rr)) continue;
        if (near && !ruins.some((q) => Math.hypot(q.c[0] - e, q.c[1] - n) < near)) continue;
        if (Botromagno.edgeDist(scavi, e, n) < r) continue;
        taken.push([e, n, r]);
        return [e, n];
      }
      return null;
    };
    const rnd = rng(1988);
    const fossa = (p, a, cover) => {
      const y = slab(p, a, 2.9, 1.4, c.copy(col.rock).multiplyScalar(0.96 + rnd() * 0.06));
      flat(p, a, 2.1, 0.72, y + 0.012, col.hole);
      flat(at(p, a, 0, 0.3), a, 2.1, 0.12, y + 0.016, col.shade);                         // il bordo in ombra: sembra incassata
      if (cover) {                                                                         // lastra di copertura spostata
        const q = at(p, a, 0.55 + rnd() * 0.3, 0.45 + rnd() * 0.25), b = a + 0.25 + rnd() * 0.3;
        this.near(q).addGeometry(new THREE.BoxGeometry(2.2, 0.16, 0.86).rotateZ(-0.06).rotateY(b).translate(q[0], y + 0.07, -q[1]), col.stone[0]);
      }
    };
    // Recinto funerario con sei tombe in serie (Stanze Orsini)
    const rec = spot(rnd, 7, 4, 40);
    this.recinto = rec;                                                                      // per le prove e gli screenshot
    if (rec) {
      const a = Math.atan2(rec[1] - (scaviBB[2] + scaviBB[3]) / 2, rec[0] - (scaviBB[0] + scaviBB[1]) / 2) + Math.PI / 2;
      const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => at(rec, a, x * 6.2, y * 3));
      k.forEach((A, i) => {
        const B = k[(i + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], m = Math.round(L / 1.1);
        for (let q = 0; q < m; q++) {
          if (i === 0 && q === Math.floor(m / 2)) continue;                                  // l'ingresso
          const e = A[0] + u[0] * L * (q + 0.5) / m, n = A[1] + u[1] * L * (q + 0.5) / m, h = 0.25 + rnd() * 0.35;
          this.near([e, n]).box(e, n, Terrain.heightAt(e, n) - 0.2, L / m + 0.05, h + 0.2, 0.45, u, col.stone[Math.floor(rnd() * 6)]);
        }
      });
      for (let q = 0; q < 6; q++) fossa(at(rec, a, (q - 2.5) * 1.95, 0), a + Math.PI / 2, q === 2 || q === 5);
    }
    // Tombe a fossa sparse, a semicamera e a camera col dromos
    for (let q = 0; q < 14; q++) { const p = spot(rnd, 1.8, 3); if (p) fossa(p, rnd() * TAU, rnd() < 0.3); }
    for (let q = 0; q < 4; q++) {
      const p = spot(rnd, 2.4, 3.5);
      if (!p) continue;
      const a = rnd() * TAU, y = slab(p, a, 3.6, 2.6, col.rock);
      flat(p, a, 2.6, 1.6, y + 0.012, col.hole);
      for (let s = 0; s < 2; s++) {                                                         // due gradini scavati a un capo
        const g = at(p, a, -1.05 + s * 0.45, 0);
        this.near(g).addGeometry(new THREE.BoxGeometry(0.4, 0.04, 1.5).rotateY(a).translate(g[0], y + 0.02 - s * 0.01, -g[1]), s ? col.shade : col.rockDark);
      }
    }
    for (let q = 0; q < 3; q++) {
      const p = spot(rnd, 3.6, 4.5);
      if (!p) continue;
      const a = rnd() * TAU, y = Terrain.heightAt(...p) - 0.3;
      const box = (x, z, L, W, h, color) => { const g = at(p, a, x, z); this.near(g).addGeometry(new THREE.BoxGeometry(L, h, W).rotateY(a).translate(g[0], y + h / 2, -g[1]), color); };
      box(-1.6, 0, 1.8, 3.8, 1.7, col.rock);                                                // il banco di roccia con la cella
      box(-1.9, 0.6, 1.2, 2.0, 2.0, col.rockDark);
      for (const sgn of [-1, 1]) box(0.9, sgn * 1.05, 3.4, 0.9, 1.15, c.copy(col.rock).multiplyScalar(0.95));   // le pareti del dromos
      const door = at(p, a, -0.68, 0);                                                      // l'apertura nel banco, in fondo ai gradini
      this.near(door).addGeometry(new THREE.BoxGeometry(0.06, 1.0, 0.8).rotateY(a).translate(door[0], y + 0.85, -door[1]), col.hole);
      for (let s = 0; s < 4; s++) box(-0.2 + s * 0.75, 0, 0.75, 1.2, 0.5 + s * 0.22, s % 2 ? col.rockDark : col.rock);   // gradini che scendono verso l'apertura
    }
    // Buche per i pali delle capanne (IX–VIII secolo a.C.): anelli di fori nella roccia
    const disc = new THREE.CircleGeometry(0.2, 6).rotateX(-Math.PI / 2).toNonIndexed();
    for (let q = 0; q < 3; q++) {
      const p = spot(rnd, 4.5, 3, 0);
      if (!p) continue;
      const R = 2.6 + rnd() * 1.2, m = 11 + Math.floor(rnd() * 4);
      for (let h = 0; h < m; h++) {
        const a = (h / m) * TAU + (rnd() - 0.5) * 0.15, e = p[0] + Math.cos(a) * R * (1 + (rnd() - 0.5) * 0.12), n = p[1] + Math.sin(a) * R * 0.8;
        put(disc, col.hole, e, Terrain.heightAt(e, n) + 0.04, n, 1, 1, 1, 0);
      }
    }
    // Sulla roccia (lungo il ciglio ovest e negli scavi): crepe, massi ed erba secca
    const bb = scaviBB, rockAt = (e, n) => Relief.coverAt(e, n) === COVER.ROCCIA;
    for (let q = 0, done = 0; q < 900 && done < 110; q++) {
      const e = lerp(bb[0] - 140, bb[1] + 40, rnd()), n = lerp(160, bb[3] + 20, rnd());
      if (!rockAt(e, n) || !free(e, n, 1.5)) continue;
      done++;
      const y = Terrain.heightAt(e, n), kind = done % 3;
      if (kind === 0) {                                                                     // crepa: tre tratti spezzati
        let a = rnd() * TAU, P = [e, n];
        for (let s = 0; s < 3; s++) {
          a += (rnd() - 0.5) * 1.2;
          const L = 0.9 + rnd() * 1.2, Q = [P[0] + Math.cos(a) * L, P[1] + Math.sin(a) * L];
          if (!this.free(Q[0], Q[1], 1)) break;
          flat([(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], a, L + 0.05, 0.07 + rnd() * 0.05, Terrain.heightAt((P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2) + 0.05, col.crack);
          P = Q;
        }
      } else if (kind === 1) put(boulder, c.copy(col.rock).lerp(col.rockDark, rnd()), e, y + 0.1, n, 0.5 + rnd() * 0.8, 0.35 + rnd() * 0.3, 0.5 + rnd() * 0.7, rnd() * TAU);
      else put(tuft, col.grass[Math.floor(rnd() * 3)], e, y + 0.2, n, 1, 0.8 + rnd() * 0.5, 1, rnd() * TAU);
    }
  },
};

export { metodiBotromagno };
