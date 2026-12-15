// Sezione 7d del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { TAU } from '../util.js';
import { VehicleFactory } from './mezzi.js';

/**
 * 7d. IL V-22 OSPREY (convertiplano militare VTOL):
 * Fusoliera militare aerodinamica cargo in grigio avionico mimetico, abitacolo sfaccettato con vetratura fumé
 * e sonda di rifornimento anteriore, sponson laterali per serbatoi e carrelli tricicli, impennaggio di coda ad H
 * con doppie derive verticali e ali alte con due gondole motore (nacelles) orientabili e due grandi rotori
 * tripala controrotanti che girano veloci in volo.
 */

/** Più pezzi in una geometria sola: [geometria, colore, ruvidezza, metallo]; ruvidezza e metallo restano quelli di ogni pezzo (`aFin`). */
function fondi(pezzi) {
  const pos = [], nor = [], col = [], fin = [], c = new THREE.Color();
  for (const [geo, hex, ruvido, metallo] of pezzi) {
    const g = geo.toNonIndexed(), n = g.attributes.position.count;
    c.set(hex);
    for (const x of g.attributes.position.array) pos.push(x);
    for (const x of g.attributes.normal.array) nor.push(x);
    for (let i = 0; i < n; i++) { col.push(c.r, c.g, c.b); fin.push(ruvido, metallo); }
  }
  const out = new THREE.BufferGeometry();
  for (const [nome, a, k] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['aFin', fin, 2]]) out.setAttribute(nome, new THREE.Float32BufferAttribute(a, k));
  return out;
}

/** Materiale di gondole e rotori: colore, ruvidezza e metallo per vertice. */
function materialeFuso() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFin;\nvarying vec2 vFin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = aFin;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFin;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vFin.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vFin.y;');
  };
  m.customProgramCacheKey = () => 'gravina-osprey';
  return m;
}

