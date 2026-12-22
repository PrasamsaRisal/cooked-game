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

export const DAYS: DayConfig[] = [
  { day: 1, label: 'Monday', tag: 'Syllabus PDFs and a dream', noise: 7, matters: 4, traps: 1, trapMatters: 0, spawnMs: 1600, ttlMs: 5200, maxVisible: 5 },
  { day: 2, label: 'Tuesday', tag: 'The group chat wakes up', noise: 7, matters: 4, traps: 1, trapMatters: 0, spawnMs: 1450, ttlMs: 5000, maxVisible: 5 },
  { day: 3, label: 'Wednesday', tag: "'Sir wants to see you'", noise: 6, matters: 4, traps: 2, trapMatters: 1, spawnMs: 1300, ttlMs: 4800, maxVisible: 5 },
  { day: 4, label: 'Thursday', tag: 'Lab report due yesterday', noise: 6, matters: 4, traps: 2, trapMatters: 1, spawnMs: 1150, ttlMs: 4600, maxVisible: 5 },
  { day: 5, label: 'Friday', tag: 'Everyone is suddenly urgent', noise: 5, matters: 4, traps: 3, trapMatters: 2, spawnMs: 1000, ttlMs: 4300, maxVisible: 5 },
  { day: 6, label: 'Saturday', tag: 'Placement? Never heard of her', noise: 5, matters: 4, traps: 3, trapMatters: 2, spawnMs: 900, ttlMs: 4000, maxVisible: 6 },
  { day: 7, label: 'Exam Week', tag: 'Everything is due. Everyone is lying.', noise: 6, matters: 4, traps: 6, trapMatters: 3, spawnMs: 700, ttlMs: 3600, maxVisible: 6, storm: true },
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

  // day-to-day carry
  morningSanity: 10,
  carryoverThreshold: 65,
  carryoverCooked: 10,

  // layout / pacing
  firstSpawnMs: 600,
  minTtlMs: 2000,
  deadlineGhostFuseMs: 600,
} as const;

export const MAX_SLOTS = 20;
