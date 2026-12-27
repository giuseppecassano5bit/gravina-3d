// Sezione 6e del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5b).
import { Periferia } from './periferia.js';
import * as THREE from 'three';
import { CONFIG, PALETTE } from './config.js';
import { Plane, TAU, angleDiff, clamp, fbm, hash2, lerp } from './util.js';
import { COVER, DATA, Dati, GEO, setteCamere } from './dati.js';
import { Alveo } from './alveo.js';
import { Campi } from './campi.js';
import { Cave } from './cave.js';
import { Cimitero } from './cimitero.js';
import { Tufara } from './tufara.js';
import { Stazione } from './stazione.js';
import { PontiFerro } from './ponti-ferro.js';
import { Pinete } from './pinete.js';
import { Parco } from './parco.js';
import { Muri } from './muri.js';
import { CanyonNord } from './canyon-nord.js';
import { GOLA, Gola, Ravine, Relief, ScalinataMarconi, Terrain, ZONE } from './terreno.js';
import { PONTI_VIE, Sottopassi } from './rete.js';
import { Trincee } from './trincee.js';
import { World } from './mondo.js';
import { MATERIA, conMateria } from './materia.js';
import { Buildings } from './edifici.js';
import { Meninni } from './details/meninni.js';
import { Scacchi } from './details/casino-scacchi.js';
import { Sportland } from './details/sportland.js';
import { Villette } from './details/villette.js';
import { Details } from './details/index.js';
import { FACCIATE } from './details/chiese.js';
import { SCUOLE } from './details/scuole.js';
import { Celle } from './celle.js';
import { Istanze, forma } from './istanze.js';
import { Forest } from './bosco.js';
import { LuoghiBosco } from './luoghi-bosco.js';
import { Querceto } from './querceto.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 6e. LA CITTÀ A RIQUADRI
 *     La zolla è divisa in riquadri da 240 m. Ogni riquadro è una mesh sola
 *     (terreno, vie della città moderna, edifici, alberi, binari, fianco
 *     della zolla), così il frustum culling lavora e le draw call restano
 *     poche. Il terreno ha maglie di 5 m nel centro storico, 15 m in città
 *     e 30 m in campagna; tra maglie diverse i vertici di confine seguono
 *     la maglia più larga (niente fessure). I riquadri del centro storico
 *     si costruiscono subito, gli altri pochi per fotogramma, dal più vicino.
 *     In città finestre, marciapiedi e binari li disegna lo shader: zero
 *     triangoli. Vie, case, finestre, torrini e alberi del centro storico si
 *     preparano prima (builderAt) ed entrano nella mesh del loro riquadro.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Tipi di superficie disegnati dallo shader della città (attributo aInfo.x). */
const SURF = { PLAIN: 0, STREET: 1, ROAD: 2, DIRT: 3, FACADE: 4, SHED: 5, RAIL: 6, SKIRT: 7, OLD: 8, PAVE: 9, ASPH: 10, COBBLE: 11, EARTH: 12, ROMBI: 13, WIN: 14, CONCI: 15, SCUOLA: 16, VILLETTA: 17, RINGHIERA: 18, PARETE: 21, CAMPO: 22, CAPPELLA: 23 };
/** Blocco N1: tipo di superficie dello shader per il codice OSM delle vie del centro storico (edge.surface). */
const PAVING = [SURF.PAVE, SURF.PAVE, SURF.ASPH, SURF.COBBLE, SURF.EARTH, SURF.ROMBI];
/** Blocco 4.5: quanto sballotta il mezzo su ogni superficie del centro storico (l'asfalto niente). */
const ROUGH = { [SURF.PAVE]: 1, [SURF.ASPH]: 0, [SURF.COBBLE]: 1, [SURF.EARTH]: 0.7, [SURF.ROMBI]: 1 };

/**
 * Passaggi a livello con le sbarre: solo quelli confermati. FAL su Via Madonna della Stella (nodo OSM 2718044504): passaggio a raso con
 * sbarre, conferma del committente del 13/12/2026. Gli altri nodi `level_crossing` di OSM (RFI sulla provinciale, −110, 1531; FAL a Botromagno,
 * −339, 240) restano senza sbarre: non verificato.
 */
const BARRIERE = [[-854, 975]];

/**
 * Materiale della città: colori per faccia, come il resto del diorama, più i motivi disegnati
 * dallo shader a costo zero in triangoli. aInfo = [tipo, a, b, c]:
 *  - vie (1 urbana, 2 di campagna, 3 sterrato): a = distanza dal centro con segno, b = mezza
 *    larghezza (+100 con la mezzeria tratteggiata), c = metri percorsi;
 *  - facciate (4 palazzine, 5 capannoni): a = quota del suolo, b = quota del tetto, c = metri lungo
 *    il perimetro più 3100 × il seme dell'edificio (campate e varietà senza derivate);
 *  - binari (6): a = distanza dal centro, b = mezzo scartamento, c = metri percorsi;
 *  - fianco della zolla (7): strati di tufo per quota;
 *  - facciate del centro storico (8, blocco N1): a = quota del suolo nel vertice, b = quota del tetto,
 *    c = metri lungo il muro + 100 × numero del muro: zoccolo in conci, marcapiano, cornicione, pluviali;
 *  - vie del centro storico secondo la superficie OSM (blocco N1): 9 lastre squadrate (chianche), 10 asfalto,
 *    11 ciottoli, 12 terra, 13 lastre a rombi (Piazza Benedetto XIII). a = distanza dal centro, b = mezza
 *    larghezza (negativa: piazze e dischi, il disegno segue le coordinate del mondo), c = metri percorsi;
 *  - finestre e porte del centro storico (14, blocco N1): a, b = metri dal centro dell'apertura, c = codice
 *    (1 porta, 2 ad arco, 4 persiane aperte, 8 porta-finestra del balcone, più 16 × il seme): cornice e
 *    davanzale di pietra, persiane a stecche, portoni a riquadri; fuori dall'arco il pannello sparisce;
 *  - conci di pietra delle facciate delle chiese (15, blocco N3): a = metri lungo il muro, b = altezza e c = larghezza
 *    del concio; file sfalsate coi giunti, i conci alti più di 0,45 m sono a bugnato (giunti larghi e scuri);
 *  - scuole (16, blocco N3): come le facciate (4), ma c = metri lungo il perimetro + 3100 × il codice delle finestre a
 *    nastro (bit: 1 montanti verdi, 2 a gruppi di tre luci, 4 tapparelle mezze abbassate), coi davanzali chiari.
 *  - villette (17, blocco N4b): a = quota del suolo, b = quota della cima del muro, c = campate (una ogni 3 m circa, la
 *    parte frazionaria è la posizione nella campata) + 1000 × codice (bit: 1 fasce ai piani, 2 tapparelle, 4 pluviale
 *    all'inizio del muro, 8 parapetto della terrazza, 16 zoccolo di pietra); la parte frazionaria del tipo (16,55 +
 *    0,028 × k) dice quanti piani dal tetto hanno la porta-finestra del balcone (k mod 8), niente zoccolo (8), garage (16).
 *    Piani da 3 m contati dal tetto; persiane o tapparelle, porte-finestre, zoccolo, pluviali, parapetto con la copertina;
 *  - ringhiere delle villette (18, blocco N4b): a = metri lungo la ringhiera, b = altezza da 0 a 1, c = tipo (0 sbarre
 *    di ferro scuro, 1 verdi, 2 bianche, 3 vetro, 4 muratura); il colore della faccia è il muro dietro, in ombra tra le sbarre
 *    (da 10 a 14 le recinzioni dei giardini: tra le sbarre il colore della faccia così com'è, il verde dietro).
 *  - cappelle del cimitero (23): a = quota del suolo, b = quota della cima, c = metri dal centro del fronte (99: senza porta): porta
 *    scura con la cornice, croce, zoccolo e cornicione.
 * Oltre una certa distanza i motivi si sfumano nel colore medio (niente sfarfallio).
 */
/*
 * Fase 4, blocco 7: lo stesso materiale disegna anche le istanze (src/istanze.js). Con USE_INSTANCING (solo le InstancedMesh:
 * i riquadri e le celle compilano lo shader di sempre) il colore viene dall'istanza: `aForma` (per vertice: faccia, asse, spostamento
 * z, tinta) e `aColoreB` (per istanza: secondo colore e ringhiera; un attributo solo per restare sotto i 16 dei telefoni):
 * la tinta sceglie fra i due colori, e con la faccia ≥ 0 c'è la variazione per faccia di Tiles.put (0,9 + hash2(i, round(e)) · 0,18), con hash2 di util.js in interi
 * senza segno a 32 bit (`aSeme` = imul(round(e), 668265263) già calcolato in JavaScript); poi la quantizzazione a 16 bit dei
 * colori dei riquadri. `aInfo.y` si scala con l'istanza lungo l'asse (le ringhiere misurano in metri), `aInfo.w` viene
 * dalla ringhiera dell'istanza, e lo spostamento z è in metri dopo la scala.
 */
const ISTANZE_VS = `#ifdef USE_INSTANCING
attribute vec4 aForma;      // per vertice: faccia, asse, spostamento z, tinta
attribute vec4 aColoreB;    // per istanza: secondo colore e codice della ringhiera
attribute uint aSeme;
#endif`;
const ISTANZE_COLORE = `#if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
{
  vec3 ist = mix(instanceColor.rgb, aColoreB.rgb, aForma.w);
  if (aForma.x >= 0.0) {
    uint h = (uint(aForma.x) * 374761393u) ^ aSeme;
    h = (h ^ (h >> 13u)) * 1274126177u;
    h = h ^ (h >> 16u);
    ist *= 0.9 + float(h) / 4294967296.0 * 0.18;
  }
  vColor.rgb = floor(clamp(ist, 0.0, 1.0) * 65535.0 + 0.5) / 65535.0;
}
#endif`;
const ISTANZE_INFO = `#ifdef USE_INSTANCING
vInfo.y *= aForma.y > 1.5 ? length(instanceMatrix[2].xyz) : aForma.y > 0.5 ? length(instanceMatrix[0].xyz) : 1.0;
if (aInfo.x > 0.5) vInfo.w = aColoreB.w;
vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#endif`;

