// Sezione 6f del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { TAU, clamp, damp, hash2 } from './util.js';
import { COVER, DATA } from './dati.js';
import { Relief, Terrain } from './terreno.js';
import { vertexColorMaterial } from './mondo.js';
import { Buildings } from './edifici.js';
import { Campi } from './campi.js';
import { Istanze } from './istanze.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6f. IL BOSCO FITTO (blocco L): lungo i sentieri reali dell'area Quercus
 *     querce di tre età (roverella, cerro, farnetto: chiome a più volumi),
 *     querce morte grigie dove sono passati gli incendi, arbusti, tronchi
 *     caduti, sassi e foglie a terra di colori diversi. Sul telefono la metà.
 *     bosco-reale: sono istanze del riquadro (`Istanze`, insieme scaricabile): nascono con lui, se
 *     ne vanno con lui e tornano identiche. Un gruppo per cella da 60 m: oltre LONTANO querce,
 *     querce morte e arbusti hanno una forma semplice; tronchi, sassi e foglie non si disegnano.
 *     Gli alberi tra la camera e la figurina si abbassano fino a sparire, e
 *     tornano quando la vista è libera. Le celle «fitto» dell'uso del suolo
 *     (entro 42 m dai sentieri) non hanno gli alberi dei riquadri: ci sono questi.
 * ═══════════════════════════════════════════════════════════════════════ */
