// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rng } from '../util.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiPiazzaScacchi = {

  /**
   * PORTA SAN MICHELE (fonti nel README): in Piazza Scacchi, dove c'era la porta orientale della
   * città (in OSM la piazza ha i vecchi nomi Porta Regia e Porta San Tommaso). All'imbocco di Via
   * Matteotti, nella nicchia ad arco all'angolo del palazzo rosa, al primo piano, la statua di
   * San Michele del 1799: ali aperte e spada alzata. Di fronte, oltre il vicolo, il palazzo giallo.
   * I due palazzi sono nei dati (lati di edifici più lunghi); colori e balconi da Street View.
   */
  portaSanMichele(tops) {
    const top = (w) => tops.get(`#${w.index}`)?.top;
    const pink = this.wallNear([400.6, -21.4], 1.5), yellow = this.wallNear([391.4, -36], 1.5);
    if (yellow && top(yellow)) this.paintedFront(yellow, top(yellow), { wall: new THREE.Color('#e8c47c') });
    if (!pink || !top(pink)) return;
    // la nicchia sta vicino all'angolo sul vicolo: x negativo o positivo, quello verso Via Matteotti
    const L = pink.len, H = CONFIG.buildings.floorHeight, t = [-pink.n[1], pink.n[0]];
    const side = (403 - pink.M[0]) * t[0] + (-31 - pink.M[1]) * t[1] < 0 ? -1 : 1;
    const run = side < 0 ? [-L / 2 + 2.1, L / 2 - 0.9] : [-L / 2 + 0.9, L / 2 - 2.1];   // balconi lunghi, lontano dalla nicchia
    const f = this.paintedFront(pink, top(pink), { wall: new THREE.Color('#ecb8a4'), long: [[1, ...run], [2, ...run]] });
    const x = side * (L / 2 - 1.2), y = f.ground + H + 0.5, { light, hole } = this.col;
    const arch = (w, h, d) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 6 }); };
    f.add(arch(1.4, 2.5, 0.12), light, x, y - 0.15, 0.1);                   // cornice della nicchia
    f.add(arch(1.0, 2.1, 0.06), hole, x, y, 0.2);                            // fondo
    f.box(1.5, 0.22, 0.5, light, x, y - 0.3, 0.3);                           // mensola
    // San Michele: tunica dorata, ali chiare, braccio alzato con la spada, drago ai piedi
    const gold = new THREE.Color('#b8894a'), wing = new THREE.Color('#ece0c4'), skin = new THREE.Color('#d7ad86'), steel = new THREE.Color('#c9ccd0');
    f.box(0.62, 0.16, 0.34, new THREE.Color('#4d5a3a'), x, y - 0.08, 0.45);  // drago
    for (const s of [-1, 1]) f.box(0.12, 0.42, 0.14, gold, x + s * 0.09, y + 0.08, 0.45);
    f.box(0.4, 0.72, 0.24, gold, x, y + 0.48, 0.45);                          // tunica
    f.add(new THREE.IcosahedronGeometry(0.13, 0), skin, x, y + 1.33, 0.45);   // testa
    for (const s of [-1, 1]) f.box(0.08, 0.75, 0.34, wing, x + s * 0.27, y + 0.62, 0.3, -s * 0.35);   // ali
    f.box(0.09, 0.5, 0.09, gold, x + 0.28, y + 1.05, 0.5, -0.5);               // braccio alzato
    f.box(0.05, 0.7, 0.05, steel, x + 0.42, y + 1.35, 0.52);                   // spada
  },

  /**
   * PIAZZA SCACCHI (blocco D; posizioni: busto di Scacchi dal basamento in OSM w411138256,
   * il resto da Street View): a sud, sotto un grande ulivo in un'aiuola rotonda, il busto in
   * bronzo di Canio Musacchio su un blocco di pietra con la lapide e un muretto curvo alle spalle;
   * a nord il busto in pietra di Arcangelo Scacchi, su un alto piedistallo in un recinto di catene.
   * Lungo Via Garibaldi un'aiuola rialzata con gli alberi e le sedute di pietra; davanti al palazzo
   * rosa le fioriere tonde e i due pannelli con la pianta della città. Niente sulla carreggiata.
   */
  piazzaScacchi() {
    const C = (h) => new THREE.Color(h), { light, iron, stone } = this.col;
    const lawn = C('#7f9a4c'), curb = C('#e9dfc7'), bronze = C('#4b3c2c'), marble = C('#f0e9da');
    const olive = [C('#95a070'), C('#87935f'), C('#a0a97b')], leaves = [C('#6f8a45'), C('#627d3d')];
    const free = (e, n, m) => this.net.conformerClearance(e, n) > m && !Buildings.occupied(e, n);
    const cyl = (tb, r, h, e, n, y, color, seg = 12) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(e, y + h / 2, -n); tb.addGeometry(g, color); };

    // Aiuola rotonda con l'ulivo e il monumento a Canio Musacchio
    const A = [408, -40];
    if (free(...A, 5)) {
      const tb = this.near(A), y = Terrain.heightAt(...A);
      cyl(tb, 4.8, 0.32, ...A, y - 0.1, curb, 16);
      cyl(tb, 4.5, 0.36, ...A, y - 0.1, lawn, 16);
      // l'ulivo: tronco basso e storto, chioma larga a ciuffi argentati
      const O = [A[0] + 1.6, A[1] + 1.2], trunk = C('#6e5b45'), r = rng(7);
      const t1 = new THREE.CylinderGeometry(0.3, 0.45, 2.4, 6); t1.rotateZ(0.18); t1.translate(O[0], y + 1.2, -O[1]); tb.addGeometry(t1, trunk);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4, d = k ? 1.3 + r() * 0.9 : 0, c = new THREE.IcosahedronGeometry(1.1 + r() * 0.5, 0);
        c.scale(1, 0.65, 1);
        c.translate(O[0] + Math.cos(a) * d, y + 3 + r() * 1.1 - d * 0.25, -(O[1] + Math.sin(a) * d));
        tb.addGeometry(c, olive[k % 3]);
      }
      const d = [0.99, 0.14], f = wallFrame(tb, [A[0] - 2.4, A[1] - 1.3], d);   // lapide verso la piazza (est)
      f.box(1.5, 1.35, 1.0, C('#cdb58a'), 0, y, 0);                           // blocco di pietra
      for (let k = 0; k < 3; k++) f.box(k ? 0.8 : 1.1, 0.07, 0.04, C('#5a4a3a'), 0, y + 0.95 - k * 0.2, 0.52);   // lapide
      f.box(0.72, 0.42, 0.42, bronze, 0, y + 1.35, 0);                        // busto: spalle
      f.box(0.2, 0.16, 0.2, bronze, 0, y + 1.77, 0);
      f.add(new THREE.IcosahedronGeometry(0.22, 0), bronze, 0, y + 2.1, 0.02);
      for (let k = -3; k <= 3; k++) {                                         // muretto curvo alle spalle
        const a = Math.PI + k * 0.28, R = 1.9;
        f.add(new THREE.BoxGeometry(0.6, 0.85, 0.35).rotateY(a), C('#cdb58a'), Math.sin(a) * R, y + 0.42, Math.cos(a) * R);
      }
    }

    // Busto di Arcangelo Scacchi, rivolto verso le case della piazza (ovest)
    const S = [430.5, 29.6];
    if (free(...S, 1.6)) {
      const tb = this.near(S), y = Terrain.heightAt(...S), f = wallFrame(tb, S, [-0.96, 0.27]);   // x lungo il lato lungo del basamento
      f.box(3.9, 0.35, 3.0, curb, 0, y - 0.1, 0);                             // piattaforma
      for (const [px, pz] of [[-1.75, -1.3], [1.75, -1.3], [1.75, 1.3], [-1.75, 1.3]]) f.box(0.22, 0.75, 0.22, curb, px, y + 0.25, pz);
      for (const s of [-1, 1]) {                                              // catene
        f.box(3.5, 0.05, 0.05, iron, 0, y + 0.72, s * 1.3);
        f.box(0.05, 0.05, 2.6, iron, s * 1.75, y + 0.72, 0);
      }
      f.box(1.2, 0.35, 1.2, marble, 0, y + 0.25, 0);                           // piedistallo
      f.box(0.85, 2.1, 0.85, marble, 0, y + 0.6, 0);
      f.box(1.05, 0.22, 1.05, marble, 0, y + 2.7, 0);
      f.box(0.78, 0.5, 0.42, marble, 0, y + 2.92, 0);                          // busto
      f.box(0.2, 0.14, 0.2, marble, 0, y + 3.42, 0);
      f.add(new THREE.IcosahedronGeometry(0.23, 0), marble, 0, y + 3.72, 0.02);
      f.box(0.26, 0.24, 0.16, marble, 0, y + 3.42, 0.2);                       // barba
    }

    // Aiuola rialzata lungo Via Garibaldi, con gli alberi e le sedute di pietra
    const G = [[425, -28], [436, 10], [447, 56], [448, 64]];            // mezzeria di Via Garibaldi (OSM w295166976)
    let k = 0;
    for (let i = 0; i + 1 < G.length; i++) {
      const [e0, n0] = G[i], [e1, n1] = G[i + 1], L = Math.hypot(e1 - e0, n1 - n0), te = (e1 - e0) / L, tn = (n1 - n0) / L;
      for (let d = 0.5; d < L; d += 1, k++) {
        const e = e0 + te * d - tn * 5.2, n = n0 + tn * d + te * 5.2;          // 5,2 m a ovest della mezzeria
        if (n < -16 || n > 62 || Math.hypot(e - S[0], n - S[1]) < 3.4 || !free(e, n, 1.3)) continue;
        const tb = this.near([e, n]), y = Terrain.heightAt(e, n), f = wallFrame(tb, [e, n], [-tn, te]);
        // blocco N1: con le quote vere la via sale; l'aiuola la segue (pendenza lungo x, che va all'indietro sulla via)
        const sy = Terrain.heightAt(e - te * 0.5, n - tn * 0.5) - Terrain.heightAt(e + te * 0.5, n + tn * 0.5);
        f.box(1.05, 0.45, 2.2, curb, 0, y - 0.1, 0, 0, sy);
        f.box(1.05, 0.08, 1.9, lawn, 0, y + 0.35, 0, 0, sy);
        if (k % 4 !== 3) f.box(1.05, 0.42, 0.5, stone, 0, y - 0.05, 1.4, 0, sy);   // seduta sul lato della piazza
        if (k % 7 === 3) this.tree(tb, e - tn * 0.9, n + te * 0.9, 7, 1.5, C('#6b5840'), leaves, k);   // chioma fuori dalla carreggiata
      }
    }

    // Fioriere tonde e i due pannelli con la pianta della città, davanti al palazzo rosa
    const pink = this.wallNear([400.6, -21.4], 1.5);
    if (pink) {
      const t = [-pink.n[1], pink.n[0]];
      const at = (x, z) => [pink.M[0] + t[0] * x + pink.n[0] * z, pink.M[1] + t[1] * x + pink.n[1] * z];
      for (const x of [0.5, 2.6, 4.7]) {
        const p = at(x, 5.2);
        if (!free(...p, 0.8)) continue;
        const tb = this.near(p), y = Terrain.heightAt(...p);
        cyl(tb, 0.62, 0.62, ...p, y, C('#b3aa9a'), 8);
        const bush = new THREE.IcosahedronGeometry(0.55, 0); bush.scale(1, 0.6, 1); bush.translate(p[0], y + 0.8, -p[1]); tb.addGeometry(bush, leaves[0]);
      }
      const p = at(3.6, 6.6);
      if (free(...p, 1.4)) {
        const f = wallFrame(this.near(p), p, pink.n), y = Terrain.heightAt(...p);
        for (const s of [-1, 1]) {
          f.box(2.1, 1.5, 0.12, C('#3a2c24'), s * 1.12, y + 0.9, 0);            // pannello
          f.box(1.8, 1.2, 0.04, C('#9a7a52'), s * 1.12, y + 1.05, -0.08);       // pianta della città
          f.box(0.1, 2.5, 0.1, iron, s * 2.2, y, 0);
        }
      }
    }
  },
};

export { metodiPiazzaScacchi };
