#!/usr/bin/env python3
"""
Divide i dati pesanti per zolla (branch zolle-streaming): da dati/geo.json toglie gli edifici della città moderna (`city`) e
da dati/quote.json le griglie fini (`fini`), e li scrive in dati/zolle/<id>.json, un file per zolla. Solo libreria standard e
niente Internet: lavora sui file già generati. Lo chiama tools/genera_dati.py dopo la scrittura; si può lanciare a mano.

    python3 tools/zolle.py              divide (se i dati sono già divisi non fa nulla)

Formato di dati/zolle/<id>.json:
    origine   [lat, lon] dell'origine delle coordinate del file (oggi quella di Gravina per tutte: `to_local` non cambia; una
              zolla lontana avrà la sua e il diorama la riporta su Gravina);
    base      [e, n] rispetto a `origine` da cui partono gli anelli degli edifici;
    quote     { fini: [griglie fini della zolla] } (solo zolle caricate all'avvio; e0 e n0 rispetto a `origine`);
    edifici   { q: passo in m, nomi: [...], indici: posto di ogni edificio nell'elenco intero (differenze, CODEC; è il
              seme dell'aspetto: non va perso), dati: tipo, nome + 1 in `nomi`, altezza in dm, anelli (come `city`) }.

Le zolle in A_RICHIESTA non si caricano all'avvio: i loro edifici arrivano quando serve un loro riquadro. Vie e quote
restano sempre all'avvio (la rete e il terreno sono uno solo), quindi le loro griglie fini restano in quote.json.
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
A_RICHIESTA: set[str] = set()          # id delle zolle caricate a richiesta (oggi nessuna)


def leggi_interi(s):
    v, mul = 0, 1
    for ch in s:
        c = ALPHABET.index(ch)
        v += (c & 31) * mul
        if c & 32:
            mul *= 32
            continue
        yield -(v + 1) // 2 if v % 2 else v // 2
        v, mul = 0, 1


def varint(valori):
    out = []
    for v in valori:
        z = v * 2 if v >= 0 else -v * 2 - 1
        while True:
            c, z = z & 31, z >> 5
            out.append(ALPHABET[c | (32 if z else 0)])
            if not z:
                break
    return ''.join(out)


def edifici(s):
    """Gli edifici di `city`: (tipo, nome + 1, altezza in dm, [anelli come interi: n, x0, y0, differenze…])."""
    it = leggi_interi(s)
    for tipo in it:
        nome, h, k = next(it), next(it), next(it)
        anelli = []
        for _ in range(k):
            n = next(it)
            anelli.append([n] + [next(it) for _ in range(2 * n)])
        yield tipo, nome, h, anelli


def centro(anello, base, q):
    """Media dei vertici dell'anello esterno, in metri."""
    x = y = sx = sy = 0
    for i in range(anello[0]):
        x += anello[1 + 2 * i]
        y += anello[2 + 2 * i]
        sx += x
        sy += y
    return base[0] + q * sx / anello[0], base[1] + q * sy / anello[0]


def quale(zolle, e, n):
    """La prima zolla dell'elenco che contiene il punto (come DATA.zolla), altrimenti la prima."""
    for z in zolle:
        a, b, c, d = z['box']
        if a <= e <= b and c <= n <= d:
            return z['id']
    return zolle[0]['id']


def dump(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':'))


def sostituisci(testo, chiave, riga):
    """Sostituisce (o toglie, con riga None) la riga di una chiave nel JSON a una chiave per riga."""
    righe = testo.split('\n')
    k = next(i for i, r in enumerate(righe) if r.startswith(f'  {dump(chiave)}:'))
    virgola = righe[k].endswith(',')
    if riga is None:
        del righe[k]
        if not virgola:                      # era l'ultima: la virgola passa alla penultima
            righe[k - 1] = righe[k - 1].rstrip(',')
    else:
        righe[k] = f'  {dump(chiave)}: {riga}{"," if virgola else ""}'
    return '\n'.join(righe)


def dividi(radice: Path = ROOT) -> list[str]:
    """Divide dati/geo.json e dati/quote.json di `radice`; restituisce gli id delle zolle scritte."""
    dati = radice / 'dati'
    geo_txt = (dati / 'geo.json').read_text(encoding='utf-8')
    quote_txt = (dati / 'quote.json').read_text(encoding='utf-8')
    geo, quote = json.loads(geo_txt), json.loads(quote_txt)
    if 'city' not in geo:
        print('  dati già divisi per zolla: niente da fare')
        return []
    meta = geo['meta']
    zolle, origine = meta['elenco_zolle'], meta['origine']
    base, q = [meta['area'][0], meta['area'][2]], 0.25

    per_zolla = {z['id']: [] for z in zolle}
    for i, b in enumerate(edifici(geo['city'])):
        per_zolla[quale(zolle, *centro(b[3][0], base, q))].append((i, b))
    fini = {}
    for f in quote.get('fini', []):
        fini.setdefault(f['zolla'], []).append(f)

    cartella = dati / 'zolle'
    cartella.mkdir(exist_ok=True)
    for vecchio in cartella.glob('*.json'):
        vecchio.unlink()
    scritte, restano = [], []
    for z in zolle:
        zid = z['id']
        case, griglie = per_zolla[zid], fini.get(zid, [])
        richiesta = zid in A_RICHIESTA
        if richiesta:
            restano += griglie
            griglie = []
        if not case and not griglie:
            z['dati'] = 'geo'
            continue
        nomi, indici, C, prima = [], [], [], 0
        for i, (tipo, nome, h, anelli) in case:
            n = 0
            if nome:
                s = geo['names'][nome - 1]
                if s not in nomi:
                    nomi.append(s)
                n = nomi.index(s) + 1
            indici.append(i - prima)
            prima = i
            C += [tipo, n, h, len(anelli)]
            for a in anelli:
                C += a
        parti = [
            ('_nota', 'Generato da tools/zolle.py: non modificare a mano (formato in testa allo script).'),
            ('versione', 1), ('id', zid), ('origine', origine), ('base', base),
        ]
        if griglie:
            parti.append(('quote', {'fini': griglie}))
        parti.append(('edifici', {'q': q, 'nomi': nomi, 'indici': varint(indici), 'dati': varint(C)}))
        testo = '{\n' + ',\n'.join(f'  {dump(k)}: {dump(v)}' for k, v in parti) + '\n}\n'
        (cartella / f'{zid}.json').write_text(testo, encoding='utf-8')
        z['dati'] = f'zolle/{zid}.json'
        z['avvio'] = not richiesta
        if richiesta:
            z['v'] = hashlib.sha256(testo.encode()).hexdigest()[:10]
        scritte.append(zid)
        print(f'  dati/zolle/{zid}.json: {len(case)} edifici, {len(griglie)} griglie fini ({len(testo.encode()) / 1024:.0f} KB)')

    geo_txt = sostituisci(sostituisci(geo_txt, 'city', None), 'meta', dump(meta))
    quote_txt = sostituisci(quote_txt, 'fini', dump(restano))
    json.loads(geo_txt), json.loads(quote_txt)
    (dati / 'geo.json').write_text(geo_txt, encoding='utf-8')
    (dati / 'quote.json').write_text(quote_txt, encoding='utf-8')
    return scritte


if __name__ == '__main__':
    import subprocess
    if dividi():
        subprocess.run(['node', str(ROOT / 'tools' / 'precarica.mjs')], check=True)
