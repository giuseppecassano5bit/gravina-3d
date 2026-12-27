# Gravina 3D: documento di progetto

Diorama interattivo low-poly del centro storico di Gravina in Puglia, costruito sulle
**vie, gli edifici e il torrente reali**, con Three.js: tutta la geometria è procedurale. Dal refactor v2 (dicembre 2026,
sezione 1b) è una pagina `index.html` con il codice in moduli ES (`src/`) e i dati in file JSON (`dati/`), senza build.

Progetto open source di **Giuseppe Cassano** ([github.com/giuseppecassano5bit](https://github.com/giuseppecassano5bit)).

---

## 1. Visione

Una "Google Earth in miniatura" al tramonto. Una zolla di tufo sospesa nel cielo dorato,
tagliata dalla gravina e attraversata dal Ponte Acquedotto. Appena si apre, il mezzo
aspetta accanto al ponte: il visitatore sceglie tra **Fiat Panda 4x4 del 1999, Audi RS6
Avant, Lamborghini Huracán e trattore John Deere**, poi il mezzo percorre da solo le vie
reali del centro storico e a ogni incrocio reale il visitatore sceglie dove andare. Può
fermarsi quando vuole: in pausa cambia mezzo o si teletrasporta toccando un luogo sulla
mappa. Lungo il percorso compaiono schede brevi sui monumenti.

| Principio | Scelta concreta |
|---|---|
| Fedeltà ai luoghi | Vie, incroci e sagome degli edifici vengono dai dati reali (OpenStreetMap via Overture Maps). |
| Stile a blocchi | Ogni edificio reale è un blocco estruso di tufo o intonaco, con finestre, persiane, terrazze o tetti in coppi. |
| Riconoscibilità | I monumenti hanno forme dedicate, verificate sulle fonti: Cattedrale con facciata tripartita, rosone a 24 raggi e campanile a cipolla, portale del Purgatorio con orsi e torri, chiese rupestri scavate, ponte ad archi su due ordini. |
| Vie libere | Nessun edificio sulla carreggiata: il mezzo non attraversa mai le case. Dove una casa scavalca davvero la via c'è un arco. |
| Zero collisioni, 60 fps | Il mezzo segue spline precalcolate sulla rete reale: niente fisica. |
| Anche su telefono | Interfaccia touch, pannelli che si adattano a verticale e orizzontale, risoluzione adattiva. |

---

## 1b. Architettura (refactor v2, fase 1, dicembre 2026)

Fino al 10/12/2026 il diorama era un unico `index.html` di 1,8 MB e 22 700 righe (CSS, HTML e JavaScript in sezioni 0–13,
dati generati compresi). Il committente ha deciso di superarlo per preparare il caricamento a riquadri e allargare la mappa;
la fase 1 del refactor ha cambiato solo la struttura, con il mondo **identico** (`tools/test/impronta.mjs`: rete, geometrie,
materiali, stili e pixel di tre inquadrature uguali a prima dopo ogni passo).

- **Pagina**: `index.html` tiene meta SEO/OG, JSON-LD, l'HTML dell'interfaccia, l'import map di Three.js (CDN), il
  precaricamento e `<script type="module" src="./src/main.js">`. Il CSS sta in `src/stile.css`.
- **Codice**: 52 moduli ES nativi in `src/`, uno per vecchia sezione (`config`, `util`, `terreno`, `rete`, `riquadri`,
  `mezzi/`, `ui/`, `audio/`…); `Details` (i luoghi, 6d) è diviso per luogo in `src/details/`, e `details/tutti.js` unisce i
  metodi dei luoghi al nucleo. La divisione l'ha fatta `tools/spezza.mjs`, che calcola import ed export dai nomi usati e
  dichiarati e si può rieseguire su un monolite rimasto indietro. Nessun modulo tocca un altro mentre si carica (salvo
  `VehicleFactory` per registrare mongolfiera e Osprey): tutto il lavoro parte da `main()`.
- **Dati**: `dati/geo.json` (`GEO`, da `genera_dati.py`), `ctr.json` e `earth-tetti.json` (da `ctr_puglia.py` ed
  `earth_tetti.py`), `ctr-zone.json` (a mano) e `prospetti.json` (le facciate, dalla skill `rileva-facciata`, con le fonti
  nei campi `fonte` e `nota`), `edifici.json` (a mano o con `tools/edificio.mjs`: gronda, tetto, quota e zoccolo di singoli
  edifici del centro; precedenza dell'altezza: facciata dalle foto, `edifici.json`, CTR, stima). `Dati.carica()` li scarica all'inizio di `main()`; le richieste partono già dal precaricamento.
- **GitHub Pages**: nessuna build, percorsi relativi (il sito sta sotto `/gravina-3d/`). Pages tiene i file in cache per
  qualche minuto senza nomi con l'impronta, quindi gli URL dei dati portano `?v=<impronta del file>` (scritti da
  `tools/precarica.mjs`): il codice vecchio in cache chiede i dati vecchi, il nuovo i nuovi. Il resto del rischio (moduli
  nuovi e vecchi mescolati per qualche minuto dopo un deploy) è accettato. `npm run pages` prova il sito come su Pages.
- **Dati per zolla** (branch `zolle-streaming`, 13/12/2026): gli edifici e le griglie a 15 m stanno in
  `dati/zolle/<id>.json` (`citta`, `pip`, `bosco`, `vivaio`, `porta-est`, `nord-ovest`; la zolla del vivaio sud non ha file), scritti da `tools/zolle.py`
  (lo chiama `genera_dati.py`). Formato: `origine` (lat, lon), `quote.fini`, `edifici` con gli indici originali (l'indice è il
  seme dell'aspetto, va conservato); coordinate relative a `origine`, per le aree lontane future (`to_local` resta fermo su
  Gravina). La griglia a 30 m resta in `quote.json`, la rete e tutto il resto in `geo.json`. In `GEO.meta.elenco_zolle`,
  `avvio` dice se il file si scarica subito (oggi tutti) o a richiesta (`Dati.chiediZolla`, provato da
  `tools/test/richiesta.mjs` su una copia). **Limite**: una zolla con luoghi curati (ref, scuole, fiera, Meninni, giardini
  delle villette, Raddrizza, rifiniture del castello) non può essere a richiesta, perché quei luoghi leggono gli edifici
  all'avvio; i monumenti di una zolla a richiesta vogliono un `at` esplicito.
- **Streaming dei riquadri** (stesso branch): `Tiles.stream` (`src/riquadri.js`, parametri in `CONFIG.city.stream`) a ogni
  fotogramma costruisce, entro 7 ms, ciò che **serve** (entro 1 200 m in pianta da camera o mezzo, **oppure inquadrato**:
  nebbia e piano lontano si misurano in profondità, agli angoli dello schermo si vede oltre) e scarica (`Tiles.scarica`,
  `dispose` della geometria) ciò che non serve da 4 s ed è oltre 1 350 m; al massimo 60 riquadri scaricabili vivi. Il
  teletrasporto costruisce tutto il raggio sotto la dissolvenza (fino a circa 250 ms a freddo su Mac). Un riquadro rifatto è
  identico byte per byte; con `&copie` e `buildAll()` lo scarico è spento.
- **Che cosa si scarica e che cosa no** (con `zolle-streaming` 189 riquadri: 130 «liberi», 59 fissi; con `perimetro-nord` 210: 159 e 51). Fissi: centro storico (riquadri fini),
  monumenti e tutto ciò che usa strati preparati (`builderAt`, `later`, giardini delle villette, piazze). Non si scaricano mai
  neppure le **celle da 60 m** (dettagli minori, circa 52 MB sulla scheda), le istanze di alberi, muretti e balconi, il bosco
  fitto, le cache dei riquadri (circa 15 MB di memoria JS) e i dati globali (`GEO`, rete, minimappa, griglia dei tetti).
- **Nota per 2b (perimetro-nord) e 3 (bosco-reale)**: edifici generici e terreno nuovi finiscono nei riquadri liberi e pesano
  solo quando sono vicini o inquadrati. Ma **non tutto**: le case disegnate come villette (tipo 13) mettono balconi,
  terrazze e giardini nelle celle e nelle istanze, che restano; alberi e muretti restano come istanze; ogni facciata o luogo
  curato rende fisso il suo riquadro; il bosco fitto (`Forest`) invece da `bosco-reale` si
  scarica col riquadro. Quindi sul telefono:
  le zone nuove di sole case generiche costano poco; le villette aggiungono peso fisso, da misurare
  (`scarico.mjs`, `memoria.mjs`) e, se serve, da rendere a loro volta scaricabile prima di estenderli.
- **In locale** serve un server (`npm run serve` in `tools/test`); da `file://` la pagina lo dice.
- **Peso**: 59 file, 1 802 KB (647 KB compressi file per file come li serve Pages) contro 1 756 KB (603 KB compressi) del
  file unico: compressi uno per uno i file guadagnano un po' meno. Il guadagno vero arriva con la fase 4 (riquadri caricati
  a pezzi); già ora, cambiando una facciata, il browser riscarica solo `dati/prospetti.json`.
- **Chi tocca cosa**: in `AGENTS.md` (Claude Code su architettura, `tools/`, dati e moduli di base; Antigravity su `src/ui/`,
  `src/stile.css`, rifinitura visiva dei luoghi in `src/details/` e luci/materiali quando Claude non ci lavora).

---

## 2. Dati reali

### Fonte

**Overture Maps Foundation**, release `2026-09-23.1`. I temi usati (vie, incroci, edifici,
acque, infrastrutture, uso del suolo, luoghi) derivano in gran parte da **OpenStreetMap**
(© OpenStreetMap contributors, licenza ODbL 1.0). Alcuni luoghi hanno licenza CDLA-Permissive-2.0.

Dalla fase 3.4 servono anche:
* **OpenStreetMap via Overpass API** (stessa licenza ODbL): monumenti, chiese, stazioni, parchi e
  la sagoma del Castello Svevo, che Overture non ha tutti. Una query piccola, messa in cache in
  `tools/.cache/overpass.json`.
* **Copernicus DEM GLO-30** (tessera N40 E016): le quote del terreno fuori dal centro storico.
  Licenza libera con l'attribuzione dell'art. 6(b) sempre visibile (schermata iniziale, mappa
  della pausa, credito breve sotto la minimappa) e la clausola dell'art. 6(c) nel README.

### Pipeline (`tools/genera_dati.py`)

1. **Download mirato.** I file GeoParquet di Overture pesano centinaia di GB. Lo script legge
   solo il footer di ogni file (con richieste HTTP Range) e scarica soltanto i *row group* che
   intersecano il riquadro di Gravina: pochi MB in tutto. La cache finisce in `tools/.cache/`.
2. **Rete stradale.**
   - Considera le vie carrabili: secondarie, terziarie, residenziali, zone residenziali, pedonali, non classificate.
   - Le spezza nei loro **incroci reali**, cioè i *connector* di Overture.
   - Esclude le gallerie e taglia tutto ciò che esce dal diorama.
   - Pota i vicoli ciechi (2-core del grafo) e tiene la componente connessa principale.
   - Conserva alcune vie cieche importanti (Piazza Benedetto XIII, Via Civita, Calata Grotte San Michele, Larghetto San Francesco, Via Matteotti). In fondo a ciascuna aggiunge un'**inversione a goccia** dentro lo slargo reale, solo se c'è spazio tra gli edifici.
   - Il **Ponte Acquedotto** fa parte di Via giudice Montea, che nella realtà è pedonale: resta percorribile per scelta di progetto, ed è marcato "pedonale" nei dati e sulla targa.
3. **Edifici.** Sagome reali semplificate a 0,3 m, con cortili (fori), classe, nome e
   `level` (i corpi sopraelevati hanno `level = 1`). L'altezza si prende solo se è affidabile:
   numero di piani o altezza di OpenStreetMap. Le altezze stimate dalle immagini aeree
   (Microsoft ML Buildings, 35 edifici nell'area) si scartano perché nel centro storico sono
   spesso assurde (1,5-2,5 m per un condominio).
3b. **Vie libere dagli edifici** (`free_roads`). Le mezzerie OSM non stanno sempre al centro
   dei vicoli e le carreggiate avevano una larghezza fissa per classe: alcune facciate finivano
   sulla strada e il mezzo sembrava attraversare le case. Ora lo script:
   - **ricentra** ogni via tra le facciate (spostamento massimo 1,6 m, estremi fermi sugli incroci);
   - la **restringe** nei vicoli stretti: 20° percentile dello spazio tra le facciate, meno 0,35 m
     per lato, mai sotto 3,4 m (ci passa il trattore) né sopra la larghezza della classe;
   - **ritaglia** le sagome lungo carreggiata e slarghi, con 0,35 m di margine, e scarta le schegge.
     Il ritaglio usa la stessa curva Catmull-Rom centripeta che disegna `index.html`, non la
     polilinea: tra punti radi la curva se ne allontana anche di un metro;
   - trasforma in **archi** i corpi sopraelevati (`level = 1`) che la via attraversa per al
     massimo 14 m, come L'Arc D' Bench. La larghezza di ogni via viaggia con i dati.
4. **Morfologia.** Corso del Torrente La Gravina, falesie, mura, belvederi, aree pedonali e verdi, luoghi d'interesse,
   e le 7 **scalinate reali** (`highway=steps`, 165 m in tutto: Via giudice Montea, Gradoni San Giovanni Battista…).
5. **Ciglio del canyon.** È tracciato a mano, una volta sola, su belvederi, mura del Fondovico,
   falesie e testate del ponte (costanti `EAST_RIM` e `WEST_RIM`).
6. **Scrittura.** `GEO` viene scritto in `dati/geo.json` (dal refactor v2; prima tra i marcatori `@@DATI-GEO-…@@` di
   `index.html`), una chiave per riga, circa 265 KB (153 KB compressi); poi `tools/precarica.mjs` ne aggiorna la versione.
7. **Città intera (fase 3.4).** Tutto gira in circa 18 s con i dati in cache.
   - Zolla `AREA` di 2,88 × 3,12 km, divisa in 12 × 13 riquadri da 240 m (`TILE`); il centro
     storico è la zona `Z0` (est −340…450, nord −320…540).
   - Vie: stesse classi del centro storico; il 2-core toglie le vie cieche dei quartieri, che
     restano in `GEO.deco` come **vie decorative non percorribili** (disegnate, mai nella rete).
     Le vie con le facciate vicine sono "urbane" (flag 16, con i marciapiedi).
   - **Castello Svevo**: dentro `CASTLE_BOX` la strada di servizio, la sterrata e la vicinale
     reali chiudono un anello e diventano percorribili (la sterrata ha il flag 8).
   - Edifici della città in `GEO.city`, codificati in modo compatto (interi variabili, 0,25 m):
     tipo e altezza stimata per tipo e superficie (palazzine da 2 a 6 piani, capannoni 7–9 m,
     case di campagna 1–2 piani). Le altezze Microsoft si scartano anche qui: sono troppo basse.
   - Quote: il DSM Copernicus comprende tetti e alberi. In città si prende un percentile basso
     su 90 m e si smussa molto, in campagna poco; il letto del torrente è il minimo di traverso,
     sempre in discesa (`GEO.riverY`). Griglia `GEO.dem` ogni 30 m, in quarti di metro, e griglie fini a 15 m su città e P.I.P.
     (`GEO.fini`, sezione 3c), nel file `dati/quote.json`; `ALT0`
     (358 m s.l.m., l'altopiano della Cattedrale) è lo zero del diorama.
   - I cigli del canyon, tracciati a mano nel centro storico, proseguono a nord e a sud guidati
     dal DSM.
   - Uso del suolo `GEO.cover` ogni 15 m (città, piazze, parchi, sport, bosco, macchia, uliveti,
     industria, cimitero, cave, campi), compresso a sequenze: colora il terreno e sceglie gli alberi.
   - Binari FAL e RFI (`GEO.rails`, con i ponti) e luoghi con nome (`GEO.pois`, solo etichette).

### Numeri attuali

| Voce | Valore |
|---|---|
| Vie percorribili | 1 605 tratti, 1 012 incroci, 101,5 km (nel centro storico 157 tratti, 9 km) |
| Vie decorative (cieche, non percorribili) | 224 tratti |
| Larghezza delle vie | da 3,4 m (vicoli) a 8 m; 37 tratti ristretti al minimo |
| Inversioni a goccia | 14 |
| Edifici reali | 518 nel centro storico (dopo il ritaglio) e 2 038 in città (con il P.I.P. e il rifugio), nessuno sulla carreggiata |
| Archi sulle vie | 5 |
| Scalinate reali (solo decorative) | 7, 165 m |
| Edifici con altezza reale | 1 (Museo Santomasi, 3 piani); le altre sono stimate per zona |
| Area del diorama | sette zolle (`GEO.meta.elenco_zolle`): le tre di partenza, città 2,88 × 3,12 km (est −840…2040, nord −1140…1980), P.I.P. (est 2040…2760, nord 300…1260), Bosco (est 120…600, nord −1860…−1140), le due del vivaio a sud e, da `perimetro-nord`, porta-est (est 2040…2280, nord 60…300) e nord-ovest (est −1800…−840, nord 780…1980); riquadro complessivo `GEO.meta.area` est −1800…2760, nord −2580…1980 |
| Centro storico (zona Z0) | 790 × 860 m (est −340…450, nord −320…540) |
| Quote e uso del suolo | griglia di 153 × 153 quote ogni 30 m, più quelle a 15 m per zolla (3c); 304 × 304 celle ogni 15 m |
| Binari e luoghi OSM | 27 tratti di binario (FAL e RFI), 11,1 km; 55 luoghi con nome |

### Sistema di coordinate

* **Origine**: la Cattedrale (40.8174 N, 16.4134 E); 1 unità = 1 metro.
* **Assi Three.js**: `x` = Est, `y` = quota, `z` = −Nord.
* **Conversione**: `est = (lon − 16.4134) · 111 320 · cos(40.8174°)`, `nord = (lat − 40.8174) · 111 132`.

---

## 2b. La città intera (fase 3.4, blocco C)

**Zone di dettaglio**

| Zona | Dove | Edifici | Vie | Terreno |
|---|---|---|---|---|
| **Z0** | centro storico, fino a Piazza Scacchi e alla Villa Comunale | come nelle fasi 2–3: finestre vere, coppi, torrini, monumenti su misura | chianche con cordoli, archi, vicoli ristretti | maglia da 5 m, canyon e rioni a mano |
| **Z1** | città moderna | prismi sulla sagoma reale, tetti a terrazza, finestre e negozi **disegnati dallo shader** | asfalto, marciapiedi e strisce disegnati dallo shader, campionamento adattivo (2–8 m) | maglia da 15 m, quote reali |
| **Z2** | campagna attorno | case di campagna e capannoni | come Z1, sterrati in terra battuta | maglia da 30 m, ulivi e macchia radi |

**Riquadri** (sezione 6e, `Tiles`). La zolla è divisa in riquadri da 240 m e ogni riquadro è
**una mesh sola**: terreno, vie, edifici, binari, alberi e fianco della zolla. Così il frustum
culling scarta quello che non si vede, anche nel passaggio delle ombre, e le draw call restano
poche. Anche vie, case, finestre, torrini, cisterne e alberi del centro storico entrano nel loro
riquadro: si preparano prima con `Tiles.builderAt(e, n, strato)` e il riquadro li accoda quando
si chiude (`_begin` fa il terreno, `_finish` il resto). Tra maglie diverse i vertici di confine
seguono la maglia più larga: niente fessure. Le finestre coperte dalla casa accanto (muri in
comune) non si posano.

**Livelli di dettaglio** (blocco I). Ogni riquadro ha due versioni nella stessa mesh, una dopo
l'altra: le parti solo da vicino (terreno fine, vie con cordoli e marciapiedi, edifici con cortili
e torrini, finestre, torrini e cisterne del centro storico, alberi), quelle comuni (case del
centro storico, binari) e quelle solo da lontano. La versione lontana ha:
- il terreno a maglia doppia (10/30/60 m);
- vie con tratti fino a 24 m e slarghi a 6 spicchi (nel centro storico chianche senza cordoli);
- sagome degli edifici semplificate (scarto 1,2 m) senza cortili né torrini, e il castello senza merli;
- metà degli alberi, senza tronco.

`Tiles.updateLod` sceglie la versione con `setDrawRange`, quindi senza draw call in più. Passa a
quella lontana oltre 560 m dalla camera su PC (420 m sul telefono) e torna alla piena sotto 520 m
(380 m): è l'isteresi, così non ci sono sfarfallii. Da lontano il riquadro non fa ombra.

Come combaciano le due versioni:
- **bordi:** sui lati verso un vicino, i triangoli della versione lontana si dividono nei vertici
  della versione piena, così il bordo combacia qualunque versione mostri il vicino;
- **vie:** vicino alle vie la maglia larga prende la quota più bassa dei dintorni, e le vie
  lontane restano sopra il terreno lontano (ricerca per cella, `farCells`).

**Shader della città** (`cityMaterial`): colori per faccia come il resto del diorama, più un
attributo `aInfo` per vertice che dice il tipo di superficie. Finestre con le persiane per piano
e campata, negozi al piano terra, lamiera dei capannoni, marciapiedi, strisce, traversine e
rotaie costano zero triangoli; da lontano si sfumano nel colore medio. Le campate vengono dai
metri lungo il perimetro (`aInfo.w`), non dalle derivate: di sbieco sarebbero instabili.

**Quote.** Nel centro storico il terreno resta quello disegnato a mano; fuori, le quote
Copernicus smussate. Le vie seguono le pendenze reali e il terreno si spiana sotto vie e binari.

**Vie e terreno (blocco M1).** La maglia larga (15 m in città, 30 in campagna) non poteva seguire
le vie in trincea o in rilevato: un triangolo che scavalcava la via la copriva (il mezzo entrava
nella collina) o la lasciava sospesa. Ora:
- `MeshFit` (sezione 6e), prima di costruire i riquadri, controlla la maglia vera (gli stessi
  vertici di `_terrain`) ogni 3 m al centro, ai bordi e appena fuori da ogni via, e sui dischi
  degli incroci; poi sposta i vertici interni del minimo che serve, con proiezioni successive in
  cui vince «la via non va coperta». Gli scarti entrano in `Terrain.heightAt` interpolati sul
  triangolo, così case, alberi e dettagli restano appoggiati alla maglia;
- dove la maglia di partenza sbaglia di molto (vie in trincea o in rilevato oltre 2 m, vie vicine
  a quote diverse, curve e cambi di pendenza) il riquadro passa da vicino a **7,5 m**
  (`CONFIG.city.refine`); la versione lontana resta quella di prima (`t.cell0` × 2);
- dove nessun triangolo può seguire tutte le vie (incroci in forte pendenza) un **muretto di
  contenimento** scende dal bordo della via fin sotto il terreno (`Tiles._wall`);
- i **dischi degli incroci** hanno l'orlo alla quota delle vie che arrivano (`Tiles.discRim`) e il
  colore dell'asfalto (prima prendevano quello della mezzeria);
- le **vie decorative** non corrono più dentro le carreggiate (la pipeline toglie il tratto
  dentro, `deco_off_roads`, e restringe quelle troppo larghe accanto a una via) e partono dalla
  quota della via su cui si innestano.
Le misure si fanno con `tools/test/difetti.mjs` (vie sotto il terreno, sospese, dischi sfasati,
decorative sovrapposte). Il limite del 18% non cambia.

**Costruzione progressiva.** I riquadri del centro storico si costruiscono subito (il pulsante
Parti si abilita), gli altri pochi per fotogramma (7 ms), dal più vicino al mezzo; dopo un
teletrasporto quelli entro 420 m si costruiscono al volo. Dal blocco N4b i dettagli del Casino di
Meninni e delle villette si preparano dopo «Parti» (`Tiles.later`): prima di chiudere il primo riquadro che tocca il
loro rettangolo (così «Pronto» scende da 1,45 a 1,36 s su PC). La nebbia chiude la vista tra 420 e
1 100 m, la camera finisce a 1 250 m.

**Profilo leggero** (telefoni e tablet): alberi dimezzati, anche nel centro storico; niente
torrini sulle palazzine; ombre solo dai riquadri del centro storico.

**Mappe** (sezioni 10–10b). La minimappa è vettoriale: disegna in memoria un quadro di 700 m
attorno al mezzo con una griglia spaziale, e lo ridisegna quando il mezzo si allontana. La mappa
della pausa si apre sul mezzo (circa 900 m di città), con zoom (rotella, pizzico, + e −),
trascinamento e il pulsante **Centro storico**. L'elenco dei luoghi è diviso per gruppi.

**Zolle e fogli nei dati (fase 4, blocco 8, 12/12/2026).** Le zolle non sono più numeri cablati nel codice:
`tools/genera_dati.py` scrive `GEO.meta.elenco_zolle` (stesso ordine di `GEO.meta.zolle`), una voce per zolla con `id`, `nome`,
`tipo` (`citta`, `pip`, `bosco`), `scala` (`reale` o `compressa`, la strada del Bosco), `box` [est min, est max, nord min, nord
max] e `dati` (il file dei suoi dati pesanti, oggi sempre `geo`). Nel diorama `DATA.zolle()`, `DATA.zolla(e, n, pad)` e
`DATA.tipoZolla(e, n)` sostituiscono i confini scritti a mano (bosco sotto nord −1140, P.I.P. oltre est 2040) in `bosco.js`,
`rete.js`, `terreno.js` e `details/villette.js`; con dati vecchi senza elenco ogni rettangolo diventa una zolla e la prima è la
città. I fogli della Regione Puglia (CTR 1:5000 e DTM a 8 m) stanno in un posto solo, `tools/fogli_puglia.py`, letto da
`genera_dati.py`, `dtm_puglia.py` e `ctr_puglia.py`: tutti e quattro **attivi** dal branch `quote-dtm` (454131 e 454144 coprono la città
moderna a nord e il P.I.P., sezione 3c); `GEO.meta.fogli` li elenca col loro stato. Per far entrare un foglio: stato
`attivo`, una zolla nuova in `ELENCO_ZOLLE` (con l'ok del committente) e i suoi dati in `dati/zolle/<id>.json` (sezione 1b).
Mondo identico: `impronta` uguale a `main` salvo il riassunto di `GEO` (le voci nuove `elenco_zolle` e `fogli`).

## 2b-bis. Perimetro nord: l'anello attorno al paese (branch `perimetro-nord`, 14/12/2026)

* **Due zolle a scala reale**, unite alla città: `porta-est` (1 riquadro: la rotatoria fra Via Bari e Via Falcone e Borsellino) e
  `nord-ovest` (20 riquadri: Via Madonna della Stella, Contrada Sant'Angelo, la provinciale, Via Spinazzola). Il giro attorno al
  paese è chiuso, circa 12,6 km; la rete sale da 97,4 a 101,5 km.
* **Aggiungere una zolla senza cambiare il resto** (`tools/genera_dati.py`): va in `NUOVE` e in fondo a `ELENCO_ZOLLE`. I suoi edifici
  vanno in fondo all'elenco (`dopo_quelli_di_prima`), perché l'indice è il seme dell'aspetto. Se l'area si allarga (`BOUND`): i semi
  degli alberi si contano da `CONFIG.city.semi` e non dall'angolo dell'area, e le quote della città si calcolano nella finestra di
  sempre (`_quote_lavorate`). Allargata l'area da −840 a −1800 senza zolle nuove, vie, edifici e vertici erano quelli di `main`.
* **Fonti**: la release Overture di ottobre non arrivava a ovest di est −1548. La striscia mancante viene da quella di novembre, in
  file a parte (`striscia_ovest`, `tools/.cache/*-ovest.json`). Overture tiene online solo le ultime due release: se l'elenco di una
  release è vuoto lo script si ferma prima di toccare la cache. **La cache non si può riscaricare**: c'è una copia
  fuori dal progetto, il percorso è nel resoconto di `docs/DA_FARE.md`.
* **Ponte della provinciale sulla Gravina** (`PONTI_VIE` in `src/rete.js`, `Tiles._ponteVia`): la CTR dà circa 11 m di luce, 5–6 m fra
  i parapetti e le sponde 3 m sotto la strada; sotto, il torrente passa. Aspetto (materiali, parapetti) non verificato.
* **Passaggi a livello** (`Tiles._passaggi`): dove una via carrabile incrocia i binari in piano, il ferro si porta a filo della strada
  (rampa del 2,5 %) e sulla carreggiata c'è la pedana con le rotaie. Sbarre (alzate) e croci di Sant'Andrea solo in `BARRIERE`: la FAL
  su Via Madonna della Stella (−854, 975), confermata dal committente; forma indicativa. La RFI sulla provinciale
  (−110, 1531) è a raso in OSM, sbarre non verificate.
* **CTR a nord**: campi, uliveti e vigneti della zolla nuova (`suolo_ctr`, dove OSM tace) e altezze gronda − piede (`altezze_ctr`) per
  349 edifici su 512, nella zolla nuova e in città a nord di 870 m. Contro le stime lo scarto mediano è 1,3 m, oltre 3 m in 75
  casi. Le tabelle curate (villette, piani verificati, scuole) vincono. Il volo è del 2006: le case più recenti restano stimate.

### Canyon, torrente e campi a nord-ovest (14/12/2026)

Il DSM a 30 m e la griglia a 15 m perdevano le forme; qui vengono dal DTM a 8 m e dalla CTR 1:5000 della Regione Puglia.

* **Forma del canyon** (`quote_fascia` in `tools/genera_dati.py`, `GEO.fascia`, `Relief.scarto`): scarti fra DTM e griglia fine ogni
  7,5 m, fino a 100–145 m dal torrente e nella valletta laterale; 7 436 punti, da −4,8 a +3,2 m, passo 0,2 m. I riquadri toccati
  (`Relief.nelCanyon`) hanno da vicino la maglia di 7,5 m. Maglia − DTM: mediana 0,08–0,15 m (nella gola prima era 6–10 m troppo
  bassa), da lontano 0,18–0,42 m. I riquadri del canyon con strati preparati, prima fissi,
  ora si scaricano (`t.preTenuti` conserva gli strati): i fissi scendono da 59 a 51.
* **Torrente** (`asse_ctr`, `letto_ctr`; `GEO.river`, `riverY`, `riverW`): asse, larghezza (1,7–14,4 m) e quota dell'acqua (da 340,0 a
  322,4 m s.l.m.) dalle sponde della CTR, per 2 236 m. `src/alveo.js` ritaglia l'alveo nel terreno del riquadro e disegna sponde e
  acqua con sezioni ogni 5 m; l'acqua sta almeno 0,25 m sotto il bordo e non risale mai verso valle. Dove le sponde distano più di
  4,8 m la riva digrada: la larghezza dell'acqua in quei tratti è indicativa. Più a sud resta il nastro di prima, raccordato.
* **Campi** (`campi_ctr`, `GEO.campi`, `src/campi.js`): 192 poligoni di seminativi, uliveti, vigneti e incolti. Si dipingono
  all'avvio in una griglia da 1,5 m, con la distanza dal confine, in una texture da circa 2 MB fatta dal codice; lo shader della
  città fa quattro letture per pixel. Confini netti a ogni distanza, nessun triangolo in più. **Coltura, tinta e verso dei solchi
  sono indicativi**: la CTR dice solo il tipo. Lo stesso calcolo fatto nello shader (25 letture) portava il PC da 60 a 9 fps.
* **Ulivi in filari** (`Tiles._uliviCampi`): ogni 8 m negli uliveti della CTR, solo da vicino e nella mesh del riquadro, quindi
  scaricabili. Posizione dei singoli alberi indicativa.
* **Roccia e incolto** (`gerbido`): roccia sulle due sponde, dalle linee «roccia affiorante» e dalla pendenza; attorno, erba secca
  e macchia (classe 18).
* **Binario FAL** (`Tiles._rails` con `rialzo`): da lontano la maglia larga copriva la FAL per 20 m vicino a (−855, 975). I tratti
  coperti, 84 in tutta la mappa, si ridisegnano sopra il terreno.

### Canyon a sud, cimitero, cave, Tufara e Parco di Bruno (branch `canyon-sud-cimitero`, 14/12/2026)

Stesso metodo del nord-ovest, dalla CTR 454143 (volo 2006) e dal DTM. Tutto sta nella mesh dei riquadri: si scarica e si rifà con loro,
nessuna istanza fissa e nessuna draw call in più.

* **Canyon a sud di San Michele**: ripe dalle linee quotate della CTR, triangolate su una griglia a 3,75 m (`quote_ripe`, `GEO.ripe`,
  `Relief.ripe`) sopra il DTM a 7,5 m; l'acqua sta alla quota delle sponde (`sponde_ctr`). Da vicino, entro 45 m dal torrente, le celle
  della maglia si dividono in quattro (`MeshFit.fitte`, `pezzi`), senza vertici in più sui lati del riquadro. Scarto oltre 2 m fra maglia e
  CTR: dal 27% al 2% della gola. Dove la gola incontra il centro storico l'acqua scende con una soglia.
* **Ponte della SP 243** (`PONTI_VIE` con `luci`, `Tiles._ponteArcate`, `Muri.arcata`): nella CTR è un ponte solo, lungo 38 m e largo 6,6,
  con l'acqua 10 m sotto la strada. Tre arcate in pietra come nella vista di Earth del committente; luci, imposte e terreno fra le pile
  (`suolo`) sono **indicativi**.
* **Cimitero** (`cimitero_ctr`, `src/cimitero.js`, edifici di tipo 14): 157 file di cappelle, 13 aiuole, 41 alberi. La cinta è continua: 578 m di muro
  sul confine del recinto (1019 m), il resto sono schiene di cappelle. La CTR dà 411 m di muro a tratti e nessun cancello: non ce n'è uno.
  **Indicativi**: divisione in cappelle, altezze, colori, specie degli alberi, cipressi in più attorno alle aiuole a est.
* **Cave di tufo** (`cave_ctr`, `GEO.cave`, `src/cave.js`): otto linee di parete (`CAVE_PERCORSI`) fra gli spigoli veri della CTR, dritte
  fra uno spigolo e l'altro: doppio gradone a nord col ripiano, setto di roccia e fossa rettangolare a est, e la piccola cava a nord del
  Parco di Bruno (salto 5–23 m). Bordo e fondo di ogni lato stanno su una retta robusta per le quote della carta; ogni spigolo porta anche
  la larghezza del ripiano. Il terreno ha due valori sulla linea (`Cave.quota`) e i triangoli si dividono lungo la parete
  (`Cave.taglia`), da vicino e da lontano. Fondo nudo, 4,4 ha, dove la CTR non classifica il suolo. Colore del tufo e strati indicativi.
* **Tufara** (`tufara_ctr`, `GEO.tufara`, `src/tufara.js`): 9 «edifici diroccati» della CTR come ruderi senza tetto (tipo 15; altezza
  3 m, profilo e varchi **indicativi**, la CTR non ha quote di gronda), 72 gradoni lungo le linee «roccia affiorante» col salto del DTM,
  33 alberi isolati. Uliveto e frutteto (tipo 7 dei campi, un albero ogni 6 m) dai contorni veri. Nessuna grotta o facciata rupestre
  inventata.
* **Parco di Bruno** (`parco_ctr`, `GEO.parco`, `src/parco.js`, `src/muri.js`): 647 m di muro di cinta lungo le due vie, 374 m di muretto sul
  ciglio e l'ingresso ad arco accanto al ponte (la «tettoia» con la croce della CTR, gronda 4,3 m sopra la strada). Bosco fitto, 3,6 ha, al
  posto degli uliveti del 2006: contorno, passo e specie **indicativi**, dalle viste di Earth; l'arco è 2 m più a ovest che nella carta, sul
  vialetto di OSM. Da lontano un albero su due, 4 triangoli l'uno. Fuori dal bosco restano gli ulivi
  nei campi della CTR e la macchia negli incolti (`Tufara._macchia`); da lontano un ulivo su due e un cespuglio su tre, 4 triangoli l'uno. Specie, sesto e posizione delle singole piante **non verificati**. I due riquadri del Parco, (−360, −660) e
  (−360, −420), ora si scaricano; a maglia fine resta fisso chi ha le case del centro storico.
* **Campi a sud** (`CAMPI_SUD`): seconda zona di `Campi`, est −600…180, nord −804…−330, 102 poligoni.

### Cave a sud e le vie per arrivarci (coda 04, 26/12/2026)

* **Zolle**: un riquadro nuovo, `cave-sud` (est −360…−120, nord −1380…−1140). I due riquadri da est −120 a 360 restano nella zolla del
  bosco (la strada compressa non li tocca): lì le vie vere entrano nella rete (`STRADE_CAVE`) e `tipoZolla` li legge come città.
* **Pareti** (`CAVE_PERCORSI`, dalla CTR): chiuso il fondo della fossa rettangolare (fino a nord −1195), il suo lato est e lo sperone di
  roccia a est del piazzale di Via Manzoni (due facce, fino a nord −1269). `FASCIA_CAVE` porta il DTM grezzo fino a nord −1285.
* **Vie** (reali, percorribili perché chiudono un anello con la città): Via Alessandro Manzoni (OSM w307087142) e Contrada Cozzarolo
  (OSM w682777056, senza nome in OSM: nome di Google Maps). Oltre l'incrocio Via Manzoni scende alla SS96 ed è decorativa (cieca qui).
* **Bordi** (`STRADE_BORDI`, `Muri.bordiCave`, solo da vicino): muro di tufo, muretto di cemento con la rete, guardrail, sterpaglia,
  alberi giovani e la torretta di tufo, visti su Street View di ottobre 2025; estremi, altezze e colori indicativi.

### Periferia a mano (coda 11, 27/12/2026)

* La periferia si rifinisce zona per zona in `src/periferia.js`: `VERDE` (contorni o linee con passo e raggio delle chiome, entrano negli alberi
  di `Scenery.trees`, quindi istanze con la versione lontana) e `MURI` (nella mesh dei riquadri, solo da vicino). Altezze e fronti veri stanno nelle
  tabelle di sempre (`LIVELLI`, `dati/prospetti.json`), una casa per volta.
* Il confronto si fa con la vista ortogonale dall'alto alla stessa scala del satellite (1 px = 0,256 m a zoom 19).

### Dal Ponte Acquedotto allo Stadio (branch `canyon-nord-ponte`, 14/12/2026)

Stesso metodo, dalla CTR (fogli 454132 e 454131) e dal DTM, confrontato con quattro viste di Google Earth del committente (6 giugno 2024,
solo riferimento visivo). Tutto nella mesh dei riquadri: nessuna istanza fissa e nessuna draw call in più.

* **Terreno e torrente**: gola dal DTM e dalle linee quotate della CTR, acqua fra le sponde della carta. Il finto muro di roccia con le grotte
  a nord del ponte non c'è più. Il centro storico (maglia 5 m) resta com'era: dietro le case del ponte il suo terreno arriva a 7 m sotto il vero.
* **Via Menini** (`RIPIANI` in `genera_dati.py`): pendenza massima 18% (prima 46%), con un ripiano al posto del salto.
* **Case su ponte e Belvedere** (zona `[-10, 165, 165, 345]` di `dati/ctr-zone.json`): sagome e altezze della CTR, casa per casa.
* **Facciate dalla Foto 4** (`tools/foto_case.py` → `dati/case-foto.json` → `Buildings.fotoCase`): la foto obliqua è stata calibrata su 13 spigoli
  della CTR; se ne leggono tinte, tetti e aperture, contate a mano. 91 lati visti: 86 aperture, 58 lati ciechi come nella foto.
  Posizioni entro mezzo metro, misure a grandi linee. **Indicativi**: ritmo delle finestre sui lati nascosti, tinta delle case non visibili,
  altezza di tre volumi cambiati dopo il 2006. Un balcone contato resta senza lastra se sporgerebbe sulla carreggiata.
* **`src/canyon-nord.js`**: parapetto a valle e muro dell'orto di Via giudice Montea (altezze **indicative**, 0,9 e 2 m); boschi dentro i contorni
  della CTR (`GEO.canyon_nord`: 7,6 ha di conifere, 1,8 di latifoglie), Pineta di Parco Robinson, alberi isolati e 95 gradoni di roccia
  (`Tufara.rocce`, in comune col sud). Passo, altezza e specie **indicativi**: vicino al ponte quasi solo cipressi, più pini verso lo Stadio. La Roccia
  dell'amore è nuda come nella foto, anche se la carta del 2006 la dà a conifere; il suo contorno (`ROCCIA`) è a occhio.
* **Scarico**: fra il ponte e lo Stadio si tengono gli strati preparati dei riquadri con meno di 8 000 triangoli, che così si scaricano:
  (−360, 300), (−120, 300), (−360, 540) e (−120, 540). Restano fissi quelli con le case: (−120, 60), (120, 60), (120, 300) e (120, 540)
  (quest'ultimo scaricabile costava 1–2 MB oltre il limite di 98 MB nel giro: decisione del committente del 15/12/2026).
* **Memoria**: dopo l'avvio `Buildings.liberaElenchi()` butta gli elenchi di finestre, balconi e vasi (circa 2 MB), che stanno già negli strati
  dei riquadri e nelle istanze; con `&copie` restano, per `profilo-purgatorio.mjs`.
* **Ritocchi del 15/12/2026** (tre viste di Earth del committente, solo riferimento visivo):
  * *A nord del ponte* (`GEO.canyon_nord.muri`, `sentiero`): 30 tratti di muro della CTR (a secco, di sostegno, in calce; 537 m) e il
    «vialetto pedonale» che scende a tornanti sotto la strada e passa sotto il ponte. Altezze **indicative** (0,45, 0,75 e 0,9 m).
  * *Sponda ovest* (`SpondaOvest`): via i due blocchi piatti di roccia; la via sale con una pendenza sola (circa 13%) dall'impalcato (−12) alla
    quota del DTM sul pianoro (−1,2), tornante compreso (prima 45%); il «muro sostegno» CTR fra i due bracci fatto a strati con le grotte alla
    base; i muri della CTR lungo rampa, ciglio e prato (`muri_ovest`, 580 m) e le «strada non asf.» del margine del pianoro (`sentieri_ovest`,
    590 m); la torre sul piccolo rudere CTR a (−92, 268), che non si disegna più come rovina.
  * *Parco Robinson e conca* (`GEO.canyon_nord.parco`): le «aiuola» della CTR come siepi basse (1 236 m), le terrazze dai muri in calce e di
    sostegno (636 m), la piazzetta semicircolare lastricata dal «marciapiede» CTR attorno a (135, 566); lì e fra le aiuole niente alberi.
    Nella conca (`CONCA`) alberi **indicativi**, fitti sui bordi e radi al centro, dove nella Foto 3 c'è roccia nuda. Le case sulla conca
    hanno sagome e gronde della CTR (zona `[110, 343, 215, 485]`) e aperture indicative (`docs/VINCOLI.md`); tolto il casotto OSM di 18 m²
    a (192, 372), che non c'è né nella CTR né nella foto.
* **Prove**: `canyon-nord.mjs` (le quattro angolazioni, due raccordi, le tre viste del 15/12/2026, la rampa e la conca) e `giunture.mjs`
  (fessure fra riquadri vicini).

### Stadio, due ponti, Pineta Vecchia e Grottesolagne (branch `stadio-ponti-grottesolagne`, 15/12/2026)

Fascia est −420…1160, nord 740…1520. Fonti: CTR 1:5000 (volo 2006), DTM a 8 m, otto viste di Google Earth del committente (giugno 2024) con la
camera nell'indirizzo: proiettando le sagome OSM su quelle viste lo scarto è circa un metro, quindi si misura sulla foto.

- **Altezze degli edifici** (`altezze_ctr`, `FASCIA_STADIO`): la gronda della CTR prende il posto delle righe in serie del blocco 4.8c (piani messi a
  intervalli di numeri civici). Restano le righe viste davvero su Street View (`b['visto']`). Edifici fuori di oltre 2 m: da 81 a 5.
- **Isolati divisi** (`isolati_ctr`): una sagoma OSM che copre più corpi con gronde diverse (salto oltre 1,5 m) si divide sulle linee «dividente
  edificio civile». I corpi nuovi vanno in fondo all'elenco: il posto è il seme dell'aspetto, e gli altri non cambiano.
- **Fiera e stazione** (`src/stazione.js`, `corpi_earth`): spiazzi come terreno tagliato sul contorno, tinte e tetti dalle foto.
- **Terreno** (`RIPE_ALTRE` in `genera_dati.py`): tre griglie a 3,75 m dalle linee quotate (gola sotto lo Stadio, lama dei due ponti, parete nord di
  Grottesolagne), sfumate ai bordi. Nella lama il fondo era 2 m troppo alto. Sotto i ponti passa un affluente, non il torrente Gravina.
- **Ponti ferroviari** (`src/ponti-ferro.js`): ferro dalla CTR, arcate misurate sulla vista 3. RFI cinque luci da 13,5 m (l'ultima su Via Spinazzola), FAL
  sette da 11 m. Una campata dritta per arcata, nella mesh del riquadro dove cade il suo mezzo.
- **Boschi e parchi** (`src/pinete.js`, `GEO.pinete`): contorni «bosco di conifere», rete del campo, muro e vialetti di Villa Margherita. Alberi
  nella mesh dei riquadri: 21 triangoli da vicino, uno su due a 4 triangoli da lontano, uno su quattro oltre 900 m. Dentro quei contorni le
  istanze di `Tiles._trees` non si mettono più.
- **Memoria**: `RoadConformer` tiene i punti delle vie in un solo `Float64Array`; `_pesoCache` si svuota a fine riquadro.
- **`difetti`**: il caso «sotto» ignora le facce rivolte in giù (intradosso di un arco); le «scarpate» contano anche le chiome nella mesh.

## 2c. Le strade per il Bosco e il P.I.P. (fase 3.4, blocco F)

**Zolle.** Il diorama non è più un rettangolo solo: è fatto di tre zolle (`ZOLLE` in
`tools/genera_dati.py`, `GEO.meta.zolle` nel diorama). La città, il P.I.P. a est e l'appendice
del Bosco a sud. Quote e uso del suolo coprono il riquadro che le contiene tutte
(`GEO.meta.area`); i buchi fuori dalle zolle si riempiono (`fill_masked`) ma non si disegnano.
`Tiles` tiene una griglia che vale `null` fuori dalle zolle, `World.inZolle(e, n, pad)` dice se
un punto è dentro, e il plinto è un blocco per zolla. La minimappa è trasparente fuori.

**P.I.P. - Zona Artigianale.** Vie reali a scala reale, con i capannoni. Solo l'etichetta.

**Tracciato reale compresso (regola in `CLAUDE.md`).** La strada del Bosco parte dal vero
tracciato Overture (`BOSCO_ROUTE`, 5 397 m), lo riduce in scala 0,125 (circa 760 m), lo
semplifica e lo ammorbidisce (`chaikin`). Si attacca alla città nel nodo reale (356, −1060), ha i
nodi `bosco:svolta` e `bosco:rifugio` e finisce con una goccia. Gli angoli restano quelli reali.
Il torrente si taglia prima dell'appendice.

**Bosco di querce.** Copertura `querce` (12): un cerchio di 95 m con una radura di 24 m attorno
al rifugio (8 × 6 m, alto 3,6 m). Nel diorama `COVER.QUERCE` colora il terreno e posa querce
procedurali (tronco e chioma tonda, densità 0,6) lontane dalla carreggiata. La scheda del Bosco
si apre entro 60 m dal centro; il rifugio ha solo l'etichetta (nessuna fonte).

### Il Bosco da vicino (fase 3.4, blocco L)

**Strada fino al vivaio.** `bosco_chain()` costruisce il tracciato a pezzi: fino a `QUERCUS_A`
compresso (0,125), poi a scala reale attraverso l'area Quercus fino all'incrocio `BOSCO_J`, poi
di nuovo compresso lungo la strada reale OSM (`VIVAIO_ROUTE`, 3 212 m) fino a `VIVAIO_REAL`, e a
scala reale fino all'incrocio con Contrada Annunziata, dove c'è la goccia. Ogni zona a scala
reale ha un'ancora (`ZONA_Q`, `ZONA_V`): un punto reale dentro la zona va nel diorama con
`bosco_map` (ancora + scarto reale); fuori dalle zone, a lato del vertice più vicino della strada
compressa. Tratti di strada: 950 m fino all'area Quercus, 674 m fino al vivaio (8,5 km reali).
Zolle: il Bosco si allarga a ovest (−120, 600, −1860, −1140) e si aggiunge `VIVAIO`
(−600, 360, −2340, −1860); 11 riquadri in più. Le quote lì sotto sono di un altro posto (la valle
a sud della città): si smussano molto e si dimezza il rilievo. **Da `bosco-reale` non più nelle due zone a scala reale** (sotto).

**Area Quercus** (ex area ristoro «Marcuccio», in OSM «Rifugio Bosco Difesa Grande»): ristorante
col tetto rosso (w411141350), i tre campi OSM (tennis al centro, calcetto ai lati, con le righe, le
porte o la rete e la recinzione a giorno), la tribunetta, i tavoli nella radura, il parcheggio
«Terra Rossa» sterrato a lato della strada. Maneggio e giochi tolti nel blocco M1: il committente
ha detto che non ci sono, e dove stava il maneggio torna il bosco.
**Vivaio forestale**: edifici OSM (il lungo col tetto in coppi), vasche con l'acqua verde, aiuole in
file. **Base Scout** nel grande campo a nord della strada. **Area pic-nic** davanti al vivaio:
spiazzo di ghiaia che segue il terreno, staccionate a due traverse (in basso e in alto), scaletta
col corrimano, la **scritta «SIC DIFESA GRANDE»** (lettere a blocchi 5 × 7, alte 1,7 m, inclinate
sul pendio e rivolte alla strada, con la foglia) e, sul prato, vialetti bordati di travetti,
tavoli, querce giovani coi tutori, pini, cipressi e un lampione.

**Uso del suolo** (`bosco_cover`): ogni cella delle zolle del bosco torna al punto reale
(`bosco_real`) e diventa querce (12) se sta nei poligoni OSM del Bosco Difesa Grande o del Bosco di
Gravina, campo altrimenti; `bruciato` (13) dove il satellite mostra gli alberi morti; `fitto` (14)
entro 42 m dai sentieri; prato (`sport`) nelle radure dell'area Quercus e del pic-nic; `cava` per
il parcheggio. Nei riquadri le querce hanno densità 0,42, le querce morte sono tronchi grigi.

**A piedi nel bosco.** I sentieri OSM attorno all'area Quercus (`QUERCUS_SENTIERI`) con la via di
servizio w647001048: 524 m a scala reale, flag 32 e 8 («Sentiero nel bosco»). Il mezzo aspetta alla
via di servizio, come nel centro storico.

**Bosco fitto** (sezione 6f, `Forest`): nelle celle `fitto`, su una griglia sfalsata di 3,1 m
(4,3 sul telefono), querce di tre età con chioma a quattro volumi, querce morte vicino alle zone
bruciate, arbusti, tronchi caduti, sassi e foglie a terra di cinque colori. Sei `InstancedMesh`
(una draw call ciascuna, solo in vista), ombre delle querce solo su PC (le macchie di luce).
Gli alberi tra la camera e la figura si abbassano in 0,3 s e tornano quando la vista è libera.
Nel bosco la nebbia si avvicina (foschia) e la targa dice «Bosco Difesa Grande».
**bosco-reale, passo 2**: non sono più mesh fisse ma istanze del riquadro (insieme «scaricabile» di `src/istanze.js`): nascono in
`Tiles._finish`, se ne vanno in `Tiles.scarica` (con l'ultimo gruppo anche i buffer) e tornano identiche. Un gruppo per cella da
60 m: oltre 130 m (80 sul telefono) querce, querce morte e arbusti hanno una forma semplice (104 → 46, 52 → 6, 40 → 20 triangoli);
tronchi, sassi e foglie non si disegnano. Al bosco circa 140 000 triangoli in meno sul PC, 34-84 000 sul telefono.

### Il bosco reale (`bosco-reale`, passi 4-6, 16/12/2026)

**Rilievo** (`rilievo_bosco`, `GEO.boschi`): nelle zone Quercus e vivaio le quote sono quelle vere del DTM a 8 m (fogli 472012, 472013,
472051 e 472054), abbassate di 75 m a Quercus e di 45 m al vivaio (`RILIEVO_GIU`) e raccordate in 130 m (`RILIEVO_STACCO`) al paesaggio
compresso. Gli abbassamenti sono scelti perché la strada resti sotto il 12% (mai oltre il 15%). La rete percorribile cambia in un punto solo:
la via di servizio di Quercus (w647001048) torna sulla strada e fa l'anello vero di 271 m, con due sbocchi.

**Suoli** (`bosco_suoli`, zone 3 e 4 di `GEO.campi`): contorni di bosco, campi, sterrati e greti della CTR, letti dallo shader di `campi.js`.
Gli sterrati della CTR si vedono e non si percorrono.

**Area Quercus, masseria, torrente** (`src/luoghi-bosco.js`, tutto nella mesh dei riquadri): piazzale in ghiaia, pista col bordo scuro e due
isole, prato e siepi basse, edificio chiaro, struttura coi teloni verdi, muri e gradinata con la ringhiera, cipressi e pini; masseria con sei
edifici lungo la strada compressa (`masseria_posto`: progressiva 4 116 m su 5 397, a scala reale e girata di 11 gradi), muri, cipressi e ulivi;
Torrente Pentecchia con gli alberi sulle rive. Muri e siepi si aprono dove passa un sentiero (`_tratti`).

**Alberi** (`src/querceto.js`, `Querceto`): circa 6 000 sul PC, su una griglia sfalsata di 9,2 m (13 m sul telefono) dentro i contorni del
bosco; lungo i sentieri resta `Forest`. Una sola copia dei dati, 24 byte per albero (141 KB in tutto), tenuta dal gruppo del riquadro e
scaricata con lui. Due forme, due draw call al massimo: 46 triangoli da vicino, 23 oltre 130 m (80 sul telefono); ombre solo da vicino e su PC.

---

## 3. Il canyon (topologia della gravina)

* **Asse**: è il corso reale del Torrente La Gravina, orientato verso nord. Così la sponda destra è sempre quella della città e la sinistra quella di Botromagno.
* Per ogni punto si calcola la posizione relativa `t` tra il torrente (0) e il ciglio (1). Da `t` si ricava il profilo della sponda.

| Sponda | Profilo |
|---|---|
| Città (est) | fondo a −38 m, poi **falesia** fino a −20 m (fino a t = 0,32), poi i **gradoni** dei rioni fino al ciglio a 0 m: Piaggio a nord della Cattedrale, Fondovico a sud |
| Botromagno (ovest) | fondo, poi **parete ripida** a tre salti fino a −8 m, poi un ripiano fino a −3 m, poi l'altopiano che sale verso la collina di Botromagno |

* Il fondo è a −38 m: il ponte (a quota 0 sulla testata est) risulta alto circa 37 m, come quello vero.
* **Discesa dei rioni** (costante `RIONI`). Nei dati le case fitte del Piaggio e del Fondovico stanno
  oltre il ciglio tracciato a mano, cioè sull'altopiano; nella realtà i rioni scendono verso la
  gravina (la Calata Grotte San Michele scende dal Fondovico; da Piazza Pellicciari una scalinata
  attraversa il rione fino a San Michele). Così, lungo il tratto di ciglio di ogni rione, il
  terreno scende dolcemente verso il ciglio. Sotto il ciglio i gradoni partono da quella quota, e
  dove il rione scende molto la falesia si abbassa. Cattedrale, Piazza Benedetto XIII e testata del
  ponte restano fuori.
* **Quote reali come guida** (blocco G, `GEO.rioni`). Quanto scende il rione, e da quale distanza
  dal ciglio, lo misura la pipeline sulle quote Copernicus ogni 15 m lungo il ciglio est
  (`rioni_profile`): l'altopiano a 220–300 m dal ciglio contro la quota a 45 m dal ciglio, più
  metà della pendenza che resta. I 45 m vicino al ciglio non si usano: a 30 m di maglia, e dopo lo
  smusso, il canyon "sbava" dentro le case e la discesa verrebbe esagerata (30–40 m). Per lo
  stesso motivo se ne usa il 45% (`RIONI_SCALA`): Piaggio fino a 17 m (prima 8 m), Fondovico circa
  12 m come prima, con la forma presa dai dati (più profondo a sud e a metà Piaggio). Nel diorama
  `rioneDrop` allunga larghezza e dissolvenza quando il rione scende di più (11 e 7,5 volte la
  profondità), così le vie restano entro le pendenze di prima: massimo 19% vicino alla testata del
  ponte. Restano disegnati a mano: linee dei cigli, fondo, falesia, gradoni e sponda di Botromagno.
* **Salite e discese vere** (blocco N1, `GEO.centro`, `Guida` nella sezione 4). L'altopiano lato città
  segue le quote Copernicus: la pipeline prende il DSM grezzo su una griglia a 10 m attorno al terreno
  disegnato a mano, il percentile 20% su 90 m dei soli pixel a più di 120 m dal ciglio est (vicino al
  ciglio la cella da 30 m prende dentro il canyon: con i pixel a più di 25 m la Cattedrale veniva −13,8 m,
  con 120 m −0,3), la sfocatura dei soli valori noti (35 m, noti oltre 150 m dal ciglio), il prolungamento
  **piatto lungo la normale** fino al ciglio, lo smusso finale (20 m); in GEO una griglia a 20 m con le quote a
  0,1 m (circa 3 KB compressi) e la guida sul ciglio ogni 10 m di nord. Vicino al ciglio una discesa morbida
  porta alla quota del ciglio di prima, rioni compresi, o alla guida se è più bassa (a sud del Fondovito: lì
  il ciglio scende fino a −15 m, e i gradoni scendono con lui). Senza esagerazione (×1, scelta del
  committente; ×1,5 di riserva in `CONFIG.terrain.relief`). Quote nei punti noti: Cattedrale −0,4,
  Purgatorio +0,5, Piazza della Repubblica +4,3, Porta San Michele +4,9, San Francesco +10, Pellicciari −0,1.
  Vie del mezzo nel centro storico (14,1 km) per pendenza, prima → dopo: entro il 2% dall'84% al 36%,
  2–4% dal 6 al 31%, 4–6% dal 3,5 al 17%, 6–9% dal 2,8 al 7%, 9–13% dall'1,5 al 4,6%, 13–18% dall'1,9 al 4,2%,
  oltre il 18% niente. Per restarci c'è un **limitatore sulle quote degli incroci** (`#limitNodes`): sul grafo
  delle vie del mezzo, se la salita media tra due incroci supera l'85% del 18%, le due quote si avvicinano
  (le testate del ponte restano ferme); poi il terreno si adatta alle vie.
* **Il pendio vero del Fondovico** (blocco N2, `PENDIO` e `pendioFondovico` nella sezione 4). Fino al blocco N1 dove sta
  San Michele delle Grotte c'era un pianoro a −6 m, più alto del cancello (−12): a sud di nord −110 la discesa del rione
  sfumava e restava la guida. Ora, da nord −212 a −118 e fino a 72 m dal ciglio, il prato scende dalla Calata San Giovanni
  Battista (−9 m) alla terrazza, che sta 2 m sotto il cancello (la scalinata della foto a 360°) e scende dolce da −14 a
  −16,5 m; accanto il prato verde a cuneo, poi la parete di roccia che risale di 6 m in 12 m e la macchia; oltre il parapetto
  la scarpata verso il canalone dei cipressi; sotto il ponticello la testa del canalone, 5,5 m più giù. Non alza mai il
  terreno; il ciglio si abbassa col prato e i gradoni scendono con lui. Le quote Copernicus (terrazza −18, chiesa −21)
  confermano la discesa ma vicino al ciglio «sbavano» nel canyon. Lungo la terrazza il raccordo del terreno coi sentieri è
  corto (2,5 m invece di 9), e sotto il ponticello il terreno non si appiana. Vie del mezzo, Piazzetta e Via San Vito
  Vecchio restano fuori; abitazioni rupestri invariate (21).
* **La gola di Capotenda** (blocco N5; dal 14/12/2026 alle quote vere). A nord-ovest, tra il belvedere del Padre Eterno e il guado,
  l'incisione a mano del blocco N5 è sostituita dal DTM a 8 m (2b-bis): `GOLA` tiene i colori del calcare chiaro a strati
  (`GOLA.pal`), i sette laghetti (posizioni indicative, `GOLA.laghi`), dove l'alveo si allarga, e il guado: acqua bassa per 4,6 m
  attorno ai sassi, che sporgono circa 35 cm. Il raccordo del terreno coi sentieri resta corto (2,5 m).
* Il canyon e i rioni sono disegnati a mano solo dentro `CONFIG.terrain.proc` (est −360…460,
  nord −380…600); fuori ci sono le quote reali Copernicus, con il letto del torrente inciso nella
  valle (`Ravine.bed`). Tra i due, una sfumatura di 110 m (`Terrain.procWeight`), di 220 m a sud
  (`bandSouth`, blocco D), dove le quote reali stanno 15–30 m sotto l'altopiano del centro.
* **Gradino a sud della città, corretto nel blocco D.** Il ciglio est prolungato dalla pipeline
  cominciava con lo stesso punto ripetuto tre volte: il tratto lungo zero, senza verso, faceva
  credere al terreno che tutta la fascia a sud-est di quel punto stesse dentro il canyon. Lungo
  il confine della fascia (circa nord −390…−430, da Via Goito a Via Tripoli) c'era un salto di
  15–18 m che le vie salivano quasi in verticale (fino al 1 600% su 5 m). `Polyline2D` ora scarta i
  punti ripetuti, e `extend_rims` non li scrive più.
* **Pendenze** (blocco D). Le vie del mezzo nel centro storico (zona Z0) non superano il 18%
  (`CONFIG.road.maxGrade`): le quote di ogni tratto passano da un limitatore con gli incroci fermi,
  solo dove la salita media tra i due incroci lo permette. Via Fontana la Stella scende dal 21% al
  18%. Restano ripidi i tratti a piedi (sentiero verso Botromagno, scalinata di Via giudice Montea)
  e, fuori dal centro storico, alcune vie dei quartieri a nord sulle quote reali (Via Savoia,
  Via Giardini, Corso Aldo Moro: 29–37%).
* Il terreno viene **spianato sotto le strade** (con raccordi di 9 m), tranne sotto il ponte.
* Le **grotte** sono bocche ad arco sulle pareti lato città. Aggiungono l'effetto "città di pietra scavata".
  Di fronte al Fondovito, sulla parete di Botromagno, le **Sette Camere** (OSM n6365472958): fino a
  36 bocche fitte entro 40 m, come nella foto del complesso (blocco D).

### 3b. Il DTM della Regione Puglia (fase 4, blocco 5: analisi; blocco 6: nel diorama)

* **Fonte e licenza**: DTM della Regione Puglia, griglia ASCII a 8 m (fogli 454132 e 454143, voli 2006–2007, edizione 2008), solo
  terreno. UTM 33N WGS84 (EPSG:32633, dalla scheda dei metadati), licenza IODL 2.0, attribuzione nel README. Gli `.asc` non stanno
  nel repository. Copre il 68 % dell'area del diorama: nord da −2240 a +920, est tutto. I due fogli, nei 366 m di sovrapposizione,
  differiscono di −0,1 m (scarto 1,1 m). Strumento: `tools/dtm_puglia.py` (`tutto` scrive `tools/test/shots/rapporto-dtm.md` e le
  immagini `dtm-*.png`), più `tools/test/terreno-diorama.mjs` (quote del terreno disegnato, sola lettura).
* **Tra DTM e Copernicus** (Δ = Copernicus − DTM, griglia 10 m): su terreno aperto −0,7 m di media (mediane per blocchi da −1,4 a
  +0,6 m, nessuna inclinazione): un piccolo scarto verticale, non un errore di datum. Nella città moderna +5,4 m e nel centro storico +4,1 m
  (tetti e alberi); sotto vegetazione 0,0. Spostamento planimetrico stimato +7 m est, −13 m nord, sotto la risoluzione di Copernicus: da non usare.
* **`quota0` = 358 m è alta**: nella Cattedrale il DTM dà 351,7 m (−6,3 m), mentre il diorama sta a −1,1 m. Il 358 veniva dalla guida
  Copernicus, che comprende i tetti. Su tutto l'altopiano della città il terreno disegnato è circa 5–6 m sopra il vero.
* **Il canyon vero è molto più profondo**: fondo a −50…−59 m contro i −38 del diorama; `riverY` è in media 5,4 m sopra il DTM (fino a
  +10 m tra nord −300 e 0). Il profilo è una V più larga delle pareti disegnate. Sul ciglio disegnato il DTM vale −19 m (est) e −19 m
  (ovest) contro −8 e −3 del diorama. Il versante di Botromagno e tutto il sud-ovest sono oltre 20 m sopra il vero.
* **Punti sensibili** (quote rispetto a `quota0`, DTM / diorama): Cattedrale −6,3 / −1,1; belvedere −8,3 / −0,4; testata est del ponte
  −19,7 / −4,9; testata ovest −18,3 / −4,8; muraglioni (6 vertici) −32…−54 / −17…−32.
* **I cigli non si ricavano dal DTM con una soglia**: l'inizio della parete (discesa > 50 %) sta a +6 m (est) e +8 m (ovest) dal ciglio
  disegnato, ma con la soglia del 25 % la mediana va 32 m indietro e 34 profili su 124 non sono determinabili. I cigli, le falesie e i
  muraglioni restano linee disegnate a mano.
* **Decisione del committente per il blocco 6 (ibrida, 11/12/2026)**: dal DTM `quota0` ricalibrata (circa 352 m, così Cattedrale e
  altopiano restano vicino allo zero), le quote dell'altopiano, il fondo del canyon (`riverY`), il profilo delle pareti, il versante
  ovest e sud-ovest (Botromagno) e le quote delle testate del ponte (il ponte riprende il salto vero rispetto a Cattedrale e torrente).
  Restano **vincoli geometrici**, adattati alle nuove quote: cigli, falesie e muraglioni come linee di taglio verticale (la maglia di 8 m
  smusserebbe pareti e muri di contenimento). Oltre il bordo nord del DTM (nord +920) un raccordo morbido verso Copernicus, fino a
  quando i fogli nord entreranno col blocco 8. Da preservare: vie entro il 18 %, appoggi del ponte, grotte rupestri, muraglioni
  (`simula`, `difetti`, `rasoio` verdi), a passi piccoli con scatti prima e dopo.
* **Come è fatto (blocco 6, 12/12/2026, branch `fase4-6-dtm`)**:
  - `genera_dati.py` legge i due zip dai Download (`load_dtm`, con `tools/dtm_puglia.py` e `pyproj`); senza zip la pipeline torna da
    sola a Copernicus e a `quota0` 358. Con il DTM `quota0` = 352 (`ALT0_DTM`) e `GEO.meta.dtm` porta l'attribuzione.
  - `GEO.dem` (30 m) dentro i fogli è il DTM; il **raccordo** (`dtm_raccordo`) toglie a Copernicus lo scarto mediano misurato nei
    150 m dentro il bordo (nord −0,1 m, sud −0,7) e sfuma su circa 40 m: niente gradini al bordo nord +920.
  - `GEO.centro` (guida dei rioni) dal DTM senza percentile; `riverY` dal letto del DTM (da 315,8 m a nord a 298 a sud; 307,9 sotto
    il ponte); `Ravine.locate` dà il fondo vero nel punto (`fy`), `CONFIG.terrain.floorY` (−46) resta solo per gli strati del tufo.
  - `GEO.canyon`: il DTM a 8 m dentro il riquadro disegnato a mano (103 × 123 celle, 0,1 m, circa 7 KB compressi). In
    `Terrain.sampleProc0` la falesia e i gradoni (lato città) e la parete a tre salti (Botromagno) seguono la quota del DTM normalizzata
    fra fondo e ciglio (`Canyon.u`), al posto della distanza dal torrente; i gradini disegnati restano. L'altopiano di Botromagno è il
    DTM, preso 10 m oltre il ciglio fin sul ciglio (`westTop`): così il ciglio resta un taglio verticale invece del pendio smussato a 8 m.
  - Ponte Acquedotto: impalcato a −12 (340 m s.l.m.; DTM 338,3 e 339,7 alle testate, Earth 341); Via giudice Montea scende dal
    Belvedere (−1) alla testata est; la rampa a piedi ovest sale da −12 a −7 al 12 %. Altezza sul torrente 32 m (la scheda dice 37 m,
    con fonte: non toccata).
  - Ritocchi per tenere i vincoli: tetto di volo del V-22 386 (stessa quota vera), due case con gronda assoluta in `dati/edifici.json`,
    balconcino e parapetti del sagrato della Cattedrale solo lontano dalla via, base delle case al punto più basso dei lati, grotte mai
    sopra vie e sentieri, conci delle rovine di Botromagno a 0,6 m dal sentiero.

---

### 3c. Quote vere in tutta la città (branch `quote-dtm`, 13/12/2026)

* **Fogli nord**: 454131 e 454144 attivi. Città e P.I.P. coperti al 100 % dal DTM, nessun buco; nelle sovrapposizioni i fogli
  differiscono in media di 0,23 m al massimo. A nord del vecchio confine (nord 873) c'era Copernicus: il Castello Svevo stava
  11 m troppo in basso, la Stazione 3.
* **`dati/quote.json`**: le griglie fuori da `geo.json`. `dem` a 30 m ovunque e `fini` a 15 m (città 193 × 209, P.I.P. 49 × 65);
  `Relief.at` prende la fine se contiene il punto. 66 KB, 28 compressi (a soli 30 m erano 20 e 8). Una zolla futura porta la sua.
* **Scarto diorama − DTM** (`dtm_puglia.py scarti`, punti ogni 10 m): fascia nord 2,1 → 0,3 m, città a sud 1,1 → 0,5, P.I.P. nord
  0,6 → 0,1; nessuna zona con punti oltre i 5 m (prima il 4 % a nord).
* **Binari: `dati/opere.json`** (`tools/opere.py`). Il DTM è solo terreno e sotto i ponti dà il fondovalle, come la CTR. Criterio:
  (1) quota della linea «binario» della CTR entro 3 m, altrimenti DTM; (2) livelletta massima 35 per mille, che alza il ferro dove
  il terreno scende più in fretta (spalle dei ponti: fino a +4,8 m sulla FAL a ovest) e non lo abbassa mai; (3) retta fra le
  spalle del ponte intero, anche se OSM lo spezza; (4) `ECCEZIONI` scritte a mano con la fonte: oggi una, la FAL che sottopassa la RFI
  a (33, 1255). Ogni tratto porta linea, scartamento, asse, profilo e trincea: una linea più lunga aggiunge tratti.
* **Trincee** (`src/trincee.js`): dove il ferro corre sotto il terreno questo si ritaglia come nei sottopassi, con fondo e muri.
  Vicino al centro disegnato a mano il ferro torna a seguire il terreno (`Terrain.procWeight`); dove i binari stanno a mezza costa
  il riquadro ha la maglia a 7,5 m (3 riquadri).
* **Limiti**: muri della trincea e spalle non verificati su foto; la quota della FAL sotto la RFI è interpolata fra i due capi
  (circa 4,5 m liberi); il ponte della SP243 sul torrente resta un rilevato pieno, come prima.

## 4. Edifici e monumenti

| Elemento | Resa |
|---|---|
| Case del centro storico (blocco N1) | Prisma sulla sagoma senza la faccia di sotto; nei muri la quota del suolo per vertice (`SURF.OLD`): lo shader disegna lo **zoccolo** in conci squadrati che segue la strada, con la cimasa, il **marcapiano** ai piani (contati dal tetto), il **cornicione** con l'ombra e qualche **pluviale** all'angolo, a costo zero in triangoli. Le case con più di 2,5 m di dislivello scendono **a gradoni** nel verso della pendenza, come nei rioni. Le file delle finestre sono orizzontali; la porta sta alla quota della strada davanti alla sua colonna, coi **gradini** (alzate uguali, pedate da 30 cm) se la soglia è più alta e c'è posto fuori dalla carreggiata, altrimenti è una finestra; sotto un piano terra molto rialzato, una porta a filo strada. |
| Finestre, portoni e balconi (blocco N1) | Il pannello di ogni finestra si allarga per la **cornice di pietra** e il **davanzale**; lo shader (`SURF.WIN`) ci disegna le persiane a stecche a due ante (o i vetri scuri col telaio), i **portoni** in legno a riquadri con la battuta e, su un portone su tre circa, la **lunetta** ad arco (fuori dall'arco il pannello sparisce). Circa una finestra alta su otto è una porta-finestra col **balcone**: lastra di pietra su due mensole e **ringhiera** di ferro con le sbarre, il corrimano e una fascia di riccioli disegnati dallo shader con l'alpha test; ogni tanto un balcone lungo su due finestre, con più vasi. **Vasi** di terracotta coi fiori anche accanto a qualche porta. Tre InstancedMesh (lastre, ringhiere, vasi), solo entro 180 m dalla camera (`CONFIG.buildings.near`, celle da 60 m) e sul telefono la metà; mai sotto i 3,4 m sopra la carreggiata. |
| Piani veri e ruderi (blocco N2b) | Fino a N1 i piani li sceglieva il diorama per zona (`Buildings.height`: rioni 1–2, centro 2–3, oltre 3–5, a caso). Ora la pipeline ha la tabella **`LIVELLI`** (`tools/genera_dati.py`): per ogni casa rilevata un punto nella sagoma, l'id OSM se c'è, i piani e la fonte, **contati su Street View** (via e data della foto): 81 case nelle vie attorno a Via Calderoni, Via San Giovanni Evangelista, Via Santa Sofia, Piazza Benedetto XIII, Via Matteotti, Via Ingannamorte, Via Corrado, Via Vittorio Veneto e Via Fontana la Stella. Dove la cima della facciata esce dall'inquadratura il numero è «almeno N»: l'altezza va in GEO come 100 m + il minimo e `Buildings.height` prende il più alto tra il minimo e la regola. Dove non c'è una riga (e in tutto il Fondovico, dove Street View ha solo foto a 360° di notte o interne) resta la regola. Il DSM Copernicus a 30 m non distingue 2 da 3 piani (il «suolo» del DSM è fatto dai tetti stessi: scarto mediano 1,9 m nel centro), serve solo come conferma. I **28 `building=ruins` OSM** del centro storico (17 nel Piaggio, 7 nel Fondovico, 4 altrove) sono `KIND['rudere']` (7): sul contorno reale muri di tufo e calce a pezzi di 1–2 m (`Buildings.ruin`), alti da pochi decimetri a 4,5 m, con le brecce dove sono crollati, senza tetto né finestre, fondo di terra; nel cono di vista di 12° dalla ringhiera della Cattedrale (OSM n3348673132) verso il ponte i ruderi restano a 0,6 m. Nello strato «edifici» dei riquadri, quindi anche da lontano. |
| Piani delle vie principali (blocco 4.6) | In OSM molti isolati della città sono **una sagoma sola** (spesso una relazione multipoligono): la regola per superficie dava 4–6 piani a isolati di palazzi ottocenteschi di 2–3 piani. Confronto su Street View (ottobre 2025) di Via Tripoli, Via Alcide De Gasperi, Corso Vittorio Emanuele, Corso Aldo Moro, Piazza della Repubblica e Viale Orsini: in media gli isolati grandi stanno su **quattro livelli**. Da qui: in città gli isolati oltre 400 m² vanno da 4–6 a **3–5 piani** (`city_height`), i condomini del centro da 4–6 a 3–5 (`Buildings.height`, tipo 4), e 26 righe nuove di `LIVELLI` (anche i condomini, prima solo le case) con i livelli della facciata sulla via, comprese le palazzine moderne di 5–7 livelli. **Limite**: le torri di 8–9 livelli dentro un isolato unico (Corso Aldo Moro 8, Via Matteotti 18 accanto a Piazza della Repubblica) restano basse, perché alzarle alzerebbe tutto l'isolato; servirebbe tagliare la sagoma. |
| Case | Sagoma reale estrusa. Nei rioni Piaggio e Fondovico: 1–2 piani, **a gradoni** (la sagoma è tagliata in strisce di circa 3,5 m parallele al ciglio, ognuna alta quanto serve sopra il suo terreno; i tetti fanno da terrazza e sui salti si aprono porte e finestre). Nel centro storico: 2–3 piani (3,3 m per piano), toni di tufo e calce. Nei quartieri moderni: 3–5 piani e intonaci chiari. |
| Tetti | Terrazze piane con torrini, cisterne e comignoli; i piccoli corpi rettangolari hanno spesso un **tetto a capanna in coppi**. Le falde sono **ritagliate sulla sagoma reale** (divise lungo il colmo e triangolate): nessun tetto sporge sulla strada. |
| Archi | Volume di tufo con volta a tutto sesto sopra la carreggiata, ghiera in pietra chiara e finestrella sulle due fronti. |
| Finestre e porte | Pannelli istanziati lungo ogni facciata, piano per piano: persiane marroni o verdi, portoni al piano terra (fino a 32 000 istanze, una sola draw call). |
| Chiese | Pietra di tufo, tetto a capanna, **campanile a vela** sul colmo; sul lato che guarda la via un **portale** con stipiti, architrave, timpano, gradino e **oculo**. Blocco D, dalle foto: Santa Cecilia con la **lunetta** con la grata sopra la porta, Sant'Agostino con i **vasi di pietra** agli angoli della facciata, la Chiesa del Gesù (nei dati è una casa) con la **facciata bianca**, il timpano e **tre oculi**. |
| San Francesco | Facciata sul Larghetto con **rosone**, cornice marcapiano e due porte laterali con un **oculo** sopra. **Campanile** (1766, circa 40 m) all'angolo nord della facciata, tra la chiesa e il convento, un poco avanti: base con le lesene d'angolo, due ordini con finestra ad arco e balaustra, cella con quattro arcate, cupolina con lanterna e croce (Street View, blocco D). |
| Porta San Michele e Piazza Scacchi | All'imbocco di Via Matteotti le **facciate dipinte** dei due palazzi d'angolo (rosa con due balconi lunghi e giallo), con persiane verdi e botteghe; nell'angolo del palazzo rosa, al primo piano, la **nicchia** con **San Michele** (ali, spada, drago). A sud, sotto un **ulivo** in un'aiuola rotonda, il **busto in bronzo di Canio Musacchio** sul blocco con la lapide e il muretto curvo; a nord il **busto in pietra di Arcangelo Scacchi** su un alto piedistallo, con le catene (basamento da OSM). Lungo Via Garibaldi un'**aiuola rialzata** con gli alberi e le **sedute di pietra**; fioriere tonde e i due pannelli con la pianta della città. Tutto nello strato dei dettagli dei riquadri: si vede solo da vicino. |
| Quattro Fontane | Blocco di pietra dalla sagoma OSM (circa 2,6 × 2,3 m) con una lapide per lato sotto il coronamento curvo, pinnacoli agli angoli, sui lati lunghi i **due serpenti marini** e la vasca. Nel diorama l'incrocio passa più vicino che nella realtà: la fontana si sposta di quel poco che serve per stare fuori dalla carreggiata. |
| Chiesa del Purgatorio | Portale sul lato corto a sud, su Piazza Notar Domenico (dove i dati segnano la chiesa). Ai lati della porta due **pilastri di tre torri sovrapposte**, sempre più strette e rigonfie al centro (lo stemma dei Frangipane della Tolfa), che **poggiano sugli orsi** degli Orsini; sulla trabeazione il **timpano spezzato** con i **due scheletri distesi**; al centro lo **stemma Orsini** e sotto il **drappo di pietra con l'epigrafe** (fonte FAI). |
| Cattedrale | Sagoma reale orientata est-ovest (blocco D: campanile in fondo a est del fianco sud, contro la Curia, e secondo rosone subito a ovest, come su Street View). La sporgenza a nord della sagoma non sposta più l'asse. Navate laterali sulla sagoma e navata centrale rialzata con le finestre alte. **Facciata ovest tripartita da due lesene**, con **tre portali** (il centrale più grande e incompiuto, i laterali con lunetta e un **oculo** sopra), il **rosone a 24 raggi** con l'Assunta al centro, la cornice di coronamento e la croce. **Fianco sud**: portale dorico con due colonne, architrave e timpano, il rilievo della Madonna col Bambino tra San Pietro e San Paolo, e un **secondo rosone accanto al campanile**. **Campanile** a filo del fianco sud (nei dati non è un edificio a sé): quattro ordini decrescenti separati da cornici, bifore cieche, cella con arcate e balaustra, **cupola a cipolla** del 1698 con la croce di ferro. **Cappellone del Santissimo** sulla sporgenza nord (lavoro-mappa, 08/12/2026, viste 3D di Google Earth): torre ottagonale con cornice, tamburo finestrato, cupola a 8 spicchi con costoloni, lanterna e croce, fondata fino in fondo al dirupo (`DirupoCattedrale`). Niente abside esterna: la sagoma reale finisce piatta a est, contro un altro edificio. |
| San Michele delle Grotte (blocco N2) | Nel posto vero, in fondo alla terrazza (fino al blocco N1 era uno sperone sulla sagoma OSM w411139697, ora una chiesetta di un piano). Oltre il **cancello** coi pilastri e il cartello marrone, la **terrazza lastricata** (circa 4,4 m) scende dolce lungo la rupe: verso la gravina il **parapetto di conci di tufo** con la copertina chiara, curvo dove gira, coi **faretti** incassati; verso il prato un cordolo basso; sotto il parapetto **cipressi** e lecci. Accanto, il **prato verde** a cuneo e la **parete di roccia**. In fondo, nella **rupe a strati** (massi e cespugli in cima), il **portico**: grotta allargata coi due **pilastri monolitici** chiari, la cancellata di ferro, dentro la **scala di tufo** che sale verso il passaggio stretto e, dietro la grata, l'**ossario** coi teschi. Dalla fine della terrazza il **ponticello** ad arco (non in OSM: satellite e foto da drone) scavalca la testa del canalone, dove scende il **filo d'acqua** animato fino al torrente (`Cascata`); oltre, sul promontorio, la goccia della figurina e le mura (w1512581512). Tutto nello strato dei dettagli; la scheda sta sul portico. |
| Santa Lucia (blocco N2b) | Il footway OSM **w1195336380** («Calata S. Lucia» su Google, 60 m, 14% di pendenza media) scende da Via Michelangelo Calderoni (nodo OSM [48,6; 85,8]) alla chiesa **w411139356** («Ipogeo Santa Lucia» su Google): tratto a piedi cieco che finisce con la **goccia della figurina** nello slargo davanti alla chiesa (`GOCCE_PIEDI`, eccezione scritta in `CLAUDE.md`); la scheda «Santa Lucia» si apre lungo il passaggio. Via Calderoni resta una sola via fino al nodo, poi si divide. L'anello con «Via Santa Lucia» (w1512581502) non c'è: 9 m senza collegamento in OSM e nessuna foto. |
| Madonna della Stella | Chiesetta **imbiancata** con la facciata a capanna rivolta alla gravina, **campanile a vela in mattoni** sul vertice, **corpo basso con tetto a una falda** e finestra, la **roccia** alle spalle in cui è scavata la chiesa vera. |
| Palazzi | Palazzo Ducale Orsini e Museo Pomarici Santomasi: **cornicione**, fascia marcapiano e **portale in bugnato**. |
| Ponte Acquedotto | Prospetto estruso con **archi su due ordini**: 4 grandi arcate sul canyon più una fila di archetti sotto l'impalcato, circa 25 archi come l'originale. **Lesene** sui piloni, **due cornici** marcapiano, parapetti, larghezza reale 5,5 m. **Sponda ovest** (blocco 4.6, dalla foto da drone di Street View del febbraio 2019, su richiesta del committente: «esattamente così»): lo **slargo lastricato** alla quota del ponte; la via (Via giudice Montea, tracciato OSM) sale verso nord dentro una **tagliata** fra due rupi di calcarenite (blocchi estrusi con le pareti a strati e le bocche delle grotte alla base, `SpondaOvest.build`), fino al tornante, e torna a sud sul **pianoro** di calcare bianco a lastre con le chiazze d'erba, più alto di oltre 4 m (`SpondaOvest.ground` nel terreno disegnato a mano: rampa a pendenza costante, al massimo 16,4%), fra i **muretti a secco**; sopra la Madonna della Stella la **torre** (non in OSM: posizione indicativa dalla foto), in cima la **casetta di pietra** (OSM, prima col tetto rosso); sulle terrazze a sud i ruderi delle case rupestri e sul pendio verso la gola le cenge a strati con le grotte. I blocchi contano come tetti per la camera. |
| Fontana della Stella | Muro con nicchia ad arco, cornice, vasca con l'acqua, accanto alla testata est del ponte e fuori dalla strada (forma stilizzata). |
| Belvederi | Parapetti in ferro sul ciglio, nei tre belvederi dei dati, solo dove non c'è la strada. |
| Scalinate | Le 7 scalinate reali: gradini di tufo con alzate da 16 cm che seguono il terreno e parapetti bassi, e si fermano prima delle vie. Due si percorrono a piedi (blocco G): quella di Via giudice Montea (32 gradini) e quella tra Via Lettieri e Via Fontana la Stella. Le altre cinque nei dati finiscono nel vuoto e si guardano soltanto. |
| Abitazioni rupestri | 20 grotte chiuse da una fronte in muratura (tufo o calce) con porta e finestrella, sui salti dei gradoni lato città, lontano da vie ed edifici. Le fonti ne contano circa ottanta sui pendii, ma né i dati né le fonti le collocano una per una: nel blocco D si aggiungono solo le grotte delle Sette Camere, dove la posizione c'è. |
| Lanterne | Lanterne a muro accese, ogni ~16 m nelle vie entro 70 m dai monumenti (circa 100). |
| Scuole (blocco E) | 16 scuole sull'edificio reale (OSM o Overture): muri ocra o mattone con le finestre dello shader, tetto grigio chiaro; all'ingresso pensilina e due pennoni con le bandiere (Italia, Europa), un campo da gioco in resina coi canestri sul lato più libero e la recinzione verde attorno, col cancello. Solo da vicino. |
| Scuole (blocco N3) | Dalla tabella `SCUOLE` (Street View): il colore vero (mattoni arancio al Valerio, rosso mattone al Soranno, intonaco rosa a San Giovanni Bosco), le **finestre a nastro** disegnate dallo shader (`SURF.SCUOLA`, a costo zero: vetri coi montanti, davanzali chiari; montanti verdi a Montemurro, a gruppi di tre luci al Tarantino e al Valerio, con le tapparelle all'Ingannamorte), le **scale antincendio** di acciaio a zig-zag (Bachelet · IPSIA, Valerio), la tettoia curva (Valerio), la recinzione come in foto (cancellata alta, muretto con la ringhiera, azzurra). Tutte hanno l'ingresso vetrato coi gradini, dove c'è posto fuori dalla via. Benedetto XIII e San Giovanni Bosco (edifici «pubblici» del centro storico) sono trattate come scuole; il Liceo linguistico, S. G. Bosco 2 e l'Arcobaleno stanno al piano terra di un palazzo di abitazioni: solo l'etichetta. |
| Chiese della città (blocco E) | Pietra col tetto a capanna, portale con timpano e oculo sul lato della via e croce in cima; senza foto verificate niente campanili. Dal blocco N3 restano così solo le chiese senza foto e senza nome. |
| Facciate delle chiese (blocco N3) | Una tabella (`FACCIATE`, sezione 6d) con una riga per chiesa: i capi della facciata sul muro (vertici OSM), la quota dei muri, il tetto (a capanna col frontone sulla facciata, piano, o col frontone libero e il tetto della navata) e gli elementi visti nelle foto, disegnati da un solo costruttore (`Details.facciata`): lesene coi capitelli e i piedistalli, cornicioni e fasce, portali (cartiglio sotto il frontone curvo, timpano spezzato, timpano con la lunetta dipinta, ad arco, vetrato), porte laterali, oculi a anelli (anche ovali, con la grata o pieni come medaglioni), rosoni, finestre con la grata o a lamelle, file di finestre, arcate cieche, stemmi, gradini con la balaustra, ringhiere e recinti, croci di pietra, pinnacoli, secondo ordine con le volute, campanile a vela con le campane. Il colore della facciata, il frontone e il campanile stanno nello strato degli edifici (si vedono anche da lontano), i rilievi in quello dei dettagli; i **conci** squadrati o a bugnato li disegna lo shader della città (`SURF.CONCI`). Pezzi su misura: la grande **aquila** col rosone, le torri a bugnato coi merli, il coronamento con la mitra e il campanile della Madonna delle Grazie; il tetto a otto falde di Santi Pietro e Paolo; la **vela** color ruggine e la croce sul palo dello Spirito Santo; il campanile e il tamburo di Mater Ecclesiae. Rifatte: Santa Sofia, Santa Teresa, San Nicola (a due ordini, sulla piazzetta), Addolorata, Santa Lucia (la cappella imbiancata davanti alla roccia), Madonna delle Grazie, Gesù Buon Pastore, Santi Pietro e Paolo, Spirito Santo, Mater Ecclesiae e San Matteo, SS. Crocifisso (il fronte del convento), San Domenico. Fonti nel README. |
| Casino di Meninni e case rosa (blocco E) | Il Casino in pietra col tetto in coppi (dal blocco N4 il rudere, riga sotto), i pini d'Aleppo nel giardino verso la città e i cipressi dietro (FAI); le case rosa tra Via Guardialto e Via Guardialto Piccolo in intonaco rosa. |
| Casino di Meninni (blocco N4) | Dal blocco E era una villa intera col tetto: ora è il **rudere** com'è (Street View di ottobre 2025, satellite, FAI). Sulla sagoma OSM (w411138340, tipo 12 «rudere» della città) due piani senza tetto: muri spessi di pietra scura e annerita, lesene, marcapiano, cornicione crollato a tratti, zoccolo e colature, edera sui pilastri; **finestre vuote** (aperture vere: da fuori si vede il cielo) con la cornice e il **timpanetto** al primo piano, la porta al centro dei lati lunghi; **quattro torrette tonde con la cupoletta** agli angoli, più basse del cornicione, con le feritoie; dentro le **stanze scoperchiate** (muri a pezzi, il vano centrale più grande), terra, calcinacci e qualche alberello; al centro un **corpo più alto** con le aperture vuote. Dietro la **scala coi muretti a L** (satellite) sale allo **spazio piano** dei cipressi altissimi, con la radura, l'albero secco e la **cappella di famiglia** (nessuna foto: piccola, a capanna, intonaco consunto, porta, oculo e croce). Il terreno è spianato in locale (`Meninni.ground` in `Terrain.sampleReal`: il ripiano del Casino e lo spazio piano, così vie, sentiero e terreno restano d'accordo). Attorno il **muro di cinta** di conci bianchi (shader dei conci) a gradoni, coi blocchi mancanti e la copertina (`GEO.meninni.muro`, indicativo), il **cancello** aperto tra due pilastri, i **pini d'Aleppo** fitti, i rovi e il suolo scuro di aghi dentro il recinto; i due corpi bassi sul muro (w411137117, w411137478) sono ruderi (`Buildings.ruin`). Lo **sterrato** d'ingresso con la goccia nello spiazzo e il **giardino a piedi** fino alla goccia della figurina dietro il Casino (eccezioni in CLAUDE.md). **Corvi** che girano sopra il rudere battendo le ali e planando (`Corvi`, una draw call, solo entro 330 m) e, entro 90–170 m, **vento** che sale e scende con un ululato sottile e i **gracchi** dei corvi (`ForestSound`, interruttore «Suoni del bosco»). Da lontano (`Tiles._building`) un guscio semplice. |
| Casino Scacchi (blocco N5b) | In Contrada Salsa, solo da guardare (nessuna strada). Sulla sagoma OSM w411138777 (tipo 12 «rudere», oggetto `Scacchi`; la sagoma è indicativa) il **rudere di due piani senza tetto** in conci di calcare chiaro: corpo alto 12 × 10 m con la **cima crollata a gradini** di un concio, il **portale ad arco** con la cornice, la porta-finestra con la **mensola**, le **finestre del piano terra murate** dentro la cornice, le finestrelle quadre (aperture vere, `Meninni._wall`), marcapiano e zoccolo umido; dentro calcinacci e un muro di spina mozzato; di lato il **corpo basso** di un piano con la porta. La **cappella** (OSM w411137455) a capanna intonacata col tetto in coppi, la **vela** con l'arco sul vertice, la porta, la finestrella e l'**edera** su un fianco, tra i mandorli. Sul pendio a est e sud-est quattro **terrazzamenti** a muretti a secco grigi con **mandorli** e ulivi; la **macchia** fitta nel fossato a est. Da lontano un guscio (`Scacchi.far`). Etichetta senza scheda (nessuna fonte). |
| Sportland (blocco N5b) | Di fronte al Casino di Meninni, riconoscibile **senza scritte né insegne** (decisione del committente). I campi OSM: **calcetto** in erba sintetica a strisce con le righe, il cerchio, le aree, le **porte** bianche con la rete, e il **tennis** in terra rossa con le righe e la rete; tutti livellati, con la **recinzione alta** (pali, correnti e fili) e le **torri faro** agli angoli dei campi da calcetto. Gli edifici coi piani veri (pizzeria a due piani, tettoie, corpo basso, palestra coperta). Il **cancello** verde tra i pilastri con l'**arco di ferro senza la scritta** e i muretti ai lati, verso il bivio della SP201; il **piazzale sterrato** chiaro dove gira il mezzo. |
| Uliveti a filari (blocco N5b) | Otto campi (`GEO.uliveti`: angolo dei filari e contorno; classe 17 «filari» dell'uso del suolo, senza ulivi a caso): un ulivo ogni 7 m sulla stessa griglia in tutta la zolla (`Tiles._olives`, dentro `Tiles._trees`: vicino col tronco, lontano metà senza tronco). Il prato tra Via Madonna della Stella e la gravina è senza alberi (`PRATO_STELLA`); l'uliveto n. 8 sta dall'altra parte della strada, verso Contrada Botromagno. |
| Roccia della gravina (blocco N5b) | Gli strati delle pareti sono di **calcare grigio-bianco** (`PALETTE.strata`, prima tufo giallo) e fuori dal centro storico le sponde tra i due cigli (`Tiles._banks`, `Ravine.locate` con una cache a celle di 12 m) sono roccia con le **chiazze di macchia**, come sul satellite. |
| Villette del Liceo Tarantino (blocco N4b) | Tutto il triangolo tra Via Eugenio Montale, Via Salvatore Quasimodo e Via Carlo Bertocchi (nomi OSM; il poeta è Carlo Betocchi): le 16 sagome col centro dentro sono il tipo 13 della città («villetta»). **Livelli da Street View** (maggio e ottobre 2025) nella tabella `LIVELLI` estesa alla città: 3 m per piano più 1 m di parapetto, contati sul lato più alto (sul lato basso se ne vede uno in più, come nelle foto): da 3 a 5 livelli (prima da 2 a 6). La sagoma si divide in **unità** lungo il lato lungo (`GEO.villette.case`: 8 m nella fila di Via Palazzeschi, 6 m sotto Piazza Digiesi, 8–9 m altrove), ognuna col suo intonaco (bianco, crema, beige, giallino), il tetto alla sua quota (segue il pendio: dove la vicina è più bassa c'è il salto) e i piani diversi dove la tabella `VILLETTE` lo dice (palazzine di 4 livelli ai capi delle file). Lo shader (`SURF.VILLETTA`, zero triangoli) disegna lo zoccolo di pietra o intonacato, i piani contati dal tetto con le finestre e le persiane (verdi, marroni, grigie, bianche) o le tapparelle abbassate, le porte-finestre dei balconi, la fascia della soletta, i garage al piano terra, il pluviale tra le unità e il parapetto con la copertina. **Balconi**: soletta chiara e ringhiera (`SURF.RINGHIERA`: sbarre di ferro scuro, verdi o bianche, vetro coi montanti, muratura), uno per piano dove il piano sta 2 m sopra il terreno, sui lati lunghi e sulle facciate larghe, fuori dalle vie e dalle altre case. **Tetti**: terrazze col parapetto vero (faccia interna), torrini delle scale, pannelli solari dove il satellite li mostra, un attico arretrato; **coppi** a falde col colmo di traverso alla fila (ogni villetta il suo tetto) dove il satellite li mostra. **Attorno** (strato dei dettagli, solo da vicino, dopo «Parti» con `Tiles.later`): davanti ai muri lunghi verso la via, se ci sono da 1,6 a 12 m liberi, il giardinetto col prato, il muretto con la ringhiera e il cancello tra due pilastri, la siepe, a volte una palma, un cipresso o un alberello; nelle quattro piazzette OSM (Concordia, Solidarietà, Digiesi, Cooperazione) la siepe di bordo con le entrate, cedri a palchi e pini a ombrello alti, due panchine. Circa 250 balconi e 115 giardinetti; vista «villette» 59 000 triangoli su PC e 49 000 sul telefono. |
| Strade del centro storico (blocco N1) | Secondo la superficie OSM (`edge.surface`, bit 128–512 dei flag): **lastre** squadrate (chianche) a file di traverso sfalsate coi giunti per `sett` e `paving_stones`, **asfalto**, **ciottoli** per `unhewn_cobblestone`, terra battuta; Piazza Benedetto XIII (strada e area pedonale OSM) a **lastre chiare in diagonale con le file più scure a rombi**, come sul satellite. Tutto dallo shader, anche nella versione lontana dei riquadri; qualche **tombino** a metà via, niente canaletta centrale. |
| Muretti e ringhiere (blocco N1) | Dove una via del mezzo corre più di 1 m sotto il terreno accanto, un muro di contenimento in conci (fino a 2,2 m); dove corre più di 1 m sopra, un muretto basso con la ringhiera di ferro. Fuori dalle case, dal canyon e dagli incroci: circa 250 m. |
| Arredo del centro storico (blocco N1) | Le **6 fontanine dell'Acquedotto Pugliese** nei punti OSM (colonnina di ghisa con cupoletta e pomello, fascia della scritta, rubinetto d'ottone, pulsante, coppa tonda, vasca quadra di pietra con la griglia); al belvedere «la porticina» del Piaggio tre **panchine di marmo** e un **paletto** di pietra, la ringhiera sui pilastri; davanti alla Cattedrale, sul lato sud di Piazza Benedetto XIII, l'**aiuola con cinque alberelli** potati e il bordo di siepe, col lampione; la **statua di Benedetto XIII** benedicente sul piedistallo, coi gradini e il recinto di catene; in **Piazza della Repubblica** l'aiuola rialzata con due ulivi, i cubi di pietra, le fioriere tonde e il lampione a due bracci, e lungo Via Libertà le fioriere grigie; tre alberi in fondo a Via Fontana la Stella; in Via Vittorio Veneto i **lampioni a palo** neri e i **paletti** di pietra agli incroci. Dove nel diorama la via passa più vicina che nella realtà, l'oggetto si sposta di quel poco che serve. |
| Regola | Nessun dettaglio sulla carreggiata: la prova `npm run simula` controlla che nessun vertice di portali, campanile, scalinate, lanterne e parapetti stia sopra una via tra 0,3 e 3,2 m d'altezza (`dettaglisullastrada` vuoto). Nei vicoli i dettagli sporgono al massimo 0,3 m. |
| Mura | I tratti reali di mura urbane diventano muri di tufo che seguono il terreno, a pezzi di 2 m con la copertina: nei dati c'è solo quello del promontorio di San Michele (w1512581512), basso (1,8 m) come sul satellite. |
| Rione Fondovico (blocco N2) | **Piazzetta Fondovico**: quattro strisce nel prato OSM coi muretti bianchi e i vialetti di mattoni tra l'una e l'altra; **macchia del Fondovico** (OSM w385177569, colore di macchia e, alla quota della terrazza, prato verde) con i muretti a secco degli orti lungo le curve di livello, a pezzi coi varchi, cespugli e qualche albero. **Hortus** in Via Leopardi (decorativa): l'arco col cancello decorato, il pilastro col cartello e il cancello piccolo, i vecchi muri di conci, il giardino a terrazze con le aiuole e gli alberi; solo l'etichetta. |
| Alberi | Pini e lecci nei giardini reali (Villa Comunale), ulivi verso Botromagno, macchia nel canyon. |
| Botromagno (blocco M1) | Le sagome OSM `building=ruins` dal lato di Botromagno (46) sono **rovine**: muri a secco di blocchi irregolari di calcare e tufo sul contorno reale, alti 0,3–1,2 m con brecce e tratti crollati, fondo di terra, conci caduti, erba secca e cespugli. Nell'area degli scavi (OSM w484764621) il **recinto funerario con sei tombe in serie**, tombe a fossa (alcune con la lastra spostata), a semicamera e a camera col dromos (gradini scavati verso l'apertura nel banco), **buche per i pali** delle capanne in anelli; suolo di **roccia** (calcare con crepe, massi ed erba secca) lungo il ciglio ovest e negli scavi. Gli edifici veri del versante (il Madonna della Stella Resort e i suoi corpi) a un piano, muri chiari e coppi. Le rovine sul lato della città restano case. |
| Stadio «Stefano Vicino» (blocco M1) | Su un terrapieno piano alla quota del campo (le quote a 30 m lo davano in pendenza di 15 m: lo stadio sta sul ciglio della gravina). Campo in erba sintetica con strisce, righe e porte; **gradinata est** sulla sagoma OSM della tribuna, **tribuna ovest coperta** (la copertura è dei lavori 2024–2025), curva sud e settore nord in cemento con le file di seggiolini, quattro **torri faro**, **muro di cinta** sul contorno OSM con gli ingressi verso le vie (verso la gravina fa da muro di sostegno). |
| Pineta e Parco Robinson (blocco M2) | Pini d'Aleppo a ombrello (tronco alto, chioma larga e piatta) sul prato; cancellata sui lati verso le vie con i cancelli dove entrano i vialetti reali; area giochi sul punto OSM (altalene, scivolo, giostra girevole, dondoli a molla, altalena a bilico) col fondo antitrauma e lo steccato; il busto al centro dei vialetti, panchine e lampioni, la fontanella, i tavoli del pic-nic e i parapetti ai belvederi (OSM w473031981). |
| Villa Comunale e Monumento ai Caduti (blocco M2) | Il monumento rifatto dalle foto e dalle fonti: tre gradini, il dado di marmo bianco con le lapidi dei nomi e il gruppo in bronzo di Angelo Galli (1934), l'Italia a cavallo col vessillo, due soldati alla carica e il prigioniero con le catene spezzate; scheda con la **sosta in panchina** (sezione 6b). Le panchine OSM (di marmo attorno al monumento, di legno coi braccioli di ferro lungo i viali) e i due «Fontanoni gemelli». Villa e Piazza della Repubblica sono pedonali. |
| Monumento alla Cola Cola (blocco M2) | All'ingresso della città su Via Bari, nel punto OSM (w411137509): una grande cola cola, il fischietto di terracotta di Gravina, su un basamento di pietra; corpo bianco calce con le strisce rosse, gialle, verdi e blu, base a campana, becco, cresta e coda alzata; con la scheda; Via Bari ci arriva come via cieca reale con la goccia. |
| Fiera di San Giorgio (blocco M1) | Recinzione di muretto basso in cemento con la rete metallica, cancello tra due pilastri sul punto OSM e **botteghino** giallo accanto (Street View, aprile 2025); i quattro padiglioni OSM sono capannoni chiari con i **portoni** grandi bordati di giallo. |

Monumenti con scheda (solo fatti verificati): Cattedrale, la Gravina (belvedere), Chiesa del
Purgatorio, Palazzo Ducale Orsini, Museo Pomarici Santomasi, Santa Lucia (Piaggio), Gravina
Sotterranea, Piazza Pellicciari, Sant'Agostino, San Michele delle Grotte (Fondovico), Ponte
Acquedotto, Fontana della Stella, Madonna della Stella, Botromagno, e dalla fase 3 San
Francesco, Santa Sofia, Santa Cecilia, Santa Teresa e Chiesa del Gesù, e dal blocco D Porta San
Michele, Piazza Scacchi, Quattro Fontane, San Nicola, Bastione medievale e Sette Camere, e dal blocco
M1 la Necropoli del Padre Eterno (con le etichette «Scavi archeologici di Botromagno» e «Padre
Eterno», senza scheda: è con ogni probabilità la chiesa-grotta, ma non è verificato). L'Addolorata
e le altre piazze (con la Piazzetta Fondovico) hanno solo l'etichetta: Addolorata e Annunziata sono
sulla stessa sagoma, ma nessuna fonte dice che siano la stessa chiesa.

Il campanile di San Francesco e la posizione del campanile della Cattedrale sono stati verificati
su Street View nel blocco D. Una fonte (Wikivoyage)
parla di una "facciata a due ordini con oculi ovali": non è chiaro a quale chiesa si riferisca,
e le fonti principali descrivono la facciata della Cattedrale come tripartita.

---

## 5. I mezzi

Cinque mezzi a scelta (blocco M3): quattro auto **realistiche nello stile** e la mongolfiera.
Nessun logo, nessun modello caricato: tutto è costruito dal codice (sezione 7, `VehicleFactory`).

| Mezzo | Quote | Tratti riconoscibili | Ritmo | Triangoli |
|---|---|---|---|---|
| Fiat Panda 4x4 (1999) | 3,38 × 1,49 × 1,48 m, passo 2,16 m | due volumi squadrati, protezioni in plastica grezza, barre sul tetto, fari rettangolari, cerchi in lamiera con le asole | 0,9 | 3 900 |
| Audi RS6 Avant (C8) | 5,00 × 1,95 × 1,46 m, passo 2,93 m | familiare bassa, parafanghi allargati, grande calandra nera, fascia luminosa posteriore, scarichi ovali, cerchi a dieci razze con pinze rosse, grigio | 1,1 | 4 400 |
| Lamborghini Huracán | 4,46 × 1,93 × 1,17 m, passo 2,62 m | cuneo, abitacolo avanzato, fari a Y, prese d'aria laterali, cofano motore a lamelle, quattro scarichi, cerchi a Y con pinze gialle, arancione | 1,2 | 4 400 |
| Trattore John Deere | 4,6 × 2,35 × 3,0 m, ruote posteriori da 1,76 m | cofano lungo verde, cabina a quattro montanti, parafanghi a settore, ruote gialle con tasselli a spina di pesce, marmitta con gli sbuffi di fumo | 0,62 | 5 500 |
| Mongolfiera | alta circa 23 m con la cesta | pallone a 14 spicchi nei colori del diorama (terracotta, ocra, crema) con una fascia blu, cesta di vimini, funi, bruciatore con la fiamma, pilota e visitatore | — | 2 400 |

**Carrozzeria per sezioni** (`Shop.loft`): una serie di anelli di 15 punti lungo il mezzo, dal
paraurti al baule, con le **arcate dei passaruota** ritagliate e, per RS6 e Huracán, i parafanghi
allargati. **Vetri a filo** trasparenti: si vedono l'abitacolo con sedili, cruscotto e volante e il
**guidatore seduto** (`Walker.figure()`, la figurina del blocco G in posa seduta, coi colori per
nome); parcheggiato, senza guidatore. **Ruote** con la spalla della gomma e il cerchio di ogni
modello; rotolano e sterzano nello shader (`uSpin`, `uSteer`). Sospensioni: la scocca beccheggia,
rolla e vibra un po' di più sul basolato del centro storico e sugli sterrati.

**Quattro mesh per mezzo** (prima più di 20): carrozzeria, ruote, vetri e aloni dei fari (il
trattore ha in più il fumo, una `InstancedMesh`). Colore, metallo, ruvidità e «gruppo di luce» sono
attributi dei vertici (`aMat`), non materiali diversi: le draw call della scena calano di 15 su PC e
sul telefono (`prestazioni.mjs`, blocco M3).

**Luci da uniform** (`uHead`, `uBrake`, `uBlinkL`, `uBlinkR`, `uDriver`, logica in `carLights`,
sezione 13): fari accesi al tramonto con un **alone finto** che si spegne di taglio e la pozza di
luce sull'asfalto; **stop** quando il mezzo rallenta (anche prima degli incroci, con l'acceleratore)
e da fermo; **frecce** prima della svolta, quando l'angolo supera 0,4 rad; parcheggiato tutto spento.

**Riflessi**: una mappa d'ambiente al tramonto generata dal codice (`VehicleFactory.setEnv`) vale
solo per i mezzi; il resto della scena usa `scene.environment` come prima.

**Mongolfiera** (sezione 7c, `VehicleFactory.register('balloon')`): pallone a 14 spicchi (tre
colonne per spicchio), fascia blu, cesta di vimini con le funi, bruciatore con la **fiamma a tratti**
(gruppo di luce 7) e il suo **soffio** generato con Web Audio (`Burner`, sezione 11d), il pilota e la
figurina, un dondolio leggero. È un'eccezione come il Ponte Acquedotto: **vola su un giro fisso e non
segue le vie** (sezione 6c).

Il ritmo moltiplica le velocità di `CONFIG.drive`. Ogni mezzo è costruito una sola volta e poi
riusato: il cambio è istantaneo. Nei menu le sagome (`icon`) sono ricavate dalle sezioni delle
carrozzerie. Sul telefono il menu ha cinque tessere su una riga, sagoma sopra e nome breve sotto
(il nome intero resta per i lettori di schermo); su PC schede su due colonne e la mongolfiera su una
riga intera.

---

## 6. Movimento, incroci e cartelli

* **Velocità massime** (blocco 4.4, decisione del committente del 16/10/2026): con Shift ogni mezzo va verso la sua
  massima (John Deere 50 km/h, Panda 80, Audi RS Q8 e Ferrari Monza SP2 180) con la sua accelerazione (0–100 km/h:
  Ferrari 3,2 s, Audi 4 s nel diorama; Panda a 80 in 14,5 s, trattore a 50 in 13 s), ma mai oltre il limite della
  via (`CONFIG.drive.limits`): centro storico 30 km/h (lì resta l'andatura di crociera), in città 30–70 per classe,
  fuori città fino alla massima, sterrati 50. Il cartello dell'incrocio si apre anche in base allo spazio di
  frenata, e il mezzo frena a 4,5 m/s² per arrivare all'incrocio a 20 km/h o alla velocità della via dopo; lasciato
  Shift rallenta col freno motore (2,2 m/s²). Si arriva alla massima solo sulle strade lunghe fuori città (la strada
  del Bosco, le provinciali): a 180 km/h si fanno 50 m al secondo.

* Il mezzo segue la spline della via: crociera 8,5 m/s, 5,5 m/s vicino agli incroci, 6 m/s sul ponte, 4,5 m/s nelle inversioni, tutto moltiplicato per il ritmo del mezzo.
* **Partenza**: 12 m prima della testata est del Ponte Acquedotto, sulla via che vi arriva (Via Fontana la Stella), accanto alla Fontana della Stella e rivolti verso il ponte. Il primo tratto attraversa il ponte.
* **Pausa**: il mezzo frena a 7 m/s² fino a fermarsi; il menu (riprendi, cambia mezzo, mappa e luoghi) compare solo in pausa. Il viaggio va in pausa da solo se la pagina viene nascosta.
* **Teletrasporto** (solo in pausa): dissolvenza, il mezzo va sulla via più vicina al luogo, 12 m prima, e il viaggio riprende da lì con la scheda del monumento. Per il ponte si torna al punto di partenza.
* A 38 m dall'incrocio si calcolano le uscite (tutte tranne l'inversione) ordinate da sinistra a destra con l'**angolo di svolta reale**. La più dritta è preselezionata.
* **Cartelli marroni**:
  - in grande il nome reale della via;
  - per i vicoli senza nome, "Vicolo per" seguito dalla via in cui sboccano;
  - sotto, il prossimo monumento lungo quella via ("verso Chiesa del Purgatorio"), oppure il rione.
* **Targa in marmo**: via corrente più rione (Centro storico, Rione Piaggio, Rione Fondovico anche sulla discesa verso il ciglio, Madonna della Stella · Botromagno), e "percorso pedonale" dove serve.
* Le quote delle strade sono smussate (media mobile di ±6 m), così i gradoni del terreno non si sentono sotto le ruote.
* **Vie lunghe dritte** (blocco 4.5, richiesta del committente: «Via Tripoli, Via Alcide De Gasperi: quando ci sono le
  svolte si storce la strada»). Nei dati le vie della città moderna hanno un punto ogni 5–8 m che va a zig-zag di ±10°, e
  sugli incroci la via si spostava di lato fino a 1,8 m; in più ogni tratto tra due incroci era una curva a sé, e
  all'incrocio la direzione cambiava di colpo (17° su Via Tripoli). `Raddrizza` (sezione 7, prima della rete), una volta
  e solo in memoria all'avvio (la costante `GEO` resta quella generata):
  - unisce in **catene** i tratti delle vie principali (secondarie e terziarie) che proseguono dritti attraverso gli
    incroci, anche se nei dati cambiano nome o sono senza nome (De Gasperi è spezzata): stesso nome entro 40°, altrimenti
    il più dritto entro 25°; e li **smussa** (media gaussiana, σ 8 m su ±20 m), lasciando le curve vere (oltre 35° in
    24 m), il centro storico, il Bosco, ponte e sottopassi; al massimo 2,5 m (oggi 1,46);
  - controlla **sulla curva vera** di ogni tratto, come `simula.mjs`, che la via non entri nelle case (le facciate nei
    dati stanno sul filo della via a zig-zag): prima restringe le vie larghe oltre 6,5 m, fino a 1,2 m (35 tratti), poi
    sposta meno i punti vicini; lo stesso per le vie laterali che arrivano agli incroci spostati;
  - per tutte le vie che proseguono dritte (914 tratti) la curva di ogni tratto tiene conto del punto del tratto accanto
    (`Raddrizza.ghosts`, `#buildEdge`): all'incrocio la via resta continua.
  Le vie residenziali non si smussano: le case stanno troppo vicine (con loro 658 case sulla strada). Costo: 91 ms
  all'avvio sul Mac.
* Alla testata est del ponte il **ponte ha la precedenza** sulla scelta "più dritta".
* **Acceleratore** (blocco E; blocco 4.4 per le velocità; blocco 4.5 per incroci e telefono): tenendo premuto
  **Shift** il mezzo va verso la sua massima con una salita morbida (`boostRate`). Agli incroci il cartello si apre
  prima, in proporzione alla velocità e allo spazio di frenata. **Dal blocco 4.5** (decisione del committente: «se
  continua a frenare a ogni incrocio l'acceleratore perde senso») con l'acceleratore il mezzo **tira dritto**: la
  selezione va da sola sulla via carrabile più dritta (`decision.fast`, mai gocce o tratti a piedi) e il mezzo
  arriva all'incrocio alla velocità della svolta, `Driver.cornerSpeed`: quasi dritto nessun limite, altrimenti
  √(`lateral` × R) con R = 8 m / tan(angolo/2) (90° ≈ 20 km/h, 30° ≈ 40, 10° ≈ 70), mai sotto la crociera; se
  si sceglie a mano un'altra uscita (`decision.manual`) la prende, frenando quanto serve. La frenata segue la curva
  di frenata (prima la inseguiva in ritardo e arrivava 15 km/h lungo). Non vale a piedi, in pausa, nelle gocce,
  prima di un tratto a piedi e nel giro guidato.
  **Sul telefono** (blocco 4.5, prima non c'era): si attiva con la casella sotto la scelta del mezzo o con
  l'interruttore «Acceleratore» nella pausa (ricordato in `localStorage`, `gravina_acceleratore`), col consiglio
  «almeno 6 GB di memoria; per l'esperienza migliore usa un computer» (la memoria non si legge: Safari non la dice
  e Chrome la arrotonda); poi in guida compare il pulsante «Accelera» da tenere premuto, in basso a destra in
  verticale e in basso a sinistra in orizzontale, nascosto a piedi, in mongolfiera, in pausa e nel giro guidato.
  Misure: vista «accelerata» di `prestazioni.mjs` e la corsa a 180 km/h verso il Bosco (60 fps).
* **Sobbalzi** (blocco 4.5, richiesta del committente: «movimenti parkinsoniani»): sull'asfalto il mezzo resta
  piantato. La vibrazione del motore c'è solo al minimo; le sospensioni lavorano solo dove la via non è d'asfalto
  (`ROUGH`: lastre, ciottoli e rombi del centro storico come prima, terra 0,7, sterrati 0,7). Ad alta velocità
  sterzo e beccheggio guardano più avanti (`yawLookahead` + 0,22 s, ±3,6 m + 0,15 s oltre la crociera), così i
  piccoli angoli tra un campione e l'altro della via non fanno sbandare. Misure per fotogramma (RMS della
  differenza seconda) sull'asfalto: beccheggio da 0,49 a 0,015 mrad, rollio da 0,24 a 0,003, sobbalzo da 1,7 mm
  a 0; sulle pietre invariati.
* **Pendenze**: dal blocco E il limite del 18% vale per tutte le vie del mezzo; il raccordo tra il
  terreno disegnato del centro storico e le quote reali è largo 230 m anche a nord e a est
  (prima 110 m: lì c'erano vie al 29–37%). Resta sopra il 20% solo un tratto di Via Goito (22%).

### 6b. A piedi (fase 3.4, blocco G)

* **Rete**: marciapiedi, passaggi e scalinate del centro storico (`WALK` in `genera_dati.py`,
  flag 32) entrano nella rete solo se chiudono un anello con le vie: 19 tratti reali, 584 m, di cui
  2 scalinate (70 m); 7 anelli in più. Larghi 1,6–2,4 m: non ritagliano le case come una via.
* **Gocce**: dove una via carrabile continua solo a piedi, la goccia lascia scegliere se scendere o
  tornare indietro. In fondo a Via giudice Montea (verso la scalinata), Via Civita e Via Matteotti
  la goccia non ci sta: lì si prosegue per forza a piedi. `validate()` controlla che ogni gruppo di
  tratti pedonali arrivi a una via carrabile.
* **Scendere**: quando l'uscita scelta è a piedi, il mezzo frena e si ferma a 3,2 m dall'imbocco;
  la figurina scende accanto alla portiera (0,9 s) e cammina a 2,6 m/s (più svelta del passo vero,
  1,4 m/s, per non annoiare). Sulle scalinate segue i gradini.
* **Risalire**: appena si sceglie un'uscita carrabile, il mezzo va ad aspettare lì, 3,2 m dopo
  l'incrocio e girato nel verso giusto (nella realtà ci arriverebbe per altre vie). Si sposta solo
  quando il parcheggio di prima è fuori dall'inquadratura, o quando la figurina è a meno di 16 m.
* **Figurina** (`Walker`): un visitatore stilizzato con cappello di paglia e zaino, circa 200
  triangoli in una mesh sola, un po' più grande del vero (×1,2). Gambe e braccia oscillano
  spostando i vertici attorno ad anca e spalla.
* **Interfaccia**: cartelli con il pedone e "a piedi · …" (o "al mezzo · …" per tornare); targa
  "percorso pedonale" col pittogramma; nella minimappa i tratti pedonali sono tratteggiati, la
  figurina è un pallino con la direzione e il mezzo parcheggiato una freccia più piccola.
* Pausa, teletrasporto (la figurina risale) e cambio mezzo funzionano anche a piedi.
* **Tratti a piedi del blocco M2**: sentiero degli scavi (A, 1,5 km), Pineta e Parco Robinson,
  Via Pietro Ianora, scale e sottopassaggio della stazione, vialetti della Villa Comunale; nel vivaio
  l'anello V2 (692 m) e il sentiero della Base Scout; i percorsi approvati nella Fiera e nel giardino
  del Casino di Meninni. In tutto 53 tratti, 5,2 km a piedi.
* **Fondovito a piedi** (blocco N2): la Calata Grotte San Michele è tutta pedonale (`PEDONALI_FONDOVITO`: su Street View
  l'auto di Google non ci è passata) e spariscono le due gocce del mezzo; i Gradoni San Giovanni Battista arrivano a Via
  Marconi con un raccordo di 18 m nell'area pedonale di Piazza Pellicciari (`RACCORDI_PIEDI`); la terrazza di San Michele
  prosegue sul ponticello (`PONTICELLO`, in piano come il ponte) fino alla **goccia della figurina** sul promontorio
  (`GOCCE_PIEDI`: piccola, raggio 1,7–2,4 m, lontana da case e mura). Il mezzo aspetta su Via Marconi, Via Civita o Piazza
  Pellicciari. Rete: mezzo da 89,43 a 89,13 km; a piedi da 53 a 68 tratti, da 5,2 a 5,6 km.
* **Santa Lucia a piedi** (blocco N2b): il footway OSM w1195336380 (60 m, «Passaggio pedonale» nel diorama) scende da
  Via Michelangelo Calderoni (il nodo [48,6; 85,8] è ora un incrocio: Via Calderoni passa da una via sola a due) alla chiesa
  w411139356, dove finisce con la **goccia della figurina** (`GOCCE_PIEDI`, punto [−4,5; 107,6]); la scheda «Santa Lucia» si
  apre lungo il passaggio. Rete: da 1 544 a 1 548 tratti, da 94,44 a 94,52 km; a piedi da 92 a 95 tratti, da 5,61 a 5,68 km;
  gocce da 11 a 12 (contati dalla pipeline).
* **Capotenda a piedi** (blocco N5): da Via Madonna della Stella, che il mezzo ora percorre per 393 m in più fino alla goccia
  all'imbocco della carrareccia (la goccia di prima a [−495, 605] non c'è più), si scende a piedi per le carrarecce e i sentieri OSM
  (`WALK_OSM`, «Sentiero di Capotenda»: tre anelli col sentiero degli scavi) fino al **guado**: la figurina passa sui sassi, sopra
  l'acqua (i campioni del tratto `edge.wet` salgono alla cima dei sassi, con un raccordo di 1,6 m sulle sponde; lì non c'è il nastro
  del sentiero né il raccordo del terreno), e gira con la goccia sul greto dell'altra sponda. Lungo la bancata del pianoro il sentiero
  è la passerella di legno a zig-zag col corrimano (satellite a zoom 20); accanto la bancata delle cave di salnitro con le bocche e le
  grate, la grotta del Padre Eterno nella parete della gola, muretti a secco e la rovina; scheda «Capotenda» sul sentiero del
  pianoro. A nord-ovest i filari della vigna di Botromagno (classe `vigna`, siepi a spalliera ogni 2,5 m, solo da vicino). Rete: da
  1 549 a 1 569 tratti, da 94,28 a 96,77 km, gocce da 13 a 14; a piedi da 97 a 114 tratti, da 5,59 a 7,70 km.
* **Sosta in panchina** (blocco M2, `Soste`, sezione 7b del codice): nella piazzetta del Monumento ai
  Caduti la figurina si siede sulla panchina reale (OSM) più vicina al percorso e guarda il
  monumento; la scheda resta aperta e dopo circa 5 s compare il pulsante **Esci dalla piazzetta ·
  torna al mezzo**, che con una dissolvenza riporta al mezzo **dove era parcheggiato**. La Villa non
  ha ingressi a piedi su Corso Vittorio Emanuele: il mezzo aspetta dove si è scesi (Piazza
  Pellicciari o uno dei vicoli d'ingresso). Sul telefono il pulsante sta in basso, a tutta larghezza.

### 6c. La mongolfiera (blocco M3)

* **Giro fisso** (`CONFIG.balloon`, `Volo` e `Flight`, sezione 8b): curva chiusa (Catmull-Rom
  centripeta) sui 13 punti del piano: decollo sul prato degli scavi di Botromagno, Necropoli, Madonna
  della Stella e Ponte Acquedotto, Piaggio, San Francesco, Porta San Michele, Piazza della Repubblica,
  Purgatorio, Cattedrale, Fondovito, Sette Camere, il resort e il ciglio ovest. **2 725 m in 7
  minuti**, a 6,5 m/s, più piano al decollo e all'atterraggio.
* **Quota**: 63–131 m dal suolo; sale da sola per restare **almeno 30 m sopra** tetti, cime dei
  monumenti (anche il campanile della Cattedrale) e terreno entro 40 m, con salite dolci; fuori da
  questa regola solo il decollo e l'atterraggio. Sempre dentro la zolla della città, lontano dal bosco
  (`forestAmount` = 0 su tutto il giro). `simula.mjs` lo controlla ogni 5 m.
* **Schede** quando passa sopra un luogo (raggio di almeno 45 m); le etichette senza scheda (scuole,
  chiese della città, luoghi minori) si vedono solo entro 150 m. **Targa**: «In mongolfiera», il rione
  sotto la cesta e i metri dal suolo. Minimappa e mappa della pausa mostrano il giro tratteggiato.
* **Cambio mezzo**: dalla schermata iniziale si decolla da Botromagno; dalla pausa la mongolfiera
  compare in volo nel punto del giro più vicino; tornando a un'auto si riparte dalla via percorribile
  più vicina. L'acceleratore non fa niente in mongolfiera.
* **Teletrasporto**: al punto del giro più vicino al luogo se è entro 300 m; altrimenti, e per i luoghi
  del bosco, il P.I.P., il Castello Svevo e il Casino di Meninni, si scende e ci si va con l'ultima auto.
* **Fine del giro**: atterra al decollo e si riparte con l'ultima auto dalla via percorribile più
  vicina (Via Madonna della Stella, a 139 m), come ha chiesto il committente.

### 6d. Sottopassi (blocco M2)

Dove OSM segna una galleria sotto i binari (Corso Giuseppe di Vittorio, Via Falcone e Borsellino, il
sottopassaggio pedonale della stazione) la via scende in **trincea** (`Sottopassi`, sezione 5 del
codice): dall'incrocio di prima a quello di dopo la quota cala con le rampe (16,5%, entro il 18%)
fino alla profondità della galleria. Il terreno si ritaglia, ai lati ci sono i muri di contenimento
col parapetto e sopra la galleria l'**impalcato** alla quota dei binari; i binari salgono di poco se
sotto restano meno di 3,8 m liberi. Nel sottopassaggio pedonale della stazione, dove la rampa supera
il 12%, ci sono i **gradini** (alzate da 16 cm, `Tiles._steps`, solo nella versione vicina dei
riquadri). A Via Spinazzola i binari passano su un viadotto con le pile.

---

## 7. Camera

* **Vetrina** all'apertura, a due tempi (`CONFIG.camera.showroom`): per 9 s la camera ondeggia piano attorno al tre quarti posteriore del mezzo fermo, dal lato più aperto, e guarda la strada davanti; poi un volo a gru di 3,5 s porta a un **campo lungo dal canyon**, a sud-ovest del ponte, con le arcate su due ordini; dopo 10 s si torna al primo piano. Scegliendo un mezzo si torna subito al primo piano. Pose diverse per schermi orizzontali e verticali, calcolate rispetto all'asse del ponte. Nel blocco M3 le pose sono state rifatte: quelle di prima stavano dietro la collina della sponda est, che copriva quasi tutto il ponte; in verticale, dove il ponte non ci sta insieme al mezzo, c'è un **campo medio** sul mezzo che arriva alla testata accanto alla Fontana della Stella. Sul telefono in orizzontale il primo piano guarda meno avanti, così il mezzo resta nella parte libera dal pannello.
* **Mongolfiera** (blocco M3, `rig.balloon()`, `CONFIG.camera.balloon`): **vista esterna**, un giro
  largo e lento attorno al pallone (52 m, 14° dall'alto, 0,45 giri al minuto), con la camera libera
  (trascinando e con la rotella, 26–160 m) che resta dov'è fino a **Segui il mezzo**; **vista dalla
  cesta**, occhi a 1,75 m, si guarda avanti e un po' in basso, col dondolio, e trascinando ci si guarda
  attorno (la figurina sparisce). Il pulsante **Vista dalla cesta / Vista esterna** (`#btn-view`)
  passa dalla prima alla terza persona e viceversa, senza timer. In vetrina il pallone si guarda dal
  prato, a ovest, verso il centro storico (in verticale più da lontano, perché ci stia tutto sopra il
  pannello). In pausa la vista dall'alto è più larga.
* **Inseguimento dall'alto** (18 m sopra il mezzo, 12 m dietro; un po' più alto per il trattore): si vede la strada tra i tetti, come in un plastico.
* **In salita e in discesa** (blocco N1): se la pendenza media dei prossimi 25 m supera il 4%
  (`driver.gradeAhead`), la camera scende verso 30° d'inclinazione (`CONFIG.camera.slopeElev`) e si
  allontana del 15%, e il giro automatico preferisce tre quarti e fianco (`auto.slopeShots`), da dove la
  pendenza si vede. Nei vicoli stretti resta il sollevamento sopra i tetti, che lì vince.
* **Tetti**: se un tetto si mette tra la camera e il mezzo, o la camera finisce a ridosso di un tetto, la camera sale (fino a 22 m in più) e si avvicina in pianta. Usa una griglia dei tetti (celle da 10 m) con la quota di ogni edificio e arco.
* **Giro automatico** (blocco G, `CONFIG.camera.auto`): mentre il mezzo avanza la camera passa
  piano da un'inquadratura all'altra attorno al mezzo: dietro, tre quarti a sinistra, fianco destro,
  tre quarti davanti, tre quarti a destra, con 3–7 s per inquadratura. Negli ultimi 22 m prima di un
  incrocio con scelta torna dietro, per vedere dove si va; si ferma durante le panoramiche.
* **Camera libera** (blocco B, fatto nel blocco G): trascinando col mouse o con un dito si gira
  attorno al mezzo (inclinazione 10–80°), con la rotella o due dita si cambia la distanza (8–70 m).
  Sotto i 6 px è un tocco. Dal blocco M1 la camera resta dov'è finché non si preme **Segui il
  mezzo** (visibile solo con la camera libera, anche sul telefono), che la riporta dietro in circa
  1,5 s: niente ritorno automatico. Tetti e terreno valgono anche qui; le panoramiche si sospendono.
* **A piedi**: più bassa e vicina (6,5 m dietro, 4,6 m sopra), sale al massimo di 15 m sui tetti.
* **Dopo il teletrasporto** (blocco 4.4, `Rig.snap`): la camera prova cinque direzioni attorno al mezzo
  (dietro e fino a 50° di lato, `CONFIG.camera.snapAims`) e prende quella che deve salire meno perché nessun
  tetto entro 20 m arrivi alla sua quota (`snapRing`: 6 m di margine sopra la camera e vicino, mezzo metro a
  20 m), con una piccola penalità per l'angolo. Il controllo allargato resta 2,5 s (`snapHold`), mentre compare
  la scheda; poi la camera torna dietro al mezzo e scende piano col controllo normale dei vicoli. Sui 42 luoghi
  con la scheda, quelli che partivano con un tetto a ridosso della camera sono passati da 16 a 0.
* **Pausa**: vista dall'alto che gira piano sopra il mezzo; si gira trascinando e si zooma. Non
  entra più nei tetti delle palazzine (stesso `#roofLift` dell'inseguimento).
* **Pannelli**: l'inquadratura si sposta (view offset) nella parte di schermo libera dal pannello iniziale o dal menu di pausa.
* **Ponte**: la camera entra nel canyon, 80 m a monte lungo il torrente, all'altezza dell'impalcato.
* **Ciglio**: sulle vie che corrono lungo il ciglio (Via giudice Montea, Via Fontana la Stella, il sentiero ovest) fa una ripresa "da drone" di tre quarti dall'alto verso il canyon, con 25 s di pausa tra una e l'altra.

### 7a. Radio (fase 3.4, blocco G)

Il committente aveva chiesto le canzoni di Non-Stop-Pop FM (la radio di GTA V): sono brani
commerciali protetti, e un solo MP3 pesa più di tutto il diorama. Ha scelto musica **ambient
rilassante, alla Minecraft**, generata dal codice (sezione 11b, `Radio`), senza file:

* sei brani originali con titoli di Gravina (Tufo, Chianche, Botromagno, Fondovico, Acquedotto,
  Piaggio), ciascuno con tonalità, passo (50–62 battiti al minuto), timbro e accordi suoi;
* pianoforte, celesta o flauto a sintesi (oscillatori con attacco breve e coda lunga), basso
  lento a ogni cambio d'accordo, tappeto morbido, riverbero da una coda di rumore generata;
* note rade scelte da un generatore con seme: ogni brano torna uguale; respiri ogni otto battute
  e un finale che sfuma; 32 battute a brano (2–3 minuti), poi il successivo;
* pulsante **Musica** sotto Pausa (spenta all'avvio: i browser non permettono la musica prima di
  un gesto), tasto **M**, brano successivo e volume (sul telefono bastano i tasti del volume).
  Se era accesa, si riaccende premendo Parti. Tace quando la scheda è nascosta.

**Suoni del bosco** (blocco L, rifatti nei blocchi M2 e 4.6; sezione 11c, `ForestSound`): generati con Web
Audio, senza file né registrazioni. Dal blocco 4.6, seconda versione, su indicazione del committente che il bosco lo
conosce («meno cupa», «solo grilli e cicale, ogni tanto qualche gufo o civetta e qualche cinghiale»): il **coro dei
grilli** che non smette, le **cicale** a frasi (rumore tra 4 e 7 kHz battuto una trentina di volte al secondo), ogni
tanto un **gufo comune** o una **civetta**, di rado i grugniti lontani di un **cinghiale**; niente canti di uccelli,
niente vento, niente lupo. Fonti nel README. Partono solo **dentro il bosco vero** (`forestAmount`), con 3 s di
dissolvenza; nel bosco la radio, se accesa, scende al 35%; interruttore **Suoni del bosco** nella pausa. In debug
`gravina.ForestSound.play('civetta')`; `node bosco.mjs` ne fa i file `.wav` da ascoltare.

**Passi** (blocco 4.6, sezione 11d-bis, `Passi`): un suono per ogni piede della figurina che tocca terra
(`Walker.animate` lo segnala), dovunque si cammini: su terra, foglie e sterrati un tonfo morbido col fruscio, su
lastre, ciottoli e asfalto il colpo del tacco. Di corsa (l'acceleratore a piedi: 5,4 m/s, falcata più lunga, braccia
piegate, busto in avanti) i passi sono più fitti, più forti e più brevi. Volume e interruttore dei rumori dei mezzi.

**Soffio del bruciatore** (blocco M3, sezione 11d, `Burner`): rumore filtrato, generato dal codice,
che sale e scende con la fiamma della mongolfiera.

---

### 7c. Rumore dei motori (blocco 4.2, rifatto nel blocco 4.4)

Il committente voleva il suono vero di ogni mezzo («il suono attuale è fastidioso e ridicolo»): erano
oscillatori fissi col tono legato alla velocità. Le registrazioni vere non si possono usare (sono di
terzi e il diorama è un file unico senza file audio), quindi ogni motore è un **piccolo motore vero**
costruito sui dati reali (fonti nel README), in un `AudioWorklet` creato dal testo `MOTORE_WORKLET`:

* **scoppi**: ogni cilindro scoppia al suo angolo di manovella (frazioni del ciclo di 720°): V12 della
  Ferrari ogni 60° a bancate alterne, V8 dell'Audi con l'ordine 1-3-7-2-6-5-4-8 (in ogni bancata gli
  scoppi sono irregolari: il borbottio), 4 cilindri della Panda ogni 180°, 6 cilindri del trattore ogni
  120°; ogni scoppio è un impulso di pressione, con un po' di rumore e piccole differenze da un ciclo
  all'altro e da un cilindro all'altro (il minimo non è mai perfetto);
* **scarico**: un tubo per bancata come guida d'onda (andata e ritorno a 480 m/s, l'onda torna rovesciata
  dall'uscita aperta), poi il silenziatore (passa-basso che si apre con giri e carico) e la risonanza
  della scocca; le due bancate a sinistra e a destra;
* **contorno**: aspirazione (l'ululato del V12 ai regimi alti), turbo dell'Audi e del trattore, battito
  del diesel, scoppiettii in rilascio per Audi e Ferrari, un taglio finale degli acuti (a 20 m, dove sta
  la camera, l'aria se li mangia);
* **cambio** (`Cambio`, rifatto con la terza richiesta del committente): giri dalle marce (km/h ogni 1 000 giri).
  In accelerazione tira le marce (a tavoletta fino in alto, scalando una o due marce se si parte da una marcia
  lunga); a velocità costante mette la marcia più lunga sopra la fascia comoda (`lo`), così in crociera e alla
  massima il motore gira basso e regolare (Audi a 180 km/h in ottava a 2 800 giri, Ferrari in settima a 3 400,
  Panda a 80 in quinta a 2 400); in frenata scala. Il trattore ha la trasmissione continua: 1 500–1 750 giri
  in crociera, 2 050 sotto sforzo, con lo scarico, il battito e il turbo che crescono col carico (`grit`);
* in pausa e a piedi il mezzo resta acceso al minimo, più piano.
* **come lo sente chi sta sul marciapiede** (seconda richiesta del committente: «non come un microfono vicino
  allo scarico»): oltre ai colpi dello scarico, che ora pesano meno, c'è il blocco motore, cioè le armoniche
  degli ordini di giro di ogni motore (`orders`), più brillanti coi giri. Poi le gomme sulle chianche (crescono con la
  velocità), la ventola del trattore e le riflessioni della via (`room`, due eco sulle case di fronte e un
  poco di coda). Il carattere: la Panda è un ronzio un po' nasale del 2° ordine con le gomme, lo scarico quasi
  non si sente; la Ferrari un V12 liscio e «cantato» (6°, 12°, 18° ordine) fino all'urlo in alto; l'Audi un V8
  profondo e rotondo, smorzato dai turbo dentro la V, col borbottio sotto; il trattore un brontolio costante
  del 3° ordine con la ventola, il turbo e un battito leggero.

Prova: `node motori.mjs` rende 16 s di guida per mezzo in `shots/motore-<mezzo>.wav`, da ascoltare, e
controlla saturazione e motore dal vivo. Al minimo le frequenze di scoppio sono quelle vere (27 Hz Panda,
43 Hz Audi, 100 Hz Ferrari, 42 Hz trattore); in crociera il baricentro dello spettro sta tra 400 e 1 100 Hz.
`AudioWorklet` vuole una pagina sicura: sul sito (https) e in locale (localhost) c'è; nelle prove con
`http://local` il motore tace senza errori.

## 7b. Schermata iniziale, crediti e ricerca su Google

* **Credito**: uno solo, «Un progetto di Giuseppe Cassano», in fondo alla schermata iniziale,
  accanto al pulsante **Il progetto**; nella mappa non ci sono crediti né marchi.
* **Pannello «Il progetto»**: un `<dialog>` nativo (Esc chiude, il fuoco resta dentro e torna al
  pulsante), foglio di marmo con la testata marrone dei cartelli turistici. Dice cos'è il
  diorama, cosa si vede, come si usa, da dove vengono dati e fonti, crediti e licenze. È testo
  vero nel DOM, quindi lo leggono anche i motori di ricerca, e ha uno script suo: si apre anche
  se il diorama non parte. Su telefono occupa tutto lo schermo.
* **Schede durante il viaggio** (blocco 4.4): sul telefono in verticale al massimo un terzo dello schermo,
  testo che scala con la larghezza (`clamp`), scorrevole (`overscroll-behavior: contain`) col fondo che
  sfuma finché c'è altro testo (`card--more`); mentre si scorre o si tocca, la scheda resta almeno altri 6 s.
  Quando sparisce è `visibility: hidden`: non prende i tocchi sulla scena né il Tab. In orizzontale il testo
  resta di tre righe.
* **Accessibilità dell'HUD** (blocco 4.4): pulsanti a due stati (musica, motore) con `aria-pressed` e nome
  fisso; `aria-keyshortcuts` e `title` coi tasti (P pausa, M musica, V motore, C cartolina, Esc esce dal giro
  guidato); gruppi «Radio» e «Motore», regione «Giro guidato» con l'avanzamento in `aria-live`; scheda col
  titolo come nome e raggiungibile col Tab per scorrerla; cursori del volume nativi con il valore in
  percentuale (`aria-valuetext`), e con il fuoco su un cursore le frecce lo spostano invece di sterzare.
  Sul telefono i pulsanti dell'HUD sono 48 × 48 px. Il diorama non ha un pulsante per lo schermo intero.
* **Finestre basse** (portatili a 720–880 px d'altezza): la schermata iniziale si compatta
  (titolo, spaziature) perché credito e attribuzione ODbL restino dentro lo schermo.
* **Metadati** nel `<head>`: titolo e descrizione con «Gravina in Puglia», «centro storico» e
  «3D», autore, canonical, Open Graph e Twitter card con `og-image.jpg`, `theme-color`, icona SVG
  in linea (il Ponte Acquedotto al tramonto), JSON-LD con `WebSite`, `CreativeWork` (basato su
  OpenStreetMap, ODbL, e Overture Maps), `Place` Gravina in Puglia (Wikipedia, Wikidata Q51829) e
  `Person` Giuseppe Cassano.
* **File separati** (il diorama non li usa):
  - `og-image.jpg`, 1200×630, generata dal diorama con `npm run anteprima` (`tools/test/anteprima.mjs`);
  - `sitemap.xml`, da inviare da Google Search Console.
  - Niente `robots.txt`: su GitHub Pages il sito sta in `/gravina-3d/`, mentre i motori di
    ricerca leggono solo `https://giuseppecassano5bit.github.io/robots.txt`, alla radice del
    dominio, che questo repository non controlla. Senza `robots.txt` tutto è già indicizzabile.

---

### A piedi in libertà (09/12/2026)

Per guardare i dettagli da vicino: occhi a 1,65 m (o terza persona con la figurina), 2,6 m/s, 7 di corsa, cannocchiale con la
rotella. Sulla via la quota è quella della strada (anche sul ponte), altrove quella del terreno; contro i muri si scivola.
Il mezzo resta dove lo si è lasciato; dalla pausa il teletrasporto porta a piedi.

## 8. Prestazioni

Misure con `tools/test/prestazioni.mjs` (Mac M4, GPU vera, Chromium headless), nelle viste
partenza, centro, Piazza Scacchi, pausa, panoramica sulla città, alta (120 m sopra il centro
storico, verso la città), teletrasporto, bosco a piedi e, dal blocco M3, «mongolfiera» (il punto
più pesante del giro, guardando verso la città).
"Per fotogramma" è il massimo tra le viste, senza il passaggio delle ombre.

| Voce | Fase 3 (solo centro storico) | Fase 3.4, città intera | Dopo il blocco G | Dopo il blocco I | Dopo il blocco D | Dopo il blocco M1 | Dopo il blocco M3 (con M2) | Tetto |
|---|---|---|---|---|---|---|---|---|
| `index.html` | 390 KB (124 KB compressi) | 737 KB (269 KB compressi) | 593 KB (251 KB compressi) | 604 KB (255 KB compressi) | 634 KB (264 KB compressi) | 742 KB (298 KB compressi) | 866 KB (337 KB compressi) | ≤ 1,2 MB (≤ 360 compressi; prima 900 KB e 280, alzato dal committente il 30/09/2026) |
| Costruzione fino a "Parti" | 282 ms | circa 500 ms | circa 520 ms | circa 640 ms (telefono 620) | circa 770 ms (telefono 680) | circa 1 075 ms (telefono 990) | circa 1 130 ms (telefono 1 075) | ≤ 1,5 s |
| Memoria JavaScript | 41 MB | circa 100 MB | 112 MB (telefono 91) | 116 MB (telefono 129) | 117 MB (telefono 104) | 170 MB senza pulizia, 148 MB dopo la garbage collection (telefono 149) | 174 MB (telefono 157); prima di M3 179 e 161 | ≤ 150 MB |
| Città completa (in sottofondo) | — | circa 900 ms | circa 900 ms | circa 1 100 ms | circa 1 230 ms | circa 1 870 ms | circa 2 150 ms | — |
| Triangoli nella scena | 267 000 | 543 000 (telefono 483 000) | 571 000 (telefono 505 000) | 572 000 + 138 000 della versione lontana, mai disegnate insieme (telefono 505 000 + 116 000) | 580 000 + 138 000 (telefono 514 000 + 116 000) | 978 000 + 166 000, con il bosco fitto del blocco L e il terreno a 7,5 m lungo le vie (telefono 825 000 + 134 000) | 1 333 000 tra le due versioni, con i luoghi di M2 e i mezzi nuovi (telefono 1 085 000) | ≤ 650 000 (tetto del blocco C) |
| Triangoli per fotogramma, PC | 267 000 | 334 000 | 335 000 | 235 500 (alta) | 246 000 (alta) | 249 000 (alta) | 283 600 (mongolfiera; alta 271 700) | ≤ 400 000 (obiettivo del blocco I: 300 000) |
| Triangoli per fotogramma, telefono | 267 000 | 242 000 | 243 500 | 164 700 (centro) | 175 300 (centro) | 176 600 (centro) | 183 200 (centro) | ≤ 250 000 (obiettivo del blocco I: 200 000) |
| Draw call, PC / telefono | 39 / 38 | 69 / 54 | 69 / 48 | 68 / 48 | 68 / 48 | 71 / 48 | 56 / 35 (prima di M3 71 / 50): 4 mesh per mezzo invece di più di 20 | ≤ 90 / ≤ 70 |

Dopo i blocchi 4.8–4.10 il tetto è superato (PC «alta» 494 500, telefono «centro» 316 800). Nel blocco 4.11 balconi e vasi si
disegnano solo nelle celle dentro l'inquadratura: PC al massimo 444 600 («alta», le altre sotto 400 000), telefono da 271 000 a
276 000 in centro, scacchi, alta e salsa. Le opzioni che restano cambiano quello che si vede e le sceglie il committente
(`docs/DA_FARE.md`, blocco 4.11).

**Da dove vengono i triangoli (fase 4, blocco 1, 11/12/2026).** `tools/test/fonti.mjs` apre il diorama con `?debug&fonti`:
`src/fonti.js` avvolge i metodi di `Tiles`, `World`, `Buildings`, `Details`, `Scenery` e dei luoghi, e ogni triangolo dei
riquadri ricorda il metodo che l'ha disegnato (`TileBuilder.runs`, `t.fonti`); senza `&fonti` nulla cambia (`impronta`
identica). Nelle viste di `prestazioni` (in comune, `viste.mjs`), al fotogramma più pesante, conta i triangoli per fonte, per
parte del riquadro (solo vicino, comune ai due livelli, solo lontano), per fascia di distanza e per riquadro; il totale coincide
con quello del renderer. Risultato (migliaia di triangoli, PC / telefono):

| Vista | Totale | Facciate rilevate (`Details.prospetti`) | Altri luoghi | Case del centro storico (di cui comuni) | Città moderna | Terreno e vie | Mesh fuori dai riquadri |
|---|---|---|---|---|---|---|---|
| centro | 580 / 517 | 199 / 199 | 92 / 77 | 108 (63) / 95 (60) | 47 / 40 | 74 / 59 | 55 / 45 |
| alta | 691 / 503 | 199 / 184 | 96 / 69 | 125 (68) / 103 (66) | 92 / 43 | 96 / 62 | 56 / 36 |
| mongolfiera | 632 / 203 | 185 / 4 | 94 / 20 | 113 (67) / 53 (42) | 72 / 41 | 94 / 42 | 36 / 35 |
| pausa | 547 / 417 | 153 / 153 | 62 / 51 | 76 (37) / 63 (32) | 133 / 58 | 71 / 56 | 51 / 36 |

- Il peso sono le **facciate rilevate**, tutte nella parte «solo da vicino» e quasi tutte oltre 100 m dalla camera (telefono,
  «centro»: 35 / 96 / 67k nelle fasce 0–100 / 100–200 / 200–350 m; PC, «mongolfiera»: tutte oltre 350 m). Il riquadro 4,10 (il
  cuore del centro) vale da solo 170 000 triangoli e resta al livello pieno da 67 a 491 m: con riquadri di 240 m e il cambio a
  560 m (420 sul telefono) non passa quasi mai a quello lontano.
- Le case del centro storico comuni ai due livelli (`pre.edifici`) pesano solo 25–68k per vista: l'ipotesi di partenza della
  fase 4 era sbagliata.
- Sul telefono, in «centro», i primi 200 m valgono già circa 240k: il tetto di 250 000 si raggiunge solo semplificando anche le
  facciate vicine o accorciando l'orizzonte (decisione rimandata a dopo il blocco 2).
- Corretto in `prestazioni.mjs`: sul PC la vista «partenza» ereditava la posizione di «accelerata» (604 000 triangoli invece di
  circa 300 000); ora la pagina si riapre prima di misurarla.

**Celle da 60 m (fase 4, blocco 2, grado C, 11/12/2026).** `src/celle.js`: dentro i riquadri da 240 m le parti che servono
solo da vicino stanno in celle da 60 m (allineate ai riquadri, 4 × 4 per riquadro, chiuse con il loro riquadro), una mesh per
cella col materiale dei riquadri e due strati in fila: `piene` (le parti vicine delle facciate rilevate: cornici, lesene,
aperture, balconi) e `minori` (balconi, giardinetti, cose sul tetto e piazzette delle villette; arredo del centro storico e delle
vie viste dal vero, ma non gli alberi delle vie; gradini delle porte; steccato del Parco Robinson e recinzioni dell'area Quercus;
torrini e cisterne delle case del centro storico). `Celle.update` (a ogni fotogramma, isteresi 10 m) disegna tutto entro
`CONFIG.celle.facciate` (150 m sul PC, 100 sul telefono), solo i minori fino a `CONFIG.celle.minori` (200 / 120 m), oltre spegne
la cella (nessuna draw call); le celle fanno ombra solo dentro il quadrato delle ombre (180 m attorno al mezzo), sul telefono solo
nel centro storico. Da lontano ogni apertura vera delle facciate rilevate è un pannello sul muro grande quanto l'apertura
(2 triangoli, `SURF.WIN`: portone, persiane, vetri, arco), nello strato comune del riquadro: da vicino resta dietro l'apertura
piena. I tetti cambiano ancora col riquadro a 560 m (decisione del committente: passare a 200 m costava 30–60 draw call).
- **Skyline protetta**: nelle celle va solo ciò che è in elenco (`Details.minore`, `Details.inMinori`, `Celle.at` nei punti
  scelti); nelle zone protette di `CONFIG.celle.protette` (Cattedrale con campanile, Curia, Domenicane e belvedere; Sant'Agostino
  con convento e chiostro), con 15 m di margine più la mezza lunghezza del fronte, `Celle.at` restituisce null e tutto resta nel
  riquadro come prima; la piazzetta di Sant'Agostino resta nel riquadro (`Details.inRiquadro`). `fonti.mjs` fallisce se in una
  cella c'è una fonte di monumenti (chiese, campanili, cupole, Cattedrale, ponte, muraglioni, castello, torre dell'orologio,
  cultura, scuole, casini, Sportland, landmark) o un triangolo in una zona protetta. `skyline.mjs` fa gli scatti prima/dopo con
  le differenze.
- **Numeri** (`prestazioni-prima-4-2` → `prestazioni-dopo-4-2`, migliaia di triangoli e draw call):

| Vista | PC triangoli | PC draw call | Telefono triangoli | Telefono draw call |
|---|---|---|---|---|
| partenza | 297 → 271 | 30 → 34 | 217 → 198 | 34 → 35 |
| centro | 580 → 420 | 27 → 34 | 517 → 354 | 26 → 30 |
| scacchi | 591 → 396 | 29 → 41 | 418 → 255 | 36 → 41 |
| pausa | 546 → 321 | 26 → 36 | 416 → 224 | 22 → 26 |
| panoramica | 364 → 278 | 58 → 58 | 221 → 188 | 36 → 36 |
| alta | 691 → 482 | 58 → 62 | 502 → 332 | 35 → 35 |
| villette | 171 → 123 | 19 → 31 | 172 → 91 | 24 → 29 |
| salsa | 287 → 158 | 27 → 32 | 295 → 218 | 37 → 39 |
| mongolfiera | 631 → 455 | 58 → 58 | 202 → 201 | 37 → 37 |
| accelerata (solo PC) | 535 → 389 | 54 → 63 | — | — |

  Draw call al massimo 63 sul PC e 41 sul telefono (tetti 90 e 70); 60 fps ovunque; memoria 338 → 345 MB sul PC, 311 → 323 sul
  telefono (le celle sono 1 003). Restano sopra il tetto dei triangoli PC «centro» (420k), «alta» (482k) e «mongolfiera» (455k),
  telefono «centro» (354k), «alta» (332k) e «scacchi» (255k). Le fonti più pesanti adesso: in «centro» le facciate rilevate vicine
  (93k PC, 69k telefono, entro 150/100 m); in «alta» e «mongolfiera» le case delle villette (`Villette.building`, 63–68k sul PC),
  il terreno, le case del centro storico (`Buildings.prism` circa 33k) e le loro finestre in rilievo (`Buildings.placeWindows`
  24–31k, solo da vicino ma col cambio dei riquadri a 560 m).
- Viste vicine identiche (`skyline.mjs`: «vicina-centro» 0,00 % di pixel cambiati; le altre cambiano solo oltre le soglie o per
  il mezzo che si muove). Da lontano: facciate piatte con le aperture dello shader, niente torrini, e nella panoramica le villette
  senza balconi e pannelli sul tetto.

**Memoria (fase 4, blocco 4, 11/12/2026).** `tools/test/memoria.mjs` divide la memoria JavaScript per voce, come `fonti.mjs`
i triangoli; `prestazioni.mjs` la legge dopo la pulizia (garbage collection via CDP: i 345 MB del blocco 2 erano 321 dopo).
Prima del blocco, PC 324 MB e telefono 303 dopo le viste: **l'85 % erano le copie in memoria delle geometrie** che Three.js
tiene dopo averle mandate alla scheda e che nel diorama nessuno rilegge (riquadri 175 / 157 MB, di cui `aInfo` 76, posizioni 57,
colori 28, normali 14; celle 81 MB); il resto circa 46 MB (cache dei riquadri 14, terreno 5, mappa della pausa 5, edifici 4,
dettagli 2, `GEO` meno di 1). Le texture (6, PMREM compresa) stanno sulla scheda.
- **Passo 2**: `rilasciaCopie` (`src/riquadri.js`) calcola scatola e sfera e poi, con `onUpload`, libera la copia di ogni
  attributo appena la geometria è sulla scheda. Con `&copie` le copie restano (prove che rileggono le geometrie). Dopo una perdita
  del contesto WebGL le geometrie non si possono rimandare: messaggio e ricarica della pagina (`main.js`).
- **Passo 3**: una geometria va alla scheda solo quando è disegnata, e le celle spente (quasi tutte) tenevano la copia: 60–66 MB.
  `Celle._invia` ne mostra alcune per fotogramma con il drawRange vuoto e senza frustum culling (Three.js le carica senza
  disegnare un pixel), `_dopoInvio` le rispegne al fotogramma dopo. Ogni invio conta però come una draw call: dal branch
  `perimetro-nord` sono 8 per fotogramma (`INVIO`) e non 32, e «meninni» sul PC scende da 82 a 58 draw call.

| Memoria JavaScript dopo la pulizia (`prestazioni`) | prima | passo 2 | passo 3 |
|---|---|---|---|
| PC | 324 MB | 143 MB | **87 MB** |
| telefono | 303 MB | 149 MB | **85 MB** |

  `memoria.mjs` (dopo le viste): PC 92 MB, telefono 100 (V8 senza buffer 48; cache dei riquadri 14; copie dei riquadri mai
  inquadrati 17 / 27 MB). Sulla scheda: riquadri circa 153 / 123 MB e celle 80 MB. Triangoli, draw call e fps invariati; «pronto»
  2,85 / 2,77 s e «completo» 4,30 / 4,18 s (prima 2,81 / 2,75 e 4,19 / 4,08: entro le oscillazioni); `impronta` identica salvo il
  contatore delle geometrie sulla scheda (74 → 1 054, l'effetto voluto).
- **Piano di riserva, non fatto** (decisione del committente, 11/12/2026): lo scarico dalla scheda delle parti solo da vicino dei
  riquadri lontani fuori dal centro storico (60–80 MB in una vista tipica, fino a 93): geometria con le sole parti lontane rifatta
  dai dati oltre 900 / 700 m, ricostruzione intera sotto gli 800 m nei 7 ms di `buildSome` (2,9 ms in media, 22 al massimo, in due
  metà), teletrasporto che ricostruisce entro 560 m nella dissolvenza; esclusi i riquadri con strati preparati (`builderAt`,
  `later`, luoghi) e le celle. Si attiva solo se sui telefoni veri la memoria non basta o con l'espansione del blocco 8.

Nel blocco G il peso è sceso nonostante figurina, camera e radio: nodi, vie, vie decorative ed
edifici del centro storico ora usano il `CODEC` (a 0,1 m, senza perdite), da 90 a 55 KB compressi.

| Voce | Valore |
|---|---|
| Aggiornamento per frame | O(1) sulla spline; minimappa copiata da un quadro pre-disegnato; 8 + 16 controlli sulla griglia dei tetti per la camera |
| Ombre | riquadro di 180 m che segue il mezzo, agganciato ai texel (niente sfarfallio); i riquadri lontani non entrano nel passaggio delle ombre |
| Telefoni e tablet | niente MSAA su schermi densi, mappa d'ombra 1024 e ombre non sfumate, risoluzione che segue gli fps (da 0,9 a 2×), profilo leggero (sezione 2b) |

---

### 8b. Materia procedurale (fase 3, blocco D, 11/12/2026)

Tre cose, tutte generate dal codice e senza un triangolo né una draw call in più:

1. **Luce d'ombra** (`scena.js`): le facce a nord prendevano solo la luce emisferica calda e la mappa d'ambiente del cielo al
   tramonto, e viravano al bruno. Ora l'emisferica è `#c9d0e6`/`#7a6a58` (0.75) e la PMREM viene da un canvas dedicato, con un velo
   azzurro-lavanda dalla parte opposta al sole e il suolo meno bruno; sole e sfondo non cambiano. Il campo `chiaro` dei
   prospetti resta (senza, il palazzo bianco di Via Matteotti diventa grigio-rosato e scuro).
2. **Nebbia direzionale**: i chunk `fog_*` di Three.js sono sostituiti prima della compilazione. Il colore sfuma da quello di
   `scene.fog` (ambra, verso il sole) a un malva `#b999a6` dalla parte opposta; sotto i −6 m e a nord di n = −600 (la gravina, non il
   Bosco) un velo fino al 28% con la distanza. Le distanze restano 420–1100 m, la foschia del Bosco è quella di prima.
3. **Materia** (`src/materia.js`): un `DataArrayTexture` di sei strati (256 px, 128 sul telefono) con rilievo (RG), ruvidezza (B) e
   chiaroscuro (A): tufo, intonaco, pietra, asfalto e terra, coppi, roccia. Gli shader lo leggono nelle coordinate del mondo sul
   piano della faccia (tangente = orizzontale, bitangente = in su o lungo la falda; la roccia usa la quota per avere banchi
   orizzontali), quindi niente UV. Lo strato dipende dal tipo di superficie (`cityKind`); le falde rosse e inclinate sono coppi, gli
   altri pendii roccia. I giunti già disegnati (zoccolo, chianche, ciottoli, conci) danno una quota in metri da cui si ricava
   il rilievo (bump dalle derivate a schermo). Il rilievo sfuma da 70 a 240 m dalla camera e si spegne ad angoli radenti.
   `vertexColorMaterial({ materia: true })` dà ai monumenti non istanziati la stessa grana (ponte, muri, `Details`).
   Prestazioni (Mac M4, due misure di base e due dopo): triangoli e draw call identici in tutte le viste, PC e telefono; «completo»
   4,3/4,1 s prima e 4,7/4,1 s dopo sul PC, 4,1/4,0 s e 4,5/4,0 s sul telefono (una prima misura a 6,4 s era rumore); memoria JS
   invariata. L'atlante si genera in `initMateria`, prima del primo fotogramma.
   Valori da ritoccare, in testa a `LEGGI` di `materia.js`: `scala`, `forza` (rilievo) e `ombra` (chiaroscuro) per strato.
4. **Pareti di roccia** (estetica 1, 12/12/2026): il rilievo della materia si spegne oltre 240 m, e le pareti dei cigli, colorate
   per faccia a fasce di 3,2 m, da lontano erano lisce e chiare. Le facce di roccia ripide (pendenza sotto 0,6, scelte da
   `World.faceColor` e `Tiles._groundColor`, che ora restituiscono se la faccia è roccia) prendono `aInfo = [21, piede, cima, 0]`:
   lo shader della città disegna nelle coordinate del mondo i banchi (4,3 m, appena ondulati) con gli strati fini e i giunti
   scuri, la patina ocra a chiazze, le colature dalla cima (sfumate da lontano, niente puntinato) e l'ombra verdastra entro 4,5 m
   dal piede. Piede e cima valgono solo se 3 m oltre il terreno non scende ancora / non sale più (altrimenti −999 / 999).
5. **Campi, uliveti e muretti** (estetica 2b, 12/12/2026):
   - *campi nello shader*: le facce di campagna, campo e filari (da `Tiles._groundColor` e, verso Botromagno, da
     `World.faceColor`) prendono `aInfo = [22, peso, filari, angolo]`. Il peso è per vertice (`Tiles._pesoCampo`: la parte di
     campagna entro 22 m, zero entro 25–55 m dal torrente), così il disegno sfuma verso città, cigli e boschi senza salti fra le
     facce. Appezzamenti di circa 130 × 90 m su una griglia ruotata di 23°, sfalsata a file e deformata dal rumore (una cella per
     pixel, niente cicli: leggero sulle GPU dei telefoni); tipo per appezzamento (arato, stoppie, maggese, seminato), solchi lungo
     un lato, bordo d'erba di 1,5 m. Le tinte restano vicine al colore della faccia e i solchi si spengono con `fwidth`: dall'alto
     e dal V-22 restano macchie tenui, niente scacchiera. Negli uliveti di `GEO.uliveti` (`Tiles._filari`) terra lavorata fra le
     file ogni 7 m, coi solchi paralleli, ed erba sotto gli ulivi (stessa griglia di `Tiles._olives`). Materia scelta dal colore,
     come il terreno semplice.
   - *ulivi*: chioma con la tinta per vertice (`forma(…, { tinta })`): verde scuro sotto e verde-argento sopra, il secondo colore
     dell'istanza in `aColoreB` (nessun attributo in più, limite dei 16 dei telefoni); chiome asimmetriche ed età diverse
     (`Tiles._ulivo`); tronco basso e storto `trunkOlivo` (16 triangoli, quarta forma dell'insieme «alberi», +1 draw call dove
     ci sono ulivi). Negli ulivi del canyon (uniti nei riquadri) la stessa sfumatura per faccia in `Tiles.put`.
   - *muretti a secco*: istanze (insieme «muretti», 10 triangoli) lungo i lati dei poligoni di `GEO.uliveti`, entro 120 m dalla
     camera (70 sul telefono, senza ombra); il blocco segue la pendenza fra i due capi e la base affonda di 35 cm; mai a meno di
     1,6 m da vie e sentieri. Sui confini degli appezzamenti dello shader niente muretti (allineamento fra JavaScript e shader
     non garantito al pixel).
6. **Dettagli stradali** (estetica 2c, 12/12/2026), solo nello shader delle vie moderne (tipi 1 e 2 di `SURF`, ramo
   `cityKind < 3.5` di `src/riquadri.js`), senza un triangolo né un dato in più; il centro storico (tipi 9–13: chianche, asfalto,
   ciottoli, terra, rombi) e i dischi degli incroci (`hw` = 50) restano com'erano, verificato al pixel con `tools/test/strade.mjs`:
   - *usura*: due tracce più scure delle ruote per corsia (due corsie oltre 5 m di carreggiata), a tratti di 11 m; sporco lungo il
     cordolo; rappezzi rettangolari col bordo sigillato in una cella su ~14 di una griglia 5 × 2,2 m; crepe sottili e storte in una
     cella su sei (3 × 1,5 m), solo molto da vicino. Il peso si spegne con `fwidth` della distanza laterale (le tracce restano a
     media distanza, i rappezzi con `fwidth` lungo la via): dal V-22 nessuna differenza;
   - *cordolo e caditoie*: sulle vie coi marciapiedi il cordolo sale di 12 cm col rilievo finto (`mAlt`), con un filo d'ombra
     a terra; una caditoia per lato ogni ~25 m (posizione da `cityHash`), 84 × 42 cm a filo del cordolo, telaio e sbarre, appena
     incassata;
   - *non fatti*: strisce pedonali, linee d'arresto, frecce e paletti. OSM a Gravina ne ha pochissimi (cache di Overture e `m2`:
     6 passaggi con le strisce, 10 senza, 1 semaforo, 1 stop, 1 paletto; Overpass non raggiungibile il 12/12/2026): metterli a
     ogni incrocio sarebbe inventarli. Marciapiedi rialzati veri e tombini in rilievo scartati per il budget del telefono e
     per la carreggiata.

### 8c. Landmark `.glb` (fase 3, blocco E, 11/12/2026)

L'eccezione a «tutto procedurale» approvata dal committente: pochi monumenti iconici come modelli `.glb` originali, fatti in
Blender **da script** (il committente non usa Blender a mano). Il blocco ha fatto solo la pipeline e un pilota.

1. **Costruzione** (`tools/blender/`): `lowpoly.py` raccoglie facce colorate nel riferimento del diorama (x lungo il muro, y in
   alto, z verso l'esterno, base a y = 0), gira ogni pezzo verso l'esterno, passa a Blender (x, −z, y), triangola, scrive i colori
   per vertice lineari (come `THREE.Color`) ed esporta con Draco (posizioni a 14 bit, colori a 10, niente normali né UV: il
   diorama usa `flatShading`). Si ferma se i triangoli superano `MASSIMO`, quelli del procedurale. Un file per monumento
   (`quattro_fontane.py`), lanciato con `blender --background --factory-startup --python …` (`npm run modelli` in `tools/test`,
   che poi aggiorna i `?v=`).
2. **Caricamento** (`src/landmark.js`): `GLTFLoader` e `DRACOLoader` da `three/addons/` (import map), decoder da
   `cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/`. `REGISTRO` lega l'id del procedurale al file. `Details`
   mette in `procedurali` { id, mesh, triangoli, matrice }; `Landmark.carica` scarica i modelli dopo la costruzione.
3. **Sostituzione**: se il modello non ha più triangoli, va nella stessa posizione (`matrice` = `wallFrame` del corpo più la
   quota del terreno), prende `vertexColorMaterial({ materia: true, rilievo: 1 })` (la grana piena, come i riquadri) e il
   procedurale esce dalla scena con `geometry.dispose()`. Se il file manca, non si carica o è troppo pesante resta il procedurale,
   con un avviso `[Landmark]` in console. `?senza-glb` nell'indirizzo forza il procedurale; `Landmark.stato` (con `?debug`) dice
   cosa è montato.
4. **Pilota, Quattro Fontane**: stesse misure del procedurale, 584 triangoli contro 632 (cappucci dei pinnacoli senza triangoli
   degeneri), 5 KB. Stessi sei colori (±2/255) e stessa grana negli scatti affiancati di `landmark.mjs --scatti`. Prestazioni
   (Mac M4): 60 fps ovunque, una draw call in più nelle viste dove la fontana è inquadrata (era fusa nel riquadro), triangoli
   ±600 a seconda della vista; peso del sito +5 KB, più il decoder Draco dal CDN (in cache del browser).
5. **Landmark 2: Ponte Acquedotto e Cattedrale** (12/12/2026, branch `landmark-2`). Scelti perché sono i due simboli dello
   skyline (Belvedere, gravina, vista dal ponte). Il Purgatorio resta per `landmark-3`.
   - **Ponte**: `World.buildBridge` ora fa due mesh, la struttura (`ponte-acquedotto`: arcate a due ordini, impalcato, cornici,
     lesene dei piloni, 1 442 triangoli) e `ponte-sponda` (parapetti, pilastrini e ventagli che seguono le vie, rocce, ruderi,
     sponda ovest: 7 117). Il .glb (`tools/blender/ponte_acquedotto.py`) sostituisce solo la struttura: 1 180 triangoli,
     13,5 KB, stesso materiale e colori; il terreno sotto l'asse ogni metro e le quote della via vengono da
     `tools/test/profilo-ponte.mjs` (`tools/blender/dati/ponte.json`). La sommità dell'impalcato sta 7,7 cm sotto la via
     (misurato), le fondazioni 1,5 m sotto il DTM come prima. Numero e luci delle arcate non sono documentati (Wikipedia dà
     solo due ordini, 90 × 37 m, 5,5 m): restano quelli del procedurale. Il .glb risulta più chiaro del procedurale nelle viste
     da sud: senza ombre i due sono identici (stessi valori di colore), con le ombre il procedurale si faceva ombra da solo sul
     prospetto in luce.
   - **Cattedrale**: non più nelle parti comuni del riquadro ma in una mesh sua col materiale dei riquadri (`Buildings.build`),
     che segue il riquadro con `Tiles.segui` (visibile quando il riquadro è costruito, ombra solo al livello pieno, come prima).
     Le parti comuni sono uguali a tutti i livelli: nessun salto di sagoma, quota o colore fra lontano e vicino. Il .glb
     (`tools/blender/cattedrale.py`, 6 225 triangoli contro 8 910, 41,7 KB) porta lo stesso disegno con le quote del diorama
     (`tools/test/profilo-cattedrale.mjs`: sagoma, assi, piede, gronda, piede del cappellone e terreno a 0,5 m) e risparmia le
     facce nascoste; in più la cella del campanile è aperta (quattro arcate passanti, balaustra, campana) e la cipolla ha 12
     spicchi. Il materiale è quello dei landmark (`rilievo: 1`, come le Quattro Fontane).
   - `Landmark.esterni` raccoglie i procedurali costruiti fuori da `Details`; ogni voce può avere `materiale` e `montato`.
   - Prestazioni (`prestazioni-landmark2` contro `prestazioni-strade`): telefono «centro» 352 316 → 349 631 triangoli (31 draw
     call, +1), «partenza» −9 172, PC «alta» 458 429 → 455 482 (+2 draw call); 60 fps ovunque; memoria JS 86 / 87 MB. Peso
     dei modelli: 60 KB in tutto, scaricati dopo la costruzione.
6. **Landmark 3: Chiesa del Purgatorio** (12/12/2026, branch `landmark-3`).
   - **Separazione**: il volume (`Buildings.purgatorioVolume`, prima nelle parti comuni del riquadro), la facciata
     (`Details.purgatorio`, prima nella mesh globale dei dettagli) e le tre aperture contate su Earth (riga di `EARTH_FACCIATE` con
     `landmark: 'purgatorio'`, prima nello strato vicino del riquadro) stanno in un gruppo `purgatorio` con tre mesh: volume e
     aperture col materiale dei riquadri, facciata con quello dei dettagli, così colori e grana non cambiano. Il gruppo segue il
     riquadro (4, 10) con `Tiles.segui`: visibile a ogni livello appena il riquadro è costruito, come prima il volume, ombra solo
     al livello pieno; il riquadro resta senza «molto lontano» (centro storico), quindi niente sagoma semplificata doppia.
     Scatti identici (vista lontana: 1 pixel), impronta con gli stessi pixel e vertici. `Landmark._uno` accetta un gruppo (ombre
     dalla prima mesh, libera tutte le geometrie); gli altri tre landmark restano montati e con gli stessi colori
     (`landmark.mjs`).
   - **.glb** (`tools/blender/purgatorio.py`, quote da `tools/test/profilo-purgatorio.mjs`): 1 504 triangoli contro 2 243, 12 KB.
     Muri sulla sagoma OSM come il procedurale (il muro est resta al filo della porta laterale e della lesena d'angolo, che
     restano nei dettagli: nessuna fessura né z-fighting nello scatto da Via Abbrazzo D'Ales); costoloni della cupola come facce
     chiare della cupola stessa, 8 cm in rilievo (prima 40 scatole, 480 triangoli); cella del campaniletto aperta con la campana
     di bronzo (unico colore nuovo, dichiarato in `landmark.mjs`); finestrelle del tiburio, finestrone e oculo come lastre;
     pilastri del portale a 6 lati, scheletri in tre pezzi. Lo script si ferma se un vertice sta sulla carreggiata (regola di
     `simula`) o se supera i triangoli del procedurale.
   - Prestazioni (`prestazioni-landmark3-ter` contro `prestazioni-landmark2`): telefono «centro» 349 631 → 348 892 (32 draw
     call, +1), PC «alta» 455 482 → 454 743 (+1); −2 241 nelle viste dove il Purgatorio stava nel riquadro ma fuori
     inquadratura; memoria JS 86 / 88 MB; modelli 72 KB in tutto. Rumore fra esecuzioni uguali: PC «meninni» 110 219 o 117 737
     (anche sullo stesso codice), «accelerata» 57–60 fps. Il rumore delle viste di guida veniva dallo script e si è chiuso
     nel branch `pulizia-strade-test` (13/12/2026): `prestazioni.mjs` ora le misura a tappe fisse (punto 7 qui sotto).
7. **Pulizia (13/12/2026, branch `pulizia-strade-test`)**.
   - **Vie cieche**: le vie di `GEO.deco` (vie cieche reali, fuori dalla rete percorribile) finivano sull'asse della via vera
     a cui si innestano, e il loro asfalto stava a pochi millimetri da quello della carreggiata: z-fighting, cioè la macchia
     puntinata a metà di Via Trieste (Vicolo `d112`, e 510 n −200). In `Tiles` (ripartizione dei tratti nei riquadri) il nastro
     di ogni via cieca ora comincia e finisce al primo campione fuori dalla carreggiata della via vera più vicina (non a piedi):
     da vicino e da lontano. Il terreno sotto (`_refine`, `MeshFit`) non cambia. Viste «macchia» e «macchia-alto» in
     `strade.mjs`; centro storico identico al pixel, cambiano solo le teste delle vie cieche («periferia», «incrocio-guida»).
   - **Misura deterministica**: nelle viste di guida (`at`) di `prestazioni.mjs` il mezzo camminava in tempo reale durante la
     misura e il massimo dipendeva da quali fotogrammi capitavano lungo la strada. Ora mezzo e camera si muovono solo dentro
     `advance` (passi fissi): lo stesso tratto (1,5 + 3 s di guida) in 12 tappe da 0,25 s, sei fotogrammi fermi su ciascuna.
     Tre esecuzioni di fila danno gli stessi triangoli e draw call. I numeri delle viste di guida cambiano rispetto a prima
     (vedi `docs/DA_FARE.md`): il riferimento nuovo del telefono «centro» è 351 066.


**Istanze (fase 4, blocco 7, 12/12/2026, branch `fase4-7-istanze`).** Analisi sui numeri di `fonti.mjs` (`fonti-main-b7`): un
triangolo fuso nei riquadri o nelle celle pesa 111 byte sulla scheda (posizione 36, colore 18, normale 9, `aInfo` 48), e dopo il
blocco 4 quasi nulla in memoria JavaScript. Erano già istanze balconi e vasi del centro storico (`Balconi`) e lanterne; restano
fusi, perché valgono meno di 2 MB e costerebbero 1–4 draw call, fusti dei lampioni (79 pezzi, 5k triangoli), arredo e alberi di
`VIE_ARREDO`/`VIE_ALBERI` (19k), alberi delle piazze (3k), balconi dei prospetti e giardini delle villette (forme tutte diverse).
Diventano istanze (`src/istanze.js`) i **balconi delle villette** (15 968, 255k triangoli nelle celle) e **alberi e ulivi dei
riquadri** (358k triangoli sul PC, 202k sul telefono).
- **Come**: un `Insieme` per gruppo di pezzi (balconi: una forma; alberi: tronco, chioma, cono), istanze in gruppi da cella di
  60 m. Chi le crea dice a ogni fotogramma il livello del gruppo: i balconi come i dettagli minori della loro cella
  (`CONFIG.celle.minori`, stessa scatola e isteresi), gli alberi come il loro riquadro (pieno: tutti; lontano: le chiome che
  c'erano nella versione lontana). Si tengono i gruppi accesi nell'inquadratura (sfera del gruppo contro il tronco di vista) più
  quelli fuori vista che fanno ombra nel quadrato delle ombre: questi ultimi solo nel passaggio delle ombre (`onBeforeShadow`
  allarga `count`), e il materiale di profondità toglie le istanze dei gruppi che non farebbero ombra (`aOmbra`: riquadri
  lontani, sul telefono fuori dal centro storico). Matrici e colori si ricopiano e si rimandano alla scheda **solo quando
  cambia l'elenco dei gruppi o il loro livello**, e solo per la parte usata (`addUpdateRange`).
- **Lo stesso materiale dei riquadri**: con `USE_INSTANCING` (solo le `InstancedMesh`; riquadri e celle compilano lo shader di
  prima) il colore viene dall'istanza, con la variazione per faccia di `Tiles.put` calcolata con lo stesso `hash2` in interi
  senza segno a 32 bit nel vertex shader (highp obbligatorio in GLSL ES 3.00: niente errori di precisione sui telefoni) e la
  quantizzazione a 16 bit dei colori dei riquadri; le ringhiere misurano in metri lungo l'asse dell'istanza. Attributi
  impacchettati in `aForma` e `aColoreB`: 12 dei 16 attributi disponibili (con uno per voce erano 17 e il programma non si
  collegava).
- **Mondo identico**: `impronta` (che ora aggiorna le istanze per le sue inquadrature) cambia solo nelle voci di struttura
  (vertici −1,84 milioni, 18 mesh in meno) e in **1 pixel di 1/255** nella panoramica. `istanze.mjs confronta prima dopo`: camera
  libera 0–29 pixel (villette-basso 261: bordi delle sbarre delle ringhiere, al più 44/765); viste di guida villette 5,8 %,
  meninni 1,3 %, mongolfiera 0,25 %, quando due esecuzioni dello stesso `main` differiscono già di 3,4 %, 3,8 % e 0,11 %.
- **Numeri** (`prestazioni-main-b6` → `prestazioni-dopo-b7`, `memoria-prima-b7` → `memoria-dopo-b7`):

| Voce | PC prima → dopo | Telefono prima → dopo |
|---|---|---|
| Geometrie sulla scheda (riquadri e celle) | 230,6 → 178,8 MB | 207,5 → 171,1 MB |
| Copie dei riquadri non ancora inviati | 22,2 → 9,0 MB | 27,7 → 15,5 MB |
| Istanze sulla scheda (tutte, anche bosco e `Balconi`) | 1,74 → 2,13 MB | 0,91 → 1,30 MB |
| Memoria JavaScript dopo la pulizia (`prestazioni`) | 88 → 82 MB | 86 → 82 MB |
| A città completa, senza pulizia | 217 → 184 MB | 211 → 107 MB |
| Draw call, massimo fra le viste | 63 → 67 (tetto 90) | 41 → 44 (tetto 70) |
| Triangoli: centro / alta / mongolfiera | 420 / 482 / 455k → 423 / 491 / 446k | 354 / 332 / 201k → 352 / 329 / 201k |
| Triangoli: villette / salsa / bosco a piedi | 123 / 158 / 84k → 92 / 138 / 72k | 99 / 218 / 46k → 87 / 205 / 42k |

  60 fps ovunque; «pronto» 2,90 → 3,24 s sul PC (lo stesso codice di `main` dava 2,90 e 3,27 in due misure) e 2,80 → 2,86 sul
  telefono. Le viste sopra il tetto dei triangoli restano sopra: lì pesano facciate rilevate, `Villette.building`, terreno e
  case del centro storico, non i pezzi istanziati. Dove gli alberi pesavano, i triangoli calano perché lo scarto è per cella da
  60 m invece che per riquadro da 240 m (in «meninni» e «salsa» sul telefono nessun albero era davvero inquadrato).

**Livello «molto lontano» e volo del V-22 (fase 4, blocco 8, 12/12/2026, branch `fase4-8-espansione`).** Due viste nuove nelle
misure (`viste.mjs`): «osprey-alto» (V-22 in volo libero a 300 m sopra Madonna della Stella, verso la città) e «osprey-fuori»
(camera d'inseguimento a ovest della zolla); `tools/test/osprey.mjs` ne fa gli scatti e conta i riquadri per livello. Oltre
`CONFIG.city.lod.molto` (900/860 m sul PC, 700/660 sul telefono, dentro la nebbia 420–1 100 m) un riquadro mostra un terzo
livello nella stessa mesh: vie e terreno del livello lontano (riordinato per condividerli: edifici e alberi lontani, vie lontane,
terreno lontano, poi gli edifici «molto lontani»), case con la sagoma semplificata a 4 m invece di 1,2, senza le casette sotto
30 m² e 4,5 m, senza alberi, coi binari. Chiese e ville tengono la sagoma lontana; **i riquadri del centro storico, quelli con
case preparate fuori (luoghi), il castello e i ruderi dei casini non hanno il livello** (`Tiles._molto`): la skyline resta
quella di prima. Costo: 25k triangoli e 2–3 MB sulla scheda in più; nessuna draw call in più.

| Vista (migliaia di triangoli / draw call) | PC prima → dopo | Telefono prima → dopo |
|---|---|---|
| osprey-alto | 410 / 72 → **368** / 72 | 257 / 47 → **234** / 47 |
| osprey-fuori | 132 / 67 → 123 / 67 | 94 / 41 → 92 / 41 |
| alta | 492 / 64 → **458** / 64 | 329 / 37 → **300** / 37 |
| mongolfiera | 447 / 61 → **404** / 61 | 201 / 38 → 168 / 38 |
| panoramica | 270 / 60 → 248 / 60 | 186 / 38 → 177 / 38 |
| centro | 424 / 34 → 424 / 34 | 352 / 30 → 352 / 30 |
| partenza, scacchi, pausa, teletrasporto, villette, salsa | invariate | invariate (scacchi 257 → 252) |
| Memoria JavaScript dopo la pulizia | 82 → 83 MB (`memoria`: 87 → 87) | 82 → 83 MB (`memoria`: 88 → 88) |
| Geometrie sulla scheda (riquadri e celle) | 178,8 → 181,1 MB | 170,3 → 173,2 MB |

(`prestazioni-prima-b8` → `prestazioni-finale-b8`, `memoria-prima-b8` → `memoria-finale-b8`.) 60 fps ovunque, «pronto» 3,08 s
sul PC e 2,92 sul telefono come prima; dal V-22 135–157 riquadri su 189 sono al livello «molto lontano». Viste vicine
identiche (`skyline.mjs`, `shots/skyline/diff-*.png`), scatti dal V-22 prima e dopo in `shots/osprey-prima-*.png` e `osprey-finale-*.png`: a occhio uguali.
- **Nebbia e camera più larghe sul V-22 (P6): provate e scartate.** Con il V-22 sopra 120 m, la fine della nebbia e della
  camera allungate di 1,5 o 1,25 volte mostravano più città, ma portavano le draw call di «osprey-alto» da 72 a **103 e 88**
  (tetto 90), per un guadagno visivo minimo: il codice è stato tolto. Si riprende solo se il livello «molto lontano» diventa
  una mesh unica per gruppi di riquadri.
- **Budget ritarato** dal committente a fine fase 4: 500 000 triangoli sul PC (massimo misurato 458k, «alta») e 360 000 sul
  telefono (massimo 352k, «centro»), con le facciate del centro ferme; il tetto del telefono è provvisorio fino alla prova su
  un telefono vero (`docs/VINCOLI.md`).

## 9. Stato e prossimi passi

| Fase | Contenuto | Stato |
|---|---|---|
| 1 | Documento di progetto | ✅ |
| 2 | Base: rete, auto, incroci, camera, interfaccia | ✅ |
| 2b | **Dati reali**: vie e incroci reali, edifici reali, torrente e cigli reali, ponte ad archi | ✅ |
| 2c | **Vie libere e mezzi**: nessuna casa sulla strada, archi reali, quattro mezzi, partenza dal ponte, pausa con cambio mezzo e teletrasporto, camera che scavalca i tetti, dettagli dei monumenti, versione mobile | ✅ |
| 3 | **Architettura e fedeltà**: Cattedrale e Purgatorio sulle fonti, San Michele e Madonna della Stella scavate nella roccia, rioni a gradoni in discesa con scalinate reali e abitazioni rupestri, altezze affidabili o stimate per zona, schede di altre cinque chiese, vetrina con il campo lungo sulle arcate | ✅ approvata il 28/09/2026 |
| 3.4 C | **Città intera**: zolla di 2,9 × 3,1 km a riquadri, 80 km di vie, 1 828 edifici della città, quote Copernicus, binari, Castello Svevo, mappe vettoriali con zoom | ✅ (PR #8) |
| 3.4 F | **Strade per il Bosco Difesa Grande e il P.I.P.**: tre zolle, tracciato reale compresso, bosco di querce | ✅ (PR #10) |
| 3.4 G | **Percorsi a piedi e quote reali del centro storico**, con la camera attorno al mezzo (blocco B) e la radio ambient | ✅ (PR #12) |
| 3.4 I | **Spazio sul telefono**: due livelli di dettaglio per riquadro, vista «alta» nelle misure | ✅ (PR #13) |
| 3.4 D | **Centro storico**: Porta San Michele, Piazza Scacchi, Quattro Fontane, campanili, vie entro il 18% | ✅ (PR #14) |
| 3.4 E + L | **Luoghi della città, scuole e chiese; il Bosco da vicino**, acceleratore su PC | ✅ (PR #15) |
| 3.4 M1 | **Botromagno, strade, stadio e Fiera** | ✅ (PR #16) |
| 3.4 M2 | **Percorsi a piedi, zone pedonali, sottopassi, parchi, suoni del bosco** | ✅ (PR #17) |
| 3.4 M3 | **Mezzi realistici e mongolfiera**, con il resto di M2 | ✅ (PR #18) |
| 3.4 N1–N8 | **Centro storico vero, Fondovito, facciate, Meninni, villette, Capotenda, uliveti, Hortus, mezzi nuovi, luoghi cultura, cartolina e giro guidato** | ✅ (PR #19–#30) |
| 4.1 | **Golden hour**: luci radenti calde, cielo crepuscolare murgiano, nebbia coordinata e ombre | ✅ (PR #31) |
| 3-D | **Materia procedurale** (fase 3, blocco D): luce d'ombra neutra, nebbia direzionale, atlante di rilievo e ruvidezza generato dal codice | ✅ (PR #48) |
| 3-E | **Landmark `.glb`** (fase 3, blocco E): loader con registro e decoder Draco dal CDN, pilota Quattro Fontane fatto da script in Blender | ⏳ PR aperta |
| 4.6 | **Città e bosco**: piani delle vie principali da Street View, sponda ovest del ponte dalla foto da drone, suoni del bosco (grilli, cicale, gufo, civetta, cinghiale), corsa a piedi coi passi | ✅ (PR #36) |
| 4.10 | **Cinema, teatri e scuole**: Mastrogiacomo e Centrone rifatti da foto e Street View (il Centrone al posto giusto), Teatro Vida in Via Giardini, Santomasi scuola media, nuova scuola Scacchi col cortile, tolto un campetto inventato | ⏳ (in attesa del sì) |
| F4 | **Fase 4: prestazioni ed espansione** (blocchi 1–8): misure per fonte, celle da 60 m nel centro storico, memoria JavaScript da 324 a 87 MB, DTM della Regione Puglia, istanze, zolle e fogli nei dati, livello «molto lontano» per il V-22; budget ritarato a 500k / 360k triangoli (`docs/PIANO_FASE4.md`) | ✅ conclusa il 12/12/2026 (blocco 8 in attesa della PR); resta la prova su un telefono vero |
| 4.2 | Licenza open source (`LICENSE`), note ODbL e Copernicus | ⏳ |
| 4.3 | Rifinitura interfaccia e accessibilità | ⏳ |

### Da decidere insieme (fase 3, punto 6)

**Percorsi pedonali e scalinate.** *Fatto nella fase 3.4 (blocco G), con la figurina a piedi
(sezione 6b). Sui dati di oggi entrano 19 tratti (584 m) e 2 scalinate su 7: le altre finiscono
nel vuoto.* La stima qui sotto era fatta sul diorama piccolo. Nei dati ci sono 20 tratti di marciapiede o passaggio
pedonale (1,7 km), 7 scalinate (165 m) e 8 sentieri (3,2 km). Aggiungendo marciapiedi e
scalinate alla rete, sempre senza vicoli ciechi, si passa da 157 a 178 tratti e da 8,96 a
9,83 km, con circa 1 km pedonale in più (i sentieri non aggiungono anelli). Tre strade possibili:
1. lasciarli decorativi, come oggi le scalinate;
2. percorrerli col mezzo, come già il ponte (ma una Huracán giù per una scalinata stona);
3. un tratto **a piedi**: sui tratti pedonali il mezzo si ferma all'imbocco e prosegue una
   figurina low-poly, che al tratto carrabile successivo ritrova il mezzo. Più lavoro, ma è
   fedele e mostra i rioni dal loro punto di vista.

**Allargare il diorama.** *Fatto nella fase 3.4 (blocco C): la zolla ora contiene la città
intera.* Prima era 780 × 860 m. Appena fuori restano il Museo Civico (30 m a
est), la Chiesa di San Domenico (90 m a est), la Pineta comunale (a nord) e, più lontano, il
Santuario della Madonna delle Grazie con la facciata a stemma (circa 360 m a nord-est). Con 100 m
in più per lato l'area cresce di oltre il 50%: più edifici e triangoli, da misurare sui telefoni.

**Quote reali.** *Nella fase 3.4 (blocco C) le quote Copernicus disegnano la città e la
campagna; nel blocco G guidano la discesa dei rioni del centro storico (sezione 3).* Il modello di
elevazione Copernicus GLO-30 (30 m, licenza libera con
attribuzione) è raggiungibile dal bucket S3 pubblico. Si potrebbe usare nello script per tarare
ciglio, gradoni e discesa dei rioni, oggi tracciati a mano, e scrivere le quote in `GEO`. A
30 m il canyon è appena accennato: servirebbe come guida, non come terreno diretto.
