"""Holt die Aufstellung aus dem Fenster, in dem die Tabelle mit Heim (links) und Gast (rechts) zu sehen ist.

Nur auf Knopfdruck: jedes offene Fenster wird einmal aufgenommen, die Namen werden daraus gelesen. Die Aufnahmen
bleiben im Arbeitsspeicher und werden danach verworfen.
"""
import ctypes as C
import re
from ctypes import wintypes as W
from itertools import product
from pathlib import Path

import cv2
import numpy as np

from uebertragung import gleicher_gegner

LISTE = Path(__file__).with_name("spieler.txt")  # je Zeile "Name, Vorname;Club"


def _kaesten(grau):
    """Umrandete Namensfelder: helle Flaechen mit dunklerem Rand, viel breiter als hoch."""
    h, b = grau.shape
    r = []
    for fenster, ab in ((15, 6), (31, 12), (9, 14)):
        rand = cv2.adaptiveThreshold(grau, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, fenster, ab)
        n, _, werte, _ = cv2.connectedComponentsWithStats(rand, connectivity=4)
        for x, y, w, k, f in werte[1:]:
            if not (60 < w < b * .4 and 12 < k < h * .12 and 3.2 < w / k < 11 and f > w * k * .6):
                continue
            if all(abs(x - q[0]) + abs(y - q[1]) + abs(w - q[2]) + abs(k - q[3]) > .6 * k for q in r):
                r.append((int(x), int(y), int(w), int(k)))
    return r


def _spalten(kaesten):
    """Untereinander stehende, gleich breite Felder mit gleichem Abstand."""
    aus = []
    for start in sorted(kaesten, key=lambda q: q[1]):
        spalte = [start]
        while True:
            x, y, w, k = spalte[-1]
            nach = [q for q in kaesten if .85 * k < q[1] - y < 1.7 * k and abs(q[0] - x) < .35 * k and abs(q[2] - w) < .5 * k]
            if not nach:
                break
            spalte.append(min(nach, key=lambda q: q[1]))
        aus.append(spalte)
    aus.sort(key=len, reverse=True)
    beste = [s for s in aus if len(s) >= 4]
    if not beste:
        return None
    a = beste[0]
    for c in beste[1:]:
        weg = abs(c[0][0] - a[0][0])
        if weg > 1.5 * a[0][2] and abs(c[0][1] - a[0][1]) < 1.2 * a[0][3] and abs(c[0][2] - a[0][2]) < .5 * a[0][2]:
            return (a, c) if a[0][0] < c[0][0] else (c, a)
    return None


def _zeile(api, bild, zeichen="", art=7):
    """Text in einem Ausschnitt. Auf einheitliche Hoehe gebracht liest Tesseract am sichersten."""
    if bild.shape[0] < 6 or bild.shape[1] < 6:
        return "", 0
    f = 64 / bild.shape[0]
    g = cv2.resize(bild, None, fx=f, fy=f, interpolation=cv2.INTER_CUBIC if f > 1 else cv2.INTER_AREA)
    g = cv2.normalize(g, None, 0, 255, cv2.NORM_MINMAX)
    g = cv2.copyMakeBorder(g, 14, 14, 20, 20, cv2.BORDER_REPLICATE)
    api.SetVariable("tessedit_char_whitelist", zeichen)
    api.SetPageSegMode(art)
    api.SetImageBytes(g.tobytes(), g.shape[1], g.shape[0], 1, g.shape[1])
    api.SetSourceResolution(200)
    return api.GetUTF8Text().strip(), api.MeanTextConf()


def _name(text):
    text = re.sub(r"[^\w\s,.'/()-]", "", text.replace("’", "'")).strip(" ,.-_'/()")
    text = re.sub(r"\s+", " ", re.sub(r"\s*,\s*", ", ", text))
    return text[:40] if sum(c.isalpha() for c in text) >= 2 else ""


