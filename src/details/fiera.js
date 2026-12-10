// Details: i metodi di un luogo (refactor v2, passo 6, diviso con tools/spezza.mjs); li aggiunge all'oggetto Details details/tutti.js.
import * as THREE from 'three';
import { Plane, lerp } from '../util.js';
import { DATA } from '../dati.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Botromagno, Stadio, Tiles } from '../riquadri.js';

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiFiera = {

  /**
   * BLOCCO M1, FIERA DI SAN GIORGIO (area OSM w478401751, cancello OSM n8763525337; Street View di
   * aprile 2025 solo come riferimento): recinzione di muretto basso in cemento con la rete metallica
   * sopra, il cancello tra due pilastri e il botteghino giallo accanto; i padiglioni sono capannoni
   * (Tiles._building, tipo 10) con i portoni grandi bordati di giallo. Mai sulle vie.
   */
  fiera() {
    const D = Stadio.data;
    if (!D?.fiera) return;
    const C = (h) => new THREE.Color(h), col = { wall: C('#cfc8b9'), mesh: C('#9aa0a6'), post: C('#5d6166'), yellow: C('#e3c04a'), door: C('#2f2f33'), roof: C('#e9e4d8') };
    const gate = D.cancello, ring = D.fiera;
    const nearStadium = (e, n) => D.stadio && (Plane.contains(D.stadio, e, n) || Botromagno.edgeDist(D.stadio, e, n) < 3);
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i], B = ring[(i + 1) % ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / 2.5)), r = Math.atan2(B[1] - A[1], B[0] - A[0]);
      for (let q = 0; q < k; q++) {
        const e = lerp(A[0], B[0], (q + 0.5) / k), n = lerp(A[1], B[1], (q + 0.5) / k);
        if (gate && Math.hypot(e - gate[0], n - gate[1]) < 3.5) continue;
        if (nearStadium(e, n) || !this.free(e, n, 0.5)) continue;
        const tb = this.near([e, n]), y = Terrain.heightAt(e, n), len = L / k + 0.03;
        tb.addGeometry(new THREE.BoxGeometry(len, 1.0, 0.25).rotateY(r).translate(e, y + 0.2, -n), col.wall);           // muretto
        for (const h of [1.25, 1.8, 2.3]) tb.addGeometry(new THREE.BoxGeometry(len, 0.035, 0.035).rotateY(r).translate(e, y + h, -n), col.mesh);   // fili della rete
        const p = [lerp(A[0], B[0], q / k), lerp(A[1], B[1], q / k)];
        if (this.free(p[0], p[1], 0.4)) tb.addGeometry(new THREE.BoxGeometry(0.08, 2.3, 0.08).translate(p[0], Terrain.heightAt(...p) + 1.0, -p[1]), col.post);
      }
    }
    if (gate) {
      // il lato del contorno col cancello: pilastri ai lati e il botteghino giallo dentro
      let best = null;
      for (let i = 0; i < ring.length; i++) {
        const A = ring[i], B = ring[(i + 1) % ring.length], d = Botromagno.edgeDist([A, B], gate[0], gate[1]);
        if (!best || d < best.d) best = { d, A, B };
      }
      const L = Math.hypot(best.B[0] - best.A[0], best.B[1] - best.A[1]), t = [(best.B[0] - best.A[0]) / L, (best.B[1] - best.A[1]) / L];
      const cen = Plane.centroid(ring), toIn = [cen[0] - gate[0], cen[1] - gate[1]], inw = Math.sign(-t[1] * toIn[0] + t[0] * toIn[1]) || 1, nrm = [-t[1] * inw, t[0] * inw];
      for (const s of [-1, 1]) {
        const p = [gate[0] + t[0] * 3.5 * s, gate[1] + t[1] * 3.5 * s];
        if (this.free(p[0], p[1], 0.4)) this.near(p).addGeometry(new THREE.BoxGeometry(0.6, 2.6, 0.6).translate(p[0], Terrain.heightAt(...p) + 1.2, -p[1]), col.wall);
      }
      const b = [gate[0] + t[0] * 7 + nrm[0] * 2.5, gate[1] + t[1] * 7 + nrm[1] * 2.5], r = Math.atan2(t[1], t[0]);
      if ([[0, 0], [1.4, 1.2], [-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2]].every(([x, z]) => this.free(b[0] + t[0] * x + nrm[0] * z, b[1] + t[1] * x + nrm[1] * z, 0.6))) {
        const tb = this.near(b), y = Terrain.heightAt(...b);
        tb.addGeometry(new THREE.BoxGeometry(2.6, 2.5, 2.1).rotateY(r).translate(b[0], y + 1.2, -b[1]), col.yellow);    // botteghino
        tb.addGeometry(new THREE.BoxGeometry(3.0, 0.18, 2.5).rotateY(r).translate(b[0], y + 2.55, -b[1]), col.roof);
        const w = [b[0] - nrm[0] * 1.07, b[1] - nrm[1] * 1.07];
        tb.addGeometry(new THREE.BoxGeometry(0.9, 0.8, 0.04).rotateY(r).translate(w[0], y + 1.5, -w[1]), col.door);   // sportello verso la via
      }
    }
    // Portoni grandi dei padiglioni, sui lati liberi, col bordo giallo (al massimo due per padiglione)
    for (const pv of DATA.city().filter((x) => x.kind === 10 && x.ground)) {
      const ring2 = pv.rings[0], ccw = Plane.signedArea(ring2) > 0;
      let doors = 0;
      const edges = ring2.map((A, i) => [A, ring2[(i + 1) % ring2.length]]).sort((x, y) => Math.hypot(y[1][0] - y[0][0], y[1][1] - y[0][1]) - Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]));
      for (const [A, B] of edges) {
        const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
        if (doors >= 2 || L < 12) break;
        let nx = (B[1] - A[1]) / L, nn = -(B[0] - A[0]) / L;
        if (!ccw) { nx = -nx; nn = -nn; }
        const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        if (!this.free(M[0] + nx * 4, M[1] + nn * 4, 1.5)) continue;
        const f = wallFrame(Tiles.builderAt(...M, 'edifici'), M, [nx, nn]), y = Terrain.heightAt(M[0] + nx * 1.5, M[1] + nn * 1.5), w = Math.min(6, L * 0.4);
        f.box(w, 5, 0.12, col.door, 0, y, 0.04);
        f.box(w + 0.5, 0.3, 0.16, col.yellow, 0, y + 5, 0.05);
        for (const s of [-1, 1]) f.box(0.25, 5, 0.16, col.yellow, s * (w / 2 + 0.12), y, 0.05);
        doors++;
      }
    }
  },
};

export { metodiFiera };
