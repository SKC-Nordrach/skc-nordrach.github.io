"""Traegt ein Spiel in den Excel-Spielbericht von kegel-sport.info ein.

Geschrieben wird direkt ins XML und nur in leere Eingabefelder. So bleiben Formeln, Blattschutz, Auswahllisten
und Farben der Vorlage erhalten, und nichts, was schon eingetragen ist, wird ueberschrieben.
"""
import difflib
import io
import posixpath
import re
import zipfile
from datetime import date
from html import escape, unescape

from spiel import TEAMS
from verband import glatt as _glatt

ERSTE_ZEILE = {"heim": 7, "gast": 21}                          # Mannschaftsdaten, B Name, C Vorname
VEREIN = {"heim": "B14", "gast": "B15"}                        # Spieldaten
SPALTEN = {"heim": ("F", "H", "I"), "gast": ("R", "T", "U")}   # Einzelergebnisse: Volle, Fehlwuerfe, Gesamt
# Kopfdaten im Blatt Spieldaten: Name, Beschriftung, Feld, Art
KOPF = [("spielort", "Spielort", "B5", "text"), ("liga", "Liga", "B6", "text"), ("spieltag", "Spieltag", "B8", "zahl"),
        ("spiel_id", "Spiel-ID", "F8", "zahl"), ("datum", "Datum", "B10", "datum"), ("beginn", "Spielbeginn", "B11", "zeit"),
        ("ende", "Spielende", "B12", "zeit"), ("bahn_von", "Bahn von", "F5", "zahl"), ("bahn_bis", "Bahn bis", "F6", "zahl"),
        ("mf_heim", "Mannschaftsführer Heim", "F14", "text"), ("mf_gast", "Mannschaftsführer Gast", "F15", "text"),
        ("schiedsrichter", "Schiedsrichter (falls da)", "B17", "text")]
CHECKLISTE = {"B20": "Ja", "B21": "Ja", "B22": "Nein", "B23": "Nein", "B24": "Nein", "B25": "Nein", "B26": "Nein"}
# Besonderheiten: Art -> (Zeile der Checkliste, Eintrag dort)
BESONDERES = {"wechsel": (25, "Ja"), "frueher": (25, "Ja"), "verletzung": (23, "Ja"), "verwarnung": (24, "Ja"),
              "protest": (22, "Ja"), "bahn": (20, "Nein"), "pass": (21, "Nein"), "anlage": (26, "Ja"),
              "sonstiges": (25, "Ja")}
KEINE_VORLAGE = "Das ist kein Excel-Spielbericht für ein Ligaspiel. Bitte die Excel von kegel-sport.info auswählen."


def _attr(tag, name):
    m = re.search(rf'\s{name}="([^"]*)"', tag)
    return unescape(m[1]) if m else ""


def _nr(zelle):
    """Spalte als Zahl: A = 1, AA = 27."""
    n = 0
    for b in re.match(r"[A-Z]+", zelle)[0]:
        n = n * 26 + ord(b) - 64
    return n


