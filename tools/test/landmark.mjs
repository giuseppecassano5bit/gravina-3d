/**
 * Landmark .glb (fase 3, blocco E): per ogni monumento del registro dice i triangoli del procedurale e del .glb, se il .glb è
 * montato (o perché resta il procedurale) e confronta i colori per vertice dei due. Con --scatti fa le stesse viste del
 * monumento col procedurale (?senza-glb) e col .glb, affiancate in shots/landmark-<id>.png.
 *
 * Uso: node landmark.mjs [--scatti] [--giorno]
 * Esce con 1 se un .glb del registro non è montato o supera il procedurale in triangoli.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';

const scatti = process.argv.includes('--scatti'), giorno = process.argv.includes('--giorno');

/** Triangoli, colori distinti e centro di ogni procedurale e del suo .glb, e stato dei .glb. */
async function misura(page) {
  await page.waitForFunction(() => Object.values(window.gravina.Landmark.stato).every((s) => s !== 'attesa'), null, { timeout: 60000 });
  return page.evaluate(() => {
    const { Details, Landmark, scene } = window.gravina;
    // landmark-3: il procedurale può essere un gruppo (il Purgatorio): i colori di tutte le sue mesh
    const colori = (obj) => {
      const set = new Set();
      obj.traverse((o) => {
        const c = o.isMesh && o.geometry.attributes.color;
        if (c) for (let i = 0; i < c.count; i++) set.add([c.getX(i), c.getY(i), c.getZ(i)].map((v) => Math.round(v * 255)).join(','));
      });
      return [...set].sort();
    };
    return Details.procedurali.map((p) => {
      const glb = scene.getObjectByName(`${p.id}-glb`);
      let tri = 0, col = [];
      glb?.traverse((o) => { if (o.isMesh) tri += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
      if (glb) col = colori(glb);
      const e = p.matrice.elements;
      return { id: p.id, stato: Landmark.stato[p.id] ?? 'non nel registro', procedurale: p.triangoli, coloriProcedurale: colori(p.mesh),
        glb: glb ? tri : null, coloriGlb: col, centro: [e[12], e[13], e[14]], inScena: !!p.mesh.parent };
    });
  });
}

// landmark-3: colori dei pezzi che il .glb aggiunge di proposito (la campana di bronzo nella cella aperta del campaniletto)
const NUOVI = { purgatorio: ['65,37,11'] };

// i colori del procedurale si leggono anche dopo la sostituzione: dispose() libera la GPU, gli array restano
const { browser, page, logs } = await apriPerScatti({ w: 1100, h: 800 });
const righe = await misura(page);
let ok = true;
for (const r of righe) {
  // pochi colori (la fontana): gli stessi nei due (±2/255); molti (il ponte, con la variazione per faccia): ogni colore del .glb
  // vicino (±3/255) a uno del procedurale
  const vicino = (a, b, t) => a.split(',').every((v, i) => Math.abs(v - b.split(',')[i]) <= t);
  const nuovi = NUOVI[r.id] ?? [];
  const coloriUguali = r.coloriGlb.length > 0 && (r.coloriProcedurale?.length > 16
    ? r.coloriGlb.every((g) => nuovi.includes(g) || r.coloriProcedurale.some((c) => vicino(g, c, 3)))
    : r.coloriProcedurale?.every((c) => r.coloriGlb.some((g) => vicino(g, c, 2))));
  console.log(`${r.id}: ${r.stato} · triangoli procedurale ${r.procedurale}, .glb ${r.glb ?? '—'} · procedurale in scena: ${r.inScena ? 'sì' : 'no'}`);
  const elenco = (c) => (c.length > 16 ? `${c.slice(0, 8).join(' ')} …` : c.join(' '));
  if (r.coloriProcedurale) console.log(`  colori procedurale ${r.coloriProcedurale.length}: ${elenco(r.coloriProcedurale)}\n  colori .glb ${r.coloriGlb.length}: ${elenco(r.coloriGlb)}\n  colori: ${coloriUguali ? 'come il procedurale' : 'DIVERSI'}`);
  if (!coloriUguali && r.coloriProcedurale?.length > 16) console.log(`  colori del .glb senza un vicino nel procedurale: ${r.coloriGlb.filter((g) => !nuovi.includes(g) && !r.coloriProcedurale.some((c) => vicino(g, c, 3))).join(' ')}`);
  if (r.stato !== 'glb' || r.glb > r.procedurale || r.inScena || !coloriUguali) ok = false;
}
const sano = report(logs);
await browser.close();

if (scatti) {
  for (const r of righe) {
    const [x, y, z] = r.centro, e = x, n = -z;
    const viste = [
      { nome: 'sud-est', pos: [e + 7, n - 7, y + 4.5] }, { nome: 'nord-ovest', pos: [e - 7, n + 7, y + 4.5] },
      { nome: 'vicino', pos: [e + 3.2, n - 3.6, y + 1.7] },
    ];
    const file = {};
    for (const variante of ['procedurale', 'glb']) {
      const { browser: b, page: p } = await apriPerScatti({ w: 900, h: 700, gpu: true, init: variante === 'procedurale' ? () => history.replaceState(null, '', `${location.pathname}?debug&senza-glb`) : undefined });
      if (variante === 'glb') await p.waitForFunction(() => window.gravina.Landmark.stato[Object.keys(window.gravina.Landmark.REGISTRO)[0]] !== 'attesa', null, { timeout: 60000 });
      if (giorno) await luceGiorno(p);
      for (const v of viste) {
        await inquadra(p, { e: v.pos[0], n: v.pos[1], y: v.pos[2], guarda: [e, n, y + 1.8], fov: 50 });
        await p.waitForTimeout(400);
        const f = path.join(SHOTS, `landmark-${r.id}-${variante}-${v.nome}.png`);
        await p.screenshot({ path: f });
        (file[v.nome] ??= {})[variante] = f;
      }
      await b.close();
    }
    // foglio: per ogni vista, procedurale a sinistra e .glb a destra
    const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1800, height: 700 * viste.length + 40 * viste.length } });
    const img = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
    await p.setContent(`<body style="margin:0;background:#111;color:#eee;font:16px sans-serif">${viste.map((v) => `<div style="padding:10px">${v.nome}: procedurale (sinistra) · .glb (destra)</div><div style="display:flex"><img src="${img(file[v.nome].procedurale)}" width=900><img src="${img(file[v.nome].glb)}" width=900></div>`).join('')}</body>`);
    const foglio = path.join(SHOTS, `landmark-${r.id}.png`);
    await p.screenshot({ path: foglio, fullPage: true });
    await b.close();
    console.log(`scatti: ${foglio}`);
  }
}
process.exit(ok && sano ? 0 : 1);
