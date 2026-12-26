// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, TAU, clamp, hash2, lerp } from '../util.js';
import { DATA, GEO, PROSPETTI } from '../dati.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { CONFIG } from '../config.js';
import { TileBuilder, Tiles } from '../riquadri.js';
import { Celle } from '../celle.js';
import { Istanze, forma } from '../istanze.js';
import { Details } from './index.js';
import { LuoghiBosco } from '../luoghi-bosco.js';
import { Stazione } from '../stazione.js';

/**
 * VILLETTE DEL LICEO TARANTINO (blocco N4b, piano approvato dal committente il 14/10/2026): tutto il triangolo tra Via
 * Eugenio Montale, Via Salvatore Quasimodo e Via Carlo Bertocchi (nomi OSM; il poeta è Carlo Betocchi). Le 16 sagome
 * (tipo 13 di GEO.city) sono schiere di villette e palazzine di 3–5 livelli: piani contati su Street View (maggio e
 * ottobre 2025, tabella LIVELLI della pipeline), tetti visti sul satellite (GEO.villette.case: unità diverse, coppi,
 * pannelli, attico). Ogni sagoma si divide in unità lungo il lato lungo (8–9 m nella fila di Via Palazzeschi, 6 m sotto
 * Piazza Digiesi); ogni unità ha il suo intonaco (bianco, crema, beige, giallino), lo zoccolo, il tetto alla sua quota
 * (segue il pendio), i balconi con la soletta e la ringhiera, la terrazza col parapetto vero o il tetto a falde in coppi
 * col colmo di traverso. Finestre, persiane, tapparelle, porte-finestre, pluviali e sbarre li disegna lo shader della
 * città (SURF.VILLETTA, SURF.RINGHIERA): zero triangoli. Attorno, nello strato dei dettagli (solo da vicino), i
 * giardinetti con l'erba, il muretto con la ringhiera e il cancello tra i pilastri verso la via, le siepi, qualche
 * albero; nelle quattro piazzette OSM cedri e pini alti, siepi di bordo e panchine (Street View, Piazza Concordia).
 */
