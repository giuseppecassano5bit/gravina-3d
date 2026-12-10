// Sezione 7d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { Plane, lerp, smoothstep } from '../util.js';
import { Geo } from '../geo.js';
import { DATA, GEO } from '../dati.js';
import { Terrain } from '../terreno.js';
import { HORTUS } from '../details/hortus.js';

/**
 * La figurina che percorre i tratti a piedi (blocco G): un visitatore stilizzato con cappello
 * di paglia e zaino, circa 200 triangoli in una mesh sola (una draw call). Gambe e braccia
 * oscillano spostando i vertici attorno ad anca e spalla: nessuna mesh in più. Guarda verso +z.
 */
const Walker = (() => {
  const C = { skin: '#d9a47c', shirt: '#c8553d', trousers: '#33475b', shoes: '#3b2f2a', hat: '#e6d3a0', band: '#7a3b2e', pack: '#5f7f63' };
  // [geometria, colore, parte (0 fisso, 1–2 gambe, 3–4 braccia), traslazione]
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (rt, rb, h, n = 7) => new THREE.CylinderGeometry(rt, rb, h, n);
  const parts = [
    [box(0.15, 0.78, 0.17), 'trousers', 1, [-0.1, 0.47, 0]], [box(0.15, 0.78, 0.17), 'trousers', 2, [0.1, 0.47, 0]],
    [box(0.16, 0.09, 0.28), 'shoes', 1, [-0.1, 0.045, 0.05]], [box(0.16, 0.09, 0.28), 'shoes', 2, [0.1, 0.045, 0.05]],
    [cyl(0.25, 0.19, 0.62, 6), 'shirt', 0, [0, 1.16, 0]],
    [box(0.11, 0.58, 0.12), 'shirt', 3, [-0.3, 1.14, 0]], [box(0.11, 0.58, 0.12), 'shirt', 4, [0.3, 1.14, 0]],
    [box(0.09, 0.1, 0.09), 'skin', 3, [-0.3, 0.8, 0]], [box(0.09, 0.1, 0.09), 'skin', 4, [0.3, 0.8, 0]],
    [new THREE.IcosahedronGeometry(0.14, 0), 'skin', 0, [0, 1.62, 0]],
    [cyl(0.25, 0.25, 0.03, 9), 'hat', 0, [0, 1.71, 0]], [cyl(0.11, 0.13, 0.12, 7), 'band', 0, [0, 1.78, 0]],
    [box(0.3, 0.38, 0.14), 'pack', 0, [0, 1.2, -0.23]],
  ];
  const PIVOT = [null, [-0.1, 0.86], [0.1, 0.86], [-0.3, 1.42], [0.3, 1.42]];   // [x, y] di anca e spalla
  const base = [], color = [], part = [], names = [], col = new THREE.Color();
  for (const [g, c, k, t] of parts) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.translate(...t);
    col.set(C[c]);
    const P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) { base.push(P.getX(i), P.getY(i), P.getZ(i)); color.push(col.r, col.g, col.b); part.push(k); names.push(c); }
  }
  /** Scrive in P la posa: oscillazione del passo `sw`, seduta `sit` (0–1), braccia (`arms`: angolo fisso), abbassamento `bob`. */
  const pose = (P, sw, sit, arms, bob, run = 0) => {
    // di corsa (blocco 4.6) le braccia restano piegate in avanti e oscillano di più
    const ang = [0, sw - 1.35 * sit, -sw - 1.35 * sit, arms ?? -sw * (0.8 + 0.5 * run) - 0.55 * sit - 0.5 * run, arms ?? sw * (0.8 + 0.5 * run) - 0.55 * sit - 0.5 * run];
    for (let v = 0, i = 0; v < part.length; v++, i += 3) {
      const k = part[v], a = ang[k];
      let y = base[i + 1], z = base[i + 2];
      if (k) {
        const py = PIVOT[k][1], c = Math.cos(a), s = Math.sin(a), dy = y - py;
        y = py + dy * c - z * s;
        z = dy * s + z * c;
      }
      P[i] = base[i]; P[i + 1] = y + bob; P[i + 2] = z;
    }
  };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(base.slice(), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }));
  mesh.castShadow = true;
  mesh.visible = false;
  mesh.name = 'figurina';
  mesh.scale.setScalar(1.2);         // un po' più grande del vero: da lontano si deve riconoscere
  mesh.rotation.order = 'YXZ';       // prima la direzione, poi il busto in avanti di corsa
  let phase = 0, run = 0;
  return {
    mesh,
    /**
     * Passo: `speed` in m/s (0 = ferma). Le gambe oscillano in avanti e indietro, le braccia al contrario.
     * Con `sit` (0–1, blocco M2) la figurina si siede: cosce in avanti, mani in grembo, busto più in basso.
     */
    animate(dt, speed, sit = 0) {
      // blocco 4.6: sopra i 3,5 m/s si corre (falcata più ampia, busto in avanti, il rimbalzo); il passo resta coi piedi
      run += (smoothstep(3.2, 4.6, speed) * (1 - sit) - run) * Math.min(1, dt * 6);
      const before = phase;
      phase += dt * speed * lerp(2.4, 1.75, run);
      const amp = Math.min(1, speed / 1.5) * (1 - sit), sw = Math.sin(phase) * lerp(0.55, 0.85, run) * amp;
      pose(geo.attributes.position.array, sw, sit, undefined, Math.abs(Math.cos(phase)) * lerp(0.035, 0.1, run) * amp - 0.4 * sit, run);
      geo.attributes.position.needsUpdate = true;
      mesh.rotation.x = 0.2 * run;
      // il piede tocca terra quando le gambe sono più aperte (sin = ±1): una volta per mezzo giro di fase
      const k = (x) => Math.floor((x - Math.PI / 2) / Math.PI);
      return amp > 0.3 && k(phase) !== k(before) ? { run: run > 0.5 } : null;
    },
    /**
     * La figurina ferma in una posa (blocco M3: il guidatore nei mezzi, il pilota nella mongolfiera), come
     * triangoli { pos, col } senza la scala ×1,2; `hip`: quota dell'anca. `arms`: angolo delle braccia
     * (−1 in avanti verso il volante), `pack`: con lo zaino, `colors`: colori diversi per nome (shirt, hat…).
     */
    figure({ sit = 1, arms, pack = true, colors = {} } = {}) {
      const P = new Float32Array(base.length);
      pose(P, 0, sit, arms, -0.4 * sit);
      const pos = [], cols = [], c = new THREE.Color();
      for (let v = 0; v < part.length; v += 3) {
        if (!pack && names[v] === 'pack') continue;
        for (let q = 0; q < 3; q++) {
          const i = (v + q) * 3;
          pos.push(P[i], P[i + 1], P[i + 2]);
          c.set(colors[names[v + q]] ?? C[names[v + q]]);
          cols.push(c.r, c.g, c.b);
        }
      }
      return { pos, col: cols, hip: 0.86 - 0.4 * sit };
    },
  };
})();

