"""
Pezzi low-poly per i landmark .glb (fase 3, blocco E): si lancia solo dentro Blender, senza interfaccia.

Le misure si scrivono come nel diorama (Three.js, `wallFrame`): x lungo il muro, y in alto, z verso l'esterno, metri,
base del monumento a y = 0 (la quota del terreno la mette il diorama). `Modello` raccoglie facce con un colore ciascuna;
ogni pezzo gira le sue facce verso l'esterno; `esporta` le porta in Blender (x, -z, y), triangola, salva i colori per vertice (lineari,
come THREE.Color) e scrive il .glb compresso con Draco. Superfici piatte: il diorama usa flatShading.

Uso tipico (vedi quattro_fontane.py):
    M = lowpoly.Modello()
    M.box(2.2, 3.1, 1.7, '#d9c08a', 0, 0, 0)
    lowpoly.esporta(M, 'modelli/x.glb', massimo=600)
"""
import math
import os
import re
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

RADICE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def palette(nome):
    """Colore esadecimale di PALETTE in src/config.js (così il modello resta allineato al diorama)."""
    testo = open(os.path.join(RADICE, 'src', 'config.js'), encoding='utf-8').read()
    m = re.search(r"\b%s:\s*'(#[0-9a-fA-F]{6})'" % re.escape(nome), testo)
    if not m:
        sys.exit(f'PALETTE.{nome} non trovato in src/config.js')
    return m.group(1)


