/**
 * «Effetto rasoio» (fase 3, A4): elenca le case del centro storico che sul pendio risultano tagliate o sospese. Sola lettura.
 *
 *   node rasoio.mjs               elenco e foglio di contatto delle 12 peggiori (shots/rasoio/foglio.png)
 *   node rasoio.mjs --viste 24    più viste; --viste 0 solo l'elenco
 *
 * Lungo i muri di ogni casa (un punto al metro) confronta il terreno con la gronda e con la base:
 *   tagliata  dal lato a monte il muro emerge meno di 2,2 m (il tetto arriva quasi a terra);
 *   sospesa   fra due vertici il terreno scende sotto la base (si vede il vuoto sotto il muro).
 *   a filo    quattro o più corpi che si toccano con la gronda alla stessa quota (il profilo «rasato»).
 * Si corregge con `node ../edificio.mjs imposta E N --offset_y … / --alto … / --basamento …`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';

const SOGLIA = 2.2;
const argv = process.argv.slice(2);
const quante = argv.includes('--viste') ? Number(argv[argv.indexOf('--viste') + 1]) : 12;
const W = 640, H = 400;
const { browser, page, logs } = await apriPerScatti({ w: W, h: H });

const trovate = await page.evaluate((soglia) => {
  const g = window.gravina, Terrain = g.Terrain;
  const fuori = [];
  for (const r of g.Buildings.roofs) {
    if (r.base === undefined) continue;   // solo le case (non Cattedrale, ruderi, monumenti)
    const P = r.pts, n = P.length;
    const area = P.reduce((s, [x, y], i) => { const [u, v] = P[(i + 1) % n]; return s + x * v - u * y; }, 0) / 2;
    if (Math.abs(area) < 6) continue;
    let tagliata = null, sospesa = null;
    P.forEach(([x, y], i) => {
      const [u, v] = P[(i + 1) % n], L = Math.hypot(u - x, v - y);
      if (L < 0.5) return;
      const out = area > 0 ? [(v - y) / L, -(u - x) / L] : [-(v - y) / L, (u - x) / L];
      for (let k = 0.5; k < L; k += 1) {
        const e = x + ((u - x) * k) / L, nn = y + ((v - y) * k) / L;
        // appena fuori dal muro; se lì c'è un'altra casa, il muro non si vede
        const oe = e + out[0] * 0.6, on = nn + out[1] * 0.6;
        if (g.Buildings.roofs.some((o) => o !== r && o.base !== undefined && dentro(o.pts, oe, on))) continue;
        const t = Terrain.heightAt(e, nn), alto = r.wall - t, vuoto = r.base - t;
        if (alto < soglia && (!tagliata || alto < tagliata.v)) tagliata = { v: alto, e, n: nn, out };
        if (vuoto > 0.05 && (!sospesa || vuoto > sospesa.v)) sospesa = { v: vuoto, e, n: nn, out };
      }
    });
    if (!tagliata && !sospesa) continue;
    const c = P.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    fuori.push({ c, tagliata, sospesa, peso: Math.max(tagliata ? soglia - tagliata.v : 0, sospesa ? sospesa.v * 2 : 0) });
  }
  // «a filo»: corpi che si toccano con la gronda alla stessa quota (entro 0,3 m dal primo del gruppo)
  const case_ = g.Buildings.roofs.filter((r) => r.base !== undefined).map((r) => {
    const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]);
    return { r, bb: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
  });
  const toccano = (a, b) => a.bb[0] < b.bb[1] + 0.6 && b.bb[0] < a.bb[1] + 0.6 && a.bb[2] < b.bb[3] + 0.6 && b.bb[2] < a.bb[3] + 0.6
    && (a.r.pts.some(([e, n]) => b.r.pts.some(([x, y]) => Math.hypot(e - x, n - y) < 0.6)));
  const preso = new Set(), filo = [];
  for (const seme of case_) {
    if (preso.has(seme)) continue;
    const gruppo = [seme];
    preso.add(seme);
    for (let i = 0; i < gruppo.length; i++) {
      for (const altro of case_) {
        if (!preso.has(altro) && Math.abs(altro.r.wall - seme.r.wall) < 0.3 && toccano(gruppo[i], altro)) { preso.add(altro); gruppo.push(altro); }
      }
    }
    if (gruppo.length < 4) continue;
    const c = gruppo.reduce((s, x) => [s[0] + (x.bb[0] + x.bb[1]) / 2 / gruppo.length, s[1] + (x.bb[2] + x.bb[3]) / 2 / gruppo.length], [0, 0]);
    filo.push({ c, n: gruppo.length, quota: seme.r.wall, largo: Math.max(...gruppo.map((x) => x.bb[1])) - Math.min(...gruppo.map((x) => x.bb[0])) });
  }
  window.__filo = { corpi: case_.length, gruppi: filo.sort((a, b) => b.n - a.n) };
  return fuori.sort((a, b) => b.peso - a.peso);
  function dentro(P, e, n) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [a, b] = P[i], [x, y] = P[j];
      if ((b > n) !== (y > n) && e < ((x - a) * (n - b)) / (y - b) + a) c = !c;
    }
    return c;
  }
}, SOGLIA);

const f = (x) => x.toFixed(1);
const testo = (x) => [x.tagliata && `tagliata: ${f(x.tagliata.v)} m di muro`, x.sospesa && `sospesa: ${f(x.sospesa.v)} m di vuoto`].filter(Boolean).join(' · ');
const filo = await page.evaluate(() => window.__filo);
console.log(`${filo.corpi} corpi di fabbrica esaminati`);
console.log(`${trovate.length} case da guardare (${trovate.filter((x) => x.tagliata).length} tagliate, ${trovate.filter((x) => x.sospesa).length} sospese)`);
trovate.forEach((x, i) => console.log(`${String(i + 1).padStart(3)}  e ${f(x.c[0])}  n ${f(x.c[1])}  ${testo(x)}`));

console.log(`\n${filo.gruppi.length} file di 4 o più corpi con la gronda alla stessa quota (${filo.gruppi.reduce((s, x) => s + x.n, 0)} corpi)`);
filo.gruppi.slice(0, 30).forEach((x, i) => console.log(`${String(i + 1).padStart(3)}  e ${f(x.c[0])}  n ${f(x.c[1])}  ${x.n} corpi · quota ${f(x.quota)}`));

const viste = [
  ...trovate.map((x) => { const p = x.sospesa ?? x.tagliata; return { cam: { e: p.e + p.out[0] * 12, n: p.n + p.out[1] * 12, y: 't+9', guarda: [p.e, p.n, 't+1.5'], fov: 55 }, titolo: `e ${f(x.c[0])} n ${f(x.c[1])}`, sotto: testo(x) }; }),
  // le file a filo si guardano da sud, un po' sopra la gronda: il profilo piatto salta agli occhi
  ...filo.gruppi.map((x) => { const d = Math.max(28, x.largo); return { cam: { e: x.c[0], n: x.c[1] - d, y: x.quota + d * 0.35, guarda: [x.c[0], x.c[1], x.quota - 2], fov: 50 }, titolo: `a filo · e ${f(x.c[0])} n ${f(x.c[1])}`, sotto: `${x.n} corpi alla stessa quota` }; }),
];
if (quante > 0 && viste.length) {
  const dir = path.join(SHOTS, 'rasoio');
  fs.mkdirSync(dir, { recursive: true });
  const figure = [];
  for (const [i, v] of viste.slice(0, quante).entries()) {
    await inquadra(page, v.cam);
    await luceGiorno(page);
    await page.waitForTimeout(400);
    const png = await page.screenshot();
    figure.push(`<figure style="margin:0"><img src="data:image/png;base64,${png.toString('base64')}" style="display:block;width:${W / 2}px">
      <figcaption style="font:11px system-ui;color:#f2e8d8;padding:2px 0 8px">${i + 1} · ${v.titolo}<br>${v.sotto}</figcaption></figure>`);
  }
  const foglio = await browser.newPage({ viewport: { width: (W / 2) * 4 + 40, height: 200 } });
  await foglio.setContent(`<body style="margin:0;padding:8px;background:#16130f;display:grid;grid-template-columns:repeat(4,${W / 2}px);gap:8px">${figure.join('')}</body>`);
  await foglio.screenshot({ path: path.join(dir, 'foglio.png'), fullPage: true });
  console.log(`foglio in ${path.relative(process.cwd(), dir)}/foglio.png`);
}
report(logs);
await browser.close();
