// I campi veri (14/12/2026): appezzamenti, uliveti, vigneti e incolti coi confini della CTR 1:5.000 (GEO.campi), a nord-ovest e a sud.
import * as THREE from 'three';
import { Plane, hash2 } from './util.js';
import { CODEC, GEO } from './dati.js';

/**
 * I poligoni di ogni zona (un rettangolo di GEO.campi) si dipingono una volta in una griglia da PASSO m, due byte per cella: il
 * numero del campo e quanto la cella è lontana dal confine (`_distanze`). La legge lo shader della città (tipo CAMPO con b = 2),
 * quattro letture per pixel: confini netti a qualunque distanza e senza triangoli in più, anche nella versione lontana. Una texture
 * per zona (circa 2 MB a nord-ovest), fatta qui dal codice. Le ultime righe dicono di ogni campo il tipo, il verso dei solchi e un
 * numero a caso (tinta e coltura sono INDICATIVE: la CTR dice solo «seminativo»).
 * Numero 0: niente (strade, case, canyon); 1: incolto; da 2 in su un campo ciascuno (al massimo 253 per zona).
 */
const PASSO = 1.5;            // m: lato delle celle della griglia
const Campi = {
  // 5 e 6: il suolo del cimitero (viali) e le sue aiuole, anche loro della CTR
  // 8–13 solo nel bosco (branch bosco-reale): ghiaia, terra battuta e sterrati, prato, pista, sottobosco, fascia verde del torrente
  TIPO: { VUOTO: 0, INCOLTO: 1, SEMINATIVO: 2, ULIVETO: 3, VIGNETO: 4, VIALI: 5, AIUOLA: 6, FRUTTETO: 7, GHIAIA: 8, TERRA: 9, PRATO: 10, PISTA: 11, BOSCO: 12, GRETO: 13 },
  BOSCO: 2,                     // da questa zona in poi (GEO.campi) sono quelle del bosco: fuori dai poligoni resta il suolo di prima
  RIGHE: 3, PASSO, NIENTE: { tipo: 0, ang: 0 },
  lista: [], zone: [],          // lista: tutti i campi, una zona dopo l'altra; zone: { e0, e1, n0, n1, nx, ny, id, lista, texture }

  init() {
    for (const G of GEO.campi ?? []) {
      const z = this._zona(G);
      this.zone.push(z);
      this.lista.push(...z.lista);
    }
  },

  _zona(G) {
    const [e0, e1, n0, n1] = G.box, nx = Math.floor((e1 - e0) / this.PASSO), ny = Math.floor((n1 - n0) / this.PASSO), id = new Uint8Array(nx * (ny + this.RIGHE)), r = CODEC.reader(G.dati);
    const z = { e0, e1, n0, n1, nx, ny, id, lista: [this.NIENTE, { tipo: 1, ang: 0 }] }, [oe, , on] = GEO.meta.area;
    while (!r.done) {
      const tipo = r.int(), gradi = r.int(), m = r.int(), ring = [];
      let x = 0, y = 0;
      for (let k = 0; k < m; k++) { x += r.int(); y += r.int(); ring.push([oe + x * G.q, on + y * G.q]); }
      let k = tipo;
      if (tipo > 1 && z.lista.length < 255) { k = z.lista.length; z.lista.push({ tipo, ang: (gradi * Math.PI) / 180, ring, bb: Plane.bbox(ring) }); }
      this._dipingi(z, ring, k > 1 || tipo < 2 ? k : 1);
    }
    z.lista.forEach((c, k) => {
      id[ny * nx + k] = c.tipo;
      id[(ny + 1) * nx + k] = Math.round((c.ang / Math.PI) * 180);
      id[(ny + 2) * nx + k] = Math.floor(hash2(k * 7 + 3, k * 13 + 5) * 255.99);
    });
    const T = z.texture = new THREE.DataTexture(this._distanze(z), nx, ny + this.RIGHE, THREE.RGFormat, THREE.UnsignedByteType);
    T.unpackAlignment = 1;                               // filtro «nearest» e niente mipmap: sono numeri, non colori
    T.onUpdate = () => { T.image.data = null; };         // già sulla scheda: la copia in memoria non serve più
    T.needsUpdate = true;
    return z;
  },

  /**
   * I due byte per cella: [numero, distanza dal confine]. La distanza (1–255) viene da quanto il numero della cella prevale nelle
   * 5 × 5 attorno, pesate a campana: interpolata fra le celle passa per zero sul confine vero, non sulla scaletta della griglia.
   */
  _distanze({ nx, ny, id }) {
    const out = new Uint8Array(id.length * 2), P = [];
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
  _dipingi({ e0, n0, nx, ny, id }, ring, k) {
    const p = PASSO, bb = Plane.bbox(ring), xs = [];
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

  _in(e, n, da = 0, a = this.zone.length) { for (let i = da; i < Math.min(a, this.zone.length); i++) { const z = this.zone[i]; if (e >= z.e0 && e < z.e1 && n >= z.n0 && n < z.n1) return z; } return null; },
  /** Il punto sta in una zona coi campi della CTR? */
  dentro(e, n) { return n > -1000 && !!this._in(e, n, 0, this.BOSCO); },
  /** Il punto sta in una delle due zone del bosco (area Quercus con la masseria, vivaio)? */
  nelBosco(e, n) { return n < -1000 && !!this._in(e, n, this.BOSCO); },
  /** Nel bosco, dove la CTR dice che non è bosco né incolto (campi, spiazzi, sterrati, prati): lì niente alberi sparsi. */
  radura(e, n) { if (!this.nelBosco(e, n)) return false; const { tipo } = this.at(e, n); return tipo > 1 && tipo < this.TIPO.BOSCO; },
  /** Il campo nel punto: { tipo, ang, ring }, tipo 0 se non c'è niente. */
  at(e, n) {
    const z = this._in(e, n);
    if (!z) return this.NIENTE;
    return z.lista[z.id[Math.min(z.ny - 1, Math.floor((n - z.n0) / PASSO)) * z.nx + Math.min(z.nx - 1, Math.floor((e - z.e0) / PASSO))]];
  },
  /** Campo coltivato (seminativo, uliveto, vigneto, frutteto) nel punto. */
  coltivato(e, n) { const { tipo } = this.at(e, n); return (tipo > 1 && tipo < 5) || tipo === this.TIPO.FRUTTETO; },

  /** Uniform per lo shader della città: nord-ovest, sud e le due del bosco. */
  uniforms(sh) {
    this._vuota ??= new THREE.DataTexture(new Uint8Array(4), 1, 1);
    ['uCampi', 'uCampiSud', 'uCampiBosco', 'uCampiVivaio'].forEach((nome, i) => {
      const z = this.zone[i];
      sh.uniforms[nome] = { value: z?.texture ?? this._vuota };
      sh.uniforms[`${nome}Box`] = { value: new THREE.Vector4(z?.e0 ?? 0, z?.n0 ?? 0, z?.nx ?? 0, z?.ny ?? 0) };
    });
  },

  /** Dichiarazioni GLSL: `campoIn(en)` = vec4(tipo, verso in radianti, caso 0–1, distanza dal confine: 0 sul confine, 1 dentro). */
  GLSL: `
    uniform highp sampler2D uCampi, uCampiSud, uCampiBosco, uCampiVivaio;
    uniform vec4 uCampiBox, uCampiSudBox, uCampiBoscoBox, uCampiVivaioBox;
    vec2 campoCella(highp sampler2D T, ivec2 p) { return floor(texelFetch(T, p, 0).rg * 255.0 + 0.5); }
    // Fra le quattro celle attorno vince il numero più «dentro» (distanza dal confine interpolata): linea netta, niente scaletta.
    vec4 campoDa(highp sampler2D T, vec4 box, vec2 en) {
      vec2 q = (en - box.xy) / ${PASSO.toFixed(1)} - 0.5, f = fract(q);
      if (q.x < 0.0 || q.y < 0.0 || q.x >= box.z - 1.0 || q.y >= box.w - 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
      ivec2 b = ivec2(floor(q));
      vec2 A = campoCella(T, b), B = campoCella(T, b + ivec2(1, 0)), C = campoCella(T, b + ivec2(0, 1)), D = campoCella(T, b + ivec2(1, 1));
      vec4 k = vec4(A.x, B.x, C.x, D.x), w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * vec4(A.y, B.y, C.y, D.y) / 255.0;
      vec4 s = vec4(dot(w, vec4(equal(k, k.xxxx))), dot(w, vec4(equal(k, k.yyyy))), dot(w, vec4(equal(k, k.zzzz))), dot(w, vec4(equal(k, k.wwww))));
      float m = max(max(s.x, s.y), max(s.z, s.w)), id = s.x >= m ? k.x : s.y >= m ? k.y : s.z >= m ? k.z : k.w;
      int c = int(id), r = int(box.w);
      return vec4(campoCella(T, ivec2(c, r)).x, radians(campoCella(T, ivec2(c, r + 1)).x), campoCella(T, ivec2(c, r + 2)).x / 255.0, 2.0 * m - dot(w, vec4(1.0)));
    }
    vec4 campoBosco(vec2 en) { return en.y < uCampiVivaioBox.y + uCampiVivaioBox.w * ${PASSO.toFixed(1)} && en.x < uCampiVivaioBox.x + uCampiVivaioBox.z * ${PASSO.toFixed(1)} ? campoDa(uCampiVivaio, uCampiVivaioBox, en) : campoDa(uCampiBosco, uCampiBoscoBox, en); }
    vec4 campoIn(vec2 en) { return en.y < -1000.0 ? campoBosco(en) : en.y < uCampiSudBox.y + uCampiSudBox.w * ${PASSO.toFixed(1)} ? campoDa(uCampiSud, uCampiSudBox, en) : campoDa(uCampi, uCampiBox, en); }
    // solchi o filari ogni "passo" m nel verso a: da 0 a 1, spenti con la distanza
    float campoSolchi(vec2 en, float a, float passo, float lo, float hi) {
      float s = dot(en, vec2(-sin(a), cos(a))) / passo;
      return (1.0 - smoothstep(lo, hi, abs(fract(s) - 0.5) * 2.0)) * (1.0 - smoothstep(0.2, 0.7, fwidth(s)));
    }`,
};

export { Campi };
