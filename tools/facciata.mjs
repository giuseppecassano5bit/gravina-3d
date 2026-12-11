// Annotatore di facciate (lavoro-mappa). Una sola immagine raddrizzata e in metri al posto di tante misure a pixel.
//   node tools/facciata.mjs lati E N                      lati delle sagome entro 12 m: a (sinistra) e b (destra) dalla strada
//   node tools/facciata.mjs fronti --via NOME [--tratto E0,N0,E1,N1]   tutti i fronti che guardano la via, in ordine
//   node tools/facciata.mjs raddrizza FOTO out.png --sv LAT,LON,H,P --a E,N --b E,N [--alto 15]     screenshot di Street View (fov 90)
//        con --ancora px,py=E,N (ripetibile, almeno 2; facoltativa la quota: px,py=E,N,Z) la camera non è la posizione del pano ma quella
//        ricavata dai punti noti: stampa posizione vera, distanza dal muro e scarto in pixel di ogni ancora (--stima-f e --stima-occhio
//        ricavano anche focale e altezza dell'occhio, con ≥3 ancore); --sv serve comunque per heading, pitch e punto di partenza
//        con --cam E,N[,occhio,focale] la camera è data (ricavata da un altro scatto dello stesso pano), senza ancore
//   node tools/facciata.mjs raddrizza FOTO out.png --angoli x,y,x,y,x,y,x,y --misure L,H [--sopra 0]  foto propria: angoli
//        alto-sx, alto-dx, basso-dx, basso-sx della facciata, larghezza e altezza in metri
//   node tools/facciata.mjs aggiungi riga.js [out.png] [--sostituisci]   aggiunge la riga a dati/prospetti.json (i commenti // in testa
//        diventano `nota`); i colori '@x,y' si leggono dall'immagine; se il fronte c'è già si ferma, salvo --sostituisci
//   node tools/facciata.mjs aggiungi-blocco CARTELLA [--sostituisci] [--prova]   tutte le righe .js della cartella (colori dalla
//        .png di pari nome): si scrive solo se sono tutte valide
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { sagome } from './sagome.mjs';
import { aEN, aLL, dimensioni, leggiAncora, risolvi } from './proiezione.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, 'test/package.json'));
const [cmd, ...argv] = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1].split(',').map(Number); };
const ancoreArg = () => argv.flatMap((v, i) => (v === '--ancora' ? [leggiAncora(argv[i + 1])] : []));
const S = 50, M = 40;   // pixel per metro, margine delle etichette

async function canvas(fn, arg) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const out = await page.evaluate(fn, arg);
  await browser.close();
  return out;
}
const dataUrl = (f) => `data:image/${/\.png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`;

