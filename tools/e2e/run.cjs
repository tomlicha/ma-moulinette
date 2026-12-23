'use strict';
// Lance les scénarios de bout en bout (voir README.md).
//   node tools/e2e/run.cjs [app] [gpu] [editor] [--out dossier] [--url adresse] [--port 5199] [--profile desktop|mac|pixel9|iphone13|ipad|all] [--browser chromium|webkit] [--workers N]
// Sans nom de scénario, tous. Sans --url, le serveur de dev est lancé (et arrêté) ici.
// `--workers N` (ou E2E_WORKERS) : N scénarios à la fois, chacun dans son processus et son navigateur, tous contre le MÊME
// serveur de dev (les modules ne sont transformés qu'une fois pour tous). Les plus longs partent d'abord (durations.json) :
// un long scénario parti en dernier prolongerait seul la fin du lot. Sans cette option : un à la fois, dans ce processus.
// `--solo` : usage interne des workers (un scénario, le serveur d'un autre processus).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { ROOT, loadPlaywright, startServer, PROFILES, useProfile } = require('./lib.cjs');

// Un scénario = un fichier de scenarios/, nommé comme lui : rien à déclarer ici.
const SCENARIOS = Object.fromEntries(
  fs.readdirSync(path.join(__dirname, 'scenarios'))
    .filter((f) => f.endsWith('.cjs'))
    .map((f) => [f.slice(0, -4), `./scenarios/${f}`]),
);

function parseArgs(argv) {
  const args = { names: [], out: path.join(ROOT, '.e2e', 'last'), url: undefined, port: 5199, browser: 'chromium', profile: undefined, workers: Math.max(1, Number(process.env.E2E_WORKERS) || 1), solo: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') args.out = path.resolve(argv[++i]);
    else if (a === '--url') args.url = argv[++i];
    else if (a === '--port') args.port = Number(argv[++i]);
    else if (a === '--browser') args.browser = argv[++i];
    else if (a === '--profile') args.profile = argv[++i];
    else if (a === '--workers') args.workers = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--solo') args.solo = true;
    else if (a in SCENARIOS) args.names.push(a);
    else {
      console.error(`Argument inconnu : ${a}\nScénarios : ${Object.keys(SCENARIOS).join(', ')}`);
      process.exit(2);
    }
  }
  if (!args.names.length) args.names = Object.keys(SCENARIOS);
  return args;
}

/** Durée d'un scénario en secondes (relevés de CI, durations.json) : sert à lancer les plus longs d'abord. */
function weight(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'durations.json'), 'utf8'))[name] ?? 60;
  } catch {
    return 60;
  }
}

/**
 * Un scénario, dans ce processus : un navigateur neuf par essai, un second essai en cas d'échec. Écrit sa trace et la ligne
 * « ✓ / ✗ » ; renvoie le nombre d'échecs.
 */
async function playScenario({ playwright, engine, name, url, out, tag }) {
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
      result = await require(SCENARIOS[name])({ playwright, browser, url });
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
  if (result.failures.length) {
    console.log(`✗ ${tag}${name} (${seconds} s) : ${result.failures.length} échec(s)`);
    for (const f of result.failures) console.log(`    - ${f}`);
  } else {
    console.log(`✓ ${tag}${name} (${seconds} s)`);
  }
  return result.failures.length;
}

/** Dernière ligne de la sortie d'un worker : le nombre d'échecs. */
const DONE = '@@echecs=';

/** Un scénario dans un processus à part (même serveur) ; sa sortie est rendue d'un bloc quand il a fini. */
function playInChild({ name, profile, url, out, browser }) {
  return new Promise((resolve) => {
    const argv = [__filename, name, '--solo', '--url', url, '--out', out, ...(profile ? ['--profile', profile] : ['--browser', browser])];
    // Les gestes sont plus lents quand les scénarios se partagent le processeur : leurs délais par défaut quadruplent (lib.cjs).
    const child = spawn(process.execPath, argv, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, E2E_TIMEOUT_FACTOR: '4' } });
    let output = '';
    child.stdout.on('data', (c) => (output += c));
    child.stderr.on('data', (c) => (output += c));
    child.on('error', (e) => resolve({ failures: 1, output: `${output}✗ ${name} : processus non lancé : ${e.message}\n` }));
    child.on('close', (code) => {
      const done = new RegExp(`${DONE}(\\d+)\\s*$`);
      const m = output.match(done);
      resolve(m
        ? { failures: Number(m[1]), output: output.replace(done, '') }
        : { failures: 1, output: `${output}✗ ${name} : le worker s'est arrêté sans conclure (code ${code})\n` });
    });
  });
}

