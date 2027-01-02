"""Livestreams im YouTube-Kanal des Vereins anlegen, beenden, verbergen und loeschen (YouTube Data API v3).

Der Zugang gehoert zum Google-Projekt des Vereins und bleibt auf diesem PC."""
import base64
import hashlib
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from urllib.parse import urlencode

HOCH = os.environ.get("LIVETICKER_YT_HOCH", "https://www.googleapis.com/upload/youtube/v3")
API = os.environ.get("LIVETICKER_YT_API", "https://www.googleapis.com/youtube/v3")
TOKEN = os.environ.get("LIVETICKER_YT_TOKEN", "https://oauth2.googleapis.com/token")
ANMELDEN = "https://accounts.google.com/o/oauth2/v2/auth"
RECHT = "https://www.googleapis.com/auth/youtube"
ID = re.compile(r"[A-Za-z0-9_-]{11}")

GRUENDE = {
    "liveStreamingNotEnabled": "Livestreams sind im YouTube-Kanal nicht freigeschaltet.",
    "insufficientLivePermissions": "Dieser Kanal darf gerade keine Livestreams starten.",
    "quotaExceeded": "Die Tagesgrenze bei Google ist erreicht, morgen geht es wieder.",
    "userRequestsExceedRateLimit": "YouTube nimmt gerade keine neuen Streams an.",
    "accessNotConfigured": "Im Google-Projekt ist die „YouTube Data API v3“ noch nicht eingeschaltet.",
}


class YoutubeFehler(Exception):
    def __init__(self, text, code=0, abgemeldet=False):
        super().__init__(text)
        self.code, self.abgemeldet = code, abgemeldet


def _hole(anfrage, warte=20):
    try:
        with urllib.request.urlopen(anfrage, timeout=warte) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            d = json.loads(e.read())
        except ValueError:
            d = {}
        f = d.get("error")
        if f in ("invalid_grant", "invalid_client", "unauthorized_client"):
            raise YoutubeFehler("Die Anmeldung bei YouTube gilt nicht mehr. Bitte neu verbinden.", e.code, True) from None
        f = f if isinstance(f, dict) else {}
        grund = next((x.get("reason", "") for x in f.get("errors", [])), "")
        raise YoutubeFehler(GRUENDE.get(grund) or f"YouTube meldet Fehler {e.code}{f' ({grund})' if grund else ''}.", e.code) from None


def zeit(text):
    return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()) if text else None


