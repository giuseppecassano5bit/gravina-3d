/**
 * Scatti fissi della campagna (estetica 2b): le stesse inquadrature prima e dopo le modifiche, per confrontarle.
 *
 * Uso:
 *   node campagna.mjs --etichetta prima          scatta le viste in shots/campagna-prima/<vista>.png (e foglio.png)
 *   node campagna.mjs --confronta prima,dopo     foglio prima/dopo affiancati in shots/campagna-prima-dopo.png
 * Opzioni: --viste a,b (solo alcune), --giorno (luce neutra al posto della golden hour).
 *
 * Le quote «t+N» sono N metri sopra il terreno in quel punto (come vista.mjs); coordinate e, n in metri del diorama.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';

const VISTE = [
  // uliveto a filari a ovest di Botromagno (GEO.uliveti, angolo 43°): ad altezza d'uomo e da 25 m
  { vista: 'uliveto-occhio', e: -472.1, n: 100.5, y: 't+1.7', guarda: [-428.2, 141.4, 't+1.2'], fov: 60 },
  { vista: 'uliveto-alto', e: -500, n: 70, y: 't+28', guarda: [-433, 131, 't'], fov: 55 },
  // uliveto grande a sud-est (angolo 50°)
  { vista: 'uliveto-sud-est', e: 930, n: -720, y: 't+14', guarda: [1004, -796, 't'], fov: 55 },
  // muretti a secco sul bordo nord dell'uliveto sud-est, da vicino (estetica 2b, passo 4)
  { vista: 'muretti', e: 980, n: -615, y: 't+2', guarda: [1010, -645, 't+0.5'], fov: 60 },
  // Botromagno e la campagna attorno, dal versante sud
  { vista: 'botromagno', e: -330, n: -60, y: 't+45', guarda: [-232, 80, 't'], fov: 55 },
  // Capotenda, verso la gola
  { vista: 'capotenda', e: -800, n: 990, y: 't+35', guarda: [-660, 880, 't'], fov: 55 },
  // Strada provinciale per Matera, in periferia sud: ad altezza d'auto lungo la strada
  { vista: 'strada-matera', e: 160, n: -740, y: 't+2.2', guarda: [195, -830, 't+1.2'], fov: 60 },
  // campagna ai margini della città a ovest, da 60 m: raccordo città-campi
  { vista: 'periferia', e: -650, n: 380, y: 't+60', guarda: [-420, 470, 't'], fov: 55 },
  // vista alta come dal V-22: 280 m sopra la campagna a sud-ovest, inclinata verso Botromagno (effetto «scacchiera»)
  { vista: 'v22-alta', e: -200, n: -650, y: 't+280', guarda: [-450, 350, 't'], fov: 55 },
];

const argv = process.argv.slice(2);
const val = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const W = 1280, H = 720;

if (val('--confronta')) {
  const [a, b] = val('--confronta').split(',');
  const da = path.join(SHOTS, `campagna-${a}`), a2 = path.join(SHOTS, `campagna-${b}`);
  const coppie = VISTE.map((v) => v.vista).filter((v) => fs.existsSync(path.join(da, `${v}.png`)) && fs.existsSync(path.join(a2, `${v}.png`)));
  const tw = W / 2, th = H / 2, gap = 10, etH = 24, larg = 2 * tw + 3 * gap, alt = 40 + coppie.length * (th + etH + gap);
  const { chromium } = await import('playwright');
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: { width: larg, height: alt } });
  const img = (f) => `<img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}" style="display:block;width:${tw}px;height:${th}px">`;
  await p.setContent(`<body style="margin:0;background:#16130f;color:#f2e8d8;font:13px/1.3 system-ui,sans-serif">
    <div style="height:40px;padding:10px ${gap}px 0;box-sizing:border-box;font-weight:700;font-size:16px">Campagna · ${a} (sinistra) / ${b} (destra)</div>
    ${coppie.map((v) => `<div style="display:grid;grid-template-columns:${tw}px ${tw}px;gap:${gap}px;padding:0 ${gap}px ${gap}px">
      <figure style="margin:0">${img(path.join(da, `${v}.png`))}<figcaption style="height:${etH}px;line-height:${etH}px"><b>${v}</b> · ${a}</figcaption></figure>
      <figure style="margin:0">${img(path.join(a2, `${v}.png`))}<figcaption style="height:${etH}px;line-height:${etH}px"><b>${v}</b> · ${b}</figcaption></figure>
    </div>`).join('')}</body>`);
  await p.waitForTimeout(200);
  const out = path.join(SHOTS, `campagna-${a}-${b}.png`);
  await p.screenshot({ path: out });
  console.log(`${coppie.length} coppie in ${path.relative(process.cwd(), out)}`);
  await br.close();
  process.exit(0);
}

const etichetta = val('--etichetta');
if (!etichetta) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }
const solo = val('--viste')?.split(',');
const dir = path.join(SHOTS, `campagna-${etichetta}`);
fs.mkdirSync(dir, { recursive: true });

const { browser, page, logs } = await apriPerScatti({ w: W, h: H });
for (const v of VISTE) {
  if (solo && !solo.includes(v.vista)) continue;
  await inquadra(page, v);
  if (argv.includes('--giorno')) await luceGiorno(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(dir, `${v.vista}.png`) });
  console.log(`  ${v.vista}`);
}
report(logs);
await browser.close();
