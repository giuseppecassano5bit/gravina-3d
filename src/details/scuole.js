// Sezione 6d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { Plane, lerp } from '../util.js';
import { Terrain } from '../terreno.js';
import { wallFrame } from '../mondo.js';
import { Tiles } from '../riquadri.js';

/**
 * SCUOLE (blocco N3): una riga per le scuole viste su Street View (fonti nel README). muro: il colore; finestre: il codice
 * delle finestre a nastro dello shader (bit: 1 montanti verdi, 2 a gruppi di tre luci, 4 tapparelle; senza il campo le
 * finestre delle palazzine); recinto: 'sbarre' (alta, grigia), 'muro' (muretto con la ringhiera), 'azzurro', se no la
 * recinzione verde; scale: scale antincendio di acciaio a zig-zag (-1 a sinistra, 1 a destra della fronte); tettoia:
 * 'curva' sull'ingresso; vecchia: nel centro storico (edificio «pubblico» nei dati); palazzo: la scuola sta al piano terra
 * di un palazzo di abitazioni, resta solo l'etichetta (niente campo, pennoni e recinzione); cortile (blocco 4.10): ingresso,
 * cortile e cancello disegnati a mano da Street View (Details.scuolaScacchi); liscia: niente balconi; bosco (blocco 4.12):
 * fronte, muretto e filare disegnati a mano da Street View (Details.scuolaBosco).
 */
const SCUOLE = {
  'Liceo scientifico G. Tarantino': { muro: '#e2ded5', finestre: 2, recinto: 'sbarre' },                  // SV mag 2022
  'ITT Bachelet · IPSIA G. Galilei': { muro: '#d6d4cf', finestre: 0, scale: [-1, 1] },                    // SV apr 2025
  'Scuola media Don E. Montemurro': { muro: '#ece7d9', finestre: 3, recinto: 'muro' },                    // SV mag 2025
  'Scuola primaria Don Saverio Valerio': { muro: '#c8794c', finestre: 2, tettoia: 'curva', scale: [-1] },  // SV ott 2025
  'Scuola secondaria N. Ingannamorte': { muro: '#ddd6c6', finestre: 4, recinto: 'muro' },                 // SV mag 2025
  'Circolo didattico Savio-Fiore': { muro: '#ede6d5', recinto: 'azzurro' },                               // SV ott 2025, da lontano
  'Scuola primaria Michele Soranno': { muro: '#b65c40' },                                                  // SV ott 2025, da lontano
  'Scuola secondaria Benedetto XIII': { vecchia: true, unico: true, rilevata: true, muro: '#ded9cb', tetto: 'coppi' },    // SV mag 2025, Via Libertà 2 (corpo unico chiaro coi coppi; fronte in prospetti.json)
  'Liceo linguistico G. Tarantino': { palazzo: true },                                                     // SV mag 2022, Via Mameli
  "Scuola dell'infanzia Alla Fine dell'Arcobaleno": { palazzo: true },                                     // Via Vespucci
  'Scuola media Santomasi': { muro: '#e2dccd' },                                                           // SV ott 2025, Corso Aldo Moro 51
  "Scuola primaria e dell'infanzia A. Scacchi": { vecchia: true, muro: '#ecdcaa', cortile: true },         // SV ott 2025, Corso Aldo Moro 6
  'Circolo didattico San Giovanni Bosco': { vecchia: true, unico: true, liscia: true, bosco: true, muro: '#ecbfa9' },   // SV ott 2025, «34 Corso Vittorio Emanuele»: corpo unico rosa salmone, senza balconi (Details.scuolaBosco)
  'Scuola primaria Padre Pio': { muro: '#888c8f', finestre: 1, recinto: 'muro' },                          // GravinaLife (scuola via Guardialto 78): intonaco grigio, infissi verdi, muretto con ringhiera
  'Scuola primaria Tommaso Fiore': { muro: '#ede8de', finestre: 2, recinto: 'azzurro' },                   // cdsaviofiore.edu.it foto plesso Fiore (Via F.lli Cervi 16): intonaco chiaro, finestre a 3 luci, cancello azzurro
};

