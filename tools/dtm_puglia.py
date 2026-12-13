#!/usr/bin/env python3
"""
DTM della Regione Puglia (griglia ASCII a 8 m): analisi in sola lettura (fase 4, blocco 5, 11/12/2026).

Fonte: Regione Puglia, SIT Puglia, «Modello Digitale del Terreno - DTM» (voli 2006–2007, edizione 2008), fogli 454131,
454132, 454143 e 454144, UTM 33N WGS84 (EPSG:32633 secondo la scheda dei metadati), solo terreno (niente case né alberi). Licenza Italian
Open Data License (IODL 2.0): attribuzione nel README. Gli zip si scaricano da sit.puglia.it e NON vanno nel repository
(stanno nei Download del committente).

Porta le quote nelle coordinate del diorama (origine `GEO.meta.origine`, est/nord in metri come `to_local` di
`genera_dati.py`; la quota «y» del diorama è la quota s.l.m. meno `GEO.meta.quota0`) e le confronta con Copernicus GLO-30
(DSM: comprende tetti e alberi) e coi cigli disegnati a mano. Non scrive in `dati/` né in `src/`: i risultati vanno in
`tools/test/shots/` (fuori da git).

Uso (serve numpy, pyproj, tifffile; per le immagini anche Pillow):
    python3 tools/dtm_puglia.py riepilogo                    # copertura, buchi, sovrapposizione dei fogli, quote nei punti noti
    python3 tools/dtm_puglia.py riepilogo --zip A.zip B.zip  # altri file (di norma ~/Downloads/<foglio>_asc.zip, fogli di tools/fogli_puglia.py)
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
import fogli_puglia                                 # fase 4, blocco 8: i fogli attivi in un posto solo
ZIP_PREDEFINITI = fogli_puglia.zip_dtm()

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


RIGHE = []                           # tutto ciò che si stampa finisce anche nel rapporto in tools/test/shots/


def out(*a, **k):
    if k.get('file') is None:
        RIGHE.append(' '.join(str(x) for x in a))
    print(*a, **k)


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
        """Quota nel punto UTM; dove i fogli si sovrappongono è la media pesata sulla distanza dal bordo (niente cucitura)."""
        x, y = np.asarray(x, float), np.asarray(y, float)
        somma = np.zeros(np.broadcast(x, y).shape)
        peso = np.zeros(somma.shape)
        for f in self.fogli:
            v, m = f.at(x, y), np.maximum(f.margine(x, y), 0) + 1.0
            ok = ~np.isnan(v)
            somma += np.where(ok, v * m, 0)
            peso += np.where(ok, m, 0)
        return np.where(peso > 0, somma / np.where(peso > 0, peso, 1), np.nan)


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
    out(f'Origine del diorama: lat {mondo.lat0}, lon {mondo.lon0}; quota0 {mondo.quota0} m; sistema EPSG:{EPSG_DTM}')
    out(f'Cattedrale in UTM 33N: {tuple(round(float(v), 1) for v in mondo.utm(0, 0))}')
    for f in dtm.fogli:
        v = f.z[~np.isnan(f.z)]
        out(f'\nFoglio {f.nome}: {f.nx}×{f.ny} celle da {f.cs:g} m, x {f.xll:.1f}…{f.x1:.1f}, y {f.yll:.1f}…{f.y1:.1f}')
        out(f'  quote {v.min():.1f}…{v.max():.1f} m (media {v.mean():.1f}); buchi NODATA {f.nodata}')
        e, n = mondo.locale([f.xll, f.x1, f.x1, f.xll], [f.yll, f.yll, f.y1, f.y1])
        out(f'  angoli nel diorama (e, n): {[(round(float(a)), round(float(b))) for a, b in zip(e, n)]}')
    from itertools import combinations
    out('\nSovrapposizioni fra i fogli:')
    for a, b in combinations(dtm.fogli, 2):
        x0, x1 = max(a.xll, b.xll), min(a.x1, b.x1)
        y0, y1 = max(a.yll, b.yll), min(a.y1, b.y1)
        if x1 - x0 < 16 or y1 - y0 < 16:
            out(f'  {a.nome} e {b.nome}: non si sovrappongono')
            continue
        gx, gy = np.meshgrid(np.arange(x0 + 4, x1 - 4, 8.0), np.arange(y0 + 4, y1 - 4, 8.0))
        d = a.at(gx, gy) - b.at(gx, gy)
        d = d[~np.isnan(d)]
        out(f'  {a.nome} e {b.nome}: {x1 - x0:.0f} × {y1 - y0:.0f} m, {d.size} punti, differenza media {d.mean():+.2f} m, '
            f'scarto tipico {d.std():.2f} m, massimo {np.abs(d).max():.2f} m')
    e0, e1, n0, n1 = mondo.area
    out('\nCopertura dell\'area del diorama (est ' f'{e0}…{e1}, nord {n0}…{n1}):')
    ge, gn = np.meshgrid(np.arange(e0, e1 + 1, 20.0), np.arange(n0, n1 + 1, 20.0))
    z = dtm_locale(mondo, dtm, ge, gn)
    ok = ~np.isnan(z)
    out(f'  {ok.mean() * 100:.0f}% dell\'area ha una quota DTM; nord coperto da {gn[ok].min():.0f} a {gn[ok].max():.0f}, '
          f'est da {ge[ok].min():.0f} a {ge[ok].max():.0f}')
    for z in geo['meta']['elenco_zolle']:
        e, n = np.meshgrid(np.arange(z['box'][0], z['box'][1] + 1, 10.0), np.arange(z['box'][2], z['box'][3] + 1, 10.0))
        out(f"  zolla {z['id']:11s} {100 * np.isfinite(dtm_locale(mondo, dtm, e, n)).mean():5.1f}% coperta{' (tracciato compresso: le quote vere sono altrove)' if z['scala'] == 'compressa' else ''}")
    out('\nQuote nei punti noti (m s.l.m.; «y diorama» = quota − quota0):')
    cop = Copernicus(mondo)
    for nome, e, n in punti_noti(geo):
        q = float(dtm_locale(mondo, dtm, e, n))
        c = float(cop.at(e, n))
        out(f'  {nome:38s} DTM {q:7.1f} (y {q - mondo.quota0:+6.1f})   Copernicus {c:7.1f} (y {c - mondo.quota0:+6.1f})')

# ── Dati del diorama: uso del suolo, torrente ─────────────────────────────────────────────────────

ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
COVER = {'campagna': 0, 'citta': 1, 'parco': 2, 'bosco': 3, 'campo': 4, 'uliveto': 5, 'industria': 6, 'cimitero': 7, 'sport': 8,
         'piazza': 9, 'macchia': 10, 'cava': 11, 'querce': 12, 'bruciato': 13, 'fitto': 14, 'roccia': 15, 'vigna': 16, 'filari': 17}
VEGETATI = [COVER[k] for k in ('parco', 'bosco', 'uliveto', 'macchia', 'querce', 'fitto', 'vigna', 'filari')]


def interi(stringa):
    """Decodifica `varint` di genera_dati.py (5 bit per carattere, zigzag)."""
    lut = {c: i for i, c in enumerate(ALFABETO)}
    out_, v, mul = [], 0, 1
    for ch in stringa:
        c = lut[ch]
        v += (c & 31) * mul
        mul *= 32
        if not c & 32:
            out_.append(-(v + 1) // 2 if v % 2 else v // 2)
            v, mul = 0, 1
    return out_


class Suolo:
    """`GEO.cover`: uso del suolo a 15 m, righe dal sud (stessa lettura di Terrain in terreno.js)."""

    def __init__(self, geo):
        c = geo['cover']
        v = interi(c['dati'])
        self.g = np.concatenate([np.full(r, k, np.uint8) for k, r in zip(v[0::2], v[1::2])]).reshape(c['ny'], c['nx'])
        self.passo, self.e0, self.n0 = c['passo'], geo['meta']['area'][0], geo['meta']['area'][2]

    def at(self, e, n):
        i = np.clip(np.floor((np.asarray(e) - self.e0) / self.passo).astype(int), 0, self.g.shape[1] - 1)
        j = np.clip(np.floor((np.asarray(n) - self.n0) / self.passo).astype(int), 0, self.g.shape[0] - 1)
        return self.g[j, i]


def dist_polilinea(e, n, flat):
    """Distanza (m) di ogni punto dalla polilinea piatta [e0, n0, e1, n1, …]."""
    p = np.array(flat, float).reshape(-1, 2)
    a, b = p[:-1], p[1:]
    d = np.full(np.shape(e), np.inf)
    for (ax, ay), (bx, by) in zip(a, b):
        vx, vy = bx - ax, by - ay
        t = np.clip(((e - ax) * vx + (n - ay) * vy) / max(vx * vx + vy * vy, 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(e - (ax + t * vx), n - (ay + t * vy)))
    return d


# ── Confronto DTM ↔ Copernicus ────────────────────────────────────────────────────────────────────

class Confronto:
    """Griglia comune a 10 m sull'area del diorama: quote DTM e Copernicus (m s.l.m.), uso del suolo, distanza dal torrente."""

    PASSO = 10.0

    def __init__(self, mondo, dtm, cop, geo):
        e0, e1, n0, n1 = mondo.area
        self.E = np.arange(e0, e1 + 1, self.PASSO)
        self.N = np.arange(n0, n1 + 1, self.PASSO)
        self.ge, self.gn = np.meshgrid(self.E, self.N)
        self.dtm = dtm_locale(mondo, dtm, self.ge, self.gn)
        self.cop = cop.at(self.ge, self.gn)
        self.delta = self.cop - self.dtm                           # DSM − DTM: positivo dove Copernicus vede case e alberi
        self.suolo = Suolo(geo).at(self.ge, self.gn)
        self.fiume = dist_polilinea(self.ge, self.gn, geo['river'])
        gy, gx = np.gradient(self.dtm, self.PASSO)
        self.pend = np.hypot(gx, gy)                               # pendenza del DTM (m/m)
        self.valido = ~np.isnan(self.dtm)

    def zone(self, geo):
        z0 = geo['meta']['z0']
        centro = (self.ge >= z0[0]) & (self.ge <= z0[1]) & (self.gn >= z0[2]) & (self.gn <= z0[3])
        aperta = np.isin(self.suolo, [COVER['campagna'], COVER['campo']]) & (self.pend < 0.05) & (self.fiume > 200)
        return {
            'tutta l\'area con DTM': self.valido,
            'centro storico (z0)': centro,
            'gravina (entro 150 m dal torrente)': self.fiume < 150,
            'città moderna (uso del suolo «città»)': self.suolo == COVER['citta'],
            'vegetazione (parco, bosco, uliveti, macchia…)': np.isin(self.suolo, VEGETATI),
            'terreno aperto (campagna o campo, pendenza < 5%, a più di 200 m dal torrente)': aperta,
        }


