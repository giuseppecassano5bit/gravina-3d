"""
Landmark 2: la Cattedrale di Santa Maria Assunta in .glb, al posto del procedurale (`Buildings.cathedral` in src/edifici.js).

    blender --background --factory-startup --python tools/blender/cattedrale.py

Stesso disegno e stesse misure del procedurale (fonti nel README e nei commenti di `cathedral`: sagoma OSM, Street View
«17 e 20 Piazza Benedetto XIII», foto della piazza, viste 3D di Google Earth del committente per il cappellone), ricostruito con
i pezzi di lowpoly.py. Le quote vengono dal diorama: sagoma, assi, piede, gronda e terreno attorno in tools/blender/dati/
cattedrale.json (tools/test/profilo-cattedrale.mjs).

Rispetto al procedurale:
- niente facce nascoste (il retro dei pezzi contro i muri, i fondi sotto terra, i tetti sotto altri pezzi): metà dei triangoli
  del basamento a punta di diamante, delle colonnine della scalinata e dei rosoni;
- la cella del campanile è aperta: quattro arcate passanti con la balaustra e la campana dentro (prima un arco scuro dipinto);
- la cupola a cipolla a 12 spicchi (prima 8), i rosoni con ghiera e anello come lastre e non come tori.

Riferimento del modello: gli assi del mondo del diorama (x est, y quota assoluta, z sud) con l'origine nel baricentro della
sagoma (la `matrice` del procedurale in Buildings.build).
"""
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lowpoly as lp  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

# Triangoli del procedurale (tools/test/landmark-viste.mjs --misura): il .glb non può superarli.
MASSIMO = 8910

D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dati', 'cattedrale.json'), encoding='utf-8'))
CE, CN = D['baricentro']
G, BASE = D['gronda'], D['piede']
TER = D['terreno']


def H(e, n):
    """Quota del terreno (bilineare sulla griglia di 0,5 m esportata dal diorama)."""
    R, p = TER['righe'], TER['passo']
    x = min(max((e - TER['e0']) / p, 0), len(R[0]) - 1.001)
    y = min(max((n - TER['n0']) / p, 0), len(R) - 1.001)
    i, j = int(x), int(y)
    fx, fy = x - i, y - j
    a = R[j][i] + (R[j][i + 1] - R[j][i]) * fx
    b = R[j + 1][i] + (R[j + 1][i + 1] - R[j + 1][i]) * fx
    return a + (b - a) * fy


def tegole():
    testo = open(os.path.join(lp.RADICE, 'src', 'config.js'), encoding='utf-8').read()
    return re.search(r"roofTiles:\s*\['(#[0-9a-fA-F]{6})'", testo).group(1)


STONE, DARK, HOLE, TILES = lp.palette('stone'), lp.palette('stoneDark'), lp.palette('cave'), tegole()
LIGHT, DOOR, DOME, IRON = '#ecdcb2', '#4a2e1c', '#cdb58a', '#2b2723'
MARMO, VETRO, BRONZO = '#f2efe6', '#56687a', '#8a6a3a'

M = lp.Modello()


def mv(e, y, n):
    """Punto del mondo (e, quota, n) nel riferimento del modello."""
    return (e - CE, y, -(n - CN))


def cornice(P, nrm):
    """Come wallFrame: x lungo il muro, y quota assoluta, z verso l'esterno; P = [e, n] sul filo, nrm = normale [e, n]."""
    t = (-nrm[1], nrm[0])
    return Matrix(((t[0], 0, nrm[0], P[0] - CE), (0, 1, 0, 0), (-t[1], 0, -nrm[1], -(P[1] - CN)), (0, 0, 0, 1)))


def F(P, nrm):
    return M.con(cornice(P, nrm))


# ── geometria della sagoma, come in cathedral() ────────────────────────────────────────────────────────────────────────
outer = [tuple(p) for p in D['sagoma']]
c = D['c']
u = D['u'] if D['u'][0] >= 0 else [-D['u'][0], -D['u'][1]]
v = [-u[1], u[0]]
A_ = lambda p: (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]
B_ = lambda p: (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1]
at = lambda a, b: (c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b)
south, north, westward, east = (-v[0], -v[1]), (v[0], v[1]), (-u[0], -u[1]), (u[0], u[1])
yaw = math.atan2(u[1], u[0])


