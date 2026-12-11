/**
 * Scatti della skyline e delle viste vicine, prima e dopo un cambio dei livelli di dettaglio (fase 4, blocco 2).
 *
 * Uso:
 *   node skyline.mjs scatta prima        → shots/skyline/prima-<vista>.png
 *   node skyline.mjs scatta dopo
 *   node skyline.mjs confronta prima dopo → shots/skyline/diff-<vista>.png (prima | dopo | differenze in rosso) e la quota
 *                                          di pixel cambiati per vista (soglia: somma delle differenze RGB > 24)
 *
 * Viste lontane (la skyline non deve cambiare: solo facciate piatte e meno arredo): alta, mongolfiera e panoramica di
 * `viste.mjs`, il ponte e la Cattedrale da sud-ovest (come la prima inquadratura di `impronta`), la città dal ciglio ovest.
 * Viste vicine (le facciate vicine non si toccano): centro e scacchi di `viste.mjs` (camera di guida), due inquadrature basse.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, open, report, SHOTS } from './common.mjs';
import { VIEWS, mettiVista } from './viste.mjs';

const DIR = path.join(SHOTS, 'skyline');
fs.mkdirSync(DIR, { recursive: true });
const [modo, a = 'prima', b = 'dopo'] = process.argv.slice(2);

// In quest'ordine: prima le viste di guida, poi la camera libera, la mongolfiera per ultima (come in viste.mjs).
const SCATTI = [
  ['vicina-centro', { vista: 'centro' }],
  ['vicina-scacchi', { vista: 'scacchi' }],
  ['alta', { vista: 'alta' }],
  ['panoramica', { vista: 'panoramica' }],
  ['ponte-cattedrale', { e: -120, n: -60, y: 't60', guarda: [120, 40, 't0'] }],
  ['ciglio-ovest', { e: -330, n: -40, y: 't35', guarda: [150, 60, 't10'] }],
  ['vicina-alto-1', { e: 120, n: -60, y: 't25', guarda: [170, 60, 't5'] }],
  ['vicina-alto-2', { e: 90, n: 30, y: 't20', guarda: [220, 95, 't5'] }],
  ['mongolfiera', { vista: 'mongolfiera' }],
];

if (modo === 'scatta') {
  const { browser, page, logs } = await apriPerScatti({ w: 1280, h: 720 });
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 300000 });
  for (const [nome, v] of SCATTI) {
    if (v.vista) {
      await mettiVista(page, VIEWS[v.vista]);
      await page.evaluate(() => window.gravina.advance(0.1));
    } else await inquadra(page, v);
    await page.waitForTimeout(700);              // celle e riquadri al livello giusto, poi lo scatto
    await page.screenshot({ path: path.join(DIR, `${a}-${nome}.png`) });
    console.log('scatto', nome);
  }
  report(logs);
  await browser.close();
} else if (modo === 'confronta') {
  const { browser, page } = await open({ w: 400, h: 300 });
  const righe = [];
  for (const [nome] of SCATTI) {
    const fa = path.join(DIR, `${a}-${nome}.png`), fb = path.join(DIR, `${b}-${nome}.png`);
    if (!fs.existsSync(fa) || !fs.existsSync(fb)) { righe.push(`${nome}: manca uno scatto`); continue; }
    const url = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
    const r = await page.evaluate(async ([ua, ub]) => {
      const load = (u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; });
      const [ia, ib] = await Promise.all([load(ua), load(ub)]);
      const W = ia.width, H = ia.height, cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const cx = cv.getContext('2d');
      cx.drawImage(ia, 0, 0); const da = cx.getImageData(0, 0, W, H);
      cx.drawImage(ib, 0, 0); const db = cx.getImageData(0, 0, W, H);
      const out = cx.createImageData(W, H);
      let n = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]);
        const g = (db.data[i] + db.data[i + 1] + db.data[i + 2]) / 3 * 0.45;
        if (d > 24) { n++; out.data[i] = 255; out.data[i + 1] = 30; out.data[i + 2] = 30; } else { out.data[i] = out.data[i + 1] = out.data[i + 2] = g; }
        out.data[i + 3] = 255;
      }
      // prima | dopo | differenze, a metà grandezza
      const S = document.createElement('canvas'), w = W / 2, h = H / 2;
      S.width = w * 3 + 8; S.height = h;
      const sx = S.getContext('2d');
      sx.fillStyle = '#fff'; sx.fillRect(0, 0, S.width, S.height);
      sx.drawImage(ia, 0, 0, w, h); sx.drawImage(ib, w + 4, 0, w, h);
      cx.putImageData(out, 0, 0); sx.drawImage(cv, 2 * w + 8, 0, w, h);
      return { quota: n / (W * H), png: S.toDataURL('image/png').split(',')[1] };
    }, [url(fa), url(fb)]);
    fs.writeFileSync(path.join(DIR, `diff-${nome}.png`), Buffer.from(r.png, 'base64'));
    righe.push(`${nome.padEnd(18)} ${(r.quota * 100).toFixed(2).padStart(6)} % di pixel cambiati`);
  }
  await browser.close();
  const testo = righe.join('\n');
  fs.writeFileSync(path.join(DIR, `diff-${a}-${b}.txt`), `${testo}\n`);
  console.log(testo);
} else {
  console.log('uso: node skyline.mjs scatta <etichetta> | confronta <prima> <dopo>');
}
