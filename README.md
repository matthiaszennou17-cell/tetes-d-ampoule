# Têtes d'Ampoule (nom de travail)

Quiz de culture générale en trois manches (Neuf points gagnants, Quatre à la suite, Face-à-face), joué sur un grand
écran avec un buzzer sur le téléphone de chaque joueur (jusqu'à 12), des réponses données à la voix et Volt, un
présentateur robot. Conception : https://claude.ai/artifact/5senyEiSMWKDdZtWgM6eNW

**État : prototype de la manche 1 (Neuf points gagnants).** Identité visuelle « La Confiture » : couleurs et polices
(auto-hébergées) dans `src/styles/theme.css`, écrans dans `src/styles/console.css` et `src/styles/play.css`.

## Lancer en local

```
npm install
npm run dev
```

- Écran principal : http://localhost:8888/?local=1 (mode test local : temps réel entre onglets, sans Ably)
- Téléphones : ouvrir le lien affiché sous le QR code dans d'autres onglets
- `&muet` coupe la voix de Volt, `&rapide` accélère tout (tests)

## Architecture (reprise du blindtest « qui-chante »)

- Pas de serveur de jeu : l'écran principal (`src/console`) fait autorité, arbitre et juge. Les téléphones
  (`src/phone`) envoient des événements (`hello`, `buzz`, `voix`, `fin_voix`) et reçoivent l'état complet (`state`).
- Temps réel : Ably, un canal `ta:CODE` par partie (`src/shared/reseau.ts`).
- Buzz : horloge commune façon NTP (`src/shared/horloge.ts`), horodatage à l'appui, fenêtre de départage de 400 ms.
- Voix des joueurs : micro ouvert 8 s après le buzz, Speechmatics en direct (`src/voix`, copié du blindtest).
  Hésitations retirées, première vraie proposition jugée (`src/core/judge.ts`).
- Voix de Volt : synthèse du navigateur pour l'instant, texte de la question affiché mot à mot (`src/console/volt.ts`).
- Fonctions Netlify (`netlify/edge-functions`) : jeton Ably, laissez-passer de partie, jeton Speechmatics.

## Variables d'environnement Netlify

`ABLY_API_KEY`, `Speechmatics_API` (mêmes clés que le blindtest).

## Tests

```
npm test                         # règles et correction des réponses
npm run dev & npm run e2e        # partie complète simulée (python3 tests/e2e_partie.py 12 pour 12 joueurs ;
                                 # TOUR=tests/captures/tour pour une capture de chaque écran)
```
