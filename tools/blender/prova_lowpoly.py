"""
Prova dei pezzi di lowpoly.py (landmark-2): ogni faccia dei pezzi chiusi guarda fuori, le volte guardano il vuoto.

    blender --background --factory-startup --python tools/blender/prova_lowpoly.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lowpoly as lp  # noqa: E402
from mathutils import Vector  # noqa: E402


def normale(f):
    n = Vector()
    for a, b in zip(f, f[1:] + f[:1]):
        n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    return n


def fuori(M, interno, nome):
    """Tutte le facce guardano lontano dal punto `interno` (pezzi stellati attorno a quel punto)."""
    for f, _ in M.facce:
        c = sum(f, Vector()) / len(f)
        if normale(f).dot(c - Vector(interno)) <= 0:
            sys.exit(f'[prova] {nome}: faccia girata verso dentro in {tuple(round(v, 2) for v in c)}')
    print(f'[prova] {nome}: {len(M.facce)} facce, tutte verso fuori')


# prisma a L (concavo) per due versi del contorno
for verso in (1, -1):
    M = lp.Modello()
    L = [(0, 0), (4, 0), (4, 1), (1, 1), (1, 3), (0, 3)][::verso]
    M.prisma(L, 0, 2, '#ffffff', fondo=True)
    for f, _ in M.facce:                                     # nel prisma concavo il test del centro non vale: si guarda l'asse
        n, c = normale(f), sum(f, Vector()) / len(f)
        if abs(n.y) > 0.5:
            assert (n.y > 0) == (c.y > 1), 'tetto o fondo girato'
        else:                                                # muro: un passo lungo la normale esce dalla L
            q = c + n.normalized() * 0.05
            dentro = (0 < q.x < 4 and 0 < q.z < 1) or (0 < q.x < 1 and 0 < q.z < 3)
            assert not dentro, 'muro girato verso dentro'
    print(f'[prova] prisma a L ({verso}): tetto in su, fondo in giù')

# lastra con un arco (contorno concavo), nei due versi
for verso in (1, -1):
    M = lp.Modello()
    c = [(-2, 0), (-1, 0)] + lp.arco(0, 0, 1, math.pi, 0, 6)[1:-1] + [(1, 0), (2, 0), (2, 3), (-2, 3)]
    M.lastra(c[::verso], 0.5, '#ffffff')
    davanti = [f for f, _ in M.facce if all(abs(p.z - 0.5) < 1e-6 for p in f)][0]
    dietro = [f for f, _ in M.facce if all(abs(p.z) < 1e-6 for p in f)][0]
    assert normale(davanti).z > 0 and normale(dietro).z < 0, 'lastra girata'
    sotto = [f for f, _ in M.facce if len(f) == 4 and max(p.y for p in f) < 1.01 and min(p.y for p in f) > 0.01 and abs(normale(f).z) < 1e-6]
    assert all(normale(f).dot(Vector((0, 0, 0.25)) - sum(f, Vector()) / 4) > 0 for f in sotto), 'intradosso della lastra girato'
    print(f'[prova] lastra con arco ({verso}): fronte, retro e intradosso a posto')

M = lp.Modello()
M.volta(-1, 1, 0, 0, 1, 0, 2, '#ffffff', 6)
assert all(normale(f).dot(Vector((0, 0, 1)) - sum(f, Vector()) / 4) > 0 for f, _ in M.facce), 'volta girata'
print('[prova] volta: guarda il vuoto')

M = lp.Modello()
M.tornio(lp.cupola(2, 1.5), 8, '#ffffff', 0, 0, 0)
fuori(M, (0, 0.4, 0), 'cupola')
print('[prova] tutto a posto')
