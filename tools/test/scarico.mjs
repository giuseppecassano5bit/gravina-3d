/**
 * Zolle in streaming: memoria e geometrie sulla scheda lungo il giro centro → Bosco → P.I.P. → centro, ripetuto.
 * Gira anche su una copia senza scarico (GRAVINA_ROOT=…), per il confronto prima/dopo.
 *
 * Prima del giro, sul codice con lo scarico: ricostruzione identica di tutti i riquadri liberi.
 *
 * Uso: node scarico.mjs [etichetta] [--solo pc|telefono] [--giri N] [--solo-giro] → tabella in console e shots/scarico-<etichetta>.json
 *
 * A ogni tappa: riquadri montati, geometrie e texture di renderer.info.memory, MB di geometrie di riquadri e celle (quello
 * che sta, o starà, sulla scheda) e memoria JavaScript dopo la pulizia. Dal secondo giro in poi i numeri di ogni tappa
 * devono ripetersi: se crescono, qualcosa non viene liberato.
 */
import fs from 'node:fs';
import path from 'node:path';
import { open, report, SHOTS } from './common.mjs';
import { mettiVista } from './viste.mjs';

const args = process.argv.slice(2);
const opzione = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const solo = opzione('--solo', null), giri = +opzione('--giri', 4);
const label = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? 'misura';
const TAPPE = [
  ['centro', [40, -12], [1, 0]],
  ['bosco', [200, -2000], [0, -1]],
  ['pip', [2400, 750], [1, 0]],
  ['centro (ritorno)', [40, -12], [1, 0]],
];

/** Nella pagina: aspetta che i riquadri e le celle smettano di cambiare (costruzione e invio alla scheda). */
async function assesta(page) {
  let prima = '', uguali = 0;
  for (let k = 0; k < 120 && uguali < 4; k++) {
    await page.waitForTimeout(500);
    const ora = await page.evaluate(() => {
      const g = window.gravina, m = g.renderer.info.memory;
      return `${g.Tiles.list.filter((t) => t.mesh).length}|${m.geometries}|${g.Celle.daInviare.length}`;
    });
    uguali = ora === prima ? uguali + 1 : 0;
    prima = ora;
  }
}

/** Nella pagina: conteggi della scheda e MB di riquadri e celle. */
const conta = () => {
  const g = window.gravina, B = { position: 4, color: 2, normal: 1, aInfo: 4 };
  const mb = (m) => Object.entries(m.geometry.attributes).reduce((s, [k, a]) => s + a.count * a.itemSize * (B[k] ?? 4), 0) / 1048576;
  const R = g.Tiles.list.filter((t) => t.mesh), m = g.renderer.info.memory;
  const riquadriMb = R.reduce((s, t) => s + mb(t.mesh), 0), celleMb = g.Celle.lista.reduce((s, c) => s + mb(c.mesh), 0);
  return { riquadri: R.length, geometrie: m.geometries, texture: m.textures, riquadriMb: +riquadriMb.toFixed(1), celleMb: +celleMb.toFixed(1), gpuMb: +(riquadriMb + celleMb).toFixed(1) };
};

/**
 * Ricostruzione identica: con `&copie`, tutti i riquadri liberi scaricati e rifatti devono avere gli stessi byte, e niente
 * deve raddoppiare (istanze, celle, strati).
 */
