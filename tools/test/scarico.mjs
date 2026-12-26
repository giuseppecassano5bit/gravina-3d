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
import { mettiVista, VIEWS } from './viste.mjs';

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
      // bosco-reale: le istanze del bosco fitto se ne vanno col riquadro: rifatte, devono essere le stesse una per una
      bosco: T.list.filter((t) => t.bosco).map((t) => `${t.i},${t.j}:${t.bosco.alberi.length}:${t.bosco.gruppi.reduce((h, x) => x.s.reduce((k, q) => fnv(new Uint8Array(q.A.buffer), fnv(new Uint8Array(q.M.buffer), k)), h), 0x811c9dc5)}`).join(' '),
      querceto: T.list.filter((t) => t.querceto).map((t) => `${t.i},${t.j}:${t.querceto.reduce((n, x) => n + x.n, 0)}:${t.querceto.reduce((h, x) => fnv(x.T, fnv(new Uint8Array(x.P.buffer), h)), 0x811c9dc5)}`).join(' '),
      celle: g.Celle.lista.length, strati: JSON.stringify(T.stats),
    });
    const liberi = T.list.filter((t) => !t.fisso);
    const a = liberi.map(impronta), s0 = stato();
    let scaricati = 0;
    for (const t of T.list) if (T.scarica(t)) scaricati++;
    const rimasti = T.list.filter((t) => t.mesh).length;
    // zero residui: a riquadri scaricati restano solo le istanze del bosco dei riquadri fissi
    const B = g.Forest.insieme, vivi = T.list.filter((t) => t.bosco), residui = { riquadri: vivi.filter((t) => !t.mesh).length,
      gruppi: B.gruppi.length - vivi.reduce((n, t) => n + t.bosco.gruppi.length, 0), querceto: (g.Querceto?.gruppi.length ?? 0) - T.list.reduce((n, t) => n + (t.querceto?.length ?? 0), 0), alberi: [...g.Forest.grid.values()].flat().length - vivi.reduce((n, t) => n + t.bosco.alberi.length, 0),
      buffer: B.gruppi.length ? 0 : B.parti.filter((p) => p.mesh).length, gruppiFissi: B.gruppi.length };
    g.buildAll();
    const b = liberi.map(impronta), s1 = stato();
    const diversi = liberi.map((t, k) => (a[k] === b[k] ? null : `${t.i},${t.j} [${a[k]} → ${b[k]}]`)).filter(Boolean);
    return { riquadri: T.list.length, fissi: T.list.length - liberi.length, scaricati, rimasti, residui, diversi, stato0: s0, stato1: s1 };
  });
  const ok = report(logs);
  await browser.close();
  return r && { ...r, ok: ok && !r.diversi.length && !r.residui.riquadri && !r.residui.querceto && !r.residui.gruppi && !r.residui.alberi && !r.residui.buffer && JSON.stringify(r.stato0) === JSON.stringify(r.stato1) };
}

/** Le viste rialzate: lì il raggio in pianta non basta, contano anche gli angoli dell'inquadratura. */
const ALTE = ['alta', 'panoramica', 'mongolfiera', 'osprey-alto', 'osprey-fuori'];

/**
 * Buchi nelle viste alte: con lo scarico attivo si aspetta che la scena si assesti, si rende un fotogramma e subito dopo, nello
 * stesso compito (niente si muove), lo stesso fotogramma con tutta la mappa montata. Un pixel diverso è un riquadro mancante.
 */
