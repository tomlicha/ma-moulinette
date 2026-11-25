/**
 * Sonde TrainingPeaks : fait, avec un vrai compte, tout le parcours que fait le Worker (connexion, jeton, athlète, séances
 * planifiées, diagnostic et conversion), et en imprime la FORME : jamais un mot de passe, un jeton ni un titre de séance.
 * Sert à valider ce que docs/integrations/trainingpeaks.md range sous « À valider », et à fournir de vraies fixtures.
 *
 * PowerShell, depuis la racine du projet (le mot de passe ne reste que dans cette session) :
 *   $env:TP_USERNAME = 'votre-nom-d-utilisateur'; $env:TP_PASSWORD = '...'
 *   node --experimental-transform-types tools/probe/trainingpeaks.ts
 *   Remove-Item Env:TP_PASSWORD
 * Les réponses brutes (données personnelles) sont écrites dans .logs/trainingpeaks-probe/, ignoré par git.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  AUTH_COOKIE, TrainingPeaksClient, diagnoseTrainingPeaksWorkout, loginTrainingPeaks, mapTrainingPeaksWorkout,
} from '../../src/infra/integrations/trainingpeaks/index.ts';

const username = process.env.TP_USERNAME;
const password = process.env.TP_PASSWORD;
if (!username || !password) {
  console.error('Renseignez TP_USERNAME et TP_PASSWORD dans l’environnement (voir l’en-tête du fichier).');
  process.exit(2);
}

// Valeurs montrées telles quelles ; tout le reste est réduit à son type.
const SHOW_STRING = new Set(['unit', 'intensityClass', 'type', 'primaryIntensityMetric', 'primaryLengthMetric', 'workoutType', 'sport']);
const SHOW_NUMBER = new Set(['workoutTypeValueId', 'value', 'minValue', 'maxValue']);
function shape(value: unknown, key = '', depth = 0): unknown {
  if (value === null) return 'null';
  if (Array.isArray(value)) return depth > 6 ? `[${value.length}]` : { [`array(${value.length})`]: value.length ? shape(value[0], key, depth + 1) : 'vide' };
  if (typeof value === 'object') {
    if (depth > 6) return '{…}';
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, shape(v, k, depth + 1)]));
  }
  if (typeof value === 'string') return SHOW_STRING.has(key) ? value : `string(${value.length})`;
  if (typeof value === 'number') return SHOW_NUMBER.has(key) ? value : 'number';
  return typeof value;
}
const show = (label: string, value: unknown) => console.log(`\n── ${label}\n${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}`);

const step = async <T>(label: string, run: () => Promise<T>): Promise<T | undefined> => {
  try {
    const result = await run();
    console.log(`✔ ${label}`);
    return result;
  } catch (error) {
    console.log(`✘ ${label} : ${error instanceof Error ? `${error.name} — ${error.message}` : String(error)}`);
    return undefined;
  }
};

const today = new Date();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const startDate = iso(today);
const endDate = iso(new Date(today.getTime() + 13 * 86_400_000));

const cookie = await step('1. Connexion par le formulaire (cookie Production_tpAuth)', () => loginTrainingPeaks(username, password));
if (!cookie) {
  console.log('\nArrêt : sans cookie, rien d’autre n’est possible. Repli à étudier : cookie collé dans le dialogue.');
  process.exit(1);
}

// Formes brutes des deux réponses d'identification, pour confirmer où se trouvent le jeton et l'athlète.
const headers = (extra: Record<string, string>) => ({ Accept: 'application/json', ...extra });
const tokenRes = await fetch('https://tpapi.trainingpeaks.com/users/v3/token', { headers: headers({ Cookie: `${AUTH_COOKIE}=${cookie}` }) });
const tokenBody = await tokenRes.json().catch(() => undefined);
show(`2a. /users/v3/token → HTTP ${tokenRes.status}`, shape(tokenBody));
const bearer = JSON.stringify(tokenBody ?? {}).match(/"(?:access_token|accessToken)":"([^"]+)"/)?.[1];
if (bearer) {
  const userRes = await fetch('https://tpapi.trainingpeaks.com/users/v3/user', { headers: headers({ Authorization: `Bearer ${bearer}` }) });
  show(`2b. /users/v3/user → HTTP ${userRes.status}`, shape(await userRes.json().catch(() => undefined)));
}

const client = new TrainingPeaksClient({ authCookie: cookie });
const session = await step('3. Jeton et identifiant d’athlète lus par le client', () => client.getSession());
if (!session) process.exit(1);

const records = await step(`4. Séances planifiées du ${startDate} au ${endDate}`, () => client.listWorkouts({ startDate, endDate }));
if (!records) process.exit(1);
console.log(`   ${records.length} séance(s) listée(s)`);

const dir = '.logs/trainingpeaks-probe';
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/workouts.json`, JSON.stringify(records, null, 2));
console.log(`   réponses brutes (données personnelles) : ${dir}/workouts.json`);

if (records[0]) show('5. Forme d’une séance planifiée (la première)', shape(records[0]));
const withStructure = records.find((r) => r.structure);
if (withStructure) {
  const raw = withStructure.structure;
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  show(`6. Forme du champ structure (${typeof raw === 'string' ? 'texte JSON' : 'objet'})`, shape(parsed));
}

show('7. Verdict de l’import sur chaque séance', records.map((record, i) => {
  const d = diagnoseTrainingPeaksWorkout(record);
  const mapped = mapTrainingPeaksWorkout(record);
  return {
    n: i + 1,
    typeId: record.workoutTypeValueId,
    structure: record.structure ? 'oui' : 'non',
    accepted: d.accepted,
    ...(d.reason ? { reason: d.reason } : {}),
    etapes: mapped.workout.steps.length,
    avertissements: mapped.workout.warnings,
  };
}));
