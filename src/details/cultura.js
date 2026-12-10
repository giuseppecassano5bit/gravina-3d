// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { Plane, TAU } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiCultura = {

  /**
   * LUOGHI DELLA CULTURA (blocco N7: cinema, teatri, musei e biblioteche):
   *  - Cinema Teatro Mastrogiacomo, Cinema Teatro Centrone e Teatro Vida: funzioni a parte (blocco 4.10);
   *  - Fondazione Pomarici Santomasi (Via Museo 20): grande portone bugnato, stemma nobiliare scolpito, balcone nobile;
   *  - Gravina Sotterranea (Via Meucci / Rione Piaggio): portale ad arco in conci di tufo, cancellata, lanterna e targa in pietra;
   *  - Biblioteca Finia (Piazza Benedetto XIII): portale in pietra e targa storica.
   */
  luoghiCultura(tops) {
    const C = (h) => new THREE.Color(h), { light, iron, stone } = this.col;
    const gold = C('#cca84a'), dark = C('#202226'), glass = C('#3a4a58'), wood = C('#4a3525'), tufo = C('#d9caa5');

    // 1–3. Cinema Teatro Mastrogiacomo, Cinema Teatro Centrone e Teatro Vida (blocco 4.10: rifatti da foto e Street View)
    this.mastrogiacomo();
    this.centrone();
    this.teatroVida();

    // 4. FONDAZIONE PALAZZO POMARICI SANTOMASI (Via Museo 20). Blocco 4.11, Street View ottobre 2025 (pano «20 Via Museo»):
    // portale ad arco liscio con le lesene e la chiave, portone chiodato, balcone con la ringhiera; niente bugnato né stemma.
    // Il portale sta all'estremità ovest del fronte su Via Museo (civico 20: Google e Overture a [134.5, 119.6]), non più 17 m
    // più a est: x0 lo sposta lungo il muro (che ha il centro a [140.4, 120.4]).
    // lavoro-mappa (Earth da sud, 08/12/2026): il portale va a filo dello spigolo ovest del muro (x0 = −3,3; il muro è lungo 10 m):
    // più in là uscirebbe su Via Museo (simula). La porta-finestra alta contata su Earth a e = 134,1 sta in EARTH_FACCIATE.
    const santomasiWall = this.wallNear([140.4, 120.4], 3), x0 = -3.3;
    if (santomasiWall) {
      const tb = this.near(santomasiWall.M), f = this.frame(santomasiWall, tb), y = f.ground, { M, n } = santomasiWall;
      this.keepOut.push({ M: [M[0] - n[1] * x0, M[1] + n[0] * x0], n, half: 1.9, top: y + 6 });   // niente finestre sul portale
      const arch = (w, h, d) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 8 }); };
      f.add(arch(2.8, 3.8, 0.25), tufo, x0, y, 0.15);
      f.add(arch(2.1, 3.4, 0.12), wood, x0, y, 0.18);
      for (const s of [-1, 1]) f.box(0.32, 3.9, 0.12, tufo, x0 + s * 1.55, y, 0.2);   // lesene ai lati dell'arco
      f.box(0.3, 0.45, 0.2, tufo, x0, y + 3.5, 0.3);                               // chiave dell'arco
      f.box(3.2, 0.25, 0.95, stone, x0, y + 4.6, 0.55);                            // balcone con la ringhiera
      f.box(3.2, 1.0, 0.08, iron, x0, y + 4.85, 0.95);
      for (const s of [-1, 1]) f.box(0.08, 1.0, 0.95, iron, x0 + s * 1.55, y + 4.85, 0.55);
    }

    // 5. GRAVINA SOTTERRANEA (Via Meucci 10): blocco 4.11, tolto il portale con cancello e lanterna. In Via Meucci non passa
    // Street View (solo foto degli interni) e nessuna foto mostra l'ingresso: resta la scheda.

    // 6. BIBLIOTECA FINIA (Piazza Benedetto XIII, edificio 121): Street View ottobre 2025, scritta «BIBLIOTECA FINIA» sotto l'orologio
    const finiaWall = this.wallNear([108.8, -22.6], 3) ?? this.wallNear([104.7, -31.8], 3);
    if (finiaWall) {
      const tb = this.near(finiaWall.M), f = this.frame(finiaWall, tb), y = f.ground;
      const top = tops.get('#' + finiaWall.index)?.top ?? y + 9.8;
      const L = finiaWall.len, H = top - y;
      this.keepOut.push({ M: finiaWall.M, n: finiaWall.n, half: L / 2 + 0.3, top: top + 4.5 });
      const stoneLight = C('#eee5d0'), stoneWarm = C('#dfcaa5'), goldBronze = C('#4a3b2c'), creamClock = C('#faf6ed');

      // Paramento principale in pietra chiara levigata
      f.box(L - 0.05, H, 0.10, stoneLight, 0, y, 0.05);
      f.box(L + 0.15, 0.35, 0.30, stoneWarm, 0, top - 0.35, 0.15); // cornicione marcapiano superiore
      f.box(L + 0.05, 0.20, 0.20, stoneWarm, 0, y + 4.1, 0.10);   // fascia marcapiano intermedia

      // Scalinata d'onore in pietra a 4 gradini che scendono verso la piazza
      const stepW = 3.6, stepD = 0.32, stepH = 0.16;
      for (let s = 0; s < 4; s++) {
        f.box(stepW + (3 - s) * 0.35, stepH, stepD * (4 - s), stoneLight, 0, y - (s + 1) * stepH + 0.64, (stepD * (4 - s)) / 2 + 0.08);
      }

      // Portale barocco monumentale al piano terra
      f.box(2.3, 3.2, 0.18, stoneWarm, 0, y + 0.64, 0.12);
      f.box(1.7, 2.8, 0.08, wood, 0, y + 0.64, 0.16);
      f.box(2.7, 0.40, 0.32, stoneWarm, 0, y + 3.84, 0.16); // architrave modanata a orecchie

      // Grande stemma/cartiglio barocco scolpito in rilievo sopra il portale
      f.box(0.85, 1.10, 0.22, stoneWarm, 0, y + 4.40, 0.20);
      f.box(0.65, 0.85, 0.10, stoneLight, 0, y + 4.40, 0.28);   // blocco 4.11: lo stemma è di pietra (Street View ottobre 2025)
      f.add(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12).rotateX(Math.PI / 2), stoneWarm, 0, y + 5.0, 0.24);

      // 3 finestre centinate barocche al piano superiore con conchiglie scolpite
      const archWin = (w, h, d) => {
        const sh = new THREE.Shape();
        sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2);
        sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath();
        return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 10 });
      };
      for (const [wx, wy] of [[-2.3, y + 4.6], [0, y + 5.1], [2.3, y + 4.6]]) {
        // Mostra in pietra modanata e finestra archivoltata
        f.add(archWin(1.35, 2.3, 0.16), stoneWarm, wx, wy, 0.09);
        f.add(archWin(1.05, 2.0, 0.08), glass, wx, wy + 0.08, 0.14);
        f.box(1.55, 0.18, 0.32, stoneWarm, wx, wy, 0.16); // davanzale
        // Conchiglia barocca scolpita sotto il davanzale
        f.add(new THREE.CylinderGeometry(0.38, 0.12, 0.20, 12).rotateX(Math.PI / 2), stoneWarm, wx, wy - 0.22, 0.18);
        f.box(0.50, 0.12, 0.24, stoneWarm, wx, wy - 0.34, 0.16);
      }

      // Fastigio barocco sommitale (frontone mistilineo curvilineo)
      const gableH = 2.4;
      const shGable = new THREE.Shape();
      shGable.moveTo(-L / 2 + 0.4, 0);
      shGable.bezierCurveTo(-L / 4, 0.4, -L / 4, gableH * 0.7, -1.3, gableH * 0.95);
      shGable.lineTo(1.3, gableH * 0.95);
      shGable.bezierCurveTo(L / 4, gableH * 0.7, L / 4, 0.4, L / 2 - 0.4, 0);
      shGable.closePath();
      f.add(new THREE.ExtrudeGeometry(shGable, { depth: 0.20, bevelEnabled: false, curveSegments: 12 }), stoneLight, 0, top, 0.08);

      // Due pinnacoli a sfera su basamento agli spigoli del fastigio
      for (const s of [-1, 1]) {
        const px = s * (L / 2 - 0.5);
        f.box(0.40, 0.35, 0.40, stoneWarm, px, top, 0.14);
        f.add(new THREE.SphereGeometry(0.22, 10, 10), stoneWarm, px, top + 0.45, 0.14);
      }

      // Arcata cieca e grande orologio circolare
      f.add(new THREE.CylinderGeometry(1.05, 1.05, 0.22, 24).rotateX(Math.PI / 2), stoneWarm, 0, top + gableH * 0.45, 0.16);
      f.add(new THREE.CylinderGeometry(0.85, 0.85, 0.10, 24).rotateX(Math.PI / 2), creamClock, 0, top + gableH * 0.45, 0.24);
      // Lancette orologio scure
      f.box(0.06, 0.55, 0.04, dark, 0, top + gableH * 0.45 + 0.15, 0.28);
      f.box(0.38, 0.06, 0.04, dark, 0.12, top + gableH * 0.45, 0.28);

      // Campanile a vela centrale sommitale con campana in bronzo
      const bellH = 2.1, bellW = 2.4, bellY = top + gableH * 0.92;
      f.box(bellW, 0.25, 0.32, stoneWarm, 0, bellY, 0.14); // basamento
      f.box(0.45, bellH, 0.28, stoneWarm, -bellW / 2 + 0.22, bellY + 0.1, 0.14); // spalla sinistra
      f.box(0.45, bellH, 0.28, stoneWarm, bellW / 2 - 0.22, bellY + 0.1, 0.14);  // spalla destra
      // Arco superiore campanile a vela
      const shBellArch = new THREE.Shape();
      shBellArch.moveTo(-bellW / 2, 0); shBellArch.lineTo(bellW / 2, 0);
      shBellArch.bezierCurveTo(bellW / 4, 0.7, -bellW / 4, 0.7, -bellW / 2, 0);
      f.add(new THREE.ExtrudeGeometry(shBellArch, { depth: 0.28, bevelEnabled: false, curveSegments: 8 }), stoneWarm, 0, bellY + bellH, 0.14);
      // Campanella in bronzo appesa al centro del fornice
      f.box(0.06, 0.60, 0.06, iron, 0, bellY + bellH - 0.25, 0.22); // perno / fune
      f.add(new THREE.CylinderGeometry(0.14, 0.28, 0.55, 12), goldBronze, 0, bellY + bellH - 0.55, 0.22); // campana
    }
  },

  /**
   * CINEMA TEATRO MASTROGIACOMO (Piazza Scacchi 23; blocco 4.10, dalla foto del committente e da Street View, ottobre 2025).
   * È la facciata razionalista della ricostruzione in cemento armato (1939–1941, fonti nel README), larga circa 11 m sul tratto
   * nord del lato dell'isolato che guarda la piazza (da tre panorami di Street View: n ≈ 35,5–46,5). Da sinistra: la lesena
   * chiara scanalata con la porta di tavole; sull'intonaco rosa i due tondi con le barre, la cornice rialzata con le feritoie
   * quadrate a «L» e la finestra a nastro appena sporgente (oblò e losanghe in alto, vetri a riquadri sotto); la pensilina
   * sottile per tutta la larghezza coi fari; al piano terra l'intonaco più scuro sullo zoccolo grigio, con due porte a
   * sopraluce, due specchiature murate e al centro l'ingresso nel portale di pietra grigia. Il cornicione supera di poco i
   * tetti dell'isolato, come nella foto.
   */
  mastrogiacomo() {
    const w = this.wallNear([422.9, 41.0], 3);
    if (!w) return;
    const C = (h) => new THREE.Color(h), M = this.alongWall(w, [422.9, 41.0]);
    const f = this.frame({ M, n: w.n }, this.near(M)), y = f.ground;
    const big = wallFrame(Tiles.builderAt(...M, 'edifici'), M, w.n);          // intonaci e cornicione: anche da lontano
    const L = 11.2, H = 13.0, top = y + H, xl = -L / 2 + 0.475;
    const rosa = C('#ebc6b5'), lesena = C('#f0e2ce'), basso = C('#dca28b'), zoccolo = C('#9a9690'), cornice = C('#f0dbcb');
    const telaio = C('#55585a'), vetro = C('#bfd1ca'), vetroAlto = C('#d3ddd6'), legno = C('#8a6646'), tavole = C('#9c8566');
    const pietra = C('#8a8c8e'), murato = C('#d09c87'), buio = C('#26231f'), pensilina = C('#ece8df');
    this.keepOut.push({ M, n: w.n, half: L / 2 + 0.2, top: top + 1 });

    // intonaci: lesena chiara a sinistra, rosa sopra la pensilina, terracotta sotto, zoccolo grigio; cornicione in cima
    big.box(0.95, H - 0.7, 0.2, lesena, xl, y - 0.3, 0.1);
    big.box(L - 0.95, H - 3.9, 0.1, rosa, 0.475, y + 3.9, 0.05);
    big.box(L - 0.95, 4.2, 0.12, basso, 0.475, y - 0.3, 0.06);
    big.box(L - 0.9, 1.15, 0.18, zoccolo, 0.475, y - 0.3, 0.09);
    big.box(L - 0.85, 0.3, 0.6, cornice, 0.475, top - 0.3, -0.18);

    // lesena: scanalature orizzontali e la porta di tavole in basso
    for (let h = 3.4; h < H - 1.0; h += 0.6) f.box(0.97, 0.05, 0.04, C('#cbb79f'), xl, y + h, 0.215);
    f.box(0.72, 2.45, 0.05, tavole, xl, y + 0.02, 0.225);
    for (const dx of [-0.18, 0.06, 0.24]) f.box(0.03, 2.4, 0.03, buio, xl + dx, y + 0.04, 0.255);

    // due tondi con le barre orizzontali, a sinistra
    for (const h of [7.0, 9.65]) {
      f.add(new THREE.TorusGeometry(0.62, 0.07, 4, 20), cornice, -3.6, y + h, 0.14);
      for (const dy of [-0.26, 0, 0.26]) f.box(2 * Math.sqrt(0.62 ** 2 - dy ** 2) - 0.08, 0.06, 0.05, cornice, -3.6, y + h + dy - 0.03, 0.13);
    }

    // cornice rialzata (in alto e lungo il lato sinistro della finestra) con le feritoie quadrate a «L»
    f.box(8.2, 2.3, 0.08, cornice, 1.1, y + 9.75, 0.14);
    f.box(0.5, 3.85, 0.08, cornice, -2.75, y + 5.9, 0.14);
    for (const x of [1.45, 1.97, 2.5, 3.03, 3.56, 4.1]) f.box(0.26, 0.26, 0.04, buio, x, y + 11.3, 0.19);
    for (const x of [-2.2, -1.72]) f.box(0.26, 0.26, 0.04, buio, x, y + 10.45, 0.19);
    for (const h of [8.6, 7.95, 7.3]) f.box(0.26, 0.26, 0.04, buio, -2.75, y + h, 0.19);

    // finestra a nastro, appena sporgente: oblò e losanghe nella fascia alta, vetri a riquadri sotto
    const wx = 2.41, ww = 5.34;
    f.box(ww + 0.1, 2.95, 0.34, telaio, wx, y + 6.65, 0.17);
    for (const h of [6.6, 9.55]) f.box(ww + 0.3, 0.1, 0.46, cornice, wx, y + h, 0.23);
    f.box(ww - 0.14, 2.05, 0.03, vetro, wx, y + 6.75, 0.355);
    for (let k = 1; k < 8; k++) f.box(0.05, 2.05, 0.03, telaio, wx - ww / 2 + (k * ww) / 8, y + 6.75, 0.375);
    for (const h of [7.43, 8.1]) f.box(ww - 0.14, 0.05, 0.03, telaio, wx, y + h, 0.375);
    f.box(ww - 0.14, 0.6, 0.03, vetroAlto, wx, y + 8.88, 0.355);
    for (let k = 1; k < 4; k++) f.box(0.05, 0.6, 0.03, telaio, -0.26 + k * 0.55, y + 8.88, 0.375);
    for (let k = 0; k < 5; k++) {
      const x = 2.02 + k * 0.65, losanga = k % 2 === 1;
      f.add(losanga ? new THREE.BoxGeometry(0.46, 0.46, 0.03).rotateZ(Math.PI / 4) : new THREE.TorusGeometry(0.26, 0.04, 4, 12), telaio, x, y + 9.18, 0.375);
      f.add(losanga ? new THREE.BoxGeometry(0.36, 0.36, 0.04).rotateZ(Math.PI / 4) : new THREE.CylinderGeometry(0.24, 0.24, 0.04, 12).rotateX(Math.PI / 2), vetro, x, y + 9.18, 0.39);
    }

    // pensilina sottile per tutta la larghezza, coi fari sopra
    f.box(L + 0.3, 0.12, 1.5, pensilina, 0, y + 4.15, 0.75);
    f.box(L + 0.3, 0.34, 0.08, pensilina, 0, y + 3.95, 1.5);
    f.box(L + 0.3, 0.06, 1.4, C('#b9b2a5'), 0, y + 4.09, 0.75);
    for (const x of [-4.1, -2.3, -1.0, 1.8, 4.1]) f.box(0.3, 0.22, 0.26, buio, x, y + 4.27, 0.35);

    // piano terra: porte a sopraluce ai lati, specchiature murate, ingresso al centro nel portale di pietra grigia
    for (const x of [-4.2, 4.65]) {
      f.box(0.9, 3.05, 0.05, pietra, x, y, 0.135);
      f.box(0.74, 2.35, 0.05, legno, x, y, 0.16);
      f.box(0.74, 0.55, 0.05, vetro, x, y + 2.42, 0.16);
    }
    for (const [x, w2] of [[-2.64, 1.76], [2.86, 2.08]]) {
      f.box(w2 + 0.14, 2.3, 0.03, cornice, x, y + 1.0, 0.135);
      f.box(w2, 2.12, 0.03, murato, x, y + 1.09, 0.15);
    }
    for (const s of [-1, 1]) f.box(0.25, 3.3, 0.16, pietra, -0.1 + s * 1.425, y, 0.2);
    f.box(3.1, 0.35, 0.16, pietra, -0.1, y + 2.95, 0.2);
    f.box(2.6, 2.95, 0.05, legno, -0.1, y, 0.17);
    f.box(0.06, 2.95, 0.03, buio, -0.1, y, 0.2);
    for (const h of [1.1, 2.2]) f.box(2.6, 0.06, 0.03, buio, -0.1, y + h, 0.2);
  },

  /**
   * CINEMA TEATRO CENTRONE (Via De Gasperi 14; blocco 4.10, Street View ottobre 2025 da tutti i lati e foto del committente).
   * Sta sul lato ovest di Via De Gasperi, nell'isolato tra Via XX Settembre e la via a sud (non sull'angolo con Via Milano,
   * dall'altra parte della strada). Il contorno OSM ha già i due corpi laterali sporgenti e il centro arretrato: agli angoli le
   * torri poligonali (zoccolo di pietra, finestre centinate, arcone cieco in alto, balconcini di ferro sulle facce laterali,
   * cornicione coi pinnacoli); al centro la loggia con la balaustra su due colonne doriche davanti al portone ad arco e in alto
   * la grande apertura vetrata nella cornice di pietra (fonti nel README). Dietro, la sala lunga col tetto a capanna color
   * ruggine (satellite) e i fianchi a finestre centinate su due ordini sotto il cornicione coi pinnacoli. Intonaco ocra chiaro.
   */
  centrone() {
    const w = this.wallNear([374.9, -182.3], 2);
    if (!w) return;
    const C = (h) => new THREE.Color(h);
    const ocra = C('#dccb9f'), ocraScuro = C('#cbb88c'), pietra = C('#a9a395'), colonna = C('#cfc8b7'), balaustra = C('#ddd5c2');
    const vetro = C('#3b4650'), legno = C('#4b3a2b'), ferro = this.col.iron, ruggine = C('#9b5b3d');
    const ring = DATA.pairs(GEO.buildings[w.index][3][0]);
    const O = [374.2, -193.3], u = [0.891, 0.455], v = [-0.455, 0.891];              // spigolo sud-est e assi dell'isolato
    const P = (uu, vv) => [O[0] + u[0] * uu + v[0] * vv, O[1] + u[1] * uu + v[1] * vv];
    const via = [0.982, -0.192];                                                      // normale del fronte su Via De Gasperi

    // torri poligonali agli angoli: ottagoni con le facce rivolte alla via ogni 45° (Street View)
    const Ht = 16.2, rot = (5 * Math.PI) / 72, ap = Math.cos(Math.PI / 8), fw = 2 * Math.sin(Math.PI / 8);
    for (const c of [[374.3, -174.4], [371.5, -190.0]]) {
      const r = 4.1, y = Terrain.heightAt(...c), tb = Tiles.builderAt(...c, 'edifici'), dtb = this.near(c);
      const prism = (rr, h, yb, col) => tb.addGeometry(new THREE.CylinderGeometry(rr, rr, h, 8).rotateY(rot).translate(c[0], yb + h / 2, -c[1]), col);
      prism(r, Ht + 0.8, y - 0.8, ocra);
      prism(r + 0.08, 1.4, y - 0.8, pietra);                        // zoccolo
      prism(r + 0.32, 0.45, y + Ht - 0.6, ocraScuro);               // cornicione
      prism(r + 0.1, 0.35, y + Ht - 0.15, ocra);                    // parapetto
      const faces = [];
      for (let m = 0; m < 8; m++) {
        const a = (m + 0.5) * (Math.PI / 4) + rot, nn = [Math.sin(a), -Math.cos(a)], Mf = [c[0] + nn[0] * r * ap, c[1] + nn[1] * r * ap];
        if (!Plane.contains(ring, Mf[0] + nn[0] * 0.6, Mf[1] + nn[1] * 0.6)) faces.push({ nn, Mf, dot: nn[0] * via[0] + nn[1] * via[1] });
        const b = m * (Math.PI / 4) + rot, V = [c[0] + Math.sin(b) * (r + 0.1), c[1] - Math.cos(b) * (r + 0.1)];
        if (!Plane.contains(ring, ...V)) tb.addGeometry(new THREE.BoxGeometry(0.34, 0.75, 0.34).translate(V[0], y + Ht + 0.55, -V[1]), ocraScuro);   // pinnacolo
      }
      const front = faces.reduce((a, b) => (b.dot > a.dot ? b : a), faces[0]);
      for (const F of faces) {
        const ff = wallFrame(dtb, F.Mf, F.nn), W = fw * r;
        ff.add(this.archGeo(W - 0.8, 5.4, 0.05), ocraScuro, 0, y + 9.4, 0);                // arcone cieco
        ff.add(this.archGeo(1.0, 2.3, 0.05), vetro, 0, y + 11.2, 0.05);                     // finestra alta
        ff.add(this.archGeo(1.4, 3.0, 0.04), ocraScuro, 0, y + 5.6, 0);                    // cornice della finestra di mezzo
        ff.add(this.archGeo(1.05, 2.6, 0.05), vetro, 0, y + 5.8, 0.04);
        if (F !== front) ff.add(this.archGeo(1.0, 2.2, 0.05), vetro, 0, y + 1.6, 0.04);     // piano terra (il fronte ha lo zoccolo pieno)
        if (F === front) continue;
        ff.box(1.6, 0.14, 0.75, pietra, 0, y + 11.05, 0.4);                                 // balconcino di ferro
        ff.box(1.6, 0.05, 0.05, ferro, 0, y + 12.1, 0.76);
        for (let x = -0.75; x <= 0.76; x += 0.25) ff.box(0.03, 0.9, 0.03, ferro, x, y + 11.2, 0.76);
        for (const s of [-1, 1]) ff.box(0.05, 0.05, 0.75, ferro, s * 0.78, y + 12.1, 0.4);
      }
    }

    // corpo centrale arretrato: loggia su due colonne doriche, portone ad arco, grande apertura vetrata nella cornice di pietra
    const Mc = [374.9, -182.3], fc = this.frame({ M: Mc, n: via }, this.near(Mc)), yc = fc.ground, Hc = 13.6;
    const ec = wallFrame(Tiles.builderAt(...Mc, 'edifici'), Mc, via);
    this.keepOut.push({ M: Mc, n: via, half: 5, top: yc + Hc + 1 });
    ec.box(9.0, Hc + 0.8, 6.0, ocra, 0, yc - 0.8, -2.98);                                   // volume, sopra il tetto dell'isolato
    ec.box(9.0, 1.3, 0.1, pietra, 0, yc - 0.6, 0.07);                                       // zoccolo
    ec.box(9.4, 0.5, 0.7, ocraScuro, 0, yc + Hc - 0.5, 0);                                  // cornicione
    ec.box(9.0, 0.6, 0.3, ocra, 0, yc + Hc, -0.15);                                         // parapetto coi pinnacoli
    for (const x of [-4.2, -1.5, 1.5, 4.2]) ec.box(0.32, 0.7, 0.32, ocraScuro, x, yc + Hc + 0.6, -0.15);
    for (let x = -4.3; x <= 4.31; x += 0.4) fc.box(0.16, 0.18, 0.2, ocraScuro, x, yc + Hc - 0.68, 0.2);   // dentelli
    for (const x of [-3.9, 3.9]) fc.box(0.6, Hc - 0.9, 0.14, ocraScuro, x, yc + 0.5, 0.09);              // lesene
    // portone ad arco con la lunetta a ventaglio
    fc.add(this.archGeo(3.0, 4.4, 0.08), pietra, 0, yc, 0.05);
    fc.add(this.archGeo(2.4, 4.0, 0.05), legno, 0, yc, 0.1);
    fc.box(2.4, 0.08, 0.03, C('#2c2219'), 0, yc + 2.76, 0.16);
    for (let k = 1; k < 6; k++) fc.add(new THREE.BoxGeometry(0.05, 1.12, 0.03).translate(0, 0.56, 0).rotateZ(((k - 3) * Math.PI) / 6), C('#2c2219'), 0, yc + 2.8, 0.16);
    // loggia: due colonne doriche sui piedistalli, balcone con la balaustra
    for (const s of [-1, 1]) {
      const x = s * 2.0;
      fc.box(1.0, 1.4, 1.0, pietra, x, yc - 0.2, 0.75);
      fc.add(new THREE.CylinderGeometry(0.34, 0.4, 3.5, 10), colonna, x, yc + 2.95, 0.75);
      fc.add(new THREE.CylinderGeometry(0.52, 0.36, 0.22, 10), colonna, x, yc + 4.81, 0.75);
      fc.box(1.0, 0.2, 1.0, colonna, x, yc + 4.92, 0.75);
    }
    fc.box(5.4, 0.42, 1.65, pietra, 0, yc + 5.12, 0.83);
    fc.box(5.4, 0.14, 0.24, balaustra, 0, yc + 5.54, 1.5);
    fc.box(5.5, 0.14, 0.3, balaustra, 0, yc + 6.36, 1.5);
    for (let x = -2.48; x <= 2.49; x += 0.33) fc.box(0.14, 0.68, 0.14, balaustra, x, yc + 5.68, 1.5);
    for (const s of [-1, 1]) {
      fc.box(0.3, 0.14, 1.4, balaustra, s * 2.6, yc + 6.36, 0.8);
      for (let z = 0.25; z < 1.4; z += 0.33) fc.box(0.14, 0.68, 0.14, balaustra, s * 2.6, yc + 5.68, z);
    }
    fc.add(this.archGeo(1.9, 3.3, 0.04), ocraScuro, 0, yc + 5.54, 0.02);                    // porta finestra sul balcone
    fc.add(this.archGeo(1.5, 2.95, 0.05), vetro, 0, yc + 5.6, 0.05);
    // grande apertura vetrata nella cornice di pietra, col montante, la traversa e i lobi in cima
    fc.add(this.archGeo(3.0, 4.2, 0.08), pietra, 0, yc + 8.6, 0.02);
    fc.add(this.archGeo(2.4, 3.8, 0.05), vetro, 0, yc + 8.8, 0.08);
    fc.box(0.07, 3.6, 0.03, pietra, 0, yc + 8.8, 0.14);
    fc.box(2.4, 0.07, 0.03, pietra, 0, yc + 11.4, 0.14);
    for (const a of [0.2, 0.5, 0.8]) fc.add(new THREE.TorusGeometry(0.3, 0.05, 4, 10), pietra, Math.cos(a * Math.PI) * 0.72, yc + 11.4 + Math.sin(a * Math.PI) * 0.72, 0.15);

    // sala: volume lungo dietro il corpo di facciata col tetto a capanna color ruggine; fianchi a finestre centinate
    const u0 = -40.9, u1 = -8.9, v0 = -0.03, v1 = 20.66, Hs = 12.6, rise = 3.0, o = 0.5, vm = (v0 + v1) / 2;
    const cs = P((u0 + u1) / 2, vm), tbs = Tiles.builderAt(...cs, 'edifici');
    const gs = Math.max(...[P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)].map((q) => Terrain.heightAt(...q)));
    tbs.addGeometry(new THREE.BoxGeometry(u1 - u0, Hs + 1.4, v1 - v0).rotateY(Math.atan2(u[1], u[0])).translate(cs[0], gs - 1.4 + (Hs + 1.4) / 2, -cs[1]), ocra);
    const Wp = (uu, vv, yy) => { const q = P(uu, vv); return [q[0], yy, -q[1]]; };
    const ye = gs + Hs, yr = ye + rise;
    tbs.quad(Wp(u0 - o, v0 - o, ye - 0.3), Wp(u1 + o, v0 - o, ye - 0.3), Wp(u1 + o, vm, yr), Wp(u0 - o, vm, yr), ruggine, null, [-v[0], 1.5, v[1]]);
    tbs.quad(Wp(u0 - o, v1 + o, ye - 0.3), Wp(u1 + o, v1 + o, ye - 0.3), Wp(u1 + o, vm, yr), Wp(u0 - o, vm, yr), ruggine, null, [v[0], 1.5, -v[1]]);
    tbs.tri(Wp(u0, v0, ye), Wp(u0, v1, ye), Wp(u0, vm, yr), ocra, null, [-u[0], 0, u[1]]);
    tbs.tri(Wp(u1, v0, ye), Wp(u1, v1, ye), Wp(u1, vm, yr), ocra, null, [u[0], 0, -u[1]]);
    for (const [vv, sg] of [[v0, -1], [v1, 1]]) {
      const nn = [v[0] * sg, v[1] * sg], Ms = P((u0 + u1) / 2, vv);
      this.keepOut.push({ M: Ms, n: nn, half: (u1 - u0) / 2 + 0.3, top: gs + Hs + 1 });
      wallFrame(tbs, Ms, nn).box(u1 - u0 + 0.4, 0.45, 0.5, ocraScuro, 0, ye - 0.45, 0);   // cornicione
      for (let k = 0; k < 7; k++) {
        const uu = u0 + 2.3 + (k * (u1 - u0 - 4.6)) / 6, Mw = P(uu, vv), fs = wallFrame(this.near(Mw), Mw, nn), yw = Terrain.heightAt(...Mw);
        fs.add(this.archGeo(1.8, 3.4, 0.04), ocraScuro, 0, yw + 6.9, 0);
        fs.add(this.archGeo(1.4, 3.0, 0.05), vetro, 0, yw + 7.1, 0.02);
        fs.add(this.archGeo(1.1, 2.2, 0.05), vetro, 0, yw + 2.4, 0.02);
        fs.box(0.32, 0.75, 0.32, ocraScuro, 0, ye + 0.0, 0.05);                               // pinnacolo sul cornicione
        if (k < 6) fs.box(0.5, Hs - 0.9, 0.12, ocraScuro, (u1 - u0 - 4.6) / 12, yw + 0.4, 0.06);   // lesena tra le campate
      }
    }
  },

  /**
   * TEATRO VIDA (Via Giardini 57; blocco 4.10, foto del committente e Street View, ottobre 2025): al piano terra della
   * palazzina sul lato est di Via Giardini, l'ingresso vetrato con l'insegna nera a lettere verdi (qui senza scritte),
   * l'insegna più piccola sopra, la tenda bianca; davanti l'aiuola con la palma, la bacheca degli spettacoli e i vasi coi fiori.
   */
  teatroVida() {
    const w = this.cityWallNear([450.3, 489.7], 2);
    if (!w) return;
    const C = (h) => new THREE.Color(h), M = this.alongWall(w, [450.3, 489.7]);
    const f = this.frame({ M, n: w.n }, this.near(M)), y = f.ground, tb = this.near(M);
    const nero = C('#1c1d1f'), verde = C('#7cc242'), bianco = C('#f2f0ea'), vetro = C('#3f4a52'), rosso = C('#c8382e');
    const at = (x, z) => [M[0] - w.n[1] * x + w.n[0] * z, M[1] + w.n[0] * x + w.n[1] * z];
    this.senzaGiardini.push({ c: at(0, 3), r: 9 });                                   // davanti all'ingresso: marciapiede e aiuola, non i giardinetti
    // ingresso vetrato nel telaio nero, insegna nera con il segno verde, insegna piccola sopra, tenda bianca
    f.box(2.4, 2.75, 0.1, nero, 0, y, 0.05);
    f.box(2.1, 2.5, 0.04, vetro, 0, y + 0.05, 0.11);
    f.box(0.06, 2.5, 0.03, nero, 0.35, y + 0.05, 0.14);
    f.box(3.6, 0.75, 0.16, nero, 0.1, y + 2.95, 0.08);
    f.box(0.95, 0.12, 0.03, bianco, -0.75, y + 3.25, 0.17);
    for (const [dx, a] of [[0.85, 0.42], [1.2, -0.42], [1.55, 0.42]]) f.box(0.1, 0.6, 0.03, verde, dx, y + 3.02, 0.17, a);
    f.box(2.2, 0.55, 0.1, nero, -0.6, y + 3.75, 0.05);
    f.box(0.8, 0.14, 0.03, rosso, -0.5, y + 3.95, 0.12);
    f.add(new THREE.BoxGeometry(2.5, 0.05, 1.0).rotateX(0.35), bianco, 0, y + 2.68, 0.5);
    f.box(2.5, 0.24, 0.03, bianco, 0, y + 2.27, 0.97);
    f.box(0.32, 0.4, 0.04, bianco, 1.65, y + 1.5, 0.04);                                      // targa
    // aiuola con la palma a sinistra dell'ingresso, bacheca degli spettacoli, vasi coi fiori rossi
    const curb = C('#cfc8b8'), prato = C('#4e6e34');
    f.box(3.6, 0.25, 3.4, curb, -1.8, y - 0.1, 3.5);
    f.box(3.4, 0.08, 3.2, prato, -1.8, y + 0.15, 3.5);
    const sh = Tiles.treeShapes(), [pe, pn] = at(-1.6, 3.4), g = Terrain.heightAt(pe, pn) + 0.2;
    Tiles.put(tb, sh.trunk, C('#7a5b3c'), pe, g - 0.2, pn, 2.2, 5.6, 2.2, 0.3);
    for (let k = 0; k < 8; k++) {
      const a = 0.3 + (k * TAU) / 8;
      Tiles.put(tb, sh.round, C(k % 2 ? '#5c7a34' : '#6b8838'), pe + Math.cos(a) * 1.5, g + 5.3, pn + Math.sin(a) * 1.5, 1.7, 0.22, 0.5, -a);
    }
    for (const s of [-1, 1]) f.box(0.07, 2.3, 0.07, C('#3a3c3f'), 0.6 + s * 0.45, y, 2.9);
    f.box(1.05, 1.85, 0.1, bianco, 0.6, y + 0.45, 2.9);
    f.box(0.85, 1.6, 0.03, C('#8a9a6a'), 0.6, y + 0.55, 2.965);
    f.box(0.85, 0.35, 0.03, C('#c9463d'), 0.6, y + 1.85, 2.98);
    for (const [x, z] of [[1.7, 1.0], [-3.9, 1.0]]) {
      f.add(new THREE.CylinderGeometry(0.28, 0.2, 0.5, 8), C('#d9d4c8'), x, y + 0.25, z);
      f.add(new THREE.IcosahedronGeometry(0.36, 0), C('#3f6b2f'), x, y + 0.75, z);
      f.add(new THREE.IcosahedronGeometry(0.2, 0), rosso, x + 0.1, y + 0.95, z + 0.15);
    }
  },
};

export { metodiCultura };
