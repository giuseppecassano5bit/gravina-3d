/**
 * Prova «come su GitHub Pages» (refactor v2, passo 7): serve il progetto sotto /gravina-3d/ con serve.mjs e lo apre da lì.
 * Controlla che:
 * - ogni file chiesto risponda 200 (niente percorsi assoluti che fuori dalla radice darebbero 404);
 * - ogni modulo di src/ e ogni file di dati si scarichi una volta sola (il precaricamento viene usato, non raddoppiato);
 * - ogni modulo caricato sia anche precaricato (index.html in pari con gli import: tools/precarica.mjs);
 * - le versioni ?v= dei dati corrispondano ai file;
 * - aperto da file:// il diorama dica come avviarlo.
 * Uso: node pages.mjs [--porta 3107]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT } from './common.mjs';
import { stato } from '../precarica.mjs';

const porta = Number(process.argv[process.argv.indexOf('--porta') + 1]) || 3107;
const BASE = `http://localhost:${porta}/gravina-3d/`;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/test/serve.mjs'), '--porta', String(porta), '--base', '/gravina-3d/'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, ko) => { server.stdout.once('data', ok); server.once('exit', () => ko(new Error('il server non è partito'))); });

let errori = 0;
const esito = (bene, testo) => { console.log(`${bene ? '✓' : '✗'} ${testo}`); if (!bene) errori++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  // la radice del sito rimanda sotto /gravina-3d/, come fa Pages col nome del repository
  const r0 = await fetch(`http://localhost:${porta}/`, { redirect: 'manual' });
  esito(r0.status === 302 && r0.headers.get('location') === '/gravina-3d/', `fuori da /gravina-3d/ il server rimanda dentro (${r0.status})`);

  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  const richieste = [];
  page.on('response', (r) => richieste.push({ url: r.url(), status: r.status() }));
  page.on('requestfailed', (r) => richieste.push({ url: r.url(), status: `fallita: ${r.failure()?.errorText}` }));
  // Three.js e i font dal CDN: per la prova li si serve come in common.mjs (niente rete)
  const THREE_DIR = path.join(ROOT, 'tools/test/node_modules/three');
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => r.fulfill({ path: path.join(THREE_DIR, r.request().url().split('three@0.170.0/')[1]), contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
  await page.goto(BASE);
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled || /Impossibile/.test(document.getElementById('status').textContent), null, { timeout: 120000 })
    .catch(async () => { console.log(`stato: «${await page.textContent('#status')}»\n${logs.slice(-15).join('\n')}\n${richieste.filter((q) => q.status !== 200).map((q) => `${q.url} ${q.status}`).join('\n')}`); });
  esito(await page.evaluate(() => !document.getElementById('btn-start').disabled), `il diorama è pronto sotto /gravina-3d/ («${await page.textContent('#status')}»)`);

  const nostre = richieste.filter((q) => q.url.startsWith(`http://localhost:${porta}/`));
  const male = nostre.filter((q) => q.status !== 200);
  esito(!male.length, `tutte le ${nostre.length} richieste al sito rispondono 200${male.length ? `: ${male.map((q) => `${q.url} ${q.status}`).join(', ')}` : ''}`);
  const fuori = nostre.filter((q) => !q.url.startsWith(BASE));
  esito(!fuori.length, `nessuna richiesta fuori da /gravina-3d/${fuori.length ? `: ${fuori.map((q) => q.url).join(', ')}` : ''}`);
  const conta = new Map();
  for (const q of nostre) conta.set(q.url, (conta.get(q.url) ?? 0) + 1);
  const doppie = [...conta].filter(([, n]) => n > 1);
  esito(!doppie.length, `ogni file scaricato una volta sola${doppie.length ? `: ${doppie.map(([u, n]) => `${u.slice(BASE.length)} ×${n}`).join(', ')}` : ''}`);

  const st = stato(ROOT);
  esito(st.aggiornato, 'versioni ?v= dei dati e precaricamento in pari (tools/precarica.mjs --controlla)');
  const caricati = nostre.map((q) => q.url.slice(BASE.length)).filter((u) => u.startsWith('src/') && u.endsWith('.js'));
  const precaricati = await page.$$eval('link[rel=modulepreload]', (l) => l.map((x) => x.getAttribute('href').replace(/^\.\//, '')));
  const nonPrecaricati = caricati.filter((u) => u !== 'src/main.js' && !precaricati.includes(u));
  esito(!nonPrecaricati.length && caricati.length === precaricati.length + 1, `${caricati.length} moduli caricati, ${precaricati.length} precaricati più main.js${nonPrecaricati.length ? `; non precaricati: ${nonPrecaricati.join(', ')}` : ''}`);
  const dati = nostre.map((q) => q.url.slice(BASE.length)).filter((u) => u.startsWith('dati/'));
  esito(dati.length === st.dati.length && dati.every((u) => st.dati.includes(u)), `dati scaricati con la versione giusta: ${dati.join(', ')}`);
  // blocco E: i landmark .glb del registro, con la versione giusta, e il decoder Draco dal CDN di Three.js
  const registro = [...fs.readFileSync(path.join(ROOT, 'src/landmark.js'), 'utf8').matchAll(/'(modelli\/[\w-]+\.glb\?v=[0-9a-f]+)'/g)].map((m) => m[1]);
  await page.waitForFunction((n) => performance.getEntriesByType('resource').filter((e) => /\/modelli\/.+\.glb/.test(e.name)).length >= n, registro.length, { timeout: 30000 }).catch(() => {});
  const modelli = richieste.filter((q) => q.url.startsWith(BASE) && /modelli\/.+\.glb/.test(q.url));
  const decoder = richieste.some((q) => /three@0\.170\.0\/examples\/jsm\/libs\/draco\/gltf\/draco_(decoder\.wasm|wasm_wrapper\.js)/.test(q.url) && q.status === 200);
  esito(modelli.length === registro.length && modelli.every((q) => q.status === 200 && registro.includes(q.url.slice(BASE.length))) && decoder,
    `landmark .glb scaricati con la versione giusta (${modelli.map((q) => q.url.slice(BASE.length)).join(', ') || 'nessuno'}) e decoder Draco dal CDN${decoder ? '' : ': decoder NON scaricato'}`);
  const err = logs.filter((l) => /error|pageerror|\[Landmark\]/i.test(l));
  esito(!err.length, `console pulita${err.length ? `:\n${err.join('\n')}` : ''}`);

  // da file:// moduli e dati non si caricano: la riga di stato deve dire come avviarlo
  const p2 = await browser.newPage();
  await p2.goto(`file://${path.join(ROOT, 'index.html')}`);
  await p2.waitForTimeout(1500);
  const msg = await p2.textContent('#status');
  esito(/serve|server/i.test(msg), `da file:// il messaggio spiega come avviarlo («${msg.trim()}»)`);
} finally {
  await browser.close();
  server.kill();
}
console.log(errori ? `\n${errori} controlli non superati` : '\nTutto come su GitHub Pages.');
process.exit(errori ? 1 : 0);
