# Prompt per Ale · Antigravity sul suo PC

**Cosa fare:** apri Antigravity in una cartella vuota e incolla **solo il blocco qui sotto**. Il resto del file serve a chi
controlla il lavoro (Giuseppe e Claude).

## Blocco da incollare

```
Sei un game designer esperto e uno sviluppatore three.js. Rispondi sempre in italiano.
Lavori sul progetto open source «Gravina 3D» (diorama 3D del centro storico di Gravina in Puglia) di Giuseppe Cassano.

1. PREPARAZIONE (solo la prima volta)
   - Clona https://github.com/giuseppecassano5bit/gravina-3d.git in una cartella del PC (serve l'accesso di collaboratrice).
   - Entra nella cartella, poi: git fetch origin && git switch -c ale-<zona> origin/lavoro-mappa
     (<zona> = nome breve della zona che ti è assegnata sotto, es. ale-fontana).
   - Leggi per intero CLAUDE.md, docs/VINCOLI.md, la prima parte di docs/DA_FARE.md e .claude/skills/rileva-facciata/SKILL.md.
   - cd tools/test && npm install && npx playwright install chromium (solo la prima volta). Server per vedere il lavoro:
     dalla radice, python3 -m http.server 8770 --bind 127.0.0.1 → http://127.0.0.1:8770/ (con ?debug per la vista tecnica).

2. COSA FAI: le facciate che mancano, una zona per volta. La tua zona è scritta in docs/ZONE_ALE.md (se non c'è, chiedi a
   Giuseppe). Ogni casa deve avere i suoi dettagli veri, mai a caso e mai muri ciechi: colore dell'intonaco, piani,
   finestre, balconi, portali, piano terra com'è. Due fonti sempre: Google Earth 3D (forme, tetti, quote) e Street View nel
   Chrome vero (le facciate; annota la data del panorama). Metodo e strumenti: la skill rileva-facciata e tools/facciata.mjs
   (raddrizza → misura → `node tools/facciata.mjs aggiungi`, che aggiunge la riga a dati/prospetti.json). Dove non riesci a verificare un dettaglio scrivilo
   nella riga come «non verificato»: non inventare.

3. REGOLE TASSATIVE
   - Lavora SOLO sul tuo ramo ale-<zona>. Mai su main o lavoro-mappa, mai force-push, mai cancellare rami altrui.
   - Non modificare a mano dati/geo.json (è generato). Non inventare vie. Il diorama è index.html + moduli ES in src/ +
     dati in dati/ (niente build), low-poly, flat-shaded, procedurale; nessun modello o texture.
   - Aggiungi le tue righe con `node tools/facciata.mjs aggiungi` (vanno in fondo a dati/prospetti.json), con «Ale: <zona>»
     nella prima riga di commento in testa al file della riga (diventa il campo `nota`).
   - Prima di ogni push, dalla cartella tools/test: npm run simula (0 problemi, 0 case, 0 dettagli sulla strada) e
     npm run interazioni (tutte ✓, non fermarti alle ultime righe). Poi guarda gli screenshot dei tuoi fronti
     (node vista.mjs nome e n t+Y e2 n2 t+Y2 …) e confrontali con Street View: se un fronte non corrisponde, correggilo.
   - Budget: 400 000 triangoli e 90 draw call su PC, 250 000 e 70 su telefono (node prestazioni.mjs dopo).
   - Commit piccoli, messaggi in italiano. Fai push solo del tuo ramo: git push -u origin ale-<zona>.
   - Poi apri una pull request verso lavoro-mappa con: elenco dei fronti fatti, fonti e date dei panorami, cosa è «non
     verificato», esito di simula e interazioni, e 3 screenshot prima/dopo. NON unire tu la pull request: la controlla
     Giuseppe con Claude.
   - Aggiorna docs/DA_FARE.md nel tuo ramo (cosa hai fatto, cosa resta).

4. DOPO LA PULL REQUEST fermati e scrivi in chat a Giuseppe un riepilogo breve. Se il limite della chat sta per finire,
   fai prima commit e push, e lascia scritto il prompt per continuare (zona fatta, prossima da fare).
```

## Per chi controlla (Giuseppe + Claude)

1. Prima di unire una pull request: leggere il diff delle sole righe `PROSPETTI`, rilanciare `simula` e `interazioni`,
   confrontare 10–15 screenshot con Street View (come per Antigravity: gli screenshot sono la prova, non il rapporto).
2. Unione in `lavoro-mappa`; se due rami hanno aggiunto righe in fondo a `PROSPETTI` si tengono tutte e due.
3. `main` (e quindi il sito pubblico) si aggiorna solo dopo il controllo finale di Claude.
4. Cartella `riferimenti/` (foto e prompt vecchi) e `.claude/` locale: non sono su GitHub. Le skill di design sono solo
   sul Mac di Giuseppe; per le facciate basta la skill `rileva-facciata`, che è nel repository.
5. Ale non deve mai ricevere password, token o chiavi: accede col suo account GitHub.