function cityMaterial() {
  const v3 = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
  const shutters = PALETTE.shutters.map(v3);
  const helpers = /* glsl */ `
    varying vec4 vInfo;
    varying vec3 vWPos;
    float cityHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float cityNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
      return mix(mix(cityHash(i), cityHash(i + vec2(1.0, 0.0)), u.x), mix(cityHash(i + vec2(0.0, 1.0)), cityHash(i + 1.0), u.x), u.y);
    }
    vec3 cityShutter(float r) { return r < 0.2 ? ${shutters[0]} : r < 0.4 ? ${shutters[1]} : r < 0.6 ? ${shutters[2]} : r < 0.8 ? ${shutters[3]} : ${shutters[4]}; }
  `;
  const body = /* glsl */ `
    float cityKind = floor(vInfo.x + 0.5);
    if (cityKind > 0.5) {
      vec3 c = diffuseColor.rgb;
      vec3 glow = vec3(0.0);
      // materia (fase 3, blocco D): strato dell'atlante per tipo di superficie
      mStrato = cityKind > 22.5 ? ${MATERIA.TUFO}.0 : cityKind > 21.5 ? -1.0 : cityKind > 20.5 ? ${MATERIA.ROCCIA}.0 : cityKind < 3.5 ? ${MATERIA.ASFALTO}.0 : cityKind < 5.5 ? ${MATERIA.INTONACO}.0 : cityKind < 6.5 ? ${MATERIA.ASFALTO}.0
        : cityKind < 7.5 ? ${MATERIA.ROCCIA}.0 : cityKind < 8.5 ? ${MATERIA.TUFO}.0 : cityKind < 9.5 ? ${MATERIA.PIETRA}.0
        : cityKind < 10.5 ? ${MATERIA.ASFALTO}.0 : cityKind < 11.5 ? ${MATERIA.PIETRA}.0 : cityKind < 12.5 ? ${MATERIA.ASFALTO}.0
        : cityKind < 13.5 ? ${MATERIA.PIETRA}.0 : cityKind < 15.5 ? ${MATERIA.TUFO}.0 : ${MATERIA.INTONACO}.0;
      if (cityKind > 13.5 && cityKind < 14.5) mRilievo = 0.0;                    // finestre e portoni: lisci
      if (cityKind > 17.5 && cityKind < 19.5) mRilievo = 0.0;                    // ringhiere
      if (cityKind < 3.5) {
        // Vie: asfalto (o terra battuta), marciapiedi con il cordolo, linee bianche.
        float dash = step(90.0, vInfo.z), hw = vInfo.z - dash * 100.0, lat = abs(vInfo.y), along = vInfo.w;
        float fade = 1.0 - smoothstep(0.08, 0.25, fwidth(lat));
        if (cityKind > 2.5) {
          c = ${v3('#b59a72')} * (0.94 + 0.08 * cityHash(floor(vWPos.xz * 0.7)));
          c = mix(c, ${v3('#9c8260')}, fade * (1.0 - smoothstep(0.15, 0.35, abs(lat - 0.8))));
        } else {
          c = ${v3('#6f6a64')} * (0.95 + 0.07 * cityHash(floor(vWPos.xz * 0.6)));
          float sw = cityKind < 1.5 && hw > 3.0 ? clamp(hw * 0.24, 1.2, 2.2) : 0.0;
          // Estetica 2c: usura sobria dell'asfalto moderno (solo tipi 1 e 2: il centro storico ha i suoi tipi 9–13, i dischi
          // degli incroci hanno hw = 50 e restano puliti). Tutto si spegne con la distanza (vic, da fwidth): dal V-22 niente.
          float cw = hw - sw - (sw > 0.0 ? 0.2 : 0.0), sy = vInfo.y;
          float vic = (1.0 - smoothstep(0.06, 0.3, fwidth(lat))) * step(hw, 40.0), vicL = 1.0 - smoothstep(0.25, 0.9, fwidth(along));
          if (vic > 0.0 && lat < cw) {
            // tracce più scure delle ruote: due per corsia (con due corsie se la carreggiata supera 5 m), a tratti
            float lane = cw > 2.5 ? abs(lat - cw * 0.5) : lat, tr = abs(lane - 0.8);
            c *= 1.0 - 0.09 * vic * (1.0 - smoothstep(0.22, 0.42, tr)) * (0.6 + 0.4 * cityHash(vec2(floor(along / 11.0), floor(sy))));
            // sporco lungo il cordolo
            c = mix(c, ${v3('#625a50')}, 0.3 * vic * (1.0 - smoothstep(0.0, 0.7, cw - lat)));
            // rappezzi: un rettangolo ogni tanto in una griglia di 5 × 2,2 m, un po' più scuro, col bordo sigillato
            vec2 pc = vec2(along / 5.0, sy / 2.2), pk = floor(pc), pf = fract(pc);
            float ph = cityHash(pk + 17.0);
            if (ph < 0.07) {
              vec2 lo = 0.08 + 0.25 * vec2(cityHash(pk + 3.0), cityHash(pk + 5.0)), hi = 0.92 - 0.25 * vec2(cityHash(pk + 7.0), cityHash(pk + 9.0));
              vec2 dd = min(pf - lo, hi - pf) * vec2(5.0, 2.2);                                   // metri dal bordo del rappezzo
              float inP = step(0.0, min(dd.x, dd.y)), orlo = inP * (1.0 - smoothstep(0.03, 0.07, min(dd.x, dd.y)));
              c = mix(c, c * (0.86 + 0.06 * ph / 0.07), inP * vic * vicL);
              c = mix(c, c * 0.78, orlo * vic * vicL);
            }
            // crepe sottili: un segmento storto in una cella su sei (3 × 1,5 m), visibili solo molto da vicino
            vec2 kc = vec2(along / 3.0, sy / 1.5), kk = floor(kc), kf = (fract(kc) - 0.5) * vec2(3.0, 1.5);
            float kh = cityHash(kk + 41.0);
            if (kh < 0.17) {
              float an = kh * 37.0, dl = abs(dot(kf, vec2(-sin(an), cos(an))) + 0.08 * sin(dot(kf, vec2(cos(an), sin(an))) * 6.0 + kh * 50.0));
              float lun = 1.0 - smoothstep(0.7, 1.0, length(kf) / 1.3);
              float fino = 1.0 - smoothstep(0.012, 0.035, max(fwidth(along), fwidth(lat)));
              c = mix(c, c * 0.72, (1.0 - smoothstep(0.012, 0.03, dl)) * lun * fino * vic);
            }
          }
          if (sw > 0.0 && lat > hw - sw) c = ${v3('#cfc6b4')} * (0.96 + 0.06 * step(0.5, fract(along / 1.2)));
          else if (sw > 0.0 && lat > hw - sw - 0.2) c = ${v3('#e4dccb')};
          else if (cityKind > 1.5 && hw > 2.4 && abs(lat - (hw - 0.35)) < 0.09) c = mix(c, ${v3('#e8e2d2')}, fade);
          else if (dash > 0.5 && lat < 0.09 && fract(along / 6.0) < 0.5) c = mix(c, ${v3('#eee8da')}, fade);
          if (sw > 0.0 && hw < 40.0) {
            // Estetica 2c, passo 5: il cordolo smussato (rilievo finto con mAlt: lo spigolo sale di 12 cm verso il marciapiede)
            // e le caditoie a filo del cordolo, una ogni ~25 m per lato, disegnate e lievemente incassate: niente geometria.
            float kb = cw + 0.2;
            mAlt = 0.12 * smoothstep(cw + 0.02, kb - 0.03, lat) - 0.025 * (1.0 - smoothstep(0.0, 0.06, cw - lat)) * step(lat, cw);
            float side = step(0.0, sy), k = floor(along / 25.0), a0 = k * 25.0 + 4.0 + 17.0 * cityHash(vec2(k, side + floor(hw * 10.0)));
            vec2 g = vec2(along - a0, cw - 0.05 - lat);                    // metri dal bordo della caditoia lungo la via e verso il centro
            if (vic > 0.0 && abs(g.x) < 0.42 && g.y > 0.0 && g.y < 0.42) {
              float telaio = 1.0 - step(0.05, min(0.42 - abs(g.x), min(g.y, 0.42 - g.y)));
              float sbarre = step(0.45, fract(g.x / 0.07));
              float fn = 1.0 - smoothstep(0.02, 0.05, fwidth(along));
              c = mix(c, telaio > 0.5 ? ${v3('#56524c')} : mix(${v3('#2c2a28')}, ${v3('#4a4743')}, sbarre * fn), vic);
              mAlt = -0.02 * (1.0 - telaio) * (1.0 - sbarre) * fn * vic;
            }
          }
        }
      } else if (cityKind < 5.5) {
        // Facciate: finestre con le persiane per piano e campata, negozi al piano terra.
        // u = metri lungo il perimetro dell'edificio (più 1000 × seme): niente derivate, niente normali.
        float u = vInfo.w, h = vWPos.y - vInfo.y, below = vInfo.z - vWPos.y, seed = fract(floor(u / 3100.0) * 0.6180339);
        if (cityKind < 4.5) {
          float cu = u / 3.1, fx = fract(cu), fy = h / 3.3, fr = fract(fy), row = floor(fy);
          float lod = 1.0 - smoothstep(0.3, 0.7, max(fwidth(cu), fwidth(fy)));
          float r = cityHash(vec2(floor(cu), row));
          if (below < 0.6) c *= 1.07;                                            // parapetto del terrazzo
          else if (row < 0.5 && h > 0.2) {
            float shop = step(0.1, fx) * step(fx, 0.9) * step(fr, 0.78) * step(0.35, seed);
            float lit = step(r, 0.3);
            c = mix(c, mix(c * 0.93, lit > 0.5 ? ${v3('#f2c07a')} : ${v3('#3a3a3f')}, shop), lod);
            glow = ${v3('#ff9d4a')} * 0.35 * shop * lit * lod;
          } else if (below > 1.2) {
            float win = step(0.3, fx) * step(fx, 0.7) * step(0.24, fr) * step(fr, 0.8);
            float slab = step(0.18, fx) * step(fx, 0.82) * step(0.17, fr) * step(fr, 0.24) * step(0.5, fract(seed * 7.0));
            float lit = step(r, 0.1);
            vec3 w = lit > 0.5 ? ${v3('#f6c47e')} : r < 0.55 ? cityShutter(fract(r * 13.7)) : ${v3('#34343a')};
            c = mix(c, w, win * lod);
            mRilievo = 1.0 - win * lod;
            c = mix(c, c * 1.1, slab * lod);
            glow = ${v3('#ff9d4a')} * 0.45 * win * lit * lod;
          }
          c = mix(c * 0.9, c, lod);
        } else {
          c *= 0.95 + 0.05 * step(0.5, fract(u / 0.9));                          // lamiera ondulata
          if (below > 0.9 && below < 1.7) c = mix(c, ${v3('#4a4c50')}, 0.8);    // finestratura alta
        }
      } else if (cityKind > 5.5 && cityKind < 6.5) {
        // Binari: massicciata, traversine e rotaie.
        float lat = abs(vInfo.y), g = vInfo.z, along = vInfo.w;
        float fade = 1.0 - smoothstep(0.1, 0.3, fwidth(along));
        c = ${v3('#8d8174')} * (0.92 + 0.1 * cityHash(floor(vWPos.xz * 1.5)));
        float sleeper = step(lat, g + 0.45) * step(fract(along / 0.62), 0.38);
        c = mix(c, ${v3('#6b5a48')}, sleeper * fade);
        c = mix(c, ${v3('#3c3a38')}, (1.0 - smoothstep(0.03, 0.09, abs(lat - g))) * max(fade, 0.5));
      } else if (cityKind > 7.5 && cityKind < 8.5) {
        // Facciate del centro storico (blocco N1): zoccolo di conci squadrati che segue il suolo, cimasa,
        // marcapiano ai piani (contati dal tetto, come le finestre), cornicione con l'ombra, pluviali agli angoli.
        float g = vInfo.y, top = vInfo.z, wid = floor(vInfo.w / 100.0 + 0.0005), x = vInfo.w - wid * 100.0;
        float h = vWPos.y - g, below = top - vWPos.y, r = cityHash(vec2(wid, 7.0));
        float lod = 1.0 - smoothstep(0.2, 0.5, max(fwidth(x), fwidth(vWPos.y)));
        vec3 stone = ${v3('#cdb990')} * (0.96 + 0.08 * r);
        float plinth = 0.85 + 0.35 * r;
        if (h < plinth) {
          float row = floor(vWPos.y / 0.42), off = mod(row, 2.0) * 0.5, bx = fract(x / 0.95 + off), by = fract(vWPos.y / 0.42);
          float joint = 1.0 - step(0.05, bx) * step(bx, 0.95) * step(0.07, by) * step(by, 0.93);
          vec3 block = stone * (0.88 + 0.14 * cityHash(vec2(floor(x / 0.95 + off) + wid * 13.0, row)));
          c = mix(stone * 0.9, mix(block, block * 0.72, joint), lod);
          mAlt = -0.018 * joint * lod;
          if (h > plinth - 0.09) c = stone * 1.07;                               // cimasa dello zoccolo
        } else if (below < 0.26 + 0.1 * r) {
          c = stone * 1.1;                                                       // cornicione
        } else if (below < 0.4 + 0.1 * r) {
          c *= mix(1.0, 0.76, lod);                                              // la sua ombra
        } else {
          float fy = (top - 0.6 - vWPos.y) / 3.3, k = floor(fy + 0.5);
          if (r > 0.3 && k >= 1.0 && h > 2.6 && abs(fy - k) * 3.3 < 0.09) c = mix(c, stone * 1.04, lod);   // marcapiano
          if (r < 0.22 && x > 0.25 && x < 0.34) c = mix(c, ${v3('#8b8780')}, lod);                     // pluviale, su un muro ogni 4 o 5
        }
      } else if (cityKind > 8.5 && cityKind < 13.5) {
        // Vie del centro storico (blocco N1), secondo la superficie OSM; tombini radi a metà via.
        float lat = vInfo.y, hw = vInfo.z, along = vInfo.w;
        vec2 p = hw < 0.0 ? vec2(vWPos.x, -vWPos.z) : vec2(along, lat);
        float fade = 1.0 - smoothstep(0.05, 0.18, max(fwidth(p.x), fwidth(p.y)));
        if (cityKind < 9.5) {
          // lastre squadrate (chianche) a file di traverso, sfalsate, coi giunti
          float row = floor(p.x / 0.5), w = 0.55 + 0.35 * cityHash(vec2(row, 9.0));
          float u = (p.y + cityHash(vec2(row, 3.0))) / w, col = floor(u), fu = fract(u), fv = fract(p.x / 0.5);
          float joint = 1.0 - step(0.045, fv) * step(fv, 0.955) * step(0.035, fu) * step(fu, 0.965);
          vec3 st = ${v3('#d8cbaf')} * (0.88 + 0.15 * cityHash(vec2(col, row)));
          c = mix(${v3('#d2c5a8')}, mix(st, st * 0.72, joint), fade);
          mAlt = -0.007 * joint * fade;
        } else if (cityKind < 10.5) {
          c = ${v3('#77726b')} * (0.94 + 0.08 * cityHash(floor(vWPos.xz * 0.5)));                 // asfalto
        } else if (cityKind < 11.5) {
          // ciottoli tondi di calcare, a file sfalsate
          vec2 q = p / 0.22; q.x += 0.5 * mod(floor(q.y), 2.0);
          float d = length(fract(q) - 0.5), r = cityHash(floor(q));
          c = mix(${v3('#bdb197')}, mix(${v3('#9d917a')}, ${v3('#d4c9b0')} * (0.88 + 0.16 * r), 1.0 - smoothstep(0.34, 0.46, d)), fade);
          mAlt = 0.022 * (1.0 - smoothstep(0.15, 0.48, d)) * fade;
        } else if (cityKind < 12.5) {
          c = ${v3('#b49a72')} * (0.93 + 0.09 * cityHash(floor(vWPos.xz * 0.7)));                 // terra battuta
        } else {
          // Piazza Benedetto XIII: lastre chiare in diagonale, con file più scure che disegnano i rombi
          vec2 r = vec2(p.x + p.y, p.x - p.y) * 0.7071 / 0.6, f = fract(r), k = floor(r);
          float joint = 1.0 - step(0.04, f.x) * step(f.x, 0.96) * step(0.04, f.y) * step(f.y, 0.96);
          float band = step(mod(k.x, 7.0), 0.5) + step(mod(k.y, 7.0), 0.5);
          vec3 st = mix(${v3('#e3d8bf')}, ${v3('#c2b398')}, min(band, 1.0)) * (0.92 + 0.1 * cityHash(k));
          c = mix(${v3('#dacfb5')}, mix(st, st * 0.78, joint), fade);
          mAlt = -0.006 * joint * fade;
        }
        if (hw > 1.6 && cityKind < 10.5) {
          float k = floor(along / 70.0), a0 = k * 70.0 + 18.0 + 34.0 * cityHash(vec2(k, floor(hw * 10.0)));
          float rr = length(vec2(along - a0, lat));
          if (rr < 0.34) c = mix(c, rr > 0.29 ? ${v3('#3b3835')} : ${v3('#5a5651')} * (0.9 + 0.2 * step(0.5, fract((along - a0) * 6.0))), fade);   // tombino
        }
      } else if (cityKind > 22.5) {
        // Cappelle del cimitero: porta, cornice e croce al centro di ogni fronte, zoccolo e cornicione (indicativi).
        float h = vWPos.y - vInfo.y, below = vInfo.z - vWPos.y, x = abs(vInfo.w), lod = 1.0 - smoothstep(0.15, 0.5, max(fwidth(vInfo.w), fwidth(vWPos.y)));
        if (below < 0.26) c *= 1.09;
        else if (below < 0.4) c *= mix(1.0, 0.8, lod);
        else if (h < 0.35) c *= 0.84;
        if (h > 0.0 && h < 2.3 && x < 0.78) c = mix(c, c * 1.12, lod);
        if (h > 0.05 && h < 2.1 && x < 0.6) {
          float anta = step(0.03, x) * step(x, 0.54) * step(0.12, h) * step(h, 2.02);
          c = mix(c, mix(${v3('#6d675c')}, ${v3('#3b3c3a')}, anta * lod), 0.35 + 0.6 * lod);
          mRilievo = 0.0;
        }
        float k = h - 2.75;
        if (below > 0.45 && ((x < 0.045 && abs(k) < 0.28) || (abs(k - 0.1) < 0.045 && x < 0.17))) c = mix(c, c * 0.55, lod);
      } else if (cityKind > 21.5) {
        // Campi e uliveti a filari (estetica 2b): a = peso (0 ai margini con città, cigli e boschi, sfuma fra i vertici),
        // b = 1 nei filari degli uliveti (c = angolo dei filari in radianti). Appezzamenti: una griglia ruotata e sfalsata a
        // file, deformata dal rumore (una cella sola per pixel, niente cicli); ogni appezzamento ha un tipo (arato, stoppie,
        // maggese, seminato) e i solchi nel verso di uno dei suoi lati. Toni vicini al colore della faccia (niente scacchiera
        // dall'alto); solchi e bordi d'erba si spengono con la distanza (fwidth), le tinte degli appezzamenti restano a metà.
        vec2 en = vec2(vWPos.x, -vWPos.z);
        float w = clamp(vInfo.y, 0.0, 1.0), px = length(fwidth(en));
        float lod = 1.0 - smoothstep(0.12, 0.45, px), tinta = w * (0.3 + 0.4 * (1.0 - smoothstep(0.5, 3.0, px)));
        vec4 k = vInfo.z > 1.5 ? campoIn(en) : vec4(0.0);
        bool veri = vInfo.z > 1.5 && (vInfo.z < 2.5 || k.x > 0.5);                  // nel bosco (b = 3), fuori dai poligoni, resta il suolo di prima
        if (veri && vInfo.z > 2.5 && (k.x < 1.5 || k.x > 7.5)) {
          // bosco-reale: i suoli della CTR attorno all'area Quercus, alla masseria e al vivaio (src/campi.js, tipi 8–13)
          float grana = cityNoise(en * 0.35) * 0.6 + cityNoise(en * 1.7) * 0.4, macchie = cityNoise(en * 0.06) * 0.6 + cityNoise(en * 0.23) * 0.4, luce = clamp(dot(c, vec3(0.3, 0.5, 0.2)) / vInfo.w, 0.88, 1.12);
          vec3 t;
          if (k.x < 1.5) t = mix(${v3('#a39c5e')}, ${v3('#7f8a48')}, macchie);                        // incolto
          else if (k.x < 8.5) t = ${v3('#ddd3bd')} * (0.94 + 0.1 * grana);                           // ghiaia chiara
          else if (k.x < 9.5) t = mix(${v3('#c2a97f')}, ${v3('#ad946c')}, grana);                    // terra battuta e sterrati
          else if (k.x < 10.5) t = mix(${v3('#87964c')}, ${v3('#6f8541')}, grana);                   // prato
          else if (k.x < 11.5) t = ${v3('#b9b6ae')} * (0.96 + 0.07 * grana);                         // pista
          else if (k.x < 12.5) t = mix(${v3('#6f6a42')}, ${v3('#85764a')}, macchie);                 // sottobosco
          else t = mix(${v3('#5f7a3c')}, ${v3('#7c8c48')}, macchie);                                 // fascia verde del torrente
          c = k.x > 11.5 && k.x < 12.5 ? mix(t * luce, c, 0.55) : t * luce;         // nel bosco il colore della faccia resta a metà (incendi, foglie)
        } else if (veri) {
          // a nord-ovest i campi veri della CTR (src/campi.js): confini netti, un colore e un verso dei solchi per campo;
          // colture e tinte indicative. La faccia presta solo il chiaro e lo scuro (resta il low-poly).
          if (k.x < 1.5) c *= 0.95 + 0.1 * cityNoise(en * 0.3);                   // incolto e margini: i colori della faccia
          else if (k.x > 4.5 && k.x < 6.5) {                                                  // il cimitero: viali chiari e aiuole col cordolo
            float grana = cityNoise(en * 0.35) * 0.6 + cityNoise(en * 1.7) * 0.4;
            vec3 prato = mix(${v3('#7e8a4a')}, ${v3('#98995a')}, grana);
            c = k.x < 5.5 ? ${v3('#cfc5b0')} * (0.95 + 0.08 * grana) : mix(${v3('#e2dac6')}, prato, smoothstep(0.12, 0.2, k.w));
          }
          else {
            float vic = 1.0 - smoothstep(0.5, 3.0, px), luce = clamp(dot(c, vec3(0.3, 0.5, 0.2)) / vInfo.w, 0.9, 1.1);
            float chiazze = cityNoise(en * 0.045) * 0.6 + cityNoise(en * 0.21) * 0.4;
            vec3 t;
            if (k.x < 2.5) {                                               // seminativo
              float fine = 1.0;
              if (k.z < 0.3) { t = mix(${v3('#8b7256')}, ${v3('#98805f')}, k.z / 0.3); fine = 1.0 - 0.2 * campoSolchi(en, k.y, 0.9, 0.25, 0.6); }         // arato
              else if (k.z < 0.58) { t = mix(${v3('#d0b676')}, ${v3('#c4a767')}, (k.z - 0.3) / 0.28); fine = 1.0 - 0.1 * campoSolchi(en, k.y, 0.35, 0.3, 0.6); }   // stoppie
              else if (k.z < 0.8) { t = mix(${v3('#929c50')}, ${v3('#7f9149')}, (k.z - 0.58) / 0.22); fine = 1.0 - 0.12 * campoSolchi(en, k.y, 0.4, 0.3, 0.6); }   // seminato
              else t = mix(${v3('#ada566')}, ${v3('#a39a5c')}, smoothstep(0.35, 0.65, chiazze));                                                                   // maggese
              fine *= 1.0 - 0.07 * campoSolchi(en, k.y, 9.0, 0.06, 0.12);         // le passate del trattore
              t *= fine * (0.96 + 0.08 * chiazze);
            } else if (k.x < 3.5 || k.x > 6.5) {                                  // uliveto (file ogni 8 m) e frutteto (ogni 6): terra lavorata fra le file
              float passo = k.x > 6.5 ? 6.0 : 8.0, sv = dot(en, vec2(-sin(k.y), cos(k.y))) / passo, d = (0.5 - abs(fract(sv) - 0.5)) * passo;
              t = mix(k.x > 6.5 ? ${v3('#869a52')} : ${v3('#8f9459')}, ${v3('#b39a6c')}, smoothstep(1.2, 1.9, d));
            } else {                                                              // vigneto: filari ogni 2,5 m
              t = mix(${v3('#a98d63')}, ${v3('#63773a')}, campoSolchi(en, k.y, 2.5, 0.25, 0.4));
              t = mix(t, ${v3('#86834d')}, smoothstep(0.2, 0.7, px / 2.5));
            }
            // capezzagna d'erba sul confine (circa 1 m), da vicino
            t = mix(t, ${v3('#8b8f52')}, (1.0 - smoothstep(0.25, 0.6, k.w)) * 0.75 * vic);
            c = t * luce;
          }
        } else if (vInfo.z > 0.5 && vInfo.z < 1.5) {
          // filari: strisce di terra lavorata fra le file (ogni 7 m), erba sotto gli ulivi
          float a = vInfo.w, sv = dot(en, vec2(-sin(a), cos(a))) / 7.0, d = (0.5 - abs(fract(sv) - 0.5)) * 7.0;   // metri dal filare
          float terra = smoothstep(1.2, 1.9, d);
          vec3 lavorata = c * ${v3('#e9d2b4')} * 1.08, erba = c * ${v3('#c9d3a0')} * 0.95;
          vec3 f = mix(erba, lavorata, terra);
          float solco = abs(fract(sv * 7.0 / 0.8) - 0.5);                          // solchi paralleli ai filari, ogni 0,8 m
          f *= 1.0 - 0.1 * terra * (1.0 - smoothstep(0.1, 0.3, solco)) * (1.0 - smoothstep(0.15, 0.6, fwidth(sv * 7.0 / 0.8)));
          c = mix(c, f, w * mix(0.35, 0.8, lod));
        } else {
          vec2 q = mat2(0.921, 0.391, -0.391, 0.921) * en / vec2(130.0, 90.0);
          q.x += cityHash(vec2(floor(q.y), 3.7)) * 0.9;                                 // file sfalsate: niente griglia
          q += (vec2(cityNoise(en * 0.006), cityNoise(en * 0.006 + 17.3)) - 0.5) * 0.55;
          vec2 id = floor(q), f = fract(q);
          float h = cityHash(id + 7.3), h2 = cityHash(id + 31.1), h3 = cityHash(id + 53.9);
          // verso dei solchi: lungo uno dei lati dell'appezzamento (ruotato di 23°), con qualche grado di scarto
          float ang = 0.402 + (h2 < 0.5 ? 0.0 : 1.5708) + (h3 - 0.5) * 0.12;
          float s = dot(en, vec2(cos(ang), sin(ang)));
          vec3 t;
          float per, forza;
          if (h < 0.3) { t = mix(c, c * ${v3('#e6c7a6')}, 0.6); per = 0.9; forza = 0.18; }         // terra arata, bruna, solchi fitti
          else if (h < 0.55) { t = mix(c, ${v3('#d8c28a')}, 0.4); per = 0.3; forza = 0.12; }  // stoppie di grano, paglia
          else if (h < 0.78) { t = mix(c, ${v3('#a39f68')}, 0.3); per = 0.0; forza = 0.0; }   // maggese: erba secca a chiazze
          else { t = mix(c, ${v3('#97a25c')}, 0.32); per = 0.22; forza = 0.08; }            // seminato
          t *= 0.95 + 0.1 * h3;
          if (per > 0.0) {
            float r = abs(fract(s / per) - 0.5) * 2.0, aa = 1.0 - smoothstep(0.15, 0.6, fwidth(s / per));
            t *= 1.0 - forza * (1.0 - smoothstep(0.25, 0.55, r)) * aa;
          } else t *= 0.94 + 0.12 * cityNoise(en * 0.21) * lod;
          // bordo d'erba fra gli appezzamenti (circa 1,5 m)
          vec2 m = min(f, 1.0 - f) * vec2(130.0, 90.0);
          float bordo = (1.0 - smoothstep(0.8, 1.8, min(m.x, m.y))) * lod;
          t = mix(t, mix(c, ${v3('#8e9356')}, 0.35), bordo * 0.7);
          c = mix(c, t, mix(tinta, w, lod));
        }
      } else if (cityKind > 20.5) {
        // Pareti di roccia dei cigli, della falesia e della gola (estetica 1): banchi di calcarenite di spessore diverso,
        // appena ondulati, coi giunti più scuri; colature scure dalla cima; base più scura e verdastra (umidità, muschio).
        // Il disegno usa le coordinate del mondo (niente salti fra una faccia e l'altra) e si sfuma con la distanza.
        vec2 xz = vWPos.xz;
        float y = vWPos.y + 0.5 * (cityNoise(xz * 0.02) - 0.5) + 0.25 * (cityNoise(xz * 0.13) - 0.5);
        float fw = fwidth(y), fino = 1.0 - smoothstep(0.25, 0.9, fw), vic = 1.0 - smoothstep(0.35, 1.1, length(fwidth(xz)));
        float banco = floor(y / 4.3), strato = floor(y / 1.15);
        float tono = 0.9 + 0.16 * cityHash(vec2(banco, 3.7)) + 0.06 * (cityHash(vec2(strato, 9.1)) - 0.5) * fino;
        c *= tono;
        float giunto = abs(fract(y / 4.3) - 0.04) * 4.3;                        // in metri dal giunto del banco
        c *= 1.0 - 0.22 * (1.0 - smoothstep(0.08, 0.08 + 1.5 * fw, giunto)) * max(fino, 0.35);
        float pat = smoothstep(0.55, 0.85, cityNoise(xz * 0.03 + vec2(y * 0.04, 0.0)));
        c = mix(c, c * ${v3('#f2dcb8')} * 1.05, pat * 0.55);                  // patina ocra a chiazze
        float col = smoothstep(0.58, 0.9, cityNoise(vec2(xz.x * 0.9 + xz.y * 0.13, xz.y * 0.9 - xz.x * 0.13)));
        float daCima = vInfo.z - vWPos.y, lung = 3.0 + 9.0 * cityHash(floor(xz * 0.9));
        float k = vInfo.z < 900.0 ? 1.0 - smoothstep(0.0, lung, daCima) : 0.35;
        c = mix(c, c * ${v3('#8f877c')}, col * (0.35 + 0.65 * k) * 0.75 * vic);    // colature (da lontano sfumano: niente puntinato)
        float alto = vWPos.y - vInfo.y;
        float base = vInfo.y > -900.0 ? 1.0 - smoothstep(0.0, 4.5, alto) : 0.0;
        c *= 1.0 - 0.3 * base;                                                  // ombra alla base
        c = mix(c, c * ${v3('#b7c49a')}, base * base * 0.6);                    // umidità e muschio al piede
      } else if (cityKind > 19.5) {
        glow = c * vInfo.y;   // prospetti con il campo chiaro: intonaco o pietra chiara che resta chiara anche in ombra
      } else if (cityKind > 17.5) {
        // Ringhiere delle villette (blocco N4b): sbarre ogni 11 cm col corrimano, vetro coi montanti, o muratura con la
        // copertina; tra le sbarre si vede il muro dietro, in ombra.
        float s = vInfo.y, yl = vInfo.z, type = floor(vInfo.w + 0.5), see = step(9.5, type);
        type -= 10.0 * see;                                                      // 10–14: recinzioni, dietro la siepe del giardino
        float lod = 1.0 - smoothstep(0.02, 0.07, fwidth(s));
        vec3 gap = see > 0.5 ? c : c * 0.55, metal = type < 0.5 ? ${v3('#2b2826')} : type < 1.5 ? ${v3('#3f6b45')} : ${v3('#e3e0d8')};
        float rail = step(0.92, yl) + step(yl, 0.06);
        if (type > 3.5) {
          c = c * 1.02;
          if (yl > 0.9) c = ${v3('#ece8de')};                                   // copertina
        } else if (type > 2.5) {
          float post = step(abs(fract(s / 1.1) - 0.5), 0.025);
          c = mix(gap, ${v3('#a9bcc2')}, 0.55);
          c = mix(c, ${v3('#9a9da0')}, max(step(0.93, yl), post * lod));
        } else {
          float bar = step(abs(fract(s / 0.11) - 0.5), 0.1);
          c = mix(mix(gap, metal, 0.32), mix(gap, metal, max(bar, rail)), lod);
          c = mix(c, metal, rail);
        }
      } else if (cityKind > 16.5) {
        // Villette (blocco N4b): intonaco dell'unità (colore della faccia), zoccolo, piani da 3 m contati dal tetto con le
        // finestre (persiane o tapparelle) o le porte-finestre dei balconi, garage al piano terra, pluviale tra le unità,
        // parapetto della terrazza con la copertina. Varietà per unità dal colore del muro.
        float xc = floor((vInfo.x - 16.55) / 0.028 + 0.5), wc = floor(vInfo.w / 1000.0 + 0.0005), bay = vInfo.w - wc * 1000.0;
        float nBalc = mod(xc, 8.0), noZoc = mod(floor(xc / 8.0), 2.0), garage = mod(floor(xc / 16.0), 2.0);
        float bands = mod(wc, 2.0), tapp = mod(floor(wc / 2.0), 2.0), pluv = mod(floor(wc / 4.0), 2.0), par = mod(floor(wc / 8.0), 2.0), stoneZ = mod(floor(wc / 16.0), 2.0);
        float g = vInfo.y, top = vInfo.z, h = vWPos.y - g, below = top - vWPos.y;
        float d = (below - par) / 3.0, row = floor(d), lh = (1.0 - (d - row)) * 3.0;          // lh: 0 al pavimento, 3 al soffitto
        float fx = fract(bay), bi = floor(bay), bottom = top - par - (row + 1.0) * 3.0;
        float lod = 1.0 - smoothstep(0.3, 0.7, max(fwidth(bay), fwidth(d)));
        float hue = fract(c.r * 31.7 + c.g * 17.3 + c.b * 11.1), r = cityHash(vec2(bi + floor(top * 7.0), row + floor(g)));
        vec3 shut = hue < 0.3 ? ${v3('#4f7a4a')} : hue < 0.55 ? ${v3('#6b4a33')} : hue < 0.8 ? ${v3('#8e9093')} : ${v3('#e9e6df')};
        vec3 wallc = c;
        if (par > 0.5 && below < 1.0) {
          c = wallc * 1.03;
          if (below < 0.07) c = ${v3('#ece8de')};                               // copertina del parapetto
          else if (below > 0.93) c = wallc * 0.9;                                // ombra della soletta del tetto
        } else if (noZoc < 0.5 && h < 0.85) {
          if (stoneZ > 0.5) {                                                    // zoccolo di lastre di pietra
            float bx = fract(bay * 4.0 + 0.5 * step(0.42, h)), by = fract(h / 0.42);
            float joint = 1.0 - step(0.03, bx) * step(bx, 0.97) * step(0.06, by) * step(by, 0.94);
            c = mix(${v3('#c9c1b0')}, mix(${v3('#cfc6b4')}, ${v3('#9d968a')}, joint), lod);
          } else c = mix(wallc * 0.58, ${v3('#7f7466')}, 0.45);                  // zoccolo intonacato scuro
          if (h > 0.78) c = ${v3('#e6e1d6')};                                    // cimasa
        } else if (bottom > g - 3.0) {
          float ground = step(bottom, g + 2.0), door = step(row + 0.5, nBalc) * (1.0 - ground);
          float x0 = door > 0.5 ? 0.31 : 0.33, x1 = 1.0 - x0, y0 = door > 0.5 ? 0.04 : 0.95, y1 = 2.35;
          float inW = step(x0, fx) * step(fx, x1) * step(y0, lh) * step(lh, y1);
          float frame = step(x0 - 0.03, fx) * step(fx, x1 + 0.03) * step(y0 - 0.04, lh) * step(lh, y1 + 0.05) * (1.0 - inW);
          float sill = (1.0 - door) * step(x0 - 0.05, fx) * step(fx, x1 + 0.05) * step(0.86, lh) * step(lh, 0.95);
          float gar = garage * ground * step(mod(bi, 2.0), 0.5) * step(0.12, fx) * step(fx, 0.88) * step(0.02, h) * step(h, 2.3);
          vec3 w = c;
          if (bands > 0.5 && lh < 0.16) w = wallc * 1.06;                        // fascia della soletta a ogni piano
          if (pluv > 0.5 && bay < 0.045) w = ${v3('#a6a39c')};                   // pluviale tra le unità
          if (inW > 0.5) mRilievo = 1.0 - lod;
          if (gar > 0.5) {
            w = ${v3('#cfccc4')} * (1.0 - 0.1 * step(0.5, fract(h / 0.3)));          // portone sezionale del garage
          } else if (inW > 0.5) {
            float lit = step(0.93, r), q = (lh - y0) / (y1 - y0);
            vec3 glass = lit > 0.5 ? ${v3('#f6c47e')} : ${v3('#353a40')};
            if (tapp > 0.5) {
              float down = 0.15 + 0.7 * fract(r * 7.3);                           // tapparella abbassata da sopra
              w = q > 1.0 - down ? ${v3('#d6d2c8')} * (1.0 - 0.12 * step(0.5, fract(lh / 0.05))) : glass;
            } else if (r < 0.45) {
              w = shut * (1.0 - 0.18 * step(0.62, fract(lh / 0.07)));             // persiane chiuse a stecche
              if (abs(fx - 0.5) < 0.012) w = shut * 0.7;
            } else w = glass;
            if (abs(fx - 0.5) < 0.01 || (door < 0.5 && abs(q - 0.68) < 0.012)) w = ${v3('#e2ded6')};   // telaio
            glow = ${v3('#ff9d4a')} * 0.4 * lit * lod * (tapp > 0.5 ? step(q, 0.3) : 1.0);
          } else if (frame > 0.5) {
            w = ${v3('#e7e3da')};                                                 // cornice
          } else if (sill > 0.5) {
            w = ${v3('#efece4')};                                                 // davanzale di marmo
          } else if (tapp < 0.5 && r > 0.45 && r < 0.8 && lh > y0 && lh < y1 && (abs(fx - x0 + 0.09) < 0.08 || abs(fx - x1 - 0.09) < 0.08)) {
            w = shut * (1.0 - 0.18 * step(0.62, fract(lh / 0.07)));               // persiane aperte ai lati
          }
          c = mix(wallc * 0.95, w, lod);
        }
      } else if (cityKind > 15.5) {
        // Scuole (blocco N3): finestre a nastro per piano (3,4 m), vetri coi montanti ogni 1,25 m e il davanzale chiaro.
        float k = floor(vInfo.w / 3100.0 + 0.0005), x = vInfo.w - k * 3100.0, h = vWPos.y - vInfo.y, below = vInfo.z - vWPos.y;
        float green = mod(k, 2.0), groups = mod(floor(k / 2.0), 2.0), shut = mod(floor(k / 4.0), 2.0);
        float fy = h / 3.4, fr = fract(fy), px = x / 1.25, fx = fract(px);
        float lod = 1.0 - smoothstep(0.3, 0.7, max(fwidth(px), fwidth(fy)));
        float pier = groups * step(2.5, mod(floor(px), 4.0));
        if (below > 0.8 && h > 0.5) {
          float band = step(0.33, fr) * step(fr, 0.72) * (1.0 - pier), sill = step(0.29, fr) * step(fr, 0.33) * (1.0 - pier);
          float mull = 1.0 - step(0.05, fx) * step(fx, 0.95) * step(0.36, fr) * step(fr, 0.69);
          vec3 glass = ${v3('#4d5b68')} * (0.85 + 0.3 * cityHash(vec2(floor(px), floor(fy))));
          if (shut > 0.5 && fr > 0.58) glass = ${v3('#cbc8be')} * (1.0 - 0.12 * step(0.5, fract((fr - 0.58) * 40.0)));   // tapparelle
          c = mix(c, mix(glass, green > 0.5 ? ${v3('#4f7f4b')} : ${v3('#3a3d41')}, mull), band * lod);
          c = mix(c, c * 1.12 + 0.03, sill * lod);
        }
        c = mix(c * 0.92, c, lod);
      } else if (cityKind > 14.5) {
        // Conci squadrati delle facciate delle chiese (blocco N3): file sfalsate coi giunti, un po' di varietà per concio;
        // i conci alti (bugnato) hanno i giunti più larghi e più scuri.
        float x = vInfo.y, bh = vInfo.z, bw = vInfo.w, rus = step(0.45, bh);
        float row = floor(vWPos.y / bh), off = mod(row, 2.0) * 0.5, u = x / bw + off;
        float bx = fract(u), by = fract(vWPos.y / bh), jw = (0.022 + 0.03 * rus) / bw, jh = (0.022 + 0.03 * rus) / bh;
        float joint = 1.0 - step(jw, bx) * step(bx, 1.0 - jw) * step(jh, by) * step(by, 1.0 - jh);
        float lod = 1.0 - smoothstep(0.2, 0.5, max(fwidth(u), fwidth(vWPos.y / bh)));
        vec3 block = c * (0.93 + 0.1 * cityHash(vec2(floor(u), row)));
        c = mix(c, mix(block, c * (0.85 - 0.17 * rus), joint), lod);
        mAlt = -(0.015 + 0.03 * rus) * joint * lod;
      } else if (cityKind > 13.5) {
        // Finestre e porte del centro storico (blocco N1): cornice di pietra, davanzale, persiane o portone.
        float x = vInfo.y, y = vInfo.z, code = vInfo.w, seed = floor(code / 16.0) / 64.0;
        float door = mod(code, 2.0), arch = mod(floor(code / 2.0), 2.0), open = mod(floor(code / 4.0), 2.0), tall = mod(floor(code / 8.0), 2.0);
        float hw = door > 0.5 ? 0.6 : 0.475, hh = door > 0.5 || tall > 0.5 ? 1.2 : 0.675, ax = abs(x);
        float lod = 1.0 - smoothstep(0.03, 0.09, max(fwidth(x), fwidth(y)));
        vec3 frame = ${v3('#e6d9bc')} * (0.95 + 0.08 * seed), wood = c;
        if (arch > 0.5 && y > hh - hw) {                                         // lunetta: fuori dall'arco niente pannello
          float r = length(vec2(x, y - (hh - hw)));
          if (r > hw + 0.17) discard;
          if (r > hw) { c = frame; }
          else c = mix(wood * 0.8, ${v3('#2e2b28')}, step(0.5, fract(atan(y - (hh - hw), x) * 1.6)) * 0.6);   // raggiera della lunetta
        } else if (ax > hw || y > hh) {
          c = frame;                                                              // cornice
        } else if (y < -hh) {
          c = frame * 1.06;                                                       // davanzale o soglia
        } else if (door > 0.5) {
          // portone in legno a riquadri, con la battuta al centro
          float px = fract((x + hw) / (hw * 2.0) * 2.0), py = fract((y + hh) / 0.66);
          float inset = step(0.14, px) * step(px, 0.86) * step(0.14, py) * step(py, 0.86);
          c = wood * mix(1.0, 0.82, inset * lod);
          if (ax < 0.025) c = wood * 0.6;
        } else if (open > 0.5 && tall < 0.5) {
          c = ${v3('#2f3133')};                                                   // vetri scuri e telaio
          if (ax < 0.03 || abs(y - hh * 0.25) < 0.025) c = frame * 0.9;
        } else {
          // persiane chiuse a due ante, a stecche orizzontali
          c = wood * (1.0 - 0.18 * step(0.62, fract((y + hh) / 0.07)) * lod);
          if (ax < 0.02) c = wood * 0.65;
        }
      } else if (cityKind > 6.5 && cityKind < 7.5) {
        // Fianco della zolla: strati di tufo ogni 5 m.
        float b = mod(floor((vWPos.y - ${CONFIG.terrain.baseY.toFixed(1)}) / 5.0), 4.0);
        c = (b < 0.5 ? ${v3(PALETTE.skirt[0])} : b < 1.5 ? ${v3(PALETTE.skirt[1])} : b < 2.5 ? ${v3(PALETTE.skirt[2])} : ${v3(PALETTE.skirt[3])}) * 0.82;
      }
      diffuseColor.rgb = c;
      totalEmissiveRadiance += glow;
    }
  `;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aInfo;\nvarying vec4 vInfo;\nvarying vec3 vWPos;\n${ISTANZE_VS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed.z += aForma.z / length(instanceMatrix[2].xyz);\n#endif')
      .replace('#include <color_vertex>', `#include <color_vertex>\n${ISTANZE_COLORE}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvInfo = aInfo;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${ISTANZE_INFO}`);
    Campi.uniforms(sh);
    conMateria(sh, { dichiara: helpers + Campi.GLSL, colore: body });
  };
  mat.customProgramCacheKey = () => 'gravina-citta';
  return mat;
}

/**
 * Raccoglitore di triangoli per un riquadro, su array tipizzati che crescono da soli:
 * posizione, colore (16 bit), normale di faccia (8 bit) e aInfo.
 * `tri` accetta come TriBuilder [x, y, z], THREE.Color; `out` orienta la faccia.
 */
