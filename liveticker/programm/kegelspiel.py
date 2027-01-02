"""Kegelspiele fuer Gruppen am Fernseher, bis zu vier gleichzeitig.

Die Wuerfe kommen vom Bahnleser. Gespeichert wird nur die Liste der Wuerfe, der Spielstand wird daraus jedes Mal neu gerechnet.
So stimmt er auch, wenn die Tafel erst falsch gelesen wurde oder jemand am PC etwas berichtigt. Nichts davon geht in die
Vereins-App, und mit dem Ende des Spiels sind auch die Namen weg.

Ein neues Spiel: eine Klasse wie Tannenbaum (SPIEL, TEAMS, PROGRAMME, stand) in SPIELE eintragen, dazu eine Zeichenfunktion in
anzeige.html (SPIELBILD) und ein Eintrag in js/kegelspiel/spiele.js der Vereins-App (Erklaerung und Einstellung der Bahn fuer die Handyseite).
"""
import time

from wuerfe import KEGEL_SPAETER

BAUM = (8, 7, 7, 6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 4)   # von der Spitze nach unten, Reihe fuer Reihe
NAMEN = ("Team Orange", "Team Blau")
STILL = 45 * 60    # so lange ohne Wurf, dann ist das Spiel vorbei (Sekunden)
STILL_ENDE = 10 * 60   # so lange bleibt der Sieger stehen
STILL_NEU = 10 * 60    # so lange ohne Wurf, dann darf eine andere Gruppe die Bahn uebernehmen
SICHER_AB = 2.0    # vorher koennten noch die Lampen des vorigen Wurfs leuchten (Sekunden)
OHNE_LAMPEN = 8    # so viele Bilder ohne eine einzige Lampe heissen: daneben
FEST = 20.0        # so lange gelesen, dann ist ein Wurf sicher (Sekunden)
VORAB_BIS = 12.0   # spaetestens dann muessen die vorab gelesenen Kegel auf der Tafel stehen (Sekunden)