const Villette = {
  PIANO: 3.0, PARAPETTO: 1.0,
  walls: ['#f1ede5', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#e6cdb4', '#d5dbc3', '#f4efe2', '#e9d9bd'],
  terraces: ['#b9b4aa', '#aaa49a', '#c3b9a7', '#a39383'],
  tiles: ['#b55a3d', '#a9533a', '#c0694a', '#b0603f'],
  count: { villette: 0, unita: 0, balconi: 0, giardini: 0, alberi: 0 },
  piazze: [],

  palettes: {
    villette: ['#f1ede5', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#e6cdb4', '#d5dbc3', '#f4efe2', '#e9d9bd'],
    centro_moderno: ['#f2eee6', '#ebe1c9', '#e3d4b6', '#f0e2b3', '#dfdad3', '#e7cfb7', '#d7dcc5', '#f5f0e4', '#eadabe', '#e4dbce', '#ded5c5', '#efe0cb'],
    centro_storico: ['#f4efe2', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#ebd8b3', '#dfc17b', '#ede7da', '#ded5c4', '#d5dbc3'],
    nord_est: ['#f0ece4', '#e9dfc6', '#ded4b5', '#ebe1be', '#dad7d0', '#e4cbaf', '#d2dac0', '#f1ebd8', '#e6d5b7', '#dfd5c8'],
    sud_ovest: ['#f1ede5', '#ebe0c7', '#e2d2b3', '#efe0b0', '#dedad2', '#e6cdb4', '#d5dbc3', '#f4efe2', '#e9d9bd', '#e0d8cc'],
    pip: ['#c8c6c0', '#b8b5ae', '#cfc8ba', '#dedad2', '#d2cbbe', '#bbb5aa', '#a9a49c', '#c2beb4'],
    agro: ['#fbf8f2', '#f4efe6', '#ede5d4', '#ded4be', '#cebfa5', '#d9c5a5', '#ebe0c7', '#e5dac8'],
  },

  activeZones: new Set(['villette', 'centro_moderno', 'centro_storico', 'nord_est', 'sud_ovest', 'pip', 'agro']),

  zone(b) {
    if (b.kind === 13) return 'villette';
    const c = b.c ?? Plane.centroid(b.rings[0]);
    const e = c[0], n = c[1];
    if (b.isOld || (e > -160 && e < 330 && n > -170 && n < 340 && (b.kind === 0 || b.kind === 4))) return 'centro_storico';
    if (DATA.tipoZolla(e, n) === 'pip') return 'pip';   // fase 4, blocco 8: la zolla del P.I.P. dai dati
    if (e < -100 || (e > 1000 && n < -350) || n > 1500 || (e > 1600 && n < 200) || e > 2760) return 'agro';
    if (e >= 150 && e <= 550 && n >= 120 && n <= 650) return 'centro_moderno';
    if (n > 550 || (e > 550 && n > 0)) return 'nord_est';
    return 'sud_ovest';
  },

  shouldPrepare(b) {
    if (b.kind === 13) return true;
    if (b.kind === 1 || b.kind === 7 || b.kind === 11 || b.kind === 12 || b.kind === 14 || b.kind === 15 || b.facade) return false;
    if (b.name === 'Scuola media Santomasi' || b.kind === 10 || Stazione.tinta(b) || LuoghiBosco.TINTE[b.name]) return false;      // i padiglioni della Fiera non sono case
    const z = this.zone(b);
    return this.activeZones.has(z);
  },

  config(b) {
    const z = this.zone(b);
    const h = b.height ?? 9;
    const pal = this.palettes[z] ?? this.walls;
    let unita = 8.0, coppiProb = 0.0, pannelliProb = 0.45, atticoProb = 0.0, balcProb = 0.85, garageProb = 0.35;
    let railTypes = [0, 0, 1, 1, 2, 3, 4];
    if (z === 'villette') {
      unita = 8.0;
    } else if (z === 'centro_storico') {
      unita = h > 10 ? 9.0 : 7.0;
      coppiProb = 0.75;
      pannelliProb = 0.08;
      atticoProb = 0.0;
      balcProb = 0.70;
      railTypes = [0, 0, 0, 0, 4, 4];
    } else if (z === 'pip') {
      unita = 18.0;
      coppiProb = 0.0;
      pannelliProb = 0.70;
      atticoProb = 0.0;
      balcProb = 0.15;
      railTypes = [0, 0, 0];
    } else if (z === 'agro') {
      unita = 10.0;
      coppiProb = 0.90;
      pannelliProb = 0.10;
      atticoProb = 0.0;
      balcProb = 0.40;
      railTypes = [0, 0, 4];
    } else {
      unita = h >= 18 ? 14.0 : h >= 12 ? 11.5 : 9.0;
      coppiProb = h <= 7 ? 0.25 : 0.05;
      pannelliProb = 0.50;
      atticoProb = h >= 12 ? 0.40 : 0.0;
      balcProb = 0.88;
      garageProb = h >= 7 ? 0.45 : 0.2;
    }
    return { z, unita, pal, coppiProb, pannelliProb, atticoProb, balcProb, garageProb, railTypes };
  },

  /** Riga di GEO.villette.case dell'edificio (indice in GEO.city): larghezza delle unità e unità diverse. */
  _row(index) {
    this._table ??= new Map((GEO.villette?.case ?? []).map(([k, unita, righe]) => [k, { unita, righe }]));
    return this._table.get(index) ?? { unita: 8, righe: [] };
  },

  /**
   * Da Tiles.placeBuildings: le unità della schiera (strisce di traverso al lato lungo), ognuna col tetto sopra il suo
   * terreno più alto; b.top diventa il più alto (col colmo dei coppi).
   */
  prepare(b) {
    const isVil = b.kind === 13;
    const cfg = this.config(b);
    const row = isVil ? this._row(b.index) : null;
    const unitaWidth = isVil ? row.unita : cfg.unita;
    const outer = b.rings[0], rect = Plane.orientedRect(outer), { c, u } = rect;
    const S = ([e, n]) => (e - c[0]) * u[0] + (n - c[1]) * u[1];
    const s0 = Math.min(...outer.map(S)), s1 = Math.max(...outer.map(S));
    const K = Math.max(1, Math.round((s1 - s0) / unitaWidth));
    const units = [];
    const bHoles = b.rings.slice(1);
    for (let k = 0; k < K; k++) {
      const a = lerp(s0, s1, k / K), z = lerp(s0, s1, (k + 1) / K);
      let poly = outer;
      if (k > 0) poly = Plane.clipHalfPlane(poly, (p) => S(p) - a);
      if (k < K - 1) poly = Plane.clipHalfPlane(poly, (p) => z - S(p));
      poly = poly.filter((p, i) => { const q = poly[(i + 1) % poly.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05; });
      if (poly.length < 3 || Math.abs(Plane.signedArea(poly)) < 3) { units.push(null); continue; }
      if (Plane.signedArea(poly) < 0) poly = [...poly].reverse();          // antiorario visto dall'alto

      const uHoles = [];
      for (const H of bHoles) {
        let hp = H;
        if (k > 0) hp = Plane.clipHalfPlane(hp, (p) => S(p) - a);
        if (k < K - 1) hp = Plane.clipHalfPlane(hp, (p) => z - S(p));
        hp = hp.filter((p, i) => { const q = hp[(i + 1) % hp.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05; });
        if (hp.length >= 3 && Math.abs(Plane.signedArea(hp)) >= 3) {
          if (Plane.signedArea(hp) > 0) hp = [...hp].reverse();
          uHoles.push(hp);
        }
      }

      const g = poly.map(([e, n]) => Terrain.heightAt(e, n)), seed = hash2((b.index ?? 0) * 37 + k, 911);
      let height = b.height, code = 0;
      if (isVil) {
        for (const [e, n, h, cd] of row.righe) if (Plane.contains(poly, e, n)) { if (h) height = h; code |= cd; }
      }
      const [uCe, uCn] = Plane.centroid(poly);
      const inSightCone = uCe > -55 && uCe < 20 && uCn > 10 && uCn < 310;
      const h3 = (i) => hash2((b.index ?? 0) * 53 + k * 7 + i, 313);
      const coppi = inSightCone ? false : (isVil ? ((code & 1) !== 0) : (h3(15) < cfg.coppiProb));
      const pannelli = isVil ? ((code & 2) !== 0) : (!coppi && !inSightCone && h3(16) < cfg.pannelliProb);
      const attico = isVil ? ((code & 4) !== 0) : (!coppi && !inSightCone && h3(17) < cfg.atticoProb);
      const gMax = Math.max(...g);
      const top = gMax + height - (coppi ? this.PARAPETTO - 0.3 : 0);
      const wallColor = new THREE.Color(cfg.pal[Math.floor(h3(1) * cfg.pal.length)]);
      const rail = cfg.railTypes[Math.floor(h3(2) * cfg.railTypes.length)];
      units.push({
        k, a, z, poly, holes: uHoles, g, gMax, top, coppi, pannelli, attico, seed,
        rise: coppi ? Math.min(1.8, (z - a) * 0.28) : 0,
        wall: wallColor,
        rail,
        tapp: h3(3) < 0.55,
        stone: h3(4) < 0.4,
        bands: h3(5) < 0.5,
        garage: h3(6) < cfg.garageProb,
        balc: h3(7) < cfg.balcProb,
        hedge: h3(8) < 0.6,
        tree: h3(9),
      });
    }
    b.vil = { S, u, v: rect.v, c, K, units };
    b.hasGardens = (cfg.z !== 'pip');
    let top = -Infinity;
    for (const un of units) if (un) top = Math.max(top, un.top + un.rise);
    b.top = top;
    if (isVil) this.count.villette++;
    this.count.unita += units.filter(Boolean).length;
  },

  /** Lato P→Q di un'unità sul taglio con la vicina: −1 o +1 (verso la vicina), 0 se è un muro esterno. */
  _cut(V, un, P, Q) {
    const on = (s) => Math.abs(V.S(P) - s) < 1e-4 && Math.abs(V.S(Q) - s) < 1e-4;
    if (un.k > 0 && V.units[un.k - 1] && on(un.a)) return -1;
    if (un.k < V.K - 1 && V.units[un.k + 1] && on(un.z)) return 1;
    return 0;
  },

  /** Il punto P sta sul confine con un'altra unità (lì scende il pluviale). */
  _onCut(V, un, P) {
    return (un.k > 0 && Math.abs(V.S(P) - un.a) < 1e-4) || (un.k < V.K - 1 && Math.abs(V.S(P) - un.z) < 1e-4);
  },

  /**
   * Da Tiles._building: muri delle unità (SURF.VILLETTA), salti tra unità di altezza diversa, balconi, terrazze col
   * parapetto, pannelli, torrini e attico, o i coppi. Da lontano (`far`) solo muri e tetti.
   */
  building(tb, b, far) {
    const V = b.vil;
    if (!V) return;
    const col = new THREE.Color(), base = b.base, P3 = (p, y) => [p[0], y, -p[1]];
    for (const un of V.units) {
      if (!un) continue;
      const { poly, g, top } = un, n = poly.length, par = un.coppi ? 0 : this.PARAPETTO, roofY = top - par;
      for (let i = 0; i < n; i++) {
        const P = poly[i], Q = poly[(i + 1) % n], gp = g[i], gq = g[(i + 1) % n];
        const L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (L < 0.05) continue;
        const ox = (Q[1] - P[1]) / L, on = -(Q[0] - P[0]) / L, side = this._cut(V, un, P, Q);
        col.copy(un.wall).multiplyScalar(0.97 + hash2(b.index ?? 0, i + un.k * 17) * 0.04);
        const nb = side ? V.units[un.k + side] : null;
        if (nb) {
          // sul taglio: il salto verso la vicina più bassa (senza zoccolo né balconi)
          if (nb.top + nb.rise * 0.5 < top - 0.25) {
            const y0 = nb.top - 0.05, nbr = this._bays(L), kx = this._kx(0, true, false), w = this._wc(un, false, true);
            const info = [kx, y0 - 9, top, w, kx, y0 - 9, top, w + nbr, kx, y0 - 9, top, w + nbr, kx, y0 - 9, top, w];
            tb.quad(P3(P, y0), P3(Q, y0), P3(Q, top), P3(P, top), col, info, [ox, 0, -on]);
          }
        } else {
          // muro esterno: finestre per campata (circa 3 m), balconi sui lati lunghi
          const nbays = this._bays(L), gm = Math.max(gp, gq);
          const long = V.K === 1 || L >= 5.5 || Math.abs(((Q[0] - P[0]) * V.u[0] + (Q[1] - P[1]) * V.u[1]) / L) > 0.6;
          let nBalc = 0;
          for (let f = 0; f < 12; f++) { if (roofY - (f + 1) * this.PIANO >= gm + 2.0) nBalc++; else break; }
          const withBalc = un.balc && long && L >= 3.4 && nBalc > 0;
          const kx = this._kx(withBalc ? nBalc : 0, false, un.garage && long);
          const w = this._wc(un, this._onCut(V, un, P), false);
          const info = [kx, gp, top, w, kx, gq, top, w + nbays, kx, gq, top, w + nbays, kx, gp, top, w];
          tb.quad(P3(P, base), P3(Q, base), P3(Q, top), P3(P, top), col, info, [ox, 0, -on]);
          if (!far && withBalc) this._balconies(Details.minore(b.c, tb), b, un, P, Q, L, [ox, on], roofY, nBalc, col);   // fase 4, blocco 2: nella cella; blocco 7: istanze
        }
        if (!far && !un.coppi) {
          // parapetto: la faccia interna (verso la terrazza), anche sui tagli: tra due terrazze alla stessa quota fa il muretto
          const inner = new THREE.Color().copy(un.wall).multiplyScalar(0.9);
          tb.quad(P3(Q, roofY), P3(P, roofY), P3(P, top), P3(Q, top), inner, null, [-ox, 0, on]);
        }
      }
      // buchi cortile interni
      if (un.holes && un.holes.length > 0) {
        for (const hPoly of un.holes) {
          const hn = hPoly.length;
          for (let i = 0; i < hn; i++) {
            const P = hPoly[i], Q = hPoly[(i + 1) % hn], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
            if (L < 0.05) continue;
            const ox = -(Q[1] - P[1]) / L, on = (Q[0] - P[0]) / L;
            col.copy(un.wall).multiplyScalar(0.95);
            const nbays = this._bays(L);
            const kx = this._kx(0, true, false), w = this._wc(un, false, true);
            const info = [kx, base, top, w, kx, base, top, w + nbays, kx, base, top, w + nbays, kx, base, top, w];
            tb.quad(P3(P, base), P3(Q, base), P3(Q, top), P3(P, top), col, info, [ox, 0, -on]);
            if (!far && !un.coppi) {
              const inner = new THREE.Color().copy(un.wall).multiplyScalar(0.9);
              tb.quad(P3(Q, roofY), P3(P, roofY), P3(P, top), P3(Q, top), inner, null, [-ox, 0, on]);
            }
          }
        }
      }
      if (un.coppi) {
        const mid = (un.a + un.z) / 2, cc = [V.c[0] + V.u[0] * mid, V.c[1] + V.u[1] * mid];
        Buildings.gableOnFootprint(tb, poly, { c: cc, u: V.v, v: V.u, hl: 1, hw: (un.z - un.a) / 2 }, top, un.rise,
          col.set(this.tiles[Math.floor(un.seed * this.tiles.length)]), new THREE.Color().copy(un.wall).multiplyScalar(0.95));
        continue;
      }
      // terrazza
      const tris = THREE.ShapeUtils.triangulateShape(poly.map(([e, nn]) => new THREE.Vector2(e, nn)), (un.holes || []).map((h) => h.map(([e, nn]) => new THREE.Vector2(e, nn))));
      const allPts = [poly, ...(un.holes || [])].flat();
      col.set(this.terraces[Math.floor(un.seed * 7) % this.terraces.length]).multiplyScalar(0.97 + un.seed * 0.05);
      for (const [x, y, z] of tris) tb.tri(P3(allPts[x], roofY + 0.02), P3(allPts[y], roofY + 0.02), P3(allPts[z], roofY + 0.02), col, null, [0, 1, 0]);
      if (!far) this._roofThings(Details.minore(b.c, tb), b, un, roofY);
    }
    if (this._gruppo) { this._ist.chiudi(this._gruppo); this._gruppo = null; }   // fase 4, blocco 7: i balconi di questa sagoma
  },

  /** Numero di campate di un muro lungo L (circa 3 m l'una, almeno una). */
  _bays(L) { return Math.max(1, Math.round(L / 3)); },
  /** aInfo.x dei muri: 17 più il codice (balconi per piano dal tetto, niente zoccolo, garage al piano terra). */
  _kx(nBalc, noZoc, garage) { return 16.55 + (Math.min(nBalc, 7) + (noZoc ? 8 : 0) + (garage ? 16 : 0)) * 0.028; },
  /** Codice dei muri in aInfo.w (× 1000): fasce, tapparelle, pluviale all'inizio, parapetto, zoccolo di pietra. */
  _wc(un, pluv, step) { return 1000 * ((un.bands ? 1 : 0) + (un.tapp ? 2 : 0) + (pluv && !step ? 4 : 0) + (un.coppi ? 0 : 8) + (un.stone ? 16 : 0)); },

  /** Il punto `p` di un muro con normale esterna `o` sta su un fronte rilevato di PROSPETTI (entro 1 m, stesso verso)? */
  _rilevato([e, n], o) {
    return PROSPETTI.some(({ a, b }) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const s = (e - a[0]) * t[0] + (n - a[1]) * t[1], d = (e - a[0]) * t[1] - (n - a[1]) * t[0];
      return s > -0.2 && s < L + 0.2 && Math.abs(d) < 1 && o[0] * t[1] - o[1] * t[0] > 0.8;
    });
  },

  /**
   * Balconi lungo il muro P→Q (normale `o` verso l'esterno): soletta chiara e ringhiera (SURF.RINGHIERA: sbarre, vetro o
   * muratura), uno per piano dal tetto in giù finché il piano sta 2 m sopra il terreno; fuori dalle vie e dalle altre case.
   */
  _balconies(tb, b, un, P, Q, L, o, roofY, nBalc, wall) {
    const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], m0 = 0.35, m1 = L - 0.35;
    let D = 1.2;
    const at = (s, d) => [P[0] + t[0] * s + o[0] * d, P[1] + t[1] * s + o[1] * d];
    // dove il muro ha un fronte rilevato (PROSPETTI) i balconi inventati non si disegnano: spunterebbero sopra la facciata vera
    if ([m0, L * 0.3, L * 0.5, L * 0.7, m1].some((s) => this._rilevato(at(s, 0), o))) return;
    const ok = (d) => [m0, (m0 + m1) / 2, m1].every((s) => { const p = at(s, d); return Terrain.conformer.clearance(...p) > 0.5 && !Buildings.occupied(...p); });
    if (!ok(D)) D = 0.7;
    if (!ok(D)) return;
    const slab = new THREE.Color('#e7e3da').multiplyScalar(0.96 + un.seed * 0.05), y3 = (p, y) => [p[0], y, -p[1]];
    // fase 4, blocco 7: fuori dalle zone protette ogni balcone è un'istanza (stessa forma, scalata lungo il muro e in profondità)
    if (!Celle.protetta(...b.c)) {
      const g = this._gruppo ??= this._balconiIstanze().apri(this._datiCella(b.c)), A = at(m0, 0), Lr = m1 - m0, w = [wall.r, wall.g, wall.b];
      for (let f = 0; f < nBalc; f++) {
        const y = roofY - (f + 1) * this.PIANO;
        this._ist.metti(g, 0, [t[0] * Lr, 0, -t[1] * Lr, 0, 0, 1, 0, 0, o[0] * D, 0, -o[1] * D, 0, A[0], y, -A[1], 1], slab, { b: w, rail: un.rail });
        g.dati.y0 = Math.min(g.dati.y0, y - 0.18); g.dati.y1 = Math.max(g.dati.y1, y + 1);
        this.count.balconi++;
      }
      return;
    }
    for (let f = 0; f < nBalc; f++) {
      const y = roofY - (f + 1) * this.PIANO, A = at(m0, 0), B = at(m1, 0), C = at(m1, D), Dd = at(m0, D);
      // soletta: sopra, sotto, davanti e i due fianchi (contro il muro niente)
      tb.quad(y3(A, y), y3(B, y), y3(C, y), y3(Dd, y), slab, null, [0, 1, 0]);
      tb.quad(y3(A, y - 0.18), y3(Dd, y - 0.18), y3(C, y - 0.18), y3(B, y - 0.18), slab, null, [0, -1, 0]);
      tb.quad(y3(Dd, y - 0.18), y3(C, y - 0.18), y3(C, y), y3(Dd, y), slab, null, [o[0], 0, -o[1]]);
      tb.quad(y3(A, y - 0.18), y3(Dd, y - 0.18), y3(Dd, y), y3(A, y), slab, null, [-t[0], 0, t[1]]);
      tb.quad(y3(C, y - 0.18), y3(B, y - 0.18), y3(B, y), y3(C, y), slab, null, [t[0], 0, -t[1]]);
      // ringhiera: davanti e sui fianchi, alta 1 m
      const Cr = at(m1, D - 0.04), Dr = at(m0, D - 0.04), Lr = m1 - m0, h = 1.0, r = un.rail;
      const I = (s0, s1) => [18, s0, 0, r, 18, s1, 0, r, 18, s1, 1, r, 18, s0, 1, r];
      tb.quad(y3(Dr, y), y3(Cr, y), y3(Cr, y + h), y3(Dr, y + h), wall, I(0, Lr), [o[0], 0, -o[1]]);
      tb.quad(y3(A, y), y3(Dr, y), y3(Dr, y + h), y3(A, y + h), wall, I(0, D), [-t[0], 0, t[1]]);
      tb.quad(y3(Cr, y), y3(B, y), y3(B, y + h), y3(Cr, y + h), wall, I(0, D), [t[0], 0, -t[1]]);
      this.count.balconi++;
    }
  },

  /**
   * Fase 4, blocco 7: l'insieme di istanze dei balconi (una forma: soletta e ringhiera, disegnata come in `_balconies` su un
   * muro lungo 1 m con la soletta profonda 1 m; l'istanza la scala lungo il muro e in profondità, la ringhiera resta a 4 cm
   * dal bordo con `aOffZ`). Si accende come i dettagli minori della cella da 60 m del centro della sagoma (`_statoCella`).
   */
  _balconiIstanze() {
    if (this._ist) return this._ist;
    const tb = new TileBuilder(32), y3 = (p, y) => [p[0], y, -p[1]], K = new THREE.Color(0, 0, 0), W = new THREE.Color(1, 1, 1);
    const t = [1, 0], o = [0, -1], at = (s, d) => [t[0] * s + o[0] * d, t[1] * s + o[1] * d], y = 0;
    const A = at(0, 0), B = at(1, 0), C = at(1, 1), Dd = at(0, 1);
    tb.quad(y3(A, y), y3(B, y), y3(C, y), y3(Dd, y), K, null, [0, 1, 0]);
    tb.quad(y3(A, y - 0.18), y3(Dd, y - 0.18), y3(C, y - 0.18), y3(B, y - 0.18), K, null, [0, -1, 0]);
    tb.quad(y3(Dd, y - 0.18), y3(C, y - 0.18), y3(C, y), y3(Dd, y), K, null, [o[0], 0, -o[1]]);
    tb.quad(y3(A, y - 0.18), y3(Dd, y - 0.18), y3(Dd, y), y3(A, y), K, null, [-t[0], 0, t[1]]);
    tb.quad(y3(C, y - 0.18), y3(B, y - 0.18), y3(B, y), y3(C, y), K, null, [t[0], 0, -t[1]]);
    const Cr = at(1, 0.96), Dr = at(0, 0.96), h = 1.0;
    const I = (s0, s1) => [18, s0, 0, 0, 18, s1, 0, 0, 18, s1, 1, 0, 18, s0, 1, 0];
    tb.quad(y3(Dr, y), y3(Cr, y), y3(Cr, y + h), y3(Dr, y + h), W, I(0, 1), [o[0], 0, -o[1]]);
    tb.quad(y3(A, y), y3(Dr, y), y3(Dr, y + h), y3(A, y + h), W, I(0, 1), [-t[0], 0, t[1]]);
    tb.quad(y3(Cr, y), y3(B, y), y3(B, y + h), y3(Cr, y + h), W, I(0, 1), [t[0], 0, -t[1]]);
    const geo = tb.build(), pos = geo.attributes.position.array, info = geo.attributes.aInfo.array, col = geo.attributes.color.array, n = pos.length / 3;
    const asse = new Float32Array(n), offZ = new Float32Array(n), tinta = new Float32Array(n);
    for (let v = 0; v < n; v++) {
      tinta[v] = col[v * 3] > 32767 ? 1 : 0;
      if (info[v * 4] > 17.5) {                                    // ringhiera: davanti misura lungo il muro, sui fianchi in profondità
        const f = Math.floor(v / 3) * 3, fronte = [0, 1, 2].every((k) => Math.abs(pos[(f + k) * 3 + 2] - 0.96) < 1e-5);
        asse[v] = fronte ? 1 : 2;
      }
    }
    for (let v = 0; v < n; v++) if (Math.abs(pos[v * 3 + 2] - 0.96) < 1e-5) { pos[v * 3 + 2] = 1; offZ[v] = -0.04; }
    const stato = (g, ctx) => this._statoCella(g.dati, ctx);
    return (this._ist = Istanze.crea('balconi-villette', [['balconi-villette', forma(geo, { faccia: false, info, asse, offZ, tinta })]], Tiles.material, stato));
  },

  /** Dati di visibilità della cella da 60 m che contiene `c` (come in Celle.chiudi): scatola e livello. */
  _datiCella(c) {
    const C = Celle.C, i = Math.floor(c[0] / C), j = Math.floor(c[1] / C);
    return { i, j, e0: i * C, e1: (i + 1) * C, n0: j * C, n1: (j + 1) * C, y0: Infinity, y1: -Infinity, on: false, cella: false, centro: false };
  },

  /**
   * Come Celle.update per i dettagli minori: acceso entro CONFIG.celle.minori m dalla scatola della cella (quella della cella,
   * se c'è ancora, unita alle quote dei balconi), con l'isteresi; ombra dentro il quadrato delle ombre e, sul telefono, solo
   * nel centro storico. Restituisce il livello per Istanze (0 o 2, +4 con l'ombra).
   */
  _statoCella(d, ctx) {
    if (!d.cella) {
      const c = Celle.mappa.get(`${d.i},${d.j}`);
      if (c?.mesh) { d.cella = true; d.y0 = Math.min(d.y0, c.y0); d.y1 = Math.max(d.y1, c.y1); d.centro = c.centro; }
    }
    const { minori, isteresi } = CONFIG.celle, R = minori[ctx.light ? 'light' : 'pc'];
    const de = Math.max(d.e0 - ctx.e, 0, ctx.e - d.e1), dn = Math.max(d.n0 - ctx.n, 0, ctx.n - d.n1), dy = Math.max(d.y0 - ctx.y, 0, ctx.y - d.y1);
    d.on = Math.hypot(de, dn, dy) < R + (d.on ? isteresi : 0);
    if (!d.on) return 0;
    const se = Math.max(d.e0 - ctx.fe, 0, ctx.fe - d.e1), sn = Math.max(d.n0 - ctx.fn, 0, ctx.fn - d.n1);
    return 2 + (se <= ctx.raggio && sn <= ctx.raggio && (!ctx.light || d.centro) ? 4 : 0);
  },

  /** Sulla terrazza: i pannelli solari (dove il satellite li mostra), l'attico arretrato, qualche torrino delle scale. */
  _roofThings(tb, b, un, roofY) {
    const r = Plane.orientedRect(un.poly), { c, u, v, hl, hw } = r;
    const inside = (x, z) => Plane.contains(un.poly, c[0] + u[0] * x + v[0] * z, c[1] + u[1] * x + v[1] * z);
    if (un.attico) {
      const ax = hl * 0.62, az = hw * 0.55, ah = 2.8;
      const pts = [[-ax, -az], [ax, -az], [ax, az], [-ax, az]].map(([x, z]) => [c[0] + u[0] * x + v[0] * z, c[1] + u[1] * x + v[1] * z]);
      const kx = this._kx(0, true, false), w = this._wc(un, false, true) - 8000, top = roofY + ah;
      for (let i = 0; i < 4; i++) {
        const P = pts[i], Q = pts[(i + 1) % 4], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]), nb = this._bays(L);
        const ox = (Q[1] - P[1]) / L, on = -(Q[0] - P[0]) / L;
        tb.quad([P[0], roofY, -P[1]], [Q[0], roofY, -Q[1]], [Q[0], top, -Q[1]], [P[0], top, -P[1]], un.wall,
          [kx, roofY - 9, top + 0.2, w, kx, roofY - 9, top + 0.2, w + nb, kx, roofY - 9, top + 0.2, w + nb, kx, roofY - 9, top + 0.2, w], [ox, 0, -on]);
      }
      const roof = new THREE.Color(this.terraces[1]);
      tb.quad([pts[0][0], top, -pts[0][1]], [pts[1][0], top, -pts[1][1]], [pts[2][0], top, -pts[2][1]], [pts[3][0], top, -pts[3][1]], roof, null, [0, 1, 0]);
    }
    if (un.pannelli) {
      // file di pannelli inclinati verso sud: l'asse della terrazza più vicino al nord-sud fa da passo tra le file
      const panel = new THREE.Color('#2c3852'), back = new THREE.Color('#8f949a');
      const ns = Math.abs(u[1]) > Math.abs(v[1]), A = ns ? u : v, B = ns ? v : u, ha = ns ? hl : hw, hb = ns ? hw : hl;
      const sg = A[1] < 0 ? 1 : -1, S = [A[0] * sg, A[1] * sg];                // verso sud
      const pt = (x, z) => [c[0] + B[0] * x + S[0] * z, c[1] + B[1] * x + S[1] * z];
      const ins = (x, z) => Plane.contains(un.poly, ...pt(x, z));
      const W = hb - 0.8;
      for (let z = -ha + 0.8; z + 1.0 <= ha - 0.6; z += 1.9) {
        if (W < 0.8 || !ins(-W, z) || !ins(W, z) || !ins(-W, z + 1.0) || !ins(W, z + 1.0)) continue;
        const p = (x, zz, y) => { const q = pt(x, zz); return [q[0], roofY + y, -q[1]]; };
        tb.quad(p(-W, z, 0.75), p(-W, z + 1.0, 0.25), p(W, z + 1.0, 0.25), p(W, z, 0.75), panel, null, [S[0] * 0.4, 0.9, -S[1] * 0.4]);
        tb.quad(p(-W, z, 0.75), p(W, z, 0.75), p(W, z, 0.1), p(-W, z, 0.1), back, null, [-S[0], 0, S[1]]);
      }
    } else if (!un.attico && un.seed > 0.55 && Math.abs(Plane.signedArea(un.poly)) > 45 && inside(0, 0)) {
      tb.box(c[0], c[1], roofY, 2.4, 2.5, 2.8, u, new THREE.Color().copy(un.wall).multiplyScalar(0.95));   // torrino delle scale
    }
  },

  // ─── Attorno (Details.cityPlaces): giardinetti, recinzioni, siepi, alberi; le piazzette ───────────────────────────
  /** Dentro una delle quattro piazzette OSM (niente alberelli generici dei riquadri: lì cedri e pini). */
  inside(e, n) {
    for (const p of this.piazze) if (e > p.bb[0] && e < p.bb[1] && n > p.bb[2] && n < p.bb[3] && Plane.contains(p.pts, e, n)) return true;
    return false;
  },

  init() {
    this.piazze = (GEO.villette?.piazze ?? []).map((f) => { const pts = DATA.pairs(f); return { pts, bb: Plane.bbox(pts) }; });
  },

  ensureCol() {
    if (this.col) return;
    const C = (h) => new THREE.Color(h);
    this.col = {
      hedge: [C('#4b6a33'), C('#56763a'), C('#44612f')], lawn: [C('#7d9a4c'), C('#86a152'), C('#73904a')], pillar: C('#ece7dc'),
      wall: [C('#e8e2d4'), C('#d9cfbc'), C('#cbbfa8')], behind: C('#6e8a4e'), bark: C('#6b4a33'), leaf: [C('#5f7f3a'), C('#6f8a40'), C('#557334')],
      palm: [C('#5c7a34'), C('#6b8838')], cypress: C('#3f5a32'), cedar: [C('#3e5848'), C('#466352'), C('#38503f')],
      pine: [C('#4f6b35'), C('#5b7a3a')], wood: C('#8a5a36'), iron: C('#2b2826'), gap: C('#3f4a36'),
    };
  },

  build() {
    this.ensureCol();
    for (const b of DATA.city()) if (b.kind === 13 && b.vil) this._gardens(b);
    for (const p of this.piazze) this._piazza(p);
  },

  buildGardensZone(bb) {
    this.ensureCol();
    for (const b of DATA.city()) {
      if (b.vil && b.hasGardens && b.c && b.c[0] >= bb[0] && b.c[0] <= bb[1] && b.c[1] >= bb[2] && b.c[1] <= bb[3]) {
        this._gardens(b);
      }
    }
  },

  /**
   * Davanti a ogni muro esterno lungo, verso la via: se tra il muro e la via ci sono da 1,6 a 12 m liberi, il giardinetto
   * col prato, il muretto con la ringhiera e il cancello tra i pilastri sulla via, la siepe dietro e a volte un albero.
   */
  _gardens(b) {
    const V = b.vil;
    for (const un of V.units) {
      if (!un) continue;
      const { poly } = un, n = poly.length;
      for (let i = 0; i < n; i++) {
        const P = poly[i], Q = poly[(i + 1) % n], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (L < 2.5 || this._cut(V, un, P, Q)) continue;
        const vicino = ({ c, r }) => { const k = clamp(((c[0] - P[0]) * (Q[0] - P[0]) + (c[1] - P[1]) * (Q[1] - P[1])) / (L * L), 0, 1); return Math.hypot(P[0] + (Q[0] - P[0]) * k - c[0], P[1] + (Q[1] - P[1]) * k - c[1]) < r; };
        if (Details.senzaGiardini?.some(vicino)) continue;                                   // blocco 4.10: davanti al Teatro Vida
        const o = [(Q[1] - P[1]) / L, -(Q[0] - P[0]) / L], t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], M = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
        // quanto spazio c'è fino alla via (o fino a un'altra casa: allora niente)
        let depth = 0;
        for (let d = 1.0; d <= 12.5; d += 0.5) {
          const e = M[0] + o[0] * d, nn = M[1] + o[1] * d;
          if (Buildings.occupied(e, nn)) break;
          if (Terrain.conformer.clearance(e, nn) < 0.7) { depth = d - 0.45; break; }
        }
        if (depth < 1.6) continue;
        this._garden(b, un, P, t, o, L, depth, i);
      }
    }
  },

  _garden(b, un, P, t, o, L, depth, i) {
    const col = this.col, at = (s, d) => [P[0] + t[0] * s + o[0] * d, P[1] + t[1] * s + o[1] * d];
    // un pezzo da sa a sb lungo il muro, da da a db verso la via: libero agli spigoli e al centro (fuori dalle vie e dalle case)
    const clear = (sa, sb, da, db, gap = 0.3) => [[sa, da], [sb, da], [sb, db], [sa, db], [(sa + sb) / 2, (da + db) / 2]].every(([x, z]) => Details.free(...at(x, z), gap));
    const s0 = 0.15, s1 = L - 0.15, tb = Details.minore(at(L / 2, depth / 2)), h = (k) => hash2(b.index * 101 + un.k * 13 + i, k);
    // prato: strisce di 2 m che seguono il terreno, 3 cm sopra
    const lawn = col.lawn[Math.floor(h(1) * 3)], segs = Math.max(1, Math.round((s1 - s0) / 2));
    const d0 = 0.35, d1 = depth - 0.35, y = (p) => Terrain.heightAt(...p) + 0.04, v3 = (p) => [p[0], y(p), -p[1]];
    for (let k = 0; k < segs; k++) {
      const a = lerp(s0, s1, k / segs), c = lerp(s0, s1, (k + 1) / segs);
      if ([at(a, d1), at(c, d1)].some((q) => Terrain.conformer.clearance(...q) < 0.4)) continue;
      tb.quad(v3(at(a, d0)), v3(at(a, d1)), v3(at(c, d1)), v3(at(c, d0)), lawn, null, [0, 1, 0]);
    }
    // recinzione sulla via: muretto intonacato (o di pietra) con la ringhiera e il cancello tra i pilastri al centro
    const f = wallFrame(tb, at(L / 2, depth), o), wallC = col.wall[Math.floor(h(2) * 3)], railType = 10 + (un.rail === 3 || un.rail === 4 ? 0 : un.rail);
    const hw = 0.55, mh = 0.55 + h(3) * 0.35, rh = 1.55 - mh, gate = L >= 4;
    const pieces = gate ? [[s0, L / 2 - hw - 0.2], [L / 2 + hw + 0.2, s1]] : [[s0, s1]];
    for (const [a, c] of pieces) {
      if (c - a < 0.4) continue;
      const k = Math.max(1, Math.round((c - a) / 2.5));
      for (let q = 0; q < k; q++) {
        const xa = lerp(a, c, q / k), xb = lerp(a, c, (q + 1) / k), xm = (xa + xb) / 2 - L / 2, p = at((xa + xb) / 2, depth);
        if (!clear(xa, xb, depth - 0.15, depth + 0.15)) continue;
        const g = Terrain.heightAt(...p);
        f.box(xb - xa + 0.02, mh, 0.24, wallC, xm, g - 0.2, 0);
        // ringhiera sopra il muretto (davanti e dietro)
        const A = at(xa, depth - 0.02), B = at(xb, depth - 0.02), y0 = g + mh - 0.2, I = (s0_, s1_) => [18, s0_, 0, railType, 18, s1_, 0, railType, 18, s1_, 1, railType, 18, s0_, 1, railType];
        tb.quad([A[0], y0, -A[1]], [B[0], y0, -B[1]], [B[0], y0 + rh, -B[1]], [A[0], y0 + rh, -A[1]], col.behind, I(xa, xb), [o[0], 0, -o[1]]);
        tb.quad([B[0], y0, -B[1]], [A[0], y0, -A[1]], [A[0], y0 + rh, -A[1]], [B[0], y0 + rh, -B[1]], col.behind, I(xb, xa), [-o[0], 0, o[1]]);
      }
    }
    if (gate && clear(L / 2 - hw - 0.45, L / 2 + hw + 0.45, depth - 0.25, depth + 0.25)) {
      const g = Terrain.heightAt(...at(L / 2, depth));
      for (const s of [-1, 1]) f.box(0.42, 1.85, 0.42, col.pillar, s * (hw + 0.2), g - 0.2, 0);
      const A = at(L / 2 - hw, depth), B = at(L / 2 + hw, depth), y0 = g + 0.05, I = (a_, c_) => [18, a_, 0, 10, 18, c_, 0, 10, 18, c_, 1, 10, 18, a_, 1, 10];
      tb.quad([A[0], y0, -A[1]], [B[0], y0, -B[1]], [B[0], y0 + 1.5, -B[1]], [A[0], y0 + 1.5, -A[1]], col.gap, I(0, 2 * hw), [o[0], 0, -o[1]]);
      tb.quad([B[0], y0, -B[1]], [A[0], y0, -A[1]], [A[0], y0 + 1.5, -A[1]], [B[0], y0 + 1.5, -B[1]], col.gap, I(2 * hw, 0), [-o[0], 0, o[1]]);
    }
    // siepe dietro la recinzione (non davanti al cancello)
    if (un.hedge && depth > 2.2) {
      const hh = 1.2 + h(4) * 0.6, hd = 0.65, k = Math.max(1, Math.round((s1 - s0) / 2));
      for (let q = 0; q < k; q++) {
        const xa = lerp(s0, s1, q / k), xb = lerp(s0, s1, (q + 1) / k), xm = (xa + xb) / 2;
        if (gate && Math.abs(xm - L / 2) < hw + 0.8) continue;
        const p = at(xm, depth - 0.25 - hd / 2);
        if (!clear(xa, xb, depth - 0.25 - hd, depth - 0.2)) continue;
        tb.box(p[0], p[1], Terrain.heightAt(...p) - 0.1, xb - xa, hh * (0.92 + hash2(q, i) * 0.16), hd, t, col.hedge[(q + i) % 3]);
      }
    }
    // un albero nel giardino, lontano dal muro e dalla via
    if (depth >= 3.2 && un.tree < 0.55) {
      const s = L * (0.22 + 0.56 * h(5)), p = at(s, Math.min(depth - 1.8, 2.4)), r = 1.2 + h(6) * 0.5;
      if (Terrain.conformer.clearance(...p) > r + 0.8 && !Buildings.occupied(...p) && (!gate || Math.abs(s - L / 2) > 1.6)) {
        this._tree(tb, p, un.tree < 0.2 ? 'palma' : un.tree < 0.3 ? 'cipresso' : 'tondo', r, h(7));
        this.count.alberi++;
      }
    }
    this.count.giardini++;
  },

  /** Alberi da giardino: palma (fusto alto e ciuffo), cipresso, albero a chioma tonda (agrumi, alberi ornamentali). */
  _tree(tb, [e, n], type, r, s) {
    const sh = Tiles.treeShapes(), col = this.col, g = Terrain.heightAt(e, n), rot = s * TAU;
    if (type === 'palma') {
      Tiles.put(tb, sh.trunk, col.bark, e, g - 0.2, n, 1.6, 5.2, 1.6, rot);
      for (let k = 0; k < 6; k++) {
        const a = rot + k * TAU / 6, dx = Math.cos(a) * 1.3, dn = Math.sin(a) * 1.3;
        Tiles.put(tb, sh.round, col.palm[k % 2], e + dx, g + 4.8, n + dn, 1.5, 0.22, 0.45, -a);
      }
    } else if (type === 'cipresso') {
      Tiles.put(tb, sh.trunk, col.bark, e, g - 0.2, n, 1, 1, 1, rot);
      Tiles.put(tb, sh.cone, col.cypress, e, g + 3.6, n, 0.75, 6, 0.75, rot);
    } else {
      Tiles.put(tb, sh.trunk, col.bark, e, g - 0.2, n, 1, 2.0, 1, rot);
      Tiles.put(tb, sh.round, col.leaf[Math.floor(s * 3)], e, g + 2.6, n, r, r * 0.85, r, rot);
    }
  },

  /**
   * Piazzetta (OSM leisure=park): siepe di bordo con le entrate, cedri e pini alti (Street View di Piazza Concordia,
   * ottobre 2025: cedri e pini, siepi e aiuole), due panchine verso il centro.
   */
  _piazza(p) {
    const ring = Plane.signedArea(p.pts) > 0 ? p.pts : [...p.pts].reverse(), n = ring.length, col = this.col, c = Plane.centroid(ring);
    const tb = Details.minore(c);
    // siepe lungo i lati, 0,7 m dentro; un'entrata al centro dei lati lunghi
    ring.forEach((P, i) => {
      const Q = ring[(i + 1) % n], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (L < 2) return;
      const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], inn = [-t[1], t[0]], k = Math.max(1, Math.round(L / 2));
      for (let q = 0; q < k; q++) {
        const sm = (q + 0.5) * L / k;
        if (L > 9 && Math.abs(sm - L / 2) < 1.4) continue;                      // entrata
        const pe = P[0] + t[0] * sm + inn[0] * 0.7, pn = P[1] + t[1] * sm + inn[1] * 0.7, hl = L / k / 2 + 0.03;
        if (![[-hl, -0.35], [hl, -0.35], [hl, 0.35], [-hl, 0.35], [0, 0]].every(([x, z]) => Details.free(pe + t[0] * x + inn[0] * z, pn + t[1] * x + inn[1] * z, 0.3))) continue;
        tb.box(pe, pn, Terrain.heightAt(pe, pn) - 0.1, L / k + 0.05, 0.85 + hash2(q, i) * 0.15, 0.7, t, col.hedge[(q + i) % 3]);
      }
    });
    // alberi alti su una griglia sfalsata di 6,5 m, almeno 2,6 m dentro il bordo
    const bb = p.bb, edgeDist = (e, nn) => {
      let d = Infinity;
      for (let i = 0; i < n; i++) {
        const A = ring[i], B = ring[(i + 1) % n], dx = B[0] - A[0], dn = B[1] - A[1], l2 = dx * dx + dn * dn || 1;
        const tt = clamp(((e - A[0]) * dx + (nn - A[1]) * dn) / l2, 0, 1);
        d = Math.min(d, Math.hypot(e - A[0] - dx * tt, nn - A[1] - dn * tt));
      }
      return d;
    };
    const sh = Tiles.treeShapes();
    let k = 0;
    for (let e = bb[0] + 3; e < bb[1]; e += 6.5) for (let nn = bb[2] + 3; nn < bb[3]; nn += 6.5) {
      const je = e + (hash2(Math.round(e), Math.round(nn)) - 0.5) * 2.4, jn = nn + (hash2(Math.round(nn), Math.round(e)) - 0.5) * 2.4;
      if (!Plane.contains(ring, je, jn) || edgeDist(je, jn) < 2.6 || !Details.free(je, jn, 1.2)) continue;
      const g = Terrain.heightAt(je, jn), s = hash2(k++, 77), rot = s * TAU;
      if (s < 0.55 && Details.free(je, jn, 5.3)) {                                                           // cedro: palchi di rami a cono, alto 12–16 m
        const H = 12 + s * 7;
        Tiles.put(tb, sh.trunk, col.bark, je, g - 0.2, jn, 1.8, 3.2, 1.8, rot);
        for (let q = 0; q < 6; q++) {
          const R = 4.4 * (1 - q * 0.15), sy = H * 0.26;
          Tiles.put(tb, sh.cone, col.cedar[q % 3], je, g + 2.3 + sy / 2 + q * H * 0.135, jn, R, sy, R, rot + q * 0.9);
        }
      } else {                                                                 // pino: fusto alto e chioma a ombrello
        Tiles.put(tb, sh.trunk, col.bark, je, g - 0.2, jn, 1.6, 8.5, 1.6, rot);
        Tiles.put(tb, sh.round, col.pine[Math.floor(s * 2) % 2], je, g + 9.2, jn, 4.2, 1.7, 4.2, rot);
      }
      this.count.alberi++;
    }
    // due panchine di legno rivolte al centro, vicino alla siepe dei lati più lunghi
    const sides = ring.map((P, i) => { const Q = ring[(i + 1) % n]; return { P, Q, L: Math.hypot(Q[0] - P[0], Q[1] - P[1]) }; }).sort((a, b) => b.L - a.L).slice(0, 2);
    for (const { P, Q, L } of sides) {
      if (L < 6) continue;
      const t = [(Q[0] - P[0]) / L, (Q[1] - P[1]) / L], inn = [-t[1], t[0]], s = L / 2 + 2.2;
      const pe = P[0] + t[0] * s + inn[0] * 1.6, pn = P[1] + t[1] * s + inn[1] * 1.6;
      if (!Details.free(pe, pn, 0.5)) continue;
      const f = wallFrame(tb, [pe, pn], [inn[0], inn[1]]), y = Terrain.heightAt(pe, pn);
      for (let q = 0; q < 3; q++) f.box(1.7, 0.04, 0.12, col.wood, 0, y + 0.42, -0.16 + q * 0.15);
      f.box(1.7, 0.28, 0.04, col.wood, 0, y + 0.55, -0.27);
      for (const sd of [-1, 1]) f.box(0.07, 0.42, 0.45, col.iron, sd * 0.75, y, -0.05);
    }
  },
};

export { Villette };
