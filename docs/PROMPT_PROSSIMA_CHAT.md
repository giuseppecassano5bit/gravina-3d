Riprendiamo il progetto Gravina 3D (cartella reverse enginering/gravina-3d), branch `main`. Rispondi sempre in italiano.

PRIMA DI TUTTO: `git fetch --prune`, `git switch main`, `git merge --ff-only origin/main`; controlla che la PR del blocco 5
(`fase4-5-dtm-analisi`) sia unita; se non lo è, fermati e chiedimelo. Se è unita, elimina il branch `fase4-5-dtm-analisi` (locale ed
eventuale remoto) e verifica che GitHub Pages si sia aggiornato (`gh run list --limit 3`). Poi leggi: CLAUDE.md, AGENTS.md,
docs/VINCOLI.md, docs/PIANO_FASE4.md (per intero), docs/DESIGN.md (sezione 3 «Il canyon», in particolare 3b «Il DTM della Regione
Puglia», e sezione 8) e le prime righe di docs/DA_FARE.md. Python: `python3` di sistema con numpy, pyproj, tifffile, imagecodecs e
Pillow (le immagini e il rapporto del blocco 5 si rigenerano con `python3 tools/dtm_puglia.py tutto`, ~35 s; la tessera Copernicus
sta in `tools/.cache/dem/`; i DTM in `~/Downloads/454132_asc.zip` e `454143_asc.zip`).

Stato: **fase 4 in corso** (`docs/PIANO_FASE4.md`). Blocchi 1, 2, 4 e 5 su `main`; il blocco 3 è rinviato dentro il blocco 8. Il
blocco 5 (11/12/2026, sola lettura) ha confermato la licenza (IODL 2.0, EPSG:32633, attribuzione nel README) e misurato: `quota0` 358 m
è alta di circa 6 m (DTM 351,7 m alla Cattedrale), il canyon vero è profondo 50–59 m (il diorama 38), `riverY` circa 5 m troppo alto,
altopiano e versante ovest/sud-ovest del diorama troppo alti (oltre +20 m a sud-ovest), testate del ponte a −19 m contro −5 m; il DTM
copre il 68 % dell'area (nord fino a +920). Triangoli ancora sopra il tetto in alcune viste: decisione mia, si prosegue col piano.

Ora il **blocco 6, DTM nel diorama**, sul branch nuovo `fase4-6-dtm` da `main`, con l'**impostazione ibrida** che ho scelto:
- dal DTM: `quota0` ricalibrata (circa 352 m, così Cattedrale e altopiano restano vicino allo zero), quote dell'altopiano, fondo del
  canyon (`riverY`), profilo delle pareti, versante ovest e sud-ovest (Botromagno), quote delle testate del ponte (il ponte riprende
  il salto vero rispetto a Cattedrale e torrente);
- cigli (`GEO.rims`), falesie (`GEO.cliffs`) e muraglioni (`GEO.walls`) restano **vincoli geometrici**, linee di taglio verticale,
  adattati alle nuove quote: la maglia di 8 m da sola smusserebbe pareti e muri;
- oltre il bordo nord del DTM (nord +920) un raccordo morbido verso Copernicus, fino ai fogli nord del blocco 8;
- da preservare: vie entro il 18 %, appoggi del ponte, grotte rupestri, muraglioni; `simula`, `difetti`, `rasoio`, `interazioni` e
  `prestazioni` verdi; scatti prima e dopo da farmi approvare; `dati/geo.json` si rigenera solo con `tools/genera_dati.py`.
Il cambio di `quota0` tocca ogni quota assoluta (`riverY`, `GEO.dem`, `GEO.centro`, `ctr.json`, costanti con quote in `src/`): prima
di scrivere codice proponimi il taglio in passi piccoli (commit piccoli) e aspetta il mio ok. Il mondo cambia apposta: `impronta`
non sarà identica, quindi per ogni passo dimmi cosa deve cambiare e cosa no. Documenti: DESIGN 3, VINCOLI, README (attribuzione visibile nel
diorama quando il DTM entra), DA_FARE.

Gli altri landmark `.glb` (10–15) restano in coda: si fanno quando li scelgo, uno script per monumento.
Facciate (quando le riprendiamo): modalità a pacchetto di `docs/PACCHETTI.md` e skill `rileva-facciata`; un dettaglio nuovo
che serve solo da vicino va nelle celle (`Details.minore`), mai un monumento.
Promemoria: quando si attiva la zona CTR di e 0.8 n -30.9, abbassare quella casa a ~8 m in `dati/edifici.json`.

Niente push automatici, non toccare i branch del 9 dicembre, non committare .claude/worktrees/, .codegraph/,
.graphifyignore. Commit piccoli in italiano. A ogni stop dammi tu il prompt per la nuova chat (aggiorna questo file).

---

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
