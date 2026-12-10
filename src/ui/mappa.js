// Sezione 10b del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import { TAU, clamp } from '../util.js';
import { GEO } from '../dati.js';
import { Volo } from '../mezzi/volo.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 10b. MAPPA DELLA PAUSA: tutta la zolla, con zoom e trascinamento.
 *      Si apre sul centro storico; rotella, pizzico o i tasti + e − per lo
 *      zoom, trascinamento (o frecce della tastiera) per spostarsi, "Centro
 *      storico" per tornare. Si tocca un luogo (o un punto di una via) per
 *      sceglierlo, poi "Vai qui": il mezzo si teletrasporta e si riparte.
 * ═══════════════════════════════════════════════════════════════════════ */

/** Luoghi dell'elenco della pausa, per gruppi (id di LANDMARKS; quelli non elencati vanno in "Altri luoghi"). */
const POI_GROUPS = [
  { name: 'Chiese', ids: ['duomo', 'purgatorio', 'gesu', 'sanfrancesco', 'sannicola', 'santasofia', 'santateresa', 'agostino', 'addolorata'] },
  { name: 'Chiese e grotte rupestri', ids: ['sanmichele', 'santalucia', 'stella', 'settecamere'] },
  { name: 'Cinema, teatri e cultura', ids: ['mastrogiacomo', 'centrone', 'teatrovida', 'santomasi', 'sotterranea', 'finia'] },
  { name: 'Palazzi e monumenti', ids: ['orsini'] },
  { name: 'Porte, mura e fontane', ids: ['portasanmichele', 'bastione', 'quattrofontane'] },
  { name: 'Piazze e giardini', ids: ['scacchi', 'pellicciari', 'fondovico', 'hortus', 'repubblica', 'villa'] },
  { name: 'La gravina e il paesaggio', ids: ['belvedere', 'ponte', 'fontana', 'botromagno', 'necropoli', 'scavi', 'padreeterno', 'capotenda'] },
  { name: 'Chiese della città', ids: ['sandomenico', 'spiritosanto', 'buonpastore', 'matteo', 'crocifisso', 'grazie', 'pietropaolo'] },
  { name: 'La città moderna', ids: ['fiera', 'stadio', 'stazionefal', 'stazionefs', 'meninni', 'casinoscacchi', 'caserosa', 'caccia', 'cappuccini', 'robinson', 'caduti', 'madonnina', 'cimitero'] },
  { name: 'Scuole', ids: ['liceotarantino', 'linguistico', 'bachelet', 'padrepio', 'montemurro', 'ingannamorte', 'giovannipaolo', 'arcobaleno', 'benedetto', 'valerio', 'fiore', 'saviofiore', 'soranno', 'santomasiscuola', 'scacchiscuola', 'sgbosco'] },
  { name: 'Fuori dal centro storico', ids: ['castello', 'pip'] },
  { name: 'Il Bosco Difesa Grande', ids: ['bosco', 'quercus', 'vivaio', 'scout', 'picnic'] },
];

