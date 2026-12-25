"""Ein Heimspiel mit allen Saetzen und Wuerfen beider Mannschaften, fuer Spielbericht und Wurfliste als PDF."""
from spiel import TEAMS, Spiel
from wuerfe import geraeumt


def _satz(e, wuerfe):
    if not e:
        return None
    k = {w["n"]: w["k"] for w in wuerfe}
    return {"k": e["k"], "v": e.get("v"), "f": e["f"], "w": [k.get(n) for n in range(1, 31)], "r": geraeumt(wuerfe)}


def protokoll(d, wurfdatei):
    """d: Daten des Spiels, wurfdatei: die Wuerfe dazu (unter "gast" die der Gaeste) oder {}."""
    a = Spiel(d).auswertung()
    eigene = [s["saetze"] for s in wurfdatei.get("spieler", [])]
    wuerfe = {"heim": eigene, "gast": wurfdatei.get("gast", [])}
    # 4er-Mannschaften: Zeilen ohne Namen und ohne Ergebnis am Ende gehoeren nicht zum Spiel
    n = max((i + 1 for t in TEAMS for i, z in enumerate(a[t]["zeilen"]) if z["name"].strip() or z["begonnen"]), default=0)

    def spieler(t, i):
        z, w = a[t]["zeilen"][i], wuerfe[t][i] if i < len(wuerfe[t]) else []
        return {"name": z["name"], "sp": z["sp"], "mp": z["mp"],
                "saetze": [_satz(e, w[s] if s < len(w) else []) for s, e in enumerate(d["erg"][t][i])]}

    return {"v": 1, "teams": [{"spieler": [spieler(t, i) for i in range(n)], "zusatz": a[t]["zusatz"], "punkte": a[t]["punkte"]}
                              for t in TEAMS]}
