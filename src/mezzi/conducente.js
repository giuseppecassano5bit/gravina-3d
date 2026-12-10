// Sezione 8 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { angleDiff, clamp, damp, smoothstep } from '../util.js';
import { Tiles } from '../riquadri.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 8. CONDUCENTE: movimento automatico e logica degli incroci
 * ═══════════════════════════════════════════════════════════════════════ */
class Driver {
  constructor(network, events) {
    this.net = network;
    this.events = events;
    this.edge = null; this.dir = 1; this.s = 0;
    this.prev = null;                // arco precedente (per il beccheggio a cavallo dei nodi)
    this.speed = 0;
    this.running = false;
    this.paused = false;             // in pausa il mezzo frena e resta fermo
    this.pace = 1;                   // ritmo del mezzo scelto (VEHICLES[].pace)
    this.top = 30 / 3.6;             // blocco 4.4: velocità massima del mezzo (m/s) e accelerazione [normale, a tavoletta]
    this.accel = [2, 4];
    this.boosting = false;           // acceleratore premuto (Shift o il pulsante; a piedi si corre, blocco 4.6)
    this.boost = 0;                  // quanto è inserito, da 0 a 1 (sale e scende piano)
    this.decision = null;            // { node, options[], selected, straight }
    this.odometer = 0;
    // A piedi (blocco G): si muove la figurina, il mezzo resta parcheggiato (`car`) all'imbocco
    // del tratto pedonale e poi aspetta al tratto carrabile d'uscita.
    this.onFoot = false;
    this.car = null;                 // { edge, dir, s, pos, yaw, pitch } del mezzo parcheggiato
    this.hold = 0;                   // s di sosta per scendere o risalire
    // Blocco M2: soste a piedi (la panchina davanti al Monumento ai Caduti): la figurina si siede e
    // aspetta il pulsante «torna al mezzo».
    this.sitting = null;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yawRate = 0;
    this.tour = null;                // blocco N8: stato del giro guidato dei monumenti
    this._ahead = new THREE.Vector3();
    this._behind = new THREE.Vector3();
  }

  /** Avvia il giro guidato automatico tra i monumenti. */
  startTour(stops, startIndex = 0) {
    this.tour = { stops, index: startIndex, active: true, visiting: false, visitTimer: 0 };
    this.events.emit('tour:start', { stop: stops[startIndex], index: startIndex, driver: this });
  }

  /** Interrompe il giro guidato tornando alla guida libera. */
  stopTour() {
    if (!this.tour) return;
    this.tour.active = false;
    this.tour.visiting = false;
    this.events.emit('tour:stop', this);
  }

  /** Salta manualmente alla tappa successiva del giro. */
  nextTourStop() {
    if (!this.tour?.active) return;
    this.tour.visiting = false;
    this.tour.index = (this.tour.index + 1) % this.tour.stops.length;
    this.events.emit('tour:update', { stop: this.tour.stops[this.tour.index], index: this.tour.index, driver: this });
  }

  /** Colloca l'auto su un arco, ferma. */
  place(edge, dir, s) {
    const wasOnFoot = this.onFoot;
    if (this.sitting) this.events.emit('stand', this);
    Object.assign(this, { edge, dir, s, prev: null, decision: null, speed: 0, onFoot: false, car: null, hold: 0, sitting: null });
    if (wasOnFoot) this.events.emit('foot', this);
    this.#updatePose(1, true);
    this.events.emit('decision:close', this);
    this.events.emit('edge', this);
  }

  start() { this.running = true; }

  /** Pausa: il mezzo frena fino a fermarsi. */
  pause() { this.paused = true; }
  resume() { this.paused = false; }

  /** Vero quando il mezzo è fermo del tutto. */
  get stopped() { return this.speed < 0.02; }

  get remaining() { return this.edge.length - this.s; }

