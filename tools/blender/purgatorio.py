"""
Landmark 3: la Chiesa del Purgatorio (Santa Maria del Suffragio, 1649) in .glb, al posto del gruppo procedurale `purgatorio`
(volume `Buildings.purgatorioVolume` in src/edifici.js, facciata `Details.purgatorio` in src/details/chiese.js e le tre aperture
contate su Earth, riga `landmark: 'purgatorio'` di EARTH_FACCIATE).

    blender --background --factory-startup --python tools/blender/purgatorio.py

Stesso disegno e stesse misure del procedurale (fonti nei commenti dei due metodi: Google Earth 3D zenitale e da sud, CTR della
Regione Puglia, FAI e Wikipedia per il portale), ricostruito coi pezzi di lowpoly.py. Le quote vengono dal diorama: sagoma,
piede, quota del sagrato, parti della pianta, riferimento della facciata, aperture, vie e terreno in tools/blender/dati/
purgatorio.json (tools/test/profilo-purgatorio.mjs). I muri seguono la sagoma OSM come il procedurale: il muro est resta sul
filo della porta laterale e della lesena d'angolo, che stanno nei dettagli (Details.portaPurgatorio).

Rispetto al procedurale:
- niente facce nascoste (muri sotto altri volumi, fondi, retro contro i muri, il tetto piatto sotto la capanna);
- i costoloni della cupola sono facce chiare della cupola stessa, un poco in rilievo (prima 40 scatole: 480 triangoli);
- la cella del campaniletto è aperta: quattro pilastri d'angolo, la campana dentro (prima quattro lastre scure);
- le finestrelle del tiburio e le aperture della facciata sono lastre centinate (prima scatole e pannelli dello shader);
- i pilastri del portale (tre torri sovrapposte) hanno 6 lati invece di 8, gli scheletri tre pezzi invece di cinque.

Si ferma se un vertice sta sulla carreggiata all'altezza di un mezzo (la stessa regola di simula.mjs) o se i triangoli superano
quelli del procedurale.

Riferimento del modello: gli assi del mondo del diorama (x est, y quota assoluta, z sud) con l'origine nel baricentro della
sagoma (la `matrice` del procedurale in Buildings.build).
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lowpoly as lp  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

# Triangoli del procedurale (tools/test/landmark-viste.mjs --misura: volume 1 133, facciata 1 104, aperture 6).
MASSIMO = 2243

D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dati', 'purgatorio.json'), encoding='utf-8'))
CE, CN = D['baricentro']
BASE, G0 = D['piede'], D['g0']

# colori: quelli del procedurale (volume: PALETTE.stone e i colori di purgatorioVolume; portale: Details.col)
STONE, HOLE = D['palette']['stone'], D['palette']['cave']
ROOF, DOME, LIGHTV, IRON = '#9a907e', '#6c7076', '#e4dccb', '#2b2723'
CD = D['colori_dettagli']
LIGHT, DARK, DOOR, BONE = CD['light'], CD['dark'], CD['door'], CD['bone']
CARVED, BRONZO = '#b39364', '#8a6a3a'

# quote del procedurale (purgatorioVolume): fianchi, navata, colmo, transetto, tiburio
yA, yN, RIDGE, yB, yD1 = G0 + 9.1, G0 + 13.2, G0 + 16.2, G0 + 15.6, G0 + 18.3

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


def tidy(poly):
    out = []
    for p in poly:
        if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > 0.05:
            out.append(tuple(p))
    if math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) <= 0.05:
        out.pop()
    return out


def pianta(poly):
    return [(e - CE, -(n - CN)) for e, n in poly]


def faccia_su(poly, y, colore):
    """Faccia orizzontale (pianta [e, n], anche concava) girata verso l'alto."""
    a = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, poly[1:] + poly[:1]))
    p = poly if a > 0 else poly[::-1]                        # antiorario in (e, n) = antiorario visto dall'alto
    M.faccia([mv(e, y, n) for e, n in p], colore)