VehicleFactory.register('osprey', () => {
  const { Shop, F, fin, M4 } = VehicleFactory;
  const k = new Shop('osprey');
  const G_DARK = fin('#363b42', 0.25, 0.75), G_BODY = fin('#4a5057', 0.2, 0.72), G_BELLY = fin('#5b6169', 0.15, 0.8), G_TRIM = fin('#24272c', 0.15, 0.85);
  const G_GLASS = fin('#14171a', 0.6, 0.15);

  // 1. Fusoliera principale cargo (da z = -3.8 a z = 3.6)
  k.box(2.4, 2.2, 7.4, G_BODY, [0, 1.8, -0.1]);
  // Ventre inferiore rastremato
  k.box(2.2, 0.4, 7.0, G_BELLY, [0, 0.7, -0.1]);

  // 2. Rampa posteriore di carico (da z = -3.8 a z = -7.2, rastremata verso l'alto)
  k.geo(new THREE.BoxGeometry(2.38, 2.18, 3.4), G_BODY, M4([0, 2.4, -5.5], [-0.18, 0, 0], [0.92, 0.68, 1]));

  // 3. Trave di coda (da z = -7.2 a -9.8) e impennaggio
  k.box(1.2, 1.1, 2.8, G_BODY, [0, 3.2, -8.5]);
  // Piano orizzontale di coda a H (largo 6.8 m a y = 4.4, z = -9.6)
  k.box(6.8, 0.18, 1.3, G_BODY, [0, 4.4, -9.6]);
  // Due derive verticali gemelle ad H alle estremità del piano di coda (x = ±3.4, y = 4.4, z = -9.6)
  k.both((s) => {
    k.box(0.16, 2.8, 1.6, G_BODY, [3.4 * s, 4.4, -9.6], [0, 0, -s * 0.05]);
    // Timoni verticali posteriori
    k.box(0.14, 2.6, 0.45, G_TRIM, [3.4 * s, 4.4, -10.3], [0, 0, -s * 0.05]);
    // Pinnette inferiori di stabilizzazione
    k.box(0.12, 0.9, 0.9, G_TRIM, [3.4 * s, 2.6, -9.6]);
  });

  // 4. Muso e cabina di pilotaggio (da z = 3.6 a 7.2)
  k.geo(new THREE.BoxGeometry(2.36, 2.1, 3.2), G_BODY, M4([0, 1.65, 5.0], [0.15, 0, 0], [0.82, 0.85, 1]));
  // Radome anteriore a punta arrotondata
  k.cyl(0.25, 0.7, 1.4, 8, G_DARK, [0, 1.35, 7.1], [Math.PI / 2, 0, 0]);
  // Vetrature cockpit fumé sfaccettate
  k.box(1.9, 0.85, 1.5, G_GLASS, [0, 2.05, 5.2], [0.38, 0, 0]);
  k.both((s) => {
    k.box(0.1, 0.7, 1.4, G_GLASS, [0.95 * s, 1.95, 4.8], [0.1, 0, 0]);
  });
  // Sonda di rifornimento anteriore sul lato destro del muso (come nella foto)
  k.cyl(0.045, 0.045, 2.4, 6, F.graphite, [0.88, 1.45, 7.4], [Math.PI / 2, 0, 0]);
  k.cyl(0.02, 0.06, 0.25, 6, F.steel, [0.88, 1.45, 8.65], [Math.PI / 2, 0, 0]);

  // 5. Sponson laterali (pod aerodinamici per vani carrello e serbatoi sui fianchi bassi)
  k.both((s) => {
    k.box(0.65, 0.95, 5.6, G_DARK, [1.45 * s, 1.25, 0.2]);
    k.geo(new THREE.BoxGeometry(0.65, 0.95, 1.2), G_DARK, M4([1.45 * s, 1.25, 3.2], [0.25, 0, 0]));
    k.geo(new THREE.BoxGeometry(0.65, 0.95, 1.2), G_DARK, M4([1.45 * s, 1.25, -2.8], [-0.25, 0, 0]));
  });

  // 6. Carrelli tricicli (poggiano a terra a y = 0)
  k.cyl(0.05, 0.05, 0.95, 6, F.steel, [0, 0.55, 5.2]);
  k.both((s) => {
    k.geo(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), F.rubber, M4([0.16 * s, 0.24, 5.2], [0, 0, Math.PI / 2]));
  });
  k.both((s) => {
    k.cyl(0.06, 0.06, 1.0, 6, F.steel, [1.45 * s, 0.65, -0.4]);
    for (const dz of [-0.25, 0.25]) {
      k.geo(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 10), F.rubber, M4([1.45 * s, 0.32, -0.4 + dz], [0, 0, Math.PI / 2]));
    }
  });

  // 7. Ali ad ala alta montate sopra la fusoliera a y = 2.95, z = 0.5 (apertura 15.2 m)
  k.box(15.2, 0.36, 2.5, G_BODY, [0, 2.95, 0.5]);
  k.box(2.4, 0.45, 3.4, G_DARK, [0, 3.05, 0.5]);

  // Luci alari di navigazione
  k.box(0.12, 0.08, 0.2, F.blinkL, [-7.6, 2.95, 0.5]); // Sinistra rossa
  k.box(0.12, 0.08, 0.2, F.blinkR, [7.6, 2.95, 0.5]);  // Destra verde
  k.box(0.12, 0.15, 0.15, F.drl, [-3.4, 5.8, -9.6]);   // Stroboscopica bianca

  // 8. Gondole motore basculanti (Nacelles) e rotori mobili. Due mesh per lato (bosco-reale): erano nove, 18 draw call in tutto
  const nacelles = [], rotors = [], materiale = materialeFuso();
  const makeNacelle = (side) => {
    const nacRoot = new THREE.Group();
    nacRoot.position.set(7.6 * side, 2.95, 0.5);

    // Corpo della gondola, presa d'aria frontale e mozzo ogivale: una mesh sola
    const gondola = new THREE.Mesh(fondi([
      [new THREE.CylinderGeometry(0.56, 0.56, 3.8, 10).rotateX(Math.PI / 2).translate(0, 0, 0.3), 0x43494f, 0.72, 0.25],
      [new THREE.TorusGeometry(0.52, 0.08, 4, 10).translate(0, 0, 2.2), 0x222528, 0.8, 0],
      [new THREE.CylinderGeometry(0.12, 0.46, 1.1, 8).rotateX(Math.PI / 2).translate(0, 0, 2.65), 0x1a1c1e, 0.6, 0.4],
    ]), materiale);
    gondola.name = 'gondola';
    gondola.castShadow = true;
    nacRoot.add(gondola);

    // Rotore tripala: le tre pale con le punte gialle in una mesh, che gira attorno al proprio asse z
    const pale = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      pale.push([new THREE.BoxGeometry(0.48, 5.2, 0.05).translate(0, 2.7, 0).rotateZ(a), 0x181a1d, 0.7, 0],
        [new THREE.BoxGeometry(0.48, 0.5, 0.06).translate(0, 5.2, 0).rotateZ(a), 0xc49a2a, 0.5, 0]);
    }
    const rotorGroup = new THREE.Mesh(fondi(pale), materiale);
    rotorGroup.name = 'rotore';
    rotorGroup.castShadow = true;
    rotorGroup.position.set(0, 0, 2.85);
    nacRoot.add(rotorGroup);

    k.extra.push(nacRoot);
    nacelles.push(nacRoot);
    rotors.push({ group: rotorGroup, dir: side });
  };

  makeNacelle(1);
  makeNacelle(-1);

  return k.build({
    dims: { length: 18, width: 26, height: 6.8 },
    shake: 0.003,
    freq: 16,
    extra: (dt, speed, time, L) => {
      const tilt = L.tilt !== undefined ? L.tilt : Math.PI / 2;
      for (const n of nacelles) n.rotation.x = -tilt;
      const rAngle = L.rotorAngle !== undefined ? L.rotorAngle : (time * 28);
      for (const r of rotors) r.group.rotation.z = rAngle * r.dir;
    }
  });
});
