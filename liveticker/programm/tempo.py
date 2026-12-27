"""Misst, wie schnell die Kugel ueber die Bahn laeuft, bei jedem Wurf.

Gemessen wird die Zeit vom Ueberrollen der Vorderkante bis zum Einschlag in die Kegel. Dafuer liegen die letzten Sekunden
der Bahnen mit allen Bildern der Kamera im Arbeitsspeicher. Verdeckt der Spieler die Kugel am Anfang, wird die Zeit an der
Vorderkante aus dem weiteren Lauf berechnet. Ist kein Einschlag zu sehen (Fehlwurf), zaehlt der Lauf allein. War die Kugel
nicht klar genug zu sehen, gibt es keinen Wert: lieber keine Angabe als eine falsche.
"""
import queue
import sys
import threading
import time
from collections import deque

import cv2
import numpy as np

LAENGE = 23.0        # Sekunden im Speicher, mehr als SUCHE + WARTEN
SUCHE = 10.0         # so lange vor der neuen Wurfzahl wird der Lauf gesucht
NACH = .4            # auch so lange danach
WARTEN = 7.0         # erst dann messen: Die Wurfzahl springt beim Einschlag um, die Kegelzahl erst gut 4 s danach, bei Neunern noch spaeter
MIN, MAX = 10.0, 50.0        # km/h, alles andere ist ein Messfehler
BILD = 1 / 15                # Sekunden: seltener darf im Mittel kein Bild kommen

# Lage der Bahn, gemessen an Bildern der fest montierten Kamera (1920 x 1080) und den Normmassen, bezogen auf die Tafeln
STRECKE = 19.5       # m von der Vorderkante bis Kegel 1
TAFEL_X, TAFEL_Y, TEILUNG = 959.0, 38.25, 412 / 3    # Mitte und Oberkante der vier Tafeln, Abstand zweier Tafeln
FLUCHT, KAMERA, VORN = -38.5 - TAFEL_Y, 2.707, 8.347  # Fluchtlinie unter den Tafeln, Hoehe der Kamera (m), Abstand vor der Kante (m)
WEITE = 1805.0       # Brennweite in Bildpunkten
KEGEL_X = (765.9, 898.4, 1017.9, 1149.9)              # der Vordere auf Bahn 1 bis 4
FLUCHT_X = 956.0
RADIUS = .08         # m
REIHE = {1: 0, 2: .25, 3: .25, 4: .5, 5: .5, 6: .5, 7: .75, 8: .75, 9: 1.0}   # Kegel stehen so viele m hinter dem Vorderen


class Lage:
    """Rechnet zwischen Bildpunkten und Metern auf der Bahn um."""

    def __init__(self, tafeln):
        t = np.asarray(tafeln, float)
        mitte = t[:, 0] + t[:, 2] / 2
        self.g = g = (mitte[3] - mitte[0]) / 3 / TEILUNG
        self.dx = mitte.mean() - TAFEL_X * g
        self.yv = t[:, 1].mean() + FLUCHT * g
        self.s, self.xv = WEITE * g, FLUCHT_X * g + self.dx

    def y(self, d, hoehe=0.0):
        return self.yv + self.s * (KAMERA - hoehe) / (d + VORN)

    def x(self, bahn, d, neben=0.0):
        """Mitte der Bahn in d Metern, neben: Meter daneben."""
        return self.xv + ((KEGEL_X[bahn] - FLUCHT_X) * self.g * (STRECKE + VORN) + self.s * neben) / (d + VORN)

    def weg(self, oben):
        """Entfernung einer Kugel von der Vorderkante, deren Oberkante bei dieser Bildzeile liegt."""
        return self.s * (KAMERA - 2 * RADIUS) / (oben - self.yv) - VORN

    def feld(self, breite, hoehe):
        """Der Teil des Bilds mit allen vier Bahnen und den Kegeln."""
        x0, x1 = self.x(0, -.4, -.85), self.x(3, -.4, .85)
        return max(0, int(x0)), max(0, int(self.y(STRECKE, .5))), min(breite, int(x1) + 1), min(hoehe, int(self.y(-.4)) + 1)


def _gerade(t, d):
    """Ausgleichsgerade d(t), hinten zaehlen die ungenaueren Punkte weniger; Ausreisser fallen weg."""
    m = np.ones(len(t), bool)
    for _ in range(5):
        g = 1 / (d + VORN) ** 2
        k = np.polyfit(t[m], d[m], 1, w=g[m])
        r = np.abs(d - np.polyval(k, t)) * g
        m = r <= max(3 * np.median(r), 2e-4)
    return k, m


