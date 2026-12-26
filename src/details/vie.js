// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { hash2 } from '../util.js';
import { Tiles } from '../riquadri.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Buildings } from '../edifici.js';
import { VIE_ALBERI, VIE_ARREDO } from './index.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiVie = {

  /**
   * Blocco 4.13: quello che si è visto camminando lungo le vie (tabelle VIE_ALBERI e VIE_ARREDO). Tutto nello strato dei dettagli
   * dei riquadri, quindi nessuna draw call in più; niente sulla carreggiata (`free`) e niente nelle case.
   */
  vieDalVero() {
    const C = (h) => new THREE.Color(h), BUSSOLA = { nord: [0, 1], sud: [0, -1], est: [1, 0], ovest: [-1, 0] };
    const verdi = [C('#6f9a4a'), C('#7aa551'), C('#648e44')], rossi = [C('#74403e'), C('#7c4641'), C('#5f8440')], scuri = [C('#2f4a2c'), C('#37532f')];
    const corteccia = C('#4a3b2d'), ferro = C('#2c3a30'), testa = C('#8c8f8c'), legno = C('#7a5a3a'), vaso = C('#2d2c2b'), pianta = C('#4f6f35');
    this.vieCount = { cubo: 0, palla: 0, grande: 0, cipresso: 0, lampione2: 0, braccio: 0, palo: 0, panchina: 0, fioriera: 0, sospesa: 0, pastorale: 0, dissuasore: 0 };

    /** I punti di una riga: su una linea, o lungo i tratti della via con quel nome, sul lato chiesto, ogni `passo` metri. */
    const punti = (riga, lato, scosta, gap = 0.8) => {
      const out = [], { passo } = riga, vicino = (e, n) => out.some((q) => Math.hypot(q.e - e, q.n - n) < passo * 0.7);
      const dentro = (e, n) => (!riga.est || (e >= riga.est[0] && e <= riga.est[1])) && (!riga.nord || (n >= riga.nord[0] && n <= riga.nord[1]));
      if (riga.linea) {
        const [A, B] = riga.linea, L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        for (let s = riga.fase ?? 0; s <= L; s += passo) out.push({ e: A[0] + (B[0] - A[0]) * s / L, n: A[1] + (B[1] - A[1]) * s / L, te: (B[0] - A[0]) / L, tn: (B[1] - A[1]) / L, se: 0, sn: 0 });
        return out.filter((q) => this.free(q.e, q.n, 0.8) && !(riga.escludi ?? []).some(([xe, xn, xr]) => Math.hypot(q.e - xe, q.n - xn) < xr));
      }
      const B = BUSSOLA[lato];
      for (const edge of this.net.edges.filter((x) => x.name === riga.via)) {
        const S = edge.samples;
        for (let s = passo / 2; s < edge.length; s += passo) {
          const i = Math.min(edge.count - 1, Math.round(s / edge.step)), k = i * 3, k2 = (i + 1) * 3;
          const te0 = S[k2] - S[k], tn0 = -(S[k2 + 2] - S[k + 2]), l = Math.hypot(te0, tn0) || 1, te = te0 / l, tn = tn0 / l;
          const sd = (-tn * B[0] + te * B[1]) >= 0 ? 1 : -1;
          for (const x of [scosta, scosta - 0.35]) {                                // se il marciapiede è stretto, un po' più vicino al bordo
            const d = edge.width / 2 + x, e = S[k] - tn * d * sd, n = -S[k + 2] + te * d * sd;
            if ((riga.escludi ?? []).some(([xe, xn, xr]) => Math.hypot(e - xe, n - xn) < xr)) break;
            if (!dentro(e, n) || vicino(e, n) || !this.free(e, n, gap) || Buildings.occupied(e - tn * 0.5 * sd, n + te * 0.5 * sd)) continue;
            out.push({ e, n, te, tn, se: -tn * sd, sn: te * sd });
            break;
          }
        }
      }
      return out;
    };

    for (const riga of VIE_ALBERI) {
      const tipo = riga.tipo, foglie = riga.colore === 'rosso' ? rossi : tipo === 'grande' ? scuri : verdi;
      punti(riga, riga.lato, riga.scosta ?? (tipo === 'cubo' ? 1.95 : 1.5)).forEach((q, k) => {
        const tb = Tiles.builderAt(q.e, q.n, 'dettagli'), y = Terrain.heightAt(q.e, q.n), jit = hash2(Math.round(q.e * 3), Math.round(q.n * 3));   // gli alberi restano nel riquadro
        const add = (g, c) => tb.addGeometry(g, c), rot = Math.atan2(q.tn, q.te);
        if (tipo === 'cubo') {
          // chioma a parallelepipedo: tocca le vicine, con la cima un po' più stretta; tronco scuro
          const sep = riga.interno || riga.separate, h = sep ? 3.4 + jit * 0.5 : 3.4 + jit * 0.3, w = riga.passo + (sep ? -0.4 : 0.3), c = foglie[(k + Math.floor(jit * 3)) % foglie.length];
          if (!riga.interno && [-w / 2, 0, w / 2].some((x) => this.net.conformerClearance(q.e + q.te * x, q.n + q.tn * x) < 1.9)) return;   // dove due vie si stringono non c'è posto
          add(new THREE.CylinderGeometry(0.24, 0.34, h, 6).translate(q.e, y + h / 2, -q.n), corteccia);
          // marciapiede rialzato sotto gli alberi e davanti alle case (foto del committente, SV mag 2025): una fascia di pietra
          // alta 0,2 m che corre lungo il filare dal lato dei portoni (sud per i filari su linea), con il bordo chiaro
          if (riga.marciapiede) {
            const sgn = q.sn !== 0 || q.se !== 0 ? 1 : (q.te >= 0 ? -1 : 1);
            const pe = q.se !== 0 || q.sn !== 0 ? q.se : q.tn * sgn, pn = q.se !== 0 || q.sn !== 0 ? q.sn : -q.te * sgn;
            const px = q.e + pe * 0.6, pz = q.n + pn * 0.6;
            add(new THREE.BoxGeometry(riga.passo + 0.05, 0.6, 3.2).rotateY(rot).translate(px, y - 0.1, -pz), C('#c7b48b'));
            add(new THREE.BoxGeometry(riga.passo + 0.05, 0.08, 0.22).rotateY(rot).translate(px - pe * 1.5, y + 0.2, -(pz - pn * 1.5)), C('#ddcfae'));
          }
          // sezione a otto lati appena stondata, estrusa lungo la via (una chioma sola con le vicine)
          add(new THREE.CylinderGeometry(1, 1, w, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).scale(1, 2.0, riga.interno || riga.separate ? 2.2 : 1.95).rotateY(rot).translate(q.e, y + h + 1.85, -q.n), c);
        } else if (tipo === 'palla') {
          // la chioma non sporge sulla carreggiata: se c'è poco posto è più piccola, e sotto 0,85 m di raggio non c'è l'albero
          const h = 2.3 + jit * 0.5, r = Math.min(1.35 + jit * 0.35, this.net.conformerClearance(q.e, q.n) - 0.2);
          if (r < 0.85) return;
          add(new THREE.CylinderGeometry(0.08, 0.12, h, 5).translate(q.e, y + h / 2, -q.n), corteccia);
          add(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.95, 1).translate(q.e, y + h + r * 0.55, -q.n), foglie[k % foglie.length]);
        } else if (tipo === 'cipresso') {
          const h = 7 + jit * 1.5, r = Math.min(0.95, this.net.conformerClearance(q.e, q.n) - 0.2);
          if (r < 0.5) return;
          add(new THREE.CylinderGeometry(0.1, 0.16, 0.8, 5).translate(q.e, y + 0.4, -q.n), corteccia);
          add(new THREE.ConeGeometry(r, h, 6).translate(q.e, y + h / 2 + 0.7, -q.n), scuri[k % scuri.length]);
        } else {
          const h = 4.8 + jit * 0.8, r = 2.4 + jit * 0.5;
          add(new THREE.CylinderGeometry(0.15, 0.24, h, 5).translate(q.e, y + h / 2, -q.n), corteccia);
          add(new THREE.IcosahedronGeometry(r, 0).scale(1, 1.25, 1).translate(q.e, y + h + r * 0.75, -q.n), foglie[k % foglie.length]);
        }
        this.vieCount[tipo]++;
      });
    }

    for (const riga of VIE_ARREDO) {
      if (riga.tipo === 'sospesa') {
        // blocco 4.14: cavo teso da una casa all'altra e lampada in mezzo, a 6,3 m (il trattore è alto 3,45 m)
        const fatti = [];
        for (const edge of this.net.edges.filter((x) => x.name === riga.via)) {
          const S = edge.samples;
          for (let s = riga.passo / 2; s < edge.length; s += riga.passo) {
            const i = Math.min(edge.count - 1, Math.round(s / edge.step)), k = i * 3, k2 = (i + 1) * 3, e = S[k], n = -S[k + 2];
            if ((riga.est && (e < riga.est[0] || e > riga.est[1])) || (riga.nord && (n < riga.nord[0] || n > riga.nord[1]))) continue;
            if (fatti.some((q) => Math.hypot(q[0] - e, q[1] - n) < riga.passo * 0.6)) continue;
            fatti.push([e, n]);
            const rot = Math.atan2(-(S[k2 + 2] - S[k + 2]), S[k2] - S[k]), y = S[k + 1] + 6.3, tb = this.near([e, n]), L = edge.width + 2.4;
            tb.addGeometry(new THREE.BoxGeometry(0.04, 0.04, L).rotateY(rot).translate(e, y + 0.5, -n), ferro);
            tb.addGeometry(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 4).translate(e, y + 0.33, -n), ferro);
            tb.addGeometry(new THREE.CylinderGeometry(0.12, 0.34, 0.2, 6).translate(e, y + 0.1, -n), testa);
            tb.addGeometry(new THREE.CylinderGeometry(0.2, 0.14, 0.1, 6).translate(e, y - 0.04, -n), C('#f4e3b0'));
            this.vieCount.sospesa++;
          }
        }
        continue;
      }
      for (const lato of riga.lati) {
        for (const q of punti(riga, lato, 0.6, 0.4)) {
          const y = Terrain.heightAt(q.e, q.n), tb = this.near([q.e, q.n]), verso = [-q.se, -q.sn];                 // verso la via
          if (riga.tipo === 'lampione2') {
            const n0 = this.lanterns.length;
            this.lampPost([q.e, q.n], 2, verso, 5.6);
            for (let j = n0; j < this.lanterns.length; j++) this.lanterns[j].corso = true;
          } else if (riga.tipo === 'pastorale') {
            this.lampPost([q.e, q.n], 1, verso, 5);                                 // blocco 4.14: un braccio curvo con la campana
          } else if (riga.tipo === 'braccio' || riga.tipo === 'palo') {
            // palo alto e sottile, verde scuro, con la testa piatta: col braccio curvo sulla via o quasi senza braccio
            const f = wallFrame(tb, [q.e, q.n], verso), H = riga.tipo === 'braccio' ? 8 : 8.6, b = riga.tipo === 'braccio' ? 1.5 : 0.5;
            f.add(new THREE.CylinderGeometry(0.07, 0.12, H, 5), ferro, 0, y + H / 2, 0);
            f.add(new THREE.BoxGeometry(0.08, 0.08, b).rotateX(-0.35), ferro, 0, y + H + 0.18, b * 0.45);
            f.add(new THREE.BoxGeometry(0.22, 0.09, 0.62), testa, 0, y + H + 0.3, b * 0.95);
          } else if (riga.tipo === 'dissuasore') {
            tb.addGeometry(new THREE.CylinderGeometry(0.05, 0.07, 0.95, 5).translate(q.e, y + 0.47, -q.n), ferro);
          } else if (riga.tipo === 'panchina') {
            const f = wallFrame(tb, [q.e, q.n], verso);
            for (const x of [-0.7, 0.7]) f.box(0.07, 0.45, 0.4, ferro, x, y, 0);
            f.box(1.7, 0.07, 0.45, legno, 0, y + 0.42, 0);
            f.box(1.7, 0.3, 0.05, legno, 0, y + 0.65, -0.2);
          } else {
            const f = wallFrame(tb, [q.e, q.n], verso);
            f.add(new THREE.CylinderGeometry(0.3, 0.21, 0.6, 6), vaso, 0, y + 0.3, 0);
            f.add(new THREE.IcosahedronGeometry(0.42, 0), pianta, 0, y + 0.92, 0);
          }
          this.vieCount[riga.tipo]++;
        }
      }
    }
    this.isolaPellicciari();
    this.inRiquadro(this.piazzettaAgostino);   // fase 4, blocco 2: accanto a Sant'Agostino resta nel riquadro
  },
};

export { metodiVie };
