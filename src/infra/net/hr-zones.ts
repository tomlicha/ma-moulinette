import { hrZonesBySport, type HrSource, type HrZonesBySport } from '../../domain/hr/hr-zones';
import { CSRF_HEADER } from '../../shared/protocol/csrf';
import { getOwnerKey } from '../export/strava/client';
import { OWNER_HEADER } from '../export/strava/relay';

/**
 * `authorize` : la plateforme demande une autorisation (compte non relié, ou relié avant que les zones ne soient
 * demandées) ; `signin` : il faut d'abord un compte Ma Moulinette ; `empty` : pas de zones chez elle.
 */
export type HrZonesResult = { ok: true; zones: HrZonesBySport } | { ok: false; reason: 'authorize' | 'signin' | 'empty' | 'unavailable' };

/** L'adresse à ouvrir, dans une fenêtre, pour autoriser la lecture des zones. */
export const HR_AUTHORIZE_URL: Record<HrSource, string> = {
  intervals: '/api/integrations/intervals/login',
  strava: '/api/auth/login?popup=1&zones=1',
};

export async function fetchHrZones(source: HrSource, f: typeof fetch = fetch): Promise<HrZonesResult> {
  const key = getOwnerKey().replace(/[^\x21-\x7e]/g, '');
  let res: Response;
  try {
    res = source === 'intervals'
      ? await f('/api/integrations/intervals/zones', { method: 'POST', credentials: 'same-origin', headers: { [CSRF_HEADER]: '1' } })
      : await f('/api/strava/zones', { credentials: 'same-origin', headers: key ? { [OWNER_HEADER]: key } : {} });
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; zones?: unknown };
  if (res.ok) {
    const zones = hrZonesBySport(body.zones);
    return zones ? { ok: true, zones } : { ok: false, reason: 'empty' };
  }
  if (body.error === 'not_signed_in') return { ok: false, reason: 'signin' };
  if (['not_connected', 'scope_missing', 'intervals_authentication_failed'].includes(body.error ?? '')) return { ok: false, reason: 'authorize' };
  return { ok: false, reason: 'unavailable' };
}