def faccia_fuori(pts, centro, colore):
    """Faccia (punti del modello) girata lontano dal punto `centro` (del modello)."""
    P = [Vector(p) for p in pts]
    n = Vector()
    for a, b in zip(P, P[1:] + P[:1]):
        n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    m = sum(P, Vector()) / len(P)
    if n.dot(m - Vector(centro)) < 0:
        P = P[::-1]
    M.faccia(P, colore)


# ── 1. VOLUME: fianchi e cappelle, navata, capanna, transetto (Buildings.purgatorioVolume) ────────────────────────────
fianchi, navata, transetto = (tidy(D['parti'][k]) for k in ('fianchi', 'navata', 'transetto'))
M.prisma(pianta(fianchi), BASE, yA, STONE, tetto=False)
faccia_su(fianchi, yA, ROOF)                                      # tetto piatto dei fianchi (sotto la navata non si vede)
M.prisma(pianta(navata), yA, yN, STONE, tetto=False)             # la navata sopra i fianchi: sotto è dentro di loro
# capanna sulla navata (gableOnFootprint: colmo lungo n sull'asse e = 127,35, mezza larghezza 5,55)
e0, e1 = min(p[0] for p in navata), max(p[0] for p in navata)
nS = lambda e: -6.353 + (e - 121.8) * (-6.79 + 6.353) / (132.9 - 121.8)   # filo sud della navata (la facciata)
EC, NN = 127.35, 10.3
lift = lambda e: yN + (RIDGE - yN) * max(0.0, 1 - abs(e - EC) / 5.55)
for a, b in ((e0, EC), (EC, e1)):
    faccia_fuori([mv(a, lift(a), nS(a)), mv(b, lift(b), nS(b)), mv(b, lift(b), NN), mv(a, lift(a), NN)], mv(127.35, 0, 2), ROOF)
faccia_fuori([mv(e0, yN, NN), mv(EC, RIDGE, NN), mv(e1, yN, NN)], mv(127.35, yN, 2), STONE)   # timpano nord, sopra il transetto
faccia_fuori([mv(e0, yN, nS(e0)), mv(EC, RIDGE, nS(EC)), mv(e1, yN, nS(e1))], mv(127.35, yN, 2), STONE)   # timpano sud
M.prisma(pianta(transetto), BASE, yB, STONE, tetto=False)
faccia_su(transetto, yB, ROOF)

# campaniletto all'angolo nord-ovest del transetto, con la cella aperta (pilastri d'angolo) e la campana
TC, TH = (119.6, 12.1), 1.7
y1c, y2c, y3c = G0 + 17.8, G0 + 19.4, G0 + 20.9
sq = lambda h: [(TC[0] - h, TC[1] - h), (TC[0] + h, TC[1] - h), (TC[0] + h, TC[1] + h), (TC[0] - h, TC[1] + h)]
M.prisma(pianta(sq(TH)), yB - 0.3, y1c, STONE, tetto=True)       # fusto (il tetto è il pavimento della cella)
for se in (-1, 1):
    for sn in (-1, 1):
        M.box(1.2, y2c - y1c, 1.2, STONE, TC[0] + se * (TH - 0.6) - CE, y1c, -(TC[1] + sn * (TH - 0.6) - CN), senza=('sotto', 'sopra'))
M.prisma(pianta(sq(TH)), y2c, y3c, STONE, tetto=False, fondo=True)   # dado sopra la cella, col soffitto
M.tornio([(2.45, 0), (0, 1.3)], 4, ROOF, TC[0] - CE, y3c, -(TC[1] - CN), fase=math.pi / 4)   # cuspide a quattro falde
M.tornio([(0.42, 0), (0.32, 0.45), (0.12, 0.7), (0, 0.72)], 6, BRONZO, TC[0] - CE, y1c + 0.55, -(TC[1] - CN))

# ── 2. TIBURIO, CUPOLA A SPICCHI COI COSTOLONI, LANTERNA E CROCE ───────────────────────────────────────────────────────
KE, KN, A = 127.6, 15.9, 4.9
def ottagono(ap):
    r = ap / math.cos(math.pi / 8)
    return [(KE + math.cos(math.pi / 8 + k * math.pi / 4) * r, KN + math.sin(math.pi / 8 + k * math.pi / 4) * r) for k in range(8)]
