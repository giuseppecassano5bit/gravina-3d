"""
Rilevati, ponti e incroci a livelli diversi (branch quote-dtm): le quote che il DTM non può dare, in un posto solo.

Il DTM è solo terreno: in piena linea i rilevati ci sono (contro i binari della CTR: scarto tipico 0,3 m), ma sotto i ponti c'è
il fondovalle. Anche le linee «binario» della CTR 1:5000 sotto i ponti seguono il terreno. Il criterio, uguale per ogni linea:

  1. quota del ferro = linea «binario» della CTR più vicina (entro CTR_MAX m), altrimenti il DTM;
  2. livelletta: il ferro non pende più di PENDENZA_MAX. Dove il terreno scende più in fretta (le spalle di un ponte, un fosso) vale
     la livelletta che parte dal punto alto: i binari si alzano, non si abbassano mai, e il terreno li segue (rilevato);
  3. ponte (da OSM): una retta fra le due spalle;
  4. eccezioni: ECCEZIONI, scritte a mano con la fonte. In quel tratto le quote CTR e DTM non valgono e il ferro va diritto fra i capi.

Per le vie, il tratto in ponte è già una retta fra i suoi due incroci (TrackNetwork): qui si danno le quote delle `testate` quando
l'incrocio cade già sulla scarpata: se la via che arriva, TESTATA_DIETRO m prima, sta più in alto della griglia del diorama di oltre
TESTATA_MIN m, vale quella.

Ogni tratto in dati/opere.json porta asse e profilo per progressiva (metri dall'inizio del tratto, quota rispetto a quota0), così si
legge da solo: allungare una linea vuol dire aggiungere tratti (e fogli CTR), non cambiare il formato.
Lo chiama tools/genera_dati.py.
"""
import math
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ctr_puglia import dbf_rows, utm_to_local      # stessa lettura degli shapefile e stesse coordinate

PASSO = 5.0                 # m fra i campioni lungo la linea
CTR_MAX = 3.0               # m: oltre, la linea CTR è un altro binario
PENDENZA_MAX = 0.035        # la stessa rampa di Tiles._railCrossings
TESTATA_DIETRO, TESTATA_MIN = 10.0, 1.0             # m
GESTORE = {0: ('FAL', 950), 1: ('RFI', 1435)}       # codice di GEO.rails → linea, scartamento in mm

# La FAL sottopassa la RFI. Lì la CTR dà alla FAL la quota di sopra (381,5 m, come la RFI), ma ai due capi 379,3 e 375,5 m: la retta
# fra i capi pende del 3,4% e lascia circa 4,5 m sotto il ponte RFI di OSM (w125067454, layer 1).
ECCEZIONI = (
    {'linea': 'FAL', 'tipo': 'sottopasso', 'da': (101, 1267), 'a': (-1, 1237), 'nota': 'sotto il ponte RFI',
     'fonte': 'OSM w125067454 (ponte RFI, layer 1); quote dei capi dalla CTR 454131'},
)


def linee_ctr(zips, descr):
    """Linee 3D (est, nord, quota s.l.m.) dei fogli CTR il cui DESCR comincia con `descr`."""
    out = []
    for z in zips:
        with zipfile.ZipFile(z) as f:
            dbf = next(n for n in f.namelist() if n.endswith('_lin.dbf'))
            rows, b = dbf_rows(f.read(dbf)), f.read(dbf[:-4] + '.shp')
        o = 100
        for row in rows:
            n = struct.unpack('>i', b[o + 4:o + 8])[0] * 2
            c = b[o + 8:o + 8 + n]
            o += 8 + n
            if not row['DESCR'].lower().startswith(descr) or struct.unpack('<i', c[:4])[0] != 13:     # 13 = PolyLineZ
                continue
            parti, punti = struct.unpack('<ii', c[36:44])
            p = 44 + 4 * parti
            q = p + 16 * punti + 16
            inizi = list(struct.unpack(f'<{parti}i', c[44:p])) + [punti]
            xy = [utm_to_local(*struct.unpack('<dd', c[p + 16 * k:p + 16 * k + 16])) for k in range(punti)]
            zz = struct.unpack(f'<{punti}d', c[q:q + 8 * punti])
            out += [LineString([(*xy[k], zz[k]) for k in range(i, j)]) for i, j in zip(inizi, inizi[1:]) if j - i > 1]
    return out


