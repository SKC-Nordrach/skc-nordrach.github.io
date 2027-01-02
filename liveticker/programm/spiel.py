"""Spielstand: Aufstellung, Ergebnisse je Satz, Bahnwechsel und Wertung."""
import copy
from difflib import SequenceMatcher

# Bahnwechsel bei 120 Wurf auf vier Bahnen (DKBC-Sportordnung Teil B, 2.4 e).
# Je Satz: wer steht auf Bahn 1 bis 4 (Mannschaft, erster oder zweiter Starter des Durchgangs)
PLAN = [
    [("heim", 0), ("gast", 0), ("heim", 1), ("gast", 1)],
    [("gast", 0), ("heim", 0), ("gast", 1), ("heim", 1)],
    [("gast", 1), ("heim", 1), ("gast", 0), ("heim", 0)],
    [("heim", 1), ("gast", 1), ("heim", 0), ("gast", 0)],
]
TEAMS = ("heim", "gast")


def neues_spiel():
    return {
        "name": {"heim": "SKC Nordrach", "gast": "Gast"},
        "spieler": {t: [""] * 6 for t in TEAMS},
        "erg": {t: [[None] * 4 for _ in range(6)] for t in TEAMS},
        "durchgang": 0,
        "laeuft": False,
        "probe": False,
        "bahn": [{"satz": 0, "gesehen": 0} for _ in range(4)],
        "tausch": {},
    }


WECHSEL = 2   # Auswechslungen je Mannschaft und Spiel, 6er und 4er: SKVS-Durchfuehrungsbestimmungen 2026/27, 3.3.2 und 3.5


