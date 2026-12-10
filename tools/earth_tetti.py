#!/usr/bin/env python3
"""
Colori dei tetti delle case della CTR dalle viste zenitali di Google Earth 3D (lavoro-mappa, staffetta «mappa da Google Earth»).

Le case vengono da CTR_UNITA (tools/ctr_puglia.py: le sagome OSM divise lungo le linee «dividente edificio civile» della
CTR della Regione Puglia). Per ogni casa si guarda la vista di Earth più centrata (vista zenitale quasi ortogonale: FOV 10°,
camera a circa 500 m, così i tetti alti non si spostano più di 1–2 m) e dentro la sagoma, lontano 0,7 m dai bordi, si prende
la metà più chiara dei pixel (le ombre non contano): colore medio, scaldato un poco (le foto di Earth hanno una dominante
fredda), e quota dei pixel color coppo. Le case in ombra o troppo
piccole restano senza colore (il diorama usa quello della vicina). Le viste e i due punti di calibrazione di ognuna
(posizione sullo schermo → lat/lon letti col cursore) stanno in un file JSON accanto alle immagini, in `riferimenti/`
(fuori da git: sono schermate di Google Earth).

Scrive dati/earth-tetti.json (refactor v2, passo 3; index.html lo carica con fetch() all'avvio nella costante EARTH_TETTI):
`tetti` = [e, n di un punto dentro la casa, colore '#rrggbb', 1 se è un tetto di coppi (a falde)]. Legge le case da
dati/ctr.json (`unita`).

Uso (macOS: le immagini si leggono convertendole con `sips`):
    python3 tools/earth_tetti.py riferimenti/earth_via_museo/viste.json            # riepilogo
    python3 tools/earth_tetti.py riferimenti/earth_via_museo/viste.json --scrivi   # aggiorna dati/earth-tetti.json
"""
import json
import math
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ctr_puglia as C   # noqa: E402

TETTI_JSON = C.DATI / 'earth-tetti.json'   # refactor v2 (passo 3): i dati non stanno più dentro index.html


def dms(s):
    d, m, rest = re.match(r"(\d+)°(\d+)'([\d.]+)", s).groups()
    return int(d) + int(m) / 60 + float(rest) / 3600


def to_local(lat, lon):
    return (lon - C.ORIGIN[1]) * C.M_LON, (lat - C.ORIGIN[0]) * C.M_LAT


