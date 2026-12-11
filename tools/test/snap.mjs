/**
 * Viste rapide (refactor v2, fase 2): scatta da solo più punti di vista di un luogo o di una facciata, per confrontarli con
 * Street View e le foto senza guidare il diorama a mano.
 *
 * Uso:
 *   npm run snap -- --place duomo                     un luogo (id di LANDMARKS, vedi --lista)
 *   npm run snap -- --punto 66.7,-177.8 --raggio 20   un punto qualunque (e, n in metri del diorama)
 *   npm run snap -- --facciata 37                     una riga di dati/prospetti.json: indice, oppure testo cercato in fonte e nota
 *   npm run snap -- --via Matteotti [--tratto E0,N0,E1,N1]   il foglio unico di un tratto di via: un prospetto raddrizzato per
 *                                                     ogni pezzo di lato (fino a 45 m), lo scorcio lungo la via e la vista dall'alto
 *   npm run snap -- --lista                           elenca gli id dei luoghi e le facciate (indice e fonte)
 * Opzioni:
 *   --viste nord,alto…   solo alcune viste (nomi come negli scatti)
 *   --giorno             luce neutra di giorno al posto della golden hour (approssimata, come confronto.mjs)
 *   --nome NOME          cartella di uscita (default: l'id del luogo)
 *
 * Viste di un luogo: nord, est, sud, ovest (oblique, 30° dall'alto, la camera sta da quel lato), alto (zenitale, nord in alto),
 * occhio (a 1,6 m dalla via più vicina). Viste di una facciata: prospetto (raddrizzato, in proiezione ortogonale: niente
 * prospettiva, alberi e case di fronte tagliati dal piano vicino, scala in px/m stampata; si confronta con le foto raddrizzate da
 * `facciata.mjs raddrizza`), fronte (dalla strada, perpendicolare, occhio a 1,6 m), scorcio-sx e scorcio-dx
 * (a ±35°, sinistra e destra per chi guarda il fronte dalla strada), alto (dalla strada, 50° dall'alto). La camera non va oltre
 * il primo ostacolo davanti al fronte (casa di fronte, albero): nelle vie strette il fov si allarga per farci stare tutto il fronte
 * (fino a 100°). Uscita: shots/snap-<nome>/<vista>.png. Per ogni vista stampa la camera e il comando
 * di vista.mjs che la rifà (col fov del diorama). Tutte le viste insieme, in griglia, in shots/snap-<nome>/foglio.png.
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

/** Le righe di dati/prospetti.json (le facciate rilevate), con l'indice nella tabella. */
const PROSPETTI = JSON.parse(fs.readFileSync(path.join(ROOT, 'dati/prospetti.json'), 'utf8')).prospetti;
const breve = (F) => `${F.fonte}${F.nota ? ' · ' + F.nota.split('\n')[0].replace(/[═]+/g, '').trim() : ''}`.slice(0, 110);

if (argv.includes('--lista')) {
  console.log('Luoghi (--place id):');
  for (const [id, nome] of luoghi()) console.log(`  ${id.padEnd(16)} ${nome}`);
  console.log('\nFacciate (--facciata indice):');
  PROSPETTI.forEach((F, i) => console.log(`  ${String(i).padStart(3)}  ${breve(F)}`));
  process.exit(0);
}

