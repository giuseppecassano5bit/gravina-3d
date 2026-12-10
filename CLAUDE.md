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

Il testo completo, con le eccezioni approvate, è in `docs/VINCOLI.md`: **vale tutto**. Prima di toccare vie, percorsi a piedi,
mezzi, suoni, schede, luoghi speciali o interfaccia, leggi lì la parte che riguarda ciò che cambi. Sempre validi:

> **Branch `refactor/v2-moduli` (decisione del committente del 10/12/2026)**: qui il file unico è superato. Il diorama
> diventa moduli ES nativi (`src/`) più dati in `dati/` caricati con `fetch()`, senza build, serviti da GitHub Pages così
> come sono; in locale si apre da un server (`npm run serve` in `tools/test`). Dettagli in `docs/VINCOLI.md`. Il resto dei
> vincoli vale invariato; questo file si riscrive alla fine della fase 1 del refactor.

- Un unico file `index.html` (Three.js da CDN), low-poly, `flatShading`, tutto procedurale; nessun modello, texture o dato caricato a runtime. *(Su `refactor/v2-moduli`: vedi la nota sopra.)*
- Solo vie reali; non inventarne. `GEO` non si modifica a mano.
- Niente sulla carreggiata: `npm run simula` verde (0 problemi, 0 case, 0 dettagli sulla strada); giro senza vicoli ciechi.
- **Ogni casa coi suoi dettagli veri** (Earth 3D + Street View o foto del committente): colore, piani, finestre, balconi,
  piano terra com'è; niente a caso, niente muri ciechi per comodità; fonte annotata, altrimenti «non verificato».
  Per le facciate usa la skill `rileva-facciata` (`.claude/skills/rileva-facciata/SKILL.md`).
- Musica e suoni solo generati dal codice. Nelle schede solo fatti verificati, con la fonte nel README.
- Unico credito Giuseppe Cassano; attribuzioni ODbL e Copernicus sempre visibili; nessuna pubblicità.
- Budget: 400 000 triangoli e 90 draw call su PC, 250 000 e 70 su telefono; 60 fps.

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
