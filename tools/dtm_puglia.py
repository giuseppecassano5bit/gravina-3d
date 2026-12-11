#!/usr/bin/env python3
"""
DTM della Regione Puglia (griglia ASCII a 8 m): analisi in sola lettura (fase 4, blocco 5, 11/12/2026).

Fonte: Regione Puglia, SIT Puglia, «Modello Digitale del Terreno - DTM» (voli 2006–2007, edizione 2008), fogli 454132 e
454143, UTM 33N WGS84 (EPSG:32633 secondo la scheda dei metadati), solo terreno (niente case né alberi). Licenza Italian
Open Data License (IODL 2.0): attribuzione nel README. Gli zip si scaricano da sit.puglia.it e NON vanno nel repository
(stanno nei Download del committente).

Porta le quote nelle coordinate del diorama (origine `GEO.meta.origine`, est/nord in metri come `to_local` di
`genera_dati.py`; la quota «y» del diorama è la quota s.l.m. meno `GEO.meta.quota0`) e le confronta con Copernicus GLO-30
(DSM: comprende tetti e alberi) e coi cigli disegnati a mano. Non scrive in `dati/` né in `src/`: i risultati vanno in
`tools/test/shots/` (fuori da git).

Uso (serve numpy, pyproj, tifffile; per le immagini anche Pillow):
    python3 tools/dtm_puglia.py riepilogo                    # copertura, buchi, sovrapposizione dei fogli, quote nei punti noti
    python3 tools/dtm_puglia.py riepilogo --zip A.zip B.zip  # altri file (di norma ~/Downloads/454132_asc.zip e 454143_asc.zip)
"""
import argparse
import io
import json
import math
import sys
import zipfile
from pathlib import Path

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent
GEO_JSON = ROOT / 'dati' / 'geo.json'
DEM_TIF = ROOT / 'tools' / '.cache' / 'dem' / 'Copernicus_DSM_COG_10_N40_00_E016_00_DEM.tif'
SHOTS = ROOT / 'tools' / 'test' / 'shots'
ZIP_PREDEFINITI = [Path.home() / 'Downloads' / '454132_asc.zip', Path.home() / 'Downloads' / '454143_asc.zip']

EPSG_DTM = 32633                      # dichiarato nella scheda dei metadati ISO (WGS84 / UTM 33N)


# ── Geografia del diorama ─────────────────────────────────────────────────────────────────────────

class Mondo:
    """Conversioni est/nord del diorama ↔ lon/lat ↔ UTM 33N, stesse formule di `to_local` in genera_dati.py."""

    def __init__(self, geo):
        self.geo = geo
        m = geo['meta']
        self.lat0, self.lon0 = m['origine']
        self.quota0 = m['quota0']
        self.area = m['area']                                   # [e0, e1, n0, n1]
        self.m_lat = 111132
        self.m_lon = 111320 * math.cos(math.radians(self.lat0))
        self._t = Transformer.from_crs(4326, EPSG_DTM, always_xy=True)
        self._i = Transformer.from_crs(EPSG_DTM, 4326, always_xy=True)

    def lonlat(self, e, n):
        return self.lon0 + np.asarray(e, float) / self.m_lon, self.lat0 + np.asarray(n, float) / self.m_lat

    def utm(self, e, n):
        return self._t.transform(*self.lonlat(e, n))

    def locale(self, x, y):
        lon, lat = self._i.transform(x, y)
        return (np.asarray(lon) - self.lon0) * self.m_lon, (np.asarray(lat) - self.lat0) * self.m_lat


def carica_geo():
    return json.loads(GEO_JSON.read_text(encoding='utf-8'))


# ── DTM ───────────────────────────────────────────────────────────────────────────────────────────

