# Prove automatiche

```bash
cd tools/test
npm install
npm run simula          # un'ora di guida simulata: nessun blocco, nessun vicolo cieco, nessun errore
npm run interazioni     # come un visitatore: mezzo, partenza, pausa, minimappa, teletrasporto, cambio mezzo
npm run foto            # screenshot delle scene principali in tools/test/shots/
node foto.mjs mobile        # le stesse scene su un telefono in verticale
node foto.mjs orizzontale   # e in orizzontale
```

Per vedere il diorama nel browser (dal refactor v2 non si apre più col doppio clic: moduli e dati non si caricano da
`file://`) c'è un server locale senza dipendenze:

```bash
npm run serve                          # http://localhost:3000/
npm run serve -- --base /gravina-3d/   # lo stesso percorso di GitHub Pages: http://localhost:3000/gravina-3d/
```

L'immagine di anteprima per i social e i motori di ricerca (`og-image.jpg` nella radice,
1200×630, al massimo 150 KB) si rigenera con:

```bash
npm run anteprima                                  # riscrive ../../og-image.jpg (serve la rete per i caratteri)
node anteprima.mjs prova -30 440 t+42 15 240 t-5   # prova inquadrature in shots/anteprima-<n>.png
```

`simula` controlla anche che nessun dettaglio 3D (portali, campanile, scalinate, lanterne,
parapetti…) stia sulla carreggiata all'altezza del mezzo: la voce `dettaglisullastrada` deve
restare vuota.

Misure di prestazioni (piano della fase 3.4, sezione 3), da lanciare prima e dopo ogni modifica
pesante. Usano la **GPU vera** del computer (il Chromium completo, non la "headless shell"):

```bash
node prestazioni.mjs dopo   # tabella in console e shots/prestazioni-dopo.json
```

Per PC (1280×720 a 2×) e telefono (390×844 a 3×, profilo leggero) misura il peso dei file (pagina, moduli di `src/`, stile e
dati, anche compressi file per file come li serve GitHub Pages), tempo
di costruzione fino a "Parti" e della città completa, memoria, triangoli per strato (anche dentro
i riquadri) e, in cinque viste (partenza, centro, Piazza Scacchi, pausa, panoramica sulla città),
fps, tempo di CPU, triangoli e draw call del fotogramma più pesante.

