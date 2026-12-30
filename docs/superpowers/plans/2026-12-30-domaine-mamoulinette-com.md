# Passage à mamoulinette.com : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** servir l'application sur `https://mamoulinette.com` et y renvoyer l'ancienne adresse sans laisser de visiteur bloqué.

**Architecture:** une « porte d'entrée » du Worker (`worker/front-door.ts`) décide pour chaque requête hors `/api/` : redirection, script de départ, ou fichier du site. Deux lots, deux pull requests : le lot 1 met le domaine en service, le lot 2 bascule.

**Tech Stack:** Cloudflare Workers (assets statiques, wrangler), TypeScript, vitest, Playwright (`tools/e2e/`), Capacitor iOS.

**Spec:** `docs/superpowers/specs/2026-12-30-domaine-mamoulinette-com-design.md`

## Global Constraints

- Nouvelle origine : `https://mamoulinette.com` ; ancien hôte, comparé exactement : `ma-moulinette-ride.moulinette-ride.workers.dev`.
- Aperçus de branche, `localhost` et le Worker des journaux (`ma-moulinette-logs…`) ne changent pas.
- Redirection de l'ancien hôte : `302` à la bascule, `301` 48 h plus tard.
- Sur l'ancien hôte restent servis sur place : `/api/*`, `/assets/*`, le fichier de vérification Google.
- Aucun rechargement forcé ni `skipWaiting` spontané : une sortie en cours n'est jamais interrompue.
- `CLAUDE.md` : tests sur les cinq profils (e2e sur la CI seulement), une PR par lot avec le modèle du dépôt, entrée « Nouveautés » pour ce que le cycliste voit.
- Avant les tests : `npm ci`.

## Review Focus

1. Cycliste qui a l'ancienne version hors ligne : arrive sur le nouveau domaine au plus tard au deuxième lancement (tâches 3 et 4).
2. Lien avec chemin et paramètres (`/?renderer=webgl2`, `/conditions`) : conservés tels quels (tâches 1 et 3).
3. Webhook ou retour de connexion encore envoyé à l'ancien hôte : traité, jamais redirigé (tâche 3).
4. Onglet ouvert en pleine sortie le soir de la bascule : rien ne le recharge (tâches 3 et 4).
5. `/sw.js` du nouveau domaine et des aperçus : reste le vrai service worker, pas le script de départ (tâche 3).

---

## Gestes de Tom (dans cet ordre)

| Quand | Geste |
|---|---|
| Avant la fusion du lot 1 | Acheter `mamoulinette.com` chez Cloudflare. Sans la zone, le déploiement du lot 1 échoue. |
| Après le déploiement du lot 1 | Vérifier le nouveau domaine ; livrer l'app iOS aux testeurs s'il y en a ; déclarer les adresses de retour chez intervals.icu et Nolio si plusieurs sont permises. |
| Avant la fusion du lot 2 | Search Console : créer la propriété de l'ancienne adresse, donner le nom du fichier `google….html`. |
| Jour de la bascule | Fusionner le lot 2, lancer « Déploiement de production » à la main, changer aussitôt le domaine de retour chez Strava, puis intervals.icu, Nolio (dont `node tools/nolio/webhook.mjs`) et le webhook Strava. |
| Après la bascule | Search Console : propriété `mamoulinette.com`, sitemap, « Changement d'adresse ». |
| 48 h après | Fusionner le passage en `301`. |

Une fois le lot 2 fusionné, le déploiement de nuit bascule de lui-même : ne le fusionner que le jour choisi.

---

# Lot 1 : le domaine répond

### Tâche 1 : porte d'entrée du Worker et domaines