M.prisma(pianta(ottagono(A)), yB - 0.4, yD1, LIGHTV, tetto=False)
M.prisma(pianta(ottagono(A + 0.3)), yD1, yD1 + 0.4, STONE, tetto=True, fondo=True)   # cornicione (sotto e sopra si vedono)
for k in range(8):                                                # finestrelle centinate sulle facce del tiburio
    a = k * math.pi / 4
    nrm = (math.cos(a), math.sin(a))
    P = (KE + nrm[0] * (A + 0.02), KN + nrm[1] * (A + 0.02))
    F(P, nrm).lastra([(-0.45, 0), (0.45, 0), (0.45, 0.95)] + [(0.45 * math.cos(t), 0.95 + 0.45 * math.sin(t)) for t in (math.pi / 3, 2 * math.pi / 3)] + [(-0.45, 0.95)],
                     0.02, HOLE, 0, yB + 0.6, 0, retro=False)
# cupola: profilo del procedurale (LatheGeometry a 8 lati), i costoloni sono strisce chiare sugli spigoli, 8 cm in rilievo
R = A * 0.98 / math.cos(math.pi / 8)
y0 = yD1 + 0.4
PROF = [(R, 0), (R * 0.97, 1.8), (R * 0.86, 3.7), (R * 0.64, 5.3), (R * 0.34, 6.5), (0.85, 6.9)]
def giro(r, h):
    """Punti dell'anello: per ogni spigolo a_k i due bordi del costolone (in rilievo), poi lo spicchio fino al seguente."""
    d, rr = min(0.14 / r, 0.12), r + 0.08
    out = []
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        for t, q in ((a - d, rr), (a + d, rr)):
            out.append(mv(KE + math.cos(t) * q * math.cos(d), y0 + h, KN + math.sin(t) * q * math.cos(d)))
    return out
anelli = [giro(r, h) for r, h in PROF]
centro_cupola = mv(KE, y0 + 2, KN)
for A_, B_ in zip(anelli, anelli[1:]):
    for j in range(16):
        j1 = (j + 1) % 16
        faccia_fuori([A_[j], A_[j1], B_[j1], B_[j]], centro_cupola, LIGHTV if j % 2 == 0 else DOME)
yL = y0 + 6.9
M.tornio([(0.95, 0), (0.85, 1.9)], 8, LIGHTV, KE - CE, yL, -(KN - CN))
M.tornio([(0.85, 0), (1.1, 0.02), (0, 1.2)], 8, DOME, KE - CE, yL + 1.9, -(KN - CN))
M.box(0.12, 1.2, 0.12, IRON, KE - CE, yL + 3.0, -(KN - CN), senza=('sotto',))
M.box(0.6, 0.11, 0.12, IRON, KE - CE, yL + 3.745, -(KN - CN))

# ── 3. FACCIATA MISTILINEA (purgatorioVolume): ordine superiore, cornici, oculo ────────────────────────────────────────
fN, fT = (-0.0393, -0.9992), (0.9992, -0.0393)
fAt = lambda e: (e, -6.55 + (fT[1] / fT[0]) * (e - 126.8))
cE = 127.1
FF = lambda e: F(fAt(e), fN)
crown = [(-4.95, 0), (4.95, 0), (4.95, 2.1)]
crown += lp.quadratica((4.95, 2.1), (4.95, 3.2), (4.0, 3.2), 3) + [(3.4, 3.2)]
crown += lp.quadratica((3.4, 3.2), (1.7, 3.2), (1.7, 4.1), 3) + [(-1.7, 4.1)]
crown += lp.quadratica((-1.7, 4.1), (-1.7, 3.2), (-3.4, 3.2), 3) + [(-4.0, 3.2)]
crown += lp.quadratica((-4.0, 3.2), (-4.95, 3.2), (-4.95, 2.1), 3)
FF(cE).lastra(crown, 0.8, STONE, 0, yN - 0.05, -0.78)
FF(127.35).box(11.5, 0.38, 0.9, LIGHTV, 0, yN - 0.38, 0.12, senza=('dietro',))   # cornice tra i due ordini
FF(cE).box(3.9, 0.3, 1.0, LIGHTV, 0, yN + 4.1, 0.05)                              # cornicetta in cima
for s in (-1, 1):
    FF(cE + s * 3.7).box(1.3, 0.22, 0.95, LIGHTV, 0, yN + 3.2, 0.05)              # cornicette delle spalle
