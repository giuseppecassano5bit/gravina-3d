"""
Fase 4, blocco 8: i fogli della Regione Puglia (CTR 1:5000 e DTM a 8 m, SIT Puglia, licenza IODL 2.0) che il diorama usa o
userà, in un posto solo. Li leggono tools/genera_dati.py (DTM, attribuzione e `GEO.meta.fogli`), tools/dtm_puglia.py e
tools/ctr_puglia.py (zip predefiniti e fonte).

- `attivo`: i suoi zip sono nei Download del committente (fuori dal repository) e i dati entrano nel diorama;
- `previsto`: posto pronto, nessun dato. I confini non si scrivono qui a mano: quando gli zip arrivano li danno i file
  stessi (intestazione dei `.asc`, shapefile della CTR). Per farlo entrare: stato `attivo`, una zolla nuova in
  `ELENCO_ZOLLE` di genera_dati.py (con l'ok del committente) e i dati in un file suo (`dati/zolle/<id>.json`, Dati.zolla).
"""
from pathlib import Path

DOWNLOAD = Path.home() / 'Downloads'

FOGLI = (
    {'id': '454132', 'stato': 'attivo', 'nota': ''},
    {'id': '454143', 'stato': 'attivo', 'nota': ''},
    {'id': '454131', 'stato': 'attivo', 'nota': 'fascia nord della città e del P.I.P.: quote (DTM) e quote dei binari (CTR)'},
    {'id': '454144', 'stato': 'attivo', 'nota': 'fascia nord della città e del P.I.P.: quote (DTM) e quote dei binari (CTR)'},
)


def attivi():
    """Numeri dei fogli attivi, in ordine."""
    return [f['id'] for f in FOGLI if f['stato'] == 'attivo']


def zip_dtm(ids=None):
    """Percorsi degli zip del DTM (griglia ASCII) dei fogli, di norma quelli attivi."""
    return [DOWNLOAD / f'{i}_asc.zip' for i in (ids or attivi())]


def zip_ctr(ids=None):
    """Percorsi degli zip della CTR (shapefile) dei fogli, di norma quelli attivi."""
    return [DOWNLOAD / f'{i}_ctr.zip' for i in (ids or attivi())]


def elenco(ids=None):
    """«fogli 454132 e 454143» per fonti e attribuzioni."""
    ids = list(ids or attivi())
    return f'foglio {ids[0]}' if len(ids) == 1 else 'fogli ' + ', '.join(ids[:-1]) + ' e ' + ids[-1]


def meta():
    """Voce `fogli` di GEO.meta: tutti i fogli con il loro stato."""
    return [dict(f) for f in FOGLI]
