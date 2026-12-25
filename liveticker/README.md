# Updates für das Liveticker-Programm

Aus diesem Ordner holt sich das Programm auf dem Streaming-PC seine Updates. Die App selbst benutzt ihn nicht.

- `stand.json`: Fassung, Prüfsumme jeder Datei und Unterschrift. Das Programm spielt nur ein, was richtig unterschrieben ist.
- `programm/`: die Dateien der Fassung.

Nicht von Hand ändern, sonst passt die Unterschrift nicht mehr und das Update wird abgelehnt.
