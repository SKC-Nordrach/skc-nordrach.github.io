"""Liveticker SKC Nordrach: liest die Anzeigetafeln aus dem Kamerabild und liefert die Live-Tabelle fuer OBS.

Laeuft nur auf diesem PC (127.0.0.1). Ins Internet geht nur der Zwischenstand fuer die Vereins-App, und nur wenn
ein Code eingetragen und ein Spiel gewaehlt ist (uebertragung.py). Bilder und Kamera-Anmeldung bleiben hier.
"""
import base64
import copy
import json
import os
import re
import sys
import threading
import time
import webbrowser
import zlib
from collections import deque
from datetime import date, datetime, timedelta
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, quote, urlsplit

os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")
import cv2  # noqa: E402
import numpy as np  # noqa: E402

import aufstellung  # noqa: E402
import autostart  # noqa: E402
import excelbericht  # noqa: E402
from bahntafel import Bahntafel  # noqa: E402
import fernseher  # noqa: E402
from haenger import Haenger  # noqa: E402
from highlights import Highlights, wer  # noqa: E402
import kapitel  # noqa: E402
import lieder  # noqa: E402
from momente import EIGENE, Momente, aus_spielen, schluessel, spielerwerte  # noqa: E402
from werbung import Werbung  # noqa: E402
from leser import Ansicht, Bahnleser, entzerre, finde_tafeln, gefallene  # noqa: E402
from sponsoren import Sponsoren  # noqa: E402
from spiel import PLAN, TEAMS, Spiel, mit_startern  # noqa: E402
from uebertragung import Uebertragung, gleicher_gegner, meldung, passendes_spiel  # noqa: E402
from vergleich import Vergleich  # noqa: E402
from gaeste import Gaeste, ohne_namen  # noqa: E402
from kegelspiel import SPIELE, Kegelspiele, wahl  # noqa: E402
import spiele10  # noqa: E402,F401  (traegt seine Spiele in SPIELE ein)
from kugel import erwartet, gasse, vorderer  # noqa: E402
from video import Mitschnitt  # noqa: E402
from tempo import Tempo, erste_reihe  # noqa: E402
from tagesplan import _beginn, merke, modus  # noqa: E402
from update import NEUSTART, Update  # noqa: E402
from protokoll import protokoll  # noqa: E402
from stream import VORHER, Stream, titel  # noqa: E402
from verband import Verband  # noqa: E402
from youtube import YoutubeFehler  # noqa: E402
from wuerfe import KEGEL_SPAETER, Bahn, Vorab, Wuerfe, fertig_um, fuer_app, geraeumt, laufend, mit_vorab, ohne_offene_null, stand as wurfstand, tempo  # noqa: E402

HIER = Path(__file__).resolve().parent
DATEN = Path(os.environ.get("LIVETICKER_DATEN", HIER.parent / "daten"))
PORT = 8765
STARTER = HIER.parent / "Liveticker starten.bat"
STATISTIK_BIS = 900   # so lange nach dem letzten Wurf darf die Statistik eines Durchgangs noch kommen (Sekunden)
TAKT = .35  # Sekunden zwischen zwei Auswertungen
PFADE = ("/live/av0", "/1", "/stream1", "/live/0/MAIN", "/h264", "/")  # erster Pfad laut FoMaKo-Anleitung


def _marke(paket):
    return zlib.crc32(json.dumps(paket, sort_keys=True).encode())


def lade(name, sonst):
    try:
        return json.loads((DATEN / name).read_text("utf-8"))
    except (OSError, ValueError):
        return sonst


def sichere(name, wert):
    DATEN.mkdir(parents=True, exist_ok=True)
    neu = DATEN / (name + ".neu")
    neu.write_text(json.dumps(wert, ensure_ascii=False, indent=1), "utf-8")
    os.replace(neu, DATEN / name)


LISTE_GILT = 21   # Tage, so lange darf die Schnittliste des Verbands fuer eine Einblendung alt sein


class Kamera(threading.Thread):
    """Haelt immer das neueste Bild bereit und verbindet sich bei Ausfall neu."""

    def __init__(self):
        super().__init__(daemon=True)
        self.bild, self.zeit = None, 0.0
        self.meldung = "Noch keine Kamera eingetragen."
        self.adresse, self.benutzer, self.passwort = "", "", ""
        self._neu = threading.Event()
        self.mitschnitt = self.tempo = None

    def setze(self, adresse, benutzer, passwort):
        self.adresse, self.benutzer, self.passwort = adresse.strip(), benutzer.strip(), passwort
        self.bild = None
        self.meldung = "Verbinde mit der Kamera ..." if self.adresse else "Noch keine Kamera eingetragen."
        self._neu.set()

    def _quellen(self):
        a = self.adresse
        if Path(a).is_file():  # Videodatei oder Bild zum Ausprobieren
            return [a]
        if a.startswith("rtsp://"):
            return [a]
        a = re.sub(r"^https?://", "", a).strip("/")
        if ":" not in a:
            a += ":554"
        anmeldung = [(self.benutzer, self.passwort)] if self.benutzer else [None, ("admin", "admin")]
        r = []
        for p in PFADE:
            for n in anmeldung:
                r.append("rtsp://" + (f"{quote(n[0], safe='')}:{quote(n[1], safe='')}@" if n else "") + a + p)
        return r

    def run(self):
        while True:
            if not self.adresse:   # noch keine Kamera eingetragen: nichts versuchen
                self._neu.wait(3)
                self._neu.clear()
                continue
            self._neu.clear()
            for q in self._quellen():
                if self._neu.is_set():
                    break
                if self._lies(q):
                    break
            else:
                self.meldung = ("Keine Verbindung zur Kamera. Bitte IP-Adresse prüfen. Verlangt die Kamera "
                                "ein Passwort, unten bei „Anmeldung“ eintragen.")
            self._neu.wait(3)

    def _lies(self, quelle):
        datei = Path(quelle).is_file()
        cap = cv2.VideoCapture(quelle, cv2.CAP_FFMPEG, [cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 5000,
                                                        cv2.CAP_PROP_READ_TIMEOUT_MSEC, 5000])
        if not cap.isOpened():
            return False
        hatte = False
        naechstes = 0.0
        while not self._neu.is_set():
            if not cap.grab():
                break
            stempel = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
            if datei:
                time.sleep(1 / max(5, min(60, cap.get(cv2.CAP_PROP_FPS) or 25)))
            faellig, film = time.time() >= naechstes, self.mitschnitt and self.mitschnitt.will()
            miss = self.tempo and self.tempo.an   # dafuer zaehlt jedes Bild
            if not faellig and not film and not miss:
                continue
            ok, b = cap.retrieve()
            if not ok:
                break
            if film:
                self.mitschnitt.nimm(b)
            if miss:
                self.tempo.datei = datei
                self.tempo.nimm(b, stempel)
            if not faellig:
                continue
            naechstes = time.time() + TAKT * .8
            self.bild, self.zeit, hatte = b, time.time(), True
            self.meldung = "Kamera verbunden."
        cap.release()
        if hatte and not self._neu.is_set():
            self.meldung = "Verbindung zur Kamera unterbrochen, verbinde neu ..."
        return hatte


