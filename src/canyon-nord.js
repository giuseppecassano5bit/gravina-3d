// Dal Ponte Acquedotto allo Stadio (14/12/2026, branch canyon-nord-ponte): muri di Via giudice Montea, boschi, Pineta di Parco Robinson, rocce.
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { DATA, GEO } from './dati.js';
import { Terrain } from './terreno.js';
import { Buildings } from './edifici.js';
import { Tufara } from './tufara.js';
import { Muri } from './muri.js';

/**
 * Dalla CTR 454132: il «muro sostegno» sul ciglio fra il ponte e il Belvedere (qui il parapetto, portato sul bordo della via del diorama)
 * e il «muro in calce» dell'orto davanti alle case. Il parapetto e il muro si vedono nella Foto 4 del committente (Google Earth 3D,
 * giugno 2024). INDICATIVE le altezze: 0,9 e 2 m.
 * Da GEO.canyon_nord (CTR): contorno dei boschi di conifere e di latifoglie, alberi isolati (la Pineta) e linee «roccia affiorante».
 * INDICATIVI: passo, altezza e specie degli alberi; dalle Foto 2 e 3 i cipressi fitti vicino al ponte, pini e cipressi verso lo stadio.
 * Tutto nella mesh dei riquadri, quindi si scarica e si rifà con loro.
 */
