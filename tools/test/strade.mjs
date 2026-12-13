/**
 * Scatti fissi delle vie (estetica 2c): le stesse inquadrature prima e dopo le modifiche, per confrontarle.
 *
 * Uso:
 *   node strade.mjs --etichetta prima          scatta le viste in shots/strade-prima/<vista>.png (e foglio.png)
 *   node strade.mjs --confronta prima,dopo     foglio prima/dopo affiancati in shots/strade-prima-dopo.png
 * Opzioni: --viste a,b (solo alcune), --giorno (luce neutra al posto della golden hour).
 *
 * Le quote «t+N» sono N metri sopra il terreno in quel punto (come vista.mjs); coordinate e, n in metri del diorama.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';

const VISTE = [
  // incrocio moderno Via Trieste / Via Milano, ad altezza di guida e dall'alto (strisce, linee d'arresto, usura)
  { vista: 'incrocio-guida', e: 515, n: -180, y: 't+1.4', guarda: [508, -227, 't+0.4'], fov: 60 },
  { vista: 'incrocio-alto', e: 510, n: -205, y: 't+30', guarda: [508, -228, 't'], fov: 60 },
  // Corso Giuseppe di Vittorio con la mezzeria, incrocio con Via Casale
  { vista: 'corso', e: 528, n: 110, y: 't+3', guarda: [530, 63, 't'], fov: 60 },
  // centro storico, Via Matteotti a chianche: niente segnaletica né usura dell'asfalto
  { vista: 'centro-storico', e: 147, n: -8, y: 't+1.8', guarda: [190, -17, 't+0.8'], fov: 60 },
  // asfalto del centro storico (tipo 10, Via Fornaci verso Piazza Pellicciari): deve restare com'è
  { vista: 'centro-asfalto', e: 122, n: -202, y: 't+1.8', guarda: [136, -165, 't+0.5'], fov: 60 },
  // altro asfalto del centro storico (tipo 10, Via Giuseppe Lopriore)
  { vista: 'centro-asfalto-2', e: 331, n: -255, y: 't+1.8', guarda: [331, -295, 't+0.5'], fov: 60 },
  // caditoie e cordolo da vicino, su Via Trieste prima dell'incrocio con Via Milano
  { vista: 'cordolo', e: 512, n: -195, y: 't+1.3', guarda: [506, -210, 't'], fov: 60 },
  // pulizia-strade-test: la macchia puntinata a metà carreggiata di Via Trieste (circa e 510, n −200), da vicino e dall'alto
  { vista: 'macchia', e: 514, n: -190, y: 't+4', guarda: [510, -200, 't'], fov: 50 },
  { vista: 'macchia-alto', e: 510.5, n: -199.5, y: 't+14', guarda: [510, -200, 't'], fov: 50 },
  // via larga di periferia (Via Alcide De Gasperi verso la provinciale per Matera)
  { vista: 'periferia', e: 300, n: -620, y: 't+1.6', guarda: [233, -735, 't+0.5'], fov: 60 },
  // vista alta come dal V-22 sulla città moderna: la lettura da lontano non deve sporcarsi
  { vista: 'alta', e: 800, n: -600, y: 't+280', guarda: [350, -150, 't'], fov: 55 },
];

const argv = process.argv.slice(2);
const val = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const W = 1280, H = 720;

if (val('--confronta')) {
  const [a, b] = val('--confronta').split(',');
  const da = path.join(SHOTS, `strade-${a}`), a2 = path.join(SHOTS, `strade-${b}`);
  const coppie = VISTE.map((v) => v.vista).filter((v) => fs.existsSync(path.join(da, `${v}.png`)) && fs.existsSync(path.join(a2, `${v}.png`)));
  const tw = W / 2, th = H / 2, gap = 10, etH = 24, larg = 2 * tw + 3 * gap, alt = 40 + coppie.length * (th + etH + gap);
  const { chromium } = await import('playwright');
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: { width: larg, height: alt } });
  const img = (f) => `<img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}" style="display:block;width:${tw}px;height:${th}px">`;
  await p.setContent(`<body style="margin:0;background:#16130f;color:#f2e8d8;font:13px/1.3 system-ui,sans-serif">
    <div style="height:40px;padding:10px ${gap}px 0;box-sizing:border-box;font-weight:700;font-size:16px">Strade · ${a} (sinistra) / ${b} (destra)</div>
    ${coppie.map((v) => `<div style="display:grid;grid-template-columns:${tw}px ${tw}px;gap:${gap}px;padding:0 ${gap}px ${gap}px">
      <figure style="margin:0">${img(path.join(da, `${v}.png`))}<figcaption style="height:${etH}px;line-height:${etH}px"><b>${v}</b> · ${a}</figcaption></figure>
      <figure style="margin:0">${img(path.join(a2, `${v}.png`))}<figcaption style="height:${etH}px;line-height:${etH}px"><b>${v}</b> · ${b}</figcaption></figure>
    </div>`).join('')}</body>`);
  await p.waitForTimeout(200);
  const out = path.join(SHOTS, `strade-${a}-${b}.png`);
  await p.screenshot({ path: out });
  console.log(`${coppie.length} coppie in ${path.relative(process.cwd(), out)}`);
  await br.close();
  process.exit(0);
}

const etichetta = val('--etichetta');
if (!etichetta) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }
const solo = val('--viste')?.split(',');
const dir = path.join(SHOTS, `strade-${etichetta}`);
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