class Ticker(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True)
        self.sperre = threading.RLock()
        self.einst = lade("einstellungen.json", {"adresse": "", "benutzer": "", "passwort": "", "tafeln": None})
        self.spiel = Spiel(lade("spiel.json", None))
        self.naechstes = lade("naechstes.json", None)  # vorbereitetes Spiel: name, spieler, app_spiel, app_hand
        self.lieder = (None, [])   # Spiel in der App und die dort gewaehlten Lieder fuer die Probewuerfe
        self.leser = [Bahnleser() for _ in range(4)]
        self.anzeigen, self._platz = [Bahntafel() for _ in range(4)], None   # digitale Bahnanzeigen im Stream
        self.kamera = Kamera()
        self.kamera.setze(*(self.einst.get(k, "") for k in ("adresse", "benutzer", "passwort")))
        self.tafeln = None
        self.tv_zeit = 0.0  # zuletzt von der TV-Ansicht abgefragt
        self.spielnr = 0  # zaehlt hoch, wenn umgeschaltet wird
        self._lagen = deque(maxlen=15)
        self._basis, self._abweichung, self._erste = None, 0, []   # Ausgangslage der Tafeln im Bild
        self._verstellt = set()   # Bahnen, deren Tafel gerade verdeckt oder aufgeklappt ist
        self._probe, self._start = [0] * 4, [0] * 4  # so viele Bilder nacheinander gesehen, je Bahn
        self._geworfen, self._ohne = [(None, 0.0)] * 4, 0.0   # je Bahn: Wurfzahl und wann sie zuletzt stieg; seit wann niemand mitschreibt
        self._neue_zeiten()
        self.vorschau = None
        self.training = lade("training.json", None)  # laufendes Training: id und je Bahn [Spieler, Satz]
        self.kegelspiele = Kegelspiele(lade("kegelspiel.json", None), lambda d: sichere("kegelspiel.json", d))   # Spiele von Gruppen am Fernseher
        self.plan = lade("spielplan.json", [])  # Heimspiele aus der App, fuer Tage ohne Internet
        self.modus, self.grund = "", ""
        self._gemeldet = lade("gemeldet.json", {})  # Durchgaenge, die schon in der App stehen, mit Pruefzahl
        self._bewegt, self._passt = 0.0, [{} for _ in range(4)]
        self._luecke = [{} for _ in range(4)]   # je Bahn: wessen Satz davor unvollstaendig gelesen wurde, siehe _suche_luecke
        self.mitschnitt = self.kamera.mitschnitt = Mitschnitt(DATEN / "videos")
        self.tempo = self.kamera.tempo = Tempo()
        self.wuerfe = Wuerfe(DATEN / "wuerfe", self._neuer_wurf, self._miss_eigenen)
        self._wurf_da = [(None, 0.0)] * 4   # laufender Wurf je Bahn und seit wann er zu sehen ist
        self._fertige_wuerfe = {}   # Wurfdatei eines Spiels, das nach einem Neustart nur noch angezeigt wird
        self.momente, self._moment_zeit = Momente(), 0.0
        self.werbung, self.sponsoren = Werbung(self.momente), Sponsoren(DATEN / "sponsoren", self.momente)
        self._app_werte = lade("bestwerte.json", {})   # aus der App, fuer Tage ohne Internet
        self._gast_werte = lade("gaeste.json", {})     # ebenso, Bestleistungen der Gaeste eines Spiels
        self._satz_werte = None
        self._vorab = [Vorab() for _ in range(4)]   # laufender Wurf, bevor seine Kegel auf der Tafel stehen
        self._gast = [None] * 4   # laufender Satz der Gaeste
        self._alte_spiele = {}   # schon gelesene Dateien frueherer Spiele
        self._wurf_zeit, self._punkte, self._punkt_zeit = 0.0, [deque(maxlen=60) for _ in range(4)], 0.0
        if self.training:
            self.wuerfe.beginne("training", "Training", [], self.training["id"])
        self._gesichert = json.dumps(self.spiel.d)
        self.verband = Verband(DATEN / "verband")
        self.haenger = Haenger(lade("haenger.json", None), lambda d: sichere("haenger.json", d),
                               lambda: ("t", None) if self.modus == "training" else ("w", self.einst.get("app_spiel")))
        self.app = Uebertragung(self._fuer_app, lade("nachtrag.json", []), lambda n: sichere("nachtrag.json", n),
                                self._naechster_durchgang, self._durchgang_gemeldet, self._namen_aus_app,
                                self._training_fuer_app, self._trainingsnamen, self._lieder_aus_app, self._bestwerte_da, self._gaeste_da, self.verband, self.haenger)
        self.vergleich = Vergleich(self._fuer_vergleich)
        self.gaeste = Gaeste(self.app._rpc, self._gaeste_lage, self._gast_startet, self._gast_greift_ein)
        self._probezahl, self._probe_zuletzt = [(None, 0.0, 0, None)] * 4, 0.0   # je Bahn: Zahl, seit wann, so viele Bilder lang, zuletzt gueltige
        self.stream = Stream(DATEN / "stream.json", self._frage_stream, self._stream_lage, f"http://127.0.0.1:{PORT}/youtube")
        self.highlights = Highlights(DATEN / "highlights", self.stream)
        self.update = Update(self._update_gesperrt, self._beende_fuer_update, self._update_rest)
        self.autostart = autostart.setze(self.einst.get("autostart", True), STARTER)
        # nach einem Neustart dort weitermachen, wo es aufgehoert hat
        for i in range(4):
            b = self.spiel.belegung(i)
            e = self.spiel.d["erg"][b[0]][b[1]][b[2]] if b else None
            if e and self.spiel.d["laeuft"]:
                self.leser[i].stand, self.leser[i].fehl = (e["w"], e["k"]), e["f"]
        self._waehle_modus()   # auch wenn noch kein Kamerabild da ist

    def run(self):
        self.kamera.start()
        self.app.start()
        self.gaeste.start()
        self.vergleich.start()
        self.update.start()
        self.stream.start()
        self.highlights.start()
        self.mitschnitt.start()
        self.tempo.start()
        letzte = geraeumt = 0
        while True:
            t = time.time()
            if t - geraeumt > 3600:   # der PC kann wochenlang durchlaufen
                geraeumt = t
                try:
                    self.mitschnitt.raeume_auf()
                except Exception as e:  # ein gesperrtes Video darf das Mitschreiben nicht beenden
                    print("Videos nicht aufgeräumt:", e, file=sys.stderr)
            if self.kamera.bild is not None and self.kamera.zeit != letzte:
                letzte = self.kamera.zeit
                try:
                    self.verarbeite(self.kamera.bild)
                except Exception as e:  # ein kaputtes Bild darf das Programm nicht beenden
                    print("Bild übersprungen:", e, file=sys.stderr)
            time.sleep(max(.05, TAKT - (time.time() - t)))

    def _lage(self, bild):
        hand = self.einst.get("tafeln")
        if hand:
            b = bild.shape[1]
            return [(x * b, y * b, w * b) for x, y, w in hand]
        neu = finde_tafeln(bild)
        if neu is None:
            return self.tafeln
        if self.tafeln is None:
            self._basis, self._abweichung, self._erste = neu, 0, []
        # Jedes Bild einzeln ausrichten: Zittert oder verrutscht die Kamera, wandern alle vier Tafeln gemeinsam.
        d = np.subtract(neu, self._basis)
        m, g = np.median(d, 0), max(1, self._basis[0][2] / 90)   # g: Massstab, bei 1080p ist eine Tafel etwa 90 breit
        gut = np.abs(d - m).max(1) <= 2 * g
        klein = abs(m[2]) <= g and np.abs(m[:2]).max() <= 8 * g
        if gut.all() and klein:
            self._abweichung, self._verstellt = 0, set()
            if len(self._erste) < 15:   # Ausgangslage aus mehreren Bildern, ein einzelnes kann um einen Bildpunkt danebenliegen
                self._erste.append(np.subtract(neu, [m[0], m[1], 0]))
                self._basis = [tuple(t) for t in np.mean(self._erste, 0).tolist()]
        else:
            self._abweichung += 1
            if self._abweichung >= 3:   # solange lieber keine digitale Tafel als eine mit falschen Zahlen
                self._verstellt = set(np.flatnonzero(~gut).tolist())
            # Passen drei Tafeln, steht vor der vierten jemand oder sie ist aufgeklappt: die Lage gilt weiter.
            # Sonst wurde die Kamera geschwenkt oder gezoomt: erst uebernehmen, wenn es so bleibt.
            if self._abweichung >= (170 if gut.sum() == 3 and klein else 4):
                self._basis, self._abweichung, self._erste, self._verstellt = neu, 0, [], set()
                return neu
            if gut.sum() < 3 or not klein:
                return self.tafeln
        return [(x + float(m[0]), y + float(m[1]), w) for x, y, w in self._basis]

    def verarbeite(self, bild):
        self.tafeln = self._lage(bild)
        if not self.tafeln:
            self.vorschau = None
            return
        entzerrt = [entzerre(bild, t) for t in self.tafeln]
        ansichten = [Ansicht(e, i) for i, e in enumerate(entzerrt)]
        self.vorschau = np.hstack(entzerrt)
        # Die Einblendung soll bei Vibration ruhig stehen: Mittelwert (Median) der letzten Bilder
        self._lagen.append([tuple(t) for t in self.tafeln])
        self._platz = (np.median(self._lagen, 0) / bild.shape[1]).tolist()
        zeit = self.kamera.zeit or time.time()
        with self.sperre:
            self._sieh_kegel(bild)
            self._waehle_modus()
            if self.mitschnitt.an or self.spiel.d["probe"]:   # sonst wird nicht gespielt, dann ist eine offene Tafel kein Haenger
                for i, e in enumerate(entzerrt):
                    self.haenger.sieh(i, zeit, e, self.leser[i].stand[0] if self.leser[i].stand else None)
            if self.training:
                self._trainiere(ansichten, entzerrt, zeit)
                self._zeige_tafeln(ansichten, entzerrt)
                self._merke_probe(zeit)
                return
            self._ablauf(ansichten)
            for i, a in enumerate(ansichten):
                L = self.leser[i]
                if self._probe[i]:  # Probewuerfe zaehlen nicht
                    L.lesbar = False
                    continue
                laeuft = self.spiel.d["laeuft"] and self.spiel.belegung(i)
                r = None
                if laeuft:  # nach dem vierten Satz faengt hier jemand bei null an
                    satz = laeuft[2]
                    e = self.spiel.d["erg"][laeuft[0]][laeuft[1]][satz - 1] if satz else None
                    r = L.lies(a, self.spiel.vorher(i, satz), self.spiel.vorher(i, satz + 1) if satz < 3 else 0, True,
                               9 * (30 - e["w"]) if e and not e.get("berichtigt") else 0)
                else:
                    L.lies(a)
                    self._geht_weiter(i, a)
                if r == "neu" and self.spiel.naechster_satz(i):
                    if all(b["satz"] > 3 for b in self.spiel.d["bahn"]):
                        self.spiel.d["laeuft"] = False
                if L.fraglich:  # vielleicht schon der naechste Satz: den fertigen nicht ueberschreiben
                    continue
                if L.stand:
                    self.spiel.melde(i, *L.stand, L.fehl)
                if L.versatz:
                    self.spiel.berichtige(i, L.versatz)
                    t, j, satz = self.spiel.belegung(i) or (None, 0, 0)
                    if satz:
                        self._gleiche_wuerfe_an(t, j, satz - 1)
                    L.versatz, L._reihe = 0, []
                self._merke_wurf(i, zeit, entzerrt[i])
                self._sieh_vorab(i, zeit, a, entzerrt[i], (self._gast[i] or self.wuerfe.bahn[i]) if laeuft else None)
            self._sieh_stille(zeit)
            self._zeige_tafeln(ansichten, entzerrt)
            self._merke_probe(zeit)
            self._merke_zeiten(zeit)
            self._sichere_wuerfe()
            self._letzter_satz_fertig()
            self._sieh_momente()
            self._sieh_werbung()
            self._sichern()

    def _zeige_tafeln(self, ansichten, entzerrt):
        for i, a in enumerate(ansichten):
            b = self.spiel.belegung(i) if self.spiel.d["laeuft"] and not self.training else None
            self.anzeigen[i].sieh(a, entzerrt[i], self.leser[i], bool(self._probe[i]),
                                  self.spiel.vorher(i, b[2]) if b else None, time.time())
            if i in self._verstellt:
                self.anzeigen[i].werte = None

    def _auf_bahn(self, i):
        """Wer auf dieser Bahn steht, auch noch nach dem letzten Satz und schon bei den Probewuerfen."""
        if self.training:
            p = self.training["bahn"][i]
            return self.wuerfe.d["spieler"][p[0]]["name"] if p and self.wuerfe.d else ""
        b = self.spiel.belegung(i, min(3, self.spiel.d["bahn"][i]["satz"]))
        return self.spiel.d["spieler"][b[0]][b[1]]

    # --- jeder einzelne Wurf ---
    def _merke_wurf(self, bahn, zeit, tafelbild):
        """Heimspiel: Die Wuerfe der Gaeste stehen getrennt unter "gast" und dienen nur der Wurfliste des Spiels."""
        s = self.spiel
        b = s.belegung(bahn) if s.d["laeuft"] else None
        if not b or b[0] != "gast":
            self._gast[bahn] = None
        if not b:
            return self.wuerfe.sieh(bahn, zeit, None, None, None)
        ident = s.d.setdefault("wuerfe", time.strftime("%Y-%m-%d-%H%M%S-spiel"))
        namen = s.d["spieler"]["heim"]
        if not self.wuerfe.d or self.wuerfe.d["id"] != ident:
            self.wuerfe.beginne("spiel", "", namen, ident)
        if b[0] == "gast":
            self.wuerfe.sieh(bahn, zeit, None, None, None)
            saetze, g = self.wuerfe.d.setdefault("gast", [[[] for _ in range(4)] for _ in range(6)])[b[1]], self._gast[bahn]
            if not g or g.platz != b[1:]:
                g = self._gast[bahn] = Bahn(b[1:], saetze[b[2]])
            vorher, stand = max(g.kegel, default=0), self.leser[bahn].stand
            g.sieh(zeit, stand, gefallene(tafelbild) if self.leser[bahn].lesbar else None)
            liste = g.wuerfe()
            if any(w["k"] is not None for w in liste):   # sonst nur ein stehen gebliebener Stand
                saetze[b[2]] = [{f: w[f] for f in ("n", "k", "s", "steht", "kmh") if f in w} for w in liste]
                if stand and stand[0] == vorher + 1:
                    self._miss_gast(zeit, bahn, g, saetze, stand[0])
                self._sieh_highlight(zeit, bahn, b, liste)
            return
        self.wuerfe.d["titel"] = "gegen " + s.d["name"]["gast"]
        if self.einst.get("app_spiel"):
            self.wuerfe.d["app_spiel"] = self.einst["app_spiel"]
        self._benenne(self.wuerfe.d)
        # Videos nur, wenn der Name am PC eingetragen ist: in der App kann ihn jedes Mitglied waehlen
        self._sieh_wurf(bahn, zeit, tafelbild, b[1:], "" if s.aus_app(b[1]) else namen[b[1]])
        if g := self.wuerfe.bahn[bahn]:
            self._sieh_highlight(zeit, bahn, b, g.wuerfe())

    def _sieh_highlight(self, zeit, bahn, platz, liste):
        """Schwierige Kegelbilder, mit einem Wurf geraeumt, siehe highlights.py."""
        team, i, satz = platz

        def angaben():
            d = self.spiel.d
            return {"name": wer(d["spieler"][team][i], d["name"][team]), "spiel": f"{d['name']['heim']} - {d['name']['gast']}", **self._tafel_anteile(bahn)}
        self.highlights.sieh(zeit, (self.spiel.d.get("wuerfe"), team, i, satz), liste, angaben)

    def _tafel_anteile(self, bahn):
        b = self.kamera.bild.shape[1]
        t = [[float(v) / b for v in x] for x in self.tafeln]
        return {"tafel": t[bahn], "tafeln": t}

    def _benenne(self, d):
        """Die Wurfauswertung des Spiels bekommt die Namen aus der Aufstellung. "app": aus der Vereins-App."""
        for i, (z, n) in enumerate(zip(d["spieler"], self.spiel.d["spieler"]["heim"])):
            z["name"] = n
            z.pop("app", None)
            if self.spiel.aus_app(i):
                z["app"] = True

    def _namen_aus_app(self, spiel, namen):
        """In der App zugeordnete Namen; ein am PC eingetragener Name gilt."""
        with self.sperre:
            if self.einst.get("app_spiel") != spiel or not self.spiel.uebernimm(namen):
                return
            self._pruefe_wechsel()
            ident = self.spiel.d.get("wuerfe")
            laufend = self.wuerfe.d and self.wuerfe.d["id"] == ident
            if d := self.wuerfe.d if laufend else self.wuerfe.lade(ident) if ident else None:
                self._benenne(d)
                if not laufend:
                    self.wuerfe.schreibe(d)
            self._sichern()

    def _lieder_aus_app(self, spiel, liste):
        with self.sperre:
            self.lieder = (spiel, liste)

    def _lieder(self):
        """Je Platz der eigenen Aufstellung das Lied fuer die Probewuerfe oder None."""
        spiel, liste = self.lieder
        return lieder.ordne(self.spiel.d["spieler"]["heim"], liste if spiel == self.einst.get("app_spiel") else [])

    def _restzeit(self, bahn):
        """Restzeit des Satzes auf dieser Bahn in Zehntelminuten oder None, wenn sie nicht zu lesen ist."""
        w = self.anzeigen[bahn].werte
        return w["zeit"] if w and not w["probe"] else None

    def _training_fuer_app(self):
        with self.sperre:
            if not self.training or not self.wuerfe.d or time.time() - self.kamera.zeit > 60:
                return None
            return {"id": self.training["id"], "bahnen": laufend(self.wuerfe.d, self.training["bahn"], [self._restzeit(i) for i in range(4)], time.time())}

    def _trainingsnamen(self, ident, namen):
        """In der App zugeordnete Namen fuers Training; ein am PC eingetragener Name gilt."""
        with self.sperre:
            if not self.training or not self.wuerfe.d or self.wuerfe.d["id"] != ident:
                return
            for i, s in enumerate(self.wuerfe.d["spieler"]):
                if s["name"] and not s.get("app"):
                    continue
                s.pop("app", None)
                s["name"] = str(namen.get(str(i)) or "").strip()[:40]
                if s["name"]:
                    s["app"] = True

    # --- besondere Momente ---
    def _bestwerte_da(self, werte):
        with self.sperre:
            if werte != self._app_werte:
                self._app_werte = werte
                sichere("bestwerte.json", werte)

    def _gaeste_da(self, spiel, werte):
        with self.sperre:
            neu = {"spiel": spiel, **werte}
            if neu != self._gast_werte:
                self._gast_werte = neu
                sichere("gaeste.json", neu)

    def _bestleistungen(self, team):
        """{Schluessel: [bestes Ergebnis, Ligaspiele]} der eigenen Spieler oder der Gaeste des gewaehlten Spiels."""
        w = self._app_werte
        if team == "gast":
            w = self._gast_werte if self._gast_werte.get("spiel") == self.einst.get("app_spiel") else {}
        return {schluessel(n): v for n, v in (w.get("spieler") or {}).items()}

    def _gaeste_frisch(self):
        """Ist die Liste des Verbands zu alt, kann ein Gast laengst mehr gespielt haben: dann keine Einblendung."""
        try:
            return (datetime.now() - datetime.fromisoformat(self._gast_werte["stand"])).days <= LISTE_GILT
        except (KeyError, TypeError, ValueError):
            return False

    def _mannschaft_nr(self):
        """1, 2 oder 3: aus dem gewaehlten Spiel der App, sonst aus dem Namen der Heimmannschaft."""
        for s in [*self.app.spiele, *self.plan]:
            if s["id"] == self.einst.get("app_spiel"):
                return s["mannschaft"]
        return EIGENE.get((self.spiel.d["name"]["heim"].split() or [""])[-1].upper())

    def _beste_saetze(self):
        """Aus den Spielberichten der Saison (daten/saetze.json, mit Namen, daher nie im Update) und den gespeicherten Heimspielen."""
        if self._satz_werte is None:
            jetzt = datetime.now()
            saison = f"{jetzt.year - (jetzt.month < 7)}-07-01"
            try:
                bericht = json.loads((DATEN / "saetze.json").read_text("utf-8"))
            except (OSError, ValueError):
                bericht = {"spieler": {}, "bis": ""}
            r = {k: list(v) for k, v in bericht["spieler"].items()} if bericht["bis"] >= saison else {}
            # Heimspiele nach dem letzten Bericht, das laufende zaehlt nicht mit
            spiele = [d for n, d in self._spiele() if n != "jetzt" and (d.get("wuerfe") or "")[:10] > bericht["bis"]]
            for k, (best, n) in aus_spielen(spiele, saison).items():
                alt = r.get(k, [0, 0])
                r[k] = [max(alt[0], best), alt[1] + n]
            self._satz_werte = r
        return self._satz_werte

    def _momentwerte(self):
        hand = self.einst.get("beste_mannschaft", {})
        m = dict(self._app_werte.get("mannschaft", {}))
        for nr, k in hand.items():
            art = f"{nr}-{4 if nr == '3' else 6}"
            m[art] = max(m.get(art) or 0, k)
        return {"spieler": self._bestleistungen("heim"), "gaeste": self._bestleistungen("gast") if self._gaeste_frisch() else {}, "saetze": self._beste_saetze(),
                "mannschaft": m, "nr": self._mannschaft_nr(), "rekord": self._rekorde if self.einst.get("rekord_an") else {}}

    @property
    def _rekorde(self):
        return self.einst.setdefault("rekorde", {})

    def _pruefe_wechsel(self):
        self.spiel.pruefe_wechsel(schluessel, {*self._bestleistungen("heim"), *self._bestleistungen("gast")})

    def _sieh_momente(self):
        t, d = time.time(), self.spiel.d
        self._pruefe_wechsel()
        if self.einst.get("momente", True):
            self._sieh_statistik(t)
        if t - self._moment_zeit < 1 or not self.einst.get("momente", True) or not (d["laeuft"] or d.get("ruht") or self.spiel.ende()):
            return
        self._moment_zeit = t
        if d["laeuft"] and d["durchgang"] == 0:
            self.momente.gutholz(t, d.setdefault("gezeigt", []), self._auswertung(), self._spielzeile())
        alt = json.dumps(self._rekorde)
        self.momente.sieh(t, self._auswertung(), self.spiel.ende(), d.setdefault("gezeigt", []), self._momentwerte())
        if json.dumps(self._rekorde) != alt:
            sichere("einstellungen.json", self.einst)

    def _spielzeile(self):
        """Der Spieltag aus dem Spielplan des Verbands oder nichts."""
        n = self.spiel.d["name"]
        nr = str((self.verband.spiel(n["heim"], n["gast"], time.strftime("%Y-%m-%d")) or {}).get("spieltag") or "").strip()
        return f"{nr}. Spieltag" if nr.isdecimal() else nr

    def _sieh_tagesbester(self):
        """Training: Hat jemand 120 Wurf fertig und mehr Kegel als alle vorher heute? Nur was gerade erst fertig wurde."""
        t = time.time()
        if t - self._moment_zeit < 1 or not self.einst.get("momente", True):
            return
        self._moment_zeit = t
        gezeigt = self.training.setdefault("gezeigt", [])
        voll = lambda s: len(z := [x for x in s["saetze"] if x]) == 4 and all(x[-1]["n"] == 30 for x in z) and ohne_offene_null(z[-1]) is z[-1]
        fertig = [(str(i), s) for i, s in enumerate(self.wuerfe.d["spieler"]) if voll(s)]   # eine Datei je Tag
        if all(f"krone-{m}" in gezeigt for m, _ in fertig):
            return
        anzahl = len(gezeigt)
        self.momente.tagesbester(t, gezeigt, [(m, s["name"], sum(z[-1]["s"] for z in s["saetze"] if z), max(z[-1]["z"] for z in s["saetze"] if z)) for m, s in fertig])
        if len(gezeigt) != anzahl:
            sichere("training.json", self.training)

    def _sieh_statistik(self, t):
        """Nach jedem Durchgang einmal die Werte aller vier im Stream. Ist vielleicht nur unterbrochen, erst ab den naechsten Probewuerfen."""
        s, d = self.spiel, self.spiel.d
        gezeigt = d.setdefault("gezeigt", [])
        if d["laeuft"]:
            if (m := f"statistik-{d['durchgang']}") in gezeigt:   # der Durchgang geht doch weiter oder wird wiederholt
                gezeigt.remove(m)
            return
        if d["probe"]:
            g = d["durchgang"] - 1
        elif s.durchgang_gespielt() and not (d.get("ruht") and d["durchgang"] < s.letzter_durchgang()):
            g = d["durchgang"]
        else:
            return
        marke = f"statistik-{g}"
        # nicht nach einem Neustart Stunden spaeter
        if g < 0 or marke in gezeigt or t - d.get("zeiten", {}).get("letzter", 0) > STATISTIK_BIS:
            return
        a, w = s.auswertung(), self._wuerfe_des_spiels() or {"spieler": []}
        alle, spieler = {"heim": [x["saetze"] for x in w["spieler"]], "gast": w.get("gast", [])}, []
        for i in (g * 2, g * 2 + 1):
            for team in TEAMS:
                z = a[team]["zeilen"][i]
                if z["begonnen"]:
                    ersatz = [e for e in d.get("ersatz", []) if (e["team"], e["spieler"]) == (team, i)]
                    z = {**z, "name": z["name"] or f"{'Heim' if team == 'heim' else 'Gast'} {i + 1}"}
                    spieler.append(spielerwerte(z, a[team]["name"], alle[team][i] if i < len(alle[team]) else [], ersatz))
        if spieler:
            self.momente.statistik(t, marke, gezeigt, g, spieler)

    def _sieh_werbung(self):
        """Sponsoren nach jedem Durchgang. „Wir suchen Mitglieder“: in der Pause zwischen zwei Durchgaengen und wenn vorne eine Tuer aufgeht."""
        s, d = self.spiel, self.spiel.d
        spielt = d["laeuft"] or d["probe"]
        pause = not spielt and not any(self._probe) and s.durchgang_gespielt()
        weiter = d["durchgang"] < s.letzter_durchgang()
        # Nach dem letzten Durchgang nur gleich danach, nicht nach einem Neustart Stunden spaeter
        danach = weiter or time.time() - d.get("zeiten", {}).get("letzter", 0) < STATISTIK_BIS
        self.sponsoren.sieh(time.time(), pause and danach, d["durchgang"], d.setdefault("gezeigt", []))
        if not self.einst.get("werbung", True):
            return
        pause = pause and weiter
        self.werbung.sieh(time.time(), pause, d["durchgang"], self.haenger.offen() if spielt else [], d.setdefault("gezeigt", []))

    def _setze_werbung(self, p):
        if "probe" in p:
            return self.werbung.probe(time.time(), p["probe"])
        self.einst["werbung"] = bool(p["an"])
        if not self.einst["werbung"]:
            self.werbung.aus()
        sichere("einstellungen.json", self.einst)

    def _wurf_seit(self, bahn, platz, wurf):
        """Seit wann die Tafel diesen Wurf zeigt."""
        merk = self._wurf_da[bahn]
        if merk[0] != (*platz, wurf["n"]):
            merk = self._wurf_da[bahn] = (*platz, wurf["n"]), time.time()
        return merk[1]

    def _auswertung(self, vorab=False):
        """Tabelle des Spiels, bei jedem, der gerade spielt, mit den Wuerfen des laufenden Satzes (None: nicht gesehen).

        vorab: den laufenden Wurf schon mitzaehlen, bevor seine Kegel auf der Tafel stehen. Nur fuer die Anzeige."""
        a, d = self._spiel_vorab() if vorab else self.spiel.auswertung(), self.wuerfe.d
        for t in TEAMS:
            werte = self._bestleistungen(t)
            for z in a[t]["zeilen"]:
                if best := (werte.get(schluessel(z["name"])) or [0])[0]:
                    # Wer sie gerade uebertroffen hat, sieht gleich die neue, nach einer Auswechslung zaehlt das Ergebnis nicht
                    z["best"] = max(best, z["k"]) if z.get("wechsel") is None else best
        if w := self._wuerfe_des_spiels():
            for t, saetze in (("heim", [s["saetze"] for s in w["spieler"]]), ("gast", w.get("gast", []))):
                for z, s in zip(a[t]["zeilen"], saetze):
                    z["kmh"] = tempo(s)
        for bahn in range(4) if self.spiel.d["laeuft"] else ():
            b, g = self.spiel.belegung(bahn), self._gast[bahn]
            liste = []
            if b and b[0] == "heim" and d and d["id"] == self.spiel.d.get("wuerfe"):
                saetze = d["spieler"][b[1]]["saetze"]
                liste = saetze[b[2]] if b[2] < len(saetze) else []
            elif b and g and g.platz == b[1:]:
                liste = g.wuerfe()
            if b:
                if vorab:
                    liste = mit_vorab(liste, self._vorab[bahn].wurf)
                k = {w["n"]: w["k"] for w in liste}
                # Die Tafel zaehlt den Wurf gut vier Sekunden vor den Kegeln: bis dahin ist eine Null noch kein Fehlwurf
                if liste and liste[-1]["k"] == 0 and time.time() - self._wurf_seit(bahn, b, liste[-1]) < KEGEL_SPAETER:
                    del k[liste[-1]["n"]]
                z = a[b[0]]["zeilen"][b[1]]
                z["wuerfe"] = [k.get(n) for n in range(1, max(k, default=0) + 1)]
                z["raus"] = geraeumt(liste)
                z["bahn"] = bahn + 1
                if b[0] == "heim" and liste:
                    s, rest = d["spieler"][b[1]], self._restzeit(bahn)
                    s = {**s, "saetze": [liste if j == b[2] else z for j, z in enumerate(s["saetze"])]}
                    ende = fertig_um(s["saetze"], time.time(), None if rest is None else rest * 6, b[2])
                    # Die Kegel kommen aus dem Spielstand; passt die Summe der Wuerfe nicht dazu, bleiben die Volle weg
                    z["live"] = {k: v for k, v in (("v", wurfstand(s)[2] if wurfstand(s)[1] == z["k"] else None), ("rz", rest), ("e", ende)) if v is not None}
        return a

    def _spiel_vorab(self):
        """Auswertung, als stuenden die vorab gelesenen Kegel schon auf den Tafeln. Der gespeicherte Stand bleibt, wie er ist."""
        S, dazu = self.spiel, []
        for bahn, v in enumerate(self._vorab):
            b = S.belegung(bahn) if S.d["laeuft"] and v.wurf else None
            e = S.d["erg"][b[0]][b[1]][b[2]] if b else None
            if e and e["w"] == v.wurf[0] and not e.get("hand"):
                dazu.append((b, {**e, "k": e["k"] + v.wurf[1], "v": e["v"] + v.wurf[1] if e["w"] <= 15 and e.get("v") is not None else e.get("v")}, e))
        try:
            for (t, i, s), neu, _ in dazu:
                S.d["erg"][t][i][s] = neu
            return S.auswertung()
        finally:
            for (t, i, s), _, alt in dazu:
                S.d["erg"][t][i][s] = alt

    def _wuerfe_des_spiels(self):
        ident = self.spiel.d.get("wuerfe")
        if not ident or self.wuerfe.d and self.wuerfe.d["id"] == ident:
            return self.wuerfe.d if ident else None
        if ident not in self._fertige_wuerfe:
            self._fertige_wuerfe = {ident: self.wuerfe.lade(ident)}
        return self._fertige_wuerfe[ident]

    def _sieh_wurf(self, bahn, zeit, tafelbild, platz, name):
        L = self.leser[bahn]
        self.wuerfe.sieh(bahn, zeit, platz, L.stand, gefallene(tafelbild) if L.lesbar else None,
                         bool(name) and name in self.einst.get("video_ja", []))

    def _sieh_vorab(self, bahn, zeit, ansicht, tafelbild, satz):
        """satz: Bahn mit den Wuerfen des laufenden Satzes oder None."""
        if satz is None:
            self._vorab[bahn] = Vorab()
        else:
            L = self.leser[bahn]
            self._vorab[bahn].sieh(zeit, ansicht, L, gefallene(tafelbild) if L.lesbar else None, satz.wuerfe() if L.stand and L.stand[0] > 16 else [])

    def _gleiche_wuerfe_an(self, team, i, satz):
        """Ein fertiger Satz wurde berichtigt: Die Wurfauswertung bekommt denselben Endstand."""
        ident, e = self.spiel.d.get("wuerfe"), self.spiel.d["erg"][team][i][satz]
        if team != "heim" or not ident or not e:
            return
        d = self.wuerfe.d if self.wuerfe.d and self.wuerfe.d["id"] == ident else self.wuerfe.lade(ident)
        saetze = d["spieler"][i]["saetze"] if d and i < len(d["spieler"]) else []
        if satz < len(saetze) and saetze[satz] and saetze[satz][-1]["s"] != e["k"]:
            saetze[satz][-1]["s"] = e["k"]
            self.wuerfe.schreibe(d)

    def _sichere_wuerfe(self):
        if time.time() - self._wurf_zeit > 3:
            self._wurf_zeit = time.time()
            self.wuerfe.sichere()

    def _sieh_kegel(self, bild):
        """Mitschneiden, solange gespielt wird, und merken, wo auf jeder Bahn der Vordere steht."""
        an = bool(self.spiel.d["laeuft"] or self.training and time.time() - self._bewegt < 600)
        if an != self.mitschnitt.an:
            self.mitschnitt.schalte(an)
            self.tempo.schalte(an)
        if an:
            self.tempo.richte(self.tafeln, bild.shape)
        if an and time.time() - self._punkt_zeit > 2:
            self._punkt_zeit = time.time()
            for i, t in enumerate(self.tafeln):
                if p := vorderer(bild, t, i):
                    self._punkte[i].append(p)

    def _neuer_wurf(self, zeit, bahn, ident, name, film, volles_bild):
        punkt = None
        if volles_bild:
            p = self._punkte[bahn]
            punkt = tuple(np.median(p, 0)) if len(p) >= 5 else erwartet(self.tafeln[bahn], bahn)

        def melde(abstand):
            if abstand is not None:
                with self.sperre:
                    self.wuerfe.ergaenze(ident, name, g=gasse(abstand), cm=round(abstand, 1))
        if punkt or film:
            self.mitschnitt.bestelle(zeit, list(self.tafeln), bahn, punkt, ident, name, film, melde)

    def _miss_eigenen(self, zeit, bahn, ident, name):
        """Tempo eines eigenen Wurfs. name: Spieler, Satz und Wurf."""
        n = int(name.split("-")[2])

        def reihe():
            with self.sperre:
                return self._reihe(self.wuerfe.bahn[bahn], n)

        def melde(kmh):
            with self.sperre:
                self.wuerfe.ergaenze(ident, name, kmh=kmh)
        self.tempo.bestelle(zeit, list(self.tafeln), bahn, reihe, melde)

    def _miss_gast(self, zeit, bahn, g, saetze, n):
        satz = g.platz[1]

        def reihe():
            with self.sperre:
                return self._reihe(g, n)

        def melde(kmh):
            with self.sperre:
                for w in saetze[satz]:
                    if w["n"] == n:
                        w["kmh"] = kmh
                        g.alt[n] = {**g.alt.get(n, {"n": n, "k": None, "s": 0, "vor": None, "steht": None}), "kmh": kmh}
        self.tempo.bestelle(zeit, list(self.tafeln), bahn, reihe, melde)

    @staticmethod
    def _reihe(b, n):
        w = next((w for w in b.wuerfe() if w["n"] == n), None) if b else None
        return erste_reihe(w.get("vor"), w["steht"]) if w else None

    def _waehle_modus(self):
        """Heimspiel oder Training? Gilt fuer den ganzen Tag, siehe tagesplan.py."""
        s, jetzt = self.spiel, datetime.now()
        # auch eine leere Liste zaehlt, wenn sie wirklich aus der App kommt: sonst bliebe ein verlegtes oder abgesagtes
        # Spiel hier stehen, wenn es das einzige Heimspiel der naechsten Wochen war
        if self.app.geholt and (plan := merke(self.plan, self.app.spiele, jetzt)) != self.plan:
            self.plan = plan
            sichere("spielplan.json", self.plan)
        self.modus, self.grund = modus(self.plan, s.d.get("tag"), s.d["laeuft"] or s.d["probe"], self.einst.get("modus"), jetzt)
        heute = jetzt.strftime("%Y-%m-%d")
        if self.training and (self.modus == "spiel" or not self.training["id"].startswith(heute)):
            self._beende_training()
        for K in [k for k in self.kegelspiele.laufend if self.modus != "training" or k.still(time.time())]:
            self._beende_kegelspiel(K)
        if self.modus == "training" and not self.training:
            self.wuerfe.beende()
            self.wuerfe.beginne("training", "Training", [], f"{heute}-training")   # am selben Tag geht es dort weiter
            self.training = {"id": self.wuerfe.d["id"], "bahn": [None] * 4}
            sichere("training.json", self.training)
            for L in self.leser:
                L.neu()

    def _trainiere(self, ansichten, entzerrt, zeit):
        """Schreibt jede Bahn mit, ohne dass jemand etwas startet.

        Jeder neue Satz ist erst ein eigener Eintrag. Zeigt die Gesamtzahl der Tafel, dass er zu frueheren Saetzen gehoert
        (auch nach einem Bahnwechsel), kommt er dorthin. So trennt das Programm von selbst, wer neu beginnt."""
        t, W = self.training, self.wuerfe
        self._probe = [n + 1 if a.probe() else 0 for n, a in zip(self._probe, ansichten)]
        for i, a in enumerate(ansichten):
            L, platz = self.leser[i], t["bahn"][i]
            if i in self.kegelspiele.bahnen:
                self._spiele_kegel(i, a, entzerrt[i], zeit)
                continue
            if str(i) in t.get("warte", {}) and not self._wieder_frei(i, a):
                continue
            if self._probe[i]:   # Probewuerfe zaehlen nicht, danach faengt jemand neu an
                L.lesbar = False
                if self._probe[i] == 6:
                    L.neu()
                    t["bahn"][i] = W.bahn[i] = None
                    self._bewegt = time.time()
                continue
            alt = L.stand
            neu = L.lies(a)
            if not L.stand:
                continue
            if L.stand != alt:
                self._bewegt = time.time()
            if alt is None and platz:   # nach einem Neustart: derselbe Satz oder laengst ein anderer?
                z = W.d["spieler"][platz[0]]["saetze"][platz[1]][-1:] if platz[0] < len(W.d["spieler"]) and platz[1] < len(W.d["spieler"][platz[0]]["saetze"]) else []
                neu = "neu" if z and (L.stand[0] < z[0]["n"] or L.stand[1] < z[0]["s"]) else neu
            if not platz or neu == "neu" or alt and L.stand[0] <= 3 and L.stand[0] < alt[0] - 5:
                platz = t["bahn"][i] = [len(W.d["spieler"]), 0]
                W.d["spieler"].append({"name": "", "bahn": i, "ab": i, "saetze": []})
                self._passt[i], self._luecke[i] = {}, {}
                sichere("training.json", t)
            self._sieh_wurf(i, zeit, entzerrt[i], tuple(platz), "" if W.d["spieler"][platz[0]].get("app") else W.d["spieler"][platz[0]]["name"])   # Videos nur mit einem am PC eingetragenen Namen
            if platz[1] == 0 and L.lesbar:
                self._suche_spieler(i, a, L.stand, L.stand[0] < 2 or L.stand[1] < 5)
            self._sieh_vorab(i, zeit, a, entzerrt[i], W.bahn[i])
        self._sieh_tagesbester()
        self._sichere_wuerfe()

    # --- Kegelspiele fuer Gruppen, siehe kegelspiel.py ---
    def _spiele_kegel(self, i, a, tafelbild, zeit):
        """Diese Bahn gehoert einer Gruppe: kein Training, keine Videos, nichts fuer die App."""
        L, K = self.leser[i], self.kegelspiele.auf(i)
        if self._probe[i]:
            L.lesbar = False
            if self._probe[i] == 6:
                L.neu()
                K.probe(i)
            return
        L.lies(a)
        if not L.stand or not L.lesbar:
            return
        lampen = gefallene(tafelbild)
        # In den Vollen stehen vor jedem Wurf alle neun, auch wenn die Gruppe mehr als 15 davon spielt
        # und die Kegel der Tafel bleiben hier aussen vor, damit Lampen und mittlere Zahl ein eigener Beleg sind
        self._vorab[i].sieh(zeit, a, SimpleNamespace(stand=(L.stand[0], 0), davor=0, lesbar=True), lampen, [{"n": L.stand[0] - 1, "steht": []}])
        K.sieh(i, zeit, L.stand, self._vorab[i].wurf, lampen)

    def _beende_kegelspiel(self, K):
        """Was danach noch auf der Tafel steht, ist kein Training: erst mit dem naechsten Start der Bahn wird wieder mitgeschrieben."""
        if self.training:
            self.training["warte"] = {**self.training.get("warte", {}), **{str(i): (self.leser[i].stand or (0, 0))[0] for i in K.bahnen}}
            sichere("training.json", self.training)
        self.kegelspiele.beende(K)

    def _wieder_frei(self, i, a):
        """Hat die Bahn seit dem Kegelspiel neu begonnen?"""
        warte, L = self.training["warte"], self.leser[i]
        if not self._probe[i]:
            L.lies(a)
            if not L.stand:
                return False
            if L.stand[0] >= max(1, warte[str(i)]):
                warte[str(i)] = L.stand[0]
                return False
        del warte[str(i)]
        sichere("training.json", self.training)
        return True

    def _trainiert(self, b):
        """Wer trainiert auf dieser Bahn gerade mit Namen?"""
        platz = self.training["bahn"][b]
        s = self.wuerfe.d["spieler"][platz[0]] if platz and platz[0] < len(self.wuerfe.d["spieler"]) else None
        return s["name"] if s and s["name"] and any(time.time() - z[-1]["z"] < 300 for z in s["saetze"] if z) else ""

    def _starte_kegelspiel(self, p, ident="", gast=False):
        """gast: vom Handy, dann steht im Grund kein Name eines Mitglieds."""
        if self.modus != "training" or not self.training:
            raise ValueError("Heute ist Heimspiel. Kegelspiele gehen nur an anderen Tagen.")
        bahnen = [int(b) for b in p["bahnen"]]
        for b in sorted(set(bahnen)):
            if not 0 <= b <= 3:
                raise ValueError("Diese Bahn gibt es nicht.")
            if name := self._trainiert(b):
                raise ValueError(f"Auf Bahn {b + 1} trainiert gerade {'jemand' if gast else name}. Bitte eine andere Bahn wählen.")
            if self.kegelspiele.belegt(b, time.time()):
                raise ValueError(f"Auf Bahn {b + 1} läuft schon ein Kegelspiel.")
        alte = {id(k): k for b in bahnen if (k := self.kegelspiele.auf(b))}
        K = self.kegelspiele.starte(p.get("spiel") or "tannenbaum", bahnen, p.get("spieler") or [], p.get("programm"), time.time(), ident or f"pc-{time.time_ns()}")
        for k in alte.values():
            self._beende_kegelspiel(k)
        for b in K.bahnen:
            self.training["bahn"][b] = self.wuerfe.bahn[b] = None
            self.training.get("warte", {}).pop(str(b), None)
            self._vorab[b] = Vorab()
        sichere("training.json", self.training)
        return K

    def _greife_ein(self, K, was, p):
        if was == "nochmal":
            K.nochmal(time.time())
        elif was == "ende":
            self._beende_kegelspiel(K)
        elif was == "wurf":
            K.trage_ein(int(p["team"]), int(p["kegel"]), time.time())
        elif was == "streichen":
            K.streiche(int(p["team"]))
        elif was == "weiter":
            K.ueberspringe(int(p["team"]), time.time())

    def _gaeste_lage(self):
        """Fuer gaeste.py: Code des Geraets oder None, wenn Gaeste gerade nicht starten koennen, und was auf den Bahnen los ist."""
        with self.sperre:
            if not self.einst.get("gaeste", True) or self.modus != "training" or not self.training:
                return None
            if time.time() - self.kamera.zeit > 60:   # ohne Kamera zaehlt niemand mit
                return None
            lage = ["spiel" if self.kegelspiele.belegt(b, time.time()) else "training" if self._trainiert(b) else "frei" for b in range(4)]
            return self.einst.get("app_code"), {"bahnen": lage, "spiele": list(SPIELE)}, {x["id"]: ohne_namen(x) for x in self.kegelspiele.stand()}

    def _gast_startet(self, a):
        with self.sperre:
            self._starte_kegelspiel({**a, "bahnen": [b - 1 for b in a["bahnen"]]}, a["id"], True)

    def _gast_greift_ein(self, g):
        with self.sperre:
            if K := self.kegelspiele.mit(g["id"]):
                self._greife_ein(K, g["was"], g)

    def _suche_spieler(self, bahn, a, stand, frueh=False):
        """Steht unten rechts die Summe eines Spielers samt diesem Satz? Dann ist es dessen naechster Satz.

        frueh: vor dem zweiten Wurf gilt das nur fuer den, der nach dem ueblichen Bahnwechsel hierher kommt. Die Tafel koennte
        noch die Summe dessen zeigen, der eben hier gespielt hat."""
        t, W, b = self.training, self.wuerfe, self.wuerfe.bahn[bahn]
        if not b or not W.d["spieler"][t["bahn"][bahn][0]]["saetze"] or a.summe(stand[1]):
            return
        belegt = {p[0] for p in t["bahn"] if p}
        gut = []
        for j, s in enumerate(W.d["spieler"]):
            if j not in belegt and any(s["saetze"]) and time.time() - [z for z in s["saetze"] if z][-1][-1]["z"] < 3600:
                k, n = W.summe(j)
                if n < 4 and a.summe(k + stand[1]):
                    gut.append(j)
        if frueh or len(gut) > 1:   # zwei mit derselben Gesamtzahl: dann gilt der uebliche Bahnwechsel
            plan = [j for j in gut if (n := W.summe(j)[1]) and "bahn" in W.d["spieler"][j]
                    and PLAN[n - 1][W.d["spieler"][j]["bahn"]] == PLAN[n][bahn]]
            gut = plan if frueh else plan or gut
        if not gut:
            self._suche_luecke(bahn, a, stand, belegt)
        z = self._passt[bahn]
        for j in set(z) - set(gut):
            del z[j]
        for j in gut:
            z[j] = z.get(j, 0) + 1
        if len(gut) == 1 and z[gut[0]] >= 5:
            t["bahn"][bahn] = list(W.ziehe_um(bahn, gut[0]))
            W.d["spieler"][gut[0]]["bahn"] = bahn
            sichere("training.json", t)

    def _suche_luecke(self, bahn, a, stand, belegt):
        """Niemand passt genau: Fehlen dem Spieler, der nach dem ueblichen Bahnwechsel hierher kommt, Kegel am Ende seines
        letzten Satzes (Tafel verdeckt, Programm neu gestartet)?

        Dann liegt die Gesamtzahl der Tafel immer um gleich viel ueber dem, was mitgeschrieben ist. Einzelne unscharfe Bilder
        reichen dafuer nicht, der Abstand muss ueber drei verschiedene Kegelstaende hinweg der beste sein."""
        W, L = self.wuerfe, self._luecke[bahn]
        spieler = W.d["spieler"]
        kommt = []
        for j, s in enumerate(spieler):
            n = sum(map(bool, s["saetze"]))
            if j not in belegt and 0 < n < 4 and "bahn" in s and PLAN[n - 1][s["bahn"]] == PLAN[n][bahn]:
                letzter = [z for z in s["saetze"] if z][-1][-1]
                if time.time() - letzter["z"] < 3600:
                    kommt.append((letzter["z"], j))
        zahl, gesamt = a.alle("bahn"), a.alle("gesamt")
        if not kommt or stand[1] >= len(zahl) or zahl[stand[1]] < max(zahl) - .01:   # Leser und Tafel sind gerade nicht gleich weit
            return
        j = max(kommt)[1]
        k, letzter = W.summe(j)[0], [z for z in spieler[j]["saetze"] if z][-1][-1]
        hoechstens = min(270 - letzter["s"], 9 * (30 - letzter["n"]) + 9 - (letzter["k"] or 0))
        if L.get("j") != j:
            L.clear()
            L.update(j=j, bilder=0, staende=set(), punkte=[0.0] * (hoechstens + 1), ohne=0.0)
        beste = max(gesamt)
        L["bilder"] += 1
        L["staende"].add(stand[1])
        L["ohne"] += gesamt[stand[1]] - beste   # wer neu beginnt, hat als Gesamtzahl nur diesen Satz
        for d in range(min(len(L["punkte"]), hoechstens + 1)):
            w = k + d + stand[1]
            L["punkte"][d] += (gesamt[w] if w < len(gesamt) else 0) - beste
        if L["bilder"] < 20 or len(L["staende"]) < 3:
            return
        reihe = sorted(((v / L["bilder"], d) for d, v in enumerate(L["punkte"])), reverse=True)
        zweiter = max([L["ohne"] / L["bilder"]] + [v for v, _ in reihe[1:2]])
        v, d = reihe[0]
        if d == 0 or v < -.015 or v < zweiter + .01:
            return
        satz = [z for z in spieler[j]["saetze"] if z][-1]
        if letzter["n"] < 30:
            satz.append({"n": 30, "k": None, "s": letzter["s"] + d, "vor": None, "steht": None, "z": letzter["z"]})
        else:
            letzter["s"] += d
            letzter["k"] = None if letzter["k"] is None else letzter["k"] + d
        self.training["bahn"][bahn] = list(W.ziehe_um(bahn, j))
        spieler[j]["bahn"] = bahn
        self._luecke[bahn] = {}
        sichere("training.json", self.training)

    def _beende_training(self):
        self.training = None
        self._probe = [0] * 4
        sichere("training.json", None)
        self.wuerfe.beende()
        for L in self.leser:
            L.neu()

    def _spiele_heute(self):
        """Die Heimspiele von heute in der Reihenfolge des Beginns, auch ohne Internet."""
        heute = datetime.now().date()
        return sorted((s for s in self.plan if _beginn(s).date() == heute), key=_beginn)

    def _merke_groesse(self):
        """Vier oder sechs Spieler: aus dem gewaehlten Spiel, nicht aus der Zahl der eingetragenen Namen."""
        g = {1: 6, 2: 6, 3: 4}.get(self._mannschaft_nr())
        if g:
            self.spiel.d["groesse"] = g
        else:
            self.spiel.d.pop("groesse", None)

    def _folgespiel(self):
        """Das Heimspiel, das heute nach dem jetzigen kommt, oder None."""
        heute, jetzt = self._spiele_heute(), self.einst.get("app_spiel")
        if len(heute) < 2:
            return None
        tag = time.strftime("spiel-%Y-%m-%d-")
        fertig = [d for n, d in self._spiele() if n.startswith(tag) and d.get("beendet")]
        nr = next((i for i, s in enumerate(heute) if s["id"] == jetzt), None)
        if nr is None:   # das jetzige Spiel ist in der App nicht gewaehlt: dann zaehlen die schon gespielten von heute
            if jetzt or self.einst.get("app_hand"):
                return None
            nr = len(fertig)
        folgt = heute[nr + 1] if nr + 1 < len(heute) else None
        if not folgt or folgt["id"] in [d.get("app_spiel") for d in fertig]:
            return None
        return folgt

    def _merke_vor(self):
        """Kommt heute noch ein Heimspiel, ist es von selbst das naechste Spiel, sobald das jetzige begonnen hat.

        So gehoeren die Probewuerfe nach dem Spielende auch dann zum naechsten Spiel, wenn niemand etwas vorbereitet hat.
        Die eigenen Namen kommen aus der App, die der Gaeste traegt man ein, wann es passt."""
        d = self.spiel.d
        if (self.naechstes or {}).get("auto") and (self._folgespiel() or {}).get("id") != self.naechstes.get("app_spiel"):
            self.naechstes = None   # das vorgemerkte Spiel wurde verlegt oder abgesagt
            sichere("naechstes.json", None)
        if self.naechstes or self.modus != "spiel" or not any(e for t in TEAMS for z in d["erg"][t] for e in z):
            return
        folgt = self._folgespiel()
        if not folgt or self.einst.get("nicht_vormerken") == folgt["id"]:
            return
        nummer = {m: n for n, m in EIGENE.items()}
        self.naechstes = {"name": {"heim": f"SKC Nordrach {nummer.get(folgt['mannschaft'], '')}".strip(), "gast": str(folgt["gegner"])[:40]},
                          "spieler": {t: [""] * 6 for t in TEAMS}, "app_spiel": folgt["id"], "app_hand": False, "auto": True}
        sichere("naechstes.json", self.naechstes)

    def _sieh_stille(self, zeit):
        """Merkt, wenn auf den Bahnen geworfen wird und das Programm nicht mitschreibt (kein Durchgang, keine Probewuerfe)."""
        d = self.spiel.d
        if d["laeuft"] or d["probe"] or any(self._probe) or self.modus != "spiel":
            self._geworfen, self._ohne = [(None, 0.0)] * 4, 0.0
            return
        for i, L in enumerate(self.leser):
            w, (alt, seit) = L.stand[0] if L.lesbar and L.stand else None, self._geworfen[i]
            if w is not None:
                self._geworfen[i] = (w, zeit if alt is not None and 0 < w - alt <= 3 else seit)
        # erst wenn das Spiel begonnen hat oder die Zeit eines Heimspiels von heute da ist: vorher wird sich nur eingeworfen
        faellig = (any(e for t in TEAMS for z in d["erg"][t] for e in z)
                   or any(_beginn(s) <= datetime.fromtimestamp(zeit) for s in self._spiele_heute()))
        if faellig and sum(zeit - seit < 90 for _, seit in self._geworfen) >= 3:
            self._ohne = self._ohne or zeit
        else:
            self._ohne = 0.0

    def _ablauf(self, ansichten):
        """Erkennt Probewuerfe und den Beginn eines Durchgangs, damit niemand etwas anklicken muss."""
        self._merke_groesse()
        self._merke_vor()
        s = self.spiel
        self._probe = [n + 1 if a.probe() else 0 for n, a in zip(self._probe, ansichten)]
        if sum(n >= 6 for n in self._probe) >= 3:
            if self.naechstes and s.durchgang_gespielt() and s.d["durchgang"] >= s.letzter_durchgang():
                self._wechsle()  # niemand hat umgeschaltet, die Probewuerfe gehoeren zum naechsten Spiel
                s = self.spiel
            if s.probewuerfe():
                for L in self.leser:
                    L.neu()
        # Der erste Satz laeuft, wenn die Gesamtzahl gleich der Kegelzahl dieser Bahn ist. Ohne erkannte
        # Probewuerfe gilt das nur nach einem gespielten Durchgang und erst nach ein paar Wuerfen.
        offen = s.d["probe"] or s.durchgang_gespielt() and s.d["durchgang"] < s.letzter_durchgang()
        for i, a in enumerate(ansichten):
            L = self.leser[i]
            erster = (offen and not self._probe[i] and L.lesbar and L.stand
                      and (s.d["probe"] or L.stand[0] >= 3 and L.stand[1] >= 5) and a.summe(L.stand[1]))
            self._start[i] = max(0, self._start[i] + (2 if erster else -1)) if offen else 0  # der Leser hinkt Wuerfen kurz nach
        if sum(n >= 10 for n in self._start) >= (2 if s.d["probe"] else 3):
            s.starte(s.d["durchgang"] + (0 if s.d["probe"] else 1))
            self._start = [0] * 4

    def _neue_zeiten(self):
        self._probewurf = [(None, 0.0, 0)] * 4   # je Bahn: Wurfzahl der Tafel, seit wann, so viele Bilder lang
        self._wurfzahl, self._gezaehlt = [(None, 0.0, 0)] * 4, [None] * 4

    def _merke_zeiten(self, zeit):
        """Erster Probewurf, erster und letzter gewerteter Wurf des Spiels, beide Mannschaften, fuer den Excel-Spielbericht.

        Eine Wurfzahl gilt ab dem dritten gleichen Bild, gemerkt wird, wann sie zuerst zu sehen war."""
        d = self.spiel.d
        z = d.setdefault("zeiten", {})

        def neu(liste, i, w):
            alt, seit, n = liste[i]
            liste[i] = (w, seit, n + 1) if w == alt else (w, zeit, 1)
            return liste[i][1] if w and liste[i][2] == 3 else None
        for i, L in enumerate(self.leser):
            if d["probe"]:
                if d["durchgang"] == 0:
                    z.pop("erster", None), z.pop("letzter", None)   # was vorher lief, war Einwerfen
                    t = self.anzeigen[i].werte
                    w = t["wurf"] if t and t["probe"] else None
                    if ab := neu(self._probewurf, i, w):
                        # nach langer Pause war das davor nur jemand, der die Bahn ausprobiert hat
                        if "probe" not in z or ab - z["probe_zuletzt"] > 1200:
                            z["probe"], z["probe_nr"] = round(ab, 1), w
                        z["probe_zuletzt"] = round(ab, 1)
            elif d["laeuft"] and self.spiel.belegung(i) and L.lesbar and L.stand and not L.fraglich:
                w, vorher = L.stand[0], self._gezaehlt[i]
                if ab := neu(self._wurfzahl, i, w):
                    if w > vorher or w < vorher - 5 if vorher is not None else w <= 2:   # nicht nach einem Neustart mitten im Satz
                        z["erster"] = min(z.get("erster", ab), round(ab, 1))
                        z["letzter"] = max(z.get("letzter", ab), round(ab, 1))
                    if vorher is None or w > vorher or w < vorher - 5:
                        self._gezaehlt[i] = w

    def _letzter_satz_fertig(self):
        """Durchgang beenden, wenn im vierten Satz nichts mehr kommt: nach 30 Wurf auf allen Bahnen
        nach 30 Sekunden, sonst (Zeit abgelaufen) nach 5 Minuten."""
        d = self.spiel.d
        fertig = d["laeuft"] and all(b["satz"] >= 3 for b in d["bahn"])
        voll = all(b["satz"] > 3 or L.stand and L.stand[0] == 30 for b, L in zip(d["bahn"], self.leser))
        stand = tuple(L.stand for L in self.leser)
        if not fertig or stand != getattr(self, "_ende_stand", None):
            self._ende_stand, self._ende_zeit = stand, time.time()
        elif time.time() - self._ende_zeit > (30 if voll else 300):
            d["laeuft"], d["ruht"] = False, not voll

    def _geht_weiter(self, bahn, a):
        """Nach einer langen Unterbrechung im vierten Satz kommt doch noch ein Wurf: weiterschreiben."""
        s, L = self.spiel, self.leser[bahn]
        b = s.belegung(bahn)
        e = s.d["erg"][b[0]][b[1]][3] if s.d.get("ruht") and b and b[2] == 3 else None
        if not e or not L.lesbar or not L.stand or not 1 <= L.stand[0] - e["w"] <= 4:
            return
        vorher = s.vorher(bahn)
        if 0 <= L.stand[1] - e["k"] <= 9 * (L.stand[0] - e["w"]) and (vorher is None or a.summe(vorher + L.stand[1])):
            s.d["laeuft"], s.d["ruht"] = True, False

    def _sichern(self):
        s = json.dumps(self.spiel.d)
        if s != self._gesichert:
            sichere("spiel.json", self.spiel.d)
            self._gesichert = s

    def _update_gesperrt(self, nur_spiel=False):
        """Grund, warum gerade nicht aktualisiert werden darf, oder ""."""
        with self.sperre:
            d = self.spiel.d
            if d["laeuft"] or d["probe"]:
                return "Gerade läuft ein Spiel. Das Update geht erst nach dem Spielende."
            heute = time.strftime("%Y-%m-%d")
            begonnen = any(e for t in TEAMS for z in d["erg"][t] for e in z)
            tage = {(d.get("wuerfe") or "")[:10], d.get("tag") or ""} - {""}   # ein Rest von frueher sperrt nicht
            if begonnen and not self.spiel.ende() and (not tage or heute in tage):
                return "Das Spiel ist noch nicht zu Ende. Das Update geht erst nach dem Spielende."
            if not nur_spiel and self._training_rest():
                return "Auf den Bahnen wird gerade gespielt. Das Update geht fünf Minuten nach dem letzten Wurf."
            return ""

    def _training_rest(self):
        """Sekunden, bis die Bahnen im Training fuenf Minuten lang ruhig waren."""
        zuletzt = max([self._bewegt, *(k.d["zuletzt"] for k in self.kegelspiele.laufend)])
        return max(0.0, min(300.0, zuletzt + 300 - time.time())) if self.training else 0.0

    def _update_rest(self):
        """Sekunden, bis aktualisiert werden darf, 0: sofort, None: ein Spiel sperrt, das Ende ist offen."""
        with self.sperre:
            return None if self._update_gesperrt(nur_spiel=True) else self._training_rest()

    def _beende_fuer_update(self):
        with self.sperre:
            if grund := self._update_gesperrt():
                return grund
            self._sichern()
            self.wuerfe.sichere()
            self.haenger.sichere()
            os._exit(NEUSTART)

    def _wechsle(self):
        """Beendet das jetzige Spiel und zeigt das vorbereitete oder ein leeres."""
        s = self.spiel
        ende = s.ende()
        s.d["laeuft"] = s.d["probe"] = False
        if self.einst.get("app_code"):  # der Endstand muss noch in die App
            self.app.reiche_nach(self.einst.get("app_spiel"), meldung(self._auswertung(), s.d["durchgang"], False, ende, s.d.get("groesse")))
        if any(e for t in TEAMS for z in s.d["erg"][t] for e in z):
            s.d.update(app_spiel=self.einst.get("app_spiel"), beendet=ende)
            sichere(time.strftime("spiel-%Y-%m-%d-%H%M%S.json"), s.d)
        n, self.naechstes = self.naechstes or {}, None
        self.spiel = Spiel({k: n[k] for k in ("name", "spieler") if k in n} | ({"tag": time.strftime("%Y-%m-%d")} if n else {}))
        self.einst.update(app_spiel=n.get("app_spiel"), app_hand=n.get("app_hand", False))
        self.spielnr += 1
        if not self.training:
            self.wuerfe.beende()
        self.vergleich.leeren()
        self.momente.leere()
        self._satz_werte = None
        for L in self.leser:
            L.neu()
        self._start = [0] * 4
        self._geworfen, self._ohne = [(None, 0.0)] * 4, 0.0
        self._neue_zeiten()
        self._merke_groesse()
        sichere("einstellungen.json", self.einst)
        sichere("naechstes.json", None)
        self._sichern()

    def _waehle_app_spiel(self):
        """Sucht das Spiel in der App nach dem Namen des Gegners, solange niemand selbst gewaehlt hat."""
        if self.app.spiele and not self.einst.get("app_spiel") and not self.einst.get("app_hand"):
            n = self.spiel.d["name"]
            if i := passendes_spiel(self.app.spiele, n["heim"], n["gast"]):
                self.einst["app_spiel"] = i
                sichere("einstellungen.json", self.einst)
        w = self.naechstes
        if self.app.spiele and w and not w.get("app_spiel") and not w.get("app_hand"):
            i = passendes_spiel(self.app.spiele, w["name"]["heim"], w["name"]["gast"], self.einst.get("app_spiel"))
            if i:
                w["app_spiel"] = i
                sichere("naechstes.json", w)

    def _fuer_app(self):
        with self.sperre:
            self._waehle_app_spiel()
            self._merke_groesse()   # auch ohne Kamerabild
            return (self.einst.get("app_code"), self.einst.get("app_spiel"),
                    meldung(self._auswertung(), self.spiel.d["durchgang"], self.spiel.d["laeuft"], self.spiel.ende(), self.spiel.d.get("groesse")), time.time() - self.kamera.zeit < 60)

    def _naechster_durchgang(self, ausser=()):
        """Durchgang fuer die App, der sich seit 90 Sekunden nicht mehr geaendert hat und dort noch nicht so steht."""
        with self.sperre:
            if p := self._naechstes_protokoll(ausser):
                return p
            # nur die letzten Tage lesen, der Name der Datei beginnt mit dem Datum
            for d in self.wuerfe.alle(time.strftime("%Y-%m-%d", time.localtime(time.time() - 14 * 86400))):
                if time.time() - d["am"] > 13 * 86400:
                    break
                for i, s in enumerate(d["spieler"]):
                    letzter = max((z[-1]["z"] for z in s["saetze"] if z), default=None)
                    if letzter and time.time() - letzter > 90 and (p := fuer_app(d, i)) and p["quelle"] not in ausser and self._gemeldet.get(p["quelle"]) != _marke(p):
                        return copy.deepcopy(p)

    # --- Spielbericht und Wurfliste ---
    def _spiele(self):
        """Das jetzige und die gespeicherten Spiele als (Name, Daten), das Neueste zuerst."""
        d = self.spiel.d
        if any(e for t in TEAMS for z in d["erg"][t] for e in z):
            yield "jetzt", {**d, "app_spiel": self.einst.get("app_spiel"), "beendet": self.spiel.ende()}
        for p in sorted(DATEN.glob("spiel-*.json"), reverse=True):
            if p.name not in self._alte_spiele:   # aendern sich nicht mehr
                self._alte_spiele[p.name] = lade(p.name, None)
            if self._alte_spiele[p.name]:
                yield p.stem, self._alte_spiele[p.name]

    def _protokoll(self, d):
        ident = d.get("wuerfe")
        return protokoll(d, (self.wurfdatei(ident) if ident else None) or {})

    def _naechstes_protokoll(self, ausser):
        """Beendetes Spiel der letzten Tage, das so noch nicht in der App steht."""
        grenze = time.strftime("%Y-%m-%d", time.localtime(time.time() - 13 * 86400))
        fertig = set()   # wurde ein Spiel neu begonnen, gilt nur das letzte
        for _, d in self._spiele():
            if d.get("app_spiel") in fertig:
                continue
            quelle = f"{d.get('wuerfe')}/protokoll"
            if (d.get("wuerfe") or "") < grenze or not d.get("beendet") or not d.get("app_spiel"):
                continue
            fertig.add(d["app_spiel"])
            if quelle in ausser:
                continue
            p = {"quelle": quelle, "spiel": d["app_spiel"], "protokoll": self._protokoll(d)}
            if self._gemeldet.get(quelle) != _marke(p):
                return p

    def spieleliste(self):
        with self.sperre:
            return [{"id": n, "tag": (d.get("wuerfe") or d.get("tag") or "")[:10], "heim": d["name"]["heim"], "gast": d["name"]["gast"],
                     "ende": d.get("beendet", True)} for n, d in self._spiele()]

    def spielprotokoll(self, name):
        with self.sperre:
            d = next((d for n, d in self._spiele() if n == name), None)
            return d and self._protokoll(d)

    # --- Excel-Spielbericht von kegel-sport.info ---
    def excel(self, p):
        """Ohne "kopf": sagt, welche Kopfdaten fehlen, mit Vorschlaegen. Mit "kopf": liefert die gefuellte Excel.

        Ohne "datei" wird sie aus der leeren Vorlage des Verbands neu erstellt."""
        with self.sperre:
            if p["spiel"] == "jetzt":   # ausfuellen geht schon vor dem ersten Wurf
                echt = self.spiel.d
                d = {**echt, "app_spiel": self.einst.get("app_spiel")}
            else:
                d = echt = next((d for n, d in self._spiele() if n == p["spiel"]), None)
            if not d:
                raise ValueError("Dieses Spiel gibt es nicht mehr.")
            if "merken" in p:   # Zwischenstand der Eingaben
                echt["bericht"] = {k: p["merken"].get(k) or leer for k, leer in (("kopf", {}), ("check", {}), ("besonderes", []))}
                self._sichern() if p["spiel"] == "jetzt" else sichere(p["spiel"] + ".json", echt)
                return {}
        roh = base64.b64decode(p["datei"], validate=True) if p.get("datei") else self.verband.vorlage()
        with self.sperre:
            d = mit_startern(d)
            if "kopf" in p and p["spiel"] == "jetzt" and (d["laeuft"] or d["probe"]):
                raise ValueError("Das Spiel läuft noch. Die Excel lässt sich nach dem letzten Durchgang speichern, deine Eingaben sind gemerkt.")
            gemerkt = self.einst.get("excel", {})
            plan = self.verband.spiel(d["name"]["heim"], d["name"]["gast"], (d.get("wuerfe") or d.get("tag") or "")[:10])
            paesse = {t: self.verband.paesse(d["name"][t]) for t in TEAMS}
            if "kopf" not in p:
                m = excelbericht.Mappe(roh, d)
                da, (vor, zeiten, auto) = m.kopf(), self._kopfvorschlag(d, gemerkt, plan)
                if plan and da.get("spiel_id", plan["spiel_id"]) != plan["spiel_id"]:
                    raise ValueError(f"Die Excel ist für ein anderes Spiel. Dort steht die Spielnummer {da['spiel_id']}, "
                                     f"{plan['heim']} gegen {plan['gast']} hat {plan['spiel_id']}.")
                tag = date.fromisoformat(vor["datum"]) if vor["datum"] else None
                dort = date(1899, 12, 30) + timedelta(int(da["datum"])) if da.get("datum", "").isdigit() else None
                warnung = f"Achtung: In der Excel steht der {dort:%d.%m.%Y}, gespielt wurde am {tag:%d.%m.%Y}. " if tag and dort and tag != dort else ""
                liste, alt = aufstellung.spielerliste(), d.get("bericht") or {"kopf": {}, "check": {}, "besonderes": []}
                vor |= {k: v for k, v in alt["kopf"].items() if v}
                fest = {(b.get("team"), str(b.get("spieler")), str(b.get("wurf")), b.get("name")): b for b in alt["besonderes"] if b.get("fest")}
                besonderes = [{"art": "wechsel", "fest": True, "team": e["team"], "spieler": e["spieler"], "wurf": e["wurf"], "name": e["rein"], "raus": e["raus"],
                               **{k: fest.get((e["team"], str(e["spieler"]), str(e["wurf"]), e["rein"]), {}).get(k, "") for k in ("text", "pass")}} for e in d.get("ersatz", [])]
                return {"besonderes": besonderes + [b for b in alt["besonderes"] if not b.get("fest")], "alt": alt["kopf"], "luecken": excelbericht.luecken(d),
                        "check": [{"zeile": z, "frage": f, "ueblich": u, "da": m.daten.lies(f"B{z}"), "wert": m.daten.lies(f"B{z}") or (alt["check"].get(str(z)) or {}).get("wert", ""),
                                   "text": m.daten.lies(f"C{z}") or (alt["check"].get(str(z)) or {}).get("text", "")} for z, (f, u) in excelbericht.CHECKLISTE.items()],
                        "ersatz": m.ersatz(), "spieler": m.spieler(d), "schiedsrichter": gemerkt.get("schiedsrichter", []),
                        "club": {t: sorted({n for n, c in liste if gleicher_gegner(d["name"][t], c)} | set(paesse[t])) for t in TEAMS}, "zeiten": zeiten, "auto": auto,
                        "paesse": paesse, "ohne_pass": m.ohne_pass(d, paesse), "plan": bool(plan), "warnung": warnung, "nr": da.get("spiel_id") or vor.get("spiel_id", ""),
                        "felder": [{"name": n, "wort": w, "art": a, "wert": vor.get(n, "")} for n, w, _, a in excelbericht.KOPF if n not in da],
                        "da": [w for n, w, _, _ in excelbericht.KOPF if n in da]}
            fertig, (vor, _, _) = excelbericht.Mappe(roh, d).kopf(), self._kopfvorschlag(d, gemerkt, plan)
            for n in ("beginn", "ende"):   # nicht von Hand geaendert: der Stand von jetzt, nicht der beim Oeffnen der Seite
                if n not in p["kopf"] and n not in fertig:
                    p["kopf"][n] = vor.get(n, "")
            datei, saetze, hinweise, kopf = excelbericht.fuelle(roh, d, p["kopf"], p.get("check"), p.get("besonderes", []), paesse, self.verband.altersklassen())
            for t in TEAMS:   # von Hand ergaenzte Nummern fuer das naechste Mal
                for i in range(6):
                    if nr := str(p["kopf"].get(f"pass-{t}-{i}") or "").strip():
                        self.verband.merke(d["name"][t], d["spieler"][t][i], nr)
            for b in p.get("besonderes", []):
                if b.get("art") == "wechsel" and (nr := str(b.get("pass") or "").strip()):
                    self.verband.merke(d["name"][b["team"]], str(b["name"]).strip(), nr)
            heim = d["name"]["heim"]
            je_team = gemerkt.get("teams", {}) | {heim: {k: kopf.get(k, "") for k in ("liga", "mf_heim")}}
            schiri = [s for s in [kopf.get("schiedsrichter")] if s]
            schiri += [s for s in gemerkt.get("schiedsrichter", []) if s not in schiri]
            self.einst["excel"] = {"spielort": kopf.get("spielort", ""), "teams": je_team, "schiedsrichter": schiri[:20]}
            sichere("einstellungen.json", self.einst)
            return {"datei": base64.b64encode(datei).decode(), "saetze": saetze, "hinweise": hinweise}

    def _auswahl(self, p):
        """Fuer die Aufstellung: die naechsten Heimspiele und die Namen beider Clubs. Die Seite ist nur an diesem PC zu oeffnen."""
        with self.sperre:
            liste, heute = aufstellung.spielerliste(), datetime.now()
            von, bis = (f"{heute + timedelta(n):%Y-%m-%d}" for n in (0, 21))
            nummer = {m: n for n, m in EIGENE.items()}
            spiele = []
            for s in self.app.spiele:
                b = datetime.fromisoformat(s["anpfiff"]).astimezone()
                spiele.append({"id": s["id"], "datum": f"{b:%Y-%m-%d}", "beginn": f"{b:%H:%M}", "gast": s["gegner"],
                               "heim": f"SKC Nordrach {nummer.get(s['mannschaft'], '')}".strip()})
            for s in self.verband.heimspiele(von, bis):   # ohne Verbindung zur App
                if not any(x["datum"] == s["datum"] and gleicher_gegner(x["gast"], s["gast"]) for x in spiele):
                    spiele.append({"id": None, "datum": s["datum"], "beginn": s["anpfiff"], "heim": s["heim"], "gast": s["gast"]})
            paesse = {t: self.verband.paesse(str(p[t])) if str(p.get(t) or "").strip() else {} for t in TEAMS}
            return {"spiele": sorted(spiele, key=lambda s: (s["datum"], s["beginn"])), "paesse": paesse,
                    "club": {t: sorted({n for n, c in liste if p.get(t) and gleicher_gegner(str(p[t]), c)} | set(paesse[t])) for t in TEAMS}}

    def _kopfvorschlag(self, d, gemerkt, plan):
        """Datum und Uhrzeiten aus Spielplan und Wuerfen, der Rest wie beim letzten Mal. Dazu die Uhrzeiten zum Anklicken und
        woher Beginn und Ende kommen: Beginn ist der erste Probewurf, Ende der letzte Wurf (Daniel, 30.12.2026)."""
        ident = d.get("wuerfe") or ""
        zeiten = [w["z"] for s in ((self.wurfdatei(ident) if ident else None) or {}).get("spieler", [])
                  for satz in s["saetze"] for w in satz if w.get("z")]
        v = {"spielort": gemerkt.get("spielort", ""), "bahn_von": "1", "bahn_bis": "4", "datum": (ident or d.get("tag") or "")[:10],
             **gemerkt.get("teams", {}).get(d["name"]["heim"], {})}
        if plan:   # am Datum aendert der Plan nichts: gespielt wurde an dem Tag, an dem der Liveticker lief
            v |= {k: plan[k] for k in ("spielort", "liga", "spieltag", "spiel_id", "bahn_von", "bahn_bis")}
        def uhr(z):
            return time.strftime("%H:%M", time.localtime(z))
        gemessen, laeuft = d.get("zeiten") or {}, d["laeuft"] or d["probe"]
        # Spiele vor Fassung 11: nur die Wuerfe der eigenen Spieler haben eine Uhrzeit
        erster, letzter = gemessen.get("erster") or min(zeiten, default=None), max([*zeiten, gemessen.get("letzter") or 0]) or None
        anpfiff = plan["anpfiff"] if plan and plan["datum"] == v["datum"] else None
        for s in self.plan:
            beginn = datetime.fromisoformat(s["anpfiff"]).astimezone()
            if s["id"] == d.get("app_spiel") and f"{beginn:%Y-%m-%d}" == v["datum"]:
                anpfiff = f"{beginn:%H:%M}"
        knoepfe, auto = {"beginn": [], "ende": []}, {"beginn": "", "ende": ""}
        if gemessen.get("probe"):
            v["beginn"], auto["beginn"] = uhr(gemessen["probe"]), "Automatisch: erster Probewurf."
            if gemessen["probe_nr"] > 3:   # Programm oder Kamera kam erst mitten in den Probewuerfen dazu
                auto["beginn"] = f"Bitte prüfen: Das Programm sah erst Probewurf {gemessen['probe_nr']}."
        elif erster:
            v["beginn"], auto["beginn"] = uhr(erster), "Bitte prüfen: Probewürfe nicht gesehen, das ist der erste gewertete Wurf."
        elif anpfiff:
            v["beginn"], auto["beginn"] = anpfiff, "Aus dem Spielplan, bis der erste Probewurf fällt."
        if erster and gemessen.get("probe"):
            knoepfe["beginn"].append(["Erster gewerteter Wurf", uhr(erster)])
        if anpfiff:
            knoepfe["beginn"].append(["Spielplan", anpfiff])
        if letzter and not laeuft:
            v["ende"], auto["ende"] = uhr(letzter), "Automatisch: letzter Wurf."
        else:
            auto["ende"] = "Kommt von selbst nach dem letzten Wurf."
        return v, knoepfe, {n: {"wert": v.get(n, ""), "text": t} for n, t in auto.items()}

    def _durchgang_gemeldet(self, paket):
        with self.sperre:
            grenze = time.strftime("%Y-%m-%d", time.localtime(time.time() - 15 * 86400))
            self._gemeldet = {k: m for k, m in self._gemeldet.items() if k >= grenze} | {paket["quelle"]: _marke(paket)}
            sichere("gemeldet.json", self._gemeldet)

    def _fuer_vergleich(self):
        with self.sperre:
            return copy.deepcopy(self.spiel.d), self.spiel.fertige()

    # --- fuer die Webseiten ---
    def stand(self):
        with self.sperre:
            d = self.spiel.d
            frisch = time.time() - self.kamera.zeit < 6
            bahnen = []
            for i, L in enumerate(self.leser):
                b = self.spiel.belegung(i)
                bahnen.append({
                    "wurf": L.stand[0] if L.stand else None, "kegel": L.stand[1] if L.stand else None,
                    "fehl": L.fehl if L.stand else None,
                    "probe": bool(frisch and self._probe[i]), "lesbar": bool(frisch and self.tafeln and L.lesbar),
                    "summe": L.summe_passt if d["laeuft"] else None,
                    "satz": d["bahn"][i]["satz"],
                    "team": b[0] if b else None, "starter": b[1] % 2 if b else None,
                    "spieler": d["spieler"][b[0]][b[1]] if b else "",
                    "tafel": self.anzeigen[i].werte and {**self.anzeigen[i].werte, "name": self._auf_bahn(i)}})
            return {"kamera": {"adresse": self.einst["adresse"], "benutzer": self.einst["benutzer"],
                               "hat_passwort": bool(self.einst["passwort"]), "meldung": self.kamera.meldung,
                               "bild": self.kamera.bild is not None and frisch,
                               "tafeln": bool(self.tafeln), "von_hand": bool(self.einst.get("tafeln"))},
                    "bahnen": bahnen, "platz": self._platz if frisch and self.tafeln else None, "durchgang": d["durchgang"], "laeuft": d["laeuft"],
                    "probe": d["probe"], "ende": self.spiel.ende(),
                    "aufstellung": any(self.spiel.von_hand(t, i) for t in TEAMS for i in range(6)),
                    "app": {"verbunden": bool(self.einst.get("app_code")), "spiel": self.einst.get("app_spiel"),
                            "hand": bool(self.einst.get("app_hand")), "offen": len(self.app.nachtrag),
                            "spiele": self.app.spiele, "text": self.app.text, "gut": self.app.gut},
                    "tv": time.time() - self.tv_zeit < 5,
                    "ersatz": d.get("ersatz", []), "naechstes": self.naechstes, "spielnr": self.spielnr, "groesse": d.get("groesse"),
                    "ohne": bool(self._ohne and time.time() - self._ohne > 45), "begonnen": any(e for t in TEAMS for z in d["erg"][t] for e in z),
                    "update": self.update.stand(), "training": self._trainingsstand(), "kegelspiele": self.kegelspiele.stand(), "kegelwahl": wahl(), "gaeste": {"an": self.einst.get("gaeste", True), **self.gaeste.stand()}, "haenger": self.haenger.heute(), "autostart": self.autostart, "stream": self.stream.stand(), "highlights": self.highlights.stand(),
                    "vergleich": self.vergleich.stand(d, self.spiel.fertige()),
                    "wuerfe": d.get("wuerfe"), "lieder": self._lieder(), "tabelle": self._auswertung(vorab=True), "moment": self.momente.jetzt(time.time()), "werbung": self.einst.get("werbung", True), "sponsoren": self.sponsoren.stand(),
                    "momente": {"an": self.einst.get("momente", True), "rekord_an": bool(self.einst.get("rekord_an")), "rekorde": self._rekorde,
                                "hand": self.einst.get("beste_mannschaft", {}), "app": self._app_werte.get("mannschaft", {}),
                                "spieler": len(self._app_werte.get("spieler", {})), "saetze": len(self._beste_saetze())}}

    def _trainingsstand(self):
        t = self.training
        r = {"an": bool(t), "modus": self.modus, "grund": self.grund, "video_ja": self.einst.get("video_ja", []),
             "id": self.wuerfe.d["id"] if self.wuerfe.d else None, "bahnen": []}
        werte = self._bestleistungen("heim") if t else {}
        for bahn, p in enumerate(t["bahn"] if t else ()):
            s = self.wuerfe.d["spieler"][p[0]] if p else None
            if s and p[1] < len(s["saetze"]):
                s = {**s, "saetze": [mit_vorab(z, self._vorab[bahn].wurf) if j == p[1] else z for j, z in enumerate(s["saetze"])]}
            k = sum(z[-1]["s"] for z in s["saetze"] if z) if s else 0
            r["bahnen"].append({"spieler": p[0], "name": s["name"], "best": (werte.get(schluessel(s["name"])) or [None])[0], "satz": p[1], "kegel": k,
                                "wurf": sum(z[-1]["n"] for z in s["saetze"] if z), **self._satz(s, p[1])} if p else None)
        return r

    @staticmethod
    def _satz(s, nr):
        """Der laufende Satz fuer den Fernseher im Training, dazu alle Saetze mit Volle und Fehlwuerfen (Kegel: summe)."""
        satz = ohne_offene_null(s["saetze"][nr]) if nr < len(s["saetze"]) else []
        k = {w["n"]: w["k"] for w in satz}
        return {"kmh": tempo(s["saetze"]), "wuerfe": [k.get(n) for n in range(1, max(k, default=0) + 1)], "raus": geraeumt(satz),
                "ges": satz[-1]["s"] if satz else 0, "saetze": [z[-1]["s"] if z else None for z in s["saetze"]],
                "volle": wurfstand(s)[2], "fehl": sum(w["k"] == 0 for z in s["saetze"] for w in ohne_offene_null(z))}

    # --- Livestream von Training und Heimspielen, siehe stream.py ---
    def _frage_stream(self, neu):
        if not (code := self.einst.get("app_code")):
            raise RuntimeError("Die Vereins-App ist nicht verbunden.")
        return self.app._rpc("training_stream", {"code": code, "neu": neu})

    def _merke_probe(self, zeit):
        """Wann zuletzt ein Probewurf fiel. Eine Zahl gilt ab dem dritten gleichen Bild. Was beim Einschalten
        schon auf der Tafel stand, ist kein Wurf, ausser Probewurf 1."""
        for i, a in enumerate(self.anzeigen):
            w = a.werte["wurf"] if self._probe[i] and a.werte and a.werte["probe"] else None
            alt, seit, n, gilt = self._probezahl[i]
            seit, n = (seit, n + 1) if w == alt else (zeit, 1)
            if n == 3 and w is not None:
                if w == 1 != gilt or gilt is not None and w > gilt:
                    self._probe_zuletzt = seit
                gilt = w
            elif n == 3 and not self._probe[i]:
                gilt = None   # die naechsten Probewuerfe fangen neu an
            self._probezahl[i] = w, seit, n, gilt

    def _stream_lage(self):
        """(Spiel oder Training, Zeit des letzten Wurfs, Probewuerfe zaehlen mit, Heimspieltag oder None)"""
        with self.sperre:
            d = self.wuerfe.d if self.training or self.modus == "spiel" else None
            heim = self._heimspieltag() if self.modus == "spiel" else None
            return self.modus, max([self._probe_zuletzt] + [z[-1]["z"] for s in (d["spieler"] if d else ()) for z in s["saetze"] if z]), heim

    def _heimspieltag(self):
        """Was der Stream ueber die Heimspiele von heute wissen muss."""
        heute, d, jetzt = self._spiele_heute(), self.spiel.d, datetime.now()
        if not heute:
            return None
        nummer, tag = {m: n for n, m in EIGENE.items()}, jetzt.strftime("%Y-%m-%d")
        paare = [(f"SKC Nordrach {nummer.get(s['mannschaft'], '')}".strip(), " ".join(str(s["gegner"]).split())) for s in heute]
        # Es folgt noch eins, solange dessen Beginn nicht laenger als anderthalb Stunden vorbei ist
        folgt = any(s["id"] != self.einst.get("app_spiel") and jetzt - _beginn(s) < timedelta(minutes=90) for s in heute)
        return {"aktiv": d["laeuft"] or d["probe"], "folgt": folgt, "ende": self.spiel.ende(), "ab": _beginn(heute[0]).timestamp() - VORHER,
                "kapitel": kapitel.aktuell(self.spiel, self._mannschaft_nr(), self.einst.get("app_spiel") or d["name"]["heim"]),
                "titel": titel(paare, [(self.verband.spiel(h, g, tag) or {}).get("spieltag") for h, g in paare])}

    def wurfliste(self):
        with self.sperre:
            return self.wuerfe.liste()

    def wurfdatei(self, ident):
        with self.sperre:
            if not self.wuerfe.d or self.wuerfe.d["id"] != ident:
                return self.wuerfe.lade(ident)
            d = copy.deepcopy(self.wuerfe.d)
            for s in d["spieler"]:
                s["saetze"] = [ohne_offene_null(z) for z in s["saetze"]]
            return d

    def _loesche(self, passt, nur_videos):
        """Loescht Videos oder alles von den Eintraegen, fuer die passt(id, spieler) gilt."""
        for d in self.wuerfe.alle():
            for i, s in enumerate(d["spieler"]):
                if not passt(d["id"], i, s):
                    continue
                for w in (w for satz in s["saetze"] for w in satz):
                    if v := w.pop("video", None):
                        (DATEN / "videos" / d["id"] / f"{v}.webm").unlink(missing_ok=True)
                if not nur_videos:
                    s["saetze"] = []
            self.wuerfe.schreibe(d)
        self.wuerfe.bahn = [None] * 4

    def _setze_momente(self, p):
        if "probe" in p:
            return self.momente.probe(time.time(), p["probe"])
        if "kein_wechsel" in p:
            team, i = p["kein_wechsel"]
            if team not in TEAMS or not 0 <= int(i) <= 5:
                raise ValueError("Spieler")
            return self.spiel.kein_wechsel(team, int(i), schluessel)

        def zahl(v, hoch):
            v = str("" if v is None else v).strip().replace(".", "")
            if v and not (v.isdecimal() and 1 <= int(v) <= hoch):
                raise ValueError("Bitte bei den Kegeln nur mögliche Zahlen eintragen.")
            return int(v) if v else None
        neu = {}
        if "mannschaft" in p:
            neu["beste_mannschaft"] = {n: k for n in "123" if (k := zahl(p["mannschaft"].get(n), 6480))}
        if "rekorde" in p:
            neu["rekorde"] = {a: {"kegel": k, "wer": str(p["rekorde"][a].get("wer", "")).strip()[:60]}
                              for a, hoch in (("einzel", 1080), ("satz", 270), ("mannschaft6", 6480), ("mannschaft4", 4320))
                              if a in p["rekorde"] and (k := zahl(p["rekorde"][a].get("kegel"), hoch))}
        neu.update({k: bool(p[k]) for k in ("momente", "rekord_an") if k in p})
        self.einst.update(neu)
        if not self.einst.get("momente", True):
            self.momente.leere()
        sichere("einstellungen.json", self.einst)

    def aktion(self, name, p):
        if name == "fenster":  # dauert einen Moment, darf das Mitschreiben nicht aufhalten
            r = aufstellung.hole()
            with self.sperre:  # anderer Gegner als im begonnenen Spiel: das ist die Aufstellung fuer danach
                d = self.spiel.d
                r["naechstes"] = (any(e for t in TEAMS for z in d["erg"][t] for e in z)
                                  and not gleicher_gegner(r["name"]["gast"], d["name"]["gast"]))
            return r
        if name == "auswahl":
            return self._auswahl(p)
        if name == "app_aufstellung":   # nicht unter der Sperre, das Netz kann dauern
            if not self.einst.get("app_code"):
                raise ValueError("Die Vereins-App ist nicht verbunden.")
            try:
                return self.app.aufstellung(self.einst["app_code"], int(p["spiel"]))
            except RuntimeError as e:
                raise ValueError(str(e)) from None
        if name == "update":
            self.update.starte(bool(p.get("zurueck")))
            return {}
        if name == "update_vormerken":
            self.update.merke(bool(p.get("an")))
            return {}
        if name == "update_spaeter":
            self.update.melden = False
            return {}
        if name == "stream":
            return self.stream.aktion(p)
        if name == "highlights":
            if p.get("probe"):
                with self.sperre:
                    p = {"probe": True, "tafeln": self._tafel_anteile(1) if self.tafeln and self.kamera.bild is not None else None}
            return self.highlights.aktion(p)
        if name == "vergleich":
            self.vergleich.lies()
            return {}
        if name == "tv":
            return {"vollbild": fernseher.oeffne(f"http://127.0.0.1:{PORT}/tv", DATEN / "tv-fenster")}
        if name == "lied":
            lied = self._lieder()[int(p["platz"])]
            return {"programm": lieder.oeffne(lied and lied["t"])}
        with self.sperre:
            if name == "kegelspiel":
                if p.get("was") == "start":
                    self._starte_kegelspiel(p)
                elif p.get("was") == "gaeste":
                    self.einst["gaeste"] = bool(p.get("an"))
                    sichere("einstellungen.json", self.einst)
                elif not (K := self.kegelspiele.mit(str(p.get("id")))):
                    raise ValueError("Dieses Kegelspiel läuft nicht mehr.")
                else:
                    self._greife_ein(K, p.get("was"), p)
                return {}
            s = self.spiel
            if name == "kamera":
                alt = self.einst
                pw = str(p.get("passwort") or "") or (alt["passwort"] if p.get("benutzer") == alt["benutzer"] else "")
                self.einst.update(adresse=str(p["adresse"]).strip()[:300], benutzer=str(p.get("benutzer", ""))[:100],
                                  passwort=pw[:100])
                self.tafeln = None
                self.vorschau = None
                self.kamera.setze(self.einst["adresse"], self.einst["benutzer"], self.einst["passwort"])
                sichere("einstellungen.json", self.einst)
            elif name == "tafeln":
                q = p.get("rechtecke")
                self.einst["tafeln"] = sorted([float(v) for v in r[:3]] for r in q) if q and len(q) == 4 else None
                self.tafeln = None
                sichere("einstellungen.json", self.einst)
            elif name == "app":
                if "code" in p:
                    self.einst.update(app_code=str(p["code"]).strip()[:40], app_spiel=None, app_hand=False)
                    self.app.text, self.app.gut = "Verbinde mit der App ...", False
                if "spiel" in p:
                    wahl = {"app_spiel": int(p["spiel"]) if p["spiel"] else None, "app_hand": True}
                    if not p.get("naechstes"):
                        self.einst.update(wahl)
                    elif self.naechstes:
                        self.naechstes.update(wahl)
                        sichere("naechstes.json", self.naechstes)
                sichere("einstellungen.json", self.einst)
                self.app.neu.set()
            elif name == "aufstellung":
                name = {t: str(p["name"][t]).strip()[:40] for t in TEAMS}
                spieler = {t: [str(n).strip()[:40] for n in (list(p["spieler"][t]) + [""] * 6)[:6]] for t in TEAMS}
                for t in TEAMS:
                    da = [n for n in spieler[t] if n]
                    if len(set(da)) < len(da):
                        raise ValueError("Ein Name steht zweimal in der Aufstellung.")
                    for i, nr in (p.get("paesse") or {}).get(t, {}).items():
                        if str(nr).strip():
                            self.verband.merke(name[t], spieler[t][int(i)], str(nr).strip())
                app_spiel = int(p["app_spiel"]) if p.get("app_spiel") else None
                if p.get("naechstes"):
                    alt = self.naechstes or {}
                    self.naechstes = {"name": name, "spieler": spieler, "app_spiel": None, "app_hand": False}
                    # von Hand gewaehlt, oder aus dem Spielplan vorgemerkt und derselbe Gegner: das Spiel in der App bleibt
                    if alt.get("app_hand") or alt.get("auto") and gleicher_gegner(name["gast"], alt["name"]["gast"]):
                        self.naechstes.update(app_spiel=alt["app_spiel"], app_hand=bool(alt.get("app_hand")))
                    if app_spiel:
                        self.naechstes["app_spiel"] = app_spiel
                    sichere("naechstes.json", self.naechstes)
                else:
                    if name["gast"] != s.d["name"]["gast"] and not self.einst.get("app_hand"):
                        self.einst["app_spiel"] = None
                    if app_spiel:
                        self.einst["app_spiel"] = app_spiel
                        sichere("einstellungen.json", self.einst)
                    self._pruefe_wechsel()   # wer bis hier gespielt hat
                    s.ordne_ersatz(spieler)
                    s.d.update(name=name, spieler=spieler, tag=time.strftime("%Y-%m-%d"))
                    self._pruefe_wechsel()
                self.app.frisch = True
                self.app.neu.set()
            elif name == "auswechslung":
                t, i, rein = p["team"], int(p["spieler"]), str(p["name"]).strip()[:40]
                if t not in TEAMS or not 0 <= i < 6:
                    raise ValueError("Spieler")
                nr = str(p.get("pass") or "").strip()
                if nr and not nr.isdigit():
                    raise ValueError("Die Passnummer besteht nur aus Ziffern.")
                self._pruefe_wechsel()
                s.wechsle_aus(t, i, int(p.get("wurf") or 0), rein)
                self._pruefe_wechsel()
                if nr:
                    self.verband.merke(s.d["name"][t], rein, nr)
                self.app.neu.set()
            elif name == "auswechslung_weg":
                s.wechsel_zurueck(int(p["nr"]))
                self._pruefe_wechsel()
                self.app.neu.set()
            elif name == "verwerfen":
                if (self.naechstes or {}).get("auto"):   # sonst waere es gleich wieder da
                    self.einst["nicht_vormerken"] = self.naechstes.get("app_spiel")
                    sichere("einstellungen.json", self.einst)
                self.naechstes = None
                sichere("naechstes.json", None)
            elif name == "wechseln":
                if not self.naechstes:
                    raise ValueError("Es ist kein nächstes Spiel vorbereitet.")
                self._wechsle()
            elif name == "start":
                dg = int(p["durchgang"])
                if not 0 <= dg <= 2:
                    raise ValueError("Durchgang")
                s.starte(dg)
                for L in self.leser:
                    L.neu()
            elif name == "pause":
                s.d["laeuft"], s.d["probe"], s.d["ruht"] = bool(p["laeuft"]), False, False
            elif name == "neues_spiel":
                self.naechstes = None
                self._wechsle()
            elif name == "modus":  # gilt nur fuer heute
                art = p["art"]
                if art not in ("spiel", "training"):
                    raise ValueError("Modus")
                alt, self.einst["modus"] = self.einst.get("modus"), [time.strftime("%Y-%m-%d"), art]
                self._waehle_modus()
                if self.modus != art:
                    self.einst["modus"] = alt
                    raise ValueError("Das Spiel läuft noch. Bitte zuerst unter „Liveticker“ auf „Alles leeren“ klicken.")
                sichere("einstellungen.json", self.einst)
            elif name == "momente":
                self._setze_momente(p)
            elif name == "sponsoren":
                self.sponsoren.aktion(time.time(), p)
            elif name == "werbung":
                self._setze_werbung(p)
            elif name == "haenger":
                self.haenger.berichtige(int(p["bahn"]), bool(p["dazu"]))
            elif name == "autostart":
                self.einst["autostart"] = bool(p["an"])
                sichere("einstellungen.json", self.einst)
                self.autostart = autostart.setze(self.einst["autostart"], STARTER)
            elif name == "training_name":  # auch nachtraeglich
                d = self.wurfdatei(str(p["id"])) if not self.wuerfe.d or self.wuerfe.d["id"] != p["id"] else self.wuerfe.d
                i = int(p["spieler"])
                if not d or d["art"] != "training" or not 0 <= i < len(d["spieler"]):
                    raise ValueError("Diesen Durchgang gibt es nicht mehr.")
                if d["spieler"][i]["name"] != str(p["name"]).strip()[:40]:
                    d["spieler"][i]["name"] = str(p["name"]).strip()[:40]
                    d["spieler"][i].pop("app", None)
                self.wuerfe.schreibe(d)
            elif name == "video_ja":  # Einverstaendnis; wird es zurueckgenommen, sind auch die Videos weg
                wer = str(p["name"]).strip()[:40]
                ja = [n for n in self.einst.get("video_ja", []) if n != wer] + ([wer] if p.get("ja") and wer else [])
                self.einst["video_ja"] = sorted(ja)
                for z in self.wuerfe.d["spieler"] if self.wuerfe.d and self.wuerfe.d["art"] == "training" and p.get("ja") else ():
                    if z["name"] == wer:   # mit dem Haken ist der Name aus der App am PC bestaetigt
                        z.pop("app", None)
                sichere("einstellungen.json", self.einst)
                if not p.get("ja"):
                    self._loesche(lambda _, i, z: z["name"] == wer, True)
            elif name == "wuerfe_loeschen":
                self._loesche(lambda ident, i, z: ident == p["id"] and i == int(p["spieler"]), False)
            elif name == "ergebnis":
                t, i, satz = p["team"], int(p["spieler"]), int(p["satz"])
                if t not in TEAMS or not 0 <= i < 6 or not 0 <= satz < 4:
                    raise ValueError("Zelle")
                k = None if p.get("kegel") in (None, "") else int(p["kegel"])
                if k is not None and not 0 <= k <= 270:
                    raise ValueError("Kegel")
                bahn = next((b for b in range(4) if s.d["laeuft"] and s.belegung(b) == (t, i, satz)), None)
                if bahn is None:
                    s.korrigiere(t, i, satz, k)
                    self._gleiche_wuerfe_an(t, i, satz)
                elif k is None:
                    s.d["erg"][t][i][satz] = None
                    self.leser[bahn].neu()
                else:  # laufender Satz: ab diesem Stand weiterzaehlen
                    L = self.leser[bahn]
                    L.setze(L.stand[0] if L.stand else 0, k)
                    alt = s.d["erg"][t][i][satz] or {}
                    s.d["erg"][t][i][satz] = {"w": L.stand[0], "k": k, "f": L.fehl,
                                              "v": k if L.stand[0] <= 15 else alt.get("v")}
            elif name == "behalten":
                self.vergleich.behalten.add((p["team"], int(p["spieler"]), int(p["satz"]), p["wir"], int(p["tabelle"])))
            elif name == "bahn":
                b = int(p["bahn"])
                if not 0 <= b < 4:
                    raise ValueError("Bahn")
                if "satz" in p:
                    satz = int(p["satz"])
                    if not 0 <= satz <= 4:
                        raise ValueError("Satz")
                    s.setze_satz(b, satz)
                elif p.get("team") in TEAMS and int(p["starter"]) in (0, 1):
                    s.setze_belegung(b, p["team"], int(p["starter"]))
                self.leser[b].neu()
            elif name == "testbild":
                if self.kamera.bild is None:
                    raise ValueError("Kein Kamerabild vorhanden")
                ziel = DATEN / "testbilder"
                ziel.mkdir(parents=True, exist_ok=True)
                datei = ziel / time.strftime("tafeln-%Y-%m-%d-%H%M%S.png")
                ok, roh = cv2.imencode(".png", self.kamera.bild)
                datei.write_bytes(roh.tobytes())
                return {"datei": str(datei)}
            else:
                raise ValueError("Unbekannte Aktion")
            self._sichern()
            return {}


