"""„Danke an unsere Sponsoren“ im Stream: nach jedem Durchgang das ganze Bild, alle Firmen zusammen (Daniel, 02.01.2027).

Namen und Logos werden auf der Bedienseite eingetragen und bleiben im Ordner „daten“, sie kommen nie per Update. Ohne Eintrag erscheint
nichts. Gezeigt wird ueber dieselbe Warteschlange wie die besonderen Momente, vor „Wir suchen Mitglieder“, siehe RANG in momente.py."""
import base64
import json
import os
import re
import secrets

ART, DAUER = "sponsoren", 10
NACH = 5.0       # so viele Sekunden nach dem Ende des Durchgangs, damit alles andere vorher an die Reihe kommt
HOECHSTENS = 12  # mehr passen nicht lesbar auf die Tafel
GROSS = 1_500_000


class Sponsoren:
    def __init__(self, ordner, momente):
        self.ordner, self.momente, self._seit = ordner, momente, None
        try:
            self.d = json.loads((ordner / "liste.json").read_text("utf-8"))
        except (OSError, ValueError):
            self.d = {"an": True, "liste": []}

    def _sichere(self):
        self.ordner.mkdir(parents=True, exist_ok=True)
        neu = self.ordner / "liste.neu"
        neu.write_text(json.dumps(self.d, ensure_ascii=False, indent=1), "utf-8")
        os.replace(neu, self.ordner / "liste.json")

    def sieh(self, zeit, pause, durchgang, gezeigt):
        """pause: Der Durchgang ist zu Ende und der naechste hat noch nicht begonnen; gezeigt: Liste im Spielstand."""
        if not pause:
            self._seit = None
            self.momente.brich_ab(ART)   # es geht weiter
            return
        self._seit = self._seit or zeit
        marke = f"{ART}-{durchgang}"
        if self.d["an"] and self.d["liste"] and zeit - self._seit >= NACH and marke not in gezeigt:
            gezeigt.append(marke)
            self._zeige(zeit)

    def _zeige(self, zeit, probe=False):
        self.momente.stelle_an(zeit, ART, DAUER, probe, {"firmen": [dict(f) for f in self.d["liste"]]})

    def stand(self):
        return self.d

    def logo(self, kennung):
        """Datei des Logos oder None."""
        p = self.ordner / f"{kennung}.png"
        return p if any(f["id"] == kennung and f["logo"] for f in self.d["liste"]) and p.is_file() else None

    def aktion(self, zeit, p):
        if p.get("probe"):
            if not self.d["liste"]:
                raise ValueError("Bitte zuerst einen Sponsor eintragen.")
            return self._zeige(zeit, True)
        if "an" in p:
            self.d["an"] = bool(p["an"])
            if not self.d["an"]:
                self.momente.brich_ab(ART)
        if "weg" in p:
            weg = [f for f in self.d["liste"] if f["id"] == p["weg"]]
            self.d["liste"] = [f for f in self.d["liste"] if f["id"] != p["weg"]]
            self._sichere()
            for f in weg:
                (self.ordner / f"{f['id']}.png").unlink(missing_ok=True)
            return
        if "name" in p:
            name = " ".join(str(p["name"]).split())[:40]
            if not name:
                raise ValueError("Bitte den Namen der Firma eintragen.")
            if len(self.d["liste"]) >= HOECHSTENS:
                raise ValueError(f"Auf die Tafel passen höchstens {HOECHSTENS} Firmen.")
            kennung = secrets.token_hex(6)
            if p.get("logo"):   # die Bedienseite macht aus jedem Bild ein kleines PNG
                try:
                    roh = base64.b64decode(re.sub(r"^data:image/png;base64,", "", str(p["logo"])), validate=True)
                except ValueError:
                    roh = b""
                if roh[:8] != b"\x89PNG\r\n\x1a\n" or len(roh) > GROSS:
                    raise ValueError("Das Logo lässt sich nicht lesen. Bitte ein anderes Bild nehmen.")
                self.ordner.mkdir(parents=True, exist_ok=True)
                (self.ordner / f"{kennung}.png").write_bytes(roh)
            self.d["liste"].append({"id": kennung, "name": name, "logo": bool(p.get("logo"))})
        self._sichere()
