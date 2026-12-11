# Piano della fase 4 (approvato dal committente l'11/12/2026)

Mappa a riquadri caricati a pezzi, DTM più fine, istanze e predisposizione all'espansione. Ordine: 1 → 2 → 3 → 4 (budget e
memoria) → 5 → 6 (DTM) → 7 (istanze) → 8 (espansione). Un branch da `main` e una PR per ogni blocco, ognuno col via libera del
committente; il piano sta nella PR del blocco 1. Commit piccoli in italiano, nessun push automatico.

## Punto di partenza (`tools/test/shots/prestazioni-e-dopo.json`, dopo il blocco E della fase 3)

- **PC** (tetto 400 000 triangoli, 90 draw call): «alta» 691 000, «mongolfiera» 632 000, ma anche «partenza» 604 000,
  «centro» 580 000 e «scacchi» 592 000; draw call 26–58.
- **Telefono** (tetto 250 000 e 70): «centro» 517 000, «alta» 503 000, «scacchi» 418 000, «pausa» 417 000; draw call 22–37.
- **Memoria JavaScript**: 337 MB sul PC e 306 sul telefono, contro un tetto di 150.
- Nei riquadri lo strato `edifici` vale 1 358 000 triangoli. Ipotesi da verificare nel blocco 1: le case del centro storico
  (`pre.edifici`) stanno nella parte **comune** ai due livelli di dettaglio (`s3–s4` in `Tiles._finish`), quindi si disegnano
  piene fino al cambio di livello (560 m sul PC, 420 sul telefono, `CONFIG.city.lod`) e anche oltre.
- DTM della Regione Puglia (`~/Downloads/454132_asc.zip`, `454143_asc.zip`): griglia ASCII a 8 m, 2008, UTM 33N, solo
  terreno (Copernicus GLO-30 è un DSM con case e alberi). Licenza da confermare prima del blocco 5.

## Blocchi

| Blocco | Branch | File toccati | Rischio per il mondo | Prove | Documenti |
|---|---|---|---|---|---|
| **1 · Misure di dettaglio** (sola lettura): triangoli per vista divisi per sorgente (terreno, vie, muri, tetti, aperture, prospetti, dettagli, alberi…) e per riquadro | `fase4-1-misure` (con questo piano) | `tools/test/prestazioni.mjs`, contatori di `src/riquadri.js` leggibili con `?debug` | nessuno | `impronta` identica, `prestazioni` | DESIGN 8, DA_FARE |
| **2 · LOD delle case del centro storico**: versione lontana di `pre.edifici` (senza aperture in rilievo né torrini, tetti semplificati) e distanze di cambio regolate con le misure; **quanto tagliare lo decide il committente sui numeri del blocco 1** | `fase4-2-lod-centro` | `riquadri.js`, `edifici.js`, `details/index.js`, `config.js` | medio: meno dettaglio da lontano, possibile «salto» di livello; da vicino identico | `impronta` (viste vicine), `prestazioni` prima/dopo, `simula`, `interazioni`, `foto` alta e mongolfiera | DESIGN 8, VINCOLI (budget), DA_FARE |
| **3 · Dati a riquadri**: i dati pesanti (edifici, uso del suolo, alberi) divisi in `dati/riquadri/i_j.json` e caricati quando servono; la rete delle vie resta intera (guida e giro usano tutto il grafo) | `fase4-3-dati-riquadri` | `tools/riquadri_dati.mjs` (nuovo), `dati.js`, `riquadri.js`, `tools/precarica.mjs`, `tools/test/pages.mjs` | medio: struttura, mondo identico | `impronta` identica, `pages`, `simula`, `interazioni`, `prestazioni` (avvio, peso) | DESIGN 1b e 8, CLAUDE.md |
| **4 · Scarico dei riquadri lontani**: oltre un raggio la geometria si libera e si ricostruisce al ritorno (memoria) | `fase4-4-scarico` | `riquadri.js`, `main.js` | medio: scatti alla ricostruzione, da tenere nel budget di ms | `prestazioni` (memoria, compiti lunghi), `simula`, `interazioni` (teletrasporto) | DESIGN 8 |
| **5 · DTM, analisi** (sola lettura): i `.asc` nelle coordinate del diorama, confronto con Copernicus e coi cigli a mano, immagini e differenze. **Prima: licenza confermata** sul SIT Puglia | `fase4-5-dtm-analisi` | `tools/dtm_puglia.py` (nuovo), immagini in `shots/` | nessuno | — | DESIGN 3 (bozza), README (fonte, licenza) |
| **6 · DTM nel diorama**: guida al posto di Copernicus su centro storico e gravina; cigli, ponte, muraglioni e limitatore delle pendenze restano | `fase4-6-dtm` | `tools/genera_dati.py` → `dati/geo.json`, `terreno.js` | alto: il terreno cambia apposta (vie entro il 18%, testate del ponte, rupestri) | `simula` verde, `difetti`, `rasoio`, `interazioni`, `prestazioni`, scatti prima/dopo da approvare | DESIGN 3, VINCOLI, README e attribuzione visibile se la licenza la chiede |
| **7 · `InstancedMesh`**: lampioni, vasi, balconi ripetuti, arredo di `VIE_ARREDO`, alberi del centro storico. Criteri per scegliere i gruppi: triangoli, draw call **e memoria** (sul telefono le draw call hanno margine, 22–37 su 70, mentre la RAM è al doppio del tetto): si istanzia un gruppo solo se cala la memoria o i triangoli senza sforare le draw call | `fase4-7-istanze` | `details/index.js`, `edifici.js` (`Balconi`), `riquadri.js` | basso-medio: mondo identico, draw call in più per gruppo | `impronta` (pixel), `prestazioni` prima/dopo per gruppo (triangoli, draw call, memoria), `simula` | DESIGN 8 |
| **8 · Predisposizione all'espansione**: zolle e riquadri descritti nei dati, livello «molto lontano» per il volo libero del V-22, posto pronto per i fogli CTR 454131 e 454144 (città moderna a nord, P.I.P.); solo struttura, nessuna area nuova senza l'ok del committente | `fase4-8-espansione` | `config.js`, `mondo.js`, `riquadri.js`, `mezzi/`, `genera_dati.py` | basso: mondo identico | `impronta`, `simula`, `interazioni`, `pages`, `prestazioni` (vista dal V-22) | DESIGN 2b e 9, DA_FARE |

Il blocco 5 è in sola lettura: può andare in parallelo appena la licenza è confermata. Il promemoria della casa a e 0.8 n -30.9
(abbassarla a ~8 m quando si attiva la sua zona CTR) resta in coda: nessun blocco della fase 4 attiva quella zona.

## Stato

- **Blocco 1**: in corso (branch `fase4-1-misure`).
