// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import * as THREE from 'three';
import { CONFIG, PALETTE } from '../config.js';
import { Plane, clamp, hash2, lerp, rng } from '../util.js';
import { DATA, GEO, PROSPETTI } from '../dati.js';
import { Ravine, Terrain } from '../terreno.js';
import { TriBuilder, vertexColorMaterial, wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { SURF, Tiles } from '../riquadri.js';
import { Celle } from '../celle.js';
import { Meninni } from './meninni.js';
import { Capotenda } from './capotenda.js';
import { Scacchi } from './casino-scacchi.js';
import { Sportland } from './sportland.js';
import { Villette } from './villette.js';
import { FACCIATE } from './chiese.js';
import { SCUOLE } from './scuole.js';
import { Landmark } from '../landmark.js';

/**
 * zona-villa · LE FILE DELLA VILLA COMUNALE contate su Google Earth 3D (vista zenitale ruotata con l'asse orizzontale, giu 2024,
 * tre viste a 16,7 px/m; Street View: Corso V. Emanuele ott 2025, Viale Orsini mag 2025). Coordinate (u, v) lungo l'asse della villa
 * (origine (186,4, −133,65), direzione (0,9335, 0,359), v verso nord). Le file esterne (R1 nord, R5 sud) sono i filari dei marciapiedi
 * in VIE_ALBERI; qui le tre interne: R2 (nord), R3 (centrale, a tratti) e R4 (sud). Ogni fila è un elenco di tratti [u0, u1] con la
 * quota v misurata in tre punti (u = 45, 130, 185) e interpolata. Dove la fila non c'è: fontana ovest (u 24–34), chiosco ovest
 * (u 50–59), aiuola (u 71–83), piazzetta del Monumento ai Caduti (u 90–119), aiuola tonda (u 120–162 al centro), chiosco est (u 150–162),
 * fontana est (u 186–197). Il numero di file cambia lungo la villa: 5 a ovest (u < 90), 4 attorno al monumento (u 119–150), 5 a est.
 */
const VILLA_ASSE = { o: [186.4, -133.65], d: [0.9335, 0.359], n: [-0.359, 0.9335] };
const villaPunto = (u, v) => [VILLA_ASSE.o[0] + VILLA_ASSE.d[0] * u + VILLA_ASSE.n[0] * v, VILLA_ASSE.o[1] + VILLA_ASSE.d[1] * u + VILLA_ASSE.n[1] * v];
const FILE_VILLA = [
  { v: [[45, 3.6], [130, 7.2], [185, 6.2]], seg: [[-12, 90], [119, 222]] },                                                      // R2
  { v: [[45, -0.6], [130, 0.9], [185, 0.3]], seg: [[-12, 24], [34, 50], [59, 71], [83, 90], [162, 186], [197, 222]] },           // R3
  { v: [[45, -5.7], [130, -3.6], [185, -5.0]], seg: [[-12, 90], [120, 222]] },                                                   // R4
];
const villaV = (anc, u) => (u <= anc[0][0] ? anc[0][1] : u >= anc[anc.length - 1][0] ? anc[anc.length - 1][1]
  : (() => { const i = anc.findIndex((q) => q[0] > u); return lerp(anc[i - 1][1], anc[i][1], (u - anc[i - 1][0]) / (anc[i][0] - anc[i - 1][0])); })());
const VIE_ALBERI = [
  { via: 'Corso Vittorio Emanuele', lato: 'nord', tipo: 'cubo', separate: true, scosta: 4.2, passo: 4.6 },   // 36 P.za Scacchi, 34, 32, 14, 6: tutta la via; zona-villa: chiome separate come in Earth, 7,7 m dalla mezzeria
  { via: 'Corso Vittorio Emanuele', lato: 'sud', tipo: 'palla', est: [177, 262], passo: 11 },       // 14 e 6 C.so V. Emanuele
  { via: 'Viale Orsini', lato: 'sud', tipo: 'cubo', separate: true, passo: 4.6 },                    // 1 P.za Scacchi, 91, 10 Via Libertà, 45: tutta la via; zona-villa: chiome separate
  { via: 'Piazza Benedetto XIII', linea: [[46, -22.5], [106, -19]], tipo: 'cubo', passo: 6.5, marciapiede: true },     // 8, 13 e 18 P.za Benedetto XIII: lato sud, metà est (marciapiede rialzato dietro gli alberi)
  { via: 'Piazza Benedetto XIII', linea: [[22, -27.2], [40, -27.8]], tipo: 'cubo', passo: 6, marciapiede: true },   // SV 20 P.za B. XIII, mag 2025: l'albero davanti alla casa bassa dal portone verde
  { via: 'Corso Aldo Moro', lato: 'est', tipo: 'palla', nord: [345, 760], passo: 12 },              // 8, 19, 37, 38, 75, 104, 138 C.so Aldo Moro, 77 Via Maiorana
  { via: 'Corso Aldo Moro', lato: 'ovest', tipo: 'palla', nord: [345, 760], passo: 12 },
  { via: 'Via Libertà', lato: 'est', tipo: 'palla', passo: 8, colore: 'rosso' },                    // 7 Via Libertà: due rossi scuri e uno verde
  { via: 'Via Giardini', lato: 'ovest', tipo: 'palla', nord: [375, 440], passo: 12 },               // 38 e 46 Via Giardini
  { via: 'Via Giardini', lato: 'est', tipo: 'palla', nord: [465, 500], passo: 16 },                 // 58 Via Giardini; al 59 non ce ne sono più
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [165, 205], passo: 12 }, // 56 C.so G. di Vittorio
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [316, 345], passo: 12 }, // 25 Via G. Bruno
  { via: 'Corso Giuseppe di Vittorio', lato: 'est', tipo: 'palla', nord: [385, 428], passo: 12 },   // 134 C.so G. di Vittorio verso sud, 92 Via F. Meninni
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [392, 425], passo: 12 }, // 92 Via F. Meninni
  { via: 'Corso Giuseppe di Vittorio', lato: 'est', tipo: 'palla', nord: [495, 540], passo: 14, colore: 'rosso' }, // 140: uno rosso scuro, poi verdi
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'grande', nord: [435, 490], passo: 8 }, // 134, verso nord: filare scuro lungo la ringhiera azzurra
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [492, 600], passo: 20 }, // 140 e 135: radi
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [600, 695], passo: 12 }, // 143
  // blocco 4.14 (secondo lotto)
  { via: 'Corso Giuseppe di Vittorio', lato: 'ovest', tipo: 'palla', nord: [695, 738], passo: 12 }, // 172 C.so G. di Vittorio: fino al sottopasso
  { via: 'Corso Giuseppe di Vittorio', lato: 'est', tipo: 'palla', nord: [640, 738], passo: 12, colore: 'rosso' }, // 172: verdi e rossi scuri
  // zona-villa: l'isola ha due file di chiome potate a parallelepipedo lungo i due lati lunghi (una per lato, chiome separate) e un
  // piccolo gruppo sulla punta ovest (Earth 3D zenitale giu 2024; SV 33 P.za Pellicciari mag 2025: la fila nord)
  { via: 'Piazza Giuseppe Pellicciari', linea: [[118.0, -121.5], [157.0, -130.5]], tipo: 'cubo', interno: true, passo: 5.4, escludi: [[162, -137, 3.5]] },
  { via: 'Piazza Giuseppe Pellicciari', linea: [[121.4, -133.4], [153.5, -140.1]], tipo: 'cubo', interno: true, passo: 5.4, fase: 1.4, escludi: [[162, -137, 3.5]] },
  { via: 'Piazza Giuseppe Pellicciari', linea: [[113.2, -122.4], [116.0, -129.4]], tipo: 'cubo', interno: true, passo: 3.6, fase: 0.8 },
  // blocco 10 della coda: 1, 10, 44 e 53 Via Fontana la Stella (ott 2025), alberi sul marciapiede nord
  { via: 'Via Fontana la Stella', lato: 'nord', tipo: 'palla', est: [95, 290], passo: 10 },
  // blocco 10, terzo giro (corsi e viali della città, panorami mag e ott 2025; Via Bari lug 2019): passi letti dalle foto
  { via: 'Via Alcide De Gasperi', lato: 'est', tipo: 'palla', nord: [-650, -500], passo: 11 },        // 113 Via A. De Gasperi
  { via: 'Via Alcide De Gasperi', lato: 'nord', tipo: 'palla', est: [150, 290], passo: 12 },          // verso il cimitero: chiome potate
  { via: 'Viale Regina Margherita', lato: 'nord', tipo: 'palla', est: [480, 600], passo: 12 },        // 4 V.le R. Margherita
  { via: 'Viale Regina Margherita', lato: 'sud', tipo: 'palla', est: [480, 600], passo: 12 },
  { via: 'Via Tripoli', lato: 'sud', tipo: 'palla', est: [540, 700], passo: 14 },                     // 71 Via Tripoli
  { via: 'Via Tripoli', lato: 'nord', tipo: 'palla', est: [840, 930], passo: 12 },                    // 131 Via Tripoli: sui due lati
  { via: 'Via Tripoli', lato: 'sud', tipo: 'palla', est: [840, 930], passo: 12 },
  { via: 'Via Bari', lato: 'nord', tipo: 'palla', est: [1160, 1260], passo: 10 },                     // 150 Via Bari (lug 2019)
  { via: 'Via Falcone e Borsellino', lato: 'nord', tipo: 'palla', nord: [950, 1300], passo: 24 },     // filari radi ai due lati
  { via: 'Via Falcone e Borsellino', lato: 'sud', tipo: 'palla', nord: [950, 1300], passo: 24 },
  // blocco 10, quarto giro (mag, apr e ott 2025)
  { via: 'Via Trieste', lato: 'est', tipo: 'palla', nord: [-260, -150], passo: 12 },                  // 40 Via Trieste
  { via: 'Via Trieste', lato: 'ovest', tipo: 'palla', nord: [-260, -150], passo: 12 },
  { via: 'Via Ludovico Maiorana', lato: 'nord', tipo: 'palla', est: [370, 420], passo: 14 },          // 71 Via L. Maiorana
  { via: 'Via Ludovico Maiorana', lato: 'sud', tipo: 'palla', est: [370, 420], passo: 14 },
  { via: 'Via Maurizio Lettieri', lato: 'est', tipo: 'palla', nord: [640, 720], passo: 14 },          // 59 Via M. Lettieri
  { via: 'Via Maurizio Lettieri', lato: 'ovest', tipo: 'palla', nord: [640, 720], passo: 14 },
  { via: 'Via Luigi Cadorna', lato: 'est', tipo: 'palla', nord: [430, 500], passo: 14 },              // 70 Via L. Cadorna
  // blocco 10, quinto giro (mag e ott 2025)
  { via: 'Via Antonio Punzi', lato: 'ovest', tipo: 'palla', nord: [400, 540], passo: 12 },            // 68 e 99 Via A. Punzi
  { via: 'Via Antonio Punzi', lato: 'est', tipo: 'palla', nord: [590, 650], passo: 12 },              // 93
  { via: 'Via Cardinale Fini', lato: 'est', tipo: 'palla', nord: [585, 660], passo: 12 },             // 4 Via L. Maiorana
  { via: 'Via Annibale Moles', lato: 'nord', tipo: 'palla', est: [-40, 70], passo: 11 },              // 4 Via Dante: sui due lati
  { via: 'Via Annibale Moles', lato: 'sud', tipo: 'palla', est: [-40, 70], passo: 11 },
  { via: 'Via Annibale Moles', lato: 'sud', tipo: 'palla', est: [340, 400], passo: 11, colore: 'rosso' }, // 104 C.so A. Moro
  { via: 'Via Annibale Moles', lato: 'nord', tipo: 'palla', est: [340, 400], passo: 11 },
  { via: 'Via Casale', lato: 'sud', tipo: 'palla', est: [1050, 1190], passo: 9 },                     // 251 Via Casale: filare fitto
  // blocco 10, sesto giro (mag e ott 2025)
  { via: 'Via Loreto', lato: 'sud', tipo: 'cipresso', est: [80, 135], passo: 4 },                     // 54° verso nord-est da Via Loreto: filare di cipressi
  { via: 'Via Nazario Sauro', lato: 'est', tipo: 'palla', nord: [530, 575], passo: 11 },              // 1b Via V. Alfieri
  { via: 'Via Gianberardino Panni', lato: 'sud', tipo: 'palla', est: [285, 330], passo: 11 },         // 54 Via G. Panni
  { via: 'Via Gianberardino Panni', lato: 'nord', tipo: 'palla', est: [325, 370], passo: 11, colore: 'rosso' },
  // blocco 10, settimo giro (mag e ott 2025)
  { via: 'Via Vincenzo Ragni', lato: 'nord', tipo: 'palla', est: [1040, 1130], passo: 12 },           // 183 Via V. Ragni
  { via: 'Via Padova', lato: 'est', tipo: 'palla', nord: [-230, -180], passo: 9, colore: 'rosso' },   // 14 Via Padova: nel giardino della scuola
  { via: 'Via Fazzatoia', lato: 'est', tipo: 'palla', nord: [800, 900], passo: 12 },                  // 32 Via Fazzatoia
  { via: 'Via Fazzatoia', lato: 'ovest', tipo: 'palla', nord: [800, 900], passo: 12 },
];
for (const fila of FILE_VILLA) {
  for (const [u0, u1] of fila.seg) {
    for (let ua = u0, k = 0; ua < u1 - 1; ua += 18.4, k++) {
      const ub = Math.min(u1, ua + 18.4);
      VIE_ALBERI.push({ via: 'Villa Comunale', linea: [villaPunto(ua, villaV(fila.v, ua)), villaPunto(ub, villaV(fila.v, ub))], tipo: 'cubo', interno: true, passo: 4.6, fase: 2.3 });
    }
  }
}
const VIE_ARREDO = [
  { via: 'Corso Aldo Moro', lati: ['est', 'ovest'], tipo: 'lampione2', passo: 45 },                 // 8, 38, 75: due bracci, sui due lati quasi di fronte
  { via: 'Viale Orsini', lati: ['nord'], tipo: 'braccio', passo: 45 },                              // 1 P.za Scacchi, 91, 45: un braccio curvo, solo lato nord
  { via: 'Corso Vittorio Emanuele', lati: ['sud'], tipo: 'braccio', est: [177, 340], passo: 45 },   // 14: un braccio curvo
  { via: 'Via Giardini', lati: ['est'], tipo: 'palo', nord: [295, 600], passo: 45 },                // 8 Via Giardini, 95 Via Maiorana
  { via: 'Corso Giuseppe di Vittorio', lati: ['est'], tipo: 'palo', nord: [420, 700], passo: 45 },  // 134 e 143: palo alto e sottile
  { via: 'Via Matteotti', lati: ['nord'], tipo: 'panchina', est: [205, 232], passo: 9 },            // 17 Via Matteotti
  { via: 'Via Matteotti', lati: ['nord'], tipo: 'fioriera', est: [209, 236], passo: 9 },
  // blocco 4.14 (secondo lotto). «sospesa»: lampada appesa a un cavo teso tra le case, in mezzo alla via, sopra l'altezza dei mezzi
  { via: 'Corso Giuseppe di Vittorio', lati: ['est'], tipo: 'palo', nord: [880, 1230], passo: 45 }, // 227, 255, 259, 236, 261 C.so G. di Vittorio
  { via: 'Via Giuseppe Garibaldi', tipo: 'sospesa', nord: [88, 295], passo: 48 },                   // 20 P.za Scacchi, 16, 43, 53, 77 Via G. Garibaldi
  { via: 'Via San Vito Vecchio', tipo: 'sospesa', nord: [-440, -170], passo: 55 },                  // 5, 25, 70, 87 Via S. Vito Vecchio
  { via: 'Via Ventiquattro Maggio', tipo: 'sospesa', nord: [-262, -160], passo: 40 },               // 15 e 34 Via XXIV Maggio
  { via: 'Via Federico Meninni', tipo: 'sospesa', est: [1262, 1335], passo: 40 },                   // 294 e 304 Via F. Meninni
  { via: 'Via Firenze', tipo: 'sospesa', est: [338, 417], passo: 40 },                              // 47 Via A. De Gasperi
  { via: 'Via Federico Meninni', tipo: 'sospesa', est: [640, 900], passo: 55 },                    // blocco 10: 130, 137 e 163 Via F. Meninni
  { via: 'Via Federico Meninni', tipo: 'sospesa', est: [1025, 1100], passo: 55 },                  // blocco 10: 255 Via F. Meninni (mag 2025)
  { via: 'Via Firenze', lati: ['sud'], tipo: 'palo', est: [417, 545], passo: 45 },                  // 11 Via Firenze, 94 Via Trieste
  { via: 'Piazza Giuseppe Pellicciari', lati: ['nord', 'sud'], tipo: 'pastorale', passo: 30,         // 6 Via S. Vito Vecchio, 21 e 33 P.za Pellicciari
    escludi: [[104, -135, 24], [118, -147, 13]] },                                                   // sulla piazzetta di Sant'Agostino ci sono quelli veri (PIAZZETTA)
  // blocco 10 della coda
  { via: 'Via Fontana la Stella', lati: ['nord'], tipo: 'pastorale', est: [125, 305], passo: 30 },  // 1, 10 e 44 Via Fontana la Stella
  { via: 'Via Michelangelo Calderoni', lati: ['sud'], tipo: 'dissuasore', est: [49, 90], passo: 3 }, // 24 Via M. Calderoni: paletti neri
  { via: 'Corso Canio Musacchio', tipo: 'sospesa', est: [460, 680], passo: 45 },                   // 7 e 71 C.so C. Musacchio
  { via: 'Via Bari', tipo: 'sospesa', est: [850, 1000], passo: 45 },                               // 2 Via Bari
  { via: 'Via Bari', lati: ['nord'], tipo: 'palo', est: [1150, 1260], passo: 35 },                 // 150 Via Bari
  { via: 'Via Bari', lati: ['nord'], tipo: 'panchina', est: [1190, 1205], passo: 9 },
  { via: 'Via Alcide De Gasperi', lati: ['est'], tipo: 'palo', nord: [-680, -450], passo: 40 },    // 113
  { via: 'Via Alcide De Gasperi', lati: ['sud'], tipo: 'palo', est: [150, 290], passo: 40 },
  { via: 'Viale Regina Margherita', lati: ['nord'], tipo: 'palo', est: [270, 600], passo: 40 },    // 4 e 22
  { via: 'Via Tripoli', lati: ['nord'], tipo: 'palo', est: [340, 900], passo: 45 },                // 131 e incrocio a est di 341
  { via: 'Via Pozzo Pateo', lati: ['sud'], tipo: 'palo', nord: [1040, 1280], passo: 45 },          // i pini ci sono già (pineta)
  { via: 'Via Novella', tipo: 'sospesa', nord: [-400, -170], passo: 50 },                          // 1 Via Novella
  { via: 'Via Luigi Cadorna', tipo: 'sospesa', nord: [220, 320], passo: 40 },                      // 35 Via L. Cadorna
  { via: 'Via Armando Diaz', tipo: 'sospesa', nord: [200, 420], passo: 55 },                       // 37 Via Archiola, 101 Via F. Meninni
  { via: 'Via Luigi Cadorna', lati: ['est'], tipo: 'palo', nord: [420, 520], passo: 40 },          // 70
  { via: 'Via Armando Diaz', lati: ['ovest'], tipo: 'panchina', nord: [465, 482], passo: 9 },      // 76 Via A. Diaz
  { via: 'Via Ludovico Maiorana', lati: ['sud'], tipo: 'palo', est: [60, 300], passo: 45 },        // 01 e capo ovest
  { via: 'Via Ludovico Maiorana', lati: ['sud'], tipo: 'pastorale', est: [350, 420], passo: 30 },  // 71
  { via: 'Via Maurizio Lettieri', lati: ['est'], tipo: 'palo', nord: [740, 880], passo: 45 },      // 67 e 128
  { via: 'Via Antonio Punzi', tipo: 'sospesa', nord: [380, 470], passo: 45 },                      // 68 Via A. Punzi
  { via: 'Via San Domenico', tipo: 'sospesa', est: [640, 800], passo: 55 },                        // 47 Via S. Domenico
  { via: 'Via Antonio Punzi', lati: ['ovest'], tipo: 'palo', nord: [590, 650], passo: 40 },        // 93
  { via: 'Via Cardinale Fini', lati: ['est'], tipo: 'palo', nord: [585, 690], passo: 45 },         // 4 Via L. Maiorana
  { via: 'Via Francesco Baracca', lati: ['ovest'], tipo: 'palo', nord: [500, 600], passo: 45 },    // 73 Via F. Baracca
  { via: 'Via Nazario Sauro', tipo: 'sospesa', nord: [360, 460], passo: 50 },                      // 64 Via N. Sauro
  { via: 'Via Cesare Battisti', tipo: 'sospesa', nord: [230, 320], passo: 55 },                    // 149 Via V. Ragni
  { via: 'Via Primo Maggio', tipo: 'sospesa', est: [90, 190], passo: 50 },                         // 11 Via Primo Maggio
  { via: 'Via Orti', tipo: 'sospesa', est: [200, 280], passo: 50 },                                // 50 Via Orti
  { via: 'Via Pisa', tipo: 'sospesa', est: [760, 860], passo: 55 },                                // 18 Via Pisa
  { via: 'Via Solferino', tipo: 'sospesa', est: [90, 190], passo: 55 },                            // 1 Via Solferino
  { via: 'Via Livorno', tipo: 'sospesa', est: [700, 830], passo: 55 },                             // 14 Via Livorno
  { via: 'Via Vincenzo Ragni', lati: ['nord'], tipo: 'palo', est: [1000, 1060], passo: 45 },       // 183
  { via: 'Via Emilio Guida', lati: ['nord'], tipo: 'palo', est: [1260, 1320], passo: 45 },         // 215 Via E. Guida
  { via: 'Via Indipendenza', lati: ['sud'], tipo: 'palo', est: [750, 1100], passo: 60 },           // 55 e 1 Via F.P. Schubert
  { via: 'Via Fazzatoia', lati: ['est'], tipo: 'palo', nord: [820, 900], passo: 45 },              // 32
  { via: 'Via Lecce', lati: ['est'], tipo: 'palo', nord: [-560, -500], passo: 45 },                // 9 Via Lecce
  { via: "Via Guido D'Orso", tipo: 'sospesa', est: [350, 420], passo: 40 },                        // blocco 11: 32 Via G. D'Orso
  { via: 'Via Cassese', lati: ['est'], tipo: 'dissuasore', nord: [68, 108], passo: 3 },            // 29 Via P. Cassese (gen 2012): paletti neri
];
/**
 * Vie dove si sono viste lanterne a braccio appese ai muri (blocco 10 della coda: Calderoni ott 2025, Santa Sofia apr 2025, Casalnuovo e
 * Ingannamorte gen 2012, San Nicola lug 2022, Abbrazzo D'Ales, Donato Cristiani e Borgo ott 2025): le mette `placeLanterns`, anche lontano
 * dai monumenti. Sono le istanze che ci sono già, nessuna mesh in più.
 */
