// Area Quercus, la masseria all'ingresso del bosco e il Torrente Pentecchia (15/12/2026, branch bosco-reale).
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { DATA, GEO } from './dati.js';
import { Terrain } from './terreno.js';
import { CanyonNord } from './canyon-nord.js';
import { Muri } from './muri.js';

/**
 * Da GEO.bosco.luoghi (tools/genera_dati.py, `bosco_luoghi`): muri, siepi, pista e alberi isolati di Quercus dalla CTR 472012 (volo 2006);
 * struttura coi teloni verdi, volume isolato, alberelli del piazzale e lampioni dagli scatti 1–9 del committente (Earth giugno 2024, Street
 * View 2012). I suoli (ghiaia, prato, pista, sterrati, spiazzi) li disegna lo shader dei campi (src/campi.js), gli edifici sono quelli dei
 * riquadri. INDICATIVI: altezze, specie, passo degli alberi, posto esatto dei teloni e dei lampioni; della masseria tutto tranne le
 * sagome (Earth dall'alto); del torrente l'andamento ai lati della strada. Tutto nella mesh dei riquadri: niente draw call in più.
 */
const LuoghiBosco = {
  /** [muri, tetto] degli edifici con questi nomi (Earth e Street View). */
  TINTE: { 'Area Quercus': ['#ece8dd', '#b08a72'], Masseria: ['#e9e4d8', '#b4694c'], 'Masseria a corte': ['#e6dfd0', '#e2ded4'], 'Capannone della masseria': ['#dfdcd3', '#dfe1e2'] },

  pal() {
    const C = (h) => new THREE.Color(h);
    return this._pal ??= { muro: C('#e9e5da'), cima: C('#d8d2c4'), cemento: C('#b8b2a4'), siepe: C('#48652f'), siepeSu: C('#5f7f3c'), gomma: C('#33312f'), ferro: C('#4b5350'), telo: C('#3f7d4c'), teloSu: C('#e6e6e0'),
      globo: C('#f4efdc'), secco: C('#c6bba0'), tronco: C('#6b4a33'), chioma: ['#5f7a38', '#6d8641', '#557034'].map(C), chiomaSu: ['#86a052', '#93ab5c', '#7b9549'].map(C), coppi: C('#b4694c') };
  },

  build(t, tb, Tiles, far = false) {
    if (t.n0 > -1380 || t.n1 < -1890 || t.e1 < -120 || far === 'molto') return;
    const L = GEO.bosco?.luoghi;
    if (!L) return;
    if (t.n0 < -1680 && t.e0 < 200) this._quercus(t, tb, Tiles, far, L);
    if (t.e1 > 250 && t.e0 < 470) this._masseria(t, tb, Tiles, far, L.masseria);
    this._torrente(t, tb, Tiles, far, L);
  },

  _libero: (e, n, gap) => Terrain.conformer.clearance(e, n) > gap,

  /** La linea a tratti, senza i pezzi a meno di `gap` m da strade e sentieri (dove il sentiero passa, il muro si apre). */
  _tratti(flat, gap = 0.9) {
    const cache = this._linee ??= new Map();
    if (cache.has(flat)) return cache.get(flat);
    const out = [], P = DATA.pairs(flat);
    let corre = null;
    for (let i = 0; i + 1 < P.length; i++) {
      const [A, B] = [P[i], P[i + 1]], m = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 1.5)), q = (k) => [A[0] + ((B[0] - A[0]) * k) / m, A[1] + ((B[1] - A[1]) * k) / m];
      for (let k = 0; k < m; k++) {
        const a = q(k), b = q(k + 1);
        if (![a, b, q(k + 0.5)].every((x) => this._libero(...x, gap))) { corre = null; continue; }
        if (!corre) out.push(corre = [a, b]);
        else if (k) corre[corre.length - 1] = b; else corre.push(b);
      }
    }
    cache.set(flat, out);
    return out;
  },

  _quercus(t, tb, Tiles, far, L) {
    const p = this.pal(), P = (f) => DATA.pairs(f), F = Tiles.formeCampo(), qui = (e, n) => Tiles.at(e, n) === t;
    // assi dell'area: u lungo l'edificio, verso il piazzale (nord-est); v verso la strada dell'anello (nord-ovest)
    const u = [0.735, 0.678], v = [-0.678, 0.735], at = (o, a, b) => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b];
    for (const m of L.muri.flatMap((f) => this._tratti(f))) Muri.muro(tb, m, t, Tiles, far, { alto: 0.9, spess: 0.15, colore: p.muro, cima: p.cima, passo: 6 });
    for (const m of L.siepi.flatMap((f) => this._tratti(f, 1.1))) Muri.muro(tb, m, t, Tiles, far, { alto: 0.95, spess: 0.45, colore: p.siepe, cima: p.siepeSu, passo: 6 });
    for (const [x, y] of DATA.pairs(L.alberi)) CanyonNord._albero(t, tb, Tiles, F, 'pino', x, y, hash2(x * 7, y * 3), hash2(x * 3, y * 5), far);
    // cipressi e pini fra il cortile dell'edificio e la strada, e dietro la struttura coi teloni
    const pista = P(L.pista), o = Plane.centroid(pista), E = [105.1, -1795.4];        // centro della pista e dell'edificio
    for (let k = 0; k < 9; k++) {
      const [x, y] = at(E, -17 + k * 4.2, -15.5 + (k % 2) * 0.8);
      CanyonNord._albero(t, tb, Tiles, F, k % 4 === 3 ? 'pino' : 'cipresso', x, y, hash2(k, 71), hash2(k, 29) * 0.7, far);
    }
    if (qui(...at(E, 0, -9))) {                                                        // struttura coi teloni verdi su zoccolo di cemento
      const c = at(E, -1, -9), g = Terrain.heightAt(...c);
      tb.box(c[0], c[1], g - 0.8, 15, 1.5, 4.6, u, p.cemento);
      tb.box(c[0], c[1], g + 0.7, 14.6, 1.9, 4.2, u, p.telo);
      tb.box(c[0], c[1], g + 2.6, 15.4, 0.16, 5, u, p.teloSu);
    }
    const iso = [123.6, -1711.6];                                                      // il volume chiaro isolato oltre la strada
    if (qui(...iso)) tb.box(iso[0], iso[1], Terrain.heightAt(...iso) - 1, 9, 4.2, 4.4, v, p.muro);
    if (far) return;
    this._facciate(t, tb, Tiles);
    // ringhiera sui muri dei campetti
    for (const R of L.muri.flatMap((f) => this._tratti(f))) {
      for (let i = 0; i + 1 < R.length; i++) {
        const A = R[i], B = R[i + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(l / 6));
        for (let q = 0; q < k; q++) {
          const a = [A[0] + ((B[0] - A[0]) * q) / k, A[1] + ((B[1] - A[1]) * q) / k], b = [A[0] + ((B[0] - A[0]) * (q + 1)) / k, A[1] + ((B[1] - A[1]) * (q + 1)) / k];
          if (!qui(...a)) continue;
          const ya = this._cima(a, A, B) + 0.9, yb = this._cima(b, A, B) + 0.9, N = [-(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
          tb.box(a[0], a[1], ya - 0.1, 0.07, 1.05, 0.07, [1, 0], p.ferro);
          for (const h of [0.45, 0.88]) for (const s of [1, -1]) tb.quad([a[0], ya + h, -a[1]], [b[0], yb + h, -b[1]], [b[0], yb + h + 0.06, -b[1]], [a[0], ya + h + 0.06, -a[1]], p.ferro, null, N.map((x) => x * s));
        }
      }
    }
    // pista: il bordo di gomme nere come cordolo continuo, e le due isole d'erba
    Muri.muro(tb, [...pista, pista[0]], t, Tiles, false, { alto: 0.32, spess: 0.28, colore: p.gomma, cima: p.gomma, passo: 8 });
    for (const s of [-7, 6.5]) {
      const c = at(o, 0, s);
      if (!qui(...c)) continue;
      const g = Terrain.heightAt(...c);
      tb.box(c[0], c[1], g - 0.4, 2.8, 0.72, 5.6, u, p.gomma);
      tb.box(c[0], c[1], g + 0.3, 2.2, 0.1, 5, u, p.siepeSu);
    }
    // alberelli del piazzale in tre file (Earth: 6, 6 e 3) e lampioni a globo lungo l'anello
    for (const [a, da, n] of [[11, -16, 6], [27, -16, 6], [43, 0, 3]]) for (let k = 0; k < n; k++) {
      const [x, y] = at(o, a, da + k * 5.4), h = hash2(a, k);
      if (!qui(x, y) || !this._libero(x, y, 2)) continue;
      const g = Terrain.heightAt(x, y), i = Math.floor(h * 2.99);
      Tiles.put(tb, F.tronco, p.tronco, x, g - 0.2, y, 0.6, 1.9, 0.6, h * 6);
      Tiles.put(tb, F.chioma, p.chioma[i], x, g + 2.3 + h * 0.3, y, 1.15, 1, 1.15, h * 6, p.chiomaSu[i]);
    }
    for (const [a, b] of [[8, 19.5], [22, 19], [36, 18], [-12, 15]]) {
      const [x, y] = at(o, a, b);
      if (!qui(x, y) || !this._libero(x, y, 0.6)) continue;
      const g = Terrain.heightAt(x, y);
      tb.box(x, y, g - 0.3, 0.1, 3.6, 0.1, [1, 0], p.ferro);
      tb.box(x, y, g + 3.3, 0.42, 0.42, 0.42, u, p.globo);
    }
  },

  /** L'edificio di Quercus: cornicione, porte e finestre sui quattro lati (Street View 2012: un piano, bianco; il passo delle aperture è INDICATIVO). */
  _facciate(t, tb, Tiles) {
    const b = t.buildings.find((x) => x.name === 'Area Quercus'), p = this.pal(), C = this._cv ??= { vetro: new THREE.Color('#3d4a4f'), legno: new THREE.Color('#6b4b34') };
    if (!b) return;
    const R = Plane.signedArea(b.rings[0]) > 0 ? b.rings[0] : [...b.rings[0]].reverse(), g = Math.max(...b.ground[0]);
    R.forEach((A, i) => {
      const B = R[(i + 1) % R.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], o = [u[1], -u[0]], m = Math.max(1, Math.floor(l / 3.4));
      const V = (s, y, d) => [A[0] + u[0] * s + o[0] * d, y, -(A[1] + u[1] * s + o[1] * d)], lastra = (s0, s1, y0, y1, d, c) => tb.quad(V(s0, y0, d), V(s1, y0, d), V(s1, y1, d), V(s0, y1, d), c, null, [o[0], 0, -o[1]]);
      lastra(0, l, b.top - 0.55, b.top - 0.1, 0.12, p.cima);
      for (let k = 0; k < m; k++) {
        const c = ((k + 0.5) * l) / m, porta = k % 3 === 1;
        lastra(c - 0.75, c + 0.75, porta ? g + 0.02 : g + 0.95, g + 2.55, 0.05, p.cima);
        lastra(c - 0.6, c + 0.6, porta ? g + 0.05 : g + 1.08, g + 2.42, 0.08, porta ? C.legno : C.vetro);
      }
    });
  },

  /** Quota più alta ai due lati di un muro, come in Muri.muro. */
  _cima(q, A, B) {
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, o = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l];
    return Math.max(...[-1.2, 0, 1.2].map((d) => Terrain.heightAt(q[0] + o[0] * d, q[1] + o[1] * d)));
  },

  _masseria(t, tb, Tiles, far, M) {
    const p = this.pal(), F = Tiles.formeCampo();
    for (const m of M.muri.flatMap((f) => this._tratti(f))) Muri.muro(tb, m, t, Tiles, far, { alto: 1.1, spess: 0.2, colore: p.secco, cima: p.cima, passo: 7 });
    // barriera di cipressi attorno al complesso a corte e lungo la strada
    M.cipressi.forEach((f, r) => {
      const R = DATA.pairs(f);
      for (let i = 0; i + 1 < R.length; i++) {
        const [A, B] = [R[i], R[i + 1]], l = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.round(l / 4.2));
        for (let k = 0; k < n; k++) {
          const h = hash2(r * 31 + i, k), e = A[0] + ((B[0] - A[0]) * k) / n, y = A[1] + ((B[1] - A[1]) * k) / n;
          if (far && k & 1) continue;
          CanyonNord._albero(t, tb, Tiles, F, h < 0.14 ? 'foglia' : 'cipresso', e, y, h, hash2(k, r + 17), far);
        }
      }
    });
    // il corpo più alto, coi muri rossi, sulla terrazza dell'edificio a corte (Earth)
    const a = (M.ang * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], x = -22.5, y = 29, c = [M.o[0] + u[0] * x - u[1] * y, M.o[1] + u[1] * x + u[0] * y];
    if (Tiles.at(...c) === t) tb.box(c[0], c[1], Terrain.heightAt(...c) + 4, 6.4, 3.6, 8, u, p.coppi);
  },

  /** Torrente Pentecchia: la fascia verde (il suolo è dello shader), con pioppi, salici e cespugli sparsi sulle due rive. */
  _torrente(t, tb, Tiles, far, L) {
    const R = DATA.pairs(L.torrente), p = this.pal(), F = Tiles.formeCampo();
    for (let i = 0, q = 0; i + 1 < R.length; i++) {
      const A = R[i], B = R[i + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), o = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l];
      for (let s = 0; s < l; s += 6.5, q++) {
        const h1 = hash2(q, 91), h2 = hash2(q, 37), d = (q & 1 ? 1 : -1) * (2.5 + h2 * 4), e = A[0] + ((B[0] - A[0]) * s) / l + o[0] * d, n = A[1] + ((B[1] - A[1]) * s) / l + o[1] * d;
        if (h1 > 0.82 || (far && q % 3)) continue;
        if (h1 < 0.5) CanyonNord._albero(t, tb, Tiles, F, 'foglia', e, n, h1, h2, far);
        else if (!far && Tiles.at(e, n) === t && this._libero(e, n, 2.2)) {
          const k = Math.floor(h2 * 2.99);
          Tiles.put(tb, F.chioma, p.chioma[k], e, Terrain.heightAt(e, n) + 0.5, n, 1.7, 1, 1.5, h1 * 6, p.chiomaSu[k]);
        }
      }
    }
  },
};

export { LuoghiBosco };
