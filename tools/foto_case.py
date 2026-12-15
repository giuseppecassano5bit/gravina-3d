#!/usr/bin/env python3
"""
Case del Ponte Acquedotto e del Belvedere dalla Foto 4 del committente (Google Earth 3D del 06/06/2024, branch canyon-nord-ponte).

La foto è obliqua: la camera (CAMERA) è stata trovata facendo coincidere 13 spigoli di case e muri della CTR col loro posto
nell'immagine (scarti di 3–20 pixel, cioè entro 1–2 m). Con quella camera le case di dati/ctr.json (`unita`) si proiettano
sulla foto, si scartano quelle nascoste (z-buffer) e si leggono:
  - il colore del tetto e del muro (mediana della metà più chiara dei pixel: le ombre non contano);
  - le aperture: APERTURE, contate A MANO sulle facciate raddrizzate (`--fogli`), in metri dal bordo sinistro di chi guarda
    e sotto la gronda; posizioni entro circa mezzo metro, misure indicative (la foto ha un pixel ogni 8 cm);
  - i muri visti senza aperture, che restano ciechi come nella foto.
Le case che nella foto non si vedono prendono la tinta della casa vista più vicina (indicativo); i lati nascosti hanno un ritmo
di finestre indicativo, messo dal diorama (Buildings.fotoCase). QUOTE e AGGIUNTE: tre volumi che nella foto del 2024 sono diversi
dalla CTR del 2006, con la quota letta dalla foto (indicativa).

Scrive dati/case-foto.json. Serve riferimenti/foto_ponte/foto4.webp (fuori da git) e Pillow:
    .venv/bin/python tools/foto_case.py            # riepilogo
    .venv/bin/python tools/foto_case.py --fogli D  # facciate raddrizzate nella cartella D
    .venv/bin/python tools/foto_case.py --scrivi
"""
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Point, Polygon

