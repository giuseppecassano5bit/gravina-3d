// Sezione 0 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).

/* ═══════════════════════════════════════════════════════════════════════
 * 0. CONFIGURAZIONE
 *    Tutti i "numeri magici" del progetto in un unico posto.
 * ═══════════════════════════════════════════════════════════════════════ */
const CONFIG = {
  /** Origine del sistema locale: la Cattedrale (deve coincidere con GEO.meta.origine). */
  origin: { lat: 40.8174, lon: 16.4134 },

  drive: {
    cruiseSpeed: 8.5,       // m/s (~30 km/h): ritmo da centro storico
    junctionSpeed: 5.5,     // m/s quando si avvicina un incrocio con scelta
    bridgeSpeed: 6,         // m/s sul Ponte Acquedotto, per goderselo
    accelRate: 1.3,         // rapidità con cui la velocità insegue l'obiettivo
    decisionDistance: 38,   // m prima dell'incrocio: si apre la scelta
    slowDistance: 22,       // m prima dell'incrocio: si rallenta
    yawLookahead: 3.2,      // m: l'auto "guarda" questo punto avanti
    yawSmoothing: 10,       // rigidità dello sterzo visivo
    brakeRate: 7,           // m/s² di frenata quando si mette in pausa
    startDelay: 1.4,        // s tra il clic su "Parti" e la partenza
    walkSpeed: 2.6,         // m/s a piedi: più svelto del passo vero (1,4), per non annoiare
    runSpeed: 5.4,          // blocco 4.6: a piedi con l'acceleratore (Shift o «Corri») la figurina corre
    parkGap: 3.2,           // m: il mezzo si ferma a questa distanza dall'imbocco pedonale, e aspetta così all'uscita
    parkBrake: 2.6,         // m/s² di frenata verso l'imbocco pedonale
    stepOut: 0.9, stepIn: 0.7,   // s per scendere dal mezzo e per risalire
    // Acceleratore (blocco E; dal blocco 4.5 anche sul telefono, col pulsante): tenuto premuto il mezzo va verso la
    // sua velocità massima (VEHICLES[].top), con una salita morbida (`boostRate`). Blocco 4.5 (decisione del
    // committente): agli incroci tira dritto, sulla via più dritta, e rallenta solo quanto serve per la curva
    // (`lateral`, m/s² di accelerazione laterale); se si sceglie un'altra uscita, la prende.
    boostRate: 1.6,
    lateral: 4,
    // Blocco 4.4: ma mai oltre il limite della strada, in km/h: centro storico; in città e fuori città per classe
    // (secondaria, terziaria, residenziale, living street, pedonale, sentiero, carrareccia); sterrati.
    limits: { z0: 30, city: [70, 60, 50, 30, 30, 30, 30], country: [Infinity, Infinity, 90, 40, 30, 30, 40], dirt: 50 },
    brake: 4.5,             // m/s²: frenata prima degli incroci e quando la via dopo è più lenta
  },

  road: {
    sampleStep: 1, lift: 0.06, curbDepth: 0.5,
    maxGrade: 0.18,                      // pendenza massima delle vie carrabili (blocco D nel centro storico, E ovunque)
    /** Larghezza (m) per classe OSM: secondaria, terziaria, residenziale, zona 30, pedonale, sentiero. */
    widths: [8, 7, 4.6, 4.2, 4.5, 3.2],
    turnWidth: 3.6,          // inversioni a goccia negli slarghi
  },

  terrain: {
    cell: 5,                 // lato della griglia (m) nel centro storico: basso = più faccette
    jitter: 1.2,             // sfalsamento dei vertici per un look scolpito
    // fondo della gravina: dal blocco 6 il fondo disegnato segue il letto del torrente (GEO.riverY, dal DTM: da −40 a nord
    // a −52 m a sud); questa è la quota di riferimento delle fasce di tufo e quella di riserva senza riverY
    floorY: -46,
    baseY: -130,             // fondo della zolla (la valle a sud della città scende a −100 m)
    /**
     * Terreno disegnato a mano (canyon, rioni) in questo riquadro [est min, est max, nord min,
     * nord max]; fuori, le quote reali Copernicus. Tra i due, una sfumatura di `band` metri; a sud
     * (`bandSouth`) più lunga, perché lì le quote reali scendono di 15–30 m sotto l'altopiano (blocco D).
     */
    proc: [-360, 460, -380, 600], band: 230, bandSouth: 220,   // blocco E: a nord e a est da 110 a 230 m, per vie entro il 18%
    sud: { n: [-212, -252], e: [40, 110] },   // canyon a sud: da nord −212 a −252 il terreno a mano lascia il posto al DTM, a ovest di est 40–110
    nord: [[-50, 372], [10, 305]], bandNord: 40,   // canyon a nord del ponte: oltre questa linea (a ovest e a est dei due punti resta alla loro quota nord) il DTM, in 40 m
    relief: 1,               // blocco N1: esagerazione della guida delle quote del centro storico (×1; ×1,5 di riserva)
  },

  /** Città moderna a riquadri (zona Z1) e campagna attorno (Z2). */
  city: {
    semi: [-840, -2580],     // perimetro-nord: angolo fisso da cui si contano i riquadri quando fanno da seme (alberi)
    cells: [5, 15, 30],      // lato della griglia del terreno (m): centro storico, città, campagna
    fogNear: 420, fogFar: 1100, far: 1250,   // la nebbia chiude la vista prima della fine della camera
    buildBudget: 7,          // ms per fotogramma dedicati a costruire i riquadri in sottofondo
    roadLift: 0.1,           // m: nastri delle vie sopra il terreno
    refine: 7.5,             // m: maglia vicina dei riquadri con vie in trincea o in rilevato oltre 2 m (blocco M1)
    trees: 1,                // densità degli alberi (0,5 sul profilo leggero)
    // Livelli di dettaglio dei riquadri (m dalla camera): oltre la prima soglia la versione
    // semplificata, sotto la seconda di nuovo quella piena (isteresi, niente sfarfallii).
    lod: { pc: [560, 520], light: [420, 380],
      // fase 4, blocco 8: oltre questa distanza il livello «molto lontano» (per il V-22 in quota; vedi Tiles._molto), dentro
      // la nebbia (420–1 100 m): scelto sulle misure del blocco (docs/DESIGN.md, 8)
      molto: { pc: [900, 860], light: [700, 660] } },
    // Streaming dei riquadri (zolle-streaming). Un riquadro serve se è entro `carica` m in pianta dalla camera o dal mezzo,
    // oppure se è inquadrato (nebbia e piano lontano si misurano in profondità: agli angoli dello schermo si vede oltre quel
    // raggio). Si scarica solo se non serve, è oltre `scarica` m e non è inquadrato da `attesa` s. `liberi`: quanti riquadri
    // scaricabili restano vivi al massimo (cadono prima i più lontani fra quelli che non servono).
    stream: { carica: 1200, scarica: 1350, attesa: 4, liberi: 60 },
  },

  /**
   * Fase 4, blocco 2 (grado C, scelto dal committente): celle da 60 m per le parti solo da vicino (src/celle.js).
   * `facciate`: m dalla camera entro cui le facciate rilevate sono piene (oltre: muro col colore e aperture dello shader);
   * `minori`: entro cui si vedono i dettagli minori (arredo, ringhiere, giardini e balconi delle villette, torrini);
   * `isteresi`: m in più per spegnere (niente sfarfallii); `protette`: [est, nord, raggio] dove nulla va nelle celle
   * (la skyline: Cattedrale con campanile, Curia, Domenicane e belvedere; Sant'Agostino con convento e chiostro).
   */
  celle: {
    facciate: { pc: 150, light: 100 },
    minori: { pc: 200, light: 120 },
    isteresi: 10,
    margine: 15,
    protette: [[5, -2, 58], [62, -148, 48]],
  },

  buildings: {
    floorHeight: 3.3,        // altezza di un piano (m)
    maxWindows: 32000,       // tetto alle finestre del centro storico
    near: 180,               // blocco N1: m dalla camera entro cui si vedono balconi, ringhiere e vasi
  },

  camera: {
    fov: 45, fovPortrait: 62,
    chaseDistance: 12, chaseHeight: 18, lookAhead: 8,   // vista da plastico, abbastanza dall'alto per i vicoli
    maxLift: 22,             // m: quanto può salire la camera per scavalcare i tetti nei vicoli
    /** Blocco 4.4, dopo il teletrasporto: direzioni provate attorno al mezzo (gradi, 0 = dietro) e tetti
     *  controllati attorno alla camera, [raggio, margine sotto la camera] in metri. */
    snapAims: [0, 25, -25, 50, -50], snapRing: [[0, 6], [4, 6], [8, 5], [12, 4], [16, 2], [20, 0.5]],
    snapHold: 2.5,           // s in cui, dopo il teletrasporto, la camera tiene l'inquadratura libera prima di scendere
    walk: { distance: 6.5, height: 4.6, lookAhead: 2.5, maxLift: 15 },   // a piedi: più bassa e più vicina alla figurina
    /** Camera libera: si gira attorno al mezzo trascinando; resta dov'è finché non si preme «Segui il mezzo» (blocco M1). */
    orbit: { minDist: 8, maxDist: 70, minElev: 10, maxElev: 80 },
    /**
     * Giro automatico: [angolo attorno al mezzo in gradi (0 = dietro, + = verso sinistra), fattore
     * d'inclinazione, durata in s]. Negli ultimi `junction` metri prima di un incrocio con scelta la
     * camera torna dietro, per vedere dove si va.
     */
    auto: { junction: 22, shots: [[0, 1, 4], [32, 0.85, 7], [0, 1, 3], [160, 0.7, 6], [0, 1, 3], [-30, 0.85, 7], [0, 1, 3], [-70, 0.62, 6], [0, 1, 3], [120, 0.6, 6]],
      slopeShots: [[40, 1], [70, 0.85], [-45, 1], [-75, 0.85], [35, 1], [-40, 1]] },   // blocco N1: in salita e in discesa
    slopeElev: 30,           // blocco N1: inclinazione (gradi) dell'inseguimento in pendenza (56° in piano)
    vistaCooldown: 25,       // s di riposo tra due panoramiche sulla gravina
    /**
     * Vetrina: durata (s) del primo piano del mezzo, del volo, del campo lungo sul ponte.
     * Campo lungo, rispetto alla testata est del ponte: [di lato lungo il ponte (+ verso ovest),
     * indietro verso sud, in alto, punto guardato lungo il ponte, e se servono la sua quota (−3) e la
     * sua distanza verso sud (−2)], in orizzontale e in verticale. In verticale (blocco M3) è un campo
     * medio sul mezzo, che arriva alla testata da nord-est accanto alla Fontana della Stella.
     */
    showroom: { close: 9, move: 3.5, wide: 10, landscape: [40, 100, 0, 30], portrait: [12, 14, 6, -5, 0.5, -8.5] },
    /** Mongolfiera: giro largo attorno al pallone (distanza, inclinazione in gradi, giri al minuto) e vista dalla cesta. */
    balloon: { dist: 52, elev: 14, rpm: 0.45, minDist: 26, maxDist: 160, eye: 1.75, down: 16 },
  },

  /**
   * Mongolfiera (blocco M3): giro fisso, curva chiusa sui punti [est, nord, quota dal suolo] (piano del
   * 01/10/2026). Decollo sul prato degli scavi di Botromagno (dentro w484764621, a 37 m dalla rovina più
   * vicina e a più di 300 m dalle vie), poi Necropoli, Madonna della Stella e Ponte Acquedotto, Piaggio,
   * San Francesco, Porta San Michele, Piazza della Repubblica, Purgatorio, Cattedrale, Fondovito, Sette
   * Camere, il resort e il ciglio ovest. `speed` in m/s (circa 7 minuti per 2,7 km); la quota sale da sola
   * per restare `clearance` m sopra tetti, monumenti e terreno entro `radius` m (non al decollo e
   * all'atterraggio, `free`: metri dall'inizio e dalla fine del giro).
   */
  balloon: {
    tour: [[-379, 685, 0], [-215, 470, 70], [-55, 300, 60], [30, 170, 75], [226, 222, 65], [398, -25, 65], [317, -2, 70],
      [132, 9, 65], [12, 11, 60], [-30, -125, 70], [-170, -140, 90], [-225, 90, 100], [-300, 380, 130]],
    speed: 6.5, ramp: [55, 70], clearance: 30, radius: 40, free: [120, 150],
    far: 300,                // m: i luoghi più lontani dal giro si raggiungono in auto
    minorLabels: 150,        // m: dalla mongolfiera le etichette senza scheda solo entro questa distanza
  },

  /** Sole al tramonto (Golden hour): azimut da Nord in senso orario, elevazione radente sull'orizzonte. */
  sun: { azimuthDeg: 248, elevationDeg: 11.5 },

  debug: new URLSearchParams(location.search).has('debug'),
};

