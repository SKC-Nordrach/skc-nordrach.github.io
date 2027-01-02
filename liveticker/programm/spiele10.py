"""Zehn weitere Kegelspiele fuer Gruppen. Jedes Spiel ist eine Klasse wie der Tannenbaum in kegelspiel.py.

Gelesen und berichtigt werden die Wuerfe von der Basis (Kegelspiel). Hier steht nur, was ein Wurf im jeweiligen Spiel bedeutet.
Gerechnet wird immer aus der ganzen Wurfliste, deshalb stimmt der Stand auch nach einer Berichtigung am PC oder Handy.

Die Zahlen oben in jeder Klasse (Ziel, Striche, Runden ...) sind Annahmen von Claude, von Daniel noch nicht bestaetigt.
Sie lassen sich dort aendern, ohne dass sonst etwas angepasst werden muss.

Einzelspiele (jeder gegen jeden) laufen als ein Team auf einer Bahn: die Spieler sind die Namen dieses Teams.
stand() liefert dort "kurz" (je Spieler Name und Zahl, in der Reihenfolge der Namen beim Start), sieger zeigt dann auf kurz.

Namen stehen nie in letzter["text"], denn dieser Text geht ans Handy. Saetze mit Namen stehen in "ansage", nur fuer den Fernseher.
"""
import random

import kegelspiel
from kegelspiel import Kegelspiel

TEAMNAMEN = ("Team Orange", "Team Blau", "Team Grün", "Team Rot")
REIHEN = ((0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6))   # Bingo


def _beste(werte, wer=None):
    """Alle mit dem hoechsten Wert, als Liste."""
    wer = range(len(werte)) if wer is None else list(wer)
    hoch = max(werte[i] for i in wer)
    return [i for i in wer if werte[i] == hoch]


