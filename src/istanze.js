// Fase 4, blocco 7: istanze (InstancedMesh) per i pezzi molto ripetuti fuori dal centro storico.
import * as THREE from 'three';

/* ═══════════════════════════════════════════════════════════════════════
 * ISTANZE
 *     Pezzi tutti uguali, ripetuti migliaia di volte (balconi delle villette, alberi e ulivi
 *     dei riquadri), che fusi nei riquadri e nelle celle pesavano sulla scheda video 111 byte a
 *     triangolo: qui ogni pezzo è una forma sola più una matrice e due colori per istanza.
 *     - Le istanze stanno in **gruppi** (di solito una cella da 60 m di un riquadro): chi le
 *       aggiunge dice, a ogni fotogramma, se il gruppo è spento, mostrato per intero o solo nella
 *       parte «lontana» (le istanze lontane stanno in testa al gruppo), e se fa ombra.
 *     - A ogni fotogramma si tengono i gruppi accesi che entrano nell'inquadratura (sfera del
 *       gruppo contro il tronco di vista), più quelli fuori vista che fanno ombra dentro il
 *       quadrato delle ombre: i primi si disegnano, gli altri solo nel passaggio delle ombre
 *       (`onBeforeShadow` allarga `count`). Le matrici si ricopiano e si rimandano alla scheda
 *       **solo se l'elenco dei gruppi (o il loro livello) cambia**, e solo per la parte usata.
 *     - Il materiale è quello dei riquadri (stessa luce, nebbia, materia e grana): con
 *       USE_INSTANCING lo shader prende i colori dall'istanza, con la stessa variazione per
 *       faccia di `Tiles.put` (hash2 in interi senza segno a 32 bit nel vertex shader: highp
 *       obbligatorio in GLSL ES 3.00, identico al JavaScript anche sui telefoni) e la stessa
 *       quantizzazione a 16 bit dei colori dei riquadri.
 *     - Nel passaggio delle ombre le istanze dei gruppi che non fanno ombra (per esempio i
 *       riquadri lontani o, sul telefono, fuori dal centro storico) escono dal tronco della luce
 *       (`aOmbra` = 0 nel materiale di profondità).
 *     - Un insieme **scaricabile** (bosco-reale: il bosco fitto) tiene le istanze nel gruppo e non nelle sorgenti comuni:
 *       `togli` le libera col loro riquadro, e con l'ultimo gruppo se ne vanno anche i buffer sulla scheda.
 * ═══════════════════════════════════════════════════════════════════════ */

/**
 * Forma di base per le istanze, dalla geometria `geo` (non indicizzata), con gli attributi che lo shader dei riquadri legge
 * con USE_INSTANCING: `aInfo` (vec4, come nei riquadri) e `aForma` (vec4, un attributo solo: i telefoni ne hanno 16): indice
 * del primo vertice della faccia per la variazione di colore (−1 = nessuna), asse lungo cui aInfo.y è in metri (x = 1, z = 2),
 * spostamento in metri lungo z dopo la scala, tinta (0 = colore dell'istanza, 1 = secondo colore).
 */
function forma(geo, { faccia = true, info = null, asse = null, offZ = null, tinta = null } = {}) {
  const P = geo.attributes.position, n = P.count, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(P.array), 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info ?? new Float32Array(n * 4), 4));
  const F = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) F.set([faccia ? Math.floor(i / 3) * 3 : -1, asse?.[i] ?? 0, offZ?.[i] ?? 0, tinta?.[i] ?? 0], i * 4);
  g.setAttribute('aForma', new THREE.Float32BufferAttribute(F, 4));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Array tipizzati che crescono da soli: le istanze di una forma, in ordine di gruppo. */
