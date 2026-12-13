/**
 * Impronta del diorama (refactor/v2-moduli, passo 0): un riassunto numerico di tutto ciò che il codice costruisce, per
 * controllare che una modifica di struttura (moduli, dati esterni) lasci il mondo identico.
 *
 * Aspetta che la città sia completa (segno «gravina:completo») e raccoglie:
 * - dati: impronta di GEO decodificato (chiavi in ordine alfabetico: conta il contenuto, non da quale file arriva) e di CONFIG;
 * - rete: incroci, vie, lunghezza totale, impronta di nomi, quote e lunghezze;
 * - luoghi: id dei monumenti;
 * - scena: numero di mesh, vertici e indici per tipo, impronta delle geometrie (posizioni, indici, drawRange) e dei materiali;
 * - pagina: impronta degli stili calcolati degli elementi dell'interfaccia (esclusi etichette e stato, che cambiano);
 * - immagini: impronta dei pixel di tre inquadrature fisse (stessa camera, stesso istante).
 *
 * Uso:
 *   node impronta.mjs base     → shots/impronta-base.json (il riferimento, da prendere sul codice di partenza)
 *   node impronta.mjs dopo     → shots/impronta-dopo.json e confronto voce per voce con base (uscita 1 se diverge)
 *   node impronta.mjs X --con Y   confronta con shots/impronta-Y.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { open, report, SHOTS } from './common.mjs';

// Fase 4, blocco 4: questa prova rilegge le geometrie dei riquadri e delle celle, che il diorama libera dopo l'invio alla
// scheda video: con `&copie` le tiene.
process.env.GRAVINA_PARAMETRI = `${process.env.GRAVINA_PARAMETRI ?? ''}&copie`;
const label = process.argv[2] ?? 'misura';
const ref = process.argv.includes('--con') ? process.argv[process.argv.indexOf('--con') + 1] : 'base';

const { browser, page, logs } = await open({ w: 1280, h: 720 });

// Stili calcolati: subito, in menu, prima che il ciclo cambi l'interfaccia.
const stili = await page.evaluate(() => {
  // le transizioni in corso (per esempio «Parti» che si accende) si portano alla fine: contano gli stili di arrivo
  for (const a of document.getAnimations()) { try { a.finish(); } catch { /* animazione infinita */ } }
  const PROPS = ['display', 'position', 'visibility', 'opacity', 'font-family', 'font-size', 'font-weight', 'line-height', 'color',
    'background-color', 'background-image', 'border-top-width', 'border-top-color', 'border-radius', 'padding-top', 'padding-left',
    'margin-top', 'margin-left', 'z-index', 'transform', 'grid-template-columns', 'flex-direction', 'gap', 'box-shadow'];
  const skip = (el) => el.closest('.labels, .debug, #status, canvas, script, style');
  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (skip(el)) continue;
    const cs = getComputedStyle(el);
    out.push(`${el.tagName}#${el.id}.${el.className}|${PROPS.map((p) => cs.getPropertyValue(p)).join('|')}`);
  }
  return out;
});

await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 300000 });
await page.waitForTimeout(500);
// zolle-streaming: livelli, celle e istanze dipendono dalla camera del menu (che gira) e dalla sua storia: senza fissarle
// l'impronta delle geometrie cambia da un giro all'altro. Camera ferma, livelli ricalcolati da zero, istanze tutte.
await page.waitForFunction(() => window.gravina.Celle.daInviare.length === 0 && window.gravina.Celle.inviate.length === 0, null, { timeout: 60000 });

