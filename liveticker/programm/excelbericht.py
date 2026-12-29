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

from excelrechner import NichtRechenbar, Rechner
from spiel import TEAMS, WECHSEL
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
# Checkliste: Zeile im Blatt -> (Frage, uebliche Antwort). Zeile 27 und 28 nur mit Schiedsrichter
CHECKLISTE = {20: ("Bahn und Kugeln in Ordnung", "Ja"), 21: ("Pässe in Ordnung", "Ja"), 22: ("Protest", "Nein"), 23: ("Verletzung", "Nein"),
              24: ("Verwarnung", "Nein"), 25: ("Sonstiges", "Nein"), 26: ("Anlagen", "Nein"),
              27: ("Schiedsrichter in Ordnung, Heim", "Ja"), 28: ("Schiedsrichter in Ordnung, Gast", "Ja")}
BESONDERES = ("wechsel", "frueher")   # beides steht unter „Sonstiges“, alles andere kommt aus der Checkliste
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

    def gemeinsam(self, neue):
        """Eigene Texte wie von Excel gespeichert: in der gemeinsamen Textliste statt in der Zelle. Ergaenzt neue."""
        def zelle(m):
            text = unescape(m[3])
            if text not in neue:
                neue.append(text)
            return f'<{m[1]}c{m[2]} t="s"><{m[1]}v>{len(self.texte) + neue.index(text)}</{m[1]}v></{m[1]}c>'
        return re.sub(r'<((?:\w+:)?)c(\s[^>]*?) t="inlineStr"><(?:\w+:)?is><(?:\w+:)?t xml:space="preserve">([^<]*)</(?:\w+:)?t></(?:\w+:)?is></(?:\w+:)?c>', zelle, self.xml)


def _ohne_altwerte(xml):
    """Gespeicherte Formelergebnisse stimmen nicht mehr. Excel rechnet sie beim Oeffnen neu."""
    return re.sub(r"(<(?:\w+:)?f(?:\s[^>]*)?/>|</(?:\w+:)?f>)<(?:\w+:)?v(?:/>|>[^<]*</(?:\w+:)?v>)", r"\1", xml)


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
        neu, liste = {"xl/workbook.xml": m}, "xl/sharedStrings.xml"
        xml = {n: b.xml for n, b in self.blatt.items()}
        texte = self._text(liste) if liste in self.ein.namelist() else ""
        if ende := re.search(r"</((?:\w+:)?)sst>\s*$", texte):
            p, neue, zahl = ende[1], [], lambda: sum(x.count(' t="s"') for x in xml.values())
            vorher = zahl()
            xml = {n: b.gemeinsam(neue) for n, b in self.blatt.items()}
            texte = texte[:ende.start()] + "".join(f'<{p}si><{p}t xml:space="preserve">{escape(t, quote=False)}</{p}t></{p}si>' for t in neue) + texte[ende.start():]
            for name, n in (("count", zahl() - vorher), ("uniqueCount", len(neue))):
                texte = re.sub(rf'(<(?:\w+:)?sst\s[^>]*?\b{name}=")(\d+)"', lambda x, n=n: f'{x[1]}{int(x[2]) + n}"', texte, count=1)
            neu[liste] = texte
            alle = next(iter(self.blatt.values())).texte + neue
        else:
            alle = next(iter(self.blatt.values())).texte
        try:   # Ergebnisse gleich mitspeichern, sonst sind Spielbericht und Ergebnistafel in jeder Vorschau leer
            r = Rechner(xml, alle)
            neu |= {self.pfad[n]: r.trage_ein(n, x) for n, x in xml.items()}
        except (NichtRechenbar, KeyError, ValueError, TypeError, IndexError, RecursionError):   # geaenderte Vorlage: Excel rechnet beim Oeffnen
            neu |= {self.pfad[n]: _ohne_altwerte(x) for n, x in xml.items()}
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


def _kopf(daten, kopf):
    """Traegt fehlende Kopfdaten ein."""
    offen = []
    for name, wort, feld, art in KOPF:
        if text := str(kopf.get(name) or "").strip():
            daten.schreibe(feld, _wert(text, art, wort))
        elif name != "schiedsrichter" and not daten.lies(feld):
            offen.append(wort)
    beginn, ende = daten.lies("B11"), daten.lies("B12")
    if beginn and ende and float(beginn) >= float(ende):
        raise ValueError("Das Spielende muss nach dem Spielbeginn liegen.")
    return [f"In den Spieldaten fehlt noch: {', '.join(offen)}."] if offen else []