  /**
   * Pendenza media dei prossimi `ahead` metri sulla via (blocco N1, per la camera): dislivello sulla
   * distanza in pianta; se la via finisce prima, il tratto che resta più quello alle spalle.
   */
  gradeAhead(ahead = 25) {
    const e = this.edge;
    if (!e || this.onFoot || this.dir === 0) return 0;
    const s1 = Math.min(e.length, this.s + ahead), s0 = Math.max(0, s1 - ahead);
    if (s1 - s0 < 6) return 0;
    const A = this.net.pointAt(e, this.dir, s0, this._ga ??= new THREE.Vector3()), B = this.net.pointAt(e, this.dir, s1, this._gb ??= new THREE.Vector3());
    return (B.y - A.y) / (Math.hypot(B.x - A.x, B.z - A.z) || 1);
  }

  update(dt) {
    if (this.running) this.#advance(dt);
    this.#updatePose(dt, false);
  }

  /** Torna al mezzo dalla sosta: il mezzo riparte da dove era parcheggiato (blocco M2). */
  backToCar() {
    if (!this.sitting) return false;
    const c = this.car;
    if (!c) { this.standUp(); return false; }
    this.place(c.edge, c.dir, c.s);
    return true;
  }

  /** Si alza dalla panchina e riprende il percorso a piedi. */
  standUp() {
    if (!this.sitting) return;
    this.sitting.until = this.odometer + 25;                      // non si risiede subito sulla stessa panchina
    this.sitting = null;
    this.events.emit('stand', this);
  }

  #advance(dt) {
    const D = CONFIG.drive;
    if (this.sitting) { this.speed = 0; return; }                 // seduti in panchina: si aspetta il pulsante
    // A velocità più alta il cartello si apre prima, in proporzione: il tempo per scegliere non cambia.
    // (blocco 4.4: e comunque in tempo per frenare fino all'incrocio)
    if (!this.decision && this.remaining <= Math.max(D.decisionDistance * Math.max(1, this.speed / (D.cruiseSpeed * this.pace)), this.speed ** 2 / (2 * D.brake) + D.slowDistance + 10)) this.#openDecision();
    const next = this.nextChoice;
    // Il prossimo tratto si fa a piedi: il mezzo si ferma a parkGap metri dall'imbocco.
    const parking = !this.onFoot && !this.edge.walk && !!next?.edge.walk;
    const room = this.remaining - D.parkGap;

