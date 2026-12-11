// Fase 3, blocco D: materia procedurale. Un solo atlante generato dal codice (niente file), sei strati: rilievo (normale in
// RG), ruvidezza (B) e chiaroscuro (A). Gli shader lo leggono nelle coordinate del mondo, sul piano di ogni faccia: niente
// UV, niente triangoli né draw call in più. I giunti disegnati dagli shader prendono un rilievo dalla loro stessa forma.
import * as THREE from 'three';

/** Strati dell'atlante. */
const MATERIA = { TUFO: 0, INTONACO: 1, PIETRA: 2, ASFALTO: 3, COPPI: 4, ROCCIA: 5 };

const uniforme = { value: null };

/** Value noise periodico (periodo p celle) in [0, 1]. */
function rumore(x, y, p, seme) {
  const h = (i, j) => {
    let v = Math.imul(((i % p) + p) % p + seme * 131, 374761393) ^ Math.imul(((j % p) + p) % p + 7, 668265263);
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * sx, b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * sx;
  return a + (b - a) * sy;
}

/** Somma di ottave sul quadrato [0, 1)²: `base` celle per lato alla prima. */
function fbmT(u, v, base, ottave, seme) {
  let s = 0, a = 1, t = 0;
  for (let k = 0; k < ottave; k++) { const p = base << k; s += a * rumore(u * p, v * p, p, seme + k); t += a; a *= 0.55; }
  return s / t;
}

/** Quota (circa 0…1) e ruvidezza (0…1, 0,5 = quella del materiale) di ogni strato nel punto (u, v). */
const STRATI = [
  // tufo: grana e vacuoli della calcarenite
  { forza: 2.2, f: (u, v) => { const g = fbmT(u, v, 8, 5, 1), buco = Math.max(0, fbmT(u, v, 24, 2, 9) - 0.62) * 2.6; return [g - buco, 0.55 + buco * 0.4]; } },
  // intonaco: ondulazioni larghe e una grana minuta
  { forza: 1.2, f: (u, v) => [fbmT(u, v, 5, 3, 21) * 0.8 + fbmT(u, v, 48, 2, 23) * 0.25, 0.5 + (fbmT(u, v, 4, 2, 27) - 0.5) * 0.5] },
  // pietra calpestata: piana, lucida dove è consumata
  { forza: 1.4, f: (u, v) => { const g = fbmT(u, v, 6, 5, 41); return [g, 0.5 - (fbmT(u, v, 3, 2, 47) - 0.5) * 1.1]; } },
  // asfalto e terra battuta: graniglia
  { forza: 1.6, f: (u, v) => [fbmT(u, v, 40, 3, 61), 0.55 + (fbmT(u, v, 20, 2, 63) - 0.5) * 0.4] },
  // coppi: otto canali per riquadro (u di traverso), file sovrapposte verso l'alto del tetto (v)
  { forza: 2.4, f: (u, v) => {
    const col = Math.floor(u * 8), onda = Math.cos((u * 8 - col - 0.5) * Math.PI), coperto = col % 2 === 0;
    const fila = v * 4 + (coperto ? 0.5 : 0) + rumore(col, 0, 8, 71) * 0.12, s = fila - Math.floor(fila);
    const q = (coperto ? 0.45 + 0.55 * onda : 0.4 - 0.4 * onda) + (1 - s) * 0.22 + fbmT(u, v, 32, 2, 73) * 0.12;
    return [q, 0.45];
  } },
  // roccia: banchi orizzontali di calcarenite, fratture e scabrosità
  { forza: 3.4, f: (u, v) => {
    const storto = v + (fbmT(u, v, 4, 3, 81) - 0.5) * 0.07, banco = Math.abs(((storto * 7) % 1 + 1) % 1 - 0.5) * 2;
    const crepa = 1 - Math.min(1, Math.abs(fbmT(u, v, 6, 4, 85) - 0.5) * 14);
    return [fbmT(u, v, 9, 5, 83) * 0.9 + Math.min(1, banco * 3) * 0.12 - crepa * 0.12, 0.6];
  } },
];

/** Genera l'atlante: 256 px per strato (128 sui telefoni). */
function creaAtlante(light) {
  const S = light ? 128 : 256, dati = new Uint8Array(S * S * 4 * STRATI.length), b = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  STRATI.forEach(({ f, forza }, k) => {
    const q = new Float32Array(S * S), r = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) [q[y * S + x], r[y * S + x]] = f(x / S, y / S);
    let media = 0;
    for (const v of q) media += v;
    media /= q.length;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, o = (k * S * S + i) * 4;
      const dx = (q[y * S + ((x + 1) % S)] - q[y * S + ((x + S - 1) % S)]) * forza * S / 128;
      const dy = (q[((y + 1) % S) * S + x] - q[((y + S - 1) % S) * S + x]) * forza * S / 128;
      const l = Math.hypot(dx, dy, 1);
      dati[o] = b(0.5 - 0.5 * dx / l); dati[o + 1] = b(0.5 - 0.5 * dy / l); dati[o + 2] = b(r[i]); dati[o + 3] = b(0.5 + (q[i] - media) * 0.8);
    }
  });
  const tex = new THREE.DataArrayTexture(dati, S, S, STRATI.length);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = light ? 2 : 4;
  tex.needsUpdate = true;
  return tex;
}

