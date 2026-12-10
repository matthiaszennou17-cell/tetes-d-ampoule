# Diction de Jean-Pierre : rythme, pauses, suspense

## Ce que font les vrais présentateurs (replay du 11/10/2025 + guides de lecteurs de quiz)
- **Le suspense est avant la question, pas dedans.** Chaque question est précédée d'une annonce courte : valeur + thème (« Pour deux points. Littérature. »), puis un léger temps. Dans la question elle-même, le présentateur lit d'une traite, vite (~3 à 3,5 mots/s).
- **La question se construit du flou vers le précis** : l'information qui départage arrive à la fin. C'est l'écriture qui crée la tension, la voix l'accompagne par une petite respiration juste avant.
- **4 à la suite** : « Top ! » puis rafale, aucune pause, enchaînement immédiat.
- **Face-à-face** : « Top ! » puis indices à la première personne (« Je suis… »), une phrase par indice, détachés par un vrai temps.
- **Au buzz**, il coupe net. Après une erreur, il **reprend le début de la phrase en cours** (pas le mot exact où il s'était arrêté), parfois en répétant l'indice clé.
- Les guides de lecteurs de quiz compétitif déconseillent les « pauses dramatiques » avant l'information importante : au-delà de ~0,8 s, une pause s'entend comme un trou. On garde donc des pauses courtes, ce qui colle à la règle « pas de temps morts ».

## Choix technique : les pauses sont tenues par le lecteur, pas cuites dans l'audio
- La voix lit le texte entier avec sa ponctuation (c'est elle qui donne l'intonation).
- Le lecteur de la console **met la voix en pause** quelques centaines de ms à des mots précis, grâce aux horodatages mot à mot.
- Avantages : marche avec tous les modèles ElevenLabs (les balises `<break>` n'existent pas en v3/v4), réglable sans rien régénérer, et **un buzz pendant une pause coupe la lecture comme sur un mot**.
- Code : `src/voix/diction.ts` (découpage, profils par manche, point de reprise), branché dans `Volt.lire` (voix du navigateur aujourd'hui). Avec ElevenLabs : même plan, on met l'élément audio en pause à `fin_ms` du mot concerné.

## Balisage des questions
| Signe | Effet (manche 1) |
|---|---|
| `,` `;` `:` | respiration 80 ms |
| ` \| ` (mot isolé) | suspense +350 ms, juste avant l'info décisive |
| `.` `?` `!` en milieu de texte | 250 ms (650 ms entre indices au face-à-face) |

Sans `|`, un suspense est posé **automatiquement à la dernière virgule** si elle est dans la seconde moitié de la question et laisse au moins 3 mots derrière. Résultat : toute la banque a du suspense sans annotation à la main ; on n'ajoute `|` que pour corriger.

## Profils par manche (valeurs de départ, à régler à l'oreille)
| | Vitesse | Après annonce | Suspense | Entre indices | Reprise après erreur |
|---|---|---|---|---|---|
| Neuf points gagnants | 1,0 | 450 ms | 350 ms | 250 ms | début du segment (6 mots max relus) |
| Quatre à la suite | 1,08 | 250 ms | 0 | 0 | mot exact |
| Face-à-face | 0,97 | 350 ms | 300 ms | 650 ms | début de l'indice |

## Réglages ElevenLabs
- **Questions** : elles sont préchargées et mises en cache, donc la latence ne compte pas → prendre le modèle qui sonne le mieux en français, pas le plus rapide. À comparer à l'oreille sur 5 questions : `eleven_multilingual_v2`, `eleven_v3`, `eleven_flash_v2_5`. Eleven v4 (sept. 2026) ne passe que par l'API Text to Dialogue : à tester seulement si v3 déçoit.
- Stabilité ~0,5 pour les questions (régulier, pas de dramatisation au hasard), ~0,35 pour les répliques (plus vivant). Vitesse 1,0 (ElevenLabs accepte 0,7 à 1,2).
- **Pas de tags d'émotion ([excited], etc.) dans les questions** : ils ne sont pas fiables (parfois prononcés comme un bruit) et décalent les horodatages. Les réserver aux répliques fixes (« [enthousiaste] Bravo, c'est bien ça ! »), générées une fois et réécoutées.
- Pas de points de suspension « … » dans les questions : la voix devient hésitante. Pas de `<break>` non plus : trop de breaks rendent la voix instable (doc ElevenLabs), et nos pauses sont tenues par le lecteur.

## Règles d'écriture qui aident la voix
- Thème annoncé avant, pas dans la question.
- Une seule information décisive, en fin de phrase, après une virgule.
- Pas de parenthèses ni d'abréviations ; sigles écrits comme ils se disent ; nombres longs en lettres si la lecture en chiffres est ambiguë.
- Face-à-face : une phrase courte par indice, du plus vague au plus précis.

## Sources
- Replay de l'émission (transcription YouTube) : https://www.youtube.com/watch?v=qiuSVAXlky4
- ElevenLabs, pauses et SSML : https://elevenlabs.io/docs/help-center/technical/do-pauses-and-ssml-phoneme-tags-work-with-the-api
- ElevenLabs, bonnes pratiques (v4/v3 : ponctuation et tags ; v2/Flash : break ≤ 3 s, instabilité si trop nombreux) : https://elevenlabs.io/docs/best-practices/prompting/normalization
- ElevenLabs, Eleven v4 : https://elevenlabs.io/docs/overview/capabilities/text-to-speech/eleven-v4
- ACF, consignes aux lecteurs (« pas de pauses dramatiques ») : https://acf-quizbowl.com/99-archive/readguid.html
