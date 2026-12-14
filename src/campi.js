// I campi veri a nord-ovest (14/12/2026): appezzamenti, uliveti, vigneti e incolti coi confini della CTR 1:5.000 (GEO.campi).
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { CODEC, GEO } from './dati.js';

/**
 * I poligoni si dipingono una volta in una griglia da 1 m (un byte per cella: il numero del campo). La legge lo shader della
 * città (tipo CAMPO con b = 2): confini netti a qualunque distanza e senza triangoli in più, anche nella versione lontana. La
 * griglia sta in una sola texture da circa 2 MB, fatta qui dal codice. Le ultime righe dicono di ogni campo il tipo, il verso
 * dei solchi e un numero a caso (tinta e coltura sono INDICATIVE: la CTR dice solo «seminativo»).
 * Numero 0: niente (strade, case, canyon); 1: incolto; da 2 in su un campo ciascuno.
 */
const Campi = {
  TIPO: { VUOTO: 0, INCOLTO: 1, SEMINATIVO: 2, ULIVETO: 3, VIGNETO: 4 },
  RIGHE: 3,
  lista: [], id: null,

  init() {
    const G = GEO.campi;
    if (!G) return;
    const [e0, e1, n0, n1] = G.box, nx = e1 - e0, ny = n1 - n0, id = new Uint8Array(nx * (ny + this.RIGHE)), r = CODEC.reader(G.dati);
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
    const T = this.texture = new THREE.DataTexture(id, nx, ny + this.RIGHE, THREE.RedFormat, THREE.UnsignedByteType);
    T.unpackAlignment = 1;                               // filtro «nearest» e niente mipmap: sono numeri, non colori
    T.needsUpdate = true;
  },

  /** Riempie l'anello a righe, sulla griglia da 1 m (centri delle celle). */
  _dipingi(ring, k) {
    const { e0, n0, nx, ny, id } = this, bb = Plane.bbox(ring), xs = [];
    for (let j = Math.max(0, Math.floor(bb[2] - n0)); j < Math.min(ny, bb[3] - n0 + 1); j++) {
      const y = n0 + j + 0.5;
      xs.length = 0;
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [xa, ya] = ring[a], [xb, yb] = ring[b];
        if ((ya > y) !== (yb > y)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
      }
      xs.sort((p, q) => p - q);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil(xs[q] - e0 - 0.5)), i1 = Math.min(nx - 1, Math.floor(xs[q + 1] - e0 - 0.5));
        if (i1 >= i0) id.fill(k, j * nx + i0, j * nx + i1 + 1);
      }
    }
  },

  /** Il punto sta nella zona coi campi della CTR? */
  dentro(e, n) { return !!this.id && e >= this.e0 && e < this.e1 && n >= this.n0 && n < this.n1; },
  /** Il campo nel punto: { tipo, ang, ring }, tipo 0 se non c'è niente. */
  at(e, n) { return this.dentro(e, n) ? this.lista[this.id[Math.floor(n - this.n0) * this.nx + Math.floor(e - this.e0)]] : this.lista[0] ?? { tipo: 0 }; },
  /** Campo coltivato (seminativo, uliveto, vigneto) nel punto. */
  coltivato(e, n) { return this.at(e, n).tipo > 1; },

  /** Uniform per lo shader della città. */
  uniforms(sh) {
    sh.uniforms.uCampi = { value: this.texture ?? (this._vuota ??= new THREE.DataTexture(new Uint8Array(4), 1, 1)) };
    sh.uniforms.uCampiBox = { value: new THREE.Vector4(this.e0 ?? 0, this.n0 ?? 0, this.nx ?? 0, this.ny ?? 0) };
  },

  /** Dichiarazioni GLSL: `campoIn(en)` = vec4(tipo, verso in radianti, caso 0–1, nettezza: 0 sul confine, 1 dentro). */
  GLSL: `
    uniform highp sampler2D uCampi;
    uniform vec4 uCampiBox;
    float campoId(ivec2 p) { return floor(texelFetch(uCampi, p, 0).r * 255.0 + 0.5); }
    // Attorno al punto (5 × 5 celle, pesi a campana) vince il numero che pesa di più: il confine resta una linea netta e non una
    // scaletta da 1 m. Dentro un campo, cioè quasi sempre, basta vedere che sono tutte uguali (9 letture).
    vec4 campoIn(vec2 en) {
      vec2 q = en - uCampiBox.xy, f = fract(q) - 0.5;
      if (q.x < 2.0 || q.y < 2.0 || q.x >= uCampiBox.z - 2.0 || q.y >= uCampiBox.w - 2.0) return vec4(0.0, 0.0, 0.0, 1.0);
      ivec2 b = ivec2(floor(q));
      float id = campoId(b), m = 1.0;
      bool uguali = true;
      for (int i = 0; i < 9; i++) uguali = uguali && campoId(b + 2 * ivec2(i % 3 - 1, i / 3 - 1)) == id;
      if (!uguali) {
        float k[25], w[25], tot = 0.0;
        for (int i = 0; i < 25; i++) {
          ivec2 o = ivec2(i % 5 - 2, i / 5 - 2);
          vec2 d = vec2(o) - f;
          k[i] = campoId(b + o); w[i] = exp(-dot(d, d) * 0.55); tot += w[i];
        }
        m = 0.0;
        for (int i = 6; i < 19; i++) {
          float s = 0.0;
          for (int j = 0; j < 25; j++) if (k[j] == k[i]) s += w[j];
          if (s > m) { m = s; id = k[i]; }
        }
        m /= tot;
      }
      int c = int(id), r = int(uCampiBox.w);
      return vec4(campoId(ivec2(c, r)), radians(campoId(ivec2(c, r + 1))), campoId(ivec2(c, r + 2)) / 255.0, m);
    }
    // solchi o filari ogni "passo" m nel verso a: da 0 a 1, spenti con la distanza
    float campoSolchi(vec2 en, float a, float passo, float lo, float hi) {
      float s = dot(en, vec2(-sin(a), cos(a))) / passo;
      return (1.0 - smoothstep(lo, hi, abs(fract(s) - 0.5) * 2.0)) * (1.0 - smoothstep(0.2, 0.7, fwidth(s)));
    }`,
};

export { Campi };
