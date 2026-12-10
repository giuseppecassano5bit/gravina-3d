// Il resto del modulo del vecchio index.html unico, non ancora diviso (refactor v2, passo 5b): sezioni 7, 7c, 7d, 8, 8b, 8c, 9, 10, 10b, 11, 12, 12b, 13.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Emitter, Plane, TAU, angleDiff, clamp, damp, lerp, nextFrame, smoothstep } from './util.js';
import { Geo } from './geo.js';
import { CITY_LANDMARKS, DATA, Dati, GEO, LANDMARKS, START } from './dati.js';
import { GOLA, Gola, Guida, Ravine, Relief, RoadConformer, SpondaOvest, Terrain, districtAt } from './terreno.js';
import { Raddrizza, Sottopassi, TrackNetwork } from './rete.js';
import { World } from './mondo.js';
import { Balconi, Buildings } from './edifici.js';
import { Scenery } from './paesaggio.js';
import { Botromagno, MeshFit, PAVING, ROUGH, SURF, Stadio, TileBuilder, Tiles } from './riquadri.js';
import { Capotenda, Cascata, Corvi, Details, FACCIATE, HORTUS, Meninni, SAN_MICHELE, SCUOLE, Scacchi, Sportland, Villette } from './details/index.js';
import { Forest, forestAmount } from './bosco.js';
import { I18N } from './ui/i18n.js';
import { Radio } from './audio/radio.js';
import { ForestSound } from './audio/bosco.js';
import { Burner, OspreyAudio } from './audio/bruciatore.js';
import { Passi } from './audio/passi.js';
import { EngineAudio } from './audio/motori.js';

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

/**
 * 7d. IL V-22 OSPREY (convertiplano militare VTOL):
 * Fusoliera militare aerodinamica cargo in grigio avionico mimetico, abitacolo sfaccettato con vetratura fumé
 * e sonda di rifornimento anteriore, sponson laterali per serbatoi e carrelli tricicli, impennaggio di coda ad H
 * con doppie derive verticali e ali alte con due gondole motore (nacelles) orientabili e due grandi rotori
 * tripala controrotanti che girano veloci in volo.
 */
VehicleFactory.register('osprey', () => {
  const { Shop, F, fin, M4 } = VehicleFactory;
  const k = new Shop('osprey');
  const G_DARK = fin('#363b42', 0.25, 0.75), G_BODY = fin('#4a5057', 0.2, 0.72), G_BELLY = fin('#5b6169', 0.15, 0.8), G_TRIM = fin('#24272c', 0.15, 0.85);
  const G_GLASS = fin('#14171a', 0.6, 0.15);

  // 1. Fusoliera principale cargo (da z = -3.8 a z = 3.6)
  k.box(2.4, 2.2, 7.4, G_BODY, [0, 1.8, -0.1]);
  // Ventre inferiore rastremato
  k.box(2.2, 0.4, 7.0, G_BELLY, [0, 0.7, -0.1]);

  // 2. Rampa posteriore di carico (da z = -3.8 a z = -7.2, rastremata verso l'alto)
  k.geo(new THREE.BoxGeometry(2.38, 2.18, 3.4), G_BODY, M4([0, 2.4, -5.5], [-0.18, 0, 0], [0.92, 0.68, 1]));

  // 3. Trave di coda (da z = -7.2 a -9.8) e impennaggio
  k.box(1.2, 1.1, 2.8, G_BODY, [0, 3.2, -8.5]);
  // Piano orizzontale di coda a H (largo 6.8 m a y = 4.4, z = -9.6)
  k.box(6.8, 0.18, 1.3, G_BODY, [0, 4.4, -9.6]);
  // Due derive verticali gemelle ad H alle estremità del piano di coda (x = ±3.4, y = 4.4, z = -9.6)
  k.both((s) => {
    k.box(0.16, 2.8, 1.6, G_BODY, [3.4 * s, 4.4, -9.6], [0, 0, -s * 0.05]);
    // Timoni verticali posteriori
    k.box(0.14, 2.6, 0.45, G_TRIM, [3.4 * s, 4.4, -10.3], [0, 0, -s * 0.05]);
    // Pinnette inferiori di stabilizzazione
    k.box(0.12, 0.9, 0.9, G_TRIM, [3.4 * s, 2.6, -9.6]);
  });

  // 4. Muso e cabina di pilotaggio (da z = 3.6 a 7.2)
  k.geo(new THREE.BoxGeometry(2.36, 2.1, 3.2), G_BODY, M4([0, 1.65, 5.0], [0.15, 0, 0], [0.82, 0.85, 1]));
  // Radome anteriore a punta arrotondata
  k.cyl(0.25, 0.7, 1.4, 8, G_DARK, [0, 1.35, 7.1], [Math.PI / 2, 0, 0]);
  // Vetrature cockpit fumé sfaccettate
  k.box(1.9, 0.85, 1.5, G_GLASS, [0, 2.05, 5.2], [0.38, 0, 0]);
  k.both((s) => {
    k.box(0.1, 0.7, 1.4, G_GLASS, [0.95 * s, 1.95, 4.8], [0.1, 0, 0]);
  });
  // Sonda di rifornimento anteriore sul lato destro del muso (come nella foto)
  k.cyl(0.045, 0.045, 2.4, 6, F.graphite, [0.88, 1.45, 7.4], [Math.PI / 2, 0, 0]);
  k.cyl(0.02, 0.06, 0.25, 6, F.steel, [0.88, 1.45, 8.65], [Math.PI / 2, 0, 0]);

  // 5. Sponson laterali (pod aerodinamici per vani carrello e serbatoi sui fianchi bassi)
  k.both((s) => {
    k.box(0.65, 0.95, 5.6, G_DARK, [1.45 * s, 1.25, 0.2]);
    k.geo(new THREE.BoxGeometry(0.65, 0.95, 1.2), G_DARK, M4([1.45 * s, 1.25, 3.2], [0.25, 0, 0]));
    k.geo(new THREE.BoxGeometry(0.65, 0.95, 1.2), G_DARK, M4([1.45 * s, 1.25, -2.8], [-0.25, 0, 0]));
  });

  // 6. Carrelli tricicli (poggiano a terra a y = 0)
  k.cyl(0.05, 0.05, 0.95, 6, F.steel, [0, 0.55, 5.2]);
  k.both((s) => {
    k.geo(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), F.rubber, M4([0.16 * s, 0.24, 5.2], [0, 0, Math.PI / 2]));
  });
  k.both((s) => {
    k.cyl(0.06, 0.06, 1.0, 6, F.steel, [1.45 * s, 0.65, -0.4]);
    for (const dz of [-0.25, 0.25]) {
      k.geo(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 10), F.rubber, M4([1.45 * s, 0.32, -0.4 + dz], [0, 0, Math.PI / 2]));
    }
  });

  // 7. Ali ad ala alta montate sopra la fusoliera a y = 2.95, z = 0.5 (apertura 15.2 m)
  k.box(15.2, 0.36, 2.5, G_BODY, [0, 2.95, 0.5]);
  k.box(2.4, 0.45, 3.4, G_DARK, [0, 3.05, 0.5]);

  // Luci alari di navigazione
  k.box(0.12, 0.08, 0.2, F.blinkL, [-7.6, 2.95, 0.5]); // Sinistra rossa
  k.box(0.12, 0.08, 0.2, F.blinkR, [7.6, 2.95, 0.5]);  // Destra verde
  k.box(0.12, 0.15, 0.15, F.drl, [-3.4, 5.8, -9.6]);   // Stroboscopica bianca

  // 8. Gondole motore basculanti (Nacelles) e rotori mobili
  const nacelles = [], rotors = [];
  const makeNacelle = (side) => {
    const nacRoot = new THREE.Group();
    nacRoot.position.set(7.6 * side, 2.95, 0.5);

    // Corpo della gondola cilindrico aerodinamico
    const nacMat = new THREE.MeshStandardMaterial({ color: 0x43494f, roughness: 0.72, metalness: 0.25, flatShading: true });
    const nacGeom = new THREE.CylinderGeometry(0.56, 0.56, 3.8, 10);
    nacGeom.rotateX(Math.PI / 2);
    const nacMesh = new THREE.Mesh(nacGeom, nacMat);
    nacMesh.position.set(0, 0, 0.3);
    nacMesh.castShadow = true;
    nacRoot.add(nacMesh);

    // Presa d'aria frontale
    const rimGeom = new THREE.TorusGeometry(0.52, 0.08, 4, 10);
    const rimMesh = new THREE.Mesh(rimGeom, new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.8, flatShading: true }));
    rimMesh.position.set(0, 0, 2.2);
    nacRoot.add(rimMesh);

    // Mozzo centrale ogivale del rotore
    const hubGeom = new THREE.CylinderGeometry(0.12, 0.46, 1.1, 8);
    hubGeom.rotateX(Math.PI / 2);
    const hubMesh = new THREE.Mesh(hubGeom, new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.6, metalness: 0.4, flatShading: true }));
    hubMesh.position.set(0, 0, 2.65);
    nacRoot.add(hubMesh);

    // Gruppo rotore tripala
    const rotorGroup = new THREE.Group();
    rotorGroup.position.set(0, 0, 2.85);

    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x181a1d, roughness: 0.7, flatShading: true });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xc49a2a, roughness: 0.5, flatShading: true });
    for (let i = 0; i < 3; i++) {
      const bladeArm = new THREE.Group();
      bladeArm.rotation.z = (i / 3) * TAU;

      const bladeGeom = new THREE.BoxGeometry(0.48, 5.2, 0.05);
      bladeGeom.translate(0, 2.7, 0);
      const bladeMesh = new THREE.Mesh(bladeGeom, bladeMat);
      bladeMesh.castShadow = true;
      bladeArm.add(bladeMesh);

      const tipGeom = new THREE.BoxGeometry(0.48, 0.5, 0.06);
      tipGeom.translate(0, 5.2, 0);
      const tipMesh = new THREE.Mesh(tipGeom, tipMat);
      bladeArm.add(tipMesh);

      rotorGroup.add(bladeArm);
    }
    nacRoot.add(rotorGroup);

    k.extra.push(nacRoot);
    nacelles.push(nacRoot);
    rotors.push({ group: rotorGroup, dir: side });
  };

  makeNacelle(1);
  makeNacelle(-1);

  return k.build({
    dims: { length: 18, width: 26, height: 6.8 },
    shake: 0.003,
    freq: 16,
    extra: (dt, speed, time, L) => {
      const tilt = L.tilt !== undefined ? L.tilt : Math.PI / 2;
      for (const n of nacelles) n.rotation.x = -tilt;
      const rAngle = L.rotorAngle !== undefined ? L.rotorAngle : (time * 28);
      for (const r of rotors) r.group.rotation.z = rAngle * r.dir;
    }
  });
});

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

/* ═══════════════════════════════════════════════════════════════════════
 * 8. CONDUCENTE: movimento automatico e logica degli incroci
 * ═══════════════════════════════════════════════════════════════════════ */
class Driver {
  constructor(network, events) {
    this.net = network;
    this.events = events;
    this.edge = null; this.dir = 1; this.s = 0;
    this.prev = null;                // arco precedente (per il beccheggio a cavallo dei nodi)
    this.speed = 0;
    this.running = false;
    this.paused = false;             // in pausa il mezzo frena e resta fermo
    this.pace = 1;                   // ritmo del mezzo scelto (VEHICLES[].pace)
    this.top = 30 / 3.6;             // blocco 4.4: velocità massima del mezzo (m/s) e accelerazione [normale, a tavoletta]
    this.accel = [2, 4];
    this.boosting = false;           // acceleratore premuto (Shift o il pulsante; a piedi si corre, blocco 4.6)
    this.boost = 0;                  // quanto è inserito, da 0 a 1 (sale e scende piano)
    this.decision = null;            // { node, options[], selected, straight }
    this.odometer = 0;
    // A piedi (blocco G): si muove la figurina, il mezzo resta parcheggiato (`car`) all'imbocco
    // del tratto pedonale e poi aspetta al tratto carrabile d'uscita.
    this.onFoot = false;
    this.car = null;                 // { edge, dir, s, pos, yaw, pitch } del mezzo parcheggiato
    this.hold = 0;                   // s di sosta per scendere o risalire
    // Blocco M2: soste a piedi (la panchina davanti al Monumento ai Caduti): la figurina si siede e
    // aspetta il pulsante «torna al mezzo».
    this.sitting = null;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yawRate = 0;
    this.tour = null;                // blocco N8: stato del giro guidato dei monumenti
    this._ahead = new THREE.Vector3();
    this._behind = new THREE.Vector3();
  }

  /** Avvia il giro guidato automatico tra i monumenti. */
  startTour(stops, startIndex = 0) {
    this.tour = { stops, index: startIndex, active: true, visiting: false, visitTimer: 0 };
    this.events.emit('tour:start', { stop: stops[startIndex], index: startIndex, driver: this });
  }

  /** Interrompe il giro guidato tornando alla guida libera. */
  stopTour() {
    if (!this.tour) return;
    this.tour.active = false;
    this.tour.visiting = false;
    this.events.emit('tour:stop', this);
  }

  /** Salta manualmente alla tappa successiva del giro. */
  nextTourStop() {
    if (!this.tour?.active) return;
    this.tour.visiting = false;
    this.tour.index = (this.tour.index + 1) % this.tour.stops.length;
    this.events.emit('tour:update', { stop: this.tour.stops[this.tour.index], index: this.tour.index, driver: this });
  }

  /** Colloca l'auto su un arco, ferma. */
  place(edge, dir, s) {
    const wasOnFoot = this.onFoot;
    if (this.sitting) this.events.emit('stand', this);
    Object.assign(this, { edge, dir, s, prev: null, decision: null, speed: 0, onFoot: false, car: null, hold: 0, sitting: null });
    if (wasOnFoot) this.events.emit('foot', this);
    this.#updatePose(1, true);
    this.events.emit('decision:close', this);
    this.events.emit('edge', this);
  }

  start() { this.running = true; }

  /** Pausa: il mezzo frena fino a fermarsi. */
  pause() { this.paused = true; }
  resume() { this.paused = false; }

  /** Vero quando il mezzo è fermo del tutto. */
  get stopped() { return this.speed < 0.02; }

  get remaining() { return this.edge.length - this.s; }

  /**
   * Pendenza media dei prossimi `ahead` metri sulla via (blocco N1, per la camera): dislivello sulla
   * distanza in pianta; se la via finisce prima, il tratto che resta più quello alle spalle.
   */
  gradeAhead(ahead = 25) {
    const e = this.edge;
    if (!e || this.onFoot || this.dir === 0) return 0;
    const s1 = Math.min(e.length, this.s + ahead), s0 = Math.max(0, s1 - ahead);
    if (s1 - s0 < 6) return 0;
    const A = this.net.pointAt(e, this.dir, s0, this._ga ??= new THREE.Vector3()), B = this.net.pointAt(e, this.dir, s1, this._gb ??= new THREE.Vector3());
    return (B.y - A.y) / (Math.hypot(B.x - A.x, B.z - A.z) || 1);
  }

  update(dt) {
    if (this.running) this.#advance(dt);
    this.#updatePose(dt, false);
  }

  /** Torna al mezzo dalla sosta: il mezzo riparte da dove era parcheggiato (blocco M2). */
  backToCar() {
    if (!this.sitting) return false;
    const c = this.car;
    if (!c) { this.standUp(); return false; }
    this.place(c.edge, c.dir, c.s);
    return true;
  }

  /** Si alza dalla panchina e riprende il percorso a piedi. */
  standUp() {
    if (!this.sitting) return;
    this.sitting.until = this.odometer + 25;                      // non si risiede subito sulla stessa panchina
    this.sitting = null;
    this.events.emit('stand', this);
  }

  #advance(dt) {
    const D = CONFIG.drive;
    if (this.sitting) { this.speed = 0; return; }                 // seduti in panchina: si aspetta il pulsante
    // A velocità più alta il cartello si apre prima, in proporzione: il tempo per scegliere non cambia.
    // (blocco 4.4: e comunque in tempo per frenare fino all'incrocio)
    if (!this.decision && this.remaining <= Math.max(D.decisionDistance * Math.max(1, this.speed / (D.cruiseSpeed * this.pace)), this.speed ** 2 / (2 * D.brake) + D.slowDistance + 10)) this.#openDecision();
    const next = this.nextChoice;
    // Il prossimo tratto si fa a piedi: il mezzo si ferma a parkGap metri dall'imbocco.
    const parking = !this.onFoot && !this.edge.walk && !!next?.edge.walk;
    const room = this.remaining - D.parkGap;

    if (this.hold > 0) {
      this.hold -= dt;                                            // si scende o si risale
      this.speed = 0;
    } else if (this.paused) {
      this.speed = Math.max(0, this.speed - D.brakeRate * dt);   // frenata decisa ma morbida
    } else {
      // Blocco N8: gestione del giro guidato dei monumenti
      if (this.tour?.active) {
        const stop = this.tour.stops[this.tour.index];
        if (stop && stop.at) {
          const carE = this.position.x, carN = -this.position.z;
          const d = Math.hypot(carE - stop.at[0], carN - stop.at[1]);
          if (d < (stop.radius ?? 24) && !this.tour.visiting) {
            this.tour.visiting = true;
            this.tour.visitTimer = 0;
            this.events.emit('tour:arrive', { stop, index: this.tour.index, driver: this });
          }
        }
        if (this.tour.visiting) {
          this.tour.visitTimer += dt;
          if (this.tour.visitTimer > 7.5) {
            this.nextTourStop();
          }
        }
      }

      // Velocità obiettivo: crociera, ponte, rallentamento agli incroci con scelta, passo a piedi.
      const base = (this.edge.bridge ? D.bridgeSpeed : D.cruiseSpeed) * this.pace;
      // Acceleratore: non a piedi, non nelle gocce; dal blocco 4.5 anche con la scelta aperta (si tira dritto,
      // e se nel frattempo non si è scelto altro la selezione resta sulla via più dritta).
      const fly = this.#flying, d = this.decision;
      if (fly && d && !d.manual && d.selected !== d.fast) { d.selected = d.fast; this.events.emit('decision:change', this); }
      const boost = this.boosting && !this.onFoot && !this.edge.turn && !parking && (fly || !(d?.options.length > 1));
      this.boost += ((boost ? 1 : 0) - this.boost) * damp(D.boostRate, dt);
      // blocco 4.4: verso la velocità massima del mezzo, entro il limite della strada
      let target = base + Math.max(0, Math.min(this.top, Driver.limit(this.edge)) - base) * this.boost;
      // …e sopra la crociera si frena in tempo per la via dopo (o per l'incrocio con la scelta)
      let braking = false;
      if (target > base || this.speed > base + 1) {
        const sel = this.nextChoice, next = sel?.edge, junction = d?.options.length > 1 && !fly;
        // blocco 4.5: con l'acceleratore all'incrocio si arriva alla velocità della svolta (cornerSpeed)
        const vEnd = junction ? D.junctionSpeed : next ? (next.turn ? 4.5 : Math.max(base, Math.min(this.top, Driver.limit(next), this.boosting ? Driver.cornerSpeed(sel.angle) : Infinity) * (this.boosting ? 1 : 0))) : null;
        if (vEnd !== null) {
          const cap = Math.max(base, Math.sqrt(vEnd ** 2 + 2 * D.brake * Math.max(0, this.remaining - (junction ? D.slowDistance : 0))));
          braking = cap < this.speed;
          target = Math.min(target, cap);
        }
      }
      if (this.edge.turn) target = Math.min(target, 4.5);
      if (d?.options.length > 1 && !fly && this.remaining < D.slowDistance) target = Math.min(target, D.junctionSpeed * Math.min(1, this.pace));
      if (this.onFoot) target = this.boosting && !this.sitting && !this.tour?.active ? D.runSpeed : D.walkSpeed;   // blocco 4.6: di corsa
      if (this.tour?.visiting) target = Math.min(target, 2.5);
      let dv = (target - this.speed) * damp(D.accelRate * (this.onFoot ? 2 : 1), dt);
      // blocco 4.4: accelerazione e frenata di un mezzo vero (a tavoletta cala con la velocità)
      // lasciato l'acceleratore rallenta col freno motore; frena davvero solo per arrivare lento all'incrocio
      // blocco 4.5: quando deve frenare segue la curva di frenata (prima la inseguiva in ritardo e arrivava lungo)
      if (braking && !this.onFoot) dv = Math.min(dv, target - this.speed);
      if (!this.onFoot) dv = clamp(dv, -(braking || this.speed < base + 1 ? D.brake * 1.4 : 2.2) * dt, (this.boost > 0.3 ? this.accel[1] * (1 - 0.8 * (this.speed / this.top) ** 2) : this.accel[0]) * dt);
      this.speed += dv;
      if (parking) this.speed = Math.min(this.speed, Math.sqrt(2 * D.parkBrake * Math.max(0, room)) + 0.3);
    }

