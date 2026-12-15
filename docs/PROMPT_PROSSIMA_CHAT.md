# Prompt per la prossima chat: chiusura di `canyon-nord-ponte`

Progetto Gravina 3D, cartella `gravina-3d`, branch `canyon-nord-ponte` (locale, né push né PR). Rispondi in italiano, conciso. Passi 1–8 fatti:
dopo `3c4382b` i tre ritocchi approvati il 15/12/2026 sono nei commit `d21f4d0` (muri e sentiero a nord del ponte, elenchi di finestre e balconi
liberati dopo l'avvio), `f9c0292` (rampa e pianoro della sponda ovest), `7b604e5` (Parco Robinson, conca e case). Documenti in `docs/DESIGN.md`,
`DA_FARE.md`, `VINCOLI.md` (deroga estesa alle case sulla conca), README e CLAUDE.md.

- **Limiti del committente**, rispettati dopo ogni commit: 98 MB di memoria JS nel giro di `scarico` (ora 95–97 PC, 86–88 telefono), 75 draw call
  PC (ora 75), 360 000 triangoli telefono «centro» (ora 354 373; paracadute non servito).
- **In attesa**: l'ok del committente a push e PR verso `main` (numeri finali e scatti prima/dopo in `docs/DA_FARE.md`). Dopo: `bosco-reale`.

---

(Dopo `canyon-nord-ponte`)

# Prompt per la prossima chat: `bosco-reale`

Progetto Gravina 3D, cartella `gravina-3d`. Rispondi in italiano, conciso. Il branch `canyon-sud-cimitero` è approvato; si passa a **`bosco-reale`**,
ultima tappa della roadmap. Leggi `CLAUDE.md`, `docs/VINCOLI.md`, la cima di `docs/DA_FARE.md` (anche le righe su `bosco-reale`) e `docs/DESIGN.md` 1b
(zolle e scarico) e la sezione «Bosco fitto».

**1. Controlli iniziali, prima di tutto**
- La PR di `canyon-sud-cimitero` è unita su `main`? (`gh pr list --state all --head canyon-sud-cimitero`). Se è ancora aperta, fermati e chiedi: non unirla da solo.
- Dopo l'unione: `main` locale aggiornato, branch `canyon-sud-cimitero` eliminato in locale e su GitHub (solo quello), deploy di Pages riuscito
  (`gh run list`), `npm run pages` verde e sito pubblico aperto senza errori. Poi `git switch -c bosco-reale` da `main`.

**2. Numeri di partenza** (14/12/2026, da non peggiorare)

| | PC | Telefono | Limite |
|---|---|---|---|
| Draw call, massimo («accelerata», «osprey-alto») | 75 | 49 | 75 (PC) |
| Memoria JS dopo la pulizia (`prestazioni`) | 87 MB | 83 MB | 100 MB |
| Triangoli «centro» | 456 888 | 348 054 | 500 000 / 360 000 |

`scarico`: 161 riquadri rifatti identici, 49 fissi, 0 pixel diversi; nel giro la memoria JS arriva a 96 MB sul PC e 86 sul telefono.

**3. Vincoli prioritari del piano**
- **Prima `Forest` scaricabile, poi gli alberi.** Oggi si costruisce all'avvio e resta sempre in memoria e nella scena (192 000 triangoli sul PC,
  104 000 sul telefono). Va caricato e scaricato a riquadri come la città, rifatto identico, misurato con `scarico.mjs` e `memoria.mjs`.
  Finché non è fatto, nessun albero in più.
- **Margine zero sulle 75 draw call del PC.** Vegetazione nuova solo nella mesh dei riquadri scaricabili, mai istanze fisse. `Forest` usa sei
  `InstancedMesh`: dividerle per riquadro moltiplicherebbe le draw call, il piano deve dire come evitarlo. Hard-stop sopra i limiti della tabella.
- **Fogli SIT Puglia a sud.** Oggi ci sono solo 454131, 454132, 454143 e 454144 (`tools/fogli_puglia.py`, zip nei Download). Verifica fin dove
  arrivano verso sud e quali altri fogli CTR e DTM servono per il Bosco Difesa Grande vero, che nel diorama sta in zolle a scala compressa.
  Dai al committente l'elenco esatto da scaricare: non inventare numeri di foglio né dati mancanti.

**4. Primo passo**: verifica in sola lettura e mini-piano (scarico di `Forest`, fogli, zolle, budget), poi **fermati per l'approvazione**.

**Regole solite**: solo dati reali, il resto «indicativo»; niente sulla carreggiata; `dati/*.json` mai a mano; commit piccoli in italiano; niente push né PR
senza il sì del committente; una sessione di Chromium alla volta; non toccare i branch del 9 dicembre, i file non tracciati (`.claude/worktrees/`,
`.codegraph/`, `.graphifyignore`) e `tools/.cache` (copia in `~/Documents/gravina-3d-backup-cache-2026-12-13`).

