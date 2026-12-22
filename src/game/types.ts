// COOKED — shared types. Code decides truth and scoring; AI only writes text.

export type Truth = 'noise' | 'matters';
export type Category = 'noise' | 'matters' | 'trap';
export type Style =
  | 'reels'
  | 'youtube'
  | 'discord'
  | 'chat'
  | 'shopping'
  | 'urgent'
  | 'sms'
  | 'call'
  | 'email'
  | 'portal';
export type SenderType =
  | 'reels'
  | 'youtube'
  | 'discord'
  | 'friend'
  | 'shopping'
  | 'spam'
  | 'mom'
  | 'sir'
  | 'teammate'
  | 'college';
export type Bias = 'mom_avoider' | 'urgent_bait' | 'reel_addict' | 'sir_avoider' | 'deadline_ghoster';
export type WeakSpotId = 'none' | Bias;
export type CopingMove = 'phone_away' | 'night_plan' | 'study_partner';
export type Action = 'swiped' | 'kept' | 'expired';
export type ResolveAction = 'swipe' | 'keep';

export interface PoolPing {
  id: string;
  category: Category;
  truth: Truth;
  sender_type: SenderType;
  style: Style;
  bias: Bias | null;
  sender: string;
  text: string;
  why: string;
}

/** A slot is a code-decided ping recipe. The AI (or the fallback pool) fills sender/text/why. */
export interface Slot {
  id: string;
  category: Category;
  truth: Truth;
  sender_type: SenderType;
  style: Style;
  bias: Bias | null;
}

export interface NotificationText {
  id: string;
  sender: string;
  text: string;
  why: string;
}

export interface DayPlan {
  source: 'live' | 'fallback';
  provider: string | null;
  notifications: NotificationText[];
  weak_spot_line: string;
  roast: string;
}

export interface LogEntry {
  id: string;
  day: number;
  category: Category;
  truth: Truth;
  style: Style;
  sender_type: SenderType;
  sender: string;
  text: string;
  why: string;
  action: Action;
  correct: boolean | null;
  points: number;
  cookedDelta: number;
  sanityDelta: number;
  spawnedAt: number;
  resolvedAt: number;
}

export interface PingState extends Slot {
  sender: string;
  text: string;
  why: string;
  status: 'pending' | 'active' | Action;
  scheduledAt: number;
  spawnedAt: number;
  ttl: number;
  expiresAt: number;
  resolvedAt: number;
}

export type EndStatus = 'survived' | 'cooked' | 'sanity';

export interface RoundState {
  day: number;
  seed: number;
  coping: CopingMove;
  weakSpot: WeakSpotId;
  isStorm: boolean;
  elapsed: number;
  status: 'running' | EndStatus;
  pings: PingState[];
  nextSpawn: number;
  maxVisible: number;
  cooked: number;
  sanity: number;
  combo: number;
  maxCombo: number;
  score: number;
  peakCooked: number;
  startCooked: number;
  alarmFired: boolean;
  log: LogEntry[];
}

export interface RoundInput {
  day: number;
  seed: number;
  coping: CopingMove;
  weakSpot: WeakSpotId;
  baseSlots: Slot[];
  notifications: NotificationText[];
  startSanity: number;
  startCooked: number;
}

export type RoundEvent =
  | { type: 'spawn'; id: string }
  | {
      type: 'resolved';
      id: string;
      action: Action;
      truth: Truth;
      category: Category;
      correct: boolean | null;
      points: number;
      cookedDelta: number;
      sanityDelta: number;
      combo: number;
      mult: number;
    }
  | { type: 'alarm'; cooked: number }
  | { type: 'end'; status: EndStatus; bonus: number };

export interface AutopsyFacts {
  day: number;
  cooked: number;
  sanity: number;
  score: number;
  won: boolean;
  daysSurvived: number;
  maxCombo: number;
  weakSpot: WeakSpotId;
  keptNoise: number;
  swipedMatters: number;
  expiredMatters: number;
  mattersMissed: number;
  keptUrgent: number;
  keptReels: number;
  noiseDismissed: number;
  mattersKept: number;
}

export interface DayResult {
  day: number;
  survived: boolean;
  status: EndStatus;
  scoreGained: number;
  endCooked: number;
  peakCooked: number;
  endSanity: number;
  maxCombo: number;
  log: LogEntry[];
  bonus: number;
}

export interface LogSummary {
  keptNoise: number;
  noiseDismissed: number;
  keptUrgent: number;
  keptReels: number;
  mattersKept: number;
  swipedMatters: number;
  expiredMatters: number;
  mattersMissed: number;
  mistakes: number;
  correct: number;
}
