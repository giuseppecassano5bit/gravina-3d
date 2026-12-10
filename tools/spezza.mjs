// Divide il modulo unico di un index.html monolitico nei moduli ES di src/ (refactor v2, passi 5 e 6). Rieseguibile.
//
//   node tools/spezza.mjs [--ref REF | --da FILE] [--passo 5a|5b|5c|6] [--prova]
//
// --ref REF  legge index.html da un commit (predefinito: 2f95111, l'ultimo monolite, dopo i passi 3 e 4);
// --da FILE  legge un file: per esempio il monolite di un branch rimasto indietro, dopo averci applicato le sue modifiche.
// --passo    fin dove dividere (predefinito: tutto). Ciò che la tabella FILE non assegna finisce in src/main.js.
// --prova    stampa cosa farebbe senza scrivere niente.
//
// Come lavora: un lettore minimo del JavaScript (commenti, stringhe, template con ${}, espressioni regolari) trova le
// istruzioni di primo livello, che nel monolite cominciano tutte a colonna 0. Ogni istruzione porta con sé i commenti che la
// precedono; la sezione («0. CONFIGURAZIONE», «6d. …») si legge dalle intestazioni. La tabella FILE dice in che file va ogni
// sezione (o un singolo nome). Gli import non si scrivono a mano: per ogni file si raccolgono gli identificatori usati che sono
// dichiarati in un altro file (un nome in più importa senza danni, uno in meno no: per questo si contano anche le chiavi degli
// oggetti); in fondo al file un solo `export { … }` coi nomi che servono altrove. Le istruzioni restano identiche, nello
// stesso ordine.
//
// Passo 6: l'oggetto Details (sezione 6d) si divide per luogo. I membri elencati in LUOGHI vanno in src/details/<luogo>.js,
// in un oggetto `metodi<Luogo>`, insieme agli oggetti di quel luogo (Meninni, Villette…); src/details/index.js tiene il nucleo
// di Details e le tabelle condivise; src/details/tutti.js aggiunge a Details i metodi di tutti i luoghi (copiando i
// descrittori: un getter resterebbe un getter). Nessun file tocca Details mentre si carica, quindi l'ordine in cui il browser
// valuta i moduli non conta; tutti.js lo importa main.js, e Details si usa solo dentro main().
//
// Alla fine chiama tools/precarica.mjs (versioni dei dati e modulepreload in index.html, passo 7).
// Dopo averlo eseguito: `cd tools/test && npm run impronta -- dopo` (un errore di ordine fra moduli si vede al caricamento).
// Dal passo 6 la fonte del codice è src/: lo script serve solo a ripartire da un monolite (vedi --da).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const PASSI = ['5a', '5b', '5c', '6'];
const passo = opt('--passo', '6');
if (!PASSI.includes(passo)) throw new Error(`--passo: uno fra ${PASSI.join(', ')}`);
const fino = (p) => PASSI.indexOf(p) <= PASSI.indexOf(passo);
const PROVA = argv.includes('--prova');

