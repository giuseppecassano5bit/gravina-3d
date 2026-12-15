/**
 * Le viste delle misure (piano della fase 3.4, sezione 3), comuni a prestazioni.mjs e fonti.mjs (fase 4, blocco 1).
 * Vedi la testa di prestazioni.mjs per cosa inquadra ognuna.
 */
export const VIEWS = {
  // Blocco E: acceleratore (Shift, solo su PC) subito dopo «Parti», mentre la città si costruisce, e dopo un teletrasporto.
  accelerata: { boost: true },
  partenza: null,
  centro: { at: [40, -12], heading: [1, 0] },
  scacchi: { at: [415, 0], heading: [1, 0] },
  pausa: { at: [415, 0], heading: [1, 0], pause: true },
  panoramica: { camera: [950, -750, 320], look: [350, 150, 0] },
  alta: { camera: [-60, -120, 120], look: [400, 300, 0], above: true },   // quota sopra il suolo
  teletrasporto: { goTo: 'stadio', boost: true },
  // Blocco L: a piedi sui sentieri dell'area Quercus, nel bosco fitto (la vista più pesante del bosco).
  'bosco a piedi': { foot: true },
  // Blocco N4: camera di guida sullo sterrato del Casino di Meninni, verso il rudere, i pini, il muro di cinta e i corvi.
  meninni: { at: [1437, -468], heading: [1, 0.1] },
  // Blocco N4b: camera di guida su Via Ungaretti verso Piazza Digiesi, tra le villette (balconi, giardinetti, piazzette).
  villette: { at: [688, -458], heading: [-0.35, 1] },
  // Blocco N5: camera di guida su Via Madonna della Stella verso la goccia, con la vigna, la gola e la passerella di Capotenda.
  capotenda: { at: [-705, 830], heading: [-0.69, 0.73] },
  // Blocco N5b: camera di guida sulla SP201 verso Sportland (campi, reti, torri faro, uliveto di Meninni est) e su Contrada
  // Salsa tra gli uliveti 3 e 4 (i più grandi), col Casino Scacchi e i terrazzamenti sullo sfondo.
  sportland: { at: [1546, -655], heading: [0.62, -0.78] },
  salsa: { at: [960, -865], heading: [0.81, -0.59] },
  // Blocco M3: la mongolfiera nel punto più pesante del giro (2 250 m, sopra il ciglio ovest verso la città),
  // vista esterna (cercato ogni 150 m con quattro angoli della camera). Da qui in poi si è in volo: le viste di guida vanno prima.
  mongolfiera: { balloon: 2250, spin: 4.71 },
  // Fase 4, blocco 8: il V-22 in volo libero, con la sua camera d'inseguimento (quasi orizzontale, guarda lontano).
  // `osprey`: [est, nord, quota sopra il suolo], `yaw` del velivolo. «osprey-alto»: 300 m sopra il bordo sud-ovest del centro
  // storico, verso la città; «osprey-fuori»: 250 m sopra la campagna a ovest, fuori dalle zolle, verso est (tutta la città).
  'osprey-alto': { osprey: [-250, -250, 300], yaw: 2.27 },
  'osprey-fuori': { osprey: [-1300, 400, 250], yaw: Math.PI / 2 },
  // Canyon a sud e cimitero: 88 m sopra la sponda ovest a sud di San Michele, verso sud: canyon, Tufara, cimitero, cave, Parco di
  // Bruno; poi la camera di guida su Viale Cimitero, lungo il muro di cinta verso il canyon. Stanno in coda (`dopo`): passare di qui
  // costruisce riquadri in più e porta la memoria JS da 93 a 98–100 MB sullo stesso codice; prestazioni.mjs la legge prima e dopo.
  'volo-sud': { osprey: [-215, -215, 88], yaw: -0.15, dopo: true },
  'viale-cimitero': { mezzo: 'car', at: [60, -636], heading: [-0.7, 0.75], dopo: true },
  // Bosco dall'alto (bosco-reale): 120 m sopra la strada compressa verso sud, tutte e due le zone a scala reale in vista, e la zona
  // del vivaio da nord-est. In coda come le due qui sopra.
  'bosco-alto': { osprey: [150, -1250, 120], yaw: 0, dopo: true },
  'vivaio-alto': { mezzo: 'car', camera: [-100, -1900, 90], look: [-350, -2150, 0], above: true, dopo: true },
  // Area Quercus e masseria da vicino (bosco-reale, passo 5)
  quercus: { mezzo: 'car', camera: [165, -1660, 45], look: [115, -1775, 0], above: true, dopo: true },
  masseria: { mezzo: 'car', camera: [300, -1520, 55], look: [370, -1595, 0], above: true, dopo: true },
};

