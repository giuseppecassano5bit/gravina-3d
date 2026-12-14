// Sezione 5 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Plane, clamp, lerp, smoothstep } from './util.js';
import { Geo } from './geo.js';
import { DATA, GEO } from './dati.js';
import { Gola, Ravine, Terrain, districtAt } from './terreno.js';
import { Tiles } from './riquadri.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 5. RETE STRADALE REALE
 *    Nodi = incroci reali, archi = vie reali (dati OSM via Overture).
 *    Ogni via diventa una spline Catmull-Rom campionata ogni ~1 m:
 *    le interrogazioni per posizione costano O(1).
 * ═══════════════════════════════════════════════════════════════════════ */
const FLAG = { BRIDGE: 1, FOOT: 2, TURN: 4, DIRT: 8, URBAN: 16, WALK: 32, TUNNEL: 64 };

/**
 * Blocco 4.5: vie lunghe dritte (richiesta del committente). Nei dati le vie della città moderna hanno un punto ogni
 * 5–8 m che va a zig-zag (±10°): la via si sposta di lato fino a 1,8 m proprio agli incroci (Via Tripoli, Via Alcide
 * De Gasperi, che nei dati è anche spezzata in pezzi senza nome). Qui, una volta e solo in memoria (la costante GEO
 * resta quella generata), i tratti delle vie principali si uniscono in catene attraverso gli incroci dove proseguono quasi dritti
 * (prima lo stesso nome entro 40°, poi la prosecuzione più dritta entro 25°), e i punti si smussano lungo la catena
 * (media gaussiana su ±20 m). Le curve vere (oltre 35° in 24 m) restano; non si muovono il centro storico, il Bosco,
 * gli estremi delle catene, ponte e sottopassi; nessun punto oltre 2,5 m, e dove la via spostata entrerebbe in una casa
 * (le facciate nei dati stanno spesso sul bordo della via) i punti vicini si spostano meno.
 * In più, per tutte le vie che proseguono dritte attraverso un incrocio (`ghosts`): ogni tratto è una curva per i suoi
 * punti, e senza il punto del tratto accanto la direzione all'incrocio cambiava di colpo (Via Tripoli: 17°), un gomito
 * proprio sull'incrocio; con quel punto in più (`TrackNetwork.#buildEdge`) la curva prosegue continua.
 */
