"""Besondere Momente: was am Fernseher und im Stream kurz gross eingeblendet wird.

Gemeldet wird erst, was einige Sekunden unveraendert dasteht: Die Tafel zaehlt den Wurf gut vier Sekunden vor den Kegeln,
und ein verlesener Wurf soll keine falsche Einblendung ausloesen. Jeder Moment erscheint nur einmal je Spiel.
"""
import re

RUHE = 7.0      # so lange muss ein Ergebnis unveraendert dastehen
RUHE_WURF = 2.0
LUECKE = .8     # Pause zwischen zwei Einblendungen
VERFALL = 90    # wartet eine laenger, passt sie nicht mehr zum Spiel
VERFALL_STATISTIK = 180   # sie kommt als Letzte und passt in die ganze Pause
VERFALL_PAUSE = 600   # Sponsoren und „Wir suchen Mitglieder“ kommen ganz zuletzt; geht es weiter, nehmen sponsoren.py und werbung.py sie weg
DAUER = {"gutholz": 7, "krone": 7, "rekord": 8, "mannschaft": 8, "punkt": 7, "heimsieg": 9, "statistik": 20}
BEGINN = 5      # hat schon jemand mehr Wuerfe, ist der Spielbeginn vorbei
GROSS = ("rekord", "mannschaft")
RANG = ("gutholz", "krone", "heimsieg", "rekord", "mannschaft", "best", "sechshundert", "punkt", "neuner", "satz", "stark", "abraeumen", "volle", "satzende", "stoerung", "statistik", "sponsoren", "pause")
VOLLE, ABRAEUMEN, STARK = 110, 60, 160   # ab so vielen Kegeln in einem Satz (Vorgabe vom 31.12.2026)
SPIELE = 5      # so viele Ligaspiele braucht es, bevor "Neue Bestleistung" etwas heisst (wie in der App)
SAETZE = 8      # dasselbe fuer den besten Satz: zwei Spiele
EIGENE = {"1": 1, "X1": 2, "X2": 3}


def schluessel(name):
    """'Muster, Max' und 'Muster Max' sind dieselbe Person."""
    return " ".join(sorted(re.sub(r"[,\s]+", " ", name or "").strip().lower().split()))


def schoen(name):
    nach, _, vor = name.partition(",")
    return f"{vor.strip()} {nach.strip()}".strip()


def nachname(name, sonst):
    return name.partition(",")[0].strip() or sonst


def tausend(k):
    return f"{k // 1000}.{k % 1000:03}" if k > 999 else str(k)


def serie(wuerfe):
    """So viele Neuner in Folge am Ende des laufenden Satzes; ein nicht gesehener Wurf unterbricht."""
    n = 0
    for k in reversed(wuerfe or ()):
        if k != 9:
            break
        n += 1
    return n


def aus_spielen(spiele, saison):
    """Saetze je eigenem Spieler aus den gespeicherten Heimspielen dieser Saison: {schluessel: [bester, Anzahl]}."""
    r = {}
    for d in spiele:
        if (d.get("wuerfe") or d.get("tag") or "") < saison:
            continue
        for i, (name, saetze) in enumerate(zip(d["spieler"]["heim"], d["erg"]["heim"])):
            ab = d.get("wechsel", {}).get(f"heim-{i}", -1) + 1   # nach einer Auswechslung nur die Saetze des Neuen
            merke_saetze(r, name, [e["k"] for e in saetze[ab:] if e])
    return r


def merke_saetze(r, name, werte):
    if werte and (s := schluessel(name)):
        alt = r.get(s, [0, 0])
        r[s] = [max(alt[0], *werte), alt[1] + len(werte)]


