# Istruzioni per gli agenti (Antigravity, Gemini, Codex e simili)

Le regole del progetto sono in [`CLAUDE.md`](CLAUDE.md): valgono per ogni agente, non solo per Claude. Leggilo per intero
prima di cominciare, poi [`docs/VINCOLI.md`](docs/VINCOLI.md) per la parte che tocchi. In breve: rispondi in italiano; il
diorama è `index.html` più i moduli ES di `src/` e i dati di `dati/`, senza build (vedi «Dove sono le cose» in `CLAUDE.md`);
`dati/geo.json` si cambia solo da `tools/genera_dati.py`; lavora su un branch, commit piccoli in italiano e push dopo ogni
commit; mai force push, mai unione su `main` senza l'approvazione del committente e le prove verdi (`npm run simula`,
`npm run interazioni` e `npm run pages` in `tools/test`).

## Chi tocca cosa (staffetta Claude Code e Antigravity, dal refactor v2, dicembre 2026)

Con il codice diviso in moduli due agenti possono lavorare insieme senza pestarsi i piedi, purché ognuno resti nel suo
perimetro. Se serve uscirne, chiedi prima al committente.

| Perimetro | Chi | Cosa |
|---|---|---|
| `src/ui/` e `src/stile.css` | **Antigravity** | interfaccia, testi (`src/ui/i18n.js`), schermate, menu, mappe, stile |
| `src/details/<luogo>.js` | **Antigravity**, quando Claude Code non ci lavora in parallelo | rifinitura visiva dei singoli luoghi (forme, colori, proporzioni), dentro i metodi del luogo |
| luci, materiali e cielo (`src/scena.js`, i materiali in `src/riquadri.js` e `src/mondo.js`) | **Antigravity**, quando Claude Code non ci lavora in parallelo | resa: colori, luce, ombre, nebbia |
| `tools/`, `dati/` (generati) e i moduli di base di `src/` (`config`, `util`, `geo`, `dati`, `terreno`, `rete`, `mondo`, `edifici`, `riquadri`, `details/index.js`, `details/tutti.js`, `mezzi/`, `camera`, `main`) | **Claude Code** | architettura, pipeline dei dati, prove, logica di guida e di volo |
| `dati/prospetti.json` (le facciate) | chiunque, **solo con la skill `rileva-facciata`** (`node tools/facciata.mjs aggiungi`) | una riga per fronte, con `fonte` e `nota`; mai a mano righe nuove senza la fonte |

Regole comuni:
- un file per volta e per agente: prima di toccare un file di un luogo o di luci/materiali, controlla in `riferimenti/STATO_LAVORO.md`
  che non ci stia lavorando l'altro agente, e scrivici che lo prendi tu;
- un nome di un altro modulo si usa solo importandolo (`import { X } from './x.js'`); dopo un nuovo import o un nuovo file in
  `src/` lancia `node tools/precarica.mjs`, che aggiorna il precaricamento in `index.html`;
- dopo ogni modifica: `npm run simula` e `npm run interazioni` verdi; per un cambio di struttura (spostare codice fra moduli)
  anche `npm run impronta` identica.

Lo stato del lavoro e i prompt dei blocchi sono nella cartella locale `riferimenti/` (fuori da git): parti da
`riferimenti/STATO_LAVORO.md` e `riferimenti/PROMPT_ANTIGRAVITY.md`, e aggiorna `STATO_LAVORO.md` quando ti fermi.
