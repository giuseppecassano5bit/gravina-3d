# Gravina 3D · istruzioni per Claude

Questo file viene letto da Claude Code all'avvio (in locale e nel cloud). Contiene le regole
del progetto: valgono sempre, anche se il prompt della chat non le ripete.

## Il progetto

Diorama 3D interattivo, low-poly e flat-shaded, del centro storico di **Gravina in Puglia**,
costruito sulle vie e sugli edifici reali (OpenStreetMap via Overture Maps). Progetto open
source per la promozione turistica, di **Giuseppe Cassano** (github.com/giuseppecassano5bit).
Tu sei un game designer esperto e uno sviluppatore three.js.

## Lingua

Sempre in **italiano**: risposte in chat, documenti, commenti nel codice e messaggi di commit.

## Skill

Per interfaccia e design usa le skill di design, soprattutto `frontend-design` e `ui-ux-pro-max`
(poi design, design-system, brand, ui-styling, banner-design, slides). Non sono nel repository:
sono installate sul Mac del committente in `~/.claude/skills/`. Se non risultano caricate (per
esempio in una sessione nel cloud), dillo prima di procedere.

I prompt delle chat e le foto di riferimento stanno in `riferimenti/`, nella cartella locale:
è fuori da git e non va caricata su GitHub.

## Dove sono le cose

| File | Contenuto |
|---|---|
| `index.html` | tutto il diorama: CSS, HTML e JS in sezioni numerate 0–13 |
| `index.html`, sezione 3 | la costante `GEO` è **generata**: non modificarla a mano. Il diorama è fatto di tre zolle (città, P.I.P., Bosco) in `GEO.meta.zolle` |
| `tools/genera_dati.py` | pipeline dei dati reali (Overture Maps, OSM via Overpass, quote Copernicus → `GEO` dentro `index.html`) |
| `tools/test/` | prove Playwright: `simula` (anche il giro della mongolfiera), `interazioni`, `foto`, `prestazioni` (GPU vera: triangoli, draw call, tempi; dal blocco M3 anche la vista «mongolfiera», il punto più pesante del giro), `difetti` (vie sotto il terreno o sospese, dischi, decorative sovrapposte), più `vista`, `valuta`, `vetrina` per lo sviluppo e `anteprima` per `og-image.jpg` |
| `og-image.jpg`, `sitemap.xml` | anteprima per i social (1200×630) e mappa del sito per Google: file separati, il diorama non li usa |
| `docs/DESIGN.md` | documento di progetto aggiornato, con le decisioni aperte |
| `docs/DA_FARE.md` | **resoconto di cosa resta da fare**: leggilo a inizio lavoro |
| `docs/LAVORARE_IN_LOCALE.md` | installazione sul PC e flusso di lavoro |
| `README.md` | panoramica, comandi, dati, licenze e **fonti** delle schede |

## Vincoli non negoziabili

- Output finale: **un unico file HTML** copiabile, con CSS e JS inclusi (Three.js da CDN).
  Eccezione (approvata il 28/09/2026): `og-image.jpg` e `sitemap.xml` servono solo a social e
  motori di ricerca; il diorama funziona anche senza. Niente `robots.txt`: in `/gravina-3d/` i motori non lo leggono.
- Stile a blocchi, low-poly, materiali con `flatShading: true`, tutto procedurale. Nessun
  modello, texture o GeoJSON caricato a runtime: i dati reali restano nella costante `GEO`.
- Con il mezzo si percorrono **solo vie reali** che si incrociano con altre vie reali. Non
  inventare vie. Eccezioni ammesse: il Ponte Acquedotto (pedonale nella realtà) e le
  inversioni a goccia negli slarghi reali.
