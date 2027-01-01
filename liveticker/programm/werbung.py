"""„Wir suchen Mitglieder“ im Stream: in der Pause nach einem Durchgang das ganze Bild (Art "pause"), bei einer Stoerung nur
eine Leiste unten (Art "stoerung"). Stoerung heisst: Vorne hat jemand die Tuer mit der Anzeigetafel geoeffnet (Daniel, 01.01.2027).

Gezeigt wird ueber dieselbe Warteschlange wie die besonderen Momente und immer zuletzt, siehe RANG in momente.py.
"""
DAUER = {"pause": 15, "stoerung": 12}
NACH = 5.0        # so viele Sekunden nach dem Ende des Durchgangs, damit alles andere vorher an die Reihe kommt
ABSTAND = 180.0   # zwischen zwei Leisten, auch wenn an mehreren Bahnen Tueren aufgehen


class Werbung:
    def __init__(self, momente):
        self.momente, self._seit, self._zuletzt = momente, None, None

    def sieh(self, zeit, pause, durchgang, tueren, gezeigt):
        """pause: zwischen zwei Durchgaengen, tueren: Marken der gerade offenen Tueren, solange gespielt wird,
        gezeigt: Liste im Spielstand, damit nach einem Neustart nichts doppelt kommt."""
        if not pause:
            self._seit = None
            self.momente.brich_ab("pause")   # es geht weiter
        else:
            self._seit = self._seit or zeit
            if zeit - self._seit >= NACH:
                self._zeige(zeit, "pause", f"werbung-{durchgang}", gezeigt)
        for t in tueren:
            marke = f"werbung-{t}"
            if marke in gezeigt:
                continue
            if self._zuletzt is not None and zeit - self._zuletzt < ABSTAND:
                gezeigt.append(marke)
                continue
            self._zuletzt = zeit
            self._zeige(zeit, "stoerung", marke, gezeigt)

    def _zeige(self, zeit, art, marke, gezeigt):
        if marke not in gezeigt:
            gezeigt.append(marke)
            self.momente.stelle_an(zeit, art, DAUER[art])

    def probe(self, zeit, art):
        self.momente.stelle_an(zeit, art, DAUER[art], probe=True)

    def aus(self):
        for art in DAUER:
            self.momente.brich_ab(art)
