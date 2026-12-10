# Prompt per la prossima chat di Claude · zona 2 (Biblioteca Finia e dintorni)

Copia e incolla tutto in una nuova chat di Claude Code aperta nella cartella `gravina-3d`.

---

Leggi `CLAUDE.md`, `docs/VINCOLI.md`, `docs/DA_FARE.md` e `docs/ZONE_ALE.md`, poi lavora sul branch `lavoro-mappa`
(crea `zona-finia` da lì). Usa la skill `rileva-facciata` e `tools/facciata.mjs` (`raddrizza`, `aggiungi`):
ogni casa coi suoi dettagli veri da Earth 3D + Street View, fonte annotata («non verificato» se manca), niente a caso.

**Zona 2** (`ZONE_ALE.md`), nell'ordine: b123/b124, b121 lato nord, fianco ovest del palazzo bianco (e≈84),
Biblioteca Finia (at [106,-24]), fianco nord del palazzo rosso. Chiedi al committente uno screenshot del diorama
della prima casa da sistemare, se non è chiaro quale sia.

**Fuori programma (rimandato, non toccare):** la scalinata e la discesa tra Via Marconi e la Calata Grotte San Michele
(`ScalinataMarconi` in `src/terreno.js`) sono una prima versione che al committente non piace; si rifanno in futuro con
Street View ed Earth, e con le case intorno. Via Marconi deve restare piana.

Controlli: `npm run simula` (0/0/0), `npm run interazioni`, `node prestazioni.mjs dopo`; guarda gli screenshot;
commit piccoli in italiano. Aggiorna `docs/DA_FARE.md`. Non fare push su `main` senza chiedere. Fermati per il feedback.

Server locale: `npx serve .` poi `?debug` per `window.gravina`; `node tools/test/vista.mjs nome e n quota gE gN gQuota`
per gli screenshot.
