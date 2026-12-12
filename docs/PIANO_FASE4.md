# Piano della fase 4 (approvato dal committente l'11/12/2026, conclusa il 12/12/2026)

Mappa a riquadri caricati a pezzi, DTM più fine, istanze e predisposizione all'espansione. Ordine: 1 → 2 → 3 → 4 (budget e
memoria) → 5 → 6 (DTM) → 7 (istanze) → 8 (espansione); dall'11/12/2026 il 3 è rinviato dentro l'8 (vedi «Stato»). Un branch da `main` e una PR per ogni blocco, ognuno col via libera del
committente; il piano sta nella PR del blocco 1. Commit piccoli in italiano, nessun push automatico.

## Punto di partenza (misure prima del blocco 1) (`tools/test/shots/prestazioni-e-dopo.json`, dopo il blocco E della fase 3)

- **PC** (tetto 400 000 triangoli, 90 draw call): «alta» 691 000, «mongolfiera» 632 000, ma anche «partenza» 604 000,
  «centro» 580 000 e «scacchi» 592 000; draw call 26–58.
- **Telefono** (tetto 250 000 e 70): «centro» 517 000, «alta» 503 000, «scacchi» 418 000, «pausa» 417 000; draw call 22–37.
- **Memoria JavaScript**: 337 MB sul PC e 306 sul telefono, contro un tetto di 150.
- Nei riquadri lo strato `edifici` vale 1 358 000 triangoli. Ipotesi di partenza (smentita dal blocco 1): il peso stava nelle
  case del centro storico comuni ai due livelli di dettaglio. Il blocco 1 ha trovato invece le facciate rilevate, piene fino a
  560 m (`docs/DESIGN.md`, sezione 8). La «partenza» del PC a 604 000 era un errore della misura (ereditava «accelerata»).
- DTM della Regione Puglia (`~/Downloads/454132_asc.zip`, `454143_asc.zip`): griglia ASCII a 8 m, 2008, UTM 33N, solo
  terreno (Copernicus GLO-30 è un DSM con case e alberi). Licenza confermata l'11/12/2026: IODL 2.0 (Regione Puglia), EPSG:32633, attribuzione nel README.

## Blocchi

