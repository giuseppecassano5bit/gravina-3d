# Pacchetti di screenshot (fase 3, blocco C)

Un pacchetto è un tratto di via: `riferimenti/pacchetti/<via>-<data>/`, fuori da git (le foto non si pubblicano).
Dentro: gli screenshot e `pacchetto.json`.

```json
{
  "via": "Via Giacomo Matteotti",
  "data": "2026-12-11",
  "fronti": [ { "id": "F01", "a": [0, 0], "b": [8, 0] } ],
  "scatti": [ { "file": "S01.png", "fronti": ["F01"], "civico": "12", "ripresa": "ott 2025", "url": "" } ],
  "earth": [ { "file": "E01.png", "nota": "" } ],
  "edifici": []
}
```

- `fronti`: li scrive `pacchetto.mjs crea`; gli `id` restano quelli per tutto il lavoro. `a`, `b` come in `prospetti.json`.
- `scatti`: servono `file` e `fronti`, più `ripresa` (mese e anno di Street View) per la fonte; `civico` aiuta.
  **`url` è facoltativo**: se c'è (indirizzo della scheda di Street View con `@lat,lon,…h,…t`) si può raddrizzare;
  se manca si confronta a occhio. Non si chiede.
- **Un solo scatto per fronte o gruppo di fronti.** Niente doppi scatti verticali sugli edifici comuni (piano terra e piani
  alti separati): un secondo scatto solo per chiese e palazzi alti che non stanno in un quadro, dichiarato nella `nota`.
- Vanno bene gli screenshot a tutto schermo: `ritaglio: [x, y, larghezza, altezza]` (in pixel, nel pacchetto o nello scatto)
  dice qual è la vista di Street View. Se nella barra si legge l'indirizzo, l'agente lo trascrive in `url` con il fov 90.
- Posizioni aggiustate a mano e senza indirizzo: le coordinate di `LISTA.md` **non** valgono, si confronta a occhio.
- `controlla` avvisa se, dall'indirizzo, uno scatto guarda dalla parte opposta o non può vedere il suo fronte.
- Un link può aprire il 360° interno di un locale: si esce e si trascina l'omino su una linea blu (Street View di Google).
- `earth`: viste di Earth 3D del tratto, per altezze e tetti. `edifici`: le correzioni che ne escono, con gli stessi campi di
  `dati/edifici.json` (`at`, `alto` o `gronda`, `tetto`, `falda`, `colore`, `nota`).

## Passi

```bash
node tools/facciata.mjs fronti --via "Via Matteotti"                 # elenco dei fronti, con altezza e tetto di oggi
node tools/pacchetto.mjs crea "Via Matteotti" [--tratto E0,N0,E1,N1] # cartella, pacchetto.json e LISTA.md degli scatti
node tools/pacchetto.mjs controlla DIR                               # campi, file mancanti, fronti senza foto
node tools/pacchetto.mjs raddrizza DIR                               # solo gli scatti con url: tools/.cache/<pacchetto>/
node tools/pacchetto.mjs edifici DIR [--prova]                       # applica altezze e tetti a dati/edifici.json
node tools/facciata.mjs aggiungi-blocco DIR/righe [--prova]          # tutte le righe insieme, o nessuna
```