Da dove vengono i triangoli (fase 4, blocco 1): `fonti.mjs` apre il diorama con `?debug&fonti` (ogni triangolo dei
riquadri ricorda il metodo che l'ha disegnato, `src/fonti.js`) e nelle stesse viste di `prestazioni` (in `viste.mjs`) conta
i triangoli inquadrati per fonte (`Buildings.prism`, `Details.prospetti`, `Tiles._terrain`…), per categoria, per parte del
riquadro (solo da vicino, comune ai due livelli, solo da lontano) e per riquadro. Senza `&fonti` il diorama non cambia.

```bash
node fonti.mjs fase4-1               # tabelle in console e shots/fonti-fase4-1.json
node fonti.mjs prova --solo pc       # un profilo solo
```

Dal blocco 2 della fase 4 `fonti.mjs` conta anche le celle da 60 m (colonna «celle», `src/celle.js`) e **controlla la
skyline**: fallisce se in una cella c'è una fonte di monumenti o un triangolo dentro una zona protetta (`CONFIG.celle.protette`).
Gli scatti della skyline e delle viste vicine, prima e dopo, con le differenze in rosso:

```bash
node skyline.mjs scatta prima        # shots/skyline/prima-<vista>.png (alta, mongolfiera, panoramica, ponte, ciglio, viste vicine)
node skyline.mjs scatta dopo
node skyline.mjs confronta prima dopo   # shots/skyline/diff-<vista>.png e la quota di pixel cambiati
```

Dove sta la memoria (fase 4, blocco 4): `memoria.mjs` apre il diorama con la GPU vera, passa per le viste di `prestazioni` e,
dopo la pulizia della memoria (garbage collection via CDP), divide la memoria JavaScript per voce: geometrie di riquadri (per
attributo) e celle, con la copia ancora in memoria o «solo sulla scheda», altre mesh per strato, cache e dati per oggetto.
`prestazioni.mjs` legge la memoria dopo la pulizia (il numero da confrontare col tetto di 150 MB) e anche senza.

```bash
node memoria.mjs dopo-4-4              # tabelle in console e shots/memoria-dopo-4-4.json
node memoria.mjs prova --solo pc --subito   # un profilo, a città completa, senza le viste
```

Dal blocco 4 il diorama libera le copie in memoria delle geometrie di riquadri e celle dopo l'invio alla scheda video: le
prove che le rileggono (`impronta`, `simula`, `difetti`, `fonti`, e in `interazioni` il solo raggio verso il ponte) aprono la
pagina con `&copie`, che le tiene. Una prova nuova che legge `geometry.attributes.*.array` dei riquadri o delle celle deve fare
lo stesso (`GRAVINA_PARAMETRI`). In `impronta` il contatore `scena.memoria.geometries` (geometrie sulla scheda) è cresciuto
col blocco 4 da 74 a circa 1 050 (le celle mandate alla scheda appena chiuse): è atteso, il mondo è lo stesso.

Istanze (fase 4, blocco 7): balconi delle villette, alberi e ulivi dei riquadri sono `InstancedMesh` (`src/istanze.js`), che
il ciclo del diorama ricompatta a ogni fotogramma per la camera: le prove che disegnano o leggono le istanze fuori dal ciclo
lo chiedono da sé (`impronta` chiama `Istanze.update(cam)` prima di ogni inquadratura, `simula` `Istanze.tutte()` prima del
controllo sulla carreggiata). `istanze.mjs` conta istanze, draw call e triangoli per vista e fa gli scatti prima/dopo:

```bash
node istanze.mjs conta dopo            # GPU vera, PC e telefono: shots/istanze-dopo.json
node istanze.mjs scatta prima          # shots/istanze/prima-<vista>.png (villette, ulivi, parco, viste lontane…)
node istanze.mjs confronta prima dopo  # shots/istanze/diff-<vista>.png e i pixel cambiati per vista
```

Le viste di guida (villette, meninni, centro, mongolfiera) cambiano di qualche punto percentuale anche fra due esecuzioni
dello stesso codice (il mezzo si sposta di un soffio): il riferimento è uno scatto «prima2» dalla copia di `main`
(`GRAVINA_ROOT`); quelle a camera libera sono ripetibili al pixel.

Difetti delle vie nei riquadri (blocco M1; lo strumento viene dal piano dei blocchi M): vie sotto
il terreno, vie sospese (dove sotto il bordo non c'è né terreno né un'altra via, il disco di un
incrocio o un muretto), dischi degli incroci sfasati, curve spezzate, vie decorative sovrapposte.
Per confrontare con un'altra versione del diorama (vale per tutte le prove che usano `common.mjs`):
- `GRAVINA_ROOT=cartella`: un'altra copia intera del sito (dal refactor v2 il diorama è `index.html` più `src/` e `dati/`);
- `GRAVINA_HTML=file.html`: un'altra pagina, per esempio un vecchio monolite in un solo file;
- `GRAVINA_URL=indirizzo`: un server vero al posto dei file.

```bash
node difetti.mjs shots/difetti-dopo.json
# dalla radice del progetto (in una sottocartella git archive prende solo quella):
mkdir -p tools/test/shots/prima && git archive main | tar -x -C tools/test/shots/prima
GRAVINA_ROOT=tools/test/shots/prima node difetti.mjs shots/difetti-prima.json
```

Come su GitHub Pages (refactor v2, passo 7): `npm run pages` serve il progetto sotto `/gravina-3d/` e lo apre da lì. Controlla
che ogni file risponda 200 e stia sotto `/gravina-3d/`, che ogni modulo e ogni file di dati si scarichi una volta sola (il
precaricamento viene usato), che ogni modulo caricato sia precaricato, che le versioni `?v=` dei dati corrispondano ai file
(`node tools/precarica.mjs --controlla`), che i landmark `.glb` arrivino con la loro versione e il decoder Draco dal CDN, e che
da `file://` il diorama dica come avviarlo. Va lanciata dopo ogni cambio di
import o di dati, prima di unire su `main`.

Impronta del diorama (refactor/v2-moduli): un riassunto numerico di ciò che il codice costruisce (GEO e CONFIG,
rete stradale, monumenti, geometrie e materiali della scena, stili calcolati dell'interfaccia, pixel di tre inquadrature
fisse). Serve per le modifiche di struttura (moduli, dati esterni), che devono lasciare il mondo identico: si prende
l'impronta sul codice di partenza e si confronta dopo ogni passo. È deterministica: due esecuzioni danno lo stesso risultato.

```bash
npm run impronta -- base    # riferimento in shots/impronta-base.json (sul codice di partenza)
npm run impronta -- dopo    # confronto voce per voce con base: «IDENTICA» o l'elenco delle differenze (uscita 1)
```

Rumore dei motori (blocco 4.4): per ogni mezzo una guida simulata (minimo, partenza, crociera, a tavoletta
fino alla sua velocità massima, rilascio, frenata come prima di un incrocio, frenata fino a fermi) resa senza altoparlanti in `shots/motore-<mezzo>.wav`, da ascoltare;
controlla anche saturazione e valori anomali e che dal vivo il motore cambi giri e marce:

```bash
npm run motori              # oppure: node motori.mjs huracan
```

Suoni del bosco (blocco 4.6): 90 s di bosco come dal vivo in `shots/bosco-passeggiata.wav` e ogni specie una volta,
in fila, in `shots/bosco-versi.wav` (l'elenco coi secondi lo stampa la prova); controlla saturazione e valori anomali:

```bash
npm run bosco               # oppure: node bosco.mjs
```

Velocità massime (blocco 4.4): ogni mezzo con l'acceleratore sulla strada fuori città più lunga e nel
centro storico; controlla che non superi mai il limite della via né la sua massima e che agli incroci con
la scelta arrivi sotto i 25 km/h:

```bash
npm run velocita
```

Viste rapide (refactor v2, fase 2): un luogo o una facciata da più punti di vista, senza guidare il diorama, per
confrontarli con Street View e le foto. Per ogni vista stampa la camera; tutte insieme finiscono in un foglio di contatto.

`node rasoio.mjs` (sola lettura) elenca le case del centro tagliate, sospese o in fila con la gronda alla stessa quota, con
il foglio di contatto in `shots/rasoio/`; si correggono con `node ../edificio.mjs imposta E N …` (`dati/edifici.json`).

```bash
npm run snap -- --lista                     # id dei luoghi e facciate di dati/prospetti.json (con l'indice)
npm run snap -- --place duomo               # nord, est, sud, ovest (oblique), alto (nord in alto), occhio (da una via che lo vede)
npm run snap -- --facciata 132              # prospetto raddrizzato, fronte, scorcio-sx, scorcio-dx, alto
npm run snap -- --facciata "65 Viale Orsini" # anche per testo cercato in fonte e nota (se ne trova più d'una, le elenca)
npm run snap -- --punto 66.7,-177.8 --raggio 20   # un punto qualunque, come un luogo
#   --viste prospetto,fronte   solo alcune viste · --giorno luce neutra · --nome cartella di uscita
# uscita: shots/snap-<nome>/<vista>.png e shots/snap-<nome>/foglio.png
```

Il **prospetto** è in proiezione ortogonale, perpendicolare al muro, col piano vicino 2,5 m davanti al fronte (alberi, lampioni
e case di fronte non coprono niente; balconi e cornici restano): si legge come una foto raddrizzata con `facciata.mjs raddrizza`,
e la scala in px/m è stampata. Le viste dalla strada restano sulla via davanti al fronte e prima del primo ostacolo, come l'auto
di Street View: nelle vie strette il fov si allarga (fino a 100°). Una sessione di Chromium alla volta, circa un minuto a comando.

Altri strumenti per lo sviluppo:

```bash
# inquadrature libere: nome, poi gruppi di sei numeri (camera est nord quota, punto guardato est nord quota);
# "t+3" vuol dire 3 m sopra il terreno in quel punto. Escono in shots/vista-<nome>-<n>.png
node vista.mjs duomo -26 -4 t+3 -12 -3.5 t+11
# valuta un'espressione nella pagina, con g = window.gravina
node valuta.mjs "g.Terrain.heightAt(0, 0)"
# vetrina: primo piano e campo lungo sul ponte in desktop, telefono verticale e orizzontale;
# i numeri facoltativi provano altre pose del campo lungo (CONFIG.camera.showroom)
node vetrina.mjs "[26,56,3,8]" "[18,82,8,6]"
```

Se Playwright non trova Chromium, installalo con `npx playwright install chromium`
oppure indica un eseguibile con `CHROMIUM_PATH=/percorso/chrome`.

Le prove aprono `index.html?debug` in Chromium senza finestra (WebGL via SwiftShader):
gli fps misurati lì sono molto più bassi di quelli di un vero dispositivo.

Landmark `.glb` (fase 3, blocco E): `node landmark.mjs` controlla, per ogni monumento di `REGISTRO` in `src/landmark.js`, che il
`.glb` sia montato, non superi i triangoli del procedurale, abbia gli stessi colori per vertice e che il procedurale sia uscito
dalla scena. `--scatti` (con `--giorno`) fa tre viste col procedurale (`?senza-glb`) e col `.glb` e le affianca in
`shots/landmark-<id>.png`. `npm run modelli` rifà i modelli con Blender senza interfaccia.