class Foglio:
    """Un `.asc`: righe dal nord al sud, `xll`/`yll` sono l'angolo sud-ovest della griglia (valori ai centri delle celle)."""

    def __init__(self, nome, testo):
        righe = testo.replace('\r', '').split('\n')
        h = {}
        for r in righe[:6]:
            k, v = r.split()
            h[k.lower()] = float(v.replace(',', '.'))
        self.nome = nome
        self.nx, self.ny = int(h['ncols']), int(h['nrows'])
        self.xll, self.yll, self.cs = h['xllcorner'], h['yllcorner'], h['cellsize']
        z = np.array(' '.join(righe[6:]).replace(',', '.').split(), dtype=float)
        if z.size != self.nx * self.ny:
            sys.exit(f'{nome}: {z.size} valori, attesi {self.nx * self.ny}')
        z = z.reshape(self.ny, self.nx)
        self.nodata = int((z == h['nodata_value']).sum())
        z[z == h['nodata_value']] = np.nan
        self.z = z
        self.x1, self.y1 = self.xll + self.nx * self.cs, self.yll + self.ny * self.cs

    def at(self, x, y):
        """Quota (m s.l.m.) per interpolazione bilineare tra i centri delle celle; NaN fuori o vicino ai buchi."""
        x, y = np.asarray(x, float), np.asarray(y, float)
        c = (x - self.xll) / self.cs - 0.5
        r = (self.y1 - y) / self.cs - 0.5
        ok = (c >= 0) & (r >= 0) & (c <= self.nx - 1) & (r <= self.ny - 1)
        c, r = np.where(ok, c, 0), np.where(ok, r, 0)
        c0, r0 = np.minimum(np.floor(c).astype(int), self.nx - 2), np.minimum(np.floor(r).astype(int), self.ny - 2)
        fc, fr = c - c0, r - r0
        z = self.z
        v = (z[r0, c0] * (1 - fr) * (1 - fc) + z[r0, c0 + 1] * (1 - fr) * fc
             + z[r0 + 1, c0] * fr * (1 - fc) + z[r0 + 1, c0 + 1] * fr * fc)
        return np.where(ok, v, np.nan)

    def margine(self, x, y):
        """Distanza (m) dal bordo del foglio: serve a scegliere il foglio migliore dove si sovrappongono."""
        return np.minimum.reduce([np.asarray(x) - self.xll, self.x1 - np.asarray(x), np.asarray(y) - self.yll, self.y1 - np.asarray(y)])


class DTM:
    def __init__(self, fogli):
        self.fogli = fogli

    def at_utm(self, x, y):
        """Quota nel punto UTM; dove i fogli si sovrappongono vince quello con più margine."""
        x, y = np.asarray(x, float), np.asarray(y, float)
        out = np.full(np.broadcast(x, y).shape, np.nan)
        best = np.full(out.shape, -np.inf)
        for f in self.fogli:
            v, m = f.at(x, y), f.margine(x, y)
            usa = ~np.isnan(v) & (m > best)
            out, best = np.where(usa, v, out), np.where(usa, m, best)
        return out


def leggi_fogli(percorsi):
    fogli = []
    for p in map(Path, percorsi):
        if not p.is_file():
            sys.exit(f'manca {p}')
        if p.suffix == '.zip':
            with zipfile.ZipFile(p) as z:
                asc = [n for n in z.namelist() if n.lower().endswith('.asc')]
                if len(asc) != 1:
                    sys.exit(f'{p}: attesi un solo .asc, trovati {asc}')
                fogli.append(Foglio(asc[0], io.TextIOWrapper(io.BytesIO(z.read(asc[0])), encoding='latin-1').read()))
        else:
            fogli.append(Foglio(p.name, p.read_text(encoding='latin-1')))
    return DTM(fogli)


# ── Copernicus GLO-30 (stessa lettura di load_dem in genera_dati.py) ──────────────────────────────

class Copernicus:
    def __init__(self, mondo):
        import tifffile
        if not DEM_TIF.is_file():
            sys.exit(f'manca la tessera Copernicus {DEM_TIF} (la scarica tools/genera_dati.py)')
        with tifffile.TiffFile(DEM_TIF) as tf:
            page = tf.pages[0]
            self.z = page.asarray().astype(np.float64)
            self.sx, self.sy = page.tags['ModelPixelScaleTag'].value[:2]
            self.lon0, self.lat0 = page.tags['ModelTiepointTag'].value[3:5]
        self.mondo = mondo

    def at(self, e, n):
        lon, lat = self.mondo.lonlat(e, n)
        r, c = (self.lat0 - lat) / self.sy - 0.5, (lon - self.lon0) / self.sx - 0.5      # centri dei pixel (PixelIsArea)
        r0, c0 = np.floor(r).astype(int), np.floor(c).astype(int)
        fr, fc = r - r0, c - c0
        z = self.z
        return (z[r0, c0] * (1 - fr) * (1 - fc) + z[r0, c0 + 1] * (1 - fr) * fc
                + z[r0 + 1, c0] * fr * (1 - fc) + z[r0 + 1, c0 + 1] * fr * fc)


