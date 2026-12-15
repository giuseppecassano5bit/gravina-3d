/**
 * Scatti fissi del canyon a nord del Ponte Acquedotto dalle angolazioni delle quattro viste di Google Earth del committente
 * (14/12/2026), più due da vicino sui raccordi. Servono a confrontare prima e dopo (branch canyon-nord-ponte).
 *   node canyon-nord.mjs prima            scatti shots/cn-prima-<vista>.png (GRAVINA_ROOT per un'altra copia del sito)
 *   node canyon-nord.mjs dopo foto2,foto4 solo alcune viste
 *   node canyon-nord.mjs --foglio prima dopo    foglio di confronto shots/cn-prima-dopo.png (prima a sinistra)
 * Nella «foto1» la nebbia del diorama coprirebbe tutto (la camera sta a 1 km): solo in quello scatto è spenta.
 */
import fs from 'node:fs';
import path from 'node:path';
import { open, apriPerScatti, inquadra, SHOTS } from './common.mjs';

// bersaglio (est, nord, quota del diorama), distanza, direzione dal nord e inclinazione dalla verticale: dagli indirizzi di Earth
const orbita = (e, n, y, d, dir, incl) => {
  const r = Math.PI / 180, h = Math.sin(incl * r) * d;
  return { e: e - Math.sin(dir * r) * h, n: n - Math.cos(dir * r) * h, y: y + Math.cos(incl * r) * d, guarda: [e, n, y], fov: 35 };
};
const VISTE = {
  foto1: { ...orbita(10, 470, -33, 1045, 75, 58), nebbia: false },      // tutto il corridoio, dagli Scavi alla Pineta
  foto2: orbita(62, 500.4, -15.9, 469.5, 74.9, 59.2),                  // Parco Robinson e il canyon
  foto3: orbita(10.2, 357.9, -26.7, 222.5, 94.9, 59.2),                // Roccia dell'amore, ansa, versante a nord del ponte
  foto4: orbita(32, 225, -7, 150, 102, 48),                            // le case sul ponte e sul Belvedere
  // le tre viste del 15/12/2026 (Scrivania del committente): ponte e terrazzi, sponda ovest, Parco Robinson e conca
  nuova1: orbita(17, 285, -9, 105, 97, 30),
  nuova2: orbita(-101, 323.8, -4.8, 287.2, -74.6, 60),
  nuova3: orbita(89.7, 474.5, -13.8, 397.5, 106.5, 50),
  rampa: orbita(-86, 318, -8, 95, -60, 50),                             // il tornante da vicino
  conca: orbita(125, 435, -12, 170, 100, 50),
  stadio: orbita(-190, 720, -25, 330, 60, 62),                         // raccordo con lo Stadio e perimetro-nord
  ponte: orbita(40, 340, -15, 170, 200, 62),                           // raccordo del terreno col ponte, da nord
};

const args = process.argv.slice(2);
if (args[0] === '--foglio') {
  const [, a, b] = args, nomi = Object.keys(VISTE).filter((v) => [a, b].every((x) => fs.existsSync(path.join(SHOTS, `cn-${x}-${v}.png`))));
  const uri = (x, v) => `data:image/png;base64,${fs.readFileSync(path.join(SHOTS, `cn-${x}-${v}.png`)).toString('base64')}`;
  const { browser, page } = await open({ w: 1640, h: 900 });
  await page.setContent(`<body style="margin:0;background:#222;color:#fff;font:20px sans-serif">${nomi.map((v) => `<div style="display:flex;gap:8px;margin:6px">${[a, b].map((x) => `<div><div>${v} · ${x}</div><img width="800" src="${uri(x, v)}"></div>`).join('')}</div>`).join('')}</body>`);
  await page.screenshot({ path: path.join(SHOTS, `cn-${a}-${b}.png`), fullPage: true });
  await browser.close();
  process.exit(0);
}
const [nome = 'misura', solo] = args;
const { browser, page } = await apriPerScatti({ w: 1600, h: 842, gpu: true });
for (const [v, cam] of Object.entries(VISTE)) {
  if (solo && !solo.split(',').includes(v)) continue;
  await page.evaluate((si) => {                                          // nebbia spenta: piani lontanissimi, poi tornano quelli di prima
    const f = window.gravina.scene.fog;
    window.__nebbia ??= [f.near, f.far];
    window.__spenta = !si;
  }, cam.nebbia !== false);
  await inquadra(page, cam);
  for (let k = 0; k < 25; k++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => {
    const f = window.gravina.scene.fog, [a, b] = window.__nebbia;
    [f.near, f.far] = window.__spenta ? [1e5, 2e5] : [a, b];
    r();
  })));
  await page.waitForTimeout(800);
  if (cam.nebbia === false) await page.evaluate(() => { const g = window.gravina; g.camera.far = 4000; g.camera.updateProjectionMatrix(); Object.assign(g.scene.fog, { near: 1e5, far: 2e5 }); g.renderer.render(g.scene, g.camera); });
  await page.screenshot({ path: path.join(SHOTS, `cn-${nome}-${v}.png`) });
  const i = await page.evaluate(() => { const r = window.gravina.renderer.info.render; return [r.triangles, r.calls]; });
  console.log(`${v}: ${i[0]} triangoli, ${i[1]} draw call`);
}
await browser.close();
