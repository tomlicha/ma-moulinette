# Pages de contenu pour le référencement

## Intention

Faire trouver Ma Moulinette par des cyclistes qui ne la connaissent pas. L'accueil est la seule page que Google indexe ;
il ne répond pas aux questions précises qu'on tape avant de choisir une application de home trainer.

## Périmètre

Quatre pages statiques en français, au tutoiement, chacune avec un bouton « Ouvrir Ma Moulinette » :

| Adresse | Question |
|---|---|
| `/application-home-trainer-gratuite` | Y a-t-il une alternative gratuite à Zwift ? |
| `/home-trainer-ipad-iphone` | Comment connecter mon trainer sur iPad ou iPhone ? |
| `/home-trainers-compatibles` | Est-ce que mon home trainer marchera ? |
| `/seances-zwo-erg-mrc` | Comment lire mon fichier de séance ? |

Reliées entre elles et depuis l'accueil, au sitemap et à `llms.txt`. La FAQ de l'accueil dit aussi qu'iPad et iPhone
passent par Bluefy.

## Règles

- Seulement des faits vérifiés dans le code. Matériel essayé par nous : le Wahoo KICKR ; le reste est dit non essayé.
- L'application iPhone et iPad n'est pas annoncée tant qu'elle n'est pas sur l'App Store. À sa sortie : la page iPad,
  la FAQ et `llms.txt` la présentent en premier, Bluefy en repli.
- Pas de liste de modèles tirée du journal technique (Tom n'a pas donné son accord).
- Les pages viennent du réseau (hors du précache, jamais remplacées par l'application par le service worker).

## Approches

- **Pages HTML statiques dans `public/`** (retenue) : comme les conditions, lisibles sans JavaScript, sans outillage.
- Écrans de l'application (`#…`) : Google n'y voit pas des pages distinctes.
- Générateur ou blog : trop d'outillage pour quatre pages.