    if (this.hold > 0) {
      this.hold -= dt;                                            // si scende o si risale
      this.speed = 0;
    } else if (this.paused) {
      this.speed = Math.max(0, this.speed - D.brakeRate * dt);   // frenata decisa ma morbida
    } else {
      // Blocco N8: gestione del giro guidato dei monumenti
      if (this.tour?.active) {
        const stop = this.tour.stops[this.tour.index];
        if (stop && stop.at) {
          const carE = this.position.x, carN = -this.position.z;
          const d = Math.hypot(carE - stop.at[0], carN - stop.at[1]);
          if (d < (stop.radius ?? 24) && !this.tour.visiting) {
            this.tour.visiting = true;
            this.tour.visitTimer = 0;
            this.events.emit('tour:arrive', { stop, index: this.tour.index, driver: this });
          }
        }
        if (this.tour.visiting) {
          this.tour.visitTimer += dt;
          if (this.tour.visitTimer > 7.5) {
            this.nextTourStop();
          }
        }
      }

      // Velocità obiettivo: crociera, ponte, rallentamento agli incroci con scelta, passo a piedi.
      const base = (this.edge.bridge ? D.bridgeSpeed : D.cruiseSpeed) * this.pace;
      // Acceleratore: non a piedi, non nelle gocce; dal blocco 4.5 anche con la scelta aperta (si tira dritto,
      // e se nel frattempo non si è scelto altro la selezione resta sulla via più dritta).
      const fly = this.#flying, d = this.decision;
      if (fly && d && !d.manual && d.selected !== d.fast) { d.selected = d.fast; this.events.emit('decision:change', this); }
      const boost = this.boosting && !this.onFoot && !this.edge.turn && !parking && (fly || !(d?.options.length > 1));
      this.boost += ((boost ? 1 : 0) - this.boost) * damp(D.boostRate, dt);
      // blocco 4.4: verso la velocità massima del mezzo, entro il limite della strada
      let target = base + Math.max(0, Math.min(this.top, Driver.limit(this.edge)) - base) * this.boost;
      // …e sopra la crociera si frena in tempo per la via dopo (o per l'incrocio con la scelta)
      let braking = false;
      if (target > base || this.speed > base + 1) {
        const sel = this.nextChoice, next = sel?.edge, junction = d?.options.length > 1 && !fly;
        // blocco 4.5: con l'acceleratore all'incrocio si arriva alla velocità della svolta (cornerSpeed)
        const vEnd = junction ? D.junctionSpeed : next ? (next.turn ? 4.5 : Math.max(base, Math.min(this.top, Driver.limit(next), this.boosting ? Driver.cornerSpeed(sel.angle) : Infinity) * (this.boosting ? 1 : 0))) : null;
        if (vEnd !== null) {
          const cap = Math.max(base, Math.sqrt(vEnd ** 2 + 2 * D.brake * Math.max(0, this.remaining - (junction ? D.slowDistance : 0))));
          braking = cap < this.speed;
          target = Math.min(target, cap);
        }
      }
      if (this.edge.turn) target = Math.min(target, 4.5);
      if (d?.options.length > 1 && !fly && this.remaining < D.slowDistance) target = Math.min(target, D.junctionSpeed * Math.min(1, this.pace));
      if (this.onFoot) target = this.boosting && !this.sitting && !this.tour?.active ? D.runSpeed : D.walkSpeed;   // blocco 4.6: di corsa
      if (this.tour?.visiting) target = Math.min(target, 2.5);
      let dv = (target - this.speed) * damp(D.accelRate * (this.onFoot ? 2 : 1), dt);
      // blocco 4.4: accelerazione e frenata di un mezzo vero (a tavoletta cala con la velocità)
      // lasciato l'acceleratore rallenta col freno motore; frena davvero solo per arrivare lento all'incrocio
      // blocco 4.5: quando deve frenare segue la curva di frenata (prima la inseguiva in ritardo e arrivava lungo)
      if (braking && !this.onFoot) dv = Math.min(dv, target - this.speed);
      if (!this.onFoot) dv = clamp(dv, -(braking || this.speed < base + 1 ? D.brake * 1.4 : 2.2) * dt, (this.boost > 0.3 ? this.accel[1] * (1 - 0.8 * (this.speed / this.top) ** 2) : this.accel[0]) * dt);
      this.speed += dv;
      if (parking) this.speed = Math.min(this.speed, Math.sqrt(2 * D.parkBrake * Math.max(0, room)) + 0.3);
    }