def _punkte(zeiten, teile, grund, lage, bahn, x0, y0):
    """Alle Flecken auf der Bahn, die eine Kugel sein koennen: (Bild, x, Meter, Abstand von der Mitte in Metern)."""
    h, b = teile[0].shape[:2]
    y, x = np.arange(y0, y0 + h)[:, None], np.arange(x0, x0 + b)[None]
    d = lage.s * KAMERA / np.maximum(y - lage.yv, 1) - VORN
    maske = (np.abs(x - lage.x(bahn, d)) * (d + VORN) / lage.s < .66) & (y > lage.y(19.3, 2 * RADIUS)) & (y < lage.y(-.3))
    aus = []
    for i, t in enumerate(teile):
        u = cv2.absdiff(t, grund[i]).max(2)
        u[~maske] = 0
        n, _, s, _ = cv2.connectedComponentsWithStats((u > 26).astype(np.uint8))
        for j in range(1, n):
            fx, fy, fb, fh, a = s[j]
            m = lage.weg(y0 + fy)
            if not -.2 < m < 19.3:
                continue
            r = lage.s * RADIUS / (m + VORN)
            if 1.1 * r < fb < 3 * r and 1.1 * r < fh < 6 * r and a > 1.2 * r * r:   # hoch: mit Spiegelbild
                mx = x0 + fx + fb / 2
                aus.append((i, mx, m, (mx - lage.x(bahn, m)) * (m + VORN) / lage.s))
    return np.array(aus)


def _lauf(p, zeiten):
    """Die laengste Folge von Flecken, die stetig auf die Kegel zulaeuft, von den spaetesten her gesucht."""
    t, laeufe, benutzt = zeiten[p[:, 0].astype(int)], [], np.zeros(len(p), bool)
    for a in range(len(p)):
        if benutzt[a] or p[a, 2] > 11:
            continue
        l = [a]
        for q in range(a + 1, len(p)):
            dt = t[q] - t[l[-1]]
            if dt <= 0:
                continue
            if dt > .45:
                break
            weit = l[max(0, len(l) - 12)]
            v = (p[q, 2] - p[l[-1], 2]) / dt
            u = (p[l[-1], 2] - p[weit, 2]) / (t[l[-1]] - t[weit]) if len(l) > 4 else None
            spiel = .012 * (p[q, 2] + VORN) ** 2 / 60 / dt + .5     # ein Bildpunkt ist hinten viel mehr Weg als vorn
            if (abs(v - u) < .35 * u + spiel if u else 2.5 < v < 15) and abs(p[q, 3] - p[l[-1], 3]) < .1 + .5 * dt:
                l.append(q)
        if len(l) >= 8 and p[l[-1], 2] - p[l[0], 2] > 5:
            laeufe.append(l)
            benutzt[l] = True
    if not laeufe:
        return None
    # der letzte Wurf vor der neuen Wurfzahl; von ueberlappenden Folgen die laengste
    ende = max(t[l[-1]] for l in laeufe)
    return max((l for l in laeufe if t[l[-1]] > ende - 1.5), key=len)


