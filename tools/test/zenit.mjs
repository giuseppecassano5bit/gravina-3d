/**
 * Vista dall'alto con l'asse della Villa Comunale orizzontale (confronto con Google Earth, sviluppo).
 * Uso: node zenit.mjs nome u0 [u1 …]   (u = metri lungo l'asse della Villa, origine in (186.4, -133.65), direzione (0.9335, 0.359))
 * Scala: 12 px/m. Screenshot in shots/zenit-<nome>-<n>.png
 */
import { open, report, SHOTS } from './common.mjs';
const [name, ...us] = process.argv.slice(2);
const { browser, page, logs } = await open({ w: 1280, h: 720 });
await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 }).catch(() => {});
await page.evaluate(() => { document.getElementById('hud').hidden = true; document.querySelector('.labels').hidden = true; document.querySelector('.start')?.setAttribute('hidden', ''); const d = document.querySelector('.debug'); if (d) d.hidden = true; });
for (const [k, u] of us.entries()) {
  await page.evaluate((u) => {
    const g = window.gravina, d = [0.9335, 0.359], c0 = [186.4, -133.65];
    const e = c0[0] + d[0] * u, n = c0[1] + d[1] * u, y0 = g.Terrain.heightAt(e, n);
    const fov = g.camera.fov, H = 360 / (12 * Math.tan((fov * Math.PI) / 360));
    g.rig.mode = 'free'; g.rig.setFrame(0, 0, true); g.camera.clearViewOffset();
    g.camera.up.set(-0.358, 0, -0.934);
    g.camera.position.set(e, y0 + H, -n);
    g.camera.lookAt(e, y0, -n);
    g.advance(0.05);
  }, +u);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/zenit-${name}-${k}.png` });
}
report(logs);
await browser.close();
