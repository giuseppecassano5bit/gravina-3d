// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { CONFIG, PALETTE } from '../config.js';
import { Plane, TAU, clamp, damp, hash2, lerp, rng, smoothstep, valueNoise } from '../util.js';
import { COVER, DATA, GEO, PROSPETTI } from '../dati.js';
import { DirupoCattedrale, GOLA, Gola, PENDIO, Ravine, Relief, Terrain } from '../terreno.js';
import { TriBuilder, vertexColorMaterial, wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { Botromagno, SURF, Stadio, Tiles } from '../riquadri.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6d. DETTAGLI DEI LUOGHI D'INTERESSE
 *     Più cura dove si guarda di più: portali delle chiese con l'oculo, il
 *     portale della Chiesa del Purgatorio con gli orsi, le torri e i due
 *     scheletri distesi, cornicioni e portali dei palazzi, la Fontana della
 *     Stella accanto al ponte, parapetti ai belvederi e lanterne nelle vie
 *     attorno ai monumenti. (Cattedrale e chiese rupestri sono in 6b.)
 *     Forme stilizzate: ricordano il luogo, non ne sono un rilievo.
 *     Nessun elemento sporge sulla carreggiata (al massimo 0,3 m dal muro).
 * ═══════════════════════════════════════════════════════════════════════ */
/**
 * SAN MICHELE DELLE GROTTE (blocco N2): i punti scelti tra gli elementi reali. Il cancello e la fine della
 * terrazza sono di OSM (n898359849, w76152588); il portico, che dall'interno guarda verso il paese e il
 * campanile della Cattedrale (foto su Commons), sta nella rupe in fondo alla terrazza, verso il punto OSM
 * «San Michele» (n898361350); il ponticello è nella rete (PONTICELLO in genera_dati.py). La rupe è in
 * coordinate del portico: x verso destra guardando fuori, z verso l'esterno.
 */
const SAN_MICHELE = {
  gate: [-44.7, -119.1], end: [-59.9, -176.4], portico: [-59.2, -183.0], facing: [0.36, 0.93],
  rock: {
    left: [[-7.2, -1.2], [-6.0, -0.1], [-4.6, 0.35], [-3.6, 0.0], [-2.9, 0.15], [-2.9, -3.8], [-5.2, -4.6], [-7.6, -3.6]],
    right: [[2.9, 0.15], [3.6, 0.45], [4.4, -0.6], [5.3, -2.0], [6.0, -3.0], [6.5, -3.9], [2.9, -3.8]],
    back: [[-7.6, -3.6], [-5.2, -4.6], [-2.9, -3.8], [2.9, -3.8], [6.5, -3.9], [7.4, -5.6], [8.2, -7.6], [6.8, -9.6], [4.6, -10.8],
      [1.0, -11.9], [-2.6, -11.3], [-5.6, -10.0], [-7.4, -7.6]],
    lintel: [[-2.9, 0.35], [-1.0, 0.55], [1.2, 0.45], [2.9, 0.35], [2.9, -3.8], [-2.9, -3.8]],
    // quote delle cime sopra il suolo (la massa dietro più alta), massi e cespugli in cima: niente profilo a scatola
    tops: { left: 5.6, right: 5.0, back: 7.2, lintel: 5.8 }, opening: 3.3,
    boulders: [[0, -7, 2.2, 1.5], [-4.6, -6.6, 1.6, 1.0], [4.4, -8.2, 1.8, 1.2], [-1.8, -2.2, 1.3, 0.8]],
    bushes: [[-5.6, -1.6, 1.0], [3.9, -1.6, 0.8], [-2.2, -9.6, 1.1], [6.4, -6.0, 0.9], [1.4, -4.6, 0.7], [-6.5, -5.4, 0.9]],
  },
  /** Punto del mondo [est, nord] dalle coordinate del portico (x come in wallFrame: a destra di chi lo guarda). */
  at(x, z) {
    const f = this.facing, O = this.portico;
    return [O[0] - f[1] * x + f[0] * z, O[1] + f[0] * x + f[1] * z];
  },
  /** Sagome della rupe in coordinate del mondo (per la camera e per gli alberi). */
  roofs(y0) {
    const R = this.rock;
    return ['left', 'right', 'back'].map((k) => ({ pts: R[k].map(([x, z]) => this.at(x, z)), top: y0 + R.tops[k] + 1.5 }));
  },
};

/**
 * LA CASCATA DI SAN MICHELE (blocco N2, richiesta del committente): un filo d'acqua che dalla testa del canalone,
 * sotto il ponticello, scende sulla roccia e sui gradoni fino al torrente. Un nastro sottile che segue il terreno,
 * con le strisce di schiuma che scorrono (shader, tempo da update). Una mesh sola, poche centinaia di triangoli.
 */
const Cascata = {
  mesh: null,
  time: { value: 0 },
  build() {
    const G = PENDIO.gully, river = Ravine.river;
    // dalla testa del canalone lungo il suo asse, poi giù verso il torrente
    const pts = [];
    for (let k = 0; k <= 8; k++) pts.push([lerp(G.a[0], G.b[0], k / 8), lerp(G.a[1], G.b[1], k / 8)]);
    let [e, n] = G.b;
    for (let k = 0; k < 60; k++) {
      const q = river.query(e, n);
      if (q.d < 3) break;
      const l = Math.hypot(q.e - e, q.n - n);
      e += ((q.e - e) / l) * 2; n += ((q.n - n) / l) * 2;
      pts.push([e, n]);
    }
    const pos = [], flow = [], col = [], water = new THREE.Color('#8fbcc0');
    let u = 0, prev = null;
    const P = pts.map(([e, n]) => [e, n, Terrain.heightAt(e, n) + 0.12]);
    for (let i = 0; i < P.length; i++) {
      const [e, n, y] = P[i], j = Math.min(i + 1, P.length - 1), h = Math.max(i - 1, 0);
      let te = P[j][0] - P[h][0], tn = P[j][1] - P[h][1];
      const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
      if (prev) u += Math.hypot(e - prev[0], n - prev[1], y - prev[2]);
      const w = lerp(0.35, 0.8, i / P.length), L = [e + tn * w, y, -(n - te * w)], R = [e - tn * w, y, -(n + te * w)];
      if (i) {
        const [pL, pR, pu] = this._last;
        pos.push(...pL, ...pR, ...R, ...pL, ...R, ...L);
        flow.push(-1, pu, 1, pu, 1, u, -1, pu, 1, u, -1, u);
        for (let k = 0; k < 6; k++) col.push(water.r, water.g, water.b);
      }
      this._last = [L, R, u];
      prev = [e, n, y];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.88, roughness: 0.15, metalness: 0.05, depthWrite: false, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec2 aFlow;\nvarying vec2 vFlow;\nvoid main() {\nvFlow = aFlow;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uTime;\nvarying vec2 vFlow;\nvoid main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
  float s = fract(vFlow.y * 0.55 - uTime * 1.6 + sin(vFlow.x * 2.3 + vFlow.y * 0.9) * 0.18);
  float edge = smoothstep(0.55, 1.0, abs(vFlow.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.97, 0.95), clamp(smoothstep(0.62, 0.95, s) * 0.85 + edge * 0.4, 0.0, 1.0));`);
    };
    m.customProgramCacheKey = () => 'cascata';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'cascata';
    this.mesh.renderOrder = 2;
    return this.mesh;
  },
  update(dt) { this.time.value = (this.time.value + dt) % 1000; },
};

/**
 * CASINO DI MENINNI (blocco N4, piano approvato dal committente il 14/10/2026). Fonti: FAI (palazzo storico sulla collina
 * del Guardialto; davanti un grande giardino in discesa con altissimi pini d'Aleppo; dietro uno spazio pianeggiante con
 * altissimi cipressi e la cappella di famiglia «ben nascosta»; «tanto fatiscente quanto mistico»); Street View di ottobre
 * 2025 dalla SP201 e satellite, solo come riferimento visivo; sagome da OSM (w411138340 e i due corpi bassi).
 * Un rudere di due piani senza tetto: muri spessi di pietra annerita con le lesene, il marcapiano e il cornicione, le
 * finestre vuote da cui si vede il cielo (con la cornice e il timpanetto al primo piano), le quattro torrette tonde con la
 * cupoletta agli angoli, le stanze scoperchiate (satellite: una griglia di stanze e un vano centrale più grande) e al
 * centro un corpo più alto con le aperture vuote (Street View). Dietro, la scala coi muretti a L (satellite) sale allo
 * spazio piano dei cipressi, con la radura, l'albero secco e la cappella (nessuna foto: semplice, nel posto proposto col
 * piano). Attorno il muro di cinta di conci bianchi a gradoni coi blocchi mancanti e la copertina (`GEO.meninni.muro`,
 * indicativo), il cancello in ferro tra due pilastri, i pini d'Aleppo fitti, i rovi. Tutto nello strato dei dettagli (da
 * lontano il guscio semplice di `Tiles._building`); pini e cipressi negli strati degli alberi. Mai sulla carreggiata.
 * Coordinate locali: x lungo il lato lungo, z verso il fronte (nord-ovest, verso il giardino e la città).
 */
const Meninni = {
  ok: false,
  /** Punti del satellite (solo riferimento visivo): la radura dietro il Casino, la cappella proposta col piano, l'albero secco. */
  radura: [1586, -568], cappella: [1603, -588], secco: [1619, -563],
  /** Dentro il muro di cinta (indicativo; a sud, dove il satellite non lo mostra, chiuso a occhio tra i pini). */
  recinto: [[1462, -487], [1494, -397], [1572, -473], [1614, -499], [1656, -517], [1687, -541], [1716, -572], [1660, -625], [1570, -642], [1540, -620], [1486.5, -533.7]],
  init() {
    const b = DATA.city().find((x) => x.name === 'Casino di Meninni'), G = GEO.meninni;
    if (!b || !G) return;
    const r = Plane.orientedRect(b.rings[0]);
    let f = r.v;
    if ((G.cancello[0] - r.c[0]) * f[0] + (G.cancello[1] - r.c[1]) * f[1] < 0) f = [-f[0], -f[1]];
    Object.assign(this, { ok: true, b, c: r.c, u: r.u, f, hl: r.hl, hw: r.hw, gate: G.cancello, walls: G.muro.map((m) => DATA.pairs(m)) });
    this.bb = [r.c[0] - 95, r.c[0] + 95, r.c[1] - 95, r.c[1] + 95];
    // lo spazio piano dietro: attorno a radura, cappella e albero secco, fino a 9 m dal retro del Casino
    const P = [this.radura, this.cappella, this.secco].map(([e, n]) => this.local(e, n));
    this.back = [Math.min(...P.map((p) => p[0])) - 12, Math.max(...P.map((p) => p[0])) + 8, Math.min(...P.map((p) => p[1])) - 7, -this.hw - 9];
    this.yc = Relief.at(...r.c) + 0.6;                          // ripiano del Casino
    this.yb = Relief.at(...this.radura);                        // spazio piano dei cipressi, alla quota della radura
    this.top = this.yc + 10.5;
  },
  at(x, z) { return [this.c[0] + this.u[0] * x + this.f[0] * z, this.c[1] + this.u[1] * x + this.f[1] * z]; },
  local(e, n) { const de = e - this.c[0], dn = n - this.c[1]; return [de * this.u[0] + dn * this.u[1], de * this.f[0] + dn * this.f[1]]; },
  /**
   * Quota del terreno modellata (Terrain.sampleReal, così vie, sentiero e terreno restano d'accordo): il ripiano piano
   * del Casino e lo spazio piano dei cipressi dietro, raccordati col pendio vero. `null` lontano dal Casino.
   */
  ground(e, n, y) {
    if (!this.ok || e < this.bb[0] || e > this.bb[1] || n < this.bb[2] || n > this.bb[3]) return null;
    const [x, z] = this.local(e, n), B = this.back;
    const out = (x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
    const w1 = 1 - smoothstep(0, 8, out(-this.hl - 4, this.hl + 4, -this.hw - 2.5, this.hw + 4));
    const w2 = 1 - smoothstep(0, 10, out(B[0], B[1], B[2], B[3]));
    const w = Math.max(w1, w2);
    if (w <= 0) return null;
    return { y: lerp(y, (this.yc * w1 + this.yb * w2) / (w1 + w2), w), w };
  },
  /** Dentro il recinto del Casino: suolo più scuro di aghi e ombra, niente alberelli generici (Tiles). */
  inside(e, n) {
    return this.ok && e > 1455 && e < 1720 && n > -645 && n < -395 && Plane.contains(this.recinto, e, n);
  },
  /** Vicinanza al Casino (0–1) per i suoni e i corvi: piena entro 90 m, niente oltre 170 (in volo conta anche la quota). */
  amount(e, y, n) {
    if (!this.ok) return 0;
    const d = Math.hypot(e - this.c[0], n - this.c[1], Math.max(0, y - this.top - 20) * 0.8);
    return 1 - smoothstep(90, 170, d);
  },

  /** Da lontano (Tiles._building, versione lontana del riquadro): i quattro muri e le torrette, senza dettagli. */
  far(tb) {
    if (!this.ok) return;
    const { hl, hw, yc, top } = this, s = new THREE.Color('#5f584d');
    for (const [x, z, L, u] of [[0, hw - 0.45, 2 * hl, this.u], [0, -hw + 0.45, 2 * hl, this.u], [hl - 0.45, 0, 2 * hw, this.f], [-hl + 0.45, 0, 2 * hw, this.f]]) {
      tb.box(...this.at(x, z), yc - 1.2, L, top - yc + 1.2, 0.9, u, s);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [e, n] = this.at(sx * (hl + 0.65), sz * (hw + 0.65));
      tb.addGeometry(new THREE.CylinderGeometry(1.75, 1.75, 10.6, 6, 1, true).translate(e, yc - 1.2 + 5.3, -n), s);
    }
  },

  /** Il rudere, i corpi bassi, il muro di cinta, il cancello, gli alberi e la cappella (da Details.cityPlaces). */
  build() {
    if (!this.ok) return;
    const C = (h) => new THREE.Color(h);
    this.col = {
      stone: [C('#5c554b'), C('#655d51'), C('#544e45'), C('#6b6356'), C('#4f493f')], stain: C('#3a362f'), trim: C('#7a7263'),
      inner: [C('#7a7062'), C('#6f665a'), C('#847a6b')], earth: C('#6f604a'), rubble: [C('#8a7f6c'), C('#766c5c'), C('#9a8f7b')],
      ivy: [C('#34432a'), C('#3f5030'), C('#2d3a25')], bramble: [C('#3d4a28'), C('#4a5530'), C('#36421f'), C('#55582f')],
      dome: C('#6e675c'), hole: C('#1d1a17'), white: [C('#d6d3c9'), C('#cbc7bb'), C('#dedbd2'), C('#c2bdb0')], coping: C('#c9c5ba'),
      gap: C('#3c3833'), iron: C('#2b2826'), pine: [C('#3f5a2e'), C('#4a6334'), C('#455f30')], cypress: [C('#2c4226'), C('#334a2b'), C('#2a3d24')],
      bark: C('#5e4430'), dead: C('#7d7368'), plaster: C('#c9bda1'), plasterDark: C('#a6987a'), tiles: C('#8d5f47'), wood: C('#4a3526'),
      grass: C('#8b8a4c'),
    };
    this.casino();
    this.scala();
    this.corpi();
    this.cinta();
    this.alberi();
    this.cappellaFamiglia();
  },

  /** Muro con le aperture (in coordinate del muro: x dal centro, y quote), a fasce orizzontali: niente sopra i buchi. */
  _wall(f, L, y0, y1, th, holes, color, seed) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])].filter((y) => y >= y0 && y <= y1))].sort((a, b) => a - b);
    const c = new THREE.Color();
    for (let k = 0; k + 1 < ys.length; k++) {
      const ya = ys[k], yb = ys[k + 1];
      if (yb - ya < 0.02) continue;
      const cut = holes.filter((h) => h[2] <= ya + 1e-3 && h[3] >= yb - 1e-3).map((h) => [h[0], h[1]]).sort((a, b) => a[0] - b[0]);
      let x = -L / 2;
      const piece = (xa, xb) => {
        if (xb - xa < 0.05) return;
        const h = hash2(seed + k * 7, Math.round(xa * 10));
        c.copy(color(h)).multiplyScalar((ya < this.yc + 1.4 ? 0.84 : 0.94) + h * 0.1);   // più scuro in basso (umidità)
        f.box(xb - xa, yb - ya, th, c, (xa + xb) / 2, ya, -th / 2);
      };
      for (const [x0, x1] of cut) { piece(x, x0); x = Math.max(x, x1); }
      piece(x, L / 2);
    }
  },

  casino() {
    const tb = Tiles.builderAt(...this.c, 'dettagli'), { hl, hw, yc, top } = this, col = this.col, th = 0.9, y0 = yc - 1.2;
    const stone = (h) => col.stone[Math.floor(h * col.stone.length) % col.stone.length];
    const rnd = rng(1579);
    const faces = [
      { at: [0, hw], n: this.f, L: 2 * hl, bays: 7, door: true, attic: true },
      { at: [0, -hw], n: [-this.f[0], -this.f[1]], L: 2 * hl, bays: 7, door: true, attic: true },
      { at: [hl, 0], n: this.u, L: 2 * hw, bays: 4 },
      { at: [-hl, 0], n: [-this.u[0], -this.u[1]], L: 2 * hw, bays: 4 },
    ];
    faces.forEach((F, fi) => {
      const M = this.at(...F.at), f = wallFrame(tb, M, F.n), L = F.L, m = 1.9, bw = (L - 2 * m) / F.bays, mid = (F.bays - 1) / 2;
      const holes = [];
      for (let i = 0; i < F.bays; i++) {
        const x = -L / 2 + m + (i + 0.5) * bw;
        if (F.door && i === mid) holes.push([x - 0.95, x + 0.95, yc, yc + 3.7]);
        else holes.push([x - 0.6, x + 0.6, yc + 1.0, yc + 3.2]);
        holes.push([x - 0.65, x + 0.65, yc + 5.7, yc + 8.5]);
      }
      this._wall(f, L, y0, top, th, holes, stone, 31 * fi);
      // zoccolo, lesene, marcapiano, cornicione con qualche tratto crollato
      const door = F.door ? -L / 2 + m + (mid + 0.5) * bw : null;
      for (const [xa, xb] of door === null ? [[-L / 2, L / 2]] : [[-L / 2, door - 1.25], [door + 1.25, L / 2]]) f.box(xb - xa, 1.25, 0.18, col.stain, (xa + xb) / 2, yc - 0.65, 0.09);
      for (let k = 0; k <= F.bays; k++) f.box(0.6, 9.3, 0.2, col.trim, -L / 2 + m + k * bw, yc + 0.6, 0.1);
      f.box(L - 0.3, 0.28, 0.24, col.trim, 0, yc + 4.8, 0.12);
      const pieces = Math.max(2, Math.round(L / 2.6));
      for (let k = 0; k < pieces; k++) {
        if (hash2(fi * 13 + k, 1579) < 0.14) continue;                       // il cornicione è crollato
        const xa = -L / 2 + (k * L) / pieces, xb = xa + L / pieces;
        f.box(xb - xa + 0.02, 0.5, 0.6, col.trim, (xa + xb) / 2, top - 0.5, 0.18);
        f.box(xb - xa + 0.02, 0.2, 0.36, col.trim, (xa + xb) / 2, top - 0.75, 0.1);
      }
      // cornici delle finestre: davanzale e architrave; al primo piano gli stipiti e il timpanetto (Street View)
      for (let i = 0; i < F.bays; i++) {
        const x = -L / 2 + m + (i + 0.5) * bw;
        if (F.door && i === mid) {
          for (const s of [-1, 1]) f.box(0.32, 3.9, 0.2, col.trim, x + s * 1.1, yc - 0.1, 0.1);
          f.box(2.6, 0.45, 0.24, col.trim, x, yc + 3.7, 0.12);
          f.box(0.4, 0.55, 0.3, col.trim, x, yc + 3.65, 0.15);                // chiave
        } else {
          f.box(1.5, 0.14, 0.24, col.trim, x, yc + 0.86, 0.12);
          f.box(1.5, 0.22, 0.16, col.trim, x, yc + 3.2, 0.08);
        }
        for (const s of [-1, 1]) f.box(0.18, 3.0, 0.14, col.trim, x + s * 0.74, yc + 5.6, 0.07);
        f.box(1.75, 0.16, 0.28, col.trim, x, yc + 5.5, 0.14);
        f.box(1.75, 0.2, 0.2, col.trim, x, yc + 8.5, 0.1);
        for (const s of [-1, 1]) f.box(1.06, 0.14, 0.2, col.trim, x + s * 0.46, yc + 8.84, 0.1, -s * 0.42);
      }
      // colature scure sotto il cornicione e l'edera sui pilastri tra le finestre
      for (let k = 0; k < 3; k++) {
        const x = -L / 2 + m + Math.floor(rnd() * F.bays) * bw, h = 2 + rnd() * 3.5;
        f.box(0.5 + rnd() * 0.5, h, 0.04, col.stain, x + (rnd() - 0.5) * 0.4, top - 0.8 - h, 0.02);
      }
      for (let k = 0; k < 2 + Math.floor(rnd() * 2); k++) {
        let b = 1 + Math.floor(rnd() * (F.bays - 1));
        if (F.door && (b === mid || b === mid + 1)) b = 1;                     // mai sulla porta
        const x = -L / 2 + m + b * bw, h = 1.5 + rnd() * (rnd() < 0.35 ? 7 : 3);
        f.box(0.9 + rnd() * 0.5, h, 0.14, col.ivy[k % 3], x + (rnd() - 0.5) * 0.3, yc - 0.3, 0.1);
        for (let q = 0; q < 3; q++) {
          const s = 0.5 + rnd() * 0.7;
          f.box(s, s * (0.7 + rnd() * 0.6), 0.2, col.ivy[(k + q) % 3], x + (rnd() - 0.5) * 1.4, yc - 0.3 + h * rnd(), 0.13);
        }
      }
      // il corpo più alto al centro con le aperture vuote (Street View), sul fronte e sul retro
      if (F.attic) {
        this._wall(f, 8.6, top, top + 2.7, th, [[-2.5, -1.2, top + 0.5, top + 2.1], [1.2, 2.5, top + 0.5, top + 2.1]], stone, 97 * fi);
        f.box(8.8, 0.3, 0.3, col.trim, 0, top + 2.7, -0.3);
      }
    });
    // torrette tonde d'angolo con la cupoletta (Street View, satellite): più basse del cornicione
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [e, n] = this.at(sx * (hl + 0.65), sz * (hw + 0.65)), R = 1.75, h = yc + 8.2 - y0;
      tb.addGeometry(new THREE.CylinderGeometry(R, R * 1.06, h, 10, 1, true).translate(e, y0 + h / 2, -n), col.stone[2]);
      tb.addGeometry(new THREE.CylinderGeometry(R + 0.08, R + 0.08, 0.5, 10, 1, true).translate(e, yc + 0.1, -n), col.stain);
      tb.addGeometry(new THREE.CylinderGeometry(R + 0.22, R + 0.22, 0.32, 10).translate(e, yc + 8.36, -n), col.trim);
      tb.addGeometry(new THREE.SphereGeometry(R * 0.98, 10, 3, 0, TAU, 0, Math.PI / 2).translate(e, yc + 8.52, -n), col.dome);
      tb.addGeometry(new THREE.SphereGeometry(0.2, 5, 3).translate(e, yc + 8.52 + R, -n), col.trim);
      const [oe, on] = [this.u[0] * sx + this.f[0] * sz, this.u[1] * sx + this.f[1] * sz].map((v) => v * Math.SQRT1_2);
      for (const y of [yc + 1.8, yc + 6.1]) tb.box(e + oe * (R - 0.05), n + on * (R - 0.05), y, 0.34, 1.0, 0.14, [-on, oe], col.hole);   // feritoia
    }
    this.interno(tb);
  },

  /** Stanze scoperchiate (satellite): muri interni a pezzi, il vano centrale, terra, calcinacci e qualche albero. */
  interno(tb) {
    const { hl, hw, yc, top } = this, col = this.col, rnd = rng(1580), c = new THREE.Color();
    const zi = hw - 6.4, inn = hw - 0.9, inx = hl - 0.9;
    const seg = (x0, z0, x1, z1, gaps, full) => {
      const L = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(L / 1.5)), A = this.at(x0, z0), B = this.at(x1, z1);
      const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let q = 0; q < k; q++) {
        const t = (q + 0.5) / k, s = t * L;
        if (gaps.some((g) => Math.abs(s - g) < 0.75)) continue;            // porte tra le stanze
        const v = valueNoise(s * 0.45 + x0 * 3.1, z0 * 2.7) * 0.5 + 0.5;
        const h = full ? top - yc : v < 0.18 ? 0.5 + rnd() * 0.8 : 3 + (top - yc - 3.6) * Math.min(1, (v - 0.1) * 1.3);
        tb.box(lerp(A[0], B[0], t), lerp(A[1], B[1], t), yc - 0.6, L / k + 0.04, h + 0.6, 0.6, u,
          c.copy(col.inner[Math.floor(rnd() * 3)]).multiplyScalar(0.9 + rnd() * 0.12));
      }
    };
    for (const s of [-1, 1]) {
      const doors = [(inn - zi) / 2, inn, 2 * inn - (inn - zi) / 2];      // una porta per stanza
      seg(s * 10.3, -inn, s * 10.3, inn, doors, false);
      seg(s * 4.0, -inn, s * 4.0, inn, doors, true);
      for (const z of [-zi, zi]) {
        seg(s * inx, z, s * 10.3, z, [(inx - 10.3) / 2], false);
        seg(s * 10.3, z, s * 4.0, z, [3.15], false);
      }
    }
    // il vano centrale si alza col corpo più alto: muri fino in cima, con un'apertura per lato sopra il cornicione
    for (const s of [-1, 1]) {
      const f = wallFrame(tb, this.at(s * 4.0, 0), s > 0 ? this.u : [-this.u[0], -this.u[1]]);
      this._wall(f, 2 * inn, top, top + 2.7, 0.6, [[-1.0, 1.0, top + 0.5, top + 2.1]], () => col.inner[1], 211 + s);
    }
    // fondo di terra e calcinacci, cespugli e qualche alberello cresciuti dentro (satellite)
    const P = [[-inx, -inn], [inx, -inn], [inx, inn], [-inx, inn]].map(([x, z]) => this.at(x, z));
    tb.quad(...P.map(([e, n]) => [e, yc + 0.06, -n]), col.earth, null, [0, 1, 0]);
    for (let k = 0; k < 16; k++) {
      const x = (rnd() * 2 - 1) * (inx - 1), z = (rnd() * 2 - 1) * (inn - 1), a = rnd() * TAU, [e, n] = this.at(x, z);
      tb.box(e, n, yc - 0.2, 1 + rnd() * 2, 0.5 + rnd() * 0.7, 0.8 + rnd() * 1.4, [Math.cos(a), Math.sin(a)], col.rubble[k % 3]);
    }
    for (const [x, z] of [[-13, -5], [7.5, 6], [13, -6], [-7, 6.5], [1, -6]]) {
      const [e, n] = this.at(x, z), h = 3 + rnd() * 4;
      Details.tree(tb, e, n, h, 1.3 + rnd(), col.bark, col.ivy, Math.round(x * 31 + z), 0.8);
    }
  },

  /** Dietro: la scala coi muretti a L (satellite) che sale dal retro allo spazio piano dei cipressi. */
  scala() {
    const tb = Tiles.builderAt(...this.c, 'dettagli'), { hw, yc } = this, col = this.col, c = new THREE.Color(), run = 7.6;
    const yb = Terrain.heightAt(...this.at(0, -hw - 0.4 - run));              // in cima la scala arriva al terreno
    const N = Math.max(4, Math.ceil((yb - yc) / 0.24)), tread = run / N, rise = (yb - yc) / N, back = [-this.f[0], -this.f[1]];
    for (let k = 0; k < N; k++) {
      const [e, n] = this.at(0, -hw - 0.2 - (k + 0.5) * tread);
      tb.box(e, n, yc - 0.6, tread + 0.03, rise * (k + 1) + 0.6, 3.6, back, c.copy(col.white[k % 4]).multiplyScalar(0.86));
    }
    // i muretti: lungo la scala sui due lati, e su quello di destra anche in cima lungo il ciglio (la L)
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const z0 = -hw - 0.2 - (k * run) / 4, [e, n] = this.at(s * 2.05, z0 - run / 8), yTop = yc + rise * N * ((k + 1) / 4) + 0.75;
        tb.box(e, n, Math.min(Terrain.heightAt(e, n), yc) - 0.5, run / 4 + 0.04, yTop - Math.min(Terrain.heightAt(e, n), yc) + 0.5, 0.45, back, col.white[3]);
      }
    }
    for (let k = 0; k < 3; k++) {
      const [e, n] = this.at(2.05 + 1.0 + k * 2, -hw - run - 0.4), g = Math.min(Terrain.heightAt(e, n), yb);
      tb.box(e, n, g - 0.5, 2.04, yb + 0.75 - g + 0.5, 0.45, this.u, col.white[(k + 1) % 4]);
    }
  },

  /** I due corpi bassi sul muro di cinta (OSM w411137117, w411137478): senza tetto sul satellite, ruderi bassi. */
  corpi() {
    for (const b of DATA.city()) {
      if (b.kind !== 12 || b.name || !b.ground) continue;
      Buildings.ruin(Tiles.builderAt(...b.c, 'edifici'), b.rings[0], b.rings.slice(1), b.height, 9100 + b.index);
    }
  },

  /**
   * Muro di cinta di conci bianchi (Street View: circa 2,5 m, a gradoni dove sale, coi blocchi mancanti e la copertina),
   * a pezzi di 3 m che seguono il terreno; i conci li disegna lo shader della città. Il varco del cancello e le vie restano liberi.
   */
  cinta() {
    const col = this.col, gate = this.gate, th = 0.6, c = new THREE.Color();
    let run = 0;
    for (const line of this.walls) {
      for (let i = 0; i + 1 < line.length; i++) {
        const A = line[i], B = line[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], m = [-u[1] * th / 2, u[0] * th / 2];
        // il varco del cancello: il muro si ferma ai pilastri (2 m dal centro)
        const sg = (gate[0] - A[0]) * u[0] + (gate[1] - A[1]) * u[1], dg = Math.abs((gate[0] - A[0]) * u[1] - (gate[1] - A[1]) * u[0]);
        const spans = dg < 2 && sg > -2 && sg < L + 2 ? [[0, sg - 2.0], [sg + 2.0, L]] : [[0, L]];
        const pieces = spans.filter(([a, b]) => b - a > 0.3).flatMap(([a, b]) => {
          const k = Math.max(1, Math.round((b - a) / 3));
          return Array.from({ length: k }, (_, q) => [a + ((b - a) * q) / k, a + ((b - a) * (q + 1)) / k]);
        });
        for (const [sa, sb] of pieces) {
          const P = [A[0] + u[0] * sa, A[1] + u[1] * sa], Q = [A[0] + u[0] * sb, A[1] + u[1] * sb];
          const M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], s0 = run + sa, s1 = run + sb;
          const cl = Terrain.conformer.clearance;
          if (cl.call(Terrain.conformer, ...M) < 1.0 || cl.call(Terrain.conformer, ...P) < 0.6 || cl.call(Terrain.conformer, ...Q) < 0.6) continue;
          const h1 = hash2(Math.round(s0), 411), gp = Terrain.heightAt(...P), gq = Terrain.heightAt(...Q);
          const yb = Math.min(gp, gq) - 0.6, yt = Math.max(gp, gq) + 2.45 - (h1 < 0.1 ? 0.5 + h1 * 6 : 0);   // qualche tratto crollato
          const tb = Tiles.builderAt(...M, 'dettagli');
          c.copy(col.white[Math.floor(h1 * 4)]).multiplyScalar(0.92 + hash2(Math.round(s0), 7) * 0.08);
          for (const sd of [1, -1]) {
            const W = (p, y) => [p[0] + m[0] * sd, y, -(p[1] + m[1] * sd)], out = [m[0] * sd, 0, -m[1] * sd];
            const inf = (s) => [SURF.CONCI, s, 0.3, 0.52];
            tb.quad(W(P, yb), W(Q, yb), W(Q, yt), W(P, yt), c, [...inf(s0), ...inf(s1), ...inf(s1), ...inf(s0)], out);
            // blocchi mancanti: buchi scuri qua e là
            if (hash2(Math.round(s0) + sd, 77) < 0.35) {
              const t = 0.2 + hash2(Math.round(s0), 78) * 0.6, X = [lerp(P[0], Q[0], t), lerp(P[1], Q[1], t)], y = yt - 0.4 - hash2(Math.round(s0), 79) * 1.4;
              const a = [X[0] - u[0] * 0.26, X[1] - u[1] * 0.26], b = [X[0] + u[0] * 0.26, X[1] + u[1] * 0.26], e2 = [m[0] * sd * 0.06, m[1] * sd * 0.06];
              const V = (p, yy) => [p[0] + m[0] * sd + e2[0], yy, -(p[1] + m[1] * sd + e2[1])];
              tb.quad(V(a, y), V(b, y), V(b, y + 0.3), V(a, y + 0.3), col.gap, null, out);
            }
          }
          for (const [p, sg] of [[P, -1], [Q, 1]]) {
            const W = (sd, y) => [p[0] + m[0] * sd, y, -(p[1] + m[1] * sd)];
            tb.quad(W(1, yb), W(-1, yb), W(-1, yt), W(1, yt), c, null, [u[0] * sg, 0, -u[1] * sg]);
          }
          if (h1 >= 0.1) tb.box(M[0], M[1], yt, sb - sa + 0.03, 0.16, th + 0.16, u, col.coping);
        }
        run += L;
      }
    }
    this.cancello();
  },

  /** Il cancello in ferro tra due pilastri sul muro nord-ovest, aperto (il sentiero ci passa). */
  cancello() {
    const col = this.col, g = this.gate, tb = Tiles.builderAt(...g, 'dettagli');
    // direzione del muro al cancello: il tratto più vicino
    let best = null;
    for (const line of this.walls) for (let i = 0; i + 1 < line.length; i++) {
      const A = line[i], B = line[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const t = clamp(((g[0] - A[0]) * (B[0] - A[0]) + (g[1] - A[1]) * (B[1] - A[1])) / (L * L), 0, 1);
      const d = Math.hypot(A[0] + (B[0] - A[0]) * t - g[0], A[1] + (B[1] - A[1]) * t - g[1]);
      if (!best || d < best.d) best = { d, u: [(B[0] - A[0]) / L, (B[1] - A[1]) / L] };
    }
    const u = best.u, inward = [u[1], -u[0]];                                 // verso il Casino
    const sgn = (this.c[0] - g[0]) * inward[0] + (this.c[1] - g[1]) * inward[1] > 0 ? 1 : -1;
    const y = Terrain.heightAt(...g), wi = [inward[0] * sgn, inward[1] * sgn];
    for (const s of [-1, 1]) {
      const p = [g[0] + u[0] * s * 2.0, g[1] + u[1] * s * 2.0];
      tb.box(...p, y - 0.5, 0.8, 3.4, 0.8, u, col.white[2]);
      tb.box(...p, y + 2.9, 0.98, 0.18, 0.98, u, col.coping);
      tb.addGeometry(new THREE.SphereGeometry(0.28, 6, 4).translate(p[0], y + 3.32, -p[1]), col.white[1]);
      // l'anta tutta aperta, spinta contro il pilastro e il muro dalla parte del giardino: il passaggio resta libero
      const d = [u[0] * s, u[1] * s], h0 = [p[0] - d[0] * 0.42 + wi[0] * 0.52, p[1] - d[1] * 0.42 + wi[1] * 0.52], len = 1.45;
      const q = [h0[0] + d[0] * (len / 2), h0[1] + d[1] * (len / 2)];
      for (const yy of [0.15, 1.2, 2.25]) tb.box(...q, y + yy, len, 0.06, 0.06, d, col.iron);
      for (let k = 0; k <= 6; k++) {
        const pp = [h0[0] + d[0] * (0.06 + (k * (len - 0.06)) / 6), h0[1] + d[1] * (0.06 + (k * (len - 0.06)) / 6)];
        tb.box(...pp, y + 0.1, 0.045, 2.2 + (k === 0 ? 0.15 : 0.25 * Math.sin((k / 6) * Math.PI)), 0.045, d, col.iron);
      }
    }
  },

  /** Pini d'Aleppo fitti nel giardino davanti e a sud, cipressi altissimi dietro, l'albero secco, i rovi e l'erba secca. */
  alberi() {
    const col = this.col, rnd = rng(1581), shapes = Tiles.treeShapes(), spots = [];
    const near = (e, n, d) => spots.some((s) => Math.hypot(s[0] - e, s[1] - n) < d);
    const clear = (e, n, r) => Details.free(e, n, r) && !this._inCasino(e, n, 3);
    // giardino davanti (tra il muro nord-ovest, quello nord e il Casino) e il bosco a sud, dentro il muro di cinta
    const garden = [[1468, -486], [1494, -405], [1566, -476], [1585, -508], [1556, -546], [1540, -605], [1496, -540]];
    const gb = Plane.bbox(garden);
    for (let k = 0, got = 0; k < 900 && got < 70; k++) {
      const e = lerp(gb[0], gb[1], rnd()), n = lerp(gb[2], gb[3], rnd()), s = 2.4 + rnd() * 1.6;
      if (!Plane.contains(garden, e, n) || near(e, n, 5.2) || !clear(e, n, 2.6)) continue;
      spots.push([e, n]);
      const g = Terrain.heightAt(e, n), rot = rnd() * TAU, tone = col.pine[got % 3];
      const tbN = Tiles.builderAt(e, n, 'alberi'), tbF = Tiles.builderAt(e, n, 'alberiLontani');
      const [th, cy, cw, ch] = [s * 2.6, s * 3.0, s * 1.35, s * 0.42];          // pino a ombrello, più alto che nella Pineta
      Tiles.put(tbN, shapes.trunk, col.bark, e, g - 0.2, n, 1.4, th, 1.4, rot);
      Tiles.put(tbN, shapes.round, tone, e, g + cy, n, cw, ch, cw, rot);
      Tiles.put(tbN, shapes.round, tone, e + Math.cos(rot) * cw * 0.5, g + cy - ch * 0.5, n + Math.sin(rot) * cw * 0.5, cw * 0.6, ch * 0.8, cw * 0.6, rot);
      if (got % 2 === 0) Tiles.put(tbF, shapes.round, tone, e, g + cy, n, cw, ch, cw, rot);
      got++;
    }
    // cipressi altissimi attorno allo spazio piano, più fitti attorno alla cappella (che resta «ben nascosta»)
    const [rx, rz] = this.local(...this.radura), [cx, cz] = this.local(...this.cappella);
    const cyp = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU + 0.3;
      cyp.push(this.at(cx + Math.cos(a) * 9.5, cz + Math.sin(a) * 8.5));
    }
    const B = this.back;
    for (let k = 0; k < 16; k++) cyp.push(this.at(lerp(B[0] + 2, B[1] - 2, rnd()), lerp(B[2] + 2, B[3] + 3, rnd())));
    for (const [e, n] of cyp) {
      if (near(e, n, 3.2) || !clear(e, n, 1.6) || Math.hypot(...this.local(e, n).map((v, i) => v - [rx, rz][i])) < 9) continue;
      spots.push([e, n]);
      const g = Terrain.heightAt(e, n), h = 15 + rnd() * 6, r = 1.0 + rnd() * 0.35, tone = col.cypress[spots.length % 3];
      const tbN = Tiles.builderAt(e, n, 'alberi');
      Tiles.put(tbN, shapes.trunk, col.bark, e, g - 0.2, n, 1.2, 1.6, 1.2, 0);
      tbN.addGeometry(new THREE.ConeGeometry(r, h, 6).translate(e, g + 1.2 + h / 2, -n), tone);
      tbN.addGeometry(new THREE.ConeGeometry(r * 1.15, h * 0.35, 6).translate(e, g + 1.4 + h * 0.18, -n), tone);
      Tiles.builderAt(e, n, 'alberiLontani').addGeometry(new THREE.ConeGeometry(r, h, 4).translate(e, g + 1.2 + h / 2, -n), tone);
    }
    // l'albero secco coi rami nudi (satellite)
    {
      const [e, n] = this.secco, g = Terrain.heightAt(e, n), tb = Tiles.builderAt(e, n, 'alberi');
      tb.addGeometry(new THREE.CylinderGeometry(0.22, 0.38, 7, 5).translate(e, g + 3.4, -n), col.dead);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + rnd() * 0.6, tilt = 0.55 + rnd() * 0.5, len = 2.4 + rnd() * 2.6, y = g + 3.8 + rnd() * 3;
        const br = new THREE.CylinderGeometry(0.05, 0.13, len, 4).translate(0, len / 2, 0).rotateZ(-tilt).rotateY(a);
        tb.addGeometry(br.translate(e, y, -n), col.dead);
      }
    }
    // rovi alla base del Casino e lungo il muro di cinta, erba secca sulla scarpata verso la SP201
    const bramble = (e, n, s, k) => {
      if (!Details.free(e, n, s + 0.5) || this._inCasino(e, n, 0.3)) return;
      const tb = Tiles.builderAt(e, n, 'dettagli'), g = Terrain.heightAt(e, n);
      Tiles.put(tb, shapes.round, col.bramble[k % 4], e, g + s * 0.35, n, s, s * 0.6, s * 0.85, k);
    };
    for (let k = 0; k < 26; k++) {
      const side = Math.floor(rnd() * 4), t = rnd() * 2 - 1, d = 1.0 + rnd() * 1.8;
      const [x, z] = side < 2 ? [t * this.hl, (side ? 1 : -1) * (this.hw + d)] : [(side === 2 ? 1 : -1) * (this.hl + d), t * this.hw];
      bramble(...this.at(x, z), 0.7 + rnd() * 0.8, k);
    }
    for (const line of this.walls) for (let i = 0; i + 1 < line.length; i++) {
      const A = line[i], B = line[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      for (let s = 2; s < L; s += 7 + rnd() * 8) {
        const t = s / L, side = rnd() < 0.5 ? 1 : -1, off = 1.1 + rnd() * 1.6;
        const e = lerp(A[0], B[0], t) - ((B[1] - A[1]) / L) * off * side, n = lerp(A[1], B[1], t) + ((B[0] - A[0]) / L) * off * side;
        bramble(e, n, 0.6 + rnd() * 0.9, Math.round(s));
      }
    }
    // la radura: un tappeto d'erba più verde attorno alla goccia della figurina
    {
      const [e0, n0] = this.radura, tb = Tiles.builderAt(e0, n0, 'dettagli');
      for (let k = 0; k < 10; k++) {
        const a = rnd() * TAU, r = rnd() * 7, e = e0 + Math.cos(a) * r, n = n0 + Math.sin(a) * r;
        if (!Details.free(e, n, 0.8)) continue;
        Tiles.put(tb, shapes.round, k % 2 ? col.grass : col.ivy[1], e, Terrain.heightAt(e, n) + 0.02, n, 1.2 + rnd(), 0.07, 1.0 + rnd(), a);
      }
    }
  },

  /** Dentro la sagoma del Casino (più `pad` m), torrette comprese. */
  _inCasino(e, n, pad) {
    const [x, z] = this.local(e, n);
    return Math.abs(x) < this.hl + 1.2 + pad && Math.abs(z) < this.hw + 1.2 + pad;
  },

  /**
   * La cappella di famiglia, «ben nascosta» tra i cipressi (FAI). Nessuna foto: piccola, a capanna, intonaco consunto,
   * la porta e la croce, girata verso la radura e il Casino; nel posto proposto col piano (spazio piano a sud-est).
   */
  cappellaFamiglia() {
    const col = this.col, [e, n] = this.cappella, tb = Tiles.builderAt(e, n, 'dettagli');
    const [x0, z0] = this.local(e, n), [rx, rz] = this.local(...this.radura), a = Math.atan2(rz - z0, rx - x0);
    const fx = Math.cos(a), fz = Math.sin(a), fw = [this.u[0] * fx + this.f[0] * fz, this.u[1] * fx + this.f[1] * fz];   // verso la radura
    const W = 4.6, D = 6.4, H = 4.2, y = Math.min(Terrain.heightAt(e, n), this.yb + 0.2);
    const side = [-fw[1], fw[0]];
    tb.box(e, n, y - 0.6, D, H + 0.6, W, fw, col.plaster);
    // intonaco consunto: chiazze più scure e la pietra che si vede sotto
    const rnd = rng(1582);
    for (let k = 0; k < 6; k++) {
      const s = rnd() < 0.5 ? 1 : -1, along = (rnd() - 0.5) * (D - 1.4), h = 0.6 + rnd() * 1.4;
      tb.box(e + fw[0] * along + side[0] * s * (W / 2 + 0.01), n + fw[1] * along + side[1] * s * (W / 2 + 0.01), y + rnd() * (H - h), 0.8 + rnd() * 1.4, h, 0.04, fw, col.plasterDark);
    }
    const frame = wallFrame(tb, [e + fw[0] * (D / 2), n + fw[1] * (D / 2)], fw);
    frame.box(1.5, 2.6, 0.12, col.wood, 0, y, 0.06);                          // la porta
    for (const s of [-1, 1]) frame.box(0.28, 2.9, 0.2, col.plasterDark, s * 0.9, y, 0.1);
    frame.box(2.1, 0.32, 0.22, col.plasterDark, 0, y + 2.85, 0.11);
    frame.add(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 10).rotateX(Math.PI / 2), col.hole, 0, y + 3.65, 0.06);   // oculo
    // tetto a capanna di coppi col frontone, e la croce di pietra in cima
    const rise = 1.6, P = (al, sd, yy) => [e + fw[0] * al + side[0] * sd, yy, -(n + fw[1] * al + side[1] * sd)];
    const yt = y + H, hd = D / 2 + 0.3, hs = W / 2 + 0.35;
    tb.quad(P(-hd, -hs, yt), P(hd, -hs, yt), P(hd, 0, yt + rise), P(-hd, 0, yt + rise), col.tiles, null, [-side[0], 1, side[1]]);
    tb.quad(P(hd, hs, yt), P(-hd, hs, yt), P(-hd, 0, yt + rise), P(hd, 0, yt + rise), col.tiles, null, [side[0], 1, -side[1]]);
    for (const s of [-1, 1]) tb.tri(P(s * (D / 2), -W / 2, yt), P(s * (D / 2), W / 2, yt), P(s * (D / 2), 0, yt + rise - 0.1), col.plaster, null, [fw[0] * s, 0, -fw[1] * s]);
    frame.box(0.16, 1.1, 0.16, col.white[2], 0, yt + rise - 0.1, -0.1);
    frame.box(0.62, 0.15, 0.16, col.white[2], 0, yt + rise + 0.62, -0.1);
  },
};

/**
 * CORVI DEL CASINO DI MENINNI (blocco N4, sì del committente): qualche forma scura che gira sopra il rudere battendo le ali
 * e planando. Una mesh sola (una draw call), visibile solo vicino al Casino; le ali le muove la CPU (poche centinaia di vertici).
 */
const Corvi = {
  mesh: null, birds: [],
  build() {
    if (!Meninni.ok) return null;
    const N = 7, base = this.shape(), per = base.length / 3;
    const pos = new Float32Array(N * base.length);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    const m = new THREE.MeshLambertMaterial({ color: '#1c1a1e', flatShading: true, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'corvi';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const rnd = rng(1583);
    for (let k = 0; k < N; k++) {
      this.birds.push({ r: 14 + rnd() * 26, w: (rnd() < 0.5 ? 1 : -1) * (0.28 + rnd() * 0.14), a: rnd() * TAU, h: 6 + rnd() * 14,
        bob: rnd() * TAU, flap: rnd() * TAU, glide: rnd() * 6, s: 0.85 + rnd() * 0.3, off: [(rnd() - 0.5) * 16, (rnd() - 0.5) * 16] });
    }
    Object.assign(this, { base, per, t: 0 });
    return this.mesh;
  },
  /** Un corvo: corpo a fuso, testa col becco, coda a ventaglio e due ali a due pezzi (x a destra, y in alto, z avanti). */
  shape() {
    const v = [];
    const T = (a, b, c) => v.push(...a, ...b, ...c);
    const nose = [0, 0.02, 0.42], tail = [0, 0.03, -0.32], top = [0, 0.1, 0.02], bot = [0, -0.08, 0.02], L = [-0.09, 0, 0.02], R = [0.09, 0, 0.02];
    T(nose, top, R); T(nose, L, top); T(nose, R, bot); T(nose, bot, L); T(tail, R, top); T(tail, top, L); T(tail, bot, R); T(tail, L, bot);
    T([-0.04, 0.03, -0.3], [0.04, 0.03, -0.3], [0.13, 0.02, -0.6]); T([-0.04, 0.03, -0.3], [0.13, 0.02, -0.6], [-0.13, 0.02, -0.6]);
    for (const s of [-1, 1]) {
      // ala interna e punta: i vertici con |x| > 0,3 sono la punta (si muovono di più)
      T([s * 0.07, 0.02, 0.14], [s * 0.07, 0.02, -0.12], [s * 0.34, 0.02, 0.1]);
      T([s * 0.07, 0.02, -0.12], [s * 0.34, 0.02, -0.14], [s * 0.34, 0.02, 0.1]);
      T([s * 0.34, 0.02, 0.1], [s * 0.34, 0.02, -0.14], [s * 0.62, 0.02, -0.1]);
    }
    return Float32Array.from(v);
  },
  /** A ogni fotogramma: visibili solo vicino al Casino (e dentro la vista), giri larghi sopra il rudere. */
  update(dt, camera) {
    if (!this.mesh) return;
    const [ce, cn] = Meninni.c, d = Math.hypot(camera.position.x - ce, -camera.position.z - cn);
    this.mesh.visible = d < 330;
    if (!this.mesh.visible) return;
    this.t += dt;
    const P = this.mesh.geometry.attributes.position, A = P.array, B = this.base, y0 = Meninni.top;
    this.birds.forEach((b, k) => {
      b.a += b.w * dt * (10 / b.r) * 2.2;
      b.glide -= dt;
      if (b.glide < -3 - (k % 3)) b.glide = 2 + ((k * 1.7) % 4);                // alterna battito e planata
      const flapping = b.glide < 0, ph = (b.flap += dt * (flapping ? 11 : 0));
      const wing = flapping ? Math.sin(ph) : 0.18;
      const e = ce + b.off[0] + Math.cos(b.a) * b.r, n = cn + b.off[1] + Math.sin(b.a) * b.r;
      const y = y0 + b.h + Math.sin(this.t * 0.4 + b.bob) * 2.5;
      // verso di volo (tangente) e inclinazione in virata
      const te = -Math.sin(b.a) * Math.sign(b.w), tn = Math.cos(b.a) * Math.sign(b.w), bank = -0.35 * Math.sign(b.w);
      const fx = te, fz = -tn, rx = -fz, rz = fx, s = b.s * 1.6;
      const cb = Math.cos(bank), sb = Math.sin(bank);
      for (let i = 0; i < this.per; i++) {
        let x = B[i * 3], yy = B[i * 3 + 1], z = B[i * 3 + 2];
        const ax = Math.abs(x);
        if (ax > 0.08) yy += wing * (ax > 0.3 ? 0.1 + (ax - 0.3) * 0.75 : (ax - 0.07) * 0.38);
        const xr = x * cb - yy * sb, yr = x * sb + yy * cb;                      // virata attorno all'asse del corpo
        const o = (k * this.per + i) * 3;
        A[o] = e + (rx * xr + fx * z) * s; A[o + 1] = y + yr * s; A[o + 2] = -n + (rz * xr + fz * z) * s;
      }
    });
    P.needsUpdate = true;
  },
};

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

/**
 * CAPOTENDA (blocco N5, piano approvato dal committente il 14/10/2026): la gola è in GOLA e Gola (sezione 4), i laghetti nel
 * nastro del torrente (World.buildRiver). Qui, nello strato dei dettagli (solo da vicino, dopo «Parti» con Tiles.later): i
 * sassi del guado (OSM w578916735, ford=stepping_stones); la passerella di legno col corrimano (sul satellite a zoom 20 è il
 * sentiero OSM a zig-zag) e la bancata con le bocche delle cave di salnitro e le grate (foto di utenti del 2020 e del 2022;
 * non sono in OSM: posizione indicativa); la grotta del Padre Eterno al punto OSM n4491972089; muretti a secco (indicativi,
 * dal satellite) e la rovina OSM n13243527101; i filari della vigna di Botromagno (GEO.capotenda.vigna: nord-sud ogni
 * 2,5 m, a spalliera); cespugli sulle pareti della gola. Niente sulle vie e sui sentieri.
 */
const Capotenda = {
  BB: [-840, -360, 700, 1330],
  PASSERELLA: [-728, -664, 866, 902], CAVE: [-694, -644, 867, 895], GROTTA: [-622, 873], ROVINA: [-621, 966],
  MURETTI: [
    [[-640, 958], [-631, 979], [-612, 984], [-600, 978]], [[-633, 955], [-627, 944], [-611, 940]],
    [[-706, 948], [-690, 952], [-688, 963], [-704, 961], [-706, 948]], [[-694, 990], [-676, 992], [-674, 1002], [-692, 1000]],
    [[-660, 915], [-648, 920], [-640, 932]],
  ],
  count: { sassi: 0, passerella: 0, cave: 0, muretti: 0, filari: 0, cespugli: 0 },
  build() {
    const C = (...h) => h.map((x) => new THREE.Color(x));
    this.col = {
      stone: C('#d3ccb8', '#c2baa3', '#dcd5c2', '#b9b098'), rock: C('#e2dccd', '#d4ccb8', '#cbc2ab', '#dbd4c2'), damp: C('#b0a68d')[0],
      hole: C('#2b241d')[0], iron: C('#3b3630')[0], wood: C('#9a7a55', '#8a6c4a', '#a5855e'), rail: C('#7d6243')[0],
      leaf: C('#5d7a30', '#68852f', '#56722c'), trunk: C('#6d5a43')[0], dry: C('#a49a7a', '#b3a988', '#988e70'), shrub: C('#5b6b35', '#677a3c', '#4f6230'),
    };
    for (const f of ['guado', 'passerella', 'cave', 'grotta', 'muretti', 'vigna', 'verde']) this[f]();
  },
  _tb(e, n, layer = 'dettagli') { return Tiles.builderAt(e, n, layer); },
  _free(e, n, gap) { return Terrain.conformer.clearance(e, n) > gap; },
  /** Fuori dal passaggio di ogni via e sentiero (come simula: mezza larghezza − 0,2 m), con `m` di margine. */
  _off(e, n, m = 0.15) { const c = Details.net.closestSample(e, n); return !c || c.d > c.edge.width / 2 - 0.2 + m; },

  /** I sassi del guado, uno ogni 1,1 m dove il sentiero passa sull'acqua (edge.wet), con la cima alla quota del sentiero. */
  guado() {
    const edge = Details.net.edges.find((x) => x.wet), r = rng(5309);
    if (!edge) return;
    const S = edge.samples, P = [];
    for (let i = 0; i <= edge.count; i++) if (edge.wet[i]) P.push(i);
    const k = Math.max(2, Math.round(((P.length - 1) * edge.step) / 1.1) + 1);
    for (let j = 0; j < k; j++) {
      const f = P[0] + (j / (k - 1)) * (P[P.length - 1] - P[0]), i = Math.min(Math.floor(f), edge.count - 1), t = f - i;
      const at = (o) => lerp(S[i * 3 + o], S[i * 3 + 3 + o], t), x = at(0) + (r() - 0.5) * 0.2, z = at(2) + (r() - 0.5) * 0.2, rad = 0.4 + r() * 0.1;
      const g = new THREE.CylinderGeometry(rad * 0.95, rad * 1.1, 0.8, 7).rotateY(r() * TAU).scale(1.15, 1, 0.85).translate(x, at(1) - 0.4, z);
      this._tb(x, -z).addGeometry(g, this.col.stone[Math.floor(r() * 4)]);
      this.count.sassi++;
    }
  },

  /** I campioni dei sentieri di Capotenda dentro il rettangolo bb, a pezzi contigui: [[x, y, z, edge], …]. */
  _runs(bb) {
    const out = [];
    for (const edge of Details.net.edges) {
      if (!edge.walk || edge.turn || !/Capotenda/.test(edge.name)) continue;
      const S = edge.samples;
      let cur = null;
      for (let i = 0; i <= edge.count; i++) {
        const e = S[i * 3], n = -S[i * 3 + 2];
        if (e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3]) (cur ??= (out.push([]), out[out.length - 1])).push([e, S[i * 3 + 1], S[i * 3 + 2], edge]);
        else cur = null;
      }
    }
    return out.filter((r) => r.length > 1);
  },

  /** La passerella: assi di traverso sul sentiero (agli incroci resta la terra) e il corrimano fuori dal passaggio. */
  passerella() {
    const c = new THREE.Color();
    for (const run of this._runs(this.PASSERELLA)) {
      let along = 0, post = 0;
      for (let k = 0; k + 1 < run.length; k++) {
        const [x0, y0, z0, edge] = run[k], [x1, y1, z1] = run[k + 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l;
        const tb = this._tb(x0, -z0), V = (x, y, z, s) => [x - uz * s, y + 0.12, z + ux * s];
        c.copy(this.col.wood[Math.floor(along / 0.7) % 3]);
        if (![edge.a, edge.b].some((N) => N.edges.length > 2 && Math.hypot(N.e - x0, N.n + z0) < 2.6)) tb.quad(V(x0, y0, z0, 1.15), V(x0, y0, z0, -1.15), V(x1, y1, z1, -1.15), V(x1, y1, z1, 1.15), c, null, [0, 1, 0]);
        along += l;
        this.count.passerella += 2;
        if (along - post < 2) continue;
        post = along;
        for (const s of [1.35, -1.35]) {                                               // paletto e tratto fino al paletto di prima
          const [px, , pz] = V(x1, 0, z1, s), [qx, , qz] = V(x0, 0, z0, s), g = Terrain.heightAt(px, -pz), lo = Math.min(g, y1) - 0.1, top = Math.max(g, y1) + 1;
          if (!this._off(px, -pz)) continue;
          tb.box(px, -pz, lo, 0.11, top - lo, 0.11, [ux, -uz], this.col.rail);
          const L = Math.hypot(px - qx, pz - qz);
          if (L > 0.3 && L < 3.2 && [0, 0.25, 0.5, 0.75].every((t) => this._off(lerp(qx, px, t), -lerp(qz, pz, t))))
            tb.box((px + qx) / 2, -(pz + qz) / 2, (top + Math.max(Terrain.heightAt(qx, -qz), y0) + 1) / 2 - 0.05, L, 0.08, 0.09, [(px - qx) / L, -(pz - qz) / L], this.col.rail);
          this.count.passerella++;
        }
      }
    }
  },

  /** Lastrone di roccia: fronte da F0 a F1 ([est, nord], base y0, cima ya e yb), profondo `dep` verso `nrm`, spigoli mossi. */
  _slab(tb, F0, F1, nrm, dep, y0, ya, yb, color, r) {
    const j = () => (r() - 0.5) * 0.5, P = (F, k, y) => [F[0] + nrm[0] * k + j(), y, -(F[1] + nrm[1] * k) + j()];
    const A = P(F0, 0, y0), B = P(F1, 0, y0), A1 = P(F0, 0, ya), B1 = P(F1, 0, yb), C = P(F1, dep, y0), D = P(F0, dep, y0), C1 = P(F1, dep, yb + j() * 2), D1 = P(F0, dep, ya + j() * 2);
    tb.quad(A, B, B1, A1, color, null, [-nrm[0], 0, nrm[1]]);
    tb.quad(A1, B1, C1, D1, color, null, [0, 1, 0]);
    tb.quad(B, C, C1, B1, color, null, [F1[0] - F0[0], 0, F0[1] - F1[1]]);
    tb.quad(D, A, A1, D1, color, null, [F0[0] - F1[0], 0, F1[1] - F0[1]]);
    tb.quad(C, D, D1, C1, color, null, [nrm[0], 0, -nrm[1]]);
  },

  /**
   * La bancata delle cave di salnitro, a 3,4 m dal sentiero dal lato lontano dalla gola: zoccolo umido con le bocche
   * rettangolari, cengia sporgente, cima mossa (foto del 2020); due bocche con la grata di ferro alta (foto del 2022).
   */
  cave() {
    const run = this._runs(this.CAVE).sort((a, b) => b.length - a.length)[0], r = rng(4417), col = this.col, c = new THREE.Color();
    if (!run) return;
    const front = [];
    let along = 0, last = -1e9, side = 0;
    for (let i = 1; i < run.length; i++) {
      along += Math.hypot(run[i][0] - run[i - 1][0], run[i][2] - run[i - 1][2]);
      if (along - last < 3 && i < run.length - 1) continue;
      last = along;
      const [x, y, z] = run[i], a = run[Math.max(0, i - 3)], b = run[Math.min(run.length - 1, i + 3)], te = b[0] - a[0], tn = a[2] - b[2], tl = Math.hypot(te, tn) || 1;
      side ||= Ravine.side(x - tn / tl * 8, -z + te / tl * 8).d > Ravine.side(x + tn / tl * 8, -z - te / tl * 8).d ? 1 : -1;
      const nrm = [(-tn / tl) * side, (te / tl) * side];
      front.push({ F: [x + nrm[0] * 3.4, -z + nrm[1] * 3.4], nrm, y });
    }
    for (let k = 0; k + 1 < front.length; k++) {
      const { F: F0, y: ya } = front[k], { F: F1, y: yb } = front[k + 1];
      if (!this._free(...F0, 1.4) || !this._free(...F1, 1.4)) continue;
      const nrm = [(front[k].nrm[0] + front[k + 1].nrm[0]) / 2, (front[k].nrm[1] + front[k + 1].nrm[1]) / 2], tb = this._tb(...F0);
      const sh = (F, d) => [F[0] + nrm[0] * d, F[1] + nrm[1] * d], g = Math.min(Terrain.heightAt(...F0), Terrain.heightAt(...F1), ya, yb) - 0.7;
      const h = Math.max(5.6, Terrain.heightAt(...sh(F0, 5)) - g + 1.4, Terrain.heightAt(...sh(F1, 5)) - g + 1.4);
      this._slab(tb, F0, F1, nrm, 4.5, g, g + 3.6 + r() * 0.3, g + 3.6 + r() * 0.3, c.copy(col.rock[k % 4]).lerp(col.damp, 0.4), r);
      this._slab(tb, sh(F0, -0.7), sh(F1, -0.7), nrm, 4.6, g + 3.5, g + 4.5 + r() * 0.3, g + 4.5 + r() * 0.3, col.rock[(k + 1) % 4], r);
      this._slab(tb, sh(F0, 0.5), sh(F1, 0.5), nrm, 4, g + 4.4, g + h + (r() - 0.5) * 1.4, g + h + (r() - 0.5) * 1.4, col.rock[(k + 3) % 4], r);
      const kind = [1, 0, 0, 2, 0, 1, 0, 3, 0, 0, 1, 0][k % 12];                           // 1 bocca, 2 bocca larga, 3 alta; 2 e 3 con la grata
      if (!kind) continue;
      const L = Math.hypot(F1[0] - F0[0], F1[1] - F0[1]), u = [(F1[0] - F0[0]) / L, (F1[1] - F0[1]) / L], M = sh([(F0[0] + F1[0]) / 2, (F0[1] + F1[1]) / 2], -0.04);
      const bw = Math.min(L - 0.6, [0, 1.1, 2.4, 1.5][kind]), bh = [0, 1.8, 2.6, 2.9][kind], b0 = g + 0.7;
      const Q = (s, hh, o = 0) => [M[0] + u[0] * s - nrm[0] * o, b0 + hh, -(M[1] + u[1] * s - nrm[1] * o)];
      tb.quad(Q(-bw / 2, 0), Q(bw / 2, 0), Q(bw / 2, bh), Q(-bw / 2, bh), col.hole, null, [-nrm[0], 0, nrm[1]]);
      if (kind > 1) {
        for (let q = 0; q <= 6; q++) { const p = Q(-bw / 2 + (q * bw) / 6, 0, 0.1); tb.box(p[0], -p[2], b0, 0.05, bh, 0.05, u, col.iron); }
        for (const hh of [0.15, bh / 2, bh - 0.1]) { const p = Q(0, 0, 0.1); tb.box(p[0], -p[2], b0 + hh, bw, 0.06, 0.05, u, col.iron); }
      }
      this.count.cave++;
    }
  },

  /** La grotta del Padre Eterno: uno sperone di roccia col fronte verso il torrente e la bocca ad arco. */
  grotta() {
    const [e0, n0] = this.GROTTA, q = Ravine.side(e0, n0), d = Math.hypot(q.e - e0, q.n - n0) || 1, r = rng(2208);
    const ne = (q.e - e0) / d, nn = (q.n - n0) / d, u = [-nn, ne], fe = e0 + ne * 1.5, fn = n0 + nn * 1.5;   // [ne, nn]: verso il torrente
    const gf = Terrain.heightAt(fe + ne * 0.8, fn + nn * 0.8), tb = this._tb(e0, n0), top = Math.max(Terrain.heightAt(e0 - ne * 4, n0 - nn * 4) + 0.3, gf + 4.6);
    const F = (s) => [fe + u[0] * s, fn + u[1] * s];
    this._slab(tb, F(-4), F(-1), [-ne, -nn], 5, gf - 1.5, top - 0.8, top, GOLA.pal[1], r);
    this._slab(tb, F(-1.3), F(1.3), [-ne, -nn], 5, gf - 1.5, top, top + 0.3, GOLA.pal[3], r);
    this._slab(tb, F(1), F(3.8), [-ne, -nn], 5, gf - 1.5, top + 0.2, top - 1.1, GOLA.pal[2], r);
    const arch = new THREE.Shape();
    arch.moveTo(-1.1, 0); arch.lineTo(1.1, 0); arch.lineTo(1.1, 1.5); arch.absarc(0, 1.5, 1.1, 0, Math.PI, false); arch.lineTo(-1.1, 0);
    const g = new THREE.ShapeGeometry(arch, 4).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0], 0, -u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(ne, 0, -nn)));
    tb.addGeometry(g.translate(fe + ne * 0.05, gf + 0.2, -(fn + nn * 0.05)), this.col.hole);
  },

  /** Muretti a secco (0,8–1,1 m, con le brecce) e la rovina: un ricovero di 5 × 4 m senza tetto, coi muri crollati a tratti. */
  muretti() {
    const r = rng(8821), c = new THREE.Color();
    const wall = (A, B, step, hmin, hvar, gap, th) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], m = Math.max(1, Math.round(L / step)), l = L / m + 0.06;
      for (let j = 0; j < m; j++) {
        const e = lerp(A[0], B[0], (j + 0.5) / m), n = lerp(A[1], B[1], (j + 0.5) / m), h = hmin + r() * hvar;
        if (r() < gap || [-0.5, 0, 0.5].some((t) => !this._free(e + u[0] * l * t, n + u[1] * l * t, 1.0))) continue;
        const g = Math.min(Terrain.heightAt(e - u[0] * l / 2, n - u[1] * l / 2), Terrain.heightAt(e + u[0] * l / 2, n + u[1] * l / 2)) - 0.3;
        this._tb(e, n).box(e, n, g, l, h + 0.3, th, u, c.copy(this.col.dry[Math.floor(r() * 3)]));
        this.count.muretti++;
      }
    };
    for (const line of this.MURETTI) for (let k = 0; k + 1 < line.length; k++) wall(line[k], line[k + 1], 2.6, 0.75, 0.35, 0.12, 0.7);
    const [e0, n0] = this.ROVINA, R = [[-2.5, -2], [2.5, -2], [2.5, 2], [-2.5, 2]].map(([x, y]) => [e0 + 0.8 * x - 0.6 * y, n0 + 0.6 * x + 0.8 * y]);
    R.forEach((A, k) => wall(A, R[(k + 1) % 4], 1.25, 0.6, 1.7, 0.15, 0.6));
  },

  /** I filari della vigna: siepi verdi a spalliera nord-sud ogni 2,5 m, coi ceppi scuri sotto, a tratti di 12 m. */
  vigna() {
    const P = GEO.capotenda?.vigna?.length ? DATA.pairs(GEO.capotenda.vigna) : null;
    if (!P) return;
    const [a, b] = Plane.bbox(P), col = this.col;
    for (let x = Math.ceil((a + 1.25) / 2.5) * 2.5, row = 0; x < b; x += 2.5, row++) {
      const ys = [];                                                                   // dove il filare entra ed esce dal poligono
      P.forEach(([e0, n0], i) => { const [e1, n1] = P[(i + 1) % P.length]; if ((e0 <= x) !== (e1 <= x)) ys.push(n0 + ((x - e0) / (e1 - e0)) * (n1 - n0)); });
      ys.sort((p, q) => p - q);
      for (let k = 0; k + 1 < ys.length; k += 2) {
        const n0 = ys[k] + 1.2, n1 = ys[k + 1] - 1.2, m = Math.max(1, Math.round((n1 - n0) / 12)), C = col.leaf[row % 3];
        if (n1 - n0 < 3) continue;
        for (let j = 0; j < m; j++) {
          const na = lerp(n0, n1, j / m), nb = lerp(n0, n1, (j + 1) / m), ga = Terrain.heightAt(x, na), gb = Terrain.heightAt(x, nb), tb = this._tb(x, (na + nb) / 2);
          const V = (s, n, h, w) => [x + s * w, (n === na ? ga : gb) + h, -n];
          for (const s of [1, -1]) {
            tb.quad(V(s, na, -0.1, 0.11), V(s, nb, -0.1, 0.11), V(s, nb, 0.55, 0.22), V(s, na, 0.55, 0.22), col.trunk, null, [s, 0, 0]);
            tb.quad(V(s, na, 0.55, 0.22), V(s, nb, 0.55, 0.22), V(s, nb, 1.4, 0.3), V(s, na, 1.4, 0.3), C, null, [s, 0, 0]);
          }
          tb.quad(V(1, na, 1.4, 0.3), V(1, nb, 1.4, 0.3), V(-1, nb, 1.4, 0.3), V(-1, na, 1.4, 0.3), C, null, [0, 1, 0]);
          for (const [n, last, o] of [[na, j === 0, 1], [nb, j === m - 1, -1]]) if (last) tb.quad(V(1, n, -0.1, 0.3), V(-1, n, -0.1, 0.3), V(-1, n, 1.4, 0.3), V(1, n, 1.4, 0.3), C, null, [0, 0, o]);
        }
        this.count.filari++;
      }
    }
  },

  /** Cespugli sulle pareti della gola, lontano dai sentieri. */
  verde() {
    const round = Tiles.treeShapes().round, r = rng(6143), [a, b, c, d] = GOLA.box;
    for (let k = 0; k < 160; k++) {
      const e = lerp(a, b, r()), n = lerp(c, d, r()), q = Ravine.bed(e, n), s = 0.7 + r() * 0.8, rot = r() * TAU;
      if (q.d < 4 || q.d > GOLA.wall + 6 || Gola.weight(q.s) < 0.3 || !this._free(e, n, 2.2) || Gola.path(e, n) < 3) continue;
      Tiles.put(this._tb(e, n, 'alberi'), round, this.col.shrub[k % 3], e, Terrain.heightAt(e, n) + 0.35 * s, n, 1.3 * s, 0.9 * s, 1.3 * s, rot);
      this.count.cespugli++;
    }
  },
};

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

/**
 * SPORTLAND (blocco N5b, piano approvato dal committente il 14/10/2026): il centro sportivo di fronte al Casino di Meninni,
 * riconoscibile ma senza scritte, insegne o cartelloni (decisione del committente: niente pubblicità). Dai dati OSM i campi
 * (w1158532125–27 calcetto, w1158532124 tennis) col fondo, le righe, le porte e la rete; le reti alte e le torri faro (satellite
 * e Street View di ottobre 2025); il cancello verde tra i pilastri con l'arco, senza la scritta, e i muretti sulla SP201; il
 * piazzale sterrato chiaro davanti ai campi, dove gira il mezzo (via Guardialto Alto). Gli edifici (pizzeria a due piani,
 * tettoie, palestra) sono quelli della città coi piani veri (tools/genera_dati.py, SPORTLAND_EDIFICI).
 */
const Sportland = {
  ok: false,
  BB: [1390, 1640, -920, -720],
  /** Cancello (tra i pilastri, verso il bivio della SP201) e piazzale sterrato: indicativi, da Street View e satellite. */
  GATE: [1597, -749], GATE_DIR: [0.98, -0.2],
  PIAZZALE: Plane.dbl([[1590, -744], [1606, -751], [1613, -768], [1586, -795], [1577, -822], [1549, -836], [1527, -816], [1540, -790], [1572, -777]]),
  count: { campi: 0, pali: 0 },
  init() {
    const G = GEO.sportland;
    if (!G?.campi?.length) return;
    this.campi = G.campi.map(([k, ...flat]) => ({ k, r: Plane.orientedRect(DATA.pairs(flat)) }));
    this.ok = true;
  },
  /** Il piazzale sterrato (colore del suolo in Tiles._groundColor). */
  gravel(e, n) { return this.ok && e > 1520 && e < 1620 && n > -840 && n < -750 && Plane.contains(this.PIAZZALE, e, n); },

  build() {
    if (!this.ok) return;
    const C = (h) => new THREE.Color(h);
    this.col = {
      turf: C('#4e8a3a'), turf2: C('#5a9846'), clay: C('#b8573b'), clay2: C('#a24c35'), line: C('#f2f0e6'), skirt: C('#9c9480'),
      post: C('#2e4a36'), wire: C('#3a5a44'), white: C('#ecebe4'), lamp: C('#f6f2dc'), pole: C('#8f9497'), net: C('#2a2a28'),
      green: C('#2f5a3c'), pillar: C('#e6dfcd'), tufo: C('#d2c3a0'), stone: C('#c9bfa8'),
    };
    for (const c of this.campi) this.campo(c);
    this.cancello();
  },

  /** Un campo: piano livellato col fondo a strisce, le righe, le porte (o la rete del tennis), la recinzione e le torri faro. */
  campo({ k, r }) {
    let { c, u, v, hl, hw } = r;
    if (hw > hl) [u, v, hl, hw] = [v, u, hw, hl];
    const tb = Tiles.builderAt(...c, 'dettagli'), col = this.col;
    const P = (x, z) => [c[0] + u[0] * x + v[0] * z, c[1] + u[1] * x + v[1] * z];
    const gs = [];
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) gs.push(Terrain.heightAt(...P((i * hl) / 2, j * hw)));
    const y = Math.max(...gs) + 0.06, low = Math.min(...gs) - 0.3;
    const V = (x, z, h = y) => { const [e, n] = P(x, z); return [e, h, -n]; };
    const tennis = k === 2, A = tennis ? col.clay : col.turf, B = tennis ? col.clay2 : col.turf2;
    const nx = Math.max(2, Math.round(hl / 2.5));
    for (let i = 0; i < nx; i++) {                                              // fondo a strisce (erba sintetica) o terra rossa
      const xa = -hl + (2 * hl * i) / nx, xb = -hl + (2 * hl * (i + 1)) / nx;
      tb.quad(V(xa, -hw), V(xb, -hw), V(xb, hw), V(xa, hw), tennis ? (i === 0 || i === nx - 1 ? B : A) : i % 2 ? A : B, null, [0, 1, 0]);
    }
    for (const [x0, z0, x1, z1] of [[-hl, -hw, hl, -hw], [hl, -hw, hl, hw], [hl, hw, -hl, hw], [-hl, hw, -hl, -hw]]) {   // fianchi fino a terra
      tb.quad(V(x0, z0, low), V(x1, z1, low), V(x1, z1), V(x0, z0), col.skirt, null, null);
    }
    const line = (x0, z0, x1, z1, w = 0.1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), a = (-(z1 - z0) / L) * w / 2, b = ((x1 - x0) / L) * w / 2;
      tb.quad(V(x0 + a, z0 + b, y + 0.015), V(x1 + a, z1 + b, y + 0.015), V(x1 - a, z1 - b, y + 0.015), V(x0 - a, z0 - b, y + 0.015), col.line, null, [0, 1, 0]);
    };
    const arc = (cx, r0, a0, a1, m) => { for (let q = 0; q < m; q++) { const s = a0 + ((a1 - a0) * q) / m, t = a0 + ((a1 - a0) * (q + 1)) / m; line(cx + Math.cos(s) * r0, Math.sin(s) * r0, cx + Math.cos(t) * r0, Math.sin(t) * r0); } };
    const fr = wallFrame(tb, c, u);                                             // x di traverso (lungo v), z lungo il campo
    if (tennis) {
      const L = Math.min(11.9, hl - 1.5), W = Math.min(5.5, hw - 0.8), w = Math.min(4.1, W);
      for (const s of [-1, 1]) { line(-L, s * W, L, s * W); line(-L, s * w, L, s * w); line(s * L, -W, s * L, W); line(s * 6.4, -w, s * 6.4, w); }
      line(-6.4, 0, 6.4, 0);
      for (const s of [-1, 1]) fr.box(0.1, 1.07, 0.1, col.post, s * (W + 0.9), y, 0);
      fr.box(2 * W + 1.8, 0.88, 0.04, col.net, 0, y + 0.03, 0);
      fr.box(2 * W + 1.8, 0.07, 0.07, col.white, 0, y + 0.91, 0);
    } else {
      const L = hl - 0.6, W = hw - 0.6, R = Math.min(6, W - 1);
      for (const s of [-1, 1]) { line(-L, s * W, L, s * W); line(s * L, -W, s * L, W); arc(s * L, R, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? 1.5 * Math.PI : Math.PI / 2, 8); }
      line(0, -W, 0, W);
      arc(0, Math.min(3, W / 2), 0, TAU, 14);
      for (const s of [-1, 1]) {                                                // porte da calcetto, bianche, con la rete dietro
        const g = wallFrame(tb, P(s * L, 0), [-u[0] * s, -u[1] * s]);
        for (const x of [-1.5, 1.5]) { g.box(0.1, 2, 0.1, col.white, x, y, 0); g.box(0.06, 0.06, 1.1, col.white, x, y + 1.95, -0.55, 0); }
        g.box(3.1, 0.1, 0.1, col.white, 0, y + 1.95, 0);
        g.box(3.1, 1.95, 0.03, col.net, 0, y, -1.1);
      }
    }
    // la recinzione alta: pali ogni 3 m, tre correnti e i fili della rete; le torri faro agli angoli
    const H = tennis ? 3.6 : 4.5, ox = hl + 0.6, oz = hw + 0.6;
    for (const [x0, z0, x1, z1] of [[-ox, -oz, ox, -oz], [ox, -oz, ox, oz], [ox, oz, -ox, oz], [-ox, oz, -ox, -oz]]) {
      const L = Math.hypot(x1 - x0, z1 - z0), m = Math.max(1, Math.round(L / 3)), d = [(x1 - x0) / L, (z1 - z0) / L];
      const D = [u[0] * d[0] + v[0] * d[1], u[1] * d[0] + v[1] * d[1]];
      for (let i = 0; i <= m; i++) {
        const [e, n] = P(x0 + d[0] * L * (i / m), z0 + d[1] * L * (i / m));
        if (!Capotenda._off(e, n, 0.6) || Terrain.conformer.clearance(e, n) < 0.8) continue;
        tb.box(e, n, Terrain.heightAt(e, n) - 0.2, 0.09, H + 0.2, 0.09, D, col.post);
        this.count.pali++;
      }
      const [e, n] = P((x0 + x1) / 2, (z0 + z1) / 2);
      if (!Capotenda._off(e, n, 0.6)) continue;
      for (let q = 1; q <= 7; q++) tb.box(e, n, y + q * (H / 7) - 0.02, L, 0.03, 0.03, D, q % 3 ? col.wire : col.post);
    }
    if (!tennis) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [e, n] = P(sx * (ox + 0.5), sz * (oz + 0.5)), g = Terrain.heightAt(e, n);
      if (!Capotenda._off(e, n, 1)) continue;
      tb.box(e, n, g - 0.2, 0.24, 9.4, 0.24, u, col.pole);
      const L = wallFrame(tb, [e, n], [-(u[0] * sx + v[0] * sz) * Math.SQRT1_2, -(u[1] * sx + v[1] * sz) * Math.SQRT1_2]);
      L.box(1.3, 0.55, 0.3, col.pole, 0, g + 9.0, 0.05, 0);
      L.box(1.15, 0.42, 0.04, col.lamp, 0, g + 9.06, 0.22);
    }
    this.count.campi++;
  },

  /** Il cancello verde tra i pilastri con l'arco di ferro (senza la scritta) e i muretti ai lati (Street View). */
  cancello() {
    const [e, n] = this.GATE, tb = Tiles.builderAt(e, n, 'dettagli'), col = this.col, g = Terrain.heightAt(e, n);
    const fr = wallFrame(tb, this.GATE, this.GATE_DIR);
    for (const s of [-1, 1]) {
      fr.box(0.7, 2.8, 0.7, col.pillar, s * 2.6, g - 0.2, 0);
      fr.box(0.85, 0.18, 0.85, col.pillar, s * 2.6, g + 2.6, 0);
      fr.box(2.2, 1.9, 0.06, col.green, s * 1.15, g + 0.05, 0);              // ante chiuse
      for (let q = 0; q < 6; q++) fr.box(0.05, 1.9, 0.1, col.green, s * (0.2 + q * 0.38), g + 0.05, 0.02);
      fr.box(5.5, 1.3, 0.5, s < 0 ? col.stone : col.tufo, s * 5.9, g - 0.3, -0.1);   // muretti ai lati
    }
    fr.add(new THREE.TorusGeometry(2.6, 0.09, 3, 12, Math.PI).scale(1, 0.32, 1), col.green, 0, g + 2.75, 0);   // l'arco, senza scritta
    fr.add(new THREE.TorusGeometry(2.6, 0.06, 3, 12, Math.PI).scale(1, 0.22, 1), col.green, 0, g + 2.75, 0);
  },
};

/**
 * VILLETTE DEL LICEO TARANTINO (blocco N4b, piano approvato dal committente il 14/10/2026): tutto il triangolo tra Via
 * Eugenio Montale, Via Salvatore Quasimodo e Via Carlo Bertocchi (nomi OSM; il poeta è Carlo Betocchi). Le 16 sagome
 * (tipo 13 di GEO.city) sono schiere di villette e palazzine di 3–5 livelli: piani contati su Street View (maggio e
 * ottobre 2025, tabella LIVELLI della pipeline), tetti visti sul satellite (GEO.villette.case: unità diverse, coppi,
 * pannelli, attico). Ogni sagoma si divide in unità lungo il lato lungo (8–9 m nella fila di Via Palazzeschi, 6 m sotto
 * Piazza Digiesi); ogni unità ha il suo intonaco (bianco, crema, beige, giallino), lo zoccolo, il tetto alla sua quota
 * (segue il pendio), i balconi con la soletta e la ringhiera, la terrazza col parapetto vero o il tetto a falde in coppi
 * col colmo di traverso. Finestre, persiane, tapparelle, porte-finestre, pluviali e sbarre li disegna lo shader della
 * città (SURF.VILLETTA, SURF.RINGHIERA): zero triangoli. Attorno, nello strato dei dettagli (solo da vicino), i
 * giardinetti con l'erba, il muretto con la ringhiera e il cancello tra i pilastri verso la via, le siepi, qualche
 * albero; nelle quattro piazzette OSM cedri e pini alti, siepi di bordo e panchine (Street View, Piazza Concordia).
 */
const Villette = {
  PIANO: 3.0, PARAPETTO: 1.0,
  walls: ['#f1ede5', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#e6cdb4', '#d5dbc3', '#f4efe2', '#e9d9bd'],
  terraces: ['#b9b4aa', '#aaa49a', '#c3b9a7', '#a39383'],
  tiles: ['#b55a3d', '#a9533a', '#c0694a', '#b0603f'],
  count: { villette: 0, unita: 0, balconi: 0, giardini: 0, alberi: 0 },
  piazze: [],

  palettes: {
    villette: ['#f1ede5', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#e6cdb4', '#d5dbc3', '#f4efe2', '#e9d9bd'],
    centro_moderno: ['#f2eee6', '#ebe1c9', '#e3d4b6', '#f0e2b3', '#dfdad3', '#e7cfb7', '#d7dcc5', '#f5f0e4', '#eadabe', '#e4dbce', '#ded5c5', '#efe0cb'],
    centro_storico: ['#f4efe2', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#ebd8b3', '#dfc17b', '#ede7da', '#ded5c4', '#d5dbc3'],
    nord_est: ['#f0ece4', '#e9dfc6', '#ded4b5', '#ebe1be', '#dad7d0', '#e4cbaf', '#d2dac0', '#f1ebd8', '#e6d5b7', '#dfd5c8'],
    sud_ovest: ['#f1ede5', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#e6cdb4', '#d5dbc3', '#f4efe2', '#e9d9bd', '#e0d8cc'],
    pip: ['#c8c6c0', '#b8b5ae', '#cfc8ba', '#dedad2', '#d2cbbe', '#bbb5aa', '#a9a49c', '#c2beb4'],
    agro: ['#fbf8f2', '#f4efe6', '#ede5d4', '#ded4be', '#cebfa5', '#d9c5a5', '#ebe0c7', '#e5dac8'],
  },

  activeZones: new Set(['villette', 'centro_moderno', 'centro_storico', 'nord_est', 'sud_ovest', 'pip', 'agro']),

  zone(b) {
    if (b.kind === 13) return 'villette';
    const c = b.c ?? Plane.centroid(b.rings[0]);
    const e = c[0], n = c[1];
    if (b.isOld || (e > -160 && e < 330 && n > -170 && n < 340 && (b.kind === 0 || b.kind === 4))) return 'centro_storico';
    if (e > 2040 && e < 2760 && n > 300 && n < 1260) return 'pip';
    if (e < -100 || (e > 1000 && n < -350) || n > 1500 || (e > 1600 && n < 200) || e > 2760) return 'agro';
    if (e >= 150 && e <= 550 && n >= 120 && n <= 650) return 'centro_moderno';
    if (n > 550 || (e > 550 && n > 0)) return 'nord_est';
    return 'sud_ovest';
  },

  shouldPrepare(b) {
    if (b.kind === 13) return true;
    if (b.kind === 1 || b.kind === 7 || b.kind === 11 || b.kind === 12 || b.facade) return false;
    if (b.name === 'Scuola media Santomasi') return false;
    const z = this.zone(b);
    return this.activeZones.has(z);
  },

  config(b) {
    const z = this.zone(b);
    const h = b.height ?? 9;
    const pal = this.palettes[z] ?? this.walls;
    let unita = 8.0, coppiProb = 0.0, pannelliProb = 0.45, atticoProb = 0.0, balcProb = 0.85, garageProb = 0.35;
    let railTypes = [0, 0, 1, 1, 2, 3, 4];
    if (z === 'villette') {
      unita = 8.0;
    } else if (z === 'centro_storico') {
      unita = h > 10 ? 9.0 : 7.0;
      coppiProb = 0.75;
      pannelliProb = 0.08;
      atticoProb = 0.0;
      balcProb = 0.70;
      railTypes = [0, 0, 0, 0, 4, 4];
    } else if (z === 'pip') {
      unita = 18.0;
      coppiProb = 0.0;
      pannelliProb = 0.70;
      atticoProb = 0.0;
      balcProb = 0.15;
      railTypes = [0, 0, 0];
    } else if (z === 'agro') {
      unita = 10.0;
      coppiProb = 0.90;
      pannelliProb = 0.10;
      atticoProb = 0.0;
      balcProb = 0.40;
      railTypes = [0, 0, 4];
    } else {
      unita = h >= 18 ? 14.0 : h >= 12 ? 11.5 : 9.0;
      coppiProb = h <= 7 ? 0.25 : 0.05;
      pannelliProb = 0.50;
      atticoProb = h >= 12 ? 0.40 : 0.0;
      balcProb = 0.88;
      garageProb = h >= 7 ? 0.45 : 0.2;
    }
    return { z, unita, pal, coppiProb, pannelliProb, atticoProb, balcProb, garageProb, railTypes };
  },

  /** Riga di GEO.villette.case dell'edificio (indice in GEO.city): larghezza delle unità e unità diverse. */
  _row(index) {
    this._table ??= new Map((GEO.villette?.case ?? []).map(([k, unita, righe]) => [k, { unita, righe }]));
    return this._table.get(index) ?? { unita: 8, righe: [] };
  },

  /**
   * Da Tiles.placeBuildings: le unità della schiera (strisce di traverso al lato lungo), ognuna col tetto sopra il suo
   * terreno più alto; b.top diventa il più alto (col colmo dei coppi).
   */
  prepare(b) {
    const isVil = b.kind === 13;
    const cfg = this.config(b);
    const row = isVil ? this._row(b.index) : null;
    const unitaWidth = isVil ? row.unita : cfg.unita;
    const outer = b.rings[0], rect = Plane.orientedRect(outer), { c, u } = rect;
    const S = ([e, n]) => (e - c[0]) * u[0] + (n - c[1]) * u[1];
    const s0 = Math.min(...outer.map(S)), s1 = Math.max(...outer.map(S));
    const K = Math.max(1, Math.round((s1 - s0) / unitaWidth));
    const units = [];
    const bHoles = b.rings.slice(1);
    for (let k = 0; k < K; k++) {
      const a = lerp(s0, s1, k / K), z = lerp(s0, s1, (k + 1) / K);
      let poly = outer;
      if (k > 0) poly = Plane.clipHalfPlane(poly, (p) => S(p) - a);
      if (k < K - 1) poly = Plane.clipHalfPlane(poly, (p) => z - S(p));
      poly = poly.filter((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05; });
      if (poly.length < 3 || Math.abs(Plane.signedArea(poly)) < 3) { units.push(null); continue; }
      if (Plane.signedArea(poly) < 0) poly = [...poly].reverse();          // antiorario visto dall'alto

      const uHoles = [];
      for (const H of bHoles) {
        let hp = H;
        if (k > 0) hp = Plane.clipHalfPlane(hp, (p) => S(p) - a);
        if (k < K - 1) hp = Plane.clipHalfPlane(hp, (p) => z - S(p));
        hp = hp.filter((p, i) => { const q = hp[(i + 1) % hp.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05; });
        if (hp.length >= 3 && Math.abs(Plane.signedArea(hp)) >= 3) {
          if (Plane.signedArea(hp) > 0) hp = [...hp].reverse();
          uHoles.push(hp);
        }
      }

      const g = poly.map(([e, n]) => Terrain.heightAt(e, n)), seed = hash2((b.index ?? 0) * 37 + k, 911);
      let height = b.height, code = 0;
      if (isVil) {
        for (const [e, n, h, cd] of row.righe) if (Plane.contains(poly, e, n)) { if (h) height = h; code |= cd; }
      }
      const [uCe, uCn] = Plane.centroid(poly);
      const inSightCone = uCe > -55 && uCe < 20 && uCn > 10 && uCn < 310;
      const h3 = (i) => hash2((b.index ?? 0) * 53 + k * 7 + i, 313);
      const coppi = inSightCone ? false : (isVil ? ((code & 1) !== 0) : (h3(15) < cfg.coppiProb));
      const pannelli = isVil ? ((code & 2) !== 0) : (!coppi && !inSightCone && h3(16) < cfg.pannelliProb);
      const attico = isVil ? ((code & 4) !== 0) : (!coppi && !inSightCone && h3(17) < cfg.atticoProb);
      const gMax = Math.max(...g);
      const top = gMax + height - (coppi ? this.PARAPETTO - 0.3 : 0);
      const wallColor = new THREE.Color(cfg.pal[Math.floor(h3(1) * cfg.pal.length)]);
      const rail = cfg.railTypes[Math.floor(h3(2) * cfg.railTypes.length)];
      units.push({
        k, a, z, poly, holes: uHoles, g, gMax, top, coppi, pannelli, attico, seed,
        rise: coppi ? Math.min(1.8, (z - a) * 0.28) : 0,
        wall: wallColor,
        rail,
        tapp: h3(3) < 0.55,
        stone: h3(4) < 0.4,
        bands: h3(5) < 0.5,
        garage: h3(6) < cfg.garageProb,
        balc: h3(7) < cfg.balcProb,
        hedge: h3(8) < 0.6,
        tree: h3(9),
      });
    }
    b.vil = { S, u, v: rect.v, c, K, units };
    b.hasGardens = (cfg.z !== 'pip');
    let top = -Infinity;
    for (const un of units) if (un) top = Math.max(top, un.top + un.rise);
    b.top = top;
    if (isVil) this.count.villette++;
    this.count.unita += units.filter(Boolean).length;
  },

  /** Lato P→Q di un'unità sul taglio con la vicina: −1 o +1 (verso la vicina), 0 se è un muro esterno. */
  _cut(V, un, P, Q) {
    const on = (s) => Math.abs(V.S(P) - s) < 1e-4 && Math.abs(V.S(Q) - s) < 1e-4;
    if (un.k > 0 && V.units[un.k - 1] && on(un.a)) return -1;
    if (un.k < V.K - 1 && V.units[un.k + 1] && on(un.z)) return 1;
    return 0;
  },

  /** Il punto P sta sul confine con un'altra unità (lì scende il pluviale). */
  _onCut(V, un, P) {
    return (un.k > 0 && Math.abs(V.S(P) - un.a) < 1e-4) || (un.k < V.K - 1 && Math.abs(V.S(P) - un.z) < 1e-4);
  },

  /**
   * Da Tiles._building: muri delle unità (SURF.VILLETTA), salti tra unità di altezza diversa, balconi, terrazze col
   * parapetto, pannelli, torrini e attico, o i coppi. Da lontano (`far`) solo muri e tetti.
   */
  building(tb, b, far) {
    const V = b.vil;
    if (!V) return;
    const col = new THREE.Color(), base = b.base, P3 = (p, y) => [p[0], y, -p[1]];
    for (const un of V.units) {
      if (!un) continue;
      const { poly, g, top } = un, n = poly.length, par = un.coppi ? 0 : this.PARAPETTO, roofY = top - par;
      for (let i = 0; i < n; i++) {
        const P = poly[i], Q = poly[(i + 1) % n], gp = g[i], gq = g[(i + 1) % n];
        const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (L < 0.05) continue;
        const ox = (Q[1] - P[1]) / L, on = -(Q[0] - P[0]) / L, side = this._cut(V, un, P, Q);
        col.copy(un.wall).multiplyScalar(0.97 + hash2(b.index ?? 0, i + un.k * 17) * 0.04);
        const nb = side ? V.units[un.k + side] : null;
        if (nb) {
          // sul taglio: il salto verso la vicina più bassa (senza zoccolo né balconi)
          if (nb.top + nb.rise * 0.5 < top - 0.25) {
            const y0 = nb.top - 0.05, nbr = this._bays(L), kx = this._kx(0, true, false), w = this._wc(un, false, true);
            const info = [kx, y0 - 9, top, w, kx, y0 - 9, top, w + nbr, kx, y0 - 9, top, w + nbr, kx, y0 - 9, top, w];
            tb.quad(P3(P, y0), P3(Q, y0), P3(Q, top), P3(P, top), col, info, [ox, 0, -on]);
          }
        } else {
          // muro esterno: finestre per campata (circa 3 m), balconi sui lati lunghi
          const nbays = this._bays(L), gm = Math.max(gp, gq);
          const long = V.K === 1 || L >= 5.5 || Math.abs(((Q[0] - P[0]) * V.u[0] + (Q[1] - P[1]) * V.u[1]) / L) > 0.6;
          let nBalc = 0;
          for (let f = 0; f < 12; f++) { if (roofY - (f + 1) * this.PIANO >= gm + 2.0) nBalc++; else break; }
          const withBalc = un.balc && long && L >= 3.4 && nBalc > 0;
          const kx = this._kx(withBalc ? nBalc : 0, false, un.garage && long);
          const w = this._wc(un, this._onCut(V, un, P), false);
          const info = [kx, gp, top, w, kx, gq, top, w + nbays, kx, gq, top, w + nbays, kx, gp, top, w];
          tb.quad(P3(P, base), P3(Q, base), P3(Q, top), P3(P, top), col, info, [ox, 0, -on]);
          if (!far && withBalc) this._balconies(tb, b, un, P, Q, L, [ox, on], roofY, nBalc, col);
        }
        if (!far && !un.coppi) {
          // parapetto: la faccia interna (verso la terrazza), anche sui tagli: tra due terrazze alla stessa quota fa il muretto
          const inner = new THREE.Color().copy(un.wall).multiplyScalar(0.9);
          tb.quad(P3(Q, roofY), P3(P, roofY), P3(P, top), P3(Q, top), inner, null, [-ox, 0, on]);
        }
      }
      // buchi cortile interni
      if (un.holes && un.holes.length > 0) {
        for (const hPoly of un.holes) {
          const hn = hPoly.length;
          for (let i = 0; i < hn; i++) {
            const P = hPoly[i], Q = hPoly[(i + 1) % hn], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
            if (L < 0.05) continue;
            const ox = -(Q[1] - P[1]) / L, on = (Q[0] - P[0]) / L;
            col.copy(un.wall).multiplyScalar(0.95);
            const nbays = this._bays(L);
            const kx = this._kx(0, true, false), w = this._wc(un, false, true);
            const info = [kx, base, top, w, kx, base, top, w + nbays, kx, base, top, w + nbays, kx, base, top, w];
            tb.quad(P3(P, base), P3(Q, base), P3(Q, top), P3(P, top), col, info, [ox, 0, -on]);
            if (!far && !un.coppi) {
              const inner = new THREE.Color().copy(un.wall).multiplyScalar(0.9);
              tb.quad(P3(Q, roofY), P3(P, roofY), P3(P, top), P3(Q, top), inner, null, [-ox, 0, on]);
            }
          }
        }
      }
      if (un.coppi) {
        const mid = (un.a + un.z) / 2, cc = [V.c[0] + V.u[0] * mid, V.c[1] + V.u[1] * mid];
        Buildings.gableOnFootprint(tb, poly, { c: cc, u: V.v, v: V.u, hl: 1, hw: (un.z - un.a) / 2 }, top, un.rise,
          col.set(this.tiles[Math.floor(un.seed * this.tiles.length)]), new THREE.Color().copy(un.wall).multiplyScalar(0.95));
        continue;
      }
      // terrazza
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([e, nn]) => new THREE.Vector2(e, nn)), (un.holes || []).map((h) => h.map(([e, nn]) => new THREE.Vector2(e, nn))));
      const allPts = [poly, ...(un.holes || [])].flat();
      col.set(this.terraces[Math.floor(un.seed * 7) % this.terraces.length]).multiplyScalar(0.97 + un.seed * 0.05);
      for (const [x, y, z] of tris) tb.tri(P3(allPts[x], roofY + 0.02), P3(allPts[y], roofY + 0.02), P3(allPts[z], roofY + 0.02), col, null, [0, 1, 0]);
      if (!far) this._roofThings(tb, b, un, roofY);
    }
  },

  /** Numero di campate di un muro lungo L (circa 3 m l'una, almeno una). */
  _bays(L) { return Math.max(1, Math.round(L / 3)); },
  /** aInfo.x dei muri: 17 più il codice (balconi per piano dal tetto, niente zoccolo, garage al piano terra). */
  _kx(nBalc, noZoc, garage) { return 16.55 + (Math.min(nBalc, 7) + (noZoc ? 8 : 0) + (garage ? 16 : 0)) * 0.028; },
  /** Codice dei muri in aInfo.w (× 1000): fasce, tapparelle, pluviale all'inizio, parapetto, zoccolo di pietra. */
  _wc(un, pluv, step) { return 1000 * ((un.bands ? 1 : 0) + (un.tapp ? 2 : 0) + (pluv && !step ? 4 : 0) + (un.coppi ? 0 : 8) + (un.stone ? 16 : 0)); },

  /**
   * Balconi lungo il muro P→Q (normale `o` verso l'esterno): soletta chiara e ringhiera (SURF.RINGHIERA: sbarre, vetro o
   * muratura), uno per piano dal tetto in giù finché il piano sta 2 m sopra il terreno; fuori dalle vie e dalle altre case.
   */
  _balconies(tb, b, un, P, Q, L, o, roofY, nBalc, wall) {
    const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], m0 = 0.35, m1 = L - 0.35;
    let D = 1.2;
    const at = (s, d) => [P[0] + t[0] * s + o[0] * d, P[1] + t[1] * s + o[1] * d];
    const ok = (d) => [m0, (m0 + m1) / 2, m1].every((s) => { const p = at(s, d); return Terrain.conformer.clearance(...p) > 0.5 && !Buildings.occupied(...p); });
    if (!ok(D)) D = 0.7;
    if (!ok(D)) return;
    const slab = new THREE.Color('#e7e3da').multiplyScalar(0.96 + un.seed * 0.05), y3 = (p, y) => [p[0], y, -p[1]];
    for (let f = 0; f < nBalc; f++) {
      const y = roofY - (f + 1) * this.PIANO, A = at(m0, 0), B = at(m1, 0), C = at(m1, D), Dd = at(m0, D);
      // soletta: sopra, sotto, davanti e i due fianchi (contro il muro niente)
      tb.quad(y3(A, y), y3(B, y), y3(C, y), y3(Dd, y), slab, null, [0, 1, 0]);
      tb.quad(y3(A, y - 0.18), y3(Dd, y - 0.18), y3(C, y - 0.18), y3(B, y - 0.18), slab, null, [0, -1, 0]);
      tb.quad(y3(Dd, y - 0.18), y3(C, y - 0.18), y3(C, y), y3(Dd, y), slab, null, [o[0], 0, -o[1]]);
      tb.quad(y3(A, y - 0.18), y3(Dd, y - 0.18), y3(Dd, y), y3(A, y), slab, null, [-t[0], 0, t[1]]);
      tb.quad(y3(C, y - 0.18), y3(B, y - 0.18), y3(B, y), y3(C, y), slab, null, [t[0], 0, -t[1]]);
      // ringhiera: davanti e sui fianchi, alta 1 m
      const Cr = at(m1, D - 0.04), Dr = at(m0, D - 0.04), Lr = m1 - m0, h = 1.0, r = un.rail;
      const I = (s0, s1) => [18, s0, 0, r, 18, s1, 0, r, 18, s1, 1, r, 18, s0, 1, r];
      tb.quad(y3(Dr, y), y3(Cr, y), y3(Cr, y + h), y3(Dr, y + h), wall, I(0, Lr), [o[0], 0, -o[1]]);
      tb.quad(y3(A, y), y3(Dr, y), y3(Dr, y + h), y3(A, y + h), wall, I(0, D), [-t[0], 0, t[1]]);
      tb.quad(y3(Cr, y), y3(B, y), y3(B, y + h), y3(Cr, y + h), wall, I(0, D), [t[0], 0, -t[1]]);
      this.count.balconi++;
    }
  },

  /** Sulla terrazza: i pannelli solari (dove il satellite li mostra), l'attico arretrato, qualche torrino delle scale. */
  _roofThings(tb, b, un, roofY) {
    const r = Plane.orientedRect(un.poly), { c, u, v, hl, hw } = r;
    const inside = (x, z) => Plane.contains(un.poly, c[0] + u[0] * x + v[0] * z, c[1] + u[1] * x + v[1] * z);
    if (un.attico) {
      const ax = hl * 0.62, az = hw * 0.55, ah = 2.8;
      const pts = [[-ax, -az], [ax, -az], [ax, az], [-ax, az]].map(([x, z]) => [c[0] + u[0] * x + v[0] * z, c[1] + u[1] * x + v[1] * z]);
      const kx = this._kx(0, true, false), w = this._wc(un, false, true) - 8000, top = roofY + ah;
      for (let i = 0; i < 4; i++) {
        const P = pts[i], Q = pts[(i + 1) % 4], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]), nb = this._bays(L);
        const ox = (Q[1] - P[1]) / L, on = -(Q[0] - P[0]) / L;
        tb.quad([P[0], roofY, -P[1]], [Q[0], roofY, -Q[1]], [Q[0], top, -Q[1]], [P[0], top, -P[1]], un.wall,
          [kx, roofY - 9, top + 0.2, w, kx, roofY - 9, top + 0.2, w + nb, kx, roofY - 9, top + 0.2, w + nb, kx, roofY - 9, top + 0.2, w], [ox, 0, -on]);
      }
      const roof = new THREE.Color(this.terraces[1]);
      tb.quad([pts[0][0], top, -pts[0][1]], [pts[1][0], top, -pts[1][1]], [pts[2][0], top, -pts[2][1]], [pts[3][0], top, -pts[3][1]], roof, null, [0, 1, 0]);
    }
    if (un.pannelli) {
      // file di pannelli inclinati verso sud: l'asse della terrazza più vicino al nord-sud fa da passo tra le file
      const panel = new THREE.Color('#2c3852'), back = new THREE.Color('#8f949a');
      const ns = Math.abs(u[1]) > Math.abs(v[1]), A = ns ? u : v, B = ns ? v : u, ha = ns ? hl : hw, hb = ns ? hw : hl;
      const sg = A[1] < 0 ? 1 : -1, S = [A[0] * sg, A[1] * sg];                // verso sud
      const pt = (x, z) => [c[0] + B[0] * x + S[0] * z, c[1] + B[1] * x + S[1] * z];
      const ins = (x, z) => Plane.contains(un.poly, ...pt(x, z));
      const W = hb - 0.8;
      for (let z = -ha + 0.8; z + 1.0 <= ha - 0.6; z += 1.9) {
        if (W < 0.8 || !ins(-W, z) || !ins(W, z) || !ins(-W, z + 1.0) || !ins(W, z + 1.0)) continue;
        const p = (x, zz, y) => { const q = pt(x, zz); return [q[0], roofY + y, -q[1]]; };
        tb.quad(p(-W, z, 0.75), p(-W, z + 1.0, 0.25), p(W, z + 1.0, 0.25), p(W, z, 0.75), panel, null, [S[0] * 0.4, 0.9, -S[1] * 0.4]);
        tb.quad(p(-W, z, 0.75), p(W, z, 0.75), p(W, z, 0.1), p(-W, z, 0.1), back, null, [-S[0], 0, S[1]]);
      }
    } else if (!un.attico && un.seed > 0.55 && Math.abs(Plane.signedArea(un.poly)) > 45 && inside(0, 0)) {
      tb.box(c[0], c[1], roofY, 2.4, 2.5, 2.8, u, new THREE.Color().copy(un.wall).multiplyScalar(0.95));   // torrino delle scale
    }
  },

  // ─── Attorno (Details.cityPlaces): giardinetti, recinzioni, siepi, alberi; le piazzette ───────────────────────────
  /** Dentro una delle quattro piazzette OSM (niente alberelli generici dei riquadri: lì cedri e pini). */
  inside(e, n) {
    for (const p of this.piazze) if (e > p.bb[0] && e < p.bb[1] && n > p.bb[2] && n < p.bb[3] && Plane.contains(p.pts, e, n)) return true;
    return false;
  },

  init() {
    this.piazze = (GEO.villette?.piazze ?? []).map((f) => { const pts = DATA.pairs(f); return { pts, bb: Plane.bbox(pts) }; });
  },

  ensureCol() {
    if (this.col) return;
    const C = (h) => new THREE.Color(h);
    this.col = {
      hedge: [C('#4b6a33'), C('#56763a'), C('#44612f')], lawn: [C('#7d9a4c'), C('#86a152'), C('#73904a')], pillar: C('#ece7dc'),
      wall: [C('#e8e2d4'), C('#d9cfbc'), C('#cbbfa8')], behind: C('#6e8a4e'), bark: C('#6b4a33'), leaf: [C('#5f7f3a'), C('#6f8a40'), C('#557334')],
      palm: [C('#5c7a34'), C('#6b8838')], cypress: C('#3f5a32'), cedar: [C('#3e5848'), C('#466352'), C('#38503f')],
      pine: [C('#4f6b35'), C('#5b7a3a')], wood: C('#8a5a36'), iron: C('#2b2826'), gap: C('#3f4a36'),
    };
  },

  build() {
    this.ensureCol();
    for (const b of DATA.city()) if (b.kind === 13 && b.vil) this._gardens(b);
    for (const p of this.piazze) this._piazza(p);
  },

  buildGardensZone(bb) {
    this.ensureCol();
    for (const b of DATA.city()) {
      if (b.vil && b.hasGardens && b.c && b.c[0] >= bb[0] && b.c[0] <= bb[1] && b.c[1] >= bb[2] && b.c[1] <= bb[3]) {
        this._gardens(b);
      }
    }
  },

  /**
   * Davanti a ogni muro esterno lungo, verso la via: se tra il muro e la via ci sono da 1,6 a 12 m liberi, il giardinetto
   * col prato, il muretto con la ringhiera e il cancello tra i pilastri sulla via, la siepe dietro e a volte un albero.
   */
  _gardens(b) {
    const V = b.vil;
    for (const un of V.units) {
      if (!un) continue;
      const { poly } = un, n = poly.length;
      for (let i = 0; i < n; i++) {
        const P = poly[i], Q = poly[(i + 1) % n], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (L < 2.5 || this._cut(V, un, P, Q)) continue;
        const vicino = ({ c, r }) => { const k = clamp(((c[0] - P[0]) * (Q[0] - P[0]) + (c[1] - P[1]) * (Q[1] - P[1])) / (L * L), 0, 1); return Math.hypot(P[0] + (Q[0] - P[0]) * k - c[0], P[1] + (Q[1] - P[1]) * k - c[1]) < r; };
        if (Details.senzaGiardini?.some(vicino)) continue;                                   // blocco 4.10: davanti al Teatro Vida
        const o = [(Q[1] - P[1]) / L, -(Q[0] - P[0]) / L], t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
        // quanto spazio c'è fino alla via (o fino a un'altra casa: allora niente)
        let depth = 0;
        for (let d = 1.0; d <= 12.5; d += 0.5) {
          const e = M[0] + o[0] * d, nn = M[1] + o[1] * d;
          if (Buildings.occupied(e, nn)) break;
          if (Terrain.conformer.clearance(e, nn) < 0.7) { depth = d - 0.45; break; }
        }
        if (depth < 1.6) continue;
        this._garden(b, un, P, t, o, L, depth, i);
      }
    }
  },

  _garden(b, un, P, t, o, L, depth, i) {
    const col = this.col, at = (s, d) => [P[0] + t[0] * s + o[0] * d, P[1] + t[1] * s + o[1] * d];
    // un pezzo da sa a sb lungo il muro, da da a db verso la via: libero agli spigoli e al centro (fuori dalle vie e dalle case)
    const clear = (sa, sb, da, db, gap = 0.3) => [[sa, da], [sb, da], [sb, db], [sa, db], [(sa + sb) / 2, (da + db) / 2]].every(([x, z]) => Details.free(...at(x, z), gap));
    const s0 = 0.15, s1 = L - 0.15, tb = Details.near(at(L / 2, depth / 2)), h = (k) => hash2(b.index * 101 + un.k * 13 + i, k);
    // prato: strisce di 2 m che seguono il terreno, 3 cm sopra
    const lawn = col.lawn[Math.floor(h(1) * 3)], segs = Math.max(1, Math.round((s1 - s0) / 2));
    const d0 = 0.35, d1 = depth - 0.35, y = (p) => Terrain.heightAt(...p) + 0.04, v3 = (p) => [p[0], y(p), -p[1]];
    for (let k = 0; k < segs; k++) {
      const a = lerp(s0, s1, k / segs), c = lerp(s0, s1, (k + 1) / segs);
      if ([at(a, d1), at(c, d1)].some((q) => Terrain.conformer.clearance(...q) < 0.4)) continue;
      tb.quad(v3(at(a, d0)), v3(at(a, d1)), v3(at(c, d1)), v3(at(c, d0)), lawn, null, [0, 1, 0]);
    }
    // recinzione sulla via: muretto intonacato (o di pietra) con la ringhiera e il cancello tra i pilastri al centro
    const f = wallFrame(tb, at(L / 2, depth), o), wallC = col.wall[Math.floor(h(2) * 3)], railType = 10 + (un.rail === 3 || un.rail === 4 ? 0 : un.rail);
    const hw = 0.55, mh = 0.55 + h(3) * 0.35, rh = 1.55 - mh, gate = L >= 4;
    const pieces = gate ? [[s0, L / 2 - hw - 0.2], [L / 2 + hw + 0.2, s1]] : [[s0, s1]];
    for (const [a, c] of pieces) {
      if (c - a < 0.4) continue;
      const k = Math.max(1, Math.round((c - a) / 2.5));
      for (let q = 0; q < k; q++) {
        const xa = lerp(a, c, q / k), xb = lerp(a, c, (q + 1) / k), xm = (xa + xb) / 2 - L / 2, p = at((xa + xb) / 2, depth);
        if (!clear(xa, xb, depth - 0.15, depth + 0.15)) continue;
        const g = Terrain.heightAt(...p);
        f.box(xb - xa + 0.02, mh, 0.24, wallC, xm, g - 0.2, 0);
        // ringhiera sopra il muretto (davanti e dietro)
        const A = at(xa, depth - 0.02), B = at(xb, depth - 0.02), y0 = g + mh - 0.2, I = (s0_, s1_) => [18, s0_, 0, railType, 18, s1_, 0, railType, 18, s1_, 1, railType, 18, s0_, 1, railType];
        tb.quad([A[0], y0, -A[1]], [B[0], y0, -B[1]], [B[0], y0 + rh, -B[1]], [A[0], y0 + rh, -A[1]], col.behind, I(xa, xb), [o[0], 0, -o[1]]);
        tb.quad([B[0], y0, -B[1]], [A[0], y0, -A[1]], [A[0], y0 + rh, -A[1]], [B[0], y0 + rh, -B[1]], col.behind, I(xb, xa), [-o[0], 0, o[1]]);
      }
    }
    if (gate && clear(L / 2 - hw - 0.45, L / 2 + hw + 0.45, depth - 0.25, depth + 0.25)) {
      const g = Terrain.heightAt(...at(L / 2, depth));
      for (const s of [-1, 1]) f.box(0.42, 1.85, 0.42, col.pillar, s * (hw + 0.2), g - 0.2, 0);
      const A = at(L / 2 - hw, depth), B = at(L / 2 + hw, depth), y0 = g + 0.05, I = (a_, c_) => [18, a_, 0, 10, 18, c_, 0, 10, 18, c_, 1, 10, 18, a_, 1, 10];
      tb.quad([A[0], y0, -A[1]], [B[0], y0, -B[1]], [B[0], y0 + 1.5, -B[1]], [A[0], y0 + 1.5, -A[1]], col.gap, I(0, 2 * hw), [o[0], 0, -o[1]]);
      tb.quad([B[0], y0, -B[1]], [A[0], y0, -A[1]], [A[0], y0 + 1.5, -A[1]], [B[0], y0 + 1.5, -B[1]], col.gap, I(2 * hw, 0), [-o[0], 0, o[1]]);
    }
    // siepe dietro la recinzione (non davanti al cancello)
    if (un.hedge && depth > 2.2) {
      const hh = 1.2 + h(4) * 0.6, hd = 0.65, k = Math.max(1, Math.round((s1 - s0) / 2));
      for (let q = 0; q < k; q++) {
        const xa = lerp(s0, s1, q / k), xb = lerp(s0, s1, (q + 1) / k), xm = (xa + xb) / 2;
        if (gate && Math.abs(xm - L / 2) < hw + 0.8) continue;
        const p = at(xm, depth - 0.25 - hd / 2);
        if (!clear(xa, xb, depth - 0.25 - hd, depth - 0.2)) continue;
        tb.box(p[0], p[1], Terrain.heightAt(...p) - 0.1, xb - xa, hh * (0.92 + hash2(q, i) * 0.16), hd, t, col.hedge[(q + i) % 3]);
      }
    }
    // un albero nel giardino, lontano dal muro e dalla via
    if (depth >= 3.2 && un.tree < 0.55) {
      const s = L * (0.22 + 0.56 * h(5)), p = at(s, Math.min(depth - 1.8, 2.4)), r = 1.2 + h(6) * 0.5;
      if (Terrain.conformer.clearance(...p) > r + 0.8 && !Buildings.occupied(...p) && (!gate || Math.abs(s - L / 2) > 1.6)) {
        this._tree(tb, p, un.tree < 0.2 ? 'palma' : un.tree < 0.3 ? 'cipresso' : 'tondo', r, h(7));
        this.count.alberi++;
      }
    }
    this.count.giardini++;
  },

  /** Alberi da giardino: palma (fusto alto e ciuffo), cipresso, albero a chioma tonda (agrumi, alberi ornamentali). */
  _tree(tb, [e, n], type, r, s) {
    const sh = Tiles.treeShapes(), col = this.col, g = Terrain.heightAt(e, n), rot = s * TAU;
    if (type === 'palma') {
      Tiles.put(tb, sh.trunk, col.bark, e, g - 0.2, n, 1.6, 5.2, 1.6, rot);
      for (let k = 0; k < 6; k++) {
        const a = rot + k * TAU / 6, dx = Math.cos(a) * 1.3, dn = Math.sin(a) * 1.3;
        Tiles.put(tb, sh.round, col.palm[k % 2], e + dx, g + 4.8, n + dn, 1.5, 0.22, 0.45, -a);
      }
    } else if (type === 'cipresso') {
      Tiles.put(tb, sh.trunk, col.bark, e, g - 0.2, n, 1, 1, 1, rot);
      Tiles.put(tb, sh.cone, col.cypress, e, g + 3.6, n, 0.75, 6, 0.75, rot);
    } else {
      Tiles.put(tb, sh.trunk, col.bark, e, g - 0.2, n, 1, 2.0, 1, rot);
      Tiles.put(tb, sh.round, col.leaf[Math.floor(s * 3)], e, g + 2.6, n, r, r * 0.85, r, rot);
    }
  },

  /**
   * Piazzetta (OSM leisure=park): siepe di bordo con le entrate, cedri e pini alti (Street View di Piazza Concordia,
   * ottobre 2025: cedri e pini, siepi e aiuole), due panchine verso il centro.
   */
  _piazza(p) {
    const ring = Plane.signedArea(p.pts) > 0 ? p.pts : [...p.pts].reverse(), n = ring.length, col = this.col, c = Plane.centroid(ring);
    const tb = Details.near(c);
    // siepe lungo i lati, 0,7 m dentro; un'entrata al centro dei lati lunghi
    ring.forEach((P, i) => {
      const Q = ring[(i + 1) % n], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (L < 2) return;
      const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], inn = [-t[1], t[0]], k = Math.max(1, Math.round(L / 2));
      for (let q = 0; q < k; q++) {
        const sm = (q + 0.5) * L / k;
        if (L > 9 && Math.abs(sm - L / 2) < 1.4) continue;                      // entrata
        const pe = P[0] + t[0] * sm + inn[0] * 0.7, pn = P[1] + t[1] * sm + inn[1] * 0.7, hl = L / k / 2 + 0.03;
        if (![[-hl, -0.35], [hl, -0.35], [hl, 0.35], [-hl, 0.35], [0, 0]].every(([x, z]) => Details.free(pe + t[0] * x + inn[0] * z, pn + t[1] * x + inn[1] * z, 0.3))) continue;
        tb.box(pe, pn, Terrain.heightAt(pe, pn) - 0.1, L / k + 0.05, 0.85 + hash2(q, i) * 0.15, 0.7, t, col.hedge[(q + i) % 3]);
      }
    });
    // alberi alti su una griglia sfalsata di 6,5 m, almeno 2,6 m dentro il bordo
    const bb = p.bb, edgeDist = (e, nn) => {
      let d = Infinity;
      for (let i = 0; i < n; i++) {
        const A = ring[i], B = ring[(i + 1) % n], dx = B[0] - A[0], dn = B[1] - A[1], l2 = dx * dx + dn * dn || 1;
        const tt = clamp(((e - A[0]) * dx + (nn - A[1]) * dn) / l2, 0, 1);
        d = Math.min(d, Math.hypot(e - A[0] - dx * tt, nn - A[1] - dn * tt));
      }
      return d;
    };
    const sh = Tiles.treeShapes();
    let k = 0;
    for (let e = bb[0] + 3; e < bb[1]; e += 6.5) for (let nn = bb[2] + 3; nn < bb[3]; nn += 6.5) {
      const je = e + (hash2(Math.round(e), Math.round(nn)) - 0.5) * 2.4, jn = nn + (hash2(Math.round(nn), Math.round(e)) - 0.5) * 2.4;
      if (!Plane.contains(ring, je, jn) || edgeDist(je, jn) < 2.6 || !Details.free(je, jn, 1.2)) continue;
      const g = Terrain.heightAt(je, jn), s = hash2(k++, 77), rot = s * TAU;
      if (s < 0.55 && Details.free(je, jn, 5.3)) {                                                           // cedro: palchi di rami a cono, alto 12–16 m
        const H = 12 + s * 7;
        Tiles.put(tb, sh.trunk, col.bark, je, g - 0.2, jn, 1.8, 3.2, 1.8, rot);
        for (let q = 0; q < 6; q++) {
          const R = 4.4 * (1 - q * 0.15), sy = H * 0.26;
          Tiles.put(tb, sh.cone, col.cedar[q % 3], je, g + 2.3 + sy / 2 + q * H * 0.135, jn, R, sy, R, rot + q * 0.9);
        }
      } else {                                                                 // pino: fusto alto e chioma a ombrello
        Tiles.put(tb, sh.trunk, col.bark, je, g - 0.2, jn, 1.6, 8.5, 1.6, rot);
        Tiles.put(tb, sh.round, col.pine[Math.floor(s * 2) % 2], je, g + 9.2, jn, 4.2, 1.7, 4.2, rot);
      }
      this.count.alberi++;
    }
    // due panchine di legno rivolte al centro, vicino alla siepe dei lati più lunghi
    const sides = ring.map((P, i) => { const Q = ring[(i + 1) % n]; return { P, Q, L: Math.hypot(Q[0] - P[0], Q[1] - P[1]) }; }).sort((a, b) => b.L - a.L).slice(0, 2);
    for (const { P, Q, L } of sides) {
      if (L < 6) continue;
      const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], inn = [-t[1], t[0]], s = L / 2 + 2.2;
      const pe = P[0] + t[0] * s + inn[0] * 1.6, pn = P[1] + t[1] * s + inn[1] * 1.6;
      if (!Details.free(pe, pn, 0.5)) continue;
      const f = wallFrame(tb, [pe, pn], [inn[0], inn[1]]), y = Terrain.heightAt(pe, pn);
      for (let q = 0; q < 3; q++) f.box(1.7, 0.04, 0.12, col.wood, 0, y + 0.42, -0.16 + q * 0.15);
      f.box(1.7, 0.28, 0.04, col.wood, 0, y + 0.55, -0.27);
      for (const sd of [-1, 1]) f.box(0.07, 0.42, 0.45, col.iron, sd * 0.75, y, -0.05);
    }
  },
};

/**
 * LE VIE VISTE DAL VERO (blocco 4.13): si scrive e si modella solo ciò che si è visto in un panorama di Street View nel Chrome vero
 * (punti e date in docs/vie_4_12.csv e nel README). Posizioni dalla geometria OSM delle vie, mai copiate da Google.
 * VIE_ALBERI: via, lato (bussola), tipo, tratto (est o nord: [da, a] in metri), passo in metri; `linea` al posto del lato dove
 * il filare non segue la via. Tipi: «cubo» (alberi grandi potati a parallelepipedo, chiome unite), «palla» (alberelli potati
 * tondi), «grande» (chiome alte e scure). I passi sono letti dalle foto, quindi indicativi.
 * VIE_ARREDO: lampioni e arredi fissi, con la stessa forma. Il passo dei lampioni è indicativo.
 * VIE_FACCIATE: [est, nord, colore]: solo dove il diorama è molto lontano dal vero (il punto sta dentro la sagoma OSM/Overture).
 */
/** L'isola di Piazza Pellicciari: contorno OSM w468505107 (metri locali). */
const ISOLA_PELLICCIARI = [[116.5, -119.1], [113.3, -118.8], [110.8, -120.4], [110.4, -123.3], [114.4, -131.1], [120.0, -135.1], [132.9, -137.9], [163.9, -143.6], [167.6, -142.3], [167.5, -137.4], [162.7, -131.1], [159.4, -129.0]];
/**
 * zona-villa · LE FILE DELLA VILLA COMUNALE contate su Google Earth 3D (vista zenitale ruotata con l'asse orizzontale, giu 2024,
 * tre viste a 16,7 px/m; Street View: Corso V. Emanuele ott 2025, Viale Orsini mag 2025). Coordinate (u, v) lungo l'asse della villa
 * (origine (186,4, −133,65), direzione (0,9335, 0,359), v verso nord). Le file esterne (R1 nord, R5 sud) sono i filari dei marciapiedi
 * in VIE_ALBERI; qui le tre interne: R2 (nord), R3 (centrale, a tratti) e R4 (sud). Ogni fila è un elenco di tratti [u0, u1] con la
 * quota v misurata in tre punti (u = 45, 130, 185) e interpolata. Dove la fila non c'è: fontana ovest (u 24–34), chiosco ovest
 * (u 50–59), aiuola (u 71–83), piazzetta del Monumento ai Caduti (u 90–119), aiuola tonda (u 120–162 al centro), chiosco est (u 150–162),
 * fontana est (u 186–197). Il numero di file cambia lungo la villa: 5 a ovest (u < 90), 4 attorno al monumento (u 119–150), 5 a est.
 */
const VILLA_ASSE = { o: [186.4, -133.65], d: [0.9335, 0.359], n: [-0.359, 0.9335] };
const villaPunto = (u, v) => [VILLA_ASSE.o[0] + VILLA_ASSE.d[0] * u + VILLA_ASSE.n[0] * v, VILLA_ASSE.o[1] + VILLA_ASSE.d[1] * u + VILLA_ASSE.n[1] * v];
const FILE_VILLA = [
  { v: [[45, 3.6], [130, 7.2], [185, 6.2]], seg: [[-12, 90], [119, 222]] },                                                      // R2
  { v: [[45, -0.6], [130, 0.9], [185, 0.3]], seg: [[-12, 24], [34, 50], [59, 71], [83, 90], [162, 186], [197, 222]] },           // R3
  { v: [[45, -5.7], [130, -3.6], [185, -5.0]], seg: [[-12, 90], [120, 222]] },                                                   // R4
];
const villaV = (anc, u) => (u <= anc[0][0] ? anc[0][1] : u >= anc[anc.length - 1][0] ? anc[anc.length - 1][1]
  : (() => { const i = anc.findIndex((q) => q[0] > u); return lerp(anc[i - 1][1], anc[i][1], (u - anc[i - 1][0]) / (anc[i][0] - anc[i - 1][0])); })());
const VIE_ALBERI = [
  { via: 'Corso Vittorio Emanuele', lato: 'nord', tipo: 'cubo', separate: true, scosta: 4.2, passo: 4.6 },   // 36 P.za Scacchi, 34, 32, 14, 6: tutta la via; zona-villa: chiome separate come in Earth, 7,7 m dalla mezzeria
  { via: 'Corso Vittorio Emanuele', lato: 'sud', tipo: 'palla', est: [177, 262], passo: 11 },       // 14 e 6 C.so V. Emanuele
  { via: 'Viale Orsini', lato: 'sud', tipo: 'cubo', separate: true, passo: 4.6 },                    // 1 P.za Scacchi, 91, 10 Via Libertà, 45: tutta la via; zona-villa: chiome separate
  { via: 'Piazza Benedetto XIII', linea: [[46, -22.5], [106, -19]], tipo: 'cubo', passo: 6.5, marciapiede: true },     // 8, 13 e 18 P.za Benedetto XIII: lato sud, metà est (marciapiede rialzato dietro gli alberi)
  { via: 'Piazza Benedetto XIII', linea: [[22, -27.2], [40, -27.8]], tipo: 'cubo', passo: 6, marciapiede: true },   // SV 20 P.za B. XIII, mag 2025: l'albero davanti alla casa bassa dal portone verde
  { via: 'Corso Aldo Moro', lato: 'est', tipo: 'palla', nord: [345, 760], passo: 12 },              // 8, 19, 37, 38, 75, 104, 138 C.so Aldo Moro, 77 Via Maiorana
  { via: 'Corso Aldo Moro', lato: 'ovest', tipo: 'palla', nord: [345, 760], passo: 12 },
  { via: 'Via Libertà', lato: 'est', tipo: 'palla', passo: 8, colore: 'rosso' },                    // 7 Via Libertà: due rossi scuri e uno verde
  { via: 'Via Giardini', lato: 'ovest', tipo: 'palla', nord: [375, 440], passo: 12 },               // 38 e 46 Via Giardini
  { via: 'Via Giardini', lato: 'est', tipo: 'palla', nord: [465, 500], passo: 16 },                 // 58 Via Giardini; al 59 non ce ne sono più
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [165, 205], passo: 12 }, // 56 C.so G. di Vittorio
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [316, 345], passo: 12 }, // 25 Via G. Bruno
  { via: 'Corso Giuseppe di Vittorio', lato: 'est', tipo: 'palla', nord: [385, 428], passo: 12 },   // 134 C.so G. di Vittorio verso sud, 92 Via F. Meninni
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [392, 425], passo: 12 }, // 92 Via F. Meninni
  { via: 'Corso Giuseppe di Vittorio', lato: 'est', tipo: 'palla', nord: [495, 540], passo: 14, colore: 'rosso' }, // 140: uno rosso scuro, poi verdi
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'grande', nord: [435, 490], passo: 8 }, // 134, verso nord: filare scuro lungo la ringhiera azzurra
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [492, 600], passo: 20 }, // 140 e 135: radi
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [600, 695], passo: 12 }, // 143
  // blocco 4.14 (secondo lotto)
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [695, 738], passo: 12 }, // 172 C.so G. di Vittorio: fino al sottopasso
  { via: 'Corso Giuseppe di Vittorio', lato: 'est', tipo: 'palla', nord: [640, 738], passo: 12, colore: 'rosso' }, // 172: verdi e rossi scuri
  // zona-villa: l'isola ha due file di chiome potate a parallelepipedo lungo i due lati lunghi (una per lato, chiome separate) e un
  // piccolo gruppo sulla punta ovest (Earth 3D zenitale giu 2024; SV 33 P.za Pellicciari mag 2025: la fila nord)
  { via: 'Piazza Giuseppe Pellicciari', linea: [[118.0, -121.5], [157.0, -130.5]], tipo: 'cubo', interno: true, passo: 5.4, escludi: [[162, -137, 3.5]] },
  { via: 'Piazza Giuseppe Pellicciari', linea: [[121.4, -133.4], [153.5, -140.1]], tipo: 'cubo', interno: true, passo: 5.4, fase: 1.4, escludi: [[162, -137, 3.5]] },
  { via: 'Piazza Giuseppe Pellicciari', linea: [[113.2, -122.4], [116.0, -129.4]], tipo: 'cubo', interno: true, passo: 3.6, fase: 0.8 },
];
for (const fila of FILE_VILLA) {
  for (const [u0, u1] of fila.seg) {
    for (let ua = u0, k = 0; ua < u1 - 1; ua += 18.4, k++) {
      const ub = Math.min(u1, ua + 18.4);
      VIE_ALBERI.push({ via: 'Villa Comunale', linea: [villaPunto(ua, villaV(fila.v, ua)), villaPunto(ub, villaV(fila.v, ub))], tipo: 'cubo', interno: true, passo: 4.6, fase: 2.3 });
    }
  }
}
const VIE_ARREDO = [
  { via: 'Corso Aldo Moro', lati: ['est', 'ovest'], tipo: 'lampione2', passo: 45 },                 // 8, 38, 75: due bracci, sui due lati quasi di fronte
  { via: 'Viale Orsini', lati: ['nord'], tipo: 'braccio', passo: 45 },                              // 1 P.za Scacchi, 91, 45: un braccio curvo, solo lato nord
  { via: 'Corso Vittorio Emanuele', lati: ['sud'], tipo: 'braccio', est: [177, 340], passo: 45 },   // 14: un braccio curvo
  { via: 'Via Giardini', lati: ['est'], tipo: 'palo', nord: [295, 600], passo: 45 },                // 8 Via Giardini, 95 Via Maiorana
  { via: 'Corso Giuseppe di Vittorio', lati: ['est'], tipo: 'palo', nord: [420, 700], passo: 45 },  // 134 e 143: palo alto e sottile
  { via: 'Via Matteotti', lati: ['nord'], tipo: 'panchina', est: [205, 232], passo: 9 },            // 17 Via Matteotti
  { via: 'Via Matteotti', lati: ['nord'], tipo: 'fioriera', est: [209, 236], passo: 9 },
  // blocco 4.14 (secondo lotto). «sospesa»: lampada appesa a un cavo teso tra le case, in mezzo alla via, sopra l'altezza dei mezzi
  { via: 'Corso Giuseppe di Vittorio', lati: ['est'], tipo: 'palo', nord: [880, 1230], passo: 45 }, // 227, 255, 259, 236, 261 C.so G. di Vittorio
  { via: 'Via Giuseppe Garibaldi', tipo: 'sospesa', nord: [88, 295], passo: 48 },                   // 20 P.za Scacchi, 16, 43, 53, 77 Via G. Garibaldi
  { via: 'Via San Vito Vecchio', tipo: 'sospesa', nord: [-440, -170], passo: 55 },                  // 5, 25, 70, 87 Via S. Vito Vecchio
  { via: 'Via Ventiquattro Maggio', tipo: 'sospesa', nord: [-262, -160], passo: 40 },               // 15 e 34 Via XXIV Maggio
  { via: 'Via Federico Meninni', tipo: 'sospesa', est: [1262, 1335], passo: 40 },                   // 294 e 304 Via F. Meninni
  { via: 'Via Firenze', tipo: 'sospesa', est: [338, 417], passo: 40 },                              // 47 Via A. De Gasperi
  { via: 'Via Firenze', lati: ['sud'], tipo: 'palo', est: [417, 545], passo: 45 },                  // 11 Via Firenze, 94 Via Trieste
  { via: 'Piazza Giuseppe Pellicciari', lati: ['nord', 'sud'], tipo: 'pastorale', passo: 30,         // 6 Via S. Vito Vecchio, 21 e 33 P.za Pellicciari
    escludi: [[104, -135, 24], [118, -147, 13]] },                                                   // sulla piazzetta di Sant'Agostino ci sono quelli veri (PIAZZETTA)
];

/**
 * zona-villa · LA PIAZZETTA davanti a Sant'Agostino (lo slargo senza nome di Piazza G. Pellicciari) dal vero: SV «2 Via S.
 * Sebastiano» (panoid CVK-ykNjSOiGWsAhzkZ46Q), «18/26 Piazza G. Pellicciari» (87Vpe5MoFgxCUDp40jxGbw, Sbsrx9ZDeRTLi0HdmPz88w),
 * «Via S. Vito Vecchio» (6rAatdSJiZEj26H43JC5Yg, oilomcUhdv7VGZI3tS9-UQ), tutti ott 2025. Posizioni a terra triangolate da
 * più pano (±1 m). `suolo`: i due contorni pedonali OSM (piazzetta in lastre grigie, a sud i ciottoli del dehors); `lampioni`
 * [e, n, direzione del braccio]; `ulivi` i grandi vasi con l'ulivo; `transenne` i paletti di ferro uno dopo l'altro; `tavoli`
 * [e, n, asse lungo]; `ombrelloni` chiusi; `fioriere` cassette grigie; `gazebo` il dehors chiuso davanti al palazzo giallo
 * (4 angoli); `pergola` il telaio del caffè davanti al palazzo rosa.
 * Non modellati: auto, cassonetti, cartelli stradali, insegne. I vasi ai piedi della facciata della chiesa non stanno qui.
 */
const PIAZZETTA = {
  suolo: [
    { pts: [[77.5, -152.5], [81.5, -155.6], [85.3, -152.2], [114.5, -137.1], [100, -109], [93.6, -109.4], [93.6, -112.1], [88.8, -128]], colori: ['#aca89e', '#a29e95', '#b2ada2'], fascia: null },
    { pts: [[81, -169.1], [125.7, -147.6], [121.9, -142], [114.5, -137.1], [85.3, -152.2], [81.5, -155.6], [73.9, -167.8]], colori: ['#918c83', '#969187', '#8c877f'], fascia: '#a7a194' },
  ],
  lampioni: [[95.3, -113.9, [-0.89, -0.47]], [99.8, -121.1, [-0.89, -0.47]], [104.3, -128.2, [-0.89, -0.47]], [108.8, -135.4, [-0.89, -0.47]],
    [111.3, -143.6, [-0.46, 0.89]], [108, -147.7, [-0.46, 0.89]], [96.4, -152.4, [-0.46, 0.89]]],
  ulivi: [[87.4, -142.2], [92.2, -138.7], [102.8, -134]],
  transenne: [[118.4, -144.2], [116.4, -143.2], [114.8, -141.8], [113.6, -139.9]],
  tavoli: [[115.9, -149.6, [0.89, 0.46]], [113.1, -148.7, [0.89, 0.46]]],
  ombrelloni: [[116.4, -147.5], [110.7, -148.4], [94.6, -115], [92.9, -120.5]],
  fioriere: [[115.4, -147.1, [0.89, 0.46]], [110.2, -149.3, [0.89, 0.46]], [93.9, -117.8, [0.26, 0.97]]],
  gazebo: [[96.3, -154.2], [90.6, -157], [93.9, -162.2], [99.8, -159.3]],
  pergola: [[94.4, -114.6], [92.6, -121]],
};
const VIE_FACCIATE = [
  [94, -62, '#e8c9bc'], [110, -68, '#e8c9bc'], [110, -78, '#e4bdae'], [104, -78, '#e4bdae'], [89, -102, '#efebe2'],  // 20 Via G. Marconi: rosa, salmone e bianco
  [296, 230.3, '#efece4'],                                                                                           // 29 Via S. Matteo: intonaco bianco
];
/** Il colore dal vero della sagoma, se c'è in VIE_FACCIATE (si cerca una volta per sagoma). */
const vieMuro = (outer) => {
  const r = VIE_FACCIATE.find(([e, n]) => Plane.contains(outer, e, n));
  return r ? new THREE.Color(r[2]) : null;
};

/**
 * FACCIATE DELLE CHIESE (blocco N3): una riga per ogni chiesa rifatta dalle foto (Street View e Wikimedia Commons,
 * fonti nel README); ogni elemento si vede in una foto. Misure in metri: x lungo la facciata verso la destra di chi la
 * guarda (0 al centro), y sopra la strada davanti al centro della facciata, z verso l'esterno (0 = filo del muro).
 *  - dentro: un punto dentro la sagoma (centro storico: gli indici di GEO cambiano a ogni rigenerazione), oppure
 *    nome: il nome dell'edificio (città);
 *  - a, b: i capi della facciata sul muro (vertici OSM), a sinistra e a destra di chi la guarda;
 *  - alto: quota dei muri della chiesa sopra la strada; tetto: 'capanna' (il frontone sta sulla facciata, se non c'è
 *    frontone: false) o 'piano'; falda: altezza del tetto a capanna; avanti: il piano della facciata davanti ai capi;
 *  - colore: la pietra o l'intonaco della facciata; soglia: quota della porta (in cima ai gradini);
 *  - gli altri campi sono gli elementi della foto (lesene [x, larghezza, piedistallo], portale, porte laterali, oculi
 *    [x, y, raggio, anelli, grata, ovale], rosone, finestre, fasce, arcate cieche, gradini, ringhiera, vela, stemma,
 *    cornicione, attico, secondo ordine…), disegnati da Details.facciata.
 * Le parti a rilievo stanno nello strato dei dettagli dei riquadri (solo da vicino); il colore della facciata, il
 * frontone e il campanile a vela nello strato degli edifici (si vedono anche da lontano).
 */
/**
 * EDIFICI MISURATI SU GOOGLE EARTH 3D (lavoro-mappa, staffetta «mappa da Google Earth», 08/12/2026).
 * at = baricentro della sagoma OSM [e, n], r = raggio di ricerca; top = quota del cornicione nel diorama
 * (quota Earth − 355, letta sul tetto); tetto 'coppi' o 'piano'; colore del tetto; falda = salita della falda.
 * L'edificio resta un corpo unico (niente unità coi tetti a caso). Senza `top` resta l'altezza dei dati.
 */
const EARTH_EDIFICI = [
  // Piazza Benedetto XIII, fronte nord (Curia Vescovile; Earth zenitale @40.817472,16.414232 e da sud): facciata continua
  // dal campanile della Cattedrale al palazzo col cortile; le altezze vengono dalla CTR (gronde a 367–371 m, Earth 368–370)
  { at: [59.4, 5], r: 3, tetto: 'coppi', colore: '#8f5d4c', falda: 1.4 },   // corpo centrale: unico tetto a coppi
  { at: [76.5, 1.8], r: 3, tetto: 'piano', colore: '#bdb3a0' },             // ala est della Curia: terrazzi
  { at: [85.2, -0.7], r: 3, tetto: 'piano', colore: '#b8ae9b' },
  { at: [87.9, 15], r: 3, tetto: 'piano', colore: '#b3a995' },              // corpo dietro, verso il giardino
  { at: [49.1, 12.7], r: 3, tetto: 'piano' },                               // dietro l'abside: terrazzi a più quote
  { at: [104.2, 12.3], r: 3, tetto: 'piano', colore: '#c2b8a5' },           // palazzo col cortile accanto al Purgatorio
  // lato sud della piazza (Earth zenitale @40.817085,16.414589)
  { at: [106, -24.8], r: 3, tetto: 'coppi', colore: '#9d9686', falda: 1.8 }, // Biblioteca Finia: padiglione in lastre di pietra grigia
  { at: [93.4, -35.1], r: 3, tetto: 'piano', colore: '#d6d0c2' },           // palazzo bianco a terrazza (coi pannelli solari)
  { at: [69.6, -38], r: 3, tetto: 'piano' },                                // isolato a terrazzi verso il Fondovito
  { at: [110.6, -43], r: 3, tetto: 'piano' },                               // isolato a terrazzi dietro la Finia
  { at: [155.3, -32.8], r: 3, tetto: 'coppi', colore: '#a8704f', falda: 2 }, // grande isolato a est di Piazza Notar Domenico: coppi
  // convento di Sant'Agostino (Street View ott 2025 ed Earth 2024): tetti piani grigi sotto l'attico; cortile = il chiostro
  { at: [56.7, -147.7], r: 1.5, top: 9.0, tetto: 'piano', colore: '#a7a297', senzaFinestre: true,
    cortile: [[55.0, -139.0], [65.8, -143.1], [61.0, -155.8], [50.2, -151.7]] },
  // palazzo bianco della farmacia in Piazza Pellicciari (OSM w170, agostino-resti): i dati lo davano di 7,8 m, in Street View è
  // alto quanto il palazzo dei tre archi (~15 m sulla strada, quota assoluta 11,6); aperture solo quelle di PROSPETTI
  { at: [129.8, -110.5], r: 1.5, top: 11.6, tetto: 'piano', colore: '#b9b1a2', senzaFinestre: true },
];

/**
 * FACCIATE CONTATE SU GOOGLE EARTH 3D (lavoro-mappa, 08/12/2026, richiesta del committente: «non mettere le finestre e le porte
 * a caso, devono essere precise»). Su questi lati le finestre procedurali si spengono e si posano solo le aperture viste:
 * edifici = baricentri (Plane.centroid) delle sagome OSM del fronte; verso = normale del fronte [est, nord];
 * colonne = coordinata lungo il fronte (e per i fronti verso nord o sud, n per quelli verso est o ovest) degli assi delle
 * finestre, ripetuti su ogni fila; file = quote dei centri delle finestre sopra la strada (m); alte = indici delle file con
 * le porte-finestre alte; balconi = [coordinata, fila]; porte e portoni (ad arco) a filo strada; aperture = singole
 * [coordinata, quota, 'finestra' | 'alta' | 'porta' | 'arco']. Le parti nascoste su Earth restano senza aperture.
 */
const EARTH_FACCIATE = [
  // Via D'Ales, fronte ovest dell'isolato a est della via (Earth da ovest @40.81766,16.41506, 58°, 08/12/2026; quote assolute di
  // Earth, «assolute»): all'ultimo piano la loggia di 6 finestre ad arco (n 34,9–42,6, 367 m); sotto, due finestre a n 36,1 e
  // 33,2 (363 m, quella a sud a due ante). Il resto del fronte è nascosto dalle case di fronte (via larga 3,7 m): non verificato
  { edifici: [[148.5, 22.0]], verso: [-1, 0], c: 0.5, assolute: true, file: [367],
    colonne: [42.6, 41.1, 39.5, 38.1, 36.5, 34.9], aperture: [[36.1, 363, 'finestra'], [33.2, 363, 'alta']] },
  // Museo Pomarici Santomasi, fronte su Via Museo (Earth da sud @40.818505,16.41508, 60°, 08/12/2026; quote assolute): al piano
  // alto (365–366 m) finestra, porta-finestra sopra il portale, due oculi, un'apertura alta e stretta e tre finestre; nel corpo
  // est, più alto, due finestre anche al piano sotto (361 m). Piano terra nascosto dalle case di fronte (non verificato)
  { edifici: [[149.3, 134.4]], verso: [0, -1], c: 0.55, assolute: true, file: [366],
    colonne: [127.5, 146.8, 150.5, 155.4], aperture: [[134.1, 366, 'alta'], [139.5, 366.3, 'finestra'], [142.3, 366.3, 'finestra'],
      [144.9, 365.6, 'alta'], [150.7, 361, 'finestra'], [155.6, 361, 'finestra']] },
  // Chiesa del Purgatorio (Earth da sud, 62°): sopra il portale (Details.purgatorio) il finestrone centinato; finestre nei fianchi
  { edifici: [[131.5, 8.7]], verso: [0, -1], c: 0.62, aperture: [[126.8, 9.9, 'alta'], [119.6, 4.6, 'finestra'], [133.5, 4.6, 'finestra']] },
];

/**
 * PROSPETTI DAL VERO (lavoro-mappa, 08/12/2026, regola tassativa del committente): i fronti rilevati su Street View stanno in
 * dati/prospetti.json dal refactor v2 (passo 4), coi campi spiegati in `_nota` e le fonti nei campi `fonte` e `nota` di ogni riga;
 * Dati.carica li mette nella costante PROSPETTI, che Details.prospetti disegna. Si aggiungono con `node tools/facciata.mjs aggiungi`
 * (skill rileva-facciata).
 */

/**
 * QUOTE DEI TETTI LETTE SU GOOGLE EARTH per le case di CTR_UNITA che nella CTR non hanno il punto di gronda (lavoro-mappa,
 * 08/12/2026, viste zenitali @LAT,16.41524,360a,490d,10y: cursore sul tetto). [e, n, quota Earth − 355]: sui tetti Earth e la
 * CTR coincidono (controllato su tre case: 11/10/9 m contro 11,1/10,4/9,0). Le case più piccole senza gronda prendono la
 * mediana delle vicine (Buildings.caseCTR).
 */
const EARTH_QUOTE_TETTI = [
  [119.9, 83.0, 9], [133.1, 56.6, 16], [122.6, 66.6, 8], [130.0, 36.7, 14], [118.3, 35.8, 15], [119.1, 42.4, 10],
  [153.1, 40.1, 18], [144.2, 40.2, 14], [205.4, 57.8, 15], [203.6, 39.5, 14], [136.7, 70.1, 13], [116.8, 109.8, 15],
  [115.0, 114.6, 15], [129.2, 99.6, 12], [199.9, 104.5, 17], [164.0, 13.1, 14],
];

// CTR_ZONE (zone già rifatte nella staffetta Earth dove vale l'altezza CTR_ALTEZZE) sta in dati/ctr-zone.json dal refactor v2.

const FACCIATE = {
  list: [
    {
      // SANTA SOFIA (OSM w411139346): su Via Santa Sofia, verso nord-ovest (Street View, aprile 2025, «25 Via Santa
      // Sofia»; foto su Commons). Facciata a capanna di pietra chiara con le lesene, il grande oculo a anelli, il
      // portale col frontone curvo e il cartiglio, il portone di legno, due oculi con la grata, i gradini con la
      // balaustra, il campanile a vela a due luci dietro a destra, il pluviale.
      id: 'santasofia', dentro: [125, 252], a: [119.5, 259.7], b: [113.7, 251.9], alto: 10.6, tetto: 'capanna',
      colore: '#ece2cb', conci: [0.62, 0.32], soglia: 0.64, pomi: true,
      lesene: [[-4.45, 0.8], [-2.05, 0.6], [2.05, 0.6], [4.45, 0.8]],
      portale: { w: 1.8, h: 3.9, tipo: 'cartiglio' },
      oculi: [[0, 7.9, 0.6, 3, false], [-3.25, 4.5, 0.55, 1, true], [3.25, 4.5, 0.48, 1, true]],
      gradini: { n: 4, w: 3.1, fondo: 1.5, balaustra: true },
      vela: { x: 2.7, z: -1.8, w: 3.0, h: 4.4, luci: 2 },
      pluviale: 4.75,
    },
    {
      // SANTA TERESA (OSM w411139621): su Via Vittorio Veneto, verso ovest-nord-ovest (Street View, ottobre 2025,
      // «28 Via Vittorio Veneto»). Facciata stretta e alta senza timpano: lesene d'angolo, portone di legno con la
      // cornice, lo stemma, la finestra con la grata, il cornicione con due dadi, l'attico con due finestrelle, tre
      // gradini larghi col pianerottolo.
      id: 'santateresa', dentro: [256, 165], a: [255.6, 170.6], b: [252.7, 164.9], alto: 12.4, tetto: 'piano',
      colore: '#ddd6c4', soglia: 0.72,
      lesene: [[-2.85, 0.7], [2.85, 0.7]],
      portale: { w: 1.7, h: 2.7, tipo: 'cornice', legno: '#727064' },
      stemma: [0, 4.3],
      finestre: [[0, 5.35, 1.3, 1.2, 'grata']],
      cornicione: { y: 8.6, dadi: [-0.95, 0.95] },
      attico: { finestre: [[-1.25, 10.7, 0.75, 0.5], [1.25, 10.7, 0.75, 0.5]] },
      gradini: { n: 3, w: 5.6, fondo: 1.7 },
    },
    {
      // SAN NICOLA (OSM w411139790, unita nella pipeline all'area del luogo di culto w385174930, che è la navata): la
      // facciata del 1704 sulla piazzetta in fondo a Via Cassese, verso ovest-sud-ovest (Street View, ottobre 2025,
      // «17 Via Pasquale Cassese»). Due ordini di pietra bianca: in basso il portale col timpano spezzato e il portone a
      // riquadri, due porte laterali con la finestra a grata e un oculo piccolo sopra, i pilastri sui piedistalli, il
      // rosone a raggi, il cornicione coi pinnacoli; in alto la finestra ad arco tra le volute, il frontone spezzato con
      // la croce e i pinnacoli. Il tetto a capanna è basso, dietro il secondo ordine.
      id: 'sannicola', dentro: [281, 70], a: [263.6, 65.6], b: [267.6, 54.3], avanti: 0.35, alto: 9.5, tetto: 'capanna',
      falda: 1.0, frontone: false, colore: '#eee8db', soglia: 0.72,
      lesene: [[-3.3, 1.1, 2.7], [3.3, 1.1, 2.7]],
      portale: { w: 1.75, h: 3.15, tipo: 'spezzato', legno: '#74563a', riquadri: true },
      porte: [[-5.1, 0.95, 1.9, 0.34], [5.0, 0.95, 1.9, 0.34]],
      finestre: [[-5.1, 4.8, 1.0, 1.6, 'grata'], [5.0, 4.8, 1.0, 1.6, 'grata']],
      oculi: [[-5.1, 7.0, 0.2, 1, false], [5.0, 7.0, 0.2, 1, false]],
      rosone: [0, 7.0, 1.0, 16],
      cornicione: { y: 9.1, pinnacoli: [-5.5, 5.4] },
      secondo: { w: 5.6, y1: 12.4, finestra: [0.95, 1.4, '#3d5878'], volute: 1.6, croce: true, pinnacoli: true },
      gradini: { n: 3, w: 4.4, fondo: 1.25 },
    },
    {
      // CHIESA DELL'ADDOLORATA (OSM w411138843, in pipeline chiesa e non più casa; Google la chiama «Chiesa
      // dell'Annunziata», vedi DA_FARE): piccola facciata a capanna verso nord-ovest sulla piazzetta, nelle foto di utenti
      // su Google Maps (agosto 2018 e agosto 2022). Lo stemma nel timpano, la finestra ovale tra due finestrelle, la
      // fascia, le arcate cieche e la porta con la cornice al centro.
      id: 'addolorata', dentro: [195, -72], a: [191.7, -65.4], b: [186.7, -71.3], alto: 7.6, tetto: 'capanna', falda: 2.0,
      colore: '#dad3c2', soglia: 0.1,
      portale: { w: 1.2, h: 2.75, tipo: 'cornice', legno: '#5e4a36' },
      oculi: [[0, 6.1, 0.4, 1, false, 1.55]],
      finestre: [[-1.75, 5.6, 0.6, 0.8], [1.75, 5.6, 0.6, 0.8]],
      stemma: [0, 7.9],
      fasce: [4.75],
      arcate: { n: 5, w: 1.05, imposta: 3.3 },
    },
    {
      // SANTA LUCIA (OSM w411139356), in fondo alla Calata S. Lucia: la cappella imbiancata davanti alla parete di roccia
      // con le nicchie (foto su Commons di Arditogi; le nicchie anche nella foto «esterno» di Giusysysy). La facciata guarda
      // a ovest, dove finisce il sentiero OSM: muro a calce con la cornice in cima, il campanile a vela a una luce con la
      // croce, la finestra e la porta con le cornici di pietra, i gradini e la ringhiera di ferro davanti. Tetto piano.
      id: 'santalucia', dentro: [0.5, 115], a: [-2.4, 120.3], b: [-3.3, 109], alto: 6.6, tetto: 'piano',
      colore: '#efebe1', soglia: 0.5,
      portale: { w: 1.0, h: 2.25, tipo: 'cornice', legno: '#5f675b', x: 3.0 },
      finestre: [[2.4, 3.9, 0.9, 1.15]],
      cornicione: { y: 6.3 },
      vela: { x: 0.9, z: 0, w: 1.7, h: 2.5, luci: 1, croce: true },
      gradini: { n: 3, w: 1.9, fondo: 1.15, x: 3.0 },
      ringhiera: [[-0.6, 1.7, 2.2]],
    },
    // ── Sant'Agostino (subagente A, 10/12/2026) ──
    {
      // SANT'AGOSTINO (OSM kind=church tra Via San Vito Vecchio e Piazza Pellicciari), verso est-sud-est sulla piazzetta
      // (Street View, ottobre 2025: «6 Via S. Vito Vecchio», pano oilomcUhdv7VGZI3tS9-UQ e 6rAatdSJiZEj26H43JC5Yg;
      // «20 Piazza Pellicciari»). Facciata di pietra chiara a due ordini: quattro lesene sui piedistalli, fregio con
      // formelle e rosette, cornicione; finestra col timpanetto curvo, portale col frontone spezzato, due porte piccole,
      // due nicchie fra le targhe; in alto lo schermo col finto oculo ovale, le volute concave, i due vasi di pietra agli
      // angoli, il frontone triangolare con la croce e il galletto. Il campanile (cella con la campana e la balaustra,
      // cupolino, croce) sta sopra l'angolo del convento, a sinistra. Larghezza e quote dal raddrizzamento (18,75 m).
      id: 'agostino', dentro: [70, -131], a: [79.1, -145.5], b: [85.0, -127.7], alto: 12.8, tetto: 'capanna', falda: 2.4,
      frontone: false, colore: '#ebe4d2', muro: '#e4dac3', soglia: 0, senzaFinestre: true,
      lesene: [[-8.8, 1.1, 2.55], [-4.55, 1.3, 2.55], [4.55, 1.3, 2.55], [8.8, 1.1, 2.55]],
      cornicione: { y: 12.45 },
      speciale: 'agostino',
    },
    // ── Città ──
    {
      // SANTUARIO MADONNA DELLE GRAZIE (OSM w411139821), su Via Madonna della Grazia, verso sud-sud-ovest (foto su Commons;
      // Street View maggio 2025, «32 Via Madonna della Grazia»). In basso la fascia a bugnato col portale (lesene,
      // trabeazione con la targa, timpano con la lunetta dipinta), le porte laterali coi medaglioni; poi il fregio, le
      // tre torri a bugnato coi merli e gli stemmi, la cornice; in alto la grande aquila ad ali spiegate col rosone nel
      // petto, il coronamento con la mitra, gli scudi e i pinnacoli; dietro a sinistra il campanile con la cella, la
      // balaustra, il cupolino e la croce.
      id: 'grazie', nome: 'Santuario Madonna delle Grazie', a: [481.5, 898.5], b: [496.8, 888.5], alto: 11.6, tetto: 'piano',
      muro: '#e2d6bb', colore: '#e4d8bd', bugnato: { h: 4.7, conci: [0.95, 0.5] }, soglia: 0.3,
      portale: { w: 2.0, h: 3.6, tipo: 'timpano', legno: '#6b5236', lunetta: '#c98f86' },
      porte: [[-6.3, 1.1, 2.4, 0.15], [6.3, 1.1, 2.4, 0.15]],
      oculi: [[-6.3, 3.75, 0.5, 1, false, 1, true], [6.3, 3.75, 0.5, 1, false, 1, true]],
      fasce: [[4.7, 0.6]],
      cornicione: { y: 11.0 },
      gradini: { n: 2, w: 4.2, fondo: 0.9 },
      speciale: 'grazie',
    },
    {
      // GESÙ BUON PASTORE (OSM w328013129), su Via Guardialto, verso nord-est (Street View, ottobre 2025, «83 Via
      // Guardialto»): chiesa moderna col tetto piano e il cornicione, le lesene chiare con le finestre strette e alte tra
      // l'una e l'altra, il portale vetrato al centro, due gradini, il muretto con la cancellata verde e il cancello.
      id: 'buonpastore', nome: 'Chiesa Gesù Buon Pastore', a: [1086.5, -170.0], b: [1076.1, -159.2], alto: 9.0, tetto: 'piano',
      muro: '#e6dbc4', colore: '#e8ddc7', soglia: 0.34,
      portale: { w: 2.8, h: 3.4, tipo: 'vetro' },
      cornicione: { y: 8.5 },
      gradini: { n: 2, w: 5.2, fondo: 1.0 },
      recinto: { z: 7.2, colore: '#3e6a4a', muro: 0.6, varco: 2.2 },
      speciale: 'buonpastore',
    },
    {
      // SANTI PIETRO E PAOLO (OSM w411139942; nome spostato dalla pipeline), su Via Falcone e Borsellino (Street View,
      // aprile 2025): chiesa moderna coi muri di pietra chiara a corsi, l'ingresso vetrato alto e stretto e il grande tetto
      // a otto falde (satellite) con la lanterna e la croce in cima.
      id: 'pietropaolo', nome: 'Santi Pietro e Paolo', a: [1074.8, 1138.5], b: [1081.0, 1148.1], alto: 7.0, tetto: 'piano',
      muro: '#e4dac6', colore: '#e6dcc8', conci: [1.6, 0.45], soglia: 0.17,
      portale: { w: 1.3, h: 4.6, tipo: 'vetro' },
      gradini: { n: 1, w: 3.0, fondo: 0.8 },
      speciale: 'pietropaolo', tenda: { c: [1063, 1146], r: 11.5, h: 12.0 },
    },
    {
      // SPIRITO SANTO (OSM w1152762610; chiesa dalla pipeline, prima era una casa), tra Via Tiziano e Via Bari (Street View,
      // ottobre 2025): volumi bianchi col tetto piano, l'ingresso vetrato e la grande parete curva color ruggine a vela,
      // alta verso nord-ovest accanto all'ingresso (foto di fianco e ombra sul satellite), con l'alta croce su un palo.
      id: 'spiritosanto', nome: 'Chiesa Dello Spirito Santo', a: [1721.8, 165.0], b: [1716.8, 159.2], alto: 8.0, tetto: 'piano',
      muro: '#efede6', colore: '#f1efe8', soglia: 0.2,
      portale: { w: 3.0, h: 3.2, tipo: 'vetro' },
      speciale: 'spiritosanto', vela: { arco: [[1713, 165], [1725.5, 150.5], [1741, 138]], h: [18.5, 11.0, 6.5] },
    },
    {
      // MATER ECCLESIAE E SAN MATTEO (OSM w411139947), su Via Ciro Menotti (Street View, ottobre 2025, «15 Via Ciro
      // Menotti»): muro di grandi conci squadrati color sabbia con le finestre strette a lamelle; dietro il campanile
      // quadrato bianco con la cella aperta e la croce e il tamburo curvo rivestito di conci.
      id: 'matteo', nome: 'Parrocchia Mater Ecclesiae e San Matteo', a: [575.56, 347.5], b: [575.04, 337.7], alto: 8.5,
      tetto: 'piano', muro: '#d8c69f', colore: '#d9c7a1', conci: [1.0, 0.5],
      finestre: [[-2.6, 1.6, 0.55, 2.7, 'lamelle'], [1.4, 1.6, 0.55, 2.7, 'lamelle']],
      speciale: 'matteo', torre: { c: [580.5, 344], lato: 2.8, h: 7.0 }, tamburo: { c: [587, 328], r: 9.6, h: 2.8 },
    },
    {
      // SS. CROCIFISSO E SAN SEBASTIANO (OSM r6148330), su Via San Sebastiano, verso ovest-sud-ovest (Street View, ottobre
      // 2025, «148 Via S. Sebastiano»): il lungo fronte del convento, imbiancato, a due piani con le finestre in file
      // regolari, la fascia e il cornicione; il portale ad arco della chiesa, la croce di pietra sul piedistallo davanti e
      // il muretto con la ringhiera lungo la via. Il campanile non si vede: non c'è.
      id: 'crocifisso', nome: 'SS. Crocifisso e San Sebastiano', a: [409.4, -550.7], b: [422.2, -602.1], alto: 10.6, tetto: 'piano',
      muro: '#ece9e0', colore: '#eeebe2', soglia: 0.17,
      portale: { w: 1.6, h: 2.6, tipo: 'arco', legno: '#6a5038', x: 1.5 },
      filari: [[6.3, 1.0, 1.45, 4.4, -24.5, 24.5, [1.5]], [2.3, 0.75, 0.95, 4.4, -24.5, 24.5, [1.5]]],
      fasce: [[5.0, 0.28]],
      cornicione: { y: 10.2 },
      gradini: { n: 1, w: 2.6, fondo: 0.7, x: 1.5 },
      croci: [[-3.2, 4.0, 2.4]],
      recinto: { z: 7.6, colore: '#2b2723', muro: 0.9, varco: 2.0, varcoX: 1.5 },
    },
    {
      // SAN DOMENICO (OSM r6148327, la chiesa col convento attorno al chiostro), su Piazza Cavour e Via Chieli, verso ovest
      // (foto di un utente su Google Maps, ottobre 2024; satellite): facciata a capanna di conci color ocra con la croce
      // in cima, il rosone, il portale con la lunetta, tre finestrelle; a sinistra, sull'ala del convento, il campanile a
      // vela a due luci con la croce. Nel diorama Via Chieli passa a 30 cm dalla facciata: niente gradini.
      id: 'sandomenico', nome: 'San Domenico', a: [529.0, -80.6], b: [526.8, -90.8], avanti: 0.4, alto: 11.2, tetto: 'piano',
      muro: '#d6bf93', colore: '#d6bc8e', conci: [0.9, 0.45], frontone: { h: 3.4 }, navata: 36, croceCima: true, soglia: 0,
      portale: { w: 1.6, h: 3.0, tipo: 'arco', legno: '#6d4f33' },
      rosone: [0, 8.6, 1.05, 16],
      finestre: [[-3.6, 4.4, 0.6, 0.9], [-3.6, 7.4, 0.6, 1.0], [3.6, 7.4, 0.6, 1.0]],
      vela: { x: -7.6, z: -1.2, w: 3.2, h: 4.6, luci: 2, croce: true },
    },
  ],

  /** La riga della chiesa: per nome (città) o per il punto dentro la sagoma (centro storico). */
  of(outer, name) {
    return this.list.find((S) => (S.nome ? S.nome === name : S.dentro && Plane.contains(outer, S.dentro[0], S.dentro[1]))) ?? null;
  },

  /** Assi della facciata: punto medio M, normale verso l'esterno n, direzione t (verso destra), larghezza w. */
  axes(S) {
    const w = Math.hypot(S.b[0] - S.a[0], S.b[1] - S.a[1]), t = [(S.b[0] - S.a[0]) / w, (S.b[1] - S.a[1]) / w];
    const n = [t[1], -t[0]], k = S.avanti ?? 0;                     // `avanti`: il piano della facciata davanti ai capi
    return { M: [(S.a[0] + S.b[0]) / 2 + n[0] * k, (S.a[1] + S.b[1]) / 2 + n[1] * k], n, t, w };
  },

  /** Quota della strada davanti al centro della facciata. */
  street(S) {
    const { M, n } = this.axes(S);
    return Terrain.heightAt(M[0] + n[0] * 1.5, M[1] + n[1] * 1.5);
  },

  /**
   * Il tetto a capanna sulla facciata (come Buildings.gableOnFootprint): quota della falda in x, dalla sagoma e
   * dalla quota dei muri. Restituisce null se la chiesa ha il tetto piano.
   */
  gable(S, outer, top) {
    if (S.frontone?.h) {                                    // frontone libero sopra un tetto piano: triangolo sulla facciata
      const hw = this.axes(S).w / 2;
      return { rise: S.frontone.h, at: (x) => top + S.frontone.h * Math.max(0, 1 - Math.abs(x) / hw), apex: 0 };
    }
    if (S.tetto !== 'capanna') return null;
    const { M, t } = this.axes(S), r = Plane.orientedRect(outer), rise = S.falda ?? Math.min(4.5, r.hw * 0.7);
    const across = (x) => (M[0] + t[0] * x - r.c[0]) * r.v[0] + (M[1] + t[1] * x - r.c[1]) * r.v[1];
    const tv = t[0] * r.v[0] + t[1] * r.v[1];
    return { rise, at: (x) => top + rise * Math.max(0, 1 - Math.abs(across(x)) / r.hw), apex: Math.abs(tv) > 0.2 ? -across(0) / tv : null };
  },
};

/**
 * SCUOLE (blocco N3): una riga per le scuole viste su Street View (fonti nel README). muro: il colore; finestre: il codice
 * delle finestre a nastro dello shader (bit: 1 montanti verdi, 2 a gruppi di tre luci, 4 tapparelle; senza il campo le
 * finestre delle palazzine); recinto: 'sbarre' (alta, grigia), 'muro' (muretto con la ringhiera), 'azzurro', se no la
 * recinzione verde; scale: scale antincendio di acciaio a zig-zag (-1 a sinistra, 1 a destra della fronte); tettoia:
 * 'curva' sull'ingresso; vecchia: nel centro storico (edificio «pubblico» nei dati); palazzo: la scuola sta al piano terra
 * di un palazzo di abitazioni, resta solo l'etichetta (niente campo, pennoni e recinzione); cortile (blocco 4.10): ingresso,
 * cortile e cancello disegnati a mano da Street View (Details.scuolaScacchi); liscia: niente balconi; bosco (blocco 4.12):
 * fronte, muretto e filare disegnati a mano da Street View (Details.scuolaBosco).
 */
const SCUOLE = {
  'Liceo scientifico G. Tarantino': { muro: '#e2ded5', finestre: 2, recinto: 'sbarre' },                  // SV mag 2022
  'ITT Bachelet · IPSIA G. Galilei': { muro: '#d6d4cf', finestre: 0, scale: [-1, 1] },                    // SV apr 2025
  'Scuola media Don E. Montemurro': { muro: '#ece7d9', finestre: 3, recinto: 'muro' },                    // SV mag 2025
  'Scuola primaria Don Saverio Valerio': { muro: '#c8794c', finestre: 2, tettoia: 'curva', scale: [-1] },  // SV ott 2025
  'Scuola secondaria N. Ingannamorte': { muro: '#ddd6c6', finestre: 4, recinto: 'muro' },                 // SV mag 2025
  'Circolo didattico Savio-Fiore': { muro: '#ede6d5', recinto: 'azzurro' },                               // SV ott 2025, da lontano
  'Scuola primaria Michele Soranno': { muro: '#b65c40' },                                                  // SV ott 2025, da lontano
  'Scuola secondaria Benedetto XIII': { vecchia: true, unico: true, muro: '#ded9cb', tetto: 'coppi' },    // SV mag 2025, Via Libertà 2 (corpo unico chiaro coi coppi)
  'Liceo linguistico G. Tarantino': { palazzo: true },                                                     // SV mag 2022, Via Mameli
  "Scuola dell'infanzia Alla Fine dell'Arcobaleno": { palazzo: true },                                     // Via Vespucci
  'Scuola media Santomasi': { muro: '#e2dccd' },                                                           // SV ott 2025, Corso Aldo Moro 51
  "Scuola primaria e dell'infanzia A. Scacchi": { vecchia: true, muro: '#ecdcaa', cortile: true },         // SV ott 2025, Corso Aldo Moro 6
  'Circolo didattico San Giovanni Bosco': { vecchia: true, unico: true, liscia: true, bosco: true, muro: '#ecbfa9' },   // SV ott 2025, «34 Corso Vittorio Emanuele»: corpo unico rosa salmone, senza balconi (Details.scuolaBosco)
  'Scuola primaria Padre Pio': { muro: '#888c8f', finestre: 1, recinto: 'muro' },                          // GravinaLife (scuola via Guardialto 78): intonaco grigio, infissi verdi, muretto con ringhiera
  'Scuola primaria Tommaso Fiore': { muro: '#ede8de', finestre: 2, recinto: 'azzurro' },                   // cdsaviofiore.edu.it foto plesso Fiore (Via F.lli Cervi 16): intonaco chiaro, finestre a 3 luci, cancello azzurro
};

const Details = {
  build(network, landmarks, tops) {
    this.net = network;
    this.tb = new TriBuilder();
    const C = (h) => new THREE.Color(h);
    this.col = {
      stone: C(PALETTE.stone), light: C('#ecdcb2'), dark: C(PALETTE.stoneDark), hole: C(PALETTE.cave),
      door: C('#4a2e1c'), bone: C('#f3ecdb'), bear: C('#5a3d27'), water: C('#7fb2ad'), iron: C('#2b2723'),
    };
    this.lanterns = [];
    this.keepOut = [];                   // zone senza finestre: davanti a portali e rilievi
    this.senzaGiardini = [];             // blocco 4.10: zone senza i giardinetti delle unità (Villette._gardens), { c, r }

    // Chiese: portale con timpano, gradino e oculo sul lato che guarda la via.
    GEO.buildings.forEach(([kind, nameIdx, , rings], index) => {
      const name = DATA.name(nameIdx);
      if (kind !== 1 || Buildings.rockChurches.has(index)) return;   // le chiese rupestri hanno il fronte scavato
      const outer = DATA.pairs(rings[0]);
      const facade = FACCIATE.of(outer, name);                       // blocco N3: facciata rifatta dalle foto
      if (facade) { this.facciata(facade, outer); return; }
      const purgatorio = name === 'Santa Maria del Suffragio', sanFrancesco = name === 'Chiesa San Francesco';
      // Il Purgatorio si apre sul lato corto a sud, su Piazza Notar Domenico, dove i dati segnano la chiesa;
      // San Francesco sul Larghetto, a ovest-nord-ovest (blocco D, Street View).
      const front = this.frontEdge(outer, 5, purgatorio ? DATA.locate('Chiesa del Purgatorio') : sanFrancesco ? [202.2, 234.7] : null);
      if (!front) return;
      const f = this.frame(front);
      const big = Math.abs(Plane.signedArea(outer)) > 250;
      if (purgatorio) this.purgatorio(f);
      else this.churchPortal(f, big, !sanFrancesco);
      if (sanFrancesco) this.sanFrancescoFront(f, front.len);
      this.keepOut.push({ M: f.M, n: f.n, half: purgatorio ? 3.4 : big ? 2.6 : 2.2, top: f.ground + (purgatorio ? 9.6 : big ? 10.5 : 8.5) });
    });

    // Blocco N3: Benedetto XIII e San Giovanni Bosco (edifici «pubblici» nei dati del centro storico) sono scuole
    GEO.buildings.forEach(([kind, nameIdx, , rings]) => {
      const name = DATA.name(nameIdx);
      if (kind !== 5 || !SCUOLE[name]?.vecchia) return;
      if (SCUOLE[name].cortile) this.scuolaScacchi();                                   // blocco 4.10: ingresso, cortile e cancello rifatti a mano
      else if (SCUOLE[name].bosco) this.scuolaBosco(tops.get(name)?.top);               // blocco 4.12: fronte, muretto e filare
      else this.school({ rings: [DATA.pairs(rings[0])], name });
    });

    // Chiesa del Gesù (nei dati è una casa): facciata bianca con il timpano e tre oculi (foto su Commons)
    const gesu = DATA.building('Chiesa del Gesù'), gesuTop = tops.get('Chiesa del Gesù')?.top;
    if (gesu && gesuTop) this.gesuFront(DATA.pairs(gesu[3][0]), gesuTop);

    // Palazzi: cornicione, fascia marcapiano e portale in bugnato.
    // lavoro-mappa: il Museo ora è diviso nelle case della CTR (tetti a quote diverse): niente cornicione unico né bugnato
    // (Street View del blocco 4.11: il portale è liscio, lo disegna luoghiCultura)
    for (const name of ['Palazzo Ducale Orsini']) {
      const b = DATA.building(name), top = tops.get(name)?.top;
      if (b && top) this.palazzo(DATA.pairs(b[3][0]), top);
    }

    const lm = (id) => landmarks.find((l) => l.id === id);
    if (lm('fontana')) this.fountain(lm('fontana').at);
    // Blocco D: Porta San Michele e Piazza Scacchi, Quattro Fontane, facciata di San Francesco
    this.portaSanMichele(tops);
    this.piazzaScacchi();
    this.luoghiCultura(tops);                 // blocco N7: cinema, teatri e luoghi della cultura
    this.torreOrologio();                     // zona-villa: la chiesa con la torre dell'orologio su Viale Orsini
    this.viaGiudiceMontea();                  // blocco 4.3: parapetto di Via giudice Montea (blocco 4.11: tolte case e puntelli)
    if (lm('quattrofontane')) this.quattroFontane(lm('quattrofontane').at);
    for (const [e, n] of GEO.views) this.railing(e, n);
    this.cityPlaces();
    this.bosco();
    this.botromagno();
    this.stadio();
    this.campiSportivi();                 // blocco 4.3: campi da calcio e calcetto delle chiese/oratori (senza etichetta)
    this.fiera();
    this.villaComunale();                 // blocco M2: Monumento ai Caduti, panchine e fontane della Villa
    this.villaAiuole();                   // zona-villa: aiuole e siepi basse della Villa (Earth 3D)
    this.robinson();                      // blocco M2: Pineta e Parco Robinson
    this.colaCola();                      // blocco M2: monumento alla Cola Cola, Via Bari
    this.arredo();                        // blocco N1: fontanine, panchine, alberelli, statua, lampioni del centro storico
    this.vieDalVero();                    // blocco 4.13: alberi, lampioni e arredi delle vie viste su Street View
    this.sanMichele();                    // blocco N2: terrazza, portico, ossario e ponticello di San Michele delle Grotte
    this.fondovico();                     // blocco N2: Piazzetta Fondovico, orti e macchia del rione, Hortus
    this.dirupoCattedrale();              // lavoro-mappa: dirupo, sagrato col balconcino e giardino murato dietro la Cattedrale
    this.stairs();
    this.portaPurgatorio();               // lavoro-mappa: portale laterale in Via Abbrazzo D'Ales
    this.prospetti();                     // lavoro-mappa: fronti rilevati su Street View (PROSPETTI)
    this.domenicane();                    // chiesa e scalinata delle Domenicane
    this.placeLanterns(landmarks.filter((l) => l.card !== false));
    Buildings.clearWindows(this.keepOut);

    const mesh = new THREE.Mesh(this.tb.build(), vertexColorMaterial({ roughness: 0.85 }));
    mesh.castShadow = mesh.receiveShadow = true;
    const group = new THREE.Group();
    group.name = 'dettagli';
    group.add(mesh, ...this.lanternMeshes());
    return group;
  },

  /**
   * PORTA LATERALE DEL PURGATORIO sul fianco est, in Via Abbrazzo D'Ales (lavoro-mappa; Street View «1 Via Abbrazzo D'Ales»,
   * ott 2025): portale di pietra con due colonne a rocchetti (tamburi larghi e stretti alternati), trabeazione scolpita,
   * timpano e tre gradini; all'angolo sud la lesena col cornicione e il pluviale.
   */
  portaPurgatorio() {
    const M = [134.05, 15.8], f = wallFrame(this.near(M), M, [1, 0]), y = Terrain.heightAt(135.6, 15.8);
    const C = (h) => new THREE.Color(h), tufo = C('#d8c49a'), chiaro = C('#e6d6b0'), legno = C('#4a3a26'), ferro = C('#2b2723');
    for (let k = 0; k < 3; k++) f.box(2.9 - k * 0.12, 0.17, 0.85 - k * 0.24, C('#a8997c'), 0, y + k * 0.17, (0.85 - k * 0.24) / 2);
    const y0 = y + 0.5;
    f.box(1.3, 2.75, 0.06, legno, 0, y0, 0.08);                                   // porta
    f.box(1.7, 0.28, 0.2, chiaro, 0, y0 + 2.75, 0.14);                            // architrave
    for (const sd of [-1, 1]) {
      const x = sd * 0.98;
      f.box(0.52, 0.45, 0.4, tufo, x, y0, 0.2);                                   // piedistallo
      let yy = y0 + 0.45;
      for (let k = 0; k < 11; k++) {                                              // rocchetti
        const r = k % 2 ? 0.14 : 0.21, h = k % 2 ? 0.13 : 0.23;
        f.add(new THREE.CylinderGeometry(r, r, h, 8), k % 2 ? chiaro : tufo, x, yy + h / 2, 0.24);
        yy += h;
      }
      f.box(0.48, 0.2, 0.42, chiaro, x, yy, 0.22);                                // capitello
    }
    const t = y0 + 0.45 + 6 * 0.23 + 5 * 0.13 + 0.2;                              // sopra i capitelli
    f.box(2.5, 0.46, 0.3, tufo, 0, t, 0.17);                                      // fregio
    for (let k = -4; k <= 4; k++) f.box(0.07, 0.3, 0.05, chiaro, k * 0.24, t + 0.08, 0.34);
    f.box(2.8, 0.16, 0.52, chiaro, 0, t + 0.46, 0.28);                            // cornice
    for (const sd of [-1, 1]) f.box(1.38, 0.15, 0.46, chiaro, sd * 0.68, t + 0.86, 0.25, -sd * 0.42);   // timpano
    f.box(0.5, 0.35, 0.12, tufo, 0, t + 0.62, 0.1);
    // angolo sud: lesena alta col cornicione e pluviale
    const S = [135.9, 4.2], g = wallFrame(this.near(S), S, [1, 0]), ys = Terrain.heightAt(137.3, 4.2);
    g.box(1.6, 12.4, 0.3, chiaro, 0, ys - 0.2, 0.05);
    g.box(1.9, 0.5, 0.55, tufo, 0, ys + 11.4, 0.15);
    g.box(1.75, 0.9, 0.45, tufo, 0, ys - 0.2, 0.1);
    g.add(new THREE.CylinderGeometry(0.07, 0.07, 11, 6), ferro, -0.55, ys + 5.5, 0.28);
    this.keepOut.push({ M, n: [1, 0], half: 2, top: y + 7 });
  },

  /**
   * La chiesa delle Domenicane (monastero di Santa Maria) in fondo a Piazza Benedetto XIII, misurata sulla foto raddrizzata
   * (SV «20 Piazza Benedetto XIII», mag 2025): scalinata a ventaglio, portale col timpano, due ovali, finestra mistilinea e
   * il frontone a volute con le due statue verdi. x in metri dal portale (a destra = nord), y sopra la strada.
   */
  domenicane() {
    const a = [6.9, -27.4], b = [5.6, -16.35], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const n = [t[1], -t[0]], M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], g = Terrain.heightAt(M[0] + n[0] * 4.5, M[1] + n[1] * 4.5);
    const far = wallFrame(Tiles.builderAt(...M, 'edifici'), M, n), f = wallFrame(this.near(M), M, n), C = (h) => new THREE.Color(h);
    const white = C('#efe8d6'), stone = C('#e2d6b8'), upper = C('#ddd3ba'), shade = C('#c9bc9b'), dark = C('#2f2b26');
    const door = C('#566e5c'), verde = C('#5f9c86'), iron = C('#2b2723');
    const slab = (to, pts, depth, color, y, z) => {   // lastra sagomata sul muro
      const sh = new THREE.Shape(); sh.moveTo(...pts[0]);
      for (const q of pts.slice(1)) q.length === 4 ? sh.quadraticCurveTo(...q) : sh.lineTo(...q);
      sh.closePath();
      to.add(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 6 }), color, 0, y, z);
    };
    const disc = (to, rx, ry, color, x, y, z) => to.add(new THREE.CylinderGeometry(1, 1, 0.06, 16).rotateX(Math.PI / 2).scale(rx, ry, 1), color, x, y, z);
    const ring = (rx, ry, color, x, y, z) => f.add(new THREE.TorusGeometry(1, 0.16, 4, 18).scale(rx, ry, 0.8), color, x, y, z);
    // muro, zoccolo e corpo della navata dietro
    far.box(L, 13.8 + 1.2, 0.5, white, 0, g - 1.2, -0.17);
    far.box(L, 6.8, 7, white, 0, g + 6.6, -3.9);
    far.box(L, 0.25, 7, C('#b09a7c'), 0, g + 13.4, -3.9);
    f.box(L, 3.4, 0.14, stone, 0, g - 1.1, 0.1);
    // lesene corinzie e trabeazione
    for (const x of [-4.8, 4.5]) {
      f.box(1.35, 8.7, 0.2, stone, x, g + 2.3, 0.16);
      f.box(1.5, 0.75, 0.28, shade, x, g + 11, 0.2);
      f.box(1.7, 0.18, 0.4, stone, x, g + 11.75, 0.22);
    }
    for (const x of [-3.85, 3.65]) f.box(0.28, 9.6, 0.12, stone, x, g + 2.3, 0.14);
    far.box(L + 0.1, 0.35, 0.3, stone, 0, g + 12.05, 0.18);
    far.box(L + 0.4, 0.3, 0.55, shade, 0, g + 13.15, 0.28);
    far.box(L + 0.8, 0.35, 0.8, stone, 0, g + 13.45, 0.4);
    // i due ovali con l'inferriata
    for (const x of [-2.5, 2.7]) {
      disc(f, 0.64, 0.94, dark, x, g + 10.5, 0.12);
      ring(0.72, 1.02, stone, x, g + 10.5, 0.16);
      for (const k of [-0.25, 0.25]) f.box(0.05, 1.7, 0.03, iron, x + k, g + 9.65, 0.17);
      f.box(1.2, 0.05, 0.03, iron, x, g + 10.5, 0.17);
    }
    // portale: battenti di bronzo verde, stipiti, semicolonne, trabeazione, stemma e timpano
    f.box(1.9, 4.1, 0.08, door, 0, g + 2.35, 0.16);
    f.box(0.07, 4.1, 0.03, iron, 0, g + 2.35, 0.21);
    for (let y = 3; y < 6.2; y += 0.65) f.box(1.9, 0.05, 0.02, iron, 0, g + y, 0.21);
    for (const sd of [-1, 1]) {
      f.box(0.3, 4.3, 0.18, stone, sd * 1.12, g + 2.35, 0.2);
      f.box(0.42, 4.1, 0.34, stone, sd * 1.7, g + 2.35, 0.26);
      f.box(0.6, 0.45, 0.44, shade, sd * 1.7, g + 6.45, 0.3);
    }
    f.box(2.5, 0.3, 0.2, stone, 0, g + 6.45, 0.2);
    f.box(4.1, 0.3, 0.38, stone, 0, g + 6.9, 0.26);
    f.box(3.8, 0.75, 0.2, white, 0, g + 7.2, 0.18);
    f.box(4.6, 0.28, 0.55, stone, 0, g + 7.95, 0.34);
    slab(f, [[-2.35, 0], [2.35, 0], [0, 1.6]], 0.45, stone, g + 8.2, 0.08);
    slab(f, [[-1.65, 0.2], [1.65, 0.2], [0, 1.3]], 0.05, shade, g + 8.2, 0.54);
    f.add(new THREE.SphereGeometry(0.55, 6, 4).scale(1, 1.15, 0.45), shade, 0, g + 7.35, 0.34);
    f.box(0.6, 0.25, 0.3, stone, 0, g + 7.95, 0.5);
    // scalinata a ventaglio: dodici gradini, il più basso largo nove metri
    for (let i = 0; i < 12; i++) {
      const w = 2.4 + ((11 - i) * 2.3) / 11, d = 0.7 + (11 - i) * 0.27, y = 0.196 * (i + 1);
      const sh = new THREE.Shape(); sh.moveTo(-w, 0);
      for (let k = 1; k <= 12; k++) {
        const c = -Math.cos((Math.PI * k) / 12), s = Math.sin((Math.PI * k) / 12);
        sh.lineTo(w * Math.sign(c) * Math.abs(c) ** 0.65, d * Math.max(s, 0) ** 0.65);
      }
      sh.closePath();
      far.add(new THREE.ExtrudeGeometry(sh, { depth: i ? 0.26 : y + 0.8, bevelEnabled: false }).rotateX(Math.PI / 2), i % 2 ? C('#cdc2a6') : C('#d6ccb2'), 0, g + y, 0.08);
    }
    // frontone: specchiatura bassa, campata centrale alta e volute
    far.box(10.2, 4.2, 0.45, upper, -0.1, g + 13.8, -0.1);
    far.box(4.2, 2.9, 0.45, upper, 0.1, g + 18, -0.1);
    slab(far, [[-4.4, 0], [-2, 0], [-2, 2.5], [-2.3, 0.4, -4.4, 0]], 0.35, upper, g + 18, -0.2);
    slab(far, [[4.4, 0], [2.2, 0], [2.2, 2.5], [2.4, 0.4, 4.4, 0]], 0.35, upper, g + 18, -0.2);
    for (const [x, h] of [[-4.65, 4.2], [-1.65, 6.9], [1.8, 6.9], [4.55, 4.2]]) f.box(0.75, h, 0.16, stone, x, g + 13.8, 0.18);
    for (const x of [-3.3, 3.45]) f.box(3.4, 0.25, 0.35, stone, x, g + 17.8, 0.24);
    far.box(4.9, 0.35, 0.6, stone, 0.1, g + 20.8, 0.08);
    slab(far, [[-1, 0], [1.2, 0], [0.8, 0.55], [-0.6, 0.55]], 0.35, upper, g + 21.15, -0.2);
    for (const [x, y, w] of [[-2.75, 15.55, 1.5], [0.1, 16.5, 2.4], [3.05, 15.7, 1.5]]) { f.box(w, 0.3, 0.05, dark, x, g + y, 0.16); f.box(w + 0.2, 0.14, 0.25, stone, x, g + y + 0.3, 0.2); }
    // finestra mistilinea e medaglione cieco
    disc(f, 0.98, 0.5, dark, 0.1, g + 14.45, 0.18); disc(f, 0.55, 0.58, dark, 0.1, g + 14.8, 0.18);
    ring(1.08, 0.6, stone, 0.1, g + 14.4, 0.16); ring(0.65, 0.68, stone, 0.1, g + 14.8, 0.15);
    ring(0.6, 0.6, stone, 0.1, g + 19.3, 0.18);
    disc(f, 0.48, 0.48, shade, 0.1, g + 19.3, 0.16);
    // statue di rame verde, pinnacoli e banderuola
    for (const x of [-4.65, 4.55]) {
      far.box(0.8, 0.5, 0.7, stone, x, g + 18, 0);
      far.add(new THREE.CylinderGeometry(0.16, 0.42, 1.1, 6), verde, x, g + 19.05, 0);
      far.add(new THREE.SphereGeometry(0.24, 6, 4), verde, x, g + 19.75, 0);
    }
    for (const x of [-1.65, 1.8]) far.add(new THREE.ConeGeometry(0.28, 0.9, 6), stone, x, g + 21.6, 0);
    far.box(0.07, 1.2, 0.07, iron, 0.1, g + 21.7, 0);
    f.box(0.7, 0.06, 0.06, iron, 0.1, g + 22.5, 0);
    this.keepOut.push({ M, n, half: L / 2 - 0.05, top: g + 23 });
  },

  /** Fronti rilevati su Street View (tabella PROSPETTI): muro e corpo si vedono anche da lontano, il resto da vicino. */
  prospetti() {
    const col = new Map(), C = (h) => col.get(h) ?? col.set(h, new THREE.Color(h)).get(h);
    const glass = C('#2f3438'), iron = C('#2b2723'), stone = '#e2d8c0', hole = C('#1d1a17');
    for (const F of PROSPETTI) {
      const [a, b] = [F.a, F.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const n = [t[1], -t[0]], M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const street = (x) => Terrain.heightAt(a[0] + t[0] * x + n[0] * 1.4, a[1] + t[1] * x + n[1] * 1.4);
      const g0 = street(L / 2), low = F.da ? g0 + F.da : Math.min(street(0.3), g0, street(L - 0.3)) - 0.8;
      // senza `alto`: il muro arriva alla gronda della casa dietro (CTR), letta tre volte lungo il fronte
      const gronda = (k) => Buildings.roofs.find((r) => Plane.contains(r.pts, a[0] + t[0] * L * k - n[0] * 0.7, a[1] + t[1] * L * k - n[1] * 0.7))?.wall;
      const hh = F.alto ?? [0.2, 0.5, 0.8].map(gronda).filter((v) => v !== undefined).sort((p, q) => p - q)[0] - g0;
      const alto = Number.isFinite(hh) ? Math.max(hh, 4) : 9, top = g0 + alto;
      const far = wallFrame(Tiles.builderAt(...M, 'edifici'), M, n), f = wallFrame(this.near(M), M, n), X = (x) => x - L / 2;
      const hb = F.base ? g0 + F.base[0] : low;
      if (F.base) far.box(L, hb - low, 0.16, C(F.base[1]), 0, low, 0.0);
      far.box(L, top - hb, 0.16, C(F.muro), 0, hb, 0.0);
      if (F.corpo) {   // il fronte è più alto della sagoma sotto: il corpo dietro, col suo tetto
        const [d, roof] = F.corpo, y0 = F.da ? low : top - Math.min(alto - 2, 4);
        far.box(L, top - 0.2 - y0, d, C(F.muro), 0, y0, -d / 2);
        far.box(L, 0.25, d, C(roof), 0, top - 0.25, -d / 2);
      }
      for (const [y, h, s, c] of F.cornici ?? []) f.box(L + s * 0.6, h, s, C(c ?? stone), 0, g0 + y, 0.08 + s / 2);
      for (const [x, y0, y1, w = 0.4, c] of F.lesene ?? []) f.box(w, y1 - y0, 0.12, C(c ?? stone), X(x), g0 + y0, 0.14);
      for (const o of F.apri ?? []) {
        for (const x of o.x) {
          const u = X(x), w = o.w, h = o.h, y = o.y === 0 ? street(x) : g0 + o.y;
          if (o.y && o.y + h > alto - 0.15) continue;
          const frame = o.c ? C(o.c) : null, fill = o.p ? C(o.p) : null;
          const arch = (r, hh, color, z, d = 0.06) => {   // sagoma ad arco alta hh, larga 2r
            const sh = new THREE.Shape();
            sh.moveTo(-r, 0); sh.lineTo(r, 0); sh.lineTo(r, hh - r); sh.absarc(0, hh - r, r, 0, Math.PI, false); sh.closePath();
            f.add(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 7 }), color, u, y, z);
          };
          if (o.t === 'arco' || o.t === 'loggia') {
            arch(w / 2 + 0.28, h + 0.28, C(o.c ?? stone), 0.08, 0.07);
            arch(w / 2, h, o.t === 'loggia' ? hole : fill ?? C('#5a3822'), 0.15, 0.03);
            if (o.t === 'arco' && !o.cieca) { f.box(w, 0.1, 0.04, C(o.c ?? stone), u, y + h - w / 2, 0.2); f.box(0.07, h - w / 2, 0.04, iron, u, y, 0.2); }
            continue;
          }
          if (o.t === 'oculo') {
            f.add(new THREE.CylinderGeometry(w / 2, w / 2, 0.06, 12).rotateX(Math.PI / 2), glass, u, y + w / 2, 0.14);
            f.add(new THREE.TorusGeometry(w / 2 + 0.08, 0.09, 4, 14), C(o.c ?? stone), u, y + w / 2, 0.16);
            continue;
          }
          const door = o.t === 'porta' || o.t === 'garage' || o.t === 'vetrina';
          if (frame || door) {
            const k = frame ?? C(stone), s = o.fr ?? 0.16;   // fr = spessore della cornice di pietra (default 0,16 m)
            for (const sd of [-1, 1]) f.box(s, h, 0.1, k, u + sd * (w / 2 + s / 2), y, 0.13);
            f.box(w + 2 * s, s * 1.3, 0.12, k, u, y + h, 0.14);
            if (!door) f.box(w + 2 * s + 0.1, 0.1, 0.18, k, u, y - 0.1, 0.17);
          }
          f.box(w, h, 0.05, o.t === 'porta' ? fill ?? C('#5a3822') : o.t === 'garage' ? fill ?? C('#8a8578') : o.t === 'cieca' ? fill ?? C(F.muro) : glass, u, y, 0.1);
          if (o.t === 'garage') for (let k = 0.3; k < h; k += 0.34) f.box(w, 0.04, 0.02, iron, u, y + k, 0.13);
          else if (o.t === 'porta') f.box(0.05, h, 0.02, iron, u, y, 0.13);
          else if (o.t !== 'cieca') {   // 'cieca': finestra murata, solo cornice e specchiatura
            if (fill) for (const sd of [-1, 1]) f.box(w * 0.46, h - 0.08, 0.05, fill, u + sd * w * 0.27, y + 0.04, 0.13);   // persiane
            else { f.box(0.06, h, 0.02, C(stone), u, y, 0.13); f.box(w, 0.05, 0.02, C(stone), u, y + h * 0.68, 0.13); }
          }
          if (o.tim) {
            const k = C(o.c ?? stone), yt = y + h + 0.3;
            if (o.tim === 'cappello') f.box(w + 0.6, 0.16, 0.3, k, u, yt, 0.22);
            else {
              const r = w / 2 + 0.18, sh = new THREE.Shape();
              sh.moveTo(-r, 0); sh.lineTo(r, 0);
              if (o.tim === 'lunetta') sh.absarc(0, 0, r, 0, Math.PI, false); else sh.lineTo(0, r * 0.65);
              sh.closePath();
              f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 7 }), k, u, yt, 0.1);
            }
          }
        }
      }
      for (const [x0, x1, y, d = 0.6, solaio, ring, mens] of F.balconi ?? []) {   // solaio e ringhiera: colori facoltativi; mens: assi delle mensole
        const w = x1 - x0, u = X((x0 + x1) / 2), yy = g0 + y, sl = C(solaio ?? stone), rg = ring ? C(ring) : iron;
        if (y > alto - 1.2) continue;
        if (d > 0.2) {
          f.box(w, 0.14, d, sl, u, yy - 0.14, 0.08 + d / 2);
          if (mens) for (const k of mens) f.box(0.2, 0.55, d * 0.7, sl, X(k), yy - 0.69, 0.08 + d * 0.35);   // mensole alle quote date
          else for (let k = x0 + 0.2; k < x1 - 0.1; k += Math.max(1, w - 0.4)) f.box(0.16, 0.35, d * 0.6, sl, X(k), yy - 0.45, 0.08 + d * 0.3);   // mensole
          for (const sd of [-1, 1]) f.box(0.04, 0.05, d, rg, u + sd * (w / 2 - 0.03), yy + 0.95, 0.08 + d / 2);
        }
        f.box(w, 0.06, 0.05, rg, u, yy + 0.95, 0.08 + d);
        const bars = Math.max(3, Math.round(w / 0.28));
        for (let k = 0; k <= bars; k++) f.box(0.035, 0.95, 0.035, rg, u - w / 2 + 0.02 + (k * (w - 0.04)) / bars, yy, 0.08 + d);
      }
      if (!F.da) this.keepOut.push({ M, n, half: L / 2 - 0.05, top: top + 1 });
    }
  },

  /**
   * Il lato della sagoma che guarda la via più vicina (lunghezza ≥ minLen),
   * oppure, se c'è, il lato più vicino al punto `near` (per esempio l'ingresso
   * segnato nei dati): { M: punto medio, n: normale esterna, len, clear: spazio libero davanti }.
   */
  frontEdge(outer, minLen, near = null) {
    const ccw = Plane.signedArea(outer) > 0;
    let best = null;
    for (let i = 0; i < outer.length; i++) {
      const P = outer[i], Q = outer[(i + 1) % outer.length];
      const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < minLen) continue;
      let nx = (Q[1] - P[1]) / len, nn = -(Q[0] - P[0]) / len;
      if (!ccw) { nx = -nx; nn = -nn; }
      const M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
      const road = this.net.closestSample(M[0] + nx * 1.5, M[1] + nn * 1.5);
      const clear = Math.hypot(road.edge.samples[road.i * 3] - M[0], -road.edge.samples[road.i * 3 + 2] - M[1]) - road.edge.width / 2;
      const score = near ? Math.hypot(M[0] - near[0], M[1] - near[1]) : road.d - Math.min(len, 14) * 0.25;
      if (!best || score < best.score) best = { score, M, n: [nx, nn], len, clear };
    }
    return best;
  },

  /**
   * Sistema locale su una facciata: x lungo il muro, y quota assoluta,
   * z verso l'esterno (0 = filo del muro). `ground` è la quota della strada.
   * Con `tb` si disegna in un altro raccoglitore (per esempio lo strato dei dettagli di un riquadro).
   */
  frame({ M, n, clear = 1 }, tb = this.tb) {
    const ground = Terrain.heightAt(M[0] + n[0] * 1.5, M[1] + n[1] * 1.5);
    return { ...wallFrame(tb, M, n), ground, clear, M, n };
  },

  /** Strato dei dettagli del riquadro che contiene il punto: si vede solo da vicino. */
  near([e, n]) { return Tiles.builderAt(e, n, 'dettagli'); },

  /** Il lato di edificio più vicino al punto, entro `max` m: { P, Q, M, n (verso l'esterno), len, index }. */
  wallNear(pt, max = 3) {
    let best = null;
    GEO.buildings.forEach(([, , , rings], index) => {
      const outer = DATA.pairs(rings[0]), ccw = Plane.signedArea(outer) > 0;
      for (let i = 0; i < outer.length; i++) {
        const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 1) continue;
        const t = clamp(((pt[0] - P[0]) * (Q[0] - P[0]) + (pt[1] - P[1]) * (Q[1] - P[1])) / (len * len), 0, 1);
        const d = Math.hypot(P[0] + (Q[0] - P[0]) * t - pt[0], P[1] + (Q[1] - P[1]) * t - pt[1]);
        if (d > max || (best && d >= best.d)) continue;
        const s = ccw ? 1 : -1;
        best = { d, P, Q, M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], n: [s * (Q[1] - P[1]) / len, -s * (Q[0] - P[0]) / len], len, index };
      }
    });
    return best;
  },

  /** Albero semplice (tronco e chioma a più volumi), per le aiuole delle piazze. */
  tree(tb, e, n, h, r, trunk, leaves, seed = 1, thick = 1) {
    const y = Terrain.heightAt(e, n), rnd = rng(seed);
    const t = new THREE.CylinderGeometry(0.16 * r * thick, 0.26 * r * thick, h * 0.55, 5); t.translate(e, y + h * 0.27, -n); tb.addGeometry(t, trunk);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.IcosahedronGeometry(r * (0.62 + rnd() * 0.25), 0);
      c.scale(1, 0.72, 1);
      c.translate(e + (rnd() - 0.5) * r * 0.9, y + h * (0.62 + rnd() * 0.2), -n + (rnd() - 0.5) * r * 0.9);
      tb.addGeometry(c, leaves[k % leaves.length]);
    }
  },

  /**
   * Facciata dipinta di un palazzo sulla piazza (blocco D, dalle foto e da Street View): intonaco
   * colorato, lesene d'angolo, marcapiani, cornicione, persiane verdi con il timpanetto, balconi
   * di ferro (lunghi sui piani in `long`: [piano, x da, x a]) e botteghe al piano terra. Toglie le
   * finestre generiche di quel muro. Solo da vicino.
   */
  paintedFront(w, top, { wall, long = [] }) {
    const tb = this.near(w.M), f = this.frame(w, tb), y = f.ground, L = w.len, H = CONFIG.buildings.floorHeight;
    const { light, iron } = this.col, shutter = new THREE.Color('#3f7a52'), shop = new THREE.Color('#6a635a');
    this.keepOut.push({ M: w.M, n: w.n, half: L / 2 + 0.3, top: top + 1 });
    f.box(L - 0.1, top - y + 0.8, 0.1, wall, 0, y - 0.8, 0.05);              // intonaco
    for (const s of [-1, 1]) f.box(0.55, top - y, 0.2, light, s * (L / 2 - 0.3), y, 0.1);   // lesene d'angolo
    f.box(L + 0.1, 0.45, 0.45, light, 0, top - 0.45, 0.22);                  // cornicione
    const floors = Math.max(1, Math.floor((top - y - 0.6) / H)), cols = Math.max(1, Math.floor((L - 1.6) / 3.2));
    const balcony = (x0, x1, by) => {
      f.box(x1 - x0, 0.16, 0.85, light, (x0 + x1) / 2, by, 0.45);
      f.box(x1 - x0, 0.07, 0.07, iron, (x0 + x1) / 2, by + 1.0, 0.85);
      for (let x = x0 + 0.1; x <= x1 - 0.09; x += 0.55) f.box(0.05, 1.0, 0.05, iron, x, by + 0.08, 0.85);
    };
    for (let k = 1; k < floors; k++) f.box(L - 0.5, 0.2, 0.16, light, 0, y + k * H - 0.1, 0.09);   // marcapiani
    for (let i = 0; i < cols; i++) {
      const x = -L / 2 + 0.8 + ((i + 0.5) * (L - 1.6)) / cols;
      f.box(1.6, 2.7, 0.06, shop, x, y, 0.12);                                // bottega
      for (let k = 1; k < floors; k++) {
        const wy = y + k * H + 0.2;
        f.box(1.35, 2.3, 0.06, light, x, wy - 0.1, 0.12);                     // cornice della porta-finestra
        for (const s of [-1, 1]) f.box(0.52, 2.1, 0.08, shutter, x + s * 0.33, wy, 0.15);   // persiane
        f.box(1.6, 0.3, 0.22, light, x, wy + 2.15, 0.16);                     // timpanetto
        if (!long.some(([fl]) => fl === k)) balcony(x - 0.85, x + 0.85, y + k * H);
      }
    }
    for (const [k, x0, x1] of long) if (k < floors) balcony(x0, x1, y + k * H);
    return f;
  },

  /**
   * PORTA SAN MICHELE (fonti nel README): in Piazza Scacchi, dove c'era la porta orientale della
   * città (in OSM la piazza ha i vecchi nomi Porta Regia e Porta San Tommaso). All'imbocco di Via
   * Matteotti, nella nicchia ad arco all'angolo del palazzo rosa, al primo piano, la statua di
   * San Michele del 1799: ali aperte e spada alzata. Di fronte, oltre il vicolo, il palazzo giallo.
   * I due palazzi sono nei dati (lati di edifici più lunghi); colori e balconi da Street View.
   */
  portaSanMichele(tops) {
    const top = (w) => tops.get(`#${w.index}`)?.top;
    const pink = this.wallNear([400.6, -21.4], 1.5), yellow = this.wallNear([391.4, -36], 1.5);
    if (yellow && top(yellow)) this.paintedFront(yellow, top(yellow), { wall: new THREE.Color('#e8c47c') });
    if (!pink || !top(pink)) return;
    // la nicchia sta vicino all'angolo sul vicolo: x negativo o positivo, quello verso Via Matteotti
    const L = pink.len, H = CONFIG.buildings.floorHeight, t = [-pink.n[1], pink.n[0]];
    const side = (403 - pink.M[0]) * t[0] + (-31 - pink.M[1]) * t[1] < 0 ? -1 : 1;
    const run = side < 0 ? [-L / 2 + 2.1, L / 2 - 0.9] : [-L / 2 + 0.9, L / 2 - 2.1];   // balconi lunghi, lontano dalla nicchia
    const f = this.paintedFront(pink, top(pink), { wall: new THREE.Color('#ecb8a4'), long: [[1, ...run], [2, ...run]] });
    const x = side * (L / 2 - 1.2), y = f.ground + H + 0.5, { light, hole } = this.col;
    const arch = (w, h, d) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 6 }); };
    f.add(arch(1.4, 2.5, 0.12), light, x, y - 0.15, 0.1);                   // cornice della nicchia
    f.add(arch(1.0, 2.1, 0.06), hole, x, y, 0.2);                            // fondo
    f.box(1.5, 0.22, 0.5, light, x, y - 0.3, 0.3);                           // mensola
    // San Michele: tunica dorata, ali chiare, braccio alzato con la spada, drago ai piedi
    const gold = new THREE.Color('#b8894a'), wing = new THREE.Color('#ece0c4'), skin = new THREE.Color('#d7ad86'), steel = new THREE.Color('#c9ccd0');
    f.box(0.62, 0.16, 0.34, new THREE.Color('#4d5a3a'), x, y - 0.08, 0.45);  // drago
    for (const s of [-1, 1]) f.box(0.12, 0.42, 0.14, gold, x + s * 0.09, y + 0.08, 0.45);
    f.box(0.4, 0.72, 0.24, gold, x, y + 0.48, 0.45);                          // tunica
    f.add(new THREE.IcosahedronGeometry(0.13, 0), skin, x, y + 1.33, 0.45);   // testa
    for (const s of [-1, 1]) f.box(0.08, 0.75, 0.34, wing, x + s * 0.27, y + 0.62, 0.3, -s * 0.35);   // ali
    f.box(0.09, 0.5, 0.09, gold, x + 0.28, y + 1.05, 0.5, -0.5);               // braccio alzato
    f.box(0.05, 0.7, 0.05, steel, x + 0.42, y + 1.35, 0.52);                   // spada
  },

  /**
   * PIAZZA SCACCHI (blocco D; posizioni: busto di Scacchi dal basamento in OSM w411138256,
   * il resto da Street View): a sud, sotto un grande ulivo in un'aiuola rotonda, il busto in
   * bronzo di Canio Musacchio su un blocco di pietra con la lapide e un muretto curvo alle spalle;
   * a nord il busto in pietra di Arcangelo Scacchi, su un alto piedistallo in un recinto di catene.
   * Lungo Via Garibaldi un'aiuola rialzata con gli alberi e le sedute di pietra; davanti al palazzo
   * rosa le fioriere tonde e i due pannelli con la pianta della città. Niente sulla carreggiata.
   */
  piazzaScacchi() {
    const C = (h) => new THREE.Color(h), { light, iron, stone } = this.col;
    const lawn = C('#7f9a4c'), curb = C('#e9dfc7'), bronze = C('#4b3c2c'), marble = C('#f0e9da');
    const olive = [C('#95a070'), C('#87935f'), C('#a0a97b')], leaves = [C('#6f8a45'), C('#627d3d')];
    const free = (e, n, m) => this.net.conformerClearance(e, n) > m && !Buildings.occupied(e, n);
    const cyl = (tb, r, h, e, n, y, color, seg = 12) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(e, y + h / 2, -n); tb.addGeometry(g, color); };

    // Aiuola rotonda con l'ulivo e il monumento a Canio Musacchio
    const A = [408, -40];
    if (free(...A, 5)) {
      const tb = this.near(A), y = Terrain.heightAt(...A);
      cyl(tb, 4.8, 0.32, ...A, y - 0.1, curb, 16);
      cyl(tb, 4.5, 0.36, ...A, y - 0.1, lawn, 16);
      // l'ulivo: tronco basso e storto, chioma larga a ciuffi argentati
      const O = [A[0] + 1.6, A[1] + 1.2], trunk = C('#6e5b45'), r = rng(7);
      const t1 = new THREE.CylinderGeometry(0.3, 0.45, 2.4, 6); t1.rotateZ(0.18); t1.translate(O[0], y + 1.2, -O[1]); tb.addGeometry(t1, trunk);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4, d = k ? 1.3 + r() * 0.9 : 0, c = new THREE.IcosahedronGeometry(1.1 + r() * 0.5, 0);
        c.scale(1, 0.65, 1);
        c.translate(O[0] + Math.cos(a) * d, y + 3 + r() * 1.1 - d * 0.25, -(O[1] + Math.sin(a) * d));
        tb.addGeometry(c, olive[k % 3]);
      }
      const d = [0.99, 0.14], f = wallFrame(tb, [A[0] - 2.4, A[1] - 1.3], d);   // lapide verso la piazza (est)
      f.box(1.5, 1.35, 1.0, C('#cdb58a'), 0, y, 0);                           // blocco di pietra
      for (let k = 0; k < 3; k++) f.box(k ? 0.8 : 1.1, 0.07, 0.04, C('#5a4a3a'), 0, y + 0.95 - k * 0.2, 0.52);   // lapide
      f.box(0.72, 0.42, 0.42, bronze, 0, y + 1.35, 0);                        // busto: spalle
      f.box(0.2, 0.16, 0.2, bronze, 0, y + 1.77, 0);
      f.add(new THREE.IcosahedronGeometry(0.22, 0), bronze, 0, y + 2.1, 0.02);
      for (let k = -3; k <= 3; k++) {                                         // muretto curvo alle spalle
        const a = Math.PI + k * 0.28, R = 1.9;
        f.add(new THREE.BoxGeometry(0.6, 0.85, 0.35).rotateY(a), C('#cdb58a'), Math.sin(a) * R, y + 0.42, Math.cos(a) * R);
      }
    }

    // Busto di Arcangelo Scacchi, rivolto verso le case della piazza (ovest)
    const S = [430.5, 29.6];
    if (free(...S, 1.6)) {
      const tb = this.near(S), y = Terrain.heightAt(...S), f = wallFrame(tb, S, [-0.96, 0.27]);   // x lungo il lato lungo del basamento
      f.box(3.9, 0.35, 3.0, curb, 0, y - 0.1, 0);                             // piattaforma
      for (const [px, pz] of [[-1.75, -1.3], [1.75, -1.3], [1.75, 1.3], [-1.75, 1.3]]) f.box(0.22, 0.75, 0.22, curb, px, y + 0.25, pz);
      for (const s of [-1, 1]) {                                              // catene
        f.box(3.5, 0.05, 0.05, iron, 0, y + 0.72, s * 1.3);
        f.box(0.05, 0.05, 2.6, iron, s * 1.75, y + 0.72, 0);
      }
      f.box(1.2, 0.35, 1.2, marble, 0, y + 0.25, 0);                           // piedistallo
      f.box(0.85, 2.1, 0.85, marble, 0, y + 0.6, 0);
      f.box(1.05, 0.22, 1.05, marble, 0, y + 2.7, 0);
      f.box(0.78, 0.5, 0.42, marble, 0, y + 2.92, 0);                          // busto
      f.box(0.2, 0.14, 0.2, marble, 0, y + 3.42, 0);
      f.add(new THREE.IcosahedronGeometry(0.23, 0), marble, 0, y + 3.72, 0.02);
      f.box(0.26, 0.24, 0.16, marble, 0, y + 3.42, 0.2);                       // barba
    }

    // Aiuola rialzata lungo Via Garibaldi, con gli alberi e le sedute di pietra
    const G = [[425, -28], [436, 10], [447, 56], [448, 64]];            // mezzeria di Via Garibaldi (OSM w295166976)
    let k = 0;
    for (let i = 0; i + 1 < G.length; i++) {
      const [e0, n0] = G[i], [e1, n1] = G[i + 1], L = Math.hypot(e1 - e0, n1 - n0), te = (e1 - e0) / L, tn = (n1 - n0) / L;
      for (let d = 0.5; d < L; d += 1, k++) {
        const e = e0 + te * d - tn * 5.2, n = n0 + tn * d + te * 5.2;          // 5,2 m a ovest della mezzeria
        if (n < -16 || n > 62 || Math.hypot(e - S[0], n - S[1]) < 3.4 || !free(e, n, 1.3)) continue;
        const tb = this.near([e, n]), y = Terrain.heightAt(e, n), f = wallFrame(tb, [e, n], [-tn, te]);
        // blocco N1: con le quote vere la via sale; l'aiuola la segue (pendenza lungo x, che va all'indietro sulla via)
        const sy = Terrain.heightAt(e - te * 0.5, n - tn * 0.5) - Terrain.heightAt(e + te * 0.5, n + tn * 0.5);
        f.box(1.05, 0.45, 2.2, curb, 0, y - 0.1, 0, 0, sy);
        f.box(1.05, 0.08, 1.9, lawn, 0, y + 0.35, 0, 0, sy);
        if (k % 4 !== 3) f.box(1.05, 0.42, 0.5, stone, 0, y - 0.05, 1.4, 0, sy);   // seduta sul lato della piazza
        if (k % 7 === 3) this.tree(tb, e - tn * 0.9, n + te * 0.9, 7, 1.5, C('#6b5840'), leaves, k);   // chioma fuori dalla carreggiata
      }
    }

    // Fioriere tonde e i due pannelli con la pianta della città, davanti al palazzo rosa
    const pink = this.wallNear([400.6, -21.4], 1.5);
    if (pink) {
      const t = [-pink.n[1], pink.n[0]];
      const at = (x, z) => [pink.M[0] + t[0] * x + pink.n[0] * z, pink.M[1] + t[1] * x + pink.n[1] * z];
      for (const x of [0.5, 2.6, 4.7]) {
        const p = at(x, 5.2);
        if (!free(...p, 0.8)) continue;
        const tb = this.near(p), y = Terrain.heightAt(...p);
        cyl(tb, 0.62, 0.62, ...p, y, C('#b3aa9a'), 8);
        const bush = new THREE.IcosahedronGeometry(0.55, 0); bush.scale(1, 0.6, 1); bush.translate(p[0], y + 0.8, -p[1]); tb.addGeometry(bush, leaves[0]);
      }
      const p = at(3.6, 6.6);
      if (free(...p, 1.4)) {
        const f = wallFrame(this.near(p), p, pink.n), y = Terrain.heightAt(...p);
        for (const s of [-1, 1]) {
          f.box(2.1, 1.5, 0.12, C('#3a2c24'), s * 1.12, y + 0.9, 0);            // pannello
          f.box(1.8, 1.2, 0.04, C('#9a7a52'), s * 1.12, y + 1.05, -0.08);       // pianta della città
          f.box(0.1, 2.5, 0.1, iron, s * 2.2, y, 0);
        }
      }
    }
  },

  /**
   * LUOGHI DELLA CULTURA (blocco N7: cinema, teatri, musei e biblioteche):
   *  - Cinema Teatro Mastrogiacomo, Cinema Teatro Centrone e Teatro Vida: funzioni a parte (blocco 4.10);
   *  - Fondazione Pomarici Santomasi (Via Museo 20): grande portone bugnato, stemma nobiliare scolpito, balcone nobile;
   *  - Gravina Sotterranea (Via Meucci / Rione Piaggio): portale ad arco in conci di tufo, cancellata, lanterna e targa in pietra;
   *  - Biblioteca Finia (Piazza Benedetto XIII): portale in pietra e targa storica.
   */
  luoghiCultura(tops) {
    const C = (h) => new THREE.Color(h), { light, iron, stone } = this.col;
    const gold = C('#cca84a'), dark = C('#202226'), glass = C('#3a4a58'), wood = C('#4a3525'), tufo = C('#d9caa5');

    // 1–3. Cinema Teatro Mastrogiacomo, Cinema Teatro Centrone e Teatro Vida (blocco 4.10: rifatti da foto e Street View)
    this.mastrogiacomo();
    this.centrone();
    this.teatroVida();

    // 4. FONDAZIONE PALAZZO POMARICI SANTOMASI (Via Museo 20). Blocco 4.11, Street View ottobre 2025 (pano «20 Via Museo»):
    // portale ad arco liscio con le lesene e la chiave, portone chiodato, balcone con la ringhiera; niente bugnato né stemma.
    // Il portale sta all'estremità ovest del fronte su Via Museo (civico 20: Google e Overture a [134.5, 119.6]), non più 17 m
    // più a est: x0 lo sposta lungo il muro (che ha il centro a [140.4, 120.4]).
    // lavoro-mappa (Earth da sud, 08/12/2026): il portale va a filo dello spigolo ovest del muro (x0 = −3,3; il muro è lungo 10 m):
    // più in là uscirebbe su Via Museo (simula). La porta-finestra alta contata su Earth a e = 134,1 sta in EARTH_FACCIATE.
    const santomasiWall = this.wallNear([140.4, 120.4], 3), x0 = -3.3;
    if (santomasiWall) {
      const tb = this.near(santomasiWall.M), f = this.frame(santomasiWall, tb), y = f.ground, { M, n } = santomasiWall;
      this.keepOut.push({ M: [M[0] - n[1] * x0, M[1] + n[0] * x0], n, half: 1.9, top: y + 6 });   // niente finestre sul portale
      const arch = (w, h, d) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 8 }); };
      f.add(arch(2.8, 3.8, 0.25), tufo, x0, y, 0.15);
      f.add(arch(2.1, 3.4, 0.12), wood, x0, y, 0.18);
      for (const s of [-1, 1]) f.box(0.32, 3.9, 0.12, tufo, x0 + s * 1.55, y, 0.2);   // lesene ai lati dell'arco
      f.box(0.3, 0.45, 0.2, tufo, x0, y + 3.5, 0.3);                               // chiave dell'arco
      f.box(3.2, 0.25, 0.95, stone, x0, y + 4.6, 0.55);                            // balcone con la ringhiera
      f.box(3.2, 1.0, 0.08, iron, x0, y + 4.85, 0.95);
      for (const s of [-1, 1]) f.box(0.08, 1.0, 0.95, iron, x0 + s * 1.55, y + 4.85, 0.55);
    }

    // 5. GRAVINA SOTTERRANEA (Via Meucci 10): blocco 4.11, tolto il portale con cancello e lanterna. In Via Meucci non passa
    // Street View (solo foto degli interni) e nessuna foto mostra l'ingresso: resta la scheda.

    // 6. BIBLIOTECA FINIA (Piazza Benedetto XIII, edificio 121): Street View ottobre 2025, scritta «BIBLIOTECA FINIA» sotto l'orologio
    const finiaWall = this.wallNear([108.8, -22.6], 3) ?? this.wallNear([104.7, -31.8], 3);
    if (finiaWall) {
      const tb = this.near(finiaWall.M), f = this.frame(finiaWall, tb), y = f.ground;
      const top = tops.get('#' + finiaWall.index)?.top ?? y + 9.8;
      const L = finiaWall.len, H = top - y;
      this.keepOut.push({ M: finiaWall.M, n: finiaWall.n, half: L / 2 + 0.3, top: top + 4.5 });
      const stoneLight = C('#eee5d0'), stoneWarm = C('#dfcaa5'), goldBronze = C('#4a3b2c'), creamClock = C('#faf6ed');

      // Paramento principale in pietra chiara levigata
      f.box(L - 0.05, H, 0.10, stoneLight, 0, y, 0.05);
      f.box(L + 0.15, 0.35, 0.30, stoneWarm, 0, top - 0.35, 0.15); // cornicione marcapiano superiore
      f.box(L + 0.05, 0.20, 0.20, stoneWarm, 0, y + 4.1, 0.10);   // fascia marcapiano intermedia

      // Scalinata d'onore in pietra a 4 gradini che scendono verso la piazza
      const stepW = 3.6, stepD = 0.32, stepH = 0.16;
      for (let s = 0; s < 4; s++) {
        f.box(stepW + (3 - s) * 0.35, stepH, stepD * (4 - s), stoneLight, 0, y - (s + 1) * stepH + 0.64, (stepD * (4 - s)) / 2 + 0.08);
      }

      // Portale barocco monumentale al piano terra
      f.box(2.3, 3.2, 0.18, stoneWarm, 0, y + 0.64, 0.12);
      f.box(1.7, 2.8, 0.08, wood, 0, y + 0.64, 0.16);
      f.box(2.7, 0.40, 0.32, stoneWarm, 0, y + 3.84, 0.16); // architrave modanata a orecchie

      // Grande stemma/cartiglio barocco scolpito in rilievo sopra il portale
      f.box(0.85, 1.10, 0.22, stoneWarm, 0, y + 4.40, 0.20);
      f.box(0.65, 0.85, 0.10, stoneLight, 0, y + 4.40, 0.28);   // blocco 4.11: lo stemma è di pietra (Street View ottobre 2025)
      f.add(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12).rotateX(Math.PI / 2), stoneWarm, 0, y + 5.0, 0.24);

      // 3 finestre centinate barocche al piano superiore con conchiglie scolpite
      const archWin = (w, h, d) => {
        const sh = new THREE.Shape();
        sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2);
        sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath();
        return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 10 });
      };
      for (const [wx, wy] of [[-2.3, y + 4.6], [0, y + 5.1], [2.3, y + 4.6]]) {
        // Mostra in pietra modanata e finestra archivoltata
        f.add(archWin(1.35, 2.3, 0.16), stoneWarm, wx, wy, 0.09);
        f.add(archWin(1.05, 2.0, 0.08), glass, wx, wy + 0.08, 0.14);
        f.box(1.55, 0.18, 0.32, stoneWarm, wx, wy, 0.16); // davanzale
        // Conchiglia barocca scolpita sotto il davanzale
        f.add(new THREE.CylinderGeometry(0.38, 0.12, 0.20, 12).rotateX(Math.PI / 2), stoneWarm, wx, wy - 0.22, 0.18);
        f.box(0.50, 0.12, 0.24, stoneWarm, wx, wy - 0.34, 0.16);
      }

      // Fastigio barocco sommitale (frontone mistilineo curvilineo)
      const gableH = 2.4;
      const shGable = new THREE.Shape();
      shGable.moveTo(-L / 2 + 0.4, 0);
      shGable.bezierCurveTo(-L / 4, 0.4, -L / 4, gableH * 0.7, -1.3, gableH * 0.95);
      shGable.lineTo(1.3, gableH * 0.95);
      shGable.bezierCurveTo(L / 4, gableH * 0.7, L / 4, 0.4, L / 2 - 0.4, 0);
      shGable.closePath();
      f.add(new THREE.ExtrudeGeometry(shGable, { depth: 0.20, bevelEnabled: false, curveSegments: 12 }), stoneLight, 0, top, 0.08);

      // Due pinnacoli a sfera su basamento agli spigoli del fastigio
      for (const s of [-1, 1]) {
        const px = s * (L / 2 - 0.5);
        f.box(0.40, 0.35, 0.40, stoneWarm, px, top, 0.14);
        f.add(new THREE.SphereGeometry(0.22, 10, 10), stoneWarm, px, top + 0.45, 0.14);
      }

      // Arcata cieca e grande orologio circolare
      f.add(new THREE.CylinderGeometry(1.05, 1.05, 0.22, 24).rotateX(Math.PI / 2), stoneWarm, 0, top + gableH * 0.45, 0.16);
      f.add(new THREE.CylinderGeometry(0.85, 0.85, 0.10, 24).rotateX(Math.PI / 2), creamClock, 0, top + gableH * 0.45, 0.24);
      // Lancette orologio scure
      f.box(0.06, 0.55, 0.04, dark, 0, top + gableH * 0.45 + 0.15, 0.28);
      f.box(0.38, 0.06, 0.04, dark, 0.12, top + gableH * 0.45, 0.28);

      // Campanile a vela centrale sommitale con campana in bronzo
      const bellH = 2.1, bellW = 2.4, bellY = top + gableH * 0.92;
      f.box(bellW, 0.25, 0.32, stoneWarm, 0, bellY, 0.14); // basamento
      f.box(0.45, bellH, 0.28, stoneWarm, -bellW / 2 + 0.22, bellY + 0.1, 0.14); // spalla sinistra
      f.box(0.45, bellH, 0.28, stoneWarm, bellW / 2 - 0.22, bellY + 0.1, 0.14);  // spalla destra
      // Arco superiore campanile a vela
      const shBellArch = new THREE.Shape();
      shBellArch.moveTo(-bellW / 2, 0); shBellArch.lineTo(bellW / 2, 0);
      shBellArch.bezierCurveTo(bellW / 4, 0.7, -bellW / 4, 0.7, -bellW / 2, 0);
      f.add(new THREE.ExtrudeGeometry(shBellArch, { depth: 0.28, bevelEnabled: false, curveSegments: 8 }), stoneWarm, 0, bellY + bellH, 0.14);
      // Campanella in bronzo appesa al centro del fornice
      f.box(0.06, 0.60, 0.06, iron, 0, bellY + bellH - 0.25, 0.22); // perno / fune
      f.add(new THREE.CylinderGeometry(0.14, 0.28, 0.55, 12), goldBronze, 0, bellY + bellH - 0.55, 0.22); // campana
    }
  },

  /**
   * zona-villa · LA TORRE DELL'OROLOGIO, sulla facciata della chiesa di Viale Orsini (a ovest di Via Libertà, civico 59 accanto al bar).
   * Fonti: DUE FOTO DEL COMMITTENTE (10/12/2026): la torre vista dal basso da ovest e la torre vista da sud sopra gli alberi della Villa;
   * poi Street View «59», «57», «45 Viale Orsini» e «81 Viale Orsini» (mag e ott 2025) e «13 Via Libertà» (fianco). Visto: torre neogotica,
   * il lato sud a fasce orizzontali alternate rosa e crema, il lato ovest liscio e annerito dal tempo, senza finestre; un oriel d'angolo
   * (sud-ovest) con DUE quadranti, uno a sud e uno a ovest, sopra una grande mensola rovesciata scolpita, coperto da timpani gotici a
   * cuspide con i ricami; in cima il timpano triangolare con le crocette sui fianchi, due pinnacoli ottagonali agli spigoli sud, e al
   * centro la lanterna campanaria con due lancette, la guglia e la croce; a sud, ai lati, lesene con ricami. Il portale ogivale a
   * più ghiere e il portone scuro sono da Street View «59». Non verificato: le misure (stimate col confronto coi palazzi di 5 piani accanto:
   * mensola a circa 16 m dalla strada, quadranti a 18 m, timpano a 24 m, croce a 31 m), il lato est e il retro.
   */
  torreOrologio() {
    const C = (h) => new THREE.Color(h), rosa = C('#e1c6b4'), crema = C('#ecdfc9'), calda = C('#d3bf9a'), annerita = C('#d8cdb8'), legno = C('#4a2f20'), scuro = C('#2d2b29');
    const quadrante = C('#f4efe2'), tetto = C('#a29b8d'), ferro = C('#2c3a30'), blu = C('#2f4358');
    const n = [0.359, -0.934], a = [0.934, 0.359], M = [264.2, -83.9], T = 5.6, D = 5.2;          // facciata sulla via, direzione lungo la via, larghezza e profondità
    const tb = this.near(M), f = this.frame({ M, n }, tb), y = f.ground;
    const H = 24.3;                                                                                // fino alla base del timpano
    f.box(T, H, D, annerita, 0, y - 0.5, -D / 2);                                                  // corpo: il lato ovest resta liscio e scuro
    f.box(T + 0.25, 1.1, 0.14, calda, 0, y, 0.07);                                                 // basamento
    // lato sud a fasce alternate rosa e crema, alte 0,5 m
    for (let k = 0; y + 1.1 + k * 0.5 < y + H - 0.4; k++) f.box(T - 0.9, 0.5, 0.07, k % 2 ? crema : rosa, 0, y + 1.1 + k * 0.5, 0.035);
    // lesene d'angolo a sud con i ricami (fasce verticali scolpite)
    for (const sx of [-1, 1]) {
      f.box(0.7, H - 0.6, 0.2, calda, sx * (T / 2 - 0.35), y + 0.6, 0.1);
      for (let k = 0; k < 18; k++) f.box(0.3, 0.55, 0.26, crema, sx * (T / 2 - 0.35), y + 1.5 + k * 1.2, 0.13);
    }
    // portale ogivale: ghiera esterna, interna e portone di legno a due ante con due lancette
    const ogiva = (w, h, d) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w * 0.62);
      sh.quadraticCurveTo(w / 2 - 0.05, h - w * 0.18, 0, h); sh.quadraticCurveTo(-w / 2 + 0.05, h - w * 0.18, -w / 2, h - w * 0.62); sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
    };
    f.add(ogiva(3.4, 6.2, 0.18), calda, 0, y, 0.0);
    f.add(ogiva(2.8, 5.7, 0.12), crema, 0, y, 0.12);
    f.add(ogiva(2.3, 5.0, 0.06), legno, 0, y, 0.2);
    for (const sx of [-1, 1]) f.add(ogiva(0.95, 3.3, 0.06), C('#5b3b27'), sx * 0.55, y + 0.35, 0.24);
    f.box(0.05, 4.3, 0.05, scuro, 0, y, 0.26);
    f.box(T - 1.4, 0.18, 0.5, calda, 0, y - 0.08, 0.28);                                           // gradino
    // marcapiani
    for (const yy of [7.4, 12.5]) f.box(T - 0.8, 0.28, 0.14, calda, 0, y + yy, 0.12);
    // ---- l'oriel al centro della facciata: un prisma ruotato di 45° (base parallela al muro), con lo spigolo verso la via; su ognuna delle
    // due facce oblique un quadrante, così si leggono l'ora da est e da ovest lungo la via (foto del committente, 10/12/2026)
    const so = 2.6, R = so / Math.SQRT2, r2 = Math.SQRT2;
    f.add(new THREE.CylinderGeometry(R * 1.25, 0.45, 2.0, 4, 1), calda, 0, y + 15.3 + 1.0, 0);   // mensola: piramide rovesciata a 4 facce
    const yo = y + 17.3;
    f.add(new THREE.BoxGeometry(so, 4.0, so).rotateY(Math.PI / 4), crema, 0, yo + 2.0, 0);
    f.add(new THREE.BoxGeometry(so + 0.4, 0.3, so + 0.4).rotateY(Math.PI / 4), calda, 0, yo + 0.15, 0);
    f.add(new THREE.BoxGeometry(so + 0.4, 0.3, so + 0.4).rotateY(Math.PI / 4), calda, 0, yo + 3.85, 0);
    f.add(new THREE.ConeGeometry(R * 0.95, 2.2, 4), tetto, 0, yo + 4.0 + 1.1, 0);                  // piccolo tetto a piramide dietro i timpani
    const quad = (fr, xc, zf) => {
      fr.add(new THREE.CylinderGeometry(1.0, 1.0, 0.2, 24).rotateX(Math.PI / 2), calda, xc, yo + 2.0, zf);
      fr.add(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 24).rotateX(Math.PI / 2), quadrante, xc, yo + 2.0, zf + 0.1);
      for (let k = 0; k < 12; k++) { const t = (k * TAU) / 12; fr.box(0.07, 0.16, 0.05, scuro, xc + Math.sin(t) * 0.66, yo + 2.0 + Math.cos(t) * 0.66 - 0.08, zf + 0.17); }
      fr.box(0.07, 0.5, 0.05, scuro, xc, yo + 2.0, zf + 0.19);                                     // lancetta dei minuti
      fr.box(0.36, 0.07, 0.05, blu, xc + 0.14, yo + 2.0 - 0.035, zf + 0.19);                       // lancetta delle ore
    };
    for (const sx of [-1, 1]) {
      const nn = [(sx * a[0] + n[0]) / r2, (sx * a[1] + n[1]) / r2], h = so / 2;
      const Cf = [M[0] + nn[0] * h, M[1] + nn[1] * h], fr = this.frame({ M: Cf, n: nn }, tb);   // centro della faccia obliqua e sua normale
      quad(fr, 0, 0.02);
      fr.add(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10).rotateX(Math.PI / 2), crema, 0, y + 16.4, -0.15);   // rosetta sulla mensola
      const sh = new THREE.Shape();
      sh.moveTo(-so / 2, 0); sh.lineTo(so / 2, 0); sh.lineTo(0, 2.3); sh.closePath();
      fr.add(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }), calda, 0, yo + 4.0, -0.08);
      const q = new THREE.Shape(); q.moveTo(-so / 2 + 0.45, 0); q.lineTo(so / 2 - 0.45, 0); q.lineTo(0, 1.5); q.closePath();
      fr.add(new THREE.ExtrudeGeometry(q, { depth: 0.08, bevelEnabled: false }), crema, 0, yo + 4.05, 0.12);
      for (const t of [-1, 1]) for (let k = 0; k < 3; k++) fr.box(0.13, 0.13, 0.13, calda, t * (so / 2 - 0.3 - k * 0.38), yo + 4.1 + k * 0.5, 0.05);
      fr.box(0.1, 0.45, 0.1, calda, 0, yo + 6.25, 0.03);                                           // fiorone in cima al timpano
    }
    // ---- la sommità: timpano triangolare sul lato sud con le crocette, due pinnacoli agli spigoli, lanterna campanaria con la croce
    const yc = y + H;
    f.box(T + 0.5, 0.35, D + 0.5, calda, 0, yc, -D / 2);                                           // cornice
    const sh2 = new THREE.Shape();
    sh2.moveTo(-T / 2 + 0.55, 0); sh2.lineTo(T / 2 - 0.55, 0); sh2.lineTo(0, 3.6); sh2.closePath();
    f.add(new THREE.ExtrudeGeometry(sh2, { depth: 0.35, bevelEnabled: false }), rosa, 0, yc + 0.35, -0.05);
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) f.box(0.16, 0.2, 0.2, crema, sx * (T / 2 - 0.65 - k * 0.38), yc + 0.55 + k * 0.52, 0.18);   // crocette lungo gli spioventi
    for (const sx of [-1, 1]) {                                                                    // pinnacoli ottagonali con la cuspide
      f.add(new THREE.CylinderGeometry(0.34, 0.4, 3.0, 8), calda, sx * (T / 2 - 0.4), yc + 0.35 + 1.5, -0.4);
      f.add(new THREE.ConeGeometry(0.46, 1.8, 8), tetto, sx * (T / 2 - 0.4), yc + 0.35 + 3.9, -0.4);
      f.box(0.1, 0.5, 0.1, ferro, sx * (T / 2 - 0.4), yc + 0.35 + 4.8, -0.4);
    }
    // lanterna campanaria: due lancette aperte, cornice, guglia e croce
    f.box(1.6, 2.6, 1.6, calda, 0, yc + 0.35, -D / 2);
    for (const sx of [-1, 1]) f.box(0.3, 1.5, 0.08, scuro, sx * 0.3, yc + 0.85, -D / 2 + 0.78);
    f.add(new THREE.ConeGeometry(1.15, 3.3, 4).rotateY(Math.PI / 4), tetto, 0, yc + 0.35 + 2.6 + 1.65, -D / 2);
    f.box(0.08, 1.4, 0.08, ferro, 0, yc + 0.35 + 2.6 + 3.3, -D / 2);
    f.box(0.55, 0.08, 0.08, ferro, 0, yc + 0.35 + 2.6 + 4.2, -D / 2);
    this.keepOut.push({ M, n, half: T / 2 + 0.5, top: yc + 9 });
  },

  /** Punto del lato `w` (da wallNear) più vicino a `pt`: il centro di una facciata che occupa solo un tratto del lato. */
  alongWall(w, pt) {
    const d = [(w.Q[0] - w.P[0]) / w.len, (w.Q[1] - w.P[1]) / w.len], s = (pt[0] - w.P[0]) * d[0] + (pt[1] - w.P[1]) * d[1];
    return [w.P[0] + d[0] * s, w.P[1] + d[1] * s];
  },

  /** Come wallNear, sugli edifici della città moderna (DATA.city): { P, Q, M, n (verso l'esterno), len }. */
  cityWallNear(pt, max = 3) {
    let best = null;
    for (const b of DATA.city()) {
      const outer = b.rings[0], ccw = Plane.signedArea(outer) > 0;
      for (let i = 0; i < outer.length; i++) {
        const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 1) continue;
        const t = clamp(((pt[0] - P[0]) * (Q[0] - P[0]) + (pt[1] - P[1]) * (Q[1] - P[1])) / (len * len), 0, 1);
        const d = Math.hypot(P[0] + (Q[0] - P[0]) * t - pt[0], P[1] + (Q[1] - P[1]) * t - pt[1]);
        if (d > max || (best && d >= best.d)) continue;
        const s = ccw ? 1 : -1;
        best = { d, P, Q, M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], n: [s * (Q[1] - P[1]) / len, -s * (Q[0] - P[0]) / len], len };
      }
    }
    return best;
  },

  /** Arco a tutto sesto estruso verso l'esterno (base a quota 0, centrato in x): portali e finestre centinate. */
  archGeo(w, h, d, seg = 8) {
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2);
    sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: seg });
  },

  /**
   * CINEMA TEATRO MASTROGIACOMO (Piazza Scacchi 23; blocco 4.10, dalla foto del committente e da Street View, ottobre 2025).
   * È la facciata razionalista della ricostruzione in cemento armato (1939–1941, fonti nel README), larga circa 11 m sul tratto
   * nord del lato dell'isolato che guarda la piazza (da tre panorami di Street View: n ≈ 35,5–46,5). Da sinistra: la lesena
   * chiara scanalata con la porta di tavole; sull'intonaco rosa i due tondi con le barre, la cornice rialzata con le feritoie
   * quadrate a «L» e la finestra a nastro appena sporgente (oblò e losanghe in alto, vetri a riquadri sotto); la pensilina
   * sottile per tutta la larghezza coi fari; al piano terra l'intonaco più scuro sullo zoccolo grigio, con due porte a
   * sopraluce, due specchiature murate e al centro l'ingresso nel portale di pietra grigia. Il cornicione supera di poco i
   * tetti dell'isolato, come nella foto.
   */
  mastrogiacomo() {
    const w = this.wallNear([422.9, 41.0], 3);
    if (!w) return;
    const C = (h) => new THREE.Color(h), M = this.alongWall(w, [422.9, 41.0]);
    const f = this.frame({ M, n: w.n }, this.near(M)), y = f.ground;
    const big = wallFrame(Tiles.builderAt(...M, 'edifici'), M, w.n);          // intonaci e cornicione: anche da lontano
    const L = 11.2, H = 13.0, top = y + H, xl = -L / 2 + 0.475;
    const rosa = C('#ebc6b5'), lesena = C('#f0e2ce'), basso = C('#dca28b'), zoccolo = C('#9a9690'), cornice = C('#f0dbcb');
    const telaio = C('#55585a'), vetro = C('#bfd1ca'), vetroAlto = C('#d3ddd6'), legno = C('#8a6646'), tavole = C('#9c8566');
    const pietra = C('#8a8c8e'), murato = C('#d09c87'), buio = C('#26231f'), pensilina = C('#ece8df');
    this.keepOut.push({ M, n: w.n, half: L / 2 + 0.2, top: top + 1 });

    // intonaci: lesena chiara a sinistra, rosa sopra la pensilina, terracotta sotto, zoccolo grigio; cornicione in cima
    big.box(0.95, H - 0.7, 0.2, lesena, xl, y - 0.3, 0.1);
    big.box(L - 0.95, H - 3.9, 0.1, rosa, 0.475, y + 3.9, 0.05);
    big.box(L - 0.95, 4.2, 0.12, basso, 0.475, y - 0.3, 0.06);
    big.box(L - 0.9, 1.15, 0.18, zoccolo, 0.475, y - 0.3, 0.09);
    big.box(L - 0.85, 0.3, 0.6, cornice, 0.475, top - 0.3, -0.18);

    // lesena: scanalature orizzontali e la porta di tavole in basso
    for (let h = 3.4; h < H - 1.0; h += 0.6) f.box(0.97, 0.05, 0.04, C('#cbb79f'), xl, y + h, 0.215);
    f.box(0.72, 2.45, 0.05, tavole, xl, y + 0.02, 0.225);
    for (const dx of [-0.18, 0.06, 0.24]) f.box(0.03, 2.4, 0.03, buio, xl + dx, y + 0.04, 0.255);

    // due tondi con le barre orizzontali, a sinistra
    for (const h of [7.0, 9.65]) {
      f.add(new THREE.TorusGeometry(0.62, 0.07, 4, 20), cornice, -3.6, y + h, 0.14);
      for (const dy of [-0.26, 0, 0.26]) f.box(2 * Math.sqrt(0.62 ** 2 - dy ** 2) - 0.08, 0.06, 0.05, cornice, -3.6, y + h + dy - 0.03, 0.13);
    }

    // cornice rialzata (in alto e lungo il lato sinistro della finestra) con le feritoie quadrate a «L»
    f.box(8.2, 2.3, 0.08, cornice, 1.1, y + 9.75, 0.14);
    f.box(0.5, 3.85, 0.08, cornice, -2.75, y + 5.9, 0.14);
    for (const x of [1.45, 1.97, 2.5, 3.03, 3.56, 4.1]) f.box(0.26, 0.26, 0.04, buio, x, y + 11.3, 0.19);
    for (const x of [-2.2, -1.72]) f.box(0.26, 0.26, 0.04, buio, x, y + 10.45, 0.19);
    for (const h of [8.6, 7.95, 7.3]) f.box(0.26, 0.26, 0.04, buio, -2.75, y + h, 0.19);

    // finestra a nastro, appena sporgente: oblò e losanghe nella fascia alta, vetri a riquadri sotto
    const wx = 2.41, ww = 5.34;
    f.box(ww + 0.1, 2.95, 0.34, telaio, wx, y + 6.65, 0.17);
    for (const h of [6.6, 9.55]) f.box(ww + 0.3, 0.1, 0.46, cornice, wx, y + h, 0.23);
    f.box(ww - 0.14, 2.05, 0.03, vetro, wx, y + 6.75, 0.355);
    for (let k = 1; k < 8; k++) f.box(0.05, 2.05, 0.03, telaio, wx - ww / 2 + (k * ww) / 8, y + 6.75, 0.375);
    for (const h of [7.43, 8.1]) f.box(ww - 0.14, 0.05, 0.03, telaio, wx, y + h, 0.375);
    f.box(ww - 0.14, 0.6, 0.03, vetroAlto, wx, y + 8.88, 0.355);
    for (let k = 1; k < 4; k++) f.box(0.05, 0.6, 0.03, telaio, -0.26 + k * 0.55, y + 8.88, 0.375);
    for (let k = 0; k < 5; k++) {
      const x = 2.02 + k * 0.65, losanga = k % 2 === 1;
      f.add(losanga ? new THREE.BoxGeometry(0.46, 0.46, 0.03).rotateZ(Math.PI / 4) : new THREE.TorusGeometry(0.26, 0.04, 4, 12), telaio, x, y + 9.18, 0.375);
      f.add(losanga ? new THREE.BoxGeometry(0.36, 0.36, 0.04).rotateZ(Math.PI / 4) : new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12).rotateX(Math.PI / 2), vetro, x, y + 9.18, 0.39);
    }

    // pensilina sottile per tutta la larghezza, coi fari sopra
    f.box(L + 0.3, 0.12, 1.5, pensilina, 0, y + 4.15, 0.75);
    f.box(L + 0.3, 0.34, 0.08, pensilina, 0, y + 3.95, 1.5);
    f.box(L + 0.3, 0.06, 1.4, C('#b9b2a5'), 0, y + 4.09, 0.75);
    for (const x of [-4.1, -2.3, -1.0, 1.8, 4.1]) f.box(0.3, 0.22, 0.26, buio, x, y + 4.27, 0.35);

    // piano terra: porte a sopraluce ai lati, specchiature murate, ingresso al centro nel portale di pietra grigia
    for (const x of [-4.2, 4.65]) {
      f.box(0.9, 3.05, 0.05, pietra, x, y, 0.135);
      f.box(0.74, 2.35, 0.05, legno, x, y, 0.16);
      f.box(0.74, 0.55, 0.05, vetro, x, y + 2.42, 0.16);
    }
    for (const [x, w2] of [[-2.64, 1.76], [2.86, 2.08]]) {
      f.box(w2 + 0.14, 2.3, 0.03, cornice, x, y + 1.0, 0.135);
      f.box(w2, 2.12, 0.03, murato, x, y + 1.09, 0.15);
    }
    for (const s of [-1, 1]) f.box(0.25, 3.3, 0.16, pietra, -0.1 + s * 1.425, y, 0.2);
    f.box(3.1, 0.35, 0.16, pietra, -0.1, y + 2.95, 0.2);
    f.box(2.6, 2.95, 0.05, legno, -0.1, y, 0.17);
    f.box(0.06, 2.95, 0.03, buio, -0.1, y, 0.2);
    for (const h of [1.1, 2.2]) f.box(2.6, 0.06, 0.03, buio, -0.1, y + h, 0.2);
  },

  /**
   * CINEMA TEATRO CENTRONE (Via De Gasperi 14; blocco 4.10, Street View ottobre 2025 da tutti i lati e foto del committente).
   * Sta sul lato ovest di Via De Gasperi, nell'isolato tra Via XX Settembre e la via a sud (non sull'angolo con Via Milano,
   * dall'altra parte della strada). Il contorno OSM ha già i due corpi laterali sporgenti e il centro arretrato: agli angoli le
   * torri poligonali (zoccolo di pietra, finestre centinate, arcone cieco in alto, balconcini di ferro sulle facce laterali,
   * cornicione coi pinnacoli); al centro la loggia con la balaustra su due colonne doriche davanti al portone ad arco e in alto
   * la grande apertura vetrata nella cornice di pietra (fonti nel README). Dietro, la sala lunga col tetto a capanna color
   * ruggine (satellite) e i fianchi a finestre centinate su due ordini sotto il cornicione coi pinnacoli. Intonaco ocra chiaro.
   */
  centrone() {
    const w = this.wallNear([374.9, -182.3], 2);
    if (!w) return;
    const C = (h) => new THREE.Color(h);
    const ocra = C('#dccb9f'), ocraScuro = C('#cbb88c'), pietra = C('#a9a395'), colonna = C('#cfc8b7'), balaustra = C('#ddd5c2');
    const vetro = C('#3b4650'), legno = C('#4b3a2b'), ferro = this.col.iron, ruggine = C('#9b5b3d');
    const ring = DATA.pairs(GEO.buildings[w.index][3][0]);
    const O = [374.2, -193.3], u = [0.891, 0.455], v = [-0.455, 0.891];              // spigolo sud-est e assi dell'isolato
    const P = (uu, vv) => [O[0] + u[0] * uu + v[0] * vv, O[1] + u[1] * uu + v[1] * vv];
    const via = [0.982, -0.192];                                                      // normale del fronte su Via De Gasperi

    // torri poligonali agli angoli: ottagoni con le facce rivolte alla via ogni 45° (Street View)
    const Ht = 16.2, rot = (5 * Math.PI) / 72, ap = Math.cos(Math.PI / 8), fw = 2 * Math.sin(Math.PI / 8);
    for (const c of [[374.3, -174.4], [371.5, -190.0]]) {
      const r = 4.1, y = Terrain.heightAt(...c), tb = Tiles.builderAt(...c, 'edifici'), dtb = this.near(c);
      const prism = (rr, h, yb, col) => tb.addGeometry(new THREE.CylinderGeometry(rr, rr, h, 8).rotateY(rot).translate(c[0], yb + h / 2, -c[1]), col);
      prism(r, Ht + 0.8, y - 0.8, ocra);
      prism(r + 0.08, 1.4, y - 0.8, pietra);                        // zoccolo
      prism(r + 0.32, 0.45, y + Ht - 0.6, ocraScuro);               // cornicione
      prism(r + 0.1, 0.35, y + Ht - 0.15, ocra);                    // parapetto
      const faces = [];
      for (let m = 0; m < 8; m++) {
        const a = (m + 0.5) * (Math.PI / 4) + rot, nn = [Math.sin(a), -Math.cos(a)], Mf = [c[0] + nn[0] * r * ap, c[1] + nn[1] * r * ap];
        if (!Plane.contains(ring, Mf[0] + nn[0] * 0.6, Mf[1] + nn[1] * 0.6)) faces.push({ nn, Mf, dot: nn[0] * via[0] + nn[1] * via[1] });
        const b = m * (Math.PI / 4) + rot, V = [c[0] + Math.sin(b) * (r + 0.1), c[1] - Math.cos(b) * (r + 0.1)];
        if (!Plane.contains(ring, ...V)) tb.addGeometry(new THREE.BoxGeometry(0.34, 0.75, 0.34).translate(V[0], y + Ht + 0.55, -V[1]), ocraScuro);   // pinnacolo
      }
      const front = faces.reduce((a, b) => (b.dot > a.dot ? b : a), faces[0]);
      for (const F of faces) {
        const ff = wallFrame(dtb, F.Mf, F.nn), W = fw * r;
        ff.add(this.archGeo(W - 0.8, 5.4, 0.05), ocraScuro, 0, y + 9.4, 0);                // arcone cieco
        ff.add(this.archGeo(1.0, 2.3, 0.05), vetro, 0, y + 11.2, 0.05);                     // finestra alta
        ff.add(this.archGeo(1.4, 3.0, 0.04), ocraScuro, 0, y + 5.6, 0);                    // cornice della finestra di mezzo
        ff.add(this.archGeo(1.05, 2.6, 0.05), vetro, 0, y + 5.8, 0.04);
        if (F !== front) ff.add(this.archGeo(1.0, 2.2, 0.05), vetro, 0, y + 1.6, 0.04);     // piano terra (il fronte ha lo zoccolo pieno)
        if (F === front) continue;
        ff.box(1.6, 0.14, 0.75, pietra, 0, y + 11.05, 0.4);                                 // balconcino di ferro
        ff.box(1.6, 0.05, 0.05, ferro, 0, y + 12.1, 0.76);
        for (let x = -0.75; x <= 0.76; x += 0.25) ff.box(0.03, 0.9, 0.03, ferro, x, y + 11.2, 0.76);
        for (const s of [-1, 1]) ff.box(0.05, 0.05, 0.75, ferro, s * 0.78, y + 12.1, 0.4);
      }
    }

    // corpo centrale arretrato: loggia su due colonne doriche, portone ad arco, grande apertura vetrata nella cornice di pietra
    const Mc = [374.9, -182.3], fc = this.frame({ M: Mc, n: via }, this.near(Mc)), yc = fc.ground, Hc = 13.6;
    const ec = wallFrame(Tiles.builderAt(...Mc, 'edifici'), Mc, via);
    this.keepOut.push({ M: Mc, n: via, half: 5, top: yc + Hc + 1 });
    ec.box(9.0, Hc + 0.8, 6.0, ocra, 0, yc - 0.8, -2.98);                                   // volume, sopra il tetto dell'isolato
    ec.box(9.0, 1.3, 0.1, pietra, 0, yc - 0.6, 0.07);                                       // zoccolo
    ec.box(9.4, 0.5, 0.7, ocraScuro, 0, yc + Hc - 0.5, 0);                                  // cornicione
    ec.box(9.0, 0.6, 0.3, ocra, 0, yc + Hc, -0.15);                                         // parapetto coi pinnacoli
    for (const x of [-4.2, -1.5, 1.5, 4.2]) ec.box(0.32, 0.7, 0.32, ocraScuro, x, yc + Hc + 0.6, -0.15);
    for (let x = -4.3; x <= 4.31; x += 0.4) fc.box(0.16, 0.18, 0.2, ocraScuro, x, yc + Hc - 0.68, 0.2);   // dentelli
    for (const x of [-3.9, 3.9]) fc.box(0.6, Hc - 0.9, 0.14, ocraScuro, x, yc + 0.5, 0.09);              // lesene
    // portone ad arco con la lunetta a ventaglio
    fc.add(this.archGeo(3.0, 4.4, 0.08), pietra, 0, yc, 0.05);
    fc.add(this.archGeo(2.4, 4.0, 0.05), legno, 0, yc, 0.1);
    fc.box(2.4, 0.08, 0.03, C('#2c2219'), 0, yc + 2.76, 0.16);
    for (let k = 1; k < 6; k++) fc.add(new THREE.BoxGeometry(0.05, 1.12, 0.03).translate(0, 0.56, 0).rotateZ(((k - 3) * Math.PI) / 6), C('#2c2219'), 0, yc + 2.8, 0.16);
    // loggia: due colonne doriche sui piedistalli, balcone con la balaustra
    for (const s of [-1, 1]) {
      const x = s * 2.0;
      fc.box(1.0, 1.4, 1.0, pietra, x, yc - 0.2, 0.75);
      fc.add(new THREE.CylinderGeometry(0.34, 0.4, 3.5, 10), colonna, x, yc + 2.95, 0.75);
      fc.add(new THREE.CylinderGeometry(0.52, 0.36, 0.22, 10), colonna, x, yc + 4.81, 0.75);
      fc.box(1.0, 0.2, 1.0, colonna, x, yc + 4.92, 0.75);
    }
    fc.box(5.4, 0.42, 1.65, pietra, 0, yc + 5.12, 0.83);
    fc.box(5.4, 0.14, 0.24, balaustra, 0, yc + 5.54, 1.5);
    fc.box(5.5, 0.14, 0.3, balaustra, 0, yc + 6.36, 1.5);
    for (let x = -2.48; x <= 2.49; x += 0.33) fc.box(0.14, 0.68, 0.14, balaustra, x, yc + 5.68, 1.5);
    for (const s of [-1, 1]) {
      fc.box(0.3, 0.14, 1.4, balaustra, s * 2.6, yc + 6.36, 0.8);
      for (let z = 0.25; z < 1.4; z += 0.33) fc.box(0.14, 0.68, 0.14, balaustra, s * 2.6, yc + 5.68, z);
    }
    fc.add(this.archGeo(1.9, 3.3, 0.04), ocraScuro, 0, yc + 5.54, 0.02);                    // porta finestra sul balcone
    fc.add(this.archGeo(1.5, 2.95, 0.05), vetro, 0, yc + 5.6, 0.05);
    // grande apertura vetrata nella cornice di pietra, col montante, la traversa e i lobi in cima
    fc.add(this.archGeo(3.0, 4.2, 0.08), pietra, 0, yc + 8.6, 0.02);
    fc.add(this.archGeo(2.4, 3.8, 0.05), vetro, 0, yc + 8.8, 0.08);
    fc.box(0.07, 3.6, 0.03, pietra, 0, yc + 8.8, 0.14);
    fc.box(2.4, 0.07, 0.03, pietra, 0, yc + 11.4, 0.14);
    for (const a of [0.2, 0.5, 0.8]) fc.add(new THREE.TorusGeometry(0.3, 0.05, 4, 10), pietra, Math.cos(a * Math.PI) * 0.72, yc + 11.4 + Math.sin(a * Math.PI) * 0.72, 0.15);

    // sala: volume lungo dietro il corpo di facciata col tetto a capanna color ruggine; fianchi a finestre centinate
    const u0 = -40.9, u1 = -8.9, v0 = -0.03, v1 = 20.66, Hs = 12.6, rise = 3.0, o = 0.5, vm = (v0 + v1) / 2;
    const cs = P((u0 + u1) / 2, vm), tbs = Tiles.builderAt(...cs, 'edifici');
    const gs = Math.max(...[P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)].map((q) => Terrain.heightAt(...q)));
    tbs.addGeometry(new THREE.BoxGeometry(u1 - u0, Hs + 1.4, v1 - v0).rotateY(Math.atan2(u[1], u[0])).translate(cs[0], gs - 1.4 + (Hs + 1.4) / 2, -cs[1]), ocra);
    const Wp = (uu, vv, yy) => { const q = P(uu, vv); return [q[0], yy, -q[1]]; };
    const ye = gs + Hs, yr = ye + rise;
    tbs.quad(Wp(u0 - o, v0 - o, ye - 0.3), Wp(u1 + o, v0 - o, ye - 0.3), Wp(u1 + o, vm, yr), Wp(u0 - o, vm, yr), ruggine, null, [-v[0], 1.5, v[1]]);
    tbs.quad(Wp(u0 - o, v1 + o, ye - 0.3), Wp(u1 + o, v1 + o, ye - 0.3), Wp(u1 + o, vm, yr), Wp(u0 - o, vm, yr), ruggine, null, [v[0], 1.5, -v[1]]);
    tbs.tri(Wp(u0, v0, ye), Wp(u0, v1, ye), Wp(u0, vm, yr), ocra, null, [-u[0], 0, u[1]]);
    tbs.tri(Wp(u1, v0, ye), Wp(u1, v1, ye), Wp(u1, vm, yr), ocra, null, [u[0], 0, -u[1]]);
    for (const [vv, sg] of [[v0, -1], [v1, 1]]) {
      const nn = [v[0] * sg, v[1] * sg], Ms = P((u0 + u1) / 2, vv);
      this.keepOut.push({ M: Ms, n: nn, half: (u1 - u0) / 2 + 0.3, top: gs + Hs + 1 });
      wallFrame(tbs, Ms, nn).box(u1 - u0 + 0.4, 0.45, 0.5, ocraScuro, 0, ye - 0.45, 0);   // cornicione
      for (let k = 0; k < 7; k++) {
        const uu = u0 + 2.3 + (k * (u1 - u0 - 4.6)) / 6, Mw = P(uu, vv), fs = wallFrame(this.near(Mw), Mw, nn), yw = Terrain.heightAt(...Mw);
        fs.add(this.archGeo(1.8, 3.4, 0.04), ocraScuro, 0, yw + 6.9, 0);
        fs.add(this.archGeo(1.4, 3.0, 0.05), vetro, 0, yw + 7.1, 0.02);
        fs.add(this.archGeo(1.1, 2.2, 0.05), vetro, 0, yw + 2.4, 0.02);
        fs.box(0.32, 0.75, 0.32, ocraScuro, 0, ye + 0.0, 0.05);                               // pinnacolo sul cornicione
        if (k < 6) fs.box(0.5, Hs - 0.9, 0.12, ocraScuro, (u1 - u0 - 4.6) / 12, yw + 0.4, 0.06);   // lesena tra le campate
      }
    }
  },

  /**
   * TEATRO VIDA (Via Giardini 57; blocco 4.10, foto del committente e Street View, ottobre 2025): al piano terra della
   * palazzina sul lato est di Via Giardini, l'ingresso vetrato con l'insegna nera a lettere verdi (qui senza scritte),
   * l'insegna più piccola sopra, la tenda bianca; davanti l'aiuola con la palma, la bacheca degli spettacoli e i vasi coi fiori.
   */
  teatroVida() {
    const w = this.cityWallNear([450.3, 489.7], 2);
    if (!w) return;
    const C = (h) => new THREE.Color(h), M = this.alongWall(w, [450.3, 489.7]);
    const f = this.frame({ M, n: w.n }, this.near(M)), y = f.ground, tb = this.near(M);
    const nero = C('#1c1d1f'), verde = C('#7cc242'), bianco = C('#f2f0ea'), vetro = C('#3f4a52'), rosso = C('#c8382e');
    const at = (x, z) => [M[0] - w.n[1] * x + w.n[0] * z, M[1] + w.n[0] * x + w.n[1] * z];
    this.senzaGiardini.push({ c: at(0, 3), r: 9 });                                   // davanti all'ingresso: marciapiede e aiuola, non i giardinetti
    // ingresso vetrato nel telaio nero, insegna nera con il segno verde, insegna piccola sopra, tenda bianca
    f.box(2.4, 2.75, 0.1, nero, 0, y, 0.05);
    f.box(2.1, 2.5, 0.04, vetro, 0, y + 0.05, 0.11);
    f.box(0.06, 2.5, 0.03, nero, 0.35, y + 0.05, 0.14);
    f.box(3.6, 0.75, 0.16, nero, 0.1, y + 2.95, 0.08);
    f.box(0.95, 0.12, 0.03, bianco, -0.75, y + 3.25, 0.17);
    for (const [dx, a] of [[0.85, 0.42], [1.2, -0.42], [1.55, 0.42]]) f.box(0.1, 0.6, 0.03, verde, dx, y + 3.02, 0.17, a);
    f.box(2.2, 0.55, 0.1, nero, -0.6, y + 3.75, 0.05);
    f.box(0.8, 0.14, 0.03, rosso, -0.5, y + 3.95, 0.12);
    f.add(new THREE.BoxGeometry(2.5, 0.05, 1.0).rotateX(0.35), bianco, 0, y + 2.68, 0.5);
    f.box(2.5, 0.24, 0.03, bianco, 0, y + 2.27, 0.97);
    f.box(0.32, 0.4, 0.04, bianco, 1.65, y + 1.5, 0.04);                                      // targa
    // aiuola con la palma a sinistra dell'ingresso, bacheca degli spettacoli, vasi coi fiori rossi
    const curb = C('#cfc8b8'), prato = C('#4e6e34');
    f.box(3.6, 0.25, 3.4, curb, -1.8, y - 0.1, 3.5);
    f.box(3.4, 0.08, 3.2, prato, -1.8, y + 0.15, 3.5);
    const sh = Tiles.treeShapes(), [pe, pn] = at(-1.6, 3.4), g = Terrain.heightAt(pe, pn) + 0.2;
    Tiles.put(tb, sh.trunk, C('#7a5b3c'), pe, g - 0.2, pn, 2.2, 5.6, 2.2, 0.3);
    for (let k = 0; k < 8; k++) {
      const a = 0.3 + (k * TAU) / 8;
      Tiles.put(tb, sh.round, C(k % 2 ? '#5c7a34' : '#6b8838'), pe + Math.cos(a) * 1.5, g + 5.3, pn + Math.sin(a) * 1.5, 1.7, 0.22, 0.5, -a);
    }
    for (const s of [-1, 1]) f.box(0.07, 2.3, 0.07, C('#3a3c3f'), 0.6 + s * 0.45, y, 2.9);
    f.box(1.05, 1.85, 0.1, bianco, 0.6, y + 0.45, 2.9);
    f.box(0.85, 1.6, 0.03, C('#8a9a6a'), 0.6, y + 0.55, 2.965);
    f.box(0.85, 0.35, 0.03, C('#c9463d'), 0.6, y + 1.85, 2.98);
    for (const [x, z] of [[1.7, 1.0], [-3.9, 1.0]]) {
      f.add(new THREE.CylinderGeometry(0.28, 0.2, 0.5, 8), C('#d9d4c8'), x, y + 0.25, z);
      f.add(new THREE.IcosahedronGeometry(0.36, 0), C('#3f6b2f'), x, y + 0.75, z);
      f.add(new THREE.IcosahedronGeometry(0.2, 0), rosso, x + 0.1, y + 0.95, z + 0.15);
    }
  },

  /**
   * SCUOLA PRIMARIA E DELL'INFANZIA A. SCACCHI (Corso Aldo Moro 6; blocco 4.10, foto del committente e Street View, ottobre
   * 2025). La scuola è l'edificio OSM w411139563; il vuoto dell'isolato verso il Corso è il suo cortile. Al cancello sull'angolo
   * col Corso, tra due pilastri bianchi, l'insegna azzurra dell'Istituto comprensivo (qui senza scritte) e quella bianca sotto;
   * la recinzione è un muretto chiaro con la ringhiera azzurra. Nel cortile il padiglione basso col murale colorato a destra del
   * vialetto (posizione indicativa: non è in OSM), i pini verso Via Giovanni XXIII, un albero a sinistra; l'ingresso della
   * scuola guarda il cancello, con la fascia rossa sopra le porte. Davanti al cancello la panchina e l'alberello del marciapiede.
   */
  scuolaScacchi() {
    const C = (h) => new THREE.Color(h), iron = C('#3f7cc4'), muretto = C('#e3dccb'), bianco = C('#f1efe9');
    // ingresso sul lato est della scuola
    const w = this.wallNear([297.2, 335.0], 2);
    if (w) {
      const M = this.alongWall(w, [297.2, 335.0]), f = this.frame({ M, n: w.n }, this.near(M)), y = f.ground;
      this.keepOut.push({ M, n: w.n, half: 2.2, top: y + 3.6 });
      f.box(3.4, 0.15, 1.3, C('#cfcabd'), 0, y - 0.1, 0.65);
      f.box(2.4, 2.6, 0.08, C('#2f3438'), 0, y + 0.05, 0.05);
      for (const s of [-1, 0, 1]) f.box(0.08, 2.6, 0.12, this.col.iron, s * 1.16, y + 0.05, 0.08);
      f.box(4.2, 0.5, 0.08, C('#8e3b33'), 0, y + 2.85, 0.05);
    }
    // recinzione: muretto e ringhiera azzurra, dal cancello lungo il Corso fino a Via Giovanni XXIII e lungo Via Fontana la Stella
    const G = [316.6, 319.8], tb = this.near(G);                                   // subito a sud della pensilina del bus (OSM n11187803838)
    const lati = [[[299.5, 340.6], [319.0, 341.5], [322.0, 336.5], [320.6, 330.0], G], [G, [306.5, 306.5], [282.0, 313.0], [278.8, 317.9]]];   // la Fontana della Stella (≈ 303, 303) resta fuori
    const muro = (A, B) => {                                                       // muretto spesso 30 cm, a pezzi che seguono il terreno
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / 2)), rot = Math.atan2(B[1] - A[1], B[0] - A[0]);
      for (let i = 0; i < k; i++) {
        const e = lerp(A[0], B[0], (i + 0.5) / k), n = lerp(A[1], B[1], (i + 0.5) / k);
        if (Math.hypot(e - G[0], n - G[1]) < 2.2 || !this.free(e, n, 0.6)) continue;
        tb.addGeometry(new THREE.BoxGeometry(L / k + 0.02, 1.0, 0.3).rotateY(rot).translate(e, Terrain.heightAt(e, n) + 0.2, -n), muretto);
      }
    };
    for (const linea of lati) for (let i = 0; i + 1 < linea.length; i++) {
      muro(linea[i], linea[i + 1]);
      this.fence(tb, linea[i], linea[i + 1], 1.95, iron, { gate: G, rail: true, thin: true, step: 0.9 });
    }
    // cancello: pilastri bianchi, battenti grigi aperti, insegna azzurra con la cornice bianca e insegna bianca sotto
    const nG = [0.866, -0.5];                                                      // il cancello guarda il Corso (Street View: si vede da 300°)
    const fg = wallFrame(tb, G, nG), yg = Terrain.heightAt(...G);
    for (const s of [-1, 1]) {
      fg.box(0.6, 2.9, 0.6, bianco, s * 2.2, yg - 0.2, 0);
      fg.box(0.08, 2.0, 1.6, C('#8e9296'), s * 1.85, yg, -0.8, 0);
    }
    fg.box(5.0, 0.12, 0.12, bianco, 0, yg + 2.7, 0);
    fg.box(4.9, 1.0, 0.08, bianco, 0, yg + 3.25, 0.02);
    fg.box(4.7, 0.82, 0.06, C('#3d7bd6'), 0, yg + 3.34, 0.07);
    fg.box(4.3, 0.5, 0.06, bianco, 0, yg + 2.72, 0.07);
    // padiglione basso col murale (a destra del vialetto, indicativo)
    const c = [313.8, 330.5], a = Math.atan2(0.969, 0.248), etb = Tiles.builderAt(...c, 'edifici'), yp = Terrain.heightAt(...c);
    etb.addGeometry(new THREE.BoxGeometry(7.0, 4.2, 4.6).rotateY(a).translate(c[0], yp - 0.8 + 2.1, -c[1]), C('#ecdfb0'));
    etb.addGeometry(new THREE.BoxGeometry(7.3, 0.3, 4.9).rotateY(a).translate(c[0], yp + 3.45, -c[1]), C('#cfc6ae'));
    const fm = wallFrame(this.near(c), [c[0] + 0.969 * 2.32, c[1] - 0.248 * 2.32], [0.969, -0.248]);
    [['#e2843a', -2.6, 0.4, 1.6, 1.4], ['#3b8fd0', -0.9, 0.3, 1.8, 2.2], ['#f2c84b', 0.9, 0.5, 1.5, 1.2], ['#5aa457', 2.4, 0.3, 1.6, 2.0],
      ['#d9534f', -1.6, 1.9, 1.4, 1.0], ['#8a5fb5', 1.6, 1.8, 1.3, 1.1]].forEach(([h, x, yy, ww, hh]) => fm.box(ww, hh, 0.03, C(h), x, yp + yy, 0.03));
    fm.add(new THREE.CylinderGeometry(0.75, 0.75, 0.04, 14).rotateX(Math.PI / 2), C('#f4a64a'), 0.1, yp + 2.35, 0.06);   // il sole del murale
    // alberi: due pini verso Via Giovanni XXIII, un albero a sinistra del cancello; panchina e alberello sul marciapiede
    const sh = Tiles.treeShapes(), bark = C('#6b4a33'), etbT = Tiles.builderAt(312, 337, 'edifici');
    for (const [e, n] of [[316.5, 336.8], [307.5, 337.5]]) {
      if (!this.free(e, n, 2.5)) continue;
      const g = Terrain.heightAt(e, n);
      Tiles.put(etbT, sh.trunk, bark, e, g - 0.2, n, 1.6, 8.5, 1.6, e);
      Tiles.put(etbT, sh.round, C('#4f6b35'), e, g + 9.2, n, 4.0, 1.7, 4.0, n);
    }
    for (const [e, n, h, r] of [[306.0, 317.0, 6.5, 2.2], [321.0, 316.0, 4.5, 1.4]]) if (this.free(e, n, 1.2)) this.tree(tb, e, n, h, r, bark, [C('#5f7f3a'), C('#6f8a40')], Math.round(e));
    if (this.free(320.4, 318.0, 1.0)) {
      const fb = wallFrame(tb, [320.4, 318.0], nG), yb = Terrain.heightAt(320.4, 318.0);
      fb.box(1.8, 0.08, 0.45, C('#6b4a33'), 0, yb + 0.45, 0);
      fb.box(1.8, 0.4, 0.08, C('#6b4a33'), 0, yb + 0.55, -0.22);
      for (const s of [-1, 1]) fb.box(0.08, 0.5, 0.45, this.col.iron, s * 0.8, yb, 0);
    }
  },

  /**
   * SCUOLA SAN GIOVANNI BOSCO (blocco 4.12, Corso Vittorio Emanuele 32/34, OSM r6148449; Street View ottobre 2025, «34 Corso
   * Vittorio Emanuele»): lesene e cornicione chiari sul fronte verso il Corso, portale di pietra col portone di legno in cima
   * ai gradini (posizione letta dalla foto, indicativa), muretto con la ringhiera e filare di alberi potati sul marciapiede.
   * Le finestre restano quelle generiche del muro: dal vero sono due piani alti, con le finestre centinate in basso.
   */
  scuolaBosco(top) {
    const C = (h) => new THREE.Color(h), chiaro = C('#efe6d6'), pietra = C('#b9ad98');
    const fronti = [[292.4, -133.4, 305.9, -128.3], [305.6, -127.3, 322.2, -120.8], [322.6, -121.4, 336, -116.2], [334.8, -113.5, 345.8, -109]];
    for (const [a, b, c, d] of fronti) {
      const w = this.wallNear([(a + c) / 2, (b + d) / 2], 1);
      if (!w) continue;
      const f = this.frame({ M: w.M, n: w.n }, this.near(w.M)), y = f.ground, H = (top ?? y + 11) - y;
      f.box(w.len, 0.9, 0.1, pietra, 0, y - 0.2, 0.05);                                 // zoccolo
      f.box(w.len, 0.5, 0.4, chiaro, 0, y + H - 0.8, 0.18);                             // cornicione
      for (const x of [-w.len / 2 + 0.3, w.len / 2 - 0.3]) f.box(0.6, H - 0.8, 0.14, chiaro, x, y, 0.07);   // lesene agli angoli dei corpi
    }
    // portale in cima ai gradini
    const wp = this.wallNear([340.3, -111.3], 1);
    if (wp) {
      const f = this.frame({ M: wp.M, n: wp.n }, this.near(wp.M)), y = f.ground;
      this.keepOut.push({ M: wp.M, n: wp.n, half: 2.2, top: y + 5 });
      f.box(3.4, 4.6, 0.16, pietra, 0, y, 0.08);
      f.box(2.3, 3.5, 0.08, C('#7d6345'), 0, y + 0.6, 0.18);
      f.box(3.8, 0.3, 0.45, pietra, 0, y + 4.6, 0.2);
      for (let k = 0; k < 3; k++) f.box(6.2 - k * 0.5, 0.2 + k * 0.2, 2.4 - k * 0.7, pietra, 0, y - 0.1, (2.4 - k * 0.7) / 2);
    }
    // muretto con la ringhiera e filare lungo il Corso (asse: OSM, tratto da 269.4,-120.4 a 389.4,-74.1), lasciando il varco dei gradini
    const R0 = [269.4, -120.4], u = [0.9333, 0.36], v = [0.36, -0.9333], at = (s, d) => [R0[0] + u[0] * s + v[0] * d, R0[1] + u[1] * s + v[1] * d];
    const iron = this.col.iron, muretto = C('#cdc3ae'), bark = C('#5d4632'), foglie = [C('#3f5a2c'), C('#4b6733')];
    const G = at(77, 7.5), tb = this.near(G);
    for (let s = 22; s < 82; s += 2) {
      const [e, n] = at(s, 7.5);
      if (Math.hypot(e - G[0], n - G[1]) < 3.4 || !this.free(e, n, 0.5)) continue;
      tb.addGeometry(new THREE.BoxGeometry(2.04, 1.0, 0.35).rotateY(Math.atan2(u[1], u[0])).translate(e, Terrain.heightAt(e, n) + 0.1, -n), muretto);
    }
    this.fence(tb, at(22, 7.5), at(73.4, 7.5), 1.9, iron, { rail: true, thin: true, step: 1.25 });
    // blocco 4.13: alberelli tondi su fusto sottile, radi (34 e 32 C.so V. Emanuele, ott 2025), non alberi alti
    for (let s = 20; s < 90; s += 11) {
      const [e, n] = at(s, 3.9), y = Terrain.heightAt(e, n), h = 2.5, r = Math.min(1.5, this.net.conformerClearance(e, n) - 0.2);
      if (!this.free(e, n, 0.8) || r < 0.9) continue;
      tb.addGeometry(new THREE.CylinderGeometry(0.08, 0.12, h, 5).translate(e, y + h / 2, -n), bark);
      tb.addGeometry(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.95, 1).translate(e, y + h + r * 0.55, -n), foglie[Math.round(s) % 2]);
    }
  },

  // Blocco 4.11: tolti la scheda e la facciata del «Seminario Vescovile» (blocco 4.3) sul lato sud di Piazza Benedetto XIII:
  // su Street View (maggio 2025) lì c'è una facciata semplice con porte rettangolari, senza portale bugnato, stemma né
  // balcone, e nessuna fonte dice in quale edificio fosse il seminario fondato da Vincenzo Giustiniani (oggi un condominio).

  /**
   * VIA GIUDICE MONTEA (blocco 4.3, dal Ponte Acquedotto verso il Bastione medievale e la città):
   * muretto continuo di parapetto in conci di tufo con copertina in pietra calcarea lungo il ciglio ovest verso la gravina
   * (si vede nella foto a 360° «jimmyguarnizione», ottobre 2021). Blocco 4.11: tolte le case e i puntelli non confermati.
   * Ogni elemento verifica la distanza di sicurezza dalla carreggiata (`conformerClearance`).
   */
  viaGiudiceMontea() {
    const { stone, light } = this.col, tufoDark = new THREE.Color('#b8a47c');

    // 1. Parapetto continuo in conci di tufo lungo il ciglio ovest (lato gravina) di Via giudice Montea (v198 e v1388)
    for (const id of ['v198', 'v1388']) {
      const edge = this.net.edges.find((e) => e.id === id);
      if (!edge) continue;
      const S = edge.samples, stride = 2;
      let acc = 0;
      for (let i = 0; i < edge.count; i += stride) {
        const j = Math.min(edge.count, i + stride);
        const e0 = S[i * 3], y0 = S[i * 3 + 1], n0 = -S[i * 3 + 2];
        const e1 = S[j * 3], y1 = S[j * 3 + 1], n1 = -S[j * 3 + 2];
        const segL = Math.hypot(e1 - e0, n1 - n0);
        if (segL < 0.3) continue;
        let nx = -(n1 - n0) / segL, nn = (e1 - e0) / segL;
        if (nx > 0) { nx = -nx; nn = -nn; } // normale verso ovest (lato gravina)
        const off = edge.width / 2 + 0.48;
        const me = (e0 + e1) / 2 + nx * off, mn = (n0 + n1) / 2 + nn * off, my = (y0 + y1) / 2;
        if (id === 'v198' && mn > 283.5) continue; // testata monumentale est del Ponte Acquedotto
        const cs = this.net.closestSample(me, mn);
        if (!cs || cs.d < cs.edge.width / 2 + 0.42 || this.net.conformerClearance(me, mn) < 0.12 || Buildings.occupied(me, mn)) continue;
        const tb = this.near([me, mn]), rot = Math.atan2(n1 - n0, e1 - e0);
        const g = Terrain.heightAt(me, mn), drop = clamp(my - g + 0.6, 0.6, 3.2), hWall = 0.96;
        tb.addGeometry(new THREE.BoxGeometry(segL + 0.08, hWall + drop, 0.42).rotateY(rot).translate(me, my + (hWall - drop) / 2, -mn), tufoDark);
        tb.addGeometry(new THREE.BoxGeometry(segL + 0.10, 0.11, 0.50).rotateY(rot).translate(me, my + hWall + 0.05, -mn), light);
        acc += segL;
        if (acc >= 6.8) {
          acc = 0;
          tb.addGeometry(new THREE.BoxGeometry(0.54, hWall + drop + 0.12, 0.54).rotateY(rot).translate(me, my + (hWall - drop) / 2 + 0.06, -mn), stone);
        }
      }
    }
    // Blocco 4.11: tolte la «cortina di case» (n = 252..281, non in OSM: lì c'è un alto muro di sostegno) e le «case a
    // pericolo crollo» puntellate: nessuna foto le conferma (foto a 360° del 2021: un cantiere di restauro con la gru).
  },

  /**
   * QUATTRO FONTANE (OSM w411137158, circa 2,6 × 2,3 m; foto e lapidi su Wikimedia Commons, fonti
   * nel README): blocco di pietra con una lapide per lato sotto il coronamento curvo, volute ai
   * fianchi, pinnacoli agli angoli, sui lati lunghi due serpenti marini intrecciati che versano
   * l'acqua in una vasca. Nel diorama la via passa più vicina che nella realtà: se la sagoma tocca
   * la carreggiata, la fontana si sposta di quel poco che serve.
   */
  quattroFontane([e0, n0]) {
    const u = [0.92, -0.38], v = [0.38, 0.92];                               // assi della sagoma in OSM
    let best = null;
    for (let r = 0; r <= 6 && !best; r += 0.5) {
      for (let k = 0; k < (r ? 16 : 1); k++) {
        const a = (k / 16) * TAU, e = e0 + Math.cos(a) * r, n = n0 + Math.sin(a) * r;
        const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([x, y]) => {
          const pe = e + u[0] * x * 1.9 + v[0] * y * 1.9, pn = n + u[1] * x * 1.9 + v[1] * y * 1.9;
          return this.net.conformerClearance(pe, pn) > 0.3 && !Buildings.occupied(pe, pn);
        });
        if (ok) { best = [e, n]; break; }
      }
    }
    if (!best) return;
    const tb = this.near(best), y = Terrain.heightAt(...best), { light, stone, water, dark } = this.col;
    const marble = new THREE.Color('#f2ede2'), serpent = new THREE.Color('#d8ccb0');
    const core = wallFrame(tb, best, v);
    core.box(2.2, 3.1, 1.7, stone, 0, y, 0);                                  // corpo
    core.box(2.5, 0.35, 2.0, light, 0, y + 3.1, 0);                            // cornice
    for (const [x, z] of [[-1.1, -0.85], [1.1, -0.85], [1.1, 0.85], [-1.1, 0.85]]) {
      core.add(new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.28, 0.25], [0.18, 0.5], [0.24, 0.7], [0, 0.95]].map(([a, b]) => new THREE.Vector2(a, b)), 6), light, x, y + 3.45, z);   // pinnacoli
    }
    for (const [dir, w, d] of [[v, 2.2, 0.85], [[-v[0], -v[1]], 2.2, 0.85], [u, 1.7, 1.1], [[-u[0], -u[1]], 1.7, 1.1]]) {
      const f = wallFrame(tb, [best[0] + dir[0] * d, best[1] + dir[1] * d], dir);
      const crown = new THREE.Shape();
      crown.moveTo(-w / 2, 0); crown.lineTo(w / 2, 0); crown.lineTo(w / 2, 0.3); crown.quadraticCurveTo(0, 1.0, -w / 2, 0.3); crown.closePath();
      f.add(new THREE.ExtrudeGeometry(crown, { depth: 0.3, bevelEnabled: false, curveSegments: 4 }), light, 0, y + 3.45, -0.15);   // coronamento curvo
      f.box(w * 0.62, 1.3, 0.06, marble, 0, y + 1.75, 0.03);                 // lapide
      if (w > 2) {
        for (const s of [-1, 1]) {                                            // serpenti marini che versano l'acqua
          f.box(0.75, 0.2, 0.2, serpent, s * 0.45, y + 1.3, 0.1, s * 0.25);
          f.add(new THREE.IcosahedronGeometry(0.17, 0), serpent, s * 0.88, y + 1.32, 0.16);
        }
        f.box(2.0, 0.55, 0.8, light, 0, y, 0.4);                              // vasca
        f.box(1.8, 0.05, 0.6, water, 0, y + 0.5, 0.4);
      } else {
        f.box(0.8, 0.5, 0.5, light, 0, y, 0.25);                              // vaschetta
        f.box(0.2, 0.2, 0.3, dark, 0, y + 1.0, 0.15);                          // cannella
      }
    }
  },

  /**
   * BLOCCO E, luoghi della città moderna, nello strato dei dettagli dei riquadri (solo da vicino):
   * scuole (pennoni, pensilina, cortile col campo da gioco, recinzione), chiese (portale con
   * l'oculo e la croce: nessuna foto verificata dei campanili, quindi niente campanili) e il
   * Casino di Meninni (dal blocco N4 il rudere col giardino: oggetto Meninni).
   * Niente sulla carreggiata: ogni pezzo controlla la distanza dalle vie (`clearance`).
   */
  cityPlaces() {
    for (const b of DATA.city()) {
      if (!b.ground) continue;
      if (b.kind === 8) this.school(b);
      else if (b.kind === 1 && b.name) this.cityChurch(b);
    }
    // blocchi N4 e N4b: il Casino e le villette si preparano dopo «Parti», col primo riquadro che li tocca (Tiles.later)
    if (Meninni.ok) Tiles.later([1430, 1750, -680, -360], () => Meninni.build());
    if (Scacchi.ok) Tiles.later(Scacchi.BB, () => Scacchi.build());              // blocco N5b: Casino Scacchi, cappella, terrazzamenti
    if (Sportland.ok) Tiles.later(Sportland.BB, () => Sportland.build());          // blocco N5b: i campi di Sportland
    Tiles.later([520, 830, -540, -320], () => Villette.build());
    Tiles.later([100, 600, 100, 700], () => Villette.buildGardensZone([100, 600, 100, 700]));
    Tiles.later([-200, 400, -200, 400], () => Villette.buildGardensZone([-200, 400, -200, 400]));
    Tiles.later([250, 1200, 500, 1800], () => Villette.buildGardensZone([250, 1200, 500, 1800]));
    Tiles.later([200, 1000, -600, 200], () => Villette.buildGardensZone([200, 1000, -600, 200]));
    Tiles.later([-840, 2760, -1200, 1980], () => Villette.buildGardensZone([-840, 2760, -1200, 1980]));
    Tiles.later(Capotenda.BB, () => Capotenda.build());   // blocco N5: guado, passerella, cave, grotta, muretti, vigna
  },

  /** Punto libero: lontano dalle vie (almeno `gap` m dal bordo) e fuori dagli edifici. */
  free(e, n, gap = 0.8) {
    return Terrain.conformer.clearance(e, n) > gap && !Buildings.occupied(e, n);
  },

  /** Staccionata o recinzione tra A e B ([est, nord]), un pannello ogni `step` m che segue il terreno. */
  fence(tb, A, B, h, color, { step = 2.5, rail = false, thin = false, gate = null } = {}) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / step)), rot = Math.atan2(B[1] - A[1], B[0] - A[0]);
    for (let i = 0; i < k; i++) {
      const t0 = i / k, t1 = (i + 1) / k, e = lerp(A[0], B[0], (t0 + t1) / 2), n = lerp(A[1], B[1], (t0 + t1) / 2);
      if (gate && Math.hypot(e - gate[0], n - gate[1]) < 2.2) continue;
      if (!this.free(e, n, 0.6) || !this.free(lerp(A[0], B[0], t0), lerp(A[1], B[1], t0), 0.4) || !this.free(lerp(A[0], B[0], t1), lerp(A[1], B[1], t1), 0.4)) continue;
      const y = Terrain.heightAt(e, n), len = (L / k) + 0.04;
      if (rail) {                                                        // due traverse (di legno, o di ferro con `thin`) e il palo
        const r = thin ? 0.05 : 0.1;
        for (const hy of thin ? [0.15, h] : [h * 0.45, h * 0.9]) tb.addGeometry(new THREE.BoxGeometry(len, r, r * 0.8).rotateY(rot).translate(e, y + hy, -n), color);
        const px = lerp(A[0], B[0], t0), pn = lerp(A[1], B[1], t0);
        tb.addGeometry(new THREE.BoxGeometry(r * 1.4, h, r * 1.4).translate(px, Terrain.heightAt(px, pn) + h / 2 - 0.05, -pn), color);
      } else {
        tb.addGeometry(new THREE.BoxGeometry(len, h, 0.05).rotateY(rot).translate(e, y + h / 2, -n), color);
      }
    }
  },

  /** Inviluppo convesso di punti [est, nord], in senso antiorario. */
  hull(pts) {
    const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length > 1 && cross(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
    for (const p of P.reverse()) { while (up.length > 1 && cross(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  },

  /**
   * SCUOLA: ingresso coi gradini, pensilina (o la tettoia curva) e pennoni con le bandiere, cortile col campo da gioco,
   * recinzione; dalla tabella SCUOLE (blocco N3) le scale antincendio e il tipo di recinzione. Le scuole al piano terra
   * di un palazzo (Street View) hanno solo l'etichetta.
   */
  school(b) {
    const sc = SCUOLE[b.name] ?? {};
    if (sc.palazzo) return;
    const ring = b.rings[0], front = this.frontEdge(ring, 6);
    if (!front) return;
    const tb = this.near(front.M), f = this.frame(front, tb), y = f.ground;
    const concrete = new THREE.Color('#d8d3c8'), green = new THREE.Color('#3e5c48'), white = new THREE.Color('#f2efe8');
    const flags = [['#2e8b4a', '#f4f1ea', '#c8363a'], ['#1d4f9c', '#1d4f9c', '#1d4f9c']];   // Italia, Europa
    const onWall = (x, z) => { const t = [-front.n[1], front.n[0]]; return [front.M[0] + t[0] * x + front.n[0] * z, front.M[1] + t[1] * x + front.n[1] * z]; };
    // ingresso vetrato e, dove c'è posto fuori dalla via, due gradini (blocco N3)
    const steps = front.clear > 1.6 && [-1.3, 1.3].every((x) => this.free(...onWall(x, 1.0), 0.3)) ? 0.34 : 0;
    f.box(1.9, 2.5, 0.08, new THREE.Color('#2f3438'), 0, y + steps, 0.05);
    for (const s of [-1, 1]) f.box(0.12, 2.6, 0.14, this.col.iron, s * 1.0, y + steps, 0.08);
    if (steps) for (let k = 0; k < 2; k++) f.box(2.8, 0.17 * (k + 1) + 0.3, 1.0 - k * 0.32, concrete, 0, y - 0.3, (1.0 - k * 0.32) / 2 + 0.02);
    for (const side of sc.scale ?? []) this._scalaAntincendio(f, side * (front.len / 2 - 2.6), y, b.top ?? y + 7.6, onWall);
    const pw = Math.min(5, front.len - 1);
    if (front.clear > 2.4 && [[-pw / 2, 1.7], [pw / 2, 1.7]].every(([x, z]) => this.free(...onWall(x, z), 0.3))) {
      if (sc.tettoia === 'curva') {                                                     // tettoia curva sull'ingresso (Valerio)
        const arc = new THREE.Shape();
        arc.absarc(0, 0, 1.9, 0.25, Math.PI - 0.25, false); arc.absarc(0, 0, 1.75, Math.PI - 0.25, 0.25, true);
        f.add(new THREE.ExtrudeGeometry(arc, { depth: 1.8, bevelEnabled: false, curveSegments: 8 }), new THREE.Color('#5d7d8c'), 0, y + 1.7 + steps, 0.0);
      } else f.box(pw, 0.22, 1.6, concrete, 0, y + 3 + steps, 0.8);                    // pensilina
      flags.forEach((cols, k) => {
        const x = (k ? 1 : -1) * Math.min(front.len / 2 - 0.6, 4.2), z = Math.min(2.2, front.clear - 0.9);
        if (!this.free(...onWall(x, z), 0.4) || !this.free(...onWall(x + 1.4, z), 0.4)) return;
        f.box(0.1, 7.5, 0.1, this.col.iron, x, y, z);
        cols.forEach((c, i) => f.box(0.42, 0.9, 0.03, new THREE.Color(c), x + 0.26 + i * 0.42, y + 6.4, z));
      });
    }
    // Cortile: un campo da 14 × 26 m sul lato più libero, altrimenti niente.
    const rect = Plane.orientedRect(ring), court = { w: 14, l: 26 };
    let best = null;
    for (const [du, dv, along] of [[0, 1, 1], [0, -1, 1], [1, 0, 0], [-1, 0, 0]]) {
      const off = du ? rect.hl + 4 + court.w / 2 : rect.hw + 4 + court.w / 2;
      const c = [rect.c[0] + (rect.u[0] * du + rect.v[0] * dv) * off, rect.c[1] + (rect.u[1] * du + rect.v[1] * dv) * off];
      const ax = along ? rect.u : rect.v, bx = along ? rect.v : rect.u;       // lato lungo del campo parallelo alla scuola
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, q]) => [c[0] + ax[0] * a * court.l / 2 + bx[0] * q * court.w / 2, c[1] + ax[1] * a * court.l / 2 + bx[1] * q * court.w / 2]);
      const probe = [...corners, c, ...corners.map((p) => [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2])];
      if (!probe.every(([e, n]) => this.free(e, n, 1.5))) continue;
      const hs = probe.map(([e, n]) => Terrain.heightAt(e, n)), drop = Math.max(...hs) - Math.min(...hs);
      if (drop < 1.6 && (!best || drop < best.drop)) best = { c, ax, bx, corners, drop, top: Math.max(...hs) };
    }
    let lot = ring;
    if (best) {
      const { c, ax, bx, top } = best, rot = Math.atan2(ax[1], ax[0]);
      const slab = (w, l, h, col, dx = 0, dy = 0, yy = top) => tb.addGeometry(new THREE.BoxGeometry(l, h, w).rotateY(rot)
        .translate(c[0] + ax[0] * dx + bx[0] * dy, yy + h / 2, -(c[1] + ax[1] * dx + bx[1] * dy)), col);
      slab(court.w, court.l, top - Terrain.heightAt(...c) + 0.35, new THREE.Color('#b85f45'), 0, 0, Terrain.heightAt(...c) - 0.2);   // campo in resina
      for (const q of [-1, 1]) slab(0.12, court.l - 1, 0.02, white, 0, q * (court.w / 2 - 0.6), top + 0.15);
      for (const q of [-1, 0, 1]) slab(court.w - 1.2, 0.12, 0.02, white, q * (court.l / 2 - 0.5), 0, top + 0.15);
      for (const q of [-1, 1]) {                                                       // canestri
        slab(0.12, 0.12, 3.2, this.col.iron, q * (court.l / 2 - 0.2), 0, top + 0.15);
        slab(1.6, 0.08, 1.0, white, q * (court.l / 2 - 0.5), 0, top + 2.8);
      }
      lot = [...ring, ...best.corners];
    }
    // Recinzione verde attorno a scuola e cortile, a 3 m, con il cancello davanti all'ingresso.
    const h = this.hull(lot), cx = h.reduce((a, p) => a + p[0], 0) / h.length, cn = h.reduce((a, p) => a + p[1], 0) / h.length;
    const out = h.map(([e, n]) => { const d = Math.hypot(e - cx, n - cn) || 1; return [e + ((e - cx) / d) * 3, n + ((n - cn) / d) * 3]; });
    const gate = [front.M[0] + front.n[0] * 3, front.M[1] + front.n[1] * 3];
    const R = sc.recinto, iron = this.col.iron;
    out.forEach((A, i) => {
      const B = out[(i + 1) % out.length];
      if (R === 'muro') {                                                                // muretto con la ringhiera (Montemurro, Ingannamorte)
        this.fence(tb, A, B, 1.1, new THREE.Color('#cfc6b4'), { gate });
        this.fence(tb, A, B, 2.0, iron, { gate, rail: true, thin: true, step: 1.25 });
      } else if (R === 'sbarre') this.fence(tb, A, B, 2.3, new THREE.Color('#8e9195'), { gate });   // cancellata alta (Liceo Tarantino)
      else this.fence(tb, A, B, R === 'azzurro' ? 1.5 : 1.7, R === 'azzurro' ? new THREE.Color('#86b4d2') : green, { gate });
    });
  },

  /** Scala antincendio di acciaio a zig-zag sulla fronte di una scuola: rampe tra i piani, pianerottoli, ringhiera e montanti. */
  _scalaAntincendio(f, x0, y, top, onWall) {
    if (![-1.8, 0, 1.8].every((dx) => this.free(...onWall(x0 + dx, 1.4), 0.3))) return;
    const steel = new THREE.Color('#9aa0a4'), H = 3.4, floors = Math.max(1, Math.floor((top - y - 1) / H));
    for (const dx of [-1.8, 1.8]) for (const z of [0.25, 1.35]) f.box(0.1, floors * H + 1.1, 0.1, steel, x0 + dx, y, z);   // montanti
    for (let k = 1; k <= floors; k++) {
      const yl = y + k * H, dir = k % 2 ? 1 : -1;
      f.box(3.8, 0.1, 1.2, steel, x0, yl, 0.8);                                         // pianerottolo
      f.box(3.8, 0.05, 0.05, steel, x0, yl + 1.05, 1.4);                                // ringhiera
      const L = Math.hypot(3.2, H), ang = Math.atan2(H, 3.2) * dir;
      f.box(L, 0.08, 1.0, steel, x0, yl - H / 2 - 0.04, 0.8, ang);                    // rampa
      f.box(L, 0.05, 0.05, steel, x0, yl - H / 2 + 0.95, 1.35, ang);                  // corrimano
    }
  },

  /** CHIESA DELLA CITTÀ: portale con l'oculo sul lato che guarda la via e la croce in cima alla facciata. */
  cityChurch(b) {
    if (b.facade) { this.facciata(b.facade, b.rings[0]); return; }   // blocco N3: facciata rifatta dalle foto
    const front = this.frontEdge(b.rings[0], 6);
    if (!front || front.clear < 0.6) return;
    const tb = this.near(front.M), f = this.frame(front, tb), big = Math.abs(Plane.signedArea(b.rings[0])) > 500;
    this.churchPortal(f, big, b.top - f.ground > 9);
    if (b.rings.length > 1) return;                                     // col chiostro il tetto è piano: niente croce
    f.box(0.22, 2.2, 0.22, this.col.light, 0, b.top + 0.4, -0.3);
    f.box(1.2, 0.22, 0.22, this.col.light, 0, b.top + 1.8, -0.3);
  },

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
      k.forEach((A, i) => this.fence(tb, A, k[(i + 1) % 4], 3.2, col.mesh, { step: 3, rail: true, thin: true }));
    }
    {
      const r = rectOf(P(B.tribuna)), tb = this.near(r.c), y = Terrain.heightAt(...r.c);   // tribunetta a tre gradoni
      for (let k = 0; k < 3; k++) {
        const p = at(r.c, r.a, 0, (k - 1) * (r.W / 3));
        tb.addGeometry(new THREE.BoxGeometry(r.L, 0.45 * (k + 1), r.W / 3).rotateY(r.a).translate(p[0], y + 0.22 * (k + 1), -p[1]), col.concrete);
      }
    }
    const q = B.quercus, sport = (p) => Relief.coverAt(...p) === COVER.SPORT;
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
          if (!this.free(e, n, 0.3)) continue;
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

  /**
   * BLOCCO M1, STADIO «STEFANO VICINO» (sagome OSM in GEO.sport; satellite e Wikipedia solo come
   * riferimento): campo in erba sintetica con le righe e le porte; a est la gradinata scoperta sulla
   * sagoma OSM della tribuna, a ovest la tribuna coperta (coperta nel 2024–2025), la curva a sud e un
   * settore a nord; quattro torri faro e il muro di cinta sul contorno dello stadio con gli ingressi
   * verso le vie. Le parti grandi stanno nello strato «edifici» (si vedono anche da lontano), righe e
   * porte in quello dei dettagli. Il terreno sotto è spianato (Stadio.platform).
   */
  stadio() {
    const D = Stadio.data;
    if (!D?.stadio) return;
    let { c, u, v, hl, hw } = D.rect;
    if (hw > hl) { [hl, hw] = [hw, hl]; [u, v] = [v, [-u[1], u[0]]]; }
    const y0 = D.y, a = Math.atan2(u[1], u[0]), C = (h) => new THREE.Color(h);
    const col = {
      turf: [C('#4f8d45'), C('#457f3e')], white: C('#f3f1ea'), net: C('#c9cdd0'), concrete: [C('#bdb8ae'), C('#cfcac0')],
      wall: C('#d8d1c2'), roof: C('#5b6066'), steel: C('#6e7378'), lamp: C('#f4ecd2'), seat: C('#2f5d9a'),
    };
    const P = (x, y) => [c[0] + u[0] * x + v[0] * y, c[1] + u[1] * x + v[1] * y];
    const layer = (x, y, near) => (near ? this.near(P(x, y)) : Tiles.builderAt(...P(x, y), 'edifici'));
    /** Parallelepipedo nel sistema del campo (x lungo, y di traverso): base alla quota yb, alto H. */
    const box = (x, y, L, H, W, yb, color, near = false, rot = 0) => {
      const p = P(x, y);
      layer(x, y, near).addGeometry(new THREE.BoxGeometry(L, H, W).rotateY(a + rot).translate(p[0], yb + H / 2, -p[1]), color);
    };
    const inside = (x, y) => Plane.contains(D.stadio, ...P(x, y));
    const clear = (x, y, gap = 0.5) => Terrain.conformer.clearance(...P(x, y)) > gap;
    // Campo: lastra d'erba sintetica, strisce di taglio, righe e porte
    box(0, 0, 2 * hl, 0.7, 2 * hw, y0 - 0.6, col.turf[0]);
    for (let k = 0; k < 12; k++) box(-hl + (k + 0.5) * (hl / 6), 0, hl / 6, 0.02, 2 * hw - 0.6, y0 + 0.1, col.turf[k % 2], true);
    const Lf = 2 * hl - 5, Wf = 2 * hw - 5, ly = y0 + 0.125;
    const line = (x, y, L, W) => box(x, y, L, 0.012, W, ly, col.white, true);
    for (const s of [-1, 1]) { line(0, (s * Wf) / 2, Lf, 0.12); line((s * Lf) / 2, 0, 0.12, Wf); }
    line(0, 0, 0.12, Wf);
    for (let k = 0; k < 20; k++) {                                                        // cerchio di centrocampo
      const t = ((k + 0.5) / 20) * TAU, r = 9.15, p0 = P(Math.cos(t - 0.16) * r, Math.sin(t - 0.16) * r), p1 = P(Math.cos(t + 0.16) * r, Math.sin(t + 0.16) * r);
      box(Math.cos(t) * r, Math.sin(t) * r, 0.12, 0.012, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.05, ly, col.white, true, Math.atan2(p1[0] - p0[0], -(p1[1] - p0[1])) - a);
    }
    const pw = Math.min(40.3, Wf - 6), gw = 18.32;
    for (const s of [-1, 1]) {
      const g = (s * Lf) / 2;
      line(g - s * 16.5, 0, 0.12, pw); line(g - s * 5.5, 0, 0.12, gw);                   // area di rigore e area di porta
      for (const q of [-1, 1]) { line(g - s * 8.25, (q * pw) / 2, 16.5, 0.12); line(g - s * 2.75, (q * gw) / 2, 5.5, 0.12); }
      box(g - s * 11, 0, 0.3, 0.012, 0.3, ly, col.white, true);                          // dischetto
      for (const q of [-1, 1]) box(g, q * 3.66, 0.12, 2.44, 0.12, y0 + 0.1, col.white, true);   // pali
      box(g, 0, 0.12, 0.12, 7.44, y0 + 2.48, col.white, true);                            // traversa
      box(g + s * 1.6, 0, 0.04, 2.1, 7.3, y0 + 0.1, col.net, true);                       // rete: fondo e fianchi
      for (const q of [-1, 1]) box(g + s * 0.8, q * 3.66, 1.6, 2.1, 0.04, y0 + 0.1, col.net, true);
    }
    // Gradinata est, sulla sagoma OSM della tribuna: file che salgono allontanandosi dal campo
    const stepRows = (x0, y0r, L, rows, depth, rise, out, rot = 0) => {
      for (let k = 0; k < rows; k++) {
        const y = y0r + out * (k + 0.5) * depth, top = y0 + 0.5 + (k + 1) * rise;
        box(x0, y, L, top - (y0 - 0.4), depth + 0.02, y0 - 0.4, col.concrete[k % 2], false, rot);
        if (k % 2 === 0) box(x0, y - out * depth * 0.2, L - 0.4, 0.12, 0.35, top, col.seat, true, rot);   // fila di seggiolini
      }
      return y0 + 0.5 + rows * rise;
    };
    const east = D.tribuna && Plane.orientedRect(D.tribuna);
    const se = east ? Math.sign((east.c[0] - c[0]) * v[0] + (east.c[1] - c[1]) * v[1]) || 1 : 1;
    if (east) {
      const ex = (east.c[0] - c[0]) * u[0] + (east.c[1] - c[1]) * u[1], ey = (east.c[0] - c[0]) * v[0] + (east.c[1] - c[1]) * v[1];
      const len = 2 * Math.max(east.hl, east.hw), dep = 2 * Math.min(east.hl, east.hw), rows = Math.max(3, Math.floor(dep / 0.8));
      const top = stepRows(ex, ey - se * dep / 2, len, rows, dep / rows, 0.42, se);
      box(ex, ey + se * (dep / 2 + 0.15), len, top + 1.1 - (y0 - 0.4), 0.3, y0 - 0.4, col.wall);   // muro dietro
    }
    // Tribuna ovest coperta: file più alte, il tetto sulle colonne dietro
    {
      const sw = -se, depth = 0.95, rows = 10, front = hw + 1.6;
      let L = 2 * hl * 0.82;
      while (L > 30 && !(inside(-L / 2, sw * (front + rows * depth)) && inside(L / 2, sw * (front + rows * depth)))) L -= 4;
      if (L > 30) {
        const top = stepRows(0, sw * front, L, rows, depth, 0.5, sw), back = sw * (front + rows * depth);
        box(0, back + sw * 0.15, L, top + 1.2 - (y0 - 0.4), 0.3, y0 - 0.4, col.wall);
        const roofY = top + 3.2, deep = rows * depth + 1.5;
        box(0, sw * (front + rows * depth - deep / 2 + 0.3), L + 2, 0.28, deep, roofY, col.roof);
        for (let x = -L / 2 + 2; x <= L / 2 - 2 + 0.01; x += 8) box(x, back, 0.35, roofY - top, 0.35, top, col.steel);
        box(0, back + sw * 0.15, L, roofY - top, 0.25, top, col.wall);                      // il fondo chiuso sotto il tetto
      }
    }
    // Curva a sud e settore a nord (dove ci stanno dentro il recinto)
    const south = Math.sign((P(hl, 0)[1] - P(-hl, 0)[1])) > 0 ? -1 : 1;                      // l'estremo più a sud
    for (let k = 0; k < 4; k++) {
      const R = hw + 2 + k * 0.9, top = y0 + 0.5 + (k + 1) * 0.42, m = 14;
      for (let q = 0; q < m; q++) {
        const arc = (tt) => P(south * (hl - hw * 0.35) + south * Math.cos(tt) * R * 0.55, Math.sin(tt) * R);
        const t = -Math.PI / 2 + ((q + 0.5) / m) * Math.PI, x = south * (hl - hw * 0.35) + south * Math.cos(t) * R * 0.55, y = Math.sin(t) * R;
        if (!inside(x, y) || !clear(x, y, 1)) continue;
        const p0 = arc(t - Math.PI / (2 * m)), p1 = arc(t + Math.PI / (2 * m)), seg = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.4;
        box(x, y, 0.9, top - (y0 - 0.4), seg, y0 - 0.4, col.concrete[k % 2], false, Math.atan2(p1[0] - p0[0], -(p1[1] - p0[1])) - a);   // lungo l'arco
      }
    }
    {
      const nx = -south, x0 = nx * (hl + 1.5), L = 26;
      if (inside(x0 + nx * 4, se * hw * 0.35 - L / 2) && inside(x0 + nx * 4, se * hw * 0.35 + L / 2)) {
        for (let k = 0; k < 4; k++) box(x0 + nx * (k + 0.5) * 0.9, se * hw * 0.35, 0.9, 0.9 + (k + 1) * 0.42, L, y0 - 0.4, col.concrete[k % 2]);
      }
    }
    // Torri faro ai quattro angoli
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      let spot = null;
      for (const d of [hw + 13, hw + 7, hw + 4]) if (inside(sx * (hl - 2), sy * d) && clear(sx * (hl - 2), sy * d, 2)) { spot = [sx * (hl - 2), sy * d]; break; }
      if (!spot) continue;
      const p = P(...spot), tb = Tiles.builderAt(...p, 'edifici'), yy = Terrain.heightAt(...p), h = 26;
      tb.addGeometry(new THREE.CylinderGeometry(0.22, 0.42, h, 6).translate(p[0], yy + h / 2, -p[1]), col.steel);
      const toward = Math.atan2(-(c[1] - p[1]), c[0] - p[0]);
      tb.addGeometry(new THREE.BoxGeometry(0.5, 2.2, 4).rotateZ(-0.35).rotateY(toward).translate(p[0], yy + h + 0.6, -p[1]), col.lamp);
    }
    // Muro di cinta sul contorno dello stadio, con gli ingressi dove il contorno è più vicino alle vie
    const ring = D.stadio, samples = [];
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / 4));
      for (let q = 0; q < k; q++) samples.push({ A: [lerp(A[0], B[0], q / k), lerp(A[1], B[1], q / k)], B: [lerp(A[0], B[0], (q + 1) / k), lerp(A[1], B[1], (q + 1) / k)] });
    }
    const dist = (m) => Terrain.conformer.clearance((m.A[0] + m.B[0]) / 2, (m.A[1] + m.B[1]) / 2);
    const gates = [];
    for (const m of [...samples].sort((x, y) => dist(x) - dist(y))) {
      const M = [(m.A[0] + m.B[0]) / 2, (m.A[1] + m.B[1]) / 2];
      if (gates.length < 2 && gates.every((g) => Math.hypot(g[0] - M[0], g[1] - M[1]) > 50)) gates.push(M);
    }
    this.stadioIngressi = gates;
    for (const m of samples) {
      const M = [(m.A[0] + m.B[0]) / 2, (m.A[1] + m.B[1]) / 2], L = Math.hypot(m.B[0] - m.A[0], m.B[1] - m.A[1]);
      if (Terrain.conformer.clearance(...M) < 0.6) continue;
      const tb = Tiles.builderAt(...M, 'edifici'), yy = Math.min(Terrain.heightAt(...m.A), Terrain.heightAt(...m.B)) - 0.3, r = Math.atan2(m.B[1] - m.A[1], m.B[0] - m.A[0]);
      const gate = gates.find((g) => Math.hypot(g[0] - M[0], g[1] - M[1]) < 3.5);
      if (gate) {
        if (Math.hypot(gate[0] - M[0], gate[1] - M[1]) > 2) tb.addGeometry(new THREE.BoxGeometry(0.7, 3.4, 0.7).translate(M[0], yy + 1.7, -M[1]), col.wall);   // pilastro
        continue;
      }
      tb.addGeometry(new THREE.BoxGeometry(L + 0.05, Math.max(Terrain.heightAt(...m.A), Terrain.heightAt(...m.B)) + 2.6 - yy, 0.3).rotateY(r).translate(M[0], (yy + Math.max(Terrain.heightAt(...m.A), Terrain.heightAt(...m.B)) + 2.6) / 2, -M[1]), col.wall);
    }
  },

  /**
   * BLOCCO 4.3, CAMPI DA CALCIO E CALCETTO DELLE CHIESE E DEGLI ORATORI (senza etichetta né card):
   * - Campo sportivo parrocchiale SS. Crocifisso «Giuseppe Dipalma» (adiacente al complesso di [445.9, -563.5], a [470.5, -557.5],
   *   più il campetto interno nel chiostro a [435.1, -578.6]);
   * - Campetto parrocchiale di San Domenico (adiacente al convento di [557.6, -74.7], a [593.6, -84.7], più il campetto
   *   dell'oratorio nel grande cortile interno a [554.7, -63.7]);
   * - Campetti degli oratori parrocchiali cittadini: Gesù Buon Pastore (Via Guardialto), Spirito Santo (Via Bari),
   *   Santi Pietro e Paolo (Via Falcone e Borsellino).
   * Manto in erba sintetica a strisce bicolori, linee regolamentari bianche, porte con rete, recinzione alta con pali
   * e correnti, torri faro d'angolo e panchine. La base sta nello strato «edifici» (visibile anche da lontano).
   */
  campiSportivi() {
    const C = (h) => new THREE.Color(h);
    const col = {
      turf: [C('#4d8c3c'), C('#427d34')], white: C('#f3f1ea'), net: C('#c8ccd0'),
      skirt: C('#a89f8c'), post: C('#2d4d38'), wire: C('#395c45'), pole: C('#7a8085'),
      lamp: C('#f5efd6'), bench: C('#335c96'),
    };
    const pitches = [
      // SS. Crocifisso: campo da calcetto reale su Via Teano (OSM way 622105965, memorial Peppe Dipalma)
      { c: [448.5, -525.0], L: 26.3, W: 17.2, deg: -76, lights: true, benches: true },
      // 04/11/2026 (blocco 4.11): tolto campetto chiostro SS. Crocifisso a [435.1, -578.6] (chiostro con giardino alberato, nessun campo)
      // San Domenico: campo parrocchiale sul fianco est (OSM way 653332895, satellite Maps)
      { c: [596.0, -97.3], L: 26.5, W: 13.5, deg: -6, lights: true, benches: true },
      // 04/11/2026 (blocco 4.11): tolto campetto chiostro San Domenico a [554.7, -63.7] (chiostro pavimentato, nessun campo)
      // Oratori delle parrocchie cittadine
      // 04/11/2026 (blocco 4.11): tolto campo Gesù Buon Pastore a [1092.5, -181.5] (inesistente su satellite/OSM)
      // 04/11/2026 (blocco 4.11): tolto campo Spirito Santo a [1744.0, 178.0] (inesistente su satellite/OSM)
      // 04/11/2026 (blocco 4.11): tolto campo Santi Pietro e Paolo a [1065.0, 1113.5] (inesistente sul sagrato/chiesa)
      // 18/10/2026: tolto il campo «Madonna delle Grazie» a [-275, 455], nel prato sotto Botromagno: non esiste (committente)
    ];
    this.pitchPolys = [];
    this.insidePitch = (e, n) => this.pitchPolys.some((poly) => Plane.contains(poly, e, n));
    for (const p of pitches) {
      const a = (p.deg * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], v = [-u[1], u[0]];
      const hl = p.L / 2, hw = p.W / 2;
      const P = (x, z) => [p.c[0] + u[0] * x + v[0] * z, p.c[1] + u[1] * x + v[1] * z];
      // Verifica sicurezza: nessun punto del campo può invadere una strada
      const samples = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw], [0, 0], [-hl, 0], [hl, 0], [0, -hw], [0, hw]];
      if (samples.some(([x, z]) => (Terrain.conformer.clearance(...P(x, z)) ?? 999) < 1.0)) continue;
      this.pitchPolys.push([P(-hl - 2.5, -hw - 2.5), P(hl + 2.5, -hw - 2.5), P(hl + 2.5, hw + 2.5), P(-hl - 2.5, hw + 2.5)]);
      const hs = samples.map(([x, z]) => Terrain.heightAt(...P(x, z)));
      const y0 = Math.max(...hs) + 0.08, low = Math.min(...hs) - 0.35;
      const etb = Tiles.builderAt(...p.c, 'edifici'), dtb = this.near(p.c);
      const box = (tb, x, z, l, h, w, yb, color, rot = 0) => {
        const q = P(x, z);
        tb.addGeometry(new THREE.BoxGeometry(l, h, w).rotateY(a + rot).translate(q[0], yb + h / 2, -q[1]), color);
      };
      // Basamento livellato e manto a strisce bicolori
      box(etb, 0, 0, p.L + 0.8, y0 - low, p.W + 0.8, low, col.skirt);
      box(etb, 0, 0, p.L, 0.04, p.W, y0, col.turf[0]);
      const stripes = Math.max(6, Math.round(p.L / 3.2));
      const sw = (p.L - 0.8) / stripes;
      for (let k = 0; k < stripes; k++) {
        box(dtb, -hl + 0.4 + (k + 0.5) * sw, 0, sw, 0.02, p.W - 0.8, y0 + 0.04, col.turf[k % 2]);
      }
      // Linee regolamentari bianche (perimetro, metà campo, cerchio di centrocampo, aree di rigore)
      const Lf = p.L - 1.6, Wf = p.W - 1.6, ly = y0 + 0.062;
      const line = (x, z, l, w, rot = 0) => box(dtb, x, z, l, 0.015, w, ly, col.white, rot);
      for (const s of [-1, 1]) {
        line(0, (s * Wf) / 2, Lf, 0.10);
        line((s * Lf) / 2, 0, 0.10, Wf);
      }
      line(0, 0, 0.10, Wf);
      const rc = Math.min(3.0, Wf * 0.24);
      for (let k = 0; k < 16; k++) {
        const t = ((k + 0.5) / 16) * TAU, seg = (TAU * rc) / 16 + 0.04;
        line(Math.cos(t) * rc, Math.sin(t) * rc, 0.09, seg, t);
      }
      const penD = Math.min(4.2, Lf * 0.18), penW = Math.min(8.2, Wf * 0.62);
      const goalW = p.courtyard ? 2.4 : 3.0, goalH = p.courtyard ? 1.85 : 2.05, goalD = 1.0;
      for (const s of [-1, 1]) {
        const gx = (s * Lf) / 2;
        line(gx - s * penD, 0, 0.10, penW);
        for (const q of [-1, 1]) line(gx - (s * penD) / 2, (q * penW) / 2, penD, 0.10);
        box(dtb, gx - s * (penD * 0.72), 0, 0.22, 0.016, 0.22, ly, col.white); // dischetto
        // Porte da calcetto con pali, traversa e rete
        for (const q of [-1, 1]) {
          box(dtb, gx, (q * goalW) / 2, 0.10, goalH, 0.10, y0 + 0.05, col.white);
          box(dtb, gx + (s * goalD) / 2, (q * goalW) / 2, goalD, 0.04, 0.06, y0 + 0.05, col.net);
        }
        box(dtb, gx, 0, 0.10, 0.10, goalW + 0.12, y0 + goalH, col.white);
        box(dtb, gx + s * goalD, 0, 0.04, goalH - 0.05, goalW, y0 + 0.05, col.net);
      }
      // Recinzione perimetrale alta con montanti e correnti
      if (!p.courtyard) {
        const fh = 4.0, ox = hl + 0.3, oz = hw + 0.3;
        for (const [x0, z0, x1, z1] of [[-ox, -oz, ox, -oz], [ox, -oz, ox, oz], [ox, oz, -ox, oz], [-ox, oz, -ox, -oz]]) {
          const sideL = Math.hypot(x1 - x0, z1 - z0), m = Math.max(2, Math.round(sideL / 3.2));
          const rot = Math.abs(z1 - z0) > Math.abs(x1 - x0) ? Math.PI / 2 : 0;
          for (let i = 0; i <= m; i++) {
            const xm = lerp(x0, x1, i / m), zm = lerp(z0, z1, i / m);
            if (Terrain.conformer.clearance(...P(xm, zm)) < 0.8) continue;
            box(dtb, xm, zm, 0.08, fh, 0.08, y0, col.post);
          }
          for (const rh of [0.9, 2.0, 3.1, fh - 0.05]) {
            box(dtb, (x0 + x1) / 2, (z0 + z1) / 2, sideL, 0.035, 0.035, y0 + rh, rh > 3.5 ? col.post : col.wire, rot);
          }
        }
      }
      // Panchine coperte a bordo campo e torri faro agli angoli
      if (p.benches) {
        for (const s of [-1, 1]) {
          if (this.free(...P(s * 3.8, -hw - 0.9), 0.8)) {
            box(dtb, s * 3.8, -hw - 0.85, 2.6, 1.65, 0.75, y0, col.bench);
            box(dtb, s * 3.8, -hw - 0.80, 2.4, 0.08, 0.38, y0 + 0.45, col.white);
          }
        }
      }
      if (p.lights) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const spot = P(sx * (hl + 0.6), sz * (hw + 0.6));
          if (Terrain.conformer.clearance(...spot) < 1.0) continue;
          box(etb, sx * (hl + 0.6), sz * (hw + 0.6), 0.22, 9.2, 0.22, y0 - 0.2, col.pole);
          box(etb, sx * (hl + 0.35), sz * (hw + 0.35), 0.55, 0.42, 1.15, y0 + 8.9, col.lamp, sx * sz * 0.45);
        }
      }
    }
  },

  /**
   * BLOCCO M1, FIERA DI SAN GIORGIO (area OSM w478401751, cancello OSM n8763525337; Street View di
   * aprile 2025 solo come riferimento): recinzione di muretto basso in cemento con la rete metallica
   * sopra, il cancello tra due pilastri e il botteghino giallo accanto; i padiglioni sono capannoni
   * (Tiles._building, tipo 10) con i portoni grandi bordati di giallo. Mai sulle vie.
   */
  fiera() {
    const D = Stadio.data;
    if (!D?.fiera) return;
    const C = (h) => new THREE.Color(h), col = { wall: C('#cfc8b9'), mesh: C('#9aa0a6'), post: C('#5d6166'), yellow: C('#e3c04a'), door: C('#2f2f33'), roof: C('#e9e4d8') };
    const gate = D.cancello, ring = D.fiera;
    const nearStadium = (e, n) => D.stadio && (Plane.contains(D.stadio, e, n) || Botromagno.edgeDist(D.stadio, e, n) < 3);
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / 2.5)), r = Math.atan2(B[1] - A[1], B[0] - A[0]);
      for (let q = 0; q < k; q++) {
        const e = lerp(A[0], B[0], (q + 0.5) / k), n = lerp(A[1], B[1], (q + 0.5) / k);
        if (gate && Math.hypot(e - gate[0], n - gate[1]) < 3.5) continue;
        if (nearStadium(e, n) || !this.free(e, n, 0.5)) continue;
        const tb = this.near([e, n]), y = Terrain.heightAt(e, n), len = L / k + 0.03;
        tb.addGeometry(new THREE.BoxGeometry(len, 1.0, 0.25).rotateY(r).translate(e, y + 0.2, -n), col.wall);           // muretto
        for (const h of [1.25, 1.8, 2.3]) tb.addGeometry(new THREE.BoxGeometry(len, 0.035, 0.035).rotateY(r).translate(e, y + h, -n), col.mesh);   // fili della rete
        const p = [lerp(A[0], B[0], q / k), lerp(A[1], B[1], q / k)];
        if (this.free(p[0], p[1], 0.4)) tb.addGeometry(new THREE.BoxGeometry(0.08, 2.3, 0.08).translate(p[0], Terrain.heightAt(...p) + 1.0, -p[1]), col.post);
      }
    }
    if (gate) {
      // il lato del contorno col cancello: pilastri ai lati e il botteghino giallo dentro
      let best = null;
      for (let i = 0; i < ring.length; i++) {
        const A = ring[i], B = ring[(i + 1) % ring.length], d = Botromagno.edgeDist([A, B], gate[0], gate[1]);
        if (!best || d < best.d) best = { d, A, B };
      }
      const L = Math.hypot(best.B[0] - best.A[0], best.B[1] - best.A[1]), t = [(best.B[0] - best.A[0]) / L, (best.B[1] - best.A[1]) / L];
      const cen = Plane.centroid(ring), toIn = [cen[0] - gate[0], cen[1] - gate[1]], inw = Math.sign(-t[1] * toIn[0] + t[0] * toIn[1]) || 1, nrm = [-t[1] * inw, t[0] * inw];
      for (const s of [-1, 1]) {
        const p = [gate[0] + t[0] * 3.5 * s, gate[1] + t[1] * 3.5 * s];
        if (this.free(p[0], p[1], 0.4)) this.near(p).addGeometry(new THREE.BoxGeometry(0.6, 2.6, 0.6).translate(p[0], Terrain.heightAt(...p) + 1.2, -p[1]), col.wall);
      }
      const b = [gate[0] + t[0] * 7 + nrm[0] * 2.5, gate[1] + t[1] * 7 + nrm[1] * 2.5], r = Math.atan2(t[1], t[0]);
      if ([[0, 0], [1.4, 1.2], [-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2]].every(([x, z]) => this.free(b[0] + t[0] * x + nrm[0] * z, b[1] + t[1] * x + nrm[1] * z, 0.6))) {
        const tb = this.near(b), y = Terrain.heightAt(...b);
        tb.addGeometry(new THREE.BoxGeometry(2.6, 2.5, 2.1).rotateY(r).translate(b[0], y + 1.2, -b[1]), col.yellow);    // botteghino
        tb.addGeometry(new THREE.BoxGeometry(3.0, 0.18, 2.5).rotateY(r).translate(b[0], y + 2.55, -b[1]), col.roof);
        const w = [b[0] - nrm[0] * 1.07, b[1] - nrm[1] * 1.07];
        tb.addGeometry(new THREE.BoxGeometry(0.9, 0.8, 0.04).rotateY(r).translate(w[0], y + 1.5, -w[1]), col.door);   // sportello verso la via
      }
    }
    // Portoni grandi dei padiglioni, sui lati liberi, col bordo giallo (al massimo due per padiglione)
    for (const pv of DATA.city().filter((x) => x.kind === 10 && x.ground)) {
      const ring2 = pv.rings[0], ccw = Plane.signedArea(ring2) > 0;
      let doors = 0;
      const edges = ring2.map((A, i) => [A, ring2[(i + 1) % ring2.length]]).sort((x, y) => Math.hypot(y[1][0] - y[0][0], y[1][1] - y[0][1]) - Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]));
      for (const [A, B] of edges) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (doors >= 2 || L < 12) break;
        let nx = (B[1] - A[1]) / L, nn = -(B[0] - A[0]) / L;
        if (!ccw) { nx = -nx; nn = -nn; }
        const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        if (!this.free(M[0] + nx * 4, M[1] + nn * 4, 1.5)) continue;
        const f = wallFrame(Tiles.builderAt(...M, 'edifici'), M, [nx, nn]), y = Terrain.heightAt(M[0] + nx * 1.5, M[1] + nn * 1.5), w = Math.min(6, L * 0.4);
        f.box(w, 5, 0.12, col.door, 0, y, 0.04);
        f.box(w + 0.5, 0.3, 0.16, col.yellow, 0, y + 5, 0.05);
        for (const s of [-1, 1]) f.box(0.25, 5, 0.16, col.yellow, s * (w / 2 + 0.12), y, 0.05);
        doors++;
      }
    }
  },

  /**
   * BLOCCO M2 · VILLA COMUNALE (GEO.m2, OSM): il Monumento ai Caduti rifatto dalle foto e dalle fonti
   * (Pietre della memoria, Giardini storici della Puglia): tre gradini, il dado di marmo bianco con le
   * lapidi dei nomi, e sopra il gruppo in bronzo di Angelo Galli (1934): l'Italia a cavallo col
   * vessillo, due soldati alla carica e il prigioniero con le catene spezzate. Le panchine OSM della
   * Villa (di marmo attorno al monumento, di legno coi braccioli di ferro lungo i viali) e i due
   * «Fontanoni gemelli».
   */
  villaComunale() {
    const M2 = GEO.m2;
    if (!M2) return;
    const C = (h) => new THREE.Color(h);
    const stone = C('#d9d1bf'), marble = C('#efe8d8'), slab = C('#cfc6b2'), carved = C('#8c8270'), bronze = C('#4f5843'), bronze2 = C('#5f6a50');
    if (M2.caduti?.length) {
      const pts = DATA.pairs(M2.caduti), r = Plane.orientedRect(pts), [ce, cn] = r.c;
      // il fronte guarda Viale Orsini e Via Libertà, da dove arriva il vialetto (a nord)
      let front = r.v;
      if (front[1] < 0) front = [-front[0], -front[1]];
      const tb = Tiles.builderAt(ce, cn, 'edifici'), f = wallFrame(tb, [ce, cn], front);
      const y = Math.min(...pts.map(([e, n]) => Terrain.heightAt(e, n))), L = r.hl * 2, W = r.hw * 2;
      // tre gradini, il dado con la cornice, lo zoccolo del gruppo
      [0, 1, 2].forEach((k) => f.box(L - k * 0.8, 0.32, W - k * 0.8, k % 2 ? slab : stone, 0, y - 0.3 + k * 0.32, 0));
      const top0 = y + 0.66;
      f.box(3.2, 0.3, 2.4, stone, 0, top0, 0);
      f.box(2.9, 2.6, 2.1, marble, 0, top0 + 0.3, 0);
      f.box(3.3, 0.32, 2.5, stone, 0, top0 + 2.9, 0);
      f.box(3.0, 0.22, 2.2, carved, 0, top0 + 3.22, 0);
      // lapidi: l'iscrizione sul fronte, i nomi dei caduti sugli altri lati
      for (let k = 0; k < 6; k++) f.box(k ? 1.9 : 2.3, 0.06, 0.03, carved, 0, top0 + 2.45 - k * 0.32, 1.06);
      for (const s of [-1, 1]) for (let k = 0; k < 7; k++) f.add(new THREE.BoxGeometry(0.03, 0.05, 1.5), carved, s * 1.46, top0 + 2.3 - k * 0.27, 0);
      const g0 = top0 + 3.44;                                                   // piano del gruppo in bronzo
      const B = (w, h, d, x, yy, z, rx = 0, rz = 0, color = bronze) => {
        const g = new THREE.BoxGeometry(w, h, d);
        if (rx) g.rotateX(rx);
        if (rz) g.rotateZ(rz);
        f.add(g, color, x, g0 + yy, z);
      };
      const ball = (rad, x, yy, z, color = bronze2) => f.add(new THREE.IcosahedronGeometry(rad, 0), color, x, g0 + yy, z);
      // il cavallo impennato, verso il fronte
      B(0.62, 0.66, 1.75, 0, 1.25, -0.05, -0.62);                                // corpo
      B(0.36, 0.95, 0.42, 0, 1.98, 0.72, 0.42);                                  // collo
      B(0.3, 0.34, 0.66, 0, 2.42, 0.98, 0.55, 0, bronze2);                       // testa
      for (const s of [-1, 1]) {
        B(0.15, 1.05, 0.2, s * 0.18, 0.5, -0.62, 0.12);                          // zampe posteriori, a terra
        B(0.14, 0.58, 0.17, s * 0.17, 1.62, 0.82, -1.05);                        // zampe anteriori alzate
        B(0.12, 0.5, 0.15, s * 0.17, 1.45, 1.2, 0.35);
      }
      B(0.13, 0.85, 0.13, 0, 0.8, -0.98, 0.55);                                  // coda
      // l'Italia in sella col vessillo
      B(0.44, 0.72, 0.32, 0, 2.05, -0.05, -0.28, 0, bronze2);
      ball(0.17, 0, 2.6, 0.1);
      f.add(new THREE.CylinderGeometry(0.18, 0.18, 0.13, 7), bronze, 0, g0 + 2.79, 0.1);   // corona turrita
      for (const s of [-1, 1]) B(0.15, 0.62, 0.17, s * 0.36, 1.6, 0.05, 0.6);    // gambe sui fianchi
      B(0.11, 0.7, 0.11, 0.32, 2.55, 0.12, 0, -0.45);                            // braccio alzato
      const pole = new THREE.CylinderGeometry(0.04, 0.04, 3.8, 5);
      pole.rotateX(0.3);
      f.add(pole, C('#3e4636'), 0.48, g0 + 3.9, 0.6);
      B(0.05, 1.05, 0.85, 0.5, 5.15, 0.35, 0.25, 0, bronze2);                    // il drappo del vessillo, mosso
      B(0.05, 0.9, 0.7, 0.52, 4.95, -0.35, -0.2, 0, bronze2);
      // due soldati nello scatto della carica, ai lati, e il prigioniero dietro
      const soldier = (x, z, lean) => {
        for (const s of [-1, 1]) B(0.13, 0.85, 0.15, x + s * 0.12, 0.43, z + s * 0.22, s * 0.35);
        B(0.4, 0.68, 0.26, x, 1.18, z + 0.12, lean, 0, bronze2);
        ball(0.15, x, 1.68, z + 0.3);
        f.add(new THREE.SphereGeometry(0.19, 6, 3, 0, TAU, 0, Math.PI / 2), bronze, x, g0 + 1.7, z + 0.3);   // elmetto
        B(0.06, 0.06, 1.3, x + 0.22, 1.3, z + 0.55, -0.15);                      // fucile con la baionetta
        B(0.1, 0.55, 0.1, x + 0.2, 1.25, z + 0.35, -1.1);                        // braccio
      };
      soldier(-0.85, 0.55, 0.45);
      soldier(0.95, 0.35, 0.5);
      // prigioniero in ginocchio, i polsi alzati con le catene spezzate
      B(0.36, 0.55, 0.25, -0.6, 0.55, -0.85, -0.15, 0, bronze2);
      B(0.14, 0.3, 0.42, -0.6, 0.18, -0.95);
      ball(0.15, -0.6, 1.0, -0.82);
      for (const s of [-1, 1]) B(0.09, 0.55, 0.09, -0.6 + s * 0.2, 1.08, -0.82, 0, s * 0.35);
      for (const s of [-1, 1]) B(0.04, 0.2, 0.04, -0.6 + s * 0.32, 1.42, -0.82, 0, s * 0.8, C('#2e3329'));
      this.keepOut.push({ M: [ce, cn], n: front, half: 4, top: y + 10 });
    }
    // Panchine OSM: di marmo senza schienale rivolte al monumento, di legno coi braccioli di ferro lungo i viali
    const mon = M2.caduti?.length ? Plane.centroid(DATA.pairs(M2.caduti)) : null;
    const wood = C('#8a5a36'), iron = this.col.iron;
    for (const [e, n, back] of M2.panchine ?? []) {
      let dir;
      if (!back && mon) dir = [mon[0] - e, mon[1] - n];
      else {
        const c = this.net.closestSample(e, n, () => false);
        dir = [c.edge.samples[c.i * 3] - e, -c.edge.samples[c.i * 3 + 2] - n];
      }
      const l = Math.hypot(...dir) || 1;
      if (!this.free(e, n, 0.3)) continue;
      const tb = this.near([e, n]), f = wallFrame(tb, [e, n], [dir[0] / l, dir[1] / l]), y = Terrain.heightAt(e, n);
      if (!back) {
        f.box(1.9, 0.11, 0.52, marble, 0, y + 0.36, 0);
        for (const s of [-1, 1]) f.box(0.3, 0.37, 0.46, slab, s * 0.7, y, 0);
      } else {
        for (let k = 0; k < 3; k++) f.box(1.75, 0.04, 0.12, wood, 0, y + 0.42, -0.16 + k * 0.15);
        for (let k = 0; k < 2; k++) f.box(1.75, 0.1, 0.035, wood, 0, y + 0.6 + k * 0.17, -0.27);
        for (const s of [-1, 1]) { f.box(0.06, 0.62, 0.5, iron, s * 0.85, y, 0); f.box(0.06, 0.4, 0.06, iron, s * 0.85, y + 0.6, -0.27); }
      }
    }
    // Fontanoni gemelli: vasca tonda di pietra, l'acqua, il fusto con la coppa e lo zampillo
    for (const [e, n] of M2.fontane ?? []) {
      if (!this.free(e, n, 3.4)) continue;
      const tb = this.near([e, n]), y = Terrain.heightAt(e, n), at = (g, color, yy) => { g.translate(e, y + yy, -n); tb.addGeometry(g, color); };
      at(new THREE.CylinderGeometry(2.9, 3.0, 0.6, 18), stone, 0.2);
      at(new THREE.CylinderGeometry(2.6, 2.6, 0.08, 18), this.col.water, 0.46);
      at(new THREE.CylinderGeometry(0.3, 0.42, 1.3, 8), stone, 0.9);
      at(new THREE.CylinderGeometry(0.95, 0.4, 0.3, 12), stone, 1.62);
      at(new THREE.ConeGeometry(0.12, 0.9, 6), C('#d7ece8'), 2.2);
    }
  },

  /**
   * zona-villa · AIUOLE della Villa Comunale (Earth 3D zenitale, giu 2024; coordinate (u, v) dell'asse, vedi VILLA_ASSE): l'aiuola rettangolare a ovest (u 74,5–83, v −1…1,5) e
   * l'aiuola tonda a est del monumento (centro u 131,7 v 1,5, raggio 3,6 m: siepe, prato e un cespuglio al centro). Su Earth si
   * vedono solo i contorni e il verde: fiori e altezza delle siepi (0,7 m) vengono da Street View (siepi basse lungo i viali,
   * 57 Viale Orsini, mag 2025); i fiori non si vedono, quindi non si disegnano.
   */
  villaAiuole() {
    const siepe = new THREE.Color('#3f6b36'), cespuglio = new THREE.Color('#5f8d3e');
    const lato = (A, B) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), rot = Math.atan2(B[1] - A[1], B[0] - A[0]), k = Math.max(1, Math.round(L / 2.6));
      for (let i = 0; i < k; i++) {
        const t = (i + 0.5) / k, e = lerp(A[0], B[0], t), n = lerp(A[1], B[1], t);
        this.near([e, n]).addGeometry(new THREE.BoxGeometry(L / k + 0.05, 0.7, 0.55).rotateY(rot).translate(e, Terrain.heightAt(e, n) + 0.3, -n), siepe);
      }
    };
    const rett = (u0, u1, v0, v1) => {
      const P = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => villaPunto(u, v));
      for (let i = 0; i < 4; i++) lato(P[i], P[(i + 1) % 4]);
    };
    rett(74.5, 83, -1, 1.5);
    const [ce, cn] = villaPunto(131.7, 1.5);
    for (let i = 0; i < 14; i++) lato([ce + Math.cos((i * TAU) / 14) * 3.6, cn + Math.sin((i * TAU) / 14) * 3.6], [ce + Math.cos(((i + 1) * TAU) / 14) * 3.6, cn + Math.sin(((i + 1) * TAU) / 14) * 3.6]);
    this.near([ce, cn]).addGeometry(new THREE.IcosahedronGeometry(1.0, 0).translate(ce, Terrain.heightAt(ce, cn) + 0.9, -cn), cespuglio);
  },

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
        const tb = this.near([e, n]), y = Terrain.heightAt(e, n), l = len / steps + 0.03;
        tb.addGeometry(new THREE.BoxGeometry(l, 0.5, 0.32).rotateY(rot).translate(e, y + 0.2, -n), wall);
        for (const hy of [0.62, 1.55]) tb.addGeometry(new THREE.BoxGeometry(l, 0.05, 0.05).rotateY(rot).translate(e, y + hy, -n), iron);
        for (let b = 0; b < 4; b++) {
          const tt = lerp(t0, t1, (b + 0.5) / 4), be = lerp(A[0], B[0], tt), bn = lerp(A[1], B[1], tt);
          tb.addGeometry(new THREE.BoxGeometry(0.035, 1.05, 0.035).translate(be, y + 1.0, -bn), iron);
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
        .forEach(([A, B]) => this.fence(tb, A, B, 0.8, green, { step: 1.8, rail: true }));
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
      for (const [x0, x1] of [[from, stairX - 1], [stairX + 1, to]]) this.fence(this.near(L((x0 + x1) / 2, vy)), L(x0, vy), L(x1, vy), 1.1, col.wood, { rail: true, step: 2.5 });
    }
    for (let i = 0; i < 9; i++) {                                     // scaletta di legno col corrimano
      const vy = v1 + (i + 0.5) * ((v2 - v1) / 9), p = L(stairX, vy), tb = this.near(p), y = Terrain.heightAt(...p) + i * 0.08;
      tb.addGeometry(new THREE.BoxGeometry(1.6, 0.12, 0.5).rotateY(a).translate(p[0], y + 0.1, -p[1]), col.wood);
      for (const s of [-1, 1]) if (i % 2 === 0) { const q = L(stairX + s * 0.9, vy); tb.addGeometry(new THREE.BoxGeometry(0.08, 1, 0.08).translate(q[0], y + 0.5, -q[1]), col.woodDark); }
    }
    for (const s of [-1, 1]) this.fence(this.near(L(stairX + s * 0.9, (v1 + v2) / 2)), L(stairX + s * 0.9, v1), L(stairX + s * 0.9, v2), 1, col.woodDark, { rail: true, step: 6 });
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

  /** Portale di chiesa: stipiti, architrave, timpano, porta, gradino e oculo. */
  churchPortal(f, big, oculus = true) {
    const s = big ? 1.25 : 1, { light, stone, door, hole } = this.col, y = f.ground;
    f.box(0.42 * s, 3.7 * s, 0.3, light, -1.3 * s, y, 0.1);
    f.box(0.42 * s, 3.7 * s, 0.3, light, 1.3 * s, y, 0.1);
    f.box(3.1 * s, 0.45 * s, 0.3, light, 0, y + 3.7 * s, 0.1);
    f.box(2.15 * s, 3.55 * s, 0.1, door, 0, y, 0.04);
    const gable = new THREE.Shape();
    gable.moveTo(-1.75 * s, 0); gable.lineTo(1.75 * s, 0); gable.lineTo(0, 1.15 * s); gable.closePath();
    f.add(new THREE.ExtrudeGeometry(gable, { depth: 0.28, bevelEnabled: false }), light, 0, y + 4.15 * s, 0);
    f.box(3.4 * s, 0.16, 0.3, stone, 0, y - 0.06, 0.12);                  // gradino
    if (!oculus) return;
    f.add(new THREE.TorusGeometry(0.8 * s, 0.16 * s, 5, 14), light, 0, y + 7.3 * s, 0.12);
    f.add(new THREE.CylinderGeometry(0.78 * s, 0.78 * s, 0.08, 14).rotateX(Math.PI / 2), hole, 0, y + 7.3 * s, 0.04);
  },

  /** Lunetta: mezzo tondo scuro con la ghiera chiara e la grata. */
  lunette(f, x, y, r) {
    const { light, hole, iron } = this.col;
    f.add(new THREE.CircleGeometry(r, 8, 0, Math.PI), hole, x, y, 0.05);
    f.add(new THREE.TorusGeometry(r + 0.1, 0.14, 4, 8, Math.PI), light, x, y, 0.1);
    f.box(r * 2 + 0.3, 0.2, 0.3, light, x, y - 0.2, 0.1);
    for (const a of [0.5, 1, 1.5, 2, 2.6]) f.box(0.05, r * 0.95, 0.04, iron, x, y, 0.08, Math.PI / 2 - a);
  },

  /** CHIESA DEL GESÙ (1645): facciata bianca con il timpano in alto, tre oculi e il portale. */
  gesuFront(outer, top) {
    const front = this.frontEdge(outer, 4);
    if (!front) return;
    const f = this.frame(front), y = f.ground, w = front.len, { light, hole } = this.col;
    const white = new THREE.Color('#f1ece0');
    f.box(w - 0.1, top - y + 0.8, 0.08, white, 0, y - 0.8, 0.04);
    for (const s of [-1, 1]) f.box(0.5, top - y, 0.18, light, s * (w / 2 - 0.3), y, 0.09);   // lesene
    this.churchPortal(f, false, false);
    const ped = new THREE.Shape();
    ped.moveTo(-w / 2, 0); ped.lineTo(w / 2, 0); ped.lineTo(0, Math.min(2.2, w * 0.28)); ped.closePath();
    f.add(new THREE.ExtrudeGeometry(ped, { depth: 0.35, bevelEnabled: false }), white, 0, top - 0.1, -0.1);   // timpano
    for (const [x, yy, r] of [[0, top - 2.2, 0.55], [-w / 4, top - 3.8, 0.45], [w / 4, top - 3.8, 0.45]]) {
      f.add(new THREE.TorusGeometry(r, 0.12, 4, 12), light, x, yy, 0.12);
      f.add(new THREE.CylinderGeometry(r, r, 0.06, 12).rotateX(Math.PI / 2), hole, x, yy, 0.1);
    }
    this.keepOut.push({ M: f.M, n: f.n, half: w / 2 + 0.2, top: top + 1 });
  },

  /**
   * FACCIATA DI UNA CHIESA (blocco N3), dalla riga S della tabella FACCIATE: nello strato degli edifici la pelle del
   * colore della pietra, il frontone con la cornice inclinata e il campanile a vela (si vedono anche da lontano); nello
   * strato dei dettagli lesene, cornicione, attico, portale, oculi, finestre, stemma, gradini e pluviale.
   */
  facciata(S, outer) {
    const { M, n, t, w } = FACCIATE.axes(S), etb = Tiles.builderAt(M[0], M[1], 'edifici');
    const f = this.frame({ M, n }, this.near(M)), fe = this.frame({ M, n }, etb);
    const y = f.ground, top = S.top ?? y + S.alto, s0 = y + (S.soglia ?? 0);
    const wall = new THREE.Color(S.colore), light = wall.clone().lerp(this.col.bone, 0.45);
    const roof = FACCIATE.gable(S, outer, top), at = (x) => (roof ? roof.at(x) : top);
    // pelle della facciata e frontone: un poligono 6 cm davanti al muro; con `conci` lo shader ci disegna i conci
    const W = ([x, yy]) => [M[0] + t[0] * x + n[0] * 0.06, yy, -(M[1] + t[1] * x + n[1] * 0.06)];
    const info = (x) => (S.conci ? [SURF.CONCI, x, S.conci[1], S.conci[0]] : [0, 0, 0, 0]);
    const skin = (pts) => {
      const P = pts.filter((p, i) => Math.hypot(p[0] - pts[(i + pts.length - 1) % pts.length][0], p[1] - pts[(i + pts.length - 1) % pts.length][1]) > 0.01);
      for (let k = 1; k < P.length - 1; k++) etb.tri(W(P[0]), W(P[k]), W(P[k + 1]), wall, [...info(P[0][0]), ...info(P[k][0]), ...info(P[k + 1][0])], [n[0], 0, -n[1]]);
    };
    const xa = -w / 2, xb = w / 2;
    if (S.bugnato) {                                                              // fascia bassa a bugnato, poi la pietra liscia
      const keep = S.conci, yb = y + S.bugnato.h;
      S.conci = S.bugnato.conci;
      skin([[xa - 0.02, y - 0.8], [xb + 0.02, y - 0.8], [xb + 0.02, yb], [xa - 0.02, yb]]);
      S.conci = keep;
      skin([[xa - 0.02, yb], [xb + 0.02, yb], [xb + 0.02, top], [xa - 0.02, top]]);
    } else skin([[xa - 0.02, y - 0.8], [xb + 0.02, y - 0.8], [xb + 0.02, top], [xa - 0.02, top]]);
    this._skin = skin;
    // con la facciata davanti al muro, i due risvolti ai capi (niente fessure di fianco)
    if (S.avanti) for (const x of [xa, xb]) fe.box(0.08, top - y + 0.8, S.avanti + 0.06, wall, x, y - 0.8, (0.06 - S.avanti) / 2);
    if (roof && S.frontone !== false) {
      const x0 = clamp(roof.apex ?? 0, xa + 0.5, xb - 0.5);
      skin([[xa, top - 0.01], [xb, top - 0.01], [xb, at(xb)], [x0, at(x0)], [xa, at(xa)]]);
      for (const [p, q] of [[xa, x0], [x0, xb]]) {                               // cornice inclinata del frontone
        const L = Math.hypot(q - p, at(q) - at(p)), ang = Math.atan2(at(q) - at(p), q - p);
        fe.box(L + 0.42, 0.34, 0.34, light, (p + q) / 2, (at(p) + at(q)) / 2 - 0.17, 0.17, ang);
      }
      if (S.pomi) for (const x of [xa + 0.35, xb - 0.35]) fe.add(new THREE.IcosahedronGeometry(0.24, 0), light, x, at(x) + 0.42, 0.12);   // pomi agli angoli
      if (S.croceCima) {
        fe.box(0.14, 1.6, 0.14, this.col.iron, x0, at(x0) + 0.1, 0.12);
        fe.box(0.8, 0.14, 0.14, this.col.iron, x0, at(x0) + 1.15, 0.12);
      }
      if (S.navata) {                                                             // tetto a capanna della navata dietro il frontone
        const tiles = new THREE.Color(PALETTE.roofTiles[1]), L = S.navata, h = S.frontone.h;
        for (const s of [-1, 1]) {
          const P = [[s * (w / 2 + 0.1), top - 0.05, 0], [0, top + h - 0.25, 0], [0, top + h - 0.25, -L], [s * (w / 2 + 0.1), top - 0.05, -L]];
          const Wp = ([x, yy, z]) => [M[0] + t[0] * x + n[0] * z, yy, -(M[1] + t[1] * x + n[1] * z)];
          etb.quad(Wp(P[0]), Wp(P[1]), Wp(P[2]), Wp(P[3]), tiles, null, [0, 1, 0]);
        }
      }
    }
    // lesene, fino alla cornice inclinata o al cornicione
    const capY = (x) => (S.cornicione ? y + S.cornicione.y : at(x) - 0.15);
    const pier = wall.clone().lerp(this.col.bone, 0.22);
    for (const [x, lw, ped = 0] of S.lesene ?? []) {
      f.box(lw, capY(x) - y + 0.3, 0.13, pier, x, y - 0.3, 0.16);
      f.box(lw + 0.16, 0.3, 0.24, light, x, capY(x) - 0.3, 0.21);               // capitello
      if (ped) {                                                                  // piedistallo con la cimasa
        f.box(lw + 0.3, ped + 0.3, 0.3, pier, x, y - 0.3, 0.2);
        f.box(lw + 0.42, 0.18, 0.38, light, x, y + ped, 0.22);
      }
    }
    if (S.cornicione) {                                                           // cornicione con l'ombra, dadi e pinnacoli
      const cy = y + S.cornicione.y;
      f.box(w + 0.1, 0.18, 0.26, light, 0, cy - 0.18, 0.2);
      f.box(w + 0.34, 0.4, 0.46, light, 0, cy, 0.24);
      for (const x of S.cornicione.dadi ?? []) f.box(0.62, 0.55, 0.5, wall, x, cy + 0.4, 0.2);
      for (const x of S.cornicione.pinnacoli ?? []) this._pinnacolo(fe, x, cy + 0.4, 0.2, light);
    }
    for (const [x, pw, ph, sg] of S.porte ?? []) {                                // porte laterali con la cornice e i gradini
      const p0 = y + sg;
      this._portale(f, { w: pw, h: ph, tipo: 'cornice', legno: S.portale?.legno }, p0, light, x);
      if (sg > 0.05) this._gradini(f, { n: Math.max(1, Math.round(sg / 0.17)), w: pw + 1.0, fondo: 0.35 + 0.3 * Math.round(sg / 0.17) }, y, p0, light, x);
    }
    if (S.rosone) this._rosone(f, S.rosone[0], y + S.rosone[1], S.rosone[2], S.rosone[3], light);
    if (S.secondo) this._secondo(f, fe, S.secondo, top, y, wall, light, pier);
    for (const [x, wy, ww, wh] of S.attico?.finestre ?? []) this._finestra(f, x, y + wy, ww, wh, light, false);
    for (const fy of S.fasce ?? []) {                                               // fasce marcapiano e fregi
      const [yy, hh] = Array.isArray(fy) ? fy : [fy, 0.22];
      f.box(w - 0.1, hh, 0.2, light, 0, y + yy, 0.1);
    }
    for (const [fy, fw, fh, step, x0, x1, skip = []] of S.filari ?? []) {          // file regolari di finestre
      for (let x = x0; x <= x1 + 0.01; x += step) if (!skip.some((k) => Math.abs(k - x) < step / 2)) this._finestra(f, x, y + fy, fw, fh, light, false, false, true);
    }
    for (const [x, z, h] of S.croci ?? []) this._croce(f, x, y, z, h, light);
    if (S.recinto) this._recinto(f, M, n, w, S.recinto, light);
    if (S.arcate) this._arcate(f, S.arcate, w, y, wall, light);
    if (S.portale) this._portale(f, S.portale, s0, light, S.portale.x ?? 0);
    for (const [x, oy, r, rings, grate, sy, full] of S.oculi ?? []) this._oculo(f, x, y + oy, r, rings, grate, light, sy, full);
    for (const [x, wy, ww, wh, kind] of S.finestre ?? []) this._finestra(f, x, y + wy, ww, wh, light, kind === 'grata', kind === 'lamelle');
    if (S.stemma) this._stemma(f, S.stemma[0], y + S.stemma[1], light);
    if (S.gradini) this._gradini(f, S.gradini, y, s0, light, S.gradini.x ?? 0);
    for (const [x0, x1, z] of S.ringhiera ?? []) this._ringhiera(f, M, n, x0, x1, z);
    if (S.pluviale) {
      const copper = new THREE.Color('#8b5a3c');
      f.box(0.13, at(S.pluviale) - y - 0.2, 0.13, copper, S.pluviale, y, 0.2);
      f.box(0.3, 0.3, 0.3, copper, S.pluviale, at(S.pluviale) - 0.55, 0.22);
    }
    if (S.vela && !S.speciale) this._vela(fe, S.vela, at(S.vela.x), light);
    if (S.speciale) this['_' + S.speciale](f, fe, S, { M, n, t, w, y, top, wall, light, pier });
    this.keepOut.push({ M, n, half: w / 2 + 0.3, top: Math.max(top + (roof?.rise ?? 0), y + (S.secondo?.y1 ?? 0)) + 1 });
  },

  /**
   * SANT'AGOSTINO, il resto della facciata (Street View, ottobre 2025): fregio, portale col frontone spezzato, finestra,
   * porte piccole, nicchie e targhe; lo schermo del secondo ordine col finto oculo, le volute, i vasi e il frontone; il
   * campanile sopra l'angolo del convento.
   */
  _agostino(f, fe, S, { w, y, wall, light, pier }) {
    const shade = wall.clone().multiplyScalar(0.9), wood = new THREE.Color('#6f604a'), inner = new THREE.Color('#8a5632');
    const glass = new THREE.Color('#3a4248'), iron = this.col.iron, hole = new THREE.Color('#2a2620');
    const prism = (pts, d, color, z) => fe.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: d, bevelEnabled: false }), color, 0, y, z);
    // fregio: formelle quadre e rosette alternate sotto un architrave sottile, uguale in basso e in alto
    const fregio = (x0, x1, yy) => {
      f.box(x1 - x0, 0.12, 0.2, light, (x0 + x1) / 2, y + yy - 0.12, 0.1);
      const N = Math.round((x1 - x0) / 0.74);
      for (let k = 0; k < N; k++) {
        const x = x0 + (k + 0.5) * (x1 - x0) / N;
        if (k % 2) f.add(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 8).rotateX(Math.PI / 2), shade, x, y + yy + 0.45, 0.1);
        else f.box(0.44, 0.5, 0.1, shade, x, y + yy + 0.2, 0.1);
      }
    };
    fregio(-w / 2 + 0.1, w / 2 - 0.1, 11.45);
    for (const x of [-8.8, -4.55, 4.55, 8.8]) f.box(1.5, 0.36, 0.3, light, x, y + 11.0, 0.17);     // capitelli
    for (const [x0, x1] of [[-w / 2, -2.2], [2.2, w / 2]]) f.box(x1 - x0, 0.14, 0.18, light, (x0 + x1) / 2, y + 2.5, 0.1);   // marcapiano basso

    // portale: portone alto a due ante con la porticina aperta, stipiti, mensole, frontone spezzato e arco cieco
    f.box(2.12, 4.1, 0.1, wood, 0, y, 0.07);
    f.box(0.05, 4.0, 0.03, hole, 0, y + 0.05, 0.13);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) f.box(0.8, 0.8, 0.04, wood.clone().multiplyScalar(1.14), s * 0.52, y + 0.15 + k * 0.99, 0.13);
    f.box(1.05, 2.05, 0.05, inner, 0, y, 0.16);
    f.box(0.05, 2.0, 0.02, hole, 0, y, 0.2);
    for (const s of [-1, 1]) {
      f.box(0.3, 4.35, 0.2, light, s * 1.22, y, 0.1);
      f.box(0.34, 4.9, 0.1, pier, s * 1.62, y, 0.08);
      f.box(0.34, 0.65, 0.34, light, s * 1.62, y + 4.2, 0.2);                       // mensole
      f.box(1.55, 0.2, 0.38, light, s * 1.45, y + 5.4, 0.19, s * -0.55);             // le due falde del frontone spezzato
    }
    f.box(3.9, 0.34, 0.34, light, 0, y + 4.8, 0.17);
    f.box(2.7, 0.2, 0.16, light, 0, y + 4.35, 0.09);
    f.add(new THREE.TorusGeometry(2.05, 0.07, 3, 14, Math.PI * 0.62).rotateZ(Math.PI * 0.19), light, 0, y + 4.95, 0.08);

    // finestra del primo ordine con la cornice e il timpanetto curvo
    f.box(2.48, 2.42, 0.06, glass, 0, y + 7.65, 0.08);
    f.box(0.05, 2.42, 0.02, hole, 0, y + 7.65, 0.12);
    for (const s of [-1, 1]) f.box(0.27, 2.9, 0.18, light, s * 1.37, y + 7.4, 0.1);
    f.box(3.1, 0.26, 0.22, light, 0, y + 7.2, 0.12);
    f.box(3.1, 0.26, 0.22, light, 0, y + 10.1, 0.12);
    f.add(new THREE.TorusGeometry(2.4, 0.08, 3, 12, Math.PI * 0.43).rotateZ(Math.PI * 0.285), light, 0, y + 8.6, 0.12);

    for (const x of [-6.65, 6.65]) {                                               // porte piccole
      f.box(1.05, 2.15, 0.08, wood, x, y, 0.07);
      for (const s of [-1, 1]) f.box(0.17, 2.3, 0.14, light, x + s * 0.61, y, 0.09);
      f.box(1.45, 0.2, 0.16, light, x, y + 2.15, 0.1);
    }
    const nicchia = shade.clone().multiplyScalar(0.93);
    for (const x of [-6.85, 6.85]) {                                              // nicchie ad arco fra due targhe
      f.box(0.98, 1.75, 0.04, nicchia, x, y + 5.45, 0.08);
      f.add(new THREE.CircleGeometry(0.49, 8, 0, Math.PI), nicchia, x, y + 7.2, 0.1);
      for (const s of [-1, 1]) f.box(0.1, 1.75, 0.12, light, x + s * 0.54, y + 5.45, 0.09);
      f.add(new THREE.TorusGeometry(0.54, 0.06, 3, 8, Math.PI), light, x, y + 7.2, 0.12);
      f.box(1.3, 0.12, 0.2, light, x, y + 5.33, 0.11);
      for (const py of [3.65, 8.35]) {
        f.box(1.12, 1.3, 0.08, light, x, y + py, 0.08);
        f.box(0.8, 0.98, 0.04, shade, x, y + py + 0.16, 0.13);
      }
    }

    // secondo ordine: lo schermo di pietra davanti al tetto, con le volute concave (si vede anche da lontano)
    prism([[-5.4, 12.8], [5.4, 12.8], [5.4, 20.4], [-5.4, 20.4]], 0.62, wall, -0.55);
    for (const s of [-1, 1]) {
      const v = new THREE.Shape();
      v.moveTo(s * 5.35, 12.8); v.lineTo(s * 8.45, 12.8); v.lineTo(s * 8.45, 13.15);
      v.quadraticCurveTo(s * 5.4, 13.6, s * 5.4, 18.6); v.lineTo(s * 5.35, 18.6); v.closePath();
      fe.add(new THREE.ExtrudeGeometry(v, { depth: 0.5, bevelEnabled: false, curveSegments: 7 }), wall, 0, y, -0.45);
      f.add(new THREE.TorusGeometry(0.26, 0.09, 3, 8), light, s * 5.62, y + 18.55, 0.1);
      f.add(new THREE.TorusGeometry(0.3, 0.1, 3, 8), light, s * 8.1, y + 13.45, 0.1);
      f.box(1.25, 6.8, 0.14, pier, s * 4.6, y + 12.85, 0.14);                       // lesene del secondo ordine
      f.box(1.45, 0.3, 0.26, light, s * 4.6, y + 19.35, 0.18);
      // vasi di pietra sui piedistalli alle estremità
      fe.box(1.05, 1.5, 0.8, wall, s * 8.9, y + 12.85, -0.2);
      fe.box(1.3, 0.2, 1.0, light, s * 8.9, y + 14.3, -0.2);
      const P = [[0, 0], [0.3, 0], [0.18, 0.28], [0.2, 0.45], [0.48, 0.95], [0.4, 1.35], [0.16, 1.5], [0.26, 1.68], [0, 1.95]];
      fe.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 6), light, s * 8.9, y + 14.5, -0.2);
    }
    // finto oculo ovale con la cornice
    f.add(new THREE.CircleGeometry(1.0, 16).scale(1.0, 0.8, 1), shade, 0, y + 14.1, 0.09);
    f.add(new THREE.TorusGeometry(1.1, 0.12, 4, 18).scale(1.0, 0.82, 1), light, 0, y + 14.1, 0.1);
    fregio(-5.3, 5.3, 19.6);
    fe.box(11.5, 0.2, 0.9, light, 0, y + 20.4, -0.2);
    fe.box(11.9, 0.28, 1.05, light, 0, y + 20.58, -0.2);
    // frontone triangolare con le cornici, l'ovale, i pinnacoli, la croce e il galletto segnavento
    prism([[-5.75, 20.85], [5.75, 20.85], [0, 23.95]], 0.55, wall, -0.5);
    for (const s of [-1, 1]) {
      fe.box(Math.hypot(5.9, 3.15), 0.3, 0.8, light, s * 2.95, y + 22.3, -0.2, -s * Math.atan2(3.15, 5.9));
      this._pinnacolo(fe, s * 5.6, y + 21.05, -0.2, light);
    }
    f.add(new THREE.TorusGeometry(0.46, 0.07, 3, 12).scale(1.2, 0.8, 1), light, 0, y + 21.95, 0.1);
    fe.box(0.5, 0.45, 0.4, light, 0, y + 23.95, -0.2);
    fe.box(0.09, 1.7, 0.09, iron, 0, y + 24.4, -0.2);
    fe.box(0.85, 0.09, 0.09, iron, 0, y + 25.3, -0.2);
    fe.box(0.5, 0.26, 0.05, iron, -0.05, y + 25.75, -0.2, 0.25);

    // campanile sopra l'angolo del convento: fusto, cella aperta sulle quattro facce, cornicione, cupolino, palla e croce
    const cx = -10.85, cz = -1.45, L = 2.8, o = 1.2, p = (L - o) / 2, bell = new THREE.Color('#5d5140');
    fe.box(L, 1.8, L, wall, cx, y + 12.0, cz);
    fe.box(L + 0.2, 0.2, L + 0.2, light, cx, y + 13.65, cz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fe.box(p, 3.4, p, wall, cx + sx * (L - p) / 2, y + 13.8, cz + sz * (L - p) / 2);
    fe.box(L, 1.1, L, wall, cx, y + 17.2, cz);
    for (const s of [-1, 1]) {                                                     // archi, balaustre e lesene sulle facce
      fe.add(new THREE.TorusGeometry(o / 2 + 0.06, 0.1, 3, 8, Math.PI), light, cx, y + 16.7, cz + s * (L / 2));
      fe.add(new THREE.TorusGeometry(o / 2 + 0.06, 0.1, 3, 8, Math.PI).rotateY(Math.PI / 2), light, cx + s * (L / 2), y + 16.7, cz);
      for (const [dx, dz, rw, rd] of [[0, s * (L / 2 - 0.08), o, 0.12], [s * (L / 2 - 0.08), 0, 0.12, o]]) {
        fe.box(rw, 0.14, rd, light, cx + dx, y + 14.85, cz + dz);
        for (const k of [-0.34, 0, 0.34]) f.box(0.13, 1.05, 0.13, light, cx + dx + (rw > rd ? k : 0), y + 13.8, cz + dz + (rd > rw ? k : 0));
      }
      for (const sx of [-1, 1]) fe.box(0.26, 4.4, 0.16, pier, cx + sx * (L / 2 - 0.2), y + 13.8, cz + s * (L / 2 + 0.02));
    }
    fe.add(new THREE.CylinderGeometry(0.22, 0.42, 0.65, 8), bell, cx, y + 16.2, cz + L / 2 - 0.45);
    fe.box(o, 0.12, 0.12, iron, cx, y + 16.55, cz + L / 2 - 0.45);
    fe.box(L + 0.4, 0.22, L + 0.4, light, cx, y + 18.05, cz);
    fe.box(L + 0.65, 0.22, L + 0.65, light, cx, y + 18.27, cz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this._pinnacolo(fe, cx + sx * (L / 2), y + 18.49, cz + sz * (L / 2), light);
    const dome = [[1.65, 0], [1.6, 0.35], [1.05, 0.6], [0.9, 1.15], [0.45, 1.65], [0.3, 1.95], [0, 2.05]];
    fe.add(new THREE.LatheGeometry(dome.map(([a, b]) => new THREE.Vector2(a, b)), 4).rotateY(Math.PI / 4), light, cx, y + 18.49, cz);
    fe.add(new THREE.IcosahedronGeometry(0.28, 0), light, cx, y + 20.75, cz);
    fe.box(0.08, 1.2, 0.08, iron, cx, y + 20.95, cz);
    fe.box(0.6, 0.08, 0.08, iron, cx, y + 21.65, cz);
  },

  /** Croce di pietra su un piedistallo a gradoni, davanti alla facciata (z metri dal muro). */
  _croce(f, x, y, z, h, light) {
    f.box(1.0, 0.35, 1.0, light, x, y - 0.1, z);
    f.box(0.62, 0.7, 0.62, light, x, y + 0.25, z);
    f.box(0.18, h, 0.18, light, x, y + 0.95, z);
    f.box(0.95, 0.18, 0.18, light, x, y + 0.95 + h * 0.7, z);
  },

  /** Muretto con la cancellata lungo la via, a z metri dalla facciata, col varco del cancello davanti al portale. */
  _recinto(f, M, n, w, R, light) {
    const t = [-n[1], n[0]], iron = new THREE.Color(R.colore), gx = R.varcoX ?? 0;
    for (let x = -w / 2 - 0.5; x < w / 2 + 0.5 - 0.01; x += 1.2) {
      const xm = x + 0.6;
      if (Math.abs(xm - gx) < R.varco) continue;
      const p = [M[0] + t[0] * xm + n[0] * R.z, M[1] + t[1] * xm + n[1] * R.z];
      if (!this.free(p[0], p[1], 0.45)) continue;
      const yy = Terrain.heightAt(p[0], p[1]);
      f.box(1.22, R.muro + 0.3, 0.32, light, xm, yy - 0.3, R.z);                 // muretto
      f.box(1.22, 0.06, 0.06, iron, xm, yy + R.muro + 0.95, R.z);               // corrimano
      for (const dx of [-0.3, 0.3]) f.box(0.04, 0.95, 0.04, iron, xm + dx, yy + R.muro, R.z);
    }
  },

  /**
   * MADONNA DELLE GRAZIE, il resto della facciata (foto su Commons, Street View): le tre torri a bugnato coi merli e gli
   * stemmi; sopra la cornice il coronamento coi fianchi inclinati, la grande aquila ad ali spiegate col rosone nel petto,
   * la cornice in cima con la mitra, gli scudi e i pinnacoli; il campanile dietro a sinistra.
   */
  _grazie(f, fe, S, { M, n, t, w, y, top, wall, light }) {
    const etb = Tiles.builderAt(M[0], M[1], 'edifici'), eagle = new THREE.Color('#b2a285');
    // torri a bugnato in rilievo coi merli: davanti lo shader disegna i conci (strato degli edifici)
    const W = (x, yy, z) => [M[0] + t[0] * x + n[0] * z, yy, -(M[1] + t[1] * x + n[1] * z)], out = [n[0], 0, -n[1]];
    for (const [x, tw, y0, y1] of [[0, 4.4, 5.3, 10.6], [-6.1, 2.8, 5.8, 10.0], [6.1, 2.8, 5.8, 10.0]]) {
      const info = (xx) => [SURF.CONCI, xx, 0.5, 0.9];
      etb.quad(W(x - tw / 2, y + y0, 0.22), W(x + tw / 2, y + y0, 0.22), W(x + tw / 2, y + y1, 0.22), W(x - tw / 2, y + y1, 0.22), wall,
        [...info(x - tw / 2), ...info(x + tw / 2), ...info(x + tw / 2), ...info(x - tw / 2)], out);
      for (const s of [-1, 1]) fe.box(0.02, y1 - y0, 0.18, wall, x + s * (tw / 2 - 0.01), y + y0, 0.13);
      fe.box(tw, 0.02, 0.18, wall, x, y + y0 - 0.02, 0.13);
      fe.box(tw + 0.2, 0.25, 0.3, light, x, y + y1, 0.15);
      for (let k = 0; k < Math.round(tw / 0.62); k++) f.box(0.36, 0.42, 0.3, light, x - tw / 2 + 0.31 + k * (tw - 0.3) / (Math.round(tw / 0.62) - 1 || 1), y + y1 + 0.25, 0.15);
      this._stemma(f, x, y + (y0 + y1) / 2 - 0.3, light, x ? 1.4 : 2.0);
    }
    // coronamento: fianchi inclinati dalla cornice (top) alla cornice in cima, con le volute in basso
    const yc = y + 19.4, hw = 5.6;
    this._skin([[-w / 2, top], [w / 2, top], [hw, yc], [-hw, yc]]);
    for (const s of [-1, 1]) {
      const L = Math.hypot(w / 2 - hw, yc - top), ang = Math.atan2(yc - top, -s * (w / 2 - hw));
      fe.box(L + 0.3, 0.32, 0.4, light, s * (w / 2 + hw) / 2, (top + yc) / 2 - 0.16, 0.12, ang);
      fe.add(new THREE.TorusGeometry(0.42, 0.14, 4, 8), light, s * (w / 2 - 0.45), top + 0.55, 0.2);
      this._pinnacolo(fe, s * (w / 2 - 0.3), top + 0.05, 0.2, light);
    }
    fe.box(2 * hw + 0.6, 0.45, 0.5, light, 0, yc, 0.15);                         // cornice in cima
    // aquila: ali spiegate (rilievo), petto attorno al rosone, collo e testa col becco verso sinistra
    const yr = y + 15.0;
    for (const s of [-1, 1]) {
      const P = [[0.9, 1.5], [2.4, 2.9], [4.4, 3.2], [6.2, 2.4], [7.3, -1.7], [6.5, -1.25], [5.9, -1.75], [5.1, -1.2], [4.4, -1.55], [3.6, -0.95], [2.8, -1.2], [1.8, -0.5], [1.2, -0.2]];
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(P.map(([a, b]) => new THREE.Vector2(s * a, b))), { depth: 0.16, bevelEnabled: false });
      f.add(g, eagle, 0, yr, 0.07);
      for (const k of [2.2, 3.4, 4.6, 5.8]) f.box(0.07, 2.4, 0.05, eagle.clone().multiplyScalar(0.86), s * k, yr - 1.0, 0.25, s * 0.35);   // penne
    }
    const body = new THREE.Shape(); body.absellipse(0, 0, 2.0, 2.3, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, 1.6, 0, Math.PI * 2, true); body.holes.push(hole);
    f.add(new THREE.ExtrudeGeometry(body, { depth: 0.16, bevelEnabled: false, curveSegments: 12 }), eagle, 0, yr, 0.07);
    const head = new THREE.Shape([[-0.55, 1.9], [0.55, 1.9], [0.5, 3.3], [0.2, 3.9], [-0.35, 3.95], [-1.1, 3.55], [-0.45, 3.4], [-0.45, 2.6]].map(([a, b]) => new THREE.Vector2(a, b)));
    f.add(new THREE.ExtrudeGeometry(head, { depth: 0.3, bevelEnabled: false }), eagle, 0, yr, 0.07);
    this._rosone(f, 0, yr, 1.25, 16, light);
    f.box(1.3, 0.35, 0.4, light, 0, yr + 4.2, 0.15);                              // baldacchino sopra la testa
    // mitra al centro, scudi e pinnacoli sulla cornice in cima
    const mitre = new THREE.Shape([[-0.6, 0], [0.6, 0], [0.62, 1.0], [0, 1.7], [-0.62, 1.0]].map(([a, b]) => new THREE.Vector2(a, b)));
    fe.add(new THREE.ExtrudeGeometry(mitre, { depth: 0.5, bevelEnabled: false }), light, 0, yc + 0.45, -0.1);
    for (const s of [-1, 1]) {
      this._stemma(fe, s * 2.7, yc + 0.5, light, 1.8);
      this._pinnacolo(fe, s * (hw - 0.1), yc + 0.45, 0.15, light);
      fe.box(1.6, 0.3, 0.45, light, s * (hw - 1.3), yc + 0.75, 0.15, s * 0.42);   // timpani spezzati agli angoli
    }
    // campanile dietro a sinistra: fusto, balaustra, cella con gli archi, cornice, cupolino e croce (strato degli edifici)
    const cx = -w / 2 + 1.7, cz = -3.4, L = 3.0, y0 = top - 0.3, c1 = y + 16.4, c2 = y + 19.8;
    fe.box(L, c1 - y0, L, wall, cx, y0, cz);
    fe.box(L + 0.3, 0.3, L + 0.3, light, cx, c1, cz);
    for (const s of [-1, 1]) fe.box(0.55, c2 - c1 - 0.3, L, wall, cx + s * (L / 2 - 0.27), c1 + 0.3, cz);   // pilastri della cella
    fe.box(L, 0.55, L, wall, cx, c2 - 0.55, cz);
    fe.add(new THREE.ConeGeometry(0.4, 0.7, 6), new THREE.Color('#6b5434'), cx, c1 + 1.6, cz);   // campana
    fe.box(L + 0.4, 0.35, L + 0.4, light, cx, c2, cz);
    for (const s of [-1, 1]) for (const r of [-1, 1]) this._pinnacolo(fe, cx + s * (L / 2), c2 + 0.35, cz + r * (L / 2), light);
    fe.add(new THREE.CylinderGeometry(0.8, 1.15, 1.4, 8), wall, cx, c2 + 1.05, cz);
    fe.add(new THREE.ConeGeometry(0.9, 1.0, 8), light, cx, c2 + 2.25, cz);
    fe.box(0.1, 1.5, 0.1, this.col.iron, cx, c2 + 2.6, cz);
    fe.box(0.7, 0.1, 0.1, this.col.iron, cx, c2 + 3.6, cz);
  },

  /** GESÙ BUON PASTORE: le lesene chiare e le finestre strette e alte tra l'una e l'altra (Street View). */
  _buonpastore(f, fe, S, { w, y, light }) {
    const n = 10, bay = (w - 1.0) / n, glass = new THREE.Color('#33373b');
    const pTop = S.soglia + S.portale.h + 0.5;
    for (let k = 0; k <= n; k++) {                                                // lesene (sopra il portale quella al centro)
      const x = -w / 2 + 0.5 + k * bay, y0 = Math.abs(x) < S.portale.w / 2 ? pTop : -0.3;
      f.box(0.6, S.cornicione.y - y0, 0.2, light, x, y + y0, 0.12);
    }
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + 0.5 + (k + 0.5) * bay;
      if (Math.abs(x) < S.portale.w / 2 + 0.3) { f.box(bay - 0.75, 3.4, 0.06, glass, x, y + 4.3, 0.08); continue; }   // sopra il portale
      f.box(bay - 0.8, 5.6, 0.06, glass, x, y + 2.0, 0.08);
      f.box(bay - 0.6, 0.12, 0.2, light, x, y + 1.88, 0.1);
    }
  },

  /** SANTI PIETRO E PAOLO: il grande tetto a otto falde (satellite) con la lanterna e la croce in cima. */
  _pietropaolo(f, fe, S, { top }) {
    const T = S.tenda, tb = Tiles.builderAt(T.c[0], T.c[1], 'edifici'), slate = new THREE.Color('#8b8e92'), y0 = top - 0.2;
    const prof = [[T.r, 0], [T.r * 0.52, T.h * 0.42], [T.r * 0.16, T.h * 0.86], [0, T.h]].map(([a, b]) => new THREE.Vector2(a, b));
    tb.addGeometry(new THREE.LatheGeometry(prof, 8).rotateY(Math.PI / 8).translate(T.c[0], y0, -T.c[1]), slate);
    tb.addGeometry(new THREE.CylinderGeometry(T.r + 0.05, T.r + 0.05, 0.6, 8, 1, true).rotateY(Math.PI / 8).translate(T.c[0], y0 + 0.1, -T.c[1]), new THREE.Color('#e4dac6'));
    const yt = y0 + T.h - 1.0, lan = new THREE.Color('#dcd6ca');
    tb.addGeometry(new THREE.CylinderGeometry(0.75, 0.9, 1.6, 8).translate(T.c[0], yt + 0.8, -T.c[1]), lan);
    tb.addGeometry(new THREE.ConeGeometry(0.85, 0.7, 8).translate(T.c[0], yt + 1.95, -T.c[1]), slate);
    tb.addGeometry(new THREE.BoxGeometry(0.12, 2.4, 0.12).translate(T.c[0], yt + 3.4, -T.c[1]), this.col.iron);
    tb.addGeometry(new THREE.BoxGeometry(1.1, 0.12, 0.12).translate(T.c[0], yt + 4.0, -T.c[1]), this.col.iron);
  },

  /** SPIRITO SANTO: la parete curva color ruggine a vela, alta verso nord-ovest, e l'alta croce sul palo (Street View, satellite). */
  _spiritosanto(f, fe, S, { y }) {
    const V = S.vela, [A, B, C] = V.arco, rust = new THREE.Color('#a4552f'), tb = Tiles.builderAt(B[0], B[1], 'edifici');
    const P = (u) => [(1 - u) * (1 - u) * A[0] + 2 * u * (1 - u) * B[0] + u * u * C[0], (1 - u) * (1 - u) * A[1] + 2 * u * (1 - u) * B[1] + u * u * C[1]];
    const H = (u) => (u < 0.5 ? lerp(V.h[0], V.h[1], u * 2) : lerp(V.h[1], V.h[2], u * 2 - 1));
    const N = 12, th = 0.35;
    for (let k = 0; k < N; k++) {
      const p = P(k / N), q = P((k + 1) / N), d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d), nn = [d[1] / l, -d[0] / l];
      const gp = Terrain.heightAt(...p) - 0.5, gq = Terrain.heightAt(...q) - 0.5, hp = y + H(k / N), hq = y + H((k + 1) / N);
      for (const s of [-1, 1]) {
        const a = [p[0] + nn[0] * th * s, p[1] + nn[1] * th * s], b = [q[0] + nn[0] * th * s, q[1] + nn[1] * th * s];
        tb.quad([a[0], gp, -a[1]], [b[0], gq, -b[1]], [b[0], hq, -b[1]], [a[0], hp, -a[1]], rust, null, [nn[0] * s, 0, -nn[1] * s]);
      }
      const a0 = [p[0] - nn[0] * th, p[1] - nn[1] * th], a1 = [p[0] + nn[0] * th, p[1] + nn[1] * th], b0 = [q[0] - nn[0] * th, q[1] - nn[1] * th], b1 = [q[0] + nn[0] * th, q[1] + nn[1] * th];
      tb.quad([a0[0], hp, -a0[1]], [a1[0], hp, -a1[1]], [b1[0], hq, -b1[1]], [b0[0], hq, -b0[1]], rust.clone().multiplyScalar(1.08), null, [0, 1, 0]);
      if (k === 0) tb.quad([a0[0], gp, -a0[1]], [a1[0], gp, -a1[1]], [a1[0], hp, -a1[1]], [a0[0], hp, -a0[1]], rust, null, [-d[0], 0, d[1]]);
      if (k === N - 1) tb.quad([b0[0], gq, -b0[1]], [b1[0], gq, -b1[1]], [b1[0], hq, -b1[1]], [b0[0], hq, -b0[1]], rust, null, [d[0], 0, -d[1]]);
    }
    const c = P(1), dir = [C[0] - B[0], C[1] - B[1]], l = Math.hypot(...dir), cx = c[0] + (dir[0] / l) * 2.2, cn = c[1] + (dir[1] / l) * 2.2, g = Terrain.heightAt(cx, cn);
    tb.addGeometry(new THREE.BoxGeometry(0.28, 22, 0.28).translate(cx, g + 11, -cn), this.col.iron);   // la croce sul palo
    tb.addGeometry(new THREE.BoxGeometry(2.6, 0.26, 0.26).translate(cx, g + 19.2, -cn), this.col.iron);
  },

  /** MATER ECCLESIAE E SAN MATTEO: il campanile quadrato bianco con la cella aperta e la croce, il tamburo curvo di conci. */
  _matteo(f, fe, S, { y, top, wall, light }) {
    const T = S.torre, tb = Tiles.builderAt(T.c[0], T.c[1], 'edifici'), white = new THREE.Color('#efede6'), L = T.lato, y0 = top - 0.3;
    const box = (sx, sy, sz, c, x, yy, z) => tb.addGeometry(new THREE.BoxGeometry(sx, sy, sz).translate(x, yy + sy / 2, -z), c);
    box(L, T.h - 2.4, L, white, T.c[0], y0, T.c[1]);
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(0.5, 1.9, 0.5, white, T.c[0] + dx * (L / 2 - 0.25), y0 + T.h - 2.4, T.c[1] + dz * (L / 2 - 0.25));
    box(L + 0.2, 0.5, L + 0.2, white, T.c[0], y0 + T.h - 0.5, T.c[1]);
    tb.addGeometry(new THREE.ConeGeometry(0.32, 0.6, 6).translate(T.c[0], y0 + T.h - 1.3, -T.c[1]), new THREE.Color('#6b5434'));
    box(0.12, 1.6, 0.12, this.col.iron, T.c[0], y0 + T.h, T.c[1]);
    box(0.8, 0.12, 0.12, this.col.iron, T.c[0], y0 + T.h + 1.0, T.c[1]);
    const D = S.tamburo, ring = new THREE.Color(S.muro);
    tb.addGeometry(new THREE.CylinderGeometry(D.r, D.r, D.h, 18, 1, true).translate(D.c[0], top + D.h / 2 - 0.1, -D.c[1]), ring);
    tb.addGeometry(new THREE.CylinderGeometry(D.r + 0.25, D.r + 0.25, 0.4, 18, 1, true).translate(D.c[0], top + D.h, -D.c[1]), light);
  },

  /** Pinnacolo di pietra a vaso (profilo ruotato) sulla cornice. */
  _pinnacolo(fe, x, y0, z, light) {
    const P = [[0, 0], [0.26, 0], [0.26, 0.12], [0.16, 0.2], [0.24, 0.48], [0.12, 0.72], [0.16, 0.8], [0, 0.95]];
    fe.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 4).rotateY(Math.PI / 4), light, x, y0, z);
  },

  /** Rosone leggero: ghiera di pietra (profilo ruotato), vetro scuro, raggi e mozzo. */
  _rosone(f, x, yy, r, rays, light) {
    const P = [[r + 0.42, 0.1], [r + 0.42, 0.3], [r + 0.16, 0.3], [r + 0.16, 0.2], [r, 0.2], [r, 0.08]];
    f.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 12).rotateX(Math.PI / 2), light, x, yy, 0);
    f.add(new THREE.CircleGeometry(r, 12), new THREE.Color('#2c3a4c'), x, yy, 0.085);
    for (let k = 0; k < rays / 2; k++) f.box(0.12, r * 2, 0.1, light, x, yy - r, 0.14, (k * Math.PI * 2) / rays);
    f.add(new THREE.CylinderGeometry(r * 0.26, r * 0.26, 0.2, 8).rotateX(Math.PI / 2), light, x, yy, 0.16);
  },

  /**
   * Secondo ordine di una facciata (sopra la cornice dei muri, `top`): il corpo centrale largo D.w fino a D.y1 con le
   * lesene e la cornice, la finestra ad arco, le volute ai lati, il frontone spezzato con la croce e i pinnacoli.
   * Il corpo, le volute e il frontone stanno nello strato degli edifici (la sagoma si vede anche da lontano).
   */
  _secondo(f, fe, D, top, y, wall, light, pier) {
    const y1 = y + D.y1, hw = D.w / 2, H = y1 - top;
    fe.box(D.w, H + 0.05, 0.5, wall, 0, top - 0.05, -0.15);                     // corpo
    for (const s of [-1, 1]) {
      f.box(0.55, H, 0.12, pier, s * (hw - 0.3), top, 0.16);                      // lesene
      const v = new THREE.Shape(), r = D.volute;                                  // voluta: curva concava e ricciolo in basso
      v.moveTo(0, 0); v.lineTo(s * r, 0); v.quadraticCurveTo(s * r * 0.15, r * 0.25, 0, H * 0.85); v.closePath();
      fe.add(new THREE.ExtrudeGeometry(v, { depth: 0.36, bevelEnabled: false, curveSegments: 6 }), wall, s * hw, top, -0.12);
      fe.add(new THREE.TorusGeometry(0.2, 0.08, 3, 7), light, s * (hw + r - 0.18), top + 0.24, 0.12);
    }
    fe.box(D.w + 0.5, 0.36, 0.5, light, 0, y1, 0.0);                              // cornice
    const [fw, fh, glass = '#2c3a4c'] = D.finestra, fy = top + Math.max(0.35, (H - fh - fw / 2) / 2), gc = new THREE.Color(glass);
    f.box(fw, fh, 0.06, gc, 0, fy, 0.18);                                         // finestra ad arco
    f.add(new THREE.CircleGeometry(fw / 2, 8, 0, Math.PI), gc, 0, fy + fh, 0.21);
    for (const s of [-1, 1]) f.box(0.2, fh, 0.14, light, s * (fw / 2 + 0.1), fy, 0.18);
    f.add(new THREE.TorusGeometry(fw / 2 + 0.1, 0.1, 3, 8, Math.PI), light, 0, fy + fh, 0.2);
    for (const s of [-1, 1]) fe.box(hw - 0.35, 0.3, 0.42, light, s * (hw / 2 + 0.17), y1 + 0.36, 0.0, -s * 0.38);   // frontone spezzato
    fe.box(0.9, 0.9, 0.45, wall, 0, y1 + 0.36, 0.0);                              // dado al centro, con la croce
    if (D.croce) {
      fe.box(0.09, 1.5, 0.09, this.col.iron, 0, y1 + 1.26, 0.0);
      fe.box(0.7, 0.09, 0.09, this.col.iron, 0, y1 + 2.2, 0.0);
    }
    if (D.pinnacoli) for (const s of [-1, 1]) this._pinnacolo(fe, s * (hw + 0.05), y1 + 0.36, 0.0, light);
  },

  /** Portale: portone di legno a due ante, stipiti e architrave; col cartiglio sotto il frontone curvo, o con la cornice. */
  _portale(f0, P, s0, light, x0 = 0) {
    const f = this._shift(f0, x0), wood = P.legno ? new THREE.Color(P.legno) : this.col.door, pw = P.w, ph = P.h, seam = wood.clone().multiplyScalar(0.6);
    f.box(pw, ph, 0.1, wood, 0, s0, 0.06);
    f.box(0.05, ph - 0.05, 0.04, seam, 0, s0, 0.12);                              // battuta tra le ante
    if (P.riquadri) {                                                             // riquadri in rilievo sulle ante
      const rows = Math.max(2, Math.round(ph / 0.8)), panel = wood.clone().multiplyScalar(1.12);
      for (const s of [-1, 1]) for (let k = 0; k < rows; k++) f.box(pw / 2 - 0.22, ph / rows - 0.2, 0.04, panel, s * pw / 4, s0 + 0.1 + (k * (ph - 0.1)) / rows, 0.12);
    }
    for (const s of [-1, 1]) f.box(0.36, ph + 0.3, 0.2, light, s * (pw / 2 + 0.18), s0, 0.1);   // stipiti
    if (P.tipo === 'timpano') {
      // lesene, trabeazione con la targa e timpano triangolare con la lunetta dipinta (Madonna delle Grazie)
      for (const s of [-1, 1]) f.box(0.5, ph + 0.5, 0.26, light, s * (pw / 2 + 0.45), s0 - 0.2, 0.13);
      f.box(pw + 1.7, 0.75, 0.3, light, 0, s0 + ph + 0.3, 0.15);
      f.box(pw + 0.6, 0.45, 0.06, light.clone().multiplyScalar(1.05), 0, s0 + ph + 0.45, 0.32);   // targa
      const tri = new THREE.Shape([new THREE.Vector2(-pw / 2 - 0.9, 0), new THREE.Vector2(pw / 2 + 0.9, 0), new THREE.Vector2(0, 1.25)]);
      tri.holes.push(new THREE.Path([new THREE.Vector2(-pw / 2 - 0.45, 0.18), new THREE.Vector2(0, 0.98), new THREE.Vector2(pw / 2 + 0.45, 0.18)]));
      f.add(new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false }), light, 0, s0 + ph + 1.05, 0.02);
      f.add(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-pw / 2 - 0.45, 0.18), new THREE.Vector2(pw / 2 + 0.45, 0.18), new THREE.Vector2(0, 0.98)])),
        new THREE.Color(P.lunetta ?? '#c98f86'), 0, s0 + ph + 1.05, 0.12);
    } else if (P.tipo === 'vetro') {
      // portale vetrato moderno: telaio scuro coi montanti e la fascia sopra
      const frame = new THREE.Color('#3b3d40');
      for (const s of [-1, 1]) f.box(0.12, ph, 0.16, frame, s * (pw / 2 + 0.06), s0, 0.12);
      for (const x of [-pw / 4, pw / 4]) f.box(0.06, ph, 0.14, frame, x, s0, 0.12);
      f.box(pw + 0.24, 0.16, 0.16, frame, 0, s0 + ph, 0.12);
      f.box(pw + 0.6, 0.24, 0.5, light, 0, s0 + ph + 0.25, 0.25);
    } else if (P.tipo === 'arco') {
      // portale ad arco: ghiera di pietra a tutto sesto sopra la porta, chiave e cornicetta
      const ring = new THREE.Shape();
      ring.absarc(0, 0, pw / 2 + 0.36, 0, Math.PI, false); ring.absarc(0, 0, pw / 2, Math.PI, 0, true);
      f.add(new THREE.ExtrudeGeometry(ring, { depth: 0.22, bevelEnabled: false, curveSegments: 7 }), light, 0, s0 + ph, 0.0);
      f.add(new THREE.CircleGeometry(pw / 2, 7, 0, Math.PI), wood.clone().multiplyScalar(0.8), 0, s0 + ph, 0.1);
      f.box(0.3, 0.42, 0.3, light, 0, s0 + ph + pw / 2 + 0.1, 0.15);
    } else if (P.tipo === 'spezzato') {
      // mensole in cima agli stipiti, trabeazione e timpano triangolare spezzato (due falde con il vuoto al centro)
      for (const s of [-1, 1]) f.box(0.34, 0.7, 0.32, light, s * (pw / 2 + 0.3), s0 + ph - 0.35, 0.16);
      f.box(pw + 1.2, 0.36, 0.3, light, 0, s0 + ph + 0.3, 0.15);
      for (const s of [-1, 1]) f.box(pw / 2 + 0.25, 0.26, 0.34, light, s * (pw / 4 + 0.42), s0 + ph + 0.86, 0.17, -s * 0.42);
    } else if (P.tipo === 'cartiglio') {
      // mensole con le volute in cima agli stipiti, trabeazione spezzata, frontone curvo con il cartiglio barocco
      for (const s of [-1, 1]) f.box(0.36, 0.8, 0.34, light, s * (pw / 2 + 0.3), s0 + ph - 0.5, 0.17);
      f.box(pw + 1.3, 0.38, 0.32, light, 0, s0 + ph + 0.3, 0.16);
      const c = pw + 1.1, sag = 0.85, R = (c * c / 4 + sag * sag) / (2 * sag), a = Math.asin(c / 2 / R);
      const arc = new THREE.Shape();
      arc.absarc(0, 0, R, Math.PI / 2 - a, Math.PI / 2 + a, false);
      arc.absarc(0, 0, R - 0.26, Math.PI / 2 + a, Math.PI / 2 - a, true);
      f.add(new THREE.ExtrudeGeometry(arc, { depth: 0.3, bevelEnabled: false, curveSegments: 8 }), light, 0, s0 + ph + 0.68 - (R - sag), 0);
      const sh = new THREE.Shape();
      sh.moveTo(-0.42, 0); sh.quadraticCurveTo(-0.56, 0.42, -0.2, 0.6); sh.quadraticCurveTo(0, 0.74, 0.2, 0.6);
      sh.quadraticCurveTo(0.56, 0.42, 0.42, 0); sh.quadraticCurveTo(0, -0.14, -0.42, 0);
      f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 3 }), light, 0, s0 + ph + 0.74, 0.06);
      for (const s of [-1, 1]) f.add(new THREE.TorusGeometry(0.16, 0.06, 3, 6, Math.PI * 1.4).rotateZ(s > 0 ? -0.6 : Math.PI - 0.8), light, s * 0.68, s0 + ph + 0.98, 0.12);
    } else {
      f.box(pw + 0.9, 0.3, 0.26, light, 0, s0 + ph, 0.13);                       // architrave con la cornice
      f.box(pw + 1.2, 0.16, 0.36, light, 0, s0 + ph + 0.3, 0.18);
    }
  },

  /** Oculo: strombatura a anelli (profilo ruotato), vetro scuro e, se c'è, la grata di ferro. */
  _oculo(f, x, yy, r, rings, grate, light, sy = 1, full = false) {
    const R0 = r + 0.15 * rings, P = [[R0 + 0.06, 0.1]];
    let z = 0.1;
    for (let k = 0; k < rings; k++) {
      const R = R0 - 0.15 * k;
      z = 0.17 + 0.07 * (rings - 1 - k);
      P.push([R, z], [R - 0.15, z]);
    }
    P.push([r, 0.08]);
    const seg = rings > 1 ? 12 : r < 0.35 ? 8 : 10;
    f.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateX(Math.PI / 2).scale(1, sy, 1), light, x, yy, 0);
    f.add(new THREE.CircleGeometry(r, seg).scale(1, sy, 1), full ? light : grate ? new THREE.Color('#22272c') : new THREE.Color('#2c3c50'), x, yy, full ? 0.14 : 0.085);
    if (!grate) return;
    for (const d of [-0.34, 0.34]) {
      const L = 2 * Math.sqrt(r * r - (d * r) ** 2);
      f.box(0.05, L, 0.04, this.col.iron, x + d * r, yy - L / 2, 0.11);
      f.box(L, 0.05, 0.04, this.col.iron, x, yy + d * r - 0.025, 0.11);
    }
  },

  /** Finestra rettangolare: vetro scuro, cornice di pietra col davanzale e, se c'è, la grata di ferro. */
  _finestra(f, x, y0, w, h, light, grate, louver = false, plain = false) {
    f.box(w, h, 0.06, new THREE.Color('#2a2c30'), x, y0, 0.08);
    if (plain) {                                                                  // finestra di una fila lunga: vetro, architrave e davanzale
      f.box(w + 0.3, 0.18, 0.18, light, x, y0 + h, 0.09);
      f.box(w + 0.36, 0.14, 0.24, light, x, y0 - 0.14, 0.12);
      return;
    }
    if (louver) for (let k = 1; k < h / 0.22; k++) f.box(w, 0.05, 0.08, new THREE.Color('#8a8a86'), x, y0 + k * 0.22, 0.11, -0.3);
    f.box(w + 0.44, 0.2, 0.2, light, x, y0 + h, 0.1);
    f.box(w + 0.5, 0.16, 0.26, light, x, y0 - 0.16, 0.13);
    for (const s of [-1, 1]) f.box(0.22, h, 0.18, light, x + s * (w / 2 + 0.11), y0, 0.09);
    if (!grate) return;
    for (let k = 1; k < 4; k++) f.box(0.04, h, 0.04, this.col.iron, x - w / 2 + (k * w) / 4, y0, 0.12);
    f.box(w, 0.04, 0.04, this.col.iron, x, y0 + h / 2, 0.12);
  },

  /** Stemma di pietra: scudo a punta con la corona. */
  _stemma(f, x, y0, light, k = 1) {
    const sh = new THREE.Shape();
    sh.moveTo(-0.22 * k, 0.5 * k); sh.lineTo(0.22 * k, 0.5 * k); sh.lineTo(0.22 * k, 0.18 * k); sh.quadraticCurveTo(0.22 * k, 0, 0, -0.06 * k);
    sh.quadraticCurveTo(-0.22 * k, 0, -0.22 * k, 0.18 * k); sh.closePath();
    f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false, curveSegments: 3 }), light, x, y0, 0.06 + 0.1 * (k - 1));
    f.box(0.36 * k, 0.12 * k, 0.12, light, x, y0 + 0.52 * k, 0.1 + 0.1 * (k - 1));
  },

  /** Lo stesso sistema della facciata spostato di x0 lungo il muro. */
  _shift(f, x0) {
    return x0 ? { box: (w, h, d, c, x, ...r) => f.box(w, h, d, c, x + x0, ...r), add: (g, c, x = 0, ...r) => f.add(g, c, x + x0, ...r) } : f;
  },

  /** Gradini davanti alla porta, fino alla soglia, con il pianerottolo; con `balaustra` i parapetti e i pilastrini. */
  _gradini(f0, G, y, s0, light, x0 = 0) {
    const f = this._shift(f0, x0), rise = s0 - y, n = G.n, rh = rise / n, step = this.col.stone.clone().lerp(this.col.bone, 0.3);
    for (let k = 0; k < n; k++) {
      const d = G.fondo - k * 0.32;
      f.box(G.w, (k + 1) * rh + 0.35, d, step, 0, y - 0.35, d / 2 + 0.02);
    }
    if (!G.balaustra) return;
    for (const s of [-1, 1]) {
      f.box(0.3, rise + 0.9, G.fondo, light, s * (G.w / 2 + 0.15), y - 0.2, G.fondo / 2 + 0.02);
      f.box(0.42, rise + 1.2, 0.42, light, s * (G.w / 2 + 0.15), y - 0.2, G.fondo);
    }
  },

  /** Campanile a vela dietro la facciata: muro con le luci ad arco e le campane, cuspide e pomo. */
  _vela(fe, V, y0, light) {
    const H = V.h, sh = new THREE.Shape(), L = V.luci ?? 1, ow = Math.min(0.8, (V.w - 0.5) / L - 0.3);
    sh.moveTo(-V.w / 2, 0); sh.lineTo(V.w / 2, 0); sh.lineTo(V.w / 2, H); sh.lineTo(0, H + 0.9); sh.lineTo(-V.w / 2, H); sh.closePath();
    const bells = [];
    for (let k = 0; k < L; k++) {
      const cx = -V.w / 2 + ((k + 0.5) * V.w) / L, h0 = H - 2.1, h1 = H - 0.55 - ow / 2;
      const p = new THREE.Path();
      p.moveTo(cx - ow / 2, h0); p.lineTo(cx + ow / 2, h0); p.lineTo(cx + ow / 2, h1); p.absarc(cx, h1, ow / 2, 0, Math.PI, false); p.lineTo(cx - ow / 2, h0);
      sh.holes.push(p);
      bells.push([cx, h0 + 0.55]);
    }
    fe.add(new THREE.ExtrudeGeometry(sh, { depth: 0.55, bevelEnabled: false, curveSegments: 4 }), light, V.x, y0 - 0.6, V.z - 0.27);
    for (const [cx, by] of bells) fe.add(new THREE.ConeGeometry(0.26, 0.45, 6), new THREE.Color('#6b5434'), V.x + cx, y0 - 0.6 + by, V.z);
    if (!V.croce) { fe.add(new THREE.IcosahedronGeometry(0.2, 0), light, V.x, y0 - 0.6 + H + 1.05, V.z); return; }
    fe.box(0.08, 0.9, 0.08, this.col.iron, V.x, y0 - 0.6 + H + 0.8, V.z);
    fe.box(0.46, 0.08, 0.08, this.col.iron, V.x, y0 - 0.6 + H + 1.38, V.z);
  },

  /** Arcate cieche nella parte bassa della facciata: fondo un po' in ombra, ghiera ad arco e pilastrini tra le arcate. */
  _arcate(f, A, w, y, wall, light) {
    const n = A.n, bay = (w - 0.4) / n, r = A.w / 2, shade = wall.clone().multiplyScalar(0.88);
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + 0.2 + (k + 0.5) * bay, yi = y + A.imposta;
      f.box(A.w, A.imposta, 0.02, shade, x, y, 0.07);                             // fondo dell'arcata
      const ring = new THREE.Shape();
      ring.absarc(0, 0, r + 0.16, 0, Math.PI, false); ring.absarc(0, 0, r, Math.PI, 0, true);
      f.add(new THREE.ExtrudeGeometry(ring, { depth: 0.16, bevelEnabled: false, curveSegments: 4 }), light, x, yi, 0.0);
      for (const s of [-1, 1]) f.box(0.16, A.imposta, 0.16, light, x + s * (r + 0.08), y, 0.08);   // pilastrini
    }
  },

  /** Ringhiera di ferro davanti alla facciata, da x0 a x1, a z metri dal muro: corrimano, traversa e sbarre; solo dove è libero. */
  _ringhiera(f, M, n, x0, x1, z) {
    const t = [-n[1], n[0]], at = (x) => [M[0] + t[0] * x + n[0] * z, M[1] + t[1] * x + n[1] * z], iron = this.col.iron;
    for (let x = x0; x < x1 - 0.01; x += 0.3) {
      const p = at(x + 0.15);
      if (!this.free(p[0], p[1], 0.5)) continue;
      const yy = Terrain.heightAt(p[0], p[1]);
      f.box(0.32, 0.05, 0.05, iron, x + 0.15, yy + 1.0, z);
      f.box(0.32, 0.04, 0.04, iron, x + 0.15, yy + 0.12, z);
      f.box(0.035, 1.0, 0.035, iron, x, yy, z);
    }
  },

  /**
   * SAN FRANCESCO, la facciata sul Larghetto (blocco D, Street View): rosone sopra il portale
   * maggiore, cornice marcapiano, due porte laterali con un oculo sopra ciascuna.
   */
  sanFrancescoFront(f, len) {
    const { light, door, hole } = this.col, y = f.ground;
    f.rose(0, y + 10.4, 1.75, 16, this.col, 0);
    f.box(len - 1, 0.3, 0.35, light, 0, y + 8.3, 0.12);
    if (len < 12) return;
    for (const s of [-1, 1]) {
      const x = s * (len / 2 - 3.2);
      f.box(1.3, 2.9, 0.1, door, x, y, 0.04);
      f.box(1.9, 0.35, 0.3, light, x, y + 2.9, 0.1);
      for (const k of [-1, 1]) f.box(0.3, 2.9, 0.26, light, x + k * 0.8, y, 0.08);
      f.add(new THREE.TorusGeometry(0.55, 0.13, 5, 12), light, x, y + 6.4, 0.12);
      f.add(new THREE.CylinderGeometry(0.54, 0.54, 0.08, 12).rotateX(Math.PI / 2), hole, x, y + 6.4, 0.04);
    }
    this.keepOut.push({ M: f.M, n: f.n, half: len / 2, top: y + 13 });
  },

  /**
   * CHIESA DEL PURGATORIO (1649), portale secondo FAI e Wikipedia: ai lati della
   * porta due pilastri fatti di tre torri sovrapposte, che si restringono salendo
   * e sono un po' rigonfie al centro (lo stemma dei Frangipane della Tolfa); i
   * pilastri poggiano sugli orsi degli Orsini. Sulla trabeazione un timpano
   * spezzato con due scheletri distesi; al centro lo stemma Orsini e, sotto, un
   * drappo di pietra con l'epigrafe della fondazione.
   */
  purgatorio(f) {
    const { light, stone, dark, door, hole, bone } = this.col, y = f.ground;
    const carved = new THREE.Color('#b39364');                              // orsi scolpiti nel tufo
    const H = 1;                                                           // altezza degli orsi (base dei pilastri)
    f.box(2.3, 4.5, 0.1, door, 0, y, 0.04);                                // porta
    f.box(5.4, 0.18, 1.3, stone, 0, y - 0.08, 0.6);                        // gradino
    f.box(2.9, 0.4, 0.3, light, 0, y + 4.5, 0.12);                         // architrave della porta
    for (const side of [-1, 1]) {
      const x = side * 1.9;
      // orso accovacciato che regge il pilastro, con il muso verso la piazza
      f.box(1.25, 0.95, 1.15, carved, x, y, 0.55);                         // corpo
      f.box(0.66, 0.58, 0.55, carved, x, y + 0.55, 1.3);                   // testa
      f.box(0.3, 0.24, 0.24, carved, x, y + 0.66, 1.66);                   // muso
      f.box(0.12, 0.1, 0.06, dark, x, y + 0.78, 1.79);                     // naso
      for (const ex of [-0.22, 0.22]) f.box(0.16, 0.16, 0.12, carved, x + ex, y + 1.13, 1.2);   // orecchie
      for (const px of [-0.38, 0.38]) f.box(0.3, 0.4, 0.34, carved, x + px, y, 1.25);           // zampe anteriori
      // tre torri sovrapposte, sempre più strette, rigonfie al centro e con la merlatura
      let yy = y + H;
      for (const [r, h] of [[0.5, 1.3], [0.43, 1.2], [0.36, 1.1]]) {
        const pts = [[0, 0], [r, 0], [r * 1.12, h * 0.5], [r * 0.94, h - 0.2], [r * 1.08, h - 0.2], [r * 1.08, h], [0, h]];
        f.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 8), light, x, yy, 0.55);
        yy += h;
      }
    }
    const top = y + H + 3.6;                                               // cima dei pilastri
    // trabeazione sui pilastri
    f.box(5.6, 0.3, 1.0, light, 0, top, 0.4);
    f.box(6, 0.35, 1.15, light, 0, top + 0.3, 0.45);
    // timpano spezzato: due falde inclinate con il vuoto al centro
    for (const side of [-1, 1]) f.box(1.9, 0.32, 0.8, light, side * 1.9, top + 0.85, 0.4, -side * 0.36);
    // due scheletri distesi sulle falde, con la testa verso il centro
    for (const side of [-1, 1]) {
      const parts = [
        [new THREE.IcosahedronGeometry(0.17, 0), 0.62, 0.17],             // teschio
        [new THREE.BoxGeometry(0.46, 0.22, 0.22), 0.25, 0.12],            // costole
        [new THREE.BoxGeometry(0.2, 0.16, 0.24), -0.05, 0.1],             // bacino
        [new THREE.BoxGeometry(0.62, 0.07, 0.07), -0.45, 0.08],           // gambe
        [new THREE.BoxGeometry(0.5, 0.06, 0.06), 0.2, 0.26],              // braccio piegato
      ];
      for (const [g, x, yy] of parts) {
        g.translate(-x * side, yy, 0);                                     // testa verso il centro
        g.rotateZ(-side * 0.36);
        f.add(g, bone, side * 1.85, top + 1.12, 0.5);
      }
    }
    // drappo di pietra con l'epigrafe, appeso sotto lo stemma
    f.box(1.35, 1.0, 0.16, light, 0, top + 0.7, 1.05);
    for (let k = 0; k < 3; k++) f.box(0.95, 0.05, 0.05, dark, 0, top + 0.95 + k * 0.22, 1.15);
    // stemma degli Orsini al centro, in alto, con le bande oblique
    const shield = new THREE.Shape();
    shield.moveTo(-0.5, 0.35); shield.lineTo(-0.5, 1.3); shield.lineTo(0.5, 1.3); shield.lineTo(0.5, 0.35); shield.quadraticCurveTo(0.5, 0, 0, -0.05); shield.quadraticCurveTo(-0.5, 0, -0.5, 0.35);
    f.add(new THREE.ExtrudeGeometry(shield, { depth: 0.2, bevelEnabled: false, curveSegments: 3 }), light, 0, top + 1.75, 0.75);
    for (const k of [-1, 1]) f.box(0.16, 1.1, 0.04, dark, k * 0.2, top + 2.0, 0.97, 0.6);
    f.box(0.7, 0.22, 0.24, light, 0, top + 3.05, 0.85);                    // corona
  },

  /** Palazzo nobiliare: cornicione in alto, fascia marcapiano e portale in bugnato. */
  palazzo(outer, top) {
    const ccw = Plane.signedArea(outer) > 0;
    for (let i = 0; i < outer.length; i++) {
      const P = outer[i], Q = outer[(i + 1) % outer.length];
      const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < 2.5) continue;
      let nx = (Q[1] - P[1]) / len, nn = -(Q[0] - P[0]) / len;
      if (!ccw) { nx = -nx; nn = -nn; }
      const f = this.frame({ M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], n: [nx, nn] });
      f.box(len + 0.5, 0.55, 0.5, this.col.light, 0, top - 0.55, 0.05);   // cornicione (sporge 0,3 m)
      f.box(len + 0.2, 0.22, 0.26, this.col.light, 0, f.ground + 4.1, 0.03);   // marcapiano
    }
    const front = this.frontEdge(outer, 6);
    if (!front) return;
    const f = this.frame(front), { light, door } = this.col, y = f.ground;
    this.keepOut.push({ M: f.M, n: f.n, half: 2.3, top: y + 4.6 });
    for (let k = 0; k < 7; k++) {                                          // bugnato attorno al portale
      for (const side of [-1, 1]) f.box(0.55, 0.5, 0.26, k % 2 ? light : this.col.stone, side * (1.5 + (k % 2) * 0.1), y + k * 0.55, 0.06);
    }
    f.box(3.6, 0.6, 0.28, light, 0, y + 3.85, 0.06);
    f.box(2.5, 3.8, 0.1, door, 0, y, 0.03);
  },

  /** FONTANA DELLA STELLA: monumento settecentesco in tufo con nicchia archivoltata, cannelle gemelle, vasca e muretti d'ala di raccordo al belvedere. */
  fountain([e0, n0]) {
    let best = null;
    for (let r = 3; r <= 16 && !best; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU, e = e0 + Math.cos(a) * r, n = n0 + Math.sin(a) * r;
        const near = this.net.closestSample(e, n);
        const clear = near.d - near.edge.width / 2;
        if (clear < 2.4 || clear > 5 || Buildings.occupied(e, n)) continue;
        if (Math.abs(Terrain.heightAt(e, n) - near.edge.samples[near.i * 3 + 1]) > 1.2) continue;   // non sul ciglio
        const S = near.edge.samples, i = near.i;
        best = { M: [e, n], n: [S[i * 3] - e, -S[i * 3 + 2] - n] };
        break;
      }
    }
    if (!best) return;
    const l = Math.hypot(...best.n);
    best.n = [best.n[0] / l, best.n[1] / l];
    const f = this.frame(best), y = Terrain.heightAt(...best.M), { stone, light, water, hole, dark } = this.col;
    // Zoccolo basamentale
    f.box(4.2, 0.35, 0.75, dark, 0, y - 0.25, -0.95);
    // Muro monumentale in conci di tufo
    f.box(4.0, 2.8, 0.65, stone, 0, y + 0.10, -0.95);
    // Due lesene laterali di riquadratura
    for (const side of [-1, 1]) f.box(0.38, 2.9, 0.72, light, side * 1.8, y + 0.10, -0.90);
    // Trabeazione modanata superiore e fastigio centinato
    f.box(4.3, 0.32, 0.85, light, 0, y + 2.85, -0.90);
    f.box(2.0, 0.45, 0.30, light, 0, y + 3.20, -0.90);
    // Nicchia archivoltata profonda con semicalotta scavata
    const niche = new THREE.Shape();
    niche.moveTo(-0.75, 0); niche.lineTo(0.75, 0); niche.lineTo(0.75, 0.95); niche.absarc(0, 0.95, 0.75, 0, Math.PI, false); niche.closePath();
    f.add(new THREE.ExtrudeGeometry(niche, { depth: 0.28, bevelEnabled: false, curveSegments: 6 }), hole, 0, y + 0.75, -0.62);
    // Cornice modanata della nicchia
    f.box(0.14, 1.15, 0.10, light, -0.80, y + 0.75, -0.58);
    f.box(0.14, 1.15, 0.10, light, 0.80, y + 0.75, -0.58);
    // Cannelle gemelle in ottone con borchie a rilievo
    const brass = new THREE.Color('#b09568');
    for (const cSide of [-0.32, 0.32]) {
      f.add(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6).rotateX(Math.PI / 2), brass, cSide, y + 1.25, -0.42);
      f.box(0.18, 0.18, 0.06, light, cSide, y + 1.25, -0.60);
    }
    // Vasca monolitica in pietra squadrata con bordo sagomato
    f.box(3.2, 0.80, 1.15, light, 0, y - 0.1, -0.05);
    f.box(3.4, 0.12, 1.30, stone, 0, y + 0.68, -0.05);
    f.box(2.9, 0.06, 0.95, water, 0, y + 0.62, -0.05);
    // Muretti d'ala laterali compatti di raccordo
    for (const side of [-1, 1]) {
      f.box(0.9, 1.05, 0.40, stone, side * 2.35, y - 0.1, -0.92);
      f.box(0.95, 0.10, 0.45, light, side * 2.35, y + 0.95, -0.92);
      f.box(0.48, 1.25, 0.48, light, side * 2.85, y - 0.1, -0.92);
    }
  },

  /**
   * SCALINATE reali (OSM highway=steps: la scalinata di Via giudice Montea nel
   * Piaggio, i Gradoni San Giovanni Battista e altre cinque): gradini di tufo
   * che seguono il terreno, con i parapetti bassi ai lati. Si guardano soltanto:
   * vicino alle vie i gradini si fermano, così niente finisce sulla carreggiata.
   * Senza un modello del terreno le quote sono quelle stilizzate del diorama.
   */
  stairs() {
    const tread = [new THREE.Color(PALETTE.paving), new THREE.Color(PALETTE.paving).multiplyScalar(0.93)];
    const riser = new THREE.Color(PALETTE.curb), wall = new THREE.Color(PALETTE.stoneDark);
    const W = 2.4, step = 0.55;
    const up = new THREE.Vector3();
    /** Parallelepipedo orientato lungo (te, tn), con la faccia di sopra di un altro colore. */
    const block = (w, h, d, e, n, yTop, te, tn, top, side) => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      g.rotateY(Math.atan2(te, -tn));
      g.translate(e, yTop - h / 2, -n);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i += 3) {
        up.fromBufferAttribute(N, i);
        this.tb.tri([P.getX(i), P.getY(i), P.getZ(i)], [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)], [P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2)], up.y > 0.9 ? top : side);
      }
    };
    for (const [, flat] of GEO.steps ?? []) {
      const pts = DATA.pairs(flat);
      let k = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [e0, n0] = pts[i], [e1, n1] = pts[i + 1], L = Math.hypot(e1 - e0, n1 - n0);
        const te = (e1 - e0) / L, tn = (n1 - n0) / L;
        for (let d = step / 2; d < L; d += step, k++) {
          const e = e0 + te * d, n = n0 + tn * d;
          if (this.net.conformerClearance(e, n) < W / 2 + 0.8 || Buildings.occupied(e, n)) continue;   // mai sulla strada né in casa
          const y = Math.round((Terrain.heightAt(e, n) + 0.1) / 0.16) * 0.16;   // alzate da 16 cm
          block(W, 1.4, step + 0.02, e, n, y, te, tn, tread[k % 2], riser);
          for (const s of [-1, 1]) {
            const pe = e - tn * s * (W / 2 + 0.2), pn = n + te * s * (W / 2 + 0.2);
            if (!Buildings.occupied(pe, pn)) block(0.4, 1.9, step + 0.02, pe, pn, y + 0.5, te, tn, wall, wall);
          }
        }
      }
    }
  },

  /** Parapetto in ferro ai belvederi, lungo il ciglio. */
  railing(e0, n0) {
    const rim = Ravine.rimPoint(e0, n0);
    if (rim.d > 25) return;
    let [e, n] = [rim.e, rim.n];
    const q = Ravine.side(e, n);
    const l = Math.hypot(q.e - e, q.n - n) || 1;
    const out = [(q.e - e) / l, (q.n - n) / l];
    const shift = Math.max(0, 1.2 - this.net.conformerClearance(e, n));    // mai sulla strada
    e += out[0] * shift; n += out[1] * shift;
    const f = this.frame({ M: [e, n], n: out });
    const y = Terrain.heightAt(...f.M), { iron } = this.col;
    // Paletti ogni metro, ma solo fuori dalla carreggiata (al belvedere della Cattedrale la via gira attorno al ciglio).
    const free = (x) => this.net.conformerClearance(e - out[1] * x, n + out[0] * x) > 0.4;
    // blocco N1: al belvedere «la porticina» del Piaggio la ringhiera ora è costruita su misura dalle foto 360° (lavoro-mappa, 08/12/2026)
    const pillars = Math.hypot(e0 + 10, n0 - 157) < 8, pillar = new THREE.Color('#d6c7a4');
    if (pillars) return;
    for (let x = -4; x <= 4.01; x += 1) {
      if (!free(x)) continue;
      if (pillars && Math.round(x) % 2 === 0) f.box(0.34, 1.15, 0.34, pillar, x, y - 0.05, 0);
      else f.box(0.07, 1.05, 0.07, iron, x, y, 0);
      if (x < 4 && free(x + 1) && free(x + 0.5)) {
        f.box(1.05, 0.07, 0.09, iron, x + 0.5, y + 1.0, 0);
        f.box(1.05, 0.05, 0.06, iron, x + 0.5, y + 0.5, 0);
      }
    }
  },

  /**
   * Lanterne a muro nelle vie attorno ai monumenti (entro 70 m), ogni ~16 m
   * sul lato con la facciata più vicina, a 4 m d'altezza: al tramonto sono accese.
   */
  placeLanterns(majors) {
    for (const edge of this.net.edges) {
      if (edge.bridge || edge.turn) continue;
      const S = edge.samples;
      const near = (i) => majors.some((lm) => Math.hypot(S[i * 3] - lm.at[0], -S[i * 3 + 2] - lm.at[1]) < 70);
      const step = Math.max(1, Math.round(16 / edge.step));
      for (let i = Math.round(step / 2), k = 0; i < edge.count; i += step, k++) {
        if (!near(i)) continue;
        const i0 = Math.max(0, i - 1), i1 = Math.min(edge.count, i + 1);
        let te = S[i1 * 3] - S[i0 * 3], tn = -(S[i1 * 3 + 2] - S[i0 * 3 + 2]);
        const tl = Math.hypot(te, tn) || 1;
        te /= tl; tn /= tl;
        const pe = S[i * 3], pn = -S[i * 3 + 2], y = S[i * 3 + 1];
        // cerca la facciata di lato (prima a sinistra o a destra, alternando)
        for (const side of k % 2 ? [1, -1] : [-1, 1]) {
          const ne = -tn * side, nn = te * side;
          let wall = null;
          for (let d = edge.width / 2; d < edge.width / 2 + 3; d += 0.25) {
            if (Buildings.occupied(pe + ne * d, pn + nn * d)) { wall = d; break; }
          }
          if (wall === null) continue;
          this.lanterns.push({ e: pe + ne * (wall - 0.55), n: pn + nn * (wall - 0.55), y: y + 4.1, ne, nn });
          break;
        }
      }
    }
  },

  /**
   * ARREDO DEL CENTRO STORICO (blocco N1). Posizioni da OSM o dal committente, forme da foto e Street View
   * (fonti nel README). In OSM nel centro storico non ci sono alberi né lampioni: si mette solo quello che
   * si vede. Tutto nello strato dei dettagli dei riquadri e fuori dalla carreggiata (e dai tratti a piedi):
   * dove nel diorama la via passa più vicina che nella realtà, l'oggetto si sposta di quel poco che serve.
   */
  arredo() {
    const C = (h) => new THREE.Color(h), { iron } = this.col;
    const grey = C('#7d7f7c'), brass = C('#c9a23a'), basin = C('#d9d0bd'), grate = C('#3a3836'), marble = C('#ece6d8');
    const lawn = C('#7f9a4c'), curb = C('#e3d8bf'), hedge = C('#4f6b35'), bronze = C('#4a3d2e'), stoneC = C('#d6c7a4');
    const leaves = [C('#5f7f3a'), C('#56753a'), C('#6a8a44')], olive = [C('#95a070'), C('#87935f'), C('#a0a97b')], trunk = C('#6e5b45');
    /** Il punto libero più vicino a p (entro `max` m): fuori dalle vie di almeno `r`, fuori dalle case e dal canyon. */
    const spot = (p, r, max = 4) => {
      for (let d = 0; d <= max; d += 0.4) {
        for (let k = 0; k < (d ? 20 : 1); k++) {
          const a = (k / 20) * TAU, e = p[0] + Math.cos(a) * d, n = p[1] + Math.sin(a) * d;
          if (this.net.conformerClearance(e, n) > r && !Buildings.occupied(e, n) && Ravine.locate(e, n).t >= 1
            && [0, 1, 2, 3].every((q) => !Buildings.occupied(e + Math.cos(q * 1.571) * r * 0.7, n + Math.sin(q * 1.571) * r * 0.7))) return [e, n];
        }
      }
      return null;
    };
    /** Verso la via più vicina (per girare rubinetti e panchine). */
    const toRoad = (p) => {
      const c = this.net.closestSample(p[0], p[1]), dx = c.edge.samples[c.i * 3] - p[0], dn = -c.edge.samples[c.i * 3 + 2] - p[1], l = Math.hypot(dx, dn) || 1;
      return [dx / l, dn / l];
    };
    const cyl = (f, r0, r1, h, color, x, y, z, seg = 8) => f.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y + h / 2, z);
    this.arredoCount = { fontanine: 0, panchine: 0, alberi: 0, lampioni: 0, paletti: 0 };

    // 1. Fontanine dell'Acquedotto Pugliese (6 nodi OSM amenity=drinking_water; forma dalla foto di Commons in
    //    Calata Grotte San Michele e da Street View in Piazza della Repubblica): colonnina di ghisa grigia con
    //    cupoletta e pomello, fascia con la scritta, rubinetto d'ottone, pulsante sul fianco, coppa tonda a metà
    //    altezza, vasca quadra di pietra con la griglia.
    for (const p0 of [[116, -124], [282, -4], [420, -24], [48, 182], [15, -82], [144, 223]]) {
      const p = spot(p0, 1.0, 4);
      if (!p) continue;
      const tb = this.near(p), f = wallFrame(tb, p, toRoad(p)), y = Terrain.heightAt(...p);
      f.box(1.15, 0.14, 1.15, basin, 0, y - 0.06, 0);                         // vasca quadra
      f.box(0.95, 0.03, 0.95, C('#a9a08d'), 0, y + 0.06, 0);                  // fondo
      f.box(0.42, 0.02, 0.26, grate, 0, y + 0.085, 0.22);                     // griglia
      cyl(f, 0.13, 0.15, 0.14, grey, 0, y + 0.06, -0.3);                      // zoccolo della colonnina
      cyl(f, 0.085, 0.095, 1.0, grey, 0, y + 0.2, -0.3);                      // colonna
      cyl(f, 0.105, 0.105, 0.16, grey.clone().multiplyScalar(0.92), 0, y + 1.02, -0.3);   // fascia con la scritta
      cyl(f, 0.13, 0.13, 0.04, grey, 0, y + 1.2, -0.3);                       // tesa della cupoletta
      f.add(new THREE.SphereGeometry(0.1, 8, 4, 0, TAU, 0, Math.PI / 2), grey, 0, y + 1.24, -0.3);
      f.add(new THREE.SphereGeometry(0.035, 6, 4), grey, 0, y + 1.37, -0.3);  // pomello
      f.box(0.035, 0.035, 0.16, brass, 0, y + 0.9, -0.16);                    // rubinetto d'ottone
      f.box(0.03, 0.06, 0.03, brass, 0, y + 0.86, -0.08);
      cyl(f, 0.03, 0.03, 0.05, iron, 0.11, y + 0.88, -0.3, 6);               // pulsante sul fianco
      cyl(f, 0.16, 0.09, 0.12, grey, 0, y + 0.42, -0.12, 10);                 // coppa tonda
      this.arredoCount.fontanine++;
    }

    // 2. Belvedere «la porticina» del Piaggio: le panchine e i paletti sono ora costruiti su misura con il piazzale,
    //    la ringhiera a pilastri e il muro della Porticina in Details.dirupoCattedrale (lavoro-mappa, 08/12/2026).
    const pal = (p, h = 0.75) => {
      const f = wallFrame(this.near(p), p, [1, 0]), y = Terrain.heightAt(...p);
      f.box(0.24, h, 0.24, stoneC, 0, y - 0.05, 0);
      f.add(new THREE.ConeGeometry(0.17, 0.14, 4).rotateY(Math.PI / 4), stoneC, 0, y + h + 0.02, 0);
      this.arredoCount.paletti++;
    };

    // 3. Davanti alla Cattedrale (committente; satellite e Street View): sul lato sud di Piazza Benedetto XIII,
    //    davanti al Vescovado, un'aiuola rettangolare col bordo di siepe e cinque alberelli dalle chiome
    //    potate che si toccano, e un lampione a palo. Dentro la piazza pedonale (OSM w385146363).
    {
      const c = [52.5, -22.5], u = [0.999, 0.05], v = [-u[1], u[0]], L = 18, W = 5.4;
      const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([a, b]) => {
        const e = c[0] + u[0] * a * L / 2 + v[0] * b * W / 2, n = c[1] + u[1] * a * L / 2 + v[1] * b * W / 2;
        return this.net.conformerClearance(e, n) > 1 && !Buildings.occupied(e, n);
      });
      if (ok) {
        const tb = this.near(c), f = wallFrame(tb, c, v), y = Terrain.heightAt(...c);
        f.box(L, 0.3, W, curb, 0, y - 0.1, 0);
        f.box(L - 0.3, 0.06, W - 0.3, lawn, 0, y + 0.2, 0);
        for (const s of [-1, 1]) {                                            // bordo di siepe
          f.box(L - 0.4, 0.55, 0.45, hedge, 0, y + 0.2, s * (W / 2 - 0.4));
          f.box(0.45, 0.55, W - 1.2, hedge, s * (L / 2 - 0.4), y + 0.2, 0);
        }
        // blocco 4.13: gli alberi sono il filare a parallelepipedo di VIE_ALBERI (8, 13 e 18 P.za Benedetto XIII, ott 2025)
        this.lampPost([c[0] - v[0] * (W / 2 + 0.6), c[1] - v[1] * (W / 2 + 0.6)], 1);
      }
    }

    // 4. Statua di Benedetto XIII (OSM w411137523, Street View ottobre 2025): il papa in bronzo, benedicente,
    //    su un piedistallo di pietra con l'iscrizione, sopra due gradini, nel recinto di catene su paletti di pietra.
    {
      const p = spot([41, -3.6], 1.6, 2);
      if (p) {
        const tb = this.near(p), f = wallFrame(tb, p, [0.2, -0.98]), y = Terrain.heightAt(...p);   // guarda la piazza
        f.box(2.8, 0.2, 2.8, stoneC, 0, y - 0.05, 0);
        f.box(2.2, 0.2, 2.2, stoneC.clone().multiplyScalar(1.04), 0, y + 0.15, 0);
        f.box(0.95, 1.25, 0.95, C('#cdbd98'), 0, y + 0.35, 0);               // piedistallo
        f.box(1.1, 0.12, 1.1, stoneC, 0, y + 1.55, 0);                        // cornice
        f.box(0.55, 0.4, 0.02, C('#8d7c5e'), 0, y + 0.75, 0.48);              // iscrizione
        const yb = y + 1.67;
        f.add(new THREE.CylinderGeometry(0.2, 0.36, 1.3, 8), bronze, 0, yb + 0.65, 0);     // veste lunga
        f.add(new THREE.CylinderGeometry(0.16, 0.31, 0.32, 8), bronze, 0, yb + 1.44, 0);   // mozzetta sulle spalle
        f.add(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6), bronze, 0, yb + 1.63, 0);    // collo
        f.add(new THREE.IcosahedronGeometry(0.13, 1), bronze, 0, yb + 1.78, 0.01);         // testa
        f.add(new THREE.SphereGeometry(0.1, 8, 3, 0, TAU, 0, Math.PI / 2), bronze, 0, yb + 1.84, -0.01);   // zucchetto
        f.add(new THREE.BoxGeometry(0.09, 0.4, 0.09).rotateX(-0.75), bronze, 0.22, yb + 1.5, 0.15);       // braccio alzato che benedice
        f.add(new THREE.BoxGeometry(0.06, 0.13, 0.04), bronze, 0.22, yb + 1.74, 0.31);
        f.add(new THREE.BoxGeometry(0.08, 0.36, 0.08).rotateX(-0.3), bronze, -0.2, yb + 1.2, 0.12);       // l'altro braccio
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {         // paletti e catene del recinto
          f.box(0.2, 0.7, 0.2, stoneC, a * 1.55, y - 0.05, b * 1.55);
        }
        for (const s of [-1, 1]) {
          f.box(3.1, 0.04, 0.04, iron, 0, y + 0.45, s * 1.55);
          f.box(0.04, 0.04, 3.1, iron, s * 1.55, y + 0.45, 0);
        }
      }
    }

    // 5. Piazza della Repubblica (Street View maggio 2025, dalla fontanina verso ovest-sud-ovest; l'aiuola non è
    //    in OSM: posizione dal satellite): aiuola rialzata col prato e due ulivi, cubi di pietra, fioriere tonde
    //    verdi, un lampione a palo a due bracci; lungo Via Libertà una fila di fioriere grigie con gli arbusti.
    {
      const c = spot([277, -4], 4.6, 3);
      if (c) {
        const tb = this.near(c), f = wallFrame(tb, c, [1, 0]), y = Terrain.heightAt(...c);
        f.box(7, 0.5, 6, curb, 0, y - 0.1, 0);
        f.box(6.7, 0.06, 5.7, lawn, 0, y + 0.4, 0);
        for (const [x, z, sd] of [[-1.4, 1.2, 3], [1.6, -1.1, 8]]) {          // gli ulivi: tronco storto, chioma a ciuffi argentati
          const r = rng(sd), t1 = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 6); t1.rotateZ(0.16);
          f.add(t1, trunk, x, y + 1.4, z);
          for (let k = 0; k < 6; k++) {
            const a = k * 2.4, d = k ? 1.1 + r() * 0.7 : 0, g = new THREE.IcosahedronGeometry(0.95 + r() * 0.4, 0);
            g.scale(1, 0.65, 1);
            f.add(g, olive[k % 3], x + Math.cos(a) * d, y + 3.1 + r() * 0.8 - d * 0.2, z + Math.sin(a) * d);
          }
          this.arredoCount.alberi++;
        }
        for (const [x, z] of [[4.6, -1.5], [4.6, 0.5], [5.6, 2.4], [3.2, 4.0]]) {   // cubi di pietra
          const e = c[0] + x, n = c[1] + z;
          if (this.net.conformerClearance(e, n) > 0.6 && !Buildings.occupied(e, n)) f.box(0.5, 0.5, 0.5, marble, x, Terrain.heightAt(e, n) - 0.02, z);
        }
        for (const [x, z] of [[-4.6, -2.8], [-4.4, 3.0]]) {                     // fioriere tonde verdi
          const e = c[0] + x, n = c[1] + z;
          if (this.net.conformerClearance(e, n) < 0.9 || Buildings.occupied(e, n)) continue;
          const yy = Terrain.heightAt(e, n);
          cyl(f, 0.5, 0.42, 0.55, C('#3f5a43'), x, yy, z, 10);
          const g = new THREE.IcosahedronGeometry(0.5, 0); g.scale(1, 0.7, 1); f.add(g, leaves[1], x, yy + 0.75, z);
        }
        this.lampPost([c[0] + 4.2, c[1] - 3.6], 2);
      }
      // fioriere grigie lungo Via Libertà (tratto a piedi), dal lato con più posto
      const lib = this.net.edges.find((e) => e.name === 'Via Libertà');
      if (lib) {
        const S = lib.samples;
        for (let s = 4; s < Math.min(lib.length, 40); s += 4.5) {
          const i = Math.round(s / lib.step), k = i * 3, e = S[k], n = -S[k + 2];
          const k2 = Math.min(lib.count, i + 1) * 3, te = S[k2] - S[k], tn = -(S[k2 + 2] - S[k + 2]), l = Math.hypot(te, tn) || 1;
          for (const sd of [1, -1]) {
            const d = lib.width / 2 + 0.75, pe = e - tn / l * d * sd, pn = n + te / l * d * sd;
            if (this.net.conformerClearance(pe, pn) < 0.45 || Buildings.occupied(pe, pn)) continue;
            const f = wallFrame(this.near([pe, pn]), [pe, pn], [-tn / l * sd, te / l * sd]), yy = Terrain.heightAt(pe, pn);
            f.box(0.5, 0.5, 1.1, C('#9a9894'), 0, yy - 0.02, 0);
            const g = new THREE.IcosahedronGeometry(0.42, 0); g.scale(0.9, 0.75, 1.5); f.add(g, leaves[(i + 1) % 3], 0, yy + 0.75, 0);
            break;
          }
        }
      }
    }

    // 6. Via Fontana la Stella, in fondo verso il ponte (Street View ottobre 2025, civico 44): tre alberi
    //    sul marciapiede nord.
    for (const p0 of [[102, 338.5], [111, 339], [120, 338.5]]) {
      const p = spot(p0, 1.4, 2);
      if (!p) continue;
      this.tree(this.near(p), p[0], p[1], 6.5, 1.7, trunk, leaves, Math.round(p[0]));
      this.arredoCount.alberi++;
    }

    // 7. Via Vittorio Veneto (Street View ottobre 2025): lampioni a palo in ghisa nera, alternati sui due lati
    //    dove c'è posto, e paletti di pietra agli angoli degli incroci.
    const vv = this.net.edges.filter((e) => e.name === 'Via Vittorio Veneto');
    let side = 1;
    for (const edge of vv) {
      const S = edge.samples;
      for (let s = 8; s < edge.length - 6; s += 24) {
        const i = Math.round(s / edge.step), k = i * 3, e = S[k], n = -S[k + 2];
        const k2 = Math.min(edge.count, i + 1) * 3, te = S[k2] - S[k], tn = -(S[k2 + 2] - S[k + 2]), l = Math.hypot(te, tn) || 1;
        for (const sd of [side, -side]) {
          const d = edge.width / 2 + 0.5, pe = e - tn / l * d * sd, pn = n + te / l * d * sd;
          if (this.net.conformerClearance(pe, pn) < 0.35 || Buildings.occupied(pe, pn) || Buildings.occupied(pe - tn / l * 0.4 * sd, pn + te / l * 0.4 * sd)) continue;
          this.lampPost([pe, pn], 1, [tn / l * sd, -te / l * sd]);
          side = -sd;
          break;
        }
      }
    }
    const nodes = new Set(vv.flatMap((e) => [e.a, e.b]).filter((N) => N.edges.length >= 3));
    for (const N of nodes) {
      const dirs = N.edges.map((e) => { const h = this.net.headingOut(e, e.a === N ? 1 : -1); return Math.atan2(h.z, h.x); }).sort((a, b) => a - b);
      dirs.forEach((a, k) => {
        const b = k + 1 < dirs.length ? dirs[k + 1] : dirs[0] + TAU, m = (a + b) / 2, r = N.plaza + 0.9;
        const pe = N.e + Math.cos(m) * r, pn = N.n - Math.sin(m) * r;
        if (this.net.conformerClearance(pe, pn) > 0.3 && !Buildings.occupied(pe, pn) && b - a > 0.6) pal([pe, pn], 0.6);
      });
    }
  },

  /**
   * Blocco 4.13: quello che si è visto camminando lungo le vie (tabelle VIE_ALBERI e VIE_ARREDO). Tutto nello strato dei dettagli
   * dei riquadri, quindi nessuna draw call in più; niente sulla carreggiata (`free`) e niente nelle case.
   */
  vieDalVero() {
    const C = (h) => new THREE.Color(h), BUSSOLA = { nord: [0, 1], sud: [0, -1], est: [1, 0], ovest: [-1, 0] };
    const verdi = [C('#6f9a4a'), C('#7aa551'), C('#648e44')], rossi = [C('#74403e'), C('#7c4641'), C('#5f8440')], scuri = [C('#2f4a2c'), C('#37532f')];
    const corteccia = C('#4a3b2d'), ferro = C('#2c3a30'), testa = C('#8c8f8c'), legno = C('#7a5a3a'), vaso = C('#2d2c2b'), pianta = C('#4f6f35');
    this.vieCount = { cubo: 0, palla: 0, grande: 0, lampione2: 0, braccio: 0, palo: 0, panchina: 0, fioriera: 0, sospesa: 0, pastorale: 0 };

    /** I punti di una riga: su una linea, o lungo i tratti della via con quel nome, sul lato chiesto, ogni `passo` metri. */
    const punti = (riga, lato, scosta, gap = 0.8) => {
      const out = [], { passo } = riga, vicino = (e, n) => out.some((q) => Math.hypot(q.e - e, q.n - n) < passo * 0.7);
      const dentro = (e, n) => (!riga.est || (e >= riga.est[0] && e <= riga.est[1])) && (!riga.nord || (n >= riga.nord[0] && n <= riga.nord[1]));
      if (riga.linea) {
        const [A, B] = riga.linea, L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        for (let s = riga.fase ?? 0; s <= L; s += passo) out.push({ e: A[0] + (B[0] - A[0]) * s / L, n: A[1] + (B[1] - A[1]) * s / L, te: (B[0] - A[0]) / L, tn: (B[1] - A[1]) / L, se: 0, sn: 0 });
        return out.filter((q) => this.free(q.e, q.n, 0.8) && !(riga.escludi ?? []).some(([xe, xn, xr]) => Math.hypot(q.e - xe, q.n - xn) < xr));
      }
      const B = BUSSOLA[lato];
      for (const edge of this.net.edges.filter((x) => x.name === riga.via)) {
        const S = edge.samples;
        for (let s = passo / 2; s < edge.length; s += passo) {
          const i = Math.min(edge.count - 1, Math.round(s / edge.step)), k = i * 3, k2 = (i + 1) * 3;
          const te0 = S[k2] - S[k], tn0 = -(S[k2 + 2] - S[k + 2]), l = Math.hypot(te0, tn0) || 1, te = te0 / l, tn = tn0 / l;
          const sd = (-tn * B[0] + te * B[1]) >= 0 ? 1 : -1;
          for (const x of [scosta, scosta - 0.35]) {                                // se il marciapiede è stretto, un po' più vicino al bordo
            const d = edge.width / 2 + x, e = S[k] - tn * d * sd, n = -S[k + 2] + te * d * sd;
            if ((riga.escludi ?? []).some(([xe, xn, xr]) => Math.hypot(e - xe, n - xn) < xr)) break;
            if (!dentro(e, n) || vicino(e, n) || !this.free(e, n, gap) || Buildings.occupied(e - tn * 0.5 * sd, n + te * 0.5 * sd)) continue;
            out.push({ e, n, te, tn, se: -tn * sd, sn: te * sd });
            break;
          }
        }
      }
      return out;
    };

    for (const riga of VIE_ALBERI) {
      const tipo = riga.tipo, foglie = riga.colore === 'rosso' ? rossi : tipo === 'grande' ? scuri : verdi;
      punti(riga, riga.lato, riga.scosta ?? (tipo === 'cubo' ? 1.95 : 1.5)).forEach((q, k) => {
        const tb = this.near([q.e, q.n]), y = Terrain.heightAt(q.e, q.n), jit = hash2(Math.round(q.e * 3), Math.round(q.n * 3));
        const add = (g, c) => tb.addGeometry(g, c), rot = Math.atan2(q.tn, q.te);
        if (tipo === 'cubo') {
          // chioma a parallelepipedo: tocca le vicine, con la cima un po' più stretta; tronco scuro
          const sep = riga.interno || riga.separate, h = sep ? 3.4 + jit * 0.5 : 3.4 + jit * 0.3, w = riga.passo + (sep ? -0.4 : 0.3), c = foglie[(k + Math.floor(jit * 3)) % foglie.length];
          if (!riga.interno && [-w / 2, 0, w / 2].some((x) => this.net.conformerClearance(q.e + q.te * x, q.n + q.tn * x) < 1.9)) return;   // dove due vie si stringono non c'è posto
          add(new THREE.CylinderGeometry(0.24, 0.34, h, 6).translate(q.e, y + h / 2, -q.n), corteccia);
          // marciapiede rialzato sotto gli alberi e davanti alle case (foto del committente, SV mag 2025): una fascia di pietra
          // alta 0,2 m che corre lungo il filare dal lato dei portoni (sud per i filari su linea), con il bordo chiaro
          if (riga.marciapiede) {
            const sgn = q.sn !== 0 || q.se !== 0 ? 1 : (q.te >= 0 ? -1 : 1);
            const pe = q.se !== 0 || q.sn !== 0 ? q.se : q.tn * sgn, pn = q.se !== 0 || q.sn !== 0 ? q.sn : -q.te * sgn;
            const px = q.e + pe * 0.6, pz = q.n + pn * 0.6;
            add(new THREE.BoxGeometry(riga.passo + 0.05, 0.6, 3.2).rotateY(rot).translate(px, y - 0.1, -pz), C('#c7b48b'));
            add(new THREE.BoxGeometry(riga.passo + 0.05, 0.08, 0.22).rotateY(rot).translate(px - pe * 1.5, y + 0.2, -(pz - pn * 1.5)), C('#ddcfae'));
          }
          // sezione a otto lati appena stondata, estrusa lungo la via (una chioma sola con le vicine)
          add(new THREE.CylinderGeometry(1, 1, w, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).scale(1, 2.0, riga.interno || riga.separate ? 2.2 : 1.95).rotateY(rot).translate(q.e, y + h + 1.85, -q.n), c);
        } else if (tipo === 'palla') {
          // la chioma non sporge sulla carreggiata: se c'è poco posto è più piccola, e sotto 0,85 m di raggio non c'è l'albero
          const h = 2.3 + jit * 0.5, r = Math.min(1.35 + jit * 0.35, this.net.conformerClearance(q.e, q.n) - 0.2);
          if (r < 0.85) return;
          add(new THREE.CylinderGeometry(0.08, 0.12, h, 5).translate(q.e, y + h / 2, -q.n), corteccia);
          add(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.95, 1).translate(q.e, y + h + r * 0.55, -q.n), foglie[k % foglie.length]);
        } else {
          const h = 4.8 + jit * 0.8, r = 2.4 + jit * 0.5;
          add(new THREE.CylinderGeometry(0.15, 0.24, h, 5).translate(q.e, y + h / 2, -q.n), corteccia);
          add(new THREE.IcosahedronGeometry(r, 0).scale(1, 1.25, 1).translate(q.e, y + h + r * 0.75, -q.n), foglie[k % foglie.length]);
        }
        this.vieCount[tipo]++;
      });
    }

    for (const riga of VIE_ARREDO) {
      if (riga.tipo === 'sospesa') {
        // blocco 4.14: cavo teso da una casa all'altra e lampada in mezzo, a 6,3 m (il trattore è alto 3,45 m)
        const fatti = [];
        for (const edge of this.net.edges.filter((x) => x.name === riga.via)) {
          const S = edge.samples;
          for (let s = riga.passo / 2; s < edge.length; s += riga.passo) {
            const i = Math.min(edge.count - 1, Math.round(s / edge.step)), k = i * 3, k2 = (i + 1) * 3, e = S[k], n = -S[k + 2];
            if ((riga.est && (e < riga.est[0] || e > riga.est[1])) || (riga.nord && (n < riga.nord[0] || n > riga.nord[1]))) continue;
            if (fatti.some((q) => Math.hypot(q[0] - e, q[1] - n) < riga.passo * 0.6)) continue;
            fatti.push([e, n]);
            const rot = Math.atan2(-(S[k2 + 2] - S[k + 2]), S[k2] - S[k]), y = S[k + 1] + 6.3, tb = this.near([e, n]), L = edge.width + 2.4;
            tb.addGeometry(new THREE.BoxGeometry(0.04, 0.04, L).rotateY(rot).translate(e, y + 0.5, -n), ferro);
            tb.addGeometry(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 4).translate(e, y + 0.33, -n), ferro);
            tb.addGeometry(new THREE.CylinderGeometry(0.12, 0.34, 0.2, 6).translate(e, y + 0.1, -n), testa);
            tb.addGeometry(new THREE.CylinderGeometry(0.2, 0.14, 0.1, 6).translate(e, y - 0.04, -n), C('#f4e3b0'));
            this.vieCount.sospesa++;
          }
        }
        continue;
      }
      for (const lato of riga.lati) {
        for (const q of punti(riga, lato, 0.6, 0.4)) {
          const y = Terrain.heightAt(q.e, q.n), tb = this.near([q.e, q.n]), verso = [-q.se, -q.sn];                 // verso la via
          if (riga.tipo === 'lampione2') {
            const n0 = this.lanterns.length;
            this.lampPost([q.e, q.n], 2, verso, 5.6);
            for (let j = n0; j < this.lanterns.length; j++) this.lanterns[j].corso = true;
          } else if (riga.tipo === 'pastorale') {
            this.lampPost([q.e, q.n], 1, verso, 5);                                 // blocco 4.14: un braccio curvo con la campana
          } else if (riga.tipo === 'braccio' || riga.tipo === 'palo') {
            // palo alto e sottile, verde scuro, con la testa piatta: col braccio curvo sulla via o quasi senza braccio
            const f = wallFrame(tb, [q.e, q.n], verso), H = riga.tipo === 'braccio' ? 8 : 8.6, b = riga.tipo === 'braccio' ? 1.5 : 0.5;
            f.add(new THREE.CylinderGeometry(0.07, 0.12, H, 5), ferro, 0, y + H / 2, 0);
            f.add(new THREE.BoxGeometry(0.08, 0.08, b).rotateX(-0.35), ferro, 0, y + H + 0.18, b * 0.45);
            f.add(new THREE.BoxGeometry(0.22, 0.09, 0.62), testa, 0, y + H + 0.3, b * 0.95);
          } else if (riga.tipo === 'panchina') {
            const f = wallFrame(tb, [q.e, q.n], verso);
            for (const x of [-0.7, 0.7]) f.box(0.07, 0.45, 0.4, ferro, x, y, 0);
            f.box(1.7, 0.07, 0.45, legno, 0, y + 0.42, 0);
            f.box(1.7, 0.3, 0.05, legno, 0, y + 0.65, -0.2);
          } else {
            const f = wallFrame(tb, [q.e, q.n], verso);
            f.add(new THREE.CylinderGeometry(0.3, 0.21, 0.6, 6), vaso, 0, y + 0.3, 0);
            f.add(new THREE.IcosahedronGeometry(0.42, 0), pianta, 0, y + 0.92, 0);
          }
          this.vieCount[riga.tipo]++;
        }
      }
    }
    this.isolaPellicciari();
    this.piazzettaAgostino();
  },

  /** zona-villa · la piazzetta davanti a Sant'Agostino (tabella PIAZZETTA): suolo, lampioni, ulivi, transenne e dehors. */
  piazzettaAgostino() {
    // pennacchi chiari attorno all'arco di via Marconi, sotto il palazzo salmone (il volume dell'arco viene dai dati)
    {
      const M = [98.25, -103.51], n = [-0.026, -0.9997], f = wallFrame(this.near(M), M, n), R = 1.9;
      const sh = new THREE.Shape(), H = 1.4;   // arco ribassato: l'imposta sta a 3,9 m, fuori dalla sagoma dei mezzi
      sh.moveTo(R, 0); sh.lineTo(R, H); sh.lineTo(-R, H); sh.lineTo(-R, 0); sh.absellipse(0, 0, R, H, Math.PI, 0, true);
      f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 9 }), new THREE.Color('#e9e2d6'), 0, Terrain.heightAt(M[0], M[1] - 1) + 3.9, -0.06);
    }
    const C = (h) => new THREE.Color(h), P = PIAZZETTA, ferro = C('#34383a'), pietra = C('#bdb6a6'), legno = C('#9a7a52'), tela = C('#ece7dc');
    const alto = (e, n) => Terrain.heightAt(e, n);
    // il suolo: lastre da 1,5 m orientate come la strada, un filo sopra il selciato, mai sulla carreggiata né nelle case
    const [ue, un] = [0.89, 0.46], lato = 1.5, v = (u, w) => [u * ue - w * un, u * un + w * ue];
    for (const { pts, colori, fascia } of P.suolo) {
      const U = pts.map(([e, n]) => e * ue + n * un), W = pts.map(([e, n]) => -e * un + n * ue);
      for (let i = Math.floor(Math.min(...U) / lato); i * lato < Math.max(...U); i++) {
        for (let j = Math.floor(Math.min(...W) / lato); j * lato < Math.max(...W); j++) {
          const q = [v(i * lato, j * lato), v((i + 1) * lato, j * lato), v((i + 1) * lato, (j + 1) * lato), v(i * lato, (j + 1) * lato)];
          const [ce, cn] = v((i + 0.5) * lato, (j + 0.5) * lato);
          if (!Plane.contains(pts, ce, cn) || Buildings.occupied(ce, cn) || q.some(([e, n]) => Terrain.conformer.clearance(e, n) < 0.05)) continue;
          const riga = fascia && (((j % 4) + 4) % 4 === 0), jit = hash2(i, j);
          const c = riga ? C(fascia) : C(colori[Math.floor(jit * colori.length) % colori.length]);
          this.near([ce, cn]).quad(...q.map(([e, n]) => [e, alto(e, n) + 0.06, -n]), c, null, [0, 1, 0]);
        }
      }
    }
    // lampioni di ferro scuro col braccio curvo e la campana
    const H = 5.6, R = 0.45;
    for (const [e, n, dir] of P.lampioni) {
      if (!this.free(e, n, 0.3)) continue;
      const f = wallFrame(this.near([e, n]), [e, n], dir), y = alto(e, n);
      f.add(new THREE.CylinderGeometry(0.17, 0.23, 0.22, 7), ferro, 0, y + 0.11, 0);
      f.add(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 6), ferro, 0, y + 0.66, 0);
      f.add(new THREE.CylinderGeometry(0.055, 0.075, H - 1.1, 5), ferro, 0, y + 1.1 + (H - 1.1) / 2, 0);
      f.add(new THREE.TorusGeometry(R, 0.035, 4, 8, Math.PI).rotateY(-Math.PI / 2), ferro, 0, y + H, R);
      f.add(new THREE.ConeGeometry(0.27, 0.24, 7), ferro, 0, y + H - 0.12, R * 2);
      this.lanterns.push({ e: e + dir[0] * R * 2, n: n + dir[1] * R * 2, y: y + H - 0.42, ne: -dir[0], nn: -dir[1] });
    }
    // grandi vasi grigio scuro con l'ulivo e il verde al piede
    const vaso = C('#45474a'), tronco = C('#6e5c44'), chiaro = C('#8a9a70'), scuro = C('#6c7c58'), basso = C('#55703c');
    for (const [e, n] of P.ulivi) {
      if (!this.free(e, n, 0.8)) continue;
      const tb = this.near([e, n]), y = alto(e, n), add = (g, c, x, h, z) => tb.addGeometry(g.translate(e + x, y + h, -n + z), c);
      add(new THREE.CylinderGeometry(0.78, 0.54, 0.9, 9), vaso, 0, 0.45, 0);
      add(new THREE.CylinderGeometry(0.07, 0.11, 1.0, 5), tronco, 0, 1.35, 0);
      add(new THREE.IcosahedronGeometry(0.75, 0), chiaro, 0, 2.35, 0);
      add(new THREE.IcosahedronGeometry(0.52, 0), scuro, 0.45, 1.95, 0.14);
      add(new THREE.IcosahedronGeometry(0.5, 0), scuro, -0.42, 2.05, -0.2);
      for (const [x, z] of [[0.38, 0.3], [-0.42, 0.18], [0.05, -0.45]]) add(new THREE.IcosahedronGeometry(0.3, 0), basso, x, 1.0, z);
    }
    // transenne: pannelli pieni grigio scuro fra paletti col pomello
    const T = P.transenne.filter(([e, n]) => this.free(e, n, 0.3));
    T.forEach(([e, n], k) => {
      const tb = this.near([e, n]), y = alto(e, n);
      tb.addGeometry(new THREE.CylinderGeometry(0.05, 0.06, 1.08, 6).translate(e, y + 0.54, -n), ferro);
      tb.addGeometry(new THREE.IcosahedronGeometry(0.085, 0).translate(e, y + 1.14, -n), ferro);
      if (!k) return;
      const [a, b] = T[k - 1], L = Math.hypot(e - a, n - b);
      tb.addGeometry(new THREE.BoxGeometry(L - 0.14, 0.74, 0.05).rotateY(Math.atan2(n - b, e - a)).translate((a + e) / 2, (alto(a, b) + y) / 2 + 0.6, -(b + n) / 2), C('#4b4f55'));
    });
    // tavoli di legno con le due panche
    for (const [e, n, [te, tn]] of P.tavoli) {
      if (!this.free(e, n, 0.8)) continue;
      const f = wallFrame(this.near([e, n]), [e, n], [-tn, te]), y = alto(e, n);
      f.box(1.9, 0.07, 0.8, legno, 0, y + 0.72, 0);
      for (const z of [-0.68, 0.68]) f.box(1.9, 0.06, 0.28, legno, 0, y + 0.42, z);
      for (const x of [-0.75, 0.75]) { f.box(0.07, 0.72, 0.5, ferro, x, y, 0); for (const z of [-0.68, 0.68]) f.box(0.07, 0.42, 0.22, ferro, x, y, z); }
    }
    // ombrelloni chiusi
    for (const [e, n] of P.ombrelloni) {
      if (!this.free(e, n, 0.5)) continue;
      const tb = this.near([e, n]), y = alto(e, n), add = (g, c, h) => tb.addGeometry(g.translate(e, y + h, -n), c);
      add(new THREE.BoxGeometry(0.45, 0.12, 0.45), pietra, 0.06);
      add(new THREE.CylinderGeometry(0.035, 0.035, 2.7, 5), ferro, 1.35);
      add(new THREE.CylinderGeometry(0.09, 0.22, 1.35, 6), tela, 1.8);
      add(new THREE.ConeGeometry(0.09, 0.3, 6), tela, 2.62);
    }
    // cassette grigie con le piante
    for (const [e, n, [te, tn]] of P.fioriere) {
      if (!this.free(e, n, 0.5)) continue;
      const tb = this.near([e, n]), y = alto(e, n);
      tb.addGeometry(new THREE.BoxGeometry(1.2, 0.45, 0.45).rotateY(Math.atan2(tn, te)).translate(e, y + 0.23, -n), C('#6d7074'));
      for (const s of [-0.35, 0.05, 0.42]) tb.addGeometry(new THREE.IcosahedronGeometry(0.26, 0).translate(e + te * s, y + 0.6, -(n + tn * s)), basso);
    }
    // il dehors chiuso: pilastrini neri, vetri bassi e copertura di tela bianca con la mantovana
    const G = P.gazebo, gy = Math.max(...G.map(([e, n]) => alto(e, n)));
    if (G.every(([e, n]) => this.free(e, n, 0.4))) {
      G.forEach(([a, b], k) => {
        const [c, d] = G[(k + 1) % 4], L = Math.hypot(c - a, d - b), rot = Math.atan2(d - b, c - a), tb = this.near([a, b]);
        const lungo = (w, h, spess, color, yy) => tb.addGeometry(new THREE.BoxGeometry(w, h, spess).rotateY(rot).translate((a + c) / 2, gy + yy, -(b + d) / 2), color);
        for (const t of [0, 0.5]) tb.addGeometry(new THREE.BoxGeometry(0.09, 2.6, 0.09).translate(a + (c - a) * t, gy + 1.3, -(b + (d - b) * t)), ferro);
        lungo(L, 0.95, 0.04, C('#56606a'), 0.55);
        lungo(L, 0.07, 0.07, ferro, 1.07);
        lungo(L + 0.3, 0.38, 0.08, tela, 2.5);
      });
      const q = G.map(([e, n]) => [e, gy + 2.69, -n]), m = [(q[0][0] + q[2][0]) / 2, gy + 3.2, (q[0][2] + q[2][2]) / 2], tb = this.near(G[0]);
      for (let k = 0; k < 4; k++) tb.quad(q[(k + 1) % 4], q[k], m, m, tela, null, [0, 1, 0]);
    }
    // il telaio nero della pergola davanti al caffè del palazzo rosa
    const [A, B] = P.pergola, py = alto(...A);
    for (const [e, n] of P.pergola) if (this.free(e, n, 0.3)) this.near([e, n]).addGeometry(new THREE.BoxGeometry(0.1, 2.9, 0.1).translate(e, py + 1.45, -n), ferro);
    this.near(A).addGeometry(new THREE.BoxGeometry(Math.hypot(B[0] - A[0], B[1] - A[1]), 0.12, 0.1).rotateY(Math.atan2(B[1] - A[1], B[0] - A[0])).translate((A[0] + B[0]) / 2, py + 2.9, -(A[1] + B[1]) / 2), ferro);
  },

  /**
   * zona-villa · l'isola di Piazza Pellicciari dal vero (SV 33 P.za Pellicciari, mag 2025): vasi grigi tondi con arbusti
   * fioriti allineati al bordo nord, sotto le chiome; panchine di legno; all'estremo ovest un'aiuola rialzata con tre palme nane e una
   * scultura di pietra chiara a due gambe. Il punto della scultura è indicativo (visto da un solo panorama): non verificato.
   * Le bancarelle bianche del mercato sono temporanee: non si modellano.
   */
  isolaPellicciari() {
    const C = (h) => new THREE.Color(h), vaso = C('#8b8d90'), arbusto = C('#557a3a'), fiore = C('#c86a8a'), legno = C('#7a5a3a'), ferro = C('#2c3a30');
    const pietra = C('#ddd7ca'), bordo = C('#bdb6a6'), terra = C('#6b4f3a'), tronco = C('#7b6446'), foglia = C('#4d7a3a');
    const lungo = (A, B, passo, s0 = 0) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), out = [];
      for (let s = s0; s <= L; s += passo) out.push([A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L, (B[0] - A[0]) / L, (B[1] - A[1]) / L]);
      return out;
    };
    // vasi sul bordo nord (a 0,9 m dentro il contorno), uno ogni 3 m, qualcuno con i fiori
    lungo([117.3, -120.8], [157.2, -129.6], 3, 1.5).forEach(([e, n], k) => {
      if (!this.free(e, n, 0.5)) return;
      const tb = this.near([e, n]), y = Terrain.heightAt(e, n);
      tb.addGeometry(new THREE.CylinderGeometry(0.4, 0.3, 0.62, 8).translate(e, y + 0.31, -n), vaso);
      tb.addGeometry(new THREE.IcosahedronGeometry(0.42 + (k % 3) * 0.05, 0).translate(e, y + 0.8, -n), arbusto);
      if (k % 2) tb.addGeometry(new THREE.IcosahedronGeometry(0.17, 0).translate(e + 0.12, y + 1.12, -n), fiore);
    });
    // due panchine di legno rivolte a sud, tra i vasi e le chiome
    for (const [e, n, te, tn] of [[130.5, -124.2, 0.975, -0.225], [147, -128, 0.975, -0.225]]) {
      if (!this.free(e, n, 0.6)) continue;
      const f = wallFrame(this.near([e, n]), [e, n], [tn, -te]), y = Terrain.heightAt(e, n);
      for (const x of [-0.7, 0.7]) f.box(0.07, 0.45, 0.4, ferro, x, y, 0);
      f.box(1.7, 0.07, 0.45, legno, 0, y + 0.42, 0);
      f.box(1.7, 0.3, 0.05, legno, 0, y + 0.65, -0.2);
    }
    // aiuola rialzata con le palme e la scultura (punto indicativo)
    const [ae, an] = [134.2, -133.4], tb = this.near([ae, an]), y = Terrain.heightAt(ae, an), f = wallFrame(tb, [ae, an], [0.975, -0.225]);
    f.box(5.4, 0.42, 2.0, bordo, 0, y, 0);
    f.box(5.0, 0.2, 1.6, terra, 0, y + 0.3, 0);
    for (const s of [-1, 1]) {
      f.add(new THREE.BoxGeometry(0.35, 2.4, 0.3).rotateZ(-s * 0.2), pietra, s * 0.45, y + 1.5, 0);
    }
    f.box(1.5, 0.16, 0.34, pietra, 0, y + 2.55, 0);
    [[-2.0, 0.2, 2.2], [1.9, -0.3, 2.8], [2.3, 0.4, 1.9]].forEach(([x, z, h]) => {
      f.add(new THREE.CylinderGeometry(0.07, 0.11, h, 5), tronco, x, y + 0.4 + h / 2, z);
      for (let k = 0; k < 6; k++) {
        const a = (k * TAU) / 6;
        f.add(new THREE.BoxGeometry(0.1, 0.05, 1.2).rotateX(0.5).rotateY(a).translate(Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55), foglia, x, y + 0.4 + h, z);
      }
    });
  },

  /**
   * SAN MICHELE DELLE GROTTE (blocco N2; fonti e riferimenti visivi nel README). Oltre il cancello in fondo a
   * Calata Grotte San Michele la terrazza lastricata scende lungo la rupe: verso la gravina il parapetto di conci
   * di tufo con la copertina, curvo dove gira, coi faretti incassati nel muro; verso il prato un cordolo basso;
   * sotto il parapetto i cipressi (foto a 360° del 2016 e Commons). In fondo, nella rupe, il portico: una grotta
   * allargata coi grandi pilastri monolitici e il cancello di ferro; dentro la scala di tufo che sale verso la
   * chiesa (showcaves) e, dietro la grata, l'ossario coi teschi. Dalla fine della terrazza il ponticello ad arco
   * scavalca la testa del canalone, dove scende il filo d'acqua (Cascata). Tutto nello strato dei dettagli.
   */
  sanMichele() {
    const net = this.net, SM = SAN_MICHELE, C = (h) => new THREE.Color(h);
    const nodeAt = (p) => net.nodes.reduce((b, x) => (Math.hypot(x.e - p[0], x.n - p[1]) < Math.hypot(b.e - p[0], b.n - p[1]) ? x : b));
    const G = nodeAt(SM.gate), T = nodeAt(SM.end), span = net.edges.find((x) => x.span);
    if (!span || Math.hypot(G.e - SM.gate[0], G.n - SM.gate[1]) > 2 || Math.hypot(T.e - SM.end[0], T.n - SM.end[1]) > 2) return;
    // il percorso: dal cancello alla fine della terrazza (ricerca in ampiezza sui tratti a piedi), poi il ponticello
    const prev = new Map([[G, null]]), queue = [G];
    while (queue.length && !prev.has(T)) {
      const x = queue.shift();
      for (const ed of x.edges) {
        const y = ed.a === x ? ed.b : ed.a;
        if (ed.walk && !ed.turn && !ed.span && !prev.has(y)) { prev.set(y, { ed, from: x }); queue.push(y); }
      }
    }
    if (!prev.has(T)) return;
    const parts = [];
    for (let x = T; prev.get(x); x = prev.get(x).from) parts.unshift(prev.get(x));
    parts.push({ ed: span, from: span.a === T ? T : span.b });
    const P = [];
    for (const { ed, from } of parts) {
      const S = ed.samples, fw = ed.a === from;
      for (let i = 0; i <= ed.count; i++) {
        if (P.length && i === 0) continue;
        const k = (fw ? i : ed.count - i) * 3;
        P.push({ e: S[k], n: -S[k + 2], y: S[k + 1], bridge: ed.span && i > 0 });
      }
    }
    let uT = 0;
    P.forEach((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.e - a.e, b.n - a.n) || 1;
      p.te = (b.e - a.e) / l; p.tn = (b.n - a.n) / l;
      p.oe = p.tn; p.on = -p.te;                                          // a destra, verso la gravina
      p.u = i ? P[i - 1].u + Math.hypot(p.e - P[i - 1].e, p.n - P[i - 1].n) : 0;
      if (!p.bridge) uT = p.u;
    });
    const lift = CONFIG.city.roadLift, half = (u) => (u < uT - 1 ? 2.2 : u > uT + 2.5 ? 1.25 : lerp(2.2, 1.25, (u - uT + 1) / 3.5));
    // libero dalle altre vie (la Calata San Giovanni Battista che si innesta, la Calata al cancello, la goccia in fondo)
    const own = new Set(parts.map((p) => p.ed)), far = span.a === T ? span.b : span.a, uEnd = P[P.length - 1].u;
    const clear = (e, n, m) => { const c = net.closestSample(e, n, (x) => x.bridge || own.has(x) || (x.turn && far.edges.includes(x) && m > 1)); return !c || c.d - c.edge.width / 2 > m; };
    const at = (p, o, y) => [p.e + p.oe * o, y, -(p.n + p.on * o)];
    const stone = C('#ddd0b0'), cap = C('#ece3cc'), kerb = C('#cdbf9c'), lamp = C('#3c3833'), iron = C('#2b2723');
    const brown = C('#6b3a22'), pale = C('#e7dfcb'), dark = C('#3d3127'), floor = C('#8c7a60');
    const wallInfo = (u0, u1, ga, gb) => [SURF.OLD, ga, ga + 1, u0, SURF.OLD, gb, gb + 1, u1, SURF.OLD, gb, gb + 1, u1, SURF.OLD, ga, ga + 1, u0];
    // stazioni ogni ~1,6 m (più fitte sul ponticello e dove la terrazza gira)
    const st = P.filter((p, i) => i === 0 || i === P.length - 1 || p.bridge || Math.abs(p.u - uT) < 0.01 || i % 2 === 0);

    // 1. lastricato ai lati del nastro della via, fino alla fine della terrazza; e lo slargo davanti al portico
    for (let i = 0; i + 1 < st.length; i++) {
      const A = st[i], B = st[i + 1];
      if (A.u < 2.5 || B.u > uT + 0.01) continue;
      const tb = this.near([A.e, A.n]);
      for (const [o0, o1] of [[1.15, half(A.u)], [-1.15, -2.1]]) {
        const ya = A.y + lift + 0.01, yb = B.y + lift + 0.01, h = 2.2;
        tb.quad(at(A, o0, ya), at(B, o0, yb), at(B, o1, yb), at(A, o1, ya), stone,
          [SURF.PAVE, o0, h, A.u, SURF.PAVE, o0, h, B.u, SURF.PAVE, o1, h, B.u, SURF.PAVE, o1, h, A.u], [0, 1, 0]);
      }
    }
    const pT = st.find((p) => Math.abs(p.u - uT) < 0.01), pB = st.find((p) => p.u > uT + 3.5) ?? st[st.length - 1], yF = pT.y + lift + 0.012;
    const side2 = (p, o) => [p.e + p.oe * o, p.n + p.on * o];
    const court = [side2(pT, -2.1), SM.at(-3.4, 0.4), SM.at(3.9, 0.4), side2(pB, -1.15), side2(pT, -1.15)];
    {
      const tb = this.near(SM.end), V = court.map(([e, n]) => [e, yF, -n]);
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(court.map(([e, n]) => new THREE.Vector2(e, n)), [])) tb.tri(V[a], V[b], V[c], stone, [SURF.PAVE, 0, -2.2, 0], [0, 1, 0]);
    }

    // 2. parapetto verso la gravina (terrazza e ponticello, a destra) e cordolo verso il prato (a sinistra);
    //    sul ponticello anche il parapetto a sinistra. Muri a conci con la copertina; sul ponticello l'arco.
    const ground = st.map((p) => Terrain.heightAt(p.e, p.n));
    const bridge = st.filter((p) => p.bridge || Math.abs(p.u - uT) < 0.01);
    let lo = Infinity, uc = uT;
    for (const p of bridge) { const g = Terrain.heightAt(p.e, p.n); if (g < lo) { lo = g; uc = p.u; } }
    const deck = pT.y, deep = bridge.filter((p) => Terrain.heightAt(p.e, p.n) < deck - 1.4);
    const u1 = deep.length ? Math.min(...deep.map((p) => p.u)) - 0.6 : uc, u2 = deep.length ? Math.max(...deep.map((p) => p.u)) + 0.6 : uc;
    const spring = Math.max(lo + 0.3, deck - 4.6), apex = deck - 0.75, mid = (u1 + u2) / 2, hw = Math.max(0.5, (u2 - u1) / 2);
    const soffit = (u) => (u < u1 || u > u2 ? -Infinity : spring + (apex - spring) * Math.sqrt(Math.max(0, 1 - ((u - mid) / hw) ** 2)));
    const wall = (side, from, to, oIn, oOut, h, faretti) => {
      for (let i = 0; i + 1 < st.length; i++) {
        const A = st[i], B = st[i + 1];
        if (A.u < from || B.u > to + 0.01) continue;
        const tb = this.near([A.e, A.n]), s = side;
        const iA = s * oIn(A.u), iB = s * oIn(B.u), oA = s * oOut(A.u), oB = s * oOut(B.u);
        const mo = (iA + oA) / 2;
        if ([0, 0.5, 1].some((k) => !clear(lerp(A.e + A.oe * mo, B.e + B.oe * mo, k), lerp(A.n + A.on * mo, B.n + B.on * mo, k), 0.45))) continue;
        const tA = A.y + h, tB = B.y + h;
        const bot = (p, o) => { const g = Terrain.heightAt(p.e + p.oe * o, p.n + p.on * o) - 0.4, a = soffit(p.u); return Math.min(p.y - 0.3, a > -Infinity ? Math.max(a, g) : g); };
        const bA = bot(A, oA), bB = bot(B, oB), out = [A.oe * s, 0, -A.on * s];
        tb.quad(at(A, iA, A.y - 0.2), at(B, iB, B.y - 0.2), at(B, iB, tB), at(A, iA, tA), stone, wallInfo(370 + A.u, 370 + B.u, tA, tB), [-out[0], 0, -out[2]]);
        tb.quad(at(A, oA, bA), at(B, oB, bB), at(B, oB, tB), at(A, oA, tA), stone, wallInfo(470 + A.u, 470 + B.u, tA, tB), out);
        const cA = tA + 0.12, cB = tB + 0.12, ci = (o) => o - s * 0.06, co = (o) => o + s * 0.06;
        tb.quad(at(A, ci(iA), cA), at(B, ci(iB), cB), at(B, co(oB), cB), at(A, co(oA), cA), cap, null, [0, 1, 0]);
        tb.quad(at(A, ci(iA), tA), at(B, ci(iB), tB), at(B, ci(iB), cB), at(A, ci(iA), cA), cap, null, [-out[0], 0, -out[2]]);
        tb.quad(at(A, co(oA), tA), at(B, co(oB), tB), at(B, co(oB), cB), at(A, co(oA), cA), cap, null, out);
        if (i === 0 || st[i - 1].u < from) tb.quad(at(A, ci(iA), bA), at(A, co(oA), bA), at(A, co(oA), cA), at(A, ci(iA), cA), stone, null, [-A.te, 0, A.tn]);
        if (i + 2 >= st.length || st[i + 2].u > to + 0.01) tb.quad(at(B, ci(iB), bB), at(B, co(oB), bB), at(B, co(oB), cB), at(B, ci(iB), cB), stone, null, [B.te, 0, -B.tn]);
        // faretti: le griglie rettangolari incassate nel muro, verso la terrazza
        if (faretti && Math.floor(A.u / 4.5) !== Math.floor(B.u / 4.5) && B.u < uT - 1) {
          const q = A, o = iA - s * 0.02, y = q.y + 0.18;
          tb.quad(at(q, o, y), at(q, o, y + 0.2), [q.e + q.oe * o + q.te * 0.4, y + 0.2, -(q.n + q.on * o + q.tn * 0.4)], [q.e + q.oe * o + q.te * 0.4, y, -(q.n + q.on * o + q.tn * 0.4)], lamp, null, [-out[0], 0, -out[2]]);
        }
      }
    };
    wall(1, 1.4, uEnd - 0.6, half, (u) => half(u) + (u > uT + 2.5 ? 0.38 : 0.45), 1.0, true);
    wall(-1, 3, uT - 3.6, () => 2.1, () => 2.35, 0.28, false);                       // cordolo verso il prato
    wall(-1, uT + 3.6, uEnd - 2.8, () => 1.25, () => 1.63, 1.0, false);               // ponticello, lato verso il portico (la goccia gira di qua)
    // l'intradosso dell'arco del ponticello
    for (let i = 0; i + 1 < st.length; i++) {
      const A = st[i], B = st[i + 1], sa = soffit(A.u), sb = soffit(B.u);
      if (sa === -Infinity || sb === -Infinity) continue;
      const tb = this.near([A.e, A.n]);
      tb.quad(at(A, -1.63, sa), at(A, 1.63, sa), at(B, 1.63, sb), at(B, -1.63, sb), C('#bfae8a'), null, [0, -1, 0]);
    }

    // 3. il cancello in fondo alla Calata: due pilastri e le ante aperte, il cartello marrone
    {
      // il cancello sta di traverso tra la Calata che arriva e la terrazza che parte (sulla bisettrice)
      const a = P[0], b = P[Math.min(3, P.length - 1)], cal = G.edges.find((x) => !own.has(x) && x.walk);
      const out = [b.e - a.e, b.n - a.n].map((v) => v / (Math.hypot(b.e - a.e, b.n - a.n) || 1));
      let inn = out;
      if (cal) { const S = cal.samples, k = (cal.a === G ? Math.min(3, cal.count) : cal.count - Math.min(3, cal.count)) * 3, l = Math.hypot(a.e - S[k], a.n + S[k + 2]) || 1; inn = [(a.e - S[k]) / l, (a.n + S[k + 2]) / l]; }
      const dn = [out[0] + inn[0], out[1] + inn[1]], dl = Math.hypot(...dn) || 1, d = [dn[0] / dl, dn[1] / dl], t = [-d[1], d[0]];
      const f = wallFrame(this.near(SM.gate), [a.e, a.n], d), y = a.y;
      const free = (x, m) => clear(a.e + t[0] * x, a.n + t[1] * x, m);
      for (const s of [-1, 1]) {
        let x = 1.75;
        while (x < 3.2 && !free(s * x, 0.35)) x += 0.15;
        if (x >= 3.2) continue;
        f.box(0.46, 2.2, 0.46, pale, s * x, y - 0.1, 0);
        f.box(0.58, 0.14, 0.58, cap, s * x, y + 2.1, 0);
        if (free(s * (x - 0.2), 0.3) && free(s * (x - 0.3) + 0.0, 0.3)) f.add(new THREE.BoxGeometry(0.04, 1.6, 1.3).rotateY(s * 0.35), iron, s * (x - 0.13), y + 0.95, 0.72);
      }
      if (free(2.9, 0.6)) {
        f.box(0.06, 1.35, 0.06, iron, 2.45, y, 0.2); f.box(0.06, 1.35, 0.06, iron, 3.3, y, 0.2);
        f.box(0.98, 0.66, 0.05, brown, 2.88, y + 1.1, 0.24);
        f.box(0.82, 0.3, 0.052, C('#e9dfc8'), 2.88, y + 1.2, 0.245);
      }
    }

    // 4. cipressi sotto il parapetto, verso la gravina; qualche leccio nel canalone
    const cypress = C('#2f472b'), cypress2 = C('#3a5532'), trunk = C('#5a4632'), holm = [C('#4a5a32'), C('#56663a')];
    let k = 0;
    for (const p of st) {
      if (p.u < 12 || p.u > uT - 4 || Math.floor(p.u / 5.5) === k) continue;
      k = Math.floor(p.u / 5.5);
      const o = 5.2 + hash2(k, 7) * 3, e = p.e + p.oe * o, n = p.n + p.on * o, y = Terrain.heightAt(e, n);
      if (y > p.y - 1.2) continue;
      const h = 8.5 + hash2(k, 3) * 3.5, tb = this.near([e, n]);
      tb.addGeometry(new THREE.CylinderGeometry(0.12, 0.18, 1.4, 5).translate(e, y + 0.6, -n), trunk);
      const g = new THREE.LatheGeometry([[0, 0], [0.62, 0.5], [0.88, h * 0.32], [0.62, h * 0.72], [0.14, h * 0.96], [0, h]].map(([r, z]) => new THREE.Vector2(r, z)), 6);
      tb.addGeometry(g.translate(e, y + 0.9, -n), k % 2 ? cypress : cypress2);
    }
    for (const [e, n, h] of [[-72, -168, 6.5], [-77, -176, 5.5], [-72, -178.5, 4.8], [-81, -164, 7]]) this.tree(this.near([e, n]), e, n, h, 2.3, trunk, holm, Math.round(e * n));

    // 5. la rupe col portico: due spalle, la massa dietro e la volta sopra l'apertura (Buildings.rockMass)
    const R = SM.rock, y0 = Terrain.heightAt(...SM.at(0, 1.5)), top = y0 + R.tops.back, W = (ring) => ring.map(([x, z]) => SM.at(x, z));
    const tbR = this.near(SM.portico);
    // la massa dietro e la spalla verso il ponticello scendono nel canalone (base più in basso); ogni massa è fatta di
    // strati che arretrano salendo, come le pareti di tufo, e il fronte del portico resta a piombo
    const crag = (ring, base, top, front) => {
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      const cuts = [base, y0 + (top - y0) * 0.5, y0 + (top - y0) * 0.8, top];
      for (let k = 0; k < 3; k++) {
        const f = 1 - k * 0.14, r = ring.map(([x, z]) => (front && z > -0.1 && k < 2 ? [x, z] : [cx + (x - cx) * f, cz + (z - cz) * f - k * 0.5]));
        Buildings.rockMass(tbR, W(r), cuts[k] - (k ? 0.25 : 0), cuts[k + 1]);
      }
    };
    for (const key of ['left', 'right', 'back']) crag(R[key], y0 - (key === 'left' ? 1.2 : 4.5), y0 + R.tops[key], key !== 'back');
    Buildings.rockMass(tbR, W(R.lintel), y0 + R.opening, y0 + R.tops.lintel);
    for (const [x, z, r, h] of R.boulders) {
      const key = z < -3.8 ? 'back' : 'lintel', b = Array.from({ length: 6 }, (_, k) => [x + Math.cos(k * 1.05 + x) * r * (0.75 + hash2(k, z * 7) * 0.4), z + Math.sin(k * 1.05 + x) * r * (0.75 + hash2(k, x * 5) * 0.4)]);
      Buildings.rockMass(tbR, W(b), y0 + R.tops[key] - 0.4, y0 + R.tops[key] + h);
    }
    for (const [x, z, r] of R.bushes) {
      const [e, n] = SM.at(x, z), key = z < -3.8 ? 'back' : x < -2.9 ? 'left' : x > 2.9 ? 'right' : 'lintel';
      tbR.addGeometry(new THREE.IcosahedronGeometry(r, 0).scale(1.2, 0.7, 1.1).translate(e, y0 + R.tops[key] + r * 0.35, -n), hash2(x, z) > 0.5 ? C('#5b6a36') : C('#6c7a40'));
    }
    const f = wallFrame(tbR, SM.portico, SM.facing);
    // dentro: fondo, soffitto e pareti in ombra, pavimento di terra battuta
    f.box(5.76, 0.04, 3.9, floor, 0, y0 - 0.02, -1.9);
    f.add(new THREE.PlaneGeometry(5.8, R.opening + 0.2), dark, 0, y0 + R.opening / 2, -3.76);
    f.add(new THREE.PlaneGeometry(5.8, 4.2).rotateX(Math.PI / 2), dark, 0, y0 + R.opening, -1.75);
    for (const s of [-1, 1]) f.add(new THREE.PlaneGeometry(4.2, R.opening + 0.2).rotateY(-s * Math.PI / 2), dark, s * 2.86, y0 + R.opening / 2, -1.75);
    // i pilastri monolitici, chiari, e la trave di roccia sopra
    for (const s of [-1, 1]) f.box(0.78, R.opening + 0.25, 0.78, pale, s * 1.2, y0 - 0.1, -0.15);
    f.box(6.1, 0.35, 0.55, C('#d8cdb2'), 0, y0 + R.opening - 0.05, 0.05);
    // il cancello di ferro dietro i pilastri
    for (let x = -2.78; x <= 2.79; x += 0.19) f.box(0.035, 2.55, 0.035, iron, x, y0, -1.15);
    for (const y of [0.12, 1.25, 2.5]) f.box(5.6, 0.06, 0.06, iron, 0, y0 + y, -1.15);
    // la scala di tufo che sale verso la chiesa, e il passaggio stretto in alto
    for (let s = 0; s < 6; s++) f.box(1.3, 0.2 * (s + 1), 0.32, C('#cdbd98'), 1.55, y0, -1.8 - s * 0.32);
    f.add(new THREE.PlaneGeometry(1.0, 2.0), C('#1f1812'), 1.55, y0 + 1.2 + 1.0, -3.74);
    // l'ossario: dietro la grata, nella campata sinistra, il mucchio di teschi e di ossa
    f.box(1.4, 0.55, 0.3, C('#cdbd98'), -2.05, y0, -1.55);
    for (let x = -2.7; x <= -1.39; x += 0.16) f.box(0.03, R.opening - 0.6, 0.03, iron, x, y0 + 0.55, -1.55);
    const bone = [C('#efe6cf'), C('#e2d6b8'), C('#d6c8a6')], rnd = rng(1799);
    for (let q = 0; q < 42; q++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()), x = -2.1 + Math.cos(a) * r * 0.7, z = -2.85 + Math.sin(a) * r * 0.75;
      const y = y0 + 0.08 + (1 - r * r) * 0.9 + rnd() * 0.08;
      f.add(new THREE.IcosahedronGeometry(0.1, 0).scale(1, 0.85, 1.15).rotateY(rnd() * TAU), bone[q % 3], x, y, z);
    }
    for (let q = 0; q < 8; q++) f.add(new THREE.BoxGeometry(0.42, 0.04, 0.04).rotateY(rnd() * TAU).rotateZ((rnd() - 0.5) * 0.6), bone[1], -2.1 + (rnd() - 0.5) * 1.1, y0 + 0.15 + rnd() * 0.5, -2.85 + (rnd() - 0.5) * 1.0);
    this.keepOut.push({ M: SM.portico, n: SM.facing, half: 4, top: top + 1 });
  },

  /**
   * IL DIRUPO DIETRO LA CATTEDRALE (lavoro-mappa, 08/12/2026; viste 3D di Google Earth del committente, solo come riferimento;
   * il terreno è `DirupoCattedrale`, sezione 4): la parete di tufo sotto il ciglio con il parapetto della terrazza panoramica,
   * il sagrato rialzato lungo la facciata ovest che a nord finisce col balconcino a sbalzo sul dirupo (su un pilastro di
   * conci), i muraglioni del giardino murato del palazzo della Cola Cola sul pendio della gravina, gli alberi della conca.
   * Parete, muraglioni e pilastro nello strato degli edifici (si vedono anche da lontano), il resto nei dettagli.
   */
  dirupoCattedrale() {
    const D = DirupoCattedrale, C = (h) => new THREE.Color(h);
    const tufo = [C('#c9b48a'), C('#bfa97e'), C('#d2bf96')], conci = C('#d8c7a0'), cornice = C('#e6d9b8'), tetto = C('#cdbd97');
    const big = (e, n) => Tiles.builderAt(e, n, 'edifici');
    const seg = (A, B, step, fn) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / step)), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let j = 0; j < k; j++) fn(lerp(A[0], B[0], (j + 0.5) / k), lerp(A[1], B[1], (j + 0.5) / k), L / k, u, [u[1], -u[0]], j);
    };
    this.dirupo = { parete: 0, muri: 0, alberi: 0 };
    // una casa vera blocca la parete; il rudere 81 (sagoma grande quanto la conca) no
    const casa = (e, n) => Buildings.roofs.some((r) => !r.rudere && Plane.contains(r.pts, e, n));

    // 1. la parete di tufo sotto il ciglio (dove il salto supera 8 m) e il parapetto della terrazza panoramica
    for (let i = 0; i + 1 < D.CIGLIO.length; i++) {
      seg(D.CIGLIO[i], D.CIGLIO[i + 1], 2.2, (e, n, L, u, out, j) => {
        const H = D.depthAt(e);
        if (H < 8 || e < -36 || casa(e, n)) return;                          // a ovest il salto lo fanno i muraglioni del giardino
        // un blocco spesso quanto il salto della maglia del terreno (4,6 m): la faccia verso la conca è verticale, a strati di
        // tufo alti 3,2 m (alla stessa quota lungo tutta la parete) che sporgono e rientrano di poco, come le pareti della gravina
        const K = Buildings.cappellone;
        const w = 4.6, lo = D.TOP - H * 0.64 - 1.2;
        // davanti alla cappella la roccia si ferma 3,5 m più in basso: il corpo ottagonale scende sullo sperone (viste di Earth)
        const cap = K && Math.hypot(e - out[0] * w / 2 - K.c[0], n - out[1] * w / 2 - K.c[1]) < K.A + w + 0.4;
        const yTop = cap ? D.TOP - 3.5 : D.TOP + 0.12;
        for (let y = lo, b = Math.floor(lo / 3.2); y < yTop - 0.02; b++) {
          const y1 = Math.min(yTop, (b + 1) * 3.2), jut = (hash2(b, i * 31 + j) - 0.5) * 0.5, ww = w + jut;
          const oe = e - out[0] * ww / 2, on = n - out[1] * ww / 2;
          big(oe, on).box(oe, on, y, L + 0.12, y1 - y, ww, u, tufo[((b % 3) + 3) % 3]);
          y = y1;
        }
        this.dirupo.parete++;
        // il parapetto sta sul ciglio; dove il vicolo v1329 corre lungo la terrazza si sposta sul blocco di tufo, fuori dalla via
        let k = 0.3;
        while (k > -1.8 && Terrain.conformer.clearance(e + out[0] * k, n + out[1] * k) < 0.55) k -= 0.3;
        if (e > -31 && e < -3 && k > -1.8 && !casa(e, n)) {
          this.near([e, n]).box(e + out[0] * k, n + out[1] * k, D.TOP - 0.1, L + 0.05, 0.95, 0.45, u, conci);
          this.near([e, n]).box(e + out[0] * k, n + out[1] * k, D.TOP + 0.85, L + 0.12, 0.1, 0.6, u, cornice);
        }
      });
    }

    // 2. il sagrato lungo la facciata ovest e, a nord, il balconcino sul dirupo
    const cat = DATA.building('Cattedrale');
    if (cat) {
      const outer = DATA.pairs(cat[3][0]);
      // la facciata ovest: il lato più lungo che guarda a ovest
      let W = null;
      for (let i = 0; i < outer.length; i++) {
        const P = outer[i], Q = outer[(i + 1) % outer.length], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        const mid = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
        if (L > 12 && mid[0] < Plane.centroid(outer)[0] - 15 && (!W || L > W.L)) W = { P, Q, L };
      }
      if (W) {
        let { P, Q, L } = W;
        if (P[1] > Q[1]) [P, Q] = [Q, P];                                  // da sud a nord
        const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], o = [-t[1], t[0]];   // o: verso ovest (fuori dalla facciata)
        const ow = o[0] < 0 ? o : [-o[0], -o[1]];
        const y0 = Terrain.heightAt(P[0] + ow[0] * 4, P[1] + ow[1] * 4), top = y0 + 0.85, wid = 2.6;
        // fin dove arriva a nord: fino al ciglio, poi 2,2 m a sbalzo
        let sEnd = L;
        for (let s = L; s < L + 30; s += 0.5) {
          const e = P[0] + t[0] * s + ow[0] * wid / 2, n = P[1] + t[1] * s + ow[1] * wid / 2;
          sEnd = s;
          if (D.floor(e, n)) break;
        }
        const sBal = sEnd + 2.2;
        for (let s = 0.4; s < sBal; s += 2) {
          const s1 = Math.min(sBal, s + 2), sm = (s + s1) / 2, e = P[0] + t[0] * sm + ow[0] * wid / 2, n = P[1] + t[1] * sm + ow[1] * wid / 2;
          const over = sm > sEnd;
          if (!over && !this.free(e, n, 0.3) && !Buildings.occupied(e - ow[0] * wid / 2, n - ow[1] * wid / 2)) continue;
          const g = Terrain.heightAt(e, n);
          this.near([e, n]).box(e, n, over ? top - 0.45 : Math.min(g, y0) - 0.3, s1 - s + 0.03, over ? 0.45 : top - Math.min(g, y0) + 0.3, wid, t, conci);
          // parapetto sul lato esterno (con il varco dei gradini davanti al portale centrale), e in testa al balconcino
          const portal = Math.abs(sm - L / 2) < 2.2;
          const pe = e + ow[0] * (wid / 2 - 0.2), pn = n + ow[1] * (wid / 2 - 0.2);
          if (!portal) this.near([e, n]).box(pe, pn, top, s1 - s + 0.03, 1.0, 0.35, t, cornice);
          else this.near([e, n]).box(e + ow[0] * (wid / 2 + 0.6), n + ow[1] * (wid / 2 + 0.6), y0 - 0.3, s1 - s, 0.75, 1.2, t, conci);   // gradini
          if (over) this.near([e, n]).box(e - ow[0] * (wid / 2 - 0.2), n - ow[1] * (wid / 2 - 0.2), top, s1 - s + 0.03, 1.0, 0.35, t, cornice);
        }
        // testata del balconcino, mensole e pilastro di conci fino in fondo al dirupo
        const be = P[0] + t[0] * sBal + ow[0] * wid / 2, bn = P[1] + t[1] * sBal + ow[1] * wid / 2;
        this.near([be, bn]).box(be, bn, top, wid, 1.0, 0.35, o, cornice);
        const me = P[0] + t[0] * (sEnd + 0.9) + ow[0] * wid / 2, mn = P[1] + t[1] * (sEnd + 0.9) + ow[1] * wid / 2;
        const f = D.floor(me, mn), foot = (f ? f.y : y0 - 10) - 1;
        big(me, mn).box(me, mn, foot, 1.9, top - 0.45 - foot, wid - 0.6, t, conci);
        for (const k of [-0.8, 0.8]) this.near([me, mn]).box(me + ow[0] * k, mn + ow[1] * k, top - 1.3, 2.6, 0.85, 0.4, t, cornice);
      }
    }

    // 3. i muraglioni del giardino murato (non il lato contro il palazzo), alti dal pendio al terrapieno
    const G = D.GIARDINO, ccw = Plane.signedArea(G) > 0;
    for (let i = 1; i < G.length; i++) {
      const A = G[i], B = G[(i + 1) % G.length];
      seg(A, B, 2.5, (e, n, L, u, out0, j) => {
        const out = ccw ? out0 : [-out0[0], -out0[1]];
        const go = Terrain.heightAt(e + out[0] * 1.8, n + out[1] * 1.8);
        const lo = Math.min(go, D.GIARDINO_Y) - 2.5, hi = Math.max(D.GIARDINO_Y + 1.1, go + 0.9);
        const ce = e + out[0] * 0.5, cn = n + out[1] * 0.5;
        big(ce, cn).box(ce, cn, lo, L + 0.1, hi - lo, 1.2, u, j % 2 ? tufo[0] : tufo[2]);
        this.near([ce, cn]).box(ce, cn, hi, L + 0.15, 0.12, 1.4, u, tetto);
        this.dirupo.muri++;
      });
    }

    // 4. gli alberi della conca e del giardino (chiome basse: sotto la linea d'occhio dalla ringhiera verso il ponte)
    const S = Tiles.treeShapes(), rnd = rng(1631), green = [C('#3f5a2e'), C('#4d6a34'), C('#5a7838'), C('#465f30')], bark = C('#5b4a3a');
    const pts = [];
    for (let e = -30; e <= 52; e += 3.6) for (let n = 22; n <= 74; n += 3.6) {
      const pe = e + (rnd() - 0.5) * 2.4, pn = n + (rnd() - 0.5) * 2.4, f = D.floor(pe, pn);
      // su Earth il bosco fitto sta ai piedi della parete; più giù, tra i gusci delle case e il vicolo, solo qualche albero
      const guscio = (Buildings.gusci ?? []).some((P) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => Plane.contains(P, pe + a, pn + b)));
      if (f && f.d > 4.5 && f.H > 9 && !guscio && rnd() < (f.d < 13 ? 0.62 : 0.18)) pts.push([pe, pn]);
    }
    // fascia cespugliosa/alberata del vallone a nord-ovest del giardino (Earth 3D, 08/12/2026)
    for (let e = -76; e <= -46; e += 4.8) for (let n = 45; n <= 72; n += 4.8) {
      const pe = e + (rnd() - 0.5) * 3.0, pn = n + (rnd() - 0.5) * 3.0;
      if (rnd() < 0.55) pts.push([pe, pn]);
    }
    for (let k = 0; k < 14; k++) {
      const [a, b, c, d] = Plane.bbox(G), pe = lerp(a, b, rnd()), pn = lerp(c, d, rnd());
      if (D.inGiardino(pe, pn) && !D.inGiardino(pe, pn, -2.5)) continue;
      if (D.inGiardino(pe, pn)) pts.push([pe, pn]);
    }
    pts.forEach(([e, n], k) => {
      if (!this.free(e, n, 1.6)) return;
      const g = Terrain.heightAt(e, n), s = 0.75 + rnd() * 0.45, rot = rnd() * TAU, near = Tiles.builderAt(e, n, 'alberi');
      const far = k % 2 ? Tiles.builderAt(e, n, 'alberiLontani') : null;
      const top = Math.min(g + 4.6 * s, -3.5);
      Tiles.put(near, S.trunk, bark, e, g - 0.2, n, 1.1, Math.max(1, top - g - 2), 1.1, rot);
      Tiles.put(near, S.round, green[k % 4], e, top - 1.4 * s, n, 2.9 * s, 1.6 * s, 2.7 * s, rot);
      if (far) Tiles.put(far, S.round, green[k % 4], e, top - 1.4 * s, n, 2.9 * s, 1.6 * s, 2.7 * s, rot);
      this.dirupo.alberi++;
    });

    // 5. le 3 case mancanti in OSM ai piedi del giardino della Cola Cola, sul lato sud di Via Piaggio
    // (misurate su Google Earth 3D, 08/12/2026: 40°49'04.12"-04.26"N, 16°24'46.17"-47.66"E)
    const winCol = C('#261e18');
    const casePiaggio = [
      // [e, n, L, W, h, yaw, wallHex, roofHex, rise, nWin]
      [-19.6, 44.5, 11.8, 6.6, 6.8, 0.04, '#d8cbb0', '#9c5a42', 1.4, 4],   // casa a 2 piani col tetto a capanna
      [-31.2, 47.8, 9.0, 6.0, 6.0, -0.10, '#cfc2a8', '#96684f', 1.1, 3],   // casa/rudere adiacente a ovest
      [-47.8, 46.2, 7.2, 5.4, 4.0, 0.08, '#e6e0d3', '#b3a792', 0.9, 2],    // casetta bianca a 1 piano davanti al muraglione
    ];
    for (const [ce, cn, L, W, h, yaw, wHex, rHex, rise, nWin] of casePiaggio) {
      // controlla solo la distanza dalle strade (le due case a est stanno dentro il poligono del rudere b81)
      const clr = Terrain.conformer.clearance(ce, cn);
      if (clr != null && clr < Math.max(L, W) / 2 + 1) continue;
      const g = Terrain.heightAt(ce, cn), u = [Math.cos(yaw), Math.sin(yaw)], v = [-u[1], u[0]];
      const wCol = C(wHex), rCol = C(rHex), base = g - 2.2, top = g + h;
      big(ce, cn).box(ce, cn, base, L, top - base, W, u, wCol);
      // tetto a due falde (prisma triangolare low-poly)
      const hl = L / 2 + 0.15, hw = W / 2 + 0.15;
      const pt = (a, b, y) => [ce + u[0] * a + v[0] * b, y, -(cn + u[1] * a + v[1] * b)];
      const A = pt(-hl, -hw, top), B = pt(hl, -hw, top), C0 = pt(hl, hw, top), D0 = pt(-hl, hw, top);
      const R0 = pt(-hl, 0, top + rise), R1 = pt(hl, 0, top + rise);
      const tb = big(ce, cn);
      tb.quad(A, B, R1, R0, rCol); tb.quad(C0, D0, R0, R1, rCol);
      tb.tri(D0, A, R0, wCol); tb.tri(B, C0, R1, wCol);
      // finestre sul fronte nord (verso Via Piaggio)
      const nb = this.near([ce, cn]);
      for (let i = 0; i < nWin; i++) {
        const s = lerp(-L * 0.36, L * 0.36, nWin > 1 ? i / (nWin - 1) : 0.5);
        const fe = ce + u[0] * s + v[0] * (W / 2 + 0.04), fn = cn + u[1] * s + v[1] * (W / 2 + 0.04);
        if (h > 5) nb.box(fe, fn, top - 2.1, 0.95, 1.35, 0.12, u, winCol);
        nb.box(fe, fn, g + 1.0, 0.95, 1.3, 0.12, u, winCol);
      }
    }

    // 6. scarpata verde, cipressi e terrazzamenti sotto la passeggiata dal Belvedere Sulla Gravina al Ponte Acquedotto
    // (lavoro-mappa, 08/12/2026, Google Earth 3D: tappeto verde fitto sotto il Belvedere, cipressi e muretti verso il Ponte)
    const cypressCol = [C('#2b3f24'), C('#334a2a'), C('#273920')], dryWall = [C('#c4b89c'), C('#b6a98d')];
    const rndB = rng(2871);
    const ciglioE = (n) => lerp(-2, 24, clamp((n - 145) / (285 - 145), 0, 1));
    let bi = 0;
    for (let n = 138; n <= 280; n += 4.6) {
      const eRim = ciglioE(n);
      for (let d = 5.5; d <= 44; d += 5.0) {
        const pe = eRim - d + (rndB() - 0.5) * 3.0, pn = n + (rndB() - 0.5) * 3.0;
        const dense = pn < 210 ? 0.62 : 0.34;
        if (rndB() > dense || !this.free(pe, pn, 2.2)) continue;
        const g = Terrain.heightAt(pe, pn);
        // resta sempre sul pendio sotto la passeggiata e ben sotto la linea d'occhio Cattedrale-Ponte
        if (g > -6.5 || g < -35) continue;
        const near = Tiles.builderAt(pe, pn, 'alberi'), rot = rndB() * TAU;
        if (pn >= 202 && rndB() < 0.45) {
          // cipressi snelli verde scuro alti sul pendio verso il Ponte Acquedotto (foto 360° Belvedere 2017 + Earth)
          const ch = 8.5 + rndB() * 5.0;
          Tiles.put(near, S.trunk, bark, pe, g - 0.2, pn, 0.7, 1.4, 0.7, rot);
          Tiles.put(near, S.cypress ?? S.round, cypressCol[bi % 3], pe, g + ch * 0.48, pn, 1.35, ch, 1.35, rot);
          if (bi++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.cypress ?? S.round, cypressCol[bi % 3], pe, g + ch * 0.48, pn, 1.35, ch, 1.35, rot);
        } else {
          // macchia mediterranea e alberi fitti sotto il Belvedere Sulla Gravina
          const s = 0.72 + rndB() * 0.5;
          Tiles.put(near, S.trunk, bark, pe, g - 0.2, pn, 0.95, 1.8 * s, 0.95, rot);
          Tiles.put(near, S.round, green[bi % 4], pe, g + 2.1 * s, pn, 2.9 * s, 1.7 * s, 2.7 * s, rot);
          if (bi++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.round, green[bi % 4], pe, g + 2.1 * s, pn, 2.9 * s, 1.7 * s, 2.7 * s, rot);
        }
      }
    }
    // 3 filari di muretti a secco a terrazzamenti sul pendio centrale verso il Ponte (Earth: n = 222..262)
    for (const [dOff, n0, n1] of [[18, 224, 260], [26, 226, 258], [34, 230, 256]]) {
      for (let n = n0; n < n1; n += 3.2) {
        const pe = ciglioE(n) - dOff, pn = n + 1.6;
        if (!this.free(pe, pn, 1.5)) continue;
        const g = Terrain.heightAt(pe, pn);
        if (g > -9 || g < -34) continue;
        this.near([pe, pn]).box(pe, pn, g - 0.6, 3.1, 1.25, 0.55, [0.18, 0.98], dryWall[Math.round(n) % 2]);
      }
    }

    // 7. Belvedere «La Porticina (la purtedd)» (lavoro-mappa, 08/12/2026, dalle 4 foto 360° del committente @40.818796,16.4135444):
    //    piazzale lastricato continuo in pietra chiara (sostituisce visivamente la rotonda), ringhiera in ferro scuro su 4 pilastrini
    //    squadrati in pietra lungo il bordo ovest/sud-ovest, muretto in conci con copertina sagomata verso la discesa del Ponte,
    //    muro alto in conci a sud con la porticina grigia, due panche in blocco di pietra, tre paletti e scaletta esterna sul lato est.
    {
      const paveCol = C('#d8d0c0'), stoneP = C('#dfd7c5'), stoneCap = C('#ebe4d4');
      const ironDark = C('#27292c'), rust = C('#6e3a28'), greyDoor = C('#8b8d8e'), darkWood = C('#4a2d1d');
      const okClr = (e, n, m = 0.42) => this.net.conformerClearance(e, n) > m;
      const yPiazza = Math.max(Terrain.heightAt(3.0, 153.5), Terrain.heightAt(7.3, 150.0)) + CONFIG.road.lift + 0.08;
      // 7a. Pavimentazione continua in pietra chiara nello strato 'vie' (elimina la rotonda col buco in mezzo)
      const poly = [[-3.5, 148.2], [-3.8, 157.8], [4.6, 160.2], [9.6, 153.6], [8.6, 146.5], [2.2, 146.6]];
      const vieTb = Tiles.builderAt(3, 154, 'vie');
      const shape = new THREE.Shape(poly.map(([e, n]) => new THREE.Vector2(e, -n)));
      const pGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).toNonIndexed();
      // ShapeGeometry in XY ruotato di -90° su X porta (e, -n, 0) -> (e, 0, n): ribaltiamo Z per avere -n
      const posAttr = pGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i += 3) {
        const A = [posAttr.getX(i), yPiazza, -posAttr.getZ(i)];
        const B = [posAttr.getX(i + 1), yPiazza, -posAttr.getZ(i + 1)];
        const C0 = [posAttr.getX(i + 2), yPiazza, -posAttr.getZ(i + 2)];
        vieTb.tri(A, C0, B, paveCol, [SURF.PAVE, 0, -1, 0], [0, 1, 0]);
      }
      // zoccolo/bastione in conci sotto il bordo ovest e nord-ovest del piazzale (così poggia saldo sulla roccia)
      const rimEdges = [[poly[0], poly[1]], [poly[1], poly[2]]];
      for (const [A, B] of rimEdges) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
        const me = (A[0] + B[0]) / 2, mn = (A[1] + B[1]) / 2;
        const gOut = Terrain.heightAt(me - u[1] * 1.5, mn + u[0] * 1.5);
        big(me, mn).box(me, mn, Math.min(gOut, yPiazza - 3.5) - 1.5, L + 0.2, yPiazza - (Math.min(gOut, yPiazza - 3.5) - 1.5), 0.7, u, tufo[0]);
      }

      // 7b. Ringhiera in ferro scuro a sbarre verticali con 4 pilastrini in pietra (Foto 1, 2, 3) lungo il bordo ovest
      const pilPts = [[-3.3, 149.8], [-3.5, 152.5], [-3.65, 155.2], [-3.75, 157.8]];
      const nb = this.near([0, 154]);
      for (const [pe, pn] of pilPts) {
        if (!okClr(pe, pn, 0.3)) continue;
        nb.box(pe, pn, yPiazza - 0.15, 0.56, 1.25, 0.56, [1, 0], stoneP);
        nb.box(pe, pn, yPiazza + 1.1, 0.64, 0.1, 0.64, [1, 0], stoneCap);
      }
      for (let i = 0; i < pilPts.length - 1; i++) {
        const A = pilPts[i], B = pilPts[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], me = (A[0] + B[0]) / 2, mn = (A[1] + B[1]) / 2;
        if (!okClr(me, mn, 0.3)) continue;
        // cordolo basso + corrimano superiore e inferiore + sbarre verticali
        nb.box(me, mn, yPiazza - 0.05, L, 0.18, 0.28, u, stoneP);
        nb.box(me, mn, yPiazza + 1.02, L, 0.06, 0.07, u, ironDark);
        nb.box(me, mn, yPiazza + 0.18, L, 0.05, 0.06, u, ironDark);
        const bars = Math.max(4, Math.round(L / 0.28));
        for (let k = 1; k < bars; k++) {
          const be = lerp(A[0], B[0], k / bars), bn = lerp(A[1], B[1], k / bars);
          nb.box(be, bn, yPiazza + 0.18, 0.04, 0.85, 0.04, u, ironDark);
        }
      }

      // 7c. Muretto basso in conci di tufo con copertina sagomata a schiena d'asino lungo la discesa verso il Ponte (Foto 1)
      const wallRun = [[-3.75, 157.8], [4.6, 160.2], [10.6, 169.5]];
      for (let i = 0; i < wallRun.length - 1; i++) {
        const A = wallRun[i], B = wallRun[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], steps = Math.max(2, Math.round(L / 2.2));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps, me = lerp(A[0], B[0], t), mn = lerp(A[1], B[1], t);
          if (!okClr(me, mn, 0.45)) continue;
          const gy = i === 0 ? yPiazza : Terrain.heightAt(me, mn);
          nb.box(me, mn, gy - 0.5, L / steps + 0.08, 1.55, 0.52, u, k % 2 ? tufo[0] : stoneP);
          nb.box(me, mn, gy + 1.05, L / steps + 0.1, 0.16, 0.60, u, stoneCap);
        }
      }

      // 7d. Muro alto in conci di tufo sul lato sud con «La Porticina» grigia (Foto 3)
      const mA = [-3.4, 148.0], mB = [3.6, 145.6], mL = Math.hypot(mB[0] - mA[0], mB[1] - mA[1]);
      const mU = [(mB[0] - mA[0]) / mL, (mB[1] - mA[1]) / mL], mN = [-mU[1], mU[0]];
      const mE = (mA[0] + mB[0]) / 2, mN0 = (mA[1] + mB[1]) / 2;
      if (okClr(mE, mN0, 0.35)) {
        big(mE, mN0).box(mE, mN0, yPiazza - 1.2, mL, 3.8, 0.65, mU, tufo[1]);
        // la Porticina grigia incassata sul lato ovest del muro sud
        const pe = lerp(mA[0], mB[0], 0.28) + mN[0] * 0.34, pn = lerp(mA[1], mB[1], 0.28) + mN[1] * 0.34;
        nb.box(pe, pn, yPiazza, 1.15, 2.05, 0.1, mU, greyDoor);
      }

      // 7e. Due panche in blocco di pietra chiara (Foto 3) e 3 paletti/dissuasori all'imbocco est
      for (const [pe, pn, u] of [[-2.95, 151.6, [0.05, 1]], [1.2, 147.0, mU]]) {
        if (okClr(pe, pn, 0.35)) nb.box(pe, pn, yPiazza, 1.75, 0.46, 0.52, u, stoneCap);
      }
      for (const [pe, pn] of [[5.2, 146.4], [6.8, 146.2], [8.4, 146.0]]) {
        if (okClr(pe, pn, 0.4)) nb.box(pe, pn, yPiazza, 0.26, 0.72, 0.26, [1, 0], stoneP);
      }

      // 7f. Scaletta esterna in pietra con ringhiera in ferro ruggine e porta sul lato est del piazzale (Foto 1 e 4)
      const sE = 10.6, sN = 156.8;
      if (okClr(sE, sN, 0.5)) {
        for (let st = 0; st < 6; st++) nb.box(sE - 0.15 * st, sN + 0.35 * st, yPiazza, 1.1, 0.22 * (st + 1), 0.36, [1, 0], stoneP);
        nb.box(sE - 0.45, sN + 1.0, yPiazza + 0.7, 0.05, 0.95, 2.1, [1, 0], rust);
        nb.box(sE + 0.35, sN + 2.2, yPiazza + 1.3, 1.0, 2.0, 0.14, [1, 0], darkWood);
      }
    }
  },

  /**
   * IL RIONE FONDOVICO (blocco N2, dal satellite e dalle foto a 360°: solo riferimenti, le sagome sono di OSM).
   * La Piazzetta Fondovico (OSM w385177566, a prato) è fatta di quattro strisce di prato coi muretti bianchi e i
   * vialetti di mattoni tra l'una e l'altra; nella macchia del Fondovico (w385177569), sopra la parete di roccia,
   * gli orti a terrazze coi muretti a secco, cespugli e qualche albero; in fondo, sopra Via Leopardi, Hortus
   * (vedi hortus). Tutto nello strato dei dettagli.
   */
  fondovico() {
    const C = (h) => new THREE.Color(h), white = C('#e9e3d3'), brick = C('#b47a58'), dry = [C('#b8ac8f'), C('#a99d80'), C('#c2b699')];
    const area = (kind, p) => GEO.areas.map(([k, f]) => [k, DATA.pairs(f)]).find(([k, q]) => k === kind && Plane.contains(q, ...p))?.[1];
    /** Muretto da A a B ([est, nord]) che segue il terreno: pezzi da `step` m, alto `h` sul punto più alto, spesso `w`. */
    const wall = (A, B, h, w, color, step = 2.5, wobble = 0) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / step)), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let j = 0; j < k; j++) {
        const e = lerp(A[0], B[0], (j + 0.5) / k), n = lerp(A[1], B[1], (j + 0.5) / k);
        if (!this.free(e, n, 0.5)) continue;
        const ga = Terrain.heightAt(lerp(A[0], B[0], j / k), lerp(A[1], B[1], j / k)), gb = Terrain.heightAt(lerp(A[0], B[0], (j + 1) / k), lerp(A[1], B[1], (j + 1) / k));
        const lo = Math.min(ga, gb) - 0.3, hh = Math.max(ga, gb) + h - lo + (wobble ? (hash2(Math.round(e * 3), Math.round(n * 3)) - 0.5) * wobble : 0);
        this.near([e, n]).box(e, n, lo, L / k + 0.06, hh, w, u, Array.isArray(color) ? color[j % color.length] : color);
      }
    };

    // 1. Piazzetta Fondovico: quattro strisce tagliate nel prato OSM (la parte a ovest di est −11)
    const piazza = area('grass', [-18, -121]);
    if (piazza) {
      const bands = [[-37.4, -32.3], [-30.5, -25.4], [-23.6, -18.5], [-16.7, -11.2]];
      const clip = (a, b) => Plane.clipHalfPlane(Plane.clipHalfPlane(piazza, (p) => p[0] - a), (p) => b - p[0]);
      bands.forEach(([a, b], i) => {
        const ring = clip(a, b);
        if (ring.length < 3) return;
        for (let k = 0; k < ring.length; k++) wall(ring[k], ring[(k + 1) % ring.length], 0.4, 0.24, white, 2.5);
        if (i + 1 === bands.length) return;
        // il vialetto di mattoni fino alla striscia dopo: quadrilateri che seguono il terreno
        const path = clip(b, bands[i + 1][0]), bb = Plane.bbox(path);
        if (path.length < 3) return;
        const tb = this.near([(bb[0] + bb[1]) / 2, (bb[2] + bb[3]) / 2]);
        for (let n = bb[2]; n < bb[3] - 0.01; n += 2) {
          const n2 = Math.min(bb[3], n + 2), P = (e, m) => [e, Terrain.heightAt(e, m) + 0.05, -m];
          if (!Plane.contains(path, (bb[0] + bb[1]) / 2, (n + n2) / 2)) continue;
          tb.quad(P(bb[0], n), P(bb[1], n), P(bb[1], n2), P(bb[0], n2), brick, null, [0, 1, 0]);
        }
      });
    }

    // 2. la macchia del Fondovico sopra la parete: orti a terrazze coi muretti a secco lungo le curve di livello (a pezzi,
    //    con i varchi), cespugli e qualche albero. Lontano da vie, case e dal prato verde in basso.
    const macchia = area('meadow', [-16, -180]);
    if (macchia) {
      const bb = Plane.bbox(macchia), up = (e, n) => Ravine.locate(e, n).s > 36, Y = (e, n) => Terrain.sample(e, n).y;
      for (let L = PENDIO.low[1] + 7.5; L < -4; L += 1.7) {
        let run = [];
        const flush = () => {
          // pezzi da 5–12 m con varchi di 2–4 m
          for (let i = 0; i + 2 < run.length;) {
            const len = 3 + Math.floor(hash2(L * 7, i) * 4), gap = 1 + Math.floor(hash2(i, L * 3) * 2);
            const piece = run.slice(i, i + len);
            for (let k = 0; k + 1 < piece.length; k++) wall(piece[k], piece[k + 1], 0.6, 0.5, dry, 3, 0.3);
            i += len + gap;
          }
          run = [];
        };
        for (let n = bb[2]; n <= bb[3]; n += 2) {
          let hit = null;
          for (let e = bb[0], h0 = Y(e, n); e < bb[1]; e += 2) {
            const h1 = Y(e + 2, n);
            if (h0 < L && h1 >= L) { hit = [e + 2 * (L - h0) / (h1 - h0 || 1), n]; break; }
            h0 = h1;
          }
          if (hit && Plane.contains(macchia, ...hit) && up(...hit) && this.free(...hit, 1.2)) run.push(hit);
          else flush();
        }
        flush();
      }
      const bush = [C('#5d6b36'), C('#6e7a3f'), C('#4f5e2f')], crown = [C('#5f7038'), C('#6b7a3e')], trunk = C('#5c4a35'), rnd = rng(3011);
      const S = Tiles.treeShapes(), darkGreen = [C('#3d572d'), C('#4b6633'), C('#567337')];
      let ti = 0;
      for (let e = bb[0]; e < bb[1]; e += 5.5) {
        for (let n = bb[2]; n < bb[3]; n += 5.5) {
          const pe = e + rnd() * 4, pn = n + rnd() * 4, r = rnd();
          if (r > 0.55 || !Plane.contains(macchia, pe, pn) || !up(pe, pn) || !this.free(pe, pn, 1.8)) continue;
          const y = Terrain.heightAt(pe, pn), tb = this.near([pe, pn]);
          // lavoro-mappa (08/12/2026, Earth 3D): fascia più fitta di alberi nella macchia del Fondovito sopra la falesia
          if (r < 0.22) {
            const s = 0.75 + rnd() * 0.45, rot = rnd() * TAU, near = Tiles.builderAt(pe, pn, 'alberi');
            Tiles.put(near, S.trunk, trunk, pe, y - 0.2, pn, 1.0, 2.2 * s, 1.0, rot);
            Tiles.put(near, S.round, darkGreen[ti % 3], pe, y + 2.5 * s, pn, 2.8 * s, 1.8 * s, 2.6 * s, rot);
            if (ti++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.round, darkGreen[ti % 3], pe, y + 2.5 * s, pn, 2.8 * s, 1.8 * s, 2.6 * s, rot);
          } else tb.addGeometry(new THREE.IcosahedronGeometry(0.55 + rnd() * 0.6, 0).scale(1.25, 0.72, 1.1).translate(pe, y + 0.3, -pn), bush[Math.floor(rnd() * 3)]);
        }
      }
      // lavoro-mappa (08/12/2026, Earth 3D): macchia verde fitta sulla scarpata ovest sotto le case del Fondovito
      for (let e = -98; e <= -60; e += 5.2) for (let n = -135; n <= -42; n += 5.2) {
        const pe = e + (rnd() - 0.5) * 3.2, pn = n + (rnd() - 0.5) * 3.2;
        if (rnd() > 0.48 || !this.free(pe, pn, 2.2)) continue;
        const y = Terrain.heightAt(pe, pn);
        if (y > -12.5 || y < -36) continue;
        const s = 0.7 + rnd() * 0.5, rot = rnd() * TAU, near = Tiles.builderAt(pe, pn, 'alberi');
        Tiles.put(near, S.trunk, trunk, pe, y - 0.2, pn, 0.9, 1.9 * s, 0.9, rot);
        Tiles.put(near, S.round, darkGreen[ti % 3], pe, y + 2.2 * s, pn, 2.7 * s, 1.7 * s, 2.5 * s, rot);
        if (ti++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.round, darkGreen[ti % 3], pe, y + 2.2 * s, pn, 2.7 * s, 1.7 * s, 2.5 * s, rot);
      }
    }
    this.hortus();
  },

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

  /** Lampione a palo in ghisa nera (blocco N1): base, fusto, capitello e uno o due bracci con la lanterna accesa. */
  lampPost(p, arms = 1, dir = [1, 0], H = 4.3) {
    if (this.net.conformerClearance(...p) < 0.3 || Buildings.occupied(...p)) return;
    const { iron } = this.col, tb = this.near(p), f = wallFrame(tb, p, dir), y = Terrain.heightAt(...p);
    f.add(new THREE.CylinderGeometry(0.13, 0.17, 0.6, 6), iron, 0, y + 0.3, 0);
    f.add(new THREE.CylinderGeometry(0.055, 0.075, H - 0.6, 6), iron, 0, y + 0.6 + (H - 0.6) / 2, 0);
    f.add(new THREE.CylinderGeometry(0.1, 0.06, 0.18, 6), iron, 0, y + H, 0);
    const t = [-dir[1], dir[0]];
    for (const s of arms > 1 ? [-1, 1] : [1]) {
      const a = arms > 1 ? t : dir, ae = a[0] * s, an = a[1] * s;
      this.lanterns.push({ e: p[0] + ae * 0.6, n: p[1] + an * 0.6, y: y + H - 0.25, ne: -ae, nn: -an });
    }
    this.arredoCount.lampioni++;
  },

  /** Lanterne istanziate: staffa scura e vetro caldo, due sole draw call. */
  lanternMeshes() {
    const corsi = this.lanterns.filter((L) => L.corso);                    // blocco 4.12: i corsi a parte (la sfera di culling resta piccola)
    return [...this._lanternGroup(this.lanterns.filter((L) => !L.corso)), ...(corsi.length ? this._lanternGroup(corsi) : [])];
  },

  _lanternGroup(list) {
    const count = Math.max(1, list.length);
    const bracket = new THREE.BoxGeometry(0.07, 0.07, 0.62);
    bracket.translate(0, 0.32, -0.28);
    const lamp = new THREE.CylinderGeometry(0.2, 0.13, 0.42, 6);
    const mB = new THREE.InstancedMesh(bracket, new THREE.MeshStandardMaterial({ color: '#2b2723', flatShading: true, roughness: 0.6 }), count);
    const mL = new THREE.InstancedMesh(lamp, new THREE.MeshStandardMaterial({ color: '#ffe2a8', emissive: '#ffb347', emissiveIntensity: 1.4, flatShading: true }), count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((L, i) => {
      q.setFromAxisAngle(up, Math.atan2(-L.ne, L.nn));                     // staffa verso il muro
      m.compose(p.set(L.e, L.y, -L.n), q, s);
      mB.setMatrixAt(i, m);
      mL.setMatrixAt(i, m);
    });
    mB.count = mL.count = list.length;
    mB.name = 'staffe';
    mL.name = 'lanterne';
    return [mB, mL];
  },
};

export { Capotenda, Cascata, Corvi, Details, EARTH_EDIFICI, EARTH_FACCIATE, EARTH_QUOTE_TETTI, FACCIATE, HORTUS, Meninni, SAN_MICHELE, SCUOLE, Scacchi, Sportland, Villette, vieMuro };
