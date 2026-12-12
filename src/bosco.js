// Sezione 6f del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { TAU, clamp, damp, hash2 } from './util.js';
import { COVER, DATA } from './dati.js';
import { Relief, Terrain } from './terreno.js';
import { vertexColorMaterial } from './mondo.js';
import { Buildings } from './edifici.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6f. IL BOSCO FITTO (blocco L): lungo i sentieri reali dell'area Quercus
 *     querce di tre età (roverella, cerro, farnetto: chiome a più volumi),
 *     querce morte grigie dove sono passati gli incendi, arbusti, tronchi
 *     caduti, sassi e foglie a terra di colori diversi. Sei InstancedMesh (una
 *     draw call ciascuna, solo quando sono in vista); sul telefono la metà.
 *     Gli alberi tra la camera e la figurina si abbassano fino a sparire, e
 *     tornano quando la vista è libera. Le celle «fitto» dell'uso del suolo
 *     (entro 42 m dai sentieri) non hanno gli alberi dei riquadri: ci sono questi.
 * ═══════════════════════════════════════════════════════════════════════ */
const Forest = {
  group: new THREE.Group(),
  trees: [],                         // { mesh, i, e, n, y, s, rot, r, f (0–1 visibile), want }
  grid: new Map(),                   // celle da 10 m → alberi che possono sparire

  /** Una geometria unica da più pezzi, ognuno col suo colore (per i vertici). */
  merged(parts) {
    const pos = [], cols = [], c = new THREE.Color();
    for (const [geo, hex] of parts) {
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position;
      c.set(hex);
      for (let k = 0; k < P.count; k++) { pos.push(P.getX(k), P.getY(k), P.getZ(k)); cols.push(c.r, c.g, c.b); }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    out.computeVertexNormals();
    return out;
  },

  build(network, light) {
    this.group.name = 'bosco-fitto';
    // solo i sentieri del bosco (blocco M2: ora ci sono sentieri sterrati anche in città)
    const walks = network.edges.filter((e) => e.walk && e.dirt && DATA.tipoZolla(e.a.e, e.a.n) === 'bosco' && DATA.tipoZolla(e.b.e, e.b.n) === 'bosco');
    if (!walks.length) return this.group;
    const lobe = (r, x, y, z, sy = 0.8) => new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z);
    const shapes = {
      oak: this.merged([[new THREE.CylinderGeometry(0.16, 0.3, 4.2, 6).translate(0, 2.1, 0), '#5e4330'],
        [lobe(2.2, 0, 5.2, 0), '#ffffff'], [lobe(1.6, 1.4, 4.6, 0.6), '#f2f2f2'], [lobe(1.5, -1.2, 4.9, -0.8), '#e6e6e6'], [lobe(1.3, 0.3, 6.3, -0.4, 0.7), '#ffffff']]),
      dead: this.merged([[new THREE.CylinderGeometry(0.1, 0.24, 6.5, 5).translate(0, 3.25, 0), '#8c867b'],
        [new THREE.CylinderGeometry(0.05, 0.1, 2.4, 4).rotateZ(0.8).translate(0.8, 4.2, 0), '#7c766c'], [new THREE.CylinderGeometry(0.05, 0.09, 2, 4).rotateZ(-0.9).rotateY(1.9).translate(-0.5, 5, 0.4), '#7c766c']]),
      bush: this.merged([[lobe(0.9, 0, 0.55, 0, 0.7), '#ffffff'], [lobe(0.6, 0.6, 0.4, 0.3, 0.7), '#e8e8e8']]),
      log: this.merged([[new THREE.CylinderGeometry(0.22, 0.26, 4, 6).rotateZ(Math.PI / 2).translate(0, 0.2, 0), '#6d523a']]),
      rock: this.merged([[new THREE.IcosahedronGeometry(0.55, 0).scale(1.2, 0.6, 1).translate(0, 0.15, 0), '#b7ad9c']]),
      leaves: this.merged([[new THREE.CircleGeometry(0.75, 6).rotateX(-Math.PI / 2).translate(0, 0.03, 0), '#ffffff']]),
    };
    const put = { oak: [], dead: [], bush: [], log: [], rock: [], leaves: [] };
    // Punti: griglia sfalsata nelle celle «fitto», lontano dalle vie e dai sentieri.
    let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (const w of walks) for (let i = 0; i <= w.count; i++) { const e = w.samples[i * 3], n = -w.samples[i * 3 + 2]; e0 = Math.min(e0, e); e1 = Math.max(e1, e); n0 = Math.min(n0, n); n1 = Math.max(n1, n); }
    const step = light ? 4.3 : 3.1, burned = (e, n) => [[18, 0], [-18, 0], [0, 18], [0, -18]].some(([de, dn]) => Relief.coverAt(e + de, n + dn) === COVER.BRUCIATO);
    for (let n = n0 - 45; n < n1 + 45; n += step) for (let e = e0 - 45; e < e1 + 45; e += step) {
      const h1 = hash2(Math.round(e * 7), Math.round(n * 7)), h2 = hash2(Math.round(n * 5), Math.round(e * 3));
      const pe = e + (h1 - 0.5) * step, pn = n + (h2 - 0.5) * step;
      if (Relief.coverAt(pe, pn) !== COVER.FITTO || Buildings.occupied(pe, pn)) continue;
      const gap = Terrain.conformer.clearance(pe, pn), y = Terrain.heightAt(pe, pn), r = hash2(Math.round(pe * 13), Math.round(pn * 11)), rot = h1 * TAU;
      const fire = burned(pe, pn);
      if (gap > 2.2 && r < (fire ? 0.1 : 0.2)) put.oak.push([pe, y, pn, 0.55 + h2 * 0.75, rot, h1]);               // tre età: giovane, adulta, vecchia
      else if (gap > 1.8 && r < (fire ? 0.3 : 0.23)) put.dead.push([pe, y, pn, 0.8 + h2 * 0.5, rot, h1]);
      else if (gap > 2.2 && r < 0.45) put.bush.push([pe, y, pn, 0.6 + h2 * 0.8, rot, h1]);
      else if (gap > 1.6 && r < 0.47) put.log.push([pe, y, pn, 0.7 + h2 * 0.5, rot, h1]);
      else if (gap > 0.8 && r < 0.53) put.rock.push([pe, y, pn, 0.5 + h2, rot, h1]);
      if (gap > 0.2 && h2 > 0.55) put.leaves.push([pe + 0.7, Terrain.heightAt(pe + 0.7, pn), pn, 0.7 + h1, rot, h2]);
    }
    const tint = {
      oak: ['#56682f', '#6a7a36', '#4a5e2c', '#7a7a3a', '#5f6e33'], dead: ['#ffffff'], bush: ['#5d6f35', '#6d7c3f', '#7f8a4a'],
      log: ['#ffffff'], rock: ['#ffffff', '#d8d0c0'], leaves: ['#8f6a3a', '#7a5a34', '#9a8448', '#6f5a36', '#a0703f'],
    };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    const material = vertexColorMaterial({ roughness: 0.95 });
    // Blocco M2: un gruppo di istanze per zona (area Quercus e vivaio), ognuno col suo ingombro: un ingombro
    // unico, allargato fino all'anello del vivaio, entrava nelle ombre del sole anche dalla città.
    const zones = Object.entries(put).flatMap(([kind, list]) => [[kind, list.filter((x) => x[2] >= -1860), 'q'], [kind, list.filter((x) => x[2] < -1860), 'v']]);
    for (const [kind, list, zone] of zones) {
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(shapes[kind], material, list.length);
      mesh.name = `bosco-${kind}-${zone}`;
      list.forEach(([e, y, n, s, rot, h], i) => {
        m.compose(v.set(e, y - 0.15, -n), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot), sc.setScalar(s));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c.set(tint[kind][Math.floor(h * tint[kind].length) % tint[kind].length]));
        if (kind === 'oak' || kind === 'dead') {
          const t = { mesh, i, e, n, y: y - 0.15, s, rot, r: (kind === 'oak' ? 2.6 : 1.4) * s + 0.8, f: 1, want: 1 };
          this.trees.push(t);
          const key = Math.floor(e / 10) * 10007 + Math.floor(n / 10);
          (this.grid.get(key) ?? this.grid.set(key, []).get(key)).push(t);
        }
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = !light && (kind === 'oak' || kind === 'dead');
      mesh.receiveShadow = kind === 'leaves' || kind === 'rock';
      this.group.add(mesh);
    }
    this.stats = Object.fromEntries(Object.entries(put).map(([k, l]) => [k, l.length]));
    this.active = new Set();
    return this.group;
  },

  /**
   * Alberi tra la camera e la figurina (a piedi) o il mezzo: si abbassano in 0,3 s e tornano quando
   * la vista è libera. Si guardano solo le celle da 10 m lungo il segmento camera → figura.
   */
  update(camera, target, dt) {
    if (!this.trees.length) return;
    const ce = camera.position.x, cn = -camera.position.z, te = target.x, tn = -target.z;
    const len = Math.hypot(te - ce, tn - cn), near = len < 140 && Math.hypot(te - this.trees[0].e, tn - this.trees[0].n) < 900;
    for (const t of this.active) t.want = 1;
    if (near) {
      const k = Math.ceil(len / 5);
      for (let s = 0; s <= k; s++) {
        const pe = ce + ((te - ce) * s) / k, pn = cn + ((tn - cn) * s) / k;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          for (const t of this.grid.get((Math.floor(pe / 10) + i) * 10007 + Math.floor(pn / 10) + j) ?? []) {
            const u = clamp(((t.e - ce) * (te - ce) + (t.n - cn) * (tn - cn)) / (len * len || 1), 0, 1);
            const d = Math.hypot(ce + (te - ce) * u - t.e, cn + (tn - cn) * u - t.n);
            if (d < t.r && u > 0.04 && u < 0.97) { t.want = 0; this.active.add(t); }
          }
        }
      }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), dirty = new Set();
    for (const t of this.active) {
      const f = t.f + (t.want - t.f) * damp(10, dt);
      t.f = Math.abs(f - t.want) < 0.01 ? t.want : f;
      m.compose(v.set(t.e, t.y, -t.n), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.rot), sc.set(t.s * (0.3 + 0.7 * t.f), t.s * t.f + 0.001, t.s * (0.3 + 0.7 * t.f)));
      t.mesh.setMatrixAt(t.i, m);
      dirty.add(t.mesh);
      if (t.f === 1 && t.want === 1) this.active.delete(t);
    }
    for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
  },
};

/**
 * Quanto si è dentro il bosco (0–1) nel punto (e, n): celle di querce, bosco fitto o bruciato in un
 * raggio di 25 m, e solo nelle zolle del bosco. Serve a suoni e foschia: partono al margine vero.
 */
function forestAmount(e, n) {
  if (DATA.tipoZolla(e, n) !== 'bosco') return 0;   // fase 4, blocco 8: le zolle del bosco dai dati
  let k = 0;
  for (const [de, dn] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20], [14, 14], [-14, 14], [14, -14], [-14, -14]]) {
    const c = Relief.coverAt(e + de, n + dn);
    if (c === COVER.QUERCE || c === COVER.FITTO || c === COVER.BRUCIATO) k++;
  }
  return k / 9;
}

export { Forest, forestAmount };