/** Porta il diorama nella vista `v` (una voce di VIEWS, null per la partenza): mezzo, camera, pausa. */
export async function mettiVista(page, v) {
await page.evaluate(async (v) => {
    const g = window.gravina;
    g.driver.boosting = false;
    if (v?.goTo) { g.pause(); await new Promise((r) => setTimeout(r, 400)); await g.goTo(v.goTo); g.rig.mode = 'drive'; }
    if (g.phase === 'pause') g.resume();
    if (!v) return;
    if (v.boost) { g.driver.boosting = true; g.rig.follow?.(); return; }
    if (v.mezzo && g.mode !== v.mezzo) { g.useVehicle(v.mezzo); g.rig.mode = 'drive'; }
    if (v.osprey) {
      const [e, n, q] = v.osprey, h = g.heli;
      if (g.mode !== 'osprey') g.useVehicle('osprey');
      h.position.set(e, g.Terrain.heightAt(e, n) + q, -n);
      h.yaw = v.yaw; h.speed = 0; h.vy = 0; h.grounded = false;
      g.rig.heli(); g.rig.pending = true; g.advance(3);
      return;
    }
    if (v.balloon) { g.useVehicle('balloon'); g.flight.place(v.balloon, true); g.rig.balloon(); g.rig.spin = v.spin; g.rig.pending = true; g.advance(0.5); return; }
    if (v.foot) {
      // solo i sentieri del bosco (bosco-reale): da quando ce ne sono anche in città il primo della rete era quello di Capotenda
      const nelBosco = (x) => g.DATA.tipoZolla(x.e, x.n) === 'bosco';
      const d = g.driver, walks = g.network.edges.filter((e) => e.walk && e.dirt && nelBosco(e.a) && nelBosco(e.b));
      const node = walks.flatMap((w) => [w.a, w.b]).find((x) => x.edges.some((e) => !e.walk && !e.turn));
      const car = node.edges.find((e) => !e.walk && !e.turn), dir = car.b === node ? 1 : -1;
      d.place(car, dir, Math.max(0, car.length - 30)); d.start(); g.rig.mode = 'drive'; g.rig.snap(d);
      for (let t = 0; t < 30 && !d.onFoot; t += 0.2) {
        const k = d.decision?.options.findIndex((o) => o.edge.walk) ?? -1;
        if (k >= 0 && d.decision.selected !== k) d.choose(k);
        g.advance(0.2);
      }
      g.advance(8);
      g.rig.snap(d);
      return;
    }
    if (v.at) { g.placeAt(v.at[0], v.at[1], v.heading); g.driver.start(); g.rig.snap(g.driver); g.advance(1.5); }
    if (v.pause) g.pause();
    if (v.camera) {
      g.rig.mode = 'free';
      const y = v.camera[2] + (v.above ? g.Terrain.heightAt(v.camera[0], v.camera[1]) : 0);
      const ly = v.look[2] + (v.above ? g.Terrain.heightAt(v.look[0], v.look[1]) : 0);
      g.camera.position.set(v.camera[0], y, -v.camera[1]);
      g.camera.lookAt(v.look[0], ly, -v.look[1]);
    }
  }, v);
}