def lineare(hex_):
    """Da #rrggbb (sRGB) ai valori lineari che THREE.Color usa nei colori per vertice (una tupla lineare passa così com'è)."""
    if isinstance(hex_, tuple):
        return tuple(hex_[:3]) + (1.0,)
    def c(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(c(int(hex_[i:i + 2], 16)) for i in (1, 3, 5)) + (1.0,)


def rot_y(a):
    return Matrix.Rotation(a, 4, 'Y')


def rot_z(a):
    return Matrix.Rotation(a, 4, 'Z')


def sposta(x=0.0, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


class Modello:
    """Facce (liste di punti) con un colore; `cornice` è la matrice del riferimento corrente (come wallFrame)."""

    def __init__(self):
        self.facce = []
        self.cornice = Matrix.Identity(4)

    def con(self, matrice):
        """Riferimento figlio: stesso modello, cornice moltiplicata."""
        figlio = Modello.__new__(Modello)
        figlio.facce, figlio.cornice = self.facce, self.cornice @ matrice
        return figlio

    def _poli(self, punti, colore, m):
        self.facce.append(([self.cornice @ m @ Vector(p) for p in punti], colore))

    def _orienta(self, da, centro=None):
        """Gira verso l'esterno le facce di un pezzo convesso (o stellato attorno al suo centro), dalla faccia `da` in poi."""
        pezzo = self.facce[da:]
        if not pezzo:
            return
        if centro is None:
            punti = [p for f, _ in pezzo for p in f]
            centro = sum(punti, Vector()) / len(punti)
        else:
            centro = self.cornice @ centro
        for k, (f, c) in enumerate(pezzo):
            n = Vector()
            for a, b in zip(f, f[1:] + f[:1]):                  # normale di Newell
                n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
            if n.dot(sum(f, Vector()) / len(f) - centro) < 0:
                self.facce[da + k] = (f[::-1], c)

    def box(self, w, h, d, colore, x=0.0, y=0.0, z=0.0, rz=0.0, senza=()):
        """Parallelepipedo con la base alla quota y, centrato in (x, z), girato di rz attorno a z (come wallFrame.box).
        `senza`: facce nascoste da non fare, 'dietro' (z−, contro il muro), 'sotto' (y−), 'sopra' (y+)."""
        da = len(self.facce)
        m = sposta(x, y + h / 2, z) @ rot_z(rz)
        a, b, c = w / 2, h / 2, d / 2
        P = [(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c), (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)]
        nomi = ('dietro', 'davanti', 'sotto', 'sopra', 'destra', 'sinistra')
        for nome, f in zip(nomi, ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 3, 7, 4))):
            if nome not in senza:
                self._poli([P[i] for i in f], colore, m)
        self._orienta(da, centro=m @ Vector((0, 0, 0)))

    def tornio(self, profilo, lati, colore, x=0.0, y=0.0, z=0.0, fase=0.0):
        """Solido di rotazione attorno a y (come LatheGeometry, `fase` = phiStart): profilo [(raggio, quota)], raggio 0 alle punte."""
        da = len(self.facce)
        m = sposta(x, y, z)
        anelli = []
        for r, q in profilo:
            if r == 0:
                anelli.append([(0.0, q, 0.0)])
            else:
                anelli.append([(r * math.sin(fase + 2 * math.pi * k / lati), q, r * math.cos(fase + 2 * math.pi * k / lati)) for k in range(lati)])
        for A, B in zip(anelli, anelli[1:]):
            for k in range(lati):
                k1 = (k + 1) % lati
                if len(A) == 1 and len(B) == 1:
                    continue
                if len(A) == 1:
                    self._poli([A[0], B[k], B[k1]], colore, m)
                elif len(B) == 1:
                    self._poli([A[k], A[k1], B[0]], colore, m)
                else:
                    self._poli([A[k], A[k1], B[k1], B[k]], colore, m)
        self._orienta(da)

    def estrudi(self, contorno, spessore, colore, x=0.0, y=0.0, z=0.0):
        """Contorno 2D convesso [(x, y)] estruso lungo z da 0 a `spessore` (come ExtrudeGeometry senza smusso)."""
        da = len(self.facce)
        m = sposta(x, y, z)
        dietro = [(px, py, 0.0) for px, py in contorno]
        davanti = [(px, py, spessore) for px, py in contorno]
        self._poli(dietro, colore, m)
        self._poli(davanti, colore, m)
        n = len(contorno)
        for k in range(n):
            k1 = (k + 1) % n
            self._poli([dietro[k], dietro[k1], davanti[k1], davanti[k]], colore, m)
        self._orienta(da)

    def icosaedro(self, r, colore, x=0.0, y=0.0, z=0.0):
        """Icosaedro di raggio r (come IcosahedronGeometry(r, 0)): 20 triangoli."""
        da = len(self.facce)
        t = (1 + 5 ** 0.5) / 2
        V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
             (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
        s = r / math.sqrt(1 + t * t)
        V = [(a * s, b * s, c * s) for a, b, c in V]
        F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
             (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        for f in F:
            self._poli([V[i] for i in f], colore, sposta(x, y, z))
        self._orienta(da)


    # ── landmark-2: pezzi per archi, volte e cupole (Ponte Acquedotto, Cattedrale) ────────────────────────────────────

    def faccia(self, punti, colore):
        """Una faccia piana già girata dal chiamante (punti in senso antiorario visti da fuori); anche concava."""
        self._poli([tuple(p) for p in punti], colore, Matrix.Identity(4))

    def lastra(self, contorno, spessore, colore, x=0.0, y=0.0, z=0.0, retro=True):
        """Contorno 2D semplice [(x, y)], anche concavo (archi, timpani), estruso lungo z da 0 a `spessore`.

        L'orientamento viene dall'area con segno del contorno, non dal centro: vale anche per le sagome concave.
        Con retro=False manca la faccia dietro (z = 0), quando sta contro un muro.
        """
        m = sposta(x, y, z)
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(contorno, contorno[1:] + contorno[:1]))
        c = contorno if area > 0 else contorno[::-1]                 # antiorario visto da +z
        davanti = [(px, py, spessore) for px, py in c]
        dietro = [(px, py, 0.0) for px, py in c[::-1]]
        self._poli(davanti, colore, m)
        if retro:
            self._poli(dietro, colore, m)
        n = len(c)
        for k in range(n):
            k1 = (k + 1) % n
            (ax, ay), (bx, by) = c[k], c[k1]
            if abs(ax - bx) + abs(ay - by) < 1e-6:
                continue
            self._poli([(ax, ay, 0.0), (bx, by, 0.0), (bx, by, spessore), (ax, ay, spessore)], colore, m)

    def lastra_con_fori(self, contorno, fori, spessore, colore, colore_fianchi=None, retro=True):
        """Contorno 2D semplice [(x, y)] con fori (archi passanti), estruso lungo z da 0 a `spessore`. Le facce davanti e
        dietro si triangolano con i fori (mathutils.geometry.tessellate_polygon); i fianchi dei fori guardano il vuoto.
        `colore` e `colore_fianchi` possono essere funzioni (indice della faccia → colore), per la variazione per faccia."""
        from mathutils.geometry import tessellate_polygon
        col = colore if callable(colore) else (lambda k: colore)
        cf = colore_fianchi or col
        cf = cf if callable(cf) else (lambda k, c=cf: c)
        area = lambda c: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(c, c[1:] + c[:1]))
        fuori = contorno if area(contorno) > 0 else contorno[::-1]                   # antiorario
        buchi = [f if area(f) < 0 else f[::-1] for f in fori]                         # orari
        anelli = [fuori] + buchi
        punti = [p for an in anelli for p in an]
        k = 0
        for z, verso in ((spessore, 1), (0.0, -1))[:2 if retro else 1]:
            for t in tessellate_polygon([[Vector((x, y, 0)) for x, y in an] for an in anelli]):
                a, b, c = (punti[i] for i in t)
                giro = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
                tri = [a, b, c] if (giro > 0) == (verso > 0) else [a, c, b]
                self._poli([(x, y, z) for x, y in tri], col(k), Matrix.Identity(4))
                k += 1
        for an in anelli:
            n = len(an)
            for i in range(n):
                (ax, ay), (bx, by) = an[i], an[(i + 1) % n]
                if abs(ax - bx) + abs(ay - by) < 1e-6:
                    continue
                self._poli([(ax, ay, 0.0), (bx, by, 0.0), (bx, by, spessore), (ax, ay, spessore)], cf(k), Matrix.Identity(4))
                k += 1

    def prisma(self, pianta, y0, y1, colore, tetto=True, fondo=False):
        """Pianta [(x, z)] semplice, anche concava, alzata in verticale da y0 a y1 (muri, basamenti, tamburi)."""
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pianta, pianta[1:] + pianta[:1]))
        p = pianta if area < 0 else pianta[::-1]                     # orario nel piano (x, z): antiorario visto dall'alto
        n = len(p)
        for k in range(n):
            (ax, az), (bx, bz) = p[k], p[(k + 1) % n]
            self._poli([(ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az)], colore, Matrix.Identity(4))
        if tetto:
            self._poli([(x, y1, z) for x, z in p], colore, Matrix.Identity(4))
        if fondo:
            self._poli([(x, y0, z) for x, z in p[::-1]], colore, Matrix.Identity(4))

    def volta(self, x0, x1, cx, cy, r, z0, z1, colore, segmenti=8):
        """Intradosso di un arco a tutto sesto (da x0 a x1, centro (cx, cy), raggio r) per lo spessore da z0 a z1:
        la superficie curva sotto l'arco, girata verso il vuoto. x0 e x1 sono le imposte (cx ± r)."""
        pts = arco(cx, cy, r, math.pi, 0.0, segmenti)
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            self._poli([(ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1)], colore, Matrix.Identity(4))