class TileBuilder {
  /** Fase 4, blocco 1: con `?debug&fonti` il tracciatore di `src/fonti.js`; altrimenti null e nessun costo. */
  static fonti = null;
  /** Nuova sequenza di triangoli della stessa fonte, se la fonte cambia (solo col tracciatore acceso). */
  #segna(et) {
    const r = (this.runs ??= []);
    if (!r.length || r[r.length - 1][1] !== et) r.push([this.n, et]);
  }
  constructor(cap = 2048) {
    this.n = 0;
    this.pos = new Float32Array(cap * 9);
    this.col = new Uint16Array(cap * 9);
    this.info = new Float32Array(cap * 12);
  }
  #grow() {
    const grow = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
    this.pos = grow(this.pos); this.col = grow(this.col); this.info = grow(this.info);
  }
  /**
   * Triangolo; con `out` (vettore mondo) la faccia viene girata verso quella direzione.
   * `info`: null, 4 valori per tutti i vertici o 12 (uno per vertice).
   */
  tri(a, b, c, color, info = null, out = null) {
    if (TileBuilder.fonti) this.#segna(TileBuilder.fonti.corrente);
    let ib = 4, ic = 8;
    if (out) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      if ((uy * wz - uz * wy) * out[0] + (uz * wx - ux * wz) * out[1] + (ux * wy - uy * wx) * out[2] < 0) { [b, c] = [c, b]; [ib, ic] = [8, 4]; }
    }
    if ((this.n + 1) * 9 > this.pos.length) this.#grow();
    const p = this.n * 9, q = this.n * 12, P = this.pos, I = this.info;
    P[p] = a[0]; P[p + 1] = a[1]; P[p + 2] = a[2];
    P[p + 3] = b[0]; P[p + 4] = b[1]; P[p + 5] = b[2];
    P[p + 6] = c[0]; P[p + 7] = c[1]; P[p + 8] = c[2];
    const r = Math.round(clamp(color.r, 0, 1) * 65535), g = Math.round(clamp(color.g, 0, 1) * 65535), bl = Math.round(clamp(color.b, 0, 1) * 65535);
    for (let k = 0; k < 3; k++) { this.col[p + k * 3] = r; this.col[p + k * 3 + 1] = g; this.col[p + k * 3 + 2] = bl; }
    if (!info) I.fill(0, q, q + 12);
    else if (info.length === 4) for (let k = 0; k < 12; k++) I[q + k] = info[k % 4];
    else for (let k = 0; k < 4; k++) { I[q + k] = info[k]; I[q + 4 + k] = info[ib + k]; I[q + 8 + k] = info[ic + k]; }
    this.n++;
  }
  /** Quadrilatero; `info` come in `tri`, oppure 16 valori (uno per vertice). */
  quad(a, b, c, d, color, info = null, out = null) {
    if (info && info.length === 16) {
      this.tri(a, b, c, color, info.slice(0, 12), out);
      this.tri(a, c, d, color, [...info.slice(0, 4), ...info.slice(8, 16)], out);
    } else { this.tri(a, b, c, color, info, out); this.tri(a, c, d, color, info, out); }
  }
  /** Aggiunge una geometria di Three.js (anche indicizzata) con un colore unico. */
  addGeometry(geo, color, info = null) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position;
    for (let i = 0; i < P.count; i += 3) this.tri([P.getX(i), P.getY(i), P.getZ(i)], [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)], [P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2)], color, info);
  }
  /** Accoda i triangoli di un altro raccoglitore (gli strati del centro storico preparati prima del riquadro). */
  append(o) {
    if (TileBuilder.fonti && o.n) {
      const r = (this.runs ??= []);
      for (const [s, et] of o.runs ?? [[0, '?']]) if (s < o.n) r.push([this.n + s, et]);
    }
    while ((this.n + o.n) * 9 > this.pos.length) this.#grow();
    this.pos.set(o.pos.subarray(0, o.n * 9), this.n * 9);
    this.col.set(o.col.subarray(0, o.n * 9), this.n * 9);
    if (o.info) this.info.set(o.info.subarray(0, o.n * 12), this.n * 12);
    else for (let v = 0, q = this.n * 12; v < o.n * 3; v++, q += 4) {      // strato tenuto in memoria: aInfo a tabella (stringi)
      const k = o.infoI[v] * 4;
      for (let c = 0; c < 4; c++) this.info[q + c] = o.infoT[k + c];
    }
    this.n += o.n;
  }
  /**
   * Per gli strati tenuti in memoria (Tiles._finish): taglia gli array sulla misura vera. aInfo (4 numeri a vertice) si ripete
   * molto: si tiene una volta per valore diverso, con un indice a vertice. Senza perdite: `append` lo riespande identico.
   */
  stringi() {
    this.pos = this.pos.slice(0, this.n * 9); this.col = this.col.slice(0, this.n * 9);
    const I = this.info.subarray(0, this.n * 12), bit = new Uint32Array(I.buffer, I.byteOffset, I.length);
    const visti = new Map(), indice = new Uint16Array(this.n * 3), tabella = [];
    for (let v = 0; v < indice.length; v++) {
      const q = v * 4, chiave = `${bit[q]},${bit[q + 1]},${bit[q + 2]},${bit[q + 3]}`;
      let k = visti.get(chiave);
      if (k === undefined) {
        k = visti.size;
        if (k > 65535) { this.info = I.slice(); return this; }       // troppi valori diversi: resta com'è
        visti.set(chiave, k);
        tabella.push(I[q], I[q + 1], I[q + 2], I[q + 3]);
      }
      indice[v] = k;
    }
    this.info = null; this.infoI = indice; this.infoT = Float32Array.from(tabella);
    return this;
  }
  /**
   * Parallelepipedo senza la faccia di sotto (5 facce, 10 triangoli): base al centro (e, n) alla
   * quota y, lato sx lungo la direzione u = [est, nord], sz di traverso, alto sy.
   */
  box(e, n, y, sx, sy, sz, u, color) {
    const ax = u[0] * sx / 2, an = u[1] * sx / 2, bx = -u[1] * sz / 2, bn = u[0] * sz / 2;
    const P = (s, t, h) => [e + s * ax + t * bx, y + h, -(n + s * an + t * bn)];
    const A = P(-1, -1, 0), B = P(1, -1, 0), C = P(1, 1, 0), D = P(-1, 1, 0), A1 = P(-1, -1, sy), B1 = P(1, -1, sy), C1 = P(1, 1, sy), D1 = P(-1, 1, sy);
    this.quad(A1, B1, C1, D1, color, null, [0, 1, 0]);
    this.quad(A, B, B1, A1, color, null, [-bx, 0, bn]);           // i quattro fianchi, girati verso l'esterno
    this.quad(B, C, C1, B1, color, null, [ax, 0, -an]);
    this.quad(C, D, D1, C1, color, null, [bx, 0, -bn]);
    this.quad(D, A, A1, D1, color, null, [-ax, 0, an]);
  }
  build() {
    const n = this.n, pos = this.pos.slice(0, n * 9), nrm = new Int8Array(n * 9);
    for (let t = 0; t < n; t++) {
      const p = t * 9;
      const ux = pos[p + 3] - pos[p], uy = pos[p + 4] - pos[p + 1], uz = pos[p + 5] - pos[p + 2];
      const wx = pos[p + 6] - pos[p], wy = pos[p + 7] - pos[p + 1], wz = pos[p + 8] - pos[p + 2];
      let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
      const l = Math.hypot(x, y, z) || 1;
      x = Math.round((x / l) * 127); y = Math.round((y / l) * 127); z = Math.round((z / l) * 127);
      for (let k = 0; k < 3; k++) { nrm[p + k * 3] = x; nrm[p + k * 3 + 1] = y; nrm[p + k * 3 + 2] = z; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 9), 3, true));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3, true));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(this.info.slice(0, n * 12), 4));
    return geo;
  }
}

/**
 * Fase 4, blocco 4: Three.js tiene in memoria una copia di ogni geometria anche dopo averla mandata alla scheda video, e
 * nel diorama nessuno la rilegge: per riquadri e celle erano circa 255 MB su 320 di memoria JavaScript. Qui la copia si
 * libera appena la geometria è sulla scheda (`onUpload`, una volta per attributo). Prima si calcolano scatola e sfera: il
 * frustum culling di Three.js usa la sfera e, se mancasse, la ricalcolerebbe dalle posizioni. Una geometria mai inquadrata
 * (una cella lontana) tiene la copia finché non arriva alla scheda. Con `&copie` nell'indirizzo le copie restano: servono
 * alle prove che rileggono le geometrie (impronta, simula, difetti, fonti). Dopo una perdita del contesto WebGL le geometrie
 * non si possono rimandare alla scheda: la pagina si ricarica (main.js).
 */
const COPIE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('copie');
function liberaCopia() { this.array = null; }
function rilasciaCopie(geo) {
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  if (COPIE) return;
  for (const a of Object.values(geo.attributes)) a.onUpload(liberaCopia);
  if (geo.index) geo.index.onUpload(liberaCopia);
}

