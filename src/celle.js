// Fase 4, blocco 2 (grado C): celle di 60 m per i dettagli che servono solo da vicino.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { TileBuilder, rilasciaCopie } from './riquadri.js';

/* ═══════════════════════════════════════════════════════════════════════
 * CELLE DA 60 m
 *     Dentro i riquadri da 240 m (che passano al livello lontano a 560 m) le parti
 *     «solo da vicino» restavano piene fino a mezzo chilometro. Le celle tengono a
 *     parte due strati, in fila nella stessa mesh:
 *      - `piene`: le parti vicine delle facciate rilevate (cornici, lesene, aperture,
 *        balconi), disegnate entro CONFIG.celle.facciate metri;
 *      - `minori`: i dettagli minori elencati uno per uno (arredo, ringhiere, giardini e
 *        balconi delle villette, torrini e cisterne…), entro CONFIG.celle.minori metri.
 *     Oltre, la cella si spegne: nessuna draw call. Da vicino si vede tutta (stesse
 *     parti di prima), fra le due soglie solo i minori (setDrawRange, come i riquadri).
 *     Nulla entra in una cella se non è in elenco, e nelle zone protette (Cattedrale,
 *     Sant'Agostino, Domenicane, belvedere: CONFIG.celle.protette) `at` restituisce null
 *     e il chiamante disegna nel riquadro come prima: la skyline da lontano non cambia.
 *     Le celle sono allineate ai riquadri (4 × 4 per riquadro) e si chiudono con il
 *     loro riquadro (Tiles._finish).
 * ═══════════════════════════════════════════════════════════════════════ */
/**
 * Celle spente mandate alla scheda per fotogramma (fase 4, blocco 4). Un invio non disegna triangoli ma Three.js (e la scheda) lo
 * contano come una draw call: con 32 per fotogramma «meninni» passava da 50 a 82 (perimetro-nord). Con 8 circa 950 celle vanno alla
 * scheda in circa 120 fotogrammi (2 s).
 */
const INVIO = 8;

