import { redis } from '@devvit/web/server';

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayUtc(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function getStreak(username: string): Promise<number> {
  const value = await redis.get(`user:${username}:streak`);
  return value ? parseInt(value, 10) : 0;
}

/** Call once per confirmed solve. Consecutive UTC days extend the streak; a gap resets it. */
export async function recordSolve(username: string): Promise<number> {
  const streakKey = `user:${username}:streak`;
  const lastKey = `user:${username}:lastSolveDate`;

  const [streakRaw, lastSolveDate] = await Promise.all([redis.get(streakKey), redis.get(lastKey)]);
  const today = todayUtc();
  const current = streakRaw ? parseInt(streakRaw, 10) : 0;

  if (lastSolveDate === today) return current;

  const nextStreak = lastSolveDate === yesterdayUtc() ? current + 1 : 1;
  await Promise.all([redis.set(streakKey, String(nextStreak)), redis.set(lastKey, today)]);
  return nextStreak;
}
