// Sezione 8b del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { angleDiff, clamp, damp, lerp, smoothstep } from '../util.js';
import { Geo } from '../geo.js';
import { Terrain } from '../terreno.js';
import { Buildings } from '../edifici.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 8b. MONGOLFIERA (blocco M3): il giro fisso e il volo. Eccezione approvata come il
 *     Ponte Acquedotto: vola su un giro fisso e non segue le vie.
 * ═══════════════════════════════════════════════════════════════════════ */

/**
 * Il giro: curva chiusa (Catmull-Rom centripeta) sui punti di CONFIG.balloon.tour, campionata ogni 5 m
 * con la quota. Tra un punto e l'altro la quota dal suolo passa morbida; al decollo sale svelta e
 * all'atterraggio scende fino a terra. Fuori dal decollo e dall'atterraggio la quota non scende mai sotto
 * 30 m sopra il punto più alto (tetti, cime dei monumenti, terreno) entro 40 m, e le salite sono dolci.
 */
const Volo = {
  step: 5,
  L: 0,
  pts: null,            // Float32Array [est, nord, quota] per campione
  ground: null,         // quota del terreno sotto ogni campione
  need: null,           // quota minima chiesta (−Infinity al decollo e all'atterraggio)

  init(landmarks) {
    const B = CONFIG.balloon, T = B.tour, N = T.length, D = 40;
    const curve = new THREE.CatmullRomCurve3(T.map(([e, n]) => new THREE.Vector3(e, 0, -n)), true, 'centripetal');
    curve.arcLengthDivisions = N * D;
    const lens = curve.getLengths(N * D), L = lens[N * D];
    const sAt = T.map((_, i) => lens[i * D]).concat([L]);
    /** Quota dal suolo a s metri: morbida tra i punti; al decollo sale svelta, all'atterraggio scende a terra. */
    const quota = (s) => {
      let i = 0;
      while (i < N - 1 && s > sAt[i + 1]) i++;
      const u = clamp((s - sAt[i]) / (sAt[i + 1] - sAt[i]), 0, 1), q0 = T[i][2], q1 = T[(i + 1) % N][2];
      if (i === 0) return q1 * (1 - (1 - u) ** 2.2);
      if (i === N - 1) return q0 * (1 - u ** 2.2);
      return lerp(q0, q1, smoothstep(0, 1, u));
    };
    const count = Math.round(L / this.step), step = L / count;
    this.L = L;
    this.step = step;
    this.pts = new Float32Array((count + 1) * 3);
    this.ground = new Float32Array(count + 1);
    this.need = new Float32Array(count + 1);
    const tops = landmarks.filter((lm) => lm.labelY !== undefined).map((lm) => [lm.at[0], lm.at[1], lm.labelY - (lm.id === 'duomo' ? 2 : 4)]);
    const want = new Float32Array(count + 1), base = new Float32Array(count + 1), w = new Float32Array(count + 1), p = new THREE.Vector3();
    for (let k = 0; k <= count; k++) {
      const s = k * step;
      curve.getPointAt(Math.min(1, s / L), p);
      const e = p.x, n = -p.z, g = Terrain.heightAt(e, n);
      // il punto più alto entro 40 m: terreno, tetti (griglia dei tetti) e cime dei monumenti
      let top = -Infinity;
      for (let dx = -B.radius; dx <= B.radius; dx += 8) for (let dn = -B.radius; dn <= B.radius; dn += 8) {
        if (dx * dx + dn * dn > B.radius * B.radius) continue;
        top = Math.max(top, Terrain.heightAt(e + dx, n + dn), Buildings.roofAt?.(e + dx, n + dn) ?? -Infinity);
      }
      for (const [te, tn, ty] of tops) if (Math.hypot(te - e, tn - n) < B.radius) top = Math.max(top, ty);
      w[k] = smoothstep(0, B.free[0], s) * smoothstep(0, B.free[1], L - s);
      base[k] = g + quota(s);
      this.need[k] = w[k] >= 1 ? top + B.clearance : -Infinity;
      want[k] = Math.max(base[k], this.need[k]);
      this.pts[k * 3] = e; this.pts[k * 3 + 1] = n;
      this.ground[k] = g;
    }
    // salite dolci: massimo su ±60 m, poi media su ±40 m (resta sopra il minimo chiesto)
    const ring = (i) => ((i % count) + count) % count, hi = new Float32Array(count + 1);
    for (let k = 0; k <= count; k++) { let m = -Infinity; for (let j = -12; j <= 12; j++) m = Math.max(m, want[ring(k + j)]); hi[k] = m; }
    for (let k = 0; k <= count; k++) {
      let a = 0;
      for (let j = -8; j <= 8; j++) a += hi[ring(k + j)];
      this.pts[k * 3 + 2] = lerp(base[k], a / 17, w[k]);
    }
    this.pts[count * 3 + 2] = this.pts[2] = this.ground[0];               // a terra al decollo e all'atterraggio
  },

  get count() { return this.ground.length - 1; },

  /** Punto del giro a s metri (in coordinate mondo), con la quota. */
  at(s, out = new THREE.Vector3()) {
    const n = this.count, x = clamp(s, 0, this.L) / this.step, i = Math.min(n - 1, Math.floor(x)), t = x - i, P = this.pts;
    return Geo.toWorld(lerp(P[i * 3], P[i * 3 + 3], t), lerp(P[i * 3 + 1], P[i * 3 + 4], t), lerp(P[i * 3 + 2], P[i * 3 + 5], t), out);
  },

  /** Il punto del giro più vicino a (e, n): { s, d }. */
  nearest(e, n) {
    let best = { s: 0, d: Infinity };
    for (let k = 0; k <= this.count; k++) {
      const d = Math.hypot(this.pts[k * 3] - e, this.pts[k * 3 + 1] - n);
      if (d < best.d) best = { s: k * this.step, d };
    }
    return best;
  },
};