const VIE_LANTERNE = new Set(['Via Michelangelo Calderoni', 'Via Santa Sofia', 'Via Casalnuovo', 'Via Ingannamorte',
  'Via San Nicola', "Via D'Ales", 'Via Donato Cristiani', 'Via Borgo',
  // secondo giro del blocco 10: Cassese, Scale Lunghe (gen 2012), Fighera, Orsini, Meucci (ott e mag 2025), Lopez (mag 2025),
  // Seminario Vecchio e Larghetto San Francesco (lug 2022), Santa Cecilia (gen 2012)
  'Via Cassese', 'Via Salvatore Fighera', 'Via Scale Lunghe', 'Via Giovanni Lopez', 'Via Del Seminario Vecchio', 'Via Orsini',
  'Via Santa Cecilia', 'Via Antonio Meucci', 'Larghetto San Francesco',
  // sesto giro: Ponticelli (lug 2022), Paranza Vigilanza (ott 2025), Aquila (gen 2012)
  'Via Ponticelli', 'Via Paranza Vigilanza', 'Via Aquila']);
const VIE_FACCIATE = [
  [94, -62, '#e8c9bc'], [110, -68, '#e8c9bc'], [110, -78, '#e4bdae'], [104, -78, '#e4bdae'], [89, -102, '#efebe2'],  // 20 Via G. Marconi: rosa, salmone e bianco
  [296, 230.3, '#efece4'],                                                                                           // 29 Via S. Matteo: intonaco bianco
];
/** Il colore dal vero della sagoma, se c'è in VIE_FACCIATE (si cerca una volta per sagoma). */
const vieMuro = (outer) => {
  const r = VIE_FACCIATE.find(([e, n]) => Plane.contains(outer, e, n));
  return r ? new THREE.Color(r[2]) : null;
};