class Kegelspiel:
    """Liest die Wuerfe und nimmt Eingriffe an. Den Spielstand rechnet das einzelne Spiel in stand()."""
    SPIEL, TEAMS, PROGRAMME = "", (2, 2), ("abr", "voll")   # Kennung, wie viele Teams, welche Einstellungen der Bahn
    NAME, SATZ = "", ""                 # fuer die Auswahl an der Bedienseite
    EINZELN, SPIELER = False, (0, 12)   # jeder fuer sich: ein Team, so viele Namen muessen es sein
    SEITEN = ("Team Orange", "Team Blau", "Team Grün", "Team Rot")

    def __init__(self, daten=None, merke=lambda d: None):
        self.d, self.merke = daten or None, merke

    # --- Spiel anlegen und beenden ---
    def starte(self, bahnen, spieler, programm, zeit, ident=""):
        """bahnen: je Team eine Bahn (0 bis 3), zweimal dieselbe heisst abwechselnd. programm: "abr" (15 Volle, 15 Abraeumen) oder "voll"."""
        bahnen = [int(b) for b in bahnen]
        if not self.TEAMS[0] <= len(bahnen) <= self.TEAMS[1] or not all(0 <= b <= 3 for b in bahnen):
            raise ValueError("Bitte für jedes Team eine Bahn wählen.")
        if len(set(bahnen)) not in (1, len(bahnen)):
            raise ValueError("Bitte für jedes Team eine eigene Bahn wählen oder alle auf dieselbe.")
        if programm not in self.PROGRAMME:
            raise ValueError("Bitte das Programm der Bahn wählen.")
        namen = [[" ".join(str(n).split())[:20] for n in liste if str(n).strip()][:12] for liste in spieler]
        self.d = {"spiel": self.SPIEL, "id": ident, "bahnen": bahnen, "spieler": (namen + [[]] * len(bahnen))[:len(bahnen)], "programm": programm,
                  "zuletzt": zeit, "wuerfe": [], "stand": {}}
        self.merke(self.d)

    def nochmal(self, zeit):
        """Dieselben Teams von vorn. Die Bahnen zaehlen dort weiter, wo ihre Tafeln gerade stehen."""
        self.d.update(wuerfe=[], zuletzt=zeit)
        self.merke(self.d)

    def beende(self):
        self.d = None
        self.merke(None)

    @property
    def bahnen(self):
        return set(self.d["bahnen"]) if self.d else set()

    # --- Wuerfe von den Tafeln ---
    def _wurf(self, bahn, satz, n):
        return next((w for w in self.d["wuerfe"] if (w.get("b"), w.get("satz"), w.get("n")) == (bahn, satz, n)), None)

    def probe(self, bahn):
        """Probewuerfe zaehlen nicht, danach beginnt die Tafel bei null."""
        b = self.d["stand"].get(str(bahn))
        self.d["stand"][str(bahn)] = {"n": 0, "s": 0, "davor": None, "satz": b["satz"] + 1 if b else 0}

    def sieh(self, bahn, zeit, stand, vorab=None, lampen=()):
        """stand: (Wurf, Kegel) der Tafel, vorab: (Wurf, Kegel), solange die Kegel auf der Tafel noch fehlen."""
        d, (w, k) = self.d, stand
        b, vorher = d["stand"].get(str(bahn)), repr(d["wuerfe"])
        if b is None:   # was beim Start schon auf der Tafel steht, gehoert nicht zum Spiel
            d["stand"][str(bahn)] = {"n": w, "s": k, "davor": None, "satz": 0}
            self.merke(d)
            return
        # Verliert die Tafel auf einmal Wuerfe, die laengst sicher waren, ist das kein Lesefehler
        alt = [x for x in d["wuerfe"] if x.get("b") == bahn and x.get("satz") == b["satz"] and x["n"] > w and not x.get("unklar") and zeit - x["z"] > FEST]
        if w == 0 and k == 0 and b["n"] or b["n"] - w >= 2 and (w <= 3 and k < b["s"] or alt):   # Bahn neu gestartet
            # Die Nullen werden anfangs auch als 8 gelesen, solche Wuerfe gab es nicht
            d["wuerfe"] = [x for x in d["wuerfe"] if not (x.get("b") == bahn and x.get("satz") == b["satz"] and not x.get("hand")
                                                           and (x.get("unklar") or x.get("sprung")) and zeit - x["z"] <= FEST)]
            self._schliesse(bahn, b)
            b.update(n=0, s=0, davor=None, satz=b["satz"] + 1)
        if w < b["n"]:   # Lesefehler, inzwischen berichtigt
            d["wuerfe"] = [x for x in d["wuerfe"] if not (x.get("b") == bahn and x.get("satz") == b["satz"] and x["n"] > w)]
            x = self._wurf(bahn, b["satz"], w)
            b.update(n=w, s=k, davor=k - x["k"] if x and x["k"] is not None else None, sicher=None, dunkel=-99)
        elif w > b["n"]:
            self._schliesse(bahn, b)
            neu, kegel = range(b["n"] + 1, w + 1), k - b["s"]
            zaehlt = not self.stand()["ende"]
            for n in neu:
                if zaehlt and (n <= 15 or d["programm"] == "voll"):
                    # Fehlt ein Bild dazwischen, ist unklar, welcher Wurf wie viele Kegel hatte
                    unklar = len(neu) > 1 and kegel != 0
                    d["wuerfe"].append({"b": bahn, "satz": b["satz"], "n": n, "z": zeit, "k": None,
                                        **({"sprung": True} if len(neu) > 1 else {}), **({"unklar": True} if unklar or not 0 <= kegel <= 9 else {})})
            if len(neu) > 1 and kegel == 0:
                self._schliesse(bahn, b, w)
            b.update(davor=b["s"] if len(neu) == 1 else None, n=w, s=k, sicher=None, dunkel=0)
            d["zuletzt"] = zeit
        b["s"] = k
        if x := self._wurf(bahn, b["satz"], w):
            if b["davor"] is not None and not x.get("hand"):
                m, alt = k - b["davor"], zeit - x["z"]
                if SICHER_AB <= alt < KEGEL_SPAETER:
                    if vorab and vorab[0] == w:
                        b["sicher"] = list(vorab)
                    b["dunkel"] = b.get("dunkel", 0) + 1
                if lampen:
                    b["dunkel"] = -99
                # Lampen und mittlere Zahl zusammen wiegen mehr als die Kegel der Tafel: 0, 6, 8 und 9 sehen dort fast gleich aus
                if b.get("sicher"):
                    m = b["sicher"][1]
                elif m and b.get("dunkel", 0) >= OHNE_LAMPEN and any(y.get("um") for y in d["wuerfe"] if y.get("b") == bahn):
                    m = x["k"] = 0
                if 1 <= m <= 9:
                    x["k"] = m
                    x.pop("unklar", None)
                elif m == 0 and vorab and vorab[0] == w and alt < KEGEL_SPAETER:   # spaeter ist es schon der naechste Wurf, dessen Nummer noch fehlt
                    x["k"] = vorab[1]
                elif m == 0 and (alt >= VORAB_BIS or x["k"] is None and alt >= KEGEL_SPAETER):
                    x["k"] = 0
            if x["k"] and len(lampen) == x["k"]:
                x["um"] = sorted(lampen)
            elif len(x.get("um", ())) != x["k"]:
                x.pop("um", None)
        if repr(d["wuerfe"]) != vorher:
            self.merke(d)

    def _schliesse(self, bahn, b, bis=None):
        """Der naechste Wurf ist da: Wer bis jetzt keine Kegel hat, hat daneben geworfen."""
        for x in self.d["wuerfe"]:
            if x.get("b") == bahn and x.get("satz") == b["satz"] and x["k"] is None and not x.get("unklar"):
                x["k"] = 0

    # --- Eingriffe am PC ---
    def _eigene(self, team):
        """Alle Eintraege eines Teams, der letzte am Ende."""
        return [w for w, t in zip(self.d["wuerfe"], self._teams()) if t == team]

    def trage_ein(self, team, kegel, zeit):
        """Ein Wurf von Hand: fuellt zuerst einen Wurf, den die Kamera nicht erkannt hat."""
        if not 0 <= team < len(self.d["bahnen"]) or not 0 <= kegel <= 9:
            raise ValueError("Diese Angabe passt nicht.")
        offen = [w for w in self._eigene(team) if w.get("unklar")]
        if offen:
            offen[0].update(k=kegel, hand=True)
            del offen[0]["unklar"]
        elif self.stand()["ende"]:
            raise ValueError("Das Spiel ist schon zu Ende.")
        elif self._eine() and team != self._dran():
            raise ValueError("Gerade ist das andere Team dran.")
        else:
            self.d["wuerfe"].append({"t": team, "k": kegel, "z": zeit, "hand": True})
        self.d["zuletzt"] = zeit
        self.merke(self.d)

    def streiche(self, team):
        """Der letzte Wurf des Teams zaehlt nicht."""
        if not (w := self._eigene(team)):
            raise ValueError("Dieses Team hat noch keinen Wurf.")
        if self._eine() and w[-1] is not self.d["wuerfe"][-1]:
            raise ValueError("Zuletzt war das andere Team dran. Bitte dort streichen.")
        self.d["wuerfe"] = [x for x in self.d["wuerfe"] if x is not w[-1]]
        self.merke(self.d)

    def ueberspringe(self, team, zeit):
        if self._eine() and team != self._dran():
            raise ValueError("Gerade ist das andere Team dran.")
        self.d["wuerfe"].append({"t": team, "k": None, "z": zeit, "weiter": True})
        self.merke(self.d)

    # --- Spielstand ---
    def _eine(self):
        return len(self.d["bahnen"]) > 1 and self.d["bahnen"][0] == self.d["bahnen"][1]

    def _teams(self):
        """Zu jedem Eintrag das Team. Auf einer gemeinsamen Bahn geht es immer abwechselnd."""
        if self._eine():
            return [i % len(self.d["bahnen"]) for i in range(len(self.d["wuerfe"]))]
        return [w["t"] if "t" in w else self.d["bahnen"].index(w["b"]) for w in self.d["wuerfe"]]

    def _dran(self):
        return len(self.d["wuerfe"]) % len(self.d["bahnen"])

    def still(self, zeit):
        """Ist die Gruppe laengst weg?"""
        return zeit - self.d["zuletzt"] > (STILL_ENDE if self.stand()["ende"] else STILL)


