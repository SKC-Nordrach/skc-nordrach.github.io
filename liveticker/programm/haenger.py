"""Zaehlt je Bahn, wie oft Kegel von Hand geloest werden mussten.

Dafuer oeffnet jemand vorne die Tuer mit der Anzeigetafel (Daniel, 31.12.2026). Im Kamerabild rueckt das blaue Feld dann von
einer Seite her zusammen, mit einer geraden dunklen Kante von oben bis unten. Wer nur davorsteht, hat keine gerade Kante.
Meist leuchtet dabei rechts unten auf der Tafel eine rote Lampe. Entwirrt sich die Bahn selbst, zaehlt das nicht.
"""
import json
import threading
import time
import zlib

import cv2
import numpy as np

KANTE = 40, 330       # so weit (Bildpunkte der entzerrten Tafel, 480 breit) muss die Kante innen liegen
SICHER = 3.0          # so viele Sekunden muss die Tuer offen zu sehen sein
MIT_LAMPE = 1.0       # leuchtet die rote Lampe, reicht weniger
FENSTER = 15.0        # innerhalb dieser Zeit, denn wer davorsteht, verdeckt sie zwischendurch
ZU = 4.0              # so lange nichts mehr zu sehen: wieder geschlossen
NOCHMAL = 120.0       # wieder geoeffnet, ohne dass inzwischen geworfen wurde: derselbe Haenger
AUFHEBEN = 400        # Tage


def sieh_tuer(tafelbild):
    """(offen, rote Lampe an) aus einer entzerrten Tafel."""
    hsv = cv2.cvtColor(tafelbild[150:420, 20:500], cv2.COLOR_BGR2HSV)
    blau = cv2.inRange(hsv, (98, 80, 60), (132, 255, 255))
    blau = cv2.morphologyEx(blau, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)) > 0   # Lampen und Schrift fuellen
    offen = False
    for m in (blau, blau[:, ::-1]):   # die Tuer kann links oder rechts aufgehen
        rand = np.where(m.any(1), m.argmax(1), m.shape[1])
        k = int(np.median(rand))
        offen |= bool(KANTE[0] <= k <= KANTE[1] and (np.abs(rand - k) < 18).mean() >= .7 and m[:, k:].mean() >= .9
                      and m[:, :max(1, k - 25)].mean() < .1)
    b, g, r = (tafelbild[355:435, 300:519, i].astype(int) for i in range(3))
    return offen, int(((r > 130) & (r - g > 50) & (r - b > 20)).sum()) > 60


