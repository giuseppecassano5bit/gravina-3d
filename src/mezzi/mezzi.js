// Sezione 7 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { TAU, clamp, lerp, smoothstep } from '../util.js';
import { Walker } from './pedone.js';
import { SUN_DIR } from '../scena.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 7. I MEZZI (dal blocco N6): Fiat Panda del 2013, Audi RS Q8, Ferrari Monza SP2,
 *    trattore John Deere 8R e, dal blocco M3, la mongolfiera.
 *    Realistici nello stile (blocco M3): carrozzerie per sezioni, abitacolo
 *    col guidatore, quote reali. Il muso punta verso +z e le ruote poggiano
 *    a y = 0. Sono interpretazioni senza loghi: i nomi sono marchi dei
 *    rispettivi proprietari.
 * ═══════════════════════════════════════════════════════════════════════ */

/**
 * I mezzi tra cui scegliere. Blocco 4.4: `top` è la velocità massima con l'acceleratore (km/h, decisa dal
 * committente) e `accel` l'accelerazione in m/s² [normale, a tavoletta: dallo 0–100 km/h vero, Monza SP2 2,9 s,
 * RS Q8 3,8 s, Panda 1.2 circa 14 s]. `pace` moltiplica le velocità di CONFIG.drive:
 * il trattore va piano, la Ferrari è la più svelta (sempre a passo da
 * centro storico). `icon`: sagoma di profilo per i menu (viewBox 64 × 32),
 * dal blocco M3 ricavata dalle sezioni della carrozzeria, in proporzione.
 */
const VEHICLES = [
  {
    id: 'panda', name: 'Fiat Panda', short: 'Panda', tag: '2013 · Terza serie “Squircle”', color: '#c4261d', pace: 0.95,
    top: 80, accel: [1.8, 2.4],
    icon: { body: 'M3 24.5V13.8l2.2-4.2 1.8-1.5 8.2-3.8h21.4l11.2 7.8 11.8 2.2 1.4 2.1v8h-4.3a6.2 6.2 0 0 0-12.3 0H21.4a6.2 6.2 0 0 0-12.3 0z', wheels: [[15.2, 24.8, 4.6], [49.2, 24.8, 4.6]] },
  },
  {
    id: 'rs6', name: 'Audi RS Q8', short: 'RS Q8', tag: 'SUV coupé · V8 biturbo 600 CV', color: '#282c32', pace: 1.1,
    top: 180, accel: [2.8, 7.5],
    icon: { body: 'M3 24v-9.5l2-3.8 6.5-4.2h19.2l12.8 6.5 14.5 1.8 3 3.2v6h-6.2a6.8 6.8 0 0 0-13.4 0H22.5a6.8 6.8 0 0 0-13.4 0z', wheels: [[15.8, 24, 5.5], [49.4, 24, 5.5]] },
  },
  {
    id: 'huracan', name: 'Ferrari Monza SP2', short: 'Monza SP2', tag: 'Barchetta biposto · V12 aspirato 810 CV', color: '#c81e24', pace: 1.25,
    top: 180, accel: [3.2, 9.5],
    icon: { body: 'M3 26v-6.2l3.2-2.1 4.5 1.5 5.5-2.2 4.2-3.2 5.5-.2 4.8 3.5 15.5 2.8 14.5 2.8 3.3 3.3v1h-7a5.5 5.5 0 0 0-10.8 0H21.2a5.5 5.5 0 0 0-10.8 0z', wheels: [[15.8, 26, 4.5], [49.5, 26, 4.5]] },
  },
  {
    id: 'deere', name: 'John Deere 8R', short: 'John Deere 8R', tag: 'Trattore da campo aperto coi contropesi', color: '#367c2b', pace: 0.62,
    top: 50, accel: [1.2, 1.6],
    icon: { body: 'M6 19.5v-3.5h7.5V3.5h18v9.5h19l5.5 2.5 5 1.5v6H55a9 9 0 0 0-17 0H24.5a13.5 13.5 0 0 0-26 0z', wheels: [[11.5, 19.5, 10.5], [46.5, 22.5, 7.5]] },
  },
  // Blocco M3: il quinto mezzo vola su un giro fisso (sezione 8b) e non segue le vie.
  {
    id: 'balloon', name: 'Mongolfiera', short: 'Mongolfiera', tag: 'Giro panoramico da Botromagno', color: '#b5552f', pace: 1, air: true,
    icon: { body: 'M32 1.5c-7.2 0-12.5 4.6-12.5 10.6 0 4.6 3.4 8.3 8.5 11.4h8c5.1-3.1 8.5-6.8 8.5-11.4C44.5 6.1 39.2 1.5 32 1.5zM28.6 24.6h6.8l-.5 1.2h-5.8zM28.8 26.8h6.4v4.4h-6.4z', wheels: [] },
  },
  // Mezzo aereo militare: Bell Boeing V-22 Osprey convertiplano VTOL con volo libero senza vincoli né percorsi preimpostati.
  {
    id: 'osprey', name: 'V-22 Osprey', short: 'Osprey', tag: 'Volo libero · Convertiplano VTOL', color: '#4a5056', pace: 1.8, air: true, freeFlight: true,
    top: 250, accel: [4.0, 10.0],
    icon: { body: 'M2 19.5l4.5-4 17.5-.8 11.2-2.7 11.8.8 12.5 3.5 3.5 2-4.5 2.8H26l-13.5 2.5-7.5-.8z M27 9h7.5v8.5H27z M14 4h34v2.5H14z M56 10h4v12h-4z', wheels: [] },
  },
];

/**
 * Officina dei mezzi (blocco M3: «realistici nello stile»). Ogni mezzo è fatto di poche mesh, con il
 * colore, il metallo, la ruvidità e il gruppo di luce sui vertici: le draw call restano poche.
 *  - carrozzeria, interni, luci e guidatore: una mesh, che si inclina col beccheggio e il rollio;
 *  - le quattro ruote: una mesh; rotolano e sterzano nel vertex shader (uniform uSpin e uSteer);
 *  - i vetri: trasparenti e un po' riflettenti, si vede l'abitacolo;
 *  - gli aloni finti delle luci: additivi, accesi dalle stesse uniform delle luci.
 * Fari, stop e frecce sono gruppi di vertici accesi da uniform (uHead, uBrake, uBlinkL, uBlinkR), non
 * materiali in più. La mappa d'ambiente al tramonto (setEnv) vale solo per i materiali dei mezzi.
 * Il muso punta verso +z, le ruote poggiano a y = 0, +x è il lato sinistro (guida a sinistra).
 */
