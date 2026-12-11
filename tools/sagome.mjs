// Le sagome (anello esterno [[e, n], …]) di tutti gli edifici di dati/geo.json, per facciata.mjs ed edificio.mjs. GEO è compatto
// e lo decodifica il diorama: si apre una volta in Chromium e si tiene in tools/.cache/ finché geo.json non cambia.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function sagome() {
  const cache = path.join(HERE, '.cache/sagome.json');
  const geo = path.join(HERE, '../dati/geo.json');
  if (fs.existsSync(cache) && fs.statSync(cache).mtimeMs > fs.statSync(geo).mtimeMs) return JSON.parse(fs.readFileSync(cache));
  const { open } = await import('./test/common.mjs');
  const { browser, page } = await open();
  const out = await page.evaluate(() => window.gravina.GEO.buildings.map((b) => { const r = b[3][0], o = []; for (let k = 0; k < r.length; k += 2) o.push([r[k], r[k + 1]]); return o; }));
  await browser.close();
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, JSON.stringify(out));
  return out;
}

/** Le vie di dati/geo.json: [{ nome, punti: [[e, n], …] }], un pezzo per arco della rete. Stessa cache delle sagome. */
export async function vie() {
  const cache = path.join(HERE, '.cache/vie.json');
  const geo = path.join(HERE, '../dati/geo.json');
  if (fs.existsSync(cache) && fs.statSync(cache).mtimeMs > fs.statSync(geo).mtimeMs) return JSON.parse(fs.readFileSync(cache));
  const { open } = await import('./test/common.mjs');
  const { browser, page } = await open();
  const out = await page.evaluate(() => window.gravina.GEO.edges.map((r) => {
    const punti = [];
    for (let k = 0; k < r[5].length; k += 2) punti.push([r[5][k], r[5][k + 1]]);
    return { nome: window.gravina.GEO.names[r[3]] ?? '', punti };
  }));
  await browser.close();
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, JSON.stringify(out));
  return out;
}