def spielerwerte(z, verein, saetze, ersatz=()):
    """Was die Statistik nach dem Durchgang von einem Spieler zeigt. Was nicht sicher ist, bleibt None.

    z: Zeile aus Spiel.auswertung(), saetze: seine einzelnen Wuerfe, ersatz: Auswechslungen auf diesem Platz."""
    volle = [s["v"] for s in z["saetze"] if s["k"] is not None]
    wuerfe = [w for s in saetze for w in s if w.get("k") is not None]
    kmh = [w["kmh"] for s in saetze for w in s if w.get("kmh")]
    genug = len(kmh) * 2 >= z["w"]   # der schnellste und der langsamste sagen nur etwas, wenn die meisten Wuerfe gemessen sind
    volle = None if None in volle else sum(volle)
    namen = [n.strip() for x in [*(e["raus"] for e in ersatz), z["name"]] for n in x.split("/") if n.strip()]
    name = " / ".join(n.partition(",")[0] for n in namen) if len(namen) > 1 else schoen(z["name"])   # zu zweit nur die Nachnamen, sonst zu lang
    if z.get("wechsel") is not None and len(namen) == 1:
        name += " (eingewechselt)"   # nur der Name wurde geaendert, der erste ist nicht mehr bekannt
    return {"name": name, "verein": verein, "kegel": z["k"], "volle": volle, "abr": None if volle is None else z["k"] - volle,
            # fehlt ein Wurf oder wurde ein Ergebnis berichtigt, stimmt die Zahl der Neuner vielleicht nicht
            "neuner": sum(w["k"] == 9 for w in wuerfe) if len(wuerfe) == z["w"] and sum(w["k"] for w in wuerfe) == z["k"] else None,
            "fehl": z["f"], "kmh": round(sum(kmh) / len(kmh), 1) if kmh else None,
            "max": max(kmh) if kmh and genug else None, "min": min(kmh) if kmh and genug else None}


