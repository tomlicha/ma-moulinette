# Passage à mamoulinette.com : mode d'emploi

Les gestes à faire à la main, dans l'ordre. Plan : [superpowers/plans/2026-12-30-domaine-mamoulinette-com.md](superpowers/plans/2026-12-30-domaine-mamoulinette-com.md).

## Déjà fait (30 décembre 2026)

`mamoulinette.com` acheté chez GoDaddy (échéance le 30 décembre 2027), serveurs DNS de Cloudflare
(`daphne` et `jim.ns.cloudflare.com`), zone **Active**. Vérifier que le renouvellement automatique est activé chez GoDaddy.

## Lot 1 : le domaine répond

1. **Fusionner la PR du lot 1**, puis GitHub → Actions → « Déploiement de production » → « Run workflow »
   (sinon le déploiement de la nuit s'en charge).
   Si le déploiement refuse les domaines (droits du jeton `CLOUDFLARE_API_TOKEN`) : ajouter au jeton « Workers
   Routes : modifier » sur la zone `mamoulinette.com`, ou ajouter les deux domaines dans Cloudflare (Workers & Pages →
   `ma-moulinette-ride` → Settings → Domains & Routes) et retirer `routes` de `wrangler.app.toml`.
2. **Vérifier** :
   - `https://mamoulinette.com` affiche l'application ;
   - `https://www.mamoulinette.com/conditions` et `http://mamoulinette.com/conditions` arrivent sur `https://mamoulinette.com/conditions` ;
   - l'ancienne adresse marche comme avant.
3. La **connexion Strava ne marche pas encore** sur le nouveau domaine : ne pas le donner aux cyclistes comme adresse à utiliser.
4. intervals.icu et Nolio : si l'application peut déclarer **plusieurs** adresses de retour, ajouter dès maintenant
   `https://mamoulinette.com/api/integrations/intervals/callback` et
   `https://mamoulinette.com/api/integrations/nolio/callback`. Sinon, le jour de la bascule.

## Avant la bascule

- **Sorties en attente** : envoyer celles qui restent sur l'ancienne adresse ; elles ne suivent pas.
- **App iOS**, si des testeurs l'ont : leur livrer une version construite avec `npm run ios:sync` (elle pointe vers
  `mamoulinette.com`), au plus près de la bascule : la connexion Strava n'y marche qu'après.

## Jour de la bascule (PR du lot 2)

Ne fusionner la PR que le jour voulu : une fois fusionnée, le déploiement automatique bascule de lui-même.

1. Fusionner, lancer « Déploiement de production ».
2. Aussitôt, chez Strava (<https://www.strava.com/settings/api>) : « Authorization Callback Domain » =
   `mamoulinette.com`. Strava n'en accepte qu'un.
3. intervals.icu et Nolio : les adresses de retour ci-dessus, si elles n'y sont pas déjà.
4. Notifications Nolio : `node tools/nolio/webhook.mjs` (voir l'en-tête du fichier).
5. Webhook Strava (voir [integrations.md](integrations.md), « Retrait de l'accès ») : `node tools/strava-webhook.mjs view`,
   `delete <numéro>`, puis `create https://mamoulinette.com`.
6. **Vérifier** sur le nouveau domaine : connexion Strava, envoi d'une sortie, intervals.icu, Nolio ; l'ancienne adresse
   renvoie vers la nouvelle.

Sur un navigateur qui avait déjà l'application (elle y marche hors ligne), l'ancienne adresse affiche **encore une
fois l'ancienne page** : toucher « Mettre à jour », ou fermer tous ses onglets et la rouvrir. La visite d'après est
redirigée. Sur un navigateur neuf, la redirection est immédiate.

Un cycliste connecté qui passe par l'ancienne adresse **arrive connecté** : la redirection emporte sa session (ticket de
2 minutes à usage unique, une fois par navigateur). Sans ce passage (adresse nouvelle tapée directement, icône de
l'écran d'accueil, app iOS), il se reconnecte. Une fois le script de départ aux commandes, l'ancienne
adresse ne s'ouvre plus hors ligne : il faut être passé une fois en ligne sur la nouvelle.

## Après la bascule

- **Search Console, ancienne adresse** : ajouter la propriété « Préfixe de l'URL »
  `https://ma-moulinette-ride.moulinette-ride.workers.dev/`, choisir la validation par fichier HTML, et donner le nom du
  fichier `google….html` : une petite PR le fait servir à l'ancienne adresse (tout le reste y est redirigé).
- **Search Console** : ajouter la propriété « Domaine » `mamoulinette.com` (validation par un enregistrement DNS dans
  Cloudflare) et envoyer `https://mamoulinette.com/sitemap.xml`.
- **48 h après** : passer la redirection de 302 à 301 ; **ensuite seulement**, depuis l'ancienne propriété,
  « Changement d'adresse » (Google attend un 301, et c'est alors que le référencement passe au nouveau nom).
- Garder la redirection au moins un an, et le nom renouvelé.
