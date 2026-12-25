"""Haelt die letzten Sekunden des Kamerabilds im Arbeitsspeicher, bestimmt daraus die Gasse und schneidet Videos.

Alles bleibt auf diesem PC. Videos gibt es nur von Spielern mit eingetragenem Einverstaendnis, nach 14 Tagen wird geloescht.
"""
import queue
import shutil
import sys
import threading
import time
from collections import deque

import cv2

from kugel import verfolge

BILDER = 15          # je Sekunde
LAENGE = 16          # Sekunden im Speicher
DAVOR, DANACH = 8.0, 1.5   # die Wurfzahl springt erst um, wenn die Kegel gefallen sind
ROLLT = 6.0          # so lange vor der neuen Wurfzahl wird die Kugel gesucht
BREITE = 400
TAGE = 14


def ausschnitt(tafeln, bahn, breite, hoehe):
    """Rechteck der Bahn samt Anlauf. Die Bahnen laufen im Bild nach unten auseinander."""
    m = sum(x + a / 2 for x, _, a in tafeln) / 4
    x, y, a = tafeln[bahn]
    unten = breite / 2 + (x + a / 2 - m) * 3.6
    links, rechts = min(x - .35 * a, unten - 4.2 * a), max(x + 1.35 * a, unten + 4.2 * a)
    return max(0, int(links)), max(0, int(y - .4 * a)), min(breite, int(rechts)), hoehe


class Mitschnitt(threading.Thread):
    def __init__(self, ordner):
        super().__init__(daemon=True)
        self.ordner, self.an = ordner, False
        self.ring = deque()                      # (zeit, jpeg)
        self._neu = queue.Queue(maxsize=2)       # lieber ein Bild auslassen als die Kamera aufhalten
        self.auftraege = queue.Queue(maxsize=40)
        self._naechstes = 0.0

    def will(self):
        """Soll das naechste Kamerabild mitgeschnitten werden?"""
        return self.an and time.time() >= self._naechstes

    def nimm(self, bild):
        self._naechstes = time.time() + .8 / BILDER
        try:
            self._neu.put_nowait((time.time(), bild))
        except queue.Full:
            pass

    def schalte(self, an):
        self.an = an
        if not an:
            self.ring.clear()

    def bestelle(self, zeit, tafeln, bahn, punkt, ident, name, film, melde):
        """melde(abstand) bekommt den Abstand der Kugel zum Vorderen in cm oder None; film: auch das Video speichern."""
        try:
            self.auftraege.put_nowait((zeit, tafeln, bahn, punkt, ident, name, film, melde))
        except queue.Full:
            print("Wurf nicht ausgewertet, der PC kommt nicht nach.", file=sys.stderr)

    def run(self):
        threading.Thread(target=self._schneide, daemon=True).start()
        while True:
            zeit, bild = self._neu.get()
            ok, roh = cv2.imencode(".jpg", bild, [cv2.IMWRITE_JPEG_QUALITY, 88])
            if ok and self.an:
                self.ring.append((zeit, roh))
            while self.ring and self.ring[0][0] < zeit - LAENGE:
                self.ring.popleft()

    def _schneide(self):
        while True:
            zeit, tafeln, bahn, punkt, ident, name, film, melde = self.auftraege.get()
            time.sleep(max(0, zeit + (DANACH if film else 0) - time.time()))
            bilder = list(self.ring)
            try:
                if punkt:
                    rollt = (cv2.imdecode(b, cv2.IMREAD_COLOR) for t, b in bilder if zeit - ROLLT <= t <= zeit)
                    melde(verfolge(rollt, tafeln, bahn, punkt))
                if film:
                    self.schreibe([b for b in bilder if zeit - DAVOR <= b[0] <= zeit + DANACH], tafeln, bahn, ident, name)
            except Exception as e:  # ein einzelner Wurf darf den Rest nicht aufhalten
                print("Wurf nicht ausgewertet:", e, file=sys.stderr)

    def schreibe(self, bilder, tafeln, bahn, ident, name):
        if len(bilder) < 10:
            return
        hoehe, breite = cv2.imdecode(bilder[0][1], cv2.IMREAD_COLOR).shape[:2]
        x0, y0, x1, y1 = ausschnitt(tafeln, bahn, breite, hoehe)
        groesse = (BREITE, int((y1 - y0) * BREITE / (x1 - x0)) // 2 * 2)
        ziel = self.ordner / ident
        ziel.mkdir(parents=True, exist_ok=True)
        roh = ziel / f"{name}.neu.webm"
        takt = (len(bilder) - 1) / max(.1, bilder[-1][0] - bilder[0][0])
        w = cv2.VideoWriter(str(roh), cv2.CAP_FFMPEG, cv2.VideoWriter_fourcc(*"VP80"), takt, groesse)
        if not w.isOpened():
            raise OSError("Der Videoschreiber fehlt.")
        for _, b in bilder:
            w.write(cv2.resize(cv2.imdecode(b, cv2.IMREAD_COLOR)[y0:y1, x0:x1], groesse, interpolation=cv2.INTER_AREA))
        w.release()
        roh.replace(ziel / f"{name}.webm")

    def raeume_auf(self):
        """Loescht Videos, die aelter als 14 Tage sind."""
        if self.ordner.is_dir():
            for o in self.ordner.iterdir():
                if o.is_dir() and time.time() - o.stat().st_mtime > TAGE * 86400:
                    shutil.rmtree(o, ignore_errors=True)