const Raddrizza = {
  done: false,
  ghosts: new Map(),                                          // riga → [punto prima di a, punto dopo b] (o null)
  stats: { catene: 0, punti: 0, spostamentoMax: 0 },
  run() {
    if (this.done) return;
    this.done = true;
    const t0 = performance.now();
    const P = GEO.nodes, rows = GEO.edges, [za, zb, zc, zd] = GEO.meta.z0;
    const inZ0 = (e, n) => e >= za - 30 && e <= zb + 30 && n >= zc - 30 && n <= zd + 30;
    const NO = FLAG.BRIDGE | FLAG.FOOT | FLAG.TURN | FLAG.WALK | FLAG.DIRT | FLAG.TUNNEL;
    // solo le vie principali (secondarie e terziarie): nelle residenziali le facciate stanno sul bordo della via
    const okL = rows.map(([a, b, , , flags, flat]) => a !== b && !(flags & NO) && !DATA.pairs(flat).some(([e, n]) => inZ0(e, n) || n < -1100));
    const ok = rows.map((r, i) => okL[i] && r[2] <= 1);
    const at = new Map();                                     // nodo → [[riga, all'estremo a?]]
    rows.forEach(([a, b], i) => { for (const [k, end] of [[a, true], [b, false]]) (at.get(k) ?? at.set(k, []).get(k)).push([i, end]); });
    // direzione dal nodo verso l'interno della via, su ~12 m
    const dir = (i, fromA) => {
      const pts = DATA.pairs(rows[i][5]), seq = fromA ? pts : pts.reverse(), [e0, n0] = seq[0];
      let k = 1;
      while (k < seq.length - 1 && Math.hypot(seq[k][0] - e0, seq[k][1] - n0) < 12) k++;
      const de = seq[k][0] - e0, dn = seq[k][1] - n0, L = Math.hypot(de, dn) || 1;
      return [de / L, dn / L];
    };
    const link = new Map();                                   // `${riga}:${a|b}` → [riga, estremo a?] dall'altra parte
    for (const [node, list] of at) {
      if (list.some(([i]) => rows[i][4] & (FLAG.BRIDGE | FLAG.TUNNEL))) continue;
      // la coppia che prosegue: stesso nome entro 40°, altrimenti la più dritta entro 25°
      const xs = list.filter(([i]) => okL[i]), pairs = [];
      for (let p = 0; p < xs.length; p++) for (let q = p + 1; q < xs.length; q++) {
        const [u, v] = [dir(...xs[p]), dir(...xs[q])], dev = Math.acos(clamp(-(u[0] * v[0] + u[1] * v[1]), -1, 1)) * 180 / Math.PI;
        const same = rows[xs[p][0]][3] >= 0 && rows[xs[p][0]][3] === rows[xs[q][0]][3];
        if (dev < (same ? 40 : 25)) pairs.push([same ? 0 : 1, dev, xs[p], xs[q]]);
      }
      if (!pairs.length) continue;
      pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const [, , [i, ea], [j, eb]] = pairs[0];
      link.set(`${i}:${ea ? 'a' : 'b'}`, [j, eb]);
      link.set(`${j}:${eb ? 'a' : 'b'}`, [i, ea]);
    }
    const seen = new Set();
    const chainFrom = (i0, fwd0) => {                         // catena da i0, percorsa nel verso fwd0 (true: da a a b)
      const out = [];
      let i = i0, fwd = fwd0;
      while (i !== undefined && ok[i] && !seen.has(i)) {
        seen.add(i);
        out.push([i, fwd]);
        const nx = link.get(`${i}:${fwd ? 'b' : 'a'}`);
        if (!nx) break;
        [i, fwd] = [nx[0], nx[1]];                            // si entra dall'estremo a → si va avanti
      }
      return out;
    };
    const chains = [];
    rows.forEach((_, i) => {
      if (!ok[i] || seen.has(i)) return;
      const hasA = ok[link.get(`${i}:a`)?.[0]], hasB = ok[link.get(`${i}:b`)?.[0]];
      if (!hasA) chains.push(chainFrom(i, true));
      else if (!hasB) chains.push(chainFrom(i, false));
    });
    rows.forEach((_, i) => { if (ok[i] && !seen.has(i)) chains.push(chainFrom(i, true)); });   // anelli: aperti dove capita
    // sagome degli edifici (centro storico e città) in celle da 20 m, come in tools/test/simula.mjs
    const polys = [...GEO.buildings.map(([, , , rings]) => rings.map((r) => DATA.pairs(r))), ...DATA.city().map((b) => b.rings)]
      .map((rings) => ({ rings, bb: Plane.bbox(rings[0]) }));
    const CB = 20, cells = new Map();
    polys.forEach((p, j) => {
      for (let a = Math.floor(p.bb[0] / CB); a <= Math.floor(p.bb[1] / CB); a++) for (let b = Math.floor(p.bb[2] / CB); b <= Math.floor(p.bb[3] / CB); b++) (cells.get(a * 4099 + b) ?? cells.set(a * 4099 + b, []).get(a * 4099 + b)).push(j);
    });
    const inside = (e, n) => (cells.get(Math.floor(e / CB) * 4099 + Math.floor(n / CB)) ?? []).some((j) => {
      const { rings, bb } = polys[j];
      return e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3] && Plane.contains(rings[0], e, n) && !rings.slice(1).some((h) => Plane.contains(h, e, n));
    });
    const moved = new Map();                                  // nodo → [e, n] nuovi
    for (const chain of chains) {
      if (chain.length < 2 && rows[chain[0][0]][5].length < 8) continue;
      // punti della catena in fila, con la lunghezza d'arco
      const pts = [], refs = [];
      for (const [i, fwd] of chain) {
        const flat = rows[i][5], n = flat.length / 2;
        for (let q = 0; q < n; q++) {
          const k = fwd ? q : n - 1 - q;
          if (q === 0 && pts.length) { refs.push([i, k, pts.length - 1]); continue; }
          refs.push([i, k, pts.length]);
          pts.push([flat[k * 2], flat[k * 2 + 1]]);
        }
      }
      const s = [0];
      for (let k = 1; k < pts.length; k++) s.push(s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const L = s[s.length - 1];
      if (L < 40) continue;
      // ricampionata ogni metro
      const m = Math.ceil(L), U = new Float64Array((m + 1) * 2);
      for (let q = 0, k = 0; q <= m; q++) {
        const t = Math.min(L, q * L / m);
        while (k < pts.length - 2 && s[k + 1] < t) k++;
        const f = (t - s[k]) / ((s[k + 1] - s[k]) || 1);
        U[q * 2] = lerp(pts[k][0], pts[k + 1][0], f); U[q * 2 + 1] = lerp(pts[k][1], pts[k + 1][1], f);
      }
      const step = L / m, S = new Float64Array(U.length), sigma = 8;
      for (let q = 0; q <= m; q++) {
        const half = Math.min(20, q * step, (m - q) * step), w = Math.round(half / step);
        // curve vere: la direzione cambia di oltre 35° tra i 12 m prima e i 12 m dopo
        const a = Math.max(0, q - 12), b = Math.min(m, q + 12);
        const h1 = Math.atan2(U[q * 2 + 1] - U[a * 2 + 1], U[q * 2] - U[a * 2]), h2 = Math.atan2(U[b * 2 + 1] - U[q * 2 + 1], U[b * 2] - U[q * 2]);
        const turn = a < q && b > q ? Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1))) * 180 / Math.PI : 0;
        const keep = 1 - smoothstep(20, 35, turn);
        let se = 0, sn = 0, sw = 0;
        for (let d = -w; d <= w; d++) { const g = Math.exp(-((d * step) ** 2) / (2 * sigma * sigma)); se += U[(q + d) * 2] * g; sn += U[(q + d) * 2 + 1] * g; sw += g; }
        let de = (se / sw - U[q * 2]) * keep, dn = (sn / sw - U[q * 2 + 1]) * keep;
        const d = Math.hypot(de, dn);
        if (d > 2.5) { de *= 2.5 / d; dn *= 2.5 / d; }
        S[q * 2] = U[q * 2] + de; S[q * 2 + 1] = U[q * 2 + 1] + dn;
      }
      // i punti dei dati tornano al loro posto lungo la catena, smussati (gli estremi restano)
      const smooth = (t) => { const x = Math.min(m - 1e-9, t / step), q = Math.floor(x), f = x - q; return [lerp(S[q * 2], S[q * 2 + 2], f), lerp(S[q * 2 + 1], S[q * 2 + 3], f)]; };
      const D = pts.map((p, k) => { if (k === 0 || k === pts.length - 1) return [0, 0]; const [e, n] = smooth(s[k]); return [e - p[0], n - p[1]]; });
      // la via vera è la curva (Catmull-Rom) per i punti di ogni tratto: dove passerebbe dentro una casa (bordi e mezzeria,
      // come in tools/test/simula.mjs) i punti vicini si spostano meno, a passi di un terzo (le facciate stanno spesso sul filo)
      const F = new Float64Array(pts.length).fill(1), span = [];
      { let at = 0; for (const [i] of chain) { const n = rows[i][5].length / 2; span.push([i, at, at + n - 1]); at += n - 1; } }
      // le altre vie che arrivano agli incroci della catena: anche il loro primo tratto si sposta col nodo
      const inChain = new Set(chain.map(([i]) => i)), sides = [];
      for (const [i, k, pi] of refs) {
        if (pi === 0 || pi === pts.length - 1 || (k !== 0 && k !== rows[i][5].length / 2 - 1)) continue;
        const node = k === 0 ? rows[i][0] : rows[i][1];
        for (const [j, end] of at.get(node) ?? []) if (!inChain.has(j) && !sides.some((x) => x[0] === j && x[1] === end)) sides.push([j, end, pi]);
      }
      const V3 = (e, n) => new THREE.Vector3(e, Terrain.roadHeight(e, n), n);   // in pianta (x, z) = (est, nord), con la quota
      /** Vero se la curva per `ctrl` (via di larghezza della riga i) passa dentro una casa; `hit(q, cnt, cum)` per ogni campione. */
      const invades = (ctrl, i, hit) => {
        const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal'), len = curve.getLength(), cnt = Math.max(2, Math.ceil(len));
        const h = (rows[i][6] ?? CONFIG.road.widths[rows[i][2]] ?? 4.6) / 2 + 0.05, Q = curve.getSpacedPoints(cnt);
        const cum = [0];
        for (let k = 1; k < ctrl.length; k++) cum.push(cum[k - 1] + ctrl[k].distanceTo(ctrl[k - 1]));
        let found = false;
        for (let q = 0; q <= cnt; q++) {
          const a = Math.max(0, q - 1), b = Math.min(cnt, q + 1);
          let te = Q[b].x - Q[a].x, tn = Q[b].z - Q[a].z;
          const l = Math.hypot(te, tn) || 1;
          te /= l; tn /= l;
          if ([-h, 0, h].some((k) => inside(Q[q].x - tn * k, Q[q].z + te * k))) { found = true; hit?.(q / cnt * cum[cum.length - 1], cum); }
        }
        return found;
      };
      // vie laterali già dentro una casa prima di spostare (nei dati): non contano
      const sideOk = sides.map(([j]) => !invades(DATA.pairs(rows[j][5]).map(([e, n]) => V3(e, n)), j));
      // dove la via dei dati già sfiora una casa (entro il margine) quel punto non conta
      const before = span.map(([i, a, b]) => { const hits = []; invades(pts.slice(a, b + 1).map(([e, n]) => V3(e, n)), i, (t) => hits.push(t)); return hits; });
      // le vie larghe (oltre 6,5 m) prima si restringono, fino a 1,2 m, e solo poi si spostano meno
      const w0 = span.map(([i]) => rows[i][6] ?? CONFIG.road.widths[rows[i][2]] ?? 4.6);
      for (let pass = 0; pass < 8; pass++) {
        let any = false;
        for (const [x, [i, a, b]] of span.entries()) {
          const ctrl = [];
          for (let k = a; k <= b; k++) ctrl.push(V3(pts[k][0] + D[k][0] * F[k], pts[k][1] + D[k][1] * F[k]));
          const w = rows[i][6] ?? w0[x], narrow = w0[x] > 6.5 && w > w0[x] - 1.2 + 1e-6;
          let hit = false;
          invades(ctrl, i, (t, cum) => {
            if (before[x].some((t0) => Math.abs(t - t0) < 1.5)) return;
            hit = true;
            if (narrow) return;
            // i punti di controllo attorno a questo campione (per lunghezza d'arco) si spostano meno
            let k0 = a;
            while (k0 < b - 1 && cum[k0 - a + 1] < t) k0++;
            for (const k of [k0 - 1, k0, k0 + 1, k0 + 2]) if (k > 0 && k < pts.length - 1 && F[k] > 0) { F[k] = Math.max(0, F[k] - 1 / 3); any = true; }
          });
          if (hit && narrow) { rows[i][6] = +(w - 0.4).toFixed(2); any = true; this.stats.ristrette = (this.stats.ristrette ?? 0) + 1; }
        }
        sides.forEach(([j, end, pi], x) => {
          if (!sideOk[x] || F[pi] <= 0) return;
          const P2 = DATA.pairs(rows[j][5]), k = end ? 0 : P2.length - 1;
          P2[k] = [pts[pi][0] + D[pi][0] * F[pi], pts[pi][1] + D[pi][1] * F[pi]];
          if (invades(P2.map(([e, n]) => V3(e, n)), j)) { for (const q of [pi - 1, pi, pi + 1]) if (q > 0 && q < pts.length - 1) F[q] = Math.max(0, F[q] - 1 / 3); any = true; }
        });
        if (!any) break;
      }
      const np = pts.map((p, k) => [p[0] + D[k][0] * F[k], p[1] + D[k][1] * F[k]]);
      for (const [i, k, pi] of refs) {
        const [e, n] = np[pi], flat = rows[i][5];
        this.stats.spostamentoMax = Math.max(this.stats.spostamentoMax, Math.hypot(e - flat[k * 2], n - flat[k * 2 + 1]));
        flat[k * 2] = Math.round(e * 10) / 10; flat[k * 2 + 1] = Math.round(n * 10) / 10;
        const last = flat.length / 2 - 1;
        if ((k === 0 || k === last) && pi > 0 && pi < pts.length - 1) moved.set(k === 0 ? rows[i][0] : rows[i][1], [flat[k * 2], flat[k * 2 + 1]]);
      }
      // incroci spostati: subito anche le altre vie che ci arrivano partono dal punto nuovo (le catene dopo lo vedono)
      for (const [node, [e, n]] of moved) {
        P[node * 2] = e; P[node * 2 + 1] = n;
        for (const [i, end] of at.get(node) ?? []) { const flat = rows[i][5], k = end ? 0 : flat.length / 2 - 1; flat[k * 2] = e; flat[k * 2 + 1] = n; }
      }
      moved.clear();
      this.stats.catene++;
      this.stats.punti += pts.length;
    }
    this.stats.spostamentoMax = +this.stats.spostamentoMax.toFixed(2);
    // punti del tratto accanto, oltre gli estremi (a posto spostamenti fatti)
    const beyond = (key) => {
      const nx = link.get(key);
      if (!nx) return null;
      const [j, fromA] = nx, f = rows[j][5], k = fromA ? 1 : f.length / 2 - 2;
      return [f[k * 2], f[k * 2 + 1]];
    };
    rows.forEach((_, i) => { if (okL[i]) { const g = [beyond(`${i}:a`), beyond(`${i}:b`)]; if (g[0] || g[1]) this.ghosts.set(i, g); } });
    this.stats.raccordi = this.ghosts.size;
    this.stats.ms = Math.round(performance.now() - t0);
  },
};

