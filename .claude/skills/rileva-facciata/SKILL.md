---
name: rileva-facciata
description: Rileva una facciata di Gravina e la aggiunge a dati/prospetti.json (PROSPETTI) con una sola immagine raddrizzata. Usala per ogni casa da modellare.
---
Regole: solo ciò che si vede; il piano terra com'è; niente muri ciechi per comodità; ciò che non si vede è «non verificato».
Le righe stanno in `dati/prospetti.json` (campi spiegati in `_nota` in testa al file): le nuove si aggiungono con `aggiungi`,
che rimette in ordine anche l'impaginazione; una correzione puntuale si può fare a mano nel JSON, poi `node tools/precarica.mjs` (nuova versione `?v=` dei dati, altrimenti
GitHub Pages può servire per qualche minuto le facciate vecchie; `aggiungi` lo fa da sé).

## Modalità prioritaria: a pacchetto (un tratto di via; formato in `docs/PACCHETTI.md`)

1. `node tools/pacchetto.mjs crea "Via …" --tratto E0,N0,E1,N1` → cartella, `pacchetto.json` e `LISTA.md` degli scatti.
2. Il committente carica gli screenshot. **Gli URL sono facoltativi** e non si chiedono; **un solo scatto per fronte**, niente
   doppi scatti verticali sugli edifici comuni (secondo scatto solo per chiese e palazzi alti).
3. **Guarda ogni foto prima di tutto**: da che lato guarda, quali fronti mostra davvero (anche di sbieco, dallo scatto vicino),
   se è l'interno di un locale. Non fidarti dei nomi dei file.
4. Screenshot a tutto schermo: campo `ritaglio`; se l'indirizzo si legge nella barra trascrivilo in `url`, poi `controlla`
   (segnala gli scatti dalla parte sbagliata) e `raddrizza`. Senza indirizzo si confronta a occhio.
5. Altezze e tetti da Earth: campo `edifici` → `pacchetto.mjs edifici DIR`. Senza tetto indicato il diorama mette falde a caso,
   che spuntano sopra il cornicione. Le quote lette dalle foto si riportano sulla gronda CTR.
6. Una riga per palazzo vero in `DIR/righe/*.js`, sul filo dei vertici delle sagome → `facciata.mjs aggiungi-blocco DIR/righe`.
   Fronte senza foto: nessuna riga, «non verificato».
7. `npm run snap -- --via "…" --tratto … --giorno` (foglio unico del tratto, `shots/snap-via-…/foglio.png`), un `confronto.mjs`
   per palazzo, `simula`, commit una volta per tratto. Mostra il foglio al committente prima della PR.

## Un fronte alla volta (scatti presi dall'agente)

1. Lati: `node tools/facciata.mjs lati E N` (punto sulla via) → a e b di ogni fronte vicino.
2. Street View nel Chrome vero, **di fronte** al muro:
   `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=LAT,LON&heading=H&pitch=18&fov=90`
   (LAT = 40.8174 + n/111132, LON = 16.4134 + e/84132). Un solo screenshot salvato (scale 1); LAT,LON veri dall'URL.
3. `node tools/facciata.mjs raddrizza FOTO tools/.cache/f.png --sv LAT,LON,H,18 --a E,N --b E,N --alto 12`
   (foto propria: `--angoli` e `--misure`). Poi `sips -Z 800 tools/.cache/f.png --out tools/.cache/f_p.png` e guarda f_p.
4. Scrivi la riga in un file (le righe `//` in testa diventano il campo `nota`: cosa si vede, cosa non si è modellato, panorami)
   e `node tools/facciata.mjs aggiungi riga.js tools/.cache/f.png`:
   `{ fonte: 'SV indirizzo, mese anno', a: [E, N], b: [E, N], muro: '@x,y', base: [h, '@x,y'], cornici: [[y, h, sporgenza]],`
   `  apri: [{ t: 'f', x: [m, m], y: piede, w, h, c: '#cornice', p: '#persiane', tim: 'lunetta' }], balconi: [[x0, x1, y, sporgenza]] },`
   t = f, pf, porta, arco, garage, vetrina, loggia, oculo. y: 0 = soglia a filo strada. Senza `alto` il muro arriva alla gronda CTR.
   `@x,y` copia il colore com'è nella foto: usalo solo su punti al sole, altrimenti scrivi il colore a mano.
   Il comando controlla i campi e i doppioni: se c'è già una riga con gli stessi spigoli a e b si ferma; per rimpiazzarla
   rilancia con `--sostituisci`. Con un errore non scrive niente.
5. Controllo e commit **una volta per via**, non per casa: `cd tools/test`, `npm run snap -- --facciata "<testo della fonte>"`
   (prospetto raddrizzato da mettere accanto alla foto raddrizzata, più fronte, scorci e vista dall'alto, tutto in
   `shots/snap-<nome>/foglio.png`; per un'inquadratura a mano `node vista.mjs nome e n t+2.7 e2 n2 t+4`),
   `perl -e 'alarm 1500; exec @ARGV' npm run simula | grep -A3 'problemi\|sullastrada'`. `interazioni` e `prestazioni` solo a fine zona.