if (cmd === 'lati') {
  const [E, N] = argv.map(Number), out = [];
  for (const p of await sagome()) {
    const area = p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0);
    p.forEach((P, i) => {
      const Q = p[(i + 1) % p.length], L = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (L < 1.5) return;
      const d = Math.hypot((P[0] + Q[0]) / 2 - E, (P[1] + Q[1]) / 2 - N);
      const [a, b] = area > 0 ? [P, Q] : [Q, P];   // visto da fuori, a è a sinistra
      if (d < 12) out.push([d, `a ${a}  b ${b}  L ${L.toFixed(1)}`]);
    });
  }
  out.sort((x, y) => x[0] - y[0]).slice(0, 14).forEach(([d, s]) => console.log(`${d.toFixed(1).padStart(5)} m  ${s}`));
} else if (cmd === 'fronti') {
  const { fronti, stampa } = await import('./fronti.mjs');
  const via = argv[argv.indexOf('--via') + 1];
  if (argv.indexOf('--via') < 0 || !via) { console.error('uso: node tools/facciata.mjs fronti --via NOME [--tratto E0,N0,E1,N1]'); process.exit(1); }
  stampa(await fronti(via, opt('--tratto')));
} else if (cmd === 'raddrizza') {
  const [foto, uscita] = argv;
  const sv = opt('--sv'), a = opt('--a'), b = opt('--b'), angoli = opt('--angoli'), misure = opt('--misure');
  const L = misure ? misure[0] : Math.hypot(b[0] - a[0], b[1] - a[1]);
  const H = misure ? misure[1] : (opt('--alto')?.[0] ?? 15);
  const sopra = opt('--sopra')?.[0] ?? 0;   // quota del bordo basso della foto propria sopra la strada
  let camera = null;   // camera ricavata dalle ancore (al posto del pano)
  const camDiretta = opt('--cam');   // --cam E,N[,occhio,focale]: camera già nota (stesso pano di uno scatto con ancore)
  if (camDiretta && sv) { const [w, hh] = dimensioni(foto); camera = { e: camDiretta[0], n: camDiretta[1], occhio: camDiretta[2] ?? 2.5, f: camDiretta[3] ?? hh / 2, h: sv[2], p: sv[3], w, hh }; console.log(`camera data: E ${camera.e} N ${camera.n} occhio ${camera.occhio} focale ${camera.f.toFixed(0)}`); }
  const ancore = ancoreArg();
  if (ancore.length) {
    if (!sv) throw new Error('--ancora vuole anche --sv LAT,LON,H,P (heading e pitch, posizione di partenza)');
    const [w, hh] = dimensioni(foto), [lat, lon, h, p] = sv, [e0, n0] = aEN(lat, lon);
    const r = risolvi({ ancore, h, p, w, hh, f: hh / 2, inizio: [e0, n0], stimaF: argv.includes('--stima-f'), stimaOcchio: argv.includes('--stima-occhio') });
    camera = r.cam;
    const [la, lo] = aLL(camera.e, camera.n), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const dMuro = (camera.e - a[0]) * t[1] - (camera.n - a[1]) * t[0], sMuro = (camera.e - a[0]) * t[0] + (camera.n - a[1]) * t[1];
    console.log(`camera dalle ${ancore.length} ancore: E ${camera.e.toFixed(2)} N ${camera.n.toFixed(2)}  (lat,lon ${la.toFixed(6)},${lo.toFixed(6)})`);
    console.log(`  pano dall'URL: E ${e0.toFixed(2)} N ${n0.toFixed(2)}  → differenza ${Math.hypot(camera.e - e0, camera.n - n0).toFixed(1)} m`);
    console.log(`  lungo il muro: ${sMuro.toFixed(1)} m da a; distanza dal muro: ${Math.abs(dMuro).toFixed(1)} m; occhio ${camera.occhio.toFixed(2)} m; focale ${camera.f.toFixed(0)} px (fov verticale ${(2 * Math.atan(hh / 2 / camera.f) / Math.PI * 180).toFixed(1)}°)`);
    console.log(`  scarto delle ancore: ${r.residui.map((x) => x.toFixed(1)).join(' ')} px  (rms ${r.rms.toFixed(1)} px)`);
    if (ancore.length < 2) console.log('ATTENZIONE: una sola ancora, posizione esatta ma NESSUN controllo di coerenza: aggiungi almeno un secondo punto noto');
    if (r.rms > 6) console.log('ATTENZIONE: scarto alto, ancore sbagliate o heading/pitch non quelli dello scatto: non fidarti di questa camera');
    console.log(`  per il confronto: --cam ${camera.e.toFixed(2)},${camera.n.toFixed(2)},${h},${p} --occhio ${camera.occhio.toFixed(2)} --focale ${camera.f.toFixed(0)}`);
  }
  const png = await canvas(async ({ src, sv, camera, a, b, angoli, L, H, sopra, S, M }) => {
    const img = new Image(); img.src = src; await img.decode();
    const c0 = new OffscreenCanvas(img.width, img.height), g0 = c0.getContext('2d'); g0.drawImage(img, 0, 0);
    const I = g0.getImageData(0, 0, img.width, img.height).data;
    let px;
    if (sv) {
      const [lat, lon, h, p] = sv, rad = Math.PI / 180, cam = camera ? [camera.e, camera.n] : [(lon - 16.4134) * 84132, (lat - 40.8174) * 111132];
      const f = camera ? camera.f : img.height / 2, occhio = camera ? camera.occhio : 2.5, t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      px = (x, y) => {
        const de = a[0] + t[0] * x - cam[0], dn = a[1] + t[1] * x - cam[1], v = y - occhio;
        const fh = de * Math.sin(h * rad) + dn * Math.cos(h * rad), r = de * Math.cos(h * rad) - dn * Math.sin(h * rad);
        const z = fh * Math.cos(p * rad) + v * Math.sin(p * rad), u = -fh * Math.sin(p * rad) + v * Math.cos(p * rad);
        return z > 0.3 ? [img.width / 2 + (f * r) / z, img.height / 2 - (f * u) / z] : null;
      };
    } else {   // omografia: (x, y) in metri → pixel, dai quattro angoli
      const src4 = [[0, sopra + H], [L, sopra + H], [L, sopra], [0, sopra]], A = [];
      src4.forEach(([x, y], i) => { const u = angoli[2 * i], v = angoli[2 * i + 1]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
      for (let i = 0; i < 8; i++) {
        let m = i; for (let k = i + 1; k < 8; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k;
        [A[i], A[m]] = [A[m], A[i]];
        for (let k = 0; k < 8; k++) if (k !== i) { const q = A[k][i] / A[i][i]; for (let j = i; j < 9; j++) A[k][j] -= q * A[i][j]; }
      }
      const h = A.map((r, i) => r[8] / r[i]);
      px = (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
    }
    const W = Math.round(L * S), Hp = Math.round((H + sopra) * S), c = new OffscreenCanvas(W + M, Hp + M), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, W + M, Hp + M);
    const out = g.createImageData(W, Hp);
    for (let j = 0; j < Hp; j++) for (let i = 0; i < W; i++) {
      const q = px(i / S, (Hp - j) / S), o = (j * W + i) * 4;
      out.data[o + 3] = 255;
      if (!q || q[0] < 0 || q[1] < 0 || q[0] >= img.width - 1 || q[1] >= img.height - 1) continue;
      const k = (Math.round(q[1]) * img.width + Math.round(q[0])) * 4;
      out.data[o] = I[k]; out.data[o + 1] = I[k + 1]; out.data[o + 2] = I[k + 2];
    }
    g.putImageData(out, M, 0);
    g.font = '16px sans-serif'; g.lineWidth = 1;
    for (let x = 0; x <= L; x++) { g.strokeStyle = x % 5 ? '#ffffff44' : '#ffff00aa'; g.beginPath(); g.moveTo(M + x * S, 0); g.lineTo(M + x * S, Hp); g.stroke(); g.fillStyle = '#fff'; g.fillText(x, M + x * S - 5, Hp + 20); }
    for (let y = 0; y <= H + sopra; y++) { const yy = Hp - y * S; g.strokeStyle = y % 5 ? '#ffffff44' : '#ffff00aa'; g.beginPath(); g.moveTo(M, yy); g.lineTo(M + W, yy); g.stroke(); g.fillStyle = '#fff'; g.fillText(y, 12, yy + 5); }
    const blob = await c.convertToBlob({ type: 'image/png' });
    return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); });
  }, { src: dataUrl(foto), sv, camera, a, b, angoli, L, H, sopra, S, M });
  fs.writeFileSync(uscita, Buffer.from(png, 'base64'));
  console.log(`${uscita}: fronte lungo ${L.toFixed(1)} m, griglia 1 m (x da sinistra, y sopra la strada)`);
  if (sv) {   // il segmento deve seguire la sagoma, altrimenti finisce sulla carreggiata
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const fuori = (await sagome()).flat().filter(([e, n]) => { const s = (e - a[0]) * t[0] + (n - a[1]) * t[1], d = (e - a[0]) * t[1] - (n - a[1]) * t[0]; return s > 0.5 && s < L - 0.5 && Math.abs(d) > 0.25 && Math.abs(d) < 1; });
    if (fuori.length) console.log(`ATTENZIONE: spezza il fronte sui vertici ${fuori.map((p) => `[${p}]`).join(' ')}`);
  }
} else if (cmd === 'aggiungi' || cmd === 'aggiungi-blocco') {
  // refactor v2 (passo 4): la riga va in dati/prospetti.json. Le righe di commento `//` in testa al file diventano `nota`
  // (se la riga non ne ha già una); i colori '@x,y' (apici semplici o doppi) si leggono dall'immagine.
  // `aggiungi-blocco DIR` (fase 3, C5): tutti i file .js della cartella, ognuno con la sua immagine di pari nome; tutti o nessuno.
  const { leggi, scrivi, controlla } = await import('./prospetti.mjs');
  const blocco = cmd === 'aggiungi-blocco';
  const file = blocco ? fs.readdirSync(argv[0]).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(argv[0], f)) : [argv[0]];
  if (!file.length) { console.error(`nessun file .js in ${argv[0]}`); process.exit(1); }
  const doc = leggi(), sostituisci = argv.includes('--sostituisci'), prova = argv.includes('--prova');
  const vicino = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.3;
  const toccate = new Set();
  let errori = 0, colorati = 0;
  for (const f of file) {
    const immagine = blocco ? f.replace(/\.js$/, '.png') : argv[1];
    const testo = fs.readFileSync(f, 'utf8');
    const commento = testo.match(/^(\s*\/\/.*\n)+/)?.[0].split('\n').map((l) => l.replace(/^\s*\/\/\s?/, '').trim()).filter(Boolean).join(' ');
    let riga = testo.replace(/^(\s*\/\/.*\n)+/, '').trim().replace(/,$/, '');
    const punti = [...new Set(riga.match(/(['"])@[\d.]+,[\d.]+\1/g) ?? [])];
    if (punti.length) {
      if (!immagine || !fs.existsSync(immagine)) { console.error(`${f}: ci sono colori «@x,y» ma manca l'immagine ${immagine ?? ''}`); errori++; continue; }
      const colori = await canvas(async ({ src, pts, S, M }) => {
        const img = new Image(); img.src = src; await img.decode();
        const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
        return pts.map(([x, y]) => {
          const d = g.getImageData(M + x * S - 4, img.height - M - y * S - 4, 9, 9).data;
          return `#${[0, 1, 2].map((k) => { const v = []; for (let i = k; i < d.length; i += 4) v.push(d[i]); v.sort((p, q) => p - q); return v[v.length >> 1].toString(16).padStart(2, '0'); }).join('')}`;
        });
      }, { src: dataUrl(immagine), pts: punti.map((p) => p.slice(2, -1).split(',').map(Number)), S, M });
      punti.forEach((p, i) => { riga = riga.split(p).join(`'${colori[i]}'`); });
      colorati += punti.length;
    }
    let nuove;
    try { nuove = new Function(`return [${riga}]`)(); } catch (e) { console.error(`${f}: riga non valida: ${e.message}`); errori++; continue; }
    for (const r0 of nuove) {
      const { fonte, nota = commento, ...resto } = r0;
      const r = nota ? { fonte, nota, ...resto } : { fonte, ...resto };
      const problemi = controlla(r);
      if (problemi.length) { console.error(`riga «${fonte}»: ${problemi.join('; ')}`); errori++; continue; }
      // doppione: una riga con gli stessi spigoli a e b (entro 30 cm)
      const k = doc.prospetti.findIndex((x) => vicino(x.a, r.a) && vicino(x.b, r.b));
      if (k >= 0 && (!sostituisci || toccate.has(k))) {
        console.error(toccate.has(k) ? `${f}: due righe del blocco hanno lo stesso fronte («${r.fonte}»)`
          : `c'è già una riga per questo fronte (n. ${k}, «${doc.prospetti[k].fonte}»): rilancia con --sostituisci per rimpiazzarla`);
        errori++; continue;
      }
      if (k >= 0) doc.prospetti[k] = r; else doc.prospetti.push(r);
      toccate.add(k >= 0 ? k : doc.prospetti.length - 1);
      console.log(`${k >= 0 ? 'sostituita la riga' : 'aggiunta la riga'} n. ${k >= 0 ? k : doc.prospetti.length - 1} · ${r.fonte}`);
    }
  }
  if (errori) { console.error('niente scritto: correggi e rilancia'); process.exit(1); }
  if (prova) console.log(`prova riuscita: ${toccate.size} righe valide, niente scritto`);
  else {
    scrivi(doc);
    const st = (await import('./precarica.mjs')).stato();   // nuova versione ?v= dei dati (passo 7)
    if (!st.aggiornato) st.scrivi();
    console.log(`dati/prospetti.json aggiornato: ${toccate.size} righe; colori letti dalle immagini: ${colorati}; versione dei dati aggiornata`);
  }
} else console.log('comandi: lati | fronti | raddrizza | aggiungi | aggiungi-blocco (vedi l’inizio del file)');