def riga_stat(nome, d):
    d = d[~np.isnan(d)]
    if d.size < 20:
        return f'| {nome} | {d.size} | | | | | | |'
    p = np.percentile(d, [10, 50, 90])
    return (f'| {nome} | {d.size} | {d.mean():+.1f} | {p[1]:+.1f} | {p[0]:+.1f} | {p[2]:+.1f} | {d.std():.1f} | '
            f'{(np.abs(d) > 5).mean() * 100:.0f}% |')


def cmd_confronto(args):
    geo = carica_geo()
    mondo = Mondo(geo)
    dtm = leggi_fogli(args.zip)
    cf = Confronto(mondo, dtm, Copernicus(mondo), geo)
    zone = cf.zone(geo)
    out('## Copernicus GLO-30 (DSM) contro DTM Puglia: Δ = Copernicus − DTM, in metri (griglia a 10 m)\n')
    out('| zona | punti | media | mediana | p10 | p90 | scarto tip. | \\|Δ\\| > 5 m |')
    out('|---|---|---|---|---|---|---|---|')
    for nome, m in zone.items():
        out(riga_stat(nome, np.where(m & cf.valido, cf.delta, np.nan)))
    ap = zone[next(k for k in zone if k.startswith('terreno aperto'))] & cf.valido
    out('')
    out('### Offset fisso fra i due modelli (geoide, datum verticale) su terreno aperto\n')
    if ap.sum() < 50:
        out('Troppo pochi punti di terreno aperto con DTM per stimare un offset.')
    else:
        d = cf.delta[ap]
        out(f'- {ap.sum()} punti: media {d.mean():+.2f} m, mediana {np.median(d):+.2f} m, scarto tipico {d.std():.2f} m.')
        a = np.column_stack([np.ones(d.size), cf.ge[ap] / 1000, cf.gn[ap] / 1000])
        coef, *_ = np.linalg.lstsq(a, d, rcond=None)
        res = d - a @ coef
        out(f'- inclinazione sul piano (Δ = a + b·est + c·nord, km): a {coef[0]:+.2f} m, b {coef[1]:+.2f} m/km, c {coef[2]:+.2f} m/km; '
            f'scarto residuo {res.std():.2f} m (prima {d.std():.2f}).')
        out('- mediana per blocchi di 600 m (est × nord), con almeno 30 punti:')
        blocchi = []
        for e in np.arange(cf.E[0], cf.E[-1], 600):
            for n in np.arange(cf.N[0], cf.N[-1], 600):
                m = ap & (cf.ge >= e) & (cf.ge < e + 600) & (cf.gn >= n) & (cf.gn < n + 600)
                if m.sum() >= 30:
                    blocchi.append((e, n, float(np.median(cf.delta[m])), int(m.sum())))
        for e, n, v, k in blocchi:
            out(f'  - est {e:+.0f}…{e + 600:+.0f}, nord {n:+.0f}…{n + 600:+.0f}: {v:+.2f} m ({k} punti)')
        if blocchi:
            vs = np.array([b[2] for b in blocchi])
            out(f'- mediane dei blocchi: da {vs.min():+.2f} a {vs.max():+.2f} m (media {vs.mean():+.2f}): '
                f'{"offset costante" if vs.max() - vs.min() < 1.5 else "l\'offset cambia nello spazio"}.')
    out('')
    out('### Spostamento planimetrico fra i due modelli (ricerca del miglior allineamento)\n')
    box = cf.valido & (cf.fiume < 300) & (cf.ge > -400) & (cf.ge < 500) & (cf.gn > -400) & (cf.gn < 700)
    pts = np.flatnonzero(box.ravel())[::3]
    e, n, z = cf.ge.ravel()[pts], cf.gn.ravel()[pts], cf.dtm.ravel()[pts]

    def rms(de, dn):
        r = Copernicus.at(cf_cop, e + de, n + dn) - z
        return float(np.sqrt(np.mean((r - r.mean()) ** 2)))

    cf_cop = Copernicus(mondo)
    best = min(((rms(de, dn), de, dn) for de in range(-40, 41, 5) for dn in range(-40, 41, 5)))
    fine = min(((rms(de, dn), de, dn) for de in np.arange(best[1] - 5, best[1] + 5.1, 1.0) for dn in np.arange(best[2] - 5, best[2] + 5.1, 1.0)))
    out(f'- {pts.size} punti attorno alla gravina (entro 300 m dal torrente, est −400…500, nord −400…700).')
    out(f'- senza spostamento: scarto tipico di Δ {rms(0, 0):.2f} m; con Copernicus spostato di est {fine[1]:+.0f} m, nord {fine[2]:+.0f} m: {fine[0]:.2f} m.')
    out('- Copernicus ha pixel di circa 23 × 30 m e il DTM celle di 8 m: uno spostamento sotto i 5–8 m non è distinguibile da questo confronto.')
    return cf

