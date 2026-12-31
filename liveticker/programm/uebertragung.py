"""Schickt den Zwischenstand in die Vereins-App (nur wenn ein Code eingetragen und ein Heimspiel gewaehlt ist).

Der Code wird in der App erzeugt und erlaubt nur das Melden eines Zwischenstands. Adresse und oeffentlicher
Schluessel der Datenbank kommen aus der App selbst und stehen deshalb nicht hier.
"""
import http.client
import json
import os
import re
import threading
import time
import urllib.request
from datetime import datetime
from difflib import SequenceMatcher
from urllib.parse import urlsplit

APP = os.environ.get("LIVETICKER_APP", "https://skc-nordrach.github.io")
ABSTAND = 10   # Sekunden zwischen zwei Meldungen
ABSTAND_TRAINING = 20
ABSTAND_LIEDER = 60
NACHFRAGEN = 1800  # so lange nach dem Ende noch nach Namen aus der App fragen, wenn welche fehlen
LEBENSZEICHEN = 60  # auch ohne Aenderung, damit die App weiss, dass der Stand noch aktuell ist


def meldung(auswertung, durchgang, laeuft, ende=False, groesse=None):
    """Zwischenstand fuer die App oder None, solange noch nichts gespielt ist.

    ende: Das Spiel ist zu Ende, auch wenn ein Satz nicht zu lesen war."""
    heim, gast = auswertung["heim"], auswertung["gast"]
    paare = []
    for i, (h, g) in enumerate(zip(heim["zeilen"], gast["zeilen"])):
        begonnen = h["begonnen"] or g["begonnen"]
        z = "offen" if not begonnen else "fertig" if h["fertig"] == 4 or i // 2 < durchgang else "jetzt"
        paar = {"z": z, "h": {"n": "" if h.get("app") else h["name"], "k": h["k"], "w": h["w"], "sp": h["sp"]},
                "g": {"n": g["name"], "k": g["k"], "w": g["w"], "sp": g["sp"]}}
        for m, w in ((paar["h"], h), (paar["g"], g)):
            if w.get("kmh"):
                m["kmh"] = w["kmh"]   # Durchschnitt aller Wuerfe
        if z == "jetzt" and any(k is not None for k in h.get("wuerfe", ())):
            paar["h"]["wf"] = h["wuerfe"]   # einzelne Wuerfe des laufenden Satzes, nur eigene Spieler
            paar["h"]["wr"] = h.get("raus", [])   # davon die, die ein Bild geraeumt haben
        if z == "jetzt" and h.get("bahn"):
            paar["h"]["b"] = h["bahn"]
            paar["h"].update(h.get("live", {}))   # Volle, Restzeit und geschaetztes Ende
        paare.append(paar)
    if all(p["z"] == "offen" for p in paare):
        return None
    # 4er-Mannschaften: Zeilen ohne Namen und ohne Ergebnis gehoeren nicht zum Spiel
    benannt = [i for i, p in enumerate(paare) if p["h"]["n"] or p["g"]["n"]]
    if groesse == 6:   # sechs Spieler, auch wenn erst vier Namen dastehen: sonst gaelte das Spiel nach zwei Durchgaengen als beendet
        pass
    elif benannt:
        letzte = max(benannt + [i for i, p in enumerate(paare) if p["z"] != "offen"])
        paare = paare[:letzte + 1]
    elif groesse == 4:   # ohne Namen am PC: die Groesse kommt aus dem gewaehlten Spiel
        paare = paare[:max([4] + [i + 1 for i, p in enumerate(paare) if p["z"] != "offen"])]
    voll = [z["fertig"] == 4 for z in heim["zeilen"][:len(paare)]]
    punkte = None if heim["punkte"] is None else [heim["punkte"], gast["punkte"]]
    return {"v": 1, "holz": [heim["k"], gast["k"]], "punkte": punkte, "ende": not laeuft and (ende or all(voll)), "paare": paare}


