/**
 * Fase 4, blocco 1: da dove vengono i triangoli. Apre il diorama con `?debug&fonti` (ogni triangolo dei riquadri ricorda il
 * metodo che l'ha disegnato, `src/fonti.js`) e, nelle stesse viste di prestazioni.mjs (`viste.mjs`), conta i triangoli
 * inquadrati divisi:
 *  - per fonte (il metodo: `Buildings.prism`, `Details.facciata`, `Tiles._terrain`…) e per categoria (terreno, vie, case del
 *    centro storico, edifici della città, luoghi, alberi, binari, mesh fuori dai riquadri);
 *  - per parte del riquadro: «vicino» (solo nel livello pieno), «comune» (in tutti e due i livelli: oggi le case del centro
 *    storico preparate con builderAt) e «lontano» (solo nel livello semplificato);
 *  - per distanza dalla camera (fasce 0–100, 100–200, 200–350, 350–560, oltre: primo vertice di ogni triangolo dei riquadri);
 *  - per riquadro (i più pesanti, col livello mostrato e la distanza dalla camera).
 * Conta come il renderer: una mesh entra se la sua sfera tocca il frustum, e di un riquadro si conta l'intervallo disegnato.
 * Come prestazioni.mjs si guarda il fotogramma con più triangoli in 3 s (il mezzo si muove); il totale del renderer in quel
 * fotogramma (`renderer`) serve da controllo. Il passaggio delle ombre non c'è. Senza `&fonti` il diorama non cambia (`npm run impronta` identica).
 *
 * Uso: node fonti.mjs [etichetta] [--solo pc|telefono] → tabelle in console e shots/fonti-<etichetta>.json
 */
import fs from 'fs';
import path from 'path';
import { open, report, SHOTS } from './common.mjs';
import { VIEWS, mettiVista } from './viste.mjs';

// Fase 4, blocco 4: questa prova rilegge le geometrie dei riquadri e delle celle, che il diorama libera dopo l'invio alla
// scheda video: con `&copie` le tiene.
process.env.GRAVINA_PARAMETRI = '&fonti&copie';
const args = process.argv.slice(2);
const solo = args.includes('--solo') ? args[args.indexOf('--solo') + 1] : null;
const label = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--solo') ?? 'misura';

/** Categoria di una fonte (il nome del metodo avvolto, o «mesh:<strato>» per le mesh fuori dai riquadri). */
const categoria = (f) =>
  f.startsWith('mesh:') ? 'mesh fuori dai riquadri'
  : f === 'Tiles._terrain' ? 'terreno'
  : /^(Tiles\._roads|World\.|Sottopassi\.|ScalinataMarconi\.)/.test(f) ? 'vie e opere'
  : /^(Tiles\._(building|castle|viaduct|wall|steps)|Villette\.)/.test(f) ? 'edifici della città'
  : f.startsWith('Buildings.') ? 'case del centro storico'
  : /^(Tiles\._trees|Scenery\.)/.test(f) ? 'alberi'
  : f === 'Tiles._rails' ? 'binari'
  : /^(Details|Meninni|Scacchi|Sportland|Capotenda)\./.test(f) ? 'luoghi'
  : 'altro';

