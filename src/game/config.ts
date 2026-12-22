// All balance numbers live here or in content JSON so the game is easy to tune.

export const TOTAL_DAYS = 7;

export interface DayConfig {
  day: number;
  label: string;
  tag: string;
  noise: number;
  matters: number;
  traps: number;
  /** How many of the trap slots are real messages disguised as noise. */
  trapMatters: number;
  spawnMs: number;
  ttlMs: number;
  maxVisible: number;
  storm?: boolean;
}

// Each day is tuned for ~19–21s of neutral play (roughly 2.5 minutes for all 7 days
// including debriefs). Difficulty ramps through fuse length, spawn cadence and traps.
export const DAYS: DayConfig[] = [
  { day: 1, label: 'Monday', tag: 'Syllabus PDFs and a dream', noise: 9, matters: 5, traps: 1, trapMatters: 0, spawnMs: 1350, ttlMs: 5200, maxVisible: 5 },
  { day: 2, label: 'Tuesday', tag: 'The group chat wakes up', noise: 9, matters: 5, traps: 1, trapMatters: 0, spawnMs: 1250, ttlMs: 5000, maxVisible: 5 },
  { day: 3, label: 'Wednesday', tag: "'Sir wants to see you'", noise: 8, matters: 5, traps: 2, trapMatters: 1, spawnMs: 1250, ttlMs: 4800, maxVisible: 5 },
  { day: 4, label: 'Thursday', tag: 'Lab report due yesterday', noise: 8, matters: 5, traps: 2, trapMatters: 1, spawnMs: 1200, ttlMs: 4600, maxVisible: 5 },
  { day: 5, label: 'Friday', tag: 'Everyone is suddenly urgent', noise: 8, matters: 5, traps: 4, trapMatters: 2, spawnMs: 1200, ttlMs: 4200, maxVisible: 5 },
  { day: 6, label: 'Saturday', tag: 'Placement? Never heard of her', noise: 8, matters: 5, traps: 4, trapMatters: 2, spawnMs: 1150, ttlMs: 3900, maxVisible: 5 },
  { day: 7, label: 'Exam Week', tag: 'Everything is due. Everyone is lying.', noise: 10, matters: 5, traps: 5, trapMatters: 3, spawnMs: 950, ttlMs: 3400, maxVisible: 6, storm: true },
];

export function dayConfig(day: number): DayConfig {
  const idx = Math.min(Math.max(day, 1), TOTAL_DAYS) - 1;
  return DAYS[idx];
}

export const RULES = {
  // scoring & meter
  noiseDismissPoints: 10,
  noiseDismissCooling: 2,
  noiseKeptCooked: 12,
  mattersKeepPoints: 30,
  mattersKeepSanity: 4,
  mattersSwipedSanity: 14,
  mattersSwipedCooked: 10,
  mattersExpiredSanity: 9,
  mattersExpiredCooked: 7,
  comboStep: 4,
  comboStepMult: 0.25,
  comboMaxSteps: 8,
  surviveBonus: 100,
  surviveComboBonus: 5,
  alarmAt: 70,

  // coping moves
  nightPlanBonusMult: 1.3,
  nightPlanCalmMs: 8000,
  nightPlanCalmFactor: 2.2,
  phoneAwayKeep: 0.65,
  phoneAwayMattersLateMs: 1800,
  studyPartnerStartCooked: 5,

  // day-to-day carry: the oven stays warm overnight (60% of yesterday's end heat)
  morningSanity: 10,
  overnightCookedKeep: 0.6,

  // layout / pacing
  firstSpawnMs: 600,
  minTtlMs: 2000,
  deadlineGhostFuseMs: 600,
} as const;

export const MAX_SLOTS = 20;
