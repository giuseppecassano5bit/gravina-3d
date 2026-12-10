// Sezione 11d-bis del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import { EngineAudio } from './motori.js';

/**
 * 11d-bis. I PASSI (blocco 4.6, richiesta del committente: «il suono dei passi coerente coi passi e con la corsa»):
 * generati dal codice, un suono per ogni piede che tocca terra (Walker.animate), dovunque si cammini. Su terra, foglie e
 * sterrati un tonfo morbido col fruscio; su lastre, ciottoli e asfalto il colpo del tacco, più secco. Di corsa i passi
 * sono più fitti (li dà la figurina), più forti e più brevi. Volume e interruttore sono quelli dei rumori dei mezzi.
 */
const Passi = (() => {
  let ctx = null, out = null, noise = null;
  function setup(c = new AudioContext()) {
    ctx = c;
    const n = ctx.sampleRate, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    noise = buf;
    out = ctx.createGain(); out.connect(ctx.destination);
  }
  /** Un colpo di rumore filtrato: banda `f`, `q`, volume `amp`, durata `len`. */
  function hit(t, f, q, amp, len, type = 'bandpass') {
    const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise; flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(flt).connect(g).connect(out); src.start(t, Math.random() * 0.8, len + 0.02);
  }
  return {
    /** Un passo: `run` di corsa, `soft` su terra o foglie; `at` (prove) l'istante nel contesto. */
    step({ run = false, soft = false } = {}, at = null) {
      if (!ctx) {
        if (!navigator.userActivation?.hasBeenActive) return;
        try { setup(); } catch { return; }
      }
      if (at === null) {
        if (ctx.state === 'suspended') ctx.resume();
        const vol = typeof EngineAudio !== 'undefined' ? (EngineAudio.enabled ? EngineAudio.volume : 0) : 1;
        if (vol <= 0) return;
        out.gain.value = vol;
      }
      const t = at ?? ctx.currentTime + 0.005, k = run ? 1.7 : 1, j = 0.85 + Math.random() * 0.3;
      if (soft) {
        hit(t, 420 * j, 0.9, 0.09 * k, run ? 0.09 : 0.14, 'lowpass');                  // il tonfo sul terreno
        hit(t + 0.01, 2600 * j, 0.8, 0.018 * k, run ? 0.07 : 0.11);                      // il fruscio di foglie e sassolini
      } else {
        hit(t, 1900 * j, 2.2, 0.05 * k, run ? 0.03 : 0.045);                             // il tacco sulla pietra
        hit(t + 0.004, 170 * j, 1.2, 0.07 * k, run ? 0.05 : 0.07, 'lowpass');            // la pianta che appoggia
        if (!run) hit(t + 0.11, 2300 * j, 2, 0.015, 0.03);                                // camminando, la punta che ricade
      }
    },
    /**
     * Prove (bosco.mjs): rende senza altoparlanti quattro tratti di 4 s, coi passi al ritmo della figurina (camminando
     * 2 al secondo, di corsa 3): pietra camminando, pietra di corsa, terra camminando, terra di corsa.
     */
    async render() {
      const saved = [ctx, out, noise], sr = 44100, oc = new OfflineAudioContext(2, sr * 17, sr);
      setup(oc);
      const log = [];
      [[false, false], [true, false], [false, true], [true, true]].forEach(([run, soft], q) => {
        const t0 = 0.5 + q * 4.2;
        log.push([+t0.toFixed(1), `${soft ? 'terra' : 'pietra'} ${run ? 'di corsa' : 'camminando'}`]);
        for (let t = t0; t < t0 + 3.8; t += run ? 1 / 3 : 1 / 2) this.step({ run, soft }, t);
      });
      const buf = await oc.startRendering();
      [ctx, out, noise] = saved;
      return { left: buf.getChannelData(0), right: buf.getChannelData(1), sr, log };
    },
  };
})();

export { Passi };
