// Fra il Ponte Acquedotto, il Belvedere e Parco Robinson (14/12/2026, branch canyon-nord-ponte): muri lungo Via giudice Montea.
import * as THREE from 'three';
import { Muri } from './muri.js';

/**
 * Dalla CTR 454132: il «muro sostegno» sul ciglio fra il ponte e il Belvedere (qui il parapetto, portato sul bordo della via del diorama)
 * e il «muro in calce» dell'orto davanti alle case. Il parapetto e il muro si vedono nella Foto 4 del committente (Google Earth 3D,
 * giugno 2024). INDICATIVE le altezze: 0,9 e 2 m. Tutto nella mesh dei riquadri, quindi si scarica e si rifà con loro.
 */
const CanyonNord = {
  ORTO: [[31.2, 281.3], [31.3, 264], [31.4, 254.6], [35, 254.2]],

  pal() {
    const C = (h) => new THREE.Color(h);
    return this._pal ??= { muro: C('#e0d7c0'), cima: C('#ece5d2') };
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

  build(t, tb, Tiles, far = false) {
    if (t.e0 > 60 || t.e1 < 0 || t.n0 > 300 || t.n1 < 165) return;
    const pal = this.pal();
    for (const P of this._parapetto(Tiles.net)) Muri.muro(tb, P, t, Tiles, far, { alto: 0.9, spess: 0.2, colore: pal.muro, cima: pal.cima, passo: 4 });
    Muri.muro(tb, this.ORTO, t, Tiles, far, { alto: 2, spess: 0.2, colore: pal.muro, cima: pal.cima, passo: 4 });
  },
};

export { CanyonNord };
