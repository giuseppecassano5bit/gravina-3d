// Sezione 4 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Plane, clamp, fbm, lerp, rng, smoothstep } from './util.js';
import { CODEC, DATA, GEO } from './dati.js';
import { Cave } from './cave.js';
import { FLAG } from './rete.js';
import { MeshFit, Tiles } from './riquadri.js';
import { Meninni } from './details/meninni.js';
import { forestAmount } from './bosco.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 4. GRAVINA E TERRENO
 *    Il canyon segue il corso reale del Torrente La Gravina. Tra il
 *    torrente e il ciglio lato città ci sono una falesia e poi i gradoni
 *    dei rioni Piaggio (nord) e Fondovico (sud); sul lato di Botromagno
 *    la parete sale ripida fino a un ripiano e poi alla collina.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Polilinea 2D [est, nord] con interrogazioni di distanza e lato. */
class Polyline2D {
  constructor(points) {
    // Niente tratti lunghi zero: nei dati il ciglio est comincia con un punto ripetuto e il tratto
    // degenere (senza verso) metteva nel canyon tutta la fascia a sud-est della città (blocco D).
    points = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-6);
    this.E = Float64Array.from(points, (p) => p[0]);
    this.N = Float64Array.from(points, (p) => p[1]);
    this.result = { d: 0, cross: 0, e: 0, n: 0, i: 0 };
  }

  /**
   * Punto della polilinea più vicino a (e, n). `cross` < 0 se il punto sta a
   * destra del verso di percorrenza. Il risultato è un oggetto riutilizzato.
   */
  query(e, n) {
    const { E, N } = this;
    let best = Infinity, bi = 0, bt = 0;
    for (let i = 0; i < E.length - 1; i++) {
      const dx = E[i + 1] - E[i], dn = N[i + 1] - N[i];
      const t = clamp(((e - E[i]) * dx + (n - N[i]) * dn) / (dx * dx + dn * dn || 1), 0, 1);
      const qx = E[i] + dx * t - e, qn = N[i] + dn * t - n;
      const d2 = qx * qx + qn * qn;
      if (d2 < best) { best = d2; bi = i; bt = t; }
    }
    const dx = E[bi + 1] - E[bi], dn = N[bi + 1] - N[bi];
    const r = this.result;
    r.d = Math.sqrt(best);
    r.cross = dx * (n - N[bi]) - dn * (e - E[bi]);
    r.e = E[bi] + dx * bt;
    r.n = N[bi] + dn * bt;
    r.i = bi + bt;
    return r;
  }

  /** Punto a `meters` metri (con segno) lungo la polilinea dal punto più vicino a (e, n). */
  pointAlong(e, n, meters) {
    const { E, N } = this;
    const q = this.query(e, n);
    let i = Math.floor(q.i), pe = q.e, pn = q.n;
    const dir = Math.sign(meters) || 1;
    let left = Math.abs(meters);
    if (dir < 0) i += 1;
    while (left > 0) {
      const j = i + (dir > 0 ? 1 : -1);
      if (j < 0 || j >= E.length) break;
      const seg = Math.hypot(E[j] - pe, N[j] - pn);
      if (seg >= left) { const t = left / seg; return [lerp(pe, E[j], t), lerp(pn, N[j], t)]; }
      left -= seg; pe = E[j]; pn = N[j]; i = j;
    }
    return [pe, pn];
  }
}

const ZONE = { BANK: 0, SLOPE: 1, WALL: 2, FLOOR: 3 };

/**
 * I rioni medievali scendono verso la gravina: il Piaggio a nord della Cattedrale,
 * il Fondovito (o Fondovico: sulla targa il nome scelto dal committente) a sud, da Piazza
 * Pellicciari fino a San Michele delle Grotte.
 * Sull'altopiano, lungo il tratto di ciglio del rione (quota nord da n0 a n1, con
 * dissolvenza `fade`, disegnati a mano), il terreno scende dolcemente avvicinandosi al
 * ciglio; sotto il ciglio i gradoni partono da quella quota. Quanto scende e da quale
 * distanza lo dicono le quote reali Copernicus (`GEO.rioni`, ogni 15 m lungo il ciglio,
 * blocco G); `depth` e `width` servono solo se mancano. Cattedrale, Piazza Benedetto XIII
 * e testata del ponte restano fuori.
 */
const RIONI = [
  { name: 'Rione Piaggio', n0: 25, n1: 275, fade: 65, width: 80, depth: 8 },
  { name: 'Rione Fondovito', n0: -200, n1: -20, fade: 50, width: 170, depth: 12 },
];

/** Quanto scende il terreno nel punto di quota nord `n`, a `s` metri oltre il ciglio: { drop, name }. */
function rioneDrop(n, s) {
  let best = { drop: 0, name: null };
  const P = GEO.rioni;
  let real = null;
  if (P) {
    const x = clamp((n - P.n0) / P.passo, 0, P.d.length - 1.001), i = Math.floor(x), f = x - i;
    real = { depth: lerp(P.d[i], P.d[i + 1], f), width: lerp(P.w[i], P.w[i + 1], f) };
  }
  for (const R of RIONI) {
    const { depth } = real ?? R;
    // Pendenze da vie vere (al massimo il 14–18% circa): più il rione scende, più la discesa
    // comincia lontano dal ciglio e più lunga è la dissolvenza verso Cattedrale e ponte.
    const width = Math.max((real ?? R).width, 11 * depth), fade = Math.max(R.fade, 7.5 * depth);
    const along = smoothstep(R.n0, R.n0 + fade, n) * (1 - smoothstep(R.n1 - fade, R.n1, n));
    const drop = depth * along * (1 - smoothstep(0, width, Math.max(0, s)));
    if (drop > best.drop) best = { drop, name: R.name };
  }
  return best;
}

/** Gradoni: tratti piani alternati a salti, come gli strati del tufo. */
function terrace(t, steps) {
  const f = clamp(t, 0, 1) * steps;
  const i = Math.floor(f);
  return Math.min(1, (i + smoothstep(0.35, 1, f - i)) / steps);
}

/**
 * Canyon e sponde. Il torrente è orientato verso nord, così "destra" è
 * sempre la sponda della città (est) e "sinistra" quella di Botromagno.
 */
const Ravine = (() => {
  let river = null, eastRim = null, westRim = null, bedY = null, cum = null, larghi = null, tratti = [];
  /** Metri dal bordo sud della zolla al primo punto del centro storico (est −135,6, nord −167,1) sull'asse di prima: le posizioni
   *  lungo il torrente (GOLA) contano da lì, così non si spostano se cambia il tratto a sud. */
  const S_CENTRO = 1096.66;
  /** Griglia (celle da 50 m) dei tratti di torrente vicini: il letto si cerca solo lì. */
  const near = new Map(), CELL = 50, REACH = 60;
  const key = (i, j) => i * 4099 + j;
  const init = () => {
    let pts = DATA.pairs(GEO.river), ys = [...(GEO.riverY ?? pts.map(() => CONFIG.terrain.floorY))];
    let ws = pts.map((_, k) => GEO.riverW?.[k] ?? 0);      // mezza larghezza dalle sponde CTR (0: tratto del centro storico, inciso a mano)
    if (pts[0][1] > pts[pts.length - 1][1]) { pts = pts.reverse(); ys = ys.reverse(); ws = ws.reverse(); }
    river = new Polyline2D(pts);
    bedY = Float32Array.from(ys);
    larghi = Float32Array.from(ws);
    cum = new Float32Array(pts.length);                // metri lungo il torrente, da sud (blocco N5: la gola di Capotenda)
    for (let k = 1; k < pts.length; k++) cum[k] = cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    const centro = ws.findIndex((w) => !w), sposta = centro < 0 ? 0 : S_CENTRO - cum[centro];
    for (let k = 0; k < pts.length; k++) cum[k] += sposta;
    tratti = [];                                       // i tratti con le sponde della CTR (a sud di San Michele e a nord-ovest): primo e ultimo vertice
    for (let k = 0; k < ws.length; k++) if (ws[k] > 0) { if (k && ws[k - 1] > 0) tratti[tratti.length - 1][1] = k; else tratti.push([k, k]); }
    eastRim = new Polyline2D(DATA.pairs(GEO.rims.east));
    westRim = new Polyline2D(DATA.pairs(GEO.rims.west));
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a, b] = [pts[k], pts[k + 1]];
      for (let i = Math.floor((Math.min(a[0], b[0]) - REACH) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + REACH) / CELL); i++) {
        for (let j = Math.floor((Math.min(a[1], b[1]) - REACH) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + REACH) / CELL); j++) {
          (near.get(key(i, j)) ?? near.set(key(i, j), []).get(key(i, j))).push(k);
        }
      }
    }
  };
  const bed = { d: Infinity, y: 0, side: 1, s: 0, w: 0, ctr: 0 };
  return {
    init,
    get river() { return river; },
    /** I tratti con le sponde della CTR (canyon a sud e a nord-ovest), da sud: punti, quota del letto, mezza larghezza e metri. */
    get ctr() { return tratti.map(([a, b]) => Array.from(larghi.subarray(a, b + 1), (w, i) => ({ e: river.E[a + i], n: river.N[a + i], y: bedY[a + i], w, s: cum[a + i] }))); },
    /**
     * Letto reale del torrente vicino a (e, n), entro ~60 m: distanza, quota del letto
     * (dal DSM, sempre in discesa verso sud), sponda e metri lungo il torrente da sud (`s`);
     * `w`: mezza larghezza fra le sponde CTR (0 nel centro storico); `ctr` (0–1): quanto il punto sta in un tratto della CTR, dove
     * la forma del canyon è quella del DTM e il letto non si incide a mano.
     * Oggetto riutilizzato; d = ∞ se lontano.
     */
    bed(e, n) {
      const list = near.get(key(Math.floor(e / CELL), Math.floor(n / CELL)));
      bed.d = Infinity;
      if (!list) return bed;
      const { E, N } = river;
      for (const k of list) {
        const dx = E[k + 1] - E[k], dn = N[k + 1] - N[k];
        const t = clamp(((e - E[k]) * dx + (n - N[k]) * dn) / (dx * dx + dn * dn || 1), 0, 1);
        const d = Math.hypot(E[k] + dx * t - e, N[k] + dn * t - n);
        if (d < bed.d) { bed.d = d; bed.y = lerp(bedY[k], bedY[k + 1], t); bed.side = dx * (n - N[k]) - dn * (e - E[k]) < 0 ? 1 : -1; bed.s = lerp(cum[k], cum[k + 1], t); bed.w = lerp(larghi[k], larghi[k + 1], t); }
      }
      bed.ctr = 0;
      for (const [a, b] of tratti) {                   // pieno dentro il tratto, sfuma in 40 m dove ricomincia il centro storico
        const s0 = cum[a], s1 = cum[b];
        if (bed.s >= s0 && bed.s <= s1) bed.ctr = Math.min(a ? smoothstep(s0, s0 + 40, bed.s) : 1, b < larghi.length - 1 ? 1 - smoothstep(s1 - 40, s1, bed.s) : 1);
      }
      return bed;
    },
    /** Distanza dal ciglio più vicino (lato città o lato Botromagno). */
    rimDistance(e, n) { return Math.min(eastRim.query(e, n).d, westRim.query(e, n).d); },
    /** Punto del ciglio più vicino: { e, n, d }. */
    rimPoint(e, n) {
      const a = eastRim.query(e, n), A = { e: a.e, n: a.n, d: a.d };
      const b = westRim.query(e, n);
      return A.d <= b.d ? A : { e: b.e, n: b.n, d: b.d };
    },
    /** Distanza dal torrente e sponda (+1 città, −1 Botromagno). */
    side(e, n) { const q = river.query(e, n); return { d: q.d, side: q.cross < 0 ? 1 : -1, e: q.e, n: q.n }; },
    /**
     * Posizione rispetto al ciglio: `s` > 0 oltre il ciglio (altopiano),
     * altrimenti `t` in [0, 1] dal torrente (0) al ciglio (1). `fy`: quota del letto nel punto del torrente più vicino
     * (blocco 6: il fondo del canyon disegnato segue il letto vero del DTM, non più una quota fissa).
     */
    locate(e, n) {
      const q = river.query(e, n);
      const k = Math.min(Math.floor(q.i), bedY.length - 2), fy = lerp(bedY[k], bedY[k + 1], q.i - k);
      const dR = q.d, side = q.cross < 0 ? 1 : -1;
      const rim = side > 0 ? eastRim.query(e, n) : westRim.query(e, n);
      const beyond = side > 0 ? rim.cross < 0 : rim.cross > 0;
      const o = { side, dR, fy, re: rim.e, rn: rim.n, qe: q.e, qn: q.n };   // blocco 6: punti del ciglio e del torrente
      return beyond ? { ...o, s: rim.d, t: 1 } : { ...o, s: -rim.d, t: dR / (dR + rim.d || 1) };
    },
  };
})();

