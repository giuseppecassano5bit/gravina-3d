#!/usr/bin/env python3
"""
Altezze degli edifici del centro storico dalla Carta Tecnica Regionale della Puglia (lavoro-mappa, 08/12/2026).

Fonte: Regione Puglia, SIT Puglia, CTR 1:5000 (volo 2006, consegna 2008–2009), fogli 454132 e 454143: shapefile dei
punti con «quota gronda edificio» e «quota piede fabbricato» (coordinate UTM 33N WGS84, quote in m s.l.m.).
Gli zip si scaricano da sit.puglia.it e NON vanno nel repository (stanno nei Download del committente).

Per ogni sagoma del centro storico in GEO.buildings (tranne ruderi e Cattedrale) prende i punti di gronda dentro la
sagoma e i punti al piede dentro o a meno di 1,5 m dal contorno: altezza = gronda (mediana) − piede più alto,
cioè l'altezza del cornicione sopra il lato alto della strada, come `top = gMax + altezza` in Buildings.
Scrive dati/ctr.json (refactor v2, passo 3; index.html lo carica con fetch() all'avvio): `altezze` (la costante
CTR_ALTEZZE nel diorama) = [e, n, altezza, quota della gronda − 355] (media dei vertici della sagoma a 0,1 m, come
Plane.centroid) e `unita` (CTR_UNITA). Legge le sagome da dati/geo.json e le zone da dati/ctr-zone.json (CTR_ZONE).

Uso (solo libreria standard):
    python3 tools/ctr_puglia.py ~/Downloads/454132_ctr.zip ~/Downloads/454143_ctr.zip            # riepilogo
    python3 tools/ctr_puglia.py ~/Downloads/454132_ctr.zip ~/Downloads/454143_ctr.zip --scrivi   # aggiorna dati/ctr.json
    python3 tools/ctr_puglia.py … --rapporto    # per isolato contro le altezze di oggi (serve tools/test); non cambia i dati
"""
import io
import json
import math
import struct
import sys
import zipfile
from pathlib import Path

import fogli_puglia                                 # fase 4, blocco 8: i fogli attivi in un posto solo

ROOT = Path(__file__).resolve().parent.parent
DATI = ROOT / 'dati'                              # refactor v2 (passo 3): i dati non stanno più dentro index.html
GEO_JSON, CTR_JSON, ZONE_JSON = DATI / 'geo.json', DATI / 'ctr.json', DATI / 'ctr-zone.json'
ORIGIN = (40.8174, 16.4134)                       # come in genera_dati.py
M_LAT = 111132
M_LON = 111320 * math.cos(math.radians(ORIGIN[0]))
QUOTA0 = 355                                      # quota Earth/CTR dello zero del diorama (staffetta Earth)
CENTRO = (-160, 330, -170, 340)                   # Buildings.isOld


# ── UTM 33N (WGS84) → lat/lon → coordinate locali (est, nord) ─────────────────────────────────────────────
def utm_to_local(E, N):
    a, f, k0, lon0 = 6378137.0, 1 / 298.257223563, 0.9996, math.radians(15)
    e2 = f * (2 - f); ep2 = e2 / (1 - e2); x = E - 500000
    mu = N / k0 / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
          + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    C1 = ep2 * math.cos(p1) ** 2; T1 = math.tan(p1) ** 2
    N1 = a / math.sqrt(1 - e2 * math.sin(p1) ** 2); R1 = a * (1 - e2) / (1 - e2 * math.sin(p1) ** 2) ** 1.5; D = x / (N1 * k0)
    lat = p1 - (N1 * math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
                                          + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720)
    lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / math.cos(p1)
    return (math.degrees(lon) - ORIGIN[1]) * M_LON, (math.degrees(lat) - ORIGIN[0]) * M_LAT


# ── shapefile di punti (PointZ) e dbf, letti dallo zip ────────────────────────────────────────────────────
def dbf_rows(b):
    n = struct.unpack('<I', b[4:8])[0]; hl, rl = struct.unpack('<HH', b[8:12]); fields, o = [], 32
    while b[o] != 0x0D:
        fields.append((b[o:o + 11].split(b'\0')[0].decode(), b[o + 16])); o += 32
    rows = []
    for i in range(n):
        r, p, row = b[hl + i * rl: hl + (i + 1) * rl], 1, {}
        for name, ln in fields:
            row[name] = r[p:p + ln].decode('latin1').strip(); p += ln
        rows.append(row)
    return rows