# ── Il terreno disegnato oggi nel diorama (Terrain.heightAt, via Chromium) ────────────────────────

class Lotto:
    """Raccoglie punti (est, nord) con un nome e li misura nel diorama in un'unica apertura di Chromium (~30 s).
    Il risultato sta in tools/.cache (fuori da git), chiave = i punti: con `--rifai` si rimisura, per esempio dopo aver
    cambiato il terreno."""

    def __init__(self):
        self.parti, self.fette, self.tot = [], {}, 0
        self.y = None

    def aggiungi(self, nome, e, n):
        e, n = np.ravel(e).astype(float), np.ravel(n).astype(float)
        self.fette[nome] = slice(self.tot, self.tot + e.size)
        self.parti.append(np.column_stack([e, n]))
        self.tot += e.size

    def esegui(self, rifai=False):
        import hashlib
        import subprocess
        import tempfile
        pts = np.round(np.concatenate(self.parti), 2)
        chiave = hashlib.sha1(pts.tobytes()).hexdigest()[:12]
        cache = ROOT / 'tools' / '.cache' / f'dtm-diorama-{chiave}.json'
        if cache.is_file() and not rifai:
            self.y = np.array(json.loads(cache.read_text()))
            return
        out(f'misuro {len(pts)} punti nel diorama (Chromium, circa 30 s)…', file=sys.stderr)
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / 'punti.json', Path(tmp) / 'quote.json'
            a.write_text(json.dumps(pts.tolist()))
            subprocess.run(['node', 'terreno-diorama.mjs', str(a), str(b)], cwd=ROOT / 'tools' / 'test', check=True, stdout=subprocess.DEVNULL)
            self.y = np.array(json.loads(b.read_text()))
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(self.y.tolist()))

    def y_di(self, nome):
        return self.y[self.fette[nome]]


def ricampiona(flat, passo):
    """Punti ogni `passo` m lungo la polilinea piatta, con la tangente (versore) in ogni punto."""
    p = np.array(flat, float).reshape(-1, 2)
    seg = np.diff(p, axis=0)
    lun = np.hypot(seg[:, 0], seg[:, 1])
    cum = np.concatenate([[0], np.cumsum(lun)])
    t = np.arange(0, cum[-1], passo)
    k = np.clip(np.searchsorted(cum, t, side='right') - 1, 0, len(seg) - 1)
    f = (t - cum[k]) / np.maximum(lun[k], 1e-9)
    pts = p[k] + seg[k] * f[:, None]
    tang = seg[k] / np.maximum(lun[k], 1e-9)[:, None]
    return pts, tang


S_PROFILO = np.arange(-80.0, 80.1, 4.0)           # m dal ciglio disegnato lungo la normale; > 0 verso il torrente
PENDENZA_CIGLIO = 0.25                            # il ciglio vero è il primo punto, dall'altopiano, che scende più del 25%


class Cigli:
    """Profili trasversali ai due cigli disegnati (`GEO.rims`) e posizione del ciglio nel DTM e in Copernicus."""

    def __init__(self, geo, mondo, dtm, cop, lotto):
        self.lati = {}
        for lato in ('east', 'west'):
            pts, tang = ricampiona(geo['rims'][lato], 15)
            nor = np.column_stack([-tang[:, 1], tang[:, 0]])
            piu = dist_polilinea(pts[:, 0] + 3 * nor[:, 0], pts[:, 1] + 3 * nor[:, 1], geo['river'])
            meno = dist_polilinea(pts[:, 0] - 3 * nor[:, 0], pts[:, 1] - 3 * nor[:, 1], geo['river'])
            nor = np.where((piu < meno)[:, None], nor, -nor)                   # la normale guarda il torrente
            ge = pts[:, [0]] + S_PROFILO[None, :] * nor[:, [0]]
            gn = pts[:, [1]] + S_PROFILO[None, :] * nor[:, [1]]
            d = dtm_locale(mondo, dtm, ge, gn)
            c = cop.at(ge, gn)
            lotto.aggiungi(lato, ge, gn)
            self.lati[lato] = dict(pts=pts, ge=ge, gn=gn, dtm=d, cop=c)

    @staticmethod
    def ciglio(z, soglia=PENDENZA_CIGLIO):
        """Per ogni riga di quote (dall'altopiano al torrente) la distanza `s` dove la discesa supera `soglia`; NaN se non c'è
        o se il profilo è già ripido al primo passo (il ciglio vero è più indietro di quanto il profilo arrivi)."""
        pen = np.diff(z, axis=1) / (S_PROFILO[1] - S_PROFILO[0])
        out_ = np.full(len(z), np.nan)
        for i, r in enumerate(pen):
            k = np.flatnonzero(r < -soglia)
            if k.size and k[0] > 0 and not np.isnan(z[i]).any():
                out_[i] = S_PROFILO[k[0]]
        return out_

    def calcola(self, lotto, quota0):
        for lato, d in self.lati.items():
            d['y_di'] = lotto.y_di(lato).reshape(d['ge'].shape)
            d['s_dtm'] = self.ciglio(d['dtm'])
            d['s_cop'] = self.ciglio(d['cop'])
            d['s_par'] = self.ciglio(d['dtm'], 0.5)
            k0 = int(np.argmin(np.abs(S_PROFILO)))
            k_in = int(np.argmin(np.abs(S_PROFILO + 40)))
            d['dtm_rim'] = d['dtm'][:, k0] - quota0                           # il DTM dove sta il ciglio disegnato
            d['dtm_in'] = d['dtm'][:, k_in] - quota0                          # il DTM 40 m dentro l'altopiano
            d['di_rim'] = d['y_di'][:, k0]
            d['di_in'] = d['y_di'][:, k_in]