/**
 * Perimetro nord: ponti veri delle vie di campagna, dove la strada non sta su un terrapieno. `c` è il centro della luce [est, nord],
 * `r` mezza luce lungo la via, `corso` il verso del torrente, `alveo` la quota del fondo sotto (m rispetto a quota0): quella del letto
 * inciso nel diorama a monte e a valle, così non resta una diga.
 *  - provinciale sulla Gravina (OSM w254826196): le linee «ponte» della CTR 454131 danno circa 11 m di luce, 5–6 m fra i parapetti e
 *    le sponde a 341,3 m, 3 m sotto la strada. L'aspetto (materiali, parapetti) non è verificato: impalcato e muretti semplici.
 *  - SP 243 sulla Gravina, sotto il cimitero (OSM w252748871; canyon a sud, 14/12/2026): nella CTR 454132 un ponte solo, lungo 38 m e
 *    largo 6,6, con la strada a 302,3 m e l'acqua 10 m più sotto. Le viste di Earth del committente lo mostrano in pietra, con tre
 *    arcate, quella di mezzo più alta sull'acqua: `luci` (s = metri dall'inizio della via, a est; r = mezza luce; imposta = quota dove
 *    comincia l'arco), misure INDICATIVE. Senza `alveo` sotto resta il terreno vero, con l'acqua. `muretti`: di quanto i parapetti
 *    passano `r`; `piede`: fin dove scendono le pile. `suolo` [s, quota, raggio]: il terreno fra le pile (il DTM lì interpola il rilevato).
 */
const PONTI_VIE = [
  { c: [-1286.5, 1713], r: 5.5, corso: [0.73, -0.68], alveo: -12.95 },
  { c: [-306, -729], r: 13, muretti: 1, piede: -62,
    luci: [{ s: 4.3, r: 1.9, imposta: -53.2 }, { s: 11.5, r: 3.6, imposta: -54.3 }, { s: 19.7, r: 3, imposta: -54 }],
    suolo: [[4.8, -55.2, 0.4], [14.2, -57, 0.2], [18, -56.2, 0.6], [20.8, -55.8, 0.6]] },
];