def shp_points(b):
    o, out = 100, []
    while o + 8 <= len(b):
        ln = struct.unpack('>i', b[o + 4:o + 8])[0]; c = b[o + 8:o + 8 + ln * 2]; o += 8 + ln * 2
        t = struct.unpack('<i', c[:4])[0]
        out.append(struct.unpack('<ddd', c[4:28]) if t == 11 else None)
    return out


def ctr_points(zips):
    gronda, piede = [], []
    for z in zips:
        with zipfile.ZipFile(z) as zf:
            names = zf.namelist()
            dbf = next(n for n in names if n.endswith('_poi.dbf')); shp = dbf[:-4] + '.shp'
            for row, p in zip(dbf_rows(zf.read(dbf)), shp_points(zf.read(shp))):
                if not p:
                    continue
                kind = {'quota gronda edificio': gronda, 'quota piede fabbricato': piede}.get(row['DESCR'])
                if kind is not None:
                    e, n = utm_to_local(p[0], p[1]); kind.append((e, n, p[2]))
    return gronda, piede


# ── sagome del centro storico da GEO.buildings (stesso codice di CODEC in index.html) ─────────────────────
def geo_buildings():
    s = json.loads(GEO_JSON.read_text(encoding='utf-8'))['buildings']
    lut = {c: i for i, c in enumerate('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_')}
    i = 0

    def get():
        nonlocal i
        v, mul = 0, 1
        while True:
            c = lut[s[i]]; i += 1; v += (c & 31) * mul; mul *= 32
            if not c & 32:
                break
        return -(v + 1) // 2 if v % 2 else v // 2

    def line():
        k = get(); x, y = get(), get(); out = [(x / 10, y / 10)]
        for _ in range(1, k):
            x += get(); y += get(); out.append((x / 10, y / 10))
        return out

    out = []
    while i < len(s):
        kind, name, h, k = get(), get(), get(), get()
        out.append((kind, h / 10, [line() for _ in range(k)]))
    return out


def centroid(p):
    """Media dei vertici, come Plane.centroid in index.html (la chiave per ritrovare la sagoma)."""
    return sum(x for x, _ in p) / len(p), sum(y for _, y in p) / len(p)


def inside(p, x, y):
    c = False
    for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1]):
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            c = not c
    return c


def edge_dist(p, x, y):
    best = 1e9
    for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1]):
        dx, dy = x1 - x0, y1 - y0; L = dx * dx + dy * dy or 1e-9
        t = max(0, min(1, ((x - x0) * dx + (y - y0) * dy) / L))
        best = min(best, math.hypot(x - x0 - t * dx, y - y0 - t * dy))
    return best


# ── linee e poligoni della CTR (shapefile PolyLine/Polygon, anche con la Z) ──────────────────────────────
def shp_parts(b):
    """Per ogni record: lista di anelli/tratti [(E, N), …] (PolyLine o Polygon), None per gli altri tipi."""
    o, out = 100, []
    while o + 8 <= len(b):
        ln = struct.unpack('>i', b[o + 4:o + 8])[0]; c = b[o + 8:o + 8 + ln * 2]; o += 8 + ln * 2
        t = struct.unpack('<i', c[:4])[0]
        if t not in (3, 5, 13, 15):
            out.append(None); continue
        nparts, npts = struct.unpack('<ii', c[36:44])
        parts = list(struct.unpack('<%di' % nparts, c[44:44 + 4 * nparts])) + [npts]
        p0 = 44 + 4 * nparts
        pts = [struct.unpack('<dd', c[p0 + 16 * k:p0 + 16 * k + 16]) for k in range(npts)]
        out.append([pts[parts[k]:parts[k + 1]] for k in range(nparts)])
    return out


