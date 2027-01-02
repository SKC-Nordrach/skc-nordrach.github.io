"""Gaeste starten ein Kegelspiel am eigenen Handy: holt die Auftraege aus der Datenbank der Vereins-App ab und meldet den Stand.

Starten kann nur, wer den Code am Fernseher sieht. Er wechselt nach jedem Start, der vorige gilt noch kurz, falls eine zweite
Gruppe gerade tippt. Die Namen der Gaeste loescht die Datenbank, sobald dieses Programm den Auftrag bestaetigt hat."""
import secrets
import threading
import time

SCHNELL, LANGSAM = 3.0, 15.0   # Abstand der Abfragen in Sekunden: wenn jemand die Handyseite offen hat, sonst
NOCH = 180.0                   # so lange gilt der vorige Code noch (Sekunden)
PAUSE = 1800.0                 # so lange Ruhe, wenn die App Kegelspiele noch nicht kennt (Sekunden)


def ohne_namen(k):
    """Was das Handy der Gruppe braucht. Die Namen kennt es selbst, sie bleiben am PC."""
    teams = [{x: t.get(x) for x in ("name", "bahn", "rest", "zahl", "wurf", "unklar", "dran", "neustart", "fertig")} |
             {"letzter": {x: t["letzter"][x] for x in ("k", "text")} if t.get("letzter") else None} for t in k["teams"]]
    # "kurz" (Name und Zahl je Spieler) bei Spielen jeder fuer sich: nur die Zahlen, in der Reihenfolge der Namen beim Start
    return {"teams": teams, "ende": k["ende"], "sieger": k["sieger"], "zuletzt": k.get("zuletzt"), "zahlen": [z["zahl"] for z in k.get("kurz") or []]}


class Gaeste(threading.Thread):
    def __init__(self, rpc, lage, starte, greife):
        """lage() liefert (Code des Geraets, Lage der Bahnen, {id: Stand}) oder None, wenn gerade nichts geht.

        starte(auftrag) beginnt ein Spiel, greife(griff) aendert eines. Beide werfen ValueError mit dem Grund."""
        super().__init__(daemon=True)
        self.rpc, self.lage, self.starte, self.greife = rpc, lage, starte, greife
        self.code, self._alt, self._alt_bis = self._wuerfle(), None, 0.0
        self._an, self._bis, self._meine, self._offen = False, 0, set(), {}   # _offen: abgelehnte und beendete, die noch zu melden sind

    @staticmethod
    def _wuerfle():
        return f"{secrets.randbelow(10000):04d}"

    def _neuer_code(self):
        self._alt, self._alt_bis = self.code, time.time() + NOCH
        while self.code == self._alt:
            self.code = self._wuerfle()

    def stand(self):
        """Fuer den Fernseher: der Code, solange Gaeste wirklich starten koennen."""
        return {"code": self.code if self._an else None}

    def schritt(self):
        """Eine Abfrage. Liefert, wie lange danach gewartet wird."""
        lage = self.lage()
        if not lage or not lage[0]:
            self._an = False
            return LANGSAM
        code, bahnen, staende = lage
        for ident in self._meine - set(staende):   # am PC beendet oder laengst verlassen
            self._offen[ident] = {"id": ident, "status": "ende"}
        self._meine &= set(staende)
        # nur eigene Spiele melden: die am PC gestarteten kennt die Datenbank nicht
        melden = [{"id": i, "status": "laeuft", "stand": staende[i]} for i in staende if not i.startswith("pc-") and i] + list(self._offen.values())
        self._meine |= {i for i in staende if i and not i.startswith("pc-")}
        codes = [self.code] + ([self._alt] if self._alt and time.time() < self._alt_bis else [])
        r = self.rpc("kegelspiel_pc", {"code": code, "codes": codes, "lage": bahnen, "spiele": melden, "bis": self._bis}) or {}
        self._an = True
        for m in melden:
            self._offen.pop(m["id"], None)
        weiter = False
        for a in r.get("auftraege", []):
            if a["id"] in staende:
                continue
            weiter = True   # gleich bestaetigen, dann sind die Namen in der Datenbank geloescht
            try:
                self.starte(a)
                self._meine.add(a["id"])
                self._neuer_code()
            except (ValueError, KeyError, TypeError) as e:
                self._offen[a["id"]] = {"id": a["id"], "status": "abgelehnt", "grund": str(e) if type(e) is ValueError else "Das hat nicht geklappt."}
        for g in r.get("griffe", []):
            if g["nr"] <= self._bis:
                continue
            self._bis, weiter = g["nr"], True
            try:
                self.greife(g)
            except (ValueError, KeyError, TypeError):   # etwa ein Streichen ohne Wurf: der Stand am Handy zeigt, dass sich nichts aendert
                pass
        return 0.3 if weiter else SCHNELL if r.get("schnell") else LANGSAM

    def run(self):
        while True:
            try:
                warte = self.schritt()
            except RuntimeError as e:   # die App kennt Kegelspiele noch nicht, sonst eine Stoerung oder ein ungueltiger Code des Geraets
                self._an, warte = False, PAUSE if "eingerichtet" in str(e) else 4 * LANGSAM
            except Exception:      # kein Netz: das Spiel am Fernseher laeuft weiter
                self._an, warte = False, LANGSAM
            time.sleep(warte)