def _teile(name):
    """'KSC Marlen X1' -> ('ksc marlen', 'X1'). X steht fuer Mixed."""
    w = name.split()
    nr = re.sub(r"[IL|]", "1", w[-1].upper()) if len(w) > 1 else ""
    return (" ".join(w[:-1]).lower(), nr) if re.fullmatch(r"[XM]?\d", nr) else (" ".join(w).lower(), "")


def _verein(a, b):
    return len(a) > 2 and SequenceMatcher(None, a, b).ratio() >= .8


def gleicher_gegner(a, b):
    (wa, na), (wb, nb) = _teile(a), _teile(b)
    return _verein(wa, wb) and (na == nb or not na or not nb)


def passendes_spiel(spiele, heim, gast, ausser=None, heute=None):
    """Id des heutigen Heimspiels gegen diesen Gegner oder None, wenn es keins oder mehrere gibt."""
    heute = heute or datetime.now().date()
    wer, nr = _teile(gast)
    eigene = _teile(heim)[1]
    treffer = []
    for s in spiele:
        if s["id"] == ausser or datetime.fromisoformat(s["anpfiff"]).astimezone().date() != heute:
            continue
        g_wer, g_nr = _teile(s["gegner"])
        if not _verein(wer, g_wer):
            continue
        # Gegen denselben Verein koennen am selben Tag zwei Mannschaften spielen, dann entscheidet die Nummer
        if not nr or nr == g_nr or eigene and eigene == {1: "1", 2: "X1", 3: "X2"}.get(s["mannschaft"]):
            treffer.append(s["id"])
    return treffer[0] if len(treffer) == 1 else None


