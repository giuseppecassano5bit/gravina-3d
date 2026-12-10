// Sezione 11e del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import { CONFIG } from '../config.js';
import { clamp } from '../util.js';
import { VEHICLES } from '../mezzi/mezzi.js';

/**
 * 11e. RUMORE DEI MOTORI (blocco 4.2, rifatto nel blocco 4.4): niente file audio, niente registrazioni.
 * Ogni motore è un piccolo motore vero, in un AudioWorklet: i cilindri scoppiano al loro angolo di manovella
 * secondo l'ordine di scoppio, ogni scoppio è un impulso di pressione che entra nel tubo di scarico della sua
 * bancata (guida d'onda con la riflessione all'uscita), poi nel silenziatore e nella risonanza della scocca;
 * in più aspirazione, turbo, battito del diesel e scoppiettii in rilascio. I giri non seguono la velocità
 * ma un cambio con le marce (`Cambio`): salgono in accelerazione, calano alla cambiata, il minimo da fermi.
 * Dati dei motori (fonti nel README):
 *  - Ferrari Monza SP2: V12 aspirato F140 da 6,5 l, potenza massima a 8 500 giri, limitatore a 9 000;
 *    12 cilindri, uno scoppio ogni 60° di manovella, bancate alternate;
 *  - Audi RS Q8: V8 biturbo 4.0 TFSI a 90°, ordine di scoppio 1-3-7-2-6-5-4-8 (Audi), 600 CV a 6 000 giri:
 *    in ogni bancata gli scoppi sono irregolari, da qui il borbottio; turbo dentro la V;
 *  - Fiat Panda 1.2 Fire: 4 cilindri in linea (ordine 1-3-4-2), 69 CV a 5 500 giri, coppia a 3 000;
 *  - John Deere 8R: diesel PowerTech da 9,0 l, 6 cilindri in linea (1-5-3-6-2-4), regime nominale 2 100 giri,
 *    due turbo in serie; trasmissione a variazione continua: i giri restano quasi fermi.
 *  Minimo e limitatore di Panda e Audi e il minimo del trattore sono valori tipici, non verificati.
 */
