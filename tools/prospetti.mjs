/**
 * dati/prospetti.json (refactor v2, passo 4): i fronti rilevati su Street View, un tempo la costante PROSPETTI dentro
 * index.html. Il diorama li carica con fetch() all'avvio (Dati.carica) nella costante PROSPETTI di sempre.
 *
 * Una riga = un fronte: i campi sono documentati in `_nota` in testa al file; `fonte` dice da dove viene, `nota` (facoltativo)
 * descrive ciò che si vede e ciò che non si è modellato (un tempo i commenti sopra la riga). Il diorama ignora `nota`.
 *
 * Impaginazione fissa (la usano sia la conversione sia `node tools/facciata.mjs aggiungi`): una chiave per riga, e una riga
 * per elemento nelle liste di aperture, cornici, lesene e balconi; così i diff di git restano leggibili.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROSPETTI_JSON = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dati/prospetti.json');

/** Legge il file: { _nota: [...], prospetti: [...] }. */
export function leggi(file = PROSPETTI_JSON) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const J = (v) => JSON.stringify(v);

/** Una riga: una chiave per riga di testo; le liste di oggetti o di liste un elemento per riga. */
function riga(r) {
  const keys = Object.entries(r).map(([k, v]) => {
    if (Array.isArray(v) && v.length > 1 && v.every((x) => x !== null && typeof x === 'object')) {
      return `    ${J(k)}: [\n${v.map((x) => `      ${J(x)}`).join(',\n')}\n    ]`;
    }
    return `    ${J(k)}: ${J(v)}`;
  });
  return `  {\n${keys.join(',\n')}\n  }`;
}

/** Il testo del file, sempre con la stessa impaginazione. */
export function formatta(doc) {
  const nota = `[\n${doc._nota.map((p) => `  ${J(p)}`).join(',\n')}\n]`;
  return `{\n"_nota": ${nota},\n"prospetti": [\n${doc.prospetti.map(riga).join(',\n')}\n]\n}\n`;
}

/** Controlla una riga: i campi che il diorama usa davvero, con i tipi giusti. Restituisce l'elenco dei problemi. */
export function controlla(r) {
  const err = [];
  const pt = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
  if (typeof r.fonte !== 'string' || !r.fonte) err.push('manca `fonte`');
  if (!pt(r.a) || !pt(r.b)) err.push('`a` e `b` devono essere [e, n]');
  if (typeof r.muro !== 'string') err.push('manca `muro` (colore)');
  if (r.nota !== undefined && typeof r.nota !== 'string') err.push('`nota` deve essere una stringa');
  for (const o of r.apri ?? []) if (!Array.isArray(o.x) || typeof o.t !== 'string') err.push(`apertura senza \`t\` o \`x\`: ${J(o)}`);
  if (JSON.stringify(r).includes('"@')) err.push('ci sono ancora colori «@x,y» da leggere dall\'immagine');
  return err;
}

/** Scrive il file (dopo aver controllato che si rilegga uguale). */
export function scrivi(doc, file = PROSPETTI_JSON) {
  const text = formatta(doc);
  if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(doc)) throw new Error('impaginazione infedele: non scrivo niente');
  fs.writeFileSync(file, text);
}
