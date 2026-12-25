'use strict';
// La reprise d'index.html (`recover`) : un fichier de l'application qui manque la fait repartir de zéro, une fois ; recharger ou
// quitter la page pendant qu'un module se charge, non. WebKit rejette alors l'import comme si le fichier manquait
// (« Importing a module script failed ») : la reprise oubliait le service worker et ses caches, et son rechargement coupait
// celui en cours (« Frame load interrupted »).
const { newContext, sleep } = require('../lib.cjs');

/** Le temps que met la page rechargée à arriver : c'est pendant ce temps que l'ancienne vit encore. */
const SLOW_PAGE_MS = 1500;

module.exports = async function reprise({ browser, url }) {
  const failures = [];
  const trace = {};

  /** Une page démarrée, qui note dans l'ordre ce qui lui arrive ; `slow.page` retarde sa prochaine arrivée. */
  async function open() {
    const context = await newContext(browser, { viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const slow = { page: 0 };
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: null, methods: {} }) }));
    await page.routeWebSocket(/\/api\/world\/ws/, (ws) => ws.close());
    await page.route((u) => u.href === new URL(url).href, async (r) => {
      await sleep(slow.page);
      await r.continue().catch(() => {}); // la page a pu être fermée entre-temps
    });
    await page.route('**/e2e-lent.js', async (r) => {
      await sleep(20_000);
      await r.abort().catch(() => {});
    });
    await page.route('**/e2e-absent.js', (r) => r.fulfill({ status: 404, contentType: 'text/html', body: '' }));
    await page.addInitScript(() => {
      const note = (what) => sessionStorage.setItem('e2e-notes', `${sessionStorage.getItem('e2e-notes') ?? ''}${what} ; `);
      note('page');
      addEventListener('beforeunload', () => note('beforeunload'));
      addEventListener('pagehide', () => note('pagehide'));
      addEventListener('unhandledrejection', (e) => note(`rejet : ${e.reason?.message ?? e.reason}`), true);
    });
    await page.goto(url, { waitUntil: 'load' });
    // Le démarrage a fini de charger ses modules : seul celui du scénario est en route.
    await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {});
    const seen = () => page.evaluate(() => ({ recovered: sessionStorage.getItem('mm-recover') !== null, notes: sessionStorage.getItem('e2e-notes') }));
    return { context, page, slow, seen };
  }

  /**
   * L'import part d'un module de la page, comme ceux de l'application : lancé pendant `page.evaluate`, WebKit ne signale pas son
   * rejet (constaté sur iphone13 : ni `unhandledrejection`, ni reprise pour un fichier absent).
   */
  const importInPage = (page, path) => page.evaluate((path) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.textContent = `void import(${JSON.stringify(path)});`;
    document.head.append(script);
  }, path);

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
    const { context, page, slow, seen } = await open();
    await importInPage(page, '/e2e-lent.js');
    await sleep(300);
    slow.page = SLOW_PAGE_MS;
    const cut = await reloadNow(page).then(() => '', (e) => e.message.split('\n')[0]);
    await sleep(3000);
    trace.reload = { cut, ...(await seen()) };
    if (cut) failures.push(`rechargement coupé : ${cut} (${trace.reload.notes})`);
    if (trace.reload.recovered) failures.push(`rechargée pendant un import : reprise déclenchée à tort (${trace.reload.notes})`);
    await context.close();
  }

  // 3. Un fichier manque pour de vrai : la reprise recharge la page, une seule fois.
  {
    const { context, page, seen } = await open();
    const reloaded = page.waitForEvent('load', { timeout: 30_000 }).then(() => true, () => false);
    await importInPage(page, '/e2e-absent.js');
    const back = await reloaded;
    await sleep(1000);
    trace.missing = { back, ...(await seen()) };
    if (!back || !trace.missing.recovered) failures.push(`fichier absent : pas de reprise (${trace.missing.notes})`);
    await context.close();
  }

  for (const [label, t] of Object.entries(trace)) console.log(`    reprise, ${label} : ${JSON.stringify(t)}`);
  return { trace, failures };
};
