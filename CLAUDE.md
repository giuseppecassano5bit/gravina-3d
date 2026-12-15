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

Dal refactor v2 (fase 1, dicembre 2026) il diorama non è più un file unico: `index.html` è solo la pagina, il codice sta in
moduli ES nativi in `src/`, i dati in `dati/` caricati con `fetch()`. Nessuna build: GitHub Pages serve i file così come sono.

| File | Contenuto |
|---|---|
| `index.html` | la pagina: meta SEO/OG, JSON-LD, HTML dell'interfaccia, import map di Three.js, precaricamento (generato), `<script type="module" src="./src/main.js">` |
| `src/stile.css` | tutto il CSS |
| `src/main.js` | avvio e ciclo principale (vecchia sezione 13); importa tutti gli altri moduli |
| `src/config.js`, `util.js`, `geo.js`, `dati.js` | configurazione (0), utilità (1), geografia (2), caricamento dei dati e dati curati (3: `Dati`, `DATA`, `LANDMARKS`, `START`) |
| `src/terreno.js`, `rete.js`, `mondo.js`, `edifici.js`, `paesaggio.js`, `riquadri.js`, `bosco.js` | il mondo (sezioni 4, 5, 6, 6b, 6c, 6e, 6f) |
| `src/alveo.js`, `campi.js` | a nord-ovest e a sud: alveo e acqua del torrente fra le sponde della CTR; campi della CTR letti dallo shader (`docs/DESIGN.md` 2b-bis) |
| `src/cimitero.js`, `cave.js`, `tufara.js` | a sud, dalla CTR: cappelle del cimitero; pareti delle cave di tufo; ruderi, gradoni e alberi della Tufara, macchia del Parco di Bruno (`docs/DESIGN.md` 2b-bis) |
| `src/canyon-nord.js` | dal Ponte Acquedotto allo Stadio: muri di Via giudice Montea e muri CTR attorno al ponte e sulla sponda ovest, sentieri, boschi della CTR, Pineta, siepi, terrazze e conca di Parco Robinson, gradoni di roccia |
| `src/luoghi-bosco.js`, `querceto.js` | Bosco Difesa Grande: Area Quercus, masseria e Torrente Pentecchia nella mesh dei riquadri; circa 6 000 alberi in istanze compatte scaricabili (`docs/DESIGN.md`, «Il bosco reale») |
| `src/parco.js`, `muri.js` | Parco di Bruno: muro di cinta, ingresso ad arco, bosco fitto; attrezzi comuni per muri di cinta e arcate (anche cimitero e ponte della SP 243) |
| `src/celle.js`, `istanze.js` | celle da 60 m dei dettagli solo da vicino (fase 4, blocco 2) e istanze dei pezzi molto ripetuti: balconi delle villette, alberi e ulivi dei riquadri (blocco 7) |
| `src/details/` | i luoghi (6d): `index.js` è il nucleo di `Details` (build, prospetti, attrezzi comuni, tabelle condivise), un file per luogo (`chiese.js`, `villa.js`, `meninni.js`, `villette.js`…), `tutti.js` unisce i metodi dei luoghi a `Details` |
| `src/mezzi/` | mezzi, mongolfiera, Osprey, figurina, conducente e volo (7, 8) |
| `src/camera.js`, `scena.js` | camera (9); scena, luci, cielo e qualità adattiva (12) |
| `src/ui/` | minimappa, mappa della pausa, interfaccia e testi in due lingue (10, 11, `I18N`) |
| `src/audio/` | radio, suoni del bosco, bruciatore e Osprey, passi, motori (11b–11e) |
| `dati/geo.json` | `GEO`, **generato** da `tools/genera_dati.py`: non modificarlo a mano. Il diorama è fatto di zolle (città, P.I.P., Bosco e vivaio) in `GEO.meta.zolle`, descritte in `GEO.meta.elenco_zolle` (tipo, scala, file dei dati; fase 4, blocco 8) |
| `dati/quote.json` | griglia delle quote a 30 m, **generata** da `tools/genera_dati.py` (`GEO.dem`) |
| `dati/zolle/<id>.json` | edifici e griglie a 15 m di ogni zolla (`DATA.city()`, `GEO.fini`), **generati** da `tools/zolle.py` (lo chiama `genera_dati.py`): non modificarli a mano (`docs/DESIGN.md` 1b) |
| `dati/opere.json` | quote del ferro di ogni tratto di binario, ponti, trincee e testate dei ponti delle vie, **generate** con `tools/opere.py`: criterio ed `ECCEZIONI` stanno lì (`GEO.rails`, `GEO.testate`) |
| `dati/ctr.json`, `earth-tetti.json` | altezze CTR e colori dei tetti, generati da `tools/ctr_puglia.py` e `tools/earth_tetti.py` |
| `dati/ctr-zone.json` | zone dove vale l'altezza CTR, curate a mano |
| `dati/edifici.json` | edifici del centro storico misurati uno per uno (gronda, tetto, quota), curati a mano |
| `dati/prospetti.json` | le facciate rilevate su Street View (`PROSPETTI`), una riga per fronte con `fonte` e `nota`: si aggiungono con la skill `rileva-facciata` |
| `dati/case-foto.json` | tinte, tetti e aperture delle case su ponte e Belvedere, **generato** da `tools/foto_case.py` (Foto 4 del committente, in `riferimenti/`) |
| `tools/genera_dati.py` | pipeline dei dati reali (Overture Maps, OSM via Overpass, quote DTM e Copernicus → `dati/geo.json`, `quote.json`, `opere.json`); per le quote servono i fogli `<foglio>_asc.zip` e `_ctr.zip` nei Download |
| `tools/precarica.mjs` | versioni `?v=` dei dati e precaricamento in `index.html`: da rilanciare dopo ogni cambio di dati o di import (gli strumenti che scrivono `dati/` lo fanno da sé) |
| `tools/spezza.mjs` | lo script che ha diviso il vecchio monolite (rieseguibile su un monolite rimasto indietro, `--da FILE`) |
| `tools/test/` | prove Playwright: `simula` (anche il giro della mongolfiera e la guida in streaming), `scarico` (riquadri scaricati e rifatti identici, viste alte, volo veloce, memoria della scheda), `richiesta` (zolla a richiesta), `interazioni`, `pages` (come su GitHub Pages, sotto `/gravina-3d/`), `impronta` (il mondo identico dopo un cambio di struttura), `foto`, `prestazioni` (GPU vera: peso dei file, triangoli, draw call, tempi; anche dal V-22 in volo, scatti con `osprey`), `difetti`, `snap` (viste rapide di un luogo o di una facciata, con foglio di contatto), `canyon-nord` (viste fisse dal ponte allo Stadio, `--foglio prima dopo`), `giunture` (fessure fra riquadri), più `vista`, `zenit`, `confronto`, `valuta`, `vetrina` per lo sviluppo e `anteprima` per `og-image.jpg` |
| `og-image.jpg`, `sitemap.xml` | anteprima per i social (1200×630) e mappa del sito per Google: file separati, il diorama non li usa |
| `docs/DESIGN.md` | documento di progetto aggiornato, con le decisioni aperte |
| `docs/DA_FARE.md` | **resoconto di cosa resta da fare**: leggilo a inizio lavoro |
| `docs/PACCHETTI.md` | facciate in blocco: pacchetti di screenshot per tratto di via (`tools/pacchetto.mjs`, `facciata.mjs fronti` e `aggiungi-blocco`) |
| `docs/LAVORARE_IN_LOCALE.md` | installazione sul PC e flusso di lavoro |
| `README.md` | panoramica, comandi, dati, licenze e **fonti** delle schede |