const MOTORE_WORKLET = `
class Svf {                                   // filtro a variabili di stato (TPT): passa-basso e passa-banda
  constructor() { this.a = 0; this.b = 0; this.lp = 0; this.bp = 0; this.set(1000, 0.7); }
  set(f, q) {
    const g = Math.tan(Math.PI * Math.min(f, sampleRate * 0.45) / sampleRate), k = 1 / q;
    this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  run(v0) {
    const v3 = v0 - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.lp = v2; this.bp = v1;
    return v2;
  }
}
class Motore extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 800, minValue: 0, maxValue: 12000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0.2, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'spool', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'level', defaultValue: 0, minValue: 0, maxValue: 4, automationRate: 'k-rate' },
      { name: 'speed', defaultValue: 0, minValue: 0, maxValue: 60, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.p = null; this.seed = 22695477; this.phase = 0; this.last = [800, 0.2, 0];
    this.port.onmessage = (e) => this.profile(e.data);
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  profile(p) {
    this.p = p;
    // andata e ritorno nel tubo di scarico, gas caldi a circa 480 m/s
    this.banks = p.pipes.map((L) => { const d = Math.max(8, Math.round(2 * L / 480 * sampleRate)); return { e1: 0, e2: 0, en: 0, buf: new Float32Array(d), d, w: 0, lp: 0, muff: new Svf(), body: new Svf() }; });
    this.cyl = p.fire.map((at, i) => ({ at, bank: p.bank[i], trim: 1 + (this.rnd() - 0.5) * p.imbalance }));
    this.intake = new Svf(); this.knock = new Svf(); this.popF = new Svf();
    this.kn = 0; this.pop = 0; this.tph = 0; this.dl = [0, 0]; this.dy = [0, 0]; this.t1 = [0, 0]; this.t2 = [0, 0];
    this.top = 1 - Math.exp(-2 * Math.PI * p.top / sampleRate);   // filtro finale: a 20 m l'aria si mangia gli acuti
    // blocco motore: armoniche per ordine di giro (quello che si sente da fuori, oltre ai colpi dello scarico)
    this.ord = p.orders.map(([k, a]) => [2 * k, a]);
    this.tm = 0; this.tyreF = new Svf(); this.fanF = new Svf();
    // la via: riflessioni sulle case di fronte e un poco di coda (chi ascolta sta sul marciapiede)
    const ms = (v) => Math.round(v * 1e-3 * sampleRate);
    this.rv = new Float32Array(ms(60)); this.rw = 0; this.rlp = 0; this.taps = [ms(11), ms(29), ms(17), ms(41), ms(37)];
  }
  process(_, outputs, P) {
    const out = outputs[0], L = out[0], R = out[1] ?? out[0], n = L.length, p = this.p;
    const rpm1 = P.rpm[0], load1 = P.load[0], spool = P.spool[0], lev1 = P.level[0];
    const [rpm0, load0, lev0] = this.last;
    this.last = [rpm1, load1, lev1];
    if (!p || (lev0 < 1e-4 && lev1 < 1e-4)) { L.fill(0); if (R !== L) R.fill(0); return true; }
    const x = Math.min(1.1, (rpm0 + rpm1) / 2 / p.red), ld = (load0 + load1) / 2;
    for (const B of this.banks) {
      B.muff.set(p.muffler[0] + (p.muffler[1] - p.muffler[0]) * Math.min(1, x * 0.7 + ld * 0.45), p.muffler[2]);
      B.body.set(p.body[0] + p.body[1] * x, p.body[2]);
    }
    this.intake.set(p.intake[0] + p.intake[1] * x, p.intake[2]);
    if (p.knock) this.knock.set(p.knock[0], p.knock[1]);
    this.popF.set(900, 0.9);
    if (p.tyre) this.tyreF.set(p.tyre[0], 0.8);
    if (p.fan) this.fanF.set(p.fan[0], 0.7);
    const sp = Math.min(1.6, P.speed[0] / 14), tyreA = p.tyre ? p.tyre[1] * sp ** 1.6 : 0, fanA = p.fan ? p.fan[1] * (0.4 + 0.6 * x) : 0;
    const grit = 1 + (p.grit ?? 0) * ld * ld;                  // sotto sforzo il diesel si fa cattivo
    const mx = p.mix[0] * grit, mt = p.mix[1];                 // quanto scarico, quanto blocco motore
    const dec = (ms) => Math.exp(-1 / (ms * 1e-3 * sampleRate));
    const dF = dec(p.pulse[0]), dS = dec(p.pulse[1]), dN = dec(p.pulse[2]), dK = dec(0.35), dP = dec(4);
    const tf = p.turbo ? p.turbo[0] + p.turbo[1] * spool : 0, ta = p.turbo ? p.turbo[2] * spool * spool * (0.35 + ld) * (1 + (p.grit ?? 0) * ld) : 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, rpm = rpm0 + (rpm1 - rpm0) * t, load = load0 + (load1 - load0) * t, lev = lev0 + (lev1 - lev0) * t;
      const prev = this.phase;
      let ph = prev + rpm / 120 / sampleRate;                  // un ciclo del motore a 4 tempi = 2 giri
      if (ph >= 1) ph -= 1;
      this.phase = ph;
      for (const c of this.cyl) {
        if (!(prev <= ph ? c.at > prev && c.at <= ph : c.at > prev || c.at <= ph)) continue;
        const B = this.banks[c.bank];
        let A = c.trim * (p.base + (1 - p.base) * load) * (1 + (this.rnd() - 0.5) * p.jitter);
        if (load < 0.06) A *= 0.35 + 0.4 * this.rnd();          // in rilascio gli scoppi sono deboli e irregolari
        B.e1 += A; B.e2 += A; B.en += A * p.noise;
        this.kn += A;
        if (p.crackle && load < 0.05 && rpm > p.idle * 2 && this.rnd() < p.crackle) this.pop += 0.5 + this.rnd();
      }
      let l = 0, r = 0, env = 0;
      for (let k = 0; k < this.banks.length; k++) {
        const B = this.banks[k];
        B.e1 *= dS; B.e2 *= dF; B.en *= dN;
        env += B.e1;
        const v = (B.e1 - B.e2) + B.en * (this.rnd() * 2 - 1);
        const back = B.buf[B.w];                               // quello che torna dall'uscita del tubo
        B.lp += (back - B.lp) * p.pipe[1];
        const y = v - p.pipe[0] * B.lp;                         // uscita aperta: l'onda torna rovesciata
        B.buf[B.w] = y; B.w = B.w + 1 === B.d ? 0 : B.w + 1;
        const m = B.muff.run(y);
        B.body.run(m);
        const s = m + B.body.bp * p.body[3];
        l += s * p.pan[k]; r += s * (1 - p.pan[k]);
      }
      l *= mx; r *= mx;
      // il blocco motore: armoniche degli ordini del motore, più brillanti coi giri, che respirano un poco
      let tone = 0;
      for (let q = 0; q < this.ord.length; q++) { const o = this.ord[q]; tone += o[1] * (1 + p.bright * x * q) * Math.sin(6.2831853 * ((o[0] * ph) % 1)); }
      this.tm = (this.tm + (this.rnd() - 0.5) * 0.004) * 0.999;
      tone *= mt * (0.35 + 0.65 * load) * (0.6 + 0.4 * x) * (1 + this.tm * 8);
      const w = this.rnd() * 2 - 1;
      this.intake.run(w * env);
      let c = this.intake.bp * p.intake[3] * (0.25 + load) * (0.3 + x);
      if (p.knock) { this.kn *= dK; this.knock.run(this.kn * (this.rnd() * 2 - 1)); c += this.knock.bp * p.knock[2] * grit; }
      if (ta > 0) { this.tph += tf / sampleRate; if (this.tph > 1) this.tph -= 1; c += Math.sin(this.tph * 6.2831853) * ta; }
      if (this.pop > 1e-4) { this.pop *= dP; this.popF.run(this.pop * w); c += this.popF.bp * p.crackleGain; }
      c += tone;
      if (tyreA > 0) { this.tyreF.run(this.rnd() * 2 - 1); c += this.tyreF.bp * tyreA; }   // gomme sulle chianche
      if (fanA > 0) { this.fanF.run(this.rnd() * 2 - 1); c += this.fanF.lp * fanA; }        // ventola del radiatore
      l += c; r += c;
      // via la componente continua, poi una saturazione morbida
      const vl = l - this.dl[0] + 0.995 * this.dy[0], vr = r - this.dl[1] + 0.995 * this.dy[1];
      this.dl[0] = l; this.dl[1] = r; this.dy[0] = vl; this.dy[1] = vr;
      const g = lev * p.gain, a = this.top, t1 = this.t1, t2 = this.t2;
      t1[0] += (Math.tanh(vl * g * 1.4) / 1.4 - t1[0]) * a; t2[0] += (t1[0] - t2[0]) * a;
      t1[1] += (Math.tanh(vr * g * 1.4) / 1.4 - t1[1]) * a; t2[1] += (t1[1] - t2[1]) * a;
      const rv = this.rv, N = rv.length, rd = (d) => rv[(this.rw - d + N) % N];
      this.rlp += (rd(this.taps[4]) - this.rlp) * 0.25;
      rv[this.rw] = (t2[0] + t2[1]) * 0.5 + this.rlp * 0.3; this.rw = (this.rw + 1) % N;
      const wet = p.room;
      L[i] = t2[0] * (1 - wet * 0.3) + wet * (rd(this.taps[0]) + 0.6 * rd(this.taps[1]));
      if (R !== L) R[i] = t2[1] * (1 - wet * 0.3) + wet * (rd(this.taps[2]) + 0.6 * rd(this.taps[3]));
    }
    return true;
  }
}
registerProcessor('motore', Motore);
`;