**Files:**
- Create: `worker/front-door.ts`, `worker/front-door.test.ts`
- Modify: `worker/app.ts` (début de `fetch`, commentaire d'en-tête), `wrangler.app.toml`

**Interfaces:**
- Consumes: `serveAsset`, `ASSETS_PREFIX`, `AssetFetcher` (`worker/assets-guard.ts`).
- Produces: `NEW_ORIGIN = 'https://mamoulinette.com'`, `WWW_HOST = 'www.mamoulinette.com'`, `frontDoor(req: Request, assets: AssetFetcher): Response | Promise<Response> | undefined` (`undefined` : la requête continue vers l'API).

- [ ] **Step 1: test qui échoue** (`worker/front-door.test.ts`)

```ts
import { describe, expect, it } from 'vitest';
import { frontDoor } from './front-door.ts';

const assets = { fetch: async (req: Request) => new Response(`fichier ${new URL(req.url).pathname}`, { headers: { 'Content-Type': 'text/javascript' } }) };
const open = (url: string, init?: RequestInit) => frontDoor(new Request(url, init), assets);

describe('frontDoor', () => {
  it('www renvoie vers le domaine nu, chemin et paramètres compris', async () => {
    const res = await open('https://www.mamoulinette.com/conditions?x=1');
    expect(res!.status).toBe(301);
    expect(res!.headers.get('location')).toBe('https://mamoulinette.com/conditions?x=1');
  });

  it('une page et un fichier du site viennent des ressources', async () => {
    expect(await (await open('https://mamoulinette.com/'))!.text()).toBe('fichier /');
    expect(await (await open('https://mamoulinette.com/assets/a.js'))!.text()).toBe('fichier /assets/a.js');
  });

  it('/api/ continue vers l’application', () => {
    expect(open('https://mamoulinette.com/api/auth/me')).toBeUndefined();
  });
});
```

- [ ] **Step 2:** `npx vitest run worker/front-door.test.ts` → échec (module absent).
- [ ] **Step 3:** écrire `frontDoor` dans cet ordre : `www` (301) ; `/api/` → `undefined` ; `ASSETS_PREFIX` → `serveAsset` ; sinon `assets.fetch(req)`.
- [ ] **Step 4:** dans `worker/app.ts`, remplacer le test `ASSETS_PREFIX` au début de `fetch` par `const front = frontDoor(req, env.ASSETS); if (front) return front;`.
- [ ] **Step 5:** `wrangler.app.toml` : `run_worker_first = true` ; au niveau racine (avant toute table) :

```toml
routes = [
  { pattern = "mamoulinette.com", custom_domain = true },
  { pattern = "www.mamoulinette.com", custom_domain = true },
]
```

Ajuster les commentaires. Chaque fichier servi compte désormais comme une requête Worker (offre gratuite : 100 000 par jour) : le dire dans la PR.

- [ ] **Step 6:** `npx vitest run worker tools/ci && npm run build && npx wrangler deploy -c wrangler.app.toml --dry-run` → tout passe.
- [ ] **Step 7:** commit `feat(domaine): mamoulinette.com et porte d'entrée du Worker`.

Après la PR : le build d'aperçu Cloudflare doit réussir malgré `routes` (sinon retirer `routes` de la configuration d'aperçu dans `previewConfig`, `tools/ci/wrangler-redirect.mjs`, avec son test). Si le jeton de déploiement ne peut pas créer les domaines, les ajouter dans le tableau de bord et retirer `routes`.

### Tâche 2 : annonce, coquille iOS, mode d'emploi

**Files:**
- Create: `src/domain/whatsnew/catalog/<date du jour>-nouvelle-adresse.ts`, `docs/deploiement-domaine.md`
- Modify: `capacitor.config.ts` (`SERVER_URL` par défaut), `ios/App/App/Info.plist` (`WKAppBoundDomains`)
- Test: `tools/ios/sync.test.ts`

**Interfaces:**
- Consumes: `appBoundDomains(serverUrl)` (`tools/ios/sync.mjs`).
- Produces: rien que les tâches suivantes utilisent.

- [ ] **Step 1: test qui échoue**, dans `tools/ios/sync.test.ts` :

```ts
it('la coquille est accordée à mamoulinette.com', () => {
  const plist = fs.readFileSync(new URL('../../ios/App/App/Info.plist', import.meta.url), 'utf8');
  const config = fs.readFileSync(new URL('../../capacitor.config.ts', import.meta.url), 'utf8');
  expect(plist).toContain('<string>mamoulinette.com</string>');
  expect(config).toContain("?? 'https://mamoulinette.com'");
});
```

- [ ] **Step 2:** `npx vitest run tools/ios` → échec.
- [ ] **Step 3:** changer les deux adresses.
- [ ] **Step 4:** entrée « Nouveautés » : `kind: 'improved'`, `icon: 'sync'`, `title: 'Bientôt sur mamoulinette.com'`, `text: 'Ma Moulinette déménage bientôt sur mamoulinette.com : envoie tes sorties en attente, puis reconnecte-toi à la nouvelle adresse.'`
- [ ] **Step 5:** `docs/deploiement-domaine.md` : le tableau « Gestes de Tom » ci-dessus, chaque geste avec l'endroit où le faire et la façon de le vérifier.
- [ ] **Step 6:** `npx vitest run tools/ios src/domain/whatsnew` → tout passe. Commit `feat(domaine): annonce du déménagement et coquille iOS`.
- [ ] **Step 7:** pousser, ouvrir la PR du lot 1.

Après déploiement : `curl -sI` sur `https://mamoulinette.com/` (200), `/sw.js` (`cache-control: no-cache`), un `/assets/…` (`immutable`), `https://www.mamoulinette.com/` (301), l'ancienne adresse (200, inchangée).

---

# Lot 2 : la bascule

### Tâche 3 : redirection de l'ancien hôte et script de départ

**Files:**
- Create: `tools/offline/departure.mjs`, `tools/offline/departure.test.ts`
- Modify: `worker/front-door.ts`, `worker/front-door.test.ts`

**Interfaces:**
- Consumes: `frontDoor`, `NEW_ORIGIN` (tâche 1).
- Produces: `DEPARTURE_WORKER: string` (`departure.mjs`) ; `OLD_HOST`, `MOVE_STATUS: 301 | 302 = 302`, `GOOGLE_FILE: string` (nom donné par Tom, forme `google<jeton>.html`).

- [ ] **Step 1: tests qui échouent**, ajoutés à `worker/front-door.test.ts` :

```ts
const OLD = 'https://ma-moulinette-ride.moulinette-ride.workers.dev';

describe('ancienne adresse', () => {
  it('toute page part vers le nouveau domaine', async () => {
    for (const path of ['/', '/conditions', '/?renderer=webgl2', '/favicon.svg']) {
      const res = await open(OLD + path);
      expect(res!.status).toBe(302);
      expect(res!.headers.get('location')).toBe('https://mamoulinette.com' + path);
    }
  });
  it('API, webhooks et fichiers du build restent sur place', async () => {
    expect(open(OLD + '/api/integrations/nolio/webhook', { method: 'POST' })).toBeUndefined();
    expect((await open(OLD + '/assets/a.js'))!.status).toBe(200);
  });
  it('/sw.js rend le script de départ, sans cache', async () => {
    const res = (await open(OLD + '/sw.js'))!;
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/javascript');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toBe(DEPARTURE_WORKER);
  });
  it('le fichier Google est servi tel quel, et aucun autre nom', async () => {
    expect(await (await open(`${OLD}/${GOOGLE_FILE}`))!.text()).toBe(`google-site-verification: ${GOOGLE_FILE}`);
    expect((await open(OLD + '/google0000.html'))!.status).toBe(302);
  });
  it('nouveau domaine, aperçus et localhost ne sont pas redirigés', async () => {
    for (const origin of ['https://mamoulinette.com', 'https://x-ma-moulinette-ride.moulinette-ride.workers.dev', 'http://localhost:8787']) {
      expect(await (await open(origin + '/sw.js'))!.text()).toBe('fichier /sw.js');
    }
  });
});
```

et `tools/offline/departure.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { DEPARTURE_WORKER } from './departure.mjs';

function load(cacheNames: string[]) {
  const on: Record<string, (e: any) => void> = {};
  const done = { skipped: 0, unregistered: 0, deleted: [] as string[] };
  const self = { addEventListener: (t: string, fn: (e: any) => void) => void (on[t] = fn), skipWaiting: () => void done.skipped++, registration: { unregister: async () => void done.unregistered++ } };
  const caches = { keys: async () => cacheNames, delete: async (k: string) => void done.deleted.push(k) };
  new Function('self', 'caches', DEPARTURE_WORKER)(self, caches);
  return { on, done };
}

describe('script de départ', () => {
  it('ne prend pas la main de lui-même et n’intercepte aucune requête', () => {
    const { on, done } = load([]);
    on.install?.({ waitUntil() {} });
    expect(done.skipped).toBe(0);
    expect(on.fetch).toBeUndefined();
  });
  it('prend la main quand la page le demande', () => {
    const { on, done } = load([]);
    on.message!({ data: 'skip-waiting' });
    expect(done.skipped).toBe(1);
  });
  it('vide les caches de l’application, garde les autres, et se désinscrit', async () => {
    const { on, done } = load(['ma-moulinette-app-abc', 'portrait']);
    let work: Promise<unknown> = Promise.resolve();
    on.activate!({ waitUntil: (p: Promise<unknown>) => void (work = p) });
    await work;
    expect(done.deleted).toEqual(['ma-moulinette-app-abc']);
    expect(done.unregistered).toBe(1);
  });
});
```

- [ ] **Step 2:** `npx vitest run worker/front-door.test.ts tools/offline` → échec.
- [ ] **Step 3:** écrire `DEPARTURE_WORKER` (chaîne contenant les écouteurs `message` et `activate` décrits par les tests, préfixe `ma-moulinette-app-`), puis dans `frontDoor`, pour `OLD_HOST` seulement et avant la règle des ressources : `/sw.js`, `/<GOOGLE_FILE>` (200, `text/html`), puis redirection `MOVE_STATUS` de tout ce qui n'est ni `/api/` ni `/assets/`.
- [ ] **Step 4:** mêmes commandes → tout passe. Commit `feat(domaine): redirection de l'ancienne adresse et script de départ`.

### Tâche 4 : scénario e2e `demenagement`

**Files:**
- Create: `tools/e2e/scenarios/demenagement.cjs`
- Modify: `tools/e2e/impact.cjs` (bloc `demenagement: ['tools/offline/departure.mjs', 'tools/offline/sw.js']`)

**Interfaces:**
- Consumes: `DEPARTURE_WORKER` (par `await import`), `tools/offline/sw.js` (gabarit réel, précédé de `VERSION` et `PRECACHE = ['/']`), `openPage`, `Steps` (`tools/e2e/lib.cjs`).
- Produces: un scénario `({ playwright, browser }) => { trace, failures }`, sur le modèle de `update.cjs` (serveurs HTTP propres).

- [ ] **Step 1:** deux serveurs sur `127.0.0.1` (deux ports, donc deux origines). « Nouveau » : une page fixe. « Ancien » : phase `avant` = page qui enregistre `/sw.js` + `sw.js` réel ; phase `après` = `/sw.js` rend `DEPARTURE_WORKER`, `/api/ping` répond 200, tout le reste 302 vers « nouveau » avec le même chemin.
- [ ] **Step 2:** parcours « fermeture » : page contrôlée en phase `avant` ; passer à `après` ; recharger → toujours l'ancienne origine et aucun rechargement non demandé ; attendre `registration.waiting` ; fermer la page ; rouvrir l'ancienne adresse avec `/?renderer=webgl2` → au plus au deuxième essai, URL = nouvelle origine + `/?renderer=webgl2`. Puis, sur `/api/ping` de l'ancienne origine : aucune inscription, aucun cache `ma-moulinette-app-*`.
- [ ] **Step 3:** parcours « bouton » (contexte neuf) : même départ, puis `registration.waiting.postMessage('skip-waiting')` et recharger → nouvelle origine.
- [ ] **Step 4:** `npx vitest run tools/e2e` → passe (le bloc et le fichier se répondent). Le scénario se joue sur la CI, cinq profils. Si WebKit de Playwright n'y offre pas de service worker, le dire dans la PR.
- [ ] **Step 5:** commit `test(e2e): le déménagement d'une version hors ligne`.

### Tâche 5 : adresses publiques

**Files:**
- Create: `tools/offline/public-address.test.ts`
- Modify: `.github/workflows/deploy-production.yml` (`SITE_URL` seulement), `src/domain/course/activity-description.ts`, `src/app/ride-export.test.ts`, `public/robots.txt`, `public/sitemap.xml`, `public/llms.txt`, `tools/nolio/webhook.mjs`, `docs/integrations/intervals.md`, `docs/integrations/nolio.md`, `README.md`

**Interfaces:**
- Consumes: rien.
- Produces: rien.

- [ ] **Step 1: test qui échoue**

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('adresse publique', () => {
  it.each(['.github/workflows/deploy-production.yml', 'src/domain/course/activity-description.ts', 'public/robots.txt', 'public/sitemap.xml', 'public/llms.txt', 'tools/nolio/webhook.mjs'])('%s nomme mamoulinette.com', (file) => {
    expect(read(file)).toContain('https://mamoulinette.com');
    expect(read(file)).not.toContain('ma-moulinette-ride.moulinette-ride.workers.dev');
  });
});
```

- [ ] **Step 2:** `npx vitest run tools/offline/public-address.test.ts` → échec.
- [ ] **Step 3:** remplacer les adresses. `VITE_LOG_ENDPOINT`, `PREVIEW_SUFFIX` et `FINAL_SURGE_PREVIEW_HOST` ne changent pas.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → tout passe. Commit `feat(domaine): adresse publique mamoulinette.com`.
- [ ] **Step 5:** pousser, ouvrir la PR du lot 2, avec en tête : « ne fusionner que le jour de la bascule ».

Après la bascule : `curl -sI` sur l'ancienne adresse (302), son `/sw.js` (200) ; connexion Strava, envoi d'une sortie, intervals.icu et Nolio sur le nouveau domaine.

### Tâche 6 (48 h après) : redirection définitive

**Files:** Modify: `worker/front-door.ts`, `worker/front-door.test.ts`

- [ ] **Step 1:** le test « toute page part vers le nouveau domaine » attend `301` → échec.
- [ ] **Step 2:** `MOVE_STATUS = 301`.
- [ ] **Step 3:** `npx vitest run worker/front-door.test.ts` → passe. Commit, PR.
