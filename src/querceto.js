// Il bosco vero (15/12/2026, branch bosco-reale, passo 6): gli alberi di Difesa Grande dentro i contorni della CTR, istanze compatte.
import * as THREE from 'three';
import { TAU, hash2 } from './util.js';
import { COVER, DATA } from './dati.js';
import { Relief, Terrain } from './terreno.js';
import { Buildings } from './edifici.js';
import { Istanze } from './istanze.js';
import { Campi } from './campi.js';
import { Pinete } from './pinete.js';
import { vertexColorMaterial } from './mondo.js';

/**
 * Dove l'uso del suolo è «querce» nelle zolle del bosco (attorno a Quercus e al vivaio il contorno è quello della CTR, altrove il poligono di
 * OSM); lungo i sentieri resta il bosco fitto di `Forest`. INDICATIVI: passo, altezza e tinta; la specie (latifoglie, macchia, conifere,
 * misto) nelle due zone è quella della CTR.
 * Un albero sono 24 byte, una volta sola: est, quota, nord, giro (4 decimali corti) e tinta, larghezza, altezza (8 byte). Li tiene il
 * gruppo del riquadro (cella da 60 m) e se ne vanno con lui; alla scheda video vanno solo i gruppi inquadrati. Due forme, due draw call
 * al massimo: piena da vicino (46 triangoli), una chioma sola oltre LONTANO (23).
 */
