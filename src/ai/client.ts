// Browser-side AI client. It never knows any API keys: it only calls our own
// /api/notifications and /api/autopsy endpoints and falls back locally on any failure.
import { buildFallbackAutopsy, buildFallbackDay } from '../game/fallback';
import type {
  AutopsyRequestPayload,
  DayMistake,
  DayRequestPayload,
  DayStats,
} from '../game/payload';
import { emptyStats, statsFromSummary } from '../game/payload';
import { summarizeLog } from '../game/scoring';
import type {
  AutopsyFacts,
  CopingMove,
  DayPlan,
  LogEntry,
  Slot,
  WeakSpotId,
} from '../game/types';
import { validateAutopsyResponse, validateNotificationResponse } from '../game/validate';

export interface AutopsyPlan {
  autopsy: string;
  source: 'live' | 'fallback';
  provider: string | null;
}

export function localDayPlan(payload: DayRequestPayload): DayPlan {
  return buildFallbackDay(payload.slots, {
    day: payload.day,
    weakSpot: payload.weak_spot,
    seed: payload.seed,
    stats: payload.stats,
  });
}

export function localAutopsy(facts: AutopsyFacts, seed = 0): AutopsyPlan {
  return { autopsy: buildFallbackAutopsy(facts, seed % 5), source: 'fallback', provider: null };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

async function postJson(path: string, body: unknown, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the server for the day's pings. Any timeout, network error, non-200, or
 * invalid payload silently falls back to the handwritten pool. Never throws.
 */
export async function requestDayPlan(payload: DayRequestPayload, timeoutMs = 9500): Promise<DayPlan> {
  const data = await postJson('/api/notifications', payload, timeoutMs);
  if (isRecord(data)) {
    const candidate = {
      notifications: data.notifications,
      weak_spot_line: data.weak_spot_line,
      roast: data.roast,
    };
    const checked = validateNotificationResponse(candidate, payload.slots);
    if (checked.ok) {
      if (data.source === 'live') {
        return {
          source: 'live',
          provider: typeof data.provider === 'string' ? data.provider : null,
          ...checked.value,
        };
      }
      return { source: 'fallback', provider: null, ...checked.value };
    }
  }
  return localDayPlan(payload);
}

/** Autopsy is called at the end of a run; the result screen shows the fallback until it lands. */
export async function requestAutopsy(
  payload: AutopsyRequestPayload,
  facts: AutopsyFacts,
  timeoutMs = 9500,
): Promise<AutopsyPlan> {
  const data = await postJson('/api/autopsy', payload, timeoutMs);
  if (isRecord(data)) {
    const checked = validateAutopsyResponse({ autopsy: data.autopsy });
    if (checked.ok) {
      if (data.source === 'live') {
        return {
          autopsy: checked.value.autopsy,
          source: 'live',
          provider: typeof data.provider === 'string' ? data.provider : null,
        };
      }
      return { autopsy: checked.value.autopsy, source: 'fallback', provider: null };
    }
  }
  return localAutopsy(facts, payload.seed);
}

function mistakeList(log: LogEntry[], limit = 14): DayMistake[] {
  return log
    .filter((e) => e.correct === false)
    .slice(-limit)
    .map((e) => ({
      sender_type: e.sender_type,
      category: e.category,
      truth: e.truth,
      action: e.action,
    }));
}

export interface DayPayloadArgs {
  day: number;
  seed: number;
  weakSpot: WeakSpotId;
  slots: Slot[];
  fullLog: LogEntry[];
  lastLog: LogEntry[];
  lastCooked: number | null;
  coping: CopingMove | null;
}

export function buildDayPayload(args: DayPayloadArgs): DayRequestPayload {
  const totals = summarizeLog(args.fullLog);
  const stats: DayStats = statsFromSummary(totals);
  const lastMistakes = mistakeList(args.lastLog, 12);
  // If the last day had no mistakes, still give the model a few trap examples it got right.
  const examples =
    lastMistakes.length > 0
      ? lastMistakes
      : args.lastLog
          .filter((e) => e.category === 'trap')
          .slice(-6)
          .map((e) => ({
            sender_type: e.sender_type,
            category: e.category,
            truth: e.truth,
            action: e.action,
          }));

  return {
    day: args.day,
    cooked: Math.round(args.lastCooked ?? 0),
    coping_move: args.coping ?? 'night_plan',
    mistakes: examples,
    swiped_matters_count: totals.swipedMatters,
    kept_noise_count: totals.keptNoise,
    weak_spot: args.weakSpot,
    slots: args.slots,
    seed: args.seed >>> 0,
    stats,
  };
}

export interface AutopsyPayloadArgs {
  facts: AutopsyFacts;
  log: LogEntry[];
  seed: number;
}

export function buildAutopsyPayload(args: AutopsyPayloadArgs): AutopsyRequestPayload {
  const { facts } = args;
  return {
    day: facts.day,
    cooked: facts.cooked,
    sanity: facts.sanity,
    score: facts.score,
    won: facts.won,
    days_survived: facts.daysSurvived,
    max_combo: Math.max(0, Math.round(facts.maxCombo)),
    weak_spot: facts.weakSpot,
    mistakes: mistakeList(args.log, 14),
    stats: statsFromSummary(summarizeLog(args.log)),
    seed: args.seed >>> 0,
  };
}

export { emptyStats };