/** Nella pagina: conta i triangoli inquadrati nella vista corrente. */
function conta() {
  const g = window.gravina, THREE = g.THREE, cam = g.camera, T = g.Tiles;
  cam.updateMatrixWorld();
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const perFonte = {}, perRiquadro = [], perDist = {}, DIST = [0, 100, 200, 350, 560];
  const add = (f, parte, n) => { if (n <= 0) return; const r = (perFonte[f] ??= { vicino: 0, comune: 0, lontano: 0, altro: 0, cella: 0 }); r[parte] += n; };
  const tiles = new Map(T.list.filter((t) => t.mesh).map((t) => [t.mesh, t]));
  const celle = new Map((g.Celle?.lista ?? []).map((c) => [c.mesh, c]));
  const visto = (o) => !o.frustumCulled || fr.intersectsObject(o);
  const p = cam.position, e = p.x, n = -p.z;
  g.scene.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry || !visto(o)) return;
    const geo = o.geometry, tutti = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    const t = tiles.get(o), cl = celle.get(o);
    if (cl) {   // fase 4, blocco 2: celle da 60 m, l'intervallo disegnato diviso per fonte
      const a = geo.drawRange.start / 3, b = a + Math.min(geo.drawRange.count / 3, tutti - a), runs = cl.fonti ?? [[0, '?']], P = geo.attributes.position;
      for (let k = 0; k < runs.length; k++) {
        const x0 = Math.max(runs[k][0], a), x1 = Math.min(k + 1 < runs.length ? runs[k + 1][0] : tutti, b);
        if (x1 <= x0) continue;
        add(runs[k][1], 'cella', x1 - x0);
        const h = (perDist[runs[k][1]] ??= DIST.map(() => 0));
        for (let q = x0; q < x1; q++) {
          const d = Math.hypot(P.getX(q * 3) - p.x, P.getY(q * 3) - p.y, P.getZ(q * 3) - p.z);
          let f = 0; while (f < DIST.length - 1 && d >= DIST[f + 1]) f++;
          h[f]++;
        }
      }
      return;
    }
    if (!t) {
      let top = o; while (top.parent && top.parent !== g.scene) top = top.parent;
      const nome = top.name || top.type, tris = Math.round(Math.min(tutti, geo.drawRange.count / 3) * (o.isInstancedMesh ? o.count : 1));
      add(`mesh:${nome}`, 'altro', tris);
      return;
    }
    const a = geo.drawRange.start / 3, b = a + Math.min(geo.drawRange.count / 3, tutti - a);
    const [s3, s5] = t.ranges.comuni, runs = t.fonti ?? [[0, '?']], P = geo.attributes.position;
    const parte = (x) => (x < s3 ? 'vicino' : x < s5 ? 'comune' : 'lontano');
    // spezza ogni sequenza della stessa fonte sui confini delle parti (s3, s5) e sull'intervallo disegnato [a, b)
    for (let k = 0; k < runs.length; k++) {
      const r0 = runs[k][0], r1 = k + 1 < runs.length ? runs[k + 1][0] : tutti;
      const cuts = [r0, s3, s5, r1].filter((x) => x >= r0 && x <= r1).sort((x, y) => x - y);
      for (let c = 0; c + 1 < cuts.length; c++) {
        const x0 = Math.max(cuts[c], a), x1 = Math.min(cuts[c + 1], b);
        if (x1 <= x0) continue;
        add(runs[k][1], parte(cuts[c]), x1 - x0);
        // distanza dalla camera del primo vertice di ogni triangolo, a fasce (DIST)
        const h = (perDist[runs[k][1]] ??= DIST.map(() => 0));
        for (let q = x0; q < x1; q++) {
          const d = Math.hypot(P.getX(q * 3) - p.x, P.getY(q * 3) - p.y, P.getZ(q * 3) - p.z);
          let f = 0; while (f < DIST.length - 1 && d >= DIST[f + 1]) f++;
          h[f]++;
        }
      }
    }
    const dx = Math.max(t.e0 - e, 0, e - t.e1), dn = Math.max(t.n0 - n, 0, n - t.n1);
    perRiquadro.push({ riquadro: `${t.i},${t.j}`, e: [t.e0, t.e1], n: [t.n0, t.n1], livello: t.far ? 'lontano' : 'pieno', distanza: Math.round(Math.hypot(dx, dn, p.y - t.y)), triangoli: b - a });
  });
  perRiquadro.sort((x, y) => y.triangoli - x.triangoli);
  return { perFonte, perRiquadro, perDist, fasce: DIST };
}

