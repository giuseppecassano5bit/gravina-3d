// Periferia a mano (blocco 11 della coda): vegetazione e muri visti su satellite e Street View, zona per zona.
// Primo lotto: le cave a sud e Via Alessandro Manzoni. Secondo: fra la SP53, Via Fosse Ardeatine e Via Guido D'Orso. Terzo: Contrada Cozzarolo e il lato ovest delle cave. Posizioni ±3 m (lette dal satellite), passi, altezze e colori INDICATIVI.
import * as THREE from 'three';
import { Plane, hash2, rng } from './util.js';
import { Terrain } from './terreno.js';

/**
 * Macchie di verde: `pts` [est, nord] di un contorno (o di una linea, se sono due), `passo` m fra le piante, `s` raggio della chioma
 * [min, max], `toni`, `olive` (ulivi in filari). `fonte` dice da dove viene.
 */
const VERDE = [
  // satellite (Google, 19z): il boschetto di alberelli in fondo alla fossa ovest sotto Via Manzoni
  { pts: [[104, -1121], [127, -1127], [116, -1183], [85, -1169]], passo: 4.6, s: [1.3, 2.3], toni: ['#4f7a3a', '#5d8a40', '#466b33'] },
  // fascia di alberi fra la SP53 e il muro, e i ciuffi accanto (satellite; SV SP53 ott 2025: conifera e recinzione verde)
  { pts: [[309, -1012], [320, -1016], [350, -1084], [338, -1089]], passo: 5.4, s: [2, 3.2], toni: ['#47663a', '#55753c', '#3e5c34'] },
  { pts: [[295, -1032], [316, -1032], [316, -1050], [295, -1050]], passo: 6, s: [1.8, 2.8], toni: ['#5a7a3c', '#47663a'] },
  { pts: [[268, -1057], [288, -1057], [288, -1074], [268, -1074]], passo: 6, s: [1.8, 2.8], toni: ['#5a7a3c', '#47663a'] },
  // alberi sparsi sul lato est della cava e siepe lungo il suo bordo (satellite)
  { pts: [[285, -1085], [292, -1091]], passo: 4, s: [2.2, 2.8], toni: ['#55753c'] },
  { pts: [[278, -1116], [283, -1130]], passo: 5, s: [2.4, 3], toni: ['#55753c', '#6a8440'] },
  { pts: [[284, -1155], [320, -1163]], passo: 2.6, s: [1, 1.5], toni: ['#47663a', '#5a7a3c'] },
  { pts: [[320, -1163], [321, -1198]], passo: 2.6, s: [1, 1.5], toni: ['#47663a', '#5a7a3c'] },
  // dietro l'autocarrozzeria
  { pts: [[188, -1018], [208, -1020]], passo: 10, s: [2, 2.6], toni: ['#55753c'] },
  // uliveto a filari a nord-ovest della marmeria (satellite)
  { pts: [[89, -786], [114, -797], [100, -839], [92, -865], [75, -862], [77, -820]], passo: 6.5, s: [1.4, 2], olive: true, toni: ['#4f5d32', '#5a6638'] },
  // giardino murato con arbusti fra la SP53 e Via Guido D'Orso, due alberi scuri e la siepe lungo la SP53 (satellite)
  { pts: [[253, -808], [285, -808], [286, -830], [254, -832]], passo: 5.2, s: [0.9, 1.6], toni: ['#55753c', '#6a8440', '#47663a'] },
  { pts: [[276, -842], [286, -860]], passo: 12, s: [2.2, 2.6], toni: ['#3e5c34'] },
  { pts: [[204, -781], [213, -811]], passo: 2.6, s: [0.9, 1.3], toni: ['#47663a'] },
  // lotto 2 (satellite; SV 36 Via Fosse Ardeatine apr 2025 e SP53 ott 2025): pini fra la SP53 e Via Fosse Ardeatine, attorno al piazzale recintato
  { pts: [[316, -979], [330, -978], [346, -997], [366, -1007], [367, -1036], [352, -1036], [330, -1002], [317, -990]], passo: 5.6, s: [2, 3.1], toni: ['#3e5c34', '#47663a', '#55753c'] },
  // la pineta a est dell'ex mattatoio e i ciuffi verso la strada vicinale dei Pigni
  { pts: [[474, -1045], [492, -1048], [509, -1067], [526, -1081], [520, -1121], [475, -1128], [441, -1128], [424, -1110], [427, -1101], [458, -1093], [470, -1070], [475, -1053]], passo: 6.2, s: [2.4, 3.6], toni: ['#3e5c34', '#47663a', '#55753c'] },
  { pts: [[452, -1007], [475, -1007], [475, -1036], [452, -1036]], passo: 6.5, s: [2.2, 3.2], toni: ['#47663a', '#55753c'] },
  { pts: [[473, -965], [501, -997]], passo: 11, s: [2, 2.8], toni: ['#47663a', '#55753c'] },
  { pts: [[461, -979], [471, -1020]], passo: 14, s: [2, 2.8], toni: ['#55753c'] },
  // alberi sulla strada vicinale dei Pigni e il bosco oltre Via Goldoni; arbusti dietro Via Guido D'Orso
  { pts: [[466, -836], [481, -894]], passo: 9, s: [1.8, 2.6], toni: ['#55753c', '#6a8440'] },
  { pts: [[502, -931], [532, -931], [532, -950], [502, -950]], passo: 7, s: [2, 3], toni: ['#47663a', '#55753c'] },
  { pts: [[304, -900], [324, -900], [324, -914], [304, -914]], passo: 5, s: [1, 1.7], toni: ['#55753c', '#6a8440'] },
  // lotto 3 (satellite 18z): gli alberi nella fossa ovest delle cave sopra Contrada Cozzarolo
  { pts: [[-252, -895]], s: [3, 3.4], toni: ['#47663a'] }, { pts: [[-239, -911]], s: [3, 3.4], toni: ['#55753c'] }, { pts: [[-235, -884]], s: [1.6, 2], toni: ['#47663a'] },
  // l'uliveto e la macchia fitta a ovest di Via Manzoni, i filari dell'orto presso i casotti
  { pts: [[63, -832], [106, -826], [88, -889], [48, -878]], passo: 7, s: [1.4, 2], olive: true, toni: ['#4f5d32', '#5a6638'] },
  { pts: [[37, -836], [58, -836], [56, -862], [37, -860]], passo: 4, s: [1.1, 1.8], toni: ['#47663a', '#55753c'] },
  { pts: [[-69, -946], [-36, -946], [-36, -971], [-69, -971]], passo: 3.4, s: [0.45, 0.7], olive: true, toni: ['#6a8440', '#55753c'] },
  // arbusti e alberi isolati sul piano roccioso e fra i casotti
  ...[[65, -993], [60, -1012], [47, -933], [112, -1009], [99, -1023], [-95, -1114], [-83, -1109], [-104, -994], [-78, -1045], [-72, -1100]]
    .map((p, i) => ({ pts: [p], s: [0.9, 1.7], toni: [i % 2 ? '#55753c' : '#47663a'] })),
];

