"""Werte fuer die digitalen Bahnanzeigen im Stream: alles, was auf der echten Tafel steht, geglaettet ueber mehrere Bilder."""
import numpy as np

from leser import SCHAERFE, Bahnleser, gefallene

FEST = 3          # so viele Bilder nacheinander muss ein neuer Wert zu sehen sein
# Kegelbilder mit eigenem Namen, nach den gefallenen Kegeln eines Wurfs in die vollen neun. Nummer 1 ist der Vorderste, 5 der Koenig
BILDER = {(1, 2, 3, 4, 6, 7, 8, 9): "kranz", (1, 2, 3, 7, 8, 9): "hamburger", (1, 5, 9): "autobahn"}
VERALTET = 10     # Sekunden, danach lieber keine digitale Tafel als eine falsche


class _Fest:
    """Uebernimmt einen Wert erst, wenn er in mehreren Bildern nacheinander gleich gelesen wurde."""

    def __init__(self, bilder=FEST):
        self.wert, self._neu, self._zahl, self._bilder = None, None, 0, bilder

    def __call__(self, w):
        self._zahl = self._zahl + 1 if w == self._neu else 1
        self._neu = w
        if self._zahl >= self._bilder:
            self.wert = w
        return self.wert


class Zeit:
    """Restzeit in Zehntelminuten. Sie aendert sich nur langsam und um eins, deshalb zaehlen auch die Bilder davor."""

    def __init__(self):
        self.p = np.full(121, 1 / 121)

    def __call__(self, a):
        p = .9 * self.p
        p[1:] += .05 * self.p[:-1]
        p[:-1] += .05 * self.p[1:]
        p = p + 1e-5   # neue Zeit nach dem Bahnwechsel
        s = np.array(a.alle("zeit"))
        if s.max() > .5 and a.kontrast("zeit") > 8:
            p = p * np.exp(SCHAERFE * (s - s.max()))
        self.p = p / p.sum()
        return self.wert

    @property
    def wert(self):
        w = int(self.p.argmax())
        return w if self.p[w] > .4 else None


class Neuner:
    """Merkt, wenn auf einer Bahn eine Neun faellt. kennung bleibt bis zum naechsten Wurf gleich, sonst None.

    Mit der Wurfzahl springt die mittlere Zahl auf 0, erst danach steht dort der Wurf, die Kegel folgen nach 4 bis 5 s.
    Eine 9, die noch vom Wurf davor dasteht, zaehlt deshalb nicht."""

    def __init__(self):
        self.kennung, self._wurf, self._davor, self._weg, self._voll = None, None, None, False, False
        self.bild, self._seh, self._lampen = None, None, None
        self._ab, self._leer = None, False   # Kegel der Tafel, als zuletzt alle neun standen (ab Wurf 16), und ob jetzt alle weg sind
        self._an = self._beginn = self._dazu = 0.0   # bild: Kegelbild mit eigenem Namen, Kennung wie bei der Neun

    def __call__(self, wurf, kegel, letzter, lampen, jetzt):
        if wurf != self._wurf:
            einer = self._wurf is not None and wurf == self._wurf + 1
            self._davor = self._kegel if einer else 0 if wurf == 1 and self._wurf is not None else None
            if wurf <= 16 or self._leer or not einer:
                self._ab = self._davor if wurf >= 16 and (wurf == 16 or self._leer) else None
            self._leer = False
            self.kennung, self.bild, self._seh, self._wurf, self._weg, self._voll = None, None, None, wurf, False, False
            self._beginn = self._dazu = jetzt
        elif letzter != 9:
            self._weg = True
        self._kegel = kegel
        self._voll |= self._weg and len(lampen) == 9   # die Lampen blinken bei einer Neun
        bild = BILDER.get(tuple(lampen))
        if bild and lampen != self._lampen:
            self._an = jetzt
        self._lampen = lampen
        # Die Lampen koennen kurz vor der neuen Wurfzahl da sein. Was vom Wurf davor noch leuchtet, zaehlt nicht
        if bild and self._an > self._beginn - 2:
            self._seh = bild, len(lampen)
        # Waehrend die Kegel fallen, sehen die Lampen kurz wie ein anderes Bild aus. Deshalb zaehlt es erst, wenn genau so viele
        # Kegel dazugekommen sind, und danach nur kurz, sonst kaemen die Lampen schon vom naechsten Wurf
        if self._davor is None or kegel == self._davor:
            self._dazu = jetzt
        elif self.bild is None and self._seh and kegel == self._davor + self._seh[1] and jetzt - self._dazu < 3:
            self.bild = f"{self._seh[0]}-{round(jetzt * 1000)}"
        # Abraeumen: Seit alle neun standen, sind genau neun gefallen. Mit einem einzigen Wurf ist es eine Neun. Nach einem Neustart
        # ist nicht bekannt, seit wann gezaehlt wird, dann sagen es beim ersten Mal nur die Lampen, ohne Bild
        if wurf > 15 and self._davor is not None and kegel != self._davor:
            self._leer = len(lampen) == 9 if self._ab is None else kegel - self._ab == 9
            if self._leer and self.bild is None and self._ab not in (None, self._davor) and jetzt - self._dazu < 3:
                self.bild = f"geraeumt-{round(jetzt * 1000)}"
        if self._davor is None:
            return None
        if kegel not in (self._davor, self._davor + 9):   # die Kegel sagen etwas anderes
            return None
        if self.kennung is None and (kegel != self._davor or letzter == 9 and self._voll):
            self.kennung = round(jetzt * 1000)
        return self.kennung