def load_bmp(path):
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / 'v.bmp'
        subprocess.run(['sips', '-s', 'format', 'bmp', str(path), '--out', str(out)], check=True, capture_output=True)
        b = out.read_bytes()
    off = struct.unpack('<I', b[10:14])[0]; w, h = struct.unpack('<ii', b[18:26]); bpp = struct.unpack('<H', b[28:30])[0]
    row = ((bpp * w + 31) // 32) * 4; bottom_up = h > 0; h = abs(h)

    def px(x, y):
        o = off + ((h - 1 - y) if bottom_up else y) * row + x * (bpp // 8)
        return b[o + 2], b[o + 1], b[o]
    return w, h, px


def ctr_unita():
    if not C.CTR_JSON.exists():
        raise SystemExit('dati/ctr.json non trovato: lancia prima tools/ctr_puglia.py --scrivi')
    rows = json.loads(C.CTR_JSON.read_text(encoding='utf-8'))['unita']
    pairs = lambda f: [(f[i], f[i + 1]) for i in range(0, len(f), 2)]
    return [[(pairs(r), g, [pairs(h) for h in inner]) for r, g, inner in units] for _, _, units, _ in rows]


NOTA_TETTI = {
    'generato': 'da tools/earth_tetti.py: non modificare a mano',
    'fonte': 'colori dei tetti delle case di CTR_UNITA presi dalle viste zenitali di Google Earth 3D (08/12/2026)',
    'tetti': '[e, n di un punto dentro la casa, colore, 1 = tetto di coppi a falde] (EARTH_TETTI nel diorama)',
}


def scrivi_tetti(rows):
    """Scrive dati/earth-tetti.json, sei tetti per riga di testo (diff leggibili)."""
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    body = ',\n'.join(','.join(dump(list(r)) for r in rows[i:i + 6]) for i in range(0, len(rows), 6))
    text = '{\n"_nota": ' + json.dumps(NOTA_TETTI, ensure_ascii=False, indent=1) + ',\n"tetti": [\n' + body + '\n]\n}\n'
    json.loads(text)                                      # deve essere JSON valido: altrimenti non si scrive niente
    TETTI_JSON.write_text(text, encoding='utf-8')
    print(f'{TETTI_JSON.relative_to(C.ROOT)} aggiornato')
    C.aggiorna_versioni(C.ROOT)


def main():
    conf = Path(sys.argv[1]); spec = json.loads(conf.read_text())
    views = []
    for v in spec['viste']:
        (x0, y0, la0, lo0), (x1, y1, la1, lo1) = v['punti']
        e0, n0 = to_local(dms(la0), dms(lo0)); e1, n1 = to_local(dms(la1), dms(lo1))
        sx, sy = (e1 - e0) / (x1 - x0), (n0 - n1) / (y1 - y0)
        w, h, px = load_bmp(conf.parent / v['img'])
        views.append(dict(X=lambda e, x0=x0, e0=e0, sx=sx: x0 + (e - e0) / sx, Y=lambda n, y0=y0, n0=n0, sy=sy: y0 + (n0 - n) / sy,
                          w=w, h=h, px=px))
    rows, senza = [], 0
    for units in ctr_unita():
        for ring, _, inner in units:
            ce = sum(x for x, _ in ring) / len(ring); cn = sum(y for _, y in ring) / len(ring)
            # la vista dove la casa sta più vicina al centro dello schermo (meno prospettiva), fuori da barre e pulsanti
            ok = [(math.hypot(v['X'](ce) - v['w'] / 2, v['Y'](cn) - 445), v) for v in views
                  if 20 < v['X'](ce) < v['w'] - 20 and 90 < v['Y'](cn) < 800]
            p = C.interior_point(ring)
            if not ok:
                senza += 1; continue
            v = min(ok, key=lambda t: t[0])[1]
            pix, xs, ys = [], [x for x, _ in ring], [y for _, y in ring]
            e = min(xs)
            while e < max(xs):
                n = min(ys)
                while n < max(ys):
                    if C.inside(ring, e, n) and not any(C.inside(hh, e, n) for hh in inner) and C.edge_dist(ring, e, n) > 0.7:
                        x, y = int(round(v['X'](e))), int(round(v['Y'](n)))
                        if 0 <= x < v['w'] and 72 <= y < 812 and not (x > 1160 and y > 760):
                            pix.append(v['px'](x, y))
                    n += 0.35
                e += 0.35
            lum = lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
            if len(pix) < 6:
                senza += 1; continue
            pix.sort(key=lum)
            chiari = pix[len(pix) // 2: int(len(pix) * 0.9) + 1]
            rgb = [round(sum(c[i] for c in chiari) / len(chiari)) for i in range(3)]
            ombra = sum(1 for c in pix if lum(c) < 70) / len(pix)
            if lum(rgb) < 95 or ombra > 0.55:                      # in ombra: il colore non si legge
                senza += 1; continue
            coppi = sum(1 for c in pix if c[0] - c[2] > 35 and c[0] - c[1] > 18) / len(pix) > 0.35
            # bilanciamento del bianco: le foto di Earth hanno una dominante fredda (le terrazze bianche vengono azzurrine)
            rgb = [min(255, round(rgb[0] * 1.05 + 6)), min(255, round(rgb[1] * 1.02 + 5)), min(255, round(rgb[2] * 0.92 + 3))]
            rows.append((round(p[0], 1), round(p[1], 1), '#%02x%02x%02x' % tuple(rgb), 1 if coppi else 0))
    print(f'{len(rows)} tetti col colore di Earth ({sum(r[3] for r in rows)} di coppi), {senza} senza (in ombra o fuori vista)')
    if '--scrivi' in sys.argv:
        scrivi_tetti(rows)


if __name__ == '__main__':
    main()