/**
 * Profili dei motori. fire: angolo di scoppio di ogni cilindro, in frazioni del ciclo (720°); bank: la
 * bancata (il suo tubo); pipes: lunghezze dei tubi (m); pipe: [riflessione, smorzamento]; pulse: impulso
 * (salita, discesa, rumore, ms); muffler: [Hz al minimo, Hz a pieno, Q]; body: [Hz, +Hz coi giri, Q, quanto];
 * intake: [Hz, +Hz coi giri, Q, quanto]; knock (diesel): [Hz, Q, quanto]; turbo: [Hz, +Hz in pressione, quanto];
 * top: taglio finale degli acuti (Hz). Blocco 4.4, «come lo sente chi sta sul marciapiede»: mix [scarico, blocco
 * motore]; orders: armoniche del blocco [ordine di giro, quanto]; bright: quanto si schiariscono coi giri; tyre:
 * gomme [Hz, quanto a 50 km/h]; fan: ventola [Hz, quanto]; room: riflessioni della via; grit: quanto lo scarico, il
 * battito e il turbo crescono sotto sforzo (il trattore).
 * Cambio: gears in km/h ogni 1 000 giri; lo: giri sotto cui si scala; up: giri della cambiata [in crociera,
 * con l'acceleratore].
 */
const MOTORI = (() => {
  const even = (k) => Array.from({ length: k }, (_, i) => i / k);
  return {
    panda: {
      idle: 820, red: 6200, gears: [7.4, 13.4, 20.2, 27, 33.5], lo: 1300, up: [2600, 5600],
      fire: even(4), bank: [0, 0, 0, 0], pipes: [2.7], pipe: [0.45, 0.35], pan: [0.5],
      pulse: [0.35, 1.7, 0.8], noise: 0.35, base: 0.32, jitter: 0.12, imbalance: 0.06,
      muffler: [400, 1300, 0.8], body: [150, 110, 2.2, 0.35], intake: [550, 900, 2, 0.08], crackle: 0, crackleGain: 0, top: 3600, gain: 1.5,
      // da fuori la Panda è un ronzio un po' nasale del 4 cilindri (2° ordine) e le gomme; lo scarico quasi non si sente
      mix: [0.2, 0.075], orders: [[2, 1], [4, 0.55], [6, 0.32], [1, 0.1], [8, 0.2], [3, 0.08], [10, 0.1], [12, 0.05]], bright: 0.08,
      tyre: [750, 0.05], room: 0.35,
    },
    rs6: {
      idle: 650, red: 6800, gears: [8.8, 14.6, 22.5, 29.5, 37.5, 46, 55, 64], lo: 1150, up: [1900, 6000],
      // 1-3-7-2-6-5-4-8, uno ogni 90°: cilindri 1–4 nella prima bancata, 5–8 nella seconda
      fire: even(8), bank: [0, 0, 1, 0, 1, 1, 0, 1], pipes: [1.75, 1.9], pipe: [0.5, 0.3], pan: [0.66, 0.34],
      pulse: [0.45, 2.3, 1.1], noise: 0.4, base: 0.28, jitter: 0.1, imbalance: 0.05,
      muffler: [200, 1000, 1.1], body: [80, 70, 3, 0.55], intake: [700, 1100, 2, 0.06], turbo: [1900, 4600, 0.01],
      crackle: 0.04, crackleGain: 0.3, top: 3000, gain: 1.2,
      // da fuori il V8 è profondo e rotondo: i turbo dentro la V smorzano lo scarico, il borbottio dei
      // mezzi ordini (scoppi irregolari per bancata) resta sotto il rombo del 4° ordine; gomme da 23"
      mix: [0.42, 0.075], orders: [[4, 1], [2, 0.5], [1, 0.22], [8, 0.38], [3, 0.15], [6, 0.2], [12, 0.1]], bright: 0.05,
      tyre: [650, 0.07], room: 0.35,
    },
    huracan: {
      idle: 1000, red: 9000, gears: [11.8, 17.5, 23.8, 30.5, 37.5, 45, 53], lo: 1700, up: [3000, 8500],
      fire: even(12), bank: Array.from({ length: 12 }, (_, i) => i % 2), pipes: [1.05, 1.12], pipe: [0.5, 0.42], pan: [0.62, 0.38],
      pulse: [0.22, 1.0, 0.45], noise: 0.12, base: 0.3, jitter: 0.03, imbalance: 0.02,
      muffler: [650, 2900, 0.9], body: [230, 330, 2, 0.25], intake: [700, 1900, 3, 0.16],
      crackle: 0.025, crackleGain: 0.4, top: 4600, gain: 0.95,
      // il V12 è liscio e «cantato»: armoniche pulite del 6° ordine che salgono fino all'urlo in alto
      mix: [0.28, 0.08], orders: [[6, 1], [12, 0.75], [18, 0.5], [3, 0.12], [24, 0.35], [30, 0.2], [9, 0.1], [36, 0.12]], bright: 0.16,
      tyre: [900, 0.04], room: 0.35,
    },
    deere: {
      idle: 850, red: 2200, ivt: [1500, 2150], grit: 1.6,
      fire: even(6), bank: [0, 0, 0, 0, 0, 0], pipes: [3.2], pipe: [0.5, 0.3], pan: [0.5],
      pulse: [0.6, 3.2, 2.2], noise: 0.6, base: 0.4, jitter: 0.18, imbalance: 0.1,
      muffler: [300, 850, 0.9], body: [62, 40, 2.6, 0.6], intake: [500, 400, 1.5, 0.04], knock: [1500, 6, 0.06], turbo: [3100, 5800, 0.009],
      crackle: 0, crackleGain: 0, top: 3000, gain: 1.15,
      // il diesel moderno: brontolio profondo e costante del 3° ordine, la ventola, il fischio del turbo, il battito leggero
      mix: [0.25, 0.085], orders: [[3, 1], [6, 0.55], [1.5, 0.25], [9, 0.3], [12, 0.15], [0.5, 0.1]], bright: 0.05,
      tyre: [320, 0.06], fan: [900, 0.02], room: 0.3,
    },
  };
})();

