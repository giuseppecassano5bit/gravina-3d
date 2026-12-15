// Sezioni 6b, 6b-bis del vecchio index.html unico, divise con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, PALETTE } from './config.js';
import { Plane, TAU, clamp, fract, hash2, lerp, rng, valueNoise } from './util.js';
import { CTR_ALTEZZE, CTR_UNITA, CTR_ZONE, DATA, EARTH_TETTI, EDIFICI, FOTO_CASE, GEO } from './dati.js';
import { DirupoCattedrale, Ravine, SpondaOvest, Terrain, rioneDrop } from './terreno.js';
import { TriBuilder, vertexColorMaterial, wallFrame } from './mondo.js';
import { SURF, TileBuilder, Tiles } from './riquadri.js';
import { Landmark } from './landmark.js';
import { Celle } from './celle.js';
import { EARTH_FACCIATE, EARTH_QUOTE_TETTI, vieMuro } from './details/index.js';
import { FACCIATE } from './details/chiese.js';
import { SCUOLE } from './details/scuole.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6b. EDIFICI REALI E MONUMENTI
 *    Ogni sagoma reale viene estrusa come un blocco di tufo o intonaco.
 *    Altezze: dato reale se c'è, altrimenti 2–3 piani nel centro storico e
 *    3–5 nei quartieri moderni. Tetti piani a terrazza o a capanna in coppi;
 *    finestre e persiane lungo le facciate. Tutto finisce nei riquadri della
 *    sezione 6e (strato "edifici"), così il frustum culling lo scarta.
 * ═══════════════════════════════════════════════════════════════════════ */