def _checkliste(daten, check, texte):
    """Antworten und Bemerkungen von der Bedienseite. texte: {Zeile: (Antwort, [Saetze])} aus den Besonderheiten."""
    hinweise, offen, ohne = [], [], []
    for zeile, (frage, ueblich) in CHECKLISTE.items():
        eigen = check.get(str(zeile)) or {}
        wert, text = str(eigen.get("wert") or ""), str(eigen.get("text") or "").strip()[:300]
        if wert not in ("", "Ja", "Nein"):
            raise ValueError("Checkliste")
        if zeile >= 27 and not daten.lies("B17"):   # ohne Schiedsrichter muss beides leer bleiben
            continue
        if zeile in texte:
            wert, text = texte[zeile][0], "; ".join([*texte[zeile][1], *([text] if text else [])])
        for feld, neu in ((f"B{zeile}", wert), (f"C{zeile}", text)):
            alt = daten.schreibe(feld, neu) if neu else None
            if alt is not None and alt != neu:
                hinweise.append(f"Checkliste {feld}: In der Excel steht „{alt}“, bitte selbst ergänzen: „{neu}“.")
        wert = daten.lies(f"B{zeile}")
        if not wert:
            offen.append(frage)
        elif wert != ueblich and not daten.lies(f"C{zeile}"):
            ohne.append(frage)
    if offen:
        hinweise.append(f"In der Checkliste fehlt noch: {', '.join(offen)}.")
    if ohne:
        hinweise.append(f"In der Checkliste fehlt die Bemerkung bei: {', '.join(ohne)}.")
    return hinweise


def _pass(paesse, t, name):
    """Passnummer aus der Liste des Clubs, nur bei genau gleichem Namen."""
    treffer = {nr for n, nr in paesse.get(t, {}).items() if _glatt(n) == _glatt(name)}
    return treffer.pop() if len(treffer) == 1 else ""


def _wechsle_ein(m, t, i, wurf, name, passnr, paesse):
    """Traegt eine Einwechslung ein und liefert den Namen des Ersatzspielers."""
    da, passnr = _ersatz(m.mannschaften, t), passnr or _pass(paesse, t, name)
    treffer = [e for e in da if _glatt(e[1]) == _glatt(name)]
    if not treffer:
        frei = [z for z in range(ERSTE_ZEILE[t] + 6, ERSTE_ZEILE[t] + 10) if z not in [e[0] for e in da]]
        nach, komma, vor = (x.strip() for x in name.partition(","))
        if not komma or not nach or not vor or not re.fullmatch(r"\d{1,9}", passnr):
            raise ValueError(f"Ersatzspieler „{name}“: Bitte „Name, Vorname“ und die Passnummer eintragen.")
        if not frei:
            raise ValueError("In der Excel sind schon vier Ersatzspieler eingetragen. Bitte einen davon auswählen.")
        for spalte, wert in (("B", nach), ("C", vor), ("D", int(passnr))):
            m.mannschaften.schreibe(f"{spalte}{frei[0]}", wert)
        treffer = [e for e in _ersatz(m.mannschaften, t) if e[0] == frei[0]]
    elif not m.mannschaften.lies(f"D{treffer[0][0]}"):   # steht schon in der Excel, aber ohne Nummer
        if not re.fullmatch(r"\d{1,9}", passnr):
            raise ValueError(f"Ersatzspieler „{treffer[0][1]}“: Bitte die Passnummer eintragen.")
        m.mannschaften.schreibe(f"D{treffer[0][0]}", int(passnr))
        treffer = [e for e in _ersatz(m.mannschaften, t) if e[0] == treffer[0][0]]
    b_name, b_wurf = ("B", "D") if t == "heim" else ("N", "P")
    for zeile in (9 + 7 * i, 10 + 7 * i):
        if not m.einzel.lies(f"{b_name}{zeile}"):
            m.einzel.schreibe(f"{b_name}{zeile}", treffer[0][2])
            m.einzel.schreibe(f"{b_wurf}{zeile}", wurf)
            return treffer[0][1]
    raise ValueError("Für diesen Spieler sind schon zwei Einwechslungen eingetragen.")