class Regelspiel(Kegelspiel):
    """Gemeinsames der zehn Spiele: Reihenfolge, Namen, Hinweise."""
    NAME, SATZ, BAHN = "", "", "Volle (alle neun)"
    EINZELN, SPIELER = False, (2, 8)     # Einzelspiel: so viele Namen muessen es sein
    AM_STUECK = 1                        # so viele Wuerfe wirft einer hintereinander
    FERTIG = True                        # False: Regeln stehen, das Spiel ist aber noch nicht waehlbar

    # --- anlegen ---
    def starte(self, bahnen, spieler, programm, zeit, ident=""):
        if self.EINZELN:
            namen = [n for n in (list(spieler[0]) if spieler else []) if str(n).strip()]
            if not self.SPIELER[0] <= len(namen) <= self.SPIELER[1]:
                raise ValueError(f"{self.NAME} geht mit {self.SPIELER[0]} bis {self.SPIELER[1]} Mitspielern. Bitte so viele Namen eintragen.")
        super().starte(bahnen, spieler, programm, zeit, ident)
        self._neu()
        self.merke(self.d)

    def nochmal(self, zeit):
        super().nochmal(zeit)
        self._neu()
        self.merke(self.d)

    def _neu(self):
        """Was ein Spiel beim Start auslost (Bingo)."""

    # --- wer ist dran, wenn sich Teams eine Bahn teilen ---
    def _muster(self, i):
        """Welches Team den Eintrag Nummer i (ab 0) wirft."""
        return (i // self.AM_STUECK) % len(self.d["bahnen"])

    def _teams(self):
        if self._eine():
            return [self._muster(i) for i in range(len(self.d["wuerfe"]))]
        return super()._teams()

    def _dran(self):
        return self._muster(len(self.d["wuerfe"]))

    # --- Wurfliste aufbereiten ---
    def _lies(self):
        """Je Team die fertigen Eintraege. k ist die Kegelzahl, None (nicht erkannt) oder "weiter" (ausgesetzt)."""
        n = len(self.d["bahnen"])
        listen, offen = [[] for _ in range(n)], [False] * n
        for w, t in zip(self.d["wuerfe"], self._teams()):
            if w.get("weiter"):
                listen[t].append({"k": "weiter", "um": []})
            elif w["k"] is None and not w.get("unklar"):
                offen[t] = True   # der Wurf laeuft noch
            else:
                listen[t].append({"k": w["k"], "um": w.get("um", [])})
        return listen, offen

    @staticmethod
    def _kegel(e):
        """Kegel fuer die Rechnung: nicht erkannt und ausgesetzt zaehlen vorerst null."""
        return e["k"] if isinstance(e["k"], int) else 0

    def _name(self, t, zug):
        wer = self.d["spieler"][t]
        return wer[zug % len(wer)] if wer else ""

    def _letzter(self, e, wer, text=""):
        if e["k"] == "weiter":
            return {"k": None, "text": "Setzt aus", "um": [], "wer": wer}
        return {"k": e["k"], "text": "Nicht erkannt" if e["k"] is None else text, "um": e["um"], "wer": wer}

    def _zeile(self, t, zug, liste, offen, ende, dran, letzter=None, name=None, zahl=None, **mehr):
        """Ein Team, so wie es Fernseher, Bedienseite und Handy erwarten."""
        wer, bahn = self.d["spieler"][t], self.d["bahnen"][t]
        b = self.d["stand"].get(str(bahn)) or {"n": 0}
        voll = b["n"] >= (15 if self.d["programm"] == "abr" else 30) and not offen
        return {"name": name or TEAMNAMEN[t], "bahn": bahn + 1, "wurf": sum(e["k"] != "weiter" for e in liste),
                "reihe": [wer[(zug + i) % len(wer)] for i in range(min(3, len(wer)))], "letzter": letzter,
                "unklar": sum(e["k"] is None for e in liste), "offen": offen, "dran": bool(dran) and not ende,
                "neustart": bool(voll and not ende), "zahl": zahl, "fertig": bool(ende), **mehr}

    def _aus(self, teams, ende, sieger, ansage="", **mehr):
        return {"spiel": self.d["spiel"], "titel": self.NAME, "eine": self._eine(), "programm": self.d["programm"], "teams": teams,
                "ende": bool(ende), "sieger": sieger, "ansage": ansage, **mehr}

    def _wer_dran(self, listen, offen):
        """Bei eigener Bahn je Team: dran ist, wer nicht vorne liegt. Auf gemeinsamer Bahn sagt es das Muster."""
        n = len(listen)
        if self._eine():
            d = self._dran()
            if any(offen):   # der laufende Wurf gehoert dem, der davor dran war
                d = self._muster(len(self.d["wuerfe"]) - 1)
            return [t == d for t in range(n)]
        wenig = min(len(x) // self.AM_STUECK for x in listen)
        return [len(x) // self.AM_STUECK == wenig for x in listen]


class Einzelspiel(Regelspiel):
    """Jeder gegen jeden auf einer Bahn. Die Spieler sind die Namen des einen Teams."""
    TEAMS, EINZELN = (1, 1), True

    def _einzel(self, spieler, liste, offen, ende, sieger, dran, letzter, ansage="", **mehr):
        """spieler: je Spieler {"wert", ...}. dran: wer als Naechster wirft. ansage: Satz fuer den Fernseher, darf Namen enthalten."""
        P = self.d["spieler"][0]
        for i, s in enumerate(spieler):
            s.update(name=P[i], dran=i == dran and not ende)
        folge = [i for i in list(range(dran, len(P))) + list(range(dran)) if not spieler[i].get("aus")]
        zeile = self._zeile(0, 0, liste, offen[0], ende, True, letzter, name="Alle")
        zeile["reihe"] = [P[i] for i in folge[:3]]
        kurz = [{"name": s["name"], "zahl": s["wert"], "dran": s["dran"], "aus": bool(s.get("aus"))} for s in spieler]
        return self._aus([zeile], ende, sieger, ansage, kurz=kurz, spieler=spieler, dran=None if ende else dran, letzter=letzter, **mehr)


class MenschAergereDichNicht(Einzelspiel):
    SPIEL, NAME = "maedn", "Mensch ärgere dich nicht"
    SATZ = "Kegel zusammenzählen. Wer genau auf dem Stand eines anderen landet, wirft ihn zurück auf null. Wer zuerst 30 hat, gewinnt."
    ZIEL = 30

    def stand(self):
        if not self.d:
            return None
        (liste,), offen = self._lies()
        n = len(self.d["spieler"][0])
        st, p, sieger, letzter, text, raus, von, kurz = [0] * n, 0, None, None, "", [], None, ""
        for e in liste:
            if sieger is not None:
                break
            k, wer, text, raus, von, kurz = self._kegel(e), self.d["spieler"][0][p], "", [], None, ""
            st[p] += k
            if st[p] >= self.ZIEL:
                sieger, text, kurz = [p], f"{wer} hat {st[p]} und gewinnt", f"{st[p]} erreicht"
            elif k:
                raus = [i for i in range(n) if i != p and st[i] == st[p]]
                for i in raus:
                    st[i] = 0
                if raus:
                    von, opfer = p, " und ".join(self.d["spieler"][0][i] for i in raus)
                    text = f"{wer} landet genau auf {st[p]}. {opfer} {'muss' if len(raus) == 1 else 'müssen'} zurück auf 0."
                    kurz = f"Genau {st[p]}: rausgeworfen"
            letzter = self._letzter(e, wer, kurz or (f"Stand {st[p]}" if k else "Daneben"))
            p = (p + 1) % n
        spieler = [{"wert": st[i], "fehlt": max(0, self.ZIEL - st[i]), "raus": i in raus} for i in range(n)]
        return self._einzel(spieler, liste, offen, sieger is not None, sieger, p, letzter, text, ziel=self.ZIEL, von=von)


class Totenkiste(Einzelspiel):
    SPIEL, NAME = "totenkiste", "Totenkiste"
    SATZ = "Wer weniger wirft als der Spieler vor ihm, bekommt einen Strich am Sarg. Mit dem sechsten Strich scheidet man aus."
    STRICHE = 6
    SPIELER = (3, 8)

    def stand(self):
        if not self.d:
            return None
        (liste,), offen = self._lies()
        P = self.d["spieler"][0]
        n = len(P)
        strich, p, vor, vorwer, letzter, text, sieger, kurz = [0] * n, 0, None, None, None, "", None, ""
        for e in liste:
            if sieger is not None:
                break
            text = kurz = ""
            if isinstance(e["k"], int):
                if vor is not None and e["k"] < vor:
                    strich[p] += 1
                    kurz, text = f"{e['k']} ist weniger als {vor}: Strich", f"{e['k']} ist weniger als {vor}: Strich für {P[p]}"
                    if strich[p] >= self.STRICHE:
                        kurz, text = f"Strich {self.STRICHE}: ausgeschieden", f"Strich {self.STRICHE} für {P[p]}: ausgeschieden"
                elif vor is not None:
                    kurz = text = f"{e['k']} reicht"
                vor, vorwer = e["k"], P[p]
            letzter = self._letzter(e, P[p], kurz)
            drin = [i for i in range(n) if strich[i] < self.STRICHE]
            if len(drin) == 1:
                sieger, text = drin, f"{P[drin[0]]} bleibt übrig und gewinnt"
                break
            p = next(i % n for i in range(p + 1, p + n + 1) if strich[i % n] < self.STRICHE)
        spieler = [{"wert": strich[i], "aus": strich[i] >= self.STRICHE} for i in range(n)]
        return self._einzel(spieler, liste, offen, sieger is not None, sieger, p, letzter, text, striche=self.STRICHE, vor=vor, vorwer=vorwer)


class BergUndTal(Einzelspiel):
    SPIEL, NAME = "bergtal", "Berg- und Talfahrt"
    SATZ = "Acht Runden. In den Bergrunden zählt jeder Kegel plus, in den Talrunden minus. Ein Fehlwurf kostet im Tal neun."
    RUNDEN, FEHLWURF_TAL = 8, 9

    def stand(self):
        if not self.d:
            return None
        (liste,), offen = self._lies()
        P = self.d["spieler"][0]
        n = len(P)
        punkte, letzter = [[None] * self.RUNDEN for _ in range(n)], None
        liste_ = liste[:self.RUNDEN * n]
        for i, e in enumerate(liste_):
            r, p = divmod(i, n)
            k, tal = self._kegel(e), r % 2 == 1
            wert = 0 if not isinstance(e["k"], int) else -(k or self.FEHLWURF_TAL) if tal else k
            punkte[p][r] = wert
            letzter = self._letzter(e, P[p], ("Fehlwurf im Tal kostet 9" if tal and not k else f"{wert} im Tal" if tal else f"{k} am Berg").replace("-", "−"))
        ende = len(liste_) == self.RUNDEN * n
        runde, p = divmod(len(liste_), n)
        summe = [sum(x for x in z if x is not None) for z in punkte]
        sieger = _beste(summe) if ende else None
        text = (" und ".join(P[i] for i in sieger) + (" gewinnt" if len(sieger) == 1 else " gewinnen") + f" mit {summe[sieger[0]]}") if ende else ""
        spieler = [{"wert": summe[i], "runden": punkte[i], "vorn": not ende and len(liste_) >= n and i in _beste(summe)} for i in range(n)]
        return self._einzel(spieler, liste, offen, ende, sieger, p % n, letzter, text, runde=min(runde, self.RUNDEN - 1), runden=self.RUNDEN,
                            tal=min(runde, self.RUNDEN - 1) % 2 == 1)


class Bingo(Einzelspiel):
    SPIEL, NAME = "bingo", "Bingo"
    SATZ = "Jeder bekommt ein Feld mit den Zahlen 1 bis 9. Geworfene Zahlen werden abgehakt. Die erste volle Reihe gewinnt."
    SPIELER = (2, 6)

    def _neu(self):
        z = random.Random()
        self.d["karten"] = [z.sample(range(1, 10), 9) for _ in self.d["spieler"][0]]

    def stand(self):
        if not self.d:
            return None
        (liste,), offen = self._lies()
        P, karten = self.d["spieler"][0], self.d["karten"]
        n = len(P)
        hat, p, sieger, letzter, text, reihe = [set() for _ in range(n)], 0, None, None, "", None
        for e in liste:
            if sieger is not None:
                break
            k, text = self._kegel(e), ""
            if k:
                text = f"Die {k} ist schon abgehakt" if k in hat[p] else f"Die {k} ist abgehakt"
                hat[p].add(k)
                reihe = next((r for r in REIHEN if all(karten[p][i] in hat[p] for i in r)), None)
                if reihe:
                    sieger, text = [p], "Bingo"
            elif isinstance(e["k"], int):
                text = "Daneben"
            letzter = self._letzter(e, P[p], text)
            text = f"Bingo für {P[p]}" if sieger else ""
            p = (p + 1) % n

        def fehlt(i):   # welche Zahl allein noch fuer eine Reihe fehlt
            for r in REIHEN:
                offen_ = [karten[i][j] for j in r if karten[i][j] not in hat[i]]
                if len(offen_) == 1:
                    return offen_[0]
            return None
        spieler = [{"wert": len(hat[i]), "karte": karten[i], "hat": sorted(hat[i]), "fehlt": None if sieger else fehlt(i),
                    "reihe": list(reihe) if sieger == [i] else None} for i in range(n)]
        return self._einzel(spieler, liste, offen, sieger is not None, sieger, p, letzter, text)


class Fuchsjagd(Regelspiel):
    """Team 1 ist der Fuchs, Team 2 sind die Jaeger."""
    SPIEL, NAME = "fuchsjagd", "Fuchsjagd"
    SATZ = "Der Fuchs wirft zweimal vor. Danach wechseln sich Fuchs und Jäger ab. Bei 100 ist der Fuchs im Bau, holen die Jäger ihn vorher ein, gewinnen sie."
    ZIEL, VORSPRUNG = 100, 2
    SEITEN = ("Der Fuchs", "Die Jäger")

    def _muster(self, i):
        return 0 if i < self.VORSPRUNG else (i - self.VORSPRUNG) % 2

    def stand(self):
        if not self.d:
            return None
        listen, offen = self._lies()
        F, J = listen
        summe, zug, letzter, sieger, text, i = [0, 0], [0, 0], [None, None], None, "", 0
        while sieger is None:   # Reihenfolge der Regel, auch wenn die Bahnen verschieden schnell sind
            t = self._muster(i)
            if zug[t] >= len(listen[t]):
                break
            e = listen[t][zug[t]]
            summe[t] += self._kegel(e)
            letzter[t] = self._letzter(e, self._name(t, zug[t]))
            zug[t] += 1
            i += 1
            if t == 0 and summe[0] >= self.ZIEL:
                sieger, text = [0], "Der Fuchs ist im Bau und gewinnt"
            elif t == 1 and summe[1] >= summe[0]:
                sieger, text = [1], "Die Jäger haben den Fuchs eingeholt"
        ende, dran = sieger is not None, self._muster(i)
        teams = [self._zeile(t, zug[t], listen[t], offen[t], ende, t == dran, letzter[t], name=self.SEITEN[t], zahl=summe[t], summe=summe[t]) for t in (0, 1)]
        for t in (0, 1):   # Wuerfe, die zu frueh kamen, zaehlen erst, wenn die andere Seite nachgezogen hat
            teams[t]["wartet"] = len(listen[t]) - zug[t]
        return self._aus(teams, ende, sieger, text, ziel=self.ZIEL, vorsprung=summe[0] - summe[1])


class EinundzwanzigAb(Regelspiel):
    SPIEL, NAME = "21ab", "21 ab"
    SATZ = "Beide Teams starten bei 21. Wer in der Runde mehr wirft, zieht den Unterschied bei sich ab. Wer zuerst bei null ist, gewinnt."
    START = 21

    def stand(self):
        if not self.d:
            return None
        listen, offen = self._lies()
        st, sieger, runde, text, ab = [self.START, self.START], None, 0, "", [0, 0]
        while sieger is None and runde < min(len(listen[0]), len(listen[1])):
            a, b = listen[0][runde], listen[1][runde]
            if a["k"] is None or b["k"] is None:   # erst nachtragen, sonst wird falsch abgezogen
                break
            ka, kb = self._kegel(a), self._kegel(b)
            ab = [max(0, ka - kb), max(0, kb - ka)]
            for t in (0, 1):
                st[t] = max(0, st[t] - ab[t])
            g = 0 if ka > kb else 1
            text = f"{ka} gegen {kb}: " + ("Gleichstand, keiner zieht ab" if ka == kb else f"{TEAMNAMEN[g].split()[1]} zieht {ab[g]} ab")
            runde += 1
            if 0 in st:
                sieger = [st.index(0)]
        ende, dran = sieger is not None, self._wer_dran(listen, offen)
        teams = []
        for t in (0, 1):
            e = listen[t][-1] if listen[t] else None
            teams.append(self._zeile(t, len(listen[t]), listen[t], offen[t], ende, dran[t], e and self._letzter(e, self._name(t, len(listen[t]) - 1)),
                                     zahl=st[t], ab=ab[t] if runde and len(listen[t]) == runde else 0))
        return self._aus(teams, ende, sieger, text, start=self.START, runde=runde + (0 if ende else 1))


class Sechstagerennen(Regelspiel):
    SPIEL, NAME = "sechstage", "Sechstagerennen"
    SATZ = "Sechs Runden heißen Tage. An jedem Tag wirft jeder zweimal. Das beste Team des Tages bekommt 2 Punkte dazu. Die höchste Summe gewinnt."
    TEAMS, TAGE, AM_STUECK, EXTRA = (2, 4), 6, 2, 2

    def stand(self):
        if not self.d:
            return None
        listen, offen = self._lies()
        n = len(listen)
        je = self.AM_STUECK * max(1, max(len(s) for s in self.d["spieler"]))   # Wuerfe je Team und Tag, fuer alle gleich viele
        fertig = min(self.TAGE, min(len(x) for x in listen) // je)           # so viele Tage sind ganz gespielt
        tage = [[sum(self._kegel(e) for e in x[d * je:(d + 1) * je]) if len(x) > d * je else None for d in range(self.TAGE)] for x in listen]
        tagsieg = [_beste([tage[t][d] for t in range(n)]) for d in range(fertig)]
        summe = [sum(v or 0 for v in tage[t]) + self.EXTRA * sum(t in s for s in tagsieg) for t in range(n)]
        ende = fertig == self.TAGE
        sieger = _beste(summe) if ende else None
        dran = [len(x) < (fertig + 1) * je and d for x, d in zip(listen, self._wer_dran(listen, offen))]
        teams = []
        for t in range(n):
            x = listen[t][:self.TAGE * je]
            e = x[-1] if x else None
            teams.append(self._zeile(t, len(x) // self.AM_STUECK, x, offen[t], ende, dran[t],
                                     e and self._letzter(e, self._name(t, (len(x) - 1) // self.AM_STUECK)), tage=tage[t], zahl=summe[t], summe=summe[t],
                                     tagsieg=[d for d in range(fertig) if t in tagsieg[d]], wartet=len(x) >= (fertig + 1) * je and not ende))
        text = ""
        if ende:
            text = " und ".join(TEAMNAMEN[t] for t in sieger) + (" gewinnt" if len(sieger) == 1 else " gewinnen")
        elif fertig:
            text = f"Tag {fertig} geht an " + " und ".join(TEAMNAMEN[t] for t in tagsieg[-1])
        return self._aus(teams, ende, sieger, text, tag=min(fertig, self.TAGE - 1), tage=self.TAGE, je=je, extra=self.EXTRA)


class VierZiffern(Regelspiel):
    SPIEL, NAME = "vierziffern", "Vier Ziffern"
    SATZ = "Jede geworfene Zahl wird gesammelt. Hat der Gegner sie schon, nimmt man sie ihm weg. Wer zuerst vier verschiedene Zahlen mit einer 7 hat, gewinnt."
    ANZAHL, PFLICHT = 4, 7

    def stand(self):
        if not self.d:
            return None
        listen, offen = self._lies()
        hat, zug, letzter, sieger, i, neu, weg = [set(), set()], [0, 0], [None, None], None, 0, [None, None], [None, None]
        while sieger is None:
            t = i % 2
            if zug[t] >= len(listen[t]):
                break
            e, wer = listen[t][zug[t]], self._name(t, zug[t])
            k, text = self._kegel(e), ""
            neu, weg = [None, None], [None, None]
            if k:
                if k in hat[t]:
                    text = f"Die {k} hat {TEAMNAMEN[t].split()[1]} schon"
                else:
                    if k in hat[1 - t]:
                        hat[1 - t].discard(k)
                        weg[1 - t], text = k, f"{TEAMNAMEN[t].split()[1]} klaut {TEAMNAMEN[1 - t].split()[1]} die {k}"
                    else:
                        text = f"Die {k} ist neu"
                    hat[t].add(k)
                    neu[t] = k
            elif isinstance(e["k"], int):
                text = "Daneben"
            if len(hat[t]) >= self.ANZAHL and self.PFLICHT in hat[t]:
                sieger = [t]
            elif len(hat[t]) >= self.ANZAHL and k:
                text += f". Es fehlt nur die {self.PFLICHT}."
            letzter[t] = self._letzter(e, wer, text)
            zug[t] += 1
            i += 1
        ende = sieger is not None
        dran = self._wer_dran(listen, offen) if self._eine() else [t == i % 2 for t in (0, 1)]
        teams = [self._zeile(t, zug[t], listen[t], offen[t], ende, dran[t], letzter[t], zahl=len(hat[t]), hat=sorted(hat[t]), neu=neu[t], weg=weg[t],
                             wartet=len(listen[t]) - zug[t]) for t in (0, 1)]
        zuletzt = letzter[(i - 1) % 2] if i else None
        return self._aus(teams, ende, sieger, zuletzt["text"] if zuletzt else "", anzahl=self.ANZAHL, pflicht=self.PFLICHT)


class Knast(Einzelspiel):
    """Braucht das Abraeumen: Wurf 2 und 3 gehen auf die stehen gebliebenen Kegel."""
    SPIEL, NAME, BAHN, FERTIG = "knast", "Knast", "Abräumen", False
    SATZ = "Jeder sitzt 61 Tage ab. Drei Würfe je Runde, jeder Kegel ist ein Tag weniger. Unter 10 Tagen gibt es nur noch einen Wurf, und der muss genau passen."
    TAGE, SCHLUSS, AM_STUECK, SPIELER = 61, 10, 3, (2, 6)

    def _muster(self, i):
        return 0

    def stand(self):
        if not self.d:
            return None
        (liste,), offen = self._lies()
        P = self.d["spieler"][0]
        n = len(P)
        tage, p, imzug, zug, sieger, letzter, text, ansage = [self.TAGE] * n, 0, 0, [], None, None, "", ""
        for e in liste:
            if sieger is not None:
                break
            k, text, weiter = self._kegel(e), "", e["k"] == "weiter"
            if imzug == 0:
                zug = []
            if tage[p] < self.SCHLUSS:   # nur ein Wurf, und der muss genau passen
                if k == tage[p] and isinstance(e["k"], int):
                    tage[p], sieger, text, ansage = 0, [p], "Frei", f"{P[p]} ist frei und gewinnt"
                elif not weiter:
                    text = f"Nur genau {tage[p]} zählt"
                weiter = True
            else:
                tage[p] -= k
                imzug += 1
                text = f"{k} Tage weniger" if k != 1 else "Ein Tag weniger"
                weiter = weiter or imzug == self.AM_STUECK or tage[p] < self.SCHLUSS
            zug.append(e["k"] if isinstance(e["k"], int) else None)
            letzter = self._letzter(e, P[p], text)
            if weiter and sieger is None:
                p, imzug = (p + 1) % n, 0
        spieler = [{"wert": tage[i], "genau": 0 < tage[i] < self.SCHLUSS} for i in range(n)]
        return self._einzel(spieler, liste, offen, sieger is not None, sieger, p, letzter, ansage, tage=self.TAGE, zug=zug if imzug else [], imzug=imzug)


class HausnummerAbraeumen(Einzelspiel):
    """Braucht das Abraeumen: alle drei Wuerfe gehen auf dasselbe Bild."""
    SPIEL, NAME, BAHN, FERTIG = "hausnummer", "Hausnummer abräumen", "Abräumen", False
    SATZ = "Drei Würfe auf dasselbe Bild ergeben eine dreistellige Zahl: erster Wurf Hunderter, zweiter Zehner, dritter Einer. Die höchste gewinnt."
    AM_STUECK = 3

    def _muster(self, i):
        return 0

    def stand(self):
        if not self.d:
            return None
        (liste,), offen = self._lies()
        P = self.d["spieler"][0]
        n = len(P)
        ziffern, p, letzter = [[] for _ in range(n)], 0, None
        for e in liste:
            if p >= n:
                break
            if e["k"] == "weiter":
                ziffern[p] += [0] * (self.AM_STUECK - len(ziffern[p]))
            else:
                ziffern[p].append(self._kegel(e))
            letzter = self._letzter(e, P[p])
            if len(ziffern[p]) == self.AM_STUECK:
                p += 1
        zahl = [int("".join(map(str, z)).ljust(self.AM_STUECK, "0")) if z else 0 for z in ziffern]
        ende = p >= n
        sieger = _beste(zahl) if ende else None
        text = (" und ".join(P[i] for i in sieger) + f" {'gewinnt' if len(sieger) == 1 else 'gewinnen'} mit {zahl[sieger[0]]}") if ende else ""
        spieler = [{"wert": zahl[i] if len(ziffern[i]) == self.AM_STUECK else None, "ziffern": ziffern[i]} for i in range(n)]
        return self._einzel(spieler, liste, offen, ende, sieger, min(p, n - 1), letzter, text)


ALLE = (MenschAergereDichNicht, Fuchsjagd, Totenkiste, BergUndTal, Bingo, EinundzwanzigAb, Sechstagerennen, VierZiffern, Knast, HausnummerAbraeumen)
kegelspiel.SPIELE.update({k.SPIEL: k for k in ALLE if k.FERTIG})


def liste(auch_unfertige=False):
    """Fuer die Spielauswahl (Handyseite, Bedienseite): was es gibt und was man dafuer braucht."""
    return [{"spiel": k.SPIEL, "name": k.NAME, "satz": k.SATZ, "teams": list(k.TEAMS), "einzeln": k.EINZELN,
             "spieler": list(k.SPIELER) if k.EINZELN else None, "bahn": k.BAHN, "fertig": k.FERTIG}
            for k in ALLE if k.FERTIG or auch_unfertige]
