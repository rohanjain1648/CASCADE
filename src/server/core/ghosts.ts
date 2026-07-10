import { redis } from '@devvit/web/server';
import type { Placement } from '../../shared/sim/types';
import type { GhostSummary } from '../../shared/api';

const MAX_RACE_GHOSTS = 8;

function leaderboardKey(levelId: string): string {
  return `leaderboard:${levelId}`;
}

function ghostKey(levelId: string, username: string): string {
  return `ghost:${levelId}:${username}`;
}

/** Only overwrites a user's ghost when the new run actually beats their previous best,
 * so the leaderboard and the stored replay always agree. */
export async function recordGhostIfBest(
  levelId: string,
  username: string,
  placements: Placement[],
  styleScore: number,
  timeMs: number
): Promise<void> {
  const existing = await redis.zScore(leaderboardKey(levelId), username);
  if (existing !== undefined && existing >= styleScore) return;

  await Promise.all([
    redis.zAdd(leaderboardKey(levelId), { member: username, score: styleScore }),
    redis.hSet(ghostKey(levelId, username), {
      placements: JSON.stringify(placements),
      timeMs: String(timeMs),
    }),
  ]);
}

export async function getBestStyleScore(levelId: string): Promise<number> {
  const top = await redis.zRange(leaderboardKey(levelId), 0, 0, { by: 'rank', reverse: true });
  return top[0]?.score ?? 0;
}

export async function getTopGhosts(levelId: string, limit = MAX_RACE_GHOSTS): Promise<GhostSummary[]> {
  const top = await redis.zRange(leaderboardKey(levelId), 0, limit - 1, { by: 'rank', reverse: true });

  const entries = await Promise.all(
    top.map(async (entry): Promise<GhostSummary | null> => {
      const hash = await redis.hGetAll(ghostKey(levelId, entry.member));
      const placementsRaw = hash['placements'];
      if (!placementsRaw) return null;
      return {
        username: entry.member,
        placements: JSON.parse(placementsRaw) as Placement[],
        styleScore: entry.score,
        timeMs: Number(hash['timeMs'] ?? 0),
      };
    })
  );

  return entries.filter((entry): entry is GhostSummary => entry !== null);
}
