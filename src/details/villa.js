// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, TAU, hash2, lerp } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { Tiles } from '../riquadri.js';
import { villaPunto } from './index.js';

/**
 * LE VIE VISTE DAL VERO (blocco 4.13): si scrive e si modella solo ciò che si è visto in un panorama di Street View nel Chrome vero
 * (punti e date in docs/vie_4_12.csv e nel README). Posizioni dalla geometria OSM delle vie, mai copiate da Google.
 * VIE_ALBERI: via, lato (bussola), tipo, tratto (est o nord: [da, a] in metri), passo in metri; `linea` al posto del lato dove
 * il filare non segue la via. Tipi: «cubo» (alberi grandi potati a parallelepipedo, chiome unite), «palla» (alberelli potati
 * tondi), «grande» (chiome alte e scure). I passi sono letti dalle foto, quindi indicativi.
 * VIE_ARREDO: lampioni e arredi fissi, con la stessa forma. Il passo dei lampioni è indicativo.
 * VIE_FACCIATE: [est, nord, colore]: solo dove il diorama è molto lontano dal vero (il punto sta dentro la sagoma OSM/Overture).
 */
/** L'isola di Piazza Pellicciari: contorno OSM w468505107 (metri locali). */
const ISOLA_PELLICCIARI = [[116.5, -119.1], [113.3, -118.8], [110.8, -120.4], [110.4, -123.3], [114.4, -131.1], [120.0, -135.1], [132.9, -137.9], [163.9, -143.6], [167.6, -142.3], [167.5, -137.4], [162.7, -131.1], [159.4, -129.0]];

/**
 * zona-villa · LA PIAZZETTA davanti a Sant'Agostino (lo slargo senza nome di Piazza G. Pellicciari) dal vero: SV «2 Via S.
 * Sebastiano» (panoid CVK-ykNjSOiGWsAhzkZ46Q), «18/26 Piazza G. Pellicciari» (87Vpe5MoFgxCUDp40jxGbw, Sbsrx9ZDeRTLi0HdmPz88w),
 * «Via S. Vito Vecchio» (6rAatdSJiZEj26H43JC5Yg, oilomcUhdv7VGZI3tS9-UQ), tutti ott 2025. Posizioni a terra triangolate da
 * più pano (±1 m). `suolo`: i due contorni pedonali OSM (piazzetta in lastre grigie, a sud i ciottoli del dehors); `lampioni`
 * [e, n, direzione del braccio]; `ulivi` i grandi vasi con l'ulivo; `transenne` i paletti di ferro uno dopo l'altro; `tavoli`
 * [e, n, asse lungo]; `ombrelloni` chiusi; `fioriere` cassette grigie; `gazebo` il dehors chiuso davanti al palazzo giallo
 * (4 angoli); `pergola` il telaio del caffè davanti al palazzo rosa.
 * Non modellati: auto, cassonetti, cartelli stradali, insegne. I vasi ai piedi della facciata della chiesa non stanno qui.
 */