/** Palette del diorama (colori sRGB). */
const PALETTE = {
  townGround: '#d8c59a', slope: '#c9b07a', scrub: '#7f8a4a', scrubDark: '#66743c', ledge: '#9a9152',
  fieldGold: '#c8b066', fieldOlive: '#a3a05a', fieldOchre: '#b99a6a',
  paving: '#e6dac0', curb: '#b9a582', plaza: '#ece2cb', park: '#8f9a55',
  river: '#6f9b92', plinth: '#3b2c22', cave: '#3a2a1f',
  skirt: ['#c9ac74', '#b99a62', '#d2b77f', '#a8895a'],
  strata: ['#e4dfd2', '#d6d0c1', '#cac3b1', '#bcb4a1'],   // blocco N5b (richiesta del committente): calcare grigio-bianco, non più tufo giallo
  /** Facciate: tufo, calce, intonaci chiari (centro storico) e intonaci moderni. */
  facadesOld: ['#e8d5a6', '#e1c894', '#d9bd86', '#efe4c8', '#f2ecdc', '#d6c29b', '#e4cf9e'],
  facadesNew: ['#ece6d8', '#e3dccb', '#d9d2c2', '#efe4c8', '#d8cbb0', '#cfc6b6'],
  roofFlat: ['#d8ccb2', '#cfc2a6', '#e0d5bd', '#c9bb9e'],
  roofTiles: ['#b5653e', '#a85a36', '#bf7248', '#9c5433'],
  stone: '#d9c08a', stoneDark: '#c4a468',
  shutters: ['#5b3f2a', '#4a5e45', '#2f2a26', '#6b4a33', '#3f5a5a'],
};

export { CONFIG, PALETTE };
