"""Startet das Programm mit Windows: eine kleine Datei im Autostart-Ordner des angemeldeten Benutzers."""
import os
from pathlib import Path

NAME = "Liveticker SKC Nordrach.bat"


def _datei():
    ordner = Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs/Startup"
    return ordner / NAME if os.environ.get("APPDATA") and ordner.is_dir() else None


def ist_an():
    d = _datei()
    return bool(d and d.is_file())


def setze(an, starter):
    """starter: Pfad zu "Liveticker starten.bat". Liefert, ob der Autostart jetzt an ist."""
    d = _datei()
    if d and an and starter.is_file():
        d.write_bytes(f'@echo off\r\nchcp 65001 >nul\r\nstart "Liveticker" /min "{starter}"\r\n'.encode("utf-8"))
    elif d and not an:
        d.unlink(missing_ok=True)
    return ist_an()