/** Nella pagina: tutti i triangoli dei riquadri costruiti, per fonte e parte (non solo quelli inquadrati). */
function scena() {
  const T = window.gravina.Tiles, perFonte = {};
  for (const t of T.list) {
    if (!t.mesh) continue;
    const tutti = t.mesh.geometry.attributes.position.count / 3, [s3, s5] = t.ranges.comuni, runs = t.fonti ?? [[0, '?']];
    for (let k = 0; k < runs.length; k++) {
      const r0 = runs[k][0], r1 = k + 1 < runs.length ? runs[k + 1][0] : tutti;
      const cuts = [r0, s3, s5, r1].filter((x) => x >= r0 && x <= r1).sort((x, y) => x - y);
      for (let c = 0; c + 1 < cuts.length; c++) {
        const parte = cuts[c] < s3 ? 'vicino' : cuts[c] < s5 ? 'comune' : 'lontano';
        const r = (perFonte[runs[k][1]] ??= { vicino: 0, comune: 0, lontano: 0, altro: 0, cella: 0 });
        r[parte] += cuts[c + 1] - cuts[c];
      }
    }
  }
  for (const c of window.gravina.Celle?.lista ?? []) {   // fase 4, blocco 2: le celle da 60 m
    const runs = c.fonti ?? [[0, '?']];
    for (let k = 0; k < runs.length; k++) {
      const r = (perFonte[runs[k][1]] ??= { vicino: 0, comune: 0, lontano: 0, altro: 0, cella: 0 });
      r.cella += (k + 1 < runs.length ? runs[k + 1][0] : c.n) - runs[k][0];
    }
  }
  return { perFonte, riquadri: T.list.filter((t) => t.mesh).length, celle: window.gravina.Celle?.lista.length ?? 0 };
}

/**
 * Fase 4, blocco 2: controllo della skyline. Nelle celle (che si spengono a 150–200 m) non deve finire niente dei monumenti:
 * nessuna fonte di chiese, campanili, cupole, Cattedrale, ponte, muraglioni, castello, torre dell'orologio, luoghi della
 * cultura, scuole, casini, Sportland; e nessun triangolo dentro le zone protette (CONFIG.celle.protette).
 */
function skyline() {
  const g = window.gravina, zone = g.CONFIG.celle?.protette ?? [], errori = [];
  const VIETATE = /cattedral|duomo|chies|facciata|campanil|cupol|bell|tower|torre|orologio|sanMichele|botromagno|ponte|bridge|muragl|walls|castle|castello|cultura|mastrogiacomo|centrone|teatroVida|finia|scuol|meninni|^Scacchi\.|casinoScacchi|sportland|domenicane|agostino|landmark|procedural/i;
  for (const c of g.Celle?.lista ?? []) {
    for (const [, f] of c.fonti ?? []) if (VIETATE.test(f)) errori.push(`cella ${c.i},${c.j}: fonte vietata ${f}`);
    const P = c.mesh.geometry.attributes.position;
    for (let q = 0; q < P.count; q += 3) {
      const e = P.getX(q), n = -P.getZ(q);
      const z = zone.find(([ce, cn, r]) => Math.hypot(e - ce, n - cn) < r);
      if (z) {
        const t = q / 3, f = (c.fonti ?? []).filter(([s]) => s <= t).pop()?.[1] ?? '?';
        errori.push(`cella ${c.i},${c.j}: triangolo di ${f} dentro la zona protetta ${z.join(',')} (${e.toFixed(0)}, ${n.toFixed(0)})`);
        break;
      }
    }
  }
  return { celle: g.Celle?.lista.length ?? 0, fonti: g.Celle ? !!g.Celle.lista.some((c) => c.fonti) || !g.Celle.lista.length : false, errori: [...new Set(errori)] };
}

const somma = (r) => r.vicino + r.comune + r.lontano + r.altro + (r.cella ?? 0);
function riassumi(perFonte) {
  const cat = {};
  for (const [f, r] of Object.entries(perFonte)) {
    const c = (cat[categoria(f)] ??= { vicino: 0, comune: 0, lontano: 0, altro: 0, cella: 0 });
    for (const k of Object.keys(r)) c[k] += r[k];
  }
  const ord = (o) => Object.fromEntries(Object.entries(o).sort((x, y) => somma(y[1]) - somma(x[1])));
  return { totale: Object.values(perFonte).reduce((t, r) => t + somma(r), 0), categorie: ord(cat), fonti: ord(perFonte) };
}

