'use strict';
// La reprise d'index.html (`recover`) : un fichier de l'application qui manque la fait repartir de zéro, une fois ; recharger ou
// quitter la page pendant qu'un module se charge, non. WebKit rejette alors l'import comme si le fichier manquait
// (« Importing a module script failed ») : la reprise oubliait le service worker et ses caches, et son rechargement coupait
// celui en cours (« Frame load interrupted »).
const { newContext, sleep } = require('../lib.cjs');

/** Des modules que l'application importe à la demande au démarrage, sans rattraper leur échec : c'est la reprise qui le juge. */
const KITS = /\/src\/(ui\/editor\/workout-editor|composition\/departure-kit)\.ts/;

/** Le temps que met la page rechargée à arriver : c'est pendant ce temps que l'ancienne vit encore. */
const SLOW_PAGE_MS = 1500;

module.exports = async function reprise({ browser, url }) {
  const failures = [];
  const trace = {};

  /**
   * Une page démarrée, qui note dans l'ordre ce qui lui arrive ; `slow.page` retarde sa prochaine arrivée. `kits` : les modules
   * de KITS n'arrivent pas (`'slow'`) ou manquent (`'absent'`). Un import lancé par le scénario ne conviendrait pas : WebKit ne
   * signale pas son rejet (constaté sur iphone13).
   */
  async function open(kits) {
    const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const slow = { page: 0 };
    const asked = [];
    let firstAsked;
    const moduleAsked = new Promise((resolve) => (firstAsked = resolve));
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: {} }) }));
    await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
    await page.route((u) => u.href === new URL(url).href, async (r) => {
      await sleep(slow.page);
      await r.continue().catch(() => {}); // la page a pu être fermée entre-temps
    });
    if (kits) {
      await page.route(KITS, async (r) => {
        asked.push(new URL(r.request().url()).pathname);
        firstAsked();
        if (kits === 'absent') return r.fulfill({ status: 404, contentType: 'text/html', body: '' });
        // Retenu sans réponse jusqu'à la fermeture du contexte : abandonné après un délai, il pouvait, sur un runner lent,
        // échouer une fois la page rechargée arrivée, et déclencher la reprise à tort.
      });
    }
    if (kits === 'slow') {
      // Diagnostic : « load » n'arrive pas avant qu'un module retenu soit demandé, l'ordre que donne un runner lent.
      await page.route('**/e2e-retient-load', async (r) => {
        await moduleAsked;
        await r.fulfill({ status: 204 }).catch(() => {});
      });
      await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
        const image = new Image();
        image.src = '/e2e-retient-load';
        document.body.append(image);
      }));
    }
    await page.addInitScript(() => {
      const note = (what) => sessionStorage.setItem('e2e-notes', `${sessionStorage.getItem('e2e-notes') ?? ''}${what} ; `);
      note('page');
      addEventListener('beforeunload', () => note('beforeunload'));
      addEventListener('pagehide', () => note('pagehide'));
      addEventListener('unhandledrejection', (e) => note(`rejet : ${e.reason?.message ?? e.reason}`), true);
    });
    await page.goto(url, { waitUntil: 'load' }).catch((e) => {
      throw new Error(`${e.message}\n(modules retenus déjà demandés : ${asked.join(', ') || 'aucun'})`);
    });
    if (!kits) await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {});
    const seen = () => page.evaluate(() => ({ recovered: sessionStorage.getItem('mm-recover') !== null, notes: sessionStorage.getItem('e2e-notes') }));
    return { context, page, slow, seen };
  }

  /** Le rechargement brut de Playwright, sans l'attente que lib.cjs peut lui ajouter : c'est le chargement coupé qu'on teste. */
  const reloadNow = (page) => Object.getPrototypeOf(page).reload.call(page, { waitUntil: 'load' });

  // 1. Rechargée dès « load », quand l'application demande encore des centaines de modules.
  {
    const { context, page, slow, seen } = await open();
    trace.startup = [];
    for (let i = 0; i < 4; i++) {
      // Le premier passage part d'une page calme ; les suivants, d'une page qui vient d'arriver.
      slow.page = i === 0 ? 0 : SLOW_PAGE_MS;
      trace.startup.push(await reloadNow(page).then(() => 'ok', (e) => e.message.split('\n')[0]));
    }
    await sleep(3000);
    trace.startup.push(await seen());
    if (trace.startup.slice(0, 4).some((r) => r !== 'ok') || trace.startup[4].recovered) failures.push(`rechargée en plein démarrage : ${JSON.stringify(trace.startup)}`);
    await context.close();
  }

  // 2. Rechargée pendant qu'un module se charge.
  {
    const { context, page, slow, seen } = await open('slow');
    await sleep(1500);
    slow.page = SLOW_PAGE_MS;
    const cut = await reloadNow(page).then(() => '', (e) => e.message.split('\n')[0]);
    await sleep(3000);
    trace.reload = { cut, ...(await seen()) };
    if (cut) failures.push(`rechargement coupé : ${cut} (${trace.reload.notes})`);
    if (trace.reload.recovered) failures.push(`rechargée pendant un import : reprise déclenchée à tort (${trace.reload.notes})`);
    await context.close();
  }

  // 3. Des fichiers manquent pour de vrai, et manquent encore ensuite : la reprise recharge la page, une seule fois.
  {
    const { context, page, seen } = await open('absent');
    await page.waitForFunction(() => sessionStorage.getItem('mm-recover') !== null, null, { timeout: 30_000 }).catch(() => {});
    await sleep(8000);
    const s = await seen();
    const pages = s.notes.split(' ; ').filter((n) => n === 'page').length;
    trace.missing = { pages, ...s };
    if (!s.recovered || pages !== 2) failures.push(`fichiers absents : ${pages} page(s) vue(s), 2 attendues (${s.notes})`);
    await context.close();
  }

  for (const [label, t] of Object.entries(trace)) console.log(`    reprise, ${label} : ${JSON.stringify(t)}`);
  return { trace, failures };
};
