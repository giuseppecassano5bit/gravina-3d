// Sezione 13 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 6).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Emitter, Plane, clamp, damp, lerp, nextFrame, smoothstep } from './util.js';
import { CITY_LANDMARKS, DATA, Dati, GEO, LANDMARKS, START } from './dati.js';
import { Alveo } from './alveo.js';
import { Campi } from './campi.js';
import { Cave } from './cave.js';
import { GOLA, Gola, Guida, Ravine, Relief, RoadConformer, ScalinataMarconi, SpondaOvest, Terrain, districtAt } from './terreno.js';
import { Raddrizza, Sottopassi, TrackNetwork } from './rete.js';
import { World } from './mondo.js';
import { Balconi, Buildings } from './edifici.js';
import { Scenery } from './paesaggio.js';
import { Botromagno, MeshFit, PAVING, ROUGH, SURF, Stadio, TileBuilder, Tiles } from './riquadri.js';
import { Cascata, SAN_MICHELE } from './details/san-michele.js';
import { Corvi, Meninni } from './details/meninni.js';
import { Capotenda } from './details/capotenda.js';
import { Scacchi } from './details/casino-scacchi.js';
import { Sportland } from './details/sportland.js';
import { Villette } from './details/villette.js';
import { Details } from './details/index.js';
import { FACCIATE } from './details/chiese.js';
import { SCUOLE } from './details/scuole.js';
import { Landmark } from './landmark.js';
import { Forest, forestAmount } from './bosco.js';
import { Querceto } from './querceto.js';
import { VEHICLES, VehicleFactory } from './mezzi/mezzi.js';
import { Soste, Walker } from './mezzi/pedone.js';
import { Driver } from './mezzi/conducente.js';
import { Flight, Volo } from './mezzi/volo.js';
import { OspreyFlight } from './mezzi/volo-osprey.js';
import { CameraRig, Passeggiata } from './camera.js';
import { MiniMap } from './ui/minimappa.js';
import { PauseMap } from './ui/mappa.js';
import { UI } from './ui/interfaccia.js';
import { Radio } from './audio/radio.js';
import { ForestSound } from './audio/bosco.js';
import { Burner, OspreyAudio } from './audio/bruciatore.js';
import { Passi } from './audio/passi.js';
import { EngineAudio } from './audio/motori.js';
import { Quality, createScene, updateSunShadow } from './scena.js';
import { initMateria } from './materia.js';
import { Fonti } from './fonti.js';
import { Celle } from './celle.js';
import { Istanze } from './istanze.js';
import './mezzi/mongolfiera.js';
import './mezzi/osprey.js';
import './details/tutti.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 13. AVVIO E CICLO PRINCIPALE
 *     Fasi: menu (scelta del mezzo, fermo vicino al ponte) → guida ⇄ pausa
 *     (cambio mezzo, mappa e teletrasporto).
 * ═══════════════════════════════════════════════════════════════════════ */
const STORE_KEY = 'gravina3d.mezzo';   // ultimo mezzo scelto (solo in questo browser)

