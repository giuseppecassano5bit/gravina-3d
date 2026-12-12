/**
 * Fase 4, blocco 8: scatti e numeri dal V-22 in volo libero (viste «osprey-…» di viste.mjs), con la GPU vera.
 * Per ogni vista: scatto in shots/osprey-<etichetta>-<vista>.png, triangoli e draw call del fotogramma, riquadri per livello
 * (pieno, lontano, molto lontano) e distanza della camera dal riquadro più lontano disegnato.
 * Uso: node osprey.mjs [etichetta] [--telefono]
 */
import path from 'path';
import { open, pronto, report, SHOTS } from './common.mjs';
import { VIEWS, mettiVista } from './viste.mjs';

const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) ?? 'misura';
const mobile = args.includes('--telefono');
const { browser, page, logs } = await open({ gpu: true, mobile });
await pronto(page);
await page.click('#btn-start');
for (const [nome, v] of Object.entries(VIEWS)) {
  if (!v?.osprey) continue;
  await mettiVista(page, v);
  await page.waitForTimeout(1500);
  const r = await page.evaluate(async () => {
    const g = window.gravina, info = g.renderer.info.render;
    let tri = 0, calls = 0;
    for (let k = 0; k < 20; k++) {
      await new Promise((res) => requestAnimationFrame(res));
      tri = Math.max(tri, info.triangles); calls = Math.max(calls, info.calls);
    }
    const livelli = { pieno: 0, lontano: 0, molto: 0 };
    for (const t of g.Tiles.list) if (t.mesh) livelli[t.far === 2 ? 'molto' : t.far ? 'lontano' : 'pieno']++;
    const p = g.camera.position;
    return { triangoli: tri, draw: calls, livelli, camera: [Math.round(p.x), Math.round(-p.z), Math.round(p.y)], far: g.camera.far, nebbia: [Math.round(g.scene.fog.near), Math.round(g.scene.fog.far)] };
  });
  const file = path.join(SHOTS, `osprey-${label}${mobile ? '-telefono' : ''}-${nome}.png`);
  await page.evaluate(() => { document.querySelector('.labels').hidden = true; });
  await page.screenshot({ path: file });
  console.log(`${nome}: ${r.triangoli} triangoli, ${r.draw} draw call · riquadri pieni ${r.livelli.pieno}, lontani ${r.livelli.lontano}, molto lontani ${r.livelli.molto} · camera ${r.camera} · far ${r.far}, nebbia ${r.nebbia} → ${path.relative(process.cwd(), file)}`);
}
report(logs);
await browser.close();
