"""Updates per Knopf: holt eine neue Fassung aus der Ablage der Vereins-App.

Eingespielt wird nur, was mit dem geheimen Schluessel des Vereins unterschrieben ist und neuer ist als diese Fassung.
Hier wird nur der Ordner "programm.neu" vorbereitet. Getauscht wird in "Liveticker starten.bat", wenn das Programm
beendet ist; die vorige Fassung bleibt als "programm.alt" liegen. Der Ordner "daten" wird nie angefasst."""
import gzip
import hashlib
import io
import json
import math
import os
import re
import shutil
import threading
import time
import urllib.request
from pathlib import Path
from urllib.parse import quote

HIER = Path(__file__).resolve().parent
NEU, ALT = HIER.with_name("programm.neu"), HIER.with_name("programm.alt")
ABLAGE = os.environ.get("LIVETICKER_APP", "https://skc-nordrach.github.io") + "/liveticker/"
NEUSTART = 75   # mit diesem Code beendet, tauscht "Liveticker starten.bat" die Ordner und startet neu
BLEIBT = "spieler.txt"   # kommt nie aus dem Internet, die Liste auf dem PC gilt weiter
SCHLUESSEL = int(
     "A6F6149A849B604D334F3FF49FFFA045FDD92FD2BE72BCD8317A06550C33326AD4B099AE9267D2CBF2B1E327DE71AC07"
     "079761ED212E9978A8CF34B4BF4C8607E3703C83B8EDA993AD6D597BAA6E90717B3001B67AEAD47CB403AE7CD4A44588"
     "37DF360843B530D73E9A76839C4803F496CA0C895843596661AE76BD69D10B358024AF56F6FA0196A39F8FA7C592A1C0"
     "AB94DB7AFA2E233F42BBC1C64742C894C5A92D7729B760EA28FBDF55AD571016FEB566AD8B091F592C86DA0076E0417A"
     "11FF63E526C09D632B2C2F57173D837DE82F27FBF9416FDE2498BA059D91B7ADB74B68ED6AC923D9E2CDCDF8A82589A3"
     "BC023D3B4D6F849ADC7F07702011C7EAEB7DC8B8684BE23E6085251CF1FD2960568628D9670118D5B644C40D30D6C88B"
     "3E12D5A03D974668F9D0D4EA46E20A9824230BE997D9EF351423C725A67E03A8396D380615E088DD5458EB7812945434"
     "42A000B1F007C929EC91774497BB9FDA3664D534B14F46988E9EEB439787F6A2592115B7B997CE0F8664300E8E6E108B", 16)
_KOPF = bytes.fromhex("3031300d060960864801650304020105000420")   # SHA-256 nach PKCS #1 v1.5


def echt(inhalt, unterschrift):
    """RSA-Unterschrift pruefen, ohne Zusatzbausteine."""
    n = (SCHLUESSEL.bit_length() + 7) // 8
    if len(unterschrift) != n:
        return False
    soll = _KOPF + hashlib.sha256(inhalt).digest()
    soll = b"\0\1" + b"\xff" * (n - len(soll) - 3) + b"\0" + soll
    return pow(int.from_bytes(unterschrift, "big"), 65537, SCHLUESSEL).to_bytes(n, "big") == soll


def _hole(pfad, grenze):
    frage = urllib.request.Request(ABLAGE + pfad, headers={"Accept-Encoding": "gzip"})
    with urllib.request.urlopen(frage, timeout=20) as r:
        daten = r.read(grenze + 1)
        if r.headers.get("Content-Encoding") == "gzip":
            with gzip.GzipFile(fileobj=io.BytesIO(daten)) as g:
                daten = g.read(grenze + 1)
    if len(daten) > grenze:
        raise ValueError("Datei zu groß")
    return daten


def lies_stand(roh):
    """Prueft stand.json und liefert den Inhalt."""
    huelle = json.loads(roh)
    inhalt = huelle["inhalt"].encode()
    if not echt(inhalt, bytes.fromhex(huelle["unterschrift"])):
        raise ValueError("Die Unterschrift des Updates stimmt nicht.")
    d = json.loads(inhalt)
    for p in d["dateien"]:
        if not re.fullmatch(r"(?:[a-z]+/)?[\w-][\w.-]*", p) or p == BLEIBT:
            raise ValueError("Unerlaubte Datei im Update")
    return d


def fassung(ordner=HIER):
    try:
        return json.loads((ordner / "fassung.json").read_text("utf-8"))
    except (OSError, ValueError):
        return {"nr": 0, "datum": "", "neu": ""}


def bereite_vor(d):
    """Baut programm.neu vollstaendig auf. Erst die Datei "fertig" am Ende gibt den Ordner zum Tausch frei."""
    shutil.rmtree(NEU, ignore_errors=True)
    for p, summe in d["dateien"].items():
        hier = HIER / p
        daten = hier.read_bytes() if hier.is_file() else b""
        if hashlib.sha256(daten).hexdigest() != summe:
            # die Fassung in der Adresse umgeht alte Zwischenspeicher
            # nur was sich geaendert hat, Logos und Schriften liegen schon hier
            daten = _hole(f"programm/{quote(p)}?v={d['nr']}", 20_000_000)
            if hashlib.sha256(daten).hexdigest() != summe:
                raise ValueError("Das Update ist noch nicht vollständig bereitgestellt. Bitte in einer Stunde noch einmal versuchen.")
        (NEU / p).parent.mkdir(parents=True, exist_ok=True)
        (NEU / p).write_bytes(daten)
    if fassung(NEU)["nr"] != d["nr"]:
        raise ValueError("Das Update passt nicht zusammen.")
    shutil.copyfile(HIER / BLEIBT, NEU / BLEIBT)
    (NEU / "fertig").write_text("ok")