def ctr_layer(zips, layer, descr):
    """Tratti (o anelli) della CTR con la descrizione `descr`, in coordinate locali."""
    out = []
    for z in zips:
        with zipfile.ZipFile(z) as zf:
            names = zf.namelist()
            dbf = next(n for n in names if n.endswith('_%s.dbf' % layer)); shp = dbf[:-4] + '.shp'
            for row, parts in zip(dbf_rows(zf.read(dbf)), shp_parts(zf.read(shp))):
                if parts and row['DESCR'] == descr:
                    out.extend([[utm_to_local(E, N) for E, N in r] for r in parts])
    return out


def ctr_punti(zips, descr):
    """Punti 3D (est, nord, quota s.l.m.) della CTR con la descrizione `descr`, in coordinate locali."""
    out = []
    for z in zips:
        with zipfile.ZipFile(z) as zf:
            dbf = next(n for n in zf.namelist() if n.endswith('_poi.dbf'))
            rows, b = dbf_rows(zf.read(dbf)), zf.read(dbf[:-4] + '.shp')
        o = 100
        for row in rows:
            n = struct.unpack('>i', b[o + 4:o + 8])[0] * 2
            c = b[o + 8:o + 8 + n]
            o += 8 + n
            if row['DESCR'] == descr and struct.unpack('<i', c[:4])[0] == 11:     # 11 = PointZ
                E, N, q = struct.unpack('<ddd', c[4:28])
                out.append((*utm_to_local(E, N), q))
    return out


def area(p):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1])) / 2


def seg_x(a, b, c, d):
    """Parametri (t, u) dell'incrocio dei segmenti a-b e c-d, o None."""
    rx, ry = b[0] - a[0], b[1] - a[1]; sx, sy = d[0] - c[0], d[1] - c[1]
    den = rx * sy - ry * sx
    if abs(den) < 1e-9:
        return None
    t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den; u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den
    return (t, u) if -1e-9 <= t <= 1 + 1e-9 and -1e-9 <= u <= 1 + 1e-9 else None


def interior_point(poly):
    """Un punto sicuramente dentro il poligono (centro del tratto più lungo di una linea orizzontale)."""
    ys = sorted(set(y for _, y in poly))
    best = None
    for k in range(len(ys) - 1):
        y = (ys[k] + ys[k + 1]) / 2
        xs = sorted(x0 + (y - y0) * (x1 - x0) / (y1 - y0) for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1])
                    if (y0 > y) != (y1 > y))
        for i in range(0, len(xs) - 1, 2):
            w = xs[i + 1] - xs[i]
            if best is None or w > best[0]:
                best = (w, ((xs[i] + xs[i + 1]) / 2, y))
    return best[1] if best else centroid(poly)