def section(poly, a):
    lo, hi = math.inf, -math.inf
    for i in range(len(poly)):
        p, q = poly[i], poly[(i + 1) % len(poly)]
        ap, aq = A_(p), A_(q)
        if ap == aq or (ap - a) * (aq - a) > 0:
            continue
        b = B_(p) + (B_(q) - B_(p)) * (a - ap) / (aq - ap)
        lo, hi = min(lo, b), max(hi, b)
    return (lo, hi) if lo < hi else None


def clip(pts, f):
    out = []
    for i in range(len(pts)):
        p, q = pts[i], pts[(i + 1) % len(pts)]
        fp, fq = f(p), f(q)
        if fp >= 0:
            out.append(p)
        if (fp >= 0) != (fq >= 0):
            t = fp / (fp - fq)
            out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out


def tidy(poly):
    return [p for i, p in enumerate(poly) if math.hypot(poly[(i + 1) % len(poly)][0] - p[0], poly[(i + 1) % len(poly)][1] - p[1]) > 0.05]


def area(poly):
    return sum((poly[j][0] - poly[i][0]) * (poly[j][1] + poly[i][1]) for i, j in zip(range(len(poly)), [len(poly) - 1] + list(range(len(poly) - 1)))) / 2


median = lambda xs: sorted(xs)[len(xs) // 2]

aMin, aMax = min(map(A_, outer)), max(map(A_, outer))
secs = []
a = aMin + 1
while a < aMax - 1:
    s = section(outer, a)
    if s:
        secs.append(s)
    a += 1
northWall = sorted(s[1] for s in secs)[int(len(secs) * 0.6)]
cut = northWall + 0.5
body = tidy(clip(outer, lambda p: cut - B_(p)))
chapel = tidy(clip(outer, lambda p: B_(p) - cut))
if len(chapel) < 3 or abs(area(chapel)) < 20:
    chapel = None
bS, bN = median([s[0] for s in secs]), median([min(s[1], cut) for s in secs])
bc, hw = (bS + bN) / 2, (bN - bS) / 2
nw = hw * 0.42
westPts = [A_(p) for p in body if A_(p) < aMin + 2.5]
aW, aE = sum(westPts) / len(westPts), aMax


def pianta(poly):
    return [(e - CE, -(n - CN)) for e, n in poly]


def cbox(w, h, d, a, b, y, colore, senza=('sotto',)):
    """Parallelepipedo allineato alla chiesa (w lungo l'asse, d di traverso), base alla quota y."""
    F(at(a, b), south).box(w, h, d, colore, 0, y, 0, senza=senza)


def tri_su(pts, colore):
    """Triangolo (punti del mondo già nel modello) girato verso l'alto."""
    a, b, c_ = (Vector(p) for p in pts)
    if (b - a).cross(c_ - a).y < 0:
        b, c_ = c_, b
    M.faccia([a, b, c_], colore)


def quad_fuori(pts, centro, colore):
    """Quadrilatero verticale girato lontano da `centro` (nel piano orizzontale)."""
    P = [Vector(p) for p in pts]
    n = (P[1] - P[0]).cross(P[2] - P[0])
    m = sum(P, Vector()) / 4
    if n.x * (m.x - centro[0]) + n.z * (m.z - centro[2]) < 0:
        P = P[::-1]
    M.faccia(P, colore)


# 1. navate laterali sulla sagoma, con le falde che scendono dalla navata centrale (gableOnFootprint)
M.prisma(pianta(body), BASE, G + 11, STONE, tetto=False)
from mathutils.geometry import tessellate_polygon  # noqa: E402
rc, y0r, rise = at(0, bc), G + 11, 2
across = lambda p: (p[0] - rc[0]) * v[0] + (p[1] - rc[1]) * v[1]
lift = lambda p: y0r + rise * max(0, 1 - abs(across(p)) / hw)
for side in (1, -1):
    half = clip(body, lambda p: side * across(p))
    if len(half) < 3:
        continue
    for t in tessellate_polygon([[Vector((e, n, 0)) for e, n in half]]):
        tri_su([mv(half[i][0], lift(half[i]), half[i][1]) for i in t], TILES)
    hc = mv(sum(p[0] for p in half) / len(half), 0, sum(p[1] for p in half) / len(half))
    for i in range(len(half)):
        P, Q = half[i], half[(i + 1) % len(half)]
        if abs(across(P)) < 0.02 and abs(across(Q)) < 0.02:
            continue
        hp, hq = lift(P), lift(Q)
        if hp - y0r < 0.05 and hq - y0r < 0.05:
            continue
        quad_fuori([mv(P[0], y0r, P[1]), mv(Q[0], y0r, Q[1]), mv(Q[0], hq, Q[1]), mv(P[0], hp, P[1])], hc, STONE)

# navata centrale rialzata con le finestre alte e il tetto a capanna (gable)
nave0, nave1 = aW + 0.6, aE - 0.3
am = (nave0 + nave1) / 2
cbox(nave1 - nave0, 8, nw * 2, am, bc, G + 11, STONE)
hl = (nave1 - nave0) / 2
def Pg(a, b, y):
    e, n = at(am + a, bc + b)
    return mv(e, y, n)



gA, gB, gC, gD = Pg(-hl, -nw, G + 19), Pg(hl, -nw, G + 19), Pg(hl, nw, G + 19), Pg(-hl, nw, G + 19)
gR0, gR1 = Pg(-hl, 0, G + 22.4), Pg(hl, 0, G + 22.4)
cg = Vector(Pg(0, 0, G + 20))
for f_, col in (([gA, gB, gR1, gR0], TILES), ([gC, gD, gR0, gR1], TILES), ([gA, gR0, gD], STONE), ([gB, gC, gR1], STONE)):
    P = [Vector(p) for p in f_]
    n = (P[1] - P[0]).cross(P[2] - P[0])
    if n.dot(sum(P, Vector()) / len(P) - cg) < 0:
        P = P[::-1]
    M.faccia(P, col)
a = nave0 + 5
while a < nave1 - 3:
    for s in (-1, 1):
        F(at(a, bc + s * (nw + 0.02)), (s * v[0], s * v[1])).box(1, 1.7, 0.12, HOLE, 0, G + 14.6, 0, senza=('dietro', 'sotto', 'sopra'))
    a += 5.2


def rosone(f, x, y, r, raggi, z=0.0):
    """Rosone: fondo scuro, ghiera e anello interno (lastre ad anello), raggi e disco centrale."""
    f.con(lp.sposta(x, y, z + 0.1)).faccia([Vector((px, py, 0)) for px, py in lp.cerchio(r, 20)], HOLE)
    t = max(0.16, r * 0.12)
    f.con(lp.sposta(x, y, z + 0.14 - t)).lastra_con_fori(lp.cerchio(r + 0.12 + t, 20), [lp.cerchio(r + 0.12 - t, 20)], 2 * t, LIGHT, retro=False)
    f.con(lp.sposta(x, y, z + 0.05)).lastra_con_fori(lp.cerchio(r * 0.52 + 0.07, 16), [lp.cerchio(r * 0.52 - 0.07, 16)], 0.14, LIGHT, retro=False)
    for k in range(raggi // 2):
        f.con(lp.sposta(x, y, z + 0.12) @ lp.rot_z(k * 2 * math.pi / raggi)).box(0.12, r * 2, 0.12, LIGHT, 0, -r, 0, senza=('dietro',))
    f.lastra(lp.cerchio(r * 0.24, 10), 0.24, LIGHT, x, y, z + 0.02, retro=False)


# 2. facciata ovest: lastra col profilo delle navate, cornici, lesene, tre portali, rosone, oculi e croce
sw = section(body, aW + 0.8) or (bS, bN)
fw = F(at(aW - 0.6, bc), westward)
fy = H(*at(aW - 3, bc))
xN, xS, xn = bc - sw[1] - 0.3, bc - sw[0] + 0.3, nw + 0.5
yS, yM, yN, yA = G + 12, G + 13.2, G + 19.6, G + 23.4
profilo = [(xN, BASE), (xS, BASE), (xS, yS), (xn, yM), (xn, yN), (0, yA), (-xn, yN), (-xn, yM), (xN, yS)]
fw.lastra(profilo, 1.2, STONE, 0, 0, -1.2)


def ledge(x0, y0, x1, y1):
    fw.box(math.hypot(x1 - x0, y1 - y0) + 0.35, 0.42, 0.7, LIGHT, (x0 + x1) / 2, (y0 + y1) / 2 - 0.21, 0.1, math.atan2(y1 - y0, x1 - x0), senza=('dietro',))


ledge(xS, yS, xn, yM)
ledge(xN, yS, -xn, yM)
ledge(xn, yN, 0, yA)
ledge(-xn, yN, 0, yA)
fw.box(xn * 2 + 0.4, 0.36, 0.6, LIGHT, 0, yN - 0.5, 0.05, senza=('dietro',))
for s in (-1, 1):
    fw.box(1, yN - 0.5 - BASE, 0.6, LIGHT, s * nw, BASE, 0.05, senza=('dietro', 'sotto'))
fw.box(3.1, 5.4, 0.12, DOOR, 0, fy, 0.04, senza=('dietro', 'sotto'))
for s in (-1, 1):
    fw.box(0.6, 6, 0.5, LIGHT, s * 1.85, fy, 0.1, senza=('dietro', 'sotto'))
fw.box(4.4, 0.7, 0.55, LIGHT, 0, fy + 6, 0.12, senza=('dietro',))
fw.box(4.6, 0.18, 1.2, DARK, 0, fy - 0.1, 0.5, senza=('dietro', 'sotto'))
rosone(fw, 0, G + 15.6, 2.3, 24)
for s in (-1, 1):
    x = s * (xn + ((xS if s > 0 else -xN) - xn) / 2)
    fw.box(1.8, 3.4, 0.12, DOOR, x, fy, 0.04, senza=('dietro', 'sotto'))
    for k in (-1, 1):
        fw.box(0.38, 3.8, 0.34, LIGHT, x + k * 1.12, fy, 0.08, senza=('dietro', 'sotto'))
    fw.box(2.7, 0.35, 0.38, LIGHT, x, fy + 3.8, 0.1, senza=('dietro',))
    lun = lp.arco(0, 0, 1.2, 0, math.pi, 6) + lp.arco(0, 0, 0.95, math.pi, 0, 6)
    fw.lastra(lun, 0.3, LIGHT, x, fy + 4.15, 0, retro=False)
    fw.con(lp.sposta(x, fy + 4.15, 0.02)).faccia([Vector((px, py, 0)) for px, py in lp.arco(0, 0, 0.95, 0, math.pi, 8)], HOLE)
    fw.con(lp.sposta(x, G + 8.6, -0.01)).lastra_con_fori(lp.cerchio(0.9, 14), [lp.cerchio(0.6, 14)], 0.3, LIGHT, retro=False)
    fw.con(lp.sposta(x, G + 8.6, 0.08)).faccia([Vector((px, py, 0)) for px, py in lp.cerchio(0.74, 14)], HOLE)
fw.box(0.25, 1.8, 0.25, LIGHT, 0, yA - 0.1, 0)
fw.box(1, 0.25, 0.25, LIGHT, 0, yA + 1.05, 0)

# 3. campanile a filo del fianco sud, in fondo a est: quattro ordini, la cella aperta, tamburo, cipolla e croce
T = 6.6
aT = aE - T / 2 - 0.6
sT = min((section(body, aT + d) or (bS,))[0] for d in (-T / 2, 0, T / 2))
bT = sT - 0.4 + T / 2
te, tn = at(aT, bT)
tg = H(te, tn - 4) - 1
torre = F((te, tn), south)
ordini = [(T, tg, G + 12.5), (T - 0.4, G + 13, G + 19), (T - 0.8, G + 19.5, G + 25), (T - 1.2, G + 25.5, G + 30.5)]
for k, (w, y0, y1) in enumerate(ordini):
    if k < 3:
        torre.box(w, y1 - y0, w, STONE, 0, y0, 0, senza=('sotto',))
    torre.box(w + 0.45, 0.5, w + 0.45, LIGHT, 0, y1, 0)                           # cornice tra un ordine e l'altro
    for nx, nn in (south, north, east, westward):
        f = F((te + nx * w / 2, tn + nn * w / 2), (nx, nn))
        if k == 0:
            f.box(0.5, 2.2, 0.1, HOLE, 0, G + 6, 0.02, senza=('dietro',))         # feritoia (XII secolo)
        if k in (1, 2):                                                         # bifore cieche
            for x in (-0.7, 0.7):
                f.box(0.8, 2.4, 0.1, HOLE, x, y0 + 1.8, 0.02, senza=('dietro',))
            f.box(2.3, 0.3, 0.2, LIGHT, 0, y0 + 4.2, 0.06, senza=('dietro',))
        if k == 3:                                                              # cella: arcata passante con la balaustra
            arco_ = [(-1.3, y0 + 0.9), (1.3, y0 + 0.9)] + lp.arco(0, y0 + 3.3, 1.3, 0, math.pi, 7)[:-1] + [(-1.3, y0 + 3.3)]
            f.con(lp.sposta(0, 0, -0.6)).lastra_con_fori([(-w / 2, y0), (w / 2, y0), (w / 2, y1), (-w / 2, y1)], [arco_], 0.6, STONE)
            f.box(3.4, 0.25, 0.5, LIGHT, 0, y0 + 0.65, 0.2, senza=('dietro',))   # davanzale della balaustra
            for x in (-0.9, -0.3, 0.3, 0.9):
                f.box(0.14, 0.7, 0.14, LIGHT, x, y0 + 0.9, -0.3, senza=('sotto', 'sopra'))
            f.box(2.6, 0.12, 0.3, LIGHT, 0, y0 + 1.6, -0.3)
w3, y03, y13 = ordini[3]
torre.box(w3 - 1.1, 0.2, w3 - 1.1, DARK, 0, y03, 0, senza=('sotto',))                # pavimento della cella
torre.box(w3 - 1.1, 0.2, w3 - 1.1, DARK, 0, y13 - 0.2, 0, senza=('sopra',))           # soffitto
M.tornio([(0.62, 0), (0.5, 0.25), (0.42, 0.75), (0.26, 1.0), (0, 1.08)], 8, BRONZO, *mv(te, y03 + 2.0, tn))  # campana
M.box(0.12, 1.2, 0.12, IRON, *mv(te, y03 + 3.0, tn))                             # il ceppo
dr = mv(te, G + 31, tn)
M.tornio([(2.35, 0), (2.2, 1), (0, 1)], 8, STONE, *dr)
M.tornio([(2.1, 0), (2.6, 0.5), (2.75, 1.2), (2.5, 2), (1.9, 2.8), (1.1, 3.5), (0.45, 4.1), (0.16, 4.6), (0, 4.8)], 12, DOME, *mv(te, G + 32, tn))
torre.box(0.16, 1.7, 0.16, IRON, 0, G + 36.65, 0)
torre.box(0.16, 0.14, 0.9, IRON, 0, G + 37.83, 0)

# 4. fianco sud verso la piazza (foto raddrizzata, SV «17 Piazza Benedetto XIII»)
aP = aW + (aE - aW) * 0.47


def su(x):
    a = aP + x
    s = section(body, a)
    return (F(at(a, s[0]), south), H(*at(a, s[0] - 2))) if s else None


def grata(x, y, w, h):
    f = su(x)
    if not f:
        return
    f, g = f
    f.box(w + 0.3, h + 0.3, 0.12, LIGHT, 0, g + y - 0.15, 0.03, senza=('dietro',))
    f.box(w, h, 0.06, HOLE, 0, g + y, 0.12, senza=('dietro',))
    f.box(0.06, h, 0.04, IRON, 0, g + y, 0.16, senza=('dietro',))
    f.box(w, 0.06, 0.04, IRON, 0, g + y + h / 2, 0.16, senza=('dietro',))


def monofora(x, y, h, aperta):
    f = su(x)
    if not f:
        return
    f, g = f
    f.box(1, h, 0.1, DARK, 0, g + y, 0.03, senza=('dietro', 'sopra'))
    f.lastra(lp.arco(0, 0, 0.5, 0, math.pi, 5), 0.1, DARK, 0, g + y + h, -0.02, retro=False)
    if aperta:
        f.box(0.26, h - 0.9, 0.08, HOLE, 0.15, g + y + 0.4, 0.08, senza=('dietro',))


for x, y, h in ((2.05, 8.2, 3.2), (4.75, 8.3, 3.2), (7.9, 8.4, 3.3)):
    monofora(x, y, h, True)
monofora(13.1, 8.7, 3.2, False)
for x in (-9.65, -6.65, -3.85):
    monofora(x, 8.3, 3.2, True)
for x in (11, 15.3):
    grata(x, 4.7, 0.7, 1.1)
for x in (17.9, 20.65):
    grata(x, 4.65, 0.85, 0.7)
grata(7.35, 0.15, 0.7, 0.5)
grata(-10.5, 0.15, 0.7, 0.5)
monofora(18.45, 6.9, 1.7, False)
fa = su(18.45)
if fa:
    fa[0].box(0.75, 1.7, 0.08, VETRO, 0, fa[1] + 6.9, 0.1, senza=('dietro',))
for x, w in ((0.4, 0.8), (3.3, 0.8), (6.2, 0.8), (9.8, 0.8), (16.6, 1.2), (-5.9, 0.8), (-9, 0.8)):   # lesene col capitello e la testina
    f = su(x)
    if not f:
        continue
    f, g = f
    f.box(w, 10.6, 0.3, LIGHT, 0, g + 2.7, 0.1, senza=('dietro',))
    f.box(w + 0.3, 0.45, 0.5, LIGHT, 0, g + 13.1, 0.18, senza=('dietro',))
    f.tornio([(0, -0.22), (0.22, 0), (0, 0.22)], 5, DARK, 0, g + 13.8, 0.25)
x = -11.5
while x < 16.9:                                                                 # basamento a punta di diamante e marcapiano
    f = su(x)
    if f:
        f, g = f
        f.box(0.8, 1.2, 0.18, DARK, 0, g, 0.06, senza=('dietro', 'sotto'))
        for y in (1.2, 1.65):                                                   # bugna: piramide schiacciata, senza la base
            cx, cy, h2 = (0.2 if y > 1.4 else -0.2), g + y + 0.22, 0.13
            q = [(cx - 0.354, cy - 0.219), (cx + 0.354, cy - 0.219), (cx + 0.354, cy + 0.219), (cx - 0.354, cy + 0.219)]
            apice = Vector((cx, cy, 0.2 + h2))
            for (ax, ay), (bx, by) in zip(q, q[1:] + q[:1]):
                f.faccia([Vector((ax, ay, 0.2 - h2)), Vector((bx, by, 0.2 - h2)), apice], LIGHT)
        f.box(0.82, 0.22, 0.45, LIGHT, 0, g + 2.85, 0.14, senza=('dietro',))
    x += 0.8

fp = su(-1.15)
if fp:                                                                          # portale dorico con la scalinata
    f, g0 = fp
    py = g0 + 1.8
    f.box(4.6, 2.4, 1.5, DARK, 0, g0 - 0.6, 0.75, senza=('dietro', 'sotto'))
    f.box(4.6, 0.12, 1.5, LIGHT, 0, py - 0.12, 0.75, senza=('dietro', 'sotto'))
    for i in range(10):
        h = 1.8 * (1 - (i + 1) / 11)
        z = 1.5 + 0.38 * i
        w = 4.5 + 0.13 * i
        f.box(w, h + 0.6, 0.4, LIGHT if i % 2 else STONE, 0, g0 - 0.6, z + 0.19, senza=('sotto', 'dietro'))
        for sd in (-1, 1):
            f.tornio([(0.11, -0.36), (0.07, 0.36)], 4, LIGHT, sd * (w / 2 + 0.05), g0 + h + 0.42, z + 0.19)
    for sd in (-1, 1):
        da, al = Vector((sd * 2.3, py + 0.9, 1.5)), Vector((sd * 2.92, g0 + 1.08, 5.1))
        vv = al - da
        mm = (da + al) / 2
        rot = Vector((0, 0, 1)).rotation_difference(vv.normalized()).to_matrix().to_4x4()
        for dy, hh, wd in ((0, 0.18, 0.34), (-0.86, 0.14, 0.38)):              # corrimano e cordolo inclinati
            f.con(lp.sposta(mm.x, mm.y + dy, mm.z) @ rot).box(wd, hh, vv.length, LIGHT, 0, -hh / 2, 0)
        f.box(0.5, 1.6, 0.5, LIGHT, sd * 2.95, g0 - 0.25, 5.2, senza=('sotto',))
        f.box(0.64, 0.16, 0.64, LIGHT, sd * 2.95, g0 + 1.35, 5.2)
        f.box(0.3, 1.05, 0.34, LIGHT, sd * 2.3, py, 1.45, senza=('sotto',))
        for y in (0, 0.9):
            f.box(0.26, 0.15, 1.4, LIGHT, sd * 2.3, py + y, 0.7, senza=('dietro',))
        z = 0.25
        while z < 1.3:
            for r in (-1, 1):
                f.con(lp.sposta(sd * 2.3, py + 0.52, z) @ lp.rot_x(r * 0.55)).box(0.1, 0.92, 0.07, LIGHT, 0, -0.46, 0)
            z += 0.33
    f.box(0.12, 0.9, 0.08, LIGHT, -0.3, g0 + 6.9, 0.55)                          # la croce del Cristo
    f.box(0.5, 0.12, 0.08, LIGHT, -0.3, g0 + 7.5, 0.55)
    f.box(0.9, 0.55, 0.08, MARMO, 3.1, g0 + 5.3, 0.05, senza=('dietro',))       # la lapide
    f.box(1.4, 3, 0.12, DOOR, 0, py, 0.04, senza=('dietro', 'sotto'))
    for s in (-1, 1):
        f.tornio([(0.2, -1.5), (0.18, 1.5)], 8, LIGHT, s * 1.05, py + 1.5, 0.35)
        f.box(0.5, 0.25, 0.5, LIGHT, s * 1.05, py + 3, 0.35)
    f.box(3, 0.5, 0.6, LIGHT, 0, py + 3.25, 0.25, senza=('dietro',))             # architrave
    f.lastra([(-1.75, 0), (1.75, 0), (0, 0.85)], 0.55, LIGHT, 0, py + 3.75, -0.02, retro=False)
    for x, y in ((-1.2, 4.6), (0, 5.2), (1.2, 4.6)):                            # le tre statue
        f.box(0.6, 0.35, 0.5, LIGHT, x, g0 + y + 1.4, 0.3, senza=('sotto',))
        f.tornio([(0.3, -0.6), (0.18, 0.6)], 6, LIGHT, x, g0 + y + 2.35, 0.3)
        f.tornio([(0, -0.2), (0.2, 0), (0, 0.2)], 5, LIGHT, x, g0 + y + 3.15, 0.3)
fr = su(19.4)
if fr:                                                                          # la campata alta col rosone
    fr[0].box(5, 4, 0.4, STONE, 0, fr[1] + 12.6, -0.2, senza=('dietro',))
    fr[0].box(5.2, 0.25, 0.6, LIGHT, 0, fr[1] + 16.6, -0.1)
    rosone(fr[0], -1.4, fr[1] + 14.3, 1.6, 16)
F((te + south[0] * T / 2, tn + south[1] * T / 2), south).box(1.5, 2, 0.1, MARMO, -0.2, H(te, tn - 5) + 4, 0.03, senza=('dietro',))

# 5. lesene lungo gli altri tratti dei fianchi
a = aW + 4
while a < aE - 3:
    s = section(body, a)
    if s:
        if a < aP - 4.5:
            F(at(a, s[0] - 0.05), south).box(0.9, G + 11.2 - BASE, 0.5, DARK, 0, BASE, 0, senza=('dietro', 'sotto'))
        if s[1] < cut - 0.3:
            F(at(a, s[1] + 0.05), north).box(0.9, G + 11.2 - BASE, 0.5, DARK, 0, BASE, 0, senza=('dietro', 'sotto'))
    a += 5.5

# 6. cappellone del Santissimo sulla sporgenza a nord: ottagono fino al dirupo, tamburo, cupola a otto spicchi coi costoloni
cap = D['cappellone']
if chapel and cap:
    ce2, cn2 = cap['c']
    A2, low = cap['A'], cap['piede']

    def oct_(ap):
        return [(ce2 + math.cos(yaw + math.pi / 8 + k * math.pi / 4) * ap / math.cos(math.pi / 8),
                 cn2 + math.sin(yaw + math.pi / 8 + k * math.pi / 4) * ap / math.cos(math.pi / 8)) for k in range(8)]

    yC, yD0, yD1 = G + 12.4, G + 13.1, G + 16.9
    piede = min(BASE, low)
    M.prisma(pianta(oct_(A2)), piede, yC, LIGHT, tetto=False)
    M.prisma(pianta(oct_(A2 + 0.25)), piede, G + 0.2, STONE)                    # zoccolo di roccia squadrata
    if low < G - 4:
        M.prisma(pianta(oct_(A2 + 1.8)), low, G - 3.3, STONE)                   # lo sperone di conci
    M.prisma(pianta(oct_(A2 + 0.4)), yC, yC + 0.55, STONE)                      # cornicione
    M.prisma(pianta(oct_(A2 * 0.78)), yD0 - 0.1, yD1, LIGHT, tetto=False)       # tamburo
    M.prisma(pianta(oct_(A2 * 0.78 + 0.25)), yD1, yD1 + 0.35, STONE)
    for k in range(8):
        nx, nn = math.cos(yaw + k * math.pi / 4), math.sin(yaw + k * math.pi / 4)
        f = F((ce2 + nx * A2, cn2 + nn * A2), (nx, nn))
        f.box(A2 * 0.83 + 0.1, 0.24, 0.3, STONE, 0, G + 5.6, 0.05, senza=('dietro',))   # marcapiano
        if nx * v[0] + nn * v[1] > -0.4:                                        # le facce verso la navata restano cieche
            f.lastra([(-0.55, 0), (0.55, 0)] + lp.arco(0, 1.7, 0.55, 0, math.pi, 5)[:-1] + [(-0.55, 1.7)], 0.08, HOLE, 0, G + 8.2, 0, retro=False)
            f.box(0.7, 1.1, 0.08, HOLE, 0, G + 2.4, 0.02, senza=('dietro',))
            if low < G - 4:
                f.box(0.5, 1, 0.08, HOLE, 0, low + (G - low) * 0.45, 0.02, senza=('dietro',))
        F((ce2 + nx * A2 * 0.78, cn2 + nn * A2 * 0.78), (nx, nn)).box(0.55, 1.3, 0.08, HOLE, 0, yD0 + 1.2, 0.02, senza=('dietro',))
    R = A2 * 0.78 / math.cos(math.pi / 8)
    prof = [(0, 0), (R * 0.98, 0), (R * 0.95, 0.9), (R * 0.82, 1.9), (R * 0.6, 2.85), (R * 0.32, 3.45), (0.55, 3.7), (0, 3.72)]
    M.tornio(prof[1:], 8, DOME, *mv(ce2, yD1 + 0.35, cn2), fase=yaw + math.pi / 8 + math.pi / 2)
    for k in range(8):
        a = yaw + math.pi / 8 + k * math.pi / 4
        for j in range(1, len(prof) - 2):
            (r0, q0), (r1, q1) = prof[j], prof[j + 1]
            ln = math.hypot(r1 - r0, q1 - q0)
            m = (lp.sposta(*mv(ce2, 0, cn2)) @ lp.rot_y(a) @ lp.sposta((r0 + r1) / 2 + 0.05, yD1 + 0.35 + (q0 + q1) / 2, 0)
                 @ lp.rot_z(-math.atan2(r1 - r0, q1 - q0)))
            M.con(m).box(0.22, ln + 0.1, 0.22, LIGHT, 0, -(ln + 0.1) / 2, 0)
    M.tornio([(0.68, -0.65), (0.62, 0.65)], 8, LIGHT, *mv(ce2, yD1 + 4.6, cn2))           # lanterna
    M.tornio([(0, -0.45), (0.8, -0.45), (0, 0.45)], 8, DOME, *mv(ce2, yD1 + 5.7, cn2))
    F((ce2, cn2), south).box(0.12, 1.3, 0.12, IRON, 0, yD1 + 6.05, 0)
    F((ce2, cn2), south).box(0.6, 0.11, 0.12, IRON, 0, yD1 + 6.895, 0)

lp.esporta(M, 'modelli/cattedrale.glb', MASSIMO, nome='cattedrale-modello')
