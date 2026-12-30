# WebDAW

Eine Musik-DAW im Browser, ohne Installation und ohne Server: Audio- und Instrument-Spuren, Aufnahme echter Instrumente, Piano Roll, Mixer, Effekte, Export.

## Starten

- **Online:** https://mads000.github.io/WebDAW/ (Chrome oder Edge)
- **Als App installieren:** Online-Adresse öffnen, dann Ablage → „App installieren (offline nutzen)“ oder das Installieren-Symbol in der Adressleiste. Danach startet die DAW wie ein Programm, auch ohne Internet. Ist Internet da, lädt sie automatisch die neueste Version.
- **Herunterladen:** Auf GitHub „Code → Download ZIP“, entpacken, dann:
- **Windows:** `start-webdaw.bat` doppelklicken. Die Datei öffnet die DAW in Chrome oder Edge als eigenes Fenster.
- **Sonst:** `index.html` in Chrome oder Edge öffnen.

Projekte werden im Browser gespeichert (IndexedDB). Wichtige Songs bitte zusätzlich über Ablage → „Als Datei exportieren“ sichern.

## Aussehen

Standard ist das Motiv „Klassisch (Windows 95)“. Unter Ansicht lässt sich auf Dunkel, Hell oder System umschalten.

## Dokumentation

- [PROGRESS.md](PROGRESS.md): Stand und nächste Schritte
- [docs/BERICHT.md](docs/BERICHT.md): Funktionen, Einschränkungen, Testergebnisse
- [docs/ANALYSE.md](docs/ANALYSE.md): Analyse der ursprünglichen Version
- [docs/MUSIK.md](docs/MUSIK.md): musikalische Ausrichtung und Quellen

## MIDI-Keyboard

Keyboard anstecken, dann Spur → „MIDI-Geräte …“ (bei breitem Fenster auch der Tasten-Knopf oben rechts) und den Zugriff erlauben. Es spielt immer die ausgewählte Instrument- oder Drum-Spur, mit R wird aufgenommen. Im selben Fenster: Tonlage, Anschlag, Aufnahme-Raster und die Zuweisung von Reglern und Tasten, z. B. auf Lautstärke, Filter oder Wiedergabe. Pitch-Bend und Reglerbewegungen werden nicht aufgezeichnet. Geht in Chrome und Edge, nicht auf dem iPhone.

## Tests

`node tests/e2e.mjs`, `node tests/e2e-mouse.mjs`, `node tests/features.mjs`, `node tests/midi.mjs` und `node tests/offline.mjs` (Node 22 und Chrome; keine weiteren Abhängigkeiten).

## Handy und Sync

Auf dem iPhone öffnet sich automatisch die kompakte Ansicht zum Festhalten von Ideen. Am besten über Safari „Zum Home-Bildschirm“ hinzufügen, sonst kann iOS die Songs nach einigen Tagen ohne Nutzung löschen.

Song übertragen: am Handy „An PC“ tippen, am PC unter Ablage „Von anderem Gerät empfangen“ den Code eingeben. Beide Geräte müssen im selben WLAN sein; der Song geht direkt von Gerät zu Gerät und wird als neues Projekt gespeichert.