I commenti nel codice citano ancora le «sezioni» (6d, 11e…): sono le vecchie sezioni del file unico, e ogni modulo dice in
testa da quale sezione viene.

## Vincoli non negoziabili

Il testo completo, con le eccezioni approvate, è in `docs/VINCOLI.md`: **vale tutto**. Prima di toccare vie, percorsi a piedi,
mezzi, suoni, schede, luoghi speciali o interfaccia, leggi lì la parte che riguarda ciò che cambi. Sempre validi:

- **Moduli ES nativi + dati in JSON, senza build** (decisione del committente del 10/12/2026): `index.html` più `src/` e
  `dati/`, serviti così come sono da GitHub Pages; Three.js da CDN con l'import map; percorsi sempre relativi (il sito sta
  sotto `/gravina-3d/`); in locale si apre da un server, non da `file://`. Low-poly, `flatShading`, tutto procedurale; i soli
  file caricati a runtime sono i nostri JSON di dati (niente modelli, texture o servizi esterni). Eccezione approvata
  l'11/12/2026 (blocco E della fase 3: loader e pilota Quattro Fontane fatti): `.glb` compressi con Draco per i soli landmark,
  **originali fatti in Blender** da script senza interfaccia (`tools/blender/`, `src/landmark.js`, `docs/VINCOLI.md`).
- Solo vie reali; non inventarne. `dati/geo.json` non si modifica a mano.
- Niente sulla carreggiata: `npm run simula` verde (0 problemi, 0 case, 0 dettagli sulla strada); giro senza vicoli ciechi.
- **Ogni casa coi suoi dettagli veri** (Earth 3D + Street View o foto del committente): colore, piani, finestre, balconi,
  piano terra com'è; niente a caso, niente muri ciechi per comodità; fonte annotata, altrimenti «non verificato».
  Per le facciate usa la skill `rileva-facciata` (`.claude/skills/rileva-facciata/SKILL.md`).