class Blatt:
    def __init__(self, xml, texte):
        self.xml, self.texte = xml, texte

    def _suche(self, zelle):
        return re.search(rf'<((?:\w+:)?)c(\s(?:[^>]*?\s)?r="{zelle}"[^>]*?)(?:/>|>(.*?)</(?:\w+:)?c>)', self.xml, re.S)

    def lies(self, zelle):
        m = self._suche(zelle)
        if not m or not m[3]:
            return ""
        if _attr(m[2], "t") == "inlineStr":
            return "".join(unescape(t) for t in re.findall(r"<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<", m[3])).strip()
        v = re.search(r"<(?:\w+:)?v>([^<]*)<", m[3])
        if not v:
            return ""
        return (self.texte[int(v[1])] if _attr(m[2], "t") == "s" else unescape(v[1])).strip()

    def schreibe(self, zelle, wert):
        """Nur in ein leeres Feld. Liefert den Inhalt, der schon drinstand, sonst None."""
        m = self._suche(zelle)
        if m and "<f" in re.sub(r"<\w+:", "<", m[3] or ""):
            raise ValueError(KEINE_VORLAGE)
        if m and (alt := self.lies(zelle)):
            return alt
        if m:
            p, attr, von, bis = m[1], re.sub(r'\st="\w*"', "", m[2]), m.start(), m.end()
        else:
            r = re.search(rf'<((?:\w+:)?)row\s(?:[^>]*?\s)?r="{re.sub("[A-Z]", "", zelle)}"[^>]*?(?<!/)>(.*?)</(?:\w+:)?row>', self.xml, re.S)
            if not r:
                raise ValueError(KEINE_VORLAGE)
            p, attr, von = r[1], f' r="{zelle}"', r.end(2)
            for c in re.finditer(r'<(?:\w+:)?c\s(?:[^>]*?\s)?r="([A-Z]+\d+)"', r[2]):
                if _nr(c[1]) > _nr(zelle):
                    von = r.start(2) + c.start()
                    break
            bis = von
        if isinstance(wert, str):
            neu = f'<{p}c{attr} t="inlineStr"><{p}is><{p}t xml:space="preserve">{escape(wert, quote=False)}</{p}t></{p}is></{p}c>'
        else:
            neu = f"<{p}c{attr}><{p}v>{wert}</{p}v></{p}c>"
        self.xml = self.xml[:von] + neu + self.xml[bis:]
        return None

    def ohne_altwerte(self):
        """Gespeicherte Formelergebnisse stimmen nicht mehr. Excel rechnet sie beim Oeffnen neu."""
        return re.sub(r"(<(?:\w+:)?f(?:\s[^>]*)?/>|</(?:\w+:)?f>)<(?:\w+:)?v(?:/>|>[^<]*</(?:\w+:)?v>)", r"\1", self.xml)


def _gleich(a, b):
    return difflib.SequenceMatcher(None, _glatt(a), _glatt(b)).ratio() >= .8


def _gleicher_verein(a, b):
    nummer = [(re.search(r"\s(\w?\d)$", x.strip()) or ["", ""])[1].upper() for x in (a, b)]
    return _gleich(a, b) and (nummer[0] == nummer[1] or not all(nummer))


def _name(blatt, zeile):
    return ", ".join(x for x in (blatt.lies(f"B{zeile}"), blatt.lies(f"C{zeile}")) if x)


def _ersatz(mannschaften, t):
    """Eingetragene Ersatzspieler: (Zeile, Name, Text der Auswahlliste im Blatt Einzelergebnisse)."""
    zeilen = range(ERSTE_ZEILE[t] + 6, ERSTE_ZEILE[t] + 10)
    return [(z, _name(mannschaften, z), f"{_name(mannschaften, z)} / {mannschaften.lies(f'D{z}')}")
            for z in zeilen if mannschaften.lies(f"B{z}")]


def _pruefe(d, daten, mannschaften):
    """Passt die Excel zum Spiel? Sonst staenden die Zahlen beim falschen Spieler."""
    for t in TEAMS:
        dort, hier = daten.lies(VEREIN[t]), d["name"][t].strip()
        if dort and hier and not _gleicher_verein(dort, hier):
            raise ValueError(f"Die Excel ist für ein anderes Spiel. Dort steht „{dort}“, im Liveticker „{hier}“.")
    falsch, ersatz = [], {t: [n for _, n, _ in _ersatz(mannschaften, t)] for t in TEAMS}
    for t in TEAMS:
        for i in range(6):
            z = ERSTE_ZEILE[t] + i
            dort = _name(mannschaften, z)
            hier = d["spieler"][t][i].strip()
            if dort and hier and not any(_gleich(x, hier) for x in (dort, *ersatz[t])):   # eingewechselt
                falsch.append(f"{'Heim' if t == 'heim' else 'Gast'} {i + 1}: Excel „{dort}“, Liveticker „{hier}“")
    if falsch:
        raise ValueError("Die Aufstellung ist verschieden. " + "; ".join(falsch) + ". Bitte in der Excel oder im Liveticker berichtigen. "
                         "Nach einer Auswechslung im Liveticker wieder den ersten Spieler eintragen.")


