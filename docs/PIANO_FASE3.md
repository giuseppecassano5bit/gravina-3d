# Piano della fase 3 (approvato dal committente l'11/12/2026)

Ordine: C1–C2 (preliminari) → A → B → C → D → E (tutti fatti all'11/12/2026). Un branch da `main` e una PR per ogni blocco, ognuno col via libera del
committente. Commit piccoli, nessun push automatico.

**Stato all'11/12/2026**: C1 e C2 chiuse. Il committente ha scelto le altezze CTR nuove (`ctr_puglia.py --scrivi`: e 5.5
n -35.3 → 7,5 m; e 0.8 n -30.9 → 10,9 m); le due sagome sono fuori dalle zone CTR, quindi il mondo è identico.
Blocco A fatto sul branch `fase3-a-edifici`. In A4 non esistono case
tagliate o sospese (1076 corpi: muro emerso ≥ 2,5 m, base interrata ≥ 0,7 m); `rasoio.mjs` trova invece 55 file di 4 o
più corpi con la gronda alla stessa quota (297 corpi): è il lavoro del blocco B.

- **Preliminari**: C1 rifare la `.venv`; C2 decidere le due altezze CTR (e 5.5 n -35.3 e e 0.8 n -30.9) con le viste accanto a Earth.
- **A · Correzioni per edificio** (`fase3-a-edifici`): A1 `EARTH_EDIFICI` in `dati/edifici.json` (impronta identica); A2 campi
  facoltativi `alto`/`gronda`, `tetto`, `falda`, `colore`, `offset_y`, `basamento` (precedenza: prospetto, edifici.json, CTR,
  stima); A3 `tools/edificio.mjs`; A4 `tools/test/rasoio.mjs` (case sui pendii, sola lettura).
- **B · Altezze CTR estese** (**promemoria**: quando si attiva la zona di e 0.8 n -30.9, ricontrollare la casa e
  abbassarla a ~8 m in `dati/edifici.json`: CTR nuova 10,9 m, Earth circa 8): rapporto per isolato, poi zone scelte dal committente (oggi 68 sagome usate su 252).
  **B1 fatto** (branch `fase3-b-ctr`): `ctr_puglia.py --rapporto` scrive `tools/test/shots/rapporto-ctr.md`. 277 case, 231 con
  CTR, 166 da attivare (33 si abbassano e 84 si alzano di 2 m o più). La CTR da sola toglie poco il «rasoio»: da 55 a 53 file
  a filo (297 → 282 corpi) accendendola su tutto il centro senza dividere le sagome. Prossimo: zone scelte dal committente.
  **B2 fatto** (11/12/2026): attivate le zone degli isolati 1, 3, 4 e 2 del rapporto, senza dividere le sagome; `simula`
  verde. Tre correzioni in `dati/edifici.json`: e 263.7 n -80.8 a 7,2 (corpo dietro la torre dell'orologio), e 142.0
  n -101.4 a 15,4 (facciata rilevata), e 295.6 n -65.3 a 23,7 (condominio d'angolo). Case da ricontrollare in `DA_FARE.md`.
  **B3**: i fogli 454132 e 454143 coprono e -3336…3752, n -2037…729 (metri del diorama). Fuori restano a nord 591 edifici
  moderni della città e 131 del P.I.P.: servirebbero i fogli 454131 e 454144 (numerazione dedotta, da controllare sul
  sito). La città moderna (`GEO.city`) oggi non usa la CTR: oltre ai fogli serve codice. Bosco compresso: la CTR non serve.
- **C · `rileva-facciata` in blocco**: pacchetti di screenshot in `riferimenti/pacchetti/<via>-<data>/`; **gli URL di Street
  View in `pacchetto.json` sono facoltativi** (bastano screenshot con via/civico e data visibili; gli URL si usano per
  `raddrizza` solo se forniti, senza chiederli); `fronti --via`, un solo scatto per più fronti, altezze e tetti da Earth,
  `aggiungi-blocco`, via pilota.
  **C1–C5 fatti** (branch `fase3-c-facciate`, passi in `docs/PACCHETTI.md`): C1 formato e controllo, C2 `fronti --via`,
  C3 `pacchetto.mjs crea`/`raddrizza`, C4 `pacchetto.mjs edifici`, C5 `aggiungi-blocco`. **C6 fatto**
  (11/12/2026): pilota Via Matteotti fra e 300 e 341 (lato sud), due righe nuove (palazzo 28–44, col campo `chiaro`), quattro tetti piani, `snap -- --via`.
- **D · Materia procedurale**: normal/roughness su canvas, PMREM e nebbia, senza triangoli né draw call in più.
  **Fatto** (11/12/2026, branch `fase3-d-materia`): D1 luce d'ombra e PMREM (`chiaro` si tiene), D2 nebbia direzionale, D3 `src/materia.js`
  con l'atlante di sei strati e i giunti in rilievo, D4 grana sui monumenti, ritocco finale (tufo, roccia, giunti radenti). Triangoli
  e draw call identici; dettagli in `docs/DESIGN.md`, sezione 8b.
- **E · Landmark `.glb` Draco** (per ultimo): approvato di aggiornare `VINCOLI.md`; **solo modelli originali low-poly fatti in
  Blender** (niente estrazioni da Google Earth né modelli di terzi); il pilota esportato dal procedurale è solo la prova
  tecnica del loader. Il `.glb` sostituisce il procedurale e non lo supera in triangoli.
  **Fatto** (11/12/2026, branch `fase3-e-landmark`, taglio leggero scelto dal committente: solo loader e un pilota, i monumenti
  procedurali restano tutti): E1 `tools/blender/lowpoly.py` e `quattro_fontane.py` (Blender 5.3 senza interfaccia, `npm run
  modelli`), `modelli/quattro-fontane.glb` 5 KB, 584 triangoli contro 632; E2 Quattro Fontane in una mesh sua coi triangoli
  contati; E3 `src/landmark.js` (GLTFLoader e DRACOLoader dal CDN, registro, `?v=` da `precarica.mjs`, `?senza-glb`); E4
  sostituzione col procedurale tolto dalla scena e liberato (`dispose`); E5 prove: `landmark.mjs` (stessi 6 colori, scatti
  affiancati), `prestazioni` (60 fps, al più +1 draw call), `simula`, `interazioni` 87/87, `pages` (controlla anche .glb e decoder).
  **La fase 3 è chiusa**: gli altri 10–15 landmark si fanno quando il committente li sceglie, uno script per monumento.
