// Einzige Datei, die sich zwischen „Rezept-App Familie“ (offen für jeden Haushalt)
// und „Rezept-App“ (Familie Fuhrmann, voreingestellt) unterscheidet.
// Alle anderen Dateien sind in beiden Repos identisch (siehe tools/sync.sh).
const STORE = (name, url) => ({ name, url });
export const CONFIG = {
  app: 'rezept-app', // Kennung im Backup
  name: 'Rezept-App',
  db: 'rezeptapp', // IndexedDB-Name – NICHT ändern, sonst sind die gespeicherten Daten weg
  cache: 'rezeptapp-v', // Präfix für den Offline-Speicher des Service Workers
  backupFile: 'RezeptApp-Backup',
  // Voreinstellung für unseren Haushalt: keine Einrichtung nötig, alles bleibt unter ⚙️ Mehr änderbar.
  preset: {
    settings: {
      household: 'Familie Fuhrmann',
      budget: 90,
      meal: 'Mittagessen',
      cookDays: [true, true, true, true, true, true, true],
      maxWeekday: 30, maxWeekend: 90,
      place: { name: '57583 Mörlen (Westerwald)', lat: 50.70, lon: 7.87 },
      stores: [
        STORE('Aldi Süd', 'https://www.aldi-sued.de/prospekte'),
        STORE('Lidl', 'https://www.lidl.de/c/online-prospekte/s10005610'),
        STORE('Penny', 'https://www.penny.de/angebote'),
        STORE('Hit', 'https://www.hit.de/'),
      ],
      defaultStore: 'Aldi Süd',
      devices: { herd: true, ofen: true, mikro: true, grill: true, plancha: true, wok: true, pizza: true, dreh: true, waffel: true, dutch: true, optigrill: true, airfryer: true, brot: true, tm: true },
    },
    persons: [
      { id: 'p1', name: 'Christian', color: '#2563eb', diet: 'alles', allowed: ['veg', 'huhn', 'pute', 'rind', 'schwein', 'hack', 'wurst', 'fisch', 'lamm'], usual: true },
      { id: 'p2', name: 'Kathi', color: '#db2777', diet: 'mager', allowed: ['veg', 'huhn', 'pute', 'rind', 'schwein', 'wurst', 'fisch', 'lamm'], noFat: true, rarely: ['wurst'], usual: true },
      { id: 'p3', name: 'Ida', color: '#16a34a', diet: 'veg', allowed: ['veg'], noPork: true, noHidden: true, milk: 'Hafermilch', usual: true },
      { id: 'p4', name: 'Moritz', color: '#ea580c', diet: 'frei', allowed: ['veg', 'huhn', 'pute', 'rind'], avoid: ['Ananas'], usual: false },
    ],
  },
};
