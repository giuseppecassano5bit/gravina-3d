// Sezione 11d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import { clamp } from '../util.js';
import { EngineAudio } from './motori.js';

/**
 * 11d. IL SOFFIO DEL BRUCIATORE (blocco M3): rumore filtrato generato con Web Audio, niente file. Un
 * fruscio cupo con un ruggito basso, che sale e scende morbido seguendo la fiamma. Parte solo dopo un
 * gesto (la regola dei browser): prima del clic su «Parti» la fiamma si vede ma non si sente.
 */
const Burner = (() => {
  let ctx = null, gain = null;
  function setup() {
    ctx = new AudioContext();
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true; src.start();
    const roar = ctx.createBiquadFilter(), hiss = ctx.createBiquadFilter(), lo = ctx.createGain(), hi = ctx.createGain();
    roar.type = 'lowpass'; roar.frequency.value = 260; roar.Q.value = 0.8; lo.gain.value = 1.6;
    hiss.type = 'bandpass'; hiss.frequency.value = 900; hiss.Q.value = 0.6; hi.gain.value = 0.35;
    gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(roar).connect(lo).connect(gain);
    src.connect(hiss).connect(hi).connect(gain);
    gain.connect(ctx.destination);
  }
  return {
    /** Intensità del soffio (0–1), a ogni fotogramma. */
    set(level) {
      if (!ctx) {
        if (level <= 0 || !navigator.userActivation?.hasBeenActive) return;
        try { setup(); } catch { return; }
      }
      if (ctx.state === 'suspended') ctx.resume();
      const masterVol = typeof EngineAudio !== 'undefined' ? (EngineAudio.enabled ? EngineAudio.volume : 0) : 1;
      gain.gain.setTargetAtTime(level * 0.1 * masterVol, ctx.currentTime, level > 0 ? 0.06 : 0.3);
    },
  };
})();

/**
 * 11d-ter. IL ROMBO DEL V-22 OSPREY:
 * Due potenti turbine turboalbero con fischio aerodinamico e il caratteristico battito a bassa frequenza
 * dei grandi rotori tripala controrotanti, modulato dinamicamente con giri, velocità e quota.
 */
const OspreyAudio = (() => {
  let ctx = null, master = null, rotorOsc = null, hissGain = null;
  function setup() {
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);

    // 1. Sibilo turbine turboalbero Rolls-Royce T406
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true; src.start();

    const turbineFilter = ctx.createBiquadFilter();
    turbineFilter.type = 'bandpass'; turbineFilter.frequency.value = 1850; turbineFilter.Q.value = 3.6;
    hissGain = ctx.createGain(); hissGain.gain.value = 0.28;
    src.connect(turbineFilter).connect(hissGain).connect(master);

    // 2. Chop e rombo a bassa frequenza dei rotori controrotanti
    rotorOsc = ctx.createOscillator();
    rotorOsc.type = 'triangle'; rotorOsc.frequency.value = 85; rotorOsc.start();

    const chopLfo = ctx.createOscillator();
    chopLfo.frequency.value = 19; chopLfo.start();
    const chopDepth = ctx.createGain(); chopDepth.gain.value = 0.55;
    chopLfo.connect(chopDepth);

    const rotorGain = ctx.createGain(); rotorGain.gain.value = 0.45;
    chopDepth.connect(rotorGain.gain);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass'; subFilter.frequency.value = 260; subFilter.Q.value = 1.6;
    rotorOsc.connect(subFilter).connect(rotorGain).connect(master);
  }

  return {
    set(level, speed = 0, vy = 0) {
      if (!ctx) {
        if (level <= 0 || !navigator.userActivation?.hasBeenActive) return;
        try { setup(); } catch { return; }
      }
      if (ctx.state === 'suspended') ctx.resume();
      const masterVol = typeof EngineAudio !== 'undefined' ? (EngineAudio.enabled ? EngineAudio.volume : 0) : 1;
      const vol = clamp(level * 0.22 * masterVol, 0, 1);
      master.gain.setTargetAtTime(vol, ctx.currentTime, level > 0 ? 0.08 : 0.25);
      if (rotorOsc) {
        const pitch = 75 + (speed / 68) * 50 + Math.max(0, vy) * 3;
        rotorOsc.frequency.setTargetAtTime(pitch, ctx.currentTime, 0.1);
      }
    }
  };
})();

export { Burner, OspreyAudio };
