"""Liveticker SKC Nordrach: liest die Anzeigetafeln aus dem Kamerabild und liefert die Live-Tabelle fuer OBS.

Laeuft nur auf diesem PC (127.0.0.1). Ins Internet geht nur der Zwischenstand fuer die Vereins-App, und nur wenn
ein Code eingetragen und ein Spiel gewaehlt ist (uebertragung.py). Bilder und Kamera-Anmeldung bleiben hier.
"""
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
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlsplit

os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")
import cv2  # noqa: E402
import numpy as np  # noqa: E402

import aufstellung  # noqa: E402
import autostart  # noqa: E402
from bahntafel import Bahntafel  # noqa: E402
import fernseher  # noqa: E402
from leser import Ansicht, Bahnleser, entzerre, finde_tafeln, gefallene  # noqa: E402
from spiel import PLAN, TEAMS, Spiel  # noqa: E402
from uebertragung import Uebertragung, gleicher_gegner, meldung, passendes_spiel  # noqa: E402
from vergleich import Vergleich  # noqa: E402
from kugel import erwartet, gasse, vorderer  # noqa: E402
from video import Mitschnitt  # noqa: E402
from tagesplan import merke, modus  # noqa: E402
from update import NEUSTART, Update  # noqa: E402
from protokoll import protokoll  # noqa: E402
from wuerfe import Bahn, Wuerfe, fertig_um, fuer_app, geraeumt, laufend, stand as wurfstand  # noqa: E402

HIER = Path(__file__).resolve().parent
DATEN = Path(os.environ.get("LIVETICKER_DATEN", HIER.parent / "daten"))
PORT = 8765
STARTER = HIER.parent / "Liveticker starten.bat"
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