def split_building(outer, holes, dividers, ext=1.2, min_area=5.0):
    """Divide la sagoma OSM (con i cortili) lungo le linee «dividente edificio civile» della CTR: grafo planare dei lati
    della sagoma e dei divisori (allungati di `ext` alle estremità, che di solito toccano il contorno CTR a meno di 1 m),
    via i rami pendenti, poi le facce. Le facce più piccole di `min_area` si uniscono alla vicina col lato comune più
    lungo. Restituisce [(anello, [cortili])]."""
    rings = [outer] + holes
    segs = []                                                  # (a, b, divisore?)
    for r in rings:
        for a, b in zip(r, r[1:] + r[:1]):
            segs.append((a, b, False))
    xs = [x for x, _ in outer]; ys = [y for _, y in outer]
    bb = (min(xs) - 2, max(xs) + 2, min(ys) - 2, max(ys) + 2)
    for line in dividers:
        if not any(bb[0] < x < bb[1] and bb[2] < y < bb[3] for x, y in line):
            continue
        pts = list(line)
        for i0, i1 in ((0, 1), (-1, -2)):                      # allunga i capi
            (x0, y0), (x1, y1) = pts[i0], pts[i1]
            L = math.hypot(x0 - x1, y0 - y1) or 1
            pts[i0] = (x0 + (x0 - x1) / L * ext, y0 + (y0 - y1) / L * ext)
        for a, b in zip(pts, pts[1:]):
            segs.append((a, b, True))
    # spezza i segmenti negli incroci
    cuts = [[0.0, 1.0] for _ in segs]
    for i in range(len(segs)):
        for j in range(i + 1, len(segs)):
            if not segs[i][2] and not segs[j][2]:
                continue
            r = seg_x(segs[i][0], segs[i][1], segs[j][0], segs[j][1])
            if r:
                cuts[i].append(r[0]); cuts[j].append(r[1])
    nodes, key = [], {}

    def node(p):
        k = (round(p[0] / 0.08), round(p[1] / 0.08))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if (k[0] + dx, k[1] + dy) in key:
                    return key[(k[0] + dx, k[1] + dy)]
        key[k] = len(nodes); nodes.append(p); return key[k]

    edges = set()
    for (a, b, div), ts in zip(segs, cuts):
        ts = sorted(set(round(t, 6) for t in ts))
        for t0, t1 in zip(ts, ts[1:]):
            p = (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0); q = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
            u, v = node(p), node(q)
            if u == v:
                continue
            if div:                                            # solo i pezzi di divisore dentro la sagoma
                m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
                if not inside(outer, *m) or any(inside(h, *m) for h in holes) or edge_dist(outer, *m) < 0.02:
                    continue
            edges.add((min(u, v), max(u, v)))
    adj = {}
    for u, v in edges:
        adj.setdefault(u, set()).add(v); adj.setdefault(v, set()).add(u)
    changed = True
    while changed:                                             # via i rami pendenti
        changed = False
        for u in [u for u, s in adj.items() if len(s) < 2]:
            for v in adj.pop(u, ()):
                adj[v].discard(u)
            changed = True
    ang = lambda u, v: math.atan2(nodes[v][1] - nodes[u][1], nodes[v][0] - nodes[u][0])
    order = {u: sorted(s, key=lambda v: ang(u, v)) for u, s in adj.items()}
    seen, cycles = set(), []
    for u in order:
        for v in order[u]:
            if (u, v) in seen:
                continue
            cyc, a, b = [], u, v
            while (a, b) not in seen:
                seen.add((a, b)); cyc.append(a)
                lst = order[b]; i = lst.index(a)
                a, b = b, lst[(i - 1) % len(lst)]              # gira a destra: la faccia sta a sinistra
            cycles.append(cyc)
    faces, negs = [], []
    for cyc in cycles:
        poly = [nodes[i] for i in cyc]
        A = area(poly)
        (faces if A > 0 else negs).append((A, cyc, poly))
    faces = [f for f in faces if not any(inside(h, *interior_point(f[2])) for h in holes)]
    # unisce le facce piccole alla vicina col lato comune più lungo
    owner = {}
    for k, (_, cyc, _) in enumerate(faces):
        for a, b in zip(cyc, cyc[1:] + cyc[:1]):
            owner[(a, b)] = k
    group = list(range(len(faces)))
    find = lambda k: k if group[k] == k else find(group[k])
    for k in sorted(range(len(faces)), key=lambda k: faces[k][0]):
        if faces[k][0] >= min_area:
            continue
        shared = {}
        for a, b in zip(faces[k][1], faces[k][1][1:] + faces[k][1][:1]):
            o = owner.get((b, a))
            if o is not None and find(o) != find(k):
                shared[find(o)] = shared.get(find(o), 0) + math.dist(nodes[a], nodes[b])
        if shared:
            group[find(k)] = max(shared, key=shared.get)
    out = []
    for g in sorted(set(find(k) for k in range(len(faces)))):
        members = {k for k in range(len(faces)) if find(k) == g}
        hes = [(a, b) for k in members for a, b in zip(faces[k][1], faces[k][1][1:] + faces[k][1][:1])
               if owner.get((b, a)) is None or find(owner[(b, a)]) != g]
        nxt = {}
        for a, b in hes:
            nxt.setdefault(a, []).append(b)
        loops = []
        while nxt:
            a = next(iter(nxt)); loop = [a]
            while True:
                b = nxt[a].pop()
                if not nxt[a]:
                    del nxt[a]
                if b == loop[0]:
                    break
                loop.append(b); a = b
                if a not in nxt:
                    break
            loops.append([nodes[i] for i in loop])
        loops.sort(key=lambda r: -abs(area(r)))
        ring, inner = loops[0], [r for r in loops[1:] if abs(area(r)) > 0.5]
        out.append([simplify(ring), [simplify(r) for r in inner]])
    # i cortili OSM che non toccano i divisori: dentro la faccia che li contiene
    for A, cyc, poly in negs:
        if abs(A) >= abs(area(outer)) - 1:
            continue
        p = poly[0]
        for f in out:
            if inside(f[0], *interior_point([(x, y) for x, y in reversed(poly)])) and not any(abs(area(h) + A) < 0.5 for h in f[1]):
                f[1].append(simplify(list(reversed(poly)))); break
    return out