/**
 * FACCIATE DELLE CHIESE (blocco N3): una riga per ogni chiesa rifatta dalle foto (Street View e Wikimedia Commons,
 * fonti nel README); ogni elemento si vede in una foto. Misure in metri: x lungo la facciata verso la destra di chi la
 * guarda (0 al centro), y sopra la strada davanti al centro della facciata, z verso l'esterno (0 = filo del muro).
 *  - dentro: un punto dentro la sagoma (centro storico: gli indici di GEO cambiano a ogni rigenerazione), oppure
 *    nome: il nome dell'edificio (città);
 *  - a, b: i capi della facciata sul muro (vertici OSM), a sinistra e a destra di chi la guarda;
 *  - alto: quota dei muri della chiesa sopra la strada; tetto: 'capanna' (il frontone sta sulla facciata, se non c'è
 *    frontone: false) o 'piano'; falda: altezza del tetto a capanna; avanti: il piano della facciata davanti ai capi;
 *  - colore: la pietra o l'intonaco della facciata; soglia: quota della porta (in cima ai gradini);
 *  - gli altri campi sono gli elementi della foto (lesene [x, larghezza, piedistallo], portale, porte laterali, oculi
 *    [x, y, raggio, anelli, grata, ovale], rosone, finestre, fasce, arcate cieche, gradini, ringhiera, vela, stemma,
 *    cornicione, attico, secondo ordine…), disegnati da Details.facciata.
 * Le parti a rilievo stanno nello strato dei dettagli dei riquadri (solo da vicino); il colore della facciata, il
 * frontone e il campanile a vela nello strato degli edifici (si vedono anche da lontano).
 */
/**
 * FACCIATE CONTATE SU GOOGLE EARTH 3D (lavoro-mappa, 08/12/2026, richiesta del committente: «non mettere le finestre e le porte
 * a caso, devono essere precise»). Su questi lati le finestre procedurali si spengono e si posano solo le aperture viste:
 * edifici = baricentri (Plane.centroid) delle sagome OSM del fronte; verso = normale del fronte [est, nord];
 * colonne = coordinata lungo il fronte (e per i fronti verso nord o sud, n per quelli verso est o ovest) degli assi delle
 * finestre, ripetuti su ogni fila; file = quote dei centri delle finestre sopra la strada (m); alte = indici delle file con
 * le porte-finestre alte; balconi = [coordinata, fila]; porte e portoni (ad arco) a filo strada; aperture = singole
 * [coordinata, quota, 'finestra' | 'alta' | 'porta' | 'arco']. Le parti nascoste su Earth restano senza aperture.
 */
const EARTH_FACCIATE = [
  // Via D'Ales, fronte ovest dell'isolato a est della via (Earth da ovest @40.81766,16.41506, 58°, 08/12/2026; quote assolute di
  // Earth, «assolute»): all'ultimo piano la loggia di 6 finestre ad arco (n 34,9–42,6, 367 m); sotto, due finestre a n 36,1 e
  // 33,2 (363 m, quella a sud a due ante). Il resto del fronte è nascosto dalle case di fronte (via larga 3,7 m): non verificato
  { edifici: [[148.5, 22.0]], verso: [-1, 0], c: 0.5, assolute: true, file: [367],
    colonne: [42.6, 41.1, 39.5, 38.1, 36.5, 34.9], aperture: [[36.1, 363, 'finestra'], [33.2, 363, 'alta']] },
  // Museo Pomarici Santomasi, fronte su Via Museo (Earth da sud @40.818505,16.41508, 60°, 08/12/2026; quote assolute): al piano
  // alto (365–366 m) finestra, porta-finestra sopra il portale, due oculi, un'apertura alta e stretta e tre finestre; nel corpo
  // est, più alto, due finestre anche al piano sotto (361 m). Piano terra nascosto dalle case di fronte (non verificato)
  { edifici: [[149.3, 134.4]], verso: [0, -1], c: 0.55, assolute: true, file: [366],
    colonne: [127.5, 146.8, 150.5, 155.4], aperture: [[134.1, 366, 'alta'], [139.5, 366.3, 'finestra'], [142.3, 366.3, 'finestra'],
      [144.9, 365.6, 'alta'], [150.7, 361, 'finestra'], [155.6, 361, 'finestra']] },
  // Chiesa del Purgatorio (Earth da sud, 62°): sopra il portale (Details.purgatorio) il finestrone centinato; finestre nei fianchi
  // (landmark-3: le aperture vanno nel gruppo del landmark, che il .glb sostituisce col suo finestrone)
  { edifici: [[131.5, 8.7]], verso: [0, -1], c: 0.62, landmark: 'purgatorio', aperture: [[126.8, 9.9, 'alta'], [119.6, 4.6, 'finestra'], [133.5, 4.6, 'finestra']] },
];

