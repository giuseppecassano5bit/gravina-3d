# Piano facciate attorno alla villa (zona-villa) · metodo nuovo e ordine di lavoro

Scritto il 10/12/2026 a fine sessione. Da leggere a inizio della prossima chat, prima di toccare `PROSPETTI`.

## Stato

- Torre dell'orologio: **approvata dal committente** (`Details.torreOrologio`, oriel centrale a 45° con un quadrante per faccia). Non toccarla.
- Villa (alberi, aiuole, isola Pellicciari): fatta e approvata.
- Facciate: scritte in `PROSPETTI` ma **imprecise** (giudizio del committente: «fatte un po' a cazzo»). Vanno rifatte col metodo sotto.
  Righe da ripassare, tutte in `PROSPETTI`: Viale Orsini 45–57, 61–103, Corso 6/12/18/26–30, Piazza Pellicciari lato nord e 34 e 6,
  Via San Vito Vecchio 6 e dehors, scuola del Corso 32.
  Quelle già presenti prima (Piazza Benedetto XIII, Via Museo, Via Matteotti…) non vanno toccate.

## Perché sono venute male (deduzioni)

1. **Le posizioni erano stimate, non misurate.** Ho preso il punto di Street View che avevo *richiesto* come se fosse quello vero:
   Google lo sposta sul pano più vicino (anche di 10 m) e l'URL con `api=1` non restituisce le coordinate vere. Scala e distanza dal muro erano quindi sbagliate.
2. **Una sola foto per muro lungo**, con pitch 18–25°: i piani alti sono tagliati e la scala orizzontale cambia con la quota (più in alto = più lontano).
3. **I muri OSM non coincidono con le case vere**: un poligono unisce 3 palazzi, oppure il muro è dietro un cancello. Ho scritto una riga per muro OSM, non per palazzo.
4. **Nessun confronto con la foto dopo averla scritta.** Ho guardato 4–5 render a caso. È l'errore principale.
5. **Altezze inventate** (piani, marcapiani) senza un riferimento noto nella foto.

## Metodo nuovo (obbligatorio)

### A. Posizione vera dello scatto
- Dopo `navigate` aspetta 6 s e leggi l'URL della scheda (`tabs_context_mcp`): quando è risolto contiene `@LAT,LON,...,Hh`. Usa **quelli**.
  Se contiene ancora `api=1`, il pano non è caricato: aspetta ancora o ripeti. Mai usare le coordinate richieste.
- Annota nella riga: `pano LAT,LON,H,P`.

### B. Scala da ancore, non a occhio
- In ogni foto cerca 2 o più punti di cui conosco la posizione: gli **spigoli del palazzo** (fra due sagome OSM), il bordo del marciapiede, un pilastro.
  Con due ancore a distanza nota si ricava metri/pixel e la distanza dal muro.
- Per l'altezza usa un riferimento noto nella stessa foto: una porta (2,2–2,5 m), un portone (3–4 m), il numero civico (≈ 1,8 m da terra).
- Estendere `tools/facciata.mjs raddrizza` con `--ancora px,py=E,N` (almeno 2) al posto del solo `--sv` che assume la posizione del pano.
- Per i piani alti fare **due scatti dallo stesso pano**: pitch 15° (piano terra) e pitch 45° (piani alti), e raddrizzare entrambi sulla stessa griglia.

### C. Una riga per palazzo vero, non per muro OSM
- I confini fra palazzi si leggono dai cambi di colore, di cornicione e di altezza nella foto, e dalle sagome OSM; poi si tagliano `a` e `b` lì.
- Le righe di una via devono **coprire il muro per intero** senza buchi: ciò che resta senza riga ha ancora finestre procedurali (inventate). Dove manca la foto: «non verificato», scritto.
- Cancellate e muretti davanti alla casa: riga solo per la casa dietro; la cancellata è un dettaglio a parte (fase finale).

### D. Cerchio di verifica (il passo che mancava)
Per **ogni** palazzo, prima del commit:
1. Costruire `tools/test/confronto.mjs`: porta la camera del diorama **nello stesso punto, con lo stesso heading, pitch e fov (90°)** dello scatto di Street View
   (vedi `vista.mjs`; serve impostare `camera.fov`), salva lo screenshot e lo accosta alla foto vera in un'unica immagine (sinistra foto, destra diorama).
2. Guardare l'immagine: stesso numero di aperture, stessi assi, stessi balconi, stesse altezze dei piani, stessi colori. Se no, correggere la riga e rifare.
3. Solo a confronto riuscito la riga resta. Una riga non confrontata non si committa.

### E. Disciplina
- **Una via (o un lato di via) per sessione**, poi `simula` + commit + nota in `DA_FARE`. Il contesto si riempie con le immagini: dopo la compattazione si perdono i dettagli.
- Modello consigliato per questo lavoro: Opus con effort alto.
- Mai scrivere «±1 m» se non è stato misurato. Se è stimato, dirlo nel commento della riga e nel resoconto.
- Screenshot di Street View a scala 1 (non ridotti) per la misura; ridotti (0,55) solo per esplorare.

## Ordine di lavoro (una voce = una sessione)

1. ~~**Viale Orsini ovest, e 211–255**~~ (fatto l'11/12/2026: vedi DA_FARE) (palazzo 45–53 con portone e balconi, poi 55, poi 57 con la cancellata). Serve per mettere a punto il metodo e il `confronto.mjs`.
2. **Viale Orsini, tratto della chiesa e del palazzo rosa, e 255–283** (portale ogivale e fianchi della torre, 61–65). Dettaglio della base della torre da foto a distanza.
3. **Viale Orsini, e 289–326** (fronti moderni e casa gialla: 69–73, 79–81).
4. ~~**Viale Orsini, e 330–394**~~ (fatto il 12/12/2026) (91, 97, 103 e il resto fino a Via Libertà est).
5. ~~**Corso Vittorio Emanuele, lato sud, da ovest (e 191) a est (e 268)**~~ (fatto il 12/12/2026, vedi DA_FARE): 12, 6, 18, poi i palazzi fra uno e l'altro. È largo e ben visibile: qui Street View dà foto buone.
6. ~~**Corso: banca 26–30 e la scuola 32**~~ (fatto il 12/12/2026) (e 268–345): il corpo avanzato con il timpano, il muro di sostegno, il piano terra della scuola.
7. ~~**Piazza Pellicciari**~~ (fatto il 12/12/2026): lato nord (palazzi 34 e vicini), lato sud (6), poi Via San Vito Vecchio (6 e il palazzo giallo del dehors).
8. **Chiese**: verificare con il committente quale chiesa oltre alla torre; fianco est e retro della torre solo se ci sono foto.
9. **Villa, arredo**: lampioni, recinzione, panchine interne (ancora da fare dal primo prompt).
10. **Chiusura**: `simula` (0/0/0), `interazioni`, `prestazioni` (il telefono è salito da 385 000 a 427 000 triangoli: controllare i costi delle nuove righe), README e DA_FARE, fermarsi per il feedback.

## Prima di cominciare la prossima chat

- Leggere `CLAUDE.md`, `docs/VINCOLI.md`, questo file e la sezione «zona-villa» di `docs/DA_FARE.md`.
- ~~Costruire `tools/test/confronto.mjs` e `--ancora`~~: fatto il 10/12/2026 e provato su Viale Orsini 51 (vedi `docs/DA_FARE.md`). Resta da far approvare il confronto al committente prima di riscrivere le righe.
- Per ogni scatto servono almeno 2 ancore sicure (spigoli di sagome OSM visibili); da un pano si fanno più scatti con heading diverso per vederle: la posizione si ricava una volta e vale per tutti.
- Branch: `zona-villa`. Non fare push su `main`.
