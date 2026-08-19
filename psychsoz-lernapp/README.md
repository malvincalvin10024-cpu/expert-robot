# Psych / Soz Altfragen-Trainer

Lokale Lern-Webapp zum „Kreuzen“ der Altklausurfragen aus
`psychsoz_altklausuren_strukturiert.json` (468 Fragen, 29 Lerneinheiten, 11 Klausuren).

## Starten

`index.html` per Doppelklick im Browser öffnen – kein Server, kein Build, keine
Internetverbindung nötig. Die Fragen liegen als `const QUESTIONS = [...]` in `data.js`
und werden per `<script src="data.js">` geladen (kein `fetch()`, daher `file://`-tauglich).

```
index.html    Grundgerüst / Layout
style.css     Design (hell, karten-basiert, responsiv)
app.js        gesamte Logik (Vanilla JS, keine Abhängigkeiten)
data.js       automatisch aus der JSON generiert – nicht von Hand ändern
psychsoz_altklausuren_strukturiert.json   Originaldatei als Referenz (wird nicht geladen)
```

## Funktionen

**Pflicht**
- Navigation nach Oberthema (Lerneinheit) mit Fragenzahl und Fortschritt („12/34 bearbeitet, 8 richtig“)
- Single-Choice-Fragen: Auswahl markieren, „Bestätigen“ wertet aus (richtig = grün, falsch = rot + richtige Antwort grün)
- Pro Antwortoption ein eigener **✕-Button** zum gedanklichen Ausschließen (durchgestrichen + abgedunkelt), unabhängig von der Antwortauswahl, per Klick rückgängig
- Lernziel wird **erst nach dem Bestätigen** eingeblendet, bei falscher Antwort mit Hinweis „Dieses Lernziel nochmal wiederholen“
- Freitextfragen: Textarea, danach Erwartungshorizont zum Abgleich (Zeilenumbrüche/Nummerierung bleiben erhalten) plus Selbstbewertung 1–10 per Slider
- Klausuren einzeln per Toggle an-/abschaltbar; deaktivierte Klausuren fallen aus allen Sessions, Listen und Statistiken heraus

**Zusätzlich (alle umgesetzt)**
- Fortschritts-Dashboard je Lerneinheit und je Klausur + Gesamtstatistik (Balken, Prozent, Trefferquote, Ø Selbstbewertung)
- Wiederholungsmodus „Nur falsch beantwortete Fragen“ – global und je Lerneinheit
- Lesezeichen (★) pro Frage mit eigener Ansicht „Gemerkte Fragen“
- Zufällige Reihenfolge (in den Optionen oder direkt in der Session umschaltbar)
- Reset für eine einzelne Lerneinheit oder komplett – jeweils mit Sicherheitsabfrage
- Volltextsuche über Fragetext, Optionen, Lernziel, Lösung und Herkunft, mit Trefferhervorhebung und „Treffer als Session üben“
- Zusammenfassung am Ende einer Lerneinheit: Score, richtig/falsch, Trefferquote und Lernziele der falsch beantworteten Fragen
- Tastatur-Shortcuts: `A`–`E` Antwort wählen, `Shift`+`A`–`E` Option streichen, `Enter` bestätigen/weiter, `←`/`→` Frage wechseln, `M` merken
- Sessionfortschritt „Frage 7 von 23“ inkl. Balken
- Hinweis-Badge „⚠ Antwort nicht offiziell verifiziert“ bei der Klausur, deren Antwortoptionen/Lösung im Original nicht enthalten waren
- Zusatzerklärung/Rechenweg (z. B. IDs 14, 23, 83) wird nach dem Bestätigen separat angezeigt; für die Auswertung zählt nur der erste Buchstabe

## Persistenz

Alles liegt im `localStorage` des Browsers und übersteht Neuladen/Schließen:
Ergebnisse, Selbstbewertungen, Lesezeichen, ausgeschlossene Antwortoptionen,
deaktivierte Klausuren und die Option „Zufällige Reihenfolge“.

## Datentreue

`data.js` wurde automatisiert aus der JSON erzeugt (`json.dumps`, keine manuelle Bearbeitung);
ein Vergleich beider Strukturen ist exakt identisch (468/468 Objekte, gleiche Feldreihenfolge).
Fragetexte, Antwortoptionen, Lernziele und Musterlösungen werden ausschließlich über
`textContent` gesetzt – kein Umformulieren, Kürzen oder Korrigieren, Tippfehler des Originals
bleiben erhalten. Zeilenumbrüche werden per `white-space: pre-line` dargestellt.

Automatisierter Test im Browser (Chromium/Playwright): alle 468 Fragen wurden nacheinander
gerendert und Fragetext, Optionsbuchstaben, Optionstexte, Fragetyp und Hinweis-Badge
zeichengenau gegen die JSON geprüft – 0 Abweichungen (Stichproben u. a. IDs 5, 460, 467).

## Selbstbewertung und „falsch“

Freitextfragen zählen erst nach dem aktiven Bewegen des Sliders als bewertet.
Ab einer Selbstbewertung von 6 gilt eine Freitextfrage als „gekonnt“, darunter erscheint sie
im Wiederholungsmodus. Unbewertete, aber bearbeitete Freitextfragen laufen in den Statistiken
als „bearbeitet (ohne Wertung)“.

## Einzeldatei-Version

`altfragen-trainer-einzeldatei.html` enthält CSS, App-Logik und alle Fragen eingebettet –
eine Datei, per Doppelklick startklar, ohne die übrigen Dateien daneben. Sie wird mit
`python3 build-einzeldatei.py` aus den Quelldateien neu erzeugt.

Hinweis: Der Lernfortschritt liegt im `localStorage` und ist an den Dateipfad gebunden.
Wer zwischen Einzeldatei und Ordnerversion wechselt, startet dort jeweils bei null.
