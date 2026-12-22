import { buildFallbackDay } from '../src/game/fallback';
import { createRound } from '../src/game/engine';
import { buildBaseSlots } from '../src/game/slots';
import type {
  CopingMove,
  DayPlan,
  LogEntry,
  RoundState,
  Slot,
  WeakSpotId,
} from '../src/game/types';

export interface RoundOpts {
  day?: number;
  seed?: number;
  coping?: CopingMove;
  weakSpot?: WeakSpotId;
  startSanity?: number;
  startCooked?: number;
}

export function slotsFor(day: number, seed = 1, weakSpot: WeakSpotId = 'none', coping: CopingMove = 'night_plan'): Slot[] {
  return buildBaseSlots(day, seed, weakSpot);
}

export function planForSlots(slots: Slot[], day: number, seed = 1, weakSpot: WeakSpotId = 'none'): DayPlan {
  return buildFallbackDay(slots, { day, weakSpot, seed });
}

export function makeRound(opts: RoundOpts = {}): RoundState {
  const day = opts.day ?? 1;
  const seed = opts.seed ?? 7;
  const coping = opts.coping ?? 'night_plan';
  const weakSpot = opts.weakSpot ?? 'none';
  const baseSlots = buildBaseSlots(day, seed, weakSpot);
  const plan = buildFallbackDay(baseSlots, { day, weakSpot, seed });
  return createRound({
    day,
    seed,
    coping,
    weakSpot,
    baseSlots,
    notifications: plan.notifications,
    startSanity: opts.startSanity ?? 100,
    startCooked: opts.startCooked ?? 0,
  });
}

export function logEntry(partial: Partial<LogEntry>): LogEntry {
  return {
    id: 'x',
    day: 1,
    category: 'noise',
    truth: 'noise',
    style: 'reels',
    sender_type: 'reels',
    sender: 'Instagram',
    text: 'hello',
    why: 'noise',
    action: 'swiped',
    correct: true,
    points: 10,
    cookedDelta: -2,
    sanityDelta: 0,
    spawnedAt: 0,
    resolvedAt: 100,
    ...partial,
  };
}
