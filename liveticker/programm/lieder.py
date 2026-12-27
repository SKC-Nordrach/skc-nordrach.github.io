"""Eigene Lieder fuer die Probewuerfe: ordnet die in der App gewaehlten Lieder der Aufstellung zu und oeffnet sie in Spotify."""
import os
import re
import sys
import unicodedata
import webbrowser

ID = re.compile(r"[A-Za-z0-9]{22}")


def _schluessel(name):
    """'Müller, Hans-Peter' und 'Hans-Peter Mueller' ergeben dasselbe."""
    n = name.casefold()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        n = n.replace(a, b)
    n = "".join(z for z in unicodedata.normalize("NFD", n) if not unicodedata.combining(z))
    return tuple(sorted(re.findall(r"[a-z]+", n)))


def ordne(namen, liste):
    """Je Platz der Aufstellung {"t": Titel, "id": Kennung} oder None.

    liste: [{"n": "Nachname, Vorname", "p": Platz in der App oder None, "t", "id"}]. Der Name am PC gilt; nur wo keiner
    steht, zaehlt die Aufstellung in der App."""
    gueltig = [e for e in liste if isinstance(e, dict) and ID.fullmatch(str(e.get("id"))) and e.get("t")]
    keys, plaetze = [_schluessel(str(e.get("n", ""))) for e in gueltig], [_schluessel(n) for n in namen]
    aus = []
    for i, k in enumerate(plaetze):
        treffer = ([j for j, q in enumerate(keys) if q == k] if k else
                   [j for j, e in enumerate(gueltig) if e.get("p") == i and keys[j] not in plaetze])
        aus.append({"t": str(gueltig[treffer[0]]["t"])[:100], "id": gueltig[treffer[0]]["id"]} if len(treffer) == 1 else None)
    return aus


def _spotify_da():
    if sys.platform != "win32":
        return False
    import winreg
    try:
        winreg.CloseKey(winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, "spotify"))
        return True
    except OSError:
        return False


def oeffne(ident):
    """Oeffnet das Lied im Programm Spotify, ohne Spotify am PC im Browser. Liefert True, wenn es das Programm war."""
    if not ID.fullmatch(str(ident)):
        raise ValueError("Dieses Lied gibt es nicht.")
    if _spotify_da():
        try:
            os.startfile(f"spotify:track:{ident}")
            return True
        except OSError:
            pass
    webbrowser.open(f"https://open.spotify.com/track/{ident}")
    return False
