/**
 * Abonnement aux notifications de Strava (une seule par application) : c'est lui qui nous prévient qu'un coureur a
 * retiré l'accès depuis Strava (src/server/strava-webhook.ts, docs/integrations.md). À lancer après le déploiement,
 * avec les identifiants dans l'environnement, jamais sur la ligne de commande :
 *
 *   STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_WEBHOOK_SECRET (le même que le secret du Worker)
 *
 *   node tools/strava-webhook.mjs create https://adresse-de-l-application
 *   node tools/strava-webhook.mjs view
 *   node tools/strava-webhook.mjs delete <numéro>
 */
const API = 'https://www.strava.com/api/v3/push_subscriptions';
const { STRAVA_CLIENT_ID: id, STRAVA_CLIENT_SECRET: secret, STRAVA_WEBHOOK_SECRET: hook } = process.env;
const [command, argument] = process.argv.slice(2);

function stop(message) {
  console.error(message);
  process.exit(1);
}
if (!id || !secret) stop('STRAVA_CLIENT_ID et STRAVA_CLIENT_SECRET doivent être dans l’environnement.');

const client = { client_id: id, client_secret: secret };
const query = new URLSearchParams(client);
const masked = (text) => (hook ? text.replaceAll(hook, '<secret>') : text);

async function report(res) {
  console.log(`HTTP ${res.status}`, masked(await res.text()));
  if (!res.ok) process.exit(1);
}

if (command === 'create') {
  if (!hook || !/^[A-Za-z0-9_-]{16,}$/.test(hook)) stop('STRAVA_WEBHOOK_SECRET : au moins 16 caractères parmi A-Z, a-z, 0-9, « _ » et « - ».');
  if (!argument?.startsWith('https://')) stop('Donner l’adresse publique de l’application : create https://…');
  const callback = `${argument.replace(/\/$/, '')}/api/strava-webhook/${hook}`;
  if (callback.length > 255) stop('Adresse de retour trop longue (255 caractères au plus).');
  await report(await fetch(API, { method: 'POST', body: new URLSearchParams({ ...client, callback_url: callback, verify_token: hook }) }));
} else if (command === 'view') {
  await report(await fetch(`${API}?${query}`));
} else if (command === 'delete') {
  if (!/^\d+$/.test(argument ?? '')) stop('Donner le numéro de l’abonnement (voir « view ») : delete 123');
  await report(await fetch(`${API}/${argument}?${query}`, { method: 'DELETE' }));
} else {
  stop('Commandes : create <adresse>, view, delete <numéro>.');
}