    let ds = this.speed * dt;
    if (parking && ds >= room - 0.25) {                           // arrivato all'imbocco: si scende
      ds = Math.max(0, room);
      this.s += ds;
      this.odometer += ds;
      this.#park(this.edge, this.dir, this.s);
      Object.assign(this, { onFoot: true, hold: D.stepOut, speed: 0 });
      this.events.emit('foot', this);
      return;
    }
    // A piedi, il mezzo aspetta già sul tratto carrabile che si è scelto dopo quello pedonale.
    if (this.onFoot && this.edge.walk && next && !next.edge.walk && !(this.car.exit && this.#carOn(next.edge, next.dir))) {
      this.#park(next.edge, next.dir, Math.min(D.parkGap, next.edge.length * 0.5), true);
    }
    // Arrivati al mezzo: si risale e si riparte.
    if (this.onFoot && this.car?.exit && !this.edge.walk && this.#carOn(this.edge, this.dir) && this.s + ds >= this.car.s) {
      ds = Math.max(0, this.car.s - this.s);
      this.s += ds;
      this.odometer += ds;
      Object.assign(this, { onFoot: false, car: null, hold: D.stepIn, speed: 0 });
      this.events.emit('foot', this);
      return;
    }

    // Sosta in panchina (blocco M2): passando davanti alla panchina la figurina si ferma e si siede.
    if (this.onFoot && this.edge.soste) {
      for (const st of this.edge.soste) {
        const at = this.dir > 0 ? st.u : this.edge.length - st.u;
        if (this.s <= at && this.s + ds > at && !(this.odometer < st.sosta.until)) {
          this.odometer += at - this.s;
          this.s = at;
          this.speed = 0;
          this.sitting = st.sosta;
          this.decision = null;
          this.events.emit('decision:close', this);
          this.events.emit('sit', this);
          return;
        }
      }
    }

    this.s += ds;
    this.odometer += ds;

    // Attraversamento del nodo: il resto della distanza passa al nuovo arco.
    while (this.s >= this.edge.length) {
      const overflow = this.s - this.edge.length;
      if (!this.decision) this.#openDecision();
      const choice = this.decision.options[this.decision.selected];
      this.prev = { edge: this.edge, dir: this.dir };
      this.edge = choice.edge; this.dir = choice.dir; this.s = overflow;
      this.decision = null;
      // A piedi su un tratto carrabile senza il mezzo (scelta cambiata all'ultimo): il mezzo arriva lì.
      if (this.onFoot && !this.edge.walk && !(this.car?.exit && this.#carOn(this.edge, this.dir))) this.#park(this.edge, this.dir, Math.min(this.s + D.parkGap, this.edge.length * 0.9), true);
      this.events.emit('decision:close', this);
      this.events.emit('edge', this);
    }
  }

  /** Parcheggia il mezzo sull'arco `edge` a `s` metri (nel verso `dir`), allineato alla via; `exit`: aspetta all'uscita. */
  #park(edge, dir, s, exit = false) {
    const at = (d, out) => this.net.pointAt(edge, dir, clamp(s + d, 0, edge.length), out);
    const pos = at(0, new THREE.Vector3());
    at(1.5, this._ahead);
    at(-1.5, this._behind);
    const dx = this._ahead.x - this._behind.x, dz = this._ahead.z - this._behind.z;
    this.car = { edge, dir, s, exit, pos, yaw: Math.atan2(dx, dz), pitch: Math.atan2(this._ahead.y - this._behind.y, Math.hypot(dx, dz) || 1) };
    this.events.emit('park', this);
  }

  /** Vero se il mezzo è parcheggiato su `edge`, rivolto nel verso `dir`. */
  #carOn(edge, dir) { return this.car?.edge === edge && this.car.dir === dir; }

  /** Scostamento laterale della figurina (m, verso destra): accanto alla portiera quando è vicina al mezzo. */
  get footSide() {
    if (!this.onFoot || !this.#carOn(this.edge, this.dir)) return 0;
    return 1.3 * (1 - smoothstep(0, 3.2, Math.abs(this.s - this.car.s)));
  }

  /**
   * Calcola le uscite del prossimo incrocio, ordinate da sinistra a destra
   * secondo l'angolo di svolta reale, e preseleziona la più dritta.
   */
  #openDecision() {
    const node = this.net.endNode(this.edge, this.dir);
    const inDir = this.net.headingIn(this.edge, this.dir);
    const options = this.net.exits(node, this.edge).map((o) => ({
      ...o,
      angle: this.net.signedTurn(inDir, this.net.headingOut(o.edge, o.dir)),
      label: this.net.signName(o.edge, o.dir),
      sub: o.edge.turn ? 'inversione' : `${o.edge.walk && !this.onFoot ? 'a piedi · ' : this.onFoot && !o.edge.walk ? 'al mezzo · ' : ''}${this.net.destLabel(o.edge, o.dir)}`,
      walk: o.edge.walk,
    }));
    options.sort((a, b) => b.angle - a.angle);
    let straight = 0;
    options.forEach((o, i) => { if (Math.abs(o.angle) < Math.abs(options[straight].angle)) straight = i; });
    const bridge = options.findIndex((o) => o.edge.bridge);             // il Ponte Acquedotto ha la precedenza
    if (bridge >= 0) straight = bridge;

    // Blocco N8: selezione automatica della direzione verso la tappa attiva del tour
    if (this.tour?.active) {
      const stop = this.tour.stops[this.tour.index];
      if (stop?.at) {
        let bestCost = Infinity, bestIdx = straight;
        for (let i = 0; i < options.length; i++) {
          const o = options[i];
          const p = this.net.pointAt(o.edge, o.dir, Math.min(12, o.edge.length * 0.5), this._ahead);
          const endN = o.dir > 0 ? o.edge.b : o.edge.a;
          let cost = Math.hypot(p.x - stop.at[0], -p.z - stop.at[1]) + Math.hypot(endN.e - stop.at[0], endN.n - stop.at[1]) * 0.5;
          if (o.edge.turn && options.length > 1) cost += 80;
          if (!this.onFoot && o.edge.walk && (stop.radius ?? 24) < 30) {
            cost -= 15;
          } else if (!this.onFoot && o.edge.walk) {
            cost += 35;
          }
          if (cost < bestCost) {
            bestCost = cost;
            bestIdx = i;
          }
        }
        straight = bestIdx;
      }
    }

    // Blocco 4.5: con l'acceleratore si tira dritto sulla via carrabile più dritta (niente gocce né tratti a piedi)
    let fast = -1;
    options.forEach((o, i) => { if (!o.walk && !o.edge.turn && (fast < 0 || Math.abs(o.angle) < Math.abs(options[fast].angle))) fast = i; });
    if (fast < 0 || this.onFoot) fast = straight;
    if (this.#flying) straight = fast;
    this.decision = { node, options, selected: straight, straight, fast, manual: false };
    if (options.length > 1) this.events.emit('decision:open', this);
  }

  /** Sposta la selezione: −1 = verso sinistra, +1 = verso destra. */
  steer(delta) {
    const d = this.decision;
    if (!d || d.options.length < 2) return;
    const next = clamp(d.selected + delta, 0, d.options.length - 1);
    if (next !== d.selected) { d.selected = next; d.manual = true; this.events.emit('decision:change', this); }
  }

  /** Seleziona direttamente un'uscita (clic o tocco su un cartello). */
  choose(index) {
    const d = this.decision;
    if (!d || index < 0 || index >= d.options.length) return;
    d.selected = index;
    d.manual = true;
    this.events.emit('decision:change', this);
  }

  chooseStraight() { if (this.decision) this.choose(this.decision.straight); }

  /** Arco su cui si viaggerà dopo l'incrocio (per minimappa e anticipo di sterzo). */
  get nextChoice() { return this.decision ? this.decision.options[this.decision.selected] : null; }

  /** Blocco 4.5: con l'acceleratore premuto (non a piedi, non nel giro guidato) agli incroci si tira dritto. */
  get #flying() { return this.boosting && !this.onFoot && !this.tour?.active; }

  /** Blocco 4.5: velocità (m/s) per prendere una svolta di `angle` radianti all'incrocio; quasi dritto, nessun limite. */
  static cornerSpeed(angle) {
    const a = Math.min(Math.abs(angle), 2.6), D = CONFIG.drive;
    return a < 0.02 ? Infinity : Math.max(D.junctionSpeed, Math.sqrt(D.lateral * 8 / Math.tan(a / 2)));
  }

  /** Blocco 4.4: limite di velocità della via (m/s), dalla zona e dalla classe (CONFIG.drive.limits). */
  static limit(edge) {
    if (edge._limit !== undefined) return edge._limit;
    const L = CONFIG.drive.limits, k = Math.floor(edge.count / 2) * 3, e = edge.samples[k], n = -edge.samples[k + 2];
    const kmh = edge.bridge ? 30 : Tiles.inZ0(e, n) ? L.z0 : edge.dirt ? L.dirt : (edge.urban ? L.city : L.country)[edge.cls] ?? 50;
    return (edge._limit = kmh / 3.6);
  }

  /** Punto a `dist` metri più avanti, proseguendo sull'uscita selezionata. */
  #pointAhead(dist, out) {
    const rem = this.remaining;
    if (dist <= rem) return this.net.pointAt(this.edge, this.dir, this.s + dist, out);
    const next = this.nextChoice;
    if (!next) return this.net.pointAt(this.edge, this.dir, this.edge.length, out);
    return this.net.pointAt(next.edge, next.dir, Math.min(dist - rem, next.edge.length), out);
  }

  /** Punto a `dist` metri più indietro, eventualmente sull'arco precedente. */
  #pointBehind(dist, out) {
    if (dist <= this.s || !this.prev) return this.net.pointAt(this.edge, this.dir, Math.max(0, this.s - dist), out);
    const p = this.prev;
    return this.net.pointAt(p.edge, p.dir, Math.max(0, p.edge.length - (dist - this.s)), out);
  }