/**
 * Il volo: la mongolfiera avanza sul giro a circa 6,5 m/s (più piano al decollo e all'atterraggio), il
 * pallone gira piano verso la direzione del volo e il bruciatore si accende a tratti, di più in salita.
 * In pausa si ferma sospesa. Alla fine del giro atterra al punto di decollo ed emette `balloon:landed`.
 * Ha le stesse proprietà del conducente che servono a camera, minimappa e schede (position, forward, yaw…).
 */
class Flight {
  constructor(events) {
    this.events = events;
    this.s = 0; this.speed = 0;
    this.running = false; this.paused = false; this.done = false;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0; this.vy = 0; this.pitch = 0;
    this.flame = 0; this.burning = false; this.burnT = 2;
    this.onFoot = false; this.car = null; this.decision = null; this.nextChoice = null; this.edge = null; this.sitting = null;
    this.title = 'In mongolfiera';
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
  }

  /** Mette la mongolfiera a s metri del giro: in volo (`air`, alla velocità di crociera) o ferma. */
  place(s, air = true) {
    Object.assign(this, { s: clamp(s, 0, Volo.L), speed: air ? CONFIG.balloon.speed : 0, done: false });
    this.#pose(0, true);
  }

  start() { this.running = true; }
  pause() { this.paused = true; }
  resume() { this.paused = false; }
  get stopped() { return this.speed < 0.05; }
  /** Vero sul prato del decollo, prima di partire o dopo l'atterraggio. */
  get grounded() { return this.s < 0.5 || this.s > Volo.L - 0.5; }

  update(dt, time = 0) {
    const B = CONFIG.balloon;
    if (this.running && !this.done) {
      // al decollo parte già a un terzo della crociera (sale svelta), all'atterraggio arriva piano
      const ramp = Math.min(clamp(0.35 + this.s / B.ramp[0], 0, 1), clamp((Volo.L - this.s) / B.ramp[1], 0.15, 1));
      this.speed += ((this.paused ? 0 : B.speed * ramp) - this.speed) * damp(this.paused ? 1.6 : 0.9, dt);
      this.s = Math.min(Volo.L, this.s + this.speed * dt);
      if (this.s >= Volo.L - 0.05) {
        Object.assign(this, { s: Volo.L, speed: 0, done: true });
        this.events.emit('balloon:landed', this);
      }
    }
    this.#pose(dt, false);
    // bruciatore: soffi di 1–3 s ogni 4–12 s, e sempre quando sale svelto; a terra solo prima di partire
    if ((this.burnT -= dt) <= 0) {
      this.burning = !this.burning;
      this.burnT = this.burning ? 1.1 + Math.random() * 1.8 : 4 + Math.random() * 8;
    }
    const on = !this.done && (this.burning || this.vy > 0.7);
    this.flame = on ? 0.8 + 0.2 * Math.sin(time * 31) * Math.sin(time * 17.3) : 0;
  }

  #pose(dt, snap) {
    const y0 = this.position.y;
    Volo.at(this.s, this.position);
    Volo.at(Math.min(Volo.L, this.s + 10), this._a);
    Volo.at(Math.max(0, this.s - 10), this._b);
    const dx = this._a.x - this._b.x, dz = this._a.z - this._b.z;
    if (dx * dx + dz * dz > 1) this.yaw += angleDiff(this.yaw, Math.atan2(dx, dz)) * (snap ? 1 : damp(0.35, dt));
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vy = snap || dt <= 0 ? 0 : lerp(this.vy, (this.position.y - y0) / dt, damp(2, dt));
  }
}

export { Flight, Volo };
