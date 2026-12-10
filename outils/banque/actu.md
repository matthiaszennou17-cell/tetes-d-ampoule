# Tâche « Actu du mois » (lancée à la main)

But : ajouter environ 50 questions d'actualité récente à la banque de La Confiture.

## Étapes

1. Période : le mois écoulé (si on est le 10 décembre 2026, couvrir novembre 2026, plus les premiers jours de décembre s'ils sont marquants). Fichier de sortie : `data/sources/actu/AAAA-MM.json` (mois couvert). Si le fichier existe déjà, compléter sans doublons.
2. Sources (accès réseau autorisé) :
   - https://en.wikipedia.org/wiki/Portal:Current_events/<Month>_<Year> (monde et États-Unis),
   - https://fr.wikipedia.org/wiki/<Mois>_<année> (France, en minuscules : novembre_2026),
   - les pages Wikipédia des événements cités pour vérifier chaque fait.
3. Répartition visée : 50 % États-Unis, 25 % reste du monde, 25 % France.

   **Règle d'or, le test du dîner** : on ne garde un événement que si la plupart des gens d'une table de 6 amis français en ont entendu parler (journal de 20 h, Unes, réseaux sociaux). En cas de doute, on jette.

   **Dans le scope** : grandes élections et chefs d'État, décisions qui ont fait la Une ; décès de célébrités connues en France ; gros films, séries et albums du mois (box-office, Netflix, Grammy/Oscars/César) ; finales et records sportifs grand public (foot, rugby, tennis, NBA, NFL Super Bowl, F1, JO) ; géants de la tech et de la conso (Apple, Tesla, OpenAI, Meta…) ; catastrophes et événements mondiaux majeurs ; phénomènes viraux et people qui ont vraiment fait parler.

   **Hors scope** : politique locale ou parlementaire de détail (nom d'un sénateur, d'un projet de loi), économie technique (taux, indices), sport de niche ou résultats de championnat ordinaires, personnalités inconnues en France, faits divers sordides, chiffres précis (« combien de victimes »).

   **Niveau** : surtout 1 et 2, au plus 10 % de niveau 3. La réponse est le nom que tout le monde retient (la personne, le film, le pays), jamais un détail.
4. Écriture : suivre la ligne éditoriale (`data/README.md` et le document lié). Question orale d'une phrase, 15 à 30 mots, l'élément qui débloque à la fin ; réponse de 1 à 4 mots, unique, avec `variantes` ; `niveau` 1 à 3 ; `contexte` d'une phrase ; ne garder que des faits vérifiés sur au moins une page Wikipédia.
5. Format de chaque entrée :
   `{"id":"actu-AAAA-MM-001","theme":"Actu États-Unis","texte":"…?","reponse":"…","variantes":["…"],"contexte":"…","niveau":2,"date_actu":"AAAA-MM","source":"https://…"}`
   Thèmes : « Actu États-Unis », « Actu monde », « Actu France ».
6. Lancer `python3 outils/banque/compiler.py` (les questions d'actu de plus de 24 mois sont retirées automatiquement), vérifier qu'il n'y a pas d'erreur.
7. Committer sur une branche `claude/actu-AAAA-MM`, pousser, ouvrir une pull request vers `main` avec un résumé (nombre de questions par thème, 5 exemples).