def riga_dist(nome, v, fmt='{:+.1f}'):
    v = np.asarray(v, float)
    v = v[~np.isnan(v)]
    if v.size < 3:
        return f'| {nome} | {v.size} | | | | |'
    p = np.percentile(v, [10, 50, 90])
    return f'| {nome} | {v.size} | ' + ' | '.join(fmt.format(x) for x in (v.mean(), p[1], p[0], p[2])) + ' |'


FASCE_NORD = [(-2300, -300, 'a sud di nord −300 (Fondovico e oltre)'), (-300, 0, 'nord −300…0'), (0, 300, 'nord 0…300 (Cattedrale, ponte)'),
              (300, 650, 'nord 300…650'), (650, 1000, 'nord 650…1000')]


def rapporto_cigli(cg, quota0):
    out('## Cigli disegnati a mano (`GEO.rims`) contro il DTM\n')
    out('Profili ogni 15 m lungo il ciglio, ortogonali, da 80 m dentro l\'altopiano a 80 m verso il torrente. Il «ciglio nel DTM» è il primo '
        f'punto, dall\'altopiano, dove il terreno scende più del {PENDENZA_CIGLIO * 100:.0f}% (passo 4 m). Distanze `s` in metri, positive verso il torrente: '
        's > 0 vuol dire che il ciglio vero sta più verso il canyon di quello disegnato.\n')
    for lato, nome in (('east', 'Sponda della città (ciglio est)'), ('west', 'Sponda di Botromagno (ciglio ovest)')):
        d = cg.lati[lato]
        n = d['pts'][:, 1]
        out(f'### {nome}\n')
        out('| tratto | profili | media | mediana | p10 | p90 |')
        out('|---|---|---|---|---|---|')
        for a, b, tit in FASCE_NORD:
            m = (n >= a) & (n < b)
            if m.sum():
                out(riga_dist(f'{tit}: ciglio DTM, s (m)', d['s_dtm'][m]))
        out(riga_dist('tutto: ciglio DTM (discesa > 25%), s (m)', d['s_dtm']))
        out(riga_dist('tutto: inizio parete DTM (discesa > 50%), s (m)', d['s_par']))
        out(riga_dist('tutto: ciglio Copernicus (discesa > 25%), s (m)', d['s_cop']))
        out(f'| profili senza ciglio determinabile (già ripidi a 80 m dentro, o senza discesa) | {int(np.isnan(d["s_dtm"]).sum())} di {len(d["s_dtm"])} | | | | |')
        out('')
        out('| quote (m rispetto a quota0) | profili | media | mediana | p10 | p90 |')
        out('|---|---|---|---|---|---|')
        out(riga_dist('DTM sul ciglio disegnato', d['dtm_rim']))
        out(riga_dist('diorama sul ciglio disegnato', d['di_rim']))
        out(riga_dist('diorama − DTM sul ciglio', d['di_rim'] - d['dtm_rim']))
        out(riga_dist('DTM 40 m dentro l\'altopiano', d['dtm_in']))
        out(riga_dist('diorama 40 m dentro l\'altopiano', d['di_in']))
        out(riga_dist('diorama − DTM a 40 m dentro', d['di_in'] - d['dtm_in']))
        out('')


def rapporto_torrente(geo, mondo, dtm, cop, quota0):
    p = np.array(geo['river'], float).reshape(-1, 2)
    ry = np.array(geo['riverY'], float)
    ang = np.linspace(0, 2 * math.pi, 9)[:-1]
    ge = p[:, [0]] + 12 * np.r_[0, np.cos(ang)][None, :]
    gn = p[:, [1]] + 12 * np.r_[0, np.sin(ang)][None, :]
    d = dtm_locale(mondo, dtm, ge, gn)
    c = cop.at(ge, gn)
    fondo_d = np.where(np.isnan(d).all(axis=1), np.nan, np.nanmin(np.where(np.isnan(d), np.inf, d), axis=1)) - quota0
    fondo_c = c.min(axis=1) - quota0
    out('## Letto del torrente: `GEO.riverY` contro il DTM\n')
    out('Per ogni vertice del torrente, il punto più basso entro 12 m. `riverY` è il letto che il diorama usa (dal DSM Copernicus, sempre in discesa '
        'verso sud). Differenze = disegnato − DTM.\n')
    out('| tratto | vertici | media | mediana | p10 | p90 |')
    out('|---|---|---|---|---|---|')
    n = p[:, 1]
    for a, b, tit in FASCE_NORD + [(1000, 1700, 'nord 1000…1700 (Capotenda)')]:
        m = (n >= a) & (n < b)
        if m.sum():
            out(riga_dist(f'{tit}: riverY − DTM', (ry - fondo_d)[m]))
    out(riga_dist('tutto: riverY − DTM', ry - fondo_d))
    out(riga_dist('tutto: Copernicus − DTM (fondo)', fondo_c - fondo_d))
    out('')


def punti_sensibili(geo):
    ponte = geo['bridges'][0]
    pts = [('Cattedrale (origine)', 0.0, 0.0), ('Belvedere della Cattedrale', -27.0, 19.0),
           ('Ponte: testata est', ponte[0], ponte[1]), ('Ponte: testata ovest', ponte[2], ponte[3]),
           ('Ponte: metà campata', (ponte[0] + ponte[2]) / 2, (ponte[1] + ponte[3]) / 2)]
    w = np.array(geo['walls'][0], float).reshape(-1, 2)
    for i, (e, n) in enumerate(w, 1):
        pts.append((f'Muraglione, vertice {i}', float(e), float(n)))
    return pts


