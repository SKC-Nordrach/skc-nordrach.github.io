"""Merkt sich jeden einzelnen Wurf: Kegelzahl, Kegelbild und Zeitpunkt, bei Heimspielen und im Training.

Die Zahlen kommen vom Bahnleser, das Kegelbild von den neun Lampen der Tafel. In den Vollen leuchten die Kegel dieses
Wurfs, beim Abraeumen alle seit dem letzten vollen Bild gefallenen. Beides muss zur Kegelzahl passen, sonst bleibt das
Kegelbild leer: lieber keine Angabe als eine falsche.
"""
import json
import re
import time

from spiel import PLAN

ALLE = frozenset(range(1, 10))
VORLAUF = 3.0  # so lange vor der gelesenen Wurfzahl koennen die Lampen schon leuchten (Sekunden)
KEGEL_SPAETER = 7.0  # so lange nach der Wurfzahl kann die Kegelzahl der Tafel noch fehlen, gemessen gut 4 bis 5 (Sekunden)


def _nach_lampen(kegel, zeiten, sicht):
    """0 und 8 sehen auf der Tafel fast gleich aus. Weichen in den Vollen Zahl und Lampen einige Wuerfe lang voneinander
    ab und stimmt die Summe danach wieder, war die Zahl verlesen und die Lampen gelten."""
    kegel, lauf = dict(kegel), []
    for n in range(1, 16):
        if n not in kegel or n > 1 and n - 1 not in kegel:
            lauf = []
            continue
        bis = zeiten[n + 1] - VORLAUF if n + 1 in zeiten else float("inf")
        bilder = [len(s) for t, s in sicht if s and zeiten[n] - VORLAUF <= t < bis]
        zahl, lampen = kegel[n] - (kegel[n - 1] if n > 1 else 0), bilder[-1] if bilder else 0
        if not lauf and zahl == lampen:
            continue
        lauf.append((n, zahl, lampen))
        # nur wenn jede Abweichung genau 8 ist; sonst gehoeren die Lampen vielleicht schon zum naechsten Wurf
        if sum(z for _, z, _ in lauf) == sum(x for _, _, x in lauf) and all(abs(z - x) in (0, 8) for _, z, x in lauf):
            stand = kegel[n] - sum(x for _, _, x in lauf)
            for m, _, x in lauf:
                stand += x
                kegel[m] = stand
            lauf = []
    return kegel


def rechne(kegel, zeiten, sicht):
    """Wuerfe eines Satzes aus den Staenden {wurf: kegel}, ihren Zeiten und den gesehenen Lampen [(zeit, menge)].

    Liefert {wurf: {"k": Kegel, "s": Stand im Satz, "vor": stehende Kegel davor, "steht": danach}}; None heisst: nicht gesehen."""
    kegel = _nach_lampen(kegel, zeiten, sicht)
    aus, summe, unten = {}, 0, frozenset()   # seit dem letzten vollen Bild gefallen: Anzahl und welche
    for n in range(1, max(kegel, default=0) + 1):
        voll = n <= 15
        if n <= 16 or summe is not None and summe >= 9:
            summe, unten = 0, frozenset()
        m = kegel[n] - kegel.get(n - 1, 0 if n == 1 else -99) if n in kegel else None
        if m is not None and not 0 <= m <= (9 if summe is None else 9 - summe):
            m = None
        vor = unten
        if m is None:
            summe = unten = None
        else:
            ziel = None if summe is None else summe + m
            ab = zeiten[n] - VORLAUF
            bis = zeiten[n + 1] - VORLAUF if n + 1 in zeiten else float("inf")
            passend = [s for t, s in sicht if ab <= t < bis and (len(s) == ziel if ziel is not None else len(s) >= max(m, 1))
                       and (vor is None or vor <= s)]
            if m == 0 and vor is not None:
                unten = vor
            elif ziel == 9:
                unten = ALLE
            else:
                unten = passend[0] if passend else None
            summe = ziel if ziel is not None else len(unten) if unten else None
        if m is not None:
            aus[n] = {"k": m, "s": kegel[n], "vor": sorted(ALLE - vor) if vor is not None else None,
                      "steht": sorted(ALLE - unten) if unten is not None else None}
        elif n in kegel:
            aus[n] = {"k": None, "s": kegel[n], "vor": None, "steht": None}
        if voll:
            summe, unten = 0, frozenset()
    return aus


