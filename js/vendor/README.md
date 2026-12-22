# Fremdbibliotheken (lokal statt vom CDN)

Seit Version 128 liegen diese Bibliotheken in der App selbst und werden nicht mehr von fremden Servern geladen.
Alle Dateien sind unverändert und byte-gleich mit den Dateien, die vorher geladen wurden (geprüft am 18.12.2026 per SHA-256).

| Datei | Bibliothek | Version | Herkunft | Lizenz |
|---|---|---|---|---|
| `pdf.min.mjs`, `pdf.worker.min.mjs` | pdf.js (PDF lesen) | 4.10.38 | npm `pdfjs-dist` | Apache-2.0, `LIZENZ-pdfjs.txt` |
| `jspdf.umd.min.js` | jsPDF (PDF erzeugen) | 2.5.2 | npm `jspdf` | MIT, `LIZENZ-jspdf.txt` |
| `jspdf.plugin.autotable.min.js` | jsPDF-AutoTable | 3.8.4 | npm `jspdf-autotable` | MIT, `LIZENZ-jspdf-autotable.txt` |
| `xlsx.mjs` | SheetJS Community Edition (Excel-Export) | 0.20.3 | cdn.sheetjs.com | Apache-2.0 (siehe Kopf der Datei) |

Aktualisieren: neue Version herunterladen, Datei ersetzen, Versionsnummer hier eintragen, App-Version (`?v=` in `index.html`, `CACHE` in `sw.js`) hochzählen.

`js/pdf.js` misst Tabellen vor dem Zeichnen mit `window.__createTable` aus jsPDF-AutoTable aus. Bei einer neuen Version prüfen, ob es die Funktion noch gibt.
