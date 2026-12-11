// Sezioni 12, 12b del vecchio index.html unico, divise con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { TAU } from './util.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 12. SCENA, LUCI E CIELO
 * ═══════════════════════════════════════════════════════════════════════ */

/** Direzione del sole (dalla scena verso il sole), nel sistema Three.js. */
const SUN_DIR = (() => {
  const az = THREE.MathUtils.degToRad(CONFIG.sun.azimuthDeg), el = THREE.MathUtils.degToRad(CONFIG.sun.elevationDeg);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
})();

/**
 * Nebbia direzionale (fase 3, blocco D): ambrata verso il sole (il colore di `scene.fog`), malva dalla parte opposta, e un
 * velo in più sul fondo della gravina. Vale per tutti i materiali (si cambiano i chunk di Three.js prima che si compilino);
 * distanze e foschia del Bosco restano quelle di `scene.fog`. I colori qui sono in sRGB: la nebbia si mescola a colore finito.
 */
function nebbiaDirezionale() {
  const sole = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n  varying float vFogDepth;\n  varying vec3 vFogDir;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n  vFogDepth = - mvPosition.z;\n  vFogDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n  varying vec3 vFogDir;');
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  float versoSole = dot( normalize( vFogDir.xz + vec2( 1e-5 ) ), vec2( ${sole.x.toFixed(4)}, ${sole.y.toFixed(4)} ) );
  vec3 nebbia = mix( vec3( 0.722, 0.600, 0.651 ), fogColor, smoothstep( -0.7, 0.8, versoSole ) );
  // gravina: sotto quota -6 m (solo a nord di n = -600, il Bosco no) la foschia sale con la distanza
  float gola = clamp( ( -6.0 - cameraPosition.y - vFogDir.y ) / 30.0, 0.0, 1.0 ) * ( 1.0 - smoothstep( 500.0, 700.0, cameraPosition.z + vFogDir.z ) );
  fogFactor = max( fogFactor, 0.28 * gola * smoothstep( 60.0, 420.0, vFogDepth ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, nebbia, fogFactor );
#endif
`;
}

/**
 * Cielo al tramonto (Golden hour) disegnato su canvas e usato come mappa equirettangolare. Due versioni: lo sfondo della
 * scena (quello che si vede) e, con `ambiente`, la luce d'ambiente di edifici e strade (fase 3, blocco D): dalla parte
 * opposta al sole è azzurro-lavanda e il suolo è meno bruno, così le facce in ombra non virano al marrone.
 */
function createSkyTexture({ ambiente = false } = {}) {
  const W = 1024, H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, '#182444');
  g.addColorStop(0.22, '#2e4170');
  g.addColorStop(0.35, '#68597e');
  g.addColorStop(0.42, '#a06a78');
  g.addColorStop(0.47, '#e88958');
  g.addColorStop(0.50, '#ffc674');
  g.addColorStop(0.53, '#e59d64');
  g.addColorStop(0.66, '#875f42');
  g.addColorStop(1.00, '#3e2c20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const u = Math.atan2(SUN_DIR.z, SUN_DIR.x) / TAU + 0.5;
  if (ambiente) {
    // velo freddo, nullo verso il sole (u) e pieno dalla parte opposta
    for (let x = 0; x < W; x += 8) {
      const lontano = (1 - Math.cos((x / W - u) * TAU)) / 2;
      const velo = ctx.createLinearGradient(0, 0, 0, H);
      velo.addColorStop(0.00, `rgba(120, 150, 215, ${0.35 * lontano})`);
      velo.addColorStop(0.50, `rgba(165, 175, 225, ${0.80 * lontano})`);
      velo.addColorStop(0.60, `rgba(150, 145, 160, ${0.25 + 0.45 * lontano})`);
      velo.addColorStop(1.00, 'rgba(120, 112, 110, 0.45)');
      ctx.fillStyle = velo;
      ctx.fillRect(x, 0, 8, H);
    }
  }
  const v = Math.asin(SUN_DIR.y) / Math.PI + 0.5;
  const sx = u * W, sy = (1 - v) * H;
  for (const ox of [-W, 0, W]) {
    const halo = ctx.createRadialGradient(sx + ox, sy, 8, sx + ox, sy, 380);
    halo.addColorStop(0.00, 'rgba(255, 236, 180, 0.92)');
    halo.addColorStop(0.15, 'rgba(255, 198, 115, 0.60)');
    halo.addColorStop(0.35, 'rgba(255, 155, 75, 0.28)');
    halo.addColorStop(0.65, 'rgba(240, 120, 55, 0.08)');
    halo.addColorStop(1.00, 'rgba(220, 95, 35, 0.00)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    const disc = ctx.createRadialGradient(sx + ox, sy, 0, sx + ox, sy, 13);
    disc.addColorStop(0.00, '#ffffff');
    disc.addColorStop(0.65, '#fff6dc');
    disc.addColorStop(1.00, 'rgba(255, 225, 155, 0)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(sx + ox, sy, 13, 0, TAU); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createScene(renderer, { shadowSize = 2048 } = {}) {
  nebbiaDirezionale();
  const scene = new THREE.Scene();
  const sky = createSkyTexture();
  scene.background = sky;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ambiente = createSkyTexture({ ambiente: true });
  scene.environment = pmrem.fromEquirectangular(ambiente).texture;
  scene.environmentIntensity = 0.58;
  ambiente.dispose();
  pmrem.dispose();
  scene.fog = new THREE.Fog('#e2a16d', CONFIG.city.fogNear, CONFIG.city.fogFar);

  const hemi = new THREE.HemisphereLight('#c9d0e6', '#7a6a58', 0.75);
  const sun = new THREE.DirectionalLight('#ffa958', 3.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.45;
  const cam = sun.shadow.camera;
  Object.assign(cam, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 700 });
  cam.updateProjectionMatrix();
  scene.add(hemi, sun, sun.target);
  return { scene, sun };
}

/** Assi della luce del sole: servono ad agganciare le ombre alla griglia dei texel. */
const SUN_BASIS = (() => {
  const x = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize();
  return { x, y: SUN_DIR.clone().cross(x).normalize() };
})();
const _shadowFocus = new THREE.Vector3();

/**
 * Il riquadro delle ombre (180 m) segue il mezzo. Il centro viene
 * agganciato alla griglia dei texel della mappa d'ombra: così i bordi delle
 * ombre non sfarfallano mentre il mezzo si muove.
 */
function updateSunShadow(sun, focus) {
  const texel = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
  const { x, y } = SUN_BASIS;
  const u = Math.round(focus.dot(x) / texel) * texel, v = Math.round(focus.dot(y) / texel) * texel;
  _shadowFocus.copy(x).multiplyScalar(u).addScaledVector(y, v).addScaledVector(SUN_DIR, focus.dot(SUN_DIR));
  sun.position.copy(_shadowFocus).addScaledVector(SUN_DIR, 300);
  sun.target.position.copy(_shadowFocus);
}

/* ═══════════════════════════════════════════════════════════════════════
 * 12b. QUALITÀ ADATTIVA
 *      La risoluzione di rendering segue gli fps misurati: scende se il
 *      telefono fatica, risale se c'è margine. Su telefoni e tablet si parte
 *      già leggeri (vedi main: niente MSAA su schermi densi, ombre più piccole).
 * ═══════════════════════════════════════════════════════════════════════ */
class Quality {
  constructor(renderer, mobile) {
    this.renderer = renderer;
    this.max = Math.min(devicePixelRatio, 2);
    this.min = Math.min(this.max, mobile ? 0.9 : 1);
    this.ratio = Math.min(this.max, mobile ? 1.5 : 2);
    this.acc = 0;
    this.frames = 0;
    this.warmup = 2;                 // i primi secondi servono a compilare gli shader: non contano
    renderer.setPixelRatio(this.ratio);
  }

  /** Da chiamare a ogni frame con il tempo reale trascorso. */
  tick(dt) {
    if (dt > 0.5) { this.acc = this.frames = 0; return; }   // scheda tornata visibile: si ricomincia
    this.acc += dt;
    this.frames++;
    if (this.acc < 1.5) return;
    const fps = this.frames / this.acc;
    this.acc = this.frames = 0;
    if (this.warmup-- > 0) return;
    const next = fps < 45 ? Math.max(this.min, this.ratio - 0.2) : fps > 58 ? Math.min(this.max, this.ratio + 0.1) : this.ratio;
    if (Math.abs(next - this.ratio) < 0.01) return;
    this.ratio = next;
    this.renderer.setPixelRatio(next);
    this.renderer.setSize(innerWidth, innerHeight);
  }
}

export { Quality, SUN_DIR, createScene, updateSunShadow };