class Mappe:
    """Die geoeffnete Excel. Passt sie nicht zum Spiel d (Daten wie in spiel.py), gibt es einen ValueError."""

    def __init__(self, inhalt, d):
        try:
            self.ein = zipfile.ZipFile(io.BytesIO(inhalt))
            self.mappe = self._text("xl/workbook.xml")
            ziele = {_attr(m, "Id"): _attr(m, "Target")
                     for m in re.findall(r"<(?:\w+:)?Relationship\s[^>]*>", self._text("xl/_rels/workbook.xml.rels"))}
            self.pfad = {_attr(m, "name"): posixpath.normpath(posixpath.join("/xl", ziele[_attr(m, r"\w+:id")]))[1:]
                         for m in re.findall(r"<(?:\w+:)?sheet\s[^>]*>", self.mappe)}
            texte = []
            if "xl/sharedStrings.xml" in self.ein.namelist():
                for si in re.findall(r"<(?:\w+:)?si(?:\s[^>]*)?(?:/>|>(.*?)</(?:\w+:)?si>)", self._text("xl/sharedStrings.xml"), re.S):
                    texte.append("".join(unescape(t) for t in re.findall(r"<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<", si)))
            self.blatt = {n: Blatt(self._text(p), texte) for n, p in self.pfad.items()}
            self.daten, self.mannschaften, self.einzel = (self.blatt[n] for n in ("Spieldaten", "Mannschaftsdaten", "Einzelergebnisse"))
        except (zipfile.BadZipFile, KeyError, UnicodeDecodeError):
            raise ValueError(KEINE_VORLAGE) from None
        if [self.einzel.lies(z) for z in ("A3", "F6", "U6")] != ["Heim", "Volle", "Ges."]:
            raise ValueError(KEINE_VORLAGE)
        _pruefe(d, self.daten, self.mannschaften)

    def _text(self, pfad):
        return self.ein.read(pfad).decode("utf-8-sig")

    def kopf(self):
        """Was in den Kopfdaten schon eingetragen ist."""
        return {name: wert for name, _, feld, _ in KOPF if (wert := self.daten.lies(feld))}

    def spieler(self, d):
        """Aufstellung aus der Excel. Im Liveticker steht nach einer Auswechslung vielleicht schon der Ersatzspieler."""
        return {t: [_name(self.mannschaften, ERSTE_ZEILE[t] + i) or d["spieler"][t][i].strip() for i in range(6)] for t in TEAMS}

    def ohne_pass(self, d, paesse):
        """Spieler, fuer die weder in der Excel noch in der Liste eine Passnummer steht."""
        return [{"team": t, "i": i, "name": n} for t, namen in self.spieler(d).items() for i, n in enumerate(namen)
                if n and not self.mannschaften.lies(f"D{ERSTE_ZEILE[t] + i}") and not _pass(paesse, t, n)]

    def ersatz(self):
        return {t: [n for _, n, _ in _ersatz(self.mannschaften, t)] for t in TEAMS}

    def packe(self):
        m = self.mappe
        if "calcPr" in m:   # Excel rechnet beim Oeffnen alles neu
            m = re.sub(r'(<(?:\w+:)?calcPr\b[^>]*?)\sfullCalcOnLoad="\w+"', r"\1", m)
            m = re.sub(r"<((?:\w+:)?)calcPr\b", r'<\1calcPr fullCalcOnLoad="1"', m, count=1)
        else:
            nach = list(re.finditer(r"</((?:\w+:)?)(?:sheets|definedNames)>", m))[-1]
            m = m[:nach.end()] + f'<{nach[1]}calcPr fullCalcOnLoad="1"/>' + m[nach.end():]
        neu = {"xl/workbook.xml": m} | {self.pfad[n]: b.ohne_altwerte() for n, b in self.blatt.items()}
        puffer = io.BytesIO()
        with zipfile.ZipFile(puffer, "w", zipfile.ZIP_DEFLATED) as aus:
            for info in self.ein.infolist():
                aus.writestr(info, neu[info.filename].encode("utf-8") if info.filename in neu else self.ein.read(info))
        return puffer.getvalue()


