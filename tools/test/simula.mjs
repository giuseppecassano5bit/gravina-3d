/**
 * Prova di robustezza: un'ora di guida simulata con scelte casuali agli incroci.
 * Fallisce se il mezzo si blocca, se la rete ha vicoli ciechi, se qualche
 * edificio (del centro storico o della città, con una griglia spaziale)
 * invade una carreggiata, anche decorativa (le case non devono stare sulla strada)
 * se un dettaglio 3D (portali, campanile, scalinate, lanterne…) sta sulla
 * carreggiata all'altezza del mezzo, o se ci sono errori.
 */
import { open, report } from './common.mjs';

// Fase 4, blocco 4: questa prova rilegge le geometrie dei riquadri e delle celle, che il diorama libera dopo l'invio alla
// scheda video: con `&copie` le tiene.
process.env.GRAVINA_PARAMETRI = `${process.env.GRAVINA_PARAMETRI ?? ''}&copie`;
const { browser, page, logs } = await open();
const r = await page.evaluate(() => {
  const g = window.gravina;
  g.buildAll();                                        // tutti i riquadri della città, subito
  // Bordi e mezzeria di ogni via (anche decorativa), ogni 2 m: nessuna sagoma di edificio deve
  // contenerli. Edifici del centro storico e della città, in una griglia di celle da 20 m.
  const polys = [
    ...g.GEO.buildings.map(([, , , rings]) => rings.map((r) => g.DATA.pairs(r))),
    ...g.DATA.city().map((b) => b.rings),
  ].map((rings) => ({ rings, bb: g.Plane.bbox(rings[0]) }));
  const CB = 20, cells = new Map();
  polys.forEach((p, j) => {
    for (let a = Math.floor(p.bb[0] / CB); a <= Math.floor(p.bb[1] / CB); a++) {
      for (let b = Math.floor(p.bb[2] / CB); b <= Math.floor(p.bb[3] / CB); b++) (cells.get(a * 4099 + b) ?? cells.set(a * 4099 + b, []).get(a * 4099 + b)).push(j);
    }
  });
  const inside = (e, n) => (cells.get(Math.floor(e / CB) * 4099 + Math.floor(n / CB)) ?? []).some((j) => {
    const { rings, bb } = polys[j];
    return e > bb[0] && e < bb[1] && n > bb[2] && n < bb[3] && g.Plane.contains(rings[0], e, n) && !rings.slice(1).some((h) => g.Plane.contains(h, e, n));
  });
  let invasioni = 0;
  const esempi = [];
  for (const edge of [...g.network.edges, ...g.network.deco]) {
    const S = edge.samples, half = edge.width / 2 - 0.05;
    for (let i = 1; i < edge.count; i += 2) {
      let te = S[i * 3 + 3] - S[i * 3 - 3], tn = -(S[i * 3 + 5] - S[i * 3 - 1]);
      const l = Math.hypot(te, tn) || 1;
      te /= l; tn /= l;
      for (const k of [-half, 0, half]) {
        const e = S[i * 3] - tn * k, n = -S[i * 3 + 2] + te * k;
        if (inside(e, n)) { invasioni++; if (esempi.length < 5) esempi.push(`${edge.name} (${edge.id}) ${e.toFixed(0)} ${n.toFixed(0)}`); }
      }
    }
  }
  // Dettagli 3D (portali, campanile, scalinate, lanterne, archi…): nessun vertice nello spazio
  // del mezzo, cioè sopra la carreggiata tra 0,3 e 3,2 m d'altezza.
  const C = 4, grid = new Map();
  for (const edge of g.network.edges) {
    if (edge.bridge) continue;
    const S = edge.samples;
    for (let i = 0; i <= edge.count; i++) {
      const e = S[i * 3], n = -S[i * 3 + 2], k = Math.floor(e / C) * 10007 + Math.floor(n / C);
      (grid.get(k) ?? grid.set(k, []).get(k)).push([e, n, S[i * 3 + 1], edge.width / 2 - 0.2]);
    }
  }
  const onRoad = (e, n, y, mezza = Infinity, luce = 3.2) => {
    const ci = Math.floor(e / C), cj = Math.floor(n / C);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const [se, sn, sy, h] of grid.get(i * 10007 + j) ?? []) if (y > sy + 0.3 && y < sy + luce && Math.hypot(se - e, sn - n) < Math.min(h, mezza)) return true;
    }
    return false;
  };
  // Terreno, vie e alberi (anche del centro storico) sono nei riquadri: lì valgono gli intervalli t.ranges.
  // (dal blocco 4.4 anche il ponte: muretti e pilastrini delle testate non devono stare sulle vie che ci arrivano)
  const skip = new Set(['panda-4x4', 'audi-rs6', 'lamborghini-huracan', 'trattore-john-deere', 'fiat-panda', 'audi-rsq8', 'ferrari-monza', 'john-deere-8r']);
  const esclusa = (o) => { for (let x = o; x; x = x.parent) if (skip.has(x.name) || x.userData?.vehicle) return true; return false; };
  const dettagli = {};
  const v = new g.THREE.Vector3(), m = new g.THREE.Matrix4();
  g.Istanze?.tutte();                // fase 4, blocco 7: tutte le istanze (alberi, ulivi, balconi delle villette), non solo quelle in vista
  g.scene.updateMatrixWorld(true);
  // Nei riquadri si controllano solo edifici (con finestre, torrini e cisterne) e alberi: terreno, vie
  // e binari sono superfici.
  const tiles = new Map(g.Tiles.list.map((t) => [t.mesh, t.ranges]));
  // (di tutti e due i livelli di dettaglio: t.ranges.controllo)
  // Ponti ferroviari (bosco-reale): i binari sono superfici, ma sulla mezzeria (1,6 m per parte) il mezzo deve avere 3 m di luce.
  const suiBinari = (o, i) => { const r = tiles.get(o)?.binari, t = Math.floor(i / 3); return !!r && t >= r[0] && t < r[1]; };
  const checked = (o, i) => { const r = tiles.get(o); if (!r) return true; const t = Math.floor(i / 3); return r.controllo.some(([a, b]) => t >= a && t < b); };
  g.scene.traverse((o) => {
    if (!o.isMesh || esclusa(o)) return;
    const P = o.geometry.attributes.position, count = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < count; k++) {
      if (o.isInstancedMesh) { o.getMatrixAt(k, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        const ferro = suiBinari(o, i);
        if (!ferro && !checked(o, i)) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        if (ferro ? onRoad(v.x, -v.z, v.y, 1.6, 3) : onRoad(v.x, -v.z, v.y)) {
          const key = `${o.name || o.parent?.name || '?'} vicino a ${Math.round(v.x / 5) * 5} ${Math.round(-v.z / 5) * 5}`;
          dettagli[key] = (dettagli[key] ?? 0) + 1;
        }
      }
    }
  });
  // Blocco M3: il giro della mongolfiera campionato ogni 5 m: quota minima sopra tetti, monumenti e terreno
  // (fuori dal decollo e dall'atterraggio), dentro la zolla della città, niente NaN, fuori dal bosco
  // (forestAmount 0); la cesta a terra a Botromagno non sta sulla carreggiata (nessuna via entro 3,2 m).
  const V = g.Volo, B = g.CONFIG.balloon, [z0e, z1e, z0n, z1n] = g.GEO.meta.zolle[0], p = new g.THREE.Vector3();
  const giro = { metri: Math.round(V.L), minuti: +(V.L / B.speed / 60).toFixed(1), sottoQuota: 0, fuoriZolla: 0, nan: 0, bosco: 0, quotaMin: Infinity, quotaMax: 0, margineMin: Infinity };
  for (let s = 0; s <= V.L; s += 5) {
    V.at(s, p);
    const e = p.x, n = -p.z, k = Math.round(s / V.step);
    if (![e, n, p.y].every(Number.isFinite)) { giro.nan++; continue; }
    if (e < z0e || e > z1e || n < z0n || n > z1n) giro.fuoriZolla++;
    if (g.forestAmount(e, n) > 0) giro.bosco++;
    if (s > B.free[0] && s < V.L - B.free[1]) {
      const q = p.y - g.Terrain.heightAt(e, n), margin = p.y - (V.need[k] - B.clearance);
      giro.quotaMin = Math.min(giro.quotaMin, Math.round(q)); giro.quotaMax = Math.max(giro.quotaMax, Math.round(q));
      giro.margineMin = Math.min(giro.margineMin, +margin.toFixed(1));
      if (margin < B.clearance - 0.5) giro.sottoQuota++;
    }
  }
  V.at(0, p);
  const cesta = g.network.closestSample(p.x, -p.z, () => false);
  giro.cestaDallaVia = +(cesta.d - cesta.edge.width / 2).toFixed(1);
  return { problemi: g.problems, monumenti: g.landmarks.length, casesullastrada: invasioni, esempi, dettaglisullastrada: dettagli, giro, simulazione: g.driver.simulate(3600, { step: 1 / 20 }) };
});
// Streaming dei riquadri attivo (zolle-streaming): venti minuti di guida vera con scarico immediato, il caso più severo. Il
// controllo qui sopra ha bisogno di tutta la mappa montata; qui nessun riquadro inquadrato vicino deve mancare, la console
// deve restare pulita e la memoria della scheda limitata.
r.streaming = await page.evaluate(() => {
  const g = window.gravina, T = g.Tiles;
  T.scarico = true;
  g.CONFIG.city.stream.attesa = 0;
  let scaricati = 0, mancanti = 0, maxVivi = 0;
  const scarica = T.scarica.bind(T);
  T.scarica = (t) => { const ok = scarica(t); if (ok) scaricati++; return ok; };
  const F = new g.THREE.Frustum(), M = new g.THREE.Matrix4();
  g.useVehicle('car');
  g.driver.start();
  g.rig.snap(g.driver);
  for (let s = 0; s < 1200; s++) {
    g.advance(1);
    const c = g.camera;
    c.updateMatrixWorld();
    F.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    let vivi = 0;
    for (const t of T.list) {
      if (t.mesh) { vivi++; continue; }
      if (F.intersectsBox(t.box) || Math.hypot(Math.max(t.e0 - c.position.x, 0, c.position.x - t.e1), Math.max(t.n0 + c.position.z, 0, -c.position.z - t.n1)) < g.CONFIG.city.stream.carica) mancanti++;
    }
    maxVivi = Math.max(maxVivi, vivi);
  }
  return { scaricati, mancanti, maxVivi, riquadri: T.list.length };
});
console.log(JSON.stringify(r, null, 2));
const G = r.giro;
const ok = report(logs) && r.problemi.length === 0 && r.casesullastrada === 0 && Object.keys(r.dettaglisullastrada).length === 0
  && r.streaming.mancanti === 0 && r.streaming.scaricati > 0 && G.sottoQuota === 0 && G.fuoriZolla === 0 && G.nan === 0 && G.bosco === 0 && G.cestaDallaVia > 3.2;
await browser.close();
process.exit(ok ? 0 : 1);