// ── la tabella: file ← sezioni (o nomi) ─────────────────────────────────────────────────────────────────────────────────
// [passo, file, sezioni, nomi]: i nomi spostano singole istruzioni, e vincono sulle sezioni.
const FILE = [
  ['5a', 'config.js', ['0']],
  ['5a', 'util.js', ['1']],
  ['5a', 'geo.js', ['2']],
  ['5a', 'dati.js', ['3']],
  ['5a', 'ui/i18n.js', [], ['I18N']],
  ['5a', 'audio/radio.js', ['11b']],
  ['5a', 'audio/bosco.js', ['11c']],
  ['5a', 'audio/bruciatore.js', ['11d']],
  ['5a', 'audio/passi.js', ['11d-bis']],
  ['5a', 'audio/motori.js', ['11e']],
  ['5b', 'terreno.js', ['4']],
  ['5b', 'rete.js', ['5']],
  ['5b', 'mondo.js', ['6']],
  ['5b', 'edifici.js', ['6b', '6b-bis']],
  ['5b', 'paesaggio.js', ['6c']],
  ['5b', 'riquadri.js', ['6e']],
  ['5b', 'details/index.js', ['6d']],
  ['5b', 'bosco.js', ['6f']],
  ['5c', 'mezzi/mezzi.js', ['7']],
  ['5c', 'mezzi/mongolfiera.js', ['7c']],
  ['5c', 'mezzi/osprey.js', ['7d']],
  ['5c', 'mezzi/pedone.js', [], ['Walker', 'Soste']],
  ['5c', 'mezzi/conducente.js', ['8']],
  ['5c', 'mezzi/volo.js', ['8b']],
  ['5c', 'mezzi/volo-osprey.js', ['8c']],
  ['5c', 'camera.js', ['9']],
  ['5c', 'ui/minimappa.js', ['10']],
  ['5c', 'ui/mappa.js', ['10b']],
  ['5c', 'ui/interfaccia.js', ['11']],
  ['5c', 'scena.js', ['12', '12b']],
];
const MAIN = 'main.js';
// Nomi che in un file sono solo variabili locali omonime di un nome di primo livello: lo script non vede gli ambiti e li
// importerebbe (senza danni, ma l'import confonde). Trovati col controllo degli ambiti fatto a parte con un parser vero.
const LOCALI = { 'edifici.js': ['main'] };

// Passo 6: i luoghi di Details. [file, costanti di primo livello della sezione 6d, membri di Details (nome esatto o /regex/)].
// Ciò che non è qui resta in details/index.js: il nucleo (build, prospetti, gli attrezzi comuni come wallNear, tree, fence,
// stairs, lampPost) e le tabelle che si usano a vicenda mentre si caricano (file della Villa e VIE_ALBERI, VIE_*, EARTH_*).
const LUOGHI = [
  ['details/chiese.js', ['FACCIATE'], ['portaPurgatorio', 'domenicane', 'cityChurch', 'churchPortal', 'lunette', 'gesuFront', 'facciata',
    '_agostino', '_croce', '_recinto', '_grazie', '_buonpastore', '_pietropaolo', '_spiritosanto', '_matteo', '_pinnacolo', '_rosone',
    '_secondo', '_portale', '_oculo', '_finestra', '_stemma', '_shift', '_gradini', '_vela', '_arcate', '_ringhiera', 'sanFrancescoFront', 'purgatorio']],
  ['details/cattedrale.js', [], ['dirupoCattedrale', 'fondovico']],
  ['details/san-michele.js', ['SAN_MICHELE', 'Cascata'], ['sanMichele']],
  ['details/piazza-scacchi.js', [], ['piazzaScacchi', 'portaSanMichele']],
  ['details/centro-storico.js', [], ['arredo', 'viaGiudiceMontea', 'quattroFontane', 'fountain']],
  ['details/cultura.js', [], ['luoghiCultura', 'mastrogiacomo', 'centrone', 'teatroVida']],
  ['details/scuole.js', ['SCUOLE'], ['school', '_scalaAntincendio', 'scuolaScacchi', 'scuolaBosco']],
  ['details/villa.js', ['ISOLA_PELLICCIARI', 'PIAZZETTA'], ['villaComunale', 'villaAiuole', 'isolaPellicciari', 'torreOrologio', 'piazzettaAgostino']],
  ['details/vie.js', [], ['vieDalVero']],
  ['details/parchi.js', [], ['robinson', 'colaCola']],
  ['details/bosco-da-vicino.js', [], ['bosco', 'picnic', 'scritta']],   // da non confondere con src/bosco.js (il bosco fitto)
  ['details/botromagno.js', [], ['botromagno']],
  ['details/sport.js', [], ['stadio', 'campiSportivi']],
  ['details/fiera.js', [], ['fiera']],
  ['details/hortus.js', ['HORTUS'], ['hortus']],
  ['details/meninni.js', ['Meninni', 'Corvi'], []],
  ['details/capotenda.js', ['Capotenda'], []],
  ['details/casino-scacchi.js', ['Scacchi'], []],
  ['details/sportland.js', ['Sportland'], []],
  ['details/villette.js', ['Villette'], []],
];
const TUTTI = 'details/tutti.js';
const metodiDi = (f) => `metodi${path.basename(f, '.js').split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('')}`;

