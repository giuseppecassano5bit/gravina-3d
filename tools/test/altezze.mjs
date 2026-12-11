/**
 * Altezze di oggi nel diorama, per `ctr_puglia.py --rapporto` (fase 3, B1). Sola lettura.
 *   node altezze.mjs uscita.json
 * Per ogni sagoma del centro storico: altezza del cornicione sopra il lato alto del terreno (come la misura la CTR) e le vie
 * vicine; più le file di case a filo. Ripete la misura con la CTR accesa su tutto il centro (senza dividere le sagome),
 * cambiando le zone solo dentro il browser: i file non si toccano.
 */
import fs from 'node:fs';
import { apriPerScatti } from './common.mjs';
import { fileAFilo } from './a-filo.mjs';

const tuttaCTR = () => {
  const vero = window.fetch;
  window.fetch = (u, ...x) => (String(u).includes('ctr-zone.json')
    ? vero(u, ...x).then((r) => r.json()).then((d) => new Response(JSON.stringify({ ...d, zone: [...d.zone, { zona: [-160, -170, 330, 340] }] })))
    : vero(u, ...x));
};

async function misura(init) {
  const { browser, page } = await apriPerScatti({ w: 640, h: 400, init });
  const sagome = await page.evaluate(() => {
    const g = window.gravina, { Terrain, DATA, GEO, Buildings } = g;
    const vie = GEO.edges.map((r) => ({ nome: DATA.name(r[3]), p: DATA.pairs(r[5]) })).filter((v) => v.nome);
    const tetti = new Map();
    for (const r of Buildings.roofs) if (r.i !== undefined) tetti.set(r.i, Math.max(r.wall, tetti.get(r.i) ?? -Infinity));
    return [...tetti].map(([i, wall]) => {
      const p = DATA.pairs(GEO.buildings[i][3][0]);
      const e = p.reduce((s, v) => s + v[0], 0) / p.length, n = p.reduce((s, v) => s + v[1], 0) / p.length;
      let via = null, d = 40;
      for (const v of vie) for (let k = 1; k < v.p.length; k++) {
        const [a, b] = v.p[k - 1], [x, y] = v.p[k], L = (x - a) ** 2 + (y - b) ** 2 || 1e-9;
        const t = Math.max(0, Math.min(1, ((e - a) * (x - a) + (n - b) * (y - b)) / L)), q = Math.hypot(e - a - t * (x - a), n - b - t * (y - b));
        if (q < d) { d = q; via = v.nome; }
      }
      return { i, e, n, via, chiesa: GEO.buildings[i][0] === 1, alto: wall - Math.max(...p.map(([x, y]) => Terrain.heightAt(x, y))) };
    });
  });
  const filo = await fileAFilo(page);
  await browser.close();
  return { sagome, filo };
}

const oggi = await misura(), ctr = await misura(tuttaCTR);
fs.writeFileSync(process.argv[2], JSON.stringify({ oggi, ctr }));
