"""
Landmark 2: la struttura del Ponte Acquedotto in .glb (arcate su due ordini, impalcato, cornici marcapiano, lesene dei piloni),
al posto di quella procedurale (`World.buildBridge` in src/mondo.js). Parapetti, pilastrini, ventagli delle testate, rocce,
ruderi e sponda ovest restano procedurali (`ponte-sponda`): seguono le vie che arrivano al ponte.

    blender --background --factory-startup --python tools/blender/ponte_acquedotto.py

Fonti: due ordini sovrapposti di arcate, 90 m di lunghezza, 37 m d'altezza, 5,5 m di larghezza (Wikipedia, voce «Gravina in
Puglia», sezione sul ponte viadotto acquedotto). Numero e luci delle arcate non sono documentati: restano quelli del
procedurale (quattro grandi arcate dove l'impalcato è ad almeno 15 m dal suolo, archetti ogni 4,3 m sotto l'impalcato).

Riferimento (lo stesso del procedurale, `m` di buildBridge): x lungo il ponte dalla testata est (0 … L), y quota assoluta del
diorama, z di traverso (0 … larghezza). Il terreno viene da tools/blender/dati/ponte.json (tools/test/profilo-ponte.mjs).

Rispetto al procedurale: la sommità dell'impalcato sta 8 cm sotto la via (niente sfarfallio con la carreggiata disegnata dalle
vie), i piloni scendono a 1,5 m sotto il DTM come prima, archi più rotondi (10 lati le grandi arcate, 6 gli archetti, prima 8 e 5),
fondo che segue il terreno a passo di 2 m; stessi colori (pietra con la variazione per faccia, cornici chiare, lastricato in cima).
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lowpoly as lp  # noqa: E402

# Triangoli della struttura procedurale (tools/test/landmark-viste.mjs --misura): il .glb non può superarli.
MASSIMO = 1442

D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dati', 'ponte.json'), encoding='utf-8'))
L, W = D['L'], D['larghezza']
d0, d1 = D['impalcato']
T = D['terreno']


def deck(x):
    """Quota della via sul ponte (con il sollevamento delle vie), come deckAt."""
    return d0 + (d1 - d0) * x / L


def suolo(x):
    """Terreno sotto l'asse meno 1,5 m (fondazioni), interpolato sul profilo a passo di 1 m, come groundAt."""
    x = min(max(x, 0.0), len(T) - 1.0)
    i = min(int(x), len(T) - 2)
    return T[i] + (T[i + 1] - T[i]) * (x - i) - 1.5


CIMA = 0.08                                     # sommità dell'impalcato sotto la via
STONE, PAVING = lp.palette('stone'), lp.palette('paving')
LIGHT = '#ecdcb2'                               # Details.col.light, come le cornici del procedurale
rnd = random.Random(1781)


def tinta(hex_):
    """Colore lineare con la variazione per faccia del procedurale (0,94 … 1,04)."""
    f = 0.94 + rnd.random() * 0.1
    r, g, b, _ = lp.lineare(hex_)
    return (r * f, g * f, b * f)


# ── sagoma del prospetto: impalcato in alto, fondo sul terreno, grandi arcate ────────────────────────────────────────────
xa = xb = None
for x in range(0, int(L) + 1):
    if deck(x) - suolo(x) > 15:
        xa = x if xa is None else xa
        xb = x
grandi = []
if xa is not None:
    bays, pila = 4, 3.2
    bw = (xb - xa) / bays
    for b in range(bays - 1, -1, -1):
        grandi.append((xa + b * bw + pila / 2, xa + (b + 1) * bw - pila / 2))

fondo = []                                       # da est (x = L) verso ovest (x = 0), come nel procedurale
x, passo = L, 2.0
for o0, o1 in grandi:
    while x > o1:
        fondo.append((x, suolo(x)))
        x -= passo
    r = (o1 - o0) / 2
    cima = min(deck((o0 + o1) / 2) - 11, deck(o0) - 11)
    imposta = cima - r
    fondo += [(o1, suolo(o1)), (o1, imposta)]
    fondo += lp.arco(o0 + r, imposta, r, 0.0, math.pi, 10)[1:-1]
    fondo += [(o0, imposta), (o0, suolo(o0))]
    x = o0 - passo
while x > 0:
    fondo.append((x, suolo(x)))
    x -= passo
fondo.append((0.0, suolo(0.0)))
contorno = [(0.0, deck(0) - CIMA), (L, deck(L) - CIMA)] + [(bx, min(by, deck(bx) - 1.2)) for bx, by in fondo]

# ordine superiore: archetti passanti sotto l'impalcato, dove c'è vuoto sotto
fori = []
hx = 4.0
while hx < L - 4:
    if deck(hx) - suolo(hx) >= 9:
        y0, w = deck(hx) - 7.6, 1.3
        fori.append([(hx - w, y0), (hx + w, y0)] + lp.arco(hx, y0 + 2.6, w, 0.0, math.pi, 6))
    hx += 4.3

M = lp.Modello()
# paramento: facce davanti e dietro e fianchi variano per faccia come nel procedurale
M.lastra_con_fori(contorno, fori, W, lambda k: tinta(STONE))
# la cima dell'impalcato (il fianco in alto, da (0, deck) a (L, deck)) è lastricata come nel procedurale: è la via sul ponte
r_, g_, b_, _ = lp.lineare(PAVING)
for i, (punti, c) in enumerate(M.facce):
    if len(punti) == 4 and len({round(p.z, 4) for p in punti}) == 2:
        xm = sum(p.x for p in punti) / 4
        if min(p.y for p in punti) > deck(xm) - CIMA - 0.3:
            M.facce[i] = (punti, (r_ * 0.975, g_ * 0.975, b_ * 0.975))

# cornici marcapiano sui due prospetti, ferme contro le testate, e lesene dei piloni fra le grandi arcate
pend = math.atan2(d1 - d0, L)
pLen = L - 1.8
for z in (-0.18, W + 0.18):
    for cala in (7.9, 0.75):
        M.box(pLen, 0.38, 0.4, LIGHT, L / 2, deck(L / 2) - cala - 0.19, z, pend)
    for k in range(len(grandi) - 1):
        xp = (grandi[k][0] + grandi[k + 1][1]) / 2
        y0, y1 = suolo(xp) - 1, deck(xp) - 8.1
        if y1 - y0 >= 2:
            M.box(2.2, y1 - y0, 0.5, STONE, xp, y0, z)

lp.esporta(M, 'modelli/ponte-acquedotto.glb', MASSIMO, nome='ponte-acquedotto-modello')
