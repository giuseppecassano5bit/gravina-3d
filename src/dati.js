// Sezione 3 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import { Plane } from './util.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 3. DATI REALI (generati) E DATI CURATI
 *
 *    Il blocco GEO (dati/geo.json dal refactor v2) è prodotto da tools/genera_dati.py a partire da
 *    Overture Maps (© OpenStreetMap contributors, ODbL). Contiene, in metri
 *    locali [est, nord]:
 *      names     nomi di vie ed edifici (indicizzati)
 *      nodes     incroci reali (coppie piatte e,n)
 *      edges     vie: [nodoA, nodoB, classe, nome, flag, polilinea piatta, larghezza]
 *                classe: 0 secondaria, 1 terziaria, 2 residenziale,
 *                        3 zona residenziale, 4 pedonale, 5 sentiero
 *                flag: 1 ponte, 2 pedonale nella realtà, 4 inversione a goccia
 *                larghezza: carreggiata in metri, ristretta nei vicoli stretti
 *      buildings edifici: [tipo, nome, altezza (0 = ignota), anelli piatti]
 *                tipo: 0 casa, 1 chiesa, 2 cattedrale, 3 tettoia, 4 condominio, 5 pubblico
 *                Le sagome sono già ritagliate lungo le carreggiate: nessuna casa sulla strada.
 *                (solo il centro storico, zona Z0; la città moderna è in `city`)
 *      arches    archi sulle vie (corpi sopraelevati reali): [nome, larghezza via, sagoma piatta]
 *      river     corso del Torrente La Gravina, con la quota del letto in riverY
 *      rims      ciglio del canyon, lato città (east) e lato Botromagno (west)
 *      cliffs, walls, views, bridges, areas, places: morfologia e luoghi del centro storico
 *    Città moderna (zona Z1) e campagna (Z2), in forma compatta (vedi CODEC):
 *      deco      vie cieche reali, da guardare: [classe, nome, flag, larghezza, polilinea]
 *                flag delle vie: 8 sterrato, 16 via urbana con marciapiedi
 *      city      edifici: tipo, nome + 1, altezza in dm, anelli a passo di 0,25 m
 *      dem       quote reali (DTM Regione Puglia; Copernicus GLO-30 fuori dai fogli) a passo di 30 m, in quarti di metro
 *                rispetto a meta.quota0; cover: uso del suolo a passo di 15 m (COVER)
 *      rails     binari FAL e RFI: [scartamento 0 ridotto / 1 ordinario, ponte, polilinea, profilo [progressiva, quota, …],
 *                trincea [da, a] in progressiva o null] (dati/opere.json, tools/opere.py)
 *      testate   quote delle testate dei ponti delle vie [est, nord, quota] (dati/opere.json)
 *      pois      luoghi con nome da OpenStreetMap: [est, nord, nome, tipo, id OSM, Wikidata]
 * ═══════════════════════════════════════════════════════════════════════ */
/**
 * Refactor v2 (passi 3 e 4): i dati generati e i fronti rilevati non stanno più qui ma in dati/*.json, caricati con fetch() all'avvio
 * (Dati.carica, in main) e copiati nelle costanti di sempre, così il resto del codice non cambia.
 *   dati/geo.json          GEO                       tools/genera_dati.py
 *   dati/quote.json        GEO.dem, GEO.fini         tools/genera_dati.py (griglie delle quote: larga e fini per zolla, branch quote-dtm)
 *   dati/opere.json        GEO.rails, GEO.testate    tools/genera_dati.py con tools/opere.py (binari, ponti e rilevati, branch quote-dtm)
 *   dati/ctr.json          CTR_ALTEZZE, CTR_UNITA    tools/ctr_puglia.py (Regione Puglia, CTR 1:5000)
 *   dati/case-foto.json    FOTO_CASE                 tools/foto_case.py (Foto 4 del committente: case del ponte e del Belvedere)
 *   dati/earth-tetti.json  EARTH_TETTI               tools/earth_tetti.py (viste zenitali di Google Earth 3D)
 *   dati/ctr-zone.json     CTR_ZONE                  a mano (zone della staffetta Earth), letto anche da ctr_puglia.py
 *   dati/edifici.json      EDIFICI                   a mano (edifici misurati uno per uno: gronda, tetto, quota)
 *   dati/prospetti.json    PROSPETTI                 fronti rilevati su Street View (passo 4; tools/facciata.mjs aggiungi)
 * Prima di Dati.carica() le costanti sono vuote: nessun codice le legge mentre il modulo si valuta.
 */
const GEO = {};
const CTR_ALTEZZE = [], CTR_UNITA = [], EARTH_TETTI = [], CTR_ZONE = [], EDIFICI = [], PROSPETTI = [], FOTO_CASE = { zona: [0, 0, 0, 0], case: [], fronti: [], quote: [], aggiunte: [] };
const Dati = {
  file: { geo: 'dati/geo.json?v=9dec59546f', opere: 'dati/opere.json?v=0405601f6c', quote: 'dati/quote.json?v=ccf8eec8d4', ctr: 'dati/ctr.json?v=e827128472', tetti: 'dati/earth-tetti.json?v=227e965b3d', zone: 'dati/ctr-zone.json?v=d35237d04c', edifici: 'dati/edifici.json?v=b54962a0db', foto: 'dati/case-foto.json?v=a22fab0bac', prospetti: 'dati/prospetti.json?v=f8191ed42e' },
  /** Dati divisi per zolla, caricati all'avvio (tools/zolle.py): l'elenco lo scrive tools/precarica.mjs da geo.json. */
  fileZolle: ['dati/zolle/citta.json?v=51edff6205', 'dati/zolle/pip.json?v=a9c841c3ff', 'dati/zolle/bosco.json?v=e193608d2d', 'dati/zolle/vivaio.json?v=da6db339fb', 'dati/zolle/porta-est.json?v=8988872b00', 'dati/zolle/nord-ovest.json?v=b2128581cc', 'dati/zolle/cave-sud.json?v=220cbd754f'],
  _richiesta: null,
  /** Fa partire le richieste, tutte insieme e una volta sola. */
  richiedi() {
    const scarica = async (f) => {
      const r = await fetch(new URL(f, document.baseURI));
      if (!r.ok) throw Object.assign(new Error(`${f}: ${r.status} ${r.statusText}`), { name: 'DatiMancanti' });
      return r.json();
    };
    return (this._richiesta ??= Promise.all([
      Promise.all(Object.entries(this.file).map(async ([k, f]) => [k, await scarica(f)])).then(Object.fromEntries),
      Promise.all(this.fileZolle.map(scarica)),
    ]).then(([d, zolle]) => ({ ...d, zolle })));
  },
  /** Metri (est, nord) dall'origine di Gravina (GEO.meta.origine) a quella di un file di zolla: oggi zero per tutte. */
  scarto([lat, lon]) {
    const [lat0, lon0] = GEO.meta.origine;
    return [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 111132];
  },
  /** Aspetta i dati e li mette nelle costanti di sempre. */
  async carica() {
    const d = await this.richiedi();
    Object.assign(GEO, d.geo, {
      dem: d.quote.dem,
      fascia: d.quote.fascia ?? null,          // canyon a nord-ovest e a sud: scarti del DTM grezzo a 7,5 m (Relief)
      boschi: d.quote.boschi ?? null,          // zone reali del bosco: scarti che danno il rilievo del DTM, a 15 m (Relief)
      ripe: d.quote.ripe ?? null,              // canyon a sud: le ripe delle linee quotate della CTR, a 3,75 m (Relief)
      rails: d.opere.binari.map((b) => [b.scartamento === 1435 ? 1 : 0, b.ponte ? 1 : 0, b.asse, b.profilo, b.trincea ?? null]),
      testate: d.opere.vie.flatMap((v) => v.testate),
    });
    decodificaGEO();
    // le griglie fini: quelle rimaste in quote.json (zolle a richiesta) e quelle dei file di zolla, riportate su Gravina
    GEO.fini = [...(d.quote.fini ?? []), ...d.zolle.flatMap((f) => {
      const [de, dn] = this.scarto(f.origine);
      return (f.quote?.fini ?? []).map((g) => ({ ...g, e0: g.e0 + de, n0: g.n0 + dn }));
    })];
    for (const f of d.zolle) if (DATA.zolle().find((z) => z.id === f.id)?.avvio) DATA.aggiungiEdifici(f);
    CTR_ALTEZZE.push(...d.ctr.altezze);
    CTR_UNITA.push(...d.ctr.unita);
    EARTH_TETTI.push(...d.tetti.tetti);
    CTR_ZONE.push(...d.zone.zone.map((z) => z.zona));
    EDIFICI.push(...d.edifici.edifici);
    Object.assign(FOTO_CASE, d.foto);
    PROSPETTI.push(...d.prospetti.prospetti.map(({ nota, ...riga }) => riga));   // le note (quasi 200 mila caratteri) non servono a disegnare
    this._richiesta = null;   // i file grezzi (con le note dei prospetti e le stringhe già decodificate) si possono liberare
  },

  /*
   * Zolle a richiesta (`avvio: false` in GEO.meta.elenco_zolle, tools/zolle.py): il file si chiede quando serve un loro
   * riquadro (Tiles.build); arrivano gli edifici. Vie e quote sono sempre tutte all'avvio. Oggi tutte le zolle sono
   * all'avvio: il percorso lo prova tools/test/richiesta.mjs.
   */
  arrivate: new Map(),
  _chieste: new Map(),
  /** Chiamata da main: (zolla, edifici nuovi) quando arriva il file di una zolla a richiesta, prima che i suoi riquadri si costruiscano. */
  quandoArriva: null,
  /** Vero se i dati della zolla sono già qui (sempre, per le zolle caricate all'avvio, senza file proprio e fuori dalle zolle). */
  pronta(z) { return !z || z.dati === 'geo' || z.avvio || this.arrivate.has(z.id); },
  /** Chiede i dati della zolla, una volta sola; la promessa si risolve quando sono arrivati. */
  chiediZolla(z) {
    if (this.pronta(z)) return Promise.resolve();
    return (this._chieste.get(z.id) ?? this._chieste.set(z.id, fetch(new URL(`dati/${z.dati}${z.v ? `?v=${z.v}` : ''}`, document.baseURI))
      .then((r) => { if (!r.ok) throw new Error(`dati/${z.dati}: ${r.status}`); return r.json(); })
      .then((j) => {
        const nuovi = DATA.aggiungiEdifici(j);
        this.quandoArriva?.(z, nuovi);
        this.arrivate.set(z.id, j);                            // per ultima: da qui i riquadri della zolla si possono costruire
      })
      .catch((e) => { this._chieste.delete(z.id); console.warn('[Dati] zolla', z.id, e.message); })).get(z.id));
  },
};
// Le richieste partono subito, mentre il resto del modulo si valuta (da file:// niente: lo spiega la riga di stato).
if (location.protocol !== 'file:') Dati.richiedi().catch(() => {});   // l'errore lo raccoglie main, in Dati.carica

