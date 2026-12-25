"""Vergleicht fertige Durchgaenge mit der Tabelle, die von Hand ausgefuellt wird und am PC in einem Fenster offen ist.

Geaendert wird dabei nichts: Bei einer Abweichung entscheidet jemand auf der Bedienseite, welche Zahl stimmt.
"""
import threading
import time
from difflib import SequenceMatcher

import aufstellung
from spiel import TEAMS

ABSTAND = 60  # Sekunden, bis erneut nachgesehen wird


def _zeile(name, i, zeilen):
    """Zeile dieses Spielers in der gelesenen Tabelle: nach Name, ohne Namen nach Platz."""
    if not name.strip():
        return zeilen[i][1] if i < len(zeilen) else None
    wie = [SequenceMatcher(None, name.lower(), n.lower()).ratio() for n, _ in zeilen]
    if not wie or max(wie) < .7:
        return "fehlt"
    return zeilen[wie.index(max(wie))][1]


class Vergleich(threading.Thread):
    def __init__(self, hole_spiel):
        """hole_spiel() liefert eine Kopie der Spieldaten und die Nummern der fertigen Durchgaenge."""
        super().__init__(daemon=True)
        self.hole_spiel = hole_spiel
        self.lesend = threading.Lock()
        self.leeren()

    def leeren(self):
        self.gelesen, self.zeit, self.fehler, self.behalten = None, 0.0, "", set()
        self._versuch, self._zuletzt = 0.0, None

    def lies(self):
        """Sieht einmal in allen Fenstern nach."""
        with self.lesend:
            alt, self._versuch = self.gelesen, time.time()
            try:
                neu = aufstellung.hole_zahlen()
            except ValueError as e:
                self.fehler = str(e)
                raise
            for t in TEAMS if alt else ():  # was schon sicher gelesen war, geht durch ein schlechtes Bild nicht verloren
                bekannt = {n: z for n, z in alt[t] if isinstance(z, list) and n}
                neu[t] = [(n, bekannt.get(n, z) if z == "unlesbar" else z) for n, z in neu[t]]
            self.gelesen, self.zeit, self.fehler = neu, time.time(), ""

    def stand(self, d, fertige):
        """Je fertigem Durchgang: Abweichungen und Spieler, die sich nicht vergleichen lassen."""
        aus = []
        for dg in fertige:
            r = {"durchgang": dg, "ab": [], "unlesbar": [], "fehlt": [], "offen": self.gelesen is None, "saetze": 0}
            for t in TEAMS if self.gelesen else ():
                for i in (dg * 2, dg * 2 + 1):
                    name = d["spieler"][t][i]
                    z = _zeile(name, i, self.gelesen[t])
                    if z is None:
                        r["offen"] = True
                    elif isinstance(z, str):
                        r[z].append(name or f"{'Heim' if t == 'heim' else 'Gast'} {i + 1}")
                    else:
                        for s, soll in enumerate(z):
                            e = d["erg"][t][i][s]
                            ist = e["k"] if e else None
                            r["saetze"] += 1
                            if ist != soll and (t, i, s, ist, soll) not in self.behalten:
                                r["ab"].append({"team": t, "spieler": i, "satz": s, "wir": ist, "tabelle": soll})
            r["gut"] = not (r["ab"] or r["unlesbar"] or r["fehlt"] or r["offen"])
            aus.append(r)
        return {"durchgaenge": aus, "fehler": self.fehler,
                "zeit": time.strftime("%H:%M", time.localtime(self.zeit)) if self.zeit else None}

    def schritt(self):
        d, fertige = self.hole_spiel()
        if not fertige or all(r["gut"] for r in self.stand(d, fertige)["durchgaenge"]):
            return
        if fertige != self._zuletzt or time.time() - self._versuch >= ABSTAND:
            self._zuletzt = fertige
            self.lies()

    def run(self):
        while True:
            try:
                self.schritt()
            except ValueError:
                pass  # steht in self.fehler
            except Exception as e:  # ohne Vergleich laeuft der Ticker trotzdem weiter
                self.fehler = "Der Vergleich ist gerade nicht möglich."
                print("Vergleich:", e)
            time.sleep(5)