async function buchi(profile) {
  const { browser, page, logs } = await open(profile === 'telefono' ? { mobile: true, dpr: 3, gpu: true } : { dpr: 2, gpu: true });
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 });
  if (!await page.evaluate(() => 'scarico' in window.gravina.Tiles)) { await browser.close(); return null; }
  await page.click('#btn-start');
  const viste = [];
  for (const nome of ALTE) {
    // ogni vista si prepara partendo dal centro (per arrivarci con lo scarico attivo, non da una mappa già tutta montata)
    await page.evaluate(() => { window.gravina.Tiles.scarico = true; window.gravina.useVehicle('car'); });
    await mettiVista(page, { at: [40, -12], heading: [1, 0] });
    await page.waitForTimeout(6000);
    await mettiVista(page, VIEWS[nome]);
    if (VIEWS[nome].camera) await page.evaluate(() => { window.gravina.rig.mode = 'free'; });
    await assesta(page);
    await page.screenshot({ path: path.join(SHOTS, `scarico-${label}-${profile}-${nome}.png`) });
    const r = await page.evaluate(() => {
      const g = window.gravina, r = g.renderer, gl = r.getContext(), cam = g.camera;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const rendi = () => {
        cam.updateMatrixWorld();
        g.Tiles.updateLod(cam);
        g.Istanze.update(cam, g.rig.target, 90);
        r.render(g.scene, cam);
        const px = new Uint8Array(W * H * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px;
      };
      const montati = g.Tiles.list.filter((t) => t.mesh).length;
      const A = rendi();
      g.buildAll();
      const B = rendi();
      let diversi = 0;
      for (let i = 0; i < A.length; i += 4) if (A[i] !== B[i] || A[i + 1] !== B[i + 1] || A[i + 2] !== B[i + 2]) diversi++;
      return { montati, tutti: g.Tiles.list.length, diversi, pixel: W * H };
    });
    viste.push({ vista: nome, ...r });
  }
  const ok = report(logs);
  await browser.close();
  return { profile, viste, ok: ok && viste.every((v) => v.diversi === 0) };
}

/**
 * Volo veloce (68 m/s, il massimo del V-22) nel ciclo vero, in tempo reale: centro → Bosco → P.I.P. → centro, 90 m sopra il
 * terreno. A ogni fotogramma conta i riquadri mancanti inquadrati entro la fine della nebbia (sarebbero buchi). In fondo il
 * teletrasporto più lungo (tempo di `Tiles.ensure` sotto la dissolvenza).
 */