const Forest = {
  grid: new Map(),                   // celle da 10 m → alberi che possono sparire: { g, p, i, e, n, y, s, rot, r, f (0–1 visibile), want }
  active: new Set(),
  LONTANO: { pc: [130, 115], light: [80, 70] },   // m dalla camera: oltre il primo forma semplice, sotto il secondo di nuovo piena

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

  /** All'avvio: le forme e la griglia dei punti attorno ai sentieri; le istanze le fa ogni riquadro (`riempi`). */
  init(network, light) {
    this.light = light;
    // solo i sentieri del bosco (blocco M2: ora ci sono sentieri sterrati anche in città)
    const walks = network.edges.filter((e) => e.walk && e.dirt && DATA.tipoZolla(e.a.e, e.a.n) === 'bosco' && DATA.tipoZolla(e.b.e, e.b.n) === 'bosco');
    if (!walks.length) return;
    const lobe = (r, x, y, z, sy = 0.8) => new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z);
    const asta = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 3, 1, true).translate(0, h / 2, 0);
    const shapes = {
      oak: this.merged([[new THREE.CylinderGeometry(0.16, 0.3, 4.2, 6).translate(0, 2.1, 0), '#5e4330'],
        [lobe(2.2, 0, 5.2, 0), '#ffffff'], [lobe(1.6, 1.4, 4.6, 0.6), '#f2f2f2'], [lobe(1.5, -1.2, 4.9, -0.8), '#e6e6e6'], [lobe(1.3, 0.3, 6.3, -0.4, 0.7), '#ffffff']]),
      dead: this.merged([[new THREE.CylinderGeometry(0.1, 0.24, 6.5, 5).translate(0, 3.25, 0), '#8c867b'],
        [new THREE.CylinderGeometry(0.05, 0.1, 2.4, 4).rotateZ(0.8).translate(0.8, 4.2, 0), '#7c766c'], [new THREE.CylinderGeometry(0.05, 0.09, 2, 4).rotateZ(-0.9).rotateY(1.9).translate(-0.5, 5, 0.4), '#7c766c']]),
      bush: this.merged([[lobe(0.9, 0, 0.55, 0, 0.7), '#ffffff'], [lobe(0.6, 0.6, 0.4, 0.3, 0.7), '#e8e8e8']]),
      log: this.merged([[new THREE.CylinderGeometry(0.22, 0.26, 4, 6).rotateZ(Math.PI / 2).translate(0, 0.2, 0), '#6d523a']]),
      rock: this.merged([[new THREE.IcosahedronGeometry(0.55, 0).scale(1.2, 0.6, 1).translate(0, 0.15, 0), '#b7ad9c']]),
      leaves: this.merged([[new THREE.CircleGeometry(0.75, 6).rotateX(-Math.PI / 2).translate(0, 0.03, 0), '#ffffff']]),
      // da lontano: stessa sagoma d'insieme con meno facce (querce 104 → 46 triangoli, morte 52 → 6, arbusti 40 → 20)
      oakFar: this.merged([[asta(0.16, 0.3, 4.2), '#5e4330'], [lobe(2.35, 0.7, 4.95, 0.3), '#fafafa'], [lobe(2.05, -0.75, 5.35, -0.55, 0.9), '#f0f0f0']]),
      deadFar: this.merged([[asta(0.1, 0.24, 6.5), '#8c867b']]),
      bushFar: this.merged([[lobe(0.98, 0.15, 0.52, 0.08, 0.7), '#f8f8f8']]),
    };
    for (const g of Object.values(shapes)) g.computeBoundingSphere();
    this.parti = Object.keys(shapes);
    const tint = {
      oak: ['#56682f', '#6a7a36', '#4a5e2c', '#7a7a3a', '#5f6e33'], dead: ['#ffffff'], bush: ['#5d6f35', '#6d7c3f', '#7f8a4a'],
      log: ['#ffffff'], rock: ['#ffffff', '#d8d0c0'], leaves: ['#8f6a3a', '#7a5a34', '#9a8448', '#6f5a36', '#a0703f'],
    };
    this.tint = Object.fromEntries(Object.entries(tint).map(([k, l]) => [k, l.map((x) => new THREE.Color(x))]));
    const C = this.C = 60, [out, back] = this.LONTANO[light ? 'light' : 'pc'];
    const stato = (g, ctx) => {
      const { t, e0, n0 } = g.dati;
      if (!t.mesh) return 0;
      const de = Math.max(e0 - ctx.e, 0, ctx.e - e0 - C), dn = Math.max(n0 - ctx.n, 0, ctx.n - n0 - C), d = Math.hypot(de, dn, ctx.y - g.sfera.center.y);
      g.lontano = d > (g.lontano ? back : out);
      // le ombre come prima (solo PC): il sole è basso, conta anche chi sta poco fuori dal quadrato
      const se = Math.max(e0 - ctx.fe, 0, ctx.fe - e0 - C), sn = Math.max(n0 - ctx.fn, 0, ctx.fn - n0 - C), R = ctx.raggio + 40;
      return (g.lontano ? 1 : 3) + (!light && se <= R && sn <= R ? 4 : 0);
    };
    const opzioni = (k) => ({ ombra: !light && /^(oak|dead)/.test(k), riceve: k === 'leaves' || k === 'rock' });
    this.insieme = Istanze.crea('bosco', this.parti.map((k) => [`bosco-${k}`, shapes[k], opzioni(k)]), vertexColorMaterial({ roughness: 0.95 }), stato, { ombra: !light, scaricabile: true });
    // Punti: griglia sfalsata nelle celle «fitto», lontano dalle vie e dai sentieri.
    let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (const w of walks) for (let i = 0; i <= w.count; i++) { const e = w.samples[i * 3], n = -w.samples[i * 3 + 2]; e0 = Math.min(e0, e); e1 = Math.max(e1, e); n0 = Math.min(n0, n); n1 = Math.max(n1, n); }
    const step = this.step = light ? 4.3 : 3.1, righe = (a, b) => { const L = []; for (let x = a; x < b; x += step) L.push(x); return L; };
    this.E = righe(e0 - 45, e1 + 45);
    this.N = righe(n0 - 45, n1 + 45);
  },

  /** Alberi, arbusti, sassi e foglie del riquadro `t`: sempre gli stessi, anche quando il riquadro si rifà (Tiles._finish). */
  riempi(t) {
    const step = this.step, dentro = (L, a, b) => L.filter((x) => x > a - step && x < b + step);
    const E = this.insieme ? dentro(this.E, t.e0, t.e1) : [], N = E.length ? dentro(this.N, t.n0, t.n1) : [];
    if (!N.length) return;
    const burned = (e, n) => [[18, 0], [-18, 0], [0, 18], [0, -18]].some(([de, dn]) => Relief.coverAt(e + de, n + dn) === COVER.BRUCIATO);
    const I = this.insieme, gruppi = new Map(), alberi = [], C = this.C;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const put = (kind, e, y, n, s, rot, h) => {
      const i = Math.floor(e / C), j = Math.floor(n / C), k = `${i},${j}`, L = this.tint[kind], c = L[Math.floor(h * L.length) % L.length];
      const g = gruppi.get(k) ?? gruppi.set(k, I.apri({ t, e0: i * C, n0: j * C })).get(k);
      m.compose(v.set(e, y - 0.15, -n), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot), sc.setScalar(s));
      const p = this.parti.indexOf(kind), far = this.parti.indexOf(`${kind}Far`);
      if (kind === 'oak' || kind === 'dead') alberi.push({ g, p, i: g.attesa[p].length, e, n, y: y - 0.15, s, rot, r: (kind === 'oak' ? 2.6 : 1.4) * s + 0.8, f: 1, want: 1 });
      I.metti(g, p, m.elements, c);
      if (far >= 0) I.metti(g, far, m.elements, c, { lontano: true });
    };
    for (const n of N) for (const e of E) {
      const h1 = hash2(Math.round(e * 7), Math.round(n * 7)), h2 = hash2(Math.round(n * 5), Math.round(e * 3));
      const pe = e + (h1 - 0.5) * step, pn = n + (h2 - 0.5) * step;
      if (pe < t.e0 || pe >= t.e1 || pn < t.n0 || pn >= t.n1) continue;      // di un altro riquadro
      if (Relief.coverAt(pe, pn) !== COVER.FITTO || Buildings.occupied(pe, pn) || Campi.radura(pe, pn)) continue;
      const gap = Terrain.conformer.clearance(pe, pn), y = Terrain.heightAt(pe, pn), r = hash2(Math.round(pe * 13), Math.round(pn * 11)), rot = h1 * TAU;
      const fire = burned(pe, pn);
      if (gap > 2.2 && r < (fire ? 0.1 : 0.2)) put('oak', pe, y, pn, 0.55 + h2 * 0.75, rot, h1);               // tre età: giovane, adulta, vecchia
      else if (gap > 1.8 && r < (fire ? 0.3 : 0.23)) put('dead', pe, y, pn, 0.8 + h2 * 0.5, rot, h1);
      else if (gap > 2.2 && r < 0.45) put('bush', pe, y, pn, 0.6 + h2 * 0.8, rot, h1);
      else if (gap > 1.6 && r < 0.47) put('log', pe, y, pn, 0.7 + h2 * 0.5, rot, h1);
      else if (gap > 0.8 && r < 0.53) put('rock', pe, y, pn, 0.5 + h2, rot, h1);
      if (gap > 0.2 && h2 > 0.55) put('leaves', pe + 0.7, Terrain.heightAt(pe + 0.7, pn), pn, 0.7 + h1, rot, h2);
    }
    if (!gruppi.size) return;
    t.bosco = { gruppi: [...gruppi.values()].map((g) => I.chiudi(g)), alberi };
    for (const a of alberi) {
      const key = this.chiave(a);
      (this.grid.get(key) ?? this.grid.set(key, []).get(key)).push(a);
    }
  },

  chiave: (a) => Math.floor(a.e / 10) * 10007 + Math.floor(a.n / 10),

  /** Col riquadro scaricato se ne va tutto: istanze, alberi che possono sparire, buffer (Tiles.scarica). */
  svuota(t) {
    if (!t.bosco) return;
    for (const g of t.bosco.gruppi) this.insieme.togli(g);
    for (const a of t.bosco.alberi) {
      const key = this.chiave(a), L = this.grid.get(key)?.filter((x) => x.g.dati.t !== t);
      if (L?.length) this.grid.set(key, L); else this.grid.delete(key);
      this.active.delete(a);
    }
    t.bosco = null;
  },

  /**
   * Alberi tra la camera e la figurina (a piedi) o il mezzo: si abbassano in 0,3 s e tornano quando
   * la vista è libera. Si guardano solo le celle da 10 m lungo il segmento camera → figura.
   */
  update(camera, target, dt) {
    if (!this.grid.size) return;
    const ce = camera.position.x, cn = -camera.position.z, te = target.x, tn = -target.z;
    const len = Math.hypot(te - ce, tn - cn), near = len < 140;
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
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const t of this.active) {
      if (t.f === t.want) { if (t.f === 1) this.active.delete(t); continue; }
      const f = t.f + (t.want - t.f) * damp(10, dt);
      t.f = Math.abs(f - t.want) < 0.01 ? t.want : f;
      m.compose(v.set(t.e, t.y, -t.n), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.rot), sc.set(t.s * (0.3 + 0.7 * t.f), t.s * t.f + 0.001, t.s * (0.3 + 0.7 * t.f)));
      t.g.s[t.p].M.set(m.elements, t.i * 16);
      this.insieme.lung = -1;                          // si ricopia al prossimo Istanze.update
      if (t.f === 1 && t.want === 1) this.active.delete(t);
    }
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
