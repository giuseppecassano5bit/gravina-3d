// Sezione 11c del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import { damp, smoothstep } from '../util.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 11c. SUONI DEL BOSCO (blocco L, rifatti nei blocchi M2 e 4.6): generati con
 *      Web Audio, nessun file né registrazione. Solo quando si è davvero dentro
 *      il bosco (forestAmount), con 3 s di dissolvenza all'entrata e all'uscita.
 *      Blocco 4.6, seconda versione (il committente, che il bosco lo conosce: i
 *      canti di prima «non sono tipici», «meno cupa»): il coro dei grilli che non
 *      smette mai, le cicale a frasi, ogni tanto un gufo comune o una civetta, di
 *      rado i grugniti lontani di un cinghiale; niente vento, niente lupo. Fonti
 *      nel README (formulario Natura 2000 IT9120008 per il gufo comune, il Parco
 *      dell'Alta Murgia per la civetta, il Corpo forestale per il cinghiale).
 *      Passi morbidi solo a piedi, più fitti e decisi di corsa. Interruttore
 *      «Suoni del bosco» nella pausa (ricordato); se la radio è accesa, nel bosco
 *      scende al 35%.
 *      Blocco N4 (sì del committente): vicino al Casino di Meninni (Meninni.amount),
 *      con lo stesso interruttore, il bosco tace e restano il vento che sale e
 *      scende, con un ululato sottile (più basso dal blocco 4.6), e i corvi.
 *      Prova: node bosco.mjs (file .wav da ascoltare in tools/test/shots).
 * ═══════════════════════════════════════════════════════════════════════ */
const ForestSound = (() => {
  let ctx = null, master, wind, windLp, howl, howlBp, near, far, noise, white, on = true, unlocked = false, level = 0;
  const due = {};
  try { on = localStorage.getItem('gravina3d.bosco') !== '0'; } catch { /* pazienza */ }
  const R = Math.random;

  /** Il contesto (dal vivo un AudioContext; per le prove un OfflineAudioContext) e i suoi nodi fissi. */
  function setup(c = new AudioContext()) {
    ctx = c;
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    // rumore rosso (più cupo del rosa) in un buffer di 4 s: il vento del Casino di Meninni
    const n = ctx.sampleRate * 4, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; }
    noise = buf;
    // rumore bianco di 2 s: fruscii tra le foglie, il soffio della vipera, i «tic» del geco
    const wb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    white = wb;
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; src.start(0, Math.random() * 4);
    windLp = ctx.createBiquadFilter(); windLp.type = 'lowpass'; windLp.frequency.value = 200; windLp.Q.value = 0.3;
    wind = ctx.createGain(); wind.gain.value = 0;
    src.connect(windLp).connect(wind).connect(master);
    // blocco N4: l'ululato del vento al Casino di Meninni, una banda stretta del rumore che sale e scende
    howlBp = ctx.createBiquadFilter(); howlBp.type = 'bandpass'; howlBp.frequency.value = 340; howlBp.Q.value = 7;
    howl = ctx.createGain(); howl.gain.value = 0;
    src.connect(howlBp).connect(howl).connect(master);
    // vicino (asciutto) e lontano (filtrato, con un'eco morbida): i versi lontani sembrano nel bosco
    near = ctx.createGain(); near.connect(master);
    far = ctx.createBiquadFilter(); far.type = 'lowpass'; far.frequency.value = 2400;
    const dly = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain();
    dly.delayTime.value = 0.23; fb.gain.value = 0.32; wet.gain.value = 0.5;
    far.connect(master); far.connect(dly); dly.connect(fb).connect(dly); dly.connect(wet).connect(master);
  }

  /** Distanza a caso: [uscita, volume relativo, panorama]. */
  const where = (farFrom = 0.55) => { const dist = R(); return [dist > farFrom ? far : near, 1 - dist * 0.6, R() * 1.6 - 0.8]; };

  /** Una nota fischiata: da f0 a f1 in `len` s, attacco morbido, un filo di vibrato e un'armonica tenue. */
  function tone(t, f0, f1, len, amp, pan, out, { vib = 0.012, harm = 0.12, type = 'sine' } = {}) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain(), p = ctx.createStereoPanner();
    const v = ctx.createOscillator(), vg = ctx.createGain();
    o.type = type; o2.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    o2.frequency.setValueAtTime(f0 * 2, t); o2.frequency.exponentialRampToValueAtTime(f1 * 2, t + len);
    v.frequency.value = 5 + R() * 4; vg.gain.value = f0 * vib; v.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + Math.min(0.04, len / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g2.gain.value = harm;
    p.pan.value = pan;
    o.connect(g); o2.connect(g2).connect(g); g.connect(p).connect(out);
    for (const x of [o, o2, v]) { x.start(t); x.stop(t + len + 0.05); }
  }

  // ── Blocco 4.6, seconda versione (il committente, che il bosco lo conosce: «solo grilli e cicale, ogni tanto qualche
  //    gufo o civetta e qualche cinghiale»; i canti di prima «non sono tipici») ─────────────────────────────────────
  /** Un grillo: treni di tre-quattro impulsi acuti e brevi, per qualche secondo, a una distanza a caso. */
  function grillo(t0, dur = 6 + R() * 8) {
    const [out, k, pan] = where(0.5), f = 4200 + R() * 700, pulses = 3 + Math.floor(R() * 2), gap = 0.5 + R() * 0.35, amp = 0.013 * k;
    for (let tt = t0; tt < t0 + dur; tt += gap + R() * 0.06) {
      for (let q = 0; q < pulses; q++) {
        const s0 = tt + q * 0.042, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
        o.frequency.value = f; g.gain.setValueAtTime(0.0001, s0); g.gain.exponentialRampToValueAtTime(amp, s0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, s0 + 0.03);
        p.pan.value = pan; o.connect(g).connect(p).connect(out); o.start(s0); o.stop(s0 + 0.04);
      }
    }
  }
  /** Il coro dei grilli: tre o quattro grilli insieme, ognuno col suo tono e il suo ritmo (sempre, al tramonto). */
  function grilli(t) { for (let q = 0, n = 3 + Math.floor(R() * 2); q < n; q++) grillo(t + R() * 2, 8 + R() * 6); }
  /**
   * Cicale: un frinire brillante e ritmato, rumore tra 4 e 7 kHz battuto una trentina di volte al secondo, che cresce,
   * pulsa a frasi e si spegne; una o due cicale da lati diversi.
   */
  function cicale(t) {
    for (let v = 0, n = 1 + (R() < 0.5 ? 1 : 0); v < n; v++) {
      const t0 = t + v * (1 + R() * 2), dur = 7 + R() * 7, pan = (R() * 1.2 - 0.6) || 0.3, f = 4800 + R() * 1200;
      const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), am = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      const phr = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner();
      src.buffer = white; src.loop = true; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 3;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3400; hp.Q.value = 0.8;   // niente bassi: solo il frinire
      lfo.type = 'square'; lfo.frequency.value = 28 + R() * 10; lg.gain.value = 0.5; am.gain.value = 0.5; lfo.connect(lg).connect(am.gain);
      // le frasi: «zi-zi-zi» che salgono e calano piano, quattro o cinque al secondo dentro un respiro di un paio di secondi
      phr.gain.setValueAtTime(0.25, t0);
      for (let tt = t0; tt < t0 + dur; tt += 0.22 + R() * 0.05) { phr.gain.setTargetAtTime(1, tt, 0.02); phr.gain.setTargetAtTime(0.35, tt + 0.12, 0.03); }
      const amp = 0.03 * (0.7 + R() * 0.3);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(amp, t0 + 1.5);
      g.gain.setValueAtTime(amp, t0 + dur - 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      p.pan.value = pan;
      src.connect(bp).connect(am).connect(hp).connect(phr).connect(g).connect(p).connect(near);
      src.start(t0, R() * 1.5); src.stop(t0 + dur + 0.05); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
    }
  }
  /** Gufo comune (formulario Natura 2000): «huu» bassi, morbidi e radi, lontani. */
  function gufo(t) {
    const pan = R() * 1.2 - 0.6, f = 370 + R() * 30;
    for (let q = 0, n = 4 + Math.floor(R() * 3); q < n; q++) tone(t + q * 2.5, f, f * 0.96, 0.32, 0.03, pan, far, { harm: 0.05, vib: 0.006 });
  }
  /** Civetta: il «chiùu» lamentoso che sale e ricade, due o tre volte, a qualche secondo l'uno dall'altro. */
  function civetta(t) {
    const [out, k, pan] = where(0.45), f = 1050 + R() * 120;
    for (let q = 0, n = 2 + Math.floor(R() * 2); q < n; q++) {
      const tt = t + q * (3 + R() * 1.5);
      tone(tt, f * 0.82, f * 1.08, 0.18, 0.034 * k, pan, out, { harm: 0.06, vib: 0.006 });
      tone(tt + 0.18, f * 1.08, f * 0.9, 0.32, 0.03 * k, pan, out, { harm: 0.06, vib: 0.01 });
    }
  }
  const notturni = (t) => (R() < 0.5 ? gufo : civetta)(t);

  /** Cinghiale: tre o quattro grugniti bassi e morbidi, lontani. */
  function cinghiale(t) {
    const pan = R() * 1.4 - 0.7;
    for (let q = 0; q < 3 + Math.floor(R() * 2); q++) {
      const tt = t + q * (0.32 + R() * 0.2), o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), f = 85 + R() * 30;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.15, tt); o.frequency.exponentialRampToValueAtTime(f, tt + 0.18);
      lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 2;
      g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.07, tt + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.22);
      p.pan.value = pan; o.connect(lp).connect(g).connect(p).connect(far); o.start(tt); o.stop(tt + 0.25);
    }
  }

  /**
   * Corvo (blocco N4): due-quattro «cra» rauchi, un dente di sega che scende di tono passato da due formanti, con un
   * tremolo veloce che lo rende roco; a una distanza a caso.
   */
  function crow(t0 = ctx.currentTime + 0.05) {
    const dist = R(), pan = R() * 1.6 - 0.8, out = dist > 0.5 ? far : near, amp = 0.06 * (1 - dist * 0.55);
    const f = 360 + R() * 160;
    for (let q = 0, n = 2 + Math.floor(R() * 3); q < n; q++) {
      const t = t0 + q * (0.34 + R() * 0.12), len = 0.22 + R() * 0.12;
      const o = ctx.createOscillator(), rasp = ctx.createOscillator(), rg = ctx.createGain(), am = ctx.createGain();
      const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), mix = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * (1.08 + R() * 0.05), t); o.frequency.exponentialRampToValueAtTime(f * 0.78, t + len);
      rasp.type = 'square'; rasp.frequency.value = 38 + R() * 14; rg.gain.value = 0.45; am.gain.value = 0.55;
      rasp.connect(rg).connect(am.gain);
      f1.type = 'bandpass'; f1.frequency.value = 1150 + R() * 200; f1.Q.value = 2.2;
      f2.type = 'bandpass'; f2.frequency.value = 2300 + R() * 300; f2.Q.value = 3;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.025); g.gain.setValueAtTime(amp, t + len * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      p.pan.value = pan; mix.gain.value = 1;
      o.connect(am); am.connect(f1).connect(mix); am.connect(f2).connect(mix); mix.connect(g).connect(p).connect(out);
      for (const x of [o, rasp]) { x.start(t); x.stop(t + len + 0.05); }
    }
  }

  // L'audio parte solo dopo un gesto (regola dei browser): il primo tocco o tasto lo sblocca.
  const unlock = () => { unlocked = true; };
  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('keydown', unlock, { once: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (ctx && !(ctx instanceof OfflineAudioContext)) (document.hidden ? ctx.suspend() : level > 0 && ctx.resume()); });

  /** Ogni verso da solo, col suo nome (prove e catalogo dei .wav) e quanto dura più o meno (s). */
  const SPECIE = { grilli: [grilli, 14], cicale: [cicale, 16], gufo: [gufo, 15], civetta: [civetta, 9], cinghiale: [cinghiale, 2.5] };
  // Ritmo dei versi: [funzione, secondi tra uno e l'altro (minimo, in più a caso)]. I grilli non smettono mai.
  const CALLS = { grilli: [grilli, 7, 4], cicale: [cicale, 14, 12], notturni: [notturni, 35, 30], cinghiale: [cinghiale, 90, 60] };

  return {
    onChange: null,
    get on() { return on; },
    get level() { return level; },
    toggle() {
      on = !on;
      try { localStorage.setItem('gravina3d.bosco', on ? '1' : '0'); } catch { /* pazienza */ }
      this.onChange?.();
    },
    /** Prove (?debug): suona subito un verso (una specie di SPECIE, un gruppo di CALLS o 'crow'). */
    play(k) {
      if (!ctx) setup(); ctx.resume(); master.gain.value = 0.8;
      const t = ctx.currentTime + 0.05;
      (k === 'crow' ? crow : (SPECIE[k] ?? CALLS[k])[0])(t);
    },
    /**
     * Prove (bosco.mjs): rende senza altoparlanti (OfflineAudioContext) `seconds` secondi di bosco. `mode` 'passeggiata':
     * il bosco come dal vivo, coi versi rari più fitti perché si sentano tutti; 'versi': ogni specie una volta, in fila.
     * Restituisce i due canali, la frequenza e l'elenco [secondo, verso].
     */
    async render(seconds = 90, mode = 'passeggiata') {
      const saved = [ctx, master, wind, windLp, howl, howlBp, near, far, noise, white], sr = 44100, log = [];
      const oc = new OfflineAudioContext(2, Math.round(sr * seconds), sr);
      setup(oc);
      master.gain.value = 0.8;
      if (mode === 'versi') {
        let t = 0.5;
        for (const [k, [fn, len]] of Object.entries(SPECIE)) { if (t + len > seconds) break; fn(t); log.push([+t.toFixed(1), k]); t += len + 1; }
      } else {
        const next = {};
        for (const [k, [, a, b]] of Object.entries(CALLS)) next[k] = 0.5 + (k === 'grilli' ? 0 : R() * (a + b) * 0.2);
        for (let t = 0; t < seconds - 3; t += 0.25) {
          for (const [k, [fn, a, b]] of Object.entries(CALLS)) {
            if (t < next[k]) continue;
            fn(t); log.push([+t.toFixed(1), k]);
            next[k] = t + (a + R() * b) * (k === 'grilli' || k === 'cicale' ? 1 : 0.4);
          }
        }
      }
      const buf = await oc.startRendering();
      [ctx, master, wind, windLp, howl, howlBp, near, far, noise, white] = saved;
      return { left: buf.getChannelData(0), right: buf.getChannelData(1), sr, log };
    },
    /**
     * A ogni fotogramma: `inside` (0–1, quanto si è nel bosco), `tetro` (0–1, quanto si è vicini al Casino di Meninni,
     * blocco N4), a piedi e a che velocità, in pausa. Il livello sale e scende in circa 3 s; sotto una soglia il contesto
     * audio si sospende.
     */
    update(dt, { inside, tetro = 0, onFoot, speed, paused }) {
      const bosco = smoothstep(0.45, 0.8, inside), casino = tetro > bosco;
      const want = on && unlocked && !document.hidden ? Math.max(bosco, tetro) * (paused ? 0.5 : 1) : 0;
      level += (want - level) * damp(0.8, dt);
      if (level < 0.005 && want === 0) {
        if (ctx && ctx.state === 'running' && level > 0) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.2); }
        if (ctx && ctx.state === 'running') ctx.suspend();
        level = want ? level : 0;
        return;
      }
      if (!ctx) {
        setup();
        const t = ctx.currentTime;                         // i versi rari non arrivano tutti appena si entra
        for (const [k, [, a, b]] of Object.entries(CALLS)) due[k] = t + (k === 'grilli' ? 0.5 : a * 0.3 + R() * b);
        due.crow = t + 1.5;
      }
      if (ctx.state !== 'running') ctx.resume();
      const t = ctx.currentTime;
      master.gain.setTargetAtTime(level * 0.8, t, 0.1);
      if (casino) {
        // blocco N4: al Casino il vento sale e scende di più, con l'ululato sottile (dimezzato nel blocco 4.6); poi i corvi
        const rise = 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.083 + 0.7);
        wind.gain.setTargetAtTime(0.04 + 0.1 * rise, t, 1.2);
        windLp.frequency.setTargetAtTime(220 + 300 * rise, t, 1.2);
        howl.gain.setTargetAtTime(0.002 + 0.011 * rise * rise, t, 1.5);
        howlBp.frequency.setTargetAtTime(300 + 170 * rise + 30 * Math.sin(t * 0.9), t, 0.8);
        if (!paused && t > due.crow) { crow(t + 0.05); due.crow = t + 3 + R() * 8; }
      } else {
        wind.gain.setTargetAtTime(0, t, 1.5);                      // seconda versione del blocco 4.6: niente brezza, era cupa
        howl.gain.setTargetAtTime(0, t, 1);
        if (!paused) for (const [k, [fn, a, b]] of Object.entries(CALLS)) if (t > due[k]) { fn(t + 0.05); due[k] = t + a + R() * b; }
      }
    },
  };
})();

export { ForestSound };
