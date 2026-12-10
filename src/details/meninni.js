// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, TAU, clamp, hash2, lerp, rng, smoothstep, valueNoise } from '../util.js';
import { DATA, GEO } from '../dati.js';
import { Relief, Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { SURF, Tiles } from '../riquadri.js';
import { Details } from './index.js';

/**
 * CASINO DI MENINNI (blocco N4, piano approvato dal committente il 14/10/2026). Fonti: FAI (palazzo storico sulla collina
 * del Guardialto; davanti un grande giardino in discesa con altissimi pini d'Aleppo; dietro uno spazio pianeggiante con
 * altissimi cipressi e la cappella di famiglia «ben nascosta»; «tanto fatiscente quanto mistico»); Street View di ottobre
 * 2025 dalla SP201 e satellite, solo come riferimento visivo; sagome da OSM (w411138340 e i due corpi bassi).
 * Un rudere di due piani senza tetto: muri spessi di pietra annerita con le lesene, il marcapiano e il cornicione, le
 * finestre vuote da cui si vede il cielo (con la cornice e il timpanetto al primo piano), le quattro torrette tonde con la
 * cupoletta agli angoli, le stanze scoperchiate (satellite: una griglia di stanze e un vano centrale più grande) e al
 * centro un corpo più alto con le aperture vuote (Street View). Dietro, la scala coi muretti a L (satellite) sale allo
 * spazio piano dei cipressi, con la radura, l'albero secco e la cappella (nessuna foto: semplice, nel posto proposto col
 * piano). Attorno il muro di cinta di conci bianchi a gradoni coi blocchi mancanti e la copertina (`GEO.meninni.muro`,
 * indicativo), il cancello in ferro tra due pilastri, i pini d'Aleppo fitti, i rovi. Tutto nello strato dei dettagli (da
 * lontano il guscio semplice di `Tiles._building`); pini e cipressi negli strati degli alberi. Mai sulla carreggiata.
 * Coordinate locali: x lungo il lato lungo, z verso il fronte (nord-ovest, verso il giardino e la città).
 */
const Meninni = {
  ok: false,
  /** Punti del satellite (solo riferimento visivo): la radura dietro il Casino, la cappella proposta col piano, l'albero secco. */
  radura: [1586, -568], cappella: [1603, -588], secco: [1619, -563],
  /** Dentro il muro di cinta (indicativo; a sud, dove il satellite non lo mostra, chiuso a occhio tra i pini). */
  recinto: [[1462, -487], [1494, -397], [1572, -473], [1614, -499], [1656, -517], [1687, -541], [1716, -572], [1660, -625], [1570, -642], [1540, -620], [1486.5, -533.7]],
  init() {
    const b = DATA.city().find((x) => x.name === 'Casino di Meninni'), G = GEO.meninni;
    if (!b || !G) return;
    const r = Plane.orientedRect(b.rings[0]);
    let f = r.v;
    if ((G.cancello[0] - r.c[0]) * f[0] + (G.cancello[1] - r.c[1]) * f[1] < 0) f = [-f[0], -f[1]];
    Object.assign(this, { ok: true, b, c: r.c, u: r.u, f, hl: r.hl, hw: r.hw, gate: G.cancello, walls: G.muro.map((m) => DATA.pairs(m)) });
    this.bb = [r.c[0] - 95, r.c[0] + 95, r.c[1] - 95, r.c[1] + 95];
    // lo spazio piano dietro: attorno a radura, cappella e albero secco, fino a 9 m dal retro del Casino
    const P = [this.radura, this.cappella, this.secco].map(([e, n]) => this.local(e, n));
    this.back = [Math.min(...P.map((p) => p[0])) - 12, Math.max(...P.map((p) => p[0])) + 8, Math.min(...P.map((p) => p[1])) - 7, -this.hw - 9];
    this.yc = Relief.at(...r.c) + 0.6;                          // ripiano del Casino
    this.yb = Relief.at(...this.radura);                        // spazio piano dei cipressi, alla quota della radura
    this.top = this.yc + 10.5;
  },
  at(x, z) { return [this.c[0] + this.u[0] * x + this.f[0] * z, this.c[1] + this.u[1] * x + this.f[1] * z]; },
  local(e, n) { const de = e - this.c[0], dn = n - this.c[1]; return [de * this.u[0] + dn * this.u[1], de * this.f[0] + dn * this.f[1]]; },
  /**
   * Quota del terreno modellata (Terrain.sampleReal, così vie, sentiero e terreno restano d'accordo): il ripiano piano
   * del Casino e lo spazio piano dei cipressi dietro, raccordati col pendio vero. `null` lontano dal Casino.
   */
  ground(e, n, y) {
    if (!this.ok || e < this.bb[0] || e > this.bb[1] || n < this.bb[2] || n > this.bb[3]) return null;
    const [x, z] = this.local(e, n), B = this.back;
    const out = (x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
    const w1 = 1 - smoothstep(0, 8, out(-this.hl - 4, this.hl + 4, -this.hw - 2.5, this.hw + 4));
    const w2 = 1 - smoothstep(0, 10, out(B[0], B[1], B[2], B[3]));
    const w = Math.max(w1, w2);
    if (w <= 0) return null;
    return { y: lerp(y, (this.yc * w1 + this.yb * w2) / (w1 + w2), w), w };
  },
  /** Dentro il recinto del Casino: suolo più scuro di aghi e ombra, niente alberelli generici (Tiles). */
  inside(e, n) {
    return this.ok && e > 1455 && e < 1720 && n > -645 && n < -395 && Plane.contains(this.recinto, e, n);
  },
  /** Vicinanza al Casino (0–1) per i suoni e i corvi: piena entro 90 m, niente oltre 170 (in volo conta anche la quota). */
  amount(e, y, n) {
    if (!this.ok) return 0;
    const d = Math.hypot(e - this.c[0], n - this.c[1], Math.max(0, y - this.top - 20) * 0.8);
    return 1 - smoothstep(90, 170, d);
  },

  /** Da lontano (Tiles._building, versione lontana del riquadro): i quattro muri e le torrette, senza dettagli. */
  far(tb) {
    if (!this.ok) return;
    const { hl, hw, yc, top } = this, s = new THREE.Color('#5f584d');
    for (const [x, z, L, u] of [[0, hw - 0.45, 2 * hl, this.u], [0, -hw + 0.45, 2 * hl, this.u], [hl - 0.45, 0, 2 * hw, this.f], [-hl + 0.45, 0, 2 * hw, this.f]]) {
      tb.box(...this.at(x, z), yc - 1.2, L, top - yc + 1.2, 0.9, u, s);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [e, n] = this.at(sx * (hl + 0.65), sz * (hw + 0.65));
      tb.addGeometry(new THREE.CylinderGeometry(1.75, 1.75, 10.6, 6, 1, true).translate(e, yc - 1.2 + 5.3, -n), s);
    }
  },

  /** Il rudere, i corpi bassi, il muro di cinta, il cancello, gli alberi e la cappella (da Details.cityPlaces). */
  build() {
    if (!this.ok) return;
    const C = (h) => new THREE.Color(h);
    this.col = {
      stone: [C('#5c554b'), C('#655d51'), C('#544e45'), C('#6b6356'), C('#4f493f')], stain: C('#3a362f'), trim: C('#7a7263'),
      inner: [C('#7a7062'), C('#6f665a'), C('#847a6b')], earth: C('#6f604a'), rubble: [C('#8a7f6c'), C('#766c5c'), C('#9a8f7b')],
      ivy: [C('#34432a'), C('#3f5030'), C('#2d3a25')], bramble: [C('#3d4a28'), C('#4a5530'), C('#36421f'), C('#55582f')],
      dome: C('#6e675c'), hole: C('#1d1a17'), white: [C('#d6d3c9'), C('#cbc7bb'), C('#dedbd2'), C('#c2bdb0')], coping: C('#c9c5ba'),
      gap: C('#3c3833'), iron: C('#2b2826'), pine: [C('#3f5a2e'), C('#4a6334'), C('#455f30')], cypress: [C('#2c4226'), C('#334a2b'), C('#2a3d24')],
      bark: C('#5e4430'), dead: C('#7d7368'), plaster: C('#c9bda1'), plasterDark: C('#a6987a'), tiles: C('#8d5f47'), wood: C('#4a3526'),
      grass: C('#8b8a4c'),
    };
    this.casino();
    this.scala();
    this.corpi();
    this.cinta();
    this.alberi();
    this.cappellaFamiglia();
  },

  /** Muro con le aperture (in coordinate del muro: x dal centro, y quote), a fasce orizzontali: niente sopra i buchi. */
  _wall(f, L, y0, y1, th, holes, color, seed) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])].filter((y) => y >= y0 && y <= y1))].sort((a, b) => a - b);
    const c = new THREE.Color();
    for (let k = 0; k + 1 < ys.length; k++) {
      const ya = ys[k], yb = ys[k + 1];
      if (yb - ya < 0.02) continue;
      const cut = holes.filter((h) => h[2] <= ya + 1e-3 && h[3] >= yb - 1e-3).map((h) => [h[0], h[1]]).sort((a, b) => a[0] - b[0]);
      let x = -L / 2;
      const piece = (xa, xb) => {
        if (xb - xa < 0.05) return;
        const h = hash2(seed + k * 7, Math.round(xa * 10));
        c.copy(color(h)).multiplyScalar((ya < this.yc + 1.4 ? 0.84 : 0.94) + h * 0.1);   // più scuro in basso (umidità)
        f.box(xb - xa, yb - ya, th, c, (xa + xb) / 2, ya, -th / 2);
      };
      for (const [x0, x1] of cut) { piece(x, x0); x = Math.max(x, x1); }
      piece(x, L / 2);
    }
  },

  casino() {
    const tb = Tiles.builderAt(...this.c, 'dettagli'), { hl, hw, yc, top } = this, col = this.col, th = 0.9, y0 = yc - 1.2;
    const stone = (h) => col.stone[Math.floor(h * col.stone.length) % col.stone.length];
    const rnd = rng(1579);
    const faces = [
      { at: [0, hw], n: this.f, L: 2 * hl, bays: 7, door: true, attic: true },
      { at: [0, -hw], n: [-this.f[0], -this.f[1]], L: 2 * hl, bays: 7, door: true, attic: true },
      { at: [hl, 0], n: this.u, L: 2 * hw, bays: 4 },
      { at: [-hl, 0], n: [-this.u[0], -this.u[1]], L: 2 * hw, bays: 4 },
    ];
    faces.forEach((F, fi) => {
      const M = this.at(...F.at), f = wallFrame(tb, M, F.n), L = F.L, m = 1.9, bw = (L - 2 * m) / F.bays, mid = (F.bays - 1) / 2;
      const holes = [];
      for (let i = 0; i < F.bays; i++) {
        const x = -L / 2 + m + (i + 0.5) * bw;
        if (F.door && i === mid) holes.push([x - 0.95, x + 0.95, yc, yc + 3.7]);
        else holes.push([x - 0.6, x + 0.6, yc + 1.0, yc + 3.2]);
        holes.push([x - 0.65, x + 0.65, yc + 5.7, yc + 8.5]);
      }
      this._wall(f, L, y0, top, th, holes, stone, 31 * fi);
      // zoccolo, lesene, marcapiano, cornicione con qualche tratto crollato
      const door = F.door ? -L / 2 + m + (mid + 0.5) * bw : null;
      for (const [xa, xb] of door === null ? [[-L / 2, L / 2]] : [[-L / 2, door - 1.25], [door + 1.25, L / 2]]) f.box(xb - xa, 1.25, 0.18, col.stain, (xa + xb) / 2, yc - 0.65, 0.09);
      for (let k = 0; k <= F.bays; k++) f.box(0.6, 9.3, 0.2, col.trim, -L / 2 + m + k * bw, yc + 0.6, 0.1);
      f.box(L - 0.3, 0.28, 0.24, col.trim, 0, yc + 4.8, 0.12);
      const pieces = Math.max(2, Math.round(L / 2.6));
      for (let k = 0; k < pieces; k++) {
        if (hash2(fi * 13 + k, 1579) < 0.14) continue;                       // il cornicione è crollato
        const xa = -L / 2 + (k * L) / pieces, xb = xa + L / pieces;
        f.box(xb - xa + 0.02, 0.5, 0.6, col.trim, (xa + xb) / 2, top - 0.5, 0.18);
        f.box(xb - xa + 0.02, 0.2, 0.36, col.trim, (xa + xb) / 2, top - 0.75, 0.1);
      }
      // cornici delle finestre: davanzale e architrave; al primo piano gli stipiti e il timpanetto (Street View)
      for (let i = 0; i < F.bays; i++) {
        const x = -L / 2 + m + (i + 0.5) * bw;
        if (F.door && i === mid) {
          for (const s of [-1, 1]) f.box(0.32, 3.9, 0.2, col.trim, x + s * 1.1, yc - 0.1, 0.1);
          f.box(2.6, 0.45, 0.24, col.trim, x, yc + 3.7, 0.12);
          f.box(0.4, 0.55, 0.3, col.trim, x, yc + 3.65, 0.15);                // chiave
        } else {
          f.box(1.5, 0.14, 0.24, col.trim, x, yc + 0.86, 0.12);
          f.box(1.5, 0.22, 0.16, col.trim, x, yc + 3.2, 0.08);
        }
        for (const s of [-1, 1]) f.box(0.18, 3.0, 0.14, col.trim, x + s * 0.74, yc + 5.6, 0.07);
        f.box(1.75, 0.16, 0.28, col.trim, x, yc + 5.5, 0.14);
        f.box(1.75, 0.2, 0.2, col.trim, x, yc + 8.5, 0.1);
        for (const s of [-1, 1]) f.box(1.06, 0.14, 0.2, col.trim, x + s * 0.46, yc + 8.84, 0.1, -s * 0.42);
      }
      // colature scure sotto il cornicione e l'edera sui pilastri tra le finestre
      for (let k = 0; k < 3; k++) {
        const x = -L / 2 + m + Math.floor(rnd() * F.bays) * bw, h = 2 + rnd() * 3.5;
        f.box(0.5 + rnd() * 0.5, h, 0.04, col.stain, x + (rnd() - 0.5) * 0.4, top - 0.8 - h, 0.02);
      }
      for (let k = 0; k < 2 + Math.floor(rnd() * 2); k++) {
        let b = 1 + Math.floor(rnd() * (F.bays - 1));
        if (F.door && (b === mid || b === mid + 1)) b = 1;                     // mai sulla porta
        const x = -L / 2 + m + b * bw, h = 1.5 + rnd() * (rnd() < 0.35 ? 7 : 3);
        f.box(0.9 + rnd() * 0.5, h, 0.14, col.ivy[k % 3], x + (rnd() - 0.5) * 0.3, yc - 0.3, 0.1);
        for (let q = 0; q < 3; q++) {
          const s = 0.5 + rnd() * 0.7;
          f.box(s, s * (0.7 + rnd() * 0.6), 0.2, col.ivy[(k + q) % 3], x + (rnd() - 0.5) * 1.4, yc - 0.3 + h * rnd(), 0.13);
        }
      }
      // il corpo più alto al centro con le aperture vuote (Street View), sul fronte e sul retro
      if (F.attic) {
        this._wall(f, 8.6, top, top + 2.7, th, [[-2.5, -1.2, top + 0.5, top + 2.1], [1.2, 2.5, top + 0.5, top + 2.1]], stone, 97 * fi);
        f.box(8.8, 0.3, 0.3, col.trim, 0, top + 2.7, -0.3);
      }
    });
    // torrette tonde d'angolo con la cupoletta (Street View, satellite): più basse del cornicione
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [e, n] = this.at(sx * (hl + 0.65), sz * (hw + 0.65)), R = 1.75, h = yc + 8.2 - y0;
      tb.addGeometry(new THREE.CylinderGeometry(R, R * 1.06, h, 10, 1, true).translate(e, y0 + h / 2, -n), col.stone[2]);
      tb.addGeometry(new THREE.CylinderGeometry(R + 0.08, R + 0.08, 0.5, 10, 1, true).translate(e, yc + 0.1, -n), col.stain);
      tb.addGeometry(new THREE.CylinderGeometry(R + 0.22, R + 0.22, 0.32, 10).translate(e, yc + 8.36, -n), col.trim);
      tb.addGeometry(new THREE.SphereGeometry(R * 0.98, 10, 3, 0, TAU, 0, Math.PI / 2).translate(e, yc + 8.52, -n), col.dome);
      tb.addGeometry(new THREE.SphereGeometry(0.2, 5, 3).translate(e, yc + 8.52 + R, -n), col.trim);
      const [oe, on] = [this.u[0] * sx + this.f[0] * sz, this.u[1] * sx + this.f[1] * sz].map((v) => v * Math.SQRT1_2);
      for (const y of [yc + 1.8, yc + 6.1]) tb.box(e + oe * (R - 0.05), n + on * (R - 0.05), y, 0.34, 1.0, 0.14, [-on, oe], col.hole);   // feritoia
    }
    this.interno(tb);
  },

  /** Stanze scoperchiate (satellite): muri interni a pezzi, il vano centrale, terra, calcinacci e qualche albero. */
  interno(tb) {
    const { hl, hw, yc, top } = this, col = this.col, rnd = rng(1580), c = new THREE.Color();
    const zi = hw - 6.4, inn = hw - 0.9, inx = hl - 0.9;
    const seg = (x0, z0, x1, z1, gaps, full) => {
      const L = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(L / 1.5)), A = this.at(x0, z0), B = this.at(x1, z1);
      const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      for (let q = 0; q < k; q++) {
        const t = (q + 0.5) / k, s = t * L;
        if (gaps.some((g) => Math.abs(s - g) < 0.75)) continue;            // porte tra le stanze
        const v = valueNoise(s * 0.45 + x0 * 3.1, z0 * 2.7) * 0.5 + 0.5;
        const h = full ? top - yc : v < 0.18 ? 0.5 + rnd() * 0.8 : 3 + (top - yc - 3.6) * Math.min(1, (v - 0.1) * 1.3);
        tb.box(lerp(A[0], B[0], t), lerp(A[1], B[1], t), yc - 0.6, L / k + 0.04, h + 0.6, 0.6, u,
          c.copy(col.inner[Math.floor(rnd() * 3)]).multiplyScalar(0.9 + rnd() * 0.12));
      }
    };
    for (const s of [-1, 1]) {
      const doors = [(inn - zi) / 2, inn, 2 * inn - (inn - zi) / 2];      // una porta per stanza
      seg(s * 10.3, -inn, s * 10.3, inn, doors, false);
      seg(s * 4.0, -inn, s * 4.0, inn, doors, true);
      for (const z of [-zi, zi]) {
        seg(s * inx, z, s * 10.3, z, [(inx - 10.3) / 2], false);
        seg(s * 10.3, z, s * 4.0, z, [3.15], false);
      }
    }
    // il vano centrale si alza col corpo più alto: muri fino in cima, con un'apertura per lato sopra il cornicione
    for (const s of [-1, 1]) {
      const f = wallFrame(tb, this.at(s * 4.0, 0), s > 0 ? this.u : [-this.u[0], -this.u[1]]);
      this._wall(f, 2 * inn, top, top + 2.7, 0.6, [[-1.0, 1.0, top + 0.5, top + 2.1]], () => col.inner[1], 211 + s);
    }
    // fondo di terra e calcinacci, cespugli e qualche alberello cresciuti dentro (satellite)
    const P = [[-inx, -inn], [inx, -inn], [inx, inn], [-inx, inn]].map(([x, z]) => this.at(x, z));
    tb.quad(...P.map(([e, n]) => [e, yc + 0.06, -n]), col.earth, null, [0, 1, 0]);
    for (let k = 0; k < 16; k++) {
      const x = (rnd() * 2 - 1) * (inx - 1), z = (rnd() * 2 - 1) * (inn - 1), a = rnd() * TAU, [e, n] = this.at(x, z);
      tb.box(e, n, yc - 0.2, 1 + rnd() * 2, 0.5 + rnd() * 0.7, 0.8 + rnd() * 1.4, [Math.cos(a), Math.sin(a)], col.rubble[k % 3]);
    }
    for (const [x, z] of [[-13, -5], [7.5, 6], [13, -6], [-7, 6.5], [1, -6]]) {
      const [e, n] = this.at(x, z), h = 3 + rnd() * 4;
      Details.tree(tb, e, n, h, 1.3 + rnd(), col.bark, col.ivy, Math.round(x * 31 + z), 0.8);
    }
  },

  /** Dietro: la scala coi muretti a L (satellite) che sale dal retro allo spazio piano dei cipressi. */
  scala() {
    const tb = Tiles.builderAt(...this.c, 'dettagli'), { hw, yc } = this, col = this.col, c = new THREE.Color(), run = 7.6;
    const yb = Terrain.heightAt(...this.at(0, -hw - 0.4 - run));              // in cima la scala arriva al terreno
    const N = Math.max(4, Math.ceil((yb - yc) / 0.24)), tread = run / N, rise = (yb - yc) / N, back = [-this.f[0], -this.f[1]];
    for (let k = 0; k < N; k++) {
      const [e, n] = this.at(0, -hw - 0.2 - (k + 0.5) * tread);
      tb.box(e, n, yc - 0.6, tread + 0.03, rise * (k + 1) + 0.6, 3.6, back, c.copy(col.white[k % 4]).multiplyScalar(0.86));
    }
    // i muretti: lungo la scala sui due lati, e su quello di destra anche in cima lungo il ciglio (la L)
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const z0 = -hw - 0.2 - (k * run) / 4, [e, n] = this.at(s * 2.05, z0 - run / 8), yTop = yc + rise * N * ((k + 1) / 4) + 0.75;
        tb.box(e, n, Math.min(Terrain.heightAt(e, n), yc) - 0.5, run / 4 + 0.04, yTop - Math.min(Terrain.heightAt(e, n), yc) + 0.5, 0.45, back, col.white[3]);
      }
    }
    for (let k = 0; k < 3; k++) {
      const [e, n] = this.at(2.05 + 1.0 + k * 2, -hw - run - 0.4), g = Math.min(Terrain.heightAt(e, n), yb);
      tb.box(e, n, g - 0.5, 2.04, yb + 0.75 - g + 0.5, 0.45, this.u, col.white[(k + 1) % 4]);
    }
  },

  /** I due corpi bassi sul muro di cinta (OSM w411137117, w411137478): senza tetto sul satellite, ruderi bassi. */
  corpi() {
    for (const b of DATA.city()) {
      if (b.kind !== 12 || b.name || !b.ground) continue;
      Buildings.ruin(Tiles.builderAt(...b.c, 'edifici'), b.rings[0], b.rings.slice(1), b.height, 9100 + b.index);
    }
  },

  /**
   * Muro di cinta di conci bianchi (Street View: circa 2,5 m, a gradoni dove sale, coi blocchi mancanti e la copertina),
   * a pezzi di 3 m che seguono il terreno; i conci li disegna lo shader della città. Il varco del cancello e le vie restano liberi.
   */
  cinta() {
    const col = this.col, gate = this.gate, th = 0.6, c = new THREE.Color();
    let run = 0;
    for (const line of this.walls) {
      for (let i = 0; i + 1 < line.length; i++) {
        const A = line[i], B = line[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], m = [-u[1] * th / 2, u[0] * th / 2];
        // il varco del cancello: il muro si ferma ai pilastri (2 m dal centro)
        const sg = (gate[0] - A[0]) * u[0] + (gate[1] - A[1]) * u[1], dg = Math.abs((gate[0] - A[0]) * u[1] - (gate[1] - A[1]) * u[0]);
        const spans = dg < 2 && sg > -2 && sg < L + 2 ? [[0, sg - 2.0], [sg + 2.0, L]] : [[0, L]];
        const pieces = spans.filter(([a, b]) => b - a > 0.3).flatMap(([a, b]) => {
          const k = Math.max(1, Math.round((b - a) / 3));
          return Array.from({ length: k }, (_, q) => [a + ((b - a) * q) / k, a + ((b - a) * (q + 1)) / k]);
        });
        for (const [sa, sb] of pieces) {
          const P = [A[0] + u[0] * sa, A[1] + u[1] * sa], Q = [A[0] + u[0] * sb, A[1] + u[1] * sb];
          const M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2], s0 = run + sa, s1 = run + sb;
          const cl = Terrain.conformer.clearance;
          if (cl.call(Terrain.conformer, ...M) < 1.0 || cl.call(Terrain.conformer, ...P) < 0.6 || cl.call(Terrain.conformer, ...Q) < 0.6) continue;
          const h1 = hash2(Math.round(s0), 411), gp = Terrain.heightAt(...P), gq = Terrain.heightAt(...Q);
          const yb = Math.min(gp, gq) - 0.6, yt = Math.max(gp, gq) + 2.45 - (h1 < 0.1 ? 0.5 + h1 * 6 : 0);   // qualche tratto crollato
          const tb = Tiles.builderAt(...M, 'dettagli');
          c.copy(col.white[Math.floor(h1 * 4)]).multiplyScalar(0.92 + hash2(Math.round(s0), 7) * 0.08);
          for (const sd of [1, -1]) {
            const W = (p, y) => [p[0] + m[0] * sd, y, -(p[1] + m[1] * sd)], out = [m[0] * sd, 0, -m[1] * sd];
            const inf = (s) => [SURF.CONCI, s, 0.3, 0.52];
            tb.quad(W(P, yb), W(Q, yb), W(Q, yt), W(P, yt), c, [...inf(s0), ...inf(s1), ...inf(s1), ...inf(s0)], out);
            // blocchi mancanti: buchi scuri qua e là
            if (hash2(Math.round(s0) + sd, 77) < 0.35) {
              const t = 0.2 + hash2(Math.round(s0), 78) * 0.6, X = [lerp(P[0], Q[0], t), lerp(P[1], Q[1], t)], y = yt - 0.4 - hash2(Math.round(s0), 79) * 1.4;
              const a = [X[0] - u[0] * 0.26, X[1] - u[1] * 0.26], b = [X[0] + u[0] * 0.26, X[1] + u[1] * 0.26], e2 = [m[0] * sd * 0.06, m[1] * sd * 0.06];
              const V = (p, yy) => [p[0] + m[0] * sd + e2[0], yy, -(p[1] + m[1] * sd + e2[1])];
              tb.quad(V(a, y), V(b, y), V(b, y + 0.3), V(a, y + 0.3), col.gap, null, out);
            }
          }
          for (const [p, sg] of [[P, -1], [Q, 1]]) {
            const W = (sd, y) => [p[0] + m[0] * sd, y, -(p[1] + m[1] * sd)];
            tb.quad(W(1, yb), W(-1, yb), W(-1, yt), W(1, yt), c, null, [u[0] * sg, 0, -u[1] * sg]);
          }
          if (h1 >= 0.1) tb.box(M[0], M[1], yt, sb - sa + 0.03, 0.16, th + 0.16, u, col.coping);
        }
        run += L;
      }
    }
    this.cancello();
  },

  /** Il cancello in ferro tra due pilastri sul muro nord-ovest, aperto (il sentiero ci passa). */
  cancello() {
    const col = this.col, g = this.gate, tb = Tiles.builderAt(...g, 'dettagli');
    // direzione del muro al cancello: il tratto più vicino
    let best = null;
    for (const line of this.walls) for (let i = 0; i + 1 < line.length; i++) {
      const A = line[i], B = line[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const t = clamp(((g[0] - A[0]) * (B[0] - A[0]) + (g[1] - A[1]) * (B[1] - A[1])) / (L * L), 0, 1);
      const d = Math.hypot(A[0] + (B[0] - A[0]) * t - g[0], A[1] + (B[1] - A[1]) * t - g[1]);
      if (!best || d < best.d) best = { d, u: [(B[0] - A[0]) / L, (B[1] - A[1]) / L] };
    }
    const u = best.u, inward = [u[1], -u[0]];                                 // verso il Casino
    const sgn = (this.c[0] - g[0]) * inward[0] + (this.c[1] - g[1]) * inward[1] > 0 ? 1 : -1;
    const y = Terrain.heightAt(...g), wi = [inward[0] * sgn, inward[1] * sgn];
    for (const s of [-1, 1]) {
      const p = [g[0] + u[0] * s * 2.0, g[1] + u[1] * s * 2.0];
      tb.box(...p, y - 0.5, 0.8, 3.4, 0.8, u, col.white[2]);
      tb.box(...p, y + 2.9, 0.98, 0.18, 0.98, u, col.coping);
      tb.addGeometry(new THREE.SphereGeometry(0.28, 6, 4).translate(p[0], y + 3.32, -p[1]), col.white[1]);
      // l'anta tutta aperta, spinta contro il pilastro e il muro dalla parte del giardino: il passaggio resta libero
      const d = [u[0] * s, u[1] * s], h0 = [p[0] - d[0] * 0.42 + wi[0] * 0.52, p[1] - d[1] * 0.42 + wi[1] * 0.52], len = 1.45;
      const q = [h0[0] + d[0] * (len / 2), h0[1] + d[1] * (len / 2)];
      for (const yy of [0.15, 1.2, 2.25]) tb.box(...q, y + yy, len, 0.06, 0.06, d, col.iron);
      for (let k = 0; k <= 6; k++) {
        const pp = [h0[0] + d[0] * (0.06 + (k * (len - 0.06)) / 6), h0[1] + d[1] * (0.06 + (k * (len - 0.06)) / 6)];
        tb.box(...pp, y + 0.1, 0.045, 2.2 + (k === 0 ? 0.15 : 0.25 * Math.sin((k / 6) * Math.PI)), 0.045, d, col.iron);
      }
    }
  },

  /** Pini d'Aleppo fitti nel giardino davanti e a sud, cipressi altissimi dietro, l'albero secco, i rovi e l'erba secca. */
  alberi() {
    const col = this.col, rnd = rng(1581), shapes = Tiles.treeShapes(), spots = [];
    const near = (e, n, d) => spots.some((s) => Math.hypot(s[0] - e, s[1] - n) < d);
    const clear = (e, n, r) => Details.free(e, n, r) && !this._inCasino(e, n, 3);
    // giardino davanti (tra il muro nord-ovest, quello nord e il Casino) e il bosco a sud, dentro il muro di cinta
    const garden = [[1468, -486], [1494, -405], [1566, -476], [1585, -508], [1556, -546], [1540, -605], [1496, -540]];
    const gb = Plane.bbox(garden);
    for (let k = 0, got = 0; k < 900 && got < 70; k++) {
      const e = lerp(gb[0], gb[1], rnd()), n = lerp(gb[2], gb[3], rnd()), s = 2.4 + rnd() * 1.6;
      if (!Plane.contains(garden, e, n) || near(e, n, 5.2) || !clear(e, n, 2.6)) continue;
      spots.push([e, n]);
      const g = Terrain.heightAt(e, n), rot = rnd() * TAU, tone = col.pine[got % 3];
      const tbN = Tiles.builderAt(e, n, 'alberi'), tbF = Tiles.builderAt(e, n, 'alberiLontani');
      const [th, cy, cw, ch] = [s * 2.6, s * 3.0, s * 1.35, s * 0.42];          // pino a ombrello, più alto che nella Pineta
      Tiles.put(tbN, shapes.trunk, col.bark, e, g - 0.2, n, 1.4, th, 1.4, rot);
      Tiles.put(tbN, shapes.round, tone, e, g + cy, n, cw, ch, cw, rot);
      Tiles.put(tbN, shapes.round, tone, e + Math.cos(rot) * cw * 0.5, g + cy - ch * 0.5, n + Math.sin(rot) * cw * 0.5, cw * 0.6, ch * 0.8, cw * 0.6, rot);
      if (got % 2 === 0) Tiles.put(tbF, shapes.round, tone, e, g + cy, n, cw, ch, cw, rot);
      got++;
    }
    // cipressi altissimi attorno allo spazio piano, più fitti attorno alla cappella (che resta «ben nascosta»)
    const [rx, rz] = this.local(...this.radura), [cx, cz] = this.local(...this.cappella);
    const cyp = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU + 0.3;
      cyp.push(this.at(cx + Math.cos(a) * 9.5, cz + Math.sin(a) * 8.5));
    }
    const B = this.back;
    for (let k = 0; k < 16; k++) cyp.push(this.at(lerp(B[0] + 2, B[1] - 2, rnd()), lerp(B[2] + 2, B[3] + 3, rnd())));
    for (const [e, n] of cyp) {
      if (near(e, n, 3.2) || !clear(e, n, 1.6) || Math.hypot(...this.local(e, n).map((v, i) => v - [rx, rz][i])) < 9) continue;
      spots.push([e, n]);
      const g = Terrain.heightAt(e, n), h = 15 + rnd() * 6, r = 1.0 + rnd() * 0.35, tone = col.cypress[spots.length % 3];
      const tbN = Tiles.builderAt(e, n, 'alberi');
      Tiles.put(tbN, shapes.trunk, col.bark, e, g - 0.2, n, 1.2, 1.6, 1.2, 0);
      tbN.addGeometry(new THREE.ConeGeometry(r, h, 6).translate(e, g + 1.2 + h / 2, -n), tone);
      tbN.addGeometry(new THREE.ConeGeometry(r * 1.15, h * 0.35, 6).translate(e, g + 1.4 + h * 0.18, -n), tone);
      Tiles.builderAt(e, n, 'alberiLontani').addGeometry(new THREE.ConeGeometry(r, h, 4).translate(e, g + 1.2 + h / 2, -n), tone);
    }
    // l'albero secco coi rami nudi (satellite)
    {
      const [e, n] = this.secco, g = Terrain.heightAt(e, n), tb = Tiles.builderAt(e, n, 'alberi');
      tb.addGeometry(new THREE.CylinderGeometry(0.22, 0.38, 7, 5).translate(e, g + 3.4, -n), col.dead);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + rnd() * 0.6, tilt = 0.55 + rnd() * 0.5, len = 2.4 + rnd() * 2.6, y = g + 3.8 + rnd() * 3;
        const br = new THREE.CylinderGeometry(0.05, 0.13, len, 4).translate(0, len / 2, 0).rotateZ(-tilt).rotateY(a);
        tb.addGeometry(br.translate(e, y, -n), col.dead);
      }
    }
    // rovi alla base del Casino e lungo il muro di cinta, erba secca sulla scarpata verso la SP201
    const bramble = (e, n, s, k) => {
      if (!Details.free(e, n, s + 0.5) || this._inCasino(e, n, 0.3)) return;
      const tb = Tiles.builderAt(e, n, 'dettagli'), g = Terrain.heightAt(e, n);
      Tiles.put(tb, shapes.round, col.bramble[k % 4], e, g + s * 0.35, n, s, s * 0.6, s * 0.85, k);
    };
    for (let k = 0; k < 26; k++) {
      const side = Math.floor(rnd() * 4), t = rnd() * 2 - 1, d = 1.0 + rnd() * 1.8;
      const [x, z] = side < 2 ? [t * this.hl, (side ? 1 : -1) * (this.hw + d)] : [(side === 2 ? 1 : -1) * (this.hl + d), t * this.hw];
      bramble(...this.at(x, z), 0.7 + rnd() * 0.8, k);
    }
    for (const line of this.walls) for (let i = 0; i + 1 < line.length; i++) {
      const A = line[i], B = line[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      for (let s = 2; s < L; s += 7 + rnd() * 8) {
        const t = s / L, side = rnd() < 0.5 ? 1 : -1, off = 1.1 + rnd() * 1.6;
        const e = lerp(A[0], B[0], t) - ((B[1] - A[1]) / L) * off * side, n = lerp(A[1], B[1], t) + ((B[0] - A[0]) / L) * off * side;
        bramble(e, n, 0.6 + rnd() * 0.9, Math.round(s));
      }
    }
    // la radura: un tappeto d'erba più verde attorno alla goccia della figurina
    {
      const [e0, n0] = this.radura, tb = Tiles.builderAt(e0, n0, 'dettagli');
      for (let k = 0; k < 10; k++) {
        const a = rnd() * TAU, r = rnd() * 7, e = e0 + Math.cos(a) * r, n = n0 + Math.sin(a) * r;
        if (!Details.free(e, n, 0.8)) continue;
        Tiles.put(tb, shapes.round, k % 2 ? col.grass : col.ivy[1], e, Terrain.heightAt(e, n) + 0.02, n, 1.2 + rnd(), 0.07, 1.0 + rnd(), a);
      }
    }
  },

  /** Dentro la sagoma del Casino (più `pad` m), torrette comprese. */
  _inCasino(e, n, pad) {
    const [x, z] = this.local(e, n);
    return Math.abs(x) < this.hl + 1.2 + pad && Math.abs(z) < this.hw + 1.2 + pad;
  },

  /**
   * La cappella di famiglia, «ben nascosta» tra i cipressi (FAI). Nessuna foto: piccola, a capanna, intonaco consunto,
   * la porta e la croce, girata verso la radura e il Casino; nel posto proposto col piano (spazio piano a sud-est).
   */
  cappellaFamiglia() {
    const col = this.col, [e, n] = this.cappella, tb = Tiles.builderAt(e, n, 'dettagli');
    const [x0, z0] = this.local(e, n), [rx, rz] = this.local(...this.radura), a = Math.atan2(rz - z0, rx - x0);
    const fx = Math.cos(a), fz = Math.sin(a), fw = [this.u[0] * fx + this.f[0] * fz, this.u[1] * fx + this.f[1] * fz];   // verso la radura
    const W = 4.6, D = 6.4, H = 4.2, y = Math.min(Terrain.heightAt(e, n), this.yb + 0.2);
    const side = [-fw[1], fw[0]];
    tb.box(e, n, y - 0.6, D, H + 0.6, W, fw, col.plaster);
    // intonaco consunto: chiazze più scure e la pietra che si vede sotto
    const rnd = rng(1582);
    for (let k = 0; k < 6; k++) {
      const s = rnd() < 0.5 ? 1 : -1, along = (rnd() - 0.5) * (D - 1.4), h = 0.6 + rnd() * 1.4;
      tb.box(e + fw[0] * along + side[0] * s * (W / 2 + 0.01), n + fw[1] * along + side[1] * s * (W / 2 + 0.01), y + rnd() * (H - h), 0.8 + rnd() * 1.4, h, 0.04, fw, col.plasterDark);
    }
    const frame = wallFrame(tb, [e + fw[0] * (D / 2), n + fw[1] * (D / 2)], fw);
    frame.box(1.5, 2.6, 0.12, col.wood, 0, y, 0.06);                          // la porta
    for (const s of [-1, 1]) frame.box(0.28, 2.9, 0.2, col.plasterDark, s * 0.9, y, 0.1);
    frame.box(2.1, 0.32, 0.22, col.plasterDark, 0, y + 2.85, 0.11);
    frame.add(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 10).rotateX(Math.PI / 2), col.hole, 0, y + 3.65, 0.06);   // oculo
    // tetto a capanna di coppi col frontone, e la croce di pietra in cima
    const rise = 1.6, P = (al, sd, yy) => [e + fw[0] * al + side[0] * sd, yy, -(n + fw[1] * al + side[1] * sd)];
    const yt = y + H, hd = D / 2 + 0.3, hs = W / 2 + 0.35;
    tb.quad(P(-hd, -hs, yt), P(hd, -hs, yt), P(hd, 0, yt + rise), P(-hd, 0, yt + rise), col.tiles, null, [-side[0], 1, side[1]]);
    tb.quad(P(hd, hs, yt), P(-hd, hs, yt), P(-hd, 0, yt + rise), P(hd, 0, yt + rise), col.tiles, null, [side[0], 1, -side[1]]);
    for (const s of [-1, 1]) tb.tri(P(s * (D / 2), -W / 2, yt), P(s * (D / 2), W / 2, yt), P(s * (D / 2), 0, yt + rise - 0.1), col.plaster, null, [fw[0] * s, 0, -fw[1] * s]);
    frame.box(0.16, 1.1, 0.16, col.white[2], 0, yt + rise - 0.1, -0.1);
    frame.box(0.62, 0.15, 0.16, col.white[2], 0, yt + rise + 0.62, -0.1);
  },
};

