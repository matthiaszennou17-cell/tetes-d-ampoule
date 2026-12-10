# Banque de questions de La Confiture

Ligne éditoriale : https://claude.ai/artifact/BsQcxiDoHSGXLsoLfMBN2h

## Fichiers

- `questions/neuf-points.json`, `questions/quatre-a-la-suite.json`, `questions/face-a-face.json` : la banque au format du jeu (type `Question` de `src/core/types.ts`).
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
