// Periferia a mano (blocco 11 della coda): vegetazione e muri visti su satellite e Street View, zona per zona.
// Primo lotto: le cave a sud e Via Alessandro Manzoni. Secondo: fra la SP53, Via Fosse Ardeatine e Via Guido D'Orso. Terzo: Contrada Cozzarolo e il lato ovest delle cave. Quarto: la SP243. Quinto: Viale Cimitero e Via Carrara. Sesto: Via Loreto e Via Goito. Settimo: Via Rodi, II Parallela Curtatone e Contrada Salsa. Ottavo: Via Grazia Deledda, Via Vittorio Bachelet, il parcheggio, la masseria di Contrada Salsa e il rudere di Via Argentario. Nono: il margine sud (Via Torquato Tasso, Via Giovanni Bovio, i terrazzamenti verso i Pigni). Decimo: la strada vicinale dei Pigni col cantiere e i muri (SV ott 2025). Undicesimo: il resto della vicinale, la marmeria e il sud di Via Fosse Ardeatine (SP53). Dodicesimo: il margine nord-est, la SP201 (Via Guardialto) e la carrareccia della masseria. Tredicesimo: Via Guardialto Piccolo, Via Montegrappa, il fondo di Via Cosenza e Via Ragusa. Quattordicesimo: il fondo di Via Palermo, Via Don Luigi Sturzo e Via Ragusa, e il serpentone dell'Acquedotto. Quindicesimo: Via Bari verso est. Sedicesimo: Via Galilei e Via Tiziano. Diciassettesimo: il filare di Via Falcone e Borsellino e la scuola Soranno. Posizioni ±3 m (lette dal satellite), passi, altezze e colori INDICATIVI.
import * as THREE from 'three';
import { DATA } from './dati.js';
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
  // lotto 5 (SV apr 2025): i cipressi del Viale Cimitero sui due marciapiedi (`cono`), fuori dall'ingresso
  ...[[[4.6, -585.2], [29.6, -611.2]], [[53.6, -637.3], [92.6, -678.2]], [[99.6, -685.2], [145.6, -733.2]]].map((pts) => ({ pts, passo: 7.5, s: [0.8, 1], cono: true, toni: ['#34502f', '#3d5a34'] })),
  { pts: [[90.7, -657.5], [139.7, -709]], passo: 12, s: [0.8, 1], cono: true, toni: ['#34502f', '#3d5a34'] },
  // lotto 4: gli alberi a bordo strada davanti al deposito di pietre, e il cespuglio sul muro a ovest (SV ott 2025)
  { pts: [[50, -780], [58, -782]], passo: 8, s: [1.8, 2.6], toni: ['#47663a', '#55753c'] },
  { pts: [[66, -779], [73, -788]], passo: 9, s: [1.8, 2.6], toni: ['#55753c'] },
  { pts: [[-219, -783]], s: [1.8, 2.2], toni: ['#47663a'] },
  // lotto 6 (satellite; SV mag 2025): sterpaglia alta in fondo a Via Lecce e cespugli radi nel campo a ovest di Via Goito
  { pts: [[766, -700], [792, -702], [790, -724], [768, -722]], passo: 5, s: [0.8, 1.5], toni: ['#6a8440', '#7f8a4a'] },
  { pts: [[46, -478], [92, -500], [90, -550], [52, -556]], passo: 11, s: [0.8, 1.6], toni: ['#5a7a3c', '#7f8a4a'] },
  // lotto 7 (SV mag 2025 e dic 2011): i cespugli alti sul ciglio nord di Via Rodi e gli ulivi dietro la siepe di fichi d'India di Contrada Salsa
  { pts: [[630, -757], [648, -761]], passo: 3.6, s: [1.1, 1.7], toni: ['#5a7a3c', '#6a8440'] },
  { pts: [[968, -866], [983, -882]], passo: 7, s: [1.5, 2], olive: true, toni: ['#4f5d32', '#5a6638'] },
  // lotto 8 (SV mag 2025, satellite): le piante basse ai piedi del muro di Via Grazia Deledda, gli alberelli dalle foglie porpora
  // e la siepe di Via Vittorio Bachelet, il filare del parcheggio dietro la scuola
  { pts: [[824, -645.5], [852, -620]], passo: 2.4, s: [0.3, 0.55], toni: ['#6a8440', '#7d8c62'] },
  { pts: [[748, -544.5], [779, -515.5]], passo: 8.5, s: [1.3, 1.7], toni: ['#6b3440', '#7a3c44'] },
  { pts: [[744.5, -541], [777, -510.5]], passo: 2.1, s: [0.7, 1], toni: ['#47663a', '#55753c'] },
  { pts: [[899, -585], [946, -544]], passo: 7, s: [1.1, 1.5], toni: ['#47663a', '#55753c'] },
  // lotto 9 (satellite 19z): i terrazzamenti a ovest di Via Giovanni Bovio: ulivi radi sulla terrazza alta e in quella bassa, la macchia
  // di alberi a nord-ovest, i filari degli orti verso la vicinale dei Pigni
  { pts: [[532, -983], [665, -912], [674, -931], [545, -1005]], passo: 10, s: [1, 1.7], olive: true, toni: ['#5a6638', '#6a7a44'] },
  { pts: [[576, -1050], [650, -1010], [683, -1040], [611, -1081]], passo: 10, s: [0.9, 1.5], olive: true, toni: ['#5a6638', '#6a7a44'] },
  { pts: [[540, -902], [574, -882], [598, -906], [562, -948], [541, -938]], passo: 6.5, s: [1.8, 2.8], toni: ['#3e5c34', '#47663a', '#55753c'] },
  // lotto 10 (SV ott 2025): il pino a ombrello all'inizio della vicinale dei Pigni, gli alberi da frutto e i cespugli sui terrazzamenti a est
  { pts: [[486.5, -936]], s: [3.2, 3.4], toni: ['#47663a'] },
  { pts: [[502, -943], [518, -936], [542, -980], [526, -989]], passo: 5.5, s: [1.1, 1.9], olive: true, toni: ['#55753c', '#6a8440', '#5a6638'] },
  { pts: [[551, -1022], [567, -1013], [576, -1028], [560, -1039]], passo: 4.2, s: [0.6, 1.2], toni: ['#55753c', '#6a8440', '#7d8c4a'] },
  // lotto 11 (SV apr e ott 2025): i pini e i cipressi sul ciglio ovest della SP53 e in Via Fosse Ardeatine
  ...[[[347.2, -1064], [397.2, -1143]], [[397.2, -1143], [432, -1197]]].map((pts) => ({ pts, passo: 7.5, s: [2.4, 3.5], toni: ['#3e5c34', '#47663a', '#55753c'] })),
  ...[[[341, -1069], [390, -1148]], [[390, -1148], [424, -1202]]].map((pts) => ({ pts, passo: 12, s: [2.2, 3.2], toni: ['#3e5c34', '#47663a'] })),
  { pts: [[350.5, -1055], [368, -1083]], passo: 13, s: [0.9, 1.1], cono: true, toni: ['#34502f', '#3d5a34'] },
  { pts: [[371.5, -996]], s: [1, 1.1], cono: true, toni: ['#34502f'] },
  { pts: [[367, -1008]], s: [2.6, 3], toni: ['#47663a'] },
  // lotto 12 (SV ott 2025): la siepe alta di conifere davanti ai palazzi rosa sulla SP201, gli alberi chiari e il cedro del parcheggio
  { pts: [[1322, -309], [1350, -334]], passo: 1.9, s: [1.2, 1.6], toni: ['#47663a', '#55753c', '#3e5c34'] },
  { pts: [[1370, -344], [1384, -352]], passo: 7, s: [2, 2.4], toni: ['#8a9a3a', '#7f9436'] },
  { pts: [[1392, -339]], s: [2.6, 2.8], toni: ['#34502f'] },
  // lotto 13 (SV ott 2025, satellite): la fila di conifere a est dei palazzi rosa, gli uliveti giovani attorno al punto panoramico, gli
  // arbusti sopra il muro a secco di Via Guardialto Piccolo
  { pts: [[1423, -232], [1413, -296]], passo: 5.5, s: [1.7, 2.6], toni: ['#34502f', '#3e5c34', '#47663a'] },
  { pts: [[1664, -210], [1758, -222], [1752, -272], [1668, -258]], passo: 11, s: [0.7, 1.1], olive: true, toni: ['#5a6638', '#6a7a44'] },
  { pts: [[1542, -330], [1612, -345], [1603, -405], [1538, -388]], passo: 11, s: [0.7, 1.1], olive: true, toni: ['#5a6638', '#6a7a44'] },
  { pts: [[1516, -242], [1598, -265]], passo: 3.2, s: [0.6, 1.1], toni: ['#8a8a3a', '#7d8c4a', '#6a8440'] },
  // lotto 14 (satellite; SV ott 2025 da Via Bari): i pini sul colle dell'Acquedotto; i fiori gialli lungo la rete di Via Ragusa (SV mag 2025)
  { pts: [[1612, -8], [1650, -2], [1682, -30], [1668, -48], [1622, -38]], passo: 8.5, s: [2, 3.2], toni: ['#34502f', '#3e5c34', '#47663a'] },
  { pts: [[1008.5, -261], [1024, -277]], passo: 1.3, s: [0.22, 0.38], toni: ['#c8b23a', '#a8a83a', '#6a8440'] },
  // lotto 15 (SV ott 2025): i pini sul pendio sopra Via Bari e in cima
  { pts: [[1628, 62], [1650, 70], [1664, 56], [1640, 46]], passo: 6, s: [1.8, 2.8], toni: ['#34502f', '#3e5c34', '#47663a'] },
  { pts: [[1765, 52], [1795, 62], [1800, 45], [1772, 38]], passo: 8, s: [1.8, 2.8], toni: ['#34502f', '#47663a'] },
  // lotto 16 (SV ott 2025): la siepe davanti alle palazzine di Via Tiziano e il filare di alberi nel campo a est
  { pts: [[1684, 182], [1676.5, 252]], passo: 2.2, s: [0.8, 1.1], toni: ['#5a7a3c', '#6a8440'] },
  { pts: [[1716, 196], [1734, 250]], passo: 6, s: [1.6, 2.6], toni: ['#47663a', '#55753c', '#3e5c34'] },
  // lotto 17 (solo satellite): il filare sul lato sud-ovest di Via Falcone e Borsellino e gli alberi a nord della scuola Soranno
  ...[[[1821, 310], [1883, 261]], [[1883, 261], [1925, 228]], [[1925, 228], [1980, 186]]].map((pts) => ({ pts, passo: 9, s: [1.8, 2.7], toni: ['#47663a', '#55753c', '#3e5c34'] })),
  { pts: [[1738, 303], [1788, 307]], passo: 8, s: [1.8, 2.6], toni: ['#3e5c34', '#47663a'] },
  // arbusti e alberi isolati sul piano roccioso e fra i casotti
  ...[[65, -993], [60, -1012], [47, -933], [112, -1009], [99, -1023], [-95, -1114], [-83, -1109], [-104, -994], [-78, -1045], [-72, -1100]]
    .map((p, i) => ({ pts: [p], s: [0.9, 1.7], toni: [i % 2 ? '#55753c' : '#47663a'] })),
];

