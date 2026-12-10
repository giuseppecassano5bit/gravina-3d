/**
 * Viste rapide (refactor v2, fase 2): scatta da solo più punti di vista di un luogo o di una facciata, per confrontarli con
 * Street View e le foto senza guidare il diorama a mano.
 *
 * Uso:
 *   npm run snap -- --place duomo                     un luogo (id di LANDMARKS, vedi --lista)
 *   npm run snap -- --punto 66.7,-177.8 --raggio 20   un punto qualunque (e, n in metri del diorama)
 *   npm run snap -- --lista                           elenca gli id dei luoghi
 * Opzioni:
 *   --viste nord,alto…   solo alcune viste (nomi come negli scatti)
 *   --giorno             luce neutra di giorno al posto della golden hour (approssimata, come confronto.mjs)
 *   --nome NOME          cartella di uscita (default: l'id del luogo)
 *
 * Viste di un luogo: nord, est, sud, ovest (oblique, 30° dall'alto, la camera sta da quel lato), alto (zenitale, nord in alto),
 * occhio (a 1,6 m dalla via più vicina). Uscita: shots/snap-<nome>/<vista>.png. Per ogni vista stampa la camera e il comando
 * di vista.mjs che la rifà.
 */
import fs from 'node:fs';
import path from 'node:path';
import { apriPerScatti, inquadra, luceGiorno, report, ROOT, SHOTS } from './common.mjs';

const argv = process.argv.slice(2);
const val = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; };
const testa = () => fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0];

/** Gli id dei luoghi, letti da src/dati.js (LANDMARKS e CITY_LANDMARKS) senza aprire il diorama. */
function luoghi() {
  const js = fs.readFileSync(path.join(ROOT, 'src/dati.js'), 'utf8');
  return [...js.matchAll(/\bid: '([^']+)', name: '([^']+)'/g)].map((m) => [m[1], m[2]]);
}

if (argv.includes('--lista')) {
  console.log('Luoghi (--place id):');
  for (const [id, nome] of luoghi()) console.log(`  ${id.padEnd(16)} ${nome}`);
  process.exit(0);
}

let soggetto;
if (val('--place')) soggetto = { tipo: 'luogo', id: val('--place') };
else if (val('--punto')) soggetto = { tipo: 'punto', at: val('--punto').split(',').map(Number), r: Number(val('--raggio') ?? 20) };
else { console.log(testa()); process.exit(1); }
if (soggetto.tipo === 'luogo' && !luoghi().some(([id]) => id === soggetto.id)) {
  console.log(`Luogo «${soggetto.id}» non trovato. Gli id sono in: npm run snap -- --lista`);
  process.exit(1);
}

const W = 1280, H = 720;
const nome = val('--nome') ?? (soggetto.id ?? `punto-${soggetto.at.join('_')}`);
const solo = val('--viste')?.split(',');
const dir = path.join(SHOTS, `snap-${nome}`);
fs.mkdirSync(dir, { recursive: true });

const { browser, page, logs } = await apriPerScatti({ w: W, h: H });