class Sorgente {
  constructor(cap = 256) { this.n = 0; this.cap = 0; this.#alloca(cap); }
  #alloca(cap) {
    const nuovo = (C, k, vecchio) => { const a = new C(cap * k); if (vecchio) a.set(vecchio.subarray(0, this.n * k)); return a; };
    this.M = nuovo(Float32Array, 16, this.M); this.A = nuovo(Float32Array, 3, this.A); this.B = nuovo(Float32Array, 4, this.B);
    this.S = nuovo(Uint32Array, 1, this.S);
    this.cap = cap;
  }
  push(r) {
    if (this.n >= this.cap) this.#alloca(this.cap * 2);
    const i = this.n++;
    this.M.set(r.m, i * 16);
    this.A[i * 3] = r.a[0]; this.A[i * 3 + 1] = r.a[1]; this.A[i * 3 + 2] = r.a[2];
    if (r.b) { this.B[i * 4] = r.b[0]; this.B[i * 4 + 1] = r.b[1]; this.B[i * 4 + 2] = r.b[2]; }
    this.B[i * 4 + 3] = r.rail ?? 0;
    this.S[i] = r.seme ?? 0;
  }
}

/** Materiale di profondità per le ombre: le istanze con aOmbra = 0 escono dal tronco della luce. */
function materialeOmbra() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOmbra;\nattribute vec4 aForma;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed.z += aForma.z / length(instanceMatrix[2].xyz);\n#endif')
      .replace('#include <project_vertex>', '#include <project_vertex>\nif (aOmbra < 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);');
  };
  m.customProgramCacheKey = () => 'gravina-istanze-ombra';
  return m;
}

/**
 * Un insieme di istanze con una o più forme (per esempio tronco, chioma e cono degli alberi) che condividono i gruppi.
 * `stato(g, ctx)` dice a ogni fotogramma il livello del gruppo: 0 spento, 1 solo la parte lontana, 2 tutto, 3 tutto tranne la
 * parte lontana (quando da lontano si usano altre forme), +4 se fa ombra. Una forma può avere le sue opzioni: [nome, geometria,
 * { ombra, riceve }].
 */
class Insieme {
  constructor(nome, forme, material, stato, { ombra = true, scaricabile = false } = {}) {
    this.nome = nome;
    this.material = material;
    this.stato = stato;
    this.ombra = ombra;
    this.scaricabile = scaricabile;
    this.prossimo = 0;
    this.parti = forme.map(([n, geo, o]) => ({ nome: `ist-${n}`, geo, fa: o?.ombra ?? true, riceve: o?.riceve ?? true, s: scaricabile ? { n: 0 } : new Sorgente(), mesh: null, cap: 0, main: 0, tot: 0 }));
    this.gruppi = [];
    this.group = new THREE.Group();
    this.group.name = `istanze-${nome}`;
    this.firma = new Int32Array(64);
    this.lung = -1;
    this.scelti = [];
  }

  /** Nuovo gruppo (ancora aperto): `dati` resta a chi lo usa (riquadro, cella…). */
  apri(dati) { return { dati, attesa: this.parti.map(() => []), parti: null, sfera: null }; }

  /** Un'istanza della forma `p` nel gruppo: m = 16 numeri della matrice, a e b = colori [r, g, b], seme e rail per lo shader. */
  metti(g, p, m, a, { b = null, seme = 0, rail = 0, lontano = false } = {}) {
    g.attesa[p].push({ m: Float32Array.from(m), a: [a.r ?? a[0], a.g ?? a[1], a.b ?? a[2]], b: b && [b.r ?? b[0], b.g ?? b[1], b.b ?? b[2]], seme, rail, lontano });
  }

