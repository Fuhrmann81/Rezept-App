# Rezept-App

Wochenplan fürs Mittagessen mit über 300 Rezepten, Einkaufsliste und Kochanweisung.
Läuft im Browser und lässt sich auf iPhone/iPad wie eine App installieren – genau wie die Lern-App.
**Alle Daten (Favoriten, Bewertungen, Pläne) bleiben auf dem jeweiligen Gerät.**

## Neu in Version 2.4

- **Daumen pro Person:** Im Wochenplan oder im Rezept 👍 oder 👎 geben. 👍 kommt öfter, 👎 deutlich seltener, und zwar nur, wenn die Person an dem Tag mitisst. Die Daumen ersetzen die Sterne: 4–5 Sterne wurden zu 👍, 1–2 Sterne zu 👎, 3 Sterne zählen als neutral.
- **Gleich etwas anderes:** Bei 👎 im Wochenplan schlägt die App auf Wunsch sofort ein anderes Gericht für den Tag vor.
- **Lernt mit:** Haben mehrere ähnliche Gerichte (z. B. Suppen, Nudeln, Fisch) denselben Daumen, kommen solche Gerichte insgesamt etwas öfter oder seltener. Was die App gelernt hat, steht unter ❤️ Favoriten.
- **🚫 Nie mehr vorschlagen:** Sperrt ein Rezept ganz (früher 👎 „Nicht so gut“). Bisher gesperrte Rezepte bleiben gesperrt.
- **Mehr Abwechslung:** Was in den letzten Wochen schon im Plan stand, wird zurückgestellt, auch wenn es nicht als gekocht markiert wurde.

## Neu in Version 2.3

- **Rezept per Link:** Unter „Eigenes Rezept“ (＋ bei den Rezepten oder unter ⚙️ Mehr) einen Link einfügen, z. B. von Chefkoch, REWE oder Lecker. Name, Zutaten, Zubereitung, Zeit und Personenzahl werden ins Formular übernommen, du prüfst und speicherst. Der Link zum Original bleibt beim Rezept.
- **Rezept per Foto:** Ein Rezept aus Kochbuch oder Zeitschrift abfotografieren, der Text wird ausgelesen und eingetragen, auch wenn Zutaten und Zubereitung nebeneinander stehen. Bis zu 4 Bilder bleiben beim Rezept, z. B. auch ein Foto vom fertigen Essen.
- **Rezept als Text:** Kopierten Rezepttext einfügen, die App sortiert Zutaten und Schritte.

## Neu in Version 2.2

- **Mehrere Märkte pro Woche:** Im Wochenplan unter „🏪 Einkaufen bei“ die Märkte dieser Woche antippen (z. B. Aldi Süd + Hit). Nur deren Angebote fließen in die Vorschläge ein, der Einkaufszettel wird nach diesen Märkten sortiert. Die Auswahl wird für die nächste Woche übernommen.
- **Alle Märkte:** Aldi Süd, Aldi Nord, Lidl, Penny, Netto, Norma, Rewe, Edeka, Kaufland, **Hit**, Globus, Marktkauf, tegut, Famila, Wasgau oder ein eigener Markt.
- **Tage tauschen:** Bei einem Tag auf **⇅** tippen und dann den Tag antippen, mit dem getauscht werden soll (z. B. Di ⇄ Do). Am Computer geht es auch per Ziehen. Wer mitisst, bleibt beim Tag; die App warnt, wenn das Rezept danach nicht mehr passt.
- **Low Carb:** Neue Richtung 🥑 „Low Carb“ und Filter in den Rezepten, dazu **52 neue Low-Carb-Rezepte** (ohne Nudeln, Reis, Kartoffeln und Brot, meist mit vegetarischer Ersatz-Portion).
- **Gemeinsame Codebasis:** „Rezept-App“ und „Rezept-App Familie“ sind jetzt funktional identisch. Unterschiedlich ist nur `js/config.js` (Name, Speicher, Voreinstellung). Mit `tools/sync.sh ../anderes-repo` wird der gemeinsame Code übertragen.
- **Voreingestellt für uns:** Christian, Kathi, Ida, Moritz, Mittagessen, Mörlen, Aldi Süd/Lidl/Penny/Hit und alle Geräte sind schon eingetragen – keine Einrichtung nötig. Neu dazu: der Vorrat „Was ist noch da?“ (ersetzt die Reste-Liste; vorhandene Reste wurden übernommen), Allergien, Portionsgrößen u. v. m. aus der Familien-Version.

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
| **Angebote & Reste** | Angebote aus den Prospekten der Märkte dieser Woche und den Vorrat antippen → passende Rezepte werden bevorzugt |
| **Geräte** | Grill, Plancha, Grill-Wok, Pizzaplatte, Drehspieß, Dutch Oven, Optigrill, Airfryer, Waffeleisen, Brotbackmaschine, Thermomix – einmal pro Woche gibt es etwas Besonderes |
| **Rezept** | Zutaten passend zur Personenzahl, Schritt-für-Schritt-Anleitung, Kochmodus (Bildschirm bleibt an), teilen |
| **Einkaufsliste** | Nach den Märkten dieser Woche und darin nach Abteilung sortiert, oder nur nach Abteilung. Angebote landen beim Markt, bei dem sie eingetragen wurden, der Rest beim Standardmarkt. Mit ⇄ umsortieren, die App merkt sich das (z. B. „Hackfleisch immer Lidl“). Zusammengefasst, abhaken, eigene Einträge, per WhatsApp/Nachricht teilen |
| **Favoriten** | ❤️ Favoriten, 👍👎 pro Person, was die App daraus gelernt hat, 🚫 „Nie mehr vorschlagen“, zuletzt gekocht |
| **Eigene Rezepte** | Per 🔗 Link, 📷 Foto, kopiertem Text oder Formular anlegen (Rezept für beliebig viele Personen, wird umgerechnet). Mit Bildern und Link zum Original |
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

- **Rezept per Link** klappt bei den meisten Rezeptseiten, aber nicht bei allen (z. B. hinter Bezahlschranken). Die Adresse geht zum Auslesen an den kostenlosen Dienst [Jina Reader](https://jina.ai/reader), weil ein Browser fremde Seiten nicht direkt lesen darf. Klappt es nicht: Text kopieren und einfügen.
- **Fotos** werden nur auf dem Gerät ausgelesen (beim ersten Mal werden ca. 5 MB geladen). Gedruckter Text klappt gut, Handschrift meist nicht.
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
