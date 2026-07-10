import { Hono } from 'hono';
import { createDailyPost } from '../core/post';

export const cron = new Hono();

/** Fires once a day (see devvit.json's scheduler.tasks.dailyLevel). Posts the
 * top-rated pending community level, or the seed level if nothing has been
 * submitted yet, so the subreddit always gets a fresh post. */
cron.post('/daily-level', async (c) => {
  const post = await createDailyPost();
  return c.json({ status: 'ok', postId: post.id });
});