  /** Chiude il gruppo: le istanze vanno nelle sorgenti (prima le lontane), con la sfera che le contiene tutte. */
  chiudi(g) {
    if (Istanze.ripetizione && !this.scaricabile) return null;             // riquadro rifatto dopo lo scarico: le sue istanze ci sono già
    const centri = [];
    g.parti = this.parti.map((P, p) => {
      const L = g.attesa[p], S = this.scaricabile ? new Sorgente(L.length) : P.s, a = S.n;
      if (this.scaricabile) { (g.s ??= [])[p] = S; P.s.n += L.length; }
      const ord = [...L.filter((r) => r.lontano), ...L.filter((r) => !r.lontano)];
      const bs = P.geo.boundingSphere, v = new THREE.Vector3(), M = new THREE.Matrix4();
      for (const r of ord) {
        S.push(r);
        M.fromArray(r.m);
        v.copy(bs.center).applyMatrix4(M);
        centri.push([v.x, v.y, v.z, bs.radius * M.getMaxScaleOnAxis()]);
      }
      return [a, a + L.filter((r) => r.lontano).length, S.n];
    });
    g.attesa = null;
    if (!centri.length) return null;
    const c = centri.reduce((s, q) => [s[0] + q[0] / centri.length, s[1] + q[1] / centri.length, s[2] + q[2] / centri.length], [0, 0, 0]);
    g.sfera = new THREE.Sphere(new THREE.Vector3(...c), Math.max(...centri.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) + q[3])));
    g.id = this.prossimo++;
    this.gruppi.push(g);
    return g;
  }

  /** Insieme scaricabile: via il gruppo con le sue istanze; con l'ultimo anche le mesh e i loro buffer. */
  togli(g) {
    const k = this.gruppi.indexOf(g);
    if (k < 0) return;
    this.gruppi.splice(k, 1);
    this.parti.forEach((P, p) => { P.s.n -= g.s[p].n; });
    g.s = null;
    this.scelti.length = 0;
    this.lung = -1;
    if (this.gruppi.length) return;
    for (const P of this.parti) {
      if (!P.mesh) continue;
      this.group.remove(P.mesh);
      P.mesh.geometry.dispose();
      P.mesh.dispose();
      Object.assign(P, { mesh: null, cap: 0, main: 0, tot: 0 });
    }
  }

  /** La mesh della parte `P` con almeno `need` posti (cresce raddoppiando; la vecchia si libera). */
  #mesh(P, need) {
    if (P.mesh && P.cap >= need) return P.mesh;
    const cap = Math.max(1024, 2 ** Math.ceil(Math.log2(need || 1)));
    if (P.mesh) { this.group.remove(P.mesh); P.mesh.geometry.dispose(); P.mesh.dispose(); }
    const geo = new THREE.BufferGeometry();
    for (const [k, at] of Object.entries(P.geo.attributes)) geo.setAttribute(k, at);
    geo.boundingSphere = P.geo.boundingSphere;
    const ist = (k, n, C = Float32Array) => {
      const at = new THREE.InstancedBufferAttribute(new C(cap * n), n);
      at.setUsage(THREE.DynamicDrawUsage);
      if (C === Uint32Array) at.gpuType = THREE.IntType;
      return at;
    };
    geo.setAttribute('aColoreB', ist('aColoreB', 4));          // secondo colore e codice della ringhiera
    geo.setAttribute('aSeme', ist('aSeme', 1, Uint32Array));
    geo.setAttribute('aOmbra', ist('aOmbra', 1));
    const mesh = new THREE.InstancedMesh(geo, this.material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = ist('instanceColor', 3);
    mesh.name = P.nome;
    mesh.frustumCulled = false;                       // la sfera di tutte le istanze è la mappa intera: si scartano i gruppi qui
    mesh.receiveShadow = P.riceve;
    mesh.castShadow = false;
    mesh.customDepthMaterial = Istanze.ombra ??= materialeOmbra();
    mesh.count = 0;
    mesh.visible = false;
    // nel passaggio delle ombre anche i gruppi fuori vista (in coda), poi di nuovo solo quelli inquadrati
    mesh.onBeforeShadow = () => { mesh.count = P.tot; };
    mesh.onAfterShadow = () => { mesh.count = P.main; };
    this.group.add(mesh);
    Object.assign(P, { mesh, cap });
    this.lung = -1;                                    // mesh nuova: si ricopia tutto
    return mesh;
  }

  /** A ogni fotogramma (vedi la testa del file). Con `tutte` ogni gruppo per intero e in vista (prove: simula). */
  update(ctx, tutte = false) {
    if (!this.gruppi.length) return;
    const F = ctx.frustum, scelti = this.scelti, fuori = [];
    scelti.length = 0;
    let k = 0, ombra = false;
    const segna = (v) => {
      if (k >= this.firma.length) { const f = new Int32Array(this.firma.length * 2); f.set(this.firma); this.firma = f; this.lung = -1; }
      if (this.firma[k] !== v) { this.firma[k] = v; this.lung = -1; }
      k++;
    };
    for (const g of this.gruppi) {
      const s = tutte ? 2 : this.stato(g, ctx), liv = s & 3, fa = (s & 4) !== 0;
      if (!liv) continue;
      if (tutte || F.intersectsSphere(g.sfera)) { scelti.push(g, liv, fa); segna(g.id * 8 + liv * 2 + fa); }
      else if (fa && this.ombra) fuori.push(g, liv, fa);
      ombra ||= fa && this.ombra;
    }
    const main = scelti.length / 3;
    segna(-1);
    for (let i = 0; i < fuori.length; i += 3) { scelti.push(fuori[i], fuori[i + 1], fuori[i + 2]); segna(fuori[i].id * 8 + fuori[i + 1] * 2 + 1); }
    if (k !== this.lung) this.lung = -1;
    if (this.lung !== -1) return;                     // stessi gruppi allo stesso livello: niente da ricopiare né da rimandare
    this.lung = k;
    this.parti.forEach((P, p) => {
      let need = 0;
      const tratto = (i) => { const [a, f, b] = scelti[i].parti[p], liv = scelti[i + 1]; return [liv === 3 ? f : a, liv === 1 ? f : b]; };
      for (let i = 0; i < scelti.length; i += 3) { const [a, z] = tratto(i); need += z - a; }
      if (this.scaricabile && !need && !P.mesh) return;
      const mesh = this.#mesh(P, need), G = mesh.geometry;
      const IM = mesh.instanceMatrix.array, IC = mesh.instanceColor.array, IB = G.attributes.aColoreB.array, IS = G.attributes.aSeme.array;
      const IO = G.attributes.aOmbra.array;
      let n = 0, nMain = 0;
      for (let i = 0; i < scelti.length; i += 3) {
        const [a, z] = tratto(i), m = z - a, S = scelti[i].s?.[p] ?? P.s;
        if (m > 0) {
          IM.set(S.M.subarray(a * 16, z * 16), n * 16);
          IC.set(S.A.subarray(a * 3, z * 3), n * 3);
          IB.set(S.B.subarray(a * 4, z * 4), n * 4);
          IS.set(S.S.subarray(a, z), n);
          IO.fill(scelti[i + 2] ? 1 : 0, n, n + m);
          n += m;
        }
        if (i / 3 + 1 === main) nMain = n;
      }
      if (!main) nMain = 0;
      P.main = nMain; P.tot = n;
      mesh.count = nMain;
      mesh.visible = n > 0;
      mesh.castShadow = ombra && P.fa && n > 0;
      for (const at of [mesh.instanceMatrix, mesh.instanceColor, G.attributes.aColoreB, G.attributes.aSeme, G.attributes.aOmbra]) {
        at.clearUpdateRanges();
        at.addUpdateRange(0, Math.max(1, n) * at.itemSize);
        at.needsUpdate = true;
      }
    });
  }
}