**Rimasto fuori**: le fosse delle cave a est oltre nord −1140 (serve allargare la zolla della città a sud); la prova su un telefono vero.

## (Sospeso) Programma delle facciate

Le righe qui sotto valgono quando si riprendono le facciate; dal refactor le righe si aggiungono con
`node tools/facciata.mjs aggiungi` in `dati/prospetti.json`, non più in `index.html`.

Riprendiamo il progetto Gravina 3D (cartella reverse enginering/gravina-3d), branch zona-villa. Rispondi sempre in italiano.

PRIMA DI TUTTO leggi: CLAUDE.md, docs/VINCOLI.md, docs/BRIEF_SUBAGENTI.md, le prime righe di docs/DA_FARE.md e questo file per intero.

## PROGRAMMA: SEI IL COORDINATORE, 3 SUBAGENTI IN PARALLELO FINO A ESAURIRE IL LIMITE

Lancia 3 subagenti (`Agent`, `general-purpose`, `isolation: "worktree"`, in background). Il committente chiede espressamente `model: "sonnet"` ed `effort: "high"` per tutti e tre. Non rifare tu le facciate. Ogni subagente ha una CODA in ordine di priorità e passa al punto successivo finché non li ferma il limite. Prima di lanciarli stabilisci i confini e scrivili nei prompt: due subagenti non toccano mai lo stesso muro.