/**
 * LA GOLA DI CAPOTENDA (blocco N5, piano approvato dal committente il 14/10/2026). Tra il belvedere del Padre Eterno e il
 * guado il torrente passa in una gola tra rocce chiare a strati, con le pozze nel letto (satellite e foto di utenti su Google
 * Maps, solo come riferimento). Dal 14/12/2026 la FORMA è quella del DTM a 8 m (Relief, GEO.fascia): lo scavo disegnato a
 * mano, 6–10 m più profondo del vero, non c'è più. Qui restano il tratto (`s`, metri da sud, `Ravine.bed`), i laghetti e il
 * guado (li disegna Alveo), la roccia chiara e i sentieri vicini.
 */
const GOLA = {
  s: [2609, 2703, 3362, 3446], wall: 18, box: [-700, -360, 720, 1320],
  pal: ['#e8e1cd', '#d8cfb6', '#cec3a6', '#e0d6bd'].map((c) => new THREE.Color(c)),
  // laghetti nel letto (posizioni indicative, dalle foto di utenti: pozze in catena e un laghetto più grande con le canne):
  // metri lungo il torrente, mezza lunghezza, mezza larghezza
  laghi: [[2768, 8, 3.6], [2919, 6, 3.4], [2939, 7, 4], [2963, 6, 3.6], [2985, 8, 4.2], [3139, 9, 4.6], [3282, 17, 7.5]],
  guado: [-561.3, 1287.2], guadoR: 4.6,   // dove il guado di Capotenda attraversa il torrente, e il raggio dell'acqua bassa
};
const Gola = {
  /** Blocco N5: i sentieri a piedi vicini alla gola (griglia da 20 m): lì niente roccia né cespugli. */
  init() {
    const [a, b, c, d] = GOLA.box, cell = (this.cell = 20), grid = (this.grid = new Map());
    for (const [, , , , flags, flat] of GEO.edges) {
      if (!(flags & FLAG.WALK)) continue;
      const P = DATA.pairs(flat);
      if (!P.some(([e, n]) => e > a - 80 && e < b + 80 && n > c - 80 && n < d + 80)) continue;
      for (let k = 0; k + 1 < P.length; k++) {
        const [e0, n0] = P[k], [e1, n1] = P[k + 1], seg = [e0, n0, e1, n1];
        for (let i = Math.floor((Math.min(e0, e1) - 10) / cell); i <= Math.floor((Math.max(e0, e1) + 10) / cell); i++) {
          for (let j = Math.floor((Math.min(n0, n1) - 10) / cell); j <= Math.floor((Math.max(n0, n1) + 10) / cell); j++) {
            const key = i * 4099 + j;
            (grid.get(key) ?? grid.set(key, []).get(key)).push(seg);
          }
        }
      }
    }
  },
  /** Distanza dal sentiero a piedi più vicino, fino a 12 m (oltre: 12). */
  path(e, n) {
    let best = 12;
    for (const [e0, n0, e1, n1] of this.grid?.get(Math.floor(e / this.cell) * 4099 + Math.floor(n / this.cell)) ?? []) {
      const dx = e1 - e0, dn = n1 - n0, t = clamp(((e - e0) * dx + (n - n0) * dn) / (dx * dx + dn * dn || 1), 0, 1);
      best = Math.min(best, Math.hypot(e0 + dx * t - e, n0 + dn * t - n));
    }
    return best;
  },
  /** I metri di GOLA sono contati da sud sull'asse di prima del 14/12/2026 (il guado a 3447,3): con l'asse della CTR fino al ponte il torrente è più lungo. */
  get scarto() { return (this._scarto ??= Ravine.bed(...GOLA.guado).s - 3447.31); },
  /** Quanto è dentro la gola il punto del torrente a `s` metri da sud: 0 fuori, 1 nel tratto pieno. */
  weight(s) { s -= this.scarto; const [a, b, c, d] = GOLA.s; return smoothstep(a, b, s) * (1 - smoothstep(c, d, s)); },
  /** Mezza larghezza del laghetto (0 se non c'è) nel punto del torrente a `s` metri da sud. */
  pool(s) {
    let w = 0;
    s -= this.scarto;
    for (const [s0, hl, hw] of GOLA.laghi) if (Math.abs(s - s0) < hl) w = Math.max(w, hw * Math.sqrt(1 - ((s - s0) / hl) ** 2));
    return w;
  },
  /** Sul guado, sopra l'acqua: la quota della cima dei sassi (con `ramp` m di raccordo sulle sponde, 0,2 m più giù); altrimenti 0. */
  ford(e, n, ramp) {
    const [ge, gn] = GOLA.guado, d = Math.hypot(e - ge, n - gn) - GOLA.guadoR;
    if (d > ramp) return ramp ? -Infinity : 0;
    return (this._fordY ??= Ravine.bed(ge, gn).y) + 0.2 - 0.2 * clamp(d / (ramp || 1), 0, 1);   // circa 0,35 m sopra l'acqua di Alveo
  },
  _out(e, n) { const [a, b, c, d] = GOLA.box; return e < a - 60 || e > b + 60 || n < c - 60 || n > d + 60; },
  /** Faccia di roccia della gola (per il colore): vicino al torrente, nel tratto inciso. */
  rock(e, n) {
    if (this._out(e, n)) return false;
    const q = Ravine.bed(e, n);
    return q.d < GOLA.wall + 2 && this.weight(q.s) > 0.35 && this.path(e, n) > 3;
  },
};

/**
 * Adatta il terreno alle strade: sotto ogni via la roccia viene spianata
 * alla quota della strada, con un raccordo morbido ai lati.
 * Usa una griglia spaziale per interrogare solo i campioni vicini.
 */
