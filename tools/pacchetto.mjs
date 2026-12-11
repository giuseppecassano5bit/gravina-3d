// Pacchetti di screenshot di un tratto di via (fase 3, blocco C; formato e passi in docs/PACCHETTI.md).
//   node tools/pacchetto.mjs crea NOME [--tratto E0,N0,E1,N1] [--tutti]   cartella in riferimenti/pacchetti/, un solo scatto
//        per fronte o gruppo di fronti (solo quelli senza riga; --tutti anche i già rilevati) e LISTA.md
//   node tools/pacchetto.mjs raddrizza DIR          solo gli scatti con `url`: un'immagine per fronte in tools/.cache/<pacchetto>/
//   node tools/pacchetto.mjs edifici DIR [--prova]  altezze e tetti visti su Earth (campo `edifici`) in dati/edifici.json,
//        con edificio.mjs: tutti o nessuno
//   node tools/pacchetto.mjs controlla DIR          campi, file mancanti, fronti senza foto
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { aEN } from './proiezione.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const errore = (m) => { console.error(`ERRORE: ${m}`); process.exit(1); };
const pt = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const PUNTI = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'];
const versoCardinale = (h) => PUNTI[Math.round(h / 45) % 8];

/** Se lo scatto non può aver visto il fronte (camera dietro il muro, sguardo dalla parte opposta, troppo lontano), lo dice. */
export function vedeIlFronte(u, f) {
  const d = [f.b[0] - f.a[0], f.b[1] - f.a[1]], L = Math.hypot(...d), fuori = [d[1] / L, -d[0] / L];
  const cam = aEN(u.lat, u.lon), M = [(f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2], v = [cam[0] - M[0], cam[1] - M[1]];
  const sguardo = [Math.sin(u.h * Math.PI / 180), Math.cos(u.h * Math.PI / 180)];
  if (Math.hypot(...v) > 40) return `camera a ${Math.round(Math.hypot(...v))} m dal fronte`;
  if (v[0] * fuori[0] + v[1] * fuori[1] <= 0) return 'camera dietro il muro';
  if (-(sguardo[0] * fuori[0] + sguardo[1] * fuori[1]) < -0.2) return `guarda verso ${versoCardinale(u.h)}, dalla parte opposta`;
  return null;
}

export function leggiPacchetto(dir) {
  const f = path.join(dir ?? '', 'pacchetto.json');
  if (!dir || !fs.existsSync(f)) errore(`manca ${f}`);
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { errore(`${f}: ${e.message}`); }
}

/** Posizione e direzione da un indirizzo di Street View («@lat,lon,3a,90y,123h,108t»); null se non c'è. */
export function leggiUrl(url) {
  const m = /@(-?[\d.]+),(-?[\d.]+),[\d.]+a(?:,([\d.]+)y)?(?:,([\d.]+)h)?,([\d.]+)t/.exec(url ?? '');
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
      else for (const f of p.fronti ?? []) {
        const no = (s.fronti ?? []).includes(f.id) && vedeIlFronte(u, f);
        if (no) avvisi.push(`${s.file}: non può mostrare ${f.id} (${no})`);
      }
    }
  }
  for (const id of ids) if (!visti.has(id)) avvisi.push(`${id}: nessuna foto → resta «non verificato», niente riga`);
  return { errori, avvisi };
}

/**
 * Gli scatti: fronti consecutivi dello stesso lato, contigui e quasi allineati, finché stanno in un quadro (±50° dalla camera,
 * cioè 3,2 volte la distanza dal muro con uno schermo 16:10). Un fronte più lungo prende più scatti affiancati, mai uno sopra l'altro.
 * Il pitch è uno solo: quanto serve per la cima, senza perdere la soglia (camera a 2,5 m, fov verticale 90°).
 */
