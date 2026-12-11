// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { TAU, clamp, rng } from '../util.js';
import { Ravine, Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { TileBuilder, Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiCentroStorico = {

  // Blocco 4.11: tolti la scheda e la facciata del «Seminario Vescovile» (blocco 4.3) sul lato sud di Piazza Benedetto XIII:
  // su Street View (maggio 2025) lì c'è una facciata semplice con porte rettangolari, senza portale bugnato, stemma né
  // balcone, e nessuna fonte dice in quale edificio fosse il seminario fondato da Vincenzo Giustiniani (oggi un condominio).

  /**
   * VIA GIUDICE MONTEA (blocco 4.3, dal Ponte Acquedotto verso il Bastione medievale e la città):
   * muretto continuo di parapetto in conci di tufo con copertina in pietra calcarea lungo il ciglio ovest verso la gravina
   * (si vede nella foto a 360° «jimmyguarnizione», ottobre 2021). Blocco 4.11: tolte le case e i puntelli non confermati.
   * Ogni elemento verifica la distanza di sicurezza dalla carreggiata (`conformerClearance`).
   */
  viaGiudiceMontea() {
    const { stone, light } = this.col, tufoDark = new THREE.Color('#b8a47c');

    // 1. Parapetto continuo in conci di tufo lungo il ciglio ovest (lato gravina) di Via giudice Montea (v198 e v1388)
    for (const id of ['v198', 'v1388']) {
      const edge = this.net.edges.find((e) => e.id === id);
      if (!edge) continue;
      const S = edge.samples, stride = 2;
      let acc = 0;
      for (let i = 0; i < edge.count; i += stride) {
        const j = Math.min(edge.count, i + stride);
        const e0 = S[i * 3], y0 = S[i * 3 + 1], n0 = -S[i * 3 + 2];
        const e1 = S[j * 3], y1 = S[j * 3 + 1], n1 = -S[j * 3 + 2];
        const segL = Math.hypot(e1 - e0, n1 - n0);
        if (segL < 0.3) continue;
        let nx = -(n1 - n0) / segL, nn = (e1 - e0) / segL;
        if (nx > 0) { nx = -nx; nn = -nn; } // normale verso ovest (lato gravina)
        const off = edge.width / 2 + 0.48;
        const me = (e0 + e1) / 2 + nx * off, mn = (n0 + n1) / 2 + nn * off, my = (y0 + y1) / 2;
        if (id === 'v198' && mn > 283.5) continue; // testata monumentale est del Ponte Acquedotto
        const cs = this.net.closestSample(me, mn);
        if (!cs || cs.d < cs.edge.width / 2 + 0.42 || this.net.conformerClearance(me, mn) < 0.12 || Buildings.occupied(me, mn)) continue;
        const tb = this.near([me, mn]), rot = Math.atan2(n1 - n0, e1 - e0);
        const g = Terrain.heightAt(me, mn), drop = clamp(my - g + 0.6, 0.6, 3.2), hWall = 0.96;
        tb.addGeometry(new THREE.BoxGeometry(segL + 0.08, hWall + drop, 0.42).rotateY(rot).translate(me, my + (hWall - drop) / 2, -mn), tufoDark);
        tb.addGeometry(new THREE.BoxGeometry(segL + 0.10, 0.11, 0.50).rotateY(rot).translate(me, my + hWall + 0.05, -mn), light);
        acc += segL;
        if (acc >= 6.8) {
          acc = 0;
          tb.addGeometry(new THREE.BoxGeometry(0.54, hWall + drop + 0.12, 0.54).rotateY(rot).translate(me, my + (hWall - drop) / 2 + 0.06, -mn), stone);
        }
      }
    }
    // Blocco 4.11: tolte la «cortina di case» (n = 252..281, non in OSM: lì c'è un alto muro di sostegno) e le «case a
    // pericolo crollo» puntellate: nessuna foto le conferma (foto a 360° del 2021: un cantiere di restauro con la gru).
  },

  /**
   * QUATTRO FONTANE (OSM w411137158, circa 2,6 × 2,3 m; foto e lapidi su Wikimedia Commons, fonti
   * nel README): blocco di pietra con una lapide per lato sotto il coronamento curvo, volute ai
   * fianchi, pinnacoli agli angoli, sui lati lunghi due serpenti marini intrecciati che versano
   * l'acqua in una vasca. Nel diorama la via passa più vicina che nella realtà: se la sagoma tocca
   * la carreggiata, la fontana si sposta di quel poco che serve.
   */
  quattroFontane([e0, n0]) {
    const u = [0.92, -0.38], v = [0.38, 0.92];                               // assi della sagoma in OSM
    let best = null;
    for (let r = 0; r <= 6 && !best; r += 0.5) {
      for (let k = 0; k < (r ? 16 : 1); k++) {
        const a = (k / 16) * TAU, e = e0 + Math.cos(a) * r, n = n0 + Math.sin(a) * r;
        const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([x, y]) => {
          const pe = e + u[0] * x * 1.9 + v[0] * y * 1.9, pn = n + u[1] * x * 1.9 + v[1] * y * 1.9;
          return this.net.conformerClearance(pe, pn) > 0.3 && !Buildings.occupied(pe, pn);
        });
        if (ok) { best = [e, n]; break; }
      }
    }
    if (!best) return;
    // Blocco E: una mesh sua (non fusa nel riquadro), così il landmark .glb la può sostituire; stesso materiale dei riquadri
    const tb = new TileBuilder(256), y = Terrain.heightAt(...best), { light, stone, water, dark } = this.col;
    const marble = new THREE.Color('#f2ede2'), serpent = new THREE.Color('#d8ccb0');
    const core = wallFrame(tb, best, v);
    core.box(2.2, 3.1, 1.7, stone, 0, y, 0);                                  // corpo
    core.box(2.5, 0.35, 2.0, light, 0, y + 3.1, 0);                            // cornice
    for (const [x, z] of [[-1.1, -0.85], [1.1, -0.85], [1.1, 0.85], [-1.1, 0.85]]) {
      core.add(new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.28, 0.25], [0.18, 0.5], [0.24, 0.7], [0, 0.95]].map(([a, b]) => new THREE.Vector2(a, b)), 6), light, x, y + 3.45, z);   // pinnacoli
    }
    for (const [dir, w, d] of [[v, 2.2, 0.85], [[-v[0], -v[1]], 2.2, 0.85], [u, 1.7, 1.1], [[-u[0], -u[1]], 1.7, 1.1]]) {
      const f = wallFrame(tb, [best[0] + dir[0] * d, best[1] + dir[1] * d], dir);
      const crown = new THREE.Shape();
      crown.moveTo(-w / 2, 0); crown.lineTo(w / 2, 0); crown.lineTo(w / 2, 0.3); crown.quadraticCurveTo(0, 1.0, -w / 2, 0.3); crown.closePath();
      f.add(new THREE.ExtrudeGeometry(crown, { depth: 0.3, bevelEnabled: false, curveSegments: 4 }), light, 0, y + 3.45, -0.15);   // coronamento curvo
      f.box(w * 0.62, 1.3, 0.06, marble, 0, y + 1.75, 0.03);                 // lapide
      if (w > 2) {
        for (const s of [-1, 1]) {                                            // serpenti marini che versano l'acqua
          f.box(0.75, 0.2, 0.2, serpent, s * 0.45, y + 1.3, 0.1, s * 0.25);
          f.add(new THREE.IcosahedronGeometry(0.17, 0), serpent, s * 0.88, y + 1.32, 0.16);
        }
        f.box(2.0, 0.55, 0.8, light, 0, y, 0.4);                              // vasca
        f.box(1.8, 0.05, 0.6, water, 0, y + 0.5, 0.4);
      } else {
        f.box(0.8, 0.5, 0.5, light, 0, y, 0.25);                              // vaschetta
        f.box(0.2, 0.2, 0.3, dark, 0, y + 1.0, 0.15);                          // cannella
      }
    }
    const mesh = new THREE.Mesh(tb.build(), Tiles.material);
    mesh.name = 'quattrofontane';
    mesh.castShadow = mesh.receiveShadow = true;
    // riferimento del modello .glb: quello del corpo (wallFrame), con la base alla quota del terreno
    this.procedurali.push({ id: 'quattrofontane', mesh, triangoli: tb.n, matrice: core.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0)) });
  },

  /** FONTANA DELLA STELLA: monumento settecentesco in tufo con nicchia archivoltata, cannelle gemelle, vasca e muretti d'ala di raccordo al belvedere. */
  fountain([e0, n0]) {
    let best = null;
    for (let r = 3; r <= 16 && !best; r += 1) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU, e = e0 + Math.cos(a) * r, n = n0 + Math.sin(a) * r;
        const near = this.net.closestSample(e, n);
        const clear = near.d - near.edge.width / 2;
        if (clear < 2.4 || clear > 5 || Buildings.occupied(e, n)) continue;
        if (Math.abs(Terrain.heightAt(e, n) - near.edge.samples[near.i * 3 + 1]) > 1.2) continue;   // non sul ciglio
        const S = near.edge.samples, i = near.i;
        best = { M: [e, n], n: [S[i * 3] - e, -S[i * 3 + 2] - n] };
        break;
      }
    }
    if (!best) return;
    const l = Math.hypot(...best.n);
    best.n = [best.n[0] / l, best.n[1] / l];
    const f = this.frame(best), y = Terrain.heightAt(...best.M), { stone, light, water, hole, dark } = this.col;
    // Zoccolo basamentale
    f.box(4.2, 0.35, 0.75, dark, 0, y - 0.25, -0.95);
    // Muro monumentale in conci di tufo
    f.box(4.0, 2.8, 0.65, stone, 0, y + 0.10, -0.95);
    // Due lesene laterali di riquadratura
    for (const side of [-1, 1]) f.box(0.38, 2.9, 0.72, light, side * 1.8, y + 0.10, -0.90);
    // Trabeazione modanata superiore e fastigio centinato
    f.box(4.3, 0.32, 0.85, light, 0, y + 2.85, -0.90);
    f.box(2.0, 0.45, 0.30, light, 0, y + 3.20, -0.90);
    // Nicchia archivoltata profonda con semicalotta scavata
    const niche = new THREE.Shape();
    niche.moveTo(-0.75, 0); niche.lineTo(0.75, 0); niche.lineTo(0.75, 0.95); niche.absarc(0, 0.95, 0.75, 0, Math.PI, false); niche.closePath();
    f.add(new THREE.ExtrudeGeometry(niche, { depth: 0.28, bevelEnabled: false, curveSegments: 6 }), hole, 0, y + 0.75, -0.62);
    // Cornice modanata della nicchia
    f.box(0.14, 1.15, 0.10, light, -0.80, y + 0.75, -0.58);
    f.box(0.14, 1.15, 0.10, light, 0.80, y + 0.75, -0.58);
    // Cannelle gemelle in ottone con borchie a rilievo
    const brass = new THREE.Color('#b09568');
    for (const cSide of [-0.32, 0.32]) {
      f.add(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 6).rotateX(Math.PI / 2), brass, cSide, y + 1.25, -0.42);
      f.box(0.18, 0.18, 0.06, light, cSide, y + 1.25, -0.60);
    }
    // Vasca monolitica in pietra squadrata con bordo sagomato
    f.box(3.2, 0.80, 1.15, light, 0, y - 0.1, -0.05);
    f.box(3.4, 0.12, 1.30, stone, 0, y + 0.68, -0.05);
    f.box(2.9, 0.06, 0.95, water, 0, y + 0.62, -0.05);
    // Muretti d'ala laterali compatti di raccordo
    for (const side of [-1, 1]) {
      f.box(0.9, 1.05, 0.40, stone, side * 2.35, y - 0.1, -0.92);
      f.box(0.95, 0.10, 0.45, light, side * 2.35, y + 0.95, -0.92);
      f.box(0.48, 1.25, 0.48, light, side * 2.85, y - 0.1, -0.92);
    }
  },

  /**
   * ARREDO DEL CENTRO STORICO (blocco N1). Posizioni da OSM o dal committente, forme da foto e Street View
   * (fonti nel README). In OSM nel centro storico non ci sono alberi né lampioni: si mette solo quello che
   * si vede. Tutto nello strato dei dettagli dei riquadri e fuori dalla carreggiata (e dai tratti a piedi):
   * dove nel diorama la via passa più vicina che nella realtà, l'oggetto si sposta di quel poco che serve.
   */
  arredo() {
    const C = (h) => new THREE.Color(h), { iron } = this.col;
    const grey = C('#7d7f7c'), brass = C('#c9a23a'), basin = C('#d9d0bd'), grate = C('#3a3836'), marble = C('#ece6d8');
    const lawn = C('#7f9a4c'), curb = C('#e3d8bf'), hedge = C('#4f6b35'), bronze = C('#4a3d2e'), stoneC = C('#d6c7a4');
    const leaves = [C('#5f7f3a'), C('#56753a'), C('#6a8a44')], olive = [C('#95a070'), C('#87935f'), C('#a0a97b')], trunk = C('#6e5b45');
    /** Il punto libero più vicino a p (entro `max` m): fuori dalle vie di almeno `r`, fuori dalle case e dal canyon. */
    const spot = (p, r, max = 4) => {
      for (let d = 0; d <= max; d += 0.4) {
        for (let k = 0; k < (d ? 20 : 1); k++) {
          const a = (k / 20) * TAU, e = p[0] + Math.cos(a) * d, n = p[1] + Math.sin(a) * d;
          if (this.net.conformerClearance(e, n) > r && !Buildings.occupied(e, n) && Ravine.locate(e, n).t >= 1
            && [0, 1, 2, 3].every((q) => !Buildings.occupied(e + Math.cos(q * 1.571) * r * 0.7, n + Math.sin(q * 1.571) * r * 0.7))) return [e, n];
        }
      }
      return null;
    };
    /** Verso la via più vicina (per girare rubinetti e panchine). */
    const toRoad = (p) => {
      const c = this.net.closestSample(p[0], p[1]), dx = c.edge.samples[c.i * 3] - p[0], dn = -c.edge.samples[c.i * 3 + 2] - p[1], l = Math.hypot(dx, dn) || 1;
      return [dx / l, dn / l];
    };
    const cyl = (f, r0, r1, h, color, x, y, z, seg = 8) => f.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y + h / 2, z);
    this.arredoCount = { fontanine: 0, panchine: 0, alberi: 0, lampioni: 0, paletti: 0 };

    // 1. Fontanine dell'Acquedotto Pugliese (6 nodi OSM amenity=drinking_water; forma dalla foto di Commons in
    //    Calata Grotte San Michele e da Street View in Piazza della Repubblica): colonnina di ghisa grigia con
    //    cupoletta e pomello, fascia con la scritta, rubinetto d'ottone, pulsante sul fianco, coppa tonda a metà
    //    altezza, vasca quadra di pietra con la griglia.
    for (const p0 of [[116, -124], [282, -4], [420, -24], [48, 182], [15, -82], [144, 223]]) {
      const p = spot(p0, 1.0, 4);
      if (!p) continue;
      const tb = this.near(p), f = wallFrame(tb, p, toRoad(p)), y = Terrain.heightAt(...p);
      f.box(1.15, 0.14, 1.15, basin, 0, y - 0.06, 0);                         // vasca quadra
      f.box(0.95, 0.03, 0.95, C('#a9a08d'), 0, y + 0.06, 0);                  // fondo
      f.box(0.42, 0.02, 0.26, grate, 0, y + 0.085, 0.22);                     // griglia
      cyl(f, 0.13, 0.15, 0.14, grey, 0, y + 0.06, -0.3);                      // zoccolo della colonnina
      cyl(f, 0.085, 0.095, 1.0, grey, 0, y + 0.2, -0.3);                      // colonna
      cyl(f, 0.105, 0.105, 0.16, grey.clone().multiplyScalar(0.92), 0, y + 1.02, -0.3);   // fascia con la scritta
      cyl(f, 0.13, 0.13, 0.04, grey, 0, y + 1.2, -0.3);                       // tesa della cupoletta
      f.add(new THREE.SphereGeometry(0.1, 8, 4, 0, TAU, 0, Math.PI / 2), grey, 0, y + 1.24, -0.3);
      f.add(new THREE.SphereGeometry(0.035, 6, 4), grey, 0, y + 1.37, -0.3);  // pomello
      f.box(0.035, 0.035, 0.16, brass, 0, y + 0.9, -0.16);                    // rubinetto d'ottone
      f.box(0.03, 0.06, 0.03, brass, 0, y + 0.86, -0.08);
      cyl(f, 0.03, 0.03, 0.05, iron, 0.11, y + 0.88, -0.3, 6);               // pulsante sul fianco
      cyl(f, 0.16, 0.09, 0.12, grey, 0, y + 0.42, -0.12, 10);                 // coppa tonda
      this.arredoCount.fontanine++;
    }

    // 2. Belvedere «la porticina» del Piaggio: le panchine e i paletti sono ora costruiti su misura con il piazzale,
    //    la ringhiera a pilastri e il muro della Porticina in Details.dirupoCattedrale (lavoro-mappa, 08/12/2026).
    const pal = (p, h = 0.75) => {
      const f = wallFrame(this.near(p), p, [1, 0]), y = Terrain.heightAt(...p);
      f.box(0.24, h, 0.24, stoneC, 0, y - 0.05, 0);
      f.add(new THREE.ConeGeometry(0.17, 0.14, 4).rotateY(Math.PI / 4), stoneC, 0, y + h + 0.02, 0);
      this.arredoCount.paletti++;
    };

    // 3. Davanti alla Cattedrale (committente; satellite e Street View): sul lato sud di Piazza Benedetto XIII,
    //    davanti al Vescovado, un'aiuola rettangolare col bordo di siepe e cinque alberelli dalle chiome
    //    potate che si toccano, e un lampione a palo. Dentro la piazza pedonale (OSM w385146363).
    {
      const c = [52.5, -22.5], u = [0.999, 0.05], v = [-u[1], u[0]], L = 18, W = 5.4;
      const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([a, b]) => {
        const e = c[0] + u[0] * a * L / 2 + v[0] * b * W / 2, n = c[1] + u[1] * a * L / 2 + v[1] * b * W / 2;
        return this.net.conformerClearance(e, n) > 1 && !Buildings.occupied(e, n);
      });
      if (ok) {
        const tb = this.near(c), f = wallFrame(tb, c, v), y = Terrain.heightAt(...c);
        f.box(L, 0.3, W, curb, 0, y - 0.1, 0);
        f.box(L - 0.3, 0.06, W - 0.3, lawn, 0, y + 0.2, 0);
        for (const s of [-1, 1]) {                                            // bordo di siepe
          f.box(L - 0.4, 0.55, 0.45, hedge, 0, y + 0.2, s * (W / 2 - 0.4));
          f.box(0.45, 0.55, W - 1.2, hedge, s * (L / 2 - 0.4), y + 0.2, 0);
        }
        // blocco 4.13: gli alberi sono il filare a parallelepipedo di VIE_ALBERI (8, 13 e 18 P.za Benedetto XIII, ott 2025)
        this.lampPost([c[0] - v[0] * (W / 2 + 0.6), c[1] - v[1] * (W / 2 + 0.6)], 1);
      }
    }

    // 4. Statua di Benedetto XIII (OSM w411137523, Street View ottobre 2025): il papa in bronzo, benedicente,
    //    su un piedistallo di pietra con l'iscrizione, sopra due gradini, nel recinto di catene su paletti di pietra.
    {
      const p = spot([41, -3.6], 1.6, 2);
      if (p) {
        const tb = this.near(p), f = wallFrame(tb, p, [0.2, -0.98]), y = Terrain.heightAt(...p);   // guarda la piazza
        f.box(2.8, 0.2, 2.8, stoneC, 0, y - 0.05, 0);
        f.box(2.2, 0.2, 2.2, stoneC.clone().multiplyScalar(1.04), 0, y + 0.15, 0);
        f.box(0.95, 1.25, 0.95, C('#cdbd98'), 0, y + 0.35, 0);               // piedistallo
        f.box(1.1, 0.12, 1.1, stoneC, 0, y + 1.55, 0);                        // cornice
        f.box(0.55, 0.4, 0.02, C('#8d7c5e'), 0, y + 0.75, 0.48);              // iscrizione
        const yb = y + 1.67;
        f.add(new THREE.CylinderGeometry(0.2, 0.36, 1.3, 8), bronze, 0, yb + 0.65, 0);     // veste lunga
        f.add(new THREE.CylinderGeometry(0.16, 0.31, 0.32, 8), bronze, 0, yb + 1.44, 0);   // mozzetta sulle spalle
        f.add(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6), bronze, 0, yb + 1.63, 0);    // collo
        f.add(new THREE.IcosahedronGeometry(0.13, 1), bronze, 0, yb + 1.78, 0.01);         // testa
        f.add(new THREE.SphereGeometry(0.1, 8, 3, 0, TAU, 0, Math.PI / 2), bronze, 0, yb + 1.84, -0.01);   // zucchetto
        f.add(new THREE.BoxGeometry(0.09, 0.4, 0.09).rotateX(-0.75), bronze, 0.22, yb + 1.5, 0.15);       // braccio alzato che benedice
        f.add(new THREE.BoxGeometry(0.06, 0.13, 0.04), bronze, 0.22, yb + 1.74, 0.31);
        f.add(new THREE.BoxGeometry(0.08, 0.36, 0.08).rotateX(-0.3), bronze, -0.2, yb + 1.2, 0.12);       // l'altro braccio
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {         // paletti e catene del recinto
          f.box(0.2, 0.7, 0.2, stoneC, a * 1.55, y - 0.05, b * 1.55);
        }
        for (const s of [-1, 1]) {
          f.box(3.1, 0.04, 0.04, iron, 0, y + 0.45, s * 1.55);
          f.box(0.04, 0.04, 3.1, iron, s * 1.55, y + 0.45, 0);
        }
      }
    }

    // 5. Piazza della Repubblica (Street View maggio 2025, dalla fontanina verso ovest-sud-ovest; l'aiuola non è
    //    in OSM: posizione dal satellite): aiuola rialzata col prato e due ulivi, cubi di pietra, fioriere tonde
    //    verdi, un lampione a palo a due bracci; lungo Via Libertà una fila di fioriere grigie con gli arbusti.
    {
      const c = spot([277, -4], 4.6, 3);
      if (c) {
        const tb = this.near(c), f = wallFrame(tb, c, [1, 0]), y = Terrain.heightAt(...c);
        f.box(7, 0.5, 6, curb, 0, y - 0.1, 0);
        f.box(6.7, 0.06, 5.7, lawn, 0, y + 0.4, 0);
        for (const [x, z, sd] of [[-1.4, 1.2, 3], [1.6, -1.1, 8]]) {          // gli ulivi: tronco storto, chioma a ciuffi argentati
          const r = rng(sd), t1 = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 6); t1.rotateZ(0.16);
          f.add(t1, trunk, x, y + 1.4, z);
          for (let k = 0; k < 6; k++) {
            const a = k * 2.4, d = k ? 1.1 + r() * 0.7 : 0, g = new THREE.IcosahedronGeometry(0.95 + r() * 0.4, 0);
            g.scale(1, 0.65, 1);
            f.add(g, olive[k % 3], x + Math.cos(a) * d, y + 3.1 + r() * 0.8 - d * 0.2, z + Math.sin(a) * d);
          }
          this.arredoCount.alberi++;
        }
        for (const [x, z] of [[4.6, -1.5], [4.6, 0.5], [5.6, 2.4], [3.2, 4.0]]) {   // cubi di pietra
          const e = c[0] + x, n = c[1] + z;
          if (this.net.conformerClearance(e, n) > 0.6 && !Buildings.occupied(e, n)) f.box(0.5, 0.5, 0.5, marble, x, Terrain.heightAt(e, n) - 0.02, z);
        }
        for (const [x, z] of [[-4.6, -2.8], [-4.4, 3.0]]) {                     // fioriere tonde verdi
          const e = c[0] + x, n = c[1] + z;
          if (this.net.conformerClearance(e, n) < 0.9 || Buildings.occupied(e, n)) continue;
          const yy = Terrain.heightAt(e, n);
          cyl(f, 0.5, 0.42, 0.55, C('#3f5a43'), x, yy, z, 10);
          const g = new THREE.IcosahedronGeometry(0.5, 0); g.scale(1, 0.7, 1); f.add(g, leaves[1], x, yy + 0.75, z);
        }
        this.lampPost([c[0] + 4.2, c[1] - 3.6], 2);
      }
      // fioriere grigie lungo Via Libertà (tratto a piedi), dal lato con più posto
      const lib = this.net.edges.find((e) => e.name === 'Via Libertà');
      if (lib) {
        const S = lib.samples;
        for (let s = 4; s < Math.min(lib.length, 40); s += 4.5) {
          const i = Math.round(s / lib.step), k = i * 3, e = S[k], n = -S[k + 2];
          const k2 = Math.min(lib.count, i + 1) * 3, te = S[k2] - S[k], tn = -(S[k2 + 2] - S[k + 2]), l = Math.hypot(te, tn) || 1;
          for (const sd of [1, -1]) {
            const d = lib.width / 2 + 0.75, pe = e - tn / l * d * sd, pn = n + te / l * d * sd;
            if (this.net.conformerClearance(pe, pn) < 0.45 || Buildings.occupied(pe, pn)) continue;
            const f = wallFrame(this.near([pe, pn]), [pe, pn], [-tn / l * sd, te / l * sd]), yy = Terrain.heightAt(pe, pn);
            f.box(0.5, 0.5, 1.1, C('#9a9894'), 0, yy - 0.02, 0);
            const g = new THREE.IcosahedronGeometry(0.42, 0); g.scale(0.9, 0.75, 1.5); f.add(g, leaves[(i + 1) % 3], 0, yy + 0.75, 0);
            break;
          }
        }
      }
    }

    // 6. Via Fontana la Stella, in fondo verso il ponte (Street View ottobre 2025, civico 44): tre alberi
    //    sul marciapiede nord.
    for (const p0 of [[102, 338.5], [111, 339], [120, 338.5]]) {
      const p = spot(p0, 1.4, 2);
      if (!p) continue;
      this.tree(this.near(p), p[0], p[1], 6.5, 1.7, trunk, leaves, Math.round(p[0]));
      this.arredoCount.alberi++;
    }

    // 7. Via Vittorio Veneto (Street View ottobre 2025): lampioni a palo in ghisa nera, alternati sui due lati
    //    dove c'è posto, e paletti di pietra agli angoli degli incroci.
    const vv = this.net.edges.filter((e) => e.name === 'Via Vittorio Veneto');
    let side = 1;
    for (const edge of vv) {
      const S = edge.samples;
      for (let s = 8; s < edge.length - 6; s += 24) {
        const i = Math.round(s / edge.step), k = i * 3, e = S[k], n = -S[k + 2];
        const k2 = Math.min(edge.count, i + 1) * 3, te = S[k2] - S[k], tn = -(S[k2 + 2] - S[k + 2]), l = Math.hypot(te, tn) || 1;
        for (const sd of [side, -side]) {
          const d = edge.width / 2 + 0.5, pe = e - tn / l * d * sd, pn = n + te / l * d * sd;
          if (this.net.conformerClearance(pe, pn) < 0.35 || Buildings.occupied(pe, pn) || Buildings.occupied(pe - tn / l * 0.4 * sd, pn + te / l * 0.4 * sd)) continue;
          this.lampPost([pe, pn], 1, [tn / l * sd, -te / l * sd]);
          side = -sd;
          break;
        }
      }
    }
    const nodes = new Set(vv.flatMap((e) => [e.a, e.b]).filter((N) => N.edges.length >= 3));
    for (const N of nodes) {
      const dirs = N.edges.map((e) => { const h = this.net.headingOut(e, e.a === N ? 1 : -1); return Math.atan2(h.z, h.x); }).sort((a, b) => a - b);
      dirs.forEach((a, k) => {
        const b = k + 1 < dirs.length ? dirs[k + 1] : dirs[0] + TAU, m = (a + b) / 2, r = N.plaza + 0.9;
        const pe = N.e + Math.cos(m) * r, pn = N.n - Math.sin(m) * r;
        if (this.net.conformerClearance(pe, pn) > 0.3 && !Buildings.occupied(pe, pn) && b - a > 0.6) pal([pe, pn], 0.6);
      });
    }
  },
};

export { metodiCentroStorico };