RADICE = Path(__file__).resolve().parent.parent
FOTO = RADICE / 'riferimenti/foto_ponte/foto4.webp'
USCITA = RADICE / 'dati/case-foto.json'
Q0 = 355                                             # le quote di ctr.json sono «− 355»
# bersaglio e, n, quota, distanza, direzione, inclinazione, focale in pixel, centro dell'immagine
CAMERA = (18.4568, 229.7990, 354.7380, 173.6556, 94.9273, 63.1729, 2047.5007, 1000.5166, 596.8866)
ZONA = (-10, 165, 165, 345)                          # la stessa di dati/ctr-zone.json
# Casa (isolato.casa in ctr.json) e lato → [x dal bordo sinistro, centro sotto la gronda, largo, alto, tipo, persiana]
# tipo: f finestra, b porta-finestra col balcone, p porta, g portone; persiana: None = colore a caso fra quelli del centro
R, V, G = '#8a4436', '#6f9a86', '#8d8f8a'            # rosse, verdi, grigie
APERTURE = {
    (9, 50, 0): [[2.0, 5.6, .5, 1.0, 'f']],
    (9, 22, 2): [[1.7, 15.5, .9, 1.4, 'p']],
    (9, 23, 1): [[1.7, 2.4, .45, .6, 'f']],
    (6, 2, 0): [[1.05, 1.5, .5, .8, 'f']],
    (9, 63, 1): [[x, 4.35, .38, .5, 'f'] for x in (1.2, 1.8, 3.65, 4.25)] + [[x, 8.05, .38, 1.1, 'f'] for x in (1.2, 1.8, 3.65, 4.25)]
                + [[x, 12, .38, 1.0, 'f'] for x in (3.65, 4.25)] + [[3.75, 19.3, .5, .6, 'f']],
    (9, 66, 3): [[1.25, 3.4, .8, .6, 'f'], [1.25, 6.9, .9, .9, 'f'], [1.25, 10.8, .8, .8, 'f']],
    (9, 67, 0): [[1.1, 3.2, 1.2, 1.6, 'f'], [1.1, 6.9, 1.2, 1.9, 'f'], [1.1, 11.3, 1.2, 1.9, 'f'], [1.1, 14.9, 1.2, 1.9, 'f'], [1.1, 19.4, 1.9, 2.1, 'g']],
    (9, 68, 11): [[2.7, 11.8, .9, 1.7, 'f'], [4.2, 8.3, .8, .9, 'f']],
    (9, 68, 12): [[1.05, 1.6, .8, .9, 'f'], [1.05, 5.0, 1.0, 1.9, 'f'], [1.05, 8.5, .9, 1.2, 'f']],
    (9, 57, 1): [[2.7, 3.2, .9, .8, 'f'], [2.7, 7.3, .9, 1.8, 'f'], [2.7, 11.0, .7, .7, 'f']],
    (9, 12, 0): [[1.25, 2.5, .6, 1.2, 'f'], [1.5, 12.0, 1.0, 1.8, 'f']],
    # l'edificio a tre piani con la terrazza (QUOTE): la gronda vera è 8,7 m sotto quella della CTR
    (9, 8, 13): [], (9, 8, 12): [],
    (9, 8, 14): [[.75, 4.5, 1.0, 2.0, 'b'], [2.2, 3.5, .5, .5, 'f'], [5.3, 4.1, .6, 1.1, 'f'], [7.6, 4.0, .45, .45, 'f'], [.7, 7.8, 1.0, 1.3, 'f', R],
                 [5.4, 7.8, 1.0, 1.3, 'f', R], [2.1, 10.5, .5, .5, 'f'], [.8, 11.3, 1.0, 2.1, 'p'], [5.3, 11.3, 1.0, 2.1, 'p']],
    (9, 38, 14): [[5.6, 8.0, 1.3, 2.3, 'b'], [4.1, 11.0, .5, .6, 'f'], [.4, 7.4, .5, .4, 'f']],
    (9, 38, 16): [[2.6, 5.3, .8, 1.8, 'f'], [2.3, 9.9, .9, 1.0, 'f', G], [2.3, 11.3, .6, .5, 'f']],
    (9, 79, 2): [[2.9, 3.7, .9, 1.4, 'f', G], [2.75, 7.4, 1.0, 1.5, 'f', G], [.75, 9.5, .6, .4, 'f']],
    (9, 27, 1): [[2.6, 6.6, 1.4, 2.2, 'b', V], [2.4, 10.9, .9, 1.9, 'p']],
    (9, 71, 3): [[2.95, 5.5, .9, 1.1, 'f', V], [3.0, 8.1, .5, .5, 'f']],
    (3, 2, 0): [[.75, 2.5, .5, .8, 'f']],
    (3, 3, 0): [[2.9, 3.0, .9, 1.1, 'f', R]],
    (3, 36, 0): [[2.8, 1.9, .9, 1.3, 'f', G]],
    (3, 50, 3): [[.75, 1.7, .7, 2.0, 'f'], [.8, 5.2, .7, .8, 'f']],
    (3, 37, 4): [[2.5, 7.8, .8, .7, 'f']],
    (3, 55, 1): [[1.6, 1.6, .9, 1.4, 'f', G], [1.6, 4.6, .9, 1.4, 'f', G], [1.6, 7.8, 1.0, 1.6, 'f', G]],
    (4, 29, 1): [[3.0, 3.6, .9, 1.7, 'f']],
    (6, 3, 6): [[3.0, 2.0, .5, .8, 'f'], [3.2, 5.5, .5, 1.0, 'f']],
    (4, 42, 4): [[1.5, 5.9, 1.0, 1.4, 'f']],
    (4, 32, 3): [[2.1, 3.5, .9, 1.0, 'f', R], [.6, 5.6, .7, 1.3, 'f']],
    (7, 52, 8): [[2.1, 4.4, .8, 1.0, 'f'], [2.2, 8.2, .5, .6, 'f'], [2.1, 11.8, .9, 1.6, 'f']],
    (7, 52, 9): [[1.3, 4.5, 1.0, 2.2, 'b'], [6.0, 4.6, 1.0, 2.2, 'b'], [1.3, 9.4, 1.1, 2.1, 'f', G], [6.7, 9.6, 1.1, 2.1, 'f', G], [6.0, 1.2, .8, .6, 'f']],
    (7, 69, 1): [[3.4, 4.5, 1.2, 2.4, 'b']],
    (7, 48, 1): [[1.1, 3.6, 1.0, 1.6, 'f'], [4.8, 4.0, 1.3, 2.4, 'b'], [6.5, 4.0, .9, 1.3, 'f']],
    (11, 0, 1): [[2.7, 3.8, 1.2, 2.0, 'f'], [5.9, 3.8, 1.2, 2.0, 'f'], [2.5, 7.8, .9, 1.5, 'f']],
    (11, 1, 1): [[2.1, 1.6, 1.0, 1.8, 'f']],
}
# Facciate coperte dai ponteggi o troppo di taglio: non si legge niente, restano al ritmo indicativo
ILLEGGIBILI = {(1, 2, 3), (1, 0, 7), (9, 15, 2), (3, 2, 7), (9, 12, 2)}
# Corpi divisi lungo una retta A→B (a sinistra di chi va da A a B la prima quota, a destra la seconda; None = quella della CTR)
QUOTE = [
    {'casa': (9, 8), 'taglio': [28.1, 196.1, 26.2, 187.5], 'quote': [None, 2.5], 'nota': 'corpo davanti con la terrazza, più basso di 8,7 m'},
    {'casa': (9, 15), 'taglio': [43.7, 280, 43.7, 250], 'quote': [7.0, None], 'tetto': '#c26a5c', 'muro': '#e9e6dc', 'nota': 'edificio col tetto rosso e i ponteggi, rialzato dopo la CTR del 2006'},
]
# Fabbricati che la CTR e OSM non hanno: pianta dai «muri in calce» della CTR, quota della terrazza dalla foto
AGGIUNTE = [
    {'pianta': [31.3, 289.4, 34.1, 282.8, 39.4, 281.9, 41.8, 277.1, 45.1, 279.1, 45.4, 283.4, 45.8, 293.8, 43.2, 293.0, 35.4, 290.1], 'alto': 8.0,
     'nota': 'fabbricato con la terrazza all\'angolo fra il ponte e Via Fontana la Stella; nella foto è alto circa 13 m, qui 8 perché il terreno del centro '
             'storico dietro è più basso del vero e il tetto deve restare sotto la gronda delle case alle spalle'},
]
NOTA = {
    'generato': 'da tools/foto_case.py: non modificare a mano',
    'fonte': 'Foto 4 del committente, vista obliqua di Google Earth 3D del 06/06/2024; piante e gronde dalla CTR',
    'case': '[e, n di un punto dentro la casa, colore del tetto (0 = non si vede), 1 = coppi a falde, colore del muro]',
    'fronti': '[ea, na, eb, nb del lato visto (a sinistra chi guarda), [[x da a, centro sotto la gronda, largo, alto, tipo f/b/p/g, persiana]]]; senza aperture = muro cieco nella foto',
    'quote': '[e, n di un punto della casa, [taglio A→B], [gronda a sinistra, gronda a destra] − 355 (null = CTR)], indicative',
    'aggiunte': '[[pianta], altezza sopra il primo vertice, colore del tetto, colore del muro], indicative',
}


