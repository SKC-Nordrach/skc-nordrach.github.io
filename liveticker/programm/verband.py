"""Unterlagen des Verbands auf diesem PC: Spielnummern, Passnummern und die leere Excel fuer den Spielbericht.

Alles liegt in daten/verband und kommt nie ueber ein Update, denn Updates sind oeffentlich und Passnummern nicht.
passnummern.txt: Name, Vorname;Club;Nummer    spielplan.txt: Datum;Beginn;Heim;Gast;Spielnummer;Spieltag;Liga;Ort;Bahn von;Bahn bis
eigene_paesse.txt: von Hand eingetragene Nummern, aufgebaut wie passnummern.txt    altersklassen.txt: Passnummer;Altersklasse
"""
import re
import unicodedata

from uebertragung import gleicher_gegner

FELDER = ("datum", "anpfiff", "heim", "gast", "spiel_id", "spieltag", "liga", "spielort", "bahn_von", "bahn_bis")


def glatt(name):
    t = name.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", t))


class Verband:
    def __init__(self, ordner):
        self.ordner = ordner

    def _zeilen(self, datei, felder):
        try:
            text = (self.ordner / datei).read_text("utf-8-sig")
        except (OSError, UnicodeDecodeError):
            return []
        zeilen = [[f.strip() for f in z.split(";")] for z in text.splitlines()]
        return [z for z in zeilen if len(z) == felder]

    def vorlage(self):
        try:
            return (self.ordner / "Blanko.xlsx").read_bytes()
        except OSError:
            raise ValueError("Die leere Excel-Vorlage fehlt auf diesem PC (daten\\verband\\Blanko.xlsx). "
                             "Bitte die Excel von kegel-sport.info auswählen.") from None

    def spiel(self, heim, gast, tag):
        """Das Heimspiel aus dem Spielplan oder None. Eine Paarung gibt es zu Hause nur einmal je Saison."""
        treffer = [dict(zip(FELDER, z)) for z in self._zeilen("spielplan.txt", len(FELDER))
                   if gleicher_gegner(heim, z[2]) and gleicher_gegner(gast, z[3])]
        if len(treffer) > 1:   # Mannschaft ohne Nummer eingetragen
            treffer = [s for s in treffer if s["datum"] == tag]
        return treffer[0] if len(treffer) == 1 else None

    def paesse(self, verein):
        """{Name: Passnummer} eines Clubs. Steht ein Name dort zweimal, fehlt er: lieber keine Nummer als eine falsche."""
        aus, doppelt = {}, set()
        for name, club, nr in self._zeilen("passnummern.txt", 3):
            if gleicher_gegner(verein, club):
                if aus.get(name, nr) != nr:
                    doppelt.add(name)
                aus[name] = nr
        return {n: p for n, p in aus.items() if n not in doppelt} | self._eigene(verein)

    def altersklassen(self):
        """{Passnummer: Altersklasse}, geschrieben wie im Spielbericht des Verbands, zum Beispiel „Sen.B m“."""
        return dict(self._zeilen("altersklassen.txt", 2))

    def _eigene(self, verein):
        return {name: nr for name, club, nr in self._zeilen("eigene_paesse.txt", 3) if gleicher_gegner(verein, club)}

    def merke(self, verein, name, nr):
        """Von Hand eingetragene Passnummer, damit sie beim naechsten Mal da ist."""
        name, club = (re.sub(r"[;\s]+", " ", x).strip() for x in (name, re.sub(r"\s+[XM]?\d$", "", verein.strip())))
        if not re.fullmatch(r"\d{1,9}", nr):
            raise ValueError(f"{name}: Die Passnummer besteht nur aus Ziffern.")
        if not name or not club or self.paesse(verein).get(name) == nr:
            return
        alt = [z for z in self._zeilen("eigene_paesse.txt", 3) if (glatt(z[0]), glatt(z[1])) != (glatt(name), glatt(club))]
        self.ordner.mkdir(parents=True, exist_ok=True)
        (self.ordner / "eigene_paesse.txt").write_text("".join(";".join(z) + "\n" for z in [*alt, [name, club, nr]]), "utf-8")

    def heimspiele(self, von, bis):
        """Spiele aus dem Spielplan zwischen zwei Tagen (JJJJ-MM-TT)."""
        return [s for z in self._zeilen("spielplan.txt", len(FELDER)) if von <= (s := dict(zip(FELDER, z)))["datum"] <= bis]
