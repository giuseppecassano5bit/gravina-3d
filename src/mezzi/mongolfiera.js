// Sezione 7c del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { TAU } from '../util.js';
import { VehicleFactory } from './mezzi.js';
import { Walker } from './pedone.js';

/**
 * 7c. LA MONGOLFIERA (blocco M3), quinto mezzo: pallone a 14 spicchi nei colori del diorama (terracotta,
 * ocra, crema e un tocco di blu), cesta di vimini con le funi, bruciatore con la fiamma a tratti (gruppo
 * di luce 7, acceso da uHead) e, nella cesta, il pilota e la figurina (gruppo 5: sparisce nella vista
 * dalla cesta, perché la camera è lei). Origine al fondo della cesta; il pallone arriva a circa 23 m.
 */
VehicleFactory.register('balloon', () => {
  const { Shop, F, fin, M4 } = VehicleFactory;
  const k = new Shop('mongolfiera');
  const T = fin('#b5552f', 0, 0.75), O = fin('#d99a33', 0, 0.75), C = fin('#efe1c2', 0, 0.8), B = fin('#2f5d8a', 0, 0.7), D = fin('#8e3f22', 0, 0.8);
  const gores = [T, O, C, T, O, C, T, O, C, T, O, C, B, C];
  // profilo a goccia, dalla bocca in su: [raggio, quota sopra la bocca]
  const prof = [[1.5, 0], [2.3, 1.3], [3.6, 2.8], [5.0, 4.6], [6.3, 6.6], [7.3, 8.7], [7.9, 10.8], [7.9, 12.6], [7.4, 14.4], [6.4, 16.0], [4.9, 17.3], [3.0, 18.2], [0, 18.6]];
  const mouth = 4.4, N = gores.length * 3;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU, g = gores[Math.floor(i / 3)];
    const P = ([r, y], a) => [Math.cos(a) * r, mouth + y, Math.sin(a) * r];
    for (let j = 0; j + 1 < prof.length; j++) {
      const f = j === 0 ? D : j === 6 ? B : j >= 10 ? C : g;               // gonna scura, fascia blu all'equatore, corona chiara
      k.quad(P(prof[j], a0), P(prof[j + 1], a0), P(prof[j + 1], a1), P(prof[j], a1), f);
    }
  }
  /** Asta sottile da a a b (funi, telaio del bruciatore). */
  const rod = (a, b, t, f) => {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    k.geo(new THREE.CylinderGeometry(t, t, len, 4, 1, true), f, new THREE.Matrix4().compose(A.clone().lerp(Bv, 0.5), q, new THREE.Vector3(1, 1, 1)));
  };
  // cesta di vimini: fondo, quattro pareti con le fasce dell'intreccio, bordo imbottito di cuoio
  const wick = fin('#a8743f', 0, 0.95), weave = fin('#8a5a2e', 0, 0.95), leather = fin('#5b3a22', 0, 0.7);
  const bw = 0.7, bd = 0.6, bh = 1.1;
  k.box(bw * 2, 0.08, bd * 2, weave, [0, 0.04, 0]);
  k.both((s) => {
    k.box(0.06, bh, bd * 2, wick, [bw * s, bh / 2, 0]);
    k.box(bw * 2, bh, 0.06, wick, [0, bh / 2, bd * s]);
    for (const y of [0.25, 0.55, 0.85]) { k.box(0.075, 0.05, bd * 2 + 0.02, weave, [bw * s, y, 0]); k.box(bw * 2 + 0.02, 0.05, 0.075, weave, [0, y, bd * s]); }
    k.box(0.12, 0.09, bd * 2 + 0.1, leather, [bw * s, bh, 0]);
    k.box(bw * 2 + 0.1, 0.09, 0.12, leather, [0, bh, bd * s]);
  });
  // funi dagli angoli della cesta alla bocca del pallone; telaio e bruciatore
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    rod([bw * sx, bh, bd * sz], [1.1 * sx, mouth + 0.1, 1.1 * sz], 0.018, F.black);
    rod([bw * sx * 0.9, bh, bd * sz * 0.9], [0.32 * sx, 2.55, 0.32 * sz], 0.025, F.steel);
  }
  for (let i = 0; i < 16; i++) {                                           // funi di carico sugli spicchi, fino all'equatore
    const a = (i / 16) * TAU;
    rod([Math.cos(a) * 1.5, mouth, Math.sin(a) * 1.5], [Math.cos(a) * 5.0, mouth + 4.6, Math.sin(a) * 5.0], 0.03, fin('#6b4a30', 0, 0.9));
  }
  k.box(0.75, 0.06, 0.75, F.steel, [0, 2.55, 0]);
  k.cyl(0.24, 0.3, 0.38, 10, F.chrome, [0, 2.78, 0]);
  k.geo(new THREE.TorusGeometry(0.22, 0.04, 4, 10), F.graphite, M4([0, 2.66, 0], [Math.PI / 2, 0, 0]));
  // fiamma: due coni, il più interno quasi bianco (gruppo 7, si accende col bruciatore)
  k.cyl(0.04, 0.22, 1.5, 7, fin('#ff8a1e', 0, 1, 7), [0, 3.72, 0]);
  k.cyl(0.02, 0.12, 1.0, 6, fin('#ffe7a8', 0, 1, 7), [0, 3.45, 0]);
  k.halo([0, 3.6, 0], 1.6, '#ff9430', 1).halo([0, 3.6, 0], 1.1, '#ffd890', 1);
  // pilota (camicia blu) e figurina (la stessa del blocco G), in piedi nella cesta
  const put = (fig, pos, yaw, f5 = false) => {
    const m = new THREE.Matrix4().makeTranslation(...pos).multiply(new THREE.Matrix4().makeRotationY(yaw)), v = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < fig.pos.length; i += 9) {
      const p = [0, 3, 6].map((o) => v.set(fig.pos[i + o], fig.pos[i + o + 1], fig.pos[i + o + 2]).applyMatrix4(m).toArray());
      c.setRGB(fig.col[i], fig.col[i + 1], fig.col[i + 2]);
      k.tri(p[0], p[1], p[2], { c, m: 0, r: 0.85, g: f5 ? 5 : 0 });
    }
  };
  put(Walker.figure({ sit: 0, arms: -0.35, pack: false, colors: { shirt: '#2f5d8a', hat: '#3b3530', band: '#3b3530' } }), [0.3, 0.08, -0.28], 0.3);
  put(Walker.figure({ sit: 0, arms: -0.6, pack: false }), [-0.32, 0.08, 0.2], -0.6, true);
  return k.build({ dims: { length: 16, width: 16, height: 23 }, shake: 0, freq: 1 });
});