- **A · Attorno a Sant'Agostino** (branch `agostino-resti`): 1) il palazzo bianco a est del giallo sulla piazzetta (il residuo più visibile: oggi lì c'è un corpo basso color crema che non corrisponde alla foto); 2) i palazzi bianco e ocra del lato sud di Piazza Pellicciari; 3) le altre tre pareti del chiostro e il fronte ovest del convento, per quel che si vede da Earth 3D; 4) confronto della piazzetta e ritocchi (posizioni dell'arredo, un lampione copre la finestra centrale della chiesa nello scatto da «6 Via S. Vito Vecchio»: controlla se è al posto giusto).
- **B · Via Fighera e Via Santa Cecilia** (branch `fighera-cecilia`): Fighera a est fino a (446,83) e a ovest fino a (288,0); Santa Cecilia: arco o passaggio coperto e resto della via.
- **C · Via Marconi verso nord**, poi le altre vie dell'ordine in DA_FARE (Via Libertà, Via Meucci, Via Borgo) (branch `marconi-nord`).

Dopo le vie: arredo interno della Villa (lampioni, panchine; non verificato) e chiusura della zona (`interazioni`, `prestazioni`).

## USO: SI CONSUMA TUTTO (richiesta del committente del 10/12/2026)

- Niente soglie: i subagenti lavorano finché non li ferma il limite. Il committente ha un ripristino gratuito delle finestre da usare entro il 10/12/2026: quando i limiti si esauriscono lo usa, poi scrive «continua» e tu riprendi i subagenti con `SendMessage` al loro agentId (non ne lanci di nuovi).
- All'avvio leggi percentuali e ora di azzeramento (`mcp__ccd_session_mgmt__get_usage`) e dimmele in una riga.
- Si committa dopo ogni palazzo: il limite può arrivare in qualsiasi momento. Unione, `simula` e documenti si fanno quando i subagenti hanno consegnato (anche dopo il ripristino).
- Tre subagenti in parallelo costano circa 55–60 punti della finestra di 5 ore e 8–9 punti della settimana in meno di un'ora.

## STATO

- Torre dell'orologio e villa: approvate, non toccarle.
- **`zona-villa` è stata pubblicata su `main` il 10/12/2026.** Un worktree nuovo si cava da `main`. Già fatti anche: palazzo bianco della farmacia, civici 34 e 38 di Via Fighera, Via Marconi lato ovest fino al palazzetto con le mensole: togliili dalle code qui sopra.
- Fatto e committato su `zona-villa` (10/12/2026): chiesa di Sant'Agostino con campanile, convento e chiostro; piazzetta davanti alla chiesa e palazzi attorno; residui del giro prima; prime case di Via Fighera, Santa Cecilia e Marconi. `simula` verde. `interazioni` e `prestazioni` non rieseguite.
- A fine lavoro: apri tu 1–2 `confronto-*.png` per subagente (un rapporto è un'affermazione, non una prova); unisci con `git merge --no-ff`; `node --check` sullo script principale; `npm run simula` in background (0/0/0, e `dettaglisullastrada` vuoto).
- REGOLA DEL COMMITTENTE: ogni volta che ti fermi dammi TU, subito, il prompt per la nuova chat (aggiorna questo file, committalo, riportane il testo in un blocco di codice).
- I worktree e i branch già uniti si puliscono solo con l'ok del committente.
- Lezioni nuove (10/12/2026): (a) niente sotto i 3,2 m che sporga sulla carreggiata, anche mensole e pennacchi: alza la quota o dichiaralo; (b) le righe di `PROSPETTI` stanno esattamente sui vertici della sagoma, altrimenti le finestre finiscono dentro il muro; dove i muri OSM sono a gradini usa i segmenti OSM; (c) un fronte sopra un arco si divide in tre righe, con `da` su quella centrale; (d) nei vicoli il pano è più vicino al muro di quanto dica OSM: tara un fattore di scala sulle cornici (0,6–0,75); (e) i confronti in coda sul lock conviene accodarli in uno script; ogni subagente usa una sottocartella sua dello scratchpad; (f) Earth inclinato: `earth.google.com/web/@lat,lon,350a,95d,35y,115h,55t,0r`.

Regola del committente (11/12/2026): conta il NUMERO e la FORMA di portoni, balconi e aperture (se in foto ci sono 2 portoni ne vanno 2; balconi quanti sono e come sono fatti, coerenti fra loro); le misure possono essere a grandi linee, non al millimetro. NON chiedere foto, indirizzi o spigoli al committente: non può farle. Gli screenshot di Street View li scatti tu nel Chrome vero (strumenti `claude-in-chrome`). Dove non vedi, scrivi «non verificato» e non inventare.

Metodo per ogni palazzo (collaudato su Viale Orsini 45–57):
1. Apri Street View nel Chrome: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=LAT,LON&heading=H&pitch=P&fov=90` (LAT = 40.8174 + n/111132, LON = 16.4134 + e/84132; il punto è davanti al muro, heading = verso il muro). Aspetta 5–6 s e leggi l'URL della scheda (`tabs_context_mcp`): la posizione vera del pano è dopo `@`, il panoid dopo `!1s`. Google sposta il punto sul pano più vicino (anche 7 m): usa quello vero. Con `browser_batch` fai navigate + attesa + screenshot `save_to_disk` (scale 0,6 per esplorare). Per ogni pano servono più scatti: pitch 10–18 (piano terra), 30–42 (piani alti), e heading ±40° per le due estremità del muro. Il pano è spesso a 3 m dal muro: i piani alti si vedono solo con pitch alto.
2. Copia le foto in `tools/.cache/<nome>/` (cartella ignorata da git).
3. `node tools/facciata.mjs lati E N` per le sagome; poi `raddrizza FOTO out.png --sv LAT,LON,H,P --cam E,N --a E,N --b E,N --alto 15` (la griglia a 1 m dà le posizioni lungo il muro; balconi e cornici sporgenti appaiono ingranditi: le mensole sono il punto affidabile). Con 2 o più ancore (spigoli di sagome OSM visibili) `--ancora` ricava la camera; con una sola lo dichiara. Convenzione verificata: fov 90 = verticale, focale = altezza/2.
4. Aggiungi la riga con `node tools/facciata.mjs aggiungi riga.js [out.png]` (finisce in `dati/prospetti.json`; schema nel campo `_nota` in testa al file). Una riga per palazzo vero, non per muro OSM; i muri senza riga hanno finestre inventate. Se il fronte supera la sagoma usa `alto` (+ `corpo`): la gronda dei dati è spesso più bassa del vero (a Viale Orsini 45–53 mancavano 6 m e le aperture alte venivano scartate).
5. CONFRONTO OBBLIGATORIO prima di tenere la riga: `cd tools/test && node confronto.mjs FOTO --pano LAT,LON,H,P --giorno --nome x --scala 0.8` (o `--cam E,N,H,P` se la camera è ricavata da ancore) e guarda l'immagine in `tools/test/shots/confronto-x.png`: stesso numero di aperture, stessi assi, stessi balconi, stesse altezze dei piani. Se no, correggi e rifai. Nessuna riga di PROSPETTI si committa senza questo confronto. `--giorno` schiarisce solo in parte: i colori sono indicativi.
6. A fine via: `cd tools/test && perl -e 'alarm 1500; exec @ARGV' npm run simula` (0 problemi, 0 case e 0 dettagli sulla strada; dura ~10 minuti: lancialo in background), aggiorna docs/DA_FARE.md (con i limiti: cosa non è verificato) e il README (fonti), commit piccolo in italiano. `interazioni` e `prestazioni` solo a fine zona (il telefono è già sopra budget: 427 000 triangoli su 250 000; ogni riga nuova costa, per le ringhiere sovrapposte controlla).

Limiti noti del costruttore di PROSPETTI: nessun tipo per ringhiere sopra il muro, torrette, cancelli ad arco; una cancellata si fa con `balconi: [[x0,x1,y,0]]` sovrapposti. Le facciate arretrate (come il 57) stanno sul filo della via: dichiaralo nel commento.

Vincoli sempre validi: index.html + moduli ES in src/ + dati in dati/ senza build, flatShading, tutto procedurale, dati/geo.json non si modifica a mano, niente sulla carreggiata, commit piccoli in italiano, nessun push su main, fonti nel README. Se hai un dubbio, chiedimi solo quello.
