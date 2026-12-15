// Fiera, stazione e dintorni (15/12/2026): spiazzi e tetti letti sulle viste di Google Earth del committente (06/06/2024).
import * as THREE from 'three';
import { Plane } from './util.js';

/**
 * Le quattro viste hanno la camera nell'indirizzo: proiettando lì le sagome OSM combaciano a meno di un metro, quindi gli angoli presi
 * sulla foto sono buoni in pianta (circa 1–2 m). INDICATIVI: altezza del capannone nuovo, file dei pannelli, confini degli spiazzi.
 * Niente mesh proprie: gli spiazzi sono il terreno stesso, tagliato sul contorno; i tetti stanno nella mesh del riquadro.
 */
const Stazione = {
  SPIAZZI: [
    { c: '#e3dac3', p: [[-167, 1042], [-188, 954], [-226, 836], [-266, 860], [-246, 962], [-225, 1047]] },        // piazzale sterrato a ovest dello Stadio
    { c: '#8d8c8a', p: [[148.5, 1058.9], [130.1, 1021], [183.6, 998.4], [219.1, 984.1], [225.1, 1021.8]] },       // parcheggio a nord del fabbricato a corte
    { c: '#8d8c8a', p: [[144.3, 965.2], [142.4, 940.7], [119.2, 943], [106.9, 954.3], [115.6, 969.5]] },          // parcheggio a sud
    { c: '#ddd0b3', p: [[128, 1062], [101.8, 1059], [90.6, 1017.8], [85.8, 994.7], [91.1, 975.9], [103.3, 965], [130, 1020.5]] },   // cantiere del palazzo bianco
    // Parco Grottesolagne: campo in terra (angoli della CTR, 1,5 m oltre le righe), vialetti e prato attorno (Earth, vista dall'alto)
    { c: '#d8cfb6', p: [[547.2, 1168.5], [611.8, 1152.8], [637.2, 1258.9], [572, 1274.5]] },
    { c: '#d3c8ac', p: [[552.4, 1219], [555.2, 1224.4], [566.9, 1274.2], [569.6, 1279.2], [576.6, 1281.2], [638, 1265], [641, 1260.4], [628.9, 1212], [631.5, 1209.5], [634, 1212.5], [643.8, 1261.2], [640, 1267.6], [576.4, 1284.2], [567.6, 1281.4], [564.4, 1273.6], [552.9, 1225.4], [549.6, 1220.6]] },
    { c: '#d3c8ac', p: [[612.4, 1188.6], [638.6, 1186.6], [639.2, 1189.2], [613, 1191.2]] },
    { c: '#6f8a4a', p: [[589.5, 1283], [594.7, 1287.5], [617.1, 1295.8], [632.4, 1291.3], [630.5, 1271.5]] },
  ],
  /** Edifici riconoscibili dalle foto: [muri, tetto]. */
  TINTE: { 'Palazzo bianco': ['#f1efe9', '#dcdad5'], 'Fabbricato a corte': ['#eee3cb', '#9d9a97'], 'Capannone della Fiera': ['#ece7da', '#a7a499'] },

  /** [muri, tetto] dell'edificio, o undefined. Il capannone a sud del campo di Grottesolagne non ha nome: si riconosce dal posto. */
  tinta(b) {
    if (b.kind === 6 && Math.hypot(b.c[0] - 677.5, b.c[1] - 1173.6) < 4) return ['#d9d4c8', '#565b70'];
    return this.TINTE[b.name];
  },

  init() {
    for (const s of this.SPIAZZI) {
      if (Plane.signedArea(s.p) < 0) s.p.reverse();
      s.bb = Plane.bbox(s.p); s.col = new THREE.Color(s.c);
      s.conv = this._convessi(s.p);
    }
    this.ok = true;
  },
  /** Il contorno in triangoli: il taglio lavora solo con pezzi convessi. */
  _convessi(p) {
    return THREE.ShapeUtils.triangulateShape(p.map(([e, n]) => new THREE.Vector2(e, n)), []).map((f) => {
      const q = f.map((i) => p[i]);
      return Plane.signedArea(q) < 0 ? q.reverse() : q;
    });
  },
  /** Vero se il riquadro tocca uno spiazzo. */
  tocca(t) {
    if (!this.ok) this.init();
    return this.SPIAZZI.some(({ bb }) => t.e1 > bb[0] && t.e0 < bb[1] && t.n1 > bb[2] && t.n0 < bb[3]);
  },
  /** Colore dello spiazzo in (e, n), o null. */
  suolo(e, n) {
    if (!this.ok) this.init();
    for (const { bb, p, col } of this.SPIAZZI) if (e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3] && Plane.contains(p, e, n)) return col;
    return null;
  },
  /** Triangolo del terreno diviso sui contorni degli spiazzi: pezzi (triangoli) sullo stesso piano, o null se non li tocca. */
  taglia(A, B, D) {
    let pezzi = [[A, B, D]], tagliato = false;
    const e0 = Math.min(A[0], B[0], D[0]), e1 = Math.max(A[0], B[0], D[0]), n0 = -Math.max(A[2], B[2], D[2]), n1 = -Math.min(A[2], B[2], D[2]);
    for (const { bb, conv } of this.SPIAZZI) {
      if (e1 < bb[0] || e0 > bb[1] || n1 < bb[2] || n0 > bb[3]) continue;
      for (const q of conv) {
        const fuori = [];
        for (const P of pezzi) {
          let dentro = P;
          const resti = [];
          for (let i = 0; i < 3 && dentro.length > 2; i++) {
            const a = q[i], b = q[(i + 1) % 3], f = (v) => (b[0] - a[0]) * (-v[2] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]);
            const [si, no] = this._dividi(dentro, f);
            if (no.length > 2) resti.push(no);
            dentro = si;
          }
          if (dentro.length < 3) fuori.push(P);
          else { if (resti.length) tagliato = true; fuori.push(dentro, ...resti); }
        }
        pezzi = fuori;
      }
    }
    if (!tagliato) return null;
    const out = [];
    for (const P of pezzi) for (let k = 1; k + 1 < P.length; k++) {
      const [a, b, c] = [P[0], P[k], P[k + 1]];
      if (Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) > 0.02) out.push([a, b, c]);
    }
    return out;
  },
  _dividi(P, f) {
    const si = [], no = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], x = f(a), y = f(b);
      if (x >= 0) si.push(a);
      if (x <= 0) no.push(a);
      if (x * y < 0) { const k = x / (x - y), m = [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * k); si.push(m); no.push(m); }
    }
    return [si, no];
  },

  /** Cornice in cotto e pannelli sul fabbricato a corte; nervature sul capannone (solo da vicino). */
  tetto(tb, b, far) {
    if (far) return;
    const r = Plane.orientedRect(b.rings[0]), c = this._c ??= new THREE.Color();
    const u = r.hl >= r.hw ? r.u : r.v, v = r.hl >= r.hw ? r.v : r.u, L = Math.max(r.hl, r.hw), W = Math.min(r.hl, r.hw);
    const V = (s, d, y) => [r.c[0] + u[0] * s + v[0] * d, y, -(r.c[1] + u[1] * s + v[1] * d)];
    const lastra = (s0, s1, d0, d1, y0, y1, col) => tb.quad(V(s0, d0, y0), V(s1, d0, y0), V(s1, d1, y1), V(s0, d1, y1), c.set(col), null, [0, 1, 0]);
    if (b.name === 'Fabbricato a corte') {
      const ring = b.rings[0], ccw = Plane.signedArea(ring) > 0;
      ring.forEach((P, i) => {
        const Q = ring[(i + 1) % ring.length], l = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, s = ccw ? 1 : -1, o = [((Q[1] - P[1]) / l) * s, (-(Q[0] - P[0]) / l) * s], k = 0.08;
        const X = (p, y) => [p[0] + o[0] * k, y, -(p[1] + o[1] * k)];
        tb.quad(X(P, b.top - 1.1), X(Q, b.top - 1.1), X(Q, b.top - 0.2), X(P, b.top - 0.2), c.set('#b0583f'), null, [o[0], 0, -o[1]]);
      });
      for (let k = 0; k < 8; k++) {                      // file di pannelli attorno al vuoto della corte
        const d0 = -W + 2 + (k * (2 * W - 4)) / 8, d1 = d0 + ((2 * W - 4) / 8) * 0.72, mezzo = Math.abs((d0 + d1) / 2) < 5.5;
        for (const [s0, s1] of mezzo ? [[-L + 2, -15], [15, L - 2]] : [[-L + 2, L - 2]]) lastra(s0, s1, d0, d1, b.top + 0.25, b.top + 0.6, '#26304a');
      }
    } else if (b.name === 'Capannone della Fiera' || b.kind === 10) {
      // tetto a campate: sul capannone grigio le nervature scure corrono per il lato lungo, sui padiglioni bianchi per quello corto
      const C = b.name === 'Capannone della Fiera', lato = C ? W : L, n = Math.round((2 * lato) / (C ? 4.5 : 6)), y = b.top + 0.08;
      for (let k = 0; k < n; k++) {
        const s = -lato + (k + 0.5) * ((2 * lato) / n), m = C ? 0.7 : 1.1;
        if (C) lastra(-L + 0.4, L - 0.4, s - m, s + m, y, y, '#6f6d66'); else lastra(s - m, s + m, -W + 0.4, W - 0.4, y, y, '#8f9190');
      }
    }
  },
};

export { Stazione };
