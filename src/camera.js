// Sezione 9 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { TAU, angleDiff, clamp, damp, lerp, smoothstep } from './util.js';
import { Geo } from './geo.js';
import { Ravine, Terrain } from './terreno.js';
import { Buildings } from './edifici.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 9. CAMERA CINEMATOGRAFICA
 *    Vetrina (il mezzo fermo, visto dal lato aperto) → inseguimento
 *    dall'alto (vista da plastico), con panoramiche sul canyon e sul ponte.
 *    In pausa la camera sale e gira piano sopra il mezzo.
 *    L'inquadratura può essere spostata (view offset) per restare nella
 *    parte di schermo non coperta dai pannelli.
 * ═══════════════════════════════════════════════════════════════════════ */
/**
 * A PIEDI IN LIBERTÀ (richiesta del committente del 09/12/2026): il visitatore guida la figurina dove
 * vuole, in prima o in terza persona, per guardare i dettagli da vicino. Non segue le vie: si ferma
 * contro le case e davanti ai salti di quota; sulle vie (e sul ponte) cammina alla quota della strada.
 */
class Passeggiata {
  constructor(network) {
    this.net = network;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3(0, 0, 1);
    this.yaw = 0; this.pitch = 0; this.fov = 70; this.speed = 0;
    this.view = 'prima';
    this.title = 'A piedi';
    this.keys = new Set();
    this.stick = { x: 0, y: 0 };
  }

  /** La via sotto i piedi in (e, n): { edge, d, y } o null. */
  road(e, n) {
    const c = this.net.closestSample(e, n, (x) => x.turn);
    if (!c || c.d > 14) return null;
    const S = c.edge.samples;
    let best = null;
    for (let i = Math.max(0, c.i - 1); i < Math.min(c.edge.count - 1, c.i + 1); i++) {
      const a = i * 3, b = a + 3, dx = S[b] - S[a], dn = S[a + 2] - S[b + 2];
      const t = clamp(((e - S[a]) * dx + (n + S[a + 2]) * dn) / (dx * dx + dn * dn || 1), 0, 1);
      const d = Math.hypot(e - S[a] - dx * t, n + S[a + 2] - dn * t);
      if (!best || d < best.d) best = { edge: c.edge, d, y: lerp(S[a + 1], S[b + 1], t) };
    }
    return best;
  }

  groundAt(e, n) {
    const r = this.road(e, n);
    return r && r.d < r.edge.width / 2 + 0.4 ? r.y + CONFIG.road.lift : Terrain.heightAt(e, n);
  }

  /** Dentro una casa (con 40 cm di corpo)? Sulla via si passa sempre: androni e archi. */
  blocked(e, n) {
    const r = this.road(e, n);
    if (r && r.d < r.edge.width / 2 - 0.3) return false;
    const R = 0.4;
    return [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]].some(([de, dn]) => Buildings.occupied(e + de, n + dn));
  }

  place(e, n, yaw = this.yaw) {
    this.position.set(e, this.groundAt(e, n), -n);
    this.yaw = yaw; this.pitch = 0; this.speed = 0;
    this.keys.clear();
    this.stick.x = this.stick.y = 0;
    this.#aim();
  }

  look(dx, dy) {
    const k = 0.0042 * (this.fov / 70);
    this.yaw += dx * k;
    this.pitch = clamp(this.pitch + dy * k, -1.2, 1.35);
    this.#aim();
  }

  /** Cannocchiale: rotella o due dita, per avvicinare un dettaglio. */
  zoom(f) { this.fov = clamp(this.fov * f, 22, 78); }

  #aim() { this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  update(dt) {
    const K = this.keys, has = (...k) => k.some((x) => K.has(x)), P = this.position;
    this.yaw += ((has('arrowleft') ? 1 : 0) - (has('arrowright') ? 1 : 0)) * 1.9 * dt;
    this.#aim();
    let f = (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0) - this.stick.y;
    let r = (has('d') ? 1 : 0) - (has('a') ? 1 : 0) + this.stick.x;
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    const run = has('shift') || Math.hypot(this.stick.x, this.stick.y) > 0.97;
    const v = Math.min(1, len) * (run ? 7 : 2.6);
    const ds = v * dt;
    this.speed = 0;
    if (ds < 1e-4) return;
    const de = (this.forward.x * f - this.forward.z * r) / (len > 0 ? Math.min(1, len) : 1) * ds;
    const dn = -(this.forward.z * f + this.forward.x * r) / (len > 0 ? Math.min(1, len) : 1) * ds;
    const e = P.x, n = -P.z, stuck = this.blocked(e, n);
    // contro un muro si scivola lungo il lato libero
    for (const [me, mn] of [[de, dn], [de, 0], [0, dn]]) {
      const l = Math.hypot(me, mn);
      if (l < 1e-4) continue;
      if (!stuck && this.blocked(e + me, n + mn)) continue;
      const y = this.groundAt(e + me, n + mn);
      if (Math.abs(y - P.y) > Math.max(0.55, l * 1.6)) continue;     // muraglioni e dirupo
      P.set(e + me, y, -(n + mn));
      this.speed = l / dt;
      break;
    }
  }
}