/**
 * Cambio e acceleratore: dalla velocità del mezzo (m/s) ricava giri, carico (0 in rilascio, 1 a tavoletta) e
 * pressione del turbo. Blocco 4.4, come un'auto vera: in accelerazione tira le marce (fino a `up[1]` a
 * tavoletta, `up[0]` con calma); a velocità costante, dopo un attimo, mette la marcia più lunga che tiene i
 * giri sopra la fascia comoda (`lo`), così in crociera e alla massima il motore gira basso e regolare; in
 * frenata scala quando i giri scendono. Il trattore ha la trasmissione continua: giri bassi e regolari in
 * crociera, al massimo (`ivt[1]`) sotto sforzo. Serve sia dal vivo sia nella prova senza audio (`render`).
 */
class Cambio {
  constructor(m) { this.m = m; this.gear = 0; this.rpm = m.idle; this.load = 0.2; this.spool = 0; this.v = 0; this.acc = 0; this.cut = 0; this.calm = 0; this.kick = 0; this.was = false; }
  step(dt, speed, top, boost) {
    const m = this.m, kmh = speed * 3.6;
    const a = dt > 0 ? (speed - this.v) / dt : 0;
    this.v = speed;
    this.acc += (a - this.acc) * Math.min(1, dt * 5);
    const hard = boost || this.acc > 2.2;                        // si accelera forte
    // carico: in accelerazione sale con la spinta, in rilascio va a zero, a velocità costante quanto
    // serve per vincere attrito e aria (che cresce col quadrato della velocità)
    const steady = Math.abs(this.acc) < 0.35;
    this.calm = steady ? this.calm + dt : 0;
    let load = this.acc > 0.35 ? Math.min(1, 0.35 + this.acc / (hard ? 4 : 5)) : this.acc < -0.6 ? 0.02 : 0.14 + 0.5 * (speed / Math.max(top, 1)) ** 2;
    if (boost && this.acc > 0.35) load = Math.max(load, 0.85);
    let rpm;
    if (m.ivt) {
      rpm = speed < 0.3 ? m.idle : this.acc > 0.35 ? m.ivt[0] + (m.ivt[1] - m.ivt[0]) * load : m.ivt[0] + 250 * (speed / Math.max(top, 1));
    } else {
      const g = m.gears, at = (k) => kmh / g[k] * 1000;
      // a tavoletta da una marcia lunga si scala (al massimo due marce), come chi vuole spinta
      if (boost && !this.was) this.kick = 2;
      if (!boost) this.kick = 0;
      this.was = boost;
      if (this.cut <= 0 && this.kick > 0 && this.gear > 0 && at(this.gear - 1) < m.up[1] * 0.7) { this.gear--; this.kick--; this.cut = 0.12; }
      else if (this.cut <= 0) {
        if (this.acc > 0.35) {
          // si tirano le marce: più in alto se si accelera forte
          if (this.gear < g.length - 1 && at(this.gear) > (hard ? m.up[1] : m.up[0])) { this.gear++; this.cut = hard ? 0.14 : 0.09; }
        } else if (this.calm > 0.6) {
          // velocità costante: la marcia più lunga che tiene i giri sopra la fascia comoda, una alla volta
          if (this.gear < g.length - 1 && at(this.gear + 1) > m.lo * 1.1) { this.gear++; this.cut = 0.08; this.calm = 0.3; }
        }
        // in frenata, o se i giri scendono troppo, si scala
        if (this.gear > 0 && at(this.gear) < m.lo * (this.acc < -0.6 ? 0.95 : 0.8)) { this.gear--; this.cut = 0.06; }
      }
      if (speed < 0.3) this.gear = 0;
      rpm = Math.max(at(this.gear), m.idle);
      if (speed > 0.05 && speed < 3) rpm = Math.max(rpm, m.idle + load * 900 * (1 - speed / 3));   // frizione che slitta alla partenza
    }
    if (this.cut > 0) { this.cut -= dt; load = Math.min(load, 0.05); }
    rpm = Math.min(rpm, m.red);
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * (rpm < this.rpm ? 9 : 6));
    this.load += (load - this.load) * Math.min(1, dt * 8);
    const want = m.turbo ? Math.min(1, this.load * 1.2) * Math.min(1, Math.max(0, (this.rpm - m.idle * 1.3) / (m.red * 0.45))) : 0;
    this.spool += (want - this.spool) * Math.min(1, dt * (want > this.spool ? 1.6 : 3.5));
    return this;
  }
}

