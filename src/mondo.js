// Sezione 6 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, PALETTE } from './config.js';
import { Plane, TAU, clamp, fbm, hash2, lerp, rng } from './util.js';
import { COVER, DATA, GEO } from './dati.js';
import { Alveo } from './alveo.js';
import { DirupoCattedrale, Gola, PENDIO, Ravine, Relief, SpondaOvest, Terrain, ZONE } from './terreno.js';
import { PONTI_VIE, Sottopassi } from './rete.js';
import { Buildings } from './edifici.js';
import { PAVING, SURF, Stadio, Tiles } from './riquadri.js';
import { conMateria } from './materia.js';
import { Landmark } from './landmark.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6. COSTRUZIONE DEL MONDO
 *    Terreno, strade, ponte, torrente, edifici reali, monumenti, dettagli.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Materiale standard flat-shaded con colori per vertice. */
/** `materia`: grana leggera di pietra sui monumenti (fase 3, blocco D; solo per mesh non istanziate). */
/** `rilievo`: forza della grana (0,7 sui dettagli; 1 come nei riquadri, per i landmark .glb del blocco E). */
const vertexColorMaterial = ({ materia = false, rilievo = 0.7, ...o } = {}) => {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, ...o });
  if (!materia) return mat;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    conMateria(sh, { dichiara: 'varying vec3 vWPos;', colore: rilievo === 1 ? '' : `mRilievo = ${rilievo.toFixed(2)};` });
  };
  mat.customProgramCacheKey = () => `gravina-pietra-${rilievo}`;
  return mat;
};

/** Raccoglie triangoli con colore per faccia e li trasforma in una BufferGeometry. */
class TriBuilder {
  constructor() { this.pos = []; this.col = []; }
  tri(a, b, c, color) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) this.col.push(color.r, color.g, color.b);
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  /** Aggiunge una geometria esistente (non indicizzata o no) con un colore unico. */
  addGeometry(geo, color) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.col.push(color.r, color.g, color.b); }
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

/**
 * Sistema locale su un muro, per portali, rosoni e cornici: x lungo il muro,
 * y quota assoluta, z verso l'esterno (0 = filo del muro nel punto M, con
 * normale esterna n in [est, nord]). Le geometrie finiscono nel TriBuilder `tb`.
 */
function wallFrame(tb, M, n) {
  const t = [-n[1], n[0]];
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, -t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, -n[1]));
  m.setPosition(M[0], 0, -M[1]);
  const add = (geo, color, x = 0, y = 0, z = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.translate(x, y, z);
    g.applyMatrix4(m);
    tb.addGeometry(g, color);
  };
  /** Parallelepipedo con la base alla quota y (z = centro della profondità); `sy`: pendenza lungo x (blocco N1). */
  const box = (w, h, d, color, x, y, z, rz = 0, sy = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rz) g.rotateZ(rz);
    if (sy) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + p.getX(i) * sy); }
    add(g, color, x, y + h / 2, z);
  };
  /** Rosone: fondo scuro, ghiera, anello interno, raggi e disco centrale. */
  const rose = (x, y, r, rays, colors, z = 0) => {
    const { light, hole } = colors;
    add(new THREE.CylinderGeometry(r, r, 0.1, 20).rotateX(Math.PI / 2), hole, x, y, z + 0.05);
    add(new THREE.TorusGeometry(r + 0.12, Math.max(0.16, r * 0.12), 5, 20), light, x, y, z + 0.14);
    add(new THREE.TorusGeometry(r * 0.52, 0.07, 4, 16), light, x, y, z + 0.12);
    for (let k = 0; k < rays / 2; k++) add(new THREE.BoxGeometry(0.12, r * 2, 0.12).rotateZ((k * Math.PI * 2) / rays), light, x, y, z + 0.12);
    add(new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.24, 10).rotateX(Math.PI / 2), light, x, y, z + 0.14);
  };
  return { add, box, rose, m };
}