def _wert(text, art, wort):
    """Eingabe von der Bedienseite so, wie Excel sie speichert."""
    try:
        if art == "zahl":
            return int(text)
        if art == "datum":
            return (date.fromisoformat(text) - date(1899, 12, 30)).days
        if art == "zeit":
            h, m = re.fullmatch(r"(\d\d?):(\d\d)", text).groups()
            if int(h) < 24 and int(m) < 60:
                return (int(h) * 60 + int(m)) / 1440
            raise ValueError
        return text[:80]
    except (ValueError, AttributeError):
        raise ValueError(f"{wort}: „{text}“ ist keine gültige Angabe.") from None


def _kopf(daten, kopf, in_ordnung, schiedsrichter_ok):
    """Traegt fehlende Kopfdaten ein. Die Checkliste nur, wenn jemand sie auf der Bedienseite bestaetigt hat."""
    offen = []
    for name, wort, feld, art in KOPF:
        if text := str(kopf.get(name) or "").strip():
            daten.schreibe(feld, _wert(text, art, wort))
        elif name != "schiedsrichter" and not daten.lies(feld):
            offen.append(wort)
    beginn, ende = daten.lies("B11"), daten.lies("B12")
    if beginn and ende and float(beginn) >= float(ende):
        raise ValueError("Das Spielende muss nach dem Spielbeginn liegen.")
    if in_ordnung:
        for feld, wert in CHECKLISTE.items():
            daten.schreibe(feld, wert)
    if schiedsrichter_ok and daten.lies("B17"):
        daten.schreibe("B27", "Ja")
        daten.schreibe("B28", "Ja")
    hinweise = [f"In den Spieldaten fehlt noch: {', '.join(offen)}."] if offen else []
    if not all(daten.lies(f) for f in (*CHECKLISTE, *(("B27", "B28") if daten.lies("B17") else ()))):
        hinweise.append("Die Checkliste ist noch nicht ausgefüllt.")
    return hinweise


def _pass(paesse, t, name):
    """Passnummer aus der Liste des Clubs, nur bei genau gleichem Namen."""
    treffer = {nr for n, nr in paesse.get(t, {}).items() if _glatt(n) == _glatt(name)}
    return treffer.pop() if len(treffer) == 1 else ""