async function identita() {
  const prima = process.env.GRAVINA_PARAMETRI;
  process.env.GRAVINA_PARAMETRI = `${prima ?? ''}&copie`;
  const { browser, page, logs } = await open();
  if (prima === undefined) delete process.env.GRAVINA_PARAMETRI; else process.env.GRAVINA_PARAMETRI = prima;
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 300000 });
  const r = await page.evaluate(() => {
    const g = window.gravina, T = g.Tiles;
    if (!T.scarica) return null;
    const fnv = (u8, h) => { for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
    const impronta = (t) => {
      let h = 0x811c9dc5;
      for (const n of Object.keys(t.mesh.geometry.attributes).sort()) { const a = t.mesh.geometry.attributes[n].array; h = fnv(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), h); }
      return `${h}|${JSON.stringify(t.ranges)}|${JSON.stringify(t.lod)}`;
    };
    const stato = () => ({
      istanze: g.Istanze.insiemi.map((I) => `${I.nome}:${I.gruppi.length}:${I.parti.map((p) => p.s.n).join('+')}`).join(' '),
      celle: g.Celle.lista.length, strati: JSON.stringify(T.stats),
    });
    const liberi = T.list.filter((t) => !t.fisso);
    const a = liberi.map(impronta), s0 = stato();
    let scaricati = 0;
    for (const t of T.list) if (T.scarica(t)) scaricati++;
    const rimasti = T.list.filter((t) => t.mesh).length;
    g.buildAll();
    const b = liberi.map(impronta), s1 = stato();
    const diversi = liberi.map((t, k) => (a[k] === b[k] ? null : `${t.i},${t.j} [${a[k]} → ${b[k]}]`)).filter(Boolean);
    return { riquadri: T.list.length, fissi: T.list.length - liberi.length, scaricati, rimasti, diversi, stato0: s0, stato1: s1 };
  });
  const ok = report(logs);
  await browser.close();
  return r && { ...r, ok: ok && !r.diversi.length && JSON.stringify(r.stato0) === JSON.stringify(r.stato1) };
}

async function misura(profile) {
  const { browser, page, logs } = await open(profile === 'telefono' ? { mobile: true, dpr: 3, gpu: true } : { dpr: 2, gpu: true });
  const cdp = await page.context().newCDPSession(page);
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 });
  await page.click('#btn-start');
  const righe = [];
  for (let giro = 1; giro <= giri; giro++) {
    for (const [nome, at, heading] of TAPPE) {
      await mettiVista(page, { at, heading, pause: true });
      await assesta(page);
      await cdp.send('HeapProfiler.collectGarbage');
      await page.waitForTimeout(300);
      const r = await page.evaluate(conta);
      r.jsMb = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
      righe.push({ giro, tappa: nome, ...r });
    }
  }
  const ok = report(logs);
  await browser.close();
  return { profile, righe, ok };
}

const out = { label, date: new Date().toISOString(), profiles: [] };
if (!args.includes('--solo-giro')) {
  const r = await identita();
  if (r) {
    out.identita = r;
    console.log(`\n[ricostruzione] ${r.riquadri} riquadri, ${r.fissi} fissi, ${r.scaricati} scaricati e rifatti · diversi: ${r.diversi.length ? r.diversi.join(' ') : 'nessuno'}`);
    console.log(`  istanze, celle e conteggi ${JSON.stringify(r.stato0) === JSON.stringify(r.stato1) ? 'invariati' : `CAMBIATI: ${JSON.stringify(r.stato0)} → ${JSON.stringify(r.stato1)}`}`);
  }
}
for (const p of ['pc', 'telefono']) if (!solo || solo === p) out.profiles.push(await misura(p));
for (const p of out.profiles) {
  console.log(`\n[${p.profile}] giro  tappa              riquadri  geometrie  texture  riquadri MB  celle MB  GPU MB  JS MB`);
  for (const r of p.righe) {
    console.log(`  ${String(r.giro).padStart(4)}  ${r.tappa.padEnd(17)} ${String(r.riquadri).padStart(8)} ${String(r.geometrie).padStart(10)} ${String(r.texture).padStart(8)} ${String(r.riquadriMb).padStart(12)} ${String(r.celleMb).padStart(9)} ${String(r.gpuMb).padStart(7)} ${String(r.jsMb).padStart(6)}`);
  }
}
fs.writeFileSync(path.join(SHOTS, `scarico-${label}.json`), JSON.stringify(out, null, 2));
process.exit(out.profiles.every((p) => p.ok) && (out.identita?.ok ?? true) ? 0 : 1);