const Celle = {
  C: 60,
  mappa: new Map(),
  lista: [],
  /** Fase 4, blocco 4: celle chiuse non ancora mandate alla scheda video (vedi `invia`). */
  daInviare: [],
  inviate: [],
  /** Streaming: vero mentre si rifà un riquadro scaricato (le sue celle restano, ciò che le riguarda si butta). */
  ripetizione: false,
  group: new THREE.Group(),

  init({ light = false } = {}) {
    this.light = light;
    this.group.name = 'celle';
  },

  /**
   * Il punto (e, n) è in una zona protetta (monumenti della skyline)? Con un margine di CONFIG.celle.margine m più
   * `raggio` (quanto si allarga attorno al punto ciò che si disegna): niente che parte da fuori entra nella zona.
   */
  protetta(e, n, raggio = 0) {
    const m = CONFIG.celle.margine + raggio;
    return CONFIG.celle.protette.some(([ce, cn, r]) => Math.hypot(e - ce, n - cn) < r + m);
  },

  /**
   * Raccoglitore dello strato `parte` ('piene' o 'minori') della cella che contiene (e, n), oppure null nelle zone
   * protette: allora il chiamante disegna dove disegnava prima.
   */
  at(e, n, parte, raggio = 0) {
    if (this.protetta(e, n, raggio)) return null;
    const i = Math.floor(e / this.C), j = Math.floor(n / this.C), k = `${i},${j}`;
    let c = this.mappa.get(k);
    if (!c) this.mappa.set(k, (c = { i, j, piene: null, minori: null, mesh: null, livello: -1 }));
    if (c.mesh) {
      if (!this.ripetizione) console.warn('[Celle] strato aggiunto a una cella già chiusa', k, parte);
      else { const s = this._scarto ??= new TileBuilder(512); s.n = 0; return s; }   // riquadro rifatto: la cella c'è già
    }
    return (c[parte] ??= new TileBuilder(512));
  },

  /** Chiude le celle del riquadro `t` (dopo i suoi strati): una mesh per cella, spenta finché update non la accende. */
  chiudi(t, material) {
    for (let i = Math.round(t.e0 / this.C); i < Math.round(t.e1 / this.C); i++) {
      for (let j = Math.round(t.n0 / this.C); j < Math.round(t.n1 / this.C); j++) {
        const c = this.mappa.get(`${i},${j}`);
        if (!c || c.mesh || !(c.piene?.n || c.minori?.n)) continue;
        const tb = new TileBuilder(1);
        if (c.piene) tb.append(c.piene);
        const s = tb.n;
        if (c.minori) tb.append(c.minori);
        if (tb.runs) c.fonti = tb.runs;                       // fase 4, blocco 1: fonti dei triangoli (solo con ?debug&fonti)
        const geo = tb.build();
        rilasciaCopie(geo);                                   // scatola e sfera, poi copia liberata dopo l'invio (blocco 4)
        const mesh = new THREE.Mesh(geo, material);
        mesh.name = `cella-${i}-${j}`;
        mesh.matrixAutoUpdate = false;
        mesh.receiveShadow = true;
        mesh.visible = false;
        const bb = geo.boundingBox;
        Object.assign(c, { mesh, s, centro: t.fine, n: tb.n, e0: i * this.C, e1: (i + 1) * this.C, n0: j * this.C, n1: (j + 1) * this.C, y0: bb.min.y, y1: bb.max.y });
        c.piene = c.minori = null;
        this.lista.push(c);
        this.daInviare.push(c);
        this.group.add(mesh);
      }
    }
  },

  /**
   * A ogni fotogramma: livello di ogni cella secondo la distanza dalla camera (dal punto più vicino della scatola della
   * cella), con l'isteresi di CONFIG.celle.isteresi: 2 tutta, 1 solo i minori, 0 spenta. Le ombre solo per le celle accese
   * dentro il quadrato delle ombre (`fuoco`, mezzo lato `raggio`: segue il mezzo), e sul telefono solo nel centro storico.
   */
  update(camera, fuoco = null, raggio = 90) {
    const { facciate, minori, isteresi } = CONFIG.celle, k = this.light ? 'light' : 'pc', Rf = facciate[k], Rm = minori[k];
    this._dopoInvio();
    const p = camera.position, e = p.x, n = -p.z, y = p.y;
    for (const c of this.lista) {
      const de = Math.max(c.e0 - e, 0, e - c.e1), dn = Math.max(c.n0 - n, 0, n - c.n1), dy = Math.max(c.y0 - y, 0, y - c.y1);
      const d = Math.hypot(de, dn, dy);
      const su = (L, R) => (c.livello >= L ? d < R + isteresi : d < R);
      const liv = c.s > 0 && su(2, Rf) ? 2 : c.n > c.s && su(1, Rm) ? 1 : 0;
      if (liv !== c.livello) {
        c.livello = liv;
        c.mesh.visible = liv > 0;
        if (liv === 2) c.mesh.geometry.setDrawRange(0, c.n * 3);
        else if (liv === 1) c.mesh.geometry.setDrawRange(c.s * 3, (c.n - c.s) * 3);
      }
      if (liv > 0) {
        const fe = fuoco ? fuoco.x : e, fn = fuoco ? -fuoco.z : n;
        const se = Math.max(c.e0 - fe, 0, fe - c.e1), sn = Math.max(c.n0 - fn, 0, fn - c.n1);
        c.mesh.castShadow = se <= raggio && sn <= raggio && (!this.light || c.centro);
      }
    }
    this._invia();
  },

  /**
   * Fase 4, blocco 4: una geometria va alla scheda video solo quando Three.js la disegna, e solo allora la sua copia in
   * memoria si libera (rilasciaCopie). Le celle spente (quasi tutte: si accendono entro 200 m) la tenevano per sempre,
   * 60–66 MB. Qui, dopo il calcolo dei livelli e prima di renderer.render, fino a `INVIO` celle spente per
   * fotogramma si mostrano con zero triangoli da disegnare (drawRange vuoto, niente frustum culling): Three.js le manda alla
   * scheda senza disegnare nulla (nessun triangolo, nessun pixel; ma ogni invio conta come una draw call, vedi INVIO); al
   * fotogramma dopo `_dopoInvio` le rispegne. Sui telefoni la memoria della scheda e quella della pagina sono la stessa: cala la
   * memoria JavaScript, non quella della pagina.
   */
  _invia() {
    const max = INVIO;
    while (this.inviate.length < max && this.daInviare.length) {
      const c = this.daInviare.pop();
      if (c.livello > 0) continue;                           // accesa: ci va da sé
      c.mesh.geometry.setDrawRange(0, 0);
      c.mesh.frustumCulled = false;
      c.mesh.castShadow = false;
      c.mesh.visible = true;
      this.inviate.push(c);
    }
  },
  _dopoInvio() {
    for (const c of this.inviate) {
      c.mesh.frustumCulled = true;
      c.mesh.geometry.setDrawRange(0, Infinity);           // come prima dell'invio
      c.mesh.visible = false;
      c.livello = -1;                                        // il livello si ricalcola subito (visibilità e drawRange)
    }
    this.inviate.length = 0;
  },
};

export { Celle };
