"""Misura una facciata su uno screenshot di Street View (lavoro-mappa, 08/12/2026).

Maps nel Chrome vero (URL «…&map_action=pano&heading=H&pitch=P&fov=90») proietta con fov verticale (f = metà altezza / tan(fov/2))
(controllato sugli spigoli del palazzo rosso di Piazza Benedetto XIII). Dati la posizione del panorama
(dall'URL dopo il caricamento), heading, pitch e i due spigoli del fronte (a = sinistro, b = destro,
coordinate del diorama), ogni pixel diventa [x metri dallo spigolo sinistro, quota sopra la strada].

Uso:  python3 tools/sv_misura.py LxA LAT LON H P  aE aN bE bN  x,y [x,y …]   (LxA = dimensioni dello screenshot, «LxAx60» se fov=60)
"""
import math
import sys

OCCHIO = 2.5
F, CX, CY = 420.0, 728.0, 419.5


def locale(lat, lon):
    return (lon - 16.4134) * 84132, (lat - 40.8174) * 111132


def misura(cam, heading, pitch, a, b, x, y):
    H, P = math.radians(heading), math.radians(pitch)
    r, u = x - CX, CY - y
    fh = F * math.cos(P) - u * math.sin(P)
    v = F * math.sin(P) + u * math.cos(P)
    de, dn = fh * math.sin(H) + r * math.cos(H), fh * math.cos(H) - r * math.sin(H)
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    te, tn = (b[0] - a[0]) / L, (b[1] - a[1]) / L
    det = -de * tn + dn * te
    k = (-(a[0] - cam[0]) * tn + (a[1] - cam[1]) * te) / det
    s = (de * (a[1] - cam[1]) - dn * (a[0] - cam[0])) / det
    return s, k * v + OCCHIO


if __name__ == "__main__":
    W, Hh, *fov = map(float, sys.argv[1].split("x"))
    F, CX, CY = Hh / 2 / math.tan(math.radians((fov or [90])[0]) / 2), W / 2, Hh / 2
    lat, lon, heading, pitch, aE, aN, bE, bN = map(float, sys.argv[2:10])
    for p in sys.argv[10:]:
        x, y = map(float, p.split(","))
        s, q = misura(locale(lat, lon), heading, pitch, (aE, aN), (bE, bN), x, y)
        print(f"{p:>10}  x {s:6.2f}  y {q:6.2f}")