/** I punti delle macchie, nel formato di Scenery.trees. */
const verdeSpots = () => {
  const out = [];
  VERDE.forEach((z, iz) => {
    const r = rng(9100 + iz), [a, b] = z.s, spot = (e, n) => out.push({
      e, n, s: a + r() * (b - a), tone: z.toni[Math.floor(r() * z.toni.length)], olive: z.olive, id: 9000 + iz * 1000 + out.length,
    });
    if (z.pts.length === 1) { spot(...z.pts[0]); return; }
    if (z.pts.length === 2) {
      const [[x0, y0], [x1, y1]] = z.pts, L = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.round(L / z.passo));
      for (let k = 0; k <= m; k++) spot(x0 + ((x1 - x0) * k) / m + (r() - 0.5), y0 + ((y1 - y0) * k) / m + (r() - 0.5));
      return;
    }
    const [e0, e1, n0, n1] = Plane.bbox(z.pts), j = z.olive ? 0.8 : z.passo * 0.7;
    for (let n = n0 + z.passo / 2, riga = 0; n < n1; n += z.passo, riga++) {
      for (let e = e0 + (riga % 2 ? z.passo : z.passo / 2); e < e1; e += z.passo) {
        const x = e + (r() - 0.5) * j, y = n + (r() - 0.5) * j;
        if (Plane.contains(z.pts, x, y)) spot(x, y);
      }
    }
  });
  return out;
};

/**
 * Muri lungo Via Alessandro Manzoni visti su Street View (ott 2025): `lato` +1 est, −1 ovest di chi scende verso sud; `da`, `a` nord
 * (m); `alto` sopra la via. I tratti senza via sono linee date (`pts`). Altezze e colori indicativi.
 */