const Tiles = {
  list: [],
  group: new THREE.Group(),
  /** Triangoli per strato (per le misure di prestazioni). */
  stats: { terreno: 0, vie: 0, edifici: 0, alberi: 0, binari: 0, fianchi: 0, lontano: 0, molto: 0 },

  /** Riquadro che contiene il punto (e, n), o null fuori dalle zolle. */
  at(e, n) {
    const i = Math.floor((e - this.e0) / this.size), j = Math.floor((n - this.n0) / this.size);
    return i >= 0 && j >= 0 && i < this.nx && j < this.ny ? this.grid[j * this.nx + i] : null;
  },

  /** Nel centro storico (zona Z0) vie ed edifici hanno il dettaglio pieno delle fasi 2–3. */
  inZ0(e, n) { const [a, b, c, d] = GEO.meta.z0; return e >= a && e <= b && n >= c && n <= d; },

  /**
   * Prepara i riquadri: maglia del terreno, e per ciascuno gli edifici, i tratti di via,
   * gli incroci e i binari che gli appartengono (per il punto medio).
   */
  init(network, { light = false } = {}) {
    const [e0, e1, n0, n1] = GEO.meta.area, S = GEO.meta.riquadro;
    Object.assign(this, { e0, n0, size: S, nx: Math.round((e1 - e0) / S), ny: Math.round((n1 - n0) / S), net: network, light });
    this.group.name = 'citta';
    this.material = cityMaterial();
    this.scarico = !COPIE;                                 // con `&copie` (prove sulle geometrie) resta montato tutto
    const [z0a, z0b, z0c, z0d] = GEO.meta.z0, [pa, pb, pc, pd] = CONFIG.terrain.proc;
    const [fine, city, country] = CONFIG.city.cells;
    this.grid = new Array(this.nx * this.ny).fill(null);   // null: fuori dalle zolle (blocco F: città, P.I.P., bosco)
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        if (!World.inZolle(e0 + (i + 0.5) * S, n0 + (j + 0.5) * S)) continue;
        // perimetro-nord: `si`, `sj` fanno da seme (alberi): contati da un angolo fisso, non da quello dell'area, che si allarga
        const si = i + Math.round((e0 - CONFIG.city.semi[0]) / S), sj = j + Math.round((n0 - CONFIG.city.semi[1]) / S);
        const t = { i, j, si, sj, e0: e0 + i * S, n0: n0 + j * S, e1: e0 + (i + 1) * S, n1: n0 + (j + 1) * S, built: false, mesh: null, buildings: [], roads: [], nodes: [], rails: [] };
        t.zolla = DATA.zolla(e0 + (i + 0.5) * S, n0 + (j + 0.5) * S);   // fase 4, blocco 8: da quale zolla (e file di dati) viene
        // streaming: ingombro per sapere se è inquadrato; finché non è costruito, altezze larghe quanto tutta la mappa
        t.box = new THREE.Box3(new THREE.Vector3(t.e0, -120, -t.n1), new THREE.Vector3(t.e1, 160, -t.n0));
        const overlaps = (a, b, c, d) => t.e0 < b && t.e1 > a && t.n0 < d && t.n1 > c;
        let urban = 0, river = false;
        for (let k = 0; k < 64; k++) {
          const e = t.e0 + ((k % 8) + 0.5) * S / 8, n = t.n0 + (Math.floor(k / 8) + 0.5) * S / 8, c = Relief.coverAt(e, n);
          if (c === COVER.CITTA || c === COVER.INDUSTRIA || c === COVER.PARCO || c === COVER.SPORT || c === COVER.CIMITERO || c === COVER.PIAZZA) urban++;
          river ||= Ravine.bed(e, n).d < 40;
        }
        t.fine = overlaps(z0a, z0b, z0c, z0d) || (overlaps(pa, pb, pc, pd) && river);
        const castle = DATA.city().some((b) => b.kind === 7 && b.c[0] > t.e0 - 60 && b.c[0] < t.e1 + 60 && b.c[1] > t.n0 - 60 && b.c[1] < t.n1 + 60);
        t.cell = t.fine ? fine : urban >= 2 || river || castle ? city : country;
        t.cell0 = t.cell;                      // la maglia lontana resta questa (×2) anche se quella vicina si raffina (blocco M1)
        // canyon a nord-ovest (e gola di Capotenda): maglia di 7,5 m da vicino e 15 da lontano, quanto chiede il DTM
        if (Relief.nelCanyon(t)) t.cell = t.cell0 = Math.min(t.cell, CONFIG.city.refine);
        this.list.push(t);
        this.grid[j * this.nx + i] = t;
      }
    }
    this._refine(network);
    this._binRoads(network);
    this._binRails();
  },

  /**
   * Blocco M1: i riquadri attraversati da una via che si scosta dal terreno naturale più di 2 m
   * (trincee e rilevati, per il limite del 18% o per il tracciato) hanno la maglia di 7,5 m (da
   * lontano 15): la scarpata resta stretta. Va chiamata prima di adattare il terreno alle vie.
   */
  _refine(network) {
    const fine = CONFIG.city.refine;
    let count = 0;
    for (const edge of [...network.edges, ...network.deco]) {
      if (edge.bridge) continue;
      if (edge.ponte) { const t = this.at(...edge.ponte.c); if (t && t.cell > fine) { t.cell = fine; count++; } }
      const S = edge.samples, st = Math.max(1, Math.round(4 / edge.step));
      for (let i = 0; i <= edge.count; i += st) {
        const e = S[i * 3], n = -S[i * 3 + 2];
        if (this.inZ0(e, n) || Math.abs(S[i * 3 + 1] - Terrain.heightAt(e, n)) < 2) continue;
        for (const [de, dn] of [[0, 0], [-20, 0], [20, 0], [0, -20], [0, 20]]) {
          const t = this.at(e + de, n + dn);
          if (t && t.cell > fine) { t.cell = fine; count++; }
        }
      }
    }
    this.refined = count;
  },

  /**
   * Orlo del disco di un incrocio fuori dal centro storico (blocco M1): a ogni spicchio la quota
   * delle vie che arrivano, pesate per l'angolo, così sulle vie in salita il disco non resta piatto.
   * { r, spokes, ys: quote ai `spokes` + 1 vertici dell'orlo (angolo k / spokes × 2π nel piano x, z) }.
   */
  discRim(node) {
    if (node._rim) return node._rim;
    const r = node.plaza || Math.max(...node.edges.map((e) => e.width)) / 2 + 0.2, arms = [];
    for (const edge of node.edges) {
      const S = edge.samples, k = Math.min(edge.count, Math.round(r / edge.step));
      for (const idx of edge.a === edge.b ? [k, edge.count - k] : [edge.a === node ? k : edge.count - k]) {
        arms.push({ a: Math.atan2(S[idx * 3 + 2] - node.pos.z, S[idx * 3] - node.pos.x), y: S[idx * 3 + 1] });
      }
    }
    const spokes = 14, ys = [];
    for (let k = 0; k <= spokes; k++) {
      let sw = 0, sy = 0;
      for (const arm of arms) { const d = angleDiff((k / spokes) * TAU, arm.a), w = 1 / (d * d + 0.02); sw += w; sy += w * arm.y; }
      ys.push(sw ? sy / sw : node.y);
    }
    return (node._rim = { r, spokes, ys });
  },

  /**
   * Edifici della città moderna: quota della base, del tetto e del suolo a ogni vertice.
   * Va chiamata dopo aver adattato il terreno alle vie (Terrain.conformer).
   */
  placeBuildings(edifici = DATA.city()) {
    this.roofs ??= [];
    const prima = this.roofs.length, daRifare = new Set();
    edifici.forEach((b) => {
      const t = this.at(...b.c);
      if (!t) return;
      const outer = b.rings[0];
      let gMin = Infinity, gMax = -Infinity;
      b.ground = b.rings.map((ring) => ring.map(([e, n]) => { const g = Terrain.heightAt(e, n); gMin = Math.min(gMin, g); gMax = Math.max(gMax, g); return g; }));
      b.base = gMin - 0.6;
      b.top = gMax + b.height;
      // blocco N3: le chiese con la facciata rifatta dalle foto hanno i muri alti come nella foto, sopra la strada
      b.facade = b.kind === 1 ? FACCIATE.of(outer, b.name) : null;
      if (b.facade) b.top = b.facade.top = FACCIATE.street(b.facade) + b.facade.alto;
      b.seed = hash2(b.index, 1231);
      if (b.kind === 13 || Villette.shouldPrepare?.(b)) Villette.prepare(b);
      t.buildings.push(b);
      if (t.mesh) daRifare.add(t);                          // zolla a richiesta a cavallo di un riquadro già costruito
      this.roofs.push({ pts: outer, top: b.top + (b.kind === 1 ? 4 : 0.5), wall: b.top });
    });
    for (const t of daRifare) {
      t.buildings.sort((a, b) => a.index - b.index);        // stesso ordine di quando sono tutti all'avvio
      if (!this.scarica(t)) console.warn('[Riquadri] edifici arrivati in un riquadro che non si può rifare', t.i, t.j);
    }
    return this.roofs.slice(prima);                        // i tetti appena aggiunti (per le zolle a richiesta)
  },

  /**
   * Tratti delle vie fuori dal centro storico, campionati in modo adattivo (da 2 a 8 m:
   * più fitti in curva e sui cambi di pendenza), e incroci della città.
   */
  _binRoads(network) {
    /** Punti tenuti tra i1 e i2: passo massimo `maxStep` m, scarto massimo `tol` in pianta e `tolY` in quota. */
    const pick = (edge, i0, i1, maxStep = 8, tol = 0.12, tolY = 0.08) => {
      const S = edge.samples, keep = [i0];
      let a = i0;
      while (a < i1) {
        let b = a + 1;
        for (let j = a + 2; j <= i1; j++) {
          if ((j - a) * edge.step > maxStep) break;
          let ok = true;
          for (let m = a + 1; m < j && ok; m++) {
            const t = (m - a) / (j - a);
            const dx = lerp(S[a * 3], S[j * 3], t) - S[m * 3], dy = lerp(S[a * 3 + 1], S[j * 3 + 1], t) - S[m * 3 + 1], dz = lerp(S[a * 3 + 2], S[j * 3 + 2], t) - S[m * 3 + 2];
            ok = Math.hypot(dx, dz) < tol && Math.abs(dy) < tolY;
          }
          if (!ok) break;
          b = j;
        }
        keep.push(b);
        a = b;
      }
      return keep;
    };
    for (const edge of [...network.edges, ...network.deco]) {
      if (edge.bridge) continue;
      const S = edge.samples, stride = Math.max(1, Math.round(2 / edge.step));
      // pulizia-strade-test: le vie cieche (deco) finivano sull'asse della via vera a cui si innestano, e il loro asfalto
      // stava a pochi millimetri da quello della carreggiata (macchia puntinata in Via Trieste, e 510 n −200): ora il
      // nastro comincia e finisce al primo campione fuori dalla carreggiata della via vera (non a piedi) più vicina
      let i0 = 0, i1 = edge.count;
      if (network.deco.includes(edge)) {
        const dentro = (i) => { const c = network.closestSample(S[i * 3], -S[i * 3 + 2]); return !!c && !c.edge.walk && c.d < c.edge.width / 2; };
        while (i0 < i1 && dentro(i0)) i0++;
        while (i1 > i0 && dentro(i1)) i1--;
        if (i1 - i0 < 1) continue;
      }
      // stessi punti dei nastri del centro storico (World.buildRoads): i due tratti si toccano
      const idx = [];
      for (let i = i0; i < i1; i += stride) idx.push(i);
      idx.push(i1);
      const z0 = (k) => this.inZ0((S[idx[k] * 3] + S[idx[k + 1] * 3]) / 2, -(S[idx[k] * 3 + 2] + S[idx[k + 1] * 3 + 2]) / 2);
      for (let k = 0; k < idx.length - 1;) {
        if (z0(k)) { k++; continue; }
        let m = k;
        while (m < idx.length - 1 && !z0(m)) m++;
        const keep = pick(edge, idx[k], idx[m]);
        for (let q = 0; q + 1 < keep.length; q++) {
          const a = keep[q], b = keep[q + 1], t = this.at((S[a * 3] + S[b * 3]) / 2, -(S[a * 3 + 2] + S[b * 3 + 2]) / 2);
          t?.roads.push({ edge, a, b });
        }
        k = m;
      }
      // Versione lontana: tratti fino a 24 m, anche nel centro storico (lì in chianche, senza
      // cordoli); le vie cieche del centro storico non ci sono nemmeno da vicino.
      const deco = network.deco.includes(edge);
      for (let k = 0; k < idx.length - 1;) {
        const inside = z0(k);
        let m = k;
        while (m < idx.length - 1 && z0(m) === inside) m++;
        if (!(inside && deco)) {
          const keep = pick(edge, idx[k], idx[m], 24, 0.6, 0.3);
          for (let q = 0; q + 1 < keep.length; q++) {
            const a = keep[q], b = keep[q + 1], t = this.at((S[a * 3] + S[b * 3]) / 2, -(S[a * 3 + 2] + S[b * 3 + 2]) / 2);
            if (t) (t.roadsFar ??= []).push({ edge, a, b, z0: inside });
          }
        }
        k = m;
      }
    }
    for (const node of network.nodes) {
      if (node.edges.length < 2) continue;
      const t = this.at(node.e, node.n);
      if (!t) continue;
      if (!this.inZ0(node.e, node.n)) t.nodes.push(node);
      else if (node.plaza) (t.nodesZ0 ??= []).push(node);      // slarghi del centro storico, solo da lontano
    }
  },

  /**
   * Binari FAL e RFI: punti ogni ~4 m, con la quota del profilo di dati/opere.json (tools/opere.py: CTR, livelletta fra le spalle
   * dei ponti, branch quote-dtm); senza profilo le quote del terreno smussate, in linea retta sui ponti.
   */
  _binRails() {
    this.railLines = [];
    for (const [gauge, bridge, flat, prof, scavo] of GEO.rails ?? []) {
      const pts = DATA.pairs(flat), out = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / 4));
        for (let s = 0; s < k; s++) out.push([lerp(a[0], b[0], s / k), lerp(a[1], b[1], s / k)]);
      }
      out.push(pts[pts.length - 1]);
      let ys;
      if (prof?.length) {
        let s = 0, k = 0;
        ys = out.map((p, i) => {
          if (i) s += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]);
          while (k + 4 < prof.length && prof[k + 2] < s) k += 2;
          return lerp(prof[k + 1], prof[k + 3], clamp((s - prof[k]) / Math.max(prof[k + 2] - prof[k], 0.01), 0, 1));
        });
        // verso il centro storico, disegnato a mano, il terreno lascia le quote vere: il ferro lo segue nella stessa misura
        const w = bridge ? [] : out.map(([e, n]) => Terrain.procWeight(e, n));
        if (w.some((v) => v > 0)) {
          const suolo = out.map(([e, n]) => Terrain.roadHeight(e, n));
          ys = ys.map((y, i) => {
            const vicini = suolo.slice(Math.max(0, i - 6), i + 7);
            return lerp(y, vicini.reduce((a, b) => a + b, 0) / vicini.length, w[i]);
          });
        }
      } else ys = out.map(([e, n]) => Terrain.roadHeight(e, n));
      if (prof?.length) { /* già in livelletta */ } else if (bridge) ys = ys.map((_, i) => lerp(ys[0], ys[ys.length - 1], i / (ys.length - 1)));
      else ys = ys.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(ys.length - 1, i + 3); k++) { s += ys[k]; c++; } return s / c; });
      const line = { gauge, bridge: !!bridge, pts: out, ys, deck: new Set(), trincea: new Set() };
      if (scavo) {                                       // branch quote-dtm: i punti in trincea (Trincee), niente terreno adattato sotto
        let s = 0;
        out.forEach((p, i) => { if (i) s += Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]); if (s >= scavo[0] - Trincee.ATTACCO && s <= scavo[1] + Trincee.ATTACCO) line.trincea.add(i); });
      }
      this.railLines.push(line);
      for (let i = 0; i + 1 < out.length; i++) this.at((out[i][0] + out[i + 1][0]) / 2, (out[i][1] + out[i + 1][1]) / 2)?.rails.push({ line, i });
    }
    this._railCrossings();
    this._passaggi();
    // branch quote-dtm: maglia fitta anche dove i binari stanno in un taglio o a mezza costa, altrimenti quella larga li copre
    for (const L of this.railLines) {
      if (L.bridge) continue;
      L.pts.forEach(([e, n], i) => {
        const t = this.at(e, n);
        if (!t || t.cell <= CONFIG.city.refine || L.trincea.has(i) || this.inZ0(e, n)) return;
        // il terreno a mezza cella larga dai binari: la pendenza che la maglia porterebbe sopra il ferro
        const alto = Math.max(...Trincee.lati(L.pts, i, 12).map((p) => Terrain.heightAt(...p)), Terrain.heightAt(e, n));
        if (alto - L.ys[i] > (t.cell > 15 ? 1.5 : 3)) { t.cell = CONFIG.city.refine; this.refined++; }
      });
    }
  },

  /**
   * Blocco M2: dove una via passa sotto i binari (trincea dei sottopassi, o viadotto come a Via Spinazzola)
   * sopra la via devono restare almeno 3,8 m liberi più l'impalcato: se non bastano, i binari salgono, con
   * una rampa del 3,5% (il terreno li segue: un piccolo rilevato). Sui sottopassi i binari stanno
   * sull'impalcato (niente terreno sotto) e ne danno la quota.
   */
  _railCrossings() {
    const hits = [];
    this._incroci(this.net.edges.filter((e) => e.under || !e.walk), (L, edge) => edge.under || L.bridge, (h) => {
      const { edge } = h, under = !!edge.under;
      hits.push({ ...h, under, need: under ? Sottopassi.deckRoad(edge) : h.y + Sottopassi.CAR.clear + 1.4, flat: under ? edge.width / 2 + edge.under.chain.P.side + 2 : 6 });
    });
    // i binari salgono dove serve (le linee vicine dello stesso scartamento, così la massicciata resta unita)
    for (const h of hits) {
      for (const L of this.railLines) {
        if (L.gauge !== h.L.gauge) continue;
        L.pts.forEach(([e, n], k) => {
          const d = Math.hypot(e - h.at[0], n - h.at[1]);
          if (d < 170) L.ys[k] = Math.max(L.ys[k], h.need - 0.035 * Math.max(0, d - h.flat));
        });
      }
    }
    // sui sottopassi i binari stanno sull'impalcato: niente terreno sotto, e l'impalcato prende la loro quota
    for (const h of hits) {
      if (!h.under) continue;
      const span = h.edge.under.chain.spans.find((sp) => sp.edge === h.edge);
      if (span) span.railTop = Math.max(span.railTop, lerp(h.L.ys[h.i], h.L.ys[h.i + 1], h.u));
      const reach = h.edge.width / 2 + h.edge.under.chain.P.side + 6;
      h.L.pts.forEach(([e, n], k) => { if (Math.hypot(e - h.at[0], n - h.at[1]) < reach) h.L.deck.add(k); });
    }
    this.railHits = hits.length;
  },

  /**
   * Incroci in pianta fra vie e binari: per ogni coppia accettata da `vale(linea, via)` chiama `fn` con il punto ({ L, i, u: posto
   * sulla linea, at: [est, nord], edge, j, y: quota della via }). I ponti delle vie non contano.
   */
  _incroci(roads, vale, fn) {
    const cross = (p, q, a, b) => {
      const d = (q[0] - p[0]) * (b[1] - a[1]) - (q[1] - p[1]) * (b[0] - a[0]);
      if (Math.abs(d) < 1e-9) return null;
      const u = ((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])) / d, v = ((a[0] - p[0]) * (q[1] - p[1]) - (a[1] - p[1]) * (q[0] - p[0])) / d;
      return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [u, v] : null;
    };
    for (const L of this.railLines) {
      const bb = Plane.bbox(L.pts);
      for (const edge of roads) {
        if (edge.bridge || !vale(L, edge)) continue;
        const S = edge.samples;
        let eb = edge._bb;
        if (!eb) { const P = []; for (let i = 0; i <= edge.count; i += 4) P.push([S[i * 3], -S[i * 3 + 2]]); P.push([S[edge.count * 3], -S[edge.count * 3 + 2]]); eb = edge._bb = Plane.bbox(P); }
        if (eb[1] < bb[0] - 5 || eb[0] > bb[1] + 5 || eb[3] < bb[2] - 5 || eb[2] > bb[3] + 5) continue;
        for (let i = 0; i + 1 < L.pts.length; i++) {
          const p = L.pts[i], q = L.pts[i + 1];
          for (let j = 0; j < edge.count; j++) {
            const x = cross(p, q, [S[j * 3], -S[j * 3 + 2]], [S[j * 3 + 3], -S[j * 3 + 5]]);
            if (x) fn({ L, i, u: x[0], at: [lerp(p[0], q[0], x[0]), lerp(p[1], q[1], x[0])], edge, j, y: lerp(S[j * 3 + 1], S[j * 3 + 4], x[1]) });
          }
        }
      }
    }
  },

  /**
   * Passaggi a livello (perimetro-nord): dove una via carrabile incrocia i binari alla stessa quota, il ferro si porta a filo della
   * strada (rampa del 2,5%, il terreno lo segue) e sulla carreggiata c'è la pedana con le due rotaie. Le sbarre solo dove sono
   * confermate (BARRIERE), alzate: di treni non ne passano.
   */
  _passaggi() {
    const lift = CONFIG.city.roadLift;
    this.passaggi = [];
    this._incroci([...this.net.edges, ...this.net.deco].filter((e) => !e.walk && !e.under && !e.turn), (L) => !L.bridge, ({ L, i, at, edge, j, y }) => {
      if (this.inZ0(...at) || L.trincea.has(i) || this.passaggi.some((p) => p.L === L && Math.hypot(p.at[0] - at[0], p.at[1] - at[1]) < 4)) return;
      const S = edge.samples, a = Math.max(0, j - 2), b = Math.min(edge.count, j + 3), [p, q] = [L.pts[i], L.pts[i + 1]];
      const de = S[b * 3] - S[a * 3], dn = -(S[b * 3 + 2] - S[a * 3 + 2]), l = Math.hypot(de, dn), lr = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const via = [de / l, dn / l], ferro = [(q[0] - p[0]) / lr, (q[1] - p[1]) / lr], sen = Math.abs(via[0] * ferro[1] - via[1] * ferro[0]);
      if (sen < 0.35) return;                                // quasi paralleli: la via accosta i binari, non li attraversa
      const P = { L, at, via, ferro, y, pend: (S[b * 3 + 1] - S[a * 3 + 1]) / l, half: edge.width / 2, lungo: edge.width / 2 / sen };
      P.quota = (e, n) => y + P.pend * clamp((e - at[0]) * via[0] + (n - at[1]) * via[1], -8, 8);
      P.barriere = BARRIERE.some((c) => Math.hypot(c[0] - at[0], c[1] - at[1]) < 15);
      L.pts.forEach(([e, n], k) => {
        const d = Math.hypot(e - at[0], n - at[1]);
        if (d > 120 || L.trincea.has(k)) return;
        const filo = P.quota(e, n) + lift - 0.18, gioco = 0.025 * Math.max(0, d - P.lungo - 2);      // massicciata appena sotto l'asfalto
        L.ys[k] = clamp(L.ys[k], filo - gioco, filo + gioco);
      });
      this.passaggi.push(P);
      const t = this.at(...at);
      if (t) (t.passaggi ??= []).push(P);
    });
  },

  /** Pedana, rotaie e (dove ci sono) sbarre e croci di Sant'Andrea dei passaggi a livello del riquadro. */
  _passaggio(tb, { L, at, via, ferro, quota, half, barriere }) {
    const pal = this._plpal ??= { pedana: new THREE.Color('#5d5450'), rotaia: new THREE.Color('#a39c94'), palo: new THREE.Color('#8f9296'), rosso: new THREE.Color('#c0352c'), bianco: new THREE.Color('#efebe2'), nero: new THREE.Color('#2a2a2c') };
    const lift = CONFIG.city.roadLift, nv = [-via[1], via[0]], nf = [-ferro[1], ferro[0]];
    const k = ferro[0] * nv[0] + ferro[1] * nv[1], m = nf[0] * nv[0] + nf[1] * nv[1];
    // fascia parallela ai binari fra v0 e v1 (metri di lato), tagliata sui bordi della carreggiata
    const fascia = (v0, v1, alto, c) => {
      const p = (v, s) => { const q = (s * half - v * m) / k, e = at[0] + nf[0] * v + ferro[0] * q, n = at[1] + nf[1] * v + ferro[1] * q; return [e, quota(e, n) + lift + alto, -n]; };
      tb.quad(p(v0, -1), p(v1, -1), p(v1, 1), p(v0, 1), c, null, [0, 1, 0]);
    };
    fascia(-1.6, 1.6, 0.035, pal.pedana);
    const g = L.gauge ? 0.72 : 0.48;
    for (const s of [-1, 1]) fascia(s * g - 0.05, s * g + 0.05, 0.05, pal.rotaia);
    if (!barriere) return;
    for (const s of [-1, 1]) {                               // una per senso di marcia, a destra di chi arriva
      const d = (3.4 + half * Math.abs(m)) / Math.abs(k), lato = half + 0.9;
      const base = (dd, ll) => [at[0] - via[0] * s * dd + nv[0] * -s * ll, at[1] - via[1] * s * dd + nv[1] * -s * ll];
      const [e, n] = base(d, lato), y = Terrain.heightAt(e, n);
      tb.box(e, n, y - 0.3, 0.45, 1.5, 0.45, via, pal.palo);                              // cassa del motore
      for (let q = 0; q < 6; q++) tb.box(e, n, y + 1.2 + q * 0.9, 0.12, 0.9, 0.16, via, q % 2 ? pal.bianco : pal.rosso);   // asta alzata
      const [ec, nc] = base(d + 1.6, lato + 0.3), yc = Terrain.heightAt(ec, nc);
      tb.box(ec, nc, yc - 0.3, 0.1, 3.1, 0.1, via, pal.palo);
      const W = (x, h, f) => [ec - via[0] * s * f + nv[0] * x, yc + h, -(nc - via[1] * s * f + nv[1] * x)], o = [-via[0] * s, 0, via[1] * s];
      for (const z of [-1, 1]) {                             // croce di Sant'Andrea, verso chi arriva e sul retro
        const asta = [[-0.62 * z, 2.05], [-0.5 * z, 1.95], [0.62 * z, 2.75], [0.5 * z, 2.85]];
        tb.quad(...asta.map(([x, h]) => W(x, h, 0.08)), pal.bianco, null, o);
        tb.quad(...asta.map(([x, h]) => W(x, h, 0.07)), pal.rosso, null, o.map((v) => -v));
      }
      for (const x of [-0.28, 0.28]) {                       // luci (spente)
        const c = [W(x - 0.14, 1.4, 0.09), W(x + 0.14, 1.4, 0.09), W(x + 0.14, 1.68, 0.09), W(x - 0.14, 1.68, 0.09)];
        tb.quad(...c, pal.nero, null, o);
        tb.quad(...c, pal.nero, null, o.map((v) => -v));
      }
    }
  },

  /**
   * Ponte di una via di campagna (edge.ponte, PONTI_VIE in rete.js): impalcato sotto la carreggiata, muretti ai lati e spalle fino al
   * terreno; tra un campione e l'altro della via, La/Lb a sinistra e Ra/Rb a destra.
   */
  _ponteVia(tb, edge, a, b, La, Ra, Lb, Rb) {
    const { c, r, spalle = 4, muretti = 3, luci } = edge.ponte, S = edge.samples, dist = (i) => Math.hypot(S[i * 3] - c[0], -S[i * 3 + 2] - c[1]);
    if (Math.min(dist(a), dist(b)) > r + muretti) return;
    const pal = this._pvpal ??= { muro: new THREE.Color('#cfc3a6'), sotto: new THREE.Color('#a89c82') }, w = 0.35, alto = 0.85, giu = 0.75;
    const dx = Lb[0] - La[0], dz = Lb[2] - La[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    const verso = (La[0] - Ra[0]) * nx + (La[2] - Ra[2]) * nz > 0 ? 1 : -1;      // da destra a sinistra
    const p = (A, s, o, h) => [A[0] + nx * verso * s * o, A[1] + h, A[2] + nz * verso * s * o];
    if (!luci) tb.quad(p(La, 1, w, -giu), p(Lb, 1, w, -giu), p(Rb, -1, w, -giu), p(Ra, -1, w, -giu), pal.sotto, null, [0, -1, 0]);
    for (const [A, B, s] of [[La, Lb, 1], [Ra, Rb, -1]]) {
      const o = [nx * verso * s, 0, nz * verso * s];
      tb.quad(p(A, s, w, -giu), p(B, s, w, -giu), p(B, s, w, alto), p(A, s, w, alto), pal.muro, null, o);
      tb.quad(p(A, s, 0, 0), p(B, s, 0, 0), p(B, s, 0, alto), p(A, s, 0, alto), pal.muro, null, o.map((v) => -v));
      tb.quad(p(A, s, 0, alto), p(B, s, 0, alto), p(B, s, w, alto), p(A, s, w, alto), pal.muro, null, [0, 1, 0]);
    }
    for (const [i, j, L, R] of [[a, b, La, Ra], [b, a, Lb, Rb]]) {               // spalle, dove la luce comincia, e testate dei muretti
      const fuori = dist(i) > dist(j) ? 1 : -1, o = [S[i * 3] - S[j * 3], 0, S[i * 3 + 2] - S[j * 3 + 2]];
      if (!luci && fuori > 0 && dist(i) >= r && dist(j) < r) tb.quad(p(L, 1, w, -giu), p(R, -1, w, -giu), p(R, -1, w, -spalle), p(L, 1, w, -spalle), pal.muro, null, o.map((v) => -v));
      if (fuori > 0 && dist(i) > r + muretti) for (const [A, s] of [[L, 1], [R, -1]]) tb.quad(p(A, s, 0, -0.5), p(A, s, w, -0.5), p(A, s, w, alto), p(A, s, 0, alto), pal.muro, null, o);
    }
  },

  /** Ponte ad arcate (PONTI_VIE con `luci`): pile, archi e timpani in pietra sotto i muretti di _ponteVia, una volta sola. */
  _ponteArcate(t, tb, edge, far) {
    const { c, luci, piede } = edge.ponte, S = edge.samples, P = (i) => [S[i * 3], -S[i * 3 + 2]];
    if (this.at(...c) !== t) return;
    const pal = this._pvpal ??= { muro: new THREE.Color('#cfc3a6'), sotto: new THREE.Color('#a89c82') };
    const A = P(0), B = P(edge.count), L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const sopra = (s) => { const q = Math.min(edge.count - 1e-6, (s / L) * edge.count), i = Math.floor(q); return lerp(S[i * 3 + 1], S[i * 3 + 4], q - i) - 0.55; };
    Muri.arcata(tb, { o: A, u, L, w: edge.width / 2 + 0.35, sopra, sotto: () => piede, luci, lati: far ? 4 : 10, colore: pal.muro, dentro: pal.sotto });
  },

  /** Punti delle rotaie per l'adattatore del terreno (niente sui ponti, sugli impalcati dei sottopassi e nelle trincee). */
  railFeatures() {
    const out = [];
    for (const L of this.railLines ?? []) if (!L.bridge) L.pts.forEach(([e, n], i) => { if (!L.deck.has(i) && !L.trincea.has(i)) out.push({ e, n, y: L.ys[i] - 0.05, r: 1.8 }); });
    return out;
  },

  /** Blocco N1: superficie del disco di un incrocio del centro storico, quella della via più larga che ci arriva. */
  discPaving(node) {
    const e = node.edges.reduce((a, b) => (b.width > a.width ? b : a), node.edges[0]);
    return PAVING[e?.surface ?? 0] ?? SURF.PAVE;
  },

  /** Maglie di confine dei quattro lati del riquadro. */
  _sides(t) { return { w: this._edgeCell(t, -1, 0), e: this._edgeCell(t, 1, 0), s: this._edgeCell(t, 0, -1), n: this._edgeCell(t, 0, 1) }; },

  /**
   * Canyon a sud: un riquadro a 5 m accanto a uno a 7,5 m ha i vertici di bordo fuori posto (5 e 10 contro 7,5): sulla scarpata
   * restava una fessura. Ogni 15 m i due vertici in mezzo scivolano a 7,5 (quello del vicino) e a 11,25. `x`: metri lungo il lato;
   * `indietro`: dalla posizione spostata a quella di prima. Altre coppie di maglie (multiple fra loro) non si toccano.
   */
  _lungoBordo(t, vicino, x, indietro = false) {
    if (t.cell !== 5 || vicino !== 7.5) return x;
    const k = Math.floor(x / 15 + 1e-6), u = x - k * 15, [a, b] = indietro ? [[0, 7.5, 11.25, 15], [0, 5, 10, 15]] : [[0, 5, 10, 15], [0, 7.5, 11.25, 15]];
    const q = u <= a[1] ? 0 : u <= a[2] ? 1 : 2;
    return k * 15 + b[q] + (u - a[q]) * (b[q + 1] - b[q]) / (a[q + 1] - a[q]);
  },

  /**
   * Quota di un vertice di bordo (lati `h` sud/nord e `v` ovest/est), come nella versione piena:
   * verso un vicino a maglia più larga, interpolata tra i suoi vertici; null: quella del terreno.
   */
  _edgeY(t, side, e, n, h, v) {
    const H = (a, b) => Terrain.heightAt(a, b);
    const snap = (along, cc, horizontal) => {
      const u = along / cc, k = Math.floor(u), f = u - k;
      if (f < 1e-6) return null;
      return horizontal ? lerp(H(this.e0 + k * cc, n), H(this.e0 + (k + 1) * cc, n), f) : lerp(H(e, this.n0 + k * cc), H(e, this.n0 + (k + 1) * cc), f);
    };
    let y = null;
    if (h && side[h] > t.cell) y = snap(e - this.e0, side[h], true);
    if (y === null && v && side[v] > t.cell) y = snap(n - this.n0, side[v], false);
    return y;
  },

  /** Maglia di confine: la più larga tra il riquadro e il vicino da quel lato (0 = bordo della zolla). */
  _edgeCell(t, di, dj) {
    const i = t.i + di, j = t.j + dj;
    const u = i < 0 || j < 0 || i >= this.nx || j >= this.ny ? null : this.grid[j * this.nx + i];
    return u ? Math.max(t.cell, u.cell) : 0;
  },

  /**
   * Raccoglitore dello strato `layer` ('vie', 'edifici' o 'alberi') del riquadro che contiene
   * (e, n). Serve al centro storico: vie, case, finestre e alberi delle fasi 2–3 si preparano
   * prima e finiscono nella mesh del loro riquadro, così il frustum culling li scarta.
   */
  builderAt(e, n, layer) {
    const i = clamp(Math.floor((e - this.e0) / this.size), 0, this.nx - 1), j = clamp(Math.floor((n - this.n0) / this.size), 0, this.ny - 1);
    const t = this.grid[j * this.nx + i];
    if (t.mesh) console.warn('[Riquadri] strato aggiunto a un riquadro già costruito', t.i, t.j, layer);
    t.pre ??= {};
    return (t.pre[layer] ??= new TileBuilder(1024));
  },

  /**
   * Landmark 2: `obj` (una mesh fuori dal riquadro, come la Cattedrale) segue il riquadro che contiene (e, n): resta nascosto
   * finché il riquadro non è costruito e fa ombra solo quando il riquadro la fa (livello pieno). `vecchio`, se c'è, smette di
   * seguirlo (il procedurale sostituito dal .glb).
   */
  segui(e, n, obj, vecchio = null) {
    const i = clamp(Math.floor((e - this.e0) / this.size), 0, this.nx - 1), j = clamp(Math.floor((n - this.n0) / this.size), 0, this.ny - 1);
    const t = this.grid[j * this.nx + i], s = (t.seguaci ??= []);
    if (vecchio && s.includes(vecchio)) s.splice(s.indexOf(vecchio), 1);
    s.push(obj);
    if (t.mesh) this._segui(t, obj); else obj.visible = false;
  },
  _segui(t, obj) {
    obj.visible = true;
    obj.traverse((o) => { if (o.isMesh) o.castShadow = t.mesh.castShadow; });
  },

  /**
   * Blocco N4b: strati dei dettagli preparati solo quando servono, dopo «Parti» (il Casino di Meninni, le villette):
   * `fn` si esegue prima di chiudere il primo riquadro che tocca il rettangolo `bb` [e0, e1, n0, n1], che deve contenere
   * tutto quello che `fn` disegna (così nessun riquadro toccato è già costruito).
   */
  later(bb, fn) { (this._later ??= []).push({ bb, fn, done: false }); },
  _runLater(t) {
    for (const L of this._later ?? []) {
      if (L.done || L.bb[0] > t.e1 || L.bb[1] < t.e0 || L.bb[2] > t.n1 || L.bb[3] < t.n0) continue;
      L.done = true;
      L.fn();
    }
  },

  /** Costruisce un riquadro (se non c'è già) e lo aggiunge alla scena. Restituisce i punti per grotte e abitazioni rupestri. */
  build(t, areas) {
    if (t.built) return null;
    if (!Dati.pronta(t.zolla)) { Dati.chiediZolla(t.zolla); return null; }   // fase 4, blocco 8: aspetta i dati della sua zolla
    // Un riquadro rifatto dopo lo scarico: celle e istanze ci sono già, si ridisegna solo la sua mesh.
    Celle.ripetizione = Istanze.ripetizione = !!t.rifacimento;
    const spots = this._begin(t, areas);
    this._finish(t);
    Celle.ripetizione = Istanze.ripetizione = false;
    return spots;
  },

  /** Prima metà della costruzione: il terreno, con i punti per grotte e abitazioni rupestri. */
  _begin(t, areas) {
    t.built = true;
    this.areas = areas;
    t.tb = new TileBuilder(t.cell === 5 ? 12000 : t.cell < 15 ? 8000 : 2048);   // capienza iniziale: meno copie mentre cresce
    return this._terrain(t, t.tb, areas);
  },

  /**
   * Seconda metà: vie, edifici, binari e alberi (più gli strati preparati con builderAt), poi la mesh.
   * LIVELLI DI DETTAGLIO: nella stessa mesh ci sono, in fila, le parti solo da vicino (terreno fine,
   * vie con i cordoli, edifici con cortili e torrini, finestre, alberi), quelle comuni (case del
   * centro storico, binari) e quelle solo da lontano (terreno a maglia doppia, vie rade, sagome
   * semplificate, metà degli alberi). updateLod sceglie il pezzo da disegnare con setDrawRange:
   * nessuna draw call in più.
   */
  _finish(t) {
    this._runLater(t);
    const tb = t.tb, pre = t.pre ?? t.preTenuti ?? {}, prima = !t.rifacimento, strati = Object.values(pre).filter((s) => s.n > 0);
    // Streaming: gli strati preparati si consumano qui, quindi questi riquadri (centro storico e luoghi) non si rifanno
    // dai dati e non si scaricano mai. Nel canyon a nord-ovest (Capotenda) sono piccoli: si tengono in memoria (circa 1 MB in
    // tutto) e il riquadro si scarica e si rifà come gli altri.
    // Così anche i riquadri a maglia fine del Parco di Bruno (a sud) e fra il ponte e lo stadio (a nord): pochi triangoli preparati, niente case del centro.
    // (120, 540) resta fisso: la copia dei suoi strati pesa sulla memoria JS più di quanto lo scarico liberi.
    const preparati = strati.reduce((s, q) => s + q.n, 0), nord = t.n0 >= 300 && t.n1 <= 790 && t.e1 <= 120 && t.e1 > -345;
    // bosco-reale: anche i 4 riquadri del bosco con i dettagli da vicino (recinti, area Quercus, vivaio), circa 1 MB in tutto.
    const bosco = DATA.tipoZolla((t.e0 + t.e1) / 2, (t.n0 + t.n1) / 2) === 'bosco';
    const tieni = strati.length > 0 && !t.seguaci?.length && (bosco || (nord ? preparati < 8000 : Relief.nelCanyon(t) && (!t.fine || (t.n1 < 0 && preparati < 6000))));
    if (tieni && prima) { t.preTenuti = pre; for (const s of strati) s.stringi(); }
    t.fisso = !tieni && (t.fine || !!t.seguaci?.length || strati.length > 0);
    this._corrente = t;                                    // per _meshY
    const s0 = tb.n;
    this._roads(t, tb, t.roads, t.nodes, false);
    if (pre.vie) tb.append(pre.vie);
    Sottopassi.build(t, tb);                           // blocco M2: muri, marciapiedi e impalcati dei sottopassi (opere della via)
    Trincee.build(t, tb, this);
    Alveo.build(t, tb, this);                          // canyon a nord-ovest: l'acqua del torrente fra le sponde
    ScalinataMarconi.buildDiscesa(t, tb);
    ScalinataMarconi.build(t, tb);                     // gradini e ringhiere del Passaggio pedonale di Via Marconi
    const s1 = tb.n;
    for (const b of t.buildings) this._building(tb, b, false);
    const s1d = tb.n;                                  // da qui: i dettagli solo da vicino preparati con builderAt
    if (pre.dettagli) tb.append(pre.dettagli);
    const s2 = tb.n;
    if (prima) this._trees(t, tb, null);                  // solo istanze: restano anche a riquadro scaricato
    if (pre.alberi) tb.append(pre.alberi);
    Forest.riempi(t);                                  // bosco fitto: istanze che nascono e se ne vanno col riquadro (bosco-reale)
    Querceto.riempi(t);                                // il resto del bosco di Difesa Grande, istanze compatte scaricabili
    this._uliviCampi(t, tb);
    Cimitero.build(t, tb, this);                       // muro di cinta, cipressi e fontana del cimitero
    Parco.build(t, tb, this);                          // muro, ingresso e bosco del Parco di Bruno
    Tufara.build(t, tb, this, SURF.PARETE);            // gradoni di roccia e alberi isolati della CTR a sud
    CanyonNord.build(t, tb, this, SURF.PARETE);        // dal ponte allo stadio: muri, boschi, rocce
    Muri.muretti(t, tb, this);                        // coda 08: muretti a secco a nord-ovest, solo da vicino
    Muri.bordiCave(t, tb, this);                      // coda 04: muri, reti e guardrail lungo le vie sotto le cave
    Periferia.build(t, tb, this);                     // blocco 11: muri visti lungo Via Manzoni
    LuoghiBosco.build(t, tb, this);                    // area Quercus, masseria e Torrente Pentecchia
    Pinete.build(t, tb, this);                         // Pineta Vecchia, Grottesolagne e boschi della lama
    const s3 = tb.n;                                   // da qui: parti comuni
    if (pre.edifici) tb.append(pre.edifici);
    const s4 = tb.n;
    this._rails(t, tb);
    for (const p of t.passaggi ?? []) this._passaggio(tb, p);
    const s5 = tb.n;                                   // da qui: solo da lontano
    // Fase 4, blocco 8: il terreno lontano si prepara prima (le vie lontane ci si appoggiano, t.farCells) ma va in fondo alla
    // parte lontana, così il livello «molto lontano» lo condivide con le vie lontane:
    // [edifici e alberi lontani][vie lontane][terreno lontano][molto lontano: edifici semplificati e binari].
    const ft = new TileBuilder(4096);
    if (tb.runs) ft.runs = [];
    this._terrain(t, ft, this.areas, true);
    t.farTb = ft;
    for (const b of t.buildings) this._building(tb, b, true);
    const s6 = tb.n;
    if (prima) this._trees(t, null, tb);
    if (pre.alberiLontani) tb.append(pre.alberiLontani);
    Cimitero.build(t, tb, this, true);
    Parco.build(t, tb, this, true);
    this._uliviCampi(t, tb, true);
    Tufara.build(t, tb, this, SURF.PARETE, true);
    CanyonNord.build(t, tb, this, SURF.PARETE, true);
    LuoghiBosco.build(t, tb, this, true);
    Pinete.build(t, tb, this, true);
    const s7 = tb.n;
    this._roads(t, tb, t.roadsFar, t.nodes.concat(t.nodesZ0 ?? []), true);
    this._rails(t, tb, true);
    Alveo.buildLontano(t, tb, this, (x, z, y) => this._sopra(t, tb, x, z, y));
    Sottopassi.build(t, tb);                           // anche da lontano: la trincea non resta un buco
    Trincee.build(t, tb, this);
    const s8 = tb.n;
    tb.append(ft);
    const s9 = tb.n;
    // Fase 4, blocco 8: livello «molto lontano» (oltre CONFIG.city.lod.molto, per il V-22 in quota): vie e terreno lontani
    // qui sopra, gli edifici con la sagoma più semplice e i binari; niente alberi. Solo nei riquadri senza monumenti né
    // case del centro storico (`_molto`): lì la skyline resta quella del livello lontano.
    const molto = this._molto(t, pre);
    let s9b = s9;
    if (molto) {
      for (const b of t.buildings) this._building(tb, b, 'molto');
      Pinete.build(t, tb, this, 'molto');
      s9b = tb.n;
      this._rails(t, tb);
    }
    const s10 = tb.n;
    if (prima) Object.assign(this.stats, {                // triangoli per strato: ogni riquadro conta una volta sola
      vie: this.stats.vie + s1 - s0, edifici: this.stats.edifici + s2 - s1 + s4 - s3, alberi: this.stats.alberi + s3 - s2,
      binari: this.stats.binari + s5 - s4, lontano: this.stats.lontano + s9 - s5, molto: (this.stats.molto ?? 0) + s10 - s9,
    });
    // Intervalli di triangoli: le prove (simula.mjs) controllano edifici e alberi (le parti in
    // `controllo`, di tutti e due i livelli), non le superfici.
    t.ranges = {
      terreno: [0, s0], vie: [s0, s1], edifici: [s1, s2], dettagli: [s1d, s2], alberi: [s2, s3], comuni: [s3, s5], lontano: [s5, s9], edificiLontani: [s5, s6], alberiLontani: [s6, s7], vieLontane: [s7, s8], terrenoLontano: [s8, s9],
      molto: [s9, s10], controllo: [[s1, s3], [s3, s4], [s5, s7], [s9, s9b]], binari: [s4, s5],
    };
    t.lod = { near: [0, s5], far: [s3, s9], molto: molto ? [s7, s10] : null };
    if (tb.runs) t.fonti = tb.runs;                    // fase 4, blocco 1: fonti dei triangoli (solo con ?debug&fonti)
    const geo = tb.build();
    rilasciaCopie(geo);                               // fase 4, blocco 4: copia liberata dopo l'invio alla scheda
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = `riquadro-${t.i}-${t.j}`;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    t.mesh = mesh;
    t.box.copy(geo.boundingBox);
    t.far = null;
    this._setLod(t, false);
    t.tb = t.pre = t.farCells = t.farTb = null;
    this.group.add(mesh);
    this.daInviare.push(mesh);
    Celle.chiudi(t, this.material);                    // fase 4, blocco 2: le celle da 60 m dentro il riquadro
    this._pesoCache?.clear();                          // memoria: serve solo mentre il riquadro si costruisce (i valori non cambiano)
    t._fg = null;                                      // memoria (coda 03): la griglia si ricalcola identica se serve ancora
    if (t.fisso) t.roads = t.roadsFar = null;          // un riquadro fisso non si rifà mai
    this._corrente = null;
  },

  /**
   * Streaming: toglie il riquadro dalla scena e libera la sua geometria (anche sulla scheda); `build` lo rifà identico dai
   * dati. Le istanze (alberi, muretti) restano e si spengono da sé, tranne quelle del bosco fitto, che si liberano (`Forest.svuota`); le celle da 60 m restano. Falso se il riquadro non c'è o
   * è fisso (vedi `_finish`).
   */
  scarica(t) {
    if (!t.mesh || t.fisso) return false;
    this.group.remove(t.mesh);
    t.mesh.geometry.dispose();
    Forest.svuota(t);
    Querceto.svuota(t);
    t.mesh = t.lod = t.ranges = t.far = null;
    t.built = false;
    t.walls = null;                                      // l'elenco dei muretti (lo legge difetti.mjs) si rifà con la mesh
    t.rifacimento = true;
    return true;
  },

  /**
   * Fase 4, blocco 8: il riquadro ha il livello «molto lontano»? No nel centro storico e dove ci sono case preparate fuori
   * (`pre.edifici`, parti comuni ai livelli: centro storico, luoghi), il castello (7) o i ruderi dei casini (12): lì la skyline
   * e i monumenti restano quelli del livello lontano.
   */
  _molto(t, pre) {
    return !t.fine && !pre.edifici?.n && !t.buildings.some((b) => b.kind === 7 || b.kind === 12);
  },

  /** Mostra il livello pieno o quello semplificato del riquadro (che da lontano non fa ombra). */
  _setLod(t, far) {
    if (far === true) far = 1; else if (!far) far = 0;    // 0 pieno, 1 lontano, 2 molto lontano (fase 4, blocco 8)
    if (far === 2 && !t.lod.molto) far = 1;
    if (t.far === far) return;
    t.far = far;
    const [a, b] = far === 2 ? t.lod.molto : far ? t.lod.far : t.lod.near;
    t.mesh.geometry.setDrawRange(a * 3, (b - a) * 3);
    t.mesh.castShadow = !far && (!this.light || t.fine);
    for (const o of t.seguaci ?? []) this._segui(t, o);   // landmark-2: la Cattedrale e il suo .glb
  },

  /**
   * Da chiamare a ogni fotogramma: livello di ogni riquadro secondo la distanza dalla camera
   * (dal punto più vicino del riquadro), con l'isteresi di CONFIG.city.lod.
   */
  updateLod(camera) {
    const k = this.light ? 'light' : 'pc', [out, back] = CONFIG.city.lod[k], [mOut, mBack] = CONFIG.city.lod.molto[k];
    const p = camera.position, e = p.x, n = -p.z;
    this._dopoInvio();
    for (const t of this.list) {
      if (!t.mesh) continue;
      const dx = Math.max(t.e0 - e, 0, e - t.e1), dn = Math.max(t.n0 - n, 0, n - t.n1), d = Math.hypot(dx, dn, p.y - t.y);
      const lon = t.far ? d > back : d > out;
      this._setLod(t, lon && t.lod.molto && (t.far === 2 ? d > mBack : d > mOut) ? 2 : lon ? 1 : 0);
    }
    this._invia();
  },

  /**
   * Come Celle._invia: un riquadro costruito ma mai inquadrato teneva la sua copia in memoria (circa 20 MB sul telefono). Uno per
   * fotogramma, solo quando le celle hanno finito, va alla scheda con zero triangoli da disegnare; al fotogramma dopo torna com'era.
   */
  daInviare: [],
  _invia() {
    if (COPIE || Celle.daInviare.length || Celle.inviate.length) return;
    while (this.daInviare.length) {
      const mesh = this.daInviare.pop();
      if (!mesh.parent || !mesh.geometry.attributes.position.array) continue;      // scaricato, o già sulla scheda
      mesh.geometry.setDrawRange(0, 0);
      mesh.frustumCulled = false;
      this._inviato = mesh;
      return;
    }
  },
  _dopoInvio() {
    const mesh = this._inviato;
    if (!mesh) return;
    this._inviato = null;
    mesh.frustumCulled = true;
    const t = this.list.find((x) => x.mesh === mesh);
    if (t) { const far = t.far; t.far = null; this._setLod(t, far); }
  },

  /**
   * Streaming, a ogni fotogramma: costruisce (entro `budget` ms, prima gli inquadrati, poi i più vicini) i riquadri che
   * servono e scarica quelli che non servono più (CONFIG.city.stream). `focus` = [e, n] del mezzo. Vero se ne restano da
   * costruire. Senza scarico (`&copie`, buildAll) costruisce tutta la mappa, come prima.
   */
  stream(camera, focus, budget, areas) {
    if (!this.scarico) return this.buildSome(focus, budget, areas);
    const S = CONFIG.city.stream, t0 = performance.now();
    camera.updateMatrixWorld();
    const F = this._frustum ??= new THREE.Frustum();
    F.setFromProjectionMatrix((this._pv ??= new THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const p = camera.position;
    const dist = (t, e, n) => Math.hypot(Math.max(t.e0 - e, 0, e - t.e1), Math.max(t.n0 - n, 0, n - t.n1));
    const mancano = [], avanzo = [];
    let liberi = 0;
    for (const t of this.list) {
      const d = Math.min(dist(t, p.x, -p.z), dist(t, focus[0], focus[1])), inquadrato = F.intersectsBox(t.box);
      const serve = inquadrato || d < S.carica;
      if (serve) t.visto = t0;
      if (!t.mesh) { if (serve) mancano.push({ t, d, k: inquadrato ? 0 : 1 }); continue; }
      if (t.fisso) continue;
      if (!serve && d > S.scarica && t0 - (t.visto ?? 0) > S.attesa * 1000) { this.scarica(t); continue; }
      liberi++;
      if (!serve) avanzo.push({ t, d });
    }
    if (liberi > S.liberi) {
      avanzo.sort((a, b) => b.d - a.d);
      for (const { t } of avanzo.slice(0, liberi - S.liberi)) this.scarica(t);
    }
    mancano.sort((a, b) => a.k - b.k || a.d - b.d);
    let restano = mancano.length;
    for (const { t } of mancano) {
      this.build(t, areas);
      if (t.built) restano--;
      if (performance.now() - t0 > budget) break;
    }
    return restano > 0;
  },

  /** Costruisce subito i riquadri entro `radius` m da (e, n) (teletrasporto); con lo streaming, tutti quelli entro `carica`. */
  ensure(e, n, radius, areas) {
    if (this.scarico) radius = Math.max(radius, CONFIG.city.stream.carica);
    for (const t of this.list) {
      const dx = Math.max(t.e0 - e, 0, e - t.e1), dn = Math.max(t.n0 - n, 0, n - t.n1);
      if (!t.built && Math.hypot(dx, dn) < radius) this.build(t, areas);
    }
  },

  /** Costruisce in sottofondo i riquadri mancanti, dal più vicino a `focus`, entro `budget` ms. Vero se ne restano. */
  buildSome(focus, budget, areas) {
    const t0 = performance.now();
    const left = this.list.filter((t) => !t.built);
    if (!left.length) return false;
    const d = (t) => Math.hypot((t.e0 + t.e1) / 2 - focus[0], (t.n0 + t.n1) / 2 - focus[1]);
    left.sort((a, b) => d(a) - d(b));
    for (const t of left) {
      this.build(t, areas);
      if (performance.now() - t0 > budget) break;
    }
    return this.list.some((t) => !t.built);
  },

  /**
   * Terreno del riquadro: griglia sfalsata come quella delle fasi 2–3; i vertici di confine
   * restano dritti e, verso un vicino a maglia più larga, seguono le sue maglie.
   * Nel centro storico colori, grotte e abitazioni rupestri come prima; fuori, uso del suolo reale.
   * Con `coarse` la versione lontana (maglia doppia, senza punti per grotte e abitazioni): sui lati
   * verso un vicino i triangoli si dividono nei vertici intermedi della versione piena, così il
   * bordo combacia con il vicino qualunque livello mostri.
   */
  _terrain(t, tb, areas, coarse = false) {
    const T = CONFIG.terrain, c = coarse ? t.cell0 * 2 : t.cell, m = Math.round(this.size / c), stride = m + 1;
    const H = (e, n) => Terrain.heightAt(e, n);
    const vE = new Float32Array(stride * stride), vN = new Float32Array(vE.length), vY = new Float32Array(vE.length);
    const vZone = new Uint8Array(vE.length), vSide = new Int8Array(vE.length);
    const jit = T.jitter * Math.min(c / 5, 2.5);
    const side = this._sides(t);
    const edgeY = (e, n, h, v) => this._edgeY(t, side, e, n, h, v);
    /** Lato di bordo (con un vicino) su cui stanno P e Q, se sono a più di una maglia piena di distanza. */
    const along = (P, Q) => {
      if (Math.hypot(P[0] - Q[0], P[2] - Q[2]) < t.cell * 1.5) return null;
      const on = (a, b, x) => Math.abs(a - x) < 1e-3 && Math.abs(b - x) < 1e-3;
      return on(-P[2], -Q[2], t.n0) ? side.s && 's' : on(-P[2], -Q[2], t.n1) ? side.n && 'n' : on(P[0], Q[0], t.e0) ? side.w && 'w' : on(P[0], Q[0], t.e1) ? side.e && 'e' : null;
    };
    for (let j = 0; j <= m; j++) {
      for (let i = 0; i <= m; i++) {
        const k = j * stride + i;
        let e = t.e0 + i * c, n = t.n0 + j * c;
        const border = i === 0 || i === m || j === 0 || j === m;
        if (!border) {
          e += (hash2(Math.round(e * 7), Math.round(n * 3) + 3) - 0.5) * 2 * jit;
          n += (hash2(Math.round(e * 13) + 5, Math.round(n * 7)) - 0.5) * 2 * jit;
        } else if (j === 0 || j === m) e = t.e0 + this._lungoBordo(t, j ? side.n : side.s, i * c);
        else n = t.n0 + this._lungoBordo(t, i ? side.e : side.w, j * c);
        const s = Terrain.sample(e, n);
        let y = Terrain.finalize(s, e, n);
        // Versione lontana vicino alle vie: la quota più bassa dei dintorni, così un triangolo
        // largo non copre la via in trincea.
        if (coarse && !border && Terrain.conformer.clearance(e, n) < 2 * c) {
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) y = Math.min(y, H(e + a * c / 2, n + b * c / 2));
        }
        if (border) y = edgeY(e, n, j === 0 ? 's' : j === m ? 'n' : null, i === 0 ? 'w' : i === m ? 'e' : null) ?? y;
        vE[k] = e; vN[k] = n; vY[k] = y; vZone[k] = s.zone; vSide[k] = s.side;
      }
    }
    const col = new THREE.Color(), pal = this.pal ?? (this.pal = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => new THREE.Color(x)) : new THREE.Color(v)])));
    const caveSpots = [], dwellSpots = [];
    // Blocco M2: nelle trincee dei sottopassi il terreno si ritaglia (restano i pezzi fuori, sullo stesso piano)
    // (e, solo da vicino, fra le sponde del torrente: Alveo)
    const alveo = coarse ? [] : Alveo.cutsFor(t);
    const cuts = [...Sottopassi.cutsFor(t), ...Trincee.cutsFor(t, this.railLines ?? []), ...alveo];
    // Blocco N1: Piazza Benedetto XIII (sagoma OSM in GEO.centro) lastricata a rombi dallo shader
    const piazza = this._piazza ??= GEO.centro?.piazza?.length ? DATA.pairs(GEO.centro.piazza) : [];
    const pbb = this._piazzaBB ??= piazza.length ? Plane.bbox(piazza) : [0, -1, 0, -1], rombi = [SURF.ROMBI, 0, -1, 0];
    let faceInfo = null;
    const campo = { campo: null, campi: false }, fi12 = new Array(12);
    const cave = Cave.tocca(t), parete = new THREE.Color(), spiazzi = Stazione.tocca(t);
    // coda 04: accanto a una via il bordo tagliato della cava non sta più in alto di lei (i pezzi del taglio sfuggono a MeshFit)
    const ciglio = (e, n) => Terrain.conformer.sottoVia(e, n, Terrain.heightAt(e, n));
    /** Un triangolo del terreno: dove passa una parete di cava si divide, e ogni pezzo prende il colore della sua pendenza. */
    const put = (A, B, D, zone, side) => {
      const S = spiazzi && Stazione.taglia(A, B, D);
      if (S) { for (const P of S) { tinta(...P, zone, side); posa(...P); } return; }
      const K = cave && Cave.taglia(A, B, D, ciglio);
      if (!K) { posa(A, B, D); return; }
      for (const P of K.pezzi) { tinta(...P, zone, side); posa(...P); }
      for (const [a, b, c, out] of K.ritti) tb.tri(a, b, c, Cave.colore(parete, (a[0] + b[0]) / 2, -(a[2] + b[2]) / 2), null, out);
      for (const [a, b, c, d, out] of K.pareti) {
        Cave.colore(parete, (a[0] + b[0]) / 2, -(a[2] + b[2]) / 2);
        tb.quad(a, b, c, d, parete, [SURF.PARETE, a[1], a[1], 0, SURF.PARETE, b[1], b[1], 0, SURF.PARETE, b[1], b[1], 0, SURF.PARETE, a[1], a[1], 0].map((v, k) => (k % 4 === 1 ? (c[1] + d[1]) / 2 : v)), out);
      }
    };
    const posa = (A, B, D) => {
      const pieces = cuts.length ? Sottopassi.clip(A, B, D, cuts, alveo.length ? 1e-5 : 0.01) : null;
      if (!pieces) {
        // estetica 2b: nei campi il peso è per vertice (sfuma ai margini senza salti fra le facce)
        if (faceInfo && faceInfo[0] === SURF.CAMPO && faceInfo[2] !== 2) {
          [A, B, D].forEach((V, k) => { fi12[k * 4] = SURF.CAMPO; fi12[k * 4 + 1] = this._pesoCampo(V[0], -V[2]); fi12[k * 4 + 2] = faceInfo[2]; fi12[k * 4 + 3] = faceInfo[3]; });
          tb.tri(A, B, D, col, fi12, [0, 1, 0]);
        } else tb.tri(A, B, D, col, faceInfo, [0, 1, 0]);
        return;
      }
      const info = faceInfo && (faceInfo[0] !== SURF.CAMPO || faceInfo[2] >= 2) ? (faceInfo[2] === 3 && faceInfo[0] === SURF.CAMPO ? [SURF.CAMPO, 0, 3, faceInfo[3]] : faceInfo) : null;
      for (const P of pieces) {
        for (let k = 1; k + 1 < P.length; k++) tb.tri(P[0], P[k], P[k + 1], col, info, [0, 1, 0]);
        if (alveo.length) Alveo.sponde(tb, P, alveo);
      }
    };
    const pushTri = (a, b, d) => {
      const A = [vE[a], vY[a], -vN[a]], B = [vE[b], vY[b], -vN[b]], D = [vE[d], vY[d], -vN[d]], zone = Math.max(vZone[a], vZone[b], vZone[d]);
      tinta(A, B, D, zone, vSide[a]);
      if (coarse) emit(A, B, D, zone, vSide[a]); else put(A, B, D, zone, vSide[a]);
    };
    /** Colore e tipo di superficie della faccia (`col`, `faceInfo`). */
    const tinta = (A, B, D, zone, lato) => {
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = D[0] - A[0], wy = D[1] - A[1], wz = D[2] - A[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const len = Math.hypot(nx, ny, nz) || 1, slope = ny / len;
      const cy = (A[1] + B[1] + D[1]) / 3, ce = (A[0] + B[0] + D[0]) / 3, cn = (-A[2] - B[2] - D[2]) / 3;
      faceInfo = ce > pbb[0] && ce < pbb[1] && cn > pbb[2] && cn < pbb[3] && Plane.contains(piazza, ce, cn) ? rombi : null;
      let roccia;
      if (Terrain.procWeight(ce, cn) >= 0.5) {
        campo.campi = false;
        roccia = World.faceColor(col, pal, { cy, slope, zone, side: lato, ce, cn, areas }, campo);
        if (campo.campi && !faceInfo) {                  // estetica 2b: i campi verso Botromagno, come fuori dal centro storico
          const k = Relief.coverAt(ce, cn);
          faceInfo = k === COVER.FILARI || k === COVER.ULIVETO ? this._filari(ce, cn, k === COVER.ULIVETO) : k === COVER.CAMPO || k === COVER.CAMPAGNA ? [SURF.CAMPO, 1, 0, 0] : null;
        }
        if (coarse) { /* niente punti per grotte e abitazioni */ }
        else if (zone === ZONE.WALL && slope < 0.55 && lato > 0 && cy < -8) caveSpots.push({ e: ce, n: cn, y: cy, nx: nx / len, nz: nz / len });
        else if (zone === ZONE.WALL && slope < 0.6 && lato < 0 && Math.hypot(ce - setteCamere()[0], cn - setteCamere()[1]) < 40) caveSpots.push({ e: ce, n: cn, y: cy, nx: nx / len, nz: nz / len, sette: true });
        else if (zone === ZONE.SLOPE && slope < 0.62 && lato > 0) dwellSpots.push({ e: ce, n: cn, y: cy, nx: nx / len, nz: nz / len });
      } else {
        campo.campo = null;
        roccia = this._groundColor(col, pal, { cy, slope, zone, ce, cn }, campo);
        if (campo.campo && !faceInfo) faceInfo = campo.campo;
      }
      // Estetica 1: le pareti ripide di roccia (cigli tagliati, falesia, gola) prendono il tipo PARETE: strati, colature e
      // ombra alla base dallo shader, anche da lontano, senza triangoli in più. a = quota del piede, b = quota della cima,
      // solo se lì la parete finisce davvero (3 m più in fuori il terreno non scende ancora / 3 m più in dentro non sale).
      if (roccia && slope < 0.6 && !faceInfo) {
        const h = Math.hypot(nx, nz) || 1, de = nx / h, dn = -nz / h;
        const lo = A[1] <= B[1] && A[1] <= D[1] ? A : B[1] <= D[1] ? B : D;
        const hi = A[1] >= B[1] && A[1] >= D[1] ? A : B[1] >= D[1] ? B : D;
        const piede = H(lo[0] + 3 * de, -lo[2] + 3 * dn) > lo[1] - 1.5 ? lo[1] : -999;
        const cima = H(hi[0] - 3 * de, -hi[2] - 3 * dn) < hi[1] + 1.5 ? hi[1] : 999;
        faceInfo = [SURF.PARETE, piede, cima, 0];
      }
    };
    /** Versione lontana: divide il triangolo sui lati di bordo lunghi (vedi sopra). */
    const emit = (A, B, D, zone, lato) => {
      const V = [A, B, D];
      for (let q = 0; q < 3; q++) {
        const P = V[q], Q = V[(q + 1) % 3], R = V[(q + 2) % 3], sd = along(P, Q);
        if (!sd) continue;
        const h = sd === 's' || sd === 'n', mezzo = (a, b) => this._lungoBordo(t, side[sd], (this._lungoBordo(t, side[sd], a, true) + this._lungoBordo(t, side[sd], b, true)) / 2);
        const e = h ? t.e0 + mezzo(P[0] - t.e0, Q[0] - t.e0) : P[0], n = h ? -P[2] : t.n0 + mezzo(-P[2] - t.n0, -Q[2] - t.n0);
        const M = [e, edgeY(e, n, h ? sd : null, h ? null : sd) ?? H(e, n), -n];
        emit(P, M, R, zone, lato); emit(M, Q, R, zone, lato);
        return;
      }
      put(A, B, D, zone, lato);
    };
    // Versione lontana: primo triangolo di ogni cella, per ritrovare in fretta la quota (vie lontane)
    const punto = (k) => [vE[k], vN[k], vY[k], vZone[k], vSide[k]], mezzo = (A, B) => { const e = (A[0] + B[0]) / 2, n = (A[1] + B[1]) / 2; return [e, n, H(e, n), Math.max(A[3], B[3]), A[4]]; };
    const cells = coarse ? (t.farCells = { m, c, start: new Int32Array(m * m + 1) }).start : null;
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const k00 = j * stride + i, k10 = k00 + 1, k01 = k00 + stride, k11 = k01 + 1;
        if (cells) cells[j * m + i] = tb.n;
        // gola a sud: da vicino le celle lungo il torrente si dividono in quattro
        const pezzi = coarse ? null : MeshFit.pezzi(t, i, j, punto, mezzo);
        if (pezzi) {
          for (const p of pezzi) {
            const [A, B, D] = p.map((v) => [v[0], v[2], -v[1]]), zone = Math.max(p[0][3], p[1][3], p[2][3]);
            tinta(A, B, D, zone, p[0][4]);
            put(A, B, D, zone, p[0][4]);
          }
          continue;
        }
        if ((i + j) & 1) { pushTri(k00, k10, k11); pushTri(k00, k11, k01); }
        else { pushTri(k00, k10, k01); pushTri(k10, k11, k01); }
      }
    }
    if (cells) cells[m * m] = tb.n;
    if (!coarse) {
      t._vy = vY;                                       // quote dei vertici: i muretti delle vie le leggono (blocco M1)
      if (!t.rifacimento) this.stats.terreno += 2 * m * m;
      let sum = 0;
      for (const y of vY) sum += y;
      t.y = sum / vY.length;                            // quota media: serve alla scelta del livello
    }
    // Fianco della zolla, a strati di tufo, sui lati di bordo
    const n0 = tb.n, skirt = new THREE.Color('#ffffff'), info = [SURF.SKIRT, 0, 0, 0];
    const wall = (k0, k1, out) => {
      const x0 = vE[k0], z0 = -vN[k0], y0 = vY[k0], x1 = vE[k1], z1 = -vN[k1], y1 = vY[k1], yb = T.baseY;
      const rotto = cave && Cave.lungoBordo([x0, y0, z0], [x1, y1, z1], H);     // una parete di cava arriva al bordo della zolla
      if (rotto) for (const [P, Q] of rotto) tb.quad([P[0], yb, P[2]], [Q[0], yb, Q[2]], Q, P, skirt, info, out);
      else tb.quad([x0, yb, z0], [x1, yb, z1], [x1, y1, z1], [x0, y0, z0], skirt, info, out);
    };
    if (!side.s) for (let i = 0; i < m; i++) wall(i, i + 1, [0, 0, 1]);
    if (!side.n) for (let i = 0; i < m; i++) wall(m * stride + i, m * stride + i + 1, [0, 0, -1]);
    if (!side.w) for (let j = 0; j < m; j++) wall(j * stride, (j + 1) * stride, [-1, 0, 0]);
    if (!side.e) for (let j = 0; j < m; j++) wall(j * stride + m, (j + 1) * stride + m, [1, 0, 0]);
    if (!coarse && !t.rifacimento) this.stats.fianchi += tb.n - n0;
    return { caveSpots, dwellSpots };
  },

  /**
   * Blocco N5b: tra i due cigli della gravina (Ravine.locate) dove l'uso del suolo è campagna, campo o macchia: roccia.
   * Ravine.locate scorre tutte le polilinee: si chiede solo vicino al torrente (Ravine.bed) e si tiene in una cache a celle di 12 m.
   */
  _banks(e, n) {
    const b = Ravine.bed(e, n);
    if (b.d > 120 || b.ctr > 0.5) return false;
    const code = Relief.coverAt(e, n);
    if (code !== COVER.CAMPAGNA && code !== COVER.CAMPO && code !== COVER.MACCHIA) return false;
    const k = Math.round(e / 12) * 8191 + Math.round(n / 12), cache = (this._bankCache ??= new Map());
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = Ravine.locate(e, n).t < 1));
    return v;
  },

  /**
   * Estetica 2b: peso del disegno dei campi nel vertice (e, n), da 0 a 1: la parte di campagna (campi, uliveti, vigne, filari)
   * nei dintorni (centro e 4 punti a 22 m), zero vicino al torrente e ai cigli (Ravine.bed < 25 m). In cache a passo di 0,5 m:
   * un vertice condiviso da due facce ha lo stesso peso.
   */
  _pesoCampo(e, n) {
    const k = Math.round(e * 2) * 131071 + Math.round(n * 2), cache = (this._pesoCache ??= new Map());
    let w = cache.get(k);
    if (w !== undefined) return w / 100;                 // in centesimi: un intero piccolo pesa meno di un decimale
    const ok = (x, y) => { const c = Relief.coverAt(x, y); return c === COVER.CAMPAGNA || c === COVER.CAMPO || c === COVER.FILARI || c === COVER.ULIVETO || c === COVER.VIGNA ? 1 : 0; };
    w = (2 * ok(e, n) + ok(e + 22, n) + ok(e - 22, n) + ok(e, n + 22) + ok(e, n - 22)) / 6;
    w = Math.max(0, (w - 0.35) / 0.65);
    if (w > 0) w *= Math.min(1, Math.max(0, (Ravine.bed(e, n).d - 25) / 30));
    if (cache.size > 400000) cache.clear();
    cache.set(k, (w = Math.round(w * 100)));
    return w / 100;
  },

  /** Estetica 2b: info dei filari nella faccia di (e, n): angolo dell'uliveto di GEO.uliveti che la contiene, o un campo semplice (null con `solo`). */
  _filari(e, n, solo = false) {
    const L = this._olv ??= (GEO.uliveti ?? []).map(([a, ...flat]) => {
      const ring = DATA.pairs(flat), r = (a * Math.PI) / 180;
      return { ring, bb: Plane.bbox(ring), r, u: [Math.cos(r), Math.sin(r)], v: [-Math.sin(r), Math.cos(r)] };
    });
    for (const U of L) {
      const [a, b, c, d] = U.bb;
      if (e >= a && e <= b && n >= c && n <= d && Plane.contains(U.ring, e, n)) return [SURF.CAMPO, 1, 1, U.r];
    }
    return solo ? null : [SURF.CAMPO, 1, 0, 0];
  },

  /**
   * Canyon a nord-ovest: sotto quale `slope` (coseno della pendenza) una faccia è roccia. Nel gerbido e fra le linee «roccia
   * affiorante» della CTR già da 24°, uguale sulle due sponde; nei campi e negli incolti da 37° come altrove.
   */
  _ripido(e, n) { const k = Relief.coverAt(e, n); return k === COVER.GERBIDO || k === COVER.ROCCIA ? 0.915 : 0.8; },

  /** Nella gola (a sud, o dal Ponte Acquedotto alla pineta), dove le ripe sono quelle della CTR (Relief.ripe)? Lì da 33° in su è roccia viva, anche accanto a un campo. */
  _inGola(e, n) { return Relief.ripe.some((G) => e > G.e0 && e < G.e1 && n > G.n0 && n < G.n1) && Ravine.bed(e, n).d < 75; },

  /** Colore del suolo fuori dal centro storico: pareti di roccia, letto del torrente, uso del suolo reale. */
  _groundColor(c, pal, { cy, slope, zone, ce, cn }, out = null) {
    const r = hash2(Math.round(ce * 3), Math.round(cn * 3));
    const fields = () => { const f = fbm(ce * 0.012, cn * 0.012, 2); return f > 0.12 ? pal.fieldOlive : f < -0.12 ? pal.fieldOchre : pal.fieldGold; };
    const ctr = out && Campi.dentro(ce, cn), colto = ctr && Campi.coltivato(ce, cn);      // campi e suoli veri a nord-ovest e a sud
    const gola = !colto && Gola.rock(ce, cn);          // blocco N5: nella gola di Capotenda calcare chiaro a strati
    let roccia = false;                                // estetica 1: parete di roccia a strati (tipo PARETE nello shader)
    if (gola && zone === ZONE.FLOOR) c.copy(GOLA.pal[0]).lerp(pal.scrub, r > 0.6 ? 0.55 : 0.12);
    else if (zone === ZONE.FLOOR) { c.copy(r > 0.35 ? pal.scrub : pal.scrubDark); if (ctr) c.lerp(pal.scrub, 0.45); }
    else if (gola && slope < 0.85) {
      const band = Math.floor((cy - CONFIG.terrain.floorY) / 2.2);
      c.copy(GOLA.pal[((band % 4) + 4) % 4]).lerp(pal.scrub, slope > 0.68 ? 0.45 : r > 0.85 ? 0.3 : 0);
      roccia = true;
    } else if (Meninni.inside(ce, cn)) {
      c.copy(pal.scrubDark).lerp(pal.fieldOchre, 0.3 + r * 0.25).multiplyScalar(0.8);   // blocco N4: aghi e ombra sotto i pini del Casino
      if (slope < 0.9) c.lerp(pal.slope, 0.25);
    } else if (slope > 0.85 && Stazione.suolo(ce, cn)) {
      c.copy(Stazione.suolo(ce, cn)).multiplyScalar(0.97 + r * 0.06);      // piazzale sterrato, parcheggi e cantiere (Earth)
    } else if (Sportland.gravel(ce, cn)) {
      c.set('#d9d1bd').lerp(pal.townGround, r * 0.3);                     // blocco N5b: il piazzale sterrato davanti ai campi di Sportland
    } else if ((ctr || cn > 0) && slope < 0.84 && this._inGola(ce, cn)) {
      World.rockColor(c, ce, cn);                        // calcare chiaro, con la macchia a chiazze sulle facce meno ripide (Earth)
      if (slope > 0.7 && fbm(ce * 0.06, cn * 0.06, 2) > 0.12) c.lerp(pal.scrubDark, 0.5);
      roccia = true;
    } else if (slope < (colto ? 0.6 : ctr || cn > 285 ? this._ripido(ce, cn) : 0.8)) {
      const band = Math.floor((cy - CONFIG.terrain.floorY) / 3.2);        // strati di tufo, come nel canyon
      if (Relief.coverAt(ce, cn) === COVER.CAVA) { Cave.colore(c, ce, cn).multiplyScalar(0.95); roccia = true; }      // le scarpate fra una cava e l'altra
      else c.copy(pal.strata[((band % 4) + 4) % 4]).lerp(pal.scrub, slope > 0.7 ? 0.35 : 0);
      if (fbm(ce * 0.035, cn * 0.035, 2) > 0.22) c.lerp(pal.scrubDark, roccia ? 0.25 : 0.55);   // blocco N5b: chiazze di macchia sulla roccia (satellite)
      else roccia = true;
    } else if ((!ctr || (cn < 0 && Campi.at(ce, cn).tipo === 0)) && this._banks(ce, cn)) {      // a sud la CTR non classifica le sponde
      // blocco N5b (richiesta del committente): le sponde della gravina tra i due cigli sono calcare grigio-bianco con la
      // macchia a chiazze (satellite: sotto lo stadio e lungo tutto il torrente), non campi
      const band = Math.floor((cy - CONFIG.terrain.floorY) / 3.2);
      c.copy(pal.strata[((band % 4) + 4) % 4]).lerp(pal.scrub, r > 0.8 ? 0.4 : 0);
      if (fbm(ce * 0.035, cn * 0.035, 2) > 0.12) c.lerp(pal.scrubDark, 0.6);
    } else {
      let campo = 0;
      const code = Relief.coverAt(ce, cn), neutro = this._neutro ??= new THREE.Color('#ada468'), vero = [SURF.CAMPO, 1, 2, neutro.r * 0.3 + neutro.g * 0.5 + neutro.b * 0.2];
      if (ctr && (code === COVER.CAMPAGNA || code === COVER.CAMPO || code === COVER.ULIVETO || (code === COVER.VIGNA && (colto || ce < -840)))) {
        // il colore del campo lo mette lo shader (Campi); qui il suolo di margine, e il chiaro-scuro della faccia
        const f = fbm(ce * 0.03, cn * 0.03, 2);
        c.copy(neutro).lerp(pal.scrub, f > 0.08 ? 0.75 : 0.2 * r).multiplyScalar(0.94 + r * 0.12);        // incolto: erba secca, a chiazze d'arbusti
        if (r > 0.93 && !colto) c.lerp(this._sassi ??= new THREE.Color('#c9bf9f'), 0.5);
        out.campo = vero;
        return false;
      }
      switch (code) {
        // canyon a nord-ovest: erba secca e macchia bassa sul calcare, a chiazze
        case COVER.GERBIDO: {
          const f = fbm(ce * 0.04, cn * 0.04, 2);
          c.copy(pal.scrub).lerp(this._secca ??= new THREE.Color('#b9ad7c'), 0.5 + r * 0.25);
          if (f > 0.14) c.lerp(pal.scrubDark, 0.4); else if (f < -0.16 || r > 0.9) c.lerp(this._calcare ??= new THREE.Color('#cbc2a8'), 0.65);
          break;
        }
        case COVER.CITTA: c.copy(pal.townGround).lerp(pal.paving, 0.35 + r * 0.3); break;
        case COVER.PIAZZA: c.copy(pal.plaza); break;
        case COVER.PARCO: c.copy(pal.park).lerp(pal.fieldOlive, r * 0.3); break;
        case COVER.SPORT: c.set('#7f9e48'); break;
        case COVER.BOSCO: c.copy(pal.scrubDark).lerp(pal.park, r * 0.4); break;
      case COVER.QUERCE: c.copy(pal.scrubDark).lerp(pal.fieldOchre, 0.25 + r * 0.2); break;   // lettiera di foglie
        case COVER.FITTO: c.copy(pal.scrubDark).lerp(pal.fieldOchre, 0.35 + r * 0.25).multiplyScalar(0.9); break;   // foglie nel bosco fitto (blocco L)
        case COVER.BRUCIATO: c.copy(pal.scrub).lerp(c.set('#8f8676'), 0.55 + r * 0.2); break;   // dopo gli incendi del 2017 e 2021
        case COVER.MACCHIA: c.copy(pal.scrub).lerp(pal.fieldGold, r * 0.3); break;
        case COVER.ULIVETO: c.copy(pal.fieldOlive).lerp(pal.scrub, 0.3); campo = 3; break;   // estetica 2b: filari se dentro GEO.uliveti
        case COVER.INDUSTRIA: c.set('#cdbfa6'); break;
        case COVER.CIMITERO: c.set('#d8cdb6'); break;
        case COVER.CAVA: { const f = fbm(ce * 0.03, cn * 0.03, 2); c.set('#dccfb2').lerp(pal.scrub, f > 0.12 ? 0.45 : 0.1 + r * 0.12); break; }      // polvere di tufo, con l'erba a chiazze
        case COVER.ROCCIA: World.rockColor(c, ce, cn); break;
        case COVER.VIGNA: c.copy(pal.townGround).lerp(pal.fieldOlive, 0.3 + r * 0.15); break;   // blocco N5: terra chiara tra i filari
        case COVER.FILARI: c.copy(pal.fieldOlive).lerp(pal.townGround, 0.35 + r * 0.15); campo = 2; break;   // blocco N5b: terra lavorata tra gli ulivi
        case COVER.CAMPO: c.copy(fields()); campo = 1; break;
        default: c.copy(fields()).lerp(pal.scrub, 0.18); campo = 1;
      }
      // estetica 2b: appezzamenti e filari disegnati dallo shader (tipo CAMPO), solo in piano
      if (ctr && (code === COVER.GERBIDO || code === COVER.ROCCIA || code === COVER.CIMITERO || Campi.at(ce, cn).tipo > 4)) out.campo = vero;       // anche qui il confine del campo accanto è quello vero
      if (out && campo) out.campo = campo === 1 ? [SURF.CAMPO, 1, 0, 0] : this._filari(ce, cn, campo === 3);
      if (slope < 0.9) c.lerp(pal.slope, 0.4);
      // bosco-reale: attorno a Quercus, masseria e vivaio i suoli della CTR li mette lo shader sopra questo colore
      if (out && Campi.nelBosco(ce, cn)) out.campo = [SURF.CAMPO, 1, 3, c.r * 0.3 + c.g * 0.5 + c.b * 0.2];
    }
    c.multiplyScalar(0.95 + r * 0.1);
    return roccia;
  },

  /** La quota più alta fra `y` e la maglia lontana del riquadro t in (x, z), cercata nelle celle attorno (t.farCells). */
  _sopra(t, tb, x, z, y) {
    const P = (t.farTb ?? tb).pos, F = t.farCells;      // blocco 8: il terreno lontano sta nel suo builder
    if (!F) return y;
    const i = Math.floor((x - t.e0) / F.c), j = Math.floor((-z - t.n0) / F.c);
    if (i < 0 || j < 0 || i >= F.m || j >= F.m) return y;
    for (let q = Math.max(0, j - 1) * F.m + Math.max(0, i - 1), last = Math.min(F.m - 1, j + 1) * F.m + Math.min(F.m - 1, i + 1); q <= last; q++) {
      if (q % F.m < i - 1 || q % F.m > i + 1) continue;
      for (let k = F.start[q]; k < F.start[q + 1]; k++) {
        const p = k * 9, ax = P[p], az = P[p + 2], bx = P[p + 3], bz = P[p + 5], cx = P[p + 6], cz = P[p + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-9) continue;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
        if (l1 >= -1e-4 && l2 >= -1e-4 && l3 >= -1e-4) return Math.max(y, l1 * P[p + 1] + l2 * P[p + 4] + l3 * P[p + 7] + 0.15);
      }
    }
    return y;
  },

  /**
   * Nastri delle vie (asfalto, marciapiedi, sterrato: li disegna lo shader) e gli incroci.
   * Con `far` la versione lontana: tratti lunghi, un po' più alti sul terreno a maglia larga,
   * dischi degli incroci a 6 spicchi; nel centro storico chianche in tinta unita.
   */
  _roads(t, tb, roads = [], nodes = [], far = false) {
    const lift = far ? 0.3 : CONFIG.city.roadLift, white = new THREE.Color('#ffffff');
    /**
     * Versione lontana: la via resta sopra il terreno lontano del riquadro (maglia larga), cercato
     * nelle celle attorno al punto (t.farCells).
     */
    const above = (x, z, y) => this._sopra(t, tb, x, z, y);
    const pal = this.rpal ??= { paving: new THREE.Color(PALETTE.paving), foot: new THREE.Color('#d9cba8') };
    const L = [0, 0, 0], R = [0, 0, 0], plain = [SURF.PLAIN, 0, 0, 0];
    const kindOf = (edge) => (edge.dirt ? SURF.DIRT : edge.urban || edge.foot ? SURF.STREET : SURF.ROAD);
    for (const { edge, a, b, z0 } of roads) {
      if (edge.wet && (edge.wet[a] || edge.wet[b])) continue;   // blocco N5: sul guado i sassi, non il sentiero
      const S = edge.samples, half = edge.width / 2, kind = kindOf(edge);
      const dash = edge.cls <= 1 && half >= 3.5 && !edge.dirt ? 100 : 0;
      const side = (i, out, sgn) => {
        const i0 = Math.max(0, i - 1) * 3, i1 = Math.min(edge.count, i + 1) * 3;
        let tx = S[i1] - S[i0], tz = S[i1 + 2] - S[i0 + 2];
        const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        out[0] = S[i * 3] - tz * half * sgn; out[1] = S[i * 3 + 1] + lift; out[2] = S[i * 3 + 2] + tx * half * sgn;
        if (far) out[1] = Math.max(above(out[0], out[2], out[1]), above(S[i * 3], S[i * 3 + 2], out[1]));
        return out;
      };
      const La = [...side(a, L, 1)], Ra = [...side(a, R, -1)], Lb = [...side(b, L, 1)], Rb = [...side(b, R, -1)];
      if (z0) {                                         // blocco N1: anche da lontano la superficie OSM
        const k0 = PAVING[edge.surface] ?? SURF.PAVE, sa = a * edge.step, sb = b * edge.step;
        tb.quad(La, Ra, Rb, Lb, edge.foot ? pal.foot : pal.paving, [k0, half, half, sa, k0, -half, half, sa, k0, -half, half, sb, k0, half, half, sb], [0, 1, 0]);
        continue;
      }
      // blocco M2: i tratti a piedi lastricati fuori dal centro storico (parchi, scale, Fiera) in pietra chiara
      pal.stone ??= new THREE.Color('#dcd6c8');
      // blocco M3: nel sottopassaggio pedonale della stazione, da vicino, gradini veri dove la rampa supera il 12%
      if (edge.walk && !far && edge.under?.chain.walk && this._steps(tb, La, Ra, Lb, Rb, pal, plain)) continue;
      if (edge.walk && !edge.dirt) {                    // coda 03: anche i tratti a piedi hanno il muretto dove resterebbero sospesi
        tb.quad(La, Ra, Rb, Lb, pal.stone, plain, [0, 1, 0]);
        if (!far) { this._wall(t, tb, La, Lb, S, a, b); this._wall(t, tb, Ra, Rb, S, a, b); }
        continue;
      }
      const sa = a * edge.step, sb = b * edge.step, h = half + dash;
      const info = [kind, -half, h, sa, kind, half, h, sa, kind, half, h, sb, kind, -half, h, sb];
      tb.quad(La, Ra, Rb, Lb, white, info, [0, 1, 0]);
      if (edge.ponte) this._ponteVia(tb, edge, a, b, La, Ra, Lb, Rb);
      else if (!far) { this._wall(t, tb, La, Lb, S, a, b); this._wall(t, tb, Ra, Rb, S, a, b); }
    }
    for (const edge of new Set(roads.map((q) => q.edge))) if (edge.ponte?.luci) this._ponteArcate(t, tb, edge, far);
    const spokes = far ? 6 : 14;
    for (const node of nodes) {
      const r = node.plaza || Math.max(...node.edges.map((e) => e.width)) / 2 + 0.2;
      const z0 = this.inZ0(node.e, node.n);
      const kind = node.edges.every((e) => e.dirt) ? SURF.DIRT : SURF.STREET;
      let y = node.y + lift + 0.03;
      if (far) for (let k = 0; k <= spokes; k++) y = k < spokes ? above(node.pos.x + Math.cos((k / spokes) * TAU) * r, node.pos.z + Math.sin((k / spokes) * TAU) * r, y) : above(node.pos.x, node.pos.z, y);
      // b = 50 (sotto 90): niente mezzeria, con 99 il disco intero prendeva il colore della striscia (blocco M1)
      const info = z0 ? [this.discPaving(node), 0, -1, 0] : [kind, 0, 50, 0], color = z0 ? pal.paving : white;
      // Da vicino l'orlo segue le vie che arrivano (blocco M1): sulle vie in salita il disco non resta piatto.
      const rim = far || z0 ? null : this.discRim(node), ry = (k) => (rim ? rim.ys[k] + lift + 0.03 : y);
      for (let k = 0; k < spokes; k++) {
        const a0 = (k / spokes) * TAU, a1 = ((k + 1) / spokes) * TAU;
        tb.tri([node.pos.x, y, node.pos.z], [node.pos.x + Math.cos(a0) * r, ry(k), node.pos.z + Math.sin(a0) * r], [node.pos.x + Math.cos(a1) * r, ry(k + 1), node.pos.z + Math.sin(a1) * r], color, info, [0, 1, 0]);
      }
    }
  },

  /**
   * Gradini (blocco M3) al posto della rampa tra i bordi La–Ra e Lb–Rb: alzate da 16 cm, pedate
   * uguali, più il frontalino di ogni alzata. Falso (e niente gradini) se la pendenza resta entro il 12%.
   */
  _steps(tb, La, Ra, Lb, Rb, pal, info) {
    const run = Math.hypot((La[0] + Ra[0] - Lb[0] - Rb[0]) / 2, (La[2] + Ra[2] - Lb[2] - Rb[2]) / 2), rise = Lb[1] - La[1];
    if (run < 0.5 || Math.abs(rise) <= 0.12 * run) return false;
    const n = Math.max(1, Math.round(Math.abs(rise) / 0.16)), riser = pal.riser ??= new THREE.Color('#b9b09e');
    const at = (A, B, u, y) => [lerp(A[0], B[0], u), y, lerp(A[2], B[2], u)];
    const fx = (Lb[0] + Rb[0] - La[0] - Ra[0]) / 2 / run, fz = (Lb[2] + Rb[2] - La[2] - Ra[2]) / 2 / run, up = Math.sign(rise);
    // quote su una griglia comune di 16 cm: i gradini di due tratti vicini combaciano
    const q = (k) => Math.round((La[1] + (rise * (k + 0.5)) / n) / 0.16) * 0.16;
    for (let k = 0; k < n; k++) {
      const u0 = k / n, u1 = (k + 1) / n, y = q(k);
      tb.quad(at(La, Lb, u0, y), at(Ra, Rb, u0, y), at(Ra, Rb, u1, y), at(La, Lb, u1, y), k % 2 ? pal.stone : pal.tread ??= riser.clone().lerp(pal.stone, 0.75), info, [0, 1, 0]);
      const y2 = k + 1 < n ? q(k + 1) : y;                               // alzata verso la pedata dopo
      if (y2 !== y) tb.quad(at(La, Lb, u1, Math.min(y, y2)), at(Ra, Rb, u1, Math.min(y, y2)), at(Ra, Rb, u1, Math.max(y, y2)), at(La, Lb, u1, Math.max(y, y2)), riser, info, [-fx * up, 0, -fz * up]);
    }
    return true;
  },

  /** Quota della maglia vicina nel punto (e, n), dai vertici del riquadro costruito; altrimenti quella del terreno. */
  _meshY(e, n) {
    const t = this.at(e, n), c = this._corrente;
    let vy = t?._vy;
    // La maglia di un vicino c'è solo se era già costruito: a riquadro rifatto si usano gli stessi vicini della prima volta,
    // così i muretti (e tutta la geometria) tornano identici.
    if (vy && c && t !== c) {
      if (!c.rifacimento) (c.vicini ??= new Set()).add(t);
      else if (!c.vicini?.has(t)) vy = null;
    }
    const L = vy && MeshFit.locate(t, e, n, this._ml ??= { k: [0, 0, 0], l: [0, 0, 0] });
    if (!L) return Terrain.heightAt(e, n);
    return MeshFit._fine(t, L.i, L.j, e, n, (k) => vy[k]) ?? L.l[0] * vy[L.k[0]] + L.l[1] * vy[L.k[1]] + L.l[2] * vy[L.k[2]];
  },

  /**
   * Muretto di contenimento sotto il bordo P–Q di una via (blocco M1): solo dove la maglia, appena
   * fuori dal bordo, resta più di 65 cm sotto la via (agli incroci in forte pendenza nessun
   * triangolo può seguire tutte le vie). Parte dal bordo e scende fin sotto il terreno.
   */
  _wall(t, tb, P, Q, S, a, b) {
    const out = (X, i) => { const dx = X[0] - S[i * 3], dz = X[2] - S[i * 3 + 2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const oa = out(P, a), ob = out(Q, b);
    const ya = this._meshY(P[0] + oa[0] * 0.3, -(P[2] + oa[1] * 0.3)), yb = this._meshY(Q[0] + ob[0] * 0.3, -(Q[2] + ob[1] * 0.3));
    // branch quote-dtm: anche a metà del tratto, dove la scarpata può essere più bassa che ai capi
    const me = (P[0] + Q[0]) / 2, mz = (P[2] + Q[2]) / 2, ym = this._meshY(me + (oa[0] + ob[0]) * 0.15, -(mz + (oa[1] + ob[1]) * 0.15));
    const giu = Math.max(0, (Math.min(ya, P[1]) + Math.min(yb, Q[1])) / 2 - ym);
    // coda 03: la scarpata può scendere ancora a 60 cm dal bordo, e il piede del muretto deve arrivare fin lì
    const la = this._meshY(P[0] + oa[0] * 0.6, -(P[2] + oa[1] * 0.6)), lb = this._meshY(Q[0] + ob[0] * 0.6, -(Q[2] + ob[1] * 0.6));
    if (P[1] - Math.min(ya, la) < 0.65 && Q[1] - Math.min(yb, lb) < 0.65 && (P[1] + Q[1]) / 2 - ym < 0.65) return;
    const c = this._wallCol ??= new THREE.Color('#c4ad80');
    const nx = (oa[0] + ob[0]) / 2, nz = (oa[1] + ob[1]) / 2;
    tb.quad([P[0], Math.min(ya, la, P[1]) - 0.25 - giu, P[2]], [Q[0], Math.min(yb, lb, Q[1]) - 0.25 - giu, Q[2]], [Q[0], Q[1], Q[2]], [P[0], P[1], P[2]], c, null, [nx, 0, nz]);
    (t.walls ??= []).push([P[0], -P[2], Q[0], -Q[2], Math.min(ya, yb, la, lb) - 0.25 - giu]);
  },

  /**
   * Binari: massicciata larga 3,2 m, traversine e rotaie disegnate dallo shader. Con `rialzo` (versione lontana) si ridisegnano
   * solo i pezzi che la maglia larga coprirebbe: prima vicino a Via Madonna della Stella la FAL sembrava interrotta per 20 m.
   */
  _rails(t, tb, rialzo = false) {
    if (!rialzo) PontiFerro.build(t, tb, this);          // le arcate (da vicino e da lontano le stesse)
    const white = new THREE.Color('#ffffff'), half = 1.6;
    for (const { line, i } of t.rails) {
      const P = line.pts, g = line.gauge ? 0.72 : 0.48;
      const at = (k) => {
        const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ne = -(b[1] - a[1]) / l, nn = (b[0] - a[0]) / l, y = line.ys[k] + 0.15;
        return [[P[k][0] + ne * half, y, -(P[k][1] + nn * half)], [P[k][0] - ne * half, y, -(P[k][1] - nn * half)]];
      };
      const [La, Ra] = at(i), [Lb, Rb] = at(i + 1), sa = i * 4, sb = (i + 1) * 4;
      if (rialzo) {                                      // solo i pezzi che la maglia lontana copre, appoggiati sopra
        if (line.bridge) continue;
        const V = [La, Ra, Lb, Rb], su = [[La, Ra], [Lb, Rb]].map(([A, B]) => Math.max(...[0, 0.5, 1].map((k) => this._sopra(t, tb, lerp(A[0], B[0], k), lerp(A[2], B[2], k), A[1]))));
        if (su[0] - La[1] < 0.16 && su[1] - Lb[1] < 0.16) continue;
        V.forEach((v, k) => { v[1] = su[k >> 1] + 0.1; });
        this.railAlzati = (this.railAlzati ?? 0) + 1;
      }
      tb.quad(La, Ra, Rb, Lb, white, [SURF.RAIL, half, g, sa, SURF.RAIL, -half, g, sa, SURF.RAIL, -half, g, sb, SURF.RAIL, half, g, sb], [0, 1, 0]);
      if (line.bridge) this._viaduct(tb, line, i, La, Ra, Lb, Rb);
    }
  },

  /**
   * Blocco M2: i ponti dei binari (viadotti OSM, come a Via Spinazzola) hanno l'impalcato sotto la
   * massicciata, i muretti ai lati e le pile ogni 16 m, fino al terreno; niente pile sulle vie.
   */
  _viaduct(tb, line, i, La, Ra, Lb, Rb) {
    const pal = this._vpal ??= { slab: new THREE.Color('#c9bda2'), pier: new THREE.Color('#bfb196'), wall: new THREE.Color('#d6cbb0') };
    const P = line.pts, dx = Lb[0] - La[0], dz = Lb[2] - La[2], l = Math.hypot(dx, dz) || 1, w = 0.6;
    const nx = -dz / l, nz = dx / l;                                  // di traverso, verso sinistra
    const grow = (A, s) => [A[0] + nx * w * s, A[1], A[2] + nz * w * s];
    const L0 = grow(La, 1), L1 = grow(Lb, 1), R0 = grow(Ra, -1), R1 = grow(Rb, -1), d = 0.85;
    const low = (A) => [A[0], A[1] - d, A[2]];
    const archi = PontiFerro.di(line);                                                       // ponte ad arcate: niente soletta né pile
    if (!archi) tb.quad(low(L0), low(L1), low(R1), low(R0), pal.slab, null, [0, -1, 0]);     // intradosso
    for (const [A, B, s] of [[L0, L1, 1], [R0, R1, -1]]) {
      tb.quad(low(A), low(B), [B[0], B[1] + 0.55, B[2]], [A[0], A[1] + 0.55, A[2]], pal.wall, null, [nx * s, 0, nz * s]);   // fianco e muretto
      tb.quad(low(A), low(B), [B[0], B[1] + 0.55, B[2]], [A[0], A[1] + 0.55, A[2]], pal.wall, null, [-nx * s, 0, -nz * s]);
    }
    if (archi || i % 4 !== 2) return;
    const e = P[i][0], n = P[i][1], top = line.ys[i] + 0.15 - d, ground = Terrain.heightAt(e, n);
    if (top - ground < 1.5 || Terrain.conformer.clearance(e, n) < 2.2) return;
    tb.box(e, n, ground - 0.4, 1.1, top - ground + 0.4, 3.6, [dx / l, -dz / l], pal.pier);
  },

  /**
   * Edificio della città moderna: prisma sulla sagoma reale (con i cortili), tetto piano a
   * terrazza; le chiese in pietra con il tetto a capanna, il Castello Svevo come rovina
   * merlata. Finestre e negozi li disegna lo shader.
   */
  _building(tb, b, far = false) {
    const pal = this.bpal ?? (this.bpal = {
      walls: PALETTE.facadesNew.map((h) => new THREE.Color(h)), roofs: PALETTE.roofFlat.map((h) => new THREE.Color(h)),
      tiles: PALETTE.roofTiles.map((h) => new THREE.Color(h)), stone: new THREE.Color(PALETTE.stone), stoneDark: new THREE.Color(PALETTE.stoneDark),
      shed: new THREE.Color('#d9d2c4'), shedRoof: new THREE.Color('#b9b4ac'), canopy: new THREE.Color('#a39b8e'),
      school: [new THREE.Color('#d6ab74'), new THREE.Color('#c98f6a')], schoolRoof: new THREE.Color('#a9a197'), rosa: new THREE.Color('#e6ada4'),
    });
    let { kind, rings, ground, base, top, seed } = b;
    if (kind === 7) return this._castle(tb, b, pal, far);
    if (kind === 14) return Cimitero.building(tb, b, far, SURF.CAPPELLA);      // le file di cappelle del cimitero
    if (kind === 15) return Tufara.building(tb, b, far);                       // ruderi della CTR a sud
    if (kind === 11) return;                          // tribune dello stadio: le disegna Details.stadio (blocco M1)
    if (kind === 12) {                                // blocco N4: ruderi del Casino di Meninni (Meninni, sezione 6d)
      if (far && b.name) (b.name === 'Casino Scacchi' ? Scacchi : Meninni).far(tb);   // da lontano il guscio; da vicino i dettagli (N5b: Casino Scacchi)
      return;
    }
    const molto = far === 'molto';
    if ((kind === 13 || b.vil) && !molto) return Villette.building(tb, b, far);
    if (far) {
      // Da lontano: sagoma semplificata (scarto 1,2 m), senza cortili né torrini. Molto lontano (blocco 8): scarto 4 m (chiese
      // e ville come da lontano: hanno il tetto a falde), e le casette sotto i 30 m² e i 4,5 m d'altezza non ci sono.
      if (molto && kind !== 1 && kind !== 9 && Math.abs(Plane.signedArea(rings[0])) < 30 && b.height < 4.5) return;
      let keep = Plane.simplify(rings[0], molto && kind !== 1 && kind !== 9 ? 4 : 1.2);
      if (keep.length < 3) keep = Plane.simplify(rings[0], 1.2);
      rings = [keep.map((i) => rings[0][i])];
      ground = [keep.map((i) => ground[0][i])];
    }
    // Blocco E: scuole in mattoni e intonaco ocra, le case rosa (il Casino di Meninni dal blocco N4 è un rudere, tipo 12).
    // blocco N3: le scuole della tabella SCUOLE col loro colore e le finestre a nastro; quelle al piano terra di un palazzo
    // (Street View) restano palazzi, con l'etichetta
    const sc = kind === 8 ? SCUOLE[b.name] : null;
    const church = kind === 1, pav = kind === 10, shed = kind === 6 || pav, canopy = kind === 3, school = kind === 8 && !sc?.palazzo, villa = kind === 9;
    const stazione = Stazione.tinta(b), tinta = stazione ?? LuoghiBosco.TINTE[b.name];
    const wall = tinta ? new THREE.Color(tinta[0]) : b.facade?.muro ? (b.facade._muro ??= new THREE.Color(b.facade.muro)) : sc?.muro ? (sc._muro ??= new THREE.Color(sc.muro))
      : pav ? (pal.pav ??= new THREE.Color('#d9cbaa')) : church || villa ? pal.stone : shed ? pal.shed : canopy ? pal.canopy : school ? pal.school[Math.floor(seed * 2)]
      : b.name === 'Case rosa' ? pal.rosa : pal.walls[Math.floor(seed * 6) % 6];
    const roof = tinta ? new THREE.Color(tinta[1]) : pav && b.name !== 'Padiglione Tobia Granieri' ? pal.canopyBianco ?? (pal.canopyBianco = new THREE.Color('#dcdcd8')) : shed ? pal.shedRoof : church ? pal.stone : school ? pal.schoolRoof : pal.roofs[Math.floor(seed * 11) % 4];
    const surf = church || canopy ? SURF.PLAIN : shed ? SURF.SHED : school && sc?.finestre !== undefined ? SURF.SCUOLA : b.height >= 6 ? SURF.FACADE : SURF.PLAIN;
    const c = new THREE.Color();
    rings.forEach((ring, r) => {
      const ccw = Plane.signedArea(ring) > 0;
      let u = (surf === SURF.SCUOLA ? sc.finestre : Math.floor(seed * 31)) * 3100 + r * 310;   // metri lungo il perimetro: campate da 3,1 m
      for (let i = 0; i < ring.length; i++) {
        const P = ring[i], Q = ring[(i + 1) % ring.length], gp = ground[r][i], gq = ground[r][(i + 1) % ring.length];
        const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        if (len < 0.05) continue;
        // normale verso l'esterno (per i cortili, verso il cortile)
        let ox = (Q[1] - P[1]) / len, on = -(Q[0] - P[0]) / len;
        if (ccw === (r > 0)) { ox = -ox; on = -on; }
        c.copy(wall).multiplyScalar(0.96 + hash2(b.index, i) * 0.05);
        const u0 = u - 0.4, u1 = u - 0.4 + len;                  // ogni muro parte da un pilastro, non da una finestra
        u += Math.ceil((len + 0.8) / 3.1) * 3.1;
        const info = [surf, gp, top, u0, surf, gq, top, u1, surf, gq, top, u1, surf, gp, top, u0];
        tb.quad([P[0], base, -P[1]], [Q[0], base, -Q[1]], [Q[0], top, -Q[1]], [P[0], top, -P[1]], c, info, [ox, 0, -on]);
      }
    });
    if ((church || villa) && rings.length === 1 && b.facade?.tetto !== 'piano') {
      const rect = Plane.orientedRect(rings[0]);
      Buildings.gableOnFootprint(tb, rings[0], rect, top, b.facade?.falda ?? Math.min(villa ? 2.6 : 4.5, rect.hw * 0.7), tinta ? roof : pal.tiles[Math.floor(seed * 4) % 4], wall);
      return;
    }
    const tris = THREE.ShapeUtils.triangulateShape(rings[0].map(([e, n]) => new THREE.Vector2(e, n)), rings.slice(1).map((h) => h.map(([e, n]) => new THREE.Vector2(e, n))));
    const all = rings.flat();
    c.copy(b.facade?.tetto === 'piano' ? pal.roofs[1] : roof).multiplyScalar(0.97 + seed * 0.05);
    for (const [i, j, k] of tris) tb.tri([all[i][0], top, -all[i][1]], [all[j][0], top, -all[j][1]], [all[k][0], top, -all[k][1]], c, null, [0, 1, 0]);
    if (stazione || (pav && b.name !== 'Padiglione Tobia Granieri')) { Stazione.tetto(tb, b, far); return; }
    // Torrini delle scale sulle palazzine (non sul profilo leggero)
    if (!far && !this.light && surf === SURF.FACADE && b.height > 9 && Math.abs(Plane.signedArea(rings[0])) > 120 && seed > 0.35) {
      const rect = Plane.orientedRect(rings[0]), a = (seed - 0.5) * rect.hl, [ce, cn] = [rect.c[0] + rect.u[0] * a, rect.c[1] + rect.u[1] * a];
      if (Plane.contains(rings[0], ce, cn)) {
        const g = new THREE.BoxGeometry(3, 2.6, 3.4);
        g.rotateY(Math.atan2(rect.u[1], rect.u[0]));
        g.translate(ce, top + 1.3, -cn);
        tb.addGeometry(g, c.copy(wall).multiplyScalar(0.97));
      }
    }
  },

  /** CASTELLO SVEVO (1231): rovina a pianta rettangolare, muri spessi merlati e il cortile aperto. */
  _castle(tb, b, pal, far = false) {
    const ring = b.rings[0], ccw = Plane.signedArea(ring) > 0, c = new THREE.Color();
    for (let i = 0; i < ring.length; i++) {
      const P = ring[i], Q = ring[(i + 1) % ring.length], len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      if (len < 1) continue;
      let ox = (Q[1] - P[1]) / len, on = -(Q[0] - P[0]) / len;
      if (!ccw) { ox = -ox; on = -on; }
      const k = far ? 1 : Math.max(1, Math.round(len / 2.4));   // da lontano un muro solo, senza merli
      for (let s = 0; s < k; s++) {
        const t0 = s / k, t1 = (s + 1) / k, merlon = s % 2 === 0;
        const A = [lerp(P[0], Q[0], t0), lerp(P[1], Q[1], t0)], B = [lerp(P[0], Q[0], t1), lerp(P[1], Q[1], t1)];
        const h = b.top - (merlon ? 0 : 1.1) - (hash2(b.index, i * 31 + s) > 0.8 ? 2.5 : 0);   // qualche tratto crollato
        const g = new THREE.BoxGeometry(Math.hypot(B[0] - A[0], B[1] - A[1]) + 0.05, h - b.base, 2.2);
        g.rotateY(Math.atan2(B[1] - A[1], B[0] - A[0]));
        g.translate((A[0] + B[0]) / 2 - ox * 1.1, (h + b.base) / 2, -((A[1] + B[1]) / 2 - on * 1.1));
        tb.addGeometry(g, c.copy(hash2(i, s) > 0.5 ? pal.stone : pal.stoneDark).multiplyScalar(0.92 + hash2(s, i) * 0.1));
      }
    }
  },

  /**
   * Alberi dei parchi e dei boschi reali, ulivi e macchia in campagna (i cipressi del cimitero: Cimitero).
   * Punti su una griglia sfalsata di 8 m, mai sulle vie né dentro le case. Vanno nella mesh
   * del riquadro: si tagliano fuori dalla vista insieme al resto.
   */
  /** Forme degli alberi: chioma tonda (icosaedro), cono dei cipressi, tronco aperto a 4 lati. */
  treeShapes() {
    return this._shapes ??= {
      round: new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), cone: new THREE.ConeGeometry(1, 1, 5, 1, true).toNonIndexed(),
      trunk: new THREE.CylinderGeometry(0.1, 0.16, 1, 4, 1, true).translate(0, 0.5, 0).toNonIndexed(),
      trunkOlivo: this._troncoOlivo(),
    };
  },

  /**
   * Estetica 2b: tronco d'ulivo, basso, tozzo e storto: 4 lati e due tratti (16 triangoli, contro gli 8 del tronco comune),
   * largo al piede, piegato a metà e girato in cima. Alto 1 come `trunk`, piede in 0.
   */
  _troncoOlivo() {
    const g = new THREE.CylinderGeometry(0.11, 0.2, 1, 4, 2, true).translate(0, 0.5, 0), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i), x = P.getX(i), z = P.getZ(i);
      const piega = Math.sin(y * Math.PI) * 0.13, giro = y * 0.9, cg = Math.cos(giro), sg = Math.sin(giro);
      P.setXYZ(i, x * cg - z * sg + piega - y * 0.05, y, x * sg + z * cg + y * y * 0.08);
    }
    return g.toNonIndexed();
  },

  /** Copia una forma (non indicizzata) nel raccoglitore: scalata, ruotata di `rot` attorno alla verticale, in (e, y, n). */
  put(tb, geo, color, e, y, n, sx, sy, sz, rot, colore2 = null) {
    const P = geo.attributes.position, cr = Math.cos(rot), sr = Math.sin(rot), v = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const c = this._c ??= new THREE.Color();
    for (let i = 0; i < P.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const x = P.getX(i + k) * sx, z = P.getZ(i + k) * sz;
        v[k][0] = e + x * cr - z * sr; v[k][1] = y + P.getY(i + k) * sy; v[k][2] = -n + x * sr + z * cr;
      }
      c.copy(color);
      // estetica 2b: con `colore2` le facce alte prendono il secondo colore (come la tinta delle chiome istanziate)
      if (colore2) c.lerp(colore2, Math.min(1, Math.max(0, ((P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3 + 0.45) / 1.2)));
      tb.tri(v[0], v[1], v[2], c.multiplyScalar(0.9 + hash2(i, Math.round(e)) * 0.18));
    }
  },

  /**
   * Fase 4, blocco 7: alberi e ulivi dei riquadri come istanze (src/istanze.js), un gruppo per cella da 60 m del riquadro, con
   * tre forme (tronco, chioma tonda, cono): da vicino tutti, da lontano (riquadro al livello semplificato) solo le chiome
   * segnate `lontano`, come prima nella mesh del riquadro. Fanno ombra se la farebbe il riquadro (pieno; sul telefono solo
   * nel centro storico), dentro il quadrato delle ombre (più 8 m per le chiome).
   */
  _alberiIstanze() {
    if (this._ist) return this._ist;
    const S = this.treeShapes(), C = Celle.C;
    const stato = (g, ctx) => {
      const { t, e0, n0 } = g.dati;
      if (!t.mesh) return 0;
      if (t.far) return 1;
      const se = Math.max(e0 - 8 - ctx.fe, 0, ctx.fe - e0 - C - 8), sn = Math.max(n0 - 8 - ctx.fn, 0, ctx.fn - n0 - C - 8);
      return 2 + ((!ctx.light || t.fine) && se <= ctx.raggio && sn <= ctx.raggio ? 4 : 0);
    };
    // estetica 2b: la chioma ha la tinta per vertice (0 sotto, 1 sopra): col secondo colore dell'istanza la parte alta degli
    // ulivi è verde-argento e sfuma nel verde scuro di sotto (gli altri alberi hanno i due colori uguali)
    const Y = S.round.attributes.position, tinta = Float32Array.from({ length: Y.count }, (_, i) => Math.min(1, Math.max(0, (Y.getY(i) + 0.45) / 1.2)));
    return (this._ist = Istanze.crea('alberi', [['tronchi', forma(S.trunk)], ['chiome', forma(S.round, { tinta })], ['coni', forma(S.cone)], ['tronchi-ulivo', forma(S.trunkOlivo)]], this.material, stato));
  },

  /**
   * Fase 4, blocco 7: come `put`, ma un'istanza nel gruppo della cella da 60 m di (e, n) del riquadro (`gruppi`: Map aperta
   * finché il riquadro non li chiude). Stessa matrice di `put`, stesso colore e stesso seme della variazione per faccia.
   */
  _istanza(gruppi, t, geo, color, e, y, n, sx, sy, sz, rot, lontano, colore2 = null) {
    const S = this.treeShapes(), p = geo === S.trunk ? 0 : geo === S.round ? 1 : geo === S.trunkOlivo ? 3 : 2, I = this._alberiIstanze(), C = Celle.C;
    const i = Math.floor(e / C), j = Math.floor(n / C), k = `${i},${j}`;
    const g = gruppi.get(k) ?? gruppi.set(k, I.apri({ t, e0: i * C, n0: j * C })).get(k);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    I.metti(g, p, [sx * cr, 0, sx * sr, 0, 0, sy, 0, 0, -sz * sr, 0, sz * cr, 0, e, y, -n, 1], color,
      { b: colore2 ?? color, seme: Math.imul(Math.round(e) | 0, 668265263) >>> 0, lontano });
  },

  /**
   * Estetica 2b: un ulivo con `put(forma, colore, e, y, n, sx, sy, sz, rot, colore2)`: tronco storto (`trunkOlivo`); chioma verde scuro sotto e verde-argento
   * sopra (i due colori dell'istanza, sfumati per vertice), un po' schiacciata e asimmetrica; età diverse (`s`: gli ulivi
   * vecchi più larghi e scuri). Raggio della chioma entro 2,2 · s (come il controllo della carreggiata).
   */
  _ulivo(put, shapes, bark, c, e, g, n, s, rot, h1, h2) {
    const a = 0.88 + 0.24 * h1, vecchio = s > 1.15 ? 1 : 0;
    const sotto = this._olS ??= [new THREE.Color('#4f5d32'), new THREE.Color('#5a6a3b'), new THREE.Color('#495530')];
    const sopra = this._olA ??= [new THREE.Color('#8e9c7a'), new THREE.Color('#88977a'), new THREE.Color('#97a283')];
    const k = Math.floor(h2 * 2.999);
    put(shapes.trunkOlivo, this._olT ??= new THREE.Color('#6b5f4f'), e, g - 0.2, n, 1.4 + vecchio * 0.5, 1.25 + 0.3 * h1, 1.4 + vecchio * 0.5, rot + h2 * 3);
    put(shapes.round, c.copy(sotto[(k + vecchio) % 3]), e, g + 2 * s, n, 1.9 * s * a, 1.15 * s * (0.9 + 0.2 * h2), 1.9 * s * (2 - a), rot, sopra[k]);
  },

  /** Forme degli alberi che stanno nella mesh del riquadro: chioma (15 triangoli), tronco (6) e la chioma da lontano (4). */
  formeCampo() {
    return this._olF ??= (() => {
      const I = this.treeShapes().round, P = I.attributes.position, su = [];
      for (let i = 0; i < P.count; i += 3) if (P.getY(i) + P.getY(i + 1) + P.getY(i + 2) > -1.8) for (let q = 0; q < 3; q++) su.push(P.getX(i + q), P.getY(i + q), P.getZ(i + q));
      const tronco = new THREE.CylinderGeometry(0.13, 0.22, 1, 3, 1, true).translate(0, 0.5, 0).toNonIndexed();
      const lontana = new THREE.ConeGeometry(1.15, 2.4, 4, 1, true).toNonIndexed();
      return { chioma: new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(su, 3)), tronco, lontana };
    })();
  },

  /**
   * Gli uliveti e i frutteti della CTR (Campi): filari nel verso del campo, un ulivo ogni 8 m, un albero da frutto ogni 6 (sesto e
   * specie INDICATIVI: la CTR dà solo il contorno). Stanno nella mesh del riquadro, non fra le istanze: si scaricano con lui.
   * 21 triangoli l'uno, solo da vicino. Con `far` (solo a sud) la versione leggera: un albero sì e uno no, 4 triangoli.
   */
  _uliviCampi(t, tb, far = false) {
    if (far && t.n0 >= 0) return;
    const S = this.formeCampo(), colori = (L) => L.map((x) => new THREE.Color(x));
    const ULIVI = this._olC ??= { p: 8, y: 2, sotto: colori(['#4f5d32', '#5a6a3b', '#495530']), sopra: colori(['#8e9c7a', '#88977a', '#97a283']) };
    const FRUTTA = this._olD ??= { p: 6, y: 1.9, sotto: colori(['#4d6a2f', '#587536', '#5f7a3c']), sopra: colori(['#7f9c4a', '#8aa653', '#769344']) };
    const bark = this._olT ??= new THREE.Color('#6b5f4f');
    Campi.lista.forEach((C, id) => {
      if ((C.tipo !== 3 && C.tipo !== Campi.TIPO.FRUTTETO) || (far && C.bb[2] >= 0) || C.bb[0] > t.e1 || C.bb[1] < t.e0 || C.bb[2] > t.n1 || C.bb[3] < t.n0) return;
      const { p, y, sotto, sopra } = C.tipo === 3 ? ULIVI : FRUTTA;
      const u = [Math.cos(C.ang), Math.sin(C.ang)], v = [-u[1], u[0]], X = [t.e0, t.e1, t.e1, t.e0], Y = [t.n0, t.n0, t.n1, t.n1];
      const pu = X.map((x, k) => x * u[0] + Y[k] * u[1]), pv = X.map((x, k) => x * v[0] + Y[k] * v[1]);
      for (let i = Math.floor(Math.min(...pu) / p); i <= Math.ceil(Math.max(...pu) / p); i++) {
        for (let j = Math.floor(Math.min(...pv) / p); j <= Math.ceil(Math.max(...pv) / p); j++) {
          const h1 = hash2(i * 13 + id, j * 17 + 3), h2 = hash2(i * 5 + 11, j * 7 + id);
          const e = (i * u[0] + j * v[0]) * p + (h1 - 0.5) * 0.4, n = (i * u[1] + j * v[1]) * p + (h2 - 0.5) * 0.4;
          if (e < t.e0 || e >= t.e1 || n < t.n0 || n >= t.n1 || h1 < 0.06 || (far && (i + j) & 1) || Campi.at(e, n) !== C) continue;             // qualche fallanza
          if (Campi.at(e + 2, n) !== C || Campi.at(e - 2, n) !== C || Campi.at(e, n + 2) !== C || Campi.at(e, n - 2) !== C) continue;
          const s = 0.75 + h2 * 0.4;
          if (Terrain.conformer.clearance(e, n) < 2.2 * s + 0.6 || Buildings.occupied(e, n) || Tufara.suGradone(e, n) || Parco.inBosco(e, n)) continue;
          // sulle ripe della gola (oltre 27°) c'è roccia, non uliveto
          if (this._inGola(e, n) && Math.hypot(Terrain.heightAt(e + 2, n) - Terrain.heightAt(e - 2, n), Terrain.heightAt(e, n + 2) - Terrain.heightAt(e, n - 2)) > 2) continue;
          const g = Terrain.heightAt(e, n), k = Math.floor(h2 * 2.999), rot = h1 * TAU;
          if (far) { this.put(tb, S.lontana, sotto[k], e, g + 1.9 * s, n, 2.1 * s, 1.1 * s, 2 * s, rot, sopra[k]); continue; }
          this.put(tb, S.tronco, bark, e, g - 0.2, n, 1.5, 1.5, 1.5, rot);
          this.put(tb, S.chioma, sotto[k], e, g + y * s, n, 1.9 * s, 1.15 * s, 1.8 * s, rot, sopra[k]);
        }
      }
    });
  },

  /**
   * Con `near` la versione piena; con `far` quella lontana: metà degli alberi, senza tronco. Fase 4, blocco 7: gli alberi
   * sono istanze (fatte una volta sola, col passaggio `near`, segnando quelli che restano da lontano).
   */
  _trees(t, near, far) {
    const shapes = this.treeShapes();
    const gruppi = new Map();
    const density = { [COVER.PARCO]: 0.3, [COVER.BOSCO]: 0.5, [COVER.QUERCE]: 0.42, [COVER.MACCHIA]: 0.22, [COVER.ULIVETO]: 0.45, [COVER.CAMPAGNA]: 0.018, [COVER.CAMPO]: 0.004, [COVER.CITTA]: 0.01, [COVER.PIAZZA]: 0.06, [COVER.BRUCIATO]: 0.35 };
    const bark = new THREE.Color('#6b4a33'), c = new THREE.Color();
    let keepFar = false;
    const put = (geo, color, e, y, n, sx, sy, sz, rot, colore2 = null) => {
      if (near) this._istanza(gruppi, t, geo, color, e, y, n, sx, sy, sz, rot, keepFar && geo !== shapes.trunk && geo !== shapes.trunkOlivo, colore2);
    };
    const step = 8, k = this.size / step, dens = CONFIG.city.trees * (this.light ? 0.5 : 1);
    for (let gj = 0; gj < k; gj++) {
      for (let gi = 0; gi < k; gi++) {
        const h1 = hash2(t.si * 97 + gi, t.sj * 89 + gj), h2 = hash2(t.si * 31 + gi * 7, t.sj * 17 + gj * 5);
        const e = t.e0 + (gi + h1) * step, n = t.n0 + (gj + h2) * step;
        const code = Relief.coverAt(e, n), p = (density[code] ?? 0) * dens;
        if (code === COVER.ULIVETO && [3, Campi.TIPO.FRUTTETO].includes(Campi.at(e, n).tipo)) continue;       // uliveti della CTR: filari nella mesh del riquadro (_uliviCampi)
        if (hash2(gi * 13 + t.si, gj * 11 + t.sj) > p || Terrain.procWeight(e, n) > 0.2 || Meninni.inside(e, n) || Villette.inside(e, n) || Scacchi.inside(e, n) || Details.insidePitch?.(e, n) || Campi.radura(e, n) || (code === COVER.QUERCE && Querceto.suo(e, n)) || Pinete.inBosco(e, n) || Stazione.suolo(e, n)) continue;   // blocco N4: lì i pini del Casino; N4b: i cedri delle piazzette
        keepFar = hash2(gi * 7 + t.sj, gj * 5 + t.si) < 0.5;
        if (!near) continue;                                                   // fase 4, blocco 7: istanze fatte col passaggio `near`
        const rot = h1 * TAU, s = 0.8 + h2 * 0.6;
        // raggio della chioma sotto i 3,5 m d'altezza: deve restare fuori dalla carreggiata
        const reach = code === COVER.BOSCO || (code === COVER.PARCO && h1 < 0.5) ? 1
          : code === COVER.QUERCE ? 3.6 * s : code === COVER.BRUCIATO ? 1.2 : code === COVER.MACCHIA ? 1.4 * s : code === COVER.ULIVETO || code === COVER.CAMPAGNA || code === COVER.CAMPO ? 2.3 * s : 2.4 * s;
        if (Terrain.conformer.clearance(e, n) < reach + 0.6 || Buildings.occupied(e, n) || Ravine.bed(e, n).d < 5 + Ravine.bed(e, n).w) continue;
        const g = Terrain.heightAt(e, n);
        if (code === COVER.BOSCO || (code === COVER.PARCO && h1 < 0.5)) { // pino d'Aleppo, chioma a ombrello
          put(shapes.trunk, bark, e, g - 0.2, n, 1.2, 5.5 * s, 1.2, rot);
          put(shapes.round, c.set(h2 < 0.5 ? '#4f6b35' : '#5b7a3a'), e, g + 5.8 * s, n, 3 * s, 1.3 * s, 3 * s, rot);
        } else if (code === COVER.BRUCIATO && h1 < 0.75) {                     // quercia morta dopo gli incendi: tronco grigio e rami spogli
          put(shapes.trunk, c.set('#8d877c'), e, g - 0.2, n, 1.5, 7 * s, 1.5, rot);
          put(shapes.trunk, c.set('#7b756b'), e + 0.8, g + 3.2 * s, n, 0.8, 3 * s, 0.8, rot + 1.1);
        } else if (code === COVER.QUERCE || code === COVER.BRUCIATO) {          // roverella o cerro: chioma larga e bassa
          put(shapes.trunk, bark, e, g - 0.2, n, 1.6, 4.2 * s, 1.6, rot);
          put(shapes.round, c.set(h2 < 0.33 ? '#56682f' : h2 < 0.66 ? '#6a7a36' : '#4a5e2c'), e, g + 5.4 * s, n, 3.6 * s, 2.6 * s, 3.2 * s, rot);
        } else if (code === COVER.ULIVETO || code === COVER.CAMPAGNA || code === COVER.CAMPO) {   // ulivo
          this._ulivo(put, shapes, bark, c, e, g, n, s, rot, h1, h2);
        } else if (code === COVER.MACCHIA) {                                      // cespuglio della macchia
          put(shapes.round, c.set(h2 < 0.5 ? '#6d7c3f' : '#7f8a4a'), e, g + 0.4, n, 1.4 * s, 0.9 * s, 1.4 * s, rot);
        } else {                                                                 // leccio o platano nei giardini
          put(shapes.trunk, bark, e, g - 0.2, n, 1, 2.6 * s, 1, rot);
          put(shapes.round, c.set(h2 < 0.5 ? '#6f8a3e' : '#5b7a3a'), e, g + 3.2 * s, n, 2.4 * s, 2 * s, 2.4 * s, rot);
        }
      }
    }
    this._olives(t, near, far, shapes, bark, c, gruppi);
    if (near) this._muretti(t);
    for (const g of gruppi.values()) this._alberiIstanze().chiudi(g);
  },

  /**
   * Estetica 2b: muretti a secco lungo i bordi degli uliveti (GEO.uliveti), istanze di un blocco di pietre da circa 2,5 m
   * (scatola senza il fondo: 10 triangoli), solo da vicino (gruppi per cella da 60 m del riquadro, entro 120 m dalla camera,
   * 70 m sul telefono). Il blocco segue la pendenza fra i due capi (matrice inclinata) e la base affonda di 35 cm: nessun
   * tratto sospeso dal lato in discesa. Mai su vie e sentieri (3 punti per tratto a più di 1,6 m dalla rete), case e torrente;
   * qualche breccia. Un tratto sta nel riquadro che contiene il suo centro.
   */
  _muretti(t) {
    const L = this._olv;
    if (!L?.length) return;
    const I = this._murettiIstanze(), C = Celle.C, gruppi = new Map(), e1 = t.e0 + this.size, n1 = t.n0 + this.size;
    const toni = this._murT ??= ['#c0b196', '#a6977d', '#cdbfa3', '#b3a487'].map((x) => new THREE.Color(x));
    const libero = (e, n) => Terrain.conformer.clearance(e, n) > 1.6 && !Buildings.occupied(e, n) && Ravine.bed(e, n).d > 6;
    L.forEach((U, u) => {
      const [a, b, c0, d] = U.bb;
      if (a > e1 + 3 || b < t.e0 - 3 || c0 > n1 + 3 || d < t.n0 - 3) return;
      const R = U.ring;
      for (let k = 0; k < R.length; k++) {
        const A = R[k], B = R[(k + 1) % R.length], lung = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const m = Math.max(1, Math.round(lung / 2.5)), ue = (B[0] - A[0]) / lung, un = (B[1] - A[1]) / lung, l = lung / m;
        for (let j = 0; j < m; j++) {
          const e = A[0] + ue * l * (j + 0.5), n = A[1] + un * l * (j + 0.5);
          if (e < t.e0 || e >= e1 || n < t.n0 || n >= n1) continue;
          const h = hash2(u * 977 + k * 31 + j, 4111);
          if (h < 0.08) continue;                                                   // breccia
          const p0 = [e - ue * l / 2, n - un * l / 2], p1 = [e + ue * l / 2, n + un * l / 2];
          if (!libero(e, n) || !libero(...p0) || !libero(...p1)) continue;
          const y0 = Terrain.heightAt(...p0), y1 = Terrain.heightAt(...p1), ym = Terrain.heightAt(e, n);
          const sink = 0.35 + Math.max(0, (y0 + y1) / 2 - ym), alto = 0.62 + 0.4 * hash2(j * 13 + u, k * 7 + 3), th = 0.55 + 0.15 * h;
          const ci = Math.floor(e / C), cj = Math.floor(n / C), key = `${ci},${cj}`;
          const g = gruppi.get(key) ?? gruppi.set(key, I.apri({ t, e0: ci * C, n0: cj * C })).get(key);
          const lx = l + 0.08, dy = y1 - y0;
          I.metti(g, 0, [lx * ue, dy, -lx * un, 0, 0, alto + sink, 0, 0, th * un, 0, th * ue, 0, e, (y0 + y1) / 2 - sink, -n, 1],
            toni[Math.floor(h * 3.999)], { seme: Math.imul(Math.round(e * 4) | 0, 668265263) >>> 0 });
          this.muretti = (this.muretti ?? 0) + 1;
        }
      }
    });
    for (const g of gruppi.values()) I.chiudi(g);
  },

  /** Estetica 2b: l'insieme di istanze dei muretti (vedi `_muretti`): blocco unitario, x e z in −0,5…0,5, y in 0…1, senza fondo. */
  _murettiIstanze() {
    if (this._mur) return this._mur;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed(), P = box.attributes.position;
    const tieni = [];
    for (let i = 0; i < P.count; i += 3) if (!(P.getY(i) === 0 && P.getY(i + 1) === 0 && P.getY(i + 2) === 0)) tieni.push(i);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tieni.flatMap((i) => [0, 1, 2].flatMap((q) => [P.getX(i + q), P.getY(i + q), P.getZ(i + q)])), 3));
    const C = Celle.C;
    const stato = (g, ctx) => {
      const { t, e0, n0 } = g.dati;
      if (!t.mesh || t.far) return 0;
      const R = ctx.light ? 70 : 120;
      const se = Math.max(e0 - ctx.e, 0, ctx.e - e0 - C), sn = Math.max(n0 - ctx.n, 0, ctx.n - n0 - C);
      if (se * se + sn * sn > R * R) return 0;
      const fe = Math.max(e0 - ctx.fe, 0, ctx.fe - e0 - C), fn = Math.max(n0 - ctx.fn, 0, ctx.fn - n0 - C);
      return 2 + (!ctx.light && fe <= ctx.raggio && fn <= ctx.raggio ? 4 : 0);
    };
    return (this._mur = Istanze.crea('muretti', [['muretti', forma(geo)]], this.material, stato));
  },

  /**
   * Blocco N5b: gli uliveti a filari (GEO.uliveti: angolo dei filari e anello; tools/genera_dati.py, ULIVETI). Un ulivo ogni
   * 7 m sulla stessa griglia in tutta la zolla (così i riquadri vicini combaciano), col tronco e la chioma come gli ulivi sparsi;
   * da lontano metà degli ulivi, senza tronco. Fuori dalle carreggiate e dalle case. Fase 4, blocco 7: istanze negli stessi
   * gruppi degli alberi del riquadro (`gruppi`).
   */
  _olives(t, near, far, shapes, bark, c, gruppi) {
    const L = this._olv ??= (GEO.uliveti ?? []).map(([a, ...flat]) => {
      const ring = DATA.pairs(flat), r = (a * Math.PI) / 180;
      return { ring, bb: Plane.bbox(ring), r, u: [Math.cos(r), Math.sin(r)], v: [-Math.sin(r), Math.cos(r)] };
    });
    const p = 7, e1 = t.e0 + this.size, n1 = t.n0 + this.size, dens = this.light ? 0.75 : 1;
    for (const U of L) {
      const [a, b, c0, d] = U.bb;
      if (a > e1 || b < t.e0 || c0 > n1 || d < t.n0) continue;
      const X = [t.e0, e1, e1, t.e0], Y = [t.n0, t.n0, n1, n1];
      const pu = X.map((x, k) => x * U.u[0] + Y[k] * U.u[1]), pv = X.map((x, k) => x * U.v[0] + Y[k] * U.v[1]);
      for (let i = Math.floor(Math.min(...pu) / p); i <= Math.ceil(Math.max(...pu) / p); i++) {
        for (let j = Math.floor(Math.min(...pv) / p); j <= Math.ceil(Math.max(...pv) / p); j++) {
          const h1 = hash2(i * 13 + 7, j * 17 + 3), h2 = hash2(i * 5 + 11, j * 7 + 19);
          const e = (i * U.u[0] + j * U.v[0]) * p + (h1 - 0.5) * 0.25, n = (i * U.u[1] + j * U.v[1]) * p + (h2 - 0.5) * 0.25;   // estetica 2b: filari regolari
          if (e < t.e0 || e >= e1 || n < t.n0 || n >= n1 || !Plane.contains(U.ring, e, n) || hash2(i + 3, j + 29) > dens) continue;
          const s = 0.8 + hash2(i * 7 + 2, j * 11 + 5) * 0.45, rot = h1 * TAU, keep = hash2(i * 3 + 1, j * 3 + 2) < 0.5;
          // fase 4, blocco 7: istanze, fatte col passaggio `near` (la chioma resta da lontano se `keep`)
          if (!near || Terrain.conformer.clearance(e, n) < 2.2 * s + 0.6 || Buildings.occupied(e, n)) continue;
          const g = Terrain.heightAt(e, n);
          this._ulivo((geo, col, ...q) => this._istanza(gruppi, t, geo, col, ...q.slice(0, 7), geo === shapes.trunkOlivo ? false : keep, q[7]), shapes, bark, c, e, g, n, s, rot, h1, h2);
          this.olives = (this.olives ?? 0) + 1;
        }
      }
    }
  },
};

