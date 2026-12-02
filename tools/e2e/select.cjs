'use strict';
// Choisit les scénarios e2e d'une exécution de CI (voir impact.cjs).
//   node tools/e2e/select.cjs --base <sha>     pull request : seulement ceux que les fichiers changés touchent
//   node tools/e2e/select.cjs --all            tout (nuit, main, à la demande)
// Écrit fast=…, three_d=…, long=…, any=true|false, matrix=<JSON de jobs> dans $GITHUB_OUTPUT (et sur la sortie standard, avec la raison).
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { selectScenarios, splitSteps, buildMatrix, SCENARIOS } = require('./impact.cjs');

const argv = process.argv.slice(2);
const at = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);

let result;
if (argv.includes('--all') || !at('--base')) {
  result = { all: true, names: Object.keys(SCENARIOS), reason: { '*': ['(exécution complète)'] } };
} else {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const from = git('merge-base', at('--base'), 'HEAD').trim();
  const read = (file) => ({ before: git('show', `${from}:${file}`), after: git('show', `HEAD:${file}`) });
  result = selectScenarios(git('diff', '--name-only', from, 'HEAD').split('\n'), { read });
}
const steps = splitSteps(result.names);
const lines = {
  fast: steps.fast.join(' '),
  three_d: steps.threeD.join(' '),
  long: steps.long.join(' '),
  any: String(result.names.length > 0),
  matrix: JSON.stringify(buildMatrix(steps)),
};
for (const [k, v] of Object.entries(lines)) console.log(`${k}=${v}`);
for (const [name, files] of Object.entries(result.reason)) {
  console.log(`  ${name} ← ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` … (+${files.length - 5})` : ''}`);
}
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(lines).map(([k, v]) => `${k}=${v}\n`).join(''));
}
