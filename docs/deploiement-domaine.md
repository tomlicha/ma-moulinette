# Passage à mamoulinette.com : où on en est

L'application est à <https://mamoulinette.com>, et l'ancienne adresse
(`ma-moulinette-ride.moulinette-ride.workers.dev`) y renvoie en **301** depuis le 1er janvier 2027.
Plan suivi : [superpowers/plans/2026-12-30-domaine-mamoulinette-com.md](superpowers/plans/2026-12-30-domaine-mamoulinette-com.md).
Code : [`worker/front-door.ts`](../worker/front-door.ts).

## Fait

- **30 décembre 2026** : `mamoulinette.com` acheté chez GoDaddy (échéance le 30 décembre 2027), serveurs DNS de
  Cloudflare (`daphne` et `jim.ns.cloudflare.com`), zone active.
- **Le domaine répond** : les deux domaines sont dans les `routes` de `wrangler.app.toml` ; `www` et le http renvoient
  vers `https://mamoulinette.com`. Si un déploiement les refuse, le jeton `CLOUDFLARE_API_TOKEN` a besoin de « Workers
  Routes : modifier » sur la zone.
- **Bascule** : l'ancienne adresse renvoie vers la nouvelle.
- **1er janvier 2027** : redirection permanente (301). Les navigateurs la gardent en mémoire : on ne revient pas en
  arrière simplement.
- La preuve Google (`google8446eaf7b91802e9.html`) est servie à l'ancienne adresse : à garder.

## À vérifier (gestes faits à la main, le dépôt n'en garde pas la trace)

- [ ] Renouvellement automatique du nom chez GoDaddy.
- [ ] Strava (<https://www.strava.com/settings/api>) : « Authorization Callback Domain » = `mamoulinette.com`.
- [ ] intervals.icu et Nolio : adresses de retour `https://mamoulinette.com/api/integrations/intervals/callback` et
  `https://mamoulinette.com/api/integrations/nolio/callback`.
- [ ] Notifications Nolio : `node tools/nolio/webhook.mjs` (voir l'en-tête du fichier).
- [ ] Webhook Strava (voir [integrations.md](integrations.md), « Retrait de l'accès ») : `node tools/strava-webhook.mjs view`,
  `delete <numéro>`, puis `create https://mamoulinette.com`.
- [ ] Sur le nouveau domaine : connexion Strava, envoi d'une sortie, intervals.icu, Nolio.
- [ ] Search Console : propriété « Domaine » `mamoulinette.com` (validation par un enregistrement DNS dans Cloudflare) et
  envoi de `https://mamoulinette.com/sitemap.xml`.
- [ ] Search Console, ancienne propriété (préfixe d'URL) : « Changement d'adresse », possible depuis le passage en 301.

## Ce que voit un cycliste qui passe par l'ancienne adresse

Sur un navigateur qui avait déjà l'application (elle y marche hors ligne), l'ancienne adresse affiche **encore une
fois l'ancienne page** : toucher « Mettre à jour », ou fermer tous ses onglets et la rouvrir. La visite d'après est
redirigée. Sur un navigateur neuf, la redirection est immédiate.

Un cycliste connecté **arrive connecté** : la redirection emporte sa session (ticket de 2 minutes à usage unique, une
fois par navigateur). Sans ce passage (adresse nouvelle tapée directement, icône de l'écran d'accueil, app iOS), il se
reconnecte. Les sorties restées en attente sur l'ancienne adresse ne suivent pas. Une fois le script de départ aux
commandes, l'ancienne adresse ne s'ouvre plus hors ligne : il faut être passé une fois en ligne sur la nouvelle.

L'app iOS construite avec `npm run ios:sync` pointe vers `mamoulinette.com`.

Garder la redirection au moins un an, et le nom renouvelé.