class TrackNetwork {
  constructor() {
    Raddrizza.run();                          // blocco 4.5: le vie lunghe della città senza zig-zag
    this.nodes = DATA.pairs(GEO.nodes).map(([e, n], id) => {
      // branch quote-dtm: le testate dei ponti che il DTM mette già nell'alveo (dati/opere.json)
      const y = (GEO.testate ?? []).find((t) => Math.hypot(t[0] - e, t[1] - n) < 1)?.[2] ?? Terrain.roadHeight(e, n);
      return { id, e, n, y, pos: Geo.toWorld(e, n, y), edges: [], plaza: 0 };
    });
    this.#limitNodes(GEO.edges);              // blocco N1: incroci vicini a quote compatibili col 18%
    Sottopassi.plan(GEO.edges, this.nodes);   // blocco M2: le vie che passano sotto i binari scendono in trincea
    this.edges = GEO.edges.map((row, index) => this.#buildEdge(row, index));
    Sottopassi.attach(this.edges);
    for (const edge of this.edges) {
      edge.a.edges.push(edge);
      if (edge.b !== edge.a) edge.b.edges.push(edge);
    }
    this.#buildIndex();
    // Vie cieche reali della città moderna: si vedono, ma non fanno parte della rete percorribile.
    // Dove si innestano su una via vera partono dalla sua quota (blocco M1: prima un gradino fino a 2 m).
    this.deco = (GEO.deco ?? []).map(([cls, nameIdx, flags, width, flat], index) => this.#buildEdge([-1, -1, cls, nameIdx, flags, flat, width], `d${index}`, true));
    // Slarghi circolari agli incroci veri (3+ vie): coprono le giunture tra i nastri.
    for (const node of this.nodes) node.plaza = node.edges.length >= 3 ? Math.max(...node.edges.map((e) => e.width)) / 2 + 0.3 : 0;
    this._t0 = new THREE.Vector3();
    this._t1 = new THREE.Vector3();
  }

  #buildEdge([ia, ib, cls, nameIdx, flags, flat, width], index, deco = false) {
    const pts2 = DATA.pairs(flat);
    const end = (p) => {
      let y = Terrain.roadHeight(p[0], p[1]);
      const c = deco ? this.closestSample(p[0], p[1]) : null;
      if (c && c.d < c.edge.width / 2 + 1.5) y = c.edge.samples[c.i * 3 + 1];
      return { e: p[0], n: p[1], y, pos: Geo.toWorld(p[0], p[1], y) };
    };
    const A = ia >= 0 ? this.nodes[ia] : end(pts2[0]), B = ib >= 0 ? this.nodes[ib] : end(pts2[pts2.length - 1]);
    // Solo il Ponte Acquedotto (su Via giudice Montea) è un ponte sospeso sul canyon;
    // gli altri brevi cavalcavia dei dati si trattano come strade normali.
    const bridge = !!(flags & FLAG.BRIDGE) && DATA.name(nameIdx) === 'Via giudice Montea';
    const turn = !!(flags & FLAG.TURN), foot = !!(flags & FLAG.FOOT), dirt = !!(flags & FLAG.DIRT), urban = !!(flags & FLAG.URBAN);
    const walk = !!(flags & FLAG.WALK);   // marciapiedi, passaggi e scalinate: solo a piedi
    // Blocco N2: il ponticello di San Michele scavalca il canalone, in piano come il ponte (sotto il terreno non si appiana)
    const span = walk && DATA.name(nameIdx) === 'Ponticello di San Michele';
    // Blocco N5: sul guado di Capotenda la figurina passa sui sassi, sopra l'acqua (Capotenda.guado li disegna)
    const ford = walk && !turn && DATA.name(nameIdx) === 'Guado di Capotenda';
    // Quote dei punti di controllo: dal terreno, ma sul ponte in linea retta tra le testate.
    let run = 0;
    const total = pts2.reduce((acc, p, i) => acc + (i ? Math.hypot(p[0] - pts2[i - 1][0], p[1] - pts2[i - 1][1]) : 0), 0);
    // Blocco M2: nei sottopassi i punti di controllo restano alla quota naturale, anche agli estremi; la
    // trincea si scava dopo, sui campioni (Sottopassi.depth).
    const under = deco ? null : Sottopassi.rows.get(index);
    const control = pts2.map(([e, n], i) => {
      if (i) run += Math.hypot(e - pts2[i - 1][0], n - pts2[i - 1][1]);
      if (under) return Geo.toWorld(e, n, Terrain.roadHeight(e, n));
      if (i === 0) return A.pos.clone();
      if (i === pts2.length - 1) return B.pos.clone();
      return Geo.toWorld(e, n, bridge || span ? lerp(A.y, B.y, run / total) : Terrain.roadHeight(e, n));
    });
    // blocco 4.5: dove la via prosegue dritta oltre un incrocio, la curva tiene conto del punto del tratto accanto
    // (Raddrizza.ghosts) e si prende solo il pezzo tra i due estremi: all'incrocio la direzione non cambia di colpo
    const ghost = deco || under || bridge || span ? null : Raddrizza.ghosts.get(index);
    let count, pts;
    if (ghost) {
      const at = (p) => Geo.toWorld(p[0], p[1], Terrain.roadHeight(p[0], p[1]));
      const ext = [...(ghost[0] ? [at(ghost[0])] : []), ...control, ...(ghost[1] ? [at(ghost[1])] : [])];
      const curve = new THREE.CatmullRomCurve3(ext, false, 'centripetal'), N = ext.length - 1, Dv = 24;
      curve.arcLengthDivisions = N * Dv;
      const lens = curve.getLengths(), total = lens[N * Dv];
      const s0 = lens[(ghost[0] ? 1 : 0) * Dv], s1 = lens[(ghost[1] ? N - 1 : N) * Dv];
      count = Math.max(2, Math.ceil((s1 - s0) / CONFIG.road.sampleStep));
      pts = Array.from({ length: count + 1 }, (_, k) => curve.getPoint(clamp(curve.getUtoTmapping(clamp((s0 + (s1 - s0) * k / count) / total, 0, 1)), 0, 1)));
      pts[0].copy(control[0]); pts[count].copy(control[control.length - 1]);   // gli estremi esatti sugli incroci
    } else {
      const curve = new THREE.CatmullRomCurve3(control, false, 'centripetal');
      count = Math.max(2, Math.ceil(curve.getLength() / CONFIG.road.sampleStep));
      pts = curve.getSpacedPoints(count);
    }
    const mid = pts2[Math.floor(pts2.length / 2)];
    const depth = under ? Float32Array.from(pts, (_, i) => Sottopassi.depth(under, (i / count) * total)) : null;
    if (depth) pts.forEach((p, i) => { p.y -= depth[i]; });
    // Le vie del mezzo non superano il 18% (blocco D nel centro storico, blocco E in tutta la città:
    // i salti venivano dal raccordo tra il terreno disegnato e le quote reali). I tratti a piedi restano come sono.
    if (!bridge) this.#smoothHeights(pts, A.y, B.y, !foot && !walk ? CONFIG.road.maxGrade : 0);
    const wet = ford ? Uint8Array.from(pts, (p) => (Gola.ford(p.x, -p.z, 0) ? 1 : 0)) : null;
    if (wet) pts.forEach((p) => { p.y = Math.max(p.y, Gola.ford(p.x, -p.z, 1.6)); });
    const samples = new Float32Array(pts.length * 3);
    let length = 0;
    pts.forEach((p, i) => {
      samples.set([p.x, p.y, p.z], i * 3);
      if (i > 0) length += p.distanceTo(pts[i - 1]);
    });
    const name = DATA.name(nameIdx) ?? (walk ? (dirt ? 'Sentiero nel bosco' : 'Passaggio pedonale') : foot ? 'Sentiero' : dirt ? 'Strada sterrata' : Terrain.procWeight(...mid) > 0.5 ? 'Vicolo' : DATA.tipoZolla(...mid) === 'bosco' ? 'Strada nel bosco' : 'Via senza nome');
    const ponte = flags & FLAG.BRIDGE && !bridge ? PONTI_VIE.find(({ c }) => Math.hypot(c[0] - mid[0], c[1] - mid[1]) < 30) ?? null : null;
    return {
      ponte, index, id: typeof index === 'number' ? `v${index}` : index, a: A, b: B, cls, name, named: nameIdx >= 0, bridge, turn, foot, dirt, urban, walk, span, wet,
      tunnel: !!(flags & FLAG.TUNNEL), under, depth,
      surface: (flags >> 7) & 7,          // blocco N1: superficie OSM (0 ignota, 1 lastre, 2 asfalto, 3 ciottoli, 4 terra, 5 rombi)
      // larghezza calcolata dallo script sui vicoli reali (ristretta dove le facciate sono vicine); nei
      // sottopassi al massimo quella della trincea vera (blocco M2)
      width: Math.min(width ?? (bridge ? 5.5 : turn ? CONFIG.road.turnWidth : CONFIG.road.widths[cls] ?? 4.6), under ? Sottopassi.maxWidth(under) : Infinity),
      vista: null, landmarks: [],
      samples, count, length, step: length / count,
    };
  }

  /**
   * Limitatore sulle quote degli incroci (blocco N1). Con la guida delle quote vere due incroci vicini
   * possono stare a quote troppo diverse per una via del mezzo entro il 18% (Via Orsini: 6,7 m al 39%),
   * e il limitatore di #smoothHeights tiene fermi gli estremi. Qui si rilassa il grafo delle vie del
   * mezzo dove il terreno è disegnato a mano: se la salita media tra due incroci supera l'85% del
   * limite, le due quote si avvicinano (metà per uno; le testate del ponte restano ferme). Poi il
   * terreno si adatta alle vie (RoadConformer).
   */
  #limitNodes(rows) {
    const g = CONFIG.road.maxGrade * 0.85, links = [], fixed = new Set();
    for (const [ia, ib, , nameIdx, flags, flat] of rows) {
      if (ia === ib) continue;
      if (flags & FLAG.BRIDGE && DATA.name(nameIdx) === 'Via giudice Montea') { fixed.add(ia); fixed.add(ib); continue; }
      if (flags & (FLAG.FOOT | FLAG.WALK | FLAG.TUNNEL)) continue;
      const A = this.nodes[ia], B = this.nodes[ib];
      if (Terrain.procWeight(A.e, A.n) <= 0 && Terrain.procWeight(B.e, B.n) <= 0) continue;
      let L = 0;
      for (let i = 2; i < flat.length; i += 2) L += Math.hypot(flat[i] - flat[i - 2], flat[i + 1] - flat[i - 1]);
      links.push([A, B, L * g, fixed]);
    }
    for (let it = 0; it < 80; it++) {
      let worst = 0;
      for (const [A, B, max] of links) {
        const d = B.y - A.y, over = Math.abs(d) - max;
        if (over <= 0) continue;
        worst = Math.max(worst, over);
        const fa = fixed.has(A.id), fb = fixed.has(B.id);
        if (fa && fb) continue;
        const k = fa ? 0 : fb ? 1 : 0.5;
        A.y += Math.sign(d) * over * k;
        B.y -= Math.sign(d) * over * (1 - k);
      }
      if (worst < 0.01) break;
    }
    for (const [A, B] of links) { A.pos.y = A.y; B.pos.y = B.y; }
  }

