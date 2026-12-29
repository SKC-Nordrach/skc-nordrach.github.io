"""Rechnet die Formeln der Verbandsvorlage aus, damit die Ergebnisse schon in der Datei stehen.

Excel rechnet sie beim Oeffnen selbst. Die Vorschau am Handy und die geschuetzte Ansicht von Excel zeigen dagegen nur,
was gespeichert ist. Kann nur, was in der Vorlage vorkommt; alles andere ist ein NichtRechenbar.
"""
import re
from html import escape, unescape

TEIL = re.compile(r"""\s*(?:(?P<zahl>\d+(?:\.\d+)?)|"(?P<text>(?:[^"]|"")*)"|(?P<bezug>(?:(?:'(?:[^']|'')+'|\w+)!)?\$?[A-Z]{1,3}\$?\d+(?![\w(]))
    |(?P<spalten>\$?[A-Z]{1,3}:\$?[A-Z]{1,3}(?!\w))|(?P<name>[A-Z][A-Z0-9.]*)(?=\()|(?P<zeichen><>|<=|>=|[-+*/&=<>(),:]))""", re.X)
ZELLE = re.compile(r"(?:(?P<blatt>'(?:[^']|'')+'|\w+)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)$")


class NichtRechenbar(Exception):
    pass


class Fehlerwert(Exception):
    """#NV, #WERT! und so weiter"""


def _nr(spalte):
    n = 0
    for b in spalte:
        n = n * 26 + ord(b) - 64
    return n


class Bereich:
    def __init__(self, blatt, s1, z1, s2=None, z2=None):
        self.blatt, self.s1, self.z1, self.s2, self.z2 = blatt, s1, z1, s2 or s1, z2 or z1


def _teile(formel):
    aus, i, formel = [], 0, formel.strip()
    while i < len(formel):
        m = TEIL.match(formel, i)
        if not m:
            raise NichtRechenbar(formel[i:i + 20])
        aus.append((m.lastgroup, m[m.lastgroup]))
        i = m.end()
    return aus


class _Leser:
    """Formel -> verschachtelte Tupel. Vorrang wie in Excel: Vergleich, &, Strich, Punkt, Vorzeichen."""
    STUFEN = (("=", "<>", "<", ">", "<=", ">="), ("&",), ("+", "-"), ("*", "/"))

    def __init__(self, formel):
        self.t, self.i = _teile(formel), 0

    def _naechstes(self):
        return self.t[self.i] if self.i < len(self.t) else (None, None)

    def _nimm(self, zeichen):
        if self._naechstes() != ("zeichen", zeichen):
            raise NichtRechenbar(zeichen)
        self.i += 1

    def alles(self):
        a = self.stufe(0)
        if self.i < len(self.t):
            raise NichtRechenbar(str(self._naechstes()))
        return a

    def stufe(self, n):
        if n == len(self.STUFEN):
            return self.vorzeichen()
        a = self.stufe(n + 1)
        while self._naechstes()[0] == "zeichen" and self._naechstes()[1] in self.STUFEN[n]:
            z = self.t[self.i][1]
            self.i += 1
            a = ("op", z, a, self.stufe(n + 1))
        return a

    def vorzeichen(self):
        if self._naechstes() == ("zeichen", "-"):
            self.i += 1
            return ("op", "-", ("wert", 0), self.vorzeichen())
        return self.wert()

    def wert(self):
        art, x = self._naechstes()
        self.i += 1
        if art == "zahl":
            return ("wert", float(x) if "." in x else int(x))
        if art == "text":
            return ("wert", x.replace('""', '"'))
        if art == "spalten":
            return ("spalten", x)
        if art == "bezug":
            if self._naechstes() == ("zeichen", ":"):
                self.i += 1
                art2, y = self._naechstes()
                if art2 != "bezug":
                    raise NichtRechenbar(str(y))
                self.i += 1
                return ("bezug", x, y)
            return ("bezug", x, None)
        if art == "name":
            self._nimm("(")
            p = []
            while self._naechstes() != ("zeichen", ")"):
                p.append(self.stufe(0))
                if self._naechstes() == ("zeichen", ","):
                    self.i += 1
            self._nimm(")")
            return ("ruf", x, p)
        if (art, x) == ("zeichen", "("):
            a = self.stufe(0)
            self._nimm(")")
            return a
        raise NichtRechenbar(str(x))


def _text(x):
    if x is None:
        return ""
    if isinstance(x, bool):
        return "WAHR" if x else "FALSCH"
    if isinstance(x, float):
        return str(int(x)) if x.is_integer() else repr(round(x, 10)).replace(".", ",")
    return str(x)


