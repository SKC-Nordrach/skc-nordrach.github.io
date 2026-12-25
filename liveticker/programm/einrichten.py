"""Laedt beim ersten Start feste, gepruefte Bausteine nach (numpy, OpenCV, Texterkennung Tesseract)."""
import hashlib
import io
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import urljoin

ZIEL = Path(sys.executable).resolve().parent / "Lib" / "site-packages"
BASIS = "https://files.pythonhosted.org/packages/"
BAUSTEINE = (
    ("numpy", "a6/84/fa11dad3404b7634aaab50733581ce11e5350383311ea7a7010f464c0170/numpy-2.1.3-cp312-cp312-win_amd64.whl",
     "0d30c543f02e84e92c4b1f415b7c6b5326cbe45ee7882b6b77db7195fb971e3a"),
    ("OpenCV", "26/d1/a52c8d8e1cecf86725930170dfba1c7c1f59674ac8f131e96583aa41433d/"
               "opencv_python_headless-5.1.0.95-cp37-abi3-win_amd64.whl",
     "2fd11ce2e88feb28869ad5762a31546ce0062e7c55c130c425ccd3918a19e4fa"),
    ("Texterkennung", "29/85/a830f1af6c24f8bf11d6ef6c650a8b4bd4536af2a93f1f082489189dd1b7/"
                      "tesserocr-2.13.0-cp312-cp312-win_amd64.whl",
     "2659f0ebd5b203e976a738140e1f9ccb25bb22cb672aa6a6efb809ae348551fd"),
    ("Deutsch", "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/deu.traineddata",
     "19d219bbb6672c869d20a9636c6816a81eb9a71796cb93ebe0cb1530e2cdb22d"),
)
NOETIG = ("numpy", "OpenCV")  # ohne die Texterkennung laeuft alles ausser "Aufstellung aus Fenster lesen"


def hole(name, pfad, pruefsumme):
    """Laedt und entpackt einen Baustein, liefert bei Misserfolg den Grund."""
    for versuch in range(3):
        try:
            with urllib.request.urlopen(urljoin(BASIS, pfad), timeout=30) as r:
                daten = r.read()
            break
        except OSError as e:
            if versuch == 2:
                return f"Download nicht möglich. Ist der PC mit dem Internet verbunden? {e}"
            time.sleep(2)
    if hashlib.sha256(daten).hexdigest() != pruefsumme:
        return "Der Download ist beschädigt. Bitte noch einmal starten."
    ZIEL.mkdir(parents=True, exist_ok=True)
    if pfad.endswith(".whl"):
        zipfile.ZipFile(io.BytesIO(daten)).extractall(ZIEL)
    else:
        ordner = ZIEL / "tesserocr" / "tessdata"
        ordner.mkdir(parents=True, exist_ok=True)
        (ordner / pfad.rsplit("/", 1)[1]).write_bytes(daten)
    (ZIEL / f"{name}.fertig").write_text("ok")
    return None


def main():
    for name, pfad, pruefsumme in BAUSTEINE:
        if (ZIEL / f"{name}.fertig").exists():
            continue
        print(f"Erster Start: {name} wird geladen, bitte warten ...", flush=True)
        fehler = hole(name, pfad, pruefsumme)
        if fehler and name in NOETIG:
            print(fehler)
            return 1
        if fehler:
            print(fehler, "Der Liveticker startet trotzdem, Namen bitte von Hand eintragen.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
