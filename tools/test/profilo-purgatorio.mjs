/**
 * Landmark 3: dati del Purgatorio (Santa Maria del Suffragio) per il modello Blender (tools/blender/purgatorio.py), dal diorama
 * vero: sagoma OSM e baricentro, piede e quota del sagrato come in Buildings.build e Buildings.purgatorioVolume, le tre parti
 * della pianta (fianchi e cappelle, navata, transetto) tagliate come nel procedurale, il riferimento della facciata
 * (Details.frontEdge: punto, normale, quota della piazza), le aperture contate su Earth (Buildings.windowList), i colori, i
 * campioni delle vie attorno (bordo della carreggiata come in simula.mjs) e il terreno su una griglia di 0,5 m. Scrive
 * tools/blender/dati/purgatorio.json; da rilanciare se cambiano la sagoma, le vie o il terreno attorno.
 *
 * Uso: node profilo-purgatorio.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apriPerScatti, report } from './common.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'dati', 'purgatorio.json');
const { browser, page, logs } = await apriPerScatti({});
const d = await page.evaluate(async () => {
  const { GEO, DATA, Plane, Terrain, Buildings, Details, network, THREE } = window.gravina;
  const r3 = (x) => +x.toFixed(3), P3 = (pts) => pts.map(([e, n]) => [r3(e), r3(n)]);
  const hex = (c) => `#${c.getHexString()}`;
  const k = GEO.buildings.find((b) => DATA.name(b[1]) === 'Santa Maria del Suffragio'), outer = DATA.pairs(k[3][0]);
  const [ce, cn] = Plane.centroid(outer);
  let gMin = Infinity, gMax = -Infinity;
  for (const [e, n] of outer) { const y = Terrain.heightAt(e, n); gMin = Math.min(gMin, y); gMax = Math.max(gMax, y); }
  let gLow = gMin;                                       // come Buildings.build: anche fra i vertici
  for (let i = 0; i < outer.length; i++) {
    const [pe, pn] = outer[i], [qe, qn] = outer[(i + 1) % outer.length], L = Math.hypot(qe - pe, qn - pn);
    for (let s = 1; s < L; s += 1) gLow = Math.min(gLow, Terrain.heightAt(pe + (qe - pe) * s / L, pn + (qn - pn) * s / L));
  }
  // le tre parti della pianta, tagliate come in Buildings.purgatorioVolume
  const front = Plane.clipHalfPlane(outer, ([, n]) => 10.3 - n), back = Plane.clipHalfPlane(outer, ([, n]) => n - 10.3);
  const nave = Plane.clipHalfPlane(Plane.clipHalfPlane(front, ([e]) => e - 121.8), ([e]) => 132.9 - e);
  const fe = Details.frontEdge(outer, 5, DATA.locate('Chiesa del Purgatorio'));
  const facciata = { M: fe.M.map(r3), n: fe.n.map((x) => +x.toFixed(6)), piazza: r3(Terrain.heightAt(fe.M[0] + fe.n[0] * 1.5, fe.M[1] + fe.n[1] * 1.5)) };
  const aperture = (Buildings.windowList ?? []).filter((w) => w.landmark === 'purgatorio')
    .map((w) => ({ e: r3(w.e), n: r3(w.n), y: r3(w.y), yaw: +w.yaw.toFixed(6), alta: !!w.tall, c: w.c }));
  const es = outer.map((p) => p[0]), ns = outer.map((p) => p[1]), M = 8, passo = 0.5;
  const e0 = Math.floor(Math.min(...es) - M), e1 = Math.ceil(Math.max(...es) + M), n0 = Math.floor(Math.min(...ns) - M), n1 = Math.ceil(Math.max(...ns) + M);
  const righe = [];
  for (let n = n0; n <= n1 + 1e-6; n += passo) { const r = []; for (let e = e0; e <= e1 + 1e-6; e += passo) r.push(+Terrain.heightAt(e, n).toFixed(2)); righe.push(r); }
  // vie attorno: campioni con quota e mezza larghezza utile (simula.mjs: niente vertici tra 0,3 e 3,2 m sopra la via entro
  // width/2 − 0,2 m dal campione)
  const vie = [];
  for (const edge of network.edges) {
    if (edge.bridge) continue;
    const S = edge.samples;
    for (let i = 0; i <= edge.count; i++) {
      const e = S[i * 3], n = -S[i * 3 + 2];
      if (e > e0 - 6 && e < e1 + 6 && n > n0 - 6 && n < n1 + 6) vie.push([r3(e), r3(n), r3(S[i * 3 + 1]), r3(edge.width / 2 - 0.2)]);
    }
  }
  const { PALETTE: PAL } = await import(new URL('src/config.js', document.baseURI).href);   // lo stesso modulo già caricato
  const col = Details.col, colori = {};
  for (const key of ['light', 'stone', 'dark', 'door', 'hole', 'bone']) colori[key] = hex(col[key]);
  return {
    baricentro: [r3(ce), r3(cn)], sagoma: P3(outer), piede: r3(gLow - 0.8), gronda: r3(gMax), g0: r3(Terrain.heightAt(127, -7.5)),
    parti: { fianchi: P3(front), navata: P3(nave), transetto: P3(back) }, facciata, aperture, colori_dettagli: colori,
    palette: PAL ? { stone: PAL.stone, cave: PAL.cave, shutters: PAL.shutters } : null,
    vie, terreno: { e0, n0, passo, righe },
  };
});
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ _nota: 'Generato da tools/test/profilo-purgatorio.mjs: coordinate e, n e quote del diorama; terreno a righe (nord) di colonne (est); vie = [e, n, quota, mezza larghezza utile].', ...d }));
console.log(`sagoma ${d.sagoma.length} vertici, piede ${d.piede}, g0 ${d.g0}, facciata ${JSON.stringify(d.facciata)}, aperture ${d.aperture.length}, vie ${d.vie.length} campioni, terreno ${d.terreno.righe.length}×${d.terreno.righe[0].length} → ${path.relative(process.cwd(), OUT)}`);
report(logs);
await browser.close();
