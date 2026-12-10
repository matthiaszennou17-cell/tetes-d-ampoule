# Banque de questions de La Confiture

Ligne éditoriale : https://claude.ai/artifact/BsQcxiDoHSGXLsoLfMBN2h

## Fichiers

- `questions/neuf-points.json` : questions pyramidales, avec `points` (1, 2 ou 3, comme dans l'émission : on enchaîne une question à 1 point, une à 2, une à 3, de plus en plus dures).
- `questions/quatre-a-la-suite-themes.json` : **240 thèmes** façon émission (souvent décalés : « Variations autour de tables et de chaises », « Poissons dont le nom commence par poisson »…), 8 à 16 questions chacun, triées de la plus facile à la plus dure, pour tenir 40 s par joueur avec une difficulté qui monte. `quatre-a-la-suite.json` garde toutes les questions à plat.
- `questions/face-a-face.json` : un long texte d'indices à la première personne (« … je suis … »), du plus abstrait au plus simple, lu d'une traite pendant que le sablier tourne et que les points baissent (4, 3, 2, 1). Champ `texte` = tout le fil d'indices, jamais affiché aux joueurs.
- `questions/jeu-decisif.json` : « Qui suis-je ? / Que suis-je ? » plus courts (≈ 40 mots), pour départager les égalités.
- `sources/` : extractions brutes, une entrée par question trouvée dans la source.
  - `club-paris.json` : 62 questionnaires de clubs QPUC (Paris), niveau émission ou plus dur.
  - `clubs-divers.json` : questionnaires de clubs (jeux faciles, familles, ados, enfants).
  - `openquizzdb.json` : OpenQuizzDB (QCM, 4 questions par quiz, licence CC BY-SA).
  - `international.json` : 813 questions traduites et adaptées depuis Jeopardy (saisons 2024-2026) et Open Trivia DB, déjà au format du jeu (champ `bloc: international` dans la banque).
- Les fichiers d'origine (PDF, Word) et les sources en anglais (Open Trivia DB, archives Jeopardy) sont dans le dossier partagé du projet, `sources/`.

## Niveaux

| Niveau | Repère |
|---|---|
| 1 | presque tout le monde trouve |
| 2 | un joueur sur deux |
| 3 | le joueur cultivé de la table |

Correspondance automatique : club de Paris rang 1 → 2, rangs 2 et 3 → 3 ; clubs familles/ados → 1 ; étoiles des questionnaires (*, **, ***) → 1, 2, 3 ; OpenQuizzDB → 2. Les questionnaires « enfants » sont écartés.

## Statut

`brut` : reprise automatique, réponse remise en forme par script (casse, « NOM (PRÉNOM) » → « Prénom Nom », variantes sans article). À relire et à réécrire pour la lecture orale. `relu` : validé.

## Régénérer

```
python3 outils/banque/compiler.py
```
Les scripts `outils/banque/extraire_*.py` produisent `data/sources/*.json` à partir des textes des questionnaires (pdftotext -layout ou LibreOffice).

## Dosage en partie

Les questions d'actu (`bloc: actu`) sont faciles : au plus 1 question sur 10 dans une partie, et jamais deux d'affilée. Le bloc international (`bloc: international`) reste autour de 10 % aussi.

## Relecture (décembre 2026)

Les versions relues sont dans `data/sources/relu/` et remplacent les brutes au moment de la compilation (statut `relu`, placées en tête de chaque fichier). Les entrées jugées trop dures, périmées ou douteuses sont listées dans `relu/ecartes.json` et sortent de la banque.

- Neuf points gagnants : 1 224 questions relues (596 à 1 point, 556 à 2 points, 72 à 3 points), 15 à 30 mots, à tiroirs.
- Quatre à la suite : 172 thèmes de 12 questions (112 thèmes du club adoucis, 60 thèmes neufs), difficulté croissante 4/5/3.
- Face-à-face : 187 fils d'indices à la première personne, 50 à 70 mots, dernier indice très facile.
- Jeu décisif : 115 « Qui suis-je ? » de 30 à 45 mots.