const Buildings = {
  /** Centro storico (per altezze e colori). */
  isOld(e, n) { return e > -160 && e < 330 && n > -170 && n < 340; },

  /** Nei rioni Piaggio e Fondovico: sui gradoni sotto il ciglio o sulla discesa che porta al ciglio (lato città). */
  inRioni(e, n) { const L = Ravine.locate(e, n); return L.side > 0 && (L.t < 1 || rioneDrop(n, L.s).drop > 2.5); },

  /**
   * Altezza verosimile dell'edificio (m). Dal dato reale se c'è (numero di piani
   * o altezza di OpenStreetMap, o piani rilevati su Street View nel blocco N2b), altrimenti per zona:
   *  - rioni Piaggio e Fondovico: case povere a uno o due piani, a gradoni sul pendio;
   *  - centro storico: due o tre piani, tre per i palazzi grandi;
   *  - quartieri moderni: tre o quattro piani, quattro o cinque per i grandi edifici;
   *  - condomini da tre a cinque piani, chiese 12-15 m (sui gradoni sotto il ciglio 6,5 m), tettoie 3 m.
   */
  height(kind, height, area, e, n, seed, name) {
    const H = CONFIG.buildings.floorHeight;
    const special = { 'Palazzo Ducale Orsini': 15, 'Chiesa Rupestre Madonna della Stella': 6 };
    if (special[name]) return special[name];
    // blocco N2b: da 100 m in su l'altezza dice «almeno» (piani contati su Street View con la cima fuori dall'inquadratura):
    // il minimo, o la regola di sotto se è più alta
    if (height >= 100) return Math.max(height - 100, this.height(kind, 0, area, e, n, seed, name));
    if (height > 0) return height;
    // blocco N2: sotto il ciglio, sui gradoni dei rioni, solo chiesette di un piano (la sagoma OSM w411139697 nel
    // Fondovico, dove fino al blocco N1 stava San Michele delle Grotte)
    if (kind === 1) return Ravine.locate(e, n).t < 1 ? 6.5 : 12 + seed * 3;
    if (kind === 3) return 3.2;
    if (kind === 4) return H * (3 + Math.floor(seed * 3));          // blocco 4.6: da 4–6 a 3–5 (Street View, Via De Gasperi)
    if (kind === 5) return H * 3;
    if (this.inRioni(e, n)) return H * (area > 90 && seed > 0.4 ? 2 : 1 + (seed > 0.6 ? 1 : 0)) + 0.6;
    if (this.isOld(e, n)) return H * (area > 400 ? 3 : 2 + Math.floor(seed * 2)) + 0.6;
    return H * (area > 500 ? 4 + Math.floor(seed * 2) : 3 + Math.floor(seed * 2));
  },

  /**
   * Strisce a gradoni di una casa sul pendio dei rioni: la sagoma viene tagliata
   * in fasce parallele al ciglio (circa 3,5 m, perpendicolari alla discesa verso
   * il torrente) e ogni fascia è alta `height` sopra il suo terreno.
   * Restituisce { list: [{ poly, base, top }], at(e, n): quota del tetto,
   * steps: [{ M, d, len, y }] i salti tra una fascia e quella sotto (d = verso valle) }.
   */
  stepStrips(outer, ce, cn, height, dir = null, drop = 0) {
    const q = dir ? null : Ravine.side(ce, cn), l = q ? Math.hypot(q.e - ce, q.n - cn) || 1 : 1, d = dir ?? [(q.e - ce) / l, (q.n - cn) / l];
    const S = ([e, n]) => (e - ce) * d[0] + (n - cn) * d[1];
    // nei rioni fasce di circa 3,5 m; fuori (blocco N1) fasce che scendono di circa 2,4 m l'una, larghe almeno 4 m
    const s0 = Math.min(...outer.map(S)), s1 = Math.max(...outer.map(S)), size = dir ? Math.max(4, (s1 - s0) * 2.4 / Math.max(drop, 0.1)) : 3.5;
    const K = Math.max(2, Math.round((s1 - s0) / size));
    const list = [];
    for (let k = 0; k < K; k++) {
      const a = lerp(s0, s1, k / K), b = lerp(s0, s1, (k + 1) / K);
      const poly = Plane.clipHalfPlane(Plane.clipHalfPlane(outer, (p) => S(p) - a), (p) => b - S(p));
      if (poly.length < 3 || Math.abs(Plane.signedArea(poly)) < 1.5) continue;
      let lo = Infinity, hi = -Infinity;
      for (const [e, n] of poly) { const g = Terrain.heightAt(e, n); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      list.push({ poly, a, b, base: lo - 0.8, top: hi + height });
    }
    // i salti: dove una fascia è più alta di quella a valle, sul loro confine
    const steps = [];
    for (let k = 0; k + 1 < list.length; k++) {
      const up = list[k], down = list[k + 1], y = down.top;
      if (up.top - y < 2.6 || Math.abs(up.b - down.a) > 1e-6) continue;
      const cut = up.poly.filter((p) => Math.abs(S(p) - up.b) < 1e-6);
      if (cut.length < 2) continue;
      const [P, Q] = [cut[0], cut[cut.length - 1]], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len > 2) steps.push({ M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], d, len, y });
    }
    const at = (e, n) => {
      const s = S([e, n]);
      return (list.find((x) => s >= x.a - 0.01 && s <= x.b + 0.01) ?? list[list.length - 1]).top;
    };
    return list.length > 1 ? { list, at, steps } : null;
  },

  /** Direzione in cui scende il terreno sotto la sagoma (piano dei minimi quadrati sulle quote dei vertici): [est, nord]. */
  downhill(outer, heights) {
    const [ce, cn] = Plane.centroid(outer), hm = heights.reduce((a, h) => a + h, 0) / heights.length;
    let xx = 0, xy = 0, yy = 0, xh = 0, yh = 0;
    outer.forEach(([e, n], i) => { const x = e - ce, y = n - cn, h = heights[i] - hm; xx += x * x; xy += x * y; yy += y * y; xh += x * h; yh += y * h; });
    const det = xx * yy - xy * xy || 1, gx = (yy * xh - xy * yh) / det, gy = (xx * yh - xy * xh) / det, l = Math.hypot(gx, gy) || 1;
    return [-gx / l, -gy / l];
  },

  /**
   * Blocco N1: prisma di una casa del centro storico sulla sagoma, coi cortili: tetto e muri, senza la
   * faccia di sotto (non si vede). Nei muri aInfo = [SURF.OLD, quota del suolo nel vertice, quota del
   * tetto, metri lungo il muro + 100 × numero del muro]: lo shader della città ci disegna lo zoccolo in
   * conci, il marcapiano, il cornicione e i pluviali, a costo zero in triangoli.
   */
  prism(tb, poly, holes, base, top, wall, roof, seed, index, surf = SURF.OLD, zoccolo = null) {
    const c = new THREE.Color(), rings = [poly, ...holes], all = rings.flat();
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(poly.map(([e, n]) => new THREE.Vector2(e, n)), holes.map((h) => h.map(([e, n]) => new THREE.Vector2(e, n)))); } catch { /* sagoma degenere: solo i muri */ }
    for (const [i, j, k] of tris) tb.tri([all[i][0], top, -all[i][1]], [all[j][0], top, -all[j][1]], [all[k][0], top, -all[k][1]], roof, null, [0, 1, 0]);
    let w = Math.floor(seed * 97) * 7;
    rings.forEach((ring, r) => {
      const ccw = Plane.signedArea(ring) > 0, g = ring.map(([e, n]) => Terrain.heightAt(e, n));
      for (let i = 0; i < ring.length; i++) {
        const P = ring[i], Q = ring[(i + 1) % ring.length], gp = g[i], gq = g[(i + 1) % ring.length];
        const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 0.05) continue;
        let ox = (Q[1] - P[1]) / len, on = -(Q[0] - P[0]) / len;   // normale verso l'esterno (nei cortili, verso il cortile)
        if (ccw === (r > 0)) { ox = -ox; on = -on; }
        c.copy(wall).multiplyScalar(0.97 + hash2(index, i + r * 101) * 0.05);
        const u0 = (w++ % 900) * 100, u1 = u0 + Math.min(len, 99);
        let y0 = base;
        if (zoccolo && zoccolo[0] > base && zoccolo[0] < top) {   // fascia a tinta unita (SURF.PLAIN), senza triangoli sovrapposti
          y0 = zoccolo[0];
          tb.quad([P[0], base, -P[1]], [Q[0], base, -Q[1]], [Q[0], y0, -Q[1]], [P[0], y0, -P[1]], zoccolo[1],
            [SURF.PLAIN, gp, top, u0, SURF.PLAIN, gq, top, u1, SURF.PLAIN, gq, top, u1, SURF.PLAIN, gp, top, u0], [ox, 0, -on]);
        }
        tb.quad([P[0], y0, -P[1]], [Q[0], y0, -Q[1]], [Q[0], top, -Q[1]], [P[0], top, -P[1]], c,
          [surf, gp, top, u0, surf, gq, top, u1, surf, gq, top, u1, surf, gp, top, u0], [ox, 0, -on]);
      }
    });
  },

  /**
   * Blocco N2b: rudere urbano (OSM building=ruins sul lato della città: nel Piaggio e nel Fondovico, come nella foto a
   * 360° «Chiesa Rupestre di San Basilio», lug 2022). Sul contorno reale muri di tufo e calce a pezzi di 1–2 m, alti da
   * pochi decimetri a `hmax` (i più alti restano in piedi, con la cima spezzata), con le brecce dove il muro è crollato;
   * dentro il fondo di terra, senza tetto né finestre. Come le rovine di Botromagno (sezione 6d), ma di muratura di casa
   * e nello strato «edifici»: si vede anche da lontano.
   */
  ruin(tb, outer, holes, hmax, index) {
    const rnd = rng(7000 + index), c = new THREE.Color();
    const guscio = hmax >= 7;   // i gusci della conca sotto la Cattedrale: muri quasi interi, crollati solo qua e là
    const stone = ['#cdbf9e', '#c4b48f', '#d6c8a6', '#b9a885', '#d2c2a0', '#c9b896'].map((h) => new THREE.Color(h));
    const earth = new THREE.Color('#b8a07a'), rubble = new THREE.Color('#a38d68');
    const th = 0.5;
    [outer, ...holes].forEach((ring, r) => {
      // il muro sta dalla parte della muratura: dentro l'anello esterno, fuori dai cortili
      const left = (Plane.signedArea(ring) > 0) === (r === 0);
      let along = 0;
      for (let i = 0; i < ring.length; i++) {
        const P = ring[i], Q = ring[(i + 1) % ring.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 0.3) continue;
        const u = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len], m = left ? [-u[1], u[0]] : [u[1], -u[0]];
        const k = Math.max(1, Math.round(len / 1.4));
        for (let q = 0; q < k; q++) {
          const t = (q + 0.5) / k, v = valueNoise((along + t * len) * 0.28 + index * 7.1, index * 3.3) * 0.5 + 0.5;
          if (v < (guscio ? 0.06 : 0.14)) continue;                                    // breccia: il muro è crollato
          const h = guscio ? (v < 0.16 ? 1.2 + rnd() * 1.5 : hmax * (0.72 + 0.28 * v) - rnd() * 0.6)
            : v < 0.34 ? 0.18 + rnd() * 0.3 : Math.min(hmax, 0.55 + ((v - 0.34) / 0.66) * (hmax - 0.55) * (0.75 + rnd() * 0.35));
          const e = lerp(P[0], Q[0], t) + m[0] * th * 0.5, n = lerp(P[1], Q[1], t) + m[1] * th * 0.5;
          const y0 = Terrain.heightAt(e, n) - 0.4;
          const a = (rnd() - 0.5) * 0.08, uu = [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[1] * Math.cos(a) + u[0] * Math.sin(a)];
          const col = c.copy(stone[Math.floor(rnd() * 6)]).multiplyScalar(0.94 + hash2(index, i + q) * 0.1).clone(), T = th * (0.9 + rnd() * 0.2);
          if (guscio && q % 3 === 1 && h > 6) {
            // la finestra vuota del primo piano (su Earth i gusci hanno le aperture senza infissi)
            tb.box(e, n, y0, len / k + 0.06, 4.4, T, uu, col);
            tb.box(e, n, y0 + 5.6, len / k + 0.06, h + 0.4 - 5.6, T, uu, col);
          } else tb.box(e, n, y0, len / k + 0.06, Math.max(h, 0.15) + 0.4, T, uu, col);
        }
        along += len;
      }
    });
    // fondo dell'ambiente scoperchiato: terra battuta e calcinacci
    try {
      const tris = THREE.ShapeUtils.triangulateShape(outer.map(([e, n]) => new THREE.Vector2(e, n)), holes.map((h) => h.map(([e, n]) => new THREE.Vector2(e, n))));
      const all = [outer, ...holes].flat(), hy = all.map(([e, n]) => Terrain.heightAt(e, n) + 0.12);
      // il fondo è un piano tra i vertici: su un dislivello (il rudere 81 nella conca sotto la Cattedrale) farebbe lastre nel vuoto
      if (Math.max(...hy) - Math.min(...hy) > 2.5) return;
      tris.forEach(([i, j, k], f) => tb.tri([all[i][0], hy[i], -all[i][1]], [all[j][0], hy[j], -all[j][1]], [all[k][0], hy[k], -all[k][1]],
        c.copy(earth).lerp(rubble, hash2(index, f) * 0.6).clone(), null, [0, 1, 0]));
    } catch { /* sagoma degenere: solo i muri */ }
  },

  /** Prisma del tetto a capanna sul rettangolo orientato. */
  gable(tb, rect, y0, rise, color, gableColor) {
    const { c, u, v, hl, hw } = rect;
    const P = (a, b, y) => [c[0] + u[0] * a + v[0] * b, y, -(c[1] + u[1] * a + v[1] * b)];
    const A = P(-hl, -hw, y0), B = P(hl, -hw, y0), C = P(hl, hw, y0), D = P(-hl, hw, y0);
    const R0 = P(-hl, 0, y0 + rise), R1 = P(hl, 0, y0 + rise);
    tb.quad(A, B, R1, R0, color);
    tb.quad(C, D, R0, R1, color);
    tb.tri(A, R0, D, gableColor);
    tb.tri(B, C, R1, gableColor);
  },

  /**
   * Costruisce gli edifici del centro storico nei riquadri della città (strato "edifici" del
   * riquadro che contiene il baricentro), con torrini e cisterne. Le finestre si raccolgono
   * qui e si posano dopo i dettagli dei monumenti (placeWindows), che ne tolgono alcune.
   * Restituisce anche le quote dei monumenti per le etichette.
   */
  build(rockSpots = []) {
    const rnd = rng(1092);
    const col = (hex) => new THREE.Color(hex);
    const facadesOld = PALETTE.facadesOld.map(col), facadesNew = PALETTE.facadesNew.map(col);
    const roofFlat = PALETTE.roofFlat.map(col), roofTiles = PALETTE.roofTiles.map(col);
    const stone = col(PALETTE.stone), stoneDark = col(PALETTE.stoneDark);
    const windows = [], tops = new Map();
    this.balconyList = [];                 // blocco N1: balconi (porte-finestre, lastra, ringhiera, vasi)
    this.potList = [];                     // blocco N1: vasi di fiori accanto alle porte
    /** Sagome e quote dei tetti: servono alla camera per non finire dietro le case. */
    this.roofs = [];
    /** Indici (in GEO.buildings) delle chiese scavate nella roccia, costruite da caveChurch. */
    this.rockChurches = new Set();
    const tmpA = new THREE.Vector3();

    GEO.buildings.forEach(([kind, nameIdx, h, rings], index) => {
      const name = DATA.name(nameIdx);
      const outer = DATA.pairs(rings[0]);
      if (outer.length < 3) return;
      const holes = rings.slice(1).map((r) => DATA.pairs(r)).filter((r) => r.length >= 3);
      const area = Math.abs(Plane.signedArea(outer));
      const [ce, cn] = Plane.centroid(outer);
      // dati/edifici.json: la correzione di questa sagoma (fase 3, blocco A), se c'è
      const ritocco = EDIFICI.find((x) => Math.hypot(ce - x.at[0], cn - x.at[1]) < x.r) ?? null;
      if (ritocco?.cortile) holes.push(ritocco.cortile);   // chiostro
      // lavoro-mappa (08/12/2026, segnalazione committente + Google Earth 3D): la casetta OSM b44 davanti al Belvedere Sulla Gravina non esiste
      if (kind === 0 && Math.hypot(ce - 2.1, cn - 163.2) < 4) return;
      // canyon-nord-ponte (15/12/2026): il casotto OSM di 18 m² sul ciglio della conca non c'è né nella CTR né nella Foto 3 del committente
      if (Math.hypot(ce - 192, cn - 372) < 3 && area < 30) return;
      const seed = hash2(index, 1092);
      const tb = Tiles.builderAt(ce, cn, 'edifici');
      let gMin = Infinity, gMax = -Infinity;
      for (const [e, n] of outer) { const g = Terrain.heightAt(e, n); gMin = Math.min(gMin, g); gMax = Math.max(gMax, g); }
      // blocco 6: la base scende anche dove il terreno, fra due vertici, va sotto il vertice più basso (col DTM, sul dirupo dietro
      // l'abside della Cattedrale restava 0,1 m di vuoto sotto il muro); gMin e gMax, che fanno le altezze, restano ai vertici
      let gLow = gMin;
      for (let i = 0; i < outer.length; i++) {
        const [pe, pn] = outer[i], [qe, qn] = outer[(i + 1) % outer.length], L = Math.hypot(qe - pe, qn - pn);
        for (let k = 1; k < L; k += 1) gLow = Math.min(gLow, Terrain.heightAt(pe + (qe - pe) * k / L, pn + (qn - pn) * k / L));
      }
      const base = gLow - 0.8;
      const height = this.height(kind, h, area, ce, cn, seed, name);
      // blocco N3: le chiese con la facciata rifatta dalle foto hanno i muri alti come nella foto, sopra la strada
      const facade = kind === 1 ? FACCIATE.of(outer, name) : null;
      // lavoro-mappa (08/12/2026, Google Earth 3D zenitale e da sud): quota del cornicione (quota Earth − 355) e tetto
      // degli edifici misurati su Earth; corpo unico, senza le unità coi tetti a caso
      // (con solo offset_y o basamento l'edificio resta com'è, a gradoni o diviso in unità)
      const earthEd = ritocco && ['gronda', 'alto', 'tetto', 'falda', 'colore', 'senzaFinestre', 'cortile'].some((k) => k in ritocco) ? ritocco : null;
      // e nelle zone già rifatte l'altezza del cornicione dalla CTR della Regione Puglia (gronda − piede, tools/ctr_puglia.py)
      const ctr = kind !== 1 && CTR_ZONE.some(([e0, n0, e1, n1]) => ce > e0 && ce < e1 && cn > n0 && cn < n1)
        ? CTR_ALTEZZE.find((r) => Math.abs(r[0] - ce) < 0.15 && Math.abs(r[1] - cn) < 0.15) : null;
      // lavoro-mappa (08/12/2026): nelle zone di CTR_ZONE col quinto elemento la sagoma si divide nelle case della CTR
      const caseCTR = kind !== 1 && kind !== 7 && !earthEd && !facade
        ? CTR_UNITA.find((r) => Math.abs(r[0] - ce) < 0.15 && Math.abs(r[1] - cn) < 0.15) : null;
      const unita = caseCTR ? this.caseCTR(caseCTR, index, this.isOld(ce, cn) ? facadesOld : facadesNew, roofFlat, roofTiles, vieMuro(outer)) : null;
      let top = facade ? FACCIATE.street(facade) + facade.alto : earthEd?.gronda ? Math.max(earthEd.gronda, gMax + 3) : earthEd?.alto ? gMax + earthEd.alto : ctr ? gMax + ctr[2] : gMax + height;
      if (unita) top = Math.max(...unita.map((u) => u.top));
      if (facade) facade.top = top;
      const dy = facade ? 0 : ritocco?.offset_y ?? 0;   // alza o abbassa il corpo; la base non si stacca mai da terra
      tops.set(name ?? `#${index}`, { top: top + dy, at: [ce, cn] });

      // Chiese rupestri: niente blocco estruso, ma il fronte scavato nella roccia.
      if (kind === 1 && rockSpots.some(([e, n]) => outer.some(([x, y]) => Math.hypot(x - e, y - n) < 8))) {
        this.rockChurches.add(index);
        this.caveChurch(tb, outer, stone, stoneDark);
        return;
      }
      if (name === 'Chiesa Rupestre Madonna della Stella') {
        this.stellaChurch(tb, outer, base, roofTiles[1]);
        return;
      }

      if (name === 'Santa Maria del Suffragio') {   // lavoro-mappa: il Purgatorio con navata, transetto e cupola (Earth 3D)
        // landmark-3: come la Cattedrale, un gruppo suo che segue il riquadro (prima il volume era nelle parti comuni, uguale a
        // tutti i livelli): qui il volume col materiale dei riquadri, Details.build ci aggiunge la facciata col materiale dei
        // dettagli; il .glb sostituisce tutti e due. Riferimento del modello: assi del mondo con l'origine nel baricentro.
        const tbP = new TileBuilder(2048);
        tops.set(name, { top: this.purgatorioVolume(tbP, outer, base, gMax, stone, index), at: [ce, cn] });
        const volume = new THREE.Mesh(tbP.build(), Tiles.material);
        volume.name = 'purgatorio-volume';
        volume.receiveShadow = true;
        const gruppo = new THREE.Group();
        gruppo.name = 'purgatorio';
        gruppo.add(volume);
        Tiles.segui(ce, cn, gruppo);
        Tiles.group.add(gruppo);
        Landmark.esterni.push({ id: 'purgatorio', mesh: gruppo, triangoli: tbP.n, matrice: new THREE.Matrix4().makeTranslation(ce, 0, -cn),
          montato: (radice) => Tiles.segui(ce, cn, radice, gruppo) });
        return;
      }

      if (kind === 2) {
        this.roofs.push({ pts: outer, top: gMax + 24 });
        // landmark-2: una mesh sua col materiale dei riquadri (prima era nelle parti comuni del riquadro, uguale a tutti i
        // livelli), che segue il riquadro (visibile quando è costruito, ombra solo al livello pieno) e che il .glb sostituisce.
        // Riferimento del modello: assi del mondo (x est, y quota assoluta, z sud) con l'origine nel baricentro della sagoma.
        const tbC = new TileBuilder(4096);
        this.cathedral(tbC, outer, base, gMax, stone, stoneDark, roofTiles[0]);
        const mesh = new THREE.Mesh(tbC.build(), Tiles.material);
        mesh.name = 'cattedrale';
        mesh.receiveShadow = true;
        Tiles.segui(ce, cn, mesh);
        Tiles.group.add(mesh);
        Landmark.esterni.push({ id: 'cattedrale', mesh, triangoli: tbC.n, matrice: new THREE.Matrix4().makeTranslation(ce, 0, -cn),
          montato: (radice) => Tiles.segui(ce, cn, radice, mesh) });
        return;
      }

      // Blocco N2b: i building=ruins OSM sul lato della città sono ruderi (h = altezza dei muri più alti rimasti in piedi)
      if (kind === 7) {
        // lavoro-mappa (08/12/2026, Google Earth 3D da nord): nella conca sotto la Cattedrale i ruderi sono gusci di due piani
        // senza tetto, coi muri in piedi fino a 7–8 m sopra il vicolo; il rudere 81, grande quanto la conca, resta basso
        const guscio = area < 400 && DirupoCattedrale.floor(ce, cn)?.H > 8;
        if (guscio) { h = Math.max(h, 7); (this.gusci ??= []).push(outer); }
        this.roofs.push({ pts: outer, top: gMax + Math.min(h, guscio ? 7 : 2.5) + 0.5, rudere: true });
        this.ruin(tb, outer, holes, h, index);
        return;
      }

      const old = this.isOld(ce, cn), rural = kind === 6;   // blocco M1: il versante di Botromagno, uno o due piani coi coppi
      const hut = rural && SpondaOvest.plateau(ce, cn) > 0.5;   // blocco 4.6: la casetta di pietra in cima alla tagliata (foto da drone)
      const wall = kind === 1 ? stone : SCUOLE[name]?.muro ? new THREE.Color(SCUOLE[name].muro)   // blocco N3: San Giovanni Bosco è rosa
        : vieMuro(outer) ?? (hut ? new THREE.Color('#d2cab7') : rural ? facadesNew[[0, 1, 3][Math.floor(seed * 3)]] : (old ? facadesOld : facadesNew)[Math.floor(seed * 7) % (old ? 7 : 6)]);   // blocco 4.13: VIE_FACCIATE
      const rect = Plane.orientedRect(outer);
      // Rioni sul pendio: la casa scende a gradoni, a strisce parallele al ciglio, ognuna
      // alta `height` sopra il suo terreno; i tetti piani fanno da terrazza a quelle sotto.
      // Blocco N1: con le quote vere anche le case del centro storico con più di 2,5 m di dislivello scendono
      // a gradoni, nel verso della pendenza.
      // lavoro-mappa (08/12/2026, Google Earth 3D): tetti verificati su Earth per isolati con cortili o schiere di Via Piaggio e Fondovito
      const earthRoof = [
        [60.7, 113.5, 10, '#a35138'],   // b52: grande palazzo curvo a est di Via Piaggio (tetto a coppi rosso-terracotta)
        [-34.6, -26.6, 10, '#a66245'],  // b102: isolato con cortili a sud-ovest della Cattedrale (coppi invecchiati)
        [-31.0, -74.5, 10, '#a35d42'],  // b142: isolato con cortili a nord-ovest di Piazzetta Fondovico (coppi)
        [43.2, -109.9, 10, '#a3593e'],  // b163: isolato a nord-est di Piazzetta Fondovico (coppi)
        [56.7, -147.7, 10, '#9c8d78'],  // b177: grande palazzo storico sopra gli orti del Fondovito (coppi chiari grigio-ocra)
        [11.8, 97.4, 8, 'falda'],       // b50: Via Piaggio nord, tetto a falde coi coppi
        [5.7, 86.3, 8, 'falda'],        // b83: Via Piaggio centro, tetto a falde coi coppi
        [36.8, 96.1, 8, 'falda'],       // b51: Via Piaggio nord, tetto a falde coi coppi
        [33.6, 87.5, 8, 'falda'],       // b56: Via Piaggio nord, tetto a falde coi coppi
        [40.5, 77.1, 8, 'falda'],       // b59: Via Piaggio est, tetto a falde coi coppi
        [25.5, 105.4, 6, 'falda'],      // b53: casetta nord di Via Piaggio, tetto a falde
      ].find(([xe, xn, rr]) => Math.hypot(ce - xe, cn - xn) < rr)?.[3] ?? null;
      const steep = kind === 0 && !holes.length && rect.fill > 0.7;
      const strips = earthRoof === 'falda' || earthEd || unita ? null
        : steep && gMax - gMin > 1.2 && this.inRioni(ce, cn) ? this.stepStrips(outer, ce, cn, height)
        : steep && gMax - gMin > 2.5 ? this.stepStrips(outer, ce, cn, height, this.downhill(outer, outer.map(([e, n]) => Terrain.heightAt(e, n))), gMax - gMin) : null;
      const tiled = earthEd?.tetto ? earthEd.tetto !== 'piano' && !holes.length
        : earthRoof === 'falda' ? !strips && !holes.length
        : !strips && ((kind === 1 && !holes.length && facade?.tetto !== 'piano') || (rural && !holes.length) || (SCUOLE[name]?.tetto === 'coppi') || (kind === 0 && !holes.length && rect.fill > 0.86 && area < 280 && seed < (old ? 0.3 : 0.15)));
      const roof = earthEd?.colore ? new THREE.Color(earthEd.colore) : earthRoof && earthRoof.startsWith('#') ? new THREE.Color(earthRoof) : hut ? new THREE.Color('#a39b8c') : tiled ? roofTiles[Math.floor(seed * 13) % 4] : roofFlat[Math.floor(seed * 11) % 4];
      const rise = tiled ? earthEd?.falda ?? facade?.falda ?? Math.min(rural ? 2.4 : 4.5, rect.hw * (kind === 1 ? 0.7 : rural ? 0.45 : 0.55)) : 0;
      /** Quota del tetto nel punto (e, n): con i gradoni dipende dalla striscia. */
      const topAt = (e, n) => (strips ? strips.at(e, n) : top) + dy;

      // Suddivisione degli isolati in unità indipendenti con intonaci e tetti differenziati
      const S = ([e, n]) => (e - rect.c[0]) * rect.u[0] + (n - rect.c[1]) * rect.u[1];
      const s0 = Math.min(...outer.map(S)), s1 = Math.max(...outer.map(S)), span = s1 - s0;
      const canSplit = span > 12 && !holes.length && kind !== 1 && !strips && !earthEd && !SCUOLE[name]?.cortile && !SCUOLE[name]?.unico;   // blocco 4.10/4.11: Scacchi e Benedetto XIII sono corpi unici
      const K = canSplit ? Math.max(2, Math.round(span / 8.5)) : 1;
      let pieces = unita ?? (strips ? strips.list : null);
      if (!pieces) {
        if (K > 1) {
          pieces = [];
          for (let k = 0; k < K; k++) {
            const a = lerp(s0, s1, k / K), z = lerp(s0, s1, (k + 1) / K);
            let p = Plane.clipHalfPlane(Plane.clipHalfPlane(outer, (pt) => S(pt) - a), (pt) => z - S(pt));
            p = p.filter((pt, i) => Math.hypot(p[(i + 1) % p.length][0] - pt[0], p[(i + 1) % p.length][1] - pt[1]) > 0.05);
            if (p.length < 3 || Math.abs(Plane.signedArea(p)) < 2.5) continue;
            if (Plane.signedArea(p) < 0) p = [...p].reverse();
            const uWall = (old ? facadesOld : facadesNew)[Math.floor(hash2(index * 47 + k * 11, 719) * (old ? facadesOld.length : facadesNew.length))];
            const inSightCone = ce > -55 && ce < 4 && cn > 10 && cn < 310;
            const uTiled = earthRoof === 'falda' ? true : (inSightCone ? false : (hash2(index * 31 + k * 13, 523) < 0.68));
            const uRoof = uTiled ? roofTiles[Math.floor(hash2(index * 13 + k, 33) * roofTiles.length)] : roofFlat[Math.floor(hash2(index * 7 + k, 11) * roofFlat.length)];
            const uRise = uTiled ? Math.min(1.6, (z - a) * 0.25) : 0;
            const mid = (a + z) / 2, cc = [rect.c[0] + rect.u[0] * mid, rect.c[1] + rect.u[1] * mid];
            pieces.push({ poly: p, base, top, wall: uWall, tiled: uTiled, roof: uRoof, rise: uRise, cc, hw: (z - a) / 2 });
          }
        }
        if (!pieces || !pieces.length) pieces = [{ poly: outer, base, top, wall, tiled, roof, rise, cc: rect.c, hw: rect.hw }];
      }

      if (dy) pieces = pieces.map((p) => ({ ...p, top: p.top + dy, base: p.base + Math.min(dy, 0) }));
      // zoccolo sul pendio: [altezza sopra il punto più basso della strada, colore]
      const zoccolo = ritocco?.basamento ? [gMin + ritocco.basamento[0], new THREE.Color(ritocco.basamento[1])] : null;

      for (const piece of pieces) {
        const pRise = piece.rise ?? rise, pWall = piece.wall ?? wall, pRoof = piece.roof ?? roof, pTiled = piece.tiled ?? tiled;
        this.roofs.push({ pts: piece.poly, top: piece.top + Math.max(pRise, 1.5) + (kind === 1 ? 4 : 0), wall: piece.top, base: piece.base, i: index, ctr: !!unita });
        const pHoles = piece.holes ?? (strips ? [] : holes);
        this.prism(tb, piece.poly, pHoles, piece.base, piece.top, pWall, pTiled ? pWall : pRoof, seed, index, kind === 1 ? SURF.PLAIN : SURF.OLD, zoccolo);
        if (pTiled && !pHoles.length && earthEd?.tetto === 'padiglione') {
          this.hipOnFootprint(tb, piece.poly, Plane.orientedRect(piece.poly), piece.top, pRise, pRoof);
        } else if (pTiled && !pHoles.length) {
          this.gableOnFootprint(tb, piece.poly, piece.gable ?? { c: piece.cc ?? rect.c, u: rect.v, v: rect.u, hl: 1, hw: piece.hw ?? rect.hw }, piece.top, pRise, pRoof, pWall);
        }
      }
      // Sui salti tra un gradone e l'altro: una porta sulla terrazza di sotto e una finestra.
      if (strips) {
        for (const s of strips.steps) {
          const step = { ...s, y: s.y + dy };
          windows.push({ e: step.M[0] + step.d[0] * 0.05, n: step.M[1] + step.d[1] * 0.05, y: step.y + 1.15, yaw: Math.atan2(step.d[0], -step.d[1]), door: true, c: seed });
          if (step.len > 5) {
            const t = [-step.d[1], step.d[0]];
            windows.push({ e: step.M[0] + t[0] * 2 + step.d[0] * 0.05, n: step.M[1] + t[1] * 2 + step.d[1] * 0.05, y: step.y + 1.75, yaw: Math.atan2(step.d[0], -step.d[1]), door: false, c: hash2(index, 77) });
          }
        }
      }
      if (name === 'Chiesa San Francesco') this.sanFrancescoTower(tb, outer);   // il campanile vero, niente vela
      else if (kind === 1 && !facade) this.bellGable(tb, rect, top + dy + rise, stone, outer);   // blocco N3: la vela vera la disegna Details.facciata

      // Dettagli sui tetti piani: torrini delle scale, cisterne, comignoli.
      if (!tiled && kind !== 3 && area > 45 && !facade && !unita && !earthEd?.senzaFinestre) {   // lavoro-mappa: sulle case CTR niente torrini a caso
        const count = area > 300 ? 3 : 1 + (seed > 0.5 ? 1 : 0);
        for (let k = 0; k < count; k++) {
          const a = (rnd() - 0.5) * rect.hl * 1.2, b = (rnd() - 0.5) * rect.hw * 1.2;
          const e = rect.c[0] + rect.u[0] * a + rect.v[0] * b, n = rect.c[1] + rect.u[1] * a + rect.v[1] * b;
          if (!Plane.contains(outer, e, n)) continue;
          const big = rnd() > 0.55, db = Celle.at(e, n, 'minori', 2) ?? Tiles.builderAt(ce, cn, 'dettagli');   // solo da vicino: fase 4, blocco 2, nella cella
          if (big) db.box(e, n, topAt(e, n), 2.4, 2.3, 2.0, rect.u, wall);   // torrino delle scale
          else db.box(e, n, topAt(e, n), 0.8, 1.4, 0.8, rect.u, roof);      // cisterna o comignolo
        }
      }

      // Finestre e porte lungo il perimetro esterno. Blocco N1: le file delle finestre sono orizzontali,
      // contate dal tetto; la quota della strada si prende davanti a ogni colonna, e la porta sta lì: se la
      // soglia del piano terra è più alta della strada ci sono i gradini, dove c'è posto fuori dalla
      // carreggiata (altrimenti è una finestra); sotto un piano terra molto rialzato, una porta a filo strada.
      // lavoro-mappa (richiesta del committente): sulle case CTR solo le aperture contate su Earth (EARTH_FACCIATE), mai a caso
      if (kind === 3 || (earthEd?.alto ?? height) < 3.5 || unita || facade?.senzaFinestre || earthEd?.senzaFinestre) return;   // Sant'Agostino: solo le aperture viste
      const ccw = Plane.signedArea(outer) > 0, H = CONFIG.buildings.floorHeight;
      const earthFronti = EARTH_FACCIATE.filter((f) => f.edifici.some(([x, y]) => Math.hypot(ce - x, cn - y) < 0.3));
      for (let i = 0; i < outer.length; i++) {
        const [e0, n0] = outer[i], [e1, n1] = outer[(i + 1) % outer.length];
        const len = Math.hypot(e1 - e0, n1 - n0);
        if (len < 3) continue;
        let ox = (n1 - n0) / len, on = -(e1 - e0) / len;          // normale verso l'esterno
        if (!ccw) { ox = -ox; on = -on; }
        if (earthFronti.some((f) => ox * f.verso[0] + on * f.verso[1] > 0.8)) continue;   // lavoro-mappa: fronte contato su Earth
        const cols = Math.floor((len - 1) / (kind === 1 ? 5 : 3.1)), yaw = Math.atan2(ox, -on);
        // Balconi (blocco N1): circa una finestra alta su otto diventa una porta-finestra col balcone; ogni
        // tanto un balcone lungo su due finestre, coi vasi. Solo dove sotto il balcone resta l'altezza del mezzo.
        const C = [];
        for (let k = 0; k < cols; k++) {
          const t = (k + 0.5) / cols, e = lerp(e0, e1, t) + ox * 0.05, n = lerp(n0, n1, t) + on * 0.05;
          const roofY = topAt(e - ox * 0.3, n - on * 0.3), street = Terrain.heightAt(e + ox * 1.6, n + on * 1.6);
          const floors = Math.floor((roofY - 0.6 - street + 0.45) / H), Lg = roofY - 0.6 - floors * H;
          C.push({ e, n, roofY, street, floors, Lg, bal: new Map() });
        }
        if (kind !== 1 && !SCUOLE[name]?.liscia) {
          for (let k = 0; k < cols; k++) {
            const c = C[k];
            for (let f = 1; f < c.floors; f++) {
              if (c.bal.has(f) || hash2(index * 7 + i * 13, k * 17 + f) > 0.38) continue;
              const FL = c.Lg + f * H, over = Terrain.conformer.clearance(c.e + ox * 0.75, c.n + on * 0.75) < 0.3;
              if (FL + 2.6 > c.roofY - 0.3 || (over && FL - 0.45 < c.street + 3.4)) continue;
              const next = C[k + 1], long = next && !next.bal.has(f) && Math.abs(next.Lg - c.Lg) < 0.05 && f < next.floors && hash2(index, k * 5 + f) < 0.3
                && !(Terrain.conformer.clearance(next.e + ox * 0.75, next.n + on * 0.75) < 0.3 && FL - 0.45 < next.street + 3.4);
              const b = { e: c.e, n: c.n, ox, on, y: FL, w: 1.5, pots: Math.floor(hash2(k, index + f) * 2.6), wins: [] };
              c.bal.set(f, b);
              if (long) { next.bal.set(f, b); b.e = (c.e + next.e) / 2; b.n = (c.n + next.n) / 2; b.w = 1.5 + len / cols; b.pots = 3 + Math.floor(hash2(index, f) * 3); }
              this.balconyList.push(b);
            }
          }
        }
        for (let k = 0; k < cols; k++) {
          const { e, n, roofY, street, floors, Lg } = C[k], rise = Lg - street;
          let door = kind !== 1 && hash2(index * 31 + i, k) < 0.35, low = false, steps = 0;
          if (door && rise > 1.05) low = true;                                      // porta a filo strada, sotto il piano rialzato
          else if (door && rise > 0.12) {
            steps = Math.round(rise / 0.17);
            const reach = 0.2 + steps * 0.3;
            const fits = [-0.75, 0, 0.75].every((s) => Terrain.conformer.clearance(e + ox * reach - on * s, n + on * reach + ox * s) > 0.3);
            if (!fits) { door = false; steps = 0; }
          }
          if (low) windows.push({ e, n, y: street + 1.15, yaw, door: true, c: hash2(index, k) });
          else if (door) windows.push({ e, n, y: Math.max(Lg, street) + 1.15, yaw, door: true, c: hash2(index, k), steps, street });
          for (let f = 0; f < floors; f++) {
            if (kind === 1 && f === 0) continue;
            if (f === 0 && door && !low) continue;
            const bal = C[k].bal.get(f), y = bal ? Lg + f * H + 1.2 : Lg + 1.75 + f * H;
            if (!bal && (y + 0.8 > roofY - 0.4 || y < base + 0.3 || y - 0.675 < street + 0.4)) continue;
            if (low && y - 0.675 < street + 2.4) continue;
            const w = { e, n, y, yaw, door: false, c: hash2(index, k + f * 7), tall: !!bal };
            if (bal) bal.wins.push(w);
            windows.push(w);
          }
          // vasi di fiori accanto a qualche porta, fuori dalla carreggiata (blocco N1)
          if (door && !low && hash2(index + k, i * 3) < 0.22) {
            for (const sd of hash2(k, index * 3) < 0.5 ? [-1] : [-1, 1]) {
              const pe = e + ox * 0.35 - on * sd * 0.95, pn = n + on * 0.35 + ox * sd * 0.95;
              if (Terrain.conformer.clearance(pe, pn) > 0.35) this.potList.push({ e: pe, n: pn, y: Terrain.heightAt(pe, pn), c: hash2(index * 3 + k, sd + 5), s: 1.1 });
            }
          }
        }
      }
    });

    this.earthFacciate(windows);
    // case-foto.json: fabbricati che OSM e la CTR non hanno (pianta dai muri della CTR, quota dalla foto: indicativi)
    for (const [f, alto, tetto, muro] of FOTO_CASE.aggiunte) {
      const p = Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2], f[i * 2 + 1]]), poly = Plane.signedArea(p) < 0 ? [...p].reverse() : p, [ce, cn] = Plane.centroid(poly), h = p.map(([e, n]) => Terrain.heightAt(e, n));
      const base = Math.min(...h) - 0.8, top = h[0] + alto;
      this.roofs.push({ pts: poly, top: top + 1.5, wall: top, base, i: -1, ctr: true });
      this.prism(Tiles.builderAt(ce, cn, 'edifici'), poly, [], base, top, new THREE.Color(muro), new THREE.Color(tetto), 0.5, 0, SURF.OLD, null);
    }
    this.fotoCase(windows);
    this.windowList = windows.slice(0, CONFIG.buildings.maxWindows);
    return { tops, windowCount: this.windowList.length };
  },

  /**
   * Tetto a capanna ritagliato sulla sagoma reale: il colmo corre lungo
   * l'asse lungo del rettangolo orientato, ma le falde coprono solo la
   * sagoma (divisa lungo il colmo e triangolata), con i timpani chiusi.
   * Così nessun tetto sporge fuori dal perimetro, cioè sulla strada.
   */
  /**
   * CASE DELLA CTR (lavoro-mappa, 08/12/2026): la sagoma OSM divisa lungo le linee «dividente edificio civile» della CTR della
   * Regione Puglia (CTR_UNITA, tools/ctr_puglia.py). Ogni casa è alta come la sua gronda CTR, portata sul terreno del diorama
   * con lo scarto mediano fra il terreno e i punti «quota piede fabbricato» attorno alla sagoma (nel diorama il terreno del centro
   * storico sta 3–5 m sopra la CTR: così restano veri i salti fra le case); dove la CTR non dà la gronda vale la mediana delle
   * case vicine (vertici in comune), poi quella della sagoma. Tetto col colore delle viste zenitali di Earth (EARTH_TETTI),
   * a falde di coppi dove Earth li mostra; dove Earth non si legge (ombra) un tetto piano della tavolozza.
   * Restituisce i pezzi per il ciclo di Buildings.build: { poly, holes, base, top, wall, tiled, roof, rise, gable }.
   */
  /** Scarto fra il terreno del diorama e la CTR attorno a una sagoma di CTR_UNITA (mediana sui punti al piede; 4 m se non ce ne sono). */
  deltaCTR(row) {
    const foot = row[3], d = [];
    for (let i = 0; i < foot.length; i += 3) d.push(Terrain.heightAt(foot[i], foot[i + 1]) - foot[i + 2]);
    d.sort((a, b) => a - b);
    return d.length ? d[d.length >> 1] : 4;
  },

  caseCTR(row, index, walls, roofFlat, roofTiles, muro = null) {
    const P = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
    const [, , units] = row, delta = this.deltaCTR(row);
    const list = units.map(([r, g, inner]) => {
      const p = P(r), poly = Plane.signedArea(p) < 0 ? p.reverse() : p;
      return { poly, holes: inner.map(P), g: g ?? EARTH_QUOTE_TETTI.find(([e, n]) => Plane.contains(poly, e, n))?.[2] ?? null };
    });
    const mid = (v) => (v.sort((a, b) => a - b), v.length ? v[v.length >> 1] : null);
    // case-foto.json: corpi che nella foto hanno due altezze, divisi lungo una retta
    for (const [pe, pn, [ae, an, be, bn], q] of FOTO_CASE.quote) {
      const i = list.findIndex((u) => Plane.contains(u.poly, pe, pn));
      if (i < 0) continue;
      const u = list[i], lato = ([e, n]) => (be - ae) * (n - an) - (bn - an) * (e - ae);
      list.splice(i, 1, ...[1, -1].map((s, k) => ({ poly: Plane.clipHalfPlane(u.poly, (p) => s * lato(p)), holes: [], g: q[k] ?? u.g })).filter((x) => x.poly.length > 2 && Math.abs(Plane.signedArea(x.poly)) > 2));
    }
    const med = mid(list.filter((u) => u.g !== null).map((u) => u.g));
    const touch = (a, b) => a.poly.some(([x, y]) => b.poly.some(([p, q]) => Math.abs(x - p) < 0.2 && Math.abs(y - q) < 0.2));
    for (const u of list) if (u.g === null) u.gv = mid(list.filter((w) => w !== u && w.g !== null && touch(u, w)).map((w) => w.g)) ?? med;
    return list.map((u, k) => {
      let gMin = Infinity, gMax = -Infinity;
      for (const [e, n] of u.poly) { const t = Terrain.heightAt(e, n); gMin = Math.min(gMin, t); gMax = Math.max(gMax, t); }
      const g = u.g ?? u.gv, top = g === null ? gMax + 6 : Math.max(g + delta, gMax + 2.6);
      const r = Plane.orientedRect(u.poly), h = hash2(index * 53 + k * 7, 811);
      const foto = FOTO_CASE.case.find(([e, n]) => Plane.contains(u.poly, e, n)), tetto = foto?.[2] ? foto : EARTH_TETTI.find(([e, n]) => Plane.contains(u.poly, e, n));
      const tiled = !!tetto?.[3] && !u.holes.length;
      const roof = tetto ? new THREE.Color(tetto[2]) : (tiled ? roofTiles : roofFlat)[Math.floor(h * 4) % 4];
      return {
        poly: u.poly, holes: u.holes, base: gMin - 0.8, top, tiled, roof,
        wall: foto ? new THREE.Color(foto[4]) : muro ?? walls[Math.floor(hash2(index * 47 + k * 11, 719) * walls.length)],
        rise: tiled ? Math.min(2, r.hw * 0.5) : 0, gable: { c: r.c, u: r.u, v: r.v, hl: r.hl, hw: r.hw },
      };
    });
  },

  gableOnFootprint(tb, outer, rect, y0, rise, roofColor, wallColor) {
    const { c, v, hw } = rect;
    const across = ([e, n]) => (e - c[0]) * v[0] + (n - c[1]) * v[1];
    const lift = (p) => y0 + rise * Math.max(0, 1 - Math.abs(across(p)) / hw);
    const W = (p) => [p[0], lift(p), -p[1]];
    for (const side of [1, -1]) {
      const half = Plane.clipHalfPlane(outer, (p) => side * across(p));
      if (half.length < 3) continue;
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(half.map(([e, n]) => new THREE.Vector2(e, n)), [])) {
        const A = W(half[a]), B = W(half[b]), D = W(half[d]);
        const ny = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]);   // componente y della normale
        if (ny >= 0) tb.tri(A, B, D, roofColor); else tb.tri(A, D, B, roofColor);
      }
      // Timpani e pareti sotto le falde, lungo il perimetro (in entrambi i versi: niente facce invisibili).
      for (let i = 0; i < half.length; i++) {
        const P = half[i], Q = half[(i + 1) % half.length];
        if (Math.abs(across(P)) < 0.02 && Math.abs(across(Q)) < 0.02) continue;   // taglio sul colmo
        const hp = lift(P), hq = lift(Q);
        if (hp - y0 < 0.05 && hq - y0 < 0.05) continue;
        const p0 = [P[0], y0, -P[1]], q0 = [Q[0], y0, -Q[1]], q1 = [Q[0], hq, -Q[1]], p1 = [P[0], hp, -P[1]];
        tb.quad(p0, q0, q1, p1, wallColor);
        tb.quad(p0, p1, q1, q0, wallColor);
      }
    }
  },

  /**
   * Tetto a padiglione (dati/edifici.json, tetto: 'padiglione'): le falde salgono da ogni lato della sagoma fino al colmo,
   * lungo l'asse lungo e accorciato di mezza larghezza per capo. Pensato per sagome quasi rettangolari; i vertici di gronda
   * stanno sul perimetro, quindi niente sporge sulla strada.
   */
  hipOnFootprint(tb, outer, rect, y0, rise, color) {
    const { c, u, v, hl, hw } = rect;
    const [axis, L, S] = hl >= hw ? [u, hl, hw] : [v, hw, hl];
    const half = Math.max(0, L - S);
    const ring = Plane.signedArea(outer) > 0 ? outer : [...outer].reverse();
    const ridge = ([e, n]) => {
      const t = clamp((e - c[0]) * axis[0] + (n - c[1]) * axis[1], -half, half);
      return [c[0] + axis[0] * t, y0 + rise, -(c[1] + axis[1] * t)];
    };
    for (let i = 0; i < ring.length; i++) {
      const P = ring[i], Q = ring[(i + 1) % ring.length], A = [P[0], y0, -P[1]], B = [Q[0], y0, -Q[1]], R = ridge(Q), T = ridge(P);
      tb.tri(A, B, R, color);
      if (Math.hypot(R[0] - T[0], R[2] - T[2]) > 0.01) tb.tri(A, R, T, color);
    }
  },

  /**
   * CASE DEL PONTE E DEL BELVEDERE (FOTO_CASE, dati/case-foto.json, tools/foto_case.py; 14/12/2026): le aperture contate sulla Foto 4
   * del committente, a metri sotto la gronda; i lati visti senza aperture restano ciechi. I lati che nella foto non si vedono
   * prendono un ritmo INDICATIVO (deroga approvata col piano di canyon-nord-ponte): una colonna ogni 3,4 m, file contate dalla gronda,
   * una porta per lato dove la strada è vicina. I pannelli sono gli stessi del resto del centro storico (placeWindows).
   */
  /** Le case sulla conca a nord del Belvedere (zona CTR del 15/12/2026): aperture indicative sul ritmo di `fotoCase` (deroga in docs/VINCOLI.md). */
  CONCA: [110, 343, 215, 485],

  fotoCase(windows) {
    const { zona: [e0, n0, e1, n1], fronti, aggiunte } = FOTO_CASE, misura = { f: 0.675, b: 1.2, p: 1.2, g: 1.2 };
    const visto = (a, b) => fronti.some(([ae, an, be, bn]) => Math.hypot(ae - a[0], an - a[1]) < 0.3 && Math.hypot(be - b[0], bn - b[1]) < 0.3);
    const muri = this.roofs.filter((r) => r.ctr), zona = this.roofs.filter((r) => r.wall !== undefined && r.pts[0][0] > e0 - 30 && r.pts[0][0] < Math.max(e1, this.CONCA[2]) + 30 && r.pts[0][1] > n0 - 30 && r.pts[0][1] < Math.max(n1, this.CONCA[3]) + 30).map((r) => ({ r, bb: Plane.bbox(r.pts) }));
    for (const [ae, an, be, bn, apri] of fronti) {
      const L = Math.hypot(be - ae, bn - an), t = [(be - ae) / L, (bn - an) / L], o = [t[1], -t[0]];
      for (const [x, d, w, h, tipo, tinta] of apri) {
        const e = ae + t[0] * x + o[0] * 0.05, n = an + t[1] * x + o[1] * 0.05, casa = muri.find((r) => Plane.contains(r.pts, e - o[0] * 0.5, n - o[1] * 0.5));
        if (!casa) continue;
        const door = tipo === 'p' || tipo === 'g', street = Terrain.heightAt(e + o[0] * 1.2, n + o[1] * 1.2), tall = !door && h > 1.5;
        const y = door ? street + h / 2 : casa.wall - d;
        if (!door && y - h / 2 < street + 0.3) continue;
        const hh = door || tall ? 1.2 : 0.675;
        const f = { e, n, y: door ? y - 0.05 : y, yaw: Math.atan2(o[0], -o[1]), door, tall, c: tipo === 'g' ? 0.03 : 0.12 + 0.8 * hash2(Math.round(e * 10), Math.round((n + d) * 10)), sx: w / (door ? 1.2 : 0.95), sy: h / 2 / hh, tinta };
        windows.push(f);
        // niente lastra sopra la carreggiata più bassa di 3,4 m (il terreno del centro storico qui è più alto del vero): resta la porta-finestra
        const bassa = y - h / 2 - 0.45 < street + 3.4 && [-1, 0, 1].some((k) => Terrain.conformer.clearance(e + o[0] * 0.8 + t[0] * k, n + o[1] * 0.8 + t[1] * k) < 0.35);
        if (tipo === 'b' && !bassa) this.balconyList.push({ e, n, ox: o[0], on: o[1], y: y - h / 2, w: Math.max(1.5, w + 0.6), pots: 1, wins: [f] });
      }
    }
    muri.forEach((r, ri) => {
      const P = r.pts, [ce, cn] = Plane.centroid(P), [c0, c1, c2, c3] = this.CONCA;
      const conca = ce > c0 && ce < c2 && cn > c1 && cn < c3;              // 15/12/2026: case sulla conca, tutti i lati indicativi
      if (!(ce > e0 && ce < e1 && cn > n0 && cn < n1) && !conca) return;
      const ccw = Plane.signedArea(P) > 0, B = Plane.bbox(P);
      const accanto = zona.filter(({ r: q, bb }) => q !== r && bb[0] < B[1] + 2 && bb[1] > B[0] - 2 && bb[2] < B[3] + 2 && bb[3] > B[2] - 2);
      P.forEach((p, i) => {
        const a = ccw ? p : P[(i + 1) % P.length], b = ccw ? P[(i + 1) % P.length] : p, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 2.6 || visto(a, b)) return;
        const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], o = [t[1], -t[0]], cols = Math.max(1, Math.floor((L - 0.6) / 3.4));
        const porta = Math.floor(hash2(ri, i) * cols);
        for (let k = 0; k < cols; k++) {
          const x = (L * (k + 0.5)) / cols, e = a[0] + t[0] * x + o[0] * 0.05, n = a[1] + t[1] * x + o[1] * 0.05;
          const libero = accanto.reduce((m, { r: q }) => (q.wall > m && Plane.contains(q.pts, e + o[0] * 1.5, n + o[1] * 1.5) ? q.wall : m), -999);               // la casa di fronte, se è a meno di 1,5 m
          const street = Math.max(Terrain.heightAt(e + o[0] * 1.2, n + o[1] * 1.2), libero), yaw = Math.atan2(o[0], -o[1]);
          const via = k === porta && !(libero > -900) && Terrain.conformer.clearance(e + o[0], n + o[1]) < 3.5;
          if (via) windows.push({ e, n, y: street + 1.15, yaw, door: true, c: hash2(ri * 7 + i, k) });
          for (let y = r.wall - 1.8, f = 0; f < 7 && y > street + (via ? 3.4 : 1.5); y -= 3.2, f++) {
            if (hash2(ri * 13 + i, k * 11 + f) < 0.22) continue;
            const tall = hash2(ri + i, k + f * 3) < (conca ? 0.5 : 0.25), w = { e, n, y, yaw, door: false, c: hash2(ri + k, i * 7 + f), tall };
            windows.push(w);
            // Foto 3: le case sulla conca hanno un balcone quasi a ogni porta-finestra (ritmo indicativo), mai sopra la carreggiata
            if (conca && tall && y - 1.65 > street + 2.5 && Terrain.conformer.clearance(e + o[0] * 0.8, n + o[1] * 0.8) > 0.35) this.balconyList.push({ e, n, ox: o[0], on: o[1], y: y - 1.2, w: 1.8, pots: hash2(ri, k + f) < 0.4 ? 1 : 0, wins: [w] });
          }
        }
      });
    });
  },

  /**
   * Aperture dei fronti contati su Google Earth (EARTH_FACCIATE): per ogni apertura cerca, fra i lati delle sagome del fronte
   * rivolti nel verso giusto, quello che contiene la sua coordinata, e posa finestra, porta-finestra col balcone, porta o
   * portone ad arco alla quota indicata sopra la strada davanti.
   */
  earthFacciate(windows) {
    for (const F of EARTH_FACCIATE) {
      const lati = [];
      // quote assolute di Earth (m s.l.m.): sul diorama con lo scarto della CTR della sagoma (Buildings.deltaCTR), come i tetti
      const riga = F.assolute ? CTR_UNITA.find((r) => F.edifici.some(([x, y]) => Math.abs(r[0] - x) < 0.3 && Math.abs(r[1] - y) < 0.3)) : null;
      const dq = F.assolute ? (riga ? this.deltaCTR(riga) : 4) - 355 : 0;
      for (const [kind, , , rings] of GEO.buildings) {
        if (kind === 7) continue;
        const outer = DATA.pairs(rings[0]), [ce, cn] = Plane.centroid(outer);
        if (!F.edifici.some(([x, y]) => Math.hypot(ce - x, cn - y) < 0.3)) continue;
        const ccw = Plane.signedArea(outer) > 0;
        for (let i = 0; i < outer.length; i++) {
          const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
          if (len < 1) continue;
          let ox = (Q[1] - P[1]) / len, on = -(Q[0] - P[0]) / len;
          if (!ccw) { ox = -ox; on = -on; }
          if (ox * F.verso[0] + on * F.verso[1] > 0.8) lati.push({ P, Q, ox, on });
        }
      }
      const ax = Math.abs(F.verso[1]) > Math.abs(F.verso[0]) ? 0 : 1;   // fronte verso nord o sud: coordinata e
      const at = (s) => {
        for (const L of lati) {
          const a = L.P[ax], b = L.Q[ax];
          if (s < Math.min(a, b) - 0.05 || s > Math.max(a, b) + 0.05) continue;
          const t = (s - a) / (b - a || 1), e = lerp(L.P[0], L.Q[0], t) + L.ox * 0.05, n = lerp(L.P[1], L.Q[1], t) + L.on * 0.05;
          return { e, n, ox: L.ox, on: L.on, yaw: Math.atan2(L.ox, -L.on), street: Terrain.heightAt(e + L.ox * 1.6, n + L.on * 1.6) };
        }
        return null;
      };
      const put = (s, y, tipo) => {
        const p = at(s);
        if (!p) return;
        if (tipo === 'porta' || tipo === 'arco') { windows.push({ e: p.e, n: p.n, y: p.street + 1.15, yaw: p.yaw, door: true, c: tipo === 'arco' ? 0 : 0.1 }); return; }
        const w = { e: p.e, n: p.n, y: F.assolute ? y + dq : p.street + y, yaw: p.yaw, door: false, c: F.c, tall: tipo === 'alta', landmark: F.landmark };
        windows.push(w);
        return { p, w };
      };
      (F.file ?? []).forEach((y, f) => {
        for (const s of F.colonne ?? []) {
          const bal = (F.balconi ?? []).some(([bs, bf]) => Math.abs(bs - s) < 0.1 && bf === f);
          const r = put(s, y, bal || (F.alte ?? []).includes(f) ? 'alta' : 'finestra');
          if (r && bal) this.balconyList.push({ e: r.p.e, n: r.p.n, ox: r.p.ox, on: r.p.on, y: r.w.y - 1.2, w: 1.5, pots: 1, wins: [r.w] });
        }
      });
      for (const [s, y, tipo] of F.aperture ?? []) put(s, y, tipo);
      for (const s of F.porte ?? []) put(s, 0, 'porta');
      for (const s of F.portoni ?? []) put(s, 0, 'arco');
    }
  },

  /**
   * CHIESA DEL PURGATORIO (Santa Maria del Suffragio, 1649) · lavoro-mappa, 08/12/2026, Google Earth 3D zenitale
   * (@40.817444,16.414909) e da sud. La sagoma OSM coincide con quella di Earth: facciata a sud sulla piazza (352 m),
   * navata larga 11 m coperta a capanna bassa (cornicione a 366 m, colmo a 367 m), fianchi più bassi, e in fondo a nord
   * il tiburio con la cupola a otto spicchi grigia (imposta a 369 m, larga circa 11 m, centro [127.7, 15.7]) e la lanterna
   * (cima a 379 m). Quote del diorama = quota Earth − 355. Restituisce la quota del cornicione della navata.
   */
  purgatorioVolume(tb, outer, base, G, stone, index = 117) {
    // altezze sopra la piazza dalla CTR (piede 351,5 m; gronde: fianchi 360,6, facciata 364,7 e timpano 368,5, transetto 367,1,
    // campaniletto 372,4, cima della cupola 377,5), misurate dal sagrato del diorama
    const g0 = Terrain.heightAt(127, -7.5);
    const yA = g0 + 9.1, yN = g0 + 13.2, ridge = g0 + 16.2, yB = g0 + 15.6, yD1 = g0 + 18.3;
    const roofC = new THREE.Color('#9a907e'), dome = new THREE.Color('#6c7076'), light = new THREE.Color('#e4dccb');
    const hole = new THREE.Color(PALETTE.cave), iron = new THREE.Color('#2b2723');
    const front = Plane.clipHalfPlane(outer, ([, n]) => 10.3 - n), back = Plane.clipHalfPlane(outer, ([, n]) => n - 10.3);
    // navata centrata sull'asse visto su Earth (cursore sulla cima del coronamento: e = 127,3)
    const nave = Plane.clipHalfPlane(Plane.clipHalfPlane(front, ([e]) => e - 121.8), ([e]) => 132.9 - e);
    this.prism(tb, front, [], base, yA, stone, roofC, 0.5, index, SURF.PLAIN);                 // fianchi e cappelle
    this.prism(tb, nave, [], base, yN, stone, stone, 0.5, index, SURF.PLAIN);                  // navata
    this.gableOnFootprint(tb, nave, { c: [127.35, 1.7], v: [1, 0], hw: 5.55 }, yN, ridge - yN, roofC, stone);
    this.prism(tb, back, [], base, yB, stone, roofC, 0.5, index, SURF.PLAIN);                  // transetto sotto la cupola
    // campaniletto quadrato all'angolo nord-ovest del transetto (Earth zenitale; gronda CTR a 372,4 m)
    this.prism(tb, [[117.9, 10.4], [121.3, 10.4], [121.3, 13.8], [117.9, 13.8]], [], base, g0 + 20.9, stone, roofC, 0.5, index, SURF.PLAIN);
    const capT = new THREE.ConeGeometry(2.45, 1.3, 4, 1); capT.rotateY(Math.PI / 4); capT.translate(119.6, g0 + 21.55, -12.1); tb.addGeometry(capT, roofC);
    for (const [dx, dn] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {   // celle delle campane
      const w = new THREE.BoxGeometry(dx ? 0.1 : 1.0, 1.6, dn ? 0.1 : 1.0); w.translate(119.6 + dx * 1.73, g0 + 18.6, -(12.1 + dn * 1.73)); tb.addGeometry(w, hole);
    }
    // FACCIATA MISTILINEA (Earth da sud, @40.81737,16.41491,362a,55d,78t; cursore: cornice 364 m, oculo 366, cima 369; misure
    // in pianta dal rapporto con la larghezza della navata, che torna con le quote): sopra la cornice dell'ordine inferiore
    // (gronda CTR della facciata, 364,7 m) l'ordine superiore largo circa 10 m sale dritto per 2 m, piega in dentro con una
    // voluta convessa fino alle spalle, poi risale con due curve concave al tratto piatto in cima, chiuso da una cornicetta.
    // Al centro il grande oculo. Lesene, statue o decori del coronamento su Earth non si distinguono: non verificati.
    const fN = [-0.0393, -0.9992], fT = [0.9992, -0.0393];                   // normale e direzione della facciata (frontEdge)
    const fAt = (e) => [e, -6.55 + (fT[1] / fT[0]) * (e - 126.8)];           // punto della facciata (portale in [126.8, -6.55])
    const yaw = Math.atan2(fT[1], fT[0]), cE = 127.1, [, cN] = fAt(cE);
    const onFront = (g, e, n, y, out) => { g.rotateY(yaw); g.translate(e + fN[0] * out, y, -(n + fN[1] * out)); tb.addGeometry(g, g.userData.c); };
    const crown = new THREE.Shape();
    crown.moveTo(-4.95, 0); crown.lineTo(-4.95, 2.1); crown.quadraticCurveTo(-4.95, 3.2, -4.0, 3.2); crown.lineTo(-3.4, 3.2); crown.quadraticCurveTo(-1.7, 3.2, -1.7, 4.1);
    crown.lineTo(1.7, 4.1); crown.quadraticCurveTo(1.7, 3.2, 3.4, 3.2); crown.lineTo(4.0, 3.2); crown.quadraticCurveTo(4.95, 3.2, 4.95, 2.1);
    crown.lineTo(4.95, 0); crown.closePath();
    const cg = new THREE.ExtrudeGeometry(crown, { depth: 0.8, bevelEnabled: false, curveSegments: 4 });
    cg.translate(0, 0, -0.8); cg.userData.c = stone; onFront(cg, cE, cN, yN - 0.05, 0.02);
    const box = (w, h, d, c, e, y, out) => { const b = new THREE.BoxGeometry(w, h, d); b.userData.c = c; const [, n] = fAt(e); onFront(b, e, n, y + h / 2, out); };
    box(11.5, 0.38, 0.9, light, 127.35, yN - 0.38, 0.12);                      // cornice tra i due ordini
    box(3.9, 0.3, 1.0, light, cE, yN + 4.1, 0.05);                              // cornicetta del tratto piatto in cima
    for (const s of [-1, 1]) box(1.3, 0.22, 0.95, light, cE + s * 3.7, yN + 3.2, 0.05);   // cornicette delle spalle
    const oc = new THREE.CircleGeometry(0.85, 12); oc.userData.c = hole; onFront(oc, cE, cN, yN + 1.4, 0.1);
    const ocR = new THREE.RingGeometry(0.85, 1.1, 12); ocR.userData.c = light; onFront(ocR, cE, cN, yN + 1.4, 0.09);
    this.roofs.push({ pts: front, top: Math.max(ridge, yN + 4.4) + 0.5, wall: yN });
    // tiburio ottagonale, cupola a spicchi coi costoloni chiari, lanterna e croce
    const ce = 127.6, cn = 15.9, A = 4.9;
    const oct = (ap) => Array.from({ length: 8 }, (_, k) => {
      const a = Math.PI / 8 + (k * Math.PI) / 4, r = ap / Math.cos(Math.PI / 8);
      return [ce + Math.cos(a) * r, cn + Math.sin(a) * r];
    });
    this.prism(tb, oct(A), [], yB - 0.4, yD1, light, light, 0.5, index, SURF.PLAIN);
    this.prism(tb, oct(A + 0.3), [], yD1, yD1 + 0.4, stone, stone, 0.5, index, SURF.PLAIN);   // cornicione del tiburio
    for (let k = 0; k < 8; k++) {                                                              // finestrelle del tiburio
      const a = (k * Math.PI) / 4, f = new THREE.BoxGeometry(0.1, 1.4, 0.9);
      f.translate(0, yB + 1.3, 0); f.translate(A + 0.03, 0, 0); f.rotateY(-a); f.translate(ce, 0, -cn);
      tb.addGeometry(f, hole);
    }
    const R = (A * 0.98) / Math.cos(Math.PI / 8), y0 = yD1 + 0.4;
    const prof = [[0, 0], [R, 0], [R * 0.97, 1.8], [R * 0.86, 3.7], [R * 0.64, 5.3], [R * 0.34, 6.5], [0.85, 6.9], [0, 6.92]];
    const cup = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 8, Math.PI / 8 + Math.PI / 2);
    cup.translate(ce, y0, -cn); tb.addGeometry(cup, dome);
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + (k * Math.PI) / 4;
      for (let j = 1; j + 1 < prof.length - 1; j++) {
        const [r0, h0] = prof[j], [r1, h1] = prof[j + 1], len = Math.hypot(r1 - r0, h1 - h0);
        const g = new THREE.BoxGeometry(0.25, len + 0.1, 0.25);
        g.rotateZ(-Math.atan2(r1 - r0, h1 - h0)); g.translate((r0 + r1) / 2 + 0.05, y0 + (h0 + h1) / 2, 0);
        g.rotateY(a); g.translate(ce, 0, -cn); tb.addGeometry(g, light);
      }
    }
    const yL = y0 + 6.9;
    const lant = new THREE.CylinderGeometry(0.85, 0.95, 1.9, 8); lant.translate(ce, yL + 0.95, -cn); tb.addGeometry(lant, light);
    const capL = new THREE.ConeGeometry(1.1, 1.2, 8); capL.translate(ce, yL + 2.5, -cn); tb.addGeometry(capL, dome);
    const crossV = new THREE.BoxGeometry(0.12, 1.2, 0.12); crossV.translate(ce, yL + 3.6, -cn); tb.addGeometry(crossV, iron);
    const crossH = new THREE.BoxGeometry(0.6, 0.11, 0.12); crossH.translate(ce, yL + 3.8, -cn); tb.addGeometry(crossH, iron);
    this.roofs.push({ pts: oct(A + 0.3), top: yL + 4.3, wall: yN });
    return yN;
  },

  /** Campanile a vela sul colmo, verso il lato corto della chiesa, dentro la sagoma. */
  bellGable(tb, rect, y0, color, outer) {
    const { c, u, v, hl, hw } = rect;
    let a = hl - 0.6;
    while (a > -hl && !Plane.contains(outer, c[0] + u[0] * a, c[1] + u[1] * a)) a -= 0.5;
    const e = c[0] + u[0] * a, n = c[1] + u[1] * a;
    const box = new THREE.BoxGeometry(0.8, 4.2, hw * 0.9);
    box.rotateY(Math.atan2(u[1], u[0]));
    box.translate(e, y0 + 1.6, -n);
    tb.addGeometry(box, color);
    const bell = new THREE.BoxGeometry(0.9, 1.3, 0.9);
    bell.rotateY(Math.atan2(u[1], u[0]));
    bell.translate(e, y0 + 2.2, -n);
    tb.addGeometry(bell, new THREE.Color(PALETTE.cave));
  },

  /**
   * CAMPANILE DI SAN FRANCESCO (1766, circa 40 m; blocco D, visto su Street View dal Larghetto
   * San Francesco): torre quadrata di pietra chiara all'angolo nord della facciata, che guarda a
   * ovest-nord-ovest, un poco avanti rispetto al filo della facciata. Base alta con le lesene
   * d'angolo, due ordini con la finestra ad arco e la balaustra, cella campanaria con quattro
   * arcate, cupolina con lanterna e croce. Nei dati non è un edificio: sta tra la chiesa e il convento.
   */
  sanFrancescoTower(tb, outer) {
    const ccw = Plane.signedArea(outer) > 0;
    let best = null;
    for (let i = 0; i < outer.length; i++) {
      const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < 8) continue;
      let nx = (Q[1] - P[1]) / len, nn = -(Q[0] - P[0]) / len;
      if (!ccw) { nx = -nx; nn = -nn; }
      const score = -nx * 0.87 + nn * 0.49;                               // la facciata guarda a ovest-nord-ovest
      if (!best || score > best.score) best = { score, P, Q, n: [nx, nn], len };
    }
    if (!best) return;
    let { P, Q, n, len } = best;
    let t = [(Q[0] - P[0]) / len, (Q[1] - P[1]) / len];
    if (t[0] * 0.49 + t[1] * 0.87 < 0) { [P, Q] = [Q, P]; t = [-t[0], -t[1]]; }   // Q: l'angolo a nord
    const W = 5.4, c = [Q[0] + t[0] * (W / 2 - 0.6) - n[0] * (W / 2 - 0.4), Q[1] + t[1] * (W / 2 - 0.6) - n[1] * (W / 2 - 0.4)];
    const light = new THREE.Color('#e6d6b0'), trim = new THREE.Color('#f1e6cc'), hole = new THREE.Color(PALETTE.cave), iron = new THREE.Color('#2b2723');
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [c[0] + t[0] * a * W / 2 + n[0] * b * W / 2, c[1] + t[1] * a * W / 2 + n[1] * b * W / 2]);
    const g = Math.min(...corners.map((p) => Terrain.heightAt(...p))) - 0.5, y0 = Terrain.heightAt(c[0] + n[0] * 5, c[1] + n[1] * 5);
    const yaw = Math.atan2(t[1], t[0]);
    const block = (w, h, y, color) => { const b = new THREE.BoxGeometry(w, h, w); b.rotateY(yaw); b.translate(c[0], y + h / 2, -c[1]); tb.addGeometry(b, color); };
    const faces = [n, [-n[0], -n[1]], t, [-t[0], -t[1]]];
    const arch = (w, h) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 5 }); };
    // base con le lesene d'angolo, poi due ordini con finestra e balaustra, poi la cella
    block(W, y0 + 15 - g, g, light);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const k = new THREE.BoxGeometry(0.7, y0 + 15 - g, 0.7); k.rotateY(yaw);
      k.translate(c[0] + t[0] * a * (W / 2 - 0.25) + n[0] * b * (W / 2 - 0.25), (y0 + 15 + g) / 2, -(c[1] + t[1] * a * (W / 2 - 0.25) + n[1] * b * (W / 2 - 0.25)));
      tb.addGeometry(k, trim);
    }
    const orders = [[W - 0.5, y0 + 15.5, y0 + 22, 'finestra'], [W - 1, y0 + 22.5, y0 + 29, 'finestra'], [W - 1.5, y0 + 29.5, y0 + 34, 'cella']];
    block(W + 0.5, 0.5, y0 + 15, trim);
    for (const [w, a, b, kind] of orders) {
      block(w, b - a, a, light);
      block(w + 0.45, 0.5, b, trim);                                      // cornice
      for (const [fx, fn] of faces) {
        const f = wallFrame(tb, [c[0] + fx * w / 2, c[1] + fn * w / 2], [fx, fn]);
        if (kind === 'cella') f.add(arch(1.5, 3.2), hole, 0, a + 0.6, 0.02);
        else {
          f.add(arch(1.1, 2.7), hole, 0, a + 1.4, 0.02);
          f.box(2.2, 0.25, 0.7, trim, 0, a + 0.9, 0.3);                    // balcone
          for (let x = -0.9; x <= 0.91; x += 0.45) f.box(0.13, 0.8, 0.13, trim, x, a + 1.15, 0.55);
          f.box(2.2, 0.14, 0.2, trim, 0, a + 1.95, 0.55);
        }
      }
    }
    // cupolina su un tamburo ottagonale, lanterna e croce
    const drum = new THREE.CylinderGeometry(1.5, 1.6, 0.9, 8); drum.translate(c[0], y0 + 34.9, -c[1]); tb.addGeometry(drum, light);
    const dome = new THREE.LatheGeometry([[0, 0], [1.55, 0], [1.4, 0.8], [1, 1.45], [0.45, 1.8], [0, 1.85]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
    dome.translate(c[0], y0 + 35.8, -c[1]); tb.addGeometry(dome, trim);
    const lantern = new THREE.CylinderGeometry(0.32, 0.36, 0.9, 6); lantern.translate(c[0], y0 + 38, -c[1]); tb.addGeometry(lantern, trim);
    const cross = new THREE.BoxGeometry(0.14, 1.4, 0.14); cross.translate(c[0], y0 + 39.1, -c[1]); tb.addGeometry(cross, iron);
    const arm = new THREE.BoxGeometry(0.7, 0.12, 0.14); arm.rotateY(yaw); arm.translate(c[0], y0 + 39.4, -c[1]); tb.addGeometry(arm, iron);
    this.roofs.push({ pts: corners, top: y0 + 40, wall: y0 + 34 });
  },

  /**
   * CATTEDRALE, sulla sagoma reale orientata est-ovest (fonti nel README):
   *  - navate laterali sulla sagoma, navata centrale più alta con tetto a capanna;
   *  - facciata ovest tripartita da due lesene, con tre portali (il centrale,
   *    più grande, è rimasto incompiuto), il rosone a 24 raggi con l'Assunta al
   *    centro, oculi sopra le porte laterali e cornice di coronamento;
   *  - fianco sud, verso Piazza Benedetto XIII: portale dorico con due colonne,
   *    architrave e timpano, il rilievo della Madonna col Bambino tra le statue
   *    dei santi Pietro e Paolo, e un secondo rosone subito a ovest del campanile;
   *  - campanile in fondo al fianco sud, contro la Curia: pianta quadrata, quattro ordini decrescenti
   *    separati da cornici, cella con arcate e cupola a cipolla (1698) con croce;
   *  - a nord, sulla sporgenza della sagoma, il cappellone del Santissimo a due piani.
   * La sagoma reale finisce piatta a est, contro un altro edificio: niente abside esterna.
   * Nei dati il campanile non è un edificio a sé: sta dentro la sagoma, a filo del fianco sud.
   */
  cathedral(tb, outer, base, ground, stone, stoneDark, tiles) {
    const G = ground;
    const light = new THREE.Color('#ecdcb2'), hole = new THREE.Color(PALETTE.cave), door = new THREE.Color('#4a2e1c');
    const dome = new THREE.Color('#cdb58a'), iron = new THREE.Color('#2b2723');
    const colors = { light, hole };
    let { c, u } = Plane.orientedRect(outer);
    if (u[0] < 0) u = [-u[0], -u[1]];                    // u punta a est
    const v = [-u[1], u[0]];                             // v punta a nord
    const A = ([e, n]) => (e - c[0]) * u[0] + (n - c[1]) * u[1];
    const B = ([e, n]) => (e - c[0]) * v[0] + (n - c[1]) * v[1];
    const at = (a, b) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
    const yaw = Math.atan2(u[1], u[0]);
    const south = [-v[0], -v[1]], north = v, westward = [-u[0], -u[1]];

    /** Sezione trasversale del poligono alla distanza `a` lungo l'asse: [b minimo, b massimo]. */
    const section = (poly, a) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], ap = A(p), aq = A(q);
        if (ap === aq || (ap - a) * (aq - a) > 0) continue;
        const b = lerp(B(p), B(q), (a - ap) / (aq - ap));
        lo = Math.min(lo, b); hi = Math.max(hi, b);
      }
      return lo < hi ? [lo, hi] : null;
    };
    const median = (xs) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)];
    const tidy = (poly) => poly.filter((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05; });
    const extrude = (poly, y0, y1, color) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([e, n]) => new THREE.Vector2(e, n))), { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      tb.addGeometry(g, color);
    };
    /** Parallelepipedo allineato alla chiesa: w lungo l'asse, d di traverso, base alla quota y. */
    const box = (w, h, d, a, b, y, color) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateY(yaw);
      const [e, n] = at(a, b);
      g.translate(e, y + h / 2, -n);
      tb.addGeometry(g, color);
    };

    // La sporgenza a nord (il cappellone) non deve spostare l'asse della chiesa:
    // il muro nord è il valore tipico delle sezioni, ciò che va oltre è il cappellone.
    const aMin = Math.min(...outer.map(A)), aMax = Math.max(...outer.map(A));
    const secs = [];
    for (let a = aMin + 1; a < aMax - 1; a += 1) { const s = section(outer, a); if (s) secs.push(s); }
    const northWall = [...secs.map((s) => s[1])].sort((x, y) => x - y)[Math.floor(secs.length * 0.6)];
    const cut = northWall + 0.5;
    const body = tidy(Plane.clipHalfPlane(outer, (p) => cut - B(p)));
    let chapel = tidy(Plane.clipHalfPlane(outer, (p) => B(p) - cut));
    if (chapel.length < 3 || Math.abs(Plane.signedArea(chapel)) < 20) chapel = null;
    const bS = median(secs.map((s) => s[0])), bN = median(secs.map((s) => Math.min(s[1], cut)));
    const bc = (bS + bN) / 2, hw = (bN - bS) / 2, nw = hw * 0.42;          // asse, semilarghezza, semilarghezza della navata
    const westPts = body.filter((p) => A(p) < aMin + 2.5).map(A);
    const aW = westPts.reduce((s, x) => s + x, 0) / westPts.length, aE = aMax;

    // Navate laterali (sagoma reale) con falde che scendono dalla navata centrale
    extrude(body, base, G + 11, stone);
    this.gableOnFootprint(tb, body, { c: at(0, bc), u, v, hl: (aE - aW) / 2, hw }, G + 11, 2, tiles, stone);
    // Navata centrale rialzata, con le finestre alte
    const nave0 = aW + 0.6, nave1 = aE - 0.3, am = (nave0 + nave1) / 2;
    box(nave1 - nave0, 8, nw * 2, am, bc, G + 11, stone);
    this.gable(tb, { c: at(am, bc), u, v, hl: (nave1 - nave0) / 2, hw: nw }, G + 19, 3.4, tiles, stone);
    for (let a = nave0 + 5; a < nave1 - 3; a += 5.2) {
      for (const s of [-1, 1]) box(1, 1.7, 0.12, a, bc + s * (nw + 0.02), G + 14.6, hole);
    }

    // Facciata ovest: lastra con il profilo delle navate (laterali basse, centrale a capanna)
    const sw = section(body, aW + 0.8) ?? [bS, bN];
    const fw = wallFrame(tb, at(aW - 0.6, bc), westward);                // x verso sud-nord invertito: x = bc − b
    const fy = Terrain.heightAt(...at(aW - 3, bc));
    const xN = bc - sw[1] - 0.3, xS = bc - sw[0] + 0.3, xn = nw + 0.5;  // bordi della facciata e della parte centrale
    const yS = G + 12, yM = G + 13.2, yN = G + 19.6, yA = G + 23.4;
    const profile = new THREE.Shape([[xN, base], [xS, base], [xS, yS], [xn, yM], [xn, yN], [0, yA], [-xn, yN], [-xn, yM], [xN, yS]].map(([x, y]) => new THREE.Vector2(x, y)));
    fw.add(new THREE.ExtrudeGeometry(profile, { depth: 1.2, bevelEnabled: false }), stone, 0, 0, -1.2);
    // coronamento: cornici sulle falde e sotto il timpano
    const ledge = (x0, y0, x1, y1) => fw.box(Math.hypot(x1 - x0, y1 - y0) + 0.35, 0.42, 0.7, light, (x0 + x1) / 2, (y0 + y1) / 2 - 0.21, 0.1, Math.atan2(y1 - y0, x1 - x0));
    ledge(xS, yS, xn, yM); ledge(xN, yS, -xn, yM); ledge(xn, yN, 0, yA); ledge(-xn, yN, 0, yA);
    fw.box(xn * 2 + 0.4, 0.36, 0.6, light, 0, yN - 0.5, 0.05);
    // due lesene che dividono la facciata in tre parti
    for (const s of [-1, 1]) fw.box(1, yN - 0.5 - base, 0.6, light, s * nw, base, 0.05);
    // portale centrale, più grande (incompiuto: senza timpano)
    fw.box(3.1, 5.4, 0.12, door, 0, fy, 0.04);
    for (const s of [-1, 1]) fw.box(0.6, 6, 0.5, light, s * 1.85, fy, 0.1);
    fw.box(4.4, 0.7, 0.55, light, 0, fy + 6, 0.12);
    fw.box(4.6, 0.18, 1.2, stoneDark, 0, fy - 0.1, 0.5);
    // rosone a 24 raggi con l'Assunta al centro, allineato al portale
    fw.rose(0, G + 15.6, 2.3, 24, colors);
    // portali laterali: lesene scanalate, lunetta decorata e oculo sopra
    for (const s of [-1, 1]) {
      const x = s * (xn + ((s > 0 ? xS : -xN) - xn) / 2);
      fw.box(1.8, 3.4, 0.12, door, x, fy, 0.04);
      for (const k of [-1, 1]) fw.box(0.38, 3.8, 0.34, light, x + k * 1.12, fy, 0.08);
      fw.box(2.7, 0.35, 0.38, light, x, fy + 3.8, 0.1);
      const lunette = new THREE.Shape();
      lunette.moveTo(1.2, 0); lunette.absarc(0, 0, 1.2, 0, Math.PI, false); lunette.lineTo(-0.95, 0); lunette.absarc(0, 0, 0.95, Math.PI, 0, true);
      fw.add(new THREE.ExtrudeGeometry(lunette, { depth: 0.3, bevelEnabled: false, curveSegments: 6 }), light, x, fy + 4.15, 0);
      fw.add(new THREE.CircleGeometry(0.95, 8, 0, Math.PI), hole, x, fy + 4.15, 0.02);
      fw.add(new THREE.TorusGeometry(0.75, 0.15, 5, 14), light, x, G + 8.6, 0.14);
      fw.add(new THREE.CylinderGeometry(0.74, 0.74, 0.08, 14).rotateX(Math.PI / 2), hole, x, G + 8.6, 0.04);
    }
    // croce in cima
    fw.box(0.25, 1.8, 0.25, light, 0, yA - 0.1, 0);
    fw.box(1, 0.25, 0.25, light, 0, yA + 1.05, 0);

    // Campanile: dentro la sagoma, a filo del fianco sud, in fondo a est contro la Curia
    // (blocco D, verificato su Street View e sulle foto di Piazza Benedetto XIII)
    const T = 6.6, aT = aE - T / 2 - 0.6;
    const sT = Math.min(...[-T / 2, 0, T / 2].map((d) => section(body, aT + d)?.[0] ?? bS));
    const bT = sT - 0.4 + T / 2;
    const [te, tn] = at(aT, bT);
    const tg = Terrain.heightAt(te, tn - 4) - 1;
    const tower = (w, h, y, color) => { const g = new THREE.BoxGeometry(w, h, w); g.rotateY(yaw); g.translate(te, y + h / 2, -tn); tb.addGeometry(g, color); };
    const orders = [[T, tg, G + 12.5], [T - 0.4, G + 13, G + 19], [T - 0.8, G + 19.5, G + 25], [T - 1.2, G + 25.5, G + 30.5]];
    orders.forEach(([w, y0, y1], k) => {
      tower(w, y1 - y0, y0, stone);
      tower(w + 0.45, 0.5, y1, light);                                     // cornice tra un ordine e l'altro
      for (const [nx, nn] of [south, north, [u[0], u[1]], westward]) {
        const f = wallFrame(tb, [te + nx * w / 2, tn + nn * w / 2], [nx, nn]);
        if (k === 0) f.box(0.5, 2.2, 0.1, hole, 0, G + 6, 0.02);           // feritoia (XII secolo)
        if (k === 1 || k === 2) {                                          // bifore cieche
          for (const x of [-0.7, 0.7]) f.box(0.8, 2.4, 0.1, hole, x, y0 + 1.8, 0.02);
          f.box(2.3, 0.3, 0.2, light, 0, y0 + 4.2, 0.06);
        }
        if (k === 3) {                                                     // cella: arcata con balaustra
          const arch = new THREE.Shape();
          arch.moveTo(-1.3, 0); arch.lineTo(1.3, 0); arch.lineTo(1.3, 2.4); arch.absarc(0, 2.4, 1.3, 0, Math.PI, false); arch.closePath();
          f.add(new THREE.ExtrudeGeometry(arch, { depth: 0.1, bevelEnabled: false, curveSegments: 6 }), hole, 0, y0 + 0.9, 0);
          f.box(3.4, 0.9, 0.5, light, 0, y0, 0.2);
          for (let x = -1.2; x <= 1.21; x += 0.6) f.box(0.14, 0.7, 0.14, light, x, y0 + 0.9, 0.3);
        }
      }
    });
    // cupola a cipolla (il "cipollone" del 1698) su un tamburo ottagonale, con la croce di ferro
    const drum = new THREE.CylinderGeometry(2.2, 2.35, 1, 8);
    drum.translate(te, G + 31.5, -tn);
    tb.addGeometry(drum, stone);
    const onion = new THREE.LatheGeometry([[0, 0], [2.1, 0], [2.6, 0.5], [2.75, 1.2], [2.5, 2], [1.9, 2.8], [1.1, 3.5], [0.45, 4.1], [0.16, 4.6], [0, 4.8]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
    onion.translate(te, G + 32, -tn);
    tb.addGeometry(onion, dome);
    const cross = new THREE.BoxGeometry(0.16, 1.7, 0.16); cross.translate(te, G + 37.5, -tn); tb.addGeometry(cross, iron);
    const arm = new THREE.BoxGeometry(0.9, 0.14, 0.16); arm.rotateY(yaw + Math.PI / 2); arm.translate(te, G + 37.9, -tn); tb.addGeometry(arm, iron);
    this.roofs.push({ pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => at(aT + (x * T) / 2, bT + (y * T) / 2)), top: G + 38 });

    // Fianco sud verso la piazza, misurato sulla foto raddrizzata (SV «17 Piazza Benedetto XIII», mag 2025): x in metri verso
    // est dal punto a 0,47 della lunghezza, quote sopra il selciato. Basamento a bugne a punta di diamante, lesene, quattro
    // monofore strombate, le finestrelle con le grate, il portale dorico rialzato con la balaustra e le tre statue.
    const aP = lerp(aW, aE, 0.47);
    const su = (x) => {                                                    // cornice di parete e quota del selciato a x metri
      const a = aP + x, s = section(body, a);
      return s && [wallFrame(tb, at(a, s[0]), south), Terrain.heightAt(...at(a, s[0] - 2))];
    };
    const grata = (x, y, w, h) => {
      const f = su(x); if (!f) return;
      f[0].box(w + 0.3, h + 0.3, 0.12, light, 0, f[1] + y - 0.15, 0.03);
      f[0].box(w, h, 0.06, hole, 0, f[1] + y, 0.12);
      f[0].box(0.06, h, 0.04, iron, 0, f[1] + y, 0.16);
      f[0].box(w, 0.06, 0.04, iron, 0, f[1] + y + h / 2, 0.16);
    };
    const monofora = (x, y, h, aperta) => {
      const f = su(x); if (!f) return;
      f[0].box(1, h, 0.1, stoneDark, 0, f[1] + y, 0.03);
      f[0].add(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), stoneDark, 0, f[1] + y + h, 0.03);
      if (aperta) f[0].box(0.26, h - 0.9, 0.08, hole, 0.15, f[1] + y + 0.4, 0.08);
    };
    for (const [x, y, h] of [[2.05, 8.2, 3.2], [4.75, 8.3, 3.2], [7.9, 8.4, 3.3]]) monofora(x, y, h, true);
    monofora(13.1, 8.7, 3.2, false);
    for (const x of [-9.65, -6.65, -3.85]) monofora(x, 8.3, 3.2, true);
    for (const x of [11, 15.3]) grata(x, 4.7, 0.7, 1.1);
    for (const x of [17.9, 20.65]) grata(x, 4.65, 0.85, 0.7);
    grata(7.35, 0.15, 0.7, 0.5);                                           // finestrelle dello scantinato
    grata(-10.5, 0.15, 0.7, 0.5);
    monofora(18.45, 6.9, 1.7, false);
    const fa = su(18.45);
    if (fa) fa[0].box(0.75, 1.7, 0.08, new THREE.Color('#56687a'), 0, fa[1] + 6.9, 0.1);   // il finestrone ad arco coi vetri
    for (const [x, w] of [[0.4, 0.8], [3.3, 0.8], [6.2, 0.8], [9.8, 0.8], [16.6, 1.2], [-5.9, 0.8], [-9, 0.8]]) {     // lesene con capitello e testina
      const f = su(x); if (!f) continue;
      f[0].box(w, 10.6, 0.3, light, 0, f[1] + 2.7, 0.1);
      f[0].box(w + 0.3, 0.45, 0.5, light, 0, f[1] + 13.1, 0.18);
      f[0].add(new THREE.IcosahedronGeometry(0.22, 0), stoneDark, 0, f[1] + 13.8, 0.25);
    }
    for (let x = -11.5; x < 16.9; x += 0.8) {                               // basamento a punta di diamante e marcapiano
      const f = su(x); if (!f) continue;
      f[0].box(0.8, 1.2, 0.18, stoneDark, 0, f[1], 0.06);
      for (const y of [1.2, 1.65]) f[0].add(new THREE.ConeGeometry(0.5, 0.26, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(1, 0.62, 1), light, y > 1.4 ? 0.2 : -0.2, f[1] + y + 0.22, 0.2);
      f[0].box(0.82, 0.22, 0.45, light, 0, f[1] + 2.85, 0.14);
    }
    const fp = su(-1.15);
    if (fp) {
      const [f, g0] = fp, py = g0 + 1.8;                                    // ripiano rialzato davanti alla porta
      // Scalinata (foto del committente, SV 20 Piazza Benedetto XIII, mag 2025): dieci gradini che scendono dritti dalla
      // porta verso la piazza allargandosi, balaustre a colonnine sui due lati, pilastri in fondo e specchi traforati in cima
      f.box(4.6, 2.4, 1.5, stoneDark, 0, g0 - 0.6, 0.75);
      f.box(4.6, 0.12, 1.5, light, 0, py - 0.12, 0.75);
      for (let i = 0; i < 10; i++) {
        const h = 1.8 * (1 - (i + 1) / 11), z = 1.5 + 0.38 * i, w = 4.5 + 0.13 * i;
        f.box(w, h + 0.6, 0.4, i % 2 ? light : stone, 0, g0 - 0.6, z + 0.19);
        for (const sd of [-1, 1]) f.add(new THREE.CylinderGeometry(0.07, 0.11, 0.72, 6), light, sd * (w / 2 + 0.05), g0 + h + 0.42, z + 0.19);
      }
      for (const sd of [-1, 1]) {
        const da = new THREE.Vector3(sd * 2.3, py + 0.9, 1.5), al = new THREE.Vector3(sd * 2.92, g0 + 1.08, 5.1), v = al.clone().sub(da);
        const m = da.clone().add(al).multiplyScalar(0.5);
        for (const [dy, hh, wd] of [[0, 0.18, 0.34], [-0.86, 0.14, 0.38]]) {      // corrimano e cordolo inclinati
          const g = new THREE.BoxGeometry(wd, hh, v.length());
          g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.clone().normalize()));
          f.add(g, light, m.x, m.y + dy, m.z);
        }
        f.box(0.5, 1.6, 0.5, light, sd * 2.95, g0 - 0.25, 5.2);
        f.box(0.64, 0.16, 0.64, light, sd * 2.95, g0 + 1.35, 5.2);
        f.box(0.3, 1.05, 0.34, light, sd * 2.3, py, 1.45);
        for (const y of [0, 0.9]) f.box(0.26, 0.15, 1.4, light, sd * 2.3, py + y, 0.7);
        for (let z = 0.25; z < 1.3; z += 0.33) for (const r of [-1, 1]) f.add(new THREE.BoxGeometry(0.1, 0.92, 0.07).rotateX(r * 0.55), light, sd * 2.3, py + 0.52, z);
      }
      f.box(0.12, 0.9, 0.08, light, -0.3, g0 + 6.9, 0.55);                   // la croce del Cristo al centro
      f.box(0.5, 0.12, 0.08, light, -0.3, g0 + 7.5, 0.55);
      f.box(0.9, 0.55, 0.08, new THREE.Color('#f2efe6'), 3.1, g0 + 5.3, 0.05); // la lapide a destra della porta
      f.box(1.4, 3, 0.12, door, 0, py, 0.04);
      for (const s of [-1, 1]) {
        f.add(new THREE.CylinderGeometry(0.18, 0.2, 3, 8), light, s * 1.05, py + 1.5, 0.35);
        f.box(0.5, 0.25, 0.5, light, s * 1.05, py + 3, 0.35);
      }
      f.box(3, 0.5, 0.6, light, 0, py + 3.25, 0.25);                        // architrave
      const ped = new THREE.Shape();
      ped.moveTo(-1.75, 0); ped.lineTo(1.75, 0); ped.lineTo(0, 0.85); ped.closePath();
      f.add(new THREE.ExtrudeGeometry(ped, { depth: 0.55, bevelEnabled: false }), light, 0, py + 3.75, -0.02);
      for (const [x, y] of [[-1.2, 4.6], [0, 5.2], [1.2, 4.6]]) {           // le tre statue sopra il timpano
        f.box(0.6, 0.35, 0.5, light, x, g0 + y + 1.4, 0.3);
        f.add(new THREE.CylinderGeometry(0.18, 0.3, 1.2, 6), light, x, g0 + y + 2.35, 0.3);
        f.add(new THREE.IcosahedronGeometry(0.2, 0), light, x, g0 + y + 3.15, 0.3);
      }
    }
    // la campata alta a ovest del campanile, col rosone in cima
    const fr = su(19.4);
    if (fr) {
      fr[0].box(5, 4, 0.4, stone, 0, fr[1] + 12.6, -0.2);
      fr[0].box(5.2, 0.25, 0.6, light, 0, fr[1] + 16.6, -0.1);
      fr[0].rose(-1.4, fr[1] + 14.3, 1.6, 16, colors);
    }
    // la lapide sul basamento del campanile
    const fl = wallFrame(tb, [te + south[0] * T / 2, tn + south[1] * T / 2], south), gl = Terrain.heightAt(te, tn - 5);
    fl.box(1.5, 2, 0.1, new THREE.Color('#f2efe6'), -0.2, gl + 4, 0.03);

    // Lesene lungo gli altri tratti dei fianchi, sul filo reale dei muri (sporgono 0,3 m)
    for (let a = aW + 4; a < aE - 3; a += 5.5) {
      const s = section(body, a);
      if (!s) continue;
      if (a < aP - 4.5) box(0.9, G + 11.2 - base, 0.5, a, s[0] - 0.05, base, stoneDark);
      if (s[1] < cut - 0.3) box(0.9, G + 11.2 - base, 0.5, a, s[1] + 0.05, base, stoneDark);
    }

    // Cappellone del Santissimo (1631) sulla sporgenza a nord, verso la gravina (lavoro-mappa: dalle viste 3D di Google Earth
    // del committente, 08/12/2026): corpo ottagonale che scende fino in fondo al dirupo, cornicione all'altezza delle navate
    // laterali, tamburo ottagonale più stretto con le finestrelle, cupola a otto spicchi coi costoloni, lanterna e croce.
    if (chapel) {
      const [ce, cn] = Plane.centroid(chapel);
      const A = clamp(Math.min(...chapel.map(([e, n]) => Math.hypot(e - ce, n - cn))) + 1.2, 3.6, 4.8);   // apotema dell'ottagono
      const oct = (ap) => Array.from({ length: 8 }, (_, k) => {
        const a = yaw + Math.PI / 8 + (k * Math.PI) / 4, r = ap / Math.cos(Math.PI / 8);
        return [ce + Math.cos(a) * r, cn + Math.sin(a) * r];
      });
      const faces = Array.from({ length: 8 }, (_, k) => [Math.cos(yaw + (k * Math.PI) / 4), Math.sin(yaw + (k * Math.PI) / 4)]);
      const fl = DirupoCattedrale.floor(ce + v[0] * (A + 5), cn + v[1] * (A + 5));
      const low = Math.min(...oct(A).map(([e, n]) => Terrain.heightAt(e, n)), fl ? fl.y : Infinity) - 0.6;
      Buildings.cappellone = { c: [ce, cn], A, low };   // low: piede sul dirupo (landmark-2, per il .glb)
      const yC = G + 12.4, yD0 = G + 13.1, yD1 = G + 16.9;                     // cornicione, tamburo
      extrude(oct(A), Math.min(base, low), yC, light);
      extrude(oct(A + 0.25), Math.min(base, low), G + 0.2, stone);            // zoccolo di roccia squadrata sul dirupo
      if (low < G - 4) extrude(oct(A + 1.8), low, G - 3.3, stone);           // lo sperone di conci su cui poggia, sopra la roccia
      extrude(oct(A + 0.4), yC, yC + 0.55, stone);                            // cornicione
      extrude(oct(A * 0.78), yD0 - 0.1, yD1, light);                          // tamburo
      extrude(oct(A * 0.78 + 0.25), yD1, yD1 + 0.35, stone);
      for (const [nx, nn] of faces) {
        const f = wallFrame(tb, [ce + nx * A, cn + nn * A], [nx, nn]);
        f.box(A * 0.83 + 0.1, 0.24, 0.3, stone, 0, G + 5.6, 0.05);           // marcapiano
        if (nx * v[0] + nn * v[1] > -0.4) {                                  // le facce verso la navata restano cieche
          const win = new THREE.Shape();
          win.moveTo(-0.55, 0); win.lineTo(0.55, 0); win.lineTo(0.55, 1.7); win.absarc(0, 1.7, 0.55, 0, Math.PI, false); win.closePath();
          f.add(new THREE.ExtrudeGeometry(win, { depth: 0.08, bevelEnabled: false, curveSegments: 5 }), hole, 0, G + 8.2, 0);
          f.box(0.7, 1.1, 0.08, hole, 0, G + 2.4, 0.02);
          if (low < G - 4) f.box(0.5, 1, 0.08, hole, 0, low + (G - low) * 0.45, 0.02);   // feritoia nel basamento sul dirupo
        }
        const fd = wallFrame(tb, [ce + nx * A * 0.78, cn + nn * A * 0.78], [nx, nn]);
        fd.box(0.55, 1.3, 0.08, hole, 0, yD0 + 1.2, 0.02);                    // finestrelle del tamburo
      }
      // cupola a otto spicchi (LatheGeometry a 8 lati con gli spigoli sugli angoli del tamburo) e costoloni
      const R = (A * 0.78) / Math.cos(Math.PI / 8);
      const prof = [[0, 0], [R * 0.98, 0], [R * 0.95, 0.9], [R * 0.82, 1.9], [R * 0.6, 2.85], [R * 0.32, 3.45], [0.55, 3.7], [0, 3.72]];
      const cup = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 8, yaw + Math.PI / 8 + Math.PI / 2);
      cup.translate(ce, yD1 + 0.35, -cn);
      tb.addGeometry(cup, dome);
      for (let k = 0; k < 8; k++) {
        const a = yaw + Math.PI / 8 + (k * Math.PI) / 4;
        for (let j = 1; j + 1 < prof.length - 1; j++) {
          const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], len = Math.hypot(r1 - r0, y1 - y0);
          const g = new THREE.BoxGeometry(0.22, len + 0.1, 0.22);
          g.rotateZ(-Math.atan2(r1 - r0, y1 - y0));
          g.translate((r0 + r1) / 2 + 0.05, yD1 + 0.35 + (y0 + y1) / 2, 0);
          g.rotateY(a);
          g.translate(ce, 0, -cn);
          tb.addGeometry(g, light);
        }
      }
      const lant = new THREE.CylinderGeometry(0.62, 0.68, 1.3, 8); lant.translate(ce, yD1 + 4.6, -cn); tb.addGeometry(lant, light);
      const capL = new THREE.ConeGeometry(0.8, 0.9, 8); capL.translate(ce, yD1 + 5.7, -cn); tb.addGeometry(capL, dome);
      const crossV = new THREE.BoxGeometry(0.12, 1.3, 0.12); crossV.translate(ce, yD1 + 6.7, -cn); tb.addGeometry(crossV, iron);
      const crossH = new THREE.BoxGeometry(0.6, 0.11, 0.12); crossH.rotateY(yaw); crossH.translate(ce, yD1 + 6.95, -cn); tb.addGeometry(crossH, iron);
      this.roofs.push({ pts: oct(A), top: yD1 + 7.4, wall: yC });
    }
  },

  /** Lato della sagoma rivolto verso il torrente (il fronte delle chiese rupestri). */
  ravineEdge(outer, minLen = 3) {
    const ccw = Plane.signedArea(outer) > 0;
    let best = null;
    for (let i = 0; i < outer.length; i++) {
      const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < minLen) continue;
      let nx = (Q[1] - P[1]) / len, nn = -(Q[0] - P[0]) / len;
      if (!ccw) { nx = -nx; nn = -nn; }
      const M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], q = Ravine.side(...M);
      const l = Math.hypot(q.e - M[0], q.n - M[1]) || 1;
      const score = (nx * (q.e - M[0]) + nn * (q.n - M[1])) / l + Math.min(len, 12) * 0.03;
      if (!best || score > best.score) best = { score, M, n: [nx, nn], len, P, Q };
    }
    return best;
  },

  /** Colore della roccia per quota: gli stessi strati di tufo delle pareti del canyon. */
  strata(y, c = new THREE.Color()) {
    const band = Math.floor((y - CONFIG.terrain.floorY) / 3.2);
    return c.set(PALETTE.strata[((band % 4) + 4) % 4]);
  },

  /**
   * Massa di tufo sulla sagoma `outer`, da `base` a `top`: pareti a strati di
   * 1,6 m sfalsati di qualche decimetro (come le pareti del canyon) e macchia
   * sopra. Il lato `flat` (un lato della sagoma, { P, Q }) resta a piombo: lì si
   * aprono porte e grotte scavate.
   */
  rockMass(tb, outer, base, top, flat = null) {
    const ring = Plane.signedArea(outer) > 0 ? outer : [...outer].reverse();   // antiorario visto dall'alto
    const N = ring.length, K = Math.max(1, Math.round((top - base) / 1.6));
    const onFlat = (p) => flat && [flat.P, flat.Q].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01);
    // normale esterna in ogni vertice (media dei due lati)
    const nrm = ring.map((p, i) => {
      const a = ring[(i + N - 1) % N], b = ring[(i + 1) % N];
      const n1 = [p[1] - a[1], a[0] - p[0]], n2 = [b[1] - p[1], p[0] - b[0]];
      const l1 = Math.hypot(...n1) || 1, l2 = Math.hypot(...n2) || 1;
      const n = [n1[0] / l1 + n2[0] / l2, n1[1] / l1 + n2[1] / l2], l = Math.hypot(...n) || 1;
      return [n[0] / l, n[1] / l];
    });
    const V = (i, k) => {
      const p = ring[i], y = lerp(base, top, k / K);
      const j = onFlat(p) ? 0 : (hash2(Math.round(p[0] * 3) + k * 17, Math.round(p[1] * 3)) - 0.5) * 0.7 - (k === K ? 0.35 : 0);
      return [p[0] + nrm[i][0] * j, y, -(p[1] + nrm[i][1] * j)];
    };
    const c = new THREE.Color();
    /** Triangolo con la faccia rivolta verso `out` (vettore mondo). */
    const tri = (a, b, d, out, color) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
      const dot = (uy * wz - uz * wy) * out[0] + (uz * wx - ux * wz) * out[1] + (ux * wy - uy * wx) * out[2];
      if (dot >= 0) tb.tri(a, b, d, color); else tb.tri(a, d, b, color);
    };
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N, P = ring[i], Q = ring[i2];
      const out = [Q[1] - P[1], 0, -(P[0] - Q[0])];                        // normale esterna del lato, in coordinate mondo
      for (let k = 0; k < K; k++) {
        this.strata(lerp(base, top, (k + 0.5) / K), c).multiplyScalar(0.93 + hash2(i, k) * 0.1);
        const a = V(i, k), b = V(i2, k), d = V(i2, k + 1), e = V(i, k + 1);
        tri(a, b, d, out, c); tri(a, d, e, out, c);
      }
    }
    const topRing = ring.map((_, i) => V(i, K));
    c.set(PALETTE.ledge).lerp(new THREE.Color(PALETTE.scrub), 0.3);
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(topRing.map((p) => new THREE.Vector2(p[0], -p[2])), [])) tri(topRing[a], topRing[b], topRing[d], [0, 1, 0], c);
  },

  /**
   * SAN MICHELE DELLE GROTTE, chiesa scavata nel tufo del Fondovico (fonti nel README):
   * fuori terra non c'è un edificio. La sagoma dei dati diventa lo sperone di roccia
   * in cui è scavata la chiesa; sul fronte verso la gravina si aprono l'ingresso
   * laterale, alto e stretto, e le bocche delle grotte; davanti corre il
   * corridoio panoramico, con il parapetto sul vuoto.
   */
  caveChurch(tb, outer, stone, stoneDark) {
    const hs = outer.map(([e, n]) => Terrain.heightAt(e, n)).sort((a, b) => a - b);
    const front = this.ravineEdge(outer, 5);
    if (!front) return;
    const yT = Terrain.heightAt(front.M[0] + front.n[0] * 1.5, front.M[1] + front.n[1] * 1.5);
    const base = hs[0] - 1.2, top = Math.max(hs[Math.floor(hs.length / 2)] + 1.2, yT + 4.6);
    this.rockMass(tb, outer, base, top, front);
    this.roofs.push({ pts: outer, top: top + 0.5 });
    // Fronte scavato verso la gravina
    const f = wallFrame(tb, front.M, front.n), hole = new THREE.Color(PALETTE.cave), iron = new THREE.Color('#2b2723');
    const half = front.len / 2, y0 = yT + 0.3;
    const arch = (w, h) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 6 });
    };
    // l'ingresso laterale, alto e stretto, con la ghiera scolpita
    const xd = -half + 2;
    f.add(arch(1.2, 3.2), hole, xd, y0, -0.06);
    f.box(0.3, 3.3, 0.3, stone, xd - 0.75, y0, 0.08);
    f.box(0.3, 3.3, 0.3, stone, xd + 0.75, y0, 0.08);
    f.box(1.8, 0.35, 0.34, stone, xd, y0 + 3.3, 0.1);
    // bocche delle grotte e finestrelle scavate
    for (let x = xd + 3.2, k = 0; x < half - 1.2; x += 3.1, k++) f.add(arch(k % 2 ? 0.9 : 1.6, k % 2 ? 1.4 : 2.2), hole, x, y0 + (k % 2 ? 1.3 : 0.2), -0.06);
    // corridoio panoramico: terrazzino di pietra lungo il fronte, con il parapetto in ferro
    f.box(front.len + 1.2, 2.5, 2.4, stoneDark, 0, y0 - 2.5, 1.2);
    for (let x = -half - 0.4; x <= half + 0.41; x += 1) f.box(0.07, 1, 0.07, iron, x, y0, 2.3);
    f.box(front.len + 0.9, 0.07, 0.09, iron, 0, y0 + 0.95, 2.3);
    f.box(front.len + 0.9, 0.05, 0.06, iron, 0, y0 + 0.5, 2.3);
  },

  /**
   * MADONNA DELLA STELLA, santuario rupestre sul versante di Botromagno (fonti nel
   * README): fuori è molto semplice e imbiancato, con la facciata asimmetrica. La
   * chiesa ha il tetto a capanna e un piccolo campanile a vela in mattoni sul
   * vertice; accanto c'è un corpo più basso con il tetto a una falda e una
   * finestra. La chiesa vera è scavata nella grotta: dietro c'è la roccia.
   */
  stellaChurch(tb, outer, base, tiles) {
    const front = this.ravineEdge(outer, 3);
    if (!front) return;
    const white = new THREE.Color(PALETTE.facadesOld[4]), brick = new THREE.Color('#a4553a');
    const hole = new THREE.Color(PALETTE.cave), door = new THREE.Color('#4a2e1c');
    const n = front.n, t = [-n[1], n[0]];
    const T = ([e, m]) => (e - front.M[0]) * t[0] + (m - front.M[1]) * t[1];
    const D = ([e, m]) => -((e - front.M[0]) * n[0] + (m - front.M[1]) * n[1]);   // profondità dietro la facciata
    const tMin = Math.min(...outer.map(T)), tMax = Math.max(...outer.map(T)), dMax = Math.max(...outer.map(D));
    const G = Terrain.heightAt(front.M[0] + n[0] * 1.5, front.M[1] + n[1] * 1.5);
    const split = lerp(tMin, tMax, 0.62);
    const main = Plane.clipHalfPlane(outer, (p) => split - T(p)), side = Plane.clipHalfPlane(outer, (p) => T(p) - split);
    const at = (x, d) => [front.M[0] + t[0] * x - n[0] * d, front.M[1] + t[1] * x - n[1] * d];
    const extrude = (poly, y1) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([e, m]) => new THREE.Vector2(e, m))), { depth: y1 - base, bevelEnabled: false, curveSegments: 1 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, base, 0);
      tb.addGeometry(g, white);
    };
    // la chiesa: tetto a capanna con il colmo perpendicolare alla facciata
    const wm = (split - tMin) / 2, eave = G + 4.2, rise = 1.4;
    extrude(main, eave);
    this.gableOnFootprint(tb, main, { c: at(tMin + wm, dMax / 2), u: [-n[0], -n[1]], v: t, hl: dMax / 2, hw: wm }, eave, rise, tiles, white);
    // il corpo più basso accanto, con il tetto a una falda
    if (side.length >= 3) {
      extrude(side, G + 3);
      this.gableOnFootprint(tb, side, { c: at(split, dMax / 2), u: [-n[0], -n[1]], v: t, hl: dMax / 2, hw: (tMax - split) * 1.05 }, G + 3, 0.6, tiles, white);
    }
    // facciata: porta ad arco, finestrella e campanile a vela in mattoni sul vertice
    const f = wallFrame(tb, front.M, n), xm = tMin + wm;
    const sh = new THREE.Shape();
    sh.moveTo(-0.5, 0); sh.lineTo(0.5, 0); sh.lineTo(0.5, 1.6); sh.absarc(0, 1.6, 0.5, 0, Math.PI, false); sh.closePath();
    f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 5 }), door, xm, G, 0);
    f.box(0.5, 0.6, 0.08, hole, xm, G + 2.9, 0.02);
    f.box(1.1, 1.3, 0.36, brick, xm, eave + rise - 0.15, -0.2);
    f.box(0.45, 0.6, 0.44, hole, xm, eave + rise + 0.35, -0.2);
    f.box(1.3, 0.14, 0.44, brick, xm, eave + rise + 1.15, -0.2);
    if (side.length >= 3) f.box(0.7, 0.8, 0.08, hole, split + (tMax - split) / 2, G + 1.2, 0.02);
    this.roofs.push({ pts: outer, top: eave + rise + 1.4 });
    // la roccia in cui è scavata la chiesa, alle spalle: un masso sfaccettato a strati
    const w = tMax - tMin + 5, depth = 5.5, h = eave + rise + 2 - base;
    const rock = new THREE.BoxGeometry(w, h, depth, 3, 3, 2).toNonIndexed();
    const Pr = rock.attributes.position;
    for (let i = 0; i < Pr.count; i++) {
      // sfalsamento che dipende solo dalla posizione: i vertici condivisi restano uniti
      const x = Pr.getX(i), y = Pr.getY(i), z = Pr.getZ(i), X = Math.round(x * 10), Y = Math.round(y * 10), Z = Math.round(z * 10);
      const inward = y > -h / 2 + 0.1 ? 0.35 + 0.65 * (1 - (y + h / 2) / h) : 1;          // si stringe verso l'alto
      Pr.setXYZ(i, x * inward + (hash2(X + Z * 131, Y) - 0.5) * 0.8, y + (hash2(Y + X * 71, Z) - 0.5) * 0.6, z * (0.7 + 0.3 * inward) + (hash2(Z + Y * 37, X) - 0.5) * 0.6);
    }
    const [re, rn] = at(xm + (tMax - tMin) * 0.15, dMax + depth / 2 - 0.8);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, -t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, -n[1]));
    m.setPosition(re, base + h / 2, -rn);
    rock.applyMatrix4(m);
    const c = new THREE.Color();
    for (let i = 0; i < Pr.count; i += 3) {
      const a = [Pr.getX(i), Pr.getY(i), Pr.getZ(i)], b = [Pr.getX(i + 1), Pr.getY(i + 1), Pr.getZ(i + 1)], d = [Pr.getX(i + 2), Pr.getY(i + 2), Pr.getZ(i + 2)];
      tb.tri(a, b, d, this.strata((a[1] + b[1] + d[1]) / 3, c).multiplyScalar(0.92 + hash2(i, 5) * 0.1));
    }
    this.roofs.push({ pts: [[-w / 2, -0.8], [w / 2, -0.8], [w / 2, depth], [-w / 2, depth]].map(([x, d]) => at(xm + (tMax - tMin) * 0.15 + x, dMax - 0.8 + d)), top: base + h });
  },

  /**
   * Finestre (con persiane) e porte: piccoli pannelli a 5 cm dal muro, nello strato "edifici"
   * del riquadro in cui cadono. Si posano dopo i dettagli dei monumenti (Details.build), che
   * con clearWindows tolgono quelle davanti a portali e rilievi. Nel centro storico molte case
   * hanno i muri in comune: le finestre che finirebbero dentro la casa accanto (il suo muro è
   * più alto della finestra) non si posano.
   */
  placeWindows() {
    const shutters = PALETTE.shutters.map((h) => new THREE.Color(h)), woods = ['#5b3f2a', '#6b4a33', '#47331f', '#3f4d3c'].map((h) => new THREE.Color(h));
    const tinte = {};
    this.hiddenWindows = 0;
    const perLandmark = {};               // landmark-3: id → raccoglitore delle aperture che vanno nel gruppo del landmark
    for (const w of this.windowList ?? []) {
      if (w.cleared) continue;
      const ox = Math.sin(w.yaw), on = -Math.cos(w.yaw);               // normale verso l'esterno [est, nord]
      const hw = w.door ? 0.6 : 0.475, hh = w.door || w.tall ? 1.15 : 0.675;
      if (this.wallAt(w.e + ox * 0.6, w.n + on * 0.6) > w.y + hh + 0.1) { w.hidden = true; this.hiddenWindows++; continue; }
      // Blocco N1: il pannello si allarga per la cornice di pietra e il davanzale; lo shader (SURF.WIN) ci
      // disegna persiane a stecche, vetri, portoni a riquadri e lunette (codice: porta, arco, aperta, porta-finestra).
      const fr = w.door ? 0.18 : 0.13, sill = w.door ? 0.05 : w.tall ? 0.06 : 0.14, H = w.door || w.tall ? 1.2 : 0.675;
      const arch = w.door && fract(w.c * 3.7) < 0.3, open = !w.door && !w.tall && fract(w.c * 7.3) < 0.18;
      const code = (w.door ? 1 : 0) + (arch ? 2 : 0) + (open ? 4 : 0) + (w.tall ? 8 : 0) + 16 * Math.floor(w.c * 63);
      const yc = w.y + H - hh;                                          // le porte (alte 2,3) restano con la soglia dov'era
      const X0 = -hw - fr, X1 = hw + fr, Y0 = -H - sill, Y1 = H + fr, te = -on, tn = ox, sx = w.sx ?? 1, sy = w.sy ?? 1;   // sx, sy: misure vere (fotoCase)
      const P = (x, y) => [w.e + x * sx * te, yc + y * sy, -(w.n + x * sx * tn)];
      const tb = w.landmark ? (perLandmark[w.landmark] ??= new TileBuilder(256)) : Tiles.builderAt(w.e, w.n, 'dettagli');
      tb.quad(P(X0, Y0), P(X1, Y0), P(X1, Y1), P(X0, Y1), w.door ? woods[Math.floor(fract(w.c * 5.1) * woods.length)] : w.tinta ? (tinte[w.tinta] ??= new THREE.Color(w.tinta)) : shutters[Math.floor(w.c * shutters.length)],
        [SURF.WIN, X0, Y0, code, SURF.WIN, X1, Y0, code, SURF.WIN, X1, Y1, code, SURF.WIN, X0, Y1, code], [ox, 0, -on]);
      if (w.steps) this.doorSteps(Celle.at(w.e, w.n, 'minori') ?? tb, w, ox, on);   // fase 4, blocco 2: i gradini nella cella
    }
    // landmark-3: le aperture del landmark in una mesh del suo gruppo (visibili quando lo è il gruppo, a tutti i livelli)
    for (const [id, tb] of Object.entries(perLandmark)) {
      const lm = Landmark.esterni.find((p) => p.id === id);
      if (!lm?.mesh.isGroup) continue;
      const mesh = new THREE.Mesh(tb.build(), Tiles.material);
      mesh.name = `${id}-aperture`;
      mesh.receiveShadow = true;
      mesh.castShadow = lm.mesh.children[0].castShadow;
      lm.mesh.add(mesh);
      lm.triangoli += tb.n;
    }
  },

  /**
   * Dopo l'avvio nessuno rilegge gli elenchi di finestre, balconi e vasi (canyon-nord-ponte, 15/12/2026): le finestre sono già negli
   * strati dei riquadri, che chi si scarica tiene in `preTenuti`, e i balconi nelle istanze. Con `&copie` restano (profilo-purgatorio.mjs).
   */
  liberaElenchi() {
    if (Tiles.scarico) this.windowList = this.balconyList = this.potList = null;
  },

  /**
   * Gradini davanti a una porta più alta della strada (blocco N1): alzate uguali dalla strada alla soglia,
   * pedate da 30 cm più il pianerottolo davanti alla porta; i fianchi e il fronte di ogni gradino, niente
   * faccia di sotto né quella contro il muro. Il posto fuori dalla carreggiata lo controlla Buildings.build.
   */
  doorSteps(tb, w, ox, on) {
    const col = this._stepCol ??= [new THREE.Color('#d8cbb0'), new THREE.Color('#cbbd9f')];
    const n = w.steps, top = w.y - 1.15, rise = (top - w.street) / n, t = [-on, ox], half = 0.72, low = w.street - 0.3;
    const P = (s, d, y) => [w.e + t[0] * s + ox * d, y, -(w.n + t[1] * s + on * d)];
    for (let j = 0; j < n; j++) {
      const y = top - j * rise, d = 0.2 + (j + 1) * 0.3, c = col[j % 2];
      tb.quad(P(-half, 0, y), P(half, 0, y), P(half, d, y), P(-half, d, y), c, null, [0, 1, 0]);                  // pedata
      tb.quad(P(-half, d, low), P(half, d, low), P(half, d, y), P(-half, d, y), c, null, [ox, 0, -on]);          // alzata
      tb.quad(P(-half, 0, low), P(-half, d, low), P(-half, d, y), P(-half, 0, y), c, null, [-t[0], 0, t[1]]);    // fianchi
      tb.quad(P(half, 0, low), P(half, d, low), P(half, d, y), P(half, 0, y), c, null, [t[0], 0, -t[1]]);
    }
  },

  /**
   * Toglie le finestre davanti ai portali e ai rilievi (zone: { M, n, half, top }
   * sul filo del muro, larghe 2·half e alte fino alla quota `top`).
   */
  clearWindows(zones) {
    if (!this.windowList || !zones.length) return;
    for (const w of this.windowList) {
      const hit = zones.some(({ M, n, half, top }) => {
        const de = w.e - M[0], dn = w.n - M[1];
        return Math.abs(de * n[0] + dn * n[1]) < 1.5 && Math.abs(-de * n[1] + dn * n[0]) < half && w.y < top;
      });
      if (hit) w.cleared = true;
    }
  },

  /**
   * ARCHI SULLE VIE: i corpi sopraelevati reali che scavalcano una strada
   * (in OSM hanno level = 1), tipici del centro storico. Diventano un volume
   * di tufo con volta a tutto sesto sopra la carreggiata, una ghiera di
   * pietra chiara sulle due fronti e una finestrella sopra l'arco.
   */
  arches(network) {
    const tb = new TriBuilder();
    const wall = new THREE.Color(PALETTE.facadesOld[1]), roof = new THREE.Color(PALETTE.roofFlat[0]);
    const vault = new THREE.Color(PALETTE.stoneDark).multiplyScalar(0.72), ring = new THREE.Color(PALETTE.stone).multiplyScalar(1.06);
    const shutter = new THREE.Color(PALETTE.shutters[0]);
    const X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(), m = new THREE.Matrix4();
    const place = (geo, color) => {
      geo = geo.index ? geo.toNonIndexed() : geo;
      geo.applyMatrix4(m);
      geo.computeVertexNormals();
      const P = geo.attributes.position, N = geo.attributes.normal, c = new THREE.Color();
      for (let i = 0; i < P.count; i += 3) {
        const ny = N.getY(i);
        c.copy(color ?? (ny > 0.5 ? roof : ny < -0.3 ? vault : wall));
        tb.tri([P.getX(i), P.getY(i), P.getZ(i)], [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)], [P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2)], c);
      }
    };
    for (const [, width, flat] of GEO.arches ?? []) {
      const pts = DATA.pairs(flat);
      const [ce, cn] = Plane.centroid(pts);
      const near = network.closestSample(ce, cn);
      if (!near) continue;
      const { edge, i } = near, S = edge.samples;
      const i0 = Math.max(0, i - 2), i1 = Math.min(edge.count, i + 2);
      let te = S[i1 * 3] - S[i0 * 3], tn = -(S[i1 * 3 + 2] - S[i0 * 3 + 2]);
      const tl = Math.hypot(te, tn) || 1;
      te /= tl; tn /= tl;
      // Estensione della sagoma lungo la via (profondità) e di traverso (luce).
      const pe = S[i * 3], pn = -S[i * 3 + 2], y = S[i * 3 + 1];
      let a0 = Infinity, a1 = -Infinity, b = 0;
      for (const [e, n] of pts) {
        const a = (e - pe) * te + (n - pn) * tn;
        a0 = Math.min(a0, a); a1 = Math.max(a1, a);
        b = Math.max(b, Math.abs(-(e - pe) * tn + (n - pn) * te));
      }
      let depth = Math.max(2.4, a1 - a0);
      const am = (a0 + a1) / 2;
      const half = Math.max(width / 2 + 0.9, b), open = width / 2 + 0.2;
      // Dove la via curva la volta dritta invaderebbe la carreggiata: si accorcia, o si rinuncia
      // all'arco. La volta parte dal punto più alto della via che copre (vie in salita, scalinate).
      const span = (d) => {
        let side = 0, high = y;
        for (let j = 0; j <= edge.count; j++) {
          const de = S[j * 3] - pe, dn = -S[j * 3 + 2] - pn, along = Math.abs(de * te + dn * tn - am), across = Math.abs(-de * tn + dn * te);
          if (along <= d / 2 + 1.8 && across <= half + 1.8) high = Math.max(high, S[j * 3 + 1]);   // anche in curva
          if (along <= d / 2) side = Math.max(side, across);
        }
        return { side, high };
      };
      let fit = span(depth);
      while (fit.side > 0.3 && depth > 2.4) fit = span((depth = Math.max(2.4, depth * 0.8)));
      if (fit.side > 0.3) continue;
      const spring = fit.high + 3.4, top = Math.max(spring + open + 1.8, y + 7.2);
      X.set(-tn, 0, -te);                                  // di traverso alla via
      Z.set(te, 0, -tn);                                   // lungo la via
      m.makeBasis(X, Y, Z).setPosition(pe + te * am, 0, -(pn + tn * am));
      // Volume con la volta: profilo a "U" rovesciata estruso lungo la via.
      const body = new THREE.Shape();
      body.moveTo(-half, y - 2); body.lineTo(-half, top); body.lineTo(half, top); body.lineTo(half, y - 2);
      body.lineTo(open, y - 2); body.lineTo(open, spring);
      body.absarc(0, spring, open, 0, Math.PI, false);
      body.lineTo(-open, y - 2); body.closePath();
      const g = new THREE.ExtrudeGeometry(body, { depth, bevelEnabled: false, curveSegments: 9 });
      g.translate(0, 0, -depth / 2);
      place(g);
      this.roofs.push({ pts, top });
      // Ghiera in pietra e finestrella, sulle due fronti.
      const arc = new THREE.Shape();
      arc.moveTo(open + 0.5, spring); arc.absarc(0, spring, open + 0.5, 0, Math.PI, false);
      arc.lineTo(-open, spring); arc.absarc(0, spring, open, Math.PI, 0, true); arc.closePath();
      for (const side of [-1, 1]) {
        const r = new THREE.ExtrudeGeometry(arc, { depth: 0.22, bevelEnabled: false, curveSegments: 9 });
        r.translate(0, 0, side > 0 ? depth / 2 - 0.02 : -depth / 2 - 0.2);
        place(r, ring);
        const w = new THREE.BoxGeometry(0.9, 1.15, 0.1);
        w.translate(0, top - 1.55, side * (depth / 2 + 0.03));
        place(w, shutter);
      }
    }
    const mesh = new THREE.Mesh(tb.build(), vertexColorMaterial({ roughness: 0.9, materia: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'archi';
    return mesh;
  },
};

/* ═══════════════════════════════════════════════════════════════════════
 * 6b-bis. BALCONI E VASI DEL CENTRO STORICO (blocco N1; riferimenti visivi da Street View nel README):
 *    lastra di pietra sulle mensole e ringhiera di ferro (le sbarre le disegna lo shader con l'alpha
 *    test: niente triangoli per le sbarre), vasi di fiori sui balconi e accanto alle porte. Tre
 *    InstancedMesh, cioè tre draw call; si mostrano solo le istanze entro CONFIG.buildings.near metri
 *    dalla camera (celle da 60 m), e sul telefono la metà. Blocco 4.11: solo le celle che entrano
 *    nell'inquadratura (sfera della cella contro il tronco di vista, a ogni fotogramma): stesso aspetto,
 *    meno triangoli.
 * ═══════════════════════════════════════════════════════════════════════ */
const Balconi = {
  CELL: 60,
  sets: [],
  last: null,
  t: 0,

  /** Geometria non indicizzata con un colore per vertice (pezzi: [geometria, colore, tinta 0/1, facce da togliere]). */
  merge(parts) {
    const geos = parts.map(([g, color, tint = 0, drop = null]) => {
      let q = g.index ? g.toNonIndexed() : g;
      if (drop) {                                   // facce che non si vedono (contro il muro, sotto la lastra)
        const P = q.attributes.position, N = q.attributes.normal, keep = [], kn = [];
        for (let i = 0; i < P.count; i += 3) {
          if (drop(N.getX(i), N.getY(i), N.getZ(i))) continue;
          for (let k = i; k < i + 3; k++) { keep.push(P.getX(k), P.getY(k), P.getZ(k)); kn.push(N.getX(k), N.getY(k), N.getZ(k)); }
        }
        q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
        q.setAttribute('normal', new THREE.Float32BufferAttribute(kn, 3));
      }
      const n = q.attributes.position.count, c = new THREE.Color(color);
      q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
      q.setAttribute('aTint', new THREE.Float32BufferAttribute(new Array(n).fill(tint), 1));
      if (q.attributes.uv) q.deleteAttribute('uv');
      return q;
    });
    return mergeGeometries(geos);
  },

  build(light) {
    const group = new THREE.Group();
    group.name = 'balconi';
    const L = Buildings.balconyList ?? [], keep = (k) => !light || hash2(k, 41) < 0.5;
    const balconies = L.filter((b, k) => b.wins.length && b.wins.every((w) => !w.cleared && !w.hidden) && keep(k));
    const slabs = [], rails = [], pots = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), P = new THREE.Vector3();
    const flowers = ['#c8323a', '#d9566e', '#f0e6e0', '#e07a2e', '#b04a8a', '#6f8f3a'].map((h) => new THREE.Color(h));
    for (const b of balconies) {
      q.setFromAxisAngle(Y, Math.atan2(b.ox, -b.on));          // x locale lungo il muro, z verso l'esterno
      const te = -b.on, tn = b.ox, chunks = Math.max(1, Math.ceil(b.w / 1.5 - 0.01));
      for (let k = 0; k < chunks; k++) {
        const x = chunks > 1 ? -b.w / 2 + 0.75 + k * (b.w - 1.5) / (chunks - 1) : 0;
        slabs.push({ e: b.e + te * x, n: b.n + tn * x, m: m.compose(P.set(b.e + te * x, b.y, -(b.n + tn * x)), q, S.set(1, 1, 1)).clone() });
      }
      rails.push({ e: b.e, n: b.n, m: m.compose(P.set(b.e, b.y, -b.n), q, S.set(b.w, 1, 1)).clone() });
      for (let k = 0; k < b.pots; k++) {
        const x = (b.pots > 1 ? (k / (b.pots - 1) - 0.5) * (b.w - 0.5) : 0.35) + (hash2(k, Math.round(b.e * 10)) - 0.5) * 0.15;
        const pe = b.e + te * x + b.ox * 0.42, pn = b.n + tn * x + b.on * 0.42;
        pots.push({ e: pe, n: pn, m: m.compose(P.set(pe, b.y, -pn), q, S.setScalar(0.9 + hash2(k, Math.round(b.n * 10)) * 0.25)).clone(), c: flowers[Math.floor(hash2(Math.round(pe * 7), k) * flowers.length)] });
      }
    }
    for (const [k, p] of (Buildings.potList ?? []).entries()) {
      if (!keep(k + 7)) continue;
      pots.push({ e: p.e, n: p.n, m: m.compose(P.set(p.e, p.y, -p.n), q.setFromAxisAngle(Y, p.c * TAU), S.setScalar(p.s)).clone(), c: flowers[Math.floor(p.c * flowers.length)] });
    }
    // lastra con le due mensole (pietra chiara)
    const stone = '#ddd0b2';
    const wallSide = (x, y, z) => z < -0.9, hidden = (x, y, z) => z < -0.9 || y > 0.9;
    const slabGeo = this.merge([
      [new THREE.BoxGeometry(1.5, 0.1, 0.64).translate(0, -0.05, 0.32), stone, 0, wallSide],
      [new THREE.BoxGeometry(0.13, 0.32, 0.4).translate(-0.55, -0.26, 0.2), '#cfc1a2', 0, hidden],
      [new THREE.BoxGeometry(0.13, 0.32, 0.4).translate(0.55, -0.26, 0.2), '#cfc1a2', 0, hidden],
    ]);
    const slabMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
    // ringhiera: fronte e fianchi, larghezza 1 (si scala sull'istanza)
    const railGeo = new THREE.BufferGeometry();
    const v = [], side = [];
    const quad = (a, b, c, d, sd) => { v.push(...a, ...b, ...c, ...a, ...c, ...d); side.push(sd, sd, sd, sd, sd, sd); };
    quad([-0.5, 0, 0.6], [0.5, 0, 0.6], [0.5, 1, 0.6], [-0.5, 1, 0.6], 0);
    quad([-0.5, 0, 0.02], [-0.5, 0, 0.6], [-0.5, 1, 0.6], [-0.5, 1, 0.02], 1);
    quad([0.5, 0, 0.6], [0.5, 0, 0.02], [0.5, 1, 0.02], [0.5, 1, 0.6], 1);
    railGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    railGeo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    railGeo.computeVertexNormals();
    const railMat = new THREE.MeshStandardMaterial({ color: '#2a2624', side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 });
    railMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSide;\nvarying vec2 vBar;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBar = vec2(aSide > 0.5 ? position.z : position.x * length(instanceMatrix[0].xyz), position.y);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vBar;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          // sbarre ogni 12 cm, corrimano, traverso in basso e una fascia di riccioli sotto il corrimano
          float bar = step(abs(fract(vBar.x / 0.12) - 0.5), 0.09), rail = step(0.93, vBar.y) + step(vBar.y, 0.06) + step(abs(vBar.y - 0.8), 0.018);
          float curl = step(abs(vBar.y - 0.86), 0.05) * step(abs(length(vec2(fract(vBar.x / 0.12) - 0.5, (vBar.y - 0.86) / 0.06 * 0.5)) - 0.32), 0.07);
          if (bar + rail + curl < 0.5) discard;`);
    };
    railMat.customProgramCacheKey = () => 'gravina-ringhiera';
    // vaso di terracotta con la pianta; i fiori (in cima) prendono il colore dell'istanza
    const potGeo = this.merge([
      [new THREE.CylinderGeometry(0.15, 0.11, 0.28, 5, 1, true).translate(0, 0.14, 0), '#b4643c'],
      [new THREE.OctahedronGeometry(0.21, 0).scale(1.05, 0.75, 1.05).translate(0, 0.34, 0), '#5f7f3a', 0, (x, y) => y < -0.3],
      [new THREE.OctahedronGeometry(0.13, 0).scale(1.2, 0.55, 1.2).translate(0.02, 0.46, 0.02), '#ffffff', 1, (x, y) => y < 0],
    ]);
    const potMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    potMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aTint;')
        .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = mix(color.rgb, instanceColor.rgb, aTint);\n#endif');
    };
    potMat.customProgramCacheKey = () => 'gravina-vasi';
    this.sets = [[slabGeo, slabMat, slabs, 'balconi-lastre'], [railGeo, railMat, rails, 'balconi-ringhiere'], [potGeo, potMat, pots, 'vasi']].map(([geo, mat, list, name]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      mesh.name = name;
      mesh.frustumCulled = false;                  // le istanze cambiano: sono tutte vicine alla camera
      mesh.receiveShadow = true;
      mesh.count = 0;
      // istanze ordinate per cella da 60 m: le celle vicine si copiano a blocchi
      const key = (o) => Math.floor(o.e / this.CELL) * 4099 + Math.floor(o.n / this.CELL);
      list.sort((a, b) => key(a) - key(b));
      const mats = new Float32Array(list.length * 16), cols = list[0]?.c ? new Float32Array(list.length * 3) : null, cells = new Map();
      list.forEach((o, i) => {
        o.m.toArray(mats, i * 16);
        if (cols) o.c.toArray(cols, i * 3);
        const k = key(o), c = cells.get(k) ?? cells.set(k, { i: Math.floor(o.e / this.CELL), j: Math.floor(o.n / this.CELL), a: i, b: i, y0: Infinity, y1: -Infinity }).get(k);
        c.b = i + 1;
        const y = mats[i * 16 + 13];                 // quota dell'istanza (traslazione della matrice)
        c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
      });
      if (cols) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, list.length) * 3), 3);
      group.add(mesh);
      // sfera che contiene la cella (60 × 60 m, più 2 m attorno per la sporgenza delle istanze)
      for (const c of cells.values()) {
        c.sphere = new THREE.Sphere(new THREE.Vector3((c.i + 0.5) * this.CELL, (c.y0 + c.y1) / 2 + 0.5, -(c.j + 0.5) * this.CELL),
          Math.hypot(this.CELL * 0.71, (c.y1 - c.y0) / 2 + 1.5) + 2);
      }
      return { mesh, mats, cols, cells: [...cells.values()], total: list.length, shown: '' };
    });
    this.count = { balconi: balconies.length, vasi: pots.length };
    return group;
  },

  /**
   * A ogni fotogramma tiene solo le istanze delle celle vicine alla camera che entrano nell'inquadratura
   * (blocco 4.11; prima tutte quelle attorno, anche alle spalle). Le matrici si ricopiano solo se l'elenco
   * delle celle cambia.
   */
  update(camera, dt, all = false) {
    const e = camera.position.x, n = -camera.position.z;
    const R = CONFIG.buildings.near + this.CELL * 0.71, C = this.CELL;
    camera.updateMatrixWorld();
    const F = this._frustum ??= new THREE.Frustum(), PV = this._pv ??= new THREE.Matrix4();
    F.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const set of this.sets) {
      const { mesh, mats, cols } = set, M = mesh.instanceMatrix.array, K = mesh.instanceColor?.array;
      const show = set.cells.filter((c) => all || (Math.hypot((c.i + 0.5) * C - e, (c.j + 0.5) * C - n) <= R && F.intersectsSphere(c.sphere)));
      const sig = show.map((c) => c.a).join(',');
      if (sig === set.shown) continue;
      set.shown = sig;
      let count = 0;
      for (const c of show) {
        M.set(mats.subarray(c.a * 16, c.b * 16), count * 16);
        if (K) K.set(cols.subarray(c.a * 3, c.b * 3), count * 3);
        count += c.b - c.a;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (K) mesh.instanceColor.needsUpdate = true;
    }
  },
};

export { Balconi, Buildings };