def simplify(r, eps=0.05):
    """Toglie i vertici allineati (e i doppioni) di un anello."""
    out = list(r)
    changed = True
    while changed and len(out) > 3:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            cr = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
            if math.dist(a, b) < 0.05 or cr / (math.dist(a, c) or 1) < eps:
                del out[i]; changed = True; break
    return out


def zone_unita():
    """I rettangoli di CTR_ZONE (dati/ctr-zone.json) con le case divise (quinto elemento `true`)."""
    zone = json.loads(ZONE_JSON.read_text(encoding='utf-8'))['zone']
    return [tuple(float(v) for v in z['zona'][:4]) for z in zone if len(z['zona']) > 4 and z['zona'][4] is True]


def unita(zips, gronda, piede):
    """Righe di CTR_UNITA per le sagome nelle zone con le case divise:
    [e, n, [[anello piatto, quota gronda − 355 (null se la CTR non la dà), [cortili piatti]], …], [piede: e, n, q − 355, …]]."""
    dividers = ctr_layer(zips, 'lin', 'dividente edificio civile')
    zones = zone_unita()
    rows = []
    for kind, h, rings in geo_buildings():
        outer = rings[0]
        ce, cn = centroid(outer)
        if kind in (1, 2, 7) or not any(z[0] < ce < z[2] and z[1] < cn < z[3] for z in zones):
            continue
        if area(outer) < 0:
            outer = outer[::-1]
        holes = [r for r in rings[1:] if len(r) >= 3]
        faces = split_building(outer, holes, dividers)
        if len(faces) < 2:
            continue
        units = []
        for ring, inner in faces:
            g = sorted(z for x, y, z in gronda if inside(ring, x, y) and not any(inside(hh, x, y) for hh in inner))
            units.append([ring, round(g[len(g) // 2] - QUOTA0, 1) if g else None, inner])
        xs, ys = [x for x, _ in outer], [y for _, y in outer]
        foot = [(x, y, z) for x, y, z in piede if min(xs) - 3 < x < max(xs) + 3 and min(ys) - 3 < y < max(ys) + 3
                and (inside(outer, x, y) or edge_dist(outer, x, y) < 3)]
        rows.append((round(ce, 1), round(cn, 1), units, foot))
    return rows


def unita_piatta(row):
    """Una riga di CTR_UNITA come la legge il diorama: anelli e punti al piede in array piatti a 0,1 m, quote − 355."""
    e, n, units, foot = row
    flat = lambda r: [round(v, 1) for x, y in r for v in (x, y)]
    return [e, n, [[flat(r), g, [flat(h) for h in inner]] for r, g, inner in units],
            [round(v, 1) for x, y, z in foot for v in (x, y, z - QUOTA0)]]


NOTA_CTR = {
    'generato': 'da tools/ctr_puglia.py: non modificare a mano',
    'fonte': f'Regione Puglia, SIT Puglia, CTR 1:5000 (2006), {fogli_puglia.elenco()}',
    'altezze': '[e, n, altezza del cornicione sopra il piede più alto, quota della gronda − 355], per le sagome di '
               'GEO.buildings del centro storico (CTR_ALTEZZE nel diorama)',
    'unita': 'le sagome OSM delle zone di CTR_ZONE col quinto elemento true divise nelle case della CTR (linee «dividente '
             'edificio civile»): [e, n del baricentro, [[anello, quota della gronda − 355 (null: la CTR non la dà), [cortili]], …], '
             '[punti al piede: e, n, quota − 355, …]] (CTR_UNITA nel diorama)',
}


def scrivi_ctr(rows, urows):
    """Scrive dati/ctr.json: `altezze` otto righe per riga di testo, `unita` una per riga (diff leggibili)."""
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    alt = ',\n'.join(','.join(dump(list(r)) for r in rows[i:i + 8]) for i in range(0, len(rows), 8))
    text = ('{\n"_nota": ' + json.dumps(NOTA_CTR, ensure_ascii=False, indent=1) + ',\n'
            '"altezze": [\n' + alt + '\n],\n"unita": [\n' + ',\n'.join(dump(r) for r in urows) + '\n]\n}\n')
    json.loads(text)                                      # deve essere JSON valido: altrimenti non si scrive niente
    CTR_JSON.write_text(text, encoding='utf-8')
    print(f'{CTR_JSON.relative_to(ROOT)} aggiornato')
    aggiorna_versioni(ROOT)


def aggiorna_versioni(root):
    """Dopo aver scritto dati/: nuove versioni ?v= in src/dati.js e precaricamento in index.html (tools/precarica.mjs, refactor v2)."""
    import subprocess
    try:
        subprocess.run(['node', str(root / 'tools' / 'precarica.mjs')], check=True)
    except (OSError, subprocess.CalledProcessError) as e:
        print(f'ATTENZIONE: versioni dei dati non aggiornate ({e}): lancia `node tools/precarica.mjs`')



def altezze_ctr(gronda, piede):
    """Per ogni sagoma del centro storico: (riga di `altezze` o None, anello). Con None la CTR non dà un'altezza usabile."""
    for kind, h, rings in geo_buildings():
        outer = rings[0]
        ce, cn = centroid(outer)
        if kind in (2, 7) or not (CENTRO[0] < ce < CENTRO[1] and CENTRO[2] < cn < CENTRO[3]):
            continue
        xs, ys = [x for x, _ in outer], [y for _, y in outer]
        bb = (min(xs) - 1.5, max(xs) + 1.5, min(ys) - 1.5, max(ys) + 1.5)
        g = sorted(z for x, y, z in gronda if bb[0] < x < bb[1] and bb[2] < y < bb[3] and inside(outer, x, y))
        f = [z for x, y, z in piede if bb[0] < x < bb[1] and bb[2] < y < bb[3] and (inside(outer, x, y) or edge_dist(outer, x, y) < 1.5)]
        if not g or not f:
            yield None, outer
            continue
        g75 = g[len(g) // 2]                                   # mediana: le altane e i torrini non contano
        alto = round(g75 - max(f), 1)
        yield ((round(ce, 1), round(cn, 1), alto, round(g75 - QUOTA0, 1)) if alto >= 2.5 else None), outer


# ── rapporto per isolato (fase 3, B1): sola lettura ──────────────────────────────────────────────────────
def isolati(anelli):
    """Gruppi di sagome che si toccano (un vertice a meno di 0,6 m dal contorno dell'altra): il numero del gruppo di ognuna."""
    capo = list(range(len(anelli)))

    def radice(i):
        while capo[i] != i:
            capo[i] = capo[capo[i]]
            i = capo[i]
        return i

    bb = [(min(x for x, _ in p), max(x for x, _ in p), min(y for _, y in p), max(y for _, y in p)) for p in anelli]
    for i, a in enumerate(anelli):
        for j in range(i + 1, len(anelli)):
            A, B = bb[i], bb[j]
            if A[0] > B[1] + .6 or B[0] > A[1] + .6 or A[2] > B[3] + .6 or B[2] > A[3] + .6:
                continue
            b = anelli[j]
            if any(edge_dist(b, x, y) < .6 for x, y in a) or any(edge_dist(a, x, y) < .6 for x, y in b):
                capo[radice(i)] = radice(j)
    return [radice(i) for i in range(len(anelli))]


def rapporto(gronda, piede):
    """Scrive tools/test/shots/rapporto-ctr.md (fuori da git): non tocca dati/."""
    import collections
    import subprocess
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / 'altezze.json'
        print('misuro il diorama (due aperture in Chromium)…', file=sys.stderr)
        subprocess.run(['node', 'altezze.mjs', str(out)], cwd=ROOT / 'tools' / 'test', check=True)
        d = json.loads(out.read_text())
    coppie = list(altezze_ctr(gronda, piede))
    anelli = [o for _, o in coppie]
    oggi = {(round(s['e'], 1), round(s['n'], 1)): s for s in d['oggi']['sagome']}
    con = {s['i']: s['alto'] for s in d['ctr']['sagome']}
    zone = json.loads(ZONE_JSON.read_text(encoding='utf-8'))['zone']
    misurati = json.loads((DATI / 'edifici.json').read_text(encoding='utf-8'))['edifici']
    fronti = [p for p in json.loads((DATI / 'prospetti.json').read_text(encoding='utf-8'))['prospetti'] if p.get('alto') and not p.get('da')]
    filo = collections.Counter(i for g in d['oggi']['filo']['gruppi'] for i in g['sagome'])
    dopo = collections.Counter(i for g in d['ctr']['filo']['gruppi'] for i in g['sagome'])
    sag = []
    for (riga, p), iso in zip(coppie, isolati(anelli)):
        c = centroid(p)
        k = (round(c[0], 1), round(c[1], 1))
        s = oggi.get(k)
        if not s or s['chiesa']:
            continue                                            # alle chiese il diorama non applica la CTR
        # altezza vista davvero: un prospetto rilevato col suo punto di mezzo sul contorno
        vista = [f['alto'] for f in fronti if edge_dist(p, (f['a'][0] + f['b'][0]) / 2, (f['a'][1] + f['b'][1]) / 2) < 1]
        sag.append({'iso': iso, 'e': k[0], 'n': k[1], 'via': s['via'], 'oggi': s['alto'], 'ctr': riga[2] if riga else None,
                    'dopo': con.get(s['i'], s['alto']), 'zona': any(z['zona'][0] < c[0] < z['zona'][2] and z['zona'][1] < c[1] < z['zona'][3] for z in zone),
                    'vista': max(vista) if vista else None, 'filo': filo[s['i']], 'filo_dopo': dopo[s['i']],
                    'fisso': any(math.hypot(c[0] - m['at'][0], c[1] - m['at'][1]) < m['r'] and ('gronda' in m or 'alto' in m) for m in misurati)})

    def da_attivare(x):
        return x['ctr'] is not None and not x['zona'] and not x['fisso']

    def anomala(x):
        return x['ctr'] is not None and (x['ctr'] < 3 or x['ctr'] > 20)

    def contrasto(x):
        return x['ctr'] is not None and x['vista'] is not None and abs(x['ctr'] - x['vista']) > 3

    gruppi = collections.defaultdict(list)
    for x in sag:
        gruppi[x['iso']].append(x)
    righe = []
    for g in gruppi.values():
        if not any(da_attivare(x) for x in g):
            continue
        diff = [x['ctr'] - x['oggi'] for x in g if da_attivare(x)]
        vie = [v for v, _ in collections.Counter(x['via'] for x in g if x['via']).most_common(2)]
        righe.append({'e': sum(x['e'] for x in g) / len(g), 'n': sum(x['n'] for x in g) / len(g), 'vie': ' / '.join(vie) or '—',
                      'box': [math.floor(min(x['e'] for x in g)) - 1, math.floor(min(x['n'] for x in g)) - 1,
                              math.ceil(max(x['e'] for x in g)) + 1, math.ceil(max(x['n'] for x in g)) + 1],
                      'sagome': len(g), 'fuori': len(diff), 'grandi': sum(abs(v) >= 2 for v in diff), 'media': sum(diff) / len(diff),
                      'filo': sum(x['filo'] > 0 for x in g), 'filo_dopo': sum(x['filo_dopo'] > 0 for x in g),
                      'anomali': sum(map(anomala, g)), 'contrasti': sum(map(contrasto, g))})
    righe.sort(key=lambda r: (-r['grandi'], -r['filo'], -r['fuori']))
    tab = ['| # | isolato (vie) | riquadro [e0, n0, e1, n1] | sagome | da attivare | diff ≥ 2 m | diff media | a filo oggi → CTR | anomali | contrasti |',
           '|---|---|---|---|---|---|---|---|---|---|']
    tab += [f"| {k} | {r['vie']} | {r['box']} | {r['sagome']} | {r['fuori']} | {r['grandi']} | {r['media']:+.1f} | "
            f"{r['filo']} → {r['filo_dopo']} | {r['anomali'] or ''} | {r['contrasti'] or ''} |" for k, r in enumerate(righe, 1)]
    att = [x for x in sag if da_attivare(x)]
    fo, fc = d['oggi']['filo']['gruppi'], d['ctr']['filo']['gruppi']
    tot = [f"- {len(sag)} case (senza le chiese), {sum(x['ctr'] is not None for x in sag)} con altezza CTR, {len(att)} da attivare (fuori zona e senza altezza misurata a mano).",
           f"- Fra quelle da attivare: {sum(x['ctr'] - x['oggi'] <= -2 for x in att)} si abbassano di 2 m o più, {sum(x['ctr'] - x['oggi'] >= 2 for x in att)} si alzano di 2 m o più, {sum(abs(x['ctr'] - x['oggi']) < 2 for x in att)} cambiano di meno.",
           f"- File a filo: oggi {len(fo)} ({sum(g['n'] for g in fo)} corpi); con la CTR su tutto il centro, senza dividere le sagome, {len(fc)} ({sum(g['n'] for g in fc)} corpi)."]

    def punto(x):
        return f"e {x['e']}, n {x['n']} ({x['via'] or '—'})"

    anom = ['', '## Valori anomali', '', '### CTR sotto 3 m o sopra 20 m', '']
    anom += [f"- {punto(x)}: CTR {x['ctr']} m, oggi {x['oggi']:.1f} m{' · in zona' if x['zona'] else ''}" for x in sag if anomala(x)]
    anom += ['', '### CTR contro facciata rilevata (oltre 3 m): lavori dopo il 2006, o dato da controllare', '']
    anom += [f"- {punto(x)}: CTR {x['ctr']} m, facciata {x['vista']} m{' · in zona, la CTR è già in uso' if x['zona'] else ''}" for x in sag if contrasto(x)]
    senza = [x for x in sag if x['ctr'] is None]
    anom += ['', f'### Senza altezza CTR: {len(senza)} sagome', '',
             'Nessun punto di gronda o al piede, o meno di 2,5 m: la CTR non permette di dire se sono edifici nuovi o non misurati.', '']
    anom += [f"- {punto(x)}: oggi {x['oggi']:.1f} m" for x in senza]
    md = ROOT / 'tools' / 'test' / 'shots' / 'rapporto-ctr.md'
    md.write_text('\n'.join(['# Rapporto CTR per isolato (fase 3, B1)', ''] + tot + [''] + tab + anom) + '\n', encoding='utf-8')
    print('\n'.join(tot + [''] + tab[:22] + anom[:60]))
    print(f'\n{len(righe)} isolati; rapporto intero in {md.relative_to(ROOT)}')


def main():
    zips = [a for a in sys.argv[1:] if a.endswith('.zip')] or [str(p) for p in fogli_puglia.zip_ctr()]   # di norma i fogli attivi
    gronda, piede = ctr_points(zips)
    if '--rapporto' in sys.argv:
        rapporto(gronda, piede)
        return
    rows = [r for r, _ in altezze_ctr(gronda, piede) if r]
    print(f'{len(gronda)} punti di gronda, {len(piede)} al piede; {len(rows)} sagome del centro storico con l\'altezza CTR')
    urows = unita(zips, gronda, piede)
    print(f'{len(urows)} sagome divise nelle case della CTR ({sum(len(u) for _, _, u, _ in urows)} case)')
    if '--json' in sys.argv:
        import json
        Path(sys.argv[sys.argv.index('--json') + 1]).write_text(json.dumps(urows))
    if '--scrivi' in sys.argv:
        scrivi_ctr(rows, [unita_piatta(r) for r in urows])


if __name__ == '__main__':
    main()
