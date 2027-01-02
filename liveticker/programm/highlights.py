"""Schwierige Kegelbilder, die mit einem Wurf geraeumt wurden, als hochkantes Kurzvideo (Short) fuer YouTube.

Gewaehlt am 02.01.2027: 4 und 6, 7 und 8, 2 und 3, 4, 5 und 6 und jedes Bild ab fuenf stehenden Kegeln. Die Neun aufs volle Bild zaehlt
nicht. Nur Heimspiele, auch Wuerfe der Gaeste, und nur, solange dieses Programm den Stream des Spieltags selbst gestartet hat.
OBS haelt dafuer die letzten Sekunden im Wiedergabepuffer. Geschnitten und hochgeladen wird erst nach dem Stream, damit der PC
im Spiel nichts zusaetzlich zu tun hat. Jedes Video wird privat hochgeladen, veroeffentlicht wird es von Hand in YouTube Studio."""
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import zlib
from hashlib import sha256
from pathlib import Path

import cv2
import numpy as np

import obs
from momente import schoen
from tempo import STRECKE, VORN, Lage
from youtube import YoutubeFehler

HIER = Path(__file__).resolve().parent
BILDER = {(4, 6): "Beide Außenkegel", (7, 8): "Die hinteren Seitenkegel", (2, 3): "Die vorderen Seitenkegel", (4, 5, 6): "Die ganze Querreihe"}
AB = 5                     # ab so vielen stehenden Kegeln zaehlt jedes Bild
DANACH = 6.0               # so lange nach der neuen Wurfzahl wird gespeichert; das Kamerabild kommt in OBS bis gut drei Sekunden spaeter an
ANLAUF, AUSLAUF = 5.0, 2.0 # das Video reicht so weit vor und hinter den Einschlag (Daniel, 02.01.2027: danach war es zu lang)
SUCHE = 1.5, 5.0           # so weit vor und hinter der neuen Wurfzahl wird der Einschlag in der Aufnahme gesucht
OHNE = 4.0, 5.0            # ist er nicht zu finden: so weit vor und hinter der neuen Wurfzahl
STEHT = 2.0                # so lange muss das Ergebnis unveraendert dastehen
FRISCH = 30.0              # aeltere Wuerfe stehen nicht mehr im Puffer
TAGE = 30                  # so lange bleiben fertige Videos auf dem PC
VERSUCHE = 5
SCHWERPUNKT = {1: (50, 92), 2: (30, 71), 3: (70, 71), 4: (10, 50), 5: (50, 50), 6: (90, 50), 7: (30, 29), 8: (70, 29), 9: (50, 8)}

# ffmpeg 7.1.1 fuer Windows: nur ffmpeg.exe aus der ZIP, 30 statt 92 MB. Die Pruefsumme gehoert zur entpackten Datei
FFMPEG = os.environ.get("LIVETICKER_FFMPEG", "https://github.com/GyanD/codexffmpeg/releases/download/7.1.1/ffmpeg-7.1.1-essentials_build.zip")
FFMPEG_AB, FFMPEG_LANG = 198, 30112546
FFMPEG_SUMME = "b90225987bdd042cca09a1efb5e34e9848f2d1dbf5fbcd388753a44145522997"


def bild(w):
    """Bezeichnung, wenn dieser Wurf ein schwieriges Bild ganz geraeumt hat, sonst None. Im Video steht sie nicht (Daniel, 02.01.2027)."""
    vor = w.get("vor")
    if w["n"] <= 15 or not vor or w.get("k") != len(vor) or w.get("steht") != []:
        return None
    return BILDER.get(tuple(vor)) or (f"{len(vor)} Kegel mit einem Wurf" if AB <= len(vor) < 9 else None)


