// L'alveo del torrente La Gravina dal Ponte Acquedotto a nord-ovest e a sud di San Michele (14/12/2026): letto, sponde e acqua dalle due sponde della CTR.
import * as THREE from 'three';
import { Plane, clamp, hash2, lerp } from './util.js';
import { PALETTE } from './config.js';
import { GOLA, Gola, Ravine } from './terreno.js';

/**
 * Prima l'acqua era un nastro appoggiato al terreno: la maglia (7,5–30 m) lo copriva per metà. Qui il terreno dei riquadri si
 * RITAGLIA fra le due sponde (Tiles._terrain, col `clip` di Sottopassi, come le trincee) e l'acqua sta dentro il taglio, sotto
 * il bordo della maglia vera; le sponde scendono da ogni lato tagliato (nessuna fessura). Da lontano (maglia a 15 m) un nastro
 * appoggiato alla maglia lontana, come le vie. Tutto sta nella mesh dei riquadri: si scarica e si rifà con loro.
 * Larghezza e quota: GEO.riverW e GEO.riverY (tools/genera_dati.py, `asse_ctr` e `letto_ctr`); laghetti e guado da GOLA.
 */
const Alveo = {
  PASSO: 5,                 // m fra le sezioni lungo il torrente
  ACQUA: 2.4,               // m: mezza larghezza massima dell'acqua; dove le sponde sono più larghe (Canale La Pescara) la riva digrada
  SALTO: 0.25,              // m: l'acqua resta almeno così sotto il bordo del terreno
  tratti: [], quadri: [],     // le sezioni di ogni tratto (Ravine.ctr: a sud di San Michele e a nord-ovest), da sud a nord

  /** Mezza larghezza del taglio a `s` metri da sud: le sponde CTR, di più nei laghetti e al guado. */
  mezza(w, s) {
    const g = Math.abs(s - this.sGuado) / (GOLA.guadoR + 1);
    return Math.max(1, w, Gola.pool(s) - 0.4, g < 1 ? GOLA.guadoR * Math.sqrt(1 - g * g) : 0);
  },

  /**
   * Le sezioni, a maglia del terreno definitiva (dopo MeshFit.fit): `quota(e, n)` è la quota della maglia vicina nel punto,
   * `sopra(e, n)` quella dell'acqua del centro storico (World.buildRiver), sotto cui resta il tratto a sud.
   */
  init(quota, sopra) {
    this.sGuado = Ravine.bed(...GOLA.guado).s;
    const C = Ravine.ctr, ultimo = Ravine.river.E.length - 1;
    this.tratti = C.filter((c) => c.length > 1).map((c) => {
      const b = c[c.length - 1], valle = b.e !== Ravine.river.E[ultimo] || b.n !== Ravine.river.N[ultimo];     // più a monte c'è il centro storico
      return this._sezioni(c, quota, valle ? sopra(b.e, b.n) : Infinity);
    });
    this.quadri = this.tratti.flatMap((P) => P.slice(0, -1).map((a, i) => {
      const b = P[i + 1], q = [a.D, b.D, b.S, a.S];
      return { i, a, b, q: Plane.signedArea(q) < 0 ? q.reverse() : q, bb: Plane.bbox(q) };
    }));
  },

  /** Le sezioni di un tratto; l'acqua comincia a monte non più in alto di `tetto`. */
  _sezioni(C, quota, tetto) {
    const s0 = C[0].s, s1 = C[C.length - 1].s, m = Math.round((s1 - s0) / this.PASSO), P = [];
    for (let i = 0, k = 0; i <= m; i++) {
      const s = lerp(s0, s1, i / m);
      while (k < C.length - 2 && C[k + 1].s < s) k++;
      const a = C[k], b = C[k + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
      P.push({ e: lerp(a.e, b.e, t), n: lerp(a.n, b.n, t), y: lerp(a.y, b.y, t) + 0.2, w: this.mezza(lerp(a.w, b.w, t), s), riva: Math.max(0, lerp(a.w, b.w, t) - this.ACQUA), s });
    }
    P.forEach((p, i) => {                                // i due bordi, di traverso alla direzione media
      const a = P[Math.max(0, i - 1)], b = P[Math.min(m, i + 1)], l = Math.hypot(b.e - a.e, b.n - a.n) || 1, ne = -(b.n - a.n) / l, nn = (b.e - a.e) / l;
      p.S = [p.e + ne * p.w, p.n + nn * p.w];
      p.D = [p.e - ne * p.w, p.n - nn * p.w];
    });
    // l'acqua sta sotto il bordo più basso del terreno, e non risale mai verso valle (le sezioni vanno da sud a nord)
    P.forEach((p) => { p.y = Math.min(p.y, quota(...p.S) - this.SALTO, quota(...p.D) - this.SALTO); });
    P[m].y = Math.min(P[m].y, tetto);
    for (let i = m - 1; i >= 0; i--) P[i].y = Math.min(P[i].y, P[i + 1].y);
    return P;
  },

  /** Quadrilateri da togliere dal terreno del riquadro t (stesso formato di Sottopassi.cutsFor). */
  cutsFor(t) {
    return this.quadri.filter(({ bb }) => bb[1] > t.e0 - 1 && bb[0] < t.e1 + 1 && bb[3] > t.n0 - 1 && bb[2] < t.n1 + 1);
  },

  /** Colori: acqua come il resto del torrente, riva di terra ed erba (nella gola la roccia chiara). */
  pal() {
    return this._pal ??= { acqua: new THREE.Color(PALETTE.river), riva: new THREE.Color('#7f8152'), c: new THREE.Color() };
  },

  /**
   * Le sponde di un pezzo di terreno ritagliato (`poli`: vertici [x, y, z]): da ogni lato che sta sul bordo dell'alveo un
   * quadrilatero scende verso l'asse, fin sotto l'acqua. I vertici del bordo sono quelli del terreno: non restano fessure.
   */
  sponde(tb, poli, quadri) {
    const { riva, c } = this.pal();
    for (let k = 0; k < poli.length; k++) {
      const P = poli[k], Q = poli[(k + 1) % poli.length], x0 = Math.min(P[0], Q[0]), x1 = Math.max(P[0], Q[0]), n0 = Math.min(-P[2], -Q[2]), n1 = Math.max(-P[2], -Q[2]);
      for (const { a, b, bb } of quadri) {
        if (x1 < bb[0] - 0.1 || x0 > bb[1] + 0.1 || n1 < bb[2] - 0.1 || n0 > bb[3] + 0.1) continue;
        for (const [A, B] of [[a.S, b.S], [a.D, b.D]]) {
          const tratto = this._comune(P, Q, A, B);       // un lato del pezzo può stare a cavallo di due sezioni
          if (!tratto) continue;
          const L = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2;
          const giu = (V) => {                           // il piede: verso l'asse, 0,25 m sotto l'acqua
            const t = clamp(((V[0] - A[0]) * (B[0] - A[0]) + (-V[2] - A[1]) * (B[1] - A[1])) / L, 0, 1);
            const e = lerp(a.e, b.e, t), n = lerp(a.n, b.n, t), w = lerp(a.w, b.w, t), y = lerp(a.y, b.y, t);
            const k1 = clamp(Math.max(lerp(a.riva, b.riva, t), Math.min(0.45 * (V[1] - y), w * 0.5)) / w, 0.1, 0.8);
            return [lerp(V[0], e, k1), y - 0.25, -lerp(-V[2], n, k1)];
          };
          const [U, V] = tratto;
          const r = hash2(Math.round(U[0] * 3), Math.round(U[2] * 3));
          c.copy(Gola.weight(a.s) > 0.35 ? GOLA.pal[Math.floor(r * 3.99)] : riva).multiplyScalar(0.88 + 0.16 * r);
          tb.quad(U, V, giu(V), giu(U), c, null, [(a.e + b.e) / 2 - U[0], 0.2, -U[2] - (a.n + b.n) / 2]);
        }
      }
    }
  },
  /** La parte del lato P–Q (mondo) che sta sul segmento A–B ([est, nord]), o null se non sono sulla stessa linea. */
  _comune(P, Q, A, B) {
    const dx = B[0] - A[0], dn = B[1] - A[1], l = Math.hypot(dx, dn) || 1;
    const fuori = (V) => Math.abs((V[0] - A[0]) * dn - (-V[2] - A[1]) * dx) / l, lungo = (V) => ((V[0] - A[0]) * dx + (-V[2] - A[1]) * dn) / l;
    if (fuori(P) > 2e-3 || fuori(Q) > 2e-3) return null;
    const p = lungo(P), q = lungo(Q), d = q - p;
    if (Math.abs(d) < 0.01) return null;
    const u = clamp((0 - p) / d, 0, 1), v = clamp((l - p) / d, 0, 1), a = Math.min(u, v), b = Math.max(u, v);
    if ((b - a) * Math.abs(d) < 0.01) return null;
    const at = (t) => (t <= 0 ? P : t >= 1 ? Q : [lerp(P[0], Q[0], t), lerp(P[1], Q[1], t), lerp(P[2], Q[2], t)]);
    return [at(a), at(b)];
  },

  /** L'acqua del riquadro t, da vicino: un quadrilatero per tratto, dentro il taglio. */
  build(t, tb, Tiles) {
    const { acqua } = this.pal();
    for (const { a, b } of this.quadri) {
      if (Tiles.at((a.e + b.e) / 2, (a.n + b.n) / 2) !== t) continue;
      tb.quad([a.D[0], a.y, -a.D[1]], [b.D[0], b.y, -b.D[1]], [b.S[0], b.y, -b.S[1]], [a.S[0], a.y, -a.S[1]], acqua, null, [0, 1, 0]);
    }
  },

  /** L'acqua da lontano: tratti da 5 m, appoggiati alla maglia lontana (`sopra(x, z, y)`: la quota più alta fra y e la maglia). */
  buildLontano(t, tb, Tiles, sopra) {
    const { acqua } = this.pal();
    for (const P of this.tratti) {
      for (let i = 0; i + 1 < P.length; i++) {
        const a = P[i], b = P[i + 1];
        if (Tiles.at((a.e + b.e) / 2, (a.n + b.n) / 2) !== t) continue;
        const V = (p, o) => {                            // da lontano almeno 2 m per parte
          const f = clamp(p.w, 2, this.ACQUA + 1) / p.w, x = lerp(p.e, o[0], f), z = -lerp(p.n, o[1], f);
          return [x, Math.max(sopra(x, z, p.y), sopra(p.e, -p.n, p.y)) + 0.3, z];
        };
        tb.quad(V(a, a.D), V(b, b.D), V(b, b.S), V(a, a.S), acqua, null, [0, 1, 0]);
      }
    }
  },
};

export { Alveo };
