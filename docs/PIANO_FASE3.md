# Piano della fase 3 (approvato dal committente l'11/12/2026)

Ordine: C1–C2 (preliminari) → A → B → C → D → E. Un branch da `main` e una PR per ogni blocco, ognuno col via libera del
committente. Commit piccoli, nessun push automatico.

- **Preliminari**: C1 rifare la `.venv`; C2 decidere le due altezze CTR (e 5.5 n -35.3 e e 0.8 n -30.9) con le viste accanto a Earth.
- **A · Correzioni per edificio** (`fase3-a-edifici`): A1 `EARTH_EDIFICI` in `dati/edifici.json` (impronta identica); A2 campi
  facoltativi `alto`/`gronda`, `tetto`, `falda`, `colore`, `offset_y`, `basamento` (precedenza: prospetto, edifici.json, CTR,
  stima); A3 `tools/edificio.mjs`; A4 `tools/test/rasoio.mjs` (case sui pendii, sola lettura).
- **B · Altezze CTR estese**: rapporto per isolato, poi zone scelte dal committente (oggi 68 sagome usate su 252).
- **C · `rileva-facciata` in blocco**: pacchetti di screenshot in `riferimenti/pacchetti/<via>-<data>/`; **gli URL di Street
  View in `pacchetto.json` sono facoltativi** (bastano screenshot con via/civico e data visibili; gli URL si usano per
  `raddrizza` solo se forniti, senza chiederli); `fronti --via`, un solo scatto per più fronti, altezze e tetti da Earth,
  `aggiungi-blocco`, via pilota.
- **D · Materia procedurale**: normal/roughness su canvas, PMREM e nebbia, senza triangoli né draw call in più.
- **E · Landmark `.glb` Draco** (per ultimo): approvato di aggiornare `VINCOLI.md`; **solo modelli originali low-poly fatti in
  Blender** (niente estrazioni da Google Earth né modelli di terzi); il pilota esportato dal procedurale è solo la prova
  tecnica del loader. Il `.glb` sostituisce il procedurale e non lo supera in triangoli.