def _wechsle_ein(m, t, i, wurf, name, passnr, paesse):
    """Traegt eine Einwechslung ein und liefert den Namen des Ersatzspielers."""
    da = _ersatz(m.mannschaften, t)
    treffer = [e for e in da if _glatt(e[1]) == _glatt(name)]
    if not treffer:
        frei = [z for z in range(ERSTE_ZEILE[t] + 6, ERSTE_ZEILE[t] + 10) if z not in [e[0] for e in da]]
        nach, komma, vor = (x.strip() for x in name.partition(","))
        passnr = passnr or _pass(paesse, t, name)
        if not komma or not nach or not vor or not re.fullmatch(r"\d{1,9}", passnr):
            raise ValueError(f"Ersatzspieler „{name}“: Bitte „Name, Vorname“ und die Passnummer eintragen.")
        if not frei:
            raise ValueError("In der Excel sind schon vier Ersatzspieler eingetragen. Bitte einen davon auswählen.")
        for spalte, wert in (("B", nach), ("C", vor), ("D", int(passnr))):
            m.mannschaften.schreibe(f"{spalte}{frei[0]}", wert)
        treffer = [e for e in _ersatz(m.mannschaften, t) if e[0] == frei[0]]
    elif not m.mannschaften.lies(f"D{treffer[0][0]}"):
        raise ValueError(f"Beim Ersatzspieler „{treffer[0][1]}“ fehlt in der Excel die Passnummer.")
    b_name, b_wurf = ("B", "D") if t == "heim" else ("N", "P")
    for zeile in (9 + 7 * i, 10 + 7 * i):
        if not m.einzel.lies(f"{b_name}{zeile}"):
            m.einzel.schreibe(f"{b_name}{zeile}", treffer[0][2])
            m.einzel.schreibe(f"{b_wurf}{zeile}", wurf)
            return treffer[0][1]
    raise ValueError("Für diesen Spieler sind schon zwei Einwechslungen eingetragen.")


def _besonderheiten(m, d, liste, paesse):
    """Auswechslungen und Bemerkungen. Alles steht danach mit Text in der Checkliste."""
    texte, wechsel = {}, {t: 0 for t in TEAMS}
    for b in sorted(liste, key=lambda b: int(b.get("wurf") or 0)):   # die zweite Einwechslung muss spaeter sein
        if b["art"] not in BESONDERES:
            raise ValueError("Besonderheit")
        zeile, eintrag = BESONDERES[b["art"]]
        text, wer = str(b.get("text") or "").strip()[:200], ""
        if b.get("team") in TEAMS:
            t, i = b["team"], int(b["spieler"])
            if not 0 <= i < 6:
                raise ValueError("Spieler")
            z = ERSTE_ZEILE[t] + i
            wer = f"{_name(m.mannschaften, z) or d['spieler'][t][i].strip() or f'Spieler {i + 1}'} ({'Heim' if t == 'heim' else 'Gast'})"
        elif b["art"] != "wechsel":   # Ersatzspieler oder von Hand eingegebener Name
            wer = str(b.get("wername") or "").strip()[:60]
        wurf = int(b.get("wurf") or 0)
        if wurf and not 1 <= wurf <= 120:
            raise ValueError("Der Wurf muss zwischen 1 und 120 liegen.")
        if b["art"] == "wechsel":
            if not wer or not wurf:
                raise ValueError("Auswechslung: Bitte Spieler und Wurf angeben.")
            neu = _wechsle_ein(m, t, i, wurf, str(b.get("name") or "").strip(), str(b.get("pass") or "").strip(), paesse)
            wechsel[t] += 1
            satz = f"{neu} für {wer} ab dem {wurf}. Wurf"
        elif b["art"] == "frueher":
            if not wer:
                raise ValueError("Früher gegangen: Bitte den Spieler auswählen.")
            satz = f"{wer} ist {f'nach dem {wurf}. Wurf ' if wurf else ''}vorzeitig gegangen"
        else:
            satz = wer
            if not text:
                raise ValueError("Bitte bei jeder Besonderheit eine Bemerkung eintragen.")
        texte.setdefault((zeile, eintrag), []).append(": ".join(x for x in (satz, text) if x))
    hinweise = []
    for (zeile, eintrag), saetze in texte.items():
        for feld, wert in ((f"B{zeile}", eintrag), (f"C{zeile}", "; ".join(saetze))):
            alt = m.daten.schreibe(feld, wert)
            if alt is not None and alt != wert:
                hinweise.append(f"Checkliste {feld}: In der Excel steht „{alt}“, bitte selbst ergänzen: „{wert}“.")
    hinweise += [f"{'Heim' if t == 'heim' else 'Gast'}: mehr als zwei Ersatzspieler, erlaubt sind zwei." for t in TEAMS if wechsel[t] > 2]
    return hinweise