const imp = await page.evaluate(() => {
  const g = window.gravina;
  // FNV-1a a 32 bit su byte e su stringhe
  const fnvBytes = (u8, h = 0x811c9dc5) => { for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
  const fnvStr = (s, h = 0x811c9dc5) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const hex = (h) => h.toString(16).padStart(8, '0');
  const arr = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

  const dati = { GEO: hex(fnvStr(JSON.stringify(Object.fromEntries(Object.entries(g.GEO).sort(([a], [b]) => (a < b ? -1 : 1)))))), CONFIG: hex(fnvStr(JSON.stringify(g.CONFIG))),
    // zolle-streaming: edifici della città e quote fini vengono dai file per zolla, il contenuto deve restare questo
    citta: hex(fnvStr(JSON.stringify(g.DATA.city().map((b) => [b.kind, b.name, b.height, b.rings])))), quoteFini: hex(fnvStr(JSON.stringify(g.GEO.fini))) };

  const net = g.network;
  let len = 0, hNet = 0x811c9dc5;
  for (const e of net.edges) { len += e.length ?? 0; hNet = fnvStr(`${e.name}|${(e.length ?? 0).toFixed(3)}|${e.a.id}|${e.b.id}`, hNet); }
  for (const n of net.nodes) hNet = fnvStr(`${n.e.toFixed(3)},${n.n.toFixed(3)},${n.y.toFixed(3)}`, hNet);
  const rete = { incroci: net.nodes.length, vie: net.edges.length, lunghezza: Math.round(len), impronta: hex(hNet), problemi: g.problems.length };

  const luoghi = g.landmarks.map((l) => l.id);

  g.rig.mode = 'free';
  g.camera.position.set(0, 600, 300);
  g.camera.lookAt(0, 300, 0);
  g.camera.updateMatrixWorld();
  for (const t of g.Tiles.list) t.far = null;
  g.Tiles.updateLod(g.camera);
  for (const c of g.Celle.lista) c.livello = -1;
  g.Celle.update(g.camera);
  g.Istanze?.tutte();

  // Scena: ogni oggetto con una geometria, in ordine di visita (l'ordine fa parte dell'impronta).
  const tipi = {};
  let hGeo = 0x811c9dc5, hMat = 0x811c9dc5, oggetti = 0;
  const seenGeo = new Set();
  g.scene.traverse((o) => {
    if (!o.geometry) return;
    oggetti++;
    const t = o.type, G = o.geometry, pos = G.attributes.position;
    const k = (tipi[t] ??= { n: 0, vertici: 0, indici: 0 });
    k.n++;
    k.vertici += pos ? pos.count : 0;
    k.indici += G.index ? G.index.count : 0;
    hGeo = fnvStr(`${t}|${o.name}|${o.count ?? ''}|${G.drawRange.start},${G.drawRange.count}|${o.visible}`, hGeo);
    if (!seenGeo.has(G.uuid)) {
      seenGeo.add(G.uuid);
      for (const name of Object.keys(G.attributes).sort()) hGeo = fnvBytes(arr(G.attributes[name].array), fnvStr(name, hGeo));
      if (G.index) hGeo = fnvBytes(arr(G.index.array), hGeo);
    }
    if (o.isInstancedMesh) hGeo = fnvBytes(arr(o.instanceMatrix.array), hGeo);
    for (const m of [].concat(o.material ?? [])) {
      hMat = fnvStr(`${m.type}|${m.color?.getHexString?.() ?? ''}|${m.flatShading}|${m.transparent}|${m.opacity}|${m.side}|${m.vertexColors}`, hMat);
    }
  });
  g.Istanze?.tutte(false);
  const scena = { oggetti, tipi, geometrie: hex(hGeo), materiali: hex(hMat), memoria: { ...g.renderer.info.memory } };

  // Pixel di tre inquadrature fisse, letti nello stesso compito del render (niente preserveDrawingBuffer).
  const VIEWS = [
    [-120, -60, 60, 120, 40, 0],      // il ponte e la Cattedrale da sud-ovest
    [60, -30, 30, 0, 60, 0],          // il centro storico da vicino
    [900, -800, 320, 350, 150, 0],    // panoramica sulla città
  ];
  const r = g.renderer, gl = r.getContext(), cam = g.camera;
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4);
  g.rig.mode = 'free';
  g.rig.setFrame(0, 0, true);
  cam.clearViewOffset();
  const pixel = VIEWS.map(([e, n, y, te, tn, ty]) => {
    cam.position.set(e, g.Terrain.heightAt(e, n) + y, -n);
    cam.lookAt(te, g.Terrain.heightAt(te, tn) + ty, -tn);
    cam.updateMatrixWorld();
    g.Istanze?.update(cam);           // fase 4, blocco 7: le istanze per questa inquadratura (il ciclo del diorama non gira qui)
    r.render(g.scene, cam);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return hex(fnvBytes(px));
  });

  return { dati, rete, luoghi, scena, pixel };
});

imp.pagina = { elementi: stili.length, stili: (() => {
  let h = 0x811c9dc5;
  for (const s of stili) for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
})() };

const ok = report(logs);
await browser.close();

fs.writeFileSync(path.join(SHOTS, `impronta-${label}.json`), JSON.stringify(imp, null, 2));
fs.writeFileSync(path.join(SHOTS, `impronta-${label}-stili.txt`), stili.join('\n'));
console.log(JSON.stringify(imp, null, 2));

const refFile = path.join(SHOTS, `impronta-${ref}.json`);
if (label !== ref && fs.existsSync(refFile)) {
  const base = JSON.parse(fs.readFileSync(refFile, 'utf8'));
  const diff = [];
  const walk = (a, b, p) => {
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], p ? `${p}.${k}` : k);
    } else if (JSON.stringify(a) !== JSON.stringify(b)) diff.push(`${p}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
  };
  walk(base, imp, '');
  console.log(diff.length ? `\nDIVERSA da «${ref}» (${diff.length} voci):\n${diff.join('\n')}` : `\nIDENTICA a «${ref}».`);
  if (diff.length) process.exitCode = 1;
  const refStili = path.join(SHOTS, `impronta-${ref}-stili.txt`);
  if (fs.existsSync(refStili) && diff.some((d) => d.startsWith('pagina'))) {
    const a = fs.readFileSync(refStili, 'utf8').split('\n'), b = stili;
    const primo = a.findIndex((s, i) => s !== b[i]);
    if (primo >= 0) console.log(`primo stile diverso (elemento ${primo}):\n- ${a[primo]}\n+ ${b[primo]}`);
  }
}
if (!ok) process.exitCode = 1;
