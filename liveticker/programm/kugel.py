"""Verfolgt die Kugel auf dem letzten Stueck vor den Kegeln und bestimmt daraus die Gasse.

Eine Kugel laeuft im Bild auf einer Geraden. Aus vielen Bildern entsteht so eine Linie, die genauer ist als ein einzelner
Bildpunkt. Entscheidend ist, wie weit sie am Standplatz des Vorderen (Kegel 1) neben dessen Mitte ankommt.
"""
from itertools import chain, combinations

import cv2
import numpy as np

CM = .0072          # Bildbreite eines Zentimeters am Kegelstand, als Anteil an der Tafelbreite
KUGEL = 8.0         # Halbmesser in cm
MITTE, VORBEI = 1.7, 14.0   # cm: bis hier voll auf den Vorderen, ab hier ohne ihn zu treffen
VORDERER = (.642, .546, .44, .33)   # Platz des Vorderen neben der linken Tafelkante, Bahn 1 bis 4, Anteil an der Tafelbreite
FAECHER = 3.6       # so viel weiter liegen die Bahnen am unteren Bildrand auseinander als am Kegelstand


def erwartet(tafel, bahn):
    x, y, a = tafel
    return x + VORDERER[bahn] * a, y + 1.115 * a


def vorderer(bild, tafel, bahn):
    """Standpunkt (x, y) des Vorderen im Bild oder None, wenn er gerade nicht steht."""
    a, (ex, ey) = tafel[2], erwartet(tafel, bahn)
    x0, y0 = int(ex - .11 * a), int(ey - .2 * a)
    teil = bild[y0:int(ey + .1 * a), x0:int(ex + .11 * a)]
    if teil.size == 0:
        return None
    g = 4
    teil = cv2.resize(teil, None, fx=g, fy=g, interpolation=cv2.INTER_CUBIC).min(2)
    if teil.max() < 130:
        return None
    _, marken, s, _ = cv2.connectedComponentsWithStats((teil > .8 * teil.max()).astype(np.uint8))
    j = 1 + int(np.argmax(s[1:, 4]))
    unten = s[j][1] + s[j][3]
    fuss = np.where((marken[max(0, unten - int(.05 * a * g)):unten] == j).any(0))[0]
    x, y = x0 + (fuss.mean() + .5) / g, y0 + unten / g
    if s[j][1] > .05 * a * g or abs(x - ex) > .05 * a or abs(y - ey) > .035 * a or np.ptp(fuss) > .14 * a * g:
        return None
    return x, y


def bahn_maske(form, tafeln, bahn, punkt):
    """Flaeche der Bahn vor den Kegeln: (x0, y0, maske)."""
    hoehe, breite = form[:2]
    a, (px, py) = tafeln[bahn][2], punkt
    m = sum(x + b / 2 for x, _, b in tafeln) / 4
    neigung = (breite / 2 + (tafeln[bahn][0] + a / 2 - m) * FAECHER - px) / (hoehe - py)
    y = np.arange(int(py - .12 * a), min(hoehe, int(py + 2.3 * a)))
    weite = .6 * a * (1 + (FAECHER - 1) * (y - py) / (hoehe - py))
    mitte = px + (y - py) * neigung
    x0, x1 = max(0, int((mitte - weite).min())), min(breite, int((mitte + weite).max()) + 1)
    x = np.arange(x0, x1)
    return x0, int(y[0]), np.abs(x[None] - mitte[:, None]) < weite[:, None], (hoehe - py)


def verfolge(bilder, tafeln, bahn, punkt):
    """bilder: Folge der vollen Kamerabilder eines Wurfs, auch als Generator. Liefert den Abstand der Kugelmitte zum
    Vorderen in cm (rechts positiv) oder None, wenn die Kugel nicht klar zu sehen war."""
    bilder = iter(bilder)
    erstes = next(bilder, None)
    if erstes is None:
        return None
    a, (px, py) = tafeln[bahn][2], punkt
    x0, y0, maske, tiefe = bahn_maske(erstes.shape, tafeln, bahn, punkt)
    h, b = maske.shape
    teile = np.stack([x[y0:y0 + h, x0:x0 + b].copy() for x in chain([erstes], bilder)])
    if len(teile) < 12:
        return None
    grund = np.median(teile[::max(1, len(teile) // 25)], 0).astype(np.uint8)
    funde = []                                        # (bild, x, y am Boden)
    for i, t in enumerate(teile):
        d = cv2.absdiff(t, grund).max(2)
        d[~maske] = 0
        n, _, s, c = cv2.connectedComponentsWithStats((d > 24).astype(np.uint8))
        for j in range(1, n):
            y = y0 + s[j][1]
            r = KUGEL * CM * a * (1 + (FAECHER - 1) * (y - py) / tiefe)
            if s[j][4] > 1.2 * r * r and r < s[j][2] < 3.4 * r and r < s[j][3] < 7 * r:   # hoch: mit Spiegelbild
                funde.append((i, x0 + s[j][0] + (s[j][2] - 1) / 2, x0 + c[j][0], y + 2 * r))
    if len(funde) < 6:
        return None
    f = np.array(funde)
    beste = None
    paare = [(p, q) for p, q in combinations(range(len(f)), 2) if 3 <= f[q][0] - f[p][0] <= 25 and f[p][3] - f[q][3] > .3 * a]
    if len(paare) > 4000:
        paare = [paare[k] for k in np.linspace(0, len(paare) - 1, 4000).astype(int)]
    for p, q in paare:
        k = (f[q][2] - f[p][2]) / (f[q][3] - f[p][3])
        passt = np.abs(f[:, 2] - (f[p][2] + k * (f[:, 3] - f[p][3]))) < .018 * a
        w = f[passt]
        _, erste = np.unique(w[:, 0], return_index=True)   # je Bild ein Fund, stetig auf die Kegel zu
        w = w[erste]
        lauf = [w[0]]
        for z in w[1:]:
            if z[3] < lauf[-1][3] and z[0] - lauf[-1][0] <= 6:
                lauf.append(z)
        if beste is None or len(lauf) > len(beste):
            beste = lauf
    if beste is None or len(beste) < 6:
        return None
    w = np.array(beste)
    if w[0][3] - w[-1][3] < .4 * a or w[-1][3] - py > .9 * a:
        return None
    nah = w[w[:, 3] - py < .7 * a]             # die Kugel kann auslaufen, deshalb zaehlt nur das letzte Stueck
    w = nah if len(nah) >= 6 else w[-6:]
    k, x = np.polyfit(w[:, 3] - py, w[:, 2], 1)
    return float((x - px) / (CM * a))


def gasse(abstand):
    if abstand is None:
        return None
    return "v" if abs(abstand) <= MITTE else "x" if abs(abstand) > VORBEI else "r" if abstand > 0 else "l"
