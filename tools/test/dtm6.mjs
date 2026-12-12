/**
 * Fase 4, blocco 6 (DTM nel diorama): scatti e misure «prima» e «dopo» negli stessi punti di vista VERI.
 * Le quote delle inquadrature sono in metri sul livello del mare e si convertono con `GEO.meta.quota0` letto nella pagina:
 * quando `quota0` passa da 358 a 352 la camera resta nello stesso punto reale. "t+1.6" = 1,6 m sopra il terreno.
 *
 *   node dtm6.mjs scatti NOME            scatti in shots/dtm6/NOME/ (per esempio prima, p2, p6, dopo)
 *   node dtm6.mjs misure NOME            quote dei punti sensibili, pendenze delle vie e del ponte in shots/dtm6/NOME/misure.json
 *   node dtm6.mjs foglio A B [viste]     foglio di confronto A | B, una riga per vista, in shots/dtm6/foglio-A-B.png
 *   node dtm6.mjs differenze A B         differenze fra le misure di A e B, in testo
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { apriPerScatti, inquadra, SHOTS } from './common.mjs';

const [, , modo, A, B, filtro] = process.argv;
const DIR = path.join(SHOTS, 'dtm6');

/** [nome, camera e, n, quota s.l.m. | "t+h", guarda e, n, quota s.l.m. | "t+h", fov] */
const VISTE = [
  ['ponte-belvedere', -20, 40, 364, -24, 297, 343, 50],
  ['ponte-fondo', -40, 215, 335, -24, 297, 345, 60],
  ['ponte-sud', -25, 170, 358, -24, 297, 338, 55],
  ['ponte-testata-est', 20, 288.5, 't+1.7', -74, 307, 't+1.7', 60],
  ['ponte-testata-ovest', -84, 309, 't+1.6', 27, 287, 't+1.6', 60],
  ['gravina-da-sud', 0, -420, 418, -40, 200, 328, 55],
  ['gravina-da-nord', -80, 650, 418, -20, 0, 328, 55],
  ['alta', -60, -120, 478, 400, 300, 358, 55],
  ['cattedrale-dirupo', -110, 60, 328, -10, 30, 353, 60],
  ['cattedrale-terrazza-ovest', -27, 19, 't+1.7', -232, 80, 't+6', 60],
  ['botromagno-sud-ovest', -150, -300, 418, -250, 60, 350, 55],
  ['sponda-ovest-pianoro', -40, 380, 375, -95, 320, 355, 60],
  ['sette-camere', -110, -150, 345, -190, -134, 335, 55],
  ['san-michele-terrazza', -30, -205, 't+6', -60, -181, 't+0', 60],
  ['fondovico-pendio', -120, -260, 352, -40, -160, 345, 55],
  ['grotte-lato-citta', -110, 120, 345, -20, 100, 335, 55],
  ['fondo-torrente', -150, -50, 't+4', -104, 100, 't+4', 60],
];

/** Punti sensibili: [nome, e, n] (quote del terreno). Il ponte, le vie e le bocche si misurano a parte. */
const PUNTI = [
  ['Cattedrale', 0, 0], ['Belvedere della Cattedrale', -27, 19], ['Piazza Pellicciari', 129.8, -110.5],
  ['Casa con gronda (56.7, -147.7)', 56.7, -147.7], ['San Michele delle Grotte', -59.6, -181.4], ['Sette Camere', -190, -134],
  ['Botromagno', -232, 80], ['Necropoli del Padre Eterno', -180, 455], ['Pianoro sponda ovest', -95, 330],
  ['Giardino Cola Cola', -55, 25], ['Santa Lucia', 3.9, 123.4], ['Capotenda', -660, 880],
  ['Bordo nord DTM, Via Giardini', 450, 900], ['Bordo nord DTM, ovest', -300, 920], ['Oltre il bordo nord', 450, 1000],
];

async function scatti(nome) {
  const out = path.join(DIR, nome);
  fs.mkdirSync(out, { recursive: true });
  const { browser, page } = await apriPerScatti({ w: 1280, h: 720 });
  const q0 = await page.evaluate(() => window.gravina.GEO.meta.quota0);
  const y = (v) => (typeof v === 'string' ? v : v - q0);
  for (const [k, e, n, h, te, tn, th, fov] of VISTE) {
    if (filtro && !filtro.split(',').includes(k)) continue;
    await inquadra(page, { e, n, y: y(h), guarda: [te, tn, y(th)], fov });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, `${k}.png`) });
  }
  await browser.close();
  console.log(`scatti in ${out} (quota0 ${q0})`);
}