const MANZONI = [[196, -806.3], [191.8, -825.3], [189.9, -835.8], [181.8, -856.8], [176.5, -866], [168, -888.4], [169.3, -916.9],
  [171.6, -925.6], [177.2, -936.2], [199.8, -962.2], [219.9, -982.4], [228.6, -998.2], [229, -1004], [227.1, -1008], [205.6, -1029], [192.6, -1045.4]];
const MURI = [
  { lato: -1, da: -930, a: -882, alto: 5, colore: '#b3aea2' },        // muro di cemento vecchio di fronte alla casa gialla
  { lato: -1, da: -1014, a: -930, alto: 2.2, colore: '#c6aa77' },     // muretto di tufo sopra la cava
  { lato: -1, da: -1047, a: -1037, alto: 2.2, colore: '#c6aa77' },    // fra i due: il corpo basso con la porta blu
  { lato: 1, da: -975, a: -916, alto: 6.5, colore: '#cbb58a' },         // muraglione di tufo a sud della casa gialla
  { lato: 1, da: -1000, a: -975, alto: 10, colore: '#e0dbce' },       // parete bianca del capannone, con tre finestre
  { lato: 1, da: -1045, a: -1000, alto: 4.5, colore: '#cbb58a' },     // muro di tufo
  { pts: [[181.6, -813], [184.6, -801]], alto: 3.2, colore: '#b3aea2' },   // muro di cemento a nord della casa al civico 3
  // lotto 2: muro di sostegno di cemento con la ringhiera blu sul lato est della SP53 (SV ott 2025), `via`: dove sta la strada
  { pts: [[238.3, -864.4], [277.5, -927]], via: [-4.6, -2.9], alto: 1.8, colore: '#aaa598', ringhiera: '#2f4f86' },
  // recinzione di lamiera grigio-verde del piazzale lungo Via Fosse Ardeatine (SV apr 2025)
  { pts: [[383, -950], [377.7, -968], [363.5, -1030]], via: [4, -1], alto: 2.1, colore: '#8d968f', sottile: true },
  // lotto 3: Contrada Cozzarolo (SV ott 2025): muro di blocchi di tufo a est nel tratto nord; a ovest il terrapieno di gabbioni coperto di sterpi
  { strada: 'cozzarolo', lato: 1, da: -953, a: -890, alto: 1.8, colore: '#bfa97f' },
  { strada: 'cozzarolo', lato: -1, da: -1108, a: -975, alto: 2.8, colore: '#958b76', sterpi: true },
  // muretti a secco del piano sopra le cave (satellite)
  { pts: [[-241, -834], [-124, -838]], via: [0, 0], alto: 0.8, colore: '#b3a98f' },
  { pts: [[-183, -810], [-180, -834]], via: [0, 0], alto: 0.8, colore: '#b3a98f' },
  { pts: [[-135, -807], [-121, -836]], via: [0, 0], alto: 0.8, colore: '#b3a98f' },
];

const COZZAROLO = [[-317.1, -848.4], [-310.4, -866.7], [-301, -888.9], [-283, -920], [-244.1, -973.5], [-215.9, -1002.6], [-199.1, -1021.9],
  [-186.9, -1037.1], [-165.4, -1069.7], [-144.1, -1107.7], [-130.2, -1134.3]];

/** I tratti di un muro lungo Manzoni: [punto del muro, punto della via accanto] ogni 3 m circa. */
function tratti(m) {
  const out = [], metti = (e, n, re, rn) => out.push([e, n, re, rn]);
  if (m.pts) {
    const [dx, dy] = m.via ?? [4, 0];
    for (let j = 0; j + 1 < m.pts.length; j++) {
      const [[x0, y0], [x1, y1]] = [m.pts[j], m.pts[j + 1]], L = Math.hypot(x1 - x0, y1 - y0), k = Math.ceil(L / 3);
      for (let i = j ? 1 : 0; i <= k; i++) { const e = x0 + ((x1 - x0) * i) / k, n = y0 + ((y1 - y0) * i) / k; metti(e, n, e + dx, n + dy); }
    }
    return out;
  }
  const [via, mezza] = m.strada === 'cozzarolo' ? [COZZAROLO, 3.9] : [MANZONI, 5];   // mezza carreggiata più la banchina
  for (let i = 0; i + 1 < via.length; i++) {
    const A = via[i], B = via[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), k = Math.max(1, Math.ceil(L / 3));
    for (let j = 0; j < k; j++) {
      const re = A[0] + (dx * j) / k, rn = A[1] + (dy * j) / k;
      if (rn > m.a || rn < m.da) continue;
      metti(re - (dy / L) * mezza * m.lato, rn + (dx / L) * mezza * m.lato, re, rn);
    }
  }
  return out;
}

