// Il Parco di Bruno (14/12/2026): muro di cinta, ingresso ad arco, muretto sul ciglio della gola e bosco (GEO.parco).
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { DATA, GEO } from './dati.js';
import { Terrain } from './terreno.js';
import { Buildings } from './edifici.js';
import { Muri } from './muri.js';

/**
 * Dalla CTR 454143: linee dei muri e ingombro dell'ingresso (la «tettoia» con la croce accanto al ponte), alto 4,3 m sulla strada. Dalle
 * viste di Earth del committente: che il parco oggi è un bosco fitto (nel 2006 la CTR dava uliveti), il muro chiaro a pannelli, l'arco.
 * INDICATIVI: altezza dei muri, contorno, passo, altezza e specie del bosco, forma dell'arco. Tutto nella mesh dei riquadri.
 */
const Parco = {
  PASSO: 5.6,               // m: fra un albero e l'altro nel bosco
  count: { alberi: 0 },

  pal() {
    const C = (h) => new THREE.Color(h);
    return this._pal ??= {
      muro: C('#d8ccb0'), pannelli: ['#dacfb4', '#d0c4a6', '#d6cab0'].map(C), cima: C('#e2d8c0'), secco: C('#b9ad90'), seccoCima: C('#c6bb9f'), dentro: C('#a89c82'), tronco: C('#5b4a38'),
      sotto: ['#33482f', '#3c5233', '#425638'].map(C), sopra: ['#5a7148', '#64794c', '#6d8153'].map(C),
    };
  },

  /** Il punto sta nel bosco fitto? Lì niente ulivi. */
  inBosco(e, n) {
    const B = this._bosco ??= GEO.parco ? DATA.pairs(GEO.parco.bosco) : [], b = this._bb ??= B.length ? Plane.bbox(B) : [0, -1, 0, -1];
    return e > b[0] && e < b[1] && n > b[2] && n < b[3] && Plane.contains(B, e, n);
  },

  build(t, tb, Tiles, far = false) {
    const G = GEO.parco;
    if (!G || t.e0 > -190 || t.e1 < -540 || t.n0 > -290 || t.n1 < -730) return;
    const pal = this.pal();
    for (const m of G.muri) Muri.muro(tb, DATA.pairs(m), t, Tiles, far, { alto: 2.2, colore: pal.muro, cima: pal.cima, pannelli: pal.pannelli, passo: 4 });
    for (const m of G.ciglio) Muri.muro(tb, DATA.pairs(m), t, Tiles, far, { alto: 0.9, spess: 0.3, colore: pal.secco, cima: pal.seccoCima, passo: 6 });
    this._arco(t, tb, Tiles, G.arco, far);
    this._boscoFitto(t, tb, Tiles, far);
  },

  /** L'ingresso: un blocco con l'arco a tutto sesto fra due tratti di muro. */
  _arco(t, tb, Tiles, [ea, na, eb, nb, alto], far) {
    if (Tiles.at((ea + eb) / 2, (na + nb) / 2) !== t) return;
    const pal = this.pal(), L = Math.hypot(eb - ea, nb - na), u = [(eb - ea) / L, (nb - na) / L], g = [0, 0.5, 1].map((k) => Terrain.heightAt(ea + (eb - ea) * k, na + (nb - na) * k));
    const piede = Math.min(...g) - 0.6, suolo = Math.max(...g), cima = suolo + alto;
    Muri.arcata(tb, { o: [ea, na], u, L, w: 0.75, sopra: () => cima, sotto: () => piede, luci: [{ s: L / 2, r: 1.75, imposta: suolo + 1.85 }], lati: far ? 3 : 6, colore: pal.muro, dentro: pal.dentro, cima: pal.cima });
  },

  /** Bosco fitto: una griglia scomposta di chiome larghe che si toccano; da lontano una su due, più larga (4 triangoli). */
  _boscoFitto(t, tb, Tiles, far) {
    const p = this.PASSO, B = (this.inBosco(0, 0), this._bb), F = Tiles.formeCampo(), pal = this.pal();
    for (let j = Math.ceil(Math.max(B[2], t.n0 - p) / p); j * p < Math.min(B[3], t.n1 + p); j++) {
      for (let i = Math.ceil(Math.max(B[0], t.e0 - p) / p); i * p < Math.min(B[1], t.e1 + p); i++) {
        if (far && (i + j) & 1) continue;
        const h1 = hash2(i * 7 + 3, j * 23 + 11), h2 = hash2(i * 17 + 1, j * 5 + 29), e = (i + (h1 - 0.5) * 0.7) * p, n = (j + (h2 - 0.5) * 0.7) * p;
        if (Tiles.at(e, n) !== t || h1 > 0.95 || !this.inBosco(e, n)) continue;
        const s = 0.85 + 0.45 * h2, k = Math.floor(h1 * 2.99);
        if (Terrain.conformer.clearance(e, n) < 2.6 * s + 0.6 || Buildings.occupied(e, n)) continue;
        const g = Terrain.heightAt(e, n), alto = 3.1 * s;
        if (far) { Tiles.put(tb, F.lontana, pal.sotto[k], e, g + 2.7 * s, n, 3.4 * s, 2 * s, 3.3 * s, h1 * 6, pal.sopra[k]); continue; }
        Tiles.put(tb, F.tronco, pal.tronco, e, g - 0.2, n, 1.3, 1.9 * s, 1.3, h1 * 6);
        Tiles.put(tb, F.chioma, pal.sotto[k], e, g + alto, n, 2.7 * s, 2.1 * s, 2.6 * s, h1 * 6, pal.sopra[k]);
        this.count.alberi++;
      }
    }
  },
};

export { Parco };
