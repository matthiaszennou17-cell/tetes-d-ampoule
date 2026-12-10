# Tâche « Actu du mois » (lancée à la main)

But : ajouter environ 50 questions d'actualité récente à la banque de La Confiture.

## Étapes

1. Période : le mois écoulé (si on est le 10 décembre 2026, couvrir novembre 2026, plus les premiers jours de décembre s'ils sont marquants). Fichier de sortie : `data/sources/actu/AAAA-MM.json` (mois couvert). Si le fichier existe déjà, compléter sans doublons.
2. Sources (accès réseau autorisé) :
   - https://en.wikipedia.org/wiki/Portal:Current_events/<Month>_<Year> (monde et États-Unis),
   - https://fr.wikipedia.org/wiki/<Mois>_<année> (France, en minuscules : novembre_2026),
   - les pages Wikipédia des événements cités pour vérifier chaque fait.
3. Répartition visée : 50 % États-Unis (politique, people, sport US, cinéma, séries, musique, tech, entreprises), 25 % reste du monde, 25 % France. Privilégier ce dont les gens ont parlé (sorties, records, élections, décès de célébrités, finales, scandales, phénomènes viraux) plutôt que la politique de fond. Pas de faits divers sordides traités à la légère.
4. Écriture : suivre la ligne éditoriale (`data/README.md` et le document lié). Question orale d'une phrase, 15 à 30 mots, l'élément qui débloque à la fin ; réponse de 1 à 4 mots, unique, avec `variantes` ; `niveau` 1 à 3 ; `contexte` d'une phrase ; ne garder que des faits vérifiés sur au moins une page Wikipédia.
5. Format de chaque entrée :
   `{"id":"actu-AAAA-MM-001","theme":"Actu États-Unis","texte":"…?","reponse":"…","variantes":["…"],"contexte":"…","niveau":2,"date_actu":"AAAA-MM","source":"https://…"}`
   Thèmes : « Actu États-Unis », « Actu monde », « Actu France ».
6. Lancer `python3 outils/banque/compiler.py` (les questions d'actu de plus de 24 mois sont retirées automatiquement), vérifier qu'il n'y a pas d'erreur.
7. Committer sur une branche `claude/actu-AAAA-MM`, pousser, ouvrir une pull request vers `main` avec un résumé (nombre de questions par thème, 5 exemples).
