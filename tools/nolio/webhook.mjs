// Déclare à Nolio l'adresse de nos notifications (`access.ended`) et pose en production le secret qui les signe.
// À lancer une fois, après le déploiement de la route, avec un jeton personnel de l'application (PAT, réglages API de Nolio) :
//   PowerShell : $env:NOLIO_PAT = Read-Host 'PAT Nolio'; node tools/nolio/webhook.mjs
// Aucun secret n'est affiché.
import { spawnSync } from 'node:child_process';

const API = 'https://www.nolio.io/api/v2/app/webhook/';
const URL_WEBHOOK = 'https://ma-moulinette-ride.moulinette-ride.workers.dev/api/integrations/nolio/webhook';
const pat = process.env.NOLIO_PAT?.trim();
if (!pat) throw new Error('NOLIO_PAT absent : voir l’en-tête de ce fichier.');

async function call(method, body) {
  const res = await fetch(API, {
    method,
    headers: { authorization: `Bearer ${pat}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`Nolio a répondu HTTP ${res.status} à ${method}`);
  return res.json();
}

await call('PUT', { url: URL_WEBHOOK, events: ['access.ended'], is_enabled: true });
const config = await call('GET');
if (!config.secret) throw new Error('Nolio n’a pas rendu de secret de signature.');
const put = spawnSync('npx wrangler secret put NOLIO_WEBHOOK_SECRET -c wrangler.app.toml', { input: config.secret, stdio: ['pipe', 'inherit', 'inherit'], shell: true });
if (put.status !== 0) throw new Error('Le secret n’a pas été posé sur Cloudflare.');
console.log(`Notifications déclarées chez Nolio : ${config.url} (active : ${config.is_enabled})`);
