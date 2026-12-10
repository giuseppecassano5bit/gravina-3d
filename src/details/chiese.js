// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { PALETTE } from '../config.js';
import { Plane, clamp, lerp } from '../util.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { SURF, Tiles } from '../riquadri.js';

// CTR_ZONE (zone già rifatte nella staffetta Earth dove vale l'altezza CTR_ALTEZZE) sta in dati/ctr-zone.json dal refactor v2.

const FACCIATE = {
  list: [
    {
      // SANTA SOFIA (OSM w411139346): su Via Santa Sofia, verso nord-ovest (Street View, aprile 2025, «25 Via Santa
      // Sofia»; foto su Commons). Facciata a capanna di pietra chiara con le lesene, il grande oculo a anelli, il
      // portale col frontone curvo e il cartiglio, il portone di legno, due oculi con la grata, i gradini con la
      // balaustra, il campanile a vela a due luci dietro a destra, il pluviale.
      id: 'santasofia', dentro: [125, 252], a: [119.5, 259.7], b: [113.7, 251.9], alto: 10.6, tetto: 'capanna',
      colore: '#ece2cb', conci: [0.62, 0.32], soglia: 0.64, pomi: true,
      lesene: [[-4.45, 0.8], [-2.05, 0.6], [2.05, 0.6], [4.45, 0.8]],
      portale: { w: 1.8, h: 3.9, tipo: 'cartiglio' },
      oculi: [[0, 7.9, 0.6, 3, false], [-3.25, 4.5, 0.55, 1, true], [3.25, 4.5, 0.48, 1, true]],
      gradini: { n: 4, w: 3.1, fondo: 1.5, balaustra: true },
      vela: { x: 2.7, z: -1.8, w: 3.0, h: 4.4, luci: 2 },
      pluviale: 4.75,
    },
    {
      // SANTA TERESA (OSM w411139621): su Via Vittorio Veneto, verso ovest-nord-ovest (Street View, ottobre 2025,
      // «28 Via Vittorio Veneto»). Facciata stretta e alta senza timpano: lesene d'angolo, portone di legno con la
      // cornice, lo stemma, la finestra con la grata, il cornicione con due dadi, l'attico con due finestrelle, tre
      // gradini larghi col pianerottolo.
      id: 'santateresa', dentro: [256, 165], a: [255.6, 170.6], b: [252.7, 164.9], alto: 12.4, tetto: 'piano',
      colore: '#ddd6c4', soglia: 0.72,
      lesene: [[-2.85, 0.7], [2.85, 0.7]],
      portale: { w: 1.7, h: 2.7, tipo: 'cornice', legno: '#727064' },
      stemma: [0, 4.3],
      finestre: [[0, 5.35, 1.3, 1.2, 'grata']],
      cornicione: { y: 8.6, dadi: [-0.95, 0.95] },
      attico: { finestre: [[-1.25, 10.7, 0.75, 0.5], [1.25, 10.7, 0.75, 0.5]] },
      gradini: { n: 3, w: 5.6, fondo: 1.7 },
    },
    {
      // SAN NICOLA (OSM w411139790, unita nella pipeline all'area del luogo di culto w385174930, che è la navata): la
      // facciata del 1704 sulla piazzetta in fondo a Via Cassese, verso ovest-sud-ovest (Street View, ottobre 2025,
      // «17 Via Pasquale Cassese»). Due ordini di pietra bianca: in basso il portale col timpano spezzato e il portone a
      // riquadri, due porte laterali con la finestra a grata e un oculo piccolo sopra, i pilastri sui piedistalli, il
      // rosone a raggi, il cornicione coi pinnacoli; in alto la finestra ad arco tra le volute, il frontone spezzato con
      // la croce e i pinnacoli. Il tetto a capanna è basso, dietro il secondo ordine.
      id: 'sannicola', dentro: [281, 70], a: [263.6, 65.6], b: [267.6, 54.3], avanti: 0.35, alto: 9.5, tetto: 'capanna',
      falda: 1.0, frontone: false, colore: '#eee8db', soglia: 0.72,
      lesene: [[-3.3, 1.1, 2.7], [3.3, 1.1, 2.7]],
      portale: { w: 1.75, h: 3.15, tipo: 'spezzato', legno: '#74563a', riquadri: true },
      porte: [[-5.1, 0.95, 1.9, 0.34], [5.0, 0.95, 1.9, 0.34]],
      finestre: [[-5.1, 4.8, 1.0, 1.6, 'grata'], [5.0, 4.8, 1.0, 1.6, 'grata']],
      oculi: [[-5.1, 7.0, 0.2, 1, false], [5.0, 7.0, 0.2, 1, false]],
      rosone: [0, 7.0, 1.0, 16],
      cornicione: { y: 9.1, pinnacoli: [-5.5, 5.4] },
      secondo: { w: 5.6, y1: 12.4, finestra: [0.95, 1.4, '#3d5878'], volute: 1.6, croce: true, pinnacoli: true },
      gradini: { n: 3, w: 4.4, fondo: 1.25 },
    },
    {
      // CHIESA DELL'ADDOLORATA (OSM w411138843, in pipeline chiesa e non più casa; Google la chiama «Chiesa
      // dell'Annunziata», vedi DA_FARE): piccola facciata a capanna verso nord-ovest sulla piazzetta, nelle foto di utenti
      // su Google Maps (agosto 2018 e agosto 2022). Lo stemma nel timpano, la finestra ovale tra due finestrelle, la
      // fascia, le arcate cieche e la porta con la cornice al centro.
      id: 'addolorata', dentro: [195, -72], a: [191.7, -65.4], b: [186.7, -71.3], alto: 7.6, tetto: 'capanna', falda: 2.0,
      colore: '#dad3c2', soglia: 0.1,
      portale: { w: 1.2, h: 2.75, tipo: 'cornice', legno: '#5e4a36' },
      oculi: [[0, 6.1, 0.4, 1, false, 1.55]],
      finestre: [[-1.75, 5.6, 0.6, 0.8], [1.75, 5.6, 0.6, 0.8]],
      stemma: [0, 7.9],
      fasce: [4.75],
      arcate: { n: 5, w: 1.05, imposta: 3.3 },
    },
    {
      // SANTA LUCIA (OSM w411139356), in fondo alla Calata S. Lucia: la cappella imbiancata davanti alla parete di roccia
      // con le nicchie (foto su Commons di Arditogi; le nicchie anche nella foto «esterno» di Giusysysy). La facciata guarda
      // a ovest, dove finisce il sentiero OSM: muro a calce con la cornice in cima, il campanile a vela a una luce con la
      // croce, la finestra e la porta con le cornici di pietra, i gradini e la ringhiera di ferro davanti. Tetto piano.
      id: 'santalucia', dentro: [0.5, 115], a: [-2.4, 120.3], b: [-3.3, 109], alto: 6.6, tetto: 'piano',
      colore: '#efebe1', soglia: 0.5,
      portale: { w: 1.0, h: 2.25, tipo: 'cornice', legno: '#5f675b', x: 3.0 },
      finestre: [[2.4, 3.9, 0.9, 1.15]],
      cornicione: { y: 6.3 },
      vela: { x: 0.9, z: 0, w: 1.7, h: 2.5, luci: 1, croce: true },
      gradini: { n: 3, w: 1.9, fondo: 1.15, x: 3.0 },
      ringhiera: [[-0.6, 1.7, 2.2]],
    },
    // ── Sant'Agostino (subagente A, 10/12/2026) ──
    {
      // SANT'AGOSTINO (OSM kind=church tra Via San Vito Vecchio e Piazza Pellicciari), verso est-sud-est sulla piazzetta
      // (Street View, ottobre 2025: «6 Via S. Vito Vecchio», pano oilomcUhdv7VGZI3tS9-UQ e 6rAatdSJiZEj26H43JC5Yg;
      // «20 Piazza Pellicciari»). Facciata di pietra chiara a due ordini: quattro lesene sui piedistalli, fregio con
      // formelle e rosette, cornicione; finestra col timpanetto curvo, portale col frontone spezzato, due porte piccole,
      // due nicchie fra le targhe; in alto lo schermo col finto oculo ovale, le volute concave, i due vasi di pietra agli
      // angoli, il frontone triangolare con la croce e il galletto. Il campanile (cella con la campana e la balaustra,
      // cupolino, croce) sta sopra l'angolo del convento, a sinistra. Larghezza e quote dal raddrizzamento (18,75 m).
      id: 'agostino', dentro: [70, -131], a: [79.1, -145.5], b: [85.0, -127.7], alto: 12.8, tetto: 'capanna', falda: 2.4,
      frontone: false, colore: '#ebe4d2', muro: '#e4dac3', soglia: 0, senzaFinestre: true,
      lesene: [[-8.8, 1.1, 2.55], [-4.55, 1.3, 2.55], [4.55, 1.3, 2.55], [8.8, 1.1, 2.55]],
      cornicione: { y: 12.45 },
      speciale: 'agostino',
    },
    // ── Città ──
    {
      // SANTUARIO MADONNA DELLE GRAZIE (OSM w411139821), su Via Madonna della Grazia, verso sud-sud-ovest (foto su Commons;
      // Street View maggio 2025, «32 Via Madonna della Grazia»). In basso la fascia a bugnato col portale (lesene,
      // trabeazione con la targa, timpano con la lunetta dipinta), le porte laterali coi medaglioni; poi il fregio, le
      // tre torri a bugnato coi merli e gli stemmi, la cornice; in alto la grande aquila ad ali spiegate col rosone nel
      // petto, il coronamento con la mitra, gli scudi e i pinnacoli; dietro a sinistra il campanile con la cella, la
      // balaustra, il cupolino e la croce.
      id: 'grazie', nome: 'Santuario Madonna delle Grazie', a: [481.5, 898.5], b: [496.8, 888.5], alto: 11.6, tetto: 'piano',
      muro: '#e2d6bb', colore: '#e4d8bd', bugnato: { h: 4.7, conci: [0.95, 0.5] }, soglia: 0.3,
      portale: { w: 2.0, h: 3.6, tipo: 'timpano', legno: '#6b5236', lunetta: '#c98f86' },
      porte: [[-6.3, 1.1, 2.4, 0.15], [6.3, 1.1, 2.4, 0.15]],
      oculi: [[-6.3, 3.75, 0.5, 1, false, 1, true], [6.3, 3.75, 0.5, 1, false, 1, true]],
      fasce: [[4.7, 0.6]],
      cornicione: { y: 11.0 },
      gradini: { n: 2, w: 4.2, fondo: 0.9 },
      speciale: 'grazie',
    },
    {
      // GESÙ BUON PASTORE (OSM w328013129), su Via Guardialto, verso nord-est (Street View, ottobre 2025, «83 Via
      // Guardialto»): chiesa moderna col tetto piano e il cornicione, le lesene chiare con le finestre strette e alte tra
      // l'una e l'altra, il portale vetrato al centro, due gradini, il muretto con la cancellata verde e il cancello.
      id: 'buonpastore', nome: 'Chiesa Gesù Buon Pastore', a: [1086.5, -170.0], b: [1076.1, -159.2], alto: 9.0, tetto: 'piano',
      muro: '#e6dbc4', colore: '#e8ddc7', soglia: 0.34,
      portale: { w: 2.8, h: 3.4, tipo: 'vetro' },
      cornicione: { y: 8.5 },
      gradini: { n: 2, w: 5.2, fondo: 1.0 },
      recinto: { z: 7.2, colore: '#3e6a4a', muro: 0.6, varco: 2.2 },
      speciale: 'buonpastore',
    },
    {
      // SANTI PIETRO E PAOLO (OSM w411139942; nome spostato dalla pipeline), su Via Falcone e Borsellino (Street View,
      // aprile 2025): chiesa moderna coi muri di pietra chiara a corsi, l'ingresso vetrato alto e stretto e il grande tetto
      // a otto falde (satellite) con la lanterna e la croce in cima.
      id: 'pietropaolo', nome: 'Santi Pietro e Paolo', a: [1074.8, 1138.5], b: [1081.0, 1148.1], alto: 7.0, tetto: 'piano',
      muro: '#e4dac6', colore: '#e6dcc8', conci: [1.6, 0.45], soglia: 0.17,
      portale: { w: 1.3, h: 4.6, tipo: 'vetro' },
      gradini: { n: 1, w: 3.0, fondo: 0.8 },
      speciale: 'pietropaolo', tenda: { c: [1063, 1146], r: 11.5, h: 12.0 },
    },
    {
      // SPIRITO SANTO (OSM w1152762610; chiesa dalla pipeline, prima era una casa), tra Via Tiziano e Via Bari (Street View,
      // ottobre 2025): volumi bianchi col tetto piano, l'ingresso vetrato e la grande parete curva color ruggine a vela,
      // alta verso nord-ovest accanto all'ingresso (foto di fianco e ombra sul satellite), con l'alta croce su un palo.
      id: 'spiritosanto', nome: 'Chiesa Dello Spirito Santo', a: [1721.8, 165.0], b: [1716.8, 159.2], alto: 8.0, tetto: 'piano',
      muro: '#efede6', colore: '#f1efe8', soglia: 0.2,
      portale: { w: 3.0, h: 3.2, tipo: 'vetro' },
      speciale: 'spiritosanto', vela: { arco: [[1713, 165], [1725.5, 150.5], [1741, 138]], h: [18.5, 11.0, 6.5] },
    },
    {
      // MATER ECCLESIAE E SAN MATTEO (OSM w411139947), su Via Ciro Menotti (Street View, ottobre 2025, «15 Via Ciro
      // Menotti»): muro di grandi conci squadrati color sabbia con le finestre strette a lamelle; dietro il campanile
      // quadrato bianco con la cella aperta e la croce e il tamburo curvo rivestito di conci.
      id: 'matteo', nome: 'Parrocchia Mater Ecclesiae e San Matteo', a: [575.56, 347.5], b: [575.04, 337.7], alto: 8.5,
      tetto: 'piano', muro: '#d8c69f', colore: '#d9c7a1', conci: [1.0, 0.5],
      finestre: [[-2.6, 1.6, 0.55, 2.7, 'lamelle'], [1.4, 1.6, 0.55, 2.7, 'lamelle']],
      speciale: 'matteo', torre: { c: [580.5, 344], lato: 2.8, h: 7.0 }, tamburo: { c: [587, 328], r: 9.6, h: 2.8 },
    },
    {
      // SS. CROCIFISSO E SAN SEBASTIANO (OSM r6148330), su Via San Sebastiano, verso ovest-sud-ovest (Street View, ottobre
      // 2025, «148 Via S. Sebastiano»): il lungo fronte del convento, imbiancato, a due piani con le finestre in file
      // regolari, la fascia e il cornicione; il portale ad arco della chiesa, la croce di pietra sul piedistallo davanti e
      // il muretto con la ringhiera lungo la via. Il campanile non si vede: non c'è.
      id: 'crocifisso', nome: 'SS. Crocifisso e San Sebastiano', a: [409.4, -550.7], b: [422.2, -602.1], alto: 10.6, tetto: 'piano',
      muro: '#ece9e0', colore: '#eeebe2', soglia: 0.17,
      portale: { w: 1.6, h: 2.6, tipo: 'arco', legno: '#6a5038', x: 1.5 },
      filari: [[6.3, 1.0, 1.45, 4.4, -24.5, 24.5, [1.5]], [2.3, 0.75, 0.95, 4.4, -24.5, 24.5, [1.5]]],
      fasce: [[5.0, 0.28]],
      cornicione: { y: 10.2 },
      gradini: { n: 1, w: 2.6, fondo: 0.7, x: 1.5 },
      croci: [[-3.2, 4.0, 2.4]],
      recinto: { z: 7.6, colore: '#2b2723', muro: 0.9, varco: 2.0, varcoX: 1.5 },
    },
    {
      // SAN DOMENICO (OSM r6148327, la chiesa col convento attorno al chiostro), su Piazza Cavour e Via Chieli, verso ovest
      // (foto di un utente su Google Maps, ottobre 2024; satellite): facciata a capanna di conci color ocra con la croce
      // in cima, il rosone, il portale con la lunetta, tre finestrelle; a sinistra, sull'ala del convento, il campanile a
      // vela a due luci con la croce. Nel diorama Via Chieli passa a 30 cm dalla facciata: niente gradini.
      id: 'sandomenico', nome: 'San Domenico', a: [529.0, -80.6], b: [526.8, -90.8], avanti: 0.4, alto: 11.2, tetto: 'piano',
      muro: '#d6bf93', colore: '#d6bc8e', conci: [0.9, 0.45], frontone: { h: 3.4 }, navata: 36, croceCima: true, soglia: 0,
      portale: { w: 1.6, h: 3.0, tipo: 'arco', legno: '#6d4f33' },
      rosone: [0, 8.6, 1.05, 16],
      finestre: [[-3.6, 4.4, 0.6, 0.9], [-3.6, 7.4, 0.6, 1.0], [3.6, 7.4, 0.6, 1.0]],
      vela: { x: -7.6, z: -1.2, w: 3.2, h: 4.6, luci: 2, croce: true },
    },
  ],

  /** La riga della chiesa: per nome (città) o per il punto dentro la sagoma (centro storico). */
  of(outer, name) {
    return this.list.find((S) => (S.nome ? S.nome === name : S.dentro && Plane.contains(outer, S.dentro[0], S.dentro[1]))) ?? null;
  },

  /** Assi della facciata: punto medio M, normale verso l'esterno n, direzione t (verso destra), larghezza w. */
  axes(S) {
    const w = Math.hypot(S.b[0] - S.a[0], S.b[1] - S.a[1]), t = [(S.b[0] - S.a[0]) / w, (S.b[1] - S.a[1]) / w];
    const n = [t[1], -t[0]], k = S.avanti ?? 0;                     // `avanti`: il piano della facciata davanti ai capi
    return { M: [(S.a[0] + S.b[0]) / 2 + n[0] * k, (S.a[1] + S.b[1]) / 2 + n[1] * k], n, t, w };
  },

  /** Quota della strada davanti al centro della facciata. */
  street(S) {
    const { M, n } = this.axes(S);
    return Terrain.heightAt(M[0] + n[0] * 1.5, M[1] + n[1] * 1.5);
  },

  /**
   * Il tetto a capanna sulla facciata (come Buildings.gableOnFootprint): quota della falda in x, dalla sagoma e
   * dalla quota dei muri. Restituisce null se la chiesa ha il tetto piano.
   */
  gable(S, outer, top) {
    if (S.frontone?.h) {                                    // frontone libero sopra un tetto piano: triangolo sulla facciata
      const hw = this.axes(S).w / 2;
      return { rise: S.frontone.h, at: (x) => top + S.frontone.h * Math.max(0, 1 - Math.abs(x) / hw), apex: 0 };
    }
    if (S.tetto !== 'capanna') return null;
    const { M, t } = this.axes(S), r = Plane.orientedRect(outer), rise = S.falda ?? Math.min(4.5, r.hw * 0.7);
    const across = (x) => (M[0] + t[0] * x - r.c[0]) * r.v[0] + (M[1] + t[1] * x - r.c[1]) * r.v[1];
    const tv = t[0] * r.v[0] + t[1] * r.v[1];
    return { rise, at: (x) => top + rise * Math.max(0, 1 - Math.abs(across(x)) / r.hw), apex: Math.abs(tv) > 0.2 ? -across(0) / tv : null };
  },
};

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiChiese = {

  /**
   * PORTA LATERALE DEL PURGATORIO sul fianco est, in Via Abbrazzo D'Ales (lavoro-mappa; Street View «1 Via Abbrazzo D'Ales»,
   * ott 2025): portale di pietra con due colonne a rocchetti (tamburi larghi e stretti alternati), trabeazione scolpita,
   * timpano e tre gradini; all'angolo sud la lesena col cornicione e il pluviale.
   */
  portaPurgatorio() {
    const M = [134.05, 15.8], f = wallFrame(this.near(M), M, [1, 0]), y = Terrain.heightAt(135.6, 15.8);
    const C = (h) => new THREE.Color(h), tufo = C('#d8c49a'), chiaro = C('#e6d6b0'), legno = C('#4a3a26'), ferro = C('#2b2723');
    for (let k = 0; k < 3; k++) f.box(2.9 - k * 0.12, 0.17, 0.85 - k * 0.24, C('#a8997c'), 0, y + k * 0.17, (0.85 - k * 0.24) / 2);
    const y0 = y + 0.5;
    f.box(1.3, 2.75, 0.06, legno, 0, y0, 0.08);                                   // porta
    f.box(1.7, 0.28, 0.2, chiaro, 0, y0 + 2.75, 0.14);                            // architrave
    for (const sd of [-1, 1]) {
      const x = sd * 0.98;
      f.box(0.52, 0.45, 0.4, tufo, x, y0, 0.2);                                   // piedistallo
      let yy = y0 + 0.45;
      for (let k = 0; k < 11; k++) {                                              // rocchetti
        const r = k % 2 ? 0.14 : 0.21, h = k % 2 ? 0.13 : 0.23;
        f.add(new THREE.CylinderGeometry(r, r, h, 8), k % 2 ? chiaro : tufo, x, yy + h / 2, 0.24);
        yy += h;
      }
      f.box(0.48, 0.2, 0.42, chiaro, x, yy, 0.22);                                // capitello
    }
    const t = y0 + 0.45 + 6 * 0.23 + 5 * 0.13 + 0.2;                              // sopra i capitelli
    f.box(2.5, 0.46, 0.3, tufo, 0, t, 0.17);                                      // fregio
    for (let k = -4; k <= 4; k++) f.box(0.07, 0.3, 0.05, chiaro, k * 0.24, t + 0.08, 0.34);
    f.box(2.8, 0.16, 0.52, chiaro, 0, t + 0.46, 0.28);                            // cornice
    for (const sd of [-1, 1]) f.box(1.38, 0.15, 0.46, chiaro, sd * 0.68, t + 0.86, 0.25, -sd * 0.42);   // timpano
    f.box(0.5, 0.35, 0.12, tufo, 0, t + 0.62, 0.1);
    // angolo sud: lesena alta col cornicione e pluviale
    const S = [135.9, 4.2], g = wallFrame(this.near(S), S, [1, 0]), ys = Terrain.heightAt(137.3, 4.2);
    g.box(1.6, 12.4, 0.3, chiaro, 0, ys - 0.2, 0.05);
    g.box(1.9, 0.5, 0.55, tufo, 0, ys + 11.4, 0.15);
    g.box(1.75, 0.9, 0.45, tufo, 0, ys - 0.2, 0.1);
    g.add(new THREE.CylinderGeometry(0.07, 0.07, 11, 6), ferro, -0.55, ys + 5.5, 0.28);
    this.keepOut.push({ M, n: [1, 0], half: 2, top: y + 7 });
  },

  /**
   * La chiesa delle Domenicane (monastero di Santa Maria) in fondo a Piazza Benedetto XIII, misurata sulla foto raddrizzata
   * (SV «20 Piazza Benedetto XIII», mag 2025): scalinata a ventaglio, portale col timpano, due ovali, finestra mistilinea e
   * il frontone a volute con le due statue verdi. x in metri dal portale (a destra = nord), y sopra la strada.
   */
  domenicane() {
    const a = [6.9, -27.4], b = [5.6, -16.35], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const n = [t[1], -t[0]], M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], g = Terrain.heightAt(M[0] + n[0] * 4.5, M[1] + n[1] * 4.5);
    const far = wallFrame(Tiles.builderAt(...M, 'edifici'), M, n), f = wallFrame(this.near(M), M, n), C = (h) => new THREE.Color(h);
    const white = C('#efe8d6'), stone = C('#e2d6b8'), upper = C('#ddd3ba'), shade = C('#c9bc9b'), dark = C('#2f2b26');
    const door = C('#566e5c'), verde = C('#5f9c86'), iron = C('#2b2723');
    const slab = (to, pts, depth, color, y, z) => {   // lastra sagomata sul muro
      const sh = new THREE.Shape(); sh.moveTo(...pts[0]);
      for (const q of pts.slice(1)) q.length === 4 ? sh.quadraticCurveTo(...q) : sh.lineTo(...q);
      sh.closePath();
      to.add(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 6 }), color, 0, y, z);
    };
    const disc = (to, rx, ry, color, x, y, z) => to.add(new THREE.CylinderGeometry(1, 1, 0.06, 16).rotateX(Math.PI / 2).scale(rx, ry, 1), color, x, y, z);
    const ring = (rx, ry, color, x, y, z) => f.add(new THREE.TorusGeometry(1, 0.16, 4, 18).scale(rx, ry, 0.8), color, x, y, z);
    // muro, zoccolo e corpo della navata dietro
    far.box(L, 13.8 + 1.2, 0.5, white, 0, g - 1.2, -0.17);
    far.box(L, 6.8, 7, white, 0, g + 6.6, -3.9);
    far.box(L, 0.25, 7, C('#b09a7c'), 0, g + 13.4, -3.9);
    f.box(L, 3.4, 0.14, stone, 0, g - 1.1, 0.1);
    // lesene corinzie e trabeazione
    for (const x of [-4.8, 4.5]) {
      f.box(1.35, 8.7, 0.2, stone, x, g + 2.3, 0.16);
      f.box(1.5, 0.75, 0.28, shade, x, g + 11, 0.2);
      f.box(1.7, 0.18, 0.4, stone, x, g + 11.75, 0.22);
    }
    for (const x of [-3.85, 3.65]) f.box(0.28, 9.6, 0.12, stone, x, g + 2.3, 0.14);
    far.box(L + 0.1, 0.35, 0.3, stone, 0, g + 12.05, 0.18);
    far.box(L + 0.4, 0.3, 0.55, shade, 0, g + 13.15, 0.28);
    far.box(L + 0.8, 0.35, 0.8, stone, 0, g + 13.45, 0.4);
    // i due ovali con l'inferriata
    for (const x of [-2.5, 2.7]) {
      disc(f, 0.64, 0.94, dark, x, g + 10.5, 0.12);
      ring(0.72, 1.02, stone, x, g + 10.5, 0.16);
      for (const k of [-0.25, 0.25]) f.box(0.05, 1.7, 0.03, iron, x + k, g + 9.65, 0.17);
      f.box(1.2, 0.05, 0.03, iron, x, g + 10.5, 0.17);
    }
    // portale: battenti di bronzo verde, stipiti, semicolonne, trabeazione, stemma e timpano
    f.box(1.9, 4.1, 0.08, door, 0, g + 2.35, 0.16);
    f.box(0.07, 4.1, 0.03, iron, 0, g + 2.35, 0.21);
    for (let y = 3; y < 6.2; y += 0.65) f.box(1.9, 0.05, 0.02, iron, 0, g + y, 0.21);
    for (const sd of [-1, 1]) {
      f.box(0.3, 4.3, 0.18, stone, sd * 1.12, g + 2.35, 0.2);
      f.box(0.42, 4.1, 0.34, stone, sd * 1.7, g + 2.35, 0.26);
      f.box(0.6, 0.45, 0.44, shade, sd * 1.7, g + 6.45, 0.3);
    }
    f.box(2.5, 0.3, 0.2, stone, 0, g + 6.45, 0.2);
    f.box(4.1, 0.3, 0.38, stone, 0, g + 6.9, 0.26);
    f.box(3.8, 0.75, 0.2, white, 0, g + 7.2, 0.18);
    f.box(4.6, 0.28, 0.55, stone, 0, g + 7.95, 0.34);
    slab(f, [[-2.35, 0], [2.35, 0], [0, 1.6]], 0.45, stone, g + 8.2, 0.08);
    slab(f, [[-1.65, 0.2], [1.65, 0.2], [0, 1.3]], 0.05, shade, g + 8.2, 0.54);
    f.add(new THREE.SphereGeometry(0.55, 6, 4).scale(1, 1.15, 0.45), shade, 0, g + 7.35, 0.34);
    f.box(0.6, 0.25, 0.3, stone, 0, g + 7.95, 0.5);
    // scalinata a ventaglio: dodici gradini, il più basso largo nove metri
    for (let i = 0; i < 12; i++) {
      const w = 2.4 + ((11 - i) * 2.3) / 11, d = 0.7 + (11 - i) * 0.27, y = 0.196 * (i + 1);
      const sh = new THREE.Shape(); sh.moveTo(-w, 0);
      for (let k = 1; k <= 12; k++) {
        const c = -Math.cos((Math.PI * k) / 12), s = Math.sin((Math.PI * k) / 12);
        sh.lineTo(w * Math.sign(c) * Math.abs(c) ** 0.65, d * Math.max(s, 0) ** 0.65);
      }
      sh.closePath();
      far.add(new THREE.ExtrudeGeometry(sh, { depth: i ? 0.26 : y + 0.8, bevelEnabled: false }).rotateX(Math.PI / 2), i % 2 ? C('#cdc2a6') : C('#d6ccb2'), 0, g + y, 0.08);
    }
    // frontone: specchiatura bassa, campata centrale alta e volute
    far.box(10.2, 4.2, 0.45, upper, -0.1, g + 13.8, -0.1);
    far.box(4.2, 2.9, 0.45, upper, 0.1, g + 18, -0.1);
    slab(far, [[-4.4, 0], [-2, 0], [-2, 2.5], [-2.3, 0.4, -4.4, 0]], 0.35, upper, g + 18, -0.2);
    slab(far, [[4.4, 0], [2.2, 0], [2.2, 2.5], [2.4, 0.4, 4.4, 0]], 0.35, upper, g + 18, -0.2);
    for (const [x, h] of [[-4.65, 4.2], [-1.65, 6.9], [1.8, 6.9], [4.55, 4.2]]) f.box(0.75, h, 0.16, stone, x, g + 13.8, 0.18);
    for (const x of [-3.3, 3.45]) f.box(3.4, 0.25, 0.35, stone, x, g + 17.8, 0.24);
    far.box(4.9, 0.35, 0.6, stone, 0.1, g + 20.8, 0.08);
    slab(far, [[-1, 0], [1.2, 0], [0.8, 0.55], [-0.6, 0.55]], 0.35, upper, g + 21.15, -0.2);
    for (const [x, y, w] of [[-2.75, 15.55, 1.5], [0.1, 16.5, 2.4], [3.05, 15.7, 1.5]]) { f.box(w, 0.3, 0.05, dark, x, g + y, 0.16); f.box(w + 0.2, 0.14, 0.25, stone, x, g + y + 0.3, 0.2); }
    // finestra mistilinea e medaglione cieco
    disc(f, 0.98, 0.5, dark, 0.1, g + 14.45, 0.18); disc(f, 0.55, 0.58, dark, 0.1, g + 14.8, 0.18);
    ring(1.08, 0.6, stone, 0.1, g + 14.4, 0.16); ring(0.65, 0.68, stone, 0.1, g + 14.8, 0.15);
    ring(0.6, 0.6, stone, 0.1, g + 19.3, 0.18);
    disc(f, 0.48, 0.48, shade, 0.1, g + 19.3, 0.16);
    // statue di rame verde, pinnacoli e banderuola
    for (const x of [-4.65, 4.55]) {
      far.box(0.8, 0.5, 0.7, stone, x, g + 18, 0);
      far.add(new THREE.CylinderGeometry(0.16, 0.42, 1.1, 6), verde, x, g + 19.05, 0);
      far.add(new THREE.SphereGeometry(0.24, 6, 4), verde, x, g + 19.75, 0);
    }
    for (const x of [-1.65, 1.8]) far.add(new THREE.ConeGeometry(0.28, 0.9, 6), stone, x, g + 21.6, 0);
    far.box(0.07, 1.2, 0.07, iron, 0.1, g + 21.7, 0);
    f.box(0.7, 0.06, 0.06, iron, 0.1, g + 22.5, 0);
    this.keepOut.push({ M, n, half: L / 2 - 0.05, top: g + 23 });
  },

  /** CHIESA DELLA CITTÀ: portale con l'oculo sul lato che guarda la via e la croce in cima alla facciata. */
  cityChurch(b) {
    if (b.facade) { this.facciata(b.facade, b.rings[0]); return; }   // blocco N3: facciata rifatta dalle foto
    const front = this.frontEdge(b.rings[0], 6);
    if (!front || front.clear < 0.6) return;
    const tb = this.near(front.M), f = this.frame(front, tb), big = Math.abs(Plane.signedArea(b.rings[0])) > 500;
    this.churchPortal(f, big, b.top - f.ground > 9);
    if (b.rings.length > 1) return;                                     // col chiostro il tetto è piano: niente croce
    f.box(0.22, 2.2, 0.22, this.col.light, 0, b.top + 0.4, -0.3);
    f.box(1.2, 0.22, 0.22, this.col.light, 0, b.top + 1.8, -0.3);
  },

  /** Portale di chiesa: stipiti, architrave, timpano, porta, gradino e oculo. */
  churchPortal(f, big, oculus = true) {
    const s = big ? 1.25 : 1, { light, stone, door, hole } = this.col, y = f.ground;
    f.box(0.42 * s, 3.7 * s, 0.3, light, -1.3 * s, y, 0.1);
    f.box(0.42 * s, 3.7 * s, 0.3, light, 1.3 * s, y, 0.1);
    f.box(3.1 * s, 0.45 * s, 0.3, light, 0, y + 3.7 * s, 0.1);
    f.box(2.15 * s, 3.55 * s, 0.1, door, 0, y, 0.04);
    const gable = new THREE.Shape();
    gable.moveTo(-1.75 * s, 0); gable.lineTo(1.75 * s, 0); gable.lineTo(0, 1.15 * s); gable.closePath();
    f.add(new THREE.ExtrudeGeometry(gable, { depth: 0.28, bevelEnabled: false }), light, 0, y + 4.15 * s, 0);
    f.box(3.4 * s, 0.16, 0.3, stone, 0, y - 0.06, 0.12);                  // gradino
    if (!oculus) return;
    f.add(new THREE.TorusGeometry(0.8 * s, 0.16 * s, 5, 14), light, 0, y + 7.3 * s, 0.12);
    f.add(new THREE.CylinderGeometry(0.78 * s, 0.78 * s, 0.08, 14).rotateX(Math.PI / 2), hole, 0, y + 7.3 * s, 0.04);
  },

  /** Lunetta: mezzo tondo scuro con la ghiera chiara e la grata. */
  lunette(f, x, y, r) {
    const { light, hole, iron } = this.col;
    f.add(new THREE.CircleGeometry(r, 8, 0, Math.PI), hole, x, y, 0.05);
    f.add(new THREE.TorusGeometry(r + 0.1, 0.14, 4, 8, Math.PI), light, x, y, 0.1);
    f.box(r * 2 + 0.3, 0.2, 0.3, light, x, y - 0.2, 0.1);
    for (const a of [0.5, 1, 1.5, 2, 2.6]) f.box(0.05, r * 0.95, 0.04, iron, x, y, 0.08, Math.PI / 2 - a);
  },

  /** CHIESA DEL GESÙ (1645): facciata bianca con il timpano in alto, tre oculi e il portale. */
  gesuFront(outer, top) {
    const front = this.frontEdge(outer, 4);
    if (!front) return;
    const f = this.frame(front), y = f.ground, w = front.len, { light, hole } = this.col;
    const white = new THREE.Color('#f1ece0');
    f.box(w - 0.1, top - y + 0.8, 0.08, white, 0, y - 0.8, 0.04);
    for (const s of [-1, 1]) f.box(0.5, top - y, 0.18, light, s * (w / 2 - 0.3), y, 0.09);   // lesene
    this.churchPortal(f, false, false);
    const ped = new THREE.Shape();
    ped.moveTo(-w / 2, 0); ped.lineTo(w / 2, 0); ped.lineTo(0, Math.min(2.2, w * 0.28)); ped.closePath();
    f.add(new THREE.ExtrudeGeometry(ped, { depth: 0.35, bevelEnabled: false }), white, 0, top - 0.1, -0.1);   // timpano
    for (const [x, yy, r] of [[0, top - 2.2, 0.55], [-w / 4, top - 3.8, 0.45], [w / 4, top - 3.8, 0.45]]) {
      f.add(new THREE.TorusGeometry(r, 0.12, 4, 12), light, x, yy, 0.12);
      f.add(new THREE.CylinderGeometry(r, r, 0.06, 12).rotateX(Math.PI / 2), hole, x, yy, 0.1);
    }
    this.keepOut.push({ M: f.M, n: f.n, half: w / 2 + 0.2, top: top + 1 });
  },

  /**
   * FACCIATA DI UNA CHIESA (blocco N3), dalla riga S della tabella FACCIATE: nello strato degli edifici la pelle del
   * colore della pietra, il frontone con la cornice inclinata e il campanile a vela (si vedono anche da lontano); nello
   * strato dei dettagli lesene, cornicione, attico, portale, oculi, finestre, stemma, gradini e pluviale.
   */
  facciata(S, outer) {
    const { M, n, t, w } = FACCIATE.axes(S), etb = Tiles.builderAt(M[0], M[1], 'edifici');
    const f = this.frame({ M, n }, this.near(M)), fe = this.frame({ M, n }, etb);
    const y = f.ground, top = S.top ?? y + S.alto, s0 = y + (S.soglia ?? 0);
    const wall = new THREE.Color(S.colore), light = wall.clone().lerp(this.col.bone, 0.45);
    const roof = FACCIATE.gable(S, outer, top), at = (x) => (roof ? roof.at(x) : top);
    // pelle della facciata e frontone: un poligono 6 cm davanti al muro; con `conci` lo shader ci disegna i conci
    const W = ([x, yy]) => [M[0] + t[0] * x + n[0] * 0.06, yy, -(M[1] + t[1] * x + n[1] * 0.06)];
    const info = (x) => (S.conci ? [SURF.CONCI, x, S.conci[1], S.conci[0]] : [0, 0, 0, 0]);
    const skin = (pts) => {
      const P = pts.filter((p, i) => Math.hypot(p[0] - pts[(i + pts.length - 1) % pts.length][0], p[1] - pts[(i + pts.length - 1) % pts.length][1]) > 0.01);
      for (let k = 1; k < P.length - 1; k++) etb.tri(W(P[0]), W(P[k]), W(P[k + 1]), wall, [...info(P[0][0]), ...info(P[k][0]), ...info(P[k + 1][0])], [n[0], 0, -n[1]]);
    };
    const xa = -w / 2, xb = w / 2;
    if (S.bugnato) {                                                              // fascia bassa a bugnato, poi la pietra liscia
      const keep = S.conci, yb = y + S.bugnato.h;
      S.conci = S.bugnato.conci;
      skin([[xa - 0.02, y - 0.8], [xb + 0.02, y - 0.8], [xb + 0.02, yb], [xa - 0.02, yb]]);
      S.conci = keep;
      skin([[xa - 0.02, yb], [xb + 0.02, yb], [xb + 0.02, top], [xa - 0.02, top]]);
    } else skin([[xa - 0.02, y - 0.8], [xb + 0.02, y - 0.8], [xb + 0.02, top], [xa - 0.02, top]]);
    this._skin = skin;
    // con la facciata davanti al muro, i due risvolti ai capi (niente fessure di fianco)
    if (S.avanti) for (const x of [xa, xb]) fe.box(0.08, top - y + 0.8, S.avanti + 0.06, wall, x, y - 0.8, (0.06 - S.avanti) / 2);
    if (roof && S.frontone !== false) {
      const x0 = clamp(roof.apex ?? 0, xa + 0.5, xb - 0.5);
      skin([[xa, top - 0.01], [xb, top - 0.01], [xb, at(xb)], [x0, at(x0)], [xa, at(xa)]]);
      for (const [p, q] of [[xa, x0], [x0, xb]]) {                               // cornice inclinata del frontone
        const L = Math.hypot(q - p, at(q) - at(p)), ang = Math.atan2(at(q) - at(p), q - p);
        fe.box(L + 0.42, 0.34, 0.34, light, (p + q) / 2, (at(p) + at(q)) / 2 - 0.17, 0.17, ang);
      }
      if (S.pomi) for (const x of [xa + 0.35, xb - 0.35]) fe.add(new THREE.IcosahedronGeometry(0.24, 0), light, x, at(x) + 0.42, 0.12);   // pomi agli angoli
      if (S.croceCima) {
        fe.box(0.14, 1.6, 0.14, this.col.iron, x0, at(x0) + 0.1, 0.12);
        fe.box(0.8, 0.14, 0.14, this.col.iron, x0, at(x0) + 1.15, 0.12);
      }
      if (S.navata) {                                                             // tetto a capanna della navata dietro il frontone
        const tiles = new THREE.Color(PALETTE.roofTiles[1]), L = S.navata, h = S.frontone.h;
        for (const s of [-1, 1]) {
          const P = [[s * (w / 2 + 0.1), top - 0.05, 0], [0, top + h - 0.25, 0], [0, top + h - 0.25, -L], [s * (w / 2 + 0.1), top - 0.05, -L]];
          const Wp = ([x, yy, z]) => [M[0] + t[0] * x + n[0] * z, yy, -(M[1] + t[1] * x + n[1] * z)];
          etb.quad(Wp(P[0]), Wp(P[1]), Wp(P[2]), Wp(P[3]), tiles, null, [0, 1, 0]);
        }
      }
    }
    // lesene, fino alla cornice inclinata o al cornicione
    const capY = (x) => (S.cornicione ? y + S.cornicione.y : at(x) - 0.15);
    const pier = wall.clone().lerp(this.col.bone, 0.22);
    for (const [x, lw, ped = 0] of S.lesene ?? []) {
      f.box(lw, capY(x) - y + 0.3, 0.13, pier, x, y - 0.3, 0.16);
      f.box(lw + 0.16, 0.3, 0.24, light, x, capY(x) - 0.3, 0.21);               // capitello
      if (ped) {                                                                  // piedistallo con la cimasa
        f.box(lw + 0.3, ped + 0.3, 0.3, pier, x, y - 0.3, 0.2);
        f.box(lw + 0.42, 0.18, 0.38, light, x, y + ped, 0.22);
      }
    }
    if (S.cornicione) {                                                           // cornicione con l'ombra, dadi e pinnacoli
      const cy = y + S.cornicione.y;
      f.box(w + 0.1, 0.18, 0.26, light, 0, cy - 0.18, 0.2);
      f.box(w + 0.34, 0.4, 0.46, light, 0, cy, 0.24);
      for (const x of S.cornicione.dadi ?? []) f.box(0.62, 0.55, 0.5, wall, x, cy + 0.4, 0.2);
      for (const x of S.cornicione.pinnacoli ?? []) this._pinnacolo(fe, x, cy + 0.4, 0.2, light);
    }
    for (const [x, pw, ph, sg] of S.porte ?? []) {                                // porte laterali con la cornice e i gradini
      const p0 = y + sg;
      this._portale(f, { w: pw, h: ph, tipo: 'cornice', legno: S.portale?.legno }, p0, light, x);
      if (sg > 0.05) this._gradini(f, { n: Math.max(1, Math.round(sg / 0.17)), w: pw + 1.0, fondo: 0.35 + 0.3 * Math.round(sg / 0.17) }, y, p0, light, x);
    }
    if (S.rosone) this._rosone(f, S.rosone[0], y + S.rosone[1], S.rosone[2], S.rosone[3], light);
    if (S.secondo) this._secondo(f, fe, S.secondo, top, y, wall, light, pier);
    for (const [x, wy, ww, wh] of S.attico?.finestre ?? []) this._finestra(f, x, y + wy, ww, wh, light, false);
    for (const fy of S.fasce ?? []) {                                               // fasce marcapiano e fregi
      const [yy, hh] = Array.isArray(fy) ? fy : [fy, 0.22];
      f.box(w - 0.1, hh, 0.2, light, 0, y + yy, 0.1);
    }
    for (const [fy, fw, fh, step, x0, x1, skip = []] of S.filari ?? []) {          // file regolari di finestre
      for (let x = x0; x <= x1 + 0.01; x += step) if (!skip.some((k) => Math.abs(k - x) < step / 2)) this._finestra(f, x, y + fy, fw, fh, light, false, false, true);
    }
    for (const [x, z, h] of S.croci ?? []) this._croce(f, x, y, z, h, light);
    if (S.recinto) this._recinto(f, M, n, w, S.recinto, light);
    if (S.arcate) this._arcate(f, S.arcate, w, y, wall, light);
    if (S.portale) this._portale(f, S.portale, s0, light, S.portale.x ?? 0);
    for (const [x, oy, r, rings, grate, sy, full] of S.oculi ?? []) this._oculo(f, x, y + oy, r, rings, grate, light, sy, full);
    for (const [x, wy, ww, wh, kind] of S.finestre ?? []) this._finestra(f, x, y + wy, ww, wh, light, kind === 'grata', kind === 'lamelle');
    if (S.stemma) this._stemma(f, S.stemma[0], y + S.stemma[1], light);
    if (S.gradini) this._gradini(f, S.gradini, y, s0, light, S.gradini.x ?? 0);
    for (const [x0, x1, z] of S.ringhiera ?? []) this._ringhiera(f, M, n, x0, x1, z);
    if (S.pluviale) {
      const copper = new THREE.Color('#8b5a3c');
      f.box(0.13, at(S.pluviale) - y - 0.2, 0.13, copper, S.pluviale, y, 0.2);
      f.box(0.3, 0.3, 0.3, copper, S.pluviale, at(S.pluviale) - 0.55, 0.22);
    }
    if (S.vela && !S.speciale) this._vela(fe, S.vela, at(S.vela.x), light);
    if (S.speciale) this['_' + S.speciale](f, fe, S, { M, n, t, w, y, top, wall, light, pier });
    this.keepOut.push({ M, n, half: w / 2 + 0.3, top: Math.max(top + (roof?.rise ?? 0), y + (S.secondo?.y1 ?? 0)) + 1 });
  },

  /**
   * SANT'AGOSTINO, il resto della facciata (Street View, ottobre 2025): fregio, portale col frontone spezzato, finestra,
   * porte piccole, nicchie e targhe; lo schermo del secondo ordine col finto oculo, le volute, i vasi e il frontone; il
   * campanile sopra l'angolo del convento.
   */
  _agostino(f, fe, S, { w, y, wall, light, pier }) {
    const shade = wall.clone().multiplyScalar(0.9), wood = new THREE.Color('#6f604a'), inner = new THREE.Color('#8a5632');
    const glass = new THREE.Color('#3a4248'), iron = this.col.iron, hole = new THREE.Color('#2a2620');
    const prism = (pts, d, color, z) => fe.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: d, bevelEnabled: false }), color, 0, y, z);
    // fregio: formelle quadre e rosette alternate sotto un architrave sottile, uguale in basso e in alto
    const fregio = (x0, x1, yy) => {
      f.box(x1 - x0, 0.12, 0.2, light, (x0 + x1) / 2, y + yy - 0.12, 0.1);
      const N = Math.round((x1 - x0) / 0.74);
      for (let k = 0; k < N; k++) {
        const x = x0 + (k + 0.5) * (x1 - x0) / N;
        if (k % 2) f.add(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 8).rotateX(Math.PI / 2), shade, x, y + yy + 0.45, 0.1);
        else f.box(0.44, 0.5, 0.1, shade, x, y + yy + 0.2, 0.1);
      }
    };
    fregio(-w / 2 + 0.1, w / 2 - 0.1, 11.45);
    for (const x of [-8.8, -4.55, 4.55, 8.8]) f.box(1.5, 0.36, 0.3, light, x, y + 11.0, 0.17);     // capitelli
    for (const [x0, x1] of [[-w / 2, -2.2], [2.2, w / 2]]) f.box(x1 - x0, 0.14, 0.18, light, (x0 + x1) / 2, y + 2.5, 0.1);   // marcapiano basso

    // portale: portone alto a due ante con la porticina aperta, stipiti, mensole, frontone spezzato e arco cieco
    f.box(2.12, 4.1, 0.1, wood, 0, y, 0.07);
    f.box(0.05, 4.0, 0.03, hole, 0, y + 0.05, 0.13);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) f.box(0.8, 0.8, 0.04, wood.clone().multiplyScalar(1.14), s * 0.52, y + 0.15 + k * 0.99, 0.13);
    f.box(1.05, 2.05, 0.05, inner, 0, y, 0.16);
    f.box(0.05, 2.0, 0.02, hole, 0, y, 0.2);
    for (const s of [-1, 1]) {
      f.box(0.3, 4.35, 0.2, light, s * 1.22, y, 0.1);
      f.box(0.34, 4.9, 0.1, pier, s * 1.62, y, 0.08);
      f.box(0.34, 0.65, 0.34, light, s * 1.62, y + 4.2, 0.2);                       // mensole
      f.box(1.55, 0.2, 0.38, light, s * 1.45, y + 5.4, 0.19, s * -0.55);             // le due falde del frontone spezzato
    }
    f.box(3.9, 0.34, 0.34, light, 0, y + 4.8, 0.17);
    f.box(2.7, 0.2, 0.16, light, 0, y + 4.35, 0.09);
    f.add(new THREE.TorusGeometry(2.05, 0.07, 3, 14, Math.PI * 0.62).rotateZ(Math.PI * 0.19), light, 0, y + 4.95, 0.08);

    // finestra del primo ordine con la cornice e il timpanetto curvo
    f.box(2.48, 2.42, 0.06, glass, 0, y + 7.65, 0.08);
    f.box(0.05, 2.42, 0.02, hole, 0, y + 7.65, 0.12);
    for (const s of [-1, 1]) f.box(0.27, 2.9, 0.18, light, s * 1.37, y + 7.4, 0.1);
    f.box(3.1, 0.26, 0.22, light, 0, y + 7.2, 0.12);
    f.box(3.1, 0.26, 0.22, light, 0, y + 10.1, 0.12);
    f.add(new THREE.TorusGeometry(2.4, 0.08, 3, 12, Math.PI * 0.43).rotateZ(Math.PI * 0.285), light, 0, y + 8.6, 0.12);

    for (const x of [-6.65, 6.65]) {                                               // porte piccole
      f.box(1.05, 2.15, 0.08, wood, x, y, 0.07);
      for (const s of [-1, 1]) f.box(0.17, 2.3, 0.14, light, x + s * 0.61, y, 0.09);
      f.box(1.45, 0.2, 0.16, light, x, y + 2.15, 0.1);
    }
    const nicchia = shade.clone().multiplyScalar(0.93);
    for (const x of [-6.85, 6.85]) {                                              // nicchie ad arco fra due targhe
      f.box(0.98, 1.75, 0.04, nicchia, x, y + 5.45, 0.08);
      f.add(new THREE.CircleGeometry(0.49, 8, 0, Math.PI), nicchia, x, y + 7.2, 0.1);
      for (const s of [-1, 1]) f.box(0.1, 1.75, 0.12, light, x + s * 0.54, y + 5.45, 0.09);
      f.add(new THREE.TorusGeometry(0.54, 0.06, 3, 8, Math.PI), light, x, y + 7.2, 0.12);
      f.box(1.3, 0.12, 0.2, light, x, y + 5.33, 0.11);
      for (const py of [3.65, 8.35]) {
        f.box(1.12, 1.3, 0.08, light, x, y + py, 0.08);
        f.box(0.8, 0.98, 0.04, shade, x, y + py + 0.16, 0.13);
      }
    }

    // secondo ordine: lo schermo di pietra davanti al tetto, con le volute concave (si vede anche da lontano)
    prism([[-5.4, 12.8], [5.4, 12.8], [5.4, 20.4], [-5.4, 20.4]], 0.62, wall, -0.55);
    for (const s of [-1, 1]) {
      const v = new THREE.Shape();
      v.moveTo(s * 5.35, 12.8); v.lineTo(s * 8.45, 12.8); v.lineTo(s * 8.45, 13.15);
      v.quadraticCurveTo(s * 5.4, 13.6, s * 5.4, 18.6); v.lineTo(s * 5.35, 18.6); v.closePath();
      fe.add(new THREE.ExtrudeGeometry(v, { depth: 0.5, bevelEnabled: false, curveSegments: 7 }), wall, 0, y, -0.45);
      f.add(new THREE.TorusGeometry(0.26, 0.09, 3, 8), light, s * 5.62, y + 18.55, 0.1);
      f.add(new THREE.TorusGeometry(0.3, 0.1, 3, 8), light, s * 8.1, y + 13.45, 0.1);
      f.box(1.25, 6.8, 0.14, pier, s * 4.6, y + 12.85, 0.14);                       // lesene del secondo ordine
      f.box(1.45, 0.3, 0.26, light, s * 4.6, y + 19.35, 0.18);
      // vasi di pietra sui piedistalli alle estremità
      fe.box(1.05, 1.5, 0.8, wall, s * 8.9, y + 12.85, -0.2);
      fe.box(1.3, 0.2, 1.0, light, s * 8.9, y + 14.3, -0.2);
      const P = [[0, 0], [0.3, 0], [0.18, 0.28], [0.2, 0.45], [0.48, 0.95], [0.4, 1.35], [0.16, 1.5], [0.26, 1.68], [0, 1.95]];
      fe.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 6), light, s * 8.9, y + 14.5, -0.2);
    }
    // finto oculo ovale con la cornice
    f.add(new THREE.CircleGeometry(1.0, 16).scale(1.0, 0.8, 1), shade, 0, y + 14.1, 0.09);
    f.add(new THREE.TorusGeometry(1.1, 0.12, 4, 18).scale(1.0, 0.82, 1), light, 0, y + 14.1, 0.1);
    fregio(-5.3, 5.3, 19.6);
    fe.box(11.5, 0.2, 0.9, light, 0, y + 20.4, -0.2);
    fe.box(11.9, 0.28, 1.05, light, 0, y + 20.58, -0.2);
    // frontone triangolare con le cornici, l'ovale, i pinnacoli, la croce e il galletto segnavento
    prism([[-5.75, 20.85], [5.75, 20.85], [0, 23.95]], 0.55, wall, -0.5);
    for (const s of [-1, 1]) {
      fe.box(Math.hypot(5.9, 3.15), 0.3, 0.8, light, s * 2.95, y + 22.3, -0.2, -s * Math.atan2(3.15, 5.9));
      this._pinnacolo(fe, s * 5.6, y + 21.05, -0.2, light);
    }
    f.add(new THREE.TorusGeometry(0.46, 0.07, 3, 12).scale(1.2, 0.8, 1), light, 0, y + 21.95, 0.1);
    fe.box(0.5, 0.45, 0.4, light, 0, y + 23.95, -0.2);
    fe.box(0.09, 1.7, 0.09, iron, 0, y + 24.4, -0.2);
    fe.box(0.85, 0.09, 0.09, iron, 0, y + 25.3, -0.2);
    fe.box(0.5, 0.26, 0.05, iron, -0.05, y + 25.75, -0.2, 0.25);

    // campanile sopra l'angolo del convento: fusto, cella aperta sulle quattro facce, cornicione, cupolino, palla e croce
    const cx = -10.85, cz = -1.45, L = 2.8, o = 1.2, p = (L - o) / 2, bell = new THREE.Color('#5d5140');
    fe.box(L, 1.8, L, wall, cx, y + 12.0, cz);
    fe.box(L + 0.2, 0.2, L + 0.2, light, cx, y + 13.65, cz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fe.box(p, 3.4, p, wall, cx + sx * (L - p) / 2, y + 13.8, cz + sz * (L - p) / 2);
    fe.box(L, 1.1, L, wall, cx, y + 17.2, cz);
    for (const s of [-1, 1]) {                                                     // archi, balaustre e lesene sulle facce
      fe.add(new THREE.TorusGeometry(o / 2 + 0.06, 0.1, 3, 8, Math.PI), light, cx, y + 16.7, cz + s * (L / 2));
      fe.add(new THREE.TorusGeometry(o / 2 + 0.06, 0.1, 3, 8, Math.PI).rotateY(Math.PI / 2), light, cx + s * (L / 2), y + 16.7, cz);
      for (const [dx, dz, rw, rd] of [[0, s * (L / 2 - 0.08), o, 0.12], [s * (L / 2 - 0.08), 0, 0.12, o]]) {
        fe.box(rw, 0.14, rd, light, cx + dx, y + 14.85, cz + dz);
        for (const k of [-0.34, 0, 0.34]) f.box(0.13, 1.05, 0.13, light, cx + dx + (rw > rd ? k : 0), y + 13.8, cz + dz + (rd > rw ? k : 0));
      }
      for (const sx of [-1, 1]) fe.box(0.26, 4.4, 0.16, pier, cx + sx * (L / 2 - 0.2), y + 13.8, cz + s * (L / 2 + 0.02));
    }
    fe.add(new THREE.CylinderGeometry(0.22, 0.42, 0.65, 8), bell, cx, y + 16.2, cz + L / 2 - 0.45);
    fe.box(o, 0.12, 0.12, iron, cx, y + 16.55, cz + L / 2 - 0.45);
    fe.box(L + 0.4, 0.22, L + 0.4, light, cx, y + 18.05, cz);
    fe.box(L + 0.65, 0.22, L + 0.65, light, cx, y + 18.27, cz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this._pinnacolo(fe, cx + sx * (L / 2), y + 18.49, cz + sz * (L / 2), light);
    const dome = [[1.65, 0], [1.6, 0.35], [1.05, 0.6], [0.9, 1.15], [0.45, 1.65], [0.3, 1.95], [0, 2.05]];
    fe.add(new THREE.LatheGeometry(dome.map(([a, b]) => new THREE.Vector2(a, b)), 4).rotateY(Math.PI / 4), light, cx, y + 18.49, cz);
    fe.add(new THREE.IcosahedronGeometry(0.28, 0), light, cx, y + 20.75, cz);
    fe.box(0.08, 1.2, 0.08, iron, cx, y + 20.95, cz);
    fe.box(0.6, 0.08, 0.08, iron, cx, y + 21.65, cz);
  },

  /** Croce di pietra su un piedistallo a gradoni, davanti alla facciata (z metri dal muro). */
  _croce(f, x, y, z, h, light) {
    f.box(1.0, 0.35, 1.0, light, x, y - 0.1, z);
    f.box(0.62, 0.7, 0.62, light, x, y + 0.25, z);
    f.box(0.18, h, 0.18, light, x, y + 0.95, z);
    f.box(0.95, 0.18, 0.18, light, x, y + 0.95 + h * 0.7, z);
  },

  /** Muretto con la cancellata lungo la via, a z metri dalla facciata, col varco del cancello davanti al portale. */
  _recinto(f, M, n, w, R, light) {
    const t = [-n[1], n[0]], iron = new THREE.Color(R.colore), gx = R.varcoX ?? 0;
    for (let x = -w / 2 - 0.5; x < w / 2 + 0.5 - 0.01; x += 1.2) {
      const xm = x + 0.6;
      if (Math.abs(xm - gx) < R.varco) continue;
      const p = [M[0] + t[0] * xm + n[0] * R.z, M[1] + t[1] * xm + n[1] * R.z];
      if (!this.free(p[0], p[1], 0.45)) continue;
      const yy = Terrain.heightAt(p[0], p[1]);
      f.box(1.22, R.muro + 0.3, 0.32, light, xm, yy - 0.3, R.z);                 // muretto
      f.box(1.22, 0.06, 0.06, iron, xm, yy + R.muro + 0.95, R.z);               // corrimano
      for (const dx of [-0.3, 0.3]) f.box(0.04, 0.95, 0.04, iron, xm + dx, yy + R.muro, R.z);
    }
  },

  /**
   * MADONNA DELLE GRAZIE, il resto della facciata (foto su Commons, Street View): le tre torri a bugnato coi merli e gli
   * stemmi; sopra la cornice il coronamento coi fianchi inclinati, la grande aquila ad ali spiegate col rosone nel petto,
   * la cornice in cima con la mitra, gli scudi e i pinnacoli; il campanile dietro a sinistra.
   */
  _grazie(f, fe, S, { M, n, t, w, y, top, wall, light }) {
    const etb = Tiles.builderAt(M[0], M[1], 'edifici'), eagle = new THREE.Color('#b2a285');
    // torri a bugnato in rilievo coi merli: davanti lo shader disegna i conci (strato degli edifici)
    const W = (x, yy, z) => [M[0] + t[0] * x + n[0] * z, yy, -(M[1] + t[1] * x + n[1] * z)], out = [n[0], 0, -n[1]];
    for (const [x, tw, y0, y1] of [[0, 4.4, 5.3, 10.6], [-6.1, 2.8, 5.8, 10.0], [6.1, 2.8, 5.8, 10.0]]) {
      const info = (xx) => [SURF.CONCI, xx, 0.5, 0.9];
      etb.quad(W(x - tw / 2, y + y0, 0.22), W(x + tw / 2, y + y0, 0.22), W(x + tw / 2, y + y1, 0.22), W(x - tw / 2, y + y1, 0.22), wall,
        [...info(x - tw / 2), ...info(x + tw / 2), ...info(x + tw / 2), ...info(x - tw / 2)], out);
      for (const s of [-1, 1]) fe.box(0.02, y1 - y0, 0.18, wall, x + s * (tw / 2 - 0.01), y + y0, 0.13);
      fe.box(tw, 0.02, 0.18, wall, x, y + y0 - 0.02, 0.13);
      fe.box(tw + 0.2, 0.25, 0.3, light, x, y + y1, 0.15);
      for (let k = 0; k < Math.round(tw / 0.62); k++) f.box(0.36, 0.42, 0.3, light, x - tw / 2 + 0.31 + k * (tw - 0.3) / (Math.round(tw / 0.62) - 1 || 1), y + y1 + 0.25, 0.15);
      this._stemma(f, x, y + (y0 + y1) / 2 - 0.3, light, x ? 1.4 : 2.0);
    }
    // coronamento: fianchi inclinati dalla cornice (top) alla cornice in cima, con le volute in basso
    const yc = y + 19.4, hw = 5.6;
    this._skin([[-w / 2, top], [w / 2, top], [hw, yc], [-hw, yc]]);
    for (const s of [-1, 1]) {
      const L = Math.hypot(w / 2 - hw, yc - top), ang = Math.atan2(yc - top, -s * (w / 2 - hw));
      fe.box(L + 0.3, 0.32, 0.4, light, s * (w / 2 + hw) / 2, (top + yc) / 2 - 0.16, 0.12, ang);
      fe.add(new THREE.TorusGeometry(0.42, 0.14, 4, 8), light, s * (w / 2 - 0.45), top + 0.55, 0.2);
      this._pinnacolo(fe, s * (w / 2 - 0.3), top + 0.05, 0.2, light);
    }
    fe.box(2 * hw + 0.6, 0.45, 0.5, light, 0, yc, 0.15);                         // cornice in cima
    // aquila: ali spiegate (rilievo), petto attorno al rosone, collo e testa col becco verso sinistra
    const yr = y + 15.0;
    for (const s of [-1, 1]) {
      const P = [[0.9, 1.5], [2.4, 2.9], [4.4, 3.2], [6.2, 2.4], [7.3, -1.7], [6.5, -1.25], [5.9, -1.75], [5.1, -1.2], [4.4, -1.55], [3.6, -0.95], [2.8, -1.2], [1.8, -0.5], [1.2, -0.2]];
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(P.map(([a, b]) => new THREE.Vector2(s * a, b))), { depth: 0.16, bevelEnabled: false });
      f.add(g, eagle, 0, yr, 0.07);
      for (const k of [2.2, 3.4, 4.6, 5.8]) f.box(0.07, 2.4, 0.05, eagle.clone().multiplyScalar(0.86), s * k, yr - 1.0, 0.25, s * 0.35);   // penne
    }
    const body = new THREE.Shape(); body.absellipse(0, 0, 2.0, 2.3, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, 1.6, 0, Math.PI * 2, true); body.holes.push(hole);
    f.add(new THREE.ExtrudeGeometry(body, { depth: 0.16, bevelEnabled: false, curveSegments: 12 }), eagle, 0, yr, 0.07);
    const head = new THREE.Shape([[-0.55, 1.9], [0.55, 1.9], [0.5, 3.3], [0.2, 3.9], [-0.35, 3.95], [-1.1, 3.55], [-0.45, 3.4], [-0.45, 2.6]].map(([a, b]) => new THREE.Vector2(a, b)));
    f.add(new THREE.ExtrudeGeometry(head, { depth: 0.3, bevelEnabled: false }), eagle, 0, yr, 0.07);
    this._rosone(f, 0, yr, 1.25, 16, light);
    f.box(1.3, 0.35, 0.4, light, 0, yr + 4.2, 0.15);                              // baldacchino sopra la testa
    // mitra al centro, scudi e pinnacoli sulla cornice in cima
    const mitre = new THREE.Shape([[-0.6, 0], [0.6, 0], [0.62, 1.0], [0, 1.7], [-0.62, 1.0]].map(([a, b]) => new THREE.Vector2(a, b)));
    fe.add(new THREE.ExtrudeGeometry(mitre, { depth: 0.5, bevelEnabled: false }), light, 0, yc + 0.45, -0.1);
    for (const s of [-1, 1]) {
      this._stemma(fe, s * 2.7, yc + 0.5, light, 1.8);
      this._pinnacolo(fe, s * (hw - 0.1), yc + 0.45, 0.15, light);
      fe.box(1.6, 0.3, 0.45, light, s * (hw - 1.3), yc + 0.75, 0.15, s * 0.42);   // timpani spezzati agli angoli
    }
    // campanile dietro a sinistra: fusto, balaustra, cella con gli archi, cornice, cupolino e croce (strato degli edifici)
    const cx = -w / 2 + 1.7, cz = -3.4, L = 3.0, y0 = top - 0.3, c1 = y + 16.4, c2 = y + 19.8;
    fe.box(L, c1 - y0, L, wall, cx, y0, cz);
    fe.box(L + 0.3, 0.3, L + 0.3, light, cx, c1, cz);
    for (const s of [-1, 1]) fe.box(0.55, c2 - c1 - 0.3, L, wall, cx + s * (L / 2 - 0.27), c1 + 0.3, cz);   // pilastri della cella
    fe.box(L, 0.55, L, wall, cx, c2 - 0.55, cz);
    fe.add(new THREE.ConeGeometry(0.4, 0.7, 6), new THREE.Color('#6b5434'), cx, c1 + 1.6, cz);   // campana
    fe.box(L + 0.4, 0.35, L + 0.4, light, cx, c2, cz);
    for (const s of [-1, 1]) for (const r of [-1, 1]) this._pinnacolo(fe, cx + s * (L / 2), c2 + 0.35, cz + r * (L / 2), light);
    fe.add(new THREE.CylinderGeometry(0.8, 1.15, 1.4, 8), wall, cx, c2 + 1.05, cz);
    fe.add(new THREE.ConeGeometry(0.9, 1.0, 8), light, cx, c2 + 2.25, cz);
    fe.box(0.1, 1.5, 0.1, this.col.iron, cx, c2 + 2.6, cz);
    fe.box(0.7, 0.1, 0.1, this.col.iron, cx, c2 + 3.6, cz);
  },

  /** GESÙ BUON PASTORE: le lesene chiare e le finestre strette e alte tra l'una e l'altra (Street View). */
  _buonpastore(f, fe, S, { w, y, light }) {
    const n = 10, bay = (w - 1.0) / n, glass = new THREE.Color('#33373b');
    const pTop = S.soglia + S.portale.h + 0.5;
    for (let k = 0; k <= n; k++) {                                                // lesene (sopra il portale quella al centro)
      const x = -w / 2 + 0.5 + k * bay, y0 = Math.abs(x) < S.portale.w / 2 ? pTop : -0.3;
      f.box(0.6, S.cornicione.y - y0, 0.2, light, x, y + y0, 0.12);
    }
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + 0.5 + (k + 0.5) * bay;
      if (Math.abs(x) < S.portale.w / 2 + 0.3) { f.box(bay - 0.75, 3.4, 0.06, glass, x, y + 4.3, 0.08); continue; }   // sopra il portale
      f.box(bay - 0.8, 5.6, 0.06, glass, x, y + 2.0, 0.08);
      f.box(bay - 0.6, 0.12, 0.2, light, x, y + 1.88, 0.1);
    }
  },

  /** SANTI PIETRO E PAOLO: il grande tetto a otto falde (satellite) con la lanterna e la croce in cima. */
  _pietropaolo(f, fe, S, { top }) {
    const T = S.tenda, tb = Tiles.builderAt(T.c[0], T.c[1], 'edifici'), slate = new THREE.Color('#8b8e92'), y0 = top - 0.2;
    const prof = [[T.r, 0], [T.r * 0.52, T.h * 0.42], [T.r * 0.16, T.h * 0.86], [0, T.h]].map(([a, b]) => new THREE.Vector2(a, b));
    tb.addGeometry(new THREE.LatheGeometry(prof, 8).rotateY(Math.PI / 8).translate(T.c[0], y0, -T.c[1]), slate);
    tb.addGeometry(new THREE.CylinderGeometry(T.r + 0.05, T.r + 0.05, 0.6, 8, 1, true).rotateY(Math.PI / 8).translate(T.c[0], y0 + 0.1, -T.c[1]), new THREE.Color('#e4dac6'));
    const yt = y0 + T.h - 1.0, lan = new THREE.Color('#dcd6ca');
    tb.addGeometry(new THREE.CylinderGeometry(0.75, 0.9, 1.6, 8).translate(T.c[0], yt + 0.8, -T.c[1]), lan);
    tb.addGeometry(new THREE.ConeGeometry(0.85, 0.7, 8).translate(T.c[0], yt + 1.95, -T.c[1]), slate);
    tb.addGeometry(new THREE.BoxGeometry(0.12, 2.4, 0.12).translate(T.c[0], yt + 3.4, -T.c[1]), this.col.iron);
    tb.addGeometry(new THREE.BoxGeometry(1.1, 0.12, 0.12).translate(T.c[0], yt + 4.0, -T.c[1]), this.col.iron);
  },

  /** SPIRITO SANTO: la parete curva color ruggine a vela, alta verso nord-ovest, e l'alta croce sul palo (Street View, satellite). */
  _spiritosanto(f, fe, S, { y }) {
    const V = S.vela, [A, B, C] = V.arco, rust = new THREE.Color('#a4552f'), tb = Tiles.builderAt(B[0], B[1], 'edifici');
    const P = (u) => [(1 - u) * (1 - u) * A[0] + 2 * u * (1 - u) * B[0] + u * u * C[0], (1 - u) * (1 - u) * A[1] + 2 * u * (1 - u) * B[1] + u * u * C[1]];
    const H = (u) => (u < 0.5 ? lerp(V.h[0], V.h[1], u * 2) : lerp(V.h[1], V.h[2], u * 2 - 1));
    const N = 12, th = 0.35;
    for (let k = 0; k < N; k++) {
      const p = P(k / N), q = P((k + 1) / N), d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d), nn = [d[1] / l, -d[0] / l];
      const gp = Terrain.heightAt(...p) - 0.5, gq = Terrain.heightAt(...q) - 0.5, hp = y + H(k / N), hq = y + H((k + 1) / N);
      for (const s of [-1, 1]) {
        const a = [p[0] + nn[0] * th * s, p[1] + nn[1] * th * s], b = [q[0] + nn[0] * th * s, q[1] + nn[1] * th * s];
        tb.quad([a[0], gp, -a[1]], [b[0], gq, -b[1]], [b[0], hq, -b[1]], [a[0], hp, -a[1]], rust, null, [nn[0] * s, 0, -nn[1] * s]);
      }
      const a0 = [p[0] - nn[0] * th, p[1] - nn[1] * th], a1 = [p[0] + nn[0] * th, p[1] + nn[1] * th], b0 = [q[0] - nn[0] * th, q[1] - nn[1] * th], b1 = [q[0] + nn[0] * th, q[1] + nn[1] * th];
      tb.quad([a0[0], hp, -a0[1]], [a1[0], hp, -a1[1]], [b1[0], hq, -b1[1]], [b0[0], hq, -b0[1]], rust.clone().multiplyScalar(1.08), null, [0, 1, 0]);
      if (k === 0) tb.quad([a0[0], gp, -a0[1]], [a1[0], gp, -a1[1]], [a1[0], hp, -a1[1]], [a0[0], hp, -a0[1]], rust, null, [-d[0], 0, d[1]]);
      if (k === N - 1) tb.quad([b0[0], gq, -b0[1]], [b1[0], gq, -b1[1]], [b1[0], hq, -b1[1]], [b0[0], hq, -b0[1]], rust, null, [d[0], 0, -d[1]]);
    }
    const c = P(1), dir = [C[0] - B[0], C[1] - B[1]], l = Math.hypot(...dir), cx = c[0] + (dir[0] / l) * 2.2, cn = c[1] + (dir[1] / l) * 2.2, g = Terrain.heightAt(cx, cn);
    tb.addGeometry(new THREE.BoxGeometry(0.28, 22, 0.28).translate(cx, g + 11, -cn), this.col.iron);   // la croce sul palo
    tb.addGeometry(new THREE.BoxGeometry(2.6, 0.26, 0.26).translate(cx, g + 19.2, -cn), this.col.iron);
  },

  /** MATER ECCLESIAE E SAN MATTEO: il campanile quadrato bianco con la cella aperta e la croce, il tamburo curvo di conci. */
  _matteo(f, fe, S, { y, top, wall, light }) {
    const T = S.torre, tb = Tiles.builderAt(T.c[0], T.c[1], 'edifici'), white = new THREE.Color('#efede6'), L = T.lato, y0 = top - 0.3;
    const box = (sx, sy, sz, c, x, yy, z) => tb.addGeometry(new THREE.BoxGeometry(sx, sy, sz).translate(x, yy + sy / 2, -z), c);
    box(L, T.h - 2.4, L, white, T.c[0], y0, T.c[1]);
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(0.5, 1.9, 0.5, white, T.c[0] + dx * (L / 2 - 0.25), y0 + T.h - 2.4, T.c[1] + dz * (L / 2 - 0.25));
    box(L + 0.2, 0.5, L + 0.2, white, T.c[0], y0 + T.h - 0.5, T.c[1]);
    tb.addGeometry(new THREE.ConeGeometry(0.32, 0.6, 6).translate(T.c[0], y0 + T.h - 1.3, -T.c[1]), new THREE.Color('#6b5434'));
    box(0.12, 1.6, 0.12, this.col.iron, T.c[0], y0 + T.h, T.c[1]);
    box(0.8, 0.12, 0.12, this.col.iron, T.c[0], y0 + T.h + 1.0, T.c[1]);
    const D = S.tamburo, ring = new THREE.Color(S.muro);
    tb.addGeometry(new THREE.CylinderGeometry(D.r, D.r, D.h, 18, 1, true).translate(D.c[0], top + D.h / 2 - 0.1, -D.c[1]), ring);
    tb.addGeometry(new THREE.CylinderGeometry(D.r + 0.25, D.r + 0.25, 0.4, 18, 1, true).translate(D.c[0], top + D.h, -D.c[1]), light);
  },

  /** Pinnacolo di pietra a vaso (profilo ruotato) sulla cornice. */
  _pinnacolo(fe, x, y0, z, light) {
    const P = [[0, 0], [0.26, 0], [0.26, 0.12], [0.16, 0.2], [0.24, 0.48], [0.12, 0.72], [0.16, 0.8], [0, 0.95]];
    fe.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 4).rotateY(Math.PI / 4), light, x, y0, z);
  },

  /** Rosone leggero: ghiera di pietra (profilo ruotato), vetro scuro, raggi e mozzo. */
  _rosone(f, x, yy, r, rays, light) {
    const P = [[r + 0.42, 0.1], [r + 0.42, 0.3], [r + 0.16, 0.3], [r + 0.16, 0.2], [r, 0.2], [r, 0.08]];
    f.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 12).rotateX(Math.PI / 2), light, x, yy, 0);
    f.add(new THREE.CircleGeometry(r, 12), new THREE.Color('#2c3a4c'), x, yy, 0.085);
    for (let k = 0; k < rays / 2; k++) f.box(0.12, r * 2, 0.1, light, x, yy - r, 0.14, (k * Math.PI * 2) / rays);
    f.add(new THREE.CylinderGeometry(r * 0.26, r * 0.26, 0.2, 8).rotateX(Math.PI / 2), light, x, yy, 0.16);
  },

  /**
   * Secondo ordine di una facciata (sopra la cornice dei muri, `top`): il corpo centrale largo D.w fino a D.y1 con le
   * lesene e la cornice, la finestra ad arco, le volute ai lati, il frontone spezzato con la croce e i pinnacoli.
   * Il corpo, le volute e il frontone stanno nello strato degli edifici (la sagoma si vede anche da lontano).
   */
  _secondo(f, fe, D, top, y, wall, light, pier) {
    const y1 = y + D.y1, hw = D.w / 2, H = y1 - top;
    fe.box(D.w, H + 0.05, 0.5, wall, 0, top - 0.05, -0.15);                     // corpo
    for (const s of [-1, 1]) {
      f.box(0.55, H, 0.12, pier, s * (hw - 0.3), top, 0.16);                      // lesene
      const v = new THREE.Shape(), r = D.volute;                                  // voluta: curva concava e ricciolo in basso
      v.moveTo(0, 0); v.lineTo(s * r, 0); v.quadraticCurveTo(s * r * 0.15, r * 0.25, 0, H * 0.85); v.closePath();
      fe.add(new THREE.ExtrudeGeometry(v, { depth: 0.36, bevelEnabled: false, curveSegments: 6 }), wall, s * hw, top, -0.12);
      fe.add(new THREE.TorusGeometry(0.2, 0.08, 3, 7), light, s * (hw + r - 0.18), top + 0.24, 0.12);
    }
    fe.box(D.w + 0.5, 0.36, 0.5, light, 0, y1, 0.0);                              // cornice
    const [fw, fh, glass = '#2c3a4c'] = D.finestra, fy = top + Math.max(0.35, (H - fh - fw / 2) / 2), gc = new THREE.Color(glass);
    f.box(fw, fh, 0.06, gc, 0, fy, 0.18);                                         // finestra ad arco
    f.add(new THREE.CircleGeometry(fw / 2, 8, 0, Math.PI), gc, 0, fy + fh, 0.21);
    for (const s of [-1, 1]) f.box(0.2, fh, 0.14, light, s * (fw / 2 + 0.1), fy, 0.18);
    f.add(new THREE.TorusGeometry(fw / 2 + 0.1, 0.1, 3, 8, Math.PI), light, 0, fy + fh, 0.2);
    for (const s of [-1, 1]) fe.box(hw - 0.35, 0.3, 0.42, light, s * (hw / 2 + 0.17), y1 + 0.36, 0.0, -s * 0.38);   // frontone spezzato
    fe.box(0.9, 0.9, 0.45, wall, 0, y1 + 0.36, 0.0);                              // dado al centro, con la croce
    if (D.croce) {
      fe.box(0.09, 1.5, 0.09, this.col.iron, 0, y1 + 1.26, 0.0);
      fe.box(0.7, 0.09, 0.09, this.col.iron, 0, y1 + 2.2, 0.0);
    }
    if (D.pinnacoli) for (const s of [-1, 1]) this._pinnacolo(fe, s * (hw + 0.05), y1 + 0.36, 0.0, light);
  },

  /** Portale: portone di legno a due ante, stipiti e architrave; col cartiglio sotto il frontone curvo, o con la cornice. */
  _portale(f0, P, s0, light, x0 = 0) {
    const f = this._shift(f0, x0), wood = P.legno ? new THREE.Color(P.legno) : this.col.door, pw = P.w, ph = P.h, seam = wood.clone().multiplyScalar(0.6);
    f.box(pw, ph, 0.1, wood, 0, s0, 0.06);
    f.box(0.05, ph - 0.05, 0.04, seam, 0, s0, 0.12);                              // battuta tra le ante
    if (P.riquadri) {                                                             // riquadri in rilievo sulle ante
      const rows = Math.max(2, Math.round(ph / 0.8)), panel = wood.clone().multiplyScalar(1.12);
      for (const s of [-1, 1]) for (let k = 0; k < rows; k++) f.box(pw / 2 - 0.22, ph / rows - 0.2, 0.04, panel, s * pw / 4, s0 + 0.1 + (k * (ph - 0.1)) / rows, 0.12);
    }
    for (const s of [-1, 1]) f.box(0.36, ph + 0.3, 0.2, light, s * (pw / 2 + 0.18), s0, 0.1);   // stipiti
    if (P.tipo === 'timpano') {
      // lesene, trabeazione con la targa e timpano triangolare con la lunetta dipinta (Madonna delle Grazie)
      for (const s of [-1, 1]) f.box(0.5, ph + 0.5, 0.26, light, s * (pw / 2 + 0.45), s0 - 0.2, 0.13);
      f.box(pw + 1.7, 0.75, 0.3, light, 0, s0 + ph + 0.3, 0.15);
      f.box(pw + 0.6, 0.45, 0.06, light.clone().multiplyScalar(1.05), 0, s0 + ph + 0.45, 0.32);   // targa
      const tri = new THREE.Shape([new THREE.Vector2(-pw / 2 - 0.9, 0), new THREE.Vector2(pw / 2 + 0.9, 0), new THREE.Vector2(0, 1.25)]);
      tri.holes.push(new THREE.Path([new THREE.Vector2(-pw / 2 - 0.45, 0.18), new THREE.Vector2(0, 0.98), new THREE.Vector2(pw / 2 + 0.45, 0.18)]));
      f.add(new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false }), light, 0, s0 + ph + 1.05, 0.02);
      f.add(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-pw / 2 - 0.45, 0.18), new THREE.Vector2(pw / 2 + 0.45, 0.18), new THREE.Vector2(0, 0.98)])),
        new THREE.Color(P.lunetta ?? '#c98f86'), 0, s0 + ph + 1.05, 0.12);
    } else if (P.tipo === 'vetro') {
      // portale vetrato moderno: telaio scuro coi montanti e la fascia sopra
      const frame = new THREE.Color('#3b3d40');
      for (const s of [-1, 1]) f.box(0.12, ph, 0.16, frame, s * (pw / 2 + 0.06), s0, 0.12);
      for (const x of [-pw / 4, pw / 4]) f.box(0.06, ph, 0.14, frame, x, s0, 0.12);
      f.box(pw + 0.24, 0.16, 0.16, frame, 0, s0 + ph, 0.12);
      f.box(pw + 0.6, 0.24, 0.5, light, 0, s0 + ph + 0.25, 0.25);
    } else if (P.tipo === 'arco') {
      // portale ad arco: ghiera di pietra a tutto sesto sopra la porta, chiave e cornicetta
      const ring = new THREE.Shape();
      ring.absarc(0, 0, pw / 2 + 0.36, 0, Math.PI, false); ring.absarc(0, 0, pw / 2, Math.PI, 0, true);
      f.add(new THREE.ExtrudeGeometry(ring, { depth: 0.22, bevelEnabled: false, curveSegments: 7 }), light, 0, s0 + ph, 0.0);
      f.add(new THREE.CircleGeometry(pw / 2, 7, 0, Math.PI), wood.clone().multiplyScalar(0.8), 0, s0 + ph, 0.1);
      f.box(0.3, 0.42, 0.3, light, 0, s0 + ph + pw / 2 + 0.1, 0.15);
    } else if (P.tipo === 'spezzato') {
      // mensole in cima agli stipiti, trabeazione e timpano triangolare spezzato (due falde con il vuoto al centro)
      for (const s of [-1, 1]) f.box(0.34, 0.7, 0.32, light, s * (pw / 2 + 0.3), s0 + ph - 0.35, 0.16);
      f.box(pw + 1.2, 0.36, 0.3, light, 0, s0 + ph + 0.3, 0.15);
      for (const s of [-1, 1]) f.box(pw / 2 + 0.25, 0.26, 0.34, light, s * (pw / 4 + 0.42), s0 + ph + 0.86, 0.17, -s * 0.42);
    } else if (P.tipo === 'cartiglio') {
      // mensole con le volute in cima agli stipiti, trabeazione spezzata, frontone curvo con il cartiglio barocco
      for (const s of [-1, 1]) f.box(0.36, 0.8, 0.34, light, s * (pw / 2 + 0.3), s0 + ph - 0.5, 0.17);
      f.box(pw + 1.3, 0.38, 0.32, light, 0, s0 + ph + 0.3, 0.16);
      const c = pw + 1.1, sag = 0.85, R = (c * c / 4 + sag * sag) / (2 * sag), a = Math.asin(c / 2 / R);
      const arc = new THREE.Shape();
      arc.absarc(0, 0, R, Math.PI / 2 - a, Math.PI / 2 + a, false);
      arc.absarc(0, 0, R - 0.26, Math.PI / 2 + a, Math.PI / 2 - a, true);
      f.add(new THREE.ExtrudeGeometry(arc, { depth: 0.3, bevelEnabled: false, curveSegments: 8 }), light, 0, s0 + ph + 0.68 - (R - sag), 0);
      const sh = new THREE.Shape();
      sh.moveTo(-0.42, 0); sh.quadraticCurveTo(-0.56, 0.42, -0.2, 0.6); sh.quadraticCurveTo(0, 0.74, 0.2, 0.6);
      sh.quadraticCurveTo(0.56, 0.42, 0.42, 0); sh.quadraticCurveTo(0, -0.14, -0.42, 0);
      f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 3 }), light, 0, s0 + ph + 0.74, 0.06);
      for (const s of [-1, 1]) f.add(new THREE.TorusGeometry(0.16, 0.06, 3, 6, Math.PI * 1.4).rotateZ(s > 0 ? -0.6 : Math.PI - 0.8), light, s * 0.68, s0 + ph + 0.98, 0.12);
    } else {
      f.box(pw + 0.9, 0.3, 0.26, light, 0, s0 + ph, 0.13);                       // architrave con la cornice
      f.box(pw + 1.2, 0.16, 0.36, light, 0, s0 + ph + 0.3, 0.18);
    }
  },

  /** Oculo: strombatura a anelli (profilo ruotato), vetro scuro e, se c'è, la grata di ferro. */
  _oculo(f, x, yy, r, rings, grate, light, sy = 1, full = false) {
    const R0 = r + 0.15 * rings, P = [[R0 + 0.06, 0.1]];
    let z = 0.1;
    for (let k = 0; k < rings; k++) {
      const R = R0 - 0.15 * k;
      z = 0.17 + 0.07 * (rings - 1 - k);
      P.push([R, z], [R - 0.15, z]);
    }
    P.push([r, 0.08]);
    const seg = rings > 1 ? 12 : r < 0.35 ? 8 : 10;
    f.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateX(Math.PI / 2).scale(1, sy, 1), light, x, yy, 0);
    f.add(new THREE.CircleGeometry(r, seg).scale(1, sy, 1), full ? light : grate ? new THREE.Color('#22272c') : new THREE.Color('#2c3c50'), x, yy, full ? 0.14 : 0.085);
    if (!grate) return;
    for (const d of [-0.34, 0.34]) {
      const L = 2 * Math.sqrt(r * r - (d * r) ** 2);
      f.box(0.05, L, 0.04, this.col.iron, x + d * r, yy - L / 2, 0.11);
      f.box(L, 0.05, 0.04, this.col.iron, x, yy + d * r - 0.025, 0.11);
    }
  },

  /** Finestra rettangolare: vetro scuro, cornice di pietra col davanzale e, se c'è, la grata di ferro. */
  _finestra(f, x, y0, w, h, light, grate, louver = false, plain = false) {
    f.box(w, h, 0.06, new THREE.Color('#2a2c30'), x, y0, 0.08);
    if (plain) {                                                                  // finestra di una fila lunga: vetro, architrave e davanzale
      f.box(w + 0.3, 0.18, 0.18, light, x, y0 + h, 0.09);
      f.box(w + 0.36, 0.14, 0.24, light, x, y0 - 0.14, 0.12);
      return;
    }
    if (louver) for (let k = 1; k < h / 0.22; k++) f.box(w, 0.05, 0.08, new THREE.Color('#8a8a86'), x, y0 + k * 0.22, 0.11, -0.3);
    f.box(w + 0.44, 0.2, 0.2, light, x, y0 + h, 0.1);
    f.box(w + 0.5, 0.16, 0.26, light, x, y0 - 0.16, 0.13);
    for (const s of [-1, 1]) f.box(0.22, h, 0.18, light, x + s * (w / 2 + 0.11), y0, 0.09);
    if (!grate) return;
    for (let k = 1; k < 4; k++) f.box(0.04, h, 0.04, this.col.iron, x - w / 2 + (k * w) / 4, y0, 0.12);
    f.box(w, 0.04, 0.04, this.col.iron, x, y0 + h / 2, 0.12);
  },

  /** Stemma di pietra: scudo a punta con la corona. */
  _stemma(f, x, y0, light, k = 1) {
    const sh = new THREE.Shape();
    sh.moveTo(-0.22 * k, 0.5 * k); sh.lineTo(0.22 * k, 0.5 * k); sh.lineTo(0.22 * k, 0.18 * k); sh.quadraticCurveTo(0.22 * k, 0, 0, -0.06 * k);
    sh.quadraticCurveTo(-0.22 * k, 0, -0.22 * k, 0.18 * k); sh.closePath();
    f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false, curveSegments: 3 }), light, x, y0, 0.06 + 0.1 * (k - 1));
    f.box(0.36 * k, 0.12 * k, 0.12, light, x, y0 + 0.52 * k, 0.1 + 0.1 * (k - 1));
  },

  /** Lo stesso sistema della facciata spostato di x0 lungo il muro. */
  _shift(f, x0) {
    return x0 ? { box: (w, h, d, c, x, ...r) => f.box(w, h, d, c, x + x0, ...r), add: (g, c, x = 0, ...r) => f.add(g, c, x + x0, ...r) } : f;
  },

  /** Gradini davanti alla porta, fino alla soglia, con il pianerottolo; con `balaustra` i parapetti e i pilastrini. */
  _gradini(f0, G, y, s0, light, x0 = 0) {
    const f = this._shift(f0, x0), rise = s0 - y, n = G.n, rh = rise / n, step = this.col.stone.clone().lerp(this.col.bone, 0.3);
    for (let k = 0; k < n; k++) {
      const d = G.fondo - k * 0.32;
      f.box(G.w, (k + 1) * rh + 0.35, d, step, 0, y - 0.35, d / 2 + 0.02);
    }
    if (!G.balaustra) return;
    for (const s of [-1, 1]) {
      f.box(0.3, rise + 0.9, G.fondo, light, s * (G.w / 2 + 0.15), y - 0.2, G.fondo / 2 + 0.02);
      f.box(0.42, rise + 1.2, 0.42, light, s * (G.w / 2 + 0.15), y - 0.2, G.fondo);
    }
  },

  /** Campanile a vela dietro la facciata: muro con le luci ad arco e le campane, cuspide e pomo. */
  _vela(fe, V, y0, light) {
    const H = V.h, sh = new THREE.Shape(), L = V.luci ?? 1, ow = Math.min(0.8, (V.w - 0.5) / L - 0.3);
    sh.moveTo(-V.w / 2, 0); sh.lineTo(V.w / 2, 0); sh.lineTo(V.w / 2, H); sh.lineTo(0, H + 0.9); sh.lineTo(-V.w / 2, H); sh.closePath();
    const bells = [];
    for (let k = 0; k < L; k++) {
      const cx = -V.w / 2 + ((k + 0.5) * V.w) / L, h0 = H - 2.1, h1 = H - 0.55 - ow / 2;
      const p = new THREE.Path();
      p.moveTo(cx - ow / 2, h0); p.lineTo(cx + ow / 2, h0); p.lineTo(cx + ow / 2, h1); p.absarc(cx, h1, ow / 2, 0, Math.PI, false); p.lineTo(cx - ow / 2, h0);
      sh.holes.push(p);
      bells.push([cx, h0 + 0.55]);
    }
    fe.add(new THREE.ExtrudeGeometry(sh, { depth: 0.55, bevelEnabled: false, curveSegments: 4 }), light, V.x, y0 - 0.6, V.z - 0.27);
    for (const [cx, by] of bells) fe.add(new THREE.ConeGeometry(0.26, 0.45, 6), new THREE.Color('#6b5434'), V.x + cx, y0 - 0.6 + by, V.z);
    if (!V.croce) { fe.add(new THREE.IcosahedronGeometry(0.2, 0), light, V.x, y0 - 0.6 + H + 1.05, V.z); return; }
    fe.box(0.08, 0.9, 0.08, this.col.iron, V.x, y0 - 0.6 + H + 0.8, V.z);
    fe.box(0.46, 0.08, 0.08, this.col.iron, V.x, y0 - 0.6 + H + 1.38, V.z);
  },

  /** Arcate cieche nella parte bassa della facciata: fondo un po' in ombra, ghiera ad arco e pilastrini tra le arcate. */
  _arcate(f, A, w, y, wall, light) {
    const n = A.n, bay = (w - 0.4) / n, r = A.w / 2, shade = wall.clone().multiplyScalar(0.88);
    for (let k = 0; k < n; k++) {
      const x = -w / 2 + 0.2 + (k + 0.5) * bay, yi = y + A.imposta;
      f.box(A.w, A.imposta, 0.02, shade, x, y, 0.07);                             // fondo dell'arcata
      const ring = new THREE.Shape();
      ring.absarc(0, 0, r + 0.16, 0, Math.PI, false); ring.absarc(0, 0, r, Math.PI, 0, true);
      f.add(new THREE.ExtrudeGeometry(ring, { depth: 0.16, bevelEnabled: false, curveSegments: 4 }), light, x, yi, 0.0);
      for (const s of [-1, 1]) f.box(0.16, A.imposta, 0.16, light, x + s * (r + 0.08), y, 0.08);   // pilastrini
    }
  },

  /** Ringhiera di ferro davanti alla facciata, da x0 a x1, a z metri dal muro: corrimano, traversa e sbarre; solo dove è libero. */
  _ringhiera(f, M, n, x0, x1, z) {
    const t = [-n[1], n[0]], at = (x) => [M[0] + t[0] * x + n[0] * z, M[1] + t[1] * x + n[1] * z], iron = this.col.iron;
    for (let x = x0; x < x1 - 0.01; x += 0.3) {
      const p = at(x + 0.15);
      if (!this.free(p[0], p[1], 0.5)) continue;
      const yy = Terrain.heightAt(p[0], p[1]);
      f.box(0.32, 0.05, 0.05, iron, x + 0.15, yy + 1.0, z);
      f.box(0.32, 0.04, 0.04, iron, x + 0.15, yy + 0.12, z);
      f.box(0.035, 1.0, 0.035, iron, x, yy, z);
    }
  },

  /**
   * SAN FRANCESCO, la facciata sul Larghetto (blocco D, Street View): rosone sopra il portale
   * maggiore, cornice marcapiano, due porte laterali con un oculo sopra ciascuna.
   */
  sanFrancescoFront(f, len) {
    const { light, door, hole } = this.col, y = f.ground;
    f.rose(0, y + 10.4, 1.75, 16, this.col, 0);
    f.box(len - 1, 0.3, 0.35, light, 0, y + 8.3, 0.12);
    if (len < 12) return;
    for (const s of [-1, 1]) {
      const x = s * (len / 2 - 3.2);
      f.box(1.3, 2.9, 0.1, door, x, y, 0.04);
      f.box(1.9, 0.35, 0.3, light, x, y + 2.9, 0.1);
      for (const k of [-1, 1]) f.box(0.3, 2.9, 0.26, light, x + k * 0.8, y, 0.08);
      f.add(new THREE.TorusGeometry(0.55, 0.13, 5, 12), light, x, y + 6.4, 0.12);
      f.add(new THREE.CylinderGeometry(0.54, 0.54, 0.08, 12).rotateX(Math.PI / 2), hole, x, y + 6.4, 0.04);
    }
    this.keepOut.push({ M: f.M, n: f.n, half: len / 2, top: y + 13 });
  },

  /**
   * CHIESA DEL PURGATORIO (1649), portale secondo FAI e Wikipedia: ai lati della
   * porta due pilastri fatti di tre torri sovrapposte, che si restringono salendo
   * e sono un po' rigonfie al centro (lo stemma dei Frangipane della Tolfa); i
   * pilastri poggiano sugli orsi degli Orsini. Sulla trabeazione un timpano
   * spezzato con due scheletri distesi; al centro lo stemma Orsini e, sotto, un
   * drappo di pietra con l'epigrafe della fondazione.
   */
  purgatorio(f) {
    const { light, stone, dark, door, hole, bone } = this.col, y = f.ground;
    const carved = new THREE.Color('#b39364');                              // orsi scolpiti nel tufo
    const H = 1;                                                           // altezza degli orsi (base dei pilastri)
    f.box(2.3, 4.5, 0.1, door, 0, y, 0.04);                                // porta
    f.box(5.4, 0.18, 1.3, stone, 0, y - 0.08, 0.6);                        // gradino
    f.box(2.9, 0.4, 0.3, light, 0, y + 4.5, 0.12);                         // architrave della porta
    for (const side of [-1, 1]) {
      const x = side * 1.9;
      // orso accovacciato che regge il pilastro, con il muso verso la piazza
      f.box(1.25, 0.95, 1.15, carved, x, y, 0.55);                         // corpo
      f.box(0.66, 0.58, 0.55, carved, x, y + 0.55, 1.3);                   // testa
      f.box(0.3, 0.24, 0.24, carved, x, y + 0.66, 1.66);                   // muso
      f.box(0.12, 0.1, 0.06, dark, x, y + 0.78, 1.79);                     // naso
      for (const ex of [-0.22, 0.22]) f.box(0.16, 0.16, 0.12, carved, x + ex, y + 1.13, 1.2);   // orecchie
      for (const px of [-0.38, 0.38]) f.box(0.3, 0.4, 0.34, carved, x + px, y, 1.25);           // zampe anteriori
      // tre torri sovrapposte, sempre più strette, rigonfie al centro e con la merlatura
      let yy = y + H;
      for (const [r, h] of [[0.5, 1.3], [0.43, 1.2], [0.36, 1.1]]) {
        const pts = [[0, 0], [r, 0], [r * 1.12, h * 0.5], [r * 0.94, h - 0.2], [r * 1.08, h - 0.2], [r * 1.08, h], [0, h]];
        f.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 8), light, x, yy, 0.55);
        yy += h;
      }
    }
    const top = y + H + 3.6;                                               // cima dei pilastri
    // trabeazione sui pilastri
    f.box(5.6, 0.3, 1.0, light, 0, top, 0.4);
    f.box(6, 0.35, 1.15, light, 0, top + 0.3, 0.45);
    // timpano spezzato: due falde inclinate con il vuoto al centro
    for (const side of [-1, 1]) f.box(1.9, 0.32, 0.8, light, side * 1.9, top + 0.85, 0.4, -side * 0.36);
    // due scheletri distesi sulle falde, con la testa verso il centro
    for (const side of [-1, 1]) {
      const parts = [
        [new THREE.IcosahedronGeometry(0.17, 0), 0.62, 0.17],             // teschio
        [new THREE.BoxGeometry(0.46, 0.22, 0.22), 0.25, 0.12],            // costole
        [new THREE.BoxGeometry(0.2, 0.16, 0.24), -0.05, 0.1],             // bacino
        [new THREE.BoxGeometry(0.62, 0.07, 0.07), -0.45, 0.08],           // gambe
        [new THREE.BoxGeometry(0.5, 0.06, 0.06), 0.2, 0.26],              // braccio piegato
      ];
      for (const [g, x, yy] of parts) {
        g.translate(-x * side, yy, 0);                                     // testa verso il centro
        g.rotateZ(-side * 0.36);
        f.add(g, bone, side * 1.85, top + 1.12, 0.5);
      }
    }
    // drappo di pietra con l'epigrafe, appeso sotto lo stemma
    f.box(1.35, 1.0, 0.16, light, 0, top + 0.7, 1.05);
    for (let k = 0; k < 3; k++) f.box(0.95, 0.05, 0.05, dark, 0, top + 0.95 + k * 0.22, 1.15);
    // stemma degli Orsini al centro, in alto, con le bande oblique
    const shield = new THREE.Shape();
    shield.moveTo(-0.5, 0.35); shield.lineTo(-0.5, 1.3); shield.lineTo(0.5, 1.3); shield.lineTo(0.5, 0.35); shield.quadraticCurveTo(0.5, 0, 0, -0.05); shield.quadraticCurveTo(-0.5, 0, -0.5, 0.35);
    f.add(new THREE.ExtrudeGeometry(shield, { depth: 0.2, bevelEnabled: false, curveSegments: 3 }), light, 0, top + 1.75, 0.75);
    for (const k of [-1, 1]) f.box(0.16, 1.1, 0.04, dark, k * 0.2, top + 2.0, 0.97, 0.6);
    f.box(0.7, 0.22, 0.24, light, 0, top + 3.05, 0.85);                    // corona
  },
};

export { FACCIATE, metodiChiese };