const Periferia = {
  verdeSpots,

  /** I muri nella mesh del riquadro `t`, solo da vicino. */
  build(t, tb, Tiles) {
    if (t.e1 < -340 || t.e0 > 390 || t.n1 < -1120 || t.n0 > -780) return;
    this._muri ??= MURI.map((m) => ({ ...m, P: tratti(m), c: new THREE.Color(m.colore), cima: new THREE.Color(m.colore).multiplyScalar(1.08), fuga: new THREE.Color(m.colore).multiplyScalar(0.8) }));
    for (const m of this._muri) {
      for (let i = 0; i + 1 < m.P.length; i++) {
        const [e0, n0, re0, rn0] = m.P[i], [e1, n1, re1, rn1] = m.P[i + 1], l = Math.hypot(e1 - e0, n1 - n0);
        const e = (e0 + e1) / 2, n = (n0 + n1) / 2;
        if (l < 0.1 || l > 8 || Tiles.at(e, n) !== t) continue;
        const u = [(e1 - e0) / l, (n1 - n0) / l], via = Terrain.heightAt((re0 + re1) / 2, (rn0 + rn1) / 2);
        const piede = Math.min(via, Terrain.heightAt(e, n)) - 0.5, cima = via + m.alto + (hash2(Math.round(e), Math.round(n)) - 0.5) * 0.15;
        const sp = m.sottile ? 0.09 : 0.5;
        tb.box(e, n, piede, l + 0.08, cima - piede, sp, u, m.c);
        tb.box(e, n, cima, l + 0.1, 0.18, sp + 0.16, u, m.cima);
        if (m.sterpi) {                                  // gabbioni: la rete e gli sterpi secchi che pendono dal fianco e dalla cima
          const paglia = (this._paglia ??= ['#b39c66', '#9a8656', '#c4ae78'].map((c) => new THREE.Color(c)));
          const nx = u[1] * 0.27 * m.lato, nz = -u[0] * 0.27 * m.lato;                        // verso la via
          for (const q of [0.25, 0.5, 0.75]) tb.box(e + nx, n + nz, via + m.alto * q, l + 0.05, 0.05, 0.03, u, m.fuga);
          for (let c = 0; c < 24; c++) {
            const g = (hash2(Math.round(e * 9), Math.round(n * 9)) * (c + 3) * 7.31) % 1, g2 = (g * 13) % 1, q = (g2 - 0.5) * l;
            const x = e + u[0] * q + nx * (1.15 + g * 0.5), y = n + u[1] * q + nz * (1.15 + g * 0.5);
            const h = via + 0.3 + ((g * 5) % 1) * m.alto, dh = c % 3 ? -0.5 - g2 * 0.7 : 0.45 + g2 * 0.4;
            const A = [x - u[0] * 0.08, h, -(y - u[1] * 0.08)], B = [x + u[0] * 0.08, h, -(y + u[1] * 0.08)];
            const T = [x + u[0] * (g - 0.5) * 0.8 + nx * 0.6, h + dh, -(y + u[1] * (g - 0.5) * 0.8 + nz * 0.6)], col = paglia[c % 3];
            tb.tri(A, B, T, col, null, [nx, 0.4, -nz]);
            tb.tri(B, A, T, col, null, [nx, 0.4, -nz]);
          }
        }
        if (m.ringhiera) {                                                                    // paletti e corrimano sopra il muro
          const blu = (this._blu ??= new THREE.Color(m.ringhiera));
          for (const q of [-0.3, 0.3]) tb.box(e + u[0] * l * q, n + u[1] * l * q, cima + 0.1, 0.09, 1.1, 0.09, u, blu);
          for (const h of [0.7, 1.15]) tb.box(e, n, cima + h, l + 0.05, 0.06, 0.06, u, blu);
        }
        if (m.alto > 4) for (const q of [0.33, 0.66]) tb.box(e + u[1] * 0.26, n - u[0] * 0.26, via + m.alto * q, l + 0.06, 0.08, 0.03, u, m.fuga);   // filari e giunti
        if (m.alto === 10 && i % 3 === 1) tb.box(e + u[1] * 0.27, n - u[0] * 0.27, via + 6.8, 1.6, 1.1, 0.05, u, (this._buio ??= new THREE.Color('#4b4a46')));
      }
    }
  },
};

export { Periferia };
