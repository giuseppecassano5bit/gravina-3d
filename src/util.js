// Sezione 1 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).

/* ═══════════════════════════════════════════════════════════════════════
 * 1. UTILITÀ
 * ═══════════════════════════════════════════════════════════════════════ */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Fattore di smorzamento esponenziale indipendente dal frame rate. */
const damp = (k, dt) => 1 - Math.exp(-k * dt);
/** Differenza angolare con segno, ridotta all'intervallo (-π, π]. */
const angleDiff = (from, to) => { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d <= -Math.PI) d += TAU; return d; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/** Hash intero deterministico → [0, 1). Base di ogni "casualità" riproducibile. */
function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise 2D liscio in [-1, 1]. */
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}

/** Rumore frattale (somma di ottave di value noise). */
function fbm(x, y, octaves = 3) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) { sum += amp * valueNoise(x * freq, y * freq); freq *= 2.03; amp *= 0.5; }
  return sum;
}

/** Generatore pseudo-casuale con seme (mulberry32): stessi risultati a ogni avvio. */
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Piccolo emettitore di eventi per disaccoppiare simulazione e interfaccia. */
class Emitter {
  #handlers = new Map();
  on(type, fn) { (this.#handlers.get(type) ?? this.#handlers.set(type, []).get(type)).push(fn); return this; }
  emit(type, payload) { for (const fn of this.#handlers.get(type) ?? []) fn(payload); }
}

/** Geometria piana (est, nord) sui poligoni degli edifici e delle aree. */
const Plane = {
  /** Area con segno (positiva = antioraria). */
  signedArea(pts) {
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]);
    return a / 2;
  },
  centroid(pts) {
    let e = 0, n = 0;
    for (const p of pts) { e += p[0]; n += p[1]; }
    return [e / pts.length, n / pts.length];
  },
  /**
   * Blocco N5b: coppie [e, n] scritte a mano con numeri interi → numeri non interi (spostati di un micron). V8 tiene gli
   * array di interi in un formato diverso da quelli coi decimali dei dati, e Plane.contains, chiamata con tutti e due,
   * diventava quattro volte più lenta per tutti (finestre, tetti: «Pronto» +150 ms).
   */
  dbl(pts) { return pts.map(([e, n]) => [e + 1e-6, n + 1e-6]); },
  contains(pts, e, n) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > n) !== (yj > n) && e < ((xj - xi) * (n - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  },
  /** Parte del poligono dove f(p) ≥ 0 (taglio con un semipiano, Sutherland–Hodgman). */
  clipHalfPlane(pts, f) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], fp = f(p), fq = f(q);
      if (fp >= 0) out.push(p);
      if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    return out;
  },
  /**
   * Sagoma chiusa semplificata (Douglas–Peucker): indici dei vertici che si allontanano più di
   * `tol` m dal lato semplificato. Parte dai due vertici più lontani tra loro; almeno 3 vertici.
   */
  simplify(pts, tol) {
    const n = pts.length;
    if (n <= 4) return pts.map((_, i) => i);
    let far = 0, best = -1;
    for (let i = 1; i < n; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > best) { best = d; far = i; } }
    const keep = new Uint8Array(n);
    keep[0] = keep[far] = 1;
    const run = (a, b) => {                                  // da a a b (indici modulo n, b dopo a)
      const [x0, y0] = pts[a % n], [x1, y1] = pts[b % n], L = Math.hypot(x1 - x0, y1 - y0) || 1;
      let worst = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const [x, y] = pts[i % n], d = Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / L;
        if (d > worst) { worst = d; at = i; }
      }
      if (at >= 0 && worst > tol) { keep[at % n] = 1; run(a, at); run(at, b); }
    };
    run(0, far);
    run(far, n);
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
    if (out.length < 3) return pts.map((_, i) => i);
    return out;
  },
  bbox(pts) {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const [e, n] of pts) { a = Math.min(a, e); b = Math.max(b, e); c = Math.min(c, n); d = Math.max(d, n); }
    return [a, b, c, d];
  },
  /**
   * Rettangolo orientato di area minima (ricerca per angoli di 2°):
   * serve per tetti a capanna, navate e campanili.
   * @returns {{c:number[], u:number[], v:number[], hl:number, hw:number, fill:number}}
   *          centro, asse lungo, asse corto, semilunghezza, semilarghezza, riempimento
   */
  orientedRect(pts) {
    let best = null;
    const area = Math.abs(this.signedArea(pts));
    for (let deg = 0; deg < 90; deg += 2) {
      const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [e, n] of pts) {
        const x = e * ca + n * sa, y = -e * sa + n * ca;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const A = (x1 - x0) * (y1 - y0);
      if (!best || A < best.A) best = { A, a, x0, x1, y0, y1 };
    }
    const { a, x0, x1, y0, y1 } = best, ca = Math.cos(a), sa = Math.sin(a);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let u = [ca, sa], v = [-sa, ca], hl = (x1 - x0) / 2, hw = (y1 - y0) / 2;
    if (hw > hl) { [u, v] = [v, [-u[0], -u[1]]]; [hl, hw] = [hw, hl]; }
    return { c: [cx * ca - cy * sa, cx * sa + cy * ca], u, v, hl, hw, fill: area / best.A };
  },
};

export { Emitter, Plane, TAU, angleDiff, clamp, damp, fbm, fract, hash2, lerp, nextFrame, rng, smoothstep, valueNoise };
