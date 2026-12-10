// Sezione 11b del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import { clamp } from '../util.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 11b. RADIO: musica ambient generata dal codice (Web Audio), nessun file.
 *      Pianoforte morbido con note rade, pedale lungo e riverbero, su accordi
 *      lenti: brani originali «alla Minecraft», rilassati. Ogni brano ha la
 *      sua tonalità, il suo passo e il suo timbro; le note escono da un
 *      generatore pseudo-casuale con seme, quindi ogni brano torna uguale.
 * ═══════════════════════════════════════════════════════════════════════ */
const Radio = (() => {
  // Timbri: [multiplo della frequenza, ampiezza, forma d'onda], durata della nota (s), brillantezza (Hz).
  const PIANO = { osc: [[1, 1, 'sine'], [2, 0.22, 'triangle'], [3, 0.05, 'sine']], len: 4.5, bright: 2600 };
  const CELESTA = { osc: [[1, 0.8, 'sine'], [4, 0.16, 'sine']], len: 3, bright: 4200 };
  const FLAUTO = { osc: [[1, 1, 'triangle'], [2, 0.08, 'sine']], len: 3.6, bright: 1800 };
  // Accordi in semitoni dalla tonica (`root`, nota MIDI); `pad`: tappeto d'archi morbido.
  const TRACKS = [
    { title: 'Tufo', root: 60, bpm: 60, voice: PIANO, density: 0.5, pad: true, chords: [[0, 4, 7, 11, 14], [5, 9, 12, 16], [-3, 0, 4, 7], [7, 11, 14, 19]] },
    { title: 'Chianche', root: 62, bpm: 54, voice: CELESTA, density: 0.42, pad: false, chords: [[0, 3, 7, 10, 14], [-2, 2, 5, 9], [-4, 0, 3, 7], [5, 9, 12, 15]] },
    { title: 'Botromagno', root: 55, bpm: 50, voice: PIANO, density: 0.34, pad: true, chords: [[0, 4, 7, 11], [-3, 0, 4, 7, 14], [5, 9, 12, 16], [2, 7, 9, 14]] },
    { title: 'Fondovito', root: 57, bpm: 58, voice: FLAUTO, density: 0.46, pad: true, chords: [[0, 3, 7, 14], [-4, 0, 3, 7], [3, 7, 10, 14], [-5, -2, 2, 7]] },
    { title: 'Acquedotto', root: 64, bpm: 62, voice: PIANO, density: 0.55, pad: false, chords: [[0, 4, 7, 11, 14], [-3, 0, 4, 7], [5, 9, 12, 16], [7, 11, 14, 16]] },
    { title: 'Piaggio', root: 53, bpm: 52, voice: CELESTA, density: 0.38, pad: true, chords: [[0, 4, 7, 11], [-3, 0, 3, 7], [-2, 2, 5, 9], [0, 5, 7, 12]] },
  ];
  const BARS = 32;                   // battute per brano (2–3 minuti), poi si passa al successivo
  let duck = 1;                      // nel bosco la radio scende, per sentire gli uccelli (blocco L)
  let ctx = null, master, bus, on = false, vol = 0.6, index = Math.floor(Math.random() * TRACKS.length), beat = 0, next = 0, timer = 0, rnd = Math.random;

  const seeded = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);

  function setup() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    bus = ctx.createGain();
    // Riverbero: coda di rumore che si spegne in 3,5 s (niente file di impulso).
    const n = ctx.sampleRate * 3.5, ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
    const verb = ctx.createConvolver(), wet = ctx.createGain();
    verb.buffer = ir;
    wet.gain.value = 0.45;
    bus.connect(master);
    bus.connect(verb).connect(wet).connect(master);
  }

  /** Una nota di pianoforte (o celesta, o flauto): attacco breve e lunga coda. */
  function note(m, t, vel, V, len = V.len) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    lp.frequency.setValueAtTime(V.bright, t);
    lp.frequency.exponentialRampToValueAtTime(500, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * vel, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    pan.pan.value = (rnd() - 0.5) * 0.6;
    lp.connect(g).connect(pan).connect(bus);
    for (const [k, a, type] of V.osc) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = hz(m) * k; o.detune.value = (rnd() - 0.5) * 8; og.gain.value = a;
      o.connect(og).connect(lp);
      o.start(t); o.stop(t + len + 0.05);
    }
  }

  /** Tappeto: tre note basse che entrano e si spengono piano. */
  function pad(root, chord, t, dur) {
    for (const k of chord.slice(0, 3)) {
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      o.type = 'triangle'; o.frequency.value = hz(root + k - 12);
      lp.frequency.value = 700;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.028, t + dur * 0.4);
      g.gain.linearRampToValueAtTime(0, t + dur + 1.5);
      o.connect(lp).connect(g).connect(bus);
      o.start(t); o.stop(t + dur + 1.6);
    }
  }

  /** Un battito del brano: basso e tappeto a ogni cambio d'accordo, poi note rade della melodia. */
  function play(T, i, t) {
    const bar = Math.floor(i / 4), b = i % 4, spb = 60 / T.bpm, chord = T.chords[Math.floor(bar / 2) % T.chords.length];
    if (bar >= BARS) return false;
    if (b === 0 && bar % 2 === 0) {
      note(T.root + chord[0] - 24, t, 0.55, T.voice, 7);
      if (T.pad) pad(T.root, chord, t, spb * 8);
    }
    const quiet = bar % 8 === 7 || bar >= BARS - 2 ? 0.3 : 1;          // respiri, e un finale che sfuma
    for (const off of [0, 0.5]) {
      if (rnd() > T.density * quiet * (off ? 0.45 : 1)) continue;
      const m = T.root + chord[Math.floor(rnd() * chord.length)] + (rnd() < 0.35 ? 12 : 0);
      note(m, t + off * spb + rnd() * 0.03, 0.35 + rnd() * 0.4, T.voice);
      if (rnd() < 0.15) note(m - (rnd() < 0.5 ? 5 : 3), t + off * spb + 0.04, 0.25, T.voice);
    }
    return true;
  }

  /** Programma le note del prossimo secondo e mezzo (orologio dell'audio, non dei fotogrammi). */
  function tick() {
    const T = TRACKS[index];
    while (next < ctx.currentTime + 1.5) {
      if (!play(T, beat, next)) { api.next(4); return; }                   // fine del brano: pausa e poi il prossimo
      next += 60 / T.bpm;
      beat++;
    }
  }

  function start(delay) {
    beat = 0; rnd = seeded(index * 7919 + 17);
    next = ctx.currentTime + delay;
    api.onChange?.();
  }

  const api = {
    onChange: null,
    get on() { return on; },
    get title() { return TRACKS[index].title; },
    /** Tonica (nota MIDI) e modo del brano in corso: i suoni del bosco si intonano qui (blocco M2). */
    get scale() { const T = TRACKS[index]; return { root: T.root, minor: T.chords[0][1] === 3 }; },
    toggle() {
      on = !on;
      if (on) {
        if (!ctx) setup();
        ctx.resume();
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(vol * 0.9 * duck, ctx.currentTime, 0.4);
        start(0.2);
        timer = setInterval(tick, 250);
      } else {
        clearInterval(timer);
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        setTimeout(() => { if (!on) ctx.suspend(); }, 1500);
        api.onChange?.();
      }
    },
    /** Brano successivo (dopo `gap` secondi di silenzio). */
    next(gap = 0.6) {
      index = (index + 1) % TRACKS.length;
      if (on) start(gap);
      else api.onChange?.();
    },
    volume(v) {
      vol = clamp(v, 0, 1);
      if (on) master.gain.setTargetAtTime(vol * 0.9 * duck, ctx.currentTime, 0.1);
    },
    /** Volume relativo (1 = pieno): si abbassa piano, in circa 2 s. */
    duck(f) {
      if (Math.abs(f - duck) < 0.01) return;
      duck = f;
      if (on) master.gain.setTargetAtTime(vol * 0.9 * duck, ctx.currentTime, 0.8);
    },
  };
  // A scheda nascosta la musica tace; torna quando si rientra.
  document.addEventListener('visibilitychange', () => { if (ctx && on) (document.hidden ? ctx.suspend() : ctx.resume()); });
  return api;
})();

export { Radio };
