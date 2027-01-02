"""Streamt von selbst auf YouTube.

Training: nicht gelistet und ohne Ton, vom ersten Probewurf bis 15 Minuten nach dem letzten Wurf. Ob heute jemand angemeldet ist, sagt
die Vereins-App (training_stream). In OBS gibt es dafuer ein eigenes Profil und eine eigene Szenensammlung, beide "Training".
Heimspiele: oeffentlich und mit Ton, ein Video fuer den ganzen Tag, von den ersten Probewuerfen bis 15 Minuten nach dem Ende des letzten
Spiels (Daniel, 31.12.2026). Der Titel kommt aus dem Spielplan. Eigenes Profil "Spieltag", die Szenensammlung bleibt, wie sie steht.
Das Profil, mit dem von Hand gestreamt wird, wird nie veraendert. Diese Videos kommen nicht in die Liste fuers Training und werden
nie geloescht, wenn sie einmal liefen."""
import json
import os
import re
import sys
import threading
import time

import kapitel
import obs
from youtube import Youtube, YoutubeFehler

NAME = "Training"        # Profil und Szenensammlung in OBS
PROFIL = {"training": NAME, "spiel": "Spieltag"}
SCHALTER = {"training": "an", "spiel": "an_spiel"}
VORHER = 3600            # so lange vor dem ersten Spiel duerfen Probewuerfe den Stream starten
VERWAIST = 3600          # ohne erkanntes Spielende: so lange nach dem letzten Wurf, wenn kein Spiel mehr folgt
STILL = 15 * 60          # so lange nach dem letzten Wurf endet der Stream, danach beginnt er mit dem naechsten Wurf neu
HOECHSTENS = 11 * 3600   # ueber 12 Stunden speichert YouTube nichts
FRAGEN = 60              # Sekunden zwischen zwei Nachfragen bei der App
NOCHMAL = {"training": 5 * 60, "spiel": 60}   # nach einem Fehler


def titel(spiele, spieltage):
    """Titel fuer den ganzen Tag, hoechstens 100 Zeichen. spiele: [(Heim, Gast)], spieltage: Nummern dazu oder None."""
    tag = f" | {spieltage[0]}. Spieltag" if spieltage and spieltage[0] and len(set(spieltage)) == 1 else ""
    paare = [f"{h} - {g}" for h, g in spiele]
    kurz = [paare[0], *(p.removeprefix("SKC Nordrach ") for p in paare[1:])]
    t = next((t for t in (" // ".join(paare) + tag, " // ".join(kurz) + tag, " // ".join(kurz)) if len(t) <= 100), " // ".join(kurz)[:99] + "…")
    return re.sub(r"[<>]", "", t)   # die nimmt YouTube nicht an


