// Sezione 2 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5a).
import * as THREE from 'three';
import { CONFIG } from './config.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 2. GEOGRAFIA: da latitudine/longitudine a metri locali
 *    Proiezione equirettangolare centrata sulla Cattedrale: su 1 km
 *    l'errore è trascurabile (< 0,1%).
 *    Convenzione Three.js: x = Est, y = quota, z = −Nord.
 * ═══════════════════════════════════════════════════════════════════════ */
const Geo = (() => {
  const { lat: lat0, lon: lon0 } = CONFIG.origin;
  const M_PER_DEG_LAT = 111132;
  const M_PER_DEG_LON = 111320 * Math.cos(THREE.MathUtils.degToRad(lat0));
  return {
    /** @returns {[number, number]} [est, nord] in metri */
    toLocal: (lat, lon) => [(lon - lon0) * M_PER_DEG_LON, (lat - lat0) * M_PER_DEG_LAT],
    /** (est, nord, quota) → vettore mondo Three.js */
    toWorld: (e, n, y = 0, out = new THREE.Vector3()) => out.set(e, y, -n),
  };
})();

export { Geo };