const PIAZZETTA = {
  suolo: [
    { pts: [[77.5, -152.5], [81.5, -155.6], [85.3, -152.2], [114.5, -137.1], [100, -109], [93.6, -109.4], [93.6, -112.1], [88.8, -128]], colori: ['#aca89e', '#a29e95', '#b2ada2'], fascia: null },
    { pts: [[81, -169.1], [125.7, -147.6], [121.9, -142], [114.5, -137.1], [85.3, -152.2], [81.5, -155.6], [73.9, -167.8]], colori: ['#918c83', '#969187', '#8c877f'], fascia: '#a7a194' },
  ],
  lampioni: [[95.3, -113.9, [-0.89, -0.47]], [99.8, -121.1, [-0.89, -0.47]], [104.3, -128.2, [-0.89, -0.47]], [108.8, -135.4, [-0.89, -0.47]],
    [111.3, -143.6, [-0.46, 0.89]], [108, -147.7, [-0.46, 0.89]], [96.4, -152.4, [-0.46, 0.89]]],
  ulivi: [[87.4, -142.2], [92.2, -138.7], [102.8, -134]],
  transenne: [[118.4, -144.2], [116.4, -143.2], [114.8, -141.8], [113.6, -139.9]],
  tavoli: [[115.9, -149.6, [0.89, 0.46]], [113.1, -148.7, [0.89, 0.46]]],
  ombrelloni: [[116.4, -147.5], [110.7, -148.4], [94.6, -115], [92.9, -120.5]],
  fioriere: [[115.4, -147.1, [0.89, 0.46]], [110.2, -149.3, [0.89, 0.46]], [93.9, -117.8, [0.26, 0.97]]],
  gazebo: [[96.3, -154.2], [90.6, -157], [93.9, -162.2], [99.8, -159.3]],
  pergola: [[94.4, -114.6], [92.6, -121]],
};

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiVilla = {

  /**
   * zona-villa · LA TORRE DELL'OROLOGIO, sulla facciata della chiesa di Viale Orsini (a ovest di Via Libertà, civico 59 accanto al bar).
   * Fonti: DUE FOTO DEL COMMITTENTE (10/12/2026): la torre vista dal basso da ovest e la torre vista da sud sopra gli alberi della Villa;
   * poi Street View «59», «57», «45 Viale Orsini» e «81 Viale Orsini» (mag e ott 2025) e «13 Via Libertà» (fianco). Visto: torre neogotica,
   * il lato sud a fasce orizzontali alternate rosa e crema, il lato ovest liscio e annerito dal tempo, senza finestre; un oriel d'angolo
   * (sud-ovest) con DUE quadranti, uno a sud e uno a ovest, sopra una grande mensola rovesciata scolpita, coperto da timpani gotici a
   * cuspide con i ricami; in cima il timpano triangolare con le crocette sui fianchi, due pinnacoli ottagonali agli spigoli sud, e al
   * centro la lanterna campanaria con due lancette, la guglia e la croce; a sud, ai lati, lesene con ricami. Il portale ogivale a
   * più ghiere e il portone scuro sono da Street View «59». Non verificato: le misure (stimate col confronto coi palazzi di 5 piani accanto:
   * mensola a circa 16 m dalla strada, quadranti a 18 m, timpano a 24 m, croce a 31 m), il lato est e il retro.
   */
  torreOrologio() {
    const C = (h) => new THREE.Color(h), rosa = C('#e1c6b4'), crema = C('#ecdfc9'), calda = C('#d3bf9a'), annerita = C('#d8cdb8'), legno = C('#4a2f20'), scuro = C('#2d2b29');
    const quadrante = C('#f4efe2'), tetto = C('#a29b8d'), ferro = C('#2c3a30'), blu = C('#2f4358');
    const n = [0.359, -0.934], a = [0.934, 0.359], M = [264.2, -83.9], T = 5.6, D = 5.2;          // facciata sulla via, direzione lungo la via, larghezza e profondità
    const tb = this.near(M), f = this.frame({ M, n }, tb), y = f.ground;
    const H = 24.3;                                                                                // fino alla base del timpano
    f.box(T, H, D, annerita, 0, y - 0.5, -D / 2);                                                  // corpo: il lato ovest resta liscio e scuro
    f.box(T + 0.25, 1.1, 0.14, calda, 0, y, 0.07);                                                 // basamento
    // lato sud a fasce alternate rosa e crema, alte 0,5 m
    for (let k = 0; y + 1.1 + k * 0.5 < y + H - 0.4; k++) f.box(T - 0.9, 0.5, 0.07, k % 2 ? crema : rosa, 0, y + 1.1 + k * 0.5, 0.035);
    // lesene d'angolo a sud con i ricami (fasce verticali scolpite)
    for (const sx of [-1, 1]) {
      f.box(0.7, H - 0.6, 0.2, calda, sx * (T / 2 - 0.35), y + 0.6, 0.1);
      for (let k = 0; k < 18; k++) f.box(0.3, 0.55, 0.26, crema, sx * (T / 2 - 0.35), y + 1.5 + k * 1.2, 0.13);
    }
    // portale ogivale: ghiera esterna, interna e portone di legno a due ante con due lancette
    const ogiva = (w, h, d) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w * 0.62);
      sh.quadraticCurveTo(w / 2 - 0.05, h - w * 0.18, 0, h); sh.quadraticCurveTo(-w / 2 + 0.05, h - w * 0.18, -w / 2, h - w * 0.62); sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
    };
    f.add(ogiva(3.4, 6.2, 0.18), calda, 0, y, 0.0);
    f.add(ogiva(2.8, 5.7, 0.12), crema, 0, y, 0.12);
    f.add(ogiva(2.3, 5.0, 0.06), legno, 0, y, 0.2);
    for (const sx of [-1, 1]) f.add(ogiva(0.95, 3.3, 0.06), C('#5b3b27'), sx * 0.55, y + 0.35, 0.24);
    f.box(0.05, 4.3, 0.05, scuro, 0, y, 0.26);
    f.box(T - 1.4, 0.18, 0.5, calda, 0, y - 0.08, 0.28);                                           // gradino
    // marcapiani
    for (const yy of [7.4, 12.5]) f.box(T - 0.8, 0.28, 0.14, calda, 0, y + yy, 0.12);
    // ---- l'oriel al centro della facciata: un prisma ruotato di 45° (base parallela al muro), con lo spigolo verso la via; su ognuna delle
    // due facce oblique un quadrante, così si leggono l'ora da est e da ovest lungo la via (foto del committente, 10/12/2026)
    const so = 2.6, R = so / Math.SQRT2, r2 = Math.SQRT2;
    f.add(new THREE.CylinderGeometry(R * 1.25, 0.45, 2.0, 4, 1), calda, 0, y + 15.3 + 1.0, 0);   // mensola: piramide rovesciata a 4 facce
    const yo = y + 17.3;
    f.add(new THREE.BoxGeometry(so, 4.0, so).rotateY(Math.PI / 4), crema, 0, yo + 2.0, 0);
    f.add(new THREE.BoxGeometry(so + 0.4, 0.3, so + 0.4).rotateY(Math.PI / 4), calda, 0, yo + 0.15, 0);
    f.add(new THREE.BoxGeometry(so + 0.4, 0.3, so + 0.4).rotateY(Math.PI / 4), calda, 0, yo + 3.85, 0);
    f.add(new THREE.ConeGeometry(R * 0.95, 2.2, 4), tetto, 0, yo + 4.0 + 1.1, 0);                  // piccolo tetto a piramide dietro i timpani
    const quad = (fr, xc, zf) => {
      fr.add(new THREE.CylinderGeometry(1.0, 1.0, 0.2, 24).rotateX(Math.PI / 2), calda, xc, yo + 2.0, zf);
      fr.add(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 24).rotateX(Math.PI / 2), quadrante, xc, yo + 2.0, zf + 0.1);
      for (let k = 0; k < 12; k++) { const t = (k * TAU) / 12; fr.box(0.07, 0.16, 0.05, scuro, xc + Math.sin(t) * 0.66, yo + 2.0 + Math.cos(t) * 0.66 - 0.08, zf + 0.17); }
      fr.box(0.07, 0.5, 0.05, scuro, xc, yo + 2.0, zf + 0.19);                                     // lancetta dei minuti
      fr.box(0.36, 0.07, 0.05, blu, xc + 0.14, yo + 2.0 - 0.035, zf + 0.19);                       // lancetta delle ore
    };
    for (const sx of [-1, 1]) {
      const nn = [(sx * a[0] + n[0]) / r2, (sx * a[1] + n[1]) / r2], h = so / 2;
      const Cf = [M[0] + nn[0] * h, M[1] + nn[1] * h], fr = this.frame({ M: Cf, n: nn }, tb);   // centro della faccia obliqua e sua normale
      quad(fr, 0, 0.02);
      fr.add(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10).rotateX(Math.PI / 2), crema, 0, y + 16.4, -0.15);   // rosetta sulla mensola
      const sh = new THREE.Shape();
      sh.moveTo(-so / 2, 0); sh.lineTo(so / 2, 0); sh.lineTo(0, 2.3); sh.closePath();
      fr.add(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }), calda, 0, yo + 4.0, -0.08);
      const q = new THREE.Shape(); q.moveTo(-so / 2 + 0.45, 0); q.lineTo(so / 2 - 0.45, 0); q.lineTo(0, 1.5); q.closePath();
      fr.add(new THREE.ExtrudeGeometry(q, { depth: 0.08, bevelEnabled: false }), crema, 0, yo + 4.05, 0.12);
      for (const t of [-1, 1]) for (let k = 0; k < 3; k++) fr.box(0.13, 0.13, 0.13, calda, t * (so / 2 - 0.3 - k * 0.38), yo + 4.1 + k * 0.5, 0.05);
      fr.box(0.1, 0.45, 0.1, calda, 0, yo + 6.25, 0.03);                                           // fiorone in cima al timpano
    }
    // ---- la sommità: timpano triangolare sul lato sud con le crocette, due pinnacoli agli spigoli, lanterna campanaria con la croce
    const yc = y + H;
    f.box(T + 0.5, 0.35, D + 0.5, calda, 0, yc, -D / 2);                                           // cornice
    const sh2 = new THREE.Shape();
    sh2.moveTo(-T / 2 + 0.55, 0); sh2.lineTo(T / 2 - 0.55, 0); sh2.lineTo(0, 3.6); sh2.closePath();
    f.add(new THREE.ExtrudeGeometry(sh2, { depth: 0.35, bevelEnabled: false }), rosa, 0, yc + 0.35, -0.05);
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) f.box(0.16, 0.2, 0.2, crema, sx * (T / 2 - 0.65 - k * 0.38), yc + 0.55 + k * 0.52, 0.18);   // crocette lungo gli spioventi
    for (const sx of [-1, 1]) {                                                                    // pinnacoli ottagonali con la cuspide
      f.add(new THREE.CylinderGeometry(0.34, 0.4, 3.0, 8), calda, sx * (T / 2 - 0.4), yc + 0.35 + 1.5, -0.4);
      f.add(new THREE.ConeGeometry(0.46, 1.8, 8), tetto, sx * (T / 2 - 0.4), yc + 0.35 + 3.9, -0.4);
      f.box(0.1, 0.5, 0.1, ferro, sx * (T / 2 - 0.4), yc + 0.35 + 4.8, -0.4);
    }
    // lanterna campanaria: due lancette aperte, cornice, guglia e croce
    f.box(1.6, 2.6, 1.6, calda, 0, yc + 0.35, -D / 2);
    for (const sx of [-1, 1]) f.box(0.3, 1.5, 0.08, scuro, sx * 0.3, yc + 0.85, -D / 2 + 0.78);
    f.add(new THREE.ConeGeometry(1.15, 3.3, 4).rotateY(Math.PI / 4), tetto, 0, yc + 0.35 + 2.6 + 1.65, -D / 2);
    f.box(0.08, 1.4, 0.08, ferro, 0, yc + 0.35 + 2.6 + 3.3, -D / 2);
    f.box(0.55, 0.08, 0.08, ferro, 0, yc + 0.35 + 2.6 + 4.2, -D / 2);
    this.keepOut.push({ M, n, half: T / 2 + 0.5, top: yc + 9 });
  },

  /**
   * BLOCCO M2 · VILLA COMUNALE (GEO.m2, OSM): il Monumento ai Caduti rifatto dalle foto e dalle fonti
   * (Pietre della memoria, Giardini storici della Puglia): tre gradini, il dado di marmo bianco con le
   * lapidi dei nomi, e sopra il gruppo in bronzo di Angelo Galli (1934): l'Italia a cavallo col
   * vessillo, due soldati alla carica e il prigioniero con le catene spezzate. Le panchine OSM della
   * Villa (di marmo attorno al monumento, di legno coi braccioli di ferro lungo i viali) e i due
   * «Fontanoni gemelli».
   */
  villaComunale() {
    const M2 = GEO.m2;
    if (!M2) return;
    const C = (h) => new THREE.Color(h);
    const stone = C('#d9d1bf'), marble = C('#efe8d8'), slab = C('#cfc6b2'), carved = C('#8c8270'), bronze = C('#4f5843'), bronze2 = C('#5f6a50');
    if (M2.caduti?.length) {
      const pts = DATA.pairs(M2.caduti), r = Plane.orientedRect(pts), [ce, cn] = r.c;
      // il fronte guarda Viale Orsini e Via Libertà, da dove arriva il vialetto (a nord)
      let front = r.v;
      if (front[1] < 0) front = [-front[0], -front[1]];
      const tb = Tiles.builderAt(ce, cn, 'edifici'), f = wallFrame(tb, [ce, cn], front);
      const y = Math.min(...pts.map(([e, n]) => Terrain.heightAt(e, n))), L = r.hl * 2, W = r.hw * 2;
      // tre gradini, il dado con la cornice, lo zoccolo del gruppo
      [0, 1, 2].forEach((k) => f.box(L - k * 0.8, 0.32, W - k * 0.8, k % 2 ? slab : stone, 0, y - 0.3 + k * 0.32, 0));
      const top0 = y + 0.66;
      f.box(3.2, 0.3, 2.4, stone, 0, top0, 0);
      f.box(2.9, 2.6, 2.1, marble, 0, top0 + 0.3, 0);
      f.box(3.3, 0.32, 2.5, stone, 0, top0 + 2.9, 0);
      f.box(3.0, 0.22, 2.2, carved, 0, top0 + 3.22, 0);
      // lapidi: l'iscrizione sul fronte, i nomi dei caduti sugli altri lati
      for (let k = 0; k < 6; k++) f.box(k ? 1.9 : 2.3, 0.06, 0.03, carved, 0, top0 + 2.45 - k * 0.32, 1.06);
      for (const s of [-1, 1]) for (let k = 0; k < 7; k++) f.add(new THREE.BoxGeometry(0.03, 0.05, 1.5), carved, s * 1.46, top0 + 2.3 - k * 0.27, 0);
      const g0 = top0 + 3.44;                                                   // piano del gruppo in bronzo
      const B = (w, h, d, x, yy, z, rx = 0, rz = 0, color = bronze) => {
        const g = new THREE.BoxGeometry(w, h, d);
        if (rx) g.rotateX(rx);
        if (rz) g.rotateZ(rz);
        f.add(g, color, x, g0 + yy, z);
      };
      const ball = (rad, x, yy, z, color = bronze2) => f.add(new THREE.IcosahedronGeometry(rad, 0), color, x, g0 + yy, z);
      // il cavallo impennato, verso il fronte
      B(0.62, 0.66, 1.75, 0, 1.25, -0.05, -0.62);                                // corpo
      B(0.36, 0.95, 0.42, 0, 1.98, 0.72, 0.42);                                  // collo
      B(0.3, 0.34, 0.66, 0, 2.42, 0.98, 0.55, 0, bronze2);                       // testa
      for (const s of [-1, 1]) {
        B(0.15, 1.05, 0.2, s * 0.18, 0.5, -0.62, 0.12);                          // zampe posteriori, a terra
        B(0.14, 0.58, 0.17, s * 0.17, 1.62, 0.82, -1.05);                        // zampe anteriori alzate
        B(0.12, 0.5, 0.15, s * 0.17, 1.45, 1.2, 0.35);
      }
      B(0.13, 0.85, 0.13, 0, 0.8, -0.98, 0.55);                                  // coda
      // l'Italia in sella col vessillo
      B(0.44, 0.72, 0.32, 0, 2.05, -0.05, -0.28, 0, bronze2);
      ball(0.17, 0, 2.6, 0.1);
      f.add(new THREE.CylinderGeometry(0.18, 0.18, 0.13, 7), bronze, 0, g0 + 2.79, 0.1);   // corona turrita
      for (const s of [-1, 1]) B(0.15, 0.62, 0.17, s * 0.36, 1.6, 0.05, 0.6);    // gambe sui fianchi
      B(0.11, 0.7, 0.11, 0.32, 2.55, 0.12, 0, -0.45);                            // braccio alzato
      const pole = new THREE.CylinderGeometry(0.04, 0.04, 3.8, 5);
      pole.rotateX(0.3);
      f.add(pole, C('#3e4636'), 0.48, g0 + 3.9, 0.6);
      B(0.05, 1.05, 0.85, 0.5, 5.15, 0.35, 0.25, 0, bronze2);                    // il drappo del vessillo, mosso
      B(0.05, 0.9, 0.7, 0.52, 4.95, -0.35, -0.2, 0, bronze2);
      // due soldati nello scatto della carica, ai lati, e il prigioniero dietro
      const soldier = (x, z, lean) => {
        for (const s of [-1, 1]) B(0.13, 0.85, 0.15, x + s * 0.12, 0.43, z + s * 0.22, s * 0.35);
        B(0.4, 0.68, 0.26, x, 1.18, z + 0.12, lean, 0, bronze2);
        ball(0.15, x, 1.68, z + 0.3);
        f.add(new THREE.SphereGeometry(0.19, 6, 3, 0, TAU, 0, Math.PI / 2), bronze, x, g0 + 1.7, z + 0.3);   // elmetto
        B(0.06, 0.06, 1.3, x + 0.22, 1.3, z + 0.55, -0.15);                      // fucile con la baionetta
        B(0.1, 0.55, 0.1, x + 0.2, 1.25, z + 0.35, -1.1);                        // braccio
      };
      soldier(-0.85, 0.55, 0.45);
      soldier(0.95, 0.35, 0.5);
      // prigioniero in ginocchio, i polsi alzati con le catene spezzate
      B(0.36, 0.55, 0.25, -0.6, 0.55, -0.85, -0.15, 0, bronze2);
      B(0.14, 0.3, 0.42, -0.6, 0.18, -0.95);
      ball(0.15, -0.6, 1.0, -0.82);
      for (const s of [-1, 1]) B(0.09, 0.55, 0.09, -0.6 + s * 0.2, 1.08, -0.82, 0, s * 0.35);
      for (const s of [-1, 1]) B(0.04, 0.2, 0.04, -0.6 + s * 0.32, 1.42, -0.82, 0, s * 0.8, C('#2e3329'));
      this.keepOut.push({ M: [ce, cn], n: front, half: 4, top: y + 10 });
    }
    // Panchine OSM: di marmo senza schienale rivolte al monumento, di legno coi braccioli di ferro lungo i viali
    const mon = M2.caduti?.length ? Plane.centroid(DATA.pairs(M2.caduti)) : null;
    const wood = C('#8a5a36'), iron = this.col.iron;
    for (const [e, n, back] of M2.panchine ?? []) {
      let dir;
      if (!back && mon) dir = [mon[0] - e, mon[1] - n];
      else {
        const c = this.net.closestSample(e, n, () => false);
        dir = [c.edge.samples[c.i * 3] - e, -c.edge.samples[c.i * 3 + 2] - n];
      }
      const l = Math.hypot(...dir) || 1;
      if (!this.free(e, n, 0.3)) continue;
      const tb = this.near([e, n]), f = wallFrame(tb, [e, n], [dir[0] / l, dir[1] / l]), y = Terrain.heightAt(e, n);
      if (!back) {
        f.box(1.9, 0.11, 0.52, marble, 0, y + 0.36, 0);
        for (const s of [-1, 1]) f.box(0.3, 0.37, 0.46, slab, s * 0.7, y, 0);
      } else {
        for (let k = 0; k < 3; k++) f.box(1.75, 0.04, 0.12, wood, 0, y + 0.42, -0.16 + k * 0.15);
        for (let k = 0; k < 2; k++) f.box(1.75, 0.1, 0.035, wood, 0, y + 0.6 + k * 0.17, -0.27);
        for (const s of [-1, 1]) { f.box(0.06, 0.62, 0.5, iron, s * 0.85, y, 0); f.box(0.06, 0.4, 0.06, iron, s * 0.85, y + 0.6, -0.27); }
      }
    }
    // Fontanoni gemelli: vasca tonda di pietra, l'acqua, il fusto con la coppa e lo zampillo
    for (const [e, n] of M2.fontane ?? []) {
      if (!this.free(e, n, 3.4)) continue;
      const tb = this.near([e, n]), y = Terrain.heightAt(e, n), at = (g, color, yy) => { g.translate(e, y + yy, -n); tb.addGeometry(g, color); };
      at(new THREE.CylinderGeometry(2.9, 3.0, 0.6, 18), stone, 0.2);
      at(new THREE.CylinderGeometry(2.6, 2.6, 0.08, 18), this.col.water, 0.46);
      at(new THREE.CylinderGeometry(0.3, 0.42, 1.3, 8), stone, 0.9);
      at(new THREE.CylinderGeometry(0.95, 0.4, 0.3, 12), stone, 1.62);
      at(new THREE.ConeGeometry(0.12, 0.9, 6), C('#d7ece8'), 2.2);
    }
  },

  /**
   * zona-villa · AIUOLE della Villa Comunale (Earth 3D zenitale, giu 2024; coordinate (u, v) dell'asse, vedi VILLA_ASSE): l'aiuola rettangolare a ovest (u 74,5–83, v −1…1,5) e
   * l'aiuola tonda a est del monumento (centro u 131,7 v 1,5, raggio 3,6 m: siepe, prato e un cespuglio al centro). Su Earth si
   * vedono solo i contorni e il verde: fiori e altezza delle siepi (0,7 m) vengono da Street View (siepi basse lungo i viali,
   * 57 Viale Orsini, mag 2025); i fiori non si vedono, quindi non si disegnano.
   */
  villaAiuole() {
    const siepe = new THREE.Color('#3f6b36'), cespuglio = new THREE.Color('#5f8d3e');
    const lato = (A, B) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), rot = Math.atan2(B[1] - A[1], B[0] - A[0]), k = Math.max(1, Math.round(L / 2.6));
      for (let i = 0; i < k; i++) {
        const t = (i + 0.5) / k, e = lerp(A[0], B[0], t), n = lerp(A[1], B[1], t);
        this.near([e, n]).addGeometry(new THREE.BoxGeometry(L / k + 0.05, 0.7, 0.55).rotateY(rot).translate(e, Terrain.heightAt(e, n) + 0.3, -n), siepe);
      }
    };
    const rett = (u0, u1, v0, v1) => {
      const P = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => villaPunto(u, v));
      for (let i = 0; i < 4; i++) lato(P[i], P[(i + 1) % 4]);
    };
    rett(74.5, 83, -1, 1.5);
    const [ce, cn] = villaPunto(131.7, 1.5);
    for (let i = 0; i < 14; i++) lato([ce + Math.cos((i * TAU) / 14) * 3.6, cn + Math.sin((i * TAU) / 14) * 3.6], [ce + Math.cos(((i + 1) * TAU) / 14) * 3.6, cn + Math.sin(((i + 1) * TAU) / 14) * 3.6]);
    this.near([ce, cn]).addGeometry(new THREE.IcosahedronGeometry(1.0, 0).translate(ce, Terrain.heightAt(ce, cn) + 0.9, -cn), cespuglio);
  },

  /** zona-villa · la piazzetta davanti a Sant'Agostino (tabella PIAZZETTA): suolo, lampioni, ulivi, transenne e dehors. */
  piazzettaAgostino() {
    // pennacchi chiari attorno all'arco di via Marconi, sotto il palazzo salmone (il volume dell'arco viene dai dati)
    {
      const M = [98.25, -103.51], n = [-0.026, -0.9997], f = wallFrame(this.near(M), M, n), R = 1.9;
      const sh = new THREE.Shape(), H = 1.4;   // arco ribassato: l'imposta sta a 3,9 m, fuori dalla sagoma dei mezzi
      sh.moveTo(R, 0); sh.lineTo(R, H); sh.lineTo(-R, H); sh.lineTo(-R, 0); sh.absellipse(0, 0, R, H, Math.PI, 0, true);
      f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 9 }), new THREE.Color('#e9e2d6'), 0, Terrain.heightAt(M[0], M[1] - 1) + 3.9, -0.06);
    }
    const C = (h) => new THREE.Color(h), P = PIAZZETTA, ferro = C('#34383a'), pietra = C('#bdb6a6'), legno = C('#9a7a52'), tela = C('#ece7dc');
    const alto = (e, n) => Terrain.heightAt(e, n);
    // il suolo: lastre da 1,5 m orientate come la strada, un filo sopra il selciato, mai sulla carreggiata né nelle case
    const [ue, un] = [0.89, 0.46], lato = 1.5, v = (u, w) => [u * ue - w * un, u * un + w * ue];
    for (const { pts, colori, fascia } of P.suolo) {
      const U = pts.map(([e, n]) => e * ue + n * un), W = pts.map(([e, n]) => -e * un + n * ue);
      for (let i = Math.floor(Math.min(...U) / lato); i * lato < Math.max(...U); i++) {
        for (let j = Math.floor(Math.min(...W) / lato); j * lato < Math.max(...W); j++) {
          const q = [v(i * lato, j * lato), v((i + 1) * lato, j * lato), v((i + 1) * lato, (j + 1) * lato), v(i * lato, (j + 1) * lato)];
          const [ce, cn] = v((i + 0.5) * lato, (j + 0.5) * lato);
          if (!Plane.contains(pts, ce, cn) || Buildings.occupied(ce, cn) || q.some(([e, n]) => Terrain.conformer.clearance(e, n) < 0.05)) continue;
          const riga = fascia && (((j % 4) + 4) % 4 === 0), jit = hash2(i, j);
          const c = riga ? C(fascia) : C(colori[Math.floor(jit * colori.length) % colori.length]);
          this.near([ce, cn]).quad(...q.map(([e, n]) => [e, alto(e, n) + 0.06, -n]), c, null, [0, 1, 0]);
        }
      }
    }
    // lampioni di ferro scuro col braccio curvo e la campana
    const H = 5.6, R = 0.45;
    for (const [e, n, dir] of P.lampioni) {
      if (!this.free(e, n, 0.3)) continue;
      const f = wallFrame(this.near([e, n]), [e, n], dir), y = alto(e, n);
      f.add(new THREE.CylinderGeometry(0.17, 0.23, 0.22, 7), ferro, 0, y + 0.11, 0);
      f.add(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 6), ferro, 0, y + 0.66, 0);
      f.add(new THREE.CylinderGeometry(0.055, 0.075, H - 1.1, 5), ferro, 0, y + 1.1 + (H - 1.1) / 2, 0);
      f.add(new THREE.TorusGeometry(R, 0.035, 4, 8, Math.PI).rotateY(-Math.PI / 2), ferro, 0, y + H, R);
      f.add(new THREE.ConeGeometry(0.27, 0.24, 7), ferro, 0, y + H - 0.12, R * 2);
      this.lanterns.push({ e: e + dir[0] * R * 2, n: n + dir[1] * R * 2, y: y + H - 0.42, ne: -dir[0], nn: -dir[1] });
    }
    // grandi vasi grigio scuro con l'ulivo e il verde al piede
    const vaso = C('#45474a'), tronco = C('#6e5c44'), chiaro = C('#8a9a70'), scuro = C('#6c7c58'), basso = C('#55703c');
    for (const [e, n] of P.ulivi) {
      if (!this.free(e, n, 0.8)) continue;
      const tb = this.near([e, n]), y = alto(e, n), add = (g, c, x, h, z) => tb.addGeometry(g.translate(e + x, y + h, -n + z), c);
      add(new THREE.CylinderGeometry(0.78, 0.54, 0.9, 9), vaso, 0, 0.45, 0);
      add(new THREE.CylinderGeometry(0.07, 0.11, 1.0, 5), tronco, 0, 1.35, 0);
      add(new THREE.IcosahedronGeometry(0.75, 0), chiaro, 0, 2.35, 0);
      add(new THREE.IcosahedronGeometry(0.52, 0), scuro, 0.45, 1.95, 0.14);
      add(new THREE.IcosahedronGeometry(0.5, 0), scuro, -0.42, 2.05, -0.2);
      for (const [x, z] of [[0.38, 0.3], [-0.42, 0.18], [0.05, -0.45]]) add(new THREE.IcosahedronGeometry(0.3, 0), basso, x, 1.0, z);
    }
    // transenne: pannelli pieni grigio scuro fra paletti col pomello
    const T = P.transenne.filter(([e, n]) => this.free(e, n, 0.3));
    T.forEach(([e, n], k) => {
      const tb = this.near([e, n]), y = alto(e, n);
      tb.addGeometry(new THREE.CylinderGeometry(0.05, 0.06, 1.08, 6).translate(e, y + 0.54, -n), ferro);
      tb.addGeometry(new THREE.IcosahedronGeometry(0.085, 0).translate(e, y + 1.14, -n), ferro);
      if (!k) return;
      const [a, b] = T[k - 1], L = Math.hypot(e - a, n - b);
      tb.addGeometry(new THREE.BoxGeometry(L - 0.14, 0.74, 0.05).rotateY(Math.atan2(n - b, e - a)).translate((a + e) / 2, (alto(a, b) + y) / 2 + 0.6, -(b + n) / 2), C('#4b4f55'));
    });
    // tavoli di legno con le due panche
    for (const [e, n, [te, tn]] of P.tavoli) {
      if (!this.free(e, n, 0.8)) continue;
      const f = wallFrame(this.near([e, n]), [e, n], [-tn, te]), y = alto(e, n);
      f.box(1.9, 0.07, 0.8, legno, 0, y + 0.72, 0);
      for (const z of [-0.68, 0.68]) f.box(1.9, 0.06, 0.28, legno, 0, y + 0.42, z);
      for (const x of [-0.75, 0.75]) { f.box(0.07, 0.72, 0.5, ferro, x, y, 0); for (const z of [-0.68, 0.68]) f.box(0.07, 0.42, 0.22, ferro, x, y, z); }
    }
    // ombrelloni chiusi
    for (const [e, n] of P.ombrelloni) {
      if (!this.free(e, n, 0.5)) continue;
      const tb = this.near([e, n]), y = alto(e, n), add = (g, c, h) => tb.addGeometry(g.translate(e, y + h, -n), c);
      add(new THREE.BoxGeometry(0.45, 0.12, 0.45), pietra, 0.06);
      add(new THREE.CylinderGeometry(0.035, 0.035, 2.7, 5), ferro, 1.35);
      add(new THREE.CylinderGeometry(0.09, 0.22, 1.35, 6), tela, 1.8);
      add(new THREE.ConeGeometry(0.09, 0.3, 6), tela, 2.62);
    }
    // cassette grigie con le piante
    for (const [e, n, [te, tn]] of P.fioriere) {
      if (!this.free(e, n, 0.5)) continue;
      const tb = this.near([e, n]), y = alto(e, n);
      tb.addGeometry(new THREE.BoxGeometry(1.2, 0.45, 0.45).rotateY(Math.atan2(tn, te)).translate(e, y + 0.23, -n), C('#6d7074'));
      for (const s of [-0.35, 0.05, 0.42]) tb.addGeometry(new THREE.IcosahedronGeometry(0.26, 0).translate(e + te * s, y + 0.6, -(n + tn * s)), basso);
    }
    // il dehors chiuso: pilastrini neri, vetri bassi e copertura di tela bianca con la mantovana
    const G = P.gazebo, gy = Math.max(...G.map(([e, n]) => alto(e, n)));
    if (G.every(([e, n]) => this.free(e, n, 0.4))) {
      G.forEach(([a, b], k) => {
        const [c, d] = G[(k + 1) % 4], L = Math.hypot(c - a, d - b), rot = Math.atan2(d - b, c - a), tb = this.near([a, b]);
        const lungo = (w, h, spess, color, yy) => tb.addGeometry(new THREE.BoxGeometry(w, h, spess).rotateY(rot).translate((a + c) / 2, gy + yy, -(b + d) / 2), color);
        for (const t of [0, 0.5]) tb.addGeometry(new THREE.BoxGeometry(0.09, 2.6, 0.09).translate(a + (c - a) * t, gy + 1.3, -(b + (d - b) * t)), ferro);
        lungo(L, 0.95, 0.04, C('#56606a'), 0.55);
        lungo(L, 0.07, 0.07, ferro, 1.07);
        lungo(L + 0.3, 0.38, 0.08, tela, 2.5);
      });
      const q = G.map(([e, n]) => [e, gy + 2.69, -n]), m = [(q[0][0] + q[2][0]) / 2, gy + 3.2, (q[0][2] + q[2][2]) / 2], tb = this.near(G[0]);
      for (let k = 0; k < 4; k++) tb.quad(q[(k + 1) % 4], q[k], m, m, tela, null, [0, 1, 0]);
    }
    // il telaio nero della pergola davanti al caffè del palazzo rosa
    const [A, B] = P.pergola, py = alto(...A);
    for (const [e, n] of P.pergola) if (this.free(e, n, 0.3)) this.near([e, n]).addGeometry(new THREE.BoxGeometry(0.1, 2.9, 0.1).translate(e, py + 1.45, -n), ferro);
    this.near(A).addGeometry(new THREE.BoxGeometry(Math.hypot(B[0] - A[0], B[1] - A[1]), 0.12, 0.1).rotateY(Math.atan2(B[1] - A[1], B[0] - A[0])).translate((A[0] + B[0]) / 2, py + 2.9, -(A[1] + B[1]) / 2), ferro);
  },

  /**
   * zona-villa · l'isola di Piazza Pellicciari dal vero (SV 33 P.za Pellicciari, mag 2025): vasi grigi tondi con arbusti
   * fioriti allineati al bordo nord, sotto le chiome; panchine di legno; all'estremo ovest un'aiuola rialzata con tre palme nane e una
   * scultura di pietra chiara a due gambe. Il punto della scultura è indicativo (visto da un solo panorama): non verificato.
   * Le bancarelle bianche del mercato sono temporanee: non si modellano.
   */
  isolaPellicciari() {
    const C = (h) => new THREE.Color(h), vaso = C('#8b8d90'), arbusto = C('#557a3a'), fiore = C('#c86a8a'), legno = C('#7a5a3a'), ferro = C('#2c3a30');
    const pietra = C('#ddd7ca'), bordo = C('#bdb6a6'), terra = C('#6b4f3a'), tronco = C('#7b6446'), foglia = C('#4d7a3a');
    const lungo = (A, B, passo, s0 = 0) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), out = [];
      for (let s = s0; s <= L; s += passo) out.push([A[0] + (B[0] - A[0]) * s / L, A[1] + (B[1] - A[1]) * s / L, (B[0] - A[0]) / L, (B[1] - A[1]) / L]);
      return out;
    };
    // vasi sul bordo nord (a 0,9 m dentro il contorno), uno ogni 3 m, qualcuno con i fiori
    lungo([117.3, -120.8], [157.2, -129.6], 3, 1.5).forEach(([e, n], k) => {
      if (!this.free(e, n, 0.5)) return;
      const tb = this.near([e, n]), y = Terrain.heightAt(e, n);
      tb.addGeometry(new THREE.CylinderGeometry(0.4, 0.3, 0.62, 8).translate(e, y + 0.31, -n), vaso);
      tb.addGeometry(new THREE.IcosahedronGeometry(0.42 + (k % 3) * 0.05, 0).translate(e, y + 0.8, -n), arbusto);
      if (k % 2) tb.addGeometry(new THREE.IcosahedronGeometry(0.17, 0).translate(e + 0.12, y + 1.12, -n), fiore);
    });
    // due panchine di legno rivolte a sud, tra i vasi e le chiome
    for (const [e, n, te, tn] of [[130.5, -124.2, 0.975, -0.225], [147, -128, 0.975, -0.225]]) {
      if (!this.free(e, n, 0.6)) continue;
      const f = wallFrame(this.near([e, n]), [e, n], [tn, -te]), y = Terrain.heightAt(e, n);
      for (const x of [-0.7, 0.7]) f.box(0.07, 0.45, 0.4, ferro, x, y, 0);
      f.box(1.7, 0.07, 0.45, legno, 0, y + 0.42, 0);
      f.box(1.7, 0.3, 0.05, legno, 0, y + 0.65, -0.2);
    }
    // aiuola rialzata con le palme e la scultura (punto indicativo)
    const [ae, an] = [134.2, -133.4], tb = this.near([ae, an]), y = Terrain.heightAt(ae, an), f = wallFrame(tb, [ae, an], [0.975, -0.225]);
    f.box(5.4, 0.42, 2.0, bordo, 0, y, 0);
    f.box(5.0, 0.2, 1.6, terra, 0, y + 0.3, 0);
    for (const s of [-1, 1]) {
      f.add(new THREE.BoxGeometry(0.35, 2.4, 0.3).rotateZ(-s * 0.2), pietra, s * 0.45, y + 1.5, 0);
    }
    f.box(1.5, 0.16, 0.34, pietra, 0, y + 2.55, 0);
    [[-2.0, 0.2, 2.2], [1.9, -0.3, 2.8], [2.3, 0.4, 1.9]].forEach(([x, z, h]) => {
      f.add(new THREE.CylinderGeometry(0.07, 0.11, h, 5), tronco, x, y + 0.4 + h / 2, z);
      for (let k = 0; k < 6; k++) {
        const a = (k * TAU) / 6;
        f.add(new THREE.BoxGeometry(0.1, 0.05, 1.2).rotateX(0.5).rotateY(a).translate(Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55), foglia, x, y + 0.4 + h, z);
      }
    });
  },
};

export { metodiVilla };