const CanyonNord = {
  PASSO: 7,               // m: fra un albero e l'altro nei boschi
  ZONA: [-345, 225, 285, 790],
  count: { alberi: 0, gradoni: 0 },
  /** La Roccia dell'amore, nell'ansa del torrente: la CTR del 2006 la dà a conifere, nella Foto 3 (2024) è roccia nuda. Contorno a occhio. */
  ROCCIA: [[-2, 440], [10, 425], [8, 405], [-13, 388], [-27, 375], [-50, 368], [-78, 380], [-85, 397], [-72, 415], [-50, 438], [-27, 449]],
  ORTO: [[31.2, 281.3], [31.3, 264], [31.4, 254.6], [35, 254.2]],

  pal() {
    const C = (h) => new THREE.Color(h);
    return this._pal ??= { muro: C('#e0d7c0'), cima: C('#ece5d2'), tronco: C('#6b4a33'), secco: C('#c9bfa6'), siepe: C('#3d5a2c'), siepeSu: C('#567a3a'), ghiaia: C('#d9cba9'),
      pino: ['#3f5a30', '#4a6536', '#45602f'].map(C), pinoSu: ['#6a8248', '#74894c', '#627b44'].map(C), cipresso: ['#2c4029', '#32482d', '#2a3d2b'].map(C), cipressoSu: ['#4b6340', '#546c44', '#475d40'].map(C),
      foglia: ['#56702f', '#627a38', '#4f6a34'].map(C), fogliaSu: ['#88a04c', '#94a856', '#7f984a'].map(C) };
  },

  /** Il filo del parapetto: il bordo a valle (ovest) di Via giudice Montea dal ponte al Belvedere, 40 cm fuori dalla carreggiata. */
  _parapetto(net) {
    return this._filo ??= net.edges.filter((x) => x.name === 'Via giudice Montea' && x.samples[0] > 0 && x.samples[0] < 40).map((x) => {
      const S = x.samples, P = [], w = x.width / 2 + 0.42;
      for (let i = 0; i <= x.count; i += 6) {
        const a = Math.max(0, i - 2) * 3, b = Math.min(x.count, i + 2) * 3, l = Math.hypot(S[b] - S[a], S[b + 2] - S[a + 2]) || 1, te = (S[b] - S[a]) / l, tn = -(S[b + 2] - S[a + 2]) / l, v = -Math.sign(tn) || 1;
        const p = [S[i * 3] + tn * v * w, -S[i * 3 + 2] - te * v * w];
        if (p[1] > 172 && p[1] < 282.5) P.push(p);
      }
      return P;
    });
  },

  /** Contorni con l'ingombro: `pino` (conifere della CTR più la Pineta di OSM) e `foglia`. */
  _contorni() {
    return this._boschi ??= (() => {
      const G = GEO.canyon_nord, fai = (L) => L.map((a) => { const r = a.map((x) => DATA.pairs(x)); return { r, bb: Plane.bbox(r[0]) }; });
      return G ? { pino: [...fai(G.conifere), ...(GEO.m2?.robinson?.length ? fai([[GEO.m2.robinson]]) : [])], foglia: fai(G.latifoglie) } : { pino: [], foglia: [] };
    })();
  },
  _dentro(L, e, n) {
    return L.some(({ r, bb }) => e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3] && Plane.contains(r[0], e, n) && !r.slice(1).some((b) => Plane.contains(b, e, n)));
  },
  /** 'pino', 'foglia' o null: il bosco nel punto. Lì niente macchia sparsa (Scenery.trees). */
  bosco(e, n) {
    const [a, b, c, d] = this.ZONA;
    if (e < a || e > b || n < c || n > d || Plane.contains(this.ROCCIA, e, n)) return null;
    const B = this._contorni();
    return this._dentro(B.pino, e, n) ? 'pino' : this._dentro(B.foglia, e, n) ? 'foglia' : null;
  },

  /** Un albero: pino a ombrello, cipresso o latifoglia. Da lontano la sola chioma di 4 triangoli. */
  _albero(t, tb, Tiles, F, specie, e, n, h1, h2, far) {
    const pal = this.pal(), s = 0.85 + 0.4 * h2, k = Math.floor(h1 * 2.99), raggio = specie === 'cipresso' ? 1.1 * s : specie === 'pino' ? 3 * s : 2.7 * s;
    if (Tiles.at(e, n) !== t || Terrain.conformer.clearance(e, n) < raggio + 0.7 || Buildings.occupied(e, n) || this._daiMuri(e, n) < (specie === 'cipresso' ? 1.1 : 1.5)) return;
    const g = Terrain.heightAt(e, n), rot = h1 * 6;
    const [sotto, sopra, y, w, h, tr] = specie === 'cipresso' ? [pal.cipresso, pal.cipressoSu, 6.6 * s, 1.35 * s, 6.2 * s, 1.2 * s] : specie === 'pino' ? [pal.pino, pal.pinoSu, 6.6 * s, 3 * s, 1.9 * s, 6 * s] : [pal.foglia, pal.fogliaSu, 3.6 * s, 2.7 * s, 2.3 * s, 2.4 * s];
    if (far) { Tiles.put(tb, F.lontana, sotto[k], e, g + y, n, w * 1.15, h * 0.85, w * 1.15, rot, sopra[k]); return; }
    Tiles.put(tb, F.tronco, pal.tronco, e, g - 0.3, n, 1.4, tr + 0.3, 1.4, rot);
    Tiles.put(tb, specie === 'cipresso' ? Tiles.treeShapes().round : F.chioma, sotto[k], e, g + y, n, w, h, w, rot, sopra[k]);
    this.count.alberi++;
  },

  /** Distanza di (e, n) dal sentiero terrazzato e dai suoi muretti (Infinity lontano dal ponte): lì niente alberi. */
  _daiMuri(e, n) {
    if (e < -32 || e > 86 || n < 213 || n > 337) return Infinity;
    const L = this._linee ??= [...GEO.canyon_nord.muri.map((m) => m[1]), GEO.canyon_nord.sentiero].flatMap((f) => { const p = DATA.pairs(f); return p.slice(1).map((q, i) => [p[i], q]); });
    let d = Infinity;
    for (const [[ae, an], [be, bn]] of L) {
      const u = be - ae, v = bn - an, k = Math.min(1, Math.max(0, ((e - ae) * u + (n - an) * v) / (u * u + v * v || 1)));
      d = Math.min(d, Math.hypot(e - ae - u * k, n - an - v * k));
    }
    return d;
  },

  /**
   * Muri della CTR attorno al ponte e il sentiero terrazzato sotto la strada (Foto 1 del 15/12/2026). Il sentiero è una soletta bassa
   * che spiana il pendio; INDICATIVI altezze e larghezza (1,4 m). Da lontano solo i muri lungo la strada.
   */
  _terrazzi(t, tb, Tiles, far, ovest = false) {
    const pal = this.pal(), STILE = [{ alto: 0.45, spess: 0.22, colore: pal.secco, cima: pal.secco }, { alto: 0.75, spess: 0.2, colore: pal.muro, cima: pal.cima }, { alto: 0.9, spess: 0.16, colore: pal.muro, cima: pal.cima }];
    for (const [tipo, f] of ovest ? GEO.canyon_nord.muri_ovest : GEO.canyon_nord.muri) if (!far || tipo) Muri.muro(tb, DATA.pairs(f), t, Tiles, far, { ...STILE[tipo], passo: 4 });
    if (!far && ovest) for (const f of GEO.canyon_nord.sentieri_ovest ?? []) Muri.muro(tb, DATA.pairs(f), t, Tiles, far, { alto: 0.06, spess: 0.6, colore: pal.secco, cima: pal.ghiaia, passo: 3 });
    if (!far && !ovest) Muri.muro(tb, DATA.pairs(GEO.canyon_nord.sentiero), t, Tiles, far, { alto: 0.07, spess: 0.7, colore: pal.secco, cima: pal.ghiaia, passo: 3 });
  },

  /** Il Parco Robinson della CTR: [siepi, muri, poligoni senza alberi, piazzetta, conca], con gli ingombri. */
  _parco() {
    return this._p ??= (() => {
      const P = GEO.canyon_nord?.parco;
      if (!P) return null;
      const anelli = P.libero.map((f) => { const r = DATA.pairs(f); return { r, bb: Plane.bbox(r) }; });
      const seg = [...P.muri, ...P.siepi].flatMap((f) => { const p = DATA.pairs(f); return p.slice(1).map((q, i) => [p[i], q]); });
      const conca = DATA.pairs(P.conca);
      return { siepi: P.siepi.map((f) => DATA.pairs(f)), muri: P.muri.map((f) => DATA.pairs(f)), anelli, seg, conca, concaBB: Plane.bbox(conca) };
    })();
  },
  /** Vero se in (e, n) nel parco non va un albero: piazzetta, aiuole, a meno di 1,5 m da siepi e muri delle terrazze. */
  _nelGiardino(e, n) {
    const P = this._parco();
    if (!P || e < 25 || e > 245 || n < 495 || n > 620) return false;
    if (P.anelli.some(({ r, bb }) => e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3] && Plane.contains(r, e, n))) return true;
    return P.seg.some(([[ae, an], [be, bn]]) => {
      const u = be - ae, v = bn - an, k = Math.min(1, Math.max(0, ((e - ae) * u + (n - an) * v) / (u * u + v * v || 1)));
      return Math.hypot(e - ae - u * k, n - an - v * k) < 1.5;
    });
  },
  /**
   * Siepi delle aiuole e muri delle terrazze del Parco Robinson (CTR). INDICATIVE le altezze: siepe 0,55 m, muro 0,9 m. Da lontano
   * solo i muri.
   */
  _giardino(t, tb, Tiles, far) {
    const P = this._parco(), pal = this.pal();
    if (!P) return;
    if (!far) for (const L of P.siepi) Muri.muro(tb, L, t, Tiles, far, { alto: 0.55, spess: 0.3, colore: pal.siepe, cima: pal.siepeSu, passo: 4 });
    for (const L of P.muri) Muri.muro(tb, L, t, Tiles, far, { alto: 0.9, spess: 0.18, colore: pal.muro, cima: pal.cima, passo: 4 });
  },

  /**
   * La conca sotto le case di Via Menini (CTR: area incolto, tre alberi soli nel 2006). Nella Foto 3 la roccia nuda al centro, alberi
   * e macchia sui bordi e al piede delle pareti e delle case: un albero ogni 9 m circa, più fitti verso il contorno. INDICATIVO.
   */
  _conca(t, tb, Tiles, far) {
    const P = this._parco(), F = Tiles.formeCampo();
    if (!P) return;
    const [a, b, c, d] = P.concaBB, p = 6;
    for (let j = Math.floor(Math.max(c, t.n0) / p); j * p < Math.min(d, t.n1); j++) {
      for (let i = Math.floor(Math.max(a, t.e0) / p); i * p < Math.min(b, t.e1); i++) {
        const h1 = hash2(i * 17 + 3, j * 23 + 9), h2 = hash2(i * 7 + 19, j * 3 + 41);
        const e = (i + 0.5 + (h1 - 0.5) * 0.8) * p, n = (j + 0.5 + (h2 - 0.5) * 0.8) * p;
        if (Tiles.at(e, n) !== t || !Plane.contains(P.conca, e, n) || this.bosco(e, n)) continue;
        let bordo = Infinity;
        for (let k = 0; k < P.conca.length; k++) {
          const [ae, an] = P.conca[k], [be, bn] = P.conca[(k + 1) % P.conca.length], u = be - ae, v = bn - an, q = Math.min(1, Math.max(0, ((e - ae) * u + (n - an) * v) / (u * u + v * v)));
          bordo = Math.min(bordo, Math.hypot(e - ae - u * q, n - an - v * q));
        }
        const prob = bordo < 12 ? 0.55 : 0.12;                                    // al centro la roccia nuda
        if (hash2(i * 5 + 1, j * 13 + 7) > prob || (far && (i + j) & 1) || (!far && Tiles.light && (i + 2 * j) % 3 === 0)) continue;
        const s = hash2(i * 3 + 11, j * 5 + 2);
        this._albero(t, tb, Tiles, F, s < 0.35 ? 'cipresso' : s < 0.6 ? 'pino' : 'foglia', e, n, h1, h2, far);
      }
    }
  },

  /** I boschi del riquadro: griglia scomposta, più gli alberi isolati della CTR. Sul telefono due su tre; da lontano uno su due. */
  _piante(t, tb, Tiles, far) {
    const p = this.PASSO, [a, b, c, d] = this.ZONA, F = Tiles.formeCampo(), M = GEO.m2 ?? {};
    const radure = [[M.giochi, 11], [M.busto?.length ? Plane.centroid(DATA.pairs(M.busto)) : null, 7], [M.fontanella, 4], [M.riparo, 5]].filter(([q]) => q);
    const libero = (e, n) => !radure.some(([q, r]) => Math.hypot(q[0] - e, q[1] - n) < r) && !this._nelGiardino(e, n);
    for (let j = Math.floor(Math.max(c, t.n0) / p) - 1; j * p < Math.min(d, t.n1) + p; j++) {
      for (let i = Math.floor(Math.max(a, t.e0) / p) - 1; i * p < Math.min(b, t.e1) + p; i++) {
        const h1 = hash2(i * 13 + 7, j * 29 + 5), h2 = hash2(i * 5 + 31, j * 11 + 3);
        if (h1 > 0.94 || (far && (i + j) & 1) || (!far && Tiles.light && (i + 2 * j) % 3 === 0)) continue;
        const e = (i + (h1 - 0.5) * 0.75) * p, n = (j + (h2 - 0.5) * 0.75) * p;
        if (Tiles.at(e, n) !== t) continue;
        const B = this.bosco(e, n);
        if (!B || !libero(e, n)) continue;
        const cipressi = n < 385 ? 0.72 : 0.3;                              // Foto 3: presso il ponte quasi solo cipressi
        this._albero(t, tb, Tiles, F, B === 'foglia' ? 'foglia' : hash2(i * 3 + 1, j * 7 + 13) < cipressi ? 'cipresso' : 'pino', e, n, h1, h2, far);
      }
    }
    for (const [e, n] of this._isolati ??= GEO.canyon_nord ? DATA.pairs(GEO.canyon_nord.alberi) : []) {
      if (Tiles.at(e, n) !== t || this.bosco(e, n) || !libero(e, n)) continue;
      this._albero(t, tb, Tiles, F, hash2(Math.round(e * 10), 3) < 0.3 ? 'cipresso' : 'pino', e, n, hash2(Math.round(e * 10), Math.round(n * 10)), hash2(Math.round(n * 10), Math.round(e * 10)), far);
    }
  },

  /** `PARETE`: il tipo di superficie della roccia (riquadri.js). */
  build(t, tb, Tiles, PARETE, far = false) {
    const [a, b, c, d] = this.ZONA;
    if (GEO.canyon_nord && t.e0 < b && t.e1 > a && t.n0 < d && t.n1 > c) {
      if (!far) this.count.gradoni += Tufara.rocce(t, tb, Tiles, PARETE, GEO.canyon_nord.gradoni);
      this._piante(t, tb, Tiles, far);
    }
    if (GEO.canyon_nord && t.e0 < 245 && t.e1 > 25 && t.n0 < 620 && t.n1 > 378) { this._giardino(t, tb, Tiles, far); this._conca(t, tb, Tiles, far); }
    if (GEO.canyon_nord && t.e0 < 86 && t.e1 > -32 && t.n0 < 337 && t.n1 > 213) this._terrazzi(t, tb, Tiles, far);
    if (GEO.canyon_nord && t.e0 < -62 && t.e1 > -250 && t.n0 < 352 && t.n1 > 190) this._terrazzi(t, tb, Tiles, far, true);   // la sponda ovest
    if (t.e0 > 60 || t.e1 < 0 || t.n0 > 300 || t.n1 < 165) return;
    const pal = this.pal();
    for (const P of this._parapetto(Tiles.net)) Muri.muro(tb, P, t, Tiles, far, { alto: 0.9, spess: 0.2, colore: pal.muro, cima: pal.cima, passo: 4 });
    Muri.muro(tb, this.ORTO, t, Tiles, far, { alto: 2, spess: 0.2, colore: pal.muro, cima: pal.cima, passo: 4 });
  },
};

export { CanyonNord };