class Tannenbaum(Kegelspiel):
    """Zwei Teams streichen mit jedem Wurf eine Zahl am eigenen Baum."""
    SPIEL, NAME = "tannenbaum", "Tannenbaum"
    SATZ = ("Jeder Wurf streicht eine passende Zahl am eigenen Baum. Mit einer Neun ist die höchste Zahl weg, die noch am Baum steht. "
            "Wer den Baum mit weniger Würfen leer hat, gewinnt.")

    def stand(self):
        """Alles fuer Fernseher und Bedienseite, oder None."""
        if not self.d:
            return None
        weg, wurf, zug, fertig = [[], []], [0, 0], [0, 0], [None, None]
        letzter, unklar, offen, ende = [None, None], [0, 0], [False, False], False
        for w, t in zip(self.d["wuerfe"], self._teams()):
            if ende:
                break
            wer = self.d["spieler"][t]
            name = wer[zug[t] % len(wer)] if wer else ""
            if w.get("weiter"):
                zug[t] += 1
                continue
            if w["k"] is None and not w.get("unklar"):
                offen[t] = True
                continue
            zug[t] += 1
            wurf[t] += 1
            k, rest = w["k"], [i for i in range(len(BAUM)) if i not in weg[t]]
            treffer = None
            if k is None:
                unklar[t] += 1
                text = "Nicht erkannt"
            elif k == 9:
                treffer = rest[0] if rest else None
                text = f"Neun, die {BAUM[treffer]} ist weg" if rest else ""
            else:
                treffer = next((i for i in rest if BAUM[i] == k), None)
                text = (f"Die {k} ist weg" if treffer is not None else "Daneben" if k == 0
                        else f"Die {k} ist schon weg" if k in BAUM else f"Keine {k} am Baum")
            if treffer is not None:
                weg[t].append(treffer)
            letzter[t] = {"k": k, "text": text, "um": w.get("um", []), "wer": name, "feld": treffer}
            if len(weg[t]) == len(BAUM) and fertig[t] is None:
                fertig[t] = wurf[t]
            # Ist ein Team fertig, darf das andere bis zur gleichen Wurfzahl nachwerfen
            ende = all(fertig) or any(fertig[x] and wurf[1 - x] >= fertig[x] for x in (0, 1))
        sieger = None
        if ende and fertig[0] != fertig[1]:
            sieger = min((x for x in (0, 1) if fertig[x]), key=lambda x: fertig[x])
        dran = self._dran() if self._eine() else None
        if any(offen) and dran is not None:   # der Wurf laeuft noch
            dran = 1 - dran
        teams = []
        for t, bahn in enumerate(self.d["bahnen"]):
            wer, b = self.d["spieler"][t], self.d["stand"].get(str(bahn)) or {"n": 0}
            reihe = [wer[(zug[t] + i) % len(wer)] for i in range(min(3, len(wer)))]
            voll = b["n"] >= (15 if self.d["programm"] == "abr" else 30) and not offen[t]
            teams.append({"name": NAMEN[t], "bahn": bahn + 1, "weg": sorted(weg[t]), "rest": len(BAUM) - len(weg[t]), "wurf": wurf[t],
                          "reihe": reihe, "letzter": letzter[t], "unklar": unklar[t], "offen": offen[t],
                          "dran": dran is None or dran == t, "neustart": bool(voll and not ende and not fertig[t]),
                          "nach": max(0, fertig[1 - t] - wurf[t]) if fertig[1 - t] and not fertig[t] and not ende else 0,
                          "fertig": fertig[t]})
        return {"spiel": self.d["spiel"], "baum": BAUM, "eine": self._eine(), "programm": self.d["programm"], "teams": teams,
                "ende": ende, "sieger": sieger}


