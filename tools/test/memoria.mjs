/**
 * Fase 4, blocco 4: dove sta la memoria JavaScript. Come fonti.mjs per i triangoli: apre il diorama con la GPU vera (profili
 * «pc» e «telefono» di prestazioni.mjs), aspetta la città completa, passa per le viste di `viste.mjs` (così le geometrie che
 * quelle viste inquadrano arrivano alla scheda video) e, dopo la pulizia della memoria (garbage collection via CDP), conta:
 *  - il totale della memoria JavaScript (`performance.memory.usedJSHeapSize`, che comprende gli ArrayBuffer) e la sola
 *    parte di V8 senza i buffer (`Runtime.getHeapUsage`);
 *  - le geometrie dei riquadri (per attributo) e delle celle da 60 m, divise fra copie ancora in memoria e copie già
 *    liberate dopo l'invio alla scheda (blocco 4, `Tiles.rilascia`): queste pesano solo sulla scheda video;
 *  - le altre mesh della scena, per strato;
 *  - il resto per oggetto (cache dei riquadri, Terrain, Buildings, Details, GEO…): stima di oggetti e array (24 + 8 byte
 *    per chiave, 32 + 8 per elemento), i buffer contati per intero e una volta sola.
 * I valori in MB sono stime per voce; il totale è quello del browser.
 *
 * Uso: node memoria.mjs [etichetta] [--solo pc|telefono] [--subito] → tabella in console e shots/memoria-<etichetta>.json
 *      (--subito: misura a città completa, senza passare per le viste)
 */
import fs from 'fs';
import path from 'path';
import { open, report, SHOTS } from './common.mjs';
import { VIEWS, mettiVista } from './viste.mjs';

const args = process.argv.slice(2);
const solo = args.includes('--solo') ? args[args.indexOf('--solo') + 1] : null;
const subito = args.includes('--subito');
const label = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--solo') ?? 'misura';
const MB = 1048576;

/** Nella pagina: stima della memoria per voce. */
function conta() {
  const g = window.gravina, seen = new Set(), bufs = new Set(), conti = {};
  const add = (k, v) => { conti[k] = (conti[k] ?? 0) + v; };
  // byte per elemento degli attributi liberati (l'array non c'è più): position e aInfo Float32, color Uint16, normal Int8
  const BPE = { position: 4, aInfo: 4, color: 2, normal: 1 };
  const geometria = (geo, k, perNome = false) => {
    if (!geo || seen.has(geo)) return;
    seen.add(geo);
    const attrs = Object.entries(geo.attributes);
    if (geo.index) attrs.push(['index', geo.index]);
    for (const [nome, a] of attrs) {
      const kk = perNome ? `${k}.${nome}` : k;
      if (a.array) { if (!bufs.has(a.array.buffer)) { bufs.add(a.array.buffer); add(`${kk} (copia in memoria)`, a.array.buffer.byteLength); } }
      else add(`${kk} (solo sulla scheda)`, a.count * a.itemSize * (BPE[nome] ?? 4));
    }
  };
  const walk = (root, k) => {
    const stack = [root];
    while (stack.length) {
      const o = stack.pop();
      if (typeof o === 'string') { add(k, o.length + 16); continue; }
      if (!o || typeof o !== 'object' || seen.has(o)) continue;
      seen.add(o);
      if (ArrayBuffer.isView(o)) { if (!bufs.has(o.buffer)) { bufs.add(o.buffer); add(k, o.buffer.byteLength); } continue; }
      if (o instanceof ArrayBuffer) { if (!bufs.has(o)) { bufs.add(o); add(k, o.byteLength); } continue; }
      if (o instanceof Node || o instanceof Window || o instanceof WebGLRenderingContext || o instanceof WebGL2RenderingContext
        || o instanceof AudioNode || o instanceof BaseAudioContext || o.isScene || o.isWebGLRenderer) continue;
      if (o.isBufferGeometry) { geometria(o, `${k} (geometrie)`); continue; }
      if (Array.isArray(o)) { add(k, 32 + 8 * o.length); for (const x of o) if (x && (typeof x === 'object' || typeof x === 'string')) stack.push(x); continue; }
      if (o instanceof Map || o instanceof Set) { add(k, 64 + 40 * o.size); for (const x of o) if (x && typeof x === 'object') stack.push(x); continue; }
      let keys; try { keys = Object.keys(o); } catch { continue; }
      add(k, 24 + 8 * keys.length);
      for (const key of keys) { let x; try { x = o[key]; } catch { continue; } if (x && (typeof x === 'object' || typeof x === 'string')) stack.push(x); }
    }
  };
  const T = g.Tiles, tri = { vicino: 0, comune: 0, lontano: 0, molto: 0 };
  for (const t of T.list) {
    if (!t.mesh) continue;
    geometria(t.mesh.geometry, 'riquadri', true);
    seen.add(t.mesh);
    const [, n1] = t.lod.near, [f0, f1] = t.lod.far;
    tri.vicino += f0; tri.comune += n1 - f0; tri.lontano += f1 - n1; tri.molto += t.lod.molto ? t.lod.molto[1] - f1 : 0;   // blocco 8
  }
  for (const c of g.Celle.lista) { geometria(c.mesh.geometry, 'celle'); seen.add(c.mesh); }
  for (const child of g.scene.children) {
    child.traverse((o) => {
      if (o.geometry) geometria(o.geometry, `scena: ${child.name || child.type}`);
      if (o.isInstancedMesh && !bufs.has(o.instanceMatrix.array.buffer)) { bufs.add(o.instanceMatrix.array.buffer); add(`scena: ${child.name || child.type}`, o.instanceMatrix.array.byteLength); }
    });
  }
  walk(T.list, 'riquadri: cache negli oggetti riquadro');
  for (const n of ['Celle', 'Terrain', 'Relief', 'Guida', 'Ravine', 'Buildings', 'Details', 'Scenery', 'network', 'GEO', 'DATA', 'Tiles',
    'Botromagno', 'Sottopassi', 'Balconi', 'Forest', 'Querceto', 'Volo', 'landmarks', 'MeshFit', 'Raddrizza', 'pauseMap', 'driver', 'walk', 'flight', 'heli']) if (g[n]) walk(g[n], n);
  walk(g, 'altro');
  const voci = Object.fromEntries(Object.entries(conti).map(([k, v]) => [k, +(v / 1048576).toFixed(1)]).sort((a, b) => b[1] - a[1]));
  const m = g.renderer.info.memory;
  return { voci, triangoliRiquadri: tri, riquadri: T.list.filter((t) => t.mesh).length, celle: g.Celle.lista.length, celleSullaScheda: g.Celle.lista.filter((c) => !c.mesh.geometry.attributes.position.array).length, scheda: { geometrie: m.geometries, texture: m.textures } };
}