const World = {
  bounds() { const [minX, maxX, minN, maxN] = GEO.meta.area; return { minX, maxX, minN, maxN }; },

  /** Il punto sta in una delle zolle (la città e le appendici del blocco F)? */
  inZolle(e, n, pad = 0) {
    return (GEO.meta.zolle ?? [GEO.meta.area]).some(([a, b, c, d]) => e >= a - pad && e <= b + pad && n >= c - pad && n <= d + pad);
  },

  /** Punti campione delle strade (anche decorative) e dei binari usati per spianare il terreno. */
  conformerFeatures(network) {
    const features = [];
    // Blocco N2: lungo la terrazza di San Michele il terreno cade subito oltre il parapetto e risale al prato
    // (PENDIO): lì il raccordo con i tratti a piedi è corto.
    const terrazza = (e, n) => e > -78 && e < -34 && n > -190 && n < -124;
    for (const edge of [...network.edges, ...network.deco]) {
      if (edge.bridge || edge.span) continue;
      const stride = Math.max(1, Math.round(2 / edge.step));
      for (let i = 0; i <= edge.count; i += stride) {
        const k = i * 3, d = edge.depth?.[i] ?? 0, e = edge.samples[k], n = -edge.samples[k + 2];
        // nella trincea dei sottopassi (blocco M2) il terreno attorno resta al piano stradale: lì si ritaglia
        const P = edge.ponte, sotto = P && Math.hypot(e - P.c[0], n - P.c[1]);
        if (P && sotto < P.r + edge.width / 2) continue;   // perimetro-nord: sotto la luce del ponte il terreno resta nell'alveo
        if (edge.wet?.[i]) continue;                    // blocco N5: sui sassi del guado il terreno resta il letto del torrente
        // una via larga che arriva alla testata di un ponte ad arcate: dischi piccoli affiancati al posto di uno, che coprirebbe la prima luce
        const L = !P && edge.width > 8 && PONTI_VIE.find((p) => p.luci && Math.hypot(e - p.c[0], n - p.c[1]) < p.r + edge.width + 2);
        if (L) {
          const j = Math.min(edge.count, i + 1) * 3, h = Math.max(0, i - 1) * 3, te = edge.samples[j] - edge.samples[h], tn = -(edge.samples[j + 2] - edge.samples[h + 2]), l = Math.hypot(te, tn) || 1, f = edge.width / 2 - 1.2;
          for (const q of [-f, -f * 0.67, -f * 0.33, 0, f * 0.33, f * 0.67, f]) features.push({ e: e - (tn / l) * q, n: n + (te / l) * q, y: edge.samples[k + 1], r: 1.2, b: 1.5 });
          continue;
        }
        features.push({ e, n, y: edge.samples[k + 1] + (d > 0.3 ? d : 0), r: edge.width / 2, b: (edge.walk && (terrazza(e, n) || Gola.rock(e, n))) || DirupoCattedrale.vicino(e, n) || PONTI_VIE.some((P) => Math.hypot(e - P.c[0], n - P.c[1]) < P.r + 14) ? 2.5 : undefined });
      }
    }
    for (const edge of network.edges) {                  // sotto le arcate: il terreno fra una pila e l'altra (`flat`: non è una via)
      if (!edge.ponte?.luci) continue;
      const S = edge.samples, e = S[0], n = -S[2], k = edge.count * 3, L = Math.hypot(S[k] - e, -S[k + 2] - n), u = [(S[k] - e) / L, (-S[k + 2] - n) / L];
      for (const [s, y, r] of edge.ponte.suolo) for (const d of [-5, -2.5, 0, 2.5, 5]) features.push({ e: e + u[0] * s - u[1] * d, n: n + u[1] * s + u[0] * d, y, r, b: 1.5, flat: true });
    }
    for (const { c, r, alveo, corso } of PONTI_VIE) {
      if (alveo === undefined) continue;                 // sotto le arcate resta il terreno vero
      for (const d of [-5, 0, 5]) features.push({ e: c[0] + corso[0] * d, n: c[1] + corso[1] * d, y: alveo, r: r - 3, b: 2.5 });   // l'alveo continua sotto
    }
    for (const node of network.nodes) if (node.plaza) features.push({ e: node.e, n: node.n, y: node.y, r: node.plaza, b: terrazza(node.e, node.n) || DirupoCattedrale.vicino(node.e, node.n) ? 2.5 : undefined });
    features.push(...Stadio.platform());   // blocco M1: lo stadio sta su un terrapieno piano
    // Blocco M1: fuori dal centro storico l'orlo dei dischi segue le vie che arrivano, e il terreno con lui.
    for (const node of network.nodes) {
      if (node.edges.length < 2 || Tiles.inZ0(node.e, node.n) || Sottopassi.nodeDepth(node) > 0.25) continue;
      const { r, spokes, ys } = Tiles.discRim(node);
      for (let k = 0; k < spokes; k += 2) {
        const a = (k / spokes) * TAU, x = node.pos.x + Math.cos(a) * r * 0.85, z = node.pos.z + Math.sin(a) * r * 0.85;
        features.push({ e: x, n: -z, y: ys[k], r: 1, b: PONTI_VIE.some((P) => Math.hypot(x - P.c[0], -z - P.c[1]) < P.r + 14) ? 2.5 : undefined });
      }
    }
    return features.concat(Tiles.railFeatures());
  },

  /** Calcare grigio chiaro di Botromagno (blocco M1): chiazze più scure e qualche ciuffo d'erba secca. */
  rockColor(c, ce, cn) {
    const r = hash2(Math.round(ce * 5) + 11, Math.round(cn * 5) - 7), f = fbm(ce * 0.08, cn * 0.08, 2);
    c.set(r > 0.9 ? '#ab9f84' : f > 0.15 ? '#d6ccb2' : f < -0.2 ? '#bfb397' : '#cbc0a4');
    if (r < 0.2 || f < -0.35) c.lerp(this._dry ??= new THREE.Color('#bba66a'), 0.55);   // erba secca tra le pietre
  },

  /**
   * Colore di una faccia del terreno: roccia, gradoni, macchia, piazze, campi… Restituisce true se la faccia è una parete di
   * roccia a strati (estetica 1: lo shader ci disegna strati, colature e ombra alla base, `Tiles` le dà il tipo PARETE).
   */
  faceColor(c, pal, { cy, slope, zone, side, ce, cn, areas }, out = null) {
    const T = CONFIG.terrain;
    let roccia = false;
    const r = hash2(Math.round(ce * 3), Math.round(cn * 3));
    const plat = side < 0 ? SpondaOvest.plateau(ce, cn) : 0;
    if (plat > 0 && SpondaOvest.inLanding(ce, cn)) {
      c.set(r > 0.5 ? '#bdb5a3' : '#b3ab98');                              // blocco 4.6: lo slargo lastricato oltre il ponte
    } else if (plat > 0.5) {
      // blocco 4.6: il pianoro della sponda ovest, calcare bianco a lastre con le crepe e le chiazze d'erba (foto da drone)
      const f = fbm(ce * 0.05, cn * 0.05, 2);
      c.set(r > 0.75 ? '#e4e0d5' : r > 0.45 ? '#d9d4c7' : r > 0.15 ? '#cec8b8' : '#bfb8a6');
      if (f > 0.16) c.lerp(this._grass ??= new THREE.Color('#8a9654'), 0.55 + (f - 0.16));
      if (slope < 0.85) c.lerp(this._cliff ??= new THREE.Color('#b8b09d'), 0.5);
    } else if (zone === ZONE.FLOOR && slope > 0.7) {
      c.copy(r > 0.35 ? pal.scrub : pal.scrubDark);
    } else if (zone === ZONE.WALL || slope < 0.6) {
      const band = Math.floor((cy - T.floorY) / 3.2);          // strati di tufo per quota
      c.copy(pal.strata[((band % 4) + 4) % 4]);
      if (slope > 0.85) c.lerp(pal.ledge, 0.5);                 // cenge con un po' di macchia
      roccia = true;
    } else if (zone === ZONE.SLOPE) {
      c.copy(r > 0.55 ? pal.ledge : pal.slope).lerp(pal.scrub, side < 0 ? 0.35 : 0.12);
    } else if (side > 0) {
      const area = areas.find((a) => ce > a.bb[0] && ce < a.bb[1] && cn > a.bb[2] && cn < a.bb[3] && Plane.contains(a.pts, ce, cn));
      if (area?.kind === 'meadow') {
        // blocco N2: la macchia del Fondovico; in basso, alla quota della terrazza di San Michele, il prato verde
        const low = cy < PENDIO.level(cn) + 0.9 && slope > 0.97;
        c.copy(low ? pal.park : r > 0.45 ? pal.scrub : pal.scrubDark).lerp(pal.slope, low ? 0.08 : 0.22);
      } else if (area) c.copy(area.kind === 'green' ? pal.park : pal.plaza);
      else c.copy(pal.townGround).lerp(pal.paving, r * 0.3);
    } else if (Relief.coverAt(ce, cn) === COVER.ROCCIA) {
      World.rockColor(c, ce, cn);                               // blocco M1: calcare lungo il ciglio e negli scavi
    } else {
      const f = fbm(ce * 0.012, cn * 0.012, 2);                 // campi a macchie verso Botromagno
      c.copy(f > 0.12 ? pal.fieldOlive : f < -0.12 ? pal.fieldOchre : pal.fieldGold);
      if (out) out.campi = true;                                // estetica 2b: appezzamenti e filari dallo shader (Tiles)
    }
    c.multiplyScalar(0.95 + r * 0.1);                           // piccola variazione "pietra viva"
    return roccia;
  },

  /** Basamento scuro sotto ogni zolla, come un plastico da esposizione. */
  buildPlinth() {
    const T = CONFIG.terrain, parts = (GEO.meta.zolle ?? [GEO.meta.area]).map(([a, b, c, d]) =>
      new THREE.BoxGeometry(b - a + 8, 6, d - c + 8).translate((a + b) / 2, T.baseY - 3, -(c + d) / 2));
    return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: PALETTE.plinth, roughness: 0.7, flatShading: true }));
  },

  /**
   * Strade del centro storico: nastri di "chianche" chiare con cordoli, più gli slarghi agli
   * incroci. Fuori dalla zona Z0 le vie sono nei riquadri della città (Tiles), in asfalto.
   * Anche questi nastri finiscono nei riquadri (strato "vie", per il punto medio di ogni
   * tratto): il materiale ha una faccia sola, quindi cordoli girati verso l'esterno e
   * superfici verso l'alto.
   */
  buildRoads(network) {
    const R = CONFIG.road;
    const paving = new THREE.Color(PALETTE.paving), curb = new THREE.Color(PALETTE.curb);
    const foot = new THREE.Color('#d9cba8'), tmp = new THREE.Color();
    for (const edge of network.edges) {
      if (edge.bridge) continue;
      // lavoro-mappa (08/12/2026, foto committente «La Porticina»): niente anello/rotonda al Belvedere Sulla Gravina,
      // il piazzale è pavimentato continuo in pietra chiara in Details.dirupoCattedrale
      if (edge.turn && Math.hypot(edge.samples[0] - 3, -edge.samples[2] - 153) < 9) continue;
      const S = edge.samples, half = edge.width / 2;
      const stride = Math.max(1, Math.round(2 / edge.step));
      const idx = [];
      for (let i = 0; i < edge.count; i += stride) idx.push(i);
      idx.push(edge.count);
      const L = [], Rr = [];
      for (const i of idx) {
        const i0 = Math.max(0, i - 1) * 3, i1 = Math.min(edge.count, i + 1) * 3;
        let tx = S[i1] - S[i0], tz = S[i1 + 2] - S[i0 + 2];
        const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const x = S[i * 3], y = S[i * 3 + 1] + R.lift, z = S[i * 3 + 2];
        L.push([x - tz * half, y, z + tx * half]);
        Rr.push([x + tz * half, y, z - tx * half]);
      }
      const base = edge.foot ? foot : paving, kind = PAVING[edge.surface] ?? SURF.PAVE;
      const drop = (p) => [p[0], p[1] - R.curbDepth, p[2]];
      for (let k = 0; k < L.length - 1; k++) {
        const i0 = idx[k], i1 = idx[k + 1];
        const me = (S[i0 * 3] + S[i1 * 3]) / 2, mn = -(S[i0 * 3 + 2] + S[i1 * 3 + 2]) / 2;
        if (!Tiles.inZ0(me, mn)) continue;                    // in città: Tiles._roads
        const tb = Tiles.builderAt(me, mn, 'vie');
        const out = [L[k][0] - Rr[k][0], 0, L[k][2] - Rr[k][2]];   // verso sinistra
        tmp.copy(base).multiplyScalar(k % 2 ? 1 : 0.965);    // lastroni alternati (da lontano, dove lo shader sfuma)
        // blocco N1: lastre, asfalto o ciottoli dallo shader, secondo la superficie OSM
        const sa = i0 * edge.step, sb = i1 * edge.step;
        tb.quad(L[k], Rr[k], Rr[k + 1], L[k + 1], tmp, [kind, half, half, sa, kind, -half, half, sa, kind, -half, half, sb, kind, half, half, sb], [0, 1, 0]);
        tb.quad(L[k], L[k + 1], drop(L[k + 1]), drop(L[k]), curb, null, out);
        tb.quad(Rr[k], drop(Rr[k]), drop(Rr[k + 1]), Rr[k + 1], curb, null, [-out[0], 0, -out[2]]);
      }
    }
    // Slarghi agli incroci: dischi di chianche col bordo (senza la faccia di sotto, che non si vede)
    for (const node of network.nodes) {
      if (!node.plaza || !Tiles.inZ0(node.e, node.n)) continue;
      if (Math.hypot(node.e - 3, node.n - 153) < 9) continue;   // piazzale «La Porticina»: niente disco rotondo
      const tb = Tiles.builderAt(node.e, node.n, 'vie');
      const g = new THREE.CylinderGeometry(node.plaza, node.plaza * 1.03, 0.9, 14).toNonIndexed();
      g.translate(node.pos.x, node.y + R.lift + 0.02 - 0.45, node.pos.z);
      const p = g.attributes.position, nrm = g.attributes.normal, info = [Tiles.discPaving(node), 0, -1, 0];
      for (let i = 0; i < p.count; i += 3) {
        const ny = nrm.getY(i);
        if (ny < -0.9) continue;
        tb.tri([p.getX(i), p.getY(i), p.getZ(i)], [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)],
          ny > 0.9 ? paving : curb, ny > 0.9 ? info : null, [nrm.getX(i), ny, nrm.getZ(i)]);
      }
    }
  },

  /**
   * MURETTI E RINGHIERE (blocco N1): dove una via del mezzo del centro storico corre più di 1 m sotto il
   * terreno accanto c'è un muro di contenimento in conci; dove corre più di 1 m sopra, un muretto basso
   * con la ringhiera di ferro. Solo a lato della carreggiata, fuori dalle case e dal canyon (lì ci sono i
   * parapetti dei belvederi), lontano dagli incroci. Strato «dettagli» dei riquadri: solo da vicino.
   */
  roadWalls(network) {
    const stone = new THREE.Color('#c9b48a'), iron = new THREE.Color('#2b2723'), c = new THREE.Color();
    const junctions = network.nodes.filter((N) => N.edges.length > 2 && Tiles.inZ0(N.e, N.n));
    let meters = 0;
    for (const edge of network.edges) {
      if (edge.bridge || edge.walk || edge.foot || edge.turn) continue;
      const S = edge.samples, half = edge.width / 2, stride = Math.max(1, Math.round(2 / edge.step));
      for (const side of [-1, 1]) {
        const run = [];
        const flush = () => {
          if (run.length >= 2) meters += this._wallRun(run, stone, iron, c);
          run.length = 0;
        };
        for (let i = 0; i <= edge.count; i += stride) {
          const k = i * 3, e = S[k], n = -S[k + 2], y = S[k + 1];
          const k1 = Math.max(0, i - 1) * 3, k2 = Math.min(edge.count, i + 1) * 3;
          let te = S[k2] - S[k1], tn = -(S[k2 + 2] - S[k1 + 2]);
          const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
          const oe = -tn * side, on = te * side;                                 // verso il lato
          const we = e + oe * (half + 0.45), wn = n + on * (half + 0.45);        // filo del muro
          const pe = e + oe * (half + 3), pn = n + on * (half + 3);              // il terreno accanto
          // prima il dislivello (quasi sempre sotto 1 m), poi i controlli che costano
          let dy = Tiles.inZ0(e, n) ? Terrain.sample(pe, pn).y - y : 0;
          if (Math.abs(dy) >= 1 && (Ravine.locate(pe, pn).t < 1 || Buildings.occupied(pe, pn) || Buildings.occupied(we, wn)
            || network.conformerClearance(we, wn) <= 0.25 || junctions.some((N) => Math.hypot(N.e - e, N.n - n) < N.plaza + 4))) dy = 0;
          if (Math.abs(dy) < 1) { flush(); continue; }
          if (run.length && Math.sign(run[0].dy) !== Math.sign(dy)) flush();
          run.push({ e: we, n: wn, y, dy, te, tn, oe, on });
        }
        flush();
      }
    }
    return Math.round(meters);
  },

  /** Un tratto di muro lungo la via: contenimento (dy > 0) o muretto con la ringhiera (dy < 0). */
  _wallRun(run, stone, iron, c) {
    const cut = run[0].dy > 0, th = 0.4;
    let m = 0;
    for (let k = 0; k + 1 < run.length; k++) {
      const A = run[k], B = run[k + 1], len = Math.hypot(B.e - A.e, B.n - A.n);
      if (len > 4) continue;
      const tb = Tiles.builderAt((A.e + B.e) / 2, (A.n + B.n) / 2, 'dettagli');
      const hA = cut ? clamp(A.dy - 0.3, 0.7, 2.2) : 0.5, hB = cut ? clamp(B.dy - 0.3, 0.7, 2.2) : 0.5;
      const P = (p, d, y) => [p.e + p.oe * d, y, -(p.n + p.on * d)];
      const ya = A.y + hA, yb = B.y + hB, la = A.y - 0.3, lb = B.y - 0.3;
      // conci su tutta la faccia: quota del suolo = cima del muro (zoccolo dello shader delle facciate)
      const info = (u0, u1, ga, gb) => [SURF.OLD, ga, ga + 1, u0, SURF.OLD, gb, gb + 1, u1, SURF.OLD, gb, gb + 1, u1, SURF.OLD, ga, ga + 1, u0];
      const u0 = (Math.floor(A.e * 7 + A.n * 3) % 800 + 800) % 800 * 100, u1 = u0 + len;
      c.copy(stone).multiplyScalar(0.96 + hash2(Math.round(A.e), Math.round(A.n)) * 0.06);
      tb.quad(P(A, 0, la), P(B, 0, lb), P(B, 0, yb), P(A, 0, ya), c, info(u0, u1, ya, yb), [-A.oe, 0, A.on]);          // verso la via
      tb.quad(P(A, th, la), P(B, th, lb), P(B, th, yb), P(A, th, ya), c, info(u0, u1, ya, yb), [A.oe, 0, -A.on]);      // dietro
      tb.quad(P(A, 0, ya), P(B, 0, yb), P(B, th, yb), P(A, th, ya), c.clone().multiplyScalar(1.06), null, [0, 1, 0]);  // cimasa
      if (k === 0 || k === run.length - 2) {                                    // testate
        const p = k === 0 ? A : B, y = k === 0 ? ya : yb, l = k === 0 ? la : lb;
        tb.quad(P(p, 0, l), P(p, th, l), P(p, th, y), P(p, 0, y), c, null, k === 0 ? [-A.te, 0, A.tn] : [B.te, 0, -B.tn]);
      }
      if (!cut) {                                                               // ringhiera: montanti e due correnti
        const r = 0.025, mid = th / 2, rail = (h) => {
          const a = P(A, mid, ya + h), b = P(B, mid, yb + h);
          tb.quad([a[0], a[1] - r, a[2]], [b[0], b[1] - r, b[2]], [b[0], b[1] + r, b[2]], [a[0], a[1] + r, a[2]], iron, null, [-A.oe, 0, A.on]);
          tb.quad([a[0], a[1] + r, a[2]], [b[0], b[1] + r, b[2]], [b[0], b[1] - r, b[2]], [a[0], a[1] - r, a[2]], iron, null, [A.oe, 0, -A.on]);
        };
        rail(0.95); rail(0.5);
        tb.box(A.e + A.oe * mid, A.n + A.on * mid, ya, 0.05, 1.0, 0.05, [A.te, A.tn], iron);
        if (k === run.length - 2) tb.box(B.e + B.oe * mid, B.n + B.on * mid, yb, 0.05, 1.0, 0.05, [B.te, B.tn], iron);
      }
      m += len;
    }
    return m;
  },

  /**
   * PONTE ACQUEDOTTO: prospetto con archi su due ordini, estruso per la
   * larghezza reale (5,5 m). Grandi arcate sul canyon, una fila di archetti
   * sotto l'impalcato: circa 25 archi in tutto, come l'originale.
   */
  buildBridge(network) {
    const edge = network.edges.find((e) => e.bridge);
    if (!edge) return new THREE.Group();
    const S = edge.samples, n = edge.count;
    const p0 = new THREE.Vector3(S[0], S[1], S[2]), p1 = new THREE.Vector3(S[n * 3], S[n * 3 + 1], S[n * 3 + 2]);
    const along = new THREE.Vector3().subVectors(p1, p0).setY(0);
    const L = along.length();
    along.normalize();
    const across = new THREE.Vector3(-along.z, 0, along.x);
    const deckAt = (x) => lerp(p0.y, p1.y, x / L) + CONFIG.road.lift;
    const groundAt = (x) => { const e = p0.x + along.x * x, nn = -(p0.z + along.z * x); return Terrain.heightAt(e, nn) - 1.5; };

    // Grandi arcate: dove l'impalcato è ad almeno 15 m dal suolo.
    let xa = null, xb = null;
    for (let x = 0; x <= L; x += 1) if (deckAt(x) - groundAt(x) > 15) { xa ??= x; xb = x; }
    const shape = new THREE.Shape();
    shape.moveTo(0, deckAt(0));
    shape.lineTo(L, deckAt(L));
    const bottom = [];                                           // da est (x = L) verso ovest (x = 0)
    const big = [];
    if (xa !== null) {
      const bays = 4, bw = (xb - xa) / bays, pier = 3.2;
      for (let b = bays - 1; b >= 0; b--) big.push([xa + b * bw + pier / 2, xa + (b + 1) * bw - pier / 2]);
    }
    let x = L;
    const step = 2;
    for (const [o0, o1] of big) {
      for (; x > o1; x -= step) bottom.push([x, groundAt(x)]);
      const r = (o1 - o0) / 2, top = Math.min(deckAt((o0 + o1) / 2) - 11, deckAt(o0) - 11);
      const spring = top - r;
      bottom.push([o1, groundAt(o1)], [o1, spring]);
      for (let k = 1; k < 8; k++) { const a = (k / 8) * Math.PI; bottom.push([o0 + r + Math.cos(a) * r, spring + Math.sin(a) * r]); }
      bottom.push([o0, spring], [o0, groundAt(o0)]);
      x = o0 - step;
    }
    for (; x > 0; x -= step) bottom.push([x, groundAt(x)]);
    bottom.push([0, groundAt(0)]);
    for (const [bx, by] of bottom) shape.lineTo(bx, Math.min(by, deckAt(bx) - 1.2));
    shape.closePath();
    // Ordine superiore: archetti sotto l'impalcato, dove c'è vuoto sotto.
    for (let hx = 4; hx < L - 4; hx += 4.3) {
      if (deckAt(hx) - groundAt(hx) < 9) continue;
      const y0 = deckAt(hx) - 7.6, w = 1.3;
      const hole = new THREE.Path();
      hole.moveTo(hx - w, y0);
      hole.lineTo(hx + w, y0);
      hole.lineTo(hx + w, y0 + 2.6);
      hole.absarc(hx, y0 + 2.6, w, 0, Math.PI, false);
      hole.lineTo(hx - w, y0);
      shape.holes.push(hole);
    }
    const width = 5.5;
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 5 });
    // Colori: impalcato chiaro, pareti in tufo con leggera variazione per faccia.
    const tb = new TriBuilder();
    // landmark-2: la struttura (arcate, impalcato, cornici, lesene dei piloni) in `tb`, che il .glb può sostituire; parapetti,
    // pilastrini e ventagli delle testate (seguono le vie), rocce, ruderi e sponda ovest in `tbS`, una mesh a parte
    const tbS = new TriBuilder();
    const stone = new THREE.Color(PALETTE.stone), deck = new THREE.Color(PALETTE.paving), tmp = new THREE.Color();
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal;
    const m = new THREE.Matrix4().makeBasis(along, new THREE.Vector3(0, 1, 0), across).setPosition(p0.clone().setY(0).addScaledVector(across, -width / 2));
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < P.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].set(P.getX(i + k), P.getY(i + k), P.getZ(i + k)).applyMatrix4(m);
      const up = N.getY(i) > 0.9 && P.getY(i) > deckAt(P.getX(i)) - 0.3;
      tmp.copy(up ? deck : stone).multiplyScalar(0.94 + hash2(i, 7) * 0.1);
      tb.tri(v[0].toArray(), v[1].toArray(), v[2].toArray(), tmp);
    }
    // Colori di dettaglio architettonico e naturale
    const light = new THREE.Color('#ecdcb2');
    const local = (geo, color) => { geo.applyMatrix4(m); tb.addGeometry(geo, color); };
    const localS = (geo, color) => { geo.applyMatrix4(m); tbS.addGeometry(geo, color); };
    const slope = Math.atan2(p1.y - p0.y, L);
    // Blocco 4.4: muretti e pilastrini delle testate solo fuori dalla carreggiata delle vie che arrivano al
    // ponte (prima il raccordo ovest e i ventagli est chiudevano la via e il mezzo ci passava in mezzo).
    // Punti in coordinate locali (x lungo il ponte da est, z di traverso), mezzo spessore del muro `t`.
    const origin = p0.clone().setY(0).addScaledVector(across, -width / 2);
    const freeW = (w, t = 0.3) => {
      const r = network.closestSample(w.x, -w.z, (x) => x.bridge);
      return !r || r.d > r.edge.width / 2 + t + 0.35;
    };
    const free = (x, z, t) => freeW(origin.clone().addScaledVector(along, x).addScaledVector(across, z), t);
    /** Tratto libero più lungo di un muro da (x0, z0) a (x1, z1), da `from` (0 = inizio, 1 = fine): [t0, t1] o null. */
    const freeSpan = (x0, z0, x1, z1, t = 0.3) => {
      const len = Math.hypot(x1 - x0, z1 - z0), k = Math.max(2, Math.ceil(len / 0.3));
      const ok = Array.from({ length: k + 1 }, (_, i) => free(lerp(x0, x1, i / k), lerp(z0, z1, i / k), t));
      let best = null;
      for (let i = 0; i <= k; i++) {
        if (!ok[i]) continue;
        let j = i;
        while (j < k && ok[j + 1]) j++;
        if (!best || j - i > best[1] - best[0]) best = [i, j];
        i = j;
      }
      return best && best[1] > best[0] ? [best[0] / k, best[1] / k] : null;
    };

    // Helper per pilastrino monumentale squadrato con capitello modanato in coordinate locali
    const pillar = (px, py, pz, h = 1.05) => {
      if (!free(px, pz, 0.45)) return;                       // blocco 4.4: mai sulla via
      const b = new THREE.BoxGeometry(0.82, 0.22, 0.82);
      b.translate(px, py + 0.11, pz);
      localS(b, light);
      const f = new THREE.BoxGeometry(0.72, h, 0.72);
      f.translate(px, py + 0.22 + h / 2, pz);
      localS(f, stone);
      const c = new THREE.BoxGeometry(0.88, 0.18, 0.88);
      c.translate(px, py + 0.22 + h + 0.09, pz);
      localS(c, light);
      const top = new THREE.ConeGeometry(0.52, 0.22, 4).rotateY(Math.PI / 4);
      top.translate(px, py + 0.22 + h + 0.18 + 0.11, pz);
      localS(top, light);
    };

    // Parapetti del ponte: da x = 0.9 a x = L - 0.9 (lasciano spazio ai pilastrini di testata)
    const pLen = L - 1.8;
    for (const zSide of [0.22, width - 0.22]) {
      // blocco 4.4: dove una via lascia il ponte di lato, il parapetto si ferma prima
      const span = freeSpan(0.9, zSide, L - 0.9, zSide, 0.25);
      if (!span) continue;
      const xa = lerp(0.9, L - 0.9, span[0]), xb = lerp(0.9, L - 0.9, span[1]), xm = (xa + xb) / 2, len = xb - xa;
      const pWall = new THREE.BoxGeometry(len, 1.0, 0.45).rotateZ(slope);
      pWall.translate(xm, deckAt(xm) + 0.5, zSide);
      localS(pWall, stone);
      const pCap = new THREE.BoxGeometry(len + 0.05, 0.10, 0.52).rotateZ(slope);
      pCap.translate(xm, deckAt(xm) + 1.05, zSide);
      localS(pCap, light);
      // pilastrino dove il parapetto si ferma prima della testata
      if (xa > 1.2) pillar(xa - 0.2, deckAt(xa), zSide);
      if (xb < L - 1.2) pillar(xb + 0.2, deckAt(xb), zSide);
    }

    // Pilastri monumentali alle testate (est e ovest)
    pillar(0.45, deckAt(0), 0.22);
    pillar(0.45, deckAt(0), width - 0.22);
    pillar(L - 0.45, deckAt(L), 0.22);
    pillar(L - 0.45, deckAt(L), width - 0.22);

    // Sponda est: innesti a ventaglio verso Via Fontana la Stella e la scalinata di Via giudice Montea
    // (blocco 4.4: solo il tratto fuori dalle vie, e il pilastrino alla fine del tratto)
    for (const [vSide, angle] of [[0.22, -0.32], [width - 0.22, 0.32]]) {
      const vLen = 2.8, x0 = 0.1, z0 = vSide, x1 = 0.1 - Math.cos(angle) * vLen, z1 = vSide - Math.sin(angle) * vLen;
      const span = freeSpan(x0, z0, x1, z1);
      if (!span || (span[1] - span[0]) * vLen < 0.8) continue;
      const [ta, tz] = span, len = (tz - ta) * vLen;
      const vx = lerp(x0, x1, (ta + tz) / 2), vz = lerp(z0, z1, (ta + tz) / 2);
      const vWall = new THREE.BoxGeometry(len, 1.0, 0.45).rotateY(angle);
      vWall.translate(vx, deckAt(0) + 0.5, vz);
      localS(vWall, stone);
      const vCap = new THREE.BoxGeometry(len + 0.05, 0.10, 0.52).rotateY(angle);
      vCap.translate(vx, deckAt(0) + 1.05, vz);
      localS(vCap, light);
      pillar(lerp(x0, x1, tz), deckAt(0), lerp(z0, z1, tz), 1.15);
    }

    // Cornici marcapiano rifinite: si arrestano contro i pilastri terminali e la spalla (senza sporgere nel vuoto)
    for (const z of [-0.18, width + 0.18]) {
      for (const drop of [7.9, 0.75]) {
        const band = new THREE.BoxGeometry(pLen, 0.38, 0.4).rotateZ(slope);
        band.translate(L / 2, deckAt(L / 2) - drop, z);
        local(band, light);
      }
      for (let k = 0; k + 1 < big.length; k++) {
        const x = (big[k][0] + big[k + 1][1]) / 2, y0 = groundAt(x) - 1, y1 = deckAt(x) - 8.1;
        if (y1 - y0 < 2) continue;
        const pier = new THREE.BoxGeometry(2.2, y1 - y0, 0.5);
        pier.translate(x, (y0 + y1) / 2, z);
        local(pier, stone);
      }
    }

    // Blocco 4.6: la sponda ovest come nelle foto (Wikimedia Commons, «viadotto Madonna della Stella» e le viste dal ponte):
    // niente spalla squadrata. L'ultima arcata nasce dalla rupe di calcarenite chiara a strati, con le bocche delle grotte
    // del villaggio rupestre; alla testata i parapetti si aprono a ventaglio; accanto alla rampa i ruderi delle case
    // rupestri senza tetto. Tutto fuori dalle vie (free) e sotto la quota della carreggiata.
    const atL = (x, z) => origin.clone().addScaledVector(along, x).addScaledVector(across, z);
    const gAt = (x, z) => { const w = atL(x, z); return Terrain.heightAt(w.x, -w.z); };
    const rockCols = ['#ddd5c3', '#cfc6b2', '#e4ddcc', '#c6bda8'].map((c) => new THREE.Color(c));
    const caveCol = new THREE.Color('#3b342c'), bushA = new THREE.Color('#4a5c30'), bushB = new THREE.Color('#3a4a26');
    const rr = rng(4602);
    const xr0 = Math.max(0, (xb ?? L - 24) - 6);
    // cenge a strati sul pendio ripido attorno alla testata: lastre chiare lungo le curve di livello (la stratificazione
    // delle foto), qua e là la bocca ad arco di una grotta che guarda a valle
    for (let x = xr0; x < L + 14; x += 2.4) {
      for (let z = -26; z < width + 26; z += 2.4) {
        const jx = x + (rr() - 0.5) * 2, jz = z + (rr() - 0.5) * 2;
        const w0 = atL(jx, jz), e = w0.x, n = -w0.z, g = Terrain.heightAt(e, n);
        const ge = (Terrain.heightAt(e + 1, n) - Terrain.heightAt(e - 1, n)) / 2, gn = (Terrain.heightAt(e, n + 1) - Terrain.heightAt(e, n - 1)) / 2;
        const slope = Math.hypot(ge, gn);
        if (slope < 0.45 || slope > 3 || g > deckAt(Math.min(jx, L)) - 1.2 || rr() > 0.6) continue;
        if (!free(jx, jz, 1.2)) continue;
        // asse lungo la curva di livello (perpendicolare alla pendenza), in coordinate del mondo (z = -nord)
        const ang = Math.atan2(gn, ge);                        // direzione di salita nel piano est-nord
        const w = 3.0 + rr() * 3.0, h = 0.8 + rr() * 0.6, d = 1.8 + rr() * 0.8;
        const slab = new THREE.BoxGeometry(w, h, d);
        slab.rotateY(ang + Math.PI / 2);                     // lato lungo lungo la curva di livello
        slab.translate(e, g + h * 0.12, -n);
        tbS.addGeometry(slab, rockCols[Math.floor(rr() * rockCols.length)]);
        if (slope > 0.8 && rr() < 0.16) {
          // la grotta: un arco scuro sul fronte che guarda a valle
          const de = -ge / slope, dn = -gn / slope, cw = 0.8 + rr() * 0.5, ch = 0.55;
          const cave = new THREE.BoxGeometry(cw, ch, 0.25), arch = new THREE.CylinderGeometry(cw / 2, cw / 2, 0.25, 7, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
          arch.translate(0, ch / 2, 0);
          for (const geo of [cave, arch]) {
            geo.rotateY(Math.atan2(de, -dn));                    // il fronte (asse z) guarda a valle
            geo.translate(e + de * 0.9, g + 0.1 + ch / 2, -(n + dn * 0.9));
            tbS.addGeometry(geo, caveCol);
          }
        } else if (rr() < 0.2) {
          const bush = new THREE.DodecahedronGeometry(0.45 + rr() * 0.35, 0).scale(1, 0.65, 1);
          bush.translate(e, g + h * 0.12 + h / 2 + 0.1, -n);
          tbS.addGeometry(bush, rr() < 0.5 ? bushA : bushB);
        }
      }
    }

    // Testata ovest: i parapetti si aprono a ventaglio sullo slargo lastricato (foto dal ponte), col pilastrino in fondo
    for (const [vSide, angle] of [[0.22, 0.38], [width - 0.22, -0.38]]) {
      const vLen = 3.4, x0 = L - 0.1, z0 = vSide, x1 = x0 + Math.cos(angle) * vLen, z1 = vSide - Math.sin(angle) * vLen;
      const span = freeSpan(x0, z0, x1, z1);
      if (!span || (span[1] - span[0]) * vLen < 0.8) continue;
      const [ta, tz] = span, len = (tz - ta) * vLen;
      const vx = lerp(x0, x1, (ta + tz) / 2), vz = lerp(z0, z1, (ta + tz) / 2);
      const vWall = new THREE.BoxGeometry(len, 1.0, 0.45).rotateY(angle);
      vWall.translate(vx, deckAt(L) + 0.5, vz);
      localS(vWall, stone);
      const vCap = new THREE.BoxGeometry(len + 0.05, 0.10, 0.52).rotateY(angle);
      vCap.translate(vx, deckAt(L) + 1.05, vz);
      localS(vCap, light);
      pillar(lerp(x0, x1, tz), deckAt(L), lerp(z0, z1, tz), 1.15);
    }

    // Ruderi delle case rupestri sulle terrazze a sud dello slargo, verso la Madonna della Stella (foto da drone e viste
    // dal ponte): celle in conci senza tetto, a U, con la porta; lontano dalle vie, dal pianoro e dalla chiesa.
    const chiesa = DATA.building('Chiesa Rupestre Madonna della Stella');
    const cc = chiesa ? Plane.centroid(DATA.pairs(chiesa[3][0])) : [1e9, 1e9];
    const ruin = [new THREE.Color('#d9cfb9'), new THREE.Color('#cbbfa5')];
    const freeE = (e, n, t) => { const r = network.closestSample(e, n, () => false); return !r || r.d > r.edge.width / 2 + t; };
    let ruins = 0;
    for (let tries = 0; tries < 120 && ruins < 7; tries++) {
      const e = -100 + rr() * 30, n = 280 + rr() * 20, x = 0, z = 0;
      if (Math.hypot(e - cc[0], n - cc[1]) < 7 || SpondaOvest.plateau(e, n) > 0.4 || SpondaOvest.inLanding(e, n)) continue;
      const W = 3.0 + rr() * 1.8, D = 2.6 + rr() * 1.2, rot = rr() * Math.PI;
      const corners = [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]].map(([dx, dz]) => [e + dx * Math.cos(rot) - dz * Math.sin(rot), n + dx * Math.sin(rot) + dz * Math.cos(rot)]);
      const gs = corners.map(([ce, cn]) => Terrain.heightAt(ce, cn));
      if (Math.max(...gs) - Math.min(...gs) > 2.2) continue;
      if (!corners.every(([ce, cn]) => freeE(ce, cn, 1.4)) || !freeE(e, n, 1.4)) continue;
      const base = Math.min(...gs) - 0.3, hi = Math.max(...gs), col = ruin[ruins % 2];
      const H = [1.0 + rr() * 1.2, 0.6 + rr() * 0.9, 0.9 + rr() * 1.2];
      // fondo e due fianchi (il fronte resta aperto: la porta crollata), a quote diverse (crolli)
      for (const [k, [mx, mz, len, h]] of [[0, -D / 2, W, H[0]], [-W / 2, 0, D, H[1]], [W / 2, 0, D, H[2]]].entries()) {
        const g = new THREE.BoxGeometry(k === 0 ? len : 0.45, h + hi - base, k === 0 ? 0.45 : len);
        g.translate(mx, base + (h + hi - base) / 2, mz).rotateY(rot);
        g.translate(e, 0, -n);
        tbS.addGeometry(g, col);
      }
      ruins++;
    }

    // Blocco 4.6: la tagliata, lo slargo, i muretti a secco e la torre (SpondaOvest)
    SpondaOvest.build(tbS, network);

    const mat = vertexColorMaterial({ roughness: 0.85, materia: true });
    const mesh = new THREE.Mesh(tb.build(), mat), sponda = new THREE.Mesh(tbS.build(), mat);
    mesh.castShadow = mesh.receiveShadow = sponda.castShadow = sponda.receiveShadow = true;
    mesh.name = 'ponte-acquedotto';
    sponda.name = 'ponte-sponda';
    // landmark-2: il .glb del ponte (tools/blender/ponte_acquedotto.py) sostituisce la struttura; stesso materiale.
    // Riferimento del modello: x lungo il ponte dalla testata est, y quota assoluta, z di traverso (0..width).
    Landmark.esterni.push({ id: 'ponte', mesh, triangoli: tb.pos.length / 9, matrice: m.clone(), materiale: mat });
    const group = new THREE.Group();
    group.name = 'ponte';
    group.add(mesh, sponda);
    return group;
  },

  /**
   * Il torrente del centro storico: nastro sottile sul fondo della gravina, che scende con le quote reali.
   * Nel canyon a nord-ovest e a sud di San Michele (i tratti con le sponde della CTR) l'acqua sta nei riquadri: `Alveo`.
   */
  buildRiver() {
    const { E, N } = Ravine.river, T = Alveo.tratti, capo = (p, i) => p && Math.hypot(E[i] - p.e, N[i] - p.n) < 0.5;
    const monte = T.length ? T[T.length - 1][0] : null, sud = T.length > 1 ? T[0][T[0].length - 1] : null;     // dove ricomincia Alveo a monte, e dove finisce a sud
    let parte = !sud;
    const tb = new TriBuilder(), color = new THREE.Color(PALETTE.river), half = 2.4;
    const ys = Array.from(E, (e, i) => Terrain.sample(e, N[i]).y + 0.35);
    /** Verso «a sinistra» nel vertice i: la media dei due tratti, così nelle curve il nastro non si apre. */
    const traverso = (i) => {
      let x = 0, y = 0;
      for (const k of [i - 1, i]) if (k >= 0 && k < E.length - 1) { const a = E[k + 1] - E[k], b = N[k + 1] - N[k], l = Math.hypot(a, b) || 1; x -= b / l; y += a / l; }
      const l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    for (let i = 0; i < E.length - 1; i++) {
      if (capo(monte, i)) break;
      if (!(parte ||= capo(sud, i))) continue;
      if (!this.inZolle(E[i], N[i]) && !this.inZolle(E[i + 1], N[i + 1])) continue;   // fuori dalle zolle niente torrente
      const tx = E[i + 1] - E[i], tn = N[i + 1] - N[i], l = Math.hypot(tx, tn) || 1, U = traverso(i), V = traverso(i + 1);
      // il primo e l'ultimo tratto si attaccano all'acqua di Alveo, a passi: lì il letto è ancora quello inciso nel terreno. Fra il
      // nastro sul fondo e l'alveo scavato c'è una soglia: un salto di mezzo metro, come il gradino del terreno
      const su = capo(monte, i + 1) ? monte : null, giu = capo(sud, i) ? sud : null, raccordo = su || giu, k = raccordo ? Math.ceil(l / 5) : 1;
      const P = (q) => {
        const t = q / k, e = lerp(E[i], E[i + 1], t), n = lerp(N[i], N[i + 1], t);
        const a = su && q === k ? su : giu && q === 0 ? giu : null;
        const h = a ? a.w : half, x = lerp(U[0], V[0], t) * h, z = lerp(U[1], V[1], t) * h;
        return { e, n, x, z, y: raccordo ? Terrain.sample(e, n).y + 0.35 : ys[i + t] };
      };
      for (const [a, q, v] of [[giu, 0, -1], [su, k, 1]]) {
        if (!a) continue;
        const { e, n, x, z, y } = P(q);
        tb.quad([e + x, a.y, -(n + z)], [e - x, a.y, -(n - z)], [e - x, y, -(n - z)], [e + x, y, -(n + z)], color, null, [tx * v, 0, -tn * v]);
      }
      for (let q = 0; q < k; q++) {
        const A = P(q), B = P(q + 1);
        tb.quad([A.e + A.x, A.y, -(A.n + A.z)], [A.e - A.x, A.y, -(A.n - A.z)], [B.e - B.x, B.y, -(B.n - B.z)], [B.e + B.x, B.y, -(B.n + B.z)], color);
      }
    }
    const mesh = new THREE.Mesh(tb.build(), vertexColorMaterial({ roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    return mesh;
  },

  /**
   * Mura urbane (tratti reali): muri di tufo che seguono il terreno, a pezzi da circa 2 m con la copertina. Blocco N2:
   * l'unico tratto dei dati (OSM w1512581512, sul promontorio oltre il ponticello di San Michele) sul satellite è un
   * muro basso lungo il sentiero: alto circa 1,8 m sul terreno più alto, spesso 0,7 m (prima un blocco di 5 m).
   */
  buildWalls() {
    const tb = new TriBuilder(), color = new THREE.Color(PALETTE.stoneDark), cap = new THREE.Color(PALETTE.stone);
    for (const flat of GEO.walls) {
      const pts = DATA.pairs(flat);
      for (let i = 0; i < pts.length - 1; i++) {
        const [e0, n0] = pts[i], [e1, n1] = pts[i + 1];
        const len = Math.hypot(e1 - e0, n1 - n0);
        if (len < 0.5) continue;
        const k = Math.max(1, Math.round(len / 2)), rot = Math.atan2(n1 - n0, e1 - e0);
        for (let j = 0; j < k; j++) {
          const ea = lerp(e0, e1, j / k), na = lerp(n0, n1, j / k), eb = lerp(e0, e1, (j + 1) / k), nb = lerp(n0, n1, (j + 1) / k);
          const ga = Terrain.heightAt(ea, na), gb = Terrain.heightAt(eb, nb), lo = Math.min(ga, gb) - 1.2, hi = Math.max(ga, gb) + 1.8;
          tb.addGeometry(new THREE.BoxGeometry(len / k + 0.08, hi - lo, 0.7).rotateY(rot).translate((ea + eb) / 2, (lo + hi) / 2, -(na + nb) / 2), color);
          tb.addGeometry(new THREE.BoxGeometry(len / k + 0.1, 0.12, 0.84).rotateY(rot).translate((ea + eb) / 2, hi + 0.06, -(na + nb) / 2), cap);
        }
      }
    }
    const mesh = new THREE.Mesh(tb.build(), vertexColorMaterial({ materia: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  },
};

export { TriBuilder, World, vertexColorMaterial, wallFrame };
