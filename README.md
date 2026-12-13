# Rezept-App

Wochenplan fürs Mittagessen mit über 300 Rezepten, Einkaufsliste und Kochanweisung.
Läuft im Browser und lässt sich auf iPhone/iPad wie eine App installieren – genau wie die Lern-App.
**Alle Daten (Favoriten, Bewertungen, Pläne) bleiben auf dem jeweiligen Gerät.**

## Funktionen

| Bereich | Was drin ist |
|---|---|
| **Wochenplan** | Mittagessen Mo–So, pro Tag antippen, wer mitisst. Unter der Woche schnelle Gerichte (≤ 30 Min), am Wochenende mehr Zeit. Die gleiche Gemüse-Hauptzutat (z. B. Brokkoli) kommt möglichst nicht mehrmals pro Woche |
| **Richtung pro Tag** | 🧭 Für einen Tag eine Richtung vorgeben: Italienisch, Asiatisch, Hausmannskost, Mexikanisch, Orientalisch, Suppe, Salat, Auflauf, Pfanne, Nudeln, Kartoffeln, Reis, Grillen, Vegetarisch, Fisch, schnell, Resteessen … oder „mit Zutat X“ und eigene Richtungen. Gilt nur für diese Woche |
| **Personen** | Christian (alles), Kathi (nur mageres Fleisch, selten Wurst), Ida (vegetarisch, Eier ok, Hafermilch statt Milch), Moritz (nur Rind/Huhn/Pute, keine Ananas) – alles änderbar |
| **Ersatz-Portion** | Wer das Fleisch nicht isst, bekommt automatisch eine vegetarische Ersatz-Portion (z. B. Halloumi statt Hähnchen) – kein zweites Gericht nötig |
| **Wetter** | 16-Tage-Vorhersage (Open-Meteo): Grillgerichte bei Grillwetter, Leichtes bei Hitze, Deftiges bei Kälte |
| **Saison** | Spargel im Frühling, Kürbis im Herbst, Grünkohl im Winter … |
| **Budget** | Pro Woche einstellbar, die App schätzt die Kosten und plant günstiger, wenn es knapp wird |
| **Angebote & Reste** | Angebote aus den Prospekten (Aldi Süd, Lidl, Penny) und Reste antippen → passende Rezepte werden bevorzugt |
| **Geräte** | Grill, Plancha, Grill-Wok, Pizzaplatte, Drehspieß, Dutch Oven, Optigrill, Airfryer, Waffeleisen, Brotbackmaschine, Thermomix – einmal pro Woche gibt es etwas Besonderes |
| **Rezept** | Zutaten passend zur Personenzahl, Schritt-für-Schritt-Anleitung, Kochmodus (Bildschirm bleibt an), teilen |
| **Einkaufsliste** | Nach Markt (Aldi Süd, Lidl, Penny) und darin nach Abteilung sortiert, oder nur nach Abteilung. Angebote landen beim Markt, bei dem sie eingetragen wurden, der Rest beim Standardmarkt. Mit ⇄ umsortieren, die App merkt sich das (z. B. „Hackfleisch immer Lidl“). Zusammengefasst, abhaken, eigene Einträge, per WhatsApp/Nachricht teilen |
| **Favoriten** | ❤️ Favoriten, ⭐ Bewertung pro Person, 👎 „nicht so gut geschmeckt“ (wird nicht mehr vorgeschlagen), zuletzt gekocht |
| **Eigene Rezepte** | Eigene Lieblingsrezepte im einfachen Textformat ergänzen |
| **Daten** | Backup exportieren/wiederherstellen (z. B. für ein zweites Gerät) |

## Einrichtung (einmalig)

GitHub Pages geht bei kostenlosen Konten nur mit **öffentlichen** Repositories (wie bei der Lern-App):

1. Im Repository **Settings → General → Danger Zone → Change visibility → Public**.
2. **Settings → Pages**: *Source = Deploy from a branch*, *Branch = `main`*, Ordner **`/ (root)`** → *Save*.
3. Nach 1–2 Minuten erscheint der Link, z. B. `https://fuhrmann81.github.io/Rezept-App/`.

Suchmaschinen sind ausgeschlossen (`robots.txt`, `noindex`), und es liegen keine privaten Daten im Repository.

## Auf iPhone / iPad installieren

1. Link in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. App vom Home-Bildschirm starten.

Jedes Gerät hat seine eigenen Daten. Wer auf mehreren Geräten plant: **Mehr → Backup exportieren** und auf dem anderen Gerät **Backup wiederherstellen**.

## Grenzen (ehrlich)

- **Angebote** werden nicht automatisch geladen: Aldi, Lidl und Penny bieten keine offizielle Schnittstelle. Die App verlinkt die Prospekte, die Angebote tippst du in Sekunden an.
- **Kosten** sind grobe Schätzungen pro Portion (günstig ≈ 1,80 €, mittel ≈ 3 €, teurer ≈ 4,50 €), keine echten Preise.
- **Wetter** braucht Internet. Ohne Internet plant die App nach Jahreszeit.

## Updates

Neue Versionen einfach ins Repository pushen. Beim nächsten Öffnen erscheint „Neue Version verfügbar → Aktualisieren“. Bei jeder Änderung `VERSION` in `sw.js` erhöhen.

## Rezeptformat (für eigene Rezepte und `js/data/*.js`)

```
# Titel
@ Minuten | Kosten g/m/t | Protein | Geräte | Saison (fr,so,he,wi oder ganz) | Tags
+ 300 g Reis                 Zutat für 4 Personen
+ *500 g Hähnchenbrust       * = Hauptprotein (wird bei Ersatz-Portionen weniger)
- Schritt
v 100 g Halloumi | Hinweis   vegetarische Ersatz-Portion für 1 Person
! Tipp
```

Protein: `veg, huhn, pute, rind, schwein, hack, wurst, fisch, lamm` · Geräte: `herd, ofen, mikro, grill, plancha, wok, pizza, dreh, waffel, dutch, optigrill, airfryer, brot, tm` (`-` = keins)

## Geplant (Version 2)

- KI-Rezepte: jede Woche ganz neue Rezepte passend zu Angeboten und Vorlieben
- Abgleich zwischen Geräten

## Technik

Reines HTML/CSS/JavaScript ohne Build-Schritt (wie die Lern-App). Daten in IndexedDB, offline per Service Worker, Wetter von [Open-Meteo](https://open-meteo.com/).