def ohne_offene_null(satz):
    """Der Satz ohne den letzten Wurf, solange dessen Null noch kein Fehlwurf sein muss, weil die Kegel erst spaeter kommen."""
    offen = satz and satz[-1]["k"] == 0 and time.time() - satz[-1].get("z", 0) < KEGEL_SPAETER
    return satz[:-1] if offen else satz


def geraeumt(liste):
    """Nummern der Wuerfe, die im Abraeumen ein Bild geraeumt haben: danach stehen wieder alle neun."""
    return [w["n"] for w in liste if w["n"] > 15 and w.get("steht") == []]


def tempo(saetze):
    """Durchschnitt aller gemessenen Wuerfe in km/h oder None."""
    v = [w["kmh"] for z in saetze for w in z if w.get("kmh")]
    return round(sum(v) / len(v), 1) if v else None


def stand(s):
    """Wurf, Kegel und Volle eines Durchgangs. Volle ist None, wenn der 15. Wurf eines weiter gespielten Satzes nicht gesehen
    wurde: dann laesst sich nicht trennen, was Volle und was Abraeumen war."""
    saetze = [z for z in s["saetze"] if z]
    # Ging es mit einem Satz weiter, war der Satz davor zu Ende, auch wenn der letzte Wurf kurz vor dem Umschalten fehlt
    wurf = sum(30 if j < len(saetze) - 1 and z[-1]["n"] >= 28 else z[-1]["n"] for j, z in enumerate(saetze))
    # Nach einer Berichtigung von Hand kann der Endstand unter dem Stand beim 15. Wurf liegen
    volle = sum(min(z[-1]["s"], max((w["s"] for w in z if w["n"] <= 15), default=0)) for z in saetze)
    if any(z[-1]["n"] > 15 and all(w["n"] != 15 for w in z) for z in saetze):
        volle = None
    return wurf, sum(z[-1]["s"] for z in saetze), volle


SATZZEIT = 720   # Sekunden je Satz


def fertig_um(saetze, jetzt, rest=None, satz=None):
    """Geschaetztes Ende des Durchgangs aus dem bisherigen Tempo, auf Minuten gerundet, oder None.

    rest: gelesene Restzeit des laufenden Satzes in Sekunden, satz: Nummer des laufenden Satzes ab 0. Ein Satz endet nach
    30 Wurf oder wenn die Zeit um ist. Zwischen zwei Saetzen zaehlt die bisherige Pause, sonst eine Minute."""
    saetze = [z for z in saetze if z]
    wuerfe = sum(z[-1]["n"] - z[0]["n"] for z in saetze)
    if wuerfe < 5:
        return None
    tempo = sum(z[-1]["z"] - z[0]["z"] for z in saetze) / wuerfe
    pausen = [b[0]["z"] - a[-1]["z"] - tempo * b[0]["n"] for a, b in zip(saetze, saetze[1:])]
    pause = min(300, max(0, sum(pausen) / len(pausen))) if pausen else 60
    n, z = saetze[-1][-1]["n"], saetze[-1][-1]["z"]
    ende = max(jetzt, z + (30 - n) * tempo)
    if rest is not None and n < 30:
        ende = min(ende, jetzt + rest)
    offen = max(0, 3 - (len(saetze) - 1 if satz is None else satz))
    return round((ende + offen * (min(30 * tempo, SATZZEIT) + pause)) / 60) * 60


