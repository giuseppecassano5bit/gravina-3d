// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { Plane, lerp } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiParchi = {

  /**
   * BLOCCO M2 · PINETA E PARCO ROBINSON (OSM w473031981, «parco con giochi, panchine, pini»): i pini
   * li mette l'uso del suolo; qui la cancellata sui lati verso le vie con i cancelli dove entrano i
   * vialetti reali, l'area giochi sul punto OSM (altalene, scivolo, giostra girevole, dondoli a molla e
   * altalena a bilico, col fondo antitrauma e lo steccato), il busto al centro dei vialetti, panchine
   * e lampioni lungo i vialetti, la fontanella, i tavoli del pic-nic, il riparo e i parapetti ai belvederi.
   */
  robinson() {
    const M2 = GEO.m2;
    if (!M2?.robinson?.length) return;
    const C = (h) => new THREE.Color(h), ring = DATA.pairs(M2.robinson);
    const iron = C('#2f3a32'), wall = C('#d6cdb6'), stone = C('#e3dac6'), wood = C('#8a5a36');
    const walks = this.net.edges.filter((e) => e.walk && e.samples.length && (() => { const k = Math.floor(e.count / 2) * 3; return Plane.contains(ring, e.samples[k], -e.samples[k + 2]); })());
    // Cancelli: dove un vialetto attraversa il contorno del parco
    const gates = [];
    const segX = (p, q, a, b) => {
      const d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]);
      if (Math.abs(d) < 1e-9) return null;
      const u = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d, v = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d;
      return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u] : null;
    };
    for (const e of this.net.edges.filter((x) => x.walk)) {
      const S = e.samples;
      for (let i = 0; i + 2 <= e.count; i += 2) {
        const p = [S[i * 3], -S[i * 3 + 2]], q = [S[i * 3 + 6], -S[i * 3 + 8]];
        for (let k = 0; k < ring.length; k++) {
          const x = segX(p, q, ring[k], ring[(k + 1) % ring.length]);
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          if (x && !gates.some((g) => Math.hypot(g[0] - x[0], g[1] - x[1]) < 4)) gates.push([...x, (q[0] - p[0]) / l, (q[1] - p[1]) / l]);
        }
      }
    }
    // Cancellata (muretto e ringhiera) solo sui lati che guardano una via; i cancelli aperti coi pilastri
    for (let k = 0; k < ring.length; k++) {
      const A = ring[k], B = ring[(k + 1) % ring.length], len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], road = this.net.closestSample(...M, (x) => x.walk);
      if (!road || road.d > 16 || len < 2) continue;
      const steps = Math.max(1, Math.round(len / 2.4)), rot = Math.atan2(B[1] - A[1], B[0] - A[0]);
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps, e = lerp(A[0], B[0], (t0 + t1) / 2), n = lerp(A[1], B[1], (t0 + t1) / 2);
        const e0 = lerp(A[0], B[0], t0), n0 = lerp(A[1], B[1], t0), e1 = lerp(A[0], B[0], t1), n1 = lerp(A[1], B[1], t1);
        if (gates.some((g) => Math.hypot(g[0] - e, g[1] - n) < 2.6) || !this.free(e, n, 0.6) || !this.free(e0, n0, 0.6) || !this.free(e1, n1, 0.6)) continue;
        // 14/12/2026: col terreno vero il parco è in pendio: muretto e correnti seguono la pendenza; sulla scarpata della gravina niente cancellata
        const y0 = Terrain.heightAt(e0, n0), y1 = Terrain.heightAt(e1, n1), pend = Math.atan2(y1 - y0, len / steps), y = (y0 + y1) / 2;
        if (Math.abs(Math.tan(pend)) > 0.4) continue;
        const tb = this.near([e, n]), l = (len / steps) / Math.cos(pend) + 0.03;
        tb.addGeometry(new THREE.BoxGeometry(l, 0.7, 0.32).rotateZ(pend).rotateY(rot).translate(e, y + 0.1, -n), wall);
        for (const hy of [0.62, 1.55]) tb.addGeometry(new THREE.BoxGeometry(l, 0.05, 0.05).rotateZ(pend).rotateY(rot).translate(e, y + hy, -n), iron);
        for (let b = 0; b < 4; b++) {
          const tt = (b + 0.5) / 4, be = lerp(e0, e1, tt), bn = lerp(n0, n1, tt);
          tb.addGeometry(new THREE.BoxGeometry(0.035, 1.05, 0.035).translate(be, lerp(y0, y1, tt) + 1.0, -bn), iron);
        }
      }
    }
    for (const [ge, gn, de, dn] of gates) {
      // il sistema locale guarda lungo il vialetto: x attraverso il vialetto (lungo la cancellata)
      const tb = this.near([ge, gn]), f = wallFrame(tb, [ge, gn], [de, dn]), y = Terrain.heightAt(ge, gn), t = [-dn, de];
      for (const s of [-1, 1]) {
        if (!this.free(ge + t[0] * s * 2.1, gn + t[1] * s * 2.1, 0.8) || !this.free(ge + t[0] * s * 1.6 + de * 0.9, gn + t[1] * s * 1.6 + dn * 0.9, 0.8)) continue;
        f.box(0.5, 2.1, 0.5, stone, s * 2.1, y - 0.1, 0);                    // pilastro
        f.box(0.62, 0.18, 0.62, wall, s * 2.1, y + 2.0, 0);
        f.add(new THREE.BoxGeometry(0.05, 1.5, 1.7).rotateY(s * 0.5), iron, s * 1.95, y + 0.85, 0.75);   // anta aperta verso il parco
      }
    }
    // Area giochi sul punto OSM (leisure=playground): fondo antitrauma e steccato basso
    if (M2.giochi && this.free(...M2.giochi, 2)) {
      const [ge, gn] = M2.giochi, tb = this.near(M2.giochi), y0 = Terrain.heightAt(ge, gn);
      const f = wallFrame(tb, [ge, gn], [0, 1]);
      const red = C('#c8463a'), yellow = C('#e3b23c'), blue = C('#3b6ea8'), green = C('#4f8a45'), orange = C('#e07a2e'), rubber = C('#b7714d'), rubber2 = C('#6f9a55');
      const ok = (x, z, r = 1.2) => this.free(ge + x, gn + z, r);
      f.box(14, 0.12, 10, rubber, 0, y0 - 0.06, 0);
      f.box(5, 0.13, 10, rubber2, -4.5, y0 - 0.06, 0);
      // altalena a due posti
      if (ok(-4.5, 2.5)) {
        for (const s of [-1, 1]) for (const d of [-1, 1]) f.add(new THREE.BoxGeometry(0.09, 2.5, 0.09).rotateX(-d * 0.22), red, -4.5 + s * 1.7, y0 + 1.2, 2.5 + d * 0.28);
        f.box(3.6, 0.1, 0.1, yellow, -4.5, y0 + 2.42, 2.5);
        for (const s of [-1, 1]) { f.box(0.03, 1.75, 0.03, C('#55524c'), -4.5 + s * 0.75 - 0.2, y0 + 0.68, 2.5); f.box(0.03, 1.75, 0.03, C('#55524c'), -4.5 + s * 0.75 + 0.2, y0 + 0.68, 2.5); f.box(0.5, 0.05, 0.22, blue, -4.5 + s * 0.75, y0 + 0.62, 2.5); }
      }
      // scivolo con la scaletta, la torretta col tettuccio e lo scivolo
      if (ok(2.5, 2.5)) {
        for (const [x, z] of [[1.9, 1.9], [3.1, 1.9], [1.9, 3.1], [3.1, 3.1]]) f.box(0.1, 2.5, 0.1, blue, x, y0, z);
        f.box(1.4, 0.1, 1.4, yellow, 2.5, y0 + 1.5, 2.5);
        f.add(new THREE.ConeGeometry(1.05, 0.7, 4).rotateY(Math.PI / 4), red, 2.5, y0 + 2.85, 2.5);
        for (let k = 0; k < 5; k++) f.box(0.7, 0.05, 0.12, yellow, 2.5, y0 + 0.3 * k + 0.2, 1.55 - k * 0.12);
        f.add(new THREE.BoxGeometry(0.75, 0.08, 3.2).rotateX(-0.48), orange, 2.5, y0 + 0.8, 4.55);
        for (const s of [-1, 1]) f.add(new THREE.BoxGeometry(0.05, 0.22, 3.2).rotateX(-0.48), orange, 2.5 + s * 0.38, y0 + 0.92, 4.55);
      }
      // giostra girevole con le maniglie
      if (ok(3, -2.5)) {
        f.add(new THREE.CylinderGeometry(1.2, 1.2, 0.14, 12), red, 3, y0 + 0.35, -2.5);
        f.add(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), yellow, 3, y0 + 0.75, -2.5);
        for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; f.box(0.06, 0.6, 0.06, yellow, 3 + Math.cos(a) * 0.9, y0 + 0.42, -2.5 + Math.sin(a) * 0.9); }
      }
      // dondoli a molla (un cavallino e una paperella) e l'altalena a bilico
      [[-1, -1.5, green], [0.4, -3.3, orange]].forEach(([x, z, col]) => {
        if (!ok(x, z, 0.8)) return;
        f.add(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 6), C('#8d8a82'), x, y0 + 0.22, z);
        f.box(0.3, 0.32, 0.75, col, x, y0 + 0.45, z);
        f.box(0.26, 0.3, 0.26, col, x, y0 + 0.74, z + 0.32);
      });
      if (ok(-5, -2.5)) {
        f.box(0.3, 0.45, 0.3, C('#8d8a82'), -5, y0, -2.5);
        f.add(new THREE.BoxGeometry(0.28, 0.08, 3.2).rotateX(0.14), yellow, -5, y0 + 0.5, -2.5);
        for (const s of [-1, 1]) f.box(0.5, 0.06, 0.3, red, -5, y0 + 0.55 - s * 0.2, -2.5 + s * 1.4);
      }
      // steccato basso colorato attorno ai giochi, aperto verso il vialetto
      const corner = (x, z) => [ge + x, gn + z];
      [[corner(-7.2, -5.2), corner(7.2, -5.2)], [corner(-7.2, 5.2), corner(7.2, 5.2)], [corner(-7.2, -5.2), corner(-7.2, 5.2)]]
        .forEach(([A, B]) => this.fence(this.minore(A, tb), A, B, 0.8, green, { step: 1.8, rail: true }));   // fase 4, blocco 2
    }
    // Busto al centro dei vialetti (OSM historic=memorial, bust), sul piedistallo
    if (M2.busto?.length) {
      const [be, bn] = Plane.centroid(DATA.pairs(M2.busto));
      if (this.free(be, bn, 0.4)) {
        const tb = this.near([be, bn]), y = Terrain.heightAt(be, bn), f = wallFrame(tb, [be, bn], [0, 1]), bronze = C('#4b3c2c');
        f.box(2.6, 0.3, 2.6, stone, 0, y - 0.1, 0);
        f.box(0.9, 1.7, 0.9, C('#ece4d2'), 0, y + 0.2, 0);
        f.box(1.1, 0.18, 1.1, stone, 0, y + 1.9, 0);
        f.box(0.72, 0.42, 0.42, bronze, 0, y + 2.08, 0);
        f.box(0.2, 0.15, 0.2, bronze, 0, y + 2.5, 0);
        f.add(new THREE.IcosahedronGeometry(0.22, 0), bronze, 0, y + 2.82, 0.02);
      }
    }
    // Panchine ogni 14 m e lampioni ogni 26 m lungo i vialetti del parco, sul lato libero
    for (const e of walks) {
      const S = e.samples, half = e.width / 2;
      for (let d = 6, k = 0; d < e.length - 4; d += 7, k++) {
        const i = Math.round(d / e.step), i0 = Math.max(0, i - 1) * 3, i1 = Math.min(e.count, i + 1) * 3;
        let te = S[i1] - S[i0], tn = -(S[i1 + 2] - S[i0 + 2]);
        const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
        const side = k % 4 < 2 ? 1 : -1, off = half + 1.1, pe = S[i * 3] - tn * off * side, pn = -S[i * 3 + 2] + te * off * side;
        if (!Plane.contains(ring, pe, pn) || !this.free(pe, pn, 1.2)) continue;
        const tb = this.near([pe, pn]), y = Terrain.heightAt(pe, pn), f = wallFrame(tb, [pe, pn], [tn * side, -te * side]);
        if (k % 2 === 0) {                                                       // panchina rivolta al vialetto
          for (let q = 0; q < 3; q++) f.box(1.7, 0.04, 0.12, wood, 0, y + 0.42, -0.16 + q * 0.15);
          f.box(1.7, 0.28, 0.04, wood, 0, y + 0.55, -0.27);
          for (const s of [-1, 1]) f.box(0.07, 0.42, 0.45, iron, s * 0.75, y, -0.05);
        } else if (k % 4 === 1) {                                                // lampione
          f.add(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 6), iron, 0, y + 1.8, 0);
          f.box(0.34, 0.42, 0.34, C('#f3d58a'), 0, y + 3.6, 0);
          f.add(new THREE.ConeGeometry(0.3, 0.25, 4).rotateY(Math.PI / 4), iron, 0, y + 4.15, 0);
        }
      }
    }
    // Fontanella, tavoli del pic-nic, riparo e parapetti ai belvederi (punti OSM)
    if (M2.fontanella && this.free(...M2.fontanella, 0.4)) {
      const [e, n] = M2.fontanella, tb = this.near(M2.fontanella), y = Terrain.heightAt(e, n);
      tb.addGeometry(new THREE.CylinderGeometry(0.16, 0.2, 1.1, 8).translate(e, y + 0.55, -n), C('#2f4a36'));
      tb.addGeometry(new THREE.SphereGeometry(0.2, 8, 4).translate(e, y + 1.15, -n), C('#2f4a36'));
      tb.addGeometry(new THREE.BoxGeometry(0.5, 0.06, 0.5).translate(e, y + 0.03, -n), stone);
    }
    if (M2.riparo && this.free(...M2.riparo, 1.5)) {
      const [e, n] = M2.riparo, tb = this.near(M2.riparo), y = Terrain.heightAt(e, n), f = wallFrame(tb, [e, n], [1, 0]);
      for (const [x, z] of [[-1.4, -1], [1.4, -1], [-1.4, 1], [1.4, 1]]) f.box(0.14, x < 0 ? 2.6 : 2.1, 0.14, wood, x, y, z);
      f.add(new THREE.BoxGeometry(3.3, 0.1, 2.6).rotateZ(0.16), C('#6e4a30'), 0, y + 2.45, 0);
      f.box(2.4, 0.05, 0.4, wood, 0, y + 0.45, -0.75);
    }
    for (const p of M2.belvederi ?? []) this.railing(...p);
  },

  /**
   * BLOCCO M2 · MONUMENTO ALLA COLA COLA (OSM w411137509, Via Bari): la grande cola cola, il
   * fischietto di terracotta di Gravina, su un basamento di pietra nel suo punto vero. Corpo
   * allungato bianco calce con le strisce rosse, gialle, verdi e blu (fonti nel README), la base a
   * campana, il becco, la cresta e la coda alzata. Si vede anche da lontano.
   */
  colaCola() {
    const M2 = GEO.m2;
    if (!M2?.colacola?.length) return;
    const pts = DATA.pairs(M2.colacola), r = Plane.orientedRect(pts), [ce, cn] = r.c;
    const road = this.net.closestSample(ce, cn, (x) => x.walk);
    const look = road ? [road.edge.samples[road.i * 3] - ce, -road.edge.samples[road.i * 3 + 2] - cn] : [0, 1];
    const l = Math.hypot(...look) || 1, front = [look[0] / l, look[1] / l];
    const tb = Tiles.builderAt(ce, cn, 'edifici'), f = wallFrame(tb, [ce, cn], front);
    const y = Math.min(...pts.map(([e, n]) => Terrain.heightAt(e, n)));
    const C = (h) => new THREE.Color(h);
    const white = C('#f3eee2'), red = C('#c8362f'), yellow = C('#e6b52e'), green = C('#3f8a4a'), blue = C('#2f5fa8'), stone = C('#d8cdb3'), dark = C('#2a2522');
    const yTop = Math.max(...pts.map(([e, n]) => Terrain.heightAt(e, n)));
    f.box(r.hl * 2, yTop - y + 0.3, r.hw * 2, C('#cfc4aa'), 0, y - 0.2, 0);    // piazzola di ghiaia, in piano
    f.box(3.6, 1.3, 3.6, stone, 0, yTop, 0);                                    // basamento
    f.box(3.9, 0.2, 3.9, C('#e6dcc4'), 0, yTop + 1.3, 0);
    const y0 = yTop + 1.5, K = 1.5;                                              // la scultura è gigante: circa 8 m
    const add = (g, col, x, yy, z) => { g.scale(K, K, K); f.add(g, col, x * K, y0 + yy * K, z * K); };
    // base a campana e corpo ovale, leggermente inclinato in avanti
    add(new THREE.CylinderGeometry(0.75, 1.2, 1.6, 12), white, 0, 0.8, 0);
    const body = new THREE.IcosahedronGeometry(1, 1);
    body.scale(1.15, 1.0, 1.85);
    body.rotateX(-0.12);
    add(body, white, 0, 2.35, 0.1);
    // strisce colorate attorno al corpo e alla campana (anelli)
    [[red, 0.35, 1.18], [yellow, 0.75, 1.02], [green, 1.15, 0.88], [blue, 1.5, 0.78]].forEach(([col, yy, rr]) => add(new THREE.TorusGeometry(rr, 0.07, 4, 14).rotateX(Math.PI / 2), col, 0, yy, 0));
    [[red, -0.9], [yellow, -0.35], [green, 0.25], [blue, 0.8]].forEach(([col, z]) => {
      const rr = 1.13 * Math.sqrt(Math.max(0.15, 1 - (z / 1.9) ** 2));
      add(new THREE.TorusGeometry(rr, 0.075, 4, 14), col, 0, 2.35 - z * 0.12, z + 0.1);
    });
    // testa, becco giallo, occhi, cresta rossa e bargigli, coda alzata e ali
    add(new THREE.IcosahedronGeometry(0.62, 1), white, 0, 3.55, 1.45);
    add(new THREE.ConeGeometry(0.2, 0.62, 6).rotateX(Math.PI / 2), yellow, 0, 3.45, 2.15);
    for (const s of [-1, 1]) add(new THREE.IcosahedronGeometry(0.09, 0), dark, s * 0.36, 3.7, 1.95);
    for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.16, 0.38 - k * 0.06, 0.26), red, 0, 4.25, 1.2 + k * 0.28);
    add(new THREE.BoxGeometry(0.14, 0.3, 0.16), red, 0, 3.12, 1.95);
    const tail = new THREE.ConeGeometry(0.45, 1.5, 8);
    tail.rotateX(-0.75);
    add(tail, white, 0, 3.15, -1.75);
    add(new THREE.TorusGeometry(0.33, 0.06, 4, 10).rotateX(-0.75 + Math.PI / 2), red, 0, 3.0, -1.6);
    for (const s of [-1, 1]) {
      const wing = new THREE.BoxGeometry(0.12, 0.75, 1.3);
      wing.rotateZ(s * 0.25);
      add(wing, s > 0 ? green : blue, s * 1.12, 2.5, -0.1);
    }
    // i due fori del fischietto: dietro sul corpo e vicino alla testa
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 8).rotateX(Math.PI / 2), dark, 0, 2.6, -1.72);
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 8).rotateZ(Math.PI / 2), dark, 0.6, 3.05, 1.0);
  },
};

export { metodiParchi };
