/**
 * Quota del terreno di oggi nel diorama (`Terrain.heightAt`) in una lista di punti. Sola lettura: non scrive in `dati/` né in `src/`.
 * Serve a `tools/dtm_puglia.py` per confrontare il terreno disegnato con il DTM (fase 4, blocco 5).
 *   node terreno-diorama.mjs punti.json uscita.json     punti.json = [[est, nord], …]; uscita.json = [y, …] (m rispetto a quota0)
 */
import fs from 'node:fs';
import { apriPerScatti } from './common.mjs';

const [, , entrata, uscita] = process.argv;
if (!entrata || !uscita) { console.error('uso: node terreno-diorama.mjs punti.json uscita.json'); process.exit(1); }
const punti = JSON.parse(fs.readFileSync(entrata, 'utf8'));
const { browser, page } = await apriPerScatti({ w: 640, h: 400 });
const y = await page.evaluate((p) => p.map(([e, n]) => window.gravina.Terrain.heightAt(e, n)), punti);
await browser.close();
fs.writeFileSync(uscita, JSON.stringify(y.map((v) => Math.round(v * 100) / 100)));
console.log(`${y.length} quote scritte in ${uscita}`);