async function main() {
  if (location.protocol === 'file:') return;   // refactor v2: da file:// niente moduli né dati; il messaggio lo scrive lo script classico
  performance.mark('gravina:inizio');   // segni di tempo letti da tools/test/prestazioni.mjs
  await Dati.carica();                  // refactor v2 (passo 3): dati/*.json → GEO, CTR_ALTEZZE, CTR_UNITA, EARTH_TETTI, CTR_ZONE
  const ui = new UI();
  await nextFrame();   // lascia comparire il messaggio di caricamento

  // Renderer: su telefoni e tablet niente MSAA con schermi densi e ombre più leggere.
  const mobile = ui.isTouch;
  const renderer = new THREE.WebGLRenderer({ antialias: !(mobile && devicePixelRatio > 1.5), powerPreference: 'high-performance' });
  const quality = new Quality(renderer, mobile);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.getElementById('app').append(renderer.domElement);
  // Fase 4, blocco 4: le geometrie di riquadri e celle non tengono una copia in memoria dopo l'invio alla scheda
  // (rilasciaCopie in riquadri.js): se il contesto WebGL si perde (succede sui telefoni) non si possono rimandare. Lo si
  // dice e la pagina si ricarica pulita, appena il contesto torna o comunque dopo 4 s.
  let ricarica = null;
  renderer.domElement.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();                 // permette al browser di restituire il contesto
    ui.showToast(ui.lang === 'en' ? 'The graphics card was reset: reloading the diorama…' : 'La scheda grafica si è azzerata: ricarico il diorama…');
    ricarica ??= setTimeout(() => location.reload(), 4000);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => setTimeout(() => location.reload(), 1200));

  const { scene, sun } = createScene(renderer, { shadowSize: mobile ? 1024 : 2048 });
  initMateria(mobile);                   // fase 3, blocco D: l'atlante delle superfici
  VehicleFactory.setEnv(renderer);       // blocco M3: riflessi del tramonto solo sui mezzi
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.5, CONFIG.city.far);

  // Dati reali → canyon → rete stradale → terreno adattato alle strade (e ai binari)
  ui.setStatus('Vie e incroci reali…');
  await nextFrame();
  Relief.init();
  Cave.init();                           // le pareti delle cave di tufo: prima di leggere le quote
  Campi.init();                          // i campi della CTR a nord-ovest: prima dello shader della città (Tiles.init)
  Guida.init();
  Meninni.init();                        // blocco N4: il Casino di Meninni modella il terreno attorno (Terrain.sampleReal)
  Scacchi.init();                        // blocco N5b: Casino Scacchi e Sportland
  Sportland.init();
  Villette.init();                       // blocco N4b: le piazzette delle villette (niente alberelli generici lì)
  Ravine.init();
  Gola.init();                           // blocco N5: la gola di Capotenda non scava sotto i sentieri
  const network = new TrackNetwork();
  const problems = network.validate();
  problems.forEach((p) => console.warn('[Rete stradale]', p));
  // Fase 4, blocco 1: con ?debug&fonti ogni triangolo dei riquadri ricorda il metodo che l'ha disegnato (tools/test/fonti.mjs)
  if (CONFIG.debug && new URLSearchParams(location.search).has('fonti')) {
    Fonti.attiva({ Tiles, World, Buildings, Details, Scenery, Sottopassi, ScalinataMarconi, Meninni, Scacchi, Sportland, Villette, Capotenda });
  }
  Tiles.init(network, { light: mobile });
  Celle.init({ light: mobile });
  Istanze.init({ light: mobile });          // fase 4, blocco 7: balconi delle villette, alberi e ulivi dei riquadri
  Terrain.conformer = new RoadConformer(World.conformerFeatures(network));
  network.conformerClearance = (e, n) => Terrain.conformer.clearance(e, n);
  MeshFit.fit(network);                  // blocco M1: la maglia larga non copre le vie né le lascia sospese
  Alveo.init((e, n) => MeshFit.quota(e, n), (e, n) => Terrain.sample(e, n).y + 0.35);   // il torrente fra le sponde CTR, ritagliato nella maglia definitiva
  MeshFit.pulisci();
  Tiles.placeBuildings();

  // Aree reali (piazze pedonali, giardini) per colorare il suolo
  const areas = GEO.areas.map(([kind, flat]) => {
    const pts = DATA.pairs(flat);
    // blocco N2: meadow è la macchia del Fondovico (OSM w385177569)
    return { kind: kind === 'park' || kind === 'grass' || kind === 'garden' ? 'green' : kind === 'meadow' ? 'meadow' : 'paved', pts, bb: Plane.bbox(pts) };
  });
  // zona-villa: l'isola di Piazza Pellicciari (OSM w468505107, leisure=park) è pavimentata, senza prato (Earth 3D giu 2024; SV 33 P.za Pellicciari, mag 2025)
  areas.forEach((a) => { if (a.kind === 'green' && Plane.contains(a.pts, 139.2, -131.2)) a.kind = 'paved'; });
  // Blocco M2: la Pineta Parco Robinson (OSM w473031981) sta nel terreno disegnato a mano: prato e pini da qui
  if (GEO.m2?.robinson?.length) { const pts = DATA.pairs(GEO.m2.robinson); areas.push({ kind: 'green', pine: true, pts, bb: Plane.bbox(pts) }); }
  // 15/12/2026: la piazzetta semicircolare del Parco Robinson (il «marciapiede» della CTR), lastricata, prima del prato
  if (GEO.canyon_nord?.parco) { const pts = DATA.pairs(GEO.canyon_nord.parco.piazzetta); areas.unshift({ kind: 'paved', pts, bb: Plane.bbox(pts) }); }

  // Mondo: prima il centro storico, la città arriva dopo (riquadri in sottofondo)
  ui.setStatus('Terreno, case e monumenti…');
  await nextFrame();
  scene.add(Tiles.group, Celle.group, Istanze.group, World.buildPlinth(), World.buildRiver(), World.buildBridge(network), World.buildWalls());
  const { tops } = Buildings.build(LANDMARKS.filter((lm) => lm.rock && lm.at).map((lm) => lm.at));
  scene.add(Buildings.arches(network));
  // Blocco N2: la rupe del portico di San Michele delle Grotte conta come un tetto (camera, alberi)
  Buildings.roofs.push(...SAN_MICHELE.roofs(Terrain.heightAt(...SAN_MICHELE.at(0, 1.5))));
  Buildings.roofs.push(...(SpondaOvest.roofs ?? []));   // blocco 4.6: i blocchi di roccia della tagliata contano come tetti (camera)

  // Griglia dei tetti (celle da 10 m): dice se un punto è occupato da un edificio
  // e a che quota arriva il tetto. La usano alberi, vetrina e camera nei vicoli.
  const occupancy = new Map();
  const segnaTetto = (roof) => {
    const bb = Plane.bbox(roof.pts);
    for (let i = Math.floor(bb[0] / 10); i <= Math.floor(bb[1] / 10); i++) {
      for (let j = Math.floor(bb[2] / 10); j <= Math.floor(bb[3] / 10); j++) {
        const k = i * 1000 + j;
        (occupancy.get(k) ?? occupancy.set(k, []).get(k)).push(roof);
      }
    }
  };
  for (const roof of [...Buildings.roofs, ...Tiles.roofs]) segnaTetto(roof);
  /** Quota del tetto nel punto (e, n), −Infinity se lì non c'è un edificio. */
  Buildings.roofAt = (e, n) => {
    let top = -Infinity;
    for (const r of occupancy.get(Math.floor(e / 10) * 1000 + Math.floor(n / 10)) ?? []) if (r.top > top && Plane.contains(r.pts, e, n)) top = r.top;
    return top;
  };
  Buildings.occupied = (e, n) => Buildings.roofAt(e, n) > -Infinity;
  /** Quota della cima dei muri (senza falde né margini) nel punto: per le finestre coperte dalla casa accanto. */
  Buildings.wallAt = (e, n) => {
    let top = -Infinity;
    for (const r of occupancy.get(Math.floor(e / 10) * 1000 + Math.floor(n / 10)) ?? []) if (r.wall > top && Plane.contains(r.pts, e, n)) top = r.wall;
    return top;
  };
  // Riquadri del centro storico (maglia da 5 m): prima il terreno, con i punti per grotte e
  // abitazioni rupestri; vie, case, finestre e alberi del centro storico entrano negli strati
  // dei riquadri, che si chiudono dopo i dettagli dei monumenti.
  const fineTiles = Tiles.list.filter((t) => t.fine);
  const caveSpots = [], dwellSpots = [];
  for (const t of fineTiles) {
    const spots = Tiles._begin(t, areas);
    caveSpots.push(...spots.caveSpots);
    dwellSpots.push(...spots.dwellSpots);
  }
  World.buildRoads(network);
  const roadWalls = World.roadWalls(network);             // blocco N1: muretti e ringhiere dove la via si stacca dal terreno
  scene.add(Scenery.caves(caveSpots), Scenery.dwellings(dwellSpots, network));
  Scenery.trees(network, areas);

  // Monumenti: posizione dai dati, quota dell'etichetta sopra il tetto
  const landmarks = [...LANDMARKS, ...CITY_LANDMARKS].map((lm) => {
    const at = lm.at ?? DATA.locate(lm.ref);
    if (!at) { console.warn('[Monumenti] non trovato nei dati:', lm.ref); return null; }
    const city = DATA.city().find((b) => b.name === lm.ref);
    const top = lm.ref && (tops.get(lm.ref) ?? (city && { top: city.top }));
    const labelY = (top ? top.top : Terrain.heightAt(at[0], at[1])) + (lm.id === 'duomo' ? 16 : 5);
    return { ...lm, at, labelY };
  }).filter(Boolean);
  LANDMARKS.splice(0, LANDMARKS.length, ...landmarks);
  network.attachLandmarks(landmarks.filter((lm) => lm.card !== false || lm.ref));
  network.markVistas();
  scene.add(Details.build(network, landmarks, tops));
  scene.add(Cascata.build());              // blocco N2: il filo d'acqua sotto il ponticello di San Michele
  const corvi = Corvi.build();             // blocco N4: i corvi sopra il Casino di Meninni (una draw call, solo vicino)
  if (corvi) scene.add(corvi);
  Querceto.init(mobile);                     // gli alberi di Difesa Grande fuori dai sentieri
  Forest.init(network, mobile);              // bosco fitto: le istanze le fa ogni riquadro
  Buildings.placeWindows();
  scene.add(Balconi.build(mobile));          // blocco N1: balconi, ringhiere e vasi (solo vicino alla camera)
  Buildings.liberaElenchi();
  for (const t of fineTiles) Tiles._finish(t);

  // Mezzo, conducente, camera, mappe
  const events = new Emitter();
  const driver = new Driver(network, events);
  Volo.init(landmarks);                  // blocco M3: il giro della mongolfiera, con le quote sopra tetti e monumenti
  const flight = new Flight(events);
  flight.place(0, false);
  const heli = new OspreyFlight(events);
  heli.place(-680, 720, 52);
  const rig = new CameraRig(camera);
  const walk = new Passeggiata(network);
  const minimap = new MiniMap(document.getElementById('minimap'), network);
  const pauseMap = new PauseMap(ui.el.bigmap, minimap, landmarks);
  // Zolle a richiesta: gli edifici arrivati entrano nei riquadri, nella griglia dei tetti e nelle mappe
  Dati.quandoArriva = (zolla, edifici) => {
    Tiles.placeBuildings(edifici).forEach(segnaTetto);
    minimap.layers.aggiungi(edifici);
    minimap.center = null;
  };

  scene.add(Walker.mesh);
  Soste.setup(network, landmarks);

  // Blocco N8: itinerario delle 14 tappe del giro guidato dei monumenti
  const TOUR_IDS = [
    'ponte', 'bastione', 'sanmichele', 'sotterranea', 'duomo', 'purgatorio',
    'orsini', 'mastrogiacomo', 'caduti', 'centrone', 'santalucia', 'hortus',
    'botromagno', 'stella'
  ];
  const TOUR_STOPS = TOUR_IDS.map((id) => landmarks.find((l) => l.id === id)).filter(Boolean);

  let sitTimer = 0, sitBlend = 0;
  events
    .on('sit', (d) => {
      sitTimer = 0;
      const isStand = d.sitting?.action === 'stand' || d.sitting?.lm === 'hortus';
      if (ui.el.btnBenchLabel) ui.el.btnBenchLabel.textContent = isStand ? 'Riprendi il percorso' : 'Esci dalla piazzetta · torna al mezzo';
      const lm = landmarks.find((l) => l.id === d.sitting.lm);
      if (lm) {
        shown.set(lm.id, elapsed);
        ui.el.card?.classList.add('card--bench');
        ui.showCard(lm);
        ui.cardTimer = 14;
      }
    })
    .on('stand', () => {
      ui.el.btnBench.hidden = true;
      ui.el.card?.classList.remove('card--bench');
    })
    .on('tour:start', ({ stop, index }) => {
      ui.showTourHud(`Tappa ${index + 1}/${TOUR_STOPS.length}: ${stop.name}`);
    })
    .on('tour:update', ({ stop, index }) => {
      ui.showTourHud(`Tappa ${index + 1}/${TOUR_STOPS.length}: ${stop.name}`);
    })
    .on('tour:arrive', ({ stop, index }) => {
      ui.showTourHud(`Tappa ${index + 1}/${TOUR_STOPS.length}: ${stop.name} · Sosta`);
      if (stop.card !== false) {
        shown.set(stop.id, elapsed);
        ui.showCard(stop);
        ui.cardTimer = 8;
      }
    })
    .on('tour:stop', () => {
      ui.hideTourHud();
    })
    .on('edge', (d) => ui.showEdge(d))
    .on('foot', (d) => ui.showEdge(d))
    .on('decision:open', (d) => ui.openDecision(d, (i) => d.choose(i)))
    .on('decision:change', (d) => ui.updateDecision(d))
    .on('decision:close', () => ui.closeDecision());

  /** Punto di partenza: sulla via che arriva alla testata est del Ponte Acquedotto, rivolti verso il ponte. */
  const startSpot = () => {
    const bridge = network.edges.find((e) => e.bridge);
    const head = bridge && (bridge.a.e > bridge.b.e ? bridge.a : bridge.b);   // testata est, lato città
    const approach = head?.edges.filter((e) => e !== bridge && !e.turn).sort((x, y) => y.length - x.length)[0];
    if (!approach) return network.nearest(...START.fallback.at, START.fallback.heading);
    return { edge: approach, dir: approach.b === head ? 1 : -1, s: Math.max(0, approach.length - START.back) };
  };
  /** Il ponte per la vetrina: testata est (lato città), direzione verso ovest e lato sud, in coordinate mondo. */
  const bridgeFrame = () => {
    const bridge = network.edges.find((e) => e.bridge);
    if (!bridge) return null;
    const [E, W] = bridge.a.e > bridge.b.e ? [bridge.a, bridge.b] : [bridge.b, bridge.a];
    const head = E.pos.clone().setY(E.y);
    const along = new THREE.Vector3(W.pos.x - E.pos.x, 0, W.pos.z - E.pos.z).normalize();
    const south = new THREE.Vector3(-along.z, 0, along.x);
    if (south.z < 0) south.negate();                                    // z mondo = −nord: sud ha z positivo
    return { head, along, south };
  };
  /** Punto di strada vicino a (est, nord), `back` metri prima: il luogo resta davanti. */
  const spotNear = ([e, n], back) => {
    const r = network.nearest(e, n);
    return { ...r, s: Math.max(0, r.s - back) };
  };
  const place = ({ edge, dir, s }) => driver.place(edge, dir, s);
  place(startSpot());

  let phase = 'menu';                // menu → drive ⇄ pause
  let elapsed = 0, car = null;

  /**
   * Posa del mezzo sulla strada, con sterzo, rollio e vibrazione; a piedi, fermo dove è parcheggiato.
   * Quando il mezzo va ad aspettare all'uscita del tratto pedonale, si sposta solo quando il
   * parcheggio di prima è fuori dall'inquadratura (o la figurina è ormai vicina): niente salti in vista.
   */
  const _side = new THREE.Vector3(), _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4();
  let shownPark = null;
  const poseCar = (dt) => {
    if (driver.car !== shownPark) {
      const want = driver.car;
      let move = !shownPark || !want;
      if (!move) {
        _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        move = !_frustum.containsPoint(shownPark.pos) || want.pos.distanceTo(driver.position) < 16;
      }
      if (move) shownPark = want;
    }
    const parked = shownPark;
    car.root.position.copy(parked ? parked.pos : driver.position).y += CONFIG.road.lift;
    car.root.rotation.set(0, parked ? parked.yaw : driver.yaw, 0);
    const steer = parked ? 0 : clamp(driver.yawRate * 0.3, -0.5, 0.5);
    const roll = parked ? 0 : driver.roll;
    car.animate(dt, parked ? 0 : driver.speed, steer, parked ? parked.pitch : driver.pitch, roll, elapsed, carLights(dt, parked));
    // La figurina: accanto alla portiera vicino al mezzo, poi sulla mezzeria del percorso.
    const W = Walker.mesh;
    W.visible = driver.onFoot;
    if (!W.visible) return;
    _side.set(-driver.forward.z, 0, driver.forward.x).multiplyScalar(-driver.footSide);
    W.position.copy(driver.position).add(_side);
    W.rotation.y = driver.yaw;
    // Blocco M2: in panchina la figurina va a sedersi sul sedile, rivolta al monumento
    sitBlend = clamp(sitBlend + (driver.sitting ? dt : -dt) / 0.8, 0, 1);
    const st = driver.sitting ?? Soste.last;
    if (st && sitBlend > 0) {
      const k = smoothstep(0, 1, sitBlend);
      W.position.lerp(st.seat, k);
      W.rotation.y = driver.yaw;
    }
    const foot = Walker.animate(dt, driver.hold > 0 || driver.sitting ? 0 : driver.speed, smoothstep(0.35, 1, sitBlend));
    // blocco 4.6: un passo per ogni piede che tocca terra; terra e foglie, o pietra (camminando o di corsa)
    if (foot && phase === 'drive') Passi.step({ run: foot.run, soft: !!driver.edge?.dirt || PAVING[driver.edge?.surface] === SURF.EARTH || forestAmount(W.position.x, -W.position.z) > 0.3 });
  };

  /**
   * Luci del mezzo (blocco M3): fari accesi al tramonto; stop quando rallenta (anche prima di un incrocio,
   * con l'acceleratore) e da fermo; frecce prima della svolta scelta, finché la curva non è fatta;
   * sospensioni sul basolato del centro storico e sugli sterrati. Parcheggiato: spento e senza guidatore.
   */
  const lights = { head: 1, brake: 0, blinkL: 0, blinkR: 0, driver: 1, rough: 0 };
  let lastSpeed = 0, brakeHold = 0, blinkSide = 0, blinkHold = 0;
  const carLights = (dt, parked) => {
    const L = lights, v = driver.speed;
    if (parked) return Object.assign(L, { head: 0, brake: 0, blinkL: 0, blinkR: 0, driver: 0, rough: 0 });
    const decel = dt > 0 ? (lastSpeed - v) / dt : 0;
    lastSpeed = v;
    brakeHold = decel > 0.7 || (v < 0.4 && phase !== 'menu') ? 0.35 : Math.max(0, brakeHold - dt);
    L.brake += ((brakeHold > 0 ? 1 : 0) - L.brake) * Math.min(1, dt * 14);
    const sel = driver.nextChoice;
    if (sel && driver.decision.options.length > 1 && Math.abs(sel.angle) > 0.4 && !driver.onFoot) { blinkSide = Math.sign(sel.angle); blinkHold = 1.4; }
    else if ((blinkHold -= dt) <= 0 && Math.abs(driver.yawRate) < 0.25) blinkSide = 0;
    const on = blinkSide !== 0 && elapsed % 0.72 < 0.4;                 // circa 85 lampi al minuto
    L.blinkL = on && blinkSide > 0 ? 1 : 0;                              // angolo positivo = a sinistra
    L.blinkR = on && blinkSide < 0 ? 1 : 0;
    L.head = 1;
    L.driver = driver.onFoot ? 0 : 1;
    const p = driver.position;
    // blocco 4.5: sballotta solo dove la via non è d'asfalto (pietre e ciottoli del centro storico, sterrati)
    L.rough = driver.edge.dirt ? 0.7 : Tiles.inZ0(p.x, -p.z) ? ROUGH[PAVING[driver.edge.surface] ?? SURF.PAVE] ?? 1 : 0;
    return L;
  };

  /**
   * Mongolfiera (blocco M3): la cesta sul giro, il dondolio leggero, la fiamma a tratti col suo soffio.
   * Nella vista dalla cesta la figurina sparisce (la camera è lei).
   */
  const poseBalloon = (dt) => {
    const f = flight, k = f.grounded ? 0.15 : 1;
    car.root.position.copy(f.position);
    car.root.rotation.set(0, f.yaw, 0);
    const sp = Math.sin(elapsed * 0.9) * 0.018 * k, sr = Math.sin(elapsed * 0.63 + 1) * 0.022 * k;
    car.animate(dt, 0, 0, sp, sr, elapsed, { head: f.flame, driver: rig.mode === 'balloon' && rig.view === 'in' ? 0 : 1 });
    Burner.set(phase === 'menu' ? 0 : f.flame * (phase === 'pause' ? 0.5 : 1));
    Walker.mesh.visible = false;
  };

  /**
   * V-22 Osprey: velivolo militare a volo libero, gondole basculanti e rotori controrotanti.
   */
  const poseOsprey = (dt) => {
    const h = heli;
    car.root.position.copy(h.position);
    car.root.rotation.set(h.pitch, h.yaw, h.roll, 'YXZ');
    car.animate(dt, h.speed, 0, h.pitch, h.roll, elapsed, { head: 1, tilt: h.tilt, rotorAngle: h.rotorAngle, driver: 1 });
    OspreyAudio.set(phase === 'menu' ? 0.2 : phase === 'pause' ? 0.3 : h.audioLevel, h.speed, h.vy);
    Walker.mesh.visible = false;
  };

  /** A piedi in libertà: la figurina si vede solo in terza persona; il mezzo resta dov'era. */
  const poseWalk = (dt) => {
    const W = Walker.mesh, third = walk.view === 'terza' && phase !== 'pause';
    W.visible = walk.view === 'terza' || phase === 'pause';
    W.position.copy(walk.position);
    W.rotation.y = walk.yaw;
    const foot = Walker.animate(dt, walk.speed);
    if (foot && phase === 'drive') Passi.step({ run: foot.run, soft: forestAmount(walk.position.x, -walk.position.z) > 0.3 });
    const near = third ? 0.5 : 0.25, fov = phase === 'drive' ? walk.fov : CONFIG.camera.fov;
    if (camera.near !== near || camera.fov !== fov) { camera.near = near; camera.fov = fov; camera.updateProjectionMatrix(); }
  };

  /** Targa: la via (in auto e a piedi), la quota in mongolfiera o i parametri di volo dell'Osprey. */
  const showPlate = () => {
    if (mode === 'walk') {
      const p = walk.position, r = walk.road(p.x, -p.z), where = districtAt(p.x, -p.z);
      ui.el.street.textContent = r && r.d < r.edge.width / 2 + 5 ? r.edge.name : where;
      ui.el.dest.textContent = `${where} · a piedi, in libertà`;
      ui.el.plate?.classList.add('is-walking');
      return;
    }
    if (mode === 'balloon') {
      const p = flight.position;
      ui.el.street.textContent = 'In mongolfiera';
      ui.el.dest.textContent = `${districtAt(p.x, -p.z)} · ${Math.max(0, Math.round(p.y - Terrain.heightAt(p.x, -p.z)))} m dal suolo`;
      ui.el.plate?.classList.remove('is-walking');
      return;
    }
    if (mode === 'osprey') {
      const p = heli.position;
      const kmh = Math.round(heli.speed * 3.6);
      const alt = Math.max(0, Math.round(p.y - Terrain.heightAt(p.x, -p.z)));
      ui.el.street.textContent = 'V-22 Osprey · Volo libero';
      ui.el.dest.textContent = `${districtAt(p.x, -p.z)} · Quota: ${alt} m · ${kmh} km/h`;
      ui.el.plate?.classList.remove('is-walking');
      return;
    }
    ui.showEdge(driver);
  };

  /**
   * Cambia mezzo sul posto (dal menu iniziale o dalla pausa). Dalla schermata iniziale mongolfiera
   * e Osprey si posizionano su Botromagno; tornando a un'auto, si riparte dalla via più vicina.
   */
  let mode = 'car', lastCar = VEHICLES[0].id;
  const subject = () => (mode === 'balloon' ? flight : mode === 'osprey' ? heli : mode === 'walk' ? walk : driver);
  /** Chiude la passeggiata (camera e figurina com'erano in auto). */
  const leaveWalk = () => {
    if (mode !== 'walk') return;
    mode = 'car';
    walk.keys.clear();
    walk.stick.x = walk.stick.y = 0;
    Walker.mesh.visible = false;
    camera.near = 0.5;
    camera.fov = innerWidth < innerHeight ? CONFIG.camera.fovPortrait : CONFIG.camera.fov;
    camera.updateProjectionMatrix();
    walkUi();
  };
  const walkUi = () => {
    const on = mode === 'walk';
    ui.el.hud.classList.toggle('is-walk', on);
    document.getElementById('btn-walk-view').hidden = !on;
    document.getElementById('btn-walk-view-label').textContent = walk.view === 'prima' ? 'Terza persona' : 'Prima persona';
    document.getElementById('btn-walk-label').textContent = on ? 'Torna al mezzo' : 'A piedi';
    document.getElementById('stick').hidden = !(on && ui.isTouch);
  };
  const toggleWalk = () => {
    if (phase !== 'drive' || busy) return;
    if (mode === 'car') {
      if (driver.tour?.active) driver.stopTour();
      const f = driver.forward, from = driver.onFoot ? Walker.mesh.position : driver.position;
      // si scende dal lato destro del mezzo, se lì non c'è un muro
      const e = from.x - f.z * 1.7, n = -(from.z + f.x * 1.7);
      mode = 'walk';
      if (driver.onFoot || walk.blocked(e, n)) walk.place(from.x, -from.z, driver.yaw); else walk.place(e, n, driver.yaw);
      ui.closeDecision();
      ui.el.btnBench.hidden = true;
      rig.mode = 'walk';
      rig.pending = true;
      walkUi();
    } else if (mode === 'walk') {
      const c = car.root.position, r = network.nearest(c.x, -c.z, [driver.forward.x, -driver.forward.z]);
      leaveWalk();
      place(r);
      driver.start();
      rig.snap(driver);
      poseCar(0);
    } else return;
    showPlate();
  };
  const toggleWalkView = () => {
    if (mode !== 'walk') return;
    walk.view = walk.view === 'prima' ? 'terza' : 'prima';
    walkUi();
  };

  const useVehicle = (id) => {
    leaveWalk();
    const spec = VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
    const was = mode;
    if (car) scene.remove(car.root);
    car = VehicleFactory.get(spec.id);
    scene.add(car.root);
    EngineAudio.setVehicle(spec.id);
    if (spec.id === 'osprey') {
      mode = 'osprey';
      if (was !== 'osprey') {
        const p = driver.onFoot ? Walker.mesh.position : driver.position;
        if (phase === 'menu') heli.place(-680, 720, 52); else heli.place(p.x, -p.z);
        heli.running = phase !== 'menu';
        Walker.mesh.visible = false;
        ui.closeDecision();
        Tiles.ensure(heli.position.x, -heli.position.z, 420, areas);
        if (phase === 'menu') rig.heli(true); else if (phase === 'drive') { rig.heli(); rig.pending = true; }
      }
    } else if (spec.air) {
      mode = 'balloon';
      if (was !== 'balloon') {
        const p = driver.onFoot ? Walker.mesh.position : driver.position;
        if (phase === 'menu') flight.place(0, false); else flight.place(Volo.nearest(p.x, -p.z).s, true);
        flight.running = phase !== 'menu';
        Walker.mesh.visible = false;
        ui.closeDecision();
        Tiles.ensure(flight.position.x, -flight.position.z, 420, areas);
        if (phase === 'menu') rig.balloon(true); else if (phase === 'drive') { rig.balloon(); rig.pending = true; }
      }
    } else {
      lastCar = spec.id;
      if (was === 'balloon' || was === 'osprey') {
        Burner.set(0);
        OspreyAudio.set(0);
        const p = (was === 'balloon' ? flight : heli).position;
        const r = network.nearest(p.x, -p.z, [(was === 'balloon' ? flight : heli).forward.x, -(was === 'balloon' ? flight : heli).forward.z]);
        Tiles.ensure(r.edge.samples[0], -r.edge.samples[2], 420, areas);
        place(r);
        if (phase === 'menu') { rig.showroom(driver); rig.pending = true; } else if (phase === 'drive') rig.snap(driver);
      }
      mode = 'car';
      driver.pace = spec.pace;
      driver.top = spec.top / 3.6;                                      // blocco 4.4
      driver.accel = spec.accel;
    }
    ui.el.hud.classList.toggle('is-balloon', mode === 'balloon');
    ui.el.hud.classList.toggle('is-osprey', mode === 'osprey');
    ui.el.btnView.hidden = mode !== 'balloon';
    minimap.tour = mode === 'balloon';
    rig.setVehicle(car.dims);
    minimap.color = spec.color;
    ui.markVehicle(spec.id);
    if (mode === 'balloon') poseBalloon(0);
    else if (mode === 'osprey') poseOsprey(0);
    else poseCar(0);
    if (phase === 'pause') pauseMap.showCar(subject()); else pauseMap.draw(subject());
    showPlate();
    try { localStorage.setItem(STORE_KEY, spec.id); } catch { /* memoria del browser non disponibile: pazienza */ }
  };
  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch { /* idem */ }
  ui.buildPickers(VEHICLES, (id) => { useVehicle(id); rig.showroomCloseUp(); });
  rig.bridge = bridgeFrame();
  useVehicle(saved ?? VEHICLES[0].id);
  if (mode === 'balloon') rig.balloon(true);
  else if (mode === 'osprey') rig.heli(true);
  else rig.showroom(driver, rig.bridge);

  /** Inquadratura: la scena si sposta nella parte di schermo libera dai pannelli. */
  const reframe = () => {
    const [x, y] = phase === 'menu' ? ui.frameShift(ui.el.startPanel) : phase === 'pause' ? ui.frameShift(ui.el.pauseSheet) : [0, 0];
    rig.setFrame(x, y);
  };

  const pause = () => {
    if (phase !== 'drive') return;
    phase = 'pause';
    driver.pause();
    flight.pause();
    heli.pause();
    rig.aerial(subject());
    ui.showPause(true, subject());
    pauseMap.pick = null;
    pauseMap.resize();
    pauseMap.showCar(subject());
    reframe();
  };

  const resume = () => {
    if (phase !== 'pause') return;
    phase = 'drive';
    driver.resume();
    flight.resume();
    heli.resume();
    if (mode === 'balloon') {
      flight.start();
      if (rig.mode !== 'balloon') rig.balloon();
    } else if (mode === 'osprey') {
      heli.start();
      if (rig.mode !== 'heli') rig.heli();
    } else if (mode === 'walk') {
      rig.mode = 'walk';
    } else {
      driver.start();
      if (rig.mode !== 'drive') rig.startDrive(driver);
    }
    ui.showPause(false, subject());
    reframe();
  };

  // Schede dei monumenti: controllo di prossimità 4 volte al secondo
  const shown = new Map();
  let proximityTimer = 0;
  const checkLandmarks = () => {
    if (ui.cardBusy) return;
    const p = subject().position, air = (mode === 'balloon' && !flight.grounded) || (mode === 'osprey' && !heli.grounded);
    if ((mode === 'balloon' || mode === 'osprey') && !air) return;
    for (const lm of landmarks) {
      if (lm.card === false) continue;
      const dx = lm.at[0] - p.x, dn = lm.at[1] + p.z, r = air ? Math.max(lm.radius, 45) : lm.radius;
      if (dx * dx + dn * dn < r * r && elapsed - (shown.get(lm.id) ?? -1e9) > 120) {
        shown.set(lm.id, elapsed);
        ui.showCard(lm);
        break;
      }
    }
  };

  /** Nome di ciò che si è scelto sulla mappa (un luogo o la via più vicina al tocco). */
  const describe = (pick) => {
    if (pick.lm) return { label: pick.lm.name, ok: true };
    if (mode === 'osprey') return { label: 'Volo libero: tocca per volare qui', ok: true };
    if (mode === 'balloon' && Volo.nearest(...pick.at).d < CONFIG.balloon.far) return { label: 'Sul giro della mongolfiera', ok: true };
    const r = network.nearest(...pick.at);
    return r.d < 30 ? { label: r.edge.name, ok: true } : { label: 'Qui non ci sono vie: tocca più vicino a una strada', ok: false };
  };

  /** Teletrasporto (solo a mezzo fermo, in pausa): dissolvenza, nuovo punto, si riparte. */
  let busy = false;
  // Blocco M3: in mongolfiera questi luoghi (e quelli a più di 300 m dal giro) si raggiungono scendendo e con l'ultima auto.
  const BY_CAR = new Set(['bosco', 'quercus', 'vivaio', 'scout', 'picnic', 'pip', 'castello', 'meninni']);
  const teleport = async (pick) => {
    if (phase !== 'pause' || busy || !pick) return;
    if (mode === 'osprey') {
      const at = pick.lm?.at ?? pick.at;
      busy = true;
      await ui.fade(() => {
        Tiles.ensure(at[0], at[1], 420, areas);
        heli.place(at[0], at[1]);
        poseOsprey(0);
        rig.heli();
        rig.pending = true;
        minimap.draw(heli);
        resume();
        rig.setFrame(0, 0, true);
      });
      busy = false;
      if (pick.lm && pick.lm.card !== false) { shown.set(pick.lm.id, elapsed); ui.showCard(pick.lm); }
      return;
    }
    if (mode === 'balloon') {
      const at = pick.lm?.at ?? pick.at, near = Volo.nearest(at[0], at[1]);
      if (near.d < CONFIG.balloon.far && !BY_CAR.has(pick.lm?.id)) {
        busy = true;
        await ui.fade(() => {
          Tiles.ensure(at[0], at[1], 420, areas);
          flight.place(Math.min(near.s, Volo.L - 200), true);
          poseBalloon(0);
          rig.balloon();
          rig.pending = true;
          minimap.draw(flight);
          resume();
          rig.setFrame(0, 0, true);
        });
        busy = false;
        if (pick.lm && pick.lm.card !== false) { shown.set(pick.lm.id, elapsed); ui.showCard(pick.lm); }
        return;
      }
      useVehicle(lastCar);
    }
    if (!pick.lm && network.nearest(...pick.at).d >= 30) return;
    if (mode === 'walk') {
      // a piedi si arriva sulla via più vicina al luogo, rivolti verso di lui
      const at = pick.lm?.via ?? pick.lm?.at ?? pick.at, r = network.nearest(...at), k = Math.min(Math.round(r.s / r.edge.step), r.edge.count - 1) * 3;
      const e = r.edge.samples[k], n = -r.edge.samples[k + 2], to = pick.lm?.at ?? pick.at;
      busy = true;
      await ui.fade(() => {
        Tiles.ensure(e, n, 420, areas);
        walk.place(e, n, Math.hypot(to[0] - e, to[1] - n) > 1 ? Math.atan2(to[0] - e, -(to[1] - n)) : walk.yaw);
        resume();
        poseWalk(0);
        rig.pending = true;
        minimap.draw(walk);
        showPlate();
        rig.setFrame(0, 0, true);
      });
      busy = false;
      if (pick.lm && pick.lm.card !== false) { shown.set(pick.lm.id, elapsed); ui.showCard(pick.lm); }
      return;
    }
    const spot = pick.lm?.id === 'ponte' ? startSpot() : pick.lm ? spotNear(pick.lm.via ?? pick.lm.at, 12) : spotNear(pick.at, 3);
    busy = true;
    await ui.fade(() => {
      const [se, sn] = [spot.edge.samples[0], -spot.edge.samples[2]];
      Tiles.ensure(se, sn, 420, areas);                                  // la città attorno all'arrivo, subito
      place(spot);
      rig.snap(driver);
      poseCar(0);
      minimap.draw(driver);
      resume();
      rig.setFrame(0, 0, true);
    });
    busy = false;
    if (pick.lm?.card !== false && pick.lm) {
      shown.set(pick.lm.id, elapsed);
      ui.showCard(pick.lm);
    }
  };

  ui.createLabels(landmarks, teleport);
  ui.buildPoiList(landmarks, teleport);
  let mapPick = null;
  pauseMap.onPick = (pick) => {
    const { label, ok } = describe(pick);
    mapPick = ok ? pick : null;
    ui.setPick(label, ok);
  };
  ui.el.mapGo.addEventListener('click', () => teleport(mapPick));
  document.getElementById('map-in').addEventListener('click', () => pauseMap.zoom(1.6));
  document.getElementById('map-out').addEventListener('click', () => pauseMap.zoom(1 / 1.6));
  document.getElementById('map-home').addEventListener('click', () => pauseMap.home());
  ui.el.btnPause.addEventListener('click', pause);
  ui.el.btnResume.addEventListener('click', resume);
  ui.el.minimapBtn.addEventListener('click', () => {
    pause();
    ui.el.bigmap.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  ui.el.touchLeft.addEventListener('click', () => driver.steer(-1));
  ui.el.touchRight.addEventListener('click', () => driver.steer(1));

  // Camera libera: trascinamento (un dito o il mouse) per girare attorno al mezzo, rotella o
  // pizzico per lo zoom. Sotto i 6 px è un tocco, non un trascinamento.
  const canvas = renderer.domElement, touches = new Map();
  let travel = 0, pinch = 0;
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (ev) => {
    if (phase === 'menu') return;
    canvas.setPointerCapture(ev.pointerId);
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    travel = 0;
    pinch = touches.size === 2 ? spread() : 0;
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = touches.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    Object.assign(p, { x: ev.clientX, y: ev.clientY });
    if (touches.size === 2) {
      const d = spread();
      if (pinch > 0 && d > 0) (mode === 'walk' ? walk : rig).zoom(pinch / d);
      pinch = d;
    } else if ((travel += Math.abs(dx) + Math.abs(dy)) > 6) { if (mode === 'walk' && phase === 'drive') walk.look(dx, dy); else rig.drag(dx, dy); }
  });
  const lift = (ev) => { touches.delete(ev.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (ev) => {
    if (phase === 'menu') return;
    ev.preventDefault();
    (mode === 'walk' && phase === 'drive' ? walk : rig).zoom(Math.exp(clamp(ev.deltaY, -120, 120) * 0.0015));
  }, { passive: false });
  ui.el.btnFollow.addEventListener('click', () => rig.follow());
  document.getElementById('btn-walk').addEventListener('click', (ev) => { ev.currentTarget.blur(); toggleWalk(); });
  document.getElementById('btn-walk-view').addEventListener('click', (ev) => { ev.currentTarget.blur(); toggleWalkView(); });
  { // la levetta del telefono: spinta fino in fondo si corre
    const stick = document.getElementById('stick'), knob = stick.firstElementChild;
    let id = null;
    const set = (x, y) => { walk.stick.x = x; walk.stick.y = y; knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`; };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const b = stick.getBoundingClientRect(), R = b.width * 0.34;
      const x = (ev.clientX - b.left - b.width / 2) / R, y = (ev.clientY - b.top - b.height / 2) / R, l = Math.max(1, Math.hypot(x, y));
      set(x / l, y / l);
    };
    stick.addEventListener('pointerdown', (ev) => { ev.preventDefault(); id = ev.pointerId; stick.setPointerCapture?.(id); move(ev); });
    stick.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(t, () => { id = null; set(0, 0); });
    stick.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }
  addEventListener('keyup', (ev) => walk.keys.delete(ev.key.toLowerCase()));
  addEventListener('blur', () => walk.keys.clear());
  // Blocco M3: in mongolfiera il pulsante passa dalla vista dalla cesta (prima persona) a quella esterna (terza)
  ui.el.btnView.addEventListener('click', () => {
    rig.toggleView();
    const label = rig.view === 'in' ? 'Vista esterna' : 'Vista dalla cesta';
    ui.el.btnViewLabel.textContent = label;
    ui.el.btnView.setAttribute('aria-label', label);
  });
  // Fine del giro: la mongolfiera atterra al decollo e si riparte con l'ultima auto dalla via più vicina (decisione 3)
  let landing = 0;
  events.on('balloon:landed', () => { landing = 2.2; });
  const finishTour = async () => {
    busy = true;
    await ui.fade(() => {
      useVehicle(lastCar);
      driver.resume();
      driver.start();
      rig.snap(driver);
      poseCar(0);
      minimap.draw(driver);
    });
    busy = false;
  };
  // Blocco M2 / N5c: dalla panchina dei Caduti si torna al mezzo, da Hortus si riprende il percorso a piedi
  ui.el.btnBench.addEventListener('click', async () => {
    if (busy || !driver.sitting) return;
    const isStand = driver.sitting.action === 'stand' || driver.sitting.lm === 'hortus';
    if (isStand) {
      ui.el.btnBench.hidden = true;
      ui.el.card.classList.remove('is-visible');
      ui.cardTimer = 0;
      driver.standUp();
      return;
    }
    busy = true;
    ui.el.btnBench.hidden = true;
    await ui.fade(() => {
      driver.backToCar();
      rig.snap(driver);
      poseCar(0);
      minimap.draw(driver);
      ui.el.card.classList.remove('is-visible');
      ui.cardTimer = 0;
    });
    busy = false;
  });

  // Radio: musica ambient generata dal codice (11b). Si accende solo con un gesto (regola dei browser).
  const radioUi = () => {
    const on = Radio.on;
    ui.el.btnRadio.setAttribute('aria-pressed', String(on));
    ui.el.btnRadio.setAttribute('aria-label', on ? `Musica: ${Radio.title}` : 'Musica');   // blocco 4.4: lo stato lo dice aria-pressed
    ui.el.radioLabel.textContent = on ? Radio.title : 'Musica';
    ui.el.btnNext.hidden = ui.el.radioVol.hidden = !on;
  };
  Radio.onChange = radioUi;
  // Suoni del bosco: l'interruttore nella pausa (ricordato tra una visita e l'altra).
  const forestBtn = document.getElementById('btn-forest-sound');
  const forestUi = () => forestBtn.setAttribute('aria-checked', String(ForestSound.on));
  forestBtn.addEventListener('click', () => ForestSound.toggle());
  ForestSound.onChange = forestUi;
  forestUi();
  const toggleRadio = () => { Radio.toggle(); try { localStorage.setItem('gravina3d.radio', Radio.on ? '1' : '0'); } catch { /* pazienza */ } };
  ui.el.btnRadio.addEventListener('click', toggleRadio);
  ui.el.btnNext.addEventListener('click', () => Radio.next());
  // blocco 4.4: i lettori di schermo dicono il volume in percentuale
  const volText = (el) => el.setAttribute('aria-valuetext', `${Math.round(+el.value * 100)}%`);
  ui.el.radioVol.addEventListener('input', () => { Radio.volume(+ui.el.radioVol.value); volText(ui.el.radioVol); });
  volText(ui.el.radioVol);

  // Blocco 4.2: audio procedurale motore
  const engineUi = () => {
    const on = EngineAudio.enabled;
    ui.el.btnEngine.setAttribute('aria-pressed', String(on));
    ui.el.engineVol.hidden = !on;
    ui.el.engineVol.value = String(EngineAudio.volume);
    volText(ui.el.engineVol);
  };
  ui.el.btnEngine.addEventListener('click', () => {
    EngineAudio.toggle();
    engineUi();
  });
  ui.el.engineVol.addEventListener('input', () => {
    EngineAudio.setVolume(+ui.el.engineVol.value);
    volText(ui.el.engineVol);
  });
  engineUi();

  // Blocco N8: cartolina ad alta risoluzione con cornice in stile tufo e crediti
  const takePostcard = async (returnBlob = false) => {
    ui.showToast('Cartolina scattata!');
    renderer.render(scene, camera);
    const gl = renderer.domElement;
    const gw = gl.width, gh = gl.height;
    if (!gw || !gh) return null;

    let placeName = 'Centro storico';
    if (driver.sitting?.lm) {
      placeName = landmarks.find((l) => l.id === driver.sitting.lm)?.name || 'Panchina panoramica';
    } else if (mode === 'balloon') {
      placeName = 'Panoramica in mongolfiera';
    } else {
      const pos = subject().position;
      let nearLm = null, nearD = 48;
      for (const lm of landmarks) {
        if (!lm.at) continue;
        const d = Math.hypot(pos.x - lm.at[0], -pos.z - lm.at[1]);
        if (d < nearD) { nearD = d; nearLm = lm; }
      }
      if (nearLm) placeName = nearLm.name;
      else if (driver.edge?.name) placeName = driver.edge.name;
    }

    const pad = Math.round(Math.min(gw, gh) * 0.045);
    const bottomH = Math.round(Math.max(70, Math.min(gw, gh) * 0.15));
    const tw = gw + pad * 2, th = gh + pad * 2 + bottomH;

    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = tw;
    cardCanvas.height = th;
    const ctx = cardCanvas.getContext('2d');
    if (!ctx) return null;

    // Sfondo pergamena calda / tufo
    ctx.fillStyle = '#f4eee2';
    ctx.fillRect(0, 0, tw, th);

    // Filetto esterno dorato / bronzo caldo
    ctx.strokeStyle = '#cca84a';
    ctx.lineWidth = Math.max(2, Math.round(pad * 0.08));
    ctx.strokeRect(pad * 0.4, pad * 0.4, tw - pad * 0.8, th - pad * 0.8);

    // Filetto interno attorno alla foto
    ctx.strokeStyle = '#dfd3c3';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad - 1.5, pad - 1.5, gw + 3, gh + 3);

    // Render WebGL
    ctx.drawImage(gl, pad, pad, gw, gh);

    // Banda inferiore con scritte
    const textTop = pad + gh + Math.round(bottomH * 0.12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const titleSize = Math.max(18, Math.round(bottomH * 0.28));
    ctx.font = `600 ${titleSize}px 'Cinzel', Georgia, serif`;
    ctx.fillStyle = '#221b14';
    ctx.fillText('GRAVINA IN PUGLIA', tw / 2, textTop);

    const subSize = Math.max(12, Math.round(titleSize * 0.58));
    ctx.font = `italic 500 ${subSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#6d5a46';
    ctx.fillText(placeName, tw / 2, textTop + titleSize + 5);

    const credSize = Math.max(9, Math.round(titleSize * 0.38));
    ctx.font = `400 ${credSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#8e7c69';
    ctx.fillText('Un progetto di Giuseppe Cassano · giuseppecassano5bit.github.io/gravina-3d', tw / 2, textTop + titleSize + subSize + 11);

    const attrSize = Math.max(8, Math.round(credSize * 0.9));
    ctx.font = `400 ${attrSize}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = '#aba092';
    ctx.fillText('Dati geografici © OpenStreetMap (ODbL) · Elevazione Copernicus DEM e DTM © Regione Puglia (IODL 2.0)', tw / 2, textTop + titleSize + subSize + credSize + 16);

    return new Promise((resolve) => {
      cardCanvas.toBlob(async (blob) => {
        if (!blob) { resolve(null); return; }
        if (returnBlob) { resolve(blob); return; }
        const slug = placeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        const filename = `cartolina-gravina-${slug || 'panorama'}.png`;
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              title: 'Cartolina da Gravina in Puglia',
              text: `Saluti da Gravina in Puglia (${placeName})!`,
              files: [file],
            });
            ui.showToast('Cartolina condivisa!');
            resolve(blob);
            return;
          } catch (err) {
            if (err.name === 'AbortError') { resolve(blob); return; }
          }
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        ui.showToast('Cartolina salvata!');
        resolve(blob);
      }, 'image/png');
    });
  };

  ui.el.btnPostcard?.addEventListener('click', () => takePostcard());
  ui.el.btnTourSkip?.addEventListener('click', () => driver.nextTourStop());
  ui.el.btnTourExit?.addEventListener('click', () => driver.stopTour());
  ui.el.btnPauseTour?.addEventListener('click', () => {
    if (driver.tour?.active) driver.stopTour();
    else driver.startTour(TOUR_STOPS, 0);
    resume();
  });

  // Blocco 4.5 (decisione del committente): sul telefono l'acceleratore c'è se lo si attiva (casella nella schermata
  // iniziale o interruttore nella pausa, ricordato), con un pulsante da tenere premuto; il consiglio resta il computer.
  let touchBoost = null;                   // ogni fotogramma: mostra o nasconde il pulsante
  if (ui.isTouch) {
    let on = false;
    try { on = localStorage.getItem('gravina_acceleratore') === 'true'; } catch { /* pazienza */ }
    const sync = () => { ui.el.boostCheck.checked = on; ui.el.btnPauseBoost.setAttribute('aria-checked', String(on)); };
    const set = (v) => { on = v; sync(); try { localStorage.setItem('gravina_acceleratore', String(on)); } catch { /* pazienza */ } };
    ui.el.boostOpt.hidden = ui.el.pauseBoost.hidden = false;
    sync();
    ui.el.boostCheck.addEventListener('change', () => set(ui.el.boostCheck.checked));
    ui.el.btnPauseBoost.addEventListener('click', () => set(!on));
    const B = ui.el.btnBoost, press = (v) => { driver.boosting = v; heli.input.boost = v; B.classList.toggle('is-on', v); };
    B.addEventListener('pointerdown', (ev) => { ev.preventDefault(); B.setPointerCapture?.(ev.pointerId); press(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) B.addEventListener(t, () => press(false));
    B.addEventListener('contextmenu', (ev) => ev.preventDefault());
    addEventListener('blur', () => press(false));
    /** Ogni fotogramma: il pulsante c'è in guida, anche a piedi (blocco 4.6), non in mongolfiera, in panchina, nel giro guidato. */
    touchBoost = () => {
      const show = on && phase === 'drive' && mode !== 'balloon' && !driver.sitting && !driver.tour?.active;
      if (B.hidden === show) { B.hidden = !show; if (!show) press(false); }
      // blocco 4.6: a piedi lo stesso pulsante fa correre la figurina
      const label = driver.onFoot ? 'Corri' : 'Accelera';
      if (show && B.dataset.label !== label) { B.dataset.label = label; B.querySelector('span').textContent = label; B.setAttribute('aria-label', `${label}: tieni premuto`); }
    };

    // Controlli touch dedicati al volo libero del convertiplano militare Osprey
    const bindHeliTouch = (id, prop, val) => {
      const el = document.getElementById(id);
      if (!el) return;
      const press = (active) => {
        heli.input[prop] = active ? val : 0;
        el.classList.toggle('is-active', active);
      };
      el.addEventListener('pointerdown', (ev) => { ev.preventDefault(); el.setPointerCapture?.(ev.pointerId); press(true); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => press(false));
      el.addEventListener('contextmenu', (ev) => ev.preventDefault());
    };
    bindHeliTouch('btn-heli-up', 'throttle', 1);
    bindHeliTouch('btn-heli-down', 'throttle', -1);
    bindHeliTouch('btn-heli-left', 'turn', 1);
    bindHeliTouch('btn-heli-right', 'turn', -1);
    bindHeliTouch('btn-heli-climb', 'climb', 1);
    bindHeliTouch('btn-heli-descend', 'climb', -1);
  }
  // Acceleratore: Shift tenuto premuto, su PC.
  if (!ui.isTouch) {
    addEventListener('keydown', (ev) => {
      if (ev.key === 'Shift') { driver.boosting = true; heli.input.boost = true; }
    });
    addEventListener('keyup', (ev) => {
      if (ev.key === 'Shift') { driver.boosting = false; heli.input.boost = false; }
    });
    addEventListener('blur', () => { driver.boosting = false; heli.input.boost = false; });
  }

  // Tastiera: frecce e WASD per guida e volo libero, P / Spazio per la pausa, Esc per riprendere, C per cartolina.
  addEventListener('keydown', (ev) => {
    if (ev.repeat) return;
    const k = ev.key;
    const onInput = ev.target instanceof Element && ev.target.closest('input, textarea, select');
    const onControl = ev.target instanceof Element && ev.target.closest('button, input, a');
    if ((k === 'c' || k === 'C') && !onInput && phase !== 'menu') {
      takePostcard();
      ev.preventDefault();
      return;
    }
    if ((k === 'p' || k === 'P' || (k === ' ' && !onControl && mode !== 'osprey'))) {
      if (phase === 'drive') pause(); else if (phase === 'pause') resume();
      ev.preventDefault();
      return;
    }
    if (k === 'Escape') {
      if (phase === 'pause') { resume(); return; }
      if (driver.tour?.active) { driver.stopTour(); return; }
    }
    if ((k === 'm' || k === 'M') && !onControl && phase !== 'menu') { toggleRadio(); return; }
    if ((k === 'v' || k === 'V') && !onInput && phase !== 'menu') {
      EngineAudio.toggle();
      engineUi();
      ev.preventDefault();
      return;
    }
    if (phase !== 'drive' || onInput) return;           // blocco 4.4: sui cursori del volume le frecce li spostano
    if (k === 'f' || k === 'F') { toggleWalk(); ev.preventDefault(); return; }
    if (mode === 'walk') {
      const key = k.toLowerCase();
      if (key === 't') toggleWalkView();
      else if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) { walk.keys.add(key); ev.preventDefault(); }
      return;
    }
    if (mode === 'osprey') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { heli.input.turn = 1; ev.preventDefault(); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { heli.input.turn = -1; ev.preventDefault(); }
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') { heli.input.throttle = 1; ev.preventDefault(); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { heli.input.throttle = -1; ev.preventDefault(); }
      else if (k === ' ' || k === 'e' || k === 'E' || k === 'r' || k === 'R') { heli.input.climb = 1; ev.preventDefault(); }
      else if (k === 'q' || k === 'Q' || k === 'c' || k === 'C') { heli.input.climb = -1; ev.preventDefault(); }
      return;
    }
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { driver.steer(-1); ev.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { driver.steer(1); ev.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') { driver.chooseStraight(); ev.preventDefault(); }
  });

  addEventListener('keyup', (ev) => {
    if (mode === 'osprey') {
      const k = ev.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ArrowRight' || k === 'd' || k === 'D') heli.input.turn = 0;
      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'ArrowDown' || k === 's' || k === 'S') heli.input.throttle = 0;
      if (k === ' ' || k === 'e' || k === 'E' || k === 'r' || k === 'R' || k === 'q' || k === 'Q' || k === 'c' || k === 'C') heli.input.climb = 0;
    }
  });

  // Se si cambia app o scheda (una telefonata, un messaggio) il viaggio va in pausa.
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Adattamento alla finestra e alla rotazione del telefono
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h;
    camera.fov = w < h ? CONFIG.camera.fovPortrait : CONFIG.camera.fov;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (phase === 'pause') pauseMap.resize();
    reframe();
  };
  addEventListener('resize', resize);
  resize();

  // Partenza: il centro storico è pronto; la città si costruisce a pezzi nei prossimi secondi.
  performance.mark('gravina:pronto');
  let cityDone = false;
  // Streaming dei riquadri: a ogni fotogramma si costruisce ciò che serve e si scarica il lontano (Tiles.stream)
  const buildCity = (budget = CONFIG.city.buildBudget) => {
    const p = subject().position;
    const restano = Tiles.stream(camera, [p.x, -p.z], budget, areas);
    if (!restano && !cityDone) {
      cityDone = true;
      performance.mark('gravina:completo');               // «completo»: c'è tutto quello che serve da qui
    }
  };
  ui.enableStart(
    () => {
      phase = 'drive';
      try { if (localStorage.getItem('gravina3d.radio') === '1' && !Radio.on) Radio.toggle(); } catch { /* pazienza */ }
      if (mode === 'balloon') rig.balloon();
      else if (mode === 'osprey') rig.heli();
      else rig.startDrive(driver);
      reframe();
      setTimeout(() => {
        if (mode === 'balloon') flight.start();
        else if (mode === 'osprey') heli.start();
        else if (!driver.running) driver.start();
      }, CONFIG.drive.startDelay * 1000);
    },
    () => {
      phase = 'drive';
      try { if (localStorage.getItem('gravina3d.radio') === '1' && !Radio.on) Radio.toggle(); } catch { /* pazienza */ }
      if (mode === 'balloon') rig.balloon();
      else if (mode === 'osprey') rig.heli();
      else rig.startDrive(driver);
      reframe();
      setTimeout(() => {
        if (mode === 'osprey' || mode === 'balloon') useVehicle(lastCar);
        if (!driver.running) driver.start();
        driver.startTour(TOUR_STOPS, 0);
      }, CONFIG.drive.startDelay * 1000);
    }
  );

  /** Avanza la simulazione di `dt` secondi (mezzo, camera, luci, interfaccia). */
  let mapTimer = 0;
  const _focus = new THREE.Vector3();
  let plateTimer = 0;
  const step = (dt) => {
    elapsed += dt;
    const S = subject();
    if (mode === 'balloon') { flight.update(dt, elapsed); poseBalloon(dt); }
    else if (mode === 'osprey') { heli.update(dt, elapsed); poseOsprey(dt); }
    else if (mode === 'walk') { if (phase === 'drive') walk.update(dt); poseWalk(dt); }
    else { driver.update(dt); poseCar(dt); }
    rig.update(dt, S);
    // in volo le ombre restano attorno al suolo sotto il velivolo (il riquadro delle ombre è di 180 m)
    updateSunShadow(sun, (mode === 'balloon' || mode === 'osprey') ? _focus.set(S.position.x, Terrain.heightAt(S.position.x, -S.position.z), S.position.z) : S.position);
    if (phase === 'menu') return;
    minimap.draw(S);
    ui.tickDecision(driver);
    touchBoost?.();
    const canWalk = phase === 'drive' && (mode === 'car' || mode === 'walk'), bw = document.getElementById('btn-walk');
    if (bw.hidden === canWalk) bw.hidden = !canWalk;
    const heliTouch = document.getElementById('heli-touch');
    if (heliTouch) {
      const showHeli = ui.isTouch && mode === 'osprey' && phase === 'drive';
      if (heliTouch.hidden === showHeli) heliTouch.hidden = !showHeli;
    }
    if (ui.el.btnFollow.hidden === rig.free) ui.el.btnFollow.hidden = !rig.free;
    ui.tickCard(dt);
    if ((mode === 'balloon' || mode === 'osprey' || mode === 'walk') && (plateTimer -= dt) <= 0) { plateTimer = 0.5; showPlate(); }
    if (landing > 0 && phase === 'drive' && !busy && (landing -= dt) <= 0) finishTour();
    // In panchina (blocco M2): dopo qualche secondo con la scheda, il pulsante per tornare al mezzo
    if (driver.sitting && phase === 'drive' && (sitTimer += dt) > 5 && ui.el.btnBench.hidden) ui.el.btnBench.hidden = false;
    // Blocco N8: aggiornamento continuo distanza per l'HUD del tour guidato
    if (driver.tour?.active && !driver.tour.visiting) {
      const curStop = driver.tour.stops[driver.tour.index];
      if (curStop?.at) {
        const d = Math.round(Math.hypot(driver.position.x - curStop.at[0], -driver.position.z - curStop.at[1]));
        ui.showTourHud(`Tappa ${driver.tour.index + 1}/${driver.tour.stops.length}: ${curStop.name} (a ${d} m)`);
      }
    }
    proximityTimer -= dt;
    if (proximityTimer <= 0) { proximityTimer = 0.25; checkLandmarks(); }
    if (phase === 'pause' && (mapTimer -= dt) <= 0) { mapTimer = 0.4; pauseMap.draw(S); }
    // Bosco (blocco L): alberi tra camera e figura, foschia e suoni solo dentro il bosco vero.
    Forest.update(camera, mode === 'car' && driver.onFoot ? Walker.mesh.position : S.position, dt);
    if ((forestTimer -= dt) <= 0) {
      forestTimer = 0.2;
      forestIn = forestAmount(S.position.x, -S.position.z);
      meninniIn = Meninni.amount(S.position.x, S.position.y, -S.position.z);   // blocco N4: vento e corvi al Casino di Meninni
    }
    forestFog += (smoothstep(0.3, 0.8, forestIn) - forestFog) * damp(0.6, dt);
    scene.fog.near = lerp(CONFIG.city.fogNear, 70, forestFog);
    scene.fog.far = lerp(CONFIG.city.fogFar, 640, forestFog);
    ForestSound.update(dt, { inside: forestIn, tetro: meninniIn, onFoot: mode === 'walk' || (mode === 'car' && driver.onFoot), speed: S.speed, paused: phase === 'pause' });
    Radio.duck(1 - 0.65 * ForestSound.level);
    EngineAudio.update(driver.speed, driver.top, driver.boost > 0.3 ? 1 : 0, phase === 'pause', mode === 'balloon' || mode === 'osprey' || mode === 'walk' || driver.onFoot || driver.sitting);
  };
  let forestTimer = 0, forestIn = 0, forestFog = 0, meninniIn = 0;

  // Strumenti per sviluppatori (?debug nell'URL)
  let debugEl = null;
  if (CONFIG.debug) {
    debugEl = Object.assign(document.createElement('div'), { className: 'debug' });
    document.body.append(debugEl);
    window.gravina = {
      THREE, CONFIG, scene, camera, renderer, network, driver, walk, toggleWalk, rig, Terrain, Ravine, Relief, Guida, Tiles, Celle, TileBuilder, MeshFit, Botromagno, Stadio, Sottopassi, Buildings, Details, Scenery, DATA, GEO, Plane, problems, landmarks,
      FACCIATE, SCUOLE, Landmark, Meninni, Corvi, Villette, Gola, GOLA, Alveo, Campi, Cave, Capotenda, Scacchi, Sportland,
      takePostcard, TOUR_STOPS,
      startTour: (idx = 0) => driver.startTour(TOUR_STOPS, idx),
      stopTour: () => driver.stopTour(),
      nextTourStop: () => driver.nextTourStop(),
      /** Costruisce subito tutti i riquadri della città (prove). */
      buildAll() { Tiles.scarico = false; for (const t of Tiles.list) Tiles.build(t, areas); cityDone = false; buildCity(); },
      get phase() { return phase; },
      /** Fa avanzare la simulazione di `seconds` senza disegnare (test e screenshot). */
      advance(seconds, dt = 1 / 30) { for (let t = 0; t < seconds; t += dt) step(dt); buildCity(Infinity); },
      /** Colloca il mezzo sulla via più vicina a (est, nord), diretto verso `heading`. */
      placeAt(e, n, heading = [1, 0], back = 0) {
        const r = network.nearest(e, n, heading);
        driver.place(r.edge, r.dir, Math.max(0, r.s - back));
        return r.edge.name;
      },
      roadWalls, Balconi, Dati, Istanze, Raddrizza, SpondaOvest, Passi, Walker, useVehicle, pause, resume, teleport, pauseMap, Radio, EngineAudio, Forest, Querceto, ForestSound, flight, Volo, Burner, heli, OspreyAudio, VehicleFactory, forestAmount,
      get mode() { return mode; },
      /** Il mezzo disegnato (root, body, animate): per le prove sul tremolio (blocco 4.5). */
      get vehicle() { return car; },
      /** Teletrasporto verso il monumento con quell'id (in pausa). */
      goTo(id) { return teleport({ lm: landmarks.find((l) => l.id === id) }); },
    };
  }

  // Ciclo principale
  const clock = new THREE.Clock();
  let fpsAcc = 0, fpsFrames = 0;
  renderer.setAnimationLoop(() => {
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);   // tetto: niente salti dopo un cambio di scheda
    step(dt);
    buildCity();                                           // dopo step: la camera di questo fotogramma
    if (phase !== 'menu') ui.updateLabels(camera, innerWidth, innerHeight, (mode === 'balloon' || mode === 'osprey') ? 560 : 320, (mode === 'balloon' ? flight.position : mode === 'osprey' ? heli.position : null), CONFIG.balloon.minorLabels);
    Tiles.updateLod(camera);
    Celle.update(camera, sun.target.position, sun.shadow.camera.right);
    Istanze.update(camera, sun.target.position, sun.shadow.camera.right);
    Balconi.update(camera, dt);
    Cascata.update(dt);
    Corvi.update(dt, camera);
    renderer.render(scene, camera);
    if (!CONFIG.debug) quality.tick(raw);
    if (debugEl) {
      fpsAcc += dt; fpsFrames++;
      if (fpsAcc > 0.5) {
        const info = renderer.info.render;
        const subInfo = mode === 'osprey'
          ? `Osprey x=${heli.position.x.toFixed(1)} y=${heli.position.y.toFixed(1)} z=${heli.position.z.toFixed(1)} v=${(heli.speed * 3.6).toFixed(1)} km/h`
          : mode === 'balloon'
          ? `Mongolfiera s=${flight.s.toFixed(1)} y=${flight.position.y.toFixed(1)}`
          : `via ${driver.edge ? driver.edge.name : 'libera'} (${driver.edge ? driver.edge.id : '-'}) s=${driver.s.toFixed(1)}/${driver.edge ? driver.edge.length.toFixed(1) : 0} v=${driver.speed.toFixed(1)}`;
        debugEl.textContent = `fps ${(fpsFrames / fpsAcc).toFixed(0)} · triangoli ${info.triangles} · draw ${info.calls} · ${phase}\n${subInfo}`;
        fpsAcc = 0; fpsFrames = 0;
      }
    }
  });
}

main().catch((err) => {
  console.error(err);
  const status = document.getElementById('status');
  // refactor v2: se mancano i dati lo si dice, invece di dare la colpa a WebGL
  const dati = err?.name === 'DatiMancanti' || err instanceof SyntaxError || err instanceof TypeError && /fetch/i.test(err.message);
  if (status) status.textContent = dati ? `Impossibile caricare i dati del diorama (${err.message}): riprova tra poco.`
    : 'Impossibile avviare il diorama: serve un browser con WebGL.';
});
