// Sezione 10 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import { Plane, TAU } from '../util.js';
import { DATA, GEO, LANDMARKS } from '../dati.js';
import { Relief } from '../terreno.js';
import { World } from '../mondo.js';
import { Volo } from '../mezzi/volo.js';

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
    const add = this._add = (list, item, bb) => {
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

  /** Edifici arrivati dopo (zolle a richiesta). */
  aggiungi(edifici) {
    for (const b of edifici) {
      const v = { pts: b.rings[0], kind: b.kind === 7 ? 2 : b.kind, bb: Plane.bbox(b.rings[0]), area: Math.abs(Plane.signedArea(b.rings[0])) };
      this._add('b', this.buildings.push(v) - 1, v.bb);
    }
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
      ctx.fillStyle = b.kind === 1 || b.kind === 2 ? '#b0613a' : b.kind === 6 || b.kind === 3 || b.kind === 7 || b.kind === 14 || b.kind === 15 ? '#cfc4b2' : '#d6c092';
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

export { MiniMap };
