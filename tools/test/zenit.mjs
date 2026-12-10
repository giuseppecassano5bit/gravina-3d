/**
 * Vista dall'alto con l'asse della Villa Comunale orizzontale (confronto con Google Earth, sviluppo).
 * Uso: node zenit.mjs nome u0 [u1 …]   (u = metri lungo l'asse della Villa, origine in (186.4, -133.65), direzione (0.9335, 0.359))
 * Scala: 12 px/m. Screenshot in shots/zenit-<nome>-<n>.png
 */
import { apriPerScatti, inquadra, report, SHOTS } from './common.mjs';
const [name, ...us] = process.argv.slice(2);
const { browser, page, logs } = await apriPerScatti({ w: 1280, h: 720 });
const fov = await page.evaluate(() => window.gravina.camera.fov);
for (const [k, u] of us.entries()) {
  const d = [0.9335, 0.359], c0 = [186.4, -133.65];
  const e = c0[0] + d[0] * u, n = c0[1] + d[1] * u, H = 360 / (12 * Math.tan((fov * Math.PI) / 360));
  await inquadra(page, { e, n, y: `t+${H}`, guarda: [e, n, 't+0'], up: [-0.358, 0, -0.934] });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/zenit-${name}-${k}.png` });
}
report(logs);
await browser.close();
