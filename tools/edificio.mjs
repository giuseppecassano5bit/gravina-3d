// Correzioni per singolo edificio del centro storico in dati/edifici.json (campi spiegati in `_nota` in testa al file).
//   node tools/edificio.mjs mostra E N                  la sagoma in quel punto e la sua correzione, se c'è
//   node tools/edificio.mjs imposta E N [campi]         aggiunge o aggiorna la correzione (poi precarica.mjs)
//        --alto 7.5 | --gronda 9  --tetto piano|coppi|capanna|padiglione  --falda 1.4  --colore '#8f5d4c'
//        --offset_y -1  --basamento 1.5,#6b5f52  --senzaFinestre  --nota "fonte e cosa si vede" (obbligatoria se è nuova)
//        --togli alto,colore                            toglie quei campi
//   node tools/edificio.mjs rimuovi E N                 toglie tutta la correzione
//   node tools/edificio.mjs controlla                   ricontrolla il file (campi, valori, doppioni)
// E N è un punto dentro la sagoma (metri del diorama), o a meno di 3 m dal suo baricentro.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sagome } from './sagome.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.join(HERE, '../dati/edifici.json');
const TETTI = ['piano', 'coppi', 'capanna', 'padiglione'];
const NUMERI = { alto: [2, 40], gronda: [-40, 60], falda: [0, 8], offset_y: [-10, 10] };
const ORDINE = ['at', 'r', 'alto', 'gronda', 'tetto', 'falda', 'colore', 'offset_y', 'basamento', 'senzaFinestre', 'cortile', 'nota'];

const errore = (m) => { console.error(`ERRORE: ${m}`); process.exit(1); };
const colore = (c) => /^#[0-9a-f]{6}$/i.test(c ?? '');

function controlla(v) {
  const chi = `edificio ${JSON.stringify(v.at)}`;
  for (const k of Object.keys(v)) if (!ORDINE.includes(k)) errore(`${chi}: campo sconosciuto «${k}»`);
  if (!Array.isArray(v.at) || !v.at.every(Number.isFinite) || !(v.r > 0)) errore(`${chi}: servono at = [e, n] e r > 0`);
  for (const [k, [min, max]] of Object.entries(NUMERI)) if (k in v && !(v[k] >= min && v[k] <= max)) errore(`${chi}: ${k} fuori da ${min}…${max}`);
  if ('tetto' in v && !TETTI.includes(v.tetto)) errore(`${chi}: tetto = ${TETTI.join(', ')}`);
  if ('colore' in v && !colore(v.colore)) errore(`${chi}: colore '#rrggbb'`);
  if ('basamento' in v && !(v.basamento?.[0] > 0 && v.basamento[0] <= 8 && colore(v.basamento[1]))) errore(`${chi}: basamento = altezza (fino a 8 m),#rrggbb`);
}

const dati = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const stessa = (v, c) => Math.hypot(v.at[0] - c[0], v.at[1] - c[1]) < v.r;

function scrivi() {
  dati.edifici.forEach(controlla);
  const riga = (v) => `{${ORDINE.filter((k) => k in v).map((k) => `"${k}": ${JSON.stringify(v[k]).replace(/,(?=[-\d["])/g, ', ')}`).join(', ')}}`;
  // il testo della nota non va ritoccato
  const una = (v) => riga(v).replace(/"nota": .*\}$/, () => `"nota": ${JSON.stringify(v.nota)}}`);
  const testo = `{\n"_nota": ${JSON.stringify(dati._nota, null, 1)},\n"edifici": [\n${dati.edifici.map((v) => ` ${una(v)}`).join(',\n')}\n]\n}\n`;
  JSON.parse(testo);
  fs.writeFileSync(FILE, testo);
  execFileSync('node', [path.join(HERE, 'precarica.mjs')], { stdio: 'inherit' });
}

/** Baricentro come Plane.centroid (media dei vertici), a 0,1 m. */
function baricentro(p) {
  const m = (k) => Math.round((p.reduce((s, v) => s + v[k], 0) / p.length) * 10) / 10;
  return [m(0), m(1)];
}
const dentro = (p, e, n) => p.reduce((c, [a, b], i) => { const [x, y] = p[(i + p.length - 1) % p.length]; return (b > n) !== (y > n) && e < ((x - a) * (n - b)) / (y - b) + a ? !c : c; }, false);

async function trova(E, N) {
  const tutte = (await sagome()).filter((p) => p.length > 2).map((p) => ({ p, c: baricentro(p) }));
  const dist = (s) => Math.hypot(s.c[0] - E, s.c[1] - N);
  const s = tutte.filter((x) => dentro(x.p, E, N)).sort((a, b) => dist(a) - dist(b))[0] ?? tutte.filter((x) => dist(x) < 3).sort((a, b) => dist(a) - dist(b))[0];
  if (!s) errore(`nessuna sagoma in ${E}, ${N}`);
  const vicina = Math.min(...tutte.filter((x) => x !== s).map((x) => Math.hypot(x.c[0] - s.c[0], x.c[1] - s.c[1])));
  return { ...s, r: Math.max(0.2, Math.round(Math.min(1.2, vicina * 0.5) * 10) / 10) };
}

const [cmd, ...argv] = process.argv.slice(2);
if (cmd === 'controlla') {
  dati.edifici.forEach(controlla);
  dati.edifici.forEach((v, i) => dati.edifici.slice(i + 1).forEach((w) => { if (stessa(v, w.at) || stessa(w, v.at)) errore(`doppione: ${v.at} e ${w.at}`); }));
  console.log(`${dati.edifici.length} edifici in ordine`);
} else if (['mostra', 'imposta', 'rimuovi'].includes(cmd)) {
  const [E, N] = argv.slice(0, 2).map(Number);
  if (!Number.isFinite(E) || !Number.isFinite(N)) errore(`uso: node tools/edificio.mjs ${cmd} E N`);
  const s = await trova(E, N);
  const i = dati.edifici.findIndex((v) => stessa(v, s.c));
  console.log(`sagoma: baricentro ${s.c}, ${s.p.length} vertici`);
  if (cmd === 'mostra') console.log(i < 0 ? 'nessuna correzione' : dati.edifici[i]);
  else if (cmd === 'rimuovi') {
    if (i < 0) errore('non c’è nessuna correzione per questa sagoma');
    dati.edifici.splice(i, 1);
    scrivi();
  } else {
    const v = i < 0 ? { at: s.c, r: s.r } : { ...dati.edifici[i] };
    for (let k = 2; k < argv.length; k++) {
      const campo = argv[k].replace(/^--/, '');
      if (campo === 'senzaFinestre') { v.senzaFinestre = true; continue; }
      const x = argv[++k];
      if (x === undefined) errore(`manca il valore di --${campo}`);
      if (campo === 'togli') x.split(',').forEach((t) => delete v[t]);
      else if (campo in NUMERI) v[campo] = Number(x);
      else if (campo === 'basamento') { const [h, c] = x.split(','); v.basamento = [Number(h), c]; }
      else if (['tetto', 'colore', 'nota'].includes(campo)) v[campo] = x;
      else errore(`opzione sconosciuta --${campo}`);
    }
    if (!v.nota) errore('serve --nota "fonte e cosa si vede" (niente a caso)');
    controlla(v);
    if (i < 0) dati.edifici.push(v); else dati.edifici[i] = v;
    scrivi();
    console.log(i < 0 ? 'aggiunto' : 'aggiornato', v);
  }
} else console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\nimport ')[0]);
