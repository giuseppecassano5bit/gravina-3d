// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, TAU } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Tiles } from '../riquadri.js';
import { Capotenda } from './capotenda.js';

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

export { Sportland };
