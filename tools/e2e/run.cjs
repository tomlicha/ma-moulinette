'use strict';
// Lance les scénarios de bout en bout (voir README.md).
//   node tools/e2e/run.cjs [app] [gpu] [editor] [--out dossier] [--url adresse] [--port 5199] [--profile desktop|mac|pixel9|iphone13|ipad|all] [--browser chromium|webkit]
// Sans nom de scénario, tous. Sans --url, le serveur de dev est lancé (et arrêté) ici.
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, loadPlaywright, startServer, PROFILES, useProfile } = require('./lib.cjs');

const SCENARIOS = { boot: './scenarios/boot.cjs', app: './scenarios/app.cjs', autostart: './scenarios/autostart.cjs', account: './scenarios/account.cjs', gears: './scenarios/gears.cjs', recap: './scenarios/recap.cjs', gpu: './scenarios/gpu.cjs', editor: './scenarios/editor.cjs', group: './scenarios/group.cjs', online: './scenarios/online.cjs', route: './scenarios/route.cjs', integrations: './scenarios/integrations.cjs', garmin: './scenarios/garmin.cjs', intervals: './scenarios/intervals.cjs', planreturn: './scenarios/planreturn.cjs', bluefy: './scenarios/bluefy.cjs', gate: './scenarios/gate.cjs', devices: './scenarios/devices.cjs', alpe: './scenarios/alpe.cjs', bluetooth: './scenarios/bluetooth.cjs', tremblant: './scenarios/tremblant.cjs', montreal: './scenarios/montreal.cjs' };

function parseArgs(argv) {
  const args = { names: [], out: path.join(ROOT, '.e2e', 'last'), url: undefined, port: 5199, browser: 'chromium', profile: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') args.out = path.resolve(argv[++i]);
    else if (a === '--url') args.url = argv[++i];
    else if (a === '--port') args.port = Number(argv[++i]);
    else if (a === '--browser') args.browser = argv[++i];
    else if (a === '--profile') args.profile = argv[++i];
    else if (a in SCENARIOS) args.names.push(a);
    else {
      console.error(`Argument inconnu : ${a}\nScénarios : ${Object.keys(SCENARIOS).join(', ')}`);
      process.exit(2);
    }
  }
  if (!args.names.length) args.names = Object.keys(SCENARIOS);
  return args;
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (!['chromium', 'webkit'].includes(args.browser)) {
    console.error(`Navigateur inconnu : ${args.browser} (chromium ou webkit)`);
    process.exit(2);
  }
  if (args.profile && args.profile !== 'all' && !(args.profile in PROFILES)) {
    console.error(`Profil inconnu : ${args.profile} (${Object.keys(PROFILES).join(', ')}, all)`);
    process.exit(2);
  }
  // Sans --profile : chaque scénario garde son appareil d'origine, dans le moteur de --browser.
  const profiles = !args.profile ? [undefined] : args.profile === 'all' ? Object.keys(PROFILES) : [args.profile];
  const playwright = loadPlaywright();
  fs.mkdirSync(args.out, { recursive: true });
  const server = args.url ? { url: args.url, stop() {} } : await startServer(args.port);
  let failed = 0;
  const matrix = [];
  try {
    for (const profile of profiles) {
      useProfile(profile);
      const engine = profile ? PROFILES[profile].browser : args.browser;
      const out = profiles.length > 1 ? path.join(args.out, profile) : args.out;
      fs.mkdirSync(out, { recursive: true });
      const tag = profile ? `[${profile}] ` : '';
      for (const name of args.names) {
        const t0 = Date.now();
        let result;
        // Sur un runner de CI chargé, un scénario qui dépend de l'horloge murale (groupe, carrefour, suivi) ou un navigateur qui
        // meurt en cours de route échoue parfois sans que l'application y soit pour rien. Un échec est donc rejoué une fois, dans
        // un navigateur neuf, et le premier essai reste écrit dans le journal : une vraie régression échoue aux deux.
        let firstTry;
        for (let attempt = 1; attempt <= 2; attempt++) {
          // Un navigateur par scénario : une page laissée ouverte (sortie en cours, rendu 3D) ralentirait le suivant.
          const browser = await playwright[engine].launch();
          try {
            result = await require(SCENARIOS[name])({ playwright, browser, url: server.url });
          } catch (e) {
            result = { trace: { crash: String(e && e.stack ? e.stack : e) }, failures: [`le scénario a planté : ${e && e.message ? e.message : e}`] };
          } finally {
            await browser.close().catch(() => {});
          }
          if (!result.failures.length || attempt === 2) break;
          firstTry = result.failures;
          console.log(`    ${tag}${name} : échec au premier essai, nouvel essai`);
          for (const f of firstTry) console.log(`      - ${f}`);
        }
        if (firstTry && !result.failures.length) console.log(`    ${tag}${name} : réussi au second essai (instable sur ce poste)`);
        fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(result.trace));
        const seconds = Math.round((Date.now() - t0) / 1000);
        matrix.push({ profile: profile ?? engine, name, failures: result.failures.length });
        if (result.failures.length) {
          failed += result.failures.length;
          console.log(`✗ ${tag}${name} (${seconds} s) : ${result.failures.length} échec(s)`);
          for (const f of result.failures) console.log(`    - ${f}`);
        } else {
          console.log(`✓ ${tag}${name} (${seconds} s)`);
        }
      }
    }
  } finally {
    server.stop();
  }
  if (profiles.length > 1) {
    console.log(`
${'scénario'.padEnd(14)}${profiles.map((p) => p.padEnd(10)).join('')}`);
    for (const name of args.names) {
      const cell = (p) => { const r = matrix.find((m) => m.profile === p && m.name === name); return (r.failures ? `✗ ${r.failures}` : '✓').padEnd(10); };
      console.log(`${name.padEnd(14)}${profiles.map(cell).join('')}`);
    }
  }
  console.log(`
Traces écrites dans ${args.out}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