/**
 * CORVI DEL CASINO DI MENINNI (blocco N4, sì del committente): qualche forma scura che gira sopra il rudere battendo le ali
 * e planando. Una mesh sola (una draw call), visibile solo vicino al Casino; le ali le muove la CPU (poche centinaia di vertici).
 */
const Corvi = {
  mesh: null, birds: [],
  build() {
    if (!Meninni.ok) return null;
    const N = 7, base = this.shape(), per = base.length / 3;
    const pos = new Float32Array(N * base.length);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    const m = new THREE.MeshLambertMaterial({ color: '#1c1a1e', flatShading: true, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'corvi';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const rnd = rng(1583);
    for (let k = 0; k < N; k++) {
      this.birds.push({ r: 14 + rnd() * 26, w: (rnd() < 0.5 ? 1 : -1) * (0.28 + rnd() * 0.14), a: rnd() * TAU, h: 6 + rnd() * 14,
        bob: rnd() * TAU, flap: rnd() * TAU, glide: rnd() * 6, s: 0.85 + rnd() * 0.3, off: [(rnd() - 0.5) * 16, (rnd() - 0.5) * 16] });
    }
    Object.assign(this, { base, per, t: 0 });
    return this.mesh;
  },
  /** Un corvo: corpo a fuso, testa col becco, coda a ventaglio e due ali a due pezzi (x a destra, y in alto, z avanti). */
  shape() {
    const v = [];
    const T = (a, b, c) => v.push(...a, ...b, ...c);
    const nose = [0, 0.02, 0.42], tail = [0, 0.03, -0.32], top = [0, 0.1, 0.02], bot = [0, -0.08, 0.02], L = [-0.09, 0, 0.02], R = [0.09, 0, 0.02];
    T(nose, top, R); T(nose, L, top); T(nose, R, bot); T(nose, bot, L); T(tail, R, top); T(tail, top, L); T(tail, bot, R); T(tail, L, bot);
    T([-0.04, 0.03, -0.3], [0.04, 0.03, -0.3], [0.13, 0.02, -0.6]); T([-0.04, 0.03, -0.3], [0.13, 0.02, -0.6], [-0.13, 0.02, -0.6]);
    for (const s of [-1, 1]) {
      // ala interna e punta: i vertici con |x| > 0,3 sono la punta (si muovono di più)
      T([s * 0.07, 0.02, 0.14], [s * 0.07, 0.02, -0.12], [s * 0.34, 0.02, 0.1]);
      T([s * 0.07, 0.02, -0.12], [s * 0.34, 0.02, -0.14], [s * 0.34, 0.02, 0.1]);
      T([s * 0.34, 0.02, 0.1], [s * 0.34, 0.02, -0.14], [s * 0.62, 0.02, -0.1]);
    }
    return Float32Array.from(v);
  },
  /** A ogni fotogramma: visibili solo vicino al Casino (e dentro la vista), giri larghi sopra il rudere. */
  update(dt, camera) {
    if (!this.mesh) return;
    const [ce, cn] = Meninni.c, d = Math.hypot(camera.position.x - ce, -camera.position.z - cn);
    this.mesh.visible = d < 330;
    if (!this.mesh.visible) return;
    this.t += dt;
    const P = this.mesh.geometry.attributes.position, A = P.array, B = this.base, y0 = Meninni.top;
    this.birds.forEach((b, k) => {
      b.a += b.w * dt * (10 / b.r) * 2.2;
      b.glide -= dt;
      if (b.glide < -3 - (k % 3)) b.glide = 2 + ((k * 1.7) % 4);                // alterna battito e planata
      const flapping = b.glide < 0, ph = (b.flap += dt * (flapping ? 11 : 0));
      const wing = flapping ? Math.sin(ph) : 0.18;
      const e = ce + b.off[0] + Math.cos(b.a) * b.r, n = cn + b.off[1] + Math.sin(b.a) * b.r;
      const y = y0 + b.h + Math.sin(this.t * 0.4 + b.bob) * 2.5;
      // verso di volo (tangente) e inclinazione in virata
      const te = -Math.sin(b.a) * Math.sign(b.w), tn = Math.cos(b.a) * Math.sign(b.w), bank = -0.35 * Math.sign(b.w);
      const fx = te, fz = -tn, rx = -fz, rz = fx, s = b.s * 1.6;
      const cb = Math.cos(bank), sb = Math.sin(bank);
      for (let i = 0; i < this.per; i++) {
        let x = B[i * 3], yy = B[i * 3 + 1], z = B[i * 3 + 2];
        const ax = Math.abs(x);
        if (ax > 0.08) yy += wing * (ax > 0.3 ? 0.1 + (ax - 0.3) * 0.75 : (ax - 0.07) * 0.38);
        const xr = x * cb - yy * sb, yr = x * sb + yy * cb;                      // virata attorno all'asse del corpo
        const o = (k * this.per + i) * 3;
        A[o] = e + (rx * xr + fx * z) * s; A[o + 1] = y + yr * s; A[o + 2] = -n + (rz * xr + fz * z) * s;
      }
    });
    P.needsUpdate = true;
  },
};

export { Corvi, Meninni };