class Bahntafel:
    def __init__(self):
        self.zeit = Zeit()
        self.gesehen = 0.0
        self.werte = None
        self._modus = _Fest()
        self._neu()

    def _neu(self):
        self.probe, self._leser = False, Bahnleser()   # eigener Leser, die Probewuerfe zaehlen im Spiel nicht
        self._letzter, self._gesamt, self._lampen = _Fest(), _Fest(), _Fest(2)
        self._vorher, self._wurf, self._daneben = np.zeros(1000), 0, 0
        self._neun = Neuner()

    def _lies_gesamt(self, a, wurf, kegel):
        """Was der Spieler auf den Bahnen davor hatte, bleibt einen Satz lang gleich. Deshalb zaehlen alle Bilder zusammen."""
        if wurf < self._wurf:
            self._vorher[:] = 0
        self._wurf = wurf
        s = np.zeros(1000)
        s[:1000 - kegel] = a.alle("gesamt")[kegel:]
        self._vorher = .97 * self._vorher + s
        return self._gesamt(int(self._vorher.argmax()) + kegel)

    def sieh(self, a, tafelbild, L, probe, vorher, jetzt):
        """L: Leser des Spiels fuer diese Bahn, vorher: Kegel des Spielers aus frueheren Saetzen oder None."""
        probe = bool(self._modus(probe))   # ein einzelnes verlesenes P aendert nichts
        if probe != self.probe:
            self._neu()
            self.probe, self.werte = probe, None
        if probe:
            L = self._leser
            L.lies(a)
        if L.lesbar and L.stand:
            wurf, kegel = L.stand
            # Der Leser uebernimmt grosse Spruenge erst nach einigen Bildern. Bis dahin lieber die echte Tafel zeigen.
            daneben = any(max(a.alle(f)) - a.aehnlich(f, w) > .12
                          for f, w in (("wurf", wurf), ("bahn", kegel)))
            self._daneben = self._daneben + 1 if daneben else 0
            neuer_satz = daneben and a.beste("wurf", range(31)) < wurf - 5
            if self._daneben >= (FEST if neuer_satz else 9):
                self.werte = None
                return
            self.gesehen = jetzt
            passt = kegel - L.davor if L.davor is not None else None
            lampen = sorted(self._lampen(gefallene(tafelbild)) or ())
            voll = len(lampen) if lampen and wurf <= 15 else None   # in den Vollen leuchtet genau der letzte Wurf
            letzter = self._letzter(max(range(10), key=lambda m: a.aehnlich("letzter", m) + .06 * (m == passt) + .03 * (m == voll)))
            if probe:
                gesamt = None
            elif vorher is not None and L.summe_passt:
                gesamt = vorher + kegel
            else:
                gesamt = self._lies_gesamt(a, wurf, kegel)
            self.werte = {"wurf": wurf, "letzter": letzter, "bahn": kegel, "zeit": self.zeit(a), "fehl": L.fehl,
                          "gesamt": gesamt, "probe": probe, "lampen": lampen,
                          "neun": self._neun(wurf, kegel, letzter, lampen, jetzt), "bild": self._neun.bild}
        elif jetzt - self.gesehen > VERALTET:
            self.werte = None
