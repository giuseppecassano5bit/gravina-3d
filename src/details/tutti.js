// Details: unisce al nucleo (details/index.js) i metodi dei luoghi (refactor v2, passo 6, generato da tools/spezza.mjs).
import { Details } from './index.js';
import { metodiChiese } from './chiese.js';
import { metodiCattedrale } from './cattedrale.js';
import { metodiSanMichele } from './san-michele.js';
import { metodiPiazzaScacchi } from './piazza-scacchi.js';
import { metodiCentroStorico } from './centro-storico.js';
import { metodiCultura } from './cultura.js';
import { metodiScuole } from './scuole.js';
import { metodiVilla } from './villa.js';
import { metodiVie } from './vie.js';
import { metodiParchi } from './parchi.js';
import { metodiBoscoDaVicino } from './bosco-da-vicino.js';
import { metodiBotromagno } from './botromagno.js';
import { metodiSport } from './sport.js';
import { metodiFiera } from './fiera.js';
import { metodiHortus } from './hortus.js';

/** Aggiunge a Details i metodi dei luoghi, copiando i descrittori (un getter resta un getter). */
const estendi = (...gruppi) => { for (const m of gruppi) Object.defineProperties(Details, Object.getOwnPropertyDescriptors(m)); };

estendi(
  metodiChiese,
  metodiCattedrale,
  metodiSanMichele,
  metodiPiazzaScacchi,
  metodiCentroStorico,
  metodiCultura,
  metodiScuole,
  metodiVilla,
  metodiVie,
  metodiParchi,
  metodiBoscoDaVicino,
  metodiBotromagno,
  metodiSport,
  metodiFiera,
  metodiHortus,
);