    let ds = this.speed * dt;
    if (parking && ds >= room - 0.25) {                           // arrivato all'imbocco: si scende
      ds = Math.max(0, room);
      this.s += ds;
      this.odometer += ds;
      this.#park(this.edge, this.dir, this.s);
      Object.assign(this, { onFoot: true, hold: D.stepOut, speed: 0 });
      this.events.emit('foot', this);
      return;
    }
    // A piedi, il mezzo aspetta già sul tratto carrabile che si è scelto dopo quello pedonale.
    if (this.onFoot && this.edge.walk && next && !next.edge.walk && !(this.car.exit && this.#carOn(next.edge, next.dir))) {
      this.#park(next.edge, next.dir, Math.min(D.parkGap, next.edge.length * 0.5), true);
    }
    // Arrivati al mezzo: si risale e si riparte.
    if (this.onFoot && this.car?.exit && !this.edge.walk && this.#carOn(this.edge, this.dir) && this.s + ds >= this.car.s) {
      ds = Math.max(0, this.car.s - this.s);
      this.s += ds;
      this.odometer += ds;
      Object.assign(this, { onFoot: false, car: null, hold: D.stepIn, speed: 0 });
      this.events.emit('foot', this);
      return;
    }

    // Sosta in panchina (blocco M2): passando davanti alla panchina la figurina si ferma e si siede.
    if (this.onFoot && this.edge.soste) {
      for (const st of this.edge.soste) {
        const at = this.dir > 0 ? st.u : this.edge.length - st.u;
        if (this.s <= at && this.s + ds > at && !(this.odometer < st.sosta.until)) {
          this.odometer += at - this.s;
          this.s = at;
          this.speed = 0;
          this.sitting = st.sosta;
          this.decision = null;
          this.events.emit('decision:close', this);
          this.events.emit('sit', this);
          return;
        }
      }
    }

    this.s += ds;
    this.odometer += ds;

    // Attraversamento del nodo: il resto della distanza passa al nuovo arco.
    while (this.s >= this.edge.length) {
      const overflow = this.s - this.edge.length;
      if (!this.decision) this.#openDecision();
      const choice = this.decision.options[this.decision.selected];
      this.prev = { edge: this.edge, dir: this.dir };
      this.edge = choice.edge; this.dir = choice.dir; this.s = overflow;
      this.decision = null;
      // A piedi su un tratto carrabile senza il mezzo (scelta cambiata all'ultimo): il mezzo arriva lì.
      if (this.onFoot && !this.edge.walk && !(this.car?.exit && this.#carOn(this.edge, this.dir))) this.#park(this.edge, this.dir, Math.min(this.s + D.parkGap, this.edge.length * 0.9), true);
      this.events.emit('decision:close', this);
      this.events.emit('edge', this);
    }
  }

  /** Parcheggia il mezzo sull'arco `edge` a `s` metri (nel verso `dir`), allineato alla via; `exit`: aspetta all'uscita. */
  #park(edge, dir, s, exit = false) {
    const at = (d, out) => this.net.pointAt(edge, dir, clamp(s + d, 0, edge.length), out);
    const pos = at(0, new THREE.Vector3());
    at(1.5, this._ahead);
    at(-1.5, this._behind);
    const dx = this._ahead.x - this._behind.x, dz = this._ahead.z - this._behind.z;
    this.car = { edge, dir, s, exit, pos, yaw: Math.atan2(dx, dz), pitch: Math.atan2(this._ahead.y - this._behind.y, Math.hypot(dx, dz) || 1) };
    this.events.emit('park', this);
  }

  /** Vero se il mezzo è parcheggiato su `edge`, rivolto nel verso `dir`. */
  #carOn(edge, dir) { return this.car?.edge === edge && this.car.dir === dir; }

  /** Scostamento laterale della figurina (m, verso destra): accanto alla portiera quando è vicina al mezzo. */
  get footSide() {
    if (!this.onFoot || !this.#carOn(this.edge, this.dir)) return 0;
    return 1.3 * (1 - smoothstep(0, 3.2, Math.abs(this.s - this.car.s)));
  }

  /**
   * Calcola le uscite del prossimo incrocio, ordinate da sinistra a destra
   * secondo l'angolo di svolta reale, e preseleziona la più dritta.
   */
  #openDecision() {
    const node = this.net.endNode(this.edge, this.dir);
    const inDir = this.net.headingIn(this.edge, this.dir);
    const options = this.net.exits(node, this.edge).map((o) => ({
      ...o,
      angle: this.net.signedTurn(inDir, this.net.headingOut(o.edge, o.dir)),
      label: this.net.signName(o.edge, o.dir),
      sub: o.edge.turn ? 'inversione' : `${o.edge.walk && !this.onFoot ? 'a piedi · ' : this.onFoot && !o.edge.walk ? 'al mezzo · ' : ''}${this.net.destLabel(o.edge, o.dir)}`,
      walk: o.edge.walk,
    }));
    options.sort((a, b) => b.angle - a.angle);
    let straight = 0;
    options.forEach((o, i) => { if (Math.abs(o.angle) < Math.abs(options[straight].angle)) straight = i; });
    const bridge = options.findIndex((o) => o.edge.bridge);             // il Ponte Acquedotto ha la precedenza
    if (bridge >= 0) straight = bridge;

    // Blocco N8: selezione automatica della direzione verso la tappa attiva del tour
    if (this.tour?.active) {
      const stop = this.tour.stops[this.tour.index];
      if (stop?.at) {
        let bestCost = Infinity, bestIdx = straight;
        for (let i = 0; i < options.length; i++) {
          const o = options[i];
          const p = this.net.pointAt(o.edge, o.dir, Math.min(12, o.edge.length * 0.5), this._ahead);
          const endN = o.dir > 0 ? o.edge.b : o.edge.a;
          let cost = Math.hypot(p.x - stop.at[0], -p.z - stop.at[1]) + Math.hypot(endN.e - stop.at[0], endN.n - stop.at[1]) * 0.5;
          if (o.edge.turn && options.length > 1) cost += 80;
          if (!this.onFoot && o.edge.walk && (stop.radius ?? 24) < 30) {
            cost -= 15;
          } else if (!this.onFoot && o.edge.walk) {
            cost += 35;
          }
          if (cost < bestCost) {
            bestCost = cost;
            bestIdx = i;
          }
        }
        straight = bestIdx;
      }
    }

    // Blocco 4.5: con l'acceleratore si tira dritto sulla via carrabile più dritta (niente gocce né tratti a piedi)
    let fast = -1;
    options.forEach((o, i) => { if (!o.walk && !o.edge.turn && (fast < 0 || Math.abs(o.angle) < Math.abs(options[fast].angle))) fast = i; });
    if (fast < 0 || this.onFoot) fast = straight;
    if (this.#flying) straight = fast;
    this.decision = { node, options, selected: straight, straight, fast, manual: false };
    if (options.length > 1) this.events.emit('decision:open', this);
  }

  /** Sposta la selezione: −1 = verso sinistra, +1 = verso destra. */
  steer(delta) {
    const d = this.decision;
    if (!d || d.options.length < 2) return;
    const next = clamp(d.selected + delta, 0, d.options.length - 1);
    if (next !== d.selected) { d.selected = next; d.manual = true; this.events.emit('decision:change', this); }
  }

  /** Seleziona direttamente un'uscita (clic o tocco su un cartello). */
  choose(index) {
    const d = this.decision;
    if (!d || index < 0 || index >= d.options.length) return;
    d.selected = index;
    d.manual = true;
    this.events.emit('decision:change', this);
  }

  chooseStraight() { if (this.decision) this.choose(this.decision.straight); }

  /** Arco su cui si viaggerà dopo l'incrocio (per minimappa e anticipo di sterzo). */
  get nextChoice() { return this.decision ? this.decision.options[this.decision.selected] : null; }

  /** Blocco 4.5: con l'acceleratore premuto (non a piedi, non nel giro guidato) agli incroci si tira dritto. */
  get #flying() { return this.boosting && !this.onFoot && !this.tour?.active; }

  /** Blocco 4.5: velocità (m/s) per prendere una svolta di `angle` radianti all'incrocio; quasi dritto, nessun limite. */
  static cornerSpeed(angle) {
    const a = Math.min(Math.abs(angle), 2.6), D = CONFIG.drive;
    return a < 0.02 ? Infinity : Math.max(D.junctionSpeed, Math.sqrt(D.lateral * 8 / Math.tan(a / 2)));
  }

  /** Blocco 4.4: limite di velocità della via (m/s), dalla zona e dalla classe (CONFIG.drive.limits). */
  static limit(edge) {
    if (edge._limit !== undefined) return edge._limit;
    const L = CONFIG.drive.limits, k = Math.floor(edge.count / 2) * 3, e = edge.samples[k], n = -edge.samples[k + 2];
    const kmh = edge.bridge ? 30 : Tiles.inZ0(e, n) ? L.z0 : edge.dirt ? L.dirt : (edge.urban ? L.city : L.country)[edge.cls] ?? 50;
    return (edge._limit = kmh / 3.6);
  }

  /** Punto a `dist` metri più avanti, proseguendo sull'uscita selezionata. */
  #pointAhead(dist, out) {
    const rem = this.remaining;
    if (dist <= rem) return this.net.pointAt(this.edge, this.dir, this.s + dist, out);
    const next = this.nextChoice;
    if (!next) return this.net.pointAt(this.edge, this.dir, this.edge.length, out);
    return this.net.pointAt(next.edge, next.dir, Math.min(dist - rem, next.edge.length), out);
  }

  /** Punto a `dist` metri più indietro, eventualmente sull'arco precedente. */
  #pointBehind(dist, out) {
    if (dist <= this.s || !this.prev) return this.net.pointAt(this.edge, this.dir, Math.max(0, this.s - dist), out);
    const p = this.prev;
    return this.net.pointAt(p.edge, p.dir, Math.max(0, p.edge.length - (dist - this.s)), out);
  }

  /** Posizione e orientamento dell'auto, con sterzo "anticipato" e smorzato. */
  #updatePose(dt, snap) {
    const D = CONFIG.drive;
    this.net.pointAt(this.edge, this.dir, this.s, this.position);
    // blocco 4.5: più si va forte, più lontano guarda (a 180 km/h i piccoli angoli della via non fanno sbandare)
    const fast = Math.max(0, this.speed - D.cruiseSpeed);
    this.#pointAhead(D.yawLookahead + fast * 0.22, this._ahead);
    if (this.sitting) this._ahead.copy(this.sitting.look);          // in panchina si guarda il monumento
    const dx = this._ahead.x - this.position.x, dz = this._ahead.z - this.position.z;
    if (dx * dx + dz * dz > 1e-6) {
      const target = Math.atan2(dx, dz);
      const delta = snap ? angleDiff(this.yaw, target) : angleDiff(this.yaw, target) * damp(D.yawSmoothing, dt);
      this.yaw += delta;
      const rate = dt > 0 ? delta / dt : 0;
      this.yawRate += (rate - this.yawRate) * (snap ? 1 : damp(6, dt));
    }
    this.#pointAhead(3.6 + fast * 0.15, this._ahead);
    this.#pointBehind(3.6 + fast * 0.15, this._behind);
    const run = Math.hypot(this._ahead.x - this._behind.x, this._ahead.z - this._behind.z) || 1;
    const pitch = Math.atan2(this._ahead.y - this._behind.y, run);
    this.pitch += (pitch - this.pitch) * (snap ? 1 : damp(4.2, dt));
    const targetRoll = snap ? 0 : clamp(this.yawRate * this.speed * 0.0022, -0.035, 0.035);
    this.roll += (targetRoll - this.roll) * (snap ? 1 : damp(3.5, dt));
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /**
   * Strumento per sviluppatori: simula `seconds` di guida con scelte casuali
   * e verifica che l'auto non resti mai bloccata. Restituisce statistiche.
   */
  simulate(seconds, { step = 1 / 30, random = Math.random } = {}) {
    const visited = new Set(), nodes = new Set();
    const wasRunning = this.running;
    this.running = true;
    let stuck = 0, lastOdo = this.odometer;
    for (let t = 0; t < seconds; t += step) {
      if (this.decision && random() < 0.08) this.choose(Math.floor(random() * this.decision.options.length));
      if (this.sitting) random() < 0.5 ? this.backToCar() : this.standUp();      // in panchina: si torna al mezzo o si riparte a piedi
      this.update(step);
      visited.add(this.edge.id);
      nodes.add(this.net.endNode(this.edge, this.dir).id);
      stuck = this.odometer - lastOdo < 1e-4 ? stuck + step : 0;
      lastOdo = this.odometer;
      if (stuck > 2) throw new Error(`Auto bloccata su ${this.edge.id}`);
    }
    this.running = wasRunning;
    return { edges: visited.size, of: this.net.edges.length, nodes: nodes.size, ofNodes: this.net.nodes.length, km: (this.odometer / 1000).toFixed(2) };
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 8b. MONGOLFIERA (blocco M3): il giro fisso e il volo. Eccezione approvata come il
 *     Ponte Acquedotto: vola su un giro fisso e non segue le vie.
 * ═══════════════════════════════════════════════════════════════════════ */

/**
 * Il giro: curva chiusa (Catmull-Rom centripeta) sui punti di CONFIG.balloon.tour, campionata ogni 5 m
 * con la quota. Tra un punto e l'altro la quota dal suolo passa morbida; al decollo sale svelta e
 * all'atterraggio scende fino a terra. Fuori dal decollo e dall'atterraggio la quota non scende mai sotto
 * 30 m sopra il punto più alto (tetti, cime dei monumenti, terreno) entro 40 m, e le salite sono dolci.
 */
const Volo = {
  step: 5,
  L: 0,
  pts: null,            // Float32Array [est, nord, quota] per campione
  ground: null,         // quota del terreno sotto ogni campione
  need: null,           // quota minima chiesta (−Infinity al decollo e all'atterraggio)

  init(landmarks) {
    const B = CONFIG.balloon, T = B.tour, N = T.length, D = 40;
    const curve = new THREE.CatmullRomCurve3(T.map(([e, n]) => new THREE.Vector3(e, 0, -n)), true, 'centripetal');
    curve.arcLengthDivisions = N * D;
    const lens = curve.getLengths(N * D), L = lens[N * D];
    const sAt = T.map((_, i) => lens[i * D]).concat([L]);
    /** Quota dal suolo a s metri: morbida tra i punti; al decollo sale svelta, all'atterraggio scende a terra. */
    const quota = (s) => {
      let i = 0;
      while (i < N - 1 && s > sAt[i + 1]) i++;
      const u = clamp((s - sAt[i]) / (sAt[i + 1] - sAt[i]), 0, 1), q0 = T[i][2], q1 = T[(i + 1) % N][2];
      if (i === 0) return q1 * (1 - (1 - u) ** 2.2);
      if (i === N - 1) return q0 * (1 - u ** 2.2);
      return lerp(q0, q1, smoothstep(0, 1, u));
    };
    const count = Math.round(L / this.step), step = L / count;
    this.L = L;
    this.step = step;
    this.pts = new Float32Array((count + 1) * 3);
    this.ground = new Float32Array(count + 1);
    this.need = new Float32Array(count + 1);
    const tops = landmarks.filter((lm) => lm.labelY !== undefined).map((lm) => [lm.at[0], lm.at[1], lm.labelY - (lm.id === 'duomo' ? 2 : 4)]);
    const want = new Float32Array(count + 1), base = new Float32Array(count + 1), w = new Float32Array(count + 1), p = new THREE.Vector3();
    for (let k = 0; k <= count; k++) {
      const s = k * step;
      curve.getPointAt(Math.min(1, s / L), p);
      const e = p.x, n = -p.z, g = Terrain.heightAt(e, n);
      // il punto più alto entro 40 m: terreno, tetti (griglia dei tetti) e cime dei monumenti
      let top = -Infinity;
      for (let dx = -B.radius; dx <= B.radius; dx += 8) for (let dn = -B.radius; dn <= B.radius; dn += 8) {
        if (dx * dx + dn * dn > B.radius * B.radius) continue;
        top = Math.max(top, Terrain.heightAt(e + dx, n + dn), Buildings.roofAt?.(e + dx, n + dn) ?? -Infinity);
      }
      for (const [te, tn, ty] of tops) if (Math.hypot(te - e, tn - n) < B.radius) top = Math.max(top, ty);
      w[k] = smoothstep(0, B.free[0], s) * smoothstep(0, B.free[1], L - s);
      base[k] = g + quota(s);
      this.need[k] = w[k] >= 1 ? top + B.clearance : -Infinity;
      want[k] = Math.max(base[k], this.need[k]);
      this.pts[k * 3] = e; this.pts[k * 3 + 1] = n;
      this.ground[k] = g;
    }
    // salite dolci: massimo su ±60 m, poi media su ±40 m (resta sopra il minimo chiesto)
    const ring = (i) => ((i % count) + count) % count, hi = new Float32Array(count + 1);
    for (let k = 0; k <= count; k++) { let m = -Infinity; for (let j = -12; j <= 12; j++) m = Math.max(m, want[ring(k + j)]); hi[k] = m; }
    for (let k = 0; k <= count; k++) {
      let a = 0;
      for (let j = -8; j <= 8; j++) a += hi[ring(k + j)];
      this.pts[k * 3 + 2] = lerp(base[k], a / 17, w[k]);
    }
    this.pts[count * 3 + 2] = this.pts[2] = this.ground[0];               // a terra al decollo e all'atterraggio
  },

  get count() { return this.ground.length - 1; },

  /** Punto del giro a s metri (in coordinate mondo), con la quota. */
  at(s, out = new THREE.Vector3()) {
    const n = this.count, x = clamp(s, 0, this.L) / this.step, i = Math.min(n - 1, Math.floor(x)), t = x - i, P = this.pts;
    return Geo.toWorld(lerp(P[i * 3], P[i * 3 + 3], t), lerp(P[i * 3 + 1], P[i * 3 + 4], t), lerp(P[i * 3 + 2], P[i * 3 + 5], t), out);
  },

  /** Il punto del giro più vicino a (e, n): { s, d }. */
  nearest(e, n) {
    let best = { s: 0, d: Infinity };
    for (let k = 0; k <= this.count; k++) {
      const d = Math.hypot(this.pts[k * 3] - e, this.pts[k * 3 + 1] - n);
      if (d < best.d) best = { s: k * this.step, d };
    }
    return best;
  },
};

/**
 * Il volo: la mongolfiera avanza sul giro a circa 6,5 m/s (più piano al decollo e all'atterraggio), il
 * pallone gira piano verso la direzione del volo e il bruciatore si accende a tratti, di più in salita.
 * In pausa si ferma sospesa. Alla fine del giro atterra al punto di decollo ed emette `balloon:landed`.
 * Ha le stesse proprietà del conducente che servono a camera, minimappa e schede (position, forward, yaw…).
 */
class Flight {
  constructor(events) {
    this.events = events;
    this.s = 0; this.speed = 0;
    this.running = false; this.paused = false; this.done = false;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0; this.vy = 0; this.pitch = 0;
    this.flame = 0; this.burning = false; this.burnT = 2;
    this.onFoot = false; this.car = null; this.decision = null; this.nextChoice = null; this.edge = null; this.sitting = null;
    this.title = 'In mongolfiera';
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
  }

  /** Mette la mongolfiera a s metri del giro: in volo (`air`, alla velocità di crociera) o ferma. */
  place(s, air = true) {
    Object.assign(this, { s: clamp(s, 0, Volo.L), speed: air ? CONFIG.balloon.speed : 0, done: false });
    this.#pose(0, true);
  }

  start() { this.running = true; }
  pause() { this.paused = true; }
  resume() { this.paused = false; }
  get stopped() { return this.speed < 0.05; }
  /** Vero sul prato del decollo, prima di partire o dopo l'atterraggio. */
  get grounded() { return this.s < 0.5 || this.s > Volo.L - 0.5; }

  update(dt, time = 0) {
    const B = CONFIG.balloon;
    if (this.running && !this.done) {
      // al decollo parte già a un terzo della crociera (sale svelta), all'atterraggio arriva piano
      const ramp = Math.min(clamp(0.35 + this.s / B.ramp[0], 0, 1), clamp((Volo.L - this.s) / B.ramp[1], 0.15, 1));
      this.speed += ((this.paused ? 0 : B.speed * ramp) - this.speed) * damp(this.paused ? 1.6 : 0.9, dt);
      this.s = Math.min(Volo.L, this.s + this.speed * dt);
      if (this.s >= Volo.L - 0.05) {
        Object.assign(this, { s: Volo.L, speed: 0, done: true });
        this.events.emit('balloon:landed', this);
      }
    }
    this.#pose(dt, false);
    // bruciatore: soffi di 1–3 s ogni 4–12 s, e sempre quando sale svelto; a terra solo prima di partire
    if ((this.burnT -= dt) <= 0) {
      this.burning = !this.burning;
      this.burnT = this.burning ? 1.1 + Math.random() * 1.8 : 4 + Math.random() * 8;
    }
    const on = !this.done && (this.burning || this.vy > 0.7);
    this.flame = on ? 0.8 + 0.2 * Math.sin(time * 31) * Math.sin(time * 17.3) : 0;
  }

  #pose(dt, snap) {
    const y0 = this.position.y;
    Volo.at(this.s, this.position);
    Volo.at(Math.min(Volo.L, this.s + 10), this._a);
    Volo.at(Math.max(0, this.s - 10), this._b);
    const dx = this._a.x - this._b.x, dz = this._a.z - this._b.z;
    if (dx * dx + dz * dz > 1) this.yaw += angleDiff(this.yaw, Math.atan2(dx, dz)) * (snap ? 1 : damp(0.35, dt));
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vy = snap || dt <= 0 ? 0 : lerp(this.vy, (this.position.y - y0) / dt, damp(2, dt));
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 8c. V-22 OSPREY: volo libero senza vincoli né percorsi preimpostati.
 *     Controllabile con tastiera su PC (WASD o frecce, Spazio/C per la quota,
 *     Shift per l'acceleratore boost) e con comandi touch dedicati su smartphone.
 * ═══════════════════════════════════════════════════════════════════════ */

class OspreyFlight {
  constructor(events) {
    this.events = events;
    this.position = new THREE.Vector3(-680, 52, 720); // Pianoro di Botromagno con vista aperta sul ponte
    this.forward = new THREE.Vector3(0.85, 0, -0.52).normalize();
    this.velocity = new THREE.Vector3();
    this.yaw = Math.atan2(this.forward.x, this.forward.z);
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.vy = 0;
    this.tilt = Math.PI / 2; // Verticale VTOL
    this.rotorAngle = 0;
    this.rpm = 80;
    this.audioLevel = 0;
    this.running = false;
    this.paused = false;
    this.done = false;
    this.grounded = true;
    this.freeFlight = true;
    this.onFoot = false;
    this.car = null;
    this.decision = null;
    this.nextChoice = null;
    this.edge = null;
    this.sitting = null;
    this.title = 'V-22 Osprey · Volo libero';
    this.input = { throttle: 0, turn: 0, climb: 0, boost: false };
  }

  place(e, n, y = null) {
    const g = Terrain.heightAt(e, n);
    const roof = Buildings.roofAt ? Buildings.roofAt(e, n) : -Infinity;
    const floor = Math.max(g, roof) + 0.9;
    this.position.set(e, y ?? (floor + 35), -n);
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.vy = 0;
    this.grounded = (this.position.y <= floor + 1.2);
    this.tilt = this.grounded ? Math.PI / 2 : 0.35;
  }

  start() {
    this.running = true;
    this.paused = false;
    if (this.grounded) {
      this.vy = 5; // Salita immediata di decollo
      this.grounded = false;
    }
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; }
  get stopped() { return this.speed < 0.1 && Math.abs(this.vy) < 0.1; }

  update(dt, time = 0) {
    if (this.paused || dt <= 0) return;

    const g = Terrain.heightAt(this.position.x, -this.position.z);
    const roof = Buildings.roofAt ? Buildings.roofAt(this.position.x, -this.position.z) : -Infinity;
    const floor = Math.max(g, roof) + 0.9;

    // Regime rotori
    const targetRpm = this.grounded && !this.running ? 25 : this.input.boost ? 140 : 100;
    this.rpm += (targetRpm - this.rpm) * damp(3, dt);
    this.rotorAngle = (this.rotorAngle + this.rpm * dt) % TAU;

    if (this.running) {
      // 1. Virata (Yaw)
      const turnRate = this.input.turn !== 0 ? this.input.turn * 1.5 : 0;
      this.yaw += turnRate * dt;
      this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));

      // 2. Rollio dinamico inclinato in virata
      const targetRoll = -turnRate * Math.min(1, Math.max(0.2, this.speed / 10)) * 0.45;
      this.roll += (targetRoll - this.roll) * damp(4, dt);

      // 3. Velocità e spinta orizzontale
      const maxSpd = this.input.boost ? 68 : 28;
      let targetSpd = this.speed;
      if (this.input.throttle > 0) {
        targetSpd = this.input.boost ? maxSpd : 28;
      } else if (this.input.throttle < 0) {
        targetSpd = -8;
      } else {
        // Se non si preme la spinta, decelera verso l'hovering
        targetSpd = Math.max(0, this.speed - 3.5 * dt);
      }
      this.speed += (targetSpd - this.speed) * damp(this.input.throttle !== 0 ? 2.2 : 1.1, dt);

      // Beccheggio dinamico (muso che si abbassa in spinta)
      const targetPitch = clamp(-this.speed * 0.012 - this.input.throttle * 0.08, -0.3, 0.2);
      this.pitch += (targetPitch - this.pitch) * damp(3.5, dt);

      // Inclinazione gondole (VTOL -> Crociera aereo)
      const targetTilt = clamp(Math.PI / 2 - (this.speed / 50) * (Math.PI * 0.38), 0.15, Math.PI / 2);
      this.tilt += (targetTilt - this.tilt) * damp(2.5, dt);

      // 4. Quota e velocità verticale
      let targetVy = 0;
      if (this.input.climb > 0) targetVy = this.input.boost ? 14 : 7;
      else if (this.input.climb < 0) targetVy = -7;
      else targetVy = (this.grounded ? 0 : Math.sin(time * 1.5) * 0.15);
      this.vy += (targetVy - this.vy) * damp(3, dt);

      // Spostamento libero nello spazio 3D
      this.position.x += this.forward.x * this.speed * dt;
      this.position.z += this.forward.z * this.speed * dt;
      this.position.y += this.vy * dt;

      // Limiti altitudine dal suolo e tetti
      if (this.position.y <= floor + 0.1) {
        this.position.y = floor;
        if (this.vy < 0) this.vy = 0;
        this.grounded = true;
        this.speed *= damp(5, dt);
      } else {
        this.grounded = false;
      }
      if (this.position.y > 380) {
        this.position.y = 380;
        this.vy = Math.min(0, this.vy);
      }
    }

    this.audioLevel = this.grounded && !this.running ? 0.2 : (0.45 + (this.speed / 68) * 0.45 + (this.input.boost ? 0.2 : 0));
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 9. CAMERA CINEMATOGRAFICA
 *    Vetrina (il mezzo fermo, visto dal lato aperto) → inseguimento
 *    dall'alto (vista da plastico), con panoramiche sul canyon e sul ponte.
 *    In pausa la camera sale e gira piano sopra il mezzo.
 *    L'inquadratura può essere spostata (view offset) per restare nella
 *    parte di schermo non coperta dai pannelli.
 * ═══════════════════════════════════════════════════════════════════════ */
/**
 * A PIEDI IN LIBERTÀ (richiesta del committente del 09/12/2026): il visitatore guida la figurina dove
 * vuole, in prima o in terza persona, per guardare i dettagli da vicino. Non segue le vie: si ferma
 * contro le case e davanti ai salti di quota; sulle vie (e sul ponte) cammina alla quota della strada.
 */
class Passeggiata {
  constructor(network) {
    this.net = network;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0; this.pitch = 0; this.fov = 70; this.speed = 0;
    this.view = 'prima';
    this.title = 'A piedi';
    this.keys = new Set();
    this.stick = { x: 0, y: 0 };
  }

  /** La via sotto i piedi in (e, n): { edge, d, y } o null. */
  road(e, n) {
    const c = this.net.closestSample(e, n, (x) => x.turn);
    if (!c || c.d > 14) return null;
    const S = c.edge.samples;
    let best = null;
    for (let i = Math.max(0, c.i - 1); i < Math.min(c.edge.count - 1, c.i + 1); i++) {
      const a = i * 3, b = a + 3, dx = S[b] - S[a], dn = S[a + 2] - S[b + 2];
      const t = clamp(((e - S[a]) * dx + (n + S[a + 2]) * dn) / (dx * dx + dn * dn || 1), 0, 1);
      const d = Math.hypot(e - S[a] - dx * t, n + S[a + 2] - dn * t);
      if (!best || d < best.d) best = { edge: c.edge, d, y: lerp(S[a + 1], S[b + 1], t) };
    }
    return best;
  }

  groundAt(e, n) {
    const r = this.road(e, n);
    return r && r.d < r.edge.width / 2 + 0.4 ? r.y + CONFIG.road.lift : Terrain.heightAt(e, n);
  }

  /** Dentro una casa (con 40 cm di corpo)? Sulla via si passa sempre: androni e archi. */
  blocked(e, n) {
    const r = this.road(e, n);
    if (r && r.d < r.edge.width / 2 - 0.3) return false;
    const R = 0.4;
    return [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]].some(([de, dn]) => Buildings.occupied(e + de, n + dn));
  }

  place(e, n, yaw = this.yaw) {
    this.position.set(e, this.groundAt(e, n), -n);
    this.yaw = yaw; this.pitch = 0; this.speed = 0;
    this.keys.clear();
    this.stick.x = this.stick.y = 0;
    this.#aim();
  }

  look(dx, dy) {
    const k = 0.0042 * (this.fov / 70);
    this.yaw += dx * k;
    this.pitch = clamp(this.pitch + dy * k, -1.2, 1.35);
    this.#aim();
  }

  /** Cannocchiale: rotella o due dita, per avvicinare un dettaglio. */
  zoom(f) { this.fov = clamp(this.fov * f, 22, 78); }

  #aim() { this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  update(dt) {
    const K = this.keys, has = (...k) => k.some((x) => K.has(x)), P = this.position;
    this.yaw += ((has('arrowleft') ? 1 : 0) - (has('arrowright') ? 1 : 0)) * 1.9 * dt;
    this.#aim();
    let f = (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0) - this.stick.y;
    let r = (has('d') ? 1 : 0) - (has('a') ? 1 : 0) + this.stick.x;
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    const run = has('shift') || Math.hypot(this.stick.x, this.stick.y) > 0.97;
    const v = Math.min(1, len) * (run ? 7 : 2.6);
    const ds = v * dt;
    this.speed = 0;
    if (ds < 1e-4) return;
    const de = (this.forward.x * f - this.forward.z * r) / (len > 0 ? Math.min(1, len) : 1) * ds;
    const dn = -(this.forward.z * f + this.forward.x * r) / (len > 0 ? Math.min(1, len) : 1) * ds;
    const e = P.x, n = -P.z, stuck = this.blocked(e, n);
    // contro un muro si scivola lungo il lato libero
    for (const [me, mn] of [[de, dn], [de, 0], [0, dn]]) {
      const l = Math.hypot(me, mn);
      if (l < 1e-4) continue;
      if (!stuck && this.blocked(e + me, n + mn)) continue;
      const y = this.groundAt(e + me, n + mn);
      if (Math.abs(y - P.y) > Math.max(0.55, l * 1.6)) continue;     // muraglioni e dirupo
      P.set(e + me, y, -(n + mn));
      this.speed = l / dt;
      break;
    }
  }
}

class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'showroom';          // showroom | drive | aerial | free | balloon | balloonShow (blocco M3)
    this.view = 'out';               // mongolfiera: 'out' vista esterna, 'in' dalla cesta
    this.look = { yaw: 0, pitch: 0, on: false };   // dalla cesta: dove si guarda trascinando
    this.spin = 0;                   // giro automatico attorno al pallone
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.dims = { length: 4, width: 1.9, height: 1.4 };
    this.chaseYaw = 0;
    this.introT = 0;
    this.t = 0;
    this.side = 1;                   // vetrina: +1 lato sinistro del mezzo, −1 destro
    this.aerialAngle = 0;
    this.lift = 0;                   // m in più sopra i tetti quando le case coprono il mezzo
    this.footMix = 0;                // 0 in auto, 1 a piedi (passaggio morbido)
    this.aim = 0;                    // blocco 4.4: angolo in più attorno al mezzo scelto dal teletrasporto, poi torna a 0
    this.wideT = 0;                  // blocco 4.4: s in cui vale ancora il controllo dei tetti allargato del teletrasporto
    // Camera libera (trascinamento, rotella, pizzico): angolo attorno al mezzo, inclinazione, distanza.
    this.orbit = { on: false, w: 0, yaw: 0, elev: 0.98, dist: 22, quick: false };
    this.auto = { yaw: 0, k: 1, t: 0, shot: 0 };   // giro automatico nei rettilinei
    this.aerialZoom = 1;
    this.pending = true;             // prossimo aggiornamento senza transizione
    this.frame = { x: 0, y: 0, tx: 0, ty: 0 };
    this.vista = { weight: 0, cooldown: 12, kind: null, active: false, dir: new THREE.Vector3(), pos: new THREE.Vector3(), target: new THREE.Vector3() };
    this._chasePos = new THREE.Vector3();
    this._chaseTarget = new THREE.Vector3();
    this._wantPos = new THREE.Vector3();
    this._wantTarget = new THREE.Vector3();
    this._showPos = new THREE.Vector3();
    this._showTarget = new THREE.Vector3();
    this.bridge = null;              // vetrina: { head, along, south } del Ponte Acquedotto
  }

