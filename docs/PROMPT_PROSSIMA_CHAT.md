Riprendiamo il progetto Gravina 3D (cartella reverse enginering/gravina-3d). Rispondi sempre in italiano.

**Il blocco 7 (istanze) è chiuso**: approvato dal committente il 12/12/2026, PR da `fase4-7-istanze` verso `main` aperta e, quando
leggi questo, già unita su GitHub. Per partire:
1. Riallinea `main` (`git switch main && git pull`), cancella il branch locale `fase4-7-istanze` e, col mio ok, quello remoto;
   controlla che GitHub Pages sia aggiornato (`quota0` 352, «© Regione Puglia», nessun errore in console).
2. Leggi CLAUDE.md, docs/VINCOLI.md, docs/PIANO_FASE4.md (riga del **blocco 8** e, in «Stato», il **rinvio del blocco 3** con le
   misure dell'11/12/2026), docs/DESIGN.md sezioni 1b e 8 (paragrafi «Memoria» e «Istanze») e le prime righe di docs/DA_FARE.md.
3. Crea il branch **`fase4-8-espansione`** da `main`.

**Blocco 8, predisposizione all'espansione** (solo struttura, mondo identico, nessuna area nuova senza il mio ok): zolle e riquadri
descritti nei dati, livello «molto lontano» per il volo libero del V-22, posto pronto per i fogli CTR 454131 e 454144 (città moderna a
nord, P.I.P.). **Dentro c'è la valutazione dei dati a riquadri rimandata dal blocco 3**: rifai le misure (peso di `dati/geo.json` per
voce, file per riquadro a 240/480/720 m, chi usa subito tutta la città, tempi di «pronto» e «completo») e dimmi se con l'espansione
conviene dividere i dati pesanti in `dati/riquadri/i_j.json`, o se resta meglio il file unico.

Prima di toccare `src/` fammi un'analisi quantitativa e un piano a passi piccoli (P0…), con per ogni passo file, rischio e prove
(`impronta` identica, `simula`, `interazioni`, `pages`, `prestazioni`, `memoria`), e aspetta il mio ok. Misure di partenza da prendere
su `main` prima di cambiare (`prestazioni`, `memoria`, `impronta`); i riferimenti del blocco 7 sono in `tools/test/shots/`
(`prestazioni-dopo-b7`, `memoria-dopo-b7`, `impronta-dopo-b7`).

Niente push automatici, non toccare i branch del 9 dicembre, non committare .claude/worktrees/, .codegraph/, .graphifyignore. Commit
piccoli in italiano. A ogni stop dammi tu il prompt per la nuova chat (aggiorna questo file).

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