const EngineAudio = (() => {
  let ctx = null, masterGain = null, node = null, loading = null;
  let enabled = true, userVol = 0.75, currentModel = 'panda', cambio = null;

  try {
    const savedOn = localStorage.getItem('gravina_engine_on');
    if (savedOn !== null) enabled = savedOn === 'true';
    const savedVol = localStorage.getItem('gravina_engine_vol');
    if (savedVol !== null) userVol = clamp(parseFloat(savedVol) || 0.75, 0, 1);
  } catch { /* pazienza */ }

  /** Carica il worklet (dal testo qui sopra, come file in memoria) e crea il motore nel contesto `c`. */
  async function makeNode(c) {
    const url = URL.createObjectURL(new Blob([MOTORE_WORKLET], { type: 'application/javascript' }));
    try { await c.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    return new AudioWorkletNode(c, 'motore', { numberOfInputs: 0, outputChannelCount: [2] });
  }

  function setup() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);
    if (!ctx.audioWorklet) return;                                // browser troppo vecchio: niente rumore del motore
    loading = makeNode(ctx).then((n) => { node = n; node.connect(masterGain); startVehicle(currentModel); }).catch(() => { node = null; });
  }

  function startVehicle(id) {
    const m = MOTORI[id];
    cambio = m ? new Cambio(m) : null;
    if (node && m) node.port.postMessage(m);
  }

  return {
    setup,
    setVehicle(id) { currentModel = id; startVehicle(id); },
    toggle() {
      setup();
      enabled = !enabled;
      try { localStorage.setItem('gravina_engine_on', String(enabled)); } catch { /* pazienza */ }
      this.updateGain();
      return enabled;
    },
    setVolume(v) {
      userVol = clamp(v, 0, 1);
      try { localStorage.setItem('gravina_engine_vol', String(userVol)); } catch { /* pazienza */ }
      this.updateGain();
    },
    updateGain() {
      if (!masterGain || !ctx) return;
      masterGain.gain.setTargetAtTime(enabled ? userVol * 0.55 : 0, ctx.currentTime, 0.08);
    },
    get enabled() { return enabled; },
    get volume() { return userVol; },
    /** Ultimo stato del cambio (prove): giri, marcia, carico. */
    get state() { return cambio && { rpm: Math.round(cambio.rpm), gear: cambio.gear + 1, load: +cambio.load.toFixed(2), spool: +cambio.spool.toFixed(2) }; },
    update(speed, maxSpeed, boost, paused, onFoot) {
      if (!ctx) {
        if (!navigator.userActivation?.hasBeenActive) return;
        try { setup(); } catch { return; }
      }
      if (ctx.state === 'suspended') ctx.resume();
      if (!cambio) return;                                         // mongolfiera: c'è il bruciatore
      const t = performance.now() / 1000, dt = clamp(t - (this._t ?? t), 0, 0.1);
      this._t = t;
      cambio.step(dt, paused || onFoot ? 0 : speed, maxSpeed, !!boost && !paused);
      this.updateGain();
      if (!node) return;
      const now = ctx.currentTime, P = node.parameters;
      P.get('rpm').setTargetAtTime(cambio.rpm, now, 0.03);
      P.get('load').setTargetAtTime(cambio.load, now, 0.03);
      P.get('spool').setTargetAtTime(cambio.spool, now, 0.05);
      P.get('speed').setTargetAtTime(paused || onFoot ? 0 : speed, now, 0.1);
      // a piedi o in pausa il mezzo resta acceso al minimo, più piano (si sente da lontano)
      P.get('level').setTargetAtTime(paused || onFoot ? 0.3 : 1, now, 0.25);
    },
    /**
     * Prova senza altoparlanti (blocco 4.4): una guida simulata col modello del Driver, resa in un
     * OfflineAudioContext. Minimo; partenza con calma fino alla crociera; a tavoletta fino alla velocità massima
     * del mezzo (coi suoi tempi); 3 s alla massima; rilascio; frenata fino a 20 km/h come prima di un incrocio;
     * di nuovo alla crociera; frenata fino a fermi; minimo. Restituisce i due canali e i giri, per `tools/test`.
     */
    async render(id, sr = 44100) {
      const m = MOTORI[id], spec = VEHICLES.find((x) => x.id === id), D = CONFIG.drive, dt = 1 / 60;
      const top = spec.top / 3.6, cruise = D.cruiseSpeed * spec.pace, plan = [];
      let v = 0;
      const hold = (sec, boost = false) => { for (let t = 0; t < sec; t += dt) plan.push([v, boost]); };
      const go = (to, a, boost = false) => {
        while (Math.abs(v - to) > 0.05) {
          const acc = typeof a === 'function' ? a(v) : a;
          v = to > v ? Math.min(to, v + acc * dt) : Math.max(to, v - acc * dt);
          plan.push([v, boost]);
          if (plan.length > 60 * 120) break;
        }
      };
      hold(1.5);
      go(cruise, spec.accel[0]); hold(3);
      go(top, (x) => spec.accel[1] * (1 - 0.8 * (x / top) ** 2), true); hold(3, true);
      go(Math.max(cruise, top - 2.2 * 2), 2.2); go(D.junctionSpeed, D.brake * 1.4); hold(2);
      go(cruise, spec.accel[0]); hold(2);
      go(0, D.brake * 1.4); hold(1.5);
      const seconds = plan.length * dt, c = new OfflineAudioContext(2, Math.round(seconds * sr), sr), n = await makeNode(c);
      n.connect(c.destination);
      n.port.postMessage(m);
      const box = new Cambio(m), P = n.parameters, log = [];
      P.get('level').setValueAtTime(1, 0);
      plan.forEach(([sp, boost], k) => {
        const t = k * dt;
        box.step(dt, sp, top, boost);
        P.get('rpm').setValueAtTime(box.rpm, t); P.get('load').setValueAtTime(box.load, t); P.get('spool').setValueAtTime(box.spool, t); P.get('speed').setValueAtTime(sp, t);
        if (k % 30 === 0) log.push([+t.toFixed(1), Math.round(sp * 3.6), Math.round(box.rpm), box.gear + 1, +box.load.toFixed(2)]);
      });
      const b = await c.startRendering();
      return { left: b.getChannelData(0), right: b.getChannelData(1), sr, log };
    },
  };
})();

export { EngineAudio };
