/**
 * Le giunture fra riquadri vicini: sul lato in comune il terreno da vicino dei due deve avere la stessa quota, se no resta una fessura.
 *   node giunture.mjs [est0 est1 nord0 nord1] [--soglia 0.05]     senza rettangolo: tutti i riquadri
 * Con `&copie` le geometrie restano leggibili. Legge i lati dei triangoli del terreno (t.ranges.terreno) che stanno sul confine.
 */
import { apriPerScatti } from './common.mjs';
process.env.GRAVINA_PARAMETRI = `${process.env.GRAVINA_PARAMETRI ?? ""}&copie`;
const A = process.argv.slice(2), k = A.indexOf('--soglia'), soglia = k < 0 ? 0.05 : Number(A.splice(k, 2)[1]), zona = A.length >= 4 ? A.slice(0, 4).map(Number) : null;
const { browser, page } = await apriPerScatti({ w: 640, h: 400 });
await page.waitForFunction(() => window.gravina.Tiles.list.every((t) => t.mesh), null, { timeout: 240000 });
const out = await page.evaluate(([zona, soglia]) => {
  const T = window.gravina.Tiles, out = [];
  /** Le quote lungo il lato: per ogni passo da 1 m, la quota dei segmenti del terreno che stanno sulla linea. */
  const lato = (t, asse, v, da, a) => {
    const P = t.mesh.geometry.attributes.position.array, [s, f] = t.ranges.terreno, y = Array.from({ length: a - da }, () => []);
    for (let i = s; i < f; i++) for (let q = 0; q < 3; q++) {
      const p = (i * 3 + q) * 3, r = (i * 3 + (q + 1) % 3) * 3, c = (o) => (asse === 'e' ? P[o] : -P[o + 2]), l = (o) => (asse === 'e' ? -P[o + 2] : P[o]);
      if (Math.abs(c(p) - v) > 0.01 || Math.abs(c(r) - v) > 0.01 || Math.abs(l(p) - l(r)) < 0.01) continue;
      const [x0, x1, y0, y1] = l(p) < l(r) ? [l(p), l(r), P[p + 1], P[r + 1]] : [l(r), l(p), P[r + 1], P[p + 1]];
      for (let m = Math.max(da, Math.ceil(x0 - 0.5)); m < a && m + 0.5 <= x1; m++) if (m + 0.5 >= x0) y[m - da].push(y0 + (y1 - y0) * (m + 0.5 - x0) / (x1 - x0));
    }
    return y;
  };
  let lati = 0, punti = 0;
  for (const t of T.list) {
    if (zona && (t.e1 < zona[0] || t.e0 > zona[1] || t.n1 < zona[2] || t.n0 > zona[3])) continue;
    for (const [di, dj, asse] of [[1, 0, 'e'], [0, 1, 'n']]) {
      const u = T.grid[(t.j + dj) * T.nx + t.i + di];
      if (t.i + di >= T.nx || t.j + dj >= T.ny || !u) continue;
      const v = asse === 'e' ? t.e1 : t.n1, da = asse === 'e' ? t.n0 : t.e0, a = da + T.size, p = lato(t, asse, v, da, a), q = lato(u, asse, v, da, a);
      lati++;
      p.forEach((y, m) => {
        if (!y.length || !q[m].length) { if (y.length !== q[m].length) out.push([t.i, t.j, u.i, u.j, asse, v, da + m, null]); return; }
        punti++;
        const d = Math.min(...y.map((b) => Math.min(...q[m].map((c) => Math.abs(b - c)))));
        if (d > soglia) out.push([t.i, t.j, u.i, u.j, asse, v, da + m, +d.toFixed(2)]);
      });
    }
  }
  return { out, lati, punti };
}, [zona, soglia]);
console.log(`${out.lati} lati, ${out.punti} m di confine confrontati, ${out.out.length} m con una fessura oltre ${soglia} m`);
const per = {};
for (const [a, b, c, d, asse, v, x, y] of out.out) { const g = (per[`${a},${b} – ${c},${d}`] ??= { asse, v, x: [], max: 0, mancano: 0 }); g.x.push(x); if (y === null) g.mancano++; else g.max = Math.max(g.max, y); }
for (const [n, g] of Object.entries(per)) console.log(`  ${n}: ${g.x.length} m (${g.asse === 'e' ? 'est' : 'nord'} ${g.v}, da ${Math.min(...g.x)} a ${Math.max(...g.x)}), al massimo ${g.max} m${g.mancano ? `, ${g.mancano} m solo da una parte` : ''}`);
await browser.close();