// ── lettura del monolite ───────────────────────────────────────────────────────────────────────────────────────────────
const ref = opt('--ref', '2f95111');
const html = opt('--da') ? fs.readFileSync(opt('--da'), 'utf8')
  : execFileSync('git', ['show', `${ref}:index.html`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const APRI = '<script type="module">\n', CHIUDI = '\n</script>';
const m0 = html.indexOf(APRI);
if (m0 < 0) throw new Error('nessun <script type="module"> in linea: il file è già diviso?');
const m1 = html.indexOf(CHIUDI, m0);
const src = html.slice(m0 + APRI.length, m1 + 1);   // con l'ultimo a capo

// ── il lettore: stato all'inizio di ogni riga e identificatori ─────────────────────────────────────────────────────────
const KW_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
function leggi(s) {
  const righe = [{ pos: 0, codice: true, prof: 0 }];   // per riga: siamo nel codice (non in commento/stringa/template)? a che profondità?
  const id = [];                                       // { nome, pos, dopoPunto }
  const pila = [];                                     // template aperti: profondità delle graffe a cui chiudere ${…}
  let prof = 0, modo = 'c', ultimo = '', i = 0;        // modo: c codice, t template, '/*', '//', "'", '"', 'r' regex
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    if (ch === '\n') {
      if (modo === '//') modo = 'c';
      i++;
      righe.push({ pos: i, codice: modo === 'c', prof });
      continue;
    }
    if (modo === '/*') { if (ch === '*' && s[i + 1] === '/') { modo = 'c'; i += 2; } else i++; continue; }
    if (modo === '//') { i++; continue; }
    if (modo === "'" || modo === '"') { if (ch === '\\') i += 2; else { if (ch === modo) { modo = 'c'; ultimo = 'x'; } i++; } continue; }
    if (modo === 'r') {
      if (ch === '\\') { i += 2; continue; }
      if (ch === '[') { i++; while (i < n && s[i] !== ']') i += s[i] === '\\' ? 2 : 1; i++; continue; }
      if (ch === '/') { modo = 'c'; ultimo = 'x'; i++; while (/[a-z]/.test(s[i])) i++; continue; }
      i++; continue;
    }
    if (modo === 't') {
      if (ch === '\\') { i += 2; continue; }
      if (ch === '`') { modo = 'c'; ultimo = 'x'; i++; continue; }
      if (ch === '$' && s[i + 1] === '{') { pila.push(prof); prof++; modo = 'c'; ultimo = '('; i += 2; continue; }
      i++; continue;
    }
    // codice
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '/' && s[i + 1] === '/') { modo = '//'; i += 2; continue; }
    if (ch === '/' && s[i + 1] === '*') { modo = '/*'; i += 2; continue; }
    if (ch === "'" || ch === '"') { modo = ch; i++; continue; }
    if (ch === '`') { modo = 't'; i++; continue; }
    if (ch === '/') {
      // regex se prima non c'è un valore (identificatore, numero, ) o ])
      if (ultimo === '' || ultimo === 'op' || ultimo === '(' || ultimo === '}' && false || KW_REGEX.has(ultimo)) { modo = 'r'; i++; continue; }
      ultimo = 'op'; i++; continue;
    }
    if (/[A-Za-z_$À-￿]/.test(ch)) {
      let j = i + 1; while (j < n && /[\w$À-￿]/.test(s[j])) j++;
      const nome = s.slice(i, j);
      let k = i - 1; while (k >= 0 && /[ \t\r\n]/.test(s[k])) k--;
      const dopoPunto = s[k] === '.' && s[k - 1] !== '.';   // a.b e a?.b, ma non ...b
      let q = j; while (q < n && /[ \t\r\n]/.test(s[q])) q++;
      const chiave = (s[k] === '{' || s[k] === ',') && s[q] === ':' && s[q + 1] !== ':';   // { nome: … } e , nome: …
      id.push({ nome, pos: i, dopoPunto, chiave });
      ultimo = KW_REGEX.has(nome) ? nome : 'x';
      i = j; continue;
    }
    if (/[0-9]/.test(ch)) { let j = i + 1; while (j < n && /[\w.]/.test(s[j])) j++; ultimo = 'x'; i = j; continue; }
    if (ch === '{' || ch === '(' || ch === '[') { prof++; ultimo = ch === '{' ? '(' : '('; i++; continue; }
    if (ch === '}') {
      if (pila.length && pila[pila.length - 1] === prof - 1) { pila.pop(); prof--; modo = 't'; i++; continue; }
      prof--; ultimo = '}'; i++; continue;
    }
    if (ch === ')' || ch === ']') { prof--; ultimo = 'x'; i++; continue; }
    ultimo = 'op'; i++;
  }
  if (prof !== 0 || modo !== 'c') throw new Error(`lettura incompleta: profondità ${prof}, modo ${modo}`);
  return { righe, id };
}

