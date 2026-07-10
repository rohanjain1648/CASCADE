import type { RapierNS } from './buildWorld';
import { buildWorld } from './buildWorld';
import { isInsideGoal, isWithinBudget, type LevelDef } from './level';
import type { Placement, Score } from './types';

const DT = 1 / 60;
const FELL_Y = -3;

export function countPlacements(placements: Placement[]): Partial<Record<string, number>> {
  const counts: Partial<Record<string, number>> = {};
  for (const p of placements) {
    counts[p.part] = (counts[p.part] ?? 0) + 1;
  }
  return counts;
}

/** Shared scoring formula so a client-side live run and the server's headless
 * verification always agree on the number, even though only the server's result
 * is ever persisted. */
export function scoreFrom(reason: Score['reason'], timeMs: number, partsUsed: number): Score {
  const solved = reason === 'goal';
  const styleScore = solved ? Math.max(0, 10000 - timeMs - partsUsed * 500) : 0;
  return { solved, partsUsed, timeMs, styleScore, reason };
}

/**
 * Runs the physics forward from scratch and reports whether the marble reaches the
 * goal. Used both for the server's authoritative verification and (fast-forwarded,
 * frame-by-frame) by the client renderer, so a ghost always looks the way it scored.
 */
export function simulateLevel(RAPIER: RapierNS, level: LevelDef, placements: Placement[]): Score {
  if (!isWithinBudget(level, countPlacements(placements))) {
    return { solved: false, partsUsed: placements.length, timeMs: 0, styleScore: 0, reason: 'fell' };
  }

  const { world, marble } = buildWorld(RAPIER, level, placements);
  world.timestep = DT;
  const maxSteps = Math.ceil(level.maxSimSeconds / DT);

  let reason: Score['reason'] = 'timeout';
  let stepAtEnd = maxSteps;

  for (let step = 0; step < maxSteps; step++) {
    world.step();
    const pos = marble.translation();

    if (pos.y < FELL_Y) {
      reason = 'fell';
      stepAtEnd = step;
      break;
    }
    if (isInsideGoal(pos, level)) {
      reason = 'goal';
      stepAtEnd = step;
      break;
    }
  }

  const timeMs = Math.round((stepAtEnd + 1) * DT * 1000);
  return scoreFrom(reason, timeMs, placements.length);
}