  /** Dimensioni del mezzo inquadrato (la camera si allontana per il trattore). */
  setVehicle(dims) { this.dims = dims; }

  /**
   * Vetrina, a due tempi. Primo piano: la camera ondeggia lentamente attorno al
   * tre quarti posteriore del mezzo fermo, dal lato più aperto (senza case, più
   * in basso), e davanti al mezzo si vede la strada che lo aspetta. Poi, se c'è
   * il ponte (`bridge`: testata est, asse verso ovest e lato sud), un volo a gru
   * porta a un campo lungo dal canyon, da sud-ovest: il Ponte Acquedotto con
   * le arcate su due ordini (in verticale un campo medio sul mezzo vicino alla
   * testata). Poi si torna al primo piano, e così via.
   */
  showroom(driver, bridge = null) {
    this.mode = 'showroom';
    this.t = 0;
    if (bridge) this.bridge = bridge;
    const f = driver.forward, car = driver.position;
    const score = (s) => {
      let v = 0;
      for (const d of [7, 13, 20]) {
        const e = car.x + f.z * s * d, n = -(car.z - f.x * s * d);   // sinistra (s = 1) o destra (s = −1)
        v += (car.y - Terrain.heightAt(e, n)) * 0.15 - (Buildings.occupied(e, n) ? 3 : 0);
      }
      return v;
    };
    this.side = score(1) >= score(-1) ? 1 : -1;
  }

  /** Vetrina: torna subito al primo piano del mezzo (per esempio quando se ne sceglie un altro). */
  showroomCloseUp() { if (this.mode === 'showroom') this.t = 0; }

  /** Pausa: vista dall'alto che gira piano attorno al mezzo. */
  aerial(driver) {
    this.mode = 'aerial';
    this.aerialAngle = Math.atan2(this.pos.x - driver.position.x, this.pos.z - driver.position.z);
  }

  /** Vero mentre la camera è libera (per il pulsante «Segui il mezzo»). */
  get free() { return (this.orbit.on && (this.mode === 'drive' || this.mode === 'balloon' || this.mode === 'heli')) || (this.mode === 'balloon' && this.look.on); }

  /** Mongolfiera (blocco M3): giro largo attorno al pallone, o in vetrina sul prato del decollo (`show`). */
  balloon(show = false) {
    this.mode = show ? 'balloonShow' : 'balloon';
    Object.assign(this.orbit, { on: false, w: 0 });
    Object.assign(this.look, { yaw: 0, pitch: 0, on: false });
    this.t = 0;
    if (show) this.pending = true;
  }

  /** V-22 Osprey: visuale dinamica aerea di volo libero, o in vetrina (`show`). */
  heli(show = false) {
    this.mode = show ? 'heliShow' : 'heli';
    Object.assign(this.orbit, { on: false, w: 0 });
    this.t = 0;
    if (show) this.pending = true;
  }

  /** Passa dalla vista dalla cesta (prima persona) a quella esterna (terza) e viceversa. */
  toggleView() {
    this.view = this.view === 'in' ? 'out' : 'in';
    Object.assign(this.orbit, { on: false, w: 0 });
    Object.assign(this.look, { yaw: 0, pitch: 0, on: false });
    this.pending = true;
  }

  /** Trascinamento di (dx, dy) pixel: gira attorno al mezzo (in pausa, attorno alla vista dall'alto). */
  drag(dx, dy) {
    if (this.mode === 'aerial') { this.aerialAngle -= dx * 0.006; return; }
    if (this.mode === 'balloon' && this.view === 'in') {                 // dalla cesta: ci si guarda attorno
      Object.assign(this.look, { on: true, yaw: this.look.yaw + dx * 0.005, pitch: clamp(this.look.pitch + dy * 0.004, -0.9, 0.5) });
      return;
    }
    if (this.mode === 'balloon') {
      const O = this.orbit, C = CONFIG.camera.balloon, rad = THREE.MathUtils.degToRad;
      if (!O.on) Object.assign(O, { yaw: this.spin, elev: rad(C.elev), dist: C.dist });
      O.on = true;
      O.yaw -= dx * 0.006;
      O.elev = clamp(O.elev + dy * 0.005, rad(-5), rad(80));
      return;
    }
    if (this.mode === 'heli') {
      const O = this.orbit, rad = THREE.MathUtils.degToRad;
      if (!O.on) Object.assign(O, { yaw: 0, elev: rad(18), dist: 28 });
      O.on = true;
      O.yaw -= dx * 0.006;
      O.elev = clamp(O.elev + dy * 0.005, rad(-5), rad(80));
      return;
    }
    if (this.mode !== 'drive') return;
    const O = this.orbit, C = CONFIG.camera.orbit, rad = THREE.MathUtils.degToRad;
    if (!O.on && O.w < 0.05) Object.assign(O, this._current);       // si parte dalla vista di adesso
    O.on = true; O.quick = false;
    O.yaw -= dx * 0.006;
    O.elev = clamp(O.elev + dy * 0.005, rad(C.minElev), rad(C.maxElev));
  }

  /** Zoom (f > 1 allontana): rotella o pizzico. */
  zoom(f) {
    if (this.mode === 'aerial') { this.aerialZoom = clamp(this.aerialZoom * f, 0.45, 2.6); return; }
    if (this.mode === 'balloon' && this.view === 'out') {
      const O = this.orbit, C = CONFIG.camera.balloon;
      if (!O.on) Object.assign(O, { yaw: this.spin, elev: THREE.MathUtils.degToRad(C.elev), dist: C.dist });
      O.on = true;
      O.dist = clamp(O.dist * f, C.minDist, C.maxDist);
      return;
    }
    if (this.mode === 'heli') {
      const O = this.orbit;
      if (!O.on) Object.assign(O, { yaw: 0, elev: THREE.MathUtils.degToRad(18), dist: 28 });
      O.on = true;
      O.dist = clamp(O.dist * f, 12, 100);
      return;
    }
    if (this.mode !== 'drive') return;
    const O = this.orbit, C = CONFIG.camera.orbit;
    if (!O.on && O.w < 0.05) Object.assign(O, this._current);
    O.on = true; O.quick = false;
    O.dist = clamp(O.dist * f, C.minDist, C.maxDist);
  }

  /** «Segui il mezzo»: la camera torna subito dietro (in mongolfiera: al giro automatico, o a guardare avanti). */
  follow() {
    if (this.mode === 'balloon' && this.orbit.on) this.spin = this.orbit.yaw;
    Object.assign(this.orbit, { on: false, quick: true });
    Object.assign(this.look, { yaw: 0, pitch: 0, on: false });
  }

  /** Passa all'inseguimento del mezzo (con un volo di raccordo). */
  startDrive(driver) {
    Object.assign(this.orbit, { on: false, w: 0 });
    this.mode = 'drive';
    this.introT = 0;
    this.chaseYaw = driver.yaw;
  }

  /**
   * Porta subito la camera dietro al mezzo (teletrasporto, strumenti di debug).
   * Blocco 4.4: la camera non parte a ridosso di un tetto o di un cornicione. Tra alcune direzioni
   * attorno al mezzo (dietro e fino a 50° di lato) sceglie quella che deve salire meno perché nessun
   * tetto entro 20 m arrivi alla sua quota (`snapRing` in #roofLift), con una piccola penalità per l'angolo.
   * Il controllo allargato resta per `snapHold` secondi, così la prima inquadratura si tiene mentre compare
   * la scheda; poi l'inseguimento torna dietro al mezzo e scende piano (`aim` e `lift` si smorzano da soli).
   */
  snap(driver) {
    this.mode = 'drive';
    Object.assign(this.orbit, { on: false, w: 0 });
    Object.assign(this.auto, { yaw: 0, k: 1, t: 0, shot: 0 });
    this.introT = 10;
    this.chaseYaw = driver.yaw;
    this.lift = 0;
    this.slope = 0;
    this.sitMix = 0;
    this.vista.weight = 0;
    this.vista.active = false;
    this.wideT = CONFIG.camera.snapHold;
    let best = { aim: 0, cost: Infinity };
    for (const deg of CONFIG.camera.snapAims) {
      this.aim = THREE.MathUtils.degToRad(deg);
      this.lift = 0;
      this.update(0, driver);
      this.update(0, driver);                                   // la seconda passata tiene conto della salita
      const cost = this.lift + Math.abs(deg) * 0.07;           // 50° di lato valgono 3,5 m di salita
      if (cost < best.cost - 0.01) best = { aim: this.aim, cost };
    }
    this.aim = best.aim;
    this.update(0, driver);
    this.update(0, driver);
    this.pos.copy(this._wantPos);
    this.target.copy(this._wantTarget);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
  }

  /** Sposta l'inquadratura di (x, y) pixel sullo schermo (spazio per i pannelli); `now` senza transizione. */
  setFrame(x, y, now = false) {
    Object.assign(this.frame, { tx: x, ty: y });
    if (now) Object.assign(this.frame, { x, y });
  }