/**
 * PROSPETTI DAL VERO (lavoro-mappa, 08/12/2026, regola tassativa del committente): i fronti rilevati su Street View stanno in
 * dati/prospetti.json dal refactor v2 (passo 4), coi campi spiegati in `_nota` e le fonti nei campi `fonte` e `nota` di ogni riga;
 * Dati.carica li mette nella costante PROSPETTI, che Details.prospetti disegna. Si aggiungono con `node tools/facciata.mjs aggiungi`
 * (skill rileva-facciata).
 */

/**
 * QUOTE DEI TETTI LETTE SU GOOGLE EARTH per le case di CTR_UNITA che nella CTR non hanno il punto di gronda (lavoro-mappa,
 * 08/12/2026, viste zenitali @LAT,16.41524,360a,490d,10y: cursore sul tetto). [e, n, quota Earth − 355]: sui tetti Earth e la
 * CTR coincidono (controllato su tre case: 11/10/9 m contro 11,1/10,4/9,0). Le case più piccole senza gronda prendono la
 * mediana delle vicine (Buildings.caseCTR).
 */
const EARTH_QUOTE_TETTI = [
  [119.9, 83.0, 9], [133.1, 56.6, 16], [122.6, 66.6, 8], [130.0, 36.7, 14], [118.3, 35.8, 15], [119.1, 42.4, 10],
  [153.1, 40.1, 18], [144.2, 40.2, 14], [205.4, 57.8, 15], [203.6, 39.5, 14], [136.7, 70.1, 13], [116.8, 109.8, 15],
  [115.0, 114.6, 15], [129.2, 99.6, 12], [199.9, 104.5, 17], [164.0, 13.1, 14],
];