async function misure(nome) {
  const out = path.join(DIR, nome);
  fs.mkdirSync(out, { recursive: true });
  const { browser, page } = await apriPerScatti({ w: 640, h: 400 });
  const m = await page.evaluate((PUNTI) => {
    const g = window.gravina, q0 = g.GEO.meta.quota0, H = (e, n) => g.Terrain.heightAt(e, n);
    const r1 = (v) => Math.round(v * 10) / 10;
    const punti = Object.fromEntries(PUNTI.map(([k, e, n]) => [k, r1(H(e, n) + q0)]));
    // il ponte: quota dell'impalcato ai capi e a metà, terreno sotto, fondo del torrente
    const [be, bn, we, wn] = g.GEO.bridges[0];
    const ponte = g.network.edges.find((x) => x.bridge);
    const S = ponte?.samples, c = ponte?.count ?? 0;
    const bed = g.Ravine.bed((be + we) / 2, (bn + wn) / 2);
    const ponteM = ponte ? {
      testataEst: r1(S[1] + q0), testataOvest: r1(S[c * 3 + 1] + q0), meta: r1(S[(c >> 1) * 3 + 1] + q0),
      terrenoEst: r1(H(be, bn) + q0), terrenoOvest: r1(H(we, wn) + q0), letto: r1(bed.y + q0),
      altezza: r1(S[(c >> 1) * 3 + 1] - bed.y),
    } : null;
    // le vie del mezzo: pendenza su 10 m, scalini fra campioni consecutivi; per zona (canyon disegnato / resto)
    const vie = { centro: { km: 0, oltre18: [] }, resto: { km: 0, oltre18: [] } }, fasce = [0.02, 0.04, 0.06, 0.09, 0.13, 0.18, Infinity];
    const conta = { centro: fasce.map(() => 0), resto: fasce.map(() => 0) };
    let scalino = { d: 0 };
    for (const x of g.network.edges) {
      if (x.walk || x.turn || x.foot) continue;
      const X = x.samples, k = Math.max(1, Math.round(10 / x.step));
      const z = g.Terrain.procWeight(X[0], -X[2]) > 0 ? 'centro' : 'resto';
      vie[z].km += x.length / 1000;
      let peg = 0, dove = null;
      for (let i = 0; i + k <= x.count; i++) {
        const gr = Math.abs(X[(i + k) * 3 + 1] - X[i * 3 + 1]) / (k * x.step);
        conta[z][fasce.findIndex((f) => gr <= f)] += k * x.step / k;
        if (gr > peg) { peg = gr; dove = [r1(X[i * 3]), r1(-X[i * 3 + 2])]; }
      }
      for (let i = 0; i < x.count; i++) {
        const d = Math.abs(X[i * 3 + 4] - X[i * 3 + 1]);
        if (d > scalino.d) scalino = { d: r1(d * 100) / 100, step: r1(x.step), at: [r1(X[i * 3]), r1(-X[i * 3 + 2])], via: x.name };
      }
      if (peg > 0.18) vie[z].oltre18.push({ via: x.name ?? '', at: dove, pendenza: Math.round(peg * 1000) / 10, ponte: !!x.bridge });
    }
    for (const z of ['centro', 'resto']) {
      const tot = conta[z].reduce((a, b) => a + b, 0) || 1;
      vie[z].km = r1(vie[z].km);
      vie[z].fasce = Object.fromEntries(fasce.map((f, i) => [f === Infinity ? 'oltre 18%' : `fino a ${f * 100}%`, r1(100 * conta[z][i] / tot)]));
      vie[z].oltre18.sort((a, b) => b.pendenza - a.pendenza);
    }
    // il torrente: quota del letto ogni 50 m di nord nel canyon disegnato
    const letto = [];
    for (let n = -350; n <= 600; n += 50) {
      let best = null;
      for (let e = -300; e <= 100; e += 2) { const b = g.Ravine.bed(e, n); if (!best || b.d < best.d) best = { d: b.d, y: b.y, e }; }
      letto.push([n, best.e, r1(H(best.e, n) + q0)]);
    }
    return { quota0: q0, punti, ponte: ponteM, vie, scalino, letto };
  }, PUNTI);
  await browser.close();
  fs.writeFileSync(path.join(out, 'misure.json'), JSON.stringify(m, null, 1));
  console.log(`misure in ${out}/misure.json`);
  console.log(JSON.stringify({ punti: m.punti, ponte: m.ponte, scalino: m.scalino }, null, 1));
  for (const z of ['centro', 'resto']) console.log(z, m.vie[z].km, 'km', JSON.stringify(m.vie[z].fasce), 'oltre 18%:', m.vie[z].oltre18.length);
}