/** Temps de processeur d'un processus, en secondes (Linux : /proc ; ailleurs, rien). */
function cpuSeconds(pid) {
  try {
    const fields = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' ');
    return (Number(fields[11]) + Number(fields[12])) / 100; // utime + stime, en 1/100 s
  } catch {
    return undefined;
  }
}

/**
 * Charge du processeur de la machine entière (navigateurs compris), chaque seconde : de quoi choisir le nombre de workers ;
 * et ce que le serveur de dev en a pris, pour savoir s'il pèse.
 */
function watchCpu(serverPid) {
  const read = () => os.cpus().reduce((a, c) => ({ idle: a.idle + c.times.idle, total: a.total + Object.values(c.times).reduce((s, v) => s + v, 0) }), { idle: 0, total: 0 });
  let prev = read();
  const first = read();
  const samples = [];
  const timer = setInterval(() => {
    const cur = read();
    const total = cur.total - prev.total;
    if (total > 0) samples.push(1 - (cur.idle - prev.idle) / total);
    prev = cur;
  }, 1000);
  timer.unref();
  return () => {
    clearInterval(timer);
    if (!samples.length) return '';
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const hot = samples.filter((s) => s >= 0.9).length / samples.length;
    const last = read();
    const busy = ((last.total - last.idle) - (first.total - first.idle)) / 1000; // os.cpus() : millisecondes
    const vite = serverPid ? cpuSeconds(serverPid) : undefined;
    const share = vite !== undefined && busy > 0 ? `, dont le serveur Vite ${Math.round(vite)} s (${Math.round((vite / busy) * 100)} %)` : '';
    return `processeur : ${os.cpus().length} cœurs, charge moyenne ${Math.round(mean * 100)} %, au-dessus de 90 % pendant ${Math.round(hot * 100)} % du temps, ${Math.round(busy)} s de calcul au total${share}`;
  };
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

  if (args.solo) {
    // Worker : un seul scénario, pour un seul profil, contre le serveur du processus qui l'a lancé.
    const [profile] = profiles;
    useProfile(profile);
    fs.mkdirSync(args.out, { recursive: true });
    const failed = await playScenario({ playwright: loadPlaywright(), engine: profile ? PROFILES[profile].browser : args.browser, name: args.names[0], url: args.url, out: args.out, tag: profile ? `[${profile}] ` : '' });
    console.log(`${DONE}${failed}`);
    process.exit(0);
  }

  const playwright = loadPlaywright();
  fs.mkdirSync(args.out, { recursive: true });
  const server = args.url ? { url: args.url, stop() {} } : await startServer(args.port);
  const stopCpu = watchCpu(server.pid);
  const matrix = [];
  try {
    for (const profile of profiles) {
      useProfile(profile);
      const engine = profile ? PROFILES[profile].browser : args.browser;
      const out = profiles.length > 1 ? path.join(args.out, profile) : args.out;
      fs.mkdirSync(out, { recursive: true });
      const tag = profile ? `[${profile}] ` : '';
      const note = (name, failures) => matrix.push({ profile: profile ?? engine, name, failures });
      const workers = Math.min(args.workers, args.names.length);
      if (workers <= 1) {
        for (const name of args.names) note(name, await playScenario({ playwright, engine, name, url: server.url, out, tag }));
      } else {
        // Les plus longs d'abord : un long scénario parti en dernier prolongerait seul la fin du lot.
        const queue = [...args.names].sort((a, b) => weight(b) - weight(a));
        console.log(`${tag}${queue.length} scénarios, ${workers} à la fois`);
        const worker = async () => {
          for (let name; (name = queue.shift()); ) {
            const { failures, output } = await playInChild({ name, profile, url: server.url, out, browser: args.browser });
            process.stdout.write(output);
            note(name, failures);
          }
        };
        await Promise.all(Array.from({ length: workers }, worker));
      }
    }
  } finally {
    server.stop();
  }
  const failed = matrix.reduce((n, m) => n + m.failures, 0);
  if (profiles.length > 1) {
    console.log(`
${'scénario'.padEnd(14)}${profiles.map((p) => p.padEnd(10)).join('')}`);
    for (const name of args.names) {
      const cell = (p) => { const r = matrix.find((m) => m.profile === p && m.name === name); return (r.failures ? `✗ ${r.failures}` : '✓').padEnd(10); };
      console.log(`${name.padEnd(14)}${profiles.map(cell).join('')}`);
    }
  }
  const load = stopCpu();
  if (load) console.log(`\n${load}`);
  console.log(`
Traces écrites dans ${args.out}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