const Details = {
  build(network, landmarks, tops) {
    this.net = network;
    this.tb = new TriBuilder();
    const C = (h) => new THREE.Color(h);
    this.col = {
      stone: C(PALETTE.stone), light: C('#ecdcb2'), dark: C(PALETTE.stoneDark), hole: C(PALETTE.cave),
      door: C('#4a2e1c'), bone: C('#f3ecdb'), bear: C('#5a3d27'), water: C('#7fb2ad'), iron: C('#2b2723'),
    };
    this.lanterns = [];
    // blocco E: monumenti in una mesh loro, che un landmark .glb può sostituire (landmark-2: più ponte e Cattedrale, già in scena)
    this.procedurali = [...Landmark.esterni];
    this.keepOut = [];                   // zone senza finestre: davanti a portali e rilievi
    this.senzaGiardini = [];             // blocco 4.10: zone senza i giardinetti delle unità (Villette._gardens), { c, r }

    // Chiese: portale con timpano, gradino e oculo sul lato che guarda la via.
    GEO.buildings.forEach(([kind, nameIdx, , rings], index) => {
      const name = DATA.name(nameIdx);
      if (kind !== 1 || Buildings.rockChurches.has(index)) return;   // le chiese rupestri hanno il fronte scavato
      const outer = DATA.pairs(rings[0]);
      const facade = FACCIATE.of(outer, name);                       // blocco N3: facciata rifatta dalle foto
      if (facade) { this.facciata(facade, outer); return; }
      const purgatorio = name === 'Santa Maria del Suffragio', sanFrancesco = name === 'Chiesa San Francesco';
      // Il Purgatorio si apre sul lato corto a sud, su Piazza Notar Domenico, dove i dati segnano la chiesa;
      // San Francesco sul Larghetto, a ovest-nord-ovest (blocco D, Street View).
      const front = this.frontEdge(outer, 5, purgatorio ? DATA.locate('Chiesa del Purgatorio') : sanFrancesco ? [202.2, 234.7] : null);
      if (!front) return;
      const f = this.frame(front);
      const big = Math.abs(Plane.signedArea(outer)) > 250;
      // landmark-3: la facciata del Purgatorio in un raccoglitore suo, che va nel gruppo del landmark (Buildings.build)
      if (purgatorio) this.purgatorio(this.frame(front, (this.tbPurgatorio = new TriBuilder())));
      else this.churchPortal(f, big, !sanFrancesco);
      if (sanFrancesco) this.sanFrancescoFront(f, front.len);
      this.keepOut.push({ M: f.M, n: f.n, half: purgatorio ? 3.4 : big ? 2.6 : 2.2, top: f.ground + (purgatorio ? 9.6 : big ? 10.5 : 8.5) });
    });

    // Blocco N3: Benedetto XIII e San Giovanni Bosco (edifici «pubblici» nei dati del centro storico) sono scuole
    GEO.buildings.forEach(([kind, nameIdx, , rings]) => {
      const name = DATA.name(nameIdx);
      if (kind !== 5 || !SCUOLE[name]?.vecchia) return;
      if (SCUOLE[name].cortile) this.scuolaScacchi();                                   // blocco 4.10: ingresso, cortile e cancello rifatti a mano
      else if (SCUOLE[name].bosco) this.scuolaBosco(tops.get(name)?.top);               // blocco 4.12: fronte, muretto e filare
      else this.school({ rings: [DATA.pairs(rings[0])], name });
    });

    // Chiesa del Gesù (nei dati è una casa): facciata bianca con il timpano e tre oculi (foto su Commons)
    const gesu = DATA.building('Chiesa del Gesù'), gesuTop = tops.get('Chiesa del Gesù')?.top;
    if (gesu && gesuTop) this.gesuFront(DATA.pairs(gesu[3][0]), gesuTop);

    // Palazzi: cornicione, fascia marcapiano e portale in bugnato.
    // lavoro-mappa: il Museo ora è diviso nelle case della CTR (tetti a quote diverse): niente cornicione unico né bugnato
    // (Street View del blocco 4.11: il portale è liscio, lo disegna luoghiCultura)
    for (const name of ['Palazzo Ducale Orsini']) {
      const b = DATA.building(name), top = tops.get(name)?.top;
      if (b && top) this.palazzo(DATA.pairs(b[3][0]), top);
    }

    const lm = (id) => landmarks.find((l) => l.id === id);
    if (lm('fontana')) this.fountain(lm('fontana').at);
    // Blocco D: Porta San Michele e Piazza Scacchi, Quattro Fontane, facciata di San Francesco
    this.portaSanMichele(tops);
    this.piazzaScacchi();
    this.luoghiCultura(tops);                 // blocco N7: cinema, teatri e luoghi della cultura
    this.torreOrologio();                     // zona-villa: la chiesa con la torre dell'orologio su Viale Orsini
    this.viaGiudiceMontea();                  // blocco 4.3: parapetto di Via giudice Montea (blocco 4.11: tolte case e puntelli)
    if (lm('quattrofontane')) this.quattroFontane(lm('quattrofontane').at);
    for (const [e, n] of GEO.views) this.railing(e, n);
    this.cityPlaces();
    this.bosco();
    this.botromagno();
    this.stadio();
    this.campiSportivi();                 // blocco 4.3: campi da calcio e calcetto delle chiese/oratori (senza etichetta)
    this.fiera();
    this.villaComunale();                 // blocco M2: Monumento ai Caduti, panchine e fontane della Villa
    this.villaAiuole();                   // zona-villa: aiuole e siepi basse della Villa (Earth 3D)
    this.robinson();                      // blocco M2: Pineta e Parco Robinson
    this.colaCola();                      // blocco M2: monumento alla Cola Cola, Via Bari
    this.inMinori(this.arredo);           // fase 4, blocco 2: nelle celle dei dettagli minori · blocco N1: fontanine, panchine, alberelli, statua, lampioni del centro storico
    this.inMinori(this.vieDalVero);       // fase 4, blocco 2: l'arredo nelle celle, gli alberi no · blocco 4.13: alberi, lampioni e arredi delle vie viste su Street View
    this.sanMichele();                    // blocco N2: terrazza, portico, ossario e ponticello di San Michele delle Grotte
    this.fondovico();                     // blocco N2: Piazzetta Fondovico, orti e macchia del rione, Hortus
    this.dirupoCattedrale();              // lavoro-mappa: dirupo, sagrato col balconcino e giardino murato dietro la Cattedrale
    this.stairs();
    this.portaPurgatorio();               // lavoro-mappa: portale laterale in Via Abbrazzo D'Ales
    this.prospetti();                     // lavoro-mappa: fronti rilevati su Street View (PROSPETTI)
    this.domenicane();                    // chiesa e scalinata delle Domenicane
    this.placeLanterns(landmarks.filter((l) => l.card !== false));
    Buildings.clearWindows(this.keepOut);

    const materiale = vertexColorMaterial({ roughness: 0.85, materia: true });
    const mesh = new THREE.Mesh(this.tb.build(), materiale);
    mesh.castShadow = mesh.receiveShadow = true;
    const purg = this.procedurali.find((p) => p.id === 'purgatorio');
    if (purg && this.tbPurgatorio) {      // landmark-3: facciata nel gruppo del Purgatorio, che segue il riquadro come il volume
      const facciata = new THREE.Mesh(this.tbPurgatorio.build(), materiale);
      facciata.name = 'purgatorio-facciata';
      facciata.receiveShadow = true;
      facciata.castShadow = purg.mesh.children[0].castShadow;
      purg.mesh.add(facciata);
      purg.triangoli += this.tbPurgatorio.pos.length / 9;
    }
    this.tbPurgatorio = null;
    const group = new THREE.Group();
    group.name = 'dettagli';
    group.add(mesh, ...this.lanternMeshes(), ...this.procedurali.filter((p) => !p.mesh.parent).map((p) => p.mesh));
    Landmark.carica(this.procedurali);   // blocco E: i .glb sostituiscono i procedurali quando arrivano
    return group;
  },

  /** Fronti rilevati su Street View (tabella PROSPETTI): muro e corpo si vedono anche da lontano, il resto da vicino. */
  prospetti() {
    const col = new Map(), C = (h) => col.get(h) ?? col.set(h, new THREE.Color(h)).get(h);
    const glass = C('#2f3438'), iron = C('#2b2723'), stone = '#e2d8c0', hole = C('#1d1a17');
    for (const F of PROSPETTI) {
      const [a, b] = [F.a, F.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const n = [t[1], -t[0]], M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const street = (x) => Terrain.heightAt(a[0] + t[0] * x + n[0] * 1.4, a[1] + t[1] * x + n[1] * 1.4);
      const g0 = street(L / 2), low = F.da ? g0 + F.da : Math.min(street(0.3), g0, street(L - 0.3)) - 0.8;
      // senza `alto`: il muro arriva alla gronda della casa dietro (CTR), letta tre volte lungo il fronte
      const gronda = (k) => Buildings.roofs.find((r) => Plane.contains(r.pts, a[0] + t[0] * L * k - n[0] * 0.7, a[1] + t[1] * L * k - n[1] * 0.7))?.wall;
      const hh = F.alto ?? [0.2, 0.5, 0.8].map(gronda).filter((v) => v !== undefined).sort((p, q) => p - q)[0] - g0;
      const alto = Number.isFinite(hh) ? Math.max(hh, 4) : 9, top = g0 + alto;
      // `chiaro` (0…1): i colori del fronte emettono quella parte di sé (cityKind 20 nello shader dei riquadri)
      const luce = (tb) => (F.chiaro ? { addGeometry: (g, c) => tb.addGeometry(g, c, [20, F.chiaro, 0, 0]) } : tb);
      // fase 4, blocco 2: le parti vicine nella cella da 60 m (piene entro CONFIG.celle.facciate); nelle zone protette nel riquadro
      const piene = Celle.at(...M, 'piene', L / 2);
      const far = wallFrame(luce(Tiles.builderAt(...M, 'edifici')), M, n), f = wallFrame(luce(piene ?? this.near(M)), M, n), X = (x) => x - L / 2;
      // fase 4, blocco 2: da lontano (fuori dalla cella, oltre CONFIG.celle.facciate) ogni apertura vera è un pannello sul muro,
      // grande quanto l'apertura, disegnato dallo shader delle finestre del centro storico (SURF.WIN: cornice esclusa, persiane,
      // vetri, portone, arco): numero, posti e forme restano. Da vicino sta dietro l'apertura piena (che parte da 0,075 m).
      const tv = [-n[1], n[0]], wood = C('#5a3822');
      const lontana = (o, u, y, w, h, fill) => {
        if (!piene || o.t === 'oculo' || o.t === 'cieca' || o.t === 'ghiera') return;
        const door = o.y === 0 || o.t === 'porta' || o.t === 'garage' || o.t === 'vetrina', arch = o.t === 'arco' || o.t === 'loggia';
        const tall = !door && h > 1.6, open = !door && !fill;
        const hw = door ? 0.6 : 0.475, hh = door || tall ? 1.2 : 0.675;           // il pannello nelle misure dello shader
        const code = (door ? 1 : 0) + (arch ? 2 : 0) + (open && !tall ? 4 : 0) + (tall ? 8 : 0) + 16 * Math.floor(hash2(Math.round(u * 10), Math.round(y * 10)) * 63);
        const sx = w / 2 / hw, sy = h / 2 / hh, yc = y + h / 2, z = 0.085;
        const P = (a, b) => { const x = u + a * sx; return [M[0] + tv[0] * x + n[0] * z, yc + b * sy, -(M[1] + tv[1] * x + n[1] * z)]; };
        const color = fill ?? (o.t === 'loggia' ? hole : door ? wood : glass);
        Tiles.builderAt(...M, 'edifici').quad(P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh), color,
          [SURF.WIN, -hw, -hh, code, SURF.WIN, hw, -hh, code, SURF.WIN, hw, hh, code, SURF.WIN, -hw, hh, code], [n[0], 0, -n[1]]);
      };
      const hb = F.base ? g0 + F.base[0] : low;
      if (F.base) far.box(L, hb - low, 0.16, C(F.base[1]), 0, low, 0.0);
      far.box(L, top - hb, 0.16, C(F.muro), 0, hb, 0.0);
      // Facce di ogni parallelepipedo vicino (0 +x, 1 −x, 2 sopra, 3 sotto, 4 fronte): quella verso il muro non si vede mai;
      // le altre si tolgono solo dove sono coperte o sottili pochi centimetri.
      const pezzo = (facce) => (w, h, d, color, x, y, z) => {
        const g = new THREE.BoxGeometry(w, h, d), I = g.index.array;
        g.setIndex(facce.flatMap((k) => Array.from(I.subarray(k * 6, k * 6 + 6))));
        f.add(g, color, x, y + h / 2, z);
      };
      const tutto = pezzo([0, 1, 2, 3, 4]), posato = pezzo([0, 1, 2, 4]), barra = pezzo([0, 1, 4]), piatto = pezzo([4]);
      // sagoma estrusa senza il tappo dietro (verso il muro)
      const sagoma = (sh, depth) => {
        const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: Tiles.light ? 5 : 7 });
        const P = g.attributes.position.array, U = g.attributes.uv.array, p = [], u = [];
        for (let i = 0; i < P.length; i += 9) {
          if (Math.abs(P[i + 2]) < 1e-6 && Math.abs(P[i + 5]) < 1e-6 && Math.abs(P[i + 8]) < 1e-6) continue;
          p.push(...P.subarray(i, i + 9)); u.push(...U.subarray((i / 3) * 2, (i / 3) * 2 + 6));
        }
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
        g.deleteAttribute('normal');
        return g;
      };
      if (F.corpo) {   // il fronte è più alto della sagoma sotto: il corpo dietro, col suo tetto
        const [d, roof, quota] = F.corpo, y0 = quota ? g0 + quota : F.da ? low : top - Math.min(alto - 2, 4);   // quota: da dove parte il corpo
        far.box(L, top - 0.2 - y0, d, C(F.muro), 0, y0, -d / 2);
        far.box(L, 0.25, d, C(roof), 0, top - 0.25, -d / 2);
      }
      for (const [y, h, s, c] of F.cornici ?? []) tutto(L + s * 0.6, h, s, C(c ?? stone), 0, g0 + y, 0.08 + s / 2);
      for (const [x, y0, y1, w = 0.4, c] of F.lesene ?? []) tutto(w, y1 - y0, 0.12, C(c ?? stone), X(x), g0 + y0, 0.14);
      if (F.frontone) {   // timpano triangolare sopra il cornicione: [x0, x1, quota della base, altezza, colore della cornice]
        const [x0, x1, y, h, c] = F.frontone, w = x1 - x0, xm = X((x0 + x1) / 2), sh = new THREE.Shape();
        sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath();
        far.add(new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }), C(F.muro), xm, g0 + y, -0.22);
        const lato = Math.hypot(w / 2, h), angolo = Math.atan2(h, w / 2);
        for (const s of [-1, 1]) far.box(lato + 0.2, 0.22, 0.45, C(c ?? stone), xm + s * w / 4, g0 + y + h / 2 - 0.05, 0.02, -s * angolo);
      }
      for (const o of F.apri ?? []) {
        for (const x of o.x) {
          const u = X(x), w = o.w, h = o.h, y = o.y === 0 ? street(x) : g0 + o.y;
          if (o.y && o.y + h > alto - 0.15) continue;
          const frame = o.c ? C(o.c) : null, fill = o.p ? C(o.p) : null;
          lontana(o, u, y, w, h, fill);
          const arch = (r, hh, color, z, d = 0.06) => {   // sagoma ad arco alta hh, larga 2r
            const sh = new THREE.Shape();
            sh.moveTo(-r, 0); sh.lineTo(r, 0); sh.lineTo(r, hh - r); sh.absarc(0, hh - r, r, 0, Math.PI, false); sh.closePath();
            f.add(sagoma(sh, d), color, u, y, z);
          };
          if (o.t === 'arco' || o.t === 'loggia') {
            arch(w / 2 + 0.28, h + 0.28, C(o.c ?? stone), 0.08, 0.07);
            arch(w / 2, h, o.t === 'loggia' ? hole : fill ?? C('#5a3822'), 0.15, 0.03);
            if (o.t === 'arco' && !o.cieca) { piatto(w, 0.1, 0.04, C(o.c ?? stone), u, y + h - w / 2, 0.2); piatto(0.07, h - w / 2, 0.04, iron, u, y, 0.2); }
            continue;
          }
          if (o.t === 'ghiera') {   // solo l'archivolto (largo 0,28 m) attorno a porte e finestre: w, h = luce interna dell'arco
            const profilo = (p, r, hh) => { p.moveTo(-r, 0); p.lineTo(r, 0); p.lineTo(r, hh - r); p.absarc(0, hh - r, r, 0, Math.PI, false); p.closePath(); return p; };
            const sh = profilo(new THREE.Shape(), w / 2 + 0.28, h + 0.28);
            sh.holes.push(profilo(new THREE.Path(), w / 2, h));
            f.add(sagoma(sh, 0.1), C(o.c ?? stone), u, y, 0.08);
            continue;
          }
          if (o.t === 'oculo') {
            f.add(new THREE.CylinderGeometry(w / 2, w / 2, 0.06, 12).rotateX(Math.PI / 2), glass, u, y + w / 2, 0.14);
            f.add(new THREE.TorusGeometry(w / 2 + 0.08, 0.09, 4, 14), C(o.c ?? stone), u, y + w / 2, 0.16);
            continue;
          }
          const door = o.t === 'porta' || o.t === 'garage' || o.t === 'vetrina';
          if (frame || door) {
            const k = frame ?? C(stone), s = o.fr ?? 0.16;   // fr = spessore della cornice di pietra (default 0,16 m)
            for (const sd of [-1, 1]) posato(s, h, 0.1, k, u + sd * (w / 2 + s / 2), y, 0.13);
            tutto(w + 2 * s, s * 1.3, 0.12, k, u, y + h, 0.14);
            if (!door) tutto(w + 2 * s + 0.1, 0.1, 0.18, k, u, y - 0.1, 0.17);
          }
          (frame || door ? piatto : posato)(w, h, 0.05, o.t === 'porta' ? fill ?? C('#5a3822') : o.t === 'garage' ? fill ?? C('#8a8578') : o.t === 'cieca' ? fill ?? C(F.muro) : glass, u, y, 0.1);
          if (o.t === 'garage') for (let k = 0.3; k < h; k += 0.34) piatto(w, 0.04, 0.02, iron, u, y + k, 0.13);
          else if (o.t === 'porta') piatto(0.05, h, 0.02, iron, u, y, 0.13);
          else if (o.t !== 'cieca') {   // 'cieca': finestra murata, solo cornice e specchiatura
            if (fill) for (const sd of [-1, 1]) piatto(w * 0.46, h - 0.08, 0.05, fill, u + sd * w * 0.27, y + 0.04, 0.13);   // persiane
            else { piatto(0.06, h, 0.02, C(stone), u, y, 0.13); piatto(w, 0.05, 0.02, C(stone), u, y + h * 0.68, 0.13); }
          }
          if (o.tim) {
            const k = C(o.c ?? stone), yt = y + h + 0.3;
            if (o.tim === 'cappello') tutto(w + 0.6, 0.16, 0.3, k, u, yt, 0.22);
            else {
              const r = w / 2 + 0.18, sh = new THREE.Shape();
              sh.moveTo(-r, 0); sh.lineTo(r, 0);
              if (o.tim === 'lunetta') sh.absarc(0, 0, r, 0, Math.PI, false); else sh.lineTo(0, r * 0.65);
              sh.closePath();
              f.add(sagoma(sh, 0.14), k, u, yt, 0.1);
            }
          }
        }
      }
      for (const [x0, x1, y, d = 0.6, solaio, ring, mens, tipo] of F.balconi ?? []) {   // solaio e ringhiera: colori facoltativi; ringhiera «=#colore»: parapetto pieno alto 1 m; mens: assi delle mensole; tipo 'fasce': sbarre orizzontali, 'pieno': parapetto in muratura, 'tettoia': solo il solaio (pensilina), 'cima': ringhiera in cima al muro
        const pieno = ring?.startsWith('=');
        const w = x1 - x0, u = X((x0 + x1) / 2), yy = g0 + y, sl = C(solaio ?? stone), rg = ring ? C(ring.replace('=', '')) : iron;
        if (y > alto - 1.2 && tipo !== 'cima') continue;   // 'cima': ringhiera di terrazza posata in cima al muro
        if (pieno) {
          tutto(w, 0.14, d, sl, u, yy - 0.14, 0.08 + d / 2);
          tutto(w, 1.0, 0.08, rg, u, yy, 0.08 + d - 0.04);
          for (const sd of [-1, 1]) tutto(0.08, 1.0, d, rg, u + sd * (w / 2 - 0.04), yy, 0.08 + d / 2);
          continue;
        }
        if (d > 0.2) {
          tutto(w, 0.14, d, sl, u, yy - 0.14, 0.08 + d / 2);
          if (mens) for (const k of mens) tutto(0.2, 0.55, d * 0.7, sl, X(k), yy - 0.69, 0.08 + d * 0.35);   // mensole alle quote date
          else for (let k = x0 + 0.2; k < x1 - 0.1; k += Math.max(1, w - 0.4)) tutto(0.16, 0.35, d * 0.6, sl, X(k), yy - 0.45, 0.08 + d * 0.3);   // mensole
          for (const sd of [-1, 1]) tutto(0.04, 0.05, d, rg, u + sd * (w / 2 - 0.03), yy + 0.95, 0.08 + d / 2);
        }
        if (tipo === 'tettoia') continue;
        if (tipo === 'pieno') {   // parapetto in muratura (ringhiera = colore del parapetto)
          tutto(w, 1.05, 0.14, rg, u, yy, 0.08 + d);
          for (const sd of [-1, 1]) tutto(0.14, 1.05, d, rg, u + sd * (w / 2 - 0.07), yy, 0.08 + d / 2);
          continue;
        }
        tutto(w, 0.06, 0.05, rg, u, yy + 0.95, 0.08 + d);
        if (tipo === 'fasce') {   // due sbarre orizzontali sotto il corrimano e pochi montanti (parapetti di cemento a doghe)
          for (const k of [0.3, 0.62]) tutto(w, 0.12, 0.05, rg, u, yy + k, 0.08 + d);
          for (let k = 0, m = Math.max(2, Math.round(w / 1.2)); k <= m; k++) barra(0.1, 0.95, 0.07, rg, u - w / 2 + 0.05 + (k * (w - 0.1)) / m, yy, 0.08 + d);
          continue;
        }
        const bars = Math.max(3, Math.round(w / 0.28));
        for (let k = 0; k <= bars; k++) barra(0.035, 0.95, 0.035, rg, u - w / 2 + 0.02 + (k * (w - 0.04)) / bars, yy, 0.08 + d);
      }
      if (!F.da) this.keepOut.push({ M, n, half: L / 2 - 0.05, top: top + 1 });
    }
    // disegnati: in memoria restano solo gli spigoli (li rileggono le villette per i loro balconi)
    for (let k = 0; k < PROSPETTI.length; k++) PROSPETTI[k] = { a: PROSPETTI[k].a, b: PROSPETTI[k].b };
  },

  /**
   * Il lato della sagoma che guarda la via più vicina (lunghezza ≥ minLen),
   * oppure, se c'è, il lato più vicino al punto `near` (per esempio l'ingresso
   * segnato nei dati): { M: punto medio, n: normale esterna, len, clear: spazio libero davanti }.
   */
  frontEdge(outer, minLen, near = null) {
    const ccw = Plane.signedArea(outer) > 0;
    let best = null;
    for (let i = 0; i < outer.length; i++) {
      const P = outer[i], Q = outer[(i + 1) % outer.length];
      const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < minLen) continue;
      let nx = (Q[1] - P[1]) / len, nn = -(Q[0] - P[0]) / len;
      if (!ccw) { nx = -nx; nn = -nn; }
      const M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
      const road = this.net.closestSample(M[0] + nx * 1.5, M[1] + nn * 1.5);
      const clear = Math.hypot(road.edge.samples[road.i * 3] - M[0], -road.edge.samples[road.i * 3 + 2] - M[1]) - road.edge.width / 2;
      const score = near ? Math.hypot(M[0] - near[0], M[1] - near[1]) : road.d - Math.min(len, 14) * 0.25;
      if (!best || score < best.score) best = { score, M, n: [nx, nn], len, clear };
    }
    return best;
  },

  /**
   * Sistema locale su una facciata: x lungo il muro, y quota assoluta,
   * z verso l'esterno (0 = filo del muro). `ground` è la quota della strada.
   * Con `tb` si disegna in un altro raccoglitore (per esempio lo strato dei dettagli di un riquadro).
   */
  frame({ M, n, clear = 1 }, tb = this.tb) {
    const ground = Terrain.heightAt(M[0] + n[0] * 1.5, M[1] + n[1] * 1.5);
    return { ...wallFrame(tb, M, n), ground, clear, M, n };
  },

  /** Strato dei dettagli del riquadro che contiene il punto: si vede solo da vicino. */
  near([e, n]) { return Tiles.builderAt(e, n, 'dettagli'); },

  /**
   * Fase 4, blocco 2: strato dei dettagli minori della cella da 60 m che contiene il punto (spento oltre CONFIG.celle.minori).
   * Nelle zone protette (la skyline) resta quello di prima: `tb`, o lo strato dei dettagli del riquadro.
   */
  minore([e, n], tb = null) { return Celle.at(e, n, 'minori') ?? tb ?? Tiles.builderAt(e, n, 'dettagli'); },

  /** Fase 4, blocco 2: il contrario di inMinori, `fn` disegna nel riquadro come prima (i luoghi accanto ai monumenti). */
  inRiquadro(fn) {
    const near = this.near;
    this.near = ([e, n]) => Tiles.builderAt(e, n, 'dettagli');
    try { fn.call(this); } finally { this.near = near; }
  },

  /** Fase 4, blocco 2: esegue `fn` (un metodo dei luoghi) con `near` che porta nelle celle dei dettagli minori. */
  inMinori(fn) {
    const near = this.near;
    this.near = (p) => this.minore(p);
    try { fn.call(this); } finally { this.near = near; }
  },

  /** Il lato di edificio più vicino al punto, entro `max` m: { P, Q, M, n (verso l'esterno), len, index }. */
  wallNear(pt, max = 3) {
    let best = null;
    GEO.buildings.forEach(([, , , rings], index) => {
      const outer = DATA.pairs(rings[0]), ccw = Plane.signedArea(outer) > 0;
      for (let i = 0; i < outer.length; i++) {
        const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 1) continue;
        const t = clamp(((pt[0] - P[0]) * (Q[0] - P[0]) + (pt[1] - P[1]) * (Q[1] - P[1])) / (len * len), 0, 1);
        const d = Math.hypot(P[0] + (Q[0] - P[0]) * t - pt[0], P[1] + (Q[1] - P[1]) * t - pt[1]);
        if (d > max || (best && d >= best.d)) continue;
        const s = ccw ? 1 : -1;
        best = { d, P, Q, M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], n: [s * (Q[1] - P[1]) / len, -s * (Q[0] - P[0]) / len], len, index };
      }
    });
    return best;
  },

  /** Albero semplice (tronco e chioma a più volumi), per le aiuole delle piazze. */
  tree(tb, e, n, h, r, trunk, leaves, seed = 1, thick = 1) {
    const y = Terrain.heightAt(e, n), rnd = rng(seed);
    const t = new THREE.CylinderGeometry(0.16 * r * thick, 0.26 * r * thick, h * 0.55, 5); t.translate(e, y + h * 0.27, -n); tb.addGeometry(t, trunk);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.IcosahedronGeometry(r * (0.62 + rnd() * 0.25), 0);
      c.scale(1, 0.72, 1);
      c.translate(e + (rnd() - 0.5) * r * 0.9, y + h * (0.62 + rnd() * 0.2), -n + (rnd() - 0.5) * r * 0.9);
      tb.addGeometry(c, leaves[k % leaves.length]);
    }
  },

  /**
   * Facciata dipinta di un palazzo sulla piazza (blocco D, dalle foto e da Street View): intonaco
   * colorato, lesene d'angolo, marcapiani, cornicione, persiane verdi con il timpanetto, balconi
   * di ferro (lunghi sui piani in `long`: [piano, x da, x a]) e botteghe al piano terra. Toglie le
   * finestre generiche di quel muro. Solo da vicino.
   */
  paintedFront(w, top, { wall, long = [] }) {
    const tb = this.near(w.M), f = this.frame(w, tb), y = f.ground, L = w.len, H = CONFIG.buildings.floorHeight;
    const { light, iron } = this.col, shutter = new THREE.Color('#3f7a52'), shop = new THREE.Color('#6a635a');
    this.keepOut.push({ M: w.M, n: w.n, half: L / 2 + 0.3, top: top + 1 });
    f.box(L - 0.1, top - y + 0.8, 0.1, wall, 0, y - 0.8, 0.05);              // intonaco
    for (const s of [-1, 1]) f.box(0.55, top - y, 0.2, light, s * (L / 2 - 0.3), y, 0.1);   // lesene d'angolo
    f.box(L + 0.1, 0.45, 0.45, light, 0, top - 0.45, 0.22);                  // cornicione
    const floors = Math.max(1, Math.floor((top - y - 0.6) / H)), cols = Math.max(1, Math.floor((L - 1.6) / 3.2));
    const balcony = (x0, x1, by) => {
      f.box(x1 - x0, 0.16, 0.85, light, (x0 + x1) / 2, by, 0.45);
      f.box(x1 - x0, 0.07, 0.07, iron, (x0 + x1) / 2, by + 1.0, 0.85);
      for (let x = x0 + 0.1; x <= x1 - 0.09; x += 0.55) f.box(0.05, 1.0, 0.05, iron, x, by + 0.08, 0.85);
    };
    for (let k = 1; k < floors; k++) f.box(L - 0.5, 0.2, 0.16, light, 0, y + k * H - 0.1, 0.09);   // marcapiani
    for (let i = 0; i < cols; i++) {
      const x = -L / 2 + 0.8 + ((i + 0.5) * (L - 1.6)) / cols;
      f.box(1.6, 2.7, 0.06, shop, x, y, 0.12);                                // bottega
      for (let k = 1; k < floors; k++) {
        const wy = y + k * H + 0.2;
        f.box(1.35, 2.3, 0.06, light, x, wy - 0.1, 0.12);                     // cornice della porta-finestra
        for (const s of [-1, 1]) f.box(0.52, 2.1, 0.08, shutter, x + s * 0.33, wy, 0.15);   // persiane
        f.box(1.6, 0.3, 0.22, light, x, wy + 2.15, 0.16);                     // timpanetto
        if (!long.some(([fl]) => fl === k)) balcony(x - 0.85, x + 0.85, y + k * H);
      }
    }
    for (const [k, x0, x1] of long) if (k < floors) balcony(x0, x1, y + k * H);
    return f;
  },

  /** Punto del lato `w` (da wallNear) più vicino a `pt`: il centro di una facciata che occupa solo un tratto del lato. */
  alongWall(w, pt) {
    const d = [(w.Q[0] - w.P[0]) / w.len, (w.Q[1] - w.P[1]) / w.len], s = (pt[0] - w.P[0]) * d[0] + (pt[1] - w.P[1]) * d[1];
    return [w.P[0] + d[0] * s, w.P[1] + d[1] * s];
  },

  /** Come wallNear, sugli edifici della città moderna (DATA.city): { P, Q, M, n (verso l'esterno), len }. */
  cityWallNear(pt, max = 3) {
    let best = null;
    for (const b of DATA.city()) {
      const outer = b.rings[0], ccw = Plane.signedArea(outer) > 0;
      for (let i = 0; i < outer.length; i++) {
        const P = outer[i], Q = outer[(i + 1) % outer.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 1) continue;
        const t = clamp(((pt[0] - P[0]) * (Q[0] - P[0]) + (pt[1] - P[1]) * (Q[1] - P[1])) / (len * len), 0, 1);
        const d = Math.hypot(P[0] + (Q[0] - P[0]) * t - pt[0], P[1] + (Q[1] - P[1]) * t - pt[1]);
        if (d > max || (best && d >= best.d)) continue;
        const s = ccw ? 1 : -1;
        best = { d, P, Q, M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], n: [s * (Q[1] - P[1]) / len, -s * (Q[0] - P[0]) / len], len };
      }
    }
    return best;
  },

  /** Arco a tutto sesto estruso verso l'esterno (base a quota 0, centrato in x): portali e finestre centinate. */
  archGeo(w, h, d, seg = 8) {
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2);
    sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: seg });
  },

  /**
   * BLOCCO E, luoghi della città moderna, nello strato dei dettagli dei riquadri (solo da vicino):
   * scuole (pennoni, pensilina, cortile col campo da gioco, recinzione), chiese (portale con
   * l'oculo e la croce: nessuna foto verificata dei campanili, quindi niente campanili) e il
   * Casino di Meninni (dal blocco N4 il rudere col giardino: oggetto Meninni).
   * Niente sulla carreggiata: ogni pezzo controlla la distanza dalle vie (`clearance`).
   */
  cityPlaces() {
    for (const b of DATA.city()) {
      if (!b.ground) continue;
      if (b.kind === 8) this.school(b);
      else if (b.kind === 1 && b.name) this.cityChurch(b);
    }
    // blocchi N4 e N4b: il Casino e le villette si preparano dopo «Parti», col primo riquadro che li tocca (Tiles.later)
    if (Meninni.ok) Tiles.later([1430, 1750, -680, -360], () => Meninni.build());
    if (Scacchi.ok) Tiles.later(Scacchi.BB, () => Scacchi.build());              // blocco N5b: Casino Scacchi, cappella, terrazzamenti
    if (Sportland.ok) Tiles.later(Sportland.BB, () => Sportland.build());          // blocco N5b: i campi di Sportland
    Tiles.later([520, 830, -540, -320], () => Villette.build());
    Tiles.later([100, 600, 100, 700], () => Villette.buildGardensZone([100, 600, 100, 700]));
    Tiles.later([-200, 400, -200, 400], () => Villette.buildGardensZone([-200, 400, -200, 400]));
    Tiles.later([250, 1200, 500, 1800], () => Villette.buildGardensZone([250, 1200, 500, 1800]));
    Tiles.later([200, 1000, -600, 200], () => Villette.buildGardensZone([200, 1000, -600, 200]));
    Tiles.later([-840, 2760, -1200, 1980], () => Villette.buildGardensZone([-840, 2760, -1200, 1980]));
    Tiles.later(Capotenda.BB, () => Capotenda.build());   // blocco N5: guado, passerella, cave, grotta, muretti, vigna
  },

  /** Punto libero: lontano dalle vie (almeno `gap` m dal bordo) e fuori dagli edifici. */
  free(e, n, gap = 0.8) {
    return Terrain.conformer.clearance(e, n) > gap && !Buildings.occupied(e, n);
  },

  /** Staccionata o recinzione tra A e B ([est, nord]), un pannello ogni `step` m che segue il terreno. */
  fence(tb, A, B, h, color, { step = 2.5, rail = false, thin = false, gate = null } = {}) {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / step)), rot = Math.atan2(B[1] - A[1], B[0] - A[0]);
    for (let i = 0; i < k; i++) {
      const t0 = i / k, t1 = (i + 1) / k, e = lerp(A[0], B[0], (t0 + t1) / 2), n = lerp(A[1], B[1], (t0 + t1) / 2);
      if (gate && Math.hypot(e - gate[0], n - gate[1]) < 2.2) continue;
      if (!this.free(e, n, 0.6) || !this.free(lerp(A[0], B[0], t0), lerp(A[1], B[1], t0), 0.4) || !this.free(lerp(A[0], B[0], t1), lerp(A[1], B[1], t1), 0.4)) continue;
      const y = Terrain.heightAt(e, n), len = (L / k) + 0.04;
      if (rail) {                                                        // due traverse (di legno, o di ferro con `thin`) e il palo
        const r = thin ? 0.05 : 0.1;
        for (const hy of thin ? [0.15, h] : [h * 0.45, h * 0.9]) tb.addGeometry(new THREE.BoxGeometry(len, r, r * 0.8).rotateY(rot).translate(e, y + hy, -n), color);
        const px = lerp(A[0], B[0], t0), pn = lerp(A[1], B[1], t0);
        tb.addGeometry(new THREE.BoxGeometry(r * 1.4, h, r * 1.4).translate(px, Terrain.heightAt(px, pn) + h / 2 - 0.05, -pn), color);
      } else {
        tb.addGeometry(new THREE.BoxGeometry(len, h, 0.05).rotateY(rot).translate(e, y + h / 2, -n), color);
      }
    }
  },

  /** Inviluppo convesso di punti [est, nord], in senso antiorario. */
  hull(pts) {
    const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length > 1 && cross(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
    for (const p of P.reverse()) { while (up.length > 1 && cross(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  },

  /** Palazzo nobiliare: cornicione in alto, fascia marcapiano e portale in bugnato. */
  palazzo(outer, top) {
    const ccw = Plane.signedArea(outer) > 0;
    for (let i = 0; i < outer.length; i++) {
      const P = outer[i], Q = outer[(i + 1) % outer.length];
      const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < 2.5) continue;
      let nx = (Q[1] - P[1]) / len, nn = -(Q[0] - P[0]) / len;
      if (!ccw) { nx = -nx; nn = -nn; }
      const f = this.frame({ M: [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], n: [nx, nn] });
      f.box(len + 0.5, 0.55, 0.5, this.col.light, 0, top - 0.55, 0.05);   // cornicione (sporge 0,3 m)
      f.box(len + 0.2, 0.22, 0.26, this.col.light, 0, f.ground + 4.1, 0.03);   // marcapiano
    }
    const front = this.frontEdge(outer, 6);
    if (!front) return;
    const f = this.frame(front), { light, door } = this.col, y = f.ground;
    this.keepOut.push({ M: f.M, n: f.n, half: 2.3, top: y + 4.6 });
    for (let k = 0; k < 7; k++) {                                          // bugnato attorno al portale
      for (const side of [-1, 1]) f.box(0.55, 0.5, 0.26, k % 2 ? light : this.col.stone, side * (1.5 + (k % 2) * 0.1), y + k * 0.55, 0.06);
    }
    f.box(3.6, 0.6, 0.28, light, 0, y + 3.85, 0.06);
    f.box(2.5, 3.8, 0.1, door, 0, y, 0.03);
  },

  /**
   * SCALINATE reali (OSM highway=steps: la scalinata di Via giudice Montea nel
   * Piaggio, i Gradoni San Giovanni Battista e altre cinque): gradini di tufo
   * che seguono il terreno, con i parapetti bassi ai lati. Si guardano soltanto:
   * vicino alle vie i gradini si fermano, così niente finisce sulla carreggiata.
   * Senza un modello del terreno le quote sono quelle stilizzate del diorama.
   */
  stairs() {
    const tread = [new THREE.Color(PALETTE.paving), new THREE.Color(PALETTE.paving).multiplyScalar(0.93)];
    const riser = new THREE.Color(PALETTE.curb), wall = new THREE.Color(PALETTE.stoneDark);
    const W = 2.4, step = 0.55;
    const up = new THREE.Vector3();
    /** Parallelepipedo orientato lungo (te, tn), con la faccia di sopra di un altro colore. */
    const block = (w, h, d, e, n, yTop, te, tn, top, side) => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      g.rotateY(Math.atan2(te, -tn));
      g.translate(e, yTop - h / 2, -n);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i += 3) {
        up.fromBufferAttribute(N, i);
        this.tb.tri([P.getX(i), P.getY(i), P.getZ(i)], [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)], [P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2)], up.y > 0.9 ? top : side);
      }
    };
    for (const [, flat] of GEO.steps ?? []) {
      const pts = DATA.pairs(flat);
      let k = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [e0, n0] = pts[i], [e1, n1] = pts[i + 1], L = Math.hypot(e1 - e0, n1 - n0);
        const te = (e1 - e0) / L, tn = (n1 - n0) / L;
        for (let d = step / 2; d < L; d += step, k++) {
          const e = e0 + te * d, n = n0 + tn * d;
          if (this.net.conformerClearance(e, n) < W / 2 + 0.8 || Buildings.occupied(e, n)) continue;   // mai sulla strada né in casa
          const y = Math.round((Terrain.heightAt(e, n) + 0.1) / 0.16) * 0.16;   // alzate da 16 cm
          block(W, 1.4, step + 0.02, e, n, y, te, tn, tread[k % 2], riser);
          for (const s of [-1, 1]) {
            const pe = e - tn * s * (W / 2 + 0.2), pn = n + te * s * (W / 2 + 0.2);
            if (!Buildings.occupied(pe, pn)) block(0.4, 1.9, step + 0.02, pe, pn, y + 0.5, te, tn, wall, wall);
          }
        }
      }
    }
  },

  /** Parapetto in ferro ai belvederi, lungo il ciglio. */
  railing(e0, n0) {
    const rim = Ravine.rimPoint(e0, n0);
    if (rim.d > 25) return;
    let [e, n] = [rim.e, rim.n];
    const q = Ravine.side(e, n);
    const l = Math.hypot(q.e - e, q.n - n) || 1;
    const out = [(q.e - e) / l, (q.n - n) / l];
    const shift = Math.max(0, 1.2 - this.net.conformerClearance(e, n));    // mai sulla strada
    e += out[0] * shift; n += out[1] * shift;
    const f = this.frame({ M: [e, n], n: out });
    const y = Terrain.heightAt(...f.M), { iron } = this.col;
    // Paletti ogni metro, ma solo fuori dalla carreggiata (al belvedere della Cattedrale la via gira attorno al ciglio).
    const free = (x) => this.net.conformerClearance(e - out[1] * x, n + out[0] * x) > 0.4;
    // blocco N1: al belvedere «la porticina» del Piaggio la ringhiera ora è costruita su misura dalle foto 360° (lavoro-mappa, 08/12/2026)
    const pillars = Math.hypot(e0 + 10, n0 - 157) < 8, pillar = new THREE.Color('#d6c7a4');
    if (pillars) return;
    for (let x = -4; x <= 4.01; x += 1) {
      if (!free(x)) continue;
      if (pillars && Math.round(x) % 2 === 0) f.box(0.34, 1.15, 0.34, pillar, x, y - 0.05, 0);
      else f.box(0.07, 1.05, 0.07, iron, x, y, 0);
      if (x < 4 && free(x + 1) && free(x + 0.5)) {
        f.box(1.05, 0.07, 0.09, iron, x + 0.5, y + 1.0, 0);
        f.box(1.05, 0.05, 0.06, iron, x + 0.5, y + 0.5, 0);
      }
    }
  },

  /**
   * Lanterne a muro nelle vie attorno ai monumenti (entro 70 m), ogni ~16 m
   * sul lato con la facciata più vicina, a 4 m d'altezza: al tramonto sono accese.
   */
  placeLanterns(majors) {
    for (const edge of this.net.edges) {
      if (edge.bridge || edge.turn) continue;
      const S = edge.samples;
      const near = (i) => majors.some((lm) => Math.hypot(S[i * 3] - lm.at[0], -S[i * 3 + 2] - lm.at[1]) < 70);
      const step = Math.max(1, Math.round(16 / edge.step));
      for (let i = Math.round(step / 2), k = 0; i < edge.count; i += step, k++) {
        if (!near(i) && !VIE_LANTERNE.has(edge.name)) continue;
        const i0 = Math.max(0, i - 1), i1 = Math.min(edge.count, i + 1);
        let te = S[i1 * 3] - S[i0 * 3], tn = -(S[i1 * 3 + 2] - S[i0 * 3 + 2]);
        const tl = Math.hypot(te, tn) || 1;
        te /= tl; tn /= tl;
        const pe = S[i * 3], pn = -S[i * 3 + 2], y = S[i * 3 + 1];
        // cerca la facciata di lato (prima a sinistra o a destra, alternando)
        for (const side of k % 2 ? [1, -1] : [-1, 1]) {
          const ne = -tn * side, nn = te * side;
          let wall = null;
          for (let d = edge.width / 2; d < edge.width / 2 + 3; d += 0.25) {
            if (Buildings.occupied(pe + ne * d, pn + nn * d)) { wall = d; break; }
          }
          if (wall === null) continue;
          this.lanterns.push({ e: pe + ne * (wall - 0.55), n: pn + nn * (wall - 0.55), y: y + 4.1, ne, nn });
          break;
        }
      }
    }
  },

  /** Lampione a palo in ghisa nera (blocco N1): base, fusto, capitello e uno o due bracci con la lanterna accesa. */
  lampPost(p, arms = 1, dir = [1, 0], H = 4.3) {
    if (this.net.conformerClearance(...p) < 0.3 || Buildings.occupied(...p)) return;
    const { iron } = this.col, tb = this.near(p), f = wallFrame(tb, p, dir), y = Terrain.heightAt(...p);
    f.add(new THREE.CylinderGeometry(0.13, 0.17, 0.6, 6), iron, 0, y + 0.3, 0);
    f.add(new THREE.CylinderGeometry(0.055, 0.075, H - 0.6, 6), iron, 0, y + 0.6 + (H - 0.6) / 2, 0);
    f.add(new THREE.CylinderGeometry(0.1, 0.06, 0.18, 6), iron, 0, y + H, 0);
    const t = [-dir[1], dir[0]];
    for (const s of arms > 1 ? [-1, 1] : [1]) {
      const a = arms > 1 ? t : dir, ae = a[0] * s, an = a[1] * s;
      this.lanterns.push({ e: p[0] + ae * 0.6, n: p[1] + an * 0.6, y: y + H - 0.25, ne: -ae, nn: -an });
    }
    this.arredoCount.lampioni++;
  },

  /** Lanterne istanziate: staffa scura e vetro caldo, due sole draw call. */
  lanternMeshes() {
    const corsi = this.lanterns.filter((L) => L.corso);                    // blocco 4.12: i corsi a parte (la sfera di culling resta piccola)
    return [...this._lanternGroup(this.lanterns.filter((L) => !L.corso)), ...(corsi.length ? this._lanternGroup(corsi) : [])];
  },

  _lanternGroup(list) {
    const count = Math.max(1, list.length);
    const bracket = new THREE.BoxGeometry(0.07, 0.07, 0.62);
    bracket.translate(0, 0.32, -0.28);
    const lamp = new THREE.CylinderGeometry(0.2, 0.13, 0.42, 6);
    const mB = new THREE.InstancedMesh(bracket, new THREE.MeshStandardMaterial({ color: '#2b2723', flatShading: true, roughness: 0.6 }), count);
    const mL = new THREE.InstancedMesh(lamp, new THREE.MeshStandardMaterial({ color: '#ffe2a8', emissive: '#ffb347', emissiveIntensity: 1.4, flatShading: true }), count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((L, i) => {
      q.setFromAxisAngle(up, Math.atan2(-L.ne, L.nn));                     // staffa verso il muro
      m.compose(p.set(L.e, L.y, -L.n), q, s);
      mB.setMatrixAt(i, m);
      mL.setMatrixAt(i, m);
    });
    mB.count = mL.count = list.length;
    mB.name = 'staffe';
    mL.name = 'lanterne';
    return [mB, mL];
  },
};

export { Details, EARTH_FACCIATE, EARTH_QUOTE_TETTI, VIE_ALBERI, VIE_ARREDO, vieMuro, villaPunto };