def eigene_spieler():
    """Namen aus der Spielerliste zum Auswaehlen im Training."""
    zeilen = (HIER / "spieler.txt").read_text("utf-8").splitlines()
    return sorted(z.split(";")[0] for z in zeilen if "nordrach" in z.lower())


class Seite(BaseHTTPRequestHandler):
    ticker = None

    def log_message(self, *_):
        pass

    def _antwort(self, code, typ, inhalt):
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(inhalt)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(inhalt)

    def _json(self, wert, code=200):
        self._antwort(code, "application/json; charset=utf-8", json.dumps(wert, ensure_ascii=False).encode())

    def _erlaubt(self):
        # nur Aufrufe von diesem PC und von der eigenen Seite
        port = self.server.server_address[1]
        gut = {f"127.0.0.1:{port}", f"localhost:{port}"}
        herkunft = self.headers.get("Origin")
        return self.headers.get("Host") in gut and (not herkunft or urlsplit(herkunft).netloc in gut)

    def do_GET(self):
        if not self._erlaubt():
            return self._antwort(403, "text/plain", b"")
        pfad = urlsplit(self.path).path
        if pfad in ("/", "/obs-heim", "/obs-gast", "/obs-bahnen", "/obs-momente", "/obs-training", "/tv"):
            datei = "bedienung.html" if pfad == "/" else "anzeige.html"
            return self._antwort(200, "text/html; charset=utf-8", (HIER / datei).read_bytes())
        bild = re.fullmatch(r"/bilder/(\w+\.(png|webp|woff2|webm))", pfad)
        if bild and (HIER / "bilder" / bild[1]).is_file():
            typ = {"woff2": "font/woff2", "webm": "video/webm"}.get(bild[2], "image/" + bild[2])
            return self._antwort(200, typ, (HIER / "bilder" / bild[1]).read_bytes())
        blatt = re.fullmatch(r"/anleitung/([\w-]+\.(html|webp))", pfad)   # erzeugt aus anleitung-drucken/bau.py
        if blatt and (HIER / "anleitung" / blatt[1]).is_file():
            typ = "text/html; charset=utf-8" if blatt[2] == "html" else "image/webp"
            return self._antwort(200, typ, (HIER / "anleitung" / blatt[1]).read_bytes())
        if (m := re.fullmatch(r"/sponsoren/(\w{12})\.png", pfad)) and (logo := self.ticker.sponsoren.logo(m[1])):
            return self._antwort(200, "image/png", logo.read_bytes())
        if pfad == "/youtube":   # Rueckkehr von der Anmeldung bei Google
            w = {k: v[0] for k, v in parse_qs(urlsplit(self.path).query).items()}
            try:
                self.ticker.stream.angemeldet(w.get("state"), w.get("code"))
                t = "Verbunden mit dem YouTube-Kanal „" + self.ticker.stream.stand()["kanal"] + "“. Diese Seite kann geschlossen werden."
            except Exception as e:
                t = str(e) if isinstance(e, YoutubeFehler) else "Das Verbinden mit YouTube hat nicht geklappt. Bitte noch einmal versuchen."
            return self._antwort(200, "text/html; charset=utf-8", f"<!doctype html><meta charset=utf-8><title>YouTube</title><p style='font:20px sans-serif;margin:40px'>{escape(t)}</p>".encode())
        if pfad == "/api/stand":
            if urlsplit(self.headers.get("Referer", "")).path == "/tv":
                self.ticker.tv_zeit = time.time()
            return self._json(self.ticker.stand())
        if pfad == "/api/wuerfe":
            return self._json(self.ticker.wurfliste())
        if m := re.fullmatch(r"/api/wuerfe/([\w-]{1,60})", pfad):
            d = self.ticker.wurfdatei(m[1])
            return self._json(d) if d else self._json({"fehler": "Nicht gefunden"}, 404)
        if m := re.fullmatch(r"/video/([\w-]{1,60})/(\d{1,4}-\d{1,2}-\d{1,2})", pfad):
            datei = DATEN / "videos" / m[1] / (m[2] + ".webm")
            if datei.is_file():
                return self._antwort(200, "video/webm", datei.read_bytes())
        if pfad in ("/wurfauswertung.js", "/training.js", "/logos.js", "/werbung.js", "/sponsoren.js", "/spiele10.js"):
            return self._antwort(200, "text/javascript; charset=utf-8", (HIER / pfad[1:]).read_bytes())
        if pfad == "/spiele10.css":
            return self._antwort(200, "text/css; charset=utf-8", (HIER / pfad[1:]).read_bytes())
        if pfad == "/api/spiele":
            return self._json(self.ticker.spieleliste())
        if m := re.fullmatch(r"/api/spiele/([\w-]{1,60})", pfad):
            d = self.ticker.spielprotokoll(m[1])
            return self._json(d) if d else self._json({"fehler": "Nicht gefunden"}, 404)
        # Werkzeug fuer die PDFs, dieselbe Datei wie in der Vereins-App; sie sucht ihre Teile in den Ordnern der App
        if pfad == "/icons/icon-192.png":
            return self._antwort(200, "image/png", (HIER / "bilder" / "nordrach.png").read_bytes())
        if (m := re.fullmatch(r"/pdf/(?:js|js/vendor|css/fonts)/([\w.-]+\.(js|ttf))", pfad)) and (HIER / "pdf" / m[1]).is_file():
            return self._antwort(200, "font/ttf" if m[2] == "ttf" else "text/javascript; charset=utf-8", (HIER / "pdf" / m[1]).read_bytes())
        if pfad == "/api/eigene":
            return self._json(eigene_spieler())
        if pfad in ("/bild.jpg", "/tafeln.jpg"):
            b = self.ticker.kamera.bild if pfad == "/bild.jpg" else self.ticker.vorschau
            if b is not None:
                if b.shape[1] > 1280:
                    b = cv2.resize(b, (1280, int(b.shape[0] * 1280 / b.shape[1])), interpolation=cv2.INTER_AREA)
                return self._antwort(200, "image/jpeg", cv2.imencode(".jpg", b)[1].tobytes())
        return self._antwort(404, "text/plain", b"")

    def do_POST(self):
        if not self._erlaubt() or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self._antwort(403, "text/plain", b"")
        try:
            n = int(self.headers.get("Content-Length", 0))
            if n > (5_000_000 if self.path in ("/api/excel", "/api/sponsoren") else 100_000):
                raise ValueError("Die Datei ist zu groß.")
            p = json.loads(self.rfile.read(n) or b"{}")
            if self.path == "/api/excel":
                return self._json(self.ticker.excel(p))
            self._json(self.ticker.aktion(self.path.removeprefix("/api/"), p))
        except Exception as e:
            # eigene Meldungen sind deutsche Saetze; was Python selbst meldet, versteht am PC niemand
            eigen = type(e) is ValueError and not re.search(r"invalid literal|could not convert|values to unpack|cannot convert|out of range|must be|is not|math domain", str(e))
            if not isinstance(e, (ValueError, KeyError, TypeError, IndexError, AttributeError, OverflowError)):
                print("Eingabe nicht verarbeitet:", repr(e), file=sys.stderr)
            text = str(e) if eigen else "Die Eingabe ist unvollständig oder hat ein falsches Format."
            self._json({"fehler": text if " " in text else f"Diese Angabe passt nicht: {text}."}, 400)


