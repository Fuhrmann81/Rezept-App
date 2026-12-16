#!/bin/sh
# Hält „Rezept-App Familie“ und „Rezept-App“ gleich.
# Kopiert den gemeinsamen Code von hier in das andere Repo. Nicht kopiert werden die Dateien,
# die je App verschieden sind: js/config.js (Name, Speicher, Voreinstellung), index.html,
# manifest.webmanifest und README.md.
# Aufruf: tools/sync.sh ../rezept-app
set -e
src=$(cd "$(dirname "$0")/.." && pwd)
dst=$(cd "${1:?Ziel-Repo angeben, z. B. ../rezept-app}" && pwd)
cd "$src"
git ls-files --cached --others --exclude-standard | grep -v -x -e js/config.js -e index.html -e manifest.webmanifest -e README.md | while read -r f; do
  mkdir -p "$dst/$(dirname "$f")"
  cp "$f" "$dst/$f"
done
echo "Gemeinsamer Code nach $dst kopiert. Dort prüfen, committen und pushen."
