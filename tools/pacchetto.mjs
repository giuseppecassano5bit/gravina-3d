// Pacchetti di screenshot di un tratto di via (fase 3, blocco C; formato e passi in docs/PACCHETTI.md).
//   node tools/pacchetto.mjs controlla DIR          campi, file mancanti, fronti senza foto
import fs from 'node:fs';
import path from 'node:path';

const errore = (m) => { console.error(`ERRORE: ${m}`); process.exit(1); };
const pt = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

export function leggiPacchetto(dir) {
  const f = path.join(dir ?? '', 'pacchetto.json');
  if (!dir || !fs.existsSync(f)) errore(`manca ${f}`);
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { errore(`${f}: ${e.message}`); }
}

/** Posizione e direzione da un indirizzo di Street View («@lat,lon,3a,90y,123h,108t»); null se non c'è. */
export function leggiUrl(url) {
  const m = /@(-?[\d.]+),(-?[\d.]+),3a(?:,([\d.]+)y)?(?:,([\d.]+)h)?,([\d.]+)t/.exec(url ?? '');
  if (!m) return null;
  return { lat: +m[1], lon: +m[2], fov: +(m[3] ?? 90), h: +(m[4] ?? 0), p: +m[5] - 90 };
}

/** { errori, avvisi }: gli errori fermano il lavoro, gli avvisi dicono cosa manca. */
export function controllaPacchetto(dir, p) {
  const errori = [], avvisi = [], ids = new Set((p.fronti ?? []).map((f) => f.id)), visti = new Set();
  if (!p.via) errori.push('manca `via`');
  if (!ids.size) errori.push('nessun fronte');
  for (const f of p.fronti ?? []) if (!pt(f.a) || !pt(f.b)) errori.push(`${f.id}: a e b devono essere [e, n]`);
  for (const s of p.scatti ?? []) {
    if (!s.file) { errori.push('scatto senza `file`'); continue; }
    for (const id of s.fronti ?? []) if (!ids.has(id)) errori.push(`${s.file}: fronte ${id} inesistente`);
    if (!fs.existsSync(path.join(dir, s.file))) { avvisi.push(`${s.file}: foto non ancora caricata`); continue; }
    (s.fronti ?? []).forEach((id) => visti.add(id));
    if (!s.ripresa) avvisi.push(`${s.file}: manca «ripresa» (mese e anno), serve per la fonte`);
    if (s.url) {
      const u = leggiUrl(s.url);
      if (!u) avvisi.push(`${s.file}: url non riconosciuto, non si raddrizza`);
      else if (Math.abs(u.fov - 90) > 1) avvisi.push(`${s.file}: fov ${u.fov} diverso da 90, non si raddrizza`);
    }
  }
  for (const id of ids) if (!visti.has(id)) avvisi.push(`${id}: nessuna foto → resta «non verificato», niente riga`);
  return { errori, avvisi };
}

const [cmd, ...argv] = process.argv.slice(2);
if (process.argv[1]?.endsWith('pacchetto.mjs')) {
  if (cmd === 'controlla') {
    const { errori, avvisi } = controllaPacchetto(argv[0], leggiPacchetto(argv[0]));
    avvisi.forEach((a) => console.log(`avviso: ${a}`));
    errori.forEach((e) => console.log(`ERRORE: ${e}`));
    console.log(`${errori.length} errori, ${avvisi.length} avvisi`);
    process.exit(errori.length ? 1 : 0);
  } else console.log('comandi: controlla (vedi docs/PACCHETTI.md)');
}