def ausschnitte(tafel, tafeln, breite=1920, hoehe=1080):
    """Zwei Rechtecke (x, y, b, h) im Streambild: die Kegel dieser Bahn und die Bahn mit dem Spieler. Das Kamerabild fuellt das Streambild.

    tafel, tafeln: blaue Felder (x, y, Breite) als Anteil der Bildbreite."""
    x, y, a = (v * breite for v in tafel)
    gerade = lambda v: int(v) // 2 * 2
    kb = gerade(2.1 * a)
    kh = gerade(kb * 620 / 1080)
    kx = min(max(0, x + a / 2 - kb / 2), breite - kb)
    ky = min(max(0, y + .98 * a - kh / 2), hoehe - kh)
    oben = gerade(y + .7 * a)
    bh = gerade(hoehe - oben)
    bb = gerade(bh * 1080 / 1300)
    mitte = sum(t[0] + t[2] / 2 for t in tafeln) / 4 * breite
    # Die Bahnen laufen nach unten auseinander: zwischen den Kegeln hinten und dem Spieler vorn
    m = x + a / 2 + (x + a / 2 - mitte) * 1.1
    bx = min(max(0, m - bb / 2), breite - bb)
    return (gerade(kx), gerade(ky), kb, kh), (gerade(bx), oben, bb, bh)


def kegelfeld(tafel, tafeln, breite=1920, hoehe=1080):
    """Nur die Kegel dieser Bahn (x, y, b, h), ohne die Tafel darueber, auf der sich die Zahlen aendern."""
    t = [[v * breite for v in x] for x in tafeln]
    l, bahn = Lage(t), min(range(4), key=lambda i: abs(tafeln[i][0] - tafel[0]))
    d = STRECKE + .5
    m, halb = l.x(bahn, d), .42 * l.s / (d + VORN)
    x, oben, unten = max(0, int(m - halb)), max(0, int(l.y(STRECKE + 1, .45))), int(l.y(STRECKE - .1, .05))
    return x, oben, min(breite - x, int(2 * halb)), min(hoehe, unten) - oben


