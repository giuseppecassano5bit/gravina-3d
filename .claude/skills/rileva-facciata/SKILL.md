---
name: rileva-facciata
description: Rileva una facciata di Gravina e la inserisce in PROSPETTI con una sola immagine raddrizzata. Usala per ogni casa da modellare.
---
Regole: solo ciò che si vede; il piano terra com'è; niente muri ciechi per comodità; ciò che non si vede è «non verificato».
Non serve rileggere index.html: i campi di una riga sono qui sotto.

1. Lati: `node tools/facciata.mjs lati E N` (punto sulla via) → a e b di ogni fronte vicino.
2. Street View nel Chrome vero, **di fronte** al muro:
   `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=LAT,LON&heading=H&pitch=18&fov=90`
   (LAT = 40.8174 + n/111132, LON = 16.4134 + e/84132). Un solo screenshot salvato (scale 1); LAT,LON veri dall'URL.
3. `node tools/facciata.mjs raddrizza FOTO tools/.cache/f.png --sv LAT,LON,H,18 --a E,N --b E,N --alto 12`
   (foto propria: `--angoli` e `--misure`). Poi `sips -Z 800 tools/.cache/f.png --out tools/.cache/f_p.png` e guarda f_p.
4. Scrivi la riga in un file e `node tools/facciata.mjs aggiungi riga.js tools/.cache/f.png`:
   `{ fonte: 'SV indirizzo, mese anno', a: [E, N], b: [E, N], muro: '@x,y', base: [h, '@x,y'], cornici: [[y, h, sporgenza]],`
   `  apri: [{ t: 'f', x: [m, m], y: piede, w, h, c: '#cornice', p: '#persiane', tim: 'lunetta' }], balconi: [[x0, x1, y, sporgenza]] },`
   t = f, pf, porta, arco, garage, vetrina, loggia, oculo. y: 0 = soglia a filo strada. Senza `alto` il muro arriva alla gronda CTR.
   `@x,y` copia il colore com'è nella foto: usalo solo su punti al sole, altrimenti scrivi il colore a mano.
   Il comando non controlla i doppioni: se la riga per quel lato c'è già, sostituiscila a mano.
5. Controllo e commit **una volta per via**, non per casa: `cd tools/test`, `node vista.mjs nome e n t+2.7 e2 n2 t+4`,
   `perl -e 'alarm 1500; exec @ARGV' npm run simula | grep -A3 'problemi\|sullastrada'`. `interazioni` e `prestazioni` solo a fine zona.
