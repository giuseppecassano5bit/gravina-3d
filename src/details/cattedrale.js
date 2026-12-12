// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Plane, TAU, clamp, hash2, lerp, rng } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { DirupoCattedrale, PENDIO, Ravine, Terrain } from '../terreno.js';
import { Buildings } from '../edifici.js';
import { SURF, Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiCattedrale = {

  /**
   * IL DIRUPO DIETRO LA CATTEDRALE (lavoro-mappa, 08/12/2026; viste 3D di Google Earth del committente, solo come riferimento;
   * il terreno è `DirupoCattedrale`, sezione 4): la parete di tufo sotto il ciglio con il parapetto della terrazza panoramica,
   * il sagrato rialzato lungo la facciata ovest che a nord finisce col balconcino a sbalzo sul dirupo (su un pilastro di
   * conci), i muraglioni del giardino murato del palazzo della Cola Cola sul pendio della gravina, gli alberi della conca.
   * Parete, muraglioni e pilastro nello strato degli edifici (si vedono anche da lontano), il resto nei dettagli.
   */
  dirupoCattedrale() {
    const D = DirupoCattedrale, C = (h) => new THREE.Color(h);
    const tufo = [C('#c9b48a'), C('#bfa97e'), C('#d2bf96')], conci = C('#d8c7a0'), cornice = C('#e6d9b8'), tetto = C('#cdbd97');
    const big = (e, n) => Tiles.builderAt(e, n, 'edifici');
    const seg = (A, B, step, fn) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / step)), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let j = 0; j < k; j++) fn(lerp(A[0], B[0], (j + 0.5) / k), lerp(A[1], B[1], (j + 0.5) / k), L / k, u, [u[1], -u[0]], j);
    };
    this.dirupo = { parete: 0, muri: 0, alberi: 0 };
    // una casa vera blocca la parete; il rudere 81 (sagoma grande quanto la conca) no
    const casa = (e, n) => Buildings.roofs.some((r) => !r.rudere && Plane.contains(r.pts, e, n));

    // 1. la parete di tufo sotto il ciglio (dove il salto supera 8 m) e il parapetto della terrazza panoramica
    for (let i = 0; i + 1 < D.CIGLIO.length; i++) {
      seg(D.CIGLIO[i], D.CIGLIO[i + 1], 2.2, (e, n, L, u, out, j) => {
        const H = D.depthAt(e);
        if (H < 8 || e < -36 || casa(e, n)) return;                          // a ovest il salto lo fanno i muraglioni del giardino
        // un blocco spesso quanto il salto della maglia del terreno (4,6 m): la faccia verso la conca è verticale, a strati di
        // tufo alti 3,2 m (alla stessa quota lungo tutta la parete) che sporgono e rientrano di poco, come le pareti della gravina
        const K = Buildings.cappellone;
        const w = 4.6, lo = D.TOP - H * 0.64 - 1.2;
        // davanti alla cappella la roccia si ferma 3,5 m più in basso: il corpo ottagonale scende sullo sperone (viste di Earth)
        const cap = K && Math.hypot(e - out[0] * w / 2 - K.c[0], n - out[1] * w / 2 - K.c[1]) < K.A + w + 0.4;
        const yTop = cap ? D.TOP - 3.5 : D.TOP + 0.12;
        for (let y = lo, b = Math.floor(lo / 3.2); y < yTop - 0.02; b++) {
          const y1 = Math.min(yTop, (b + 1) * 3.2), jut = (hash2(b, i * 31 + j) - 0.5) * 0.5, ww = w + jut;
          const oe = e - out[0] * ww / 2, on = n - out[1] * ww / 2;
          big(oe, on).box(oe, on, y, L + 0.12, y1 - y, ww, u, tufo[((b % 3) + 3) % 3]);
          y = y1;
        }
        this.dirupo.parete++;
        // il parapetto sta sul ciglio; dove il vicolo v1329 corre lungo la terrazza si sposta sul blocco di tufo, fuori dalla via
        let k = 0.3;
        while (k > -1.8 && Terrain.conformer.clearance(e + out[0] * k, n + out[1] * k) < 0.55) k -= 0.3;
        if (e > -31 && e < -3 && k > -1.8 && !casa(e, n)) {
          this.near([e, n]).box(e + out[0] * k, n + out[1] * k, D.TOP - 0.1, L + 0.05, 0.95, 0.45, u, conci);
          this.near([e, n]).box(e + out[0] * k, n + out[1] * k, D.TOP + 0.85, L + 0.12, 0.1, 0.6, u, cornice);
        }
      });
    }

    // 2. il sagrato lungo la facciata ovest e, a nord, il balconcino sul dirupo
    const cat = DATA.building('Cattedrale');
    if (cat) {
      const outer = DATA.pairs(cat[3][0]);
      // la facciata ovest: il lato più lungo che guarda a ovest
      let W = null;
      for (let i = 0; i < outer.length; i++) {
        const P = outer[i], Q = outer[(i + 1) % outer.length], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        const mid = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
        if (L > 12 && mid[0] < Plane.centroid(outer)[0] - 15 && (!W || L > W.L)) W = { P, Q, L };
      }
      if (W) {
        let { P, Q, L } = W;
        if (P[1] > Q[1]) [P, Q] = [Q, P];                                  // da sud a nord
        const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], o = [-t[1], t[0]];   // o: verso ovest (fuori dalla facciata)
        const ow = o[0] < 0 ? o : [-o[0], -o[1]];
        const y0 = Terrain.heightAt(P[0] + ow[0] * 4, P[1] + ow[1] * 4), top = y0 + 0.85, wid = 2.6;
        // fin dove arriva a nord: fino al ciglio, poi 2,2 m a sbalzo
        let sEnd = L;
        for (let s = L; s < L + 30; s += 0.5) {
          const e = P[0] + t[0] * s + ow[0] * wid / 2, n = P[1] + t[1] * s + ow[1] * wid / 2;
          sEnd = s;
          if (D.floor(e, n)) break;
        }
        // blocco 6: il balconcino non va sul vicolo del belvedere (v1329): col terreno del DTM il sagrato è più alto e il suo
        // parapetto, prima nascosto sotto il piano stradale, sbucava sulla carreggiata; si accorcia finché i due angoli sono liberi
        const lontano = (e, n) => Terrain.conformer.clearance(e, n) > 0.5;
        let sBal = sEnd + 2.2;
        const libero = (s) => [wid, wid / 2, 0.3].every((k) => lontano(P[0] + t[0] * s + ow[0] * k, P[1] + t[1] * s + ow[1] * k));
        while (sBal > sEnd + 0.4 && !libero(sBal)) sBal -= 0.2;
        for (let s = 0.4; s < sBal; s += 2) {
          const s1 = Math.min(sBal, s + 2), sm = (s + s1) / 2, e = P[0] + t[0] * sm + ow[0] * wid / 2, n = P[1] + t[1] * sm + ow[1] * wid / 2;
          const over = sm > sEnd;
          if (!over && !this.free(e, n, 0.3) && !Buildings.occupied(e - ow[0] * wid / 2, n - ow[1] * wid / 2)) continue;
          if (!lontano(e + ow[0] * wid / 2, n + ow[1] * wid / 2) || !lontano(e - ow[0] * wid / 2, n - ow[1] * wid / 2)) continue;   // blocco 6
          const g = Terrain.heightAt(e, n);
          this.near([e, n]).box(e, n, over ? top - 0.45 : Math.min(g, y0) - 0.3, s1 - s + 0.03, over ? 0.45 : top - Math.min(g, y0) + 0.3, wid, t, conci);
          // parapetto sul lato esterno (con il varco dei gradini davanti al portale centrale), e in testa al balconcino
          const portal = Math.abs(sm - L / 2) < 2.2;
          const pe = e + ow[0] * (wid / 2 - 0.2), pn = n + ow[1] * (wid / 2 - 0.2);
          if (!portal && lontano(pe, pn)) this.near([e, n]).box(pe, pn, top, s1 - s + 0.03, 1.0, 0.35, t, cornice);
          else this.near([e, n]).box(e + ow[0] * (wid / 2 + 0.6), n + ow[1] * (wid / 2 + 0.6), y0 - 0.3, s1 - s, 0.75, 1.2, t, conci);   // gradini
          if (over && lontano(e - ow[0] * (wid / 2 - 0.2), n - ow[1] * (wid / 2 - 0.2))) this.near([e, n]).box(e - ow[0] * (wid / 2 - 0.2), n - ow[1] * (wid / 2 - 0.2), top, s1 - s + 0.03, 1.0, 0.35, t, cornice);
        }
        // testata del balconcino, mensole e pilastro di conci fino in fondo al dirupo
        const be = P[0] + t[0] * sBal + ow[0] * wid / 2, bn = P[1] + t[1] * sBal + ow[1] * wid / 2;
        this.near([be, bn]).box(be, bn, top, wid, 1.0, 0.35, o, cornice);
        const me = P[0] + t[0] * (sEnd + 0.9) + ow[0] * wid / 2, mn = P[1] + t[1] * (sEnd + 0.9) + ow[1] * wid / 2;
        const f = D.floor(me, mn), foot = (f ? f.y : y0 - 10) - 1;
        big(me, mn).box(me, mn, foot, 1.9, top - 0.45 - foot, wid - 0.6, t, conci);
        for (const k of [-0.8, 0.8]) this.near([me, mn]).box(me + ow[0] * k, mn + ow[1] * k, top - 1.3, 2.6, 0.85, 0.4, t, cornice);
      }
    }

    // 3. i muraglioni del giardino murato (non il lato contro il palazzo), alti dal pendio al terrapieno
    const G = D.GIARDINO, ccw = Plane.signedArea(G) > 0;
    for (let i = 1; i < G.length; i++) {
      const A = G[i], B = G[(i + 1) % G.length];
      seg(A, B, 2.5, (e, n, L, u, out0, j) => {
        const out = ccw ? out0 : [-out0[0], -out0[1]];
        const go = Terrain.heightAt(e + out[0] * 1.8, n + out[1] * 1.8);
        const lo = Math.min(go, D.GIARDINO_Y) - 2.5, hi = Math.max(D.GIARDINO_Y + 1.1, go + 0.9);
        const ce = e + out[0] * 0.5, cn = n + out[1] * 0.5;
        big(ce, cn).box(ce, cn, lo, L + 0.1, hi - lo, 1.2, u, j % 2 ? tufo[0] : tufo[2]);
        this.near([ce, cn]).box(ce, cn, hi, L + 0.15, 0.12, 1.4, u, tetto);
        this.dirupo.muri++;
      });
    }

    // 4. gli alberi della conca e del giardino (chiome basse: sotto la linea d'occhio dalla ringhiera verso il ponte)
    const S = Tiles.treeShapes(), rnd = rng(1631), green = [C('#3f5a2e'), C('#4d6a34'), C('#5a7838'), C('#465f30')], bark = C('#5b4a3a');
    const pts = [];
    for (let e = -30; e <= 52; e += 3.6) for (let n = 22; n <= 74; n += 3.6) {
      const pe = e + (rnd() - 0.5) * 2.4, pn = n + (rnd() - 0.5) * 2.4, f = D.floor(pe, pn);
      // su Earth il bosco fitto sta ai piedi della parete; più giù, tra i gusci delle case e il vicolo, solo qualche albero
      const guscio = (Buildings.gusci ?? []).some((P) => [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => Plane.contains(P, pe + a, pn + b)));
      if (f && f.d > 4.5 && f.H > 9 && !guscio && rnd() < (f.d < 13 ? 0.62 : 0.18)) pts.push([pe, pn]);
    }
    // fascia cespugliosa/alberata del vallone a nord-ovest del giardino (Earth 3D, 08/12/2026)
    for (let e = -76; e <= -46; e += 4.8) for (let n = 45; n <= 72; n += 4.8) {
      const pe = e + (rnd() - 0.5) * 3.0, pn = n + (rnd() - 0.5) * 3.0;
      if (rnd() < 0.55) pts.push([pe, pn]);
    }
    for (let k = 0; k < 14; k++) {
      const [a, b, c, d] = Plane.bbox(G), pe = lerp(a, b, rnd()), pn = lerp(c, d, rnd());
      if (D.inGiardino(pe, pn) && !D.inGiardino(pe, pn, -2.5)) continue;
      if (D.inGiardino(pe, pn)) pts.push([pe, pn]);
    }
    pts.forEach(([e, n], k) => {
      if (!this.free(e, n, 1.6)) return;
      const g = Terrain.heightAt(e, n), s = 0.75 + rnd() * 0.45, rot = rnd() * TAU, near = Tiles.builderAt(e, n, 'alberi');
      const far = k % 2 ? Tiles.builderAt(e, n, 'alberiLontani') : null;
      const top = Math.min(g + 4.6 * s, -3.5);
      Tiles.put(near, S.trunk, bark, e, g - 0.2, n, 1.1, Math.max(1, top - g - 2), 1.1, rot);
      Tiles.put(near, S.round, green[k % 4], e, top - 1.4 * s, n, 2.9 * s, 1.6 * s, 2.7 * s, rot);
      if (far) Tiles.put(far, S.round, green[k % 4], e, top - 1.4 * s, n, 2.9 * s, 1.6 * s, 2.7 * s, rot);
      this.dirupo.alberi++;
    });

    // 5. le 3 case mancanti in OSM ai piedi del giardino della Cola Cola, sul lato sud di Via Piaggio
    // (misurate su Google Earth 3D, 08/12/2026: 40°49'04.12"-04.26"N, 16°24'46.17"-47.66"E)
    const winCol = C('#261e18');
    const casePiaggio = [
      // [e, n, L, W, h, yaw, wallHex, roofHex, rise, nWin]
      [-19.6, 44.5, 11.8, 6.6, 6.8, 0.04, '#d8cbb0', '#9c5a42', 1.4, 4],   // casa a 2 piani col tetto a capanna
      [-31.2, 47.8, 9.0, 6.0, 6.0, -0.10, '#cfc2a8', '#96684f', 1.1, 3],   // casa/rudere adiacente a ovest
      [-47.8, 46.2, 7.2, 5.4, 4.0, 0.08, '#e6e0d3', '#b3a792', 0.9, 2],    // casetta bianca a 1 piano davanti al muraglione
    ];
    for (const [ce, cn, L, W, h, yaw, wHex, rHex, rise, nWin] of casePiaggio) {
      // controlla solo la distanza dalle strade (le due case a est stanno dentro il poligono del rudere b81)
      const clr = Terrain.conformer.clearance(ce, cn);
      if (clr != null && clr < Math.max(L, W) / 2 + 1) continue;
      const g = Terrain.heightAt(ce, cn), u = [Math.cos(yaw), Math.sin(yaw)], v = [-u[1], u[0]];
      const wCol = C(wHex), rCol = C(rHex), base = g - 2.2, top = g + h;
      big(ce, cn).box(ce, cn, base, L, top - base, W, u, wCol);
      // tetto a due falde (prisma triangolare low-poly)
      const hl = L / 2 + 0.15, hw = W / 2 + 0.15;
      const pt = (a, b, y) => [ce + u[0] * a + v[0] * b, y, -(cn + u[1] * a + v[1] * b)];
      const A = pt(-hl, -hw, top), B = pt(hl, -hw, top), C0 = pt(hl, hw, top), D0 = pt(-hl, hw, top);
      const R0 = pt(-hl, 0, top + rise), R1 = pt(hl, 0, top + rise);
      const tb = big(ce, cn);
      tb.quad(A, B, R1, R0, rCol); tb.quad(C0, D0, R0, R1, rCol);
      tb.tri(D0, A, R0, wCol); tb.tri(B, C0, R1, wCol);
      // finestre sul fronte nord (verso Via Piaggio)
      const nb = this.near([ce, cn]);
      for (let i = 0; i < nWin; i++) {
        const s = lerp(-L * 0.36, L * 0.36, nWin > 1 ? i / (nWin - 1) : 0.5);
        const fe = ce + u[0] * s + v[0] * (W / 2 + 0.04), fn = cn + u[1] * s + v[1] * (W / 2 + 0.04);
        if (h > 5) nb.box(fe, fn, top - 2.1, 0.95, 1.35, 0.12, u, winCol);
        nb.box(fe, fn, g + 1.0, 0.95, 1.3, 0.12, u, winCol);
      }
    }

    // 6. scarpata verde, cipressi e terrazzamenti sotto la passeggiata dal Belvedere Sulla Gravina al Ponte Acquedotto
    // (lavoro-mappa, 08/12/2026, Google Earth 3D: tappeto verde fitto sotto il Belvedere, cipressi e muretti verso il Ponte)
    const cypressCol = [C('#2b3f24'), C('#334a2a'), C('#273920')], dryWall = [C('#c4b89c'), C('#b6a98d')];
    const rndB = rng(2871);
    const ciglioE = (n) => lerp(-2, 24, clamp((n - 145) / (285 - 145), 0, 1));
    let bi = 0;
    for (let n = 138; n <= 280; n += 4.6) {
      const eRim = ciglioE(n);
      for (let d = 5.5; d <= 44; d += 5.0) {
        const pe = eRim - d + (rndB() - 0.5) * 3.0, pn = n + (rndB() - 0.5) * 3.0;
        const dense = pn < 210 ? 0.62 : 0.34;
        if (rndB() > dense || !this.free(pe, pn, 2.2)) continue;
        const g = Terrain.heightAt(pe, pn);
        // resta sempre sul pendio sotto la passeggiata e ben sotto la linea d'occhio Cattedrale-Ponte
        if (g > -6.5 || g < -35) continue;
        const near = Tiles.builderAt(pe, pn, 'alberi'), rot = rndB() * TAU;
        if (pn >= 202 && rndB() < 0.45) {
          // cipressi snelli verde scuro alti sul pendio verso il Ponte Acquedotto (foto 360° Belvedere 2017 + Earth)
          const ch = 8.5 + rndB() * 5.0;
          Tiles.put(near, S.trunk, bark, pe, g - 0.2, pn, 0.7, 1.4, 0.7, rot);
          Tiles.put(near, S.cypress ?? S.round, cypressCol[bi % 3], pe, g + ch * 0.48, pn, 1.35, ch, 1.35, rot);
          if (bi++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.cypress ?? S.round, cypressCol[bi % 3], pe, g + ch * 0.48, pn, 1.35, ch, 1.35, rot);
        } else {
          // macchia mediterranea e alberi fitti sotto il Belvedere Sulla Gravina
          const s = 0.72 + rndB() * 0.5;
          Tiles.put(near, S.trunk, bark, pe, g - 0.2, pn, 0.95, 1.8 * s, 0.95, rot);
          Tiles.put(near, S.round, green[bi % 4], pe, g + 2.1 * s, pn, 2.9 * s, 1.7 * s, 2.7 * s, rot);
          if (bi++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.round, green[bi % 4], pe, g + 2.1 * s, pn, 2.9 * s, 1.7 * s, 2.7 * s, rot);
        }
      }
    }
    // 3 filari di muretti a secco a terrazzamenti sul pendio centrale verso il Ponte (Earth: n = 222..262)
    for (const [dOff, n0, n1] of [[18, 224, 260], [26, 226, 258], [34, 230, 256]]) {
      for (let n = n0; n < n1; n += 3.2) {
        const pe = ciglioE(n) - dOff, pn = n + 1.6;
        if (!this.free(pe, pn, 1.5)) continue;
        const g = Terrain.heightAt(pe, pn);
        if (g > -9 || g < -34) continue;
        this.near([pe, pn]).box(pe, pn, g - 0.6, 3.1, 1.25, 0.55, [0.18, 0.98], dryWall[Math.round(n) % 2]);
      }
    }

    // 7. Belvedere «La Porticina (la purtedd)» (lavoro-mappa, 08/12/2026, dalle 4 foto 360° del committente @40.818796,16.4135444):
    //    piazzale lastricato continuo in pietra chiara (sostituisce visivamente la rotonda), ringhiera in ferro scuro su 4 pilastrini
    //    squadrati in pietra lungo il bordo ovest/sud-ovest, muretto in conci con copertina sagomata verso la discesa del Ponte,
    //    muro alto in conci a sud con la porticina grigia, due panche in blocco di pietra, tre paletti e scaletta esterna sul lato est.
    {
      const paveCol = C('#d8d0c0'), stoneP = C('#dfd7c5'), stoneCap = C('#ebe4d4');
      const ironDark = C('#27292c'), rust = C('#6e3a28'), greyDoor = C('#8b8d8e'), darkWood = C('#4a2d1d');
      const okClr = (e, n, m = 0.42) => this.net.conformerClearance(e, n) > m;
      const yPiazza = Math.max(Terrain.heightAt(3.0, 153.5), Terrain.heightAt(7.3, 150.0)) + CONFIG.road.lift + 0.08;
      // 7a. Pavimentazione continua in pietra chiara nello strato 'vie' (elimina la rotonda col buco in mezzo)
      const poly = [[-3.5, 148.2], [-3.8, 157.8], [4.6, 160.2], [9.6, 153.6], [8.6, 146.5], [2.2, 146.6]];
      const vieTb = Tiles.builderAt(3, 154, 'vie');
      const shape = new THREE.Shape(poly.map(([e, n]) => new THREE.Vector2(e, -n)));
      const pGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).toNonIndexed();
      // ShapeGeometry in XY ruotato di -90° su X porta (e, -n, 0) -> (e, 0, n): ribaltiamo Z per avere -n
      const posAttr = pGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i += 3) {
        const A = [posAttr.getX(i), yPiazza, -posAttr.getZ(i)];
        const B = [posAttr.getX(i + 1), yPiazza, -posAttr.getZ(i + 1)];
        const C0 = [posAttr.getX(i + 2), yPiazza, -posAttr.getZ(i + 2)];
        vieTb.tri(A, C0, B, paveCol, [SURF.PAVE, 0, -1, 0], [0, 1, 0]);
      }
      // zoccolo/bastione in conci sotto il bordo ovest e nord-ovest del piazzale (così poggia saldo sulla roccia)
      const rimEdges = [[poly[0], poly[1]], [poly[1], poly[2]]];
      for (const [A, B] of rimEdges) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
        const me = (A[0] + B[0]) / 2, mn = (A[1] + B[1]) / 2;
        const gOut = Terrain.heightAt(me - u[1] * 1.5, mn + u[0] * 1.5);
        big(me, mn).box(me, mn, Math.min(gOut, yPiazza - 3.5) - 1.5, L + 0.2, yPiazza - (Math.min(gOut, yPiazza - 3.5) - 1.5), 0.7, u, tufo[0]);
      }

      // 7b. Ringhiera in ferro scuro a sbarre verticali con 4 pilastrini in pietra (Foto 1, 2, 3) lungo il bordo ovest
      const pilPts = [[-3.3, 149.8], [-3.5, 152.5], [-3.65, 155.2], [-3.75, 157.8]];
      const nb = this.near([0, 154]);
      for (const [pe, pn] of pilPts) {
        if (!okClr(pe, pn, 0.3)) continue;
        nb.box(pe, pn, yPiazza - 0.15, 0.56, 1.25, 0.56, [1, 0], stoneP);
        nb.box(pe, pn, yPiazza + 1.1, 0.64, 0.1, 0.64, [1, 0], stoneCap);
      }
      for (let i = 0; i < pilPts.length - 1; i++) {
        const A = pilPts[i], B = pilPts[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], me = (A[0] + B[0]) / 2, mn = (A[1] + B[1]) / 2;
        if (!okClr(me, mn, 0.3)) continue;
        // cordolo basso + corrimano superiore e inferiore + sbarre verticali
        nb.box(me, mn, yPiazza - 0.05, L, 0.18, 0.28, u, stoneP);
        nb.box(me, mn, yPiazza + 1.02, L, 0.06, 0.07, u, ironDark);
        nb.box(me, mn, yPiazza + 0.18, L, 0.05, 0.06, u, ironDark);
        const bars = Math.max(4, Math.round(L / 0.28));
        for (let k = 1; k < bars; k++) {
          const be = lerp(A[0], B[0], k / bars), bn = lerp(A[1], B[1], k / bars);
          nb.box(be, bn, yPiazza + 0.18, 0.04, 0.85, 0.04, u, ironDark);
        }
      }

      // 7c. Muretto basso in conci di tufo con copertina sagomata a schiena d'asino lungo la discesa verso il Ponte (Foto 1)
      const wallRun = [[-3.75, 157.8], [4.6, 160.2], [10.6, 169.5]];
      for (let i = 0; i < wallRun.length - 1; i++) {
        const A = wallRun[i], B = wallRun[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], steps = Math.max(2, Math.round(L / 2.2));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps, me = lerp(A[0], B[0], t), mn = lerp(A[1], B[1], t);
          if (!okClr(me, mn, 0.45)) continue;
          const gy = i === 0 ? yPiazza : Terrain.heightAt(me, mn);
          nb.box(me, mn, gy - 0.5, L / steps + 0.08, 1.55, 0.52, u, k % 2 ? tufo[0] : stoneP);
          nb.box(me, mn, gy + 1.05, L / steps + 0.1, 0.16, 0.60, u, stoneCap);
        }
      }

      // 7d. Muro alto in conci di tufo sul lato sud con «La Porticina» grigia (Foto 3)
      const mA = [-3.4, 148.0], mB = [3.6, 145.6], mL = Math.hypot(mB[0] - mA[0], mB[1] - mA[1]);
      const mU = [(mB[0] - mA[0]) / mL, (mB[1] - mA[1]) / mL], mN = [-mU[1], mU[0]];
      const mE = (mA[0] + mB[0]) / 2, mN0 = (mA[1] + mB[1]) / 2;
      if (okClr(mE, mN0, 0.35)) {
        big(mE, mN0).box(mE, mN0, yPiazza - 1.2, mL, 3.8, 0.65, mU, tufo[1]);
        // la Porticina grigia incassata sul lato ovest del muro sud
        const pe = lerp(mA[0], mB[0], 0.28) + mN[0] * 0.34, pn = lerp(mA[1], mB[1], 0.28) + mN[1] * 0.34;
        nb.box(pe, pn, yPiazza, 1.15, 2.05, 0.1, mU, greyDoor);
      }

      // 7e. Due panche in blocco di pietra chiara (Foto 3) e 3 paletti/dissuasori all'imbocco est
      for (const [pe, pn, u] of [[-2.95, 151.6, [0.05, 1]], [1.2, 147.0, mU]]) {
        if (okClr(pe, pn, 0.35)) nb.box(pe, pn, yPiazza, 1.75, 0.46, 0.52, u, stoneCap);
      }
      for (const [pe, pn] of [[5.2, 146.4], [6.8, 146.2], [8.4, 146.0]]) {
        if (okClr(pe, pn, 0.4)) nb.box(pe, pn, yPiazza, 0.26, 0.72, 0.26, [1, 0], stoneP);
      }

      // 7f. Scaletta esterna in pietra con ringhiera in ferro ruggine e porta sul lato est del piazzale (Foto 1 e 4)
      const sE = 10.6, sN = 156.8;
      if (okClr(sE, sN, 0.5)) {
        for (let st = 0; st < 6; st++) nb.box(sE - 0.15 * st, sN + 0.35 * st, yPiazza, 1.1, 0.22 * (st + 1), 0.36, [1, 0], stoneP);
        nb.box(sE - 0.45, sN + 1.0, yPiazza + 0.7, 0.05, 0.95, 2.1, [1, 0], rust);
        nb.box(sE + 0.35, sN + 2.2, yPiazza + 1.3, 1.0, 2.0, 0.14, [1, 0], darkWood);
      }
    }
  },

  /**
   * IL RIONE FONDOVICO (blocco N2, dal satellite e dalle foto a 360°: solo riferimenti, le sagome sono di OSM).
   * La Piazzetta Fondovico (OSM w385177566, a prato) è fatta di quattro strisce di prato coi muretti bianchi e i
   * vialetti di mattoni tra l'una e l'altra; nella macchia del Fondovico (w385177569), sopra la parete di roccia,
   * gli orti a terrazze coi muretti a secco, cespugli e qualche albero; in fondo, sopra Via Leopardi, Hortus
   * (vedi hortus). Tutto nello strato dei dettagli.
   */
  fondovico() {
    const C = (h) => new THREE.Color(h), white = C('#e9e3d3'), brick = C('#b47a58'), dry = [C('#b8ac8f'), C('#a99d80'), C('#c2b699')];
    const area = (kind, p) => GEO.areas.map(([k, f]) => [k, DATA.pairs(f)]).find(([k, q]) => k === kind && Plane.contains(q, ...p))?.[1];
    /** Muretto da A a B ([est, nord]) che segue il terreno: pezzi da `step` m, alto `h` sul punto più alto, spesso `w`. */
    const wall = (A, B, h, w, color, step = 2.5, wobble = 0) => {
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / step)), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let j = 0; j < k; j++) {
        const e = lerp(A[0], B[0], (j + 0.5) / k), n = lerp(A[1], B[1], (j + 0.5) / k);
        if (!this.free(e, n, 0.5)) continue;
        const ga = Terrain.heightAt(lerp(A[0], B[0], j / k), lerp(A[1], B[1], j / k)), gb = Terrain.heightAt(lerp(A[0], B[0], (j + 1) / k), lerp(A[1], B[1], (j + 1) / k));
        const lo = Math.min(ga, gb) - 0.3, hh = Math.max(ga, gb) + h - lo + (wobble ? (hash2(Math.round(e * 3), Math.round(n * 3)) - 0.5) * wobble : 0);
        this.near([e, n]).box(e, n, lo, L / k + 0.06, hh, w, u, Array.isArray(color) ? color[j % color.length] : color);
      }
    };

    // 1. Piazzetta Fondovico: quattro strisce tagliate nel prato OSM (la parte a ovest di est −11)
    const piazza = area('grass', [-18, -121]);
    if (piazza) {
      const bands = [[-37.4, -32.3], [-30.5, -25.4], [-23.6, -18.5], [-16.7, -11.2]];
      const clip = (a, b) => Plane.clipHalfPlane(Plane.clipHalfPlane(piazza, (p) => p[0] - a), (p) => b - p[0]);
      bands.forEach(([a, b], i) => {
        const ring = clip(a, b);
        if (ring.length < 3) return;
        for (let k = 0; k < ring.length; k++) wall(ring[k], ring[(k + 1) % ring.length], 0.4, 0.24, white, 2.5);
        if (i + 1 === bands.length) return;
        // il vialetto di mattoni fino alla striscia dopo: quadrilateri che seguono il terreno
        const path = clip(b, bands[i + 1][0]), bb = Plane.bbox(path);
        if (path.length < 3) return;
        const tb = this.near([(bb[0] + bb[1]) / 2, (bb[2] + bb[3]) / 2]);
        for (let n = bb[2]; n < bb[3] - 0.01; n += 2) {
          const n2 = Math.min(bb[3], n + 2), P = (e, m) => [e, Terrain.heightAt(e, m) + 0.05, -m];
          if (!Plane.contains(path, (bb[0] + bb[1]) / 2, (n + n2) / 2)) continue;
          tb.quad(P(bb[0], n), P(bb[1], n), P(bb[1], n2), P(bb[0], n2), brick, null, [0, 1, 0]);
        }
      });
    }

    // 2. la macchia del Fondovico sopra la parete: orti a terrazze coi muretti a secco lungo le curve di livello (a pezzi,
    //    con i varchi), cespugli e qualche albero. Lontano da vie, case e dal prato verde in basso.
    const macchia = area('meadow', [-16, -180]);
    if (macchia) {
      const bb = Plane.bbox(macchia), up = (e, n) => Ravine.locate(e, n).s > 36, Y = (e, n) => Terrain.sample(e, n).y;
      for (let L = PENDIO.low[1] + 7.5; L < -4; L += 1.7) {
        let run = [];
        const flush = () => {
          // pezzi da 5–12 m con varchi di 2–4 m
          for (let i = 0; i + 2 < run.length;) {
            const len = 3 + Math.floor(hash2(L * 7, i) * 4), gap = 1 + Math.floor(hash2(i, L * 3) * 2);
            const piece = run.slice(i, i + len);
            for (let k = 0; k + 1 < piece.length; k++) wall(piece[k], piece[k + 1], 0.6, 0.5, dry, 3, 0.3);
            i += len + gap;
          }
          run = [];
        };
        for (let n = bb[2]; n <= bb[3]; n += 2) {
          let hit = null;
          for (let e = bb[0], h0 = Y(e, n); e < bb[1]; e += 2) {
            const h1 = Y(e + 2, n);
            if (h0 < L && h1 >= L) { hit = [e + 2 * (L - h0) / (h1 - h0 || 1), n]; break; }
            h0 = h1;
          }
          if (hit && Plane.contains(macchia, ...hit) && up(...hit) && this.free(...hit, 1.2)) run.push(hit);
          else flush();
        }
        flush();
      }
      const bush = [C('#5d6b36'), C('#6e7a3f'), C('#4f5e2f')], crown = [C('#5f7038'), C('#6b7a3e')], trunk = C('#5c4a35'), rnd = rng(3011);
      const S = Tiles.treeShapes(), darkGreen = [C('#3d572d'), C('#4b6633'), C('#567337')];
      let ti = 0;
      for (let e = bb[0]; e < bb[1]; e += 5.5) {
        for (let n = bb[2]; n < bb[3]; n += 5.5) {
          const pe = e + rnd() * 4, pn = n + rnd() * 4, r = rnd();
          if (r > 0.55 || !Plane.contains(macchia, pe, pn) || !up(pe, pn) || !this.free(pe, pn, 1.8)) continue;
          const y = Terrain.heightAt(pe, pn), tb = this.near([pe, pn]);
          // lavoro-mappa (08/12/2026, Earth 3D): fascia più fitta di alberi nella macchia del Fondovito sopra la falesia
          if (r < 0.22) {
            const s = 0.75 + rnd() * 0.45, rot = rnd() * TAU, near = Tiles.builderAt(pe, pn, 'alberi');
            Tiles.put(near, S.trunk, trunk, pe, y - 0.2, pn, 1.0, 2.2 * s, 1.0, rot);
            Tiles.put(near, S.round, darkGreen[ti % 3], pe, y + 2.5 * s, pn, 2.8 * s, 1.8 * s, 2.6 * s, rot);
            if (ti++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.round, darkGreen[ti % 3], pe, y + 2.5 * s, pn, 2.8 * s, 1.8 * s, 2.6 * s, rot);
          } else tb.addGeometry(new THREE.IcosahedronGeometry(0.55 + rnd() * 0.6, 0).scale(1.25, 0.72, 1.1).translate(pe, y + 0.3, -pn), bush[Math.floor(rnd() * 3)]);
        }
      }
      // lavoro-mappa (08/12/2026, Earth 3D): macchia verde fitta sulla scarpata ovest sotto le case del Fondovito
      for (let e = -98; e <= -60; e += 5.2) for (let n = -135; n <= -42; n += 5.2) {
        const pe = e + (rnd() - 0.5) * 3.2, pn = n + (rnd() - 0.5) * 3.2;
        if (rnd() > 0.48 || !this.free(pe, pn, 2.2)) continue;
        const y = Terrain.heightAt(pe, pn);
        if (y > -12.5 || y < -36) continue;
        const s = 0.7 + rnd() * 0.5, rot = rnd() * TAU, near = Tiles.builderAt(pe, pn, 'alberi');
        Tiles.put(near, S.trunk, trunk, pe, y - 0.2, pn, 0.9, 1.9 * s, 0.9, rot);
        Tiles.put(near, S.round, darkGreen[ti % 3], pe, y + 2.2 * s, pn, 2.7 * s, 1.7 * s, 2.5 * s, rot);
        if (ti++ % 2 === 0) Tiles.put(Tiles.builderAt(pe, pn, 'alberiLontani'), S.round, darkGreen[ti % 3], pe, y + 2.2 * s, pn, 2.7 * s, 1.7 * s, 2.5 * s, rot);
      }
    }
    this.hortus();
  },
};

export { metodiCattedrale };
