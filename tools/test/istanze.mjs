/**
 * Fase 4, blocco 7: le istanze (`InstancedMesh`). Tre modi:
 *
 *   node istanze.mjs conta <etichetta> [--solo pc|telefono]
 *       → per ogni profilo (GPU vera) e per le viste di `viste.mjs`: draw call e triangoli del fotogramma, istanze disegnate di
 *         ogni InstancedMesh, e per la scena intera le istanze (capienza), i byte delle istanze sulla scheda e i triangoli di
 *         alberi, ulivi e balconi delle villette rimasti nei riquadri e nelle celle. Tabelle in console e shots/istanze-<etichetta>.json
 *   node istanze.mjs scatta <etichetta>
 *       → shots/istanze/<etichetta>-<vista>.png: viste dove si vedono balconi delle villette, alberi e ulivi, vicine e lontane
 *   node istanze.mjs confronta <prima> <dopo>
 *       → shots/istanze/diff-<vista>.png (prima | dopo | differenze in rosso) e la quota e il numero di pixel cambiati
 *         (soglia: somma delle differenze RGB > 24, come skyline.mjs)
 *
 * Senza la GPU vera (scatti) il diorama gira su SwiftShader: lento ma deterministico, come per `impronta`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, open, report, SHOTS } from './common.mjs';
import { VIEWS, mettiVista } from './viste.mjs';

const DIR = path.join(SHOTS, 'istanze');
fs.mkdirSync(DIR, { recursive: true });
const args = process.argv.slice(2);
const solo = args.includes('--solo') ? args[args.indexOf('--solo') + 1] : null;
const [modo, a = 'prima', b = 'dopo'] = args.filter((x, i) => !x.startsWith('--') && args[i - 1] !== '--solo');

// Viste degli scatti: villette vicine (balconi entro 200 m), ulivi e alberi vicini e lontani, città e centro per controllo.
const SCATTI = [
  ['villette', { vista: 'villette' }],
  ['salsa', { vista: 'salsa' }],
  ['meninni', { vista: 'meninni' }],
  ['centro', { vista: 'centro' }],
  ['villette-alto', { e: 600, n: -560, y: 't35', guarda: [700, -440, 't5'] }],
  ['villette-basso', { e: 660, n: -500, y: 't6', guarda: [720, -430, 't6'] }],
  ['ulivi', { e: 880, n: -780, y: 't18', guarda: [990, -880, 't0'] }],
  ['parco', { e: 300, n: 420, y: 't30', guarda: [420, 520, 't0'] }],
  ['panoramica', { vista: 'panoramica' }],
  ['alta', { vista: 'alta' }],
  ['mongolfiera', { vista: 'mongolfiera' }],
];

/** Nella pagina: istanze disegnate per InstancedMesh e triangoli dei gruppi ancora fusi (con `&fonti`). */
function leggi() {
  const g = window.gravina, out = { mesh: {}, bytes: 0 };
  g.scene.traverse((o) => {
    if (!o.isInstancedMesh) return;
    const k = o.name || '(senza nome)', r = (out.mesh[k] ??= { disegnate: 0, capienza: 0, visibili: 0 });
    r.disegnate += o.visible ? o.count : 0;
    r.capienza += o.instanceMatrix.count;
    let by = o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength ?? 0);
    for (const at of Object.values(o.geometry.attributes)) if (at.isInstancedBufferAttribute && at !== o.instanceMatrix) by += at.array.byteLength;
    out.bytes += by;
  });
  return out;
}

if (modo === 'conta') {
  const profili = [['pc', { gpu: true, dpr: 2 }], ['telefono', { gpu: true, mobile: true, dpr: 3 }]].filter(([p]) => !solo || p === solo);
  const res = { label: a, date: new Date().toISOString(), profili: [] };
  for (const [profilo, opts] of profili) {
    const { browser, page, logs } = await open(opts);
    await page.click('#btn-start');
    await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 300000 });
    const scena = await page.evaluate(leggi);
    const viste = {};
    for (const [nome, v] of Object.entries(VIEWS)) {
      if (nome === 'accelerata' || nome === 'partenza' || nome === 'teletrasporto') continue;
      await mettiVista(page, v);
      await page.waitForTimeout(600);
      viste[nome] = await page.evaluate(async (leggiTxt) => {
        const leggi = new Function(`return (${leggiTxt})`)();
        const info = window.gravina.renderer.info.render;
        let calls = 0, tri = 0;
        for (let k = 0; k < 30; k++) {
          await new Promise((r) => requestAnimationFrame(r));
          calls = Math.max(calls, info.calls); tri = Math.max(tri, info.triangles);
        }
        const l = leggi();
        return { draw: calls, triangoli: tri, istanze: Object.fromEntries(Object.entries(l.mesh).map(([k, r]) => [k, r.disegnate])) };
      }, leggi.toString());
    }
    report(logs);
    await browser.close();
    res.profili.push({ profilo, scena, viste });
    console.log(`\n== ${profilo}: istanze sulla scheda ${(scena.bytes / 1048576).toFixed(2)} MB`);
    for (const [k, r] of Object.entries(scena.mesh)) console.log(`   ${k.padEnd(22)} capienza ${String(r.capienza).padStart(6)}`);
    for (const [k, v] of Object.entries(viste)) {
      const ist = Object.entries(v.istanze).filter(([n]) => /^ist-/.test(n)).map(([n, c]) => `${n.slice(4)} ${c}`).join(' · ');
      console.log(`   ${k.padEnd(14)} draw ${String(v.draw).padStart(3)}  triangoli ${String(Math.round(v.triangoli / 1000)).padStart(4)}k  ${ist}`);
    }
  }
  fs.writeFileSync(path.join(SHOTS, `istanze-${a}.json`), JSON.stringify(res, null, 1));
} else if (modo === 'scatta') {
  const { browser, page, logs } = await apriPerScatti({ w: 1280, h: 720 });
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 300000 });
  for (const [nome, v] of SCATTI) {
    if (v.vista) {
      await mettiVista(page, VIEWS[v.vista]);
      await page.evaluate(() => window.gravina.advance(0.1));
    } else await inquadra(page, v);
    await page.waitForTimeout(900);              // celle, riquadri e istanze al livello giusto, poi lo scatto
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
      const S = document.createElement('canvas');
      S.width = W * 1.5; S.height = H / 2;
      const sx = S.getContext('2d');
      sx.drawImage(ia, 0, 0, W / 2, H / 2);
      sx.drawImage(ib, W / 2, 0, W / 2, H / 2);
      cx.putImageData(out, 0, 0);
      sx.drawImage(cv, W, 0, W / 2, H / 2);
      return { n, quota: n / (W * H), png: S.toDataURL('image/png').split(',')[1] };
    }, [url(fa), url(fb)]);
    fs.writeFileSync(path.join(DIR, `diff-${nome}.png`), Buffer.from(r.png, 'base64'));
    righe.push(`${nome.padEnd(16)} ${String(r.n).padStart(7)} pixel  ${(r.quota * 100).toFixed(3).padStart(7)} %`);
  }
  await browser.close();
  const testo = righe.join('\n');
  fs.writeFileSync(path.join(DIR, `diff-${a}-${b}.txt`), `${testo}\n`);
  console.log(testo);
} else {
  console.log('uso: node istanze.mjs conta <etichetta> [--solo pc|telefono] | scatta <etichetta> | confronta <prima> <dopo>');
}