  #showroomPose(dt, driver) {
    this.t += dt;
    const { length, height } = this.dims, car = driver.position, f = driver.forward;
    const R = 3.4 + length * 1.3, H = 2.2 + height * 1.2;
    const yaw = driver.yaw + this.side * THREE.MathUtils.degToRad(154 + 16 * Math.sin(this.t * 0.17));
    this._wantPos.set(car.x + Math.sin(yaw) * R, car.y + H, car.z + Math.cos(yaw) * R);
    // in verticale il mezzo resta al centro; sul telefono in orizzontale il pannello è largo e il mezzo
    // deve stare nella parte libera, a destra
    const ahead = this.camera.aspect < 1 ? 3 : innerHeight <= 520 ? 5 : 11;
    this._wantTarget.set(car.x + f.x * ahead, car.y + 0.4, car.z + f.z * ahead);
    if (!this.bridge) return;
    // Campo lungo sul ponte, con un volo a gru tra le due inquadrature (w: 0 primo piano, 1 campo lungo)
    const S = CONFIG.camera.showroom, cycle = S.close + S.move * 2 + S.wide, u = this.t % cycle;
    const w = smoothstep(S.close, S.close + S.move, u) * (1 - smoothstep(cycle - S.move, cycle, u));
    if (w <= 0) return;
    const { head, along, south } = this.bridge, drift = Math.sin(this.t * 0.11) * 3;
    // Dal canyon, a sud-ovest: il ponte intero con le arcate su due ordini, oltre la collina della sponda est.
    // In verticale lo schermo è stretto e il ponte non ci sta col mezzo: un campo medio dalla sponda,
    // il mezzo che scende verso la testata accanto alla Fontana della Stella (blocco M3, pose rifatte).
    const [side, back, up, look, lookUp = -3, lookBack = -2] = this.camera.aspect < 1 ? S.portrait : S.landscape;
    this._showPos.copy(head).addScaledVector(along, side + drift).addScaledVector(south, back).setY(head.y + up);
    this._showTarget.copy(head).addScaledVector(along, look + drift * 0.5).addScaledVector(south, lookBack).setY(head.y + lookUp);
    this._wantPos.lerp(this._showPos, w).y += Math.sin(Math.PI * w) * 9;   // la gru sale sopra le case
    this._wantTarget.lerp(this._showTarget, w);
  }

  #aerialPose(dt, driver) {
    this.aerialAngle += dt * 0.05;
    const big = this.dims.height > 10;                               // la mongolfiera: più lontano, e si guarda il pallone
    const car = driver.position, R = (big ? 64 : 24) * this.aerialZoom;
    this._wantPos.set(car.x + Math.sin(this.aerialAngle) * R, car.y + R * (big ? 0.55 : 1), car.z + Math.cos(this.aerialAngle) * R);
    this._wantPos.y += this.#roofLift(car, this._wantPos);          // mai dentro i tetti delle palazzine
    this._wantTarget.set(car.x, car.y + (big ? 10 : 1), car.z);
  }

  /**
   * Mongolfiera (blocco M3). Vista esterna: giro largo e lento attorno al pallone, un po' dall'alto;
   * trascinando e con la rotella la camera resta dove la si mette, finché non si preme «Segui il mezzo».
   * Dalla cesta: occhi a 1,75 m, si guarda avanti e un po' in basso, con il dondolio della cesta.
   * In vetrina: dal prato, a ovest del pallone, verso il centro storico.
   */
  #balloonPose(dt, flight) {
    const C = CONFIG.camera.balloon, rad = THREE.MathUtils.degToRad, p = flight.position, c = this._bc ??= new THREE.Vector3();
    this.t += dt;
    c.set(p.x, p.y + 11, p.z);                                        // centro del pallone
    if (this.mode === 'balloonShow') {
      const a = -Math.PI / 2 + 0.35 * Math.sin(this.t * 0.12), R = this.camera.aspect < 1 ? 56 : 36;   // in verticale tutto il pallone sopra il pannello
      this._wantPos.set(p.x + Math.sin(a) * R, p.y + 5, p.z + Math.cos(a) * R);
      this._wantTarget.set(p.x, p.y + 9, p.z);
      return;
    }
    if (this.view === 'in') {
      const L = this.look, yaw = flight.yaw + L.yaw, pitch = -rad(C.down) + L.pitch, sway = Math.sin(this.t * 0.7) * 0.012;
      this._wantPos.set(p.x - flight.forward.x * 0.1, p.y + C.eye, p.z - flight.forward.z * 0.1);
      this._wantTarget.set(this._wantPos.x + Math.sin(yaw) * Math.cos(pitch) * 30, this._wantPos.y + Math.sin(pitch + sway) * 30, this._wantPos.z + Math.cos(yaw) * Math.cos(pitch) * 30);
      return;
    }
    const O = this.orbit;
    O.w += ((O.on ? 1 : 0) - O.w) * (dt > 0 ? damp(O.on ? 10 : 2, dt) : 1);
    this.spin += dt * C.rpm * TAU / 60;
    const w = smoothstep(0, 1, O.w);
    const yaw = this.spin + angleDiff(this.spin, O.yaw ?? this.spin) * w, elev = lerp(rad(C.elev), O.elev ?? rad(C.elev), w), dist = lerp(C.dist, O.dist ?? C.dist, w);
    this._wantPos.set(c.x + Math.sin(yaw) * Math.cos(elev) * dist, c.y + Math.sin(elev) * dist, c.z + Math.cos(yaw) * Math.cos(elev) * dist);
    const floor = Math.max(Terrain.heightAt(this._wantPos.x, -this._wantPos.z), Buildings.roofAt?.(this._wantPos.x, -this._wantPos.z) ?? -Infinity) + 6;
    if (this._wantPos.y < floor) this._wantPos.y = floor;
    this._wantTarget.copy(c);
  }

  #chasePose(dt, driver) {
    const C = CONFIG.camera, car = driver.position;
    this.introT += dt;
    this.chaseYaw += angleDiff(this.chaseYaw, driver.yaw) * damp(2.4, dt);
    const fx = Math.sin(this.chaseYaw), fz = Math.cos(this.chaseYaw);
    this.footMix += ((driver.onFoot ? 1 : 0) - this.footMix) * (dt > 0 ? damp(1.4, dt) : 1);
    const m = smoothstep(0, 1, this.footMix);
    const tall = Math.max(0, this.dims.height - 1.4) * 1.5 * (1 - m);   // un po' più in alto per il trattore
    // Vista d'inseguimento in coordinate sferiche attorno al mezzo: angolo (0 = dietro),
    // inclinazione e distanza. Il giro automatico e la camera libera le spostano.
    const back0 = lerp(C.chaseDistance, C.walk.distance, m), up0 = lerp(C.chaseHeight, C.walk.height, m);
    // Blocco N1: in salita e in discesa (oltre il 4% nei prossimi 25 m) la camera scende verso 30°
    // d'inclinazione e si allontana un poco, così la pendenza si vede; nei vicoli resta #roofLift.
    const grade = driver.onFoot || driver.speed < 0.5 ? 0 : Math.abs(driver.gradeAhead(25));
    this.slope = (this.slope ?? 0) + (smoothstep(0.04, 0.1, grade) - (this.slope ?? 0)) * (dt > 0 ? damp(0.8, dt) : 1);
    const sl = this.slope * (1 - m);
    const elev0 = lerp(Math.atan2(up0, back0), THREE.MathUtils.degToRad(C.slopeElev), sl), dist0 = Math.hypot(up0, back0) * (1 + 0.15 * sl);
    this.#updateAuto(dt, driver, elev0, dist0);
    const O = this.orbit, A = this.auto;
    O.w += ((O.on ? 1 : 0) - O.w) * (dt > 0 ? damp(O.on ? 10 : O.quick ? 4 : 2, dt) : 1);
    const w = smoothstep(0, 1, O.w);
    this.wideT = Math.max(0, this.wideT - dt);
    if (this.wideT <= 0) this.aim -= this.aim * damp(0.6, dt);  // blocco 4.4: dopo il teletrasporto torna dietro piano
    const base = A.yaw + this.aim, yawOff = base + angleDiff(base, O.yaw) * w;
    const elev = lerp(elev0 * A.k, O.elev, w), dist = lerp(dist0, O.dist, w);
    this._current = { yaw: yawOff, elev, dist };
    const yaw = this.chaseYaw + yawOff, sy = Math.sin(yaw), cy = Math.cos(yaw);
    // Nei vicoli, se un tetto si mette tra la camera e il mezzo, la camera sale
    // (subito) e si avvicina in pianta, fino a guardare quasi dall'alto; poi scende piano.
    const back = Math.cos(elev) * dist * (1 - 0.5 * this.lift / C.maxLift);
    this.maxLift = lerp(C.maxLift, C.walk.maxLift, m);
    this._chasePos.set(car.x - sy * back, car.y + Math.sin(elev) * dist + tall, car.z - cy * back);
    const need = this.#roofLift(car, this._chasePos);
    this.lift += (need - this.lift) * (dt > 0 ? damp(need > this.lift ? 4 : 0.7, dt) : 1);   // dt = 0: aggancio immediato
    this._chasePos.y += this.lift;
    const look = lerp(C.lookAhead, C.walk.lookAhead, m) * Math.max(0, Math.cos(yawOff)) * (1 - w);
    this._chaseTarget.set(car.x + fx * look, car.y + 0.8, car.z + fz * look);
    // Blocco M2: in panchina la camera arretra un poco e guarda il monumento fino in cima
    this.sitMix = (this.sitMix ?? 0) + ((driver.sitting ? 1 : 0) - (this.sitMix ?? 0)) * (dt > 0 ? damp(1.2, dt) : 1);
    if (this.sitMix > 0.001) {
      const k = smoothstep(0, 1, this.sitMix) * (1 - w), L = driver.sitting?.look ?? this._sitLook;
      if (driver.sitting) this._sitLook = L;
      if (L) {
        this._chaseTarget.lerp((this._sitTop ??= new THREE.Vector3()).set(L.x, L.y + 2.4, L.z), k * 0.9);
        this._chasePos.x -= sy * 3 * k; this._chasePos.z -= cy * 3 * k; this._chasePos.y += 0.6 * k;
      }
    }
    this.#updateVista(dt, driver);
    const wv = smoothstep(0, 1, this.vista.weight);
    this._wantPos.lerpVectors(this._chasePos, this.vista.pos, wv);
    this._wantTarget.lerpVectors(this._chaseTarget, this.vista.target, wv);
  }

  /**
   * Giro automatico: nei rettilinei la camera passa piano da un'inquadratura all'altra attorno
   * al mezzo (tre quarti, fianco, davanti); torna dietro prima degli incroci con scelta, durante
   * le panoramiche, quando il mezzo è fermo o la camera è libera, e dove case alte o vicoli
   * stretti costringerebbero la camera a salire sopra i tetti (lì resta dietro).
   */
  #updateAuto(dt, driver, elev, dist) {
    const A = this.auto, S = CONFIG.camera.auto, rad = THREE.MathUtils.degToRad, car = driver.position;
    const junction = driver.decision?.options.length > 1 && driver.remaining < S.junction;
    const moving = !this.vista.active && !this.orbit.on && driver.speed > 1.5 && this.introT > 4;
    if (moving && (A.t += dt) > S.shots[A.shot][2]) { A.t = 0; A.shot = (A.shot + 1) % S.shots.length; }
    // in pendenza tre quarti e fianco: da lì la salita si vede (blocco N1)
    let [deg, k] = moving && !junction ? ((this.slope ?? 0) > 0.5 ? S.slopeShots[A.shot % S.slopeShots.length] : S.shots[A.shot]) : [0, 1];
    if (deg) {
      const yaw = this.chaseYaw + rad(deg), e = elev * k, back = Math.cos(e) * dist;
      this._showPos.set(car.x - Math.sin(yaw) * back, car.y + Math.sin(e) * dist, car.z - Math.cos(yaw) * back);
      if (this.#roofLift(car, this._showPos) > Math.max(8, this.lift + 3)) [deg, k] = [0, 1];
    }
    const rate = dt > 0 ? damp(junction ? 1.8 : 0.7, dt) : 1;
    A.yaw += angleDiff(A.yaw, rad(deg)) * rate;
    A.k += (k - A.k) * rate;
  }

  /**
   * Quanto deve salire la camera perché la linea di vista verso il mezzo
   * passi sopra tutti i tetti (griglia dei tetti di Buildings.roofAt).
   */
  #roofLift(car, cam) {
    if (!Buildings.roofAt) return 0;
    const y0 = car.y + 1.2, rise = cam.y - y0;
    let need = 0;
    for (let k = 2; k <= 10; k++) {
      const t = k / 10;
      const roof = Buildings.roofAt(lerp(car.x, cam.x, t), -lerp(car.z, cam.z, t));
      if (roof + 0.8 > y0 + t * rise) need = Math.max(need, (roof + 0.8 - y0) / t - rise);
    }
    // …e che la camera stessa non stia a ridosso di un tetto o di una parete:
    // un tetto a pochi metri, alla stessa quota, riempirebbe mezza inquadratura.
    // Blocco 4.4: subito dopo il teletrasporto (`wideT`) si guarda più lontano e con più margine,
    // così la prima inquadratura è libera anche accanto a un campanile o a una casa più alta.
    const wide = this.wideT > 0, ring = wide ? CONFIG.camera.snapRing : [[3, 2.5], [7, 4.5]], dirs = wide ? 16 : 8;
    for (let a = 0; a < dirs; a++) {
      const ca = Math.cos(a * TAU / dirs), sa = Math.sin(a * TAU / dirs);
      for (const [r, gap] of ring) {
        const roof = Buildings.roofAt(cam.x + ca * r, -(cam.z + sa * r));
        if (roof + gap > cam.y) need = Math.max(need, roof + gap - cam.y);
      }
    }
    return Math.min(need, this.maxLift ?? CONFIG.camera.maxLift);
  }

  /** A piedi in libertà: gli occhi a 1,65 m; in terza persona alle spalle, senza entrare nei muri. */
  #walkPose(w) {
    const p = w.position, cp = Math.cos(w.pitch), sp = Math.sin(w.pitch);
    if (w.view === 'prima') {
      this._wantPos.set(p.x, p.y + 1.65, p.z);
      this._wantTarget.set(p.x + w.forward.x * cp * 10, p.y + 1.65 + sp * 10, p.z + w.forward.z * cp * 10);
      return;
    }
    let back = 0.4;
    while (back < 4.4 && !w.blocked(p.x - w.forward.x * (back + 0.4), -(p.z - w.forward.z * (back + 0.4)))) back += 0.4;
    this._wantPos.set(p.x - w.forward.x * back, Math.max(p.y + 2.3 - sp * back, Terrain.heightAt(p.x - w.forward.x * back, -(p.z - w.forward.z * back)) + 0.4), p.z - w.forward.z * back);
    this._wantTarget.set(p.x + w.forward.x * 2, p.y + 1.5 + sp * (back + 2), p.z + w.forward.z * 2);
  }

  #heliPose(dt, heli) {
    const p = heli.position;
    this.t += dt;
    if (this.mode === 'heliShow') {
      const a = heli.yaw + Math.PI * 0.72 + 0.25 * Math.sin(this.t * 0.15);
      const R = this.camera.aspect < 1 ? 45 : 32;
      this._wantPos.set(p.x + Math.sin(a) * R, p.y + 6, p.z + Math.cos(a) * R);
      this._wantTarget.set(p.x, p.y + 2, p.z);
      return;
    }
    const O = this.orbit;
    O.w += ((O.on ? 1 : 0) - O.w) * (dt > 0 ? damp(O.on ? 10 : 2, dt) : 1);
    const w = smoothstep(0, 1, O.w);
    this.chaseYaw += angleDiff(this.chaseYaw, heli.yaw) * damp(3.2, dt);
    const yaw = this.chaseYaw + Math.PI + (O.on ? O.yaw : 0) * w;
    const elev = THREE.MathUtils.degToRad(lerp(16, O.elev ? THREE.MathUtils.radToDeg(O.elev) : 16, w));
    const dist = lerp(26 + Math.min(18, heli.speed * 0.25), O.dist ?? 26, w);
    this._wantPos.set(p.x + Math.sin(yaw) * Math.cos(elev) * dist, p.y + Math.sin(elev) * dist + 2.5, p.z + Math.cos(yaw) * Math.cos(elev) * dist);
    const floor = Math.max(Terrain.heightAt(this._wantPos.x, -this._wantPos.z), Buildings.roofAt?.(this._wantPos.x, -this._wantPos.z) ?? -Infinity) + 2.2;
    if (this._wantPos.y < floor) this._wantPos.y = floor;
    const ahead = Math.min(12, heli.speed * 0.35);
    this._wantTarget.set(p.x + heli.forward.x * ahead, p.y + 1.8, p.z + heli.forward.z * ahead);
  }

  update(dt, driver) {
    if (this.mode !== 'free') {
      if (this.mode === 'showroom') this.#showroomPose(dt, driver);
      else if (this.mode === 'aerial') this.#aerialPose(dt, driver);
      else if (this.mode === 'balloon' || this.mode === 'balloonShow') this.#balloonPose(dt, driver);
      else if (this.mode === 'heli' || this.mode === 'heliShow') this.#heliPose(dt, driver);
      else if (this.mode === 'walk') this.#walkPose(driver);
      else this.#chasePose(dt, driver);
      if (this.pending || this.mode === 'walk' || (this.mode === 'balloon' && this.view === 'in')) {
        this.pos.copy(this._wantPos);
        this.target.copy(this._wantTarget);
        this.pending = false;
      } else if (this.mode === 'drive') {
        const k = lerp(0.8, 4.2, smoothstep(0, 4, this.introT));
        this.pos.lerp(this._wantPos, damp(k, dt));
        this.target.lerp(this._wantTarget, damp(k * 1.5, dt));
      } else {
        this.pos.lerp(this._wantPos, damp(1.8, dt));
        this.target.lerp(this._wantTarget, damp(2.6, dt));
      }
      const ground = Terrain.heightAt(this.pos.x, -this.pos.z);
      if (this.mode !== 'walk' && this.pos.y < ground + 2) this.pos.y = ground + 2;
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.target);
    }
    this.#updateFrame(dt);
  }

  /** Insegue lo spostamento d'inquadratura richiesto, senza scatti. */
  #updateFrame(dt) {
    const F = this.frame, k = damp(4, dt);
    F.x += (F.tx - F.x) * k;
    F.y += (F.ty - F.y) * k;
    const cam = this.camera;
    if (Math.abs(F.x) < 0.5 && Math.abs(F.y) < 0.5 && !F.tx && !F.ty) {
      if (cam.view?.enabled) cam.clearViewOffset();
      return;
    }
    const w = innerWidth, h = innerHeight;
    cam.setViewOffset(w, h, -F.x, -F.y, w, h);
  }

  /** Decide se è il momento di una panoramica e calcola la sua inquadratura. */
  #updateVista(dt, driver) {
    const V = this.vista, edge = driver.edge, car = driver.position;
    V.cooldown -= dt;
    const progress = driver.s / edge.length;
    let want = false;
    if (this.orbit.on) want = false;                                    // camera libera: niente panoramiche
    else if (edge.vista === 'bridge') want = true;
    else if (edge.vista === 'rim') want = (V.active && V.kind === 'rim' && progress < 0.85) || (V.cooldown <= 0 && progress > 0.1 && progress < 0.6);
    if (want) V.kind = edge.vista;
    if (!want && V.active) V.cooldown = CONFIG.camera.vistaCooldown;
    V.active = want;
    V.weight += ((want ? 1 : 0) - V.weight) * damp(want ? 0.9 : 1.2, dt);

    if (V.kind === 'bridge') {
      // Dentro il canyon, 80 m a monte lungo il torrente, poco sopra l'impalcato.
      const along = edge.bridge ? (driver.dir > 0 ? progress - 0.5 : 0.5 - progress) : 0;
      const [pe, pn] = Ravine.river.pointAlong(-24, 297, -80);
      V.pos.copy(Geo.toWorld(pe + along * 18, pn, car.y + 4));
      V.target.set(car.x, car.y - 7, car.z);
    } else if (V.kind === 'rim') {
      // Ripresa "da drone" di tre quarti dall'alto verso il canyon.
      if (V.active) {
        const q = Ravine.side(car.x, -car.z);
        V.dir.set(q.e - car.x, 0, -q.n - car.z).normalize();
      }
      const f = driver.forward;
      V.pos.set(car.x - f.x * 11 - V.dir.x * 4, car.y + 16, car.z - f.z * 11 - V.dir.z * 4);
      V.target.set(car.x + f.x * 12 + V.dir.x * 14, car.y - 10, car.z + f.z * 12 + V.dir.z * 14);
    } else {
      V.pos.copy(this._chasePos);
      V.target.copy(this._chaseTarget);
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 10. MINIMAPPA (Canvas 2D, Nord in alto, centrata sul mezzo)
 *     La mappa è vettoriale: edifici, vie, binari, canyon e uso del suolo
 *     stanno in una griglia spaziale e si disegnano solo nella finestra che
 *     serve. La minimappa tiene in memoria un quadro di 700 m attorno al
 *     mezzo e lo ridisegna quando il mezzo si allontana dal centro.
 *     Toccandola si mette in pausa e si apre la mappa grande.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Colori dell'uso del suolo sulla mappa (COVER), sfumati come una carta turistica. */
const MAP_COVER = ['#efe6d2', '#e8dcc3', '#cfdba6', '#b8cc92', '#f0e2b6', '#dfe2b2', '#e3dcd4', '#dcd6c8', '#c6d99c', '#f3ead6', '#d9dcae', '#e6dcc6', '#a9bf84',
  '#efe6d2', '#efe6d2', '#efe6d2', '#d3d6a2', '#dfe2b2'];   // blocco N5: la vigna (16); N5b: gli uliveti a filari (17)

class MapLayers {
  constructor(network) {
    const [minE, maxE, minN, maxN] = GEO.meta.area;
    this.b = { minE, maxE, minN, maxN };
    this.cell = 120;
    this.grid = new Map();
    const add = (list, item, bb) => {
      for (let i = Math.floor(bb[0] / this.cell); i <= Math.floor(bb[1] / this.cell); i++) {
        for (let j = Math.floor(bb[2] / this.cell); j <= Math.floor(bb[3] / this.cell); j++) {
          const k = i * 4099 + j;
          const c = this.grid.get(k) ?? this.grid.set(k, { b: [], r: [], l: [] }).get(k);
          c[list].push(item);
        }
      }
    };
    // Edifici: centro storico (GEO.buildings) e città moderna
    this.buildings = [
      ...GEO.buildings.map(([kind, , , rings]) => ({ pts: DATA.pairs(rings[0]), kind })),
      ...DATA.city().map((b) => ({ pts: b.rings[0], kind: b.kind === 7 ? 2 : b.kind })),
    ];
    this.buildings.forEach((b, i) => { b.bb = Plane.bbox(b.pts); b.area = Math.abs(Plane.signedArea(b.pts)); add('b', i, b.bb); });
    // Vie: percorribili e decorative, un punto ogni 2 campioni
    const line = (edge) => {
      const pts = [];
      for (let i = 0; i <= edge.count; i += 2) pts.push([edge.samples[i * 3], -edge.samples[i * 3 + 2]]);
      pts.push([edge.samples[edge.count * 3], -edge.samples[edge.count * 3 + 2]]);
      return pts;
    };
    this.roads = [...network.edges, ...network.deco].map((edge) => ({ edge, pts: line(edge), deco: !edge.a.edges }));
    this.roads.forEach((r, i) => add('r', i, Plane.bbox(r.pts)));
    this.rails = (GEO.rails ?? []).map(([, , flat]) => DATA.pairs(flat));
    this.rails.forEach((pts, i) => add('l', i, Plane.bbox(pts)));
    this.river = DATA.pairs(GEO.river);
    // Il canyon: la fascia tra i due cigli
    this.canyon = [...DATA.pairs(GEO.rims.east), ...DATA.pairs(GEO.rims.west).reverse()];
    // Uso del suolo: un'immagine minuscola (un pixel ogni 15 m), stirata sotto il resto
    this.cover = document.createElement('canvas');
    this.cover.width = Relief.cnx; this.cover.height = Relief.cny;
    const cctx = this.cover.getContext('2d'), img = cctx.createImageData(Relief.cnx, Relief.cny);
    const rgb = MAP_COVER.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    for (let j = 0; j < Relief.cny; j++) {
      for (let i = 0; i < Relief.cnx; i++) {
        const c = rgb[Relief.cover[j * Relief.cnx + i]] ?? rgb[0], k = ((Relief.cny - 1 - j) * Relief.cnx + i) * 4;
        const on = World.inZolle(Relief.e0 + (i + 0.5) * Relief.cstep, Relief.n0 + (j + 0.5) * Relief.cstep);   // fuori dalle zolle: trasparente
        img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = on ? 255 : 0;
      }
    }
    cctx.putImageData(img, 0, 0);
  }

  /** Elementi (indici) delle celle che toccano il riquadro [e0, e1, n0, n1]. */
  #query(list, e0, e1, n0, n1) {
    const out = new Set();
    for (let i = Math.floor(e0 / this.cell); i <= Math.floor(e1 / this.cell); i++) {
      for (let j = Math.floor(n0 / this.cell); j <= Math.floor(n1 / this.cell); j++) {
        for (const x of this.grid.get(i * 4099 + j)?.[list] ?? []) out.add(x);
      }
    }
    return out;
  }

  /**
   * Disegna la mappa su `ctx` (w × h pixel): `e0` e `n1` sono l'angolo in alto a sinistra
   * in metri, `ppm` i pixel per metro. A piccola scala le case più piccole si saltano.
   */
  draw(ctx, { e0, n1, ppm, w, h }) {
    const e1 = e0 + w / ppm, n0 = n1 - h / ppm, { minE, maxE, minN, maxN } = this.b;
    const X = (e) => (e - e0) * ppm, Y = (n) => (n1 - n) * ppm;
    const path = (pts, close = false) => {
      ctx.beginPath();
      pts.forEach(([e, n], i) => (i ? ctx.lineTo(X(e), Y(n)) : ctx.moveTo(X(e), Y(n))));
      if (close) ctx.closePath();
    };
    ctx.fillStyle = '#d9ccb0';
    ctx.fillRect(0, 0, w, h);                                           // fuori dalla zolla
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.cover, X(minE), Y(maxN), (maxE - minE) * ppm, (maxN - minN) * ppm);
    ctx.lineCap = ctx.lineJoin = 'round';
    path(this.canyon, true);
    ctx.fillStyle = 'rgba(176, 141, 88, 0.42)'; ctx.fill();
    path(this.river);
    ctx.strokeStyle = '#5f9bb0'; ctx.lineWidth = Math.max(1.5, 3 * ppm); ctx.stroke();
    const tiny = ppm < 0.6 ? 120 : ppm < 1.2 ? 30 : 0;
    for (const i of this.#query('b', e0, e1, n0, n1)) {
      const b = this.buildings[i];
      if (b.area < tiny || b.bb[1] < e0 || b.bb[0] > e1 || b.bb[3] < n0 || b.bb[2] > n1) continue;
      path(b.pts, true);
      ctx.fillStyle = b.kind === 1 || b.kind === 2 ? '#b0613a' : b.kind === 6 || b.kind === 3 || b.kind === 7 ? '#cfc4b2' : '#d6c092';
      ctx.fill();
    }
    const roads = [...this.#query('r', e0, e1, n0, n1)].map((i) => this.roads[i]);
    const width = (r) => Math.max(r.deco ? 0.8 : 1.4, r.edge.width * ppm);
    for (const r of roads) {
      if (r.edge.walk) continue;
      path(r.pts); ctx.strokeStyle = r.deco ? '#b3a58c' : '#8c7a5e'; ctx.lineWidth = width(r) + (ppm > 0.8 ? 1.6 * ppm : 1); ctx.stroke();
    }
    for (const r of roads) {
      path(r.pts);
      if (r.edge.walk) {                                                // percorsi a piedi: tratteggio
        const d = Math.max(2, 2.2 * ppm);
        ctx.setLineDash([d, d]); ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = Math.max(1.2, 1.1 * ppm); ctx.stroke(); ctx.setLineDash([]);
        continue;
      }
      ctx.strokeStyle = r.edge.bridge ? '#e8d2a0' : r.edge.dirt ? '#e3d2ae' : r.deco ? '#f4ecdc' : r.edge.foot ? '#f2e8d0' : '#fffaf0';
      ctx.lineWidth = width(r); ctx.stroke();
    }
    ctx.setLineDash([Math.max(3, 6 * ppm), Math.max(3, 6 * ppm)]);
    for (const i of this.#query('l', e0, e1, n0, n1)) { path(this.rails[i]); ctx.strokeStyle = '#4a4038'; ctx.lineWidth = Math.max(1.2, 1.6 * ppm); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const [, , flat] of GEO.arches ?? []) {                         // archi sulle vie del centro storico
      path(DATA.pairs(flat), true);
      ctx.fillStyle = 'rgba(176, 97, 58, 0.55)'; ctx.fill();
    }
  }
}