let soggetto;
if (val('--place')) soggetto = { tipo: 'luogo', id: val('--place') };
else if (val('--facciata')) {
  const q = val('--facciata');
  const trovate = /^\d+$/.test(q) ? (PROSPETTI[+q] ? [+q] : [])
    : PROSPETTI.flatMap((F, i) => (`${F.fonte}\n${F.nota ?? ''}`.toLowerCase().includes(q.toLowerCase()) ? [i] : []));
  if (trovate.length !== 1) {
    console.log(trovate.length ? `«${q}» corrisponde a ${trovate.length} facciate: scegline una con l'indice.` : `Nessuna facciata per «${q}» (indici da 0 a ${PROSPETTI.length - 1}).`);
    for (const i of trovate.slice(0, 30)) console.log(`  ${String(i).padStart(3)}  ${breve(PROSPETTI[i])}`);
    process.exit(1);
  }
  const F = PROSPETTI[trovate[0]];
  soggetto = { tipo: 'facciata', i: trovate[0], a: F.a, b: F.b, alto: F.alto ?? null, da: F.da ?? null, fonte: F.fonte };
}
else if (val('--via')) {
  const { fronti } = await import('../fronti.mjs');
  const { via, fronti: F } = await fronti(val('--via'), val('--tratto')?.split(',').map(Number) ?? null);
  if (!F.length) { console.log(`Nessun fronte di ${via} nel tratto.`); process.exit(1); }
  // pezzi: fronti dello stesso lato e orientati allo stesso modo, in ordine lungo la via, fino a 45 m
  const pezzi = [];
  for (const f of F) {
    const g = pezzi.find((q) => q.lato === f.lato && q.n[0] * f.fuori[0] + q.n[1] * f.fuori[1] > 0.94 && Math.max(q.s1, f.s) - Math.min(q.s0, f.s) <= 45);
    const alto = Math.max(parseFloat(f.altezza) || 9, f.riga >= 0 ? PROSPETTI[f.riga].alto ?? 0 : 0);
    if (g) { g.punti.push(f.a, f.b); g.s0 = Math.min(g.s0, f.s); g.s1 = Math.max(g.s1, f.s); g.alto = Math.max(g.alto, alto); g.ids.push(f.id); g.senza += f.riga < 0; }
    else pezzi.push({ lato: f.lato, n: f.fuori, punti: [f.a, f.b], s0: f.s, s1: f.s, alto, ids: [f.id], senza: +(f.riga < 0) });
  }
  for (const g of pezzi) {   // da pezzo di lato a «facciata» unica: capi lungo il muro, alla profondità media
    const t = [-g.n[1], g.n[0]], u = g.punti.map((q) => q[0] * t[0] + q[1] * t[1]), d = g.punti.reduce((s, q) => s + q[0] * g.n[0] + q[1] * g.n[1], 0) / g.punti.length;
    const capo = (v) => [t[0] * v + g.n[0] * d, t[1] * v + g.n[1] * d];
    g.a = capo(Math.min(...u)); g.b = capo(Math.max(...u));
    const verso = Math.abs(g.n[1]) > Math.abs(g.n[0]) ? (g.n[1] > 0 ? 'sud' : 'nord') : (g.n[0] > 0 ? 'ovest' : 'est');
    g.nome = `lato-${verso}`;
  }
  pezzi.forEach((g, i) => { if (pezzi.filter((q) => q.nome === g.nome).length > 1) g.nome += `-${i + 1}`; });
  soggetto = { tipo: 'via', id: `via-${via.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, via, pezzi };
}
else if (val('--punto')) soggetto = { tipo: 'punto', at: val('--punto').split(',').map(Number), r: Number(val('--raggio') ?? 20) };
else { console.log(testa()); process.exit(1); }
if (soggetto.tipo === 'luogo' && !luoghi().some(([id]) => id === soggetto.id)) {
  console.log(`Luogo «${soggetto.id}» non trovato. Gli id sono in: npm run snap -- --lista`);
  process.exit(1);
}

const W = 1280, H = 720;
const nome = val('--nome') ?? (soggetto.id ?? (soggetto.tipo === 'facciata' ? `facciata-${soggetto.i}` : `punto-${soggetto.at.join('_')}`));
const solo = val('--viste')?.split(',');
const dir = path.join(SHOTS, `snap-${nome}`);
fs.mkdirSync(dir, { recursive: true });

const { browser, page, logs } = await apriPerScatti({ w: W, h: H });

// Le camere si calcolano nella pagina: servono terreno, vie e luoghi del diorama. Coordinate: e, n e quote assolute.
const piano = await page.evaluate(({ s, aspetto, px }) => {
  const g = window.gravina, rad = Math.PI / 180, hT = (e, n) => g.Terrain.heightAt(e, n);
  let c, r, h, titolo;
  /** Viste di un fronte di PROSPETTI: stessa geometria di Details.prospetti (strada dal lato di n = [t1, −t0]). */
  function facciata(F) {
    const [a, b] = [F.a, F.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const nr = [t[1], -t[0]], M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const street = (x) => hT(a[0] + t[0] * x + nr[0] * 1.4, a[1] + t[1] * x + nr[1] * 1.4);
    const g0 = street(L / 2), low = F.da ? g0 + F.da : Math.min(street(0.3), g0, street(L - 0.3));
    const gronda = (k) => g.Buildings.roofs.find((q) => g.Plane.contains(q.pts, a[0] + t[0] * L * k - nr[0] * 0.7, a[1] + t[1] * L * k - nr[1] * 0.7))?.wall;
    const hh = F.alto ?? [0.2, 0.5, 0.8].map(gronda).filter((v) => v !== undefined).sort((p, q) => p - q)[0] - g0;
    const alto = Number.isFinite(hh) ? Math.max(hh, 4) : 9, top = g0 + alto;
    const angoli = [[a, low], [b, low], [a, top], [b, top]].map(([p, y]) => [p[0], p[1], y]);
    const mira = [M[0], M[1], (low + top) / 2];
    // fov verticale che fa stare i quattro angoli del fronte nel quadro, guardando il centro
    const adatta = (cam) => {
      const V = (p) => new T.Vector3(p[0], p[2], -p[1]), C = V(cam), f = V(mira).sub(C).normalize();
      const dx = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)).normalize(), su = new T.Vector3().crossVectors(dx, f);
      let mv = 0, mh = 0;
      for (const p of angoli) { const d = V(p).sub(C), z = d.dot(f); mv = Math.max(mv, Math.abs(Math.atan2(d.dot(su), z))); mh = Math.max(mh, Math.abs(Math.atan2(d.dot(dx), z))); }
      const v = 2 * Math.max(mv, Math.atan(Math.tan(mh) / aspetto)) / rad * 1.12;
      return Math.min(100, Math.max(20, v));
    };
    const viste = [], voluta = Math.max(L * 0.9, alto * 1.2, 7);
    // la via davanti al fronte: la camera resta entro il suo bordo lontano (come l'auto di Street View), non nel giardino di fronte
    const via = g.network.closestSample(M[0] + nr[0] * 2, M[1] + nr[1] * 2);
    let bordo = Infinity;
    if (via) {
      const k = via.i * 3, s0 = (via.edge.samples[k] - M[0]) * nr[0] + (-via.edge.samples[k + 2] - M[1]) * nr[1];
      if (s0 > 0 && s0 < 25) bordo = s0 + via.edge.width / 2 + 1.5;
    }
    for (const [vista, ang] of [['fronte', 0], ['scorcio-sx', -35], ['scorcio-dx', 35]]) {
      const ca = Math.cos(ang * rad), sa = Math.sin(ang * rad), d = [nr[0] * ca + t[0] * sa, nr[1] * ca + t[1] * sa];
      // via libera davanti al fronte ad altezza d'uomo (tronchi, lampioni, case di fronte)
      const libero = Math.min(...[1.6, 3.5].map((y) => {
        const da = [M[0] + nr[0] * 0.3, M[1] + nr[1] * 0.3, g0 + y];
        return ostacolo(da, [da[0] + d[0] * 80, da[1] + d[1] * 80, g0 + y]);
      }));
      const dist = Math.max(2, Math.min(voluta, libero - 0.8, bordo / ca));
      const e = M[0] + d[0] * dist, n = M[1] + d[1] * dist, cam = [e, n, hT(e, n) + 1.6];
      viste.push({ vista, e, n, y: cam[2], guarda: mira, fov: adatta(cam), libero: Number.isFinite(libero) ? libero : null });
    }
    // prospetto: camera ortogonale a 12 m dal muro, il piano vicino 2,5 m davanti (balconi e cornici restano, alberi no)
    const mw = 1.5, Wm = Math.max(L + 2 * mw, (top - low + 2 * mw) * aspetto), Hm = Wm / aspetto, yc = (low + top) / 2;
    viste.unshift({ vista: 'prospetto', e: M[0] + nr[0] * 12, n: M[1] + nr[1] * 12, y: yc, guarda: [M[0], M[1], yc], orto: [Wm, Hm, 12 - 2.5, 60], scala: px / Wm });
    const D = Math.max(L, alto) * 1.25 / Math.tan(25 * rad), oriz = D * Math.cos(50 * rad);
    viste.push({ vista: 'alto', e: M[0] + nr[0] * oriz, n: M[1] + nr[1] * oriz, y: (low + top) / 2 + D * Math.sin(50 * rad), guarda: mira, fov: 50 });
    return { titolo: `facciata ${F.i}: ${F.fonte}`, centro: M, raggio: L / 2, altezza: alto, viste };
  }
  if (s.tipo === 'luogo') {
    const lm = g.landmarks.find((l) => l.id === s.id);
    if (!lm) return { errore: `luogo «${s.id}» non presente nel diorama (manca nei dati?)` };
    c = lm.at; r = lm.radius ?? 25;
    h = Math.max(6, lm.labelY - (lm.id === 'duomo' ? 16 : 5) - hT(...c));
    titolo = lm.name;
  } else if (s.tipo === 'punto') { c = s.at; r = s.r; h = Math.max(6, r * 0.6); titolo = `punto ${c.join(', ')}`; }
  const T = g.THREE, ray = new T.Raycaster();
  const visibile = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const ostacolo = (da, a) => {   // distanza del primo oggetto visibile fra due punti [e, n, quota]
    const A = new T.Vector3(da[0], da[2], -da[1]), B = new T.Vector3(a[0], a[2], -a[1]), d = B.clone().sub(A), L = d.length();
    ray.set(A, d.normalize()); ray.near = 0.3; ray.far = L;
    const hit = ray.intersectObjects(g.scene.children, true).find((x) => visibile(x.object) && !x.object.isSprite && !x.object.isPoints && !x.object.isLine);
    return hit ? hit.distance : Infinity;
  };
  if (s.tipo === 'facciata') return facciata(s);
  if (s.tipo === 'via') {
    const parti = s.pezzi.map((p) => facciata({ a: p.a, b: p.b, alto: p.alto, da: null, i: p.nome, fonte: p.nome }));
    const viste = parti.map((q, i) => ({ ...q.viste.find((v) => v.vista === 'prospetto'), vista: s.pezzi[i].nome }));
    const capi = s.pezzi.flatMap((p) => [p.a, p.b]), media = (k) => capi.reduce((v, q) => v + q[k], 0) / capi.length;
    const M = [media(0), media(1)], R = Math.max(...capi.map((q) => Math.hypot(q[0] - M[0], q[1] - M[1])));
    // scorcio: dalla via, all'inizio del tratto, guardando verso il fondo
    const lungo = g.network.closestSample(...M), sm = lungo.edge.samples, k = lungo.i * 3;
    const qui = [sm[k], -sm[k + 2]], j = Math.min(sm.length / 3 - 1, lungo.i + 1) * 3, j0 = Math.max(0, lungo.i - 1) * 3;
    const dv = [sm[j] - sm[j0], sm[j0 + 2] - sm[j + 2]], lv = Math.hypot(...dv) || 1;
    const e = qui[0] - (dv[0] / lv) * (R + 4), n = qui[1] - (dv[1] / lv) * (R + 4);
    viste.push({ vista: 'scorcio-via', e, n, y: hT(e, n) + 2.5, guarda: [M[0], M[1], hT(...M) + 5], fov: 60 });
    viste.push({ vista: 'dall-alto', e: M[0], n: M[1], y: hT(...M) + 20 + R * 2.2, guarda: [M[0], M[1], hT(...M)], fov: 50, up: [0, 0, -1] });
    return { titolo: `${s.via}: ${s.pezzi.map((p) => `${p.nome} (${p.ids.length} fronti, ${p.senza} senza riga)`).join(' · ')}`,
      centro: M, raggio: R, altezza: Math.max(...parti.map((q) => q.altezza)), viste };
  }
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
}, { s: soggetto, aspetto: W / H, px: W });

if (piano.errore) { console.log(piano.errore); await browser.close(); process.exit(1); }
if (piano.avviso) console.log(`ATTENZIONE: ${piano.avviso}`);
console.log(soggetto.tipo === 'facciata'
  ? `${piano.titolo}\n  centro ${piano.centro.map((v) => v.toFixed(1)).join(', ')}, largo ${(2 * piano.raggio).toFixed(1)} m, alto ${piano.altezza.toFixed(1)} m`
  : `${piano.titolo}: centro ${piano.centro.map((v) => v.toFixed(1)).join(', ')}, raggio ${piano.raggio} m, alto ~${piano.altezza.toFixed(1)} m`);

const fatti = [];
for (const v of piano.viste) {
  if (solo && !solo.includes(v.vista)) continue;
  await inquadra(page, v);
  if (argv.includes('--giorno')) await luceGiorno(page);
  await page.waitForTimeout(500);
  const file = path.join(dir, `${v.vista}.png`);
  await page.screenshot({ path: file });
  const f = (x) => x.toFixed(1);
  fatti.push({ ...v, file, didascalia: v.orto ? `ortogonale, ${f(v.scala)} px/m` : `fov ${f(v.fov)}°` });
  console.log(`  ${v.vista.padEnd(8)} camera ${f(v.e)}, ${f(v.n)}, quota ${f(v.y)} → ${v.guarda.map(f).join(', ')} · ${v.orto ? `ortogonale ${f(v.orto[0])}×${f(v.orto[1])} m, ${f(v.scala)} px/m` : `fov ${f(v.fov)}°`}${v.libero != null && v.libero < 30 ? ` (libero ${f(v.libero)} m)` : ''}`
    + (v.up || v.orto ? '' : `   (col fov del diorama: node vista.mjs ${nome}-${v.vista} ${f(v.e)} ${f(v.n)} ${f(v.y)} ${v.guarda.map(f).join(' ')})`));
}

// Foglio di contatto: le viste in griglia (3 colonne, metà risoluzione) con il nome e la camera, in un'immagine sola.
// Composto con una pagina HTML nello stesso Chromium, come confronto.mjs: nessuna dipendenza in più.
if (fatti.length) {
  const intero = soggetto.tipo === 'via', col = intero ? 1 : Math.min(3, fatti.length), tw = intero ? W : W / 2, th = intero ? H : H / 2, gap = 10, testaH = 54, etH = 26;
  const larg = col * tw + (col + 1) * gap, alt = testaH + Math.ceil(fatti.length / col) * (th + etH + gap) + gap;
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const quando = new Date().toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  const foglio = await browser.newPage({ viewport: { width: larg, height: alt } });
  await foglio.setContent(`<body style="margin:0;background:#16130f;color:#f2e8d8;font:14px/1.3 system-ui,sans-serif">
    <div style="height:${testaH}px;padding:8px ${gap}px 0;box-sizing:border-box">
      <div style="font-weight:700;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(piano.titolo)}</div>
      <div style="opacity:.7;font-size:12px">Gravina 3D · npm run snap · ${esc(quando)}${argv.includes('--giorno') ? ' · luce di giorno' : ' · golden hour'}</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(${col},${tw}px);gap:${gap}px;padding:0 ${gap}px">
      ${fatti.map((v) => `<figure style="margin:0">
        <img src="data:image/png;base64,${fs.readFileSync(v.file).toString('base64')}" style="display:block;width:${tw}px;height:${th}px">
        <figcaption style="height:${etH}px;line-height:${etH}px;font-size:12px;white-space:nowrap;overflow:hidden">
          <b style="font-size:13px">${esc(v.vista)}</b> · ${esc(v.didascalia)}</figcaption></figure>`).join('')}
    </div></body>`);
  await foglio.waitForTimeout(200);
  await foglio.screenshot({ path: path.join(dir, 'foglio.png') });
}
console.log(`${fatti.length} scatti e foglio.png in ${path.relative(process.cwd(), dir)}/`);
report(logs);
await browser.close();
