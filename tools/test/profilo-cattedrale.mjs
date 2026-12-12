/**
 * Landmark 2: dati della Cattedrale per il modello Blender (tools/blender/cattedrale.py), dal diorama vero: sagoma OSM, assi
 * della chiesa (Plane.orientedRect), quote del piede e della gronda come in Buildings.build, il piede del cappellone sul dirupo
 * e il terreno (DTM e dirupo) su una griglia di 0,5 m attorno alla sagoma. Scrive tools/blender/dati/cattedrale.json; da
 * rilanciare se cambiano la sagoma o il terreno attorno.
 *
 * Uso: node profilo-cattedrale.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apriPerScatti, report } from './common.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'dati', 'cattedrale.json');
const { browser, page, logs } = await apriPerScatti({});
const d = await page.evaluate(() => {
  const { GEO, DATA, Plane, Terrain, Buildings, CONFIG } = window.gravina;
  const r3 = (x) => +x.toFixed(3);
  const k = GEO.buildings.find((b) => b[0] === 2), outer = DATA.pairs(k[3][0]);
  const [ce, cn] = Plane.centroid(outer);
  let gMin = Infinity, gMax = -Infinity;
  for (const [e, n] of outer) { const y = Terrain.heightAt(e, n); gMin = Math.min(gMin, y); gMax = Math.max(gMax, y); }
  let gLow = gMin;                                       // come Buildings.build: anche fra i vertici
  for (let i = 0; i < outer.length; i++) {
    const [pe, pn] = outer[i], [qe, qn] = outer[(i + 1) % outer.length], L = Math.hypot(qe - pe, qn - pn);
    for (let s = 1; s < L; s += 1) gLow = Math.min(gLow, Terrain.heightAt(pe + (qe - pe) * s / L, pn + (qn - pn) * s / L));
  }
  const { c, u } = Plane.orientedRect(outer);
  const es = outer.map((p) => p[0]), ns = outer.map((p) => p[1]), M = 14, passo = 0.5;
  const e0 = Math.floor(Math.min(...es) - M), e1 = Math.ceil(Math.max(...es) + M), n0 = Math.floor(Math.min(...ns) - M), n1 = Math.ceil(Math.max(...ns) + M);
  const righe = [];
  for (let n = n0; n <= n1 + 1e-6; n += passo) { const r = []; for (let e = e0; e <= e1 + 1e-6; e += passo) r.push(+Terrain.heightAt(e, n).toFixed(2)); righe.push(r); }
  const P = CONFIG.PALETTE ?? window.gravina.PALETTE;
  const cap = Buildings.cappellone;
  return {
    baricentro: [r3(ce), r3(cn)], sagoma: outer.map(([e, n]) => [r3(e), r3(n)]), c: c.map(r3), u: u.map((x) => +x.toFixed(6)),
    piede: r3(gLow - 0.8), gronda: r3(gMax), cappellone: cap ? { c: cap.c.map(r3), A: r3(cap.A), piede: r3(cap.low) } : null,
    terreno: { e0, n0, passo, righe },
  };
});
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ _nota: 'Generato da tools/test/profilo-cattedrale.mjs: coordinate e, n e quote del diorama; terreno a righe (nord) di colonne (est).', ...d }));
console.log(`sagoma ${d.sagoma.length} vertici, piede ${d.piede}, gronda ${d.gronda}, cappellone ${JSON.stringify(d.cappellone)}, terreno ${d.terreno.righe.length}×${d.terreno.righe[0].length} → ${path.relative(process.cwd(), OUT)}`);
report(logs);
await browser.close();
