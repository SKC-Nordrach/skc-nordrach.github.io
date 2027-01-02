"""Kapitel fuer das YouTube-Video eines Heimspieltags: je Durchgang eins mit den Namen unserer Spieler (Daniel, 02.01.2027).

Die Zeiten merkt sich stream.py am laufenden Stream, eingetragen werden sie danach in die Beschreibung des Videos. YouTube nimmt
Kapitel nur an, wenn das erste bei 0:00 beginnt, es mindestens drei sind und jedes zehn Sekunden dauert."""
import re

from momente import nachname

VORLAUF = 20     # so viele Sekunden frueher beginnt ein Kapitel: Ein Durchgang wird erst nach den ersten Wuerfen erkannt
KURZ = 10
WENIGSTENS = 3


def aktuell(spiel, mannschaft, kennung):
    """(Marke, Text) fuer das, was gerade laeuft, in der Pause None. Probewuerfe zaehlen nur vor dem ersten Durchgang."""
    d, dg = spiel.d, spiel.d["durchgang"]
    wer = f"Mannschaft {mannschaft}" if mannschaft else " ".join(d["name"]["heim"].split()) or "Heim"
    if d["probe"]:
        return (f"{kennung}-probe", f"{wer}: Probewürfe") if dg == 0 else None
    if not d["laeuft"]:
        return None
    namen = []
    for i in (dg * 2, dg * 2 + 1):
        platz = [e["raus"] for e in d.get("ersatz", []) if (e["team"], e["spieler"]) == ("heim", i)] + [d["spieler"]["heim"][i]]
        namen += ["/".join(dict.fromkeys(n for p in platz if (n := nachname(p, ""))))]
    return f"{kennung}-{dg}", f"{wer}: {', '.join(n for n in namen if n) or f'Durchgang {dg + 1}'}"


def merke(marken, jetzt, was):
    """Ergaenzt die Liste [Marke, Zeit, Text]; kommt ein Name spaeter dazu, aendert sich nur der Text. True, wenn etwas neu ist."""
    alt = next((m for m in marken if m[0] == was[0]), None)
    if not alt:
        marken.append([was[0], int(jetzt) - VORLAUF, was[1]])
    elif alt[2] != was[1]:
        alt[2] = was[1]
    else:
        return False
    return True


def text(marken, von, bis):
    """Die Zeilen fuer die Beschreibung oder "", wenn YouTube daraus keine Kapitel machen wuerde."""
    liste = []
    for _, zeit, was in sorted(marken, key=lambda m: m[1]):
        t = max(0, zeit - von) if liste else 0
        if liste and t - liste[-1][0] < KURZ:
            liste[-1][1] = was
        elif t <= bis - von - KURZ:
            liste.append([t, was])
    if len(liste) < WENIGSTENS:
        return ""
    if liste[0][1].endswith(": Probewürfe"):
        liste[0][1] = "Probewürfe"
    return "\n".join(f"{t // 3600}:{t // 60 % 60:02}:{t % 60:02} {re.sub(r'[<>]', '', was)}" if t else f"0:00 {re.sub(r'[<>]', '', was)}" for t, was in liste)