class Spiel:
    def __init__(self, daten=None):
        self.d = neues_spiel()
        if daten:
            self.d.update(copy.deepcopy(daten))

    # --- wer steht wo ---
    def belegung(self, bahn, satz=None):
        """(mannschaft, spielerindex, satz) auf dieser Bahn oder None, wenn alle vier Saetze fertig sind."""
        satz = self.d["bahn"][bahn]["satz"] if satz is None else satz
        if satz > 3:
            return None
        dg = self.d["durchgang"]
        eigen = self.d["tausch"].get(f"{dg}-{satz}")
        t, i = eigen[bahn] if eigen else PLAN[satz][bahn]
        return t, dg * 2 + i, satz

    def setze_belegung(self, bahn, team, starter):
        """Setzt einen Spieler auf eine Bahn; wer dort stand, bekommt dessen bisherige Bahn."""
        satz = self.d["bahn"][bahn]["satz"]
        if satz > 3:
            return
        k = f"{self.d['durchgang']}-{satz}"
        b = [list(x) for x in self.d["tausch"].get(k, PLAN[satz])]
        ziel = [team, starter]
        b[b.index(ziel)], b[bahn] = b[bahn], ziel
        self.d["tausch"][k] = b

    def vorher(self, bahn, satz=None):
        """Kegel des Spielers aus den fertigen Saetzen; None, wenn einer davon fehlt."""
        b = self.belegung(bahn, satz)
        if not b:
            return None
        t, i, satz = b
        fertig = self.d["erg"][t][i][:satz]
        if any(e is None for e in fertig):
            return None
        return sum(e["k"] for e in fertig)

    def aus_app(self, i):
        """Der Name dieses eigenen Spielers kommt aus der Vereins-App, am PC steht keiner."""
        n = self.d.get("namen_app", {}).get(str(i))
        return bool(n) and self.d["spieler"]["heim"][i] == n

    def uebernimm(self, namen):
        """Namen aus der App {"0": "Nachname, Vorname"}: nur fuer leere Plaetze und solche, die schon von dort sind."""
        app, heim, neu = self.d.setdefault("namen_app", {}), self.d["spieler"]["heim"], False
        for i in range(6):
            if heim[i].strip() and not self.aus_app(i):
                app.pop(str(i), None)
                continue
            n = str(namen.get(str(i)) or "").strip()[:40]
            neu |= n != heim[i]
            heim[i] = n
            app.pop(str(i), None)
            if n:
                app[str(i)] = n
        return neu

    def von_hand(self, team, i):
        """Hier steht ein Name, der am PC eingetragen wurde."""
        return bool(self.d["spieler"][team][i].strip()) and not (team == "heim" and self.aus_app(i))

    # --- Auswechslung ---
    def pruefe_wechsel(self, schluessel, bekannt):
        """Steht auf einem Platz, auf dem schon gespielt wurde, eine andere Person als beim ersten Wurf, ist das eine Auswechslung.
        Die Gesamtzahl gehoert dann keinem von beiden. Ein Wechsel vor dem ersten Wurf zaehlt nicht (wie in der App).
        bekannt: Schluessel der Spieler aus der App; zwei von ihnen sind nie nur verschieden geschriebene Namen."""
        wer, wechsel = self.d.setdefault("wer", {}), self.d.setdefault("wechsel", {})
        jetzt = {(t, i): schluessel(self.d["spieler"][t][i]) for t in TEAMS for i in range(6)}
        fest = dict(wer)
        for (t, i), name in jetzt.items():
            k, erg = f"{t}-{i}", self.d["erg"][t][i]
            gespielt = [s for s in range(4) if erg[s]]
            if not gespielt:
                wer.pop(k, None)
                wechsel.pop(k, None)
                continue
            if not name:
                continue
            alt = wer.setdefault(k, name)
            if "/" in name:
                wechsel.setdefault(k, gespielt[-1])
            elif name == alt:
                wechsel.pop(k, None)          # zurueckgeaendert
            elif k in wechsel:
                continue
            elif (all(erg) and all(e["w"] >= 30 for e in erg)                               # nach 120 Wurf wechselt niemand mehr
                  or name in [n for j, n in fest.items() if j != k and j.startswith(t)]     # nur die Reihenfolge berichtigt
                  or not {name, alt} <= bekannt and SequenceMatcher(None, name, alt).ratio() >= .85):
                wer[k] = name
            else:
                wechsel[k] = gespielt[-1]

    def kein_wechsel(self, team, i, schluessel):
        """Von Hand: Der Name war nur falsch, es hat die ganze Zeit dieselbe Person gespielt."""
        self.d.setdefault("wer", {})[f"{team}-{i}"] = schluessel(self.d["spieler"][team][i])
        self.d.setdefault("wechsel", {}).pop(f"{team}-{i}", None)

    def wechsle_aus(self, team, i, wurf, rein):
        """Auswechslung waehrend des Spiels. Die Wuerfe bleiben auf dem Platz, ab jetzt steht dort der neue Name."""
        raus, liste = self.d["spieler"][team][i].strip(), self.d.setdefault("ersatz", [])
        hier = [e for e in liste if (e["team"], e["spieler"]) == (team, i)]
        geworfen = sum(e["w"] for e in self.d["erg"][team][i] if e)
        if not raus or not rein:
            raise ValueError("Bitte auswählen, wer geht und wer kommt.")
        if not geworfen and wurf != 1:   # ab Wurf 1 kam in einem echten Spielbericht vor
            raise ValueError(f"{raus} hat noch nicht geworfen. Bitte den Namen in der Aufstellung ändern oder ab Wurf 1 eintragen.")
        if rein in self.d["spieler"][team]:
            raise ValueError(f"{rein} steht schon in der Aufstellung.")
        if not 1 <= wurf <= min(120, geworfen + 1):
            raise ValueError(f"Ab Wurf: eine Zahl von 1 bis {min(120, geworfen + 1)}.")
        if sum(e["team"] == team for e in liste) >= WECHSEL:
            raise ValueError(f"{self.d['name'][team]} hat schon {WECHSEL} Auswechslungen, mehr erlaubt der Verband nicht.")
        if hier and wurf <= hier[-1]["wurf"]:
            raise ValueError(f"Die zweite Auswechslung muss nach Wurf {hier[-1]['wurf']} sein.")
        liste.append({"team": team, "spieler": i, "wurf": wurf, "raus": raus, "rein": rein})
        self.d["spieler"][team][i] = rein

    def wechsel_zurueck(self, nr):
        e = self.d["ersatz"][nr]
        if any((x["team"], x["spieler"]) == (e["team"], e["spieler"]) for x in self.d["ersatz"][nr + 1:]):
            raise ValueError("Bitte zuerst die spätere Auswechslung auf diesem Platz zurücknehmen.")
        del self.d["ersatz"][nr]
        self.d["spieler"][e["team"]][e["spieler"]] = e["raus"]

    def ordne_ersatz(self, neu):
        """Nach einer geaenderten Aufstellung: Eine Auswechslung geht mit dem Namen auf den neuen Platz."""
        aus = []
        for t in TEAMS:
            for i in range(6):
                hier = [e for e in self.d.get("ersatz", []) if (e["team"], e["spieler"]) == (t, i)]
                if not hier:
                    continue
                rein = hier[-1]["rein"]
                j = neu[t].index(rein) if rein in neu[t] else i
                if rein not in neu[t]:
                    if not neu[t][i] or neu[t][i] == hier[0]["raus"]:   # doch keine Auswechslung
                        continue
                    hier[-1]["rein"] = neu[t][i]                         # Schreibweise berichtigt
                aus += [{**e, "spieler": j} for e in hier]
        self.d["ersatz"] = aus

    # --- Eingaben vom Leser ---
    def melde(self, bahn, wurf, kegel, fehl):
        b = self.belegung(bahn)
        if not b or not self.d["laeuft"]:
            return
        t, i, satz = b
        alt = self.d["erg"][t][i][satz]
        if alt and alt.get("hand"):
            return
        if alt and wurf > alt["w"]:
            self.d["bahn"][bahn]["gesehen"] += 1
        # Jeder Satz: 15 Wurf Volle, 15 Abraeumen. Der Stand bei Wurf 15 ist also das Ergebnis in die Vollen.
        volle = kegel if wurf <= 15 else alt.get("v") if alt and alt["w"] >= 15 else None
        self.d["erg"][t][i][satz] = {"w": wurf, "k": kegel, "f": fehl, "v": volle}

    def berichtige(self, bahn, d):
        """Die Gesamtzahl zeigt: Der vorige Satz des Spielers endete mit d Kegeln mehr als gelesen."""
        b = self.belegung(bahn)
        e = self.d["erg"][b[0]][b[1]][b[2] - 1] if b and b[2] else None
        if e and not e.get("hand") and 0 <= e["k"] + d <= 270:
            e["k"] += d
            e["berichtigt"] = True

    def naechster_satz(self, bahn):
        """Tafel hat neu begonnen. Nur weiterschalten, wenn der Satz wirklich gespielt wurde."""
        z = self.d["bahn"][bahn]
        if z["satz"] > 3 or not self.d["laeuft"]:
            return False
        b = self.belegung(bahn)
        e = self.d["erg"][b[0]][b[1]][b[2]]
        # nach einer Umstellung von Hand sind vielleicht nur noch wenige Wuerfe zu sehen
        if z["gesehen"] < 3 and not (e and e["w"] >= 10):
            return False
        z["satz"] += 1
        z["gesehen"] = 0
        return True

    def setze_satz(self, bahn, satz):
        self.d["bahn"][bahn] = {"satz": satz, "gesehen": 0}

    def starte(self, durchgang):
        self.d["durchgang"] = durchgang
        self.d["bahn"] = [{"satz": 0, "gesehen": 0} for _ in range(4)]
        self.d["laeuft"], self.d["probe"], self.d["ruht"] = True, False, False

    # --- Ablauf ohne Knopfdruck ---
    def letzter_durchgang(self):
        """2, oder 1 bei 4er-Mannschaften.

        Steht in Zeile 5 oder 6 ein Name, sind es sechs. Sonst gilt die Groesse aus dem gewaehlten Spiel ("groesse": 4 oder 6,
        Mannschaft 3 spielt zu viert). Ist die nicht bekannt: Aufstellung am PC eingetragen und Zeilen 5 und 6 leer."""
        d = self.d
        if any(d["spieler"][t][i].strip() for t in TEAMS for i in (4, 5)):
            return 2
        if d.get("groesse") in (4, 6):
            return 1 if d["groesse"] == 4 else 2
        return 1 if any(self.von_hand(t, i) for t in TEAMS for i in range(6)) else 2

    def durchgang_gespielt(self):
        """Mindestens zwei Bahnen waren im vierten Satz."""
        return sum(b["satz"] >= 3 for b in self.d["bahn"]) >= 2

    def fertige(self):
        """Nummern der gespielten Durchgaenge."""
        d = self.d
        jetzt = not d["laeuft"] and not d["probe"] and self.durchgang_gespielt()
        return [g for g in range(d["durchgang"] + jetzt)
                if any(d["erg"][t][i][s] for t in TEAMS for i in (g * 2, g * 2 + 1) for s in range(4))]

    def ende(self):
        d = self.d
        return (not d["laeuft"] and not d["probe"] and d["durchgang"] >= self.letzter_durchgang()
                and self.durchgang_gespielt())

    def probewuerfe(self):
        """Die Tafeln zeigen Probewuerfe. Liefert True, wenn damit ein Durchgang beginnt."""
        d = self.d
        if d["probe"]:
            return False
        if self.durchgang_gespielt():
            d["laeuft"] = False
            if d["durchgang"] >= self.letzter_durchgang():
                return False                       # nach dem Spiel wird nur noch trainiert
            d["durchgang"] += 1
        elif any(b["satz"] for b in d["bahn"]):
            return False                           # Unterbrechung mitten im Durchgang
        # Was in diesem Durchgang schon steht, stammt vom Einwerfen
        for t in TEAMS:
            for i in (0, 1):
                d["erg"][t][d["durchgang"] * 2 + i] = [None] * 4
        weg = tuple(f"{t}-{d['durchgang'] * 2 + i}-" for t in TEAMS for i in (0, 1))
        if d["durchgang"] == 0:
            weg += ("gutholz",)                    # das Spiel beginnt erst jetzt
        d["gezeigt"] = [m for m in d.get("gezeigt", []) if not m.startswith(weg)]   # auch die besonderen Momente davon
        d["bahn"] = [{"satz": 0, "gesehen": 0} for _ in range(4)]
        d["laeuft"], d["probe"], d["ruht"] = False, True, False
        return True

    def korrigiere(self, team, i, satz, k, f=None):
        if k is None:
            self.d["erg"][team][i][satz] = None
            return
        alt = self.d["erg"][team][i][satz] or {}
        self.d["erg"][team][i][satz] = {"w": 30, "k": k, "f": alt.get("f", 0) if f is None else f,
                                         "v": alt.get("v") if alt.get("w", 0) >= 15 else None, "hand": True}

    # --- Wertung ---
    def _aktiv(self):
        """Zellen, die gerade live sind."""
        r = {}
        if self.d["laeuft"]:
            for bahn in range(4):
                b = self.belegung(bahn)
                if b:
                    r[b] = bahn
        return r

    def auswertung(self):
        d, aktiv = self.d, self._aktiv()
        gespielt = {}
        for t in TEAMS:
            for i in range(6):
                for s in range(4):
                    e = d["erg"][t][i][s]
                    gespielt[t, i, s] = e["k"] if e and (t, i, s) not in aktiv else None
        aus = {}
        mp_summe = {"heim": 0.0, "gast": 0.0}
        for t in TEAMS:
            g = "gast" if t == "heim" else "heim"
            zeilen = []
            for i in range(6):
                saetze, sp, fertig, geg = [], 0.0, 0, 0
                for s in range(4):
                    e, a, b = d["erg"][t][i][s], gespielt[t, i, s], gespielt[g, i, s]
                    art = "live" if (t, i, s) in aktiv else ""
                    if a is not None and b is not None:
                        fertig += 1
                        art = "sieg" if a > b else "nieder" if a < b else "gleich"
                        sp += 1 if a > b else .5 if a == b else 0
                        geg += 1 if b > a else .5 if a == b else 0
                    saetze.append({"k": e["k"] if e else None, "v": e.get("v") if e else None, "w": e["w"] if e else 0, "art": art, "hand": bool(e and e.get("hand"))})
                es = [e for e in d["erg"][t][i] if e]
                zeilen.append({"name": d["spieler"][t][i], "app": t == "heim" and self.aus_app(i), "wechsel": d.get("wechsel", {}).get(f"{t}-{i}"), "saetze": saetze, "sp": sp, "sp_gegner": geg,
                               "fertig": fertig, "w": sum(e["w"] for e in es), "k": sum(e["k"] for e in es),
                               "f": sum(e["f"] for e in es), "begonnen": bool(es),
                               "dran": (d["laeuft"] or d["probe"]) and i // 2 == d["durchgang"]})
            aus[t] = {"name": d["name"][t], "zeilen": zeilen, "k": sum(z["k"] for z in zeilen),
                      "f": sum(z["f"] for z in zeilen), "sp": sum(z["sp"] for z in zeilen),
                      "w": sum(z["w"] for z in zeilen)}
            volle = [e.get("v") for r in d["erg"][t] for e in r if e]
            aus[t]["volle"] = None if None in volle else sum(volle)  # None: Wurf 15 wurde irgendwo nicht gesehen
        for i in range(6):
            h, g = aus["heim"]["zeilen"][i], aus["gast"]["zeilen"][i]
            # Mannschaftspunkt nach Satzpunkten, bei Gleichstand nach Kegeln der fertigen Saetze
            kh, kg = (sum(gespielt[t, i, s] for s in range(4)
                          if gespielt["heim", i, s] is not None and gespielt["gast", i, s] is not None) for t in TEAMS)
            if not h["fertig"]:
                h["mp"] = g["mp"] = None
                continue
            v = (h["sp"], kh), (g["sp"], kg)
            h["mp"], g["mp"] = (1, 0) if v[0] > v[1] else (0, 1) if v[0] < v[1] else (.5, .5)
            mp_summe["heim"] += h["mp"]
            mp_summe["gast"] += g["mp"]
        a, b = aus["heim"]["k"], aus["gast"]["k"]
        irgend = any(z["fertig"] for z in aus["heim"]["zeilen"])
        for t, x, y in (("heim", a, b), ("gast", b, a)):
            aus[t]["zusatz"] = (2 if x > y else 1 if x == y else 0) if irgend else None
            aus[t]["punkte"] = mp_summe[t] + (aus[t]["zusatz"] or 0) if irgend else None
            aus[t]["diff"] = x - y
        return aus


def mit_startern(d):
    """Dasselbe Spiel mit denen in der Aufstellung, die angefangen haben. So will es der Spielbericht."""
    d = copy.deepcopy(d)
    for e in reversed(d.get("ersatz", [])):
        d["spieler"][e["team"]][e["spieler"]] = e["raus"]
    return d