async function volo(profile) {
  const { browser, page, logs } = await open(profile === 'telefono' ? { mobile: true, dpr: 3, gpu: true } : { dpr: 2, gpu: true });
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 });
  if (!await page.evaluate(() => 'scarico' in window.gravina.Tiles)) { await browser.close(); return null; }
  await page.click('#btn-start');
  const r = await page.evaluate(async (tappe) => {
    const g = window.gravina, T = g.Tiles, h = g.heli;
    g.useVehicle('osprey');
    const punti = [...tappe.map(([, at]) => at), tappe[0][1]];
    let fatti = 0, scarichi = 0;
    const build = T.build.bind(T), scarica = T.scarica.bind(T), ensure = T.ensure.bind(T);
    const durate = [], celle = g.Celle.update.bind(g.Celle);
    T.build = (t, a) => { const c = t.built, t0 = performance.now(); const r = build(t, a); if (!c && t.built) { fatti++; durate.push([+(performance.now() - t0).toFixed(1), t.i, t.j, !!t.rifacimento]); } return r; };
    T.scarica = (t) => { const r = scarica(t); if (r) scarichi++; return r; };
    const F = new g.THREE.Frustum(), M = new g.THREE.Matrix4();
    let fotogrammi = 0, conBuchi = 0, piuVicino = Infinity, maxVivi = 0, maxGeo = 0, metri = 0;
    const tempi = [];
    for (let k = 0; k + 1 < punti.length; k++) {
      const [a, b] = [punti[k], punti[k + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      let s = 0, prima = performance.now();
      while (s < L) {
        const ora = await new Promise((ok) => requestAnimationFrame(ok));
        const dt = Math.min(0.05, Math.max(0, (ora - prima) / 1000));
        tempi.push(ora - prima);
        prima = ora;
        s += 68 * dt; metri += 68 * dt;
        const e = a[0] + dir[0] * Math.min(s, L), n = a[1] + dir[1] * Math.min(s, L);
        h.position.set(e, g.Terrain.heightAt(e, n) + 90, -n);
        h.yaw = Math.atan2(dir[0], -dir[1]); h.forward.set(dir[0], 0, -dir[1]);
        h.speed = 0; h.vy = 0; h.grounded = false;
        fotogrammi++;
        if (fotogrammi < 3) continue;
        const c = g.camera;
        F.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
        let buco = false, vivi = 0;
        for (const t of T.list) {
          if (t.mesh) { vivi++; continue; }
          const d = Math.hypot(Math.max(t.e0 - c.position.x, 0, c.position.x - t.e1), Math.max(t.n0 + c.position.z, 0, -c.position.z - t.n1));
          if (d < 1100 && F.intersectsBox(t.box)) { buco = true; piuVicino = Math.min(piuVicino, d); }
        }
        if (buco) conBuchi++;
        maxVivi = Math.max(maxVivi, vivi);
        maxGeo = Math.max(maxGeo, g.renderer.info.memory.geometries);
      }
    }
    // teletrasporto lungo: dal centro al Bosco in volo, poi a terra con la macchina
    let teletrasporto = 0;
    const [be, bn] = tappe[1][1];
    h.position.set(be, g.Terrain.heightAt(be, bn) + 90, -bn);
    T.ensure = (...a) => { const t0 = performance.now(); ensure(...a); teletrasporto = performance.now() - t0; };
    g.useVehicle('car');
    Object.assign(T, { build, scarica, ensure });
    const lenti = tempi.map((x, i) => [i, Math.round(x)]).filter(([, x]) => x > 34).map(([i, x]) => `${x} ms al fotogramma ${i}`);
    tempi.sort((a, b) => a - b);
    durate.sort((a, b) => b[0] - a[0]);
    const q = (p) => +tempi[Math.floor(p * (tempi.length - 1))].toFixed(1);
    return { metri: Math.round(metri), fotogrammi, conBuchi, piuVicino: conBuchi ? Math.round(piuVicino) : null, maxVivi, maxGeo, costruiti: fatti, scaricati: scarichi,
      msMediano: q(0.5), ms95: q(0.95), msMax: q(1), teletrasportoMs: Math.round(teletrasporto),
      fotogrammiLenti: lenti.length, lenti: lenti.slice(-8), costruzioniLunghe: durate.slice(0, 5), costruzioneMediana: durate[Math.floor(durate.length / 2)]?.[0] };
  }, TAPPE);
  const ok = report(logs);
  await browser.close();
  return { profile, ...r, ok: ok && r.conBuchi === 0 };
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
      r.jsMb = await page.evaluate(() => +(performance.memory.usedJSHeapSize / 1048576).toFixed(1));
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
    console.log(`\n[ricostruzione] ${r.riquadri} riquadri, ${r.fissi} fissi, ${r.scaricati} scaricati e rifatti · diversi: ${r.diversi.length ? r.diversi.join(' ') : 'nessuno'} · residui ${JSON.stringify(r.residui)}`);
    console.log(`  istanze, celle e conteggi ${JSON.stringify(r.stato0) === JSON.stringify(r.stato1) ? 'invariati' : `CAMBIATI: ${JSON.stringify(r.stato0)} → ${JSON.stringify(r.stato1)}`}`);
  }
}
if (!args.includes('--solo-giro')) {
  out.buchi = [];
  for (const p of ['pc', 'telefono']) {
    if (solo && solo !== p) continue;
    const r = await buchi(p);
    if (!r) continue;
    out.buchi.push(r);
    console.log(`\n[${p}] viste alte: riquadri montati / pixel diversi dalla mappa intera`);
    for (const v of r.viste) console.log(`  ${v.vista.padEnd(14)} ${String(v.montati).padStart(3)}/${v.tutti} montati   ${v.diversi} pixel diversi su ${v.pixel}`);
  }
}
if (!args.includes('--solo-giro')) {
  out.volo = [];
  for (const p of ['pc', 'telefono']) {
    if (solo && solo !== p) continue;
    const r = await volo(p);
    if (!r) continue;
    out.volo.push(r);
    console.log(`\n[${p}] volo a 68 m/s: ${JSON.stringify(r)}`);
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
process.exit(out.profiles.every((p) => p.ok) && (out.identita?.ok ?? true) && (out.buchi ?? []).every((b) => b.ok) && (out.volo ?? []).every((v) => v.ok) ? 0 : 1);
