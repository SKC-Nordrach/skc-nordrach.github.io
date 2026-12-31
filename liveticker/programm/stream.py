"""Streamt das Training von selbst: nicht gelistet und ohne Ton, vom ersten Probewurf bis 15 Minuten nach dem letzten Wurf.

Ob heute jemand angemeldet ist, sagt die Vereins-App (training_stream). In OBS gibt es dafuer ein eigenes Profil und eine eigene
Szenensammlung, beide mit dem Namen "Training". Die Einstellungen fuer die Heimspiele werden nie veraendert."""
import json
import os
import sys
import threading
import time

import obs
from youtube import Youtube, YoutubeFehler

NAME = "Training"        # Profil und Szenensammlung in OBS
STILL = 15 * 60          # so lange nach dem letzten Wurf endet der Stream, danach beginnt er mit dem naechsten Wurf neu
HOECHSTENS = 11 * 3600   # ueber 12 Stunden speichert YouTube nichts
FRAGEN = 60              # Sekunden zwischen zwei Nachfragen bei der App
NOCHMAL = 5 * 60         # nach einem Fehler


class Stream(threading.Thread):
    def __init__(self, datei, frage, lage, rueck, takt=10):
        """datei: Ablage mit Zugang und Zustand; frage(neu) fragt die App; lage() liefert (Modus, Zeit des letzten Wurfs)."""
        super().__init__(daemon=True)
        self.datei, self.frage, self.lage, self.takt = datei, frage, lage, takt
        try:
            self.d = json.loads(datei.read_text("utf-8"))
        except (OSError, ValueError):
            self.d = {}
        for k, v in (("an", False), ("zugang", {}), ("videos", []), ("geloescht", []), ("verworfen", []), ("laeuft", None), ("zurueck", None), ("aus_am", "")):
            self.d.setdefault(k, v)
        self.yt = Youtube(self.d["zugang"], rueck)
        self.text, self.gut = "", False
        self.neu = threading.Event()
        self._sperre = threading.RLock()   # nur fuer die Datei
        self._antwort, self._gefragt, self._erst_ab, self._ton_ab = None, 0.0, 0.0, 0.0
        self._app_fehler, self._raeum_ab, self._yt_ab = "", 0.0, 0.0

    def sichere(self):
        with self._sperre:
            self.datei.parent.mkdir(parents=True, exist_ok=True)
            neu = self.datei.with_suffix(".neu")
            neu.write_text(json.dumps(self.d, ensure_ascii=False, indent=1), "utf-8")
            os.replace(neu, self.datei)

    def stand(self):
        """Fuer die Bedienseite, ohne Zugangsdaten."""
        z = self.d["zugang"]
        return {"an": self.d["an"], "kennung": bool(z.get("kennung")), "kanal": z.get("kanal", "") if self.yt.bereit() else "",
                "laeuft": bool(self.d["laeuft"]), "heute_aus": self.d["aus_am"] == self._heute(), "text": self.text, "gut": self.gut}

    # --- Knoepfe auf der Bedienseite ---
    def aktion(self, p):
        if "kennung" in p:
            k, g = str(p["kennung"]).strip()[:200], str(p.get("geheim", "")).strip()[:200]
            if not k.endswith(".apps.googleusercontent.com") or not g:
                raise ValueError("Bitte Client-ID und Clientschlüssel aus dem Google-Projekt eintragen.")
            self.d["zugang"].clear()
            self.d["zugang"].update(kennung=k, geheim=g)
        if "an" in p:
            self.d["an"] = bool(p["an"])
        if "heute" in p:
            self.d["aus_am"] = "" if p["heute"] else self._heute()
            self._erst_ab = 0.0
        if p.get("trennen"):
            if self.d["laeuft"]:
                raise ValueError("Bitte zuerst den Stream beenden.")
            self.d["zugang"].clear()
        self.sichere()
        self.neu.set()
        if p.get("verbinden"):
            if not self.d["zugang"].get("kennung"):
                raise ValueError("Bitte zuerst Client-ID und Clientschlüssel eintragen.")
            return {"adresse": self.yt.adresse()}
        return {}

    def angemeldet(self, status, code):
        self.yt.antwort(status, code)
        self._erst_ab = 0.0
        self.sichere()
        self.neu.set()

    # --- Ablauf ---
    @staticmethod
    def _heute():
        return time.strftime("%Y-%m-%d")

    def _frage_app(self, jetzt):
        modus, _ = self.lage()
        if jetzt - self._gefragt < (FRAGEN if modus == "training" or self.d["laeuft"] else 1800):
            return
        self._gefragt, tag = jetzt, self._heute()
        geloescht = list(self.d["geloescht"])
        a = self.frage({"videos": [v for v in self.d["videos"] if v.get("von")], "geloescht": geloescht})
        if not isinstance(a, dict):
            raise RuntimeError("Die App antwortet nicht wie erwartet.")
        self._antwort = {**a, "tag": tag}
        self.d["geloescht"] = [x for x in self.d["geloescht"] if x not in geloescht]
        self.sichere()

    def _soll(self, jetzt):
        """(streamen?, Begruendung)"""
        modus, wurf = self.lage()
        if modus != "training":
            return False, "Heute ist Heimspiel, das Training wird nicht gestreamt."
        if self.d["aus_am"] == self._heute():
            return False, "Für heute ausgeschaltet."
        if not self.d["laeuft"]:   # ein laufender Stream braucht die App nicht mehr
            if not (a := self._antwort) or a["tag"] != self._heute():
                return False, self._app_fehler or "Die App ist nicht zu erreichen."
            if not a["angemeldet"]:
                return False, "Heute ist niemand zum Training angemeldet."
        if jetzt - wurf > STILL:
            return False, "Beendet, seit 15 Minuten kein Wurf." if self.d["laeuft"] else "Der Stream startet mit dem ersten Probewurf."
        if self.d["laeuft"] and jetzt - self.d["laeuft"]["seit"] > HOECHSTENS:
            return False, "Nach elf Stunden beendet."
        return True, ""

    def schritt(self):
        jetzt = time.time()
        if self.d["laeuft"] is None and self.d["zurueck"]:
            self._stelle_zurueck()
        if not self.yt.bereit() or not self.d["an"]:
            if self.d["laeuft"]:
                self._beende("Ausgeschaltet.")
            self.text, self.gut = "" if self.yt.bereit() else "Noch nicht mit YouTube verbunden.", False
            if not self.yt.bereit():
                return
        try:
            self._frage_app(jetzt)
            self._app_fehler = ""
        except Exception as e:
            self._app_fehler = str(e) if isinstance(e, RuntimeError) else "Die App ist nicht zu erreichen."
        soll, grund = self._soll(jetzt) if self.d["an"] else (False, "")
        if self.d["laeuft"] and not soll:   # das Beenden geht allem anderen vor
            self._beende(grund)
        if jetzt >= self._raeum_ab:
            try:
                self._raeume_auf(jetzt)
            except YoutubeFehler as e:
                if e.abgemeldet:
                    raise
                self._raeum_ab = jetzt + 600
                print("Videos nicht aufgeräumt:", e, file=sys.stderr)
        if not self.d["an"]:
            return
        if self.d["laeuft"]:
            self._sieh_nach(jetzt)
        elif soll:
            if jetzt >= self._erst_ab:
                self._starte(jetzt)
        else:
            self.text, self.gut = grund, bool(self._antwort) and not self._app_fehler

    def _starte(self, jetzt):
        self.text, self.gut = "Der Stream wird gestartet ...", False
        self._erst_ab = jetzt + NOCHMAL
        with obs.verbinde(True) as o:
            if o.sendet() or o.ruf("GetRecordStatus")["outputActive"]:
                raise obs.ObsFehler("OBS streamt oder nimmt schon auf, daran wird nichts geändert.")
            stellung = o.stellung()
            if stellung != (NAME, NAME):
                self.d["zurueck"] = self.d["zurueck"] or list(stellung)
                self.sichere()
                o.wechsle(NAME, NAME)
            o.stumm()
            adresse, schluessel = self.yt.eingang()

            def merke(ident):
                self.d["laeuft"] = {"id": ident, "seit": int(time.time()), "von": None}
                self.sichere()
            try:
                ident = self.yt.lege_an(f"Training {time.strftime('%d.%m.%Y')}", merke)
                if o.stellung() != (NAME, NAME):   # nie den Schluessel im Profil der Heimspiele aendern
                    raise obs.ObsFehler("OBS steht nicht mehr auf dem Profil „Training“.")
                o.ruf("SetStreamServiceSettings", streamServiceType="rtmp_custom", streamServiceSettings={"server": adresse, "key": schluessel, "use_auth": False})
                o.stumm()
                o.ruf("StartStream")
                for _ in range(90):
                    time.sleep(1)
                    if o.sendet() and (l := self.yt.lage(ident)) and l[0] == "live" and l[1]:
                        break
                else:
                    raise obs.ObsFehler("Das Bild ist nicht bei YouTube angekommen. Bitte Internet und OBS prüfen.")
            except Exception:
                self._brich_ab(o)
                raise
        self.d["laeuft"]["von"] = l[1]
        self.d["videos"].append({"id": ident, "von": l[1]})
        self.sichere()
        self._gefragt = 0.0   # den Link gleich melden
        self._ton_ab = time.time() + 60
        self.text, self.gut = f"Der Stream läuft seit {time.strftime('%H:%M', time.localtime(l[1]))} Uhr, ohne Ton.", True

    def _halte_an(self, o):
        """Nur den eigenen Stream: ein Stream aus einem anderen Profil gehoert jemand anderem."""
        if o.sendet() and o.stellung()[0] == NAME:
            o.ruf("StopStream")
            for _ in range(30):
                if not o.sendet():
                    break
                time.sleep(1)

    def _brich_ab(self, o):
        """Nichts Halbes stehen lassen. Was hier nicht klappt, holt _raeume_auf nach."""
        try:
            self._halte_an(o)
        except Exception as e:
            print("OBS nicht angehalten:", e, file=sys.stderr)
        if self.d["laeuft"]:
            self.d["verworfen"].append(self.d["laeuft"]["id"])
            self.d["laeuft"] = None
            self.sichere()

    def _sieh_nach(self, jetzt):
        """Laeuft er wirklich noch, und noch ohne Ton? Auch nach einem Neustart dieses Programms."""
        if jetzt < self._ton_ab:
            return
        self._ton_ab = jetzt + 30
        v = self.d["laeuft"]
        try:
            with obs.verbinde() as o:
                da = o.sendet() and o.stellung()[0] == NAME
                if da:
                    o.stumm()
            war_weg, self._stumm = getattr(self, "_stumm", 0) > 0, 0
        except (obs.ObsFehler, OSError):
            # Antwortet OBS einmal nicht, ist der Stream deshalb nicht zu Ende: erst nach drei Versuchen (anderthalb Minuten)
            self._stumm = getattr(self, "_stumm", 0) + 1
            if self._stumm < 3 and v["von"]:
                self.text, self.gut = "OBS antwortet gerade nicht, neuer Versuch läuft.", False
                return
            self._stumm = 0
            self._beende("OBS antwortet nicht mehr, der Stream ist beendet.")   # zu oder abgestuerzt: heute darf er wieder starten
            return
        if not da or not v["von"]:   # OBS hat geantwortet: dort hat jemand den Stream von Hand beendet
            self._beende("Der Stream wurde in OBS beendet.")
            if v["von"] and not war_weg:   # war OBS gerade weg, ist es neu gestartet worden: dann darf der Stream wieder beginnen
                self.d["aus_am"] = self._heute()
                self.sichere()
            return
        if jetzt >= self._yt_ab:   # war das Internet laenger weg, hat YouTube das Video beendet und OBS sendet ins Leere
            self._yt_ab = jetzt + 120
            l = self.yt.lage(v["id"])
            if not l or l[0] in ("complete", "revoked"):
                self._beende("YouTube hat den Stream beendet, gleich beginnt ein neuer.")
                return
        self.text, self.gut = f"Der Stream läuft seit {time.strftime('%H:%M', time.localtime(v['von']))} Uhr, ohne Ton.", True

    @staticmethod
    def _obs_da():
        """OBS laeuft noch: dann hat jemand den Stream dort von Hand beendet, und er startet heute nicht wieder von selbst."""
        try:
            with obs.verbinde():
                return True
        except (obs.ObsFehler, OSError):
            return False

    def _beende(self, grund):
        v = self.d["laeuft"]
        try:
            with obs.verbinde() as o:
                self._halte_an(o)
                if o.sendet() and o.stellung()[0] == NAME:
                    raise obs.ObsFehler("OBS beendet den Stream nicht. Bitte in OBS auf „Stream beenden“ klicken.")
        except (ConnectionError, TimeoutError):
            pass
        except obs.ObsFehler as e:
            if "läuft nicht" not in str(e):
                self.yt.beende(v["id"])   # dann wenigstens bei YouTube
                raise
        self.yt.beende(v["id"])
        for x in self.d["videos"]:
            if x["id"] == v["id"]:
                x["bis"] = int(time.time())
        if not v["von"]:
            self.d["verworfen"].append(v["id"])
        self.d["laeuft"] = None
        self.sichere()
        self._gefragt = self._erst_ab = 0.0
        self.text, self.gut = grund, True
        self._stelle_zurueck()

    def _stelle_zurueck(self):
        """Profil und Szenensammlung wieder wie vor dem Training. Klappt es nicht, wird es immer wieder versucht."""
        if not self.d["zurueck"]:
            return
        try:
            with obs.verbinde() as o:
                if o.sendet() or o.ruf("GetRecordStatus")["outputActive"]:
                    return
                if o.stellung()[0] == NAME or o.stellung()[1] == NAME:   # sonst hat schon jemand umgestellt
                    o.wechsle(*self.d["zurueck"])
        except (obs.ObsFehler, OSError):
            return
        self.d["zurueck"] = None
        self.sichere()

    def _raeume_auf(self, jetzt):
        """Loeschen, was aelter als 14 Tage ist oder nie richtig lief."""
        alt = [v["id"] for v in self.d["videos"] if v["von"] < jetzt - 15 * 86400]   # auch wenn die App es nicht mehr kennt
        for ident in dict.fromkeys([*self.d["verworfen"], *alt, *(self._antwort or {}).get("weg", [])]):
            if self.d["laeuft"] and self.d["laeuft"]["id"] == ident:
                continue
            self.yt.loesche(ident)
            self.d["videos"] = [v for v in self.d["videos"] if v["id"] != ident]
            self.d["verworfen"] = [x for x in self.d["verworfen"] if x != ident]
            self.d["geloescht"].append(ident)
            if self._antwort:
                self._antwort["weg"] = [x for x in self._antwort["weg"] if x != ident]
            self.sichere()

    def run(self):
        while True:
            try:
                self.schritt()
            except YoutubeFehler as e:
                self.text, self.gut = str(e), False
                if e.abgemeldet:
                    self.d["zugang"].pop("dauer", None)
                    self.sichere()
            except (obs.ObsFehler, RuntimeError) as e:
                self.text, self.gut = str(e), False
            except OSError:
                self.text, self.gut = "Gerade keine Verbindung ins Internet, neuer Versuch läuft.", False
            except Exception as e:   # der Liveticker selbst darf davon nichts merken
                self.text, self.gut = "Unerwarteter Fehler beim Stream, neuer Versuch läuft.", False
                print("Stream:", repr(e), file=sys.stderr)
            self.neu.wait(self.takt)
            self.neu.clear()