class Youtube:
    def __init__(self, zugang, rueck):
        """zugang: dict mit kennung, geheim, dauer (Refresh-Token), kanal, eingang; rueck: Adresse, zu der Google zurueckkehrt."""
        self.z, self.rueck = zugang, rueck
        self._kurz, self._bis, self._offen = "", 0.0, None

    def bereit(self):
        return bool(self.z.get("dauer"))

    # --- Anmeldung im Browser dieses PCs ---
    def adresse(self):
        pruef = secrets.token_urlsafe(64)
        self._offen = (secrets.token_urlsafe(24), pruef, time.time())
        h = base64.urlsafe_b64encode(hashlib.sha256(pruef.encode()).digest()).rstrip(b"=").decode()
        return ANMELDEN + "?" + urlencode({"client_id": self.z["kennung"], "redirect_uri": self.rueck, "response_type": "code", "scope": RECHT,
                                           "access_type": "offline", "prompt": "consent", "state": self._offen[0],
                                           "code_challenge": h, "code_challenge_method": "S256"})

    def antwort(self, status, code):
        offen, self._offen = self._offen, None
        if not offen or not code or not secrets.compare_digest(offen[0], status or "") or time.time() - offen[2] > 900:
            raise YoutubeFehler("Die Anmeldung ist abgelaufen. Bitte noch einmal auf „Mit YouTube verbinden“ klicken.")
        d = self._token(grant_type="authorization_code", code=code, redirect_uri=self.rueck, code_verifier=offen[1])
        if RECHT not in d.get("scope", RECHT).split() or not d.get("refresh_token"):
            raise YoutubeFehler("Google hat den Zugriff auf YouTube nicht freigegeben. Bitte beim Anmelden alles bestätigen.")
        self.z["dauer"] = d["refresh_token"]
        self.z.pop("eingang", None)   # gehoert vielleicht zu einem anderen Kanal
        k = self.ruf("GET", "channels", part="snippet", mine="true").get("items")
        if not k:
            self.z.pop("dauer")
            raise YoutubeFehler("Zu diesem Google-Konto gehört kein YouTube-Kanal.")
        self.z["kanal"] = k[0]["snippet"]["title"][:80]

    def _token(self, **werte):
        d = _hole(urllib.request.Request(TOKEN, urlencode({"client_id": self.z["kennung"], "client_secret": self.z["geheim"], **werte}).encode()))
        self._kurz, self._bis = d["access_token"], time.time() + int(d.get("expires_in", 3600)) - 120
        return d

    def ruf(self, art, was, inhalt=None, **p):
        if time.time() > self._bis:
            self._token(grant_type="refresh_token", refresh_token=self.z["dauer"])
        return _hole(urllib.request.Request(f"{API}/{was}?{urlencode(p)}", None if inhalt is None else json.dumps(inhalt).encode(), method=art, headers={
            "Authorization": f"Bearer {self._kurz}", "Content-Type": "application/json", **({"Content-Length": "0"} if inhalt is None and art == "POST" else {})}))

    # --- Livestreams ---
    def eingang(self):
        """Ein eigener Streamschluessel nur fuers Training, immer derselbe. Liefert (Adresse, Schluessel)."""
        e = self.z.get("eingang")
        if not e or not self.ruf("GET", "liveStreams", part="id", id=e["id"]).get("items"):
            d = self.ruf("POST", "liveStreams", {"snippet": {"title": "Training (Liveticker-Programm)"}, "contentDetails": {"isReusable": True},
                                                "cdn": {"ingestionType": "rtmp", "resolution": "variable", "frameRate": "variable"}}, part="snippet,cdn,contentDetails")
            i = d["cdn"]["ingestionInfo"]
            e = self.z["eingang"] = {"id": d["id"], "adresse": i.get("rtmpsIngestionAddress") or i["ingestionAddress"], "schluessel": i["streamName"]}
        return e["adresse"], e["schluessel"]

    def lege_an(self, titel, merke, sicht="unlisted", von_selbst_aus=True):
        """Neues Video, nicht gelistet oder oeffentlich. merke(id) wird sofort gerufen, damit es auch nach einem Absturz aufgeraeumt wird."""
        d = self.ruf("POST", "liveBroadcasts", {
            "snippet": {"title": titel, "scheduledStartTime": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
            "status": {"privacyStatus": sicht, "selfDeclaredMadeForKids": False},
            "contentDetails": {"enableAutoStart": True, "enableAutoStop": von_selbst_aus, "enableDvr": True, "recordFromStart": True, "enableEmbed": False,
                               "monitorStream": {"enableMonitorStream": False}}}, part="snippet,status,contentDetails")
        merke(d["id"])
        if not ID.fullmatch(d["id"]) or d["status"]["privacyStatus"] != sicht:
            raise YoutubeFehler(f"YouTube hat das Video nicht als „{'nicht gelistet' if sicht == 'unlisted' else 'öffentlich'}“ angelegt. Es wurde nichts gesendet.")
        self.ruf("POST", "liveBroadcasts/bind", id=d["id"], part="id", streamId=self.z["eingang"]["id"])
        return d["id"]

    def lage(self, ident):
        """(Zustand, Beginn, Ende, Sichtbarkeit) oder None, wenn es das Video nicht mehr gibt."""
        d = self.ruf("GET", "liveBroadcasts", part="snippet,status", id=ident).get("items")
        return d and (d[0]["status"]["lifeCycleStatus"], zeit(d[0]["snippet"].get("actualStartTime")), zeit(d[0]["snippet"].get("actualEndTime")), d[0]["status"]["privacyStatus"]) or None

    def beende(self, ident, sicher=False):
        """sicher: YouTube beendet dieses Video nicht von selbst, also meldet ein Fehler sich hier und es wird noch einmal versucht."""
        try:
            self.ruf("POST", "liveBroadcasts/transition", id=ident, part="id", broadcastStatus="complete")
        except YoutubeFehler as e:
            if e.abgemeldet or sicher and (l := self.lage(ident)) and l[0] not in ("complete", "revoked"):
                raise
            # sonst beendet YouTube es selbst eine Minute nach dem letzten Bild

    def beschreibe(self, ident, text):
        """Haengt den Text an die Beschreibung an. Stehen dort schon Kapitel, bleibt alles, wie es ist."""
        v = self.ruf("GET", "videos", part="snippet", id=ident).get("items")
        if not v:
            return   # inzwischen geloescht
        s = v[0]["snippet"]
        alt = s.get("description", "").rstrip()
        if re.search(r"^\s*(0?0:)?0?0:00\b", alt, re.M):
            return
        # Was hier fehlt, wuerde YouTube leeren
        neu = {k: s[k] for k in ("title", "categoryId", "tags", "defaultLanguage", "defaultAudioLanguage") if k in s}
        self.ruf("PUT", "videos", {"id": ident, "snippet": {**neu, "description": f"{alt}\n\n{text}".strip()[:4900]}}, part="snippet")

    def lade_hoch(self, video, titel, text):
        """Ein kurzes Video, immer privat: oeffentlich macht es ein Mensch in YouTube Studio. Liefert die Kennung."""
        sauber = lambda t, n: re.sub(r"[<>]", "", t)[:n]
        if time.time() > self._bis:
            self._token(grant_type="refresh_token", refresh_token=self.z["dauer"])
        grenze = secrets.token_hex(16)
        kopf = json.dumps({"snippet": {"title": sauber(titel, 100), "description": sauber(text, 1000), "categoryId": "17"},
                           "status": {"privacyStatus": "private", "selfDeclaredMadeForKids": False}}, ensure_ascii=False)
        inhalt = (f"--{grenze}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{kopf}\r\n--{grenze}\r\nContent-Type: video/mp4\r\n\r\n".encode()
                  + video + f"\r\n--{grenze}--\r\n".encode())
        d = _hole(urllib.request.Request(f"{HOCH}/videos?{urlencode({'uploadType': 'multipart', 'part': 'snippet,status'})}", inhalt, method="POST", headers={
            "Authorization": f"Bearer {self._kurz}", "Content-Type": f"multipart/related; boundary={grenze}"}), 600)
        if not ID.fullmatch(d.get("id", "")):
            raise YoutubeFehler("YouTube hat den Short nicht angenommen.")
        return d["id"]

    def loesche(self, ident):
        for was in ("videos", "liveBroadcasts"):   # ein nie gestarteter Stream ist vielleicht noch kein Video
            try:
                return self.ruf("DELETE", was, id=ident)
            except YoutubeFehler as e:
                if e.code != 404:
                    raise