  /** Griglia spaziale (celle da 25 m) dei campioni delle vie percorribili: ricerche per posizione veloci. */
  #buildIndex() {
    const C = (this.cell = 25), grid = (this.grid = new Map());
    this.edges.forEach((edge, k) => {
      const S = edge.samples;
      for (let i = 0; i <= edge.count; i++) {
        const key = Math.floor(S[i * 3] / C) * 4099 + Math.floor(-S[i * 3 + 2] / C);
        (grid.get(key) ?? grid.set(key, []).get(key)).push(k * 100000 + i);
      }
    });
  }

  /** Media mobile sulle quote (±6 m): niente scalini dei gradoni sotto le ruote. */
  #smoothHeights(pts, ya, yb, maxGrade = 0) {
    const n = pts.length, win = 6;
    const ys = pts.map((p) => p.y);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = Math.max(0, i - win); k <= Math.min(n - 1, i + win); k++) { s += ys[k]; c++; }
      pts[i].y = s / c;
    }
    // estremi esattamente alla quota dei nodi, con raccordo di qualche metro
    for (let i = 0; i < n; i++) {
      const wa = 1 - smoothstep(0, 5, i), wb = 1 - smoothstep(0, 5, n - 1 - i);
      pts[i].y = lerp(lerp(pts[i].y, ya, wa), yb, wb);
    }
    // Limite di pendenza con gli estremi fermi, prima in avanti e poi all'indietro: solo se
    // tra i due incroci la salita media lo permette (altrimenti farebbe un gradino in fondo).
    const run = (i, j) => Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) * maxGrade;
    let reach = 0;
    for (let i = 1; i < n; i++) reach += run(i, i - 1);
    if (!maxGrade || Math.abs(yb - ya) > reach * 0.9) return;
    for (let i = 1; i < n; i++) pts[i].y = clamp(pts[i].y, pts[i - 1].y - run(i, i - 1), pts[i - 1].y + run(i, i - 1));
    pts[n - 1].y = yb;
    for (let i = n - 2; i >= 0; i--) pts[i].y = clamp(pts[i].y, pts[i + 1].y - run(i, i + 1), pts[i + 1].y + run(i, i + 1));
    pts[0].y = ya;
  }

  /** Posizione sull'arco a distanza `s` percorsa nel verso `dir` (+1 = da a verso b). */
  pointAt(edge, dir, s, out) {
    const u = clamp(dir > 0 ? s : edge.length - s, 0, edge.length);
    const f = u / edge.step;
    const i = Math.min(Math.floor(f), edge.count - 1);
    const t = f - i, k = i * 3, S = edge.samples;
    return out.set(lerp(S[k], S[k + 3], t), lerp(S[k + 1], S[k + 4], t), lerp(S[k + 2], S[k + 5], t));
  }

  /** Nodo verso cui si viaggia percorrendo `edge` nel verso `dir`. */
  endNode(edge, dir) { return dir > 0 ? edge.b : edge.a; }

  /** Direzione orizzontale (versore x/z) all'inizio del tratto percorso. */
  headingOut(edge, dir, dist = 6) {
    this.pointAt(edge, dir, 0, this._t0);
    this.pointAt(edge, dir, Math.min(dist, edge.length), this._t1);
    return this.#flatDir(this._t0, this._t1);
  }

  /** Direzione orizzontale alla fine del tratto percorso. */
  headingIn(edge, dir, dist = 6) {
    this.pointAt(edge, dir, Math.max(0, edge.length - dist), this._t0);
    this.pointAt(edge, dir, edge.length, this._t1);
    return this.#flatDir(this._t0, this._t1);
  }

  #flatDir(p, q) {
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, z: dz / l };
  }

  /** Angolo di svolta con segno: positivo = sinistra, negativo = destra. */
  signedTurn(inDir, outDir) {
    const cross = inDir.z * outDir.x - inDir.x * outDir.z;
    const dot = inDir.x * outDir.x + inDir.z * outDir.z;
    return Math.atan2(cross, dot);
  }

  /** Uscite possibili da `node` arrivando da `fromEdge`: tutte tranne l'inversione. */
  exits(node, fromEdge) {
    const list = [];
    for (const edge of node.edges) {
      if (edge === fromEdge) continue;
      list.push({ edge, dir: edge.a === node ? 1 : -1 });
    }
    return list;
  }

  /** Primo monumento che s'incontra percorrendo `edge` nel verso `dir` (non quelli appena lasciati alle spalle). */
  aheadLandmark(edge, dir) {
    const minSteps = Math.ceil(15 / edge.step);
    const list = dir > 0 ? edge.landmarks.filter((x) => x.at >= minSteps) : [...edge.landmarks].reverse().filter((x) => edge.count - x.at >= minSteps);
    return list.length ? list[0].lm : null;
  }

  /** Nome da scrivere sul cartello: i vicoli senza nome indicano la via in cui sboccano. */
  signName(edge, dir) {
    if (edge.turn) return 'Giro nello slargo';
    if (edge.named) return edge.name;
    const node = this.endNode(edge, dir);
    const inDir = this.headingIn(edge, dir);
    let best = null;
    for (const o of this.exits(node, edge)) {
      if (!o.edge.named) continue;
      const a = Math.abs(this.signedTurn(inDir, this.headingOut(o.edge, o.dir)));
      if (!best || a < best.a) best = { a, name: o.edge.name };
    }
    return best ? `${edge.name} per ${best.name}` : edge.name;
  }

  /** Testo secondario del cartello: il monumento verso cui porta la via, o il rione. */
  destLabel(edge, dir) {
    const lm = this.aheadLandmark(edge, dir);
    if (lm) return `verso ${lm.name}`;
    const node = this.endNode(edge, dir);
    return districtAt(node.e, node.n);
  }

  /**
   * Campione di strada più vicino a (e, n): { edge, i, d }. `skip` esclude alcuni archi.
   * Cerca ad anelli crescenti nella griglia spaziale, fino a ~2 km.
   */
  closestSample(e, n, skip = (edge) => edge.bridge) {
    let best = null;
    const C = this.cell, ci = Math.floor(e / C), cj = Math.floor(n / C);
    for (let r = 0; r <= 80; r++) {
      for (let i = ci - r; i <= ci + r; i++) {
        for (let j = cj - r; j <= cj + r; j++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
          for (const code of this.grid.get(i * 4099 + j) ?? []) {
            const edge = this.edges[Math.floor(code / 100000)], k = (code % 100000) * 3;
            if (skip(edge)) continue;
            const d = Math.hypot(edge.samples[k] - e, -edge.samples[k + 2] - n);
            if (!best || d < best.d) best = { d, edge, i: code % 100000 };
          }
        }
      }
      if (best && best.d <= r * C) break;
    }
    return best;
  }

  /**
   * Arco (e verso) più vicino a un punto, orientato come `heading` [est, nord]
   * (senza `heading`, nel verso di digitalizzazione). `d` = distanza dalla via.
   */
  nearest(e, n, heading = null) {
    const { edge, i, d } = this.closestSample(e, n, (x) => x.bridge || x.turn || x.walk);   // il mezzo non va sui tratti a piedi
    const k = Math.min(i, edge.count - 1) * 3;
    const de = edge.samples[k + 3] - edge.samples[k], dn = -(edge.samples[k + 5] - edge.samples[k + 2]);
    const dir = !heading || de * heading[0] + dn * heading[1] >= 0 ? 1 : -1;
    const s = dir > 0 ? i * edge.step : edge.length - i * edge.step;
    return { edge, dir, s, d };
  }

  /** Associa i monumenti alle vie da cui si vedono (entro 40 m), in ordine di percorrenza. */
  attachLandmarks(landmarks) {
    for (const edge of this.edges) {
      for (const lm of landmarks) {
        let best = Infinity, at = 0;
        for (let i = 0; i <= edge.count; i += 2) {
          const k = i * 3, d = Math.hypot(edge.samples[k] - lm.at[0], -edge.samples[k + 2] - lm.at[1]);
          if (d < best) { best = d; at = i; }
        }
        if (best < 40) edge.landmarks.push({ lm, at });
      }
      edge.landmarks.sort((x, y) => x.at - y.at);
    }
  }

  /** Vie con vista sul canyon: il ponte e i tratti che corrono lungo il ciglio. */
  markVistas() {
    for (const edge of this.edges) {
      if (edge.bridge) { edge.vista = 'bridge'; continue; }
      if (edge.turn || edge.length < 40) continue;
      let along = 0;
      for (let i = 0; i <= edge.count; i += 2) if (Ravine.rimDistance(edge.samples[i * 3], -edge.samples[i * 3 + 2]) < 22) along += 2 * edge.step;
      if (along > 30) edge.vista = 'rim';
    }
  }

  /**
   * Controlli di integrità all'avvio: nessun vicolo cieco (ogni incrocio ha
   * almeno 2 vie, quindi c'è sempre un'uscita senza fare inversione).
   */
  validate() {
    const problems = [];
    for (const node of this.nodes) {
      if (node.edges.length < 2) problems.push(`Vicolo cieco nel nodo ${node.id} (${node.e.toFixed(0)}, ${node.n.toFixed(0)})`);
    }
    for (const edge of this.edges) if (edge.a === edge.b) problems.push(`La via ${edge.id} forma un anello su sé stessa`);
    // Tratti a piedi: ogni gruppo di tratti pedonali collegati deve toccare una via carrabile,
    // dove il mezzo può aspettare la figurina.
    const seen = new Set();
    for (const edge of this.edges) {
      if (!edge.walk || seen.has(edge)) continue;
      let car = false;
      const stack = [edge];
      while (stack.length) {
        const x = stack.pop();
        if (seen.has(x)) continue;
        seen.add(x);
        for (const node of [x.a, x.b]) for (const y of node.edges) y.walk ? stack.push(y) : (car = true);
      }
      if (!car) problems.push(`Il percorso a piedi ${edge.id} non arriva a nessuna via carrabile`);
    }
    return problems;
  }
}

