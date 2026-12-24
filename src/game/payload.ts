import type { CopingMove, LogSummary, Slot, WeakSpotId } from './types.js';

export interface DayMistake {
  sender_type: string;
  category: string;
  truth: string;
  action: string;
}

export interface DayStats {
  keptNoise: number;
  swipedMatters: number;
  expiredMatters: number;
  mattersMissed: number;
  keptUrgent: number;
  keptReels: number;
  noiseDismissed: number;
  mattersKept: number;
}

/** What the client sends to POST /api/notifications. */
export interface DayRequestPayload {
  day: number;
  cooked: number;
  coping_move: CopingMove;
  mistakes: DayMistake[];
  swiped_matters_count: number;
  kept_noise_count: number;
  weak_spot: WeakSpotId;
  /** Code-built slots (the AI only fills sender/text/why for these ids). */
  slots: Slot[];
  seed: number;
  stats: DayStats;
}

/** What the client sends to POST /api/autopsy. */
export interface AutopsyRequestPayload {
  day: number;
  cooked: number;
  sanity: number;
  score: number;
  won: boolean;
  days_survived: number;
  max_combo: number;
  weak_spot: WeakSpotId;
  mistakes: DayMistake[];
  stats: DayStats;
  seed: number;
}

export function emptyStats(): DayStats {
  return {
    keptNoise: 0,
    swipedMatters: 0,
    expiredMatters: 0,
    mattersMissed: 0,
    keptUrgent: 0,
    keptReels: 0,
    noiseDismissed: 0,
    mattersKept: 0,
  };
}

export function statsFromSummary(s: LogSummary): DayStats {
  return {
    keptNoise: s.keptNoise,
    swipedMatters: s.swipedMatters,
    expiredMatters: s.expiredMatters,
    mattersMissed: s.mattersMissed,
    keptUrgent: s.keptUrgent,
    keptReels: s.keptReels,
    noiseDismissed: s.noiseDismissed,
    mattersKept: s.mattersKept,
  };
}