class RoadConformer {
  constructor(features, { cell = 24, margin = 1.2, blend = 9 } = {}) {
    Object.assign(this, { cell, margin, blend, grid: new Map(), reach: 0 });
    for (const f of features) {
      this.reach = Math.max(this.reach, f.r + margin + blend);
      const key = this.#key(Math.floor(f.e / cell), Math.floor(f.n / cell));
      (this.grid.get(key) ?? this.grid.set(key, []).get(key)).push(f);
    }
  }
  #key(i, j) { return i * 100003 + j; }
  /** Distanza dalla via più vicina (oltre il suo bordo), per evitare strade quando si piazzano oggetti. */
  clearance(e, n) {
    const ci = Math.floor(e / this.cell), cj = Math.floor(n / this.cell);
    let best = Infinity;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const f of this.grid.get(this.#key(i, j)) ?? []) if (!f.flat) best = Math.min(best, Math.hypot(f.e - e, f.n - n) - f.r);   // i terrapieni non sono vie
    }
    return best;
  }
  /** Restituisce la quota corretta del terreno nel punto (e, n). */
  apply(e, n, y) {
    const ci = Math.floor(e / this.cell), cj = Math.floor(n / this.cell);
    const R = Math.ceil(this.reach / this.cell);
    let bestW = 0, bestY = 0, bestD = Infinity;
    for (let i = ci - R; i <= ci + R; i++) {
      for (let j = cj - R; j <= cj + R; j++) {
        const list = this.grid.get(this.#key(i, j));
        if (!list) continue;
        for (const f of list) {
          const d = Math.hypot(f.e - e, f.n - n) - f.r - this.margin;
          const w = d <= 0 ? 1 : 1 - smoothstep(0, f.b ?? this.blend, d);     // f.b: raccordo più corto (blocco N2)
          if (w > bestW + 1e-6 || (Math.abs(w - bestW) <= 1e-6 && d < bestD)) { bestW = w; bestY = f.y; bestD = d; }
        }
      }
    }
    return bestW > 0 ? lerp(y, bestY - 0.25, bestW) : y;
  }
}

/**
 * QUOTE REALI E USO DEL SUOLO della città e della campagna (fuori dal centro storico):
 * griglie di GEO decodificate una volta, interrogate in tempo costante.
 */
const Relief = {
  init() {
    const [e0, e1, n0, n1] = GEO.meta.area;
    Object.assign(this, { e0, e1, n0, n1 });
    // branch quote-dtm: la griglia larga (30 m) su tutta l'area e quelle fini (15 m) delle zolle coperte dal DTM
    const leggi = (D, e0, n0) => {
      const r = CODEC.reader(D.dati), h = new Float32Array(D.nx * D.ny);
      for (let j = 0; j < D.ny; j++) {
        let v = 0;
        for (let i = 0; i < D.nx; i++) { v += r.int(); h[j * D.nx + i] = v * D.q; }
      }
      return { h, step: D.passo, nx: D.nx, ny: D.ny, e0, n0, e1: e0 + (D.nx - 1) * D.passo, n1: n0 + (D.ny - 1) * D.passo };
    };
    this.larga = leggi(GEO.dem, e0, n0);
    this.fini = (GEO.fini ?? []).map((F) => leggi(F, F.e0, F.n0));
    const C = GEO.cover, rc = CODEC.reader(C.dati), cover = new Uint8Array(C.nx * C.ny);
    for (let k = 0; !rc.done;) { const code = rc.int(), run = rc.int(); cover.fill(code, k, k + run); k += run; }
    Object.assign(this, { cover, cstep: C.passo, cnx: C.nx, cny: C.ny });
    this.fasce = (GEO.fascia ?? []).map((F) => leggi(F, F.e0, F.n0));
    this.ripe = (GEO.ripe ?? []).map((F) => leggi(F, F.e0, F.n0));
  },
  /**
   * Canyon a nord-ovest, a sud di San Michele e a nord del Ponte Acquedotto: scarto (m) del DTM grezzo dalla griglia fine, a 7,5 m, lungo il torrente e la
   * valletta nord (GEO.fascia, tools/genera_dati.py `quote_fascia`); zero fuori dalle fasce, che non si sovrappongono.
   * Nella gola a sud, e dal ponte alla pineta, si aggiungono le ripe delle linee quotate della CTR, a 3,75 m (GEO.ripe, `quote_ripe`).
   */
  scarto(e, n) { return this._legge(this.fasce, e, n) + this._legge(this.ripe, e, n); },
  _legge(griglie, e, n) {
    for (const G of griglie) {
      if (e < G.e0 || e >= G.e1 || n < G.n0 || n >= G.n1) continue;
      const x = (e - G.e0) / G.step, y = (n - G.n0) / G.step, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * G.nx + i, h = G.h;
      return lerp(lerp(h[k], h[k + 1], fx), lerp(h[k + G.nx], h[k + G.nx + 1], fx), fy);
    }
    return 0;
  },
  /** Il rettangolo prende dentro il canyon? (almeno `min` punti di una fascia che si scostano di mezzo metro dalla griglia fine) */
  nelCanyon({ e0, e1, n0, n1 }, min = 12) {
    let c = 0;
    for (const G of this.fasce) {
      for (let j = Math.max(0, Math.ceil((n0 - G.n0) / G.step)); j < G.ny && G.n0 + j * G.step <= n1; j++) {
        for (let i = Math.max(0, Math.ceil((e0 - G.e0) / G.step)); i < G.nx && G.e0 + i * G.step <= e1; i++) if (Math.abs(G.h[j * G.nx + i]) > 0.5 && ++c >= min) return true;
      }
    }
    return false;
  },
  /** Quota reale (m, rispetto allo zero del diorama): smussata, e nel canyon (a nord-ovest e a sud) quella del DTM grezzo; sulle pareti delle cave, a due valori (Cave). */
  at(e, n) { return Cave.quota(e, n, this._grezza ??= (a, b) => this.base(a, b) + this.scarto(a, b)); },
  base(e, n) {
    let G = this.larga;
    for (const F of this.fini) if (e >= F.e0 && e <= F.e1 && n >= F.n0 && n <= F.n1) { G = F; break; }
    const x = clamp((e - G.e0) / G.step, 0, G.nx - 1.001), y = clamp((n - G.n0) / G.step, 0, G.ny - 1.001);
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * G.nx + i, h = G.h;
    return lerp(lerp(h[k], h[k + 1], fx), lerp(h[k + G.nx], h[k + G.nx + 1], fx), fy);
  },
  /** Uso del suolo nel punto (COVER). */
  coverAt(e, n) {
    const i = clamp(Math.floor((e - this.e0) / this.cstep), 0, this.cnx - 1), j = clamp(Math.floor((n - this.n0) / this.cstep), 0, this.cny - 1);
    return this.cover[j * this.cnx + i];
  },
};

/**
 * GUIDA DELLE QUOTE DEL CENTRO STORICO (blocco N1, `GEO.centro`): la quota vera del suolo, dal DSM
 * Copernicus senza i tetti (percentile basso dei soli pixel lontani dal ciglio, smussato e prolungato
 * piatto fino al ciglio). Fa l'altopiano lato città: le salite e le discese delle vie sono quelle vere,
 * senza esagerazione (`CONFIG.terrain.relief`). Canyon, cigli, falesia, gradoni e discesa dei rioni
 * restano disegnati a mano: vicino al ciglio una discesa morbida porta alla quota del ciglio di prima
 * (rioni compresi), o alla guida se è più bassa (a sud del Fondovito: altrimenti verrebbe una conca).
 */
const Guida = {
  ok: false,
  init() {
    Canyon.init();
    const C = GEO.centro;
    if (!C) return;
    const r = CODEC.reader(C.dati), h = new Float32Array(C.nx * C.ny);
    for (let j = 0; j < C.ny; j++) {
      let v = 0;
      for (let i = 0; i < C.nx; i++) { v += r.int(); h[j * C.nx + i] = v * C.q; }
    }
    Object.assign(this, { ok: true, h, e0: C.e0, n0: C.n0, step: C.passo, nx: C.nx, ny: C.ny, tr: C.tr, tr0: C.tr0 });
  },
  /** Quota della guida nel punto (m, rispetto alla Cattedrale). */
  at(e, n) {
    const x = clamp((e - this.e0) / this.step, 0, this.nx - 1.001), y = clamp((n - this.n0) / this.step, 0, this.ny - 1.001);
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * this.nx + i, h = this.h;
    return CONFIG.terrain.relief * lerp(lerp(h[k], h[k + 1], fx), lerp(h[k + this.nx], h[k + this.nx + 1], fx), fy);
  },
  /** La guida sul ciglio est alla quota nord `n` (il ciglio est è una funzione del nord). */
  rimTrend(n) {
    const x = clamp((n - this.tr0) / 10, 0, this.tr.length - 1.001), i = Math.floor(x);
    return CONFIG.terrain.relief * lerp(this.tr[i], this.tr[i + 1], x - i);
  },
  /** Altopiano lato città a `s` metri oltre il ciglio. */
  plateau(e, n, s) {
    if (!this.ok) return pendioFondovico(n, s, 2.5 * smoothstep(0, 250, s) - rioneDrop(n, s).drop, e);   // senza la guida: come prima di N1
    const Tr = this.rimTrend(n), d0 = rioneDrop(n, 0).drop;
    let R = Math.min(-d0, Tr), W = Math.max(150, 11 * d0, 12.5 * (Tr - R));
    // lavoro-mappa (08/12/2026, segnalazione committente + 6 quote Google Earth 3D: 351 m al Belvedere -> 347 -> 342 -> 341 m al Ponte):
    // dal Belvedere Sulla Gravina (n = 150) fino alla testata est del Ponte Acquedotto (n = 287) è una discesa continua e netta,
    // senza il vecchio buco a n = 150 (wMontea partiva tardi a 130..160 creando una salita artificiale verso nord).
    if (n > 124 && (e === null || e > -10)) {
      const wMontea = smoothstep(124, 146, n) * (1 - smoothstep(300, 345, n));   // blocco 6: oltre il ponte torna la guida del DTM
      const t = clamp((n - 150) / (287 - 150), 0, 1);
      // discesa più decisa nel primo tratto, poi dolce fino alla testata est del ponte. Blocco 6: con quota0 352 le quote di
      // Earth (351 al Belvedere, 341 al ponte) danno da −1 a −11 m, il DTM −13,7 alla testata est: l'impalcato sta a −12
      // (SpondaOvest.DECK), il belvedere a −1
      const rMontea = lerp(-1, SpondaOvest.DECK, Math.pow(t, 0.72));
      R = lerp(R, rMontea, wMontea);
      W = lerp(W, 95, wMontea);
    }
    return pendioFondovico(n, s, this.at(e, n) + (R - Tr) * (1 - smoothstep(0, W, Math.max(0, s))), e);
  },
};

/**
 * IL CANYON DAL DTM (fase 4, blocco 6, passo 4; `GEO.canyon`): il DTM della Regione Puglia a 8 m sul terreno disegnato a
 * mano. Tra il fondo (il letto del torrente) e il ciglio la forma delle pareti e dei gradoni segue la quota vera: si usa la
 * quota del DTM normalizzata fra fondo e ciglio al posto della distanza dal torrente. I cigli restano linee di taglio
 * verticale disegnate a mano (sopra l'altopiano della guida, sotto subito il profilo del DTM, che a 8 m smussa il salto),
 * e i gradini dei gradoni e della falesia restano quelli disegnati.
 */
const Canyon = {
  ok: false,
  init() {
    const C = GEO.canyon;
    if (!C) return;
    const r = CODEC.reader(C.dati), h = new Float32Array(C.nx * C.ny);
    for (let j = 0; j < C.ny; j++) {
      let v = 0;
      for (let i = 0; i < C.nx; i++) { v += r.int(); h[j * C.nx + i] = v * C.q; }
    }
    Object.assign(this, { ok: true, h, e0: C.e0, n0: C.n0, step: C.passo, nx: C.nx, ny: C.ny });
  },
  /** Quota del DTM nel punto (m, rispetto a quota0). */
  at(e, n) {
    const x = clamp((e - this.e0) / this.step, 0, this.nx - 1.001), y = clamp((n - this.n0) / this.step, 0, this.ny - 1.001);
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * this.nx + i, h = this.h;
    return lerp(lerp(h[k], h[k + 1], fx), lerp(h[k + this.nx], h[k + this.nx + 1], fx), fy);
  },
  /** Posizione 0–1 fra il fondo `F` e il ciglio `R` secondo il DTM, oppure `t` di riserva (senza DTM o ciglio sotto il fondo). */
  u(e, n, F, R, t) {
    if (!this.ok || R - F < 4) return t;
    return clamp((this.at(e, n) - F) / (R - F), 0, 1);
  },
};

/**
 * Il pendio vero del Fondovico (blocco N2). Dalla Calata San Giovanni Battista (circa −9 m) il prato
 * scende fino alla terrazza di San Michele delle Grotte, che sta circa 2 m sotto il cancello (la
 * scalinata della foto a 360°) e scende dolce verso il portico; il prato verde accanto alla terrazza è
 * alla sua quota, poi la parete di roccia e la macchia risalgono verso il rione. Le quote Copernicus
 * dicono lo stesso, ma a 30 m vicino al ciglio «sbavano» nel canyon: qui la forma è disegnata a mano,
 * come i gradoni. Il ciglio si abbassa col prato (Guida.plateau a s = 0), e i gradoni scendono con lui.
 * Da nord −212 a −118 e fino a 72 m dal ciglio: restano fuori il cancello, la Piazzetta Fondovico,
 * Via San Vito Vecchio e le vie del mezzo. Non alza mai il terreno.
 */
const PENDIO = {
  n0: -212, n1: -118, fade: 18, s0: 24, s1: 72, top: [-135, -14], low: [-190, -16.5],
  // a sud della Calata San Giovanni Battista il prato verde accanto alla terrazza è largo circa 15 m e si stringe
  // fino al portico; poi la parete di roccia con le grotte (foto a 360°, satellite)
  rock: { n: [-150, -138], s: [[-145, 31], [-178, 18]], h: 12, k: 0.7 },
  // oltre il parapetto il terreno cade subito verso il canalone dei cipressi (sotto la terrazza)
  scarp: { n: [-140, -128, -182, -174], s: 10.5, depth: 7 },
  // la testa del canalone sotto il ponticello, dove scende il filo d'acqua (da sud-est verso nord-ovest)
  gully: { a: [-66.8, -188.5], b: [-74.5, -174.5], w: [1.2, 4.2], depth: [3.5, 10] },
  /** Quota della terrazza e del prato accanto alla quota nord `n`. */
  level(n) { return lerp(this.top[1], this.low[1], clamp((this.top[0] - n) / (this.top[0] - this.low[0]), 0, 1)); },
};
function pendioFondovico(n, s, y, e = null) {
  const P = PENDIO, along = smoothstep(P.n0, P.n0 + P.fade, n) * (1 - smoothstep(P.n1 - P.fade, P.n1, n));
  if (along <= 0) return y;
  s = Math.max(0, s);
  const level = P.level(n);
  // profilo dolce (lungo la Calata San Giovanni Battista) e profilo col prato e la parete (più a sud)
  const R = P.rock, steep = 1 - smoothstep(R.n[0], R.n[1], n);
  const sr = lerp(R.s[0][1], R.s[1][1], clamp((R.s[0][0] - n) / (R.s[0][0] - R.s[1][0]), 0, 1));
  const soft = smoothstep(P.s0, P.s1, s), hard = R.k * smoothstep(sr, sr + R.h, s) + (1 - R.k) * smoothstep(sr + R.h, P.s1 + 4, s);
  let target = lerp(level, y, lerp(soft, hard, steep));
  // la scarpata oltre il parapetto
  const C = P.scarp, sc = (1 - smoothstep(C.n[0], C.n[1], n)) * smoothstep(C.n[2], C.n[3], n);
  if (sc > 0) target -= C.depth * sc * (1 - smoothstep(0, C.s, s));
  // la testa del canalone sotto il ponticello
  if (e !== null) {
    const G = P.gully, ve = G.b[0] - G.a[0], vn = G.b[1] - G.a[1];
    const t = clamp(((e - G.a[0]) * ve + (n - G.a[1]) * vn) / (ve * ve + vn * vn), 0, 1);
    const d = Math.hypot(e - G.a[0] - ve * t, n - G.a[1] - vn * t);
    if (d < G.w[1]) target = Math.min(target, lerp(level - lerp(G.depth[0], G.depth[1], t), target, smoothstep(G.w[0], G.w[1], d)));
  }
  return Math.min(y, lerp(y, target, along));
}

/**
 * IL DIRUPO DIETRO LA CATTEDRALE (lavoro-mappa, richiesta del committente dell'08/12/2026, con le sue tre viste 3D di Google
 * Earth e le quote lette su Google Earth sotto il puntatore, solo come riferimento): la Cattedrale sta in cima a uno sperone.
 * Subito oltre il fianco nord il terreno cade di circa 13 m in pochi metri (parete di roccia sotto la cappella del Santissimo e
 * sotto la terrazza «panorama le gravine»), poi una conca alberata scende fino a Via Piaggio, circa 20 m sotto il piano del
 * cortile accanto alla facciata (quote lette: cortile 354 m, conca 337–342 m, Via Piaggio 332–335 m). Verso est il salto si
 * smorza (a 60–85 m dalla Cattedrale le case stanno 6–13 m sotto). A nord-ovest il giardino murato del palazzo della
 * Cola Cola è un terrapieno piano a circa −10 m (345 m) chiuso da muraglioni alti sul pendio della gravina.
 * Le quote Copernicus a 30 m non vedono il salto (in mappa c'erano solo 2 m): qui la forma è disegnata a mano, come i
 * gradoni. La conca non alza mai il terreno; il giardino lo spiana. Le vie del mezzo restano fuori (la discesa si smorza
 * prima di Via Calderoni e del passaggio di Santa Lucia); la ringhiera del belvedere resta sopra, sul ciglio.
 */
/**
 * Scalinata di Via Marconi (lavoro-mappa, 09/12/2026): il Passaggio pedonale (v1383) scende dal bivio con la
 * Calata fino a Via Marconi. Quote lette dal committente su Google Earth 3D: circa 356 m in alto (dove si vede
 * Piazza Benedetto XIII) e 350 m a Via Marconi, cioè circa 6 m di dislivello; il diorama ne aveva meno di 1.
 * Via Marconi è piana e resta com'era: si alza il terreno attorno al bivio, e la scala scende in una rampa ripida.
 * Le quote sono approssimate (Earth ha ~1 m di errore): il numero dei gradini è «non verificato».
 */
const ScalinataMarconi = {
  /** Asse del Passaggio pedonale (v1383) dal bivio con la Calata a Via Marconi, dai campioni della via. */
  PERCORSO: [[87.4, -47.7], [88, -54.4], [87.7, -61], [88, -68.6], [94.4, -71.3], [101, -73.5]],
  /** Metri di terreno in più che il diorama perdeva tra il bivio e Via Marconi (6 m veri − 0,8 m che c'erano). */
  DROP: 5.2,
  /** Tratto a gradini, in metri lungo il percorso dal bivio: i gradini veri sono circa 35 da 17 cm × 29 cm. */
  S0: 7, S1: 17,
  RISER: 0.17,
  _geom() {
    if (this._g) return this._g;
    const P = this.PERCORSO, cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    return (this._g = { line: new Polyline2D(P), cum });
  },
  /** Distanza dall'asse e metri percorsi dal bivio. */
  locate(e, n) {
    const { line, cum } = this._geom(), q = line.query(e, n), i = Math.min(Math.floor(q.i), cum.length - 2), f = q.i - i;
    return { s: cum[i] + f * (cum[i + 1] - cum[i]), d: q.d };
  },
  /** Quanto il terreno è abbassato (m) nel punto: negativo = alzato. Via Marconi resta piana com'era: si alza il bivio in alto. */
  lower(e, n) {
    if (e < 55 || e > 135 || n < -105 || n > -25) return 0;
    const { s, d } = this.locate(e, n);
    return -this.DROP * (1 - Math.min(1, Math.max(0, (s - this.S0) / (this.S1 - this.S0)))) * (1 - smoothstep(6, 34, d));
  },
  adjust(e, n, r) {
    const l = this.lower(e, n);
    return l !== 0 ? { ...r, y: r.y - l } : r;
  },
  /** La via del Passaggio pedonale nella rete (fra i campioni reali, per mettere i gradini dove sta la via). */
  edge() {
    return this._edge ??= Tiles.net.edges.find((x) => Math.hypot(x.samples[0] - this.PERCORSO[0][0], -x.samples[2] - this.PERCORSO[0][1]) < 1.5
      && Math.hypot(x.samples[x.count * 3] - this.PERCORSO.at(-1)[0], -x.samples[x.count * 3 + 2] - this.PERCORSO.at(-1)[1]) < 1.5) ?? null;
  },
  /** Punto della via a s metri dal bivio: [e, n, y, tangente e, tangente n]. */
  at(edge, s) {
    const S = edge.samples, k = Math.min(edge.count - 1, Math.max(0, Math.floor(s / edge.step))), f = Math.min(1, Math.max(0, s / edge.step - k));
    const g = (j, o) => S[j * 3 + o], e = g(k, 0) + (g(k + 1, 0) - g(k, 0)) * f, n = -(g(k, 2) + (g(k + 1, 2) - g(k, 2)) * f);
    const y = g(k, 1) + (g(k + 1, 1) - g(k, 1)) * f, te = g(k + 1, 0) - g(k, 0), tn = -(g(k + 1, 2) - g(k, 2)), l = Math.hypot(te, tn) || 1;
    return [e, n, y, te / l, tn / l];
  },
  /** La Calata Grotte San Michele che scende verso la Calata San Giovanni Battista (v1565), dal bivio in giù. */
  discesa() {
    return this._disc ??= Tiles.net.edges.find((x) => Math.hypot(x.samples[0] - 16, -x.samples[2] + 84) < 1.5
      && Math.hypot(x.samples[x.count * 3] - 87, -x.samples[x.count * 3 + 2] + 48) < 1.5) ?? null;
  },
  /** Discesa: muro rosa di sostegno col corrimano di ferro sul lato destro scendendo e una porta di legno (Street View). */
  buildDiscesa(t, tb) {
    const edge = this.discesa();
    if (!edge) return;
    const pal = this._pal2 ??= { muro: new THREE.Color('#d98f86'), cima: new THREE.Color('#c97d74'), iron: new THREE.Color('#2b2520'), legno: new THREE.Color('#5a3a22') };
    const len = edge.count * edge.step, hw = edge.width / 2 + 0.15;
    const S0 = len - 70, S1 = len - 14;     // dal bivio (fine della via) verso valle: la via è orientata verso il bivio
    const pt = (s, off) => { const [e, n, y, te, tn] = this.at(edge, s); return [e - tn * off, n + te * off, y, Math.atan2(tn, te)]; };
    let prev = null;
    for (let s = S0; s <= S1; s += 1.5) {
      const P = pt(s, -hw);   // la via va verso il bivio: il lato destro scendendo è il sinistro andando su
      if (!P || Tiles.at(P[0], P[1]) !== t) { prev = null; continue; }
      if (prev) {
        const de = P[0] - prev[0], dn = P[1] - prev[1], dy = P[2] - prev[2], l = Math.hypot(de, dn, dy);
        const wall = new THREE.BoxGeometry(l, 1.1, 0.3).rotateZ(Math.atan2(dy, Math.hypot(de, dn))).rotateY(Math.atan2(dn, de)).translate((P[0] + prev[0]) / 2, (P[2] + prev[2]) / 2 + 0.45, -(P[1] + prev[1]) / 2);
        tb.addGeometry(wall, pal.muro);
        const rail = new THREE.BoxGeometry(l, 0.05, 0.05).rotateZ(Math.atan2(dy, Math.hypot(de, dn))).rotateY(Math.atan2(dn, de)).translate((P[0] + prev[0]) / 2, (P[2] + prev[2]) / 2 + 1.55, -(P[1] + prev[1]) / 2);
        tb.addGeometry(rail, pal.iron);
        if (Math.round(s / 1.5) % 3 === 0) tb.addGeometry(new THREE.BoxGeometry(0.05, 0.5, 0.05).translate(P[0], P[2] + 1.3, -P[1]), pal.iron);
      }
      prev = P;
    }
    // porta di legno nel muro, a metà tratto
    const D = pt((S0 + S1) / 2, -hw - 0.17);
    if (D && Tiles.at(D[0], D[1]) === t) tb.addGeometry(new THREE.BoxGeometry(0.06, 1.0, 0.8).rotateY(D[3]).translate(D[0], D[2] + 0.55, -D[1]), pal.legno);
  },
  /** Gradini di pietra chiara e ringhiere di ferro ai due lati, sul tratto ripido del Passaggio pedonale. */
  build(t, tb) {
    const edge = this.edge();
    if (!edge) return;
    const pal = this._pal ??= { step: new THREE.Color('#dcd1b8'), edge: new THREE.Color('#bfb296'), iron: new THREE.Color('#2b2520') };
    const y0 = this.at(edge, this.S0)[2], y1 = this.at(edge, this.S1)[2];
    const N = Math.max(4, Math.round((y0 - y1) / this.RISER)), run = (this.S1 - this.S0) / N, hw = edge.width / 2 - 0.1;
    const box = (e, n, y, yaw, w, h, d, color) => {
      const g = new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(e, y + h / 2, -n);
      tb.addGeometry(g, color);
    };
    for (let k = 0; k < N; k++) {
      const [e, n, y, te, tn] = this.at(edge, this.S0 + (k + 0.5) * run);
      if (Tiles.at(e, n) !== t) continue;
      const yaw = Math.atan2(tn, te);          // BoxGeometry: x lungo la via
      // pedata: dal piano della via fino a mezza alzata sopra
      box(e, n, y - 0.25, yaw, run * 1.02, 0.25 + this.RISER * 0.5 + 0.03, hw * 2, k % 2 ? pal.edge : pal.step);
    }
    // ringhiere: montanti ogni ~1,3 m e due correnti, inclinate come la scala
    const pitch = Math.atan2(y0 - y1, this.S1 - this.S0);
    for (const side of [1, -1]) {
      const post = (s) => {
        const [e, n, y, te, tn] = this.at(edge, s), pe = e - tn * hw * side, pn = n + te * hw * side;
        if (Tiles.at(pe, pn) !== t) return null;
        return [pe, pn, y + this.RISER * 0.5, Math.atan2(tn, te)];
      };
      let prev = null;
      for (let s = this.S0 - 0.5; s <= this.S1 + 0.5; s += 1.3) {
        const P = post(s);
        if (P) box(P[0], P[1], P[2] - 0.05, P[3], 0.06, 0.95, 0.06, pal.iron);
        if (P && prev) {
          const de = P[0] - prev[0], dn = P[1] - prev[1], dy = P[2] - prev[2], len = Math.hypot(de, dn, dy);
          for (const h of [0.9, 0.5]) {
            const g = new THREE.BoxGeometry(len, 0.05, 0.05);
            g.rotateZ(Math.atan2(dy, Math.hypot(de, dn))).rotateY(Math.atan2(dn, de)).translate((P[0] + prev[0]) / 2, (P[2] + prev[2]) / 2 + h - 0.05, -(P[1] + prev[1]) / 2);
            tb.addGeometry(g, pal.iron);
          }
        }
        prev = P;
      }
    }
  },
};

const DirupoCattedrale = {
  TOP: -0.3,
  /** Il ciglio del salto, da ovest a est: la terrazza panoramica, la cappella, il fianco nord, le case a est. */
  CIGLIO: [[-80, 34.6], [-46, 36.6], [-31, 32.5], [-20, 31], [-10, 27.4], [-3, 21.8], [7, 20.7], [25, 20], [44, 19.6], [58, 23], [72, 30], [90, 41]],
  /** Profondità della conca (m sotto il ciglio) lungo l'est. */
  DEPTH: [[-96, 0], [-80, 25], [-44, 23], [30, 22], [50, 16], [70, 7], [92, 0]],
  /** Il giardino murato del palazzo della Cola Cola, sul terrapieno (contorno dalla vista dall'alto). */
  GIARDINO: [[-75, 11.5], [-40, 15.4], [-36, 22], [-35.5, 36], [-76, 34]],
  GIARDINO_Y: -10,
  depthAt(e) {
    const D = this.DEPTH;
    if (e <= D[0][0] || e >= D[D.length - 1][0]) return 0;
    let i = 0;
    while (e > D[i + 1][0]) i++;
    return lerp(D[i][1], D[i + 1][1], smoothstep(D[i][0], D[i + 1][0], e));
  },
  /** Quota della conca nel punto, oppure null se il punto non è nella conca (sul ciglio o a sud). */
  floor(e, n) {
    if (e < -96 || e > 100 || n < 15 || n > 90) return null;
    this.line ??= new Polyline2D(this.CIGLIO);
    const q = this.line.query(e, n);
    if (q.cross <= 0) return null;
    const H = this.depthAt(e) * (1 - smoothstep(62, 86, n));
    if (H <= 0) return null;
    const d = q.d;
    return { y: this.TOP - H * (0.64 * smoothstep(0, 4.5, d) + 0.36 * smoothstep(4.5, 20, d)), d, H };
  },
  /** Vicino al ciglio (entro 12 m): qui il raccordo delle vie col terreno è corto, se no riempie il dirupo. */
  vicino(e, n) {
    if (e < -84 || e > 94 || n < 10 || n > 60) return false;
    this.line ??= new Polyline2D(this.CIGLIO);
    return this.line.query(e, n).d < 12 && this.depthAt(e) > 4;
  },
  inGiardino(e, n, pad = 0) {
    if (e < -80 - pad || e > -32 + pad || n < 8 - pad || n > 40 + pad) return false;
    if (pad <= 0) return Plane.contains(this.GIARDINO, e, n);
    for (const [de, dn] of [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]]) if (Plane.contains(this.GIARDINO, e + de, n + dn)) return true;
    return false;
  },
  /**
   * Pendio a ovest e a nord del giardino della Cola Cola (lavoro-mappa, 08/12/2026, 8 quote su Google Earth 3D):
   * il vallone aperto scende subito fuori dal muraglione nord (-23 m a n=45, -27..-33 m a n=55..75) e precipita
   * verso il Torrente Gravina a ovest (-38 m a e=-83, -44 m a e=-89), eliminando la gobba artificiale a e=-85.
   */
  valloneOvest(e, n) {
    if (e < -108 || e > -24 || n < 24 || n > 126) return null;
    // a nord del giardino (n > 34) oppure subito a ovest del muraglione ovest (e < -76, n > 24)
    const wN = 1 - smoothstep(102, 124, n);
    const wE = 1 - smoothstep(-44, -24, e);
    const wS = e < -76 ? smoothstep(24, 38, n) : smoothstep(34, 43, n);
    const wW = smoothstep(-108, -94, e);
    const w = wS * wN * wE * wW;
    if (w <= 0.001) return null;
    const base = -21.5 - smoothstep(42, 66, n) * 9.5 + smoothstep(74, 110, n) * 5.5;
    const westSlope = Math.max(0, -56 - e) * 0.45;
    const target = Math.max(Ravine.locate(e, n).fy + 1, base - westSlope);
    return { y: target, w };
  },
  /** Corregge un campione del terreno disegnato a mano (lato città). */
  adjust(e, n, r) {
    if (r.side <= 0 || e < -108 || e > 100 || n < 8 || n > 126) return r;
    if (this.inGiardino(e, n)) return { y: this.GIARDINO_Y, zone: ZONE.SLOPE, rough: 0.12, side: 1 };
    let y = r.y, zone = r.zone, rough = r.rough;
    const f = this.floor(e, n);
    if (f && f.y < y) {
      y = f.y;
      zone = f.d < 5 && f.H > 8 ? ZONE.WALL : ZONE.SLOPE;
      rough = f.d < 5 ? 1.1 : 0.55;
    }
    const v = this.valloneOvest(e, n);
    if (v) {
      const yv = lerp(y, Math.min(y, v.y), v.w);
      if (yv < y) { y = yv; zone = ZONE.SLOPE; rough = 0.6; }
    }
    if (y === r.y) return r;
    return { y, zone, rough, side: 1 };
  },
};