def rapporto_punti(geo, mondo, dtm, cop, lotto):
    out('## Punti sensibili: DTM, Copernicus e terreno disegnato\n')
    out('Quote in metri rispetto a `quota0`. «Intorno» = minimo e massimo del DTM entro 20 m; pendenza = massima del DTM entro 12 m.\n')
    out('| punto | est, nord | DTM | Copernicus | diorama | diorama − DTM | intorno DTM (min…max) | pendenza max | dal ciglio disegnato |')
    out('|---|---|---|---|---|---|---|---|---|')
    ang = np.linspace(0, 2 * math.pi, 17)[:-1]
    for k, (nome, e, n) in enumerate(punti_sensibili(geo)):
        q = float(dtm_locale(mondo, dtm, e, n)) - mondo.quota0
        c = float(cop.at(e, n)) - mondo.quota0
        di = float(lotto.y_di('punti')[k])
        raggi = [(r * np.cos(ang), r * np.sin(ang)) for r in (6, 12, 20)]
        z20 = np.concatenate([dtm_locale(mondo, dtm, e + dx, n + dy) for dx, dy in raggi]) - mondo.quota0
        z12 = dtm_locale(mondo, dtm, e + 12 * np.cos(ang), n + 12 * np.sin(ang))
        pend = np.nanmax(np.abs(z12 - float(dtm_locale(mondo, dtm, e, n)))) / 12 if not np.isnan(z12).all() else float('nan')
        dr = min(float(dist_polilinea(np.array([e]), np.array([n]), geo['rims'][l])[0]) for l in ('east', 'west'))
        out(f'| {nome} | {e:+.0f}, {n:+.0f} | {q:+.1f} | {c:+.1f} | {di:+.1f} | {di - q:+.1f} | {np.nanmin(z20):+.1f}…{np.nanmax(z20):+.1f} | '
            f'{pend * 100:.0f}% | {dr:.0f} m |')
    out('')


GRIGLIA_E = np.arange(-420.0, 520.1, 10.0)        # il centro storico e la gravina, per la mappa delle differenze col diorama
GRIGLIA_N = np.arange(-450.0, 700.1, 10.0)
PROFILI = [('Ponte Acquedotto', 297.0), ('Sotto la Cattedrale e il belvedere', 5.0), ('Muraglioni del Fondovico', -190.0), ('Piaggio', 120.0)]
PROFILO_E = np.arange(-320.0, 160.1, 2.0)


class Profili:
    def __init__(self, geo, mondo, dtm, cop, lotto):
        self.dati = {}
        for nome, n in PROFILI:
            ge, gn = PROFILO_E, np.full(PROFILO_E.shape, n)
            lotto.aggiungi('prof:' + nome, ge, gn)
            self.dati[nome] = dict(n=n, e=ge, dtm=dtm_locale(mondo, dtm, ge, gn) - mondo.quota0, cop=cop.at(ge, gn) - mondo.quota0)

    def calcola(self, lotto, geo):
        for nome, d in self.dati.items():
            d['di'] = lotto.y_di('prof:' + nome)
            d['rims'] = {}
            for lato in ('east', 'west'):
                p = np.array(geo['rims'][lato], float).reshape(-1, 2)
                x = []
                for (a, b), (c, e) in zip(p[:-1], p[1:]):
                    if (b - d['n']) * (e - d['n']) <= 0 and b != e:
                        x.append(a + (c - a) * (d['n'] - b) / (e - b))
                d['rims'][lato] = x
            r = np.array(geo['river'], float).reshape(-1, 2)
            xs = [a + (c - a) * (d['n'] - b) / (e - b) for (a, b), (c, e) in zip(r[:-1], r[1:]) if (b - d['n']) * (e - d['n']) <= 0 and b != e]
            d['torrente'] = xs

    def rapporto(self):
        out('## Profili trasversali (est → ovest-est a nord fisso)\n')
        out('Quote in metri rispetto a `quota0`; differenze «diorama − DTM» e «Copernicus − DTM» sul tratto con DTM.\n')
        out('| profilo | nord | DTM min…max | diorama min…max | Copernicus min…max | diorama − DTM: media, max | Copernicus − DTM: media, max | ciglio est / ovest disegnati (est) | torrente (est) |')
        out('|---|---|---|---|---|---|---|---|---|')
        for nome, d in self.dati.items():
            ok = ~np.isnan(d['dtm'])
            dd, cc = (d['di'] - d['dtm'])[ok], (d['cop'] - d['dtm'])[ok]
            f = lambda a: f'{np.nanmin(a):+.1f}…{np.nanmax(a):+.1f}'
            re_, rw = d['rims']['east'], d['rims']['west']
            out(f'| {nome} | {d["n"]:+.0f} | {f(d["dtm"])} | {f(d["di"][ok])} | {f(d["cop"][ok])} | {dd.mean():+.1f}, {dd[np.argmax(np.abs(dd))]:+.1f} | '
                f'{cc.mean():+.1f}, {cc[np.argmax(np.abs(cc))]:+.1f} | {", ".join(f"{x:+.0f}" for x in re_) or "—"} / {", ".join(f"{x:+.0f}" for x in rw) or "—"} | '
                f'{", ".join(f"{x:+.0f}" for x in d["torrente"]) or "—"} |')
        out('')
        for nome, d in self.dati.items():
            out(f'**{nome}** (nord {d["n"]:+.0f}), ogni 20 m, da ovest a est — est: DTM / diorama / Copernicus')
            ok = np.arange(0, len(d['e']), 10)
            out('`' + ' '.join(f'{d["e"][i]:+.0f}:{d["dtm"][i]:+.0f}/{d["di"][i]:+.0f}/{d["cop"][i]:+.0f}' for i in ok if not np.isnan(d['dtm'][i])) + '`')
            out('')


def cmd_cigli(args):
    geo = carica_geo()
    mondo = Mondo(geo)
    dtm = leggi_fogli(args.zip)
    cop = Copernicus(mondo)
    lotto = Lotto()
    cg = Cigli(geo, mondo, dtm, cop, lotto)
    pr = Profili(geo, mondo, dtm, cop, lotto)
    lotto.aggiungi('punti', [e for _, e, _ in punti_sensibili(geo)], [n for _, _, n in punti_sensibili(geo)])
    gE, gN = np.meshgrid(GRIGLIA_E, GRIGLIA_N)
    lotto.aggiungi('griglia', gE, gN)
    lotto.esegui(args.rifai)
    cg.calcola(lotto, mondo.quota0)
    pr.calcola(lotto, geo)
    rapporto_cigli(cg, mondo.quota0)
    rapporto_torrente(geo, mondo, dtm, cop, mondo.quota0)
    rapporto_punti(geo, mondo, dtm, cop, lotto)
    pr.rapporto()
    return cg, pr, lotto

