# Schriften

| Datei | Verwendung | Herkunft |
|---|---|---|
| `anton.woff2`, `inter.woff2` | App (`css/app.css`) | Google Fonts, auf lateinische Zeichen gekürzt |
| `anton.ttf` | Titel in den PDFs (`js/pdf.js`) | dieselbe Schrift, jsPDF braucht TTF |
| `inter-400.ttf`, `inter-700.ttf` | Text in den PDFs (`js/pdf.js`) | npm `inter-ui` 4.1.1, gebaut mit `tools/pdfschriften.py` |

Die beiden Inter-Dateien enthalten nur lateinische Zeichen und wenige Symbole, die Ziffern sind gleich breit (damit Beträge genau untereinander stehen). Zeichen, die fehlen, z. B. Emojis, lässt `js/pdf.js` weg.

Lizenz beider Schriften: SIL Open Font License 1.1, siehe `LIZENZ-Anton.txt` und `LIZENZ-Inter.txt`.