/** Da chiamare una volta, prima del primo fotogramma. */
function initMateria(light) { uniforme.value = creaAtlante(light); }

/**
 * Variabili che il codice di un materiale può impostare (dichiarate in testa al fragment shader):
 * mStrato (−1 = scelto qui da colore e pendenza), mRilievo (0…1) e mAlt (quota in metri dei giunti, per il rilievo).
 */
const DICHIARA = /* glsl */ `
  uniform highp sampler2DArray uMateria;
`;
const PREPARA = /* glsl */ `
  float mStrato = -1.0, mRilievo = 1.0, mAlt = 0.0;
  vec3 mDelta = vec3(0.0);
  float mRuvido = 0.0;
`;
/** Dopo il colore: classe della faccia, lettura dell'atlante sul piano della faccia, chiaroscuro. */
const LEGGI = /* glsl */ `
  {
    vec3 N = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
    float vicino = 1.0 - smoothstep(70.0, 240.0, length(vViewPosition));
    if (mStrato < -0.5) {
      vec3 b = diffuseColor.rgb;
      if (b.r > 2.2 * b.g && b.r > 0.07 && N.y > 0.45 && N.y < 0.985) mStrato = ${MATERIA.COPPI}.0;       // falde rosse
      else if (b.g > b.r) { mStrato = ${MATERIA.ASFALTO}.0; mRilievo *= 0.35; }                            // erba e chiome
      else if (abs(N.y) < 0.35) mStrato = ${MATERIA.TUFO}.0;
      else if (N.y < 0.93) mStrato = ${MATERIA.ROCCIA}.0;                                                  // pendii e pareti
      else mStrato = ${MATERIA.ASFALTO}.0;
    }
    // metri per riquadro, rilievo e chiaroscuro di ogni strato
    float s = mStrato;
    float scala = s < 0.5 ? 2.2 : s < 1.5 ? 3.2 : s < 2.5 ? 2.0 : s < 3.5 ? 1.8 : s < 4.5 ? 1.7 : 8.0;
    float forza = s < 0.5 ? 0.3 : s < 1.5 ? 0.24 : s < 2.5 ? 0.34 : s < 3.5 ? 0.28 : s < 4.5 ? 0.85 : 0.3;
    float ombra = s < 0.5 ? 0.09 : s < 1.5 ? 0.06 : s < 2.5 ? 0.1 : s < 3.5 ? 0.12 : s < 4.5 ? 0.42 : 0.1;
    vec3 T = abs(N.y) > 0.985 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N));
    vec3 B = cross(N, T);
    // la roccia ha i banchi orizzontali: in verticale si legge la quota, non la distanza lungo il pendio
    float v = s > 4.5 && abs(N.y) < 0.985 ? vWPos.y : dot(vWPos, B);
    vec4 m = texture(uMateria, vec3(vec2(dot(vWPos, T), v) / scala, s));
    float k = vicino * mRilievo;
    vec2 n = (m.rg * 2.0 - 1.0) * forza * k;
    mDelta = mat3(viewMatrix) * (normalize(N + T * n.x + B * n.y) - N);
    mRuvido = (m.b - 0.5) * 0.45 * mRilievo;
    diffuseColor.rgb *= 1.0 + (m.a - 0.5) * 2.0 * ombra * k;
    // i giunti in rilievo si spengono ad angoli radenti, dove la derivata a schermo salta e fa i puntini
    mAlt *= vicino * smoothstep(0.35, 0.75, abs(dot(N, normalize(cameraPosition - vWPos))));
  }
`;
const NORMALE = /* glsl */ `
  {
    normal = normalize(normal + mDelta);
    // rilievo dei giunti (bump dalle derivate a schermo della quota, come perturbNormalArb di Three.js)
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dFdx(mAlt) * r1 + dFdy(mAlt) * r2);
    normal = normalize(abs(det) * normal - grad);
  }
`;

/**
 * Aggiunge la materia a uno shader standard di Three.js già dotato del varying `vWPos`. `colore` è il codice (facoltativo)
 * che dà il colore alla faccia e può impostare mStrato, mRilievo e mAlt.
 */
function conMateria(sh, { dichiara = '', colore = '' } = {}) {
  sh.uniforms.uMateria = uniforme;
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\n${DICHIARA}\n${dichiara}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${PREPARA}\n${colore}\n${LEGGI}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + mRuvido, 0.05, 1.0);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMALE}`);
}

export { MATERIA, conMateria, initMateria };