def arco(cx, cy, r, da, a, segmenti):
    """Punti di un arco di circonferenza da angolo `da` ad `a` (radianti, 0 = +x, π/2 = +y), estremi compresi."""
    return [(cx + r * math.cos(da + (a - da) * k / segmenti), cy + r * math.sin(da + (a - da) * k / segmenti)) for k in range(segmenti + 1)]


def cerchio(r, lati, fase=0.0):
    """Poligono regolare di raggio r (punti [(x, y)] in senso antiorario), il primo vertice all'angolo `fase`."""
    return [(r * math.cos(fase + 2 * math.pi * k / lati), r * math.sin(fase + 2 * math.pi * k / lati)) for k in range(lati)]


def rot_x(a):
    return Matrix.Rotation(a, 4, 'X')


def cupola(r, h, anelli=4):
    """Profilo per `tornio` di una calotta (quarto d'ellisse) di raggio r e altezza h, con la punta in cima."""
    return [(r * math.cos(k / anelli * math.pi / 2), h * math.sin(k / anelli * math.pi / 2)) for k in range(anelli)] + [(0, h)]


def quadratica(a, c, b, divisioni):
    """Punti di una curva quadratica da a a b con controllo c, senza il primo (come Shape.quadraticCurveTo)."""
    out = []
    for k in range(1, divisioni + 1):
        t = k / divisioni
        out.append(tuple((1 - t) ** 2 * a[i] + 2 * (1 - t) * t * c[i] + t * t * b[i] for i in (0, 1)))
    return out


def esporta(modello, file_rel, massimo, nome='landmark'):
    """Scrive il .glb in file_rel (dalla radice del progetto); si ferma se i triangoli superano `massimo`."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bm = bmesh.new()
    colori = []
    for punti, colore in modello.facce:
        vs = [bm.verts.new((p.x, -p.z, p.y)) for p in punti]       # Three.js (y in alto) → Blender (z in alto)
        bm.faces.new(vs)
        colori.append(lineare(colore))
    # i colori si tengono come indice di faccia: le operazioni qui sotto conservano gli attributi delle facce
    idx = bm.faces.layers.int.new('colore')
    for i, f in enumerate(bm.faces):
        f[idx] = i
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    triangoli = len(bm.faces)
    me = bpy.data.meshes.new(nome)
    bm.to_mesh(me)
    bm.free()
    attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    sorg = me.attributes['colore'].data
    for poly in me.polygons:
        poly.use_smooth = False
        c = colori[sorg[poly.index].value]
        for li in poly.loop_indices:
            attr.data[li].color = c
    me.attributes.remove(me.attributes['colore'])
    me.color_attributes.active_color = attr
    ob = bpy.data.objects.new(nome, me)
    bpy.context.scene.collection.objects.link(ob)
    print(f'[lowpoly] {nome}: {triangoli} triangoli (massimo {massimo})')
    if triangoli > massimo:
        sys.exit(f'[lowpoly] troppi triangoli: {triangoli} > {massimo} (il .glb non deve superare il procedurale)')
    out = os.path.join(RADICE, file_rel)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', export_yup=True, export_apply=True,
        export_normals=False, export_texcoords=False, export_materials='NONE',
        export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_color_quantization=10,
    )
    print(f'[lowpoly] scritto {file_rel}: {os.path.getsize(out)} byte')
    return triangoli