def catene(tratti):
    """Mette in fila i tratti che continuano uno nell'altro (stessa linea, capi entro 1,5 m, svolta sotto i 30°): [[(indice, verso)]]."""
    liberi = set(range(len(tratti)))

    def capo(k, verso, fine):
        c = list(tratti[k]['line'].coords)
        c = c if verso > 0 else c[::-1]
        a, b = (c[-2], c[-1]) if fine else (c[1], c[0])
        return b, math.atan2(b[1] - a[1], b[0] - a[0])          # il punto e la direzione con cui si esce

    def seguito(k, verso, fine):
        p, d = capo(k, verso, fine)
        meglio = None
        for j in liberi:
            if tratti[j]['gauge'] != tratti[k]['gauge']:
                continue
            for w in (1, -1):
                q, dq = capo(j, w, not fine)
                svolta = abs((dq + math.pi - d + math.pi) % (2 * math.pi) - math.pi)
                if math.dist(p, q) < 1.5 and svolta < math.radians(30) and (meglio is None or svolta < meglio[0]):
                    meglio = (svolta, j, w)
        return meglio
    out = []
    for k in sorted(liberi, key=lambda k: -tratti[k]['line'].length):
        if k not in liberi:
            continue
        liberi.discard(k)
        fila = [(k, 1)]
        for fine in (True, False):
            while (m := seguito(*(fila[-1] if fine else fila[0]), fine)):
                liberi.discard(m[1])
                fila = fila + [m[1:]] if fine else [m[1:]] + fila
        out.append(fila)
    return out


def livelletta(s, z):
    """Le quote più basse possibili che stanno sopra `z` (NaN = nessuna quota) senza pendere più di PENDENZA_MAX."""
    y = np.where(np.isfinite(z), z, -np.inf)
    for i in range(1, len(y)):
        y[i] = max(y[i], y[i - 1] - PENDENZA_MAX * (s[i] - s[i - 1]))
    for i in range(len(y) - 2, -1, -1):
        y[i] = max(y[i], y[i + 1] - PENDENZA_MAX * (s[i + 1] - s[i]))
    return y


def essenziali(s, y, scarto=0.05):
    """Gli indici dei punti che bastano a ridare il profilo entro `scarto` m di quota (Douglas-Peucker sullo scarto verticale)."""
    tieni, pila = {0, len(s) - 1}, [(0, len(s) - 1)]
    while pila:
        a, b = pila.pop()
        if b - a < 2:
            continue
        d = np.abs(y[a + 1:b] - np.interp(s[a + 1:b], [s[a], s[b]], [y[a], y[b]]))
        if d.max() > scarto:
            m = a + 1 + int(d.argmax())
            tieni.add(m)
            pila += [(a, m), (m, b)]
    return sorted(tieni)


def binari(tratti, dtm_at, zips, quota0):
    """I tratti di build_rails ({gauge, bridge, line}) col profilo del ferro: la sezione `binari` di dati/opere.json."""
    ctr = linee_ctr([z for z in zips if Path(z).is_file()], 'binario')
    albero, profili, trincee, alzati = STRtree(ctr), {}, {}, []
    n_ctr = n_tot = 0
    for fila in catene(tratti):
        s, P, dove, inizio = [], [], [], 0.0
        for k, verso in fila:
            line = tratti[k]['line'] if verso > 0 else LineString(list(tratti[k]['line'].coords)[::-1])
            u = np.linspace(0, line.length, max(2, math.ceil(line.length / PASSO) + 1))
            s += list(inizio + u)
            P += [line.interpolate(x) for x in u]
            dove += [k] * len(u)
            inizio += line.length
        s, dove = np.array(s), np.array(dove)
        z = np.array(dtm_at([p.x for p in P], [p.y for p in P]), float)
        for i, p in enumerate(P):
            j = albero.query_nearest(p, max_distance=CTR_MAX)
            if len(j):
                m = ctr[j[0]]
                z[i] = m.interpolate(m.project(p)).z
                n_ctr += 1
        n_tot += len(P)
        terreno = z.copy()
        linea, asse = GESTORE[tratti[fila[0][0]]['gauge']][0], LineString([(p.x, p.y) for p in P])
        rette, scavi = [], []
        for x in ECCEZIONI:
            a, b = Point(x['da']), Point(x['a'])
            if x['linea'] == linea and asse.distance(a) < 5 and asse.distance(b) < 5:
                u0, u1 = sorted((asse.project(a), asse.project(b)))
                rette.append((u0, u1))
                scavi.append((u0, u1))
                z[(s > u0) & (s < u1)] = np.nan
        for k, _ in fila:
            if tratti[k]['bridge']:
                u = s[dove == k]
                rette.append((u[0], u[-1]))
                z[(s >= u[0]) & (s <= u[-1])] = np.nan
        if not np.isfinite(z).any():
            z = terreno.copy()                          # un ponte senza linea attorno: restano le quote dei capi
        y = livelletta(s, z)
        # ponti attaccati (il viadotto RFI in OSM è in due pezzi) sono un ponte solo: la retta va da una spalla all'altra
        rette.sort()
        unite = []
        for r in rette:
            if unite and r[0] - unite[-1][1] < 1:
                unite[-1][1] = max(unite[-1][1], r[1])
            else:
                unite.append(list(r))
        for u0, u1 in unite:
            m = (s >= u0) & (s <= u1)
            y[m] = np.interp(s[m], [u0, u1], [np.interp(u0, s, y), np.interp(u1, s, y)])
        su = np.where([not tratti[k]['bridge'] for k in dove], y - terreno, 0)
        for i in np.flatnonzero((su > 1) & (su >= np.roll(su, 1)) & (su > np.roll(su, -1))):
            alzati.append(f'{linea} ({P[i].x:.0f}, {P[i].y:.0f}) +{su[i]:.1f} m')
        for k, verso in fila:
            m = dove == k
            u, v = s[m] - s[m][0], y[m] - quota0
            for u0, u1 in scavi:                        # in progressiva del tratto
                c = np.clip([u0 - s[m][0], u1 - s[m][0]], 0, u[-1])
                if c[1] - c[0] > 1:
                    trincee[k] = [round(float(x), 1) for x in (c if verso > 0 else u[-1] - c[::-1])]
            if verso < 0:
                u, v = u[-1] - u[::-1], v[::-1]
            profili[k] = [x for i in essenziali(u, v) for x in (round(float(u[i]), 1), round(float(v[i]), 2))]
    print(f'  binari: quota del ferro dalla CTR in {100 * n_ctr / n_tot:.0f}% dei punti, dal DTM negli altri; ponti e sottopassi in livelletta')
    if alzati:
        print('    rilevati sopra il terreno più di 1 m: ' + '; '.join(alzati))
    return [{'linea': GESTORE[t['gauge']][0], 'scartamento': GESTORE[t['gauge']][1], 'ponte': bool(t['bridge']),
             'asse': [round(v) for p in t['line'].coords for v in p], 'profilo': profili[k],
             **({'trincea': trincee[k]} if k in trincee else {})} for k, t in enumerate(tratti)]