class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'showroom';          // showroom | drive | aerial | free | balloon | balloonShow (blocco M3)
    this.view = 'out';               // mongolfiera: 'out' vista esterna, 'in' dalla cesta
    this.look = { yaw: 0, pitch: 0, on: false };   // dalla cesta: dove si guarda trascinando
    this.spin = 0;                   // giro automatico attorno al pallone
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.dims = { length: 4, width: 1.9, height: 1.4 };
    this.chaseYaw = 0;
    this.introT = 0;
    this.t = 0;
    this.side = 1;                   // vetrina: +1 lato sinistro del mezzo, −1 destro
    this.aerialAngle = 0;
    this.lift = 0;                   // m in più sopra i tetti quando le case coprono il mezzo
    this.footMix = 0;                // 0 in auto, 1 a piedi (passaggio morbido)
    this.aim = 0;                    // blocco 4.4: angolo in più attorno al mezzo scelto dal teletrasporto, poi torna a 0
    this.wideT = 0;                  // blocco 4.4: s in cui vale ancora il controllo dei tetti allargato del teletrasporto
    // Camera libera (trascinamento, rotella, pizzico): angolo attorno al mezzo, inclinazione, distanza.
    this.orbit = { on: false, w: 0, yaw: 0, elev: 0.98, dist: 22, quick: false };
    this.auto = { yaw: 0, k: 1, t: 0, shot: 0 };   // giro automatico nei rettilinei
    this.aerialZoom = 1;
    this.pending = true;             // prossimo aggiornamento senza transizione
    this.frame = { x: 0, y: 0, tx: 0, ty: 0 };
    this.vista = { weight: 0, cooldown: 12, kind: null, active: false, dir: new THREE.Vector3(), pos: new THREE.Vector3(), target: new THREE.Vector3() };
    this._chasePos = new THREE.Vector3();
    this._chaseTarget = new THREE.Vector3();
    this._wantPos = new THREE.Vector3();
    this._wantTarget = new THREE.Vector3();
    this._showPos = new THREE.Vector3();
    this._showTarget = new THREE.Vector3();
    this.bridge = null;              // vetrina: { head, along, south } del Ponte Acquedotto
  }

  /** Dimensioni del mezzo inquadrato (la camera si allontana per il trattore). */
  setVehicle(dims) { this.dims = dims; }

  /**
   * Vetrina, a due tempi. Primo piano: la camera ondeggia lentamente attorno al
   * tre quarti posteriore del mezzo fermo, dal lato più aperto (senza case, più
   * in basso), e davanti al mezzo si vede la strada che lo aspetta. Poi, se c'è
   * il ponte (`bridge`: testata est, asse verso ovest e lato sud), un volo a gru
   * porta a un campo lungo dal canyon, da sud-ovest: il Ponte Acquedotto con
   * le arcate su due ordini (in verticale un campo medio sul mezzo vicino alla
   * testata). Poi si torna al primo piano, e così via.
   */
  showroom(driver, bridge = null) {
    this.mode = 'showroom';
    this.t = 0;
    if (bridge) this.bridge = bridge;
    const f = driver.forward, car = driver.position;
    const score = (s) => {
      let v = 0;
      for (const d of [7, 13, 20]) {
        const e = car.x + f.z * s * d, n = -(car.z - f.x * s * d);   // sinistra (s = 1) o destra (s = −1)
        v += (car.y - Terrain.heightAt(e, n)) * 0.15 - (Buildings.occupied(e, n) ? 3 : 0);
      }
      return v;
    };
    this.side = score(1) >= score(-1) ? 1 : -1;
  }

  /** Vetrina: torna subito al primo piano del mezzo (per esempio quando se ne sceglie un altro). */
  showroomCloseUp() { if (this.mode === 'showroom') this.t = 0; }

  /** Pausa: vista dall'alto che gira piano attorno al mezzo. */
  aerial(driver) {
    this.mode = 'aerial';
    this.aerialAngle = Math.atan2(this.pos.x - driver.position.x, this.pos.z - driver.position.z);
  }

  /** Vero mentre la camera è libera (per il pulsante «Segui il mezzo»). */
  get free() { return (this.orbit.on && (this.mode === 'drive' || this.mode === 'balloon' || this.mode === 'heli')) || (this.mode === 'balloon' && this.look.on); }

  /** Mongolfiera (blocco M3): giro largo attorno al pallone, o in vetrina sul prato del decollo (`show`). */
  balloon(show = false) {
    this.mode = show ? 'balloonShow' : 'balloon';
    Object.assign(this.orbit, { on: false, w: 0 });
    Object.assign(this.look, { yaw: 0, pitch: 0, on: false });
    this.t = 0;
    if (show) this.pending = true;
  }

  /** V-22 Osprey: visuale dinamica aerea di volo libero, o in vetrina (`show`). */
  heli(show = false) {
    this.mode = show ? 'heliShow' : 'heli';
    Object.assign(this.orbit, { on: false, w: 0 });
    this.t = 0;
    if (show) this.pending = true;
  }

  /** Passa dalla vista dalla cesta (prima persona) a quella esterna (terza) e viceversa. */
  toggleView() {
    this.view = this.view === 'in' ? 'out' : 'in';
    Object.assign(this.orbit, { on: false, w: 0 });
    Object.assign(this.look, { yaw: 0, pitch: 0, on: false });
    this.pending = true;
  }

  /** Trascinamento di (dx, dy) pixel: gira attorno al mezzo (in pausa, attorno alla vista dall'alto). */
  drag(dx, dy) {
    if (this.mode === 'aerial') { this.aerialAngle -= dx * 0.006; return; }
    if (this.mode === 'balloon' && this.view === 'in') {                 // dalla cesta: ci si guarda attorno
      Object.assign(this.look, { on: true, yaw: this.look.yaw + dx * 0.005, pitch: clamp(this.look.pitch + dy * 0.004, -0.9, 0.5) });
      return;
    }
    if (this.mode === 'balloon') {
      const O = this.orbit, C = CONFIG.camera.balloon, rad = THREE.MathUtils.degToRad;
      if (!O.on) Object.assign(O, { yaw: this.spin, elev: rad(C.elev), dist: C.dist });
      O.on = true;
      O.yaw -= dx * 0.006;
      O.elev = clamp(O.elev + dy * 0.005, rad(-5), rad(80));
      return;
    }
    if (this.mode === 'heli') {
      const O = this.orbit, rad = THREE.MathUtils.degToRad;
      if (!O.on) Object.assign(O, { yaw: 0, elev: rad(18), dist: 28 });
      O.on = true;
      O.yaw -= dx * 0.006;
      O.elev = clamp(O.elev + dy * 0.005, rad(-5), rad(80));
      return;
    }
    if (this.mode !== 'drive') return;
    const O = this.orbit, C = CONFIG.camera.orbit, rad = THREE.MathUtils.degToRad;
    if (!O.on && O.w < 0.05) Object.assign(O, this._current);       // si parte dalla vista di adesso
    O.on = true; O.quick = false;
    O.yaw -= dx * 0.006;
    O.elev = clamp(O.elev + dy * 0.005, rad(C.minElev), rad(C.maxElev));
  }

  /** Zoom (f > 1 allontana): rotella o pizzico. */
  zoom(f) {
    if (this.mode === 'aerial') { this.aerialZoom = clamp(this.aerialZoom * f, 0.45, 2.6); return; }
    if (this.mode === 'balloon' && this.view === 'out') {
      const O = this.orbit, C = CONFIG.camera.balloon;
      if (!O.on) Object.assign(O, { yaw: this.spin, elev: THREE.MathUtils.degToRad(C.elev), dist: C.dist });
      O.on = true;
      O.dist = clamp(O.dist * f, C.minDist, C.maxDist);
      return;
    }
    if (this.mode === 'heli') {
      const O = this.orbit;
      if (!O.on) Object.assign(O, { yaw: 0, elev: THREE.MathUtils.degToRad(18), dist: 28 });
      O.on = true;
      O.dist = clamp(O.dist * f, 12, 100);
      return;
    }
    if (this.mode !== 'drive') return;
    const O = this.orbit, C = CONFIG.camera.orbit;
    if (!O.on && O.w < 0.05) Object.assign(O, this._current);
    O.on = true; O.quick = false;
    O.dist = clamp(O.dist * f, C.minDist, C.maxDist);
  }

  /** «Segui il mezzo»: la camera torna subito dietro (in mongolfiera: al giro automatico, o a guardare avanti). */
  follow() {
    if (this.mode === 'balloon' && this.orbit.on) this.spin = this.orbit.yaw;
    Object.assign(this.orbit, { on: false, quick: true });
    Object.assign(this.look, { yaw: 0, pitch: 0, on: false });
  }

  /** Passa all'inseguimento del mezzo (con un volo di raccordo). */
  startDrive(driver) {
    Object.assign(this.orbit, { on: false, w: 0 });
    this.mode = 'drive';
    this.introT = 0;
    this.chaseYaw = driver.yaw;
  }

  /**
   * Porta subito la camera dietro al mezzo (teletrasporto, strumenti di debug).
   * Blocco 4.4: la camera non parte a ridosso di un tetto o di un cornicione. Tra alcune direzioni
   * attorno al mezzo (dietro e fino a 50° di lato) sceglie quella che deve salire meno perché nessun
   * tetto entro 20 m arrivi alla sua quota (`snapRing` in #roofLift), con una piccola penalità per l'angolo.
   * Il controllo allargato resta per `snapHold` secondi, così la prima inquadratura si tiene mentre compare
   * la scheda; poi l'inseguimento torna dietro al mezzo e scende piano (`aim` e `lift` si smorzano da soli).
   */
  snap(driver) {
    this.mode = 'drive';
    Object.assign(this.orbit, { on: false, w: 0 });
    Object.assign(this.auto, { yaw: 0, k: 1, t: 0, shot: 0 });
    this.introT = 10;
    this.chaseYaw = driver.yaw;
    this.lift = 0;
    this.slope = 0;
    this.sitMix = 0;
    this.vista.weight = 0;
    this.vista.active = false;
    this.wideT = CONFIG.camera.snapHold;
    let best = { aim: 0, cost: Infinity };
    for (const deg of CONFIG.camera.snapAims) {
      this.aim = THREE.MathUtils.degToRad(deg);
      this.lift = 0;
      this.update(0, driver);
      this.update(0, driver);                                   // la seconda passata tiene conto della salita
      const cost = this.lift + Math.abs(deg) * 0.07;           // 50° di lato valgono 3,5 m di salita
      if (cost < best.cost - 0.01) best = { aim: this.aim, cost };
    }
    this.aim = best.aim;
    this.update(0, driver);
    this.update(0, driver);
    this.pos.copy(this._wantPos);
    this.target.copy(this._wantTarget);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
  }

  /** Sposta l'inquadratura di (x, y) pixel sullo schermo (spazio per i pannelli); `now` senza transizione. */
  setFrame(x, y, now = false) {
    Object.assign(this.frame, { tx: x, ty: y });
    if (now) Object.assign(this.frame, { x, y });
  }

  #showroomPose(dt, driver) {
    this.t += dt;
    const { length, height } = this.dims, car = driver.position, f = driver.forward;
    const R = 3.4 + length * 1.3, H = 2.2 + height * 1.2;
    const yaw = driver.yaw + this.side * THREE.MathUtils.degToRad(154 + 16 * Math.sin(this.t * 0.17));
    this._wantPos.set(car.x + Math.sin(yaw) * R, car.y + H, car.z + Math.cos(yaw) * R);
    // in verticale il mezzo resta al centro; sul telefono in orizzontale il pannello è largo e il mezzo
    // deve stare nella parte libera, a destra
    const ahead = this.camera.aspect < 1 ? 3 : innerHeight <= 520 ? 5 : 11;
    this._wantTarget.set(car.x + f.x * ahead, car.y + 0.4, car.z + f.z * ahead);
    if (!this.bridge) return;
    // Campo lungo sul ponte, con un volo a gru tra le due inquadrature (w: 0 primo piano, 1 campo lungo)
    const S = CONFIG.camera.showroom, cycle = S.close + S.move * 2 + S.wide, u = this.t % cycle;
    const w = smoothstep(S.close, S.close + S.move, u) * (1 - smoothstep(cycle - S.move, cycle, u));
    if (w <= 0) return;
    const { head, along, south } = this.bridge, drift = Math.sin(this.t * 0.11) * 3;
    // Dal canyon, a sud-ovest: il ponte intero con le arcate su due ordini, oltre la collina della sponda est.
    // In verticale lo schermo è stretto e il ponte non ci sta col mezzo: un campo medio dalla sponda,
    // il mezzo che scende verso la testata accanto alla Fontana della Stella (blocco M3, pose rifatte).
    const [side, back, up, look, lookUp = -3, lookBack = -2] = this.camera.aspect < 1 ? S.portrait : S.landscape;
    this._showPos.copy(head).addScaledVector(along, side + drift).addScaledVector(south, back).setY(head.y + up);
    this._showTarget.copy(head).addScaledVector(along, look + drift * 0.5).addScaledVector(south, lookBack).setY(head.y + lookUp);
    this._wantPos.lerp(this._showPos, w).y += Math.sin(Math.PI * w) * 9;   // la gru sale sopra le case
    this._wantTarget.lerp(this._showTarget, w);
  }

  #aerialPose(dt, driver) {
    this.aerialAngle += dt * 0.05;
    const big = this.dims.height > 10;                               // la mongolfiera: più lontano, e si guarda il pallone
    const car = driver.position, R = (big ? 64 : 24) * this.aerialZoom;
    this._wantPos.set(car.x + Math.sin(this.aerialAngle) * R, car.y + R * (big ? 0.55 : 1), car.z + Math.cos(this.aerialAngle) * R);
    this._wantPos.y += this.#roofLift(car, this._wantPos);          // mai dentro i tetti delle palazzine
    this._wantTarget.set(car.x, car.y + (big ? 10 : 1), car.z);
  }

  /**
   * Mongolfiera (blocco M3). Vista esterna: giro largo e lento attorno al pallone, un po' dall'alto;
   * trascinando e con la rotella la camera resta dove la si mette, finché non si preme «Segui il mezzo».
   * Dalla cesta: occhi a 1,75 m, si guarda avanti e un po' in basso, con il dondolio della cesta.
   * In vetrina: dal prato, a ovest del pallone, verso il centro storico.
   */
  #balloonPose(dt, flight) {
    const C = CONFIG.camera.balloon, rad = THREE.MathUtils.degToRad, p = flight.position, c = this._bc ??= new THREE.Vector3();
    this.t += dt;
    c.set(p.x, p.y + 11, p.z);                                        // centro del pallone
    if (this.mode === 'balloonShow') {
      const a = -Math.PI / 2 + 0.35 * Math.sin(this.t * 0.12), R = this.camera.aspect < 1 ? 56 : 36;   // in verticale tutto il pallone sopra il pannello
      this._wantPos.set(p.x + Math.sin(a) * R, p.y + 5, p.z + Math.cos(a) * R);
      this._wantTarget.set(p.x, p.y + 9, p.z);
      return;
    }
    if (this.view === 'in') {
      const L = this.look, yaw = flight.yaw + L.yaw, pitch = -rad(C.down) + L.pitch, sway = Math.sin(this.t * 0.7) * 0.012;
      this._wantPos.set(p.x - flight.forward.x * 0.1, p.y + C.eye, p.z - flight.forward.z * 0.1);
      this._wantTarget.set(this._wantPos.x + Math.sin(yaw) * Math.cos(pitch) * 30, this._wantPos.y + Math.sin(pitch + sway) * 30, this._wantPos.z + Math.cos(yaw) * Math.cos(pitch) * 30);
      return;
    }
    const O = this.orbit;
    O.w += ((O.on ? 1 : 0) - O.w) * (dt > 0 ? damp(O.on ? 10 : 2, dt) : 1);
    this.spin += dt * C.rpm * TAU / 60;
    const w = smoothstep(0, 1, O.w);
    const yaw = this.spin + angleDiff(this.spin, O.yaw ?? this.spin) * w, elev = lerp(rad(C.elev), O.elev ?? rad(C.elev), w), dist = lerp(C.dist, O.dist ?? C.dist, w);
    this._wantPos.set(c.x + Math.sin(yaw) * Math.cos(elev) * dist, c.y + Math.sin(elev) * dist, c.z + Math.cos(yaw) * Math.cos(elev) * dist);
    const floor = Math.max(Terrain.heightAt(this._wantPos.x, -this._wantPos.z), Buildings.roofAt?.(this._wantPos.x, -this._wantPos.z) ?? -Infinity) + 6;
    if (this._wantPos.y < floor) this._wantPos.y = floor;
    this._wantTarget.copy(c);
  }

  #chasePose(dt, driver) {
    const C = CONFIG.camera, car = driver.position;
    this.introT += dt;
    this.chaseYaw += angleDiff(this.chaseYaw, driver.yaw) * damp(2.4, dt);
    const fx = Math.sin(this.chaseYaw), fz = Math.cos(this.chaseYaw);
    this.footMix += ((driver.onFoot ? 1 : 0) - this.footMix) * (dt > 0 ? damp(1.4, dt) : 1);
    const m = smoothstep(0, 1, this.footMix);
    const tall = Math.max(0, this.dims.height - 1.4) * 1.5 * (1 - m);   // un po' più in alto per il trattore
    // Vista d'inseguimento in coordinate sferiche attorno al mezzo: angolo (0 = dietro),
    // inclinazione e distanza. Il giro automatico e la camera libera le spostano.
    const back0 = lerp(C.chaseDistance, C.walk.distance, m), up0 = lerp(C.chaseHeight, C.walk.height, m);
    // Blocco N1: in salita e in discesa (oltre il 4% nei prossimi 25 m) la camera scende verso 30°
    // d'inclinazione e si allontana un poco, così la pendenza si vede; nei vicoli resta #roofLift.
    const grade = driver.onFoot || driver.speed < 0.5 ? 0 : Math.abs(driver.gradeAhead(25));
    this.slope = (this.slope ?? 0) + (smoothstep(0.04, 0.1, grade) - (this.slope ?? 0)) * (dt > 0 ? damp(0.8, dt) : 1);
    const sl = this.slope * (1 - m);
    const elev0 = lerp(Math.atan2(up0, back0), THREE.MathUtils.degToRad(C.slopeElev), sl), dist0 = Math.hypot(up0, back0) * (1 + 0.15 * sl);
    this.#updateAuto(dt, driver, elev0, dist0);
    const O = this.orbit, A = this.auto;
    O.w += ((O.on ? 1 : 0) - O.w) * (dt > 0 ? damp(O.on ? 10 : O.quick ? 4 : 2, dt) : 1);
    const w = smoothstep(0, 1, O.w);
    this.wideT = Math.max(0, this.wideT - dt);
    if (this.wideT <= 0) this.aim -= this.aim * damp(0.6, dt);  // blocco 4.4: dopo il teletrasporto torna dietro piano
    const base = A.yaw + this.aim, yawOff = base + angleDiff(base, O.yaw) * w;
    const elev = lerp(elev0 * A.k, O.elev, w), dist = lerp(dist0, O.dist, w);
    this._current = { yaw: yawOff, elev, dist };
    const yaw = this.chaseYaw + yawOff, sy = Math.sin(yaw), cy = Math.cos(yaw);
    // Nei vicoli, se un tetto si mette tra la camera e il mezzo, la camera sale
    // (subito) e si avvicina in pianta, fino a guardare quasi dall'alto; poi scende piano.
    const back = Math.cos(elev) * dist * (1 - 0.5 * this.lift / C.maxLift);
    this.maxLift = lerp(C.maxLift, C.walk.maxLift, m);
    this._chasePos.set(car.x - sy * back, car.y + Math.sin(elev) * dist + tall, car.z - cy * back);
    const need = this.#roofLift(car, this._chasePos);
    this.lift += (need - this.lift) * (dt > 0 ? damp(need > this.lift ? 4 : 0.7, dt) : 1);   // dt = 0: aggancio immediato
    this._chasePos.y += this.lift;
    const look = lerp(C.lookAhead, C.walk.lookAhead, m) * Math.max(0, Math.cos(yawOff)) * (1 - w);
    this._chaseTarget.set(car.x + fx * look, car.y + 0.8, car.z + fz * look);
    // Blocco M2: in panchina la camera arretra un poco e guarda il monumento fino in cima
    this.sitMix = (this.sitMix ?? 0) + ((driver.sitting ? 1 : 0) - (this.sitMix ?? 0)) * (dt > 0 ? damp(1.2, dt) : 1);
    if (this.sitMix > 0.001) {
      const k = smoothstep(0, 1, this.sitMix) * (1 - w), L = driver.sitting?.look ?? this._sitLook;
      if (driver.sitting) this._sitLook = L;
      if (L) {
        this._chaseTarget.lerp((this._sitTop ??= new THREE.Vector3()).set(L.x, L.y + 2.4, L.z), k * 0.9);
        this._chasePos.x -= sy * 3 * k; this._chasePos.z -= cy * 3 * k; this._chasePos.y += 0.6 * k;
      }
    }
    this.#updateVista(dt, driver);
    const wv = smoothstep(0, 1, this.vista.weight);
    this._wantPos.lerpVectors(this._chasePos, this.vista.pos, wv);
    this._wantTarget.lerpVectors(this._chaseTarget, this.vista.target, wv);
  }

  /**
   * Giro automatico: nei rettilinei la camera passa piano da un'inquadratura all'altra attorno
   * al mezzo (tre quarti, fianco, davanti); torna dietro prima degli incroci con scelta, durante
   * le panoramiche, quando il mezzo è fermo o la camera è libera, e dove case alte o vicoli
   * stretti costringerebbero la camera a salire sopra i tetti (lì resta dietro).
   */
  #updateAuto(dt, driver, elev, dist) {
    const A = this.auto, S = CONFIG.camera.auto, rad = THREE.MathUtils.degToRad, car = driver.position;
    const junction = driver.decision?.options.length > 1 && driver.remaining < S.junction;
    const moving = !this.vista.active && !this.orbit.on && driver.speed > 1.5 && this.introT > 4;
    if (moving && (A.t += dt) > S.shots[A.shot][2]) { A.t = 0; A.shot = (A.shot + 1) % S.shots.length; }
    // in pendenza tre quarti e fianco: da lì la salita si vede (blocco N1)
    let [deg, k] = moving && !junction ? ((this.slope ?? 0) > 0.5 ? S.slopeShots[A.shot % S.slopeShots.length] : S.shots[A.shot]) : [0, 1];
    if (deg) {
      const yaw = this.chaseYaw + rad(deg), e = elev * k, back = Math.cos(e) * dist;
      this._showPos.set(car.x - Math.sin(yaw) * back, car.y + Math.sin(e) * dist, car.z - Math.cos(yaw) * back);
      if (this.#roofLift(car, this._showPos) > Math.max(8, this.lift + 3)) [deg, k] = [0, 1];
    }
    const rate = dt > 0 ? damp(junction ? 1.8 : 0.7, dt) : 1;
    A.yaw += angleDiff(A.yaw, rad(deg)) * rate;
    A.k += (k - A.k) * rate;
  }

  /**
   * Quanto deve salire la camera perché la linea di vista verso il mezzo
   * passi sopra tutti i tetti (griglia dei tetti di Buildings.roofAt).
   */
  #roofLift(car, cam) {
    if (!Buildings.roofAt) return 0;
    const y0 = car.y + 1.2, rise = cam.y - y0;
    let need = 0;
    for (let k = 2; k <= 10; k++) {
      const t = k / 10;
      const roof = Buildings.roofAt(lerp(car.x, cam.x, t), -lerp(car.z, cam.z, t));
      if (roof + 0.8 > y0 + t * rise) need = Math.max(need, (roof + 0.8 - y0) / t - rise);
    }
    // …e che la camera stessa non stia a ridosso di un tetto o di una parete:
    // un tetto a pochi metri, alla stessa quota, riempirebbe mezza inquadratura.
    // Blocco 4.4: subito dopo il teletrasporto (`wideT`) si guarda più lontano e con più margine,
    // così la prima inquadratura è libera anche accanto a un campanile o a una casa più alta.
    const wide = this.wideT > 0, ring = wide ? CONFIG.camera.snapRing : [[3, 2.5], [7, 4.5]], dirs = wide ? 16 : 8;
    for (let a = 0; a < dirs; a++) {
      const ca = Math.cos(a * TAU / dirs), sa = Math.sin(a * TAU / dirs);
      for (const [r, gap] of ring) {
        const roof = Buildings.roofAt(cam.x + ca * r, -(cam.z + sa * r));
        if (roof + gap > cam.y) need = Math.max(need, roof + gap - cam.y);
      }
    }
    return Math.min(need, this.maxLift ?? CONFIG.camera.maxLift);
  }

  /** A piedi in libertà: gli occhi a 1,65 m; in terza persona alle spalle, senza entrare nei muri. */
  #walkPose(w) {
    const p = w.position, cp = Math.cos(w.pitch), sp = Math.sin(w.pitch);
    if (w.view === 'prima') {
      this._wantPos.set(p.x, p.y + 1.65, p.z);
      this._wantTarget.set(p.x + w.forward.x * cp * 10, p.y + 1.65 + sp * 10, p.z + w.forward.z * cp * 10);
      return;
    }
    let back = 0.4;
    while (back < 4.4 && !w.blocked(p.x - w.forward.x * (back + 0.4), -(p.z - w.forward.z * (back + 0.4)))) back += 0.4;
    this._wantPos.set(p.x - w.forward.x * back, Math.max(p.y + 2.3 - sp * back, Terrain.heightAt(p.x - w.forward.x * back, -(p.z - w.forward.z * back)) + 0.4), p.z - w.forward.z * back);
    this._wantTarget.set(p.x + w.forward.x * 2, p.y + 1.5 + sp * (back + 2), p.z + w.forward.z * 2);
  }

  #heliPose(dt, heli) {
    const p = heli.position;
    this.t += dt;
    if (this.mode === 'heliShow') {
      const a = heli.yaw + Math.PI * 0.72 + 0.25 * Math.sin(this.t * 0.15);
      const R = this.camera.aspect < 1 ? 45 : 32;
      this._wantPos.set(p.x + Math.sin(a) * R, p.y + 6, p.z + Math.cos(a) * R);
      this._wantTarget.set(p.x, p.y + 2, p.z);
      return;
    }
    const O = this.orbit;
    O.w += ((O.on ? 1 : 0) - O.w) * (dt > 0 ? damp(O.on ? 10 : 2, dt) : 1);
    const w = smoothstep(0, 1, O.w);
    this.chaseYaw += angleDiff(this.chaseYaw, heli.yaw) * damp(3.2, dt);
    const yaw = this.chaseYaw + Math.PI + (O.on ? O.yaw : 0) * w;
    const elev = THREE.MathUtils.degToRad(lerp(16, O.elev ? THREE.MathUtils.radToDeg(O.elev) : 16, w));
    const dist = lerp(26 + Math.min(18, heli.speed * 0.25), O.dist ?? 26, w);
    this._wantPos.set(p.x + Math.sin(yaw) * Math.cos(elev) * dist, p.y + Math.sin(elev) * dist + 2.5, p.z + Math.cos(yaw) * Math.cos(elev) * dist);
    const floor = Math.max(Terrain.heightAt(this._wantPos.x, -this._wantPos.z), Buildings.roofAt?.(this._wantPos.x, -this._wantPos.z) ?? -Infinity) + 2.2;
    if (this._wantPos.y < floor) this._wantPos.y = floor;
    const ahead = Math.min(12, heli.speed * 0.35);
    this._wantTarget.set(p.x + heli.forward.x * ahead, p.y + 1.8, p.z + heli.forward.z * ahead);
  }

  update(dt, driver) {
    if (this.mode !== 'free') {
      if (this.mode === 'showroom') this.#showroomPose(dt, driver);
      else if (this.mode === 'aerial') this.#aerialPose(dt, driver);
      else if (this.mode === 'balloon' || this.mode === 'balloonShow') this.#balloonPose(dt, driver);
      else if (this.mode === 'heli' || this.mode === 'heliShow') this.#heliPose(dt, driver);
      else if (this.mode === 'walk') this.#walkPose(driver);
      else this.#chasePose(dt, driver);
      if (this.pending || this.mode === 'walk' || (this.mode === 'balloon' && this.view === 'in')) {
        this.pos.copy(this._wantPos);
        this.target.copy(this._wantTarget);
        this.pending = false;
      } else if (this.mode === 'drive') {
        const k = lerp(0.8, 4.2, smoothstep(0, 4, this.introT));
        this.pos.lerp(this._wantPos, damp(k, dt));
        this.target.lerp(this._wantTarget, damp(k * 1.5, dt));
      } else {
        this.pos.lerp(this._wantPos, damp(1.8, dt));
        this.target.lerp(this._wantTarget, damp(2.6, dt));
      }
      const ground = Terrain.heightAt(this.pos.x, -this.pos.z);
      if (this.mode !== 'walk' && this.pos.y < ground + 2) this.pos.y = ground + 2;
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.target);
    }
    this.#updateFrame(dt);
  }

  /** Insegue lo spostamento d'inquadratura richiesto, senza scatti. */
  #updateFrame(dt) {
    const F = this.frame, k = damp(4, dt);
    F.x += (F.tx - F.x) * k;
    F.y += (F.ty - F.y) * k;
    const cam = this.camera;
    if (Math.abs(F.x) < 0.5 && Math.abs(F.y) < 0.5 && !F.tx && !F.ty) {
      if (cam.view?.enabled) cam.clearViewOffset();
      return;
    }
    const w = innerWidth, h = innerHeight;
    cam.setViewOffset(w, h, -F.x, -F.y, w, h);
  }

  /** Decide se è il momento di una panoramica e calcola la sua inquadratura. */
  #updateVista(dt, driver) {
    const V = this.vista, edge = driver.edge, car = driver.position;
    V.cooldown -= dt;
    const progress = driver.s / edge.length;
    let want = false;
    if (this.orbit.on) want = false;                                    // camera libera: niente panoramiche
    else if (edge.vista === 'bridge') want = true;
    else if (edge.vista === 'rim') want = (V.active && V.kind === 'rim' && progress < 0.85) || (V.cooldown <= 0 && progress > 0.1 && progress < 0.6);
    if (want) V.kind = edge.vista;
    if (!want && V.active) V.cooldown = CONFIG.camera.vistaCooldown;
    V.active = want;
    V.weight += ((want ? 1 : 0) - V.weight) * damp(want ? 0.9 : 1.2, dt);

    if (V.kind === 'bridge') {
      // Dentro il canyon, 80 m a monte lungo il torrente, poco sopra l'impalcato.
      const along = edge.bridge ? (driver.dir > 0 ? progress - 0.5 : 0.5 - progress) : 0;
      const [pe, pn] = Ravine.river.pointAlong(-24, 297, -80);
      V.pos.copy(Geo.toWorld(pe + along * 18, pn, car.y + 4));
      V.target.set(car.x, car.y - 7, car.z);
    } else if (V.kind === 'rim') {
      // Ripresa "da drone" di tre quarti dall'alto verso il canyon.
      if (V.active) {
        const q = Ravine.side(car.x, -car.z);
        V.dir.set(q.e - car.x, 0, -q.n - car.z).normalize();
      }
      const f = driver.forward;
      V.pos.set(car.x - f.x * 11 - V.dir.x * 4, car.y + 16, car.z - f.z * 11 - V.dir.z * 4);
      V.target.set(car.x + f.x * 12 + V.dir.x * 14, car.y - 10, car.z + f.z * 12 + V.dir.z * 14);
    } else {
      V.pos.copy(this._chasePos);
      V.target.copy(this._chaseTarget);
    }
  }
}

export { CameraRig, Passeggiata };
