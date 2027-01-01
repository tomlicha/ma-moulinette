# Langues, lot 1 : la mécanique — plan

**Spec :** [`../specs/2026-12-31-langues-design.md`](../specs/2026-12-31-langues-design.md). Rien de visible à la fin de ce
lot : aucune langue n'est publiée, le français ne change pas.

## Décisions prises à l'écriture du plan

- **Le dictionnaire arrive par un script classique** placé avant l'application dans `/en/index.html`
  (`window.__mmLang = { lang, dict }`). Les scripts classiques s'exécutent avant les modules : pas d'attente, `main.ts` ne
  change pas, le français ne charge rien.
- **Pas de détection côté client** : la langue est celle de la page. La proposition « Use in English? » et le réglage sont du lot 3.
- **La langue des tests e2e** (`fr-CA` fixée) attend aussi le lot 3 : rien ne dépend encore de l'appareil.
- **Le serveur** répondra dans la langue du client au lot 2 (son texte ne peut pas passer par la variable globale).
- **Anglais britannique** (`en-GB`) : dates « 31 December », kilomètres.

## Tâches

1. **`src/shared/i18n/`** : `lang.ts` (`LANGS`, `TRANSLATING = ['en']`, `PUBLISHED = []`), `tr.ts` (`language`, `locale`,
   `tr`, `trn`, `decimalMark`), `en.json` vide. Tests : sans dictionnaire, le texte français sort tel quel ; avec, la
   traduction et ses `{valeurs}` ; pluriel français (0 et 1 au singulier) et anglais (seul 1).
2. **Formats** : les `'fr-FR'` / `'fr-CA'` passent à `locale()`, les `.replace('.', ',')` à `decimalMark()`, « 1er » au seul
   français. Test de garde : plus aucun format français forcé hors `src/shared/i18n`. Les tests actuels prouvent que le
   français ne change pas.
3. **`tools/i18n/`** : `keys.ts` (textes des appels `tr` / `trn`, refus d'un premier argument non littéral), `html.ts`
   (traduit textes et attributs d'une page, liste les manques). Test de complétude : toute clé des langues `TRANSLATING`
   est traduite avec les mêmes `{valeurs}`, toute page des langues `PUBLISHED` aussi, aucune entrée morte.
4. **Build** : `tools/i18n/vite.ts` écrit `/<langue>/index.html` et son script de dictionnaire pour `PUBLISHED` (ou
   `MM_LANGUES=en` pour un essai). Vérification : build d'essai, page `/en/` ouverte au navigateur.

À chaque tâche : test d'abord, puis `typecheck`, `lint`, suite complète avant la PR, budgets.

## Constaté en faisant le lot 1, à traiter ensuite

**Lot 2 (écran par écran)**

- Sur `/en/`, les textes fixes de la page sont déjà traduisibles ; ceux posés par le code restent français tant qu'ils ne
  passent pas par `tr`.
- Une phrase coupée par une image (« Touche **Partager** ⬆ dans la barre… ») fait deux clés : à réécrire si la traduction
  l'exige.
- Comptage de la page d'accueil : 342 textes, environ 1 960 mots.

**Lot 3 (sortie de l'anglais), avant de publier une langue**

- Le service worker répond `index.html` (français) à **toute** navigation : `/en/` doit avoir sa propre coquille,
  précachée avec son dictionnaire.
- Le JSON-LD, le manifeste, les balises `hreflang`, le sitemap et les liens vers les guides restent français.
- La proposition « Use in English? », le réglage, la langue fixée des tests e2e et le scénario `langues`.