# ── Campionamento nelle coordinate del diorama ────────────────────────────────────────────────────

def dtm_locale(mondo, dtm, e, n):
    """Quota DTM (m s.l.m.) nel punto (e, n) del diorama."""
    x, y = mondo.utm(e, n)
    return dtm.at_utm(x, y)


def punti_noti(geo):
    """Punti del diorama con un nome (est, nord): origine e landmark principali."""
    ponte = geo['bridges'][0]
    return [('Cattedrale (origine)', 0.0, 0.0), ('Belvedere della Cattedrale', -27.0, 19.0),
            ('Testata est del Ponte Acquedotto', ponte[0], ponte[1]), ('Testata ovest del Ponte Acquedotto', ponte[2], ponte[3])]


# ── Comandi ───────────────────────────────────────────────────────────────────────────────────────

def cmd_riepilogo(args):
    geo = carica_geo()
    mondo = Mondo(geo)
    dtm = leggi_fogli(args.zip)
    print(f'Origine del diorama: lat {mondo.lat0}, lon {mondo.lon0}; quota0 {mondo.quota0} m; sistema EPSG:{EPSG_DTM}')
    print(f'Cattedrale in UTM 33N: {tuple(round(float(v), 1) for v in mondo.utm(0, 0))}')
    for f in dtm.fogli:
        v = f.z[~np.isnan(f.z)]
        print(f'\nFoglio {f.nome}: {f.nx}×{f.ny} celle da {f.cs:g} m, x {f.xll:.1f}…{f.x1:.1f}, y {f.yll:.1f}…{f.y1:.1f}')
        print(f'  quote {v.min():.1f}…{v.max():.1f} m (media {v.mean():.1f}); buchi NODATA {f.nodata}')
        e, n = mondo.locale([f.xll, f.x1, f.x1, f.xll], [f.yll, f.yll, f.y1, f.y1])
        print(f'  angoli nel diorama (e, n): {[(round(float(a)), round(float(b))) for a, b in zip(e, n)]}')
    a = dtm.fogli
    if len(a) == 2:
        x0, x1 = max(a[0].xll, a[1].xll), min(a[0].x1, a[1].x1)
        y0, y1 = max(a[0].yll, a[1].yll), min(a[0].y1, a[1].y1)
        if x1 > x0 and y1 > y0:
            gx, gy = np.meshgrid(np.arange(x0 + 4, x1 - 4, 8.0), np.arange(y0 + 4, y1 - 4, 8.0))
            d = a[0].at(gx, gy) - a[1].at(gx, gy)
            d = d[~np.isnan(d)]
            print(f'\nSovrapposizione dei due fogli: {x1 - x0:.0f} × {y1 - y0:.0f} m, {d.size} punti, differenza media {d.mean():+.2f} m, '
                  f'scarto tipico {d.std():.2f} m, massimo {np.abs(d).max():.2f} m')
    e0, e1, n0, n1 = mondo.area
    print('\nCopertura dell\'area del diorama (est ' f'{e0}…{e1}, nord {n0}…{n1}):')
    ge, gn = np.meshgrid(np.arange(e0, e1 + 1, 20.0), np.arange(n0, n1 + 1, 20.0))
    z = dtm_locale(mondo, dtm, ge, gn)
    ok = ~np.isnan(z)
    print(f'  {ok.mean() * 100:.0f}% dell\'area ha una quota DTM; nord coperto da {gn[ok].min():.0f} a {gn[ok].max():.0f}, '
          f'est da {ge[ok].min():.0f} a {ge[ok].max():.0f}')
    print('\nQuote nei punti noti (m s.l.m.; «y diorama» = quota − quota0):')
    cop = Copernicus(mondo)
    for nome, e, n in punti_noti(geo):
        q = float(dtm_locale(mondo, dtm, e, n))
        c = float(cop.at(e, n))
        print(f'  {nome:38s} DTM {q:7.1f} (y {q - mondo.quota0:+6.1f})   Copernicus {c:7.1f} (y {c - mondo.quota0:+6.1f})')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[1], formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    for nome, fn in (('riepilogo', cmd_riepilogo),):
        p = sub.add_parser(nome)
        p.add_argument('--zip', nargs='+', default=ZIP_PREDEFINITI, help='zip (o .asc) del DTM; di norma i due fogli nei Download')
        p.set_defaults(fn=fn)
    args = ap.parse_args()
    args.fn(args)


if __name__ == '__main__':
    main()