def assi(direzione, inclina):
    h, t = math.radians(direzione), math.radians(inclina)
    f = np.array([math.sin(h) * math.sin(t), math.cos(h) * math.sin(t), -math.cos(t)])
    r = np.array([math.cos(h), -math.sin(h), 0])
    return r, np.cross(r, f), f


def proietta(P):
    e, n, y, d, dir_, inc, F, cx, cy = CAMERA
    r, u, f = assi(dir_, inc)
    V = np.asarray(P, float) - (np.array([e, n, y]) - f * d)
    z = V @ f
    return np.stack([cx + F * (V @ r) / z, cy - F * (V @ u) / z, z], -1)


class Foto:
    def __init__(self):
        with tempfile.TemporaryDirectory() as t:
            png = Path(t) / 'f.png'
            subprocess.run(['sips', '-s', 'format', 'png', str(FOTO), '--out', str(png)], check=True, capture_output=True)
            self.im = np.asarray(Image.open(png).convert('RGB')).astype(float)
        self.h, self.w = self.im.shape[:2]
        self.z = np.full((self.h, self.w), 1e9)
        self.id = np.full((self.h, self.w), -1)
        self.case, self.muri = [], []
        d = json.loads((RADICE / 'dati/ctr.json').read_text(encoding='utf-8'))['unita']
        piede = np.array([r[3][i:i + 3] for r in d for i in range(0, len(r[3]), 3)])
        for i, r in enumerate(d):
            if not (ZONA[0] < r[0] < ZONA[2] and ZONA[1] < r[1] < ZONA[3]):
                continue
            for k, (an, g, _) in enumerate(r[2]):
                ring = np.array(an).reshape(-1, 2)
                P = Polygon(ring).buffer(0)
                self.case.append({'id': (i, k), 'ring': ring if Polygon(ring).exterior.is_ccw else ring[::-1], 'P': P, 'g': g})
        for c in self.case:
            if c['g'] is None:
                v = [x['g'] for x in self.case if x['g'] is not None and x['id'][0] == c['id'][0] and x['P'].distance(c['P']) < .3]
                c['g'] = float(np.median(v)) if v else 5.0
        for ci, c in enumerate(self.case):
            g, ring = c['g'] + Q0, c['ring']
            self.riempi(proietta([[e, n, g] for e, n in ring]), ci * 100)
            for i in range(len(ring)):
                a, b = ring[i], ring[(i + 1) % len(ring)]
                L = math.hypot(*(b - a))
                if L < .3:
                    continue
                m, nr = (a + b) / 2, np.array([b[1] - a[1], a[0] - b[0]]) / L
                lo = piede[np.argsort(np.hypot(*(piede[:, :2] - m).T))[:2], 2].mean() + Q0 - 1
                vicini = [x['g'] + Q0 for x in self.case if x is not c and x['P'].contains(Point(m + nr * .5))]
                lo = max([lo] + vicini)
                if lo > g - .5:
                    continue
                self.riempi(proietta([[*a, lo], [*b, lo], [*b, g], [*a, g]]), ci * 100 + 1 + i)
                self.muri.append({'casa': ci, 'i': i, 'a': a, 'b': b, 'lo': lo, 'g': g, 'L': L, 'verso': -(nr @ assi(CAMERA[4], CAMERA[5])[2][:2])})

    def riempi(self, q, chi):
        m = Image.new('1', (self.w, self.h))
        ImageDraw.Draw(m).polygon([tuple(a[:2]) for a in q], fill=1)
        ys, xs = np.nonzero(np.asarray(m))
        if not len(ys):
            return
        k = np.linalg.lstsq(np.c_[q[:, 0], q[:, 1], np.ones(len(q))], 1 / q[:, 2], rcond=None)[0]
        z = 1 / (k[0] * xs + k[1] * ys + k[2])
        ok = z < self.z[ys, xs] - .05
        self.z[ys[ok], xs[ok]], self.id[ys[ok], xs[ok]] = z[ok], chi

    def leggi(self, q):
        x, y = np.clip(q[..., 0], 0, self.w - 1).astype(int), np.clip(q[..., 1], 0, self.h - 1).astype(int)
        dentro = (q[..., 0] > 0) & (q[..., 0] < self.w) & (q[..., 1] > 106) & (q[..., 1] < 1120)   # senza le barre di Earth
        return self.im[y, x], np.where(dentro, self.id[y, x], -2)

    def muro(self, m, passo=.04):
        s, t = np.meshgrid(np.linspace(0, 1, max(8, int(m['L'] / passo))), np.linspace(m['g'], m['lo'], max(8, int((m['g'] - m['lo']) / passo))))
        q = proietta(np.stack([m['a'][0] + (m['b'][0] - m['a'][0]) * s, m['a'][1] + (m['b'][1] - m['a'][1]) * s, t], -1).reshape(-1, 3)).reshape(*s.shape, 3)
        col, chi = self.leggi(q)
        return col, chi == m['casa'] * 100 + 1 + m['i']