const Istanze = {
  insiemi: [],
  group: new THREE.Group(),
  ombra: null,
  _frustum: new THREE.Frustum(),
  _pv: new THREE.Matrix4(),
  _tutte: false,
  /** Streaming: vero mentre si rifà un riquadro scaricato. */
  ripetizione: false,

  init({ light = false } = {}) {
    this.light = light;
    this.group.name = 'istanze';
  },

  /** Nuovo insieme (vedi `Insieme`): `forme` = [[nome, geometria di `forma`], …]. */
  crea(nome, forme, material, stato, opts) {
    const I = new Insieme(nome, forme, material, stato, opts);
    this.insiemi.push(I);
    this.group.add(I.group);
    return I;
  },

  /**
   * Da chiamare a ogni fotogramma dopo Tiles.updateLod e Celle.update: `fuoco` e `raggio` sono il centro e il mezzo lato del
   * quadrato delle ombre (come per le celle).
   */
  update(camera, fuoco = null, raggio = 90) {
    if (!this.insiemi.length) return;
    camera.updateMatrixWorld();
    this._frustum.setFromProjectionMatrix(this._pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const p = camera.position;
    const ctx = { frustum: this._frustum, e: p.x, n: -p.z, y: p.y, fe: fuoco ? fuoco.x : p.x, fn: fuoco ? -fuoco.z : -p.z, raggio, light: this.light };
    for (const I of this.insiemi) I.update(ctx, this._tutte);
  },

  /** Prove (simula): tutte le istanze per intero, finché non si chiama `tutte(false)`. */
  tutte(si = true) {
    this._tutte = si;
    for (const I of this.insiemi) { I.lung = -1; I.update({ frustum: this._frustum }, si); I.lung = -1; }
  },
};

export { Istanze, forma };
