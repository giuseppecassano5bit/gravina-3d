#!/usr/bin/env python3
"""
Altezze degli edifici del centro storico dalla Carta Tecnica Regionale della Puglia (lavoro-mappa, 08/12/2026).

Fonte: Regione Puglia, SIT Puglia, CTR 1:5000 (volo 2006, consegna 2008–2009), fogli 454132 e 454143: shapefile dei
punti con «quota gronda edificio» e «quota piede fabbricato» (coordinate UTM 33N WGS84, quote in m s.l.m.).
Gli zip si scaricano da sit.puglia.it e NON vanno nel repository (stanno nei Download del committente).

Per ogni sagoma del centro storico in GEO.buildings (tranne ruderi e Cattedrale) prende i punti di gronda dentro la
sagoma e i punti al piede dentro o a meno di 1,5 m dal contorno: altezza = gronda (mediana) − piede più alto,
cioè l'altezza del cornicione sopra il lato alto della strada, come `top = gMax + altezza` in Buildings.
Scrive in index.html, tra i marcatori @@CTR-INIZIO@@ e @@CTR-FINE@@, la costante CTR_ALTEZZE:
[e, n, altezza, quota della gronda − 355] (media dei vertici della sagoma a 0,1 m, come Plane.centroid).

Uso (solo libreria standard):
    python3 tools/ctr_puglia.py ~/Downloads/454132_ctr.zip ~/Downloads/454143_ctr.zip            # riepilogo
    python3 tools/ctr_puglia.py ~/Downloads/454132_ctr.zip ~/Downloads/454143_ctr.zip --scrivi   # aggiorna index.html
"""
import io
import math
import re
import struct
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / 'index.html'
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
def geo_buildings(html):
    s = re.search(r'\n  buildings: "([^"]*)"', html).group(1)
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


def main():
    zips = [a for a in sys.argv[1:] if a.endswith('.zip')]
    html = HTML.read_text(encoding='utf-8')
    gronda, piede = ctr_points(zips)
    rows = []
    for kind, h, rings in geo_buildings(html):
        outer = rings[0]
        ce, cn = centroid(outer)
        if kind in (2, 7) or not (CENTRO[0] < ce < CENTRO[1] and CENTRO[2] < cn < CENTRO[3]):
            continue
        xs, ys = [x for x, _ in outer], [y for _, y in outer]
        bb = (min(xs) - 1.5, max(xs) + 1.5, min(ys) - 1.5, max(ys) + 1.5)
        g = sorted(z for x, y, z in gronda if bb[0] < x < bb[1] and bb[2] < y < bb[3] and inside(outer, x, y))
        f = [z for x, y, z in piede if bb[0] < x < bb[1] and bb[2] < y < bb[3] and (inside(outer, x, y) or edge_dist(outer, x, y) < 1.5)]
        if not g or not f:
            continue
        g75 = g[len(g) // 2]                                   # mediana: le altane e i torrini non contano
        alto = round(g75 - max(f), 1)
        if alto < 2.5:
            continue
        rows.append((round(ce, 1), round(cn, 1), alto, round(g75 - QUOTA0, 1)))
    print(f'{len(gronda)} punti di gronda, {len(piede)} al piede; {len(rows)} sagome del centro storico con l\'altezza CTR')
    if '--scrivi' in sys.argv:
        body = ',\n'.join(','.join(f'[{e},{n},{a},{q}]' for e, n, a, q in rows[i:i + 8]) for i in range(0, len(rows), 8))
        block = ('/* @@CTR-INIZIO@@ generato da tools/ctr_puglia.py: non modificare a mano.\n'
                 ' * Regione Puglia, SIT Puglia, CTR 1:5000 (2006), fogli 454132 e 454143: [e, n, altezza del cornicione sopra\n'
                 ' * il piede più alto, quota della gronda − 355], per le sagome di GEO.buildings del centro storico. */\n'
                 f'const CTR_ALTEZZE = [\n{body}\n];\n/* @@CTR-FINE@@ */')
        new, k = re.subn(r'/\* @@CTR-INIZIO@@.*?@@CTR-FINE@@ \*/', lambda m: block, html, flags=re.S)
        if not k:
            raise SystemExit('marcatori @@CTR-INIZIO@@/@@CTR-FINE@@ non trovati in index.html')
        HTML.write_text(new, encoding='utf-8')
        print('index.html aggiornato')


if __name__ == '__main__':
    main()