def _besonderheiten(m, d, liste, paesse):
    """Auswechslungen und Bemerkungen. Liefert {Zeile der Checkliste: (Antwort, Saetze)}."""
    texte, wechsel = {}, {t: 0 for t in TEAMS}
    for b in sorted(liste, key=lambda b: int(b.get("wurf") or 0)):   # die zweite Einwechslung muss spaeter sein
        if b["art"] not in BESONDERES:
            raise ValueError("Besonderheit")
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
            if wechsel[t] > WECHSEL:
                raise ValueError(f"{'Heim' if t == 'heim' else 'Gast'}: Der Verband erlaubt {WECHSEL} Auswechslungen je Spiel, eingetragen sind mehr.")
            satz = f"{neu} für {wer} ab dem {wurf}. Wurf"
        else:
            if not wer:
                raise ValueError("Früher gegangen: Bitte den Spieler auswählen.")
            uhr = str(b.get("uhr") or "").strip()   # Wortlaut wie in den Spielberichten
            if uhr and not re.fullmatch(r"([01]?\d|2[0-3]):[0-5]\d", uhr):
                raise ValueError(f"Früher gegangen: „{uhr}“ ist keine Uhrzeit.")
            wann = " ".join(x for x in (f"nach dem {wurf}. Wurf" if wurf else "", f"um {uhr} Uhr" if uhr else "") if x)
            satz = f"{wer} verlässt die Bahn {wann or 'vorzeitig'}"
        texte.setdefault(25, ("Ja", []))[1].append(": ".join(x for x in (satz, text) if x))
    return texte


def _gelesen(e):
    """(Volle, Fehlwuerfe) eines Satzes, None: hat das Programm nicht gesehen."""
    # Von Hand eingetragener Satz ohne gelesene Tafel: die 0 Fehlwuerfe hat niemand gesehen
    return e.get("v"), None if e.get("hand") and e.get("v") is None and not e["f"] else e["f"]


def luecken(d):
    """Saetze, zu denen Volle oder Fehlwuerfe fehlen, zum Nachtragen auf der Bedienseite."""
    aus = []
    for t in TEAMS:
        for i in range(6):
            for s, e in enumerate(d["erg"][t][i]):
                if e and None in (g := _gelesen(e)):
                    aus.append({"team": t, "i": i, "satz": s, "name": d["spieler"][t][i], "kegel": e["k"],
                                "felder": [f"{f}-{t}-{i}-{s}" for f, w in zip(("volle", "fehl"), g) if w is None]})
    return aus


def _nachgetragen(kopf, feld, hoch, wer):
    text = str(kopf.get(feld) or "").strip()
    if not text:
        return None
    if not text.isdigit() or int(text) > hoch:
        raise ValueError(f"{wer}: „{text}“ kann nicht stimmen, höchstens {hoch}.")
    return int(text)


def fuelle(inhalt, d, kopf, check=None, besonderes=(), paesse=None, klassen=None):
    """Liefert (Excel als Bytes, Zahl der Saetze, Hinweise, Kopfdaten in der fertigen Excel).

    check: {"20": {"wert": "Ja", "text": Bemerkung}, ...} je Zeile der Checkliste, True: alles wie ueblich.
    paesse: je Mannschaft {Name: Passnummer} aus der Liste des Verbands. klassen: {Passnummer: Altersklasse}, darf fehlen.
    Im Kopf stehen von Hand eingetragene als "pass-heim-0",
    nachgetragene Zahlen als "volle-heim-0-2" und "fehl-heim-0-2"."""
    paesse = paesse or {}
    if check is True:
        check = {str(z): {"wert": u} for z, (_, u) in CHECKLISTE.items()}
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
                volle, fehl = _gelesen(e)
                if volle is None:
                    volle = _nachgetragen(kopf, f"volle-{t}-{i}-{s}", min(135, e["k"]), f"{wer}, Satz {s + 1}, Volle")
                if fehl is None:
                    fehl = _nachgetragen(kopf, f"fehl-{t}-{i}-{s}", 30, f"{wer}, Satz {s + 1}, Fehlwürfe")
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

    texte = _besonderheiten(m, d, besonderes, paesse)
    for z in (ERSTE_ZEILE[t] + i for t in TEAMS for i in range(10)):   # auch die Ersatzspieler
        if klasse := (klassen or {}).get(mannschaften.lies(f"D{z}")):
            mannschaften.schreibe(f"E{z}", klasse)
    hinweise = _kopf(daten, kopf) + _checkliste(daten, check or {}, texte) + hinweise
    return m.packe(), saetze, hinweise, m.kopf()
