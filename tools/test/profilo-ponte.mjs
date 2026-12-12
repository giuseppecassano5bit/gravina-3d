/**
 * Landmark 2: profilo del Ponte Acquedotto per il modello Blender (tools/blender/ponte_acquedotto.py), dal diorama vero:
 * estremi dell'impalcato (la via sul ponte, con CONFIG.road.lift), lunghezza, larghezza e quota del terreno (DTM) ogni metro
 * lungo l'asse. Scrive tools/blender/dati/ponte.json; da rilanciare se cambiano la via del ponte o il terreno.
 *
 * Uso: node profilo-ponte.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apriPerScatti, report } from './common.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'dati', 'ponte.json');
const { browser, page, logs } = await apriPerScatti({});
const p = await page.evaluate(() => {
  const { network, Terrain, CONFIG } = window.gravina;
  const edge = network.edges.find((e) => e.bridge), S = edge.samples, n = edge.count;
  const p0 = [S[0], S[1], S[2]], p1 = [S[n * 3], S[n * 3 + 1], S[n * 3 + 2]];
  const dx = p1[0] - p0[0], dz = p1[2] - p0[2], L = Math.hypot(dx, dz), ax = dx / L, az = dz / L;
  const terreno = [];
  for (let x = 0; x <= Math.ceil(L); x++) terreno.push(+Terrain.heightAt(p0[0] + ax * x, -(p0[2] + az * x)).toFixed(3));
  return { L: +L.toFixed(4), larghezza: 5.5, impalcato: [+(p0[1] + CONFIG.road.lift).toFixed(4), +(p1[1] + CONFIG.road.lift).toFixed(4)],
    lift: CONFIG.road.lift, est: [p0[0], -p0[2]], ovest: [p1[0], -p1[2]], larghezzaVia: edge.width, terreno };
});
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ _nota: 'Generato da tools/test/profilo-ponte.mjs: x lungo il ponte dalla testata est, terreno ogni metro (quote del diorama).', ...p }, null, 1) + '\n');
console.log(`L ${p.L} m, impalcato ${p.impalcato.join(' → ')} m, via larga ${p.larghezzaVia} m, ${p.terreno.length} quote del terreno → ${path.relative(process.cwd(), OUT)}`);
report(logs);
await browser.close();
