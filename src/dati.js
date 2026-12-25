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
