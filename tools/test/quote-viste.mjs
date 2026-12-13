/**
 * Scatti fissi delle quote del terreno (branch quote-dtm): le stesse inquadrature prima e dopo che i fogli nord del DTM
 * entrano nel diorama. Le viste di controllo (centro, ponte, bosco) dicono se le zone già fatte sono cambiate.
 *
 * Uso:
 *   node quote-viste.mjs --etichetta prima        ogni vista al tramonto e di giorno, in shots/quote-prima/<vista>[-giorno].png
 *   node quote-viste.mjs --confronta prima,dopo   pixel diversi per vista e foglio affiancato shots/quote-prima-dopo.png
 * Opzioni: --viste a,b (solo alcune); --giorno (nel confronto: il foglio con gli scatti di giorno).
 * Per un'altra copia del sito: GRAVINA_ROOT=cartella (common.mjs).
 *
 * Nella fascia nord la camera ha la quota assoluta («y» del diorama), così prima e dopo si guarda dallo stesso punto e il
 * terreno che sale o scende si vede; nelle viste di controllo le quote «t+N» sono N metri sopra il terreno.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';

const VISTE = [
  // fascia nord (oltre nord 873): prima quote Copernicus corrette, poi DTM
  { vista: 'stazione', e: 330, n: 860, y: 62, guarda: [385, 955, 22], fov: 60 },
  { vista: 'castello', e: 470, n: 1660, y: 122, guarda: [574, 1811, 70], fov: 60 },
  { vista: 'parco-nord', e: 60, n: 1560, y: 95, guarda: [154, 1688, 40], fov: 60 },
  { vista: 'binari-nord', e: 10, n: 1420, y: 70, guarda: [-110, 1531, 12], fov: 60 },
  { vista: 'ponti-binari', e: 120, n: 1300, y: 62, guarda: [45, 1235, 8], fov: 60 },
  { vista: 'pip-nord', e: 2250, n: 930, y: 110, guarda: [2400, 1100, 55], fov: 60 },
  { vista: 'bordo-873', e: 200, n: 760, y: 85, guarda: [200, 1060, 15], fov: 60 },
  { vista: 'alta-nord', e: 500, n: 300, y: 330, guarda: [450, 1350, 20], fov: 60 },
  // controllo: zone già fatte
  { vista: 'centro', controllo: true, e: 147, n: -8, y: 't+1.8', guarda: [190, -17, 't+0.8'], fov: 60 },
  { vista: 'centro-alto', controllo: true, e: 60, n: -230, y: 110, guarda: [60, 30, 0], fov: 50 },
  { vista: 'ponte', controllo: true, e: -120, n: 180, y: 25, guarda: [-20, 297, -20], fov: 55 },
  { vista: 'bosco', controllo: true, e: 130, n: -1900, y: 't+45', guarda: [60, -1790, 't'], fov: 60 },
  { vista: 'vivaio', controllo: true, e: -330, n: -2250, y: 't+45', guarda: [-380, -2120, 't'], fov: 60 },
];

const argv = process.argv.slice(2);
const val = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const solo = val('--viste')?.split(','), W = 1280, H = 720;
const viste = VISTE.filter((v) => !solo || solo.includes(v.vista));

if (val('--confronta')) {
  const [a, b] = val('--confronta').split(',');
  const file = (x, v, g) => path.join(SHOTS, `quote-${x}`, `${v}${g ? '-giorno' : ''}.png`);
  const url = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const giorno = argv.includes('--giorno');
  const coppie = viste.filter(({ vista }) => fs.existsSync(file(a, vista, giorno)) && fs.existsSync(file(b, vista, giorno)));
  const tw = W / 2, th = H / 2, gap = 10, et = 24;
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: { width: 2 * tw + 3 * gap, height: 40 + coppie.length * (th + et + gap) } });
  const diversi = (f, g) => p.evaluate(async ([x, y]) => {
    const px = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
    const [P, Q] = [await px(x), await px(y)];
    let k = 0, max = 0;
    for (let i = 0; i < P.length; i += 4) { const d = Math.max(Math.abs(P[i] - Q[i]), Math.abs(P[i + 1] - Q[i + 1]), Math.abs(P[i + 2] - Q[i + 2])); if (d) k++; max = Math.max(max, d); }
    return { k, tot: P.length / 4, max };
  }, [url(f), url(g)]);
  const nota = {};
  for (const { vista, controllo } of coppie) {
    const r = await diversi(file(a, vista, giorno), file(b, vista, giorno));
    nota[vista] = r.k ? `${(100 * r.k / r.tot).toFixed(2)}% dei pixel diversi (scarto massimo ${r.max}/255)` : 'identica al pixel';
    console.log(`${vista.padEnd(14)}${controllo ? 'controllo ' : '          '}${nota[vista]}`);
  }
  const fig = (x, v) => `<figure style="margin:0"><img src="${url(file(x, v, giorno))}" style="display:block;width:${tw}px;height:${th}px"><figcaption style="height:${et}px;line-height:${et}px"><b>${v}</b> · ${x}${x === b ? ` · ${nota[v]}` : ''}</figcaption></figure>`;
  await p.setContent(`<body style="margin:0;background:#16130f;color:#f2e8d8;font:13px/1.3 system-ui,sans-serif">
    <div style="height:40px;padding:10px ${gap}px 0;box-sizing:border-box;font-weight:700;font-size:16px">Quote · ${a} (sinistra) / ${b} (destra)</div>
    ${coppie.map(({ vista }) => `<div style="display:grid;grid-template-columns:${tw}px ${tw}px;gap:${gap}px;padding:0 ${gap}px ${gap}px">${fig(a, vista)}${fig(b, vista)}</div>`).join('')}</body>`);
  await p.waitForTimeout(300);
  const out = path.join(SHOTS, `quote-${a}-${b}${giorno ? '-giorno' : ''}.png`);
  await p.screenshot({ path: out });
  console.log(`${coppie.length} coppie in ${path.relative(process.cwd(), out)}`);
  await br.close();
  process.exit(0);
}

const etichetta = val('--etichetta');
if (!etichetta) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }
const dir = path.join(SHOTS, `quote-${etichetta}`);
fs.mkdirSync(dir, { recursive: true });
const { browser, page, logs } = await apriPerScatti({ w: W, h: H });
// prima tutte al tramonto, poi tutte di giorno: luceGiorno cambia le luci della scena e non si torna indietro
for (const giorno of [false, true]) {
  if (giorno) await luceGiorno(page);
  for (const v of viste) {
    await inquadra(page, v);
    if (giorno) await luceGiorno(page);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(dir, `${v.vista}${giorno ? '-giorno' : ''}.png`) });
  }
}
console.log(`${viste.length} viste (tramonto e giorno) in ${path.relative(process.cwd(), dir)}`);
if (!report(logs)) process.exitCode = 1;
await browser.close();