def fuelle(inhalt, d, kopf, in_ordnung=False, besonderes=(), schiedsrichter_ok=False, paesse=None):
    """Liefert (Excel als Bytes, Zahl der Saetze, Hinweise, Kopfdaten in der fertigen Excel).

    paesse: je Mannschaft {Name: Passnummer} aus der Liste des Verbands. Im Kopf stehen von Hand eingetragene als "pass-heim-0"."""
    paesse = paesse or {}
    m = Mappe(inhalt, d)
    daten, mannschaften, einzel = m.daten, m.mannschaften, m.einzel
    hinweise, saetze = [], 0
    gegangen = {(b.get("team"), int(b["spieler"])) for b in besonderes if b.get("art") == "frueher" and b.get("team")}
    for t in TEAMS:
        if d["name"][t].strip():
            daten.schreibe(VEREIN[t], d["name"][t].strip())
        for i in range(6):
            name = d["spieler"][t][i].strip()
            z = ERSTE_ZEILE[t] + i
            wer = name or f"{'Heim' if t == 'heim' else 'Gast'} {i + 1}"
            if name and not mannschaften.lies(f"B{z}"):
                nach, _, vor = name.partition(",")
                mannschaften.schreibe(f"B{z}", nach.strip())
                if vor.strip():
                    mannschaften.schreibe(f"C{z}", vor.strip())
            wer_excel, eigen = _name(mannschaften, z), str(kopf.get(f"pass-{t}-{i}") or "").strip()
            if eigen and not re.fullmatch(r"\d{1,9}", eigen):
                raise ValueError(f"{wer}: Die Passnummer besteht nur aus Ziffern.")
            if wer_excel and not mannschaften.lies(f"D{z}") and (nr := eigen or _pass(paesse, t, wer_excel)):
                mannschaften.schreibe(f"D{z}", int(nr))
            erg = d["erg"][t][i]
            if not any(erg):
                if name:
                    hinweise.append(f"{wer}: keine Ergebnisse vorhanden.")
                continue
            if not wer_excel:
                hinweise.append(f"{wer}: Name fehlt.")
            if not mannschaften.lies(f"D{z}"):
                hinweise.append(f"{wer}: Passnummer fehlt.")
            for s, e in enumerate(erg):
                if not e and (t, i) in gegangen:
                    continue
                if not e:
                    hinweise.append(f"{wer}, Satz {s + 1}: kein Ergebnis vorhanden.")
                    continue
                volle, fehl = e.get("v"), e["f"]
                # Von Hand eingetragener Satz ohne gelesene Tafel: die 0 Fehlwuerfe hat niemand gesehen
                if e.get("hand") and volle is None and not fehl:
                    fehl = None
                fehlt = [n for n, w in (("Volle", volle), ("Fehlwürfe", fehl)) if w is None]
                neu = 0
                for spalte, wort, wert in zip(SPALTEN[t], ("Volle", "Fehlwürfe", "Gesamt"), (volle, fehl, e["k"])):
                    alt = einzel.lies(f"{spalte}{7 + 7 * i + s}") if wert is None else einzel.schreibe(f"{spalte}{7 + 7 * i + s}", wert)
                    if wert is None:
                        if alt:
                            fehlt.remove(wort)
                    elif alt is None:
                        neu += 1
                    elif alt != str(wert):
                        hinweise.append(f"{wer}, Satz {s + 1}: {wort} steht in der Excel mit {alt}, im Liveticker mit {wert}. Nicht geändert.")
                if fehlt:
                    hinweise.append(f"{wer}, Satz {s + 1}: {' und '.join(fehlt)} nicht gelesen, bitte nachtragen.")
                saetze += neu > 0

    hinweise = _besonderheiten(m, d, besonderes, paesse) + _kopf(daten, kopf, in_ordnung, schiedsrichter_ok) + hinweise
    return m.packe(), saetze, hinweise, m.kopf()