| Blocco | Branch | File toccati | Rischio per il mondo | Prove | Documenti |
|---|---|---|---|---|---|
| **1 · Misure di dettaglio** (sola lettura): triangoli per vista divisi per sorgente (terreno, vie, muri, tetti, aperture, prospetti, dettagli, alberi…) e per riquadro | `fase4-1-misure` (con questo piano) | `tools/test/prestazioni.mjs`, contatori di `src/riquadri.js` leggibili con `?debug` | nessuno | `impronta` identica, `prestazioni` | DESIGN 8, DA_FARE |
| **2 · LOD del centro storico, grado C** (scelto dal committente sui numeri del blocco 1): (a) le facciate rilevate (`Details.prospetti`) escono dal riquadro di 240 m e vanno in **celle di circa 60 m**, piene entro 150 m sul PC e 100 m sul telefono, oltre un muro col suo colore e le aperture disegnate dallo shader (come le finestre della città); (b) i dettagli minori dei luoghi (ringhiere, arredo, giardini e balconi delle villette…) nelle stesse celle, spenti oltre 200 m sul PC e 120 m sul telefono; (c) versione lontana delle case del centro storico oltre 200 m (senza torrini, tetti semplici). **Cautela**: monumenti, chiese, cupole, campanili, Cattedrale e ponte **non** si spengono con i dettagli minori: la skyline da lontano resta intatta. Le facciate vicine non si toccano | `fase4-2-lod-centro` | `riquadri.js` (celle e distanze), `details/index.js` (prospetti), `details/*.js` dei dettagli minori, `edifici.js`, `config.js` | medio: da lontano facciate piatte e meno arredo, possibile «salto» di livello; da vicino identico | `fonti` e `prestazioni` prima/dopo (stime: PC centro/alta/mongolfiera ~440/~445/~320k; telefono centro/alta/pausa ~300/~260/~250k), `impronta` (viste vicine), `simula`, `interazioni`, `foto` alta e mongolfiera, scatti della skyline prima/dopo | DESIGN 8, VINCOLI (budget), DA_FARE |
| **3 · Dati a riquadri** (**rinviato al blocco 8**, decisione del committente dell'11/12/2026: vedi «Stato»): i dati pesanti (edifici, uso del suolo, alberi) divisi in `dati/riquadri/i_j.json` e caricati quando servono; la rete delle vie resta intera (guida e giro usano tutto il grafo) | `fase4-3-dati-riquadri` | `tools/riquadri_dati.mjs` (nuovo), `dati.js`, `riquadri.js`, `tools/precarica.mjs`, `tools/test/pages.mjs` | medio: struttura, mondo identico | `impronta` identica, `pages`, `simula`, `interazioni`, `prestazioni` (avvio, peso) | DESIGN 1b e 8, CLAUDE.md |
| **4 · Scarico dei riquadri lontani** (fatto l'11/12/2026 come **copie delle geometrie liberate dopo l'invio alla scheda**, lo scarico vero resta di riserva: vedi «Stato»): oltre un raggio la geometria si libera e si ricostruisce al ritorno (memoria) | `fase4-4-scarico` | `riquadri.js`, `main.js` | medio: scatti alla ricostruzione, da tenere nel budget di ms | `prestazioni` (memoria, compiti lunghi), `simula`, `interazioni` (teletrasporto) | DESIGN 8 |
| **5 · DTM, analisi** (sola lettura): i `.asc` nelle coordinate del diorama, confronto con Copernicus e coi cigli a mano, immagini e differenze. **Prima: licenza confermata** sul SIT Puglia | `fase4-5-dtm-analisi` | `tools/dtm_puglia.py` (nuovo), immagini in `shots/` | nessuno | — | DESIGN 3 (bozza), README (fonte, licenza) |
| **6 · DTM nel diorama** (impostazione ibrida scelta l'11/12/2026 dopo il blocco 5): `quota0` ricalibrata (~352 m), altopiano, fondo del canyon, pareti, versante ovest e sud-ovest e testate del ponte dal DTM; cigli, falesie e muraglioni restano linee di taglio verticale adattate alle nuove quote; raccordo morbido verso Copernicus oltre nord +920; limitatore delle pendenze e vie entro il 18% restano | `fase4-6-dtm` | `tools/genera_dati.py` → `dati/geo.json`, `terreno.js` | alto: il terreno cambia apposta (vie entro il 18%, testate del ponte, rupestri) | `simula` verde, `difetti`, `rasoio`, `interazioni`, `prestazioni`, scatti prima/dopo da approvare | DESIGN 3, VINCOLI, README e attribuzione visibile se la licenza la chiede |
| **7 · `InstancedMesh`**: lampioni, vasi, balconi ripetuti, arredo di `VIE_ARREDO`, alberi del centro storico. Criteri per scegliere i gruppi: triangoli, draw call **e memoria** (sul telefono le draw call hanno margine, 22–37 su 70, mentre la RAM è al doppio del tetto): si istanzia un gruppo solo se cala la memoria o i triangoli senza sforare le draw call | `fase4-7-istanze` | `details/index.js`, `edifici.js` (`Balconi`), `riquadri.js` | basso-medio: mondo identico, draw call in più per gruppo | `impronta` (pixel), `prestazioni` prima/dopo per gruppo (triangoli, draw call, memoria), `simula` | DESIGN 8 |
| **8 · Predisposizione all'espansione**: zolle e riquadri descritti nei dati, livello «molto lontano» per il volo libero del V-22, posto pronto per i fogli CTR 454131 e 454144 (città moderna a nord, P.I.P.); solo struttura, nessuna area nuova senza l'ok del committente | `fase4-8-espansione` | `config.js`, `mondo.js`, `riquadri.js`, `mezzi/`, `genera_dati.py` | basso: mondo identico | `impronta`, `simula`, `interazioni`, `pages`, `prestazioni` (vista dal V-22) | DESIGN 2b e 9, DA_FARE |

Il blocco 5 era in sola lettura (fatto, licenza confermata). Il promemoria della casa a e 0.8 n -30.9
(abbassarla a ~8 m quando si attiva la sua zona CTR) resta in coda: nessun blocco della fase 4 attiva quella zona.

## Stato

- **Blocco 1 fatto** (11/12/2026, branch `fase4-1-misure`, nella stessa PR di questo piano): `src/fonti.js` e
  `tools/test/fonti.mjs` (triangoli per fonte, parte del riquadro, fascia di distanza e riquadro, con `?debug&fonti`),
  `viste.mjs` in comune con `prestazioni.mjs`, vista «partenza» corretta; `impronta` identica. Numeri in `docs/DESIGN.md`,
  sezione 8. Il committente ha scelto per il blocco 2 il grado C.
- **Blocco 2 fatto** (11/12/2026, branch `fase4-2-lod-centro`): celle da 60 m (`src/celle.js`), aperture lontane dallo
  shader, dettagli minori e torrini nelle celle, zone protette e controllo della skyline in `fonti.mjs`, scatti con
  `skyline.mjs`. PC centro/alta/mongolfiera 420/482/455k (stime 440/445/320k), telefono centro/alta/pausa 354/332/224k (stime
  300/260/250k); draw call al massimo 63 / 41. Numeri in `docs/DESIGN.md`, sezione 8.
- **Blocco 3 rinviato al blocco 8** (decisione del committente, 11/12/2026, sulle misure di quel giorno). Con i dati di oggi
  non conviene: `dati/geo.json` pesa 157 KB compressi, di cui 63 gli edifici della città moderna (`GEO.city`, 2 040 edifici);
  il centro storico (`GEO.buildings`, 24 KB) si costruisce tutto alla partenza, l'uso del suolo (4 KB) serve a `Tiles.init`
  ovunque, gli alberi non hanno dati (nascono dal codice e dall'uso del suolo). A 240 m sarebbero 136 file da 331 byte
  compressi in media (a 480 m 47 file da 765 B, a 720 m 24 da 1,3 KB, il più grosso 12 KB): più intestazioni che dati. E
  tutta la città serve subito: `Raddrizza` (`rete.js`, prima dei riquadri), la minimappa, `Tiles.init` (castello e
  distribuzione nei riquadri), villette, Meninni, fiera, scuole e chiese della città, i monumenti della città in `main.js`.
  L'avvio è limitato dal processore (PC: «pronto» 2,9 s, città completa 4,3 s), non dalla rete: il guadagno massimo sarebbe
  circa 60 KB su 663 scaricati. Torna utile col blocco 8, quando i fogli CTR nuovi porteranno dati in zone proprie da
  caricare a richiesta: pacchi di 3 × 3 riquadri con un indice (`dati/riquadri/indice.json`, impronta di ogni pacco) versionato
  da `precarica.mjs`, numero d'ordine originale di ogni edificio (è il seme), riquadri costruiti solo a pacco arrivato,
  `later` che aspetta i pacchi del suo rettangolo, teletrasporto che attende i pacchi entro 420 m, mongolfiera che chiede
  quelli del giro appena scelta.
- **Blocco 4 fatto** (11/12/2026, branch `fase4-4-scarico`). La misura (`tools/test/memoria.mjs`) ha trovato che l'85 % della
  memoria erano le copie in memoria delle geometrie di riquadri e celle, che Three.js tiene dopo l'invio alla scheda e nessuno
  rilegge. Passo 2: copie liberate dopo l'invio (`rilasciaCopie`, `&copie` per le prove, ricarica dopo la perdita del contesto
  WebGL); passo 3: le celle spente mandate alla scheda appena chiuse (`Celle._invia`). Memoria JavaScript dopo la pulizia: PC
  324 → 87 MB, telefono 303 → 85 (tetto 150); triangoli, draw call, fps e tempi d'avvio invariati; `impronta` identica salvo il
  contatore delle geometrie sulla scheda. Numeri in `docs/DESIGN.md`, sezione 8.
- **Piano di riserva del blocco 4 (non fatto, decisione del committente)**: scarico dalla scheda video delle parti solo da vicino
  dei riquadri lontani fuori dal centro storico (60–80 MB in una vista tipica): geometria con le sole parti lontane rifatta dai
  dati oltre 900 m (PC) / 700 m (telefono) con `geometry.dispose()` di quella intera; ricostruzione sotto gli 800 m in sottofondo
  nei 7 ms di `buildSome` (2,9 ms in media, 22 al massimo, in due metà su due fotogrammi); teletrasporto che ricostruisce entro
  560 m durante la dissolvenza; esclusi i riquadri con strati preparati (`builderAt`, `later`, luoghi) e le celle. Si attiva
  solo se sui telefoni veri la memoria non basta o con l'espansione della mappa nel blocco 8.
- **Blocco 5 fatto** (11/12/2026, branch `fase4-5-dtm-analisi`, sola lettura: `dati/` e `src/` intatti). Licenza IODL 2.0 verificata
  sulla scheda dei metadati (EPSG:32633, titolare Regione Puglia). `tools/dtm_puglia.py` porta i `.asc` nelle coordinate del
  diorama e li confronta con Copernicus, con la quota di oggi del terreno disegnato (`tools/test/terreno-diorama.mjs`) e coi cigli;
  rapporto e immagini in `tools/test/shots/` (`rapporto-dtm.md`, `dtm-*.png`, fuori da git). Risultati in `docs/DESIGN.md`, 3b: `quota0`
  358 m alta di circa 6 m (DTM 351,7 m alla Cattedrale), canyon vero profondo 50–59 m contro 38, altopiano e versante ovest del diorama
  troppo alti, testate del ponte −19 m contro −5 m, DTM più basso di Copernicus di 4–5 m sotto i tetti. Copertura 68 % (nord fino a +920).
- **Decisione del committente per il blocco 6 (11/12/2026): ibrida.** Dal DTM `quota0` (circa 352 m), quote dell'altopiano, fondo del
  canyon (`riverY`), profilo delle pareti, versante ovest e sud-ovest, quote delle testate del ponte. Cigli, falesie e muraglioni restano
  vincoli geometrici (linee di taglio verticale) adattati alle nuove quote. Raccordo morbido verso Copernicus oltre nord +920 fino ai fogli
  nord (blocco 8). Da preservare: vie entro il 18 %, appoggi del ponte, grotte rupestri, muraglioni; `simula`, `difetti`, `rasoio`
  verdi; passi piccoli con scatti prima e dopo.
- **Blocco 6 fatto** (12/12/2026, branch `fase4-6-dtm`, passi P0–P8): dettagli
  in `docs/DESIGN.md`, 3b. Scatti approvati dal committente il 12/12/2026. Prossimo: blocco 7 (istanze, `fase4-7-istanze`).
- **Blocco 7 fatto** (12/12/2026, branch `fase4-7-istanze`, passi P0–P5, in attesa dell'ok del committente per la PR): istanze per
  i balconi delle villette e per alberi e ulivi dei riquadri (`src/istanze.js`); gli altri gruppi restano fusi (guadagno sotto
  2 MB) o erano già istanze. Scheda video −52 MB sul PC e −36 sul telefono, copie in memoria −13 / −12 MB, draw call al massimo
  67 / 44, mondo identico (impronta: 1 pixel di 1/255). Dettagli in `docs/DESIGN.md`, sezione 8. Prossimo: blocco 8.
- **Blocco 8 fatto** (12/12/2026, branch `fase4-8-espansione`, passi P0–P5 e P7; P6 scartato): viste «osprey-alto» e
  «osprey-fuori» nelle misure (P0); zolle descritte nei dati, `GEO.meta.elenco_zolle` (P1), e usate dal codice al posto dei
  confini cablati del Bosco e del P.I.P. (P2); fogli della Regione Puglia in `tools/fogli_puglia.py` e `GEO.meta.fogli`, 454131 e
  454144 previsti (P3); gancio per i dati divisi per zolla, `Dati.pronta`/`chiediZolla`, spento finché tutto sta in `geo.json`
  (P4, quel che serve oggi del blocco 3); livello «molto lontano» dei riquadri oltre 900 / 700 m (P5): dal V-22 410k → 368k
  triangoli sul PC e 257k → 234k sul telefono, «alta» 492k → 458k e 329k → 300k, draw call invariate, scheda +2–3 MB.
  **P6 scartato**: nebbia e camera più larghe col V-22 in quota (×1,5 e ×1,25) portavano le draw call di «osprey-alto» a 103 e
  88 (tetto 90) per un guadagno visivo minimo. Prove finali verdi: `simula` (0 problemi, 0 case e 0 dettagli sulla strada),
  `interazioni`, `pages`, `prestazioni` e `memoria` (`*-finale-b8`). Dettagli in `docs/DESIGN.md`, 1b, 2b e 8.
- **Budget ritarato a fine fase** (decisione del committente, 12/12/2026): 500 000 triangoli sul PC e 360 000 sul telefono
  (provvisorio, da confermare su un telefono vero), draw call 90 / 70 invariate. Con le facciate del centro ferme tutte le viste
  ci stanno (massimi 458k «alta» e 352k «centro»).
- **Fase 4 conclusa** il 12/12/2026 (col blocco 8 in attesa della PR). Coda dopo la fase 4 in `docs/DA_FARE.md`.
- Prima del blocco 6 (11/12/2026): Decisione del committente (11/12/2026): le facciate vicine non si
  toccano ora; si prosegue coi blocchi 6, 7 e 8 (col 3 dentro) e solo dopo si valuta se limare altro o ritarare il budget.