// Le camere si calcolano nella pagina: servono terreno, vie e luoghi del diorama. Coordinate: e, n e quote assolute.
const piano = await page.evaluate(({ s, aspetto }) => {
  const g = window.gravina, rad = Math.PI / 180, hT = (e, n) => g.Terrain.heightAt(e, n);
  let c, r, h, titolo;
  if (s.tipo === 'luogo') {
    const lm = g.landmarks.find((l) => l.id === s.id);
    if (!lm) return { errore: `luogo «${s.id}» non presente nel diorama (manca nei dati?)` };
    c = lm.at; r = lm.radius ?? 25;
    h = Math.max(6, lm.labelY - (lm.id === 'duomo' ? 16 : 5) - hT(...c));
    titolo = lm.name;
  } else { c = s.at; r = s.r; h = Math.max(6, r * 0.6); titolo = `punto ${c.join(', ')}`; }
  const T = g.THREE, ray = new T.Raycaster();
  const visibile = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const ostacolo = (da, a) => {   // distanza del primo oggetto visibile fra due punti [e, n, quota]
    const A = new T.Vector3(da[0], da[2], -da[1]), B = new T.Vector3(a[0], a[2], -a[1]), d = B.clone().sub(A), L = d.length();
    ray.set(A, d.normalize()); ray.near = 0.3; ray.far = L;
    const hit = ray.intersectObjects(g.scene.children, true).find((x) => visibile(x.object) && !x.object.isSprite && !x.object.isPoints && !x.object.isLine);
    return hit ? hit.distance : Infinity;
  };
  const g0 = hT(...c), viste = [];
  // altezza vera: il punto più alto colpito da 9 raggi verticali attorno al centro (ponte, campanile, tetti), se supera la stima
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
    const pe = c[0] + u * r * 0.25, pn = c[1] + v * r * 0.25, d = ostacolo([pe, pn, g0 + 400], [pe, pn, g0 - 100]);
    if (d < Infinity) h = Math.max(h, g0 + 400 - d - g0);
  }

  const fov = 50, t = Math.tan((fov / 2) * rad);
  // oblique: la camera sta dal lato indicato, 30° sopra l'orizzonte, alla distanza che fa stare il raggio nel quadro
  const D = Math.max(r, h * 0.8) * 1.15 / t;
  for (const [nomeV, az] of [['nord', 0], ['est', 90], ['sud', 180], ['ovest', 270]]) {
    const de = Math.sin(az * rad), dn = Math.cos(az * rad), oriz = D * Math.cos(30 * rad);
    viste.push({ vista: nomeV, e: c[0] + de * oriz, n: c[1] + dn * oriz, y: g0 + h * 0.4 + D * Math.sin(30 * rad), guarda: [c[0], c[1], g0 + h * 0.4], fov });
  }
  // dall'alto: nord in alto sullo scatto (il nord è −z nella scena)
  viste.push({ vista: 'alto', e: c[0], n: c[1], y: g0 + h + (r * 1.15) / t, guarda: [c[0], c[1], g0], fov, up: [0, 0, -1] });
  // ad altezza d'occhio da un punto di via (o di percorso a piedi) da cui il luogo si vede: il più vicino fra quelli a una
  // distanza fra 0,4 e 3 raggi con la linea di vista libera fino a poco prima del centro
  const mira = [c[0], c[1], g0 + h * 0.45], cand = [];
  for (const edge of g.network.edges) {
    const sm = edge.samples;
    for (let k = 0; k < sm.length; k += 3) {
      const d = Math.hypot(sm[k] - c[0], -sm[k + 2] - c[1]);
      if (d > r * 0.4 && d < r * 3) cand.push([d, sm[k], -sm[k + 2]]);
    }
  }
  cand.sort((p, q) => p[0] - q[0]);
  const passo = Math.max(1, Math.floor(cand.length / 60));   // al più ~60 prove di linea di vista
  for (let i = 0; i < cand.length; i += passo) {
    const [d, pe, pn] = cand[i], occhio = [pe, pn, hT(pe, pn) + 1.6];
    if (ostacolo(occhio, mira) >= Math.max(d - r * 0.6, d * 0.5)) {
      viste.push({ vista: 'occhio', e: pe, n: pn, y: occhio[2], guarda: mira, fov: 60 });
      break;
    }
  }
  if (!viste.some((v) => v.vista === 'occhio')) viste.avviso = 'occhio: nessun punto di via con la vista libera entro 3 raggi';
  return { avviso: viste.avviso, titolo, centro: c, raggio: r, altezza: h, viste };
}, { s: soggetto, aspetto: W / H });

if (piano.errore) { console.log(piano.errore); await browser.close(); process.exit(1); }
if (piano.avviso) console.log(`ATTENZIONE: ${piano.avviso}`);
console.log(`${piano.titolo}: centro ${piano.centro.map((v) => v.toFixed(1)).join(', ')}, raggio ${piano.raggio} m, alto ~${piano.altezza.toFixed(1)} m`);

const fatti = [];
for (const v of piano.viste) {
  if (solo && !solo.includes(v.vista)) continue;
  await inquadra(page, v);
  if (argv.includes('--giorno')) await luceGiorno(page);
  await page.waitForTimeout(500);
  const file = path.join(dir, `${v.vista}.png`);
  await page.screenshot({ path: file });
  fatti.push({ ...v, file });
  const f = (x) => x.toFixed(1);
  console.log(`  ${v.vista.padEnd(8)} camera ${f(v.e)}, ${f(v.n)}, quota ${f(v.y)} → ${v.guarda.map(f).join(', ')} · fov ${f(v.fov)}°`
    + (v.up ? '' : `   (node vista.mjs ${nome}-${v.vista} ${f(v.e)} ${f(v.n)} ${f(v.y)} ${v.guarda.map(f).join(' ')})`));
}
console.log(`${fatti.length} scatti in ${path.relative(process.cwd(), dir)}/`);
report(logs);
await browser.close();