// ── istruzioni di primo livello ────────────────────────────────────────────────────────────────────────────────────────
const { righe, id } = leggi(src);
const testoRiga = (r) => src.slice(righe[r].pos, (righe[r + 1]?.pos ?? src.length + 1) - 1);
const inizi = [];
for (let r = 0; r < righe.length - 1; r++) {
  const t = testoRiga(r);
  if (righe[r].codice && righe[r].prof === 0 && /^[A-Za-z_$]/.test(t) && !/^import /.test(t)) inizi.push(r);
}
// ogni istruzione si prende i commenti e le righe vuote che la precedono (fino all'istruzione prima)
const vuotaOCommento = (r) => { const t = testoRiga(r).trim(); return !t || /^(\/\/|\/\*|\*)/.test(t); };
const pezzi = inizi.map((r, k) => {
  let a = r;
  const min = k ? inizi[k - 1] + 1 : 0;
  while (a > min && righe[a - 1].prof === 0 && vuotaOCommento(a - 1)) a--;
  return { riga: r, da: a };
});
// la fine di un pezzo è l'inizio (con i commenti) del successivo
pezzi.forEach((p, k) => { p.a = k + 1 < pezzi.length ? pezzi[k + 1].da : righe.length - 1; });
// le righe prima della prima istruzione sono gli import di three: si rigenerano
const testa = src.slice(0, righe[pezzi[0].da].pos);
if (!/^import \* as THREE from 'three';\nimport \{ mergeGeometries \} from 'three\/addons\/utils\/BufferGeometryUtils\.js';\s*$/.test(testa)) {
  throw new Error(`testa del modulo inattesa:\n${testa}`);
}

// sezione: dall'ultima intestazione « * 6d. TITOLO» prima della riga
const sezioni = [];
for (let r = 0; r < righe.length - 1; r++) { const m = /^ \* (\d+[a-z]?(?:-bis)?)\. /.exec(testoRiga(r)); if (m) sezioni.push([r, m[1]]); }
for (const p of pezzi) { p.sez = '-'; for (const [r, s] of sezioni) if (r <= p.riga) p.sez = s; }

