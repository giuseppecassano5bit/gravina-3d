// Le cave di tufo a sud del cimitero (14/12/2026): le pareti tagliate, lungo le linee della CTR, con bordo e fondo dal DTM (GEO.cave).
import * as THREE from 'three';
import { Plane, clamp, hash2, lerp, smoothstep } from './util.js';
import { DATA, GEO } from './dati.js';

/**
 * Il DTM a 8 m sfuma il salto di una parete su 20–30 m. Qui la quota è a due valori: a destra di ogni linea il bordo, a sinistra il
 * fondo, piani fino al piede e raccordati al DTM in BORDO e FONDO metri (`quota`, chiamata da Relief.at); dove la larghezza è minore c'è
 * un altro muro di fronte e in mezzo un ripiano in piano (i doppi gradoni, il setto fra due fosse). I triangoli del terreno che la linea attraversa si
 * dividono lungo la linea (`taglia`, chiamata da Tiles._terrain, da vicino e da lontano) e fra i due bordi sta la parete, verticale.
 * Tutto nella mesh dei riquadri: si scarica e si rifà con loro. Ai capi di una linea il salto si chiude in CAPO metri.
 */
const BORDO = 14, FONDO = 22, CAPO = 8, CELLA = 24;

const Cave = {
  pareti: [], griglia: new Map(), bb: null,

  init() {
    this.pareti = (GEO.cave ?? []).map((flat) => {
      const V = [];
      let s = 0;
      for (let i = 0; i < flat.length; i += 6) {
        const p = { e: flat[i], n: flat[i + 1], alto: flat[i + 2], basso: flat[i + 3], wa: flat[i + 4], wb: flat[i + 5] }, q = V[V.length - 1];
        if (q) s += Math.hypot(p.e - q.e, p.n - q.n);
        p.s = s;
        V.push(p);
      }
      const S = V.slice(0, -1).map((a, i) => { const b = V[i + 1], l = Math.hypot(b.e - a.e, b.n - a.n); return { a, b, l, i, ue: (b.e - a.e) / l, un: (b.n - a.n) / l }; });
      for (const g of S) g.V = V, g.S = S, g.L = s;
      return S;
    });
    const bb = [Infinity, -Infinity, Infinity, -Infinity], r = FONDO + 1;
    for (const S of this.pareti) for (const g of S) {
      const e0 = Math.min(g.a.e, g.b.e) - r, e1 = Math.max(g.a.e, g.b.e) + r, n0 = Math.min(g.a.n, g.b.n) - r, n1 = Math.max(g.a.n, g.b.n) + r;
      bb[0] = Math.min(bb[0], e0); bb[1] = Math.max(bb[1], e1); bb[2] = Math.min(bb[2], n0); bb[3] = Math.max(bb[3], n1);
      for (let i = Math.floor(e0 / CELLA); i <= Math.floor(e1 / CELLA); i++) for (let j = Math.floor(n0 / CELLA); j <= Math.floor(n1 / CELLA); j++) {
        const k = i * 4096 + j;
        (this.griglia.get(k) ?? this.griglia.set(k, []).get(k)).push(g);
      }
    }
    this.bb = bb;
  },

  /** I tratti di parete vicini al punto, o null. */
  _presso(e, n) {
    const b = this.bb;
    if (!b || e < b[0] || e > b[1] || n < b[2] || n > b[3]) return null;
    return this.griglia.get(Math.floor(e / CELLA) * 4096 + Math.floor(n / CELLA)) ?? null;
  },

  /** Il punto della parete più vicino: { g, t, d, sin: dalla parte del fondo }, o null. Sui vertici decide la normale media dei due tratti. */
  vicina(e, n) {
    const L = this._presso(e, n);
    if (!L) return null;
    let best = Infinity, g = null, t = 0;
    for (const x of L) {
      const k = clamp(((e - x.a.e) * x.ue + (n - x.a.n) * x.un) / x.l, 0, 1), d = (e - x.a.e - x.ue * x.l * k) ** 2 + (n - x.a.n - x.un * x.l * k) ** 2;
      if (d < best) { best = d; g = x; t = k; }
    }
    let ue = g.ue, un = g.un;
    const altro = t <= 0 ? g.S[g.i - 1] : t >= 1 ? g.S[g.i + 1] : null;
    if (altro) { ue += altro.ue; un += altro.un; }
    const de = e - lerp(g.a.e, g.b.e, t), dn = n - lerp(g.a.n, g.b.n, t);
    return { g, t, d: Math.sqrt(best), sin: ue * dn - un * de > 0, de, dn };
  },

  /** I punti stanno ai due lati di una parete vicina? */
  aCavallo(P) {
    if (!this._presso(...P[0])) return false;
    const L = P.map((p) => this.vicina(...p));
    return L.some((v) => v && v.d < 12 && L.some((w) => w && w.d < 12 && w.sin !== v.sin));
  },

  /** Quota del terreno nel punto: `grezza(e, n)` è quella del DTM. */
  quota(e, n, grezza) {
    const y = grezza(e, n);
    if (!this._presso(e, n)) return y;
    const v = this.vicina(e, n), W = v.sin ? FONDO : BORDO, piano = (v.sin ? v.g.a.wb : v.g.a.wa) < W;
    if (v.d >= W) return y;
    const { g, t, d } = v, s = lerp(g.a.s, g.b.s, t), capo = smoothstep(0, CAPO, Math.min(s, g.L - s));
    if (capo <= 0) return y;
    const orlo = v.sin ? lerp(g.a.basso, g.b.basso, t) : lerp(g.a.alto, g.b.alto, t);
    // la rampa del DTM non si legge: si va a prendere la sua quota W metri dentro, dove è già in piano
    const f = d > 0.01 ? W / d : 0, q = piano ? orlo : lerp(orlo, f ? grezza(e + v.de * (f - 1), n + v.dn * (f - 1)) : y, d / W);
    return lerp(y, q, capo);
  },

  /** Le pareti che toccano il riquadro t (per saltare in fretta gli altri). */
  tocca(t) { const b = this.bb; return !!b && this.pareti.some((S) => S.some(({ a, b: c }) => Math.max(a.e, c.e) > t.e0 - 1 && Math.min(a.e, c.e) < t.e1 + 1 && Math.max(a.n, c.n) > t.n0 - 1 && Math.min(a.n, c.n) < t.n1 + 1)); },

  /** Le due quote della parete (bordo e fondo) nel punto di un tratto: un dito di qua e di là dalla linea, così sono quelle della maglia. */
  _due(g, t, H) {
    const altro = t <= 1e-6 ? g.S[g.i - 1] : t >= 1 - 1e-6 ? g.S[g.i + 1] : null, e = lerp(g.a.e, g.b.e, t), n = lerp(g.a.n, g.b.n, t);
    let ue = g.ue + (altro?.ue ?? 0), un = g.un + (altro?.un ?? 0);
    const l = Math.hypot(ue, un) || 1, o = 0.02 / l;
    ue *= o; un *= o;
    const basso = H(e - un, n + ue), alto = H(e + un, n - ue);
    return { e, n, alto: Math.max(alto, basso), basso: Math.min(alto, basso) };
  },

  /** I pezzi di parete dentro il triangolo convesso P ([est, nord] antiorario): liste di punti { e, n, alto, basso, orlo }. */
  _percorsi(P, H) {
    const x0 = Math.min(P[0][0], P[1][0], P[2][0]), x1 = Math.max(P[0][0], P[1][0], P[2][0]), y0 = Math.min(P[0][1], P[1][1], P[2][1]), y1 = Math.max(P[0][1], P[1][1], P[2][1]);
    const out = [];
    for (const S of this.pareti) {
      let corrente = null;
      for (const g of S) {
        const { a, b } = g;
        if (Math.max(a.e, b.e) < x0 || Math.min(a.e, b.e) > x1 || Math.max(a.n, b.n) < y0 || Math.min(a.n, b.n) > y1) { corrente = null; continue; }
        let t0 = 0, t1 = 1;
        for (let k = 0; k < 3 && t0 < t1; k++) {
          const A = P[k], B = P[(k + 1) % 3], f = (e, n) => (B[0] - A[0]) * (n - A[1]) - (B[1] - A[1]) * (e - A[0]), fa = f(a.e, a.n), fb = f(b.e, b.n);
          if (fa < 0 && fb < 0) { t1 = -1; break; }
          if (fa < 0) t0 = Math.max(t0, fa / (fa - fb)); else if (fb < 0) t1 = Math.min(t1, fa / (fa - fb));
        }
        if (t1 - t0 < 1e-6) { corrente = null; continue; }
        if (!corrente || t0 > 0) out.push(corrente = [{ ...this._due(g, t0, H), orlo: t0 > 0 }]);
        corrente.push({ ...this._due(g, t1, H), orlo: t1 < 1 });
        if (t1 < 1) corrente = null;
      }
    }
    return out.filter((r) => r.reduce((l, p, i) => l + (i ? Math.hypot(p.e - r[i - 1].e, p.n - r[i - 1].n) : 0), 0) > 0.01);
  },

  /**
   * Divide il triangolo A, B, D (vertici [x, y, z]) lungo le pareti: null se non ne tocca, se no { pezzi: triangoli, pareti: quadrilateri
   * [alto, alto, basso, basso, verso il vuoto], ritti: i triangoli in piedi col loro verso }. `H` è la quota della maglia.
   */
  taglia(A, B, D, H) {
    let V = [A, B, D].map((v) => ({ e: v[0], n: -v[2], y: v[1] }));
    const b = this.bb;
    if (!b || Math.max(A[0], B[0], D[0]) < b[0] || Math.min(A[0], B[0], D[0]) > b[1] || Math.max(V[0].n, V[1].n, V[2].n) < b[2] || Math.min(V[0].n, V[1].n, V[2].n) > b[3]) return null;
    if (Plane.signedArea(V.map((v) => [v.e, v.n])) < 0) V = [V[0], V[2], V[1]];
    const R = this._percorsi(V.map((v) => [v.e, v.n]), H);
    if (!R.length) return null;
    // una parete che finisce dentro il triangolo prosegue, a salto zero, fino al lato di fronte: lì la quota è quella del lato
    const orlo = (p, q) => {
      const de = p.e - q.e, dn = p.n - q.n;
      let best = Infinity, out = null;
      V.forEach((a, k) => {
        const b = V[(k + 1) % 3], le = b.e - a.e, ln = b.n - a.n, det = de * ln - dn * le;
        if (Math.abs(det) < 1e-9) return;
        const t = ((a.e - p.e) * ln - (a.n - p.n) * le) / det, u = ((a.e - p.e) * dn - (a.n - p.n) * de) / det;
        if (t > 0 && t < best && u >= 0 && u <= 1) { best = t; const y = lerp(a.y, b.y, u); out = { e: lerp(a.e, b.e, u), n: lerp(a.n, b.n, u), alto: y, basso: y, orlo: true }; }
      });
      return out;
    };
    for (const r of R) {
      const fine = r.length - 1, a = !r[0].orlo && orlo(r[0], r[1]), b = !r[fine].orlo && orlo(r[fine], r[fine - 1]);
      if (a) r.unshift(a);
      if (b) r.push(b);
    }
    let poli = [V];
    const pareti = [];
    const lato = (poly, p) => poly.findIndex((a, i) => {
      const c = poly[(i + 1) % poly.length], l = Math.hypot(c.e - a.e, c.n - a.n);
      if (l < 1e-6) return false;
      const u = ((p.e - a.e) * (c.e - a.e) + (p.n - a.n) * (c.n - a.n)) / l, d = Math.abs((c.e - a.e) * (p.n - a.n) - (c.n - a.n) * (p.e - a.e)) / l;
      return d < 2e-3 && u > -2e-3 && u < l + 2e-3;
    });
    const su = (p) => ({ e: p.e, n: p.n, y: p.alto }), giu = (p) => ({ e: p.e, n: p.n, y: p.basso });
    for (const r of R) {
      const p = r[0], q = r[r.length - 1], next = [];
      let fatto = false;
      for (const poly of poli) {
        const i = fatto ? -1 : lato(poly, p), j = fatto ? -1 : lato(poly, q);       // i due orli devono stare sullo stesso poligono
        if (i < 0 || j < 0) { next.push(poly); continue; }
        fatto = true;
        const m = poly.length, giro = (da, a) => {        // i vertici del poligono dopo il lato `da` fino all'inizio del lato `a`
          const o = [];
          for (let k = (da + 1) % m, c = 0; c < m; k = (k + 1) % m, c++) { o.push(poly[k]); if (k === a) break; }
          return o;
        };
        const lungo = (k, x) => Math.hypot(x.e - poly[k].e, x.n - poly[k].n);
        const stesso = i === j, dopo = stesso && lungo(i, q) > lungo(i, p);             // tutti e due sullo stesso lato: un morso
        next.push([...r.map(giu), ...(stesso && !dopo ? [] : giro(j, i))]);
        next.push([...[...r].reverse().map(su), ...(stesso && dopo ? [] : giro(i, j))]);
      }
      poli = next;
      for (let k = 0; k + 1 < r.length; k++) {
        const a = r[k], c = r[k + 1];
        if (a.alto - a.basso < 0.02 && c.alto - c.basso < 0.02) continue;
        pareti.push([[a.e, a.alto, -a.n], [c.e, c.alto, -c.n], [c.e, c.basso, -c.n], [a.e, a.basso, -a.n], [-(c.n - a.n), 0, -(c.e - a.e)]]);
      }
    }
    const pezzi = [], ritti = [];
    for (const poly of poli) {
      const P = poly.filter((v, i) => { const w = poly[(i + 1) % poly.length]; return Math.abs(v.e - w.e) > 1e-5 || Math.abs(v.n - w.n) > 1e-5 || Math.abs(v.y - w.y) > 0.02; });
      // i vertici della parete in fila con quelli accanto: il triangolatore li salta e, se la quota non è in linea, resterebbe una
      // fessura sottile. Si tolgono qui, e al loro posto c'è il triangolo in piedi che la chiude
      for (let i = 0; i < P.length && P.length > 3;) {
        const a = P[(i + P.length - 1) % P.length], v = P[i], w = P[(i + 1) % P.length], x = v.e - a.e, y = v.n - a.n, p = w.e - v.e, q = w.n - v.n;
        if (Math.abs(x * q - y * p) > 2e-3 || x * p + y * q <= 0) { i++; continue; }
        const t = Math.hypot(x, y) / (Math.hypot(x, y) + Math.hypot(p, q));
        const su = v.y - lerp(a.y, w.y, t);
        if (Math.abs(su) > 4e-3) ritti.push([...[a, v, w].map((k) => [k.e, k.y, -k.n]), [-(w.n - a.n) * Math.sign(su), 0, -(w.e - a.e) * Math.sign(su)]]);   // guarda verso la parte più bassa
        P.splice(i, 1);
        if (i) i--;
      }
      if (P.length < 3) continue;
      const tri = P.length === 3 ? [[0, 1, 2]] : THREE.ShapeUtils.triangulateShape(P.map((v) => new THREE.Vector2(v.e, v.n)), []);
      for (const [i, j, k] of tri) pezzi.push([P[i], P[j], P[k]].map((v) => [v.e, v.y, -v.n]));
    }
    return { pezzi, pareti, ritti };
  },

  /** Le rotture del lato P–Q ([x, y, z]) sul bordo della zolla: [P, …(alto/basso)…, Q] a coppie di punti, per il fianco. */
  lungoBordo(P, Q, H) {
    const X = [];
    for (const S of this.pareti) for (const g of S) {
      const { a, b } = g, f = (e, n) => (Q[0] - P[0]) * (n + P[2]) - (-Q[2] + P[2]) * (e - P[0]), fa = f(a.e, a.n), fb = f(b.e, b.n);
      if ((fa < 0) === (fb < 0)) continue;
      const t = fa / (fa - fb), e = lerp(a.e, b.e, t), n = lerp(a.n, b.n, t), L = (Q[0] - P[0]) ** 2 + (Q[2] - P[2]) ** 2, u = ((e - P[0]) * (Q[0] - P[0]) + (-n - P[2]) * (Q[2] - P[2])) / L;
      if (u > 0 && u < 1) X.push({ u, p: this._due(g, t, H), prima: fa < 0 });      // `prima`: venendo da P si sta dalla parte di…
    }
    if (!X.length) return null;
    X.sort((a, b) => a.u - b.u);
    const out = [];
    let da = P;
    for (const { p, prima } of X) {
      const alto = [p.e, p.alto, -p.n], basso = [p.e, p.basso, -p.n];
      // la linea va da destra a sinistra di P→Q (fa < 0): il fondo (a sinistra della linea) resta dalla parte di P
      out.push([da, prima ? basso : alto]);
      da = prima ? alto : basso;
    }
    out.push([da, Q]);
    return out;
  },

  /** Colore di un pezzo di parete: tufo vivo, a toni caldi; gli strati del taglio li disegna lo shader (tipo PARETE). */
  colore(c, e, n) {
    const T = this._toni ??= ['#e3cfa0', '#d9c293', '#ead9b2', '#cfb98c'].map((x) => new THREE.Color(x)), h = hash2(Math.round(e / 14), Math.round(n / 14));
    return c.copy(T[Math.floor(h * 3.99)]).multiplyScalar(0.96 + 0.06 * hash2(Math.round(e), Math.round(n)));
  },
};

export { Cave };