def _spur(d, neben):
    """Welche Punkte liegen auf einer geraden Spur? Flecken am Rand des Spielers liegen daneben."""
    beste = np.zeros(len(d), bool)
    for a in range(0, len(d), max(1, len(d) // 30)):
        for b in range(len(d) - 1, a, -max(1, len(d) // 30)):
            if d[b] - d[a] > 4:
                m = np.abs(neben - neben[a] - (neben[b] - neben[a]) * (d - d[a]) / (d[b] - d[a])) < .04 + .0015 * (d + VORN)
                if m.sum() > beste.sum():
                    beste = m
    return beste


def _ohne_spruenge(t, d):
    """Ab welchem Punkt der Lauf in sich stimmt. War die Kugel verdeckt, koennen Flecken davor vom Spieler sein."""
    ab = 0
    for i in range(1, len(t)):               # ein oder zwei einzelne Flecken vor einer Luecke belegen nichts
        if t[i] - t[i - 1] > .12 and i - ab < 3:
            ab = i
    for i in range(len(t) - 1, ab, -1):
        if t[i] - t[i - 1] > .12 and len(t) - i >= 8 and d[-1] - d[i] > 4:
            (v, c), gut = _gerade(t[i:], d[i:])
            # wie unsicher die Gerade an dieser Stelle ist: hinten ist ein Bildpunkt viel mehr Weg als vorn
            x, g = t[i:][gut] - t[i - 1], 1 / (d[i:][gut] + VORN) ** 2
            m = np.linalg.inv(np.array([[(g * g * x * x).sum(), (g * g * x).sum()], [(g * g * x).sum(), (g * g).sum()]]))
            rest = ((d[i:][gut] - v * t[i:][gut] - c) * g).std()
            if abs(v * t[i - 1] + c - d[i - 1]) > .7 + .05 * (d[i] - d[i - 1]) + 3 * rest * m[1, 1] ** .5:
                return i
    return ab


def _einschlag(zeiten, teile, lage, bahn, x0, y0, erwartet):
    """Zeitpunkt, zu dem die Koepfe der Kegel zu fallen beginnen, oder None. Die Kugel selbst reicht nicht so hoch."""
    b = .34 * lage.s / (STRECKE + VORN)
    x, o, u = lage.x(bahn, STRECKE), int(lage.y(STRECKE, .42)) - y0, int(lage.y(STRECKE, .2)) - y0
    aus = [t[max(0, o):u, max(0, int(x - b) - x0):int(x + b) - x0 + 1].astype(np.int16) for t in teile]
    if aus[0].size == 0:
        return None
    # Unterschied zum Bild davor; ruhig ist es kurz vor dem Einschlag
    z = np.array([0.] + [float(np.abs(q - p).mean()) for p, q in zip(aus, aus[1:])])
    ruhig = z[(zeiten > erwartet - 1.2) & (zeiten < erwartet - .25)]
    if len(ruhig) < 5:
        return None
    grenze = max(2.5, np.median(ruhig) * 2, ruhig.max() * 1.3)
    # Fallende Kegel bewegen sich ueber mehrere Bilder. Ein einzelner Sprung ist nur ein neues Vollbild der Uebertragung.
    for i in np.where((zeiten > erwartet - .2) & (zeiten < erwartet + .3) & (z > grenze))[0]:
        if z[i + 1:i + 2].max(initial=0) > grenze:
            return (zeiten[i] + zeiten[i - 1]) / 2
    return None


def messe(zeiten, teile, tafeln, bahn, x0, y0, reihe=0.0):
    """Tempo in km/h oder None. teile: Ausschnitte ab (x0, y0) der Kamerabilder zu diesen Zeiten (Sekunden).

    reihe: So viele Meter hinter dem Platz des Vorderen steht der erste getroffene Kegel, None: keiner getroffen."""
    if len(teile) < 30 or (zeiten[-1] - zeiten[0]) / (len(teile) - 1) > BILD * 1.1:
        return None
    lage, zeiten = Lage(tafeln), np.asarray(zeiten, float)
    # Hintergrund aus den Sekunden um jedes Bild, damit Licht und stehende Leute nicht stoeren
    takt = (len(teile) - 1) / (zeiten[-1] - zeiten[0])
    halb, schritt = int(2.5 * takt), max(1, int(takt))
    mitten = list(range(0, len(teile), schritt))
    gruende = [np.median(np.stack(teile[max(0, c - halb):c + halb][::max(1, halb // 7)]), 0).astype(np.uint8) for c in mitten]
    p = _punkte(zeiten, teile, [gruende[min(len(mitten) - 1, round(i / schritt))] for i in range(len(teile))], lage, bahn, x0, y0)
    lauf = _lauf(p, zeiten) if len(p) >= 8 else None
    if lauf is None:
        return None
    lauf = np.array(lauf)[_spur(p[lauf, 2], p[lauf, 3])]
    if len(lauf) < 8:
        return None
    t, d = zeiten[p[lauf, 0].astype(int)], p[lauf, 2]
    ab = _ohne_spruenge(t, d)
    t, d = t[ab:], d[ab:]
    if len(t) < 8 or len(t) < .4 * takt * (t[-1] - t[0]):    # zu lueckenhaft
        return None
    k, gut = _gerade(t, d)
    if gut.sum() < 8 or k[0] <= 0:
        return None
    vorn = gut & (d < max(7, d[gut].min() + 4))
    kv = _gerade(t[vorn], d[vorn])[0] if vorn.sum() >= 6 else k
    hinten = gut & (d > 9)
    kh = _gerade(t[hinten], d[hinten])[0] if hinten.sum() >= 8 else k
    kante = t[0] - max(0.0, d[0]) / kv[0] if d[0] < 1 else -kv[1] / kv[0]
    if not .8 < kv[0] / k[0] < 1.25 or not .8 < kh[0] / k[0] < 1.25:
        return None
    # Der Lauf allein: von der Kante bis zum Platz des Vorderen, hinten aus dem letzten Stueck fortgeschrieben
    ende = lambda weg: (weg - kh[1]) / kh[0]
    if ende(STRECKE) <= kante or d[gut].max() - d[gut].min() < 6:
        return None
    v = 3.6 * STRECKE / (ende(STRECKE) - kante)
    if reihe is not None:
        ziel = STRECKE + reihe - RADIUS - .05        # Mitte der Kugel, wenn sie den Kegel beruehrt
        e = _einschlag(zeiten, teile, lage, bahn, x0, y0, ende(ziel))
        if e is None or abs(3.6 * ziel / (e - kante) - v) > .12 * v:   # Lauf und Einschlag passen nicht zusammen
            return None
        v = 3.6 * ziel / (e - kante)
    if abs(v - 3.6 * k[0]) > .1 * v:      # die Zeit an der Vorderkante passt nicht zum Lauf danach
        return None
    return round(float(v), 1) if MIN <= v <= MAX else None


def erste_reihe(vor, steht):
    """Abstand des vordersten gefallenen Kegels hinter dem Platz des Vorderen, None: keiner gefallen oder nicht gesehen."""
    if vor is None or steht is None:
        return None
    return min((REIHE[k] for k in set(vor) - set(steht)), default=None)


def _uhr(ankunft, kamera, datei):
    """Zeiten der Bilder. Die Kamera stempelt genauer, als die Bilder hier ankommen; der Stempel muss aber dazu passen."""
    a, k = np.array(ankunft), np.array(kamera)
    if len(k) > 1 and (np.diff(k) > 0).all() and (datei or abs((k[-1] - k[0]) - (a[-1] - a[0])) < .03 * (a[-1] - a[0]) + .05):
        return k + a[-1] - k[-1]
    return a


class Tempo(threading.Thread):
    """Nimmt die Bilder der Kamera entgegen und misst auf Bestellung."""

    def __init__(self):
        super().__init__(daemon=True)
        self.an, self.datei = False, False
        self.ring = deque()                      # (Ankunft, Zeit der Kamera, jpeg)
        self._feld = None                        # Ausschnitt mit den Bahnen
        self._neu = queue.Queue(maxsize=6)       # lieber ein Bild auslassen als die Kamera aufhalten
        self.auftraege = queue.Queue(maxsize=20)

    def schalte(self, an):
        self.an = an
        if not an:
            self.ring.clear()

    def richte(self, tafeln, form):
        """Ausschnitt festlegen. Kleines Zittern aendert ihn nicht, sonst waere der Speicher jedes Mal leer."""
        f = Lage(tafeln).feld(form[1], form[0])
        if f[2] - f[0] < 50 or f[3] - f[1] < 50:
            return
        if self._feld is None or max(abs(a - b) for a, b in zip(f, self._feld)) > 12:
            self._feld = f
            self.ring.clear()

    def nimm(self, bild, kamera):
        if not self._feld:
            return
        x0, y0, x1, y1 = self._feld
        try:
            self._neu.put_nowait((time.time(), kamera, self._feld, bild[y0:y1, x0:x1]))
        except queue.Full:
            pass

    def bestelle(self, zeit, tafeln, bahn, reihe, melde):
        """reihe() liefert kurz danach den ersten getroffenen Kegel, melde(kmh) bekommt das Ergebnis, auch None."""
        try:
            self.auftraege.put_nowait((zeit, tafeln, bahn, reihe, melde))
        except queue.Full:
            print("Tempo nicht gemessen, der PC kommt nicht nach.", file=sys.stderr)

    def run(self):
        threading.Thread(target=self._miss, daemon=True).start()
        while True:
            zeit, kamera, feld, teil = self._neu.get()
            ok, roh = cv2.imencode(".jpg", teil, [cv2.IMWRITE_JPEG_QUALITY, 85])
            if ok and self.an and feld == self._feld:
                self.ring.append((zeit, kamera, roh))
            while self.ring and self.ring[0][0] < zeit - LAENGE:
                self.ring.popleft()

    def _miss(self):
        while True:
            zeit, tafeln, bahn, reihe, melde = self.auftraege.get()
            time.sleep(max(0, zeit + WARTEN - time.time()))
            try:
                melde(self._werte_aus(zeit, tafeln, bahn, reihe()))
            except Exception as e:  # ein einzelner Wurf darf den Rest nicht aufhalten
                print("Tempo nicht gemessen:", e, file=sys.stderr)

    def _werte_aus(self, zeit, tafeln, bahn, reihe):
        feld = self._feld
        bilder = [b for b in list(self.ring) if zeit - SUCHE <= b[0] <= zeit + NACH]
        if len(bilder) < 30:
            return None
        # nur die eigene Bahn weiterrechnen
        lage, h = Lage(tafeln), feld[3] - feld[1]
        ecken = [lage.x(bahn, d, n) for d in (-.4, STRECKE) for n in (-.75, .75)]
        x0, x1 = max(feld[0], int(min(ecken))), min(feld[2], int(max(ecken)) + 1)
        teile = [cv2.imdecode(b, cv2.IMREAD_COLOR)[:h, x0 - feld[0]:x1 - feld[0]].copy() for _, _, b in bilder]
        return messe(_uhr([b[0] for b in bilder], [b[1] for b in bilder], self.datei), teile, tafeln, bahn, x0, feld[1], reihe)
