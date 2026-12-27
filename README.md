# Gravina 3D

Diorama 3D interattivo in stile low-poly del centro storico di **Gravina in Puglia**,
costruito sulle **vie, gli edifici e il torrente reali**.
Progetto open source di **Giuseppe Cassano** ([github.com/giuseppecassano5bit](https://github.com/giuseppecassano5bit)).

Appena si apre, il mezzo aspetta accanto al **Ponte Acquedotto**. Scegli con che cosa
girare: **Fiat Panda del 2013**, **Audi RS Q8**, **Ferrari Monza SP2**,
**trattore John Deere 8R coi contropesi** o **mongolfiera**. Puoi avviare la guida libera oppure il **Giro guidato dei monumenti**, che ti conduce automaticamente attraverso 14 tappe storiche e culturali con schede informative e banner di navigazione dedicato. Le auto percorrono da sole le vie reali del centro storico, e a
ogni incrocio reale scegli tu quale via prendere (o il giro guidato seleziona automaticamente l'uscita migliore verso la tappa successiva). Nel centro storico alcuni cartelli portano
**a piedi** su passaggi e scalinate reali: il mezzo si ferma, prosegue una figurina, e il mezzo
la aspetta al tratto carrabile successivo. In qualsiasi momento puoi scattare una **Cartolina da Gravina in Puglia** (tasto **C** o pulsante nell'HUD), con cornice in stile tufo, luogo dinamico e crediti, pronta da scaricare in PNG o condividere. La camera gira da sola attorno al mezzo, e puoi
girarla anche tu trascinando; una radio suona brani ambient originali, generati dal diorama.
In mongolfiera si decolla da Botromagno per un giro di sette minuti sopra la necropoli, il Ponte
Acquedotto e il centro storico, con la vista esterna o dalla cesta.
Puoi fermarti quando vuoi: dal menu di pausa cambi mezzo oppure tocchi un luogo sulla mappa e
ti teletrasporti lì.
La geometria è tutta procedurale, senza modelli né texture (la materia delle superfici, rilievo e ruvidezza, è un atlante generato dal codice): la pagina `index.html`, il codice in moduli JavaScript
(`src/`) e i dati geografici in file JSON (`dati/`), pubblicati così come sono, senza nessuna compilazione.

## Come si apre

Il modo più semplice è l'indirizzo pubblico: `https://giuseppecassano5bit.github.io/gravina-3d/`, in un browser moderno
(Chrome, Edge, Firefox o Safari recenti), anche su telefono o tablet. Serve una connessione a Internet: Three.js e i font
vengono caricati da CDN.

Sul proprio computer il diorama si apre da un piccolo server locale (aperto con un doppio clic su `index.html`, da `file://`,
il browser non carica moduli e dati, e la pagina lo dice):

```bash
npx serve .                     # dalla cartella del progetto, poi apri l'indirizzo che stampa
cd tools/test && npm run serve  # oppure il server del progetto: http://localhost:3000/
```

### Pubblicarlo online (GitHub Pages)

Il repository è pubblico, quindi il diorama può avere un indirizzo raggiungibile da qualsiasi
dispositivo, gratis:

1. porta il lavoro sul branch `main` (unisci la pull request del branch di lavoro);
2. su GitHub apri **Settings → Pages**;
3. in **Build and deployment** scegli **Deploy from a branch**, branch `main`, cartella `/ (root)`, e salva.

Dopo un paio di minuti il diorama è su `https://giuseppecassano5bit.github.io/gravina-3d/`.
Non serve nessun passaggio di compilazione: `index.html`, `src/` e `dati/` sono già il sito (il file `.nojekyll`
dice a GitHub di pubblicarlo così com'è). Da lì in poi ogni push su `main` aggiorna il sito. GitHub Pages tiene i file in
cache per qualche minuto: per questo gli indirizzi dei dati portano una versione (`?v=`), che `tools/precarica.mjs` tiene
allineata ai file. Prima di unire su `main`, `npm run pages` in `tools/test` prova il sito come su Pages, sotto `/gravina-3d/`.

### Ricerca su Google e anteprime nei social

`index.html` ha già titolo e descrizione per i motori di ricerca, i meta Open Graph e Twitter
per le anteprime (l'immagine è `og-image.jpg`) e i dati strutturati JSON-LD (sito, opera,
luogo e autore). Il pannello **Il progetto** della schermata iniziale è testo vero, leggibile
anche dai motori di ricerca.

Fatto il 28 settembre 2026: la proprietà è verificata e la sitemap inviata. I passi, se mai
servisse ripeterli (per esempio con un altro account):

1. apri [Google Search Console](https://search.google.com/search-console) e aggiungi una
   proprietà di tipo **Prefisso URL**: `https://giuseppecassano5bit.github.io/gravina-3d/`;
2. come metodo di verifica scegli **Tag HTML** e copia il `<meta name="google-site-verification" …>`
   nel `<head>` di `index.html`, poi porta la modifica su `main`;
3. quando il sito è aggiornato premi **Verifica**;
4. in **Sitemap** invia `sitemap.xml`.

Due file servono solo a social e motori di ricerca (il diorama non li usa):
`og-image.jpg` (1200×630, si rigenera con `npm run anteprima` in `tools/test`) e `sitemap.xml`
(aggiornare `lastmod` quando il sito cambia molto). Non c'è `robots.txt`: su GitHub Pages il
sito sta in `/gravina-3d/` e i motori di ricerca leggono solo quello alla radice del dominio
(`giuseppecassano5bit.github.io/robots.txt`); senza, tutto è già indicizzabile.

### Lavorare in locale con Claude Code

Tutto per continuare sul proprio computer è nel repository:

* [`CLAUDE.md`](CLAUDE.md): regole e vincoli del progetto, letti da Claude Code all'avvio;
* [`docs/LAVORARE_IN_LOCALE.md`](docs/LAVORARE_IN_LOCALE.md): cosa installare, prove, server locale, pubblicazione;
* [`docs/DA_FARE.md`](docs/DA_FARE.md): cosa resta da fare e le decisioni aperte.

## Comandi

| Azione | Desktop | Mobile |
|---|---|---|
| Scegliere il mezzo | clic su una scheda | tocca una scheda |
| Partire | pulsante **Parti** | tocca **Parti** |
| Scegliere la via all'incrocio | <kbd>←</kbd> <kbd>→</kbd> (oppure <kbd>A</kbd> <kbd>D</kbd>) | tocca un cartello marrone (in verticale anche le frecce ai lati) |
| Tornare alla via più dritta | <kbd>↑</kbd> (oppure <kbd>W</kbd>) | tocca il cartello con la freccia dritta |
| Fermarsi (pausa) | <kbd>P</kbd>, <kbd>Spazio</kbd> o il pulsante **Pausa** | tocca **⏸** o la minimappa |
| Ripartire | <kbd>P</kbd>, <kbd>Spazio</kbd>, <kbd>Esc</kbd> o **Riprendi** | tocca **Riprendi** |
| Cambiare mezzo | nel menu di pausa | nel menu di pausa |
| Teletrasportarsi | in pausa: clic su un luogo della mappa e **Vai qui**, su un'etichetta del diorama o su un nome dell'elenco | gli stessi, al tocco |
| Andare a piedi | scegli un cartello col pedone («a piedi») | tocca un cartello col pedone |
| Girare la camera | trascina col mouse; rotella per avvicinarsi o allontanarsi; **Segui il mezzo** per tornare dietro | trascina con un dito; due dita per lo zoom |
| Musica | <kbd>M</kbd> o il pulsante **Musica**; poi brano successivo e volume | tocca **♪** |
| Schermo intero | pulsante **⛶** nell'HUD o nel menu di pausa | tocca **⛶** |
| Cambiare lingua (IT/EN) | pulsante lingua nella schermata iniziale o nel menu di pausa | tocca **IT \| EN** |

Il mezzo avanza da solo. Se non scegli, agli incroci prosegue sulla via più dritta.
Il menu di pausa compare solo a mezzo fermo; se cambi app o scheda il viaggio va in pausa da
solo. Il browser ricorda l'ultimo mezzo scelto.

### A piedi in libertà

Durante la visita, **A piedi** (tasto **F**) fa scendere dal mezzo: ci si muove con **WASD** o le frecce (**Shift** di corsa), si guarda
trascinando, la rotella avvicina i dettagli e **T** passa dalla prima alla terza persona. Sul telefono: levetta per camminare, un dito
per guardare, due per avvicinare.

### I mezzi

Dal blocco M3 le auto sono **realistiche nello stile**: carrozzeria per sezioni con i passaruota,
vetri trasparenti con l'abitacolo e il guidatore seduto, ruote con la spalla e i cerchi di ogni
modello, fari al tramonto, **stop** quando rallentano e **frecce** prima delle svolte.

| Mezzo | Carattere nel diorama |
|---|---|
| Fiat Panda (2013 · terza serie) | rossa pastello con motivo “squircle”, protezioni scure, barre sul tetto e terza luce sagomata; agile e scattante |
| Audi RS Q8 | SUV coupé sportivo grigio con calandra Singleframe ottagonale RS, cerchi da 23", fari Matrix LED e doppio scarico ovale; possente e brillante |
| Ferrari Monza SP2 | barchetta biposto aperta senza parabrezza, Virtual Wind Shield, doppie gobbe posteriori, nastro LED continuo a tutta larghezza e 4 scarichi; la più svelta (sempre a passo da centro storico) |
| Trattore John Deere 8R coi contropesi | verde e giallo col massiccio castello zavorre in ghisa a sbalzo, ruote posteriori giganti da 2,16 m, cabina CommandView IV e sbuffi di fumo procedurale; il più imponente e lento |
| V-22 Osprey (volo libero) | convertiplano militare bimotore a rotori basculanti; decollo e atterraggio verticale, volo 3D completamente libero senza vincoli stradali su tutta la mappa fino a 380 m di quota, controlli WASD/frecce/Spazio/C su desktop e touch su mobile |
| Mongolfiera | pallone a spicchi nei colori del diorama con una fascia blu, cesta di vimini, fiamma e soffio del bruciatore; vola su un **giro fisso** di 2,7 km da Botromagno, sempre almeno 30 m sopra tetti e monumenti, e non segue le vie (un'eccezione come il Ponte Acquedotto). Il pulsante **Vista dalla cesta / Vista esterna** passa dalla prima alla terza persona. Alla fine del giro si riparte con l'ultima auto dalla via più vicina al decollo; i luoghi lontani dal giro (il bosco, il P.I.P., il Castello, il Casino di Meninni) si raggiungono scendendo e prendendo l'auto |

## Com'è fatto

Fino al dicembre 2026 il diorama era un unico file `index.html` diviso in sezioni numerate; col refactor v2 le sezioni sono
diventate moduli ES in `src/` (ogni modulo dice in testa da quale sezione viene) e i dati file JSON in `dati/`:

| # | Modulo | Contenuto |
|---|---|---|
| 0 | `config.js` | tutti i parametri (velocità, frenata, camera, sole…) |
| 1 | `util.js` | matematica, rumore procedurale, geometria piana |
| 2 | `geo.js` | conversione da latitudine/longitudine a metri |
| 3 | `dati.js` | caricamento di `dati/*.json` (`GEO` generato: vie, incroci, edifici, torrente…; facciate in `dati/prospetti.json`) e monumenti curati |
| 4 | `terreno.js` | canyon sul corso reale del torrente (a nord-ovest e a sud dal DTM a 8 m, con `alveo.js` e `campi.js`; a sud anche `cave.js`, `cimitero.js`, `tufara.js`, `parco.js` e `muri.js`), falesie, gradoni e discesa dei rioni Piaggio e Fondovico (`RIONI`) |
| 5 | `rete.js` | vie reali come spline, uscite agli incroci, cartelli, controlli |
| 6 | `mondo.js`, `edifici.js`, `paesaggio.js` | terreno, strade, Ponte Acquedotto ad archi, edifici reali con le case a gradoni dei rioni, archi sulle vie, Cattedrale, chiese rupestri, grotte, abitazioni rupestri, alberi |
| 6e | `riquadri.js` | la zolla in riquadri da 240 m (una mesh ciascuno): terreno a 5/15/30 m (7,5 m da vicino lungo le vie difficili), vie ed edifici della città, binari, alberi, fianco della zolla; finestre e marciapiedi disegnati dallo shader; da lontano una versione semplificata nella stessa mesh (livelli di dettaglio, blocco I); i lontani si scaricano dalla memoria e si rifanno identici (`Tiles.stream`); la maglia adattata alle vie (`MeshFit`, blocco M1) |
| 6d | `details/` (un file per luogo) | portali delle chiese, portale del Purgatorio, palazzi, Fontana della Stella, scalinate, belvederi, lanterne; dal blocco M1 le rovine e le tombe di Botromagno, lo stadio e la Fiera; dal blocco N4 il Casino di Meninni, dal blocco N4b le villette del Liceo Tarantino (`Villette`: unità della schiera, balconi, terrazze, coppi, giardinetti, piazzette), dal blocco N5 Capotenda (`Capotenda`: sassi del guado, passerella, cave di salnitro, grotta del Padre Eterno, muretti, filari della vigna) |
| 7 | `mezzi/mezzi.js` | Panda 2013, RS Q8, Monza SP2 e John Deere 8R per sezioni (`Shop.loft`), con abitacolo, guidatore, luci da uniform e 4 mesh per mezzo; mappa d'ambiente al tramonto solo per i mezzi |
| 7c | `mezzi/mongolfiera.js` | pallone a 14 spicchi, cesta, funi, bruciatore con la fiamma, pilota e visitatore (circa 2 400 triangoli) |
| 7 | `mezzi/pedone.js` | il visitatore a piedi (`Walker`), circa 200 triangoli in una mesh |
| 8 | `mezzi/conducente.js` | movimento automatico, incroci, pausa con frenata, tratti a piedi (sosta all'imbocco, mezzo che aspetta all'uscita), sosta in panchina alla Villa |
| 8b | `mezzi/volo.js` | il giro della mongolfiera (`Volo`, `Flight`): curva chiusa, quota sopra tetti e monumenti, decollo e atterraggio |
| 9 | `camera.js` | vetrina a due tempi (primo piano e campo lungo sulle arcate), inseguimento che scavalca i tetti nei vicoli, giro automatico attorno al mezzo, camera libera, panoramiche, vista dall'alto in pausa; in mongolfiera giro largo attorno al pallone e vista dalla cesta |
| 10–11 | `ui/` | minimappa vettoriale, mappa della pausa con zoom e trascinamento, luoghi per gruppi, scelta del mezzo, targa, cartelli, schede, teletrasporto |
| 11b | `audio/radio.js` | sei brani ambient generati con Web Audio, senza file audio |
| 11c–11d | `audio/bosco.js`, `audio/bruciatore.js`, `audio/passi.js` | suoni del bosco (dal blocco 4.6 grilli, cicale, gufo comune, civetta e cinghiale) e soffio del bruciatore della mongolfiera, generati con Web Audio |
| 11e | `audio/motori.js` | un motore per mezzo in un AudioWorklet: scoppi per cilindro con l'ordine di scoppio, tubi di scarico, silenziatore, aspirazione, turbo, cambio con le marce; nessun file audio |
| 12–13 | `scena.js`, `main.js` | cielo al tramonto, luci d'ombra neutre e mappa d'ambiente fredda, nebbia direzionale, ombre agganciate ai texel, qualità adattiva, ciclo principale |
| 12b | `materia.js` | atlante procedurale di rilievo e ruvidezza (tufo, intonaco, pietra, asfalto, coppi, roccia) letto dagli shader nelle coordinate del mondo, senza UV né triangoli in più |

Il documento di progetto completo è in [`docs/DESIGN.md`](docs/DESIGN.md); cosa resta da fare
è in [`docs/DA_FARE.md`](docs/DA_FARE.md).

## Dati geografici

Vie, incroci, sagome degli edifici, corso del torrente, mura e luoghi d'interesse vengono da
**[Overture Maps](https://overturemaps.org)** (release 2026-09-23.1), che li deriva in gran
parte da **[OpenStreetMap](https://www.openstreetmap.org/copyright)**.

Dalla fase 3.4 la zolla contiene **la città intera** (2,9 × 3,1 km, dal cimitero alla stazione,
dallo Sportland al Castello Svevo):

* **101 km di vie percorribili** (1 605 tratti, 1 012 incroci), con l'anello attorno al paese chiuso, e 224 vie cieche reali disegnate ma
  non percorribili; la sterrata del Castello Svevo si percorre;
* **percorsi a piedi** nel centro storico (blocco G): 19 tratti reali di marciapiede, passaggio
  pedonale o scalinata (584 m), solo dove si collegano ad altre vie; le 5 scalinate che nei dati
  finiscono nel vuoto si guardano soltanto;
* **due appendici** (blocco F): la zona artigianale **P.I.P.**, a est, con le sue vie a scala
  reale, e il **Bosco Difesa Grande**, a sud (blocco L: area Quercus, vivaio forestale, Base
  Scout, area pic-nic con la scritta «SIC DIFESA GRANDE», 524 m di sentieri reali a piedi, bosco
  dal poligono OSM del Bosco Difesa Grande e suoni del bosco generati dal codice);
* **scuole, chiese e luoghi della città** (blocco E): 16 scuole sull'edificio reale, le chiese
  della città con portale e croce, il Casino di Meninni, le case rosa, schede per Fiera di San
  Giorgio, stadio, stazione FAL e Casino; le vie del mezzo stanno entro il 18% in tutta la città;
* **2 045 edifici della città** (più i 518 del centro storico) con l'altezza stimata per tipo e superficie (le stime Microsoft
  sono troppo basse e si scartano);
* **quote reali** dal modello di elevazione **Copernicus DEM GLO-30**, smussate (il DSM comprende
  tetti e alberi). Nel centro storico il canyon, i cigli e i gradoni restano disegnati a mano; le
  quote reali fanno da **guida** per la discesa dei rioni Piaggio e Fondovico verso la gravina
  (`GEO.rioni`, una misura ogni 15 m lungo il ciglio). A 30 m di maglia il canyon è sfocato e
  "sbava" dentro le case, quindi se ne usa meno della metà: il Piaggio scende fino a 17 m, il
  Fondovico circa 12 m. Nel centro storico le vie del mezzo non superano il 18% (blocco D,
  `CONFIG.road.maxGrade`); a sud l'altopiano del centro si raccorda alle quote reali in 220 m.
  Dal blocco N1 anche **l'altopiano del centro storico segue le quote vere** (`GEO.centro`): dal DSM
  grezzo si prende un percentile basso dei soli pixel a più di 120 m dal ciglio (via i tetti e il
  canyon sfocato), lo si smussa e lo si prolunga piatto fino al ciglio. Senza esagerazione: la
  Cattedrale resta a quota 0, Piazza della Repubblica sta 4 m più su, San Francesco 10 m; le vie del
  mezzo in piano (entro il 2%) passano dall'84% al 36% della lunghezza, e nessuna supera il 18%;
* uso del suolo, binari FAL e RFI e luoghi con nome da OpenStreetMap, letti con l'**Overpass
  API** (monumenti, chiese, stazioni, parchi). Query piccole a parte, ognuna con la sua cache in
  `tools/.cache/`: il Bosco (`bosco.json`), le rovine e gli scavi di Botromagno (`rovine.json`),
  lo stadio e la Fiera (`stadio_fiera.json`).

**A piedi.** Il mezzo percorre solo vie reali. Marciapiedi, passaggi pedonali e scalinate del
centro storico si percorrono **a piedi**, con una figurina: il mezzo si ferma all'imbocco e la
aspetta al tratto carrabile successivo. Nella realtà ci arriverebbe per altre vie: nel diorama
compare lì, fuori dall'inquadratura. In fondo a Via giudice Montea (verso la scalinata), Via
Civita e Via Matteotti non c'è spazio per l'inversione a goccia: lì si prosegue per forza a piedi.
Nel Fondovito (blocco N2) la Calata Grotte San Michele, che nella realtà non si fa in auto, è tutta
pedonale anche se OSM la segna `residential`; dalla terrazza di San Michele un ponticello (non in OSM:
satellite e foto da drone) porta a una goccia per la figurina sul promontorio delle mura, e dai Gradoni
San Giovanni Battista un raccordo di 18 m attraversa l'area pedonale di Piazza Pellicciari fino a Via
Marconi.
Per Santa Lucia (blocco N2b) il footway OSM w1195336380 scende da Via Calderoni alla chiesa e finisce con la
goccia della figurina nello slargo davanti alla porta.
A Capotenda (blocco N5) i sentieri e le carrarecce OSM scendono da Via Madonna della Stella fino al **guado** sul
torrente: la figurina passa sui sassi (OSM w578916735, `ford=stepping_stones`) e gira con la goccia sul greto
dell'altra sponda. Il tratto del guado esce dalla zolla nei dati di Overture: i suoi punti OSM sono scritti nella
pipeline (`GUADO`), come il ponticello di San Michele.
Per Sportland (blocco N5b, richiesta del committente) la SP201 torna percorribile oltre lo sterrato del Casino di
Meninni fino al bivio di via Guardialto Alto (OSM w1158532123, `highway=service`), e questa per circa 90 m fino al
piazzale sterrato davanti ai campi, dove il mezzo gira con la goccia, fuori dal recinto del centro sportivo. In OSM
via Guardialto Alto è cieca: non c'è un anello.

**Tracciato reale compresso.** Il Bosco Difesa Grande è a circa 6 km dalla città: la strada che
ci porta segue il tracciato reale (la provinciale Matera–Gravina, poi la strada verso il bosco,
circa 5,3 km secondo Overture Maps) **ridotto in scala a circa 950 m** fino all'area Quercus.
Dal blocco L prosegue con la stessa regola fino al vivaio forestale, all'incrocio con Contrada
Annunziata: 3,2 km di strada reale (OSM) diventano 674 m, e in fondo c'è l'inversione a goccia.
Gli angoli di svolta restano quelli reali, si accorciano solo le lunghezze. Le zone attorno
all'area Quercus e al vivaio restano **a scala reale** (edifici, campi, vasche e sentieri di OSM),
e i sentieri del bosco non si comprimono. È un'eccezione come il Ponte Acquedotto: nessun'altra
via è compressa, e la strada del P.I.P. resta a scala reale. La scheda del Bosco lo dice al
visitatore. Il parcheggio «Terra Rossa», 700 m più giù lungo la strada, resta a lato della strada
compressa, ritagliato fuori dall'area dei campi.

**Acceleratore.** Sul computer, tenendo premuto **Shift** il mezzo va verso la sua velocità massima
(Panda 80 km/h, Audi RS Q8 e Ferrari Monza SP2 180, John Deere 50), sempre entro il limite della via;
agli incroci tira dritto e rallenta solo per le curve (blocco 4.5). Sul telefono si attiva con la casella
della schermata iniziale o dalla pausa (consigliato con almeno 6 GB di memoria; il computer resta
l'esperienza migliore) e poi si tiene premuto il pulsante «Accelera».

Per rigenerarli (per esempio dopo aver migliorato la mappa di Gravina su OpenStreetMap):

```bash
python3 -m venv .venv
.venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/genera_dati.py --anteprima tools/anteprima.png
```

Lo script scarica solo i pochi MB che riguardano Gravina (la prima volta, con la città intera
e la tessera Copernicus di 39 MB, servono una decina di minuti; poi circa 18 s dalla cache in
`tools/.cache/`), costruisce la rete stradale senza vicoli ciechi e riscrive `dati/geo.json` e `dati/zolle/` (poi aggiorna la versione
dei dati con `tools/precarica.mjs`). Le scelte (vie cieche da
conservare, ciglio del canyon, area del diorama) sono costanti commentate in cima allo script.

Oltre alle vie esporta le **scalinate reali** (in OpenStreetMap `highway=steps`: la scalinata
di Via giudice Montea, i Gradoni San Giovanni Battista e altre cinque), che nel diorama sono
gradini di tufo da guardare e non si percorrono.

**Altezze degli edifici.** In OpenStreetMap mancano quasi sempre: nell'area del diorama il
numero di piani c'è solo per il Museo Santomasi (3 piani). Overture aggiunge le altezze stimate
dalle immagini aeree (Microsoft ML Buildings) per 35 edifici, ma nel centro storico sono spesso
assurde (1,5-2,5 m per un condominio): lo script le scarta. Le altezze mancanti le stima il
diorama per zona: uno o due piani nei rioni Piaggio e Fondovico, due o tre nel centro storico,
tre-cinque nei quartieri moderni.

Lo script **libera anche le vie dagli edifici**: ricentra ogni via tra le facciate, la
restringe nei vicoli stretti (mai sotto 3,4 m), ritaglia le sagome lungo la carreggiata e
trasforma in **archi** i corpi sopraelevati reali che scavalcano una via (in OpenStreetMap
hanno `level = 1`, come L'Arc D' Bench). Risultato attuale: nessun edificio sulla
carreggiata (la prova `npm run simula` lo verifica sulla geometria disegnata), 5 archi, lo 0,6%
della superficie costruita ritagliato.

Non servono strumenti di scraping: i dati arrivano dal bucket pubblico di Overture Maps e le
notizie storiche da fonti pubbliche citate qui sotto.

## Personalizzare

* **Punto di partenza**: costante `START` in `src/dati.js` (metri prima della testata est del ponte, oggi 12).
* **Vetrina**: `CONFIG.camera.showroom` (durate del primo piano e del campo lungo, pose del campo lungo).
* **Rioni**: costante `RIONI` (tratto di ciglio, larghezza e profondità della discesa verso la gravina).
* **Mezzi**: array `VEHICLES` (nome, colore, ritmo `pace`, sagoma per i menu) e le funzioni in `VehicleFactory`.
* **Velocità e frenata**: `CONFIG.drive`.
* **Camera**: `CONFIG.camera` (altezza, distanza, quanto può salire sopra i tetti).
* **Monumenti e schede**: array `LANDMARKS`.
* **Vie**: si modificano in OpenStreetMap o nello script di generazione, non a mano nel blocco `GEO`.

## Strumenti per sviluppatori

Aggiungi `?debug` all'indirizzo (per esempio `http://localhost:3000/?debug`) per vedere fps, triangoli e
posizione sulla rete, e per avere in console l'oggetto `window.gravina`. Esempi:

```js
gravina.driver.simulate(3600)          // un'ora di guida con scelte casuali: verifica che il mezzo non si blocchi mai
gravina.advance(5)                     // fa avanzare la simulazione di 5 secondi senza disegnare
gravina.placeAt(60, 310, [-1, -0.5])   // mette il mezzo sulla via più vicina a (est, nord), diretto verso ovest
gravina.useVehicle('deere')            // cambia mezzo: panda, rs6, huracan, deere, balloon
gravina.pause(); gravina.goTo('duomo') // pausa e teletrasporto verso un monumento (id di LANDMARKS)
```

Prove automatiche con Playwright: vedi [`tools/test/README.md`](tools/test/README.md). Le misure di
prestazioni (triangoli, draw call, tempi di costruzione, memoria) si prendono con
`node prestazioni.mjs` in `tools/test`, con la GPU vera; i difetti delle vie nei riquadri (vie
sotto il terreno o sospese, dischi sfasati, decorative sovrapposte) con `node difetti.mjs`.

Landmark `.glb` (fase 3, blocco E): i modelli si costruiscono da script, senza aprire Blender. Serve Blender installato
(sul Mac: `brew install --cask blender`); poi in `tools/test`:

```bash
npm run modelli          # rifà i modelli/*.glb (Blender senza interfaccia) e aggiorna le versioni ?v=
node landmark.mjs        # triangoli e colori del .glb contro il procedurale (--scatti: viste affiancate in shots/)
node landmark-viste.mjs --etichetta x   # viste fisse di ponte e Cattedrale (--confronta a,b: foglio prima/dopo)
node profilo-ponte.mjs   # quote del ponte e del terreno per il modello (anche profilo-cattedrale.mjs)
```

Con `?senza-glb` nell'indirizzo il diorama usa solo i monumenti procedurali.

## Stato del progetto

| Fase | Contenuto | Stato |
|---|---|---|
| 1 | Documento di progetto | ✅ |
| 2 | Base: rete stradale, auto, incroci, camera, interfaccia | ✅ |
| 2b | Dati reali: vie e incroci reali, edifici, torrente e cigli, ponte ad archi | ✅ |
| 2c | Vie libere dagli edifici e archi reali; quattro mezzi a scelta; partenza dal ponte; pausa con cambio mezzo, mappa e teletrasporto; camera che scavalca i tetti; dettagli dei monumenti; versione mobile | ✅ |
| 3 | Architettura e fedeltà: Cattedrale e Purgatorio sulle fonti, chiese rupestri scavate, rioni a gradoni con scalinate e abitazioni rupestri, altezze per zona, schede di altre cinque chiese, vetrina sulle arcate | ✅ in revisione |
| 3.4 | Gravina oltre il centro storico: città intera (C), strade per il Bosco e il P.I.P. (F), percorsi a piedi, quote reali del centro storico, camera attorno al mezzo e radio ambient (G), spazio sul telefono (I), centro storico (D), luoghi della città, scuole e chiese (E), il Bosco da vicino (L) e acceleratore su PC; Botromagno, strade, stadio e Fiera (M1); percorsi a piedi, zone pedonali, sottopassi, parchi, Monumento ai Caduti, Cola Cola e suoni del bosco (M2); auto realistiche nello stile e mongolfiera (M3); centro storico vero, Fondovito, ruderi e piani, facciate di chiese e scuole, Casino di Meninni e villette del Liceo Tarantino (N1–N4b); Capotenda a piedi fino al guado, la gola e la vigna di Botromagno (N5) | ⏳ |
| 3-D, 3-E | Materia procedurale (luce, nebbia, grana) e landmark `.glb` Draco con il pilota delle Quattro Fontane | ✅ / in revisione |
| 4 | Rifinitura: luci (4.1), ponte, motori e guida (4.2–4.5), piani delle vie principali, sponda ovest del ponte e suoni del bosco con animali verificati (4.6), prove su telefoni reali, restyling | ⏳ |

## Crediti, licenze e marchi

* **Autore**: Giuseppe Cassano ([github.com/giuseppecassano5bit](https://github.com/giuseppecassano5bit)).

* **Dati cartografici** (`GEO`, in `dati/geo.json` e `dati/zolle/`): © OpenStreetMap contributors, disponibili
  sotto [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/). Sono un
  database derivato e restano sotto ODbL; l'attribuzione è visibile nella pagina.
* **Musica**: i sei brani della radio sono composizioni originali generate dal codice (Web Audio),
  senza campioni né brani di terzi.
* **Rumore dei motori**: generato dal codice (sezione 11e) dai dati dei motori veri, senza
  registrazioni: le registrazioni dei motori sono di terzi e il diorama non carica file audio.
* **Quote del terreno** della città e della campagna (`GEO.dem`), e la discesa dei rioni del centro
  storico (`GEO.rioni`): modello di elevazione
  Copernicus DEM GLO-30, distribuito gratuitamente con la
  [licenza del Copernicus DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM).
  L'attribuzione richiesta dall'art. 6(b) è sempre visibile nella pagina (schermata iniziale,
  mappa della pausa e, in breve, sotto la minimappa):
  "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space
  GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved".
  Come chiede l'art. 6(c): "The organisations in charge of the Copernicus programme by law or
  by delegation do not incur any liability for any use of the Copernicus WorldDEM-30".
* **DTM della Regione Puglia** (analisi nel blocco 5 della fase 4, nel diorama dal blocco 6: `quota0` 352, terreno dentro i fogli,
  canyon in `GEO.canyon` (pareti, gradoni e fondo), Botromagno, testate del ponte, raccordo a Copernicus oltre il bordo nord):
  Modello Digitale del Terreno, griglia ASCII a 8 m, voli 2006–2007, edizione 2008, UTM 33N WGS84 (EPSG:32633), titolare
  Regione Puglia (metadati curati da InnovaPuglia Spa), scaricato dal SIT Puglia (fogli 454131, 454132, 454143 e 454144: i due a nord dal branch `quote-dtm`; per il Bosco 472012, 472013, 472051 e 472054). Licenza
  [Italian Open Data License (IODL 2.0)](https://www.dati.gov.it/content/italian-open-data-license-v20), verificata sulla
  [scheda dei metadati](https://geodati.gov.it/resource/id/r_puglia:85898eba-d4b0-4c3b-a2c7-6ea666522591) l'11/12/2026:
  chiede di citare fonte e titolare e la licenza e di non suggerire un avallo. I file `.asc` non stanno nel repository.
  Attribuzione (blocco 6, testo in `GEO.meta.dtm`): «DTM © Regione Puglia, SIT Puglia, licenza IODL 2.0» nella schermata
  iniziale, nella mappa della pausa e nei crediti; in breve («© Regione Puglia») sotto la minimappa, tolta solo sui telefoni
  in verticale dove la riga andrebbe a capo.
* **Codice**: licenza [MIT](LICENSE), © 2026 Giuseppe Cassano. Vale per il codice (CSS, HTML e
  JavaScript di `index.html` e `src/`, `tools/`); i dati in `GEO` restano sotto le loro licenze (ODbL per
  quelli derivati da OSM, licenza del Copernicus DEM per le quote, IODL 2.0 per il DTM della Regione Puglia), come scritto qui sopra.
* **Modelli 3D dei landmark** (`modelli/*.glb`): modelli originali low-poly di Giuseppe Cassano, costruiti da script in
  Blender (`tools/blender/`), senza estrazioni da Google Earth né modelli di terzi; stessa licenza del codice. Oggi quattro: le
  Quattro Fontane, la struttura del Ponte Acquedotto e la Cattedrale (branch `landmark-2`), il Purgatorio (branch `landmark-3`),
  con le misure e le fonti dei modelli
  procedurali; per il ponte anche la voce [Gravina in Puglia](https://it.wikipedia.org/wiki/Gravina_in_Puglia) di Wikipedia (due
  ordini sovrapposti di arcate, 90 m × 37 m, 5,5 m di larghezza); le quote vengono dal diorama (`tools/test/profilo-ponte.mjs`,
  `profilo-cattedrale.mjs`, `profilo-purgatorio.mjs`).
* **Librerie e caratteri**: [Three.js](https://threejs.org) (MIT) da CDN, con i suoi caricatori glTF e il decoder
  [Draco](https://github.com/google/draco) (Apache 2.0) dallo stesso CDN; Marcellus SC, Barlow e
  Barlow Semi Condensed (SIL Open Font License) da Google Fonts.
* **Fiat** e **Panda**, **Audi** e **RS Q8**, **Ferrari** e **Monza SP2**, **John Deere** (e i
  suoi colori verde e giallo) sono marchi dei rispettivi proprietari. I mezzi del diorama sono
  interpretazioni stilizzate non ufficiali e non riproducono loghi. Prima di un uso commerciale
  o promozionale, verificate i diritti.

## Fonti

Notizie storiche e posizioni dei monumenti da fonti pubbliche, tra cui:

* Motori (rumore, sezione 11e, blocco 4.4): Ferrari Monza SP2, V12 F140 da 6,5 l con potenza massima a 8 500 giri ([Wikipedia](https://en.wikipedia.org/wiki/Ferrari_Monza_SP)) e limitatore a 9 000 ([RM Sotheby's](https://rmsothebys.com/auctions/ad25/lots/r0031-2022-ferrari-monza-sp2/)); Audi RS Q8, V8 4.0 TFSI a 90° con ordine di scoppio 1-3-7-2-6-5-4-8 e 600 CV a 6 000 giri ([Audi MediaCenter](https://audi-mediacenter.com/en/the-new-audi-rs-q8-the-most-sporty-q-12422/engine-12427)); Fiat Panda 1.2 Fire, 4 cilindri da 1 242 cm³, 69 CV a 5 500 giri e coppia a 3 000 ([auto-data.net](https://www.auto-data.net/es/fiat-panda-iii-319-1.2-fire-69hp-18361), [autotijd.be](https://autotijd.be/it/schede-tecniche/fiat/panda/12-69-hp-manual-2134)); John Deere 8R, PowerTech da 9,0 l, 6 cilindri in linea, regime nominale 2 100 giri, due turbo in serie ([Van Wall](https://vanwall.com/shop/agriculture/tractors/row-crop-tractors/john-deere-8r-280-tractor/), [Deere](https://www.deere.com/latin-america/es/tractores/tractores-grandes/8320r-320hp/)). Non verificati, valori tipici: minimo e limitatore di Panda e RS Q8, minimo del trattore, rapporti delle marce. L'ordine di scoppio del V12 non l'ho trovato: scoppi ogni 60° a bancate alterne, come in ogni V12 a scoppi regolari.

* Ponte Acquedotto: [Wikipedia (EN)](https://en.wikipedia.org/wiki/Ponte_Madonna_della_Stella), [GravinaLife](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/il-ponte-acquedotto-settecentesco-orsiniano-della-madonna-della-stella/), [Viaggiamo.it](https://www.viaggiamo.it/ponte-acquedotto-di-gravina-di-puglia-la-storia/)
* Villa Comunale e isola di Piazza Pellicciari (zona-villa): file di alberi, chioschi, fontane e aiuole contati su Google Earth 3D (vista zenitale, giugno 2024); vasi, panchine, palme e scultura di Piazza Pellicciari da Street View (33 Piazza Giuseppe Pellicciari, maggio 2025); chiome potate e marciapiedi da Street View (32 Corso Vittorio Emanuele, ottobre 2025; 57 Viale Orsini, maggio 2025); contorni OSM w327411255 e w468505107; facciate di Viale Orsini (civici 45–57 rifatti l'11/12/2026 da più scatti per panorama: 47 Viale Orsini, 55 Viale Orsini e 57 Viale Orsini, maggio 2025), Corso Vittorio Emanuele, Piazza Pellicciari, Via San Vito Vecchio e scuola del Corso: Street View mag e ott 2025 (indirizzi nelle righe di `PROSPETTI`); torre dell'orologio: foto del committente. Specie degli alberi e fiori delle aiuole: non verificati.
* Cattedrale: [Wikipedia](https://it.wikipedia.org/wiki/Concattedrale_di_Santa_Maria_Assunta_(Gravina_in_Puglia)), [Wikipedia (EN)](https://en.wikipedia.org/wiki/Gravina_Cathedral), [Carta dei Beni Culturali della Regione Puglia](https://www.cartapulia.it/en/esplora-la-carta/-/rcp/ricercaCartapulia_INSTANCE_1yi8w0oVRO9u/dettaglio/5990) (orientamento, facciata tripartita con tre portali e rosone a 24 raggi, campanile sul profilo sud, cappellone), [Museo Capitolare, campanile](https://www.museocapitolaregravina.it/campanile-cattedrale/) (quattro ordini, cipollone del 1698), [Visit Puglia](https://www.visit-puglia.it/at/11/luogosacro/786/it/Cattedrale-di-Santa-Maria-Assunta-Gravina-in-Puglia-(Bari)) (portale sud e secondo rosone attiguo al campanile; blocco D: campanile in fondo a est del fianco sud, contro la Curia, e rosone subito a ovest, verificati su Street View e sulle [foto di Piazza Benedetto XIII](https://commons.wikimedia.org/wiki/File:Piazza_Benedetto_XIII_-_Duomo.jpg) di Wikimedia Commons), [Catalogo generale dei Beni Culturali](https://catalogo.beniculturali.it/detail/ArchitecturalOrLandscapeHeritage/1600180859), [GCatholic](https://gcatholic.org/churches/italy/1312.htm), [GravinaOggi, struttura architettonica](https://www.gravinaoggi.it/_la_struttura_architettonica.html)
* Chiesa del Purgatorio: [FAI, portale](https://fondoambiente.it/luoghi/portale-chiesa-purgatorio) (pilastri a torri sovrapposte sugli orsi, timpano spezzato con gli scheletri, stemma ed epigrafe), [Wikipedia](https://it.wikipedia.org/wiki/Chiesa_di_Santa_Maria_del_Suffragio_(Gravina_in_Puglia)), [GravinaOggi](https://www.gravinaoggi.it/chiesa-ducale-santa-maria-del-suffragio--o-purgatorio-.html), [Wikidata](https://www.wikidata.org/wiki/Q55163985)
* Rioni Piaggio e Fondovico (sulla targa «Fondovito», scelta del committente; il nome viene dal culto di San Vito, [GravinaOggi](https://www.gravinaoggi.it/rione_fondovito.html)): [Stanze Orsini](https://www.stanzeorsini.it/rioni-piaggio-e-fondovico/), [FAI](https://fondoambiente.it/luoghi/rioni-piaggio-e-fondovico?ldc=), [GravinaOggi](https://www.gravinaoggi.it/i-rioni-storici-piaggio-e-fondovito-a-gravina.html) (scalinate di tufo, circa ottanta ambienti scavati)
* Madonna della Stella: [GravinaLife](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/santuario-rupestre-madonna-della-stella/) (esterno imbiancato, campanile a vela in mattoni, corpo basso a una falda), [Museo Capitolare](https://www.museocapitolaregravina.it/madonna-della-stella/), [Il Tacco di Bacco](https://iltaccodibacco.it/puglia/guida/7825/)
* San Michele delle Grotte: [Museo Capitolare](https://www.museocapitolaregravina.it/san-michele-delle-grotte/) (cinque navate e 14 pilastri, il vestibolo di caverne naturali, il Cristo Pantocratore, l'altare con la statua di San Michele nella navata centrale, teschi e ossa in una grotta accanto attribuiti dall'iscrizione ai gravinesi uccisi dai Saraceni nel 999), [Wikipedia](https://it.wikipedia.org/wiki/Chiesa_rupestre_di_San_Michele) (14 pilastri, cinque navate, il Pantocratore, l'incursione del 999), [Showcaves](https://www.showcaves.com/english/it/caves/SanMicheleGravina.html) (in fondo a Calata Grotte San Michele; grotta naturale allargata a portico con grandi pilastri monolitici; scala di tufo che sale; cinque navate e 14 pilastri), [Italy for Movies](https://www.italyformovies.com/location/detail/17491/crypt-of-st-michael-grotta-di-san-michele-gravina-in-puglia) (cinque navate e 14 pilastri, il Pantocratore, l'ossario e il 999, «la prima cattedrale»), [FAI, Rioni Piaggio e Fondovico](https://fondoambiente.it/luoghi/rioni-piaggio-e-fondovico) (la prima cattedrale di Gravina), [Happy Rentals](https://happy.rentals/blog/234-gravina-in-puglia-an-extraordinary-date-with-history) (l'ossario e il 999). Blocco N2, solo come riferimento visivo: terrazza, parapetto curvo coi faretti, cipressi, prato e parete di roccia dalle foto a 360° del 2016 su Google (Sergio Paolilli Treonze) e dalle foto su Wikimedia Commons (`riferimenti/foto_n/elenco-sm.tsv`); il portico che guarda il paese e il campanile della Cattedrale dalla [foto di Tiziana Gagliardi](https://commons.wikimedia.org/wiki/File:Gravina_in_Puglia_-_Rione_Fondovico_-_2023-09-17_20-01-26_001.JPG); il ponticello sul canalone in fondo alla terrazza dal satellite e dalla foto a 360° da drone del 2019 su Google (Marek Szczepanski). Posizioni da OSM: cancello n898359849, terrazza w76152588, «San Michele» n898361350, mura w1512581512
* Hortus (blocco N2, percorso a piedi e scheda nel blocco N5c): spazio verde condiviso e giardino sociale in Via Giacomo Leopardi 5; l'arco col cancello decorato, il pilastro col cartello «hortus» e il cancello piccolo da Street View (ottobre 2025), il giardino a terrazze dal satellite e la panchina panoramica affacciata sul Fondovito e sulla gravina, solo come riferimento visivo. Notizie verificate: stampa locale e rassegna eventi di Gravina in Puglia (progetto di rigenerazione urbana, orto comunitario e valorizzazione del paesaggio rupestre).
* Piani delle case e ruderi del centro storico (blocco N2b): OSM ha `building:levels` su 2 edifici su 578 del centro (Museo Pomarici Santomasi, 3; w411139334, 7) e Overture non ha i piani, quindi i piani sono contati su Street View (Google, solo come riferimento visivo: le sagome restano quelle di OSM e Overture), per via e data della foto, nella tabella `LIVELLI` di `tools/genera_dati.py`: Via Michelangelo Calderoni 4–36 (ottobre 2025) e la foto a 360° «Chiesa Rupestre di San Basilio» (luglio 2022), Via San Giovanni Evangelista 11, 16 e 21, Via Donato Cristiani 8, Via Santa Sofia 19 e 45, Via Fontana la Stella 31, Via Vittorio Veneto 18, Via Giacomo Lupi 24 (2008), Via San Nicola 16, Via Pasquale Cassese 2 e 6, Via Nunzio Ingannamorte 3 e 14, Via Matteotti 3, 15 e 18, Via Angelo Raffaele Corrado 3, 25, 28 e 47, Via Civita 16, Piazza Benedetto XIII 13 e 32, Via Abbrazzo D'Ales 22 e 23 (23: agosto 2012), Via Libertà 9, Viale Orsini 17, Piazza Pellicciari 20 e Via Marconi 21 (aprile–ottobre 2025, salvo dove scritto); dove la cima della facciata esce dall'inquadratura la tabella dice «almeno N». Il DSM Copernicus a 30 m non distingue 2 da 3 piani e non si usa. I 28 ruderi sono i `building=ruins` di OSM (Overpass, 05/10/2026: 17 nel Piaggio, 7 nel Fondovico, 4 altrove); la forma (muri crollati, senza tetto) dalla foto a 360° di San Basilio (luglio 2022); l'altezza dei muri rimasti in piedi non è documentata: scelta di rappresentazione, bassa nel cono di vista dalla ringhiera della Cattedrale verso il ponte (belvedere OSM n3348673132). Dal belvedere la foto a 360° di gennaio 2015 mostra le case del Piaggio sotto la ringhiera, a terrazze con muri di pietra. Santa Lucia: footway OSM w1195336380 («Calata S. Lucia» su Google Maps) e chiesa w411139356 («Ipogeo Santa Lucia» su Google, stessa posizione); gli ultimi dati OSM della zona (w1512581499–502, «Via Santa Lucia» e «Via Piaggio» su Google) sono in Overture ma non entrano nella rete: vie cieche del centro storico.
* San Francesco: [GravinaLife](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/la-monumentale-chiesa-di-san-francesco-nella-sua-evoluzione-storica/), [GravinaOggi, il campanile](https://www.gravinaoggi.it/il_campanile_di_san_francesco.html); posizione e forma del campanile (all'angolo nord della facciata, quattro ordini, cupolina) e facciata col rosone da Street View (Larghetto San Francesco, luglio 2022), solo come riferimento visivo
* Santa Sofia: [GravinaLife](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/gravina-santa-sofia-tomba-di-angela-castriota-skanderbeg/), [Columbia University, Spanish Italy and the Iberian Americas](https://siia.mcah.columbia.edu/object/tomb-angela-castriota-skanderbeg-s-sofia-gravina)
* Santa Cecilia (rettifica blocco 4.7): in Via Santa Cecilia non sorge alcuna chiesa di Santa Cecilia (l'edificio è una normale abitazione residenziale; l'antica chiesa intitolata anche a Santa Cecilia è Santi Nicola e Cecilia in Via San Nicola)
* Santa Teresa: [GravinaOggi, il monastero](https://www.gravinaoggi.it/monastero-di-santa-teresa-a-gravina-in-puglia.html), [GravinaOggi, il SS. Nome di Gesù](https://www.gravinaoggi.it/la_chiesa_del_ss_nome_di_gesu.html) (l'antica parrocchia di San Matteo)
* Chiesa del Gesù: [GravinaOggi](https://www.gravinaoggi.it/la_chiesa_del_ss_nome_di_gesu.html), [Carta dei Beni Culturali della Regione Puglia](https://cartapulia.it/dettaglio?id=127705); facciata bianca con il timpano e tre oculi dalla [foto su Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Chiesa_del_Ges%C3%B9_(Gravina_in_Puglia).jpg). Sant'Agostino: i vasi agli angoli della facciata dalla [foto su Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Gravina_in_Puglia_-_chiesa_di_Sant%27Agostino_-_2026-09-29_18-31-36_001.jpg)
* San Nicola: [Chiese italiane (CEI)](https://chieseitaliane.chiesacattolica.it/chieseitaliane/AccessoEsterno.do?mode=guest&type=auto&code=57156) (Santi Nicola e Cecilia: preesistenze del IX–X secolo, demolizione del 1410, completamento nel Seicento, facciata del 1704), [GravinaLife, confraternita della SS. Annunziata](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/confraternita-della-santissima-annunziata-di-gravina-in-puglia-1555/) (eretta «molto probabilmente nel 1555 nella chiesa di San Nicola»)
* Addolorata e Annunziata: OSM, Overture e Google mettono i due nomi sulla stessa sagoma, in Via Borgo. Il [catalogo dei Beni Culturali](https://catalogo.beniculturali.it/detail/ArchitecturalOrLandscapeHeritage/1600181066) ha l'Addolorata in «Via Borgo Vecchio», [GravinaOggi](https://www.gravinaoggi.it/la_chiesa_sconsacrata_della_ss_annunziata_.html) la SS. Annunziata, sconsacrata, nella «vecchia via Borgo»: nessuna fonte dice che siano la stessa chiesa, quindi resta solo l'etichetta «Addolorata»
* Porta San Michele: [GravinaLife, le antiche porte fortificate](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/le-antiche-porte-fortificate-di-gravina/) (Giuseppe Massari, 6/8/2020: porta San Tommaso, poi Regia, dedicata a San Michele dopo il 1799), [Algramà](https://www.algrama.it/algramanews/riposta-nella-nicchia-la-statua-di-san-michele-del-1799-gravina-fu-salva-dalle-orde-del-cardinale-ruffo/) (29/11/2020: la statua lignea del 1799 torna nella nicchia di Piazza Scacchi il 28/11/2020), [MurgiaTime](https://www.murgiatime.it/murgia/index.php?option=com_content&view=article&id=13901:il-san-michele-della-porta-1799-2020&catid=89:gravina-storia&Itemid=541); in OSM la piazza (w469109640) ha i vecchi nomi «Porta Regia» e «Porta San Tommaso». Nicchia all'angolo del palazzo rosa sull'imbocco di Via Matteotti, colori e balconi da Street View (ottobre 2025), solo come riferimento visivo
* Piazza Scacchi: busto in bronzo di Canio Musacchio, «primo sindacalista meridionale» secondo la sua lapide (letta su Street View), [GravinaLife, 6/5/2023](https://www.gravinalife.it/notizie/imbrattato-il-monumento-a-canio-musacchio/); busto in pietra di Arcangelo Scacchi «nella piazza prospiciente la sua casa natia», [GravinaOggi](https://www.gravinaoggi.it/arcangelo_scacchi_1810-1893.html), date di nascita e morte da [Wikipedia](https://en.wikipedia.org/wiki/Arcangelo_Scacchi). Posizione del busto di Scacchi dal basamento in OSM (w411138256); aiuole, ulivo, sedute e pannelli da Street View
* Quattro Fontane: le due lapidi fotografate su Wikimedia Commons ([Le Quattro Fontane](https://commons.wikimedia.org/wiki/File:Le_Quattro_Fontane_(Gravina_in_Puglia).jpg), [iscrizione del 1927](https://commons.wikimedia.org/wiki/File:Iscrizione_nelle_Quattro_Fontane.jpg)): regnando Ferdinando IV si decise nel MDCCLXXVIIII (1779) di portare l'acqua del Pozzo Pateo in questa fontana, costruita con denaro pubblico (sindaco Giuseppe Palmieri, architetto Gaetano De Tomasio) e restaurata nel MDCCCLVIIII (1859, sindaco Raffaele Pignatelli); il 31/12/1927 arrivò l'acqua del Sele. [Wikipedia](https://it.wikipedia.org/wiki/Gravina_in_Puglia) scrive 1778, la data 1859 di OSM (`start_date`) è quella del restauro: nella scheda c'è la data della lapide. Sagoma da OSM (w411137158)
* Bastione medievale: [Wikipedia](https://it.wikipedia.org/wiki/Gravina_in_Puglia) («ultimo pezzo dell'antica cinta muraria, collega il quartiere di Sant'Andrea al ponte acquedotto»); posizione da OSM (n13159769942)
* Monumento ai Caduti (blocco M2): [Pietre della memoria](https://www.pietredellamemoria.it/pietre/monumento-ai-caduti-della-grande-guerra-gravina-in-puglia-ba/) (gruppo in bronzo di Angelo Galli, fuso nel bronzo dei cannoni austriaci: l'Italia che impugna il vessillo sul cavallo, i soldati nello scatto che precede la carica, un prigioniero con le catene recise ai polsi; basamento di marmo bianco coi nomi dei caduti per anno; incompiuto nel retro perché l'artista non ricevette tutto il dovuto), [Giardini storici della Puglia, Gravina](https://www.giardinidellapuglia.it/i-giardini/bari/gravina-in-puglia/) (realizzato nel 1934 al centro della Villa; dado con tre gradini e lastre di marmo coi nomi; Angelo Galli), [GravinaOggi](https://www.gravinaoggi.it/monumento_ai_caduti_della_grande_guerra_1915-1918.html) (Angelo Galli, 1870–1933, di Viggiù). Posizione e sagoma da OSM w411137249 (Wikidata Q136344179), panchine e fontane della Villa da OSM; forma delle figure stilizzata dalle foto.
* Monumento alla Cola Cola (blocco M2): [Rolling Mamas](https://www.rollingmamas.com/la-cola-cola-di-gravina-in-puglia/) (fischietto bitonale di terracotta, corpo bianco calce con strisce rosse, gialle, verdi e blu; tradizione di metà Ottocento; la famiglia Loglisci; casa museo in Piazza Benedetto XIII 24), [Provincia Mon Amour](https://www.provinciamonamour.it/casa-museo-della-cola-cola/) (la scultura gigantesca in vetroresina all'ingresso della città), [GravinaLife, 12/04/2010](https://www.gravinalife.it/notizie/addio-cola-cola/) (la statua fu realizzata nel 2005). Posizione da OSM w411137509 (`historic=memorial`, Via Bari), confermata da Google Maps («Monumento alla Cola-Cola», solo riferimento visivo). Forma stilizzata dalle foto dei fischietti (Wikimedia Commons, Casa Museo della Cola Cola).
* Sottopassi (blocco M2): gallerie OSM sotto i binari (`tunnel=yes`, `layer=-1`) di Corso Giuseppe di Vittorio e di Via Falcone e Borsellino, il sottopassaggio pedonale della stazione (w1288069909, `level=-1`), i ponti dei binari a Via Spinazzola (OSM w125059307 e w125061479); muri e impalcato da Street View, solo come riferimento visivo.
* Botromagno e Necropoli del Padre Eterno: [Stanze Orsini, 17/08/2016](https://www.stanzeorsini.it/sito-archeologico-botromagno-petra-magna/) (il sito Padre Eterno, ai piedi del colle Petra Magna, si estende per 1 400 m lungo il bordo ovest della gravina, a pochi passi dalla chiesa-grotta affrescata Padre Eterno; tombe scavate nella roccia non prima del VII secolo a.C., sei in serie monumentali in un recinto funerario; il 2/9/1988 una tomba del IV secolo a.C. con 46 pezzi di corredo; buche per i pali delle capanne del IX–VIII secolo a.C.; cisterne, canalizzazioni e fornaci; tracce della cinta muraria della fine del IV secolo a.C.; Sidion, poi Silvium stazione sulla via Appia), [GravinaOggi, il Parco Archeologico di Botromagno](https://www.gravinaoggi.it/il-parco-archeologico-di-botromagno-a-gravina-in-puglia.html) (oltre 400 ettari; sepolture a fossa dalla fine del VII alla fine del IV secolo a.C. nell'area Padre Eterno; fornaci per vasi e laterizi; monete con la leggenda «Sidinon»; il nome di Sidion, centro apulo, sopravvive in Silvium; tombe a semicamera intonacate e dipinte del V secolo a.C.), [Museo Capitolare, complesso rupestre della Madonna della Stella](https://www.museocapitolaregravina.it/madonna-della-stella-traduzioni/complesso-roccioso-di-madonna-della-stella/) (sei grotte sul margine calcareo, «nella zona della necropoli che va sotto il nome di area del Padre Eterno»). Rovine dalle sagome OSM `building=ruins`, area degli scavi da OSM w484764621 (Wikidata Q111644781), punto «Padre Eterno» da OSM n4491972089 (solo l'etichetta: con ogni probabilità è la chiesa-grotta, ma non è verificato). Forme di muri, tombe e buche stilizzate; il Madonna della Stella Resort a un piano col porticato da una foto sferica su Google Maps, solo come riferimento visivo
* Sette Camere: [Wikipedia](https://it.wikipedia.org/wiki/Gravina_in_Puglia) (scavo artificiale in un banco di tufo, presumibilmente negli ultimi secoli dell'Alto Medioevo), [foto su Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Grotte_delle_sette_camere.jpg) (la fila di grotte sulla parete); posizione da OSM (n6365472958). Piazzetta Fondovico: prato in OSM (w385177566), solo l'etichetta (le strisce e i muretti dal blocco N2, vedi sopra)
* Bosco Difesa Grande: [Wikipedia](https://it.wikipedia.org/wiki/Bosco_Difesa_Grande) (6 km a sud della città; sito Natura 2000 IT9120008 di 5 268 ettari, zona speciale di conservazione dal 2015 con il D.M. 10/07/2015; 1 890 ettari di bosco; roverella, cerro e farnetto), [SISEF](https://www.sisef.org/2025/07/04/incendio-e-rinascita-del-bosco-difesa-grande-gravina-in-puglia/) (incendi del 12/08/2017, oltre 1 200 ettari, e del 28/07/2021, 936 ettari), [Overture Maps](https://overturemaps.org) (lunghezza del tracciato reale: 5 397 m)
* Animali del Bosco Difesa Grande (suoni del bosco, blocco 4.6): nella seconda versione, su indicazione del committente che il bosco lo conosce («solo grilli e cicale, ogni tanto qualche gufo o civetta e qualche cinghiale»), si sentono il coro dei grilli, le cicale, il gufo comune ([formulario standard Natura 2000 IT9120008](https://download.mase.gov.it/Natura2000/Trasmissione%20CE_dicembre2023/schede_mappe/Puglia/ZSC_schede/Site_IT9120008.pdf), Regione Puglia, aggiornamento 12/2023; anche [AGESCI Gravina 1, «Il nostro bosco»](https://www.gravina1.it/il-nostro-bosco)), la civetta (non è nelle schede del bosco: c'è nelle borre di rapaci studiate nel [Parco nazionale dell'Alta Murgia](https://serena.atcult.it/index.php/bornh/article/download/9698/10123/35730), e il committente l'ha sentita) e il cinghiale ([Cacciapassione](https://www.cacciapassione.com/en/poaching-Bari-hunted-wild-boars-in-the-woods/): bracconiere sorpreso dal Corpo forestale a caccia di cinghiali nel bosco). Grilli e cicale (insetti) non sono nelle schede: sono comuni ovunque. Niente lupo (è nella lista del Comune riportata da [Wikipedia](https://it.wikipedia.org/wiki/Bosco_Difesa_Grande), ma il committente lo trovava spaventoso) e niente vento. Versi generati dal codice dalle descrizioni dei canti, nessuna registrazione
* Area Quercus (in OSM il parco «Rifugio Bosco Difesa Grande», w477739267; ristorante n11092432410, campi w1195121473/5/6, tribunetta w1195121474, parcheggio «Terra Rossa» w477738793): [GravinaLife, 14/06/2021](https://www.gravinalife.it/notizie/area-ristoro-marcuccio-assegnata-nuova-gestione/) (l'area ristoro «Marcuccio» a una nuova gestione, con due campi da calcetto, uno da tennis e l'area pic-nic), [GravinaLife, 29/06/2024](https://www.gravinalife.it/notizie/quercus-una-nuova-era-di-sport-divertimento-e-gastronomia/) (struttura rinnovata: campi da calcio e tennis, zona giochi, ristorante e pizzeria, escursioni nel bosco e gite a cavallo), [GravinaLife, 13/06/2026](https://www.gravinalife.it/notizie/presentazione-football-camp-2026-e-inaugurazione-quercus) (i «campetti dell'area Quercus»). In OSM i tre campi sono segnati da tennis: dal satellite il centrale (w1195121475) è quello da tennis, gli altri due da calcetto come dice GravinaLife. Tavoli: posizione indicativa dal satellite, solo come riferimento visivo; maneggio e giochi tolti nel blocco M1 (il committente: non ci sono)
* Vivaio forestale e Centro visite «San Nicola la Macchia»: [Il Tacco di Bacco](https://iltaccodibacco.it/gravina-in-puglia/centro-visite-bosco-difesa-grande) (nel cuore del SIC Bosco Difesa Grande, indirizzo «Vivaio Forestale», attività educative, didattiche e divulgative per scuole, famiglie e turisti). Su Google Maps risulta «chiuso temporaneamente»: la scheda non dice che sia aperto. Edifici (w411142982, w411144227, w411147963) e vasche (w411138897, w411139081) da OSM; la vasca grande w411138854 resta fuori dalla zolla
* Base Scout «Base Scout Gravina 1»: edificio OSM w411148672, solo l'etichetta. Area pic-nic e scritta «SIC DIFESA GRANDE»: non sono in OSM; posizione indicata dal committente, forme (staccionate, scaletta, vialetti, tavoli, alberi, lampione, lettere bianche con la foglia) da Street View (giugno 2022), solo come riferimento visivo
* Sentieri dell'area Quercus: OSM `highway=path` w647001042, w647001043, w647001044, w647001046, w647001047, w759847416, w773874702, con la via di servizio w647001048; bosco dai poligoni OSM «Bosco Difesa Grande» (w330074271) e «Bosco di Gravina» (w330074290); zone di alberi bruciati dal satellite
* Scuole (blocco E, 4.10, 4.12): posizioni e nomi da OSM (w411138848, w411138849, r6148449, w1384764963, n12091003369, n12039009818, n12039071161, edificio «Edificio Scolastico S.G. Bosco») e Overture Maps (licei G. Tarantino, Benedetto XIII, Don Saverio Valerio, Tommaso Fiore, Savio-Fiore, Soranno, Santomasi), più la Scacchi (OSM w411139563, blocco 4.10) e la primaria San Giovanni Bosco (Corso Vittorio Emanuele 32/34, codice BAEE88101E, Ministero dell'Istruzione e IC San Giovanni Bosco; corpo unico rosa salmone senza balconi, lesene e cornicione chiari, portale di pietra coi gradini, muretto con la ringhiera e filare di alberi potati da Street View ottobre 2025, «34 Corso Vittorio Emanuele», solo come riferimento visivo; il portale ha posizione indicativa; ripristinata nel blocco 4.12); l'edificio è la sagoma reale che contiene il punto. Solo le etichette. Chiese della città senza nome in OSM (Gesù Buon Pastore, SS. Crocifisso e San Sebastiano, Madonna delle Grazie, Santi Pietro e Paolo): nome da OSM o Overture, solo l'etichetta; portale e croce generici, campanili non verificati e quindi non disegnati
* Cave a sud (coda 04): pareti e suoli dalla CTR 1:5.000 (volo 2006) e dal DTM 8 m della Regione Puglia; Via Alessandro Manzoni (OSM w307087142) e Contrada Cozzarolo (OSM w682777056, nome di Google Maps) e i loro bordi (muro di tufo, muretto con la rete, guardrail, torretta) da Street View di ottobre 2025 e satellite di Google, solo come riferimento visivo. Contorno del piazzale a est, estremi e altezze indicativi.
* Periferia a mano, primo lotto (blocco 11, Via Alessandro Manzoni e le cave): vegetazione letta dal satellite di Google (19z) e case, muri e recinzioni da Street View (ott 2025) nel Chrome vero, solo come riferimento visivo (posizioni da OSM/Overture e dai dati). Panorami nelle righe di `LIVELLI` (`tools/genera_dati.py`) e di `dati/prospetti.json`.
* Periferia a mano, secondo lotto (blocco 11, fra la SP53, Via Fosse Ardeatine, Via XXX e Via Guido D'Orso): satellite di Google (19z) e Street View (apr e ott 2025; mag 2025 in Via D'Orso) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, terzo lotto (blocco 11, Contrada Cozzarolo e il lato ovest delle cave): satellite di Google (18z) e Street View di ottobre 2025 nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, quarto lotto (blocco 11, SP243 lungo le cave e il muro del cimitero): satellite di Google (19z) e Street View di ottobre 2025 nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, quinto lotto (blocco 11, Viale Cimitero e Via Carrara): satellite di Google (19z) e Street View (apr 2025; Via Carrara mag 2022) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, sesto lotto (blocco 11, Via Loreto e Via Goito, con uno sguardo a Via Mentana e Via Lecce): satellite di Google (19z) e Street View (mag e ott 2025; giu 2022) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, settimo lotto (blocco 11, Via Rodi, II Parallela Curtatone, Contrada Salsa): satellite di Google (18z e 19z) e Street View (mag 2025; la siepe di fichi d'India dic 2011) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, ottavo lotto (blocco 11, Via Grazia Deledda, Via Vittorio Bachelet, Contrada Salsa, Via Argentario): satellite di Google (18z e 19z) e Street View (mag e ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, nono lotto (blocco 11, Via Giovanni Bovio, Via Torquato Tasso, i terrazzamenti verso i Pigni): satellite di Google (18z e 19z) e Street View (mag 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, decimo lotto (blocco 11, strada vicinale dei Pigni, Via Creta, Via Ettore Fieramosca): satellite di Google (19z) e Street View (mag e ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, undicesimo lotto (blocco 11, fine della vicinale dei Pigni, Via Fosse Ardeatine, SP53): satellite di Google (18z e 19z) e Street View (apr e ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, dodicesimo lotto (blocco 11, SP201/Via Guardialto, Via Montale, carrareccia della masseria): satellite di Google (18z) e Street View (mag e ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, tredicesimo lotto (blocco 11, Via Guardialto Piccolo, Via Montegrappa, Via Cosenza, Via Ragusa): satellite di Google (18z) e Street View (mag e ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, quattordicesimo lotto (blocco 11, Via Palermo, Via Don Luigi Sturzo, Via Ragusa, colle dell'Acquedotto): satellite di Google (18z e 19z) e Street View (mag e ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, quindicesimo lotto (blocco 11, Via Bari verso est): satellite di Google (18z) e Street View (ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, sedicesimo lotto (blocco 11, Via Galilei e Via Tiziano): satellite di Google (18z) e Street View (ott 2025) nel Chrome vero, solo come riferimento visivo.
* Periferia a mano, diciassettesimo lotto (blocco 11, Via Falcone e Borsellino, scuola Soranno): solo satellite di Google (18z), come riferimento visivo.
* Vie del nono lotto (blocco 10, settimo giro: Via V. Ragni, E. Guida, Indipendenza, Padova, Pisa, Fazzatoia, Lecce, Solferino, Livorno, Pompei, Mameli, Pola, D'Annunzio, F. Filzi, Pupilli, Arezzo, A. Sciesa): panorami di Street View nel Chrome vero (mag e ott 2025), punti in `docs/vie_4_12.csv`. Alberelli, pali e lampade sospese con posizioni e passi indicativi.
* Vie dell'ottavo lotto (blocco 10, sesto giro: Via Ponticelli, Paranza Vigilanza, Aquila, Loreto, G. Panni, N. Sauro, C. Battisti, Primo Maggio, Orti, G. Lupi, G. Lopriore, Quattro Novembre, Matera, Trento, Lucca): panorami di Street View nel Chrome vero (mag e ott 2025; alcuni del 2008, 2012 e 2022), punti in `docs/vie_4_12.csv`. Cipressi, alberelli, lanterne e lampade sospese con posizioni e passi indicativi.
* Vie del settimo lotto (blocco 10, quinto giro: Via Genova, Via Milano, Via San Domenico, Via A. Punzi, Via Casale, Via G. Bruno, Via Cardinale Fini, Via A. Moles, Via F. Baracca, Via Alchimia): panorami di Street View nel Chrome vero (mag e ott 2025), punti in `docs/vie_4_12.csv`. Alberi, pali e lampade sospese con posizioni e passi indicativi.
* Vie del sesto lotto (blocco 10, quarto giro: Via Novella, Via Trieste, Via L. Maiorana, Via M. Lettieri, Via L. Cadorna, Via A. Diaz, Via Fornaci, Via S. Sebastiano, Piazza Cavour): panorami di Street View nel Chrome vero (apr, mag e ott 2025; qualche punto del 2008, 2012 e 2019), punti in `docs/vie_4_12.csv`. Alberi, pali, lampade sospese e una panchina con posizioni e passi indicativi.
* Vie del quinto lotto (blocco 10, terzo giro: Corso C. Musacchio, Via A. De Gasperi, Viale R. Margherita, Via Tripoli, Via Bari, Via Falcone e Borsellino, Via Pozzo Pateo, Via Spinazzola, Via Goito, Viale Cimitero): panorami di Street View nel Chrome vero (ott, mag e apr 2025; un punto di Via Bari lug 2019), punti in `docs/vie_4_12.csv`. Alberi, pali e lampade sospese con posizioni e passi indicativi, da un panorama ogni 150-300 m circa.
* Vie del quarto lotto (blocco 10, secondo giro: Via Cassese, Via S. Fighera, Via Scale Lunghe, Via G. Lopez, Via del Seminario Vecchio, Via L. Orsini, Via Santa Cecilia, Via A. Meucci, Larghetto San Francesco, Via Civita, più un altro tratto di Via F. Meninni): panorami di Street View nel Chrome vero, punti e date in `docs/vie_4_12.csv`. Lanterne a muro, paletti di Via Cassese e una lampada sospesa di Via Meninni, con passi indicativi; diversi panorami sono del 2012 o del 2022.
* Vie del terzo lotto (blocco 10 della coda: Via Fontana la Stella, Via F. Meninni, Via Santa Sofia, Via M. Calderoni, Via Casalnuovo, Via Borgo, Via D. Cristiani, Via San Nicola, Via D'Ales, Via N. Ingannamorte): panorami di Street View nel Chrome vero, punti e date in `docs/vie_4_12.csv`. Alberi e lampioni a pastorale di Via Fontana la Stella (ott 2025), lampade sospese di Via F. Meninni, lanterne a muro e paletti di Via Calderoni: passi letti dalle foto, quindi indicativi; per Via Casalnuovo e Via Ingannamorte i panorami sono del 2012.
* Vie del secondo lotto (blocco 4.14: metà nord di Corso G. di Vittorio, Via G. Garibaldi, Via Vittorio Veneto, Via Museo, Piazza G. Pellicciari, Via F. Meninni, Via San Vito Vecchio, Via Firenze, Via Ventiquattro Maggio, Via XX Settembre): stesso metodo del primo lotto, panorami di Street View nel Chrome vero guardati nelle due direzioni (ott e mag 2025; per due punti di Via Museo giu 2022, per il capo sud di Via XXIV Maggio lug 2017), punti e date in `docs/vie_4_12.csv`. Le lampade sospese a cavo e i lampioni di Piazza Pellicciari hanno il passo letto dalle foto, quindi indicativo.
* Vie del primo lotto (blocco 4.13): alberi, lampioni, panchine, vasi, colori e piani solo da ciò che si è visto in panorami di Street View nel Chrome vero, come riferimento visivo (posizioni dalla geometria OSM): per ogni via, punti e date stanno nella colonna `fonte_street_view` di `docs/vie_4_12.csv`. I passi di alberi e lampioni sono letti dalle foto, quindi indicativi; quelli dei pali di Via Giardini e di Corso G. di Vittorio non sono misurati. Di Corso G. di Vittorio è vista solo la metà sud. Il rilievo `docs/vie_4_12.csv` non è una fonte nelle righe senza panorama citato, che restano `non verificato`.
* Capotenda (blocco N5): [SiViaggia, il Sentiero dell'Acqua e della Pietra](https://siviaggia.it/cammini/gravina-di-puglia-sentiero-acqua-e-pietra/234368/) e [MeteoWeb, 06/11/2018](https://www.meteoweb.eu/2018/11/gravina-acqua-e-della-pietra/1177580/) (area naturalistica tra laghi, laghetti e il torrente; antiche cave ipogee di salnitro, cavato col piccone e raffinato a Napoli, poi varchi allargati dai pastori per le mucche della transumanza; il «Parco Naturalistico di Capotenda, in Via Madonna della Stella» è la partenza del cammino geopoetico presentato nel novembre 2018, ideato da Ezio Spano, guida ambientale AIGAE, col Comune, cammino di Davide Sapienza; l'area del Padre Eterno con la necropoli del VII secolo a.C., la chiesa rupestre e le tombe di due guerrieri tra la fine del V e l'inizio del IV secolo a.C.; arrivo al Ponte Acquedotto). L'accampamento di Silla sul colle è una tradizione: non è nella scheda. Sentieri e carrarecce OSM w682777027–29, w682777031, w578916724–28; guado w578916734–35 e primi 9 m di w578916733; punto «Padre Eterno» n4491972089 (la bocca di grotta nella parete), rovina n13243527101, belvedere «Patre Eterno» n4492020496. La gola stretta tra rocce chiare, le pozze in catena e il laghetto con le canne, la bancata con le bocche delle cave, le grate di ferro e la passerella di legno col corrimano: foto di utenti su Google Maps (2020–2022) e satellite a zoom 20 (la passerella è il sentiero OSM a zig-zag), solo come riferimento visivo; le cave non sono in OSM e i laghetti e i muretti a secco hanno posizioni indicative. La gola è incisa nel terreno: il DSM Copernicus a 30 m la smussa in una valle larga 250 m.
* Vigna di Botromagno (blocco N5): indicazione del committente (03/10/2026); contorno dalle vie OSM (Via Madonna della Stella, carrarecce w578916725–26), dal bordo della zolla e da dove finiscono i filari sul satellite (zoom 20: filari nord-sud a spalliera, ogni 2,4 m; nel diorama 2,5 m).
* Uliveti a filari (blocco N5b, approvati dal committente il 14/10/2026): il n. 3 è l'uliveto OSM w1152762647; gli altri hanno contorni indicativi letti sul satellite di Google (zoom 17–19, solo come riferimento visivo, settembre–ottobre 2026): a est del muro di cinta del Casino di Meninni (indicazione del committente), Contrada Salsa attorno al Casino Scacchi, Terrasanta, accanto al Castello Svevo, Contrada Cozzarolo, e tra Contrada Botromagno e Via Madonna della Stella (indicazione del committente del 14/10/2026: lì stanno gli ulivi che prima il diorama metteva nel prato tra Via Madonna della Stella e la gravina, che sul satellite è senza alberi). Direzione dei filari dal satellite, ulivi ogni 7 m.
* Casino Scacchi (blocco N5b): rudere OSM w411138777 e cappella w411137455 (`building=ruins`); nome dal luogo di Google «Vecchia Domus Storica (Casino Scacchi)». Forme dalle foto di utenti su Google Maps (aprile 2026): due piani senza tetto, cima crollata, portale ad arco con la cornice, finestre del piano terra murate, corpo basso con la porta; cappella con la vela e l'edera, mandorli attorno. Dove guarda la facciata col portale le foto non lo dicono: nel diorama a sud-est (scelta). Terrazzamenti, alberi e macchia del fossato indicativi dal satellite. Nessuna fonte verificabile sulla storia: solo l'etichetta, senza scheda.
* Sportland (blocco N5b): centro sportivo OSM w1158532121 coi campi w1158532124–27 (calcetto e tennis), palestra coperta w411145026, pizzeria (n10774062425) nell'edificio w411139162; piani, tettoie, cancello con l'arco e piazzale da Street View (ottobre 2025) e dal satellite. Per scelta del committente nessuna scritta, insegna o cartellone e nessuna etichetta.
* Roccia della gravina (blocco N5b, richiesta del committente): le sponde tra i due cigli e le pareti sono calcare grigio-bianco con chiazze di macchia, come sul satellite di Google (sotto lo stadio e lungo il torrente).
* Casino di Meninni: [FAI, I Luoghi del Cuore](https://fondoambiente.it/luoghi/casino-dei-meninni) (palazzo storico che dalla collina del Guardialto sovrasta la città, giardino con altissimi pini d'Aleppo, cappella di famiglia tra i cipressi, luogo fatiscente; nei Luoghi del Cuore dal 2012 al 2022), [GravinaLife, 11/02/2026](https://www.gravinalife.it/notizie/casino-di-meninni-interrogazione-del-consigliere-conca) (fabbricati storici abbandonati). Edificio su Via Guardialto indicato dal committente (sagoma OSM, [1572, −536]). Case rosa tra Via Guardialto e Via Guardialto Piccolo: indicazione del committente, solo l'etichetta Blocco N4: il rudere com'è, senza tetto, con le finestre vuote, le lesene, il cornicione, le torrette tonde con la cupoletta agli angoli e un corpo più alto al centro (Street View di ottobre 2025 dalla SP201, solo riferimento visivo), le stanze scoperchiate e i muretti a L sul retro (satellite); «tanto fatiscente quanto mistico» (FAI). Sagome OSM: Casino w411138340, corpi bassi abbandonati w411137117 e w411137478 (senza tetto sul satellite). Muro di cinta di conci bianchi a gradoni coi blocchi mancanti, cancello, spiazzo di terra battuta e pini: Street View di ottobre 2025 (posizioni indicative); lo sterrato d'ingresso e il giardino a piedi non sono in OSM (eccezione in CLAUDE.md). La cappella di famiglia «ben nascosta» (FAI) non si vede in nessuna foto: forma semplice e posto proposto col piano; l'albero secco e la radura dal satellite.
* Villette del Liceo Tarantino (blocco N4b, richiesta del committente: «tutto il triangolo formato da Via Quasimodo, Via Montale e Via Carlo Betocchi»): i vertici del triangolo sono sulle vie OSM Via Eugenio Montale (w107709045), Via Salvatore Quasimodo (w1384775301) e Via Carlo Bertocchi (w1384781475). **In OSM il nome ha un refuso**: il poeta è Carlo Betocchi, ma nel diorama resta il nome dei dati («Via Carlo Bertocchi»). Le 16 sagome con il centro nel triangolo (OSM w411141192, w411147880, w411148086, w411149180, w411146000, w411148126, w411142787, w411148772, w411142683, w411149050, w411148556, w411144730, w411149110, w411140288, w411146069, w411148728; le tettoie w411145006, w411143738, w411142223 restano tettoie) hanno i livelli contati su Street View (Google, solo come riferimento visivo), nella tabella `LIVELLI` di `tools/genera_dati.py`, contati sul lato più alto della sagoma: Via Eugenio Montale 1–42 e «56 Via Tripoli» (ottobre 2025), Via A. Palazzeschi 14–22, Piazza della Solidarietà, Via Vincenzo Cardarelli 7 e 18, Via C. Rebora 12, Via Umberto Saba 11, Piazza Domenico Digiesi 17, Piazza Concordia 13, Via Cesare Pavese 2, Via Giuseppe Ungaretti 1–6 (maggio 2025), Via Gozzano 5–21 e Via Salvatore Quasimodo 8–46 (maggio e ottobre 2025): da 3 a 5 livelli (prima il diorama ne metteva da 2 a 6). Tetti in coppi (sotto Piazza Digiesi, su Via Montale a ovest di Via Saba, al centro della sagoma tra Via Quasimodo e Via Pavese, sul capo sud-ovest della fila di Via Rebora), pannelli solari (Via Montale verso Via Saba, Via Cardarelli, Via Ungaretti) e la larghezza delle villette a schiera (8 m su Via Palazzeschi, 6 m sotto Piazza Digiesi) dal satellite di Google visto il 14/10/2026, solo come riferimento visivo (tabella `VILLETTE`). Intonaci, persiane e tapparelle, balconi con le ringhiere di ferro, verdi, bianche, di vetro o in muratura, cancelli tra i pilastri e muretti con la ringhiera come si vedono su Street View, distribuiti dal diorama unità per unità (non copiati casa per casa). Le quattro piazzette sono le aree OSM `leisure=park` Piazza Concordia (w831718825), della Solidarietà (w831718823), Domenico Digiesi (w831718822) e Cooperazione (w831718824); cedri, pini e siepi da Street View («5 Via Carlo Betocchi», ottobre 2025).
* Fiera di San Giorgio: [Stanze Orsini](https://www.stanzeorsini.it/la-fiera-san-giorgio-gravina-puglia/) (esisteva già prima del 1294, quando Carlo d'Angiò la ripristinò, secondo un documento del Registro Angioino; ad aprile, per San Giorgio; in origine sui terreni della chiesa di San Giorgio dei Cavalieri di Malta, oggi nel Parco Fiere dell'ex linificio in via Spinazzola); area da OSM «Zona Fiera San Giorgio» (w478401751), cancello OSM n8763525337, padiglioni OSM (Padiglione Tobia Granieri w411148871, w411147010, w411147074, w411147873); recinzione (muretto con la rete), botteghino e portoni da Street View (aprile 2025), solo come riferimento visivo
* Stadio Stefano Vicino: [Wikipedia, FBC Gravina](https://it.wikipedia.org/wiki/FBC_Gravina) (via Fazzatoia, circa 4 000 posti, intitolato nel 2015 a Stefano Vicino, erba sintetica dal 2015, lavori 2024–2025 con la copertura della tribuna ovest); campo, gradinate, torri faro e muro di cinta dalle sagome OSM (stadio w478401752, campo w927885291, tribune w411149113 e w411146463) e dal satellite, solo come riferimento visivo
* Stazione FAL: [Wikipedia](https://it.wikipedia.org/wiki/Stazione_di_Gravina_in_Puglia_(FAL)) (aperta nel 1915, linea Bari–Altamura–Potenza delle Ferrovie Appulo Lucane, interscambio con la stazione RFI)
* Zona artigianale P.I.P.: solo l'etichetta (nessuna scheda)
* Centro storico vero (blocco N1). **Salite e discese**: quote Copernicus (sopra). **Strade**: la superficie
  di ogni via da OSM (`surface`: `sett` e `paving_stones` lastre, `asphalt` asfalto, `unhewn_cobblestone`
  ciottoli), letta con l'Overpass API (`tools/.cache/superfici.json`); Piazza Benedetto XIII dalla sagoma OSM
  dell'area pedonale (w385146363), il disegno a rombi dal satellite e da Street View (ottobre 2025). **Facciate**
  (zoccolo, portoni con la cornice, balconi su mensole con la ringhiera e i vasi, pluviali): da Street View in
  Via Abbrazzo D'Ales, Via San Giovanni Evangelista, Via Vittorio Veneto, Via Donato Cristiani (2025) e vicino a
  Piazza della Repubblica (maggio 2025), solo come riferimento visivo; balconi, porte e vasi sono distribuiti dal
  codice, non uno per uno. **Fontanine** dell'Acquedotto Pugliese nei sei punti OSM `amenity=drinking_water`
  (n3724586269, n9679370615, n11094034285, n11094147078, n11187757150, n11999538354), forma dalla
  [foto su Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Drinking_fountain_in_Calata_Grotte_San_Michele,_Gravina_in_Puglia,_Italia_Apr_19,_2025_04-49-56_PM.jpg)
  in Calata Grotte San Michele e da Street View in Piazza della Repubblica: lo stesso modello in tutti e sei.
  **Belvedere «la porticina»** del Piaggio: tre panchine di marmo senza schienale e un paletto di pietra da OSM
  (n11094118739–42), la ringhiera sui pilastri da una foto sferica del luglio 2017. **Statua di Benedetto XIII**:
  sagoma OSM w411137523 (Wikidata Q136345080), piedistallo, gradini e recinto di catene da Street View (ottobre
  2025), figura stilizzata. **Alberelli davanti alla Cattedrale**: indicazione del committente, aiuola e cinque
  alberi potati dal satellite e da Street View (ottobre 2025), col lampione a palo. **Piazza della Repubblica**:
  aiuola rialzata con due ulivi, cubi di pietra, fioriere tonde e lampione a due bracci da Street View (maggio
  2025); l'aiuola non è in OSM, la posizione viene dal satellite; fioriere grigie lungo Via Libertà. **Via
  Fontana la Stella**: tre alberi sul lato nord verso il ponte (Street View, ottobre 2025). **Via Vittorio
  Veneto**: lampioni a palo neri e paletti di pietra agli incroci (Street View, ottobre 2025). In OSM nel centro
  storico non ci sono alberi né lampioni: ci sono solo quelli visti
* Facciate delle chiese (blocco N3, tabella `FACCIATE` in `src/details/chiese.js`), solo come riferimento visivo: posizioni e sagome
  restano quelle di OSM e Overture, ogni elemento si vede in una foto, nessuna scritta coi nomi. **Santa Sofia**: foto su
  Wikimedia Commons di [Lucrezia Gennaro](https://commons.wikimedia.org/wiki/File:Santa_Sofia_1.jpg) e
  [Asia](https://commons.wikimedia.org/wiki/File:Chiesa_di_Santa_Sofia_(Gravina_in_Puglia).jpg) (CC BY-SA 4.0) e Street View
  (aprile 2025, «25 Via Santa Sofia»: la facciata guarda Via Santa Sofia, verso nord-ovest). **Santa Teresa**: Street View
  (ottobre 2025, «28 Via Vittorio Veneto»). **San Nicola**: Street View (ottobre 2025, «17 Via Pasquale Cassese») e una foto
  di un utente su Google Maps (luglio 2025); la navata è l'area OSM del luogo di culto w385174930, che la pipeline unisce
  alla sagoma w411139790 (`CHIESE_AREE`). **Addolorata** (per Google «Chiesa dell'Annunziata», stessa sagoma OSM
  w411138843, che la pipeline fa chiesa con `CHIESE_OSM`): due foto di utenti su Google Maps (agosto 2018 e agosto 2022).
  **Santa Lucia**: la cappella imbiancata davanti alla roccia nella [foto di Arditogi](https://commons.wikimedia.org/wiki/File:Chiesa_di_Santa_Lucia,_Gravina_in_Puglia,_Puglia.jpg)
  (CC BY-SA 3.0); le due nicchie della [foto di Giusysysy](https://commons.wikimedia.org/wiki/File:Gravina_in_Puglia_-_Chiesa_di_Santa_Lucia_-_esterno.JPG)
  (CC BY-SA 4.0) sono nella parete di roccia dietro, non la fronte. **Madonna delle Grazie**: [foto di Davidebuono su
  Commons](https://commons.wikimedia.org/wiki/File:Facciata_Madonna_delle_Grazie.jpg) (CC BY-SA 4.0) e Street View (maggio 2025,
  «32 Via Madonna della Grazia»); la chiesa è OSM w411139821 (satellite): il punto di Overture «Santuario Parrocchia Madonna
  delle Grazie» cadeva sull'edificio r6148494. Da Street View anche **Gesù Buon Pastore** (ottobre 2025, «83 Via Guardialto»),
  **Santi Pietro e Paolo** (aprile 2025, Via Falcone e Borsellino; il tetto a otto falde dal satellite; il nome era su una
  pensilina, w411146608), **Spirito Santo** (ottobre 2025, «20 Via Tiziano» e Via Bari; la vela, alta verso nord-ovest, anche
  dall'ombra sul satellite), **Mater Ecclesiae e San Matteo** (ottobre 2025, «15 Via Ciro Menotti»), **SS. Crocifisso e San
  Sebastiano** (ottobre 2025, «148 Via S. Sebastiano»). **San Domenico**: una foto di un utente su Google Maps (ottobre 2024)
  e il satellite (la chiesa è il corpo a sud del chiostro, la facciata su Piazza Cavour). Campanili solo dove si vedono.
* Scuole (blocco N3, tabella `SCUOLE` in `src/details/scuole.js`), da Street View: Liceo scientifico Tarantino (maggio 2022), ITT
  Bachelet · IPSIA Galilei (aprile 2025, le due scale antincendio), Montemurro (maggio 2025, «56 Via Tripoli»), Don Saverio
  Valerio (ottobre 2025, «23 Via Sandro Pertini»), Ingannamorte (maggio 2025, «5 Via Carlo Rosselli»), Savio-Fiore (ottobre
  2025, «16 Via Fratelli Cervi»), Benedetto XIII (maggio 2025, «9 Via Libertà»), San Giovanni Bosco (maggio 2025, «14 Via
  Giuseppe Lopriore», intonaco rosa), Soranno (ottobre 2025, da lontano). Il Liceo linguistico («16 Via Goffredo Mameli»,
  maggio 2022) e S. G. Bosco 2 («16 Via Guardialto», ottobre 2025) su Street View sono palazzi di abitazioni, come
  l'Arcobaleno: solo l'etichetta. Padre Pio, Giovanni Paolo II e Tommaso Fiore: nessuna foto utile (siepi,
  cassonetti, altri palazzi), restano con le regole comuni.
* Cinema, teatri e luoghi della cultura (blocco N7 e 4.7, in `Details.luoghiCultura` e schede in `LANDMARKS`):
  **Cinema Teatro Mastrogiacomo** (Piazza Arcangelo Scacchi 23, blocco 4.10, `Details.mastrogiacomo`): storia da [GravinaLife, «Il Mastrogiacomo nei ricordi di famiglia»](https://www.gravinalife.it/rubriche/passeggiando-con-la-storia-1/il-mastrogiacomo-nei-ricordi-di-famiglia/) (Giuseppe Massari, 7/12/2023, dal testo di Lorenzo Pietropaolo: il cavaliere Michele Mastrogiacomo, lavori dal 1923 su progetto dell'ingegnere Francesco De Martino, inaugurazione nel 1927, tufo fuori e legno dentro, stile liberty; l'ordinanza del 1939 sulle strutture di legno, la ricostruzione in cemento armato e la riapertura nel 1941 con sei palchi laterali; ammodernamenti nel 1975, chiusura nel 1995). L'acquisto del Comune «nel 2024» della scheda precedente non è verificato: tolto. Facciata dalla foto del committente e da Street View (ottobre 2025, «23 Piazza Arcangelo Scacchi» e «15 Piazza Arcangelo Scacchi»): è larga circa 11 m sul tratto nord del lato dell'isolato verso la piazza, accanto alla gelateria; lesena chiara scanalata, due tondi con le barre, cornice rialzata con le feritoie quadrate, finestra a nastro con oblò e losanghe, pensilina coi fari, piano terra con due porte a sopraluce, due specchiature murate e l'ingresso nel portale di pietra grigia.
  **Cinema Teatro Centrone** (Via Alcide De Gasperi 14, lato ovest, blocco 4.10, `Details.centrone`): storia da [BariInedita, «Gravina, la storia dell'abbandonato Centrone»](https://www.barinedita.it/bari-report-notizie/n4179-gravina-la-storia-dell-abbandonato-centrone--il-piu-grande-cinema-teatro-del-barese) (Leonardo Centrone di Grumo Appula, ex operaio diventato titolare di cave di tufo; impresa edile Girolamo Candido; inaugurazione il 6 gennaio 1947; facciata tardo-liberty color ocra, simmetrica e tripartita, coi due volumi laterali sporgenti, la loggia balaustrata su due colonne doriche e in alto l'apertura a vetri polilobata nella cornice di pietra; 2.000 posti, il più grande cinema-teatro del barese; sul palco tra gli altri Domenico Modugno, Francesco De Gregori, Riccardo Cocciante e i New Trolls; chiuso nel 1990) e [Algramà](https://www.algrama.it/rubriche/gravina-chi-sei/giancarlo-liuzzi-gravina-e-la-storia-dellabbandonato-centrone-il-piu-grande-cinema-teatro-del-barese/). La scheda precedente lo metteva sull'angolo con Via Milano, dall'altra parte della strada; il «tufo locale» e il «rosone» non erano verificati. Forma da Street View (ottobre 2025, «9», «14» e «20 Via Alcide De Gasperi», da nord, da sud e da sotto la loggia, e dalla foto del committente): torri poligonali agli angoli (Via XX Settembre e la via a sud), corpo centrale con la loggia, sala lunga col tetto a capanna color ruggine (satellite, solo come riferimento visivo); la sagoma resta quella di OSM, che ha già i due corpi laterali sporgenti.
  **Teatro Vida** (Via Giardini 57, blocco 4.10, `Details.teatroVida`): indirizzo dal committente (Google Maps), [Overture Maps](https://overturemaps.org) lo dà in Via Giardini 72 a pochi metri; ingresso, insegne, tenda bianca, aiuola con la palma, bacheca e vasi da Street View («57 Via Giardini», ottobre 2025) e dalla foto del committente. Nella scheda solo quello che dice l'insegna («teatro e formazione»): il resto della scheda precedente (Corso Aldo Moro, rassegne e laboratori) non era verificato.
  **Fondazione Museo Pomarici Santomasi** (Via Museo 20; blocco 4.11): storia da [cultura.gov.it](https://cultura.gov.it/luogo/museo-della-fondazione-ettore-pomarici-santomasi) (palazzo del Seicento; nel 1917, alla morte dell'ultimo discendente Ettore Pomarici Santomasi, palazzo e azienda agricola lasciati al Comune; la fondazione nel 1920 per disposizione testamentaria, con museo e biblioteca) e dal [FAI](https://fondoambiente.it/luoghi/fondazione-ettore-pomarici-santomasi) (collezioni di armi, dipinti, ceramiche, monete e reperti archeologici; al piano terra la cripta bizantina di San Vito Vecchio ricostruita, affreschi della fine del Duecento). Gli «affreschi dell'XI secolo» e la «demolizione della chiesetta» della scheda precedente non erano verificati: tolti. Portale da Street View (ottobre 2025, «20 Via Museo»): arco liscio con le lesene e la chiave, portone chiodato, balcone con la ringhiera; il «bugnato» e lo «stemma dorato» non ci sono, e il portale ora sta sul muro del civico 20 (prima 17 m più a est).
  **Gravina Sotterranea** (Via Meucci 10; blocco 4.11): sede dell'associazione dal suo [sito](https://www.gravinasotterranea.it) («reticolo sotterraneo», «cunicoli»). Le «cisterne monumentali, cantine nobiliari, granai medievali, frantoi e cunicoli di fuga» della scheda precedente non erano verificati, e il portale con cancello e lanterna non si vede in nessuna foto (in Via Meucci Street View ha solo foto degli interni): tolti.
  **Biblioteca Finia** (Piazza Benedetto XIII, edificio 121; blocco 4.11): fondata nel 1686 dal cardinale Vincenzo Maria Orsini (poi Benedetto XIII) come esecutore testamentario del vescovo Domenico Cennini, oltre 15.000 volumi, 12 incunaboli e circa 430 edizioni del Cinquecento: [Il Tacco di Bacco](https://iltaccodibacco.it/gravina-in-puglia/biblioteca-capitolare-finia); Cennini morto nell'agosto 1684: [Wikipedia](https://en.wikipedia.org/wiki/Domenico_Cennini). La data del 1743, i cardinali «Fini e Coscia» e i «40.000 volumi» delle versioni precedenti non trovano conferma. Facciata da Street View (ottobre 2025, «Piazza Benedetto XIII»): scritta «BIBLIOTECA FINIA» sotto l'orologio, fastigio mistilineo con la vela e la campana, finestre centinate con la conchiglia, stemma di pietra sopra il portale, gradini. Overture mette la biblioteca in Piazza Notar Domenico, 40 m più a nord-est: vale la scritta sulla facciata.
  **Seminario Vescovile** (blocco 4.3, tolto nel blocco 4.11): fondato dal vescovo Vincenzo Giustiniani (dal 1593), primo seminario della Terra di Bari, oggi l'edificio è un condominio ([Finestre sull'Arte](https://www.finestresullarte.info/opere-e-artisti/gravina-in-puglia-chiesa-facciata-stemma-nobiliare)); nessuna fonte dice quale edificio sia, e sul lato sud di Piazza Benedetto XIII (Street View, maggio 2025) non c'è il portale bugnato con lo stemma della facciata disegnata nel blocco 4.3. Scheda e facciata tolte.
  **Via giudice Montea** (blocco 4.3, `Details.viaGiudiceMontea`): resta il parapetto sul ciglio della gravina (foto a 360° del 2021); la «cortina di case» e le «case a pericolo crollo» puntellate non sono confermate da nessuna foto (nel 2021 c'era un cantiere di restauro con la gru): tolte nel blocco 4.11.
* Correzioni dei luoghi e percorsi pedonali (blocco 4.7):
  - **Scuole dell'I.C. Santomasi-Scacchi** (blocco 4.10, correzione del committente del 18/10/2026): la **Scuola media Santomasi** è l'edificio di Corso Aldo Moro 51 (Overture; Street View, ottobre 2025: pietra chiara e portone grigio), non una primaria; la **Scuola primaria e dell'infanzia A. Scacchi** è al civico 6 (Street View, ottobre 2025, «6 Corso Aldo Moro»: il cancello sull'angolo con l'insegna dell'Istituto comprensivo), nell'edificio OSM w411139563; il vuoto dell'isolato verso il Corso è il suo cortile. Cancello, muretto con la ringhiera azzurra, padiglione col murale (posizione indicativa: non è in OSM), pini e ingresso da Street View;
  - **Larghetto San Francesco** (OSM way 600751157): percorso pedonale lastricato in chianche fino alla facciata della chiesa di San Francesco con inversione a goccia della figurina nello slargo antistante;
  - **Campetto «Madonna delle Grazie»** (blocco 4.10): il campo da calcetto recintato nel prato sotto Botromagno, a ovest della gravina, non esiste (committente, 18/10/2026): tolto;
  - **Santa Cecilia (rettifica)**: rimossa la finta chiesa in Via Santa Cecilia (l'edificio OSM w411148976 è una normale casa residenziale; la chiesa storica intitolata anche a Santa Cecilia è Santi Nicola e Cecilia in Via San Nicola).
* Geografia generale: [Wikipedia, Gravina in Puglia](https://en.wikipedia.org/wiki/Gravina_in_Puglia)

Dati geografici della città intera (fase 3.4):

* Vie, edifici, uso del suolo, acque e binari: [Overture Maps](https://overturemaps.org) 2026-09-23.1, derivato da [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL)
* Luoghi con nome (monumenti, chiese, stazioni, parchi, impianti sportivi): [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), letti con l'[Overpass API](https://overpass-api.de) e messi in cache da `tools/genera_dati.py`
* Facciate del centro storico (copia di lavoro `lavoro-mappa`, tabella `PROSPETTI`): colori, piani, finestre, balconi, portoni, garage e vetrine rilevati su Google Street View (solo riferimento visivo) e misurati con `tools/sv_misura.py`: Piazza Benedetto XIII (mag e ott 2025), 1, 3 e 11 Via Abbrazzo D'Ales, 7, 14 e 17 Via Lelio Orsini, 11 e 20 Via Museo (ott 2025). Dove la vista è di scorcio le posizioni sono al metro; le insegne e le scritte non si riportano. Viale Orsini 59 (bar), 61 e 65 (palazzo rosa): Street View, maggio 2025 (panorami `72W792cPZ-BmKCIFtlUEFw`, `OZEVdkHvCK53s8J1rrU5cw`, `FFmovKqYwGPtHtllSmk5OQ`), raddrizzati sul muro e confrontati col diorama; numero e forma di aperture e balconi verificati, misure a grandi linee. Viale Orsini 69–73 (blocco moderno d'angolo): Street View, ottobre 2025 (panorami `0M6rMbu1TZJiXuPhzGK6wg`, `23JHxh2M7Wqh71XXEwKAEg`), numero dei piani dalla gronda della CTR 1:5000 della Regione Puglia (non verificato a vista). Viale Orsini 73 est–81 (casa di travertino con solaio a sbalzo) e casa gialla 83: Street View, ottobre 2025 (panorama `v6FZLkH0TEZBKdTygnmLnQ`, 9 scatti da pitch 10 a 62), raddrizzati sul muro e confrontati col diorama (5 confronti); numero e forma di aperture e balconi verificati, quote dei piani alti e della casa gialla a grandi linee, numero dei livelli alti della casa di travertino non verificato. Viale Orsini 91–113 e il fianco su Piazza Scacchi (zona-villa, 12/2026): Street View, ottobre 2025 (panorami `M5mVD8bJzhTcWmwv57vycg`, `ymJqx0IXiqF3vZFYdUBzgw`, `raySTIkLxy9gNoiy-WZIEA`, `bU7jrdo69P5iSpdEJZ8Q9w`), raddrizzati e confrontati col diorama (9 confronti); aperture e balconi verificati, piani alti del 91 non verificati. Corso Vittorio Emanuele, lato sud, civici 6, 12, 18, 20–22, banca 26–30 e scuola 32 (ottobre 2025; panorami `CmStjLb7TuZakhSD5NxM3g`, `Uc2vuYNiWPonWvGN_4wwLA`, `aEJPX6_OORUuDjXCchGj8Q`, `7YB3MR0c4yHyVE53_z4Ofg`, `nLkmZ3GynEixX4jf-WdcPA`, `t269RpI97Z_4ExRbpXp4ow`): piano terra della scuola dietro muro e alberi, non verificato. Piazza Pellicciari (lato nord: palazzo dei tre archi e n. 34, maggio 2025; lato sud: n. 6, ottobre 2025) e Via San Vito Vecchio (palazzo rosa n. 6, palazzo giallo del dehors, casetta bianca, ottobre 2025; panorami `oilomcUhdv7VGZI3tS9-UQ`, `UjNZvM06naY3HB4NaGpulw`, `qc5nWZ4dy5MGO80-LWJV-Q`, `5e_g-n6suXA5PRrPe3zpfg`, `y7Hw5gfQm22seSe9EiiOpA`): i palazzi bianco e ocra del lato sud e la casa di spigolo a nord hanno solo colore e altezza stimata (non verificati). Le insegne e le scritte non si riportano.
* Sant'Agostino, la piazzetta davanti alla chiesa e le vie nuove (zona-villa, 12/2026, tabelle `FACCIATE`, `PROSPETTI`, `PIAZZETTA` e `dati/edifici.json`), Street View (solo riferimento visivo) e Google Earth 3D (giugno 2024):
  chiesa, campanile e convento da Street View, ottobre 2025 (panorami `oilomcUhdv7VGZI3tS9-UQ`, `6rAatdSJiZEj26H43JC5Yg`, `UjNZvM06naY3HB4NaGpulw`, `tmqE7ZkNL_znLEwT5lCwwQ`); fronte sud, fondo della chiesa e chiostro solo da Earth, con posizioni stimate.
  Piazzetta e palazzi attorno: Street View, ottobre 2025 (`CVK-ykNjSOiGWsAhzkZ46Q`, `87Vpe5MoFgxCUDp40jxGbw`, `Sbsrx9ZDeRTLi0HdmPz88w`, `sfhhNttcWWWOEKs57fjXVQ`); arredo con posizioni stimate (1–2 m).
  Via Angelo Corrado (`_xcXmnlWR-RMOmChvU11uw`), Via XXIV Maggio (`oknvD0qAERzSezxvBJeKTA`) e Via Lopriore (`PxqR16Fm1U039ZNKWrEGuQ`, `28YFgnxW-_tu85MpembDwA`, maggio 2025), casa a est della scuola (`ddDJBGjYuKtG2SCfpQNI6w`, `t269RpI97Z_4ExRbpXp4ow`) e Via Marconi (`4yVdrG5E9lrbhQYqZLWNrQ`), ottobre 2025; Via Fighera (`LX7L7Pp4i2ypZ5r4yc9brg`, `k2pu9v1wa2rZWkcSYaUyGw`) e Via Santa Cecilia (`twWKE-yx48iWSWZH8iUJ5A`) **gennaio 2012**: possono essere cambiate. Numero e forma delle aperture confrontati col diorama, misure a grandi linee.
* Aggiunte del 10/12/2026 sera, Street View (solo riferimento visivo): palazzo bianco della farmacia in Piazza Pellicciari e testata del palazzo giallo (maggio e ottobre 2025; `e0qP73TF9xkOnSHsSLi-RQ`, `Li4fusdVFujzVWsLOpODfQ`); civici 34 e 38 di Via Fighera (ottobre 2025; `ugULpy9xm1DCtYrUpiQXig`, `qk8W0HbKAUBiBiddUYGc2g`); Via Marconi, lato ovest verso nord (ottobre 2025; `4yVdrG5E9lrbhQYqZLWNrQ`, `gJRP3pJu-cOL1LbOrlAx6A`).
* Bosco Difesa Grande, Area Quercus e masseria (`bosco-reale`, 16/12/2026): rilievo dal DTM e suoli, contorni del bosco, muri, siepi e pista
  dalla CTR, fogli 472012, 472013, 472051 e 472054 (volo 2006). Teloni, piazzale, colori e masseria da dodici viste di Google Earth (giugno 2024)
  e Street View (2012) del committente, solo riferimento visivo. **Indicativi**: altezze, passo e specie degli alberi, aperture degli edifici,
  posto di teloni e lampioni, capannone a nord-est della masseria (non è nella CTR) e corso del Pentecchia ai lati della strada.
* Case su Ponte Acquedotto e Belvedere (`canyon-nord-ponte`, 14/12/2026, `dati/case-foto.json`): sagome e altezze dalla CTR; tinte, tetti e
  aperture da una vista di Google Earth 3D del committente (immagini del 6 giugno 2024, solo riferimento visivo), letti con `tools/foto_case.py`.
  Lati non visibili **indicativi**. Boschi, alberi isolati e gradoni fino allo Stadio: CTR, fogli 454132 e 454131; specie e passo indicativi.
  Muri, sentiero terrazzato, rampa della sponda ovest, aiuole, terrazze e piazzetta del Parco Robinson, case sulla conca: CTR, confrontata con tre
  viste di Google Earth del committente (15/12/2026, solo riferimento visivo); altezze dei muri, alberi della conca e aperture delle case sulla
  conca **indicativi**.
* Altezze delle case (copia di lavoro `lavoro-mappa`, dall'08/12/2026, solo nelle zone rifatte, `dati/ctr-zone.json`):
  Regione Puglia, SIT Puglia, **Carta Tecnica Regionale 1:5000** (volo 2006), fogli 454132 e 454143 (per le linee «binario», le altezze degli edifici a nord, i campi, la roccia affiorante, le sponde del torrente e il ponte della provinciale anche 454131 e 454144); a sud anche le linee quotate della gola, i muri del Parco di Bruno e del cimitero, gli spigoli delle cave e il ponte della SP 243 (bosco del Parco, arco e luci del ponte: viste di Google Earth del committente, solo riferimento visivo), punti «quota gronda
  edificio» e «quota piede fabbricato» (UTM 33N WGS84, m s.l.m.); la tabella `CTR_ALTEZZE` la scrive `tools/ctr_puglia.py`
  dagli zip scaricati da sit.puglia.it (non nel repository). Licenza dei dati della Regione da confermare prima di unire su `main`.
  Nelle righe di `CTR_ZONE` col quinto elemento `true` (Via D'Ales, Via Orsini, Via Museo) le sagome OSM si dividono nelle case
  della CTR con le linee «dividente edificio civile», i cortili («atrio (cavedio)») e i punti di gronda e di piede di ogni casa:
  tabella `CTR_UNITA`, scritta da `tools/ctr_puglia.py --scrivi`.
  Tetti, cupole e facciate (finestre, balconi, porte contati sulle viste 3D di Google Earth, solo come riferimento visivo):
  tabella `dati/edifici.json` e tabelle `EARTH_FACCIATE` ed `EARTH_QUOTE_TETTI` (quote dei tetti lette col cursore dove la CTR non ha la
  gronda); colori dei tetti e coppi campionati sulle viste zenitali di Google Earth da `tools/earth_tetti.py` (tabella
  `EARTH_TETTI`; le immagini e le calibrazioni restano in `riferimenti/`, fuori dal repository).
* Quote del terreno: [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM), tessera N40 E016 dal [registro Open Data di AWS](https://registry.opendata.aws/copernicus-dem/)
