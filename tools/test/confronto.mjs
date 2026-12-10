/**
 * Confronto affiancato foto di Street View / diorama (zona-villa, passo D del piano facciate).
 * Porta la camera del diorama nello stesso punto, con lo stesso heading, pitch e fov dello scatto, e salva
 * un'immagine sola: a sinistra la foto vera, a destra il diorama.
 *
 * Uso:
 *   node confronto.mjs FOTO --pano LAT,LON,H,P [--nome viale-orsini-51] [opzioni]
 *   node confronto.mjs FOTO --cam E,N,H,P --occhio 2.5 --focale 400 [--nome …]     (camera ricavata da `facciata.mjs --ancora`)
 *
 * FOTO deve essere **esattamente** la finestra di Street View (senza barre né pannelli, scala 1): il centro dell'immagine è
 * il centro ottico, e la focale si calcola dall'altezza della foto.
 * Opzioni:
 *   --fov V        fov verticale in gradi (default 90, come `facciata.mjs raddrizza --sv`: la focale è altezza/2)
 *   --focale PX    focale in pixel (vince su --fov)
 *   --occhio M     altezza della camera sopra la strada (default 2,5: l'auto di Google)
 *   --scala K      riduce il risultato (0,55 per esplorare; 1 per misurare)
 *   --ancora px,py=E,N[,Z]   ripetibile: segna sulla foto il pixel e sul diorama dove cade lo stesso punto reale (controllo della camera)
 *   --giorno      luce neutra di giorno al posto della golden hour, per confrontare i colori (approssimata: sole alto e bianco)
 *   --griglia      linee di fuga ogni 100 px sopra entrambe le immagini, per confrontare gli assi
 * Uscita: shots/confronto-<nome>.png. Il diorama è di sera (golden hour), la foto di giorno: i colori si leggono dal materiale,
 * non dalla luce; contano numero di aperture, assi, altezze dei piani, balconi.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, luceGiorno, report, SHOTS } from './common.mjs';
import { aEN, dimensioni, leggiAncora, proietta } from '../proiezione.mjs';

const argv = process.argv.slice(2);
const foto = argv.find((a) => !a.startsWith('--') && /\.(png|jpe?g)$/i.test(a));
const val = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const nums = (k) => val(k)?.split(',').map(Number) ?? null;
if (!foto || (!val('--pano') && !val('--cam'))) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]); process.exit(1); }

const [W, H] = dimensioni(foto);
let e, n, h, p;
if (val('--pano')) { const [lat, lon, hh, pp] = nums('--pano'); [e, n] = aEN(lat, lon); h = hh; p = pp; } else { [e, n, h, p] = nums('--cam'); }
const occhio = Number(val('--occhio') ?? 2.5);
const f = val('--focale') ? Number(val('--focale')) : (val('--fov') ? H / 2 / Math.tan((Number(val('--fov')) / 2) * Math.PI / 180) : H / 2);
const fovV = (2 * Math.atan(H / 2 / f) * 180) / Math.PI;
const k = Number(val('--scala') ?? 1);
const nome = val('--nome') ?? path.basename(foto).replace(/\.\w+$/, '');
const ancore = argv.flatMap((v, i) => (v === '--ancora' ? [leggiAncora(argv[i + 1])] : []));
const griglia = argv.includes('--griglia'), giorno = argv.includes('--giorno');
const cam = { e, n, occhio, h, p, f, w: W, hh: H };

console.log(`foto ${W}×${H}; camera E ${e.toFixed(2)} N ${n.toFixed(2)} occhio ${occhio} m, heading ${h}°, pitch ${p}°, fov verticale ${fovV.toFixed(1)}° (focale ${f.toFixed(0)} px)`);

const { browser, page, logs } = await apriPerScatti({ w: W, h: H });
await page.setViewportSize({ width: W, height: H });   // il resize del diorama rimette il suo fov: lo si imposta dopo
const quota = await inquadra(page, { e, n, y: `t+${occhio}`, dir: [h, p], fov: fovV, near: 0.3 });
if (giorno) await luceGiorno(page);
// dove cadono le ancore con la camera VERA di three.js (non con la mia formula): controlla heading, pitch e fov del diorama
const vere = await page.evaluate((ancore) => {
  const g = window.gravina, T = g.THREE;
  g.camera.updateMatrixWorld(true);
  return ancore.map((a) => { const v = new T.Vector3(a.E, g.Terrain.heightAt(a.E, a.N) + a.Z, -a.N).project(g.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
}, ancore);
console.log(`quota del terreno sotto la camera: ${quota.toFixed(2)} m`);
await page.waitForTimeout(1500);
const dio = await page.screenshot();

// composizione: foto a sinistra, diorama a destra, nella stessa pagina
const b64 = (buf) => buf.toString('base64');
const mime = /\.png$/i.test(foto) ? 'png' : 'jpeg';
const punti = ancore.map((a, j) => ({ ...a, q: vere[j], formula: proietta(cam, a.E, a.N, a.Z) }));
if (punti.length) {   // la formula e la camera di three.js devono dare lo stesso pixel (a meno della quota del terreno)
  const d = punti.map((a) => (a.formula ? Math.hypot(a.formula[0] - a.q[0], a.formula[1] - a.q[1]) : NaN));
  console.log(`scarto formula/camera del diorama: ${d.map((x) => x.toFixed(1)).join(' ')} px`);
}
const out = await browser.newPage({ viewport: { width: Math.round((2 * W + 12) * k), height: Math.round((H + 30) * k) } });
await out.setContent(`<body style="margin:0;background:#111;font:600 ${Math.round(16 * k)}px sans-serif;color:#fff">
  <div id="r" style="display:flex;gap:${12 * k}px;transform-origin:0 0;transform:scale(${k});width:${2 * W + 12}px">
    ${[['Street View (foto vera)', `data:image/${mime};base64,${b64(fs.readFileSync(foto))}`, 'px', 'py'], ['Diorama', `data:image/png;base64,${b64(dio)}`, 'qx', 'qy']].map(([t, src, X, Y], i) => `
    <div style="position:relative;width:${W}px;height:${H + 30}px"><div style="height:30px;line-height:30px;padding-left:8px">${t}</div>
      <img src="${src}" style="display:block;width:${W}px;height:${H}px">
      <svg style="position:absolute;left:0;top:30px" width="${W}" height="${H}">
        ${griglia ? [...Array(Math.floor(W / 100))].map((_, j) => `<line x1="${(j + 1) * 100}" y1="0" x2="${(j + 1) * 100}" y2="${H}" stroke="#ff0" stroke-opacity=".35"/>`).join('') + [...Array(Math.floor(H / 100))].map((_, j) => `<line x1="0" y1="${(j + 1) * 100}" x2="${W}" y2="${(j + 1) * 100}" stroke="#ff0" stroke-opacity=".35"/>`).join('') : ''}
        ${punti.map((a, j) => { const x = i ? a.q?.[0] : a.px, y = i ? a.q?.[1] : a.py; return x == null ? '' : `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="#f0f" stroke-width="3"/><text x="${x + 12}" y="${y - 8}" fill="#f0f" stroke="#000" stroke-width=".6" font-size="18">${j + 1}</text>`; }).join('')}
      </svg></div>`).join('')}
  </div></body>`);
await out.waitForTimeout(300);
const file = path.join(SHOTS, `confronto-${nome}.png`);
await out.screenshot({ path: file });
console.log(`salvato ${file}`);
if (punti.length) console.log('ancore (foto → diorama, px): ' + punti.map((a, j) => `${j + 1}: ${a.px},${a.py} → ${a.q.map((v) => v.toFixed(0)).join(',')}`).join(' · '));
  console.log('  (la quota del terreno nel diorama può differire dalla strada vera: se tutte le ancore sono spostate nello stesso verso in verticale, è quella)');
report(logs);
await browser.close();