class Uebertragung(threading.Thread):
    def __init__(self, hole, nachtrag=(), merke=lambda liste: None, durchgang=lambda ausser: None, gemeldet=lambda paket: None,
                 namen=lambda spiel, namen: None, training=lambda: None, trainingsnamen=lambda ident, namen: None,
                 lieder=lambda spiel, liste: None, bestwerte=lambda werte: None,
                 gaeste=lambda spiel, werte: None, verband=None, haenger=None):
        """hole() liefert (code, spiel_id, meldung oder None, bild_frisch).

        nachtrag: Endstaende beendeter Spiele [zeit, spiel_id, meldung], die noch in die App muessen;
        merke(liste) hebt sie auf, damit sie auch einen Neustart ueberstehen.
        durchgang(ausser) liefert den naechsten noch nicht gemeldeten Durchgang der Wurfauswertung, gemeldet(paket) hakt ihn ab.
        namen(spiel, {"0": "Nachname, Vorname"}) bekommt nach jeder Meldung die in der App zugeordneten Namen.
        training() liefert {"id", "bahnen"} des laufenden Trainings oder None, trainingsnamen(id, namen) die Namen dazu.
        lieder(spiel, [{"n", "p", "t"}]) bekommt die in der App gewaehlten Lieder fuer die Probewuerfe.
        bestwerte(werte) bekommt die Bestwerte aus Ligaspielen, so oft wie die Liste der Heimspiele geholt wird.
        gaeste(spiel, {"stand", "spieler"}) bekommt die Bestleistungen der Gaeste aus den Schnittlisten des Verbands.
        verband: haelt Passnummern, Altersklassen und Spielplan, siehe verband.py.
        haenger: paket() und gemeldet(paket) der von Hand geloesten Kegel je Tag, siehe haenger.py."""
        super().__init__(daemon=True)
        self.hole, self.neu = hole, threading.Event()
        self.nachtrag, self.merke, self._sperre = list(nachtrag), merke, threading.Lock()
        self.spiele, self.text, self.gut = [], "", False
        self.geholt = False   # True: self.spiele ist die Liste aus der App, auch wenn sie leer ist
        self.frisch = False   # True: die Liste der Heimspiele beim naechsten Schritt neu holen
        self._zugang = self._liste_fuer = self._leitung = None
        self.durchgang, self.gemeldet, self._durchgang_ab = durchgang, gemeldet, 0.0
        self.namen, self._neu_seit = namen, 0.0
        self.training, self.trainingsnamen, self.bestwerte = training, trainingsnamen, bestwerte
        self.lieder, self._lieder_ab, self._lieder_fuer = lieder, 0.0, None
        self.gaeste, self._gaeste_ab, self._gaeste_fuer = gaeste, 0.0, None
        self.verband, self.haenger, self._haenger_ab = verband, haenger, 0.0
        self._tr_gesendet, self._tr_wann, self._tr_ab = None, 0.0, 0.0
        self._einzeln = threading.Lock()
        self._abgelehnt = {}   # Durchgaenge, die die App nicht angenommen hat, mit der Zeit fuer den naechsten Versuch
        self._gesendet, self._wann, self._versuch, self._liste_wann = None, 0.0, 0.0, 0.0

    def aufstellung(self, code, spiel):
        """Die in der App eingetragene Aufstellung: sechs Namen und der Ersatz."""
        try:
            r = self._rpc("liveticker_aufstellung", {"code": code, "spiel": spiel}) or {}
        except RuntimeError:
            raise
        except Exception:
            raise ValueError("Gerade keine Verbindung ins Internet.") from None
        n = [str(r.get(str(i)) or "").strip()[:40] for i in range(1, 8)]
        return {"spieler": n[:6], "ersatz": n[6]}

    def _rpc(self, name, werte):
        with self._einzeln:   # die Bedienseite fragt neben der laufenden Uebertragung
            return self._rufe(name, werte)

    def _rufe(self, name, werte):
        if not self._zugang:
            with urllib.request.urlopen(f"{APP}/js/config.js", timeout=10) as r:
                t = r.read(100_000).decode("utf-8")
            self._zugang = [re.search(rf"\b{n}\s*=\s*'([^']+)'", t).group(1) for n in ("SUPABASE_URL", "SUPABASE_ANON_KEY")]
        url, key = self._zugang
        code, roh = self._sende(url, f"/rest/v1/rpc/{name}", json.dumps(werte, ensure_ascii=False, separators=(",", ":")).encode(), {
            "Content-Type": "application/json", "apikey": key, "Authorization": f"Bearer {key}"})
        if code < 300:
            return json.loads(roh or b"null")
        self._zugang = None   # falls sich Adresse oder Schluessel geaendert haben
        try:
            m = json.loads(roh).get("message", "")
        except (ValueError, AttributeError):
            m = ""
        if code == 404:
            m = "Der Liveticker ist in der App noch nicht eingerichtet."
        raise RuntimeError(m or f"Die App antwortet mit Fehler {code}.")

    def _sende(self, url, pfad, daten, kopf):
        """Eine Verbindung fuer alle Meldungen: Der Aufbau kostet mehr Daten als die Meldung selbst."""
        z = urlsplit(url)
        for _ in range(2):
            alt = self._leitung
            if not alt:
                art = http.client.HTTPSConnection if z.scheme == "https" else http.client.HTTPConnection
                self._leitung = art(z.netloc, timeout=10)
            try:
                self._leitung.request("POST", pfad, daten, kopf)
                r = self._leitung.getresponse()
                return r.status, r.read()
            except Exception as e:
                self._leitung.close()
                self._leitung = None
                # die Gegenseite hat die ruhende Verbindung geschlossen: einmal neu aufbauen
                if not alt or not isinstance(e, (ConnectionError, http.client.BadStatusLine)):
                    raise

    def reiche_nach(self, spiel, stand):
        """Endstand eines Spiels, von dem gerade weggeschaltet wird."""
        if spiel and stand and json.dumps([spiel, stand]) != self._gesendet:
            with self._sperre:
                self.nachtrag.append([time.time(), spiel, stand])
                self.merke(self.nachtrag)
            self.neu.set()

    def _nachreichen(self, code):
        while self.nachtrag:
            zeit, spiel, stand = self.nachtrag[0]
            if time.time() - zeit < 12 * 3600:  # danach nimmt die App nichts mehr an
                try:
                    self._rpc("liveticker_melden", {"code": code, "spiel": spiel, "neu": stand})
                except RuntimeError as e:
                    if "Übertragen geht nur" not in str(e):  # sonst spaeter noch einmal
                        raise
            with self._sperre:
                self.nachtrag.pop(0)
                self.merke(self.nachtrag)

    def _melde_durchgang(self, code):
        """Ein Durchgang je Runde. Klappt es nicht, stoert das den Liveticker nicht."""
        jetzt = time.time()
        if jetzt < self._durchgang_ab:
            return
        self._abgelehnt = {q: t for q, t in self._abgelehnt.items() if t > jetzt}
        if not (paket := self.durchgang(self._abgelehnt)):
            return
        try:
            if "protokoll" in paket:   # das ganze Spiel fuer Spielbericht und Wurfliste
                self._rpc("spiel_protokoll_melden", {"code": code, "spiel": paket["spiel"], "neu": paket["protokoll"]})
            else:
                self._rpc("wurf_melden", {"code": code, "neu": paket})
        except RuntimeError as e:  # abgelehnt: die uebrigen Durchgaenge sollen trotzdem ankommen
            if "zu alt" not in str(e):
                self._abgelehnt[paket["quelle"]] = jetzt + 1800
                self._durchgang_ab = jetzt + 10
                return
        except Exception:  # kein Netz: der Liveticker geht vor
            self._durchgang_ab = jetzt + 300
            return
        self.gemeldet(paket)

    def _melde_haenger(self, code):
        """Klappt es nicht, stoert das nichts anderes, der Tag bleibt vorgemerkt."""
        jetzt = time.time()
        if not self.haenger or jetzt < self._haenger_ab or not (paket := self.haenger.paket()):
            return
        self._haenger_ab = jetzt + 1800   # kein Netz, oder die App kennt die Haenger noch nicht
        try:
            self._rpc("haenger_melden", {"code": code, "neu": paket})
        except Exception:
            return
        self._haenger_ab = jetzt + 10
        self.haenger.gemeldet(paket)

    def _hole_bestwerte(self, code):
        """Klappt es nicht, gelten die zuletzt geholten."""
        try:
            werte = self._rpc("liveticker_bestwerte", {"code": code})
        except Exception:
            return
        if isinstance(werte, dict):
            self.bestwerte(werte)

    def _hole_verband(self, code):
        """Passnummern, Altersklassen und Spielplan, nur wenn es etwas Neues gibt. Klappt es nicht, gilt, was da ist."""
        if not self.verband:
            return
        try:
            daten = self._rpc("liveticker_verband", {"code": code, "bekannt": self.verband.bekannt()})
            if isinstance(daten, dict):
                self.verband.uebernimm(daten)
        except Exception:
            return

    def _hole_gaeste(self, code, spiel):
        """Klappt es nicht, gelten die zuletzt geholten."""
        jetzt = time.time()
        if spiel == self._gaeste_fuer and jetzt < self._gaeste_ab:
            return
        self._gaeste_fuer, self._gaeste_ab = spiel, jetzt + 300
        try:
            werte = self._rpc("liveticker_gaeste", {"code": code, "spiel": spiel})
        except Exception:   # kein Netz, oder die App kennt die Bestleistungen noch nicht
            return
        self._gaeste_ab = jetzt + 3600
        if isinstance(werte, dict):
            self.gaeste(spiel, werte)

    def _melde_training(self, code):
        """Wer gerade trainiert. Klappt es nicht, stoert das nichts anderes."""
        jetzt, stand = time.time(), self.training()
        if not stand or jetzt < self._tr_ab:
            return
        paket = json.dumps(stand)
        # Spielt niemand mehr, reicht eine letzte Meldung
        if not stand["bahnen"] and self._tr_gesendet in (None, paket) or paket == self._tr_gesendet and jetzt - self._tr_wann < LEBENSZEICHEN:
            return
        self._tr_ab = jetzt + 300
        try:
            namen = self._rpc("training_live_melden", {"code": code, "neu": stand})
        except RuntimeError:   # die App nimmt es gerade nicht an
            return
        except Exception:
            self._tr_ab = jetzt + 60
            return
        self._tr_ab, self._tr_gesendet, self._tr_wann = jetzt + ABSTAND_TRAINING, paket, jetzt
        if isinstance(namen, dict):
            self.trainingsnamen(stand["id"], namen)

    def _hole_lieder(self, code, spiel):
        """Schon vor dem ersten Wurf und bis zum Ende, denn waehrend des Spiels kann noch jemand waehlen. Klappt es nicht, stoert das nichts."""
        jetzt = time.time()
        if spiel == self._lieder_fuer and jetzt < self._lieder_ab:
            return
        self._lieder_fuer, self._lieder_ab = spiel, jetzt + 300
        try:
            liste = self._rpc("liveticker_lieder", {"code": code, "spiel": spiel})
        except Exception:   # kein Netz, oder die App kennt die Lieder noch nicht: die bisherigen bleiben stehen
            return
        self._lieder_ab = jetzt + ABSTAND_LIEDER
        self.lieder(spiel, liste if isinstance(liste, list) else [])

    def _schritt(self):
        code, spiel, stand, frisch = self.hole()
        jetzt = time.time()
        if not code:
            self.spiele, self.text, self.gut, self._liste_fuer = [], "Nicht verbunden.", False, None
            self.geholt = False
            return
        if self.nachtrag:
            self._nachreichen(code)
        # rund um ein Heimspiel jede halbe Stunde nachsehen, sonst reicht viermal am Tag
        nah = any(abs(datetime.fromisoformat(s["anpfiff"]).timestamp() - jetzt) < 86400 for s in self.spiele)
        if code != self._liste_fuer or self.frisch or jetzt - self._liste_wann > (1800 if nah else 21600):
            self.frisch = False
            self._liste_wann = jetzt - (1770 if nah else 21570)   # nach einem Fehler in 30 Sekunden noch einmal
            liste = self._rpc("liveticker_spiele", {"code": code})
            self.spiele = [s for s in liste if isinstance(s, dict) and s.get("anpfiff")] if isinstance(liste, list) else []
            self.geholt = True
            self._liste_fuer, self._liste_wann = code, jetzt
            self.text, self.gut = "Verbunden.", True
            self._hole_bestwerte(code)
            self._hole_verband(code)
        self._melde_durchgang(code)
        self._melde_training(code)
        self._melde_haenger(code)
        if not spiel:
            self.text = "Verbunden. Bitte noch das Spiel auswählen, vorher wird nichts übertragen."
            return
        if not any(s["id"] == spiel and jetzt - datetime.fromisoformat(s["anpfiff"]).timestamp() < 12 * 3600 for s in self.spiele):
            self.text, self.gut = "Verbunden. Das gewählte Spiel ist vorbei, es wird nichts mehr übertragen.", True
            return
        if not stand or not stand["ende"]:
            self._hole_lieder(code, spiel)
            self._hole_gaeste(code, spiel)
        if stand is None:
            self.text = "Verbunden. Die Übertragung beginnt mit dem ersten Wurf."
            return
        paket = json.dumps([spiel, stand])
        if paket != self._gesendet:
            self._neu_seit = jetzt
        namenlos = any(p["z"] != "offen" and not p["h"]["n"] for p in stand["paare"])
        zu_ende = stand["ende"] and not (namenlos and jetzt - self._neu_seit < NACHFRAGEN)
        if paket == self._gesendet and (zu_ende or not frisch or jetzt - self._wann < LEBENSZEICHEN):
            return
        if jetzt - self._versuch < ABSTAND:
            return
        self._versuch = jetzt
        namen = self._rpc("liveticker_melden", {"code": code, "spiel": spiel, "neu": stand})
        self._gesendet, self._wann = paket, jetzt
        if isinstance(namen, dict):
            self.namen(spiel, namen)
        self.text, self.gut = f"Zuletzt übertragen um {time.strftime('%H:%M:%S')} Uhr.", True

    def run(self):
        while True:
            try:
                self._schritt()
            except RuntimeError as e:
                self.text, self.gut = str(e), False
            except Exception:  # kein Netz, Zeitueberschreitung: der Ticker selbst laeuft weiter
                self.text, self.gut = "Gerade keine Verbindung ins Internet, neuer Versuch läuft.", False
            self.neu.wait(2)
            self.neu.clear()
