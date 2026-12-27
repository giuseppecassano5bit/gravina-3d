#!/usr/bin/env python3
"""
Genera i dati geografici REALI di Gravina 3D in dati/geo.json (caricato da index.html con fetch() all'avvio).

Fonti: Overture Maps Foundation (release indicata in RELEASE), i cui temi
"transportation", "buildings", "base" e "places" derivano in gran parte da
OpenStreetMap; OpenStreetMap via Overpass API (luoghi con nome); Copernicus DEM
GLO-30 (quote). Licenze: ODbL (© OpenStreetMap contributors), CDLA-Permissive-2.0
e la licenza del Copernicus DEM (attribuzione dell'art. 6(b) in GEO.meta.quote).

Dal refactor v2 (passo 3) i dati stanno in dati/geo.json: index.html li carica con
fetch() all'avvio nella costante `GEO`, e il diorama si apre da un server.

Uso
    python3 -m venv .venv
    .venv/bin/pip install -r tools/requirements.txt
    .venv/bin/python tools/genera_dati.py              # scarica (se serve), elabora, aggiorna dati/geo.json
    .venv/bin/python tools/genera_dati.py --forza      # riscarica ignorando la cache
    .venv/bin/python tools/genera_dati.py --anteprima tools/anteprima.png   # disegna una mappa di controllo

Come funziona
    1. Download mirato: dei file GeoParquet di Overture (centinaia di GB) legge
       solo il footer e i "row group" che intersecano il riquadro di Gravina,
       tramite richieste HTTP Range. Pochi MB in tutto.
    2. Rete stradale: vie carrabili reali spezzate nei loro incroci reali
       (i "connector" di Overture). I vicoli ciechi vengono potati (2-core del
       grafo). Le vie cieche importanti (piazza del Duomo, Calata Grotte San
       Michele…) restano e ricevono un'inversione "a goccia" dentro lo slargo
       reale in fondo alla via, solo se c'è spazio tra gli edifici.
       Il ponte (Via giudice Montea, pedonale nella realtà) resta percorribile
       perché richiesto dal progetto: nei dati è marcato come "pedonale".
    3. Edifici: sagome reali semplificate, con cortili (fori) e classe.
    4. Morfologia: corso del Torrente La Gravina, falesie, mura, belvederi,
       scalinate reali (solo decorative), più il ciglio del canyon tracciato a
       mano su belvederi, mura e falesie.
    Altezze degli edifici: solo numero di piani e altezze di OpenStreetMap; le
    stime automatiche dalle immagini aeree (Microsoft ML Buildings) si scartano.
    5. Città intera (fase 3.4): zolla AREA a riquadri da TILE m, centro storico
       Z0 con il dettaglio pieno; vie cieche dei quartieri come vie decorative
       (GEO.deco, non percorribili); edifici della città in forma compatta con
       l'altezza stimata per tipo (GEO.city); quote Copernicus smussate (GEO.dem)
       e letto del torrente (GEO.riverY); uso del suolo (GEO.cover); binari
       (GEO.rails); luoghi OSM (GEO.pois); Castello Svevo con la sterrata.
    6. Strade fuori città (fase 3.4, blocco F): due appendici a riquadri interi
       attaccate alla zolla (GEO.meta.zolle). Il P.I.P. - Zona Artigianale a
       scala reale, con vie e capannoni reali; la strada per il Bosco Difesa
       Grande come TRACCIATO REALE COMPRESSO (eccezione dichiarata in CLAUDE.md):
       angoli di svolta reali, lunghezze ridotte a BOSCO_SCALA.
    7. Il Bosco da vicino (fase 3.4, blocco L): la strada compressa arriva all'area
       Quercus e prosegue fino al vivaio forestale; le due zone attorno restano a
       scala reale (edifici, campi, vasche e sentieri di OSM, GEO.bosco), i
       sentieri del bosco si percorrono a piedi, l'uso del suolo viene dal
       poligono OSM del Bosco Difesa Grande.
"""
from __future__ import annotations

import argparse
import collections
import io
import json
import math
import re
import struct
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
import pyarrow.parquet as pq
import shapely
import shapely.affinity
import shapely.ops
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box, mapping, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

import opere
import zolle
import fogli_puglia                                 # fase 4, blocco 8: i fogli CTR/DTM della Regione Puglia

# ─────────────────────────────────────────────────────────────────────────────
# Configurazione
# ─────────────────────────────────────────────────────────────────────────────
RELEASE = 'release/2026-09-23.1'         # non c'è più sul server di Overture (restano solo le ultime): vale la copia in tools/.cache
BASE_URL = 'https://overturemaps-us-west-2.s3.amazonaws.com/'
CA_BUNDLE = None                      # es. '/percorso/ca.crt' se serve un proxy con CA propria
BBOX = (16.395, 16.455, 40.800, 40.840)   # lon min, lon max, lat min, lat max (la città intera)
# Perimetro nord: la striscia a ovest di BBOX (fino a est −1800, nord 780…1980) non era nella cache. Edifici e uso del suolo vengono
# da una release più nuova, in file a parte (`<nome>-ovest.json`): solo ciò che non tocca BBOX, così i dati di prima non cambiano.
# Vie e incroci vengono dalla cache «ampia», della stessa release di sempre.
RELEASE_OVEST = 'release/2026-11-18.0'
BBOX_OVEST = (16.3915, BBOX[0], 40.823, 40.837)
OVEST_TEMI = ('building', 'water', 'infrastructure', 'land', 'land_use')
ORIGIN = (40.8174, 16.4134)               # Cattedrale: origine del sistema locale (lat, lon)

# Zolla del diorama in metri locali (est min/max, nord min/max): 12 × 13 riquadri da 240 m.
# Contiene la città fino alla stazione, al cimitero, allo Sportland e al Castello Svevo.
TILE = 240
AREA = (-840, 2040, -1140, 1980)
# Blocco F: appendici a riquadri interi, attaccate alla zolla.
PIP = (2040, 2760, 300, 1260)             # P.I.P. - Zona Artigianale, a scala reale (3 × 4 riquadri)
BOSCO = (-120, 600, -1860, -1140)         # strada compressa per il Bosco Difesa Grande e area Quercus (3 × 3 riquadri)
VIVAIO = (-840, 360, -2340, -1860)        # blocco L: strada fino al vivaio forestale; blocco M2: a ovest l'anello V2 (5 × 2 riquadri)
VIVAIO_SUD = (-600, -120, -2580, -2340)   # blocco M2: la vasca grande del vivaio (2 riquadri)
# Perimetro nord (dicembre 2026): le zolle che chiudono l'anello stradale attorno al paese, a scala reale. Ogni zolla nuova sta in
# fondo a ZOLLE ed ELENCO_ZOLLE, e i suoi edifici in fondo all'elenco (`dopo_quelli_di_prima`): l'indice fa da seme all'aspetto.
PORTA_EST = (2040, 2280, 60, 300)         # la rotatoria fra Via Bari e Via Falcone e Borsellino (1 riquadro)
NORD_OVEST = (-1800, -840, 780, 1980)     # Via Madonna della Stella, Contrada Sant'Angelo, strada provinciale e Via Spinazzola (4 × 5)
# Cave a sud (coda 04, 26/12/2026): il riquadro a ovest della zolla del bosco, per la Contrada Cozzarolo che passa sotto le cave.
# Le cave stesse, da est −120 in poi, stanno nei due riquadri in cima alla zolla del bosco che la strada compressa non tocca (solo vie
# vere e campi): lì valgono le vie reali come in città (STRADE_CAVE) e il terreno delle cave (CAVE_ZONE, FASCIA_CAVE).
CAVE_SUD = (-360, -120, -1380, -1140)     # 1 riquadro
STRADE_CAVE = (-360, 300, -1380, -1140)   # m: dove le vie vere entrano nella rete anche se la zolla è quella del bosco
NUOVE = (PORTA_EST, NORD_OVEST, CAVE_SUD)
ZOLLE = (AREA, PIP, BOSCO, VIVAIO, VIVAIO_SUD, *NUOVE)
BOSCHI = (BOSCO, VIVAIO, VIVAIO_SUD)      # zolle del bosco: paesaggio compresso
# Fase 4, blocco 8: le zolle descritte nei dati (GEO.meta.elenco_zolle, stesso ordine di GEO.meta.zolle). `tipo` dice al codice
# cosa c'è dentro (città, P.I.P., bosco) al posto dei numeri cablati; `scala` se il tracciato è reale o compresso (BOSCO_SCALA);
# `dati` il file da cui arrivano i suoi dati pesanti: oggi tutte da geo.json, le zolle dei fogli nord potranno averne uno loro
# (dati/zolle/<id>.json, caricato quando serve: Dati.zolla in src/dati.js). La prima zolla che contiene un punto vince.
ELENCO_ZOLLE = (
    ('citta', 'Città di Gravina in Puglia', 'citta', 'reale', AREA),
    ('pip', 'P.I.P. - Zona Artigianale', 'pip', 'reale', PIP),
    ('bosco', 'Strada e Bosco Difesa Grande', 'bosco', 'compressa', BOSCO),
    ('vivaio', 'Strada del vivaio forestale', 'bosco', 'compressa', VIVAIO),
    ('vivaio-sud', 'Vasca grande del vivaio', 'bosco', 'compressa', VIVAIO_SUD),
    ('porta-est', 'Ingresso est, Via Bari', 'citta', 'reale', PORTA_EST),
    ('nord-ovest', 'Contrada Sant’Angelo e valle della Gravina', 'citta', 'reale', NORD_OVEST),
    ('cave-sud', 'Cave di tufo e Contrada Cozzarolo', 'citta', 'reale', CAVE_SUD),
)
assert tuple(z[4] for z in ELENCO_ZOLLE) == ZOLLE
BOUND = (-1800, 2760, -2580, 1980)        # rettangolo delle zolle: origine e griglie di GEO (multipli di TILE dall'angolo di prima, −840)
ROAD_MARGIN = 10                          # le vie restano ad almeno 10 m dal bordo delle zolle
# Zona Z0, il centro storico: edifici, vie e terreno con il dettaglio pieno (fasi 2–3).
Z0 = (-340, 450, -320, 540)
ALT0 = 358                                # quota (m s.l.m.) dello zero del diorama: l'altopiano della Cattedrale
# Fase 4, blocco 6: con il DTM della Regione Puglia lo zero scende a 352 m (il DTM dà 351,7 m alla Cattedrale; il 358 veniva
# dalla guida Copernicus, che comprende i tetti). `main` sceglie quale vale: ALT0 è sempre la quota0 di GEO.
ALT0_DTM = 352
USA_DTM = True                            # blocco 6, passo 2: il DTM fa il terreno dove c'è (senza gli zip resta Copernicus)
DTM_ZIP = fogli_puglia.zip_dtm()                 # fase 4, blocco 8: i fogli attivi (tools/fogli_puglia.py)
DTM_EPSG = 32633                          # UTM 33N WGS84, dalla scheda dei metadati (blocco 5)

# Il Castello Svevo si raggiunge da una strada di servizio e da una sterrata reali, che con la
# strada vicinale a nord-est chiudono un anello: qui dentro diventano percorribili.
CASTLE_BOX = (560, 760, 1480, 1920)
DEM_FILE = 'dem/Copernicus_DSM_COG_10_N40_00_E016_00_DEM.tif'

THEMES = {                                # nome cache → tema/tipo Overture
    'segment': 'theme=transportation/type=segment',
    'connector': 'theme=transportation/type=connector',
    'building': 'theme=buildings/type=building',
    'water': 'theme=base/type=water',
    'infrastructure': 'theme=base/type=infrastructure',
    'land': 'theme=base/type=land',
    'land_use': 'theme=base/type=land_use',
    'place': 'theme=places/type=place',
}

DRIVABLE = {'secondary', 'tertiary', 'residential', 'living_street', 'pedestrian', 'unclassified'}
# Tratti a piedi (blocco G): solo nel centro storico, e solo quelli che chiudono un anello con le vie.
WALK = {'footway', 'steps'}
# Vie cieche da conservare (con inversione a goccia) perché portano a luoghi importanti.
KEEP_DEAD_ENDS = {'Piazza Benedetto XIII', 'Via Civita', 'Larghetto San Francesco', 'Via Matteotti'}
# Blocco M2: tratti a piedi reali scelti per id OSM (Overture dice da quale via OSM viene ogni pezzo),
# anche fuori dal centro storico. Entrano nella rete solo se chiudono un anello con altre vie reali.
WALK_OSM = {
    578892844, 682777030, 682776965,                                  # A · sentiero degli scavi di Botromagno
    1288066843, 1288066841, 1288066847, 1288066840, 1288066845,      # C · Pineta Parco Robinson
    1288066844, 1288066842, 1288066846,                              # D · Parco Robinson, vialetti a sud
    902676524,                                                       # E · Via Pietro Ianora (service, basolato)
    1288069906, 1288069907, 1288069908, 1288069909, 1288069910,      # F · scale e sottopassaggio della stazione
    1195312391, 1195312392, 1195312390, 1195312393, 1195312394,      # vialetti della Villa Comunale
    # blocco N5 (piano approvato dal committente il 14/10/2026): Capotenda, carrarecce e sentieri fino al guado
    682777028, 682777027,                                            # carrareccia da Via Madonna della Stella
    682777029, 682777031,                                            # sentiero che attraversa Capotenda; lungo la gola, dal belvedere
    578916724, 578916725, 578916726,                                 # carrarecce attorno alla vigna di Botromagno
    578916727, 578916728,                                            # giù verso il torrente, poi lungo il torrente fino al guado
}
# Villa Comunale e Piazza della Repubblica pedonali (decisione del committente del 01/10/2026, anche se OSM
# segna residential): Viale Orsini e Via Libertà, più le vie della rete dentro le due aree OSM.
PEDONALI_OSM = {76147726, 385225743, 385148840}
PEDONALI_AREE = (327411255, 385148839)        # Villa Comunale, Piazza della Repubblica (area pedonale OSM)
PEDONALI_NO = {'Corso Vittorio Emanuele'}     # resta carrabile
# Blocco N2 (piano approvato dal committente il 05/10/2026): nel Fondovito le vie che nella realtà non si fanno
# in auto per i dislivelli sono pedonali anche dove OSM segna residential. Su Street View l'auto di Google non è
# passata sulla Calata Grotte San Michele (solo foto a 360° di utenti); Via Civita resta carrabile.
PEDONALI_FONDOVITO = {76151641, 385174951, 1384781495, 600751157}    # Calata Grotte San Michele, tutta; blocco N5c: Via Giacomo Leopardi fino al cancello di Hortus; blocco 4.7: Larghetto San Francesco (w600751157)
# Il ponticello in fondo alla terrazza di San Michele delle Grotte (richiesta del committente, 05/10/2026): una
# passerella di pietra col parapetto che scavalca la testa del canalone e porta al promontorio delle mura (OSM
# w1512581512). Non è in OSM: punti scelti sul satellite e sulla foto da drone (solo come riferimento) tra la fine
# della terrazza OSM (w76152588) e l'inizio delle mura. Eccezione scritta in CLAUDE.md.
PONTICELLO = ('Ponticello di San Michele', [(-59.9, -176.4), (-64.5, -179.8), (-69.3, -183.2), (-73.5, -186.0)])
# Il guado di Capotenda (blocco N5, eccezione approvata dal committente il 14/10/2026, come il ponticello): i sassi
# piatti sul torrente (OSM w578916734, w578916735 con ford=stepping_stones) e i primi 9 m di w578916733 sull'altra
# sponda. Il segmento Overture che li contiene esce dalla zolla e la pipeline lo scarterebbe intero: qui i punti OSM,
# dal nodo db9552 (fine di w578916728) al greto, dove la figurina gira con la goccia (GOCCE_PIEDI).
GUADO = ('Guado di Capotenda', [(-575.3, 1284.6), (-565.8, 1286.4), (-556.9, 1288.0), (-554.2, 1291.0), (-550.5, 1294.2)])
# Tratti a piedi ciechi che finiscono in uno slargo reale: restano, e la figurina gira con la goccia (blocco N2,
# eccezione come le gocce del mezzo). Punto dove finiscono.
GOCCE_PIEDI = [
    (-73.5, -186.0),              # oltre il ponticello di San Michele, sul promontorio delle mura
    (-550.5, 1294.2),             # blocco N5: oltre il guado di Capotenda, sul greto dell'altra sponda (GUADO)
    (-4.5, 107.6),                # blocco N2b: il footway OSM w1195336380 («Calata S. Lucia») finisce davanti alla chiesa di Santa Lucia
    (1590, -572),                 # blocco N4: il giardino del Casino di Meninni finisce nella radura dietro il Casino (GIARDINO_MENINNI)
    (200.3, 242.2),               # blocco 4.7: Larghetto San Francesco (OSM w600751157), goccia davanti alla facciata della chiesa
]
# Raccordi a piedi attraverso un'area pedonale reale, tra due vertici del suo contorno (blocco N2, approvato il
# 05/10/2026 come le aree pedonali della Villa): nome, punti, superficie (SUPERFICI).
RACCORDI_PIEDI = [
    # i Gradoni San Giovanni Battista finiscono sul vertice (89.3, -126.6) dell'area pedonale di Piazza Pellicciari
    # (OSM w469108906, surface=concrete); Via Marconi tocca la stessa area nel vertice (103.2, -115.5)
    ('Piazza Giuseppe Pellicciari', [(89.3, -126.6), (103.2, -115.5)], 2),
]
# Blocco N2: vie cieche del centro storico che si disegnano (decorative, non percorribili) perché portano a un luogo;
# e vie documentate nel rilievo 4.12 (decisione del committente dell'08/11/2026)
DECO_Z0 = {
    1384781495,                        # Via Giacomo Leopardi, fino al cancello di Hortus (Street View, ottobre 2025)
    1384781494,                        # Via Giovanni Pascoli
}
SOTTOPASSO_PIEDI = {1288069909}               # sottopassaggio pedonale della stazione (OSM level=-1, tra due scalinate)
# Percorso del ponte: pedonale nella realtà, percorribile nel diorama.
BRIDGE_ROUTE_NAME = 'Via giudice Montea'
BRIDGE_WEST_BOX = (-140, 40, 200, 420)    # sentieri attorno alla Madonna della Stella

# Ciglio del canyon, tracciato a mano (da sud a nord) su belvederi, mura del
# Piaggio, falesie e testate del ponte. Il torrente scorre tra i due cigli.
EAST_RIM = [(-150, -420), (-110, -300), (-95, -230), (-78, -186), (-60, -140), (-45, -70),
            (-30, 20), (-20, 100), (-8, 157), (14, 200), (26, 250), (30, 290), (58, 335),
            (78, 400), (84, 450), (62, 505), (0, 535), (-80, 562), (-150, 640)]
WEST_RIM = [(-240, -420), (-205, -300), (-182, -160), (-168, 20), (-156, 113), (-132, 150),
            (-124, 199), (-106, 249), (-84, 300), (-80, 350), (-62, 400), (-90, 428),
            (-150, 445), (-230, 530), (-260, 640)]

# A sud di San Michele il canyon piega a ovest: qui i cigli vengono dal DTM a 8 m (dove la parete si spiana, letta ogni 25 m
# di nord). Quelli a mano, che tagliavano dritto, restano solo per la guida del centro storico (rioni_profile, centro_guide).
EAST_RIM_SUD = [(-195, -525), (-180, -500), (-175, -475), (-172, -450), (-170, -425), (-155, -400), (-128, -375), (-85, -350),
                (-72, -325), (-70, -300), (-68, -275), (-72, -250)]
WEST_RIM_SUD = [(-272, -525), (-262, -500), (-255, -475), (-252, -450), (-248, -425), (-235, -400), (-215, -375), (-200, -350),
                (-180, -325), (-185, -300), (-190, -275), (-188, -250)]
# A nord del ponte (branch canyon-nord-ponte, 14/12/2026): i cigli a mano tagliavano dritto dove la sponda della città fa due vallecole (verso
# Via Maiorana e sotto la Pineta) e stavano fino a 100 m dal vero. Letti sul DTM a 8 m e sulle curve della CTR, dal ponte alla zolla nord-ovest.
EAST_RIM_NORD = [(58, 335), (95, 352), (128, 374), (157, 379), (176, 393), (168, 425), (142, 462), (124, 500), (112, 530), (80, 547), (50, 575),
                 (27, 606), (14, 624), (-12, 612), (-50, 612), (-88, 625), (-95, 680), (-105, 715), (-122, 738), (-150, 750), (-174, 792), (-210, 818), (-250, 842), (-300, 857)]
WEST_RIM_NORD = [(-84, 300), (-84, 350), (-90, 395), (-105, 422), (-150, 455), (-200, 488), (-242, 520), (-262, 570), (-285, 620), (-318, 665), (-345, 692)]
CIGLIO_SUD = -235                     # m di nord: da qui in giù valgono questi

CACHE = Path(__file__).with_name('.cache')
ROOT = Path(__file__).resolve().parent.parent
OPERE_JSON = ROOT / 'dati' / 'opere.json'   # branch quote-dtm: binari, ponti e rilevati (tools/opere.py; Dati.carica li mette in GEO.rails e GEO.testate)
QUOTE_JSON = ROOT / 'dati' / 'quote.json'   # branch quote-dtm: le griglie delle quote in un file loro (Dati.carica le mette in GEO.dem e GEO.fini)
GEO_JSON = ROOT / 'dati' / 'geo.json'   # refactor v2 (passo 3): i dati non stanno più dentro index.html

# ─────────────────────────────────────────────────────────────────────────────
# Geografia
# ─────────────────────────────────────────────────────────────────────────────
M_LAT = 111132
M_LON = 111320 * math.cos(math.radians(ORIGIN[0]))


def to_local(lon: float, lat: float) -> tuple[float, float]:
    """(lon, lat) → (est, nord) in metri rispetto alla Cattedrale."""
    return ((lon - ORIGIN[1]) * M_LON, (lat - ORIGIN[0]) * M_LAT)


def local_geom(g):
    """Converte una geometria shapely da lon/lat a metri locali."""
    return shapely.transform(g, lambda xy: np.column_stack(((xy[:, 0] - ORIGIN[1]) * M_LON, (xy[:, 1] - ORIGIN[0]) * M_LAT)))


def inside(p, area) -> bool:
    return area[0] <= p[0] <= area[1] and area[2] <= p[1] <= area[3]


def zone_union(zones, margin=0.0):
    """Unione dei rettangoli `zones` (est min/max, nord min/max), ristretta di `margin` m."""
    g = shapely.union_all([box(z[0], z[2], z[1], z[3]) for z in zones])
    return g.buffer(-margin, join_style='mitre') if margin else g


def zone_mask(E, N, pad):
    """Punti della griglia (E, N) dentro una delle zolle, allargate di `pad` m."""
    EE, NN = np.meshgrid(E, N)
    m = np.zeros(EE.shape, bool)
    for z in ZOLLE:
        m |= (EE >= z[0] - pad) & (EE <= z[1] + pad) & (NN >= z[2] - pad) & (NN <= z[3] + pad)
    return m


# Città, P.I.P. e zolle dell'anello prendono vie ed edifici reali; nell'appendice del bosco c'è solo la strada compressa.
CITY_ZONE = zone_union((AREA, PIP, *NUOVE))
CITY_ROADS = zone_union((AREA, PIP, *NUOVE, STRADE_CAVE), ROAD_MARGIN)
ALL_ROADS = zone_union(ZOLLE, ROAD_MARGIN)


# ─────────────────────────────────────────────────────────────────────────────
# 1. Download mirato dei GeoParquet (HTTP Range)
# ─────────────────────────────────────────────────────────────────────────────
SESSION = requests.Session()
if CA_BUNDLE:
    SESSION.verify = CA_BUNDLE


def http_range(url: str, a: int, b: int) -> bytes:
    for attempt in range(4):
        try:
            r = SESSION.get(url, headers={'Range': f'bytes={a}-{b - 1}'}, timeout=180)
            r.raise_for_status()
            return r.content
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


class RangeFile(io.RawIOBase):
    """File remoto in sola lettura per pyarrow: footer in un colpo, il resto a richiesta."""

    def __init__(self, key: str, size: int):
        self.url, self.size, self.pos = BASE_URL + key, size, 0
        flen = struct.unpack('<I', http_range(self.url, size - 8, size - 4))[0]
        self.tail_start = size - flen - 8
        self.tail = http_range(self.url, self.tail_start, size)

    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else min(n, self.size - self.pos)
        if n <= 0:
            return b''
        if self.pos >= self.tail_start:
            d = self.tail[self.pos - self.tail_start:self.pos - self.tail_start + n]
        else:
            d = http_range(self.url, self.pos, self.pos + n)
        self.pos += len(d)
        return d

    def readinto(self, b):
        d = self.read(len(b))
        b[:len(d)] = d
        return len(d)


def list_keys(theme_type: str, release: str = RELEASE) -> list[tuple[str, int]]:
    prefix = f'{release}/{theme_type}/'
    keys, token = [], None
    while True:
        url = BASE_URL + f'?list-type=2&prefix={prefix}'
        if token:
            url += '&continuation-token=' + requests.utils.quote(token, safe='')
        xml = SESSION.get(url, timeout=60).text
        keys += list(zip(re.findall(r'<Key>([^<]+)</Key>', xml), map(int, re.findall(r'<Size>(\d+)</Size>', xml))))
        m = re.search(r'<NextContinuationToken>([^<]+)</NextContinuationToken>', xml)
        if not m:
            return [k for k in keys if k[0].endswith('.parquet')]
        token = m.group(1)


def row_groups_in_bbox(pf, bbox=BBOX) -> list[int]:
    """Indici dei row group le cui statistiche sul bbox intersecano `bbox`."""
    md, hits = pf.metadata, []
    for r in range(md.num_row_groups):
        rg, st = md.row_group(r), {}
        for i in range(rg.num_columns):
            c = rg.column(i)
            if c.path_in_schema.startswith('bbox.') and c.statistics is not None:
                st[c.path_in_schema] = (c.statistics.min, c.statistics.max)
        if (st['bbox.xmin'][0] <= bbox[1] and st['bbox.xmax'][1] >= bbox[0]
                and st['bbox.ymin'][0] <= bbox[3] and st['bbox.ymax'][1] >= bbox[2]):
            hits.append(r)
    return hits


def clean(v):
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items() if x not in (None, [], {})}
    if isinstance(v, list):
        return [clean(x) for x in v]
    return None if isinstance(v, bytes) else v


def download(name: str, theme_type: str, force: bool, release=RELEASE, bbox=BBOX) -> list[dict]:
    CACHE.mkdir(exist_ok=True)
    out = CACHE / f'{name}.json'
    if out.exists() and not force:
        return json.loads(out.read_text())
    keys = list_keys(theme_type, release)
    if not keys:                                      # senza questo controllo --forza sovrascriveva la cache con un elenco vuoto
        sys.exit(f'{release} non è più sul server di Overture: {out.name} resta com\'è (copia di sicurezza della cache: docs/DESIGN.md, 2)')

    def scan(k):
        f = RangeFile(*k)
        return k, f, row_groups_in_bbox(pq.ParquetFile(f), bbox)

    with ThreadPoolExecutor(24) as ex:
        scanned = [s for s in ex.map(scan, keys) if s[2]]
    feats = []
    for (key, size), f, rgs in scanned:
        pf = pq.ParquetFile(f)
        for rg in rgs:
            for row in pf.read_row_group(rg).to_pylist():
                b = row.pop('bbox')
                if b['xmin'] > bbox[1] or b['xmax'] < bbox[0] or b['ymin'] > bbox[3] or b['ymax'] < bbox[2]:
                    continue
                g = shapely.from_wkb(row.pop('geometry'))
                props = clean(row)
                props['geom'] = mapping(g)
                feats.append(props)
    out.write_text(json.dumps(feats, default=str))
    print(f'  {name}: {len(feats)} elementi')
    return feats


def striscia_ovest(data: dict, force: bool) -> None:
    """Aggiunge a `data`, in coda, la striscia a ovest di BBOX (vedi BBOX_OVEST): solo elementi che in `data` non ci sono."""
    def fuori(g):
        x = shape(g).bounds
        return x[2] < BBOX[0] and x[0] < BBOX_OVEST[1] and x[2] > BBOX_OVEST[0] and x[1] < BBOX_OVEST[3] and x[3] > BBOX_OVEST[2]
    conta = {}
    for name in OVEST_TEMI:
        noti = {x['id'] for x in data[name]}
        nuovi = [x for x in download(f'{name}-ovest', THEMES[name], force, RELEASE_OVEST, BBOX_OVEST) if x['id'] not in noti and fuori(x['geom'])]
        data[name] += nuovi
        conta[name] = len(nuovi)
    for name in ('segment', 'connector'):
        noti = {x['id'] for x in data[name]}
        nuovi = [x for x in json.loads((CACHE / 'ampia' / f'{name}.json').read_text()) if x['id'] not in noti and fuori(x['geom'])]
        data[name] += nuovi
        conta[name] = len(nuovi)
    print('  striscia ovest: ' + ', '.join(f'{k} {v}' for k, v in conta.items()))


# ─────────────────────────────────────────────────────────────────────────────
# 2. Rete stradale reale
# ─────────────────────────────────────────────────────────────────────────────
def point_at(pts, t):
    """Punto a frazione t (0..1) della lunghezza di una polilinea, con l'indice del tratto."""
    L = [0.0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + math.dist(a, b))
    target = t * L[-1]
    for i in range(len(pts) - 1):
        if L[i + 1] >= target:
            u = (target - L[i]) / ((L[i + 1] - L[i]) or 1)
            return i, (pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u)
    return len(pts) - 2, pts[-1]


def length(poly):
    return sum(math.dist(a, b) for a, b in zip(poly, poly[1:]))


def osm_ways(s):
    """Vie OSM da cui viene un segmento Overture: [(id, t0, t1)] lungo il segmento."""
    out = []
    for src in s.get('sources') or []:
        rid = src.get('record_id') or ''
        if rid.startswith('w'):
            a, b = src.get('between') or (0, 1)
            out.append((int(rid[1:].split('@')[0]), a, b))
    return out


def rail_lines(segments):
    """Binari (FAL e RFI) come linee in metri locali: servono a riconoscere i sottopassi."""
    return [LineString([to_local(*p) for p in s['geom']['coordinates']]) for s in segments
            if s.get('subtype') == 'rail' and s.get('class') in ('narrow_gauge', 'standard_gauge')]


NOMI_OSM = {682777056: 'Contrada Cozzarolo'}      # coda 04: senza nome in OSM; il nome è quello di Google Maps (cartografia e Street View)


def build_edges(segments, connectors):
    """Spezza i segmenti Overture nei loro connettori → archi tra incroci reali."""
    conn_pos = {c['id']: to_local(*c['geom']['coordinates']) for c in connectors}
    rails = STRtree(rail_lines(segments))
    edges = []
    for s in segments:
        cls, name = s.get('class'), (s.get('names') or {}).get('primary')
        if name:
            # Correzioni toponomastiche verificate (blocco 4.12, approvazione del committente)
            NOMI_CORREZIONI = {
                'Via Carlo Bertocchi': 'Via Carlo Betocchi',
                'Vía Antonio Punzi': 'Via Antonio Punzi',
                'Vía Giacomo Lupi': 'Via Giacomo Lupi',
                'Vía Alchimia': 'Via Alchimia',
                'Vía Alessandro Manzoni': 'Via Alessandro Manzoni',
                'via Dante Alighieri': 'Via Dante Alighieri',
                'via Guardialto Alto': 'Via Guardialto Alto',
                'Via Michealangelo Calderoni': 'Via Michelangelo Calderoni',
            }
            name = NOMI_CORREZIONI.get(name, name)
        if s.get('subtype') != 'road':
            continue
        pts = [to_local(*p) for p in s['geom']['coordinates']]
        ways = osm_ways(s)
        ids = {w for w, _, _ in ways}
        walk_osm = bool(ids & WALK_OSM)
        name = name or next((NOMI_OSM[w] for w in ids if w in NOMI_OSM), None)
        on_bridge_route = name == BRIDGE_ROUTE_NAME and cls != 'steps'
        near_bridge_west = cls in ('footway', 'path') and not walk_osm and any(
            BRIDGE_WEST_BOX[0] < p[0] < BRIDGE_WEST_BOX[1] and BRIDGE_WEST_BOX[2] < p[1] < BRIDGE_WEST_BOX[3] for p in pts)
        to_castle = (cls in ('track', 'service') and all(inside(p, CASTLE_BOX) for p in pts)) or (cls == 'service' and bool(ids & SERVIZIO_OSM))
        if to_castle:
            cls = 'track'
        # vie senza classe (per lo più traverse cieche dei quartieri nuovi): solo da guardare
        deco = cls == 'unknown'
        # marciapiedi, passaggi e scalinate del centro storico: si percorrono a piedi (blocco G);
        # dal blocco M2 anche i tratti reali scelti per id OSM (WALK_OSM), in tutta la città
        walk = (cls in WALK and not on_bridge_route and not near_bridge_west and all(inside(p, Z0) for p in pts)) or walk_osm
        if cls not in DRIVABLE and not on_bridge_route and not near_bridge_west and not to_castle and not deco and not walk:
            continue
        flags = s.get('road_flags') or []
        cuts = [(c['at'], c['connector_id']) for c in s.get('connectors', [])]
        spans = {'is_bridge': [], 'is_tunnel': []}
        for f in flags:
            for v in f.get('values', []):
                if v in spans:
                    between = f.get('between') or [0, 1]
                    k = len(spans[v])
                    spans[v].append(between)
                    # blocco M2: un nome per ogni galleria (prima le gallerie di un segmento finivano nello stesso nodo)
                    cuts += [(between[0], f'{v}-a{k}:{s["id"]}'), (between[1], f'{v}-b{k}:{s["id"]}')]
        cuts = sorted(set(cuts))
        # Blocco M2: le gallerie di un segmento che passa sotto i binari restano tutte (sono un sottopasso solo)
        under_rails = False
        for a, b in spans['is_tunnel']:
            i0, p0 = point_at(pts, a)
            i1, p1 = point_at(pts, b)
            line = LineString([p0] + pts[i0 + 1:i1 + 1] + [p1])
            under_rails |= any(rails.geometries[i].intersects(line) for i in rails.query(line))
        for (t0, c0), (t1, c1) in zip(cuts, cuts[1:]):
            if t1 - t0 < 1e-6:
                continue
            mid = (t0 + t1) / 2
            i0, p0 = point_at(pts, t0)
            i1, p1 = point_at(pts, t1)
            poly = [p0] + pts[i0 + 1:i1 + 1] + [p1]
            osm = {w for w, a, b in ways if a <= mid <= b} or ids
            tunnel = any(a <= mid <= b for a, b in spans['is_tunnel'])
            if tunnel and not under_rails:
                # Blocco M2: le gallerie sotto i binari (Corso Giuseppe di Vittorio, Via Falcone e Borsellino)
                # sono sottopassi veri: restano, con il flag `tunnel`; le altre gallerie non si vedono.
                continue
            edges.append({
                'a': c0, 'b': c1, 'poly': poly, 'cls': cls, 'name': name or next((WALK_NOMI[w] for w in osm if w in WALK_NOMI), None), 'osm': osm,
                'bridge': any(a <= mid <= b for a, b in spans['is_bridge']),
                'foot': cls not in DRIVABLE and not to_castle and not deco, 'deco': deco,
                'walk': walk and (cls in WALK or bool(osm & WALK_OSM)),
                'tunnel': tunnel or bool(osm & SOTTOPASSO_PIEDI),
            })
    # posizioni dei nodi: connettori reali o punti di taglio
    pos = dict(conn_pos)
    for e in edges:
        pos.setdefault(e['a'], e['poly'][0])
        pos.setdefault(e['b'], e['poly'][-1])
    return edges, pos


def merge_close_nodes(edges, pos, tol=0.8):
    """Unisce nodi a meno di `tol` metri (connettori duplicati, tagli coincidenti)."""
    parent = {n: n for n in pos}

    def find(n):
        while parent[n] != n:
            parent[n] = parent[parent[n]]
            n = parent[n]
        return n

    items = list(pos.items())
    tree = STRtree([Point(p) for _, p in items])
    for i, (n, p) in enumerate(items):
        for j in tree.query(Point(p).buffer(tol)):
            if j != i and math.dist(p, items[j][1]) <= tol:
                parent[find(items[j][0])] = find(n)
    out = []
    for e in edges:
        a, b = find(e['a']), find(e['b'])
        if a == b and length(e['poly']) < 2:
            continue
        out.append({**e, 'a': a, 'b': b})
    return out, {find(n): p for n, p in pos.items()}


def degrees(edges):
    d = collections.Counter()
    for e in edges:
        d[e['a']] += 1
        d[e['b']] += 1
    return d


def two_core(edges):
    """Pota iterativamente i nodi di grado 1: restano solo vie senza vicoli ciechi."""
    while True:
        d = degrees(edges)
        kept = [e for e in edges if d[e['a']] >= 2 and d[e['b']] >= 2]
        if len(kept) == len(edges):
            return kept
        edges = kept


def teardrop(leaf, direction, r):
    """Inversione a goccia davanti al nodo cieco: due semiarchi foglia→Q e Q→foglia."""
    fx, fy = direction
    nx, ny = -fy, fx
    P = lambda a, b: (leaf[0] + fx * a * r + nx * b * r, leaf[1] + fy * a * r + ny * b * r)
    q = P(2.4, 0)
    return q, [leaf, P(0.9, -0.85), P(1.9, -0.75), q], [q, P(1.9, 0.75), P(0.9, 0.85), leaf]


def add_turnarounds(core, extra, pos, buildings_tree, buildings, prune=True, walls=(), ostacoli=()):
    """
    Aggiunge le vie cieche selezionate. A ogni foglia prova a inserire
    un'inversione a goccia che non tocchi gli edifici; se non c'è spazio,
    pota l'ultimo tratto e riprova sulla nuova foglia (con prune=False la lascia com'è).
    `walls` vale solo per le gocce della figurina, `ostacoli` per tutte (blocco N4: il muro di cinta del Casino di Meninni).
    """
    edges = core + extra
    loops = 0
    tried = set()
    area = ALL_ROADS
    while True:
        d = degrees(edges)
        leaves = [n for n, k in d.items() if k == 1 and (prune or n not in tried)]
        if not leaves:
            return edges, loops
        for leaf in leaves:
            e = next(x for x in edges if leaf in (x['a'], x['b']))
            poly = e['poly'] if e['b'] == leaf else e['poly'][::-1]
            tail = next((p for p in reversed(poly[:-1]) if math.dist(p, poly[-1]) > 1.5), poly[0])
            dx, dy = poly[-1][0] - tail[0], poly[-1][1] - tail[1]
            dl = math.hypot(dx, dy) or 1
            placed = None
            walk = bool(e.get('walk'))                  # blocco N2: la goccia della figurina è piccola
            if leaf not in tried:
                tried.add(leaf)
                for r in ((2.4, 2.0, 1.7) if walk else (6.0, 5.0, 4.2)):
                    for ang in (0, 25, -25, 50, -50, 75, -75):
                        c, s = math.cos(math.radians(ang)), math.sin(math.radians(ang))
                        f = ((dx * c - dy * s) / dl, (dx * s + dy * c) / dl)
                        q, right, left = teardrop(pos[leaf], f, r)
                        shape_ = LineString(right + left[1:]).buffer(1.1 if walk else 2.3)
                        if not area.contains(shape_):
                            continue
                        hit = any(buildings[i].buffer(-0.3).intersects(shape_) for i in buildings_tree.query(shape_))
                        hit = hit or (walk and any(w.intersects(shape_) for w in walls))   # blocco N2: la figurina non gira nelle mura
                        hit = hit or any(w.intersects(shape_) for w in ostacoli)
                        if not hit:
                            placed = (q, right, left)
                            break
                    if placed:
                        break
            if placed or not prune:
                if not placed:
                    break
                q, right, left = placed
                qid = f'inv:{leaf}'
                pos[qid] = q
                base = {'cls': e['cls'], 'name': e['name'], 'bridge': False, 'foot': e['foot'], 'turn': True, 'walk': walk,
                        'surf': (e.get('surf') or {}) if walk else {}}
                edges.append({**base, 'a': leaf, 'b': qid, 'poly': right})
                edges.append({**base, 'a': qid, 'b': leaf, 'poly': left})
                loops += 1
            else:
                edges = [x for x in edges if x is not e]
            break                                   # ricalcola i gradi dopo ogni modifica


def dead_end_trees(all_edges, core):
    """Rami potati attaccati al nucleo, raggruppati ad albero."""
    core_ids = {id(e) for e in core}
    core_nodes = {e['a'] for e in core} | {e['b'] for e in core}
    pruned = [e for e in all_edges if id(e) not in core_ids]
    adj = collections.defaultdict(list)
    for e in pruned:
        adj[e['a']].append(e)
        adj[e['b']].append(e)
    seen, trees = set(), []
    for e in pruned:
        if id(e) in seen:
            continue
        stack, tree = [e], []
        while stack:
            x = stack.pop()
            if id(x) in seen:
                continue
            seen.add(id(x))
            tree.append(x)
            for n in (x['a'], x['b']):
                if n not in core_nodes:
                    stack += [y for y in adj[n] if id(y) not in seen]
        if any(x['a'] in core_nodes or x['b'] in core_nodes for x in tree):
            trees.append(tree)
    return trees


def largest_component(edges):
    adj = collections.defaultdict(list)
    for e in edges:
        adj[e['a']].append(e['b'])
        adj[e['b']].append(e['a'])
    best, seen = set(), set()
    for n in adj:
        if n in seen:
            continue
        comp, stack = set(), [n]
        while stack:
            x = stack.pop()
            if x in comp:
                continue
            comp.add(x)
            stack += adj[x]
        seen |= comp
        if len(comp) > len(best):
            best = comp
    return [e for e in edges if e['a'] in best]


def merge_chains(edges):
    """Unisce i tratti consecutivi della stessa via separati da nodi di grado 2."""
    changed = True
    while changed:
        changed = False
        d = degrees(edges)
        inc = collections.defaultdict(list)
        for e in edges:
            inc[e['a']].append(e)
            inc[e['b']].append(e)
        for n, k in d.items():
            if k != 2:
                continue
            e1, e2 = inc[n]
            if e1 is e2 or e1['name'] != e2['name'] or e1['bridge'] or e2['bridge'] \
                    or e1['foot'] != e2['foot'] or e1.get('walk') != e2.get('walk') or e1.get('turn') or e2.get('turn') \
                    or e1.get('tunnel') != e2.get('tunnel') \
                    or (e1['cls'] == 'track') != (e2['cls'] == 'track'):
                continue
            p1 = e1['poly'] if e1['b'] == n else e1['poly'][::-1]
            a1 = e1['a'] if e1['b'] == n else e1['b']
            p2 = e2['poly'] if e2['a'] == n else e2['poly'][::-1]
            b2 = e2['b'] if e2['a'] == n else e2['a']
            if a1 == b2:
                continue                                 # eviterebbe un anello su sé stesso
            surf = dict(e1.get('surf') or {})
            for k, v in (e2.get('surf') or {}).items():
                surf[k] = surf.get(k, 0) + v
            merged = {**e1, 'a': a1, 'b': b2, 'poly': p1 + p2[1:],
                      'cls': e1['cls'] if length(p1) >= length(p2) else e2['cls'], 'surf': surf}
            edges = [x for x in edges if x is not e1 and x is not e2] + [merged]
            changed = True
            break
    return edges


def midpoint(poly):
    return point_at(poly, 0.5)[1]


# Strada per il Bosco Difesa Grande: tracciato reale dal bordo sud della città al rifugio
# (Overture Maps, fuori dalla zolla: provinciale Matera–Gravina fino alla svolta, poi la strada
# senza nome verso il bosco e l'ultimo tratto fino al rifugio), circa 5,6 km in metri locali.
BOSCO_ROUTE = [(413, -1151), (469, -1240), (501, -1291), (667, -1516), (723, -1579), (786, -1700),
               (790, -1716), (789, -2013), (773, -2066), (491, -2881),
               (450, -2900), (422, -2926), (400, -2972), (414, -3139), (468, -3340), (499, -3511), (519, -3784),
               (191, -4130), (167, -4149), (84, -4268), (-106, -4866), (-214, -5287), (-269, -5428),
               (-441, -5485), (-614, -5592), (-750, -5701), (-785, -5732), (-773, -5662)]
BOSCO_TURN = 9                            # indice della svolta: fin qui è la provinciale
BOSCO_START = (356, -1060)                # incrocio della provinciale con Via Fosse Ardeatine (in città)
BOSCO_SCALA = 0.125                       # 5,6 km → 0,7 km: angoli reali, lunghezze accorciate
BOSCO_PROVINCIALE = 'Strada provinciale Matera Gravina'


def chaikin(pts, rounds=2):
    """Smussa gli spigoli di una polilinea (estremi fermi): curve morbide, direzioni invariate."""
    for _ in range(rounds):
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            out += [(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1])]
        pts = out[:1] + out[2:-1] + [pts[-1]]
    return pts


# Blocco L (decisioni del 30/09/2026): dall'area Quercus la strada reale asfaltata (OSM w107709083,
# w1068957585, w1068957584, w252747452; su Google la SP158) scende per 3,2 km fino all'incrocio con
# Contrada Annunziata davanti al vivaio forestale. Si comprime con la stessa regola; le zone attorno
# all'area Quercus e al vivaio restano a scala reale (ZONA_Q, ZONA_V: rettangoli in metri reali).
QUERCUS_A = 24                            # da questo punto di BOSCO_ROUTE la strada è a scala reale (area Quercus)
BOSCO_J = (-785.2, -5732.3)               # incrocio sotto l'area Quercus (OSM): di qui la via di servizio e la strada del vivaio
VIVAIO_ROUTE = [BOSCO_J, (-949, -5872), (-979, -5887), (-1001, -5894), (-1059, -5906), (-1092, -5905), (-1118, -5900),
                (-1145, -5895), (-1181, -5909), (-1337, -6048), (-1357, -6062), (-1407, -6093), (-1571, -6189), (-1605, -6212),
                (-1653, -6269), (-1740, -6413), (-1798, -6497), (-1839, -6532), (-1880, -6558), (-1920, -6596), (-1999, -6700),
                (-2021, -6718), (-2166, -6814), (-2194, -6843), (-2255, -6932), (-2268, -6948), (-2333, -7009), (-2428, -7089),
                (-2499, -7163), (-2548, -7228), (-2628, -7339), (-2687, -7396), (-2752, -7429), (-2826, -7452), (-2869, -7456),
                (-2964, -7443), (-2988, -7446), (-3008, -7458), (-3029, -7487), (-3076, -7561), (-3102, -7569), (-3123, -7563),
                (-3143, -7562), (-3160, -7571), (-3192, -7570), (-3198, -7575), (-3209.5, -7590.7)]
VIVAIO_REAL = 35                          # da (-2964, -7443) la strada è di nuovo a scala reale (zona del vivaio)
ZONA_Q = (-960, -610, -5770, -5470)       # area Quercus, a scala reale
ZONA_V = (-3470, -2955, -7800, -7290)     # vivaio, Base Scout, area pic-nic, a scala reale (blocco M2: con l'anello V2 e la vasca grande)
# Sentieri reali attorno all'area Quercus (OSM highway=path) che chiudono anelli con la via di servizio
# w647001048: circa 490 m a scala reale, lontano dalla strada del vivaio (anello nord).
QUERCUS_SERVIZIO = 647001048
QUERCUS_USCITA = 'bosco:quercus-est'      # l'altro capo della via di servizio, 190 m prima sulla strada: ingresso e uscita dell'area
QUERCUS_SENTIERI = {647001042, 647001043, 647001044, 647001046, 647001047, 759847416, 773874702}
BOSCO_BRUCIATO = [(-950, -825, -5665, -5540), (-745, -612, -5760, -5662)]   # alberi morti grigi (satellite, solo riferimento visivo)
# Punti senza dati OSM (solo riferimento visivo dal satellite e indicazioni del committente), in metri reali.
BOSCO_PUNTI = {
    'picnic': (-3108, -7507),                 # area pic-nic davanti al vivaio, a nord della strada (committente)
    'scritta': (-3136, -7539, 21.6),          # «SIC DIFESA GRANDE» sul pendio, rivolta alla strada: centro e direzione del testo
    'aiuole': (-3060, -7690),                 # aiuole del vivaio in file, a sud-est degli edifici
}
# Dove il blocco L metteva il maneggio (che non c'è): serve solo a lasciare il parcheggio com'era.
MANEGGIO_EX = (-749, -5643)
BOSCO_OVERPASS = """[out:json][timeout:160];
(way["highway"](40.740,16.365,40.775,16.420);way["building"](40.740,16.365,40.775,16.420);
 way["leisure"](40.740,16.365,40.775,16.420);way["amenity"](40.740,16.365,40.775,16.420);
 way["landuse"~"reservoir|basin"](40.740,16.365,40.775,16.420);
 way["natural"="wood"](40.735,16.36,40.785,16.425););out tags geom;"""


def overpass_cached(name, query):
    """Query Overpass piccola con la sua cache (tools/.cache/<name>.json): così overpass.json non si riscarica."""
    out = CACHE / f'{name}.json'
    if not out.exists():
        for url in (OVERPASS_URL, 'https://overpass.private.coffee/api/interpreter'):
            try:
                r = SESSION.post(url, data={'data': query}, timeout=200,
                                 headers={'User-Agent': 'gravina-3d (github.com/giuseppecassano5bit/gravina-3d)', 'Accept': 'application/json'})
                r.raise_for_status()
                r.json()
                out.write_text(r.text)
                break
            except (requests.RequestException, ValueError):
                time.sleep(5)
    return json.loads(out.read_text())['elements']


def overpass_bosco():
    """Dati OSM del Bosco Difesa Grande (sentieri, edifici, campi, vasche, poligono del bosco), in cache."""
    return overpass_cached('bosco', BOSCO_OVERPASS)


def bosco_chain():
    """
    Tracciato compresso: ogni tratto reale si accorcia di BOSCO_SCALA mantenendo la direzione (gli
    angoli restano quelli reali); i tratti nelle zone Quercus e vivaio restano a scala reale.
    Restituisce (provinciale, svolta→Quercus, Quercus→vivaio, ancore) in metri del diorama; le ancore
    dicono dove cade nel diorama il punto reale da cui parte ogni zona a scala reale.
    """
    o = BOSCO_ROUTE[0]
    sc = lambda q: (o[0] + (q[0] - o[0]) * BOSCO_SCALA, o[1] + (q[1] - o[1]) * BOSCO_SCALA)
    a = chaikin([BOSCO_START] + [sc(q) for q in LineString(BOSCO_ROUTE[:BOSCO_TURN + 1]).simplify(30).coords])

    def walk(start_d, pieces):
        pts, d = [start_d], start_d
        for real, scale in pieces:
            seg = [d]
            q = list(LineString(real).simplify(30 if scale < 1 else 1).coords)
            for p0, p1 in zip(q, q[1:]):
                d = (d[0] + (p1[0] - p0[0]) * scale, d[1] + (p1[1] - p0[1]) * scale)
                seg.append(d)
            pts += (chaikin(seg) if scale < 1 else seg)[1:]
        return pts
    route = BOSCO_ROUTE[:QUERCUS_A + 2] + [BOSCO_J]
    A = route[QUERCUS_A]
    b = walk(a[-1], [(route[BOSCO_TURN:QUERCUS_A + 1], BOSCO_SCALA), (route[QUERCUS_A:], 1)])
    dA = (b[-1][0] - (BOSCO_J[0] - A[0]), b[-1][1] - (BOSCO_J[1] - A[1]))
    R = VIVAIO_ROUTE[VIVAIO_REAL]
    c = walk(b[-1], [(VIVAIO_ROUTE[:VIVAIO_REAL + 1], BOSCO_SCALA), (VIVAIO_ROUTE[VIVAIO_REAL:], 1)])
    dR = (c[-1][0] - (VIVAIO_ROUTE[-1][0] - R[0]), c[-1][1] - (VIVAIO_ROUTE[-1][1] - R[1]))
    return a, b, c, {'Q': (A, dA), 'V': (R, dR), 'J': b[-1]}


def bosco_map(p, anchors, ref=None):
    """
    Punto reale → diorama: a scala reale nelle zone Quercus e vivaio, altrimenti a lato del tracciato
    compresso (per una sagoma intera si passa `ref`, il suo centro: tutti i punti usano lo stesso vertice).
    """
    ref = ref or p
    for key, zone in (('Q', ZONA_Q), ('V', ZONA_V)):
        if inside(ref, zone):
            (A, dA) = anchors[key]
            return (dA[0] + p[0] - A[0], dA[1] + p[1] - A[1])
    # a lato della strada compressa: il vertice reale più vicino, più lo scarto reale
    (J, dJ) = BOSCO_J, anchors['J']
    q = min(VIVAIO_ROUTE[:VIVAIO_REAL + 1], key=lambda v: math.dist(v, ref))
    return (dJ[0] + (q[0] - J[0]) * BOSCO_SCALA + p[0] - q[0], dJ[1] + (q[1] - J[1]) * BOSCO_SCALA + p[1] - q[1])


def bosco_real(d, anchors, route_d, route_r):
    """Diorama → punto reale (per l'uso del suolo): nelle zone a scala reale esatto, altrimenti a lato del tracciato."""
    for key, zone in (('Q', ZONA_Q), ('V', ZONA_V)):
        A, dA = anchors[key]
        r = (A[0] + d[0] - dA[0], A[1] + d[1] - dA[1])
        if inside(r, zone):
            return r
    k = int(np.argmin(np.hypot(route_d[:, 0] - d[0], route_d[:, 1] - d[1])))
    return (route_r[k][0] + d[0] - route_d[k][0], route_r[k][1] + d[1] - route_d[k][1])


def bosco_site():
    """Fondo della strada del vivaio: (punto finale, direzione)."""
    c = bosco_chain()[2]
    (x0, y0), (x1, y1) = c[-2], c[-1]
    l = math.hypot(x1 - x0, y1 - y0) or 1
    return (x1, y1), ((x1 - x0) / l, (y1 - y0) / l)


# Blocco M2: anello V2 attorno al vivaio (691 m, tutte vie OSM reali), dalla goccia di Contrada Annunziata.
VIVAIO_ANELLO = {252747455, 621213285, 409090222, 647001064, 146025991, 621213286}


def bosco_ways(elements, anchors, pos, ids=None, junction=None, jid='bosco:quercus', drive=QUERCUS_SERVIZIO, prefix='q'):
    """
    Tratti tra i nodi condivisi di vie OSM attorno all'area Quercus (via di servizio e sentieri) o al vivaio
    (anello V2), a scala reale. `junction` è il punto reale dell'incrocio con la strada, che diventa il nodo `jid`.
    """
    K = lambda g: (round(g['lon'], 7), round(g['lat'], 7))
    ids, fine = ids or QUERCUS_SENTIERI | {QUERCUS_SERVIZIO}, None
    ways = {el['id']: el for el in elements if el.get('type') == 'way' and el['id'] in ids}
    count = collections.Counter(K(g) for w in ways.values() for g in w['geometry'])
    if junction is None:
        g = ways[QUERCUS_SERVIZIO]['geometry']
        jkey, fine = K(g[0]), K(g[-1])                        # la via di servizio parte dall'incrocio e torna sulla strada: un anello
        count[fine] += 1
    else:
        jkey = min((K(g) for w in ways.values() for g in w['geometry']), key=lambda k: math.dist(to_local(*k), junction))
    count[jkey] += 1
    names, out = {}, []
    base = {'bridge': False, 'deco': False, 'name': None, 'osm': set(), 'tunnel': False}
    for wid, w in ways.items():
        g = w['geometry']
        cur = [g[0]]
        for pt in g[1:]:
            cur.append(pt)
            if count[K(pt)] > 1 or pt is g[-1]:
                ends = (K(cur[0]), K(cur[-1]))
                if all(count[k] > 1 for k in ends) and ends[0] != ends[1]:
                    nids = []
                    for k, gp in zip(ends, (cur[0], cur[-1])):
                        nid = jid if k == jkey else QUERCUS_USCITA if k == fine else names.setdefault(k, f'bosco:{prefix}{len(names)}')
                        pos.setdefault(nid, bosco_map(to_local(gp['lon'], gp['lat']), anchors))
                        nids.append(nid)
                    poly = [bosco_map(to_local(q['lon'], q['lat']), anchors) for q in cur]
                    poly[0], poly[-1] = pos[nids[0]], pos[nids[1]]
                    path = wid != drive
                    out.append({**base, 'a': nids[0], 'b': nids[1], 'poly': poly, 'cls': 'path' if path else 'unclassified',
                                'foot': path, 'walk': path, 'osm': {wid}})
                cur = [pt]
    return out


def bosco_road(core, pos, elements):
    """Archi della strada compressa (fino al vivaio), più via di servizio e sentieri dell'area Quercus."""
    nodes = {n for e in core for n in (e['a'], e['b'])}
    start = min(nodes, key=lambda n: math.dist(pos[n], BOSCO_START))
    if math.dist(pos[start], BOSCO_START) > 3:
        print('  ATTENZIONE: incrocio di partenza della strada del bosco non trovato')
        return [], []
    a, b, c, anchors = bosco_chain()
    a[0] = pos[start]
    pos['bosco:svolta'], pos['bosco:quercus'], pos['bosco:vivaio'] = a[-1], b[-1], c[-1]
    base = {'bridge': False, 'foot': False, 'deco': False}
    real = length(BOSCO_ROUTE[:QUERCUS_A + 2]) + length(VIVAIO_ROUTE)
    print(f'  strada del bosco: {length(a) + length(b) + length(c):.0f} m (tracciato reale {real:.0f} m, scala {BOSCO_SCALA}; '
          f'fino all\'area Quercus {length(a) + length(b):.0f} m, poi {length(c):.0f} m fino al vivaio)')
    q = to_local(*[(g['lon'], g['lat']) for el in elements if el.get('id') == QUERCUS_SERVIZIO for g in el['geometry'][-1:]][0])
    lb = LineString(b)
    taglio = lb.project(Point(bosco_map(q, anchors)))
    pos[QUERCUS_USCITA] = lb.interpolate(taglio).coords[0]
    b1, b2 = (list(shapely.ops.substring(lb, *x).coords) for x in ((0, taglio), (taglio, lb.length)))
    b1[-1] = b2[0] = pos[QUERCUS_USCITA]
    paths = bosco_ways(elements, anchors, pos)
    print(f'  area Quercus: via di servizio {sum(length(e["poly"]) for e in paths if not e["walk"]):.0f} m, '
          f'sentieri {sum(length(e["poly"]) for e in paths if e["walk"]):.0f} m a scala reale')
    # Blocco M2: anello V2 del vivaio dalla goccia, e il sentiero della Base Scout (eccezione approvata)
    ring = bosco_ways(elements, anchors, pos, VIVAIO_ANELLO, VIVAIO_ROUTE[-1], 'bosco:vivaio', None, 'v')
    print(f'  vivaio: anello V2 {sum(length(e["poly"]) for e in ring):.0f} m a scala reale')
    paths += ring
    # Contrada Annunziata oltre l'incrocio del vivaio (OSM w252747446): si vede, non si percorre.
    deco = []
    for el in elements:
        if el.get('type') == 'way' and el['id'] == 252747446:
            real_pts = [to_local(g['lon'], g['lat']) for g in el['geometry']]
            keep = [bosco_map(q, anchors) for q in real_pts if inside(q, (ZONA_V[0] + 15, ZONA_V[1], ZONA_V[2] + 15, ZONA_V[3]))]
            if len(keep) > 1:
                deco.append({**base, 'a': None, 'b': None, 'poly': keep, 'cls': 'unclassified', 'name': None})
    base = {**base, 'osm': set(), 'tunnel': False, 'walk': False}
    road = [{**base, 'a': start, 'b': 'bosco:svolta', 'poly': a, 'cls': 'secondary', 'name': BOSCO_PROVINCIALE},
            {**base, 'a': 'bosco:svolta', 'b': QUERCUS_USCITA, 'poly': b1, 'cls': 'tertiary', 'name': None},
            {**base, 'a': QUERCUS_USCITA, 'b': 'bosco:quercus', 'poly': b2, 'cls': 'tertiary', 'name': None},
            {**base, 'a': 'bosco:quercus', 'b': 'bosco:vivaio', 'poly': c, 'cls': 'tertiary', 'name': None, 'vivaio': True}]
    for name, where, parts in PERCORSI:
        if where == 'vivaio':
            mapped = [[bosco_map(q, anchors) for q in part] for part in parts]
            scout = walk_paths(name, mapped, road, pos, host=lambda e: e.get('vivaio'))
            print(f'  {name}: {sum(length(e["poly"]) for e in scout):.0f} m')
            paths += scout
    return road + paths, deco


# ─────────────────────────────────────────────────────────────────────────────
# Blocco M2 · a piedi, zone pedonali, vie cieche fino ai luoghi
# ─────────────────────────────────────────────────────────────────────────────
M2_ZONE = {'robinson': '40.82154,16.41186,40.82469,16.41660', 'villa': '40.81587,16.41506,40.81758,16.41850',
           'meninni': '40.81092,16.42978,40.81416,16.43453', 'stazione': '40.82451,16.41779,40.82613,16.41969',
           'colacola': '40.81776,16.43477,40.81902,16.43714', 'fiera': '40.82550,16.41031,40.82712,16.41482'}
def osm_m2():
    """Dati OSM delle zone del blocco M2 (parchi, Villa, Casino di Meninni, stazione, Fiera, ponti dei binari), in cache."""
    bb = OVERPASS_BBOX
    return overpass_cached('m2', f"""[out:json][timeout:160];
({''.join(f'nwr({b});' for b in M2_ZONE.values())}
 way["railway"]["bridge"]({bb});way["highway"]["tunnel"]({bb});way["highway"]["layer"~"^-"]({bb});
 node["railway"~"level_crossing|crossing"]({bb});way["railway"~"platform"]({bb});
);out tags geom;""")


def osm_polygon(elements, wid):
    for el in elements:
        if el.get('type') == 'way' and el['id'] == wid and el.get('geometry'):
            return Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']]).buffer(0)
    return None


# Nomi dei tratti a piedi senza nome in OSM (per targa e cartelli)
WALK_NOMI = {578892844: 'Sentiero degli scavi', 682777030: 'Sentiero degli scavi', 682776965: 'Sentiero degli scavi',
             1288066843: 'Pineta Parco Robinson', 1288066841: 'Pineta Parco Robinson', 1288066847: 'Pineta Parco Robinson',
             1288066840: 'Pineta Parco Robinson', 1288066845: 'Pineta Parco Robinson', 1288066844: 'Parco Robinson',
             1288066842: 'Parco Robinson', 1288066846: 'Parco Robinson', 1288069906: 'Scale della stazione',
             1288069907: 'Scale della stazione', 1288069908: 'Scale della stazione', 1288069910: 'Scale della stazione',
             1288069909: 'Sottopassaggio della stazione', 1195312391: 'Villa Comunale', 1195312392: 'Villa Comunale',
             1195312390: 'Villa Comunale', 1195312393: 'Villa Comunale', 1195312394: 'Villa Comunale',
             # blocco N5: in OSM non hanno nome
             682777028: 'Sentiero di Capotenda', 682777027: 'Sentiero di Capotenda', 682777029: 'Sentiero di Capotenda',
             682777031: 'Sentiero di Capotenda', 578916724: 'Sentiero di Capotenda', 578916725: 'Sentiero di Capotenda',
             578916726: 'Sentiero di Capotenda', 578916727: 'Sentiero di Capotenda', 578916728: 'Sentiero di Capotenda',
             # blocco 4.7
             600751157: 'Larghetto San Francesco'}


def luoghi_m2(elements):
    """
    GEO.m2: sagome e punti OSM dei luoghi del blocco M2 (Pineta e Parco Robinson, Monumento ai Caduti con le
    panchine della Villa, monumento alla Cola Cola), in metri locali.
    """
    ways = {el['id']: el for el in elements if el.get('type') == 'way' and el.get('geometry')}
    nodes = {el['id']: el for el in elements if el.get('type') == 'node'}
    ring = lambda w: flat([to_local(g['lon'], g['lat']) for g in ways[w]['geometry'][:-1]]) if w in ways else []
    pt = lambda n: [round(v, 1) for v in to_local(nodes[n]['lon'], nodes[n]['lat'])] if n in nodes else None
    villa = osm_polygon(elements, 327411255)
    benches = []
    for el in nodes.values():
        t = el.get('tags') or {}
        e, n = to_local(el['lon'], el['lat'])
        if t.get('amenity') == 'bench' and villa is not None and villa.buffer(2).contains(Point(e, n)):
            benches.append([round(e, 1), round(n, 1), 1 if t.get('backrest') == 'yes' else 0])
    out = {
        'robinson': ring(473031981),                     # Pineta Parco Robinson (leisure=park, pini)
        'giochi': pt(5659135030),                         # leisure=playground
        'busto': ring(411137974),                         # historic=memorial, bust, al centro dei vialetti
        'fontanella': pt(5659135226),                     # amenity=drinking_water
        'belvederi': [p for p in (pt(11945189869), pt(11945189969)) if p],
        'riparo': pt(5659135225),                         # amenity=shelter, «Observation»
        'caduti': ring(411137249),                        # Monumento ai Caduti (Q136344179)
        'panchine': sorted(benches),                      # panchine OSM della Villa Comunale
        'fontane': [p for p in (pt(4630401137), pt(4630401138)) if p],   # «Fontanone gemello»
        'colacola': ring(411137509),                      # historic=memorial: monumento alla Cola Cola (Via Bari)
    }
    if not luoghi_m2.detto:
        luoghi_m2.detto = True
        print(f'  luoghi del blocco M2: {len(benches)} panchine nella Villa, '
              + ', '.join(k for k, v in out.items() if not v) + (' mancanti' if not all(out.values()) else 'tutto trovato'))
    return out


luoghi_m2.detto = False


# Vie cieche reali che diventano percorribili fino a un punto, con l'inversione a goccia (committente,
# 01/10/2026, come la strada del Bosco): id OSM della via, punto dove finisce, perché.
VIE_CIECHE = [
    (946720266, (-140, 1044)),      # strada della Fiera fino al parcheggio dello stadio (w1340515588): la goccia resta fuori dalla recinzione
    (1158532123, (1559, -816)),     # blocco N5b: via Guardialto Alto fino al piazzale dei campi di Sportland (vedi SERVIZIO_OSM)
]
# Blocco N5b (piano approvato dal committente il 14/10/2026, risposta «1b»; eccezione scritta in CLAUDE.md): la SP201 torna
# percorribile oltre lo sterrato del Casino di Meninni fino al bivio di via Guardialto Alto (OSM w1158532123, highway=service),
# e questa fino al piazzale sterrato davanti ai campi di Sportland, fuori dal recinto del centro sportivo (OSM w1158532121) e
# dal cancello della pizzeria (Street View ottobre 2025, satellite). In OSM via Guardialto Alto è cieca: niente anello, la goccia
# del mezzo sta nel piazzale. Le `service` non entrano nella rete: questa sì, per id, come sterrato (il resto resta decorativo).
SERVIZIO_OSM = {1158532123}
# Blocco N4 (piano approvato dal committente il 14/10/2026, eccezione scritta in CLAUDE.md): la strada del Casino di
# Meninni. Non è in OSM: uno sterrato di circa 20 m che lascia la SP201 (Via Guardialto, OSM w1068971736) ed entra nello
# spiazzo di terra battuta davanti al cancello, dove si parcheggia (Street View ottobre 2025 da [1432, -462] e
# [1448, -489], solo come riferimento). Finisce con la goccia del mezzo, girata verso nord-est lungo lo spiazzo e lontana
# dal muro di cinta; la goccia di prima, in mezzo alla SP201 a [1520, -612], non c'è più e oltre l'incrocio la SP201 torna
# decorativa. Superficie: terra (SUPERFICI).
STRADA_MENINNI = ('Ingresso del Casino di Meninni', [(1434, -468), (1444, -467), (1451, -463)], 4)
# Il giardino a piedi (sostituisce il percorso del blocco M2, attaccato alla SP201 in due punti): dal fondo dello
# sterrato, il cancello, su per i pini d'Aleppo fino a una decina di metri dal fronte nord-ovest del Casino, poi in curva
# larga attorno al lato sud-ovest (a 5–7 m dalle torrette d'angolo) e dietro, fino alla goccia della figurina nella radura
# dello spazio piano dei cipressi (FAI; radura sul satellite). Niente svolte strette.
GIARDINO_MENINNI = ('Giardino del Casino di Meninni', [(1451, -463), (1467, -474), (1484, -486), (1500, -495), (1516, -503),
                                                      (1532, -511), (1545.5, -519.7), (1551.4, -528.0), (1550.6, -535.0),
                                                      (1548.7, -541.0), (1554.6, -550.0), (1562.9, -558.6), (1571.0, -561.9),
                                                      (1578.7, -565.6), (1590, -572)])
# Muro di cinta del Casino (satellite e Street View di ottobre 2025, indicativo come il ponticello di San Michele): lungo
# la SP201 a circa 15 m dall'asse, poi su a nord-est fino all'angolo nord, giù a sud-est fino ai due corpi bassi
# (OSM w411137117, w411137478) e oltre, dove il satellite lo mostra tra la pineta e l'uliveto. A sud non si vede.
MURO_MENINNI = [
    [(1540, -620), (1486.5, -533.7), (1462, -487), (1494, -397), (1572, -473)],
    [(1606, -494), (1614, -499)],
    [(1628, -503), (1656, -517), (1687, -541), (1716, -572)],
]
CANCELLO_MENINNI = (1467, -474)       # tra due pilastri, sul muro nord-ovest (Street View: «un pilastro, forse il varco»)
# Percorsi a piedi senza dati OSM (eccezioni approvate dal committente il 01/10/2026): si disegnano solo
# perché chiudono un anello con vie reali. Punti scelti sul satellite (solo come riferimento) tra gli
# edifici reali. Ogni percorso è un elenco di tratti: un estremo in comune tra due tratti è un incrocio,
# un estremo usato una volta sola si attacca alla via più vicina.
PERCORSI = [
    # Fiera di San Giorgio: due tratti dal cancello OSM n8763525337 alla strada (entrata e uscita), il viale
    # a ovest del padiglione grande e un giro nel piazzale tra i padiglioni.
    ('Fiera di San Giorgio', 'city', [
        [(-80, 1039), (-75, 1022)], [(-75, 1022), (-67, 1037)],
        [(-75, 1022), (-84, 1010), (-88, 992), (-84, 978), (-70, 969)],
        [(-70, 969), (-45, 968), (-20, 963), (-19, 945), (-22, 930)], [(-22, 930), (-45, 929), (-70, 934), (-70, 969)]]),
    # Base Scout Gravina 1: dalla strada del vivaio su per il prato fino alla base, attorno, e giù per
    # l'area pic-nic (coordinate reali, zona del vivaio a scala reale).
    ('Sentiero della Base Scout', 'vivaio', [
        [(-2990, -7447), (-3012, -7420), (-3045, -7386), (-3080, -7352), (-3097, -7334), (-3106, -7313), (-3127, -7311),
         (-3140, -7330), (-3133, -7352), (-3110, -7385), (-3092, -7430), (-3085, -7480), (-3080, -7530), (-3076, -7561)]]),
]
# Blocco N5c (richiesta del committente del 14/10/2026): il percorso a piedi nel giardino di Hortus.
# Dal cancello su Via Giacomo Leopardi sale tra i terrazzamenti di tufo fino alla panchina panoramica
# affacciata sul Fondovico e sulla gravina, poi fa il giro della terrazza alta e riscende verso il cancello.
GIARDINO_HORTUS = (
    'Giardino di Hortus',
    [
        [(-26.0, -248.0), (-29.0, -245.0), (-33.0, -241.0), (-36.5, -235.0), (-37.5, -228.0), (-35.0, -227.0)],
        [(-35.0, -227.0), (-31.0, -230.0), (-28.0, -237.0), (-26.0, -248.0)],
    ]
)


def split_edge(edges, pos, pt, ok=lambda e: True, near=3.0):
    """
    Taglia la via (tra quelle che soddisfano `ok`) più vicina a `pt` nel suo punto più vicino e restituisce
    l'id del nodo: quello vecchio se il taglio cade a meno di `near` m da un estremo.
    """
    P = Point(pt)
    best = min((e for e in edges if ok(e)), key=lambda e: LineString(e['poly']).distance(P))
    line = LineString(best['poly'])
    d = line.project(P)
    if d < near:
        return best['a']
    if line.length - d < near:
        return best['b']
    q = line.interpolate(d)
    nid = f'taglio:{q.x:.1f},{q.y:.1f}'
    pos[nid] = (q.x, q.y)
    run, k = 0.0, 0
    pts = best['poly']
    while k < len(pts) - 2 and run + math.dist(pts[k], pts[k + 1]) < d:
        run += math.dist(pts[k], pts[k + 1])
        k += 1
    first = {**best, 'b': nid, 'poly': pts[:k + 1] + [(q.x, q.y)]}
    second = {**best, 'a': nid, 'poly': [(q.x, q.y)] + pts[k + 1:]}
    edges[edges.index(best):edges.index(best) + 1] = [first, second]
    return nid


def branch_to(tree, core_nodes, target):
    """Archi dell'albero cieco che portano dal nucleo al nodo `target` (ricerca in ampiezza)."""
    adj = collections.defaultdict(list)
    for e in tree:
        adj[e['a']].append(e)
        adj[e['b']].append(e)
    prev, queue = {target: None}, [target]
    while queue:
        n = queue.pop(0)
        if n in core_nodes:
            out = []
            while prev[n] is not None:
                e = prev[n]
                out.append(e)
                n = e['a'] if e['b'] == n else e['b']
            return out
        for e in adj[n]:
            m = e['b'] if e['a'] == n else e['a']
            if m not in prev:
                prev[m] = e
                queue.append(m)
    return []


def walk_paths(name, parts, edges, pos, host=lambda e: not e['deco'] and not e.get('walk'), cls='path'):
    """Percorso a piedi da un elenco di tratti (PERCORSI): incroci interni e attacchi alle vie."""
    ends = collections.Counter(p for part in parts for p in (part[0], part[-1]))
    node = {}
    for p, k in ends.items():
        if k > 1:
            node[p] = f'piedi:{name}:{p[0]:.0f},{p[1]:.0f}'
            pos[node[p]] = p
        else:
            node[p] = split_edge(edges, pos, p, host)
    base = {'cls': cls, 'name': name, 'bridge': False, 'foot': True, 'deco': False, 'walk': True, 'osm': set(), 'tunnel': False}
    out = []
    for part in parts:
        a, b = node[part[0]], node[part[-1]]
        out.append({**base, 'a': a, 'b': b, 'poly': [pos[a]] + list(part[1:-1]) + [pos[b]]})
    return out


SUPERFICI = {'sett': 1, 'paving_stones': 1, 'asphalt': 2, 'concrete': 2, 'paved': 2, 'unhewn_cobblestone': 3, 'cobblestone': 3,
             'ground': 4, 'dirt': 4, 'rock': 4, 'gravel': 4, 'compacted': 4, 'fine_gravel': 4}
PIAZZA_DUOMO = 385146363     # Piazza Benedetto XIII (area pedonale OSM, sett): sul satellite lastre chiare con file più scure a rombi
PIAZZA_DUOMO_VIA = 76156682  # la via che la attraversa (paving_stones): stesso disegno a rombi
ROMBI = 5


def superfici():
    """
    Blocco N1: superficie OSM delle vie del centro storico (sett, paving_stones, asphalt…) per id della via,
    più la sagoma di Piazza Benedetto XIII. Query Overpass piccola, in cache (tools/.cache/superfici.json).
    Codici: 1 lastre (chianche), 2 asfalto, 3 ciottoli, 4 terra, 5 lastre a rombi (Piazza Benedetto XIII).
    """
    m = 30
    bb = (f'{ORIGIN[0] + (Z0[2] - m) / M_LAT:.6f},{ORIGIN[1] + (Z0[0] - m) / M_LON:.6f},'
          f'{ORIGIN[0] + (Z0[3] + m) / M_LAT:.6f},{ORIGIN[1] + (Z0[1] + m) / M_LON:.6f}')
    q = (f'[out:json][timeout:120];way["highway"]["surface"]({bb});out tags;'
         f'(way({PIAZZA_DUOMO});way["landuse"~"grass|flowerbed"]({bb});way["leisure"="garden"]({bb}););out geom tags;')
    els = overpass_cached('superfici', q)
    codes = {el['id']: SUPERFICI[el['tags']['surface']] for el in els if el['tags'].get('surface') in SUPERFICI}
    for w in (PIAZZA_DUOMO, PIAZZA_DUOMO_VIA):
        if w in codes:
            codes[w] = ROMBI
    piazza = next((Polygon([to_local(p['lon'], p['lat']) for p in el['geometry']]) for el in els
                   if el['id'] == PIAZZA_DUOMO and 'geometry' in el), None)
    return codes, piazza


def build_network(data, buildings, bosco_osm):
    """
    Rete percorribile (2-core del grafo, più le vie cieche del centro storico con la goccia)
    e vie decorative: le vie cieche reali della città moderna, visibili ma non percorribili.
    """
    edges, pos = build_edges(data['segment'], data['connector'])
    edges = [e for e in edges if e['a'] != e['b'] and shapely.contains_xy(CITY_ROADS, *np.array(e['poly']).T).all()]
    # Blocco N1: superficie OSM (metri per codice: le vie unite da merge_chains tengono la più lunga)
    codes, _ = superfici()
    for e in edges:
        code = next((codes[w] for w in sorted(e['osm']) if w in codes), 0)
        e['surf'] = {code: length(e['poly'])} if code else {}
        if e['osm'] & SERVIZIO_OSM:
            e['surf'] = {4: length(e['poly'])}         # blocco N5b: via Guardialto Alto è uno sterrato chiaro
    edges, pos = merge_close_nodes(edges, pos)
    # Blocco M2: Villa Comunale e Piazza della Repubblica pedonali (decisione del committente)
    m2 = osm_m2()
    areas = [a.buffer(1.0) for a in (osm_polygon(m2, w) for w in PEDONALI_AREE) if a is not None]
    for e in edges:
        if e['deco'] or e.get('walk') or e['cls'] not in DRIVABLE or e['name'] in PEDONALI_NO:
            continue
        if e['osm'] & (PEDONALI_OSM | PEDONALI_FONDOVITO) or any(a.contains(Point(midpoint(e['poly']))) for a in areas):
            e['walk'] = True
            print(f'  pedonale: {e["name"] or "via senza nome"} ({length(e["poly"]):.0f} m)')
    # Blocco N2: raccordi a piedi attraverso le aree pedonali reali (Gradoni → Piazza Pellicciari)
    for name, pts, code in RACCORDI_PIEDI:
        ends = [min(pos, key=lambda n, p=p: math.dist(pos[n], p)) for p in (pts[0], pts[-1])]
        if any(math.dist(pos[n], p) > 1.5 for n, p in zip(ends, (pts[0], pts[-1]))):
            sys.exit(f'raccordo {name}: gli estremi non cadono su due nodi della rete')
        a, b = ends
        edges.append({'a': a, 'b': b, 'poly': [pos[a]] + list(pts[1:-1]) + [pos[b]], 'cls': 'footway', 'name': name, 'osm': set(),
                      'bridge': False, 'foot': True, 'deco': False, 'walk': True, 'tunnel': False, 'surf': {code: math.dist(pos[a], pos[b])}})
        print(f'  raccordo a piedi: {name} ({math.dist(pos[a], pos[b]):.0f} m)')
    # Blocco N2: il ponticello di San Michele, dalla fine della terrazza (nodo OSM) a un nodo nuovo sul promontorio
    name, pts = PONTICELLO
    a = min(pos, key=lambda n: math.dist(pos[n], pts[0]))
    if math.dist(pos[a], pts[0]) > 1.5:
        sys.exit(f'{name}: la terrazza non finisce dove dovrebbe')
    b = f'piedi:{name}'
    pos[b] = pts[-1]
    edges.append({'a': a, 'b': b, 'poly': [pos[a]] + list(pts[1:]), 'cls': 'footway', 'name': name, 'osm': set(), 'bridge': False,
                  'foot': True, 'deco': False, 'walk': True, 'tunnel': False, 'surf': {1: length(pts)}})
    print(f'  {name}: {length(pts):.0f} m a piedi')
    # Blocco N5: il guado di Capotenda, dal nodo db9552 in fondo al sentiero lungo il torrente al greto dell'altra sponda
    name, pts = GUADO
    a = min(pos, key=lambda n: math.dist(pos[n], pts[0]))
    if math.dist(pos[a], pts[0]) > 1.5:
        sys.exit(f'{name}: il sentiero lungo il torrente non finisce dove dovrebbe')
    b = f'piedi:{name}'
    pos[b] = pts[-1]
    edges.append({'a': a, 'b': b, 'poly': [pos[a]] + list(pts[1:]), 'cls': 'path', 'name': name, 'osm': {578916734, 578916735},
                  'bridge': False, 'foot': True, 'deco': False, 'walk': True, 'tunnel': False,
                  'surf': {4: length(pts)}})
    print(f'  {name}: {length(pts):.0f} m a piedi')
    # Blocco N5c: il giardino di Hortus a piedi (anello che parte e torna al cancello su Via Leopardi)
    hname, hparts = GIARDINO_HORTUS
    gate_pt = hparts[0][0]
    gate_node = split_edge(edges, pos, gate_pt, lambda e: 1384781495 in e['osm'] and not e['deco'])
    high_pt = hparts[0][-1]
    high_node = f'piedi:{hname}:alto'
    pos[high_node] = high_pt
    edges.append({'a': gate_node, 'b': high_node, 'poly': [pos[gate_node]] + list(hparts[0][1:-1]) + [high_pt],
                  'cls': 'path', 'name': hname, 'osm': set(), 'bridge': False, 'foot': True, 'deco': False,
                  'walk': True, 'tunnel': False, 'surf': {4: length(hparts[0])}})
    edges.append({'a': high_node, 'b': gate_node, 'poly': [high_pt] + list(hparts[1][1:-1]) + [pos[gate_node]],
                  'cls': 'path', 'name': hname, 'osm': set(), 'bridge': False, 'foot': True, 'deco': False,
                  'walk': True, 'tunnel': False, 'surf': {4: length(hparts[1])}})
    print(f'  {hname}: {length(hparts[0]) + length(hparts[1]):.0f} m di anello a piedi')
    # Vie cieche che portano a un luogo (VIE_CIECHE): si tagliano nel punto d'arrivo, dove andrà la goccia.
    ends = [split_edge(edges, pos, pt, lambda e, w=wid: w in e['osm'] and not e['deco'] and not e.get('walk')) for wid, pt in VIE_CIECHE]
    # Blocco N4: lo sterrato del Casino di Meninni lascia la SP201 in un incrocio nuovo e finisce nello spiazzo, da dove
    # il giardino si fa a piedi (GIARDINO_MENINNI, con la goccia della figurina in GOCCE_PIEDI).
    sname, pts, code = STRADA_MENINNI
    a = split_edge(edges, pos, pts[0], lambda e: 1068971736 in e['osm'] and not e['deco'] and not e.get('walk'))
    b = f'piedi:{sname}'
    pos[b] = pts[-1]
    edges.append({'a': a, 'b': b, 'poly': [pos[a]] + list(pts[1:]), 'cls': 'track', 'name': sname, 'osm': set(), 'bridge': False,
                  'foot': False, 'deco': False, 'walk': False, 'tunnel': False, 'surf': {code: length(pts)}})
    ends.append(b)
    gname, gpts = GIARDINO_MENINNI
    if math.dist(gpts[0], pts[-1]) > 0.1:
        sys.exit(f'{gname}: non parte dal fondo di {sname}')
    c = f'piedi:{gname}'
    pos[c] = gpts[-1]
    edges.append({'a': b, 'b': c, 'poly': list(gpts), 'cls': 'path', 'name': gname, 'osm': set(), 'bridge': False,
                  'foot': True, 'deco': False, 'walk': True, 'tunnel': False, 'surf': {code: length(gpts)}})
    print(f'  {sname}: {length(pts):.0f} m di sterrato; {gname}: {length(gpts):.0f} m a piedi')
    # Percorsi a piedi senza dati OSM in città (eccezioni approvate: Fiera, Casino di Meninni)
    for name, where, parts in PERCORSI:
        if where == 'city':
            new = walk_paths(name, parts, edges, pos, cls='footway' if 'Fiera' in name else 'path')   # la Fiera è asfaltata
            print(f'  {name}: {sum(length(e["poly"]) for e in new):.0f} m a piedi')
            edges += new
    drivable = [e for e in edges if not e['deco'] and not e.get('walk')]
    # Marciapiedi, passaggi e scalinate del centro storico (blocco G) contano per gli anelli: una via
    # carrabile resta se chiude un anello anche passando a piedi.
    walk = [e for e in edges if e.get('walk')]
    core = two_core(drivable + walk)
    core_nodes = {n for e in core for n in (e['a'], e['b'])}
    trees = dead_end_trees(drivable, core)
    extra = [e for t in trees
             if any(x['name'] in KEEP_DEAD_ENDS for x in t) and all(inside(midpoint(x['poly']), Z0) for x in t) for e in t]
    for nome, end in zip([f'w{wid}' for wid, _ in VIE_CIECHE] + [sname], ends):
        tree = next((t for t in trees if any(end in (x['a'], x['b']) for x in t)), [])
        branch = branch_to(tree, core_nodes, end) if end not in core_nodes else []
        print(f'  via cieca {nome} fino a {pos[end][0]:.0f}, {pos[end][1]:.0f}: {sum(length(e["poly"]) for e in branch):.0f} m in più')
        extra += [e for e in branch if e not in extra]
    # Blocco N2: tratti a piedi ciechi fino a uno slargo reale (GOCCE_PIEDI), con la goccia della figurina
    wtrees = dead_end_trees(walk, core)
    # Blocco N4: il giardino del Casino di Meninni parte dal fondo di una via cieca percorribile, non dal nucleo
    ancore = core + [e for e in extra if not e.get('walk')]
    wtrees2, nodi2 = dead_end_trees(walk, ancore), {n for e in ancore for n in (e['a'], e['b'])}
    for pt in GOCCE_PIEDI:
        end = min({n for e in walk for n in (e['a'], e['b'])}, key=lambda n: math.dist(pos[n], pt))
        tree = next((t for t in wtrees if any(end in (x['a'], x['b']) for x in t)), [])
        branch = branch_to(tree, core_nodes, end)
        if not branch:
            tree = next((t for t in wtrees2 if any(end in (x['a'], x['b']) for x in t)), [])
            branch = branch_to(tree, nodi2, end)
        print(f'  a piedi fino a {pos[end][0]:.0f}, {pos[end][1]:.0f}: {sum(length(e["poly"]) for e in branch):.0f} m con la goccia')
        extra += [e for e in branch if e not in extra]
    bosco_edges, bosco_deco = bosco_road(core, pos, bosco_osm)
    extra += bosco_edges
    tree = STRtree(buildings)
    # blocco N2: le mura reali del centro storico (nel diorama muri spessi 1,6 m) per le gocce della figurina
    walls = [local_geom(shape(i['geom'])).buffer(0.8) for i in data['infrastructure'] if i.get('class') == 'city_wall']
    walls = [w for w in walls if inside(w.centroid.coords[0], Z0)]
    muro = [LineString(m).buffer(1.0) for m in MURO_MENINNI]       # blocco N4: niente gocce nel muro di cinta
    net, loops = add_turnarounds(core, extra, pos, tree, buildings, walls=walls, ostacoli=muro)
    # Dove una via carrabile continua solo a piedi, la goccia lascia scegliere: si scende o si torna
    # indietro. Se la goccia non ci sta, la via resta e in fondo si prosegue per forza a piedi.
    drive, more = add_turnarounds([e for e in net if not e.get('walk')], [], pos, tree, buildings, prune=False, ostacoli=muro)
    net = two_core(drive + [e for e in net if e.get('walk')])
    net = largest_component(net)
    loops += more
    for n, k in degrees([e for e in net if not e.get('walk')]).items():
        if k == 1:
            e = next(x for x in net if n in (x['a'], x['b']) and not x.get('walk'))
            print(f'  in fondo a {e["name"] or "una via senza nome"} ({pos[n][0]:.0f}, {pos[n][1]:.0f}) si prosegue solo a piedi')
    ped = [e for e in net if e.get('walk')]
    print(f'  a piedi: {len(ped)} tratti su {len(walk)} ({sum(length(e["poly"]) for e in ped):.0f} m), '
          f'di cui scalinate {sum(e["cls"] == "steps" for e in ped)} ({sum(length(e["poly"]) for e in ped if e["cls"] == "steps"):.0f} m)')
    used = {id(e) for e in net}
    net = merge_chains(net)
    # Decorative: tutto ciò che resta fuori dalla rete, nella città moderna (il centro storico resta com'era).
    deco = [e for e in edges if id(e) not in used and not e['foot'] and not e['bridge'] and not e.get('tunnel') and not e.get('walk')
            and (not inside(midpoint(e['poly']), Z0) or e['osm'] & DECO_Z0)]
    deco = merge_chains(deco) + bosco_deco
    for e in net + deco:                              # geometria più leggera
        if not e.get('turn'):
            e['poly'] = list(LineString(e['poly']).simplify(0.35).coords)
    deco = [e for e in deco if length(e['poly']) >= 12]
    print(f'  rete: {len(net)} vie, {len(degrees(net))} incroci, '
          f'{sum(length(e["poly"]) for e in net) / 1000:.2f} km, {loops} inversioni a goccia; '
          f'{len(deco)} vie decorative ({sum(length(e["poly"]) for e in deco) / 1000:.2f} km)')
    return net, deco, pos


# ─────────────────────────────────────────────────────────────────────────────
# 3. Edifici
# ─────────────────────────────────────────────────────────────────────────────
KIND = {'house': 0, 'church': 1, 'cathedral': 2, 'shed': 3, 'apartments': 4, 'public': 5, 'rurale': 6, 'rudere': 7}


def building_kind(cls):
    if cls in ('church', 'chapel'):
        return KIND['church']
    if cls == 'cathedral':
        return KIND['cathedral']
    if cls in ('roof', 'shed', 'garage', 'garages', 'carport'):
        return KIND['shed']
    if cls in ('apartments', 'commercial', 'office', 'retail', 'hotel'):
        return KIND['apartments']
    if cls in ('school', 'library', 'post_office', 'civic', 'government', 'public', 'hospital', 'university'):
        return KIND['public']
    return KIND['house']


def reliable_height(b):
    """
    Altezza affidabile in metri, oppure None.
    Si usano il numero di piani e l'altezza di OpenStreetMap. Le altezze stimate
    dalle immagini aeree (Microsoft ML Buildings) nel centro storico sono spesso
    assurde (1,5-2,5 m per un condominio) e si scartano: le stima il diorama per zona.
    """
    if b.get('num_floors'):
        return b['num_floors'] * 3.3 + 0.6
    if not b.get('height'):
        return None
    srcs = b.get('sources') or []
    src = next((x for x in srcs if x.get('property') == '/properties/height'), None) \
        or next((x for x in srcs if not x.get('property')), None)
    return b['height'] if src and src.get('dataset') == 'OpenStreetMap' else None


def osm_id(b):
    """Id della way OpenStreetMap da cui viene un edificio di Overture (il record_id dice «w411140601@1»), o None."""
    for s in b.get('sources') or []:
        r = s.get('record_id') or ''
        if r.startswith('w') and r[1:].split('@')[0].isdigit():
            return int(r[1:].split('@')[0])
    return None


def build_buildings(raw):
    area = CITY_ZONE
    out = []
    for b in raw:
        if b.get('is_underground'):
            continue
        g = local_geom(shape(b['geom'])).intersection(area)
        polys = [g] if g.geom_type == 'Polygon' else [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon']
        osm = osm_id(b)
        for p in polys:
            if p.is_empty:
                continue
            # centro storico a 0,3 m (come nelle fasi 2–3), città moderna a 0,5 m
            p = p.simplify(0.3 if inside(p.centroid.coords[0], Z0) else 0.5, preserve_topology=True)
            if p.is_empty or p.area < 8:
                continue
            b_name = (b.get('names') or {}).get('primary')
            b_kind = building_kind(b.get('class'))
            # Blocco 4.7: in Via Santa Cecilia non c'è alcuna chiesa, l'edificio è una casa normale
            if osm == 411148976 or b_name == 'Chiesa di Santa Cecilia':
                b_name = None
                b_kind = KIND['house']
            out.append({'poly': p, 'kind': b_kind, 'cls': b.get('class'),
                        'name': b_name, 'height': reliable_height(b),
                        'level': b.get('level') or 0, 'osm': osm})
    print(f'  edifici: {len(out)}')
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 3b. Vie libere dagli edifici
#     Le mezzerie OSM non stanno sempre al centro dei vicoli e le carreggiate
#     del diorama hanno una larghezza fissa per classe: così alcune facciate
#     finivano sulla strada e il mezzo sembrava attraversare le case.
#     Qui (1) si ricentra la via tra le facciate, (2) la si restringe dove il
#     vicolo è stretto, (3) si ritagliano le sagome lungo la carreggiata e
#     (4) i corpi sopraelevati attraversati dalla via diventano archi.
# ─────────────────────────────────────────────────────────────────────────────
CLASS_WIDTH = {0: 8.0, 1: 7.0, 2: 4.6, 3: 4.2, 4: 4.5, 5: 3.2, 6: 3.6}   # = CONFIG.road.widths in index.html
# Città moderna (Z1): nelle vie urbane la larghezza comprende i marciapiedi, che index.html
# disegna sui bordi del nastro; le vie di campagna hanno solo la carreggiata.
URBAN_WIDTH = {0: 14.0, 1: 12.0, 2: 10.0, 3: 8.0, 4: 7.0, 5: 3.2, 6: 3.6}
RURAL_WIDTH = {0: 7.5, 1: 7.0, 2: 6.0, 3: 5.0, 4: 5.0, 5: 3.2, 6: 3.6}
URBAN_RAY = 11.0          # m: nella città moderna le facciate si cercano più lontano
BRIDGE_WIDTH, TURN_WIDTH = 5.5, 3.6
WALK_WIDTH, WALK_MIN = 2.4, 1.6   # m: i tratti a piedi sono stretti come i vicoli, e non ritagliano le case
MIN_WIDTH = 3.4           # m: il mezzo più largo (il trattore, circa 2,4 m) passa con margine
FACADE_GAP = 0.35         # m liberi tra il bordo della carreggiata e le facciate
MAX_SHIFT = 1.6           # m: spostamento massimo della mezzeria verso il centro del vicolo
RAY = 7.0                 # m: fin dove si cercano le facciate ai lati della via
ARCH_MAX_DEPTH = 14.0     # m: un corpo sopraelevato più profondo non è un arco, e viene tagliato


def centripetal_curve(pts, step=1.0):
    """
    La stessa curva che disegna index.html (THREE.CatmullRomCurve3 'centripetal',
    aperta, con i punti fantasma estrapolati agli estremi), campionata ogni ~step m.
    Il ritaglio degli edifici va fatto su questa, non sulla polilinea: tra punti
    radi la curva si allontana dalla spezzata anche di un metro.
    """
    P = [tuple(map(float, q)) for q in pts]
    n = len(P)
    if n < 3:
        return P
    out = []
    for i in range(n - 1):
        p1, p2 = P[i], P[i + 1]
        p0 = P[i - 1] if i > 0 else (2 * p1[0] - p2[0], 2 * p1[1] - p2[1])
        p3 = P[i + 2] if i + 2 < n else (2 * p2[0] - p1[0], 2 * p2[1] - p1[1])
        dt1 = math.dist(p1, p2) ** 0.5 or 1.0
        dt0 = math.dist(p0, p1) ** 0.5 or dt1
        dt2 = math.dist(p2, p3) ** 0.5 or dt1
        coef = []
        for k in (0, 1):
            x0, x1, x2, x3 = p0[k], p1[k], p2[k], p3[k]
            t1 = ((x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1) * dt1
            t2 = ((x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2) * dt1
            coef.append((x1, t1, -3 * x1 + 3 * x2 - 2 * t1 - t2, 2 * x1 - 2 * x2 + t1 + t2))
        m = max(1, math.ceil(math.dist(p1, p2) / step))
        for j in range(m):
            t = j / m
            out.append(tuple(c0 + c1 * t + c2 * t * t + c3 * t ** 3 for c0, c1, c2, c3 in coef))
    out.append(P[-1])
    return out


def _normal(line, s):
    """Punto e normale sinistra della polilinea alla progressiva s."""
    a, b = line.interpolate(max(0.0, s - 0.6)), line.interpolate(min(line.length, s + 0.6))
    tx, ty = b.x - a.x, b.y - a.y
    tl = math.hypot(tx, ty) or 1
    return line.interpolate(s), (-ty / tl, tx / tl)


def _side_clearance(p, n, tree, polys, ray_len=RAY):
    """Distanze dalle facciate a sinistra e a destra di p (None se p è dentro un edificio)."""
    out = []
    for sgn in (1, -1):
        ray = LineString([(p.x, p.y), (p.x + sgn * n[0] * ray_len, p.y + sgn * n[1] * ray_len)])
        best = ray_len
        for i in tree.query(ray):
            g = polys[i]
            if g.contains(p):
                return None
            hit = ray.intersection(g)
            if not hit.is_empty:
                best = min(best, p.distance(hit))
        out.append(best)
    return out


def in_z0(e):
    return inside(midpoint(e['poly']), Z0)


def full_width(e):
    """Larghezza piena della via, prima di restringerla tra le facciate."""
    code = CLASS_CODE.get(e['cls'], 2)
    if e.get('walk'):
        return WALK_WIDTH
    if in_z0(e):
        return CLASS_WIDTH[code]
    return (URBAN_WIDTH if e.get('urban') else RURAL_WIDTH)[code]


def is_urban(e, tree, polys):
    """Via di città (facciate vicine su almeno un lato per buona parte del percorso)."""
    line = LineString(e['poly'])
    ss = np.arange(2.0, max(2.5, line.length - 2), 6.0)
    near = 0
    for s in ss:
        p, n = _normal(line, s)
        d = _side_clearance(p, n, tree, polys, URBAN_RAY)
        near += d is None or min(d) < URBAN_RAY
    return near >= 0.35 * len(ss)


def recenter(e, tree, polys):
    """Sposta la mezzeria verso il centro del vicolo (estremi fermi sugli incroci)."""
    line = LineString(e['poly'])
    L = line.length
    if L < 12:
        return e['poly']
    count = max(2, int(L / 1.5))
    ss = [L * k / count for k in range(count + 1)]
    shifts, normals, points = [], [], []
    half = full_width(e) / 2
    ray = RAY if in_z0(e) else URBAN_RAY
    for s in ss:
        p, n = _normal(line, s)
        points.append(p)
        normals.append(n)
        d = _side_clearance(p, n, tree, polys, ray)
        if d is None or min(d) >= half + FACADE_GAP or min(d) >= ray:
            shifts.append(0.0)                       # nessuna facciata troppo vicina
        else:
            shifts.append(max(-MAX_SHIFT, min(MAX_SHIFT, (d[0] - d[1]) / 2)))
    k = 3                                            # media mobile: niente zig-zag
    smooth = [sum(shifts[max(0, i - k):i + k + 1]) / len(shifts[max(0, i - k):i + k + 1]) for i in range(len(shifts))]
    out = []
    for s, p, n, sh in zip(ss, points, normals, smooth):
        w = min(1.0, s / 8.0, (L - s) / 8.0)         # raccordo di 8 m verso gli incroci
        w = w * w * (3 - 2 * w)
        out.append((p.x + n[0] * sh * w, p.y + n[1] * sh * w))
    out[0], out[-1] = e['poly'][0], e['poly'][-1]
    return list(LineString(out).simplify(0.25).coords)


def fit_width(e, tree, polys):
    """Larghezza della carreggiata: quella della classe, ristretta nei vicoli stretti."""
    if e['bridge']:
        return BRIDGE_WIDTH
    if e.get('turn'):
        return WALK_MIN + 0.4 if e.get('walk') else TURN_WIDTH
    full = full_width(e)
    ray = RAY if in_z0(e) else URBAN_RAY
    line = LineString(centripetal_curve(e['poly']))
    gaps = []
    for s in np.arange(2.5, line.length - 2.5, 1.0 if in_z0(e) else 2.0):  # lontano dagli spigoli degli incroci
        p, n = _normal(line, s)
        d = _side_clearance(p, n, tree, polys, ray)
        if d is not None and max(d) < ray:
            gaps.append(d[0] + d[1])
    if not gaps:
        return full
    return round(max(WALK_MIN if e.get('walk') else MIN_WIDTH, min(full, float(np.quantile(gaps, 0.2)) - 2 * FACADE_GAP)), 1)


def free_roads(edges, pos, buildings):
    """Ricentra e dimensiona le vie (anche le decorative), ritaglia gli edifici, ricava gli archi."""
    ground = [b['poly'] for b in buildings if not b['level']]
    tree = STRtree(ground)
    for e in edges:
        e['urban'] = not in_z0(e) and not e['bridge'] and not e.get('turn') and is_urban(e, tree, ground)
    for e in edges:
        if not e['bridge'] and not e.get('turn'):
            e['poly'] = recenter(e, tree, ground)
    for e in edges:
        e['width'] = fit_width(e, tree, ground)

    # Carreggiate + margine, più gli slarghi agli incroci con 3+ vie (come in index.html).
    curves = {id(e): LineString(centripetal_curve(e['poly'])) for e in edges}
    parts = [curves[id(e)].buffer(e['width'] / 2 + FACADE_GAP, quad_segs=6) for e in edges]
    inc = collections.defaultdict(list)
    for e in edges:
        inc[e['a']].append(e['width'])
        inc[e['b']].append(e['width'])
    for n, ws in inc.items():
        if len(ws) >= 3:
            parts.append(Point(pos[n]).buffer(max(ws) / 2 + 0.3 + FACADE_GAP, quad_segs=6))
    corridor = shapely.union_all(parts)
    centerlines = [(curves[id(e)], e) for e in edges if not e['bridge'] and not e.get('turn')]

    out, arches, cut_area, whole_area = [], [], 0.0, 0.0
    for b in buildings:
        poly = b['poly']
        whole_area += poly.area
        if not poly.intersects(corridor):
            out.append(b)
            continue
        # Corpo sopraelevato attraversato dalla mezzeria: è un arco sulla via (solo nel centro storico).
        if b['level'] and inside(poly.centroid.coords[0], Z0):
            for line, e in centerlines:
                span = line.intersection(poly)
                if not span.is_empty and span.length > 0.5 and span.length <= ARCH_MAX_DEPTH:
                    piece = poly.intersection(line.buffer(e['width'] / 2 + FACADE_GAP + 0.6, cap_style='flat'))
                    piece = max(getattr(piece, 'geoms', [piece]), key=lambda g: g.area)
                    if piece.geom_type == 'Polygon' and piece.area > 2:
                        arches.append({'poly': piece.simplify(0.2), 'name': b['name'], 'width': e['width']})
        rest = poly.difference(corridor)
        cut_area += poly.area - rest.area
        pieces = [g for g in getattr(rest, 'geoms', [rest]) if g.geom_type == 'Polygon']
        # scarta schegge troppo piccole o troppo sottili per essere case; la semplificazione
        # alleggerisce i bordi tagliati e il secondo taglio li riporta fuori dalla strada
        pieces = [g for g in pieces if g.area >= 6 and not g.buffer(-0.7).is_empty]
        pieces = [max(getattr(h, 'geoms', [h]), key=lambda x: x.area)
                  for h in (g.simplify(0.25, preserve_topology=True).difference(corridor) for g in pieces)]
        pieces = [g for g in pieces if g.geom_type == 'Polygon' and g.area >= 6]
        pieces.sort(key=lambda g: -g.area)
        for i, g in enumerate(pieces):
            if b['kind'] == KIND['cathedral'] and i:
                continue                             # la Cattedrale resta un corpo unico
            main = i == 0
            out.append({**b, 'poly': g, 'name': b['name'] if main else None,
                        'kind': b['kind'] if main or b['kind'] not in (KIND['church'], KIND['cathedral']) else KIND['house']})
    print(f'  vie libere: {len(arches)} archi, {cut_area:.0f} m² di edifici ritagliati '
          f'({100 * cut_area / whole_area:.1f}% della superficie), {len(out)} edifici')
    return out, arches


def deco_off_roads(edges, deco):
    """
    Blocco M1: le vie decorative non corrono dentro la carreggiata di una via percorribile. Nei dati
    alcune (doppioni o corsie di servizio) le stanno sopra o a un metro, a un'altra quota: si vedeva
    un nastro doppio, e il terreno non poteva seguire tutte e due. Il tratto dentro la carreggiata
    (meno mezzo metro dal bordo) si toglie; i pezzi che restano, se lunghi almeno 12 m, rimangono.
    """
    curves = [LineString(centripetal_curve(e['poly'])) for e in edges if not e['bridge']]
    widths = [e['width'] for e in edges if not e['bridge']]
    lanes = shapely.union_all([c.buffer(max(0.5, w / 2 - 0.5), quad_segs=4) for c, w in zip(curves, widths)])
    roads = shapely.union_all([c.buffer(w / 2, quad_segs=4) for c, w in zip(curves, widths)])
    out, dropped, cut, removed, narrow = [], 0, 0, 0.0, 0
    for d in deco:
        line = LineString(d['poly'])
        inside_len = line.intersection(lanes).length
        if inside_len < 6:
            out.append(d)
            continue
        rest = line.difference(lanes)
        parts = [g for g in getattr(rest, 'geoms', [rest]) if g.geom_type == 'LineString' and g.length >= 12]
        removed += line.length - sum(g.length for g in parts)
        if not parts:
            dropped += 1
            continue
        cut += 1
        out += [{**d, 'poly': list(g.coords)} for g in parts]
    # Accanto a una via vera (lontano dagli innesti, 12 m da ogni capo) la decorativa si restringe
    # quanto basta perché il suo nastro non copra quello della via.
    for d in out:
        line = LineString(d['poly'])
        if line.length < 30:
            continue
        gap = min(roads.boundary.distance(line.interpolate(s)) for s in np.arange(12, line.length - 12, 2.0))
        if gap < d['width'] / 2 - 0.2 and not roads.contains(line.interpolate(line.length / 2)):
            d['width'] = round(max(3.2, 2 * gap - 0.4), 1)
            narrow += 1
    print(f'  vie decorative dentro le carreggiate: {dropped} tolte, {cut} accorciate ({removed:.0f} m in meno), {narrow} ristrette')
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 4. Idrografia, morfologia, luoghi
# ─────────────────────────────────────────────────────────────────────────────
def build_features(data):
    big = (AREA[0] - 200, AREA[1] + 200, AREA[2] - 200, AREA[3] + 200)
    river = next(w for w in data['water'] if (w.get('names') or {}).get('primary') == 'Torrente La Gravina')
    rl = LineString([to_local(*p) for p in river['geom']['coordinates']])
    rl = rl.intersection(box(big[0], big[2], big[1], big[3]))
    # l'appendice del bosco è un paesaggio compresso: il torrente reale si ferma 80 m prima
    rl = rl.difference(box(BOSCO[0] - 80, VIVAIO_SUD[2] - 80, BOSCO[1] + 80, BOSCO[3]))
    rl = max(getattr(rl, 'geoms', [rl]), key=lambda g: g.length).simplify(1.0)
    # perimetro-nord: il tratto a monte, nella zolla nord-ovest, si aggiunge in testa; quello di prima resta punto per punto
    monte = LineString([to_local(*p) for p in river['geom']['coordinates']]).intersection(box(BOUND[0] - 200, NORD_OVEST[2] - 200, big[0], BOUND[3] + 200))
    monte = [g for g in getattr(monte, 'geoms', [monte]) if g.distance(Point(rl.coords[0])) < 1]
    if monte:
        rl = LineString(list(monte[0].simplify(1.0).coords)[:-1] + list(rl.coords))

    cliffs = [LineString([to_local(*p) for p in l['geom']['coordinates']])
              for l in data['land'] if l.get('class') == 'cliff' and l['geom']['type'] == 'LineString']
    cliffs = [c for c in cliffs if inside(c.centroid.coords[0], Z0)]

    walls, views, bridges = [], [], []
    for i in data['infrastructure']:
        g = local_geom(shape(i['geom']))
        if not inside(g.centroid.coords[0], Z0):
            continue
        name = (i.get('names') or {}).get('primary')
        if i.get('class') == 'city_wall':
            walls.append(g)
        elif i.get('class') == 'viewpoint':
            views.append((g, name))
        elif i.get('class') == 'bridge' and g.geom_type == 'LineString' and not name:
            bridges.append(g)

    areas = []
    for l in data['land_use']:
        # blocco N2: anche i prati incolti (meadow): nel centro storico la macchia del Fondovico (OSM w385177569)
        if l.get('class') not in ('pedestrian', 'plaza', 'park', 'grass', 'garden', 'meadow'):
            continue
        g = local_geom(shape(l['geom']))
        if g.geom_type == 'Polygon' and inside(g.centroid.coords[0], Z0):
            areas.append((l.get('class'), g.simplify(0.5)))

    # Scalinate reali (OSM highway=steps): nel diorama sono gradini di tufo da guardare, non vie.
    steps = []
    for sg in data['segment']:
        if sg.get('class') != 'steps' or sg['geom']['type'] != 'LineString':
            continue
        line = LineString([to_local(*p) for p in sg['geom']['coordinates']]).intersection(box(Z0[0], Z0[2], Z0[1], Z0[3]))
        if line.geom_type == 'LineString' and line.length > 4:
            steps.append(((sg.get('names') or {}).get('primary'), line))

    places = []
    keep = ('christian_place_of_worship', 'museum', 'historic_site', 'public_plaza', 'library', 'bridge', 'park', 'land_feature')
    for p in data['place']:
        cat = p.get('basic_category')
        e, n = to_local(*p['geom']['coordinates'])
        if cat in keep and inside((e, n), Z0) and (p.get('confidence') or 0) >= 0.6:
            places.append((e, n, (p.get('names') or {}).get('primary'), cat))
    return {'river': rl, 'cliffs': cliffs, 'walls': walls, 'views': views,
            'bridges': bridges, 'areas': areas, 'places': places, 'steps': steps}


# ─────────────────────────────────────────────────────────────────────────────
# 4b. Città moderna: quote reali, uso del suolo, altezze stimate, ferrovie, luoghi
# ─────────────────────────────────────────────────────────────────────────────
DEM_STEP = 30             # m: passo della griglia delle quote in GEO
FINE_STEP = 15            # m: passo delle griglie fini (branch quote-dtm), una per zolla a scala reale coperta tutta dal DTM
COVER_STEP = 15           # m: passo della griglia dell'uso del suolo in GEO
COVER = {'campagna': 0, 'citta': 1, 'parco': 2, 'bosco': 3, 'campo': 4, 'uliveto': 5, 'industria': 6,
         'cimitero': 7, 'sport': 8, 'piazza': 9, 'macchia': 10, 'cava': 11, 'querce': 12, 'bruciato': 13, 'fitto': 14, 'roccia': 15,
         'vigna': 16, 'filari': 17, 'gerbido': 18}
# Blocco N5: la vigna di Botromagno (indicazione del committente del 03/10/2026: «a Botromagno vicino a Padre Eterno c'è la
# vigna di Botromagno»; piano approvato il 14/10/2026). Sul satellite a zoom 20 filari nord-sud a spalliera, ogni 2,4 m. Il
# contorno viene dagli elementi OSM: Via Madonna della Stella a sud-ovest, le carrarecce w578916725–726 a est (i vertici qui
# sotto sono loro punti), il bordo della zolla a ovest e nord 1 078 (dove finiscono i filari). Si tolgono le carreggiate.
VIGNA = [(-764, 891), (-835, 958), (-835, 1078), (-668, 1078), (-678.1, 1045.2), (-696.6, 1016.7), (-714.5, 997.7), (-729.1, 946.2)]
VIGNA_BORDI = {'Via Madonna della Stella': 8, 578916725: 6, 578916726: 6}     # metri tolti attorno alle vie
# Blocco N5b: gli uliveti a filari (approvati dal committente il 14/10/2026 coi numeri del piano di N5; il n. 1 è la vigna).
# Contorni indicativi dal satellite di Google (zoom 17–19, solo come riferimento visivo; le immagini sono spostate di 8–12 m
# rispetto a OSM), tranne il n. 3 che è l'uliveto OSM w1152762647. Si tolgono le carreggiate (ULIVETI_BORDO m dall'asse di ogni
# via) e quello che esce dalla zolla. `angolo`: direzione dei filari in gradi da est verso nord; ulivi ogni ULIVETI_PASSO m.
ULIVETI = [
    (2, [(1700, -409), (1748, -439), (1715, -547), (1667, -532)], 75,
     'a est del muro di cinta del Casino di Meninni (indicazione del committente in N4), striscia tra i muretti'),
    (3, [(1047.3, -1026.6), (1070.1, -1016.3), (1112.2, -984.1), (1116.7, -980.2), (1111.3, -974.8), (1105.5, -971.4), (1074.2, -961.8),
         (1029.3, -937.1), (986.3, -908.7), (949.9, -952.9), (1027.0, -1016.1), (1038.0, -1022.8)], -27, 'uliveto OSM w1152762647'),
    # coda 11, lotto 7: il contorno n. 4 copriva i seminativi a nord di Contrada Salsa (satellite: campi arati senza un ulivo);
    # ora segue i soli uliveti che si vedono, e la macchia di ulivi giovani a ovest del Casino è il n. 9
    (4, [(944, -874), (990, -880), (1031, -780), (1011, -756), (1043, -734), (1086, -729), (1086, -710), (1123, -705), (1128, -742),
         (1115, -780), (1160, -798), (1208, -854), (1176, -897), (1075, -940), (990, -895)], 50,
     'Contrada Salsa, a sud e a est della masseria coi tetti di lamiera (i terrazzamenti attorno al Casino sono a parte)'),
    (9, [(1030, -658), (1042, -624), (1058, -604), (1079, -593), (1106, -584), (1149, -600), (1152, -659), (1133, -675),
         (1104, -680), (1082, -695), (1056, -675)], 50, 'ulivi giovani a ovest del Casino Scacchi'),
    (5, [(-487, -668), (-433, -680), (-385, -716), (-382, -758), (-415, -812), (-469, -794), (-490, -758), (-490, -704)], -38,
     'Terrasanta, tra la via curva e la scarpata del torrente'),
    (6, [(563, 1797), (602, 1800), (596, 1710), (560, 1710)], 90, 'accanto al Castello Svevo, lungo la carrareccia a sud'),
    (7, [(-188, -1010), (-149, -995), (-92, -1028), (-107, -1112), (-122, -1133), (-197, -1040)], -58,
     'Contrada Cozzarolo, il recinto murato a ovest'),
    # richiesta del committente del 14/10/2026: gli ulivi della Madonna della Stella stanno dall'altra parte della strada, tra
    # Contrada Botromagno e Via Madonna della Stella (satellite: uliveto a filari a sud della contrada, a ovest del fossato)
    (8, [(-503, 150), (-389, 255), (-362, 243), (-344, 162), (-329, 0), (-551, 0), (-551, 108)], 43,
     'tra Contrada Botromagno e Via Madonna della Stella, a ovest del fossato'),
    # coda 11, lotto 9: l'uliveto a filari fra i muri dei terrazzamenti, a ovest di Via Giovanni Bovio, verso i Pigni (satellite)
    (10, [(546.3, -1015.6), (676, -936.4), (693, -967), (658.7, -995), (617.8, -1023), (561.6, -1043.7)], 30,
     'terrazzamenti murati fra la strada vicinale dei Pigni e Via Giovanni Bovio'),
]
ULIVETI_PASSO = 7.0
ULIVETI_BORDO = 5.0
OVERPASS_URL = 'https://overpass-api.de/api/interpreter'
OVERPASS_BBOX = '40.79,16.39,40.85,16.46'
OVERPASS_QUERY = f"""[out:json][timeout:160];
(nwr["historic"]({OVERPASS_BBOX});
 nwr["amenity"="place_of_worship"]({OVERPASS_BBOX});
 nwr["railway"="station"]({OVERPASS_BBOX});
 nwr["leisure"~"park|stadium|sports_centre"]({OVERPASS_BBOX});
);out tags center;
way(76156899);out geom;
"""


def overpass():
    """Luoghi di OpenStreetMap che Overture non ha (monumenti, stazioni…), più la sagoma del Castello Svevo. In cache."""
    out = CACHE / 'overpass.json'
    if out.exists():
        return json.loads(out.read_text())['elements']
    r = SESSION.post(OVERPASS_URL, data={'data': OVERPASS_QUERY}, timeout=200,
                     headers={'User-Agent': 'gravina-3d (github.com/giuseppecassano5bit/gravina-3d)', 'Accept': 'application/json'})
    r.raise_for_status()
    out.write_text(r.text)
    return r.json()['elements']


def load_dem():
    """Tessera Copernicus GLO-30 (DSM, pixel di 1″): restituisce il campionamento bilineare in metri locali."""
    import tifffile
    with tifffile.TiffFile(CACHE / DEM_FILE) as tf:
        page = tf.pages[0]
        z = page.asarray().astype(np.float64)
        sx, sy = page.tags['ModelPixelScaleTag'].value[:2]
        lon0, lat0 = page.tags['ModelTiepointTag'].value[3:5]

    def at(e, n):
        lat = ORIGIN[0] + np.asarray(n, float) / M_LAT
        lon = ORIGIN[1] + np.asarray(e, float) / M_LON
        r, c = (lat0 - lat) / sy - 0.5, (lon - lon0) / sx - 0.5      # centri dei pixel (PixelIsArea)
        r0, c0 = np.floor(r).astype(int), np.floor(c).astype(int)
        fr, fc = r - r0, c - c0
        return (z[r0, c0] * (1 - fr) * (1 - fc) + z[r0, c0 + 1] * (1 - fr) * fc
                + z[r0 + 1, c0] * fr * (1 - fc) + z[r0 + 1, c0 + 1] * fr * fc)
    return at


def load_dtm(zips=None):
    """
    DTM della Regione Puglia (fogli 454132 e 454143, griglia a 8 m, solo terreno; licenza IODL 2.0, attribuzione nel README e
    nel diorama). Gli zip restano nei Download del committente, fuori dal repository. Restituisce la quota (m s.l.m.) nei
    punti (e, n) del diorama, NaN fuori dai fogli; None se mancano gli zip (allora restano le quote Copernicus).
    """
    chiesti = zips or DTM_ZIP
    zips = [p for p in chiesti if p.is_file()]
    if len(zips) < len(chiesti):
        print(f'  DTM Regione Puglia: mancano {[str(p) for p in chiesti if not p.is_file()]}; restano le quote Copernicus')
        return None
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from dtm_puglia import leggi_fogli                  # stessa lettura dello strumento del blocco 5
    from pyproj import Transformer
    dtm, tr = leggi_fogli(zips), Transformer.from_crs(4326, DTM_EPSG, always_xy=True)

    def at(e, n):
        e, n = np.broadcast_arrays(np.asarray(e, float), np.asarray(n, float))
        x, y = tr.transform(ORIGIN[1] + e / M_LON, ORIGIN[0] + n / M_LAT)
        return dtm.at_utm(x, y)
    return at


def dtm_raccordo(Z, G, A, step):
    """
    Blocco 6: il terreno dal DTM (`Z`, NaN fuori dai fogli) cucito alle quote Copernicus già lavorate (`G`, e la versione
    leggera `A`, griglie a `step` m). Copernicus è un DSM: lungo il bordo del DTM se ne misura lo scarto Δ = G − DTM nei
    150 m dentro i fogli (mediana per colonna, smussata su 150 m lungo l'est) e fuori dal DTM si usa G − Δ, con lo stesso Δ
    lungo tutta la colonna (i bordi dei fogli corrono da est a ovest: oltre nord +920 e a sud del Bosco). Dentro il DTM, nei
    primi 100–120 m dal bordo, il terreno passa gradualmente da G − Δ al DTM: niente gradini. Restituisce (terreno, leggera,
    peso del DTM).
    """
    known = np.isfinite(Z)
    if not known.any():
        return G, A, np.zeros_like(G)
    ny, nx = G.shape
    D, k = G - Z, int(round(150 / step))
    dN, dS, mid = np.full(nx, np.nan), np.full(nx, np.nan), np.full(nx, ny)
    for i in range(nx):
        idx = np.flatnonzero(known[:, i])
        if not len(idx):
            continue
        lo, hi = idx.min(), idx.max()
        mid[i] = (lo + hi) // 2
        if hi < ny - 1:
            dN[i] = np.median(D[max(lo, hi - k):hi + 1, i])
        if lo > 0:
            dS[i] = np.median(D[lo:min(hi, lo + k) + 1, i])

    def liscia(v):
        ok = np.isfinite(v)
        if not ok.any():
            return np.zeros_like(v)
        F, w = _masked_blur(v[None, :], ok[None, :], k)
        return np.where(w[0] > 1e-6, F[0], np.median(v[ok]))
    dN, dS = liscia(dN), liscia(dS)
    J = np.arange(ny)[:, None]
    near = np.where(J > mid[None, :], dN[None, :], dS[None, :])
    Gc, Ac = G - near, A - near
    w = np.clip((blur(known.astype(float), 40 / step) - 0.5) / 0.48, 0, 1) * known
    w = w * w * (3 - 2 * w)
    Zf = blur(np.where(known, Z, Gc), 1.5)            # come la versione leggera di Copernicus: GEO.dem è a 30 m, niente aliasing
    print(f'  DTM: copre il {100 * known.mean():.0f}% della griglia; scarto Copernicus − DTM al bordo nord {np.median(dN):+.1f} m '
          f'({np.min(dN):+.1f}…{np.max(dN):+.1f}), a sud {np.median(dS):+.1f} m')
    return Zf * w + Gc * (1 - w), Zf * w + Ac * (1 - w), w


def blur(a, sigma):
    """Sfocatura gaussiana separabile (sigma in celle), bordi replicati."""
    r = max(1, int(3 * sigma + 0.5))
    x = np.arange(-r, r + 1)
    k = np.exp(-x * x / (2 * sigma * sigma))
    k /= k.sum()
    b = np.pad(a, ((r, r), (0, 0)), mode='edge')
    b = sum(k[i] * b[i:i + a.shape[0]] for i in range(2 * r + 1))
    b = np.pad(b, ((0, 0), (r, r)), mode='edge')
    return sum(k[i] * b[:, i:i + a.shape[1]] for i in range(2 * r + 1))


def low_percentile(a, size, q):
    """Percentile basso su una finestra quadrata di `size` celle: toglie tetti e alberi dal DSM."""
    from numpy.lib.stride_tricks import sliding_window_view
    h = size // 2
    w = sliding_window_view(np.pad(a, h, mode='edge'), (size, size))
    return np.percentile(w, q, axis=(2, 3))


def building_density(buildings, E, N, sigma):
    """Frazione di suolo coperta da edifici attorno a ogni punto della griglia (E, N)."""
    step = E[1] - E[0]
    acc = np.zeros((len(N), len(E)))
    for b in buildings:
        c = b['poly'].centroid
        i, j = int(round((c.x - E[0]) / step)), int(round((c.y - N[0]) / step))
        if 0 <= i < len(E) and 0 <= j < len(N):
            acc[j, i] += b['poly'].area
    return blur(acc / (step * step), sigma / step)


def _quote_lavorate(dem_at, buildings, dtm_at, E, N, f):
    """Quote sulla griglia (E, N) a passo `f`: (terreno, versione leggera, terreno dal solo Copernicus). Vedi ground_model."""
    EE, NN = np.meshgrid(E, N)
    Z = dem_at(EE, NN)
    U = np.clip((building_density(buildings, E, N, 45) - 0.06) / 0.14, 0, 1)
    A = blur(Z, 1.5)
    B = blur(low_percentile(Z, 9, 20), 3.5)
    G = A * (1 - U) + B * U
    Gcop = G.copy()                     # blocco 6: le quote Copernicus restano per i cigli prolungati e la discesa dei rioni
    if dtm_at is not None:              # blocco 6: dove c'è il DTM della Regione Puglia vale lui, cucito a Copernicus ai bordi
        G, A, _ = dtm_raccordo(dtm_at(EE, NN), G, A, f)
    # Zolle del bosco (blocco L): il paesaggio è compresso e le quote reali lì sotto sono di un altro posto
    # (la valle a sud della città). Colline dolci: quote molto smussate, rilievo dimezzato attorno alla media.
    Wb = np.zeros_like(G)
    for z in BOSCHI:
        Wb = np.maximum(Wb, ((EE > z[0] - 60) & (EE < z[1] + 60) & (NN > z[2] - 60) & (NN < z[3] + (0 if z is BOSCO else 60))).astype(float))
    Wb = np.clip(blur(Wb, 5), 0, 1) * (NN < BOSCO[3] - 120)
    if Wb.any():
        S = blur(G, 10)
        mean = float((S * Wb).sum() / Wb.sum())
        G = G * (1 - Wb) + (mean + (S - mean) * 0.5) * Wb
    return G, A, Gcop


def ground_model(dem_at, buildings, dtm_at=None):
    """
    Quote del terreno dal DSM Copernicus. Il DSM comprende tetti e alberi: in città si
    prende un percentile basso su 90 m e si smussa molto (35 m), in campagna e nel canyon
    si smussa poco (15 m), così la valle del torrente resta incisa.
    Restituisce la funzione di quota fine (10 m) e la griglia di GEO (DEM_STEP m).
    """
    f, M = 10, 180
    E = np.arange(BOUND[0] - M, BOUND[1] + M + 1, f, dtype=float)
    N = np.arange(BOUND[2] - M, BOUND[3] + M + 1, f, dtype=float)
    G, A, Gcop = _quote_lavorate(dem_at, buildings, dtm_at, E, N, f)
    # perimetro-nord: le sfocature dipendono (poco) dal bordo della finestra. Da 180 m a ovest della città in poi valgono quelle
    # fatte nella finestra di sempre: se l'area si allarga a ovest, città e bosco restano identici.
    k0 = int((AREA[0] - M - E[0]) // f)
    for larga, stretta in zip((G, A, Gcop), _quote_lavorate(dem_at, buildings, dtm_at, E[k0:], N, f)):
        larga[:, k0:] = stretta
    k = DEM_STEP // f
    grid = G[M // f::k, M // f::k][:(BOUND[3] - BOUND[2]) // DEM_STEP + 1, :(BOUND[1] - BOUND[0]) // DEM_STEP + 1].copy()
    ge = BOUND[0] + DEM_STEP * np.arange(grid.shape[1])
    gn = BOUND[2] + DEM_STEP * np.arange(grid.shape[0])
    active = zone_mask(ge, gn, DEM_STEP)
    fill_masked(grid, active)

    def campiona(G):
        def at(e, n):
            x, y = (np.asarray(e) - E[0]) / f, (np.asarray(n) - N[0]) / f
            i, j = np.clip(np.floor(x).astype(int), 0, len(E) - 2), np.clip(np.floor(y).astype(int), 0, len(N) - 2)
            fx, fy = x - i, y - j
            return (G[j, i] * (1 - fx) * (1 - fy) + G[j, i + 1] * fx * (1 - fy) + G[j + 1, i] * (1 - fx) * fy + G[j + 1, i + 1] * fx * fy)
        return at
    print(f'  quote: griglia {grid.shape[1]} × {grid.shape[0]} ogni {DEM_STEP} m, da {grid.min():.0f} a {grid.max():.0f} m s.l.m.')
    return campiona(G), grid, A, E, N, campiona(Gcop)


def griglia_diorama(grid, fini, fascia=None):
    """La quota (m s.l.m.) che il diorama legge in un punto: la griglia fine della zolla se c'è, altrimenti la larga, più gli scarti delle fasce del canyon (Relief.at)."""
    tutte = [(f['z'], FINE_STEP, f['e0'], f['n0']) for f in fini] + ([] if grid is None else [(grid, DEM_STEP, BOUND[0], BOUND[2])])
    if fascia:
        base = griglia_diorama(grid, fini)

        def con_scarto(e, n):
            for F in fascia:                                   # le fasce non si sovrappongono
                scarto, x, y = F['z'], (e - F['e0']) / FASCIA_PASSO, (n - F['n0']) / FASCIA_PASSO
                i, j = math.floor(x), math.floor(y)
                if 0 <= i < scarto.shape[1] - 1 and 0 <= j < scarto.shape[0] - 1:
                    fx, fy = x - i, y - j
                    return base(e, n) + (scarto[j, i] * (1 - fx) + scarto[j, i + 1] * fx) * (1 - fy) + (scarto[j + 1, i] * (1 - fx) + scarto[j + 1, i + 1] * fx) * fy
            return base(e, n)
        return con_scarto

    def at(e, n):
        for z, passo, e0, n0 in tutte:
            x, y = (e - e0) / passo, (n - n0) / passo
            if z is grid or (0 <= x <= z.shape[1] - 1 and 0 <= y <= z.shape[0] - 1):
                x, y = min(max(x, 0), z.shape[1] - 1.001), min(max(y, 0), z.shape[0] - 1.001)
                i, j = int(x), int(y)
                fx, fy = x - i, y - j
                return (z[j, i] * (1 - fx) + z[j, i + 1] * fx) * (1 - fy) + (z[j + 1, i] * (1 - fx) + z[j + 1, i + 1] * fx) * fy
    return at


def peso_boschi(EE, NN):
    """1 lontano dalle zolle compresse del bosco, 0 sul loro bordo: negli ultimi 60 m le quote fini tornano alla griglia larga."""
    w = np.ones_like(EE)
    for b in BOSCHI:                                  # distanza dal rettangolo della zolla compressa
        d = np.hypot(np.maximum(0, np.maximum(b[0] - EE, EE - b[1])), np.maximum(0, np.maximum(b[2] - NN, NN - b[3])))
        t = np.clip(d / 60, 0, 1)
        w = np.minimum(w, t * t * (3 - 2 * t))
    return w


def quote_fini(dtm_at, grid):
    """
    Branch quote-dtm: le quote a FINE_STEP m delle zolle a scala reale che il DTM copre tutte (città, P.I.P.); altrove, e nelle
    zolle compresse del bosco, vale la griglia a DEM_STEP m (`grid`). Il DTM è a 8 m: letto ogni 5 m e smussato di mezzo passo
    (7,5 m) contro l'aliasing. Dove la zolla confina con una compressa le ultime file tornano alla griglia larga in 60 m, così
    al confine non c'è gradino. Ogni griglia dice da sé origine e passo: una zolla nuova aggiunge la sua.
    """
    if dtm_at is None:
        return []
    f, M = 5, 60
    gj, gi = np.arange(grid.shape[0]), np.arange(grid.shape[1])

    def larga(e, n):
        x, y = np.clip((e - BOUND[0]) / DEM_STEP, 0, len(gi) - 1.001), np.clip((n - BOUND[2]) / DEM_STEP, 0, len(gj) - 1.001)
        i, j = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = x - i, y - j
        return (grid[j, i] * (1 - fx) + grid[j, i + 1] * fx) * (1 - fy) + (grid[j + 1, i] * (1 - fx) + grid[j + 1, i + 1] * fx) * fy
    out = []
    for zid, _, _, scala, (e0, e1, n0, n1) in ELENCO_ZOLLE:
        if scala != 'reale':
            continue
        EE, NN = np.meshgrid(np.arange(e0 - M, e1 + M + 1, f, dtype=float), np.arange(n0 - M, n1 + M + 1, f, dtype=float))
        Z = dtm_at(EE, NN)
        if not np.isfinite(Z).all():
            print(f'  quote fini: la zolla {zid} non è tutta coperta dal DTM, resta a {DEM_STEP} m')
            continue
        s, k = slice(M // f, -(M // f), FINE_STEP // f), FINE_STEP / 2 / f
        Z, EE, NN = blur(Z, k)[s, s], EE[s, s], NN[s, s]
        w = peso_boschi(EE, NN)
        Z = Z * w + larga(EE, NN) * (1 - w)
        out.append({'zolla': zid, 'e0': e0, 'n0': n0, 'z': Z})
        print(f'  quote fini: zolla {zid}, griglia {Z.shape[1]} × {Z.shape[0]} ogni {FINE_STEP} m, da {Z.min():.0f} a {Z.max():.0f} m s.l.m.')
    return out


# Il rilievo vero del bosco (bosco-reale, 15/12/2026): nelle due zone a scala reale il DTM a 8 m dà la FORMA, non la quota assoluta: il
# tracciato fra città e bosco è accorciato otto volte, e le quote vere vi farebbero una rampa. Ogni zona è spostata in verticale
# (RILIEVO_GIU) così da stare sul terreno di prima; attorno lo scarto sfuma fino a zero ai margini della città (soluzione di Laplace, niente gradini).
RILIEVO_BOSCO = (-900, 660, -2640, -1140)     # m: ingombro della griglia (60 m oltre il bordo del mondo, dove nessuno legge)
RILIEVO_GIU = {'Q': 75, 'V': 45}               # m: di quanto scende ogni zona (scelti sulle pendenze della strada fra le due)
RILIEVO_STACCO = 130                          # m: più vicino di così all'area Quercus il vivaio non tiene il DTM (nel vero sono 3 km)
RILIEVO_FERMO = -1200                         # m nord: di qui in su il terreno resta quello di prima


def rilievo_bosco(grid, giu=RILIEVO_GIU):
    """Scarti (m) dalla griglia larga, ogni FINE_STEP m, che danno alle zone Quercus e vivaio il rilievo del DTM: GEO.boschi."""
    dtm = load_dtm(fogli_puglia.zip_dtm(fogli_puglia.BOSCO))
    if dtm is None:
        return None
    anchors, ora = bosco_chain()[3], griglia_diorama(grid, [])
    E, N = np.arange(RILIEVO_BOSCO[0], RILIEVO_BOSCO[1] + 1, FINE_STEP, dtype=float), np.arange(RILIEVO_BOSCO[2], RILIEVO_BOSCO[3] + 1, FINE_STEP, dtype=float)
    EE, NN = np.meshgrid(E, N)
    s, fisso = np.zeros_like(EE), NN >= RILIEVO_FERMO
    prima = np.vectorize(ora)(EE, NN)
    for key, zona in (('Q', ZONA_Q), ('V', ZONA_V)):
        A, d = anchors[key]
        R, S = EE - d[0] + A[0], NN - d[1] + A[1]
        dentro = (R >= zona[0]) & (R <= zona[1]) & (S >= zona[2]) & (S <= zona[3])
        vero = np.mean([dtm(R + x, S + y) for x in (-5, 0, 5) for y in (-5, 0, 5)], axis=0)      # media su 15 m, contro l'aliasing
        if key == 'V':
            (Aq, dq), z = anchors['Q'], ZONA_Q
            q = [z[0] + dq[0] - Aq[0], z[1] + dq[0] - Aq[0], z[2] + dq[1] - Aq[1], z[3] + dq[1] - Aq[1]]
            dentro &= np.hypot(np.maximum(0, np.maximum(q[0] - EE, EE - q[1])), np.maximum(0, np.maximum(q[2] - NN, NN - q[3]))) > RILIEVO_STACCO
        s[dentro] = (vero - giu[key] - prima)[dentro]
        fisso |= dentro
        print(f'  rilievo del bosco, zona {key}: DTM da {vero[dentro].min():.0f} a {vero[dentro].max():.0f} m s.l.m., abbassato di {giu[key]} m, '
              f'scarti da {s[dentro].min():+.1f} a {s[dentro].max():+.1f} m')
    for _ in range(6000):
        P = np.pad(s, 1, mode='edge')
        s = np.where(fisso, s, (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) / 4)
    return {'e0': RILIEVO_BOSCO[0], 'n0': RILIEVO_BOSCO[2], 'z': s}


def river_bed(river, dem_light, smooth=60):
    """
    Quota del letto del torrente in ogni vertice (m s.l.m.): minimo del DSM di traverso, smussato, sempre in discesa.
    Blocco 6: col DTM (solo terreno, 8 m) il minimo è quello del DTM grezzo e la smussatura più corta (30 m).
    """
    pts = list(river.coords)
    ys = []
    for i, (e, n) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        l = math.hypot(tx, ty) or 1
        offs = np.arange(-20, 21, 5.0)
        ys.append(float(np.min(dem_light(e - ty / l * offs, n + tx / l * offs))))
    s = np.concatenate([[0], np.cumsum([math.dist(p, q) for p, q in zip(pts, pts[1:])])])
    ys = np.array(ys)
    sm = np.array([np.sum(ys * np.exp(-((s - x) / smooth) ** 2)) / np.sum(np.exp(-((s - x) / smooth) ** 2)) for x in s])
    return np.minimum.accumulate(sm)                  # il torrente scorre da nord verso sud


# Canyon a nord-ovest (13/12/2026): le forme dal DTM grezzo a 8 m, senza smusso, in una fascia attorno al torrente e alla valletta
# che scende da nord. La griglia è a 7,5 m e dice solo lo SCARTO dalla griglia fine a 15 m: zero fuori dalla fascia.
FASCIA = (-1560, -240, 720, 1980)     # m: ingombro della griglia (est min, est max, nord min, nord max)
# La seconda fascia (branch canyon-sud-cimitero, 14/12/2026): il canyon a sud di San Michele, fino al bordo sud della zolla.
FASCIA_SUD = (-600, 300, -1140, -210)
FASCIA_CAVE = (-360, 300, -1320, -1140)   # coda 04: sotto la fascia a sud, per le cave e il riquadro di Contrada Cozzarolo
# Dal Ponte Acquedotto allo stadio (branch canyon-nord-ponte, 14/12/2026): due riquadri che combaciano con la fascia a nord-ovest (stessi nodi sui
# lati in comune). Il DTM arriva al diorama solo oltre il ponte (CONFIG.terrain.nord). Il fondo conta anche la vallecola verso Via Maiorana.
FASCE_PONTE = ((-420, -240, 285, 720), (-240, 240, 285, 870))
VALLECOLA = [(35, 435), (90, 418), (130, 402), (172, 392)]
# Dove una via corre su un muro di sostegno o accanto all'alveo il DTM a 8 m la sfuma più in basso: lì valgono le quote del bordo della
# carreggiata nella CTR. [est, nord, m s.l.m.] lungo l'asse, poi larghezza piana e fine della scarpata (m dall'asse: bordo e una maglia).
RIPIANI = [
    # Via San Vito Vecchio sopra la scarpata della Tufara (linee «strada asf. con muro» e «muro in calce»; il DTM dà 3–5 m in meno)
    ([(-27, -503, 326.6), (-24, -484, 327.2), (-20, -458, 328.9), (-16, -430, 330.6), (-15, -423, 331.1), (-14, -414, 331.7), (-10, -400, 332.7), (-7.5, -392, 333.9), (-7, -378, 336.8)], 11, 17),
    # SP 243, testata est del ponte sulla Gravina (linee «strada asf.»; il DTM dà 1–2 m in meno)
    ([(-296, -737.5, 302.7), (-286, -747, 303.4), (-279, -752.5, 304.1), (-268.5, -760.7, 305.0)], 9, 14),
    # Fondo cieco di Via Federico Menini sopra la vallecola (linee «marciapiede» e «muro sostegno»: il DTM scende sotto la via del 47%)
    ([(150, 484, 368.0), (143, 485.5, 367.5), (136, 488, 366.8), (131, 491, 366.5), (126, 491.5, 366.4)], 10, 15.5),
]
FASCIA_PASSO, FASCIA_Q = 7.5, 0.2     # m: passo e precisione (a 7,5 m l'errore sul DTM è 0,22 m, a 15 m 0,51)
FASCIA_LARGA = (100, 145)             # m dal torrente o dal fondo della valletta: piena fino a, zero oltre
VALLETTA = (-790, 1700)               # un punto del rio della valletta nord (linea CTR «fiume non rappresentabile in scala»)
CANALE_PESCARA = [(-1443, 2020), (-1325, 1750)]   # capi del tratto a monte, che OSM non ha: da qui si cercano le sponde CTR
ALVEO_FINE = (-500, 335)              # l'asse CTR arriva poco a monte del Ponte Acquedotto; da qui a valle il torrente del centro storico resta quello di prima
ALVEO_SUD = -205                      # m di nord: da qui in giù, fino al bordo della zolla, di nuovo le sponde della CTR (comincia dove il fondo è ancora quello piano disegnato a mano: CONFIG.terrain.sud)


def asse_ctr(river):
    """
    Asse e mezza larghezza del torrente dalle due sponde della CTR (linee «fiume», 1:5.000), dalla testa della zolla nord-ovest
    al Ponte Acquedotto (dal 14/12/2026; prima si fermava sotto lo stadio) e, a sud, da San Michele al bordo della zolla: di traverso all'asse OSM si cercano le due sponde, si
    prende il mezzo, e si ripete sull'asse trovato. Nel centro storico resta l'asse di prima, punto per punto. Restituisce
    (linea, mezze larghezze; 0 = tratto di prima, (primo, ultimo + 1) dei vertici di prima che restano).
    """
    linee = [l for l in opere.linee_ctr(fogli_puglia.zip_ctr(), 'fiume') if any(l.intersects(box(*[F[k] for k in (0, 2, 1, 3)])) for F in (FASCIA, FASCIA_SUD, *FASCE_PONTE))]
    tree = shapely.STRtree(linee)
    vecchi = list(river.coords)
    giu = next(i for i, p in enumerate(vecchi) if p[0] > ALVEO_FINE[0] and p[1] < ALVEO_FINE[1])      # primo punto che resta
    su = next(i for i, p in enumerate(vecchi) if p[0] > -1290)

    def sponde(asse, reach):
        out = []
        for s in np.arange(0, asse.length, 4.0):
            p, a, b = asse.interpolate(s), asse.interpolate(max(0, s - 4)), asse.interpolate(min(asse.length, s + 4))
            l = math.hypot(b.x - a.x, b.y - a.y) or 1
            nx, ny = -(b.y - a.y) / l, (b.x - a.x) / l
            raggio = LineString([(p.x - nx * reach, p.y - ny * reach), (p.x + nx * reach, p.y + ny * reach)])
            t = []
            for i in tree.query(raggio):
                q = raggio.intersection(linee[i])
                t += [(m.coords[0][0] - p.x) * nx + (m.coords[0][1] - p.y) * ny for m in getattr(q, 'geoms', [q]) if not m.is_empty]
            t.sort()
            coppie = [(u, v) for u, v in zip(t, t[1:]) if 1 < v - u < 18]
            if coppie:
                u, v = min(coppie, key=lambda c: abs(c[0] + c[1]))
                out.append((p.x + nx * (u + v) / 2, p.y + ny * (u + v) / 2, (v - u) / 2))
        return out

    def tratto(asse, tieni, dove):
        for reach in (16, 8, 8):
            P = sponde(asse, reach)
            asse = LineString([p[:2] for p in P]).simplify(0.5)
        P = np.array([p for p in P if tieni(p)])
        asse = LineString(P[:, :2]).simplify(0.4)
        while True:                                            # una coppia di sponde sbagliata fa un gomito: via il vertice (a valle di Capotenda)
            c = np.array(asse.coords)
            u = np.diff(c, axis=0)
            giro = np.abs((np.diff(np.unwrap(np.arctan2(u[:, 1], u[:, 0]))) + np.pi) % (2 * np.pi) - np.pi)
            k = [i for i, g in enumerate(giro) if g > math.radians(62) and c[i + 1][0] > ALVEO_FINE[0] and c[i + 1][1] > ALVEO_FINE[1]]
            if not k:
                break
            asse = LineString(np.delete(c, max(k, key=lambda i: giro[i]) + 1, axis=0))
        largo = [float(np.median(P[np.argsort(np.hypot(P[:, 0] - x, P[:, 1] - y))[:3], 2])) for x, y in asse.coords]
        print(f'  torrente dalle sponde CTR, {dove}: {asse.length:.0f} m, {len(asse.coords)} punti, largo da {2 * min(largo):.1f} a {2 * max(largo):.1f} m')
        return list(asse.coords), largo
    nord, ln = tratto(LineString(CANALE_PESCARA + vecchi[su:giu + 1]), lambda p: p[0] < ALVEO_FINE[0] or p[1] > ALVEO_FINE[1], 'a nord-ovest')
    sud = next(i for i, p in enumerate(vecchi) if p[1] < ALVEO_SUD)                                  # primo punto da rifare a sud
    (xa, ya), (xb, yb) = vecchi[-2:]                                                                 # oltre il bordo, per le sponde degli ultimi metri
    valle, ls = tratto(LineString(vecchi[sud - 1:] + [(xb + (xb - xa) * 0.5, yb + (yb - ya) * 0.5)]), lambda p: yb < p[1] < ALVEO_SUD, 'a sud')
    (xa, ya), (xc, yc) = valle[-2:]
    valle.append((xc + (xc - xa) * (yb - yc) / (yc - ya), yb))                                       # fin sul bordo della zolla
    return LineString(nord + vecchi[giu:sud] + valle), ln + [0.0] * (sud - giu) + ls + ls[-1:], (giu, sud)


def letto_ctr(river, largo, prima, dtm_at):
    """
    Quota dell'acqua nei vertici del torrente: nei due tratti della CTR il minimo del DTM grezzo fra le sponde (e 4 m attorno),
    smussato e reso sempre in discesa senza abbassarlo (media fra il minimo da monte e il massimo da valle); in mezzo `prima`.
    """
    n, m = next(i for i, w in enumerate(largo) if not w), len(prima)

    def letto(P, taglia, sponde=None):
        asse = LineString(P)
        S = np.arange(0, asse.length + 4, 5.0)
        z = []
        for s in S:
            p, a, b = asse.interpolate(s), asse.interpolate(max(0, s - 5)), asse.interpolate(min(asse.length, s + 5))
            l = math.hypot(b.x - a.x, b.y - a.y) or 1
            o = np.arange(-6, 6.1, 2)
            z.append(float(np.min(dtm_at(p.x - (b.y - a.y) / l * o, p.y + (b.x - a.x) / l * o))))
            if sponde is not None:                             # a sud la sponda più bassa della CTR: il DTM a 8 m la dà 1–2 m più alta
                d = np.hypot(sponde[:, 0] - p.x, sponde[:, 1] - p.y)
                if d.min() < 12:
                    z[-1] = float(sponde[d < 12, 2].min())
        k = np.exp(-((S[:, None] - S[None]) / 15) ** 2)
        z = taglia(k @ np.array(z) / k.sum(1))
        z = (np.minimum.accumulate(z) + np.maximum.accumulate(z[::-1])[::-1]) / 2
        return np.interp([asse.project(Point(p)) for p in P], S, z)
    P = np.array(river.coords)
    nord = letto(P[:n], lambda z: np.maximum(z, prima[0]))
    sud = letto(P[n + m:], lambda z: np.minimum(z, prima[-1]), sponde_ctr())
    print(f'  acqua del torrente: da {nord[0]:.1f} a {nord[-1]:.1f} m s.l.m., poi {prima[0]:.1f}…{prima[-1]:.1f}, a sud da {sud[0]:.1f} a {sud[-1]:.1f}')
    return np.concatenate([nord, prima, sud])


# Le ripe del canyon a sud (14/12/2026): il DTM a 8 m le liscia (in un quarto della gola sta a più di 2 m dalle linee quotate e non ha una
# parete oltre i 45°). Qui la forma è quella delle linee 3D della CTR (curve a 1 m, sponde, roccia affiorante, muri a secco, scarpate),
# unite in triangoli: il diorama le legge come scarto dalle altre griglie, a RIPE_PASSO m, e raffina la maglia fino a RIPE_MAGLIA dall'alveo.
RIPE = (-420, -45, -870, -217.5)      # m: ingombro della griglia
RIPE_PASSO = 3.75
RIPE_LARGA = (62, 88)                 # m dal torrente: piena fino a, zero oltre
RIPE_LINEE = ('curva di livello', 'fiume', 'linea roccia', 'ciglio', 'piede', 'scarpata', 'strada', 'bordo di campestre', 'muro a secco', 'limite di coltura', 'vialetto')


def sponde_ctr():
    """Le quote (est, nord, m s.l.m.) delle due sponde del torrente nella CTR, a sud."""
    L = [l for l in opere.linee_ctr(fogli_puglia.zip_ctr(), 'fiume rappresentabile') if l.intersects(box(*[FASCIA_SUD[k] for k in (0, 2, 1, 3)]))]
    return np.array([c for l in L for c in l.coords if c[2] > 200])


def linee_quotate(attorno, descr, salta=None, grana=0.1):
    """I punti (est, nord, m s.l.m.) ogni 3 m delle linee 3D della CTR vicine ad `attorno` e la loro triangolazione: (P, quota(E, N))."""
    import matplotlib.tri as mtri                              # requirements.txt
    P = []
    for d in descr:
        for l in opere.linee_ctr(fogli_puglia.zip_ctr(), d):
            if l.intersects(attorno):
                c = shapely.get_coordinates(shapely.segmentize(l, 3), include_z=True)
                P.append(c[(c[:, 2] > 200) & shapely.contains(attorno, shapely.points(c[:, :2])) & (True if salta is None else ~salta(d, c))])
    P = np.concatenate(P)
    P = P[np.unique((P[:, :2] / grana).round(), axis=0, return_index=True)[1]]         # punti troppo vicini: la triangolazione non vale
    k = np.arange(len(P))                                      # un centimetro di scarto: i punti in fila perfetta danno triangoli nulli
    T = mtri.Triangulation(P[:, 0] + 0.01 * np.sin(k * 12.9898), P[:, 1] + 0.01 * np.sin(k * 78.233))
    tri = mtri.LinearTriInterpolator(T, P[:, 2])
    return P, lambda E, N: np.ma.filled(tri(np.asarray(E, float), np.asarray(N, float)), np.nan)


RIPE_PONTE = (-345, 225, 285, 720)    # m: la seconda griglia, dal Ponte Acquedotto alla pineta; più a nord DTM e CTR coincidono


# stadio-ponti-grottesolagne (15/12/2026): tre riquadri in più, che non si toccano con gli altri (il diorama ne legge uno solo per punto).
# [nome, riquadro, asse (None = il torrente), m dall'asse: piena fino a, zero oltre, m di sfumatura ai bordi del riquadro]
RIPE_ALTRE = [
    ('sotto lo Stadio', (-420, -60, 720, 1005), None, (70, 100), 30),
    # l'affluente che passa sotto i due ponti ferroviari (linee «fiume» della CTR): col DTM grezzo il fondo era 2 m troppo alto
    ('dei due ponti', (-300, 285, 1005, 1290), [(-320, 1058), (-290, 1075), (-259, 1093), (-211, 1113), (-191, 1102), (-160, 1096), (-137, 1120), (-118, 1138), (-85, 1154), (-57, 1142), (-43, 1117),
                                              (0, 1110), (33, 1125), (62, 1141), (90, 1156), (140, 1165), (185, 1184), (212, 1195), (230, 1177), (256, 1161), (290, 1156)], (45, 70), 20),
    # la parete di circa 10 m a nord di Parco Grottesolagne (curve 28, 33 e 38 quasi sovrapposte)
    ('a nord di Grottesolagne', (375, 660, 1290, 1440), [(395, 1350), (430, 1375), (460, 1395), (490, 1385), (515, 1370), (560, 1358), (600, 1345), (625, 1330)], (32, 48), 15),
]


def quote_ripe(fini, fascia, river, RIPE=RIPE, nome='a sud', asse=None, larga=RIPE_LARGA, sfuma=None):
    """
    Scarti (m) delle linee quotate della CTR dalla quota che il diorama legge già (griglia fine + fascia), nel riquadro `RIPE`: la gola a sud,
    o quella dal ponte alla pineta.
    """
    asse = LineString(asse) if asse else river.intersection(box(RIPE[0], RIPE[2], RIPE[1], RIPE[3]).buffer(60))
    if RIPE is RIPE_PONTE:
        asse = shapely.union_all([asse, LineString(VALLECOLA)])
    shapely.prepare(asse)
    # le vie che scavalcano la gola (il ponte della SP 243) non sono terreno
    P, tri = linee_quotate(asse.buffer(larga[1] + 30), RIPE_LINEE, lambda d, c: (d == 'strada') & (shapely.distance(asse, shapely.points(c[:, :2])) < 18) & (sfuma is None))
    E, N = np.arange(RIPE[0], RIPE[1] + 1, RIPE_PASSO), np.arange(RIPE[2], RIPE[3] + 1, RIPE_PASSO)
    EE, NN = np.meshgrid(E, N)
    Q = shapely.points(EE, NN)
    t = np.clip((shapely.distance(asse, Q) - larga[0]) / (larga[1] - larga[0]), 0, 1)
    w = 1 - t * t * (3 - 2 * t)
    capi = ((NN - RIPE[2], 45 if nome == 'a sud' else 15), (RIPE[3] - NN, 30 if nome == 'a sud' else 90))     # ai due capi sfuma
    for k, v in capi if sfuma is None else [(k, sfuma) for k in (NN - RIPE[2], RIPE[3] - NN, EE - RIPE[0], RIPE[1] - EE)]:
        w = w * np.clip(k / v, 0, 1)
    for profilo, _, fine_m in RIPIANI:                         # dove il ripiano della via è già preso dalla CTR
        w = w * np.clip((shapely.distance(LineString([p[:2] for p in profilo]), Q) - fine_m) / 8, 0, 1)
    q = [{**F, 'z': np.round(F['z'] / FASCIA_Q) * FASCIA_Q} for F in fascia]
    ora = griglia_diorama(None, [{**f, 'z': ALT0 + np.round((f['z'] - ALT0) / 0.25) * 0.25} for f in fini], q)
    z, s = tri(EE, NN), np.zeros_like(EE)
    for j, i in zip(*np.nonzero((w > 0) & np.isfinite(z))):
        s[j, i] = w[j, i] * (z[j, i] - ora(EE[j, i], NN[j, i]))
    s = np.round(s / FASCIA_Q) * FASCIA_Q
    print(f'  ripe del canyon {nome} dalla CTR: {len(P)} punti quotati, griglia {E.size} × {N.size} ogni {RIPE_PASSO} m, {np.count_nonzero(s)} diversi, scarti da {s.min():.1f} a {s.max():.1f} m')
    return {'e0': RIPE[0], 'n0': RIPE[2], 'z': s}


def quote_fascia(dtm_at, fini, river, ground, boschi):
    """
    Scarti (m) del DTM grezzo dalle griglie fini nelle fasce del canyon (a nord-ovest, con la valletta nord, a sud, e dal ponte allo stadio), a
    FASCIA_PASSO m; sfumano a zero ai margini, e a sud anche verso la zolla compressa del bosco.
    """
    valletta = min((l for l in opere.linee_ctr(fogli_puglia.zip_ctr(), 'fiume')), key=lambda l: l.distance(Point(VALLETTA)))
    fine = griglia_diorama(None, [{**f, 'z': ALT0 + np.round((f['z'] - ALT0) / 0.25) * 0.25} for f in fini])     # come le legge il diorama
    larga = griglia_diorama(ground, [{**f, 'z': ALT0 + np.round((f['z'] - ALT0) / 0.25) * 0.25} for f in fini])   # nella zolla del bosco non ci sono quote fini

    def fine_o_larga(e, n):                                     # sotto −1140 il diorama aggiunge anche gli scarti del bosco (GEO.boschi)
        for F in [boschi] if boschi else ():
            x, y = (e - F['e0']) / FINE_STEP, (n - F['n0']) / FINE_STEP
            i, j = math.floor(x), math.floor(y)
            if 0 <= i < F['z'].shape[1] - 1 and 0 <= j < F['z'].shape[0] - 1:
                fx, fy, s = x - i, y - j, F['z']
                return larga(e, n) + (s[j, i] * (1 - fx) + s[j, i + 1] * fx) * (1 - fy) + (s[j + 1, i] * (1 - fx) + s[j + 1, i + 1] * fx) * fy
        return larga(e, n)
    out = []
    for nome, riquadro, fondo in (('a nord-ovest', FASCIA, shapely.union_all([river, shapely.force_2d(valletta)])), ('a sud', FASCIA_SUD, river),
                                   *((f'a nord del ponte ({k + 1})', F, shapely.union_all([river, LineString(VALLECOLA)])) for k, F in enumerate(FASCE_PONTE)),
                                   ('delle cave a sud', FASCIA_CAVE, river)):
        E, N = np.arange(riquadro[0], riquadro[1] + 1, FASCIA_PASSO), np.arange(riquadro[2], riquadro[3] + 1, FASCIA_PASSO)
        EE, NN = np.meshgrid(E, N)
        d = shapely.distance(fondo, shapely.points(EE, NN))
        t = np.clip((d - FASCIA_LARGA[0]) / (FASCIA_LARGA[1] - FASCIA_LARGA[0]), 0, 1)
        w = (1 - t * t * (3 - 2 * t)) * peso_boschi(EE, NN)
        z = dtm_at(EE, NN)
        for profilo, piano, fine_m in RIPIANI if riquadro not in (FASCIA, FASCIA_CAVE) else ():
            q = np.array(profilo)
            asse, P = LineString(q[:, :2]), shapely.points(EE, NN)
            lungo = [asse.project(Point(p)) for p in q[:, :2]]
            a = np.clip((fine_m - shapely.distance(asse, P)) / (fine_m - piano), 0, 1)
            z = z * (1 - a) + np.interp(shapely.line_locate_point(asse, P), lungo, q[:, 2]) * a
            w = np.maximum(w, a)
        if riquadro is FASCIA_CAVE:                             # il torrente sfuma verso sud, partendo dai valori della fascia a sud
            w = w * np.clip(1 - (riquadro[3] - NN) / 45, 0, 1)
        if riquadro in (FASCIA_SUD, FASCIA_CAVE):               # le cave: DTM grezzo, sfumato in 25 m attorno
            dc = shapely.distance(shapely.union_all([box(a, c, b, d) for a, b, c, d in CAVE_ZONE]), shapely.points(EE, NN))
            w = np.maximum(w, np.clip(1 - dc / 25, 0, 1) * np.clip((riquadro[1] - EE) / 15, 0, 1))
        s = np.zeros_like(z)
        sotto = fine if riquadro is not FASCIA_CAVE else fine_o_larga
        for j, i in zip(*np.nonzero(w)):
            s[j, i] = w[j, i] * (z[j, i] - sotto(EE[j, i], NN[j, i]))
        s = np.round(s / FASCIA_Q) * FASCIA_Q
        print(f'  canyon {nome}: {E.size} × {N.size} punti ogni {FASCIA_PASSO} m, {np.count_nonzero(s)} diversi dalla griglia fine, scarti da {s.min():.1f} a {s.max():.1f} m')
        out.append({'e0': riquadro[0], 'n0': riquadro[2], 'z': s})
    return out


# Le cave di tufo (branch canyon-sud-cimitero, 14/12/2026): le pareti tagliate a filo, dritte fra uno spigolo e l'altro. Gli spigoli sono i
# vertici delle linee «muro sostegno», «muro in calce» e «muro a secco» della CTR (volo 2006), elencati col vuoto a SINISTRA; le quote di
# bordo e fondo vengono dalle linee quotate della CTR e dal DTM, che sul fondo coincidono coi punti quotati (−96,8 e −94,4) ma sfumano il
# salto su 20–30 m. Due muri a pochi metri fanno un gradone: il ripiano in mezzo ha la sua quota. Le rampe di terra («ciglio scarpata
# artificiale») restano quelle del DTM. I due fianchi della cava nord e la parete fra i due scavi centrali sono qui perché la CTR li quota.
CAVE_PERCORSI = [
    # il muro di sopra, da est verso ovest e poi in giù lungo la pista della cava centrale
    [(207.3, -987.6), (200.8, -973), (192.2, -955.1), (169.3, -928.6), (149.7, -929.9), (127.9, -931.4), (115.9, -936.4), (102.6, -939.1), (55.5, -946.1), (46.5, -951.5), (35.1, -953.6),
     (30.8, -959.5), (9.5, -963), (1.7, -933.5), (-1.5, -921.9), (5.2, -920.5), (2.9, -911), (-7.6, -913.5), (-11.9, -889.5)],
    # il muro di sotto, poi le pareti nord e la cava a ovest fin sulla rampa
    [(142, -939), (61.5, -952.4), (62.5, -961.5), (5.6, -971), (-7.6, -929.1), (-9.8, -918.2), (-14.2, -912.5), (-19.4, -904.6), (-21.9, -885.9), (-25.3, -875.9), (-30.3, -872.8), (-41.3, -876.9),
     (-45.2, -868.1), (-48.1, -867.5), (-67.9, -877.3), (-77, -875.2), (-117.5, -860.2), (-122.1, -871.2), (-164.5, -867.5), (-197.8, -858.9), (-201.5, -871.2), (-207.2, -875), (-211.2, -862.6),
     (-241.1, -872.4), (-244.3, -857.3), (-247.1, -860.5), (-295.9, -867.3), (-288.8, -889.4), (-238.2, -964.9), (-202.4, -1001.1), (-172.3, -977.2), (-157.9, -972.5)],
    # la cava a sud-ovest (l'uliveto) e il muro lungo la strada
    [(-146.7, -977.9), (-183.5, -1004.9), (-176.3, -1015), (-185.6, -1022.2), (-106.3, -1135.7), (-76, -1116.2), (-47, -1097), (-35.5, -1107.7), (0.2, -1131.7), (23.7, -1141.8), (52, -1157.4)],
    # il gradino fra l'uliveto e la cava centrale
    [(-131.9, -980.5), (-81, -1025), (-89, -1044), (-57, -1060), (-36.5, -1070.5)],
    # il muro di sotto a sud, poi il setto di roccia: la faccia sulla cava centrale e, girato in cima, quella sulla fossa rettangolare a est;
    # di lì (coda 04) il fondo della fossa lungo Contrada Cozzarolo e il suo lato est, fino allo sperone a nord
    [(-36, -1099.8), (-15.6, -1116.2), (10.7, -1131.1), (49.5, -1146.5), (52.8, -1144.7), (72.2, -1098.2), (94.8, -1031.3), (103.5, -1030.5), (109, -1032), (80.3, -1110.1), (60.8, -1155.1),
     (53.3, -1155.1), (52.8, -1170.7), (85.3, -1184.5), (110.7, -1195.2), (137, -1141.2), (141.8, -1130.6), (146.9, -1119.3), (154.3, -1089), (158.7, -1080), (167, -1080), (181.8, -1044.4), (161.2, -1034.5), (176.1, -1027.7)],
    # coda 04: lo sperone di roccia a est del piazzale di Via Manzoni (le cave più a est): la faccia sul piazzale, poi quella a est
    [(212, -1199.6), (232.7, -1170.1), (227, -1161), (233.5, -1153), (237.5, -1147), (242, -1137), (247.5, -1132.9), (232.6, -1115.6), (233.9, -1099.7)],
    [(266.3, -1136.5), (258.1, -1143.2), (250.5, -1186.4), (242.5, -1231.5), (238, -1269.3)],
    # la fossa accanto, oltre la strada: il lato ovest
    [(193, -1091), (176.7, -1113.4), (154, -1145.5)],
    # la piccola cava a nord del Parco di Bruno: il lato sulla strada, quello sull'uliveto, quello a est e il muro che prosegue verso la gola
    [(-260, -294.6), (-273.5, -306.5), (-280, -301.4), (-321.5, -322.2), (-278.5, -361.5), (-246.3, -323.5), (-203.4, -361.5)],
]
CAVE_BORDO, CAVE_FONDO = 14, 22       # m dalla linea: dove il DTM ha di nuovo la quota del bordo e quella del fondo
CAVE_SOTTO = 74                       # m sotto ALT0: il fondo e le scarpate delle cave (il suolo attorno sta fra −35 e −65)
CAVE_ZONE = [(-300, 215, -1140, -865), (-335, -245, -365, -285),     # m: dove vale il DTM grezzo a 7,5 m (la seconda: la piccola cava a nord del Parco di Bruno)
             (-130, 285, -1285, -1139), (215, 285, -1140, -1080)]    # coda 04: il fondo della fossa sud e lo sperone a est
# coda 04: il piazzale di Via Manzoni, terra e tufo nudi (contorno INDICATIVO dal satellite)
CAVE_NUDO = [(128, -1214), (170, -1245), (212, -1199), (232, -1170), (227, -1161), (242, -1137), (232, -1115), (222, -1090), (190, -1092), (160, -1150), (134, -1195)]


def cave_ctr(dtm_at, city, vie=()):
    """
    Le pareti delle cave: [est, nord, quota del bordo, quota del fondo, larghezza del bordo, larghezza del fondo] (m, quote rispetto a ALT0)
    in ogni spigolo, col vuoto a sinistra. Una larghezza minore di CAVE_BORDO o CAVE_FONDO vuol dire ripiano: un altro muro sta a due volte
    tanto, e in mezzo la quota è una sola. Dove la sagoma OSM di una casa sporge oltre il muro della CTR la parete le gira attorno.
    """
    grandi = shapely.union_all([box(a, c, b, d) for a, b, c, d in CAVE_ZONE])
    case = shapely.union_all([b['poly'].buffer(1.5, join_style='mitre') for b in city if b['poly'].intersects(grandi.buffer(80))])
    # coda 04: la parete gira anche attorno alle vie sotto le cave (in OSM stanno qualche metro di qua dei muri della CTR), o il terreno le copre
    strade = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 4) for e in vie if e.get('osm', set()) & {307087142, 682777056}])
    muri = shapely.union_all([shapely.force_2d(l) for d in ('muro sostegno', 'muro in calce', 'muro a secco') for l in opere.linee_ctr(fogli_puglia.zip_ctr(), d)])
    spigoli = np.array([c for l in getattr(muri, 'geoms', [muri]) for c in l.coords])
    zone = shapely.union_all([box(a, c, b, d).buffer(60) for a, b, c, d in CAVE_ZONE])
    _, ctr = linee_quotate(zone, ('curva di livello', 'fiume', 'ciglio', 'piede', 'scarpata', 'strada', 'bordo strada', 'vialetto', 'bordo di campestre', 'limite di coltura'), grana=0.5)
    linee = []
    for percorso in CAVE_PERCORSI:
        P = []
        for p in percorso:                                     # ogni spigolo è un vertice vero della CTR, se ce n'è uno lì
            d = np.hypot(spigoli[:, 0] - p[0], spigoli[:, 1] - p[1])
            P.append(tuple(spigoli[d.argmin()]) if d.min() < 1.5 else p)
        l = LineString(P)
        if not l.intersection(strade).is_empty:                # la via sta sul lato del bordo: la parete si sposta verso il vuoto (a sinistra)
            Q, c = [], list(l.coords)
            for a, b in zip(c, c[1:]):
                d = math.dist(a, b)
                nx, ny = -(b[1] - a[1]) / d, (b[0] - a[0]) / d
                for k in range(max(1, int(d / 2))):
                    x, y = a[0] + (b[0] - a[0]) * k / max(1, int(d / 2)), a[1] + (b[1] - a[1]) * k / max(1, int(d / 2))
                    s = next((s for s in np.arange(0, 20, 0.5) if not strade.contains(Point(x + nx * s, y + ny * s))), 0)
                    Q.append((x + nx * s, y + ny * s))
            l = LineString(Q + [c[-1]]).simplify(0.9)
        dentro = l.intersection(case)
        if not dentro.is_empty:                                # la casa sul bordo: la parete segue la sua sagoma
            Q = []
            for s in np.arange(0, l.length + 1, 1.0):
                p = l.interpolate(s)
                Q.append(p.coords[0] if not case.contains(p) else shapely.ops.nearest_points(case.boundary, p)[0].coords[0])
            l = LineString(Q).simplify(0.9)
        linee.append(l)
    out = []
    for q, linea in enumerate(linee):
        c, lati = np.array(linea.coords), []
        for i0, (a, b) in enumerate(zip(c, c[1:])):            # ogni lato: quote e larghezze ai due capi, su una retta
            altri = [m for h, m in enumerate(linee) if h != q] + [LineString(c[k:k + 2]) for k in range(len(c) - 1) if abs(k - i0) > 1]
            L = math.dist(a, b)
            t = (b - a) / L
            n = np.array([-t[1], t[0]])                        # verso il vuoto
            S = np.linspace(0, L, max(3, int(L / 3) + 1))[1:-1] if L > 6 else np.array([L / 2])
            X = a + t * S[:, None]
            at = lambda f, o: f(X[:, 0] + n[0] * o, X[:, 1] + n[1] * o)
            larghi, quote = [], []
            for v, piena in ((-1, CAVE_BORDO), (1, CAVE_FONDO)):
                W = np.full(len(S), float(piena))
                for k, x in enumerate(X):                      # un altro muro di fronte, vicino: un ripiano (o il setto fra due fosse)
                    raggio = LineString([x + n * v * 0.5, x + n * v * 26])
                    d = min((raggio.intersection(m).distance(Point(x)) for m in altri if raggio.intersects(m)), default=99)
                    W[k] = min(W[k], d / 2) if d / 2 < piena * 0.95 else W[k]
                mezzo = np.array([float(ctr(x[0] + n[0] * v * w, x[1] + n[1] * v * w)) for x, w in zip(X, W)])
                if v < 0:
                    z = np.where(W < piena, mezzo, np.nanmedian([at(ctr, -o) for o in (5, 8, 11)], axis=0))
                else:
                    z = np.where(W < piena, mezzo, np.fmin(at(ctr, 8), np.min([at(dtm_at, o) for o in (16, 19, 22)], axis=0)))
                z = np.where(np.isfinite(z), z, at(dtm_at, v * piena))
                if len(S) > 3:                                 # una retta robusta: le quote di un lato salgono o scendono, non ondeggiano
                    m = np.median([(z[j] - z[i]) / (S[j] - S[i]) for i in range(len(S)) for j in range(i + 1, len(S))])
                    r = np.median(z - m * S)
                    quote.append(tuple(np.clip((r, r + m * L), z.min(), z.max())))
                else:
                    quote.append((float(np.median(z)),) * 2)
                larghi.append(float(np.median(W)))
            lati.append((quote, larghi))
        P = []
        for k, (e, nn) in enumerate(c):
            q0 = [lati[k][0][v][0] for v in (0, 1)] if k < len(lati) else None
            q1 = [lati[k - 1][0][v][1] for v in (0, 1)] if k else None
            quota = q0 if q1 is None else q1 if q0 is None else [(u + w) / 2 for u, w in zip(q0, q1)]
            larg = lati[min(k, len(lati) - 1)][1]
            P.append([e, nn, quota[0] - ALT0, min(quota) - ALT0, *larg])
        P = np.array(P)
        salto = P[:, 2] - P[:, 3]
        print(f'  parete di cava dalla CTR: {linea.length:.0f} m, {len(c)} spigoli, bordo da {P[:, 2].min():.0f} a {P[:, 2].max():.0f} m, fondo da {P[:, 3].min():.0f} a {P[:, 3].max():.0f}, salto mediano {np.median(salto):.0f} (massimo {salto.max():.0f})')
        out.append([round(float(v), 1) for p in P for v in p])
    return out


def suolo_cave(cover, dtm_at):
    """Il fondo nudo delle cave: dove il DTM sta più di CAVE_SOTTO m sotto lo zero e la CTR non classifica il suolo (né incolto né uliveto)."""
    from ctr_puglia import ctr_layer
    s = COVER_STEP
    E, N = np.arange(BOUND[0] + s / 2, BOUND[1], s, dtype=float), np.arange(BOUND[2] + s / 2, BOUND[3], s, dtype=float)
    zona = raster([box(a, c, b, d) for a, b, c, d in CAVE_ZONE if (a, c) != (-335, -365)], E, N) & (cover == COVER['campagna'])
    nota = raster([g for descr in CAMPI_TIPI for r in ctr_layer(fogli_puglia.zip_ctr(), 'pol', descr) if len(r) > 3
                   for p in [Polygon(r).buffer(0)] for g in getattr(p, 'geoms', [p]) if g.geom_type == 'Polygon' and not g.is_empty], E, N)
    j, i = np.nonzero(zona & ~nota)
    sotto = dtm_at(E[i], N[j]) < ALT0 - CAVE_SOTTO
    cover[j[sotto], i[sotto]] = COVER['cava']
    cover[raster([Polygon(CAVE_NUDO)], E, N) & (cover == COVER['campagna'])] = COVER['cava']
    print(f'  fondo delle cave: {sotto.sum() * s * s / 1e4:.1f} ha')


def fill_masked(grid, active):
    """
    Fuori dalle zolle i valori non servono: ognuno copia il vicino a sinistra (o la riga sopra),
    così le differenze e le serie di GEO diventano zeri e il blocco compresso quasi non cresce.
    """
    for j in range(grid.shape[0]):
        idx = np.flatnonzero(active[j])
        if not len(idx):
            grid[j] = grid[j - 1] if j else grid[j]
            continue
        grid[j, :idx[0]] = grid[j, idx[0]]
        for i in range(idx[0] + 1, grid.shape[1]):
            if not active[j, i]:
                grid[j, i] = grid[j, i - 1]


def raster(polys, E, N):
    """Maschera dei punti della griglia (E, N) dentro i poligoni."""
    m = np.zeros((len(N), len(E)), bool)
    for p in polys:
        x0, y0, x1, y1 = p.bounds
        i0, i1 = np.searchsorted(E, x0), np.searchsorted(E, x1)
        j0, j1 = np.searchsorted(N, y0), np.searchsorted(N, y1)
        if i1 > i0 and j1 > j0:
            xx, yy = np.meshgrid(E[i0:i1], N[j0:j1])
            m[j0:j1, i0:i1] |= shapely.contains_xy(p, xx, yy)
    return m


def vigna_botromagno(segments):
    """Blocco N5: il poligono della vigna di Botromagno (VIGNA meno le carreggiate di VIGNA_BORDI)."""
    lines = []
    for sg in segments:
        if sg.get('subtype') != 'road':
            continue
        ids = {w for w, _, _ in osm_ways(sg)}
        m = VIGNA_BORDI.get((sg.get('names') or {}).get('primary')) or max((VIGNA_BORDI.get(w, 0) for w in ids), default=0)
        if m:
            lines.append(LineString([to_local(*p) for p in sg['geom']['coordinates']]).buffer(m))
    poly = Polygon(VIGNA).difference(shapely.union_all(lines))
    poly = max(getattr(poly, 'geoms', [poly]), key=lambda g: g.area).simplify(0.5)
    print(f'  vigna di Botromagno: {poly.area:.0f} m²')
    return poly


def uliveti(segments):
    """Blocco N5b: i poligoni degli uliveti a filari (ULIVETI meno le carreggiate, dentro la zolla): [(n, poligono, angolo)]."""
    roads = [LineString([to_local(*p) for p in sg['geom']['coordinates']]).buffer(ULIVETI_BORDO) for sg in segments
             if sg.get('subtype') == 'road' and sg.get('class') not in ('footway', 'path', 'steps', 'pedestrian')]
    roads = shapely.union_all([r for r in roads if r.intersects(box(*BOUND[::2], *BOUND[1::2]))])
    zone = CITY_ZONE.buffer(-3)
    out = []
    for k, ring, ang, _ in ULIVETI:
        poly = Polygon(ring).difference(roads).intersection(zone)
        poly = max(getattr(poly, 'geoms', [poly]), key=lambda g: g.area).simplify(0.5)
        out.append((k, poly, ang))
    print('  uliveti a filari: ' + ', '.join(f'n. {k} {p.area:.0f} m²' for k, p, _ in out))
    return out


# Perimetro nord: nella zolla nord-ovest OSM non ha quasi uso del suolo; i campi vengono dalla CTR 1:5000 (volo 2006). Gli incolti restano
# campagna; dei vigneti c'è solo la terra (i filari veri sono quelli della vigna di Botromagno, rilevata dal satellite).
CTR_SUOLO = {'area Seminativi': 'campo', 'area Uliveti': 'uliveto', 'area Vigneti': 'vigna', 'area Frutteti': 'uliveto'}


CAMPI_BOX = (-1800, -100, 733, 1980)  # m: dove i campi sono quelli della CTR, coi confini veri (733: bordo sud del foglio)
CAMPI_SUD = (-600, 180, -804, -330)   # m: la seconda zona, a sud: cimitero, Tufara e Parco di Bruno
CAMPI_CAVE = (-360, 300, -1380, -1080)  # m: coda 04, attorno a Contrada Cozzarolo: solo il colore del suolo e gli alberi (i confini netti di Campi a sud di −1000 sono del bosco)
CAMPI_TIPI = {'area incolto': 1, 'area Seminativi': 2, 'area Uliveti': 3, 'area Vigneti': 4, 'area Frutteti': 7}     # 0: vuoto dentro un altro poligono; 5 e 6: il cimitero
CAMPI_Q = 0.5                         # m: passo delle coordinate in GEO.campi
CANYON_NORD = (-1330, -240, 800, 1735)     # m: dove il suolo non classificato lungo il torrente è gerbido e roccia
ROCCIA_CTR = 14                       # m dalle linee «roccia affiorante» della CTR


def campi_ctr(zona, sopra=()):
    """
    Campi, uliveti, vigneti e incolti della CTR 1:5.000 (volo 2006) nel rettangolo `zona`, coi loro confini: [tipo, verso dei solchi
    in gradi, anello], dal più grande al più piccolo (chi sta dentro un altro viene dopo). Il verso è quello del lato lungo.
    `sopra`: altri [tipo, anello] da mettere per ultimi.
    """
    from ctr_puglia import ctr_layer
    out, riquadro, zona = [], zona, box(zona[0], zona[2], zona[1], zona[3])
    for descr, tipo in CAMPI_TIPI.items():
        for r in ctr_layer(fogli_puglia.zip_ctr(), 'pol', descr):
            if len(r) < 4:
                continue
            buco = shapely.is_ccw(shapely.linearrings(r))            # negli shapefile gli anelli antiorari sono i buchi
            p = Polygon(r).buffer(0)
            for g in getattr(p, 'geoms', [p]):
                if g.geom_type != 'Polygon' or not g.intersects(zona):
                    continue
                for h in getattr(x := g.intersection(zona.buffer(40, join_style='mitre')), 'geoms', [x]):
                    h = h.simplify(0.7) if h.geom_type == 'Polygon' else None
                    if h is None or h.area < 250 or h.buffer(-2.5).is_empty:      # ritagli e strisce lungo le vie
                        continue
                    c = list(h.minimum_rotated_rectangle.exterior.coords)
                    a, b = max(zip(c, c[1:]), key=lambda s: math.dist(*s))
                    out.append((0 if buco else tipo, round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))) % 180, h))
    out.sort(key=lambda c: -c[2].area)
    out += [(tipo, 0, p) for tipo, p in sopra]
    print(f'  campi dalla CTR: {len(out)} poligoni, {sum(len(c[2].exterior.coords) for c in out)} vertici')
    return riquadro, out


# Il cimitero comunale (branch canyon-sud-cimitero, 14/12/2026) dalla CTR 454143 (volo 2006): cappelle, aiuole, alberi, muri di cinta e
# fontana. La CTR dà l'ingombro delle file, non le singole cappelle né le altezze: 4 m e la divisione in cappelle sono INDICATIVE.
CIMITERO = (-252, 180, -804, -546)
CIMITERO_ALTE = 4.0
CINTA = ('muro in calce', 'muro sostegno', 'strada asf. con muro', 'strada non asf. rapp. muro')       # le linee di muro della CTR
CINTA_OVEST = [(-203, -611), (-217, -668), (-232, -729), (-179, -788), (-155, -787)]          # dove il muro sta lontano dalle cappelle


def cimitero_ctr(city, edges):
    """
    Le cappelle della CTR al posto degli edifici OSM del cimitero: ogni edificio OSM prende la sagoma che copre di più (resta al suo posto
    nell'elenco, che fa da seme alle altre case), le cappelle in più vanno in fondo. Mai sulla carreggiata. Restituisce (GEO.cimitero, suoli).
    """
    from ctr_puglia import ctr_layer, ctr_punti
    zona, zips = box(CIMITERO[0], CIMITERO[2], CIMITERO[1], CIMITERO[3]), fogli_puglia.zip_ctr()
    strati = lambda d: [p for r in ctr_layer(zips, 'pol', d) if len(r) > 3 for p in [Polygon(r).buffer(0)] if p.geom_type == 'Polygon' and p.within(zona)]
    cappelle, aiuole = strati('cappella cimitero'), strati('area giardino non qualificato')
    vie = shapely.union_all([g for e in edges if LineString(e['poly']).intersects(zona) for g in [LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + FACADE_GAP, quad_segs=6)] if g.intersects(zona)])
    resto = [c.difference(vie) for c in cappelle]
    cappelle = [max(getattr(c, 'geoms', [c]), key=lambda g: g.area).simplify(0.15) for c in resto if c.area > 2]
    chiudi = lambda g, d: g.buffer(d, join_style='mitre').buffer(-d, join_style='mitre')
    corpo = chiudi(shapely.union_all(cappelle + aiuole), 12)
    linee = [l for d in CINTA for l in opere.linee_ctr(zips, d)]
    fuori = shapely.union_all([corpo.boundary.buffer(5), LineString(CINTA_OVEST).buffer(3)])
    dentro = corpo.buffer(-5).difference(shapely.union_all(aiuole).buffer(6))
    dove = shapely.union_all([fuori, dentro]).difference(shapely.union_all(cappelle).buffer(0.4)).difference(vie)
    muri = []
    for l in linee:
        m = shapely.force_2d(l).intersection(dove)
        muri += [g.simplify(0.3) for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 2]
    recinto = chiudi(shapely.union_all([corpo, *[m.buffer(0.2) for m in muri if m.distance(corpo.boundary) < 60]]), 20)
    recinto = max(getattr(recinto, 'geoms', [recinto]), key=lambda g: g.area).difference(vie)
    recinto = max(getattr(recinto, 'geoms', [recinto]), key=lambda g: g.area).simplify(0.5)
    # la cinta continua: la CTR spezza il muro in tratti; qui corre lungo tutto il confine del recinto (35 cm dentro, mai sulla carreggiata) e si
    # ferma solo dove c'è la schiena di una cappella. Dei tratti della carta restano quelli interni, lontani dal confine.
    veri = sum(m.length for m in muri)
    orlo = recinto.buffer(-0.35, join_style='mitre').exterior
    cinta = orlo.difference(shapely.union_all(cappelle).buffer(0.3))
    cinta = shapely.line_merge(cinta) if cinta.geom_type == 'MultiLineString' else cinta
    interni = [m.difference(recinto.exterior.buffer(4)) for m in muri]
    muri = [g.simplify(0.15) for m in [cinta, *interni] for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 0.6]
    print(f'  cimitero: cinta {cinta.length:.0f} m di muro su {orlo.length:.0f} m di recinto, il resto schiene di cappelle (nella CTR {veri:.0f} m)')
    vecchi = [b for b in city if b['poly'].centroid.within(recinto)]
    coppie = sorted(((b['poly'].intersection(c).area, i, k) for i, b in enumerate(vecchi) for k, c in enumerate(cappelle)), reverse=True)
    preso, usata = {}, set()
    for _, i, k in coppie:
        if i not in preso and k not in usata:
            preso[i] = k
            usata.add(k)
    assert len(preso) == len(vecchi), 'più edifici OSM che cappelle CTR'
    for i, b in enumerate(vecchi):
        b.update(poly=cappelle[preso[i]], kind=CITY_KIND['cappella'], height=CIMITERO_ALTE, name=None)
    city += [{'poly': c, 'kind': CITY_KIND['cappella'], 'cls': 'cappella', 'name': None, 'height': CIMITERO_ALTE, 'level': 0} for k, c in enumerate(cappelle) if k not in usata]
    alberi = [p[:2] for p in ctr_punti(zips, 'albero isolato') if recinto.contains(Point(p[:2]))]
    fontana = strati('fontana rappresentabile')
    print(f'  cimitero dalla CTR: {len(cappelle)} cappelle ({len(vecchi)} al posto di edifici OSM), {len(aiuole)} aiuole, {len(alberi)} alberi, '
          f'muro di cinta {sum(m.length for m in muri):.0f} m, recinto {recinto.area / 1e4:.1f} ha')
    geo = {'recinto': flat(recinto.exterior.coords[:-1]), 'muri': [flat(m.coords) for m in muri], 'alberi': flat(alberi),
           'aiuole': [flat(a.simplify(0.3).exterior.coords[:-1]) for a in aiuole], 'fontana': flat(fontana[0].exterior.coords[:-1]) if fontana else []}
    return geo, [(5, recinto), *[(6, a.simplify(0.3)) for a in aiuole]]


# La Tufara e la gola a sud del centro (branch canyon-sud-cimitero, 14/12/2026) dalla CTR 454143 (volo 2006): edifici diroccati, linee
# «roccia affiorante» e alberi isolati. I muri dei ruderi sono alti quanto le gronde della CTR; com'erano le facciate non si sa.
TUFARA = (-310, 40, -800, -330)
ROCCIA_SUD = 7                        # m dalle linee «roccia affiorante»
RUDERE_ALTO = 3.0                     # m: i ruderi senza punti di gronda (INDICATIVO)


def gradoni_ctr(zips, zona, dtm_at):
    """Le linee «roccia affiorante» della CTR nella zona: [est, nord, salto del DTM…], un punto ogni 6 m."""
    gradoni = []
    for l in opere.linee_ctr(zips, 'linea roccia'):
        l = shapely.force_2d(l).intersection(zona)
        for g in getattr(l, 'geoms', [l]):
            if g.geom_type != 'LineString' or g.length < 8:
                continue
            m = max(1, round(g.length / 6))
            P = np.array([g.interpolate(k / m, normalized=True).coords[0] for k in range(m + 1)])
            T = np.gradient(P, axis=0)
            T /= np.hypot(*T.T)[:, None]
            V = np.column_stack([-T[:, 1], T[:, 0]])
            z = [dtm_at(*(P + V * d).T) for d in (-2.5, 2.5)]
            gradoni.append([round(float(v), 1) for q in zip(P[:, 0], P[:, 1], np.clip(np.nan_to_num(np.abs(z[1] - z[0])), 0.6, 3.0)) for v in q])
    return gradoni


def tufara_ctr(city, dtm_at, recinto):
    """I ruderi della CTR al posto delle case generiche (tipo 15), e GEO.tufara: gradoni [est, nord, salto…] e alberi isolati [est, nord…]."""
    from ctr_puglia import ctr_layer, ctr_points, ctr_punti
    zips, zona = fogli_puglia.zip_ctr(), box(TUFARA[0], TUFARA[2], TUFARA[1], TUFARA[3])
    rotti = shapely.union_all([p for r in ctr_layer(zips, 'pol', 'edificio diroccato') if len(r) > 3 for p in [Polygon(r).buffer(0)] if p.within(zona)])
    gronda, piede = ctr_points(zips)
    alti = []
    for b in city:
        if not b['poly'].intersects(rotti) or b['poly'].intersection(rotti).area < 0.6 * b['poly'].area:
            continue
        a, z = [p[2] for p in gronda if b['poly'].buffer(0.5).contains(Point(p[:2]))], [p[2] for p in piede if b['poly'].buffer(1.5).contains(Point(p[:2]))]
        h = float(np.median(a)) - float(np.median(z)) if a and z else 0
        b.update(kind=CITY_KIND['diroccato'], name=None, height=round(h, 1) if 1.5 <= h <= 9 else RUDERE_ALTO)
        alti.append(b['height'])
    gradoni = gradoni_ctr(zips, zona, dtm_at)
    alberi = [p[:2] for p in ctr_punti(zips, 'albero isolato') if zona.contains(Point(p[:2])) and not recinto.buffer(2).contains(Point(p[:2]))]
    print(f'  Tufara: {len(alti)} ruderi (muri {alti} m), {len(gradoni)} gradoni, salto mediano '
          f'{np.median([v for g in gradoni for v in g[2::3]]):.1f} m, {len(alberi)} alberi isolati')
    return {'gradoni': gradoni, 'alberi': flat(alberi)}


# Dal Ponte Acquedotto allo Stadio (branch canyon-nord-ponte, 14/12/2026), CTR 454132 e 454131: contorno dei boschi, alberi isolati (quasi
# tutti nella Pineta di Parco Robinson) e linee «roccia affiorante». Passo e specie degli alberi stanno in src/canyon-nord.js (INDICATIVI).
CANYON_PONTE = (-345, 225, 285, 790)


# Muri e sentiero attorno al Ponte Acquedotto (15/12/2026), a nord fino al Belvedere e a sud sui terrazzi: fuori dalle case e dalle vie.
PONTE_TERRAZZI = [(-30, 215), (14, 215), (19, 262), (20, 285), (19.4, 293.8), (22, 293), (26, 296.5), (35, 299.5), (44, 305), (76, 325.5), (84, 331), (82, 335), (52, 335), (-30, 335)]
PONTE_MURI = {'muro a secco': 0, 'muro sostegno': 1, 'muro in calce': 2}
# mezzeria del «vialetto pedonale» (la CTR ne dà i due bordi, 1–1,6 m); fra i due tronchi la carta lascia 4 m, qui uniti
PONTE_SENTIERO = [(4.5, 250), (5.2, 260), (3.3, 269.9), (-2.2, 276.2), (-9, 283), (-12.2, 287.6), (-12.3, 291.2), (-10.4, 296.2), (-7.2, 299), (-6.2, 302.5), (-4, 305.2), (3.5, 304.6), (6.6, 310.6), (14.6, 312.4), (16.6, 311.3),
                  (18.7, 308.4), (25.6, 309.6), (28, 310.6), (35.4, 316), (39.5, 313), (33, 305.5)]


def muri_ponte(edges):
    """[tipo (0 a secco, 1 sostegno, 2 calce), [est, nord…]] dalla CTR, tolti i tratti a meno di 0,7 m dalla carreggiata."""
    zips, zona = fogli_puglia.zip_ctr(), Polygon(PONTE_TERRAZZI)
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.7, quad_segs=6) for e in edges if LineString(e['poly']).intersects(zona)]
                            + [LineString([(27, 287.5), (-71, 306)]).buffer(5)])           # le spalle del ponte le ha già World.buildBridge
    out = []
    for descr, tipo in PONTE_MURI.items():
        L = [g for l in opere.linee_ctr(zips, descr) for m in [shapely.force_2d(l).intersection(zona).difference(vie)] for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 0.1]
        u = shapely.line_merge(shapely.union_all(L))
        out += [[tipo, flat(g.simplify(0.3).coords)] for g in getattr(u, 'geoms', [u]) if g.length > 3]
    print(f'  muri attorno al ponte: {len(out)} tratti, {sum(LineString(list(zip(p[::2], p[1::2]))).length for _, p in out):.0f} m')
    return out


# Sponda ovest (Foto 2 del 15/12/2026): muri di sostegno e in calce della CTR attorno alla rampa, al pianoro e al ciglio sopra Sant'Arcangelo.
# Il muro fra i due bracci della rampa lo costruisce SpondaOvest.build; quello lungo il prato (RAMPA_PRATO) sta sul confine «area incolto»
# della CTR, dove la foto mostra il muro continuo (INDICATIVO).
RAMPA_OVEST = box(-125, 190, -62, 352)
RAMPA_DIVISORIO = [(-84.5, 306.7), (-87.8, 329.2), (-90.3, 340.9)]
RAMPA_PRATO = [(-125, 260.7), (-140, 254), (-158, 246.5), (-176, 239.5), (-197, 233.5), (-213, 230.2), (-247, 226.2)]


# Coda 08: i muretti a secco della campagna a nord-ovest (zolla «nord-ovest»), dalle linee «muro a secco», «muro sostegno» e «muro in
# calce» della CTR (volo 2006: indicativi, lo stato di oggi non è verificato).
MURETTI_NO = box(-1800, 780, -840, 1980)


def muretti_nordovest(edges, buildings):
    """[[est, nord…]] tolti i tratti nelle case e a meno di 0,7 m dalla carreggiata (anche delle vie decorative)."""
    zips = fogli_puglia.zip_ctr()
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.7, quad_segs=4)
                             for e in edges if LineString(e['poly']).intersects(MURETTI_NO.buffer(20))])
    case = shapely.union_all([b['poly'].buffer(0.4, join_style='mitre') for b in buildings if b['poly'].intersects(MURETTI_NO.buffer(5))])
    via = shapely.union_all([vie, case])
    L = [g for d in PONTE_MURI for l in opere.linee_ctr(zips, d) for m in [shapely.force_2d(l).intersection(MURETTI_NO).difference(via)]
         for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 0.1]
    u = shapely.line_merge(shapely.union_all(L))
    out = [flat(g.simplify(0.5).coords) for g in getattr(u, 'geoms', [u]) if g.length > 4]
    print(f'  muretti a secco a nord-ovest: {len(out)} tratti, {sum(LineString(list(zip(p[::2], p[1::2]))).length for p in out):.0f} m')
    return out


# Coda 04: i bordi di Contrada Cozzarolo e Via Alessandro Manzoni sotto le cave, da Street View (ottobre 2025), un panorama ogni 60–130 m
# nelle due direzioni. Tipi: 1 muro a secco di tufo, 2 muretto di cemento con la rete su pali rossi, 3 guardrail, 4 sterpaglia alta sulla
# scarpata, 6 filare di alberi giovani con i paletti. Ogni tratto: (tipo, via, da, a, un punto dalla parte giusta). Estremi e altezze INDICATIVI.
STRADE_BORDI = [
    (1, 682777056, (-262, -953), (20, -1162), (0, -1000)),      # panorami a (−317,−944) senza muro, (−230,−975), (−202,−1019), (−145,−1110), (10,−1148)
    (2, 682777056, (20, -1162), (119, -1210), (60, -1100)),     # (38,−1170), (75,−1183), (101,−1186)
    (4, 682777056, (-245, -975), (20, -1160), (-300, -1250)),    # (−230,−975), (−202,−1019), (−145,−1110), (−40,−1114), (10,−1148)
    (6, 682777056, (30, -1168), (110, -1210), (0, -1300)),      # (38,−1170), (75,−1183)
    (2, 307087142, (121, -1210), (182, -1062), (0, -1100)),     # (157,−1109) e (130,−1180), il lato ovest
    (3, 307087142, (130, -1185), (188, -1058), (350, -1100)),   # idem, il lato est
]
STRADE_TORRETTA = ((-199, -1018), 4.6, 4.2, 6.4)          # la torretta di tufo accanto al cancello su Cozzarolo (SV a (−202,−1019)): posto e misure INDICATIVI


def bordi_cave(edges, deco, buildings):
    """[[tipo, est, nord…]] di STRADE_BORDI, fuori dalle carreggiate e dalle case; in coda la torretta [5, est, nord, gradi]."""
    tutte = edges + deco
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.45, quad_segs=4)
                             for e in tutte if LineString(e['poly']).intersects(box(-420, -1400, 320, -820))])
    case = shapely.union_all([b['poly'].buffer(0.4, join_style='mitre') for b in buildings if b['poly'].intersects(box(-420, -1400, 320, -820))])
    out = []
    for tipo, way, da, a, verso in STRADE_BORDI:
        parti = [e for e in tutte if way in e.get('osm', ())]
        linea = shapely.line_merge(shapely.union_all([LineString(centripetal_curve(e['poly'])) for e in parti]))
        linea = max(getattr(linea, 'geoms', [linea]), key=lambda l: -l.distance(Point(da)) - l.distance(Point(a)))
        s0, s1 = sorted((linea.project(Point(da)), linea.project(Point(a))))
        tratto = shapely.ops.substring(linea, s0, s1)
        d = parti[0]['width'] / 2 + {1: 0.8, 2: 0.8, 3: 0.7, 4: 2.6, 6: 2.4}[tipo]
        lati = [tratto.offset_curve(k * d, join_style='round') for k in (1, -1)]
        scelto = min(lati, key=lambda l: l.distance(Point(verso))).difference(shapely.union_all([vie, case]))
        out += [[tipo] + flat(g.simplify(0.4).coords) for g in getattr(scelto, 'geoms', [scelto]) if g.geom_type == 'LineString' and g.length > 3]
    (e, n), *_ = STRADE_TORRETTA
    cozz = shapely.union_all([LineString(x['poly']) for x in tutte if 682777056 in x.get('osm', ())])
    q = shapely.ops.nearest_points(cozz, Point(e, n))[0]
    ux, uy = (e - q.x) / max(1e-6, q.distance(Point(e, n))), (n - q.y) / max(1e-6, q.distance(Point(e, n)))
    out.append([5, round(q.x + ux * 7.5, 1), round(q.y + uy * 7.5, 1), round(math.degrees(math.atan2(uy, ux)))])
    print(f'  bordi delle vie sotto le cave: {len(out) - 1} tratti, {sum(LineString(list(zip(p[1::2], p[2::2]))).length for p in out[:-1]):.0f} m')
    return out


def muri_ovest(edges):
    """Come muri_ponte, per la sponda ovest."""
    zips = fogli_puglia.zip_ctr()
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.6, quad_segs=6) for e in edges if LineString(e['poly']).intersects(RAMPA_OVEST.buffer(130))]
                            + [LineString(RAMPA_DIVISORIO).buffer(1.5), LineString([(27, 287.5), (-71, 306)]).buffer(5)])
    out = []
    for descr, tipo in (('muro sostegno', 1), ('muro in calce', 2)):
        L = [g for l in opere.linee_ctr(zips, descr) for m in [shapely.force_2d(l).intersection(RAMPA_OVEST).difference(vie)] for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 0.1]
        if tipo == 2:
            m = LineString(RAMPA_PRATO).difference(vie)
            L += list(getattr(m, 'geoms', [m]))
        u = shapely.line_merge(shapely.union_all(L))
        out += [[tipo, flat(g.simplify(0.3).coords)] for g in getattr(u, 'geoms', [u]) if g.length > 2.5]
    # i sentieri sul margine del pianoro: le «strada non asf.» della CTR lontane dalle vie del diorama
    lontane = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 2.5) for e in edges if LineString(e['poly']).intersects(RAMPA_OVEST.buffer(130))])
    S = [g for l in opere.linee_ctr(zips, 'strada non asf') for m in [shapely.force_2d(l).intersection(RAMPA_OVEST.buffer(60)).difference(lontane)] for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString']
    u = shapely.line_merge(shapely.union_all(S)) if S else None
    sentieri = [flat(g.simplify(0.3).coords) for g in (getattr(u, 'geoms', [u]) if u else []) if g.length > 8]
    print(f'  sentieri della sponda ovest: {len(sentieri)} tratti, {sum(LineString(list(zip(p[::2], p[1::2]))).length for p in sentieri):.0f} m')
    print(f'  muri della sponda ovest: {len(out)} tratti, {sum(LineString(list(zip(p[::2], p[1::2]))).length for _, p in out):.0f} m')
    return out, sentieri


# Parco Robinson (Foto 3 del 15/12/2026): le «aiuola» della CTR diventano siepi basse, i «muro in calce» e «muro sostegno» le terrazze;
# la piazzetta semicircolare è il «marciapiede» della CTR attorno a (135, 566). Lì e fra le aiuole niente alberi (`libero`).
PARCO = box(25, 495, 245, 620)
PIAZZETTA = [(135.5, 553.0), (130.4, 554.3), (127.6, 555.2), (125.2, 556.9), (123.1, 559.0), (121.7, 561.5), (120.9, 564.3), (120.8, 567.3), (121.5, 570.5), (123.0, 573.4),
             (125.3, 575.8), (128.1, 577.5), (131.3, 578.4), (137, 578.4), (139, 571), (138, 560)]
# la conca sotto le case di Via Menini e del Belvedere: «area incolto» della CTR, alberi e macchia indicativi (Foto 3)
CONCA = [(82, 470), (95, 482), (128, 486), (160, 482), (178, 470), (176, 440), (168, 410), (160, 390), (140, 378), (110, 380), (90, 395), (80, 425)]


def parco_robinson(edges):
    zips = fogli_puglia.zip_ctr()
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.6, quad_segs=6) for e in edges if LineString(e['poly']).intersects(PARCO)])
    def linee(descr, zona=PARCO, minimo=2):
        L = [g for l in opere.linee_ctr(zips, descr) for m in [shapely.force_2d(l).intersection(zona).difference(vie)] for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 0.1]
        u = shapely.line_merge(shapely.union_all(L)) if L else None
        return [g for g in (getattr(u, 'geoms', [u]) if u else []) if g.length > minimo]
    siepi, muri = linee('aiuola'), linee('muro in calce', box(30, 505, 180, 610)) + linee('muro sostegno', box(30, 505, 180, 610))
    libero = shapely.union_all([g.buffer(3.5) for g in siepi] + [Polygon(PIAZZETTA).buffer(2)]).buffer(1.5).buffer(-1.5)
    libero = [p for p in getattr(libero, 'geoms', [libero]) if p.area > 30]
    print(f'  Parco Robinson dalla CTR: {sum(g.length for g in siepi):.0f} m di siepi, {sum(g.length for g in muri):.0f} m di muri, {sum(p.area for p in libero):.0f} m² senza alberi')
    return {'siepi': [flat(g.simplify(0.3).coords) for g in siepi], 'muri': [flat(g.simplify(0.3).coords) for g in muri],
            'libero': [flat(p.exterior.simplify(0.5).coords) for p in libero], 'piazzetta': flat(PIAZZETTA), 'conca': flat(CONCA)}


def canyon_nord_ctr(dtm_at, edges):
    """GEO.canyon_nord: {conifere, latifoglie: [contorni], alberi: [est, nord…], gradoni}."""
    from ctr_puglia import ctr_layer, ctr_punti
    zips, zona = fogli_puglia.zip_ctr(), box(CANYON_PONTE[0], CANYON_PONTE[2], CANYON_PONTE[1], CANYON_PONTE[3])
    def boschi(descr):
        u = shapely.union_all([Polygon(r).buffer(0.4) for r in ctr_layer(zips, 'pol', descr) if len(r) > 3]).intersection(zona).buffer(-0.4)
        return [g for g in getattr(u, 'geoms', [u]) if g.area > 150]
    conifere, latifoglie = boschi('bosco di conifere'), boschi('bosco di latifoglie')
    alberi = [p[:2] for p in ctr_punti(zips, 'albero isolato') if zona.contains(Point(p[:2]))]
    gradoni = gradoni_ctr(zips, zona, dtm_at)
    print(f'  dal ponte allo stadio: conifere {sum(g.area for g in conifere) / 1e4:.1f} ha, latifoglie {sum(g.area for g in latifoglie) / 1e4:.1f} ha, {len(alberi)} alberi isolati, {len(gradoni)} gradoni di roccia')
    anelli = lambda L: [[flat(c.simplify(0.8).coords[:-1]) for c in (g.exterior, *g.interiors) if c.length > 20] for g in L]
    return {'conifere': anelli(conifere), 'latifoglie': anelli(latifoglie), 'alberi': flat(alberi), 'gradoni': gradoni, 'muri': muri_ponte(edges), **dict(zip(('muri_ovest', 'sentieri_ovest'), muri_ovest(edges))), 'sentiero': flat(PONTE_SENTIERO), 'parco': parco_robinson(edges)}


# Pineta Vecchia, Parco Grottesolagne e i boschi della lama (stadio-ponti-grottesolagne, 15/12/2026): contorni «bosco di conifere» della CTR
# e la «rete metallica» attorno al campo in terra. A sud di n 790 ci pensa canyon_nord_ctr.
PINETE = (-420, 1160, 790, 1520)
VILLA_MARGHERITA = (670, 925, 868, 1135)     # est, nord, est, nord: dove si prende il «muro in calce» della CTR (810 m)
# mezzeria dei «vialetti pedonali» (la CTR ne dà i due bordi, circa 2 m)
VIALETTI_VILLA = [[(708, 970.5), (773, 944)], [(747, 1037.5), (761.5, 1012)], [(791, 1010.5), (773, 1025), (754, 1001.5)]]
RETE_CAMPO = [(544.2, 1166.8), (572.7, 1284.3), (648.4, 1266.4), (619.8, 1148.8)]


def pinete_ctr(edges):
    """GEO.pinete: {boschi: [[contorno, buchi…]], rete, muri, vialetti}; muri e vialetti di Villa Margherita."""
    from ctr_puglia import ctr_layer
    zona, villa = box(PINETE[0], PINETE[2], PINETE[1], PINETE[3]), box(*VILLA_MARGHERITA)
    u = shapely.union_all([Polygon(r).buffer(0.4) for r in ctr_layer(fogli_puglia.zip_ctr(), 'pol', 'bosco di conifere') if len(r) > 3]).intersection(zona).buffer(-0.4)
    boschi = [g for g in getattr(u, 'geoms', [u]) if g.area > 150]
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.7, quad_segs=6) for e in edges if LineString(e['poly']).intersects(villa)])
    u = shapely.line_merge(shapely.union_all([shapely.force_2d(l) for l in opere.linee_ctr(fogli_puglia.zip_ctr(), 'muro in calce') if l.intersects(villa)]).intersection(villa).difference(vie))
    muri = [g.simplify(0.3) for g in getattr(u, 'geoms', [u]) if g.geom_type == 'LineString' and g.length > 3]
    print(f'  pinete a nord dello stadio: {len(boschi)} boschi, {sum(g.area for g in boschi) / 1e4:.1f} ha; muro di Villa Margherita {sum(g.length for g in muri):.0f} m')
    return {'boschi': [[flat(c.simplify(0.8).coords[:-1]) for c in (g.exterior, *g.interiors) if c.length > 20] for g in boschi], 'rete': flat(RETE_CAMPO),
            'muri': [flat(g.coords) for g in muri], 'vialetti': [flat(v) for v in VIALETTI_VILLA]}


# Il Parco di Bruno: i vertici sono quelli delle linee «muro in calce» e «muro a secco» della CTR 454143, uniti dove la carta li spezza
# (le viste di Earth del committente mostrano il muro continuo). L'ingresso ad arco è la «tettoia» con la croce accanto al ponte, gronda
# 306,3 m. Il contorno del bosco viene a occhio dalle stesse viste (INDICATIVO): la CTR è del 2006 e lì dà ancora uliveti.
PARCO_MURI = [[(-277.8, -298.7), (-303.7, -309.1), (-356.5, -329.8), (-460, -356.5), (-469.3, -358.8), (-482.6, -400.6), (-497.1, -445.7), (-503.3, -465), (-507.2, -477.1),
               (-512.6, -494.1), (-520.6, -519), (-522.9, -526.6), (-522.8, -530.6), (-521.8, -534.5), (-509, -545.2), (-498.3, -554.3), (-341.8, -687.8), (-333.2, -695), (-329.5, -697.9), (-328.2, -697.9)],
              [(-322.2, -702.6), (-321.7, -704.8), (-316.9, -708.8)]]
PARCO_ARCO = [(-328, -697.7), (-322.4, -702.4)]          # spostato di 2 m verso il vialetto, che in OSM passa un po' più a ovest
PARCO_VIALETTO = 3.2                  # m: largo fra i due bordi nella CTR
PARCO_ARCO_ALTO = 4.3
PARCO_CIGLIO = [(-203.4, -363), (-212, -369), (-218, -375.5), (-226, -386.5), (-238, -411), (-244, -422), (-247, -437), (-248.5, -452), (-253, -471), (-260.5, -491), (-263, -500.5), (-268.5, -505), (-271, -519),
                (-276.5, -537), (-278.5, -537), (-282, -549), (-290.5, -557), (-291, -562), (-290, -572), (-293, -589), (-298, -600), (-296.5, -659), (-300, -664), (-299.5, -671), (-304, -680), (-306, -681), (-313.8, -704.9)]
PARCO_BOSCO = [(-467, -365), (-482, -408), (-497, -453), (-470, -485), (-458, -520), (-462, -552), (-430, -573), (-400, -594), (-368, -603), (-352, -583), (-331, -571), (-327, -520), (-320, -470), (-317, -428), (-303, -398),
               (-318, -372), (-327, -331), (-356, -335), (-410, -349)]


def parco_ctr(edges, deco):
    """GEO.parco: muri lungo le vie, muretto sul ciglio della gola, ingresso [est, nord, est, nord, altezza] e contorno del bosco. Mai sulla carreggiata."""
    zona = box(-560, -740, -190, -280)
    for d in deco:
        if LineString(d['poly']).intersects(LineString(PARCO_ARCO)):
            d['width'] = PARCO_VIALETTO
    vie = shapely.union_all([LineString(centripetal_curve(e['poly'])).buffer(e['width'] / 2 + 0.6, quad_segs=6) for e in edges if LineString(e['poly']).intersects(zona)])
    def libere(linee):
        out = [LineString(l).difference(vie) for l in linee]
        return [g for m in out for g in getattr(m, 'geoms', [m]) if g.geom_type == 'LineString' and g.length > 1]
    muri, ciglio = libere(PARCO_MURI), libere([PARCO_CIGLIO])
    tolti = sum(LineString(l).length for l in PARCO_MURI) - sum(m.length for m in muri)
    print(f'  Parco di Bruno: muro {sum(m.length for m in muri):.0f} m in {len(muri)} tratti (tolti {tolti:.0f} m sulle vie), muretto sul ciglio {sum(m.length for m in ciglio):.0f} m, '
          f'bosco {Polygon(PARCO_BOSCO).area / 1e4:.1f} ha, arco a {LineString(PARCO_ARCO).distance(vie):.1f} m dalla via')
    return {'muri': [flat(m.coords) for m in muri], 'ciglio': [flat(m.coords) for m in ciglio], 'arco': [*flat(PARCO_ARCO), PARCO_ARCO_ALTO], 'bosco': flat(PARCO_BOSCO)}


def gerbido(grid, E, N):
    """
    Canyon a nord-ovest: dove la CTR non classifica il suolo (né campi né incolti) lungo il torrente e la valletta c'è il
    gerbido roccioso, e la roccia attorno alle linee «roccia affiorante». Solo colori: nessun albero in più.
    """
    from ctr_puglia import ctr_layer
    nota = [p for descr in (*CAMPI_TIPI, 'bosco di conifere') for r in ctr_layer(fogli_puglia.zip_ctr(), 'pol', descr) if len(r) > 3
            for q in [Polygon(r).buffer(0)] for p in getattr(q, 'geoms', [q]) if p.geom_type == 'Polygon']
    coltivi = [p for descr in CTR_SUOLO for r in ctr_layer(fogli_puglia.zip_ctr(), 'pol', descr) if len(r) > 3
               for q in [Polygon(r).buffer(0)] for p in getattr(q, 'geoms', [q]) if p.geom_type == 'Polygon']
    gola = Polygon(EAST_RIM_NORD + WEST_RIM_NORD[::-1])          # dal ponte allo stadio: fra i due cigli
    zona = raster([box(CANYON_NORD[0], CANYON_NORD[2], CANYON_NORD[1], CANYON_NORD[3]), gola], E, N) & (grid == COVER['campagna'])
    linee = opere.linee_ctr(fogli_puglia.zip_ctr(), 'fiume')
    acqua = shapely.union_all([l for l in linee if l.intersects(box(-1330, 780, -240, 1735)) or l.intersects(gola)])
    EE, NN = np.meshgrid(E, N)
    P = shapely.points(EE, NN)
    g = zona & ~raster(nota, E, N) & (shapely.distance(acqua, P) < 260)
    g |= zona & raster([gola], E, N) & ~raster(coltivi, E, N)      # fra i cigli gli incolti della CTR sono erba e macchia sul calcare, non campi (foto del committente)
    grid[g] = COVER['gerbido']
    rocce = shapely.union_all(opere.linee_ctr(fogli_puglia.zip_ctr(), 'linea roccia'))
    r = zona & ~raster(coltivi, E, N) & (shapely.distance(rocce, P) < ROCCIA_CTR)
    grid[r] = COVER['roccia']
    print(f'  canyon a nord-ovest: gerbido {g.sum() * COVER_STEP ** 2 / 1e4:.0f} ha, roccia affiorante {r.sum() * COVER_STEP ** 2 / 1e4:.0f} ha')


def suolo_ctr(grid, E, N):
    """Campi, uliveti e vigneti della CTR a nord-ovest, dove OSM non dice niente (celle ancora «campagna»)."""
    from ctr_puglia import ctr_layer
    libera = (grid == COVER['campagna']) & raster([box(a, c, b, d) for a, b, c, d in (CAMPI_BOX, CAMPI_SUD, CAMPI_CAVE)], E, N)
    conti = []
    for descr, kind in CTR_SUOLO.items():
        anelli = [Polygon(r).buffer(0) for r in ctr_layer(fogli_puglia.zip_ctr(), 'pol', descr) if len(r) > 3]
        polys = [g for p in anelli for g in getattr(p, 'geoms', [p]) if g.geom_type == 'Polygon' and not g.is_empty]
        m = raster(polys, E, N) & libera
        grid[m] = COVER[kind]
        conti.append(f'{descr[5:].lower()} {m.sum() * COVER_STEP ** 2 / 1e4:.0f} ha')
    gerbido(grid, E, N)
    # a sud la roccia sta solo lungo le linee della CTR, fuori dai coltivi
    EE, NN = np.meshgrid(E, N)
    r = (grid == COVER['campagna']) & raster([box(TUFARA[0], TUFARA[2], TUFARA[1], TUFARA[3])], E, N)
    r &= shapely.distance(shapely.union_all(opere.linee_ctr(fogli_puglia.zip_ctr(), 'linea roccia')), shapely.points(EE, NN)) < ROCCIA_SUD
    grid[r] = COVER['roccia']
    print('  suolo dalla CTR, a nord-ovest e a sud: ' + ', '.join(conti))


FASCIA_STADIO = (-420, 1160, 740, 1520)      # stadio-ponti-grottesolagne: Stadio, Fiera, stazione, Pineta Vecchia, Grottesolagne, Villa Margherita
FASCIA_48C = (200, 1100, 40, 740)            # coda 05: le righe in serie del 4.8c nei quartieri a sud della fascia: anche lì vale la CTR (senza dividere gli isolati)
CTR_NORD = 870          # m: da qui in su, in città, e in tutta la zolla nord-ovest le altezze sono quelle della CTR


def altezze_ctr(city):
    """
    Perimetro nord: altezze vere dalla CTR (volo 2006) al posto delle stime per tipo e superficie: mediana dei punti di gronda dentro la
    sagoma meno il piede più alto (dentro o entro 1,5 m), come in tools/ctr_puglia.py. Solo a nord (CTR_NORD). Si chiama prima
    delle tabelle curate (villette, piani verificati, scuole, stadio), che quindi vincono. Dove la CTR non ha punti (case più recenti,
    tettoie attaccate a un palazzo) resta la stima.
    Nella FASCIA_STADIO la CTR vale anche sotto CTR_NORD, e l'edificio si segna (`ctr`): lì `livelli` non le passa sopra con le righe
    in serie del blocco 4.8c. I punti di gronda più bassi del piede sono errori della carta e non si contano.
    """
    from shapely.strtree import STRtree
    from ctr_puglia import ctr_points
    gronda, piede = ctr_points(fogli_puglia.zip_ctr())
    G, P = STRtree([Point(p[:2]) for p in gronda]), STRtree([Point(p[:2]) for p in piede])
    tutti = cambi = 0
    scarti = []
    for b in city:
        c = b['poly'].centroid
        fascia = inside((c.x, c.y), FASCIA_STADIO) or inside((c.x, c.y), FASCIA_48C)
        if not (fascia or inside((c.x, c.y), NORD_OVEST) or inside((c.x, c.y), AREA)) or b['cls'] == 'castle':      # coda 07: la CTR vale in tutta la città, anche a sud
            continue
        tutti += 1
        a = [gronda[i][2] for i in G.query(b['poly'], predicate='contains')]
        z = [piede[i][2] for i in P.query(b['poly'].buffer(1.5), predicate='contains')]
        if fascia and z:
            a = [q for q in a if q > min(z) + 1.5]
        h = float(np.median(a)) - max(z) if a and z else 0
        if not 2 <= h <= (7 if b['kind'] == CITY_KIND['shed'] else 30):      # una tettoia più alta di 7 m prende la gronda del palazzo accanto
            continue
        cambi += 1
        scarti.append(abs(h - b['height']))
        b['height'] = round(h, 1)
        b['ctr'] = fascia
    print(f'  altezze dalla CTR a nord: {cambi} edifici su {tutti}; contro le stime di prima, scarto mediano {np.median(scarti):.1f} m, '
          f'oltre 3 m in {sum(s > 3 for s in scarti)}')


ISOLATO_SALTO, ISOLATO_MIN = 1.5, 25        # m di gronda che separano due corpi, m² del corpo più piccolo


def isolati_ctr(city):
    """
    Gli isolati della FASCIA_STADIO che in OSM sono una sagoma sola, divisi lungo le linee «dividente edificio civile» della CTR
    (come CTR_UNITA nel centro storico): ogni corpo ha la sua gronda. I corpi vicini con meno di ISOLATO_SALTO di differenza, quelli
    senza punti di gronda e quelli minuscoli si uniscono al vicino, così i triangoli crescono solo dove il profilo cambia davvero.
    Il corpo più grande tiene il posto dell'isolato; gli altri si restituiscono e vanno in fondo all'elenco (il posto è il seme dell'aspetto).
    """
    from shapely.strtree import STRtree
    from ctr_puglia import ctr_layer, ctr_points
    zps = fogli_puglia.zip_ctr()
    gronda, piede = ctr_points(zps)
    linee = [l for l in ctr_layer(zps, 'lin', 'dividente edificio civile') if any(inside(q[:2], FASCIA_STADIO) for q in l)]
    def allungata(l, m=2.5):                               # i capi toccano il contorno CTR, non quello OSM: si allungano
        l = [tuple(q[:2]) for q in l]
        oltre = lambda a, b: (a[0] + (a[0] - b[0]) / (math.dist(a, b) or 1) * m, a[1] + (a[1] - b[1]) / (math.dist(a, b) or 1) * m)
        return LineString([oltre(l[0], l[1]), *l[1:-1], oltre(l[-1], l[-2])])
    # anche i contorni degli edifici CTR: cortili e rientranze che la sagoma OSM non ha
    segni = [allungata(l) for l in linee if len(l) > 1] + [LineString([q[:2] for q in r]) for r in ctr_layer(zps, 'pol', 'edificio civile')
                                                          if len(r) > 3 and inside(r[0][:2], FASCIA_STADIO)]
    G, P, L = STRtree([Point(q[:2]) for q in gronda]), STRtree([Point(q[:2]) for q in piede]), STRtree(segni)
    nuovi, divisi = [], 0
    for b in city:
        c, poly = b['poly'].centroid, b['poly']
        if not inside((c.x, c.y), FASCIA_STADIO) or b['kind'] not in (CITY_KIND['house'], CITY_KIND['apartments']) or b.get('visto') or poly.area < 120:
            continue
        z = [piede[i][2] for i in P.query(poly.buffer(1.5), predicate='contains')]
        a = [q for q in (gronda[i][2] for i in G.query(poly, predicate='contains')) if z and min(z) + 2 < q < max(z) + 30]
        if len(a) < 2 or max(a) - min(a) < ISOLATO_SALTO:
            continue
        righe = [segni[i].intersection(poly) for i in L.query(poly, predicate='intersects')]
        corpi = []
        for q in shapely.ops.polygonize(shapely.union_all([poly.boundary, *righe])):
            if q.area < 0.3 or not poly.contains(q.representative_point()):
                continue
            g = [gronda[i][2] for i in G.query(q, predicate='contains') if min(z) + 2 < gronda[i][2] < max(z) + 30]
            corpi.append([q, float(np.median(g)) if g else None])
        while len(corpi) > 1:                              # unisce finché resta un corpo da unire, dal più piccolo
            fatto = False
            for k in sorted(range(len(corpi)), key=lambda k: corpi[k][0].area):
                q, g = corpi[k]
                vicini = []
                for j, (r, h) in enumerate(corpi):
                    lato = q.buffer(0.1).intersection(r).area / 0.1 if j != k else 0
                    if lato > min(1, 0.1 * q.length) and q.union(r).buffer(0.05).buffer(-0.05).geom_type == 'Polygon':
                        vicini.append((lato, j, abs(g - h) if g is not None and h is not None else None))
                piccolo = g is None or q.area < ISOLATO_MIN
                vicini = [v for v in vicini if piccolo or v[2] is None or v[2] < ISOLATO_SALTO]
                if not vicini:
                    continue
                _, j, _ = max(vicini)
                r, h = corpi[j]
                uno = q.union(r).buffer(0.05, join_style=2).buffer(-0.05, join_style=2)
                grande = h if h is not None and (g is None or r.area >= q.area) else g
                corpi = [x for i, x in enumerate(corpi) if i not in (j, k)] + [[uno, grande]]
                fatto = True
                break
            if not fatto:
                break
        corpi = [x for x in corpi if x[1] is not None]
        if len(corpi) < 2 or abs(sum(q.area for q, _ in corpi) - poly.area) > 0.03 * poly.area:
            continue
        divisi += 1
        corpi.sort(key=lambda x: -x[0].area)
        for k, (q, g) in enumerate(corpi):
            vz = [piede[i][2] for i in P.query(q.buffer(1.5), predicate='contains')]
            vg = [gronda[i][2] for i in G.query(q, predicate='contains') if min(z) + 2 < gronda[i][2] < max(z) + 30]
            g = float(np.median(vg)) if vg else g          # dopo le unioni: la mediana dei punti del corpo intero
            h = round(max(2.5, g - (max(vz) if vz else max(z))), 1)
            q = Polygon(q.exterior, [r for r in q.interiors if Polygon(r).area > 4]).simplify(0.2)
            if k == 0:
                b['poly'], b['height'] = q, h
            else:
                nuovi.append({**b, 'poly': q, 'height': h, 'name': None})
    print(f'  isolati divisi con la CTR: {divisi}, {len(nuovi)} corpi in più')
    return nuovi


def land_cover(data, buildings, bosco_osm, rock=None, vigna=None, filari=()):
    """
    Uso del suolo su una griglia di COVER_STEP m (centri delle celle): colori del terreno e alberi nella città moderna.
    `rock`: la roccia di Botromagno (blocco M1), lungo il ciglio ovest e negli scavi.
    """
    s = COVER_STEP
    E = np.arange(BOUND[0] + s / 2, BOUND[1], s, dtype=float)
    N = np.arange(BOUND[2] + s / 2, BOUND[3], s, dtype=float)
    grid = np.zeros((len(N), len(E)), np.uint8)
    polys = collections.defaultdict(list)
    lu = {'farmland': 'campo', 'meadow': 'campo', 'orchard': 'uliveto', 'residential': 'citta', 'industrial': 'industria',
          'commercial': 'industria', 'cemetery': 'cimitero', 'park': 'parco', 'grass': 'parco', 'garden': 'parco',
          'pitch': 'sport', 'stadium': 'sport', 'pedestrian': 'piazza', 'plaza': 'piazza', 'quarry': 'cava'}
    for l in data['land_use']:
        kind = lu.get(l.get('class'))
        if kind:
            g = local_geom(shape(l['geom']))
            polys[kind] += [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
    for l in data['land']:
        kind = {'forest': 'bosco', 'wood': 'bosco', 'heath': 'macchia', 'scrub': 'macchia'}.get(l.get('class'))
        if kind and l['geom']['type'] in ('Polygon', 'MultiPolygon'):
            g = local_geom(shape(l['geom']))
            polys[kind] += [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
    dense = building_density(buildings, E, N, 30) > 0.12
    for kind in ('campo', 'uliveto', 'macchia', 'citta', 'industria', 'cava', 'bosco', 'parco', 'cimitero', 'sport', 'piazza'):
        m = raster(polys[kind], E, N)
        if kind == 'citta':
            m = dense                                    # la città è dove ci sono le case, non tutto il poligono "residenziale"
        grid[m] = COVER[kind]
    suolo_ctr(grid, E, N)
    bosco_cover(grid, E, N, bosco_osm)
    if vigna is not None:
        grid[raster([vigna], E, N)] = COVER['vigna']   # blocco N5: la vigna di Botromagno
    if filari:
        grid[raster([p for _, p, _ in filari], E, N)] = COVER['filari']   # blocco N5b: gli uliveti a filari (niente ulivi a caso)
    # Blocco M2: la Pineta Parco Robinson (OSM w473031981, «parco con giochi, panchine, pini») è una pineta;
    # prato senza alberi attorno ai giochi e al busto al centro dei vialetti.
    m2 = osm_m2()
    pineta = osm_polygon(m2, 473031981)
    if pineta is not None:
        grid[raster([pineta], E, N)] = COVER['bosco']
        lu = luoghi_m2(m2)
        lawn = [Point(*lu['giochi']).buffer(13)] if lu['giochi'] else []
        if lu['busto']:
            lawn.append(Polygon(list(zip(lu['busto'][::2], lu['busto'][1::2]))).centroid.buffer(9))
        grid[raster(lawn, E, N)] = COVER['sport']
    if rock is not None and not rock.is_empty:
        grid[raster([g for g in getattr(rock, 'geoms', [rock]) if g.geom_type == 'Polygon'], E, N)] = COVER['roccia']
    fill_masked(grid, zone_mask(E, N, s))
    print('  uso del suolo:', ', '.join(f'{k} {100 * np.mean(grid == v):.0f}%' for k, v in COVER.items() if np.any(grid == v)))
    return grid


def dopo_quelli_di_prima(buildings):
    """
    Perimetro nord: gli edifici delle zolle NUOVE in fondo all'elenco, una zolla dopo l'altra, gli altri nell'ordine di sempre (il posto
    nell'elenco è il seme dell'aspetto delle case). Chi stava a cavallo del vecchio bordo c'era già, tagliato: tiene il suo posto.
    """
    prima = zone_union(tuple(z for z in ZOLLE if z not in NUOVE), 0.5)
    nuove = [box(a, c, b, d) for a, b, c, d in NUOVE]

    def gruppo(b):
        if b['poly'].intersects(prima):
            return 0
        return 1 + next((k for k, z in enumerate(nuove) if b['poly'].intersects(z)), len(nuove))
    return sorted(buildings, key=gruppo)      # ordinamento stabile


HEIGHT_CLASS = {'roof': 3.2, 'shed': 3.0, 'garage': 3.0, 'garages': 3.0, 'carport': 2.8, 'greenhouse': 3.0, 'grandstand': 8.0}


def city_height(b, dense, industrial):
    """
    Altezza (m) di un edificio della città moderna. OpenStreetMap non ha quasi mai i piani,
    e le stime di Microsoft sono troppo basse (6-7 m per un condominio): si stima per tipo
    e superficie. Palazzine da 2 a 5 piani nei quartieri, capannoni da 7 a 9 m, case di
    campagna da 1 a 2 piani.
    """
    if b['height']:
        return b['height']
    cls, area = b['cls'], b['poly'].area
    c = b['poly'].centroid
    seed = (math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453) % 1
    if cls in HEIGHT_CLASS:
        return HEIGHT_CLASS[cls]
    if b['kind'] == KIND['church']:
        return 11 + seed * 4
    if cls in ('industrial', 'warehouse') or (industrial and area > 300):
        return 7 + seed * 2
    if b['kind'] == KIND['public']:
        return 3.3 * 3 + 0.6
    if not dense:
        floors = 1 if area < 150 or seed < 0.5 else 2
    elif area < 60:
        floors = 1
    elif area < 150:
        floors = 2 + (seed > 0.5)
    elif area < 400:
        floors = 3 + int(seed * 2.99)
    else:
        # blocco 4.6: in OSM gli isolati grandi sono spesso una sagoma sola, e su Street View (Via Tripoli, Via De Gasperi)
        # stanno in media su quattro livelli: da 4–6 a 3–5
        floors = 3 + int(seed * 2.99)
    return floors * 3.3 + 0.6


CITY_KIND = {'house': 0, 'church': 1, 'shed': 3, 'apartments': 4, 'public': 5, 'industry': 6, 'castle': 7, 'school': 8, 'villa': 9, 'padiglione': 10, 'tribuna': 11,
             'rudere': 12, 'villetta': 13, 'cappella': 14, 'diroccato': 15}


def city_buildings(buildings, cover):
    """Edifici fuori dal centro storico, con tipo e altezza stimata."""
    s = COVER_STEP
    out = []
    for b in buildings:
        c = b['poly'].centroid
        i, j = int((c.x - BOUND[0]) / s), int((c.y - BOUND[2]) / s)
        code = cover[min(j, cover.shape[0] - 1), min(i, cover.shape[1] - 1)]
        dense = code in (COVER['citta'], COVER['industria'], COVER['parco'], COVER['piazza'], COVER['sport'])
        h = city_height(b, dense, code == COVER['industria'])
        kind = b['kind']
        if b['cls'] in ('industrial', 'warehouse') or (code == COVER['industria'] and b['poly'].area > 300):
            kind = CITY_KIND['industry']
        if inside((c.x, c.y), PIP):
            seed = (math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453) % 1
            if b.get('osm') == 1384764964 or b.get('cls') == 'school' or (b.get('name') and 'Bachelet' in b['name']):
                kind = CITY_KIND['school']
                h = 7.6
            elif b.get('cls') in ('shed', 'roof') or kind == CITY_KIND['shed']:
                kind = CITY_KIND['shed']
                h = 4.2
            else:
                kind = CITY_KIND['industry']
                h = round(6.5 + seed * 1.5, 1)
        elif not b.get('name') and b.get('cls') != 'castle':
            # Blocco 4.8f: periferia, case sparse e masserie (Botromagno, SP201, agro nord ed est)
            is_periferia = (
                c.x < -100 or                                      # Botromagno, Madonna della Stella, Capotenda
                (c.x > 1000 and c.y < -350) or                     # SP201, Guardialto, Sportland, Meninni
                c.y > 1500 or                                      # Agro nord oltre ferrovia
                (c.x > 1600 and c.y < 200) or                      # Agro sud-est
                c.x > 2760                                         # Agro est oltre PIP
            )
            if is_periferia:
                seed = (math.sin(c.x * 12.9898 + c.y * 78.233) * 43758.5453) % 1
                if b.get('cls') in ('shed', 'roof') or kind == CITY_KIND['shed']:
                    kind = CITY_KIND['shed']
                    h = 3.6
                elif b.get('cls') in ('industrial', 'warehouse') or kind == CITY_KIND['industry']:
                    kind = CITY_KIND['industry']
                    h = round(5.8 + seed * 0.8, 1)
                elif b['poly'].area >= 220:
                    # Masserie a due piani: corpo padronale con corte, 2 livelli (6.8–7.4 m)
                    kind = CITY_KIND['house']
                    h = round(6.8 + seed * 0.6, 1)
                else:
                    # Casolari rurali e annessi a un piano (3.8–4.2 m)
                    kind = CITY_KIND['house']
                    h = round(3.8 + seed * 0.4, 1)
        out.append({**b, 'height': h, 'kind': kind})
    return out


# Blocco E (risposte del committente del 30/09/2026): scuole, chiese senza nome in OSM, Casino di
# Meninni e «case rosa». La posizione viene da OSM o Overture (id nei commenti); l'edificio è la
# sagoma reale che contiene il punto (o la più vicina entro 6 m). Nessun contorno da Google.
SCHOOLS = [
    ('Liceo scientifico G. Tarantino', (762, -471), 3),         # Overture, Via Salvatore Quasimodo
    ('Liceo linguistico G. Tarantino', (661, 102), 3),          # Overture, Via Gorizia
    ('ITT Bachelet · IPSIA G. Galilei', (2628, 687), 2),        # OSM w1384764963 (area), w1384764964, nel P.I.P.
    ('Scuola primaria Padre Pio', (1117, -216), 2),             # OSM w411138848, Via Guardialto
    ('Scuola media Don E. Montemurro', (648, -323), 3),         # OSM w411138849, Via Tripoli
    ('Circolo didattico San Giovanni Bosco', (320, -139), 3),   # OSM r6148449, Corso Vittorio Emanuele
    ('Scuola secondaria N. Ingannamorte', (730, 418), 3),       # OSM n12091003369, Via Francesco Baracca
    ('Scuola dell\'infanzia Papa Giovanni Paolo II', (1212, -187), 1),   # OSM n12039009818
    ('Scuola dell\'infanzia Alla Fine dell\'Arcobaleno', (1368, 124), 1),   # OSM n12039071161
    ('Scuola secondaria Benedetto XIII', (284, -44), 3),        # Overture, Via Libertà
    ('Scuola primaria Don Saverio Valerio', (313, -766), 2),    # Overture, Via Sandro Pertini
    ('Scuola primaria Tommaso Fiore', (837, 351), 2),           # Overture, Via Fratelli Cervi
    ('Circolo didattico Savio-Fiore', (545, 1052), 2),          # Overture, Via Fratelli Cervi
    ('Scuola primaria Michele Soranno', (1748, 266), 2),        # Overture, Via Michele Soranno
    # 18/10/2026 (committente): la Santomasi è la scuola media dell'IC Santomasi-Scacchi, non una primaria
    ('Scuola media Santomasi', (387, 596), 2),                  # Overture (Corso Aldo Moro 51), Street View ott 2025
    # 18/10/2026 (committente, Street View ott 2025: «6 Corso Aldo Moro», cancello con l'insegna dell'IC Santomasi-Scacchi):
    # la scuola è l'edificio OSM w411139563; il cortile tra la scuola e il Corso è il vuoto dell'isolato
    ('Scuola primaria e dell\'infanzia A. Scacchi', (280, 335), 2),
]
CHURCHES = [
    ('Chiesa Gesù Buon Pastore', (1055, -176)),                 # OSM w328013129 (edificio senza nome)
    ('SS. Crocifisso e San Sebastiano', (442, -571)),           # OSM r6148330 e Overture
    # Blocco N3: il punto di Overture (658, 826) cadeva su un altro edificio (OSM r6148494); la chiesa è OSM w411139821
    # su Via Madonna della Grazia (satellite, Street View maggio 2025: la facciata con l'aquila accanto al convento)
    ('Santuario Madonna delle Grazie', (525, 907)),
    # Blocco N3: il punto di Overture (1080, 1140, Via Luigi Longo) cadeva sulla pensilina w411146608 (74 m²): il nome va
    # sulla chiesa grande col tetto a cono, OSM w411139942 (Street View, aprile 2025)
    ('Santi Pietro e Paolo', (1056, 1142)),
    ('Chiesa Dello Spirito Santo', (1734, 151)),                # blocco N3: OSM w1152762610 (building=yes), era una casa
]
MENINNI = ('Casino di Meninni', (1572, -536))                   # sul Guardialto, sopra la SP201 (Via Guardialto)
# Blocco N4: il Casino (OSM w411138340, abandoned:building=yes) è un rudere senza tetto di due piani (Street View di ottobre
# 2025: finestre vuote da cui si vede il cielo; satellite: i muri delle stanze dentro); muri alti circa 10 m. Anche i due
# corpi bassi sul muro di cinta (w411137117, w411137478, abandoned:building=yes) sono senza tetto sul satellite: ruderi bassi.
MENINNI_ALTO = 10.5
MENINNI_OSM = 411138340
MENINNI_CORPI = {411137117: 3.6, 411137478: 3.2}       # non sono in Overture (in OSM hanno solo abandoned:building): da Overpass
MENINNI_OVERPASS = '[out:json][timeout:60];way(id:411138340,411137117,411137478);out tags geom;'


def meninni_ruderi(city):
    """Blocco N4: il Casino di Meninni sulla sagoma OSM e i due corpi bassi abbandonati sul muro di cinta, come ruderi."""
    els = overpass_cached('meninni', MENINNI_OVERPASS)
    geo = {el['id']: Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']]).buffer(0)
           for el in els if el.get('type') == 'way' and el.get('geometry')}
    b = next((x for x in city if x['name'] == MENINNI[0]), None)
    if b is not None and MENINNI_OSM in geo:
        print(f'  Casino di Meninni: sagoma OSM w{MENINNI_OSM} ({geo[MENINNI_OSM].area:.0f} m², Overture {b["poly"].area:.0f} m²)')
        b['poly'] = geo[MENINNI_OSM].simplify(0.3)
    for wid, h in MENINNI_CORPI.items():
        if wid in geo:
            city.append({'poly': geo[wid].simplify(0.3), 'kind': CITY_KIND['rudere'], 'cls': 'abandoned', 'name': None, 'height': h,
                         'level': 0, 'osm': wid})
            print(f'  rudere sul muro di cinta del Casino di Meninni: w{wid} ({geo[wid].area:.0f} m²)')



# ─────────────────────────────────────────────────────────────────────────────
# Blocco N5b · Casino Scacchi e Sportland (piano approvato dal committente il 14/10/2026)
#   Casino Scacchi («Vecchia Domus Storica (Casino Scacchi)» su Google, in Contrada Salsa): il rudere OSM w411138777 (due
#   piani senza tetto, foto di utenti su Google dell'aprile 2026) e la cappella con la vela w411137455 (in OSM anche lei
#   `building=ruins`). Tutti e due diventano «ruderi» (tipo 12): li disegna l'oggetto Scacchi del diorama. Nessuna strada.
#   Sportland, di fronte al Casino di Meninni: centro sportivo OSM w1158532121 coi campi, la pizzeria nell'edificio grande
#   w411139162 e le tettoie. Overture dava palazzi di 14–17 m: piani da Street View (ottobre 2025) e satellite. Niente
#   scritte né insegne (decisione del committente): i campi, le reti e le torri faro li disegna l'oggetto Sportland.
# ─────────────────────────────────────────────────────────────────────────────
SCACCHI = ('Casino Scacchi', 411138777, 9.5)       # nome, sagoma OSM, altezza dei muri più alti (m)
SCACCHI_CAPPELLA = (411137455, 5.2)
# Sportland: (id OSM, tipo, altezza in m). Tipi della città: 0 casa, 3 tettoia, 6 capannone.
SPORTLAND_EDIFICI = {
    411139162: (0, 7.0),      # la pizzeria: due piani col tetto piano (Street View dalla SP201)
    411139646: (3, 3.4),      # corpo lungo e basso lungo il lato ovest, tetti grigi
    411148081: (0, 3.6),      # casetta a un piano a nord
    411140007: (0, 3.4),      # corpo basso a sud della pizzeria
    411142991: (3, 3.0),
    411145026: (6, 7.5),      # palestra coperta (building=sport, covered=yes): tetto bianco
}
SPORTLAND_OSM = 1158532121
SPORTLAND_OVERPASS = '[out:json][timeout:60];(way(1158532121);way(1158532124);way(1158532125);way(1158532126);way(1158532127););out tags geom;'


def casino_scacchi(city):
    """Blocco N5b: il Casino Scacchi e la cappella diventano ruderi (tipo 12); restituisce GEO.scacchi coi due anelli."""
    out = {}
    for b in city:
        if b.get('osm') == SCACCHI[1]:
            b.update(name=SCACCHI[0], kind=CITY_KIND['rudere'], height=SCACCHI[2])
            out['casino'] = flat(b['poly'].exterior.coords[:-1])
        elif b.get('osm') == SCACCHI_CAPPELLA[0]:
            b.update(name=None, kind=CITY_KIND['rudere'], height=SCACCHI_CAPPELLA[1])
            out['cappella'] = flat(b['poly'].exterior.coords[:-1])
    print(f'  Casino Scacchi: ' + ', '.join(out) + (' trovati' if len(out) == 2 else ' (manca qualcosa)'))
    return out


def sportland(city):
    """Blocco N5b: piani veri degli edifici di Sportland; restituisce GEO.sportland (recinto e campi da OSM)."""
    n = 0
    for b in city:
        if b.get('osm') in SPORTLAND_EDIFICI:
            b['kind'], b['height'] = SPORTLAND_EDIFICI[b['osm']]
            n += 1
    els = overpass_cached('sportland', SPORTLAND_OVERPASS)
    ring = lambda el: flat([to_local(g['lon'], g['lat']) for g in el['geometry']][:-1])
    out = {'recinto': [], 'campi': []}
    for el in els:
        if el.get('type') != 'way' or not el.get('geometry'):
            continue
        t = el.get('tags') or {}
        if el['id'] == SPORTLAND_OSM:
            out['recinto'] = ring(el)
        elif t.get('leisure') == 'pitch':
            out['campi'].append([{'soccer': 1, 'tennis': 2}.get(t.get('sport'), 0)] + ring(el))
    print(f'  Sportland: {n} edifici coi piani veri, {len(out["campi"])} campi')
    return out

# ─────────────────────────────────────────────────────────────────────────────
# Blocco N4b · villette del Liceo Tarantino (piano approvato dal committente il 14/10/2026: «tutto il triangolo formato
#   da Via Quasimodo, Via Montale e Via Carlo Betocchi»). Gli edifici col centro nel triangolo diventano «villette»
#   (CITY_KIND['villetta']): schiere di villette e palazzine di 3–5 livelli (Street View, maggio e ottobre 2025), divise
#   dal diorama in unità larghe `unita` metri lungo il lato lungo, coi tetti in coppi dove il satellite li mostra
#   (Google, visto il 14/10/2026: solo come riferimento visivo) e gli altri piani col parapetto. Le tettoie restano tettoie.
#   I piani stanno nella tabella LIVELLI (righe della città); qui le unità diverse e i tetti.
#   Vertici del triangolo sulle vie OSM: Via Eugenio Montale w107709045, Via Salvatore Quasimodo w1384775301, Via Carlo
#   Betocchi w1384781475 (il poeta è Carlo Betocchi: refuso toponomastico corretto nel 4.12).
# ─────────────────────────────────────────────────────────────────────────────
VILLETTE_TRI = [(554.2, -346.8), (674.0, -348.9), (741.2, -351.0), (749.7, -352.8), (756.3, -355.3), (787.7, -385.4), (794.5, -392.0),
                (804.4, -403.5), (805.5, -407.6), (804.4, -410.6), (801.9, -413.4), (736.9, -457.8), (708.8, -477.0), (659.2, -509.7),
                (638.6, -484.1), (619.0, -459.9), (598.1, -434.0), (576.7, -405.4), (565.4, -390.3), (539.8, -356.1)]
VILLETTA_PIANO, VILLETTA_PARAPETTO = 3.0, 1.0      # m per piano e parapetto delle terrazze (altezza = piani × 3 + 1)
# Unità e tetti: (id OSM, punto nella sagoma, larghezza delle unità in m, [(est, nord, piani o None, tetto), …], fonte).
# Il punto sceglie l'unità che lo contiene; `piani` (se c'è) vale per quell'unità invece della riga di LIVELLI;
# tetto: 'coppi' (a falde col colmo di traverso), 'pannelli' (terrazza coi pannelli solari), 'attico' (corpo arretrato).
VILLETTE = [
    (411141192, (632.3, -366.0), 8.0, [(662, -369, None, 'pannelli')],
     'Via Eugenio Montale e Via A. Palazzeschi: nove villette a schiera larghe 8–9 m, terrazze piane, pannelli sull\'ultima a est'),
    (411149110, (646.3, -434.1), 6.0, [(627, -435, 4, None), (633, -434, None, 'coppi'), (639, -434, None, 'coppi'),
                                       (645, -434, None, 'coppi'), (650, -434, None, 'coppi'), (656, -434, None, 'coppi'),
                                       (665, -440, 4, None)],
     'Piazza Domenico Digiesi e Piazza Concordia: villette coi tetti in coppi rossi, palazzine di 4 livelli ai capi'),
    (411149180, (731.5, -373.1), 8.0, [(721, -367, None, 'coppi'), (730, -368, None, 'coppi'), (752, -375, 4, None)],
     'Via Eugenio Montale e Piazza della Solidarietà: due villette coi coppi a ovest, palazzina di 4 livelli a est'),
    (411148086, (691.4, -367.1), 12.0, [(691.4, -367.1, None, 'coppi')], 'Via Eugenio Montale: tetto a padiglione in coppi'),
    (411142683, (665.0, -484.0), 8.0, [(657, -484, None, 'coppi'), (664, -480, None, 'coppi')],
     'Via Salvatore Quasimodo e Via Cesare Pavese: coppi nella parte centrale, terrazze ai capi'),
    (411142787, (772.5, -410.8), 9.0, [(754, -420, None, 'coppi')], 'Via C. Rebora: coppi sul capo sud-ovest'),
    (411148126, (604.2, -405.4), 9.0, [(610, -400, None, 'pannelli'), (603, -409, None, 'pannelli')],
     'Via Vincenzo Cardarelli: terrazze coi pannelli solari'),
    (411144730, (668.2, -447.4), 10.0, [(668, -450, None, 'pannelli'), (668.2, -447.4, None, 'attico')],
     'Via Giuseppe Ungaretti: attico arretrato e pannelli solari'),
]
VILLETTE_PIAZZE = (831718825, 831718823, 831718822, 831718824)   # Piazza Concordia, della Solidarietà, Domenico Digiesi, Cooperazione
VILLETTE_OVERPASS = '[out:json][timeout:60];way(id:831718825,831718823,831718822,831718824);out tags geom;'


def villette(city):
    """Blocco N4b: gli edifici col centro nel triangolo delle villette diventano villette (le tettoie no)."""
    tri, n = Polygon(VILLETTE_TRI), 0
    for b in city:
        if b['kind'] in (CITY_KIND['house'], CITY_KIND['apartments']) and not b['name'] and tri.contains(b['poly'].centroid):
            b['kind'] = CITY_KIND['villetta']
            n += 1
    print(f'  villette del triangolo Via Montale – Via Quasimodo – Via Betocchi: {n} edifici')


def villette_dati(city):
    """GEO.villette: unità e tetti delle villette (indice in GEO.city) e le quattro piazzette OSM del triangolo."""
    case = []
    for osm, pt, unita, unita_diverse, fonte in VILLETTE:
        p = Point(pt)
        k = next((i for i, b in enumerate(city) if b['poly'].contains(p)), None)
        if k is None or city[k].get('osm') != osm or city[k]['kind'] != CITY_KIND['villetta']:
            sys.exit(f'VILLETTE: in {pt} non c\'è la villetta w{osm} [{fonte}]')
        righe = []
        for e, nn, piani, tetto in unita_diverse:
            if not city[k]['poly'].contains(Point(e, nn)):
                sys.exit(f'VILLETTE: il punto ({e}, {nn}) è fuori dalla sagoma w{osm} [{fonte}]')
            code = {None: 0, 'coppi': 1, 'pannelli': 2, 'attico': 4}[tetto]
            righe.append([e, nn, round(piani * VILLETTA_PIANO + VILLETTA_PARAPETTO, 1) if piani else 0, code])
        case.append([k, unita, righe])
    els = overpass_cached('villette', VILLETTE_OVERPASS)
    piazze = [flat([to_local(g['lon'], g['lat']) for g in el['geometry']][:-1]) for el in els
              if el.get('type') == 'way' and el['id'] in VILLETTE_PIAZZE and el.get('geometry')]
    print(f'  villette: {len(case)} con le unità o i tetti dalla tabella, {len(piazze)} piazzette')
    return {'case': case, 'piazze': piazze}

# Blocco N3: chiese la cui navata vera in OSM è l'area del luogo di culto (senza `building`) accanto alla sagoma
# dell'edificio. San Nicola: la sagoma w411139790 è solo la parte a nord; la navata è l'area w385174930 («Chiesa San
# Nicola»), e la facciata del 1704 guarda la piazzetta in fondo a Via Cassese (Street View, ottobre 2025). Senza
# l'unione nel diorama c'era un corridoio vuoto al posto della navata.
CHIESE_AREE = {411139790: 385174930}
# Blocco N3: chiese OSM (amenity=place_of_worship, building=yes) che Overture dà come case: l'Addolorata in Via Borgo
# (Google la chiama «Chiesa dell'Annunziata»; facciata nelle foto di utenti su Google Maps, 2018 e 2022)
CHIESE_OSM = {411138843}
CHIESE_AREE_OVERPASS = '[out:json][timeout:60];(way(385174930););out tags geom;'


def chiese_aree(buildings):
    """Unisce alle sagome delle chiese l'area OSM del luogo di culto che ne è la navata (CHIESE_AREE)."""
    aree = {el['id']: Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']]).buffer(0)
            for el in overpass_cached('chiese_aree', CHIESE_AREE_OVERPASS) if el.get('type') == 'way' and el.get('geometry')}
    for b in buildings:
        area = aree.get(CHIESE_AREE.get(b.get('osm')))
        if area is None:
            continue
        u = b['poly'].union(area.buffer(0.05)).buffer(-0.05)
        if u.geom_type == 'Polygon':
            b['poly'] = u.simplify(0.3, preserve_topology=True)
            print(f"  chiesa w{b['osm']} unita all'area del luogo di culto: {b['poly'].area:.0f} m²")
    return buildings


def taglio_torri_4_8a(buildings):
    """Blocco 4.8a · Separazione delle due torri isolate da 8 piani (Corso Aldo Moro 8 e Via Matteotti 18)
    e del corpo basso di Corso Aldo Moro 6 dai rispettivi isolati monolitici OSM/Overture.
    Elimina la finta chiesa w411148157 unendola alla torre di Corso Aldo Moro."""
    # 1. Corso Aldo Moro: isolato w/r6148683 (civici 6–14) + finta chiesa w411148157
    b_rel = next((b for b in buildings if b['poly'].area > 4000 and 350 < b['poly'].centroid.x < 380), None)
    b_ch = next((b for b in buildings if b.get('osm') == 411148157), None)
    if b_rel and b_ch:
        buildings = [b for b in buildings if b is not b_rel and b is not b_ch]
        isolato = b_rel['poly'].union(b_ch['poly'])
        # Taglio della torre (civico 8): ricalca i vertici fino al passaggio cortilizio
        cut_torre = Polygon([
            (300, 355),
            (375.1, 355),
            (375.1, 391.35),
            (371.67, 392.82),
            (352.91, 396.59),
            (300, 396.59),
        ])
        box_scuola = box(300, 300, 420, 355)
        p_scuola = isolato.intersection(box_scuola)
        p_torre = isolato.intersection(cut_torre)
        p_nord = isolato.difference(box_scuola).difference(cut_torre)
        buildings.append({'poly': p_scuola, 'kind': KIND['apartments'], 'cls': 'apartments', 'name': None, 'height': None, 'level': 0, 'osm': None})
        buildings.append({'poly': p_torre, 'kind': KIND['apartments'], 'cls': 'apartments', 'name': None, 'height': None, 'level': 0, 'osm': None})
        buildings.append({'poly': p_nord, 'kind': KIND['apartments'], 'cls': 'apartments', 'name': None, 'height': None, 'level': 0, 'osm': None})
        print(f'  blocco 4.8a: isolato Corso Aldo Moro tagliato in 3 edifici (civico 6 {p_scuola.area:.0f} m², torre {p_torre.area:.0f} m², cortina nord {p_nord.area:.0f} m²)')

    # 2. Via Matteotti: isolato r6148644 (civici 14–18)
    p_mat_pt = Point(241.4, -7.2)
    b_mat = next((b for b in buildings if b['poly'].contains(p_mat_pt)), None)
    if b_mat:
        buildings = [b for b in buildings if b is not b_mat]
        box_torre_mat = box(200, -30, 252, 20)
        p_torre_mat = b_mat['poly'].intersection(box_torre_mat)
        p_est_mat = b_mat['poly'].difference(box_torre_mat)
        buildings.append({'poly': p_torre_mat, 'kind': KIND['apartments'], 'cls': 'apartments', 'name': None, 'height': None, 'level': 0, 'osm': None})
        buildings.append({'poly': p_est_mat, 'kind': KIND['apartments'], 'cls': 'apartments', 'name': None, 'height': None, 'level': 0, 'osm': None})
        print(f'  blocco 4.8a: isolato Via Matteotti tagliato in 2 edifici (torre {p_torre_mat.area:.0f} m², palazzina est {p_est_mat.area:.0f} m²)')

    # Blocco 4.8b: separazione sovrapposizioni tra isolati anonimi Overture ed edifici OSM dettagliati
    anon = [b for b in buildings if b.get('osm') is None]
    osm_b = [b for b in buildings if b.get('osm') is not None]
    for a in anon:
        cov = [b for b in osm_b if a['poly'].intersection(b['poly']).area > 0.5 * b['poly'].area]
        if cov:
            diff = a['poly'].difference(unary_union([b['poly'] for b in cov]))
            if not diff.is_empty:
                polys = [diff] if diff.geom_type == 'Polygon' else [p for p in getattr(diff, 'geoms', []) if p.geom_type == 'Polygon' and p.area >= 8]
                if polys:
                    a['poly'] = polys[0]
                    for p_extra in polys[1:]:
                        buildings.append({'poly': p_extra, 'kind': a['kind'], 'cls': a.get('cls'), 'name': a.get('name'), 'height': a.get('height'), 'level': a.get('level'), 'osm': a.get('osm')})

    return buildings


CASE_ROSA = 'Case rosa'
# Tra Via Guardialto (SP201) e Via Guardialto Piccolo, dove si separano (indicazione del committente)
CASE_ROSA_ZONE = [(1142, -177), (1301, -295), (1470, -500), (1360, -250), (1323, -193), (1146, -155)]


# Edifici OSM delle zone a scala reale del bosco: nome, tipo (9 = tetto a capanna in coppi) e altezza.
BOSCO_EDIFICI = {411141350: ('Area Quercus', 9, 4.6),           # ristorante (amenity=restaurant n11092432410), tetto rosso
                 411142982: ('Vivaio forestale', 9, 4.8),       # edificio lungo col tetto di coppi (satellite)
                 411148672: ('Base Scout Gravina 1', 9, 3.8)}


def bosco_buildings(elements):
    """Edifici OSM attorno all'area Quercus e al vivaio, portati nel diorama (zone a scala reale)."""
    anchors = bosco_chain()[3]
    out = []
    for el in elements:
        t = el.get('tags') or {}
        if el.get('type') != 'way' or 'building' not in t or not el.get('geometry'):
            continue
        real = [to_local(g['lon'], g['lat']) for g in el['geometry']]
        c = Polygon(real).centroid
        if not (inside((c.x, c.y), ZONA_Q) or inside((c.x, c.y), ZONA_V)):
            continue
        poly = Polygon([bosco_map(q, anchors, (c.x, c.y)) for q in real]).buffer(0).simplify(0.3)
        name, kind, h = BOSCO_EDIFICI.get(el['id'], (None, KIND['shed'] if t['building'] in ('shed', 'roof') else KIND['house'], 3.4))
        out.append({'poly': poly, 'kind': kind, 'cls': t['building'], 'name': name, 'height': h, 'level': 0})
    print(f'  bosco: {len(out)} edifici OSM attorno all\'area Quercus e al vivaio')
    return out


def bosco_features(elements):
    """Campi, tribuna, parcheggio, vasche (OSM) e punti senza dati (BOSCO_PUNTI), in metri del diorama: GEO.bosco."""
    anchors = bosco_chain()[3]
    m = lambda q: bosco_map(q, anchors)
    geo = {el['id']: [to_local(g['lon'], g['lat']) for g in el['geometry']] for el in elements if el.get('type') == 'way' and el.get('geometry')}

    def ring(wid):
        c = Polygon(geo[wid]).centroid.coords[0]
        return flat([bosco_map(q, anchors, c) for q in geo[wid][:-1]])
    inner = shapely.union_all([box(z[0], z[2], z[1], z[3]) for z in BOSCHI]).buffer(-6, join_style='mitre')
    fits = lambda f: inner.contains(Polygon(list(zip(f[::2], f[1::2]))))
    # tre campi: in OSM tutti «tennis»; secondo GravinaLife (2021) due da calcetto e uno da tennis,
    # e dal satellite quello da tennis (verde, con le righe) è il centrale, w1195121475.
    out = {'campi': [[0 if w == 1195121475 else 1, ring(w)] for w in (1195121473, 1195121475, 1195121476)],
           'tribuna': ring(1195121474), 'parcheggio': ring(477738793), 'vasche': [f for f in (ring(w) for w in (411138854, 411138897, 411139081)) if fits(f)]}
    # Il parcheggio «Terra Rossa» è 700 m più giù lungo la strada: col tracciato compresso finirebbe sui
    # campi. Resta a lato della strada, ritagliato fuori dall'area dei campi. (Blocco M1: il maneggio
    # non c'è, lo ha detto il committente il 01/10/2026; il parcheggio resta com'era.)
    busy = MultiPoint([p for _, f in out['campi'] for p in zip(f[::2], f[1::2])]).convex_hull.buffer(8).union(Point(*m(MANEGGIO_EX)).buffer(32))
    park = Polygon(list(zip(out['parcheggio'][::2], out['parcheggio'][1::2]))).buffer(0).difference(busy)
    park = max(getattr(park, 'geoms', [park]), key=lambda g: g.area)
    out['parcheggio'] = flat(park.simplify(0.5).exterior.coords[:-1])
    out['picnic'] = [round(v, 1) for v in m(BOSCO_PUNTI['picnic'])]
    e, n, ang = BOSCO_PUNTI['scritta']
    out['scritta'] = [*map(lambda v: round(v, 1), m((e, n))), ang]
    out['aiuole'] = [round(v, 1) for v in m(BOSCO_PUNTI['aiuole'])]
    out['luoghi'] = bosco_luoghi()
    out['quercus'] = [round(v, 1) for v in m((-780, -5657))]    # parco «Rifugio Bosco Difesa Grande» (OSM w477739267)
    return out


# La masseria all'ingresso del bosco (branch bosco-reale, 15/12/2026): ingombri della CTR 472012 (volo 2006), tranne il capannone
# grande a nord-est, più nuovo, preso a occhio da Earth (giugno 2024). Altezze e colori INDICATIVI (stesso scatto, dall'alto).
# [nome, tipo, altezza, sagoma in metri reali]
MASSERIA_O, MASSERIA_DIR = (-108, -4868), (-97, -167)          # dove la strada le passa accanto, e il suo verso (bordi «strada asf.»)
MASSERIA = [
    ('Masseria', 'villa', 6.4, [(-49, -4866), (-52, -4877), (-84, -4866), (-81, -4856)]),
    ('Capannone della masseria', 'industry', 4.8, [(-34, -4902), (-36, -4908), (-62, -4899), (-60, -4893)]),
    ('Capannone della masseria', 'shed', 4.2, [(-14, -4904), (-18, -4914), (-36, -4908), (-34, -4902), (-33, -4897)]),
    ('Capannone della masseria', 'industry', 5.6, [(-30, -4864), (-19, -4834), (-4, -4840), (-15, -4870)]),
    ('Masseria a corte', 'house', 6.2, [(-123, -4846), (-136, -4846), (-136.5, -4830), (-123, -4829)]),
    ('Masseria a corte', 'house', 6, [(-189, -4881), (-195, -4875), (-201, -4880), (-205, -4876), (-194, -4865), (-184, -4876)]),
]
MASSERIA_SPIAZZI = [                          # [tipo del suolo, contorno]: 9 terra battuta, 10 prato, 3 uliveto (accorciato: nel vero arriva a 160 m)
    (9, [(-107, -4873), (-76, -4839), (-31, -4860), (-30, -4853), (-19, -4830), (0, -4838), (-1, -4861), (-12, -4899), (-9, -4912), (-18, -4916), (-60, -4901)]),
    (10, [(-112, -4866), (-78, -4829), (-92, -4812), (-137, -4808), (-138, -4850), (-194, -4848), (-210, -4872), (-209, -4893), (-165, -4892), (-141, -4884), (-124, -4864)]),
    (9, [(-118, -4856), (-122, -4848), (-122, -4808), (-137, -4808), (-138, -4850), (-128, -4862)]),
    (9, [(-175, -4889), (-188, -4881), (-201, -4880), (-206, -4875), (-200, -4868), (-180, -4872)]),
    (9, [(-106, -4886), (-64, -4898), (-82, -4934), (-125, -4921)]),
    (3, [(-120, -4878), (-150, -4897), (-195, -4900), (-200, -4925), (-160, -4950)]),
]
# Torrente Pentecchia: passa sotto la strada fra la provinciale e la masseria (Earth, scatti 10 e 12 del 15/12/2026). Nel paesaggio
# compresso il punto di passaggio è quello vero ridotto come la strada; l'andamento ai lati e la larghezza della fascia sono INDICATIVI.
PENTECCHIA = [(-119, -1392), (-60, -1418), (10, -1432), (80, -1458), (150, -1456), (225, -1480), (290, -1492), (345, -1522), (377, -1545), (430, -1528), (480, -1536), (540, -1512), (599, -1520)]
BOSCO_SUOLI = ((-120, 600, -1884, -1390), (-665, -150, -2417, -1907))      # m del diorama: le due zone dipinte (area Quercus con la masseria, vivaio)
BOSCO_SPECIE = {'bosco di latifoglie': 0, 'bosco macchia mediterranea': 1, 'bosco di conifere': 2, 'bosco misto': 3}     # nel verso dei tipi 12


def masseria_posto():
    """Metri reali della masseria → diorama: scala reale, girata quanto basta a stare lungo la strada compressa, dove la incontra."""
    b = LineString(bosco_chain()[1])
    o = BOSCO_ROUTE[0]
    s = b.project(Point(o[0] + (MASSERIA_O[0] - o[0]) * BOSCO_SCALA, o[1] + (MASSERIA_O[1] - o[1]) * BOSCO_SCALA)) - 8
    P, p0, p1 = (b.interpolate(x).coords[0] for x in (s, s - 45, s + 35))
    g = math.atan2(p1[1] - p0[1], p1[0] - p0[0]) - math.atan2(MASSERIA_DIR[1], MASSERIA_DIR[0])
    c, z = math.cos(g), math.sin(g)
    return lambda q: (P[0] + (q[0] - MASSERIA_O[0]) * c - (q[1] - MASSERIA_O[1]) * z, P[1] + (q[0] - MASSERIA_O[0]) * z + (q[1] - MASSERIA_O[1]) * c)


def masseria_edifici(edges):
    """Gli edifici della masseria, già nel diorama: in fondo all'elenco, così gli altri tengono il loro aspetto."""
    m, out = masseria_posto(), []
    vie = shapely.union_all([LineString(e['poly']).buffer(5) for e in edges if LineString(e['poly']).distance(Point(*m(MASSERIA_O))) < 200])
    for nome, tipo, h, sagoma in MASSERIA:
        p = Polygon([m(q) for q in sagoma]).buffer(0)
        if p.intersects(vie):
            print(f'  ATTENZIONE: {nome} tocca la strada')
            continue
        out.append({'poly': p, 'kind': CITY_KIND[tipo], 'cls': tipo, 'name': nome, 'height': h, 'level': 0})
    print(f'  masseria: {len(out)} edifici lungo la strada del bosco, attorno a ({m(MASSERIA_O)[0]:.0f}, {m(MASSERIA_O)[1]:.0f})')
    return out


def bosco_ctr():
    """Boschi, colture, sterrati e incolti della CTR nelle due zone reali, in metri del diorama: {zona: [[tipo, verso, poligono]…]}."""
    from ctr_puglia import ctr_layer
    if bosco_ctr.fatto is not None:
        return bosco_ctr.fatto
    zips, anchors, out = fogli_puglia.zip_ctr(fogli_puglia.BOSCO), bosco_chain()[3], {}
    if not zips:
        return {}
    for key, zona in (('Q', ZONA_Q), ('V', ZONA_V)):
        A, d = anchors[key]
        Z, L = box(zona[0], zona[2], zona[1], zona[3]), []
        pezzi = lambda g: [x for x in getattr(g, 'geoms', [g]) if x.geom_type == 'Polygon']

        def metti(tipo, ang, g, minimo=60):
            for x in pezzi(g.intersection(Z)):
                x = x.simplify(0.5)
                if x.area >= minimo and x.geom_type == 'Polygon':
                    L.append([tipo, ang, shapely.affinity.translate(x, d[0] - A[0], d[1] - A[1])])
        for descr, tipo in [*CAMPI_TIPI.items(), *((k, 12) for k in BOSCO_SPECIE)]:
            for r in ctr_layer(zips, 'pol', descr):
                if len(r) < 4 or not LineString(r).intersects(Z):
                    continue
                p = Polygon(r).buffer(0)
                c = list(p.minimum_rotated_rectangle.exterior.coords)
                a, b = max(zip(c, c[1:]), key=lambda s: math.dist(*s))
                ang = BOSCO_SPECIE[descr] if tipo == 12 else round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))) % 180
                metti(0 if shapely.is_ccw(shapely.linearrings(r)) else tipo, ang, p)
        L.sort(key=lambda c: -c[2].area)
        # gli sterrati: la CTR ne dà i due bordi, la striscia è ciò che sta in mezzo
        bordi = shapely.union_all([LineString(r) for x in ('strada non asf. rappresentabile', 'strada non asf. non rappres.') for r in ctr_layer(zips, 'lin', x)
                                   if len(r) > 1 and LineString(r).intersects(Z)])
        metti(9, 0, bordi.buffer(2.8).buffer(-2.0), 40)
        out[key] = L
    bosco_ctr.fatto = out
    return out


bosco_ctr.fatto = None
# L'area Quercus nel vero (metri reali; CTR 472012 e scatti 1–9 del 15/12/2026)
QUERCUS_PRATO = [(-763, -5685), (-760, -5680), (-759, -5676), (-760, -5672), (-764, -5666), (-752, -5663), (-752, -5658), (-773, -5637), (-771, -5636), (-760, -5624),
                 (-746, -5612), (-741, -5607), (-730, -5602), (-726, -5604), (-723, -5612), (-722, -5620), (-723, -5641), (-718, -5652), (-720, -5656), (-750, -5684), (-756, -5687)]
QUERCUS_GHIAIA = [(-748, -5663), (-749, -5657), (-769, -5637), (-757, -5625), (-744, -5614), (-734, -5607), (-729, -5608), (-727, -5614), (-727, -5642), (-723, -5652), (-736, -5664)]
QUERCUS_PISTA = [(-764, -5665), (-774, -5657), (-777, -5653), (-778, -5649), (-777, -5644), (-773, -5639), (-762, -5650), (-756, -5656), (-753, -5659), (-753, -5662), (-756, -5664)]
QUERCUS_CORTE = [(-769, -5671), (-770, -5682), (-777, -5690), (-797, -5708), (-824, -5679), (-809, -5665), (-797, -5655), (-784, -5652), (-776, -5661)]
QUERCUS_MURI = [[(-803, -5649), (-797, -5655), (-808, -5664), (-825, -5678), (-818, -5686), (-798, -5709)], [(-855, -5703), (-828, -5679), (-800, -5711)]]
QUERCUS_SIEPI = [[(-771.5, -5638), (-759, -5626), (-746, -5614.5), (-735, -5607)], [(-751, -5664.5), (-758, -5668), (-758, -5679), (-761.5, -5685)],
                 [(-800, -5711), (-826, -5735), (-828, -5735), (-855, -5703)]]
QUERCUS_ALBERI = [(-799, -5697), (-780, -5682), (-765, -5634), (-754, -5624), (-746, -5615), (-735, -5609), (-763, -5603), (-748, -5596), (-741, -5595)]     # «albero isolato»


def bosco_suoli(edges):
    """GEO.campi del bosco: le due zone coi suoli veri (CTR), l'area Quercus, la masseria e la fascia verde del torrente."""
    ctr = bosco_ctr()
    if not ctr:
        return []
    anchors, m = bosco_chain()[3], masseria_posto()
    q = lambda P: Polygon([bosco_map(x, anchors, (-785, -5650)) for x in P]).buffer(0)
    Q = ctr['Q'] + [[10, 0, q(QUERCUS_PRATO)], [8, 0, q(QUERCUS_GHIAIA).union(q(QUERCUS_PISTA)).buffer(6).buffer(-5)], [8, 0, q(QUERCUS_CORTE)], [11, 0, q(QUERCUS_PISTA)]]
    Q = [[13, 0, LineString(PENTECCHIA).buffer(8)]] + Q + [[t, round(math.degrees(math.atan2(*reversed([b - a for a, b in zip(m((0, 0)), m((0.94, -0.34)))])))) % 180 if t == 3 else 0,
                                                          Polygon([m(x) for x in P]).buffer(0)] for t, P in MASSERIA_SPIAZZI]
    # prato dell'area pic-nic e della scritta (committente; la CTR del 2006 ci vede ancora bosco), senza toccare strade e campi
    prato = [Point(*bosco_map(BOSCO_PUNTI[k][:2], anchors)).buffer(r) for k, r in (('picnic', 34), ('scritta', 20))]
    prato = shapely.union_all(prato).intersection(shapely.union_all([p for k, _, p in ctr['V'] if k == 12])).buffer(-0.5)
    V = ctr['V'] + [[10, 0, p.simplify(0.8)] for p in getattr(prato, 'geoms', [prato]) if p.area > 100]
    for L in (Q, V):
        print(f'  suoli del bosco: {len(L)} poligoni, {sum(len(c[2].exterior.coords) for c in L)} vertici')
    return [(BOSCO_SUOLI[0], Q), (BOSCO_SUOLI[1], V)]


def bosco_luoghi():
    """Linee e punti dell'area Quercus e della masseria per src/luoghi-bosco.js, in metri del diorama."""
    anchors, m = bosco_chain()[3], masseria_posto()
    q = lambda x: bosco_map(x, anchors, (-785, -5650))
    F = lambda f, P: flat([f(x) for x in P])
    u = [b - a for a, b in zip(m((0, 0)), m((1, 0)))]
    return {'muri': [F(q, P) for P in QUERCUS_MURI], 'siepi': [F(q, P) for P in QUERCUS_SIEPI], 'alberi': F(q, QUERCUS_ALBERI), 'pista': F(q, QUERCUS_PISTA),
            'masseria': {'o': [round(v, 1) for v in m(MASSERIA_O)], 'ang': round(math.degrees(math.atan2(u[1], u[0])), 1),
                         'cipressi': [F(m, P) for P in ([(-192, -4846), (-139, -4853)], [(-210, -4872), (-194, -4848)], [(-139, -4806), (-100, -4810)], [(-143, -4880), (-163, -4890), (-200, -4892)])],
                         'muri': [F(m, P) for P in ([(-78, -4838), (-72, -4838), (-34, -4857)], [(0, -4840), (-1, -4861), (-12, -4897)], [(-123, -4828), (-123, -4809), (-137, -4809), (-137, -4829)])]},
            'torrente': flat(PENTECCHIA)}


def bosco_cover(grid, E, N, elements):
    """
    Uso del suolo nelle zolle del bosco: querce dove il punto reale corrispondente sta nel poligono OSM
    del Bosco Difesa Grande (w330074271) o del Bosco di Gravina (w330074290), campi altrove; alberi
    bruciati dove li mostra il satellite; radure attorno all'area Quercus e al vivaio; lungo i sentieri
    «fitto» (niente alberi dei riquadri: lì c'è il bosco istanziato del diorama).
    """
    a, b, c, anchors = bosco_chain()
    woods = [Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']]).buffer(0)
             for el in elements if el.get('type') == 'way' and el['id'] in (330074271, 330074290)]
    wood = shapely.union_all(woods) if woods else None
    route_d, route_r = [], []
    o = BOSCO_ROUTE[0]
    for q in BOSCO_ROUTE[:QUERCUS_A + 1]:                     # provinciale e strada compressa: vertici reali e nel diorama
        route_r.append(q); route_d.append((o[0] + (q[0] - o[0]) * BOSCO_SCALA, o[1] + (q[1] - o[1]) * BOSCO_SCALA))
    for q in VIVAIO_ROUTE[:VIVAIO_REAL + 1]:
        route_r.append(q); route_d.append(bosco_map(q, anchors) if inside(q, ZONA_Q) else
                                          (anchors['J'][0] + (q[0] - BOSCO_J[0]) * BOSCO_SCALA, anchors['J'][1] + (q[1] - BOSCO_J[1]) * BOSCO_SCALA))
    route_d = np.array(route_d)
    anc = {'Q': anchors['Q'], 'V': anchors['V']}
    feats = bosco_features(elements)
    clear_q = MultiPoint([tuple(p) for f in [feats['tribuna'], *[r for _, r in feats['campi']]] for p in zip(f[::2], f[1::2])]).convex_hull.buffer(14)
    clear_q = clear_q.union(Point(*feats['quercus']).buffer(24))
    park = Polygon(list(zip(feats['parcheggio'][::2], feats['parcheggio'][1::2])))
    # blocco M2: niente alberi nelle vasche del vivaio (e un poco attorno)
    clear_q = clear_q.union(shapely.union_all([Polygon(list(zip(f[::2], f[1::2]))).buffer(6) for f in feats['vasche']]))
    clear_v = Point(*feats['picnic']).buffer(40).union(Point(*feats['scritta'][:2]).buffer(24))   # area pic-nic: prato senza alberi dei riquadri
    paths_d = [LineString(e['poly']) for e in bosco_ways(elements, anchors, {}) + bosco_ways(
        elements, anchors, {}, VIVAIO_ANELLO, VIVAIO_ROUTE[-1], 'bosco:vivaio', None, 'v') if e['walk']]
    near_path = shapely.union_all([p.buffer(42) for p in paths_d]) if paths_d else None
    burned = [box(x0, y0, x1, y1) for x0, x1, y0, y1 in BOSCO_BRUCIATO]
    counts = collections.Counter()
    # nelle due zone reali il margine del bosco è quello della CTR (boschi e colture veri), non il poligono largo di OSM
    veri = {k: [shapely.union_all([p for t, _, p in L if t in tipi]) for tipi in ((12,), (1, 2, 4, 9), (3,))] for k, L in bosco_ctr().items()}
    for g in (x for v in veri.values() for x in v):
        shapely.prepare(g)
    for j, n in enumerate(N):
        for i, e in enumerate(E):
            if not any(inside((e, n), z) for z in BOSCHI):
                continue
            r = bosco_real((e, n), anc, route_d, route_r)
            pt = Point(r)
            code = COVER['querce'] if wood is not None and wood.contains(pt) else COVER['campo']
            if code == COVER['querce'] and any(bx.contains(pt) for bx in burned):
                code = COVER['bruciato']
            d = Point(e, n)
            vero = next((v for k, v in veri.items() if inside(r, ZONA_Q if k == 'Q' else ZONA_V)), None)
            if vero is not None and code != COVER['bruciato']:
                code = COVER['querce'] if vero[0].contains(d) else COVER['uliveto'] if vero[2].contains(d) else COVER['campo'] if vero[1].contains(d) else code
            if code not in (COVER['campo'], COVER['uliveto']) and near_path is not None and near_path.contains(d):
                code = COVER['fitto']
            if clear_q.contains(d) or park.contains(d) or clear_v.contains(d):
                code = COVER['cava'] if park.contains(d) else COVER['sport']      # radure (prato) e parcheggio sterrato
            grid[j, i] = code
            counts[code] += 1
    inv = {v: k for k, v in COVER.items()}
    print('  bosco, uso del suolo:', ', '.join(f'{inv[k]} {v}' for k, v in counts.most_common()))


# ─────────────────────────────────────────────────────────────────────────────
# Blocco M1 · il versante di Botromagno
#   In OSM, a ovest del ciglio, ci sono le sagome building=ruins degli scavi: Overture le passa
#   senza classe e il diorama le faceva diventare case e torri. Diventano rovine (GEO.botromagno),
#   con l'area degli scavi (w484764621) e un suolo di roccia lungo il ciglio. Le rovine dal lato
#   della città (i rioni) restano case come prima. Gli edifici veri del versante (il resort
#   Madonna della Stella e i suoi corpi) restano a uno o due piani, con i coppi.
# ─────────────────────────────────────────────────────────────────────────────
ROVINE_OVERPASS = """[out:json][timeout:120];
(way["building"="ruins"](40.79,16.39,40.85,16.46);way(484764621););out tags geom;"""
SCAVI = 484764621                          # «Scavi archeologici di Botromagno» (historic=archaeological_site, Q111644781)
ROCCIA_N = (250, 720)                      # tratto del ciglio ovest col suolo di roccia: dalla Madonna della Stella agli scavi
ROCCIA_LARGA = 30                          # m oltre il ciglio


def west_side(river):
    """
    Il lato di Botromagno: tutto ciò che sta a ovest del torrente. Il piano diceva «a ovest del ciglio
    ovest», ma tre rovine OSM stanno nella scarpata sotto il ciglio, dal lato di Botromagno, e il
    diorama le faceva diventare torri sottili: vale tutta la sponda (scelta più fedele ai dati).
    """
    pts = list(river.coords)
    if pts[0][1] > pts[-1][1]:
        pts = pts[::-1]
    ovest = AREA[0] - 50
    pts = [p for p in pts if p[0] > AREA[0] - 200.5]      # senza il tratto a monte, nella zolla nord-ovest
    return Polygon(pts + [(ovest, pts[-1][1] + 50), (ovest, pts[0][1] - 50)]).buffer(0)


def botromagno(elements, river, west_rim, buildings):
    """Rovine sul lato di Botromagno (tolte da Overture), area degli scavi e fascia di roccia: GEO.botromagno."""
    side = west_side(river)
    ruins = []
    scavi = None
    for el in elements:
        if el.get('type') != 'way' or not el.get('geometry'):
            continue
        p = Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']]).buffer(0)
        if el['id'] == SCAVI:
            scavi = p
        elif (el.get('tags') or {}).get('building') == 'ruins' and side.contains(p.centroid) and CITY_ZONE.contains(p.centroid):
            ruins.append(p.simplify(0.15))
    tree = STRtree(ruins)
    keep, gone = [], 0
    for b in buildings:
        hit = [ruins[i] for i in tree.query(b['poly'])]
        if any(b['poly'].intersection(r).area > 0.5 * min(b['poly'].area, r.area) for r in hit):
            gone += 1
            continue
        keep.append(b)
    rim = LineString(west_rim)
    part = [p for p in west_rim if ROCCIA_N[0] <= p[1] <= ROCCIA_N[1]]
    band = LineString(part).buffer(ROCCIA_LARGA, single_sided=True) if len(part) > 1 else Polygon()
    if band.intersection(side).area < 0.5 * band.area:     # il lato giusto è quello di Botromagno
        band = LineString(part).buffer(-ROCCIA_LARGA, single_sided=True)
    rock = band.union(scavi) if scavi is not None else band
    print(f'  Botromagno: {len(ruins)} rovine dal lato di Botromagno ({gone} edifici di Overture tolti), '
          f'area degli scavi {scavi.area if scavi is not None else 0:.0f} m², roccia {rock.area:.0f} m²')
    return keep, {'ruins': ruins, 'scavi': scavi, 'rock': rock, 'side': side, 'rim': rim}


def versante(old, bot):
    """Edifici del centro storico sul versante di Botromagno: un piano, muri chiari e coppi (KIND rurale)."""
    count = 0
    for b in old:
        c = b['poly'].centroid
        if not bot['side'].contains(c) or b['kind'] in (KIND['church'], KIND['cathedral']) or b['name']:
            continue
        b['kind'] = KIND['rurale']
        b['height'] = 4.6 if b['poly'].area > 300 else 3.9    # il resort è a un piano, coi soffitti alti (foto sferica su Google Maps)
        count += 1
    print(f'  versante di Botromagno: {count} edifici a un piano')


# ─────────────────────────────────────────────────────────────────────────────
# Blocco N2b · ruderi urbani e piani veri delle case del centro storico
#   Fino a N2b i `building=ruins` OSM sul lato della città restavano case di 1–5 piani, e i piani li decideva il
#   diorama a caso. Ora i ruderi sono un tipo a sé (KIND['rudere']: muri crollati, senza tetto; `height` è l'altezza
#   dei muri più alti rimasti in piedi) e i piani delle case vengono da una tabella con la fonte, rilevata su
#   Street View (solo come riferimento visivo: la sagoma resta quella di OSM e Overture). Dove non c'è una riga
#   resta la regola di Buildings.height in index.html.
# ─────────────────────────────────────────────────────────────────────────────
RUDERI_ALTEZZA = 4.5           # m: i muri più alti rimasti in piedi (due piani al massimo, come nella foto a 360° «Chiesa Rupestre di San Basilio», lug 2022)
RUDERI_BASSI = 0.6             # m: nel cono di vista dalla ringhiera della Cattedrale verso il ponte i ruderi sono bassi
VISTA_PONTE = ((-27.4, 19.0), (-24.0, 297.0), 12.0)   # belvedere OSM n3348673132, testata del ponte, mezzo angolo in gradi
FLOOR_H = 3.3                  # m per piano (CONFIG.buildings.floorHeight), più 0,6 m di parapetto: come reliable_height()


def ruderi(old, elements):
    """Gli edifici del centro storico che OSM segna `building=ruins` (id nel record_id di Overture) diventano ruderi."""
    ids = {el['id'] for el in elements if el.get('type') == 'way' and (el.get('tags') or {}).get('building') == 'ruins'}
    (e0, n0), (e1, n1), half = VISTA_PONTE
    az = math.atan2(e1 - e0, n1 - n0)
    cono = Polygon([(e0, n0)] + [(e0 + math.sin(az + s * math.radians(half)) * 160, n0 + math.cos(az + s * math.radians(half)) * 160) for s in (-1, 1)])
    count = low = 0
    for b in old:
        if b.get('osm') not in ids:
            continue
        b['kind'] = KIND['rudere']
        b['name'] = None
        bassi = cono.intersects(b['poly'])
        b['height'] = RUDERI_BASSI if bassi else RUDERI_ALTEZZA
        count += 1
        low += bassi
    print(f'  ruderi urbani: {count} (di cui {low} bassi nel cono di vista verso il ponte)')


# Piani verificati: (fonte, [(id OSM o None, est, nord, piani), ...]). Il punto (est, nord) sta dentro la sagoma
# dell'edificio (serve dove Overture non ha l'id OSM); l'id, se c'è, controlla che sia lo stesso edificio.
# Piani contati come livelli (piano terra compreso); un numero negativo vuol dire «almeno» (la cima della facciata
# esce dall'inquadratura). Le righe si aggiungono man mano che si guardano le vie.
LIVELLI = [
    # @@LIVELLI-INIZIO@@
    ('Street View, Via San Giovanni Evangelista 11 e 16, Via Donato Cristiani 8, Via Santa Sofia 19 e 45 (apr–ott 2025)', [
        (None, 74.5, 291.7, 3),
        (None, 86.4, 262.8, -3),
        (None, 69.7, 208.0, -3),
        (None, 33.8, 203.7, -3),
        (411142139, 44.4, 191.5, 3),
        (411147101, 57.8, 184.0, -3),
        (None, 116.4, 173.4, -3),
        (None, 143.0, 181.9, -3),
        (None, 174.4, 243.8, -3),
        (None, 142.4, 269.3, 3),
        (None, 154.5, 293.0, 2),
    ]),
    ('Street View, Via Michelangelo Calderoni 24–28 (ott 2025) e foto a 360° «Chiesa Rupestre di San Basilio» (lug 2022)', [
        (411149194, 34.8, 97.1, 3),
        (411139348, 28.4, 88.6, 2),
        (411139299, 40.1, 76.3, 2),
        (411146635, 45.4, 82.6, 1),
        (411139933, 60.2, 61.7, 3),
    ]),
    ('Street View, Via Michelangelo Calderoni 4–16 e 36 (ott 2025)', [
        (None, 68.3, 106.7, 4),
        (None, 19.5, 122.3, 3),
        (None, 108.3, 96.5, 3),
        (411139231, 91.7, 71.8, 3),
        (411139681, 128.7, 54.3, 3),
        (None, 167.6, 91.8, 4),
    ]),
    ("Street View, Via Civita 16, Piazza Benedetto XIII 13, Via Abbrazzo D'Ales 22 e 23, Via Matteotti 3 e 15 (mag–ott 2025; Via D'Ales 23: ago 2012)", [
        (411147393, 122.9, 45.0, -3),
        (411140001, 123.7, 30.5, -3),
        (385177560, 2.7, -38.1, 3),
        (385177548, 0.4, -29.8, -3),
        (385174937, -5.6, -23.3, -3),
        (385174945, 60.7, 4.0, 3),
        (385174946, 76.5, 1.9, 3),
        (385225790, 187.2, -27.0, -3),
        (385225787, 162.2, -20.8, -3),
        (385225788, 170.5, -20.6, -3),
        (385225786, 198.7, -3.6, 4),
        (385225782, 163.9, -3.6, -3),
        (385225781, 148.3, 25.3, -3),
        (None, 189.3, 85.5, -3),
    ]),
    ('Street View, Piazza Benedetto XIII 32, Via Guglielmo Marconi 21 (ott 2025)', [
        (None, 95.5, 5.8, 3),
        (385174942, 92.8, -26.6, -3),
        (385225807, 104.4, -84.0, -3),
    ]),
    ('Street View, Piazza Giuseppe Pellicciari 20 (ott 2025)', [
        (385177554, 80.1, -89.1, 4),
        (385225811, 103.4, -101.1, -3),
        (385177553, 84.9, -114.6, 3),
    ]),
    ("Street View, Viale Orsini 17, Via Angelo Raffaele Corrado 28 e 47, Via Nunzio Ingannamorte 14, Via Libertà 9, Via Pasquale Cassese 2, piazzetta all'incrocio con Via Matteotti (apr–ott 2025)", [
        (385225794, 162.2, -116.4, -3),
        (385225817, 145.3, -105.4, -3),
        (385225800, 175.6, -87.5, -3),
        (None, 150.4, -70.9, -3),
        (411140043, 244.0, -64.9, 3),
        (385177550, 271.3, -68.8, 3),
        (385225744, 223.2, -92.8, 2),
        (385225750, 299.7, -54.5, -4),
        (385402859, 292.6, 13.6, -3),
        (385225778, 240.0, 18.9, -4),
        (385402860, 285.6, 11.3, -4),
        (385402865, 274.9, 21.1, 3),
        (385402876, 202.4, 36.7, -3),
        (385402897, 192.6, 34.8, -3),
    ]),
    ('Street View, Via Nunzio Ingannamorte 3 e 14, Via Matteotti 18, Via Angelo Raffaele Corrado 3 e 25 (mag–ott 2025)', [
        (385225774, 181.4, -49.0, -3),
        (385225796, 199.4, -56.2, 3),
        (None, 236.9, -7.3, -4),
        (385177578, 230.5, -41.7, -3),
        (385177576, 213.9, -31.9, -3),
        (385402905, 203.5, -35.3, -4),
        (385225772, 194.9, -49.3, -3),
        (385225791, 185.6, -39.8, -3),
        (385402898, 193.6, 27.4, -3),
        (385402883, 205.5, 31.3, -3),
        (385402887, 205.2, 21.4, -3),
        (385402901, 196.0, 15.8, -3),
        (385225776, 218.9, 8.9, 3),
        (385225777, 223.8, 9.5, 3),
        (385225775, 214.3, 8.4, 3),
    ]),
    ('Street View, Via Fontana la Stella 31, Via Vittorio Veneto 18, Via Giacomo Lupi 24 (2008), Via San Nicola 16, Via Pasquale Cassese 6 (ott 2025)', [
        (385402870, 268.9, 32.1, 2),
        (385402881, 235.3, 31.0, -3),
        (385402869, 258.6, 33.5, -3),
        (385402864, 285.3, 37.7, -4),
        (385402853, 277.6, 49.4, -3),
        (None, 302.9, 87.1, -4),
        (411148511, 306.3, 119.3, 4),
        (None, 178.2, 167.7, -3),
        (411148009, 273.9, 201.7, -3),
        (None, 214.9, 317.2, -5),
    ]),
    ('Street View, Via Alcide De Gasperi 16 e 47, Corso Vittorio Emanuele 10 e 32, Corso Aldo Moro 8, Viale Orsini 69 (mag–ott 2025; blocco 4.6)', [
        (None, 371.8, -290.4, 3),          # angolo Via Firenze: palazzo dell'Ottocento a due piani alti (circa 10 m)
        (None, 388.6, -194.0, 3),          # palazzi col portale a due piani alti e tre
        (None, 266.2, -131.4, 6),          # palazzina bianca coi portici (OSM w411143607)
        (None, 366.8, -92.9, 3),           # la scuola: due piani alti sul seminterrato
        (None, 336.6, 342.4, 3),           # palazzo signorile a due piani alti, accanto alla casa rossa
        (None, 296.0, -65.0, 7),           # Viale Orsini 69, angolo Via Libertà: palazzina moderna di sette livelli
    ]),
    ('Street View, 3 Via Alessandro Manzoni (ott 2025, pano 40.8099588,16.4156852): casa di tre piani, non di quattro', [
        (None, 174.0, -820.0, 3),
    ]),
    ('Satellite e Street View, Via Alessandro Manzoni 14 (ott 2025): sotto la strada ci sono solo tettoie e la cava, nessuna palazzina', [
        (None, 196.0, -1092.0, 1),
    ]),
    ('Satellite e Street View, SP53 (ott 2025, pano 40.8083055,16.4172262): deposito e giardino, edificio basso', [
        (None, 272.0, -1025.0, 1),
    ]),
    ('Street View, Via Alessandro Manzoni 12 (ott 2025): corpo basso color crema con la porta blu', [
        (None, 200.0, -1027.0, 1),
    ]),
    # @@LIVELLI-FINE@@
    # Blocco N4b: le villette del triangolo Via Montale – Via Quasimodo – Via Betocchi (edifici della città). I livelli si
    # contano sul lato più alto della sagoma (in città il tetto sta a gMax + altezza, Tiles.placeBuildings): sul lato basso
    # si vede un livello in più, come nelle foto. Niente «almeno» per la città.
    ('Street View, Via Eugenio Montale 1–42 e «56 Via Tripoli» (ott 2025), Via A. Palazzeschi (mag 2025)', [
        (411141192, 632.3, -366.0, 3),     # nove villette a schiera: piano rialzato e due piani (quattro livelli su Via Palazzeschi)
        (411147880, 567.9, -370.2, 4),
        (411148086, 691.4, -367.1, 4),
        (411149180, 731.5, -373.1, 3),     # villette su Via Montale, quattro livelli su Piazza della Solidarietà
    ]),
    ('Street View, Piazza della Solidarietà e Via A. Palazzeschi 14–22 (mag 2025), Via Vincenzo Cardarelli 7 (mag 2025)', [
        (411146000, 765.6, -388.6, 3),
        (411148126, 604.2, -405.4, 4),
    ]),
    ('Street View, Via C. Rebora 12 (mag 2025), Via Salvatore Quasimodo 8–46 (ott 2025)', [
        (411142787, 772.5, -410.8, 3),     # quattro livelli su Via Quasimodo, più in basso
        (411148772, 739.0, -433.8, 3),
        (411142683, 665.0, -484.0, 4),
    ]),
    ('Street View, Via Giuseppe Ungaretti 1–6 e Via Gozzano 5–21 (mag e ott 2025), Via Umberto Saba 11 (mag 2025)', [
        (411149050, 714.2, -455.0, 4),
        (411148556, 692.5, -404.8, 4),
        (411144730, 668.2, -447.4, 4),
    ]),
    ('Street View, Piazza Domenico Digiesi 17, Piazza Concordia 13, Via Cesare Pavese 2, Via Vincenzo Cardarelli 18 (mag 2025)', [
        (411149110, 646.3, -434.1, 3),     # villette coi balconi verdi; ai capi palazzine di 4 livelli (VILLETTE)
        (411140288, 690.1, -466.6, 3),
        (411146069, 614.0, -442.1, 5),
        (411148728, 620.2, -434.2, 4),
    ]),
    # Blocco 4.6: isolati della città sulle vie principali (in OSM un isolato è spesso una sagoma sola): i livelli della
    # facciata sulla via, contati su Street View; dove l'isolato mescola case basse e palazzine conta la facciata più lunga.
    ('Street View, Via Tripoli 14–109 (ott 2025; blocco 4.6)', [
        (None, 358.2, -463.2, 4),
        (None, 398.7, -456.8, 5),          # Via Tripoli 3: palazzina gialla di cinque livelli
        (None, 581.0, -316.4, 4),          # Via Tripoli 56, angolo: palazzina bianca di quattro livelli
        (None, 648.4, -273.4, 5),          # Via Tripoli 83: palazzine moderne
        (None, 684.8, -248.4, 5),          # Via Tripoli 91
        (None, 427.1, -417.9, 3),          # case vecchie a tre livelli (dietro, una palazzina di cinque)
        (None, 458.0, -419.4, 3),          # Via Tripoli 29, angolo
        (None, 462.0, -393.4, 3),          # Via Tripoli 54: case in tufo di due e tre livelli
        (None, 509.9, -386.3, 4),          # Via Tripoli 33, angolo Via Trieste
        (None, 742.6, -208.7, 4),
        (None, 800.5, -170.8, 4),          # Via Tripoli 109
        (None, 828.0, -143.1, 3),          # Via Tripoli 80, angolo Via Tagliamento
        (None, 846.8, -151.5, 4),          # Via Tripoli 80, angolo opposto
    ]),
    ('Street View, Via Alcide De Gasperi 87–133 (ott 2025; blocco 4.6)', [
        (None, 267.1, -666.8, 2),          # Via De Gasperi 133: casa a due livelli
        (None, 302.3, -576.6, 3),          # Via De Gasperi 111: case in tufo a tre livelli
        (None, 311.0, -538.4, 3),
        (None, 333.3, -538.5, 4),
        (None, 335.1, -407.7, 3),          # Via De Gasperi 87: case in tufo a tre livelli
        (None, 346.9, -418.9, 2),          # di fronte: casa in tufo a due livelli
    ]),
    ('Street View, estensione completa Corso Aldo Moro, Corso Vittorio Emanuele, Piazza della Repubblica e Via Matteotti (blocco 4.8a)', [
        (None, 479.84, 784.63, 5),
        (None, 468.76, 725.16, 5),
        (None, 440.49, 664.58, 5),
        (None, 360.01, 608.93, 5),
        (None, 435.06, 596.99, 5),
        (None, 416.84, 511.77, 5),
        (411142510, 429.63, 396.57, 3),
        (411143873, 419.91, 368.63, 3),
        (None, 420.22, 285.78, 3),
        (None, 376.45, 264.22, 4),
        (411141634, 416.80, 258.95, 4),
        (None, 343.24, 231.63, 3),
        (411148383, 399.67, 231.44, 3),
        (411141097, 303.98, 225.72, 2),
        (None, 286.48, 214.43, 3),
        (411148199, 331.73, 206.37, 2),
        (411147251, 411.48, 205.41, 2),
        (411146622, 273.40, 196.50, 2),
        (411145953, 416.14, 186.46, 2),
        (None, 276.01, 183.07, 3),
        (None, 356.97, 171.61, 3),
        (411139417, 435.57, 157.23, 3),
        (411146467, 317.51, 144.14, 3),
        (411142008, 343.69, 135.00, 2),
        (None, 275.56, 132.91, 3),
        (None, 402.98, 127.10, 3),
        (None, 328.25, 92.41, 3),
        (411148669, 352.69, 91.66, 2),
        (385402850, 247.68, 84.12, 2),
        (None, 228.11, 81.35, 3),
        (411148976, 389.04, 74.43, 2),
        (385402858, 301.21, 70.79, 2),
        (411146301, 168.59, 67.19, 2),
        (385402855, 292.13, 66.30, 2),
        (385402856, 294.75, 58.70, 2),
        (385402873, 204.66, 56.20, 2),
        (385402852, 279.14, 55.71, 2),
        (411139945, 218.37, 54.38, 2),
        (385402854, 287.61, 51.34, 2),
        (385402874, 211.62, 50.54, 2),
        (385402875, 202.42, 50.12, 2),
        (385402872, 240.17, 50.03, 2),
        (None, 306.57, 49.85, 3),
        (385402871, 247.74, 49.79, 2),
        (411141491, 227.45, 48.28, 2),
        (385402878, 211.62, 45.43, 2),
        (411139576, 260.46, 44.61, 2),
        (385402879, 232.85, 44.47, 2),
        (411148409, 206.49, 41.33, 2),
        (411148896, 238.58, 39.52, 2),
        (385402877, 209.57, 37.86, 2),
        (None, 395.82, 37.55, 3),
        (385402862, 294.96, 34.34, 2),
        (385402863, 278.14, 32.64, 2),
        (385402880, 218.54, 32.36, 2),
        (None, 187.59, 31.83, 3),
        (385402896, 182.09, 29.41, 2),
        (385402885, 210.52, 28.92, 2),
        (385402868, 258.19, 25.49, 2),
        (385402890, 211.68, 21.81, 2),
        (385402866, 281.04, 21.31, 2),
        (385402899, 195.05, 20.93, 2),
        (385402867, 289.87, 20.25, 2),
        (385402892, 218.42, 19.71, 2),
        (385402894, 224.42, 19.12, 2),
        (385402891, 211.61, 16.73, 2),
        (385402861, 300.30, 15.69, 2),
        (385225780, 229.89, 14.69, 2),
        (385402893, 218.86, 13.21, 2),
        (385225779, 243.69, 12.33, 2),
        (385402888, 208.36, 10.29, 2),          # Chiesa del Gesù
        (385402903, 197.26, 10.09, 2),
        (None, 345.12, 7.54, 3),
        (385402895, 185.17, 4.14, 2),
        (385225784, 170.54, -7.09, 2),
        (411139301, 449.29, -7.50, 3),
        (385225785, 175.37, -7.85, 2),
        (385225783, 183.61, -8.27, 2),
        (385225789, 179.72, -22.95, 2),
        (385225748, 312.82, -24.62, 3),          # Palazzo Ducale Orsini
        (385225755, 344.97, -26.29, 2),
        (385225754, 337.99, -26.80, 2),
        (385225792, 171.46, -27.10, 2),
        (385402904, 202.55, -28.13, 2),
        (411148071, 313.24, -28.34, 2),
        (411140964, 352.52, -28.40, 2),
        (385225757, 376.28, -30.35, 2),
        (385225756, 364.44, -30.63, 2),
        (385225758, 382.56, -31.70, 2),
        (411139804, 144.77, -34.24, 3),
        (385225752, 326.10, -34.43, 2),
        (385225749, 303.31, -35.36, 3),
        (385177552, 276.36, -37.07, 3),
        (385225759, 384.37, -37.26, 2),
        (411140039, 171.66, -38.77, 3),
        (385402906, 202.21, -38.94, 2),
        (385225760, 366.86, -40.04, 2),
        (385177580, 255.96, -40.43, 3),
        (385402907, 200.62, -42.62, 2),
        (385225753, 320.86, -44.14, 2),
        (385225764, 343.03, -44.42, 2),
        (385225773, 181.64, -44.84, 2),
        (411139334, 446.47, -44.91, 3),
        (385225771, 338.90, -45.93, 2),
        (385225763, 353.64, -46.77, 2),
        (385225770, 334.44, -48.32, 2),
        (385225769, 327.96, -51.06, 2),
        (411140015, 216.81, -51.40, 3),
        (385225765, 343.12, -51.60, 2),
        (385225768, 335.02, -54.33, 2),
        (411143718, 394.15, -54.79, 2),
        (385225798, 205.63, -55.83, 2),
        (385225766, 319.57, -55.94, 2),
        (385225767, 328.33, -56.23, 2),
        (385225761, 310.19, -57.62, 2),
        (385225793, 173.22, -63.21, 2),
        (385225762, 307.14, -64.50, 2),
        (385225797, 204.35, -66.92, 2),
        (411145545, 222.25, -70.32, 2),
        (411138843, 194.21, -72.88, 2),          # Chiesa Madonna dell'Addolorata
        (385225799, 177.93, -76.63, 2),
        (411139291, 328.63, -77.38, 2),
        (411149158, 204.60, -79.22, 2),
        (385225747, 262.71, -79.99, 2),
        (385402908, 196.09, -80.57, 2),
        (385225746, 256.64, -81.65, 2),
        (385225804, 186.24, -83.66, 2),
        (385225745, 238.54, -89.27, 2),
        (None, 417.20, -91.69, 4),
        (385225801, 166.59, -100.85, 2),
        (385225803, 180.81, -102.16, 2),
        (385225802, 189.09, -103.61, 2),
        (411140132, 370.43, -109.85, 2),
        (411145000, 278.78, -128.11, 2),
        (None, 375.60, -141.43, 3),          # Ufficio Postale Centrale
        (None, 291.68, -143.47, 3),          # San Giovanni Bosco
    ]),
    ('Street View e rilievi, estensione centro storico: Piaggio, Fondovito, Civita, Giudecca (blocco 4.8b)', [
        (411140067, 190.73, 511.85, 2),
        (None, 359.77, 507.70, 3),
        (None, 279.01, 497.67, 3),
        (411147914, 141.34, 474.99, 2),
        (411139137, 168.02, 461.60, 3),
        (411147651, 174.05, 433.11, 1),
        (None, 192.99, 422.52, 3),
        (None, 235.58, 417.52, 3),
        (None, 329.80, 402.85, 3),
        (411147903, 264.93, 384.26, 3),
        (411145339, 192.49, 372.37, 1),
        (411139665, 147.16, 371.56, 3),
        (411142349, 284.72, 370.71, 2),
        (411141126, 448.21, 359.98, 3),
        (411139741, 237.11, 353.27, 3),
        (411142412, 114.94, 350.81, 2),
        (None, 163.80, 350.51, 3),
        (411144844, 90.30, 347.69, 1),
        (411139187, 83.85, 336.23, 2),
        (411139563, 269.62, 332.49, 3),
        (411146054, 241.60, 332.16, 2),
        (411148328, 46.90, 296.18, 1),
        (411140534, 245.62, 292.96, 1),
        (None, 279.28, 289.94, 3),
        (411142805, 46.58, 288.69, 1),
        (411146694, 52.02, 284.29, 2),
        (411139386, 84.08, 282.00, 2),
        (411140956, -81.32, 278.66, 1),          # Chiesa Rupestre Madonna della Stella
        (411142224, 52.34, 261.10, 1),
        (None, 226.78, 260.11, 3),
        (411149203, 200.34, 252.83, 1),
        (411139607, 52.20, 234.59, 2),
        (None, 453.94, 217.77, 3),
        (411145007, 135.33, 215.86, 1),
        (411139881, 200.85, 213.41, 3),
        (411143637, 46.28, 197.90, 1),
        (411148414, 1.27, 161.33, 1),
        (411141334, -4.16, 145.52, 1),
        (411147979, -0.47, 138.96, 1),
        (None, 83.19, 136.79, 3),
        (411144275, 42.43, 131.95, 1),
        (362833998, 142.28, 131.68, 3),          # Museo e Biblioteca Ettore Pomarici Santomasi
        (411144156, 25.42, 105.63, 1),
        (411146550, 11.85, 98.09, 2),
        (411140410, -30.37, 87.20, 1),
        (411139748, 1.92, 82.83, 2),
        (411139739, 95.06, 56.78, 2),
        (411146378, 95.39, 45.69, 1),
        (411139123, 90.96, 35.01, 2),
        (411139594, 89.67, 14.98, 2),
        (411139405, 46.06, 12.17, 2),
        (385174933, -34.57, 3.54, 2),
        (385174947, 86.34, 0.94, 2),
        (385174934, -58.61, -3.47, 3),
        (411148331, -32.72, -9.64, 1),
        (411149195, -86.75, -20.18, 2),
        (385174932, 104.03, -22.67, 2),          # Biblioteca Finia
        (411139603, -24.90, -25.35, 2),
        (385174935, -55.17, -27.87, 2),
        (385177549, -8.00, -32.52, 2),
        (385174949, 62.59, -32.70, 3),
        (385174948, 37.84, -32.71, 2),
        (None, -39.56, -33.30, 2),
        (411140002, -69.48, -36.46, 3),
        (385174941, 24.23, -36.78, 2),
        (411146740, 88.32, -39.23, 1),
        (411143531, 86.06, -40.51, 1),
        (385177564, 24.70, -45.13, 1),
        (411139245, 63.44, -45.89, 1),
        (None, 115.35, -46.25, 3),
        (385177558, -10.51, -46.26, 2),
        (411139307, -7.67, -58.37, 2),
        (411148192, -57.50, -62.41, 2),
        (385225805, 120.05, -65.67, 2),
        (411147169, 134.81, -66.61, 1),
        (None, -37.63, -69.87, 2),
        (385225806, 107.83, -75.10, 2),          # Palazzo Popolizio
        (411149216, 56.99, -76.43, 3),
        (385174940, -71.22, -77.20, 2),
        (411141420, -16.31, -77.31, 1),
        (411140014, 123.02, -83.99, 3),
        (411146719, 60.88, -84.24, 1),
        (411140047, -13.64, -92.32, 2),
        (385225809, 102.47, -92.40, 1),
        (411139694, 25.44, -97.18, 2),
        (385225821, 129.71, -98.00, 2),
        (411139590, 137.56, -98.92, 2),
        (411139269, -34.47, -99.48, 1),
        (411139750, 74.74, -101.51, 2),
        (385225813, 108.56, -101.83, 1),
        (385225815, 117.42, -102.79, 2),
        (1299673475, 11.02, -103.76, 2),
        (None, 43.79, -104.64, 3),
        (411144478, -46.73, -105.01, 1),
        (385225820, 129.77, -110.71, 2),
        (411146783, -7.25, -113.37, 1),
        (411139633, -79.30, -116.19, 2),
        (411147793, -56.58, -119.64, 1),
        (411143127, 19.47, -126.45, 1),
        (None, -94.09, -136.70, 1),
        (411142896, 159.29, -137.16, 1),          # Bagno Pubblico
        (411145896, -80.27, -139.30, 1),
        (None, -89.45, -140.59, 2),
        (411139872, 34.72, -140.95, 2),
        (411146471, 16.24, -147.04, 1),
        (411139328, -8.14, -149.03, 1),
        (None, 43.62, -149.61, 3),
        (411142384, 211.44, -161.39, 3),
        (411140626, 334.33, -172.80, 3),
        (411140237, 125.18, -173.78, 1),
        (411139759, 95.02, -175.57, 3),
        (None, 269.03, -178.11, 3),
        (None, 179.38, -188.95, 3),
        (411144970, 308.42, -189.83, 1),
        (411139546, 68.93, -197.54, 2),
        (411139740, 342.74, -197.79, 3),
        (411143518, 95.84, -207.54, 3),
        (411146466, 28.54, -208.81, 3),
        (None, 149.56, -210.47, 3),
        (411145187, -45.29, -210.74, 1),
        (None, 240.33, -212.87, 3),
        (411148163, 80.02, -219.07, 2),
        (411143986, -56.69, -219.92, 1),
        (None, 291.48, -224.12, 3),
        (411147122, -61.60, -225.45, 1),
        (411142443, 7.11, -226.13, 1),
        (411139528, 336.62, -229.54, 3),
        (411147269, -56.20, -231.25, 1),
        (411140780, -54.06, -238.92, 1),
        (411139317, -4.77, -240.44, 2),
        (None, 203.99, -243.52, 3),
        (411140289, -60.35, -245.55, 1),
        (None, 38.82, -246.05, 3),
        (411145546, 118.37, -246.55, 1),
        (411142964, 301.31, -248.29, 3),
        (411139103, 170.29, -248.99, 3),
        (411146155, -34.04, -252.22, 2),
        (411139863, 96.83, -254.05, 3),
        (411142302, 52.11, -254.80, 1),
        (411147433, 50.62, -261.77, 1),
        (None, 354.12, -262.76, 3),
        (None, -35.50, -271.25, 2),
        (411145653, 187.24, -274.52, 3),
        (None, 321.58, -282.75, 3),
        (411142986, 132.08, -282.98, 3),
        (411143328, -78.80, -289.30, 1),
        (411148167, 288.15, -297.23, 3),
        (None, 201.93, -299.59, 3),
        (None, 83.33, -300.66, 3),
        (411139953, 55.37, -302.42, 3),
        (None, 258.85, -313.86, 3),
        (411140045, -19.24, -314.86, 2),
        (411146771, 331.28, -315.89, 3),
    ]),
    ('Street View e rilievi, quartieri Nord ed Est: Via Bari, Via Spinazzola, Fiera e Stadio (blocco 4.8c)', [
        (411143814, 309.99, 1448.78, 3),
        (411139287, 365.34, 1435.79, 4),
        (411143160, 319.33, 1432.40, 3),
        (None, 355.31, 1403.72, 3),
        (411146666, 419.73, 1403.71, 3),
        (None, 371.73, 1402.51, 3),
        (411146996, 339.67, 1399.99, 3),
        (411148153, 317.46, 1392.52, 4),
        (411139094, 276.70, 1384.87, 3),
        (411139127, 391.25, 1380.03, 3),
        (411147996, 534.05, 1377.11, 3),
        (411146488, 354.07, 1375.32, 3),
        (None, 380.25, 1360.47, 3),
        (411145412, 528.06, 1316.79, 3),
        (411142524, 712.50, 1277.74, 3),
        (411146672, 752.50, 1219.21, 3),
        (411147366, 752.97, 1198.06, 3),
        (411148802, 644.99, 1187.58, 3),
        (411140524, 424.48, 1165.20, 3),
        (411140144, 748.01, 1153.57, 4),
        (411139940, 776.74, 1151.27, 4),
        (411142723, 527.29, 1113.69, 3),
        (411148468, 219.62, 1099.57, 3),
        (411149028, 227.54, 1088.90, 3),
        (411147901, 407.21, 1087.93, 4),
        (411148617, 468.86, 1081.43, 4),
        (411144696, 390.83, 1074.84, 3),
        (None, 543.18, 1074.47, 4),
        (411146987, 761.83, 1052.70, 3),
        (411141909, 488.01, 1044.85, 3),
        (411145533, 278.58, 1038.97, 3),
        (411142893, 293.95, 1031.43, 3),
        (411140019, 428.49, 1030.32, 3),
        (411146465, 458.52, 1028.39, 4),
        (411144378, 514.28, 1024.54, 3),
        (411139254, 873.82, 1023.94, 4),
        (411145209, 470.00, 1021.34, 3),
        (411140112, 417.75, 1021.27, 3),
        (411141457, 489.03, 1019.61, 3),
        (411144005, 465.20, 1009.04, 3),
        (142370633, 227.71, 1001.71, 3),
        (411148639, 666.28, 1000.33, 4),
        (411142106, 464.75, 985.46, 4),
        (411139643, 478.85, 980.66, 5),
        (411149076, 438.01, 979.76, 4),
        (411144641, 459.05, 973.74, 3),
        (411143962, 174.60, 961.22, 6),
        (411149149, 394.62, 960.30, 4),
        (411140011, 446.86, 959.19, 5),
        (411140000, 617.95, 949.62, 6),
        (411141848, 421.75, 946.36, 3),
        (None, 242.06, 945.11, 6),
        (None, 655.62, 944.23, 6),
        (411140385, 415.31, 944.14, 3),
        (411144188, 852.70, 941.04, 4),
        (411139453, 909.80, 930.70, 5),
        (None, 287.50, 917.67, 6),
        (411142846, 360.60, 917.15, 4),
        (411146957, 573.87, 882.18, 6),
        (None, 231.71, 878.67, 6),
        (None, 276.68, 862.32, 6),
        (411141608, 458.97, 854.14, 4),          # Gravina In Puglia
        (None, 351.78, 845.76, 6),
        (411139935, 671.44, 838.05, 6),
        (411146203, 936.33, 835.65, 4),
        (411148215, 580.22, 834.57, 5),
        (None, 860.01, 833.90, 5),
        (None, 195.67, 829.97, 6),
        (411145609, 500.79, 828.77, 3),
        (None, 606.96, 825.80, 6),
        (411145259, 494.39, 816.86, 3),
        (411148378, 428.51, 815.55, 4),
        (None, 288.79, 813.96, 6),
        (411142516, 409.75, 812.67, 3),
        (411147681, 507.69, 810.44, 4),
        (411149198, 803.87, 810.11, 3),
        (411139545, 820.84, 808.54, 4),
        (None, 845.75, 802.36, 5),
        (None, 761.22, 802.00, 5),
        (None, 938.72, 799.96, 5),
        (411149004, 320.48, 793.57, 5),
        (None, 690.07, 791.85, 6),
        (411146284, 960.14, 791.49, 3),
        (411139114, 541.71, 789.84, 5),
        (None, 412.40, 782.01, 6),
        (411148501, 573.38, 776.35, 4),
        (None, 242.12, 772.27, 6),
        (None, 773.44, 768.05, 5),
        (None, 723.30, 763.91, 5),
        (None, 887.97, 763.50, 5),
        (None, 961.43, 759.47, 5),
        (411146369, 620.93, 758.11, 3),
        (None, 316.41, 757.47, 6),
        (411145058, 611.96, 752.49, 3),
        (None, 547.11, 752.45, 6),
        (None, 380.52, 741.03, 6),
        (411139985, 349.68, 731.87, 3),
        (411139973, 727.87, 731.73, 3),
        (411139796, 874.43, 731.21, 5),
        (411145600, 587.56, 727.74, 6),
        (411136299, 769.53, 725.97, 5),
        (411148766, 801.79, 716.18, 4),
        (None, 930.72, 715.35, 4),
        (None, 234.28, 711.36, 6),
        (411140260, 583.07, 704.42, 6),
        (None, 671.46, 704.01, 6),
        (411140818, 533.87, 700.25, 4),
        (None, 330.36, 694.84, 6),
        (None, 497.74, 694.21, 6),
        (None, 638.58, 691.60, 6),
        (411143403, 811.44, 690.82, 3),
        (None, 836.31, 687.26, 5),
        (None, 401.66, 679.90, 6),
        (None, 567.45, 679.26, 5),
        (411148374, 931.56, 675.79, 4),
        (411139324, 896.37, 675.52, 4),
        (411139653, 364.56, 672.25, 6),
        (411143943, 722.30, 669.92, 3),
        (411147926, 1004.90, 664.83, 4),
        (411144836, 717.16, 657.15, 3),
        (411148056, 565.15, 656.48, 5),
        (411148904, 961.38, 655.10, 5),
        (None, 873.21, 649.89, 5),
        (None, 618.69, 647.98, 6),
        (None, 218.89, 639.54, 6),
        (411148500, 515.83, 636.77, 5),
        (None, 991.31, 632.82, 5),
        (411138307, 752.14, 626.14, 3),
        (411148436, 938.00, 625.09, 5),
        (411147386, 796.80, 624.48, 4),
        (None, 305.36, 623.16, 6),
        (411141800, 543.17, 622.55, 4),
        (411139672, 1037.75, 617.68, 5),
        (411140450, 748.87, 613.79, 3),
        (411144250, 580.27, 613.46, 4),
        (411139223, 970.79, 603.23, 5),
        (None, 493.89, 600.51, 6),
        (None, 555.03, 600.32, 5),
        (None, 336.81, 595.66, 3),
        (411141434, 334.33, 587.97, 3),
        (None, 601.40, 587.57, 6),
        (411139631, 839.90, 580.13, 5),
        (411146192, 552.44, 579.14, 3),
        (None, 672.47, 578.48, 6),
        (411140099, 704.25, 578.42, 4),
        (None, 490.94, 576.09, 3),
        (411142482, 531.65, 574.27, 4),
        (411141096, 569.33, 568.95, 4),
        (411139283, 282.21, 563.68, 6),
        (411139696, 1026.66, 562.95, 5),
        (411149128, 902.51, 552.73, 5),
        (411147924, 563.25, 539.52, 3),
        (411148368, 490.18, 538.11, 5),
        (None, 840.44, 537.11, 5),
        (None, 812.67, 536.67, 5),
        (411139885, 723.27, 534.35, 5),
        (411143994, 537.33, 527.58, 5),
        (411139704, 617.79, 514.39, 4),
        (411139702, 642.65, 513.14, 4),
        (None, 941.75, 510.82, 5),
        (411139709, 671.15, 510.57, 4),
        (411139906, 585.14, 508.21, 5),
        (None, 977.28, 505.19, 5),
        (411142589, 484.71, 504.42, 4),
        (None, 914.52, 504.10, 5),
        (None, 867.80, 500.97, 5),
        (411148548, 788.92, 493.81, 5),
        (None, 730.76, 492.63, 5),
        (None, 698.52, 487.34, 4),
        (None, 467.68, 482.43, 6),
        (None, 1020.57, 476.35, 5),
        (411139668, 535.84, 469.83, 6),
        (411139875, 677.95, 458.95, 5),
        (None, 618.92, 452.19, 6),
        (None, 973.51, 451.05, 5),
        (411139650, 570.64, 450.90, 4),
        (None, 943.77, 449.18, 5),
        (411139662, 592.91, 449.02, 4),
        (None, 897.69, 448.27, 5),
        (None, 789.63, 445.72, 5),
        (None, 867.59, 445.38, 5),
        (None, 1023.15, 436.61, 5),
        (411139996, 732.40, 434.57, 5),
        (411146035, 740.87, 432.33, 3),
        (None, 1074.63, 417.36, 5),
        (411139380, 682.77, 415.21, 4),
        (None, 498.22, 414.88, 6),
        (None, 764.51, 413.53, 5),
        (None, 592.62, 404.14, 6),
        (None, 1022.99, 396.11, 5),
        (411139831, 973.92, 395.38, 5),
        (None, 943.00, 394.75, 5),
        (None, 917.98, 392.65, 5),
        (None, 636.05, 391.87, 6),
        (None, 855.76, 389.60, 5),
        (None, 791.64, 387.76, 5),
        (None, 664.65, 384.03, 6),
        (411139157, 460.46, 383.84, 5),
        (411139564, 721.50, 374.35, 4),
        (411139515, 589.11, 359.31, 5),
        (None, 490.04, 354.20, 6),
        (None, 560.40, 349.55, 6),
        (411142137, 1015.43, 342.62, 4),
        (None, 621.28, 340.85, 6),
        (None, 983.01, 339.45, 5),
        (411146423, 947.80, 338.40, 5),
        (None, 904.57, 337.33, 5),
        (None, 668.57, 336.67, 6),
        (None, 857.42, 335.72, 5),
        (411139747, 794.99, 335.29, 5),
        (None, 760.95, 333.46, 5),
        (None, 712.72, 331.07, 5),
        (None, 1077.47, 324.42, 5),
        (None, 1041.40, 320.61, 5),
        (None, 479.48, 295.72, 6),
        (None, 949.36, 293.47, 4),
        (411144697, 548.77, 292.96, 6),
        (411142108, 585.39, 290.70, 6),
        (None, 676.52, 288.48, 6),
        (None, 634.42, 288.25, 6),
        (None, 990.48, 286.97, 5),
        (None, 843.70, 285.80, 5),
        (None, 796.04, 285.58, 5),
        (None, 771.91, 285.09, 5),
        (None, 721.54, 284.22, 5),
        (None, 921.41, 283.12, 5),
        (411142410, 879.31, 272.39, 3),
        (411148700, 1071.27, 256.01, 4),
        (None, 490.25, 253.38, 6),
        (None, 1031.25, 252.28, 5),
        (411140146, 587.63, 250.13, 5),
        (None, 566.53, 249.75, 6),
        (None, 614.81, 248.97, 6),
        (None, 682.82, 246.70, 6),
        (None, 949.57, 245.68, 4),
        (None, 732.82, 244.29, 5),
        (None, 792.28, 241.55, 5),
        (None, 983.71, 241.36, 5),
        (None, 921.39, 240.25, 5),
        (None, 860.75, 239.97, 5),
        (411146014, 825.69, 229.57, 3),
        (None, 626.45, 213.46, 6),
        (411145535, 678.02, 212.34, 6),
        (None, 587.84, 212.15, 5),
        (None, 1030.63, 211.20, 5),
        (411144906, 541.29, 207.73, 6),
        (411139425, 512.02, 201.91, 5),
        (None, 766.84, 196.51, 5),
        (None, 984.60, 196.10, 5),
        (None, 823.09, 194.69, 5),
        (None, 724.96, 194.38, 5),
        (None, 862.95, 193.61, 5),
        (411144155, 952.85, 193.30, 5),
        (None, 904.20, 192.15, 5),
        (411142315, 625.72, 184.14, 5),
        (None, 689.65, 183.50, 5),
        (411144681, 454.83, 182.59, 3),
        (411140126, 577.99, 181.52, 5),
        (411142812, 1029.80, 176.60, 4),
        (411141891, 613.55, 155.16, 4),
        (None, 660.31, 150.16, 6),
        (411140422, 637.83, 150.04, 5),
        (411146840, 590.06, 143.65, 4),
        (None, 1045.02, 137.68, 5),
        (None, 927.65, 137.45, 5),
        (None, 991.86, 135.88, 5),
        (411142138, 954.25, 134.51, 5),
        (None, 769.28, 132.72, 5),
        (None, 864.75, 130.92, 5),
        (None, 818.85, 129.47, 5),
        (411140736, 615.36, 129.32, 4),
        (None, 728.26, 126.04, 5),
        (411145875, 570.91, 123.67, 4),
        (None, 664.18, 122.57, 6),
        (411142826, 641.37, 117.27, 3),
        (None, 534.55, 116.24, 6),
        (411139929, 513.30, 100.86, 6),
        (None, 562.90, 100.53, 6),
        (None, 937.20, 89.74, 5),
        (411140876, 487.87, 89.53, 3),
        (411141028, 1022.75, 86.30, 3),
        (None, 462.07, 84.59, 6),
        (411146454, 905.21, 84.10, 4),
        (411145142, 865.70, 79.89, 4),
        (411143935, 828.47, 75.40, 5),
        (411146029, 771.75, 69.95, 5),
        (411148248, 497.05, 61.13, 5),
        (None, 610.10, 54.92, 5),
    ]),
    ('Street View e rilievi, quartieri Sud ed Ovest: Via Ragusa, Via Brindisi, Parco Robinson e Pineta (blocco 4.8d)', [
        (None, 491.44, -45.75, 5),
        (None, 799.67, -58.88, 5),
        (None, 667.68, -73.53, 5),
        (411149150, 839.97, -75.01, 5),
        (411142796, 765.89, -81.63, 3),
        (411139382, 802.58, -94.31, 4),
        (None, 703.19, -99.19, 5),
        (None, 733.31, -101.61, 5),
        (653332892, 653.17, -103.03, 3),
        (411148900, 817.07, -109.18, 4),
        (None, 505.22, -113.17, 5),
        (1177183807, 541.50, -114.21, 3),          # Banca Popolare di Puglia e Basilicata
        (411141922, 849.85, -118.80, 3),
        (None, 786.74, -123.55, 5),
        (None, 551.67, -133.23, 5),
        (None, 592.33, -147.21, 5),
        (None, 874.45, -150.89, 5),
        (411140052, 945.23, -158.63, 5),
        (None, 638.69, -161.52, 5),
        (None, 688.78, -168.24, 5),
        (411142726, 870.66, -176.78, 3),
        (None, 495.15, -184.59, 5),
        (None, 930.15, -185.17, 5),
        (411147938, 582.06, -198.29, 4),
        (None, 528.77, -198.92, 5),
        (411145547, 833.42, -200.37, 5),
        (411139819, 579.68, -210.52, 5),
        (None, 903.86, -212.32, 5),
        (None, 807.85, -220.74, 5),
        (411139981, 719.39, -223.13, 3),
        (411139375, 638.47, -234.55, 5),
        (None, 767.57, -238.56, 5),
        (None, 865.28, -238.99, 5),
        (None, 914.66, -245.25, 5),
        (None, 747.76, -260.72, 5),
        (411147759, 836.58, -264.28, 4),
        (None, 442.37, -266.25, 5),
        (411142525, 716.97, -266.65, 4),
        (None, 542.65, -275.79, 5),
        (None, 881.88, -279.80, 5),
        (None, 796.31, -281.40, 5),
        (411142390, 734.68, -286.47, 2),
        (411139658, 692.82, -295.07, 4),
        (411148476, 769.16, -303.71, 4),
        (None, 857.98, -306.57, 5),
        (411138849, 646.48, -318.89, 3),          # Scuola Media Statale "Don E. Montemurro"
        (411148469, 933.10, -322.88, 3),
        (None, 374.06, -323.02, 5),
        (411139610, 739.04, -324.26, 4),
        (None, 121.30, -324.37, 5),
        (411147695, 434.74, -325.79, 4),
        (None, 842.94, -326.45, 5),
        (None, 224.56, -328.64, 5),
        (411143494, 472.78, -332.26, 4),
        (None, 148.38, -333.81, 5),
        (411146592, 180.97, -335.34, 4),
        (411140544, 506.72, -335.76, 3),
        (411144913, 331.24, -336.06, 2),
        (411148702, 421.02, -344.56, 2),
        (None, 809.81, -346.06, 5),
        (411145628, 768.43, -348.90, 3),
        (411139571, 901.15, -349.41, 4),
        (411144477, 517.61, -350.86, 4),
        (411146106, 361.72, -353.86, 2),
        (411139720, 333.04, -363.84, 5),
        (None, 246.22, -364.17, 5),
        (411146737, 784.99, -367.37, 3),
        (411142926, 854.61, -369.71, 3),
        (411148649, 862.37, -381.22, 3),
        (411139950, 113.81, -382.31, 5),
        (411141667, 86.46, -384.52, 4),
        (None, 194.36, -388.58, 5),
        (411149131, 205.91, -390.10, 2),
        (None, 272.79, -399.68, 5),
        (411148123, 117.41, -405.37, 5),
        (411141326, 815.65, -415.56, 3),
        (411139896, 167.39, -416.79, 5),
        (411146722, 57.46, -424.81, 3),
        (411145114, 572.94, -425.00, 4),
        (411148791, 151.79, -429.85, 3),
        (411139522, 239.18, -430.23, 5),
        (411142363, 108.76, -433.46, 3),
        (None, 281.88, -436.59, 5),
        (None, 92.87, -443.12, 3),
        (411139522, 224.80, -449.35, 4),
        (411139943, 117.00, -449.39, 5),
        (411147093, 172.21, -450.51, 3),
        (411139703, 823.85, -452.29, 5),
        (411143524, 150.38, -459.77, 4),
        (None, 211.98, -462.19, 5),
        (None, 746.08, -465.43, 2),
        (411140421, 729.66, -470.39, 2),
        (411139387, 322.06, -472.29, 2),
        (411139367, 134.51, -474.56, 4),
        (411139926, 295.14, -479.00, 5),
        (411145705, 617.54, -481.90, 5),
        (411139105, 473.71, -483.53, 5),
        (None, 768.95, -486.16, 5),
        (None, 591.58, -502.44, 5),
        (None, 421.71, -503.49, 5),
        (411139692, 306.44, -506.08, 5),
        (None, 346.31, -512.60, 4),
        (411145066, 675.62, -519.43, 3),
        (411145520, 658.20, -521.31, 2),
        (None, 814.96, -529.36, 5),
        (None, 555.72, -532.62, 5),
        (411139146, 789.37, -552.80, 5),
        (None, 627.04, -576.79, 5),
        (None, 764.73, -581.64, 5),
        (None, 691.49, -584.34, 5),
        (411144363, 711.85, -599.75, 2),
        (411142193, 464.94, -603.01, 2),
        (411149086, 231.18, -605.38, 5),
        (411143984, 746.78, -606.77, 5),
        (None, 544.93, -609.31, 5),
        (None, 398.91, -615.65, 5),
        (411139725, 627.10, -618.44, 5),
        (411146835, 189.23, -620.43, 3),
        (411149152, 679.30, -625.50, 5),
        (411146554, 213.23, -626.46, 3),
        (None, 350.31, -634.98, 5),
        (411139997, 229.98, -638.23, 2),
        (411139997, 245.23, -643.56, 2),
        (411139997, 266.67, -644.97, 3),
        (411142225, 452.35, -663.29, 3),
        (411139591, 437.58, -663.56, 4),
        (411142881, 435.17, -667.75, 2),
        (411139932, 331.55, -671.48, 5),
        (411148135, 507.69, -673.55, 3),
        (411148221, 660.15, -675.15, 4),
        (None, 403.56, -690.17, 5),
        (411148464, 494.90, -699.02, 4),
        (None, 319.04, -711.39, 5),
        (411140670, 472.39, -713.28, 2),
        (411140558, 452.31, -718.05, 2),
        (411146497, 356.77, -743.13, 5),
        (411139689, 499.67, -744.52, 3),
    ]),
    ('Street View e satellite, Corso Aldo Moro 1–14, Via Matteotti 14–18, Piazza Scacchi (ott 2025; blocco 4.8a)', [
        (None, 355.0, 375.0, 8),          # Corso Aldo Moro 8: torre residenziale di 8 livelli (taglio dell'isolato)
        (None, 345.0, 335.0, 2),          # Corso Aldo Moro 6: corpo a 2 livelli
        (None, 380.0, 410.0, 4),          # Corso Aldo Moro 10–14: cortina residenziale a 4 livelli
        (None, 375.0, 290.0, 4),          # Corso Aldo Moro 2–4 e Via Giardini: palazzina a 4 livelli
        (None, 391.6, 453.5, 3),          # Corso Aldo Moro (Palazzo Gramegna-Spada / Teatro Vida): 3 livelli
        (None, 241.4, -7.2, 8),           # Via Matteotti 18: torre residenziale di 8 livelli (taglio dell'isolato)
        (None, 265.0, -7.0, 3),           # Via Matteotti 14–16: palazzina residenziale a 3 livelli
        (None, 414.2, 327.0, 3),          # Corso Aldo Moro 1–3 / Piazza Scacchi est: palazzina a 3 livelli
    ]),
    ('Street View, Viale Orsini 91, Via Guglielmo Marconi 20, Corso Aldo Moro 38 (ott 2025); Via San Matteo 29 (lug 2022) (blocco 4.13; visti davvero: vengono dopo le righe in serie del 4.8 e le correggono)', [
        (None, 337.4, -51.4, -3),          # 91 Viale Orsini, lato nord: garage e balconi, la cima esce dall'inquadratura
        (None, 110.0, -68.0, -3),          # 20 Via G. Marconi, verso nord-est
        (None, 104.0, -78.0, -3),          # 20 Via G. Marconi, verso sud
        (None, 365.0, 441.0, -5),          # 38 Corso Aldo Moro, lato est: negozi e quattro file di balconi
        (None, 296.0, 230.3, -4),          # 29 Via S. Matteo verso nord
    ]),
]


SERIE = 'blocco 4.8c'    # righe scritte in serie, non case viste una per una su Street View: dove c'è la CTR vince lei (FASCIA_STADIO)


def livelli(old, city):
    """Altezza delle case dai piani verificati (LIVELLI): 3,3 m per piano più 0,6 m di parapetto; per le villette della
    città (blocco N4b) 3 m per piano più il parapetto della terrazza."""
    every = old + city
    tree = STRtree([b['poly'] for b in every])
    done, in_city = collections.Counter(), {id(b) for b in city}
    for fonte, righe in LIVELLI:
        for osm, e, n, piani in righe:
            p = Point(e, n)
            hit = [i for i in tree.query(p) if every[i]['poly'].contains(p)]
            if not hit:
                sys.exit(f'LIVELLI: nessun edificio in ({e}, {n}) [{fonte}]')
            b = every[hit[0]]
            if osm and b.get('osm') != osm:
                sys.exit(f'LIVELLI: in ({e}, {n}) c\'è w{b.get("osm")} invece di w{osm} [{fonte}]')
            casotto = (inside((e, n), FASCIA_STADIO) or inside((e, n), FASCIA_48C)) and b['poly'].area < 60      # tre piani su 50 m²: riga in serie, vale la stima
            if SERIE in fonte and (b.get('ctr') or casotto):
                done['ctr'] += 1
                continue
            b['visto'] = SERIE not in fonte
            if id(b) in in_city:
                if b['kind'] not in (CITY_KIND['house'], CITY_KIND['apartments'], CITY_KIND['villetta'], CITY_KIND['public'], CITY_KIND['school']) or piani <= 0:
                    sys.exit(f'LIVELLI: in ({e}, {n}) l\'edificio della città non è una casa o scuola (tipo {b["kind"]}) o i piani sono «almeno» [{fonte}]')
                villa = b['kind'] == CITY_KIND['villetta']
                b['height'] = round(piani * (VILLETTA_PIANO if villa else FLOOR_H) + (VILLETTA_PARAPETTO if villa else 0.6), 1)
                done['città'] += 1
                continue
            if b['kind'] not in (KIND['house'], KIND['apartments'], KIND['public']):       # blocco 4.6/4.8a: anche condomini e scuole
                sys.exit(f'LIVELLI: in ({e}, {n}) l\'edificio non è una casa o scuola (tipo {b["kind"]}) [{fonte}]')
            # piani negativi = «almeno»: la cima non si vede in foto; l'altezza si codifica come 100 m + il minimo
            # e il diorama prende il più alto tra il minimo e la regola (Buildings.height)
            b['height'] = round(abs(piani) * FLOOR_H + 0.6, 1) + (100 if piani < 0 else 0)
            done['centro'] += 1
    print(f'  piani verificati: {done["centro"]} case di {len(old)} edifici del centro storico, {done["città"]} edifici della città; {done["ctr"]} righe in serie lasciate alla CTR o alla stima (casotti)')


# ─────────────────────────────────────────────────────────────────────────────
# Blocco M1 · stadio «Stefano Vicino» e Fiera di San Giorgio
#   Le tribune OSM (building=grandstand) diventavano palazzine con le finestre: restano come sagome
#   (tipo «tribuna», per la camera e gli alberi) ma il diorama disegna campo, gradinate, tribuna
#   coperta, torri faro e muro di cinta dalle sagome OSM (GEO.sport). I padiglioni della Fiera
#   diventano capannoni da fiera.
# ─────────────────────────────────────────────────────────────────────────────
STADIO_FIERA_OVERPASS = """[out:json][timeout:120];
(way(478401752);way(927885291);way(411149113);way(411146463);way(478401751);node(8763525337);
 way(411148871);way(411147010);way(411147074);way(411147873););out tags geom;"""
STADIO, CAMPO, TRIBUNA_EST, ANELLO, FIERA = 478401752, 927885291, 411149113, 411146463, 478401751
CANCELLO_FIERA = 8763525337
PADIGLIONI = (411148871, 411147010, 411147074, 411147873)   # il primo è il Padiglione Tobia Granieri


def stadio_fiera(elements, city):
    """Segna le tribune e i padiglioni della Fiera e prepara GEO.sport."""
    geo, gate = {}, None
    for el in elements:
        if el.get('type') == 'way' and el.get('geometry'):
            geo[el['id']] = Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']]).buffer(0)
        elif el.get('type') == 'node' and el['id'] == CANCELLO_FIERA:
            gate = [round(v, 1) for v in to_local(el['lon'], el['lat'])]
    over = lambda b, p: b['poly'].intersection(p).area > 0.5 * min(b['poly'].area, p.area)
    stands = [geo[i] for i in (TRIBUNA_EST, ANELLO) if i in geo]
    gone, pav = 0, 0
    for b in city:
        if any(over(b, p) for p in stands):
            b['kind'], b['height'] = CITY_KIND['tribuna'], 6.0
            gone += 1
        elif any(i in geo and over(b, geo[i]) for i in PADIGLIONI):
            b['kind'], b['height'] = CITY_KIND['padiglione'], b['height'] if b.get('ctr') else 8.5
            pav += 1
    ring = lambda i: flat(geo[i].exterior.coords[:-1]) if i in geo else []
    print(f'  stadio e Fiera: {gone} tribune (diventano gradinate), {pav} padiglioni')
    return city, {'stadio': ring(STADIO), 'campo': ring(CAMPO), 'tribuna': ring(TRIBUNA_EST), 'anello': ring(ANELLO),
                  'fiera': ring(FIERA), 'cancello': gate}


# stadio-ponti-grottesolagne: volumi letti sulle viste di Google Earth del committente (06/06/2024; stessa camera, sagome OSM combacianti a
# meno di 1 m). Il capannone nuovo della Fiera non c'è né nella CTR del 2006 né in OSM: sagoma dalle foto, altezza INDICATIVA. Ha preso il
# posto di sei edifici demoliti: i corpi nuovi ne tengono il posto nell'elenco (chi sta dopo non cambia aspetto).
# [punto dell'edificio di prima, nome, tipo, altezza o (edificio di riferimento, m in più), sagoma]
PALAZZO_BIANCO, CORTE, CAPANNONE_FIERA = 'Palazzo bianco', 'Fabbricato a corte', 'Capannone della Fiera'
CORPI_EARTH = [
    ((7, 930), CAPANNONE_FIERA, 'padiglione', 5.5, [(-1, 996), (53, 984), (33.5, 902), (-20.5, 914)]),
    ((36, 909), CAPANNONE_FIERA, 'padiglione', 4.5, [(45.5, 923.7), (66.5, 919.5), (61, 895), (39.8, 900.3)]),
    ((48, 937), None, 'industry', 3.5, [(52, 976), (62, 974), (54, 926), (41, 929)]),
    ((55, 967), PALAZZO_BIANCO, 'house', 4, [(110.2, 988), (107, 981.9), (109.6, 981), (111.5, 987)]),
    ((50, 952), PALAZZO_BIANCO, 'house', 4, [(117.8, 985.7), (115.8, 979.8), (126.8, 976.5), (128.7, 982.5)]),
    ((41, 933), PALAZZO_BIANCO, 'house', 4, [(133.5, 981.3), (132.4, 976), (135, 975.3), (136.4, 980.8)]),
]
TORRE_BIANCA = [(106, 1005), (102, 982), (136, 973), (140, 996.5)]          # il corpo alto; la sagoma OSM comprende il basamento
VUOTO_CORTE = [(182.5, 969.9), (175.7, 946.7), (171.1, 948.3), (177.7, 971.1)]


def corpi_earth(city):
    """Il capannone nuovo della Fiera, il palazzo bianco coi tre volumi arretrati e il vuoto del fabbricato a corte (CORPI_EARTH)."""
    def in_punto(p):
        b = min(city, key=lambda b: b['poly'].centroid.distance(Point(p)))
        return b if b['poly'].centroid.distance(Point(p)) < 4 else sys.exit(f'CORPI_EARTH: nessun edificio in {p}')
    bianco, corte = in_punto((122, 990)), in_punto((175, 961))
    bianco.update(poly=Polygon(TORRE_BIANCA), name=PALAZZO_BIANCO, kind=CITY_KIND['house'], visto=True)
    corte.update(poly=Polygon(corte['poly'].exterior, [VUOTO_CORTE]), name=CORTE, visto=True)
    trovati = [in_punto(r[0]) for r in CORPI_EARTH]
    if len({id(b) for b in trovati}) != len(trovati):
        sys.exit('CORPI_EARTH: due righe sullo stesso edificio')
    for b, (_, nome, tipo, alto, sagoma) in zip(trovati, CORPI_EARTH):
        b.update(poly=Polygon(sagoma), name=nome, kind=CITY_KIND[tipo], visto=True, height=alto + (bianco['height'] if nome == PALAZZO_BIANCO else 0))
    print(f'  dalle viste di Earth: {len(trovati)} corpi al posto di edifici demoliti, palazzo bianco {bianco["height"]} m, corte {corte["height"]} m')


def name_places(old, city):
    """Dà nome e tipo agli edifici delle scuole, delle chiese senza nome, del Casino e delle case rosa."""
    every = old + city
    tree = STRtree([b['poly'] for b in every])

    def pick(pt):
        p = Point(pt)
        near = [every[i] for i in tree.query(p.buffer(6))]
        near = [b for b in near if b['poly'].distance(p) <= 6]
        return min(near, key=lambda b: (b['poly'].distance(p), -b['poly'].area), default=None)

    in_city = {id(b) for b in city}
    found = 0
    for name, pt, floors in SCHOOLS:
        b = pick(pt)
        if not b:
            print(f'  ATTENZIONE: edificio della scuola non trovato: {name}')
            continue
        b['name'] = name
        b['kind'] = CITY_KIND['school'] if id(b) in in_city else KIND['public']
        b['height'] = floors * 3.4 + 0.8                      # piani alti 3,4 m, più il parapetto
        found += 1
    for name, pt in CHURCHES:
        b = pick(pt)
        if b:
            b['name'], b['kind'] = name, CITY_KIND['church']
            b['height'] = 12.0
    for b in every:
        if b.get('osm') in CHIESE_OSM:
            b['kind'] = KIND['church']
    b = pick(MENINNI[1])
    if b:
        b['name'], b['kind'], b['height'] = MENINNI[0], CITY_KIND['rudere'], MENINNI_ALTO
    zone = Polygon(CASE_ROSA_ZONE)
    rosa = [b for b in city if b['kind'] != CITY_KIND['school'] and b['poly'].area > 300 and zone.contains(b['poly'].centroid) and not b['name']]
    for b in rosa:
        b['name'] = CASE_ROSA
    print(f'  scuole: {found} su {len(SCHOOLS)}; case rosa: {len(rosa)} edifici')


def castle_outline(elements):
    """Sagoma del Castello Svevo (OSM w76156899, rovine del 1231) in metri locali."""
    for el in elements:
        if el.get('type') == 'way' and el.get('id') == 76156899 and el.get('geometry'):
            p = Polygon([to_local(g['lon'], g['lat']) for g in el['geometry']])
            return p.simplify(0.5, preserve_topology=True) if p.is_valid else p.buffer(0)
    return None


POI_KIND = [('castle', 'castello'), ('railway', 'stazione'), ('place_of_worship', 'chiesa'), ('stadium', 'sport'),
            ('sports_centre', 'sport'), ('park', 'parco'), ('memorial', 'memoria'), ('monument', 'monumento'),
            ('archaeological_site', 'archeologia'), ('ruins', 'storico'), ('fort', 'storico'), ('building', 'storico')]


def city_pois(elements):
    """Luoghi con nome da OpenStreetMap (via Overpass) nella zolla: solo etichette possibili, niente schede."""
    out = []
    for el in elements:
        t = el.get('tags') or {}
        c = el.get('center') or ({'lat': el['lat'], 'lon': el['lon']} if 'lat' in el else None)
        if not t.get('name') or not c:
            continue
        # Blocco 4.7: in Via Santa Cecilia non c'è alcuna chiesa di Santa Cecilia
        if el.get('id') == 411148976 or t.get('name') == 'Chiesa di Santa Cecilia':
            continue
        e, n = to_local(c['lon'], c['lat'])
        if not CITY_ZONE.contains(Point(e, n)):
            continue
        vals = {t.get('historic'), t.get('amenity'), t.get('leisure'), 'railway' if t.get('railway') == 'station' else None}
        kind = next((k for key, k in POI_KIND if key in vals), None)
        if kind:
            out.append((round(e, 1), round(n, 1), t['name'], kind, f"{el['type'][0]}{el['id']}", t.get('wikidata')))
    print(f'  luoghi da OpenStreetMap: {len(out)}')
    return sorted(out, key=lambda x: (x[3], x[2]))


def build_rails(data):
    """Binari reali (FAL a scartamento ridotto, RFI a scartamento ordinario): linee da guardare, senza gallerie."""
    rails = []
    clip = zone_union((AREA, NORD_OVEST), ROAD_MARGIN)          # la città e il tratto della FAL a nord-ovest
    for sg in data['segment']:
        if sg.get('subtype') != 'rail' or sg.get('class') not in ('narrow_gauge', 'standard_gauge'):
            continue
        pts = [to_local(*p) for p in sg['geom']['coordinates']]
        cuts, spans = [0.0, 1.0], {'is_bridge': [], 'is_tunnel': []}
        for fl in sg.get('rail_flags') or []:
            for v in fl.get('values', []):
                if v in spans:
                    between = fl.get('between') or [0, 1]
                    spans[v].append(between)
                    cuts += between
        cuts = sorted(set(cuts))
        for t0, t1 in zip(cuts, cuts[1:]):
            mid = (t0 + t1) / 2
            if t1 - t0 < 1e-6 or any(a <= mid <= b for a, b in spans['is_tunnel']):
                continue
            i0, p0 = point_at(pts, t0)
            i1, p1 = point_at(pts, t1)
            line = LineString([p0] + pts[i0 + 1:i1 + 1] + [p1]).intersection(clip)
            for g in getattr(line, 'geoms', [line]):
                if g.geom_type == 'LineString' and g.length > 3:
                    bridge = any(a <= mid <= b for a, b in spans['is_bridge'])
                    rails.append({'gauge': 0 if sg['class'] == 'narrow_gauge' else 1, 'bridge': bridge, 'line': g.simplify(0.5)})
    # Blocco M2: i ponti dei binari come in OSM (Overture a Via Spinazzola chiude il ponte RFI 18 m prima,
    # proprio sopra la via): i tratti dentro un ponte OSM diventano ponte.
    # Branch quote-dtm: per scartamento, così il ponte RFI non fa diventare ponte anche la FAL che ci passa sotto.
    osm_bridges = [(0 if el['tags'].get('railway') == 'narrow_gauge' else 1, LineString([to_local(g['lon'], g['lat']) for g in el['geometry']])) for el in osm_m2()
                   if el.get('type') == 'way' and (el.get('tags') or {}).get('railway') and (el.get('tags') or {}).get('bridge')]
    if osm_bridges:
        zone = {k: shapely.union_all([b.buffer(2.5, cap_style='flat') for g, b in osm_bridges if g == k]) for k in (0, 1)}
        out = []
        for r in rails:
            if r['bridge'] or not r['line'].intersects(zone[r['gauge']]):
                out.append(r)
                continue
            for part, bridge in ((r['line'].intersection(zone[r['gauge']]), True), (r['line'].difference(zone[r['gauge']]), False)):
                part = shapely.line_merge(part) if part.geom_type == 'MultiLineString' else part
                for g in getattr(part, 'geoms', [part]):
                    if g.geom_type == 'LineString' and g.length > 3:
                        out.append({**r, 'bridge': bridge, 'line': g})
        rails = out
    print(f'  binari: {len(rails)} tratti, {sum(r["line"].length for r in rails) / 1000:.1f} km, '
          f'ponti {sum(r["line"].length for r in rails if r["bridge"]):.0f} m')
    return rails


def extend_rims(river, dem_light):
    """
    Cigli del canyon: quelli tracciati a mano nel centro, prolungati a nord e a sud lungo il
    torrente finché il DSM mostra una valle incisa (almeno 12 m sotto le sponde). Servono alle
    panoramiche e alla targa; il terreno fuori dal centro storico viene direttamente dal DSM.
    """
    pts = list(river.coords)
    L = river.length

    def rim_offsets(s):
        p, a, b = river.interpolate(s), river.interpolate(max(0, s - 15)), river.interpolate(min(L, s + 15))
        tx, ty = b.x - a.x, b.y - a.y
        l = math.hypot(tx, ty) or 1
        nx, ny = -ty / l, tx / l                      # sinistra del verso di percorrenza (nord → sud: est)
        out = []
        for sgn in (1, -1):
            offs = np.arange(0, 260, 5.0)
            h = dem_light(p.x + sgn * nx * offs, p.y + sgn * ny * offs)
            floor, bank = h[:5].min(), np.percentile(h[24:], 70)
            if bank - floor < 12:
                return None
            k = int(np.argmax(h >= floor + 0.8 * (bank - floor)))
            out.append((p.x + sgn * nx * offs[k], p.y + sgn * ny * offs[k]))
        return out

    east, west = list(EAST_RIM), list(WEST_RIM)
    # a nord (a monte) si parte dall'ultimo punto dei cigli a mano e si risale; a sud si scende
    for towards, rim_e, rim_w in (('nord', east, west), ('sud', east, west)):
        anchor = rim_e[-1] if towards == 'nord' else rim_e[0]
        s0 = river.project(Point(anchor))
        step = -30 if towards == 'nord' else 30         # il torrente va da nord a sud
        added_e, added_w = [], []
        s = s0 + step * 2
        while 0 < s < L:
            r = rim_offsets(s)
            if not r:
                break
            (ea, eb) = r
            added_e.append(ea)
            added_w.append(eb)
            s += step
        added_e, added_w = smooth_line(added_e), smooth_line(added_w)
        if towards == 'nord':
            east += added_e
            west += added_w
        else:
            east[:0] = added_e[::-1]
            west[:0] = added_w[::-1]
    # niente punti ripetuti (tratti lunghi zero): il diorama non saprebbe da che parte sta il canyon
    east = [p for i, p in enumerate(east) if i == 0 or math.dist(p, east[i - 1]) > 1e-6]
    west = [p for i, p in enumerate(west) if i == 0 or math.dist(p, west[i - 1]) > 1e-6]
    print(f'  cigli del canyon: {len(EAST_RIM)} → {len(east)} punti a est, {len(WEST_RIM)} → {len(west)} a ovest')
    return east, west


def cigli_veri(rims):
    """I cigli che il diorama usa per il terreno, la mappa e le rocce: a sud di CIGLIO_SUD e a nord del ponte quelli del DTM al posto del disegno a mano."""
    out = []
    for sud, nord, r in zip((EAST_RIM_SUD, WEST_RIM_SUD), (EAST_RIM_NORD, WEST_RIM_NORD), rims):
        centro = [p for p in r if CIGLIO_SUD < p[1] < nord[0][1]]
        out.append(sud + centro + nord + [p for p in r if p[0] < nord[-1][0] and p[1] > 600])
    return tuple(out)


RIONI_N = (-240, 300, 15)   # m: tratto del ciglio est in cui si misura la discesa dei rioni, e passo
RIONI_SCALA = 0.45         # le quote a 30 m esagerano la discesa vicino al ciglio (il canyon sfocato), e il canyon del
                           # diorama resta quello disegnato a mano: se ne usa meno della metà


def rioni_profile(ground_at):
    """
    Discesa dei rioni verso la gravina, dalle quote Copernicus (blocco G). Lungo il ciglio est
    disegnato a mano, ogni 15 m, si confronta l'altopiano (220–300 m dentro l'abitato) con la quota
    a 45 m dal ciglio, più metà della pendenza che resta fino al ciglio: i 45 m più vicini sono
    sporcati dal canyon, che a 30 m di maglia e dopo lo smusso "sbava" dentro le case. `da` è la
    distanza dal ciglio a cui comincia la discesa. Il diorama la usa come guida in rioneDrop.
    """
    def rim_e(n):
        for (e0, n0), (e1, n1) in zip(EAST_RIM, EAST_RIM[1:]):
            if min(n0, n1) <= n <= max(n0, n1):
                return e0 + (n - n0) / ((n1 - n0) or 1) * (e1 - e0)
    S = np.arange(0, 301, 5)
    depth, width = [], []
    for n in range(RIONI_N[0], RIONI_N[1] + 1, RIONI_N[2]):
        e = rim_e(n)
        H = np.array([float(ground_at(e + s, n)) for s in S])
        plateau, h45, h80 = H[S >= 220].max(), H[S == 45][0], H[S == 80][0]
        d = plateau - h45 + (h80 - h45) / 35 * 45 * 0.5
        depth.append(round(max(0.0, d) * RIONI_SCALA, 1))
        width.append(int(S[np.argmax(H >= plateau - 0.1 * (plateau - h45))]))
    print(f'  discesa dei rioni (quote reali × {RIONI_SCALA}): da {min(depth):.0f} a {max(depth):.0f} m, a partire da {min(width)}–{max(width)} m dal ciglio')
    return {'n0': RIONI_N[0], 'passo': RIONI_N[2], 'd': depth, 'w': width}


CENTRO = (-590, 690, -600, 830)   # m: CONFIG.terrain.proc del diorama più la sfumatura (230 m, 220 a sud)
CENTRO_PASSO = 20                 # m: passo della griglia della guida in GEO.centro
CENTRO_LONTANO = 120              # m dal ciglio est: più vicino la cella da 30 m del DSM prende dentro il canyon
CENTRO_NOTO = 150                 # m dal ciglio est: da qui la guida è nota, più vicino si prolunga piatta


def _masked_blur(a, known, sigma):
    """Sfocatura gaussiana dei soli valori noti (sigma in celle): media pesata, i buchi non contano."""
    w = known & np.isfinite(a)
    num, den = blur(np.where(w, a, 0.0), sigma), blur(w.astype(float), sigma)
    return num / np.maximum(den, 1e-9), den


def _masked_percentile(a, mask, half, q, least=8):
    """Percentile q su una finestra (2·half+1)² dei soli pixel della maschera; NaN dove ce ne sono meno di `least`."""
    from numpy.lib.stride_tricks import sliding_window_view
    size = 2 * half + 1
    A = sliding_window_view(np.pad(np.where(mask, a, np.nan), half, constant_values=np.nan), (size, size))
    cnt = np.isfinite(A).sum(axis=(2, 3))
    import warnings
    with warnings.catch_warnings(), np.errstate(all='ignore'):
        warnings.simplefilter('ignore', RuntimeWarning)               # finestre tutte vuote: diventano NaN
        out = np.nanpercentile(A.reshape(*A.shape[:2], -1), q, axis=2)
    return np.where(cnt >= least, out, np.nan)


def _rim_frame(rim, E, N):
    """Distanza con segno dal ciglio est (+ verso la città), punto del ciglio più vicino e normale verso la città."""
    P = np.asarray(rim, float)
    best = np.full(E.shape, np.inf)
    out = {k: np.zeros(E.shape) for k in ('re', 'rn', 'ue', 'un', 'cross')}
    for (e0, n0), (e1, n1) in zip(P, P[1:]):
        dx, dn = e1 - e0, n1 - n0
        L2 = dx * dx + dn * dn
        if L2 < 1e-9:
            continue
        t = np.clip(((E - e0) * dx + (N - n0) * dn) / L2, 0, 1)
        qe, qn = e0 + dx * t, n0 + dn * t
        d2 = (E - qe) ** 2 + (N - qn) ** 2
        k = d2 < best
        best[k] = d2[k]
        l = math.sqrt(L2)
        for key, v in (('re', qe), ('rn', qn), ('ue', np.full(E.shape, dn / l)), ('un', np.full(E.shape, -dx / l)),
                       ('cross', dx * (N - n0) - dn * (E - e0))):
            out[key][k] = v[k]
    # la normale (dn, −dx) del verso sud → nord guarda a est, cioè verso la città (cross < 0 oltre il ciglio)
    S = np.sqrt(best) * np.where(out['cross'] < 0, 1, -1)
    return S, out


CANYON = (-360, 460, -380, 600)    # m: CONFIG.terrain.proc del diorama, dove canyon e rioni sono disegnati a mano
CANYON_PASSO = 8                   # m: il passo dei fogli del DTM


def canyon_grid(dtm_at):
    """
    Blocco 6, passo 4: il DTM della Regione Puglia a 8 m sul terreno disegnato a mano (GEO.canyon, quote rispetto a quota0 a
    0,1 m). Il diorama ne prende la forma delle pareti e dei gradoni tra il fondo (riverY) e i cigli, che restano linee
    di taglio verticale disegnate a mano: qui il DTM a 8 m smussa il salto del ciglio, e la sua quota vicino al ciglio si usa
    solo come profilo sotto il taglio.
    """
    E = np.arange(CANYON[0], CANYON[1] + 1, CANYON_PASSO, dtype=float)
    N = np.arange(CANYON[2], CANYON[3] + 1, CANYON_PASSO, dtype=float)
    EE, NN = np.meshgrid(E, N)
    Z = dtm_at(EE, NN) - ALT0
    if np.isnan(Z).any():
        F, _ = _masked_blur(Z, np.isfinite(Z), 3.0)
        Z = np.where(np.isfinite(Z), Z, F)
    q = np.round(Z * 10).astype(int)
    dati = []
    for row in q:
        dati += [int(row[0])] + [int(v) for v in np.diff(row)]
    print(f'  canyon dal DTM: griglia {len(E)} × {len(N)} ogni {CANYON_PASSO} m, da {Z.min():.1f} a {Z.max():.1f} m')
    return {'e0': CANYON[0], 'n0': CANYON[2], 'passo': CANYON_PASSO, 'nx': len(E), 'ny': len(N), 'q': 0.1, 'dati': varint(dati)}


def centro_guide(dem_at, east_rim, terreno=False):
    """
    Guida delle quote del centro storico (blocco N1): la quota vera del suolo dal DSM Copernicus grezzo,
    senza tetti, sulla zona del terreno disegnato a mano. Il diorama la usa per l'altopiano lato città;
    canyon, cigli, falesia, gradoni e discesa dei rioni restano disegnati a mano.
    - griglia a 10 m; percentile 20% su 90 m dei soli pixel a più di 120 m dal ciglio est (vicino al
      ciglio la cella da 30 m prende dentro il canyon: la Cattedrale verrebbe −14 m invece di −0,3);
    - sfocatura dei soli valori noti (35 m), noti solo oltre 150 m dal ciglio;
    - verso il ciglio (e oltre) la guida si prolunga piatta lungo la normale al ciglio;
    - smusso finale (20 m), griglia di GEO a 20 m con quote a 0,1 m;
    - `tr`: la guida sul ciglio est ogni 10 m di nord (il ciglio est è una funzione del nord).
    """
    st = 10
    E = np.arange(CENTRO[0], CENTRO[1] + 1, st, dtype=float)
    N = np.arange(CENTRO[2], CENTRO[3] + 1, st, dtype=float)
    EE, NN = np.meshgrid(E, N)
    Z = dem_at(EE, NN) - ALT0
    S, R = _rim_frame(east_rim, EE, NN)
    # blocco 6: il DTM è già solo terreno, niente percentile basso (sui pendii abbasserebbe l'altopiano)
    P = np.where(S > CENTRO_LONTANO, Z, np.nan) if terreno else _masked_percentile(Z, S > CENTRO_LONTANO, 4, 20)
    B, _ = _masked_blur(P, np.isfinite(P) & (S > CENTRO_NOTO), 3.5)
    known = (S > CENTRO_NOTO) & np.isfinite(P)
    # prolungamento piatto: il valore a 160 m dal ciglio, lungo la normale verso la città
    reach = CENTRO_NOTO + 10
    te, tn = R['re'] + R['ue'] * reach, R['rn'] + R['un'] * reach
    x, y = np.clip((te - E[0]) / st, 0, len(E) - 1.001), np.clip((tn - N[0]) / st, 0, len(N) - 1.001)
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - i, y - j
    Bk = np.where(known, B, np.nan)
    ext = (Bk[j, i] * (1 - fx) * (1 - fy) + Bk[j, i + 1] * fx * (1 - fy) + Bk[j + 1, i] * (1 - fx) * fy + Bk[j + 1, i + 1] * fx * fy)
    U = np.where(known, B, ext)
    # dove anche il punto lungo la normale non è noto (agli angoli), una media dei vicini noti
    F, _ = _masked_blur(U, np.isfinite(U), 5.0)
    U = np.where(np.isfinite(U), U, F)
    T = blur(U, 2.0)
    k = CENTRO_PASSO // st
    G = T[::k, ::k]
    q = np.round(G * 10).astype(int)
    dati = []
    for row in q:
        dati += [int(row[0])] + [int(v) for v in np.diff(row)]
    # guida sul ciglio est ogni 10 m di nord
    rim = np.asarray(east_rim, float)
    ns = np.arange(CENTRO[2], CENTRO[3] + 1, 10.0)
    tr = []
    for n in ns:
        kk = int(np.clip(np.searchsorted(rim[:, 1], n), 1, len(rim) - 1))
        (e0, n0), (e1, n1) = rim[kk - 1], rim[kk]
        f = float(np.clip((n - n0) / ((n1 - n0) or 1), 0, 1))
        e = e0 + f * (e1 - e0)
        xx, yy = np.clip((e - E[0]) / st, 0, len(E) - 1.001), np.clip((n - N[0]) / st, 0, len(N) - 1.001)
        ii, jj = int(xx), int(yy)
        ax, ay = xx - ii, yy - jj
        tr.append(round(float(T[jj, ii] * (1 - ax) * (1 - ay) + T[jj, ii + 1] * ax * (1 - ay) + T[jj + 1, ii] * (1 - ax) * ay + T[jj + 1, ii + 1] * ax * ay), 1))
    at = lambda e, n: float(T[int(round((n - N[0]) / st)), int(round((e - E[0]) / st))])
    print(f'  guida del centro storico: griglia {G.shape[1]} × {G.shape[0]} ogni {CENTRO_PASSO} m, da {G.min():.1f} a {G.max():.1f} m; '
          f'Cattedrale {at(10, 10):.1f}, Piazza della Repubblica {at(320, 0):.1f}, San Francesco {at(230, 220):.1f}')
    _, piazza = superfici()
    return {'e0': CENTRO[0], 'n0': CENTRO[2], 'passo': CENTRO_PASSO, 'nx': G.shape[1], 'ny': G.shape[0], 'q': 0.1,
            'dati': varint(dati), 'tr0': CENTRO[2], 'tr': tr,
            'piazza': flat(piazza.simplify(0.3).exterior.coords[:-1]) if piazza is not None else []}


def smooth_line(pts, k=2):
    """Media mobile su una polilinea (estremi compresi)."""
    return [tuple(np.mean(pts[max(0, i - k):i + k + 1], axis=0)) for i in range(len(pts))] if len(pts) > 2 else pts


# ─────────────────────────────────────────────────────────────────────────────
# 5. Scrittura dei dati in dati/geo.json
# ─────────────────────────────────────────────────────────────────────────────
CLASS_CODE = {'secondary': 0, 'tertiary': 1, 'residential': 2, 'unclassified': 2, 'living_street': 3,
              'pedestrian': 4, 'footway': 5, 'path': 5, 'steps': 5, 'track': 6, 'unknown': 2}


COPERNICUS = ('produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 '
              'provided under COPERNICUS by the European Union and ESA; all rights reserved')
DTM_PUGLIA = f'DTM © Regione Puglia, SIT Puglia ({fogli_puglia.elenco()}; per il bosco {', '.join(fogli_puglia.BOSCO)}; 2008), licenza IODL 2.0'
ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'


def flat(coords, digits=1):
    return [round(v, digits) for p in coords for v in p]


def varint(values):
    """
    Interi con segno → stringa compatta: ogni carattere porta 5 bit del valore (a zigzag)
    più un bit che dice se il numero continua. Decodificata da CODEC in index.html.
    """
    out = []
    for v in values:
        z = v * 2 if v >= 0 else -v * 2 - 1
        while True:
            c, z = z & 31, z >> 5
            out.append(ALPHABET[c | (32 if z else 0)])
            if not z:
                break
    return ''.join(out)


def ring_ints(coords, q):
    """Anello a passo q (m), dall'angolo sud-ovest della zolla: primo punto assoluto, poi differenze."""
    pts = [(round((x - BOUND[0]) / q), round((y - BOUND[2]) / q)) for x, y in coords]
    pts = [p for i, p in enumerate(pts) if p != pts[i - 1]] if len(pts) > 1 else pts
    out = [len(pts), *pts[0]]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        out += [x1 - x0, y1 - y0]
    return out


def dm_ints(flat_coords):
    """Linea piatta a 0,1 m → interi: numero di punti, primo punto in dm, poi differenze. Senza perdite."""
    q = [round(v * 10) for v in flat_coords]
    return [len(q) // 2, *q[:2], *(q[k] - q[k - 2] for k in range(2, len(q)))]


def encode(edges, deco, pos, buildings, city, arches, feats, extra):
    names, name_idx = [], {}

    def nid(s):
        if not s:
            return -1
        if s not in name_idx:
            name_idx[s] = len(names)
            names.append(s)
        return name_idx[s]

    node_ids = {}
    nodes = []
    for e in edges:
        for n in (e['a'], e['b']):
            if n not in node_ids:
                node_ids[n] = len(nodes)
                nodes.append(pos[n])

    def flags(e):
        surf = e.get('surf') or {}
        code = max(surf, key=surf.get) if surf else 0          # blocco N1: superficie OSM (bit 128, 256, 512)
        return ((1 if e['bridge'] else 0) | (2 if e['foot'] else 0) | (4 if e.get('turn') else 0)
                | (8 if e['cls'] in ('track', 'path') else 0) | (16 if e.get('urban') else 0) | (32 if e.get('walk') else 0)
                | (64 if e.get('tunnel') else 0) | (code << 7))
    # Vie, vie decorative ed edifici del centro storico in forma compatta (CODEC), a 0,1 m come prima:
    # index.html li riporta alle righe di sempre in DATA.unpack().
    E = []
    for e in edges:
        poly = list(e['poly'])
        poly[0], poly[-1] = pos[e['a']], pos[e['b']]        # estremi esattamente sui nodi
        E += [node_ids[e['a']], node_ids[e['b']], CLASS_CODE.get(e['cls'], 2), nid(e['name']), flags(e),
              round(e['width'] * 10), *dm_ints(flat(poly))]
    D = []
    for e in deco:
        D += [CLASS_CODE.get(e['cls'], 2), nid(e['name']), flags(e), round(e['width'] * 10), *dm_ints(flat(e['poly']))]
    B = []
    for b in buildings:
        rings = [flat(b['poly'].exterior.coords[:-1])] + [flat(r.coords[:-1]) for r in b['poly'].interiors]
        B += [b['kind'], nid(b['name']), round((b['height'] or 0) * 10), len(rings)]
        for r in rings:
            B += dm_ints(r)
    # Edifici della città moderna: tipo, nome, altezza in dm, anelli a passo di 0,25 m.
    C = []
    for b in city:
        rings = [b['poly'].exterior] + list(b['poly'].interiors)
        C += [b['kind'], nid(b['name']) + 1, round(b['height'] * 10), len(rings)]
        for r in rings:
            C += ring_ints(r.coords[:-1], 0.25)

    def griglia(z, passo):                                     # quote a passo di 0,25 m, differenze lungo la riga
        q = np.round((z - ALT0) / 0.25).astype(int)
        return {'passo': passo, 'nx': z.shape[1], 'ny': z.shape[0], 'q': 0.25,
                'dati': varint([int(v) for row in q for v in (row[0], *np.diff(row))])}
    cov, runs = extra['cover'].ravel(), []
    k = 0
    while k < len(cov):
        j = k
        while j < len(cov) and cov[j] == cov[k]:
            j += 1
        runs += [int(cov[k]), j - k]
        k = j
    geo = {
        'meta': {
            'fonte': f'Overture Maps Foundation {RELEASE.split("/")[-1]} · © OpenStreetMap contributors (ODbL)',
            'quote': COPERNICUS,
            **({'dtm': DTM_PUGLIA} if ALT0 == ALT0_DTM else {}),
            'origine': list(ORIGIN), 'area': list(BOUND), 'zolle': [list(z) for z in ZOLLE],
            'fogli': fogli_puglia.meta(),
            'elenco_zolle': [{'id': i, 'nome': nome, 'tipo': tipo, 'scala': scala, 'box': list(z), 'dati': 'geo'} for i, nome, tipo, scala, z in ELENCO_ZOLLE],
            'z0': list(Z0), 'riquadro': TILE, 'quota0': ALT0,
        },
        'names': names,
        'nodes': varint(dm_ints(flat(nodes))),
        'edges': varint(E),
        'deco': varint(D),
        'buildings': varint(B),
        'city': varint(C),
        'cover': {'passo': COVER_STEP, 'nx': extra['cover'].shape[1], 'ny': extra['cover'].shape[0], 'dati': varint(runs)},
        'arches': [[nid(a['name']), a['width'], flat(a['poly'].exterior.coords[:-1])] for a in arches],
        'river': flat(feats['river'].coords),
        'riverY': [round(float(y) - ALT0, 1) for y in extra['riverY']],
        **({'riverW': [round(w, 1) for w in extra['riverW']]} if extra.get('riverW') else {}),
        'cliffs': [flat(c.coords) for c in feats['cliffs']],
        'walls': [flat(w.coords) for w in feats['walls'] if w.geom_type == 'LineString'],
        'views': [[round(g.centroid.x, 1), round(g.centroid.y, 1), nid(n)] for g, n in feats['views']],
        'bridges': [flat(b.coords) for b in feats['bridges']],
        'areas': [[c, flat(g.exterior.coords[:-1])] for c, g in feats['areas']],
        'places': [[round(e, 1), round(n, 1), nid(nm), c] for e, n, nm, c in feats['places'] if nm],
        'pois': [[e, n, nid(nm), kind, osm, wd or ''] for e, n, nm, kind, osm, wd in extra['pois']],
        'steps': [[nid(nm), flat(g.coords)] for nm, g in feats['steps']],
        'rims': {'east': flat(extra['rims'][0]), 'west': flat(extra['rims'][1])},
        'rioni': extra['rioni'],
        'centro': extra['centro'],
        **({'canyon': extra['canyon']} if extra.get('canyon') else {}),
        'bosco': extra['bosco'],
        'botromagno': extra['botromagno'],
        'sport': extra['sport'],
        'm2': extra['m2'],
        'meninni': extra['meninni'],
        'villette': extra['villette'],
        'capotenda': extra['capotenda'],
        'muretti_no': extra['muretti_no'],
        'bordi_cave': extra['bordi_cave'],
        'uliveti': extra['uliveti'],
        **({'campi': [{'q': CAMPI_Q, 'box': list(zona), 'dati': varint([v for tipo, ang, p in campi for v in (tipo, ang, *ring_ints(p.exterior.coords[:-1], CAMPI_Q))])}
                      for zona, campi in extra['campi']]} if extra.get('campi') else {}),
        **({'cimitero': extra['cimitero']} if extra.get('cimitero') else {}),
        **({'cave': extra['cave']} if extra.get('cave') else {}),
        **({'tufara': extra['tufara']} if extra.get('tufara') else {}),
        **({'canyon_nord': extra['canyon_nord']} if extra.get('canyon_nord') else {}),
        **({'parco': extra['parco']} if extra.get('parco') else {}),
        **({'pinete': extra['pinete']} if extra.get('pinete') else {}),
        'scacchi': extra['scacchi'],
        'sportland': extra['sportland'],
    }
    # JSON con una chiave per riga (e un elemento per riga nelle liste lunghe), così i diff restano leggibili
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    keys = []
    for k, v in geo.items():
        if k in ('arches', 'places', 'pois', 'areas', 'cliffs', 'walls', 'views', 'bridges', 'steps'):
            keys.append(f'  {dump(k)}: [\n' + ',\n'.join(f'    {dump(x)}' for x in v) + '\n  ]')
        else:
            keys.append(f'  {dump(k)}: {dump(v)}')
    quote = {
        '_nota': 'Generato da tools/genera_dati.py: non modificare a mano. Quote del terreno fuori dal centro storico, rispetto a meta.quota0 di geo.json: '
                 'righe da sud a nord, differenze lungo la riga in unità di q metri (CODEC). `dem` è la griglia larga di tutta l\'area, `fini` quelle delle zolle coperte dal DTM '
                 '(dove c\'è, vale la fine); `fascia` sono gli scarti del DTM grezzo a 7,5 m nel canyon, a nord-ovest, a sud e a nord del Ponte Acquedotto, e `ripe` quelli delle linee quotate della CTR, in più, nella gola a sud e dal ponte alla pineta; `boschi` gli scarti che danno alle zone Quercus e vivaio il rilievo del DTM. Dati.carica le mette in GEO.dem, GEO.fini, GEO.fascia e GEO.ripe.',
        'dem': griglia(extra['ground'], DEM_STEP),
        'fini': [{'zolla': f['zolla'], 'e0': f['e0'], 'n0': f['n0'], **griglia(f['z'], FINE_STEP)} for f in extra['fini']],
    }
    if extra.get('fascia'):
        def scarti(F, passo=FASCIA_PASSO):
            q = np.round(F['z'] / FASCIA_Q).astype(int)
            return {'e0': F['e0'], 'n0': F['n0'], 'passo': passo, 'nx': q.shape[1], 'ny': q.shape[0], 'q': FASCIA_Q,
                    'dati': varint([int(v) for row in q for v in (row[0], *np.diff(row))])}
        quote['fascia'] = [scarti(F) for F in extra['fascia']]
        quote['ripe'] = [scarti(R, RIPE_PASSO) for R in extra['ripe']]
        if extra.get('boschi'):
            quote['boschi'] = [scarti(extra['boschi'], FINE_STEP)]
    righe = lambda v: '[\n' + ',\n'.join(f'    {dump(x)}' for x in v) + '\n  ]' if v else '[]'
    opere_txt = '{\n' + ',\n'.join(f'  {dump(k)}: {righe(v) if isinstance(v, list) else dump(v)}' for k, v in extra['opere'].items()) + '\n}\n'
    return '{\n' + ',\n'.join(keys) + '\n}\n', opere_txt, '{\n' + ',\n'.join(f'  {dump(k)}: {dump(v)}' for k, v in quote.items()) + '\n}\n'


def write_geo(text: str, opere_txt: str, quote: str):
    """Scrive dati/geo.json, dati/opere.json e dati/quote.json, che index.html carica con fetch() all'avvio (refactor v2, passo 3)."""
    json.loads(text), json.loads(opere_txt), json.loads(quote)         # devono essere JSON validi: altrimenti non si scrive niente
    QUOTE_JSON.write_text(quote, encoding='utf-8')
    OPERE_JSON.write_text(opere_txt, encoding='utf-8')
    print(f'  {OPERE_JSON.relative_to(ROOT)} aggiornato ({len(opere_txt.encode()) / 1024:.0f} KB di dati)')
    print(f'  {QUOTE_JSON.relative_to(ROOT)} aggiornato ({len(quote.encode()) / 1024:.0f} KB di dati)')
    GEO_JSON.parent.mkdir(exist_ok=True)
    GEO_JSON.write_text(text, encoding='utf-8')
    print(f'  {GEO_JSON.relative_to(ROOT)} aggiornato ({len(text.encode()) / 1024:.0f} KB di dati)')
    zolle.dividi(ROOT)                                   # edifici della città e quote fini in dati/zolle/ (tools/zolle.py)
    aggiorna_versioni()


def aggiorna_versioni():
    """Nuove versioni ?v= in src/dati.js e precaricamento in index.html (tools/precarica.mjs, refactor v2, passo 7)."""
    import subprocess
    try:
        subprocess.run(['node', str(ROOT / 'tools' / 'precarica.mjs')], check=True)
    except (OSError, subprocess.CalledProcessError) as e:
        print(f'  ATTENZIONE: versioni dei dati non aggiornate ({e}): lancia `node tools/precarica.mjs`')


def preview(path, edges, deco, buildings, city, arches, feats, extra):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib.colors import ListedColormap
    W, H = BOUND[1] - BOUND[0], BOUND[3] - BOUND[2]
    fig, ax = plt.subplots(figsize=(W / 150, H / 150), dpi=90)
    tones = ['#f2ead8', '#e4dccb', '#b8d08a', '#7fa65a', '#eadca0', '#c9cf8f', '#d8d0d8', '#c8c0b0', '#9fd08a', '#efe2c8', '#c8c89a', '#c0b0a0', '#5f7f45']
    ax.imshow(extra['cover'], origin='lower', extent=(BOUND[0], BOUND[1], BOUND[2], BOUND[3]), cmap=ListedColormap(tones), vmin=0, vmax=12, interpolation='nearest')
    g = extra['ground']
    ax.contour(np.linspace(BOUND[0], BOUND[1], g.shape[1]), np.linspace(BOUND[2], BOUND[3], g.shape[0]), g, levels=np.arange(250, 460, 5), colors='#8a7a60', linewidths=0.3)
    for b in buildings + city:
        x, y = b['poly'].exterior.xy
        ax.fill(x, y, color='#b0452a' if b['kind'] in (1, 2, 7) else '#dccaa0' if b in buildings else '#c8b48a', lw=0)
    for e in deco:
        x, y = zip(*e['poly'])
        ax.plot(x, y, color='#9a9a9a', lw=e['width'] * 0.25, alpha=0.8)
    for e in edges:
        x, y = zip(*e['poly'])
        c = '#e8a23a' if e['bridge'] else '#6a8a3a' if e['cls'] == 'track' else '#8fb8a8' if e['foot'] or e.get('turn') else '#3a4a6a' if e.get('urban') else '#6a5a8a'
        ax.plot(x, y, color=c, lw=e['width'] * 0.25)
    for r in extra['rails']:
        ax.plot(*r['line'].xy, color='#222', lw=1.2, ls='--' if r['bridge'] else '-')
    for a in arches:
        x, y = a['poly'].exterior.xy
        ax.fill(x, y, color='#7a2ea0', lw=0)
    x, y = feats['river'].xy
    ax.plot(x, y, color='#2a7fd4', lw=2)
    for rim, c in ((extra['rims'][0], 'r'), (extra['rims'][1], 'm')):
        ax.plot(*zip(*rim), c + '--', lw=1)
    for z, st in ((Z0, 'k:'), *((z, 'k-') for z in ZOLLE)):
        ax.plot([z[0], z[1], z[1], z[0], z[0]], [z[2], z[2], z[3], z[3], z[2]], st, lw=1)
    for e, n, nm, kind, *_ in extra['pois']:
        ax.plot(e, n, 'k.', ms=3)
        ax.text(e + 6, n + 6, nm, fontsize=4)
    ax.set_xlim(BOUND[0], BOUND[1]); ax.set_ylim(BOUND[2], BOUND[3]); ax.set_aspect('equal')
    plt.tight_layout(); plt.savefig(path)
    print(f'  anteprima: {path}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--forza', action='store_true', help='riscarica i dati ignorando la cache')
    ap.add_argument('--anteprima', metavar='PNG', help='salva una mappa di controllo (richiede matplotlib)')
    args = ap.parse_args()
    t0 = time.time()
    print('1. Download (Overture Maps, OpenStreetMap via Overpass, Copernicus GLO-30)')
    data = {name: download(name, tt, args.forza) for name, tt in THEMES.items()}
    striscia_ovest(data, args.forza)
    osm = overpass()
    dem_at = load_dem()
    global ALT0
    dtm_at = load_dtm() if USA_DTM else None
    if dtm_at is not None:
        ALT0 = ALT0_DTM
    print(f'  quota0 = {ALT0} m s.l.m. ({"DTM Regione Puglia" if dtm_at else "Copernicus"})')
    print('2. Edifici')
    buildings = build_buildings(data['building'])
    castle = castle_outline(osm)
    if castle is not None:
        # la relazione OSM building=castle (r6148325) arriva da Overture come un edificio anonimo con la stessa sagoma
        buildings = [b for b in buildings if b['poly'].intersection(castle).area < 0.3 * b['poly'].area]
        buildings.append({'poly': castle, 'kind': CITY_KIND['castle'], 'cls': 'castle', 'name': 'Castello Svevo', 'height': 8.0, 'level': 0})
    buildings = chiese_aree(buildings)          # blocco N3: la navata di San Nicola
    # Blocco L: edifici reali attorno all'area Quercus e al vivaio (al posto della capanna generica)
    bosco_osm = overpass_bosco()
    buildings += bosco_buildings(bosco_osm)
    buildings = taglio_torri_4_8a(buildings)    # Blocco 4.8a: torri isolate e scuola di Corso Aldo Moro e Via Matteotti
    print('3. Rete stradale')
    edges, deco, pos = build_network(data, [b['poly'] for b in buildings], bosco_osm)
    buildings, arches = free_roads(edges + deco, pos, buildings)
    deco = deco_off_roads(edges, deco)
    print('4. Morfologia, quote reali, uso del suolo')
    feats = build_features(data)
    at, ground, light, _, _, at_cop = ground_model(dem_at, buildings, dtm_at)
    letto = at if dtm_at is None else (lambda e, n: np.where(np.isfinite(z := dtm_at(e, n)), z, at(e, n)))   # blocco 6
    rims = extend_rims(feats['river'], at_cop)          # blocco 6: i cigli restano quelli di prima (vincoli geometrici)
    rovine = overpass_cached('rovine', ROVINE_OVERPASS)
    buildings, bot = botromagno(rovine, feats['river'], rims[1], buildings)
    vigna = vigna_botromagno(data['segment'])
    filari = uliveti(data['segment'])
    cover = land_cover(data, buildings, bosco_osm, bot['rock'], vigna, filari)
    if dtm_at is not None:
        suolo_cave(cover, dtm_at)
    old = [b for b in buildings if inside(b['poly'].centroid.coords[0], Z0)]
    city = city_buildings([b for b in buildings if not inside(b['poly'].centroid.coords[0], Z0)], cover)
    print(f'  edifici: {len(old)} nel centro storico, {len(city)} nella città')
    altezze_ctr(city)
    versante(old, bot)
    ruderi(old, rovine)
    villette(city)                              # blocco N4b: prima dei piani, che per le villette sono da 3 m
    livelli(old, city)
    city, sport = stadio_fiera(overpass_cached('stadio_fiera', STADIO_FIERA_OVERPASS), city)
    corpi_earth(city)
    name_places(old, city)
    meninni_ruderi(city)
    scacchi = casino_scacchi(city)
    sport_n5b = sportland(city)
    city = dopo_quelli_di_prima(city)
    cimitero, suoli = cimitero_ctr(city, edges + deco) if dtm_at else (None, [])      # dopo: le cappelle in più stanno in fondo a tutti
    parco = parco_ctr(edges + deco, deco) if dtm_at else None
    tufara = tufara_ctr(city, dtm_at, Polygon(list(zip(cimitero['recinto'][::2], cimitero['recinto'][1::2])))) if dtm_at else None
    city += isolati_ctr(city)                   # in fondo a tutti: il posto degli altri non cambia
    city += masseria_edifici(edges)
    # Branch quote-dtm: le quote di binari, ponti e rilevati, che il DTM non può dare (tools/opere.py)
    fini = quote_fini(dtm_at, ground)
    # Canyon a nord-ovest: asse e acqua del torrente dalla CTR, forme dal DTM grezzo (dopo i cigli e Botromagno, che restano quelli di prima)
    riverY, largo, fascia, ripe = river_bed(feats['river'], letto, 30 if dtm_at else 60), None, None, None
    if dtm_at is not None:
        feats['river'], largo, (giu, sud) = asse_ctr(feats['river'])
        riverY = letto_ctr(feats['river'], largo, riverY[giu:sud], dtm_at)
        boschi = rilievo_bosco(ground)
        fascia = quote_fascia(dtm_at, fini, feats['river'], ground, boschi)
        ripe = [quote_ripe(fini, fascia, feats['river']), quote_ripe(fini, fascia, feats['river'], RIPE_PONTE, 'a nord del ponte'),
                *(quote_ripe(fini, fascia, feats['river'], riquadro, nome, asse, larga, sfuma) for nome, riquadro, asse, larga, sfuma in RIPE_ALTRE)]
    rails = build_rails(data)
    extra = {
        'opere': opere.dati(rails, edges, griglia_diorama(ground, fini, fascia), dtm_at or at, fogli_puglia.zip_ctr(), ALT0,
                            lambda e: in_z0(e) or e['name'] == BRIDGE_ROUTE_NAME),
        'ground': ground, 'fini': fini, 'boschi': boschi if dtm_at else None, 'cover': cover, 'rails': rails, 'pois': city_pois(osm),
        'riverY': riverY, 'riverW': largo, 'fascia': fascia, 'ripe': ripe, 'rims': cigli_veri(rims),
        'canyon': canyon_grid(dtm_at) if dtm_at else None,
        'rioni': rioni_profile(at_cop), 'centro': centro_guide(at if dtm_at else dem_at, rims[0], dtm_at is not None), 'bosco': bosco_features(bosco_osm),
        'sport': sport, 'm2': luoghi_m2(osm_m2()),
        'meninni': {'muro': [flat(m) for m in MURO_MENINNI], 'cancello': list(CANCELLO_MENINNI)},
        'villette': villette_dati(city),
        'capotenda': {'vigna': flat(vigna.exterior.coords[:-1])},
        'muretti_no': muretti_nordovest(edges + deco, city),
        'bordi_cave': bordi_cave(edges, deco, city),
        'uliveti': [[ang] + flat(p.exterior.coords[:-1]) for _, p, ang in filari],
        'campi': [campi_ctr(CAMPI_BOX), campi_ctr(CAMPI_SUD, suoli), *bosco_suoli(edges)] if dtm_at else None,
        'cimitero': cimitero, 'cave': cave_ctr(dtm_at, city, edges + deco) if dtm_at else None,
        'tufara': tufara, 'canyon_nord': canyon_nord_ctr(dtm_at, edges) if dtm_at else None, 'parco': parco, 'pinete': pinete_ctr(edges + deco), 'scacchi': scacchi, 'sportland': sport_n5b,
        'botromagno': {'rovine': [flat(r.exterior.coords[:-1]) for r in bot['ruins']],
                       'scavi': flat(bot['scavi'].simplify(0.5).exterior.coords[:-1]) if bot['scavi'] is not None else []},
    }
    print('5. Scrittura')
    write_geo(*encode(edges, deco, pos, old, city, arches, feats, extra))
    print(f'  fatto in {time.time() - t0:.0f} s')
    if args.anteprima:
        preview(args.anteprima, edges, deco, old, city, arches, feats, extra)


if __name__ == '__main__':
    sys.exit(main())
