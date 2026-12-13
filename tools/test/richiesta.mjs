/**
 * Zolle a richiesta: su una copia del sito in cui la zolla del vivaio non si carica all'avvio (oggi nessuna zolla vera è così), i suoi
 * edifici devono arrivare quando serve un suo riquadro, e il mondo finale dev'essere lo stesso: stessi edifici, stessi tetti,
 * stesse geometrie dei riquadri.
 *
 * Limite: i luoghi curati a mano (monumenti con `ref`, scuole, fiera…) leggono gli edifici all'avvio, quindi una zolla che ne
 * ha (il P.I.P.) non può essere a richiesta.
 *
 * Uso: node richiesta.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { open, report, ROOT, SHOTS } from './common.mjs';

const copia = path.join(SHOTS, 'a-richiesta');
fs.rmSync(copia, { recursive: true, force: true });
for (const f of ['index.html', 'src', 'dati', 'modelli']) fs.cpSync(path.join(ROOT, f), path.join(copia, f), { recursive: true });
const geo = path.join(copia, 'dati/geo.json');
const testo = fs.readFileSync(geo, 'utf8'), acceso = '"dati":"zolle/vivaio.json","avvio":true';
if (!testo.includes(acceso)) throw new Error('geo.json: la zolla del vivaio non è come me la aspetto');
fs.writeFileSync(geo, testo.replace(acceso, '"dati":"zolle/vivaio.json","avvio":false'));

// con `&copie` le geometrie restano leggibili e si costruisce tutta la mappa
process.env.GRAVINA_PARAMETRI = `${process.env.GRAVINA_PARAMETRI ?? ''}&copie`;

async function raccogli(sito) {
  const prima = process.env.GRAVINA_PARAMETRI;
  if (sito) process.env.GRAVINA_HTML = path.relative(ROOT, path.join(sito, 'index.html'));
  else delete process.env.GRAVINA_HTML;
  const { browser, page, logs } = await open();
  await page.waitForFunction(() => performance.getEntriesByName('gravina:completo').length > 0, null, { timeout: 300000 });
  const r = await page.evaluate(() => {
    const g = window.gravina;
    const fnv = (u8, h = 0x811c9dc5) => { for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
    const riquadri = {};
    for (const t of g.Tiles.list) {
      let h = 0x811c9dc5;
      const G = t.mesh.geometry;
      for (const n of Object.keys(G.attributes).sort()) { const a = G.attributes[n].array; h = fnv(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), h); }
      riquadri[`${t.i},${t.j}`] = h;
    }
    const citta = g.DATA.city();
    return {
      edifici: citta.length,
      impronta: fnv(new TextEncoder().encode(JSON.stringify(citta.map((b) => [b.index, b.kind, b.name, b.height, b.rings])))),
      coperti: citta.filter((b) => g.Buildings.occupied(b.c[0], b.c[1])).length,
      arrivate: g.Dati.arrivate.size,
      riquadri,
    };
  });
  // attesi nella copia a richiesta: i monumenti con `ref` in quella zolla non si trovano all'avvio (avrebbero bisogno di `at`)
  const ok = report(sito ? logs.filter((l) => !/\[Monumenti\] non trovato nei dati: (Vivaio forestale|Base Scout)/.test(l)) : logs);
  await browser.close();
  process.env.GRAVINA_PARAMETRI = prima;
  return { ...r, ok };
}

const tutte = await raccogli(null);
const richiesta = await raccogli(copia);
let falliti = 0;
const esito = (bene, testo_) => { console.log(`${bene ? '✓' : '✗'} ${testo_}`); if (!bene) falliti++; };
esito(tutte.arrivate === 0, 'all\'avvio di sempre nessuna zolla arriva a richiesta');
esito(richiesta.arrivate === 1, `il vivaio è arrivato a richiesta (${richiesta.arrivate} zolla)`);
esito(richiesta.edifici === tutte.edifici && richiesta.impronta === tutte.impronta, `stessi edifici (${richiesta.edifici}/${tutte.edifici})`);
esito(richiesta.coperti === tutte.coperti, `stessi tetti nella griglia (${richiesta.coperti}/${tutte.coperti})`);
const diversi = Object.keys(tutte.riquadri).filter((k) => tutte.riquadri[k] !== richiesta.riquadri[k]);
esito(!diversi.length, `geometrie dei riquadri identiche (${Object.keys(tutte.riquadri).length} riquadri${diversi.length ? `, diversi: ${diversi.join(' ')}` : ''})`);
esito(tutte.ok && richiesta.ok, 'console pulita');
fs.rmSync(copia, { recursive: true, force: true });
process.exit(falliti ? 1 : 0);