async function misura(profilo) {
  const { browser, page, logs } = await open(profilo === 'telefono' ? { mobile: true, dpr: 3, gpu: true } : { dpr: 2, gpu: true });
  const attivo = await page.evaluate(() => window.gravina.Tiles.list.some((t) => t.fonti));
  if (!attivo) throw new Error('il tracciatore delle fonti non è acceso: manca ?debug&fonti o src/fonti.js');
  await page.click('#btn-start');
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 }).catch(() => {});
  const tutto = await page.evaluate(scena);
  const sky = await page.evaluate(skyline);
  const viste = {};
  for (const [nome, view] of Object.entries(VIEWS)) {
    if (nome === 'accelerata' || nome === 'teletrasporto') continue;     // viste di movimento: qui contano quelle ferme
    await mettiVista(page, view);
    // Come prestazioni.mjs: dopo 1,5 s, il fotogramma con più triangoli in 3 s (il mezzo si muove); lì si contano le fonti.
    const r = await page.evaluate(async (contaSrc) => {
      const conta = new Function(`return (${contaSrc})`)(), info = window.gravina.renderer.info.render;
      await new Promise((res) => setTimeout(res, 1500));
      let best = -1, out = null;
      const t0 = performance.now();
      while (performance.now() - t0 < 3000) {
        await new Promise((res) => requestAnimationFrame(res));
        if (info.triangles > best) { best = info.triangles; out = conta(); }
      }
      return { ...out, renderer: best };
    }, conta.toString());
    const dist = {};
    for (const [f, h] of Object.entries(r.perDist)) { const c = (dist[categoria(f)] ??= h.map(() => 0)); h.forEach((x, i) => { c[i] += x; }); }
    dist['di cui prospetti'] = r.perDist['Details.prospetti'] ?? r.fasce.map(() => 0);
    viste[nome] = { ...riassumi(r.perFonte), renderer: r.renderer, fasce: r.fasce, distanze: dist, riquadri: r.perRiquadro.slice(0, 12) };
  }
  const ok = report(logs);
  await browser.close();
  return { profilo, scena: { ...riassumi(tutto.perFonte), riquadri: tutto.riquadri, celle: tutto.celle }, skyline: sky, viste, ok: ok && !sky.errori.length };
}

const k = (x) => `${Math.round(x / 1000)}k`.padStart(5);
const out = { label, date: new Date().toISOString(), profili: [] };
for (const p of ['pc', 'telefono']) if (!solo || solo === p) out.profili.push(await misura(p));

for (const p of out.profili) {
  console.log(`\n[${p.profilo}] tutti i riquadri: ${k(p.scena.totale)} triangoli (${p.scena.riquadri} riquadri), colonne vicino/comune/lontano/celle`);
  for (const [c, r] of Object.entries(p.scena.categorie)) console.log(`  ${c.padEnd(26)} ${k(somma(r))}  (${k(r.vicino)} ${k(r.comune)} ${k(r.lontano)} ${k(r.cella ?? 0)})`);
  console.log(p.skyline.errori.length ? `  SKYLINE: ${p.skyline.errori.length} errori\n    ${p.skyline.errori.slice(0, 20).join('\n    ')}` : `  skyline: nelle ${p.skyline.celle} celle nessun monumento e nessuna zona protetta`);
  for (const [v, r] of Object.entries(p.viste)) {
    console.log(`\n  ${v}: ${k(r.totale)} inquadrati (renderer ${k(r.renderer).trim()})`);
    for (const [c, x] of Object.entries(r.categorie)) console.log(`    ${c.padEnd(26)} ${k(somma(x))}  (${k(x.vicino)} ${k(x.comune)} ${k(x.lontano)} ${k(x.altro)} ${k(x.cella ?? 0)})`);
    console.log(`    fonti: ${Object.entries(r.fonti).slice(0, 10).map(([f, x]) => `${f} ${k(somma(x)).trim()}`).join(', ')}`);
    console.log(`    distanze (${r.fasce.join('/')} m): ${Object.entries(r.distanze).map(([c, h]) => `${c} ${h.map((x) => k(x).trim()).join('/')}`).join(' · ')}`);
    console.log(`    riquadri: ${r.riquadri.slice(0, 6).map((t) => `${t.riquadro} ${t.livello} ${t.distanza} m ${k(t.triangoli).trim()}`).join(' · ')}`);
  }
}
fs.writeFileSync(path.join(SHOTS, `fonti-${label}.json`), JSON.stringify(out, null, 2));
process.exit(out.profili.every((p) => p.ok) ? 0 : 1);
