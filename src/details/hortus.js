// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { hash2, lerp } from '../util.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';

/**
 * HORTUS (blocco N2): gli ingressi e il giardino. Il vicolo è Via Giacomo Leopardi (OSM w1384781495, decorativa da
 * questo blocco); l'arco e il cancello col cartello sono dove la via gira verso ovest (Street View, ottobre 2025), il
 * giardino a terrazze è il recinto verde a nord della via (satellite). Posizioni scelte tra gli elementi reali.
 */
const HORTUS = {
  arch: [-21.6, -247.6], archFacing: [0.4, -0.92],
  gate: [-24.8, -248.2], gateFacing: [-0.42, -0.91],
  walls: [[[-17.6, -252.6], [-19.6, -248.3]], [[-23.4, -246.8], [-25.3, -247.7]], [[-27.6, -247.0], [-44.5, -239.6]]],
  garden: [-45, -27, -244, -224],
  trees: [[-41, -231], [-35, -228], [-30, -235], [-38, -240], [-33, -242.5]],
  bench: [-38.5, -234.5], benchFacing: [0.707, 0.707],
};

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiHortus = {

  /**
   * HORTUS (blocco N2; Google la segna come parco in Via Giacomo Leopardi 5, senza notizie verificate: solo l'etichetta).
   * Su Street View (ottobre 2025) Via Leopardi diventa un vicolo di terra tra vecchi muri di conci di tufo; dove gira
   * verso ovest c'è un grande arco col cancello di ferro decorato e, accanto, un pilastro di pietra col cartello
   * «hortus» e un cancello più piccolo. Dietro, sul satellite, il giardino a terrazze coi muri e gli alberi.
   */
  hortus() {
    const H = HORTUS, C = (h) => new THREE.Color(h), tufa = C('#d6c7a2'), iron = C('#2b2723'), green = [C('#5e7a3a'), C('#6f8a44')];
    const offRoad = (e, n, margin = 0.35) => {
      const c = this.net.closestSample(e, n);
      return !c || c.d > c.edge.width / 2 - 0.2 + margin;
    };
    // l'arco col cancello decorato, a filo del muro
    {
      const f = wallFrame(this.near(H.arch), H.arch, H.archFacing), y = Terrain.heightAt(...H.arch);
      f.box(1.1, 4.6, 0.9, tufa, -2.15, y - 0.3, 0); f.box(1.1, 4.6, 0.9, tufa, 2.15, y - 0.3, 0);
      const sh = new THREE.Shape();                                         // la volta: rinfianchi con l'intradosso ad arco
      sh.moveTo(-2.7, 0); sh.lineTo(-1.6, 0); sh.absarc(0, 0, 1.6, Math.PI, 0, true); sh.lineTo(2.7, 0); sh.lineTo(2.7, 1.9); sh.lineTo(-2.7, 1.9); sh.closePath();
      f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: false, curveSegments: 6 }), tufa, 0, y + 2.6, -0.45);
      for (let x = -1.5; x <= 1.51; x += 0.2) f.box(0.04, 2.55 + Math.sqrt(Math.max(0, 1.6 * 1.6 - x * x)) * 0.9, 0.04, iron, x, y, -0.1);
      for (const hy of [0.15, 1.2, 2.3]) f.box(3.1, 0.05, 0.05, iron, 0, y + hy, -0.1);
    }
    // il pilastro col cartello e il cancello piccolo (aperto verso l'interno per il percorso pedonale, blocco N5c)
    {
      const f = wallFrame(this.near(H.gate), H.gate, H.gateFacing), y = Terrain.heightAt(...H.gate);
      f.box(0.75, 2.6, 0.75, tufa, 0, y - 0.2, 0);
      f.box(0.5, 0.6, 0.03, C('#f1ede4'), 0, y + 1.4, 0.39);
      f.add(new THREE.CircleGeometry(0.12, 6), C('#c0392b'), 0, y + 1.82, 0.41);
      // anta del cancello aperta a 90° verso l'interno, lungo il pilastro: varco di passaggio sgombro
      for (let z = 0.15; z <= 1.25; z += 0.14) f.box(0.03, 1.9, 0.03, C('#8a8f8c'), 0.4, y, z);
      f.box(0.05, 0.05, 1.2, C('#8a8f8c'), 0.4, y + 1.9, 0.7);
    }
    // i muri vecchi lungo il vicolo, a conci, fino ai due ingressi (varco libero dove inizia il sentiero)
    for (const [A, B] of H.walls) {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / 2.5)), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let j = 0; j < k; j++) {
        const t0 = j / k, t1 = (j + 1) / k, tm = (t0 + t1) / 2;
        const e = lerp(A[0], B[0], tm), n = lerp(A[1], B[1], tm);
        const e0 = lerp(A[0], B[0], t0), n0 = lerp(A[1], B[1], t0);
        const e1 = lerp(A[0], B[0], t1), n1 = lerp(A[1], B[1], t1);
        if (!this.free(e, n, 0.4) || !offRoad(e, n, 0.35) || !offRoad(e0, n0, 0.35) || !offRoad(e1, n1, 0.35)) continue;
        const g = Terrain.heightAt(e, n);
        this.near([e, n]).box(e, n, g - 0.4, L / k + 0.05, 3.2 + (hash2(j, k) - 0.5) * 0.8, 0.6, u, j % 2 ? tufa : C('#cbbb94'));
      }
    }
    // il giardino a terrazze: muretti di contenimento, aiuole a filari e alberi da frutto (il sentiero attraversa i terrazzamenti)
    const [e0, e1, n0, n1] = H.garden;
    for (let n = n0 + 6; n < n1 - 2; n += 7) {
      const A = [e0 + 1, n], B = [e1 - 1, n + 1.5];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.round(L / 3), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let j = 0; j < k; j++) {
        const t0 = j / k, t1 = (j + 1) / k, tm = (t0 + t1) / 2;
        const e = lerp(A[0], B[0], tm), m = lerp(A[1], B[1], tm);
        const e0 = lerp(A[0], B[0], t0), m0 = lerp(A[1], B[1], t0);
        const e1 = lerp(A[0], B[0], t1), m1 = lerp(A[1], B[1], t1);
        if (this.free(e, m, 0.6) && offRoad(e, m, 0.35) && offRoad(e0, m0, 0.35) && offRoad(e1, m1, 0.35)) {
          this.near([e, m]).box(e, m, Terrain.heightAt(e, m) - 0.3, L / k + 0.05, 0.9, 0.5, u, C('#cdc2a6'));
        }
      }
      for (let r = 1.5; r < 5.5; r += 1.3) {
        for (let e = e0 + 2; e < e1 - 2; e += 2.6) {
          const m = n + r + (e - e0) * 0.06;
          if (this.free(e, m, 0.8) && offRoad(e, m, 1.25)) {
            this.near([e, m]).box(e, m, Terrain.heightAt(e, m) - 0.05, 2.2, 0.35, 0.55, [1, 0.06], green[(Math.round(e) + Math.round(r)) & 1]);
          }
        }
      }
    }
    const trunk = C('#5c4a35'), crown = [C('#55703a'), C('#6a8240')];
    for (const [e, n] of H.trees) if (this.free(e, n, 1.5) && offRoad(e, n, 1.3)) this.tree(this.near([e, n]), e, n, 4.2, 1.9, trunk, crown, Math.round(e * 13 + n));
    // la panchina panoramica in legno sulla terrazza alta (blocco N5c)
    {
      const bp = H.bench, bf = H.benchFacing, y = Terrain.heightAt(...bp), f = wallFrame(this.near(bp), bp, bf);
      const wood = C('#8d633e'), ironLeg = C('#2b2723');
      f.box(0.08, 0.42, 0.48, ironLeg, -0.65, y + 0.21, 0); f.box(0.08, 0.42, 0.48, ironLeg, 0.65, y + 0.21, 0);
      f.box(1.5, 0.05, 0.46, wood, 0, y + 0.43, 0);
      f.box(0.06, 0.45, 0.06, ironLeg, -0.65, y + 0.65, -0.21); f.box(0.06, 0.45, 0.06, ironLeg, 0.65, y + 0.65, -0.21);
      f.box(1.5, 0.28, 0.04, wood, 0, y + 0.72, -0.20);
    }
  },
};

export { HORTUS, metodiHortus };