class PauseMap {
  constructor(canvas, minimap, landmarks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mm = minimap;
    this.layers = minimap.layers;
    this.landmarks = landmarks;
    this.hover = null;               // luogo sotto il mouse
    this.pick = null;                // scelta: { lm } oppure { at: [est, nord] }
    this.driver = null;
    this.onPick = () => {};
    this.dpr = 1;
    this.view = null;                // { ce, cn, ppm }: centro in metri e pixel (CSS) per metro
    this.pointers = new Map();
    this.gesture = null;
    this.queued = false;
    canvas.addEventListener('pointerdown', (ev) => this.#down(ev));
    canvas.addEventListener('pointermove', (ev) => this.#move(ev));
    canvas.addEventListener('pointerup', (ev) => this.#up(ev));
    canvas.addEventListener('pointercancel', (ev) => { this.pointers.delete(ev.pointerId); this.gesture = null; });
    canvas.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && this.hover) { this.hover = null; this.redraw(); } });
    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const r = canvas.getBoundingClientRect();
      this.zoom(Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0018)), ev.clientX - r.left, ev.clientY - r.top);
    }, { passive: false });
    canvas.addEventListener('keydown', (ev) => {
      const step = 60 / this.view.ppm, moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (moves[ev.key]) { this.view.ce += moves[ev.key][0]; this.view.cn += moves[ev.key][1]; this.#clampView(); this.redraw(); }
      else if (ev.key === '+' || ev.key === '=') this.zoom(1.5);
      else if (ev.key === '-') this.zoom(1 / 1.5);
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    });
  }

  /** Misura della tela in pixel CSS. */
  get size() { return [this.canvas.width / this.dpr, this.canvas.height / this.dpr]; }

  /** Adatta la tela alla sua misura sullo schermo (nitida anche ad alta densità). */
  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    this.dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    if (!this.view) this.home();
    else { this.#clampView(); this.draw(); }
  }

  /** All'apertura della pausa: la vista si centra sul mezzo, con circa 900 m di città attorno. */
  showCar(driver) {
    this.driver = driver;
    if (!this.canvas.width) return;
    const [w] = this.size;
    this.view = { ce: driver.position.x, cn: -driver.position.z, ppm: w / 900 };
    this.#clampView();
    this.draw();
  }

  /** Vista del centro storico (la zona Z0), il pulsante "Centro storico". */
  home() {
    const [a, b, c, d] = GEO.meta.z0, [w, h] = this.size;
    this.view = { ce: (a + b) / 2, cn: (c + d) / 2, ppm: Math.min(w / (b - a), h / (d - c)) };
    this.#clampView();
    this.draw();
  }

  /** Zoom di un fattore attorno al punto (x, y) della tela (pixel CSS; di default il centro). */
  zoom(f, x = this.size[0] / 2, y = this.size[1] / 2) {
    const [w, h] = this.size, V = this.view, [e, n] = this.#toMeters(x, y);
    V.ppm = clamp(V.ppm * f, this.#minPpm(), 8);
    V.ce = e - (x - w / 2) / V.ppm;
    V.cn = n + (y - h / 2) / V.ppm;
    this.#clampView();
    this.redraw();
  }

  /** Il più piccolo zoom: tutta la zolla dentro la mappa. */
  #minPpm() {
    const { minE, maxE, minN, maxN } = this.layers.b, [w, h] = this.size;
    return Math.min(w / (maxE - minE), h / (maxN - minN));
  }

  /** Il centro della vista resta sulla zolla. */
  #clampView() {
    const { minE, maxE, minN, maxN } = this.layers.b, V = this.view;
    V.ppm = clamp(V.ppm, this.#minPpm(), 8);
    V.ce = clamp(V.ce, minE, maxE);
    V.cn = clamp(V.cn, minN, maxN);
  }

  #toMeters(x, y) { const [w, h] = this.size, V = this.view; return [V.ce + (x - w / 2) / V.ppm, V.cn - (y - h / 2) / V.ppm]; }
  xy(e, n) { const [w, h] = this.size, V = this.view; return [((e - V.ce) * V.ppm + w / 2) * this.dpr, ((V.cn - n) * V.ppm + h / 2) * this.dpr]; }

  #local(ev) { const r = this.canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }

  #down(ev) {
    this.canvas.setPointerCapture(ev.pointerId);
    this.pointers.set(ev.pointerId, this.#local(ev));
    const pts = [...this.pointers.values()];
    this.gesture = pts.length === 1
      ? { kind: 'pan', start: pts[0], ce: this.view.ce, cn: this.view.cn, moved: false }
      : { kind: 'pinch', dist: Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) || 1, ppm: this.view.ppm, moved: true };
  }

  #move(ev) {
    if (!this.pointers.has(ev.pointerId)) {
      if (ev.pointerType !== 'mouse') return;
      const lm = this.#hit(...this.#local(ev)).lm ?? null;             // solo passaggio del mouse
      if (lm !== this.hover) { this.hover = lm; this.canvas.style.cursor = lm ? 'pointer' : 'grab'; this.redraw(); }
      return;
    }
    this.pointers.set(ev.pointerId, this.#local(ev));
    const G = this.gesture, pts = [...this.pointers.values()];
    if (!G) return;
    if (G.kind === 'pan' && pts.length === 1) {
      const dx = pts[0][0] - G.start[0], dy = pts[0][1] - G.start[1];
      if (!G.moved && Math.hypot(dx, dy) < 6) return;                    // sotto i 6 px è un tocco
      G.moved = true;
      this.canvas.style.cursor = 'grabbing';
      this.view.ce = G.ce - dx / this.view.ppm;
      this.view.cn = G.cn + dy / this.view.ppm;
      this.#clampView();
      this.redraw();
    } else if (G.kind === 'pinch' && pts.length >= 2) {
      const d = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
      const f = (G.ppm * d / G.dist) / this.view.ppm;
      this.zoom(f, (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    }
  }

  #up(ev) {
    const G = this.gesture, at = this.#local(ev);
    this.pointers.delete(ev.pointerId);
    if (this.pointers.size === 0) {
      this.gesture = null;
      this.canvas.style.cursor = 'grab';
      if (G && G.kind === 'pan' && !G.moved) {                           // tocco: scelta di un luogo o di una via
        this.pick = this.#hit(...at);
        this.redraw();
        this.onPick(this.pick);
      }
    } else if (this.pointers.size === 1) {
      const p = [...this.pointers.values()][0];
      this.gesture = { kind: 'pan', start: p, ce: this.view.ce, cn: this.view.cn, moved: true };
    }
  }

  /** Luogo toccato (entro 20 px) o, altrimenti, il punto in metri. */
  #hit(x, y) {
    let best = null;
    for (const lm of this.landmarks) {
      const [px, py] = this.xy(lm.at[0], lm.at[1]);
      const d = Math.hypot(px / this.dpr - x, py / this.dpr - y);
      if (d < 20 && (!best || d < best.d)) best = { d, lm };
    }
    return best ? { lm: best.lm } : { at: this.#toMeters(x, y) };
  }

  /** Porta un luogo al centro della vista (per esempio quando lo si sceglie dall'elenco). */
  focus(e, n) { this.view.ce = e; this.view.cn = n; this.view.ppm = Math.max(this.view.ppm, 1.4); this.#clampView(); this.redraw(); }

  /** Ridisegno al prossimo fotogramma (trascinamenti e rotella). */
  redraw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.draw(); });
  }

  draw(driver = this.driver) {
    this.driver = driver;
    const { ctx, canvas } = this, k = this.dpr;
    if (!canvas.width || !driver || !this.view) return;
    const [w, h] = this.size, V = this.view;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    this.layers.draw(ctx, { e0: V.ce - w / 2 / V.ppm, n1: V.cn + h / 2 / V.ppm, ppm: V.ppm, w, h });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dot = (x, y, r, fill, ring = '#fff') => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 2 * k; ctx.strokeStyle = ring; ctx.stroke();
    };
    for (const lm of this.landmarks) {
      const [x, y] = this.xy(lm.at[0], lm.at[1]);
      if (x < -20 || y < -20 || x > canvas.width + 20 || y > canvas.height + 20) continue;
      const on = lm === this.hover || lm === this.pick?.lm, major = lm.card !== false;
      dot(x, y, (major ? 6.5 : 4.5) * k * (on ? 1.35 : 1), on ? '#f0a04b' : '#6a3a1c');
      if (major && !on) { ctx.beginPath(); ctx.arc(x, y, 2.6 * k, 0, TAU); ctx.fillStyle = '#f0a04b'; ctx.fill(); }
    }
    if (this.pick?.at) { const [x, y] = this.xy(...this.pick.at); dot(x, y, 5.5 * k, '#f0a04b', '#2c2620'); }
    if (this.mm.tour) {                                     // blocco M3: il giro della mongolfiera, tratteggiato
      ctx.beginPath();
      for (let q = 0; q <= Volo.count; q += 2) { const [x, y] = this.xy(Volo.pts[q * 3], Volo.pts[q * 3 + 1]); q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.strokeStyle = 'rgba(181, 85, 47, 0.9)'; ctx.lineWidth = 3 * k; ctx.setLineDash([8 * k, 7 * k]); ctx.stroke(); ctx.setLineDash([]);
    }
    // Il mezzo, nel colore della carrozzeria
    const [cx, cy] = this.xy(driver.position.x, -driver.position.z);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(Math.atan2(driver.forward.x, -driver.forward.z)); ctx.scale(k, k);
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = this.mm.color; ctx.fill();
    ctx.restore();
    // Nome del luogo sotto il mouse o scelto
    const lm = this.hover ?? this.pick?.lm;
    if (lm) {
      const [x, y] = this.xy(lm.at[0], lm.at[1]);
      ctx.font = `600 ${13 * k}px "Barlow Semi Condensed", sans-serif`;
      const tw = ctx.measureText(lm.name).width + 12 * k, th = 21 * k;
      const bx = clamp(x - tw / 2, 4 * k, canvas.width - tw - 4 * k), by = Math.max(4 * k, y - th - 12 * k);
      ctx.fillStyle = 'rgba(44, 38, 32, 0.92)';
      ctx.fillRect(bx, by, tw, th);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(lm.name, bx + 6 * k, by + th / 2 + 0.5 * k);
    }
  }
}

export { POI_GROUPS, PauseMap };
