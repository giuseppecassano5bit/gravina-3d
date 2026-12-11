/**
 * Apre index.html in Chromium headless per le prove.
 * - Three.js viene servito da node_modules (niente rete necessaria per il CDN).
 * - I Google Fonts vengono ignorati (restano i font di ripiego).
 * - WebGL gira via SwiftShader: più lento di una GPU vera, ma affidabile.
 * Con `gpu: true` usa la GPU vera del computer (per misurare gli fps).
 * Percorso di Chromium personalizzabile con la variabile CHROMIUM_PATH.
 *
 * Quale diorama (refactor v2, passo 7):
 * - GRAVINA_ROOT=cartella  un'altra copia intera del sito (index.html, src/, dati/), per confrontare prima e dopo; percorso
 *   assoluto o dalla radice del progetto. Una versione da git, dalla radice del progetto (in una sottocartella git archive
 *   prenderebbe solo quella): `mkdir -p tools/test/shots/prima && git archive main | tar -x -C tools/test/shots/prima`.
 * - GRAVINA_HTML=file.html un'altra pagina dentro la copia (per esempio un vecchio monolite: shots/prima.html).
 * - GRAVINA_URL=indirizzo  un server vero al posto dei file (per esempio `npm run serve -- --base /gravina-3d/`, come su Pages).
 */
import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
const THREE_DIR = path.join(HERE, 'node_modules/three');
export const SHOTS = path.join(HERE, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

/** La cartella del sito provato (GRAVINA_ROOT, altrimenti questo progetto). */
export const SITO = process.env.GRAVINA_ROOT ? path.resolve(ROOT, process.env.GRAVINA_ROOT) : ROOT;

/**
 * Apre il diorama nella pagina: dai file di SITO (http://local/… o, per l'AudioWorklet, https://local/…), oppure da GRAVINA_URL.
 * Il percorso della pagina è GRAVINA_HTML, altrimenti index.html.
 */
export async function vaiAlDiorama(page, proto = 'http') {
  const extra = process.env.GRAVINA_PARAMETRI ?? '';   // fase 4, blocco 1: parametri in più dopo ?debug (per esempio «&fonti»)
  if (process.env.GRAVINA_URL) return page.goto(`${process.env.GRAVINA_URL.replace(/\/?$/, '/')}${process.env.GRAVINA_HTML ?? ''}?debug${extra}`);
  await page.route(`${proto}://local/**`, (r) => r.fulfill({ path: path.join(SITO, decodeURIComponent(new URL(r.request().url()).pathname)) }));
  return page.goto(`${proto}://local/${process.env.GRAVINA_HTML ?? 'index.html'}?debug${extra}`);
}

// Se dati/ o gli import sono cambiati senza tools/precarica.mjs, il diorama funziona ma su Pages i visitatori potrebbero avere
// dati vecchi in cache: lo si dice una volta, all'inizio delle prove.
if (!process.env.GRAVINA_ROOT && !process.env.GRAVINA_URL && fs.existsSync(path.join(ROOT, 'tools/precarica.mjs'))) {
  try {
    const { stato } = await import('../precarica.mjs');
    if (!stato(ROOT).aggiornato) console.log('ATTENZIONE: versioni dei dati o precaricamento da aggiornare: node tools/precarica.mjs');
  } catch (e) { console.log(`ATTENZIONE: controllo del precaricamento non riuscito (${e.message})`); }
}

export async function open(opts = {}) {
  // Blocco 4.11: con la GPU vera Chromium a volte apre il «telefono» senza il tocco (pointer: fine, maxTouchPoints 0), e il
  // diorama parte col profilo da PC: le misure del telefono venivano sbagliate. Se succede, si riapre (fino a 6 volte).
  for (let k = 0; ; k++) {
    const r = await openOnce(opts);
    if (!opts.mobile || k >= 5 || await r.page.evaluate(() => matchMedia('(pointer: coarse)').matches)) return r;
    await r.browser.close();
  }
}

async function openOnce({ w = 1280, h = 720, mobile = false, landscape = false, gpu = false, dpr, init } = {}) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    channel: gpu ? 'chromium' : undefined,   // il Chromium completo: la "headless shell" non usa la GPU
    args: gpu ? ['--ignore-gpu-blocklist', '--enable-precise-memory-info']
      : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const phone = landscape ? { width: 844, height: 390 } : { width: 390, height: 844 };
  const ctx = await browser.newContext(mobile
    ? { viewport: phone, deviceScaleFactor: dpr ?? 2, hasTouch: true, isMobile: true }
    : { viewport: { width: w, height: h }, deviceScaleFactor: dpr ?? 1 });
  const page = await ctx.newPage();
  if (mobile) {
    // Blocco 4.11: il tocco anche via CDP (con la GPU vera la sola opzione del contesto a volte non basta)
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  if (init) await page.addInitScript(init);
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) =>
    r.fulfill({ path: path.join(THREE_DIR, r.request().url().split('three@0.170.0/')[1]), contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: '', contentType: 'text/css' }));
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
  await vaiAlDiorama(page);
  await page.waitForFunction(() => !document.getElementById('btn-start').disabled
    || /Impossibile/.test(document.getElementById('status').textContent), null, { timeout: 120000 });
  return { browser, page, logs };
}

