/**
 * Landmark .glb (landmark-2): scatti fissi di Ponte Acquedotto e Cattedrale, prima e dopo i modelli, col tramonto del diorama
 * e con la luce di giorno. Stesso schema di strade.mjs.
 *
 * Uso:
 *   node landmark-viste.mjs --etichetta prima        scatti in shots/landmark-prima/<vista>-<luce>.png
 *   node landmark-viste.mjs --confronta prima,dopo   foglio affiancato in shots/landmark-prima-dopo.png
 *   node landmark-viste.mjs --misura [--etichetta x] triangoli dei procedurali (Ponte Acquedotto e Cattedrale) e,
 *                                                    con l'etichetta, anche in shots/landmark-<x>.json
 * Opzioni: --viste a,b (solo alcune), --luci tramonto|giorno (una sola luce), --senza-glb (il procedurale anche col .glb).
 *
 * Le quote «t+N» sono N metri sopra il terreno in quel punto; coordinate e, n in metri del diorama.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';

// impalcato del ponte a circa −12 m: le viste sul ponte usano quote assolute
const VISTE = [
  // Ponte Acquedotto
  { vista: 'ponte-belvedere', e: -27, n: 19, y: 't+3.2', guarda: [-24, 297, -22], fov: 30 },
  { vista: 'ponte-sud', e: -20, n: 215, y: 't+6', guarda: [-24, 297, -26], fov: 55 },
  { vista: 'ponte-ovest', e: -105, n: 245, y: 't+8', guarda: [-24, 297, -26], fov: 55 },
  { vista: 'ponte-impalcato', e: 22, n: 288.8, y: -10.3, guarda: [-74, 306.7, -11.5], fov: 60 },
  { vista: 'ponte-alto', e: -15, n: 205, y: 45, guarda: [-24, 297, -25], fov: 50 },
  // Cattedrale
  { vista: 'cattedrale-piazza', e: 20, n: -30, y: 't+1.7', guarda: [10, -5, 't+9'], fov: 65 },
  { vista: 'cattedrale-facciata', e: -29, n: -2, y: 't+1.7', guarda: [-11, 0, 't+10'], fov: 72 },
  { vista: 'cattedrale-gravina', e: -70, n: 95, y: 't+3', guarda: [0, 8, 't+12'], fov: 45 },
  { vista: 'cattedrale-ponte', e: -24, n: 297, y: -10.3, guarda: [0, 0, 't+14'], fov: 30 },
  { vista: 'cattedrale-campanile', e: 22, n: -30, y: 't+22', guarda: [37, -2, 28], fov: 40 },
  { vista: 'cattedrale-alto', e: 70, n: -70, y: 't+65', guarda: [0, 0, 't+5'], fov: 50 },
];
const LUCI = ['tramonto', 'giorno'];

const argv = process.argv.slice(2);
const val = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const W = 1280, H = 720;

if (val('--confronta')) {
  const [a, b] = val('--confronta').split(',');
  const da = path.join(SHOTS, `landmark-${a}`), a2 = path.join(SHOTS, `landmark-${b}`);
  const nomi = VISTE.flatMap((v) => LUCI.map((l) => `${v.vista}-${l}`))
    .filter((v) => fs.existsSync(path.join(da, `${v}.png`)) && fs.existsSync(path.join(a2, `${v}.png`)));
  const tw = W / 2, th = H / 2, gap = 10, etH = 24, larg = 2 * tw + 3 * gap, alt = 40 + nomi.length * (th + etH + gap);
  const { chromium } = await import('playwright');
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: { width: larg, height: alt } });
  const img = (f) => `<img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}" style="display:block;width:${tw}px;height:${th}px">`;
  await p.setContent(`<body style="margin:0;background:#16130f;color:#f2e8d8;font:13px/1.3 system-ui,sans-serif">
    <div style="height:40px;padding:10px ${gap}px 0;box-sizing:border-box;font-weight:700;font-size:16px">Ponte Acquedotto e Cattedrale · ${a} (sinistra) / ${b} (destra)</div>
    ${nomi.map((v) => `<div style="display:grid;grid-template-columns:${tw}px ${tw}px;gap:${gap}px;padding:0 ${gap}px ${gap}px">
      <figure style="margin:0">${img(path.join(da, `${v}.png`))}<figcaption style="height:${etH}px;line-height:${etH}px"><b>${v}</b> · ${a}</figcaption></figure>
      <figure style="margin:0">${img(path.join(a2, `${v}.png`))}<figcaption style="height:${etH}px;line-height:${etH}px"><b>${v}</b> · ${b}</figcaption></figure>
    </div>`).join('')}</body>`);
  await p.waitForTimeout(200);
  const out = path.join(SHOTS, `landmark-${a}-${b}.png`);
  await p.screenshot({ path: out });
  console.log(`${nomi.length} coppie in ${path.relative(process.cwd(), out)}`);
  await br.close();
  process.exit(0);
}

const etichetta = val('--etichetta');
const misura = argv.includes('--misura');
if (!etichetta && !misura) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }
const senza = argv.includes('--senza-glb');
const init = senza ? () => history.replaceState(null, '', `${location.pathname}?debug&senza-glb`) : undefined;
const { browser, page, logs } = await apriPerScatti({ w: W, h: H, init });
// i .glb arrivano dopo la costruzione: si aspetta che ognuno sia montato o rimasto procedurale
await page.waitForFunction(() => Object.values(window.gravina.Landmark.stato).every((s) => s !== 'attesa'), null, { timeout: 60000 });

if (misura) {
  // triangoli in scena dei due monumenti: procedurale (mesh sua o, prima di landmark-2, il conto dei metodi su un raccoglitore
  // vuoto) e .glb se montato
  const m = await page.evaluate(() => {
    const g = window.gravina, { Buildings: Bd, DATA, GEO, Terrain, TileBuilder, Landmark, scene } = g;
    const tri = (o) => { let n = 0; o?.traverse((x) => { if (x.isMesh) n += (x.geometry.index?.count ?? x.geometry.attributes.position.count) / 3; }); return n; };
    const out = { stato: { ...Landmark.stato }, procedurali: {} };
    for (const p of g.Details.procedurali) out.procedurali[p.id] = { triangoli: p.triangoli, glb: tri(scene.getObjectByName(`${p.id}-glb`)) || null };
    out.scena = { 'ponte-acquedotto': tri(scene.getObjectByName('ponte-acquedotto')), 'ponte-sponda': tri(scene.getObjectByName('ponte-sponda')) || null };
    if (!out.procedurali.cattedrale) {                    // prima della mesh sua: il metodo su un raccoglitore vuoto
      const k = GEO.buildings.find((b) => b[0] === 2), outer = DATA.pairs(k[3][0]);
      let gMin = Infinity, gMax = -Infinity;
      for (const [e, n] of outer) { const y = Terrain.heightAt(e, n); gMin = Math.min(gMin, y); gMax = Math.max(gMax, y); }
      const tb = new TileBuilder(), C = (h) => new g.THREE.Color(h);
      Bd.cathedral(tb, outer, gMin - 0.8, gMax, C('#d8c49a'), C('#9c8562'), C('#a66245'));
      out.procedurali['cattedrale (conto)'] = { triangoli: tb.n };
    }
    return out;
  });
  console.log(JSON.stringify(m, null, 1));
  if (etichetta) fs.writeFileSync(path.join(SHOTS, `landmark-${etichetta}.json`), JSON.stringify(m, null, 1));
} else {
  const solo = val('--viste')?.split(','), luci = val('--luci') ? [val('--luci')] : LUCI;
  const dir = path.join(SHOTS, `landmark-${etichetta}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const luce of luci) {
    if (luce === 'giorno') await luceGiorno(page);
    for (const v of VISTE) {
      if (solo && !solo.includes(v.vista)) continue;
      await inquadra(page, v);
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(dir, `${v.vista}-${luce}.png`) });
      console.log(`  ${v.vista}-${luce}`);
    }
  }
}
const sano = report(logs);
await browser.close();
process.exit(sano ? 0 : 1);