/**
 * SOTTOPASSI (blocco M2). Dove OSM dice che una via passa sotto i binari (tunnel, flag 64: Corso Giuseppe
 * di Vittorio, Via Falcone e Borsellino, il sottopassaggio pedonale della stazione) la via scende in
 * trincea: dall'incrocio di prima a quello di dopo la quota cala con le rampe (16,5%; a piedi le scale)
 * fino a `depth` sotto il piano stradale. Nella trincea il terreno si ritaglia (Tiles._terrain), ai lati
 * ci sono i muri di contenimento col parapetto e sopra le gallerie l'impalcato alla quota dei binari
 * (Sottopassi.build); i binari salgono un poco se sotto l'impalcato restano meno di 3,8 m liberi
 * (Tiles._binRails). Le vie del mezzo restano entro il 18%.
 */
const Sottopassi = {
  rows: new Map(),          // indice in GEO.edges → { chain, offset, dir, len }
  chains: [],
  CAR: { depth: 5.2, grade: 0.165, side: 1.2, width: 8, clear: 3.8 },
  FOOT: { depth: 4.2, grade: 0.36, side: 0.35, width: 3.2, clear: 3.3 },
  DECK: 0.8,                // spessore dell'impalcato

  /** Catene di vie dalla galleria agli incroci veri (nodi con più di due vie); abbassa i nodi in mezzo. */
  plan(rows, nodes) {
    const deg = new Map(), byNode = new Map();
    rows.forEach((r, k) => {
      for (const n of [r[0], r[1]]) {
        deg.set(n, (deg.get(n) ?? 0) + 1);
        (byNode.get(n) ?? byNode.set(n, []).get(n)).push(k);
      }
    });
    const len = (k) => { const f = rows[k][5]; let L = 0; for (let i = 2; i < f.length; i += 2) L += Math.hypot(f[i] - f[i - 2], f[i + 1] - f[i - 1]); return L; };
    const seen = new Set();
    rows.forEach((r, k) => {
      if (!(r[4] & FLAG.TUNNEL) || seen.has(k)) return;
      seen.add(k);
      const parts = [{ k, dir: 1 }];
      let head = r[0], tail = r[1];
      const next = (node) => (deg.get(node) === 2 ? byNode.get(node).find((x) => !seen.has(x) && !(rows[x][4] & FLAG.TURN)) : undefined);
      for (let x = next(tail); x !== undefined; x = next(tail)) {
        seen.add(x);
        const dir = rows[x][0] === tail ? 1 : -1;
        parts.push({ k: x, dir });
        tail = dir > 0 ? rows[x][1] : rows[x][0];
      }
      for (let x = next(head); x !== undefined; x = next(head)) {
        seen.add(x);
        const dir = rows[x][1] === head ? 1 : -1;
        parts.unshift({ k: x, dir });
        head = dir > 0 ? rows[x][0] : rows[x][1];
      }
      const walk = parts.some((p) => rows[p.k][4] & FLAG.WALK), P = walk ? this.FOOT : this.CAR;
      const chain = { parts, spans: [], P, walk, L: 0 };
      for (const p of parts) {
        p.len = len(p.k);
        p.offset = chain.L;
        chain.L += p.len;
        if (rows[p.k][4] & FLAG.TUNNEL) chain.spans.push({ s0: p.offset, s1: chain.L, k: p.k, railTop: -Infinity });
        this.rows.set(p.k, { chain, offset: p.offset, dir: p.dir, len: p.len });
      }
      // nodi interni alla catena: alla quota della trincea
      for (let q = 1; q < parts.length; q++) {
        const p = parts[q], node = nodes[p.dir > 0 ? rows[p.k][0] : rows[p.k][1]], d = this.at(chain, p.offset);
        node.y -= d;
        node.pos.y = node.y;
      }
      this.chains.push(chain);
    });
  },

  /** Profondità della trincea a `s` metri dall'inizio della catena. */
  at(chain, s) {
    const P = chain.P;
    // gallerie vicine (meno di 40 m tra l'una e l'altra): la trincea resta fonda anche in mezzo
    const spans = chain._merged ??= chain.spans.reduce((acc, sp) => {
      const last = acc[acc.length - 1];
      if (last && sp.s0 - last.s1 < 40) last.s1 = Math.max(last.s1, sp.s1); else acc.push({ s0: sp.s0, s1: sp.s1 });
      return acc;
    }, []);
    let d = 0;
    for (const sp of spans) d = Math.max(d, P.depth - P.grade * Math.max(0, sp.s0 - s, s - sp.s1));
    return clamp(Math.min(d, P.grade * s, P.grade * (chain.L - s)), 0, P.depth);
  },

  /** Profondità a `u` metri dall'estremo a della via (in GEO.edges) `under`. */
  depth(under, u) { return this.at(under.chain, under.dir > 0 ? under.offset + u : under.offset + under.len - u); },

  maxWidth(under) { return under.chain.P.width; },

  /** Profondità della trincea in un nodo (0 fuori dai sottopassi). */
  nodeDepth(node) {
    let d = 0;
    for (const e of node.edges) if (e.depth) d = Math.max(d, e.a === node ? e.depth[0] : e.depth[e.count]);
    return d;
  },

  /** Dopo la rete: gli archi veri delle catene. */
  attach(edges) {
    for (const c of this.chains) {
      c.edges = c.parts.map((p) => ({ edge: edges[p.k], dir: p.dir }));
      for (const sp of c.spans) sp.edge = edges[sp.k];
    }
  },

  /** Bordi della trincea al campione i della via: [sinistra, destra] in [est, nord], alla distanza `off` dal centro. */
  sides(edge, i, off) {
    const S = edge.samples, i0 = Math.max(0, i - 1) * 3, i1 = Math.min(edge.count, i + 1) * 3;
    let te = S[i1] - S[i0], tn = -(S[i1 + 2] - S[i0 + 2]);
    const l = Math.hypot(te, tn) || 1;
    te /= l; tn /= l;
    const e = S[i * 3], n = -S[i * 3 + 2];
    return [[e - tn * off, n + te * off], [e + tn * off, n - te * off]];
  },

  /** Campioni (con passo di circa 2 m) di ogni via di trincea dove la via scende sotto il terreno. */
  _runs(edge) {
    if (edge._runs) return edge._runs;
    const D = edge.depth, st = Math.max(1, Math.round(2 / edge.step)), idx = [];
    for (let i = 0; i < edge.count; i += st) idx.push(i);
    idx.push(edge.count);
    const deep = (i) => D[i] > 0.25;
    return (edge._runs = idx.filter((i, q) => deep(i) || (q > 0 && deep(idx[q - 1])) || (q < idx.length - 1 && deep(idx[q + 1]))));
  },

  /**
   * Quadrilateri della trincea (dove il terreno si ritaglia), con il loro riquadro di ingombro:
   * { q: [[e, n] × 4 in senso antiorario], bb }.
   */
  cuts() {
    if (this._cuts) return this._cuts;
    const out = [];
    for (const c of this.chains) {
      for (const { edge } of c.edges) {
        const idx = this._runs(edge), off = edge.width / 2 + c.P.side;
        for (let q = 0; q + 1 < idx.length; q++) {
          if (idx[q + 1] - idx[q] > 3 / edge.step + 1) continue;          // tratti non contigui
          const [La, Ra] = this.sides(edge, idx[q], off + 0.05), [Lb, Rb] = this.sides(edge, idx[q + 1], off + 0.05);
          let quad = [La, Lb, Rb, Ra];
          if (Plane.signedArea(quad) < 0) quad = quad.reverse();
          out.push({ q: quad, bb: Plane.bbox(quad) });
        }
      }
    }
    return (this._cuts = out);
  },

  /** Quadrilateri della trincea che toccano il riquadro t. */
  cutsFor(t) {
    return this.cuts().filter(({ bb }) => bb[1] > t.e0 - 1 && bb[0] < t.e1 + 1 && bb[3] > t.n0 - 1 && bb[2] < t.n1 + 1);
  },

  /**
   * Toglie dal triangolo (vertici [x, y, z] del mondo) le parti dentro le trincee: restituisce i
   * poligoni convessi che restano, con la quota sul piano del triangolo (niente fessure coi vicini). I ritagli sotto
   * `minimo` m² si buttano (per l'alveo quasi zero: da ogni ritaglio parte un pezzo di sponda).
   */
  clip(A, B, C, cuts, minimo = 0.01) {
    const bx0 = Math.min(A[0], B[0], C[0]), bx1 = Math.max(A[0], B[0], C[0]), bz0 = Math.min(-A[2], -B[2], -C[2]), bz1 = Math.max(-A[2], -B[2], -C[2]);
    let pieces = [[[A[0], -A[2]], [B[0], -B[2]], [C[0], -C[2]]]], hit = false;
    for (const { q, bb } of cuts) {
      if (bb[1] < bx0 || bb[0] > bx1 || bb[3] < bz0 || bb[2] > bz1) continue;
      hit = true;
      const next = [];
      for (const poly of pieces) {
        let rest = poly;
        for (let k = 0; k < 4 && rest.length >= 3; k++) {
          const a = q[k], b = q[(k + 1) % 4];
          const outside = this._half(rest, a, b, -1);
          if (outside.length >= 3 && Math.abs(Plane.signedArea(outside)) > minimo) next.push(outside);
          rest = this._half(rest, a, b, 1);
        }
      }
      pieces = next;
      if (!pieces.length) break;
    }
    if (!hit) return null;
    // quota sul piano del triangolo
    const ux = B[0] - A[0], uz = -B[2] + A[2], wx = C[0] - A[0], wz = -C[2] + A[2], det = ux * wz - uz * wx;
    const y = ([x, n]) => {
      if (Math.abs(det) < 1e-9) return A[1];
      const s = ((x - A[0]) * wz - (n + A[2]) * wx) / det, t = (ux * (n + A[2]) - uz * (x - A[0])) / det;
      return A[1] + s * (B[1] - A[1]) + t * (C[1] - A[1]);
    };
    return pieces.map((poly) => poly.map((p) => [p[0], y(p), -p[1]]));
  },

  /** Parte del poligono convesso a sinistra (side = 1) o a destra (−1) della retta a→b. */
  _half(poly, a, b, side) {
    const out = [], f = (p) => side * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length], fp = f(P), fq = f(Q);
      if (fp >= 0) out.push(P);
      if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); }
    }
    return out;
  },

  /** Lo spazio libero chiesto sopra una via in trincea (m, dalla via al sotto dell'impalcato), più l'impalcato. */
  need(edge) { return (edge.under?.chain.P ?? this.CAR).clear + this.DECK; },

  /**
   * Muri di contenimento, marciapiedi e impalcati del riquadro t (strato comune: si vedono anche da lontano).
   * Ogni tratto appartiene al riquadro che contiene il suo punto medio.
   */
  build(t, tb) {
    if (!this.chains.length) return;
    const pal = this._pal ??= { wall: new THREE.Color('#d8c8a4'), cap: new THREE.Color('#e6dcc4'), walk: new THREE.Color('#cfc6b4'), deck: new THREE.Color('#bdb2a0'),
      beam: new THREE.Color('#cbbf9e'), under: new THREE.Color('#7c7468'), rail: new THREE.Color('#d9b54a') };
    const mine = (a, b) => Tiles.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) === t;
    for (const c of this.chains) {
      for (const { edge } of c.edges) {
        const S = edge.samples, D = edge.depth, idx = this._runs(edge), half = edge.width / 2, off = half + c.P.side;
        for (let q = 0; q + 1 < idx.length; q++) {
          const a = idx[q], b = idx[q + 1];
          if (b - a > 3 / edge.step + 1) continue;
          const [Lw0, Rw0] = this.sides(edge, a, off), [Lw1, Rw1] = this.sides(edge, b, off);
          if (!mine([S[a * 3], -S[a * 3 + 2]], [S[b * 3], -S[b * 3 + 2]])) continue;
          // sulle altre vie (gli incroci ai capi, le vie che passano sopra la galleria) niente muri né parapetti
          const other = (W) => { const r = Tiles.net.closestSample(W[0], W[1], (x) => x.bridge || x.under?.chain === c); return r && r.d < r.edge.width / 2 + 0.6; };
          const ya = S[a * 3 + 1], yb = S[b * 3 + 1], deck = edge.tunnel ? this.deckTop(edge) : null;
          // marciapiedi tra la via e i muri
          for (const sg of [1, -1]) {
            const [ea0, eb0] = this.sides(edge, a, half), [ea1, eb1] = this.sides(edge, b, half);
            const P0 = sg > 0 ? ea0 : eb0, P1 = sg > 0 ? ea1 : eb1, W0 = sg > 0 ? Lw0 : Rw0, W1 = sg > 0 ? Lw1 : Rw1;
            if (other(W0) || other(W1)) continue;
            tb.quad([P0[0], ya + 0.13, -P0[1]], [P1[0], yb + 0.13, -P1[1]], [W1[0], yb + 0.13, -W1[1]], [W0[0], ya + 0.13, -W0[1]], pal.walk, null, [0, 1, 0]);
            // muro: dalla via fino al terreno, più il parapetto; sotto le gallerie fino all'impalcato
            const top = (W, y) => (deck !== null ? deck - this.DECK : Math.max(Terrain.heightAt(W[0], W[1]), y + 0.3) + 0.9);
            const t0 = top(W0, ya), t1 = top(W1, yb);
            if (t0 - ya < 0.4 && t1 - yb < 0.4) continue;
            tb.quad([W0[0], ya - 0.2, -W0[1]], [W1[0], yb - 0.2, -W1[1]], [W1[0], t1, -W1[1]], [W0[0], t0, -W0[1]], pal.wall, null,
              [(S[a * 3] - W0[0]) , 0, (S[a * 3 + 2] + W0[1])]);
            if (deck !== null) continue;
            // fronte esterna e cimasa del parapetto
            const o0 = this.sides(edge, a, off + 0.35)[sg > 0 ? 0 : 1], o1 = this.sides(edge, b, off + 0.35)[sg > 0 ? 0 : 1];
            const g0 = Terrain.heightAt(o0[0], o0[1]) - 0.4, g1 = Terrain.heightAt(o1[0], o1[1]) - 0.4;
            tb.quad([W0[0], t0, -W0[1]], [W1[0], t1, -W1[1]], [o1[0], t1, -o1[1]], [o0[0], t0, -o0[1]], pal.cap, null, [0, 1, 0]);
            if (t0 > g0 + 0.05 || t1 > g1 + 0.05) {
              tb.quad([o0[0], Math.min(g0, t0), -o0[1]], [o1[0], Math.min(g1, t1), -o1[1]], [o1[0], t1, -o1[1]], [o0[0], t0, -o0[1]], pal.wall, null,
                [o0[0] - S[a * 3], 0, -o0[1] - S[a * 3 + 2]]);
            }
          }
        }
        if (edge.tunnel) this._deck(t, tb, edge, off, pal);
      }
    }
  },

  /** Quota del piano dell'impalcato di una galleria: il piano stradale vero o i binari, se stanno più in alto. */
  deckTop(edge) {
    if (edge._deck !== undefined) return edge._deck;
    const top = Math.max(this.deckRoad(edge), edge.under.chain.spans.find((x) => x.edge === edge)?.railTop ?? -Infinity);
    if (edge.under.chain.spans.every((x) => x.railTop > -Infinity || !x.edge)) edge._deck = top;   // definitiva quando i binari sono pronti
    return top;
  },

  /** Quota dell'impalcato chiesta dalla via: piano stradale vero, o la via più alta sotto la galleria più lo spazio libero. */
  deckRoad(edge) {
    const S = edge.samples, D = edge.depth, ext = Math.ceil(2 / edge.step);
    let street = -Infinity, high = -Infinity;
    for (let i = 0; i <= edge.count; i++) { street = Math.max(street, S[i * 3 + 1] + D[i]); high = Math.max(high, S[i * 3 + 1]); }
    // ai capi la rampa risale: si guarda anche 2 m oltre, sulle vie accanto della catena
    for (const node of [edge.a, edge.b]) for (const x of node.edges) {
      if (x === edge || !x.under) continue;
      const from = x.a === node, X = x.samples;
      for (let k = 0; k <= Math.min(ext, x.count); k++) high = Math.max(high, X[(from ? k : x.count - k) * 3 + 1]);
    }
    return Math.max(street, high + this.need(edge));
  },

  /** Impalcato sopra la galleria: piano, testate verso la trincea, intradosso. */
  _deck(t, tb, edge, off, pal) {
    const S = edge.samples, n = edge.count, top = this.deckTop(edge), bot = top - this.DECK, w = off + 1.2;
    const mid = Math.round(n / 2);
    if (Tiles.at(S[mid * 3], -S[mid * 3 + 2]) !== t) return;
    const st = Math.max(1, Math.round(2 / edge.step));
    let prev = null;
    for (let i = 0; i <= n; i = i === n ? n + 1 : Math.min(n, i + st)) {
      const [L, R] = this.sides(edge, i, w);
      if (prev) {
        const [L0, R0] = prev;
        tb.quad([L0[0], top, -L0[1]], [L[0], top, -L[1]], [R[0], top, -R[1]], [R0[0], top, -R0[1]], pal.deck, null, [0, 1, 0]);
        tb.quad([L0[0], bot, -L0[1]], [L[0], bot, -L[1]], [R[0], bot, -R[1]], [R0[0], bot, -R0[1]], pal.under, null, [0, -1, 0]);
        const ce = S[i * 3], cz = S[i * 3 + 2];
        for (const [P0, P1] of [[L0, L], [R0, R]]) {
          const o = [P1[0] - ce, 0, -P1[1] - cz];
          tb.quad([P0[0], bot, -P0[1]], [P1[0], bot, -P1[1]], [P1[0], top, -P1[1]], [P0[0], top, -P0[1]], pal.beam, null, o);
        }
      }
      prev = [L, R];
    }
    // testate (le facce verso la trincea), con il parapetto sopra
    for (const i of [0, n]) {
      const [L, R] = this.sides(edge, i, w), out = i === 0 ? -1 : 1;
      const tx = (S[Math.min(n, i + 1) * 3] - S[Math.max(0, i - 1) * 3]) * out, tz = (S[Math.min(n, i + 1) * 3 + 2] - S[Math.max(0, i - 1) * 3 + 2]) * out;
      tb.quad([L[0], bot, -L[1]], [R[0], bot, -R[1]], [R[0], top + 0.9, -R[1]], [L[0], top + 0.9, -L[1]], pal.beam, null, [-tx, 0, -tz]);
      tb.quad([L[0], bot, -L[1]], [R[0], bot, -R[1]], [R[0], top + 0.9, -R[1]], [L[0], top + 0.9, -L[1]], pal.beam, null, [tx, 0, tz]);
    }
  },
};

export { FLAG, PONTI_VIE, Raddrizza, Sottopassi, TrackNetwork };