# ── Immagini (numpy + Pillow) ─────────────────────────────────────────────────────────────────────

class Vista:
    """Finestra sul diorama: est/nord → pixel (nord in alto), `ppm` pixel per metro."""

    def __init__(self, e0, e1, n0, n1, ppm):
        self.e0, self.e1, self.n0, self.n1, self.ppm = e0, e1, n0, n1, ppm
        self.w, self.h = int(round((e1 - e0) * ppm)), int(round((n1 - n0) * ppm))

    def px(self, e, n):
        return (np.asarray(e) - self.e0) * self.ppm, (self.n1 - np.asarray(n)) * self.ppm

    def griglia(self):
        ge = self.e0 + (np.arange(self.w) + 0.5) / self.ppm
        gn = self.n1 - (np.arange(self.h) + 0.5) / self.ppm
        return np.meshgrid(ge, gn)


FONT_TTF = ['/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial Unicode.ttf',
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']


def font(dim=14):
    from PIL import ImageFont
    for f in FONT_TTF:
        if Path(f).is_file():
            return ImageFont.truetype(f, dim)
    return ImageFont.load_default(size=dim)


TINTE = [(-65, (28, 52, 66)), (-45, (52, 94, 92)), (-25, (118, 150, 110)), (-8, (205, 196, 148)), (8, (240, 228, 200)), (30, (250, 244, 232))]


def tinta(z):
    zz = np.clip(z, TINTE[0][0], TINTE[-1][0])
    xs = [t[0] for t in TINTE]
    return np.stack([np.interp(zz, xs, [t[1][c] for t in TINTE]) for c in range(3)], axis=-1)


def ombreggiatura(z, passo):
    gy, gx = np.gradient(z, passo)
    az, alt = math.radians(315), math.radians(42)
    pend = np.arctan(1.8 * np.hypot(gx, gy))
    asp = np.arctan2(-gx, gy)
    return np.clip(math.sin(alt) * np.cos(pend) + math.cos(alt) * np.sin(pend) * np.cos(az - asp), 0, 1)


def divergente(d, lim):
    t = np.clip(np.nan_to_num(d) / lim, -1, 1)
    blu, bia, ros = np.array([40, 90, 200.]), np.array([250, 250, 250.]), np.array([205, 50, 40.])
    rgb = np.where((t < 0)[..., None], bia + (blu - bia) * (-t)[..., None], bia + (ros - bia) * t[..., None])
    rgb[np.isnan(d)] = (190, 190, 190)
    return rgb


def disegna_assi(draw, v, passo=100, colore=(255, 255, 255, 120)):
    f = font(13)
    for e in np.arange(math.ceil(v.e0 / passo) * passo, v.e1 + 1, passo):
        x, _ = v.px(e, 0)
        draw.line([(x, 0), (x, v.h)], fill=colore, width=1)
        draw.text((x + 3, 3), f'e {e:+.0f}', fill=(0, 0, 0, 255), font=f)
    for n in np.arange(math.ceil(v.n0 / passo) * passo, v.n1 + 1, passo):
        _, y = v.px(0, n)
        draw.line([(0, y), (v.w, y)], fill=colore, width=1)
        draw.text((3, y + 2), f'n {n:+.0f}', fill=(0, 0, 0, 255), font=f)


def disegna_linee(draw, v, geo, larghezza=2, ponte=True):
    def linea(flat, colore, w=larghezza):
        p = np.array(flat, float).reshape(-1, 2)
        x, y = v.px(p[:, 0], p[:, 1])
        draw.line(list(zip(x.tolist(), y.tolist())), fill=colore, width=w)
    linea(geo['rims']['east'], (255, 215, 0, 255))              # ciglio città: giallo
    linea(geo['rims']['west'], (0, 215, 255, 255))              # ciglio Botromagno: azzurro
    for c in geo['cliffs']:
        linea(c, (230, 30, 30, 255))                            # falesie disegnate: rosso
    linea(geo['river'], (40, 90, 255, 255))                     # torrente: blu
    for w in geo['walls']:
        linea(w, (230, 0, 230, 255), larghezza + 1)             # muraglioni: magenta
    if ponte:
        b = geo['bridges'][0]
        linea(b, (255, 255, 255, 255), larghezza + 2)           # Ponte Acquedotto: bianco
    x, y = v.px(0, 0)
    draw.ellipse([x - 5, y - 5, x + 5, y + 5], outline=(0, 0, 0, 255), width=2)


def legenda(draw, x, y, voci):
    f = font(14)
    h = 20 * len(voci) + 10
    draw.rectangle([x, y, x + 330, y + h], fill=(255, 255, 255, 215))
    for i, (col, txt) in enumerate(voci):
        draw.line([(x + 8, y + 16 + i * 20), (x + 38, y + 16 + i * 20)], fill=col, width=4)
        draw.text((x + 46, y + 8 + i * 20), txt, fill=(0, 0, 0, 255), font=f)


VOCI_LINEE = [((255, 215, 0), 'ciglio disegnato, città (GEO.rims.east)'), ((0, 215, 255), 'ciglio disegnato, Botromagno (west)'),
              ((230, 30, 30), 'falesie disegnate (GEO.cliffs)'), ((40, 90, 255), 'torrente (GEO.river)'),
              ((230, 0, 230), 'muraglioni (GEO.walls)'), ((255, 255, 255), 'Ponte Acquedotto (GEO.bridges)')]


def immagine_ombreggiata(geo, mondo, dtm, v, nome, titolo):
    from PIL import Image, ImageDraw
    ge, gn = v.griglia()
    z = dtm_locale(mondo, dtm, ge, gn) - mondo.quota0
    sh = ombreggiatura(np.nan_to_num(z, nan=-30), 1.0 / v.ppm)
    rgb = tinta(np.nan_to_num(z, nan=-30)) * (0.45 + 0.55 * sh)[..., None]
    rgb[np.isnan(z)] = (170, 170, 170)
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert('RGBA')
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    disegna_assi(d, v, 100 if v.ppm < 3 else 50)
    disegna_linee(d, v, geo, 2 if v.ppm < 3 else 3)
    legenda(d, 10, v.h - 20 * len(VOCI_LINEE) - 52, VOCI_LINEE)
    d.text((10, v.h - 28), titolo, fill=(0, 0, 0, 255), font=font(15))
    im = Image.alpha_composite(im, ov).convert('RGB')
    im.save(SHOTS / nome)
    return SHOTS / nome


def immagine_differenza(geo, e, n, delta, lim, nome, titolo, v):
    """`delta` su una griglia regolare (E × N); la mappa è ingrandita a v.ppm."""
    from PIL import Image, ImageDraw
    im = Image.fromarray(divergente(delta, lim)[::-1].astype(np.uint8)).resize((v.w, v.h), Image.NEAREST).convert('RGBA')
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    disegna_assi(d, v, 200 if v.ppm < 2 else 100, (0, 0, 0, 70))
    disegna_linee(d, v, geo, 2)
    barra_x, barra_y = 10, 10
    for i in range(200):
        c = divergente(np.array([(i / 199 * 2 - 1) * lim]), lim)[0]
        d.line([(barra_x + i, barra_y), (barra_x + i, barra_y + 14)], fill=tuple(int(x) for x in c) + (255,))
    f = font(13)
    d.text((barra_x, barra_y + 16), f'−{lim:g} m', fill=(0, 0, 0, 255), font=f)
    d.text((barra_x + 90, barra_y + 16), '0', fill=(0, 0, 0, 255), font=f)
    d.text((barra_x + 165, barra_y + 16), f'+{lim:g} m', fill=(0, 0, 0, 255), font=f)
    d.text((10, v.h - 28), titolo, fill=(0, 0, 0, 255), font=font(15))
    Image.alpha_composite(im, ov).convert('RGB').save(SHOTS / nome)
    return SHOTS / nome


def immagine_profili(pr, geo, nome):
    from PIL import Image, ImageDraw
    W, H, M = 1300, 330, 60
    im = Image.new('RGB', (W, H * len(pr.dati)), (255, 255, 255))
    d = ImageDraw.Draw(im)
    f, fb = font(13), font(15)
    e0, e1, z0, z1 = float(PROFILO_E[0]), float(PROFILO_E[-1]), -62.0, 16.0
    X = lambda e: M + (e - e0) / (e1 - e0) * (W - M - 15)
    for k, (nome_p, dd) in enumerate(pr.dati.items()):
        Y = lambda z, k=k: k * H + 30 + (z1 - z) / (z1 - z0) * (H - 55)
        d.text((M, k * H + 6), f'{nome_p} — nord {dd["n"]:+.0f}', fill=(0, 0, 0), font=fb)
        for z in range(-60, 20, 20):
            d.line([(M, Y(z)), (W - 15, Y(z))], fill=(225, 225, 225))
            d.text((8, Y(z) - 7), f'{z:+d} m', fill=(90, 90, 90), font=f)
        for e in range(-300, 160, 50):
            d.line([(X(e), k * H + 30), (X(e), k * H + H - 25)], fill=(238, 238, 238))
            d.text((X(e) - 14, k * H + H - 22), f'{e:+d}', fill=(90, 90, 90), font=f)
        for lato, col in (('east', (230, 180, 0)), ('west', (0, 170, 210))):
            for x in dd['rims'][lato]:
                d.line([(X(x), k * H + 30), (X(x), k * H + H - 25)], fill=col, width=2)
        for x in dd['torrente']:
            d.line([(X(x), k * H + 30), (X(x), k * H + H - 25)], fill=(40, 90, 255), width=1)
        for serie, col, w in (('cop', (235, 120, 20), 2), ('di', (30, 100, 220), 2), ('dtm', (0, 0, 0), 3)):
            pts = [(X(e), Y(z)) for e, z in zip(dd['e'], dd[serie]) if not np.isnan(z)]
            if len(pts) > 1:
                d.line(pts, fill=col, width=w)
        if k == 0:
            for i, (col, t) in enumerate([((0, 0, 0), 'DTM Puglia'), ((30, 100, 220), 'diorama (oggi)'), ((235, 120, 20), 'Copernicus GLO-30'),
                                          ((230, 180, 0), 'ciglio est disegnato'), ((0, 170, 210), 'ciglio ovest disegnato'), ((40, 90, 255), 'torrente')]):
                d.line([(W - 250, H - 125 + i * 17), (W - 220, H - 125 + i * 17)], fill=col, width=3)
                d.text((W - 212, H - 132 + i * 17), t, fill=(0, 0, 0), font=f)
    im.save(SHOTS / nome)
    return SHOTS / nome


def cmd_immagini(args, bundle=None):
    from PIL import Image  # noqa: F401  (se manca Pillow, l'errore arriva qui)
    SHOTS.mkdir(parents=True, exist_ok=True)
    geo = carica_geo()
    mondo = Mondo(geo)
    dtm = leggi_fogli(args.zip)
    cop = Copernicus(mondo)
    cg, pr, lotto = bundle or cmd_cigli(args)
    scritti = []
    scritti.append(immagine_ombreggiata(geo, mondo, dtm, Vista(-420, 520, -450, 700, 1.4), 'dtm-ombreggiato.png',
                                        'DTM Puglia (8 m) ombreggiato, quote da −65 (scuro) a +30 m; linee del diorama sopra, 1 px = 0,7 m'))
    scritti.append(immagine_ombreggiata(geo, mondo, dtm, Vista(-170, 130, 230, 370, 4.0), 'dtm-ponte.png',
                                        'Ponte Acquedotto: DTM ombreggiato (celle di 8 m = 32 px), linee del diorama sopra'))
    scritti.append(immagine_ombreggiata(geo, mondo, dtm, Vista(-200, 100, -80, 90, 4.0), 'dtm-cattedrale.png',
                                        'Cattedrale e belvedere: DTM ombreggiato (celle di 8 m = 32 px), linee del diorama sopra'))
    scritti.append(immagine_ombreggiata(geo, mondo, dtm, Vista(-190, 40, -260, -130, 4.0), 'dtm-muraglioni.png',
                                        'Muraglioni del Fondovico: DTM ombreggiato, linee del diorama sopra'))
    cf = Confronto(mondo, dtm, cop, geo)
    sel = (cf.E >= -840) & (cf.E <= 2760)
    scritti.append(immagine_differenza(geo, cf.E, cf.N, cf.delta, 15, 'dtm-differenza-copernicus.png',
                                       'Copernicus − DTM (m): rosso = il DSM è più alto (case, alberi, canyon smussato), blu = più basso; grigio = senza DTM',
                                       Vista(cf.E[0] - 5, cf.E[-1] + 5, cf.N[0] - 5, cf.N[-1] + 5, 0.5)))
    gE, gN = np.meshgrid(GRIGLIA_E, GRIGLIA_N)
    z_dtm = dtm_locale(mondo, dtm, gE, gN) - mondo.quota0
    z_di = lotto.y_di('griglia').reshape(gE.shape)
    scritti.append(immagine_differenza(geo, GRIGLIA_E, GRIGLIA_N, z_di - z_dtm, 20, 'dtm-differenza-diorama.png',
                                       'terreno disegnato oggi − DTM (m): rosso = il diorama è più alto del terreno vero, blu = più basso',
                                       Vista(GRIGLIA_E[0] - 5, GRIGLIA_E[-1] + 5, GRIGLIA_N[0] - 5, GRIGLIA_N[-1] + 5, 1.4)))
    scritti.append(immagine_profili(pr, geo, 'dtm-profili.png'))
    out('\n## Immagini\n')
    for p in scritti:
        out(f'- `{p.relative_to(ROOT)}`')
    return scritti


def cmd_tutto(args):
    out('# Analisi del DTM Puglia (blocco 5, sola lettura)\n')
    out(f'Fogli: {", ".join(str(Path(z).name) for z in args.zip)} · generato da `tools/dtm_puglia.py tutto`.\n')
    cmd_riepilogo(args)
    out('')
    cmd_confronto(args)
    out('')
    bundle = cmd_cigli(args)
    cmd_immagini(args, bundle)
    SHOTS.mkdir(parents=True, exist_ok=True)
    md = SHOTS / 'rapporto-dtm.md'
    md.write_text('\n'.join(RIGHE) + '\n', encoding='utf-8')
    print(f'\nrapporto scritto in {md.relative_to(ROOT)}', file=sys.stderr)


# ── Scarto fra la griglia delle quote del diorama e il DTM (branch quote-dtm) ─────────────────────

class Griglia:
    """La griglia delle quote del diorama (y rispetto a quota0), letta come `Relief.at` di src/terreno.js. `radice`: un'altra copia
    del sito. Le quote stanno in dati/quote.json; nelle copie di prima del branch quote-dtm in `GEO.dem`."""

    def __init__(self, radice=ROOT):
        geo = json.loads((radice / 'dati' / 'geo.json').read_text(encoding='utf-8'))
        f = radice / 'dati' / 'quote.json'
        d = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else geo
        leggi = lambda g, e0, n0: (np.cumsum(np.array(interi(g['dati']), float).reshape(g['ny'], g['nx']), axis=1) * g['q'] + geo['meta']['quota0'], g['passo'], e0, n0)
        fini = list(d.get('fini', []))
        for z in geo['meta'].get('elenco_zolle', []):        # branch zolle-streaming: le griglie fini nei file di zolla
            if z.get('avvio'):
                fini += json.loads((radice / 'dati' / z['dati']).read_text(encoding='utf-8')).get('quote', {}).get('fini', [])
        self.griglie = [leggi(d['dem'], geo['meta']['area'][0], geo['meta']['area'][2])] + [leggi(g, g['e0'], g['n0']) for g in fini]
        self.passo = ' e '.join(str(p) for p in sorted({g[1] for g in self.griglie}))

    def at(self, e, n):
        e, n = np.broadcast_arrays(np.asarray(e, float), np.asarray(n, float))
        out_ = np.zeros(e.shape)
        for k, (z, passo, e0, n0) in enumerate(self.griglie):              # la larga, poi le fini dove ci sono
            x, y = (e - e0) / passo, (n - n0) / passo
            ok = (x >= 0) & (y >= 0) & (x <= z.shape[1] - 1) & (y <= z.shape[0] - 1) | (k == 0)
            x, y = np.clip(x, 0, z.shape[1] - 1.001), np.clip(y, 0, z.shape[0] - 1.001)
            i, j = np.floor(x).astype(int), np.floor(y).astype(int)
            fx, fy = x - i, y - j
            v = (z[j, i] * (1 - fx) + z[j, i + 1] * fx) * (1 - fy) + (z[j + 1, i] * (1 - fx) + z[j + 1, i + 1] * fx) * fy
            out_ = np.where(ok, v, out_)
        return out_


def cmd_scarti(args):
    """Δ = griglia del diorama − DTM, su punti ogni 10 m, per zona. Il bosco compresso non c'entra: lì le quote vere sono altrove."""
    geo = carica_geo()
    mondo, g, dtm = Mondo(geo), Griglia(Path(args.radice).resolve()), leggi_fogli(args.zip)
    zolle = {z['id']: z['box'] for z in geo['meta']['elenco_zolle']}
    z0 = geo['meta']['z0']
    out(f'## Griglia del diorama (passo {g.passo} m) contro il DTM: Δ = diorama − DTM, in metri (punti ogni 10 m)\n')
    out('| zona | punti | media | mediana | p10 | p90 | scarto tip. | \\|Δ\\| > 5 m |')
    out('|---|---|---|---|---|---|---|---|')
    for nome, (e0, e1, n0, n1) in (('città a sud di nord 873 (fuori dal centro storico)', (*zolle['citta'][:2], zolle['citta'][2], 870)),
                                   ('fascia nord della città (oltre nord 873)', (*zolle['citta'][:2], 880, zolle['citta'][3])),
                                   ('P.I.P. a sud di nord 873', (*zolle['pip'][:2], zolle['pip'][2], 870)),
                                   ('P.I.P. oltre nord 873', (*zolle['pip'][:2], 880, zolle['pip'][3]))):
        e, n = np.meshgrid(np.arange(e0, e1 + 1, 10.0), np.arange(n0, n1 + 1, 10.0))
        centro = (e >= z0[0]) & (e <= z0[1]) & (n >= z0[2]) & (n <= z0[3])
        out(riga_stat(nome, np.where(centro, np.nan, g.at(e, n) - dtm_locale(mondo, dtm, e, n))))
    out('\nPunti noti della fascia nord (m s.l.m.):')
    for nome, e, n in (('Stazione', 381, 951), ('Castello Svevo', 574, 1811), ('Parco', 154, 1688), ('Binari RFI a nord', -110, 1531), ('P.I.P. nord', 2400, 1100)):
        a, b = float(g.at(e, n)), float(dtm_locale(mondo, dtm, e, n))
        out(f'  {nome:20s} diorama {a:6.1f}   DTM {b:6.1f}   Δ {a - b:+5.1f}')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[1], formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    for nome, fn in (('riepilogo', cmd_riepilogo), ('confronto', cmd_confronto), ('cigli', cmd_cigli), ('immagini', cmd_immagini), ('tutto', cmd_tutto), ('scarti', cmd_scarti)):
        p = sub.add_parser(nome)
        p.add_argument('--zip', nargs='+', default=ZIP_PREDEFINITI, help='zip (o .asc) del DTM; di norma i due fogli nei Download')
        p.add_argument('--rifai', action='store_true', help='rimisura il terreno del diorama invece di usare la cache in tools/.cache')
        p.add_argument('--radice', default=str(ROOT), help='solo per scarti: un\'altra copia del sito (per esempio main in tools/test/shots/…)')
        p.set_defaults(fn=fn)
    args = ap.parse_args()
    args.fn(args)


if __name__ == '__main__':
    main()
