# Himmel – Sonne, Mond und Gezeiten

App für die Amazfit Balance 2 (Zepp OS).

<p>
<img src="docs/bilder/himmel-sonne.png" width="240" alt="sonne">
<img src="docs/bilder/himmel-mond.png" width="240" alt="mond">
<img src="docs/bilder/himmel-gezeiten.png" width="240" alt="gezeiten">
</p>

<sub>Ansichten aus dem App-Code gerendert, mit Beispieldaten.</sub>

## Funktionen

- Sonnenauf- und -untergang, Tageslänge
- Mondphase, Mondauf- und -untergang, nächster Vollmond
- Gezeiten der deutschen Nordseeküste
- Fünf Favoritenorte
- Mond-Widget

## Bedienung

- Wischen wechselt die Ansicht, Tippen auf den Ort öffnet die Favoriten.
- Aktueller Ort wie in der Wetter-App (kommt vom Handy über die Zepp-App), GPS nur, falls das Wetter keinen Ort liefert
- Favoriten: Zepp-App → App-Einstellungen → „Ort 1–5“
- Widget: auf dem Watchface nach links wischen → lange drücken → ganz rechts „Himmel“ hinzufügen. Es zeigt den Stand vom letzten Öffnen der App.

## Installation

1. [Installationsseite](https://formellms.github.io/zepp-himmel/) öffnen.
2. In der Zepp-App den Entwicklermodus aktivieren und den QR-Code scannen.

## Entwickeln

Push auf `main` baut die App. Tests: `node tools/test.js`

## Hinweise und Daten

Gezeiten nicht zur Navigation verwenden. Ortsnamen © OpenStreetMap-Mitwirkende. Gezeiten © Bundesamt für Seeschifffahrt und Hydrographie (BSH), CC BY 4.0, gekürzt.