const VehicleFactory = (() => {
  let ENV = null;
  const col = (hex) => new THREE.Color(hex);
  /** Finitura: colore, metallo, ruvidità, gruppo di luce (0 niente, 1 fari, 2 fanali e stop, 3–4 frecce sinistra e destra, 5 guidatore, 6 sempre acceso, 7 fiamma). */
  const fin = (hex, m = 0, r = 0.8, g = 0) => ({ c: col(hex), m, r, g });
  const F = {
    black: fin('#141518', 0.15, 0.5), matte: fin('#1c1d20', 0, 0.85), plastic: fin('#35363a', 0, 0.9), rubber: fin('#161618', 0, 0.95),
    tread: fin('#222225', 0, 1), interior: fin('#2b2725', 0, 0.9), seat: fin('#3d3632', 0, 0.85), dash: fin('#1f1e1f', 0.05, 0.7),
    chrome: fin('#e2e2e2', 1, 0.16), steel: fin('#a3a8ae', 0.65, 0.38), graphite: fin('#3a3e45', 0.75, 0.3), carbon: fin('#202228', 0.45, 0.4),
    plate: fin('#f2f2ee', 0, 0.55), plateBand: fin('#2a3d8f', 0, 0.6),
    head: fin('#fff4e0', 0.3, 0.12, 1), tail: fin('#9c0b07', 0.2, 0.25, 2), blinkL: fin('#ff9416', 0.2, 0.25, 3), blinkR: fin('#ff9416', 0.2, 0.25, 4),
    drl: fin('#f6f9ff', 0.2, 0.15, 6), beacon: fin('#ffa21a', 0.1, 0.3, 6),
    red: fin('#c81e1e', 0.3, 0.4), yellow: fin('#ffd21a', 0.2, 0.45), deereYellow: fin('#f5c400', 0.15, 0.5),
  };
  const V3 = (a) => new THREE.Vector3(...a);
  const M4 = (pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) => new THREE.Matrix4().compose(V3(pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V3(scl));

  /** Esaedro "a cuneo" (dal blocco 2c): una scatola con la faccia di sotto e quella di sopra indipendenti. */
  const H = (w, zr, zf, yr, yf = yr, cx = 0) => ({ w, zr, zf, yr, yf, cx });
  function hexa(bottom, top) {
    const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const f = p.getY(i) > 0 ? top : bottom, front = p.getZ(i) > 0;
      p.setXYZ(i, f.cx + Math.sign(p.getX(i)) * f.w, front ? f.yf : f.yr, front ? f.zf : f.zr);
    }
    return g;
  }

  /** Uniform delle luci, del guidatore e delle ruote: una serie per mezzo. */
  const uniforms = () => ({ uHead: { value: 1 }, uBrake: { value: 0 }, uBlinkL: { value: 0 }, uBlinkR: { value: 0 }, uDriver: { value: 1 }, uSpin: { value: new THREE.Vector2() }, uSteer: { value: 0 } });

  /** Materiale opaco dei mezzi: colore, metallo, ruvidità e luce dai vertici; ruote animate nel vertex shader. */
  function opaqueMaterial(U) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, envMap: ENV, envMapIntensity: 1.3 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec4 aMat; attribute vec4 aWheel;
uniform float uHead, uBrake, uBlinkL, uBlinkR, uDriver, uSteer; uniform vec2 uSpin;
varying vec2 vMR; varying float vGlow;
void main() {`).replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
vMR = aMat.xy;
float grp = aMat.z;
vGlow = grp < 0.5 ? 0.0 : grp < 1.5 ? uHead : grp < 2.5 ? 0.22 * uHead + 0.78 * uBrake : grp < 3.5 ? 1.5 * uBlinkL : grp < 4.5 ? 1.5 * uBlinkR : grp < 5.5 ? 0.0 : grp < 6.5 ? 1.0 : 2.2 * uHead;
if (grp > 4.5 && grp < 5.5 && uDriver < 0.5) transformed = vec3(0.0);   // il guidatore è sceso
if (grp > 6.5 && uHead < 0.05) transformed = vec3(0.0);                   // fiamma spenta
if (aWheel.w != 0.0) {
  vec3 c = aWheel.xyz, p = transformed - c;
  if (aWheel.w > 0.0) { float a = c.z > 0.0 ? uSpin.y : uSpin.x, cs = cos(a), sn = sin(a); p = vec3(p.x, p.y * cs - p.z * sn, p.y * sn + p.z * cs); }
  if (c.z > 0.0) { float cs = cos(uSteer), sn = sin(uSteer); p = vec3(p.x * cs + p.z * sn, p.y, -p.x * sn + p.z * cs); }
  transformed = c + p;
}`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec2 vMR; varying float vGlow;\nvoid main() {')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.y;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 2.6;');
    };
    m.customProgramCacheKey = () => 'mezzo-opaco';
    return m;
  }

  /** Aloni finti delle luci: quadrati incrociati con una sfumatura tonda, additivi, accesi dalle uniform. */
  function haloMaterial(U) {
    return new THREE.ShaderMaterial({
      uniforms: { uHead: U.uHead, uBrake: U.uBrake, uBlinkL: U.uBlinkL, uBlinkR: U.uBlinkR },
      vertexShader: `attribute vec3 aHalo; uniform float uHead, uBrake, uBlinkL, uBlinkR; varying vec3 vCol; varying vec2 vUv; varying float vGlow;
void main() {
  vCol = color; vUv = aHalo.xy; float g = aHalo.z;
  vGlow = g < 1.5 ? uHead : g < 2.5 ? uBrake : g < 3.5 ? uBlinkL : uBlinkR;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vGlow *= smoothstep(0.2, 0.65, abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))));   // di taglio si spegne
  gl_Position = vGlow < 0.01 ? vec4(0.0) : projectionMatrix * mv;
}`,
      fragmentShader: `varying vec3 vCol; varying vec2 vUv; varying float vGlow;
void main() { float a = max(0.0, 1.0 - length(vUv)); gl_FragColor = vec4(vCol * a * a * vGlow, 1.0); }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
  }

  /** Officina: raccoglie i triangoli (opachi, ruote, vetri, aloni) e alla fine fa le mesh. */
  class Shop {
    constructor(name) {
      this.name = name;
      this.o = { p: [], c: [], m: [], w: [] };       // carrozzeria e interni
      this.wh = { p: [], c: [], m: [], w: [] };      // ruote
      this.gl = [];                                  // vetri
      this.ha = { p: [], c: [], h: [], n: [] };      // aloni
      this.extra = [];                               // oggetti a parte (fumo del trattore)
    }

    /** Triangolo con la finitura `f`; `w` = [cx, cy, cz, ±1] per le ruote (+1 rotola, −1 sterza soltanto). */
    tri(a, b, c, f, w = null, T = this.o) {
      for (const v of [a, b, c]) {
        T.p.push(v[0], v[1], v[2]);
        T.c.push(f.c.r, f.c.g, f.c.b);
        T.m.push(f.m, f.r, f.g, 0);
        if (w) T.w.push(w[0], w[1], w[2], w[3]); else T.w.push(0, 0, 0, 0);
      }
    }

    quad(a, b, c, d, f, w, T) { this.tri(a, b, c, f, w, T); this.tri(a, c, d, f, w, T); }

    glassQuad(a, b, c, d) { this.gl.push(...a, ...b, ...c, ...a, ...c, ...d); }

    /** Una geometria di three.js, trasformata con `m` e colorata con `f` (oppure nei vetri, con `glass`). */
    geo(g, f, m = null, { wheel = null, glass = false, into = this.o } = {}) {
      const G = g.index ? g.toNonIndexed() : g;
      if (m) G.applyMatrix4(m);
      const P = G.attributes.position.array;
      for (let i = 0; i < P.length; i += 9) {
        const a = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3], P[i + 4], P[i + 5]], c = [P[i + 6], P[i + 7], P[i + 8]];
        if (glass) this.gl.push(...a, ...b, ...c); else this.tri(a, b, c, f, wheel, into);
      }
      return this;
    }

    box(w, h, d, f, pos, rot, opts) { return this.geo(new THREE.BoxGeometry(w, h, d), f, M4(pos, rot), opts); }
    hexa(bottom, top, f, opts) { return this.geo(hexa(bottom, top), f, null, opts); }
    /** Cilindro con l'asse lungo y (ruotarlo con `rot`). */
    cyl(rt, rb, h, n, f, pos, rot, opts) { return this.geo(new THREE.CylinderGeometry(rt, rb, h, n), f, M4(pos, rot), opts); }
    both(fn) { fn(1); fn(-1); return this; }

    /** Alone: tre quadrati incrociati (uno verso `dir`, due a ±55°) di lato 2·size, colore e gruppo di luce. */
    halo(pos, size, hex, group, dir = 1) {
      const c = col(hex);
      for (const a of [0, 0.95, -0.95]) {
        const cs = Math.cos(a), sn = Math.sin(a), ux = cs * size, uz = -sn * size;   // asse orizzontale del quadrato
        const P = (sx, sy) => [pos[0] + ux * sx, pos[1] + sy * size, pos[2] + uz * sx + dir * 0.02];
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
          this.ha.p.push(...P(sx, sy));
          this.ha.c.push(c.r, c.g, c.b);
          this.ha.h.push(sx, sy, group);
          this.ha.n.push(sn, 0, cs);
        }
      }
      return this;
    }

    /** Pozza di luce dei fari sulla strada: un ovale tenue davanti al muso. */
    pool(z, len, width, hex) {
      const c = col(hex);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        this.ha.p.push(sx * width / 2, 0.05, z + (sy + 1) / 2 * len);
        this.ha.c.push(c.r, c.g, c.b);
        this.ha.h.push(sx, sy, 1);
        this.ha.n.push(0, 1, 0);
      }
      return this;
    }

    /**
     * Carrozzeria per sezioni (loft). `keys`: sezioni chiave [z, mezza larghezza, cintura, cima, mezza
     * larghezza in cima], dalla coda al muso; in mezzo si interpola. Ogni sezione è un anello di 15 punti
     * (fondo, fiancata, spalla, finestrino, bordo del tetto, colmo). Attorno agli assi i passaruota: il
     * fondo sale ad arco (raggio della ruota più `gap`) e, con `flare`, i parafanghi si allargano.
     * Sopra la cintura: vetri laterali in `side` (tranne i montanti `pillars`), parabrezza e lunotto
     * in `glass`, nero in `dark`; il resto è vernice `paint`.
     */
    loft({ keys, sill, axles, gap, flare = 0, side, pillars = [], glass = [], dark = [], paint, pillar = F.black, under = F.matte }) {
      const at = (z) => {
        let i = 0;
        while (i < keys.length - 2 && z > keys[i + 1][0]) i++;
        const [z0, ...a] = keys[i], [z1, ...b] = keys[i + 1], t = clamp((z - z0) / (z1 - z0), 0, 1);
        return a.map((v, k) => lerp(v, b[k], t));
      };
      const zs = keys.map((k) => k[0]);
      for (const { z, r } of axles) {
        const R = r + gap;
        for (const u of [-1.02, -1, -0.87, -0.6, -0.3, 0, 0.3, 0.6, 0.87, 1, 1.02]) zs.push(z + u * R);
      }
      for (const [a, b] of [side, ...pillars, ...glass, ...dark]) zs.push(a, b);
      const Z = [...new Set(zs.map((z) => Math.round(clamp(z, keys[0][0], keys[keys.length - 1][0]) * 1000) / 1000))].sort((a, b) => a - b);
      const bottom = (z) => {
        let y = sill;
        for (const { z: za, r } of axles) { const R = r + gap, d = Math.abs(z - za); if (d <= R + 1e-3) y = Math.max(y, r + Math.sqrt(Math.max(0, R * R - d * d))); }
        return y;
      };
      const widen = (z) => { let f = 0; for (const { z: za, r } of axles) { const d = (z - za) / (r + gap + 0.3); if (Math.abs(d) < 1) f = Math.max(f, flare * (1 - d * d)); } return f; };
      const rings = Z.map((z) => {
        const [w0, belt, top, wt0] = at(z), w = w0 + widen(z), yb = bottom(z), wt = Math.min(wt0, w - 0.06);
        const crown = top - belt < 0.15 ? 0.025 : 0.03, t5 = Math.max(top - 0.045, belt + 0.012);
        const half = [[w - 0.07, yb], [w, yb + (belt - yb) * 0.4], [w, belt - 0.07], [w - 0.03, belt],
          [lerp(w - 0.03, wt, 0.6), Math.max(lerp(belt, top, 0.55), belt + 0.006)], [wt, t5], [wt - 0.07, top]];
        return [...half.map(([x, y]) => [x, y, z]), [0, top + crown, z], ...half.reverse().map(([x, y]) => [-x, y, z])];
      });
      const inR = (z, list) => list.some(([a, b]) => z > a && z < b);
      const band = [0, 0, 1, 2, 2, 3, 4, 4, 3, 2, 2, 1, 0, 0];   // fiancata, spalla, finestrino, bordo del tetto, colmo
      for (let s = 0; s + 1 < rings.length; s++) {
        const A = rings[s], B = rings[s + 1], zm = (Z[s] + Z[s + 1]) / 2;
        for (let k = 0; k < 14; k++) {
          const b = band[k], a0 = A[k], a1 = A[k + 1], b0 = B[k], b1 = B[k + 1];
          let f = paint, g = false;
          if (b === 2 && zm > side[0] && zm < side[1]) inR(zm, pillars) ? (f = pillar) : (g = true);
          if (b === 4 && inR(zm, glass)) g = true;
          if (b >= 3 && inR(zm, dark)) f = F.black;
          if (b === 3 && inR(zm, glass)) f = pillar;                 // montanti del parabrezza e del lunotto
          if (g) this.glassQuad(a0, b0, b1, a1); else this.quad(a0, b0, b1, a1, f);
        }
        this.quad(A[14], B[14], B[0], A[0], under);                  // fondo
      }
      // coda e muso: un ventaglio dal centro della sezione
      for (const R of [rings[0], rings[rings.length - 1]]) {
        const c = R.reduce((acc, p) => [acc[0] + p[0] / R.length, acc[1] + p[1] / R.length, acc[2] + p[2] / R.length], [0, 0, 0]);
        for (let k = 0; k < R.length; k++) this.tri(c, R[k], R[(k + 1) % R.length], paint);
      }
      return this;
    }

    /**
     * Ruota con la spalla della gomma e il cerchio del modello. Nel sistema della ruota l'asse è x e la
     * faccia esterna guarda +x; a destra (x < 0) si gira di mezzo giro. Stili: 'steel' (Panda, lamiera
     * con le asole), 'spokes' (RS6, dieci razze sottili), 'y' (Huracán, razze a Y), 'deere' (cerchio giallo).
     */
    wheel({ x, z, r, w, rimR, style, lugs = 0, caliper = null, n = 18 }) {
      const hw = w / 2, out = [], rim = rimR * r;
      const T = (g, f) => out.push([g.index ? g.toNonIndexed() : g, f]);
      // gomma: profilo girato attorno all'asse (battistrada, spalle arrotondate, fianchi fino al cerchio)
      const prof = [[-hw * 0.9, rim + 0.01], [-hw, (rim + r) / 2], [-hw * 0.9, r - 0.025], [-hw * 0.62, r], [hw * 0.62, r], [hw * 0.9, r - 0.025], [hw, (rim + r) / 2], [hw * 0.9, rim + 0.01]];
      const tire = [];
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
        const P = ([px, pr], a) => [px, pr * Math.cos(a), pr * Math.sin(a)];
        for (let j = 0; j + 1 < prof.length; j++) tire.push([P(prof[j], a0), P(prof[j + 1], a0), P(prof[j + 1], a1), P(prof[j], a1), j === 3 ? F.tread : F.rubber]);
      }
      // tasselli a spina di pesce (trattore)
      for (let k = 0; k < lugs; k++) for (const h of [-1, 1]) {
        const g = new THREE.BoxGeometry(w * 0.46, r * 0.09, r * 0.17);
        g.rotateY(h * 0.5); g.translate(h * w * 0.24, r * 1.0, 0); g.rotateX(((k + (h > 0 ? 0.5 : 0)) / lugs) * TAU);
        T(g, F.rubber);
      }
      const face = hw * 0.78;
      const ring = (r0, r1, x0, f, m = n) => {             // corona piatta tra i raggi r0 e r1, alla quota x0
        const g = new THREE.RingGeometry(r0, r1, m, 1); g.rotateY(Math.PI / 2); g.translate(x0, 0, 0); T(g, f);
      };
      const drum = (rr, x0, x1, f) => { const g = new THREE.CylinderGeometry(rr, rr, x1 - x0, n, 1, true); g.rotateZ(Math.PI / 2); g.translate((x0 + x1) / 2, 0, 0); T(g, f); };
      if (style === 'steel') {
        ring(rim * 0.98, rim * 1.05, face, F.steel);                            // bordo del cerchio
        const g = new THREE.CylinderGeometry(rim * 0.98, rim * 0.6, 0.04, n); g.rotateZ(-Math.PI / 2); g.translate(face - 0.03, 0, 0); T(g, F.steel);   // disco a scodella
        ring(0, rim * 0.6, face - 0.05, F.steel, 12);
        for (let k = 0; k < 4; k++) { const s = new THREE.BoxGeometry(0.012, rim * 0.16, rim * 0.28); s.translate(face - 0.045, rim * 0.72, 0); s.rotateX((k / 4) * TAU + 0.4); T(s, F.matte); }
        const cap = new THREE.CylinderGeometry(rim * 0.24, rim * 0.28, 0.03, 10); cap.rotateZ(-Math.PI / 2); cap.translate(face - 0.03, 0, 0); T(cap, F.black);
      } else {
        const metal = style === 'deere' ? F.deereYellow : F.graphite;
        ring(rim * 0.94, rim * 1.04, face, metal);                              // bordo
        drum(rim * 0.95, -hw * 0.7, face, F.matte);                              // canale del cerchio
        ring(0, rim * 0.95, style === 'deere' ? face - 0.04 : -hw * 0.35, style === 'deere' ? metal : F.matte, style === 'deere' ? n : 12);   // fondo scuro dietro le razze
        const spoke = (a, r0, r1, wid, tilt = 0) => {
          const s = new THREE.BoxGeometry(0.035, r1 - r0, wid); s.translate(face - 0.02, (r0 + r1) / 2, 0);
          if (tilt) s.rotateX(tilt);
          s.rotateX(a); T(s, metal);
        };
        if (style === 'spokes') for (let k = 0; k < 10; k++) spoke((k / 10) * TAU, rim * 0.22, rim * 0.96, rim * 0.09);
        if (style === 'y') for (let k = 0; k < 5; k++) {
          const a = (k / 5) * TAU;
          spoke(a, rim * 0.22, rim * 0.58, rim * 0.15);
          for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.035, rim * 0.44, rim * 0.08); g.translate(face - 0.02, rim * 0.22, 0); g.rotateX(s * 0.42); g.translate(0, rim * 0.56, 0); g.rotateX(a); T(g, metal); }
        }
        if (style === 'deere') for (let k = 0; k < 8; k++) { const b = new THREE.BoxGeometry(0.05, rim * 0.08, rim * 0.08); b.translate(face, rim * 0.62, 0); b.rotateX((k / 8) * TAU); T(b, metal); }
        const hub = new THREE.CylinderGeometry(rim * 0.2, rim * 0.24, 0.05, 10); hub.rotateZ(-Math.PI / 2); hub.translate(face - 0.01, 0, 0); T(hub, style === 'deere' ? F.black : F.graphite);
      }
      // nel sistema della ruota → sul mezzo
      const m = new THREE.Matrix4().makeTranslation(x, r, z);
      if (x < 0) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
      const tag = [x, r, z, 1], v = new THREE.Vector3(), tr = (p) => v.set(...p).applyMatrix4(m).toArray();
      for (const [a, b, c, d, f] of tire) this.quad(tr(a), tr(b), tr(c), tr(d), f, tag, this.wh);
      for (const [g, f] of out) this.geo(g, f, m, { wheel: tag, into: this.wh });
      if (caliper) {                                       // la pinza sterza ma non gira: si vede tra le razze
        const g = new THREE.BoxGeometry(0.05, rim * 0.5, rim * 0.42);
        g.translate(face - 0.09, rim * 0.42, -rim * 0.4);
        this.geo(g, caliper, m, { wheel: [x, r, z, -1], into: this.wh });
      }
      (this.wheelsAt ??= []).push({ z, r });
      return this;
    }

    /**
     * Abitacolo: sedili, cruscotto, volante e il guidatore seduto (la figurina del blocco G, gruppo 5:
     * sparisce quando si scende a piedi). `hip`: [x, y, z] dell'anca del guidatore.
     */
    cabin({ hip, dash, wheelAt, wheelTilt = 0.45, scale = 0.95, recline = 0, width, passenger = true, rear = null, seatFin = F.seat }) {
      const [hx, hy, hz] = hip;
      for (const sx of passenger ? [1, -1] : [1]) {
        const x = hx * sx;
        this.box(0.44, 0.12, 0.48, seatFin, [x, hy - 0.08, hz + 0.08]);                               // cuscino
        this.box(0.44, 0.62, 0.12, seatFin, [x, hy + 0.24, hz - 0.2], [-0.2 - recline, 0, 0]);        // schienale
        this.box(0.24, 0.16, 0.1, seatFin, [x, hy + 0.62, hz - 0.28 - recline * 0.5], [-0.15 - recline, 0, 0]);   // poggiatesta
      }
      if (rear) this.box(width * 1.7, 0.45, 0.42, seatFin, [0, hy + 0.1, rear]);                    // divanetto
      this.box(width * 2 - 0.1, dash[2] ?? 0.16, 0.34, F.dash, [0, dash[0], dash[1]]);                // cruscotto
      this.box(width * 2 - 0.2, 0.3, 0.06, F.interior, [0, hy, dash[1] + 0.1]);                       // parafiamma
      // volante con il piantone
      const [wx, wy, wz] = wheelAt;
      // la corona guarda il guidatore, inclinata di `wheelTilt` sull'orizzontale; il piantone va avanti e in basso
      this.geo(new THREE.TorusGeometry(0.17, 0.022, 4, 12), F.black, M4([wx, wy, wz], [wheelTilt, 0, 0]));
      this.box(0.03, 0.03, 0.34, F.black, [wx, wy - 0.17 * Math.sin(wheelTilt), wz + 0.17 * Math.cos(wheelTilt)], [wheelTilt, 0, 0]);
      this.box(0.3, 0.03, 0.03, F.black, [wx, wy, wz], [wheelTilt, 0, 0]);
      // guidatore: la figurina seduta, mani verso il volante
      const fig = Walker.figure({ sit: 1, arms: -1.05, pack: false });
      const m = new THREE.Matrix4().makeTranslation(hx, hy, hz)
        .multiply(new THREE.Matrix4().makeRotationX(-recline)).multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
        .multiply(new THREE.Matrix4().makeTranslation(0, -fig.hip, 0));
      const v = new THREE.Vector3(), c = new THREE.Color();
      for (let i = 0; i < fig.pos.length; i += 9) {
        const p = [0, 3, 6].map((o) => v.set(fig.pos[i + o], fig.pos[i + o + 1], fig.pos[i + o + 2]).applyMatrix4(m).toArray());
        c.setRGB(fig.col[i], fig.col[i + 1], fig.col[i + 2]);
        this.tri(p[0], p[1], p[2], { c, m: 0, r: 0.85, g: 5 });
      }
      return this;
    }

    /** Le mesh del mezzo, pronte con la loro animazione. */
    build({ dims, shake = 0.006, freq = 11, extra = null }) {
      const U = uniforms();
      const root = new THREE.Group(), body = new THREE.Group();
      root.name = this.name;
      root.userData.vehicle = true;
      body.name = 'scocca';
      root.add(body);
      const make = (T) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(T.p, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(T.c, 3));
        g.setAttribute('aMat', new THREE.Float32BufferAttribute(T.m, 4));
        g.setAttribute('aWheel', new THREE.Float32BufferAttribute(T.w, 4));
        g.computeBoundingSphere();
        return g;
      };
      const opaque = opaqueMaterial(U);
      const shell = new THREE.Mesh(make(this.o), opaque);
      const wheels = new THREE.Mesh(make(this.wh), opaque);
      shell.castShadow = wheels.castShadow = true;
      shell.name = 'carrozzeria'; wheels.name = 'ruote';
      body.add(shell);
      root.add(wheels);
      if (this.gl.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.gl, 3));
        const glass = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1b2632, metalness: 0.25, roughness: 0.04, transparent: true, opacity: 0.52,
          depthWrite: false, side: THREE.DoubleSide, flatShading: true, envMap: ENV, envMapIntensity: 2.6 }));
        glass.name = 'vetri';
        glass.renderOrder = 1;
        glass.castShadow = true;
        body.add(glass);
      }
      if (this.ha.p.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.ha.p, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.ha.c, 3));
        g.setAttribute('aHalo', new THREE.Float32BufferAttribute(this.ha.h, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.ha.n, 3));
        g.computeBoundingSphere();
        const halo = new THREE.Mesh(g, haloMaterial(U));
        halo.name = 'aloni';
        halo.renderOrder = 2;
        body.add(halo);
      }
      for (const o of this.extra) root.add(o);
      // raggi delle ruote dietro e davanti (il trattore le ha diverse)
      const W = this.wheelsAt ?? [], rr = W.filter((w) => w.z < 0)[0]?.r ?? 0.3, rf = W.filter((w) => w.z > 0)[0]?.r ?? rr;
      let bump = 0;
      /**
       * Rotolamento, sterzo, beccheggio, rollio, vibrazione del motore (anche da fermo) e sospensioni
       * sul basolato (`L.rough` da 0 a 1); `L`: luci (head, brake, blinkL, blinkR) e guidatore a bordo.
       */
      const animate = (dt, speed, steer, pitch, roll, time, L = {}) => {
        const S = U.uSpin.value;
        S.set((S.x + (speed * dt) / rr) % TAU, (S.y + (speed * dt) / rf) % TAU);
        U.uSteer.value = steer;
        bump += speed * dt;
        const rough = (L.rough ?? 0) * clamp(speed / 4, 0, 1);
        const jolt = rough * (Math.sin(bump * 7.3) * 0.6 + Math.sin(bump * 12.7 + 1.3) * 0.4);
        body.rotation.set(-pitch + jolt * 0.003, 0, roll + rough * 0.003 * Math.sin(bump * 5.1));
        // blocco 4.5: il motore fa tremare la scocca solo al minimo; in marcia sull'asfalto il mezzo resta piantato
        body.position.y = Math.sin(time * freq) * shake * 0.3 * (1 - smoothstep(0.5, 3, speed)) + jolt * 0.010;
        U.uHead.value = L.head ?? 1;
        U.uBrake.value = L.brake ?? 0;
        U.uBlinkL.value = L.blinkL ?? 0;
        U.uBlinkR.value = L.blinkR ?? 0;
        U.uDriver.value = L.driver ?? 1;
        extra?.(dt, speed, time, L);
      };
      return { root, body, animate, dims, uniforms: U };
    }
  }

  /** Targa: fondo bianco con le bande blu (senza scritte). */
  const plate = (k, pos, rot = [0, 0, 0]) => {
    k.box(0.52, 0.11, 0.015, F.plate, pos, rot);
    for (const s of [-1, 1]) k.box(0.045, 0.11, 0.018, F.plateBand, [pos[0] + s * 0.24, pos[1], pos[2]], rot);
  };

  /** FIAT PANDA (2013 · terza serie): 3,65 × 1,64 × 1,55 m, passo 2,30 m, design “squircle”. */
  function panda() {
    const k = new Shop('panda-4x4');
    const P = fin('#c4261d', 0.18, 0.35);             // rosso brillante pastello Fiat
    const r = 0.29;                                   // ruote 175/65 R15
    k.loft({
      paint: P, pillar: P, sill: 0.28, gap: 0.07, axles: [{ z: -1.15, r }, { z: 1.15, r }],
      keys: [
        [-1.82, 0.77, 0.88, 0.98, 0.68],              // paraurti posteriore bombato
        [-1.74, 0.81, 0.94, 1.48, 0.68],              // portellone e montante D con lunotto a squircle
        [-1.52, 0.82, 0.96, 1.52, 0.69],              // terza luce laterale a squircle
        [0.32, 0.82, 0.96, 1.55, 0.70],               // tetto bombato moderno
        [0.82, 0.82, 0.95, 1.08, 0.72],               // base parabrezza inclinato
        [1.65, 0.80, 0.88, 0.92, 0.70],               // cofano motore arrotondato
        [1.82, 0.74, 0.78, 0.82, 0.64],               // musetto frontale con baffo
      ],
      side: [-1.62, 0.78],
      pillars: [[-0.45, -0.35], [-1.18, -1.10]],      // montanti B e C neri: lascia visibile la terza luce a squircle!
      glass: [[-1.82, -1.74], [0.32, 0.82]],
    });
    // Fascia paracolpi inferiore e inserto scuro nei paraurti con motivo squircle
    k.box(1.58, 0.24, 0.16, F.plastic, [0, 0.42, 1.81]).box(1.58, 0.24, 0.16, F.plastic, [0, 0.42, -1.81]);
    k.both((s) => {
      // fascione paracolpi laterale della Panda con sagoma a squircle
      k.box(0.04, 0.18, 1.55, F.plastic, [0.825 * s, 0.46, 0]);
      // fari anteriori a squircle alti
      k.box(0.24, 0.16, 0.04, F.head, [0.55 * s, 0.76, 1.80]);
      // luci diurne DRL tondo/ovali sotto i fari
      k.box(0.12, 0.10, 0.03, F.drl, [0.34 * s, 0.62, 1.82]);
      // fendinebbia incassati nel fascione inferiore
      k.box(0.09, 0.09, 0.03, F.drl, [0.56 * s, 0.42, 1.82]);
      // freccia anteriore integrata
      k.box(0.07, 0.06, 0.03, s > 0 ? F.blinkL : F.blinkR, [0.68 * s, 0.74, 1.78]);
      // fanali posteriori verticali alti ai lati del lunotto sul montante
      k.box(0.13, 0.28, 0.04, F.tail, [0.65 * s, 1.16, -1.77]);
      k.box(0.11, 0.08, 0.045, s > 0 ? F.blinkL : F.blinkR, [0.65 * s, 0.98, -1.77]);
      // specchietti a squircle e maniglie
      k.box(0.15, 0.11, 0.08, F.black, [0.88 * s, 1.05, 0.76]).box(0.06, 0.03, 0.06, F.black, [0.83 * s, 1.02, 0.78]);
      k.box(0.02, 0.04, 0.14, F.plastic, [0.825 * s, 0.88, -0.2]);
      // barre longitudinali nere sul tetto a profilo sagomato
      k.box(0.04, 0.04, 1.85, F.black, [0.55 * s, 1.62, -0.6]);
      for (const z of [-1.4, 0.2]) k.box(0.06, 0.08, 0.06, F.black, [0.55 * s, 1.57, z]);
      k.halo([0.55 * s, 0.76, 1.83], 0.42, '#ffe6bd', 1).halo([0.65 * s, 1.16, -1.80], 0.32, '#ff2a1a', 2, -1);
      k.halo([0.68 * s, 0.74, 1.81], 0.36, '#ffa030', s > 0 ? 3 : 4).halo([0.65 * s, 0.98, -1.80], 0.36, '#ffa030', s > 0 ? 3 : 4, -1);
    });
    // Baffo cromato calandra al centro con logo stilizzato
    k.box(0.72, 0.04, 0.03, F.steel, [0, 0.76, 1.83]);
    k.box(0.14, 0.07, 0.04, F.steel, [0, 0.76, 1.835]);
    k.box(0.9, 0.14, 0.03, F.matte, [0, 0.42, 1.83]);                                 // griglia inferiore
    k.box(1.2, 0.03, 0.02, F.black, [0, 1.02, 0.86], [-0.85, 0, 0]);                  // tergicristalli
    plate(k, [0, 0.42, 1.895]);
    plate(k, [0, 0.65, -1.80]);
    k.pool(1.9, 4.4, 2.7, '#ffdca8');
    // Plancia a squircle con tascone e leva del cambio rialzata
    k.cabin({ hip: [0.38, 0.54, -0.32], dash: [0.92, 0.64], wheelAt: [0.38, 0.78, 0.22], width: 0.74, rear: -1.08 });
    for (const [x, z] of [[0.70, 1.15], [-0.70, 1.15], [0.70, -1.15], [-0.70, -1.15]]) {
      k.wheel({ x, z, r, w: 0.18, rimR: 0.64, style: 'steel' });
    }
    return k.build({ dims: { length: 3.65, width: 1.64, height: 1.55 }, shake: 0.007, freq: 14 });
  }

  /** AUDI RS6 AVANT (C8): 5,00 × 1,95 × 1,46 m, passo 2,93 m, cerchi da 22". */
  /** AUDI RS Q8: 5,01 × 2,00 × 1,70 m, passo 2,99 m, cerchi da 23", SUV coupé V8 biturbo. */
  function rs6() {
    const k = new Shop('audi-rs6');
    const P = fin('#282c32', 0.4, 0.3);              // grigio Daytona RS metallizzato
    const r = 0.39;                                   // cerchi da 23" (295/35 R23)
    k.loft({
      paint: P, sill: 0.28, gap: 0.08, flare: 0.08, axles: [{ z: -1.48, r }, { z: 1.51, r }],
      keys: [
        [-2.50, 0.96, 0.98, 1.08, 0.82],              // diffusore RS e paraurti posteriore massiccio
        [-2.40, 0.99, 1.05, 1.25, 0.80],              // coda coupé sotto il lunotto spiovente
        [-1.90, 1.00, 1.10, 1.64, 0.76],              // tetto spiovente sotto lo spoiler RS
        [-0.10, 1.00, 1.12, 1.70, 0.76],              // sommità del padiglione panoramico
        [0.98, 1.00, 1.10, 1.18, 0.88],               // base parabrezza inclinato
        [2.35, 0.98, 0.96, 0.98, 0.86],               // cofano muscoloso con nervature RS
        [2.51, 0.94, 0.86, 0.88, 0.80],               // calandra Singleframe ottagonale verticale
      ],
      side: [-2.05, 0.94],
      pillars: [[-0.45, -0.35], [-1.35, -1.25]],
      glass: [[-2.40, -1.90], [-0.10, 0.98]],
    });
    k.both((s) => {
      // minigonne inferiori RS e passaruota allargati "quattro blisters"
      k.box(0.05, 0.12, 2.35, F.black, [0.98 * s, 0.32, 0.02]);
      k.box(0.18, 0.12, 0.10, F.black, [1.02 * s, 1.18, 0.92]);                                  // specchietti RS
      k.hexa(H(0.18, 2.42, 2.53, 0.32, 0.32, 0.75 * s), H(0.16, 2.42, 2.52, 0.62, 0.62, 0.75 * s), F.black);   // prese d'aria laterali
      // fari anteriori affilati Matrix LED con ciglia DRL a segmenti
      k.box(0.42, 0.07, 0.06, F.head, [0.65 * s, 0.85, 2.44], [0.28, 0.12 * s, 0]);
      k.box(0.36, 0.016, 0.05, F.drl, [0.65 * s, 0.81, 2.45], [0.28, 0.12 * s, 0]);
      k.box(0.12, 0.035, 0.05, s > 0 ? F.blinkL : F.blinkR, [0.82 * s, 0.82, 2.41], [0.28, 0.2 * s, 0]);
      // fanali posteriori e frecce dinamiche
      k.box(0.30, 0.08, 0.04, F.tail, [0.78 * s, 1.08, -2.48]);
      k.box(0.14, 0.035, 0.045, s > 0 ? F.blinkL : F.blinkR, [0.80 * s, 1.02, -2.48]);
      // due enormi terminali di scarico ovali RS
      k.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 14).rotateX(Math.PI / 2), F.steel, M4([0.65 * s, 0.38, -2.52], [0, 0, 0], [1.7, 1, 1]));
      k.geo(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 14).rotateX(Math.PI / 2), F.black, M4([0.65 * s, 0.38, -2.525], [0, 0, 0], [1.7, 1, 1]));
      k.halo([0.65 * s, 0.85, 2.47], 0.46, '#ffe6bd', 1).halo([0.78 * s, 1.08, -2.51], 0.36, '#ff2a1a', 2, -1);
      k.halo([0.82 * s, 0.82, 2.44], 0.38, '#ffa030', s > 0 ? 3 : 4).halo([0.80 * s, 1.02, -2.51], 0.38, '#ffa030', s > 0 ? 3 : 4, -1);
    });
    // Calandra Singleframe ottagonale RS a nido d'ape nero lucido
    k.hexa(H(0.55, 2.46, 2.54, 0.32), H(0.48, 2.44, 2.51, 0.82), F.black);
    for (let i = -5; i <= 5; i++) for (const d of [-1, 1]) k.box(0.012, 0.48, 0.012, F.graphite, [i * 0.09, 0.58, 2.53], [0, 0, d * 0.6]);
    k.box(1.78, 0.05, 0.22, F.carbon, [0, 0.28, 2.46]);                              // lama anteriore
    k.box(1.68, 0.04, 0.035, F.tail, [0, 1.10, -2.485]);                              // fascia LED continua a tutta larghezza
    k.box(1.60, 0.22, 0.14, F.carbon, [0, 0.38, -2.49]);                              // diffusore RS
    k.box(1.42, 0.05, 0.28, P, [0, 1.67, -2.02]);                                     // spoiler sdoppiato RS da tetto
    plate(k, [0, 0.72, -2.49]);
    plate(k, [0, 0.42, 2.54]);
    k.pool(2.8, 5.0, 3.1, '#ffdca8');
    k.cabin({ hip: [0.42, 0.62, -0.45], dash: [1.02, 0.62], wheelAt: [0.42, 0.86, 0.05], width: 0.92, rear: -1.30 });
    for (const [x, z] of [[0.88, 1.51], [-0.88, 1.51], [0.88, -1.48], [-0.88, -1.48]]) {
      k.wheel({ x, z, r, w: 0.30, rimR: 0.76, style: 'spokes', caliper: F.red });
    }
    return k.build({ dims: { length: 5.01, width: 2.00, height: 1.70 }, shake: 0.005, freq: 12 });
  }

  /** FERRARI MONZA SP2: 4,66 × 1,99 × 1,15 m, passo 2,72 m, barchetta biposto senza parabrezza. */
  function huracan() {
    const k = new Shop('lamborghini-huracan');
    const P = fin('#c81e24', 0.52, 0.22);             // Rosso Corsa Ferrari metallizzato brillante
    const cuoio = fin('#9e5127', 0.05, 0.72);         // interni in pelle cuoio vintage
    const r = 0.35;                                   // ruote 21"
    k.loft({
      paint: P, sill: 0.12, gap: 0.045, flare: 0.038, axles: [{ z: -1.36, r }, { z: 1.36, r }],
      keys: [
        [-2.33, 0.88, 0.64, 0.72, 0.76],              // coda affilata a lama con nastro LED continuo
        [-1.90, 0.98, 0.70, 0.78, 0.82],              // parafanghi posteriori muscolosi
        [-0.95, 0.99, 0.73, 0.82, 0.84],              // base delle carenature twin buttress
        [-0.20, 0.98, 0.69, 0.72, 0.82],              // pozzetto aperto (senza montanti né tetto)
        [0.65, 0.96, 0.66, 0.70, 0.78],               // base deflettore / cofano lungo allungato
        [1.36, 0.98, 0.60, 0.64, 0.74],               // parafanghi anteriori muscolosi sopra le ruote
        [2.15, 0.88, 0.44, 0.48, 0.66],               // bocca anteriore e musetto
        [2.33, 0.76, 0.32, 0.36, 0.58],               // splitter frontale a lama
      ],
      side: [0, 0], glass: [], dark: [],
    });
    // Bocca e presa d'aria anteriore in carbonio con griglia esagonale nera
    k.box(1.52, 0.22, 0.15, F.black, [0, 0.28, 2.22]);
    k.box(1.86, 0.035, 0.22, F.carbon, [0, 0.14, 2.24]);                              // splitter anteriore a lama
    // Spina centrale / tunnel di separazione tra i due pozzetti (guidatore e passeggero)
    k.box(0.14, 0.18, 1.15, P, [0, 0.69, -0.22]);
    k.box(0.12, 0.02, 1.12, F.carbon, [0, 0.785, -0.22]);
    k.both((s) => {
      // Twin buttresses: gobbe aerodinamiche posteriori affusolate dietro ciascun sedile
      k.box(0.42, 0.18, 0.35, P, [0.42 * s, 0.82, -0.58], [-0.12, 0, 0]);
      k.geo(new THREE.CylinderGeometry(0.12, 0.16, 0.38, 12).rotateX(Math.PI / 2), P, M4([0.42 * s, 0.86, -0.58]));
      k.geo(new THREE.ConeGeometry(0.18, 1.1, 10).rotateX(-Math.PI / 2), P, M4([0.42 * s, 0.75, -1.25], [-0.08, 0, 0]));
      k.box(0.24, 0.04, 0.04, F.chrome, [0.42 * s, 0.94, -0.52]);

      // Minigonne laterali sagomate in carbonio
      k.box(0.06, 0.05, 2.4, F.carbon, [0.96 * s, 0.14, 0]);

      // Fari anteriori a lama orizzontale incassati nei parafanghi
      k.box(0.26, 0.022, 0.14, F.head, [0.62 * s, 0.54, 2.08], [0.38, -0.08 * s, 0]);
      k.box(0.22, 0.015, 0.05, F.drl, [0.62 * s, 0.545, 2.12], [0.38, -0.08 * s, 0]);
      k.box(0.08, 0.015, 0.05, s > 0 ? F.blinkL : F.blinkR, [0.78 * s, 0.52, 2.10], [0.38, 0, 0]);

      // Specchietti retrovisori aerodinamici a goccia in carbonio
      k.box(0.16, 0.07, 0.08, F.carbon, [1.02 * s, 0.78, 0.52]).box(0.12, 0.02, 0.03, F.carbon, [0.94 * s, 0.74, 0.54]);

      // Aloni anteriori
      k.halo([0.62 * s, 0.54, 2.14], 0.44, '#ffe6bd', 1);
      k.halo([0.78 * s, 0.52, 2.12], 0.36, '#ffa030', s > 0 ? 3 : 4);
    });

    // "Virtual Wind Shield": cupolino aerodinamico trasparente/fumè davanti al guidatore
    k.box(0.48, 0.09, 0.04, F.carbon, [0.42, 0.74, 0.42], [0.42, 0, 0]);
    k.geo(new THREE.BoxGeometry(0.46, 0.06, 0.02), null, M4([0.42, 0.79, 0.40], [0.42, 0, 0]), { glass: true });

    // Barra LED continua posteriore a tutta larghezza (firma visiva Monza SP2)
    k.box(1.72, 0.028, 0.04, F.tail, [0, 0.71, -2.335]);
    k.both((s) => {
      // curvatura del fanale continuo agli estremi della carrozzeria
      k.box(0.14, 0.028, 0.12, F.tail, [0.84 * s, 0.69, -2.28], [0, 0.45 * s, 0]);
      k.box(0.12, 0.025, 0.04, s > 0 ? F.blinkL : F.blinkR, [0.82 * s, 0.66, -2.32]);
      k.halo([0.60 * s, 0.71, -2.34], 0.36, '#ff2a1a', 2, -1);
      k.halo([0.82 * s, 0.66, -2.33], 0.34, '#ffa030', s > 0 ? 3 : 4, -1);
      // Quattro terminali di scarico rotondi cromati inseriti nel diffusore posteriore (2 per lato)
      for (const ox of [0.30, 0.48]) {
        k.geo(new THREE.CylinderGeometry(0.048, 0.048, 0.12, 12).rotateX(Math.PI / 2), F.chrome, M4([ox * s, 0.28, -2.32]));
      }
    });
    // Diffusore posteriore in carbonio con alette estrattore
    k.box(1.58, 0.22, 0.25, F.carbon, [0, 0.22, -2.26]);
    for (let i = -2; i <= 2; i++) k.box(0.02, 0.12, 0.26, F.carbon, [i * 0.25, 0.20, -2.27]);
    plate(k, [0, 0.46, -2.335]);

    // Pozza di luce sull'asfalto
    k.pool(2.4, 4.8, 3.0, '#ffdca8');

    // Abitacolo: sedili sportivi con finitura cuoio, volante sportivo F1 e plancia
    k.cabin({
      hip: [0.42, 0.28, -0.34], dash: [0.58, 0.40], wheelAt: [0.42, 0.56, 0.02],
      width: 0.88, recline: 0.30, scale: 0.85, wheelTilt: 0.42, seatFin: cuoio,
    });

    // Cerchi in lega forgiati a stella da 21" (stile 'y') con pinze freno sportive gialle
    for (const [x, z, w] of [[0.86, 1.36, 0.29], [-0.86, 1.36, 0.29], [0.86, -1.36, 0.34], [-0.86, -1.36, 0.34]]) {
      k.wheel({ x, z, r, w, rimR: 0.76, style: 'y', caliper: F.yellow });
    }
    return k.build({ dims: { length: 4.66, width: 1.99, height: 1.15 }, shake: 0.005, freq: 16 });
  }

  /** JOHN DEERE SERIE 8R (coi contropesi anteriori): 6,65 × 2,55 × 3,45 m, ruote posteriori da 2,16 m. */
  function deere() {
    const k = new Shop('trattore-john-deere');
    const G = fin('#367c2b', 0.22, 0.40);             // il verde brillante John Deere
    const rRear = 1.08;                               // ruote posteriori giganti: diametro 2,16 m (710/70 R42)
    const rFront = 0.80;                              // ruote anteriori: diametro 1,60 m (600/70 R30)

    // Telaio portante massiccio, ponte posteriore e sollevatore
    k.box(0.72, 0.70, 3.6, F.black, [0, 0.95, 0.5]);
    k.box(1.2, 0.8, 1.4, F.black, [0, 1.1, -1.25]);                                  // scatola cambio / differenziale
    k.box(1.8, 0.25, 0.25, F.black, [0, 0.75, 1.80]);                                 // assale anteriore sospeso ILS

    // Cofano motore imponente, bombato e inclinato in avanti verso la zavorra
    k.loft({
      paint: G, pillar: G, sill: 1.15, gap: 0, axles: [],
      keys: [
        [0.42, 0.52, 1.95, 2.05, 0.42],               // giunzione cabina
        [1.60, 0.50, 1.88, 1.98, 0.40],               // corpo centrale cofano motore
        [2.45, 0.46, 1.75, 1.84, 0.36],               // rastremazione anteriore
        [2.75, 0.42, 1.62, 1.70, 0.32],               // calandra frontale
      ],
      side: [0, 0],
    });

    // Calandra anteriore nera esagonale con griglie
    k.hexa(H(0.40, 2.72, 2.80, 1.18), H(0.35, 2.68, 2.76, 1.70, 1.70), F.black);
    for (let i = 0; i < 7; i++) k.box(0.68, 0.02, 0.03, F.graphite, [0, 1.25 + i * 0.065, 2.78]);

    // Fari anteriori LED e modanatura gialla John Deere sul cofano
    k.both((s) => {
      // gruppi ottici principali sulla calandra
      k.box(0.14, 0.09, 0.03, F.head, [0.20 * s, 1.58, 2.78]);
      // fari di profondità inclinati sul muso
      k.box(0.04, 0.08, 0.26, F.head, [0.44 * s, 1.70, 2.35]);
      // classica fascia gialla longitudinale John Deere
      k.box(0.012, 0.065, 2.2, F.deereYellow, [0.45 * s, 1.64, 1.55]);
      // griglie laterali di raffreddamento a nido d'ape
      for (let i = 0; i < 6; i++) k.box(0.012, 0.045, 0.34, F.black, [0.445 * s, 1.25 + i * 0.075, 2.25]);
      k.halo([0.20 * s, 1.58, 2.82], 0.44, '#ffe6bd', 1);
    });

    // PACCO CONTROPESI ANTERIORI A SBALZO (massiccio blocco zavorre in ghisa)
    // Supporto portazavorre centrale che sporge oltre il muso
    k.box(0.70, 0.48, 0.65, F.black, [0, 0.96, 2.95]);
    // Piastre contropesi a valigetta (14 zavorre in ghisa affiancate)
    const nWeights = 14;
    const wSpan = 1.08, stepW = wSpan / nWeights;
    for (let i = 0; i < nWeights; i++) {
      const wx = -wSpan / 2 + (i + 0.5) * stepW;
      k.box(stepW * 0.88, 0.44, 0.42, F.matte, [wx, 0.98, 3.16]);
      k.box(stepW * 0.88, 0.06, 0.12, F.black, [wx, 1.22, 3.16]);
    }
    // Gancio centrale di traino anteriore in fusione
    k.box(0.18, 0.22, 0.20, F.black, [0, 0.84, 3.32]);
    k.cyl(0.04, 0.04, 0.24, 8, F.steel, [0, 0.84, 3.32]);

    // Attacco a tre punti posteriore e barra di traino
    k.box(0.95, 0.14, 0.14, F.black, [0, 0.65, -1.95]);
    k.both((s) => {
      k.box(0.09, 0.09, 0.85, F.black, [0.42 * s, 0.62, -1.65]);
      k.box(0.06, 0.48, 0.06, F.steel, [0.40 * s, 0.85, -1.60], [0.35, 0, 0]);
    });
    k.box(0.09, 0.09, 0.75, F.steel, [0, 1.35, -1.70], [0.45, 0, 0]);

    // Cabina panoramica CommandView IV a 4 montanti con vetrature bombate
    k.box(1.48, 0.14, 1.85, F.black, [0, 1.76, -0.42]);                               // pianale cabina
    k.hexa(H(0.74, -1.34, 0.48, 1.82), H(0.72, -1.26, 0.52, 2.95), null, { glass: true });
    k.both((s) => {
      // 4 montanti sottili neri ad alta visibilità
      for (const z of [-1.30, 0.46]) k.box(0.075, 1.15, 0.075, F.black, [0.73 * s, 2.38, z]);
      k.box(0.05, 0.05, 1.80, F.black, [0.73 * s, 2.94, -0.42]);                      // longherone superiore tetto
      // Bracci specchi retrovisori telescopici lunghi e doppi specchi
      k.box(0.42, 0.035, 0.035, F.black, [0.94 * s, 2.68, 0.44]);
      k.box(0.045, 0.32, 0.18, F.black, [1.14 * s, 2.62, 0.44]);                      // specchio principale
      k.box(0.045, 0.14, 0.16, F.black, [1.14 * s, 2.38, 0.44]);                      // specchio grandangolare inferiore
      // Fari da lavoro a LED ad alta intensità
      k.box(0.14, 0.08, 0.06, F.head, [0.48 * s, 3.06, 0.62]);                        // fari anteriori alti su tetto
      k.box(0.14, 0.08, 0.06, F.head, [0.48 * s, 3.06, -1.40]);                       // fari posteriori lavoro
      k.box(0.09, 0.14, 0.04, F.tail, [0.70 * s, 2.15, -1.38]);                       // fanali posteriori
      k.box(0.09, 0.07, 0.04, s > 0 ? F.blinkL : F.blinkR, [0.78 * s, 2.85, 0.52]);    // frecce cabina
      k.box(0.09, 0.07, 0.04, s > 0 ? F.blinkL : F.blinkR, [0.78 * s, 2.85, -1.38]);
      // Scaletta di salita in metallo forato con corrimano
      k.box(0.36, 0.04, 0.34, F.black, [0.86 * s, 0.88, -0.22]);
      k.box(0.36, 0.04, 0.34, F.black, [0.84 * s, 1.25, -0.22]);
      k.box(0.03, 1.0, 0.03, F.black, [1.02 * s, 1.45, -0.05]);                       // corrimano
      // Doppi lampeggianti rotanti arancioni sul tetto cabina
      k.box(0.12, 0.14, 0.12, F.beacon, [0.55 * s, 3.22, -0.15]);
      k.halo([0.48 * s, 3.06, 0.66], 0.38, '#ffe6bd', 1).halo([0.70 * s, 2.15, -1.42], 0.30, '#ff2a1a', 2, -1);
      k.halo([0.55 * s, 3.22, -0.15], 0.40, '#ffa030', 6);
      k.halo([0.78 * s, 2.85, 0.55], 0.34, '#ffa030', s > 0 ? 3 : 4).halo([0.78 * s, 2.85, -1.42], 0.34, '#ffa030', s > 0 ? 3 : 4, -1);
    });

    // Tetto cabina verde John Deere con bordo arrotondato
    k.hexa(H(0.85, -1.46, 0.64, 2.96), H(0.82, -1.42, 0.60, 3.15), G);
    k.box(1.64, 0.04, 2.05, F.deereYellow, [0, 2.97, -0.41]);                         // fascia decorativa gialla sottotetto

    // Tubo di scarico verticale ad alta capacità con silenziatore sul montante destro
    k.cyl(0.08, 0.08, 1.55, 10, F.black, [0.60, 2.65, 0.64]);
    k.cyl(0.14, 0.14, 0.65, 10, F.graphite, [0.60, 2.15, 0.64]);                      // scambiatore / silenziatore

    // Parafanghi posteriori avvolgenti sagomati sulle ruote da 2,16 m
    const fender = (rIn, rOut, width) => {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, rOut, 0.28, Math.PI - 0.28, false);
      sh.absarc(0, 0, rIn, Math.PI - 0.28, 0.28, true);
      sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -width / 2).rotateY(Math.PI / 2);
    };
    k.both((s) => k.geo(fender(1.14, 1.25, 0.82), G, M4([1.08 * s, rRear, -1.25])));

    // Abitacolo: sedile a sospensione pneumatica, volante con comando idraulico e bracciolo CommandARM
    k.cabin({ hip: [0, 2.18, -0.62], dash: [2.25, 0.12, 0.32], wheelAt: [0, 2.40, -0.10], wheelTilt: 0.95, width: 0.54, passenger: false, scale: 1 });

    // RUOTE:
    // Posteriori da 2,16 m (r = 1.08, w = 0.78, 22 tasselli a spina di pesce, cerchio giallo con zavorre in ghisa)
    // Anteriori da 1,60 m (r = 0.80, w = 0.52, 16 tasselli a spina di pesce)
    for (const [x, z, r, w, lugs] of [
      [1.08, -1.25, rRear, 0.78, 22], [-1.08, -1.25, rRear, 0.78, 22],
      [0.92, 1.80, rFront, 0.52, 16], [-0.92, 1.80, rFront, 0.52, 16],
    ]) {
      k.wheel({ x, z, r, w, rimR: 0.60, style: 'deere', lugs, n: 22 });
    }

    // Sbuffi di fumo animati dalla marmitta alta (quota emissione 3.42 m)
    const N = 8, puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0x5e5954, roughness: 1, transparent: true, opacity: 0.35, depthWrite: false, flatShading: true }), N);
    puffs.name = 'fumo';
    puffs.frustumCulled = false;
    k.extra.push(puffs);
    const ph = Array.from({ length: N }, (_, i) => i / N), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const smoke = (dt, speed) => {
      for (let i = 0; i < N; i++) {
        const t = (ph[i] = (ph[i] + dt * (0.55 + speed * 0.06)) % 1);
        sc.setScalar(Math.max(1e-3, (0.09 + t * 0.40) * (1 - t * t)));
        puffs.setMatrixAt(i, m.compose(v.set(0.60 + t * 0.15, 3.42 + t * 1.45, 0.64 - t * (0.28 + speed * 0.32)), q.setFromEuler(e.set(t * 2, t * 3, 0)), sc));
      }
      puffs.instanceMatrix.needsUpdate = true;
    };
    return k.build({ dims: { length: 6.65, width: 2.55, height: 3.45 }, shake: 0.012, freq: 17, extra: smoke });
  }

  const MODELS = { panda, rs6, rsq8: rs6, huracan, monza: huracan, deere };
  const cache = new Map();
  return {
    F, Shop, M4, fin,
    /** Il mezzo con quell'id, costruito una volta sola e poi riusato. */
    get(id) {
      if (!cache.has(id)) cache.set(id, MODELS[id]());
      return cache.get(id);
    },
    /** Aggiunge un modello (la mongolfiera, sezione 7c). */
    register(id, fn) { MODELS[id] = fn; },
    /**
     * Mappa d'ambiente al tramonto per i soli mezzi (da chiamare prima di costruirli): cielo, sole basso
     * nella direzione del sole della scena, profilo scuro dei tetti all'orizzonte, terra calda.
     */
    setEnv(renderer) {
      const W = 512, Hh = 256, cv = document.createElement('canvas');
      cv.width = W; cv.height = Hh;
      const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, Hh);
      g.addColorStop(0, '#182444'); g.addColorStop(0.24, '#344774'); g.addColorStop(0.38, '#8c6074'); g.addColorStop(0.46, '#e88a56'); g.addColorStop(0.5, '#ffc674');
      g.addColorStop(0.5, '#523a2b'); g.addColorStop(0.64, '#6e4f3a'); g.addColorStop(1, '#2c1f17');
      x.fillStyle = g;
      x.fillRect(0, 0, W, Hh);
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      x.fillStyle = '#34251c';
      for (let u = 0; u < W; u += 6 + rnd() * 14) { const h = 4 + rnd() * 12 + (rnd() < 0.06 ? 16 : 0); x.fillRect(u, Hh / 2 - h, 6 + rnd() * 12, h + 1); }
      const su = (Math.atan2(SUN_DIR.z, SUN_DIR.x) / TAU + 0.5) * W, sv = (1 - (Math.asin(SUN_DIR.y) / Math.PI + 0.5)) * Hh;
      for (const ox of [-W, 0, W]) {
        const h = x.createRadialGradient(su + ox, sv, 0, su + ox, sv, 95);
        h.addColorStop(0, 'rgba(255,248,220,1)'); h.addColorStop(0.22, 'rgba(255,198,120,0.8)'); h.addColorStop(0.6, 'rgba(255,145,70,0.3)'); h.addColorStop(1, 'rgba(235,120,50,0)');
        x.fillStyle = h;
        x.fillRect(0, 0, W, Hh);
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      const pm = new THREE.PMREMGenerator(renderer);
      ENV = pm.fromEquirectangular(tex).texture;
      pm.dispose();
      tex.dispose();
    },
    get env() { return ENV; },
  };
})();

export { VEHICLES, VehicleFactory };