export function pianificaScatti(fronti) {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const gruppi = [];
  for (const f of fronti) {
    const g = gruppi[gruppi.length - 1], u = g?.[g.length - 1];
    const attacco = u && u.lato === f.lato && Math.min(dist(u.a, f.b), dist(u.b, f.a), dist(u.a, f.a), dist(u.b, f.b)) < 1.5
      && u.fuori[0] * f.fuori[0] + u.fuori[1] * f.fuori[1] > 0.94;
    const capi = attacco ? [...g, f].flatMap((x) => [x.a, x.b]) : [];
    const largo = Math.max(0, ...capi.flatMap((p) => capi.map((q) => dist(p, q))));
    if (attacco && largo <= 3.2 * Math.min(...g.map((x) => x.dist), f.dist)) g.push(f); else gruppi.push([f]);
  }
  const scatti = [];
  for (const g of gruppi) {
    const d = Math.max(1.5, Math.min(...g.map((f) => f.dist)));
    const n = g.length === 1 ? Math.max(1, Math.ceil(g[0].lung / (3.2 * d))) : 1;
    const alto = Math.max(...g.map((f) => parseFloat(f.altezza) || 9));
    // nei vicoli (muro a meno di 4 m) piano terra e cima insieme non ci stanno: pitch 20 e basta
    const pitch = d < 4 ? 20 : Math.round(Math.max(10, Math.min(Math.atan((alto - 2.5) / d) * 180 / Math.PI - 40, 45 - Math.atan(2.5 / d) * 180 / Math.PI)));
    const h = Math.round((Math.atan2(-g[0].fuori[0], -g[0].fuori[1]) * 180 / Math.PI + 360) % 360);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const punto = g.length === 1 ? [0, 1].map((i) => g[0].a[i] + (g[0].b[i] - g[0].a[i]) * t)
        : [0, 1].map((i) => g.reduce((s, f) => s + (f.a[i] + f.b[i]) / 2, 0) / g.length);
      const cam = [0, 1].map((i) => +(punto[i] + g[0].fuori[i] * d).toFixed(1));
      scatti.push({ fronti: g.map((f) => f.id), cam, h, pitch, troppoAlto: alto - 4 > d * Math.tan((pitch + 45) * Math.PI / 180) });
    }
  }
  return scatti.map((s, i) => ({ file: `S${String(i + 1).padStart(2, '0')}.png`, ...s }));
}

async function crea(argv) {
  const { fronti, linkStreetView, linkEarth } = await import('./fronti.mjs');
  const i = argv.indexOf('--tratto'), tratto = i < 0 ? null : argv[i + 1].split(',').map(Number);
  const { via, fronti: tutti, righe } = await fronti(argv[0], tratto);
  const scelti = argv.includes('--tutti') ? tutti : tutti.filter((f) => f.riga < 0);
  if (!scelti.length) errore('nessun fronte da rilevare in questo tratto (--tutti per rifarli)');
  const oggi = new Date().toLocaleDateString('sv');
  const dir = path.join(HERE, '../riferimenti/pacchetti', `${via.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${oggi}`);
  if (fs.existsSync(path.join(dir, 'pacchetto.json'))) errore(`c'è già ${dir}/pacchetto.json`);
  const scatti = pianificaScatti(scelti);
  const p = { via, data: oggi, fronti: scelti.map(({ id, a, b }) => ({ id, a, b })),
    scatti: scatti.map(({ file, fronti: ids }) => ({ file, fronti: ids, civico: '', ripresa: '', url: '' })), earth: [], edifici: [] };
  fs.mkdirSync(path.join(dir, 'righe'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'pacchetto.json'), `${JSON.stringify(p, null, 1)}\n`);
  const per = new Map(scelti.map((f) => [f.id, f]));
  const lista = [`# ${via}: ${scatti.length} scatti per ${scelti.length} fronti (${oggi})`, '',
    'Salva ogni scatto col nome indicato in questa cartella: solo la finestra di Street View, fov 90, mese e anno visibili o annotati.',
    'Incollare l\'indirizzo della scheda in `pacchetto.json` è facoltativo. Un solo scatto per riga: niente doppi scatti verticali.',
    'Vanno bene anche gli screenshot a tutto schermo (se la barra dell\'indirizzo si legge, meglio) e le posizioni aggiustate a mano.',
    '**Se il link apre l\'interno di un bar o di un negozio** (foto 360° di un utente): esci, trascina l\'omino su una linea blu della',
    'via (le linee sono Street View di Google, i pallini foto degli utenti) e scatta da lì.', '',
    ...scatti.map((s) => `- [ ] **${s.file}** · ${s.fronti.join(', ')} · guarda verso ${versoCardinale(s.h)} · [Street View](${linkStreetView(s.cam, s.h).replace('pitch=18', `pitch=${s.pitch}`)})`
      + `${s.troppoAlto ? ' · cima forse fuori: inquadra di sbieco dallo stesso punto; secondo scatto solo per chiese e palazzi alti' : ''}`),
    '', '## Earth 3D (altezze e tetti; basta una vista per gruppo di case)', '',
    ...scelti.filter((f, k) => k % 4 === 0).map((f) => `- [vicino a ${f.id}](${linkEarth(...f.centro)})`),
    '', '## Fronti', '', ...scelti.map((f) => `- ${f.id}: lato ${f.lato}, lungo ${f.lung} m, altezza oggi ${f.altezza}, tetto ${f.tetto}${f.riga >= 0 ? ` · riga n. ${f.riga} «${righe[f.riga].fonte}»` : ''}`)];
  fs.writeFileSync(path.join(dir, 'LISTA.md'), `${lista.join('\n')}\n`);
  console.log(`${dir}\n${scatti.length} scatti per ${scelti.length} fronti; la lista è in LISTA.md`);
}