def _kopf(api, grau, spalte, links):
    """Mannschaftsname: Zeile ueber der Spaltenueberschrift, am aeusseren Rand der Felder ausgerichtet."""
    x, y, w, k = spalte[0]
    ab = spalte[1][1] - y
    o, u = max(0, round(y - 1.5 * ab)), max(0, round(y - .6 * ab))
    x0, x1 = (x - 1.1 * k, x + 2.3 * w) if links else (x - 1.3 * w, x + w + 1.1 * k)
    a = grau[o:u, max(0, round(x0)):round(x1)]
    if min(a.shape) < 8:
        return ""
    # nur die Buchstaben der Namenszeile behalten: alles, was den Rand beruehrt oder zu klein ist, faellt weg
    _, s = cv2.threshold(a, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    n, _, werte, _ = cv2.connectedComponentsWithStats(s)
    gut = [q for q in werte[1:] if q[1] > 0 and q[1] + q[3] < a.shape[0] and q[3] > a.shape[0] * .28]
    if not gut:
        return ""
    r = round(.12 * ab)
    oben, unten = min(q[1] for q in gut), max(q[1] + q[3] for q in gut)
    vorn, hinten = min(q[0] for q in gut), max(q[0] + q[2] for q in gut)
    return _zeile(api, a[max(0, oben - r):unten + r, max(0, vorn - r):hinten + r])[0]


def lies(bild, api):
    """{'name': {...}, 'spieler': {...}, 'unsicher': [...]} oder None, wenn im Bild keine Tabelle ist."""
    grau = cv2.cvtColor(bild, cv2.COLOR_BGR2GRAY) if bild.ndim == 3 else bild
    s = _spalten(_kaesten(grau))
    if not s:
        return None
    aus = {"name": {}, "spieler": {}, "unsicher": []}
    for team, spalte in zip(("heim", "gast"), s):
        hoch = float(np.median([q[3] for q in spalte]))
        namen = []
        for i, (x, y, w, k) in enumerate(spalte):
            d = max(2, round(k * .09))
            t, sicher = _zeile(api, grau[y + d:y + k - d, x + 2 * d:x + w - 2 * d])
            # Letztes Feld kann der Ersatzspieler sein (4er-Mannschaft): es ist etwas niedriger als die anderen
            if i >= 6 or i >= 4 and i == len(spalte) - 1 and k < .95 * hoch:
                break
            namen.append(_name(t))
            if namen[-1] and (sicher < 70 or "," not in namen[-1]):
                aus["unsicher"].append(namen[-1])
        aus["name"][team] = _name(_kopf(api, grau, spalte, team == "heim"))
        aus["spieler"][team] = (namen + [""] * 6)[:6]
    return aus if sum(map(bool, aus["spieler"]["heim"])) >= 2 else None


# --- Abgleich mit der Spielerliste ---
def _abstand(a, b):
    """Kleinste Zahl an Buchstaben, die zwischen a und b falsch, zu viel oder zu wenig sind."""
    z = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        vor, z[0] = z[0], i
        for j, y in enumerate(b, 1):
            vor, z[j] = z[j], min(z[j] + 1, z[j - 1] + 1, vor + (x != y))
    return z[-1]


def spielerliste():
    """[(Name, Club), ...]; leer, wenn die Datei fehlt."""
    try:
        zeilen = LISTE.read_text(encoding="utf-8-sig").splitlines()
    except (OSError, UnicodeDecodeError):
        return []
    return [tuple(q.strip() for q in z.split(";", 1)) for z in zeilen if ";" in z]


def passender_name(name, namen):
    """Der einzige Name der Liste, der bis auf Lesefehler oder ein abgeschnittenes Ende passt, sonst None."""
    def kern(n):
        return n.lower().replace(" ", "")
    k, wertung = kern(name), []
    for n in set(namen):
        m = kern(n)
        d = _abstand(k, m)
        if len(name) >= 18 and len(m) > len(k):  # lange Namen passen nicht ganz ins Feld der Tabelle
            d = min(d, _abstand(k, m[:len(k)]))
        wertung.append((d, n))
    wertung.sort()
    if not wertung or wertung[0][0] > (1 if len(k) < 12 else 2) or len(wertung) > 1 and wertung[1][0] < wertung[0][0] + 2:
        return None
    return wertung[0][1]


def gleiche_ab(r, liste):
    """Berichtigt gelesene Namen, aber nur mit Spielern des Clubs. Alles andere bleibt stehen und wird markiert."""
    r["berichtigt"] = []
    alle = {n for n, _ in liste}
    for team, namen in r["spieler"].items():
        club = [n for n, c in liste if gleicher_gegner(r["name"][team], c)]
        for i, n in enumerate(namen):
            if n in alle:
                r["unsicher"] = [u for u in r["unsicher"] if u != n]
            elif n and club:
                neu = passender_name(n, club)
                if neu and neu not in namen:
                    namen[i] = neu
                    r["berichtigt"].append([n, neu])
                r["unsicher"] = [u for u in r["unsicher"] if u != n] + [namen[i]]
    return r


# --- Satzzahlen fuer den Vergleich ---
def _varianten(api, bild, x, y, ab):
    """Moegliche Zahlen in einem Feld der Tabelle, die wahrscheinlichste zuerst; None, wenn das Feld leer ist."""
    c = bild[max(0, round(y - .42 * ab)):round(y + .42 * ab), max(0, round(x - .45 * ab)):round(x + .45 * ab)]
    if min(c.shape[:2]) < 8:
        return None
    h, b = c.shape[:2]
    c = c.astype(np.float32)
    farbe = np.median(c[h // 4:3 * h // 4, b // 5:4 * b // 5].reshape(-1, 3), 0)
    d = np.linalg.norm(c - farbe, axis=2)  # Abstand von der Feldfarbe: Schrift ist mal hell, mal dunkel
    if np.percentile(d[h // 4:3 * h // 4, b // 6:5 * b // 6], 95) < 45:
        return None
    f = 6
    d = cv2.resize(d, None, fx=f, fy=f, interpolation=cv2.INTER_CUBIC)
    h, b = d.shape
    d = np.clip(d / np.percentile(d[h // 4:3 * h // 4, b // 5:4 * b // 5], 98), 0, 1)
    aus = []
    for grenze in (.38, .3, .45, .52):
        n, _, w, _ = cv2.connectedComponentsWithStats((d > grenze).astype(np.uint8))
        w = [q for q in w[1:] if .12 * h < q[3] < .7 * h and q[2] < .72 * b and q[1] > .1 * h and q[1] + q[3] < .92 * h]
        if not w:
            continue
        x0, y0 = min(q[0] for q in w), min(q[1] for q in w)
        x1, y1 = max(q[0] + q[2] for q in w), max(q[1] + q[3] for q in w)
        q = ((1 - d[max(0, y0 - f):y1 + f, max(0, x0 - f):x1 + f]) * 255).astype(np.uint8)
        q = cv2.copyMakeBorder(q, f, f, f, f, cv2.BORDER_CONSTANT, value=255)
        z = re.sub(r"\D", "", _zeile(api, q, "0123456789")[0])
        if 1 <= len(z) <= 4 and int(z) not in aus:
            aus.append(int(z))
    return aus


def lies_zahlen(bild, api):
    """{'heim': [...], 'gast': [...]} mit je Zeile (name, saetze) oder None, wenn im Bild keine Tabelle ist.

    saetze: vier Zahlen, None bei unvollstaendiger Zeile, 'unlesbar', wenn die Saetze nicht zur Kegelsumme passen."""
    grau = cv2.cvtColor(bild, cv2.COLOR_BGR2GRAY)
    s = _spalten(_kaesten(grau))
    if not s:
        return None
    aus = {}
    for team, spalte, v in zip(("heim", "gast"), s, (1, -1)):
        ab = float(np.median(np.diff([q[1] for q in spalte])))
        zeilen = aus[team] = []
        for x, y, w, k in spalte[:6]:
            d = max(2, round(k * .09))
            name = _name(_zeile(api, grau[y + d:y + k - d, x + 2 * d:x + w - 2 * d])[0])
            rand = x + w if v > 0 else x
            z = [_varianten(api, bild, rand + v * (1.42 + .937 * i) * ab, y + k / 2, ab) for i in range(5)]
            if None in z:
                zeilen.append((name, None))
                continue
            # Die Kegelsumme ist die Gegenprobe. Nur eine eindeutige Loesung zaehlt.
            if all(z) and sum(q[0] for q in z[:4]) == z[4][0]:
                passt = {tuple(q[0] for q in z[:4])}
            else:
                passt = {p for p in product(*z[:4]) if sum(p) in z[4]}
            passt = [p for p in passt if all(0 <= q <= 270 for q in p)]
            zeilen.append((name, list(passt[0]) if len(passt) == 1 else "unlesbar"))
    return aus


# --- Fenster aufnehmen (Windows) ---
class _Kopf(C.Structure):
    _fields_ = [("groesse", W.DWORD), ("b", W.LONG), ("h", W.LONG), ("ebenen", W.WORD), ("bit", W.WORD),
                ("art", W.DWORD), ("bytes", W.DWORD), ("x", W.LONG), ("y", W.LONG), ("farben", W.DWORD),
                ("wichtig", W.DWORD)]


def _aufnahme(u, g, b, h, male):
    """Bild mit b x h Punkten, in das male(ziel) zeichnet."""
    schirm = u.GetDC(None)
    ziel = g.CreateCompatibleDC(schirm)
    karte = g.CreateCompatibleBitmap(schirm, b, h)
    alt = g.SelectObject(ziel, karte)
    try:
        ok = male(ziel, schirm)
        g.SelectObject(ziel, alt)
        puffer = np.zeros((h, b, 4), np.uint8)
        kopf = _Kopf(C.sizeof(_Kopf), b, -h, 1, 32)
        zeilen = g.GetDIBits(ziel, karte, 0, h, puffer.ctypes.data_as(C.c_void_p), C.byref(kopf), 0)
        return puffer[:, :, :3].copy() if ok and zeilen else None
    finally:
        g.DeleteObject(karte)
        g.DeleteDC(ziel)
        u.ReleaseDC(None, schirm)


def aufnahmen():
    """Nacheinander jedes sichtbare Fenster (auch verdeckte), zuletzt der ganze Bildschirm."""
    u, g = C.WinDLL("user32"), C.WinDLL("gdi32")
    H = C.c_void_p
    for f, rueck, werte in (
            (u.GetDC, H, [H]), (u.ReleaseDC, C.c_int, [H, H]), (u.PrintWindow, W.BOOL, [H, H, W.UINT]),
            (u.GetWindowRect, W.BOOL, [H, C.POINTER(W.RECT)]), (u.IsWindowVisible, W.BOOL, [H]),
            (u.IsIconic, W.BOOL, [H]), (u.IsHungAppWindow, W.BOOL, [H]), (u.GetSystemMetrics, C.c_int, [C.c_int]),
            (g.CreateCompatibleDC, H, [H]), (g.CreateCompatibleBitmap, H, [H, C.c_int, C.c_int]),
            (g.SelectObject, H, [H, H]), (g.DeleteObject, W.BOOL, [H]), (g.DeleteDC, W.BOOL, [H]),
            (g.BitBlt, W.BOOL, [H] + [C.c_int] * 4 + [H, C.c_int, C.c_int, W.DWORD]),
            (g.GetDIBits, C.c_int, [H, H, W.UINT, W.UINT, H, H, W.UINT])):
        f.restype, f.argtypes = rueck, werte
    try:  # sonst liefert Windows bei vergroesserter Anzeige nur unscharf verkleinerte Bilder
        u.SetThreadDpiAwarenessContext.argtypes, u.SetThreadDpiAwarenessContext.restype = [H], H
        u.SetThreadDpiAwarenessContext(H(-4))
    except AttributeError:
        pass
    fenster = []
    art = C.WINFUNCTYPE(W.BOOL, H, H)

    def merke(f, _):
        if u.IsWindowVisible(f) and not u.IsIconic(f) and not u.IsHungAppWindow(f):
            fenster.append(f)
        return True
    u.EnumWindows.argtypes = [art, H]
    u.EnumWindows(art(merke), None)
    for f in fenster:
        r = W.RECT()
        if not u.GetWindowRect(f, C.byref(r)):
            continue
        b, h = r.right - r.left, r.bottom - r.top
        if 300 <= b <= 8000 and 200 <= h <= 8000:
            bild = _aufnahme(u, g, b, h, lambda ziel, _: u.PrintWindow(f, ziel, 2))  # 2: auch Browserinhalt
            if bild is not None:
                yield bild
    x, y, b, h = (u.GetSystemMetrics(i) for i in (76, 77, 78, 79))
    bild = _aufnahme(u, g, b, h, lambda ziel, schirm: g.BitBlt(ziel, 0, 0, b, h, schirm, x, y, 0x00CC0020))
    if bild is not None:
        yield bild


def _suche(lesen, wertung, bilder):
    """Liest alle Fenster und liefert das Ergebnis mit der besten Wertung oder None."""
    try:
        import tesserocr
    except ImportError:
        raise ValueError("Die Texterkennung fehlt noch. Bitte das Programm mit Internet neu starten.")
    beste, wert = None, 0
    with tesserocr.PyTessBaseAPI(path=str(Path(tesserocr.__file__).parent / "tessdata"), lang="deu") as api:
        for bild in aufnahmen() if bilder is None else bilder:
            r = lesen(bild, api)
            w = wertung(r) if r else 0
            if w > wert:
                beste, wert = r, w
    return beste


FEHLT = "Das Fenster mit der Tabelle muss offen sein, nicht minimiert, und Heim und Gast müssen ganz zu sehen sein."


def hole(bilder=None):
    r = _suche(lies, lambda r: sum(map(bool, r["spieler"]["heim"] + r["spieler"]["gast"])) - .5 * len(r["unsicher"]), bilder)
    if not r:
        raise ValueError("Keine Aufstellung gefunden. " + FEHLT)
    return gleiche_ab(r, spielerliste())


def hole_zahlen(bilder=None):
    r = _suche(lies_zahlen, lambda r: sum(isinstance(z, list) + .1 * bool(n) for t in r.values() for n, z in t), bilder)
    if not r:
        raise ValueError("Keine Tabelle gefunden. " + FEHLT)
    return r