/**
 * Blocco 4.6 (richiesta del committente, con la foto da drone di Street View, febbraio 2019): la sponda ovest del Ponte
 * Acquedotto. Il ponte arriva su uno slargo lastricato alla sua quota; la via (Via giudice Montea, tracciato OSM) sale
 * verso nord dentro una tagliata nella roccia fino al tornante, e torna verso sud sul pianoro, più alto di oltre 4 m,
 * di calcare bianco a lastre con chiazze d'erba. Qui il terreno disegnato a mano si alza e si incide; pareti, grotte,
 * muretti e torre li costruisce World.buildBridge.
 */
const SpondaOvest = {
  // blocco 6: impalcato a −12 (DTM −13,7 / −12,3 alle testate, Earth −11); in cima alla tagliata −7 (DTM −8,4 al tornante):
  // la rampa a piedi sale del 12 % come prima; il pianoro, più alto, resta quello del DTM (TOP alza solo i punti più bassi)
  END: [-74.6, 306.7], DECK: -12, TOP: -7,
  /** Il pianoro (contorno indicativo dalla foto, attorno al tracciato OSM). */
  PLAT: [[-69, 314], [-66, 352], [-100, 364], [-116, 332], [-110, 296], [-98, 291], [-88, 296], [-86, 299]],
  /** Lo slargo lastricato alla quota del ponte, oltre la testata. */
  LANDING: [[-73, 300.5], [-73.5, 313.5], [-79, 315], [-85, 311], [-86, 302], [-80, 298.5]],
  _ramp: null,
  /** La rampa della tagliata: il tratto di Via giudice Montea dalla testata al tornante, [[e, n, s]]. */
  ramp() {
    if (this._ramp) return this._ramp;
    let best = [];
    for (const row of GEO.edges) {
      const L = row[5], k = L.length - 2;
      for (const [i0, dir] of [[0, 2], [k, -2]]) {
        if (Math.hypot(L[i0] - this.END[0], L[i0 + 1] - this.END[1]) > 3) continue;
        const pts = [];
        for (let i = i0; i >= 0 && i <= k; i += dir) pts.push([L[i], L[i + 1]]);
        if (pts.length < 3 || pts[Math.min(3, pts.length - 1)][1] < this.END[1] + 2) continue;   // la via che va a nord
        let top = 0;
        pts.forEach((p, j) => { if (p[1] > pts[top][1]) top = j; });
        if (top > best.length) { best = pts.slice(0, top + 1); this._back = pts.slice(top); }
      }
    }
    let acc = 0;
    this._ramp = best.map((p, j) => { if (j) acc += Math.hypot(p[0] - best[j - 1][0], p[1] - best[j - 1][1]); return [p[0], p[1], acc]; });
    return this._ramp;
  },
  /** Distanza dalla rampa e quota della carreggiata in quel punto: { d, y, s, t } (t = frazione 0–1 della salita). */
  onRamp(e, n) {
    const R = this.ramp();
    let best = { d: Infinity, y: this.DECK, s: 0, t: 0 };
    if (R.length < 2) return best;
    const len = R[R.length - 1][2];
    for (let i = 0; i + 1 < R.length; i++) {
      const [ae, an, as] = R[i], [be, bn, bs] = R[i + 1], ve = be - ae, vn = bn - an, l2 = ve * ve + vn * vn || 1;
      const u = clamp(((e - ae) * ve + (n - an) * vn) / l2, 0, 1), d = Math.hypot(e - ae - ve * u, n - an - vn * u);
      if (d < best.d) { const sAt = lerp(as, bs, u), t = clamp(sAt / len, 0, 1); best = { d, s: sAt, t, y: lerp(this.DECK, this.TOP, t) }; }   // pendenza costante, entro il 18%
    }
    return best;
  },
  /** Peso del pianoro (1 dentro il contorno; sfuma in 44 m verso sud-ovest, dove la via scende, e in 10 m verso il ponte). */
  plateau(e, n) {
    if (e < -170 || e > -40 || n < 220 || n > 400) return 0;
    if (Plane.contains(this.PLAT, e, n)) return 1;
    let d = Infinity;
    for (let i = 0; i < this.PLAT.length; i++) {
      const [ae, an] = this.PLAT[i], [be, bn] = this.PLAT[(i + 1) % this.PLAT.length], ve = be - ae, vn = bn - an;
      const u = clamp(((e - ae) * ve + (n - an) * vn) / (ve * ve + vn * vn), 0, 1);
      d = Math.min(d, Math.hypot(e - ae - ve * u, n - an - vn * u));
    }
    return 1 - smoothstep(0, n < 292 && e < -88 ? 44 : 10, d);
  },
  /**
   * Pareti di roccia della tagliata e dello slargo (strati di calcarenite con le cenge e le bocche delle grotte alla base),
   * muretti a secco lungo la via sul pianoro e la torre sopra la Madonna della Stella (foto da drone; la torre non è in OSM:
   * posizione indicativa). Nel TriBuilder del ponte: nessuna draw call in più. Tutto fuori dalle carreggiate.
   */
  build(tb, network) {
    const rr = rng(4613), R = this.ramp();
    if (R.length < 2) return;
    const rock = ['#d8d2c4', '#cdc6b5', '#e2ddd1', '#c3bba8', '#d2cbb9'].map((c) => new THREE.Color(c));
    const caveCol = new THREE.Color('#3a332b'), dry = [new THREE.Color('#c4bba6'), new THREE.Color('#b8ae98')], cap = new THREE.Color('#ddd5c3');
    const free = (e, n, t) => { const r = network.closestSample(e, n, () => false); return !r || r.d > r.edge.width / 2 + t; };
    /** Una lastra lunga `len` lungo (te, tn), spessa `th`, da y0 a y1, centrata in (e, n). */
    const slab = (e, n, te, tn, len, th, y0, y1, col) => {
      const g = new THREE.BoxGeometry(len, y1 - y0, th).rotateY(Math.atan2(tn, te));
      g.translate(e, (y0 + y1) / 2, -n);
      tb.addGeometry(g, col);
    };
    /** Parete a strati con la faccia in (e, n) che guarda verso (oe, on), da `foot` a `top`. */
    const face = (e, n, te, tn, oe, on, len, foot, top, caves) => {
      if (top - foot < 0.9) return;
      let y = foot - 0.4, k = 0;
      while (y < top - 0.05) {
        const h = Math.min(top - y, 0.7 + rr() * 0.6), out = rr() * 0.3 * (k % 2 ? 1 : 0.4), th = 1.0;
        slab(e - oe * (th / 2 - out), n - on * (th / 2 - out), te, tn, len + 0.08, th, y, y + h, rock[Math.floor(rr() * rock.length)]);
        y += h; k++;
      }
      if (caves && top - foot > 2.6 && rr() < 0.18) {
        // la bocca di una grotta alla base: un rettangolo scuro con l'arco sopra, appena fuori dalla faccia
        const cw = 0.9 + rr() * 0.4, ch = 0.9;
        for (const g of [new THREE.BoxGeometry(cw, ch, 0.12), new THREE.CylinderGeometry(cw / 2, cw / 2, 0.12, 7, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, ch / 2, 0)]) {
          g.rotateY(Math.atan2(oe, -on));
          g.translate(e + oe * 0.36, foot + ch / 2 + 0.05, -(n + on * 0.36));
          tb.addGeometry(g, caveCol);
        }
      }
    };
    /** Un blocco di roccia: la sagoma (e, n) estrusa da y0 a y1, coi fianchi chiari e il pianoro sopra a lastre ed erba. */
    const block = (pts, y0, y1) => {
      if (pts.length < 3) return;
      const sh = new THREE.Shape(pts.map(([e, n]) => new THREE.Vector2(e, n)));
      const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);
      tb.addGeometry(g, rock[3]);
      const topG = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y1 + 0.03, 0);
      tb.addGeometry(topG, new THREE.Color('#d6d0c1'));
      // chiazze d'erba sul pianoro (foto da drone)
      const bb = Plane.bbox(pts);
      for (let k = 0; k < 14; k++) {
        const e = lerp(bb[0], bb[1], rr()), n = lerp(bb[2], bb[3], rr());
        if (!Plane.contains(pts, e, n)) continue;
        const tuft = new THREE.CircleGeometry(0.8 + rr() * 1.4, 6).rotateX(-Math.PI / 2).translate(e, y1 + 0.06, -n);
        tb.addGeometry(tuft, rr() < 0.5 ? new THREE.Color('#8a9654') : new THREE.Color('#77834a'));
      }
      this.roofs.push({ pts, top: y1 + 0.5, wall: y1 });
    };
    /** Il ritorno (o la rampa) spostato di lato di `off` metri: [[e, n]]. */
    const offset = (P, off) => P.map((p, i) => {
      const q = P[Math.min(i + 1, P.length - 1)], o = P[Math.max(i - 1, 0)], te = q[0] - o[0], tn = q[1] - o[1], l = Math.hypot(te, tn) || 1;
      return [p[0] + (tn / l) * off, p[1] - (te / l) * off];
    });
    const resample = (P, step) => {
      const out = [P[0]];
      for (let i = 0; i + 1 < P.length; i++) {
        const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]), k = Math.max(1, Math.round(l / step));
        for (let j = 1; j <= k; j++) out.push([lerp(P[i][0], P[i + 1][0], j / k), lerp(P[i][1], P[i + 1][1], j / k)]);
      }
      return out;
    };
    this.roofs = [];
    const len = R[R.length - 1][2], ramp = resample(R.filter(([, , sAt]) => sAt <= len).map(([e, n]) => [e, n]), 2);
    const rampS = (k) => { let acc = 0; for (let i = 1; i <= k; i++) acc += Math.hypot(ramp[i][0] - ramp[i - 1][0], ramp[i][1] - ramp[i - 1][1]); return acc; };
    const back = resample(this.returnPath().map(([e, n]) => [e, n]), 2);
    const top = this.TOP + 0.1, foot = this.DECK - 1.2;
    // da che parte della rampa sta il ritorno (a ovest): il segno del lato
    const mid = ramp[Math.floor(ramp.length / 2)], nx = ramp[Math.floor(ramp.length / 2) + 1];
    /** +1 se `to` sta a destra di P (nel verso di P), −1 se a sinistra: offset(P, d * lato) va verso `to`. */
    const lato = (P, to) => { const k = Math.floor(P.length / 2), [ae, an] = P[k], [be, bn] = P[Math.min(k + 1, P.length - 1)]; return Math.sign((bn - an) * (to[0] - ae) - (be - ae) * (to[1] - an)) || 1; };
    const sideW = lato(ramp, back[Math.floor(back.length / 2)]), sideB = lato(back, ramp[Math.floor(ramp.length / 2)]);
    const first = ramp.findIndex((p, k) => rampS(k) > 6), last = ramp.length - 3;
    // 1. il blocco tra la rampa e la via in alto (lato ovest), fino allo slargo
    const wRamp = offset(ramp, 2.4 * sideW).slice(first, last + 1);
    const wBack = offset(back, 2.3 * sideB).filter(([e, n]) => n > this.LANDING[5][1] + 1);
    const A = [...wRamp, ...wBack, [this.LANDING[4][0] - 0.6, this.LANDING[4][1]], [this.LANDING[3][0] - 0.6, this.LANDING[3][1] + 1.5]];
    block(A, foot, top);
    // 2. il blocco dall'altra parte della rampa, verso la gravina (la grande rupe a destra nella foto)
    const eRamp = offset(ramp, -2.4 * sideW).slice(first, last + 1), eOut = offset(ramp, -11 * sideW).slice(first, last + 1).reverse();
    const lowB = Math.min(foot - 2, ...eOut.map(([e, n]) => Terrain.heightAt(e, n) - 1.5));
    block([...eRamp, ...eOut], lowB, top);
    // il fianco esterno della rupe, verso la gravina: strati e grotte anche qui
    const outer = [...eOut].reverse();
    for (let k = 0; k + 1 < outer.length; k++) {
      const [ae, an] = outer[k], [be, bn] = outer[k + 1], l = Math.hypot(be - ae, bn - an);
      if (l < 0.05) continue;
      const te = (be - ae) / l, tn = (bn - an) / l, oe = -sideW * tn, on = sideW * te;
      const e = (ae + be) / 2 + oe * 0.02, n = (an + bn) / 2 + on * 0.02;
      if (!free(e, n, 0.6)) continue;
      face(e, n, te, tn, oe, on, l, Math.max(lowB, Terrain.heightAt(e + oe * 1.5, n + on * 1.5)), top, true);
    }
    // 3. le pareti a strati sui due fianchi della tagliata, con le grotte alla base
    for (let k = first; k < last; k++) {
      const [ae, an] = ramp[k], [be, bn] = ramp[k + 1], l = Math.hypot(be - ae, bn - an);
      if (l < 0.05) continue;
      const te = (be - ae) / l, tn = (bn - an) / l, sAt = rampS(k) + l / 2, f = lerp(this.DECK, this.TOP, clamp(sAt / len, 0, 1));
      for (const side of [-1, 1]) {
        const oe = tn * side, on = -te * side, e = (ae + be) / 2 - oe * 2.45, n = (an + bn) / 2 - on * 2.45;   // (oe, on) guarda verso la via
        if (!free(e, n, 0.6)) continue;
        face(e, n, te, tn, oe, on, l, f, top, true);
      }
    }
    // 3. i muretti a secco lungo la via sul pianoro, dal tornante verso la Madonna della Stella (foto da drone)
    const ret = this.returnPath();
    for (let i = 0; i + 1 < ret.length; i++) {
      const [ae, an] = ret[i], [be, bn] = ret[i + 1], l = Math.hypot(be - ae, bn - an);
      if (l < 0.05) continue;
      const te = (be - ae) / l, tn = (bn - an) / l;
      for (let u = 0.8; u < l; u += 1.6) {
        for (const side of [-1, 1]) {
          const e = ae + te * u + tn * side * 2.2, n = an + tn * u - te * side * 2.2;
          if (this.plateau(e, n) < 0.3 || !free(e, n, 0.35)) continue;
          const g = Terrain.heightAt(e, n);
          slab(e, n, te, tn, 1.62, 0.5, g - 0.3, g + 0.8 + rr() * 0.2, dry[Math.floor(rr() * 2)]);
        }
      }
    }
    // 4. la torre sopra la chiesa rupestre (campanile della Madonna della Stella nelle foto dal ponte; non in OSM)
    const [te0, tn0] = [-88.5, 284];
    if (free(te0, tn0, 2.6)) {
      const g = Terrain.heightAt(te0, tn0) - 0.4, st = new THREE.Color('#d9d0bc'), dk = new THREE.Color('#cfc5ae');
      slab(te0, tn0, 1, 0, 2.8, 2.8, g, g + 8.4, st);
      slab(te0, tn0, 1, 0, 3.1, 3.1, g + 8.4, g + 8.7, cap);
      for (const [dx, dn] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) slab(te0 + dx * 1.1, tn0 + dn * 1.1, 1, 0, 0.6, 0.6, g + 8.7, g + 10.6, dk);
      slab(te0, tn0, 1, 0, 3.0, 3.0, g + 10.6, g + 10.9, cap);
      const cone = new THREE.ConeGeometry(1.8, 1.2, 4).rotateY(Math.PI / 4);
      cone.translate(te0, g + 11.5, -tn0);
      tb.addGeometry(cone, dk);
      // le finestrelle ad arco sul fusto, scure
      for (const [oe, on] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const w = new THREE.BoxGeometry(0.5, 1.1, 0.1).rotateY(Math.atan2(oe, -on));
        w.translate(te0 + oe * 1.42, g + 5.6, -(tn0 + on * 1.42));
        tb.addGeometry(w, caveCol);
      }
    }
  },
  /** Il ritorno della via sul pianoro: dal tornante fino a dove la via lascia il pianoro. */
  returnPath() {
    if (this._ret) return this._ret;
    this.ramp();
    return (this._ret = this._back ?? []);
  },
  inLanding(e, n) { return e > -90 && e < -70 && n > 295 && n < 318 && Plane.contains(this.LANDING, e, n); },
  /** Quota del terreno disegnato a mano sulla sponda ovest, con il pianoro, lo slargo e la tagliata. */
  ground(e, n, y) {
    const w = this.plateau(e, n);
    if (w <= 0) return y;
    let out = lerp(y, Math.max(y, this.TOP), w);
    if (this.inLanding(e, n)) return this.DECK;
    const r = this.onRamp(e, n);
    if (r.d < 6) out = lerp(r.y, out, smoothstep(2.6, 4.4, r.d));
    // lo slargo: fuori dal contorno sale alla quota del pianoro in 2 m (lì le pareti di roccia)
    const L = this.LANDING;
    let dl = Infinity;
    for (let i = 0; i < L.length; i++) {
      const [ae, an] = L[i], [be, bn] = L[(i + 1) % L.length], ve = be - ae, vn = bn - an;
      const u = clamp(((e - ae) * ve + (n - an) * vn) / (ve * ve + vn * vn), 0, 1);
      dl = Math.min(dl, Math.hypot(e - ae - ve * u, n - an - vn * u));
    }
    if (dl < 3) out = lerp(this.DECK, out, smoothstep(0.4, 2.2, dl));
    return out;
  },
};

