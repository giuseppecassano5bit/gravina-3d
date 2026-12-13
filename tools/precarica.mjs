// Versioni dei dati e precaricamento (refactor v2, passo 7). Da rilanciare dopo ogni modifica a dati/*.json, a modelli/*.glb
// o agli import di src/.
//
//   node tools/precarica.mjs              aggiorna src/dati.js e index.html
//   node tools/precarica.mjs --controlla  non scrive: esce con 1 se qualcosa è da aggiornare
//
// 1. GitHub Pages tiene i file in cache per qualche minuto, senza nomi con l'impronta del contenuto: subito dopo un deploy un
//    visitatore potrebbe ricevere il codice nuovo coi dati vecchi. Per questo ogni URL dei dati in src/dati.js (Dati.file) porta
//    `?v=` con l'impronta del suo file: cambiato il file, cambia l'URL, e il codice vecchio continua a chiedere i dati vecchi.
// 2. In index.html, fra i marcatori @@PRECARICA@@, il preload dei JSON (partono subito, insieme al codice) e un modulepreload
//    per ogni modulo di src/ raggiungibile da main.js, nell'ordine in cui il browser li valuta: senza, il browser scoprirebbe
//    gli import a cascata (main → riquadri → details…), un giro di rete per livello. L'import map (three dal CDN) va PRIMA dei
//    modulepreload: un modulo precaricato e analizzato prima che la mappa sia registrata non sa risolvere 'three' («Failed to
//    resolve module specifier») e il diorama non parte; lo script la sposta lì se la trova più in basso.
// Lo chiamano da sé tools/spezza.mjs, `tools/facciata.mjs aggiungi` e gli script Python che scrivono dati/ (genera_dati.py,
// ctr_puglia.py, earth_tetti.py); le prove (tools/test/common.mjs) avvisano se qualcosa è rimasto indietro.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_PREDEFINITA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INIZIO = '<!-- @@PRECARICA-INIZIO@@ generato da tools/precarica.mjs: non modificare a mano -->';
const FINE = '<!-- @@PRECARICA-FINE@@ -->';
const URL_DATI = /'(dati\/(?:zolle\/)?[\w-]+\.json)(?:\?v=[0-9a-f]*)?'/g;
const ELENCO_ZOLLE = /fileZolle: \[[^\]]*\]/;
// Blocco E: i modelli dei landmark (src/landmark.js, REGISTRO) portano anche loro `?v=`; non si precaricano (arrivano dopo).
const URL_MODELLI = /'(modelli\/[\w-]+\.glb)(?:\?v=[0-9a-f]*)?'/g;

/** Impronta breve del contenuto di un file. */
const impronta = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10);

/** Moduli di src/ raggiungibili da main.js, nell'ordine di valutazione (prima le dipendenze), main.js escluso. */
function moduli(root) {
  const visti = new Set(), ordine = [];
  const giro = (f) => {
    if (visti.has(f)) return;
    visti.add(f);
    const testo = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of testo.matchAll(/^import\s+(?:[^'";]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)) giro(path.posix.join(path.posix.dirname(f), m[1]));
    ordine.push(f);
  };
  giro('src/main.js');
  return ordine.filter((f) => f !== 'src/main.js');
}

/** Il contenuto che src/dati.js e index.html dovrebbero avere. */
export function stato(root = ROOT_PREDEFINITA) {
  const datiJs = path.join(root, 'src/dati.js'), html = path.join(root, 'index.html'), landmarkJs = path.join(root, 'src/landmark.js');
  const vecchioLandmark = fs.existsSync(landmarkJs) ? fs.readFileSync(landmarkJs, 'utf8') : null;
  const nuovoLandmark = vecchioLandmark?.replace(URL_MODELLI, (_, f) => `'${f}?v=${impronta(path.join(root, f))}'`);
  const vecchioDati = fs.readFileSync(datiJs, 'utf8'), vecchioHtml = fs.readFileSync(html, 'utf8');
  const dati = [];
  // i file di zolla da caricare all'avvio li dice dati/geo.json (tools/zolle.py)
  const { meta } = JSON.parse(fs.readFileSync(path.join(root, 'dati/geo.json'), 'utf8'));
  const zolle = (meta.elenco_zolle ?? []).filter((z) => z.avvio).map((z) => `'dati/${z.dati}'`);
  if (!ELENCO_ZOLLE.test(vecchioDati)) throw new Error('src/dati.js: manca l\'elenco fileZolle');
  const nuovoDati = vecchioDati.replace(ELENCO_ZOLLE, `fileZolle: [${zolle.join(', ')}]`).replace(URL_DATI, (_, f) => { const v = impronta(path.join(root, f)); dati.push(`${f}?v=${v}`); return `'${f}?v=${v}'`; });
  if (!dati.length) throw new Error('src/dati.js: nessun URL dei dati trovato');
  const blocco = [INIZIO,
    ...dati.map((u) => `<link rel="preload" href="./${u}" as="fetch" crossorigin>`),
    ...moduli(root).map((f) => `<link rel="modulepreload" href="./${f}">`),
    FINE].join('\n');
  let nuovoHtml;
  const a = vecchioHtml.indexOf(INIZIO.slice(0, 26)), b = vecchioHtml.indexOf(FINE);
  if (a >= 0 && b > a) nuovoHtml = vecchioHtml.slice(0, a) + blocco + vecchioHtml.slice(b + FINE.length);
  else {
    const css = '<link rel="stylesheet" href="./src/stile.css">\n';
    if (!vecchioHtml.includes(css)) throw new Error('index.html: manca il collegamento a src/stile.css, dopo cui va il precaricamento');
    nuovoHtml = vecchioHtml.replace(css, `${css}${blocco}\n`);
  }
  // l'import map prima del precaricamento
  const mappa = /<script type="importmap">[\s\S]*?<\/script>\n/.exec(nuovoHtml);
  if (!mappa) throw new Error('index.html: manca <script type="importmap">');
  if (mappa.index > nuovoHtml.indexOf(INIZIO)) {
    nuovoHtml = nuovoHtml.slice(0, mappa.index).replace(/\n\n$/, '\n') + nuovoHtml.slice(mappa.index + mappa[0].length);
    nuovoHtml = nuovoHtml.replace(INIZIO, `${mappa[0]}${INIZIO}`);
  }
  return {
    aggiornato: nuovoDati === vecchioDati && nuovoHtml === vecchioHtml && nuovoLandmark === vecchioLandmark,
    scrivi() {
      fs.writeFileSync(datiJs, nuovoDati); fs.writeFileSync(html, nuovoHtml);
      if (nuovoLandmark !== vecchioLandmark) fs.writeFileSync(landmarkJs, nuovoLandmark);
    },
    dati, moduli: moduli(root),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = stato();
  if (process.argv.includes('--controlla')) {
    console.log(s.aggiornato ? 'precaricamento e versioni dei dati in ordine' : 'da aggiornare: node tools/precarica.mjs');
    process.exit(s.aggiornato ? 0 : 1);
  }
  if (!s.aggiornato) s.scrivi();
  console.log(`${s.aggiornato ? 'già in ordine' : 'aggiornati src/dati.js e index.html'}: ${s.dati.length} file di dati, ${s.moduli.length} moduli`);
}
