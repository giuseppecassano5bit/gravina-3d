# Prompt per la prossima chat

Riprendi il branch `canyon-sud-cimitero` (cartella `gravina-3d`, partito da `main` dopo la PR #65). Rispondi in italiano, conciso.
Piano di 8 passi già approvato dal committente: **fatti 1–4**, un commit per passo, niente push.

**Fatti**: 1 viste `volo-sud` e `viale-cimitero` e memoria letta in due momenti; 2 terreno del canyon dal DTM (`quote_fascia`, `RIPIANI`);
3 torrente a sud fra le sponde CTR (`Alveo.tratti`, `Ravine.ctr`) e ponte SP 243 aperto (`PONTI_VIE`); 4 cimitero (`src/cimitero.js`,
`cimitero_ctr`, `Campi` su due zone, tipi 5 viali e 6 aiuole).

**Da fare**
5. Cave di tufo: pareti verticali lungo le linee CTR (`muro sostegno`, `ciglio`/`piede scarpata artificiale`), bordo circa −61, fondo circa −97
   dal DTM; piccola cava a (−290, −322). Zolla non allargata: annotare in `docs/DA_FARE.md` che la parete più a sud resta tagliata a nord −1140.
6. Tufara: gradoni, 8 ruderi CTR (edifici 224, 231, 232, 233, 236, 254, 255, 302), uliveto, frutteto. Nessuna facciata rupestre inventata.
   Allargare `CAMPI_SUD` in `tools/genera_dati.py` (oggi solo il cimitero) e il suolo (`suolo_ctr`).
7. Parco di Bruno: ulivi nei campi CTR, macchia negli incolti, versione leggera da lontano; rendere scaricabili i riquadri (−360, −660) e (−360, −420).
8. Tutte le prove (`simula`, `difetti`, `rasoio`, `interazioni`, `pages`, `richiesta`, `scarico` coi due riquadri del Parco ricostruiti identici,
   `prestazioni`, `memoria`), documenti (DA_FARE, DESIGN, README, CLAUDE.md per `src/cimitero.js`), scatti prima/dopo (dall'alto, in volo, cimitero,
   cave). Poi **fermarsi** e mostrare numeri e scatti prima di push e PR.

**Vincoli**: «centro» telefono ≤ 360 000 triangoli, PC ≤ 500 000, ≤ 75 draw call; memoria JS misurata a ogni passo, fermarsi oltre 100 MB; vegetazione
e maglie nuove solo nei riquadri scaricabili, mai istanze fisse; solo dati reali, il resto segnato «indicativo»; niente sulla carreggiata; una
sessione di Chromium alla volta; non toccare i branch del 9 dicembre, i file non tracciati, né a mano `dati/`; cache Overture non riscaricabile.

**Numeri dopo il passo 4** (PC / telefono): «centro» 456 907 / 348 429; volo-sud 125 370 / 65 443; viale-cimitero 185 740 / 66 841; «accelerata»
75 draw call (al limite; 76 al passo 3); memoria 93 / 95 MB, 99 / 101 dopo tutte le viste (le due viste in più; prima 98 / 100).
`simula`, `rasoio`, `difetti`, `pages` verdi al passo 4; `interazioni` verde al passo 3, da rilanciare; `richiesta`, `scarico`, `memoria` mai lanciati sul branch.

**Da dire al committente alla fine**: grotte, abitazioni rupestri e alberi indicativi dei rioni in parte spostati (abitazioni 12 su 49 nello stesso
posto, grotte 36 su 45); fessure fra maglie a 5 e 7,5 m corrette anche in centro; Via San Vito Vecchio e testata della SP 243 alle quote CTR;
la CTR dà due ponti affiancati sulla SP 243, nel diorama uno; salto di mezzo metro nell'acqua dove il canyon a sud incontra il centro storico.

Strumenti provvisori (se esistono ancora): `/private/tmp/claude-501/s/062420427887/scratchpad/` (`prove.sh <etichetta> [i]`, `scatti.mjs <prefisso> [viste]`,
`a2.py`, `prima/` = copia di `main`, `prima-*.png`).