def einschlag(bilder, je=15):
    """Nummer des ersten Bilds, in dem die Kegel nach einer ruhigen halben Sekunde ploetzlich fallen, oder None. bilder: graue Bilder der Kegel."""
    b = np.asarray(bilder, np.int16)
    # Das am staerksten veraenderte Zehntel zaehlt: Oft stehen nur noch zwei Kegel
    s = np.sort(np.abs(np.diff(b, axis=0)).reshape(len(b) - 1, -1), axis=1)[:, -b[0].size // 10:].mean(axis=1) if len(b) > je else []
    for i in range(je // 2, len(s)):
        ruhe = float(np.median(s[i - je // 2:i]))
        if s[i] >= max(30, 3 * ruhe) and ruhe < 20:
            return i + 1
    return None


def zeichne_band(ziel, kegel, breite=1000, hoehe=230):
    """Dunkles Feld mit orangem Rand und dem Kegelbild, die Schrift setzt ffmpeg."""
    g = 4
    b = np.zeros((hoehe * g, breite * g, 4), np.uint8)
    blau, orange, grau = (63, 35, 20, 255), (30, 140, 242, 255), (174, 144, 127, 255)
    r = 20 * g
    for p, q in (((r, 0), (breite * g - r, hoehe * g)), ((0, r), (breite * g, hoehe * g - r))):
        cv2.rectangle(b, p, q, blau, -1)
    for x in (r, breite * g - r - 1):
        for y in (r, hoehe * g - r - 1):
            cv2.circle(b, (x, y), r, blau, -1)
    b[:, :16 * g][b[:, :16 * g, 3] > 0] = orange
    for n, (x, y) in SCHWERPUNKT.items():
        m = int((40 + x * 1.75) * g), int((27 + y * 1.75) * g)
        cv2.circle(b, m, 16 * g, orange if n in kegel else grau, -1 if n in kegel else 4 * g, cv2.LINE_AA)
    klein = cv2.resize(b, (breite, hoehe), interpolation=cv2.INTER_AREA)
    ok, roh = cv2.imencode(".png", klein)
    if not ok:
        raise OSError("Das Kegelbild lässt sich nicht zeichnen.")
    Path(ziel).write_bytes(roh.tobytes())   # imwrite kennt unter Windows keine Umlaute im Pfad


def befehl(ffmpeg, roh, ab, dauer, d):
    """Aufruf von ffmpeg im Arbeitsordner; Texte und Schriften liegen dort als Dateien, damit kein Name die Filter stoert."""
    k, b = ausschnitte(d["tafel"], d["tafeln"], d["breite"], d["hoehe"])
    schnitt = lambda r: "crop={2}:{3}:{0}:{1}".format(*r)
    gross = min(62, int(62 * 21 / max(21, len(d["name"][:34]))))
    f = (f"[0:v]fps=30,split[a][b];[a]{schnitt(k)},scale=1080:620:flags=lanczos,setsar=1[k];[b]{schnitt(b)},scale=1080:1300:flags=lanczos,setsar=1[l];"
         "[k][l]vstack,drawbox=0:614:1080:12:0xF28C1E:fill[v];[v][1:v]overlay=40:1390,"
         f"drawtext=fontfile=anton.ttf:textfile=name.txt:expansion=none:fontcolor=white:fontsize={gross}:x=295:y=1448,"
         "drawtext=fontfile=inter.ttf:textfile=spiel.txt:expansion=none:fontcolor=0xDBE3F0:fontsize=30:x=295:y=1540,format=yuv420p[o]")
    return [str(ffmpeg), "-v", "error", "-nostdin", "-y", "-ss", f"{ab:.2f}", "-t", f"{dauer:.2f}", "-i", str(roh), "-i", "band.png",
            "-filter_complex", f, "-map", "[o]", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "2",
            "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart", "fertig.mp4"]


def _still():
    """Unter Windows ohne schwarzes Fenster und mit niedrigem Vorrang."""
    return {"creationflags": 0x08000000 | 0x00004000} if os.name == "nt" else {}


def laenge(ffmpeg, datei):
    """Laenge eines Videos in Sekunden."""
    r = subprocess.run([str(ffmpeg), "-hide_banner", "-nostdin", "-i", str(datei)], capture_output=True, timeout=60, **_still())
    m = re.search(rb"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    if not m:
        raise OSError("Die Aufnahme aus OBS ist nicht lesbar.")
    return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])


class Highlights(threading.Thread):
    def __init__(self, ordner, stream, takt=5):
        """stream: der Thread aus stream.py, von ihm kommen Zugang, Zustand und die Sperre fuer OBS."""
        super().__init__(daemon=True)
        self.ordner, self.stream, self.takt = ordner, stream, takt
        self.an = bool(stream.d.get("highlights"))
        self._neu = queue.Queue(maxsize=20)
        self._kandidat, self._fertig = {}, set()
        self.text, self.gut = "", True
        self.laedt, self._probe, self._puffer_ab, self._raeum_ab = False, False, 0.0, 0.0
        self._puffer_da = False

    # --- Wurf erkennen, wird beim Mitschreiben gerufen und darf nichts aufhalten ---
    def sieh(self, zeit, kennung, liste, angaben):
        """liste: Wuerfe des laufenden Satzes, angaben(): Name, Spiel und Tafeln, erst noetig, wenn es ein Treffer ist."""
        if not self.an or not (self.stream.d["laeuft"] or {}).get("art") == "spiel":
            self._kandidat.clear()
            return
        for w in liste[-3:]:
            k = (*kennung, w["n"])
            titel = bild(w) if zeit - w["z"] < FRISCH else None
            if k in self._fertig or not titel:
                self._kandidat.pop(k, None)
                continue
            if self._kandidat.setdefault(k, (titel, zeit))[0] != titel:
                self._kandidat[k] = titel, zeit
            if zeit - self._kandidat[k][1] >= STEHT and zeit - w["z"] >= DANACH:
                self._fertig.add(k)
                del self._kandidat[k]
                try:
                    self._neu.put_nowait({"z": w["z"], "titel": titel, "kegel": list(w["vor"]), **angaben()})
                except queue.Full:
                    print("Highlight nicht gespeichert, es warten schon zu viele.", file=sys.stderr)

    # --- Bedienseite ---
    def stand(self):
        d = list(self._alle())
        return {"an": self.an, "ffmpeg": self.ffmpeg() is not None, "laedt": self.laedt, "probe": self._probe, "text": self.text, "gut": self.gut,
                "wartet": sum(not x.get("video") and not x.get("fehler") for x in d), "oben": sum(bool(x.get("video")) for x in d),
                "kaputt": sum(bool(x.get("fehler")) for x in d)}

    def aktion(self, p):
        if "an" in p:
            if p["an"] and not self.ffmpeg():
                raise ValueError("Bitte zuerst den Videoschnitt laden.")
            self.an = self.stream.d["highlights"] = bool(p["an"])
            self.stream.sichere()
        if p.get("laden") and not self.laedt:
            self.laedt = True
            threading.Thread(target=self._lade, daemon=True).start()
        if p.get("probe") and not self._probe:
            if not self.ffmpeg():
                raise ValueError("Bitte zuerst den Videoschnitt laden.")
            if not self.stream.yt.bereit():
                raise ValueError("Bitte zuerst mit YouTube verbinden.")
            if self.stream.d["laeuft"]:
                raise ValueError("Die Probe geht nicht, während gestreamt wird.")
            if not p.get("tafeln"):
                raise ValueError("Die Tafeln sind im Kamerabild gerade nicht gefunden.")
            self._probe = True
            self._neu.put({"probe": True, "titel": "Beide Außenkegel", "kegel": [4, 6], "name": "Probe", "spiel": "Probe vom " + time.strftime("%d.%m.%Y"),
                           **p["tafeln"]})
        return {}

    # --- ffmpeg ---
    def ffmpeg(self):
        p = self.ordner.parent / "ffmpeg" / "ffmpeg.exe"
        return p if p.is_file() else None

    def _lade(self):
        ziel = self.ordner.parent / "ffmpeg"
        try:
            self.text, self.gut = "Der Videoschnitt wird geladen (30 MB) ...", True
            a = urllib.request.Request(FFMPEG, headers={"Range": f"bytes={FFMPEG_AB}-{FFMPEG_AB + FFMPEG_LANG - 1}"})
            with urllib.request.urlopen(a, timeout=60) as r:
                roh = r.read(FFMPEG_LANG + 1) if r.status == 206 else b""
            daten = zlib.decompressobj(-15).decompress(roh, 100_000_000) if len(roh) == FFMPEG_LANG else b""
            if sha256(daten).hexdigest() != FFMPEG_SUMME:
                raise ValueError("Die geladene Datei ist nicht die erwartete. Sie wurde nicht gespeichert.")
            ziel.mkdir(parents=True, exist_ok=True)
            (ziel / "ffmpeg.neu").write_bytes(daten)
            os.replace(ziel / "ffmpeg.neu", ziel / "ffmpeg.exe")
            self.text, self.gut = "Der Videoschnitt ist da.", True
        except ValueError as e:
            self.text, self.gut = str(e), False
        except Exception as e:
            print("Videoschnitt nicht geladen:", repr(e), file=sys.stderr)
            self.text, self.gut = "Der Videoschnitt konnte nicht geladen werden. Ist der PC mit dem Internet verbunden?", False
        self.laedt = False

    # --- OBS ---
    def _halte_puffer(self, jetzt):
        """Solange der Stream des Spieltags laeuft, laeuft auch der Wiedergabepuffer. Beendet wird er zusammen mit dem Stream."""
        l = self.stream.d["laeuft"]
        if not self.an or not l or l.get("art") != "spiel" or not l.get("von"):
            self._puffer_ab, self._puffer_da = 0.0, False
            return
        if jetzt < self._puffer_ab:
            return
        self._puffer_ab = jetzt + 60
        try:
            with obs.verbinde() as o:
                if o.sendet() and not o.puffert():
                    o.starte_puffer()
            self._puffer_da, self.text, self.gut = True, "Bereit, OBS hält die letzten Sekunden fest.", True
        except (obs.ObsFehler, OSError) as e:
            self._puffer_da, self.text, self.gut = False, str(e) if isinstance(e, obs.ObsFehler) else "OBS antwortet nicht.", False

    def _hole(self, d):
        """Laesst OBS die letzten Sekunden speichern und legt sie mit allen Angaben in den eigenen Ordner."""
        if d.get("probe"):
            return self._hole_probe(d)
        if time.time() - d["z"] > FRISCH:
            raise obs.ObsFehler("Ein Highlight kam zu spät, es stand nicht mehr im Puffer von OBS.")
        with obs.verbinde() as o:
            self._speichere(o, d)

    def _hole_probe(self, d):
        """Stellt dafuer kurz auf das Profil „Spieltag“, denn dort muss der Puffer eingeschaltet sein."""
        with self.stream.obs_sperre, obs.verbinde(True) as o:
            if o.sendet() or o.ruf("GetRecordStatus")["outputActive"]:
                raise obs.ObsFehler("Die Probe geht nicht, während OBS streamt oder aufnimmt.")
            vorher = o.stellung()
            try:
                o.wechsle("Spieltag", vorher[1])
                if not o.puffert():
                    o.starte_puffer()
                self.text, self.gut = "Probe läuft, OBS nimmt 15 Sekunden auf ...", True
                time.sleep(15)
                d["z"] = time.time() - DANACH
                self._speichere(o, d)
            finally:
                try:
                    o.beende_puffer()
                finally:
                    o.wechsle(*vorher)

    def _speichere(self, o, d):
        um = time.time()
        datei = o.speichere_puffer()
        ziel = self.ordner / time.strftime("%Y-%m-%d-%H%M%S", time.localtime(d["z"]))
        while ziel.exists():
            ziel = ziel.with_name(ziel.name + "b")
        ziel.mkdir(parents=True)
        shutil.move(str(datei), ziel / ("roh" + Path(datei).suffix.lower()))
        g = o.ruf("GetVideoSettings")
        self._sichere(ziel, {**d, "ende": um, "breite": int(g["outputWidth"]), "hoehe": int(g["outputHeight"])})

    # --- Ablage ---
    def _alle(self):
        for p in sorted(self.ordner.glob("*/daten.json")):
            try:
                yield {**json.loads(p.read_text("utf-8")), "ordner": p.parent}
            except (OSError, ValueError):
                continue

    @staticmethod
    def _sichere(ordner, d):
        (ordner / "daten.neu").write_text(json.dumps({k: v for k, v in d.items() if k != "ordner"}, ensure_ascii=False), "utf-8")
        os.replace(ordner / "daten.neu", ordner / "daten.json")

    # --- Schnitt und Hochladen, erst wenn nicht gestreamt wird ---
    def _finde_einschlag(self, ff, roh, um, d):
        """Sekunde des Einschlags in der Aufnahme. Gesucht um die neue Wurfzahl herum, denn wie weit OBS hinterherhinkt, ist nicht bekannt."""
        x, y, b, h = kegelfeld(d["tafel"], d["tafeln"], d["breite"], d["hoehe"])
        ab = max(0.0, um - SUCHE[0])
        r = subprocess.run([str(ff), "-v", "error", "-nostdin", "-ss", f"{ab:.2f}", "-t", f"{um + SUCHE[1] - ab:.2f}", "-i", str(roh), "-an",
                            "-vf", f"fps=15,crop={b}:{h}:{x}:{y},scale=36:22:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True, timeout=120, **_still())
        n = len(r.stdout) // (36 * 22)
        i = einschlag(np.frombuffer(r.stdout[:n * 36 * 22], np.uint8).reshape(n, 22, 36))
        return None if i is None else ab + i / 15

    def _schneide(self, d):
        o, ff = d["ordner"], self.ffmpeg()
        roh = next(p for p in o.glob("roh.*"))
        lang = laenge(ff, roh)
        um = lang - (d["ende"] - d["z"])
        fall = self._finde_einschlag(ff, roh, um, d)
        ab, bis = (um - OHNE[0], um + OHNE[1]) if fall is None else (fall - ANLAUF, fall + AUSLAUF)
        ab = max(0.0, ab)
        zeichne_band(o / "band.png", d["kegel"])
        for name, t in (("name", d["name"][:34]), ("spiel", d["spiel"][:52])):
            (o / f"{name}.txt").write_text(" ".join(t.split()), "utf-8")
        shutil.copyfile(HIER / "pdf" / "anton.ttf", o / "anton.ttf")
        shutil.copyfile(HIER / "pdf" / "inter-400.ttf", o / "inter.ttf")
        r = subprocess.run(befehl(ff, roh.name, ab, bis - ab, d), cwd=o, capture_output=True, timeout=900, **_still())
        if r.returncode or not (o / "fertig.mp4").is_file():
            raise OSError("ffmpeg: " + r.stderr.decode("utf-8", "replace")[-300:])
        os.replace(o / "fertig.mp4", o / "short.mp4")
        for n in ("band.png", "name.txt", "spiel.txt", "anton.ttf", "inter.ttf", roh.name):
            (o / n).unlink(missing_ok=True)

    def _arbeite(self, jetzt):
        """Ein Video je Runde."""
        if self.stream.d["laeuft"] or not self.ffmpeg() or not self.stream.yt.bereit():
            return
        for d in self._alle():
            if d.get("video") or d.get("fehler") or d.get("erst_ab", 0) > jetzt:
                continue
            o = d["ordner"]
            try:
                if not (o / "short.mp4").is_file():
                    self.text, self.gut = "Ein Short wird geschnitten ...", True
                    self._schneide(d)
                self.text, self.gut = "Ein Short wird hochgeladen ...", True
                tag = time.strftime("%d.%m.%Y", time.localtime(d["z"]))
                d["video"] = self.stream.yt.lade_hoch((o / "short.mp4").read_bytes(), f"{d['name']}, {d['spiel']} #Shorts",
                                                      f"Mit einem Wurf geräumt.\n{d['name']}\n{d['spiel']}\n{tag}")
                self.text, self.gut = "Ein neuer Short wartet in YouTube Studio auf die Freigabe.", True
            except (YoutubeFehler, OSError, StopIteration, subprocess.SubprocessError) as e:
                print("Highlight:", repr(e), file=sys.stderr)
                netz = isinstance(e, urllib.error.URLError)
                d["versuche"] = d.get("versuche", 0) + (not netz)   # ohne Internet beliebig oft
                d["erst_ab"] = jetzt + 600
                self.text, self.gut = str(e) if isinstance(e, YoutubeFehler) else "Ein Short wurde nicht fertig, neuer Versuch in zehn Minuten.", False
                if d["versuche"] >= VERSUCHE:
                    d["fehler"] = str(e)[:300]
            self._sichere(o, d)
            return

    def _raeume_auf(self, jetzt):
        if jetzt < self._raeum_ab:
            return
        self._raeum_ab = jetzt + 3600
        for d in self._alle():
            if (d.get("video") or d.get("fehler")) and jetzt - d["z"] > TAGE * 86400:
                shutil.rmtree(d["ordner"], ignore_errors=True)

    def run(self):
        while True:
            d = None
            try:
                d = self._neu.get(timeout=self.takt)
                self._hole(d)
                self.text, self.gut = "Die Probe wird geschnitten ..." if d.get("probe") else "Ein Highlight ist gespeichert, nach dem Stream wird es geschnitten.", True
            except queue.Empty:
                pass
            except (obs.ObsFehler, OSError) as e:
                self.text, self.gut = str(e) if isinstance(e, obs.ObsFehler) else "OBS hat das Highlight nicht gespeichert.", False
                print("Highlight nicht gespeichert:", repr(e), file=sys.stderr)
            except Exception as e:   # der Liveticker selbst darf davon nichts merken
                self.text, self.gut = "Unerwarteter Fehler bei den Highlights.", False
                print("Highlights:", repr(e), file=sys.stderr)
            if d and d.get("probe"):
                self._probe = False
            try:
                jetzt = time.time()
                self._halte_puffer(jetzt)
                self._arbeite(jetzt)
                self._raeume_auf(jetzt)
            except Exception as e:
                self.text, self.gut = "Unerwarteter Fehler bei den Highlights.", False
                print("Highlights:", repr(e), file=sys.stderr)


def wer(name, mannschaft):
    """Name fuer das Video, ohne Namen die Mannschaft."""
    return schoen(name) or mannschaft