const Querceto = {
  nome: 'querceto',
  PASSO: { pc: 9.2, light: 13 },                                  // m: lato della griglia sfalsata (pc: circa 6 000 alberi)
  LONTANO: { pc: [130, 115], light: [80, 70] }, FINE: 1150,       // m dalla camera: forma semplice; oltre FINE la nebbia copre tutto
  gruppi: [], parti: [], scelti: [], group: new THREE.Group(), prossimo: 0, firma: [], C: 60,

  init(light) {
    this.light = light;
    const lobo = (r, x, y, z, sy, c) => [new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z), c], bruno = '#8a6a55';
    const vicina = this._unisci([[new THREE.CylinderGeometry(0.16, 0.3, 4.2, 3, 1, true).translate(0, 2.1, 0), bruno], lobo(2.5, 0.5, 4.9, 0.3, 0.8, '#ffffff'), lobo(2, -0.9, 5.5, -0.5, 0.85, '#ececec')]);
    const lontana = this._unisci([[new THREE.ConeGeometry(0.34, 4.6, 3, 1, true).translate(0, 2.3, 0), bruno], lobo(2.85, 0, 5, 0, 0.78, '#f8f8f8')]);
    const mat = vertexColorMaterial({ roughness: 0.95 }), P = '#include <common>\nattribute vec4 aPosto;\nattribute vec4 aTinta;\nattribute vec4 aMisure;';
    const posa = `#include <begin_vertex>
      { float c = cos(aPosto.w), s = sin(aPosto.w); vec3 q = transformed * vec3(aMisure.x, aMisure.y, aMisure.x) * 2.0;
        transformed = vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s) + aPosto.xyz; }`;
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', P).replace('#include <begin_vertex>', posa).replace('#include <color_vertex>', '#include <color_vertex>\nvColor *= aTinta.rgb;');
    };
    mat.customProgramCacheKey = () => 'gravina-querceto';
    const ombra = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    ombra.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', P).replace('#include <begin_vertex>', posa);
    };
    ombra.customProgramCacheKey = () => 'gravina-querceto-ombra';
    this.parti = [['vicini', vicina, !light], ['lontani', lontana, false]].map(([nome, geo, fa]) => ({ nome: `ist-querceto-${nome}`, geo, fa, s: { n: 0 }, mesh: null, cap: 0, main: 0, tot: 0 }));
    Object.assign(this, { mat, ombra });
    this.group.name = 'istanze-querceto';
    Istanze.insiemi.push(this);
    Istanze.group.add(this.group);
    const C = (L) => L.map((x) => new THREE.Color(x));
    this.tinte = [C(['#56682f', '#6a7a36', '#4a5e2c', '#74783a', '#5f6e33']), C(['#6d7c3f', '#7f8a4a', '#5d6f35']), C(['#3f5a30', '#4a6536', '#45602f'])];
  },

  _unisci(pezzi) {
    const pos = [], col = [], c = new THREE.Color();
    for (const [geo, hex] of pezzi) {
      const P = (geo.index ? geo.toNonIndexed() : geo).attributes.position;
      c.set(hex);
      for (let k = 0; k < P.count; k++) { pos.push(P.getX(k), P.getY(k), P.getZ(k)); col.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  },

  /** Questo punto tocca a noi? (Allora Tiles._trees non ci mette i suoi.) */
  suo: (e, n) => n < -1100 && Relief.coverAt(e, n) === COVER.QUERCE && DATA.tipoZolla(e, n) === 'bosco',

  /** Gli alberi del riquadro `t`: sempre gli stessi, anche quando si rifà. */
  riempi(t) {
    if (t.n0 > -1100) return;
    const p = this.PASSO[this.light ? 'light' : 'pc'], celle = new Map(), C = this.C;
    for (let j = Math.floor(t.n0 / p) - 1; j * p < t.n1 + p; j++) for (let i = Math.floor(t.e0 / p) - 1; i * p < t.e1 + p; i++) {
      const h1 = hash2(i * 13 + 5, j * 29 + 11), h2 = hash2(i * 7 + 3, j * 5 + 19), e = (i + 0.5 + (h1 - 0.5) * 0.85) * p, n = (j + 0.5 + (h2 - 0.5) * 0.85) * p;
      if (e < t.e0 || e >= t.e1 || n < t.n0 || n >= t.n1 || !this.suo(e, n) || Campi.radura(e, n)) continue;
      const h3 = hash2(i * 3 + 1, j * 17 + 7), c = Campi.nelBosco(e, n) ? Campi.at(e, n) : Campi.NIENTE;
      if (h3 > 0.96) continue;                                                 // qualche vuoto
      const ctr = c.tipo === Campi.TIPO.BOSCO ? Math.round((c.ang / Math.PI) * 180) : 0, specie = ctr === 3 ? (h3 < 0.4 ? 2 : 0) : ctr;     // 0 latifoglie, 1 macchia, 2 conifere
      const s = 0.62 + h2 * 0.55, l = specie === 1 ? 0.45 + 0.3 * h2 : specie === 2 ? s * 0.8 : s, a = specie === 1 ? 0.3 + 0.2 * h1 : specie === 2 ? s * 1.35 : s * (0.9 + 0.25 * h1);
      if (Terrain.conformer.clearance(e, n) < 3.2 * l + 0.8 || Buildings.occupied(e, n) || Pinete.inBosco(e, n)) continue;
      const k = `${Math.floor(e / C)},${Math.floor(n / C)}`, L = this.tinte[specie], x = L[Math.floor(h3 * 97) % L.length];
      (celle.get(k) ?? celle.set(k, []).get(k)).push([e, Terrain.heightAt(e, n) - 0.2, -n, h1 * TAU, x, l, a]);
    }
    if (!celle.size) return;
    t.querceto = [...celle].map(([k, L]) => {
      const [i, j] = k.split(',').map(Number), P = new Float32Array(L.length * 4), T = new Uint8Array(L.length * 8);
      let y0 = Infinity, y1 = -Infinity;
      L.forEach(([e, y, z, r, c, l, a], q) => {
        P.set([e, y, z, r], q * 4);
        T.set([c.r * 255, c.g * 255, c.b * 255, 0, l * 127.5, a * 127.5, 0, 0], q * 8);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y + 8 * a);
      });
      const g = { t, e0: i * C, n0: j * C, P, T, n: L.length, lontano: false, id: this.prossimo++ };
      g.sfera = new THREE.Sphere(new THREE.Vector3((i + 0.5) * C, (y0 + y1) / 2, -(j + 0.5) * C), Math.hypot(C * 0.71 + 4, (y1 - y0) / 2));
      this.gruppi.push(g);
      this.parti[0].s.n += g.n;
      return g;
    });
  },

  /** Col riquadro scaricato se ne vanno i suoi gruppi; con l'ultimo, anche le mesh e i buffer sulla scheda. */
  svuota(t) {
    if (!t.querceto) return;
    for (const g of t.querceto) { this.gruppi.splice(this.gruppi.indexOf(g), 1); this.parti[0].s.n -= g.n; }
    t.querceto = null;
    this.lung = -1;
    if (!this.gruppi.length) for (const P of this.parti) this._via(P);
  },
  _via(P) {
    if (!P.mesh) return;
    this.group.remove(P.mesh);
    P.mesh.geometry.dispose();
    Object.assign(P, { mesh: null, cap: 0, main: 0, tot: 0 });
  },

  /** La mesh della parte con almeno `need` posti, a passi di 1 024. */
  _mesh(P, need) {
    if (P.mesh && P.cap >= need) return P.mesh;
    this._via(P);
    const cap = Math.ceil(need / 1024) * 1024, geo = new THREE.InstancedBufferGeometry();
    for (const [k, at] of Object.entries(P.geo.attributes)) geo.setAttribute(k, at);
    const ist = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), B = new THREE.InstancedInterleavedBuffer(new Uint8Array(cap * 8), 8);
    ist.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPosto', ist);
    geo.setAttribute('aTinta', new THREE.InterleavedBufferAttribute(B, 4, 0, true));
    geo.setAttribute('aMisure', new THREE.InterleavedBufferAttribute(B, 4, 4, true));
    geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.name = P.nome;
    mesh.frustumCulled = false;
    mesh.receiveShadow = false;
    mesh.customDepthMaterial = this.ombra;
    // nel passaggio delle ombre i gruppi vicini fuori vista stanno in coda, come in Istanze
    mesh.onBeforeShadow = () => { geo.instanceCount = P.tot; };
    mesh.onAfterShadow = () => { geo.instanceCount = P.main; };
    this.group.add(mesh);
    return Object.assign(P, { mesh, cap, B, ist }).mesh;
  },

  /** A ogni fotogramma, da Istanze.update: si ricopia solo se cambiano i gruppi scelti o la loro forma. */
  update(ctx, tutte = false) {
    if (!this.gruppi.length) return;
    const [out, back] = this.LONTANO[this.light ? 'light' : 'pc'], L = [[], []], coda = [], C = this.C, F = this.firma;
    let k = 0, ombra = false;
    const segna = (v) => { if (F[k] !== v) { F[k] = v; this.lung = -1; } k++; };
    for (const g of this.gruppi) {
      if (!g.t.mesh && !tutte) continue;
      const d = tutte ? 0 : Math.hypot(Math.max(g.e0 - ctx.e, 0, ctx.e - g.e0 - C), Math.max(g.n0 - ctx.n, 0, ctx.n - g.n0 - C), ctx.y - g.sfera.center.y);
      if (d > this.FINE) continue;
      g.lontano = d > (g.lontano ? back : out);
      const vista = tutte || ctx.frustum.intersectsSphere(g.sfera), R = (ctx.raggio ?? 0) + 30;
      const fa = !this.light && !tutte && !g.lontano && Math.max(g.e0 - ctx.fe, 0, ctx.fe - g.e0 - C) <= R && Math.max(g.n0 - ctx.fn, 0, ctx.fn - g.n0 - C) <= R;
      ombra ||= fa;
      if (vista) { L[g.lontano ? 1 : 0].push(g); segna(g.id * 2 + (g.lontano ? 1 : 0)); } else if (fa) coda.push(g);
    }
    segna(-1);
    for (const g of coda) segna(g.id);
    segna(ombra ? -2 : -3);
    if (k !== this.lung) this.lung = -1;
    if (this.lung !== -1) return;
    this.lung = k;
    this.parti.forEach((P, p) => {
      const tot = p ? L[1] : [...L[0], ...coda], need = tot.reduce((s, g) => s + g.n, 0);
      if (!need && !P.mesh) return;
      const mesh = need ? this._mesh(P, need) : P.mesh;
      let n = 0;
      for (const g of tot) { P.ist.array.set(g.P, n * 4); P.B.array.set(g.T, n * 8); n += g.n; }
      P.tot = n;
      P.main = L[p].reduce((s, g) => s + g.n, 0);
      mesh.geometry.instanceCount = P.main;
      mesh.visible = n > 0;
      mesh.castShadow = P.fa && ombra && n > 0;
      for (const [at, v] of [[P.ist, 4], [P.B, 8]]) { at.clearUpdateRanges(); at.addUpdateRange(0, Math.max(1, n) * v); at.needsUpdate = true; }
    });
  },
};

export { Querceto };