class Stream(threading.Thread):
    def __init__(self, datei, frage, lage, rueck, takt=10):
        """datei: Ablage mit Zugang und Zustand; frage(neu) fragt die App; lage() liefert (Modus, Zeit des letzten Wurfs,
        am Heimspieltag dazu aktiv, folgt, ende, titel, ab; sonst None)."""
        super().__init__(daemon=True)
        self.datei, self.frage, self.lage, self.takt = datei, frage, lage, takt
        try:
            self.d = json.loads(datei.read_text("utf-8"))
        except (OSError, ValueError):
            self.d = {}
        for k, v in (("an", False), ("an_spiel", False), ("zugang", {}), ("videos", []), ("geloescht", []), ("verworfen", []), ("kapitel", []), ("laeuft", None), ("zurueck", None), ("aus_am", "")):
            self.d.setdefault(k, v)
        self.yt = Youtube(self.d["zugang"], rueck)
        self.text, self.gut = "", False
        self.neu = threading.Event()
        self._sperre = threading.RLock()   # nur fuer die Datei
        self.obs_sperre = threading.RLock()   # solange die Probe der Highlights das Profil gewechselt hat
        self._antwort, self._gefragt, self._erst_ab, self._ton_ab = None, 0.0, 0.0, 0.0
        self._app_fehler, self._raeum_ab, self._yt_ab = "", 0.0, 0.0
        self._vorab_ab, self._vorab, self._gesucht = 0.0, ("", True), False
        self._kapitel_ab = 0.0

    def sichere(self):
        with self._sperre:
            self.datei.parent.mkdir(parents=True, exist_ok=True)
            neu = self.datei.with_suffix(".neu")
            neu.write_text(json.dumps(self.d, ensure_ascii=False, indent=1), "utf-8")
            os.replace(neu, self.datei)

    def stand(self):
        """Fuer die Bedienseite, ohne Zugangsdaten."""
        z = self.d["zugang"]
        spiel = self.lage()[2]
        return {"an": self.d["an"], "an_spiel": self.d["an_spiel"], "art": self._art(), "titel": spiel["titel"] if spiel else "", "kennung": bool(z.get("kennung")), "kanal": z.get("kanal", "") if self.yt.bereit() else "",
                "laeuft": bool(self.d["laeuft"]), "heute_aus": self.d["aus_am"] == self._heute(), "text": self.text, "gut": self.gut}

    # --- Knoepfe auf der Bedienseite ---
    def aktion(self, p):
        if "kennung" in p:
            k, g = str(p["kennung"]).strip()[:200], str(p.get("geheim", "")).strip()[:200]
            if not k.endswith(".apps.googleusercontent.com") or not g:
                raise ValueError("Bitte Client-ID und Clientschlüssel aus dem Google-Projekt eintragen.")
            self.d["zugang"].clear()
            self.d["zugang"].update(kennung=k, geheim=g)
        for k in SCHALTER.values():
            if k in p:
                self.d[k] = bool(p[k])
                self._erst_ab = self._vorab_ab = 0.0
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
    def _art(self):
        """Was gerade gestreamt wird, sonst was heute zu streamen waere."""
        return self.d["laeuft"].get("art", "training") if self.d["laeuft"] else "spiel" if self.lage()[0] == "spiel" else "training"

    def _ist_an(self):
        return self.d[SCHALTER[self._art()]]

    @staticmethod
    def _heute():
        return time.strftime("%Y-%m-%d")

    def _frage_app(self, jetzt):
        if jetzt - self._gefragt < (FRAGEN if self._art() == "training" else 1800):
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
        modus, wurf, spiel = self.lage()
        if self._art() == "spiel":
            return self._soll_spiel(jetzt, modus, wurf, spiel)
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

    def _soll_spiel(self, jetzt, modus, wurf, s):
        v = self.d["laeuft"]
        if modus != "spiel":
            return False, "Heute ist Training."
        if self.d["aus_am"] == self._heute():
            return False, "Für heute ausgeschaltet."
        if v:
            if jetzt - v["seit"] > HOECHSTENS:
                return False, "Nach elf Stunden beendet."
            if not s:   # der Plan kann sich aendern, waehrend gestreamt wird
                s = {"aktiv": False, "folgt": False, "ende": False}
            if s.get("kapitel") and kapitel.merke(v.setdefault("kapitel", []), jetzt, s["kapitel"]):
                self.sichere()
            ende = s["ende"] or v.get("ende", False) and not s["aktiv"]   # auch wenn nach dem Spiel schon alles geleert wurde
            # Neue Probewuerfe zaehlen sofort: Nach einer langen Pause ist der erste Wurf noch nicht gelesen, wenn das Spiel schon beginnt
            letzter = max(wurf, v.get("wurf", 0), v["seit"], jetzt if s["aktiv"] and not v.get("aktiv", True) else 0)
            if (ende, letzter, s["aktiv"]) != (v.get("ende", False), v.get("wurf", 0), v.get("aktiv")):
                v["ende"], v["wurf"], v["aktiv"] = ende, letzter, s["aktiv"]
                self.sichere()
            if not s["folgt"] and not s["aktiv"] and jetzt - letzter > (STILL if ende else VERWAIST):
                return False, "Der Stream ist beendet, für heute sind alle Spiele vorbei."
            if not s["folgt"] and jetzt - letzter > VERWAIST:   # ein Durchgang steht noch offen, aber niemand spielt mehr
                return False, "Beendet, seit einer Stunde kein Wurf."
            return True, ""
        if not s:
            return False, "Heute steht kein Heimspiel im Spielplan der App."
        if s["aktiv"] and jetzt >= s["ab"] and jetzt - wurf <= STILL:
            return True, ""
        if s["ende"] and not s["folgt"]:
            return False, "Für heute sind alle Spiele vorbei."
        return False, "Startet von selbst mit den Probewürfen."

    def _sieh_vorab(self, jetzt, s):
        """Vor dem ersten Spiel: Ist in OBS alles da? Dann ist noch Zeit, es zu richten."""
        if not s or s["ende"] or jetzt < s["ab"] - 3600 or self.d["aus_am"] == self._heute():
            return "", True
        if jetzt >= self._vorab_ab:
            self._vorab_ab = jetzt + 60
            try:
                with obs.verbinde() as o:
                    o.pruefe(PROFIL["spiel"])
                    if o.stellung()[1] == NAME and not self.d["zurueck"]:
                        raise obs.ObsFehler("OBS steht auf der Szenensammlung „Training“. Bitte auf eure Szenen für die Heimspiele stellen.")
                self._vorab = "OBS ist bereit.", True
            except (obs.ObsFehler, OSError) as e:
                self._vorab = ("OBS ist noch zu, bitte öffnen.", True) if "läuft nicht" in str(e) else (str(e) if isinstance(e, obs.ObsFehler) else "OBS antwortet nicht.", False)
        return self._vorab

    def schritt(self):
        jetzt = time.time()
        if self.d["laeuft"] is None and self.d["zurueck"]:
            self._stelle_zurueck()
        an = self._ist_an()
        if not self.yt.bereit() or not an:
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
        soll, grund = self._soll(jetzt) if an else (False, "")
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
        if self.d["kapitel"] and jetzt >= self._kapitel_ab:
            self._kapitel_ab = jetzt + 600
            self._trage_kapitel_ein(jetzt)
        if not an:
            return
        if self.d["laeuft"]:
            self._sieh_nach(jetzt)
        elif soll:
            if jetzt >= self._erst_ab:
                self._starte(jetzt)
        elif self._art() == "spiel":
            mehr, gut = self._sieh_vorab(jetzt, self.lage()[2])
            self.text, self.gut = f"{grund} {mehr}".strip(), gut
        else:
            self.text, self.gut = grund, bool(self._antwort) and not self._app_fehler

    def _starte(self, jetzt):
        self.text, self.gut = "Der Stream wird gestartet ...", False
        art, spiel = self._art(), self.lage()[2]
        profil = PROFIL[art]
        self._erst_ab = jetzt + NOCHMAL[art]
        with obs.verbinde(True) as o:
            if art == "spiel" and o.sendet():   # jemand hat wie frueher von Hand gestartet
                self.d["aus_am"] = self._heute()
                self.sichere()
                self.text, self.gut = "In OBS läuft schon ein Stream, daran wird nichts geändert.", True
                return
            if o.sendet() or o.ruf("GetRecordStatus")["outputActive"]:
                raise obs.ObsFehler("OBS streamt oder nimmt schon auf, daran wird nichts geändert.")
            stellung = o.stellung()
            ziel = (profil, NAME if art == "training" else stellung[1])
            if art == "spiel" and stellung[1] == NAME:
                raise obs.ObsFehler("OBS steht auf der Szenensammlung „Training“. Bitte auf eure Szenen für die Heimspiele stellen.")
            if stellung != ziel:
                self.d["zurueck"] = self.d["zurueck"] or list(stellung)
                self.sichere()
                o.wechsle(*ziel)
            if art == "training":
                o.stumm()
            adresse, schluessel = self.yt.eingang()

            def merke(ident):
                self.d["laeuft"] = {"id": ident, "seit": int(time.time()), "von": None, "art": art}
                self.sichere()
            try:
                if art == "training":
                    ident = self.yt.lege_an(f"Training {time.strftime('%d.%m.%Y')}", merke)
                else:   # endet nicht von selbst, damit ein kurzer Ausfall des Internets das Video nicht teilt
                    ident = self.yt.lege_an(spiel["titel"], merke, "public", False)
                if o.stellung() != ziel:   # nie den Schluessel in einem anderen Profil aendern
                    raise obs.ObsFehler(f"OBS steht nicht mehr auf dem Profil „{profil}“.")
                o.ruf("SetStreamServiceSettings", streamServiceType="rtmp_custom", streamServiceSettings={"server": adresse, "key": schluessel, "use_auth": False})
                if art == "training":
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
        if art == "training":   # die Liste geht an die App und wird nach 14 Tagen geloescht
            self.d["videos"].append({"id": ident, "von": l[1]})
        self.sichere()
        self._gefragt = 0.0   # den Link gleich melden
        self._ton_ab = time.time() + 60
        self._gesucht = False
        self._melde_lauf()

    def _melde_lauf(self):
        v = self.d["laeuft"]
        self.text, self.gut = f"Der Stream läuft seit {time.strftime('%H:%M', time.localtime(v['von']))} Uhr, {'mit' if v.get('art') == 'spiel' else 'ohne'} Ton.", True

    def _profil(self):
        return PROFIL[self._art()]

    def _halte_an(self, o):
        """Nur den eigenen Stream: ein Stream aus einem anderen Profil gehoert jemand anderem."""
        if o.sendet() and o.stellung()[0] == self._profil():
            o.beende_puffer()   # Highlights, siehe highlights.py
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
                da = o.sendet() and o.stellung()[0] == self._profil()
                if da and self._art() == "training":
                    o.stumm()
                # Brach OBS nach laengerem Suchen ab, hat niemand den Stream von Hand beendet
                gesucht, self._gesucht = self._gesucht, da and o.sucht()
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
            if v["von"] and not war_weg and not gesucht:   # war OBS gerade weg, ist es neu gestartet worden: dann darf der Stream wieder beginnen
                self.d["aus_am"] = self._heute()
                self.sichere()
            return
        if jetzt >= self._yt_ab:   # war das Internet laenger weg, hat YouTube das Video beendet und OBS sendet ins Leere
            self._yt_ab = jetzt + 120
            l = self.yt.lage(v["id"])
            if not l or l[0] in ("complete", "revoked"):
                self._beende("YouTube hat den Stream beendet, gleich beginnt ein neuer.")
                return
        if self._gesucht:
            self.text, self.gut = "OBS hat gerade keine Verbindung zu YouTube und versucht es weiter.", False
        else:
            self._melde_lauf()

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
                if o.sendet() and o.stellung()[0] == self._profil():
                    raise obs.ObsFehler("OBS beendet den Stream nicht. Bitte in OBS auf „Stream beenden“ klicken.")
        except (ConnectionError, TimeoutError):
            pass
        except obs.ObsFehler as e:
            if "läuft nicht" not in str(e):
                self.yt.beende(v["id"])   # dann wenigstens bei YouTube
                raise
        self.yt.beende(v["id"], v.get("art") == "spiel" and bool(v["von"]))
        for x in self.d["videos"]:
            if x["id"] == v["id"]:
                x["bis"] = int(time.time())
        if not v["von"]:
            self.d["verworfen"].append(v["id"])
        elif t := kapitel.text(v.get("kapitel", []), v["von"], int(time.time())):
            self.d["kapitel"].append({"id": v["id"], "text": t, "seit": int(time.time())})
            self._kapitel_ab = 0.0
        self.d["laeuft"] = None
        self.sichere()
        self._gefragt = self._erst_ab = 0.0
        self.text, self.gut = grund, True
        self._stelle_zurueck()

    def _stelle_zurueck(self):
        """Profil und Szenensammlung wieder wie vorher. Klappt es nicht, wird es immer wieder versucht."""
        if not self.d["zurueck"]:
            return
        try:
            with obs.verbinde() as o:
                if o.sendet() or o.ruf("GetRecordStatus")["outputActive"]:
                    return
                if o.stellung()[0] == PROFIL["spiel"]:
                    o.beende_puffer()   # OBS wechselt das Profil sonst nicht
                if o.stellung()[0] in PROFIL.values() or o.stellung()[1] == NAME:   # sonst hat schon jemand umgestellt
                    o.wechsle(*self.d["zurueck"])
        except (obs.ObsFehler, OSError):
            return
        self.d["zurueck"] = None
        self.sichere()

    def _trage_kapitel_ein(self, jetzt):
        """Kapitel der beendeten Streams in die Beschreibung, siehe kapitel.py. Klappt es nicht, alle zehn Minuten wieder, drei Tage lang."""
        for k in list(self.d["kapitel"]):
            try:
                self.yt.beschreibe(k["id"], k["text"])
            except (YoutubeFehler, OSError) as e:
                if getattr(e, "abgemeldet", False):
                    raise
                print("Kapitel nicht eingetragen:", e, file=sys.stderr)
                if jetzt - k["seit"] < 3 * 86400:
                    continue
            self.d["kapitel"].remove(k)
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
                with self.obs_sperre:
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
