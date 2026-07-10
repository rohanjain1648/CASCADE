import type { PartType, Vec3 } from './types';

export type StaticBox = {
  position: Vec3;
  halfExtents: Vec3;
  color: number;
  /** Containment geometry (e.g. shaft walls) still gets a collider but is not rendered. */
  visible: boolean;
};

export type LevelDef = {
  id: string;
  seed: number;
  title: string;
  creatorId: string;
  partsBudget: Partial<Record<PartType, number>>;
  marbleStart: Vec3;
  goal: {
    position: Vec3;
    halfExtents: Vec3;
  };
  geometry: StaticBox[];
  maxSimSeconds: number;
};

const WOOD = 0x3d2b1f;
const GLASS = 0x2a2438;
const PEG_COLOR = 0x6b6b7a;

/** The tap-to-place area, in world units, shared by part placement and the level editor. */
export const SHAFT_BOUNDS = { xMin: -3.8, xMax: 3.8, yMin: 0.5, yMax: 9.5 };

export const MARBLE_START: Vec3 = { x: 0, y: 9, z: 0 };
export const GOAL_HALF_EXTENTS: Vec3 = { x: 0.6, y: 2.5, z: 0.6 };
export const PEG_HALF_EXTENTS: Vec3 = { x: 0.35, y: 0.35, z: 0.35 };
export const MAX_PEGS = 3;
export const MAX_BUDGET_PER_PART = 2;

/** Floor + containment walls shared by every level, hand-authored or player-built. */
export const BASE_GEOMETRY: StaticBox[] = [
  { position: { x: 0, y: -0.25, z: 0 }, halfExtents: { x: 4, y: 0.25, z: 1.5 }, color: WOOD, visible: true },
  { position: { x: 0, y: 5, z: -1.6 }, halfExtents: { x: 4, y: 5, z: 0.1 }, color: GLASS, visible: false },
  { position: { x: 0, y: 5, z: 1.6 }, halfExtents: { x: 4, y: 5, z: 0.1 }, color: GLASS, visible: false },
  { position: { x: -4.1, y: 5, z: 0 }, halfExtents: { x: 0.1, y: 5, z: 1.5 }, color: GLASS, visible: false },
  { position: { x: 4.1, y: 5, z: 0 }, halfExtents: { x: 0.1, y: 5, z: 1.5 }, color: GLASS, visible: false },
];

/**
 * "The Rickety Bridge" — the marble drops straight down a vertical shaft while the
 * goal pocket sits off to the side. A single Plank Bridge (tilted) gives the first
 * sideways deflection; a single Spring Cap gives the second kick needed to clear the
 * remaining distance. The budget is exactly one of each, so both placements matter.
 * Always available as a fallback so the daily post never has nothing to show.
 */
export const SEED_LEVEL_1: LevelDef = {
  id: 'seed-1',
  seed: 1,
  title: 'The Rickety Bridge',
  creatorId: 'seed',
  partsBudget: { ramp: 1, bouncer: 1 },
  marbleStart: MARBLE_START,
  maxSimSeconds: 10,
  goal: { position: { x: 3, y: 2.5, z: 0 }, halfExtents: GOAL_HALF_EXTENTS },
  geometry: BASE_GEOMETRY,
};

export const LEVELS_BY_ID: Record<string, LevelDef> = {
  [SEED_LEVEL_1.id]: SEED_LEVEL_1,
};

export function isInsideGoal(pos: Vec3, level: LevelDef): boolean {
  const g = level.goal;
  return (
    Math.abs(pos.x - g.position.x) <= g.halfExtents.x &&
    Math.abs(pos.y - g.position.y) <= g.halfExtents.y &&
    Math.abs(pos.z - g.position.z) <= g.halfExtents.z
  );
}

export function isWithinBudget(level: LevelDef, counts: Partial<Record<PartType, number>>): boolean {
  for (const key of Object.keys(counts) as PartType[]) {
    const used = counts[key] ?? 0;
    const allowed = level.partsBudget[key] ?? 0;
    if (used > allowed) return false;
  }
  return true;
}

// ---- Community levels ----

export type CustomLevelInput = {
  goalPosition: Vec3;
  pegs: Vec3[];
  partsBudget: Partial<Record<PartType, number>>;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampToShaft(p: Vec3): Vec3 {
  return {
    x: clamp(p.x, SHAFT_BOUNDS.xMin, SHAFT_BOUNDS.xMax),
    y: clamp(p.y, SHAFT_BOUNDS.yMin, SHAFT_BOUNDS.yMax),
    z: 0,
  };
}

/** Clamps everything a submission could abuse (part counts, peg counts, out-of-bounds
 * taps) before a level is ever simulated. The real quality gate is downstream of this:
 * the creator still has to solve whatever they end up with. */
export function sanitizeCustomLevelInput(input: CustomLevelInput): CustomLevelInput {
  const pegs = input.pegs.slice(0, MAX_PEGS).map(clampToShaft);
  const partsBudget: Partial<Record<PartType, number>> = {};
  for (const part of ['ramp', 'bouncer'] as PartType[]) {
    const requested = input.partsBudget[part] ?? 0;
    partsBudget[part] = clamp(Math.round(requested), 0, MAX_BUDGET_PER_PART);
  }
  return { goalPosition: clampToShaft(input.goalPosition), pegs, partsBudget };
}

export function buildCustomLevel(
  id: string,
  title: string,
  creatorUsername: string,
  rawInput: CustomLevelInput
): LevelDef {
  const input = sanitizeCustomLevelInput(rawInput);
  const pegBoxes: StaticBox[] = input.pegs.map((position) => ({
    position,
    halfExtents: PEG_HALF_EXTENTS,
    color: PEG_COLOR,
    visible: true,
  }));

  return {
    id,
    seed: hashStringToSeed(id),
    title,
    creatorId: creatorUsername,
    partsBudget: input.partsBudget,
    marbleStart: MARBLE_START,
    maxSimSeconds: 10,
    goal: { position: input.goalPosition, halfExtents: GOAL_HALF_EXTENTS },
    geometry: [...BASE_GEOMETRY, ...pegBoxes],
  };
}

function hashStringToSeed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return h;
}