FF(cE).lastra(lp.cerchio(1.1, 10, math.pi / 10), 0.02, LIGHTV, 0, yN + 1.4, 0.03, retro=False)   # ghiera dell'oculo
FF(cE).lastra(lp.cerchio(0.85, 10, math.pi / 10), 0.02, HOLE, 0, yN + 1.4, 0.06, retro=False)

# ── 4. APERTURE CONTATE SU EARTH: finestrone centinato sopra il portale e due finestre nei fianchi ─────────────────────
SHUT = D['palette']['shutters'][int(D['aperture'][0]['c'] * len(D['palette']['shutters']))]
for w in D['aperture']:
    nrm = (math.sin(w['yaw']), -math.cos(w['yaw']))
    P = (w['e'] - nrm[0] * 0.05, w['n'] - nrm[1] * 0.05)          # sul filo del muro (l'apertura del diorama sta a 5 cm)
    f = F(P, nrm)
    if w['alta']:
        yc = w['y'] + 0.05                                         # come placeWindows: centro del pannello alto
        y0w, hw, hh = yc - 1.2, 0.5, 2.0
        centina = lambda r: [(r * math.cos(t), y0w + hh + r * math.sin(t)) for t in (math.pi / 4, math.pi / 2, 3 * math.pi / 4)]
        f.lastra([(-hw - 0.2, y0w - 0.12), (hw + 0.2, y0w - 0.12), (hw + 0.2, y0w + hh)] + centina(hw + 0.2) + [(-hw - 0.2, y0w + hh)],
                 0.08, LIGHT, 0, 0, 0, retro=False)                # cornice centinata di pietra
        f.lastra([(-hw, y0w), (hw, y0w), (hw, y0w + hh)] + centina(hw) + [(-hw, y0w + hh)], 0.03, SHUT, 0, 0, 0.08, retro=False)
        f.box(1.5, 0.12, 0.28, LIGHT, 0, y0w - 0.24, 0.1, senza=('dietro',))   # davanzale
    else:
        yc, hw, hh = w['y'], 0.475, 0.675
        f.lastra([(-hw - 0.13, yc - hh - 0.14), (hw + 0.13, yc - hh - 0.14), (hw + 0.13, yc + hh + 0.13), (-hw - 0.13, yc + hh + 0.13)], 0.06, LIGHT, retro=False)
        f.lastra([(-hw, yc - hh), (hw, yc - hh), (hw, yc + hh), (-hw, yc + hh)], 0.03, SHUT, 0, 0, 0.06, retro=False)

# ── 5. PORTALE (Details.purgatorio): orsi, pilastri a tre torri, trabeazione, timpano spezzato con gli scheletri, stemma ──
fc = D['facciata']
P = F(tuple(fc['M']), tuple(fc['n']))
y = fc['piazza']
P.lastra([(-1.15, y), (1.15, y), (1.15, y + 4.5), (-1.15, y + 4.5)], 0.06, DOOR, 0, 0, 0.03, retro=False)   # porta
P.box(5.4, 0.18, 1.3, STONE, 0, y - 0.08, 0.6, senza=('dietro', 'sotto'))         # gradino
P.box(2.9, 0.4, 0.3, LIGHT, 0, y + 4.5, 0.12, senza=('dietro',))                   # architrave
for side in (-1, 1):
    x = side * 1.9
    P.box(1.25, 0.95, 1.15, CARVED, x, y, 0.55, senza=('dietro', 'sotto'))        # orso accovacciato: corpo
    P.box(0.66, 0.58, 0.55, CARVED, x, y + 0.55, 1.3, senza=('sotto',))           # testa
    P.box(0.3, 0.24, 0.24, CARVED, x, y + 0.66, 1.66, senza=('dietro', 'sotto'))  # muso
    P.box(0.12, 0.1, 0.06, DARK, x, y + 0.78, 1.79, senza=('dietro',))             # naso
    for ex in (-0.22, 0.22):
        P.box(0.16, 0.16, 0.12, CARVED, x + ex, y + 1.13, 1.2, senza=('sotto',))   # orecchie
    for px in (-0.38, 0.38):
        P.box(0.3, 0.4, 0.34, CARVED, x + px, y, 1.25, senza=('dietro', 'sotto'))  # zampe anteriori
    yy = y + 1
    for r, h in ((0.5, 1.3), (0.43, 1.2), (0.36, 1.1)):                          # tre torri, rigonfie, con la merlatura
        P.tornio([(r, 0), (r * 1.12, h * 0.5), (r * 0.94, h - 0.2), (r * 1.08, h - 0.2), (r * 1.08, h), (0, h)], 6, LIGHT, x, yy, 0.55)
        yy += h
