import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  LevelByIdResponse,
  LevelTodayResponse,
  PlaytestQueueResponse,
  RateLevelRequest,
  RateLevelResponse,
  SolveRequest,
  SolveResponse,
  SubmitLevelRequest,
  SubmitLevelResponse,
} from '../../shared/api';
import { SEED_LEVEL_1, buildCustomLevel } from '../../shared/sim/level';
import { simulateLevel } from '../../shared/sim/simulate';
import { getRapier } from '../core/sim';
import { getStreak, recordSolve } from '../core/streak';
import { getBestStyleScore, getTopGhosts, recordGhostIfBest } from '../core/ghosts';
import { maybeAwardStreakFlair } from '../core/flair';
import {
  getLevelIdForPost,
  getPlaytestQueue,
  nextCustomLevelId,
  rateLevel,
  resolveLevel,
  saveCustomLevel,
} from '../core/levels';

export const api = new Hono();

api.get('/level/today', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }

  const levelId = (await getLevelIdForPost(postId)) ?? SEED_LEVEL_1.id;
  const level = (await resolveLevel(levelId)) ?? SEED_LEVEL_1;

  const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
  const [streak, ghosts, bestStyleScoreToday] = await Promise.all([
    getStreak(username),
    getTopGhosts(level.id),
    getBestStyleScore(level.id),
  ]);

  return c.json<LevelTodayResponse>({ type: 'levelToday', level, streak, ghosts, bestStyleScoreToday });
});

api.post('/solve', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }

  const body = await c.req.json<SolveRequest>();
  const level = await resolveLevel(body.levelId);
  if (!level) {
    return c.json<ErrorResponse>({ status: 'error', message: `Unknown level: ${body.levelId}` }, 400);
  }

  const RAPIER = await getRapier();
  // Authoritative: replay the placements server-side rather than trusting the
  // client's own score, so a ghost can never lie about how it solved a level.
  const score = simulateLevel(RAPIER, level, body.placements);

  const username = (await reddit.getCurrentUsername()) ?? 'anonymous';

  let streak = await getStreak(username);
  if (score.solved) {
    streak = await recordSolve(username);
    await Promise.all([
      recordGhostIfBest(level.id, username, body.placements, score.styleScore, score.timeMs),
      maybeAwardStreakFlair(username, streak),
    ]);
  }

  const bestStyleScoreToday = await getBestStyleScore(level.id);

  return c.json<SolveResponse>({ type: 'solve', score, streak, bestStyleScoreToday });
});

api.post('/levels/submit', async (c) => {
  const body = await c.req.json<SubmitLevelRequest>();
  const title = body.title.trim().slice(0, 40);
  if (!title) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Title is required' }, 400);
  }

  const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
  const id = await nextCustomLevelId();
  const level = buildCustomLevel(id, title, username, {
    goalPosition: body.goalPosition,
    pegs: body.pegs,
    partsBudget: body.partsBudget,
  });

  const RAPIER = await getRapier();
  // The creator has to actually solve their own level before it can be submitted —
  // this is the entire anti-troll gate, so it's re-verified here rather than trusted.
  const proof = simulateLevel(RAPIER, level, body.proofPlacements);
  if (!proof.solved) {
    return c.json<ErrorResponse>({ status: 'error', message: 'This level is not solvable with the given proof' }, 400);
  }

  await saveCustomLevel(level, username);
  return c.json<SubmitLevelResponse>({ type: 'submitLevel', levelId: id });
});

api.get('/levels/playtest', async (c) => {
  const levels = await getPlaytestQueue();
  return c.json<PlaytestQueueResponse>({ type: 'playtestQueue', levels });
});

api.get('/levels/:id', async (c) => {
  const level = await resolveLevel(c.req.param('id'));
  if (!level) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Unknown level' }, 404);
  }
  return c.json<LevelByIdResponse>({ type: 'levelById', level });
});

api.post('/levels/rate', async (c) => {
  const body = await c.req.json<RateLevelRequest>();
  const fun = Math.round(Math.min(5, Math.max(1, body.fun)));

  const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
  const result = await rateLevel(body.levelId, fun, username);

  return c.json<RateLevelResponse>({
    type: 'rateLevel',
    ok: result.ok,
    ...(result.ok ? {} : { reason: result.reason }),
  });
});