class Dienst(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # unter Windows sonst zwei Programme auf demselben Port


def _merke_start():
    """Ohne diese Datei holt "Liveticker starten.bat" nach einem Update die vorige Fassung zurueck."""
    time.sleep(10)
    if Seite.ticker.is_alive():
        (HIER / "laeuft").write_text("ok")
    while Seite.ticker.is_alive():   # steht das Mitschreiben, liefe die Seite sonst mit altem Stand weiter
        time.sleep(5)
    _starte_neu("Das Mitschreiben ist stehen geblieben.")


def _starte_neu(grund):
    """Nach einem Absturz von vorn anfangen: "Liveticker starten.bat" startet bei diesem Ende neu, der Spielstand ist gesichert.

    Hoechstens dreimal in zehn Minuten, damit ein Fehler, der sofort wiederkommt, nicht endlos neu startet."""
    jetzt = time.time()
    zeiten = [z for z in lade("abstuerze.json", []) if isinstance(z, (int, float)) and jetzt - z < 600] + [jetzt]
    sichere("abstuerze.json", zeiten)
    if len(zeiten) > 3:
        print(grund, "Das ist mehrmals hintereinander passiert. Bitte das Programm von Hand neu starten und im Verein Bescheid geben.", file=sys.stderr)
        os._exit(1)
    print(grund, "Das Programm startet neu.", file=sys.stderr)
    os._exit(NEUSTART)


def main():
    adresse = f"http://127.0.0.1:{PORT}/"
    try:
        dienst = Dienst(("127.0.0.1", PORT), Seite)
    except OSError:
        print("Der Liveticker läuft schon. Die Seite wird geöffnet.")
        webbrowser.open(adresse)
        return
    Seite.ticker = Ticker()
    Seite.ticker.start()
    threading.Thread(target=_merke_start, daemon=True).start()
    print("Liveticker läuft. Dieses Fenster offen lassen (minimieren ist in Ordnung).")
    print("Bedienung:       ", adresse)
    print("Adresse für OBS: ", adresse + "obs-heim,", adresse + "obs-gast und", adresse + "obs-bahnen")
    if "--ohne-browser" not in sys.argv:
        webbrowser.open(adresse)
    try:
        dienst.serve_forever()
    except KeyboardInterrupt:
        pass
    except Exception as e:
        print("Fehler:", repr(e), file=sys.stderr)
        _starte_neu("Die Bedienseite ist stehen geblieben.")


if __name__ == "__main__":
    main()
