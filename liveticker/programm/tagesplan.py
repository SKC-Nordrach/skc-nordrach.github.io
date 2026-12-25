"""Entscheidet ohne Klick, ob heute ein Heimspiel oder Training ist. Das gilt immer fuer den ganzen Tag.

Grundlage sind die Heimspiele aus der App. Sie werden auf dem PC gemerkt, damit es auch ohne Internet stimmt. Ein
Auswaertsspiel zaehlt nicht: dann kann zu Hause trainiert werden.
"""
from datetime import datetime, timedelta


def _beginn(spiel):
    return datetime.fromisoformat(spiel["anpfiff"]).astimezone().replace(tzinfo=None)


def merke(alt, neu, jetzt):
    """Neue Liste aus der App. Die App nennt ein Spiel nur bis 12 Stunden nach dem Beginn, hier gilt es bis Mitternacht."""
    bekannt = {s["id"] for s in neu}
    return [s for s in alt if s["id"] not in bekannt and _beginn(s).date() == jetzt.date() and jetzt - _beginn(s) > timedelta(hours=11)] + neu


def modus(spiele, spieltag, laeuft, wahl, jetzt):
    """Liefert ("spiel" | "training", Begruendung).

    spieltag: Datum, an dem die eingetragene Aufstellung gespeichert wurde; wahl: [Datum, Modus] von Hand fuer diesen Tag."""
    heute, gestern = jetzt.date().isoformat(), (jetzt.date() - timedelta(days=1)).isoformat()
    beginn = sorted(b for b in map(_beginn, spiele) if b.date().isoformat() == heute)
    if laeuft and (beginn or spieltag == heute):
        return "spiel", "Das Spiel läuft."
    if wahl and wahl[0] == heute:
        return wahl[1], "Für heute von Hand gewählt."
    if beginn:
        return "spiel", "Heute ist Heimspiel um " + " und ".join(f"{b:%H:%M}" for b in beginn) + " Uhr."
    if spieltag == heute:
        return "spiel", "Für heute ist eine Aufstellung eingetragen."
    if laeuft and spieltag == gestern:   # ueber Mitternacht hinaus
        return "spiel", "Das Spiel läuft."
    return "training", "Heute ist kein Heimspiel."