/**
 * ADATTAMENTO DELLA MAGLIA ALLE VIE (blocco M1).
 * Fuori dal centro storico la maglia del terreno è larga (7,5–30 m) e il RoadConformer spiana il
 * terreno solo a ridosso della via: dove la via scende in trincea o sale in rilevato, un triangolo
 * che la scavalcava la copriva (il mezzo entrava nella collina) o la lasciava sospesa. Prima di
 * costruire i riquadri si controlla la maglia vera (gli stessi vertici di Tiles._terrain) al centro
 * e ai bordi di ogni via e sui dischi degli incroci, e si spostano i vertici interni del minimo che
 * serve: prima si abbassa (la via non va mai coperta), poi si alza. Gli scarti entrano in
 * Terrain.heightAt interpolati sul triangolo, così case, alberi e dettagli restano sulla maglia.
 */
const GOLA_FINE = 45;        // m dal torrente: fin qui, nella gola a sud, la maglia è a metà passo
const MeshFit = {
  ready: false,

  /** Posizioni [est, nord] dei vertici della maglia vicina del riquadro, come in Tiles._terrain (in cache). */
  grid(t) {
    if (t._fg?.cell === t.cell) return t._fg;
    const c = t.cell, m = Math.round(Tiles.size / c), st = m + 1, jit = CONFIG.terrain.jitter * Math.min(c / 5, 2.5);
    const P = new Float32Array(st * st * 2), S = Tiles._sides(t);
    for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) {
      let e = t.e0 + i * c, n = t.n0 + j * c;
      if (i > 0 && j > 0 && i < m && j < m) {
        e += (hash2(Math.round(e * 7), Math.round(n * 3) + 3) - 0.5) * 2 * jit;
        n += (hash2(Math.round(e * 13) + 5, Math.round(n * 7)) - 0.5) * 2 * jit;
      } else if (j === 0 || j === m) e = t.e0 + Tiles._lungoBordo(t, j ? S.n : S.s, i * c);
      else n = t.n0 + Tiles._lungoBordo(t, i ? S.e : S.w, j * c);
      P[(j * st + i) * 2] = e; P[(j * st + i) * 2 + 1] = n;
    }
    return (t._fg = { cell: c, m, st, P });
  },

  /**
   * Triangolo della maglia vicina che contiene (e, n): { k: [tre indici j × (m + 1) + i], l: [tre pesi] },
   * o null. I vertici interni sono sfalsati: si guardano anche le celle vicine.
   */
  locate(t, e, n, out = { k: [0, 0, 0], l: [0, 0, 0] }) {
    const { cell: c, m, st, P } = this.grid(t), ci = Math.floor((e - t.e0) / c), cj = Math.floor((n - t.n0) / c);
    for (let q = 0; q < 9; q++) {
      const i = ci + [0, 1, -1, 0, 0, 1, -1, 1, -1][q], j = cj + [0, 0, 0, 1, -1, 1, -1, -1, 1][q];
      if (i < 0 || j < 0 || i >= m || j >= m) continue;
      const k00 = j * st + i, k10 = k00 + 1, k01 = k00 + st, k11 = k01 + 1;
      const tris = this._tris ??= [0, 0, 0, 0, 0, 0];
      if ((i + j) & 1) { tris[0] = k00; tris[1] = k10; tris[2] = k11; tris[3] = k00; tris[4] = k11; tris[5] = k01; }
      else { tris[0] = k00; tris[1] = k10; tris[2] = k01; tris[3] = k10; tris[4] = k11; tris[5] = k01; }
      for (let h = 0; h < 6; h += 3) {
        const a = tris[h] * 2, b = tris[h + 1] * 2, d = tris[h + 2] * 2;
        const det = (P[b + 1] - P[d + 1]) * (P[a] - P[d]) + (P[d] - P[b]) * (P[a + 1] - P[d + 1]);
        if (Math.abs(det) < 1e-9) continue;
        const l1 = ((P[b + 1] - P[d + 1]) * (e - P[d]) + (P[d] - P[b]) * (n - P[d + 1])) / det;
        const l2 = ((P[d + 1] - P[a + 1]) * (e - P[d]) + (P[a] - P[d]) * (n - P[d + 1])) / det, l3 = 1 - l1 - l2;
        if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) {
          out.k[0] = tris[h]; out.k[1] = tris[h + 1]; out.k[2] = tris[h + 2]; out.l[0] = l1; out.l[1] = l2; out.l[2] = l3; out.i = i; out.j = j;
          return out;
        }
      }
    }
    return null;
  },

  /**
   * Le celle della gola a sud che si dividono in quattro (14/12/2026): a 7,5 m le ripe della CTR si perdono, a 3,75 no. Entro
   * GOLA_FINE metri dal torrente, lontano dalle vie (lì i vertici li sceglie `fit`) o sotto un ponte ad arcate. Uint8Array m × m, o null se non ce ne sono.
   */
  fitte(t) {
    if (t._fitte !== undefined) return t._fitte;
    const c = t.cell, m = Math.round(Tiles.size / c), G = Relief.ripe[0];
    if (!G || t.e1 <= G.e0 || t.e0 >= G.e1 || t.n1 <= G.n0 || t.n0 >= G.n1 || !Terrain.conformer) return (t._fitte = null);
    const F = new Uint8Array(m * m);
    let q = 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const e = t.e0 + (i + 0.5) * c, n = t.n0 + (j + 0.5) * c;
      if (n > G.n0 && n < G.n1 && Ravine.bed(e, n).d < GOLA_FINE && (Terrain.conformer.clearance(e, n) > 9 || PONTI_VIE.some((P) => P.luci && Math.hypot(e - P.c[0], n - P.c[1]) < 18))) F[j * m + i] = 1, q++;
    }
    return (t._fitte = q ? F : null);
  },

  /**
   * I triangoli della cella (i, j), se è fitta o tocca una cella fitta; null: i due di sempre. `V(k)` dà il vertice k della maglia e
   * `mezzo(A, B)` quello a metà lato ([est, nord, quota]). Sui lati del riquadro niente vertici in più: il vicino non cambia.
   * Una cella fitta è un ventaglio attorno al centro; una accanto divide solo i triangoli sui lati in comune (nessuna fessura).
   */
  pezzi(t, i, j, V, mezzo) {
    const F = this.fitte(t);
    if (!F) return null;
    const m = Math.round(Tiles.size / t.cell), st = m + 1, f = (a, b) => a >= 0 && b >= 0 && a < m && b < m && F[b * m + a] === 1, io = f(i, j);
    const rotto = [j > 0 && (io || f(i, j - 1)), i < m - 1 && (io || f(i + 1, j)), j < m - 1 && (io || f(i, j + 1)), i > 0 && (io || f(i - 1, j))];   // sud, est, nord, ovest
    if (!io && !rotto.some(Boolean)) return null;
    const k00 = j * st + i, C = [V(k00), V(k00 + 1), V(k00 + st + 1), V(k00 + st)], M = rotto.map((r, q) => (r ? mezzo(C[q], C[(q + 1) % 4]) : null)), out = [];
    if (io) {
      const A = C.flatMap((v, q) => (M[q] ? [v, M[q]] : [v])), o = mezzo(mezzo(C[0], C[2]), mezzo(C[1], C[3]));
      A.forEach((v, q) => out.push([o, v, A[(q + 1) % A.length]]));
      return out;
    }
    // la diagonale di sempre: ogni triangolo ha due lati della cella, con 0, 1 o 2 vertici a metà
    for (const [a, b, d] of (i + j) & 1 ? [[0, 1, 2], [2, 3, 0]] : [[1, 2, 3], [3, 0, 1]]) {
      const p = M[a], q = M[b], A = C[a], B = C[b], D = C[d];
      if (p && q) out.push([p, B, q], [A, p, q], [A, q, D]);
      else if (p) out.push([A, p, D], [p, B, D]);
      else if (q) out.push([A, B, q], [A, q, D]);
      else out.push([A, B, D]);
    }
    return out;
  },

  /** Quota di (e, n) nella cella (i, j) divisa da `pezzi`, con le quote dei vertici `vy(k)`; null se la cella è intera. */
  _fine(t, i, j, e, n, vy) {
    if (!this.fitte(t)) return null;
    const { P } = this.grid(t), mezzo = (A, B) => { const x = (A[0] + B[0]) / 2, y = (A[1] + B[1]) / 2; return [x, y, Terrain.heightAt(x, y)]; };
    for (const [A, B, D] of this.pezzi(t, i, j, (k) => [P[k * 2], P[k * 2 + 1], vy(k)], mezzo) ?? []) {
      const det = (B[1] - D[1]) * (A[0] - D[0]) + (D[0] - B[0]) * (A[1] - D[1]);
      if (Math.abs(det) < 1e-9) continue;
      const l1 = ((B[1] - D[1]) * (e - D[0]) + (D[0] - B[0]) * (n - D[1])) / det, l2 = ((D[1] - A[1]) * (e - D[0]) + (A[0] - D[0]) * (n - D[1])) / det, l3 = 1 - l1 - l2;
      if (l1 >= -1e-5 && l2 >= -1e-5 && l3 >= -1e-5) return l1 * A[2] + l2 * B[2] + l3 * D[2];
    }
    return null;
  },

  /** Correzione della quota nel punto (e, n): lo scarto dei vertici, interpolato sul triangolo. */
  at(e, n) {
    if (!this.ready) return 0;
    const t = Tiles.at(e, n);
    if (!t?.fitCells) return 0;
    const m = Math.round(Tiles.size / t.cell), i = clamp(Math.floor((e - t.e0) / t.cell), 0, m - 1), j = clamp(Math.floor((n - t.n0) / t.cell), 0, m - 1);
    if (!t.fitCells[j * m + i]) return 0;
    const L = this.locate(t, e, n, this._at ??= { k: [0, 0, 0], l: [0, 0, 0] });
    if (!L) return 0;
    let d = 0;
    for (let q = 0; q < 3; q++) d += L.l[q] * (t.fitDelta.get(L.k[q]) ?? 0);
    return d;
  },

  /** Quota dei vertici della maglia prima delle correzioni (in cache per riquadro), come in Tiles._terrain. */
  base(t, k) {
    const { m, st, P } = this.grid(t);
    t._fy ??= new Float32Array(st * st).fill(NaN);
    if (Number.isNaN(t._fy[k])) {
      const i = k % st, j = Math.floor(k / st), e = P[k * 2], n = P[k * 2 + 1];
      const border = i === 0 || j === 0 || i === m || j === m;
      const y = border ? Tiles._edgeY(t, t._side ??= Tiles._sides(t), e, n, j === 0 ? 's' : j === m ? 'n' : null, i === 0 ? 'w' : i === m ? 'e' : null) : null;
      t._fy[k] = y ?? Terrain.heightAt(e, n);
    }
    return t._fy[k];
  },

  /** Quota della maglia vicina definitiva nel punto (e, n), anche se il riquadro non è ancora costruito (dopo `fit`). */
  quota(e, n) {
    const t = Tiles.at(e, n), L = t && this.locate(t, e, n, this._q ??= { k: [0, 0, 0], l: [0, 0, 0] });
    if (!L) return Terrain.heightAt(e, n);
    return this._fine(t, L.i, L.j, e, n, (k) => this.base(t, k)) ?? L.l[0] * this.base(t, L.k[0]) + L.l[1] * this.base(t, L.k[1]) + L.l[2] * this.base(t, L.k[2]);
  },
  /** Libera le quote tenute da parte da `quota`. */
  pulisci() { for (const t of Tiles.list) t._fy = t._side = null; },

  /**
   * Controlla la maglia lungo tutte le vie e sposta i vertici che servono. Dove la maglia larga
   * sbaglia di molto (vie vicine a quote diverse, curve, cambi di pendenza) il riquadro passa a
   * 7,5 m da vicino, poi si correggono i vertici.
   */
  fit(network) {
    const t0 = performance.now(), lift = CONFIG.city.roadLift;
    // Punti di controllo [est, nord, quota voluta, verso]: +1 la maglia deve stare sotto (la via non
    // va coperta), −1 sopra (la via non resta sospesa). Ogni 3 m, al centro, ai bordi e appena fuori.
    const raw = [];
    for (const edge of [...network.edges, ...network.deco]) {
      if (edge.bridge) continue;
      const S = edge.samples, half = edge.width / 2, st = Math.max(1, Math.round(3 / edge.step));
      for (let i = 0; i <= edge.count; i += st) {
        const e = S[i * 3], n = -S[i * 3 + 2], y = S[i * 3 + 1];
        if (Tiles.inZ0(e, n) || edge.depth?.[i] > 0.25) continue;     // nelle trincee il terreno si ritaglia (blocco M2)
        const i0 = Math.max(0, i - 1) * 3, i1 = Math.min(edge.count, i + 1) * 3;
        let te = S[i1] - S[i0], tn = -(S[i1 + 2] - S[i0 + 2]);
        const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
        for (const s of [0, 1, -1]) { const w = s * Math.max(0, half - 0.15); raw.push(e + tn * w, n - te * w, y + lift - 0.03, 1); }
        if (edge.ponte && Math.hypot(e - edge.ponte.c[0], n - edge.ponte.c[1]) < edge.ponte.r + 4) continue;   // sul ponte la via sta sospesa
        for (const s of [1, -1]) raw.push(e + tn * (half + 0.4) * s, n - te * (half + 0.4) * s, y + lift - 0.4, -1);
      }
    }
    for (const node of network.nodes) {
      if (node.edges.length < 2 || Tiles.inZ0(node.e, node.n) || Sottopassi.nodeDepth(node) > 0.25) continue;
      const { r, spokes, ys } = Tiles.discRim(node);
      raw.push(node.e, node.n, node.y + lift - 0.05, 1);
      for (let k = 0; k < spokes; k += 2) {
        const a = (k / spokes) * TAU;
        raw.push(node.e + Math.cos(a) * r * 0.8, node.n - Math.sin(a) * r * 0.8, lerp(node.y, ys[k], 0.8) + lift - 0.05, 1);
      }
    }
    const value = (t, L) => L.l[0] * this.base(t, L.k[0]) + L.l[1] * this.base(t, L.k[1]) + L.l[2] * this.base(t, L.k[2]);
    // 1. Dove la maglia di partenza sbaglia di molto, il riquadro passa a 7,5 m (solo da vicino).
    const fine = CONFIG.city.refine, wrong = new Map(), L1 = { k: [0, 0, 0], l: [0, 0, 0] };
    for (let q = 0; q < raw.length; q += 4) {
      const t = Tiles.at(raw[q], raw[q + 1]);
      if (!t || t.cell <= fine || !this.locate(t, raw[q], raw[q + 1], L1)) continue;
      if ((value(t, L1) - raw[q + 2]) * raw[q + 3] > (raw[q + 3] > 0 ? 0.1 : 0.3)) wrong.set(t, (wrong.get(t) ?? 0) + 1);
    }
    let refined = 0;
    for (const [t, count] of wrong) if (count >= 3) { t.cell = fine; refined++; }
    for (const t of Tiles.list) t._fy = t._side = t._fg = null;          // anche le posizioni: i vertici di bordo dipendono dalla maglia del vicino
    // 2. Punti nei triangoli della maglia definitiva, in array compatti (sono più di 150 000)
    const N = raw.length / 4, PT = new Int16Array(N), PK = new Int32Array(N * 3), PL = new Float32Array(N * 3);
    const PY = new Float32Array(N), PD = new Int8Array(N), PF = new Uint8Array(N), PG = new Float32Array(N);
    const tiles = Tiles.list, index = new Map(tiles.map((t, i) => [t, i])), L = { k: [0, 0, 0], l: [0, 0, 0] };
    const free = (t, k) => { const { m, st } = this.grid(t), i = k % st, j = Math.floor(k / st); return i > 0 && j > 0 && i < m && j < m; };
    let np = 0;
    for (let q = 0; q < raw.length; q += 4) {
      const t = Tiles.at(raw[q], raw[q + 1]);
      if (!t || !this.locate(t, raw[q], raw[q + 1], L)) continue;
      if (Cave.aCavallo(L.k.map((k) => [this.grid(t).P[k * 2], this.grid(t).P[k * 2 + 1]]))) continue;     // lì il triangolo si taglia: il fondo della cava non conta per la via sul bordo
      let fl = 0, fsum = 0, den = 0;
      for (let h = 0; h < 3; h++) {
        this.base(t, L.k[h]);
        if (free(t, L.k[h])) { fl |= 1 << h; fsum += L.l[h]; den += L.l[h] * L.l[h]; }
      }
      // vicino a un vertice di bordo (fermo) lo spostamento esploderebbe: quel punto non si corregge
      if (fsum < 0.35) continue;
      PT[np] = index.get(t); PF[np] = fl; PG[np] = den; PY[np] = raw[q + 2]; PD[np] = raw[q + 3];
      for (let h = 0; h < 3; h++) { PK[np * 3 + h] = L.k[h]; PL[np * 3 + h] = L.l[h]; }
      np++;
    }
    const start = new Map();
    for (const t of tiles) if (t._fy) start.set(t, Float32Array.from(t._fy));
    // 3. Proiezioni successive: ogni punto in errore sposta i vertici interni del suo triangolo del
    // minimo che serve, in proporzione al peso. Dove i vincoli si contraddicono vince «sotto»: la via
    // non va mai coperta (e le ultime passate guardano solo quello).
    let bad = 0;
    for (let sweep = 0; sweep < 30; sweep++) {
      bad = 0;
      const last = sweep >= 24;
      for (let p = 0; p < np; p++) {
        const dir = PD[p];
        if (last && dir < 0) continue;
        const Y = tiles[PT[p]]._fy, a = PK[p * 3], b = PK[p * 3 + 1], c = PK[p * 3 + 2];
        const err = (PL[p * 3] * Y[a] + PL[p * 3 + 1] * Y[b] + PL[p * 3 + 2] * Y[c] - PY[p]) * dir + 0.01;
        if (err <= 0) continue;
        if (err > 0.03) bad++;
        const g = Math.min(err * (dir > 0 ? 1 : 0.5), 1) / PG[p];
        for (let h = 0; h < 3; h++) if (PF[p] & (1 << h)) Y[PK[p * 3 + h]] -= dir * g * PL[p * 3 + h];
      }
      if (!bad) break;
    }
    // 4. Scarti nei riquadri, con le celle da controllare in Terrain.heightAt
    let moved = 0;
    for (const [t, Y0] of start) {
      const { m, st } = this.grid(t), map = new Map();
      for (let k = 0; k < Y0.length; k++) {
        const d = clamp(t._fy[k] - Y0[k], -16, 6);
        if (Number.isFinite(d) && Math.abs(d) > 0.002) map.set(k, d);
      }
      if (!map.size) continue;
      t.fitDelta = map;
      t.fitCells = new Uint8Array(m * m);
      for (const k of map.keys()) {
        moved++;
        const i = k % st, j = Math.floor(k / st);
        for (let b = j - 2; b <= j + 1; b++) for (let a = i - 2; a <= i + 1; a++) if (a >= 0 && b >= 0 && a < m && b < m) t.fitCells[b * m + a] = 1;
      }
    }
    for (const t of Tiles.list) t._fy = t._side = null;
    this.ready = true;
    this.stats = { punti: np, raffinati: refined, vertici: moved, restano: bad, ms: Math.round(performance.now() - t0) };
  },
};

