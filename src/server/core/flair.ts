import { context, reddit } from '@devvit/web/server';

const MILESTONES = new Set([3, 7, 14, 30, 60, 100]);

/** Called after every confirmed solve; only touches the Reddit API on milestone days. */
export async function maybeAwardStreakFlair(username: string, streak: number): Promise<void> {
  if (!MILESTONES.has(streak)) return;
  const { subredditName } = context;
  if (!subredditName) return;

  await reddit.setUserFlair({
    subredditName,
    username,
    text: `🔥 ${streak}-day streak`,
  });
}