  /** Posizione e orientamento dell'auto, con sterzo "anticipato" e smorzato. */
  #updatePose(dt, snap) {
    const D = CONFIG.drive;
    this.net.pointAt(this.edge, this.dir, this.s, this.position);
    // blocco 4.5: più si va forte, più lontano guarda (a 180 km/h i piccoli angoli della via non fanno sbandare)
    const fast = Math.max(0, this.speed - D.cruiseSpeed);
    this.#pointAhead(D.yawLookahead + fast * 0.22, this._ahead);
    if (this.sitting) this._ahead.copy(this.sitting.look);          // in panchina si guarda il monumento
    const dx = this._ahead.x - this.position.x, dz = this._ahead.z - this.position.z;
    if (dx * dx + dz * dz > 1e-6) {
      const target = Math.atan2(dx, dz);
      const delta = snap ? angleDiff(this.yaw, target) : angleDiff(this.yaw, target) * damp(D.yawSmoothing, dt);
      this.yaw += delta;
      const rate = dt > 0 ? delta / dt : 0;
      this.yawRate += (rate - this.yawRate) * (snap ? 1 : damp(6, dt));
    }
    this.#pointAhead(3.6 + fast * 0.15, this._ahead);
    this.#pointBehind(3.6 + fast * 0.15, this._behind);
    const run = Math.hypot(this._ahead.x - this._behind.x, this._ahead.z - this._behind.z) || 1;
    const pitch = Math.atan2(this._ahead.y - this._behind.y, run);
    this.pitch += (pitch - this.pitch) * (snap ? 1 : damp(4.2, dt));
    const targetRoll = snap ? 0 : clamp(this.yawRate * this.speed * 0.0022, -0.035, 0.035);
    this.roll += (targetRoll - this.roll) * (snap ? 1 : damp(3.5, dt));
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /**
   * Strumento per sviluppatori: simula `seconds` di guida con scelte casuali
   * e verifica che l'auto non resti mai bloccata. Restituisce statistiche.
   */
  simulate(seconds, { step = 1 / 30, random = Math.random } = {}) {
    const visited = new Set(), nodes = new Set();
    const wasRunning = this.running;
    this.running = true;
    let stuck = 0, lastOdo = this.odometer;
    for (let t = 0; t < seconds; t += step) {
      if (this.decision && random() < 0.08) this.choose(Math.floor(random() * this.decision.options.length));
      if (this.sitting) random() < 0.5 ? this.backToCar() : this.standUp();      // in panchina: si torna al mezzo o si riparte a piedi
      this.update(step);
      visited.add(this.edge.id);
      nodes.add(this.net.endNode(this.edge, this.dir).id);
      stuck = this.odometer - lastOdo < 1e-4 ? stuck + step : 0;
      lastOdo = this.odometer;
      if (stuck > 2) throw new Error(`Auto bloccata su ${this.edge.id}`);
    }
    this.running = wasRunning;
    return { edges: visited.size, of: this.net.edges.length, nodes: nodes.size, ofNodes: this.net.nodes.length, km: (this.odometer / 1000).toFixed(2) };
  }
}

export { Driver };
