/**
 * Inquadrature libere per controllare i dettagli (sviluppo).
 * Uso: node vista.mjs nome est nord quota guardaEst guardaNord guardaQuota [altre sei cifre per più viste…]
 * Le quote sono assolute; con "t+3" la quota è relativa al terreno in quel punto.
 * Gli screenshot finiscono in tools/test/shots/vista-<nome>-<n>.png
 */
import { apriPerScatti, inquadra, report, SHOTS } from './common.mjs';

const [name, ...nums] = process.argv.slice(2);
const views = [];
for (let i = 0; i + 5 < nums.length; i += 6) views.push(nums.slice(i, i + 6));
const { browser, page, logs } = await apriPerScatti({ w: 1280, h: 720 });
for (const [k, v] of views.entries()) {
  const [e, n, y, te, tn, ty] = v;
  await inquadra(page, { e, n, y, guarda: [te, tn, ty] });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/vista-${name}-${k}.png` });
}
report(logs);
await browser.close();