- **Tracciato reale compresso** (eccezione come il Ponte Acquedotto, fase 3.4 blocchi F e L): la
  strada per il Bosco Difesa Grande segue il tracciato reale (provinciale Matera–Gravina, poi
  la strada verso il bosco, circa 5,3 km) ridotto in scala (`BOSCO_SCALA`) fino all'area Quercus,
  e prosegue con la stessa regola fino al vivaio forestale (3,2 km reali, circa 670 m). Gli angoli
  di svolta restano quelli reali, le lunghezze si accorciano. Le zone attorno all'area Quercus e
  al vivaio restano a scala reale (`ZONA_Q`, `ZONA_V`), e i sentieri del bosco non si comprimono.
  Nessun'altra via si comprime: la strada del P.I.P. - Zona Artigianale resta a scala reale.
- **A piedi nel bosco** (blocco L): i sentieri reali OSM attorno all'area Quercus
  (`QUERCUS_SENTIERI` in `genera_dati.py`) si percorrono con la figurina, come nel centro storico.
- **Acceleratore** (blocco E): su PC Shift tenuto premuto. Dal blocco 4.5 (decisione del committente del 16/10/2026)
  anche sul telefono, ma solo se lo si attiva (casella nella schermata iniziale o interruttore «Acceleratore» nella pausa,
  ricordato in `localStorage`), col consiglio «almeno 6 GB di memoria, per l'esperienza migliore usa un computer»; poi un
  pulsante «Accelera» da tenere premuto (`#btn-boost`). Con l'acceleratore agli incroci il mezzo **tira dritto** sulla via
  carrabile più dritta e rallenta solo quanto chiede la svolta (`Driver.cornerSpeed`, `CONFIG.drive.lateral`); una scelta
  fatta a mano si rispetta. Gocce e giro guidato come prima. **A piedi** (blocco 4.6, richiesta del committente) lo stesso
  acceleratore fa **correre** la figurina (`CONFIG.drive.runSpeed`; sul telefono il pulsante diventa «Corri»), e i passi
  (`Passi`, sezione 11d-bis) suonano a ogni piede che tocca terra, su pietra o su terra, camminando o di corsa.
