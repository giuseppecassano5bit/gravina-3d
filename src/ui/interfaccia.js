// Sezione 11 del vecchio index.html unico, divisa con tools/spezza.mjs (refactor v2, passo 5c).
import * as THREE from 'three';
import { clamp, nextFrame, smoothstep } from '../util.js';
import { Geo } from '../geo.js';
import { districtAt } from '../terreno.js';
import { VEHICLES } from '../mezzi/mezzi.js';
import { POI_GROUPS } from './mappa.js';
import { I18N } from './i18n.js';

/* ═══════════════════════════════════════════════════════════════════════
 * 11. INTERFACCIA (DOM): scelta del mezzo, targa, cartelli, schede,
 *     etichette, menu di pausa, dissolvenze
 * ═══════════════════════════════════════════════════════════════════════ */
class UI {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      start: $('start'), startPanel: $('start-panel'), btnStart: $('btn-start'), btnTourStart: $('btn-tour-start'), status: $('status'),
      startPicker: $('start-picker'), startPickerLabel: $('start-picker-label'), controlsHint: $('controls-hint'), lede: $('start-lede'),
      btnFollow: $('btn-follow'), btnBench: $('btn-bench'), btnBenchLabel: $('btn-bench-label'), btnView: $('btn-view'), btnViewLabel: $('btn-view-label'), btnRadio: $('btn-radio'), radioLabel: $('radio-label'), btnNext: $('btn-next'), radioVol: $('radio-vol'),
      btnEngine: $('btn-engine'), engineLabel: $('engine-label'), engineVol: $('engine-vol'),
      btnPostcard: $('btn-postcard'), postcardLabel: $('postcard-label'),
      btnFullscreen: $('btn-fullscreen'), fsLabel: $('fs-label'), fsEnter: $('fs-icon-enter'), fsExit: $('fs-icon-exit'),
      btnLang: $('btn-lang'), langCurrent: $('lang-current'), btnLangIt: $('btn-lang-it'), btnLangEn: $('btn-lang-en'),
      creditLabel: $('credit-label'), btnAboutLabel: $('btn-about-label'),
      tourHud: $('tour-hud'), tourHudInfo: $('tour-hud-info'), btnTourSkip: $('btn-tour-skip'), btnTourExit: $('btn-tour-exit'),
      toast: $('toast'),
      hud: $('hud'), plate: $('plaque'), street: $('plaque-street'), dest: $('plaque-dest'), minimapBtn: $('minimap-btn'), btnPause: $('btn-pause'),
      card: $('card'), cardKicker: $('card-kicker'), cardTitle: $('card-title'), cardText: $('card-text'),
      junction: $('junction'), junctionHead: $('junction-head'), signs: $('signs'),
      touchLeft: $('touch-left'), touchRight: $('touch-right'),
      boostOpt: $('boost-opt'), boostCheck: $('boost-check'), btnBoost: $('btn-boost'), pauseBoost: $('pause-boost'), btnPauseBoost: $('btn-pause-boost'),
      labels: $('labels'),
      pause: $('pause'), pauseSheet: $('pause-sheet'), pauseTitle: $('pause-title'), btnResume: $('btn-resume'), btnPauseTour: $('btn-pause-tour'), pauseTourStatus: $('pause-tour-status'),
      pausePicker: $('pause-picker'), pausePickerLabel: $('pause-picker-label'), pauseTourLabel: $('pause-tour-label'), pauseBoostLabel: $('pause-boost-label'),
      pauseSoundLabel: $('pause-sound-label'), pauseLangLabel: $('pause-lang-label'), pauseMapLabel: $('pause-map-label'),
      forestSoundTitle: $('forest-sound-title'), forestSoundHint: $('forest-sound-hint'),
      bigmap: $('bigmap'), mapPickName: $('map-pick-name'), mapGo: $('map-go'), mapHome: $('map-home'), poiList: $('poi-list'),
      fade: $('fade'),
    };
    this.isTouch = matchMedia('(pointer: coarse)').matches;
    this.cardTimer = 0;
    this.labels = [];
    this.labelsActive = false;
    this.lang = 'it';
    try {
      const savedLang = localStorage.getItem('gravina3d.lang');
      if (savedLang === 'en' || savedLang === 'it') this.lang = savedLang;
    } catch { /* pazienza */ }

    // Blocco 4.4: mentre si legge (si scorre o si tocca la scheda) la scheda resta, e il fondo sfuma finché c'è altro
    const reading = () => { if (this.el.card.classList.contains('is-visible')) this.cardTimer = Math.max(this.cardTimer, 6); };
    this.el.card.addEventListener('scroll', () => { this.cardMore(); reading(); }, { passive: true });
    this.el.card.addEventListener('pointerdown', reading);
    this.el.card.addEventListener('focus', reading);
    addEventListener('resize', () => this.cardMore());
    this._v = new THREE.Vector3();

    // Gestione schermo intero (fullscreen)
    if (this.el.btnFullscreen) {
      const syncFs = () => {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        this.el.btnFullscreen.setAttribute('aria-pressed', String(isFs));
        if (this.el.fsEnter) this.el.fsEnter.hidden = isFs;
        if (this.el.fsExit) this.el.fsExit.hidden = !isFs;
        const t = I18N[this.lang] || I18N.it;
        if (this.el.fsLabel) this.el.fsLabel.textContent = isFs ? t.btnFullscreenExit : t.btnFullscreen;
      };
      this.el.btnFullscreen.addEventListener('click', () => {
        try {
          if (!document.fullscreenElement && !document.webkitFullscreenElement) {
            const root = document.documentElement;
            if (root.requestFullscreen) root.requestFullscreen();
            else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
          } else {
            if (document.exitFullscreen) document.exitFullscreen();
            else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
          }
        } catch { /* gestito con grazia */ }
      });
      document.addEventListener('fullscreenchange', syncFs);
      document.addEventListener('webkitfullscreenchange', syncFs);
    }

    // Gestione lingua bilingue (Italiano / Inglese)
    this.el.btnLang?.addEventListener('click', () => this.setLang(this.lang === 'it' ? 'en' : 'it'));
    this.el.btnLangIt?.addEventListener('click', () => this.setLang('it'));
    this.el.btnLangEn?.addEventListener('click', () => this.setLang('en'));

    this.setLang(this.lang, false);
  }

  setLang(lang, persist = true) {
    this.lang = lang === 'en' ? 'en' : 'it';
    if (persist) {
      try { localStorage.setItem('gravina3d.lang', this.lang); } catch { /* pazienza */ }
    }
    document.documentElement.lang = this.lang;
    const t = I18N[this.lang];
    if (this.el.langCurrent) this.el.langCurrent.textContent = this.lang.toUpperCase();
    if (this.el.btnLangIt) {
      this.el.btnLangIt.classList.toggle('is-selected', this.lang === 'it');
      this.el.btnLangIt.setAttribute('aria-checked', String(this.lang === 'it'));
    }
    if (this.el.btnLangEn) {
      this.el.btnLangEn.classList.toggle('is-selected', this.lang === 'en');
      this.el.btnLangEn.setAttribute('aria-checked', String(this.lang === 'en'));
    }
    // Testi interfaccia
    if (this.el.startPickerLabel) this.el.startPickerLabel.textContent = t.chooseVehicle;
    if (this.el.btnStart && !this.el.btnStart.disabled) this.el.btnStart.textContent = t.btnStart;
    if (this.el.btnTourStart) this.el.btnTourStart.textContent = t.btnTourStart;
    if (this.el.creditLabel) this.el.creditLabel.textContent = t.creditLabel;
    if (this.el.btnAboutLabel) this.el.btnAboutLabel.textContent = t.aboutBtn;
    if (this.el.controlsHint) {
      this.el.controlsHint.innerHTML = this.isTouch ? t.controlsHintTouch : t.controlsHintKeyboard;
    }
    if (this.el.btnPause) {
      const span = this.el.btnPause.querySelector('span');
      if (span) span.textContent = t.btnPause;
    }
    if (this.el.radioLabel) this.el.radioLabel.textContent = t.btnRadio;
    if (this.el.engineLabel) this.el.engineLabel.textContent = t.btnEngine;
    if (this.el.postcardLabel) this.el.postcardLabel.textContent = t.btnPostcard;
    if (this.el.fsLabel) {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      this.el.fsLabel.textContent = isFs ? t.btnFullscreenExit : t.btnFullscreen;
    }
    if (this.el.btnFollow) {
      const span = this.el.btnFollow.querySelector('span');
      if (span) span.textContent = t.btnFollow;
    }
    if (this.el.btnBenchLabel) this.el.btnBenchLabel.textContent = t.btnBenchReturn;
    if (this.el.btnResume) {
      this.el.btnResume.lastChild.textContent = ' ' + t.btnResume;
    }
    if (this.el.pausePickerLabel) this.el.pausePickerLabel.textContent = t.changeVehicle;
    if (this.el.pauseTourLabel) this.el.pauseTourLabel.textContent = t.guidedTour;
    if (this.el.pauseBoostLabel) this.el.pauseBoostLabel.textContent = t.boostLabel;
    if (this.el.pauseSoundLabel) this.el.pauseSoundLabel.textContent = t.soundsLabel;
    if (this.el.forestSoundTitle) this.el.forestSoundTitle.textContent = t.forestSoundsTitle;
    if (this.el.forestSoundHint) this.el.forestSoundHint.textContent = t.forestSoundsHint;
    if (this.el.pauseMapLabel) this.el.pauseMapLabel.textContent = t.goToPlace;
    if (this.el.mapHome) this.el.mapHome.textContent = t.historicCentre;
    if (this.el.mapGo) this.el.mapGo.textContent = t.btnGo;
    if (this.el.btnTourSkip) this.el.btnTourSkip.textContent = t.btnTourSkip;
    if (this.el.btnTourExit) this.el.btnTourExit.textContent = t.btnTourExit;
  }

  setStatus(text) { this.el.status.textContent = text; }

  showToast(text) {
    if (!this.el.toast) return;
    this.el.toast.textContent = text;
    this.el.toast.hidden = false;
    this.el.toast.classList.add('is-visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('is-visible');
      setTimeout(() => { if (this.el.toast) this.el.toast.hidden = true; }, 350);
    }, 2400);
  }

  showTourHud(text) {
    if (!this.el.tourHud) return;
    this.el.tourHud.hidden = false;
    if (this.el.tourHudInfo) this.el.tourHudInfo.textContent = text;
    if (this.el.btnPauseTour) this.el.btnPauseTour.setAttribute('aria-checked', 'true');
    if (this.el.pauseTourStatus) this.el.pauseTourStatus.textContent = 'Giro attivo · ' + text;
  }

  hideTourHud() {
    if (this.el.tourHud) this.el.tourHud.hidden = true;
    if (this.el.btnPauseTour) this.el.btnPauseTour.setAttribute('aria-checked', 'false');
    if (this.el.pauseTourStatus) this.el.pauseTourStatus.textContent = 'Percorso guidato tra le 14 tappe storiche di Gravina';
  }

  /** Sagoma di profilo del mezzo (SVG) per i menu. */
  #icon(v) {
    const wheels = v.icon.wheels.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1c1b20" stroke="#e8dcc4" stroke-width="1.6"/>`).join('');
    return `<svg class="vcard__icon" viewBox="0 0 64 32" aria-hidden="true"><path d="${v.icon.body}" fill="${v.color}" stroke="rgba(0,0,0,0.35)" stroke-width="1"/>${wheels}</svg>`;
  }

  /** Schede dei mezzi nella schermata iniziale e nel menu di pausa. */
  buildPickers(vehicles, onSelect) {
    for (const [el, group] of [[this.el.startPicker, 'mezzo-iniziale'], [this.el.pausePicker, 'mezzo-pausa']]) {
      el.replaceChildren(...vehicles.map((v) => {
        const card = document.createElement('label');
        card.className = v.air ? 'vcard vcard--air' : 'vcard';
        card.dataset.id = v.id;
        card.innerHTML = `<input type="radio" name="${group}" value="${v.id}">${this.#icon(v)}<span class="vcard__name"></span><span class="vcard__tag"></span><span class="vcard__short" aria-hidden="true"></span>`;
        card.querySelector('.vcard__name').textContent = v.name;
        card.querySelector('.vcard__tag').textContent = v.tag;
        card.querySelector('.vcard__short').textContent = v.short;
        card.querySelector('input').addEventListener('change', () => onSelect(v.id));
        return card;
      }));
    }
  }

  /** Evidenzia il mezzo scelto in entrambi i menu; con la mongolfiera la frase d'apertura dice da dove si decolla. */
  markVehicle(id) {
    for (const card of document.querySelectorAll('.vcard')) {
      const on = card.dataset.id === id;
      card.classList.toggle('is-selected', on);
      card.querySelector('input').checked = on;
    }
    const sel = VEHICLES.find((v) => v.id === id);
    const t = I18N[this.lang] || I18N.it;
    this.el.lede.textContent = sel?.id === 'osprey'
      ? t.startLedeOsprey
      : sel?.air
      ? t.startLedeBalloon
      : t.startLedeCar;
  }

  enableStart(onStart, onTourStart) {
    const { btnStart, btnTourStart, startPicker } = this.el;
    btnStart.disabled = false;
    if (btnTourStart) btnTourStart.disabled = false;
    startPicker.removeAttribute('aria-disabled');
    this.setStatus('Pronto');
    btnStart.focus({ preventScroll: true });
    const launch = (guided = false) => {
      this.el.start.classList.add('is-leaving');
      this.el.start.inert = true;
      this.el.hud.hidden = false;
      this.el.labels.classList.add('is-visible');
      if (guided) onTourStart?.();
      else onStart();
    };
    btnStart.addEventListener('click', () => launch(false), { once: true });
    btnTourStart?.addEventListener('click', () => launch(true), { once: true });
  }

  /** Targa: nome della via e rione. */
  showEdge(driver) {
    const e = driver.edge;
    const t = I18N[this.lang] || I18N.it;
    this.el.street.textContent = e.turn ? `${e.name} · ${this.lang === 'en' ? 'widening' : 'slargo'}` : e.name;
    const mid = e.samples[Math.floor(e.count / 2) * 3], midN = -e.samples[Math.floor(e.count / 2) * 3 + 2];
    const where = districtAt(mid, midN);
    this.el.dest.textContent = e.walk || e.foot ? `${where} · ${t.walkingRoute}` : driver.onFoot ? `${where} · ${driver.car?.exit ? t.onFootReturn : t.onFoot}` : where;
    this.el.plate?.classList.toggle('is-walking', driver.onFoot);
  }

  /** SVG di una freccia ruotata come la svolta reale (sinistra = antiorario). */
  #arrow(angle) {
    const deg = clamp(-THREE.MathUtils.radToDeg(angle), -160, 160);
    return `<svg class="sign__arrow" viewBox="0 0 32 32" style="transform: rotate(${deg.toFixed(0)}deg)" aria-hidden="true">
      <path d="M16 4 L26 15 H19.5 V28 H12.5 V15 H6 Z" fill="#fff"/></svg>`;
  }

  /** Mostra i cartelli marroni delle uscite (da sinistra a destra). */
  openDecision(driver, onChoose) {
    const d = driver.decision;
    this.el.signs.replaceChildren(...d.options.map((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = o.walk ? 'sign sign--walk' : 'sign';
      b.setAttribute('role', 'radio');
      b.innerHTML = `${this.#arrow(o.angle)}<span class="sign__dest"></span><span class="sign__street"></span>`;
      b.querySelector('.sign__dest').textContent = o.label;
      b.querySelector('.sign__street').textContent = o.sub;
      b.addEventListener('click', () => onChoose(i));
      return b;
    }));
    this.el.signs.style.setProperty('--n', d.options.length);
    this.el.junction.hidden = false;
    this.el.touchLeft.hidden = this.el.touchRight.hidden = !this.isTouch;
    this.updateDecision(driver);
  }

  updateDecision(driver) {
    const d = driver.decision;
    if (!d) return;
    [...this.el.signs.children].forEach((b, i) => b.setAttribute('aria-checked', String(i === d.selected)));
  }

  /** Aggiorna il conto alla rovescia in metri (chiamato ogni frame). */
  tickDecision(driver) {
    if (this.el.junction.hidden || !driver.decision) return;
    const m = Math.max(0, Math.round(driver.remaining));
    const t = I18N[this.lang] || I18N.it;
    const text = m > 2 ? t.junctionRemaining(m) : t.junction;
    if (this.el.junctionHead.textContent !== text) this.el.junctionHead.textContent = text;
  }

  closeDecision() {
    this.el.junction.hidden = true;
    this.el.touchLeft.hidden = this.el.touchRight.hidden = true;
  }

  /** Vero se una scheda è comparsa da poco e non va ancora sostituita. */
  get cardBusy() { return this.cardTimer > 3; }

  /** Scheda del monumento: resta visibile qualche secondo. */
  showCard(lm) {
    const { card, cardKicker, cardTitle, cardText } = this.el;
    const isEn = this.lang === 'en';
    cardKicker.textContent = (isEn && lm.en_kicker) ? lm.en_kicker : lm.kicker;
    cardTitle.textContent = (isEn && lm.en_name) ? lm.en_name : lm.name;
    cardText.textContent = (isEn && lm.en_text) ? lm.en_text : lm.text;
    card.scrollTop = 0;
    card.classList.add('is-visible');
    this.cardTimer = 10;
    this.cardMore();
  }

  /** Blocco 4.4: sfuma il fondo della scheda finché c'è altro testo da scorrere. */
  cardMore() {
    const c = this.el.card;
    c.classList.toggle('card--more', c.scrollHeight - c.clientHeight - c.scrollTop > 4);
  }

  tickCard(dt) {
    if (this.cardTimer <= 0) return;
    this.cardTimer -= dt;
    if (this.cardTimer <= 0) this.el.card.classList.remove('is-visible');
  }

  /** Crea le etichette dei monumenti: in pausa, toccandole ci si teletrasporta. */
  createLabels(landmarks, onPick) {
    this.labels = landmarks.map((lm) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pin-label';
      el.tabIndex = -1;
      el.textContent = lm.name;
      el.addEventListener('click', () => { if (this.labelsActive) onPick({ lm }); });
      this.el.labels.append(el);
      return { el, anchor: Geo.toWorld(lm.at[0], lm.at[1], lm.labelY), visible: true, minor: lm.card === false };
    });
  }

  /**
   * Proietta le etichette sullo schermo; sfumano con la distanza. `near` (blocco M3, in mongolfiera): le
   * etichette senza scheda (scuole, chiese della città, luoghi minori) solo entro `nearR` m da quel punto.
   */
  updateLabels(camera, width, height, far, near = null, nearR = 150) {
    for (const L of this.labels) {
      const v = this._v.copy(L.anchor);
      const dist = v.distanceTo(camera.position);
      const hidden = near && L.minor && Math.hypot(L.anchor.x - near.x, L.anchor.z - near.z) > nearR;
      v.project(camera);
      const show = !hidden && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && dist < far;
      if (show !== L.visible) { L.el.style.display = show ? '' : 'none'; L.visible = show; }
      if (!show) continue;
      const x = (v.x * 0.5 + 0.5) * width, y = (-v.y * 0.5 + 0.5) * height;
      L.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      L.el.style.opacity = (1 - smoothstep(far * 0.55, far, dist)).toFixed(2);
    }
  }

  /** Mostra o nasconde il menu di pausa; in pausa le etichette diventano cliccabili. */
  showPause(open, driver) {
    const { pause, hud, labels, btnResume, btnPause } = this.el;
    pause.hidden = !open;
    hud.classList.toggle('is-paused', open);
    labels.classList.toggle('is-interactive', open);
    labels.setAttribute('aria-hidden', String(!open));
    this.labelsActive = open;
    for (const L of this.labels) L.el.tabIndex = open ? 0 : -1;
    if (open) {
      this.el.pauseTitle.textContent = driver.edge?.name ?? driver.title;
      this.setPick(null);
      btnResume.focus({ preventScroll: true });
    } else if (document.activeElement && pause.contains(document.activeElement)) {
      btnPause.focus({ preventScroll: true });
    }
  }

  /** Luogo scelto sulla mappa della pausa (null = nessuno). */
  setPick(label, ok = true) {
    this.el.mapPickName.textContent = label ?? 'Nessun luogo selezionato';
    this.el.mapGo.disabled = !label || !ok;
  }

  /** Elenco dei luoghi per gruppi (POI_GROUPS): in ogni gruppo prima i luoghi con la scheda. */
  buildPoiList(landmarks, onGo) {
    const listed = new Set(POI_GROUPS.flatMap((g) => g.ids));
    const groups = [...POI_GROUPS.map((g) => ({ name: g.name, items: g.ids.map((id) => landmarks.find((l) => l.id === id)).filter(Boolean) })),
      { name: 'Altri luoghi', items: landmarks.filter((l) => !listed.has(l.id)) }];
    this.el.poiList.replaceChildren(...groups.filter((g) => g.items.length).map((g) => {
      const box = document.createElement('section');
      const h = document.createElement('h4');
      h.className = 'poi-group__name';
      h.textContent = g.name;
      const list = document.createElement('div');
      list.className = 'poi-list';
      list.append(...[...g.items.filter((l) => l.card !== false), ...g.items.filter((l) => l.card === false)].map((lm) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = lm.card === false ? 'poi poi--minor' : 'poi';
        b.textContent = lm.name;
        b.addEventListener('click', () => onGo({ lm }));
        return b;
      }));
      box.append(h, list);
      return box;
    }));
  }

  /**
   * Spostamento (px) che porta il centro della scena nella parte di schermo
   * non coperta dal pannello `el` (a destra, a sinistra, sopra o sotto).
   */
  frameShift(el) {
    if (!el || el.closest('[hidden]')) return [0, 0];
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    if (!r.width || !r.height) return [0, 0];
    const free = [[0, 0, r.left, H], [r.right, 0, W, H], [0, 0, W, r.top], [0, r.bottom, W, H]]
      .map(([x0, y0, x1, y1]) => ({ x0, y0, x1, y1, a: Math.max(0, x1 - x0) * Math.max(0, y1 - y0) }))
      .reduce((a, b) => (b.a > a.a ? b : a));
    return [((free.x0 + free.x1) / 2 - W / 2) * 0.9, ((free.y0 + free.y1) / 2 - H / 2) * 0.9];
  }

  /** Dissolvenza in nero attorno a `fn` (teletrasporto). */
  async fade(fn) {
    const f = this.el.fade;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    f.classList.add('is-on');
    await new Promise((r) => setTimeout(r, reduce ? 0 : 380));
    fn();
    await nextFrame();
    await nextFrame();
    f.classList.remove('is-on');
  }
}

export { UI };