const Terrain = {
  /** Adattatore alle strade: impostato dopo la costruzione della rete. */
  conformer: null,

  /**
   * Peso del terreno disegnato a mano: 1 nel centro storico e nel canyon, 0 fuori, sfumato. Canyon a sud: oltre San Michele il
   * ciglio a mano tagliava dritto dove il canyon piega a ovest (un falso ciglio fino a 30 m sopra il DTM e un falso pianoro fin
   * oltre Via San Vito Vecchio); lì vale il DTM, e le due forme si raccordano in `sud.n` (fra `sud.e`, dove coincidono, resta la guida).
   * Lo stesso a nord del Ponte Acquedotto (14/12/2026: falso pianoro fino a 27 m troppo alto, Parco Robinson 15 m troppo basso): il raccordo
   * comincia sulla linea `nord` ([est, nord], oltre il ponte e la rampa della sponda ovest) e dura `bandNord` m.
   */
  procWeight(e, n) {
    const { proc: [a, b, c, d], sud, nord: [P, Q], bandNord } = CONFIG.terrain;
    const dx = Math.max(a - e, 0, e - b), dn = Math.max(c - n, 0, n - d);
    let w = dx === 0 && dn === 0 ? 1 : 1 - smoothstep(0, n < c ? CONFIG.terrain.bandSouth : CONFIG.terrain.band, Math.hypot(dx, dn));
    if (n > Q[1]) w *= 1 - smoothstep(0, bandNord, n - lerp(P[1], Q[1], clamp((e - P[0]) / (Q[0] - P[0]), 0, 1)));
    return n < sud.n[0] && e < sud.e[1] ? w * (1 - smoothstep(-sud.n[0], -sud.n[1], -n) * (1 - smoothstep(sud.e[0], sud.e[1], e))) : w;
  },

  /**
   * Geologia "pulita" in un punto, senza rumore né strade: il canyon e i rioni disegnati a
   * mano nel centro storico, le quote reali fuori, una sfumatura in mezzo.
   * @returns {{y:number, zone:number, rough:number, side:number}}
   */
  sample(e, n) {
    const w = this.procWeight(e, n);
    if (w >= 1) return this.sampleProc(e, n);
    const r = this.sampleReal(e, n);
    if (w <= 0) return r;
    const p = this.sampleProc(e, n);
    return { y: lerp(r.y, p.y, w), zone: w > 0.5 ? p.zone : r.zone, rough: lerp(r.rough, p.rough, w), side: p.side };
  },

  /** Quote reali; nel centro storico (b.ctr < 1) col letto del torrente inciso nella valle, nei due tratti della CTR l'alveo lo ritaglia Alveo. */
  sampleReal(e, n) {
    let y = Relief.at(e, n);
    const b = Ravine.bed(e, n);
    if (b.d < 60 && b.ctr < 1) y = lerp(b.d < 4 ? b.y : Math.min(y, b.y + (b.d - 4) * 0.7), y, b.ctr);
    if (b.d < 4) return { y, zone: ZONE.FLOOR, rough: lerp(0.4, 0.1, b.ctr), side: b.side };
    const m = Meninni.ground(e, n, y);              // blocco N4: il ripiano del Casino di Meninni e lo spazio piano dietro
    if (m) return { y: m.y, zone: ZONE.BANK, rough: 0.35 * (1 - m.w), side: 1 };
    return { y, zone: ZONE.BANK, rough: b.d < 60 ? lerp(0.35, 0.15, b.ctr) : 0.35, side: b.d < 60 ? b.side : 1 };
  },

  /** Il canyon e i rioni disegnati a mano, col dirupo dietro la Cattedrale (lavoro-mappa). */
  sampleProc(e, n) { return ScalinataMarconi.adjust(e, n, DirupoCattedrale.adjust(e, n, this.sampleProc0(e, n))); },

  /** Il canyon e i rioni disegnati a mano (fasi 2–3). */
  sampleProc0(e, n) {
    const L = Ravine.locate(e, n), F = L.fy;
    if (L.side > 0) {
      if (L.t >= 1 || (n > 130 && n < 305 && L.s > -4.5)) return { y: Guida.plateau(e, n, Math.max(0, L.s)), zone: ZONE.BANK, rough: 0.3, side: 1 };
      if (L.dR < 7) return { y: F, zone: ZONE.FLOOR, rough: 0.5, side: 1 };
      // Dove il rione scende molto, la falesia si abbassa: i gradoni restano sotto il ciglio.
      // Blocco N1: dove la guida abbassa il ciglio (a sud del Fondovito) tutto il profilo dei gradoni
      // scende con lui, e la falesia si accorcia: i salti dei gradoni restano quelli di prima.
      const rim0 = -rioneDrop(n, 0).drop, rim = Guida.plateau(e, n, 0);
      const top = Math.max(F + 6, Math.min(F + 18, rim0 - 6) - Math.max(0, rim0 - rim));
      // blocco 6: la posizione fra fondo e ciglio la dà il DTM (U, 0–1); senza DTM la distanza dal torrente come prima
      const U = Canyon.u(e, n, F, rim, null), uT = U === null ? 0.32 : (top - F) / (rim - F);
      const tt = U ?? L.t, u0 = U === null ? 0.07 : 0;
      if (tt < uT) {                                       // falesia sul torrente
        const u = (tt - u0) / (uT - u0);
        return { y: F + (top - F) * terrace(u, 2), zone: ZONE.WALL, rough: 1.3, side: 1 };
      }
      const u = (tt - uT) / (1 - uT);                      // gradoni dei rioni, fino alla quota del ciglio
      return { y: top + (rim - top) * terrace(u, 5), zone: ZONE.SLOPE, rough: 0.55, side: 1 };
    }
    // Sponda di Botromagno. Blocco 6 (passi 4 e 5): con il DTM l'altopiano è la quota vera, prolungata piatta per 10 m oltre
    // il ciglio (il DTM a 8 m vicino al ciglio prende dentro il canyon: così il ciglio resta un taglio verticale); la parete
    // sale a tre salti fino a 5 m sotto il ciglio, poi il ripiano. Senza DTM il profilo disegnato di prima.
    const W = Canyon.ok ? this.westTop(e, n, L) : null;
    if (L.t >= 1) {                                        // altopiano verso Botromagno
      const hill = 14 * Math.exp(-((e + 380) ** 2 + (n + 200) ** 2) / 200 ** 2);
      const y0 = W ?? -3 + 10 * smoothstep(0, 280, L.s) + hill, y1 = SpondaOvest.ground(e, n, y0);   // blocco 4.6
      return { y: y1, zone: ZONE.BANK, rough: y1 !== y0 ? 0.12 : 0.45, side: -1 };
    }
    if (L.dR < 7) return { y: F, zone: ZONE.FLOOR, rough: 0.5, side: -1 };
    if (n > 295 && n < 320 && L.s > -11) { const y1 = SpondaOvest.ground(e, n, SpondaOvest.DECK); return { y: y1, zone: ZONE.SLOPE, rough: 0.12, side: -1 }; } // testata ovest Ponte Acquedotto
    const R = W ?? -3, Uw = Canyon.u(e, n, F, R, null), uW = Uw === null ? 0.8 : (R - 5 - F) / (R - F);
    if ((Uw ?? L.t) < uW) {                                // parete ripida a tre salti
      const u = Uw === null ? (L.t - 0.1) / 0.7 : Uw / uW;
      return { y: F + (R - 5 - F) * terrace(u, 3), zone: ZONE.WALL, rough: 1.4, side: -1 };
    }
    { const y0 = R - 5 + 5 * (Uw === null ? smoothstep(0.8, 1, L.t) : smoothstep(uW, 1, Uw)), y1 = SpondaOvest.ground(e, n, y0); return { y: y1, zone: ZONE.SLOPE, rough: y1 !== y0 ? 0.15 : 0.5, side: -1 }; }
  },

  /**
   * Blocco 6: quota dell'altopiano di Botromagno dal DTM nel punto, o (entro 10 m dal ciglio, e dentro il canyon) quella del
   * DTM 10 m oltre il ciglio lungo la direzione torrente → ciglio: è la quota a cui sta il ciglio ovest.
   */
  westTop(e, n, L) {
    if (L.t >= 1 && L.s >= 10) return Canyon.at(e, n);
    const de = L.re - L.qe, dn = L.rn - L.qn, l = Math.hypot(de, dn) || 1;
    return Canyon.at(L.re + de / l * 10, L.rn + dn / l * 10);
  },

  /** Quota liscia usata per le strade. */
  roadHeight(e, n) { return this.sample(e, n).y; },

  /** Quota finale (con rumore, strade e correzioni della maglia lungo le vie): coincide con i vertici della mesh. */
  finalize(s, e, n) {
    const y = s.y + s.rough * fbm(e * 0.045, n * 0.045);
    return (this.conformer ? this.conformer.apply(e, n, y) : y) + MeshFit.at(e, n);
  },

  /** Quota del terreno visibile nel punto (e, n). */
  heightAt(e, n) { return this.finalize(this.sample(e, n), e, n); },
};

/** Rione o quartiere di un punto, per la targa stradale. */
function districtAt(e, n) {
  if (DATA.tipoZolla(e, n) === 'bosco') return forestAmount(e, n) > 0.3 ? 'Bosco Difesa Grande' : 'Verso il Bosco Difesa Grande';   // blocchi F e L
  if (Terrain.procWeight(e, n) < 0.5) return 'Gravina in Puglia';
  const L = Ravine.locate(e, n);
  if (L.side < 0) return 'Madonna della Stella · Botromagno';
  if (L.t < 1) return n > 40 ? 'Rione Piaggio' : 'Rione Fondovito';
  const R = rioneDrop(n, L.s);
  if (R.drop > 2) return R.name;
  return e > -60 && e < 340 && n > -160 && n < 340 ? 'Centro storico' : 'Gravina in Puglia';
}

export { DirupoCattedrale, GOLA, Gola, Guida, PENDIO, Ravine, Relief, RoadConformer, ScalinataMarconi, SpondaOvest, Terrain, ZONE, districtAt, rioneDrop };