class Update(threading.Thread):
    """Sieht beim Start und danach einmal am Tag nach (rund 5 KB). Klappt das nicht, stoert es den Liveticker nicht."""

    def __init__(self, gesperrt, beende, rest):
        """gesperrt() liefert den Grund, warum gerade nicht aktualisiert werden darf, oder "".
        beende() sichert alles und beendet das Programm zum Neustart, liefert sonst den Grund.
        rest() liefert die Sekunden, bis es erlaubt ist, 0: sofort, None: offen, weil ein Spiel laeuft."""
        super().__init__(daemon=True)
        self.gesperrt, self.beende, self.rest = gesperrt, beende, rest
        self.hier, self.neu, self.text = fassung(), None, self._gescheitert()
        self._merke = None   # vorgemerkt: startet von selbst, sobald die Bahnen ruhig sind
        self.melden, self.laeuft = False, False   # melden: Meldung in der Mitte, nur beim Start
        self._erstes = True

    def _gescheitert(self):
        """Hinweis, wenn "Liveticker starten.bat" das letzte Update nicht uebernehmen konnte, sonst "".

        Die Datei selbst kommt nie per Update und meldet das nur im schwarzen Fenster oder gar nicht."""
        nr = fassung()["nr"]
        if (NEU / "fertig").is_file():   # der Tausch ging nicht, ein Ordner war noch in Benutzung
            return (f"Das Update ist beim Neustart nicht übernommen worden, Fassung {nr} läuft weiter. Bitte alle Fenster "
                    "schließen, in denen der Ordner des Livetickers offen ist, und das Update noch einmal starten.")
        # jede Fassung, die einmal lief, hat "laeuft": fehlt es in der neueren, ist sie nicht gestartet
        if fassung(ALT)["nr"] > nr and not (ALT / "laeuft").is_file():
            return f"Fassung {fassung(ALT)['nr']} ist nicht gestartet, Fassung {nr} läuft weiter."
        return ""

    def run(self):
        shutil.rmtree(NEU, ignore_errors=True)   # Rest eines abgebrochenen Updates
        while True:
            time.sleep(24 * 3600 if self.suche() else 600)

    def suche(self):
        if self.hier.get("eigen"):   # Fassung mit Zusatz, den das naechste Update noch nicht kennt: es wuerde ihn entfernen
            return True
        try:
            d = lies_stand(_hole(f"stand.json?t={int(time.time())}", 200_000))
        except Exception:
            return False
        self.neu = d if d["nr"] > self.hier["nr"] else None
        # wer gerade zurueckgegangen ist, wird nicht bei jedem Start wieder gefragt
        if self._erstes and self.neu and not self.gesperrt() and fassung(ALT)["nr"] < d["nr"]:
            self.melden = True
        self._erstes = False
        return True

    def stand(self):
        return {"hier": self.hier, "neu": self.neu and {k: self.neu[k] for k in ("nr", "datum", "neu")},
                "melden": self.melden and not self.laeuft, "gesperrt": self.gesperrt(), "laeuft": self.laeuft, "text": self.text,
                "rest": (r := self.rest()) and math.ceil(r), "vorgemerkt": bool(self._merke),
                "zurueck": fassung(ALT) if (ALT / "liveticker.py").is_file() else None}

    def merke(self, an):
        """Merkt das Update vor oder hebt das auf. Waehrend eines Spiels geht es nicht, da ist das Ende offen."""
        if not an:
            self._merke = None
            return
        if self.laeuft or self._merke:
            return
        if not self.neu:
            raise ValueError("Es gibt kein Update.")
        rest = self.rest()
        if rest is None:
            raise ValueError(self.gesperrt() or "Das Update geht gerade nicht.")
        if not rest:
            return self.starte()
        self.melden, self.text, self._merke = False, "", object()
        threading.Thread(target=self._warte, args=(self._merke,), daemon=True).start()

    def _warte(self, merke):
        while True:
            time.sleep(1)
            if self._merke is not merke:   # aufgehoben, vielleicht schon neu vorgemerkt
                return
            rest = self.rest()
            if rest:
                continue
            self._merke = None
            if rest is None:
                self.text = "Ein Spiel hat begonnen, das vorgemerkte Update ist aufgehoben."
                return
            try:
                self.starte()
            except ValueError as e:   # genau jetzt hat ein Spiel oder ein Wurf begonnen
                self.text = str(e)
            return

    def starte(self, zurueck=False):
        if self.laeuft:
            return
        if grund := self.gesperrt():
            raise ValueError(grund)
        if not zurueck and not self.neu:
            raise ValueError("Es gibt kein Update.")
        if zurueck and not (ALT / "liveticker.py").is_file():
            raise ValueError("Es gibt keine vorige Fassung.")
        self.laeuft, self.melden, self.text, self._merke = True, False, "", None
        threading.Thread(target=self._spiele_ein, args=(zurueck,), daemon=True).start()

    def _spiele_ein(self, zurueck):
        try:
            if zurueck:
                shutil.copyfile(HIER / BLEIBT, ALT / BLEIBT)
                (ALT / "zurueck").write_text("ok")
            else:
                bereite_vor(self.neu)
            (HIER / "laeuft").write_text("ok")
            time.sleep(1.5)   # die Bedienseite soll noch erfahren, dass es losgeht
            self.text = self.beende()   # kommt nur zurueck, wenn inzwischen ein Spiel begonnen hat
        except ValueError as e:
            self.text = str(e)
        except Exception:
            self.text = "Das Update konnte nicht geladen werden. Ist der PC mit dem Internet verbunden?"
        (ALT / "zurueck").unlink(missing_ok=True)
        shutil.rmtree(NEU, ignore_errors=True)
        self.laeuft = False
