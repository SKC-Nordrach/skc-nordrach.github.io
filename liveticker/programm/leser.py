"""Findet die vier Anzeigetafeln im Kamerabild und liest die Ziffern.

Jede Tafel zeigt sechs Zahlen:
    oben   Wurf | Kegel des letzten Wurfs | Kegel dieser Bahn
    unten  Zeit in Minuten mit einer Nachkommastelle | Fehlwuerfe | Gesamtkegel
Bei den Probewuerfen steht oben ganz links ein P vor der Wurfzahl, und das Feld fuer die Gesamtkegel ist leer.
"""
import cv2
import numpy as np

SEGMENTE = {0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc",
            5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg", "P": "abefg"}

# Tafel wird auf 520 x 600 entzerrt, das blaue Feld ist darin 480 breit.
# Feld: (x, y, breite, hoehe, stellen, (x0, y0, abstand, zb, zh, strich, neigung))
FELDER = {
    "probe":  (12, 15, 46, 75, 1, (24.4, 14.6, 14.6, 21.3, 50.1, 13.3, -0.5)),
    "wurf":   (40, 15, 80, 75, 2, (25.9, 11.6, 29.7, 17.8, 45.5, 7.4, 1.8)),
    "letzter": (210, 15, 70, 75, 1, (38.8, 12.9, 34.0, 15.6, 44.5, 9.0, 1.0)),
    "bahn":   (362, 15, 102, 75, 3, (7.9, 15.3, 31.0, 17.8, 45.0, 7.2, 1.4)),
    "zeit":   (25, 440, 125, 95, 3, (7.9, 26.6, 30.1, 19.4, 44.1, 6.3, 2.4)),
    "fehl":   (225, 440, 70, 95, 1, (20.2, 24.0, 34.0, 21.0, 41.2, 4.0, 0.0)),
    "gesamt": (350, 440, 125, 95, 3, (9.8, 21.9, 31.0, 20.5, 42.4, 5.8, 3.0)),
}
# Lampen des Kegelbilds auf der entzerrten Tafel, Kegel 1 (der Vordere) ist unten. Eine Lampe leuchtet, wenn der Kegel gefallen ist.
LAMPEN = {1: (262, 390), 2: (176, 342), 3: (350, 342), 4: (90, 292), 5: (262, 292), 6: (436, 292), 7: (176, 240), 8: (350, 240), 9: (262, 190)}
# Auf Bahn 1 sitzen die Ziffern anders zum blauen Feld als auf den uebrigen: (Kopfzeile, Fusszeile) in Bildpunkten nach
# rechts, gemessen an den Fotos vom Dezember 2026 und am Video gegen ESV Villingen.
SCHIEF = {0: (-9, 5)}
UNSCHAERFEN = (1.8, 3.0)
RAND = 3
ZEITRAND = 6  # die Zeit sitzt nicht auf jeder Tafel genau gleich
MITTELSTRICH = 0.6  # der mittlere Strich leuchtet im Bild schwaecher


def _zeichne(text, feld, unschaerfe):
    _, _, b, h, stellen, (x0, y0, ab, zb, zh, st, ne) = FELDER[feld]
    k = 4
    im = np.zeros((h * k, b * k), np.uint8)
    m = zh / 2
    linien = {"a": (0, 0, zb, 0), "b": (zb, 0, zb, m), "c": (zb, m, zb, zh),
              "d": (0, zh, zb, zh), "e": (0, m, 0, zh), "f": (0, 0, 0, m), "g": (0, m, zb, m)}
    for i, c in enumerate(text.rjust(stellen)):
        if c == " ":
            continue
        for s in sorted(SEGMENTE[int(c) if c.isdigit() else c], key=lambda z: z != "g"):
            ax, ay, bx, by = linien[s]
            p = [(int((x0 + i * ab + x + ne * (zh - y) / zh) * k * 16), int((y0 + y) * k * 16))
                 for x, y in ((ax, ay), (bx, by))]
            cv2.line(im, p[0], p[1], int(255 * (MITTELSTRICH if s == "g" else 1)),
                     max(1, int(st * k)), cv2.LINE_AA, 4)
    im = cv2.resize(im, (b, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    im = cv2.GaussianBlur(im, (0, 0), unschaerfe)
    return cv2.resize(im, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)


WERTE = {"probe": 1, "wurf": 31, "letzter": 10, "bahn": 271, "zeit": 121, "fehl": 10, "gesamt": 1000}   # zeit in Zehntelminuten
_vorlagen = {}


def _alle_vorlagen(feld):
    """Matrix aller moeglichen Zahlen eines Feldes, je Zeile eine normierte Vorlage."""
    if feld not in _vorlagen:
        m = np.stack([_zeichne("P" if feld == "probe" else f"{w:02d}" if feld == "zeit" else str(w), feld, u).ravel() for u in UNSCHAERFEN for w in range(WERTE[feld])])
        m -= m.mean(1, keepdims=True)
        m /= np.linalg.norm(m, axis=1, keepdims=True) + 1e-6
        _vorlagen[feld] = m
    return _vorlagen[feld]


def finde_tafeln(bild):
    """Liefert vier Rechtecke (x, y, breite) der blauen Felder oder None."""
    breite = bild.shape[1]
    hsv = cv2.cvtColor(bild, cv2.COLOR_BGR2HSV)
    maske = cv2.inRange(hsv, (98, 80, 70), (132, 255, 255))
    s = max(3, breite // 300) | 1
    maske = cv2.morphologyEx(maske, cv2.MORPH_CLOSE, np.ones((s, s), np.uint8))
    konturen, _ = cv2.findContours(maske, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    r = []
    for c in konturen:
        x, y, a, b = cv2.boundingRect(c)
        if a < breite * .015 or not .8 < a / b < 3:
            continue
        # Ausreisser am Rand abschneiden: nur Zeilen und Spalten, die ueberwiegend blau sind
        teil = maske[y:y + b, x:x + a] > 0
        zeilen = np.where(teil.mean(1) > .6)[0]
        if len(zeilen) < 8:
            continue
        spalten = np.where(teil[zeilen[0]:zeilen[-1] + 1].mean(0) > .15)[0]
        if len(spalten) < 8:
            continue
        hoch, weit = zeilen[-1] - zeilen[0] + 1, spalten[-1] - spalten[0] + 1
        if 1.2 < weit / hoch < 2.4:
            r.append((int(x + spalten[0]), int(y + zeilen[0]), int(weit)))
    r.sort()
    from itertools import combinations
    bestes, wertung = None, 1e9
    for q in combinations(r[:14], 4):
        w = np.array([t[2] for t in q], float)
        m = w.mean()
        ab = np.diff([t[0] for t in q])
        if ab.min() < m * 1.05 or np.ptp(w) > .25 * m or ab.max() > 1.6 * ab.min():
            continue
        y = np.array([t[1] for t in q], float)
        schief = np.abs(y - np.polyval(np.polyfit(range(4), y, 1), range(4))).max()
        if schief > .15 * m or np.ptp(y) > .6 * m:
            continue
        g = np.ptp(w) / m + schief / m + np.ptp(ab) / m
        if g < wertung:
            bestes, wertung = list(q), g
    return bestes


def entzerre(bild, tafel):
    x, y, a = tafel
    s = a / 480
    m = np.float32([[1 / s, 0, -x / s + 20], [0, 1 / s, -(y - .32 * a) / s]])
    if s > 1:  # sehr grosses Bild: vorher glaetten
        bild = cv2.GaussianBlur(bild, (0, 0), s * .5)
    return cv2.warpAffine(bild, m, (520, 600), flags=cv2.INTER_CUBIC)


def gefallene(tafelbild):
    """Kegel, deren Lampe leuchtet. Leuchtende Lampen sind weiss, das Feld daneben ist blau (wenig Rot)."""
    r = []
    for k, (x, y) in LAMPEN.items():
        mitte = np.median(tafelbild[y - 7:y + 8, x - 7:x + 8].min(2))
        rand = np.median(tafelbild[y - 4:y + 5, x + 25:x + 33].min(2))
        if mitte > 150 and mitte - rand > 40:
            r.append(k)
    return frozenset(r)


class Ansicht:
    """Eine entzerrte Tafel. aehnlich() bewertet, wie gut eine Zahl zum Bild passt (0..1)."""

    def __init__(self, tafelbild, bahn=None):
        self.felder, self._merk = {}, {}
        oben, unten = SCHIEF.get(bahn, (0, 0))
        for f, (x, y, b, h, _, _) in FELDER.items():
            x += oben if y < 100 else unten
            if f == "zeit":
                r = 2 * ZEITRAND
                p = tafelbild[y - r:y + h + r, x - r:x + b + r, 1].astype(np.float32)
                self.felder[f] = cv2.resize(p, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
                continue
            p = tafelbild[y:y + h, x:x + b, 1].astype(np.float32)
            p = cv2.resize(p, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
            self.felder[f] = cv2.copyMakeBorder(p, RAND, RAND, RAND, RAND, cv2.BORDER_REPLICATE)

    def kontrast(self, feld):
        p = self.felder[feld]
        return float(np.percentile(p, 97) - np.percentile(p, 40))

    def alle(self, feld):
        """Aehnlichkeit mit jeder Zahl, die in diesem Feld stehen kann."""
        if feld not in self._merk:
            v = _alle_vorlagen(feld)
            o = self.felder[feld]
            rand = ZEITRAND if feld == "zeit" else RAND
            h, b = o.shape[0] - 2 * rand, o.shape[1] - 2 * rand
            # alle kleinen Verschiebungen des Ausschnitts gleichzeitig vergleichen
            f = np.lib.stride_tricks.sliding_window_view(o, (h, b)).reshape(-1, h * b)
            f = f - f.mean(1, keepdims=True)
            f /= np.linalg.norm(f, axis=1, keepdims=True) + 1e-6
            self._merk[feld] = (v @ f.T).max(1).reshape(len(UNSCHAERFEN), -1).max(0).tolist()
        return self._merk[feld]

    def aehnlich(self, feld, wert):
        r = self.alle(feld)
        return r[wert] if 0 <= wert < len(r) else -1.0

    def probe(self):
        """Probewuerfe: P vor der Wurfzahl und kein Gesamtergebnis."""
        return (self.aehnlich("probe", 0) > .76 and self.kontrast("probe") > .5 * self.kontrast("wurf")
                and self.kontrast("gesamt") < .45 * self.kontrast("fehl"))

    def summe(self, wert):
        """Steht unten rechts genau diese Gesamtzahl?"""
        return (0 <= wert < 1000 and self.kontrast("gesamt") > .45 * self.kontrast("fehl")
                and self.aehnlich("gesamt", wert) > max(self.alle("gesamt")) - .02)

    def beste(self, feld, werte):
        return max(werte, key=lambda w: self.aehnlich(feld, w))


SCHAERFE = 60.0  # Umrechnung Aehnlichkeit -> Gewicht


class Bahnleser:
    """Verfolgt eine Bahn ueber die Zeit und nutzt die Spielregeln als Gegenprobe."""

    def __init__(self):
        self.neu()

    def neu(self):
        self.stand = None       # (wurf, kegel)
        self.danach = None
        self.davor = None       # Kegel vor dem laufenden Wurf
        self.passend = 0        # so viele Wuerfe passten ohne Sprung aneinander
        self.fehl = 0
        self.fest = False       # von Hand korrigiert: Lesefehler schwerer uebernehmen
        self._kandidat, self._zahl = None, 0
        self._fkand, self._fzahl = None, 0
        self._fbei = None       # Wurfzahl, bei der die Fehlwurfzahl zuletzt bestaetigt wurde
        self.lesbar = False
        self.summe_passt = True
        self._summe_schlecht = 0
        self.versatz = 0        # um so viel liegt die Gesamtzahl neben dem vorigen Satz
        self._reihe = []
        self.fraglich = None    # (Wurf) des vorigen Satzes, solange unklar ist, ob ein neuer begonnen hat

    def setze(self, wurf, kegel, fehl=None):
        self.stand = (wurf, kegel)
        self.fest, self.fraglich = True, None
        self.davor = None
        if fehl is not None:
            self.fehl = fehl
        self._fbei = None
        self._kandidat, self._zahl = None, 0

    def _gesamt(self, a, w, k, vorher):
        """Wie gut passt die Gesamtzahl? Nach dem Bahnwechsel steht dort die des naechsten Spielers."""
        r = a.aehnlich("gesamt", vorher + k)
        if self.danach is not None and self.stand and w < self.stand[0] - 5:
            r = max(r, a.aehnlich("gesamt", self.danach + k))
        return r

    def _punkte(self, a, w, k, vorher):
        """Vorher = bisheriger Tabellenstand des Spielers oder None."""
        p = a.aehnlich("wurf", w) + a.aehnlich("bahn", k)
        if vorher is not None:
            p += .7 * self._gesamt(a, w, k, vorher)
        return SCHAERFE * p

    @staticmethod
    def _selten(w, k):
        """Abzug fuer Staende, die im Spiel kaum vorkommen (z. B. 8 Wurf mit 8 Kegeln)."""
        return 3 if w >= 4 and not 2.2 * w <= k <= 7.5 * w else 0

    def _moeglich(self, a, vorher):
        """Liste (wurf, kegel, abzug). Je unwahrscheinlicher ein Sprung, desto groesser der Abzug."""
        alle = {}

        def dazu(w, k, abzug):
            if 0 <= w <= 30 and 0 <= k <= 9 * w and alle.get((w, k), 99) > abzug:
                alle[w, k] = abzug

        letzter = {m: SCHAERFE * .5 * a.aehnlich("letzter", m) for m in range(10)}
        ml = max(letzter.values())
        fehlt = [min(4.0, ml - letzter[m]) for m in range(10)]
        if self.stand:
            w0, k0 = self.stand
            v = self.davor
            if v is not None and 0 <= k0 - v <= 9:
                # Alle Ergebnisse dieses Wurfs gleich behandeln, damit sich ein Lesefehler selbst korrigiert.
                # Kegelzahl noch wie vor dem Wurf: die Tafel zaehlt den Wurf manchmal vor den Kegeln.
                dazu(w0, v, .5)
                for m in range(10):
                    dazu(w0, v + m, fehlt[m] + (0 if v + m == k0 else .5))
            else:
                dazu(w0, k0, 0)
                for m in range(10):
                    dazu(w0, k0 + m, 1 + fehlt[m])
            for m in range(10):
                dazu(w0 + 1, k0 + m, .5 + fehlt[m])
            dazu(w0 + 1, k0, 1)
            for j in range(2, 5):
                for d in range(9 * j + 1):
                    dazu(w0 + j, k0 + d, 1.5 + j)
            if w0 >= 10:  # naechster Satz, bei abgelaufener Zeit auch vor dem 30. Wurf
                dazu(0, 0, 1)
                for w in range(1, 7):
                    for k in range(9 * w + 1):
                        dazu(w, k, 2 + self._selten(w, k))
        # voellig neuer Stand: je laenger alles gepasst hat, desto klarer muss das Bild sein
        abzug = 0 if not self.stand else 14 if self.fest else 9 if self.passend >= 3 else 5
        ws = sorted(range(31), key=lambda w: -a.aehnlich("wurf", w))[:5]
        ks = sorted(range(271), key=lambda k: -a.aehnlich("bahn", k))[:14]
        for w in ws:
            for k in ks:
                dazu(w, k, abzug + self._selten(w, k))
        return alle

    def lies(self, a, vorher=None, danach=None, im_spiel=False, luecke=0):
        """Verarbeitet ein Bild. Liefert 'neu' beim Wechsel auf den naechsten Satz, sonst None.

        vorher: Kegel des Spielers aus frueheren Saetzen, danach: Kegel dessen, der als naechster hierher kommt.
        im_spiel: Springt die Wurfzahl zurueck und die Gesamtzahl hilft nicht weiter (frueherer Satz fehlt oder ist
        verlesen), ist self.fraglich gesetzt, bis zwei weitere Wuerfe zeigen, dass ein neuer Satz laeuft.
        luecke: so viele Kegel koennen dem vorigen Satz fehlen, weil sein Ende nicht zu sehen war."""
        self.danach = danach
        wmax = max(a.aehnlich("wurf", w) for w in range(31))
        self.lesbar = wmax > .6 and a.kontrast("wurf") > 25 and a.kontrast("bahn") > 25
        if not self.lesbar:
            self._kandidat, self._zahl = None, 0
            return None
        if self.summe_passt is False or self.fraglich:
            nutz = None                              # Summe unbrauchbar, nicht als Gegenprobe nehmen
        else:
            nutz = vorher
        m = self._moeglich(a, nutz)
        if not m:   # unmoegliche Zahlen, z. B. 0 Wurf mit 133 Kegeln
            self.lesbar = False
            self._kandidat, self._zahl = None, 0
            return None
        best = max(m, key=lambda z: self._punkte(a, *z, nutz) - m[z])
        if a.aehnlich("bahn", best[1]) < .55:
            self.lesbar = False
            return None
        if not self.fraglich:
            self._pruefe_summe(a, best, vorher)
        # Naechster Satz: Wurfzahl springt zurueck. Laeuft die Zeit ab, fehlen vorher Wuerfe; dann muss die
        # Gesamtzahl zum naechsten Spieler auf dieser Bahn passen.
        wechsel = self.stand and best[0] < self.stand[0] - 5 and (
            self.stand[0] >= 25 and best[0] < self.stand[0] - 10 or
            danach is not None and best[0] <= 8 and a.summe(danach + best[1]))
        if not self.fraglich:
            self._pruefe_versatz(a, best, vorher, luecke)
        if best == self._kandidat:
            self._zahl += 1
        else:
            self._kandidat, self._zahl = best, 1
        # 0 und 8 sehen unscharf fast gleich aus: im Zweifel gilt die Zahl, die am naechsten am bisherigen Stand liegt
        f = max(range(10), key=lambda z: a.aehnlich("fehl", z) - .006 * abs(z - self.fehl))
        self._fkand, self._fzahl = f, (self._fzahl + 1 if f == self._fkand else 1)
        erster = self.stand is None
        sprung = not erster and not (0 <= best[0] - self.stand[0] <= 4
                                     and 0 <= best[1] - (self.davor if self.davor is not None and
                                                         best[0] == self.stand[0] else self.stand[1])
                                     <= 9 * max(1, best[0] - self.stand[0]))
        if self._zahl < (6 if erster or sprung else 3):
            return None
        ergebnis = None
        if best != self.stand:
            if wechsel:
                ergebnis = "neu"
                self.neu()
                self.lesbar = True
            elif sprung or erster:
                if (im_spiel and sprung and not self.fraglich and self.passend >= 3 and self.stand[0] >= 10
                        and best[0] <= 8 and best[0] < self.stand[0] - 5):
                    self.fraglich = self.stand[0]
                self.davor, self.passend = None, 0
            elif best[0] > self.stand[0]:
                self.davor = self.stand[1] if best[0] == self.stand[0] + 1 else None
                self.passend += 1
            if best[0] == 0:
                self.davor = None
            self.stand = best
        if self.fraglich:
            if best[0] >= self.fraglich:            # war nur ein Lesefehler
                self.fraglich = None
            elif self.passend >= 2 or danach is not None and a.summe(danach + best[1]):
                ergebnis, stand, passend = "neu", self.stand, self.passend
                self.neu()
                self.stand, self.passend, self.lesbar = stand, passend, True
        if self._fzahl >= 3 and a.aehnlich("fehl", f) > .6 and ergebnis is None:
            # Je Wurf kommt hoechstens ein Fehlwurf dazu. Ein groesserer Sprung ist ein Lesefehler (auf Bahn 1 sieht die 1
            # der 3 aehnlich) und gilt erst, wenn er ueber weitere Wuerfe stehen bleibt.
            w = self.stand[0] if self.stand else None
            if f <= self.fehl or w is None or self._fbei is None or f - self.fehl <= max(1, w - self._fbei):
                self.fehl, self._fbei = f, w
        return ergebnis

    def _pruefe_summe(self, a, best, vorher):
        if vorher is None or vorher + best[1] > 999:
            self.summe_passt = None
            return
        soll = self._gesamt(a, *best, vorher)
        nah = max(a.aehnlich("gesamt", z) for z in range(max(0, best[1]), 1000, 7))
        self._summe_schlecht = self._summe_schlecht + 1 if soll < nah - .05 else 0
        if self._summe_schlecht >= 6:
            self.summe_passt = False
        elif self._summe_schlecht == 0:
            self.summe_passt = True

    def _pruefe_versatz(self, a, best, vorher, luecke=0):
        """War der Endstand des vorigen Satzes verlesen (0 und 8) oder nicht zu sehen, liegt die Gesamtzahl immer gleich weit
        daneben."""
        if vorher is None or best != self.stand or best[0] < 1 or a.summe(vorher + best[1]):
            if vorher is None or best == self.stand:
                self._reihe = []
            return
        d = {d for d in range(-9, 10 + luecke) if a.summe(vorher + d + best[1])}
        # was bei allen bisherigen Staenden gepasst hat; unscharfe Ziffern lassen je Stand oft mehrere Zahlen zu
        gleich = d & self._reihe[-1][0] if self._reihe else d
        if not gleich:
            self._reihe, gleich = [], d
        if gleich:
            self._reihe.append((gleich, best))
            # ueber mehrere Staende hinweg gleich, damit kein einzelner Lesefehler genuegt
            if len(gleich) == 1 and len(self._reihe) >= 12 and len({b for _, b in self._reihe}) >= 3:
                self.versatz = min(gleich)
