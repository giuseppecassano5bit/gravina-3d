// Sezione 8c del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { TAU, clamp, damp } from '../util.js';
import { Terrain } from '../terreno.js';
import { Buildings } from '../edifici.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 8c. V-22 OSPREY: volo libero senza vincoli né percorsi preimpostati.
 *     Controllabile con tastiera su PC (WASD o frecce, Spazio/C per la quota,
 *     Shift per l'acceleratore boost) e con comandi touch dedicati su smartphone.
 * ═══════════════════════════════════════════════════════════════════════ */

class OspreyFlight {
  constructor(events) {
    this.events = events;
    this.position = new THREE.Vector3(-680, 52, 720); // Pianoro di Botromagno con vista aperta sul ponte
    this.forward = new THREE.Vector3(0.85, 0, -0.52).normalize();
    this.velocity = new THREE.Vector3();
    this.yaw = Math.atan2(this.forward.x, this.forward.z);
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.vy = 0;
    this.tilt = Math.PI / 2; // Verticale VTOL
    this.rotorAngle = 0;
    this.rpm = 80;
    this.audioLevel = 0;
    this.running = false;
    this.paused = false;
    this.done = false;
    this.grounded = true;
    this.freeFlight = true;
    this.onFoot = false;
    this.car = null;
    this.decision = null;
    this.nextChoice = null;
    this.edge = null;
    this.sitting = null;
    this.title = 'V-22 Osprey · Volo libero';
    this.input = { throttle: 0, turn: 0, climb: 0, boost: false };
  }

  place(e, n, y = null) {
    const g = Terrain.heightAt(e, n);
    const roof = Buildings.roofAt ? Buildings.roofAt(e, n) : -Infinity;
    const floor = Math.max(g, roof) + 0.9;
    this.position.set(e, y ?? (floor + 35), -n);
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.vy = 0;
    this.grounded = (this.position.y <= floor + 1.2);
    this.tilt = this.grounded ? Math.PI / 2 : 0.35;
  }

  start() {
    this.running = true;
    this.paused = false;
    if (this.grounded) {
      this.vy = 5; // Salita immediata di decollo
      this.grounded = false;
    }
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; }
  get stopped() { return this.speed < 0.1 && Math.abs(this.vy) < 0.1; }

  update(dt, time = 0) {
    if (this.paused || dt <= 0) return;

    const g = Terrain.heightAt(this.position.x, -this.position.z);
    const roof = Buildings.roofAt ? Buildings.roofAt(this.position.x, -this.position.z) : -Infinity;
    const floor = Math.max(g, roof) + 0.9;

    // Regime rotori
    const targetRpm = this.grounded && !this.running ? 25 : this.input.boost ? 140 : 100;
    this.rpm += (targetRpm - this.rpm) * damp(3, dt);
    this.rotorAngle = (this.rotorAngle + this.rpm * dt) % TAU;

    if (this.running) {
      // 1. Virata (Yaw)
      const turnRate = this.input.turn !== 0 ? this.input.turn * 1.5 : 0;
      this.yaw += turnRate * dt;
      this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));

      // 2. Rollio dinamico inclinato in virata
      const targetRoll = -turnRate * Math.min(1, Math.max(0.2, this.speed / 10)) * 0.45;
      this.roll += (targetRoll - this.roll) * damp(4, dt);

      // 3. Velocità e spinta orizzontale
      const maxSpd = this.input.boost ? 68 : 28;
      let targetSpd = this.speed;
      if (this.input.throttle > 0) {
        targetSpd = this.input.boost ? maxSpd : 28;
      } else if (this.input.throttle < 0) {
        targetSpd = -8;
      } else {
        // Se non si preme la spinta, decelera verso l'hovering
        targetSpd = Math.max(0, this.speed - 3.5 * dt);
      }
      this.speed += (targetSpd - this.speed) * damp(this.input.throttle !== 0 ? 2.2 : 1.1, dt);

      // Beccheggio dinamico (muso che si abbassa in spinta)
      const targetPitch = clamp(-this.speed * 0.012 - this.input.throttle * 0.08, -0.3, 0.2);
      this.pitch += (targetPitch - this.pitch) * damp(3.5, dt);

      // Inclinazione gondole (VTOL -> Crociera aereo)
      const targetTilt = clamp(Math.PI / 2 - (this.speed / 50) * (Math.PI * 0.38), 0.15, Math.PI / 2);
      this.tilt += (targetTilt - this.tilt) * damp(2.5, dt);

      // 4. Quota e velocità verticale
      let targetVy = 0;
      if (this.input.climb > 0) targetVy = this.input.boost ? 14 : 7;
      else if (this.input.climb < 0) targetVy = -7;
      else targetVy = (this.grounded ? 0 : Math.sin(time * 1.5) * 0.15);
      this.vy += (targetVy - this.vy) * damp(3, dt);

      // Spostamento libero nello spazio 3D
      this.position.x += this.forward.x * this.speed * dt;
      this.position.z += this.forward.z * this.speed * dt;
      this.position.y += this.vy * dt;

      // Limiti altitudine dal suolo e tetti
      if (this.position.y <= floor + 0.1) {
        this.position.y = floor;
        if (this.vy < 0) this.vy = 0;
        this.grounded = true;
        this.speed *= damp(5, dt);
      } else {
        this.grounded = false;
      }
      // tetto di volo: 738 m s.l.m. (era 380 con quota0 358; blocco 6, quota0 352: stessa quota vera)
      if (this.position.y > 386) {
        this.position.y = 386;
        this.vy = Math.min(0, this.vy);
      }
    }

    this.audioLevel = this.grounded && !this.running ? 0.2 : (0.45 + (this.speed / 68) * 0.45 + (this.input.boost ? 0.2 : 0));
  }
}

export { OspreyFlight };
