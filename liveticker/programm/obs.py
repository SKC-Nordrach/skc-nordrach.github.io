"""Spricht mit OBS auf diesem PC ueber den eingebauten WebSocket-Server (Protokoll 5, OBS ab Fassung 28). Nur Standardbibliothek."""
import base64
import hashlib
import json
import os
import socket
import struct
import subprocess
import time
from pathlib import Path

KONFIG = Path(os.environ.get("LIVETICKER_OBS_KONFIG") or
              Path(os.environ.get("APPDATA", "")) / "obs-studio/plugin_config/obs-websocket/config.json")


class ObsFehler(Exception):
    pass


def _konfig():
    try:
        k = json.loads(KONFIG.read_text("utf-8-sig"))
    except (OSError, ValueError):
        k = {}
    if not k.get("server_enabled"):
        raise ObsFehler("In OBS unter „Werkzeuge“, „WebSocket-Servereinstellungen“ den Server einschalten.")
    return int(k.get("server_port") or 4455), str(k.get("server_password") or "")


def programm():
    """Pfad zu obs64.exe oder None."""
    orte = [Path(os.environ.get(v, "")) / "obs-studio" for v in ("ProgramFiles", "ProgramW6432") if os.environ.get(v)]
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\OBS Studio") as k:
            orte.insert(0, Path(winreg.QueryValue(k, None)))
    except (ImportError, OSError):
        pass
    return next((p for o in orte if (p := o / "bin/64bit/obs64.exe").is_file()), None)


