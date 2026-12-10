// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { Plane, TAU, lerp } from '../util.js';
import { Terrain } from '../terreno.js';
import { Stadio, Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiSport = {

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
};

export { metodiSport };