class MiniMap {
  constructor(canvas, network) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.net = network;
    this.layers = new MapLayers(network);
    this.b = this.layers.b;
    this.ppm = 2;                                           // pixel per metro nel quadro in memoria
    this.windowM = 300;                                     // metri visibili nella minimappa
    this.color = '#b3261e';                                 // colore del mezzo scelto
    this.span = 700;                                        // metri del quadro in memoria
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = this.span * this.ppm;
    this.center = null;
  }

  /** Ridisegna il quadro in memoria centrato su (e, n). */
  #refresh(e, n) {
    this.center = [e, n];
    const S = this.base.width;
    this.layers.draw(this.base.getContext('2d'), { e0: e - this.span / 2, n1: n + this.span / 2, ppm: this.ppm, w: S, h: S });
  }

  px(e, n) { return [(e - this.center[0] + this.span / 2) * this.ppm, (this.center[1] + this.span / 2 - n) * this.ppm]; }

  #edgePts(edge) {
    const pts = [];
    for (let i = 0; i <= edge.count; i += 2) pts.push([edge.samples[i * 3], -edge.samples[i * 3 + 2]]);
    pts.push([edge.samples[edge.count * 3], -edge.samples[edge.count * 3 + 2]]);
    return pts;
  }

  draw(driver) {
    const ctx = this.ctx, S = this.canvas.width, e = driver.position.x, n = -driver.position.z;
    if (!this.center || Math.hypot(e - this.center[0], n - this.center[1]) > (this.span - this.windowM) / 2 - 20) this.#refresh(e, n);
    const [cx, cy] = this.px(e, n);
    const src = this.windowM * this.ppm;
    ctx.fillStyle = '#efe6d2';
    ctx.fillRect(0, 0, S, S);
    ctx.drawImage(this.base, cx - src / 2, cy - src / 2, src, src, 0, 0, S, S);
    const k = S / src;
    const tr = (pe, pn) => { const [x, y] = this.px(pe, pn); return [(x - cx) * k + S / 2, (y - cy) * k + S / 2]; };
    const stroke = (edge, dash) => {
      ctx.beginPath();
      this.#edgePts(edge).forEach(([pe, pn], i) => { const [x, y] = tr(pe, pn); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    };
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(240, 160, 75, 0.95)'; ctx.lineWidth = 5;
    if (driver.edge) stroke(driver.edge, []);
    const next = driver.nextChoice;
    if (next && driver.decision.options.length > 1) stroke(next.edge, [7, 7]);
    if (this.tour) {                                        // blocco M3: il giro della mongolfiera, tratteggiato
      ctx.beginPath();
      for (let k = 0; k <= Volo.count; k += 2) { const [x, y] = tr(Volo.pts[k * 3], Volo.pts[k * 3 + 1]); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = 'rgba(181, 85, 47, 0.95)'; ctx.lineWidth = 4; ctx.setLineDash([9, 8]); ctx.stroke(); ctx.setLineDash([]);
    }
    // Monumenti
    for (const lm of LANDMARKS) {
      if (lm.card === false) continue;
      const [x, y] = tr(lm.at[0], lm.at[1]);
      if (x < -10 || y < -10 || x > S + 10 || y > S + 10) continue;
      ctx.fillStyle = '#6a3a1c'; ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f0a04b'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill();
    }
    // Mezzo: freccia nel colore della carrozzeria (al centro, o dove aspetta mentre si va a piedi)
    const arrow = (x, y, yaw, scale) => {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(Math.atan2(Math.sin(yaw), -Math.cos(yaw))); ctx.scale(scale, scale);   // 0 = Nord
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath();
      ctx.fillStyle = this.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      ctx.stroke(); ctx.fill();
      ctx.restore();
    };
    if (driver.onFoot && driver.car) {
      const [x, y] = tr(driver.car.pos.x, -driver.car.pos.z);
      arrow(x, y, driver.car.yaw, 0.75);
      // …e al centro la figurina: un pallino con la direzione di marcia
      const f = driver.forward;
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 9, 0, TAU);
      ctx.fillStyle = '#c8553d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(S / 2 + f.x * 18, S / 2 + f.z * 18); ctx.lineTo(S / 2 + f.x * 10 - f.z * 5, S / 2 + f.z * 10 + f.x * 5); ctx.lineTo(S / 2 + f.x * 10 + f.z * 5, S / 2 + f.z * 10 - f.x * 5);
      ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
    } else arrow(S / 2, S / 2, driver.yaw, 1);
    // Nord
    ctx.fillStyle = '#2c2620';
    ctx.font = '600 22px "Barlow Semi Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', S - 24, 34);
    ctx.beginPath(); ctx.moveTo(S - 24, 40); ctx.lineTo(S - 30, 52); ctx.lineTo(S - 18, 52); ctx.closePath(); ctx.fill();
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 10b. MAPPA DELLA PAUSA: tutta la zolla, con zoom e trascinamento.
 *      Si apre sul centro storico; rotella, pizzico o i tasti + e − per lo
 *      zoom, trascinamento (o frecce della tastiera) per spostarsi, "Centro
 *      storico" per tornare. Si tocca un luogo (o un punto di una via) per
 *      sceglierlo, poi "Vai qui": il mezzo si teletrasporta e si riparte.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Luoghi dell'elenco della pausa, per gruppi (id di LANDMARKS; quelli non elencati vanno in "Altri luoghi"). */
const POI_GROUPS = [
  { name: 'Chiese', ids: ['duomo', 'purgatorio', 'gesu', 'sanfrancesco', 'sannicola', 'santasofia', 'santateresa', 'agostino', 'addolorata'] },
  { name: 'Chiese e grotte rupestri', ids: ['sanmichele', 'santalucia', 'stella', 'settecamere'] },
  { name: 'Cinema, teatri e cultura', ids: ['mastrogiacomo', 'centrone', 'teatrovida', 'santomasi', 'sotterranea', 'finia'] },
  { name: 'Palazzi e monumenti', ids: ['orsini'] },
  { name: 'Porte, mura e fontane', ids: ['portasanmichele', 'bastione', 'quattrofontane'] },
  { name: 'Piazze e giardini', ids: ['scacchi', 'pellicciari', 'fondovico', 'hortus', 'repubblica', 'villa'] },
  { name: 'La gravina e il paesaggio', ids: ['belvedere', 'ponte', 'fontana', 'botromagno', 'necropoli', 'scavi', 'padreeterno', 'capotenda'] },
  { name: 'Chiese della città', ids: ['sandomenico', 'spiritosanto', 'buonpastore', 'matteo', 'crocifisso', 'grazie', 'pietropaolo'] },
  { name: 'La città moderna', ids: ['fiera', 'stadio', 'stazionefal', 'stazionefs', 'meninni', 'casinoscacchi', 'caserosa', 'caccia', 'cappuccini', 'robinson', 'caduti', 'madonnina', 'cimitero'] },
  { name: 'Scuole', ids: ['liceotarantino', 'linguistico', 'bachelet', 'padrepio', 'montemurro', 'ingannamorte', 'giovannipaolo', 'arcobaleno', 'benedetto', 'valerio', 'fiore', 'saviofiore', 'soranno', 'santomasiscuola', 'scacchiscuola', 'sgbosco'] },
  { name: 'Fuori dal centro storico', ids: ['castello', 'pip'] },
  { name: 'Il Bosco Difesa Grande', ids: ['bosco', 'quercus', 'vivaio', 'scout', 'picnic'] },
];

class PauseMap {
  constructor(canvas, minimap, landmarks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mm = minimap;
    this.layers = minimap.layers;
    this.landmarks = landmarks;
    this.hover = null;               // luogo sotto il mouse
    this.pick = null;                // scelta: { lm } oppure { at: [est, nord] }
    this.driver = null;
    this.onPick = () => {};
    this.dpr = 1;
    this.view = null;                // { ce, cn, ppm }: centro in metri e pixel (CSS) per metro
    this.pointers = new Map();
    this.gesture = null;
    this.queued = false;
    canvas.addEventListener('pointerdown', (ev) => this.#down(ev));
    canvas.addEventListener('pointermove', (ev) => this.#move(ev));
    canvas.addEventListener('pointerup', (ev) => this.#up(ev));
    canvas.addEventListener('pointercancel', (ev) => { this.pointers.delete(ev.pointerId); this.gesture = null; });
    canvas.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && this.hover) { this.hover = null; this.redraw(); } });
    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const r = canvas.getBoundingClientRect();
      this.zoom(Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0018)), ev.clientX - r.left, ev.clientY - r.top);
    }, { passive: false });
    canvas.addEventListener('keydown', (ev) => {
      const step = 60 / this.view.ppm, moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (moves[ev.key]) { this.view.ce += moves[ev.key][0]; this.view.cn += moves[ev.key][1]; this.#clampView(); this.redraw(); }
      else if (ev.key === '+' || ev.key === '=') this.zoom(1.5);
      else if (ev.key === '-') this.zoom(1 / 1.5);
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    });
  }

  /** Misura della tela in pixel CSS. */
  get size() { return [this.canvas.width / this.dpr, this.canvas.height / this.dpr]; }

  /** Adatta la tela alla sua misura sullo schermo (nitida anche ad alta densità). */
  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    this.dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    if (!this.view) this.home();
    else { this.#clampView(); this.draw(); }
  }

  /** All'apertura della pausa: la vista si centra sul mezzo, con circa 900 m di città attorno. */
  showCar(driver) {
    this.driver = driver;
    if (!this.canvas.width) return;
    const [w] = this.size;
    this.view = { ce: driver.position.x, cn: -driver.position.z, ppm: w / 900 };
    this.#clampView();
    this.draw();
  }

  /** Vista del centro storico (la zona Z0), il pulsante "Centro storico". */
  home() {
    const [a, b, c, d] = GEO.meta.z0, [w, h] = this.size;
    this.view = { ce: (a + b) / 2, cn: (c + d) / 2, ppm: Math.min(w / (b - a), h / (d - c)) };
    this.#clampView();
    this.draw();
  }

  /** Zoom di un fattore attorno al punto (x, y) della tela (pixel CSS; di default il centro). */
  zoom(f, x = this.size[0] / 2, y = this.size[1] / 2) {
    const [w, h] = this.size, V = this.view, [e, n] = this.#toMeters(x, y);
    V.ppm = clamp(V.ppm * f, this.#minPpm(), 8);
    V.ce = e - (x - w / 2) / V.ppm;
    V.cn = n + (y - h / 2) / V.ppm;
    this.#clampView();
    this.redraw();
  }

  /** Il più piccolo zoom: tutta la zolla dentro la mappa. */
  #minPpm() {
    const { minE, maxE, minN, maxN } = this.layers.b, [w, h] = this.size;
    return Math.min(w / (maxE - minE), h / (maxN - minN));
  }

  /** Il centro della vista resta sulla zolla. */
  #clampView() {
    const { minE, maxE, minN, maxN } = this.layers.b, V = this.view;
    V.ppm = clamp(V.ppm, this.#minPpm(), 8);
    V.ce = clamp(V.ce, minE, maxE);
    V.cn = clamp(V.cn, minN, maxN);
  }

  #toMeters(x, y) { const [w, h] = this.size, V = this.view; return [V.ce + (x - w / 2) / V.ppm, V.cn - (y - h / 2) / V.ppm]; }
  xy(e, n) { const [w, h] = this.size, V = this.view; return [((e - V.ce) * V.ppm + w / 2) * this.dpr, ((V.cn - n) * V.ppm + h / 2) * this.dpr]; }

  #local(ev) { const r = this.canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }

  #down(ev) {
    this.canvas.setPointerCapture(ev.pointerId);
    this.pointers.set(ev.pointerId, this.#local(ev));
    const pts = [...this.pointers.values()];
    this.gesture = pts.length === 1
      ? { kind: 'pan', start: pts[0], ce: this.view.ce, cn: this.view.cn, moved: false }
      : { kind: 'pinch', dist: Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) || 1, ppm: this.view.ppm, moved: true };
  }

  #move(ev) {
    if (!this.pointers.has(ev.pointerId)) {
      if (ev.pointerType !== 'mouse') return;
      const lm = this.#hit(...this.#local(ev)).lm ?? null;             // solo passaggio del mouse
      if (lm !== this.hover) { this.hover = lm; this.canvas.style.cursor = lm ? 'pointer' : 'grab'; this.redraw(); }
      return;
    }
    this.pointers.set(ev.pointerId, this.#local(ev));
    const G = this.gesture, pts = [...this.pointers.values()];
    if (!G) return;
    if (G.kind === 'pan' && pts.length === 1) {
      const dx = pts[0][0] - G.start[0], dy = pts[0][1] - G.start[1];
      if (!G.moved && Math.hypot(dx, dy) < 6) return;                    // sotto i 6 px è un tocco
      G.moved = true;
      this.canvas.style.cursor = 'grabbing';
      this.view.ce = G.ce - dx / this.view.ppm;
      this.view.cn = G.cn + dy / this.view.ppm;
      this.#clampView();
      this.redraw();
    } else if (G.kind === 'pinch' && pts.length >= 2) {
      const d = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
      const f = (G.ppm * d / G.dist) / this.view.ppm;
      this.zoom(f, (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    }
  }

  #up(ev) {
    const G = this.gesture, at = this.#local(ev);
    this.pointers.delete(ev.pointerId);
    if (this.pointers.size === 0) {
      this.gesture = null;
      this.canvas.style.cursor = 'grab';
      if (G && G.kind === 'pan' && !G.moved) {                           // tocco: scelta di un luogo o di una via
        this.pick = this.#hit(...at);
        this.redraw();
        this.onPick(this.pick);
      }
    } else if (this.pointers.size === 1) {
      const p = [...this.pointers.values()][0];
      this.gesture = { kind: 'pan', start: p, ce: this.view.ce, cn: this.view.cn, moved: true };
    }
  }

  /** Luogo toccato (entro 20 px) o, altrimenti, il punto in metri. */
  #hit(x, y) {
    let best = null;
    for (const lm of this.landmarks) {
      const [px, py] = this.xy(lm.at[0], lm.at[1]);
      const d = Math.hypot(px / this.dpr - x, py / this.dpr - y);
      if (d < 20 && (!best || d < best.d)) best = { d, lm };
    }
    return best ? { lm: best.lm } : { at: this.#toMeters(x, y) };
  }

  /** Porta un luogo al centro della vista (per esempio quando lo si sceglie dall'elenco). */
  focus(e, n) { this.view.ce = e; this.view.cn = n; this.view.ppm = Math.max(this.view.ppm, 1.4); this.#clampView(); this.redraw(); }

  /** Ridisegno al prossimo fotogramma (trascinamenti e rotella). */
  redraw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.draw(); });
  }

  draw(driver = this.driver) {
    this.driver = driver;
    const { ctx, canvas } = this, k = this.dpr;
    if (!canvas.width || !driver || !this.view) return;
    const [w, h] = this.size, V = this.view;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    this.layers.draw(ctx, { e0: V.ce - w / 2 / V.ppm, n1: V.cn + h / 2 / V.ppm, ppm: V.ppm, w, h });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dot = (x, y, r, fill, ring = '#fff') => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 2 * k; ctx.strokeStyle = ring; ctx.stroke();
    };
    for (const lm of this.landmarks) {
      const [x, y] = this.xy(lm.at[0], lm.at[1]);
      if (x < -20 || y < -20 || x > canvas.width + 20 || y > canvas.height + 20) continue;
      const on = lm === this.hover || lm === this.pick?.lm, major = lm.card !== false;
      dot(x, y, (major ? 6.5 : 4.5) * k * (on ? 1.35 : 1), on ? '#f0a04b' : '#6a3a1c');
      if (major && !on) { ctx.beginPath(); ctx.arc(x, y, 2.6 * k, 0, TAU); ctx.fillStyle = '#f0a04b'; ctx.fill(); }
    }
    if (this.pick?.at) { const [x, y] = this.xy(...this.pick.at); dot(x, y, 5.5 * k, '#f0a04b', '#2c2620'); }
    if (this.mm.tour) {                                     // blocco M3: il giro della mongolfiera, tratteggiato
      ctx.beginPath();
      for (let q = 0; q <= Volo.count; q += 2) { const [x, y] = this.xy(Volo.pts[q * 3], Volo.pts[q * 3 + 1]); q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = 'rgba(181, 85, 47, 0.9)'; ctx.lineWidth = 3 * k; ctx.setLineDash([8 * k, 7 * k]); ctx.stroke(); ctx.setLineDash([]);
    }
    // Il mezzo, nel colore della carrozzeria
    const [cx, cy] = this.xy(driver.position.x, -driver.position.z);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(Math.atan2(driver.forward.x, -driver.forward.z)); ctx.scale(k, k);
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = this.mm.color; ctx.fill();
    ctx.restore();
    // Nome del luogo sotto il mouse o scelto
    const lm = this.hover ?? this.pick?.lm;
    if (lm) {
      const [x, y] = this.xy(lm.at[0], lm.at[1]);
      ctx.font = `600 ${13 * k}px "Barlow Semi Condensed", sans-serif`;
      const tw = ctx.measureText(lm.name).width + 12 * k, th = 21 * k;
      const bx = clamp(x - tw / 2, 4 * k, canvas.width - tw - 4 * k), by = Math.max(4 * k, y - th - 12 * k);
      ctx.fillStyle = 'rgba(44, 38, 32, 0.92)';
      ctx.fillRect(bx, by, tw, th);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(lm.name, bx + 6 * k, by + th / 2 + 0.5 * k);
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 11. INTERFACCIA (DOM): scelta del mezzo, targa, cartelli, schede,
 *     etichette, menu di pausa, dissolvenze
 * ═══════════════════════════════════════════════════════════════════════ */
class UI {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      start: $('start'), startPanel: $('start-panel'), btnStart: $('btn-start'), btnTourStart: $('btn-tour-start'), status: $('status'),
      startPicker: $('start-picker'), startPickerLabel: $('start-picker-label'), controlsHint: $('controls-hint'), lede: $('start-lede'),
      btnFollow: $('btn-follow'), btnBench: $('btn-bench'), btnBenchLabel: $('btn-bench-label'), btnView: $('btn-view'), btnViewLabel: $('btn-view-label'), btnRadio: $('btn-radio'), radioLabel: $('radio-label'), btnNext: $('btn-next'), radioVol: $('radio-vol'),
      btnEngine: $('btn-engine'), engineLabel: $('engine-label'), engineVol: $('engine-vol'),
      btnPostcard: $('btn-postcard'), postcardLabel: $('postcard-label'),
      btnFullscreen: $('btn-fullscreen'), fsLabel: $('fs-label'), fsEnter: $('fs-icon-enter'), fsExit: $('fs-icon-exit'),
      btnLang: $('btn-lang'), langCurrent: $('lang-current'), btnLangIt: $('btn-lang-it'), btnLangEn: $('btn-lang-en'),
      creditLabel: $('credit-label'), btnAboutLabel: $('btn-about-label'),
      tourHud: $('tour-hud'), tourHudInfo: $('tour-hud-info'), btnTourSkip: $('btn-tour-skip'), btnTourExit: $('btn-tour-exit'),
      toast: $('toast'),
      hud: $('hud'), plate: $('plaque'), street: $('plaque-street'), dest: $('plaque-dest'), minimapBtn: $('minimap-btn'), btnPause: $('btn-pause'),
      card: $('card'), cardKicker: $('card-kicker'), cardTitle: $('card-title'), cardText: $('card-text'),
      junction: $('junction'), junctionHead: $('junction-head'), signs: $('signs'),
      touchLeft: $('touch-left'), touchRight: $('touch-right'),
      boostOpt: $('boost-opt'), boostCheck: $('boost-check'), btnBoost: $('btn-boost'), pauseBoost: $('pause-boost'), btnPauseBoost: $('btn-pause-boost'),
      labels: $('labels'),
      pause: $('pause'), pauseSheet: $('pause-sheet'), pauseTitle: $('pause-title'), btnResume: $('btn-resume'), btnPauseTour: $('btn-pause-tour'), pauseTourStatus: $('pause-tour-status'),
      pausePicker: $('pause-picker'), pausePickerLabel: $('pause-picker-label'), pauseTourLabel: $('pause-tour-label'), pauseBoostLabel: $('pause-boost-label'),
      pauseSoundLabel: $('pause-sound-label'), pauseLangLabel: $('pause-lang-label'), pauseMapLabel: $('pause-map-label'),
      forestSoundTitle: $('forest-sound-title'), forestSoundHint: $('forest-sound-hint'),
      bigmap: $('bigmap'), mapPickName: $('map-pick-name'), mapGo: $('map-go'), mapHome: $('map-home'), poiList: $('poi-list'),
      fade: $('fade'),
    };
    this.isTouch = matchMedia('(pointer: coarse)').matches;
    this.cardTimer = 0;
    this.labels = [];
    this.labelsActive = false;
    this.lang = 'it';
    try {
      const savedLang = localStorage.getItem('gravina3d.lang');
      if (savedLang === 'en' || savedLang === 'it') this.lang = savedLang;
    } catch { /* pazienza */ }

    // Blocco 4.4: mentre si legge (si scorre o si tocca la scheda) la scheda resta, e il fondo sfuma finché c'è altro
    const reading = () => { if (this.el.card.classList.contains('is-visible')) this.cardTimer = Math.max(this.cardTimer, 6); };
    this.el.card.addEventListener('scroll', () => { this.cardMore(); reading(); }, { passive: true });
    this.el.card.addEventListener('pointerdown', reading);
    this.el.card.addEventListener('focus', reading);
    addEventListener('resize', () => this.cardMore());
    this._v = new THREE.Vector3();

    // Gestione schermo intero (fullscreen)
    if (this.el.btnFullscreen) {
      const syncFs = () => {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        this.el.btnFullscreen.setAttribute('aria-pressed', String(isFs));
        if (this.el.fsEnter) this.el.fsEnter.hidden = isFs;
        if (this.el.fsExit) this.el.fsExit.hidden = !isFs;
        const t = I18N[this.lang] || I18N.it;
        if (this.el.fsLabel) this.el.fsLabel.textContent = isFs ? t.btnFullscreenExit : t.btnFullscreen;
      };
      this.el.btnFullscreen.addEventListener('click', () => {
        try {
          if (!document.fullscreenElement && !document.webkitFullscreenElement) {
            const root = document.documentElement;
            if (root.requestFullscreen) root.requestFullscreen();
            else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
          } else {
            if (document.exitFullscreen) document.exitFullscreen();
            else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
          }
        } catch { /* gestito con grazia */ }
      });
      document.addEventListener('fullscreenchange', syncFs);
      document.addEventListener('webkitfullscreenchange', syncFs);
    }

    // Gestione lingua bilingue (Italiano / Inglese)
    this.el.btnLang?.addEventListener('click', () => this.setLang(this.lang === 'it' ? 'en' : 'it'));
    this.el.btnLangIt?.addEventListener('click', () => this.setLang('it'));
    this.el.btnLangEn?.addEventListener('click', () => this.setLang('en'));

    this.setLang(this.lang, false);
  }

  setLang(lang, persist = true) {
    this.lang = lang === 'en' ? 'en' : 'it';
    if (persist) {
      try { localStorage.setItem('gravina3d.lang', this.lang); } catch { /* pazienza */ }
    }
    document.documentElement.lang = this.lang;
    const t = I18N[this.lang];
    if (this.el.langCurrent) this.el.langCurrent.textContent = this.lang.toUpperCase();
    if (this.el.btnLangIt) {
      this.el.btnLangIt.classList.toggle('is-selected', this.lang === 'it');
      this.el.btnLangIt.setAttribute('aria-checked', String(this.lang === 'it'));
    }
    if (this.el.btnLangEn) {
      this.el.btnLangEn.classList.toggle('is-selected', this.lang === 'en');
      this.el.btnLangEn.setAttribute('aria-checked', String(this.lang === 'en'));
    }
    // Testi interfaccia
    if (this.el.startPickerLabel) this.el.startPickerLabel.textContent = t.chooseVehicle;
    if (this.el.btnStart && !this.el.btnStart.disabled) this.el.btnStart.textContent = t.btnStart;
    if (this.el.btnTourStart) this.el.btnTourStart.textContent = t.btnTourStart;
    if (this.el.creditLabel) this.el.creditLabel.textContent = t.creditLabel;
    if (this.el.btnAboutLabel) this.el.btnAboutLabel.textContent = t.aboutBtn;
    if (this.el.controlsHint) {
      this.el.controlsHint.innerHTML = this.isTouch ? t.controlsHintTouch : t.controlsHintKeyboard;
    }
    if (this.el.btnPause) {
      const span = this.el.btnPause.querySelector('span');
      if (span) span.textContent = t.btnPause;
    }
    if (this.el.radioLabel) this.el.radioLabel.textContent = t.btnRadio;
    if (this.el.engineLabel) this.el.engineLabel.textContent = t.btnEngine;
    if (this.el.postcardLabel) this.el.postcardLabel.textContent = t.btnPostcard;
    if (this.el.fsLabel) {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      this.el.fsLabel.textContent = isFs ? t.btnFullscreenExit : t.btnFullscreen;
    }
    if (this.el.btnFollow) {
      const span = this.el.btnFollow.querySelector('span');
      if (span) span.textContent = t.btnFollow;
    }
    if (this.el.btnBenchLabel) this.el.btnBenchLabel.textContent = t.btnBenchReturn;
    if (this.el.btnResume) {
      this.el.btnResume.lastChild.textContent = ' ' + t.btnResume;
    }
    if (this.el.pausePickerLabel) this.el.pausePickerLabel.textContent = t.changeVehicle;
    if (this.el.pauseTourLabel) this.el.pauseTourLabel.textContent = t.guidedTour;
    if (this.el.pauseBoostLabel) this.el.pauseBoostLabel.textContent = t.boostLabel;
    if (this.el.pauseSoundLabel) this.el.pauseSoundLabel.textContent = t.soundsLabel;
    if (this.el.forestSoundTitle) this.el.forestSoundTitle.textContent = t.forestSoundsTitle;
    if (this.el.forestSoundHint) this.el.forestSoundHint.textContent = t.forestSoundsHint;
    if (this.el.pauseMapLabel) this.el.pauseMapLabel.textContent = t.goToPlace;
    if (this.el.mapHome) this.el.mapHome.textContent = t.historicCentre;
    if (this.el.mapGo) this.el.mapGo.textContent = t.btnGo;
    if (this.el.btnTourSkip) this.el.btnTourSkip.textContent = t.btnTourSkip;
    if (this.el.btnTourExit) this.el.btnTourExit.textContent = t.btnTourExit;
  }

  setStatus(text) { this.el.status.textContent = text; }

  showToast(text) {
    if (!this.el.toast) return;
    this.el.toast.textContent = text;
    this.el.toast.hidden = false;
    this.el.toast.classList.add('is-visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('is-visible');
      setTimeout(() => { if (this.el.toast) this.el.toast.hidden = true; }, 350);
    }, 2400);
  }

  showTourHud(text) {
    if (!this.el.tourHud) return;
    this.el.tourHud.hidden = false;
    if (this.el.tourHudInfo) this.el.tourHudInfo.textContent = text;
    if (this.el.btnPauseTour) this.el.btnPauseTour.setAttribute('aria-checked', 'true');
    if (this.el.pauseTourStatus) this.el.pauseTourStatus.textContent = 'Giro attivo · ' + text;
  }

  hideTourHud() {
    if (this.el.tourHud) this.el.tourHud.hidden = true;
    if (this.el.btnPauseTour) this.el.btnPauseTour.setAttribute('aria-checked', 'false');
    if (this.el.pauseTourStatus) this.el.pauseTourStatus.textContent = 'Percorso guidato tra le 14 tappe storiche di Gravina';
  }

  /** Sagoma di profilo del mezzo (SVG) per i menu. */
  #icon(v) {
    const wheels = v.icon.wheels.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1c1b20" stroke="#e8dcc4" stroke-width="1.6"/>`).join('');
    return `<svg class="vcard__icon" viewBox="0 0 64 32" aria-hidden="true"><path d="${v.icon.body}" fill="${v.color}" stroke="rgba(0,0,0,0.35)" stroke-width="1"/>${wheels}</svg>`;
  }

  /** Schede dei mezzi nella schermata iniziale e nel menu di pausa. */
  buildPickers(vehicles, onSelect) {
    for (const [el, group] of [[this.el.startPicker, 'mezzo-iniziale'], [this.el.pausePicker, 'mezzo-pausa']]) {
      el.replaceChildren(...vehicles.map((v) => {
        const card = document.createElement('label');
        card.className = v.air ? 'vcard vcard--air' : 'vcard';
        card.dataset.id = v.id;
        card.innerHTML = `<input type="radio" name="${group}" value="${v.id}">${this.#icon(v)}<span class="vcard__name"></span><span class="vcard__tag"></span><span class="vcard__short" aria-hidden="true"></span>`;
        card.querySelector('.vcard__name').textContent = v.name;
        card.querySelector('.vcard__tag').textContent = v.tag;
        card.querySelector('.vcard__short').textContent = v.short;
        card.querySelector('input').addEventListener('change', () => onSelect(v.id));
        return card;
      }));
    }
  }

  /** Evidenzia il mezzo scelto in entrambi i menu; con la mongolfiera la frase d'apertura dice da dove si decolla. */
  markVehicle(id) {
    for (const card of document.querySelectorAll('.vcard')) {
      const on = card.dataset.id === id;
      card.classList.toggle('is-selected', on);
      card.querySelector('input').checked = on;
    }
    const sel = VEHICLES.find((v) => v.id === id);
    const t = I18N[this.lang] || I18N.it;
    this.el.lede.textContent = sel?.id === 'osprey'
      ? t.startLedeOsprey
      : sel?.air
      ? t.startLedeBalloon
      : t.startLedeCar;
  }

  enableStart(onStart, onTourStart) {
    const { btnStart, btnTourStart, startPicker } = this.el;
    btnStart.disabled = false;
    if (btnTourStart) btnTourStart.disabled = false;
    startPicker.removeAttribute('aria-disabled');
    this.setStatus('Pronto');
    btnStart.focus({ preventScroll: true });
    const launch = (guided = false) => {
      this.el.start.classList.add('is-leaving');
      this.el.start.inert = true;
      this.el.hud.hidden = false;
      this.el.labels.classList.add('is-visible');
      if (guided) onTourStart?.();
      else onStart();
    };
    btnStart.addEventListener('click', () => launch(false), { once: true });
    btnTourStart?.addEventListener('click', () => launch(true), { once: true });
  }

  /** Targa: nome della via e rione. */
  showEdge(driver) {
    const e = driver.edge;
    const t = I18N[this.lang] || I18N.it;
    this.el.street.textContent = e.turn ? `${e.name} · ${this.lang === 'en' ? 'widening' : 'slargo'}` : e.name;
    const mid = e.samples[Math.floor(e.count / 2) * 3], midN = -e.samples[Math.floor(e.count / 2) * 3 + 2];
    const where = districtAt(mid, midN);
    this.el.dest.textContent = e.walk || e.foot ? `${where} · ${t.walkingRoute}` : driver.onFoot ? `${where} · ${driver.car?.exit ? t.onFootReturn : t.onFoot}` : where;
    this.el.plate?.classList.toggle('is-walking', driver.onFoot);
  }

  /** SVG di una freccia ruotata come la svolta reale (sinistra = antiorario). */
  #arrow(angle) {
    const deg = clamp(-THREE.MathUtils.radToDeg(angle), -160, 160);
    return `<svg class="sign__arrow" viewBox="0 0 32 32" style="transform: rotate(${deg.toFixed(0)}deg)" aria-hidden="true">
      <path d="M16 4 L26 15 H19.5 V28 H12.5 V15 H6 Z" fill="#fff"/></svg>`;
  }

  /** Mostra i cartelli marroni delle uscite (da sinistra a destra). */
  openDecision(driver, onChoose) {
    const d = driver.decision;
    this.el.signs.replaceChildren(...d.options.map((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = o.walk ? 'sign sign--walk' : 'sign';
      b.setAttribute('role', 'radio');
      b.innerHTML = `${this.#arrow(o.angle)}<span class="sign__dest"></span><span class="sign__street"></span>`;
      b.querySelector('.sign__dest').textContent = o.label;
      b.querySelector('.sign__street').textContent = o.sub;
      b.addEventListener('click', () => onChoose(i));
      return b;
    }));
    this.el.signs.style.setProperty('--n', d.options.length);
    this.el.junction.hidden = false;
    this.el.touchLeft.hidden = this.el.touchRight.hidden = !this.isTouch;
    this.updateDecision(driver);
  }

  updateDecision(driver) {
    const d = driver.decision;
    if (!d) return;
    [...this.el.signs.children].forEach((b, i) => b.setAttribute('aria-checked', String(i === d.selected)));
  }

  /** Aggiorna il conto alla rovescia in metri (chiamato ogni frame). */
  tickDecision(driver) {
    if (this.el.junction.hidden || !driver.decision) return;
    const m = Math.max(0, Math.round(driver.remaining));
    const t = I18N[this.lang] || I18N.it;
    const text = m > 2 ? t.junctionRemaining(m) : t.junction;
    if (this.el.junctionHead.textContent !== text) this.el.junctionHead.textContent = text;
  }

  closeDecision() {
    this.el.junction.hidden = true;
    this.el.touchLeft.hidden = this.el.touchRight.hidden = true;
  }

  /** Vero se una scheda è comparsa da poco e non va ancora sostituita. */
  get cardBusy() { return this.cardTimer > 3; }

  /** Scheda del monumento: resta visibile qualche secondo. */
  showCard(lm) {
    const { card, cardKicker, cardTitle, cardText } = this.el;
    const isEn = this.lang === 'en';
    cardKicker.textContent = (isEn && lm.en_kicker) ? lm.en_kicker : lm.kicker;
    cardTitle.textContent = (isEn && lm.en_name) ? lm.en_name : lm.name;
    cardText.textContent = (isEn && lm.en_text) ? lm.en_text : lm.text;
    card.scrollTop = 0;
    card.classList.add('is-visible');
    this.cardTimer = 10;
    this.cardMore();
  }

  /** Blocco 4.4: sfuma il fondo della scheda finché c'è altro testo da scorrere. */
  cardMore() {
    const c = this.el.card;
    c.classList.toggle('card--more', c.scrollHeight - c.clientHeight - c.scrollTop > 4);
  }

  tickCard(dt) {
    if (this.cardTimer <= 0) return;
    this.cardTimer -= dt;
    if (this.cardTimer <= 0) this.el.card.classList.remove('is-visible');
  }

  /** Crea le etichette dei monumenti: in pausa, toccandole ci si teletrasporta. */
  createLabels(landmarks, onPick) {
    this.labels = landmarks.map((lm) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pin-label';
      el.tabIndex = -1;
      el.textContent = lm.name;
      el.addEventListener('click', () => { if (this.labelsActive) onPick({ lm }); });
      this.el.labels.append(el);
      return { el, anchor: Geo.toWorld(lm.at[0], lm.at[1], lm.labelY), visible: true, minor: lm.card === false };
    });
  }

  /**
   * Proietta le etichette sullo schermo; sfumano con la distanza. `near` (blocco M3, in mongolfiera): le
   * etichette senza scheda (scuole, chiese della città, luoghi minori) solo entro `nearR` m da quel punto.
   */
  updateLabels(camera, width, height, far, near = null, nearR = 150) {
    for (const L of this.labels) {
      const v = this._v.copy(L.anchor);
      const dist = v.distanceTo(camera.position);
      const hidden = near && L.minor && Math.hypot(L.anchor.x - near.x, L.anchor.z - near.z) > nearR;
      v.project(camera);
      const show = !hidden && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && dist < far;
      if (show !== L.visible) { L.el.style.display = show ? '' : 'none'; L.visible = show; }
      if (!show) continue;
      const x = (v.x * 0.5 + 0.5) * width, y = (-v.y * 0.5 + 0.5) * height;
      L.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      L.el.style.opacity = (1 - smoothstep(far * 0.55, far, dist)).toFixed(2);
    }
  }

  /** Mostra o nasconde il menu di pausa; in pausa le etichette diventano cliccabili. */
  showPause(open, driver) {
    const { pause, hud, labels, btnResume, btnPause } = this.el;
    pause.hidden = !open;
    hud.classList.toggle('is-paused', open);
    labels.classList.toggle('is-interactive', open);
    labels.setAttribute('aria-hidden', String(!open));
    this.labelsActive = open;
    for (const L of this.labels) L.el.tabIndex = open ? 0 : -1;
    if (open) {
      this.el.pauseTitle.textContent = driver.edge?.name ?? driver.title;
      this.setPick(null);
      btnResume.focus({ preventScroll: true });
    } else if (document.activeElement && pause.contains(document.activeElement)) {
      btnPause.focus({ preventScroll: true });
    }
  }

  /** Luogo scelto sulla mappa della pausa (null = nessuno). */
  setPick(label, ok = true) {
    this.el.mapPickName.textContent = label ?? 'Nessun luogo selezionato';
    this.el.mapGo.disabled = !label || !ok;
  }

  /** Elenco dei luoghi per gruppi (POI_GROUPS): in ogni gruppo prima i luoghi con la scheda. */
  buildPoiList(landmarks, onGo) {
    const listed = new Set(POI_GROUPS.flatMap((g) => g.ids));
    const groups = [...POI_GROUPS.map((g) => ({ name: g.name, items: g.ids.map((id) => landmarks.find((l) => l.id === id)).filter(Boolean) })),
      { name: 'Altri luoghi', items: landmarks.filter((l) => !listed.has(l.id)) }];
    this.el.poiList.replaceChildren(...groups.filter((g) => g.items.length).map((g) => {
      const box = document.createElement('section');
      const h = document.createElement('h4');
      h.className = 'poi-group__name';
      h.textContent = g.name;
      const list = document.createElement('div');
      list.className = 'poi-list';
      list.append(...[...g.items.filter((l) => l.card !== false), ...g.items.filter((l) => l.card === false)].map((lm) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = lm.card === false ? 'poi poi--minor' : 'poi';
        b.textContent = lm.name;
        b.addEventListener('click', () => onGo({ lm }));
        return b;
      }));
      box.append(h, list);
      return box;
    }));
  }

  /**
   * Spostamento (px) che porta il centro della scena nella parte di schermo
   * non coperta dal pannello `el` (a destra, a sinistra, sopra o sotto).
   */
  frameShift(el) {
    if (!el || el.closest('[hidden]')) return [0, 0];
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    if (!r.width || !r.height) return [0, 0];
    const free = [[0, 0, r.left, H], [r.right, 0, W, H], [0, 0, W, r.top], [0, r.bottom, W, H]]
      .map(([x0, y0, x1, y1]) => ({ x0, y0, x1, y1, a: Math.max(0, x1 - x0) * Math.max(0, y1 - y0) }))
      .reduce((a, b) => (b.a > a.a ? b : a));
    return [((free.x0 + free.x1) / 2 - W / 2) * 0.9, ((free.y0 + free.y1) / 2 - H / 2) * 0.9];
  }

  /** Dissolvenza in nero attorno a `fn` (teletrasporto). */
  async fade(fn) {
    const f = this.el.fade;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    f.classList.add('is-on');
    await new Promise((r) => setTimeout(r, reduce ? 0 : 380));
    fn();
    await nextFrame();
    await nextFrame();
    f.classList.remove('is-on');
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 12. SCENA, LUCI E CIELO
 * ═══════════════════════════════════════════════════════════════════════ */

/** Direzione del sole (dalla scena verso il sole), nel sistema Three.js. */
const SUN_DIR = (() => {
  const az = THREE.MathUtils.degToRad(CONFIG.sun.azimuthDeg), el = THREE.MathUtils.degToRad(CONFIG.sun.elevationDeg);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
})();

/**
 * Cielo al tramonto (Golden hour) disegnato su canvas e usato come mappa equirettangolare:
 * sfondo della scena e luce ambientale (riflessi sulla carrozzeria e sugli edifici).
 */
function createSkyTexture() {
  const W = 1024, H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, '#182444');
  g.addColorStop(0.22, '#2e4170');
  g.addColorStop(0.35, '#68597e');
  g.addColorStop(0.42, '#a06a78');
  g.addColorStop(0.47, '#e88958');
  g.addColorStop(0.50, '#ffc674');
  g.addColorStop(0.53, '#e59d64');
  g.addColorStop(0.66, '#875f42');
  g.addColorStop(1.00, '#3e2c20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const u = Math.atan2(SUN_DIR.z, SUN_DIR.x) / TAU + 0.5;
  const v = Math.asin(SUN_DIR.y) / Math.PI + 0.5;
  const sx = u * W, sy = (1 - v) * H;
  for (const ox of [-W, 0, W]) {
    const halo = ctx.createRadialGradient(sx + ox, sy, 8, sx + ox, sy, 380);
    halo.addColorStop(0.00, 'rgba(255, 236, 180, 0.92)');
    halo.addColorStop(0.15, 'rgba(255, 198, 115, 0.60)');
    halo.addColorStop(0.35, 'rgba(255, 155, 75, 0.28)');
    halo.addColorStop(0.65, 'rgba(240, 120, 55, 0.08)');
    halo.addColorStop(1.00, 'rgba(220, 95, 35, 0.00)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    const disc = ctx.createRadialGradient(sx + ox, sy, 0, sx + ox, sy, 13);
    disc.addColorStop(0.00, '#ffffff');
    disc.addColorStop(0.65, '#fff6dc');
    disc.addColorStop(1.00, 'rgba(255, 225, 155, 0)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(sx + ox, sy, 13, 0, TAU); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createScene(renderer, { shadowSize = 2048 } = {}) {
  const scene = new THREE.Scene();
  const sky = createSkyTexture();
  scene.background = sky;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.environmentIntensity = 0.58;
  pmrem.dispose();
  scene.fog = new THREE.Fog('#e2a16d', CONFIG.city.fogNear, CONFIG.city.fogFar);

  const hemi = new THREE.HemisphereLight('#ffd5b2', '#563e2f', 0.58);
  const sun = new THREE.DirectionalLight('#ffa958', 3.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.45;
  const cam = sun.shadow.camera;
  Object.assign(cam, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 700 });
  cam.updateProjectionMatrix();
  scene.add(hemi, sun, sun.target);
  return { scene, sun };
}

/** Assi della luce del sole: servono ad agganciare le ombre alla griglia dei texel. */
const SUN_BASIS = (() => {
  const x = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize();
  return { x, y: SUN_DIR.clone().cross(x).normalize() };
})();
const _shadowFocus = new THREE.Vector3();

/**
 * Il riquadro delle ombre (180 m) segue il mezzo. Il centro viene
 * agganciato alla griglia dei texel della mappa d'ombra: così i bordi delle
 * ombre non sfarfallano mentre il mezzo si muove.
 */
function updateSunShadow(sun, focus) {
  const texel = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
  const { x, y } = SUN_BASIS;
  const u = Math.round(focus.dot(x) / texel) * texel, v = Math.round(focus.dot(y) / texel) * texel;
  _shadowFocus.copy(x).multiplyScalar(u).addScaledVector(y, v).addScaledVector(SUN_DIR, focus.dot(SUN_DIR));
  sun.position.copy(_shadowFocus).addScaledVector(SUN_DIR, 300);
  sun.target.position.copy(_shadowFocus);
}

/* ═══════════════════════════════════════════════════════════════════════
 * 12b. QUALITÀ ADATTIVA
 *      La risoluzione di rendering segue gli fps misurati: scende se il
 *      telefono fatica, risale se c'è margine. Su telefoni e tablet si parte
 *      già leggeri (vedi main: niente MSAA su schermi densi, ombre più piccole).
 * ═══════════════════════════════════════════════════════════════════════ */
class Quality {
  constructor(renderer, mobile) {
    this.renderer = renderer;
    this.max = Math.min(devicePixelRatio, 2);
    this.min = Math.min(this.max, mobile ? 0.9 : 1);
    this.ratio = Math.min(this.max, mobile ? 1.5 : 2);
    this.acc = 0;
    this.frames = 0;
    this.warmup = 2;                 // i primi secondi servono a compilare gli shader: non contano
    renderer.setPixelRatio(this.ratio);
  }

  /** Da chiamare a ogni frame con il tempo reale trascorso. */
  tick(dt) {
    if (dt > 0.5) { this.acc = this.frames = 0; return; }   // scheda tornata visibile: si ricomincia
    this.acc += dt;
    this.frames++;
    if (this.acc < 1.5) return;
    const fps = this.frames / this.acc;
    this.acc = this.frames = 0;
    if (this.warmup-- > 0) return;
    const next = fps < 45 ? Math.max(this.min, this.ratio - 0.2) : fps > 58 ? Math.min(this.max, this.ratio + 0.1) : this.ratio;
    if (Math.abs(next - this.ratio) < 0.01) return;
    this.ratio = next;
    this.renderer.setPixelRatio(next);
    this.renderer.setSize(innerWidth, innerHeight);
  }
}

/* ═══════════════════════════════════════════════════════════════════════
 * 13. AVVIO E CICLO PRINCIPALE
 *     Fasi: menu (scelta del mezzo, fermo vicino al ponte) → guida ⇄ pausa
 *     (cambio mezzo, mappa e teletrasporto).
 * ═══════════════════════════════════════════════════════════════════════ */
const STORE_KEY = 'gravina3d.mezzo';   // ultimo mezzo scelto (solo in questo browser)

async function main() {
  if (location.protocol === 'file:') return;   // refactor v2: da file:// niente moduli né dati; il messaggio lo scrive lo script classico
  performance.mark('gravina:inizio');   // segni di tempo letti da tools/test/prestazioni.mjs
  await Dati.carica();                  // refactor v2 (passo 3): dati/*.json → GEO, CTR_ALTEZZE, CTR_UNITA, EARTH_TETTI, CTR_ZONE
  const ui = new UI();
  await nextFrame();   // lascia comparire il messaggio di caricamento

  // Renderer: su telefoni e tablet niente MSAA con schermi densi e ombre più leggere.
  const mobile = ui.isTouch;
  const renderer = new THREE.WebGLRenderer({ antialias: !(mobile && devicePixelRatio > 1.5), powerPreference: 'high-performance' });
  const quality = new Quality(renderer, mobile);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.getElementById('app').append(renderer.domElement);

  const { scene, sun } = createScene(renderer, { shadowSize: mobile ? 1024 : 2048 });
  VehicleFactory.setEnv(renderer);       // blocco M3: riflessi del tramonto solo sui mezzi
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.5, CONFIG.city.far);

  // Dati reali → canyon → rete stradale → terreno adattato alle strade (e ai binari)
  ui.setStatus('Vie e incroci reali…');
  await nextFrame();
  Relief.init();
  Guida.init();
  Meninni.init();                        // blocco N4: il Casino di Meninni modella il terreno attorno (Terrain.sampleReal)
  Scacchi.init();                        // blocco N5b: Casino Scacchi e Sportland
  Sportland.init();
  Villette.init();                       // blocco N4b: le piazzette delle villette (niente alberelli generici lì)
  Ravine.init();
  Gola.init();                           // blocco N5: la gola di Capotenda non scava sotto i sentieri
  const network = new TrackNetwork();
  const problems = network.validate();
  problems.forEach((p) => console.warn('[Rete stradale]', p));
  Tiles.init(network, { light: mobile });
  Terrain.conformer = new RoadConformer(World.conformerFeatures(network));
  network.conformerClearance = (e, n) => Terrain.conformer.clearance(e, n);
  MeshFit.fit(network);                  // blocco M1: la maglia larga non copre le vie né le lascia sospese
  Tiles.placeBuildings();

  // Aree reali (piazze pedonali, giardini) per colorare il suolo
  const areas = GEO.areas.map(([kind, flat]) => {
    const pts = DATA.pairs(flat);
    // blocco N2: meadow è la macchia del Fondovico (OSM w385177569)
    return { kind: kind === 'park' || kind === 'grass' || kind === 'garden' ? 'green' : kind === 'meadow' ? 'meadow' : 'paved', pts, bb: Plane.bbox(pts) };
  });
  // zona-villa: l'isola di Piazza Pellicciari (OSM w468505107, leisure=park) è pavimentata, senza prato (Earth 3D giu 2024; SV 33 P.za Pellicciari, mag 2025)
  areas.forEach((a) => { if (a.kind === 'green' && Plane.contains(a.pts, 139.2, -131.2)) a.kind = 'paved'; });
  // Blocco M2: la Pineta Parco Robinson (OSM w473031981) sta nel terreno disegnato a mano: prato e pini da qui
  if (GEO.m2?.robinson?.length) { const pts = DATA.pairs(GEO.m2.robinson); areas.push({ kind: 'green', pine: true, pts, bb: Plane.bbox(pts) }); }

  // Mondo: prima il centro storico, la città arriva dopo (riquadri in sottofondo)
  ui.setStatus('Terreno, case e monumenti…');
  await nextFrame();
  scene.add(Tiles.group, World.buildPlinth(), World.buildRiver(), World.buildBridge(network), World.buildWalls());
  const { tops } = Buildings.build(LANDMARKS.filter((lm) => lm.rock && lm.at).map((lm) => lm.at));
  scene.add(Buildings.arches(network));
  // Blocco N2: la rupe del portico di San Michele delle Grotte conta come un tetto (camera, alberi)
  Buildings.roofs.push(...SAN_MICHELE.roofs(Terrain.heightAt(...SAN_MICHELE.at(0, 1.5))));
  Buildings.roofs.push(...(SpondaOvest.roofs ?? []));   // blocco 4.6: i blocchi di roccia della tagliata contano come tetti (camera)

  // Griglia dei tetti (celle da 10 m): dice se un punto è occupato da un edificio
  // e a che quota arriva il tetto. La usano alberi, vetrina e camera nei vicoli.
  const occupancy = new Map();
  for (const roof of [...Buildings.roofs, ...Tiles.roofs]) {
    const bb = Plane.bbox(roof.pts);
    for (let i = Math.floor(bb[0] / 10); i <= Math.floor(bb[1] / 10); i++) {
      for (let j = Math.floor(bb[2] / 10); j <= Math.floor(bb[3] / 10); j++) {
        const k = i * 1000 + j;
        (occupancy.get(k) ?? occupancy.set(k, []).get(k)).push(roof);
      }
    }
  }
  /** Quota del tetto nel punto (e, n), −Infinity se lì non c'è un edificio. */
  Buildings.roofAt = (e, n) => {
    let top = -Infinity;
    for (const r of occupancy.get(Math.floor(e / 10) * 1000 + Math.floor(n / 10)) ?? []) if (r.top > top && Plane.contains(r.pts, e, n)) top = r.top;
    return top;
  };
  Buildings.occupied = (e, n) => Buildings.roofAt(e, n) > -Infinity;
  /** Quota della cima dei muri (senza falde né margini) nel punto: per le finestre coperte dalla casa accanto. */
  Buildings.wallAt = (e, n) => {
    let top = -Infinity;
    for (const r of occupancy.get(Math.floor(e / 10) * 1000 + Math.floor(n / 10)) ?? []) if (r.wall > top && Plane.contains(r.pts, e, n)) top = r.wall;
    return top;
  };
  // Riquadri del centro storico (maglia da 5 m): prima il terreno, con i punti per grotte e
  // abitazioni rupestri; vie, case, finestre e alberi del centro storico entrano negli strati
  // dei riquadri, che si chiudono dopo i dettagli dei monumenti.
  const fineTiles = Tiles.list.filter((t) => t.fine);
  const caveSpots = [], dwellSpots = [];
  for (const t of fineTiles) {
    const spots = Tiles._begin(t, areas);
    caveSpots.push(...spots.caveSpots);
    dwellSpots.push(...spots.dwellSpots);
  }
  World.buildRoads(network);
  const roadWalls = World.roadWalls(network);             // blocco N1: muretti e ringhiere dove la via si stacca dal terreno
  scene.add(Scenery.caves(caveSpots), Scenery.dwellings(dwellSpots, network));
  Scenery.trees(network, areas);

  // Monumenti: posizione dai dati, quota dell'etichetta sopra il tetto
  const landmarks = [...LANDMARKS, ...CITY_LANDMARKS].map((lm) => {
    const at = lm.at ?? DATA.locate(lm.ref);
    if (!at) { console.warn('[Monumenti] non trovato nei dati:', lm.ref); return null; }
    const city = DATA.city().find((b) => b.name === lm.ref);
    const top = lm.ref && (tops.get(lm.ref) ?? (city && { top: city.top }));
    const labelY = (top ? top.top : Terrain.heightAt(at[0], at[1])) + (lm.id === 'duomo' ? 16 : 5);
    return { ...lm, at, labelY };
  }).filter(Boolean);
  LANDMARKS.splice(0, LANDMARKS.length, ...landmarks);
  network.attachLandmarks(landmarks.filter((lm) => lm.card !== false || lm.ref));
  network.markVistas();
  scene.add(Details.build(network, landmarks, tops));
  scene.add(Cascata.build());              // blocco N2: il filo d'acqua sotto il ponticello di San Michele
  const corvi = Corvi.build();             // blocco N4: i corvi sopra il Casino di Meninni (una draw call, solo vicino)
  if (corvi) scene.add(corvi);
  scene.add(Forest.build(network, mobile));
  Buildings.placeWindows();
  scene.add(Balconi.build(mobile));          // blocco N1: balconi, ringhiere e vasi (solo vicino alla camera)
  for (const t of fineTiles) Tiles._finish(t);

  // Mezzo, conducente, camera, mappe
  const events = new Emitter();
  const driver = new Driver(network, events);
  Volo.init(landmarks);                  // blocco M3: il giro della mongolfiera, con le quote sopra tetti e monumenti
  const flight = new Flight(events);
  flight.place(0, false);
  const heli = new OspreyFlight(events);
  heli.place(-680, 720, 52);
  const rig = new CameraRig(camera);
  const walk = new Passeggiata(network);
  const minimap = new MiniMap(document.getElementById('minimap'), network);
  const pauseMap = new PauseMap(ui.el.bigmap, minimap, landmarks);

  scene.add(Walker.mesh);
  Soste.setup(network, landmarks);

  // Blocco N8: itinerario delle 14 tappe del giro guidato dei monumenti
  const TOUR_IDS = [
    'ponte', 'bastione', 'sanmichele', 'sotterranea', 'duomo', 'purgatorio',
    'orsini', 'mastrogiacomo', 'caduti', 'centrone', 'santalucia', 'hortus',
    'botromagno', 'stella'
  ];
  const TOUR_STOPS = TOUR_IDS.map((id) => landmarks.find((l) => l.id === id)).filter(Boolean);

  let sitTimer = 0, sitBlend = 0;
  events
    .on('sit', (d) => {
      sitTimer = 0;
      const isStand = d.sitting?.action === 'stand' || d.sitting?.lm === 'hortus';
      if (ui.el.btnBenchLabel) ui.el.btnBenchLabel.textContent = isStand ? 'Riprendi il percorso' : 'Esci dalla piazzetta · torna al mezzo';
      const lm = landmarks.find((l) => l.id === d.sitting.lm);
      if (lm) {
        shown.set(lm.id, elapsed);
        ui.el.card?.classList.add('card--bench');
        ui.showCard(lm);
        ui.cardTimer = 14;
      }
    })
    .on('stand', () => {
      ui.el.btnBench.hidden = true;
      ui.el.card?.classList.remove('card--bench');
    })
    .on('tour:start', ({ stop, index }) => {
      ui.showTourHud(`Tappa ${index + 1}/${TOUR_STOPS.length}: ${stop.name}`);
    })
    .on('tour:update', ({ stop, index }) => {
      ui.showTourHud(`Tappa ${index + 1}/${TOUR_STOPS.length}: ${stop.name}`);
    })
    .on('tour:arrive', ({ stop, index }) => {
      ui.showTourHud(`Tappa ${index + 1}/${TOUR_STOPS.length}: ${stop.name} · Sosta`);
      if (stop.card !== false) {
        shown.set(stop.id, elapsed);
        ui.showCard(stop);
        ui.cardTimer = 8;
      }
    })
    .on('tour:stop', () => {
      ui.hideTourHud();
    })
    .on('edge', (d) => ui.showEdge(d))
    .on('foot', (d) => ui.showEdge(d))
    .on('decision:open', (d) => ui.openDecision(d, (i) => d.choose(i)))
    .on('decision:change', (d) => ui.updateDecision(d))
    .on('decision:close', () => ui.closeDecision());

  /** Punto di partenza: sulla via che arriva alla testata est del Ponte Acquedotto, rivolti verso il ponte. */
  const startSpot = () => {
    const bridge = network.edges.find((e) => e.bridge);
    const head = bridge && (bridge.a.e > bridge.b.e ? bridge.a : bridge.b);   // testata est, lato città
    const approach = head?.edges.filter((e) => e !== bridge && !e.turn).sort((x, y) => y.length - x.length)[0];
    if (!approach) return network.nearest(...START.fallback.at, START.fallback.heading);
    return { edge: approach, dir: approach.b === head ? 1 : -1, s: Math.max(0, approach.length - START.back) };
  };
  /** Il ponte per la vetrina: testata est (lato città), direzione verso ovest e lato sud, in coordinate mondo. */
  const bridgeFrame = () => {
    const bridge = network.edges.find((e) => e.bridge);
    if (!bridge) return null;
    const [E, W] = bridge.a.e > bridge.b.e ? [bridge.a, bridge.b] : [bridge.b, bridge.a];
    const head = E.pos.clone().setY(E.y);
    const along = new THREE.Vector3(W.pos.x - E.pos.x, 0, W.pos.z - E.pos.z).normalize();
    const south = new THREE.Vector3(-along.z, 0, along.x);
    if (south.z < 0) south.negate();                                    // z mondo = −nord: sud ha z positivo
    return { head, along, south };
  };
  /** Punto di strada vicino a (est, nord), `back` metri prima: il luogo resta davanti. */
  const spotNear = ([e, n], back) => {
    const r = network.nearest(e, n);
    return { ...r, s: Math.max(0, r.s - back) };
  };
  const place = ({ edge, dir, s }) => driver.place(edge, dir, s);
  place(startSpot());

  let phase = 'menu';                // menu → drive ⇄ pause
  let elapsed = 0, car = null;

  /**
   * Posa del mezzo sulla strada, con sterzo, rollio e vibrazione; a piedi, fermo dove è parcheggiato.
   * Quando il mezzo va ad aspettare all'uscita del tratto pedonale, si sposta solo quando il
   * parcheggio di prima è fuori dall'inquadratura (o la figurina è ormai vicina): niente salti in vista.
   */
  const _side = new THREE.Vector3(), _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4();
  let shownPark = null;
  const poseCar = (dt) => {
    if (driver.car !== shownPark) {
      const want = driver.car;
      let move = !shownPark || !want;
      if (!move) {
        _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        move = !_frustum.containsPoint(shownPark.pos) || want.pos.distanceTo(driver.position) < 16;
      }
      if (move) shownPark = want;
    }
    const parked = shownPark;
    car.root.position.copy(parked ? parked.pos : driver.position).y += CONFIG.road.lift;
    car.root.rotation.set(0, parked ? parked.yaw : driver.yaw, 0);
    const steer = parked ? 0 : clamp(driver.yawRate * 0.3, -0.5, 0.5);
    const roll = parked ? 0 : driver.roll;
    car.animate(dt, parked ? 0 : driver.speed, steer, parked ? parked.pitch : driver.pitch, roll, elapsed, carLights(dt, parked));
    // La figurina: accanto alla portiera vicino al mezzo, poi sulla mezzeria del percorso.
    const W = Walker.mesh;
    W.visible = driver.onFoot;
    if (!W.visible) return;
    _side.set(-driver.forward.z, 0, driver.forward.x).multiplyScalar(-driver.footSide);
    W.position.copy(driver.position).add(_side);
    W.rotation.y = driver.yaw;
    // Blocco M2: in panchina la figurina va a sedersi sul sedile, rivolta al monumento
    sitBlend = clamp(sitBlend + (driver.sitting ? dt : -dt) / 0.8, 0, 1);
    const st = driver.sitting ?? Soste.last;
    if (st && sitBlend > 0) {
      const k = smoothstep(0, 1, sitBlend);
      W.position.lerp(st.seat, k);
      W.rotation.y = driver.yaw;
    }
    const foot = Walker.animate(dt, driver.hold > 0 || driver.sitting ? 0 : driver.speed, smoothstep(0.35, 1, sitBlend));
    // blocco 4.6: un passo per ogni piede che tocca terra; terra e foglie, o pietra (camminando o di corsa)
    if (foot && phase === 'drive') Passi.step({ run: foot.run, soft: !!driver.edge?.dirt || PAVING[driver.edge?.surface] === SURF.EARTH || forestAmount(W.position.x, -W.position.z) > 0.3 });
  };

  /**
   * Luci del mezzo (blocco M3): fari accesi al tramonto; stop quando rallenta (anche prima di un incrocio,
   * con l'acceleratore) e da fermo; frecce prima della svolta scelta, finché la curva non è fatta;
   * sospensioni sul basolato del centro storico e sugli sterrati. Parcheggiato: spento e senza guidatore.
   */
  const lights = { head: 1, brake: 0, blinkL: 0, blinkR: 0, driver: 1, rough: 0 };
  let lastSpeed = 0, brakeHold = 0, blinkSide = 0, blinkHold = 0;
  const carLights = (dt, parked) => {
    const L = lights, v = driver.speed;
    if (parked) return Object.assign(L, { head: 0, brake: 0, blinkL: 0, blinkR: 0, driver: 0, rough: 0 });
    const decel = dt > 0 ? (lastSpeed - v) / dt : 0;
    lastSpeed = v;
    brakeHold = decel > 0.7 || (v < 0.4 && phase !== 'menu') ? 0.35 : Math.max(0, brakeHold - dt);
    L.brake += ((brakeHold > 0 ? 1 : 0) - L.brake) * Math.min(1, dt * 14);
    const sel = driver.nextChoice;
    if (sel && driver.decision.options.length > 1 && Math.abs(sel.angle) > 0.4 && !driver.onFoot) { blinkSide = Math.sign(sel.angle); blinkHold = 1.4; }
    else if ((blinkHold -= dt) <= 0 && Math.abs(driver.yawRate) < 0.25) blinkSide = 0;
    const on = blinkSide !== 0 && elapsed % 0.72 < 0.4;                 // circa 85 lampi al minuto
    L.blinkL = on && blinkSide > 0 ? 1 : 0;                              // angolo positivo = a sinistra
    L.blinkR = on && blinkSide < 0 ? 1 : 0;
    L.head = 1;
    L.driver = driver.onFoot ? 0 : 1;
    const p = driver.position;
    // blocco 4.5: sballotta solo dove la via non è d'asfalto (pietre e ciottoli del centro storico, sterrati)
    L.rough = driver.edge.dirt ? 0.7 : Tiles.inZ0(p.x, -p.z) ? ROUGH[PAVING[driver.edge.surface] ?? SURF.PAVE] ?? 1 : 0;
    return L;
  };

  /**
   * Mongolfiera (blocco M3): la cesta sul giro, il dondolio leggero, la fiamma a tratti col suo soffio.
   * Nella vista dalla cesta la figurina sparisce (la camera è lei).
   */
  const poseBalloon = (dt) => {
    const f = flight, k = f.grounded ? 0.15 : 1;
    car.root.position.copy(f.position);
    car.root.rotation.set(0, f.yaw, 0);
    const sp = Math.sin(elapsed * 0.9) * 0.018 * k, sr = Math.sin(elapsed * 0.63 + 1) * 0.022 * k;
    car.animate(dt, 0, 0, sp, sr, elapsed, { head: f.flame, driver: rig.mode === 'balloon' && rig.view === 'in' ? 0 : 1 });
    Burner.set(phase === 'menu' ? 0 : f.flame * (phase === 'pause' ? 0.5 : 1));
    Walker.mesh.visible = false;
  };

  /**
   * V-22 Osprey: velivolo militare a volo libero, gondole basculanti e rotori controrotanti.
   */
  const poseOsprey = (dt) => {
    const h = heli;
    car.root.position.copy(h.position);
    car.root.rotation.set(h.pitch, h.yaw, h.roll, 'YXZ');
    car.animate(dt, h.speed, 0, h.pitch, h.roll, elapsed, { head: 1, tilt: h.tilt, rotorAngle: h.rotorAngle, driver: 1 });
    OspreyAudio.set(phase === 'menu' ? 0.2 : phase === 'pause' ? 0.3 : h.audioLevel, h.speed, h.vy);
    Walker.mesh.visible = false;
  };

  /** A piedi in libertà: la figurina si vede solo in terza persona; il mezzo resta dov'era. */
  const poseWalk = (dt) => {
    const W = Walker.mesh, third = walk.view === 'terza' && phase !== 'pause';
    W.visible = walk.view === 'terza' || phase === 'pause';
    W.position.copy(walk.position);
    W.rotation.y = walk.yaw;
    const foot = Walker.animate(dt, walk.speed);
    if (foot && phase === 'drive') Passi.step({ run: foot.run, soft: forestAmount(walk.position.x, -walk.position.z) > 0.3 });
    const near = third ? 0.5 : 0.25, fov = phase === 'drive' ? walk.fov : CONFIG.camera.fov;
    if (camera.near !== near || camera.fov !== fov) { camera.near = near; camera.fov = fov; camera.updateProjectionMatrix(); }
  };

  /** Targa: la via (in auto e a piedi), la quota in mongolfiera o i parametri di volo dell'Osprey. */
  const showPlate = () => {
    if (mode === 'walk') {
      const p = walk.position, r = walk.road(p.x, -p.z), where = districtAt(p.x, -p.z);
      ui.el.street.textContent = r && r.d < r.edge.width / 2 + 5 ? r.edge.name : where;
      ui.el.dest.textContent = `${where} · a piedi, in libertà`;
      ui.el.plate?.classList.add('is-walking');
      return;
    }
    if (mode === 'balloon') {
      const p = flight.position;
      ui.el.street.textContent = 'In mongolfiera';
      ui.el.dest.textContent = `${districtAt(p.x, -p.z)} · ${Math.max(0, Math.round(p.y - Terrain.heightAt(p.x, -p.z)))} m dal suolo`;
      ui.el.plate?.classList.remove('is-walking');
      return;
    }
    if (mode === 'osprey') {
      const p = heli.position;
      const kmh = Math.round(heli.speed * 3.6);
      const alt = Math.max(0, Math.round(p.y - Terrain.heightAt(p.x, -p.z)));
      ui.el.street.textContent = 'V-22 Osprey · Volo libero';
      ui.el.dest.textContent = `${districtAt(p.x, -p.z)} · Quota: ${alt} m · ${kmh} km/h`;
      ui.el.plate?.classList.remove('is-walking');
      return;
    }
    ui.showEdge(driver);
  };

  /**
   * Cambia mezzo sul posto (dal menu iniziale o dalla pausa). Dalla schermata iniziale mongolfiera
   * e Osprey si posizionano su Botromagno; tornando a un'auto, si riparte dalla via più vicina.
   */
  let mode = 'car', lastCar = VEHICLES[0].id;
  const subject = () => (mode === 'balloon' ? flight : mode === 'osprey' ? heli : mode === 'walk' ? walk : driver);
  /** Chiude la passeggiata (camera e figurina com'erano in auto). */
  const leaveWalk = () => {
    if (mode !== 'walk') return;
    mode = 'car';
    walk.keys.clear();
    walk.stick.x = walk.stick.y = 0;
    Walker.mesh.visible = false;
    camera.near = 0.5;
    camera.fov = innerWidth < innerHeight ? CONFIG.camera.fovPortrait : CONFIG.camera.fov;
    camera.updateProjectionMatrix();
    walkUi();
  };
  const walkUi = () => {
    const on = mode === 'walk';
    ui.el.hud.classList.toggle('is-walk', on);
    document.getElementById('btn-walk-view').hidden = !on;
    document.getElementById('btn-walk-view-label').textContent = walk.view === 'prima' ? 'Terza persona' : 'Prima persona';
    document.getElementById('btn-walk-label').textContent = on ? 'Torna al mezzo' : 'A piedi';
    document.getElementById('stick').hidden = !(on && ui.isTouch);
  };
  const toggleWalk = () => {
    if (phase !== 'drive' || busy) return;
    if (mode === 'car') {
      if (driver.tour?.active) driver.stopTour();
      const f = driver.forward, from = driver.onFoot ? Walker.mesh.position : driver.position;
      // si scende dal lato destro del mezzo, se lì non c'è un muro
      const e = from.x - f.z * 1.7, n = -(from.z + f.x * 1.7);
      mode = 'walk';
      if (driver.onFoot || walk.blocked(e, n)) walk.place(from.x, -from.z, driver.yaw); else walk.place(e, n, driver.yaw);
      ui.closeDecision();
      ui.el.btnBench.hidden = true;
      rig.mode = 'walk';
      rig.pending = true;
      walkUi();
    } else if (mode === 'walk') {
      const c = car.root.position, r = network.nearest(c.x, -c.z, [driver.forward.x, -driver.forward.z]);
      leaveWalk();
      place(r);
      driver.start();
      rig.snap(driver);
      poseCar(0);
    } else return;
    showPlate();
  };
  const toggleWalkView = () => {
    if (mode !== 'walk') return;
    walk.view = walk.view === 'prima' ? 'terza' : 'prima';
    walkUi();
  };

  const useVehicle = (id) => {
    leaveWalk();
    const spec = VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
    const was = mode;
    if (car) scene.remove(car.root);
    car = VehicleFactory.get(spec.id);
    scene.add(car.root);
    EngineAudio.setVehicle(spec.id);
    if (spec.id === 'osprey') {
      mode = 'osprey';
      if (was !== 'osprey') {
        const p = driver.onFoot ? Walker.mesh.position : driver.position;
        if (phase === 'menu') heli.place(-680, 720, 52); else heli.place(p.x, -p.z);
        heli.running = phase !== 'menu';
        Walker.mesh.visible = false;
        ui.closeDecision();
        Tiles.ensure(heli.position.x, -heli.position.z, 420, areas);
        if (phase === 'menu') rig.heli(true); else if (phase === 'drive') { rig.heli(); rig.pending = true; }
      }
    } else if (spec.air) {
      mode = 'balloon';
      if (was !== 'balloon') {
        const p = driver.onFoot ? Walker.mesh.position : driver.position;
        if (phase === 'menu') flight.place(0, false); else flight.place(Volo.nearest(p.x, -p.z).s, true);
        flight.running = phase !== 'menu';
        Walker.mesh.visible = false;
        ui.closeDecision();
        Tiles.ensure(flight.position.x, -flight.position.z, 420, areas);
        if (phase === 'menu') rig.balloon(true); else if (phase === 'drive') { rig.balloon(); rig.pending = true; }
      }
    } else {
      lastCar = spec.id;
      if (was === 'balloon' || was === 'osprey') {
        Burner.set(0);
        OspreyAudio.set(0);
        const p = (was === 'balloon' ? flight : heli).position;
        const r = network.nearest(p.x, -p.z, [(was === 'balloon' ? flight : heli).forward.x, -(was === 'balloon' ? flight : heli).forward.z]);
        Tiles.ensure(r.edge.samples[0], -r.edge.samples[2], 420, areas);
        place(r);
        if (phase === 'menu') { rig.showroom(driver); rig.pending = true; } else if (phase === 'drive') rig.snap(driver);
      }
      mode = 'car';
      driver.pace = spec.pace;
      driver.top = spec.top / 3.6;                                      // blocco 4.4
      driver.accel = spec.accel;
    }
    ui.el.hud.classList.toggle('is-balloon', mode === 'balloon');
    ui.el.hud.classList.toggle('is-osprey', mode === 'osprey');
    ui.el.btnView.hidden = mode !== 'balloon';
    minimap.tour = mode === 'balloon';
    rig.setVehicle(car.dims);
    minimap.color = spec.color;
    ui.markVehicle(spec.id);
    if (mode === 'balloon') poseBalloon(0);
    else if (mode === 'osprey') poseOsprey(0);
    else poseCar(0);
    if (phase === 'pause') pauseMap.showCar(subject()); else pauseMap.draw(subject());
    showPlate();
    try { localStorage.setItem(STORE_KEY, spec.id); } catch { /* memoria del browser non disponibile: pazienza */ }
  };
  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch { /* idem */ }
  ui.buildPickers(VEHICLES, (id) => { useVehicle(id); rig.showroomCloseUp(); });
  rig.bridge = bridgeFrame();
  useVehicle(saved ?? VEHICLES[0].id);
  if (mode === 'balloon') rig.balloon(true);
  else if (mode === 'osprey') rig.heli(true);
  else rig.showroom(driver, rig.bridge);

  /** Inquadratura: la scena si sposta nella parte di schermo libera dai pannelli. */
  const reframe = () => {
    const [x, y] = phase === 'menu' ? ui.frameShift(ui.el.startPanel) : phase === 'pause' ? ui.frameShift(ui.el.pauseSheet) : [0, 0];
    rig.setFrame(x, y);
  };

  const pause = () => {
    if (phase !== 'drive') return;
    phase = 'pause';
    driver.pause();
    flight.pause();
    heli.pause();
    rig.aerial(subject());
    ui.showPause(true, subject());
    pauseMap.pick = null;
    pauseMap.resize();
    pauseMap.showCar(subject());
    reframe();
  };

  const resume = () => {
    if (phase !== 'pause') return;
    phase = 'drive';
    driver.resume();
    flight.resume();
    heli.resume();
    if (mode === 'balloon') {
      flight.start();
      if (rig.mode !== 'balloon') rig.balloon();
    } else if (mode === 'osprey') {
      heli.start();
      if (rig.mode !== 'heli') rig.heli();
    } else if (mode === 'walk') {
      rig.mode = 'walk';
    } else {
      driver.start();
      if (rig.mode !== 'drive') rig.startDrive(driver);
    }
    ui.showPause(false, subject());
    reframe();
  };

  // Schede dei monumenti: controllo di prossimità 4 volte al secondo
  const shown = new Map();
  let proximityTimer = 0;
  const checkLandmarks = () => {
    if (ui.cardBusy) return;
    const p = subject().position, air = (mode === 'balloon' && !flight.grounded) || (mode === 'osprey' && !heli.grounded);
    if ((mode === 'balloon' || mode === 'osprey') && !air) return;
    for (const lm of landmarks) {
      if (lm.card === false) continue;
      const dx = lm.at[0] - p.x, dn = lm.at[1] + p.z, r = air ? Math.max(lm.radius, 45) : lm.radius;
      if (dx * dx + dn * dn < r * r && elapsed - (shown.get(lm.id) ?? -1e9) > 120) {
        shown.set(lm.id, elapsed);
        ui.showCard(lm);
        break;
      }
    }
  };

  /** Nome di ciò che si è scelto sulla mappa (un luogo o la via più vicina al tocco). */
  const describe = (pick) => {
    if (pick.lm) return { label: pick.lm.name, ok: true };
    if (mode === 'osprey') return { label: 'Volo libero: tocca per volare qui', ok: true };
    if (mode === 'balloon' && Volo.nearest(...pick.at).d < CONFIG.balloon.far) return { label: 'Sul giro della mongolfiera', ok: true };
    const r = network.nearest(...pick.at);
    return r.d < 30 ? { label: r.edge.name, ok: true } : { label: 'Qui non ci sono vie: tocca più vicino a una strada', ok: false };
  };

  /** Teletrasporto (solo a mezzo fermo, in pausa): dissolvenza, nuovo punto, si riparte. */
  let busy = false;
  // Blocco M3: in mongolfiera questi luoghi (e quelli a più di 300 m dal giro) si raggiungono scendendo e con l'ultima auto.
  const BY_CAR = new Set(['bosco', 'quercus', 'vivaio', 'scout', 'picnic', 'pip', 'castello', 'meninni']);
  const teleport = async (pick) => {
    if (phase !== 'pause' || busy || !pick) return;
    if (mode === 'osprey') {
      const at = pick.lm?.at ?? pick.at;
      busy = true;
      await ui.fade(() => {
        Tiles.ensure(at[0], at[1], 420, areas);
        heli.place(at[0], at[1]);
        poseOsprey(0);
        rig.heli();
        rig.pending = true;
        minimap.draw(heli);
        resume();
        rig.setFrame(0, 0, true);
      });
      busy = false;
      if (pick.lm && pick.lm.card !== false) { shown.set(pick.lm.id, elapsed); ui.showCard(pick.lm); }
      return;
    }
    if (mode === 'balloon') {
      const at = pick.lm?.at ?? pick.at, near = Volo.nearest(at[0], at[1]);
      if (near.d < CONFIG.balloon.far && !BY_CAR.has(pick.lm?.id)) {
        busy = true;
        await ui.fade(() => {
          Tiles.ensure(at[0], at[1], 420, areas);
          flight.place(Math.min(near.s, Volo.L - 200), true);
          poseBalloon(0);
          rig.balloon();
          rig.pending = true;
          minimap.draw(flight);
          resume();
          rig.setFrame(0, 0, true);
        });
        busy = false;
        if (pick.lm && pick.lm.card !== false) { shown.set(pick.lm.id, elapsed); ui.showCard(pick.lm); }
        return;
      }
      useVehicle(lastCar);
    }
    if (!pick.lm && network.nearest(...pick.at).d >= 30) return;
    if (mode === 'walk') {
      // a piedi si arriva sulla via più vicina al luogo, rivolti verso di lui
      const at = pick.lm?.via ?? pick.lm?.at ?? pick.at, r = network.nearest(...at), k = Math.min(Math.round(r.s / r.edge.step), r.edge.count - 1) * 3;
      const e = r.edge.samples[k], n = -r.edge.samples[k + 2], to = pick.lm?.at ?? pick.at;
      busy = true;
      await ui.fade(() => {
        Tiles.ensure(e, n, 420, areas);
        walk.place(e, n, Math.hypot(to[0] - e, to[1] - n) > 1 ? Math.atan2(to[0] - e, -(to[1] - n)) : walk.yaw);
        resume();
        poseWalk(0);
        rig.pending = true;
        minimap.draw(walk);
        showPlate();
        rig.setFrame(0, 0, true);
      });
      busy = false;
      if (pick.lm && pick.lm.card !== false) { shown.set(pick.lm.id, elapsed); ui.showCard(pick.lm); }
      return;
    }
    const spot = pick.lm?.id === 'ponte' ? startSpot() : pick.lm ? spotNear(pick.lm.via ?? pick.lm.at, 12) : spotNear(pick.at, 3);
    busy = true;
    await ui.fade(() => {
      const [se, sn] = [spot.edge.samples[0], -spot.edge.samples[2]];
      Tiles.ensure(se, sn, 420, areas);                                  // la città attorno all'arrivo, subito
      place(spot);
      rig.snap(driver);
      poseCar(0);
      minimap.draw(driver);
      resume();
      rig.setFrame(0, 0, true);
    });
    busy = false;
    if (pick.lm?.card !== false && pick.lm) {
      shown.set(pick.lm.id, elapsed);
      ui.showCard(pick.lm);
    }
  };

  ui.createLabels(landmarks, teleport);
  ui.buildPoiList(landmarks, teleport);
  let mapPick = null;
  pauseMap.onPick = (pick) => {
    const { label, ok } = describe(pick);
    mapPick = ok ? pick : null;
    ui.setPick(label, ok);
  };
  ui.el.mapGo.addEventListener('click', () => teleport(mapPick));
  document.getElementById('map-in').addEventListener('click', () => pauseMap.zoom(1.6));
  document.getElementById('map-out').addEventListener('click', () => pauseMap.zoom(1 / 1.6));
  document.getElementById('map-home').addEventListener('click', () => pauseMap.home());
  ui.el.btnPause.addEventListener('click', pause);
  ui.el.btnResume.addEventListener('click', resume);
  ui.el.minimapBtn.addEventListener('click', () => {
    pause();
    ui.el.bigmap.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  ui.el.touchLeft.addEventListener('click', () => driver.steer(-1));
  ui.el.touchRight.addEventListener('click', () => driver.steer(1));

  // Camera libera: trascinamento (un dito o il mouse) per girare attorno al mezzo, rotella o
  // pizzico per lo zoom. Sotto i 6 px è un tocco, non un trascinamento.
  const canvas = renderer.domElement, touches = new Map();
  let travel = 0, pinch = 0;
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (ev) => {
    if (phase === 'menu') return;
    canvas.setPointerCapture(ev.pointerId);
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    travel = 0;
    pinch = touches.size === 2 ? spread() : 0;
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = touches.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    Object.assign(p, { x: ev.clientX, y: ev.clientY });
    if (touches.size === 2) {
      const d = spread();
      if (pinch > 0 && d > 0) (mode === 'walk' ? walk : rig).zoom(pinch / d);
      pinch = d;
    } else if ((travel += Math.abs(dx) + Math.abs(dy)) > 6) { if (mode === 'walk' && phase === 'drive') walk.look(dx, dy); else rig.drag(dx, dy); }
  });
  const lift = (ev) => { touches.delete(ev.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (ev) => {
    if (phase === 'menu') return;
    ev.preventDefault();
    (mode === 'walk' && phase === 'drive' ? walk : rig).zoom(Math.exp(clamp(ev.deltaY, -120, 120) * 0.0015));
  }, { passive: false });
  ui.el.btnFollow.addEventListener('click', () => rig.follow());
  document.getElementById('btn-walk').addEventListener('click', (ev) => { ev.currentTarget.blur(); toggleWalk(); });
  document.getElementById('btn-walk-view').addEventListener('click', (ev) => { ev.currentTarget.blur(); toggleWalkView(); });
  { // la levetta del telefono: spinta fino in fondo si corre
    const stick = document.getElementById('stick'), knob = stick.firstElementChild;
    let id = null;
    const set = (x, y) => { walk.stick.x = x; walk.stick.y = y; knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`; };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const b = stick.getBoundingClientRect(), R = b.width * 0.34;
      const x = (ev.clientX - b.left - b.width / 2) / R, y = (ev.clientY - b.top - b.height / 2) / R, l = Math.max(1, Math.hypot(x, y));
      set(x / l, y / l);
    };
    stick.addEventListener('pointerdown', (ev) => { ev.preventDefault(); id = ev.pointerId; stick.setPointerCapture?.(id); move(ev); });
    stick.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, () => { id = null; set(0, 0); });
    stick.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }
  addEventListener('keyup', (ev) => walk.keys.delete(ev.key.toLowerCase()));
  addEventListener('blur', () => walk.keys.clear());
  // Blocco M3: in mongolfiera il pulsante passa dalla vista dalla cesta (prima persona) a quella esterna (terza)
  ui.el.btnView.addEventListener('click', () => {
    rig.toggleView();
    const label = rig.view === 'in' ? 'Vista esterna' : 'Vista dalla cesta';
    ui.el.btnViewLabel.textContent = label;
    ui.el.btnView.setAttribute('aria-label', label);
  });
  // Fine del giro: la mongolfiera atterra al decollo e si riparte con l'ultima auto dalla via più vicina (decisione 3)
  let landing = 0;
  events.on('balloon:landed', () => { landing = 2.2; });
  const finishTour = async () => {
    busy = true;
    await ui.fade(() => {
      useVehicle(lastCar);
      driver.resume();
      driver.start();
      rig.snap(driver);
      poseCar(0);
      minimap.draw(driver);
    });
    busy = false;
  };
  // Blocco M2 / N5c: dalla panchina dei Caduti si torna al mezzo, da Hortus si riprende il percorso a piedi
  ui.el.btnBench.addEventListener('click', async () => {
    if (busy || !driver.sitting) return;
    const isStand = driver.sitting.action === 'stand' || driver.sitting.lm === 'hortus';
    if (isStand) {
      ui.el.btnBench.hidden = true;
      ui.el.card.classList.remove('is-visible');
      ui.cardTimer = 0;
      driver.standUp();
      return;
    }
    busy = true;
    ui.el.btnBench.hidden = true;
    await ui.fade(() => {
      driver.backToCar();
      rig.snap(driver);
      poseCar(0);
      minimap.draw(driver);
      ui.el.card.classList.remove('is-visible');
      ui.cardTimer = 0;
    });
    busy = false;
  });

  // Radio: musica ambient generata dal codice (11b). Si accende solo con un gesto (regola dei browser).
  const radioUi = () => {
    const on = Radio.on;
    ui.el.btnRadio.setAttribute('aria-pressed', String(on));
    ui.el.btnRadio.setAttribute('aria-label', on ? `Musica: ${Radio.title}` : 'Musica');   // blocco 4.4: lo stato lo dice aria-pressed
    ui.el.radioLabel.textContent = on ? Radio.title : 'Musica';
    ui.el.btnNext.hidden = ui.el.radioVol.hidden = !on;
  };
  Radio.onChange = radioUi;
  // Suoni del bosco: l'interruttore nella pausa (ricordato tra una visita e l'altra).
  const forestBtn = document.getElementById('btn-forest-sound');
  const forestUi = () => forestBtn.setAttribute('aria-checked', String(ForestSound.on));
  forestBtn.addEventListener('click', () => ForestSound.toggle());
  ForestSound.onChange = forestUi;
  forestUi();
  const toggleRadio = () => { Radio.toggle(); try { localStorage.setItem('gravina3d.radio', Radio.on ? '1' : '0'); } catch { /* pazienza */ } };
  ui.el.btnRadio.addEventListener('click', toggleRadio);
  ui.el.btnNext.addEventListener('click', () => Radio.next());
  // blocco 4.4: i lettori di schermo dicono il volume in percentuale
  const volText = (el) => el.setAttribute('aria-valuetext', `${Math.round(+el.value * 100)}%`);
  ui.el.radioVol.addEventListener('input', () => { Radio.volume(+ui.el.radioVol.value); volText(ui.el.radioVol); });
  volText(ui.el.radioVol);

  // Blocco 4.2: audio procedurale motore
  const engineUi = () => {
    const on = EngineAudio.enabled;
    ui.el.btnEngine.setAttribute('aria-pressed', String(on));
    ui.el.engineVol.hidden = !on;
    ui.el.engineVol.value = String(EngineAudio.volume);
    volText(ui.el.engineVol);
  };
  ui.el.btnEngine.addEventListener('click', () => {
    EngineAudio.toggle();
    engineUi();
  });
  ui.el.engineVol.addEventListener('input', () => {
    EngineAudio.setVolume(+ui.el.engineVol.value);
    volText(ui.el.engineVol);
  });
  engineUi();

  // Blocco N8: cartolina ad alta risoluzione con cornice in stile tufo e crediti
  const takePostcard = async (returnBlob = false) => {
    ui.showToast('Cartolina scattata!');
    renderer.render(scene, camera);
    const gl = renderer.domElement;
    const gw = gl.width, gh = gl.height;
    if (!gw || !gh) return null;

    let placeName = 'Centro storico';
    if (driver.sitting?.lm) {
      placeName = landmarks.find((l) => l.id === driver.sitting.lm)?.name || 'Panchina panoramica';
    } else if (mode === 'balloon') {
      placeName = 'Panoramica in mongolfiera';
    } else {
      const pos = subject().position;
      let nearLm = null, nearD = 48;
      for (const lm of landmarks) {
        if (!lm.at) continue;
        const d = Math.hypot(pos.x - lm.at[0], -pos.z - lm.at[1]);
        if (d < nearD) { nearD = d; nearLm = lm; }
      }
      if (nearLm) placeName = nearLm.name;
      else if (driver.edge?.name) placeName = driver.edge.name;
    }

    const pad = Math.round(Math.min(gw, gh) * 0.045);
    const bottomH = Math.round(Math.max(70, Math.min(gw, gh) * 0.15));
    const tw = gw + pad * 2, th = gh + pad * 2 + bottomH;

    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = tw;
    cardCanvas.height = th;
    const ctx = cardCanvas.getContext('2d');
    if (!ctx) return null;

    // Sfondo pergamena calda / tufo
    ctx.fillStyle = '#f4eee2';
    ctx.fillRect(0, 0, tw, th);

    // Filetto esterno dorato / bronzo caldo
    ctx.strokeStyle = '#cca84a';
    ctx.lineWidth = Math.max(2, Math.round(pad * 0.08));
    ctx.strokeRect(pad * 0.4, pad * 0.4, tw - pad * 0.8, th - pad * 0.8);

    // Filetto interno attorno alla foto
    ctx.strokeStyle = '#dfd3c3';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad - 1.5, pad - 1.5, gw + 3, gh + 3);

    // Render WebGL
    ctx.drawImage(gl, pad, pad, gw, gh);

    // Banda inferiore con scritte
    const textTop = pad + gh + Math.round(bottomH * 0.12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const titleSize = Math.max(18, Math.round(bottomH * 0.28));
    ctx.font = `600 ${titleSize}px 'Cinzel', Georgia, serif`;
    ctx.fillStyle = '#221b14';
    ctx.fillText('GRAVINA IN PUGLIA', tw / 2, textTop);

    const subSize = Math.max(12, Math.round(titleSize * 0.58));
    ctx.font = `italic 500 ${subSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#6d5a46';
    ctx.fillText(placeName, tw / 2, textTop + titleSize + 5);

    const credSize = Math.max(9, Math.round(titleSize * 0.38));
    ctx.font = `400 ${credSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#8e7c69';
    ctx.fillText('Un progetto di Giuseppe Cassano · giuseppecassano5bit.github.io/gravina-3d', tw / 2, textTop + titleSize + subSize + 11);

    const attrSize = Math.max(8, Math.round(credSize * 0.9));
    ctx.font = `400 ${attrSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#aba092';
    ctx.fillText('Dati geografici © OpenStreetMap (ODbL) · Elevazione Copernicus DEM', tw / 2, textTop + titleSize + subSize + credSize + 16);

    return new Promise((resolve) => {
      cardCanvas.toBlob(async (blob) => {
        if (!blob) { resolve(null); return; }
        if (returnBlob) { resolve(blob); return; }
        const slug = placeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        const filename = `cartolina-gravina-${slug || 'panorama'}.png`;
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              title: 'Cartolina da Gravina in Puglia',
              text: `Saluti da Gravina in Puglia (${placeName})!`,
              files: [file],
            });
            ui.showToast('Cartolina condivisa!');
            resolve(blob);
            return;
          } catch (err) {
            if (err.name === 'AbortError') { resolve(blob); return; }
          }
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        ui.showToast('Cartolina salvata!');
        resolve(blob);
      }, 'image/png');
    });
  };

  ui.el.btnPostcard?.addEventListener('click', () => takePostcard());
  ui.el.btnTourSkip?.addEventListener('click', () => driver.nextTourStop());
  ui.el.btnTourExit?.addEventListener('click', () => driver.stopTour());
  ui.el.btnPauseTour?.addEventListener('click', () => {
    if (driver.tour?.active) driver.stopTour();
    else driver.startTour(TOUR_STOPS, 0);
    resume();
  });

  // Blocco 4.5 (decisione del committente): sul telefono l'acceleratore c'è se lo si attiva (casella nella schermata
  // iniziale o interruttore nella pausa, ricordato), con un pulsante da tenere premuto; il consiglio resta il computer.
  let touchBoost = null;                   // ogni fotogramma: mostra o nasconde il pulsante
  if (ui.isTouch) {
    let on = false;
    try { on = localStorage.getItem('gravina_acceleratore') === 'true'; } catch { /* pazienza */ }
    const sync = () => { ui.el.boostCheck.checked = on; ui.el.btnPauseBoost.setAttribute('aria-checked', String(on)); };
    const set = (v) => { on = v; sync(); try { localStorage.setItem('gravina_acceleratore', String(on)); } catch { /* pazienza */ } };
    ui.el.boostOpt.hidden = ui.el.pauseBoost.hidden = false;
    sync();
    ui.el.boostCheck.addEventListener('change', () => set(ui.el.boostCheck.checked));
    ui.el.btnPauseBoost.addEventListener('click', () => set(!on));
    const B = ui.el.btnBoost, press = (v) => { driver.boosting = v; heli.input.boost = v; B.classList.toggle('is-on', v); };
    B.addEventListener('pointerdown', (ev) => { ev.preventDefault(); B.setPointerCapture?.(ev.pointerId); press(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) B.addEventListener(t, () => press(false));
    B.addEventListener('contextmenu', (ev) => ev.preventDefault());
    addEventListener('blur', () => press(false));
    /** Ogni fotogramma: il pulsante c'è in guida, anche a piedi (blocco 4.6), non in mongolfiera, in panchina, nel giro guidato. */
    touchBoost = () => {
      const show = on && phase === 'drive' && mode !== 'balloon' && !driver.sitting && !driver.tour?.active;
      if (B.hidden === show) { B.hidden = !show; if (!show) press(false); }
      // blocco 4.6: a piedi lo stesso pulsante fa correre la figurina
      const label = driver.onFoot ? 'Corri' : 'Accelera';
      if (show && B.dataset.label !== label) { B.dataset.label = label; B.querySelector('span').textContent = label; B.setAttribute('aria-label', `${label}: tieni premuto`); }
    };

    // Controlli touch dedicati al volo libero del convertiplano militare Osprey
    const bindHeliTouch = (id, prop, val) => {
      const el = document.getElementById(id);
      if (!el) return;
      const press = (active) => {
        heli.input[prop] = active ? val : 0;
        el.classList.toggle('is-active', active);
      };
      el.addEventListener('pointerdown', (ev) => { ev.preventDefault(); el.setPointerCapture?.(ev.pointerId); press(true); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => press(false));
      el.addEventListener('contextmenu', (ev) => ev.preventDefault());
    };
    bindHeliTouch('btn-heli-up', 'throttle', 1);
    bindHeliTouch('btn-heli-down', 'throttle', -1);
    bindHeliTouch('btn-heli-left', 'turn', 1);
    bindHeliTouch('btn-heli-right', 'turn', -1);
    bindHeliTouch('btn-heli-climb', 'climb', 1);
    bindHeliTouch('btn-heli-descend', 'climb', -1);
  }
  // Acceleratore: Shift tenuto premuto, su PC.
  if (!ui.isTouch) {
    addEventListener('keydown', (ev) => {
      if (ev.key === 'Shift') { driver.boosting = true; heli.input.boost = true; }
    });
    addEventListener('keyup', (ev) => {
      if (ev.key === 'Shift') { driver.boosting = false; heli.input.boost = false; }
    });
    addEventListener('blur', () => { driver.boosting = false; heli.input.boost = false; });
  }

  // Tastiera: frecce e WASD per guida e volo libero, P / Spazio per la pausa, Esc per riprendere, C per cartolina.
  addEventListener('keydown', (ev) => {
    if (ev.repeat) return;
    const k = ev.key;
    const onInput = ev.target instanceof Element && ev.target.closest('input, textarea, select');
    const onControl = ev.target instanceof Element && ev.target.closest('button, input, a');
    if ((k === 'c' || k === 'C') && !onInput && phase !== 'menu') {
      takePostcard();
      ev.preventDefault();
      return;
    }
    if ((k === 'p' || k === 'P' || (k === ' ' && !onControl && mode !== 'osprey'))) {
      if (phase === 'drive') pause(); else if (phase === 'pause') resume();
      ev.preventDefault();
      return;
    }
    if (k === 'Escape') {
      if (phase === 'pause') { resume(); return; }
      if (driver.tour?.active) { driver.stopTour(); return; }
    }
    if ((k === 'm' || k === 'M') && !onControl && phase !== 'menu') { toggleRadio(); return; }
    if ((k === 'v' || k === 'V') && !onInput && phase !== 'menu') {
      EngineAudio.toggle();
      engineUi();
      ev.preventDefault();
      return;
    }
    if (phase !== 'drive' || onInput) return;           // blocco 4.4: sui cursori del volume le frecce li spostano
    if (k === 'f' || k === 'F') { toggleWalk(); ev.preventDefault(); return; }
    if (mode === 'walk') {
      const key = k.toLowerCase();
      if (key === 't') toggleWalkView();
      else if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) { walk.keys.add(key); ev.preventDefault(); }
      return;
    }
    if (mode === 'osprey') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { heli.input.turn = 1; ev.preventDefault(); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { heli.input.turn = -1; ev.preventDefault(); }
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') { heli.input.throttle = 1; ev.preventDefault(); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { heli.input.throttle = -1; ev.preventDefault(); }
      else if (k === ' ' || k === 'e' || k === 'E' || k === 'r' || k === 'R') { heli.input.climb = 1; ev.preventDefault(); }
      else if (k === 'q' || k === 'Q' || k === 'c' || k === 'C') { heli.input.climb = -1; ev.preventDefault(); }
      return;
    }
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { driver.steer(-1); ev.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { driver.steer(1); ev.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') { driver.chooseStraight(); ev.preventDefault(); }
  });

  addEventListener('keyup', (ev) => {
    if (mode === 'osprey') {
      const k = ev.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ArrowRight' || k === 'd' || k === 'D') heli.input.turn = 0;
      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'ArrowDown' || k === 's' || k === 'S') heli.input.throttle = 0;
      if (k === ' ' || k === 'e' || k === 'E' || k === 'r' || k === 'R' || k === 'q' || k === 'Q' || k === 'c' || k === 'C') heli.input.climb = 0;
    }
  });

  // Se si cambia app o scheda (una telefonata, un messaggio) il viaggio va in pausa.
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Adattamento alla finestra e alla rotazione del telefono
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h;
    camera.fov = w < h ? CONFIG.camera.fovPortrait : CONFIG.camera.fov;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (phase === 'pause') pauseMap.resize();
    reframe();
  };
  addEventListener('resize', resize);
  resize();

  // Partenza: il centro storico è pronto; la città si costruisce a pezzi nei prossimi secondi.
  performance.mark('gravina:pronto');
  let cityDone = false;
  const buildCity = () => {
    if (cityDone) return;
    const p = subject().position;
    if (!Tiles.buildSome([p.x, -p.z], CONFIG.city.buildBudget, areas)) {
      cityDone = true;
      performance.mark('gravina:completo');
    }
  };
  ui.enableStart(
    () => {
      phase = 'drive';
      try { if (localStorage.getItem('gravina3d.radio') === '1' && !Radio.on) Radio.toggle(); } catch { /* pazienza */ }
      if (mode === 'balloon') rig.balloon();
      else if (mode === 'osprey') rig.heli();
      else rig.startDrive(driver);
      reframe();
      setTimeout(() => {
        if (mode === 'balloon') flight.start();
        else if (mode === 'osprey') heli.start();
        else if (!driver.running) driver.start();
      }, CONFIG.drive.startDelay * 1000);
    },
    () => {
      phase = 'drive';
      try { if (localStorage.getItem('gravina3d.radio') === '1' && !Radio.on) Radio.toggle(); } catch { /* pazienza */ }
      if (mode === 'balloon') rig.balloon();
      else if (mode === 'osprey') rig.heli();
      else rig.startDrive(driver);
      reframe();
      setTimeout(() => {
        if (mode === 'osprey' || mode === 'balloon') useVehicle(lastCar);
        if (!driver.running) driver.start();
        driver.startTour(TOUR_STOPS, 0);
      }, CONFIG.drive.startDelay * 1000);
    }
  );

  /** Avanza la simulazione di `dt` secondi (mezzo, camera, luci, interfaccia). */
  let mapTimer = 0;
  const _focus = new THREE.Vector3();
  let plateTimer = 0;
  const step = (dt) => {
    elapsed += dt;
    const S = subject();
    if (mode === 'balloon') { flight.update(dt, elapsed); poseBalloon(dt); }
    else if (mode === 'osprey') { heli.update(dt, elapsed); poseOsprey(dt); }
    else if (mode === 'walk') { if (phase === 'drive') walk.update(dt); poseWalk(dt); }
    else { driver.update(dt); poseCar(dt); }
    rig.update(dt, S);
    // in volo le ombre restano attorno al suolo sotto il velivolo (il riquadro delle ombre è di 180 m)
    updateSunShadow(sun, (mode === 'balloon' || mode === 'osprey') ? _focus.set(S.position.x, Terrain.heightAt(S.position.x, -S.position.z), S.position.z) : S.position);
    if (phase === 'menu') return;
    minimap.draw(S);
    ui.tickDecision(driver);
    touchBoost?.();
    const canWalk = phase === 'drive' && (mode === 'car' || mode === 'walk'), bw = document.getElementById('btn-walk');
    if (bw.hidden === canWalk) bw.hidden = !canWalk;
    const heliTouch = document.getElementById('heli-touch');
    if (heliTouch) {
      const showHeli = ui.isTouch && mode === 'osprey' && phase === 'drive';
      if (heliTouch.hidden === showHeli) heliTouch.hidden = !showHeli;
    }
    if (ui.el.btnFollow.hidden === rig.free) ui.el.btnFollow.hidden = !rig.free;
    ui.tickCard(dt);
    if ((mode === 'balloon' || mode === 'osprey' || mode === 'walk') && (plateTimer -= dt) <= 0) { plateTimer = 0.5; showPlate(); }
    if (landing > 0 && phase === 'drive' && !busy && (landing -= dt) <= 0) finishTour();
    // In panchina (blocco M2): dopo qualche secondo con la scheda, il pulsante per tornare al mezzo
    if (driver.sitting && phase === 'drive' && (sitTimer += dt) > 5 && ui.el.btnBench.hidden) ui.el.btnBench.hidden = false;
    // Blocco N8: aggiornamento continuo distanza per l'HUD del tour guidato
    if (driver.tour?.active && !driver.tour.visiting) {
      const curStop = driver.tour.stops[driver.tour.index];
      if (curStop?.at) {
        const d = Math.round(Math.hypot(driver.position.x - curStop.at[0], -driver.position.z - curStop.at[1]));
        ui.showTourHud(`Tappa ${driver.tour.index + 1}/${driver.tour.stops.length}: ${curStop.name} (a ${d} m)`);
      }
    }
    proximityTimer -= dt;
    if (proximityTimer <= 0) { proximityTimer = 0.25; checkLandmarks(); }
    if (phase === 'pause' && (mapTimer -= dt) <= 0) { mapTimer = 0.4; pauseMap.draw(S); }
    // Bosco (blocco L): alberi tra camera e figura, foschia e suoni solo dentro il bosco vero.
    Forest.update(camera, mode === 'car' && driver.onFoot ? Walker.mesh.position : S.position, dt);
    if ((forestTimer -= dt) <= 0) {
      forestTimer = 0.2;
      forestIn = forestAmount(S.position.x, -S.position.z);
      meninniIn = Meninni.amount(S.position.x, S.position.y, -S.position.z);   // blocco N4: vento e corvi al Casino di Meninni
    }
    forestFog += (smoothstep(0.3, 0.8, forestIn) - forestFog) * damp(0.6, dt);
    scene.fog.near = lerp(CONFIG.city.fogNear, 70, forestFog);
    scene.fog.far = lerp(CONFIG.city.fogFar, 640, forestFog);
    ForestSound.update(dt, { inside: forestIn, tetro: meninniIn, onFoot: mode === 'walk' || (mode === 'car' && driver.onFoot), speed: S.speed, paused: phase === 'pause' });
    Radio.duck(1 - 0.65 * ForestSound.level);
    EngineAudio.update(driver.speed, driver.top, driver.boost > 0.3 ? 1 : 0, phase === 'pause', mode === 'balloon' || mode === 'osprey' || mode === 'walk' || driver.onFoot || driver.sitting);
  };
  let forestTimer = 0, forestIn = 0, forestFog = 0, meninniIn = 0;

  // Strumenti per sviluppatori (?debug nell'URL)
  let debugEl = null;
  if (CONFIG.debug) {
    debugEl = Object.assign(document.createElement('div'), { className: 'debug' });
    document.body.append(debugEl);
    window.gravina = {
      THREE, CONFIG, scene, camera, renderer, network, driver, walk, toggleWalk, rig, Terrain, Ravine, Relief, Guida, Tiles, TileBuilder, MeshFit, Botromagno, Stadio, Sottopassi, Buildings, Details, Scenery, DATA, GEO, Plane, problems, landmarks,
      FACCIATE, SCUOLE, Meninni, Corvi, Villette, Gola, GOLA, Capotenda, Scacchi, Sportland,
      takePostcard, TOUR_STOPS,
      startTour: (idx = 0) => driver.startTour(TOUR_STOPS, idx),
      stopTour: () => driver.stopTour(),
      nextTourStop: () => driver.nextTourStop(),
      /** Costruisce subito tutti i riquadri della città (prove). */
      buildAll() { for (const t of Tiles.list) Tiles.build(t, areas); cityDone = false; buildCity(); },
      get phase() { return phase; },
      /** Fa avanzare la simulazione di `seconds` senza disegnare (test e screenshot). */
      advance(seconds, dt = 1 / 30) { for (let t = 0; t < seconds; t += dt) step(dt); },
      /** Colloca il mezzo sulla via più vicina a (est, nord), diretto verso `heading`. */
      placeAt(e, n, heading = [1, 0], back = 0) {
        const r = network.nearest(e, n, heading);
        driver.place(r.edge, r.dir, Math.max(0, r.s - back));
        return r.edge.name;
      },
      roadWalls, Balconi, Raddrizza, SpondaOvest, Passi, Walker, useVehicle, pause, resume, teleport, pauseMap, Radio, EngineAudio, Forest, ForestSound, flight, Volo, Burner, heli, OspreyAudio, VehicleFactory, forestAmount,
      get mode() { return mode; },
      /** Il mezzo disegnato (root, body, animate): per le prove sul tremolio (blocco 4.5). */
      get vehicle() { return car; },
      /** Teletrasporto verso il monumento con quell'id (in pausa). */
      goTo(id) { return teleport({ lm: landmarks.find((l) => l.id === id) }); },
    };
  }

  // Ciclo principale
  const clock = new THREE.Clock();
  let fpsAcc = 0, fpsFrames = 0;
  renderer.setAnimationLoop(() => {
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);   // tetto: niente salti dopo un cambio di scheda
    buildCity();
    step(dt);
    if (phase !== 'menu') ui.updateLabels(camera, innerWidth, innerHeight, (mode === 'balloon' || mode === 'osprey') ? 560 : 320, (mode === 'balloon' ? flight.position : mode === 'osprey' ? heli.position : null), CONFIG.balloon.minorLabels);
    Tiles.updateLod(camera);
    Balconi.update(camera, dt);
    Cascata.update(dt);
    Corvi.update(dt, camera);
    renderer.render(scene, camera);
    if (!CONFIG.debug) quality.tick(raw);
    if (debugEl) {
      fpsAcc += dt; fpsFrames++;
      if (fpsAcc > 0.5) {
        const info = renderer.info.render;
        const subInfo = mode === 'osprey'
          ? `Osprey x=${heli.position.x.toFixed(1)} y=${heli.position.y.toFixed(1)} z=${heli.position.z.toFixed(1)} v=${(heli.speed * 3.6).toFixed(1)} km/h`
          : mode === 'balloon'
          ? `Mongolfiera s=${flight.s.toFixed(1)} y=${flight.position.y.toFixed(1)}`
          : `via ${driver.edge ? driver.edge.name : 'libera'} (${driver.edge ? driver.edge.id : '-'}) s=${driver.s.toFixed(1)}/${driver.edge ? driver.edge.length.toFixed(1) : 0} v=${driver.speed.toFixed(1)}`;
        debugEl.textContent = `fps ${(fpsFrames / fpsAcc).toFixed(0)} · triangoli ${info.triangles} · draw ${info.calls} · ${phase}\n${subInfo}`;
        fpsAcc = 0; fpsFrames = 0;
      }
    }
  });
}

main().catch((err) => {
  console.error(err);
  const status = document.getElementById('status');
  // refactor v2: se mancano i dati lo si dice, invece di dare la colpa a WebGL
  const dati = err?.name === 'DatiMancanti' || err instanceof SyntaxError || err instanceof TypeError && /fetch/i.test(err.message);
  if (status) status.textContent = dati ? `Impossibile caricare i dati del diorama (${err.message}): riprova tra poco.`
    : 'Impossibile avviare il diorama: serve un browser con WebGL.';
});

export { VEHICLES, main };