def laufend(d, bahnen, zeiten, jetzt):
    """Wer beim Training gerade spielt, fuer die Live-Ansicht der App.

    bahnen: je Bahn (Spieler, Satz) oder None, zeiten: gelesene Restzeit je Bahn in Zehntelminuten oder None."""
    aus = []
    for i, s in enumerate(d["spieler"]):
        saetze = [z for z in s["saetze"] if z]
        if not saetze:
            continue
        bahn = next((b for b, p in enumerate(bahnen) if p and p[0] == i), None)
        still = jetzt - max(z[-1]["z"] for z in saetze)
        wurf, kegel, volle = stand(s)
        # Ein neuer Eintrag gehoert vielleicht zu jemandem, der nur die Bahn gewechselt hat; das zeigt sich nach ein paar Wuerfen
        if wurf < 5 or wurf > 120 or still > (120 if wurf == 120 else 600 if bahn is not None else 180) or bahn is None and "bahn" not in s:
            continue
        z = {"i": i, "b": (s["bahn"] if bahn is None else bahn) + 1, "n": "" if s.get("app") else s["name"][:40], "w": wurf, "k": kegel, "v": volle}
        rest = zeiten[bahn] if bahn is not None and wurf < 120 else None
        if rest is not None:
            z["rz"] = rest
        if wurf < 120 and (e := fertig_um(saetze, jetzt, None if rest is None else rest * 6)):
            z["e"] = e
        if (schnitt := tempo(saetze)) is not None:
            z["kmh"] = schnitt
            if saetze[-1][-1].get("kmh"):
                z["kmh1"] = saetze[-1][-1]["kmh"]   # der letzte Wurf
        aus.append((bahn is None, still, z))
    aus.sort(key=lambda x: x[:2])   # wer gerade die Bahn wechselt, faellt als Erster weg
    return sorted((z for _, _, z in aus[:4]), key=lambda z: (z["b"], z["i"]))


def startbahn(s):
    """Bahn (1 bis 4), auf der jemand im Training begonnen hat, oder None."""
    if "ab" in s:
        return s["ab"] + 1
    # Bis Fassung 8 steht nur die letzte Bahn da: ueber den ueblichen Bahnwechsel zurueckgerechnet
    n = sum(map(bool, s["saetze"]))
    return PLAN[0].index(PLAN[n - 1][s["bahn"]]) + 1 if "bahn" in s and 1 <= n <= 4 else None


def fuer_app(d, i):
    """Ein Durchgang mit Summen und Einzelwuerfen fuer die Vereins-App oder None, solange kein Satz voll ist."""
    s = d["spieler"][i]
    saetze = [z for z in s["saetze"] if z]
    wurf, ges, volle = stand(s)
    if not 30 <= wurf <= 120:
        return None
    return {"quelle": f"{d['id']}/{i}", "art": d["art"], "datum": time.strftime("%Y-%m-%d", time.localtime(d["am"])),
            "titel": d["titel"][:80], "name": "" if s.get("app") else s["name"][:60],   # Namen aus der App kennt sie schon
            "wurf": wurf, "ges": ges, "volle": volle, "abr": None if volle is None else ges - volle,
            "fw": sum(w["k"] == 0 for z in saetze for w in z),
            "von": int(min(z[0]["z"] for z in saetze)), "bis": int(max(z[-1]["z"] for z in saetze)),   # erster und letzter Wurf
            **({"bahn": bahn} if d["art"] == "training" and (bahn := startbahn(s)) else {}),
            **({"spiel": d["app_spiel"]} if d.get("app_spiel") else {}),   # das Spiel in der App
            # z: Uhrzeit des ersten Wurfs im Satz, damit die App im Trainingsvideo dorthin springen kann
            "saetze": [[{**{f: w[f] for f in ("n", "k", "s", "vor", "steht", "g", "kmh") if f in w and (f != "kmh" or w[f])}, **({} if j else {"z": int(w["z"])})}
                        for j, w in enumerate(z)] for z in saetze]}