class Kamera(threading.Thread):
    """Haelt immer das neueste Bild bereit und verbindet sich bei Ausfall neu."""

    def __init__(self):
        super().__init__(daemon=True)
        self.bild, self.zeit = None, 0.0
        self.meldung = "Noch keine Kamera eingetragen."
        self.adresse, self.benutzer, self.passwort = "", "", ""
        self._neu = threading.Event()
        self.mitschnitt = None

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
            if not self.adresse:
                self._neu.wait()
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
            if datei:
                time.sleep(1 / max(5, min(60, cap.get(cv2.CAP_PROP_FPS) or 25)))
            faellig, film = time.time() >= naechstes, self.mitschnitt and self.mitschnitt.will()
            if not faellig and not film:
                continue
            ok, b = cap.retrieve()
            if not ok:
                break
            if film:
                self.mitschnitt.nimm(b)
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
        self.vorschau = None
        self.training = lade("training.json", None)  # laufendes Training: id und je Bahn [Spieler, Satz]
        self.plan = lade("spielplan.json", [])  # Heimspiele aus der App, fuer Tage ohne Internet
        self.modus, self.grund = "", ""
        self._gemeldet = lade("gemeldet.json", {})  # Durchgaenge, die schon in der App stehen, mit Pruefzahl
        self._bewegt, self._passt = 0.0, [{} for _ in range(4)]
        self.mitschnitt = self.kamera.mitschnitt = Mitschnitt(DATEN / "videos")
        self.wuerfe = Wuerfe(DATEN / "wuerfe", self._neuer_wurf)
        self._wurf_da = [(None, 0.0)] * 4   # laufender Wurf je Bahn und seit wann er zu sehen ist
        self._gast = [None] * 4   # laufender Satz der Gaeste
        self._alte_spiele = {}   # schon gelesene Dateien frueherer Spiele
        self._wurf_zeit, self._punkte, self._punkt_zeit = 0.0, [deque(maxlen=60) for _ in range(4)], 0.0
        if self.training:
            self.wuerfe.beginne("training", "Training", [], self.training["id"])
        self._gesichert = json.dumps(self.spiel.d)
        self.app = Uebertragung(self._fuer_app, lade("nachtrag.json", []), lambda n: sichere("nachtrag.json", n),
                                self._naechster_durchgang, self._durchgang_gemeldet, self._namen_aus_app,
                                self._training_fuer_app, self._trainingsnamen)
        self.vergleich = Vergleich(self._fuer_vergleich)
        self.update = Update(self._update_gesperrt, self._beende_fuer_update)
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
        self.vergleich.start()
        self.update.start()
        self.mitschnitt.start()
        letzte = geraeumt = 0
        while True:
            t = time.time()
            if t - geraeumt > 3600:   # der PC kann wochenlang durchlaufen
                geraeumt = t
                self.mitschnitt.raeume_auf()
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
            if self.training:
                self._trainiere(ansichten, entzerrt, zeit)
                self._zeige_tafeln(ansichten, entzerrt)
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
            self._zeige_tafeln(ansichten, entzerrt)
            self._sichere_wuerfe()
            self._letzter_satz_fertig()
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
            g.sieh(zeit, self.leser[bahn].stand, gefallene(tafelbild) if self.leser[bahn].lesbar else None)
            liste = g.wuerfe()
            if any(w["k"] is not None for w in liste):   # sonst nur ein stehen gebliebener Stand
                saetze[b[2]] = [{f: w[f] for f in ("n", "k", "s", "steht")} for w in liste]
            return
        self.wuerfe.d["titel"] = "gegen " + s.d["name"]["gast"]
        if self.einst.get("app_spiel"):
            self.wuerfe.d["app_spiel"] = self.einst["app_spiel"]
        self._benenne(self.wuerfe.d)
        # Videos nur, wenn der Name am PC eingetragen ist: in der App kann ihn jedes Mitglied waehlen
        self._sieh_wurf(bahn, zeit, tafelbild, b[1:], "" if s.aus_app(b[1]) else namen[b[1]])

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
            ident = self.spiel.d.get("wuerfe")
            laufend = self.wuerfe.d and self.wuerfe.d["id"] == ident
            if d := self.wuerfe.d if laufend else self.wuerfe.lade(ident) if ident else None:
                self._benenne(d)
                if not laufend:
                    self.wuerfe.schreibe(d)
            self._sichern()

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

    def _wurf_seit(self, bahn, platz, wurf):
        """Seit wann die Tafel diesen Wurf zeigt."""
        merk = self._wurf_da[bahn]
        if merk[0] != (*platz, wurf["n"]):
            merk = self._wurf_da[bahn] = (*platz, wurf["n"]), time.time()
        return merk[1]

    def _auswertung(self):
        """Tabelle des Spiels, bei jedem, der gerade spielt, mit den Wuerfen des laufenden Satzes (None: nicht gesehen)."""
        a, d = self.spiel.auswertung(), self.wuerfe.d
        for bahn in range(4) if self.spiel.d["laeuft"] else ():
            b, g = self.spiel.belegung(bahn), self._gast[bahn]
            liste = []
            if b and b[0] == "heim" and d and d["id"] == self.spiel.d.get("wuerfe"):
                saetze = d["spieler"][b[1]]["saetze"]
                liste = saetze[b[2]] if b[2] < len(saetze) else []
            elif b and g and g.platz == b[1:]:
                liste = g.wuerfe()
            if b:
                k = {w["n"]: w["k"] for w in liste}
                # Die Tafel zaehlt den Wurf gut vier Sekunden vor den Kegeln: bis dahin ist eine Null noch kein Fehlwurf
                if liste and liste[-1]["k"] == 0 and time.time() - self._wurf_seit(bahn, b, liste[-1]) < 7:
                    del k[liste[-1]["n"]]
                z = a[b[0]]["zeilen"][b[1]]
                z["wuerfe"] = [k.get(n) for n in range(1, max(k, default=0) + 1)]
                z["raus"] = geraeumt(liste)
                z["bahn"] = bahn + 1
                if b[0] == "heim" and liste:
                    s, rest = d["spieler"][b[1]], self._restzeit(bahn)
                    ende = fertig_um(s["saetze"], time.time(), None if rest is None else rest * 6, b[2])
                    # Die Kegel kommen aus dem Spielstand; passt die Summe der Wuerfe nicht dazu, bleiben die Volle weg
                    z["live"] = {k: v for k, v in (("v", wurfstand(s)[2] if wurfstand(s)[1] == z["k"] else None), ("rz", rest), ("e", ende)) if v is not None}
        return a

    def _sieh_wurf(self, bahn, zeit, tafelbild, platz, name):
        L = self.leser[bahn]
        self.wuerfe.sieh(bahn, zeit, platz, L.stand, gefallene(tafelbild) if L.lesbar else None,
                         bool(name) and name in self.einst.get("video_ja", []))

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

    def _waehle_modus(self):
        """Heimspiel oder Training? Gilt fuer den ganzen Tag, siehe tagesplan.py."""
        s, jetzt = self.spiel, datetime.now()
        if self.app.spiele and (plan := merke(self.plan, self.app.spiele, jetzt)) != self.plan:
            self.plan = plan
            sichere("spielplan.json", self.plan)
        self.modus, self.grund = modus(self.plan, s.d.get("tag"), s.d["laeuft"] or s.d["probe"], self.einst.get("modus"), jetzt)
        heute = jetzt.strftime("%Y-%m-%d")
        if self.training and (self.modus == "spiel" or not self.training["id"].startswith(heute)):
            self._beende_training()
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
                W.d["spieler"].append({"name": "", "bahn": i, "saetze": []})
                self._passt[i] = {}
                sichere("training.json", t)
            self._sieh_wurf(i, zeit, entzerrt[i], tuple(platz), "" if W.d["spieler"][platz[0]].get("app") else W.d["spieler"][platz[0]]["name"])   # Videos nur mit einem am PC eingetragenen Namen
            if platz[1] == 0 and L.stand[0] >= 2 and L.stand[1] >= 5 and L.lesbar:
                self._suche_spieler(i, a, L.stand)
        self._sichere_wuerfe()

    def _suche_spieler(self, bahn, a, stand):
        """Steht unten rechts die Summe eines Spielers samt diesem Satz? Dann ist es dessen naechster Satz."""
        t, W, b = self.training, self.wuerfe, self.wuerfe.bahn[bahn]
        if not b or not W.d["spieler"][t["bahn"][bahn][0]]["saetze"] or a.summe(stand[1]):
            return
        belegt = {p[0] for p in t["bahn"] if p}
        gut = []
        for j, s in enumerate(W.d["spieler"]):
            if j not in belegt and s["saetze"] and time.time() - s["saetze"][-1][-1]["z"] < 3600:
                k, n = W.summe(j)
                if n < 4 and a.summe(k + stand[1]):
                    gut.append(j)
        if len(gut) > 1:   # zwei mit derselben Gesamtzahl: dann gilt der uebliche Bahnwechsel
            gut = [j for j in gut if (n := W.summe(j)[1]) and "bahn" in W.d["spieler"][j]
                   and PLAN[n - 1][W.d["spieler"][j]["bahn"]] == PLAN[n][bahn]] or gut
        z = self._passt[bahn]
        for j in set(z) - set(gut):
            del z[j]
        for j in gut:
            z[j] = z.get(j, 0) + 1
        if len(gut) == 1 and z[gut[0]] >= 5:
            t["bahn"][bahn] = list(W.ziehe_um(bahn, gut[0]))
            W.d["spieler"][gut[0]]["bahn"] = bahn
            sichere("training.json", t)

    def _beende_training(self):
        self.training = None
        self._probe = [0] * 4
        sichere("training.json", None)
        self.wuerfe.beende()
        for L in self.leser:
            L.neu()

    def _ablauf(self, ansichten):
        """Erkennt Probewuerfe und den Beginn eines Durchgangs, damit niemand etwas anklicken muss."""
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

    def _update_gesperrt(self):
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
            if self.training and time.time() - self._bewegt < 300:
                return "Auf den Bahnen wird gerade gespielt. Das Update geht fünf Minuten nach dem letzten Wurf."
            return ""

    def _beende_fuer_update(self):
        with self.sperre:
            if grund := self._update_gesperrt():
                return grund
            self._sichern()
            self.wuerfe.sichere()
            os._exit(NEUSTART)

    def _wechsle(self):
        """Beendet das jetzige Spiel und zeigt das vorbereitete oder ein leeres."""
        s = self.spiel
        ende = s.ende()
        s.d["laeuft"] = s.d["probe"] = False
        if self.einst.get("app_code"):  # der Endstand muss noch in die App
            self.app.reiche_nach(self.einst.get("app_spiel"), meldung(s.auswertung(), s.d["durchgang"], False, ende))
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
        for L in self.leser:
            L.neu()
        self._start = [0] * 4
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
            return (self.einst.get("app_code"), self.einst.get("app_spiel"),
                    meldung(self._auswertung(), self.spiel.d["durchgang"], self.spiel.d["laeuft"], self.spiel.ende()), time.time() - self.kamera.zeit < 60)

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
                    "naechstes": self.naechstes, "spielnr": self.spielnr, "begonnen": any(e for t in TEAMS for z in d["erg"][t] for e in z),
                    "update": self.update.stand(), "training": self._trainingsstand(), "autostart": self.autostart,
                    "vergleich": self.vergleich.stand(d, self.spiel.fertige()),
                    "wuerfe": d.get("wuerfe"), "tabelle": self._auswertung()}

    def _trainingsstand(self):
        t = self.training
        r = {"an": bool(t), "modus": self.modus, "grund": self.grund, "video_ja": self.einst.get("video_ja", []),
             "id": self.wuerfe.d["id"] if self.wuerfe.d else None, "bahnen": []}
        for p in t["bahn"] if t else ():
            s = self.wuerfe.d["spieler"][p[0]] if p else None
            k, n = self.wuerfe.summe(p[0]) if p else (0, 0)
            r["bahnen"].append({"spieler": p[0], "name": s["name"], "satz": p[1], "kegel": k,
                                "wurf": sum(z[-1]["n"] for z in s["saetze"] if z)} if p else None)
        return r

    def wurfliste(self):
        with self.sperre:
            return self.wuerfe.liste()

    def wurfdatei(self, ident):
        with self.sperre:
            d = self.wuerfe.d if self.wuerfe.d and self.wuerfe.d["id"] == ident else self.wuerfe.lade(ident)
            return copy.deepcopy(d)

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

    def aktion(self, name, p):
        if name == "fenster":  # dauert einen Moment, darf das Mitschreiben nicht aufhalten
            r = aufstellung.hole()
            with self.sperre:  # anderer Gegner als im begonnenen Spiel: das ist die Aufstellung fuer danach
                d = self.spiel.d
                r["naechstes"] = (any(e for t in TEAMS for z in d["erg"][t] for e in z)
                                  and not gleicher_gegner(r["name"]["gast"], d["name"]["gast"]))
            return r
        if name == "update":
            self.update.starte(bool(p.get("zurueck")))
            return {}
        if name == "update_spaeter":
            self.update.melden = False
            return {}
        if name == "vergleich":
            self.vergleich.lies()
            return {}
        if name == "tv":
            return {"vollbild": fernseher.oeffne(f"http://127.0.0.1:{PORT}/tv", DATEN / "tv-fenster")}
        with self.sperre:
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
                if p.get("naechstes"):
                    alt = self.naechstes or {}
                    self.naechstes = {"name": name, "spieler": spieler, "app_spiel": None, "app_hand": False}
                    if alt.get("app_hand"):
                        self.naechstes.update(app_spiel=alt["app_spiel"], app_hand=True)
                    sichere("naechstes.json", self.naechstes)
                else:
                    if name["gast"] != s.d["name"]["gast"] and not self.einst.get("app_hand"):
                        self.einst["app_spiel"] = None
                    s.d.update(name=name, spieler=spieler, tag=time.strftime("%Y-%m-%d"))
                self.app.frisch = True
                self.app.neu.set()
            elif name == "verwerfen":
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
        if pfad in ("/", "/obs-heim", "/obs-gast", "/obs-bahnen", "/tv"):
            datei = "bedienung.html" if pfad == "/" else "anzeige.html"
            return self._antwort(200, "text/html; charset=utf-8", (HIER / datei).read_bytes())
        bild = re.fullmatch(r"/bilder/(\w+\.(png|webp|woff2))", pfad)
        if bild and (HIER / "bilder" / bild[1]).is_file():
            typ = "font/woff2" if bild[2] == "woff2" else "image/" + bild[2]
            return self._antwort(200, typ, (HIER / "bilder" / bild[1]).read_bytes())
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
        if pfad in ("/wurfauswertung.js", "/training.js", "/logos.js"):
            return self._antwort(200, "text/javascript; charset=utf-8", (HIER / pfad[1:]).read_bytes())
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
            if n > 100_000:
                raise ValueError("Zu viel")
            p = json.loads(self.rfile.read(n) or b"{}")
            self._json(self.ticker.aktion(self.path.removeprefix("/api/"), p))
        except (ValueError, KeyError, TypeError, IndexError) as e:
            self._json({"fehler": str(e)}, 400)


class Dienst(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # unter Windows sonst zwei Programme auf demselben Port


def _merke_start():
    """Ohne diese Datei holt "Liveticker starten.bat" nach einem Update die vorige Fassung zurueck."""
    time.sleep(10)
    if Seite.ticker.is_alive():
        (HIER / "laeuft").write_text("ok")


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


if __name__ == "__main__":
    main()