/** Screenshot a tutto schermo: si tiene solo il riquadro `ritaglio` = [x, y, larghezza, altezza] in pixel (la vista di Street View). */
async function ritaglia(foto, [x, y, w, h], uscita) {
  const { chromium } = createRequire(path.join(HERE, 'test/package.json'))('playwright');
  const browser = await chromium.launch(), page = await browser.newPage();
  const png = await page.evaluate(async ({ src, x, y, w, h }) => {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, 1600 / w), c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k));
    c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    const blob = await c.convertToBlob({ type: 'image/png' });
    return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); });
  }, { src: `data:image/${/\.png$/i.test(foto) ? 'png' : 'jpeg'};base64,${fs.readFileSync(foto).toString('base64')}`, x, y, w, h });
  await browser.close();
  fs.writeFileSync(uscita, Buffer.from(png, 'base64'));
}

async function raddrizza(dir) {
  const p = leggiPacchetto(dir), { errori } = controllaPacchetto(dir, p);
  if (errori.length) errore(errori.join('; '));
  const out = path.join(HERE, '.cache', path.basename(path.resolve(dir)));
  const per = new Map(p.fronti.map((f) => [f.id, f]));
  fs.mkdirSync(out, { recursive: true });
  let fatti = 0;
  for (const s of p.scatti) {
    const foto = path.join(dir, s.file), u = leggiUrl(s.url);
    if (!fs.existsSync(foto) || !u || Math.abs(u.fov - 90) > 1) continue;
    const ritaglio = s.ritaglio ?? p.ritaglio;
    const vista = ritaglio ? path.join(out, `vista-${s.file.replace(/\.\w+$/, '')}.png`) : foto;
    if (ritaglio) await ritaglia(foto, ritaglio, vista);
    for (const id of s.fronti) {
      const f = per.get(id);
      if (vedeIlFronte(u, f)) continue;
      execFileSync('node', [path.join(HERE, 'facciata.mjs'), 'raddrizza', vista, path.join(out, `${id}-${s.file.replace(/\.\w+$/, '')}.png`),
        '--sv', `${u.lat},${u.lon},${u.h},${u.p}`, '--a', f.a.join(','), '--b', f.b.join(','), '--alto', '15'], { stdio: 'inherit' });
      fatti++;
    }
  }
  console.log(`${fatti} fronti raddrizzati in ${out}; gli scatti senza url si confrontano a occhio`);
}

/** Le correzioni del pacchetto, passate una per una a edificio.mjs; al primo errore si rimette il file com'era. */
function edifici(dir, prova) {
  const voci = leggiPacchetto(dir).edifici ?? [];
  if (!voci.length) errore('nel pacchetto non c’è nessuna voce in `edifici`');
  for (const v of voci) if (!pt(v.at) || !v.nota) errore(`${JSON.stringify(v)}: servono at = [e, n] e nota (fonte e cosa si vede)`);
  const file = path.join(HERE, '../dati/edifici.json'), prima = fs.readFileSync(file);
  const rimetti = () => { fs.writeFileSync(file, prima); execFileSync('node', [path.join(HERE, 'precarica.mjs')], { stdio: 'ignore' }); };
  for (const v of voci) {
    const { at, ...campi } = v;
    const args = Object.entries(campi).flatMap(([k, x]) => (x === true ? [`--${k}`] : [`--${k}`, Array.isArray(x) ? x.join(',') : String(x)]));
    try { execFileSync('node', [path.join(HERE, 'edificio.mjs'), 'imposta', ...at.map(String), ...args], { stdio: 'inherit' }); }
    catch { rimetti(); errore(`voce ${at}: niente scritto`); }
  }
  if (prova) rimetti();
  console.log(prova ? `prova riuscita: ${voci.length} correzioni valide, niente scritto` : `${voci.length} correzioni in dati/edifici.json`);
}

const [cmd, ...argv] = process.argv.slice(2);
if (process.argv[1]?.endsWith('pacchetto.mjs')) {
  if (cmd === 'controlla') {
    const { errori, avvisi } = controllaPacchetto(argv[0], leggiPacchetto(argv[0]));
    avvisi.forEach((a) => console.log(`avviso: ${a}`));
    errori.forEach((e) => console.log(`ERRORE: ${e}`));
    console.log(`${errori.length} errori, ${avvisi.length} avvisi`);
    process.exit(errori.length ? 1 : 0);
  } else if (cmd === 'crea') await crea(argv);
  else if (cmd === 'raddrizza') await raddrizza(argv[0]);
  else if (cmd === 'edifici') edifici(argv[0], argv.includes('--prova'));
  else console.log('comandi: crea | controlla | raddrizza | edifici (vedi docs/PACCHETTI.md)');
}
