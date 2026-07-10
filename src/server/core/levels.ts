import { redis } from '@devvit/web/server';
import { LEVELS_BY_ID, SEED_LEVEL_1, type LevelDef } from '../../shared/sim/level';

const PENDING_QUEUE_KEY = 'queue:pending';

function customLevelKey(levelId: string): string {
  return `customlevel:${levelId}`;
}

function postLevelKey(postId: string): string {
  return `post:${postId}:levelId`;
}

function playtestedKey(levelId: string, username: string): string {
  return `playtest:${levelId}:${username}`;
}

export async function resolveLevel(levelId: string): Promise<LevelDef | null> {
  const seeded = LEVELS_BY_ID[levelId];
  if (seeded) return seeded;

  const hash = await redis.hGetAll(customLevelKey(levelId));
  const defRaw = hash['def'];
  if (!defRaw) return null;
  return JSON.parse(defRaw) as LevelDef;
}

export async function nextCustomLevelId(): Promise<string> {
  const n = await redis.incrBy('customlevel:counter', 1);
  return `custom-${n}`;
}

export async function saveCustomLevel(level: LevelDef, creatorUsername: string): Promise<void> {
  await Promise.all([
    redis.hSet(customLevelKey(level.id), {
      def: JSON.stringify(level),
      creatorUsername,
      ratingSum: '0',
      ratingCount: '0',
      createdAt: String(Date.now()),
    }),
    redis.zAdd(PENDING_QUEUE_KEY, { member: level.id, score: 0 }),
  ]);
}

/** Highest-rated pending community level, or the seed level if the queue is empty —
 * the daily post should never have nothing to show. */
export async function pickNextLevelId(): Promise<string> {
  const top = await redis.zRange(PENDING_QUEUE_KEY, 0, 0, { by: 'rank', reverse: true });
  return top[0]?.member ?? SEED_LEVEL_1.id;
}

export async function promoteLevel(levelId: string): Promise<void> {
  await redis.zRem(PENDING_QUEUE_KEY, [levelId]);
}

export type PlaytestEntry = { id: string; title: string; creatorUsername: string };

export async function getPlaytestQueue(limit = 10): Promise<PlaytestEntry[]> {
  const pending = await redis.zRange(PENDING_QUEUE_KEY, 0, limit - 1, { by: 'rank' });
  const entries = await Promise.all(
    pending.map(async (entry): Promise<PlaytestEntry | null> => {
      const hash = await redis.hGetAll(customLevelKey(entry.member));
      const defRaw = hash['def'];
      if (!defRaw) return null;
      const def = JSON.parse(defRaw) as LevelDef;
      return { id: entry.member, title: def.title, creatorUsername: hash['creatorUsername'] ?? def.creatorId };
    })
  );
  return entries.filter((entry): entry is PlaytestEntry => entry !== null);
}

export type RateResult = { ok: true } | { ok: false; reason: string };

export async function rateLevel(levelId: string, fun: number, raterUsername: string): Promise<RateResult> {
  const hash = await redis.hGetAll(customLevelKey(levelId));
  if (!hash['def']) return { ok: false, reason: 'Unknown level' };
  if (hash['creatorUsername'] === raterUsername) return { ok: false, reason: "Can't rate your own level" };

  const alreadyRated = await redis.get(playtestedKey(levelId, raterUsername));
  if (alreadyRated) return { ok: false, reason: 'Already rated' };

  const sum = (Number(hash['ratingSum'] ?? 0) + fun).toString();
  const count = (Number(hash['ratingCount'] ?? 0) + 1).toString();
  await redis.hSet(customLevelKey(levelId), { ratingSum: sum, ratingCount: count });
  await redis.set(playtestedKey(levelId, raterUsername), '1');

  // Only touch the queue ranking if the level is still pending (a promoted level's
  // score no longer matters, and re-adding it would resurrect it into the queue).
  const stillPending = await redis.zScore(PENDING_QUEUE_KEY, levelId);
  if (stillPending !== undefined) {
    await redis.zAdd(PENDING_QUEUE_KEY, { member: levelId, score: Number(sum) / Number(count) });
  }

  return { ok: true };
}

export async function bindPostToLevel(postId: string, levelId: string): Promise<void> {
  await redis.set(postLevelKey(postId), levelId);
}

export async function getLevelIdForPost(postId: string): Promise<string | undefined> {
  return redis.get(postLevelKey(postId));
}
