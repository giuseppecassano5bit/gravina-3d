"""
Pilota del blocco E (fase 3): le Quattro Fontane in .glb, ricostruite con le stesse misure del procedurale
(`quattroFontane` in src/details/centro-storico.js). È la prova tecnica del loader, non un modello nuovo.

    blender --background --factory-startup --python tools/blender/quattro_fontane.py

Riferimento: quello del corpo centrale (wallFrame(best, v) nel procedurale): x lungo il muro, z verso v, base a y = 0.
I quattro lati del procedurale (v, −v, u, −u) qui sono le rotazioni 0, π, −π/2, π/2 attorno a y, perché x = −u.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lowpoly as lp  # noqa: E402

# Triangoli del procedurale (contati nel diorama: tools/test/landmark.mjs): il .glb non può superarli.
MASSIMO = 632

STONE, DARK = lp.palette('stone'), lp.palette('stoneDark')
LIGHT, WATER = '#ecdcb2', '#7fb2ad'                      # Details.col.light e .water
MARBLE, SERPENT = '#f2ede2', '#d8ccb0'

M = lp.Modello()
M.box(2.2, 3.1, 1.7, STONE)                                                   # corpo
M.box(2.5, 0.35, 2.0, LIGHT, 0, 3.1, 0)                                       # cornice
PINNACOLO = [(0, 0), (0.22, 0), (0.28, 0.25), (0.18, 0.5), (0.24, 0.7), (0, 0.95)]
for x, z in ((-1.1, -0.85), (1.1, -0.85), (1.1, 0.85), (-1.1, 0.85)):
    M.tornio(PINNACOLO, 6, LIGHT, x, 3.45, z)                                 # pinnacoli

LATI = [(0.0, (0, 0, 0.85), 2.2), (math.pi, (0, 0, -0.85), 2.2),
        (-math.pi / 2, (-1.1, 0, 0), 1.7), (math.pi / 2, (1.1, 0, 0), 1.7)]
for angolo, (ox, oy, oz), w in LATI:
    f = M.con(lp.sposta(ox, oy, oz) @ lp.rot_y(angolo))
    corona = [(-w / 2, 0), (w / 2, 0), (w / 2, 0.3)] + lp.quadratica((w / 2, 0.3), (0, 1.0), (-w / 2, 0.3), 4)
    f.estrudi(corona, 0.3, LIGHT, 0, 3.45, -0.15)                             # coronamento curvo
    f.box(w * 0.62, 1.3, 0.06, MARBLE, 0, 1.75, 0.03)                         # lapide
    if w > 2:
        for s in (-1, 1):                                                     # serpenti marini che versano l'acqua
            f.box(0.75, 0.2, 0.2, SERPENT, s * 0.45, 1.3, 0.1, s * 0.25)
            f.icosaedro(0.17, SERPENT, s * 0.88, 1.32, 0.16)
        f.box(2.0, 0.55, 0.8, LIGHT, 0, 0, 0.4)                               # vasca
        f.box(1.8, 0.05, 0.6, WATER, 0, 0.5, 0.4)
    else:
        f.box(0.8, 0.5, 0.5, LIGHT, 0, 0, 0.25)                               # vaschetta
        f.box(0.2, 0.2, 0.3, DARK, 0, 1.0, 0.15)                              # cannella

lp.esporta(M, 'modelli/quattro-fontane.glb', MASSIMO, nome='quattro-fontane')