async function foglio(a, b) {
  const viste = VISTE.map((v) => v[0]).filter((k) => !filtro || filtro.split(',').includes(k))
    .filter((k) => fs.existsSync(path.join(DIR, a, `${k}.png`)) && fs.existsSync(path.join(DIR, b, `${k}.png`)));
  const tw = 640, th = 360, gap = 8, et = 24, larg = 2 * tw + 3 * gap, alt = 40 + viste.length * (th + et + gap);
  const img = (p) => `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: larg, height: alt } });
  await pg.setContent(`<body style="margin:0;background:#16130f;color:#f2e8d8;font:14px system-ui">
    <div style="height:40px;padding:10px ${gap}px;box-sizing:border-box;font-weight:700">Blocco 6 · ${a} (sinistra) | ${b} (destra)</div>
    ${viste.map((k) => `<div style="margin:0 ${gap}px ${gap}px"><div style="height:${et}px">${k}</div>
      <img src="${img(path.join(DIR, a, k + '.png'))}" width="${tw}" height="${th}">
      <img src="${img(path.join(DIR, b, k + '.png'))}" width="${tw}" height="${th}" style="margin-left:${gap}px"></div>`).join('')}</body>`);
  const file = path.join(DIR, `foglio-${a}-${b}${filtro ? '-' + filtro.replace(/,/g, '_') : ''}.jpg`);
  await pg.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 82 });
  await browser.close();
  console.log(file);
}

function differenze(a, b) {
  const L = (k) => JSON.parse(fs.readFileSync(path.join(DIR, k, 'misure.json'), 'utf8'));
  const x = L(a), y = L(b), f = (v) => (v > 0 ? '+' : '') + v.toFixed(1);
  console.log(`quota0 ${x.quota0} → ${y.quota0} (quote in m s.l.m.)`);
  for (const k of Object.keys(x.punti)) console.log(`  ${k.padEnd(32)} ${x.punti[k]} → ${y.punti[k]} (${f(y.punti[k] - x.punti[k])})`);
  if (x.ponte && y.ponte) for (const k of Object.keys(x.ponte)) console.log(`  ponte.${k.padEnd(26)} ${x.ponte[k]} → ${y.ponte[k]} (${f(y.ponte[k] - x.ponte[k])})`);
  for (const z of ['centro', 'resto']) {
    console.log(`  vie ${z}: ${x.vie[z].km} → ${y.vie[z].km} km; oltre 18%: ${x.vie[z].oltre18.length} → ${y.vie[z].oltre18.length}`);
    console.log(`    fasce prima ${JSON.stringify(x.vie[z].fasce)}\n    fasce dopo  ${JSON.stringify(y.vie[z].fasce)}`);
    const prima = new Set(x.vie[z].oltre18.map((v) => v.at.join(',')));
    for (const v of y.vie[z].oltre18) if (![...prima].some((p) => { const [e, n] = p.split(',').map(Number); return Math.hypot(e - v.at[0], n - v.at[1]) < 30; })) console.log(`    NUOVO oltre 18%: ${JSON.stringify(v)}`);
  }
  console.log(`  scalino massimo: ${JSON.stringify(x.scalino)} → ${JSON.stringify(y.scalino)}`);
  console.log('  letto del torrente (n, quota): ' + y.letto.map(([n, , q], i) => `${n}:${x.letto[i][2]}→${q}`).join('  '));
}

if (modo === 'scatti') await scatti(A);
else if (modo === 'misure') await misure(A);
else if (modo === 'foglio') await foglio(A, B);
else if (modo === 'differenze') differenze(A, B);
else console.log('uso: node dtm6.mjs scatti|misure NOME · foglio A B [viste] · differenze A B');