/**
 * Lettore dei dati compatti di GEO: interi con segno, 5 bit per carattere più un bit di
 * "continua" (la funzione varint di tools/genera_dati.py).
 */
const CODEC = (() => {
  const LUT = new Int8Array(128);
  [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'].forEach((c, i) => { LUT[c.charCodeAt(0)] = i; });
  return {
    reader(s) {
      let i = 0;
      return {
        get done() { return i >= s.length; },
        int() {
          let v = 0, mul = 1, c;
          do { c = LUT[s.charCodeAt(i++)]; v += (c & 31) * mul; mul *= 32; } while (c & 32);
          return v % 2 ? -(v + 1) / 2 : v / 2;
        },
      };
    },
  };
})();

/**
 * Nodi, vie, vie decorative ed edifici del centro storico arrivano compatti (a 0,1 m, senza
 * perdite): qui tornano subito alle righe di sempre, così il resto del codice non cambia.
 * Dal refactor v2 la chiama Dati.carica, appena arrivato dati/geo.json.
 */
function decodificaGEO() {
  if (typeof GEO.edges !== 'string') return;
  const line = (r) => {
    const n = r.int(), out = [];
    let x = r.int(), y = r.int();
    out.push(x / 10, y / 10);
    for (let i = 1; i < n; i++) { x += r.int(); y += r.int(); out.push(x / 10, y / 10); }
    return out;
  };
  const rows = (s, row) => { const r = CODEC.reader(s), out = []; while (!r.done) out.push(row(r)); return out; };
  const head = (r, k) => Array.from({ length: k }, () => r.int());
  GEO.nodes = line(CODEC.reader(GEO.nodes));
  GEO.edges = rows(GEO.edges, (r) => { const [a, b, cls, name, flags, w] = head(r, 6); return [a, b, cls, name, flags, line(r), w / 10]; });
  GEO.deco = rows(GEO.deco, (r) => { const [cls, name, flags, w] = head(r, 4); return [cls, name, flags, w / 10, line(r)]; });
  GEO.buildings = rows(GEO.buildings, (r) => {
    const [kind, name, h, k] = head(r, 4);
    return [kind, name, h / 10, Array.from({ length: k }, () => line(r))];
  });
}

/** Uso del suolo nella griglia `GEO.cover` (tools/genera_dati.py, COVER). */
const COVER = { CAMPAGNA: 0, CITTA: 1, PARCO: 2, BOSCO: 3, CAMPO: 4, ULIVETO: 5, INDUSTRIA: 6, CIMITERO: 7, SPORT: 8, PIAZZA: 9, MACCHIA: 10, CAVA: 11, QUERCE: 12, BRUCIATO: 13, FITTO: 14, ROCCIA: 15, VIGNA: 16, FILARI: 17, GERBIDO: 18 };

/** Accesso comodo ai dati generati. */
const DATA = {
  name: (i) => (i >= 0 ? GEO.names[i] : null),

  /** Edifici della città moderna: { index, kind, name, height, rings, bb, c }, nell'ordine dell'elenco intero. */
  _city: [],
  city() { return this._city; },
  /**
   * Aggiunge gli edifici di un file di zolla (formato in tools/zolle.py) e li restituisce. `index` è il posto nell'elenco
   * intero: fa da seme all'aspetto delle case, quindi non dipende da quali zolle sono arrivate.
   */
  aggiungiEdifici(f) {
    const [de, dn] = Dati.scarto(f.origine), e0 = f.base[0] + de, n0 = f.base[1] + dn, q = f.edifici.q;
    const posti = CODEC.reader(f.edifici.indici), r = CODEC.reader(f.edifici.dati), nuovi = [];
    let index = 0;
    while (!r.done) {
      index += posti.int();
      const kind = r.int(), name = f.edifici.nomi[r.int() - 1] ?? null, height = r.int() / 10, rings = [];
      for (let k = r.int(); k > 0; k--) {
        const n = r.int(), ring = [];
        let x = r.int(), y = r.int();
        ring.push([e0 + x * q, n0 + y * q]);
        for (let i = 1; i < n; i++) { x += r.int(); y += r.int(); ring.push([e0 + x * q, n0 + y * q]); }
        rings.push(ring);
      }
      nuovi.push({ index, kind, name, height, rings, bb: Plane.bbox(rings[0]), c: Plane.centroid(rings[0]) });
    }
    this._city.push(...nuovi);
    this._city.sort((a, b) => a.index - b.index);
    return nuovi;
  },
  /**
   * Fase 4, blocco 8: le zolle descritte nei dati (`GEO.meta.elenco_zolle`, da tools/genera_dati.py): { id, nome, tipo
   * ('citta', 'pip', 'bosco'), scala ('reale', 'compressa'), box [est min, est max, nord min, nord max], dati }. Con dati vecchi
   * senza elenco: una zolla per rettangolo di `GEO.meta.zolle`, la prima è la città.
   */
  zolle() {
    return (this._zolle ??= GEO.meta.elenco_zolle ?? (GEO.meta.zolle ?? [GEO.meta.area]).map((box, k) => ({ id: `z${k}`, nome: '', tipo: k ? 'altro' : 'citta', scala: 'reale', box, dati: 'geo' })));
  },
  /** La zolla che contiene il punto (e, n), allargata di `pad` m (bordi compresi; la prima dell'elenco vince), o null fuori. */
  zolla(e, n, pad = 0) {
    for (const z of this.zolle()) {
      const [a, b, c, d] = z.box;
      if (e >= a - pad && e <= b + pad && n >= c - pad && n <= d + pad) return z;
    }
    return null;
  },
  /** Il tipo della zolla che contiene il punto ('citta', 'pip', 'bosco'), o null fuori dalle zolle. */
  tipoZolla(e, n) {
    const tipo = this.zolla(e, n)?.tipo ?? null;
    // coda 04: le cave e Contrada Cozzarolo stanno nei due riquadri del bosco senza strada compressa: lì è ancora città
    return tipo === 'bosco' && e < 360 && n > -1380 ? 'citta' : tipo;
  },
  /** Coppie [est, nord] da un array piatto. */
  pairs(flat) {
    const out = [];
    for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
    return out;
  },
  /** Primo edificio con quel nome. */
  building(name) {
    const idx = GEO.names.indexOf(name);
    return idx < 0 ? null : GEO.buildings.find((b) => b[1] === idx) ?? null;
  },
  /** Posizione di un luogo (edificio, anche della città moderna, o punto d'interesse) con quel nome. */
  locate(name) {
    const b = this.building(name);
    if (b) return Plane.centroid(this.pairs(b[3][0]));
    const c = this.city().find((x) => x.name === name);
    if (c) return c.c;
    const idx = GEO.names.indexOf(name);
    const p = GEO.places.find((x) => x[2] === idx) ?? GEO.pois.find((x) => x[2] === idx);
    return p ? [p[0], p[1]] : null;
  },
};

/**
 * Monumenti e luoghi: etichette 3D e schede didattiche.
 *  - ref:  nome dell'edificio o del luogo nei dati (la posizione viene da lì)
 *  - at:   in alternativa, posizione [est, nord]
 *  - card: false = solo etichetta, senza scheda
 *  - rock: chiesa scavata nella roccia: la sagoma dei dati diventa lo sperone di tufo
 * I testi riportano solo fatti verificati su fonti pubbliche (vedi README).
 */
const LANDMARKS = [
  {
    id: 'duomo', name: 'Cattedrale di Santa Maria Assunta', ref: 'Cattedrale', kicker: 'Piazza Benedetto XIII · dal 1092', radius: 50,
    en_name: 'Cathedral of Santa Maria Assunta', en_kicker: 'Piazza Benedetto XIII · since 1092',
    text: 'Voluta nel 1092 dal normanno Umfrido d’Altavilla, fu ricostruita dopo l’incendio e il terremoto del 1456. Il portale maggiore è a ovest, sotto il rosone a ventiquattro raggi con l’Assunta; un secondo ingresso si apre sul fianco sud, verso la piazza. Il campanile ha la cupola a cipolla del 1698. Basilica minore dal 1993.',
    en_text: 'Commissioned in 1092 by the Norman Humphrey of Hauteville, it was rebuilt after the fire and earthquake of 1456. The main portal faces west beneath a 24-spoke rose window depicting the Assumption; a second entrance opens along the southern flank facing the square. The bell tower features an onion dome dating from 1698. Designated a minor basilica in 1993.',
  },
  {
    id: 'belvedere', name: 'La Gravina', at: [-27, 19], kicker: 'Belvedere della Cattedrale', radius: 32,
    en_name: 'The Gravina Canyon', en_kicker: 'Cathedral Belvedere',
    text: 'Il canyon che dà il nome alla città, scavato nel calcare e nel tufo dal torrente Gravina. Sulle sue pareti si aprono grotte e chiese rupestri.',
    en_text: 'The dramatic canyon that gives the city its name, carved into limestone and calcarenite tufo by the Gravina stream. Caves and rock churches open in its walls.',
  },
  {
    id: 'purgatorio', name: 'Chiesa del Purgatorio', ref: 'Santa Maria del Suffragio', kicker: 'Piazza Notar Domenico · dal 1649', radius: 34,
    en_name: 'Church of the Purgatorio', en_kicker: 'Piazza Notar Domenico · since 1649',
    text: 'Voluta dai duchi Ferdinando III Orsini e Giovanna Frangipane della Tolfa, genitori di papa Benedetto XIII. Sul timpano spezzato del portale giacciono due scheletri; i pilastri, fatti di torri sovrapposte (lo stemma dei Frangipane), poggiano sugli orsi degli Orsini.',
    en_text: 'Commissioned by Duke Ferdinando III Orsini and Giovanna Frangipane della Tolfa, parents of Pope Benedict XIII. Two sculpted skeletons lie on the broken pediment above the portal; pilasters of stacked towers (the Frangipane emblem) rest on carved Orsini bears.',
  },
  {
    id: 'orsini', name: 'Palazzo Ducale Orsini', ref: 'Palazzo Ducale Orsini', kicker: 'Piazza della Repubblica', radius: 38,
    en_name: 'Orsini Ducal Palace', en_kicker: 'Piazza della Repubblica',
    text: 'Residenza dei duchi Orsini, signori di Gravina, affacciata su Piazza della Repubblica, il cuore della città.',
    en_text: 'The historic residence of the Orsini dukes, rulers of Gravina, overlooking Piazza della Repubblica, the heart of the town.',
  },
  {
    id: 'gesu', name: 'Chiesa del Gesù', ref: 'Chiesa del Gesù', kicker: 'Santissimo Nome di Gesù · 1645', radius: 26,
    en_name: 'Church of the Gesù', en_kicker: 'Holy Name of Jesus · 1645',
    text: 'Fu eretta nel 1645, per volontà testamentaria di Balsamo Lupi, trasformando due stalle a pianterreno e due stanze del Palazzo Lupi. Oggi è sconsacrata e ospita la confraternita di San Michele Arcangelo.',
    en_text: 'Built in 1645 through the bequest of Balsamo Lupi by converting ground-floor stables and two chambers of Palazzo Lupi. Now deconsecrated, it is home to the confraternity of Saint Michael the Archangel.',
  },
  {
    // Blocco N7 / 4.10: Cinema Teatro Mastrogiacomo (Piazza Arcangelo Scacchi 23); fonti nel README
    id: 'mastrogiacomo', name: 'Cinema Teatro Mastrogiacomo', at: [422.9, 41.0], kicker: 'Piazza Scacchi 23 · aperto nel 1927', radius: 26,
    en_name: 'Mastrogiacomo Cinema Theatre', en_kicker: 'Piazza Scacchi 23 · opened in 1927',
    text: 'Il primo teatro di Gravina: lo volle il cavaliere Michele Mastrogiacomo, che avviò i lavori nel 1923 su progetto dell’ingegnere Francesco De Martino e lo inaugurò nel 1927, in stile liberty, in tufo fuori e in legno dentro, con platea, palchi e loggione. Nel 1939 un’ordinanza vietò le strutture di legno nei locali pubblici: il teatro fu demolito e ricostruito in cemento armato, il primo della città, e riaprì nel 1941 con sei palchi laterali. È questa la facciata che si vede ancora sulla piazza. Rimodernato nel 1975, ha chiuso nel 1995.',
    en_text: 'Gravina’s first theatre, built by Cavaliere Michele Mastrogiacomo: work began in 1923 to a design by engineer Francesco De Martino and it opened in 1927 in Liberty style, tufo outside and timber inside, with stalls, boxes and gallery. A 1939 ordinance banned timber structures in public venues, so it was demolished and rebuilt in reinforced concrete, the town’s first, reopening in 1941 with six side boxes. That is the facade still standing on the square. Modernised in 1975, it closed in 1995.',
  },
  {
    // Blocco N7 / 4.10: Cinema Teatro Centrone (Via Alcide De Gasperi 14, lato ovest); fonti nel README
    id: 'centrone', name: 'Cinema Teatro Centrone', at: [374.9, -182.3], kicker: 'Via De Gasperi 14 · inaugurato nel 1947', radius: 36,
    en_name: 'Centrone Cinema Theatre', en_kicker: 'Via De Gasperi 14 · opened in 1947',
    text: 'Lo volle Leonardo Centrone, di Grumo Appula, operaio diventato titolare di cave di tufo; lo costruì l’impresa di Girolamo Candido e fu inaugurato il 6 gennaio 1947. La facciata tardo-liberty color ocra è simmetrica, con i due corpi laterali sporgenti, la loggia con la balaustra su due colonne doriche e in alto una grande apertura vetrata nella cornice di pietra. Con i suoi 2.000 posti è stato per decenni il più grande cinema-teatro del barese: sul palco Domenico Modugno, Francesco De Gregori, Riccardo Cocciante e i New Trolls. Ha chiuso nel 1990.',
    en_text: 'Built for Leonardo Centrone of Grumo Appula, a labourer who became the owner of tufo quarries, by the firm of Girolamo Candido, it opened on 6 January 1947. The ochre late-Liberty facade is symmetrical, with two projecting side blocks, a balustraded loggia on two Doric columns and a large glazed opening in a stone frame above. With 2,000 seats it was for decades the largest cinema-theatre in the Bari area, hosting Domenico Modugno, Francesco De Gregori, Riccardo Cocciante and the New Trolls. It closed in 1990.',
  },
  {
    // Blocco N7 / 4.10: Teatro Vida (Via Giardini 57, lato est; Street View ottobre 2025)
    id: 'teatrovida', name: 'Teatro Vida', at: [450.3, 489.7], kicker: 'Via Giardini 57 · teatro e formazione', radius: 32,
    en_name: 'Vida Theatre', en_kicker: 'Via Giardini 57 · theatre and training',
    text: 'Piccolo teatro con la sua scuola, «teatro e formazione» come dice l’insegna, al piano terra di una palazzina di Via Giardini: l’ingresso vetrato sotto la tenda bianca e l’insegna nera a lettere verdi, con la palma e la bacheca degli spettacoli nell’aiuola davanti.',
    en_text: 'A small theatre with its own school, “theatre and training” as its sign says, on the ground floor of an apartment block in Via Giardini: a glazed entrance under a white awning and a black sign with green letters, with a palm tree and the show board in the flowerbed in front.',
  },
  {
    id: 'santomasi', name: 'Museo Pomarici Santomasi', ref: 'Museo e Biblioteca Ettore Pomarici Santomasi', kicker: 'Via Museo · palazzo nobiliare e pinacoteca', radius: 30,
    en_name: 'Pomarici Santomasi Museum', en_kicker: 'Via Museo · noble palace & art gallery',
    text: 'Palazzo del Seicento dei Pomarici Santomasi. Nel 1917, alla morte dell’ultimo discendente, Ettore Pomarici Santomasi, palazzo e azienda agricola furono lasciati al Comune, e nel 1920, per suo testamento, nacque la fondazione, con un museo, una pinacoteca e una biblioteca. Custodisce armi, dipinti, ceramiche, monete e reperti archeologici e, al piano terra, la cripta bizantina della chiesa di San Vito Vecchio ricostruita, con affreschi della fine del Duecento.',
    en_text: 'A 17th-century palace of the Pomarici Santomasi family. In 1917, on the death of the last descendant, Ettore Pomarici Santomasi, the palace and the farm were left to the town, and in 1920, under his will, the foundation was born, with a museum, a picture gallery and a library. It holds weapons, paintings, ceramics, coins and archaeological finds and, on the ground floor, the reconstructed Byzantine crypt of the church of San Vito Vecchio, with frescoes from the late 13th century.',
  },
  {
    id: 'santalucia', name: 'Santa Lucia', at: [3.9, 123.4], ref: 'Chiesa Rupestre Santa Lucia', kicker: 'Rione Piaggio · chiesa rupestre', radius: 30,
    en_name: 'Church of Santa Lucia', en_kicker: 'Piaggio District · rock church',
    text: 'Piccola chiesa rupestre del rione Piaggio, uno dei due rioni medievali scavati nel tufo lungo la gravina.',
    en_text: 'A small rock-hewn church nestled in the Piaggio district, one of two medieval cave quarters carved into the tufo cliffs of the canyon.',
  },
  {
    id: 'santasofia', name: 'Santa Sofia', ref: 'Chiesa di Santa Sofia', kicker: 'Mausoleo di Angela Castriota Skanderbeg', radius: 28,
    en_name: 'Church of Santa Sofia', en_kicker: 'Mausoleum of Angela Castriota Scanderbeg',
    text: 'Chiesa antica, già dell’età bizantina, a fine Quattrocento divenne il centro della comunità albanese. La duchessa Angela Castriota Skanderbeg, nipote dell’eroe albanese e moglie di Ferdinando I Orsini, la fece ampliare: dentro c’è il suo mausoleo in marmo di Carrara. Nel 1539 vi fu aggiunto un monastero di clarisse.',
    en_text: 'An ancient church dating back to Byzantine times that became the spiritual hub of the local Albanian community in the late 15th century. Duchess Angela Castriota Scanderbeg, niece of the Albanian national hero and wife of Ferdinando I Orsini, expanded it: her marble mausoleum rests inside. A Poor Clares convent was added in 1539.',
  },
  {
    id: 'sanfrancesco', name: 'San Francesco', ref: 'Chiesa San Francesco', kicker: 'Campanile del 1766 · circa 40 m', radius: 32,
    en_name: 'Church of San Francesco', en_kicker: '1766 bell tower · approx. 40 m',
    text: 'Secondo la tradizione la fondò lo stesso San Francesco, di passaggio a Gravina; un convento francescano è già citato in una bolla di Bonifacio VIII del 1300. Fu ricostruita più grande dopo il terremoto del 1456. Il campanile, alzato dai frati nel 1766, sale per tre ordini fino a circa 40 metri.',
    en_text: 'According to tradition, it was founded by Saint Francis of Assisi himself during his travels through Gravina; a Franciscan friary is documented as early as a 1300 papal bull of Boniface VIII. Rebuilt on a grander scale after the 1456 earthquake, its three-tiered bell tower was erected in 1766, rising nearly 40 metres.',
  },
  {
    id: 'santateresa', name: 'Santa Teresa', ref: 'Santa Teresa', kicker: 'Carmelitane scalze · 1699', radius: 26,
    en_name: 'Church of Santa Teresa', en_kicker: 'Discalced Carmelites · 1699',
    text: 'Era l’antica parrocchia di San Matteo: prese il nome di Santa Teresa quando il vescovo Marcello Cavalieri fondò il monastero delle carmelitane scalze, istituito nel 1699.',
    en_text: 'Formerly the ancient parish of San Matteo, it was dedicated to Saint Teresa when Bishop Marcello Cavalieri established the adjacent monastery of Discalced Carmelites in 1699.',
  },
  { id: 'addolorata', name: 'Addolorata', ref: "Chiesa Madonna dell'Addolorata", card: false },
  {
    id: 'sotterranea', name: 'Gravina Sotterranea', at: [146, -56], kicker: 'Rione Piaggio · la città sotto la città', radius: 28,
    en_name: 'Underground Gravina', en_kicker: 'Piaggio District · city beneath the city',
    text: 'In Via Meucci 10 ha sede l’associazione Gravina Sotterranea, che accompagna i visitatori nel reticolo di ambienti e cunicoli scavati sotto il centro storico.',
    en_text: 'Via Meucci 10 is the home of the Gravina Sotterranea association, which guides visitors through the network of rooms and tunnels dug beneath the old town.',
  },
  {
    // Blocco N7: Biblioteca Finia
    id: 'finia', name: 'Biblioteca Finia', at: [106, -24], kicker: 'Piazza Benedetto XIII · fondata nel 1686', radius: 24,
    en_name: 'Finia Library', en_kicker: 'Piazza Benedetto XIII · founded in 1686',
    text: 'La fondò nel 1686 il cardinale Vincenzo Maria Orsini, allora arcivescovo di Benevento e dal 1724 papa Benedetto XIII, come esecutore testamentario del vescovo di Gravina Domenico Cennini, morto due anni prima. Conserva oltre 15.000 volumi, tra cui 12 incunaboli e circa 430 edizioni del Cinquecento. Sulla facciata, sotto l’orologio, la scritta «Biblioteca Finia».',
    en_text: 'Founded in 1686 by Cardinal Vincenzo Maria Orsini, then Archbishop of Benevento and from 1724 Pope Benedict XIII, as executor of the will of Domenico Cennini, Bishop of Gravina, who had died two years earlier. It holds over 15,000 volumes, including 12 incunabula and about 430 sixteenth-century editions. On the facade, below the clock, the inscription “Biblioteca Finia”.',
  },
  {
    id: 'pellicciari', name: 'Piazza Pellicciari', ref: 'Piazza Giuseppe Pellicciari', kicker: 'Porta del rione Fondovito', radius: 30,
    en_name: 'Piazza Pellicciari', en_kicker: 'Gateway to the Fondovito District',
    text: 'Da qui una scalinata attraversa il rione medievale di Fondovito e scende fino alla chiesa rupestre di San Michele.',
    en_text: 'A stone stairway descends from this square through the medieval Fondovito quarter to the cave church of San Michele delle Grotte.',
  },
  { id: 'fondovico', name: 'Piazzetta Fondovico', at: [-18, -121], card: false },    // OSM w385177566, un prato
  {
    id: 'hortus', name: 'Hortus', at: [-35, -234], via: [26.9, -244.7], radius: 25, kicker: 'Il paesaggio e la cultura',
    en_name: 'Hortus Community Garden', en_kicker: 'Landscape & Culture',
    text: 'Spazio verde condiviso e giardino sociale recuperato nel rione Fondovico, terrazzato sui pendii che guardano il canyon della gravina. Nato come progetto di rigenerazione urbana e orto comunitario, ospita eventi culturali e artistici valorizzando il paesaggio rupestre.',
    en_text: 'A shared community garden and social green space restored in the Fondovico quarter, terraced along the slopes overlooking the ravine. Born as an urban regeneration project, it hosts cultural and artistic events celebrating the rock landscape.',
  },
  {
    id: 'settecamere', name: 'Sette Camere', ref: 'Complesso rupestre delle Sette Camere', kicker: 'Complesso rupestre · Alto Medioevo', radius: 36,
    en_name: 'Seven Chambers Cave Complex', en_kicker: 'Rock complex · Early Middle Ages',
    text: 'Sul versante di Botromagno, di fronte al Fondovito, una fila di grotte scavate dall’uomo in un banco di tufo, presumibilmente negli ultimi secoli dell’Alto Medioevo.',
    en_text: 'On the western slopes of Botromagno facing Fondovito, a series of human-hewn caves carved into the tufo rock face, likely dating back to the late Early Middle Ages.',
  },
  {
    id: 'quattrofontane', name: 'Quattro Fontane', ref: 'Quattro Fontane', kicker: 'Fontana pubblica · 1779', radius: 24,
    en_name: 'Quattro Fontane', en_kicker: 'Public fountain · 1779',
    text: 'La lapide racconta che nel 1779, regnando Ferdinando IV, i gravinesi decisero di portare qui l’acqua del Pozzo Pateo, in una fontana pagata con denaro pubblico e restaurata nel 1859. L’acqua esce ancora da due serpenti marini intrecciati. Un’altra lapide ricorda l’arrivo dell’acqua del Sele, il 31 dicembre 1927.',
    en_text: 'An inscription records that in 1779, under King Ferdinand IV, the citizens channeled water from Pozzo Pateo to this public fountain, restored in 1859. Water pours from two entwined sea serpents. Another plaque commemorates the arrival of the Sele Aqueduct on December 31, 1927.',
  },
  {
    id: 'sannicola', name: 'San Nicola', ref: 'Chiesa San Nicola', kicker: 'Santi Nicola e Cecilia · facciata del 1704', radius: 26,
    en_name: 'Church of San Nicola', en_kicker: 'Saints Nicholas & Cecilia · 1704 facade',
    text: 'Sorge dove c’era già una chiesa nel IX–X secolo. Demolita nel 1410, fu ricostruita e completata nel Seicento; la facciata è del 1704. Qui fu fondata, molto probabilmente nel 1555, la confraternita della Santissima Annunziata.',
    en_text: 'Stands on the site of a 9th–10th century church. Demolished in 1410, it was rebuilt during the 17th century with a facade added in 1704. The confraternity of the Santissima Annunziata was founded here, most probably in 1555.',
  },
  {
    id: 'portasanmichele', name: 'Porta San Michele', at: [398.4, -24.9], kicker: 'Piazza Scacchi · statua del 1799', radius: 26,
    en_name: 'Porta San Michele', en_kicker: 'Piazza Scacchi · 1799 statue',
    text: 'Qui si apriva una porta della città, detta prima di San Tommaso e poi Reale. Fu dedicata a San Michele Arcangelo dopo il 1799, quando secondo la tradizione il santo salvò Gravina dal saccheggio delle truppe del cardinale Ruffo. La sua statua di legno, con quella data, sta nella nicchia all’angolo della piazza: restaurata, vi è tornata nel novembre 2020.',
    en_text: 'Site of an ancient city gate, originally known as Porta San Tommaso and later Porta Reale. Dedicated to Saint Michael after 1799, when the archangel reportedly spared the city from Cardinal Ruffo’s sacking. His carved wooden statue rests in a corner niche on the square, reinstalled after restoration in 2020.',
  },
  {
    id: 'scacchi', name: 'Piazza Scacchi', ref: 'Piazza Arcangelo Scacchi', kicker: 'Due busti tra le aiuole', radius: 30,
    en_name: 'Piazza Scacchi', en_kicker: 'Memorial busts in the gardens',
    text: 'Il busto in pietra ricorda Arcangelo Scacchi (1810–1893), mineralogista nato a Gravina, nella piazza davanti alla sua casa natale. All’altro capo, sotto l’ulivo, il busto in bronzo di Canio Musacchio, «primo sindacalista meridionale» come dice la sua lapide.',
    en_text: 'A stone bust commemorates Arcangelo Scacchi (1810–1893), renowned mineralogist born in Gravina, opposite his birthplace. On the far side under the olive tree stands the bronze bust of Canio Musacchio, “the first trade unionist of the South”, as his plaque says.',
  },
  {
    id: 'bastione', name: 'Bastione medievale', ref: 'Bastione Medioevale', kicker: 'Mura della città', radius: 20,
    en_name: 'Medieval Bastion', en_kicker: 'City Defensive Walls',
    text: 'È l’ultimo tratto rimasto dell’antica cinta muraria: dal quartiere di Sant’Andrea arriva fino al Ponte Acquedotto.',
    en_text: 'The last surviving section of the ancient defensive walls, stretching from the Sant’Andrea quarter down to the Aqueduct Bridge.',
  },
  {
    id: 'agostino', name: 'Sant’Agostino', ref: "Parrocchia San Giovanni Battista in Sant'Agostino - Gravina in Puglia", kicker: 'San Giovanni Battista', radius: 28,
    en_name: 'Church of Sant’Agostino', en_kicker: 'Saint John the Baptist',
    text: 'La parrocchia di San Giovanni Battista in Sant’Agostino, accanto al chiostro di Sant’Agostino.',
    en_text: 'The parish church of San Giovanni Battista in Sant’Agostino, flanking the historic Augustinian cloister.',
  },
  {
    // blocco N2: sul portico in fondo alla terrazza (prima la scheda stava sulla sagoma OSM w411139697, a [-68, -101])
    id: 'sanmichele', name: 'San Michele delle Grotte', at: [-59.6, -181.4], kicker: 'Rione Fondovito · chiesa rupestre', radius: 36,
    en_name: 'San Michele delle Grotte', en_kicker: 'Fondovito District · rock-hewn church',
    text: 'Scavata in un blocco di tufo in fondo alla Calata e alla terrazza sulla gravina. Si entra da grotte naturali allargate a portico, con grandi pilastri, in cinque navate divise da quattordici pilastri: restano tracce di affreschi, tra cui il Cristo Pantocratore, e nella navata centrale l’altare con la statua di San Michele. È considerata la prima cattedrale di Gravina. In una grotta accanto, teschi e ossa che la tradizione attribuisce ai gravinesi uccisi dai Saraceni nel 999.',
    en_text: 'Entirely carved out of a massive tufo outcrop below the Fondovito terrace. Entered through a natural cave portico with massive pillars, the interior unfolds into five rock aisles supported by fourteen pillars. Traces of ancient frescoes survive, including a Christ Pantocrator. Revered as the early cathedral of Gravina, an adjoining cave preserves bones attributed to victims of the Saracen raid of 999.',
  },
  {
    id: 'ponte', name: 'Ponte Acquedotto', at: [-24, 297], kicker: '90 m di luce · 37 m d’altezza', radius: 50,
    en_name: 'Aqueduct Bridge', en_kicker: '90 m span · 37 m high',
    text: 'Attestato già nel 1686 e crollato nel terremoto del 1722, fu ricostruito dagli Orsini come ponte-acquedotto tra il 1743 e il 1781, con archi su due ordini. È uno dei set di «No Time to Die» (2021), il film di James Bond.',
    en_text: 'Documented as early as 1686 and collapsed in the 1722 earthquake, it was rebuilt by the Orsini between 1743 and 1781 as an aqueduct bridge with two tiers of arches. It is one of the sets of the James Bond film "No Time to Die" (2021).',
  },
  {
    id: 'fontana', name: 'Fontana della Stella', ref: 'Fontana Madonna la Stella', kicker: 'Testata est del ponte', radius: 22,
    en_name: 'Fontana della Stella', en_kicker: 'Eastern bridgehead',
    text: 'Fontana storica alla testata del Ponte Acquedotto, sul lato della città.',
    en_text: 'Historic fountain situated at the eastern bridgehead of the Aqueduct Bridge on the city side.',
  },
  {
    id: 'stella', name: 'Madonna della Stella', ref: 'Chiesa Rupestre Madonna della Stella', kicker: 'Chiesa rupestre', radius: 34,
    en_name: 'Madonna della Stella', en_kicker: 'Rock-hewn sanctuary',
    text: 'Sul versante opposto della gravina, oltre il ponte: fuori è una chiesetta imbiancata con il campanile a vela, dentro è scavata nella roccia. Secondo la tradizione prende il nome da un’immagine della Madonna col Bambino con una stella sulla fronte, trovata da alcuni contadini.',
    en_text: 'On the western ridge across the Aqueduct Bridge: whitewashed on the exterior with a bell-gable, but hollowed into solid rock inside. Tradition holds that it was named after an image of the Virgin and Child with a star on her brow, found by some peasants.',
  },
  {
    id: 'botromagno', name: 'Botromagno', at: [-232, 80], kicker: 'Parco archeologico', radius: 45,
    en_name: 'Botromagno Archaeological Park', en_kicker: 'Archaeological park',
    text: 'Sul versante opposto al centro storico si alza la collina di Botromagno, dove sorse l’abitato più antico di Gravina: oggi è un parco archeologico di oltre 400 ettari. Qui c’era il centro apulo di Sidion, che batteva moneta con la leggenda «Sidinon»; dopo l’arrivo dei romani, alla fine del IV secolo a.C., prese il nome di Silvium e diventò una stazione sulla via Appia. Sul pendio restano tracce della cinta muraria della fine del IV secolo a.C. e, sul colle, tombe a semicamera intonacate e dipinte del V secolo a.C.',
    en_text: 'Rising across the ravine from the old town, Botromagno hill holds the earliest settlement of Gravina: now an archaeological park over 400 hectares. Here stood the Apulian town of Sidion, which minted its own coinage ("Sidinon"); after the Roman conquest in the late 4th century BC, it became Silvium, a post along the Via Appia. Remains include 4th-century BC defensive walls and painted chamber tombs from the 5th century BC.',
  },
  // Blocco M1: la necropoli sugli scavi (fonti nel README); il punto OSM «Padre Eterno» è con ogni
  // probabilità la chiesa-grotta citata da Stanze Orsini, ma non è verificato: solo l'etichetta.
  {
    id: 'necropoli', name: 'Necropoli del Padre Eterno', at: [-180, 455], kicker: 'Botromagno · tombe dal VII al IV secolo a.C.', radius: 45,
    en_name: 'Padre Eterno Necropolis', en_kicker: 'Botromagno · tombs from 7th to 4th c. BC',
    text: 'Ai piedi del colle di Botromagno l’area del Padre Eterno corre per circa 1.400 m lungo il bordo ovest della gravina, a pochi passi dalla chiesa-grotta affrescata del Padre Eterno. Le tombe sono fosse scavate nella roccia, dalla fine del VII alla fine del IV secolo a.C.; sei, in serie monumentali, formavano un recinto funerario. Il 2 settembre 1988 vi fu trovata una tomba del IV secolo a.C. con 46 pezzi di corredo. Nella roccia restano anche le buche per i pali delle capanne del IX–VIII secolo a.C., cisterne, canalizzazioni e fornaci per vasi e laterizi.',
    en_text: 'At the foot of Botromagno hill, the Padre Eterno burial ground runs for 1,400 m along the western canyon rim near the rock church of Padre Eterno. Tombs cut into bedrock date from the late 7th to late 4th century BC. On 2 September 1988 a 4th-century BC tomb was found here with 46 grave goods. The rock also keeps post holes of 9th–8th century BC huts, cisterns, channels and kilns for pottery and bricks.',
  },
  { id: 'scavi', name: 'Scavi archeologici di Botromagno', ref: 'Scavi archeologici di Botromagno', card: false },
  { id: 'padreeterno', name: 'Padre Eterno', ref: 'Padre Eterno', card: false },
  // Blocco N5 (testo approvato dal committente il 14/10/2026; fonti nel README): sul sentiero che attraversa Capotenda
  {
    id: 'capotenda', name: 'Capotenda', at: [-660, 880], kicker: 'Via Madonna della Stella · area naturalistica', radius: 45, via: [-737, 862],
    en_name: 'Capotenda Natural Area', en_kicker: 'Via Madonna della Stella · nature reserve',
    text: 'Lungo Via Madonna della Stella la gravina si stringe tra rocce chiare a strati: è l’area naturalistica di Capotenda, tra laghetti e il torrente. Nella roccia si aprono antiche cave ipogee di salnitro: lo si cavava col piccone e lo si raffinava a Napoli; poi i pastori allargarono i varchi per far passare le mucche della transumanza. Da qui parte il Sentiero dell’Acqua e della Pietra, cammino geopoetico presentato nel novembre 2018 (ideato dalla guida ambientale Ezio Spano con il Comune, cammino di Davide Sapienza), che passa per l’area del Padre Eterno – necropoli del VII secolo a.C., chiesa rupestre e tombe di due guerrieri tra V e IV secolo a.C. – e arriva al Ponte Acquedotto.',
    en_text: 'Along Via Madonna della Stella, the ravine narrows between pale layered rocks: this is the Capotenda nature area, with small lakes and the stream. The caves in the rock were old saltpetre quarries, later widened by shepherds to let the cattle of the transhumance through. This is the trailhead for the "Water and Stone Trail" (Sentiero dell’Acqua e della Pietra), connecting Capotenda past the Padre Eterno necropolis and warrior tombs to the Aqueduct Bridge.',
  },
  { id: 'repubblica', name: 'Piazza della Repubblica', ref: 'Piazza della Repubblica', card: false },
  { id: 'villa', name: 'Villa Comunale', ref: 'Villa Comunale', card: false },
];

/**
 * Luoghi della città moderna (blocco C): per ora solo etichette, senza scheda. Le schede con
 * i fatti verificati arrivano con il blocco E. Blocco F: il P.I.P. e il Bosco Difesa Grande,
 * in fondo alla strada compressa (posizioni del diorama, non quelle reali). Blocco L: il vecchio
 * «rifugio» era l'area Quercus, che ora ha la sua scheda (fonti nel README).
 */
const CITY_LANDMARKS = [
  { id: 'castello', name: 'Castello Svevo', ref: 'Castello Svevo', card: false },
  { id: 'pip', name: 'P.I.P. - Zona Artigianale', at: [2709, 778], card: false },
  {
    id: 'bosco', name: 'Bosco Difesa Grande', at: [330, -1640], kicker: 'Zona speciale di conservazione · a 6 km dalla città', radius: 60,
    en_name: 'Difesa Grande Forest', en_kicker: 'Special Area of Conservation · 6 km south',
    text: 'Bosco di querce (roverella, cerro e farnetto) circa 6 km a sud di Gravina: circa 1.900 ettari di bosco dentro un sito Natura 2000 di oltre 5.200 ettari, zona speciale di conservazione dal 2015. Gli incendi del 12 agosto 2017 e del 28 luglio 2021 ne hanno bruciato una parte. Qui la strada è accorciata: il tracciato reale è lungo circa 5,4 km.',
    en_text: 'An oak wood (downy oak, Turkey oak and Hungarian oak) about 6 km south of Gravina: about 1,900 hectares of woodland inside a Natura 2000 site of over 5,200 hectares, a Special Area of Conservation since 2015. The fires of 12 August 2017 and 28 July 2021 burned part of it. Here the road is shortened: the real route is about 5.4 km long.',
  },
  // Blocco L: area Quercus e vivaio (posizioni del diorama, dalle zone a scala reale di GEO.bosco). Tono neutro, niente pubblicità.
  {
    id: 'quercus', name: 'Area Quercus', ref: 'Area Quercus', kicker: 'Bosco Difesa Grande · ex area ristoro «Marcuccio»', radius: 55,
    en_name: 'Area Quercus', en_kicker: 'Difesa Grande Forest · recreation area',
    text: 'Nel cuore del bosco comunale, l’ex area ristoro «Marcuccio». Nel 2021 è passata a una nuova gestione, con due campi da calcetto, uno da tennis e l’area pic-nic; rinnovata nel 2024, ha campi da calcio e tennis, una zona giochi e il ristorante. Da qui partono escursioni nel bosco e gite a cavallo.',
    en_text: 'Located in the heart of the municipal forest, formerly the "Marcuccio" retreat. Under new management since 2021 and renovated in 2024, it has football and tennis courts, a picnic area, a playground and the restaurant. Walks in the wood and horse rides start from here.',
  },
  {
    id: 'vivaio', name: 'Vivaio forestale', ref: 'Vivaio forestale', kicker: 'Centro visite «San Nicola la Macchia»', radius: 60,
    en_name: 'Forest Nursery', en_kicker: 'San Nicola la Macchia Visitor Centre',
    text: 'All’incrocio con Contrada Annunziata, nel cuore del SIC Bosco Difesa Grande, c’è il vivaio forestale con il Centro visite «San Nicola la Macchia», pensato per attività educative e didattiche sulla natura: per scuole, famiglie e turisti.',
    en_text: 'At the Contrada Annunziata crossroads in the core of the Difesa Grande Special Area of Conservation, the forest nursery hosts the "San Nicola la Macchia" visitor and environmental education centre for schools and tourists.',
  },
  { id: 'scout', name: 'Base Scout Gravina 1', ref: 'Base Scout Gravina 1', card: false },
  // refactor v2: getter, perché GEO arriva con fetch() dopo che questa tabella è già stata valutata
  { id: 'picnic', name: 'Area pic-nic', get at() { return GEO.bosco?.picnic ?? [0, 0]; }, card: false },
  // Blocco E: luoghi della città. Schede solo dove le fonti reggono (README); altrimenti l'etichetta.
  {
    id: 'fiera', name: 'Fiera di San Giorgio', at: [-53, 948], kicker: 'Parco Fiere · ad aprile, dal 1294', radius: 60,
    en_name: 'San Giorgio Fair', en_kicker: 'Fairgrounds · every April, since 1294',
    text: 'Un documento del Registro Angioino dice che la fiera esisteva già prima del 1294, quando Carlo d’Angiò la ripristinò. Si tiene ad aprile, per la festa di San Giorgio: in origine sui terreni della chiesa di San Giorgio dei Cavalieri di Malta, oggi nel Parco Fiere dell’ex linificio, in via Spinazzola.',
    en_text: 'An Angevin register records that the fair already existed before 1294, when Charles of Anjou restored it. It is held in April, for the feast of Saint George: originally on the land of the church of San Giorgio dei Cavalieri di Malta and is now hosted in the fairgrounds on Via Spinazzola.',
  },
  {
    id: 'stadio', name: 'Stadio Stefano Vicino', ref: 'Stadio Comunale "Stefano Vicino"', kicker: 'Via Fazzatoia · circa 4.000 posti', radius: 50,
    en_name: 'Stefano Vicino Stadium', en_kicker: 'Via Fazzatoia · approx. 4,000 capacity',
    text: 'Lo stadio del calcio gravinese, un tempo il «Comunale di via Fazzatoia». Dal 2015 porta il nome di Stefano Vicino, allenatore e promotore del calcio in città, e ha il campo in erba sintetica. Tra il 2024 e il 2025 è stato rinnovato e la tribuna ovest ha avuto la copertura.',
    en_text: 'The municipal football stadium, formerly known as Comunale di via Fazzatoia. Since 2015 it has been named after Stefano Vicino, coach and promoter of football in the town, and it has an artificial turf pitch. In 2024–2025 it was renovated and the west stand was roofed.',
  },
  {
    id: 'stazionefal', name: 'Stazione FAL', ref: 'Gravina (FAL)', kicker: 'Ferrovie Appulo Lucane · 1915', radius: 36,
    en_name: 'FAL Railway Station', en_kicker: 'Ferrovie Appulo Lucane · 1915',
    text: 'Aperta nel 1915 sulla linea Bari–Altamura–Potenza delle Ferrovie Appulo Lucane, tra Altamura e Irsina. Accanto c’è la stazione delle Ferrovie dello Stato, sulla linea Rocchetta Sant’Antonio–Gioia del Colle.',
    en_text: 'Opened in 1915 on the Bari–Altamura–Potenza line of the Ferrovie Appulo Lucane, between Altamura and Irsina. Next to it stands the Ferrovie dello Stato station on the Rocchetta Sant’Antonio–Gioia del Colle line.',
  },
  { id: 'stazionefs', name: 'Stazione FS', ref: 'Gravina in Puglia', card: false },
  {
    // blocco N4: la scheda si apre già nello spiazzo dove finisce lo sterrato (circa 140 m), dove porta il teletrasporto (`via`)
    id: 'meninni', name: 'Casino di Meninni', ref: 'Casino di Meninni', kicker: 'Colle del Guardialto', radius: 150, via: [1449, -464],
    en_name: 'Casino di Meninni', en_kicker: 'Guardialto Hill',
    text: 'Palazzo storico che dalla collina del Guardialto guarda la città. Davanti, un grande giardino scende lungo il pendio tra altissimi pini d’Aleppo; dietro, in uno spazio pianeggiante tra altissimi cipressi, è ben nascosta la cappella di famiglia. Oggi è un rudere senza tetto, «tanto fatiscente quanto mistico» come lo descrive il FAI, ed è stato più volte tra i suoi «Luoghi del Cuore».',
    en_text: 'A historic palace looking over Gravina from Guardialto hill. Terraced gardens with towering Aleppo pines descend in front, while a secluded family chapel hides among cypresses behind. Now an evocative roofless ruin, described by FAI (Italian National Trust) as "as mystical as it is decayed", it has several times been among the FAI’s «Places of the Heart» (Luoghi del Cuore).',
  },
  // Blocco N5b: il Casino Scacchi (rudere OSM w411138777), solo l'etichetta: nessuna fonte verificabile per una scheda.
  { id: 'casinoscacchi', name: 'Casino Scacchi', ref: 'Casino Scacchi', card: false },
  { id: 'caserosa', name: 'Case rosa', ref: 'Case rosa', card: false },
  { id: 'caccia', name: 'La Caccia', ref: 'La Caccia', card: false },
  { id: 'cappuccini', name: 'Largo Cappuccini', ref: 'Largo Cappuccini', card: false },
  { id: 'robinson', name: 'Pineta e Parco Robinson', ref: 'Pineta Parco Robinson', card: false },
  // Blocco M2 (richiesta del committente): il monumento rifatto dalle foto, con la sosta in panchina (Soste).
  {
    id: 'caduti', name: 'Monumento ai Caduti', ref: 'Monumento ai Caduti', kicker: 'Villa Comunale · Grande Guerra 1915–1918', radius: 26,
    en_name: 'War Memorial', en_kicker: 'Municipal Gardens · WWI 1915–1918',
    text: 'Monumento del 1934 al centro della Villa Comunale, opera bronzea di Angelo Galli fusa con cannoni austriaci. Raffigura l’Italia a cavallo con il vessillo, fanti alla carica e un prigioniero con le catene spezzate; sul dado in marmo sono incisi i nomi dei caduti gravinesi.',
    en_text: 'Unveiled in 1934 at the centre of the municipal gardens, this bronze monument by Angelo Galli was cast from captured Austrian cannons. It depicts Italy on horseback bearing a banner, infantrymen charging into battle, and a prisoner breaking free of chains, with names of fallen citizens engraved on the marble plinth.',
  },
  // Blocco M2: la Cola Cola, all'ingresso della città su Via Bari (OSM w411137509, historic=memorial senza nome).
  {
    // refactor v2: getter, perché GEO arriva con fetch() dopo che questa tabella è già stata valutata
    id: 'colacola', name: 'Monumento alla Cola Cola', get at() { return GEO.m2?.colacola?.length ? Plane.centroid(DATA.pairs(GEO.m2.colacola)) : [1892, 102]; },
    kicker: 'Via Bari · il fischietto di Gravina', radius: 45,
    en_name: 'Cola Cola Monument', en_kicker: 'Via Bari · the whistle of Gravina',
    text: 'La cola cola è il fischietto di terracotta simbolo di Gravina: un uccellino stilizzato col corpo bianco calce dipinto a strisce rosse, gialle, verdi e blu, che suona su due toni. Nasce dalla tradizione contadina dell’Ottocento e la famiglia Loglisci la modella ancora a mano: la loro casa natale, in Piazza Benedetto XIII, è la Casa Museo della Cola Cola. All’ingresso della città la ricorda una scultura gigante in vetroresina.',
    en_text: 'The cola cola is Gravina’s iconic two-tone terracotta whistling bird, whitewashed and painted with cheerful red, yellow, green, and blue stripes. Originating in 19th-century peasant craft, the Loglisci family still molds them by hand. A monumental replica welcomes visitors along Via Bari at the entrance to town.',
  },
  { id: 'madonnina', name: 'La Madonnina', ref: 'Madonnina', card: false },
  { id: 'cimitero', name: 'Cimitero comunale', at: [-35, -655], card: false },
  { id: 'sandomenico', name: 'San Domenico', ref: 'San Domenico', card: false },
  { id: 'spiritosanto', name: 'Spirito Santo', ref: 'Chiesa Dello Spirito Santo', card: false },
  { id: 'buonpastore', name: 'Gesù Buon Pastore', ref: 'Chiesa Gesù Buon Pastore', card: false },
  { id: 'matteo', name: 'Mater Ecclesiae e San Matteo', ref: 'Parrocchia Mater Ecclesiae e San Matteo', card: false },
  { id: 'crocifisso', name: 'SS. Crocifisso e San Sebastiano', ref: 'SS. Crocifisso e San Sebastiano', card: false },
  { id: 'grazie', name: 'Madonna delle Grazie', ref: 'Santuario Madonna delle Grazie', card: false },
  { id: 'pietropaolo', name: 'Santi Pietro e Paolo', ref: 'Santi Pietro e Paolo', card: false },
  // Scuole (scelta del committente): etichetta sull'edificio reale, senza scheda.
  ...[['liceotarantino', 'Liceo scientifico G. Tarantino'], ['linguistico', 'Liceo linguistico G. Tarantino'], ['bachelet', 'ITT Bachelet · IPSIA G. Galilei'],
    ['padrepio', 'Scuola primaria Padre Pio'], ['montemurro', 'Scuola media Don E. Montemurro'],
    ['ingannamorte', 'Scuola secondaria N. Ingannamorte'], ['giovannipaolo', "Scuola dell'infanzia Papa Giovanni Paolo II"],
    ['arcobaleno', "Scuola dell'infanzia Alla Fine dell'Arcobaleno"], ['benedetto', 'Scuola secondaria Benedetto XIII'], ['valerio', 'Scuola primaria Don Saverio Valerio'],
    ['fiore', 'Scuola primaria Tommaso Fiore'], ['saviofiore', 'Circolo didattico Savio-Fiore'], ['soranno', 'Scuola primaria Michele Soranno'],
    ['santomasiscuola', 'Scuola media Santomasi'], ['scacchiscuola', "Scuola primaria e dell'infanzia A. Scacchi"],
    ['sgbosco', 'Circolo didattico San Giovanni Bosco'],
  ].map(([id, name]) => ({ id, name, ref: name, card: false, school: true })),
];

/**
 * Partenza: appena si apre, il mezzo aspetta sulla via che arriva alla
 * testata est del Ponte Acquedotto (lato città), `back` metri prima del ponte
 * e rivolto verso di esso. Se il ponte mancasse nei dati: Piazza Benedetto XIII.
 */
const START = { back: 12, fallback: { at: [40, -12], heading: [1, 0] } };

/**
 * Blocco N5b (richiesta del committente del 14/10/2026): il prato tra Via Madonna della Stella, Via Fontana la Stella e il ciglio
 * della gravina, dove sul satellite non ci sono alberi (gli ulivi stanno dall'altra parte della strada: uliveto n. 8 di GEO.uliveti).
 */
const PRATO_STELLA = Plane.dbl([[-375, 520], [-361, 456], [-313, 336], [-277, 252], [-274, 222], [-121, 243], [-110, 340], [-157, 456], [-165, 520]]);

/**
 * Complesso rupestre delle Sette Camere (OSM n6365472958): lì le grotte della parete di fronte sono fitte.
 * Refactor v2: calcolata al primo uso, perché GEO arriva con fetch() dopo che il modulo è stato valutato.
 */
let _setteCamere = null;
const setteCamere = () => (_setteCamere ??= DATA.locate('Complesso rupestre delle Sette Camere') ?? [-190, -134]);

export { CITY_LANDMARKS, CODEC, COVER, CTR_ALTEZZE, CTR_UNITA, CTR_ZONE, DATA, Dati, EARTH_TETTI, EDIFICI, FOTO_CASE, GEO, LANDMARKS, PRATO_STELLA, PROSPETTI, START, setteCamere };