def testate(edges, griglia_at, dtm_at, quota0, escludi):
    """Le testate dei ponti delle vie del mezzo che cadono già sulla scarpata: la sezione `vie`."""
    capi = {}
    for e in edges:
        for nodo, poly in ((e['a'], e['poly']), (e['b'], e['poly'][::-1])):
            capi.setdefault(nodo, []).append((e, poly))
    out = []
    for e in edges:
        if not e['bridge'] or e['foot'] or e.get('walk') or escludi(e):
            continue
        teste = []
        for nodo, p, q in ((e['a'], e['poly'][0], e['poly'][-1]), (e['b'], e['poly'][-1], e['poly'][0])):
            l = math.dist(p, q)
            dritto = (p[0] + (p[0] - q[0]) / l * TESTATA_DIETRO, p[1] + (p[1] - q[1]) / l * TESTATA_DIETRO)
            vie = [LineString(poly).interpolate(TESTATA_DIETRO).coords[0] for x, poly in capi[nodo] if x is not e]
            dietro = min(vie, key=lambda d: math.dist(d, dritto), default=dritto)          # la via che prosegue il ponte
            vera, griglia = float(dtm_at(*dietro)), float(griglia_at(*p))
            if vera - griglia > TESTATA_MIN:
                teste.append([round(p[0], 1), round(p[1], 1), round(vera - quota0, 2)])
                print(f'  ponte di {e["name"]}: testata ({p[0]:.0f}, {p[1]:.0f}) a {vera:.1f} m (la griglia dava {griglia:.1f})')
        if teste:
            out.append({'via': e['name'], 'osm': sorted(str(x) for x in e.get('osm') or [])[:3], 'lungo': round(LineString(e['poly']).length), 'testate': teste})
    return out


def dati(tratti, edges, griglia_at, dtm_at, zips, quota0, escludi):
    """Il contenuto di dati/opere.json."""
    return {
        '_nota': 'Generato da tools/genera_dati.py con tools/opere.py (criterio ed eccezioni scritti lì): non modificare a mano. Quote in metri rispetto a '
                 'meta.quota0 di geo.json. binari: asse [e, n, …], profilo [progressiva, quota, …] e, dove il ferro corre sotto il terreno, trincea [da, a] in progressiva; vie: quote delle testate dei ponti.',
        'fonte': 'Regione Puglia, SIT Puglia, CTR 1:5000 (linee «binario») e DTM a 8 m, licenza IODL 2.0; ponti da OpenStreetMap (ODbL)',
        'eccezioni': [{**x, 'da': list(x['da']), 'a': list(x['a'])} for x in ECCEZIONI],
        'binari': binari(tratti, dtm_at, zips, quota0),
        'vie': testate(edges, griglia_at, dtm_at, quota0, escludi),
    }
