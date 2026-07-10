import type { CustomLevelInput, LevelDef } from './sim/level';
import type { Placement, Score } from './sim/types';

export type GhostSummary = {
  username: string;
  placements: Placement[];
  styleScore: number;
  timeMs: number;
};

export type LevelTodayResponse = {
  type: 'levelToday';
  level: LevelDef;
  streak: number;
  /** Best runs on this level today, highest style score first (index 0 is "the one to beat"). */
  ghosts: GhostSummary[];
  bestStyleScoreToday: number;
};

export type SolveRequest = {
  levelId: string;
  placements: Placement[];
};

export type SolveResponse = {
  type: 'solve';
  score: Score;
  streak: number;
  bestStyleScoreToday: number;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};

export type SubmitLevelRequest = CustomLevelInput & {
  title: string;
  /** The creator's own solve, replayed server-side as the solvability gate. */
  proofPlacements: Placement[];
};

export type SubmitLevelResponse = {
  type: 'submitLevel';
  levelId: string;
};

export type PlaytestEntrySummary = {
  id: string;
  title: string;
  creatorUsername: string;
};

export type PlaytestQueueResponse = {
  type: 'playtestQueue';
  levels: PlaytestEntrySummary[];
};

export type RateLevelRequest = {
  levelId: string;
  /** 1 (not fun) to 5 (great) */
  fun: number;
};

export type RateLevelResponse = {
  type: 'rateLevel';
  ok: boolean;
  reason?: string;
};

export type LevelByIdResponse = {
  type: 'levelById';
  level: LevelDef;
};