class Obs:
    """Eine Verbindung, zu benutzen mit „with“."""

    def __init__(self):
        port, wort = _konfig()
        self._s = socket.create_connection(("127.0.0.1", port), timeout=5)
        self._s.settimeout(30)   # der Wechsel der Szenensammlung dauert
        self._rest, self._nr = b"", 0
        try:
            self._anmelden(port, wort)
        except Exception:
            self._s.close()
            raise

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self._s.close()

    def _anmelden(self, port, wort):
        schluessel = base64.b64encode(os.urandom(16)).decode()
        self._s.sendall((f"GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                         f"Sec-WebSocket-Key: {schluessel}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n").encode())
        while b"\r\n\r\n" not in self._rest:
            self._mehr()
        kopf, self._rest = self._rest.split(b"\r\n\r\n", 1)
        if b" 101 " not in kopf.split(b"\r\n")[0] + b" ":
            raise ObsFehler("OBS antwortet nicht wie erwartet.")
        d = self._nimm(0)
        ich = {"rpcVersion": 1, "eventSubscriptions": 0}
        if a := d.get("authentication"):
            h = lambda t: base64.b64encode(hashlib.sha256(t.encode()).digest()).decode()
            ich["authentication"] = h(h(wort + a["salt"]) + a["challenge"])
        self._sende({"op": 1, "d": ich})
        try:
            self._nimm(2)
        except ConnectionError:
            raise ObsFehler("OBS nimmt das Passwort nicht an. Bitte OBS einmal neu starten.") from None

    def _mehr(self):
        b = self._s.recv(65536)
        if not b:
            raise ConnectionError("OBS hat die Verbindung beendet.")
        self._rest += b

    def _lies(self, n):
        while len(self._rest) < n:
            self._mehr()
        b, self._rest = self._rest[:n], self._rest[n:]
        return b

    def _rahmen(self, art, inhalt):
        n, maske = len(inhalt), os.urandom(4)
        kopf = bytes([128 | art]) + (bytes([128 | n]) if n < 126 else bytes([254]) + struct.pack(">H", n) if n < 65536 else bytes([255]) + struct.pack(">Q", n))
        self._s.sendall(kopf + maske + bytes(b ^ maske[i % 4] for i, b in enumerate(inhalt)))

    def _sende(self, wert):
        self._rahmen(1, json.dumps(wert).encode())

    def _empfange(self):
        ganz = b""
        while True:
            a, b = self._lies(2)
            n = b & 127
            if n > 125:
                n = struct.unpack(">H", self._lies(2))[0] if n == 126 else struct.unpack(">Q", self._lies(8))[0]
            teil, art = self._lies(n), a & 15
            if art == 8:
                raise ConnectionError("OBS hat die Verbindung beendet.")
            if art == 9:
                self._rahmen(10, teil)
            elif art < 3:
                ganz += teil
                if a & 128:
                    return json.loads(ganz)

    def _nimm(self, op):
        while True:
            m = self._empfange()
            if m["op"] == op:
                return m["d"]

    def ruf(self, was, **werte):
        """Eine Anfrage; Fehler von OBS als ObsFehler mit code."""
        self._nr += 1
        self._sende({"op": 6, "d": {"requestType": was, "requestId": str(self._nr), "requestData": werte}})
        while (d := self._nimm(7))["requestId"] != str(self._nr):
            pass
        if not d["requestStatus"]["result"]:
            e = ObsFehler(f"OBS meldet bei {was}: {d['requestStatus'].get('comment') or d['requestStatus']['code']}")
            e.code = d["requestStatus"]["code"]
            raise e
        return d.get("responseData") or {}

    def sendet(self):
        return bool(self.ruf("GetStreamStatus")["outputActive"])

    def sucht(self):
        """OBS hat die Verbindung zu YouTube verloren und versucht es weiter."""
        return bool(self.ruf("GetStreamStatus").get("outputReconnecting"))

    def pruefe(self, profil):
        if profil not in self._geduldig("GetProfileList")["profiles"]:
            raise ObsFehler(f"In OBS fehlt das Profil „{profil}“.")

    def wechsle(self, profil, sammlung):
        """Stellt Profil und Szenensammlung ein. Geht nur, solange OBS weder streamt noch aufnimmt."""
        for liste, feld, alle, wert, setze, name in (
                ("GetProfileList", "currentProfileName", "profiles", profil, "SetCurrentProfile", "profileName"),
                ("GetSceneCollectionList", "currentSceneCollectionName", "sceneCollections", sammlung, "SetCurrentSceneCollection", "sceneCollectionName")):
            da = self.ruf(liste)
            if wert not in da[alle]:
                raise ObsFehler(f"In OBS fehlt {'das Profil' if name == 'profileName' else 'die Szenensammlung'} „{wert}“.")
            if da[feld] != wert:
                self._geduldig(setze, **{name: wert})
        for _ in range(20):
            if self.stellung() == (profil, sammlung):
                return
            time.sleep(.5)
        raise ObsFehler("OBS hat das Profil nicht gewechselt.")

    def _geduldig(self, was, **werte):
        """Beim Wechsel der Szenensammlung ist OBS kurz nicht bereit (207)."""
        for _ in range(20):
            try:
                return self.ruf(was, **werte)
            except ObsFehler as e:
                if getattr(e, "code", 0) != 207:
                    raise
            time.sleep(.5)
        raise ObsFehler("OBS ist noch beschäftigt.")

    def stellung(self):
        return self._geduldig("GetProfileList")["currentProfileName"], self._geduldig("GetSceneCollectionList")["currentSceneCollectionName"]

    # --- Wiedergabepuffer: OBS haelt die letzten Sekunden im Speicher, siehe highlights.py ---
    def puffert(self):
        try:
            return bool(self.ruf("GetReplayBufferStatus")["outputActive"])
        except ObsFehler:   # im Profil nicht eingeschaltet
            return False

    def starte_puffer(self):
        try:
            self.ruf("StartReplayBuffer")
        except ObsFehler:
            raise ObsFehler("In OBS im Profil „Spieltag“ unter „Einstellungen“, „Ausgabe“ den Wiedergabepuffer einschalten, 30 Sekunden.") from None
        for _ in range(20):
            if self.puffert():
                return
            time.sleep(.5)
        raise ObsFehler("Der Wiedergabepuffer in OBS startet nicht.")

    def beende_puffer(self):
        """Muss vor dem Wechsel des Profils aus sein."""
        if self.puffert():
            self.ruf("StopReplayBuffer")
            for _ in range(20):
                if not self.puffert():
                    return
                time.sleep(.5)

    def _letzter_puffer(self):
        try:
            return self.ruf("GetLastReplayBufferReplay").get("savedReplayPath") or ""
        except ObsFehler:   # noch nichts gespeichert
            return ""

    def speichere_puffer(self):
        """Pfad der neuen Datei, sobald OBS sie fertig geschrieben hat."""
        if not self.puffert():
            raise ObsFehler("Der Wiedergabepuffer in OBS läuft nicht, das Highlight fehlt.")
        vorher, gross = self._letzter_puffer(), -1
        self.ruf("SaveReplayBuffer")
        for _ in range(40):
            time.sleep(.5)
            neu = self._letzter_puffer()
            if neu and neu != vorher and (p := Path(neu)).is_file():
                if p.stat().st_size == gross > 0:
                    return p
                gross = p.stat().st_size
        raise ObsFehler("OBS hat den Wiedergabepuffer nicht gespeichert.")

    def stumm(self):
        """Schaltet jede Tonquelle stumm und prueft es nach. Liefert, wie viele noch zu hoeren waren."""
        laut = 0
        for q in self._geduldig("GetInputList")["inputs"]:
            try:
                if self.ruf("GetInputMute", inputName=q["inputName"])["inputMuted"]:
                    continue
            except ObsFehler as e:
                if getattr(e, "code", 0) in (600, 604):   # hat keinen Ton oder ist gerade verschwunden
                    continue
                raise
            laut += 1
            self.ruf("SetInputMute", inputName=q["inputName"], inputMuted=True)
            if not self.ruf("GetInputMute", inputName=q["inputName"])["inputMuted"]:
                raise ObsFehler("Der Ton lässt sich in OBS nicht abschalten.")
        return laut


def verbinde(starten=False):
    """Verbindung zu OBS. Laeuft es nicht, wird es auf Wunsch gestartet."""
    try:
        return Obs()
    except (ConnectionRefusedError, TimeoutError, ConnectionError):
        pass
    if not starten or not (p := programm()):
        raise ObsFehler("OBS läuft nicht." if not starten else "OBS wurde auf diesem PC nicht gefunden.")
    if not starte(p):
        raise ObsFehler("OBS läuft, antwortet aber nicht. Bitte in OBS die WebSocket-Servereinstellungen prüfen.")
    for _ in range(40):
        time.sleep(1)
        try:
            return Obs()
        except (ConnectionRefusedError, TimeoutError, ConnectionError):
            pass
    raise ObsFehler("OBS antwortet nicht. Vielleicht wartet dort ein Fenster auf eine Antwort.")


def starte(p):
    """False, wenn OBS schon laeuft: ein zweites OBS fragt nur nach und blockiert."""
    if os.name == "nt":
        liste = subprocess.run(["tasklist", "/FI", "IMAGENAME eq obs64.exe", "/NH"], capture_output=True, creationflags=0x08000000).stdout
        if b"obs64.exe" in liste:
            return False
    subprocess.Popen([str(p), "--minimize-to-tray", "--disable-missing-files-check"], cwd=p.parent)
    return True
