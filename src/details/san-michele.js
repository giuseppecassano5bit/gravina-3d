// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { TAU, hash2, lerp, rng } from '../util.js';
import { PENDIO, Ravine, Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { SURF } from '../riquadri.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6d. DETTAGLI DEI LUOGHI D'INTERESSE
 *     Più cura dove si guarda di più: portali delle chiese con l'oculo, il
 *     portale della Chiesa del Purgatorio con gli orsi, le torri e i due
 *     scheletri distesi, cornicioni e portali dei palazzi, la Fontana della
 *     Stella accanto al ponte, parapetti ai belvederi e lanterne nelle vie
 *     attorno ai monumenti. (Cattedrale e chiese rupestri sono in 6b.)
 *     Forme stilizzate: ricordano il luogo, non ne sono un rilievo.
 *     Nessun elemento sporge sulla carreggiata (al massimo 0,3 m dal muro).
 * ═══════════════════════════════════════════════════════════════════════ */
/**
 * SAN MICHELE DELLE GROTTE (blocco N2): i punti scelti tra gli elementi reali. Il cancello e la fine della
 * terrazza sono di OSM (n898359849, w76152588); il portico, che dall'interno guarda verso il paese e il
 * campanile della Cattedrale (foto su Commons), sta nella rupe in fondo alla terrazza, verso il punto OSM
 * «San Michele» (n898361350); il ponticello è nella rete (PONTICELLO in genera_dati.py). La rupe è in
 * coordinate del portico: x verso destra guardando fuori, z verso l'esterno.
 */
const SAN_MICHELE = {
  gate: [-44.7, -119.1], end: [-59.9, -176.4], portico: [-59.2, -183.0], facing: [0.36, 0.93],
  rock: {
    left: [[-7.2, -1.2], [-6.0, -0.1], [-4.6, 0.35], [-3.6, 0.0], [-2.9, 0.15], [-2.9, -3.8], [-5.2, -4.6], [-7.6, -3.6]],
    right: [[2.9, 0.15], [3.6, 0.45], [4.4, -0.6], [5.3, -2.0], [6.0, -3.0], [6.5, -3.9], [2.9, -3.8]],
    back: [[-7.6, -3.6], [-5.2, -4.6], [-2.9, -3.8], [2.9, -3.8], [6.5, -3.9], [7.4, -5.6], [8.2, -7.6], [6.8, -9.6], [4.6, -10.8],
      [1.0, -11.9], [-2.6, -11.3], [-5.6, -10.0], [-7.4, -7.6]],
    lintel: [[-2.9, 0.35], [-1.0, 0.55], [1.2, 0.45], [2.9, 0.35], [2.9, -3.8], [-2.9, -3.8]],
    // quote delle cime sopra il suolo (la massa dietro più alta), massi e cespugli in cima: niente profilo a scatola
    tops: { left: 5.6, right: 5.0, back: 7.2, lintel: 5.8 }, opening: 3.3,
    boulders: [[0, -7, 2.2, 1.5], [-4.6, -6.6, 1.6, 1.0], [4.4, -8.2, 1.8, 1.2], [-1.8, -2.2, 1.3, 0.8]],
    bushes: [[-5.6, -1.6, 1.0], [3.9, -1.6, 0.8], [-2.2, -9.6, 1.1], [6.4, -6.0, 0.9], [1.4, -4.6, 0.7], [-6.5, -5.4, 0.9]],
  },
  /** Punto del mondo [est, nord] dalle coordinate del portico (x come in wallFrame: a destra di chi lo guarda). */
  at(x, z) {
    const f = this.facing, O = this.portico;
    return [O[0] - f[1] * x + f[0] * z, O[1] + f[0] * x + f[1] * z];
  },
  /** Sagome della rupe in coordinate del mondo (per la camera e per gli alberi). */
  roofs(y0) {
    const R = this.rock;
    return ['left', 'right', 'back'].map((k) => ({ pts: R[k].map(([x, z]) => this.at(x, z)), top: y0 + R.tops[k] + 1.5 }));
  },
};

/**
 * LA CASCATA DI SAN MICHELE (blocco N2, richiesta del committente): un filo d'acqua che dalla testa del canalone,
 * sotto il ponticello, scende sulla roccia e sui gradoni fino al torrente. Un nastro sottile che segue il terreno,
 * con le strisce di schiuma che scorrono (shader, tempo da update). Una mesh sola, poche centinaia di triangoli.
 */
const Cascata = {
  mesh: null,
  time: { value: 0 },
  build() {
    const G = PENDIO.gully, river = Ravine.river;
    // dalla testa del canalone lungo il suo asse, poi giù verso il torrente
    const pts = [];
    for (let k = 0; k <= 8; k++) pts.push([lerp(G.a[0], G.b[0], k / 8), lerp(G.a[1], G.b[1], k / 8)]);
    let [e, n] = G.b;
    for (let k = 0; k < 60; k++) {
      const q = river.query(e, n);
      if (q.d < 3) break;
      const l = Math.hypot(q.e - e, q.n - n);
      e += ((q.e - e) / l) * 2; n += ((q.n - n) / l) * 2;
      pts.push([e, n]);
    }
    const pos = [], flow = [], col = [], water = new THREE.Color('#8fbcc0');
    let u = 0, prev = null;
    const P = pts.map(([e, n]) => [e, n, Terrain.heightAt(e, n) + 0.12]);
    for (let i = 0; i < P.length; i++) {
      const [e, n, y] = P[i], j = Math.min(i + 1, P.length - 1), h = Math.max(i - 1, 0);
      let te = P[j][0] - P[h][0], tn = P[j][1] - P[h][1];
      const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
      if (prev) u += Math.hypot(e - prev[0], n - prev[1], y - prev[2]);
      const w = lerp(0.35, 0.8, i / P.length), L = [e + tn * w, y, -(n - te * w)], R = [e - tn * w, y, -(n + te * w)];
      if (i) {
        const [pL, pR, pu] = this._last;
        pos.push(...pL, ...pR, ...R, ...pL, ...R, ...L);
        flow.push(-1, pu, 1, pu, 1, u, -1, pu, 1, u, -1, u);
        for (let k = 0; k < 6; k++) col.push(water.r, water.g, water.b);
      }
      this._last = [L, R, u];
      prev = [e, n, y];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.88, roughness: 0.15, metalness: 0.05, depthWrite: false, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec2 aFlow;\nvarying vec2 vFlow;\nvoid main() {\nvFlow = aFlow;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uTime;\nvarying vec2 vFlow;\nvoid main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
  float s = fract(vFlow.y * 0.55 - uTime * 1.6 + sin(vFlow.x * 2.3 + vFlow.y * 0.9) * 0.18);
  float edge = smoothstep(0.55, 1.0, abs(vFlow.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.97, 0.95), clamp(smoothstep(0.62, 0.95, s) * 0.85 + edge * 0.4, 0.0, 1.0));`);
    };
    m.customProgramCacheKey = () => 'cascata';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'cascata';
    this.mesh.renderOrder = 2;
    return this.mesh;
  },
  update(dt) { this.time.value = (this.time.value + dt) % 1000; },
};

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiSanMichele = {

  /**
   * SAN MICHELE DELLE GROTTE (blocco N2; fonti e riferimenti visivi nel README). Oltre il cancello in fondo a
   * Calata Grotte San Michele la terrazza lastricata scende lungo la rupe: verso la gravina il parapetto di conci
   * di tufo con la copertina, curvo dove gira, coi faretti incassati nel muro; verso il prato un cordolo basso;
   * sotto il parapetto i cipressi (foto a 360° del 2016 e Commons). In fondo, nella rupe, il portico: una grotta
   * allargata coi grandi pilastri monolitici e il cancello di ferro; dentro la scala di tufo che sale verso la
   * chiesa (showcaves) e, dietro la grata, l'ossario coi teschi. Dalla fine della terrazza il ponticello ad arco
   * scavalca la testa del canalone, dove scende il filo d'acqua (Cascata). Tutto nello strato dei dettagli.
   */
  sanMichele() {
    const net = this.net, SM = SAN_MICHELE, C = (h) => new THREE.Color(h);
    const nodeAt = (p) => net.nodes.reduce((b, x) => (Math.hypot(x.e - p[0], x.n - p[1]) < Math.hypot(b.e - p[0], b.n - p[1]) ? x : b));
    const G = nodeAt(SM.gate), T = nodeAt(SM.end), span = net.edges.find((x) => x.span);
    if (!span || Math.hypot(G.e - SM.gate[0], G.n - SM.gate[1]) > 2 || Math.hypot(T.e - SM.end[0], T.n - SM.end[1]) > 2) return;
    // il percorso: dal cancello alla fine della terrazza (ricerca in ampiezza sui tratti a piedi), poi il ponticello
    const prev = new Map([[G, null]]), queue = [G];
    while (queue.length && !prev.has(T)) {
      const x = queue.shift();
      for (const ed of x.edges) {
        const y = ed.a === x ? ed.b : ed.a;
        if (ed.walk && !ed.turn && !ed.span && !prev.has(y)) { prev.set(y, { ed, from: x }); queue.push(y); }
      }
    }
    if (!prev.has(T)) return;
    const parts = [];
    for (let x = T; prev.get(x); x = prev.get(x).from) parts.unshift(prev.get(x));
    parts.push({ ed: span, from: span.a === T ? T : span.b });
    const P = [];
    for (const { ed, from } of parts) {
      const S = ed.samples, fw = ed.a === from;
      for (let i = 0; i <= ed.count; i++) {
        if (P.length && i === 0) continue;
        const k = (fw ? i : ed.count - i) * 3;
        P.push({ e: S[k], n: -S[k + 2], y: S[k + 1], bridge: ed.span && i > 0 });
      }
    }
    let uT = 0;
    P.forEach((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.e - a.e, b.n - a.n) || 1;
      p.te = (b.e - a.e) / l; p.tn = (b.n - a.n) / l;
      p.oe = p.tn; p.on = -p.te;                                          // a destra, verso la gravina
      p.u = i ? P[i - 1].u + Math.hypot(p.e - P[i - 1].e, p.n - P[i - 1].n) : 0;
      if (!p.bridge) uT = p.u;
    });
    const lift = CONFIG.city.roadLift, half = (u) => (u < uT - 1 ? 2.2 : u > uT + 2.5 ? 1.25 : lerp(2.2, 1.25, (u - uT + 1) / 3.5));
    // libero dalle altre vie (la Calata San Giovanni Battista che si innesta, la Calata al cancello, la goccia in fondo)
    const own = new Set(parts.map((p) => p.ed)), far = span.a === T ? span.b : span.a, uEnd = P[P.length - 1].u;
    const clear = (e, n, m) => { const c = net.closestSample(e, n, (x) => x.bridge || own.has(x) || (x.turn && far.edges.includes(x) && m > 1)); return !c || c.d - c.edge.width / 2 > m; };
    const at = (p, o, y) => [p.e + p.oe * o, y, -(p.n + p.on * o)];
    const stone = C('#ddd0b0'), cap = C('#ece3cc'), kerb = C('#cdbf9c'), lamp = C('#3c3833'), iron = C('#2b2723');
    const brown = C('#6b3a22'), pale = C('#e7dfcb'), dark = C('#3d3127'), floor = C('#8c7a60');
    const wallInfo = (u0, u1, ga, gb) => [SURF.OLD, ga, ga + 1, u0, SURF.OLD, gb, gb + 1, u1, SURF.OLD, gb, gb + 1, u1, SURF.OLD, ga, ga + 1, u0];
    // stazioni ogni ~1,6 m (più fitte sul ponticello e dove la terrazza gira)
    const st = P.filter((p, i) => i === 0 || i === P.length - 1 || p.bridge || Math.abs(p.u - uT) < 0.01 || i % 2 === 0);

    // 1. lastricato ai lati del nastro della via, fino alla fine della terrazza; e lo slargo davanti al portico
    for (let i = 0; i + 1 < st.length; i++) {
      const A = st[i], B = st[i + 1];
      if (A.u < 2.5 || B.u > uT + 0.01) continue;
      const tb = this.near([A.e, A.n]);
      for (const [o0, o1] of [[1.15, half(A.u)], [-1.15, -2.1]]) {
        const ya = A.y + lift + 0.01, yb = B.y + lift + 0.01, h = 2.2;
        tb.quad(at(A, o0, ya), at(B, o0, yb), at(B, o1, yb), at(A, o1, ya), stone,
          [SURF.PAVE, o0, h, A.u, SURF.PAVE, o0, h, B.u, SURF.PAVE, o1, h, B.u, SURF.PAVE, o1, h, A.u], [0, 1, 0]);
      }
    }
    const pT = st.find((p) => Math.abs(p.u - uT) < 0.01), pB = st.find((p) => p.u > uT + 3.5) ?? st[st.length - 1], yF = pT.y + lift + 0.012;
    const side2 = (p, o) => [p.e + p.oe * o, p.n + p.on * o];
    const court = [side2(pT, -2.1), SM.at(-3.4, 0.4), SM.at(3.9, 0.4), side2(pB, -1.15), side2(pT, -1.15)];
    {
      const tb = this.near(SM.end), V = court.map(([e, n]) => [e, yF, -n]);
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(court.map(([e, n]) => new THREE.Vector2(e, n)), [])) tb.tri(V[a], V[b], V[c], stone, [SURF.PAVE, 0, -2.2, 0], [0, 1, 0]);
    }

    // 2. parapetto verso la gravina (terrazza e ponticello, a destra) e cordolo verso il prato (a sinistra);
    //    sul ponticello anche il parapetto a sinistra. Muri a conci con la copertina; sul ponticello l'arco.
    const ground = st.map((p) => Terrain.heightAt(p.e, p.n));
    const bridge = st.filter((p) => p.bridge || Math.abs(p.u - uT) < 0.01);
    let lo = Infinity, uc = uT;
    for (const p of bridge) { const g = Terrain.heightAt(p.e, p.n); if (g < lo) { lo = g; uc = p.u; } }
    const deck = pT.y, deep = bridge.filter((p) => Terrain.heightAt(p.e, p.n) < deck - 1.4);
    const u1 = deep.length ? Math.min(...deep.map((p) => p.u)) - 0.6 : uc, u2 = deep.length ? Math.max(...deep.map((p) => p.u)) + 0.6 : uc;
    const spring = Math.max(lo + 0.3, deck - 4.6), apex = deck - 0.75, mid = (u1 + u2) / 2, hw = Math.max(0.5, (u2 - u1) / 2);
    const soffit = (u) => (u < u1 || u > u2 ? -Infinity : spring + (apex - spring) * Math.sqrt(Math.max(0, 1 - ((u - mid) / hw) ** 2)));
    const wall = (side, from, to, oIn, oOut, h, faretti) => {
      for (let i = 0; i + 1 < st.length; i++) {
        const A = st[i], B = st[i + 1];
        if (A.u < from || B.u > to + 0.01) continue;
        const tb = this.near([A.e, A.n]), s = side;
        const iA = s * oIn(A.u), iB = s * oIn(B.u), oA = s * oOut(A.u), oB = s * oOut(B.u);
        const mo = (iA + oA) / 2;
        if ([0, 0.5, 1].some((k) => !clear(lerp(A.e + A.oe * mo, B.e + B.oe * mo, k), lerp(A.n + A.on * mo, B.n + B.on * mo, k), 0.45))) continue;
        const tA = A.y + h, tB = B.y + h;
        const bot = (p, o) => { const g = Terrain.heightAt(p.e + p.oe * o, p.n + p.on * o) - 0.4, a = soffit(p.u); return Math.min(p.y - 0.3, a > -Infinity ? Math.max(a, g) : g); };
        const bA = bot(A, oA), bB = bot(B, oB), out = [A.oe * s, 0, -A.on * s];
        tb.quad(at(A, iA, A.y - 0.2), at(B, iB, B.y - 0.2), at(B, iB, tB), at(A, iA, tA), stone, wallInfo(370 + A.u, 370 + B.u, tA, tB), [-out[0], 0, -out[2]]);
        tb.quad(at(A, oA, bA), at(B, oB, bB), at(B, oB, tB), at(A, oA, tA), stone, wallInfo(470 + A.u, 470 + B.u, tA, tB), out);
        const cA = tA + 0.12, cB = tB + 0.12, ci = (o) => o - s * 0.06, co = (o) => o + s * 0.06;
        tb.quad(at(A, ci(iA), cA), at(B, ci(iB), cB), at(B, co(oB), cB), at(A, co(oA), cA), cap, null, [0, 1, 0]);
        tb.quad(at(A, ci(iA), tA), at(B, ci(iB), tB), at(B, ci(iB), cB), at(A, ci(iA), cA), cap, null, [-out[0], 0, -out[2]]);
        tb.quad(at(A, co(oA), tA), at(B, co(oB), tB), at(B, co(oB), cB), at(A, co(oA), cA), cap, null, out);
        if (i === 0 || st[i - 1].u < from) tb.quad(at(A, ci(iA), bA), at(A, co(oA), bA), at(A, co(oA), cA), at(A, ci(iA), cA), stone, null, [-A.te, 0, A.tn]);
        if (i + 2 >= st.length || st[i + 2].u > to + 0.01) tb.quad(at(B, ci(iB), bB), at(B, co(oB), bB), at(B, co(oB), cB), at(B, ci(iB), cB), stone, null, [B.te, 0, -B.tn]);
        // faretti: le griglie rettangolari incassate nel muro, verso la terrazza
        if (faretti && Math.floor(A.u / 4.5) !== Math.floor(B.u / 4.5) && B.u < uT - 1) {
          const q = A, o = iA - s * 0.02, y = q.y + 0.18;
          tb.quad(at(q, o, y), at(q, o, y + 0.2), [q.e + q.oe * o + q.te * 0.4, y + 0.2, -(q.n + q.on * o + q.tn * 0.4)], [q.e + q.oe * o + q.te * 0.4, y, -(q.n + q.on * o + q.tn * 0.4)], lamp, null, [-out[0], 0, -out[2]]);
        }
      }
    };
    wall(1, 1.4, uEnd - 0.6, half, (u) => half(u) + (u > uT + 2.5 ? 0.38 : 0.45), 1.0, true);
    wall(-1, 3, uT - 3.6, () => 2.1, () => 2.35, 0.28, false);                       // cordolo verso il prato
    wall(-1, uT + 3.6, uEnd - 2.8, () => 1.25, () => 1.63, 1.0, false);               // ponticello, lato verso il portico (la goccia gira di qua)
    // l'intradosso dell'arco del ponticello
    for (let i = 0; i + 1 < st.length; i++) {
      const A = st[i], B = st[i + 1], sa = soffit(A.u), sb = soffit(B.u);
      if (sa === -Infinity || sb === -Infinity) continue;
      const tb = this.near([A.e, A.n]);
      tb.quad(at(A, -1.63, sa), at(A, 1.63, sa), at(B, 1.63, sb), at(B, -1.63, sb), C('#bfae8a'), null, [0, -1, 0]);
    }

    // 3. il cancello in fondo alla Calata: due pilastri e le ante aperte, il cartello marrone
    {
      // il cancello sta di traverso tra la Calata che arriva e la terrazza che parte (sulla bisettrice)
      const a = P[0], b = P[Math.min(3, P.length - 1)], cal = G.edges.find((x) => !own.has(x) && x.walk);
      const out = [b.e - a.e, b.n - a.n].map((v) => v / (Math.hypot(b.e - a.e, b.n - a.n) || 1));
      let inn = out;
      if (cal) { const S = cal.samples, k = (cal.a === G ? Math.min(3, cal.count) : cal.count - Math.min(3, cal.count)) * 3, l = Math.hypot(a.e - S[k], a.n + S[k + 2]) || 1; inn = [(a.e - S[k]) / l, (a.n + S[k + 2]) / l]; }
      const dn = [out[0] + inn[0], out[1] + inn[1]], dl = Math.hypot(...dn) || 1, d = [dn[0] / dl, dn[1] / dl], t = [-d[1], d[0]];
      const f = wallFrame(this.near(SM.gate), [a.e, a.n], d), y = a.y;
      const free = (x, m) => clear(a.e + t[0] * x, a.n + t[1] * x, m);
      for (const s of [-1, 1]) {
        let x = 1.75;
        while (x < 3.2 && !free(s * x, 0.35)) x += 0.15;
        if (x >= 3.2) continue;
        f.box(0.46, 2.2, 0.46, pale, s * x, y - 0.1, 0);
        f.box(0.58, 0.14, 0.58, cap, s * x, y + 2.1, 0);
        if (free(s * (x - 0.2), 0.3) && free(s * (x - 0.3) + 0.0, 0.3)) f.add(new THREE.BoxGeometry(0.04, 1.6, 1.3).rotateY(s * 0.35), iron, s * (x - 0.13), y + 0.95, 0.72);
      }
      if (free(2.9, 0.6)) {
        f.box(0.06, 1.35, 0.06, iron, 2.45, y, 0.2); f.box(0.06, 1.35, 0.06, iron, 3.3, y, 0.2);
        f.box(0.98, 0.66, 0.05, brown, 2.88, y + 1.1, 0.24);
        f.box(0.82, 0.3, 0.052, C('#e9dfc8'), 2.88, y + 1.2, 0.245);
      }
    }

    // 4. cipressi sotto il parapetto, verso la gravina; qualche leccio nel canalone
    const cypress = C('#2f472b'), cypress2 = C('#3a5532'), trunk = C('#5a4632'), holm = [C('#4a5a32'), C('#56663a')];
    let k = 0;
    for (const p of st) {
      if (p.u < 12 || p.u > uT - 4 || Math.floor(p.u / 5.5) === k) continue;
      k = Math.floor(p.u / 5.5);
      const o = 5.2 + hash2(k, 7) * 3, e = p.e + p.oe * o, n = p.n + p.on * o, y = Terrain.heightAt(e, n);
      if (y > p.y - 1.2) continue;
      const h = 8.5 + hash2(k, 3) * 3.5, tb = this.near([e, n]);
      tb.addGeometry(new THREE.CylinderGeometry(0.12, 0.18, 1.4, 5).translate(e, y + 0.6, -n), trunk);
      const g = new THREE.LatheGeometry([[0, 0], [0.62, 0.5], [0.88, h * 0.32], [0.62, h * 0.72], [0.14, h * 0.96], [0, h]].map(([r, z]) => new THREE.Vector2(r, z)), 6);
      tb.addGeometry(g.translate(e, y + 0.9, -n), k % 2 ? cypress : cypress2);
    }
    for (const [e, n, h] of [[-72, -168, 6.5], [-77, -176, 5.5], [-72, -178.5, 4.8], [-81, -164, 7]]) this.tree(this.near([e, n]), e, n, h, 2.3, trunk, holm, Math.round(e * n));

    // 5. la rupe col portico: due spalle, la massa dietro e la volta sopra l'apertura (Buildings.rockMass)
    const R = SM.rock, y0 = Terrain.heightAt(...SM.at(0, 1.5)), top = y0 + R.tops.back, W = (ring) => ring.map(([x, z]) => SM.at(x, z));
    const tbR = this.near(SM.portico);
    // la massa dietro e la spalla verso il ponticello scendono nel canalone (base più in basso); ogni massa è fatta di
    // strati che arretrano salendo, come le pareti di tufo, e il fronte del portico resta a piombo
    const crag = (ring, base, top, front) => {
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      const cuts = [base, y0 + (top - y0) * 0.5, y0 + (top - y0) * 0.8, top];
      for (let k = 0; k < 3; k++) {
        const f = 1 - k * 0.14, r = ring.map(([x, z]) => (front && z > -0.1 && k < 2 ? [x, z] : [cx + (x - cx) * f, cz + (z - cz) * f - k * 0.5]));
        Buildings.rockMass(tbR, W(r), cuts[k] - (k ? 0.25 : 0), cuts[k + 1]);
      }
    };
    for (const key of ['left', 'right', 'back']) crag(R[key], y0 - (key === 'left' ? 1.2 : 4.5), y0 + R.tops[key], key !== 'back');
    Buildings.rockMass(tbR, W(R.lintel), y0 + R.opening, y0 + R.tops.lintel);
    for (const [x, z, r, h] of R.boulders) {
      const key = z < -3.8 ? 'back' : 'lintel', b = Array.from({ length: 6 }, (_, k) => [x + Math.cos(k * 1.05 + x) * r * (0.75 + hash2(k, z * 7) * 0.4), z + Math.sin(k * 1.05 + x) * r * (0.75 + hash2(k, x * 5) * 0.4)]);
      Buildings.rockMass(tbR, W(b), y0 + R.tops[key] - 0.4, y0 + R.tops[key] + h);
    }
    for (const [x, z, r] of R.bushes) {
      const [e, n] = SM.at(x, z), key = z < -3.8 ? 'back' : x < -2.9 ? 'left' : x > 2.9 ? 'right' : 'lintel';
      tbR.addGeometry(new THREE.IcosahedronGeometry(r, 0).scale(1.2, 0.7, 1.1).translate(e, y0 + R.tops[key] + r * 0.35, -n), hash2(x, z) > 0.5 ? C('#5b6a36') : C('#6c7a40'));
    }
    const f = wallFrame(tbR, SM.portico, SM.facing);
    // dentro: fondo, soffitto e pareti in ombra, pavimento di terra battuta
    f.box(5.76, 0.04, 3.9, floor, 0, y0 - 0.02, -1.9);
    f.add(new THREE.PlaneGeometry(5.8, R.opening + 0.2), dark, 0, y0 + R.opening / 2, -3.76);
    f.add(new THREE.PlaneGeometry(5.8, 4.2).rotateX(Math.PI / 2), dark, 0, y0 + R.opening, -1.75);
    for (const s of [-1, 1]) f.add(new THREE.PlaneGeometry(4.2, R.opening + 0.2).rotateY(-s * Math.PI / 2), dark, s * 2.86, y0 + R.opening / 2, -1.75);
    // i pilastri monolitici, chiari, e la trave di roccia sopra
    for (const s of [-1, 1]) f.box(0.78, R.opening + 0.25, 0.78, pale, s * 1.2, y0 - 0.1, -0.15);
    f.box(6.1, 0.35, 0.55, C('#d8cdb2'), 0, y0 + R.opening - 0.05, 0.05);
    // il cancello di ferro dietro i pilastri
    for (let x = -2.78; x <= 2.79; x += 0.19) f.box(0.035, 2.55, 0.035, iron, x, y0, -1.15);
    for (const y of [0.12, 1.25, 2.5]) f.box(5.6, 0.06, 0.06, iron, 0, y0 + y, -1.15);
    // la scala di tufo che sale verso la chiesa, e il passaggio stretto in alto
    for (let s = 0; s < 6; s++) f.box(1.3, 0.2 * (s + 1), 0.32, C('#cdbd98'), 1.55, y0, -1.8 - s * 0.32);
    f.add(new THREE.PlaneGeometry(1.0, 2.0), C('#1f1812'), 1.55, y0 + 1.2 + 1.0, -3.74);
    // l'ossario: dietro la grata, nella campata sinistra, il mucchio di teschi e di ossa
    f.box(1.4, 0.55, 0.3, C('#cdbd98'), -2.05, y0, -1.55);
    for (let x = -2.7; x <= -1.39; x += 0.16) f.box(0.03, R.opening - 0.6, 0.03, iron, x, y0 + 0.55, -1.55);
    const bone = [C('#efe6cf'), C('#e2d6b8'), C('#d6c8a6')], rnd = rng(1799);
    for (let q = 0; q < 42; q++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()), x = -2.1 + Math.cos(a) * r * 0.7, z = -2.85 + Math.sin(a) * r * 0.75;
      const y = y0 + 0.08 + (1 - r * r) * 0.9 + rnd() * 0.08;
      f.add(new THREE.IcosahedronGeometry(0.1, 0).scale(1, 0.85, 1.15).rotateY(rnd() * TAU), bone[q % 3], x, y, z);
    }
    for (let q = 0; q < 8; q++) f.add(new THREE.BoxGeometry(0.42, 0.04, 0.04).rotateY(rnd() * TAU).rotateZ((rnd() - 0.5) * 0.6), bone[1], -2.1 + (rnd() - 0.5) * 1.1, y0 + 0.15 + rnd() * 0.5, -2.85 + (rnd() - 0.5) * 1.0);
    this.keepOut.push({ M: SM.portico, n: SM.facing, half: 4, top: top + 1 });
  },
};

export { Cascata, SAN_MICHELE, metodiSanMichele };
