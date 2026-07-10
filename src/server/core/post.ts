import { reddit } from '@devvit/web/server';
import { SEED_LEVEL_1, type LevelDef } from '../../shared/sim/level';
import { bindPostToLevel, pickNextLevelId, promoteLevel, resolveLevel } from './levels';

async function createPostForLevel(level: LevelDef) {
  const post = await reddit.submitCustomPost({
    title: `CASCADE — ${level.title}`,
  });
  await bindPostToLevel(post.id, level.id);
  return post;
}

/** Picks the best pending community level (falling back to the seed level when the
 * queue is empty), posts it, and removes it from the queue so it isn't featured twice.
 * Used by the manual "create post" menu item, app install, and the daily cron job so
 * all three follow the exact same selection rule. */
export async function createDailyPost() {
  const levelId = await pickNextLevelId();
  const level = (await resolveLevel(levelId)) ?? SEED_LEVEL_1;
  const post = await createPostForLevel(level);
  await promoteLevel(levelId);
  return post;
}
