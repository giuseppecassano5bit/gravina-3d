/** Prova la camminata libera: entrata, passi, muri, dirupo, viste e ritorno al mezzo. Uso: node passeggiata.mjs [mobile] */
import { open, report, SHOTS } from './common.mjs';

const mobile = process.argv[2] === 'mobile';
const { browser, page, logs } = await open(mobile ? { w: 390, h: 844, mobile: true } : { w: 1280, h: 720 });
await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 120000 }).catch(() => {});
await page.click('#btn-start');
await page.waitForTimeout(2500);
const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/piedi-${mobile ? 'tel-' : ''}${n}.png` }); };
const ev = (f, a) => page.evaluate(f, a);

await shot('0-mezzo');
await page.click('#btn-walk');
await ev(() => window.gravina.advance(0.2));
console.log('modo', await ev(() => window.gravina.mode));
await shot('1-prima');

// cammina davanti e di lato per un minuto: mai dentro una casa
console.log('giro', await ev(() => {
  const g = window.gravina, w = g.walk;
  let dentro = 0, metri = 0, salto = 0;
  for (let i = 0; i < 1800; i++) {
    if (i % 90 === 0) { w.keys.clear(); w.keys.add('w'); if (i % 270 === 0) w.yaw += 1.9; if (i % 450 === 0) w.keys.add('shift'); }
    const p = w.position.clone();
    g.advance(1 / 30);
    metri += Math.hypot(w.position.x - p.x, w.position.z - p.z);
    salto = Math.max(salto, Math.abs(w.position.y - p.y));
    if (w.blocked(w.position.x, -w.position.z)) dentro++;
  }
  w.keys.clear();
  return { metri: Math.round(metri), dentroUnaCasa: dentro, saltoMassimo: +salto.toFixed(2) };
}));

// Via Museo e il belvedere: in prima e in terza persona
for (const [nome, e, n, te, tn] of [['2-museo', 160, 128, 190, 118], ['3-duomo', 40, 20, 0, 0]]) {
  await ev(([e, n, te, tn]) => {
    const g = window.gravina, r = g.network.nearest(e, n), k = Math.min(Math.round(r.s / r.edge.step), r.edge.count - 1) * 3;
    const x = r.edge.samples[k], y = -r.edge.samples[k + 2];
    g.walk.place(x, y, Math.atan2(te - x, -(tn - y)));
    g.advance(0.2);
  }, [e, n, te, tn]);
  await shot(nome);
}
await page.click('#btn-walk-view');
await ev(() => window.gravina.advance(0.2));
await shot('4-terza');
await page.click('#btn-pause');
await page.waitForTimeout(1200);
await shot('5-pausa');
await page.click('#btn-resume');
await page.click('#btn-walk');
await ev(() => window.gravina.advance(3));
console.log('ritorno', await ev(() => ({ modo: window.gravina.mode, fov: window.gravina.camera.fov, near: window.gravina.camera.near, v: +window.gravina.driver.speed.toFixed(1) })));
await shot('6-ritorno');
report(logs);
await browser.close();