/**
 * SOSTE IN PANCHINA (blocco M2, richiesta del committente): nella piazzetta del Monumento ai Caduti
 * la figurina si siede sulla panchina reale (OSM) più vicina al percorso a piedi, la scheda del
 * monumento resta aperta e dopo qualche secondo compare il pulsante per tornare al mezzo.
 */
const Soste = {
  list: [],
  last: null,
  setup(network, landmarks) {
    const M2 = GEO.m2 ?? {};
    const caduti = landmarks.find((l) => l.id === 'caduti');
    if (caduti && M2.panchine?.length) {
      const mon = M2.caduti?.length ? Plane.centroid(DATA.pairs(M2.caduti)) : caduti.at;
      // le panchine di marmo senza schienale attorno al monumento (OSM), la più vicina a un percorso a piedi
      let best = null;
      for (const [e, n, back] of M2.panchine) {
        if (back || Math.hypot(e - mon[0], n - mon[1]) > 16) continue;
        const c = network.closestSample(e, n, (x) => !x.walk);
        if (c && c.d < 4.5 && (!best || c.d < best.c.d)) best = { e, n, c };
      }
      if (best) {
        const { edge, i } = best.c, y = Terrain.heightAt(best.e, best.n);
        const k = i * 3, pe = edge.samples[k], pn = -edge.samples[k + 2], d = Math.hypot(pe - best.e, pn - best.n) || 1;
        const se = best.e + ((pe - best.e) / d) * 0.25, sn = best.n + ((pn - best.n) / d) * 0.25;
        const sosta = { lm: 'caduti', bench: [best.e, best.n], seat: Geo.toWorld(se, sn, y - 0.02), look: Geo.toWorld(mon[0], mon[1], y + 1), until: -Infinity, action: 'car' };
        (edge.soste ??= []).push({ u: i * edge.step, sosta });
        this.list.push(sosta);
        this.last = sosta;
      }
    }
    // Blocco N5c: la panchina panoramica nel giardino di Hortus (affacciata sul Fondovito e la gravina)
    const hortus = landmarks.find((l) => l.id === 'hortus');
    if (hortus && typeof HORTUS !== 'undefined') {
      const bp = HORTUS.bench;
      const c = network.closestSample(bp[0], bp[1], (x) => !x.walk);
      if (c && c.d < 4.5) {
        const { edge, i } = c, y = Terrain.heightAt(...bp);
        const k = i * 3, pe = edge.samples[k], pn = -edge.samples[k + 2], d = Math.hypot(pe - bp[0], pn - bp[1]) || 1;
        const se = bp[0] + ((pe - bp[0]) / d) * 0.25, sn = bp[1] + ((pn - bp[1]) / d) * 0.25;
        const sosta = {
          lm: 'hortus',
          bench: [bp[0], bp[1]],
          seat: Geo.toWorld(se, sn, y - 0.02),
          look: Geo.toWorld(-65, -180, Terrain.heightAt(-65, -180) + 12),
          until: -Infinity,
          action: 'stand',
        };
        (edge.soste ??= []).push({ u: i * edge.step, sosta });
        this.list.push(sosta);
        this.last = sosta;
      }
    }
  },
};

export { Soste, Walker };