class Vorab:
    """Der laufende Wurf, solange die Kegel der Tafel noch fehlen, nur fuer die Anzeige.

    Mit der Wurfzahl springt die mittlere Zahl der Kopfzeile auf 0 und zeigt etwa eine Sekunde spaeter diesen Wurf, gut drei
    Sekunden vor den Kegeln. Sie gilt nur, wenn die Lampen dasselbe sagen und beides ein paar Bilder lang so bleibt."""
    BILDER = 3
    HOECHSTENS = 10.0   # spaetestens dann stehen die Kegel auf der Tafel (Sekunden)

    def __init__(self):
        self.wurf, self._zahl, self._gleich, self._ab = None, None, 0, None   # wurf: (Nummer, Kegel) oder None

    def sieh(self, zeit, ansicht, leser, lampen, liste):
        """liste: Wuerfe des Satzes auf dieser Bahn, auch vom laufenden schon der Eintrag mit 0 Kegeln."""
        offen = leser.stand and leser.davor is not None and leser.davor == leser.stand[1]
        if not offen or self._ab and self._ab[0] != leser.stand[0]:
            self.__init__()
        if not offen:
            return
        self._ab = self._ab or (leser.stand[0], zeit)
        if zeit - self._ab[1] > self.HOECHSTENS:
            self.wurf = None
            return
        if not leser.lesbar or not lampen:   # bei 8 und 9 blinken die Lampen, dann zaehlt das naechste Bild
            return
        n, m, vor = leser.stand[0], None, 0   # vor: Lampen, die schon vor diesem Wurf leuchteten
        if n > 16:
            w = next((w for w in liste if w["n"] == n - 1), None)
            if not w or w["steht"] is None:
                return
            vor = 9 - len(w["steht"]) if w["steht"] else 0
        zahl, unten = len(lampen) - vor, max(ansicht.alle("letzter")) - .03
        # Wer nur knapp hinter der besten Zahl liegt, gilt auch: 0, 6, 8 und 9 sehen unscharf fast gleich aus, die Lampen entscheiden
        if 1 <= zahl <= 9 and ansicht.aehnlich("letzter", zahl) >= unten:
            m = zahl
        elif self._zahl and ansicht.aehnlich("letzter", self._zahl) >= unten:   # beim Blinken halb erloschen
            return
        self._gleich = self._gleich + 1 if m == self._zahl else 1
        self._zahl = m
        if self._gleich >= self.BILDER and m:
            self.wurf = n, m


def mit_vorab(satz, vorab):
    """Der Satz mit den vorab gelesenen Kegeln beim letzten Wurf (Nummer, Kegel)."""
    if not vorab or not satz or satz[-1]["n"] != vorab[0] or satz[-1]["k"] != 0:
        return satz
    n, m = vorab
    vor = satz[-1].get("vor")
    return [*satz[:-1], {**satz[-1], "k": m, "s": satz[-1]["s"] + m, "steht": [] if n > 15 and vor is not None and len(vor) == m else satz[-1].get("steht")}]


class Bahn:
    """Sammelt die Beobachtungen eines Satzes auf einer Bahn."""

    def __init__(self, platz, alt):
        self.platz, self.alt = platz, {w["n"]: w for w in alt}  # alt: vor einem Neustart gespeicherte Wuerfe
        self.kegel, self.zeiten, self.sicht = {}, {}, []
        self._lampen = None

    def sieh(self, zeit, stand, lampen):
        if lampen and lampen == self._lampen and (not self.sicht or self.sicht[-1][1] != lampen):
            self.sicht.append((zeit, lampen))
        elif not lampen and self._lampen == lampen and self.sicht and self.sicht[-1][1]:
            self.sicht.append((zeit, frozenset()))   # Lampen aus: das naechste gleiche Bild ist ein neuer Wurf
        self._lampen = lampen
        if stand:
            w, k = stand
            for n in [n for n in self.kegel if n > w]:   # Lesefehler, inzwischen berichtigt
                del self.kegel[n], self.zeiten[n]
            self.kegel[w] = k
            self.zeiten.setdefault(w, zeit)

    def wuerfe(self):
        neu = {n: {"n": n, "z": round(self.zeiten[n], 1), **w} for n, w in rechne(self.kegel, self.zeiten, self.sicht).items()}
        for n, w in neu.items():
            for f in ("video", "g", "cm", "kmh"):   # kommen erst spaeter dazu
                if f in self.alt.get(n, {}):
                    w[f] = self.alt[n][f]
        # Ein Lesefehler, zu dem schon etwas nachgetragen war, hat selbst nie Kegel bekommen
        alt = {n: w for n, w in self.alt.items() if w["k"] is not None or w["s"]}
        return [w for _, w in sorted({**alt, **neu}.items())]