class Haenger:
    """tage: {"2027-01-05": {"w": [Wuerfe je Bahn], "h": [{"b": Bahn 1 bis 4, "z": Zeit, "d": Sekunden, "n": Wurf,
    "a": "t" im Training oder "w" im Wettkampf, "s": Nummer des Spiels in der App oder None}]}}
    wo() liefert (a, s) fuer den Augenblick."""

    def __init__(self, daten=None, merke=lambda daten: None, wo=lambda: ("t", None)):
        daten = daten or {}
        self.tage, self._gemeldet, self._merke = daten.get("tage", {}), daten.get("gemeldet", {}), merke
        self._wo = wo
        self._sperre = threading.RLock()
        self._wurf = [None] * 4
        self._gesehen = [[] for _ in range(4)]   # Zeiten der Bilder mit offener Tuer: (Zeit, Lampe)
        self._offen = [None] * 4                 # der laufende Haenger: {"h": Eintrag, "zuletzt": Zeit}
        self._ungesichert = False
        self._takt, self._gesichert, self._gesendet = [None] * 4, 0.0, 0.0

    @staticmethod
    def _tag(zeit):
        return time.strftime("%Y-%m-%d", time.localtime(zeit))

    def _bei(self):
        a, s = self._wo()
        return {"a": a, "s": s if a == "w" else None}

    def _heute(self, zeit):
        return self.tage.setdefault(self._tag(zeit), {"w": [0] * 4, "h": []})

    def sichere(self):
        with self._sperre:
            grenze = self._tag(time.time() - AUFHEBEN * 86400)
            self.tage = {t: d for t, d in self.tage.items() if t >= grenze}
            self._gemeldet = {t: m for t, m in self._gemeldet.items() if t in self.tage}
            self._gesichert = time.time()
            self._merke({"tage": self.tage, "gemeldet": self._gemeldet})

    def sieh(self, bahn, zeit, tafelbild, wurf):
        """wurf: gelesene Wurfzahl dieser Bahn oder None."""
        with self._sperre:
            self._zaehle(bahn, zeit, wurf)
            offen, lampe = sieh_tuer(tafelbild)
            if self._tuer(bahn, zeit, offen, lampe, self._wurf[bahn]) or self._ungesichert and zeit - self._gesichert > 60:
                self._ungesichert = False
                self.sichere()

    def _zaehle(self, bahn, zeit, wurf):
        alt, self._wurf[bahn] = self._wurf[bahn], self._wurf[bahn] if wurf is None else wurf
        if wurf is None or wurf == alt:
            return
        if alt is None:
            dazu = wurf if wurf <= 2 else 0          # nach einem Neustart mitten im Satz
        elif abs(wurf - alt) <= 6:
            dazu = wurf - alt                        # rueckwaerts: ein Lesefehler wurde berichtigt
        else:
            dazu = wurf if wurf <= 6 and wurf < alt else 0   # naechster Satz
        if dazu:
            w = self._heute(zeit)["w"]
            w[bahn] = max(0, w[bahn] + dazu)
            self._ungesichert = True

    def _tuer(self, bahn, zeit, offen, lampe, wurf):
        """True, wenn ein Haenger dazukam oder zu Ende ging."""
        takt = min(1.0, zeit - (self._takt[bahn] or zeit))   # Sekunden, fuer die dieses Bild steht
        self._takt[bahn] = zeit
        g = self._gesehen[bahn] = [x for x in self._gesehen[bahn] if zeit - x[0] < FENSTER]
        if offen:
            g.append((zeit, lampe, takt))
        o = self._offen[bahn]
        if o and not o["zu"]:
            if offen:
                o["zuletzt"] = zeit
            elif zeit - o["zuletzt"] > ZU:
                o["zu"], o["h"]["d"] = True, round(o["zuletzt"] - o["ab"])
                g.clear()   # sonst zaehlen die alten Bilder gleich noch einmal
                return True
            return False
        dauer = sum(x[2] for x in g)
        if dauer < (MIT_LAMPE if any(x[1] for x in g) else SICHER):
            return False
        if o and zeit - o["zuletzt"] < NOCHMAL and wurf == o["h"]["n"]:
            o["zu"], o["zuletzt"] = False, zeit
            return False
        h = {"b": bahn + 1, "z": round(g[0][0]), "d": None, "n": wurf, **self._bei()}
        self._heute(zeit)["h"].append(h)
        self._offen[bahn] = {"h": h, "ab": g[0][0], "zuletzt": zeit, "zu": False}
        return True

    def offen(self):
        """Marken der Tueren, die gerade offen stehen. Wird dieselbe gleich noch einmal geoeffnet, bleibt die Marke."""
        with self._sperre:
            return [f"tuer{o['h']['b']}-{o['h']['z']}" for o in self._offen if o and not o["zu"]]

    # --- Bedienseite ---
    def heute(self):
        with self._sperre:
            h = self.tage.get(self._tag(time.time()), {"h": []})["h"]
            return [{"n": len(z), "zuletzt": time.strftime("%H:%M", time.localtime(z[-1]["z"])) if z else ""}
                    for z in ([x for x in h if x["b"] == b] for b in range(1, 5))]

    def berichtige(self, bahn, dazu):
        """Von Hand einen dazu oder den letzten von heute weg."""
        if not 0 <= bahn <= 3:
            raise ValueError("Bahn")
        with self._sperre:
            h = self._heute(time.time())["h"]
            if dazu:
                h.append({"b": bahn + 1, "z": round(time.time()), "d": None, "n": self._wurf[bahn], "hand": True, **self._bei()})
            elif letzte := [x for x in h if x["b"] == bahn + 1]:
                h[:] = [x for x in h if x is not letzte[-1]]
            self.sichere()

    # --- Vereins-App ---
    def paket(self):
        """Der naechste Tag, der in der App noch nicht so steht, oder None. Nur mehr Wuerfe: hoechstens alle 15 Minuten."""
        with self._sperre:
            heute, grenze = self._tag(time.time()), self._tag(time.time() - 13 * 86400)
            for tag, d in sorted(self.tage.items()):
                m, alt = self._marke(d), self._gemeldet.get(tag)
                if tag < grenze or m == alt or alt is None and not d["h"] and not any(d["w"]):
                    continue
                if tag == heute and alt and alt[0] == m[0] and time.time() - self._gesendet < 900:
                    continue
                return {"tag": tag, "wuerfe": list(d["w"]), "haenger": [dict(x) for x in d["h"]]}
        return None

    @staticmethod
    def _marke(d):
        return [zlib.crc32(json.dumps(x, sort_keys=True).encode()) for x in (d["h"], d["w"])]

    def gemeldet(self, paket):
        with self._sperre:
            self._gemeldet[paket["tag"]] = self._marke({"h": paket["haenger"], "w": paket["wuerfe"]})
            self._gesendet = time.time()
            self.sichere()
