# Demande d'accès Nolio

Préparée le 29 novembre 2026. L'intégration est codée ([nolio.md](nolio.md)). Des identifiants sont posés en production depuis : ce document garde la démarche telle qu'elle a été préparée.

## Ce que disent les [conditions de l'API](https://www.nolio.io/en/api-terms/)

- Il faut une **application partenaire** : l'application « personnelle » ne sert qu'à son titulaire (articles 3.2 et 4.3).
- Son activation est au choix de Nolio et liée à un **forfait API payant mensuel** (articles 3.3 et 16 ; prix non publié). Nolio peut l'offrir aux plateformes d'enregistrement d'activités qui envoient les données à Nolio (« Connectors ») : c'est ce qu'on demande.
- Mode développement d'abord, limité à 5 comptes, puis une seconde demande pour la production.
- Les tests se font sur notre propre compte ou un compte de test (article 3.7), il n'y a pas de bac à sable.

## Démarche

1. Créer un compte Nolio, puis ouvrir la création d'application dans ses réglages (rubrique API). À vérifier : qu'un compte gratuit y donne accès.
2. Application **partenaire**, droits `planned:read`, `planned:write`, `real:write` ; adresse de retour `https://ma-moulinette-ride.moulinette-ride.workers.dev/api/integrations/nolio/callback`.
3. Déposer la demande d'activation avec le texte ci-dessous.
4. Avant la production : politique de confidentialité publiée (`/confidentialite`) et notifications `access.ended` déclarées (voir [nolio.md](nolio.md)).

## Texte à déposer

Les crochets sont à remplir.

> Bonjour,
>
> Je développe Ma Moulinette, une application de home trainer qui se lance dans le navigateur ([adresse du site]). Le cycliste y roule sur un parcours en 3D, suit des séances structurées en mode ERG et enregistre sa sortie.
>
> Je souhaite que ses utilisateurs qui ont un compte Nolio puissent le relier, pour trois choses :
> 1. retrouver dans l'application leurs séances de vélo planifiées des 14 prochains jours et les rouler sur home trainer ;
> 2. placer dans leur calendrier Nolio une séance créée dans notre éditeur, au jour de leur choix ;
> 3. envoyer à Nolio le fichier FIT de chaque sortie terminée, pour qu'elle apparaisse dans leur carnet.
>
> Ma Moulinette enregistre des activités et les transmet à Nolio : je demande à bénéficier de l'activation sans frais prévue à l'article 3.3 des conditions de l'API. Si ce n'est pas possible, pouvez-vous m'indiquer le prix du forfait API ?
>
> Déclaration (article 3.4) :
> - **Finalité** : les trois gestes ci-dessus, à la demande du cycliste. Aucun usage publicitaire, aucune revente, aucun croisement avec d'autres sources.
> - **Données lues** : calendrier prévu (séances de vélo des 14 prochains jours : nom, date, description, contenu structuré) et catalogue des sports.
> - **Données écrites** : séances planifiées créées par le cycliste ; fichiers FIT de ses sorties (puissance, cadence, vitesse, distance, altitude et, s'il porte une ceinture, fréquence cardiaque).
> - **Données sensibles** : la fréquence cardiaque contenue dans le FIT, nécessaire au suivi de l'effort ; nous n'en lisons aucune depuis Nolio.
> - **Hébergement et sous-traitant** : Cloudflare (Workers et base D1). [Préciser la région et, si hors Espace économique européen, le mécanisme de transfert.]
> - **Conservation** : jetons OAuth chiffrés (AES-GCM) ; séances importées gardées dans le compte du cycliste tant qu'il reste relié, effacées à la déconnexion.
> - **Intelligence artificielle** : aucune donnée Nolio n'est transmise à un modèle d'IA.
>
> Application demandée en mode développement pour commencer. Adresse de retour : https://ma-moulinette-ride.moulinette-ride.workers.dev/api/integrations/nolio/callback
>
> Merci,
> [nom] — [adresse e-mail du projet]