/**
 * IL VERSANTE DI BOTROMAGNO (blocco M1): le sagome OSM building=ruins a ovest del ciglio e l'area
 * degli scavi (GEO.botromagno). Servono ai dettagli (rovine, tombe) e a tenere lontani gli alberi.
 */
const Botromagno = {
  get data() {
    if (this._d) return this._d;
    const B = GEO.botromagno ?? { rovine: [], scavi: [] };
    const ruins = B.rovine.map((f) => { const pts = DATA.pairs(f); return { pts, bb: Plane.bbox(pts), c: Plane.centroid(pts), area: Math.abs(Plane.signedArea(pts)) }; });
    const scavi = B.scavi.length > 5 ? DATA.pairs(B.scavi) : null;
    return (this._d = { ruins, scavi, scaviBB: scavi && Plane.bbox(scavi) });
  },
  /** Distanza dal contorno di un anello. */
  edgeDist(pts, e, n) {
    let d = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const P = pts[i], Q = pts[(i + 1) % pts.length], dx = Q[0] - P[0], dn = Q[1] - P[1];
      const t = clamp(((e - P[0]) * dx + (n - P[1]) * dn) / (dx * dx + dn * dn || 1), 0, 1);
      d = Math.min(d, Math.hypot(P[0] + dx * t - e, P[1] + dn * t - n));
    }
    return d;
  },
  /** Vero se (e, n) sta dentro una rovina o a meno di `pad` m. */
  nearRuin(e, n, pad = 0) {
    return this.data.ruins.some((r) => e > r.bb[0] - pad && e < r.bb[1] + pad && n > r.bb[2] - pad && n < r.bb[3] + pad
      && (Plane.contains(r.pts, e, n) || this.edgeDist(r.pts, e, n) < pad));
  },
  /** Vero se (e, n) sta nell'area degli scavi (OSM w484764621). */
  inScavi(e, n) {
    const { scavi, scaviBB: b } = this.data;
    return !!scavi && e > b[0] && e < b[1] && n > b[2] && n < b[3] && Plane.contains(scavi, e, n);
  },
};