- Musica e suoni solo generati dal codice. Nelle schede solo fatti verificati, con la fonte nel README.
- Unico credito Giuseppe Cassano; attribuzioni ODbL, Copernicus e DTM Regione Puglia (IODL 2.0) sempre visibili; nessuna pubblicità.
- Budget (ritarato a fine fase 4, 12/12/2026): 500 000 triangoli e 90 draw call su PC, 360 000 e 70 su telefono (il tetto del
  telefono è provvisorio, da confermare su un telefono vero); 60 fps; 150 MB di memoria JavaScript dopo la pulizia. Le
  geometrie di riquadri e celle non tengono la copia in memoria dopo l'invio alla scheda: il codice non le rilegge, le prove
  che lo fanno usano `&copie` (`docs/VINCOLI.md`). I riquadri lontani si
  scaricano e si rifanno (`Tiles.stream`, `CONFIG.city.stream`): chi aggiunge geometrie a un riquadro fuori da `_begin`/`_finish`
  o dagli strati preparati deve reggere la ricostruzione identica (`node scarico.mjs`).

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
node memoria.mjs dopo            # memoria JavaScript per voce (geometrie, celle, cache, dati), dopo la pulizia
npm run pages                    # come su GitHub Pages: sotto /gravina-3d/, file 200, precaricamento, versioni dei dati
npm run impronta -- base         # prima di un cambio di struttura; poi `npm run impronta -- dopo`: il mondo deve restare IDENTICO
node difetti.mjs                 # difetti delle vie nei riquadri (GRAVINA_ROOT=cartella per un'altra copia del sito)
node rasoio.mjs                  # case tagliate, sospese o con la gronda tutte a filo (shots/rasoio/foglio.png)
node ../edificio.mjs mostra E N  # correzione per edificio in dati/edifici.json (imposta/rimuovi/controlla)
npm run snap -- --place duomo    # viste rapide di un luogo (--facciata N per una riga di prospetti.json, --lista per gli id)

# vedere il diorama (da file:// non parte: moduli e dati vogliono un server)
npm run serve                    # in tools/test: http://localhost:3000/ (con -- --base /gravina-3d/ come su Pages)
npx serve .                      # in alternativa, dalla radice del progetto

# dopo aver cambiato a mano dati/*.json o gli import di src/
node tools/precarica.mjs         # versioni ?v= dei dati e modulepreload in index.html

# rigenerare i dati (serve Internet; di solito non serve); scrivono dati/*.json e chiamano tools/precarica.mjs
python -m venv .venv
# macOS/Linux: .venv/bin/pip …   ·   Windows: .venv\Scripts\pip …
.venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/genera_dati.py --anteprima tools/anteprima.png
```

Debug nel browser: `?debug` in fondo all'indirizzo (per esempio `http://localhost:3000/?debug`) espone `window.gravina` (`advance`, `placeAt`,
`useVehicle`, `pause`, `resume`, `goTo`, `rig`, `driver`, `Radio`, `CONFIG`, `Buildings`, `Details`,
`Scenery`…). A piedi: `driver.onFoot`, `driver.car` (dove aspetta il mezzo); camera libera:
`rig.drag(dx, dy)`, `rig.zoom(f)`, `rig.follow()`.
Guarda sempre gli screenshot prima di dire che una modifica è finita.

## Come si lavora

- Lavora su un branch (`git switch -c nome-breve`), commit piccoli con messaggi in italiano.
- Un modulo usa un nome di un altro solo importandolo: aggiungi l'`import` in testa (e l'`export` in fondo al file che lo
  dichiara); dopo un nuovo import o un nuovo file in `src/` lancia `node tools/precarica.mjs`. Codice che gira mentre il modulo
  si carica (fuori dalle funzioni) può usare solo moduli già valutati: meglio tenerlo dentro `init()` o `build()`.
- Prima di unire su `main`: `npm run simula`, `npm run interazioni` e `npm run pages` verdi, screenshot guardati.
- Il sito pubblico è **GitHub Pages dal branch `main`**:
  https://giuseppecassano5bit.github.io/gravina-3d/ (si aggiorna da solo dopo ogni push su main).
- Quando l'utente approva una fase: pull request verso `main` e unione (con `gh pr create` e
  `gh pr merge`, oppure dal sito di GitHub). Fermati per il feedback alla fine di ogni fase.
- Aggiorna `docs/DA_FARE.md`, `docs/DESIGN.md` e il README quando cambi qualcosa di rilevante.