class Wuerfe:
    """Speichert je Training oder Spiel eine Datei wuerfe/<id>.json."""

    def __init__(self, ordner, neuer_wurf=lambda *_: None, miss=lambda *_: None):
        """neuer_wurf(zeit, bahn, id, name, film, volles_bild) bestellt Gasse und Video eines Wurfs,
        miss(zeit, bahn, id, name) sein Tempo."""
        self.ordner, self.neuer_wurf, self.miss = ordner, neuer_wurf, miss
        self.bahn = [None] * 4
        self.d = None         # das laufende Training oder Spiel
        self.umzug = {}       # Saetze, die nachtraeglich einem Spieler zugeordnet wurden
        self._gesichert = None
        self._merk = {}       # Kurzfassung je Datei, damit die Liste nicht jedes Mal alles neu liest

    # --- laufend ---
    def beginne(self, art, titel, namen, ident=None):
        ident = ident or time.strftime("%Y-%m-%d-%H%M%S-") + art
        self.d = self.lade(ident) or {"id": ident, "art": art, "titel": titel, "am": time.time(),
                                      "spieler": [{"name": "", "saetze": []} for _ in namen]}
        self.d["titel"] = titel
        self.umzug = {}
        for s, n in zip(self.d["spieler"], namen):
            s["name"] = n or s["name"]
        self.bahn = [None] * 4

    def beende(self):
        self.sichere()
        self.d, self.bahn = None, [None] * 4

    def sieh(self, bahn, zeit, platz, stand, lampen, video=False):
        """platz: (Spieler, Satz), die gerade auf dieser Bahn stehen, oder None."""
        b = self.bahn[bahn]
        if not self.d or platz is None:
            self.bahn[bahn] = None
            return
        while len(self.d["spieler"]) <= platz[0]:   # die naechste Gruppe im Training
            self.d["spieler"].append({"name": "", "saetze": []})
        saetze = self.d["spieler"][platz[0]]["saetze"]
        while len(saetze) <= platz[1]:
            saetze.append([])
        if b is None or b.platz != platz:
            b = self.bahn[bahn] = Bahn(platz, saetze[platz[1]])
        vorher = max(b.kegel, default=None)
        b.sieh(zeit, stand, lampen)
        liste = b.wuerfe()
        if not any(w["k"] is not None for w in liste):
            return                               # nur ein stehen gebliebener Stand, noch kein Wurf
        saetze[platz[1]] = liste
        if stand and stand[0] == (vorher or 0) + 1:   # auch der erste Wurf eines Satzes
            self.miss(zeit, bahn, self.d["id"], f"{platz[0]}-{platz[1]}-{stand[0]}")
        if stand and vorher is not None and stand[0] == vorher + 1:
            name, w = f"{platz[0]}-{platz[1]}-{stand[0]}", next((w for w in liste if w["n"] == stand[0]), {})
            if video:
                self.ergaenze(self.d["id"], name, video=name)
            self.neuer_wurf(zeit, bahn, self.d["id"], name, video, w.get("vor") == sorted(ALLE))

    def summe(self, i):
        """Kegel und Zahl der Saetze eines Spielers."""
        s = [z for z in self.d["spieler"][i]["saetze"] if z]
        return sum(z[-1]["s"] for z in s), len(s)

    def ziehe_um(self, bahn, ziel):
        """Der laufende Satz dieser Bahn gehoert zu einem schon bekannten Spieler. Liefert den neuen Platz."""
        b = self.bahn[bahn]
        alt, neu = self.d["spieler"][b.platz[0]], self.d["spieler"][ziel]
        neu["saetze"].append(alt["saetze"].pop(b.platz[1]))
        if alt["name"] and not alt.get("app") and (not neu["name"] or neu.get("app")):   # am PC eingetragen, der gilt
            neu["name"] = alt["name"]
            neu.pop("app", None)
        platz = ziel, len(neu["saetze"]) - 1
        self.umzug[b.platz] = platz
        b.platz = platz
        return platz

    def ergaenze(self, ident, name, **werte):
        """Traegt Video, Gasse oder Tempo beim Wurf "spieler-satz-nummer" nach, auch wenn dort schon der naechste laeuft."""
        if not self.d or self.d["id"] != ident:
            return
        i, satz, n = (int(x) for x in name.split("-"))
        i, satz = self.umzug.get((i, satz), (i, satz))
        saetze = self.d["spieler"][i]["saetze"] if i < len(self.d["spieler"]) else []
        for w in saetze[satz] if satz < len(saetze) else []:
            if w["n"] == n:
                w.update(werte)
        for b in self.bahn:
            if b and b.platz == (i, satz):
                b.alt[n] = {**b.alt.get(n, {"n": n, "k": None, "s": 0, "vor": None, "steht": None}), **werte}

    # --- Dateien ---
    def _pfad(self, ident):
        if not re.fullmatch(r"[\w-]{1,60}", ident):
            raise ValueError("Unbekanntes Training")
        return self.ordner / f"{ident}.json"

    def lade(self, ident):
        try:
            return json.loads(self._pfad(ident).read_text("utf-8"))
        except (OSError, json.JSONDecodeError):
            return None

    def sichere(self):
        if self.d and any(w for s in self.d["spieler"] for w in s["saetze"]):
            t = json.dumps(self.d, ensure_ascii=False)
            if t != self._gesichert:
                self.schreibe(self.d)
                self._gesichert = t

    def schreibe(self, d):
        if not any(w for s in d["spieler"] for w in s["saetze"]):
            self._pfad(d["id"]).unlink(missing_ok=True)
            return
        self.ordner.mkdir(parents=True, exist_ok=True)
        neu = self._pfad(d["id"]).with_suffix(".neu")
        neu.write_text(json.dumps(d, ensure_ascii=False), "utf-8")
        neu.replace(self._pfad(d["id"]))

    def liste(self):
        """Kurzfassung von allem Gespeicherten, das Neueste zuerst."""
        def kurz(d):
            return {"id": d["id"], "art": d["art"], "titel": d["titel"], "am": d["am"],
                    "spieler": [{"i": i, "name": s["name"], "wurf": sum(map(len, s["saetze"]))}
                                for i, s in enumerate(d["spieler"]) if any(s["saetze"])]}
        neu = {}
        for p in self.ordner.glob("*.json"):
            if self.d and p.stem == self.d["id"]:
                continue
            st = p.stat()
            stempel = st.st_mtime_ns, st.st_size
            alt = self._merk.get(p.stem)
            if alt and alt[0] == stempel:
                neu[p.stem] = alt
            elif d := self.lade(p.stem):
                neu[p.stem] = stempel, kurz(d)
        self._merk = neu
        return sorted([k for _, k in neu.values()] + ([kurz(self.d)] if self.d else []), key=lambda d: -d["am"])

    def alle(self, ab=""):
        """Alles Gespeicherte ab diesem Datum, das Neueste zuerst."""
        ids = {p.stem for p in self.ordner.glob("*.json") if p.stem >= ab} | ({self.d["id"]} if self.d else set())
        r = [self.d if self.d and i == self.d["id"] else self.lade(i) for i in ids]
        return sorted((d for d in r if d), key=lambda d: -d["am"])