def chiaro(px, minimo=40):
    """Colore della metà più chiara dei pixel, scaldato un poco (la foto di Earth ha una dominante fredda)."""
    px = px[px[:, 1] <= np.maximum(px[:, 0], px[:, 2]) + 3]                          # via il verde degli alberi davanti
    if len(px) < minimo:
        return None
    l = px.sum(1)
    return np.median(px[l >= np.median(l)], 0) * (1.0, .985, .94)


esa = lambda c: '#' + ''.join(f'{int(max(0, min(250, v))):02x}' for v in c)


def main():
    F = Foto()
    if '--fogli' in sys.argv:
        D = Path(sys.argv[sys.argv.index('--fogli') + 1])
        D.mkdir(parents=True, exist_ok=True)
        for m in F.muri:
            col, v = F.muro(m)
            if m['L'] > 2.2 and m['verso'] > .25 and v.mean() > .45:
                col = col.copy()
                col[~v] *= .55
                i, k = F.case[m['casa']]['id']
                Image.fromarray(col.astype('uint8')).save(D / f"{i}.{k}.{m['i']}.png")
        return
    idx = {c['id']: n for n, c in enumerate(F.case)}
    punto = lambda c: (lambda p: [round(p.x, 1), round(p.y, 1)])(c['P'].representative_point())
    pelle, fronti = {}, []
    for m in F.muri:
        col, v = F.muro(m, .1)
        i, k = F.case[m['casa']]['id']
        if m['verso'] > .15 and (i, k, m['i']) not in {(9, 15, 2), (9, 15, 4)}:
            pelle.setdefault(m['casa'], []).append(col[v])
        chiave, capi = (i, k, m['i']), [round(float(x), 1) for x in (*m['a'], *m['b'])]
        if chiave in APERTURE:
            fronti.append([*capi, APERTURE[chiave]])
        elif chiave not in ILLEGGIBILI and m['L'] > 2.2 and m['verso'] > .4 and v.mean() > .6 and m['a'][0] < 75:   # più lontano le finestre non si distinguono
            fronti.append([*capi, []])
    mancano = set(APERTURE) - {(*F.case[m['casa']]['id'], m['i']) for m in F.muri}
    if mancano:
        raise SystemExit(f'aperture su lati che non ci sono: {sorted(mancano)}')
    tetti, muri = {}, {n: chiaro(np.concatenate(p)) for n, p in pelle.items()}
    for n, c in enumerate(F.case):
        B = c['P'].buffer(-.5)
        if B.is_empty:
            B = c['P']
        e0, n0, e1, n1 = B.bounds
        ee, nn = np.meshgrid(np.arange(e0, e1, .15), np.arange(n0, n1, .15))
        k = [B.contains(Point(x, y)) for x, y in zip(ee.ravel(), nn.ravel())]
        P = np.c_[ee.ravel(), nn.ravel(), np.full(ee.size, c['g'] + Q0)][k]
        if not len(P):
            continue
        col, chi = F.leggi(proietta(P))
        if (chi == n * 100).mean() > .5:
            tetti[n] = chiaro(col[chi == n * 100], 25)
    muri = {n: c for n, c in muri.items() if c is not None and c.mean() > 165}      # più scuri: ombra o alberi davanti
    centro = {n: np.array(F.case[n]['P'].centroid.coords[0]) for n in range(len(F.case))}
    case = []
    for n, c in enumerate(F.case):
        vicino = n if n in muri else min(muri, key=lambda m: np.hypot(*(centro[m] - centro[n])))
        t = tetti.get(n)
        coppi = t is not None and t[0] - t[2] > 42 and t[0] > 140 and c['P'].area > 14
        fisso = next((q for q in QUOTE if q['casa'] == c['id'] and 'tetto' in q), None)      # illeggibile (ponteggi): tinte scritte a mano dalla foto
        case.append([*punto(c), fisso['tetto'], 0, fisso['muro']] if fisso else [*punto(c), esa(t) if t is not None else 0, int(coppi), esa(muri[vicino])])
    quote = [[*punto(F.case[idx[q['casa']]]), q['taglio'], q['quote']] for q in QUOTE]
    agg = [[a['pianta'], a['alto'], '#c9c3b2', '#ece6d2'] for a in AGGIUNTE]
    print(f"{len(case)} case: {len(tetti)} tetti e {len(muri)} muri letti nella foto, {sum(c[3] for c in case)} a coppi; {len(fronti)} lati visti, {sum(len(f[4]) for f in fronti)} aperture contate, {sum(not f[4] for f in fronti)} ciechi")
    if '--scrivi' in sys.argv:
        r = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
        righe = lambda v, k: ',\n'.join(','.join(r(x) for x in v[i:i + k]) for i in range(0, len(v), k))
        USCITA.write_text('{\n"_nota": ' + json.dumps(NOTA, ensure_ascii=False, indent=1) + f',\n"zona": {r(ZONA)},\n"case": [\n{righe(case, 5)}\n],\n"fronti": [\n{righe(fronti, 1)}\n],\n"quote": {r(quote)},\n"aggiunte": {r(agg)}\n}}\n', encoding='utf-8')
        subprocess.run(['node', str(RADICE / 'tools/precarica.mjs')], check=False)


if __name__ == '__main__':
    main()