top = y + 1 + 3.6
P.box(5.6, 0.3, 1.0, LIGHT, 0, top, 0.4, senza=('dietro',))                        # trabeazione
P.box(6.0, 0.35, 1.15, LIGHT, 0, top + 0.3, 0.45, senza=('dietro',))
for side in (-1, 1):
    P.box(1.9, 0.32, 0.8, LIGHT, side * 1.9, top + 0.85, 0.4, rz=-side * 0.36, senza=('dietro',))   # falde del timpano spezzato
    # scheletro disteso sulla falda, la testa verso il centro: teschio, costato, gambe
    S = P.con(lp.sposta(side * 1.85, top + 1.12, 0.5) @ lp.rot_z(-side * 0.36))
    S.box(0.3, 0.3, 0.3, BONE, -0.62 * side, 0.02, 0, senza=('sotto',))
    S.box(0.66, 0.22, 0.26, BONE, -0.15 * side, 0.01, 0, senza=('sotto',))
    S.box(0.62, 0.08, 0.16, BONE, 0.45 * side, 0.04, 0, senza=('sotto',))
P.box(1.35, 1.0, 0.16, LIGHT, 0, top + 0.7, 1.05, senza=('dietro',))                # drappo con l'epigrafe
for k in range(3):
    P.lastra([(-0.475, 0), (0.475, 0), (0.475, 0.05), (-0.475, 0.05)], 0.02, DARK, 0, top + 0.95 + k * 0.22, 1.13, retro=False)
shield = [(-0.5, 1.3), (-0.5, 0.35)] + lp.quadratica((-0.5, 0.35), (-0.5, 0), (0, -0.05), 2) + lp.quadratica((0, -0.05), (0.5, 0), (0.5, 0.35), 2) + [(0.5, 1.3)]
P.lastra(shield, 0.2, LIGHT, 0, top + 1.75, 0.75, retro=False)                     # stemma Orsini
for k in (-1, 1):                                                                    # bande oblique dello stemma
    P.con(lp.sposta(k * 0.2, top + 2.55, 0.95) @ lp.rot_z(0.6)).lastra([(-0.08, -0.55), (0.08, -0.55), (0.08, 0.55), (-0.08, 0.55)], 0.02, DARK, retro=False)
P.box(0.7, 0.22, 0.24, LIGHT, 0, top + 3.05, 0.85)                                  # corona

# ── controllo della carreggiata (come simula.mjs: niente vertici tra 0,3 e 3,2 m sopra la via entro la sua mezza larghezza) ─
VIE = D['vie']
male = []
for punti, _ in M.facce:
    for p in punti:
        e, yv, n = p.x + CE, p.y, CN - p.z
        for se, sn, sy, h in VIE:
            if sy + 0.3 < yv < sy + 3.2 and math.hypot(se - e, sn - n) < h:
                male.append((round(e, 2), round(n, 2), round(yv, 2)))
                break
if male:
    sys.exit(f'[purgatorio] {len(male)} vertici sulla carreggiata, per esempio {male[:5]}')
print('[purgatorio] carreggiata libera')

lp.esporta(M, 'modelli/purgatorio.glb', MASSIMO, nome='purgatorio-modello')
