/**
 * Les temps sur les segments (`/api/segments`) : les classements et les efforts envoyés à l'arrivée. Le serveur date les
 * efforts avec sa propre horloge et ne garde que les plausibles (domain/segments/upload.ts). Protocole : infra/net/segments.ts.
 */
import { DAY_MS, type SegmentBoard, type SegmentRecord } from '../domain/segments/boards';
import { segmentById, SEGMENTS } from '../domain/segments/catalog';
import { jerseyHolders, type JerseyBest } from '../domain/segments/jerseys';
import { checkEffort, type EffortUpload } from '../domain/segments/upload';
import { EFFORTS_PATH, SEGMENTS_LIMITS, SEGMENTS_PATH, type EffortsResponse, type SegmentsResponse } from '../infra/net/segments';
import type { User } from './accounts';

export interface SegmentStore {
  /** Le même (compte, `id`) une deuxième fois est ignoré. */
  put(userId: string, effort: EffortUpload, atMs: number): Promise<void>;
  /** Le meilleur temps de chaque coureur après `sinceMs`, du plus rapide au plus lent, avec son nom et ses passages. */
  bests(segmentId: string, sinceMs: number, limit: number): Promise<SegmentRecord[]>;
  /** Le record de chaque segment couru après `sinceMs` : qui porte un maillot. */
  dayBests(sinceMs: number): Promise<JerseyBest[]>;
  count(userId: string): Promise<number>;
  /** Le rang (1 = premier) d'un temps arrivé à `atMs`, sur les efforts après `daySinceMs` et de toujours, en une requête. */
  ranks(segmentId: string, userId: string, durationMs: number, atMs: number, daySinceMs: number): Promise<{ day: number; all: number }>;
}

interface Accounts {
  userOf(req: Request): Promise<User | undefined>;
  mutating(req: Request): boolean;
}

/** Coureurs rendus avec leurs passages, pour la place en direct ; sinon dix. */
const LIVE = 50;
const LISTED = 10;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function createSegments(accounts: Accounts, store: SegmentStore, clock: () => number = () => Date.now()) {
  /** Qui demande, ou la réponse de refus. Les noms ne se montrent qu'à un coureur qui a validé le sien. */
  async function rider(req: Request): Promise<User | Response> {
    const user = await accounts.userOf(req);
    if (!user) return json({ error: 'not_signed_in' }, 401);
    return user.nameConfirmed ? user : json({ error: 'name_pending' }, 403);
  }

  /** `live` : pour ce coureur, en course. Sans autre coureur sur 24 h, sa place se compte au général : il vient entier. */
  async function board(segmentId: string, live?: string): Promise<SegmentBoard> {
    const day = await store.bests(segmentId, clock() - DAY_MS, live ? LIVE : LISTED);
    const all = await store.bests(segmentId, 0, !live ? LISTED : day.some((r) => r.userId !== live) ? 1 : LIVE);
    const bare = (records: SegmentRecord[]) => (live ? records : records.map(({ splitsMs: _, ...r }) => r));
    return { segmentId, day: bare(day), all: bare(all) };
  }

  async function list(req: Request): Promise<Response> {
    const user = await rider(req);
    if (user instanceof Response) return user;
    const asked = new URL(req.url).searchParams.get('ids');
    const ids = asked === null ? SEGMENTS.map((s) => s.id) : [...new Set(asked.split(','))].filter((id) => segmentById(id));
    const boards: SegmentBoard[] = [];
    for (const id of ids) {
      const found = await board(id, asked === null ? undefined : user.id);
      if (asked !== null || found.all.length) boards.push(found);
    }
    const jersey = jerseyHolders(await store.dayBests(clock() - DAY_MS)).get(user.id);
    const res: SegmentsResponse = { me: user.id, boards, ...(jersey && { jersey }) };
    return json(res);
  }

  async function receive(req: Request): Promise<Response> {
    if (!accounts.mutating(req)) return json({ error: 'forbidden' }, 403);
    const user = await rider(req);
    if (user instanceof Response) return user;
    const text = await req.text();
    if (text.length > SEGMENTS_LIMITS.requestChars) return json({ error: 'too_large' }, 413);
    let efforts: unknown;
    try {
      efforts = (JSON.parse(text) as { efforts?: unknown } | null)?.efforts;
    } catch {
      return json({ error: 'invalid_json' }, 400);
    }
    if (!Array.isArray(efforts) || efforts.length > SEGMENTS_LIMITS.perRequest) return json({ error: 'invalid_efforts' }, 400);

    const res: EffortsResponse = { accepted: [], rejected: [] };
    let count = await store.count(user.id);
    for (const raw of efforts as unknown[]) {
      const effort = checkEffort(raw);
      if (!effort || count >= SEGMENTS_LIMITS.perUser) {
        const id = (raw as { id?: unknown } | null)?.id;
        if (typeof id === 'string') res.rejected.push(id);
        continue;
      }
      const now = clock();
      const atMs = now - effort.ageMs;
      await store.put(user.id, effort, atMs);
      count++;
      const rank = await store.ranks(effort.segmentId, user.id, effort.durationMs, atMs, now - DAY_MS);
      res.accepted.push({ id: effort.id, dayRank: atMs > now - DAY_MS ? rank.day : 0, allRank: rank.all });
    }
    return json(res);
  }

  return async function handle(req: Request): Promise<Response | undefined> {
    const path = new URL(req.url).pathname;
    if (path === SEGMENTS_PATH) return req.method === 'GET' ? list(req) : json({ error: 'method_not_allowed' }, 405);
    if (path === EFFORTS_PATH) return req.method === 'POST' ? receive(req) : json({ error: 'method_not_allowed' }, 405);
    return undefined;
  };
}