/**
 * STADIO «STEFANO VICINO» E FIERA DI SAN GIORGIO (blocco M1): sagome OSM in GEO.sport. Lo stadio sta
 * sul ciglio della gravina e le quote a 30 m lo facevano in pendenza di 15 m: il terreno si spiana
 * alla quota del centro del campo dentro il recinto (RoadConformer), come un terrapieno.
 */
const Stadio = {
  get data() {
    if (this._d) return this._d;
    const S = GEO.sport;
    if (!S?.campo?.length) return (this._d = null);
    const P = (f) => (f?.length ? DATA.pairs(f) : null), campo = P(S.campo), r = Plane.orientedRect(campo);
    const y = Terrain.heightAt(...r.c);
    return (this._d = { stadio: P(S.stadio), campo, tribuna: P(S.tribuna), anello: P(S.anello), fiera: P(S.fiera), cancello: S.cancello, rect: r, y });
  },
  /** Punti del terrapieno per il RoadConformer: ogni 5 m dentro il recinto dello stadio. */
  platform() {
    const D = this.data;
    if (!D?.stadio) return [];
    const out = [], bb = Plane.bbox(D.stadio);
    for (let e = bb[0]; e <= bb[1]; e += 5) for (let n = bb[2]; n <= bb[3]; n += 5) {
      if (Plane.contains(D.stadio, e, n)) out.push({ e, n, y: D.y + 0.25, r: 3.6, flat: true });
    }
    return out;
  },
};

export { Botromagno, MeshFit, PAVING, ROUGH, SURF, Stadio, TileBuilder, Tiles, rilasciaCopie };
