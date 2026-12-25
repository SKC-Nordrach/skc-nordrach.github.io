"""Oeffnet die TV-Ansicht als Vollbild auf dem oberen Bildschirm (der auf den Fernseher gespiegelt wird)."""
import ctypes as C
import os
import subprocess
import webbrowser
from ctypes import wintypes as W
from pathlib import Path

BROWSER = (r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe")


def bildschirme():
    """Liste (links, oben, rechts, unten), der oberste zuerst."""
    u, r = C.WinDLL("user32"), []
    art = C.WINFUNCTYPE(W.BOOL, C.c_void_p, C.c_void_p, C.POINTER(W.RECT), C.c_void_p)

    def merke(_, __, f, ___):
        r.append((f[0].left, f[0].top, f[0].right, f[0].bottom))
        return True
    u.EnumDisplayMonitors.argtypes = [C.c_void_p, C.c_void_p, art, C.c_void_p]
    u.EnumDisplayMonitors(None, None, art(merke), None)
    return sorted(r, key=lambda q: q[1])


def oeffne(adresse, ordner):
    """Liefert True, wenn das Vollbild von selbst auf dem oberen Bildschirm aufgeht."""
    wurzeln = [os.environ.get(k) for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    exe = next((p for b in BROWSER for w in wurzeln if w and (p := Path(w) / b).is_file()), None)
    if not exe:
        webbrowser.open(adresse)
        return False
    x, y, *_ = (bildschirme() or [(0, 0)])[0]
    # eigenes Profil, sonst haengt sich das Fenster an den offenen Browser und die Lage wird ignoriert
    subprocess.Popen([str(exe), f"--app={adresse}", f"--user-data-dir={ordner}", "--no-first-run",
                      "--no-default-browser-check", f"--window-position={x},{y}", "--start-fullscreen"])
    return True