async function measure(profile) {
  const { browser, page, logs } = await open(profile === 'telefono' ? { mobile: true, dpr: 3, gpu: true } : { dpr: 2, gpu: true });
  const cdp = await page.context().newCDPSession(page);
  const pulisci = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(300);
    const v8 = (await cdp.send('Runtime.getHeapUsage')).usedSize;
    return { totaleMb: await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576)), v8Mb: Math.round(v8 / MB) };
  };
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 });
  const senzaPulizia = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
  const completo = await pulisci();
  if (!subito) {
    await page.click('#btn-start');
    for (const [name, view] of Object.entries(VIEWS)) {
      if (profile === 'telefono' && name === 'accelerata') continue;
      await mettiVista(page, profile === 'telefono' && view?.boost ? { ...view, boost: false } : view);
      await page.waitForTimeout(1500);
    }
  }
  const finale = await pulisci();
  const r = await page.evaluate(conta);
  const ok = report(logs);
  await browser.close();
  return { profile, senzaPuliziaMb: senzaPulizia, completo, finale, ...r, ok };
}

const out = { label, date: new Date().toISOString(), subito, profiles: [] };
for (const p of ['pc', 'telefono']) if (!solo || solo === p) out.profiles.push(await measure(p));
console.log(`\nMemoria · ${label}${subito ? ' (a città completa, senza viste)' : ' (dopo le viste)'}`);
for (const p of out.profiles) {
  console.log(`\n[${p.profile}] a città completa: ${p.senzaPuliziaMb} MB senza pulizia, ${p.completo.totaleMb} MB dopo (V8 senza buffer ${p.completo.v8Mb})`);
  console.log(`  alla fine: ${p.finale.totaleMb} MB (V8 senza buffer ${p.finale.v8Mb}) · riquadri ${p.riquadri}, celle ${p.celle} (${p.celleSullaScheda} solo sulla scheda) · geometrie sulla scheda ${p.scheda.geometrie}`);
  for (const [k, v] of Object.entries(p.voci)) if (v >= 0.5) console.log(`  ${k.padEnd(52)} ${String(v).padStart(6)} MB`);
}
fs.writeFileSync(path.join(SHOTS, `memoria-${label}.json`), JSON.stringify(out, null, 2));
process.exit(out.profiles.every((p) => p.ok) ? 0 : 1);