def _zahl(x):
    if x is None:
        return 0
    if isinstance(x, str):
        try:
            return float(x) if "." in x else int(x)
        except ValueError:
            raise Fehlerwert("#VALUE!") from None
    return x


def _vergleich(z, a, b):
    if a is None:
        a = "" if isinstance(b, str) else 0
    if b is None:
        b = "" if isinstance(a, str) else 0
    rang = [2 if isinstance(x, bool) else 1 if isinstance(x, str) else 0 for x in (a, b)]
    a, b = ((rang[n], x.lower() if isinstance(x, str) else x) for n, x in enumerate((a, b)))
    return {"=": a == b, "<>": a != b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b}[z]


class Rechner:
    """blaetter: {Name: XML}, texte: gemeinsame Texte der Mappe."""

    def __init__(self, blaetter, texte):
        self.werte, self.formeln, self.zeilen, self.offen, self.baum = {}, {}, {}, set(), {}
        for blatt, xml in blaetter.items():
            geteilt = {}
            for attr, innen in re.findall(r"<(?:\w+:)?c(\s[^>]*?)(?:/>|(?<!/)>(.*?)</(?:\w+:)?c>)", xml, re.S):
                if not innen:
                    continue
                spalte, zeile = re.match(r"([A-Z]+)(\d+)", re.search(r'\sr="(\w+)"', attr)[1]).groups()
                ort, art = (blatt, _nr(spalte), int(zeile)), (re.search(r'\st="(\w+)"', attr) or ["", "n"])[1]
                self.zeilen[blatt] = max(self.zeilen.get(blatt, 0), ort[2])
                f = re.search(r"<(?:\w+:)?f((?:\s[^>]*?)?)(?:/>|>([^<]*)</(?:\w+:)?f>)", innen)
                if f:
                    text, si = unescape(f[2] or ""), re.search(r'\ssi="(\d+)"', f[1])
                    if si and text:
                        geteilt[si[1]] = (text, ort)
                    if si and not text:
                        text, von = geteilt[si[1]]
                        self.formeln[ort] = (text, ort[1] - von[1], ort[2] - von[2])
                    else:
                        self.formeln[ort] = (text, 0, 0)
                    continue
                if art == "inlineStr":
                    self.werte[ort] = "".join(unescape(t) for t in re.findall(r"<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<", innen))
                elif v := re.search(r"<(?:\w+:)?v>([^<]*)<", innen):
                    v = unescape(v[1])
                    self.werte[ort] = texte[int(v)] if art == "s" else v if art == "str" else v == "1" if art == "b" else float(v) if re.search(r"[.eE]", v) else int(v)

    def zelle(self, ort):
        if ort in self.werte:
            w = self.werte[ort]
            if isinstance(w, Fehlerwert):
                raise w
            return w
        if ort not in self.formeln:
            return None
        if ort in self.offen:
            raise NichtRechenbar(f"Kreis {ort}")
        self.offen.add(ort)
        text, ds, dz = self.formeln[ort]
        try:
            if text not in self.baum:
                self.baum[text] = _Leser(text).alles()
            w = self._einzeln(self._rechne(self.baum[text], ort, ds, dz))
            w = 0 if w is None else w
        except Fehlerwert as e:
            w = e
        self.offen.discard(ort)
        self.werte[ort] = w
        return self.zelle(ort)

    def _bezug(self, text, ort, ds=0, dz=0):
        m = ZELLE.match(text)
        if not m:
            raise Fehlerwert("#REF!")
        blatt = m["blatt"].strip("'") if m["blatt"] else ort[0]
        return Bereich(blatt, _nr(m[3]) + (0 if m[2] else ds), int(m[5]) + (0 if m[4] else dz))

    def _einzeln(self, x):
        if not isinstance(x, Bereich):
            return x
        if (x.s1, x.z1) != (x.s2, x.z2):
            raise NichtRechenbar("Bereich als Wert")
        return self.zelle((x.blatt, x.s1, x.z1))

    def _zellen(self, b):
        return [(b.blatt, s, z) for z in range(b.z1, b.z2 + 1) for s in range(b.s1, b.s2 + 1)]

    def _rechne(self, a, ort, ds, dz):
        art = a[0]
        if art == "wert":
            return a[1]
        if art == "bezug":
            x = self._bezug(a[1], ort, ds, dz)
            if a[2]:
                y = self._bezug(a[2], (x.blatt, 0, 0), ds, dz)
                x = Bereich(x.blatt, min(x.s1, y.s1), min(x.z1, y.z1), max(x.s1, y.s1), max(x.z1, y.z1))
            return x
        if art == "spalten":
            s = [_nr(t.lstrip("$")) + (0 if t[0] == "$" else ds) for t in a[1].split(":")]
            return Bereich(ort[0], s[0], 1, s[1], self.zeilen[ort[0]])
        wert = lambda b: self._einzeln(self._rechne(b, ort, ds, dz))
        if art == "op":
            x, y = wert(a[2]), wert(a[3])
            if a[1] == "&":
                return _text(x) + _text(y)
            if a[1] not in "+-*/":
                return _vergleich(a[1], x, y)
            x, y = _zahl(x), _zahl(y)
            if a[1] == "/":
                if not y:
                    raise Fehlerwert("#DIV/0!")
                return x // y if isinstance(x, int) and isinstance(y, int) and x % y == 0 else x / y
            return x + y if a[1] == "+" else x - y if a[1] == "-" else x * y
        name, p = a[1], a[2]
        if name == "IF":
            return self._rechne(p[1], ort, ds, dz) if _zahl(wert(p[0])) else self._rechne(p[2], ort, ds, dz) if len(p) > 2 else False
        if name in ("AND", "OR"):
            return (all if name == "AND" else any)([bool(_zahl(wert(b))) for b in p])
        if name == "NOT":
            return not _zahl(wert(p[0]))
        if name == "CONCATENATE":
            return "".join(_text(wert(b)) for b in p)
        if name == "LEFT":
            n = _zahl(wert(p[1]))
            if n < 0:
                raise Fehlerwert("#VALUE!")
            return _text(wert(p[0]))[:int(n)]
        if name == "FIND":
            i = _text(wert(p[1])).find(_text(wert(p[0])))
            if i < 0:
                raise Fehlerwert("#VALUE!")
            return i + 1
        if name == "ISNUMBER":
            x = wert(p[0])
            return isinstance(x, (int, float)) and not isinstance(x, bool)
        if name == "INDIRECT":
            return self._bezug(_text(wert(p[0])), ort)
        werte = [self._rechne(b, ort, ds, dz) for b in p]
        if name == "ROW":
            return werte[0].z1 if werte else ort[2]
        if name == "ISBLANK":
            return isinstance(werte[0], Bereich) and self._einzeln(werte[0]) is None
        if name == "SUM":
            s = 0
            for x in werte:
                s += sum(w for o in self._zellen(x) if isinstance(w := self.zelle(o), (int, float)) and not isinstance(w, bool)) if isinstance(x, Bereich) else _zahl(x)
            return s
        if name == "COUNTIF":
            such, da = self._einzeln(werte[1]), [self.zelle(o) for o in self._zellen(werte[0])]
            if such == "<>":
                return sum(w is not None for w in da)
            return sum(w is not None and _vergleich("=", w, such) for w in da)
        if name == "MATCH":
            such = self._einzeln(werte[0])
            for n, o in enumerate(self._zellen(werte[1]), 1):
                if (w := self.zelle(o)) is not None and _vergleich("=", w, such):
                    return n
            raise Fehlerwert("#N/A")
        if name == "INDEX":
            o = self._zellen(werte[0])[int(_zahl(self._einzeln(werte[1]))) - 1]
            return Bereich(*o)
        raise NichtRechenbar(name)

    def trage_ein(self, blatt, xml):
        """Dasselbe Blatt mit den ausgerechneten Ergebnissen."""
        def neu(m):
            f = re.match(r"\s*<((?:\w+:)?)f(?:\s[^>]*?)?(?:/>|>[^<]*</(?:\w+:)?f>)", m[3] or "")
            if not f:
                return m[0]
            p, (spalte, zeile) = m[1], re.match(r"([A-Z]+)(\d+)", re.search(r'\sr="(\w+)"', m[2])[1]).groups()
            try:
                w = self.zelle((blatt, _nr(spalte), int(zeile)))
            except Fehlerwert as e:
                w = e
            typ, text = (("b", str(int(w))) if isinstance(w, bool) else ("e", str(w)) if isinstance(w, Fehlerwert) else ("str", escape(w, quote=False)) if isinstance(w, str)
                         else ("", str(int(w)) if float(w).is_integer() else repr(w)))
            typ = f' t="{typ}"' if typ else ""
            attr = re.sub(r'\st="\w*"', typ, m[2], count=1) if re.search(r'\st="', m[2]) else m[2] + typ
            return f"<{p}c{attr}>{f[0]}" + (f"<{p}v>{text}</{p}v>" if text else f"<{p}v/>") + f"</{p}c>"
        return re.sub(r"<((?:\w+:)?)c(\s[^>]*?)(?<!/)>(.*?)</(?:\w+:)?c>", neu, xml, flags=re.S)
