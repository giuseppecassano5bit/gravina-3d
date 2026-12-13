// Landmark .glb (fase 3, blocco E): modelli originali low-poly fatti in Blender (tools/blender/), compressi con Draco,
// al posto di alcuni monumenti procedurali. Il procedurale si disegna sempre: il .glb lo sostituisce solo quando arriva,
// se non ha più triangoli; se manca o non si carica resta il procedurale (un avviso in console).
// Per un monumento nuovo: lo script Blender, una riga in REGISTRO e il metodo di Details che mette in `Details.procedurali`
// { id, mesh, triangoli, matrice } (mesh sua, non fusa nei riquadri; matrice: riferimento del modello, base a y = 0).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { vertexColorMaterial } from './mondo.js';

/** Decoder Draco dal CDN di Three.js, stessa versione dell'import map (niente dipendenze npm). */
const DECODER = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';

/** id del procedurale → file del modello; `?v=` è l'impronta del file, la aggiorna tools/precarica.mjs. */
const REGISTRO = {
  quattrofontane: { file: 'modelli/quattro-fontane.glb?v=e6f217643d' },
  ponte: { file: 'modelli/ponte-acquedotto.glb?v=d6391222d8' },
  cattedrale: { file: 'modelli/cattedrale.glb?v=861d9f51c7' },
  purgatorio: { file: 'modelli/purgatorio.glb?v=24cbd61be0' },
};

const Landmark = {
  REGISTRO,
  /** id → 'attesa' | 'glb' | 'procedurale: motivo' (per le prove e per ?debug). */
  stato: {},
  /** landmark-2: procedurali costruiti fuori da Details (ponte, Cattedrale, Purgatorio), che Details.build aggiunge ai suoi. */
  esterni: [],
  _loader: null,
  _materiale: null,

  loader() {
    if (!this._loader) {
      const draco = new DRACOLoader().setDecoderPath(DECODER);
      this._loader = new GLTFLoader().setDRACOLoader(draco);
    }
    return this._loader;
  },

  /** Materiale dei landmark: luce, nebbia e grana di pietra come il procedurale (rilievo pieno, come nei riquadri). */
  materiale() {
    return (this._materiale ??= vertexColorMaterial({ materia: true, rilievo: 1 }));
  },

  /** Avvia il caricamento dei .glb del registro per i procedurali dati. `?senza-glb` nell'indirizzo lascia il procedurale. */
  carica(procedurali) {
    const senza = new URLSearchParams(location.search).has('senza-glb');
    return Promise.all(procedurali.filter((p) => REGISTRO[p.id]).map((p) => {
      if (senza) { this.stato[p.id] = 'procedurale: ?senza-glb'; return null; }
      this.stato[p.id] = 'attesa';
      return this._uno(p).catch((e) => {
        this.stato[p.id] = `procedurale: ${e.message}`;
        console.warn(`[Landmark] ${p.id}: resta il procedurale (${e.message})`);
      });
    }));
  },

  async _uno({ id, mesh, triangoli, matrice, materiale, montato }) {
    const gltf = await this.loader().loadAsync(REGISTRO[id].file);
    const radice = gltf.scene, vecchi = new Set();
    // landmark-3: il procedurale può essere un gruppo (il Purgatorio: volume e facciata); ombre come la sua prima mesh
    let prima = null;
    mesh.traverse((o) => { if (o.isMesh) prima ??= o; });
    let tri = 0;
    radice.traverse((o) => {
      if (!o.isMesh) return;
      tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      vecchi.add(o.material);
      o.material = materiale ?? this.materiale();   // landmark-2: il ponte tiene il materiale del procedurale
      o.castShadow = prima.castShadow;
      o.receiveShadow = prima.receiveShadow;
    });
    vecchi.forEach((m) => m.dispose());
    if (tri > triangoli) {
      radice.traverse((o) => o.isMesh && o.geometry.dispose());
      throw new Error(`${tri} triangoli contro ${triangoli} del procedurale`);
    }
    if (!mesh.parent) throw new Error('procedurale non in scena');
    radice.name = `${id}-glb`;
    radice.applyMatrix4(matrice);
    // sostituzione: il .glb al posto del procedurale, che esce dalla scena e libera la sua geometria
    // (il materiale è quello condiviso dei riquadri e resta)
    mesh.parent.add(radice);
    mesh.removeFromParent();
    mesh.traverse((o) => o.isMesh && o.geometry.dispose());
    montato?.(radice);   // landmark-2: chi ha costruito il procedurale segue il .glb (ombre, livelli dei riquadri)
    this.stato[id] = 'glb';
    return radice;
  },
};

export { Landmark };