class Momente:
    def __init__(self):
        self.warten, self.laeuft, self._seit, self._nr, self._erst = [], None, {}, 0, True

    def leere(self):
        self.warten, self.laeuft, self._seit, self._erst = [], None, {}, True

    # --- erkennen ---
    def _steht(self, marke, wert, zeit, ruhe):
        """True, sobald dieser Wert lange genug unveraendert ist."""
        alt = self._seit.get(marke)
        if not alt or alt[0] != wert:
            self._seit[marke] = alt = wert, zeit
        return zeit - alt[1] >= ruhe

    def sieh(self, zeit, tabelle, ende, gezeigt, werte):
        """tabelle: Spiel.auswertung() mit den Wuerfen des laufenden Satzes, gezeigt: Liste der schon gemeldeten Marken im
        Spielstand, werte: {"spieler", "gaeste", "saetze", "mannschaft", "nr", "rekord"} (siehe Ticker._bestwerte)."""
        for team in ("heim", "gast"):
            for i, z in enumerate(tabelle[team]["zeilen"]):
                if not z["begonnen"]:
                    continue
                wer = f"{team}-{i}"
                name = schoen(z["name"]) or f"{'Heim' if team == 'heim' else 'Gast'} {i + 1}"
                self._neuner(zeit, wer, name, z, gezeigt)
                self._saetze(zeit, wer, name, z, gezeigt, werte, team)
                self._gesamt(zeit, wer, name, z, gezeigt, werte, team)
        if ende:
            self._mannschaft(zeit, tabelle, gezeigt, werte)
        self._duelle(zeit, tabelle, gezeigt)
        self._heimsieg(zeit, tabelle, ende, gezeigt)
        self._erst = False

    def _duelle(self, zeit, tabelle, gezeigt):
        """Ende von Satz 1 bis 3: beide Duelle zusammen, sobald alle vier Bahnen fertig sind. Nach Satz 4 steht fest, wer den
        Mannschaftspunkt bekommt, dann gibt es statt des Satzes je Duell eine Einblendung."""
        paare = list(zip(tabelle["heim"]["zeilen"], tabelle["gast"]["zeilen"]))
        for a in range(0, len(paare), 2):
            hier = [(i, p) for i, p in enumerate(paare[a:a + 2], a) if p[0]["begonnen"] or p[1]["begonnen"]]
            if not hier:
                continue
            weiter = any(z["begonnen"] for p in paare[a + 2:] for z in p)   # schon der naechste Durchgang
            for s in range(3):
                marke = f"heim-{a}-e{s}"
                saetze = [z["saetze"][s] for _, p in hier for z in p]
                if marke in gezeigt or not all(map(self._fertig, saetze)):
                    continue
                if self._erst or weiter or any(z["saetze"][s + 1]["w"] > 5 for _, p in hier for z in p):
                    gezeigt.append(marke)   # vorbei, zum Beispiel nach einem Neustart
                elif self._steht(marke, tuple(x["k"] for x in saetze), zeit, RUHE):
                    self._neu(zeit, marke, gezeigt, "satzende", "", "", "", d={"nr": s + 1, "duelle": [
                        {"na": nachname(h["name"], f"Heim {i + 1}"), "nb": nachname(g["name"], f"Gast {i + 1}"),
                         "a": h["saetze"][s]["k"], "b": g["saetze"][s]["k"]} for i, (h, g) in hier]})
            for i, (h, g) in hier:
                self._punkt(zeit, tabelle, i, h, g, gezeigt, weiter)

    def _punkt(self, zeit, tabelle, i, h, g, gezeigt, weiter):
        marke, saetze = f"heim-{i}-p", [(x, y) for x, y in zip(h["saetze"], g["saetze"])]
        if marke in gezeigt or not all(self._fertig(x) for p in saetze for x in p):
            return
        if self._erst or weiter:
            gezeigt.append(marke)
            return
        s = [(x["k"], y["k"]) for x, y in saetze]
        if not self._steht(marke, tuple(s), zeit, RUHE):
            return
        # Erst die Satzpunkte, bei Gleichstand die Kegel (wie Spiel.auswertung)
        sp, k = sum((x > y) - (x < y) for x, y in s), sum(x - y for x, y in s)
        wer = sp or k
        seiten = [(nachname(h["name"], f"Heim {i + 1}"), tabelle["heim"]["name"]), (nachname(g["name"], f"Gast {i + 1}"), tabelle["gast"]["name"])]
        if wer < 0:   # wer gewonnen hat, steht vorn
            seiten.reverse()
            s = [(y, x) for x, y in s]
        self._neu(zeit, marke, gezeigt, "punkt", "", "", "", eigen=wer >= 0, d={
            "na": seiten[0][0], "nb": seiten[1][0], "team": seiten[0][1], "geteilt": not wer, "s": s,
            "a": sum(x for x, _ in s), "b": sum(y for _, y in s)})

    def gutholz(self, zeit, gezeigt, tabelle, zeile):
        """Einmal zum Spielbeginn, nicht wenn das Programm mitten im Spiel startet. zeile: Liga und Spieltag oder leer."""
        if "gutholz" in gezeigt:
            return
        if max(z["w"] for t in ("heim", "gast") for z in tabelle[t]["zeilen"]) > BEGINN:
            gezeigt.append("gutholz")
            return
        self._neu(zeit, "gutholz", gezeigt, "gutholz", "", "", "", d={"h": tabelle["heim"]["name"], "g": tabelle["gast"]["name"], "zeile": zeile})

    def tagesbester(self, zeit, gezeigt, spieler):
        """Training, nur am Fernseher: Wer nach 120 Wurf mehr Kegel hat als alle vorher an diesem Tag.

        spieler: [(Marke, Name, Kegel, Zeit des letzten Wurfs)] aller, die heute 120 Wurf gespielt haben."""
        for marke, name, k, z in spieler:
            marke = f"krone-{marke}"
            if marke in gezeigt or not self._steht(marke, k, zeit, RUHE):
                continue
            vorher = [(k2, n2) for m2, n2, k2, z2 in spieler if z2 < z]
            best, von = max(vorher, key=lambda x: x[0], default=(None, ""))
            if best is None or k <= best or zeit - z > VERFALL:   # der Erste des Tages uebertrifft niemanden
                gezeigt.append(marke)
                continue
            self._neu(zeit, marke, gezeigt, "krone", "", "", "", eigen=True, d={
                "name": schoen(name), "k": k, "alt": best, "von": "" if schluessel(von) == schluessel(name) else schoen(von)})

    def _heimsieg(self, zeit, tabelle, ende, gezeigt):
        h, g = tabelle["heim"], tabelle["gast"]
        zeilen = [z for t in (h, g) for z in t["zeilen"] if z["begonnen"]]
        if "heimsieg" in gezeigt or not ende or len(zeilen) not in (8, 12) or any(x["k"] is None for z in zeilen for x in z["saetze"]):
            return
        if self._erst:
            gezeigt.append("heimsieg")   # das Spiel war schon vor dem Start des Programms zu Ende
        # Erst die Punkte der letzten beiden Duelle zeigen, dann das Ergebnis
        elif self._steht("heimsieg", (h["k"], g["k"], h["punkte"]), zeit, RUHE) and h["punkte"] > g["punkte"] \
                and not any(m["art"] == "punkt" for m in self.warten):
            self._neu(zeit, "heimsieg", gezeigt, "heimsieg", "", "", "", d={
                "h": h["name"], "g": g["name"], "ph": h["punkte"], "pg": g["punkte"], "kh": h["k"], "kg": g["k"]})

    def _neuner(self, zeit, wer, name, z, gezeigt):
        n = serie(z.get("wuerfe"))
        satz = next((s for s, x in enumerate(z["saetze"]) if x["art"] == "live"), None)
        if n < 3 or satz is None:
            return
        ab = len(z["wuerfe"]) - n   # Beginn der Serie
        if self._steht(f"{wer}-n", (satz, ab, n), zeit, RUHE_WURF):
            self._neu(zeit, f"{wer}-{satz}-n{ab}-{n}", gezeigt, "neuner", str(n), "Neuner in Folge", name)

    @staticmethod
    def _fertig(x):
        """Der Satz ist gespielt: 30 Wurf oder schon der naechste begonnen."""
        return x["k"] is not None and (x["art"] != "live" or x["w"] == 30)

    def _saetze(self, zeit, wer, name, z, gezeigt, werte, team):
        w = z.get("wechsel")
        for s, x in enumerate(z["saetze"]):
            if w is not None and s <= w:
                continue   # Auswechslung: diese Saetze gehoeren nicht oder nicht ganz dem Eingewechselten
            if x["hand"]:
                continue
            v = x.get("v")   # None: der 15. Wurf wurde nicht gesehen
            if v is not None and v >= VOLLE and x["w"] >= 15 and self._steht(f"{wer}-v{s}", v, zeit, RUHE):
                self._neu(zeit, f"{wer}-v{s}", gezeigt, "volle", str(v), "Kegel in die Vollen", name)
            if not self._fertig(x) or not self._steht(f"{wer}-{s}", x["k"], zeit, RUHE):
                continue
            marke = f"{wer}-s{s}"
            if marke in gezeigt:
                continue
            gross = self._rekord(zeit, f"{wer}-rs{s}", gezeigt, werte, "satz", x["k"], "Bahnrekord 30 Wurf", name)
            alt, anzahl = werte["saetze"].get(schluessel(z["name"]), (0, 0)) if team == "heim" else (0, 0)
            vorher = max([alt] + [y["k"] for y in z["saetze"][0 if w is None else w + 1:s] if y["k"] is not None])
            # Am Ende des Satzes nur eine Einblendung, auch wenn er mehrere Marken schafft
            abr = x["k"] - v if v is not None else 0
            dazu = f", {abr} im Abräumen" if abr >= ABRAEUMEN else ""
            if anzahl >= SAETZE and x["k"] > vorher:
                self._neu(zeit, marke, gezeigt, "satz", str(x["k"]), "Bester Satz der Saison", f"{name}, bisher {vorher} Kegel{dazu}")
            elif x["k"] >= STARK and not gross:
                self._neu(zeit, marke, gezeigt, "stark", str(x["k"]), "Kegel in einem Satz", name + dazu)
            elif dazu and not gross:
                self._neu(zeit, marke, gezeigt, "abraeumen", str(abr), "Kegel im Abräumen", name)
            else:
                gezeigt.append(marke)   # entschieden: spaetere Berichtigungen loesen nichts mehr aus

    def _gesamt(self, zeit, wer, name, z, gezeigt, werte, team):
        marke = f"{wer}-g"
        # Auswechslung: Das Gesamtergebnis ist keine persoenliche Leistung, auch nicht fuer 600 und Bahnrekord
        if z.get("wechsel") is not None or marke in gezeigt or not all(map(self._fertig, z["saetze"])) or not self._steht(marke, z["k"], zeit, RUHE):
            return
        gross = self._rekord(zeit, f"{wer}-rg", gezeigt, werte, "einzel", z["k"], "Bahnrekord", name)
        # Gaeste: aus den Schnittlisten des Verbands, die erst 2018 beginnen
        alt, spiele = werte["spieler" if team == "heim" else "gaeste"].get(schluessel(z["name"]), (0, 0))
        if spiele >= SPIELE and z["k"] > alt:
            self._neu(zeit, marke, gezeigt, "best", str(z["k"]), "Neue Bestleistung" if team == "heim" else "Bestleistung seit 2018", f"{name}, bisher {alt} Kegel")
        elif z["k"] >= 600 and not gross:
            self._neu(zeit, marke, gezeigt, "sechshundert", str(z["k"]), "600 Kegel geschafft", name)
        else:
            gezeigt.append(marke)

    def _mannschaft(self, zeit, tabelle, gezeigt, werte):
        for team in ("heim", "gast"):
            t, marke = tabelle[team], f"{team}-m"
            zeilen = [z for z in t["zeilen"] if z["begonnen"]]
            # Fehlt irgendwo ein Satz, ist die Summe nicht das Ergebnis
            if marke in gezeigt or len(zeilen) not in (4, 6) or any(x["k"] is None for z in zeilen for x in z["saetze"]) \
                    or not self._steht(marke, t["k"], zeit, RUHE):
                continue
            self._rekord(zeit, f"{team}-rm", gezeigt, werte, f"mannschaft{len(zeilen)}", t["k"], "Bahnrekord", t["name"])
            alt = werte["mannschaft"].get(f"{werte['nr']}-{len(zeilen)}") if team == "heim" and werte["nr"] else None
            if alt and t["k"] > alt:
                self._neu(zeit, marke, gezeigt, "mannschaft", tausend(t["k"]), "Mannschaftsbestleistung", f"Mannschaft {werte['nr']}", f"bisher {tausend(alt)} Kegel")
            else:
                gezeigt.append(marke)

    def _rekord(self, zeit, marke, gezeigt, werte, art, k, titel, name):
        r = (werte.get("rekord") or {}).get(art)
        if not r or k <= r["kegel"]:
            return False
        bisher = ", ".join(str(x) for x in (tausend(r["kegel"]), r.get("wer")) if x)
        self._neu(zeit, marke, gezeigt, "rekord", tausend(k), titel, name, f"bisher {bisher}")
        r["kegel"], r["wer"] = k, name   # gleich danach gilt der neue
        return True

    # --- zeigen ---
    def _neu(self, zeit, marke, gezeigt, art, zahl, titel, text, unten="", eigen=None, d=None):
        if marke in gezeigt:
            return
        gezeigt.append(marke)
        self.warten = [m for m in self.warten if not (art == "neuner" and m["art"] == art and m["text"] == text)]   # nur die laengste Serie
        self._nr += 1
        self.warten.append({"id": f"{int(zeit)}-{self._nr}", "art": art, "zahl": zahl, "titel": titel, "text": text, "unten": unten,
                            "gross": art in GROSS, "eigen": marke.startswith(("heim", "probe")) if eigen is None else eigen,
                            "dauer": DAUER.get(art, 6), "ab": zeit, "d": d})
        self.warten.sort(key=lambda m: (RANG.index(m["art"]), m["ab"]))

    def statistik(self, zeit, marke, gezeigt, durchgang, spieler):
        """Nach dem Durchgang, nur im Stream: die Werte aller, die gespielt haben, siehe spielerwerte()."""
        self._neu(zeit, marke, gezeigt, "statistik", "", f"Durchgang {durchgang + 1}", "", d={"spieler": spieler})

    def stelle_an(self, zeit, art, dauer, probe=False, d=None):
        """Fuer Einblendungen ohne Spieler, siehe werbung.py und sponsoren.py."""
        self._nr += 1
        self.warten.append({"id": f"{int(zeit)}-{self._nr}", "art": art, "zahl": "", "titel": "", "text": "", "unten": "",
                            "gross": False, "eigen": True, "dauer": dauer, "ab": zeit, "probe": probe, **({"d": d} if d else {})})
        self.warten.sort(key=lambda m: (RANG.index(m["art"]), m["ab"]))

    def brich_ab(self, art):
        """Nimmt diese Art weg, auch wenn sie gerade laeuft; was zum Ausprobieren angeklickt wurde, bleibt."""
        weg = lambda m: m["art"] == art and not m.get("probe")
        self.warten = [m for m in self.warten if not weg(m)]
        if self.laeuft and weg(self.laeuft):
            self.laeuft = None

    def probe(self, zeit, art):
        """Zum Ausprobieren beim Einrichten, mit erfundenen Werten."""
        if art == "statistik":
            f = ("name", "verein", "kegel", "volle", "abr", "neuner", "fehl", "kmh", "max", "min")
            return self.statistik(zeit, f"probe{zeit}", [], 0, [dict(zip(f, w)) for w in (
                ("Max Muster", "SKC Nordrach", 548, 372, 176, 14, 4, 27.4, 30.2, 24.1), ("Karl Beispiel", "Gast", 537, 367, 170, 11, 7, 31.8, 34.9, 28.3),
                ("Anna Muster", "SKC Nordrach", 512, 358, 154, 9, 8, 22.6, 25.1, 19.8), ("Eva Beispiel", "Gast", 520, 362, 158, 10, 7, 25.1, 27.7, 22.4))])
        d = {"satzende": {"nr": 3, "duelle": [{"na": "Muster", "nb": "Beispiel", "a": 131, "b": 128}, {"na": "Mustermann", "nb": "Gast", "a": 127, "b": 139}]},
             "punkt": {"na": "Muster", "nb": "Beispiel", "team": "SKC Nordrach 1", "geteilt": False, "a": 541, "b": 525,
                       "s": [(139, 128), (124, 130), (131, 128), (147, 139)]},
             "gutholz": {"h": "SKC Nordrach 1", "g": "KSC Marlen 1", "zeile": "9. Spieltag"},
             "krone": {"name": "Max Muster", "k": 570, "alt": 562, "von": "Karl Beispiel"},
             "heimsieg": {"h": "SKC Nordrach 1", "g": "KSC Marlen 1", "ph": 6, "pg": 2, "kh": 3210, "kg": 3190}}.get(art)
        if d:
            self._neu(zeit, f"probe{zeit}", [], art, "", "", "", d=d)
            return
        b = {"neuner": ("3", "Neuner in Folge", "Max Muster"), "satz": ("152", "Bester Satz der Saison", "Max Muster, bisher 149 Kegel"),
             "volle": ("112", "Kegel in die Vollen", "Max Muster"), "abraeumen": ("63", "Kegel im Abräumen", "Max Muster"),
             "stark": ("165", "Kegel in einem Satz", "Max Muster, 62 im Abräumen"),
             "best": ("602", "Neue Bestleistung", "Max Muster, bisher 588 Kegel"), "sechshundert": ("612", "600 Kegel geschafft", "Max Muster"),
             "mannschaft": ("3.412", "Mannschaftsbestleistung", "Mannschaft 1", "bisher 3.335 Kegel"),
             "rekord": ("634", "Bahnrekord", "Max Muster", "bisher 632, Karl Beispiel, 2019")}[art]
        self._neu(zeit, f"probe{zeit}", [], art, *b)

    def jetzt(self, zeit):
        """Die laufende Einblendung mit ihrem Alter in Sekunden oder None."""
        m = self.laeuft
        if m and zeit - m["start"] >= m["dauer"] + LUECKE:
            m = self.laeuft = None
        if not m:
            self.warten = [w for w in self.warten if zeit - w["ab"] < {"statistik": VERFALL_STATISTIK, "sponsoren": VERFALL_PAUSE, "pause": VERFALL_PAUSE}.get(w["art"], VERFALL)]
            if self.warten:
                m = self.laeuft = {**self.warten.pop(0), "start": zeit}
        if not m or zeit - m["start"] >= m["dauer"]:
            return None
        return {k: v for k, v in m.items() if k not in ("ab", "start")} | {"alter": round(zeit - m["start"], 2)}