SPIELE = {k.SPIEL: k for k in (Tannenbaum,)}   # spiele10.py traegt weitere ein


def wahl():
    """Fuer die Bedienseite: was man starten kann."""
    return [{"spiel": k.SPIEL, "name": k.NAME, "satz": k.SATZ, "teams": k.TEAMS, "einzeln": k.EINZELN, "spieler": k.SPIELER,
             "seiten": ["Mitspieler"] if k.EINZELN else list(k.SEITEN)[:k.TEAMS[1]]} for k in SPIELE.values()]


class Kegelspiele:
    """Alle laufenden Spiele, jede Bahn gehoert zu hoechstens einem."""

    def __init__(self, daten=None, merke=lambda d: None):
        self._merke, self.laufend = merke, []
        for d in [daten] if isinstance(daten, dict) else daten or []:   # Fassung 25 kannte nur ein Spiel
            if d and d.get("spiel") in SPIELE:
                self.laufend.append(SPIELE[d["spiel"]](d, self.sichere))

    def sichere(self, _=None):
        self._merke([k.d for k in self.laufend if k.d] or None)

    def auf(self, bahn):
        return next((k for k in self.laufend if bahn in k.bahnen), None)

    def mit(self, ident):
        return next((k for k in self.laufend if k.d.get("id", "") == ident), None)

    @property
    def bahnen(self):
        return {b for k in self.laufend for b in k.bahnen}

    def belegt(self, bahn, zeit):
        """Spielt dort gerade wirklich jemand? Ein beendetes oder verlassenes Spiel macht einer neuen Gruppe Platz."""
        k = self.auf(bahn)
        return bool(k) and not k.stand()["ende"] and zeit - k.d["zuletzt"] < STILL_NEU

    def starte(self, spiel, bahnen, spieler, programm, zeit, ident=""):
        if spiel not in SPIELE:
            raise ValueError("Dieses Spiel gibt es hier noch nicht.")
        k = SPIELE[spiel](None, self.sichere)
        k.merke = lambda d: None   # erst pruefen, dann eintragen
        k.starte(bahnen, spieler, programm, zeit, ident)
        k.merke = self.sichere
        self.laufend.append(k)
        self.sichere()
        return k

    def beende(self, k):
        self.laufend = [x for x in self.laufend if x is not k]
        self.sichere()

    def stand(self):
        """Von der linken Bahn nach rechts."""
        return [{"id": k.d.get("id", ""), "zuletzt": (k._teams() or [None])[-1], **k.stand()} for k in sorted(self.laufend, key=lambda k: min(k.bahnen))]