/** Metodi di Details per questo luogo: li aggiunge details/tutti.js. */
const metodiScuole = {

  /**
   * SCUOLA PRIMARIA E DELL'INFANZIA A. SCACCHI (Corso Aldo Moro 6; blocco 4.10, foto del committente e Street View, ottobre
   * 2025). La scuola è l'edificio OSM w411139563; il vuoto dell'isolato verso il Corso è il suo cortile. Al cancello sull'angolo
   * col Corso, tra due pilastri bianchi, l'insegna azzurra dell'Istituto comprensivo (qui senza scritte) e quella bianca sotto;
   * la recinzione è un muretto chiaro con la ringhiera azzurra. Nel cortile il padiglione basso col murale colorato a destra del
   * vialetto (posizione indicativa: non è in OSM), i pini verso Via Giovanni XXIII, un albero a sinistra; l'ingresso della
   * scuola guarda il cancello, con la fascia rossa sopra le porte. Davanti al cancello la panchina e l'alberello del marciapiede.
   */
  scuolaScacchi() {
    const C = (h) => new THREE.Color(h), iron = C('#3f7cc4'), muretto = C('#e3dccb'), bianco = C('#f1efe9');
    // ingresso sul lato est della scuola
    const w = this.wallNear([297.2, 335.0], 2);
    if (w) {
      const M = this.alongWall(w, [297.2, 335.0]), f = this.frame({ M, n: w.n }, this.near(M)), y = f.ground;
      this.keepOut.push({ M, n: w.n, half: 2.2, top: y + 3.6 });
      f.box(3.4, 0.15, 1.3, C('#cfcabd'), 0, y - 0.1, 0.65);
      f.box(2.4, 2.6, 0.08, C('#2f3438'), 0, y + 0.05, 0.05);
      for (const s of [-1, 0, 1]) f.box(0.08, 2.6, 0.12, this.col.iron, s * 1.16, y + 0.05, 0.08);
      f.box(4.2, 0.5, 0.08, C('#8e3b33'), 0, y + 2.85, 0.05);
    }
    // recinzione: muretto e ringhiera azzurra, dal cancello lungo il Corso fino a Via Giovanni XXIII e lungo Via Fontana la Stella
    const G = [316.6, 319.8], tb = this.near(G);                                   // subito a sud della pensilina del bus (OSM n11187803838)
    const lati = [[[299.5, 340.6], [319.0, 341.5], [322.0, 336.5], [320.6, 330.0], G], [G, [306.5, 306.5], [282.0, 313.0], [278.8, 317.9]]];   // la Fontana della Stella (≈ 303, 303) resta fuori
    const muro = (A, B) => {                                                       // muretto spesso 30 cm, a pezzi che seguono il terreno
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), k = Math.max(1, Math.round(L / 2)), rot = Math.atan2(B[1] - A[1], B[0] - A[0]);
      for (let i = 0; i < k; i++) {
        const e = lerp(A[0], B[0], (i + 0.5) / k), n = lerp(A[1], B[1], (i + 0.5) / k);
        if (Math.hypot(e - G[0], n - G[1]) < 2.2 || !this.free(e, n, 0.6)) continue;
        tb.addGeometry(new THREE.BoxGeometry(L / k + 0.02, 1.0, 0.3).rotateY(rot).translate(e, Terrain.heightAt(e, n) + 0.2, -n), muretto);
      }
    };
    for (const linea of lati) for (let i = 0; i + 1 < linea.length; i++) {
      muro(linea[i], linea[i + 1]);
      this.fence(tb, linea[i], linea[i + 1], 1.95, iron, { gate: G, rail: true, thin: true, step: 0.9 });
    }
    // cancello: pilastri bianchi, battenti grigi aperti, insegna azzurra con la cornice bianca e insegna bianca sotto
    const nG = [0.866, -0.5];                                                      // il cancello guarda il Corso (Street View: si vede da 300°)
    const fg = wallFrame(tb, G, nG), yg = Terrain.heightAt(...G);
    for (const s of [-1, 1]) {
      fg.box(0.6, 2.9, 0.6, bianco, s * 2.2, yg - 0.2, 0);
      fg.box(0.08, 2.0, 1.6, C('#8e9296'), s * 1.85, yg, -0.8, 0);
    }
    fg.box(5.0, 0.12, 0.12, bianco, 0, yg + 2.7, 0);
    fg.box(4.9, 1.0, 0.08, bianco, 0, yg + 3.25, 0.02);
    fg.box(4.7, 0.82, 0.06, C('#3d7bd6'), 0, yg + 3.34, 0.07);
    fg.box(4.3, 0.5, 0.06, bianco, 0, yg + 2.72, 0.07);
    // padiglione basso col murale (a destra del vialetto, indicativo)
    const c = [313.8, 330.5], a = Math.atan2(0.969, 0.248), etb = Tiles.builderAt(...c, 'edifici'), yp = Terrain.heightAt(...c);
    etb.addGeometry(new THREE.BoxGeometry(7.0, 4.2, 4.6).rotateY(a).translate(c[0], yp - 0.8 + 2.1, -c[1]), C('#ecdfb0'));
    etb.addGeometry(new THREE.BoxGeometry(7.3, 0.3, 4.9).rotateY(a).translate(c[0], yp + 3.45, -c[1]), C('#cfc6ae'));
    const fm = wallFrame(this.near(c), [c[0] + 0.969 * 2.32, c[1] - 0.248 * 2.32], [0.969, -0.248]);
    [['#e2843a', -2.6, 0.4, 1.6, 1.4], ['#3b8fd0', -0.9, 0.3, 1.8, 2.2], ['#f2c84b', 0.9, 0.5, 1.5, 1.2], ['#5aa457', 2.4, 0.3, 1.6, 2.0],
      ['#d9534f', -1.6, 1.9, 1.4, 1.0], ['#8a5fb5', 1.6, 1.8, 1.3, 1.1]].forEach(([h, x, yy, ww, hh]) => fm.box(ww, hh, 0.03, C(h), x, yp + yy, 0.03));
    fm.add(new THREE.CylinderGeometry(0.75, 0.75, 0.04, 14).rotateX(Math.PI / 2), C('#f4a64a'), 0.1, yp + 2.35, 0.06);   // il sole del murale
    // alberi: due pini verso Via Giovanni XXIII, un albero a sinistra del cancello; panchina e alberello sul marciapiede
    const sh = Tiles.treeShapes(), bark = C('#6b4a33'), etbT = Tiles.builderAt(312, 337, 'edifici');
    for (const [e, n] of [[316.5, 336.8], [307.5, 337.5]]) {
      if (!this.free(e, n, 2.5)) continue;
      const g = Terrain.heightAt(e, n);
      Tiles.put(etbT, sh.trunk, bark, e, g - 0.2, n, 1.6, 8.5, 1.6, e);
      Tiles.put(etbT, sh.round, C('#4f6b35'), e, g + 9.2, n, 4.0, 1.7, 4.0, n);
    }
    for (const [e, n, h, r] of [[306.0, 317.0, 6.5, 2.2], [321.0, 316.0, 4.5, 1.4]]) if (this.free(e, n, 1.2)) this.tree(tb, e, n, h, r, bark, [C('#5f7f3a'), C('#6f8a40')], Math.round(e));
    if (this.free(320.4, 318.0, 1.0)) {
      const fb = wallFrame(tb, [320.4, 318.0], nG), yb = Terrain.heightAt(320.4, 318.0);
      fb.box(1.8, 0.08, 0.45, C('#6b4a33'), 0, yb + 0.45, 0);
      fb.box(1.8, 0.4, 0.08, C('#6b4a33'), 0, yb + 0.55, -0.22);
      for (const s of [-1, 1]) fb.box(0.08, 0.5, 0.45, this.col.iron, s * 0.8, yb, 0);
    }
  },

  /**
   * SCUOLA SAN GIOVANNI BOSCO (blocco 4.12, Corso Vittorio Emanuele 32/34, OSM r6148449; Street View ottobre 2025, «34 Corso
   * Vittorio Emanuele»): lesene e cornicione chiari sul fronte verso il Corso, portale di pietra col portone di legno in cima
   * ai gradini (posizione letta dalla foto, indicativa), muretto con la ringhiera e filare di alberi potati sul marciapiede.
   * Le finestre restano quelle generiche del muro: dal vero sono due piani alti, con le finestre centinate in basso.
   */
  scuolaBosco(top) {
    const C = (h) => new THREE.Color(h), chiaro = C('#efe6d6'), pietra = C('#b9ad98');
    const fronti = [[292.4, -133.4, 305.9, -128.3], [305.6, -127.3, 322.2, -120.8], [322.6, -121.4, 336, -116.2], [334.8, -113.5, 345.8, -109]];
    for (const [a, b, c, d] of fronti) {
      const w = this.wallNear([(a + c) / 2, (b + d) / 2], 1);
      if (!w) continue;
      const f = this.frame({ M: w.M, n: w.n }, this.near(w.M)), y = f.ground, H = (top ?? y + 11) - y;
      f.box(w.len, 0.9, 0.1, pietra, 0, y - 0.2, 0.05);                                 // zoccolo
      f.box(w.len, 0.5, 0.4, chiaro, 0, y + H - 0.8, 0.18);                             // cornicione
      for (const x of [-w.len / 2 + 0.3, w.len / 2 - 0.3]) f.box(0.6, H - 0.8, 0.14, chiaro, x, y, 0.07);   // lesene agli angoli dei corpi
    }
    // portale in cima ai gradini
    const wp = this.wallNear([340.3, -111.3], 1);
    if (wp) {
      const f = this.frame({ M: wp.M, n: wp.n }, this.near(wp.M)), y = f.ground;
      this.keepOut.push({ M: wp.M, n: wp.n, half: 2.2, top: y + 5 });
      f.box(3.4, 4.6, 0.16, pietra, 0, y, 0.08);
      f.box(2.3, 3.5, 0.08, C('#7d6345'), 0, y + 0.6, 0.18);
      f.box(3.8, 0.3, 0.45, pietra, 0, y + 4.6, 0.2);
      for (let k = 0; k < 3; k++) f.box(6.2 - k * 0.5, 0.2 + k * 0.2, 2.4 - k * 0.7, pietra, 0, y - 0.1, (2.4 - k * 0.7) / 2);
    }
    // muretto con la ringhiera e filare lungo il Corso (asse: OSM, tratto da 269.4,-120.4 a 389.4,-74.1), lasciando il varco dei gradini
    const R0 = [269.4, -120.4], u = [0.9333, 0.36], v = [0.36, -0.9333], at = (s, d) => [R0[0] + u[0] * s + v[0] * d, R0[1] + u[1] * s + v[1] * d];
    const iron = this.col.iron, muretto = C('#cdc3ae'), bark = C('#5d4632'), foglie = [C('#3f5a2c'), C('#4b6733')];
    const G = at(77, 7.5), tb = this.near(G);
    for (let s = 22; s < 82; s += 2) {
      const [e, n] = at(s, 7.5);
      if (Math.hypot(e - G[0], n - G[1]) < 3.4 || !this.free(e, n, 0.5)) continue;
      tb.addGeometry(new THREE.BoxGeometry(2.04, 1.0, 0.35).rotateY(Math.atan2(u[1], u[0])).translate(e, Terrain.heightAt(e, n) + 0.1, -n), muretto);
    }
    this.fence(tb, at(22, 7.5), at(73.4, 7.5), 1.9, iron, { rail: true, thin: true, step: 1.25 });
    // blocco 4.13: alberelli tondi su fusto sottile, radi (34 e 32 C.so V. Emanuele, ott 2025), non alberi alti
    for (let s = 20; s < 90; s += 11) {
      const [e, n] = at(s, 3.9), y = Terrain.heightAt(e, n), h = 2.5, r = Math.min(1.5, this.net.conformerClearance(e, n) - 0.2);
      if (!this.free(e, n, 0.8) || r < 0.9) continue;
      tb.addGeometry(new THREE.CylinderGeometry(0.08, 0.12, h, 5).translate(e, y + h / 2, -n), bark);
      tb.addGeometry(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.95, 1).translate(e, y + h + r * 0.55, -n), foglie[Math.round(s) % 2]);
    }
  },

  /**
   * SCUOLA: ingresso coi gradini, pensilina (o la tettoia curva) e pennoni con le bandiere, cortile col campo da gioco,
   * recinzione; dalla tabella SCUOLE (blocco N3) le scale antincendio e il tipo di recinzione. Le scuole al piano terra
   * di un palazzo (Street View) hanno solo l'etichetta.
   */
  school(b) {
    const sc = SCUOLE[b.name] ?? {};
    if (sc.palazzo || sc.rilevata) return;   // rilevata: ingresso e facciata vengono da prospetti.json (niente recinzione, sta sul filo della via)
    const ring = b.rings[0], front = this.frontEdge(ring, 6);
    if (!front) return;
    const tb = this.near(front.M), f = this.frame(front, tb), y = f.ground;
    const concrete = new THREE.Color('#d8d3c8'), green = new THREE.Color('#3e5c48'), white = new THREE.Color('#f2efe8');
    const flags = [['#2e8b4a', '#f4f1ea', '#c8363a'], ['#1d4f9c', '#1d4f9c', '#1d4f9c']];   // Italia, Europa
    const onWall = (x, z) => { const t = [-front.n[1], front.n[0]]; return [front.M[0] + t[0] * x + front.n[0] * z, front.M[1] + t[1] * x + front.n[1] * z]; };
    // ingresso vetrato e, dove c'è posto fuori dalla via, due gradini (blocco N3)
    const steps = front.clear > 1.6 && [-1.3, 1.3].every((x) => this.free(...onWall(x, 1.0), 0.3)) ? 0.34 : 0;
    f.box(1.9, 2.5, 0.08, new THREE.Color('#2f3438'), 0, y + steps, 0.05);
    for (const s of [-1, 1]) f.box(0.12, 2.6, 0.14, this.col.iron, s * 1.0, y + steps, 0.08);
    if (steps) for (let k = 0; k < 2; k++) f.box(2.8, 0.17 * (k + 1) + 0.3, 1.0 - k * 0.32, concrete, 0, y - 0.3, (1.0 - k * 0.32) / 2 + 0.02);
    for (const side of sc.scale ?? []) this._scalaAntincendio(f, side * (front.len / 2 - 2.6), y, b.top ?? y + 7.6, onWall);
    const pw = Math.min(5, front.len - 1);
    if (front.clear > 2.4 && [[-pw / 2, 1.7], [pw / 2, 1.7]].every(([x, z]) => this.free(...onWall(x, z), 0.3))) {
      if (sc.tettoia === 'curva') {                                                     // tettoia curva sull'ingresso (Valerio)
        const arc = new THREE.Shape();
        arc.absarc(0, 0, 1.9, 0.25, Math.PI - 0.25, false); arc.absarc(0, 0, 1.75, Math.PI - 0.25, 0.25, true);
        f.add(new THREE.ExtrudeGeometry(arc, { depth: 1.8, bevelEnabled: false, curveSegments: 8 }), new THREE.Color('#5d7d8c'), 0, y + 1.7 + steps, 0.0);
      } else f.box(pw, 0.22, 1.6, concrete, 0, y + 3 + steps, 0.8);                    // pensilina
      flags.forEach((cols, k) => {
        const x = (k ? 1 : -1) * Math.min(front.len / 2 - 0.6, 4.2), z = Math.min(2.2, front.clear - 0.9);
        if (!this.free(...onWall(x, z), 0.4) || !this.free(...onWall(x + 1.4, z), 0.4)) return;
        f.box(0.1, 7.5, 0.1, this.col.iron, x, y, z);
        cols.forEach((c, i) => f.box(0.42, 0.9, 0.03, new THREE.Color(c), x + 0.26 + i * 0.42, y + 6.4, z));
      });
    }
    // Cortile: un campo da 14 × 26 m sul lato più libero, altrimenti niente.
    const rect = Plane.orientedRect(ring), court = { w: 14, l: 26 };
    let best = null;
    for (const [du, dv, along] of [[0, 1, 1], [0, -1, 1], [1, 0, 0], [-1, 0, 0]]) {
      const off = du ? rect.hl + 4 + court.w / 2 : rect.hw + 4 + court.w / 2;
      const c = [rect.c[0] + (rect.u[0] * du + rect.v[0] * dv) * off, rect.c[1] + (rect.u[1] * du + rect.v[1] * dv) * off];
      const ax = along ? rect.u : rect.v, bx = along ? rect.v : rect.u;       // lato lungo del campo parallelo alla scuola
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, q]) => [c[0] + ax[0] * a * court.l / 2 + bx[0] * q * court.w / 2, c[1] + ax[1] * a * court.l / 2 + bx[1] * q * court.w / 2]);
      const probe = [...corners, c, ...corners.map((p) => [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2])];
      if (!probe.every(([e, n]) => this.free(e, n, 1.5))) continue;
      const hs = probe.map(([e, n]) => Terrain.heightAt(e, n)), drop = Math.max(...hs) - Math.min(...hs);
      if (drop < 1.6 && (!best || drop < best.drop)) best = { c, ax, bx, corners, drop, top: Math.max(...hs) };
    }
    let lot = ring;
    if (best) {
      const { c, ax, bx, top } = best, rot = Math.atan2(ax[1], ax[0]);
      const slab = (w, l, h, col, dx = 0, dy = 0, yy = top) => tb.addGeometry(new THREE.BoxGeometry(l, h, w).rotateY(rot)
        .translate(c[0] + ax[0] * dx + bx[0] * dy, yy + h / 2, -(c[1] + ax[1] * dx + bx[1] * dy)), col);
      slab(court.w, court.l, top - Terrain.heightAt(...c) + 0.35, new THREE.Color('#b85f45'), 0, 0, Terrain.heightAt(...c) - 0.2);   // campo in resina
      for (const q of [-1, 1]) slab(0.12, court.l - 1, 0.02, white, 0, q * (court.w / 2 - 0.6), top + 0.15);
      for (const q of [-1, 0, 1]) slab(court.w - 1.2, 0.12, 0.02, white, q * (court.l / 2 - 0.5), 0, top + 0.15);
      for (const q of [-1, 1]) {                                                       // canestri
        slab(0.12, 0.12, 3.2, this.col.iron, q * (court.l / 2 - 0.2), 0, top + 0.15);
        slab(1.6, 0.08, 1.0, white, q * (court.l / 2 - 0.5), 0, top + 2.8);
      }
      lot = [...ring, ...best.corners];
    }
    // Recinzione verde attorno a scuola e cortile, a 3 m, con il cancello davanti all'ingresso.
    const h = this.hull(lot), cx = h.reduce((a, p) => a + p[0], 0) / h.length, cn = h.reduce((a, p) => a + p[1], 0) / h.length;
    const out = h.map(([e, n]) => { const d = Math.hypot(e - cx, n - cn) || 1; return [e + ((e - cx) / d) * 3, n + ((n - cn) / d) * 3]; });
    const gate = [front.M[0] + front.n[0] * 3, front.M[1] + front.n[1] * 3];
    const R = sc.recinto, iron = this.col.iron;
    out.forEach((A, i) => {
      const B = out[(i + 1) % out.length];
      if (R === 'muro') {                                                                // muretto con la ringhiera (Montemurro, Ingannamorte)
        this.fence(tb, A, B, 1.1, new THREE.Color('#cfc6b4'), { gate });
        this.fence(tb, A, B, 2.0, iron, { gate, rail: true, thin: true, step: 1.25 });
      } else if (R === 'sbarre') this.fence(tb, A, B, 2.3, new THREE.Color('#8e9195'), { gate });   // cancellata alta (Liceo Tarantino)
      else this.fence(tb, A, B, R === 'azzurro' ? 1.5 : 1.7, R === 'azzurro' ? new THREE.Color('#86b4d2') : green, { gate });
    });
  },

  /** Scala antincendio di acciaio a zig-zag sulla fronte di una scuola: rampe tra i piani, pianerottoli, ringhiera e montanti. */
  _scalaAntincendio(f, x0, y, top, onWall) {
    if (![-1.8, 0, 1.8].every((dx) => this.free(...onWall(x0 + dx, 1.4), 0.3))) return;
    const steel = new THREE.Color('#9aa0a4'), H = 3.4, floors = Math.max(1, Math.floor((top - y - 1) / H));
    for (const dx of [-1.8, 1.8]) for (const z of [0.25, 1.35]) f.box(0.1, floors * H + 1.1, 0.1, steel, x0 + dx, y, z);   // montanti
    for (let k = 1; k <= floors; k++) {
      const yl = y + k * H, dir = k % 2 ? 1 : -1;
      f.box(3.8, 0.1, 1.2, steel, x0, yl, 0.8);                                         // pianerottolo
      f.box(3.8, 0.05, 0.05, steel, x0, yl + 1.05, 1.4);                                // ringhiera
      const L = Math.hypot(3.2, H), ang = Math.atan2(H, 3.2) * dir;
      f.box(L, 0.08, 1.0, steel, x0, yl - H / 2 - 0.04, 0.8, ang);                    // rampa
      f.box(L, 0.05, 0.05, steel, x0, yl - H / 2 + 0.95, 1.35, ang);                  // corrimano
    }
  },
};

export { SCUOLE, metodiScuole };