/** Stampa gli errori della pagina (ignorando gli avvisi innocui). */
export function report(logs) {
  const bad = logs.filter((l) => /error|pageerror|\[warning\].*Rete|Monumenti/i.test(l));
  console.log(bad.length ? bad.join('\n') : 'Nessun errore in console.');
  return bad.length === 0;
}

// ── Inquadrature libere (refactor v2, fase 2): pezzi comuni a vista, zenit, confronto e snap ─────────────────────────────

/** Aspetta che i riquadri siano tutti costruiti (segno «gravina:completo», blocco 4.11): prima e dopo si confrontano. */
export async function pronto(page) {
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 }).catch(() => {});
}

/** Nasconde HUD, etichette, schermata iniziale e pannello di debug: negli scatti resta solo il diorama. */
export async function nascondiInterfaccia(page) {
  await page.evaluate(() => {
    document.getElementById('hud').hidden = true;
    document.querySelector('.labels').hidden = true;
    document.querySelector('.start')?.setAttribute('hidden', '');
    const d = document.querySelector('.debug'); if (d) d.hidden = true;
  });
}

/** Apre il diorama pronto per gli scatti: riquadri costruiti e interfaccia nascosta. */
export async function apriPerScatti(opts = {}) {
  const r = await open(opts);
  await pronto(r.page);
  await nascondiInterfaccia(r.page);
  return r;
}

/**
 * Porta la camera libera in un punto. Coordinate del diorama: e (est), n (nord), quote assolute in metri;
 * una quota "t+3" (stringa) è relativa al terreno in quel punto. Direzione con `guarda: [e, n, quota]` oppure con
 * `dir: [heading dal nord in senso orario, pitch]` in gradi. Facoltativi: `up` [x, y, z] della scena (default verticale),
 * `fov` verticale in gradi, `near`. Con `orto: [larghezza, altezza, near, far]` (metri) la proiezione è ortogonale: un prospetto
 * raddrizzato, col piano vicino che taglia ciò che sta fra la camera e il muro. Restituisce la quota del terreno sotto la camera.
 */
export async function inquadra(page, cam) {
  return page.evaluate((c) => {
    const g = window.gravina, T = g.THREE, rad = Math.PI / 180;
    const q = (s, e, n) => (String(s).startsWith('t') ? g.Terrain.heightAt(e, n) + Number(String(s).slice(1) || 0) : Number(s));
    g.rig.mode = 'free';
    g.rig.setFrame(0, 0, true);
    g.camera.clearViewOffset();
    if (window.__ortoSnap) { delete window.__ortoSnap; g.camera.updateProjectionMatrix(); }   // si torna alla prospettiva
    if (c.fov != null || c.near != null) {
      if (c.fov != null) g.camera.fov = c.fov;
      if (c.near != null) g.camera.near = c.near;
      g.camera.aspect = innerWidth / innerHeight;
      g.camera.updateProjectionMatrix();
    }
    g.camera.position.set(+c.e, q(c.y, +c.e, +c.n), -c.n);
    g.camera.up.set(...(c.up ?? [0, 1, 0]));
    if (c.dir) {
      const [h, p] = c.dir;
      const d = new T.Vector3(Math.sin(h * rad) * Math.cos(p * rad), Math.sin(p * rad), -Math.cos(h * rad) * Math.cos(p * rad));
      g.camera.lookAt(g.camera.position.clone().add(d));
    } else {
      const [te, tn, ty] = c.guarda;
      g.camera.lookAt(+te, q(ty, +te, +tn), -tn);
    }
    if (c.orto) {   // il ciclo del diorama ricalcola la proiezione solo al resize o a piedi: resta questa fino alla prossima inquadra
      const [w, h, near, far] = c.orto;
      g.camera.projectionMatrix.makeOrthographic(-w / 2, w / 2, h / 2, -h / 2, near, far);
      g.camera.projectionMatrixInverse.copy(g.camera.projectionMatrix).invert();
      window.__ortoSnap = true;
    }
    g.advance(0.05);
    return g.Terrain.heightAt(+c.e, +c.n);
  }, cam);
}

/** Luce neutra di giorno al posto della golden hour, per confrontare i colori con le foto (approssimata: sole alto e bianco). */
export async function luceGiorno(page) {
  await page.evaluate(() => {
    const g = window.gravina;
    g.scene.traverse((o) => {
      if (o.isDirectionalLight) { o.color.set('#fff6e6'); o.intensity = 3.0; o.position.set(o.target.position.x + 40, o.target.position.y + 70, o.target.position.z + 55); }
      else if (o.isHemisphereLight) { o.color.set('#d6e6ff'); o.groundColor.set('#9a9080'); o.intensity = 1.0; }
    });
    if (g.scene.fog) g.scene.fog.color.set('#cfe0f0');
  });
}