- **A piedi** (blocco G): marciapiedi, passaggi e scalinate reali del centro storico (flag 32,
  `WALK` in `genera_dati.py`) si percorrono con la figurina, solo se chiudono un anello con altre
  vie reali. Il mezzo si ferma all'imbocco e aspetta al tratto carrabile d'uscita (eccezione: ci
  compare, fuori dall'inquadratura). Le scalinate che nei dati finiscono nel vuoto restano
  decorative: non si inventano raccordi.
- Nel centro storico le quote Copernicus fanno solo da **guida**: per la discesa dei rioni
  (`GEO.rioni`) e, dal blocco N1, per l'altopiano (`GEO.centro`, `Guida` nella sezione 4, senza
  esagerazione: `CONFIG.terrain.relief` = 1). Canyon, cigli, falesia e gradoni restano disegnati a
  mano; le vie del mezzo stanno entro il 18% (`CONFIG.road.maxGrade`, blocco D; dal blocco E in tutta
  la città; dal blocco N1 c'è anche il limitatore sulle quote degli incroci, `#limitNodes`).
- **Musica**: solo brani originali generati dal codice (sezione 11b). Niente canzoni o campioni di
  terzi, anche se richiesti: sono protetti e pesano più dell'intero diorama.
- **Suoni del bosco** (sezione 11c, blocco 4.6): generati dal codice, mai registrazioni. Decisione del committente, che il
  bosco lo conosce: solo il coro dei grilli, le cicale, ogni tanto un gufo comune o una civetta e qualche cinghiale lontano;
  niente canti di uccelli, niente vento, niente lupo («spaventoso»). Fonti nel README.
  Prova: `node bosco.mjs` (file `.wav` da far ascoltare in `tools/test/shots`).
- **Eccezioni approvate dal committente il 01/10/2026 (blocco M2)**: i percorsi a piedi dentro la
  Fiera di San Giorgio e fino alla Base Scout non sono in OSM (`PERCORSI` in `genera_dati.py`) e si
  disegnano solo perché chiudono un anello con vie reali; Villa Comunale e Piazza della Repubblica sono
  pedonali anche dove OSM segna `residential`; due vie cieche reali si percorrono fino al luogo, con la
  goccia (`VIE_CIECHE`): la strada della Fiera fino al parcheggio dello stadio, Via Bari fino alla Cola Cola.
- **Casino di Meninni (blocco N4, piano approvato dal committente il 14/10/2026)**: lo sterrato «Ingresso del
  Casino di Meninni» (`STRADA_MENINNI`, 18 m, non in OSM: punti scelti su satellite e Street View) lascia la SP201
  e finisce con la goccia del mezzo nello spiazzo davanti al cancello; la goccia di prima in mezzo alla SP201 non
  c'è più e oltre l'incrocio la SP201 è decorativa. Il giardino a piedi (`GIARDINO_MENINNI`, non in OSM) va dal
  fondo dello sterrato per il cancello attorno al Casino fino alla goccia della figurina nella radura dietro
  (`GOCCE_PIEDI`). Il muro di cinta (`MURO_MENINNI`) è indicativo (satellite e Street View) e tiene lontane le gocce;
  la cappella di famiglia non si vede in nessuna foto: è semplice, nel posto proposto col piano. Corvi e vento
  generati dal codice, con l'interruttore dei suoni del bosco.
- **Sottopassi** (blocco M2): dove OSM segna una galleria sotto i binari la via scende in trincea
  (`Sottopassi`, rampe entro il 18%) e i binari, se serve, salgono di poco; il terreno si ritaglia.
- **Eccezioni del Fondovito (blocco N2, piano approvato dal committente il 05/10/2026)**:
  - le vie che nella realtà non si fanno in auto per i dislivelli sono **pedonali anche dove OSM segna
    `residential`** (`PEDONALI_FONDOVITO`: la Calata Grotte San Michele), come Villa e Piazza della Repubblica;
    regole: nessun vicolo cieco per il mezzo, il mezzo aspetta all'uscita (blocco G);
  - un tratto a piedi può finire con la **goccia della figurina in uno slargo reale** (`GOCCE_PIEDI`), come le
    gocce del mezzo: oggi sul promontorio oltre il ponticello di San Michele;
  - il **raccordo di 18 m attraverso l'area pedonale di Piazza Pellicciari** (OSM w469108906, `RACCORDI_PIEDI`)
    dai Gradoni San Giovanni Battista a Via Marconi, come le aree pedonali della Villa;
  - il **ponticello di San Michele** (`PONTICELLO`) non è in OSM: si vede sul satellite e nella foto da drone
    del 2019 in fondo alla terrazza, sopra la testa del canalone; si percorre a piedi, in piano, e sotto scende
    il filo d'acqua (`Cascata`, richiesta del committente);
- **Hortus a piedi (blocco N5c, piano approvato dal committente il 14/10/2026)**: Via Giacomo Leopardi
  (OSM w1384781495, 65 m) è pedonale fino al cancello di Hortus (`PEDONALI_FONDOVITO`) e oltre il cancello è decorativa;
  il giardino a piedi (`GIARDINO_HORTUS`, 53 m, non in OSM) entra dal cancellino, compie un anello tra i terrazzamenti
  di tufo toccando la panchina panoramica (con la sosta, la scheda e il pulsante «Riprendi il percorso») e si richiude
  al cancello per tornare al mezzo che aspetta su Via San Vito Vecchio.
- **Mezzi nuovi (blocco N6, decisione del committente del 14/10/2026)**:
  Sostituiti i 4 mezzi terrestri originali con i modelli richiesti:
  1. Fiat Panda del 2013 (terza serie "Squircle", 3,65 × 1,64 × 1,55 m, passo 2,30 m, fari alti e terza luce sagomata);
  2. Audi RS Q8 (SUV coupé sportivo, 5,01 × 2,00 × 1,70 m, Singleframe RS a nido d'ape, cerchi 23", doppio scarico ovale);
  3. Ferrari Monza SP2 (barchetta biposto aperta senza parabrezza, 4,66 × 1,99 × 1,15 m, Virtual Wind Shield, twin buttresses, fascia continua LED a tutta larghezza e 4 scarichi);
  4. Trattore John Deere serie 8R coi contropesi anteriori (6,65 × 2,55 × 3,45 m, castello zavorre in ghisa a sbalzo, ruote posteriori giganti da 2,16 m, cabina CommandView IV e fumo alto).
  La mongolfiera (quinto mezzo volante introdotto nel blocco M3) resta invariata.
- **Cinema, teatri e luoghi della cultura (blocchi N7, 4.7 e 4.10)**:
  Modellazione delle facciate e dei portali dei luoghi storici della cultura in `Details.luoghiCultura(tops)` (0 draw call aggiuntive, dettagli nello strato `dettagli` dei riquadri vicini; dal blocco 4.10 volumi e intonaci principali nello strato `edifici`, visibili anche da lontano):
  1. *Cinema Teatro Mastrogiacomo* (Piazza Arcangelo Scacchi 23, blocco 4.10, `Details.mastrogiacomo`): la facciata razionalista della ricostruzione del 1939–1941, dalla foto del committente e da Street View, larga circa 11 m sul tratto nord del lato dell'isolato verso la piazza: lesena chiara scanalata, due tondi con le barre, cornice rialzata con le feritoie quadrate a «L», finestra a nastro con oblò e losanghe, pensilina coi fari, piano terra con porte a sopraluce, specchiature murate e portale di pietra grigia;
  2. *Cinema Teatro Centrone* (Via Alcide De Gasperi 14, **lato ovest**, tra Via XX Settembre e la via a sud; blocco 4.10, `Details.centrone`): torri poligonali agli angoli, loggia con la balaustra su due colonne doriche, portone ad arco, grande apertura vetrata nella cornice di pietra, sala col tetto a capanna color ruggine e fianchi a finestre centinate (Street View da tutti i lati);
  3. *Teatro Vida* (Via Giardini 57, lato est; blocco 4.10, `Details.teatroVida`): ingresso vetrato, insegna nera col segno verde (senza scritte), tenda bianca, aiuola con la palma, bacheca degli spettacoli; davanti niente giardinetti generati (`Details.senzaGiardini`);
  4. *Fondazione Museo Pomarici Santomasi* (Via Museo 20; blocco 4.11, Street View ottobre 2025): portale ad arco liscio con le lesene e la chiave, portone chiodato e balcone con la ringhiera, all'estremità ovest del fronte (niente bugnato né stemma);
  5. *Gravina Sotterranea* (Via Meucci 10): solo la scheda; il portale con cancello e lanterna è stato tolto nel blocco 4.11 (nessuna foto lo mostra);
  6. *Biblioteca Finia* (Piazza Benedetto XIII, scritta «BIBLIOTECA FINIA» sotto l'orologio, Street View ottobre 2025; fondata nel 1686): fastigio mistilineo a volute, vela con la campana, orologio, 3 finestre centinate con le conchiglie sotto i davanzali, stemma di pietra sopra il portale, gradini.
  Il *Seminario Vescovile* (blocco 4.3) e le case puntellate di *Via giudice Montea* sono stati tolti nel blocco 4.11: nessuna fonte né foto li conferma.
  Schede curate in `LANDMARKS` con fonti storiche e gruppo dedicato `Cinema, teatri e cultura` in `POI_GROUPS` nella pausa.
- **Correzioni dei luoghi e percorsi pedonali (blocco 4.7)**:
  - *Scuole dell'I.C. Santomasi-Scacchi* (blocco 4.10, correzione del committente del 18/10/2026): la *Scuola media Santomasi* è in Corso Aldo Moro 51; la *Scuola primaria e dell'infanzia A. Scacchi* è in Corso Aldo Moro 6, edificio OSM w411139563, col cortile verso il Corso, il cancello con l'insegna, il muretto con la ringhiera azzurra e il padiglione col murale (`Details.scuolaScacchi`; la scuola non si divide in «unità» coi coppi);
  - *Campetto «Madonna delle Grazie»* sotto Botromagno: non esiste, tolto da `campiSportivi` (blocco 4.10);
  - *Larghetto San Francesco*: percorso pedonale (OSM way 600751157) da Via San Francesco alla facciata della chiesa di San Francesco con goccia pedonale d'inversione nello slargo;
  - *Santa Cecilia*: rimossa la finta chiesa in Via Santa Cecilia (l'edificio OSM w411148976 è una normale casa residenziale).
- **Cartolina e giro guidato dei monumenti (blocco N8)**:
  Cartolina ad alta risoluzione con cornice color tufo/oro e crediti (tasto C e pulsante `#btn-postcard`); giro guidato di 14 tappe con banner HUD dedicato e navigazione automatica agli incroci; schede descrittive scrollabili con classe `.card--bench` per non occludere la vista nelle soste in panchina; convergenza istantanea della camera post-teletrasporto.
- **Golden hour (blocco 4.1)**:
  Atmosfera serale murgiana: luce solare radente calda ambrata (`#ffa958`, 3.15, azimut 248°, elevazione 11.5°), cielo con gradiente crepuscolare profondo (cobalto, indaco, rosa, ambra, oro) e alone solare ad ampia diffusione; luce emisferica cielo/tufo (`#ffd5b2`/`#563e2f`, 0.58), nebbia volumetrica coordinata (`#e2a16d`); mappa d'ambiente riflessi mezzi arricchita; ACES Filmic Tone Mapping calibrato (esposizione 1.08) e ombre morbide senza acne (`normalBias: 0.45`).
- **Ponte Acquedotto, stabilità mezzi, rumore motori e boost Shift (blocco 4.2, piano approvato dal committente il 15/10/2026)**:
  1. *Ponte Acquedotto e le due sponde*: spalla monumentale in conci di tufo e roccia calcarea sulla sponda ovest (versante opposto alla partenza), ancorata allo sperone roccioso naturale sotto la prima grande arcata; eliminati i parapetti troncati nel vuoto con pilastrini terminali squadrati e modanati alle testate; muretto di contenimento e protezione continuo lungo il ciglio della gravina sulla rampa lastricata verso Madonna della Stella e Botromagno; alla sponda est innesto a ventaglio e Fontana della Stella con nicchia, modanatura e vasca in pietra integrata al muretto del belvedere;
  2. *Stabilità di marcia dei veicoli*: eliminazione degli ondeggiamenti parassiti e del rollio nervoso in `Driver` e `VehicleFactory`; anticipo di pendenza allargato (`pitchLookahead` a ±3,6 m) con smorzamento esponenziale morbido `damp(4.2, dt)`; filtro passa-basso di rollio del 2° ordine su `this.roll` (`damp(3.5, dt)`) e calibrazione delle vibrazioni del telaio per una tenuta di strada solida, piantata e realistica;
  3. *Rumore reale procedurale (Web Audio API)*: dal blocco 4.4 (richiesta del committente) ogni motore è un modello a scoppi per cilindro in un AudioWorklet (`MOTORE_WORKLET`, `MOTORI`, `Cambio`, sezione 11e), costruito sui dati veri dei motori (fonti nel README) con l'ordine di scoppio, i tubi di scarico, il silenziatore e un cambio con le marce. **Niente registrazioni**, anche se richieste: sono di terzi e il diorama è un file unico. Prova: `node motori.mjs`. Controllo nell'HUD con pulsante `#btn-engine` e selettore volume `#engine-vol` (persistenza in `localStorage`);
  4. *Acceleratore (Shift su PC; dal blocco 4.5 anche pulsante sul telefono)*: dal blocco 4.4 (decisione del committente del 16/10/2026) non c'è più un moltiplicatore: con Shift ogni mezzo va verso la **sua velocità massima** (`VEHICLES[].top`: John Deere 50 km/h, Panda 80, Audi RS Q8 e Ferrari Monza SP2 180) con la sua accelerazione (`accel`, dallo 0–100 vero), ma **mai oltre il limite della strada** (`CONFIG.drive.limits`: centro storico 30 km/h, in città 30–70 per classe, fuori città fino alla massima, sterrati 50); frena in tempo per l'incrocio e per la via dopo (`CONFIG.drive.brake`), lasciato Shift rallenta col freno motore. Gocce e tratti a piedi invariati; agli incroci, dal blocco 4.5, si tira dritto (vedi **Acceleratore** sopra). Prova: `node velocita.mjs`.
- **Eccezione di Santa Lucia (blocco N2b, piano approvato dal committente il 07/10/2026)**: il footway OSM w1195336380
  («Calata S. Lucia» su Google, 60 m da Via Michelangelo Calderoni alla chiesa) si percorre a piedi e finisce con la
  **goccia della figurina** nello slargo davanti alla chiesa (`GOCCE_PIEDI`), come il ponticello di San Michele. L'anello con
  w1512581502 («Via Santa Lucia») non si fa: tra la fine del sentiero e la via ci sono 9 m senza collegamento in OSM.
- **Ruderi e piani del centro storico (blocco N2b)**: i `building=ruins` OSM del centro storico sono ruderi (`KIND['rudere']`,
  muri crollati a pezzi, senza tetto; nel cono di vista dalla ringhiera della Cattedrale verso il ponte restano bassi, così il ponte
  si vede) e i piani delle case vengono dalla tabella `LIVELLI` di `genera_dati.py` (rilevati su Street View, con via e data;
  «almeno N» dove la cima non si vede); dove non c'è una riga vale la regola di `Buildings.height`.
- **Guado di Capotenda (blocco N5, piano approvato dal committente il 14/10/2026)**: i sentieri e le carrarecce OSM di Capotenda
  (`WALK_OSM`) si percorrono a piedi fino al guado, e la figurina passa sui sassi (OSM w578916734–35, `ford=stepping_stones`, più i
  primi 9 m di w578916733) fino alla **goccia della figurina** sul greto dell'altra sponda (`GOCCE_PIEDI`), come il ponticello di San
  Michele: il tratto esce dalla zolla in Overture e i suoi punti OSM sono nella costante `GUADO`. Nel terreno la gola stretta tra il
  belvedere e il guado (`GOLA` e `Gola`, sezione 4) è incisa a mano sulle quote reali (non alza mai il terreno; vicino ai sentieri
  lascia la cengia); la vigna di Botromagno è la classe `vigna` (16) dell'uso del suolo.
- **SP201 fino a Sportland (blocco N5b, piano approvato dal committente il 14/10/2026)**: la SP201 torna percorribile oltre lo
  sterrato del Casino di Meninni fino al bivio di via Guardialto Alto (OSM w1158532123, `highway=service`: entra nella rete per id,
  `SERVIZIO_OSM`), e questa fino al piazzale sterrato davanti ai campi di Sportland, con la goccia del mezzo (`VIE_CIECHE`), fuori dal
  recinto del centro sportivo: in OSM è cieca, nessun anello. A Sportland niente scritte, insegne, cartelloni né etichetta (decisione
  del committente: niente pubblicità), ma la zona riconoscibile (campi, reti, torri faro, cancello con l'arco). Il Casino Scacchi (rudere
  OSM w411138777, oggetto `Scacchi`) si guarda soltanto: nessuna strada, solo l'etichetta. Gli uliveti a filari stanno in `ULIVETI`
  (contorni indicativi dal satellite, tranne l'uliveto OSM w1152762647); il prato tra Via Madonna della Stella e la gravina è senza
  alberi (`PRATO_STELLA`).
- **Villette del Liceo Tarantino (blocco N4b, piano approvato dal committente il 14/10/2026)**: tutto il triangolo Via Montale – Via
  Quasimodo – Via Betocchi (in OSM «Bertocchi» è un refuso: corretto nel blocco 4.12, `NOMI_CORREZIONI` in `genera_dati.py`) è di tipo
  «villetta» (`CITY_KIND` 13, oggetto `Villette` in sezione 6d); i livelli stanno nelle righe della città di `LIVELLI` (3 m per piano
  più il parapetto, contati sul lato alto, niente «almeno»), unità e tetti (coppi, pannelli, attico) nella tabella `VILLETTE`.
- **Facciate di chiese e scuole (blocco N3)**: tabelle `FACCIATE` e `SCUOLE` (sezione 6d), un solo costruttore
  (`Details.facciata`); solo gli elementi visti in una foto (fonti nel README), nessuna scritta coi nomi, campanili solo dove
  si vedono. In pipeline: la navata di San Nicola è l'area OSM del luogo di culto (`CHIESE_AREE`), l'Addolorata è una chiesa
  (`CHIESE_OSM`), i nomi di Madonna delle Grazie, Santi Pietro e Paolo e Spirito Santo stanno sulle chiese vere (`CHURCHES`).
- **Rilievo delle vie (blocco 4.12)**: `docs/vie_4_12.csv` vale come fonte solo nelle righe con un panorama citato; le altre sono
  `non verificato` (la notte dell'08/11/2026 Street View era nero nel browser di Antigravity). Street View si guarda nel Chrome vero:
  se non si vede, si scrive «non verificato» e non si modella.
- **Vie viste dal vero (blocco 4.13)**: tabelle `VIE_ALBERI`, `VIE_ARREDO` e `VIE_FACCIATE` (sezione 6d) e `Details.vieDalVero`, tutto nello strato `dettagli`, solo per ciò
  che si è visto, con i panorami in `docs/vie_4_12.csv`. In `LIVELLI` **vince l'ultima riga** dello stesso edificio: le righe del 4.13 stanno in fondo, dopo le righe in serie del
  4.8 (mai controllate una per una), non prima di `@@LIVELLI-FINE@@`. Non si colora né si alza un isolato intero per una sola facciata: se la sagoma è un isolato unico, si scrive e si lascia stare.
  Dal blocco 4.14 in `VIE_ARREDO` ci sono anche `sospesa` (lampada appesa a un cavo in mezzo alla via, a 6,3 m: sempre sopra i 3,2 m controllati da `simula`) e `pastorale`; ogni punto si guarda nelle due direzioni.
- Le vie cieche reali della città (`GEO.deco`) si disegnano ma **non si percorrono**. La
  sterrata reale del Castello Svevo è percorribile: con la strada di servizio e la vicinale
  chiude un anello (flag 8, `CASTLE_BOX` in `genera_dati.py`).
- I mezzi sono i **cinque** scelti dal committente (dal blocco N6): Fiat Panda del 2013, Audi RS Q8, Ferrari
  Monza SP2, trattore John Deere 8R e, dal blocco M3, la mongolfiera (negli id del codice restano `panda`, `rs6`,
  `huracan`, `deere`, `balloon`). Le auto sono **realistiche nello stile** (carrozzeria per sezioni, abitacolo col
  guidatore, luci da uniform, 4 mesh per mezzo), sempre low-poly e senza loghi.
- **Mongolfiera** (blocco M3): è un'eccezione come il Ponte Acquedotto. Vola su un **giro fisso**
  (`CONFIG.balloon`, sezione 8b) e non segue le vie; resta almeno 30 m sopra tetti, monumenti e
  terreno e dentro la zolla della città. Alla fine del giro si riparte con l'ultima auto dalla via
  percorribile più vicina al decollo.
- **Ogni casa coi suoi dettagli veri (regola tassativa del committente, 08/12/2026)**: quando si rifà una zona non basta
  regolare altezze e tetti. Per ogni edificio si guardano **Google Earth 3D** (forme, tetti, quote) **e Street View nel Chrome
  vero** (facciate) e si modellano i suoi **dettagli caratteristici**: colore vero dell'intonaco, numero di piani e di file di
  finestre con le loro misure (per esempio più piccole salendo), balconi e ringhiere, portali e portoni, porte laterali delle
  chiese, logge e terrazze ad archi, cornicioni, marcapiani, lesene. Il **piano terra** si disegna com'è: portoni, garage,
  vetrine e archi, **mai finestre dove non ci sono**. Niente generato a caso e niente muri ciechi per comodità: un muro resta
  cieco solo se né Earth né Street View lo mostrano, e allora si scrive «non verificato» con la via e la data. Le fonti
  (panorama di Street View con indirizzo e data, vista di Earth) si annotano nel commento della tabella e nel README.
- Niente sulla carreggiata, nemmeno sui tratti a piedi: `npm run simula` deve dare
  `casesullastrada = 0` e `dettaglisullastrada` vuoto.
- Il giro continua all'infinito senza vicoli ciechi: `TrackNetwork.validate()` e
  `npm run simula` devono restare verdi.
- Unico credito: **Giuseppe Cassano**, nella schermata iniziale, nel pannello «Il progetto» e
  nei metadati. Nella mappa nessun credito né sponsor.
- **Fedeltà**: nelle schede storiche solo fatti verificati, con la fonte nel README. Se
  un'informazione non è verificabile, dillo invece di inventarla.
- Attribuzione ODbL sempre visibile. I dati derivati da OSM restano sotto ODbL.
- Attribuzione delle quote Copernicus sempre visibile, con il testo esatto dell'art. 6(b)
  della licenza WorldDEM-30 (`GEO.meta.quote`): schermata iniziale, mappa della pausa e, in
  breve, sotto la minimappa.
- Budget (piano della fase 3.4, sezione 3): per fotogramma al massimo 400 000 triangoli su PC e
  250 000 sul telefono, 90 e 70 draw call. Si misura con `node prestazioni.mjs`. I riquadri hanno
  due livelli di dettaglio nella stessa mesh (sezione 6e, `Tiles.updateLod`): quello che si
  aggiunge ai riquadri va anche nella versione lontana, semplificato, o solo in quella piena.
  Dal blocco 4.11 il tetto è ancora superato in alcune viste (numeri in `docs/DA_FARE.md`, blocco 4.11): balconi e vasi si
  disegnano solo nelle celle dentro l'inquadratura (`Balconi.update`); il resto aspetta una decisione del committente.
- 60 fps su PC; comandi da tastiera e touch su telefono (verticale e orizzontale).

## Comandi

```bash
# prove (una sessione di Chromium alla volta: in parallelo gli screenshot escono sfasati)
cd tools/test
npm install                      # la prima volta
npx playwright install chromium  # la prima volta, in locale
npm run simula                   # un'ora di guida simulata + controlli sulla carreggiata
npm run interazioni              # come un visitatore: partenza, pausa, teletrasporto, cambio mezzo
npm run foto                     # screenshot in tools/test/shots/ (poi: node foto.mjs mobile / orizzontale)
node prestazioni.mjs dopo        # triangoli, draw call, tempi e memoria con la GPU vera (PC e telefono)
node difetti.mjs                 # difetti delle vie nei riquadri (GRAVINA_HTML=copia.html per un'altra versione)

# vedere il diorama
npx serve .                      # dalla radice del progetto, poi apri l'indirizzo che stampa

# rigenerare i dati (serve Internet; di solito non serve)
python -m venv .venv
# macOS/Linux: .venv/bin/pip …   ·   Windows: .venv\Scripts\pip …
.venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/genera_dati.py --anteprima tools/anteprima.png
```

Debug nel browser: `index.html?debug` espone `window.gravina` (`advance`, `placeAt`,
`useVehicle`, `pause`, `resume`, `goTo`, `rig`, `driver`, `Radio`, `CONFIG`, `Buildings`, `Details`,
`Scenery`…). A piedi: `driver.onFoot`, `driver.car` (dove aspetta il mezzo); camera libera:
`rig.drag(dx, dy)`, `rig.zoom(f)`, `rig.follow()`.
Guarda sempre gli screenshot prima di dire che una modifica è finita.

## Come si lavora

- Lavora su un branch (`git switch -c nome-breve`), commit piccoli con messaggi in italiano.
- Prima di unire su `main`: `npm run simula` e `npm run interazioni` verdi, screenshot guardati.
- Il sito pubblico è **GitHub Pages dal branch `main`**:
  https://giuseppecassano5bit.github.io/gravina-3d/ (si aggiorna da solo dopo ogni push su main).
- Quando l'utente approva una fase: pull request verso `main` e unione (con `gh pr create` e
  `gh pr merge`, oppure dal sito di GitHub). Fermati per il feedback alla fine di ogni fase.
- Aggiorna `docs/DA_FARE.md`, `docs/DESIGN.md` e il README quando cambi qualcosa di rilevante.
