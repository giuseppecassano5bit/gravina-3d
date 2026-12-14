// I campi veri a nord-ovest (14/12/2026): appezzamenti, uliveti, vigneti e incolti coi confini della CTR 1:5.000 (GEO.campi).
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { CODEC, GEO } from './dati.js';

/**
 * I poligoni si dipingono una volta in una griglia da PASSO m, due byte per cella: il numero del campo e quanto la cella è
 * lontana dal confine (`_distanze`). La legge lo shader della città (tipo CAMPO con b = 2), quattro letture per pixel: confini
 * netti a qualunque distanza e senza triangoli in più, anche nella versione lontana. È una sola texture da circa 2 MB, fatta
 * qui dal codice. Le ultime righe dicono di ogni campo il tipo, il verso dei solchi e un numero a caso (tinta e coltura sono
 * INDICATIVE: la CTR dice solo «seminativo»).
 * Numero 0: niente (strade, case, canyon); 1: incolto; da 2 in su un campo ciascuno.
 */
const PASSO = 1.5;            // m: lato delle celle della griglia
const Campi = {
  TIPO: { VUOTO: 0, INCOLTO: 1, SEMINATIVO: 2, ULIVETO: 3, VIGNETO: 4 },
  RIGHE: 3, PASSO,
  lista: [], id: null,

  init() {
    const G = GEO.campi;
    if (!G) return;
    const [e0, e1, n0, n1] = G.box, nx = Math.floor((e1 - e0) / this.PASSO), ny = Math.floor((n1 - n0) / this.PASSO), id = new Uint8Array(nx * (ny + this.RIGHE)), r = CODEC.reader(G.dati);
    Object.assign(this, { e0, e1, n0, n1, nx, ny, id });
    this.lista = [{ tipo: 0, ang: 0 }, { tipo: 1, ang: 0 }];
    const [oe, , on] = GEO.meta.area;
    while (!r.done) {
      const tipo = r.int(), gradi = r.int(), m = r.int(), ring = [];
      let x = 0, y = 0;
      for (let k = 0; k < m; k++) { x += r.int(); y += r.int(); ring.push([oe + x * G.q, on + y * G.q]); }
      let k = tipo;
      if (tipo > 1 && this.lista.length < 255) { k = this.lista.length; this.lista.push({ tipo, ang: (gradi * Math.PI) / 180, ring, bb: Plane.bbox(ring) }); }
      this._dipingi(ring, k > 1 || tipo < 2 ? k : 1);
    }
    this.lista.forEach((c, k) => {
      id[ny * nx + k] = c.tipo;
      id[(ny + 1) * nx + k] = Math.round((c.ang / Math.PI) * 180);
      id[(ny + 2) * nx + k] = Math.floor(hash2(k * 7 + 3, k * 13 + 5) * 255.99);
    });
    const T = this.texture = new THREE.DataTexture(this._distanze(), nx, ny + this.RIGHE, THREE.RGFormat, THREE.UnsignedByteType);
    T.unpackAlignment = 1;                               // filtro «nearest» e niente mipmap: sono numeri, non colori
    T.onUpdate = () => { T.image.data = null; };         // già sulla scheda: la copia in memoria non serve più
    T.needsUpdate = true;
  },

  /**
   * I due byte per cella: [numero, distanza dal confine]. La distanza (1–255) viene da quanto il numero della cella prevale nelle
   * 5 × 5 attorno, pesate a campana: interpolata fra le celle passa per zero sul confine vero, non sulla scaletta della griglia.
   */
  _distanze() {
    const { nx, ny, id } = this, out = new Uint8Array(id.length * 2), P = [];
    let tot = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const w = Math.exp(-(a * a + b * b) * 0.45); tot += w; P.push([b * nx + a, w]); }
    for (let k = 0; k < id.length; k++) { out[k * 2] = id[k]; out[k * 2 + 1] = 255; }
    for (let j = 2; j < ny - 2; j++) {
      for (let i = 2, k = j * nx + 2; i < nx - 2; i++, k++) {
        const v = id[k];
        if (id[k - 2] === v && id[k + 2] === v && id[k - 2 * nx] === v && id[k + 2 * nx] === v && id[k - nx - 1] === v && id[k - nx + 1] === v && id[k + nx - 1] === v && id[k + nx + 1] === v) continue;
        let g = 0;
        for (const [d, w] of P) if (id[k + d] === v) g += w;
        out[k * 2 + 1] = Math.max(6, Math.round((2 * g / tot - 1) * 255));
      }
    }
    return out;
  },

  /** Riempie l'anello a righe, sulla griglia (centri delle celle). */
  _dipingi(ring, k) {
    const { e0, n0, nx, ny, id, PASSO: p } = this, bb = Plane.bbox(ring), xs = [];
    for (let j = Math.max(0, Math.floor((bb[2] - n0) / p)); j < Math.min(ny, (bb[3] - n0) / p + 1); j++) {
      const y = n0 + (j + 0.5) * p;
      xs.length = 0;
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [xa, ya] = ring[a], [xb, yb] = ring[b];
        if ((ya > y) !== (yb > y)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
      }
      xs.sort((p, q) => p - q);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - e0) / p - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - e0) / p - 0.5));
        if (i1 >= i0) id.fill(k, j * nx + i0, j * nx + i1 + 1);
      }
    }
  },

  /** Il punto sta nella zona coi campi della CTR? */
  dentro(e, n) { return !!this.id && e >= this.e0 && e < this.e1 && n >= this.n0 && n < this.n1; },
  /** Il campo nel punto: { tipo, ang, ring }, tipo 0 se non c'è niente. */
  at(e, n) {
    if (!this.dentro(e, n)) return this.lista[0] ?? { tipo: 0 };
    return this.lista[this.id[Math.min(this.ny - 1, Math.floor((n - this.n0) / this.PASSO)) * this.nx + Math.min(this.nx - 1, Math.floor((e - this.e0) / this.PASSO))]];
  },
  /** Campo coltivato (seminativo, uliveto, vigneto) nel punto. */
  coltivato(e, n) { return this.at(e, n).tipo > 1; },

  /** Uniform per lo shader della città. */
  uniforms(sh) {
    sh.uniforms.uCampi = { value: this.texture ?? (this._vuota ??= new THREE.DataTexture(new Uint8Array(4), 1, 1)) };
    sh.uniforms.uCampiBox = { value: new THREE.Vector4(this.e0 ?? 0, this.n0 ?? 0, this.nx ?? 0, this.ny ?? 0) };
  },

  /** Dichiarazioni GLSL: `campoIn(en)` = vec4(tipo, verso in radianti, caso 0–1, distanza dal confine: 0 sul confine, 1 dentro). */
  GLSL: `
    uniform highp sampler2D uCampi;
    uniform vec4 uCampiBox;
    vec2 campoCella(ivec2 p) { return floor(texelFetch(uCampi, p, 0).rg * 255.0 + 0.5); }
    // Fra le quattro celle attorno vince il numero più «dentro» (distanza dal confine interpolata): linea netta, niente scaletta.
    vec4 campoIn(vec2 en) {
      vec2 q = (en - uCampiBox.xy) / ${PASSO.toFixed(1)} - 0.5, f = fract(q);
      if (q.x < 0.0 || q.y < 0.0 || q.x >= uCampiBox.z - 1.0 || q.y >= uCampiBox.w - 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
      ivec2 b = ivec2(floor(q));
      vec2 A = campoCella(b), B = campoCella(b + ivec2(1, 0)), C = campoCella(b + ivec2(0, 1)), D = campoCella(b + ivec2(1, 1));
      vec4 k = vec4(A.x, B.x, C.x, D.x), w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * vec4(A.y, B.y, C.y, D.y) / 255.0;
      vec4 s = vec4(dot(w, vec4(equal(k, k.xxxx))), dot(w, vec4(equal(k, k.yyyy))), dot(w, vec4(equal(k, k.zzzz))), dot(w, vec4(equal(k, k.wwww))));
      float m = max(max(s.x, s.y), max(s.z, s.w)), id = s.x >= m ? k.x : s.y >= m ? k.y : s.z >= m ? k.z : k.w;
      int c = int(id), r = int(uCampiBox.w);
      return vec4(campoCella(ivec2(c, r)).x, radians(campoCella(ivec2(c, r + 1)).x), campoCella(ivec2(c, r + 2)).x / 255.0, 2.0 * m - dot(w, vec4(1.0)));
    }
    // solchi o filari ogni "passo" m nel verso a: da 0 a 1, spenti con la distanza
    float campoSolchi(vec2 en, float a, float passo, float lo, float hi) {
      float s = dot(en, vec2(-sin(a), cos(a))) / passo;
      return (1.0 - smoothstep(lo, hi, abs(fract(s) - 0.5) * 2.0)) * (1.0 - smoothstep(0.2, 0.7, fwidth(s)));
    }`,
};

export { Campi };