// nomi dichiarati da ogni istruzione
const idIn = (a, b) => id.filter((t) => t.pos >= a && t.pos < b);
for (const p of pezzi) {
  const a = righe[p.riga].pos, b = righe[p.a].pos;
  p.testo = src.slice(righe[p.da].pos, b);
  p.usa = new Set(idIn(a, b).filter((t) => !t.dopoPunto && !t.chiave).map((t) => t.nome));
  p.dich = [];
  const t = testoRiga(p.riga);
  let m;
  if ((m = /^(?:async\s+)?function\s*\*?\s*([\w$]+)/.exec(t)) || (m = /^class\s+([\w$]+)/.exec(t))) p.dich.push(m[1]);
  else if (/^(const|let|var)\s/.test(t)) {
    // dichiaratori: un nome a profondità 0 subito dopo la parola chiave o dopo una virgola di primo livello
    let prof = 0, dopo = true;
    const sub = leggiSemplice(src.slice(a, b));
    for (const tok of sub.slice(1)) {   // il primo è const/let/var
      if (tok === '{' || tok === '(' || tok === '[') { if (dopo && tok !== '(') throw new Error(`destrutturazione di primo livello non gestita: ${t}`); prof++; dopo = false; continue; }
      if (tok === '}' || tok === ')' || tok === ']') { prof--; continue; }
      if (prof === 0 && tok === ',') { dopo = true; continue; }
      if (prof === 0 && tok === ';') break;
      if (dopo && /^[A-Za-z_$]/.test(tok)) { p.dich.push(tok); dopo = false; continue; }
      dopo = false;
    }
  }
}
// token grezzi di un'istruzione (stringhe, template, commenti e regex saltati), per i dichiaratori
function leggiSemplice(s) {
  const out = [];
  const { id: ids } = leggi(s.endsWith('\n') ? s : `${s}\n`);
  // si ricostruiscono parentesi e virgole di primo livello col lettore: si scorre il testo saltando ciò che non è codice
  let k = 0;
  const salta = mascheraCodice(s);
  for (let i = 0; i < s.length; i++) {
    if (!salta[i]) continue;
    const ch = s[i];
    if (k < ids.length && ids[k].pos === i) { out.push(ids[k].nome); i += ids[k].nome.length - 1; k++; continue; }
    if ('{}()[],;'.includes(ch)) out.push(ch);
  }
  return out;
}
// true dove c'è codice (non commenti, stringhe, template, regex)
function mascheraCodice(s) {
  const m = new Uint8Array(s.length);
  let modo = 'c', prof = 0, ultimo = '';
  const pila = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (modo === '/*') { if (ch === '*' && s[i + 1] === '/') { modo = 'c'; i++; } continue; }
    if (modo === '//') { if (ch === '\n') modo = 'c'; continue; }
    if (modo === "'" || modo === '"') { if (ch === '\\') i++; else if (ch === modo) { modo = 'c'; ultimo = 'x'; } continue; }
    if (modo === 'r') { if (ch === '\\') i++; else if (ch === '[') { while (i < s.length && s[i] !== ']') i += s[i] === '\\' ? 2 : 1; } else if (ch === '/') { modo = 'c'; ultimo = 'x'; } continue; }
    if (modo === 't') { if (ch === '\\') i++; else if (ch === '`') { modo = 'c'; ultimo = 'x'; } else if (ch === '$' && s[i + 1] === '{') { pila.push(prof); prof++; modo = 'c'; i++; } continue; }
    if (ch === '/' && s[i + 1] === '/') { modo = '//'; i++; continue; }
    if (ch === '/' && s[i + 1] === '*') { modo = '/*'; i++; continue; }
    if (ch === "'" || ch === '"') { modo = ch; continue; }
    if (ch === '`') { modo = 't'; continue; }
    if (ch === '/' && (ultimo === '' || ultimo === 'op' || ultimo === '(' || KW_REGEX.has(ultimo))) { modo = 'r'; continue; }
    m[i] = 1;
    if (/\s/.test(ch)) continue;
    if (/[A-Za-z_$]/.test(ch)) { let j = i; while (j + 1 < s.length && /[\w$]/.test(s[j + 1])) { j++; m[j] = 1; } const w = s.slice(i, j + 1); ultimo = KW_REGEX.has(w) ? w : 'x'; i = j; continue; }
    if (/[0-9]/.test(ch)) { ultimo = 'x'; continue; }
    if ('{(['.includes(ch)) { prof++; ultimo = '('; continue; }
    if (ch === '}') { if (pila.length && pila[pila.length - 1] === prof - 1) { pila.pop(); prof--; modo = 't'; m[i] = 0; continue; } prof--; ultimo = '}'; continue; }
    if (')]'.includes(ch)) { prof--; ultimo = 'x'; continue; }
    ultimo = 'op';
  }
  return m;
}

