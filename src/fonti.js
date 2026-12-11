// Fase 4, blocco 1: chi disegna i triangoli dei riquadri. Solo per le misure (`?debug&fonti`, `tools/test/fonti.mjs`):
// senza quel parametro questo modulo non fa niente e il diorama non cambia.
import { TileBuilder } from './riquadri.js';

/** Attrezzi comuni: i loro triangoli restano a chi li chiama (Tiles.put posa alberi, palazzine e arredo). */
const TRASPARENTI = new Set(['Tiles.put']);

/**
 * Pila dei metodi in corso: ogni triangolo dei riquadri prende come «fonte» il metodo più interno che lo sta disegnando
 * (per esempio `Buildings.prism`, `Details.facciata`, `Tiles._terrain`). I raccoglitori (`TileBuilder`) ne tengono le
 * sequenze in `runs` ([primo triangolo, fonte]) e ogni riquadro le conserva in `t.fonti`.
 */
const Fonti = {
  attive: false,
  pila: ['?'],
  get corrente() { return this.pila[this.pila.length - 1]; },

  /** Accende il tracciamento e avvolge i metodi degli oggetti dati ({ nome: oggetto }). Da chiamare prima di costruire. */
  attiva(oggetti) {
    if (this.attive) return;
    this.attive = true;
    TileBuilder.fonti = this;
    for (const [nome, o] of Object.entries(oggetti)) if (o) this.avvolgi(o, nome);
  },

  avvolgi(o, nome) {
    const pila = this.pila;
    for (const k of Object.getOwnPropertyNames(o)) {
      const d = Object.getOwnPropertyDescriptor(o, k);
      if (!d || typeof d.value !== 'function' || k === 'constructor' || !d.writable) continue;
      const f = d.value, et = `${nome}.${k}`;
      if (TRASPARENTI.has(et)) continue;
      o[k] = function (...a) {
        pila.push(et);
        try { return f.apply(this, a); } finally { pila.pop(); }
      };
    }
  },
};

export { Fonti };