/** I punti delle macchie, nel formato di Scenery.trees. */
const verdeSpots = () => {
  const out = [];
  VERDE.forEach((z, iz) => {
    const r = rng(9100 + iz), [a, b] = z.s, spot = (e, n) => out.push({
      e, n, s: a + r() * (b - a), tone: z.toni[Math.floor(r() * z.toni.length)], olive: z.olive, cono: z.cono, id: 9000 + iz * 1000 + out.length,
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
  // lotto 4: SP243 (SV ott 2025). Lato nord: il muro del cimitero in conci di tufo, con le lesene e i cippi tondi, e il tratto di cemento
  { strada: 'sp243', per: 'e', lato: -1, da: -128, a: 112, alto: 3.3, colore: '#d6c6a2', cippi: 6 },
  { strada: 'sp243', per: 'e', lato: -1, da: -168, a: -128, alto: 5.8, colore: '#bdb29c' },
  { strada: 'sp243', per: 'e', lato: -1, da: -214, a: -168, alto: 3.8, colore: '#cfba8e' },
  // lato sud: parapetto basso di pietra a blocchi, recinzione di ferro rosso sul muretto col cancello blu, guardrail
  { strada: 'sp243', per: 'e', lato: 1, da: -205, a: -92, alto: 0.7, colore: '#bfb193', blocchi: true },
  { strada: 'sp243', per: 'e', lato: 1, da: -55, a: 46, alto: 0.9, colore: '#c2b394', sbarre: '#8a4a32' },
  { strada: 'sp243', per: 'e', lato: 1, da: 46, a: 57, alto: 0.05, colore: '#8d877a', sbarre: '#2e3a52' },
  { strada: 'sp243', per: 'e', lato: 1, da: 57, a: 70, alto: 0.9, colore: '#c2b394', sbarre: '#8a4a32' },
  { strada: 'sp243', per: 'e', lato: 1, da: 72, a: 105, alto: 0.05, colore: '#8d877a', guardrail: true },
  // lotto 5: Viale Cimitero (SV apr 2025). Lato sud-ovest: il muraglione di tufo a nord, poi il muro bianco del cimitero con le lesene gialle e i
  // cippi, aperto all'ingresso; lato nord-est: il muro di tufo col portale, la cancellata blu e il muro dipinto con la rete gialla
  { pts: [[-18.6, -551.5], [-6.6, -573.5], [4.4, -587.5]], via: [6, 3.6], alto: 6.5, colore: '#cdbb92' },
  { strada: 'vc', per: 'e', lato: -1, da: 9, a: 46, alto: 2.8, colore: '#e3dfd2', cima: '#cdb275', cippi: 5.5 },
  { strada: 'vc', per: 'e', lato: -1, da: 60, a: 150, alto: 2.8, colore: '#e3dfd2', cima: '#cdb275', cippi: 5.5 },
  { pts: [[30, -596], [42, -589], [51.5, -585]], via: [3, -4], alto: 3.4, colore: '#c3ab7e' },
  { pts: [[56.5, -582], [66, -577]], via: [3, -4], alto: 3.4, colore: '#c3ab7e' },
  { strada: 'vc', per: 'e', lato: 1, da: 90, a: 111, alto: 0.7, colore: '#b9b2a2', sbarre: '#2f5a9a' },
  { strada: 'vc', per: 'e', lato: 1, da: 111, a: 148, alto: 3, colore: '#dedbd1', sbarre: '#d2ac3c', su: 1.4, dipinto: true },
  // Via Carrara: il muro di pietre a mosaico col cappello verde di fronte al civico 1 (SV mag 2022)
  { pts: [[204, -683], [234, -693.5]], via: [1.6, 4.6], alto: 3.4, colore: '#cc9a66', cima: '#8f9c68' },
  // lotto 6: Via Loreto (SV ott 2025), il muraglione di tufo a nord-ovest e il muro intonacato a sud-est vicino a Via San Sebastiano
  { strada: 'loreto', per: 'e', lato: -1, da: 116, a: 170, alto: 5.8, colore: '#a8906a' },
  { strada: 'loreto', per: 'e', lato: 1, da: 262, a: 306, alto: 3.6, colore: '#cbbd9c' },
  // Via Goito (SV mag 2025 e giu 2022): muro di tufo imbiancato col cancello di lamiera (le scritte non si riportano) e il muretto del piazzale
  { pts: [[96.3, -569], [95.6, -545]], via: [4.4, 0], alto: 2.4, colore: '#e2ddd0', zoccolo: '#bda77a' },
  { pts: [[95.6, -545], [96.4, -537]], via: [4.4, 0], alto: 2.6, colore: '#8f969b', sottile: true },
  { pts: [[96.4, -537], [99.6, -526]], via: [4.4, 0], alto: 2.4, colore: '#e2ddd0', zoccolo: '#bda77a' },
  { pts: [[80, -495], [64, -466]], via: [8, 4], alto: 1.9, colore: '#a89a7e' },
  // lotto 7: Via Rodi (SV mag 2025, pano 40.810554,16.420315), il recinto di blocchi di tufo sul lato nord che piega nel campo, il
  // filare di pietre basse più a est; Contrada Salsa 105, lo steccato di ferro rosso davanti al portico
  { pts: [[570, -752.5], [597, -754], [601, -741]], via: [0, -5], alto: 1.25, colore: '#cbb68c' },
  { pts: [[642, -761.5], [682, -771.5], [706, -779.5]], via: [-1, -3.8], alto: 0.45, colore: '#b7ab90' },
  { pts: [[923.6, -836.8], [935.2, -850]], via: [-3, -2.6], alto: 0.35, colore: '#b7b2a6', ringhiera: '#8e4436' },
  // lotto 8: Via Grazia Deledda (SV mag 2025): muretto di pietre a mosaico con la ringhiera grigia e, dietro la fascia d'erba, il muro
  // di sostegno di cemento sotto il campo; Via Vittorio Bachelet: il muro della scuola con la cancellata; i muri del parcheggio
  // (satellite); Contrada Salsa 105: la recinzione rossa col muretto chiaro
  { pts: [[797, -667], [801.8, -663.4], [808.8, -655.4], [820.8, -647.4], [831.8, -636.4], [845.8, -626.4], [855, -619]], via: [-4.75, 5.4], alto: 0.75, colore: '#bcae90', ringhiera: '#8d9094' },
  { pts: [[820, -655], [823.4, -650.4], [834.4, -639.4], [848.4, -629.4], [861, -618], [873, -606], [888, -592]], via: [-7.4, 8.4], alto: 3.5, colore: '#a9a69d' },
  { pts: [[746, -542.5], [780, -511.5]], via: [5, -5.5], alto: 1, colore: '#c9ba98', sbarre: '#4b5548' },
  { pts: [[917, -524], [951, -542], [897, -590]], via: [0.4, 0.4], alto: 1.4, colore: '#bfb8a6' },
  // lotto 9: i muri a secco dei terrazzamenti verso i Pigni (satellite 19z)
  { pts: [[543.7, -1010.5], [677.9, -932.1]], via: [0.3, -0.3], alto: 1.8, colore: '#a89c80' },
  { pts: [[525.8, -981.1], [666.4, -908.3]], via: [0.3, -0.3], alto: 1.8, colore: '#a89c80' },
  { pts: [[554, -1038.6], [582, -1022]], via: [0.3, -0.3], alto: 1.5, colore: '#a89c80' },
  { pts: [[617.8, -1023.3], [653.6, -1000.3]], via: [0.3, -0.3], alto: 1.5, colore: '#a89c80' },
  { pts: [[677.9, -932.1], [695, -966], [660, -996]], via: [0.3, -0.3], alto: 1.2, colore: '#a89c80' },
  // lotto 10: il muro alto dell'ex mattatoio e i muri a gradoni dei terrazzamenti accanto alla vicinale dei Pigni
  { pts: [[375, -1058], [422, -1032], [475, -1065], [429, -1101], [375, -1058]], via: [0.3, -0.3], alto: 3.1, colore: '#cbb791' },
  { pts: [[538, -1019], [552, -1011], [566, -1003]], via: [0.3, -0.3], alto: 2.2, colore: '#9d958a' },
  { pts: [[540, -1024], [556, -1015]], via: [0.3, -0.3], alto: 1.1, colore: '#cfc7b4' },
  // lotto 11: il muro di tufo diroccato col cancello di ferro e lo steccato rosso della villa sulla vicinale (SV ott 2025); il muro di
  // sostegno con la ringhiera rossa e il guardrail della SP53; il muro chiaro in Via Fosse Ardeatine (SV apr 2025)
  { pts: [[587.6, -1097.5], [593, -1106.5]], via: [-3.4, -2.1], alto: 3.4, colore: '#d6c7a2' },
  { pts: [[593.5, -1108], [600, -1118]], via: [-3.4, -2.1], alto: 1.1, colore: '#cfc4a6', ringhiera: '#8e3b30' },
  { pts: [[584, -1092], [587.4, -1097.2]], via: [-3.4, -2.1], alto: 0.2, colore: '#8a6a52', sbarre: '#8a4a35', su: 3 },
  { pts: [[411.5, -1135.6], [448.5, -1191.6], [456.5, -1208]], via: [-5.5, -3.4], alto: 2.4, colore: '#bfae8a', ringhiera: '#8e3b30' },
  { pts: [[350.8, -1063.3], [400.8, -1142.3], [437.8, -1198.3]], via: [4.4, 2.7], alto: 0.02, colore: '#8d877a', guardrail: true },
  { pts: [[376.8, -964], [371, -989]], via: [5.4, -1.3], alto: 1.7, colore: '#dcd8ce', cima: '#8d9092' },
  // lotto 12: la ringhiera marrone dei palazzi rosa sulla SP201; in fondo a Via Montale il muro di tufo e la cancellata arrugginita (SV ott 2025)
  { pts: [[1318, -299], [1327, -300.5], [1396, -318]], via: [-3, -6], alto: 0.8, colore: '#cfc8bc', ringhiera: '#7a3c34' },
  { pts: [[809, -392.5], [820, -390]], via: [-2, -5], alto: 2.2, colore: '#c9b48b' },
  { pts: [[820, -391], [827, -402], [841, -410]], via: [-5, -2], alto: 0.35, colore: '#b9b2a2', sbarre: '#7a4a36', su: 1.3 },
  // lotto 13: il muro a secco di Via Guardialto Piccolo, il muro verde con la cancellata di Via Montegrappa, in fondo a Via Cosenza il muro
  // di blocchi di tufo col cancello rosso (SV mag e ott 2025)
  { pts: [[1513, -238.5], [1563, -250.6], [1588.5, -258.6], [1600, -264.5]], via: [1, 4.4], alto: 1.3, colore: '#b3a88f', cima: '#c4baa2' },
  { pts: [[1646.5, -275], [1651.5, -256], [1655, -235], [1657, -222], [1658, -205]], via: [-6, 0.6], alto: 1, colore: '#7f9a78', sbarre: '#3f6b48', su: 1.1 },
  // (cancello e muro arretrati di qualche metro dalle carreggiate)
  { pts: [[885, -349.5], [887, -352.5]], via: [-3.8, -2.6], alto: 0.2, colore: '#8a6a52', sbarre: '#8e3b30', su: 1.9 },
  { pts: [[887.3, -353], [893, -361.5]], via: [-3.8, -2.6], alto: 2.2, colore: '#c9b48b' },
  // lotto 14: i muri chiari in fondo a Via Palermo e lungo il lato est delle ultime case verso Via Bari (SV mag e ott 2025)
  { pts: [[1511, -180], [1513.5, -150]], via: [-5, 0], alto: 2.6, colore: '#dcd8cc', cima: '#b9b4a8' },
  { pts: [[1509, -92], [1516, -62], [1523, -28]], via: [-5, 1], alto: 2.2, colore: '#e2ded2', cima: '#b9b4a8' },
  // lotto 15: Via Bari (SV ott 2025), il filare di conci di pietra ai piedi del pendio a sud e la lamiera del cantiere a nord
  { pts: [[1568, 77], [1640, 86], [1725, 96.6]], via: [-0.9, 7], alto: 0.8, colore: '#a9a496', cima: '#bdb8a8' },
  { pts: [[1600, 95.6], [1662, 103.4]], via: [0.9, -7], alto: 1.9, colore: '#a7aaac', cima: '#8f9294' },
  // lotto 17 (solo satellite): il muro di cinta della scuola Soranno verso i campi
  { pts: [[1722, 234], [1790, 236], [1794, 296]], via: [0.4, -0.4], alto: 1.2, colore: '#cfc8b8', sbarre: '#6a6e70', su: 0.9 },
  { pts: [[989.8, -799], [998, -822], [1006, -836]], via: [-3, -1.5], alto: 2.2, colore: '#c3b091' },
  { pts: [[937, -853], [949, -869]], via: [-4, -3], alto: 0.6, colore: '#d9d5ca', ringhiera: '#8e4436' },
];

/** Il prato fra Via Rodi e la II Parallela Curtatone (SV mag 2025 e satellite): solo erba, niente alberi sparsi. */
const PRATO = [[742, -712], [776, -678], [815, -733], [772, -766]];

const LORETO = [[314.2, -445.4], [279.2, -469.4], [258.5, -482.8], [242.4, -494.7], [224.8, -507.4], [165.2, -548.3], [145.3, -562], [114.3, -584]];
const VIALE = [[-27.2, -504.4], [-21.8, -527.6], [-10.3, -553.9], [2, -574.4], [53, -627.9], [174, -753.3]];
const SP243 = [[164.4, -754.9], [152.1, -756.4], [132.4, -760.4], [121.4, -760.1], [109.8, -763.4], [80, -767.4], [65, -768.4], [48.8, -771.4],
  [24.9, -773.9], [13.2, -777.2], [-12.1, -780.2], [-36, -782.7], [-65.5, -788.1], [-86.4, -790.8], [-108.5, -794.7], [-130.9, -797.2],
  [-147.4, -798.6], [-172.6, -802.2], [-203.8, -797.6], [-229.5, -789.4]];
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
  const [via, mezza] = m.strada === 'cozzarolo' ? [COZZAROLO, 3.9] : m.strada === 'sp243' ? [SP243, 7.5] : m.strada === 'vc' ? [VIALE, m.lato < 0 ? 7.2 : 8.5] : m.strada === 'loreto' ? [LORETO, 5.8] : [MANZONI, 5];   // mezza carreggiata più la banchina (o il marciapiede)
  for (let i = 0; i + 1 < via.length; i++) {
    const A = via[i], B = via[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), k = Math.max(1, Math.ceil(L / 3));
    for (let j = 0; j < k; j++) {
      const re = A[0] + (dx * j) / k, rn = A[1] + (dy * j) / k;
      const q = m.per === 'e' ? re : rn;                                   // `da`, `a`: nord, o est per le vie che vanno da est a ovest
      if (q > m.a || q < m.da) continue;
      metti(re - (dy / L) * mezza * m.lato, rn + (dx / L) * mezza * m.lato, re, rn);
    }
  }
  return out;
}

const Periferia = {
  verdeSpots,
  prato: (e, n) => Plane.contains(PRATO, e, n),

  /**
   * Lotto 7: il traliccio con le antenne a est di Via Rodi (SV mag 2025, alto circa 25 m, posto da due viste), due pali di cemento,
   * la baracca di lamiera davanti al muro di tufo della II Parallela e la siepe di fichi d'India di Contrada Salsa (SV dic 2011).
   */
  lotto7(t, tb, Tiles) {
    if (t.e1 < 570 || t.e0 > 1000 || t.n1 < -900 || t.n0 > -680) return;
    const C = (this._l7 ??= Object.fromEntries(Object.entries({ acciaio: '#9a9da1', antenna: '#d8d8d4', palo: '#a7a49b', lamiera: '#c9cbc8', tetto: '#8f9294', pala: '#5d7a48', pala2: '#71894f' })
      .map(([k, v]) => [k, new THREE.Color(v)])));
    const dentro = (e, n) => Tiles.at(e, n) === t, u = [1, 0];
    if (dentro(875, -758)) {
      const y = Terrain.heightAt(875, -758) - 0.3;
      for (const [da, lato, h] of [[0, 0.75, 9], [9, 0.55, 8.5], [17.5, 0.38, 8]]) tb.box(875, -758, y + da, lato, h, lato, u, C.acciaio);
      for (const da of [21, 24]) {
        tb.box(875, -758, y + da, 1.7, 0.1, 1.7, u, C.acciaio);
        for (const [de, dn] of [[0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]]) tb.box(875 + de, -758 + dn, y + da - 0.3, 0.22, 1.6, 0.22, u, C.antenna);
      }
    }
    for (const [e, n] of [[651, -762], [822.4, -714.8]]) {
      if (dentro(e, n)) { const y = Terrain.heightAt(e, n) - 0.3; tb.box(e, n, y, 0.28, 9, 0.28, u, C.palo); tb.box(e, n, y + 8.7, 1.1, 0.09, 0.09, u, C.palo); }
    }
    if (dentro(780, -693.2)) {
      const y = Terrain.heightAt(780, -693.2) - 0.2, v = [0.65, 0.76];
      tb.box(780, -693.2, y, 2.6, 1.9, 1.4, v, C.lamiera);
      tb.box(780, -693.2, y + 1.9, 3, 0.12, 1.8, v, C.tetto);
    }
    const geo = (this._pala ??= new THREE.IcosahedronGeometry(1, 0));
    for (let k = 0; k < 150; k++) {
      const q = k / 150, h = hash2(k, 71), h2 = hash2(k, 93);
      const e = 954 + 17 * q + (h - 0.5) * 1.6, n = -870 - 23 * q + (h2 - 0.5) * 1.6;
      if (!dentro(e, n)) continue;
      const s = 0.3 + h2 * 0.2, y = Terrain.heightAt(e, n) + 0.15 + ((h * 7) % 1) * 1.3;
      tb.addGeometry(geo.clone().scale(s, s * 1.15, s * 0.28).rotateY(h * 6.28).translate(e, y, -n), k % 3 ? C.pala : C.pala2);
    }
  },

  /** I blocchi di pietra in file nei depositi di marmo fra Via Goito e Via Loreto (satellite): posto, misure e passo indicativi. */
  marmi(t, tb, Tiles) {
    const C = (this._marmi ??= ['#d9d4c6', '#c9c3b4', '#bfae8c'].map((c) => new THREE.Color(c))), u = [0.83, -0.56], v = [0.56, 0.83];
    for (const [ce, cn, lungo, largo] of [[132, -531, 36, 30], [184, -500, 28, 20]]) {
      if (ce + 30 < t.e0 || ce - 30 > t.e1 || cn + 30 < t.n0 || cn - 30 > t.n1) continue;
      for (let a = -lungo / 2; a <= lungo / 2; a += 2.3) {
        for (let b = -largo / 2; b <= largo / 2; b += 3.4) {
          const h = hash2(Math.round(a * 7 + ce), Math.round(b * 5 + cn));
          if (h < 0.18) continue;                                                    // vuoti fra i blocchi
          const e = ce + u[0] * a + v[0] * (b + h - 0.5), n = cn + u[1] * a + v[1] * (b + h - 0.5);
          if (Tiles.at(e, n) !== t) continue;
          tb.box(e, n, Terrain.heightAt(e, n) - 0.1, 0.9 + h * 0.9, 0.5 + ((h * 7) % 1) * 0.8, 0.8, u, C[Math.floor(h * 29) % 3]);
        }
      }
    }
  },

  /**
   * L'ingresso del cimitero su Viale Cimitero (SV apr 2025, pano 40.811749,16.414045): pensilina chiara, due lame alte in cemento e il
   * cancello nero. Misure indicative (lame di 14 m).
   */
  ingresso(t, tb, Tiles) {
    const [e, n] = [47.2, -632.6];
    if (Tiles.at(e, n) !== t) return;
    const u = [0.69, -0.724], v = [0.724, 0.69], y = Terrain.heightAt(e, n) - 0.2;              // u lungo il muro, v verso la via
    const C = (this._ing ??= { bianco: new THREE.Color('#dcd8cc'), ombra: new THREE.Color('#c6c1b3'), nero: new THREE.Color('#2c2b29') });
    const box = (a, b, da, sx, sy, sz, c) => tb.box(e + u[0] * a + v[0] * b, n + u[1] * a + v[1] * b, y + da, sx, sy, sz, u, c);
    box(0, 0.6, 3.5, 12.5, 0.8, 3.2, C.bianco);                                                  // pensilina
    for (const a of [-5.9, -1.6, 3.4, 5.9]) box(a, 0.4, 0, 0.35, 3.5, 0.6, C.ombra);             // sostegni
    for (const a of [1.5, 2.9]) box(a, -0.6, 3.5, 1.05, 10.8, 1.7, C.bianco);                    // le due lame
    box(2.2, -0.6, 13.2, 0.4, 0.5, 1.2, C.ombra);
    for (let a = -5.6; a <= -1.9; a += 0.42) box(a, 0, 0.1, 0.07, 3.0, 0.07, C.nero);            // cancello pedonale
    for (let a = 3.8; a <= 5.6; a += 0.42) box(a, 0, 0.1, 0.07, 3.0, 0.07, C.nero);
  },

  /** Il portale di tufo col timpano nel muro di fronte (SV apr 2025, pano 40.811948,16.413798). */
  portale(t, tb, Tiles) {
    const [e, n] = [54, -583.5];
    if (Tiles.at(e, n) !== t) return;
    const u = [0.87, 0.49], y = Terrain.heightAt(e, n) - 0.3;
    const C = (this._por ??= { tufo: new THREE.Color('#c9b285'), cornice: new THREE.Color('#d8c49a'), buio: new THREE.Color('#4a2f24') });
    const box = (a, da, sx, sy, sz, c) => tb.box(e + u[0] * a, n + u[1] * a, y + da, sx, sy, sz, u, c);
    for (const a of [-1.9, 1.9]) box(a, 0, 1.2, 4.6, 0.8, C.cornice);                            // stipiti
    box(0, 0, 2.6, 3.6, 0.45, C.buio);                                                           // portone
    box(0, 4.6, 5, 0.5, 0.9, C.cornice);                                                         // trabeazione
    for (const [sx, da] of [[4, 5.1], [2.8, 5.45], [1.6, 5.8], [0.6, 6.15]]) box(0, da, sx, 0.36, 0.7, C.tufo);   // timpano a gradini
  },

  /**
   * Lotto 8: il parcheggio dietro la scuola (satellite) con la pensilina dei pannelli e qualche auto, i contrafforti del muro di Via
   * Grazia Deledda (SV mag 2025), i pali verdi di Via Bachelet, il rudere di tufo con due archi all'angolo fra Via Argentario e Via Rodi
   * col muretto e la lamiera (SV ott 2025), le coperture di lamiera della masseria di Contrada Salsa (satellite). Misure indicative.
   */
  lotto8(t, tb, Tiles) {
    if (t.e1 < 470 || t.e0 > 1040 || t.n1 < -860 || t.n0 > -500) return;
    const C = (this._l8 ??= Object.fromEntries(Object.entries({ asfalto: '#57565a', riga: '#d9d6cc', telaio: '#8b8e92', pannello: '#46597a', auto0: '#c9ccd0', auto1: '#3c3f46',
      auto2: '#8f2f2a', vetro: '#23272c', cemento: '#9b988f', palo: '#3f5a48', tufo: '#c9ae7e', tufoScuro: '#a98f66', vuoto: '#3a2f22', blocco: '#d8cdb2', lamiera: '#a6a8a6',
      ruggine: '#9a5f4c', terra: '#a8946c' }).map(([k, v]) => [k, new THREE.Color(v)])));
    const qui = (e, n) => Tiles.at(e, n) === t;
    const P = (e, n, su) => [e, Terrain.heightAt(e, n) + su, -n];
    const lastra = (A, B, D, E, nu, nv, su, colore) => {                      // quadrilatero A-B-E-D appoggiato sul terreno, a maglie
      const q = (u, v) => [(A[0] + (B[0] - A[0]) * u) * (1 - v) + (D[0] + (E[0] - D[0]) * u) * v, (A[1] + (B[1] - A[1]) * u) * (1 - v) + (D[1] + (E[1] - D[1]) * u) * v];
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const [a, b, c, d] = [q(i / nu, j / nv), q((i + 1) / nu, j / nv), q((i + 1) / nu, (j + 1) / nv), q(i / nu, (j + 1) / nv)];
          if (!qui((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)) continue;
          tb.quad(P(...a, su), P(...d, su), P(...c, su), P(...b, su), colore, null, [0, 1, 0]);
          tb.quad(P(...a, su), P(...b, su), P(...c, su), P(...d, su), colore, null, [0, 1, 0]);
        }
      }
    };
    // parcheggio
    lastra([879, -560], [917, -524], [897, -590], [950, -542], 14, 12, 0.14, C.asfalto);
    const u = [0.73, 0.68], v = [0.68, -0.73];                                // u: lungo il lato della scuola, v: verso il campo
    for (let k = 0; k < 6; k++) {
      const e = 894 + u[0] * k * 6.5, n = -578 + u[1] * k * 6.5;
      if (!qui(e, n) || k === 2) continue;
      const y = Terrain.heightAt(e, n) + 0.3;
      tb.box(e, n, y, 4, 0.75, 1.8, v, C[`auto${k % 3}`]);
      tb.box(e - v[0] * 0.3, n - v[1] * 0.3, y + 0.75, 2.2, 0.6, 1.7, v, C.vetro);
    }
    if (qui(934, -525)) {
      const c = [934, -525], y = Terrain.heightAt(...c);
      tb.box(...c, y + 3, 30, 0.18, 12, v, C.pannello);
      for (const a of [-12, -4, 4, 12]) for (const b of [-4.5, 4.5]) tb.box(c[0] + v[0] * a + u[0] * b, c[1] + v[1] * a + u[1] * b, y - 0.3, 0.2, 3.3, 0.2, v, C.telaio);
    }
    // contrafforti del muro di sostegno di Via Grazia Deledda (verso la strada)
    const D = [[823.4, -650.4], [834.4, -639.4], [848.4, -629.4], [861, -618], [873, -606], [888, -592]];
    for (let i = 0; i + 1 < D.length; i++) {
      const [a, b] = [D[i], D[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let s = 1; s < L; s += 2.4) {
        const e = a[0] + w[0] * s - w[1] * 0.34, n = a[1] + w[1] * s + w[0] * 0.34;
        if (qui(e, n)) tb.box(e, n, Terrain.heightAt(e, n) - 0.5, 0.45, 3.5, 0.2, w, C.cemento);
      }
    }
    for (const [e, n] of [[750, -543], [766, -528]]) if (qui(e, n)) { const y = Terrain.heightAt(e, n) - 0.3; tb.box(e, n, y, 0.18, 6.5, 0.18, u, C.palo); tb.box(e, n, y + 6.4, 0.7, 0.2, 0.3, u, C.palo); }
    // rudere di Via Argentario: conci di tufo, cima spezzata, due archi ciechi; muretto di cemento, blocchi e lamiera verso Via Rodi
    const alti = [6.4, 6.8, 6.2, 5.4, 5.8, 4.6, 4.2, 3.4, 3.8, 2.6], w = [0.76, 0.65];
    for (let k = 0; k < alti.length; k++) {
      const e = 484.5 + w[0] * k * 1.8, n = -690 + w[1] * k * 1.8;
      if (!qui(e, n)) continue;
      const y = Terrain.heightAt(e, n) - 0.3;
      tb.box(e, n, y, 1.82, alti[k], 0.8, w, k % 3 === 1 ? C.tufoScuro : C.tufo);
      if (k === 2 || k === 5) for (const [da, sx] of [[0.3, 1.5], [2.4, 1.1], [2.8, 0.6]]) tb.box(e, n, y + da, sx, da < 1 ? 2.1 : 0.4, 0.86, w, C.vuoto);
    }
    for (let k = 0; k < 6; k++) {
      const e = 479.6 + 2.6 * k * w[0], n = -685.3 + 2.6 * k * w[1];
      if (qui(e, n)) tb.box(e, n, Terrain.heightAt(e, n) - 0.3, 2.65, 1.3, 0.35, w, C.cemento);
    }
    for (const [e, n, l, h, sp, colore] of [[479.3, -693, 3.4, 2.2, 0.45, C.blocco], [481.6, -697.6, 6, 2.3, 0.12, C.lamiera]]) {
      if (qui(e, n)) tb.box(e, n, Terrain.heightAt(e, n) - 0.3, l, h, sp, [0.44, -0.9], colore);
    }
    // masseria: sopra la sagoma vera a L la copertura di lamiera con le costole e le chiazze di ruggine
    const M = DATA.city().find((b) => Math.hypot(b.c[0] - 1007, b.c[1] + 799) < 4);
    if (M?.top !== undefined && qui(1007, -799)) {
      const ring = M.rings[0], y = M.top + 0.07;
      for (const tri of THREE.ShapeUtils.triangulateShape(ring.map(([e, n]) => new THREE.Vector2(e, n)), [])) {
        const [a, b, c] = tri.map((i) => [ring[i][0], y, -ring[i][1]]);
        tb.tri(a, b, c, C.lamiera, null, [0, 1, 0]);
        tb.tri(a, c, b, C.lamiera, null, [0, 1, 0]);
      }
      for (let k = 0; k < 16; k++) {                                        // l'ala verso nord-est, da (1009, −777) a (1023, −810)
        const e = 1008.6 + k * 0.9, n = -779 - k * 2.1;
        tb.box(e, n, y, 9, k % 4 ? 0.12 : 0.16, 0.35, [0.92, 0.39], hash2(k, 5) < 0.25 ? C.ruggine : C.cemento);
      }
    }
  },

  /**
   * Lotto 9 (SV mag 2025): le recinzioni di rete e di pali ai bordi dei campi lungo Via Giovanni Bovio e Via Torquato Tasso, il lampione
   * e il palo di legno di Tasso 76, la piccola pala eolica dietro Bovio 71. Posizioni e misure indicative.
   */
  lotto9(t, tb, Tiles) {
    if (t.e1 < 680 || t.e0 > 900 || t.n1 < -1120 || t.n0 > -840) return;
    const C = (this._l9 ??= Object.fromEntries(Object.entries({ palo: '#6f6a5e', filo: '#8d8b84', legno: '#6b4f37', ferro: '#8f959a', pala: '#e6e6e2' }).map(([k, v]) => [k, new THREE.Color(v)])));
    const qui = (e, n) => Tiles.at(e, n) === t;
    this._case9 ??= DATA.city().filter((b) => b.c[0] > 640 && b.c[0] < 940 && b.c[1] > -1140 && b.c[1] < -810);
    const casa = (e, n) => this._case9.some((b) => [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([a, c]) => Plane.contains(b.rings[0], e + a, n + c)));
    const rete = (pts, colore) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = Math.round(L / 2.6);
        for (let j = 0; j < k; j++) {
          const s = (j + 0.5) / k, e = a[0] + (b[0] - a[0]) * s, n = a[1] + (b[1] - a[1]) * s;
          if (!qui(e, n) || casa(e, n)) continue;
          const y = Terrain.heightAt(e, n) - 0.15;
          tb.box(e, n, y, 0.09, 1.55, 0.09, w, colore);
          for (const h of [0.55, 0.95, 1.35]) tb.box(e, n, y + h, L / k + 0.02, 0.025, 0.025, w, C.filo);
        }
      }
    };
    const lato = (pts, d) => pts.map(([e, n]) => [e + 0.8 * d, n + 0.6 * d]);
    const bovio = [[688, -875], [722, -917], [754, -959], [787, -1003], [816, -1040], [866, -1101]];
    const tasso = [[729, -861], [760, -900], [790, -945], [830, -994], [874, -1049], [892, -1069]];
    rete(lato(bovio, -6), C.legno);
    rete(lato(tasso, 5.2), C.palo);
    if (qui(850, -1012)) { const y = Terrain.heightAt(850, -1012) - 0.3; tb.box(850, -1012, y, 0.2, 8, 0.2, [1, 0], C.ferro); tb.box(849.5, -1012.4, y + 7.9, 1, 0.15, 0.25, [0.8, 0.6], C.ferro); }
    if (qui(848.5, -1015)) tb.box(848.5, -1015, Terrain.heightAt(848.5, -1015) - 0.3, 0.26, 7, 0.26, [1, 0], C.legno);
    if (qui(842.5, -1035)) {
      const y = Terrain.heightAt(842.5, -1035) - 0.3, c = [842.5, -1035], u = [0.6, -0.8];
      tb.box(...c, y, 0.18, 10, 0.18, u, C.ferro);
      tb.box(...c, y + 9.8, 0.5, 0.5, 0.5, u, C.pala);
      for (const [a, h, sx, sy] of [[0, 10.5, 0.16, 1.7], [-0.9, 9.6, 1.5, 0.3], [0.9, 9.6, 1.5, 0.3]]) tb.box(c[0] + u[0] * a, c[1] + u[1] * a, y + h - (a ? 0.3 : 0), sx, sy, 0.08, u, C.pala);
    }
  },

  /**
   * Lotto 10 (SV ott 2025, satellite): la strada vicinale dei Pigni (Viale dei Pini in OSM: si disegna, non si percorre) fra i muretti
   * con la rete metallica, i pali della luce, il piazzale di terra del cantiere coi mucchi e i pilastri di tufo, il portale e il rudere
   * sul lato est. Posizioni e misure indicative.
   */
  lotto10(t, tb, Tiles) {
    if (t.e1 < 440 || t.e0 > 610 || t.n1 < -1150 || t.n0 > -900) return;
    const C = (this._l10 ??= Object.fromEntries(Object.entries({ asfalto: '#605e5c', muretto: '#cfc6b0', ferro: '#8d9296', sabbia: '#c9b48c', terra: '#b29a70', tufo: '#d0bd92', tufo2: '#bfa97c',
      palo: '#aaa79e', luce: '#e8e4d8', porta: '#7d6a55' }).map(([k, v]) => [k, new THREE.Color(v)])));
    const qui = (e, n) => Tiles.at(e, n) === t;
    const P = (e, n, su) => [e, Terrain.heightAt(e, n) + su, -n];
    const foglio = (a, b, c, d, colore) => { tb.quad(a, b, c, d, colore); tb.quad(d, c, b, a, colore); };
    const via = [[479.5, -919], [500, -951], [522.6, -990], [542, -1025], [566, -1070], [582, -1099], [590.5, -1112], [599, -1126], [604, -1135]];
    for (let i = 0; i + 1 < via.length; i++) {
      const [a, b] = [via[i], via[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], o = [-w[1], w[0]], k = Math.ceil(L / 3);
      for (let j = 0; j < k; j++) {
        const [s0, s1] = [(L * j) / k, (L * (j + 1)) / k], Q = (s, d) => [a[0] + w[0] * s + o[0] * d, a[1] + w[1] * s + o[1] * d], M = Q((s0 + s1) / 2, 0);
        if (!qui(...M)) continue;
        foglio(P(...Q(s0, -2.1), 0.16), P(...Q(s1, -2.1), 0.16), P(...Q(s1, 2.1), 0.16), P(...Q(s0, 2.1), 0.16), C.asfalto);
        for (const d of [-2.5, 2.5]) {                                        // muretto basso e rete
          const m = Q((s0 + s1) / 2, d), y = Terrain.heightAt(...m);
          tb.box(...m, y - 0.3, s1 - s0 + 0.05, 0.85, 0.3, w, C.muretto);
          const A = Q(s0, d), B = Q(s1, d);
          for (const h of [0.95, 1.65]) foglio([A[0], y + h, -A[1]], [B[0], y + h, -B[1]], [B[0], y + h + 0.06, -B[1]], [A[0], y + h + 0.06, -A[1]], C.ferro);
          for (const q of [0.25, 0.75]) {
            const p = Q(s0 + (s1 - s0) * q, d), R = [p[0] - w[0] * 0.035, p[1] - w[1] * 0.035], S = [p[0] + w[0] * 0.035, p[1] + w[1] * 0.035];
            foglio([R[0], y + 0.5, -R[1]], [S[0], y + 0.5, -S[1]], [S[0], y + 1.75, -S[1]], [R[0], y + 1.75, -R[1]], C.ferro);
          }
        }
      }
    }
    // pali della luce sul lato ovest
    for (const [e, n] of [[497, -951.5], [515.5, -983], [535, -1018], [555, -1056]]) {
      if (!qui(e, n)) continue;
      const y = Terrain.heightAt(e, n) - 0.3;
      tb.box(e, n, y, 0.22, 7.5, 0.22, [1, 0], C.palo);
      tb.box(e + 0.4, n + 0.2, y + 7.4, 0.9, 0.12, 0.2, [0.88, 0.48], C.luce);
    }
    // il piazzale di terra a ovest, coi mucchi e i pilastri
    const Q = [[477, -940], [465, -962], [493, -1003], [502, -1052], [541, -1088], [560, -1104], [577, -1096], [562, -1068], [520, -992], [498, -952]];
    const tri = THREE.ShapeUtils.triangulateShape(Q.map(([e, n]) => new THREE.Vector2(e, n)), []);
    const pezzi = (a, b, c, k) => {
      if (k > 0) {
        const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ab = m(a, b), bc = m(b, c), ca = m(c, a);
        for (const T of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) pezzi(...T, k - 1);
        return;
      }
      if (!qui((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) return;
      const [A, B, D] = [P(...a, 0.1), P(...b, 0.1), P(...c, 0.1)];
      tb.tri(A, B, D, C.sabbia, null, [0, 1, 0]);
      tb.tri(A, D, B, C.sabbia, null, [0, 1, 0]);
    };
    for (const [i, j, k] of tri) pezzi(Q[i], Q[j], Q[k], 3);
    const mucchio = (this._mucchio ??= new THREE.ConeGeometry(1, 1, 7));
    for (const [e, n, r, h] of [[492, -990, 6, 2.6], [499, -1003, 4, 1.8], [508, -1028, 5, 2], [487, -976, 3, 1.2]]) {
      if (qui(e, n)) tb.addGeometry(mucchio.clone().scale(r, h, r * 0.8).translate(e, Terrain.heightAt(e, n) + h / 2, -n), C.terra);
    }
    for (const [e, n, h] of [[541, -1074, 3.2], [527, -1064, 3], [505, -1036, 2.8], [495, -1022, 2.6], [566, -1094, 2.8]]) {
      if (!qui(e, n)) continue;
      const y = Terrain.heightAt(e, n) - 0.3;
      tb.box(e, n, y, 0.8, h, 0.8, [1, 0], C.tufo);
      tb.box(e, n, y + h, 1, 0.25, 1, [1, 0], C.tufo2);
    }
    // lato est: il portale coi pilastri di tufo e il rudere col cancello di lamiera
    const w = [0.48, -0.877], o = [0.877, 0.48];                              // lungo la strada (verso sud-est) e verso est
    const pezzo = (e, n, l, h, sp, colore, da = -0.3) => { if (qui(e, n)) tb.box(e, n, Terrain.heightAt(e, n) + da, l, h, sp, w, colore); };
    for (const [e, n] of [[537.3, -1012], [568.8, -1064.6]]) { pezzo(e, n, 1.1, 4.3, 1.1, C.tufo); pezzo(e, n, 1.35, 0.3, 1.35, C.tufo2, 4); }
    for (const [s, l, h] of [[-4.5, 4, 3.4], [-9, 4.5, 2.6], [-14, 5, 4.4], [-19, 4, 3.2]]) {
      const e = 568.8 + w[0] * s + o[0] * 0.2, n = -1064.6 + w[1] * s + o[1] * 0.2;
      pezzo(e, n, l, h, 0.6, s === -14 ? C.tufo2 : C.tufo);
    }
    pezzo(568.8 - w[0] * 1.6, -1064.6 - w[1] * 1.6, 1.8, 2.8, 0.1, C.porta);
  },

  /**
   * Lotto 11: le lastre accatastate nel piazzale della marmeria (satellite), la casa di mattoni sulla SP53 e le recinzioni di rete del
   * campo in Via Fosse Ardeatine (SV apr 2025). Posizioni e misure indicative.
   */
  lotto11(t, tb, Tiles) {
    if (t.e1 < 360 || t.e0 > 700 || t.n1 < -1140 || t.n0 > -940) return;
    const C = (this._l11 ??= ['#d9d4c6', '#c9c3b4', '#bfae8c', '#6f6a5e', '#8d8b84'].map((c) => new THREE.Color(c)));
    const qui = (e, n) => Tiles.at(e, n) === t;
    this._case11 ??= DATA.city().filter((b) => b.c[0] > 590 && b.c[0] < 720 && b.c[1] > -1150 && b.c[1] < -1040);
    for (const [ce, cn] of [[642, -1114], [650, -1103], [640, -1127]]) {
      for (let i = 0; i < 4; i++) {
        const e = ce + i * 1.9, n = cn + i * 1.1;
        if (!qui(e, n) || this._case11.some((b) => Plane.contains(b.rings[0], e, n))) continue;
        const h = hash2(i + ce, cn);
        tb.box(e, n, Terrain.heightAt(e, n) - 0.1, 1.9, 0.7 + h * 0.8, 0.7, [0.86, 0.5], C[Math.floor(h * 2.99)]);
      }
    }
    const rete = [[389.5, -957], [381.5, -990], [377.5, -1006]];                    // rete sul lato est di Via Fosse Ardeatine
    for (let i = 0; i + 1 < rete.length; i++) {
      const [a, b] = [rete[i], rete[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = Math.round(L / 2.6);
      for (let j = 0; j < k; j++) {
        const s = (j + 0.5) / k, e = a[0] + (b[0] - a[0]) * s, n = a[1] + (b[1] - a[1]) * s;
        if (!qui(e, n)) continue;
        const y = Terrain.heightAt(e, n) - 0.15;
        tb.box(e, n, y, 0.09, 1.5, 0.09, w, C[3]);
        for (const h of [0.55, 0.95, 1.35]) tb.box(e, n, y + h, L / k + 0.02, 0.025, 0.025, w, C[4]);
      }
    }
  },

  /**
   * Lotto 12: la carrareccia di terra che va alla masseria fra i campi (OSM, satellite), i lampioni della SP201 sul lato dei campi e il
   * canneto al bordo della strada (SV ott 2025). Posizioni e misure indicative.
   */
  lotto12(t, tb, Tiles) {
    if (t.e1 < 1100 || t.e0 > 1450 || t.n1 < -600 || t.n0 > -180) return;
    const C = (this._l12 ??= Object.fromEntries(Object.entries({ terra: '#c6ae86', palo: '#9a9d9f', luce: '#e6e3d8', canna: '#7d9440', canna2: '#97a84e', canna3: '#b0a866' }).map(([k, v]) => [k, new THREE.Color(v)])));
    const qui = (e, n) => Tiles.at(e, n) === t;
    const P = (e, n, su) => [e, Terrain.heightAt(e, n) + su, -n];
    const foglio = (a, b, c, d, colore) => { tb.quad(a, b, c, d, colore); tb.quad(d, c, b, a, colore); };
    const via = [[1178, -198], [1172, -208], [1136, -249], [1117, -271], [1113, -286], [1121, -299], [1170, -350], [1188, -370], [1214, -424], [1243, -482], [1245, -504],
      [1221, -524], [1195, -551], [1171, -561], [1152, -564], [1136, -575]];
    for (let i = 0; i + 1 < via.length; i++) {
      const [a, b] = [via[i], via[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], o = [-w[1], w[0]], k = Math.ceil(L / 4);
      for (let j = 0; j < k; j++) {
        const Q = (s, d) => [a[0] + w[0] * s + o[0] * d, a[1] + w[1] * s + o[1] * d], s0 = (L * j) / k, s1 = (L * (j + 1)) / k;
        if (qui(...Q((s0 + s1) / 2, 0))) foglio(P(...Q(s0, -1.5), 0.14), P(...Q(s1, -1.5), 0.14), P(...Q(s1, 1.5), 0.14), P(...Q(s0, 1.5), 0.14), C.terra);
      }
    }
    for (const [e, n] of [[1194, -217], [1217, -236], [1241, -255], [1265, -274], [1290, -295], [1314, -316], [1340, -337], [1361, -356], [1380, -388]]) {
      if (!qui(e, n)) continue;
      const y = Terrain.heightAt(e, n) - 0.3;
      tb.box(e, n, y, 0.18, 8, 0.18, [1, 0], C.palo);
      tb.box(e + 0.4, n + 0.5, y + 7.9, 1.2, 0.14, 0.24, [0.62, 0.78], C.luce);
    }
    for (let k = 0; k < 220; k++) {                                        // il canneto
      const u = hash2(k, 31), v = hash2(k, 57), e = 1404 + 17 * u + 3 * v, n = -445 - 15 * u - 6 * v;
      if (!qui(e, n)) continue;
      const y = Terrain.heightAt(e, n) - 0.1, h = 2 + hash2(k, 71) * 1.6, a = hash2(k, 83) * 3.14, dx = Math.cos(a) * 0.22, dn = Math.sin(a) * 0.22, pende = (hash2(k, 97) - 0.5) * 0.7;
      const A = [e - dx, y, -(n - dn)], B = [e + dx, y, -(n + dn)], T = [e + pende, y + h, -(n + pende * 0.6)], col = [C.canna, C.canna2, C.canna3][k % 3];
      tb.tri(A, B, T, col); tb.tri(B, A, T, col);
    }
  },

  /**
   * Lotto 13: la rete di recinzione in fondo a Via Cosenza e al campo di Via Ragusa (SV mag e ott 2025). Lamine sottili (4 triangoli a
   * palo) per non sprecare memoria.
   */
  lotto13(t, tb, Tiles) {
    if (t.e1 < 850 || t.e0 > 1000 || t.n1 < -400 || t.n0 > -270) return;
    const C = (this._l13 ??= ['#6f6a5e', '#8d8b84'].map((c) => new THREE.Color(c)));
    const foglio = (a, b, c, d, colore) => { tb.quad(a, b, c, d, colore); tb.quad(d, c, b, a, colore); };
    for (const rete of [[[944, -297], [971, -279]]]) {                 // il campo di Via Ragusa
      const [a, b] = rete, L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = Math.round(L / 2.6);
      for (let j = 0; j < k; j++) {
        const q = (s) => [a[0] + w[0] * s, a[1] + w[1] * s], [e, n] = q((L * (j + 0.5)) / k);
        if (Tiles.at(e, n) !== t) continue;
        const y = Terrain.heightAt(e, n) - 0.15, [e0, n0] = q((L * j) / k), [e1, n1] = q((L * (j + 1)) / k);
        foglio([e - w[0] * 0.05, y, -(n - w[1] * 0.05)], [e + w[0] * 0.05, y, -(n + w[1] * 0.05)], [e + w[0] * 0.05, y + 1.5, -(n + w[1] * 0.05)], [e - w[0] * 0.05, y + 1.5, -(n - w[1] * 0.05)], C[0]);
        for (const h of [0.6, 1.35]) foglio([e0, y + h, -n0], [e1, y + h, -n1], [e1, y + h + 0.03, -n1], [e0, y + h + 0.03, -n0], C[1]);
      }
    }
  },

  /**
   * Lotto 14: le strade di terra a tornanti del colle dell'Acquedotto (satellite) e la rete del campo in fondo a Via Ragusa (SV mag 2025).
   */
  lotto14(t, tb, Tiles) {
    if (t.e1 < 990 || t.e0 > 1730 || t.n1 < -290 || t.n0 > 90) return;
    const C = (this._l14 ??= ['#c6ae86', '#6f6a5e', '#8d8b84'].map((c) => new THREE.Color(c)));
    const foglio = (a, b, c, d, colore) => { tb.quad(a, b, c, d, colore); tb.quad(d, c, b, a, colore); };
    const P = (e, n, su) => [e, Terrain.heightAt(e, n) + su, -n];
    // lotto 15: tracciato riletto sul satellite a 18z (il primo era spostato di qualche decina di metri)
    const via = [[1693, 84], [1672, 59], [1650, 45], [1616, 18], [1637, 8], [1675, 18], [1713, 26], [1723, 3], [1690, -2], [1672, -3], [1657, -20], [1690, -18], [1718, -10]];
    for (let i = 0; i + 1 < via.length; i++) {
      const [a, b] = [via[i], via[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], o = [-w[1], w[0]], k = Math.ceil(L / 5);
      for (let j = 0; j < k; j++) {
        const Q = (s, d) => [a[0] + w[0] * s + o[0] * d, a[1] + w[1] * s + o[1] * d], s0 = (L * j) / k, s1 = (L * (j + 1)) / k;
        if (Tiles.at(...Q((s0 + s1) / 2, 0)) === t) foglio(P(...Q(s0, -1.6), 0.18), P(...Q(s1, -1.6), 0.18), P(...Q(s1, 1.6), 0.18), P(...Q(s0, 1.6), 0.18), C[0]);
      }
    }
    const a = [1009, -259.5], b = [1025.5, -276.5], L = Math.hypot(b[0] - a[0], b[1] - a[1]), w = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = Math.round(L / 2.4);
    for (let j = 0; j < k; j++) {
      const q = (s) => [a[0] + w[0] * s, a[1] + w[1] * s], [e, n] = q((L * (j + 0.5)) / k);
      if (Tiles.at(e, n) !== t) continue;
      const y = Terrain.heightAt(e, n) - 0.15, [e0, n0] = q((L * j) / k), [e1, n1] = q((L * (j + 1)) / k);
      foglio([e - w[0] * 0.05, y, -(n - w[1] * 0.05)], [e + w[0] * 0.05, y, -(n + w[1] * 0.05)], [e + w[0] * 0.05, y + 1.5, -(n + w[1] * 0.05)], [e - w[0] * 0.05, y + 1.5, -(n - w[1] * 0.05)], C[1]);
      for (const h of [0.6, 1.35]) foglio([e0, y + h, -n0], [e1, y + h, -n1], [e1, y + h + 0.03, -n1], [e0, y + h + 0.03, -n0], C[2]);
    }
  },

  /** Lotto 16: il piazzale asfaltato accanto a Via Tiziano, dietro la chiesa (SV ott 2025). Misure indicative. */
  lotto16(t, tb, Tiles) {
    if (t.e1 < 1695 || t.e0 > 1725 || t.n1 < 170 || t.n0 > 196) return;
    const C = (this._l16 ??= new THREE.Color('#5d5c5a'));
    const P = (e, n) => [e, Terrain.heightAt(e, n) + 0.12, -n];
    for (let e = 1698; e < 1716; e += 3) {
      for (let n = 174; n < 192; n += 3) {
        if (Tiles.at(e + 1.5, n + 1.5) !== t) continue;
        tb.quad(P(e, n), P(e, n + 3), P(e + 3, n + 3), P(e + 3, n), C, null, [0, 1, 0]);
        tb.quad(P(e, n), P(e + 3, n), P(e + 3, n + 3), P(e, n + 3), C, null, [0, 1, 0]);
      }
    }
  },

  /** I muri nella mesh del riquadro `t`, solo da vicino. */
  build(t, tb, Tiles) {
    this.lotto7(t, tb, Tiles);
    this.lotto8(t, tb, Tiles);
    this.lotto9(t, tb, Tiles);
    this.lotto10(t, tb, Tiles);
    this.lotto11(t, tb, Tiles);
    this.lotto12(t, tb, Tiles);
    this.lotto13(t, tb, Tiles);
    this.lotto14(t, tb, Tiles);
    this.lotto16(t, tb, Tiles);
    if (t.e1 < -340 || t.e0 > 1800 || t.n1 < -1220 || t.n0 > 300) return;
    this.marmi(t, tb, Tiles);
    this.ingresso(t, tb, Tiles);
    this.portale(t, tb, Tiles);
    this._muri ??= MURI.map((m) => ({ ...m, P: tratti(m), c: new THREE.Color(m.colore), cima: m.cima ? new THREE.Color(m.cima) : new THREE.Color(m.colore).multiplyScalar(1.08), fuga: new THREE.Color(m.colore).multiplyScalar(0.8) }));
    for (const m of this._muri) {
      let percorso = 0;
      for (let i = 0; i + 1 < m.P.length; i++) {
        const [e0, n0, re0, rn0] = m.P[i], [e1, n1, re1, rn1] = m.P[i + 1], l = Math.hypot(e1 - e0, n1 - n0);
        const e = (e0 + e1) / 2, n = (n0 + n1) / 2, prima = percorso;
        percorso += l;
        if (l < 0.1 || l > 8 || Tiles.at(e, n) !== t) continue;
        const u = [(e1 - e0) / l, (n1 - n0) / l], via = Terrain.heightAt((re0 + re1) / 2, (rn0 + rn1) / 2);
        const piede = Math.min(via, Terrain.heightAt(e, n)) - 0.5, cima = via + m.alto + (hash2(Math.round(e), Math.round(n)) - 0.5) * 0.15;
        const sp = m.sottile ? 0.09 : m.guardrail || m.alto < 0.1 ? 0.02 : 0.5;
        tb.box(e, n, piede, l + 0.08, cima - piede, sp, u, m.c);
        tb.box(e, n, cima, l + 0.1, 0.18, sp + 0.16, u, m.cima);
        const [vx, vy] = m.via ?? [4, 0], lato = m.lato ?? (Math.sign(u[1] * vx - u[0] * vy) || 1);
        const dentro = [u[1] * (sp / 2 + 0.04) * lato, -u[0] * (sp / 2 + 0.04) * lato];           // la faccia verso la via
        if (m.cippi && Math.floor(prima / m.cippi) !== Math.floor(percorso / m.cippi)) {                // lesena col cippo tondo in cima
          tb.box(e + dentro[0], n + dentro[1], piede, 0.45, cima - piede, 0.12, u, m.cima);
          const tondo = (this._tondo ??= new THREE.CylinderGeometry(0.45, 0.45, 0.34, 8, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).toNonIndexed());
          tb.addGeometry(tondo.clone().rotateY(Math.atan2(u[1], u[0])).translate(e + dentro[0] * 0.5, cima + 0.18, -(n + dentro[1] * 0.5)), m.cima);
        }
        if (m.zoccolo) {                                                                      // la parte bassa senza intonaco
          const z = (this._zoc ??= new THREE.Color(m.zoccolo));
          tb.box(e + dentro[0] * 0.9, n + dentro[1] * 0.9, piede, l + 0.06, via + 1.1 - piede, 0.08, u, z);
        }
        if (m.dipinto) {                                                        // il muro dipinto: macchie di colore, senza figure né scritte
          const tinte = (this._tinte ??= ['#7fa35c', '#d8b24a', '#6f93b5', '#c4805c'].map((c) => new THREE.Color(c)));
          const h = hash2(Math.round(e * 5), Math.round(n * 5));
          tb.box(e + dentro[0], n + dentro[1], via + 0.25 + h * 0.3, l * 0.55, 0.5 + h * 0.9, 0.04, u, tinte[Math.floor(h * 3.99)]);
        }
        if (m.blocchi) tb.box(e, n, cima + 0.18, 1.1, 0.28, sp + 0.04, u, m.c);                        // i blocchetti sul parapetto
        if (m.sbarre) {                                                                                 // cancellata: aste e corrente
          const ferro = (this._ferri ??= new Map()).get(m.sbarre) ?? this._ferri.set(m.sbarre, new THREE.Color(m.sbarre)).get(m.sbarre);
          const h = m.su ?? 2.5 - m.alto, k = Math.max(1, Math.round(l / 0.45));
          for (let j = 0; j < k; j++) tb.box(e + u[0] * l * ((j + 0.5) / k - 0.5), n + u[1] * l * ((j + 0.5) / k - 0.5), cima + 0.1, 0.06, h, 0.05, u, ferro);
          tb.box(e, n, cima + h - 0.25, l + 0.05, 0.07, 0.07, u, ferro);
        }
        if (m.guardrail) {
          const zinco = (this._zinco ??= new THREE.Color('#a4a7aa'));
          tb.box(e, n, piede, 0.09, via + 0.75 - piede, 0.09, u, zinco);
          tb.box(e + dentro[0], n + dentro[1], via + 0.45, l + 0.05, 0.3, 0.06, u, zinco);
        }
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
          const tinte = (this._blu ??= new Map()), blu = tinte.get(m.ringhiera) ?? tinte.set(m.ringhiera, new THREE.Color(m.ringhiera)).get(m.ringhiera);
          for (const q of [-0.3, 0.3]) tb.box(e + u[0] * l * q, n + u[1] * l * q, cima + 0.1, 0.09, 1.1, 0.09, u, blu);
          for (const h of [0.7, 1.15]) tb.box(e, n, cima + h, l + 0.05, 0.06, 0.06, u, blu);
        }
        if (m.alto > 3) for (const q of [0.33, 0.66]) tb.box(e + u[1] * 0.26, n - u[0] * 0.26, via + m.alto * q, l + 0.06, 0.08, 0.03, u, m.fuga);   // filari e giunti
        if (m.alto === 10 && i % 3 === 1) tb.box(e + u[1] * 0.27, n - u[0] * 0.27, via + 6.8, 1.6, 1.1, 0.05, u, (this._buio ??= new THREE.Color('#4b4a46')));
      }
    }
  },
};

export { Periferia };