// ── assegnazione delle istruzioni ai file ──────────────────────────────────────────────────────────────────────────────
const tabella = FILE.filter(([p]) => fino(p));
const perNome = new Map(), perSez = new Map();
for (const [, f, sez, nomi = []] of tabella) { sez.forEach((s) => perSez.set(s, f)); nomi.forEach((x) => perNome.set(x, f)); }
for (const p of pezzi) p.file = p.dich.map((x) => perNome.get(x)).find(Boolean) ?? perSez.get(p.sez) ?? MAIN;
const nomiDi = new Map();
for (const p of pezzi) for (const x of p.dich) {
  if (nomiDi.has(x)) throw new Error(`nome dichiarato due volte: ${x}`);
  nomiDi.set(x, p.file);
}

// ── passo 6: Details per luogo ─────────────────────────────────────────────────────────────────────────────────────────
const estensioni = [];   // { file, nome: metodiX, membri: [testo], usa: Set }
if (fino('6') && LUOGHI.length) dividiDetails();
function dividiDetails() {
  const p = pezzi.find((x) => x.dich.includes('Details'));
  const t = p.testo;
  const a0 = t.indexOf('const Details = {\n');
  if (a0 < 0) throw new Error('Details non è più «const Details = {»');
  const corpo0 = a0 + 'const Details = {\n'.length, corpo1 = t.lastIndexOf('\n};') + 1;
  const corpo = t.slice(corpo0, corpo1);
  const { righe: rr, id: ids } = leggi(corpo);
  // membri: righe a profondità 0 del corpo, rientrate di 2 spazi, che cominciano con un nome
  const rigaDi = (r) => corpo.slice(rr[r].pos, (rr[r + 1]?.pos ?? corpo.length + 1) - 1);
  const ini = [];
  for (let r = 0; r < rr.length - 1; r++) {
    const s = rigaDi(r);
    if (rr[r].codice && rr[r].prof === 0 && /^ {2}(async\s+)?[A-Za-z_$][\w$]*\s*[(:]/.test(s)) ini.push(r);
  }
  const vuota = (r) => { const s = rigaDi(r).trim(); return !s || /^(\/\/|\/\*|\*)/.test(s); };
  const membri = ini.map((r, k) => {
    let a = r; const min = k ? ini[k - 1] + 1 : 0;
    while (a > min && rr[a - 1].prof === 0 && vuota(a - 1)) a--;
    return { riga: r, da: a, nome: /^ {2}(?:async\s+)?([\w$]+)/.exec(rigaDi(r))[1] };
  });
  membri.forEach((x, k) => { x.a = k + 1 < membri.length ? membri[k + 1].da : rr.length - 1; });
  if (membri[0].da !== 0) throw new Error('testo prima del primo membro di Details');
  const dove = (nome) => LUOGHI.find(([, , ms]) => ms.some((m) => (m instanceof RegExp ? m.test(nome) : m === nome)))?.[0];
  const resto = [];
  const per = new Map();
  for (const x of membri) {
    const testo = corpo.slice(rr[x.da].pos, rr[x.a]?.pos ?? corpo.length);
    const f = dove(x.nome);
    if (!f) { resto.push(testo); continue; }
    if (!/,\s*(\/\/[^\n]*)?\s*$/.test(testo.replace(/\n\s*$/, ''))) throw new Error(`membro ${x.nome} senza virgola finale`);
    const e = per.get(f) ?? per.set(f, { file: f, nome: metodiDi(f), membri: [], nomi: [], usa: new Set() }).get(f);
    e.membri.push(testo); e.nomi.push(x.nome);
    for (const u of ids) if (!u.dopoPunto && !u.chiave && u.pos >= rr[x.da].pos && u.pos < (rr[x.a]?.pos ?? corpo.length)) e.usa.add(u.nome);
  }
  // il nucleo resta in details/index.js
  p.testo = t.slice(0, corpo0) + resto.join('') + t.slice(corpo1);
  p.usa = new Set(leggi(p.testo).id.filter((u) => !u.dopoPunto && !u.chiave).map((u) => u.nome));
  // le costanti dei luoghi passano nei loro file
  for (const [f, costanti] of LUOGHI) for (const c of costanti) {
    const q = pezzi.find((x) => x.dich.includes(c));
    if (!q) throw new Error(`costante ${c} non trovata`);
    if (q.sez !== '6d') throw new Error(`costante ${c} fuori dalla sezione 6d`);
    q.file = f; q.dich.forEach((x) => nomiDi.set(x, f));
  }
  for (const e of per.values()) { estensioni.push(e); nomiDi.set(e.nome, e.file); }
  for (const [f, , ms] of LUOGHI) if (ms.length && !per.has(f)) throw new Error(`nessun membro di Details trovato per ${f}`);
  console.log(`Details: ${membri.length} membri, ${membri.length - resto.length} nei file dei luoghi`);
}

// ── scrittura ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const ESTERNI = { THREE: "import * as THREE from 'three';", mergeGeometries: "import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';" };
const files = [...new Set([...pezzi.map((p) => p.file), ...estensioni.map((e) => e.file), ...(estensioni.length ? [TUTTI] : [])])];
const ordine = (f) => (f === TUTTI ? 1e9 : Math.min(...pezzi.map((p, k) => (p.file === f ? k : Infinity)), ...estensioni.filter((e) => e.file === f).map(() => 1e9 - 1)));
const contenuto = new Map(), usa = new Map();
for (const f of files) {
  const ps = pezzi.filter((p) => p.file === f);
  const u = new Set(ps.flatMap((p) => [...p.usa]));
  const est = estensioni.find((e) => e.file === f);
  if (est) est.usa.forEach((x) => u.add(x));
  if (f === TUTTI) { u.add('Details'); estensioni.forEach((e) => u.add(e.nome)); }
  usa.set(f, u);
  contenuto.set(f, { ps, est });
}
const serve = new Map(files.map((f) => [f, new Set()]));   // nomi di f usati altrove
const imp = new Map();
for (const f of files) {
  const daFile = new Map();
  for (const x of usa.get(f)) {
    if (LOCALI[f]?.includes(x)) continue;
    const g = nomiDi.get(x);
    if (!g || g === f) continue;
    (daFile.get(g) ?? daFile.set(g, []).get(g)).push(x);
    serve.get(g).add(x);
  }
  imp.set(f, daFile);
}
const rel = (da, a) => { let r = path.posix.relative(path.posix.dirname(da), a); return r.startsWith('.') ? r : `./${r}`; };
const filePerOrdine = [...files].sort((a, b) => ordine(a) - ordine(b));
const out = new Map();
for (const f of filePerOrdine) {
  const { ps, est } = contenuto.get(f) ?? { ps: [] };
  const righeImp = [];
  for (const [nome, riga] of Object.entries(ESTERNI)) if (usa.get(f).has(nome)) righeImp.push(riga);
  const daFile = imp.get(f);
  const fonti = f === TUTTI ? ['details/index.js', ...LUOGHI.map(([g]) => g)] : filePerOrdine;   // tutti.js: Details, poi i luoghi in ordine
  for (const g of fonti) if (daFile.has(g)) righeImp.push(`import { ${daFile.get(g).sort().join(', ')} } from '${rel(f, g)}';`);
  if (f === MAIN) {
    // main importa per effetto i file che nessuno importa (i mezzi che si registrano, i luoghi di Details), nell'ordine del monolite
    const importati = new Set([...imp.values()].flatMap((m) => [...m.keys()]));
    for (const g of filePerOrdine) if (g !== MAIN && !importati.has(g) && !daFile.has(g)) righeImp.push(`import '${rel(f, g)}';`);
  }
  const sezs = [...new Set(ps.map((p) => p.sez))];
  const intest = f === MAIN && passo !== '5c' && passo !== '6'
    ? `// Il resto del modulo del vecchio index.html unico, non ancora diviso (refactor v2, passo ${passo}): sezioni ${sezs.join(', ')}.`
    : est && !ps.length
      ? `// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.`
      : f === TUTTI ? '// Details: unisce al nucleo (details/index.js) i metodi dei luoghi (refactor v2, passo 6, generato da tools/spezza.mjs).'
      : `// Sezion${sezs.length > 1 ? 'i' : 'e'} ${sezs.join(', ')} del vecchio index.html unico, divis${sezs.length > 1 ? 'e' : 'a'} con tools/spezza.mjs (refactor v2, passo ${FILE.find(([, g]) => g === f)?.[0] ?? passo}).`;
  let corpo = ps.map((p) => p.testo).join('');
  if (est) corpo += `${ps.length ? '\n' : ''}/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */\nconst ${est.nome} = {\n${est.membri.join('')}};\n`;
  if (f === TUTTI) {
    corpo = '/** Aggiunge a Details i metodi dei luoghi, copiando i descrittori (un getter resta un getter). */\n'
      + 'const estendi = (...gruppi) => { for (const m of gruppi) Object.defineProperties(Details, Object.getOwnPropertyDescriptors(m)); };\n\n'
      + `estendi(\n${LUOGHI.map(([g]) => estensioni.find((e) => e.file === g)).filter(Boolean).map((e) => `  ${e.nome},`).join('\n')}\n);\n`;
  }
  corpo = corpo.replace(/\n+$/, '\n');
  const esporta = [...serve.get(f)].sort();
  const testo = `${intest}\n${righeImp.length ? `${righeImp.join('\n')}\n` : ''}\n${corpo.replace(/^\n+/, '')}${esporta.length ? `\nexport { ${esporta.join(', ')} };\n` : ''}`;
  out.set(f, testo);
}

// controlli: ogni nome di primo livello è dichiarato una volta sola; nessun file usa un nome che non ha
const tot = [...out.values()].reduce((s, t) => s + t.length, 0);
console.log(`istruzioni ${pezzi.length}, nomi ${nomiDi.size}, file ${out.size}, ${(tot / 1024).toFixed(0)} KB di codice (prima ${(src.length / 1024).toFixed(0)} KB)`);
for (const f of filePerOrdine) console.log(`  src/${f.padEnd(24)} ${String(out.get(f).split('\n').length).padStart(6)} righe · importa da ${imp.get(f).size} file · esporta ${serve.get(f).size} nomi`);
if (PROVA) process.exit(0);

// scrive src/ (solo i file della tabella e main.js) e index.html
const generati = new Set([...FILE.map(([, f]) => f), ...LUOGHI.map(([f]) => f), TUTTI, MAIN]);
for (const f of generati) { const p = path.join(ROOT, 'src', f); if (!out.has(f) && fs.existsSync(p)) fs.rmSync(p); }
for (const [f, t] of out) { const p = path.join(ROOT, 'src', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
// il riquadro in testa alla pagina non dice più «un unico file» (passo 8)
const RIQUADRO = [
  "  ║  Pagina del diorama. Il codice è in src/ (moduli ES nativi, Three.js   ║",
  "  ║  da CDN), i dati in dati/ (JSON caricati all'avvio): nessuna build.    ║",
  "  ║  Geometria procedurale su dati reali (vie, edifici, torrente)          ║",
  "  ║  da © OpenStreetMap contributors (ODbL) via Overture Maps.             ║",
  "  ║  Quote: Copernicus WorldDEM-30 © DLR e.V., © Airbus DS (Copernicus).   ║",
  "  ║  Nessun modello né texture: low-poly, flatShading, tutto procedurale.  ║",
  "  ║  Documento di progetto: docs/DESIGN.md (architettura: sezione 1b)      ║"
].join('\n');
const nuovo = `${html.slice(0, m0)}<script type="module" src="./src/main.js"></script>${html.slice(m1 + CHIUDI.length)}`
  .replace(/^ *║ *Un unico file:[^\n]*\n(?:[^\n]*\n)*? *║ *Documento di progetto:[^\n]*$/m, RIQUADRO);
fs.writeFileSync(path.join(ROOT, 'index.html'), nuovo);
// passo 7: versioni dei dati e precaricamento, come dopo ogni modifica
const { stato } = await import('./precarica.mjs');
const st = stato(ROOT);
if (!st.aggiornato) st.scrivi();
console.log(`scritti src/ e index.html (precaricati ${st.dati.length} file di dati e ${st.moduli.length} moduli)`);
