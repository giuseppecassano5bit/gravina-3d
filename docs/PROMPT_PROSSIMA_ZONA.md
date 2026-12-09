# Prompt per la prossima chat di Claude · zona «ale-fontana»

Copia e incolla tutto in una nuova chat di Claude Code aperta nella cartella `gravina-3d`.

---

Leggi `CLAUDE.md`, `docs/VINCOLI.md`, `docs/DA_FARE.md` e `docs/ZONE_ALE.md`, poi lavora sul branch `lavoro-mappa`
(crea `zona-fontana` da lì). Zona: palazzo crema con la fontana e la terrazza col rampicante, visto da circa [128,-14]
verso sud, e il fronte nord di b129 (e≈110–126, n≈-30…-34). Usa la skill `rileva-facciata` e `tools/facciata.mjs`
(`raddrizza`, `aggiungi`): ogni casa coi suoi dettagli veri da Earth 3D + Street View, fonte annotata, niente a caso.

Poi, nell'ordine:
1. **Stradina e scale tra Via Marconi e la villa**: chiedi al committente il punto esatto (coordinate o screenshot dal
   diorama), poi modella la discesa con gradini e ringhiere come nella foto «21 Via Guglielmo Marconi, ott 2025».
   Niente vie inventate: usa la geometria OSM esistente o un dettaglio pedonale.
2. **Zona 2** (`ZONE_ALE.md`): b123/b124, b121 lato nord, fianco ovest del palazzo bianco (e≈84), Biblioteca Finia, fianco nord del palazzo rosso.
3. Controlli: `npm run simula` (0/0/0), `npm run interazioni`, `node prestazioni.mjs dopo`; guarda gli screenshot; commit piccoli in italiano.
4. Aggiorna `docs/DA_FARE.md`. Non fare push su `main` senza chiedere. Fermati per il feedback.

Server locale: `npx serve .` poi `?debug` per `window.gravina`; `node tools/test/vista.mjs nome e n quota gE gN gQuota` per gli screenshot.
