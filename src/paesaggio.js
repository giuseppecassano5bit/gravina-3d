// Sezione 6c del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import { Periferia } from './periferia.js';
import * as THREE from 'three';
import { CONFIG, PALETTE } from './config.js';
import { Plane, TAU, fbm, hash2, lerp, rng } from './util.js';
import { COVER, DATA, GEO, PRATO_STELLA } from './dati.js';
import { Ravine, Relief, Terrain } from './terreno.js';
import { TriBuilder, vertexColorMaterial, wallFrame } from './mondo.js';
import { Buildings } from './edifici.js';
import { Botromagno, Tiles } from './riquadri.js';
import { CanyonNord } from './canyon-nord.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6c. DETTAGLI DEL PAESAGGIO: grotte nel tufo, alberi e ulivi
 * ═══════════════════════════════════════════════════════════════════════ */
const Scenery = {
  /** Bocche di grotta ad arco sulle pareti del canyon, lato città, e le Sette Camere di fronte. */
  caves(spots) {
    const shape = new THREE.Shape();
    shape.moveTo(-1, 0); shape.lineTo(1, 0); shape.lineTo(1, 1.2);
    shape.absarc(0, 1.2, 1, 0, Math.PI, false);
    shape.lineTo(-1, 0);
    const geo = new THREE.ShapeGeometry(shape, 4);
    const picks = [], sette = [];
    const caso = (s, k) => hash2(Math.round(s.e * 2) + k, Math.round(s.n * 2));      // dal posto, non dall'ordine: se il terreno cambia altrove, le grotte di qui restano
    for (const s of spots) {
      // blocco 6: niente bocche sopra le vie e i sentieri (col profilo del DTM una parete scende fino al Sentiero degli scavi)
      if (Terrain.conformer && Terrain.conformer.clearance(s.e, s.n) < 2.5) continue;
      if (!s.sette) { if (caso(s, 0) < 0.12 && picks.length < 220) picks.push(s); continue; }
      // Sette Camere: una fila fitta di grotte sulla parete di fronte (foto su Wikimedia Commons)
      if (sette.length < 36 && !sette.some((q) => Math.hypot(q.e - s.e, q.n - s.n, q.y - s.y) < 3.6)) sette.push(s);
    }
    picks.push(...sette);
    this.setteCount = sette.length;
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: PALETTE.cave, roughness: 1, flatShading: true }), Math.max(1, picks.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    picks.forEach((s, i) => {
      const k = 0.9 + caso(s, 7) * 1.4;
      q.setFromAxisAngle(up, Math.atan2(s.nx, s.nz));
      m.compose(p.set(s.e + s.nx * 0.6, s.y - 1.2, -s.n + s.nz * 0.6), q, sc.set(k, k, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.count = picks.length;
    return mesh;
  },

  /**
   * ABITAZIONI RUPESTRI dei rioni Piaggio e Fondovico: sui pendii della gravina se ne
   * contano circa ottanta (fonti nel README), grotte chiuse da una fronte in muratura
   * con la porta e una finestrella. Qui stanno sui salti dei gradoni lato città, lontano
   * da vie ed edifici (al massimo 50: altre 20 stavano sul falso ciglio a sud di San Michele). Posto e aspetto vengono
   * dalla posizione del salto, non dall'ordine: se il terreno cambia altrove, quelle di qui restano. Una sola mesh.
   */
  dwellings(spots, network) {
    const tb = new TriBuilder(), picked = [];
    const tufo = PALETTE.facadesOld.map((h) => new THREE.Color(h)), white = new THREE.Color(PALETTE.facadesOld[4]);
    const hole = new THREE.Color(PALETTE.cave), door = new THREE.Color('#4a2e1c'), stone = new THREE.Color(PALETTE.stoneDark);
    const order = spots.map((sp) => [hash2(Math.round(sp.e * 2), Math.round(sp.n * 2) + 999), sp]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const sp of order) {
      if (picked.length >= 50) break;
      const l = Math.hypot(sp.nx, sp.nz) || 1, o = [sp.nx / l, -sp.nz / l];   // normale orizzontale [est, nord]
      const M = [sp.e + o[0] * 0.4, sp.n + o[1] * 0.4], F = [M[0] + o[0] * 2.5, M[1] + o[1] * 2.5];
      if (picked.some((q) => Math.hypot(q[0] - M[0], q[1] - M[1]) < 5.5)) continue;
      if (network.conformerClearance(...M) < 2.5 || network.conformerClearance(...F) < 1.5) continue;
      if (Buildings.occupied(...M) || Buildings.occupied(...F) || Buildings.occupied(M[0] - o[0] * 2, M[1] - o[1] * 2)) continue;
      const yb = Terrain.heightAt(...F);
      if (sp.y - yb < 0.3) continue;                                      // serve un salto di roccia sopra la porta
      picked.push(M);
      const r = rng(Math.round(M[0] * 2) * 4099 + Math.round(M[1] * 2)), f = wallFrame(tb, M, o), k = r();
      const wall = k < 0.35 ? white : tufo[Math.floor(r() * tufo.length)];
      const w = 2.6 + r() * 1.4;
      f.box(w, 3, 2.2, wall, 0, yb - 0.4, -0.9);                            // fronte in muratura, incassata nella roccia
      f.box(w + 0.3, 0.22, 2.3, stone, 0, yb + 2.6, -0.9);                  // cornice sopra
      const x = (r() - 0.5) * (w - 1.6);
      if (k < 0.6) {                                                        // porta ad arco
        const sh = new THREE.Shape();
        sh.moveTo(-0.55, 0); sh.lineTo(0.55, 0); sh.lineTo(0.55, 1.5); sh.absarc(0, 1.5, 0.55, 0, Math.PI, false); sh.closePath();
        f.add(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 4 }), door, x, yb, 0.18);
      } else f.box(1.05, 2, 0.08, door, x, yb, 0.22);
      const wx = x + (x > 0 ? -1 : 1) * 1;
      if (Math.abs(wx) < w / 2 - 0.3) f.box(0.5, 0.5, 0.08, hole, wx, yb + 1.3, 0.22);
    }
    this.dwellPts = picked;
    this.dwellCount = picked.length;
    const mesh = new THREE.Mesh(tb.build(), vertexColorMaterial({ roughness: 0.9 }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'abitazioni-rupestri';
    return mesh;
  },

  /**
   * Alberi low-poly del centro storico: pini e lecci nei giardini, ulivi verso Botromagno,
   * macchia nel canyon. Vanno nello strato "alberi" del riquadro in cui cadono (come quelli
   * della città) e la chioma resta fuori dalla carreggiata: distanza dal bordo della via
   * maggiore del raggio della chioma più 0,6 m. Sul profilo leggero sono la metà.
   */
  trees(network, areas) {
    const spots = [];
    const r = rng(1743);
    const [minX, maxX, minN, maxN] = CONFIG.terrain.proc, B = { minX, maxX, minN, maxN };   // fuori ci pensano i riquadri
    const free = (e, n, margin) => network.conformerClearance(e, n) > margin && !Buildings.occupied(e, n)
      && !(this.dwellPts ?? []).some(([x, y]) => Math.hypot(x - e, y - n) < 4);
    // Giardini e parchi reali (blocco M2: niente alberi addosso al Monumento ai Caduti)
    const caduti = GEO.m2?.caduti?.length ? Plane.centroid(DATA.pairs(GEO.m2.caduti)) : null;
    for (const a of areas.filter((x) => x.kind === 'green' && !x.pine)) {
      const [e0, e1, n0, n1] = a.bb;
      for (let k = 0; k < (e1 - e0) * (n1 - n0) / 90 && spots.length < 900; k++) {
        const e = lerp(e0, e1, r()), n = lerp(n0, n1, r()), s = 2.2 + r() * 1.6, tone = r() < 0.5 ? '#6f8a3e' : '#5b7a3a';
        if (caduti && Math.hypot(e - caduti[0], n - caduti[1]) < 9 + s) continue;
        if (Plane.contains(a.pts, 285.3, -96.4) || Plane.contains(a.pts, 139.2, -131.2)) continue;   // zona-villa: gli alberi della Villa Comunale sono le file di VIE_ALBERI, non sparsi
        if (Plane.contains(a.pts, e, n) && free(e, n, Math.max(1.5, s + 0.6))) spots.push({ e, n, s, tone });
      }
    }
    // La Pineta di Parco Robinson (blocco M2) e i boschi fra il ponte e lo stadio stanno in src/canyon-nord.js
    // Ulivi e macchia sull'altopiano di Botromagno e nel canyon
    for (let k = 0; k < 2600 && spots.length < 1400; k++) {
      const r = rng(174300 + k);                       // ogni tentativo ha il suo caso: se il terreno o i cigli cambiano in un posto, gli alberi altrove restano
      const e = lerp(B.minX + 8, B.maxX - 8, r()), n = lerp(B.minN + 8, B.maxN - 8, r());
      const L = Ravine.locate(e, n);
      if ((L.side > 0 && L.t >= 1) || CanyonNord.bosco(e, n)) continue;
      const olive = L.side < 0 && L.t >= 1;
      if (olive && fbm(e * 0.02, n * 0.02) < -0.05) continue;
      if (olive && (Relief.coverAt(e, n) === COVER.ROCCIA || Botromagno.nearRuin(e, n, 3))) continue;   // blocco M1: roccia e rovine
      if (olive && (Plane.contains(PRATO_STELLA, e, n) || Relief.coverAt(e, n) === COVER.FILARI)) continue;   // blocco N5b: il prato tra Via Madonna della Stella e la gravina è senza alberi
      const s = olive ? 1.5 + r() * 0.7 : 1.0 + r() * 1.3, tone = olive ? '#4f5d32' : r() < 0.5 ? '#6d7c3f' : '#7f8a4a';
      if (free(e, n, Math.max(2, s * 1.12 + 0.6))) spots.push({ e, n, s, tone, olive, id: 2000 + k });
    }
    // blocco 11: la vegetazione della periferia messa a mano (src/periferia.js)
    for (const t of Periferia.verdeSpots()) if (free(t.e, t.n, t.cono ? 0.9 : Math.max(1.5, t.s + 0.6))) spots.push(t);
    const shapes = Tiles.treeShapes(), bark = new THREE.Color('#6b4a33'), c = new THREE.Color();
    let count = 0;
    spots.forEach((t, posto) => {
      const i = t.id ?? posto;
      if (!t.cono && Periferia.prato(t.e, t.n)) return;              // lotto 7: il prato di Via Rodi (dopo il caso, gli altri alberi restano uguali)
      if (Tiles.light && hash2(i, 31) < 0.5) return;
      const g = Terrain.heightAt(t.e, t.n), rot = hash2(i, 5) * TAU, tb = Tiles.builderAt(t.e, t.n, 'alberi');
      if (t.cono) {                                     // blocco 11: i cipressi del viale del cimitero
        const nero = c.set(t.tone).multiplyScalar(0.9 + hash2(i, 9) * 0.2), h = 6.5 + hash2(i, 17) * 2;
        Tiles.put(tb, shapes.trunk, bark, t.e, g - 0.2, t.n, 0.9, 1.6, 0.9, rot);
        Tiles.put(tb, shapes.cone, nero, t.e, g + 1.2 + h / 2, t.n, t.s, h, t.s, rot);
        if (hash2(i, 47) < 0.5) Tiles.put(Tiles.builderAt(t.e, t.n, 'alberiLontani'), shapes.cone, nero, t.e, g + 1.2 + h / 2, t.n, t.s, h, t.s, rot);
        count++;
        return;
      }
      const [th, cy, cw, ch] = [t.s * 0.7, t.s * 0.95, t.s, t.s * 0.8];
      Tiles.put(tb, t.olive ? shapes.trunkOlivo : shapes.trunk, t.olive ? (this._olT ??= new THREE.Color('#6b5f4f')) : bark, t.e, g - 0.2, t.n, 1.15, th, 1.15, rot);   // estetica 2b: tronco storto
      // estetica 2b: ulivi verde scuro sotto e verde-argento sopra, chioma un po' asimmetrica
      const argento = t.olive ? (this._argento ??= new THREE.Color('#8e9c7a')) : null, a = t.olive ? 0.88 + 0.24 * hash2(i, 13) : 1;
      Tiles.put(tb, shapes.round, c.set(t.tone).multiplyScalar(0.9 + hash2(i, 9) * 0.2), t.e, g + cy, t.n, cw * a, ch, cw * (2 - a), rot, argento);
      // da lontano: metà degli alberi, solo la chioma (uguale: deve restare fuori dalla carreggiata)
      if (hash2(i, 47) < 0.5) Tiles.put(Tiles.builderAt(t.e, t.n, 'alberiLontani'), shapes.round, c, t.e, g + cy, t.n, cw * a, ch, cw * (2 - a), rot, argento);
      count++;
    });
    return count;
  },
};

export { Scenery };
